//! A-013. Check the selected session and post in a single transaction.
use super::*;
use super::super::authority;
use marlotte_engine_api::{Operation, ThreadsPostToHolder as PostToHolder};
use serde::Deserialize;
use serde_json::Value;

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Guarded {
    expected: Expected,
    message: PostMessage,
}

/// What the owner was shown when they wrote the message.
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Expected {
    ship: String,
    voyage: String,
    /// The role's name in `ship`.
    role: String,
    binding: String,
    epoch: i64,
}

pub(crate) fn post_to_holder(ctx: &mut Ctx<'_>, input: Value) -> Result<Posted, EngineError> {
    if !authority::is_owner(ctx.caller) {
        return Err(authority::owner_only(PostToHolder::NAME));
    }
    let Guarded { expected, message } =
        serde_json::from_value(input).map_err(|e| EngineError::bad_input("", e.to_string()))?;
    if !already_posted(ctx)? {
        check_expected(ctx.db, &message.thread, &expected)?;
    }
    post(ctx, message)
}

/// Whether the owner already has a message under this key. `post` then answers from that message and never writes,
/// so a retry learns the first outcome even when `dispatch` no longer remembers the key.
fn already_posted(ctx: &Ctx<'_>) -> Result<bool, EngineError> {
    let Some((key, _)) = ctx.key else { return Ok(false) };
    ctx.db
        .query_row("SELECT EXISTS (SELECT 1 FROM crew_message WHERE from_party = ?1 AND key = ?2)", [OWNER_PARTY, key], |r| r.get(0))
        .internal()
}

fn check_expected(db: &Connection, thread: &str, expected: &Expected) -> Result<(), EngineError> {
    participant(db, thread, OWNER_PARTY)?;
    let scope: (String, Option<String>) =
        db.query_row("SELECT ship, voyage FROM crew_thread WHERE id = ?1", [thread], |r| Ok((r.get(0)?, r.get(1)?))).internal()?;
    if scope.0 != expected.ship || scope.1.as_ref() != Some(&expected.voyage) {
        return Err(EngineError::refused("wrong_scope", "The thread belongs to another Ship or Voyage."));
    }
    let role: Option<String> = db
        .query_row("SELECT id FROM crew_role WHERE ship = ?1 AND name = ?2", [&expected.ship, &expected.role], |r| r.get(0))
        .optional()
        .internal()?;
    let others: Vec<String> = db
        .prepare("SELECT party FROM crew_thread_party WHERE thread = ?1 AND party != ?2")
        .and_then(|mut stmt| stmt.query_map([thread, OWNER_PARTY], |r| r.get(0))?.collect())
        .internal()?;
    let Some(role) = role.filter(|role| others == [role.as_str()]) else {
        return Err(EngineError::refused("wrong_participants", "The thread is not between the owner and that role alone."));
    };
    let holder: Option<(String, i64)> = db
        .query_row("SELECT id, epoch FROM crew_binding WHERE role = ?1 AND ended_at IS NULL", [&role], |r| Ok((r.get(0)?, r.get(1)?)))
        .optional()
        .internal()?;
    if holder != Some((expected.binding.clone(), expected.epoch)) {
        return Err(EngineError::refused("holder_changed", "Another session, or none, holds that role now."));
    }
    Ok(())
}
