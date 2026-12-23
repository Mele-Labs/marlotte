//! Delegated authority (A-011): authorizations, requests, uses, outcomes, usage and the authority log, checked in
//! each call's write transaction. Built only under `--cfg crew_messaging`.
//!
//! A binding caller holds a capability only through an authorization row. The owner, proved by the owner token, is
//! not checked here. Rows are never edited: a change revokes the row and writes a successor that names it in
//! `replaces`, and a revocation cascades down the `parent` chain in the same commit.

use marlotte_engine_api::{
    Answer, AuthorityDecidedData, AuthorityOutcomeData, AuthorityRequestClosedData, AuthorityRequestedData,
    AuthorityUsedData, AuthorizationShown, Caller, Decide, Decided, EngineError, ErrorCode, Grant, Granted, History,
    HistoryEntry, HistoryPage, HoldReleased, Kind, Mode, ModeSet, OutcomeKind, OutcomeRecorded, RecordOutcome,
    RecordUsage, ReleaseHold, RequestAuthority, RequestKind, RequestState, Requested, Revoke, Revoked, Rule, SetMode,
    Source, UsageRecorded, UseExternal, UseRecorded, AUTHORITY_DECIDED, AUTHORITY_OUTCOME, AUTHORITY_REQUESTED,
    AUTHORITY_REQUEST_CLOSED, AUTHORITY_USED, BUDGET_PERIODS, CAPABILITIES,
};
use rusqlite::{params, Connection, OptionalExtension};
use serde_json::{json, Value};
use time::OffsetDateTime;

use crate::clock::rfc3339;
use crate::engine::Ctx;
use crate::ids::ulid;
use crate::store::{self, Internal};

pub(crate) mod preview;
use super::crew::role_ref;
use super::sha256_hex;

/// A one-time allowance, and a request, lasts a day.
const DAY: i64 = 86_400;
/// The role whose defaults are First mate's. A role's name grants nothing by itself: it only picks the defaults
/// its first binding creates.
pub(crate) const FIRST_MATE: &str = "first-mate";
/// History pages hold this many entries.
const PAGE: u64 = 100;

/// The Ship's consequential list when it has none yet (A-011, Merges).
const CONSEQUENTIAL_PATHS: [&str; 12] = [
    "crates/marlotte-engine/src/store/",
    "crates/marlotte-engine/src/registry/authority.rs",
    "crates/marlotte-engine/src/registry/crew.rs",
    "docs/amendments/",
    "docs/contracts/",
    "docs/fleet/",
    "docs/DIRECTION.md",
    "docs/DECISIONS.md",
    "docs/design/principles.md",
    ".github/workflows/",
    ".claude/settings*.json",
    ".claude/settings.json",
];

// ---------------------------------------------------------------------------------------------------------------
// Values

fn source_of(s: &str) -> Option<Source> {
    match s {
        "default" => Some(Source::Default),
        "owner" => Some(Source::Owner),
        "delegated" => Some(Source::Delegated),
        "migrated" => Some(Source::Migrated),
        _ => None,
    }
}

fn source_str(s: Source) -> &'static str {
    match s {
        Source::Default => "default",
        Source::Owner => "owner",
        Source::Delegated => "delegated",
        Source::Migrated => "migrated",
    }
}

fn request_kind_str(k: RequestKind) -> &'static str {
    match k {
        RequestKind::Bind => "bind",
        RequestKind::Grant => "grant",
        RequestKind::Mode => "mode",
        RequestKind::External => "external",
    }
}

fn request_kind_of(s: &str) -> RequestKind {
    match s {
        "bind" => RequestKind::Bind,
        "mode" => RequestKind::Mode,
        "external" => RequestKind::External,
        _ => RequestKind::Grant,
    }
}

fn state_of(s: &str) -> RequestState {
    match s {
        "allowed" => RequestState::Allowed,
        "declined" => RequestState::Declined,
        "withdrawn" => RequestState::Withdrawn,
        "superseded" => RequestState::Superseded,
        "expired" => RequestState::Expired,
        _ => RequestState::Pending,
    }
}

/// A scope, parsed. `app` covers only itself; `ship:S` covers itself, every Voyage, and every role of Ship S.
#[derive(Clone, Debug, PartialEq, Eq)]
enum Scope {
    Ship(String),
    Voyage(String),
    Role(String),
    App,
}

fn parse_scope(s: &str) -> Option<Scope> {
    if s == "app" {
        return Some(Scope::App);
    }
    let (kind, id) = s.split_once(':')?;
    if id.is_empty() || id.contains(char::is_whitespace) {
        return None;
    }
    match kind {
        "ship" => Some(Scope::Ship(id.to_owned())),
        "voyage" => Some(Scope::Voyage(id.to_owned())),
        "role" => Some(Scope::Role(id.to_owned())),
        _ => None,
    }
}

fn specificity(s: &str) -> u8 {
    match parse_scope(s) {
        Some(Scope::Voyage(_) | Scope::Role(_)) => 2,
        _ => 1,
    }
}

/// Whether `outer` covers `inner`. Voyages carry no Ship yet, so a Ship scope covers every Voyage only while roles
/// are registered for one Ship. Once there is a second, it covers none (A-011, fail closed): the call then needs a
/// Voyage-scoped authorization. Recording a Voyage's Ship lifts this.
fn covers(conn: &Connection, outer: &str, inner: &str) -> Result<bool, EngineError> {
    if outer == inner {
        return Ok(true);
    }
    Ok(match (parse_scope(outer), parse_scope(inner)) {
        (Some(Scope::Ship(_)), Some(Scope::Voyage(_))) => conn
            .query_row("SELECT count(DISTINCT ship) <= 1 FROM crew_role", [], |r| r.get(0))
            .internal()?,
        (Some(Scope::Ship(ship)), Some(Scope::Role(role))) => conn
            .query_row("SELECT ship = ?2 FROM crew_role WHERE id = ?1", params![role, ship], |r| r.get(0))
            .optional()
            .internal()?
            .unwrap_or(false),
        _ => false,
    })
}

fn check_capability(field: &str, capability: &str) -> Result<(), EngineError> {
    if CAPABILITIES.contains(&capability) {
        Ok(())
    } else {
        Err(EngineError::bad_input(field, format!("{capability} is not a capability this Engine knows.")))
    }
}

fn check_scope(field: &str, scope: &str) -> Result<(), EngineError> {
    parse_scope(scope).map(drop).ok_or_else(|| {
        EngineError::bad_input(field, format!("{scope} is not a scope: use ship:<id>, voyage:<id>, role:<id> or app."))
    })
}

/// Checks a capability's conditions against the registry. Only `external.paid_runs` has a condition kind.
fn check_conditions(capability: &str, scope: &str, conditions: Option<&Value>, needed: bool) -> Result<(), EngineError> {
    if capability != "external.paid_runs" {
        if conditions.is_some() {
            return Err(EngineError::bad_input("conditions", format!("{capability} takes no conditions.")));
        }
        return Ok(());
    }
    if !matches!(parse_scope(scope), Some(Scope::Ship(_))) {
        return Err(EngineError::bad_input("scope", "external.paid_runs is authorized on a Ship scope."));
    }
    let Some(conditions) = conditions else {
        if needed {
            return Err(EngineError::bad_input("conditions", "external.paid_runs needs a provider and a budget."));
        }
        return Ok(());
    };
    budget_of(conditions).map(drop).ok_or_else(|| {
        EngineError::bad_input(
            "conditions",
            "Conditions are { provider, account?, budget: { unit, limit, period: month | none } } and nothing else.",
        )
    })
}

/// Paid-run conditions, read strictly: an unknown key makes them unknown, and unknown conditions grant nothing.
#[derive(Clone, Debug, PartialEq)]
struct Budget {
    provider: String,
    account: Option<String>,
    unit: String,
    limit: i64,
    period: String,
}

fn budget_of(conditions: &Value) -> Option<Budget> {
    let map = conditions.as_object()?;
    if map.keys().any(|k| !["provider", "account", "budget"].contains(&k.as_str())) {
        return None;
    }
    let provider = map.get("provider")?.as_str().filter(|s| !s.is_empty())?.to_owned();
    let account = match map.get("account") {
        None | Some(Value::Null) => None,
        Some(v) => Some(v.as_str()?.to_owned()),
    };
    let budget = map.get("budget")?.as_object()?;
    if budget.keys().any(|k| !["unit", "limit", "period"].contains(&k.as_str())) {
        return None;
    }
    let unit = budget.get("unit")?.as_str().filter(|s| !s.is_empty())?.to_owned();
    let limit = budget.get("limit")?.as_i64().filter(|l| *l >= 0)?;
    let period = budget.get("period")?.as_str().filter(|p| BUDGET_PERIODS.contains(p))?.to_owned();
    Some(Budget { provider, account, unit, limit, period })
}

fn parse_time(field: &str, at: &str) -> Result<i64, EngineError> {
    OffsetDateTime::parse(at, &time::format_description::well_known::Rfc3339)
        .map(|t| t.unix_timestamp())
        .map_err(|_| EngineError::bad_input(field, format!("{field} must be an RFC 3339 time.")))
}

fn digest(subject: &Value) -> String {
    sha256_hex(store::canonical("subject", 1, subject).as_bytes())
}

fn actor(caller: &Caller) -> String {
    format!("{}:{}", caller.kind.as_str(), caller.id)
}

/// Whether a binding proved this caller as some Ship's First mate. `caller.id` is `<role>@<ship>` for a binding, set
/// by `resolve` from the store.
pub(crate) fn is_first_mate(caller: &Caller) -> bool {
    caller.binding.is_some() && caller.id.split_once('@').is_some_and(|(name, _)| name == FIRST_MATE)
}

pub(crate) fn is_owner(caller: &Caller) -> bool {
    caller.authenticated && caller.binding.is_none()
}

// ---------------------------------------------------------------------------------------------------------------
// Errors

fn no_authorization(capability: &str, scope: &str) -> EngineError {
    EngineError::new(
        ErrorCode::Forbidden,
        format!("This role holds no authorization for {capability} on {scope}. Ask the owner with authority.request."),
    )
    .with("reason", "no_authorization")
    .with("capability", capability)
    .with("scope", scope)
}

fn escalation(message: impl Into<String>) -> EngineError {
    EngineError::refused("escalation_requires_owner", message)
}

pub(crate) fn owner_only(op: &str) -> EngineError {
    EngineError::new(ErrorCode::Forbidden, format!("Only the owner can call {op}.")).with("reason", "owner_only")
}

// ---------------------------------------------------------------------------------------------------------------
// Authorizations

/// One authorization row, with when it was consumed.
#[derive(Clone, Debug)]
pub(crate) struct Auth {
    id: String,
    role: String,
    capability: String,
    scope: String,
    mode: String,
    kind: String,
    source: String,
    granted_by: String,
    parent: Option<String>,
    delegable: bool,
    request: Option<String>,
    subject_digest: Option<String>,
    binding: Option<String>,
    conditions: Option<String>,
    not_after: Option<i64>,
    held: bool,
    replaces: Option<String>,
    reason: String,
    created_at: i64,
    revoked_at: Option<i64>,
    revoked_by: Option<String>,
    consumed_at: Option<i64>,
}

const SELECT: &str = "SELECT a.id, a.role, a.capability, a.scope, a.mode, a.kind, a.source, a.granted_by, a.parent,
    a.delegable, a.request, a.subject_digest, a.binding, a.conditions, a.not_after, a.held, a.replaces, a.reason,
    a.created_at, a.revoked_at, a.revoked_by, c.at
    FROM authority_authorization a LEFT JOIN authority_consumed c ON c.authorization = a.id";

fn read_auth(r: &rusqlite::Row<'_>) -> rusqlite::Result<Auth> {
    Ok(Auth {
        id: r.get(0)?,
        role: r.get(1)?,
        capability: r.get(2)?,
        scope: r.get(3)?,
        mode: r.get(4)?,
        kind: r.get(5)?,
        source: r.get(6)?,
        granted_by: r.get(7)?,
        parent: r.get(8)?,
        delegable: r.get(9)?,
        request: r.get(10)?,
        subject_digest: r.get(11)?,
        binding: r.get(12)?,
        conditions: r.get(13)?,
        not_after: r.get(14)?,
        held: r.get(15)?,
        replaces: r.get(16)?,
        reason: r.get(17)?,
        created_at: r.get(18)?,
        revoked_at: r.get(19)?,
        revoked_by: r.get(20)?,
        consumed_at: r.get(21)?,
    })
}

fn auths(conn: &Connection, filter: &str, args: impl rusqlite::Params) -> Result<Vec<Auth>, EngineError> {
    conn.prepare(&format!("{SELECT} WHERE {filter} ORDER BY a.rowid"))
        .and_then(|mut stmt| stmt.query_map(args, read_auth)?.collect())
        .internal()
}

fn auth(conn: &Connection, id: &str) -> Result<Option<Auth>, EngineError> {
    Ok(auths(conn, "a.id = ?1", [id])?.pop())
}

impl Auth {
    fn mode(&self) -> Option<Mode> {
        Mode::parse(&self.mode)
    }

    fn rule(&self) -> Rule {
        Rule { mode: self.mode().unwrap_or(Mode::Prohibited), source: source_of(&self.source).unwrap_or(Source::Owner) }
    }

    fn one_time(&self) -> bool {
        self.kind == "one_time"
    }

    fn budget(&self) -> Option<Budget> {
        serde_json::from_str::<Value>(self.conditions.as_deref()?).ok().as_ref().and_then(budget_of)
    }

