//! The crew structure: who each role reports to and what it answers for, as the owner arranges them. It describes
//! the crew and decides nothing. No authorization, binding or refusal reads it, so a role gains nothing from the
//! roles under it. Both operations are the owner's alone, by credential.

use std::collections::{HashMap, HashSet};

use marlotte_engine_api::{
    Caller, CrewSetStructure, EngineError, Operation, PlacedRole, ReadStructure, SetStructure, Structure, StructureRole, RESPONSIBILITIES_MAX,
};
use rusqlite::{params, Connection, OptionalExtension};

use crate::engine::Ctx;
use crate::store::Internal;

use super::authority::{is_owner, owner_only};
use super::crew::{caller_name, slug};
use super::threads::check_key;

/// Refuse before replay or the general authority gate can create a permission request.
pub(crate) fn before_replay(caller: &Caller, op: &str) -> Result<(), EngineError> {
    use marlotte_engine_api::{AuthorityLimitToMessaging, AuthorityPreviewMessagingLimit, ThreadsPostToHolder};
    let restricted = matches!(op, CrewSetStructure::NAME | AuthorityLimitToMessaging::NAME |
        AuthorityPreviewMessagingLimit::NAME | ThreadsPostToHolder::NAME);
    if restricted && !is_owner(caller) {
        return Err(owner_only(op));
    }
    Ok(())
}

pub(crate) fn structure(ctx: &mut Ctx<'_>, input: ReadStructure) -> Result<Structure, EngineError> {
    if !is_owner(ctx.caller) {
        return Err(owner_only("crew.structure"));
    }
    slug("scope.ship", &input.scope.ship)?;
    current(ctx.db, input.scope.ship)
}

pub(crate) fn set_structure(ctx: &mut Ctx<'_>, input: SetStructure) -> Result<Structure, EngineError> {
    if !is_owner(ctx.caller) {
        return Err(owner_only("crew.set_structure"));
    }
    let Some((key, _)) = ctx.key else {
        return Err(EngineError::bad_input(
            "idempotency_key",
            "crew.set_structure needs an idempotency key, so a retry never changes the structure twice.",
        ));
    };
    check_key(key)?;
    let SetStructure { scope, expected_revision, roles } = input;
    slug("scope.ship", &scope.ship)?;
    let now = current(ctx.db, scope.ship)?;
    if expected_revision != now.revision {
        return Err(EngineError::refused(
            "stale_revision",
            format!(
                "{}'s crew structure is at revision {}, not {expected_revision}. Read it again and make the change there.",
                now.ship, now.revision
            ),
        )
        .with("revision", now.revision));
    }
    check(ctx.db, &now, &roles)?;

    let revision = now.revision + 1;
    ctx.db
        .execute(
            "INSERT INTO crew_structure (ship, revision, roles, set_by, set_at) VALUES (?1, ?2, ?3, ?4, ?5)",
            params![now.ship, revision, roles.len(), caller_name(ctx.caller), ctx.now_unix()],
        )
        .internal()?;
    for role in &roles {
        ctx.db
            .execute(
                "INSERT INTO crew_structure_role (ship, revision, role, reports_to, responsibilities)
                 VALUES (?1, ?2, ?3, ?4, ?5)",
                params![now.ship, revision, role.id, role.reports_to, role.responsibilities],
            )
            .internal()?;
    }
    current(ctx.db, now.ship)
}

