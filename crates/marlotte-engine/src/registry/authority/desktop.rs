//! A-011 desktop reads. Neither an asserted app identity nor a display name confers authority.
use super::{auths, need_party, outcome_as_of, parse_time, PAGE};
use crate::{
    clock::rfc3339,
    engine::Ctx,
    registry::{crew, Audience},
    store::Internal,
};
use marlotte_engine_api::{
    ActivityState, AuthorityUsedData, DoneEntry, DoneList, EngineError, ListDone, ListRoles,
    ListRoster, Mode, RosterEntry, RosterList, RosterRule, RosterState, Scope,
};
use rusqlite::{params, OptionalExtension};

pub(crate) fn done(ctx: &mut Ctx<'_>, input: ListDone) -> Result<DoneList, EngineError> {
    let role = need_party(ctx, "authority.done")?.map(|r| r.id);
    let before = input
        .cursor
        .map(i64::try_from)
        .transpose()
        .map_err(|_| EngineError::bad_input("cursor", "Expected a log position."))?;
    let since = input
        .since
        .as_deref()
        .map(|s| parse_time("since", s))
        .transpose()?;
    let now = ctx.now_unix();
    // A receipt links an external action to its role even when the app performed the call.
    // Keep raw subjects, provider facts and nested request inputs out of this summary.
    let mut stmt = ctx
        .db
        .prepare(
            "SELECT l.at, r.ship, l.data, u.id, rc.outcome, l.seq FROM authority_log l
         JOIN crew_role r ON r.id=l.role
         LEFT JOIN receipts rc ON rc.id=l.receipt
         LEFT JOIN authority_use u ON u.receipt=l.receipt AND u.role=l.role
         WHERE l.kind='authority.used' AND json_extract(l.data,'$.rule.mode')='notify'
           AND (?1 IS NULL OR r.ship=?1) AND (?2 IS NULL OR l.role=?2) AND (?3 IS NULL OR l.at>=?3)
           AND (?4 IS NULL OR l.seq<?4)
         ORDER BY l.seq DESC LIMIT ?5",
        )
        .internal()?;
    let mut rows = stmt
        .query(params![input.ship, role, since, before, PAGE + 1])
        .internal()?;
    let mut entries = Vec::new();
    let mut last = None;
    let mut cursor = None;
    while let Some(row) = rows.next().internal()? {
        if entries.len() == PAGE as usize {
            cursor = last;
            break;
        }
        last = Some(row.get(5).internal()?);
        let data: AuthorityUsedData =
            serde_json::from_str(&row.get::<_, String>(2).internal()?).internal()?;
        let external_use: Option<String> = row.get(3).internal()?;
        let state = match &external_use {
            Some(id) => match outcome_as_of(ctx.db, id, now)?.as_deref() {
                Some("succeeded") => ActivityState::Succeeded,
                Some("failed") => ActivityState::Failed,
                None => ActivityState::AwaitingOutcome,
                _ => ActivityState::Unknown,
            },
            None if data.op == "authority.use" => ActivityState::Unknown,
            None => match row.get::<_, Option<String>>(4).internal()?.as_deref() {
                Some("ok") => ActivityState::Succeeded,
                Some(_) => ActivityState::Failed,
                None => ActivityState::Unknown,
            },
        };
        entries.push(DoneEntry {
            ship: row.get(1).internal()?,
            at: rfc3339(row.get(0).internal()?),
            role: data.role,
            op: data.op,
            capability: data.capability,
            scope: data.scope,
            receipt: data.receipt,
            state,
            external_use,
        });
    }
    Ok(DoneList {
        cursor,
        as_of: rfc3339(now),
        entries,
    })
}

pub(crate) fn roster(ctx: &mut Ctx<'_>, input: ListRoster) -> Result<RosterList, EngineError> {
    let audience = Audience::of(ctx.db, ctx.caller)?;
    let now = ctx.now_unix();
    let shown = crew::roles(
        ctx,
        ListRoles {
            scope: input.ship.map(|ship| Scope { ship }),
            presets: None,
        },
    )?;
    let mut roles = Vec::new();
    for row in shown.roles {
        let id = &row.role.id;
        let visible = audience == Audience::Owner
            || matches!(&audience,Audience::Binding{party,..} if party==id);
        let rules = if visible {
            Some(
                auths(
                    ctx.db,
                    "a.role=?1 AND a.kind='standing' AND a.revoked_at IS NULL",
                    [id],
                )?
                .into_iter()
                .map(|a| RosterRule {
                    mode: if a.known() {
                        a.mode().unwrap_or(Mode::Prohibited)
                    } else {
                        Mode::Prohibited
                    },
                    expired: a.expired(now),
                    held: a.held,
                    capability: a.capability,
                    scope: a.scope,
                })
                .collect(),
            )
        } else {
            None
        };
        let waiting_for_approval = !row.claims.is_empty();
        let mut listening = false;
        let mut last_reconnect_at = None;
        let (state, since) = if let Some(holder) = &row.holder {
            let meta = |field: &str| {
                ctx.db
                    .query_row(
                        "SELECT value FROM meta WHERE key=?1",
                        [format!("crew.{}.{field}", holder.binding)],
                        |r| r.get::<_, i64>(0),
                    )
                    .optional()
                    .internal()
            };
            // The stream count is authoritative even if persisting the last close failed.
            listening = ctx.engine.has_listener(&holder.binding);
            let recorded = meta("listening")? == Some(1);
            last_reconnect_at = meta("reconnect")?.map(rfc3339);
            let state = if listening {
                RosterState::Listening
            } else {
                RosterState::NotListening
            };
            let since = if recorded == listening {
                meta("changed")?.map(rfc3339)
            } else {
                None
            };
            (state, since)
        } else if let Some(claim) = row.claims.first() {
            (
                RosterState::WaitingForApproval,
                Some(claim.claimed_at.clone()),
            )
        } else {
            let at = ctx.db.query_row(
                "SELECT coalesce((SELECT max(ended_at) FROM crew_binding WHERE role=?1),registered_at)
                 FROM crew_role WHERE id=?1",
                [id], |r| r.get(0),
            ).internal()?;
            (RosterState::Unheld, Some(rfc3339(at)))
        };
        roles.push(RosterEntry {
            role: row.role,
            ship: row.ship,
            name: row.name,
            holder: row.holder,
            state,
            waiting_for_approval,
            listening,
            since,
            last_reconnect_at,
            rules,
        });
    }
    Ok(RosterList {
        as_of: rfc3339(now),
        roles,
    })
}