    /// Every stored value is in the registry. A row that holds an unknown one grants nothing.
    fn known(&self) -> bool {
        CAPABILITIES.contains(&self.capability.as_str())
            && self.mode().is_some()
            && ["standing", "one_time"].contains(&self.kind.as_str())
            && source_of(&self.source).is_some()
            && parse_scope(&self.scope).is_some()
            && match &self.conditions {
                None => true,
                Some(_) => self.capability == "external.paid_runs" && self.budget().is_some(),
            }
    }

    fn expired(&self, now: i64) -> bool {
        self.not_after.is_some_and(|t| now > t)
    }

    /// Not revoked, consumed, expired or held, and wholly known.
    fn live(&self, now: i64) -> bool {
        self.revoked_at.is_none() && self.consumed_at.is_none() && !self.expired(now) && !self.held && self.known()
    }

    fn shown(&self, conn: &Connection) -> Result<AuthorizationShown, EngineError> {
        let title: String = conn
            .query_row("SELECT title FROM crew_role WHERE id = ?1", [&self.role], |r| r.get(0))
            .optional()
            .internal()?
            .unwrap_or_default();
        Ok(AuthorizationShown {
            id: self.id.clone(),
            role: role_ref(&self.role, &title),
            capability: self.capability.clone(),
            scope: self.scope.clone(),
            mode: self.mode().unwrap_or(Mode::Prohibited),
            kind: if self.one_time() { Kind::OneTime } else { Kind::Standing },
            source: source_of(&self.source).unwrap_or(Source::Owner),
            granted_by: self.granted_by.clone(),
            parent: self.parent.clone(),
            delegable: self.delegable,
            request: self.request.clone(),
            subject_digest: self.subject_digest.clone(),
            held: self.held,
            replaces: self.replaces.clone(),
            consumed_at: self.consumed_at.map(rfc3339),
            conditions: self.conditions.as_deref().and_then(|c| serde_json::from_str(c).ok()),
            not_after: self.not_after.map(rfc3339),
            reason: self.reason.clone(),
            created_at: rfc3339(self.created_at),
            revoked_at: self.revoked_at.map(rfc3339),
            revoked_by: self.revoked_by.clone(),
        })
    }
}

/// A new row, before it is written.
#[allow(clippy::too_many_arguments)]
fn fresh(role: &str, capability: &str, scope: &str, mode: Mode, kind: &str, source: Source, granted_by: &str, reason: &str, now: OffsetDateTime) -> Auth {
    Auth {
        id: format!("au_{}", ulid(now)),
        role: role.to_owned(),
        capability: capability.to_owned(),
        scope: scope.to_owned(),
        mode: mode.as_str().to_owned(),
        kind: kind.to_owned(),
        source: source_str(source).to_owned(),
        granted_by: granted_by.to_owned(),
        parent: None,
        delegable: false,
        request: None,
        subject_digest: None,
        binding: None,
        conditions: None,
        not_after: None,
        held: false,
        replaces: None,
        reason: reason.to_owned(),
        created_at: now.unix_timestamp(),
        revoked_at: None,
        revoked_by: None,
        consumed_at: None,
    }
}

fn insert(conn: &Connection, a: &Auth) -> rusqlite::Result<()> {
    conn.execute(
        "INSERT INTO authority_authorization (id, role, capability, scope, mode, kind, source, granted_by, parent,
             delegable, request, subject_digest, binding, conditions, not_after, held, replaces, reason, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17, ?18, ?19)",
        params![
            a.id, a.role, a.capability, a.scope, a.mode, a.kind, a.source, a.granted_by, a.parent, a.delegable,
            a.request, a.subject_digest, a.binding, a.conditions, a.not_after, a.held, a.replaces, a.reason,
            a.created_at
        ],
    )
    .map(drop)
}

/// Revokes `id` and every live row whose parent chain leads to it, in this transaction.
fn revoke_tree(conn: &Connection, id: &str, by: &str, now: i64) -> Result<Vec<String>, EngineError> {
    let ids: Vec<String> = conn
        .prepare(
            "WITH RECURSIVE tree(id) AS (
                 SELECT ?1 UNION SELECT a.id FROM authority_authorization a JOIN tree ON a.parent = tree.id
             )
             SELECT a.id FROM authority_authorization a JOIN tree ON tree.id = a.id WHERE a.revoked_at IS NULL
             ORDER BY a.rowid",
        )
        .and_then(|mut stmt| stmt.query_map([id], |r| r.get(0))?.collect())
        .internal()?;
    for id in &ids {
        conn.execute(
            "UPDATE authority_authorization SET revoked_at = ?2, revoked_by = ?3 WHERE id = ?1",
            params![id, now, by],
        )
        .internal()?;
    }
    Ok(ids)
}

/// What a replacement changes. Everything else is copied.
#[derive(Default)]
struct Change {
    mode: Option<Mode>,
    scope: Option<String>,
    held: Option<bool>,
    conditions: Option<Option<String>>,
}

#[derive(Default)]
struct Replaced {
    successor: String,
    children: Vec<String>,
    revoked: Vec<String>,
}

/// Replaces `a` with a successor carrying `change`, and its live children with successors under it: each child is
/// clamped to the new mode, and a child whose scope falls outside the new scope is revoked with its own children.
fn replace(conn: &Connection, a: &Auth, change: &Change, parent: Option<&str>, by: &str, now: OffsetDateTime, out: &mut Replaced) -> Result<String, EngineError> {
    let at = now.unix_timestamp();
    conn.execute(
        "UPDATE authority_authorization SET revoked_at = ?2, revoked_by = ?3 WHERE id = ?1",
        params![a.id, at, by],
    )
    .internal()?;
    let mut next = a.clone();
    next.id = format!("au_{}", ulid(now));
    next.replaces = Some(a.id.clone());
    next.created_at = at;
    next.revoked_at = None;
    next.revoked_by = None;
    if let Some(parent) = parent {
        next.parent = Some(parent.to_owned());
    }
    if let Some(mode) = change.mode {
        next.mode = mode.as_str().to_owned();
    }
    if let Some(scope) = &change.scope {
        next.scope = scope.clone();
    }
    if let Some(held) = change.held {
        next.held = held;
    }
    if let Some(conditions) = &change.conditions {
        next.conditions = conditions.clone();
    }
    insert(conn, &next).internal()?;
    let children = auths(conn, "a.parent = ?1 AND a.revoked_at IS NULL", [&a.id])?;
    let ceiling = next.mode();
    for child in children {
        if !covers(conn, &next.scope, &child.scope)? {
            out.revoked.extend(revoke_tree(conn, &child.id, by, at)?);
            continue;
        }
        let clamp = match (child.mode(), ceiling) {
            (Some(mode), Some(ceiling)) if mode > ceiling => Some(ceiling),
            _ => None,
        };
        let id = replace(conn, &child, &Change { mode: clamp, ..Change::default() }, Some(&next.id), by, now, out)?;
        out.children.push(id);
    }
    Ok(next.id)
}

// ---------------------------------------------------------------------------------------------------------------
// Roles

/// A role, and the binding that speaks for it when a binding called.
#[derive(Clone, Debug)]
pub(crate) struct RoleInfo {
    id: String,
    name: String,
    ship: String,
    title: String,
    binding: Option<String>,
    epoch: Option<u32>,
}

impl RoleInfo {
    fn reference(&self) -> marlotte_engine_api::Ref {
        role_ref(&self.id, &self.title)
    }

    fn given_by(&self) -> String {
        format!("{}@{}", self.id, self.epoch.unwrap_or(0))
    }
}

fn role(conn: &Connection, id: &str) -> Result<Option<RoleInfo>, EngineError> {
    conn.query_row("SELECT id, name, ship, title FROM crew_role WHERE id = ?1", [id], |r| {
        Ok(RoleInfo { id: r.get(0)?, name: r.get(1)?, ship: r.get(2)?, title: r.get(3)?, binding: None, epoch: None })
    })
    .optional()
    .internal()
}

fn role_of_binding(conn: &Connection, binding: &str) -> Result<Option<(RoleInfo, bool)>, EngineError> {
    conn.query_row(
        "SELECT r.id, r.name, r.ship, r.title, b.id, b.epoch, b.ended_at IS NULL
         FROM crew_binding b JOIN crew_role r ON r.id = b.role WHERE b.id = ?1",
        [binding],
        |r| {
            Ok((
                RoleInfo {
                    id: r.get(0)?,
                    name: r.get(1)?,
                    ship: r.get(2)?,
                    title: r.get(3)?,
                    binding: Some(r.get(4)?),
                    epoch: Some(r.get(5)?),
                },
                r.get(6)?,
            ))
        },
    )
    .optional()
    .internal()
}

fn caller_role(conn: &Connection, caller: &Caller) -> Result<Option<RoleInfo>, EngineError> {
    let Some(binding) = &caller.binding else { return Ok(None) };
    Ok(role_of_binding(conn, binding)?.map(|(role, _)| role))
}

// ---------------------------------------------------------------------------------------------------------------
// Defaults

/// The authorizations a role's first binding creates (A-011, Defaults): capability, scope and mode.
fn defaults(name: &str, ship: &str) -> Vec<(&'static str, String, Mode)> {
    let at_ship = format!("ship:{ship}");
    let table: &[(&str, Mode)] = if name == FIRST_MATE {
        &[
            ("voyage.read", Mode::Automatic),
            ("voyage.write", Mode::Automatic),
            ("threads", Mode::Automatic),
            ("assignments.manage", Mode::Automatic),
            // Held by the role, so a handoff that rebinds it keeps the same row.
            ("narrative.write", Mode::Automatic),
            ("voyage.close", Mode::Notify),
            ("crew.bind", Mode::Notify),
            ("crew.roles", Mode::Notify),
            ("authority.delegate", Mode::Notify),
            ("ship.settings", Mode::Notify),
            ("app.settings", Mode::ApprovalRequired),
            // A consequential change, or a missing or failing fact, is `approval_required` at use.
            ("external.merge", Mode::Notify),
            ("external.release", Mode::ApprovalRequired),
        ]
    } else {
        &[
            ("voyage.read", Mode::Automatic),
            ("voyage.write", Mode::Automatic),
            ("threads", Mode::Automatic),
            ("external.release", Mode::ApprovalRequired),
            ("voyage.close", Mode::Prohibited),
            ("assignments.manage", Mode::Prohibited),
            ("crew.bind", Mode::Prohibited),
            ("crew.roles", Mode::Prohibited),
            ("authority.delegate", Mode::Prohibited),
            ("ship.settings", Mode::Prohibited),
            ("app.settings", Mode::Prohibited),
            ("external.merge", Mode::Prohibited),
        ]
    };
    table
        .iter()
        .map(|(capability, mode)| {
            let scope = if *capability == "app.settings" { "app".to_owned() } else { at_ship.clone() };
            (*capability, scope, *mode)
        })
        .collect()
}

/// The defaults binding `role` would create now: none once the role has had defaults or migrated rows, and none
/// for a capability an unrevoked row of the role already covers.
fn pending_defaults(conn: &Connection, role: &RoleInfo) -> Result<Vec<(&'static str, String, Mode)>, EngineError> {
    let had: bool = conn
        .query_row(
            "SELECT EXISTS (SELECT 1 FROM authority_authorization WHERE role = ?1 AND source IN ('default', 'migrated'))",
            [&role.id],
            |r| r.get(0),
        )
        .internal()?;
    if had {
        return Ok(Vec::new());
    }
    uncovered(conn, &role.id, defaults(&role.name, &role.ship))
}

