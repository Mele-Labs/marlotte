//! Pin the standing rules a binding would inherit and the defaults it would create.
//! The request stores only a fingerprint. Only an authenticated owner sees the preview.
use super::*;

/// Orders rules by their text with every object's keys sorted. The order is part of what [`digest`] pins, in a claim's
/// stored `rules_pin` and in a messaging limit's `pin`, so it must be the same in every build of the Engine.
/// `Value::to_string` is not: a build that turns on serde_json's `preserve_order` writes keys as they were inserted.
pub(super) fn sort(rules: &mut [Value]) {
    rules.sort_by_cached_key(|rule| store::canonical("rule", 1, rule));
}

pub(super) fn rules(db: &Connection, target: &RoleInfo, now: i64) -> Result<Value, EngineError> {
    let rows = auths(
        db,
        "a.role=?1 AND a.kind='standing' AND a.revoked_at IS NULL",
        [&target.id],
    )?;
    let mut rules = Vec::new();
    for row in rows {
        // Project only recognized conditions. Do not relay free-form reasons or unknown payloads.
        let conditions = row.budget().map(|b| {
            json!({
                "provider":b.provider, "account":b.account,
                "budget":{"unit":b.unit,"limit":b.limit,"period":b.period}
            })
        });
        rules.push(json!({
            "id":row.id, "capability":row.capability, "scope":row.scope, "mode":row.mode,
            "source":row.source, "parent":row.parent, "delegable":row.delegable,
            "held":row.held, "known":row.known(), "expired":row.expired(now),
            "not_after":row.not_after.map(rfc3339), "conditions":conditions
        }));
    }
    for (capability, scope, mode) in pending_defaults(db, target)? {
        rules.push(
            json!({"capability":capability,"scope":scope,"mode":mode,"source":"default",
            "new":true,"delegable":false,"held":false,"expired":false,"known":true}),
        );
    }
    sort(&mut rules);
    Ok(json!({"version":1,"role":target.id,"name":target.name,"ship":target.ship,"rules":rules}))
}

pub(crate) fn current(
    db: &Connection,
    role_id: &str,
    facts: Option<&Value>,
    now: i64,
) -> Result<Option<Value>, EngineError> {
    let Some(pin) = facts.and_then(|f| f["rules_pin"].as_str()) else {
        return Ok(None);
    };
    let Some(target) = role(db, role_id)? else {
        return Ok(None);
    };
    let preview = rules(db, &target, now)?;
    Ok((digest(&preview) == pin).then_some(preview))
}

pub(crate) fn visible(
    db: &Connection,
    claim: &str,
    role_id: &str,
    now: i64,
) -> Result<bool, EngineError> {
    let ids = pending_requests(
        db,
        "kind='bind' AND claim=?1 AND role=?2",
        params![claim, role_id],
    )?;
    let [id] = ids.as_slice() else {
        return Ok(false);
    };
    let raw = request(db, id)?.and_then(|r| r.facts);
    let facts = raw.as_deref().and_then(|s| serde_json::from_str(s).ok());
    Ok(current(db, role_id, facts.as_ref(), now)?.is_some())
}

/// Close cards in the same transaction as the change, including cascades into
/// other roles. Returning to an earlier set of rules must not revive a card.
pub(crate) fn retire_changed(ctx: &mut Ctx<'_>) -> Result<(), EngineError> {
    let filter = format!(
        "kind='bind' AND id IN (SELECT id FROM authority_request q WHERE {CURRENT_HOLDER})"
    );
    let ids = pending_requests(ctx.db, &filter, [])?;
    for id in ids {
        let Some(req) = request(ctx.db, &id)? else {
            continue;
        };
        let facts = req
            .facts
            .as_deref()
            .and_then(|raw| serde_json::from_str(raw).ok());
        if current(ctx.db, &req.role, facts.as_ref(), ctx.now_unix())?.is_none() {
            close(ctx, &req, "superseded", "engine")?;
        }
    }
    Ok(())
}
