//! A-013. Preview and apply the same first-binding rules under the Engine transaction.
use super::*;
use marlotte_engine_api::{AuthorityLimitToMessaging as Limit, AuthorityPreviewMessagingLimit as Preview, Operation};
use serde::Deserialize;

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Confirmed {
    role: String,
    /// The digest of the [`proposal`] the owner confirmed.
    pin: String,
}

/// What the owner confirms: the role, the rules its first binding would have now, and those it would have after.
pub(super) fn proposal(db: &Connection, target: &RoleInfo, now: i64) -> Result<Value, EngineError> {
    let mut after: Vec<Value> = defaults(&target.name, &target.ship)
        .into_iter()
        .map(|(capability, scope, mode)| {
            if capability == "threads" {
                json!({"capability":capability,"scope":scope,"mode":mode,"source":"default","new":true,
                    "delegable":false,"held":false,"expired":false,"known":true})
            } else {
                json!({"capability":capability,"scope":scope,"mode":Mode::Prohibited,"source":"owner","parent":null,
                    "delegable":false,"held":false,"expired":false,"known":true,"not_after":null,"conditions":null})
            }
        })
        .collect();
    after.sort_by_cached_key(Value::to_string);
    let before = preview::rules(db, target, now)?;
    Ok(json!({"version":1,"role":target.id,"title":target.title,"before":before,"after":after}))
}

/// The rules a first binding would have now, without the ids of the rows behind them.
fn first_binding(db: &Connection, target: &RoleInfo, now: i64) -> Result<Vec<Value>, EngineError> {
    let mut rules = preview::rules(db, target, now)?["rules"].as_array().cloned().unwrap_or_default();
    for rule in &mut rules {
        rule.as_object_mut().map(|rule| rule.remove("id"));
    }
    rules.sort_by_cached_key(Value::to_string);
    Ok(rules)
}

pub(super) fn any(db: &Connection, sql: &str, role: &str) -> Result<bool, EngineError> {
    db.query_row(&format!("SELECT EXISTS ({sql})"), [role], |r| r.get(0)).internal()
}

/// Why the role cannot be limited now, if it cannot.
fn blocked(db: &Connection, target: &RoleInfo) -> Result<Option<EngineError>, EngineError> {
    // An ended binding still counts: the role has had a holder.
    if any(db, "SELECT 1 FROM crew_binding WHERE role = ?1", &target.id)? {
        return Ok(Some(EngineError::refused("role_was_held", format!("{} has had a holder.", target.name))));
    }
    if any(db, "SELECT 1 FROM crew_claim WHERE role = ?1 AND state = 'pending'", &target.id)? {
        return Ok(Some(EngineError::refused("claim_pending", format!("A session is waiting to hold {}.", target.name))));
    }
    // Revoked, expired, held and delegated rows count too. The roster does not show where a rule came from.
    if any(db, "SELECT 1 FROM authority_authorization WHERE role = ?1", &target.id)? {
        return Ok(Some(EngineError::refused("rules_exist", format!("{} already has rules or a history of them.", target.name))));
    }
    Ok(None)
}

pub(crate) fn limit_to_messaging(ctx: &mut Ctx<'_>, input: Value) -> Result<Value, EngineError> {
    if !is_owner(ctx.caller) {
        return Err(owner_only(Limit::NAME));
    }
    let Some((key, _)) = ctx.key else {
        return Err(EngineError::bad_input("idempotency_key", "A messaging limit needs an idempotency key."));
    };
    crate::registry::threads::check_key(key)?;
    let input: Confirmed = serde_json::from_value(input).map_err(|e| EngineError::bad_input("", e.to_string()))?;
    let (db, now) = (ctx.db, ctx.now_unix());
    let Some(target) = role(db, &input.role)? else {
        return Err(EngineError::not_found(format!("There is no role {}.", input.role)));
    };
    if let Some(refusal) = blocked(db, &target)? {
        return Err(refusal);
    }
    let shown = proposal(db, &target, now)?;
    if digest(&shown) != input.pin {
        return Err(EngineError::refused("preview_changed", "The role or its rules differ from the preview."));
    }
    let by = actor(ctx.caller);
    let mut written = Vec::new();
    for (capability, scope, _) in pending_defaults(db, &target)?.into_iter().filter(|(c, _, _)| *c != "threads") {
        let row = fresh(&target.id, capability, &scope, Mode::Prohibited, "standing", Source::Owner, "owner", "Limited to messaging.", ctx.now);
        insert(db, &row).internal()?;
        log(
            db,
            now,
            Entry { kind: "authority.granted", role: Some(&target.id), capability: Some(capability), authorization: Some(&row.id), receipt: Some(ctx.receipt), ..Entry::default() },
            &by,
            &json!({ "scope": scope, "mode": Mode::Prohibited, "source": row.source, "parent": row.parent }),
        )?;
        written.push(row.id);
    }
    let result = first_binding(db, &target, now)?;
    if json!(result) != shown["after"] {
        return Err(EngineError::internal("The written rules differ from the preview."));
    }
    Ok(json!({ "role": target.id, "authorizations": written, "first_binding": result }))
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Asked {
    role: String,
}

/// The [`proposal`] and its pin, or the reason [`limit`] would refuse the role now and nothing to confirm.
pub(crate) fn preview_messaging_limit(ctx: &mut Ctx<'_>, input: Value) -> Result<Value, EngineError> {
    if !is_owner(ctx.caller) {
        return Err(owner_only(Preview::NAME));
    }
    let input: Asked = serde_json::from_value(input).map_err(|e| EngineError::bad_input("", e.to_string()))?;
    let Some(target) = role(ctx.db, &input.role)? else {
        return Err(EngineError::not_found(format!("There is no role {}.", input.role)));
    };
    if let Some(refusal) = blocked(ctx.db, &target)? {
        return Ok(json!({"role":target.id,"title":target.title,"blocked":refusal.details["reason"],"proposal":null,"pin":null}));
    }
    let shown = proposal(ctx.db, &target, ctx.now_unix())?;
    let pin = digest(&shown);
    Ok(json!({"role":target.id,"title":target.title,"blocked":null,"proposal":shown,"pin":pin}))
}