fn uncovered(conn: &Connection, role: &str, wanted: Vec<(&'static str, String, Mode)>) -> Result<Vec<(&'static str, String, Mode)>, EngineError> {
    let mut out = Vec::new();
    for (capability, scope, mode) in wanted {
        let covered: bool = conn
            .query_row(
                "SELECT EXISTS (SELECT 1 FROM authority_authorization WHERE role = ?1 AND capability = ?2 AND revoked_at IS NULL)",
                params![role, capability],
                |r| r.get(0),
            )
            .internal()?;
        if !covered {
            out.push((capability, scope, mode));
        }
    }
    Ok(out)
}

fn write_defaults(conn: &Connection, role: &str, rows: &[(&'static str, String, Mode)], held: bool, now: OffsetDateTime) -> rusqlite::Result<()> {
    for (capability, scope, mode) in rows {
        let mut a = fresh(role, capability, scope, *mode, "standing", Source::Default, "engine", "The role's default.", now);
        a.held = held;
        insert(conn, &a)?;
    }
    Ok(())
}

// ---------------------------------------------------------------------------------------------------------------
// The log

#[derive(Default)]
struct Entry<'a> {
    kind: &'a str,
    role: Option<&'a str>,
    capability: Option<&'a str>,
    authorization: Option<&'a str>,
    request: Option<&'a str>,
    receipt: Option<&'a str>,
}

fn log(conn: &Connection, at: i64, entry: Entry<'_>, actor: &str, data: &Value) -> Result<(), EngineError> {
    conn.execute(
        "INSERT INTO authority_log (at, kind, role, capability, authorization, request, receipt, actor, data)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)",
        params![at, entry.kind, entry.role, entry.capability, entry.authorization, entry.request, entry.receipt, actor, data.to_string()],
    )
    .map(drop)
    .internal()
}

// ---------------------------------------------------------------------------------------------------------------
// Requests

#[derive(Clone, Debug)]
struct Req {
    id: String,
    kind: String,
    role: String,
    capability: Option<String>,
    scope: Option<String>,
    mode: Option<String>,
    authorization: Option<String>,
    binding: Option<String>,
    claim: Option<String>,
    facts: Option<String>,
    conditions: Option<String>,
    subject: Option<String>,
    subject_digest: Option<String>,
    reason: Option<String>,
    not_after: Option<i64>,
    state: String,
}

fn request(conn: &Connection, id: &str) -> Result<Option<Req>, EngineError> {
    conn.query_row(
        "SELECT id, kind, role, capability, scope, mode, authorization, binding, claim, facts, conditions,
                subject, subject_digest, reason, not_after, state
         FROM authority_request WHERE id = ?1",
        [id],
        |r| {
            Ok(Req {
                id: r.get(0)?,
                kind: r.get(1)?,
                role: r.get(2)?,
                capability: r.get(3)?,
                scope: r.get(4)?,
                mode: r.get(5)?,
                authorization: r.get(6)?,
                binding: r.get(7)?,
                claim: r.get(8)?,
                facts: r.get(9)?,
                conditions: r.get(10)?,
                subject: r.get(11)?,
                subject_digest: r.get(12)?,
                reason: r.get(13)?,
                not_after: r.get(14)?,
                state: r.get(15)?,
            })
        },
    )
    .optional()
    .internal()
}

/// Moves a pending request to `state`, records it and tells the owner.
fn close(ctx: &mut Ctx<'_>, req: &Req, state: &str, by: &str) -> Result<(), EngineError> {
    let db = ctx.db;
    let now = ctx.now_unix();
    // A later replacement or withdrawal cannot change an already elapsed deadline.
    let (state, by) = if req.not_after.is_some_and(|deadline| now >= deadline) {
        ("expired", "engine")
    } else {
        (state, by)
    };
    db.execute(
        "UPDATE authority_request SET state = ?2, decided_by = ?3, decided_at = ?4, receipt = ?5 WHERE id = ?1 AND state = 'pending'",
        params![req.id, state, by, now, ctx.receipt],
    )
    .internal()?;
    // A closed card must not leave its claim available to the direct binding path.
    if req.kind == "bind" && matches!(state, "expired" | "withdrawn" | "superseded") {
        db.execute(
            "UPDATE crew_claim SET state = 'expired', decided_at = ?2 WHERE id = ?1 AND state = 'pending'",
            params![req.claim, now],
        )
        .internal()?;
    }
    let Some(role) = role(db, &req.role)? else { return Ok(()) };
    log(
        db,
        now,
        Entry { kind: AUTHORITY_REQUEST_CLOSED, role: Some(&req.role), capability: req.capability.as_deref(), request: Some(&req.id), receipt: Some(ctx.receipt), ..Entry::default() },
        by,
        &json!({ "state": state }),
    )?;
    ctx.emit(AUTHORITY_REQUEST_CLOSED, &AuthorityRequestClosedData { role: role.reference(), request: req.id.clone(), state: state_of(state) })
}

fn pending_requests(conn: &Connection, filter: &str, args: impl rusqlite::Params) -> Result<Vec<String>, EngineError> {
    conn.prepare(&format!("SELECT id FROM authority_request WHERE state = 'pending' AND ({filter}) ORDER BY rowid"))
        .and_then(|mut stmt| stmt.query_map(args, |r| r.get(0))?.collect())
        .internal()
}

/// What a new request asks.
#[derive(Default)]
struct Ask<'a> {
    kind: &'a str,
    capability: Option<&'a str>,
    scope: Option<&'a str>,
    mode: Option<Mode>,
    authorization: Option<&'a str>,
    rule: Option<Value>,
    subject: Option<&'a Value>,
    facts: Option<&'a Value>,
    conditions: Option<&'a Value>,
    reason: &'a str,
}

/// Raises a request for `role`, superseding a pending one for the same capability, scope and subject.
fn raise(ctx: &mut Ctx<'_>, role: &RoleInfo, ask: Ask<'_>) -> Result<String, EngineError> {
    let db = ctx.db;
    let now = ctx.now_unix();
    let subject_digest = ask.subject.map(digest);
    if let (Some(capability), Some(d)) = (ask.capability, &subject_digest) {
        let unused = auths(db, "a.role = ?1 AND a.capability = ?2 AND a.kind = 'one_time' AND a.subject_digest = ?3", params![role.id, capability, d])?
            .into_iter()
            .any(|a| a.live(now));
        if unused {
            return Err(EngineError::refused(
                "request_closed",
                "The owner already allowed this once, and that allowance is still unused. Use it.",
            ));
        }
    }
    // A gated operation asked again, with the same or other input, while its card is open reuses that card: one
    // pending request per role, operation and scope.
    if let (Some(capability), Some(op)) = (ask.capability, ask.subject.and_then(|s| s.get("op")).and_then(Value::as_str)) {
        if ask.kind == "grant" {
            let open: Option<String> = db
                .query_row(
                    "SELECT id FROM authority_request WHERE state = 'pending' AND role = ?1 AND kind = 'grant' AND capability = ?2
                     AND scope IS ?3 AND json_extract(subject, '$.op') = ?4 ORDER BY created_at DESC LIMIT 1",
                    params![role.id, capability, ask.scope, op],
                    |r| r.get(0),
                )
                .optional()
                .internal()?;
            if let Some(open) = open {
                let req = request(db, &open)?.ok_or_else(|| EngineError::internal("The pending request disappeared."))?;
                if req.not_after.is_none_or(|deadline| now < deadline) {
                    return Ok(open);
                }
                close(ctx, &req, "expired", "engine")?;
            }
        }
    }
    let older = pending_requests(
        db,
        "role = ?1 AND kind <> 'bind' AND capability IS ?2 AND scope IS ?3 AND subject_digest IS ?4",
        params![role.id, ask.capability, ask.scope, subject_digest],
    )?;
    for id in older {
        if let Some(req) = request(db, &id)? {
            close(ctx, &req, "superseded", "engine")?;
        }
    }
    let id = format!("rq_{}", ulid(ctx.now));
    let text = |v: Option<&Value>| v.map(Value::to_string);
    db.execute(
        "INSERT INTO authority_request (id, kind, role, capability, scope, mode, authorization, rule, binding, epoch,
             facts, conditions, subject, subject_digest, reason, not_after, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17)",
        params![
            id,
            ask.kind,
            role.id,
            ask.capability,
            ask.scope,
            ask.mode.map(Mode::as_str),
            ask.authorization,
            text(ask.rule.as_ref()),
            role.binding,
            role.epoch,
            text(ask.facts),
            text(ask.conditions),
            text(ask.subject),
            subject_digest,
            ask.reason,
            now + DAY,
            now
        ],
    )
    .internal()?;
    let by = actor(ctx.caller);
    log(
        db,
        now,
        Entry { kind: AUTHORITY_REQUESTED, role: Some(&role.id), capability: ask.capability, authorization: ask.authorization, request: Some(&id), receipt: Some(ctx.receipt) },
        &by,
        &json!({ "kind": ask.kind, "scope": ask.scope, "subject": ask.subject, "facts": ask.facts, "reason": ask.reason }),
    )?;
    ctx.emit(
        AUTHORITY_REQUESTED,
        &AuthorityRequestedData {
            role: role.reference(),
            request: id.clone(),
            kind: request_kind_of(ask.kind),
            capability: ask.capability.map(str::to_owned),
            scope: ask.scope.map(str::to_owned),
        },
    )?;
    Ok(id)
}

// ---------------------------------------------------------------------------------------------------------------
// Choosing the authorization for a use

/// The standing authorization a use runs under: among live rows that cover the scope, the most specific, then the
/// least automatic. `Err` carries a held row when only held rows cover it.
enum Pick {
    Live(Auth),
    Held(Auth),
    None,
}

fn pick(conn: &Connection, role: &str, capability: &str, scope: &str, now: i64) -> Result<Pick, EngineError> {
    let mut live = Vec::new();
    let mut held = Vec::new();
    for a in auths(conn, "a.role = ?1 AND a.capability = ?2 AND a.kind = 'standing' AND a.revoked_at IS NULL", params![role, capability])? {
        if !a.known() || a.expired(now) || !covers(conn, &a.scope, scope)? {
            continue;
        }
        if a.held {
            held.push(a);
        } else {
            live.push(a);
        }
    }
    let best = |rows: Vec<Auth>| rows.into_iter().max_by_key(|a| (specificity(&a.scope), std::cmp::Reverse(a.mode())));
    if let Some(a) = best(live) {
        return Ok(Pick::Live(a));
    }
    Ok(best(held).map_or(Pick::None, Pick::Held))
}

/// Whether the caller may read a Voyage now: the owner, or a role whose standing `voyage.read` covers it.
pub(crate) fn reads_voyage(conn: &Connection, caller: &Caller, voyage: &str, now: i64) -> Result<bool, EngineError> {
    if is_owner(caller) {
        return Ok(true);
    }
    let Some(role) = caller_role(conn, caller)? else { return Ok(false) };
    Ok(match pick(conn, &role.id, "voyage.read", &format!("voyage:{voyage}"), now)? {
        Pick::Live(a) => matches!(a.mode(), Some(Mode::Automatic | Mode::Notify)),
        Pick::Held(_) | Pick::None => false,
    })
}

/// The part of a subject that names the thing, without the detail an allowance fixes: a merge's pull request
/// without its head commit, a paid session's id, an operation's name.
fn identity(capability: &str, subject: &Value) -> Value {
    match capability {
        "external.merge" => json!({ "repository": subject.get("repository"), "pull_request": subject.get("pull_request") }),
        "external.paid_runs" => json!({ "session": subject.get("session") }),
        _ if subject.get("op").is_some() => json!({ "op": subject.get("op") }),
        _ => subject.clone(),
    }
}

/// A one-time allowance for this subject, if one can be used now. A used, revoked, held or expired one is refused
/// with its reason; a live one for the same thing with another subject is refused with `request_changed`.
fn one_time(conn: &Connection, role: &str, capability: &str, scope: &str, subject: &Value, now: i64) -> Result<Option<Auth>, EngineError> {
    let d = digest(subject);
    let mut matching = Vec::new();
    for a in auths(conn, "a.role = ?1 AND a.capability = ?2 AND a.kind = 'one_time' AND a.subject_digest = ?3", params![role, capability, d])? {
        if covers(conn, &a.scope, scope)? {
            matching.push(a);
        }
    }
    if let Some(a) = matching.iter().find(|a| a.live(now)) {
        return Ok(Some(a.clone()));
    }
    if let Some(a) = matching.last() {
        let (reason, message) = if a.consumed_at.is_some() {
            ("authorization_used", "The owner's one-time allowance for this was already used.")
        } else if a.revoked_at.is_some() {
            ("authorization_revoked", "The owner's one-time allowance for this was revoked.")
        } else if a.held {
            ("authorization_held", "The owner's one-time allowance for this is held for review.")
        } else if a.expired(now) {
            ("authorization_expired", "The owner's one-time allowance for this expired.")
        } else {
            ("authorization_revoked", "The owner's one-time allowance for this no longer applies.")
        };
        return Err(EngineError::refused(reason, message).with("authorization", a.id.clone()));
    }
    let wanted = identity(capability, subject);
    for a in auths(conn, "a.role = ?1 AND a.capability = ?2 AND a.kind = 'one_time'", params![role, capability])? {
        if !a.live(now) {
            continue;
        }
        let Some(req) = a.request.as_deref().map(|id| request(conn, id)).transpose()?.flatten() else { continue };
        let allowed: Option<Value> = req.subject.as_deref().and_then(|s| serde_json::from_str(s).ok());
        if allowed.is_some_and(|allowed| identity(capability, &allowed) == wanted) {
            return Err(EngineError::refused(
                "request_changed",
                "This differs from what the owner allowed, so the allowance doesn't cover it. Ask again.",
            )
            .with("authorization", a.id));
        }
    }
    Ok(None)
}

/// How a use came out: the row it ran under and the rule it ran by.
struct Allowed {
    auth: Auth,
    rule: Rule,
}

/// Checks a use of `capability` on `scope` by `role`, in this transaction. `ceiling` lowers the mode, as a
/// consequential merge does; `because` says why. An `approval_required` use with no allowance raises a request and
/// is refused, and the refusal commits so the request stays.
#[allow(clippy::too_many_arguments)]
fn check(
    ctx: &mut Ctx<'_>,
    role: &RoleInfo,
    capability: &str,
    scope: &str,
    subject: &Value,
    facts: Option<&Value>,
    ceiling: Option<Mode>,
    because: &[String],
    expected: Option<&str>,
) -> Result<Allowed, EngineError> {
    let db = ctx.db;
    let now = ctx.now_unix();
    if let Some(expected) = expected {
        let gone: bool = db
            .query_row("SELECT revoked_at IS NOT NULL FROM authority_authorization WHERE id = ?1", [expected], |r| r.get(0))
            .optional()
            .internal()?
            .unwrap_or(true);
        if gone {
            ctx.keep = true;
            return Err(EngineError::refused(
                "authorization_revoked",
                "The authorization this call relied on was revoked or replaced before it committed. Try again.",
            )
            .with("authorization", expected));
        }
    }
    let standing = match pick(db, &role.id, capability, scope, now)? {
        Pick::Held(a) => {
            ctx.keep = true;
            ctx.attribution = Some((a.id.clone(), a.rule()));
            return Err(EngineError::refused(
                "authorization_held",
                format!("{capability} for this role is held until the owner reviews it."),
            )
            .with("authorization", a.id));
        }
        Pick::Live(a) => Some(a),
        Pick::None => None,
    };
    let mode = standing.as_ref().and_then(Auth::mode).map(|m| ceiling.map_or(m, |c| m.min(c)));
    match (standing, mode) {
        (Some(a), Some(Mode::Automatic | Mode::Notify)) => {
            let rule = Rule { mode: mode.unwrap_or(Mode::Notify), source: a.rule().source };
            Ok(Allowed { auth: a, rule })
        }
        (Some(a), Some(Mode::Prohibited)) => {
            ctx.keep = true;
            ctx.attribution = Some((a.id.clone(), a.rule()));
            Err(EngineError::refused("prohibited", format!("{capability} is set to Never for this role.")).with("authorization", a.id))
        }
        (standing, _) => {
            let found = one_time(db, &role.id, capability, scope, subject, now).inspect_err(|_| ctx.keep = true)?;
            if let Some(a) = found {
                let rule = a.rule();
                return Ok(Allowed { auth: a, rule });
            }
            let Some(a) = standing else {
                ctx.keep = true;
                return Err(no_authorization(capability, scope));
            };
            let rule = Rule { mode: Mode::ApprovalRequired, source: a.rule().source };
            let request = raise(
                ctx,
                role,
                Ask {
                    kind: if capability.starts_with("external.") { "external" } else { "grant" },
                    capability: Some(capability),
                    scope: Some(scope),
                    authorization: Some(&a.id),
                    rule: Some(json!({ "authorization": a.id, "mode": rule.mode, "source": rule.source })),
                    subject: Some(subject),
                    facts,
                    reason: "Asked first, by its rule.",
                    ..Ask::default()
                },
            )?;
            ctx.keep = true;
            ctx.attribution = Some((a.id.clone(), rule));
            let mut error = EngineError::refused(
                "approval_required",
                format!("{capability} asks the owner first. The request {request} is waiting for the owner."),
            )
            .with("request", request)
            .with("authorization", a.id);
            if !because.is_empty() {
                error = error.with("because", because.to_vec());
            }
            Err(error)
        }
    }
}

