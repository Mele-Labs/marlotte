//! Request cards use the same audience as crew events. No query trusts an asserted app name.
use super::{crew, Audience};
use crate::{clock::rfc3339, engine::Ctx, store::Internal};
use marlotte_engine_api::{
    EngineError, ListAuthorityRequests, RequestShown, RequestState, RequestsShown,
};
use rusqlite::{params, Row};
use serde::de::DeserializeOwned;

fn decode<T: DeserializeOwned>(raw: &str) -> Result<T, EngineError> {
    serde_json::from_str(raw).map_err(|_| EngineError::internal("Invalid stored request fact."))
}

fn card(row: &Row<'_>, owner: bool, observer: bool) -> Result<RequestShown, EngineError> {
    let text = |key: &str| row.get::<_, String>(key).internal();
    let optional = |key: &str| row.get::<_, Option<String>>(key).internal();
    let fact = |key: &str| optional(key)?.as_deref().map(decode).transpose();
    let time = |key: &str| {
        row.get::<_, Option<i64>>(key)
            .internal()
            .map(|v| v.map(rfc3339))
    };
    let state: RequestState = decode(&text("state_json")?)?;
    let code = if owner && state == RequestState::Pending {
        optional("pending_hash")?.map(|hash| crew::code(&hash))
    } else {
        None
    };
    let mut result = RequestShown {
        request: text("id")?,
        ship: text("ship")?,
        role: crew::role_ref(&text("role")?, &text("title")?),
        kind: decode(&text("kind_json")?)?,
        state,
        created_at: rfc3339(row.get("created_at").internal()?),
        claim: optional("claim")?,
        session: fact("session")?,
        code,
        not_after: time("not_after")?,
        capability: None,
        scope: None,
        mode: None,
        authorization: None,
        rule: None,
        binding: None,
        epoch: None,
        facts: None,
        conditions: None,
        subject: None,
        subject_digest: None,
        reason: None,
        decided_by: None,
        decided_at: None,
        receipt: None,
    };
    if !observer {
        result.capability = optional("capability")?;
        result.scope = optional("scope")?;
        result.mode = optional("mode_json")?.as_deref().map(decode).transpose()?;
        result.authorization = optional("authorization")?;
        result.rule = fact("rule")?;
        result.binding = optional("binding")?;
        result.epoch = row.get("epoch").internal()?;
        result.facts = fact("facts")?;
        result.conditions = fact("conditions")?;
        result.subject = fact("subject")?;
        result.subject_digest = optional("subject_digest")?;
        if !owner {
            if let Some(subject) = result.subject.as_mut() {
                super::authority::hide_bind_code(subject);
            }
        }
        result.reason = optional("reason")?;
        result.decided_by = optional("decided_by")?;
        result.decided_at = time("decided_at")?;
        result.receipt = optional("receipt")?;
    }
    Ok(result)
}

pub(crate) fn requests(
    ctx: &mut Ctx<'_>,
    input: ListAuthorityRequests,
) -> Result<RequestsShown, EngineError> {
    let audience = Audience::of(ctx.db, ctx.caller)?;
    let owner = audience == Audience::Owner;
    let observer = audience == Audience::Unauthenticated;
    let role = match audience {
        Audience::Binding { party, .. } => Some(party),
        _ => None,
    };
    let now = ctx.now_unix();
    // Closed decisions always win. A read at the deadline must agree with both approval paths
    // even before a write has recorded the expiry. Never expose stale legacy claims as actionable.
    let mut stmt = ctx
        .db
        .prepare(&format!(
            "WITH cards AS (
            SELECT q.*, q.rowid AS position, r.ship, r.title, json_quote(q.kind) AS kind_json,
                   CASE WHEN q.mode IS NOT NULL THEN json_quote(q.mode) END AS mode_json,
                   CASE WHEN ?1 AND c.state='pending' THEN c.token_sha256 END AS pending_hash,
                   CASE WHEN q.state='pending' AND
                     (q.not_after<=?2 OR (q.kind='bind' AND (c.state IS NOT 'pending' OR NOT {})))
                     THEN 'expired' ELSE q.state END AS effective
            FROM authority_request q JOIN crew_role r ON r.id=q.role
            LEFT JOIN crew_claim c ON c.id=q.claim AND c.role=q.role
            WHERE (?3 IS NULL OR r.ship=?3) AND (?4 IS NULL OR q.role=?4)
        )
        SELECT *, json_quote(effective) AS state_json FROM cards
        WHERE (NOT ?5 OR (kind='bind' AND effective='pending'))
          AND (?6 IS NULL OR json_quote(effective)=?6 OR (kind='bind' AND effective='pending'))
        ORDER BY created_at, position",
            super::authority::CURRENT_HOLDER,
        ))
        .internal()?;
    let filter = input.state.map(|state| serde_json::json!(state).to_string());
    let mut rows = stmt
        .query(params![owner, now, input.ship, role, observer, filter])
        .internal()?;
    let mut requests = Vec::new();
    while let Some(row) = rows.next().internal()? {
        let mut item = card(row, owner, observer)?;
        if item.kind == marlotte_engine_api::RequestKind::Bind {
            let raw: Option<String> = row.get("facts").internal()?;
            let facts = raw.as_deref().map(decode).transpose()?;
            if let Some(serde_json::Value::Object(fields)) = &mut item.facts {
                fields.remove("rules_pin");
            }
            if item.state == RequestState::Pending {
                match super::authority::preview::current(ctx.db, &item.role.id, facts.as_ref(), now)? {
                    Some(preview) if owner => {
                        if let Some(fields) = &mut item.facts {
                            fields["preview"] = preview;
                        }
                    }
                    Some(_) => {}
                    None if observer => continue,
                    None => {
                        item.state = RequestState::Superseded;
                        item.code = None;
                    }
                }
            }
        }
        if input.state.is_none_or(|s| s == item.state) {
            requests.push(item);
        }
    }
    Ok(RequestsShown {
        as_of: rfc3339(now),
        requests,
    })
}