/// Every role registered in `ship`, each with its place in the newest snapshot. A role registered since has none.
/// A snapshot holding fewer roles than it recorded is refused: read as it is, it would pass a lost place for a role
/// registered since.
fn current(db: &Connection, ship: String) -> Result<Structure, EngineError> {
    let (revision, recorded): (u32, usize) = db
        .query_row(
            "SELECT revision, roles FROM crew_structure WHERE ship = ?1 ORDER BY revision DESC LIMIT 1",
            [&ship],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .optional()
        .internal()?
        .unwrap_or((0, 0));
    let mut placed = 0;
    let roles = db
        .prepare(
            "SELECT r.id, r.name, r.title, s.reports_to, s.responsibilities, s.role IS NOT NULL FROM crew_role r
             LEFT JOIN crew_structure_role s ON s.ship = r.ship AND s.revision = ?2 AND s.role = r.id
             WHERE r.ship = ?1 ORDER BY r.name",
        )
        .and_then(|mut stmt| {
            stmt.query_map(params![ship, revision], |r| {
                placed += usize::from(r.get::<_, bool>(5)?);
                Ok(StructureRole {
                    id: r.get(0)?,
                    name: r.get(1)?,
                    title: r.get(2)?,
                    reports_to: r.get(3)?,
                    responsibilities: r.get(4)?,
                })
            })?
            .collect()
        })
        .internal()?;
    if placed != recorded {
        return Err(EngineError::internal(format!(
            "{ship}'s crew structure at revision {revision} recorded {recorded} roles and holds {placed}."
        ))
        .with("reason", "structure_incomplete")
        .with("revision", revision));
    }
    Ok(Structure { ship, revision, roles })
}

/// Refuses a snapshot that does not place each of the Ship's registered roles exactly once, in a tree.
fn check(db: &Connection, now: &Structure, roles: &[PlacedRole]) -> Result<(), EngineError> {
    let roster: HashSet<&str> = now.roles.iter().map(|r| r.id.as_str()).collect();
    if roster.is_empty() {
        return Err(EngineError::refused("no_roles", format!("{} has no registered roles to arrange.", now.ship)));
    }
    let mut parents: HashMap<&str, Option<&str>> = HashMap::new();
    for (at, role) in roles.iter().enumerate() {
        let field = format!("roles[{at}].id");
        if !roster.contains(role.id.as_str()) {
            return Err(not_in_ship(db, &field, &role.id, &now.ship)?);
        }
        if parents.insert(&role.id, role.reports_to.as_deref()).is_some() {
            return Err(invalid("duplicate_role", &field, format!("{} is listed more than once.", role.id)));
        }
        if let Some(text) = &role.responsibilities {
            responsibilities(&format!("roles[{at}].responsibilities"), text)?;
        }
    }
    let missing: Vec<&str> =
        now.roles.iter().map(|r| r.id.as_str()).filter(|id| !parents.contains_key(id)).collect();
    if !missing.is_empty() {
        return Err(EngineError::refused(
            "stale_roster",
            format!("{} has roles this structure leaves out: {}. Read it again and place each one.", now.ship, missing.join(", ")),
        )
        .with("roles", missing));
    }
    for (at, role) in roles.iter().enumerate() {
        let field = format!("roles[{at}].reports_to");
        let Some(parent) = role.reports_to.as_deref() else { continue };
        if !roster.contains(parent) {
            return Err(not_in_ship(db, &field, parent, &now.ship)?);
        }
        if parent == role.id {
            return Err(invalid("reports_to_self", &field, format!("{parent} cannot report to itself.")));
        }
    }
    for (at, role) in roles.iter().enumerate() {
        // A chain with no cycle has fewer steps than there are roles, so this ends even below a cycle, and the
        // roles of the cycle itself are the ones reported.
        let mut above = parents[role.id.as_str()];
        for _ in 0..roles.len() {
            let Some(id) = above else { break };
            if id == role.id {
                let message = format!("{id} would report to itself through the roles above it.");
                return Err(invalid("reporting_cycle", &format!("roles[{at}].reports_to"), message));
            }
            above = parents[id];
        }
    }
    Ok(())
}

fn invalid(reason: &str, field: &str, message: String) -> EngineError {
    EngineError::bad_input(field, message).with("reason", reason)
}

/// Why `id` cannot be in `ship`'s structure: another Ship's role, or no role at all.
fn not_in_ship(db: &Connection, field: &str, id: &str, ship: &str) -> Result<EngineError, EngineError> {
    let elsewhere: bool =
        db.query_row("SELECT EXISTS (SELECT 1 FROM crew_role WHERE id = ?1)", [id], |r| r.get(0)).internal()?;
    Ok(if elsewhere {
        invalid("role_in_another_ship", field, format!("{id} is a role in another Ship, not in {ship}."))
    } else {
        invalid("unknown_role", field, format!("{ship} has no registered role with the id {id}."))
    })
}

fn responsibilities(field: &str, text: &str) -> Result<(), EngineError> {
    let plain = text.chars().all(|c| !c.is_control() || c == '\n' || c == '\t');
    if text.trim().is_empty() || text.len() > RESPONSIBILITIES_MAX || !plain {
        return Err(invalid(
            "responsibilities_invalid",
            field,
            format!(
                "Responsibilities must be plain text of at most {RESPONSIBILITIES_MAX} bytes, with no control \
                 characters but new lines and tabs. Leave them out when there are none."
            ),
        ));
    }
    Ok(())
}