/// Records an allowed use: consumes a one-time row, attributes the receipt, and tells the owner of a `notify` or
/// one-time use.
fn commit_use(ctx: &mut Ctx<'_>, role: &RoleInfo, allowed: &Allowed, op: &str, capability: &str, scope: &str, subject: Option<&Value>, facts: Option<&Value>) -> Result<(), EngineError> {
    let db = ctx.db;
    let now = ctx.now_unix();
    if allowed.auth.one_time() {
        db.execute(
            "INSERT INTO authority_consumed (authorization, receipt, at) VALUES (?1, ?2, ?3)",
            params![allowed.auth.id, ctx.receipt, now],
        )
        .internal()?;
    }
    ctx.attribution = Some((allowed.auth.id.clone(), allowed.rule.clone()));
    if allowed.rule.mode == Mode::Automatic && !allowed.auth.one_time() {
        return Ok(());
    }
    let data = AuthorityUsedData {
        role: role.reference(),
        authorization: allowed.auth.id.clone(),
        capability: capability.to_owned(),
        scope: scope.to_owned(),
        op: op.to_owned(),
        receipt: ctx.receipt.to_owned(),
        rule: allowed.rule.clone(),
        subject: subject.cloned(),
        facts: facts.cloned(),
    };
    let by = actor(ctx.caller);
    log(
        db,
        now,
        Entry { kind: AUTHORITY_USED, role: Some(&role.id), capability: Some(capability), authorization: Some(&allowed.auth.id), receipt: Some(ctx.receipt), ..Entry::default() },
        &by,
        &serde_json::to_value(&data).internal()?,
    )?;
    ctx.emit(AUTHORITY_USED, &data)
}

// ---------------------------------------------------------------------------------------------------------------
// The gate on every binding caller's call

/// The capability and scope an operation needs from a binding caller, read from its input. `None` for an
/// operation no capability governs, and for input the operation will refuse itself.
fn target(conn: &Connection, caller: &Caller, role: &RoleInfo, op: &str, input: &Value) -> Result<Option<(&'static str, String)>, EngineError> {
    let ship = format!("ship:{}", role.ship);
    let text = |key: &str| input.get(key).and_then(Value::as_str).map(str::to_owned);
    Ok(match op {
        "voyage.record" => {
            let Some(voyage) = text("voyage") else { return Ok(None) };
            let status = input.pointer("/body/status").and_then(Value::as_str);
            let capability = match input.get("kind").and_then(Value::as_str) {
                Some("voyage") if matches!(status, Some("done" | "archived")) => "voyage.close",
                Some("assignment") => "assignments.manage",
                _ => "voyage.write",
            };
            Some((capability, format!("voyage:{voyage}")))
        }
        "voyage.brief" | "voyage.entries" => text("voyage").map(|v| ("voyage.read", format!("voyage:{v}"))),
        "voyage.list" => Some(("voyage.read", ship)),
        // First mate's Ship work covers its Pages and the owner's reports, so a First mate limited to messaging, or
        // held, has neither. Another role reaches only a Page revision the owner shared, which no capability governs.
        "reports.list" | "reports.show" | "pages.list" if role.name == FIRST_MATE => Some(("voyage.read", ship)),
        "looks.list" | "layouts.list" if role.name == FIRST_MATE => Some(("voyage.read", ship)),
        "pages.save" | "pages.arrange" | "looks.set" | "layouts.set" | "reports.resolve" if role.name == FIRST_MATE => Some(("voyage.write", ship)),
        "pages.read" if role.name == FIRST_MATE => {
            let Ok(read) = serde_json::from_value(input.clone()) else { return Ok(None) };
            (!crate::engine::pages::shared(conn, caller, &read)?).then_some(("voyage.read", ship))
        }
        // At the caller's own Ship. `rules::role` refuses any other, so a messaging-only role can do none of these.
        "rules.list" | "rules.ready" | "decisions.list" | "decisions.read" | "decisions.drafts" => Some(("voyage.read", ship)),
        "rules.submit" | "rules.answer" | "decisions.draft" => Some(("voyage.write", ship)),
        "rules.plan" => Some(("assignments.manage", ship)),
        o if o.starts_with("threads.") => Some(("threads", ship)),
        "crew.register" => input.pointer("/scope/ship").and_then(Value::as_str).map(|s| ("crew.roles", format!("ship:{s}"))),
        "crew.bind" => {
            let Some(claim) = text("claim") else { return Ok(None) };
            conn.query_row("SELECT role FROM crew_claim WHERE id = ?1", [claim], |r| r.get::<_, String>(0))
                .optional()
                .internal()?
                .map(|r| ("crew.bind", format!("role:{r}")))
        }
        "crew.release" => {
            let Some(binding) = text("binding") else { return Ok(None) };
            if caller.binding.as_deref() == Some(binding.as_str()) {
                return Ok(None);
            }
            conn.query_row("SELECT role FROM crew_binding WHERE id = ?1", [binding], |r| r.get::<_, String>(0))
                .optional()
                .internal()?
                .map(|r| ("crew.bind", format!("role:{r}")))
        }
        "settings.set" => Some(("app.settings", "app".to_owned())),
        "narratives.record" => match text("subject").as_deref() {
            Some("ship") => Some(("narrative.write", ship)),
            Some(subject) => subject.strip_prefix("voyage:").map(|v| ("narrative.write", format!("voyage:{v}"))),
            None => None,
        },
        _ => None,
    })
}

/// The row a binding caller's call would run under, read before its write transaction, so a replacement or
/// revocation that commits in between refuses it with `authorization_revoked`.
pub(crate) fn preselect(conn: &Connection, caller: &Caller, op: &str, input: &Value, now: i64) -> Option<String> {
    let role = caller_role(conn, caller).ok()??;
    let (capability, scope) = target(conn, caller, &role, op, input).ok()??;
    match pick(conn, &role.id, capability, &scope, now).ok()? {
        Pick::Live(a) => Some(a.id),
        _ => None,
    }
}

/// Checks a binding caller's call in its write transaction. The owner's and asserted callers' calls pass.
pub(crate) fn gate(ctx: &mut Ctx<'_>, op: &str, input: &Value, expected: Option<String>) -> Result<(), EngineError> {
    if ctx.caller.binding.is_none() {
        return Ok(());
    }
    let Some(role) = caller_role(ctx.db, ctx.caller)? else { return Ok(()) };
    let Some((capability, scope)) = target(ctx.db, ctx.caller, &role, op, input)? else { return Ok(()) };
    if capability == "crew.bind" {
        // Before the scope check, so First mate in any Ship gives the same answer.
        let bound = scope.strip_prefix("role:").map(|id| self::role(ctx.db, id)).transpose()?.flatten();
        if bound.is_some_and(|r| r.name == FIRST_MATE) {
            ctx.keep = true;
            return Err(escalation("Only the owner binds First mate."));
        }
        // Never raise a secondary delegation prompt for an outside claim.
        if op == "crew.bind" {
            if let (Some(claim), Some(target)) = (input.get("claim").and_then(Value::as_str), scope.strip_prefix("role:")) {
                check_claim(ctx, claim, target, false)?;
            }
        }
    }
    let subject = json!({ "op": op, "input": input });
    let allowed = check(ctx, &role, capability, &scope, &subject, None, None, &[], expected.as_deref())?;
    commit_use(ctx, &role, &allowed, op, capability, &scope, Some(&subject), None)
}

// ---------------------------------------------------------------------------------------------------------------
// Crew hooks

/// A claim raises a `bind` request, superseding the role's pending one.
pub(crate) fn on_claim(ctx: &mut Ctx<'_>, role_id: &str, claim: &str, session: &Value, hosted: bool) -> Result<(), EngineError> {
    let db = ctx.db;
    for id in pending_requests(db, "role = ?1 AND kind = 'bind'", [role_id])? {
        if let Some(req) = request(db, &id)? {
            close(ctx, &req, "superseded", "engine")?;
        }
    }
    let Some(role) = role(db, role_id)? else { return Ok(()) };
    let (epoch, binding) = claim_holder(db, role_id)?;
    // A NULL binding in older requests does not prove that the role was vacant.
    let pin = digest(&preview::rules(db, &role, ctx.now_unix())?);
    // Standing rules expire strictly after not_after. End the card at the first
    // second its displayed eligibility could change, even without another write.
    let next: Option<i64> = db.query_row(
        "SELECT min(not_after) FROM authority_authorization WHERE role=?1 AND kind='standing'
         AND revoked_at IS NULL AND not_after>=?2",
        params![role_id,ctx.now_unix()], |r| r.get(0),
    ).internal()?;
    let deadline = (ctx.now_unix()+DAY).min(next.map_or(i64::MAX, |t| t.saturating_add(1)));
    let facts = json!({"vacant": binding.is_none(), "hosted": hosted, "rules_pin":pin});
    let now = ctx.now_unix();
    let id = format!("rq_{}", ulid(ctx.now));
    db.execute(
        "INSERT INTO authority_request (id, kind, role, capability, scope, epoch, claim, session, reason, not_after, created_at, binding, facts)
         VALUES (?1, 'bind', ?2, 'crew.bind', ?3, ?4, ?5, ?6, 'A session claimed the role.', ?7, ?8, ?9, ?10)",
        params![id, role_id, format!("role:{role_id}"), epoch, claim, session.to_string(), deadline, now, binding, facts.to_string()],
    )
    .internal()?;
    let by = actor(ctx.caller);
    log(
        db,
        now,
        Entry { kind: AUTHORITY_REQUESTED, role: Some(role_id), capability: Some("crew.bind"), request: Some(&id), receipt: Some(ctx.receipt), ..Entry::default() },
        &by,
        &json!({ "kind": "bind", "claim": claim }),
    )?;
    ctx.emit(
        AUTHORITY_REQUESTED,
        &AuthorityRequestedData {
            role: role.reference(),
            request: id,
            kind: RequestKind::Bind,
            capability: Some("crew.bind".to_owned()),
            scope: Some(format!("role:{role_id}")),
        },
    )
}

/// Refuses a non-owner's bind when the role, with the defaults this bind would create, holds more than the binder.
pub(crate) fn check_binder(ctx: &Ctx<'_>, role_id: &str) -> Result<(), EngineError> {
    if is_owner(ctx.caller) {
        return Ok(());
    }
    let db = ctx.db;
    let now = ctx.now_unix();
    let Some(target) = role(db, role_id)? else { return Ok(()) };
    // The name chooses First mate's default profile, which no role holds to give: only the owner binds it, in any
    // scope, a new holder of an existing First mate role included.
    if target.name == FIRST_MATE {
        return Err(escalation("Only the owner binds First mate."));
    }
    if ctx.caller.binding.is_none() {
        return Ok(());
    }
    let Some(binder) = caller_role(db, ctx.caller)? else { return Ok(()) };
    let mut wanted: Vec<(String, String, Mode, Option<Budget>)> = Vec::new();
    for a in auths(db, "a.role = ?1 AND a.kind = 'standing' AND a.revoked_at IS NULL", [role_id])? {
        if let Some(mode) = a.mode().filter(|_| a.known()) {
            wanted.push((a.capability.clone(), a.scope.clone(), mode, a.budget()));
        }
    }
    for (capability, scope, mode) in pending_defaults(db, &target)? {
        wanted.push((capability.to_owned(), scope, mode, None));
    }
    for (capability, scope, mode, budget) in wanted {
        if mode == Mode::Prohibited {
            continue;
        }
        let held = match pick(db, &binder.id, &capability, &scope, now)? {
            Pick::Live(a) => a.mode().is_some_and(|m| m >= mode) && no_looser(budget.as_ref(), a.budget().as_ref()),
            _ => false,
        };
        if !held {
            return Err(escalation(format!(
                "{} would hold {capability} on {scope} at {}, more than this binder holds. Only the owner can bind it.",
                target.name,
                mode.as_str()
            ))
            .with("capability", capability));
        }
    }
    Ok(())
}

/// Whether `child` conditions are no looser than `parent`'s.
fn no_looser(child: Option<&Budget>, parent: Option<&Budget>) -> bool {
    match (child, parent) {
        (_, None) => true,
        (None, Some(_)) => false,
        (Some(c), Some(p)) => {
            c.provider == p.provider && c.account == p.account && c.unit == p.unit && c.limit <= p.limit && c.period == p.period
        }
    }
}

// Release changes the active holder without advancing the high-water epoch.
fn claim_holder(db: &Connection, role: &str) -> Result<(i64, Option<String>), EngineError> {
    db.query_row(
        "SELECT COALESCE(MAX(epoch), 0), (SELECT id FROM crew_binding WHERE role = ?1 AND ended_at IS NULL)
         FROM crew_binding WHERE role = ?1",
        [role],
        |r| Ok((r.get(0)?, r.get(1)?)),
    )
    .internal()
}

/// Shared by the role list, roster, approval cards and both approval paths.
/// The request alias is q. Missing pre-upgrade observations always fail closed.
pub(crate) const CURRENT_HOLDER: &str = "(
    q.epoch IS (SELECT COALESCE(MAX(epoch), 0) FROM crew_binding WHERE role=q.role)
    AND q.binding IS (SELECT id FROM crew_binding WHERE role=q.role AND ended_at IS NULL)
    AND json_type(q.facts, '$.vacant') IS CASE WHEN q.binding IS NULL THEN 'true' ELSE 'false' END
)";

/// A host exit is not an owner declining a role. Only app main can report
/// its own attested launch. The current binding is never released here.
pub(crate) fn withdraw_hosted(
    ctx: &mut Ctx<'_>,
    input: marlotte_engine_api::WithdrawHosted,
) -> Result<marlotte_engine_api::HostedWithdrawn, EngineError> {
    if !is_owner(ctx.caller) {
        return Err(owner_only("crew.withdraw_hosted"));
    }
    let closed = || EngineError::refused("request_closed", "No matching hosted session is awaiting approval.");
    let req = request(ctx.db, &input.request)?.ok_or_else(closed)?;
    if req.kind != "bind" || req.state != "pending" || req.claim.as_ref() != Some(&input.claim) {
        return Err(closed());
    }
    // Mirror the request reader: an old or unverified holder is not pending.
    let current: Option<bool> = ctx.db.query_row(
        &format!("SELECT {CURRENT_HOLDER} FROM authority_request q
            JOIN crew_claim c ON c.id=q.claim AND c.role=q.role
            JOIN crew_role r ON r.id=q.role
            WHERE q.id=?1 AND r.ship=?2 AND r.name=?3 AND c.state='pending'
              AND json_type(q.facts,'$.hosted')='true'"),
        params![req.id, input.scope.ship, input.role], |r| r.get(0),
    ).optional().internal()?;
    let Some(current) = current else { return Err(closed()) };
    check_deadline(ctx, &req)?;
    if !current {
        return Err(closed());
    }
    verify_preview(ctx, &req)?;
    close(ctx, &req, "withdrawn", "engine")?;
    Ok(marlotte_engine_api::HostedWithdrawn { request: req.id, claim: input.claim, state: RequestState::Withdrawn })
}

/// Both approval paths run inside the binding transaction. Older stores can have
/// pending claims whose corresponding request was already closed.
pub(crate) fn check_claim(ctx: &mut Ctx<'_>, claim: &str, role_id: &str, compared: bool) -> Result<(), EngineError> {
    let ids = pending_requests(ctx.db, "kind = 'bind' AND claim = ?1 AND role = ?2", params![claim, role_id])?;
    let [id] = ids.as_slice() else {
        return Err(EngineError::refused("request_closed", "No single pending approval matches this claim. Ask the session to claim again."));
    };
    let req = request(ctx.db, id)?.ok_or_else(|| EngineError::internal("The pending claim request disappeared."))?;
    check_deadline(ctx, &req)?;
    let current: bool = ctx.db.query_row(
        &format!("SELECT {CURRENT_HOLDER} FROM authority_request q WHERE q.id = ?1"),
        [id], |row| row.get(0),
    ).internal()?;
    if !current {
        return Err(EngineError::refused("holder_changed", "The role's holder changed or could not be verified. Ask the session to claim again."));
    }
    let facts = verify_preview(ctx, &req)?;
    if facts.as_ref().and_then(|v| v.get("hosted")).and_then(Value::as_bool) != Some(true) {
        if !is_owner(ctx.caller) {
            return Err(escalation("Only the owner can bind a session without an attested launch."));
        }
        if !compared {
            return Err(EngineError::refused("code_required", "Compare the session code and use crew.bind for an outside session."));
        }
    }
    Ok(())
}

// A decline must not change an already superseded claim into a declined one.
fn verify_preview(ctx: &mut Ctx<'_>, req: &Req) -> Result<Option<Value>, EngineError> {
    let facts: Option<Value> = req.facts.as_deref().and_then(|raw| serde_json::from_str(raw).ok());
    if preview::current(ctx.db, &req.role, facts.as_ref(), ctx.now_unix())?.is_none() {
        // A delegated call may have staged a use. Only the owner's refusal can commit cleanup.
        if is_owner(ctx.caller) {
            close(ctx, req, "superseded", "engine")?;
            ctx.keep = true;
        }
        return Err(EngineError::refused("request_changed", "The role's rules changed. Ask the session to claim again."));
    }
    Ok(facts)
}

fn check_deadline(ctx: &mut Ctx<'_>, req: &Req) -> Result<(), EngineError> {
    if req.state == "pending" && req.not_after.is_some_and(|deadline| ctx.now_unix() >= deadline) {
        // A delegated bind may have staged a use or consumed a one-time grant in the gate.
        // Roll it all back on refusal. The owner can still close the expired request.
        if is_owner(ctx.caller) {
            close(ctx, req, "expired", "engine")?;
            ctx.keep = true;
        }
        return Err(EngineError::refused("request_closed", format!("The request {} expired.", req.id)));
    }
    Ok(())
}

/// After a bind commits its binding: the claim's request is allowed, the replaced binding's pending requests are
/// withdrawn and its unused one-time allowances revoked, and a role's first binding creates its defaults.
pub(crate) fn on_bound(ctx: &mut Ctx<'_>, role_id: &str, claim: &str, replaced: Option<&str>) -> Result<(), EngineError> {
    let db = ctx.db;
    let by = actor(ctx.caller);
    for id in pending_requests(db, "kind = 'bind' AND claim = ?1", [claim])? {
        if let Some(req) = request(db, &id)? {
            close(ctx, &req, "allowed", &by)?;
        }
    }
    if let Some(old) = replaced {
        on_binding_ended(ctx, old)?;
    }
    let Some(role) = role(db, role_id)? else { return Ok(()) };
    let rows = pending_defaults(db, &role)?;
    write_defaults(db, role_id, &rows, false, ctx.now).internal()
}

/// A binding that ended withdraws its pending requests and revokes its unused one-time allowances.
pub(crate) fn on_binding_ended(ctx: &mut Ctx<'_>, binding: &str) -> Result<(), EngineError> {
    let db = ctx.db;
    let now = ctx.now_unix();
    // Older replacement requests did not record the holder's binding.
    let affected = "binding = ?1 OR (kind = 'bind' AND role = (SELECT role FROM crew_binding WHERE id = ?1))";
    for id in pending_requests(db, affected, [binding])? {
        if let Some(req) = request(db, &id)? {
            close(ctx, &req, "withdrawn", "engine")?;
        }
    }
    for a in auths(db, "a.binding = ?1 AND a.kind = 'one_time' AND a.revoked_at IS NULL AND c.at IS NULL", [binding])? {
        revoke_tree(db, &a.id, "binding_ended", now)?;
    }
    Ok(())
}

/// A declined bind request declines its claim.
fn decline_claim(conn: &Connection, claim: &str, now: i64) -> Result<(), EngineError> {
    conn.execute("UPDATE crew_claim SET state = 'declined', decided_at = ?2 WHERE id = ?1 AND state = 'pending'", params![claim, now])
        .map(drop)
        .internal()
}

// ---------------------------------------------------------------------------------------------------------------
// Migration

/// Schema 7, inside its migration transaction: each live binding's schema-5 permissions become migrated rows, each
/// bound role gets defaults for capabilities none of them covers, and each claim becomes a `bind` request. Every
/// migrated row and every default made here is held until the owner releases the role (Architecture's ruling on
/// the first upgrade). Nothing is removed. A role has at most one live binding (schema 5's `crew_binding_one_live`
/// index), so each role gets one set of rows.
pub(crate) fn migrate_authority(tx: &Connection) -> rusqlite::Result<()> {
    let now = OffsetDateTime::now_utc();
    let bound: Vec<(String, String, String, String)> = tx
        .prepare(
            "SELECT r.id, r.name, r.ship, b.id FROM crew_binding b JOIN crew_role r ON r.id = b.role
             WHERE b.ended_at IS NULL ORDER BY b.rowid",
        )?
        .query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)))?
        .collect::<rusqlite::Result<_>>()?;
    let first_mate = defaults(FIRST_MATE, "");
    for (role, name, ship, binding) in bound {
        // A schema-5 binding held events.read, voyage.read, voyage.write, threads.read and threads.write.
        for capability in ["voyage.read", "voyage.write", "threads"] {
            let mode = first_mate.iter().find(|(c, _, _)| *c == capability).map_or(Mode::Notify, |(_, _, m)| *m);
            let reason = format!("Migrated from the schema-5 binding {binding}.");
            let mut a = fresh(&role, capability, &format!("ship:{ship}"), mode, "standing", Source::Migrated, "engine", &reason, now);
            a.held = true;
            insert(tx, &a)?;
        }
        let rows: Vec<_> = defaults(&name, &ship).into_iter().filter(|(c, _, _)| !["voyage.read", "voyage.write", "threads"].contains(c)).collect();
        write_defaults(tx, &role, &rows, true, now)?;
    }
    let claims: Vec<(String, String, String, String, String, String, i64, Option<i64>)> = tx
        .prepare("SELECT id, role, provider, harness, label, state, claimed_at, decided_at FROM crew_claim ORDER BY rowid")?
        .query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?, r.get(5)?, r.get(6)?, r.get(7)?)))?
        .collect::<rusqlite::Result<_>>()?;
    for (claim, role, provider, harness, label, state, claimed_at, decided_at) in claims {
        let state = match state.as_str() {
            "pending" => "pending",
            "bound" => "allowed",
            "declined" => "declined",
            _ => "superseded",
        };
        let decided = (state != "pending").then(|| decided_at.unwrap_or(claimed_at));
        let session = json!({ "provider": provider, "harness": harness, "label": label }).to_string();
        tx.execute(
            "INSERT INTO authority_request (id, kind, role, capability, scope, claim, session, reason, not_after, state,
                 decided_by, decided_at, created_at)
             VALUES (?1, 'bind', ?2, 'crew.bind', ?3, ?4, ?5, 'A session claimed the role.', ?6, ?7, ?8, ?9, ?10)",
            params![
                format!("rq_{}", ulid(now)),
                role,
                format!("role:{role}"),
                claim,
                session,
                claimed_at + DAY,
                state,
                decided.map(|_| "migration"),
                decided,
                claimed_at
            ],
        )?;
    }
    Ok(())
}

// ---------------------------------------------------------------------------------------------------------------
// Operations

fn need_party(ctx: &Ctx<'_>, op: &str) -> Result<Option<RoleInfo>, EngineError> {
    if is_owner(ctx.caller) {
        return Ok(None);
    }
    match caller_role(ctx.db, ctx.caller)? {
        Some(role) => Ok(Some(role)),
        None => Err(EngineError::new(ErrorCode::Forbidden, format!("{op} needs the owner or a crew binding.")).with("reason", "no_authorization")),
    }
}

fn reason_text(reason: &str) -> Result<(), EngineError> {
    super::crew::text("reason", reason)
}

pub(crate) fn grant(ctx: &mut Ctx<'_>, input: Grant) -> Result<Granted, EngineError> {
    check_capability("capability", &input.capability)?;
    check_scope("scope", &input.scope)?;
    reason_text(&input.reason)?;
    check_conditions(&input.capability, &input.scope, input.conditions.as_ref(), true)?;
    let db = ctx.db;
    let Some(target) = role(db, &input.role)? else {
        return Err(EngineError::not_found(format!("There is no role {}.", input.role)));
    };
    let not_after = input.not_after.as_deref().map(|t| parse_time("not_after", t)).transpose()?;
    let conditions = input.conditions.as_ref().map(Value::to_string);
    let giver = need_party(ctx, "authority.grant")?;
    let mut a = match &giver {
        None => {
            if input.kind == Some(Kind::OneTime) {
                return Err(EngineError::bad_input("kind", "A one-time authorization comes only from an allowed request."));
            }
            let duplicate = auths(db, "a.role = ?1 AND a.capability = ?2 AND a.scope = ?3 AND a.kind = 'standing' AND a.revoked_at IS NULL", params![target.id, input.capability, input.scope])?;
            if let Some(d) = duplicate.first() {
                return Err(EngineError::bad_input(
                    "scope",
                    format!("{} already holds {} on {} as {}. Change it with authority.set_mode.", target.name, input.capability, input.scope, d.id),
                ));
            }
            let mut a = fresh(&target.id, &input.capability, &input.scope, input.mode, "standing", Source::Owner, "owner", &input.reason, ctx.now);
            a.delegable = input.delegable.unwrap_or(false);
            a
        }
        Some(giver) => {
            let parent = delegable_parent(ctx, giver, &target, &input)?;
            let mut a = fresh(&target.id, &input.capability, &input.scope, input.mode, "standing", Source::Delegated, &giver.given_by(), &input.reason, ctx.now);
            a.parent = Some(parent.id.clone());
            a
        }
    };
    a.conditions = conditions;
    a.not_after = not_after;
    insert(db, &a).internal()?;
    let by = actor(ctx.caller);
    log(
        db,
        ctx.now_unix(),
        Entry { kind: "authority.granted", role: Some(&target.id), capability: Some(&input.capability), authorization: Some(&a.id), receipt: Some(ctx.receipt), ..Entry::default() },
        &by,
        &json!({ "scope": input.scope, "mode": input.mode, "source": a.source, "parent": a.parent }),
    )?;
    Ok(Granted { authorization: a.shown(db)? })
}

/// Checks a delegation against A-011's limits and returns the giver's row it hangs from.
fn delegable_parent(ctx: &mut Ctx<'_>, giver: &RoleInfo, target: &RoleInfo, input: &Grant) -> Result<Auth, EngineError> {
    let db = ctx.db;
    let now = ctx.now_unix();
    if input.kind == Some(Kind::OneTime) {
        return Err(escalation("One-time authorizations can't be delegated."));
    }
    if input.delegable == Some(true) {
        return Err(escalation("Only the owner can make an authorization delegable."));
    }
    if target.id == giver.id {
        return Err(escalation("A role can't give itself authority."));
    }
    if ["external.release", "crew.bind"].contains(&input.capability.as_str()) {
        return Err(escalation(format!("{} is never delegated by a role.", input.capability)));
    }
    if input.capability.starts_with("external.") && input.mode > Mode::ApprovalRequired {
        return Err(escalation("external.* is delegated only at approval_required."));
    }
    let delegate = match pick(db, &giver.id, "authority.delegate", &format!("role:{}", target.id), now)? {
        Pick::Live(a) => a,
        _ => return Err(escalation("This role doesn't hold authority.delegate for that role.")),
    };
    if delegate.mode().is_none_or(|m| m < Mode::Notify) {
        return Err(escalation("This role's authority.delegate doesn't let it delegate without the owner."));
    }
    // A giver can't move any role's own modes toward automatic (A-011, Rules): the grantee's own rule where the row
    // would apply, a Never included, is the most it may be given.
    match pick(db, &target.id, &input.capability, &input.scope, now)? {
        Pick::Live(own) if own.mode().is_none_or(|m| input.mode > m) => {
            return Err(escalation(format!(
                "{} holds {} on {} as {}. Only the owner moves a role's own rule toward automatic.",
                target.name, input.capability, input.scope, own.mode
            ))
            .with("authorization", own.id));
        }
        Pick::Held(own) => {
            return Err(escalation(format!("{}'s {} is held for the owner's review.", target.name, input.capability)).with("authorization", own.id));
        }
        _ => {}
    }
    let parent = match pick(db, &giver.id, &input.capability, &input.scope, now)? {
        Pick::Live(a) => a,
        _ => return Err(escalation(format!("This role doesn't hold {} on {}.", input.capability, input.scope))),
    };
    if parent.mode().is_none_or(|m| input.mode > m) {
        return Err(escalation(format!("{} is more automatic than the giver's own {}.", input.mode.as_str(), parent.mode)));
    }
    if parent.source == "delegated" && !parent.delegable {
        return Err(escalation("A delegated authorization can't be delegated again unless the owner allows it."));
    }
    let child = input.conditions.as_ref().and_then(budget_of);
    if !no_looser(child.as_ref(), parent.budget().as_ref()) {
        return Err(escalation("The conditions are looser than the giver's."));
    }
    if let Some(limit) = parent.not_after {
        let wanted = input.not_after.as_deref().map(|t| parse_time("not_after", t)).transpose()?;
        if wanted.is_none_or(|w| w > limit) {
            return Err(escalation("not_after is later than the giver's."));
        }
    }
    // A notify-mode authority.delegate tells the owner.
    let allowed = Allowed { rule: delegate.rule(), auth: delegate };
    let scope = format!("role:{}", target.id);
    commit_use(ctx, giver, &allowed, "authority.grant", "authority.delegate", &scope, None, None)?;
    Ok(parent)
}

pub(crate) fn set_mode(ctx: &mut Ctx<'_>, input: SetMode) -> Result<ModeSet, EngineError> {
    reason_text(&input.reason)?;
    if let Some(scope) = &input.scope {
        check_scope("scope", scope)?;
    }
    let db = ctx.db;
    let Some(a) = auth(db, &input.authorization)? else {
        return Err(EngineError::not_found(format!("There is no authorization {}.", input.authorization)));
    };
    if a.revoked_at.is_some() {
        return Err(EngineError::refused("authorization_revoked", format!("{} was revoked or replaced.", a.id)));
    }
    if a.one_time() {
        return Err(EngineError::bad_input("authorization", "A one-time authorization can't be replaced, only revoked."));
    }
    if let Some(scope) = &input.scope {
        if !covers(db, &a.scope, scope)? {
            return Err(EngineError::bad_input("scope", "A mode change can only narrow the scope. Grant a wider one instead."));
        }
    }
    let caller = need_party(ctx, "authority.set_mode")?;
    if let Some(me) = &caller {
        if input.release_hold {
            return Err(escalation("Only the owner releases a hold."));
        }
        let old = a.mode().unwrap_or(Mode::Prohibited);
        if old == Mode::Prohibited && input.scope.as_deref().is_some_and(|s| s != a.scope) {
            return Err(escalation("Narrowing a Never lifts it outside the new scope. Only the owner does that."));
        }
        if a.role == me.id {
            if input.mode > old {
                return Err(escalation("Moving a role's own rule toward automatic needs the owner."));
            }
        } else if a.granted_by.starts_with(&format!("{}@", me.id)) {
            // Raising what it gave is delegating again: it needs the giver's authority.delegate as it stands now.
            // Like a grant, a notify-mode authority.delegate tells the owner.
            if input.mode > old {
                let scope = format!("role:{}", a.role);
                let delegate = match pick(db, &me.id, "authority.delegate", &scope, ctx.now_unix())? {
                    Pick::Live(d) if d.mode().is_some_and(|m| m >= Mode::Notify) => d,
                    _ => return Err(escalation("This role's authority.delegate no longer lets it raise what it gave.")),
                };
                let allowed = Allowed { rule: delegate.rule(), auth: delegate };
                commit_use(ctx, me, &allowed, "authority.set_mode", "authority.delegate", &scope, None, None)?;
            }
            let own = match pick(db, &me.id, &a.capability, &a.scope, ctx.now_unix())? {
                Pick::Live(own) => own.mode(),
                _ => None,
            };
            if own.is_none_or(|own| input.mode > own) || (a.capability.starts_with("external.") && input.mode > Mode::ApprovalRequired) {
                return Err(escalation("The giver can't set a mode above its own."));
            }
        } else {
            return Err(escalation("A role sets modes only on authorizations it gave, or lowers its own."));
        }
    }
    let change = Change {
        mode: Some(input.mode),
        scope: input.scope.clone(),
        held: input.release_hold.then_some(false),
        conditions: None,
    };
    let mut out = Replaced::default();
    out.successor = replace(db, &a, &change, None, "authority.set_mode", ctx.now, &mut out)?;
    let by = actor(ctx.caller);
    log(
        db,
        ctx.now_unix(),
        Entry { kind: "authority.mode_set", role: Some(&a.role), capability: Some(&a.capability), authorization: Some(&out.successor), receipt: Some(ctx.receipt), ..Entry::default() },
        &by,
        &json!({ "replaced": a.id, "mode": input.mode, "scope": input.scope, "children": out.children, "revoked": out.revoked, "reason": input.reason }),
    )?;
    let shown = auth(db, &out.successor)?.ok_or_else(|| EngineError::internal("The successor vanished."))?.shown(db)?;
    Ok(ModeSet { authorization: shown, replaced: a.id, children: out.children, revoked: out.revoked })
}

pub(crate) fn revoke(ctx: &mut Ctx<'_>, input: Revoke) -> Result<Revoked, EngineError> {
    reason_text(&input.reason)?;
    let db = ctx.db;
    let Some(a) = auth(db, &input.authorization)? else {
        return Err(EngineError::not_found(format!("There is no authorization {}.", input.authorization)));
    };
    if a.revoked_at.is_some() {
        return Err(EngineError::refused("authorization_revoked", format!("{} was already revoked or replaced.", a.id)));
    }
    if let Some(me) = need_party(ctx, "authority.revoke")? {
        if a.role != me.id && !a.granted_by.starts_with(&format!("{}@", me.id)) {
            return Err(escalation("A role revokes only its own authorizations, or ones it gave."));
        }
        // Revoking a Never can lift a block, so it is the owner's.
        if a.mode().is_none_or(|m| m == Mode::Prohibited) {
            return Err(escalation("Only the owner revokes a Never."));
        }
    }
    let revoked = revoke_tree(db, &a.id, "authority.revoke", ctx.now_unix())?;
    let by = actor(ctx.caller);
    log(
        db,
        ctx.now_unix(),
        Entry { kind: "authority.revoked", role: Some(&a.role), capability: Some(&a.capability), authorization: Some(&a.id), receipt: Some(ctx.receipt), ..Entry::default() },
        &by,
        &json!({ "revoked": revoked, "reason": input.reason }),
    )?;
    Ok(Revoked { revoked })
}

pub(crate) fn release_hold(ctx: &mut Ctx<'_>, input: ReleaseHold) -> Result<HoldReleased, EngineError> {
    if !is_owner(ctx.caller) {
        return Err(owner_only("authority.release_hold"));
    }
    reason_text(&input.reason)?;
    let db = ctx.db;
    let Some(target) = role(db, &input.role)? else {
        return Err(EngineError::not_found(format!("There is no role {}.", input.role)));
    };
    let held = auths(db, "a.role = ?1 AND a.held = 1 AND a.revoked_at IS NULL", [&target.id])?;
    if held.is_empty() {
        return Err(EngineError::bad_input("role", format!("{} has nothing held.", target.name)));
    }
    let mut released = Vec::new();
    let mut replaced = Vec::new();
    for a in held {
        // A held row replaced earlier in this loop, as some other held row's child, is gone already.
        if auth(db, &a.id)?.is_some_and(|now| now.revoked_at.is_some()) {
            continue;
        }
        let mut out = Replaced::default();
        let id = replace(db, &a, &Change { held: Some(false), ..Change::default() }, None, "authority.release_hold", ctx.now, &mut out)?;
        released.push(a.id.clone());
        replaced.push(id);
    }
    let by = actor(ctx.caller);
    log(
        db,
        ctx.now_unix(),
        Entry { kind: "authority.released", role: Some(&target.id), receipt: Some(ctx.receipt), ..Entry::default() },
        &by,
        &json!({ "released": released, "replaced": replaced, "reason": input.reason }),
    )?;
    Ok(HoldReleased { released, replaced })
}

pub(crate) fn ask(ctx: &mut Ctx<'_>, input: RequestAuthority) -> Result<Requested, EngineError> {
    let Some(me) = caller_role(ctx.db, ctx.caller)? else {
        return Err(EngineError::new(ErrorCode::Forbidden, "authority.request is for a crew binding.").with("reason", "no_authorization"));
    };
    check_capability("capability", &input.capability)?;
    check_scope("scope", &input.scope)?;
    reason_text(&input.reason)?;
    match input.kind {
        RequestKind::Bind => return Err(EngineError::bad_input("kind", "A bind request comes from crew.claim.")),
        RequestKind::Mode => {
            if input.mode.is_none() || input.authorization.is_none() {
                return Err(EngineError::bad_input("mode", "A mode request names the authorization and the mode."));
            }
        }
        RequestKind::External => {
            if !input.capability.starts_with("external.") || input.subject.is_none() {
                return Err(EngineError::bad_input("subject", "An external request names an external.* capability and its subject."));
            }
        }
        RequestKind::Grant => {}
    }
    check_conditions(&input.capability, &input.scope, input.conditions.as_ref(), false)?;
    if let Some(id) = &input.authorization {
        let Some(a) = auth(ctx.db, id)?.filter(|a| a.role == me.id) else {
            return Err(EngineError::bad_input("authorization", format!("{id} is not one of this role's authorizations.")));
        };
        // The owner's card shows the request's capability and scope, and allowing it replaces the named row: they
        // must be that row's, or the owner approves one thing and changes another.
        if a.capability != input.capability || a.scope != input.scope {
            return Err(EngineError::bad_input(
                "authorization",
                format!("{id} is {} on {}, not what this request names.", a.capability, a.scope),
            ));
        }
        if a.one_time() {
            return Err(EngineError::bad_input("authorization", "A one-time authorization can't be replaced, only revoked."));
        }
    }
    let request = raise(
        ctx,
        &me,
        Ask {
            kind: request_kind_str(input.kind),
            capability: Some(&input.capability),
            scope: Some(&input.scope),
            mode: input.mode,
            authorization: input.authorization.as_deref(),
            subject: input.subject.as_ref(),
            conditions: input.conditions.as_ref(),
            reason: &input.reason,
            ..Ask::default()
        },
    )?;
    Ok(Requested { request, state: RequestState::Pending, authorization: None, rule: None, because: Vec::new() })
}

pub(crate) fn decide(ctx: &mut Ctx<'_>, input: Decide) -> Result<Decided, EngineError> {
    if !is_owner(ctx.caller) {
        return Err(owner_only("authority.decide"));
    }
    let db = ctx.db;
    let now = ctx.now_unix();
    let Some(req) = request(db, &input.request)? else {
        return Err(EngineError::not_found(format!("There is no request {}.", input.request)));
    };
    check_deadline(ctx, &req)?;
    if req.state != "pending" {
        return Err(EngineError::refused("request_closed", format!("The request {} is already {}.", req.id, req.state)));
    }
    let subject: Option<Value> = req.subject.as_deref().and_then(|s| serde_json::from_str(s).ok());
    if let Some(head) = &input.head {
        let asked = subject.as_ref().and_then(|s| s.get("head")).and_then(Value::as_str);
        if asked != Some(head.as_str()) {
            close(ctx, &req, "superseded", "person:owner")?;
            ctx.keep = true;
            return Err(EngineError::refused(
                "request_changed",
                "The head commit moved since the card was drawn. Nothing was granted; the new card is a new request.",
            ));
        }
    }
    let by = actor(ctx.caller);
    let mut authorization = None;
    let state = match input.answer {
        Answer::Declined => {
            if req.kind == "bind" {
                verify_preview(ctx, &req)?;
            }
            if let Some(claim) = &req.claim {
                decline_claim(db, claim, now)?;
            }
            close(ctx, &req, "declined", &by)?;
            RequestState::Declined
        }
        Answer::Allowed if req.kind == "bind" => {
            let claim = req.claim.clone().ok_or_else(|| EngineError::internal("A bind request names no claim."))?;
            // The bind closes the claim's request as allowed.
            super::crew::bind_claim(ctx, &claim, None)?;
            RequestState::Allowed
        }
        Answer::Allowed => {
            authorization = Some(allow(ctx, &req, &input, subject.as_ref())?);
            close(ctx, &req, "allowed", &by)?;
            RequestState::Allowed
        }
    };
    let role = role(db, &req.role)?.ok_or_else(|| EngineError::internal("A request names no role."))?;
    log(
        db,
        now,
        Entry { kind: AUTHORITY_DECIDED, role: Some(&req.role), capability: req.capability.as_deref(), authorization: authorization.as_deref(), request: Some(&req.id), receipt: Some(ctx.receipt) },
        &by,
        &json!({ "answer": input.answer, "once": input.once, "head": input.head }),
    )?;
    ctx.emit(AUTHORITY_DECIDED, &AuthorityDecidedData { role: role.reference(), request: req.id.clone(), state, authorization: authorization.clone() })?;
    Ok(Decided { request: req.id, state, authorization })
}

/// What the owner's yes creates: a one-time allowance for a request with a subject, else a standing row or a
/// replacement of the row the request names.
fn allow(ctx: &mut Ctx<'_>, req: &Req, input: &Decide, subject: Option<&Value>) -> Result<String, EngineError> {
    let db = ctx.db;
    let now = ctx.now_unix();
    let capability = req.capability.clone().unwrap_or_default();
    let scope = req.scope.clone().unwrap_or_default();
    let conditions = input.conditions.as_ref().map(Value::to_string).or_else(|| req.conditions.clone());
    if let Some(c) = &input.conditions {
        check_conditions(&capability, &scope, Some(c), false)?;
    }
    if subject.is_some() {
        if !input.once {
            return Err(EngineError::bad_input("once", "This request asks about one thing. Allow it once."));
        }
        let mode = req.mode.as_deref().and_then(Mode::parse).unwrap_or(Mode::Notify).max(Mode::Notify);
        let mut a = fresh(&req.role, &capability, &scope, mode, "one_time", Source::Owner, "owner", req.reason.as_deref().unwrap_or("Allowed once."), ctx.now);
        a.request = Some(req.id.clone());
        a.subject_digest = req.subject_digest.clone();
        a.binding = req.binding.clone();
        a.not_after = Some(now + DAY);
        a.conditions = conditions;
        insert(db, &a).internal()?;
        return Ok(a.id);
    }
    if input.once {
        return Err(EngineError::bad_input("once", "A one-time allowance is for a request about one thing, with a subject."));
    }
    let mode = req.mode.as_deref().and_then(Mode::parse);
    let existing = match &req.authorization {
        Some(id) => auth(db, id)?.filter(|a| a.revoked_at.is_none()),
        None => auths(db, "a.role = ?1 AND a.capability = ?2 AND a.scope = ?3 AND a.kind = 'standing' AND a.revoked_at IS NULL", params![req.role, capability, scope])?.pop(),
    };
    if let Some(a) = existing {
        let change = Change { mode, conditions: conditions.map(Some), ..Change::default() };
        let mut out = Replaced::default();
        return replace(db, &a, &change, None, "authority.decide", ctx.now, &mut out);
    }
    if req.authorization.is_some() {
        return Err(EngineError::refused("stale", "The authorization this request names was revoked since."));
    }
    let mut a = fresh(&req.role, &capability, &scope, mode.unwrap_or(Mode::Notify), "standing", Source::Owner, "owner", req.reason.as_deref().unwrap_or("Allowed."), ctx.now);
    a.request = Some(req.id.clone());
    a.conditions = conditions;
    insert(db, &a).internal()?;
    Ok(a.id)
}

/// A submitted comparison code is part of the exact stored input, but must not
/// be relayed to the next holder via cards, history or the event stream.
pub(crate) fn hide_bind_code(subject: &mut Value) {
    if subject.get("op").and_then(Value::as_str) == Some("crew.bind") {
        if let Some(input) = subject.get_mut("input").and_then(Value::as_object_mut) {
            input.remove("code");
        }
    }
}

pub(crate) fn history(ctx: &mut Ctx<'_>, input: History) -> Result<HistoryPage, EngineError> {
    let mine = need_party(ctx, "authority.history")?;
    let role = match (&mine, &input.role) {
        (Some(me), Some(r)) if *r != me.id => return Err(EngineError::new(ErrorCode::Forbidden, "A role reads only its own authority history.").with("reason", "no_authorization")),
        (Some(me), _) => Some(me.id.clone()),
        (None, r) => r.clone(),
    };
    let since = input.since.as_deref().map(|t| parse_time("since", t)).transpose()?;
    let cursor = input.cursor.unwrap_or(0) as i64;
    let mut entries: Vec<HistoryEntry> = ctx
        .db
        .prepare(
            "SELECT seq, at, kind, role, capability, authorization, request, receipt, actor, data FROM authority_log
             WHERE seq > ?1 AND (?2 IS NULL OR role = ?2) AND (?3 IS NULL OR capability = ?3) AND (?4 IS NULL OR at >= ?4)
             ORDER BY seq LIMIT ?5",
        )
        .and_then(|mut stmt| {
            stmt.query_map(params![cursor, role, input.capability, since, PAGE as i64], |r| {
                Ok(HistoryEntry {
                    seq: r.get::<_, i64>(0)? as u64,
                    at: rfc3339(r.get(1)?),
                    kind: r.get(2)?,
                    role: r.get(3)?,
                    capability: r.get(4)?,
                    authorization: r.get(5)?,
                    request: r.get(6)?,
                    receipt: r.get(7)?,
                    by: r.get(8)?,
                    data: serde_json::from_str(&r.get::<_, String>(9)?).unwrap_or(Value::Null),
                })
            })?
            .collect()
        })
        .internal()?;
    if mine.is_some() {
        for entry in &mut entries {
            if let Some(subject) = entry.data.get_mut("subject") {
                hide_bind_code(subject);
            }
        }
    }
    let cursor = entries.last().map_or(input.cursor.unwrap_or(0), |e| e.seq);
    Ok(HistoryPage { entries, cursor })
}

// ---------------------------------------------------------------------------------------------------------------
// External uses

/// The Ship's consequential list, seeded with the defaults the first time a merge asks.
fn consequential_paths(conn: &Connection, ship: &str, now: i64) -> Result<Vec<String>, EngineError> {
    let has: bool = conn
        .query_row("SELECT EXISTS (SELECT 1 FROM authority_consequential_path WHERE ship = ?1)", [ship], |r| r.get(0))
        .internal()?;
    if !has {
        for path in CONSEQUENTIAL_PATHS {
            conn.execute(
                "INSERT OR IGNORE INTO authority_consequential_path (ship, path, added_by, added_at) VALUES (?1, ?2, 'engine', ?3)",
                params![ship, path, now],
            )
            .internal()?;
        }
    }
    conn.prepare("SELECT path FROM authority_consequential_path WHERE ship = ?1 ORDER BY path")
        .and_then(|mut stmt| stmt.query_map([ship], |r| r.get(0))?.collect())
        .internal()
}

fn on_list(path: &str, entry: &str) -> bool {
    if let Some((prefix, suffix)) = entry.split_once('*') {
        return path.len() >= prefix.len() + suffix.len() && path.starts_with(prefix) && path.ends_with(suffix);
    }
    if entry.ends_with('/') {
        return path.starts_with(entry);
    }
    path == entry
}

/// A merge's recorded facts, checked: what is missing or failing in facts 1 to 4, what is wrong with the
/// classification, and whether the change is consequential.
struct MergeFacts {
    failing: Vec<String>,
    unclassified: Vec<String>,
    consequential: Vec<String>,
}

fn merge_facts(conn: &Connection, ship: &str, subject: &Value, facts: Option<&Value>, now: i64) -> Result<MergeFacts, EngineError> {
    let head = subject.get("head").and_then(Value::as_str).unwrap_or_default();
    let empty = json!({});
    let facts = facts.unwrap_or(&empty);
    let mut out = MergeFacts { failing: Vec::new(), unclassified: Vec::new(), consequential: Vec::new() };
    let mut bases = Vec::new();
    for name in ["ci", "reviews", "findings", "scope"] {
        let Some(fact) = facts.get(name) else {
            out.failing.push(format!("{name} is missing"));
            continue;
        };
        if fact.get("head").and_then(Value::as_str) != Some(head) {
            out.failing.push(format!("{name} names another head commit"));
        }
        match fact.get("base").and_then(Value::as_str) {
            Some(base) => bases.push(base.to_owned()),
            None => out.failing.push(format!("{name} names no base commit")),
        }
        match fact.get("state").and_then(Value::as_str) {
            Some("passed") => {}
            Some(state) => out.failing.push(format!("{name} {state}")),
            None => out.failing.push(format!("{name} has no state")),
        }
    }
    match facts.get("classification") {
        None => out.unclassified.push("classification is missing".to_owned()),
        Some(c) => {
            if c.get("head").and_then(Value::as_str) != Some(head) {
                out.unclassified.push("classification names another head commit".to_owned());
            }
            if let Some(base) = c.get("base").and_then(Value::as_str) {
                bases.push(base.to_owned());
            }
            match c.get("declared").and_then(Value::as_str) {
                Some("routine") => {}
                Some("consequential") => out.consequential.push("declared consequential".to_owned()),
                _ => out.unclassified.push("classification declares neither routine nor consequential".to_owned()),
            }
        }
    }
    bases.dedup();
    if bases.len() > 1 {
        out.failing.push("the facts name different base commits".to_owned());
    }
    let list = consequential_paths(conn, ship, now)?;
    for changed in facts.get("paths").and_then(Value::as_array).into_iter().flatten() {
        for key in ["path", "renamed_from"] {
            if let Some(path) = changed.get(key).and_then(Value::as_str) {
                if list.iter().any(|entry| on_list(path, entry)) {
                    out.consequential.push(format!("touches {path}"));
                }
            }
        }
    }
    if facts.get("labels").and_then(Value::as_array).is_some_and(|l| l.iter().any(|l| l == "consequential")) {
        out.consequential.push("labelled consequential".to_owned());
    }
    match facts.get("consequential_findings") {
        Some(Value::Array(f)) if !f.is_empty() => out.consequential.push("a finding marks it consequential".to_owned()),
        Some(Value::Bool(true)) => out.consequential.push("a finding marks it consequential".to_owned()),
        _ => {}
    }
    Ok(out)
}

fn check_subject(capability: &str, subject: &Value) -> Result<(), EngineError> {
    let need: &[&str] = match capability {
        "external.merge" => &["repository", "pull_request", "head"],
        "external.paid_runs" => &["provider", "session"],
        _ => &[],
    };
    if !subject.is_object() {
        return Err(EngineError::bad_input("subject", "The subject is an object."));
    }
    for key in need {
        if subject.get(*key).is_none_or(Value::is_null) {
            return Err(EngineError::bad_input(&format!("subject.{key}"), format!("A {capability} subject names its {key}.")));
        }
    }
    Ok(())
}

/// The row a delegated chain hangs from.
fn root(conn: &Connection, a: &Auth) -> Result<Auth, EngineError> {
    let mut at = a.clone();
    while let Some(parent) = at.parent.clone() {
        match auth(conn, &parent)? {
            Some(p) => at = p,
            None => break,
        }
    }
    Ok(at)
}

/// The usage counted against `root` in its budget's current period.
fn counted(conn: &Connection, root: &str, budget: &Budget, now: OffsetDateTime) -> Result<i64, EngineError> {
    let from = if budget.period == "month" {
        now.replace_day(1).map(|d| d.replace_time(time::Time::MIDNIGHT).unix_timestamp()).unwrap_or(0)
    } else {
        i64::MIN
    };
    conn.query_row(
        "SELECT COALESCE(SUM(u.amount), 0) FROM authority_usage u WHERE u.recorded_at >= ?2 AND u.authorization IN (
             WITH RECURSIVE tree(id) AS (
                 SELECT ?1 UNION SELECT a.id FROM authority_authorization a JOIN tree ON a.parent = tree.id OR a.replaces = tree.id
             ) SELECT id FROM tree)",
        params![root, from],
        |r| r.get(0),
    )
    .internal()
}

pub(crate) fn use_external(ctx: &mut Ctx<'_>, input: UseExternal) -> Result<UseRecorded, EngineError> {
    check_capability("capability", &input.capability)?;
    if !input.capability.starts_with("external.") {
        return Err(EngineError::bad_input("capability", "authority.use records an external.* action."));
    }
    check_scope("scope", &input.scope)?;
    check_subject(&input.capability, &input.subject)?;
    let db = ctx.db;
    let now = ctx.now_unix();
    // The caller first, so a stranger can't learn which bindings exist.
    if !is_owner(ctx.caller) && ctx.caller.binding.as_deref() != Some(input.binding.as_str()) {
        return Err(EngineError::new(ErrorCode::Forbidden, "authority.use is for the owner or the acting binding.").with("reason", "no_authorization"));
    }
    let Some((role, live)) = role_of_binding(db, &input.binding)? else {
        return Err(EngineError::not_found(format!("There is no binding {}.", input.binding)));
    };
    if !live {
        return Err(EngineError::refused("authorization_revoked", format!("The binding {} has ended.", input.binding)).with("because", "binding_ended"));
    }
    if let Some(earlier) = unreconciled(db, &role.id, &input.capability, &input.subject, now)? {
        ctx.keep = true;
        return Err(EngineError::refused(
            "outcome_unknown",
            format!("The outcome of {earlier}, an earlier use of the same thing, is unknown. Reconcile it before using it again."),
        )
        .with("use", earlier));
    }
    let mut ceiling = None;
    let mut because = Vec::new();
    let mut merge = None;
    if input.capability == "external.merge" {
        let facts = merge_facts(db, &role.ship, &input.subject, input.facts.as_ref(), now)?;
        because.extend(facts.failing.iter().cloned());
        because.extend(facts.unclassified.iter().cloned());
        because.extend(facts.consequential.iter().cloned());
        if !because.is_empty() {
            ceiling = Some(Mode::ApprovalRequired);
        }
        merge = Some(facts);
    }
    if input.capability == "external.paid_runs" {
        paid_start(ctx, &role, &input)?;
    }
    let allowed = check(ctx, &role, &input.capability, &input.scope, &input.subject, input.facts.as_ref(), ceiling, &because, None)?;
    if let (Some(facts), true) = (&merge, allowed.auth.one_time()) {
        // Under the owner's one-time yes, facts 1 to 4 are checked again, and the diff must be the one allowed.
        if !facts.failing.is_empty() {
            ctx.keep = true;
            ctx.attribution = Some((allowed.auth.id.clone(), allowed.rule.clone()));
            // No request: asking to merge what fails its checks is pointless. The allowance stays unused, and still
            // stands if the checks pass at the same head before its not_after.
            return Err(EngineError::refused("facts_failing", "The merge's checks no longer pass. Only Return is left. The owner's allowance stays for this head if they pass again; the owner can revoke it to start over.")
                .with("because", facts.failing.clone())
                .with("authorization", allowed.auth.id.clone()));
        }
        let asked = allowed.auth.request.as_deref().map(|id| request(db, id)).transpose()?.flatten();
        let allowed_patch = asked
            .and_then(|r| r.facts)
            .and_then(|f| serde_json::from_str::<Value>(&f).ok())
            .and_then(|f| f.get("patch_id").cloned());
        let patch = input.facts.as_ref().and_then(|f| f.get("patch_id")).cloned();
        if allowed_patch != patch {
            ctx.keep = true;
            return Err(EngineError::refused("request_changed", "The pull request's diff changed since the owner allowed it.")
                .with("authorization", allowed.auth.id.clone()));
        }
    }
    let id = format!("us_{}", ulid(ctx.now));
    let subject_digest = digest(&input.subject);
    db.execute(
        "INSERT INTO authority_use (id, authorization, role, binding, capability, scope, subject, subject_digest, facts, receipt, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11)",
        params![
            id,
            allowed.auth.id,
            role.id,
            input.binding,
            input.capability,
            input.scope,
            input.subject.to_string(),
            subject_digest,
            input.facts.as_ref().map(Value::to_string),
            ctx.receipt,
            now
        ],
    )
    .internal()?;
    commit_use(ctx, &role, &allowed, "authority.use", &input.capability, &input.scope, Some(&input.subject), input.facts.as_ref())?;
    Ok(UseRecorded { r#use: id, authorization: allowed.auth.id.clone(), rule: allowed.rule })
}

/// A paid start within its budget: the provider and account must be the ones authorized, and the counted total
/// must be under the limit. At the limit the start is refused and a request to raise the budget is raised.
fn paid_start(ctx: &mut Ctx<'_>, role: &RoleInfo, input: &UseExternal) -> Result<(), EngineError> {
    let db = ctx.db;
    let Pick::Live(a) = pick(db, &role.id, &input.capability, &input.scope, ctx.now_unix())? else { return Ok(()) };
    let root = root(db, &a)?;
    let (Some(own), Some(budget)) = (a.budget(), root.budget()) else {
        ctx.keep = true;
        return Err(no_authorization(&input.capability, &input.scope).with("because", "the authorization has no budget"));
    };
    let provider = input.subject.get("provider").and_then(Value::as_str);
    let account = input.subject.get("account").and_then(Value::as_str);
    if provider != Some(own.provider.as_str()) || (own.account.is_some() && account != own.account.as_deref()) {
        ctx.keep = true;
        return Err(no_authorization(&input.capability, &input.scope).with("because", "another provider or account"));
    }
    let total = counted(db, &root.id, &budget, ctx.now)?;
    if total >= budget.limit {
        let conditions = root.conditions.as_deref().and_then(|c| serde_json::from_str::<Value>(c).ok());
        let request = raise(
            ctx,
            role,
            Ask {
                kind: "grant",
                capability: Some(&input.capability),
                scope: Some(&root.scope),
                authorization: Some(&root.id),
                conditions: conditions.as_ref(),
                reason: "The budget is spent. Raise or extend it.",
                ..Ask::default()
            },
        )?;
        ctx.keep = true;
        ctx.attribution = Some((a.id.clone(), a.rule()));
        return Err(EngineError::refused("budget_exceeded", format!("The budget of {} {} is spent.", budget.limit, budget.unit))
            .with("request", request)
            .with("total", total)
            .with("limit", budget.limit));
    }
    Ok(())
}

/// How long a use may go without an outcome before it reads as `unknown` (A-011, Uses and outcomes).
const OUTCOME_WAIT_SECS: i64 = 15 * 60;

/// A use's outcome as of `now`: its latest recorded one, `unknown` once it has gone [`OUTCOME_WAIT_SECS`] with
/// none, and `None` while the host may still record it. Every read of an outcome and the check before a new use
/// compute it here. It is computed when read: nothing is written and no `authority.outcome` event fires when the
/// wait passes. The host reconciles a computed `unknown` by recording the outcome it finds; there is no stored
/// `unknown` to name.
pub(crate) fn outcome_as_of(conn: &Connection, use_id: &str, now: i64) -> Result<Option<String>, EngineError> {
    let recorded: Option<String> = conn
        .query_row("SELECT outcome FROM authority_outcome WHERE use_id = ?1 ORDER BY seq DESC LIMIT 1", [use_id], |r| r.get(0))
        .optional()
        .internal()?;
    if recorded.is_some() {
        return Ok(recorded);
    }
    let at: Option<i64> = conn.query_row("SELECT created_at FROM authority_use WHERE id = ?1", [use_id], |r| r.get(0)).optional().internal()?;
    Ok(at.filter(|at| now - at >= OUTCOME_WAIT_SECS).map(|_| "unknown".to_owned()))
}

/// An earlier use of the same thing whose outcome is unknown is reconciled first, never tried again blind.
fn unreconciled(conn: &Connection, role: &str, capability: &str, subject: &Value, now: i64) -> Result<Option<String>, EngineError> {
    let wanted = identity(capability, subject);
    let uses: Vec<(String, String)> = conn
        .prepare_cached("SELECT id, subject FROM authority_use WHERE role = ?1 AND capability = ?2 ORDER BY created_at")
        .and_then(|mut stmt| stmt.query_map(params![role, capability], |r| Ok((r.get(0)?, r.get(1)?)))?.collect())
        .internal()?;
    for (id, stored) in uses {
        let same = serde_json::from_str::<Value>(&stored).is_ok_and(|s| identity(capability, &s) == wanted);
        if same && outcome_as_of(conn, &id, now)?.as_deref() == Some("unknown") {
            return Ok(Some(id));
        }
    }
    Ok(None)
}

pub(crate) fn outcome(ctx: &mut Ctx<'_>, input: RecordOutcome) -> Result<OutcomeRecorded, EngineError> {
    let db = ctx.db;
    let found: Option<(String, String)> = db
        .query_row("SELECT role, capability FROM authority_use WHERE id = ?1", [&input.r#use], |r| Ok((r.get(0)?, r.get(1)?)))
        .optional()
        .internal()?;
    let Some((role_id, capability)) = found else {
        return Err(EngineError::not_found(format!("There is no use {}.", input.r#use)));
    };
    if let Some(me) = need_party(ctx, "authority.outcome")? {
        if me.id != role_id {
            return Err(EngineError::new(ErrorCode::Forbidden, "Only the owner or the role that used it records an outcome.").with("reason", "no_authorization"));
        }
    }
    let last: Option<(i64, String)> = db
        .query_row("SELECT seq, outcome FROM authority_outcome WHERE use_id = ?1 ORDER BY seq DESC LIMIT 1", [&input.r#use], |r| Ok((r.get(0)?, r.get(1)?)))
        .optional()
        .internal()?;
    match (&last, input.reconciles) {
        (None, None) => {}
        (Some((seq, outcome)), Some(r)) if *seq as u64 == r && outcome == "unknown" => {}
        (Some((seq, _)), Some(r)) if *seq as u64 == r => {
            return Err(EngineError::bad_input("reconciles", "Only an unknown outcome is reconciled."));
        }
        (Some(_), None) => return Err(EngineError::bad_input("reconciles", "This use has an outcome. Reconcile an unknown one by naming it.")),
        _ => return Err(EngineError::bad_input("reconciles", "That is not this use's latest outcome.")),
    }
    let kind = match input.outcome {
        OutcomeKind::Succeeded => "succeeded",
        OutcomeKind::Failed => "failed",
        OutcomeKind::Unknown => "unknown",
    };
    let now = ctx.now_unix();
    db.execute(
        "INSERT INTO authority_outcome (use_id, outcome, refs, reconciles, receipt, recorded_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
        params![input.r#use, kind, Value::from(input.refs.clone()).to_string(), input.reconciles.map(|r| r as i64), ctx.receipt, now],
    )
    .internal()?;
    let seq = db.last_insert_rowid() as u64;
    let role = role(db, &role_id)?.ok_or_else(|| EngineError::internal("A use names no role."))?;
    let by = actor(ctx.caller);
    log(
        db,
        now,
        Entry { kind: AUTHORITY_OUTCOME, role: Some(&role_id), capability: Some(&capability), receipt: Some(ctx.receipt), ..Entry::default() },
        &by,
        &json!({ "use": input.r#use, "outcome": kind, "refs": input.refs, "reconciles": input.reconciles }),
    )?;
    ctx.emit(AUTHORITY_OUTCOME, &AuthorityOutcomeData { role: role.reference(), r#use: input.r#use, outcome: input.outcome, seq, reconciles: input.reconciles })?;
    Ok(OutcomeRecorded { seq })
}

pub(crate) fn usage(ctx: &mut Ctx<'_>, input: RecordUsage) -> Result<UsageRecorded, EngineError> {
    if !is_owner(ctx.caller) {
        return Err(owner_only("authority.usage"));
    }
    super::crew::text("session", &input.session)?;
    super::crew::text("unit", &input.unit)?;
    super::crew::text("source", &input.source)?;
    let db = ctx.db;
    let Some(a) = auth(db, &input.authorization)? else {
        return Err(EngineError::not_found(format!("There is no authorization {}.", input.authorization)));
    };
    if a.capability != "external.paid_runs" {
        return Err(EngineError::bad_input("authorization", "Usage is recorded against an external.paid_runs authorization."));
    }
    let root = root(db, &a)?;
    let Some(budget) = root.budget() else {
        return Err(EngineError::bad_input("authorization", "That authorization has no budget."));
    };
    let role = role(db, &a.role)?.ok_or_else(|| EngineError::internal("An authorization names no role."))?;
    let conditions = root.conditions.as_deref().and_then(|c| serde_json::from_str::<Value>(c).ok());
    let total = counted(db, &root.id, &budget, ctx.now)?;
    let hold = |ctx: &mut Ctx<'_>, why: &str| {
        raise(
            ctx,
            &role,
            Ask {
                kind: "grant",
                capability: Some("external.paid_runs"),
                scope: Some(&root.scope),
                authorization: Some(&root.id),
                conditions: conditions.as_ref(),
                reason: why,
                ..Ask::default()
            },
        )
    };
    let unknown = match input.amount {
        None => Some("The session's usage is unknown."),
        Some(_) if input.late => Some("The session's usage arrived after the poll for its turn."),
        Some(_) if input.unit != budget.unit => Some("The session's usage is in another unit than the budget's."),
        Some(amount) if amount < 0 => return Err(EngineError::bad_input("amount", "An amount is zero or more.")),
        Some(_) => None,
    };
    if let Some(why) = unknown {
        // Never counted as zero: the session is held and the owner asked.
        let request = hold(ctx, why)?;
        return Ok(UsageRecorded { total, limit: budget.limit, hold: true, request: Some(request) });
    }
    let amount = input.amount.unwrap_or(0);
    let now = ctx.now_unix();
    db.execute(
        "INSERT INTO authority_usage (authorization, session, amount, unit, source, recorded_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
        params![a.id, input.session, amount, input.unit, input.source, now],
    )
    .internal()?;
    let total = total + amount;
    let by = actor(ctx.caller);
    log(
        db,
        now,
        Entry { kind: "authority.usage", role: Some(&a.role), capability: Some("external.paid_runs"), authorization: Some(&a.id), receipt: Some(ctx.receipt), ..Entry::default() },
        &by,
        &json!({ "session": input.session, "amount": amount, "unit": input.unit, "total": total }),
    )?;
    if total >= budget.limit {
        let request = hold(ctx, "The budget is spent. Raise or extend it.")?;
        return Ok(UsageRecorded { total, limit: budget.limit, hold: true, request: Some(request) });
    }
    Ok(UsageRecorded { total, limit: budget.limit, hold: false, request: None })
}

mod desktop;
pub(crate) use desktop::{done, roster};

#[cfg(test)]
mod messaging_scope;

mod role_limit;
pub(crate) use role_limit::{limit_to_messaging, preview_messaging_limit};

#[cfg(test)]
mod messaging_limit;

#[cfg(test)]
pub(super) use messaging_limit::assert_messaging_role;
