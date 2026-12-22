//! A test-only proof for #44: the owner limits a role that nobody has held to messaging, in one operation.
//!
//! [`limit`] is served only by [`Fixture`], through the Engine's own `dispatch`, transaction, idempotency and
//! receipts, on a store in a temporary folder. No shipped Engine serves it and no catalogue lists it.

use std::sync::Arc;

use marlotte_engine_api::{Call, CallerKind, Credential, Operation, Permission, Reply};
use serde::Deserialize;

use super::*;
use crate::{Engine, ManualClock};

// ---------------------------------------------------------------------------------------------------------------
// The proposed operation

struct Limit;

impl Operation for Limit {
    const NAME: &'static str = "authority.limit_to_messaging";
    const V: u32 = 1;
    const PERMISSION: Option<Permission> = None;
    const MUTATING: bool = true;
    type Input = Value;
    type Output = Value;
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Confirmed {
    role: String,
    /// The digest of the [`proposal`] the owner confirmed.
    pin: String,
}

/// What the owner confirms: the role, the rules its first binding would have now, and those it would have after.
fn proposal(db: &Connection, target: &RoleInfo, now: i64) -> Result<Value, EngineError> {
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

fn any(db: &Connection, sql: &str, role: &str) -> Result<bool, EngineError> {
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

fn limit(ctx: &mut Ctx<'_>, input: Value) -> Result<Value, EngineError> {
    if !is_owner(ctx.caller) {
        return Err(owner_only(Limit::NAME));
    }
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

// ---------------------------------------------------------------------------------------------------------------
// The disposable store

const SHIP: &str = "fixture";
const OWNER: &[u8] = b"temporary fixture owner";

struct Fixture {
    dir: tempfile::TempDir,
    engine: Engine,
    owner: Caller,
}

/// What an attempt may change: authorizations, their log, remembered keys and receipts.
type Counts = (i64, i64, i64, i64);

impl Fixture {
    fn new() -> Self {
        let dir = tempfile::tempdir().unwrap();
        let engine = Engine::open(dir.path()).unwrap().serving::<Limit>(limit);
        let fixture = Self { dir, engine, owner: Caller::presenting(Credential::Owner { token_sha256: sha256_hex(OWNER) }, Some(501)) };
        fixture.know_owner();
        fixture
    }

    /// Makes the synthetic owner the store's owner, so no test reads a token file.
    fn know_owner(&self) {
        let changed = self.db().execute("UPDATE crew_owner SET token_sha256 = ?1 WHERE singleton = 1", [sha256_hex(OWNER)]);
        assert_eq!(changed.unwrap(), 1);
    }

    /// Another Engine on the same store, as a second process would be.
    fn another(&self) -> Engine {
        // Removed unread, so opening makes a token of its own and does not read this one.
        std::fs::remove_file(self.dir.path().join("private/owner.token")).unwrap();
        let other = Engine::open(self.dir.path()).unwrap().serving::<Limit>(limit);
        self.know_owner();
        other
    }

    fn db(&self) -> Connection {
        Connection::open(self.dir.path().join("fleet.sqlite")).unwrap()
    }

    fn send(&self, who: &Caller, op: &str, input: Value, key: &str) -> Reply {
        send(&self.engine, who, op, input, key)
    }

    fn ok(&self, who: &Caller, op: &str, input: Value, key: &str) -> Value {
        let reply = self.send(who, op, input, key);
        assert!(reply.ok, "{op}: {:?}", reply.error);
        reply.result.unwrap()
    }

    fn register(&self, name: &str) -> String {
        let input = json!({"scope":{"ship":SHIP},"role":name,"title":match name { FIRST_MATE => "First mate", "engineer" => "Engineer", _ => name }});
        self.ok(&self.owner, "crew.register", input, &format!("register-{name}"))["role"].as_str().unwrap().to_owned()
    }

    fn claim(&self, name: &str, label: &str) -> Value {
        self.ok(&session(name), "crew.claim", claiming(name, label), &format!("claim-{label}"))
    }

    fn hold(&self, name: &str, label: &str) -> (Caller, Value) {
        let claim = self.claim(name, label);
        let bound = self.ok(&self.owner, "crew.bind", json!({"claim":claim["claim"],"code":claim["code"]}), &format!("bind-{label}"));
        (Caller::presenting(Credential::Binding { token_sha256: sha256_hex(label.as_bytes()) }, Some(501)), bound)
    }

    fn proposal(&self, id: &str) -> Value {
        let db = self.db();
        proposal(&db, &role(&db, id).unwrap().unwrap(), OffsetDateTime::now_utc().unix_timestamp()).unwrap()
    }

    /// The input an owner who has just read the preview would send.
    fn confirmed(&self, id: &str) -> Value {
        json!({ "role": id, "pin": digest(&self.proposal(id)) })
    }

    fn counts(&self) -> Counts {
        self.db()
            .query_row(
                "SELECT (SELECT count(*) FROM authority_authorization), (SELECT count(*) FROM authority_log),
                        (SELECT count(*) FROM idempotency), (SELECT count(*) FROM receipts)",
                [],
                |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)),
            )
            .unwrap()
    }

    /// Sends a call that must be refused as `reason`, leaving nothing but the refusal's receipt.
    fn refuses(&self, who: &Caller, input: Value, reason: &str) {
        let before = self.counts();
        let reply = self.send(who, Limit::NAME, input, &format!("refused-{}", before.3));
        assert!(reply.result.is_none());
        let error = reply.error.unwrap();
        assert_eq!(error.details.get("reason").and_then(Value::as_str).unwrap_or(error.code.as_str()), reason, "{error:?}");
        assert_eq!(self.counts(), (before.0, before.1, before.2, before.3 + 1), "{reason}");
    }

    fn live_rules(&self, id: &str) -> Vec<Auth> {
        auths(&self.db(), "a.role = ?1 AND a.revoked_at IS NULL", [id]).unwrap()
    }
}

fn send(engine: &Engine, who: &Caller, op: &str, input: Value, key: &str) -> Reply {
    engine.dispatch(Call::new(op, input).with_idempotency_key(key), who)
}

fn session(name: &str) -> Caller {
    Caller::socket(CallerKind::Agent, name, Some(501))
}

fn claiming(name: &str, label: &str) -> Value {
    json!({"scope":{"ship":SHIP},"role":name,"provider":"Fixture","harness":"Test","label":label,
        "token_sha256":sha256_hex(label.as_bytes())})
}

/// Asserts that `rules` lets a role use threads in its Ship and nothing else.
fn only_messaging(name: &str, rules: &Value) {
    only_messaging_in(name, SHIP, rules);
}

fn only_messaging_in(name: &str, ship: &str, rules: &Value) {
    let rules = rules.as_array().unwrap();
    let mut listed: Vec<_> = rules.iter().map(|r| r["capability"].as_str().unwrap()).collect();
    let mut wanted: Vec<_> = defaults(name, ship).into_iter().map(|(capability, _, _)| capability).collect();
    listed.sort_unstable();
    wanted.sort_unstable();
    assert_eq!(listed, wanted, "every default is accounted for");
    let open: Vec<_> = rules.iter().filter(|r| r["mode"] != "prohibited").collect();
    assert_eq!(open.len(), 1);
    assert_eq!((&open[0]["capability"], &open[0]["scope"], &open[0]["mode"]), (&json!("threads"), &json!(format!("ship:{ship}")), &json!("automatic")));
}

// ---------------------------------------------------------------------------------------------------------------
// Tests

#[test]
fn one_call_limits_a_role_and_its_first_binding_matches_the_preview() {
    let f = Fixture::new();
    for name in [FIRST_MATE, "engineer"] {
        let id = f.register(name);
        let shown = f.proposal(&id);
        only_messaging(name, &shown["after"]);
        let before = f.counts();
        let reply = f.send(&f.owner, Limit::NAME, f.confirmed(&id), &format!("limit-{name}"));
        assert!(reply.ok, "{:?}", reply.error);
        let result = reply.result.unwrap();
        assert_eq!(result["first_binding"], shown["after"]);

        // One receipt covers every row, and each row's log entry names it.
        let written = defaults(name, SHIP).len() as i64 - 1;
        assert_eq!(f.counts(), (before.0 + written, before.1 + written, before.2 + 1, before.3 + 1));
        assert_eq!(result["authorizations"].as_array().unwrap().len() as i64, written);
        let logged: i64 = f
            .db()
            .query_row(
                "SELECT count(*) FROM authority_log l JOIN authority_authorization a ON a.id = l.authorization
                 WHERE l.receipt = ?1 AND l.kind = 'authority.granted' AND a.role = ?2 AND a.mode = 'prohibited'
                   AND a.source = 'owner'",
                params![reply.receipt.id, id],
                |r| r.get(0),
            )
            .unwrap();
        assert_eq!(logged, written);

        // The approval card shows the same rules, with row ids.
        let claim = f.claim(name, &format!("{name}-first"));
        let cards = f.ok(&f.owner, "authority.requests", json!({"state":"pending"}), "");
        let mut card = cards["requests"][0]["facts"]["preview"]["rules"].clone();
        for rule in card.as_array_mut().unwrap() {
            rule.as_object_mut().unwrap().remove("id");
        }
        card.as_array_mut().unwrap().sort_by_cached_key(Value::to_string);
        assert_eq!(card, shown["after"]);

        // Binding, and binding a successor, open only threads.
        f.ok(&f.owner, "crew.bind", json!({"claim":claim["claim"],"code":claim["code"]}), &format!("bind-{name}"));
        let first = Caller::presenting(Credential::Binding { token_sha256: sha256_hex(format!("{name}-first").as_bytes()) }, Some(501));
        let (next, _) = f.hold(name, &format!("{name}-next"));
        assert!(!f.send(&first, "threads.list", json!({"scope":{"ship":SHIP}}), "").ok);
        assert!(f.send(&next, "threads.list", json!({"scope":{"ship":SHIP}}), "").ok);
        let denied = f.send(&next, "voyage.list", json!({}), "").error.unwrap();
        assert_eq!(denied.details["reason"], "prohibited");
        let live = f.live_rules(&id);
        assert_eq!(live.len() as i64, written + 1);
        assert_eq!(live.iter().filter(|a| a.mode != "prohibited").map(|a| a.capability.as_str()).collect::<Vec<_>>(), ["threads"]);
    }
}

#[test]
fn a_shipped_engine_neither_serves_nor_lists_the_limit() {
    let dir = tempfile::tempdir().unwrap();
    let engine = Engine::open(dir.path()).unwrap();
    let reply = send(&engine, &session("engineer"), Limit::NAME, json!({}), "limit");
    assert_eq!(reply.error.unwrap().code, ErrorCode::UnknownOp);
    assert!(marlotte_engine_api::catalogue().operations.iter().all(|op| op.name != Limit::NAME));
}

#[test]
fn a_pending_claim_refuses_the_limit() {
    let f = Fixture::new();
    let id = f.register("engineer");
    f.claim("engineer", "waiting");
    f.refuses(&f.owner, f.confirmed(&id), "claim_pending");

    // Declining the claim clears the way.
    let cards = f.ok(&f.owner, "authority.requests", json!({"state":"pending"}), "");
    f.ok(&f.owner, "authority.decide", json!({"request":cards["requests"][0]["request"],"answer":"declined"}), "decline");
    f.ok(&f.owner, Limit::NAME, f.confirmed(&id), "limit");
}

#[test]
fn an_expired_claim_refuses_the_limit_until_it_is_closed() {
    let dir = tempfile::tempdir().unwrap();
    let clock = Arc::new(ManualClock::new(OffsetDateTime::now_utc()));
    let engine = Engine::open_with_clock(dir.path(), clock.clone()).unwrap().serving::<Limit>(limit);
    let f = Fixture { dir, engine, owner: Caller::presenting(Credential::Owner { token_sha256: sha256_hex(OWNER) }, Some(501)) };
    f.know_owner();
    let id = f.register("engineer");
    let claim = f.claim("engineer", "late");
    clock.advance(time::Duration::days(2));
    f.refuses(&f.owner, f.confirmed(&id), "claim_pending");
    // Trying to bind it closes it, and then the role is free again.
    let late = f.send(&f.owner, "crew.bind", json!({"claim":claim["claim"],"code":claim["code"]}), "late");
    assert_eq!(late.error.unwrap().details["reason"], "request_closed");
    f.ok(&f.owner, Limit::NAME, f.confirmed(&id), "limit");
}

#[test]
fn a_role_that_has_had_a_holder_refuses_the_limit() {
    let f = Fixture::new();
    let id = f.register("engineer");
    let (holder, bound) = f.hold("engineer", "holder");
    f.refuses(&f.owner, f.confirmed(&id), "role_was_held");
    f.ok(&holder, "crew.release", json!({"binding":bound["binding"],"reason":"Done"}), "release");
    let live = any(&f.db(), "SELECT 1 FROM crew_binding WHERE role = ?1 AND ended_at IS NULL", &id).unwrap();
    assert!(!live, "nobody holds the role now");
    f.refuses(&f.owner, f.confirmed(&id), "role_was_held");
}

#[test]
fn any_rule_or_trace_of_one_refuses_the_limit() {
    let f = Fixture::new();
    let grant = |id: &str, mode: &str, key: &str| {
        let input = json!({"role":id,"capability":"voyage.read","scope":"ship:fixture","mode":mode,"reason":"Fixture"});
        f.ok(&f.owner, "authority.grant", input, key)["authorization"]["id"].as_str().unwrap().to_owned()
    };
    // Looser than the limit.
    let id = f.register("looser");
    grant(&id, "automatic", "looser");
    f.refuses(&f.owner, f.confirmed(&id), "rules_exist");

    // The first row of a limit made by separate grants.
    let id = f.register("partial");
    grant(&id, "prohibited", "partial");
    f.refuses(&f.owner, f.confirmed(&id), "rules_exist");

    // A revoked row, which no preview or roster shows.
    let id = f.register("revoked");
    let clean = f.proposal(&id);
    let row = grant(&id, "automatic", "revoked");
    f.ok(&f.owner, "authority.revoke", json!({"authorization":row,"reason":"Fixture"}), "revoke");
    assert_eq!(f.proposal(&id), clean);
    f.refuses(&f.owner, f.confirmed(&id), "rules_exist");

    // Rows only the Engine's store can tell apart from an owner's prohibition.
    let now = OffsetDateTime::now_utc();
    for (name, source, held, not_after, kind) in [
        ("delegated", Source::Delegated, false, None, "standing"),
        ("migrated", Source::Migrated, false, None, "standing"),
        ("held", Source::Owner, true, None, "standing"),
        ("expired", Source::Owner, false, Some(1), "standing"),
        ("one-time", Source::Owner, false, None, "one_time"),
    ] {
        let id = f.register(name);
        let mut row = fresh(&id, "voyage.read", "ship:fixture", Mode::Prohibited, kind, source, "owner", "Fixture", now);
        (row.held, row.not_after) = (held, not_after);
        insert(&f.db(), &row).unwrap();
        f.refuses(&f.owner, f.confirmed(&id), "rules_exist");
    }
}

#[test]
fn only_the_owner_with_the_current_preview_can_limit_a_role() {
    let f = Fixture::new();
    let id = f.register("engineer");
    let other = f.register("designer");
    let input = f.confirmed(&id);
    // Another role's preview, the same role's from an Engine with other defaults, and a role that does not exist.
    f.refuses(&f.owner, json!({"role":id,"pin":f.confirmed(&other)["pin"]}), "preview_changed");
    let mut old = f.proposal(&id);
    old["before"]["rules"].as_array_mut().unwrap().pop();
    f.refuses(&f.owner, json!({"role":id,"pin":digest(&old)}), "preview_changed");
    f.refuses(&f.owner, json!({"role":"cr_missing","pin":input["pin"]}), "not_found");
    f.refuses(&f.owner, json!({"role":id}), "bad_input");
    f.refuses(&f.owner, json!({"role":id,"pin":input["pin"],"mode":"automatic"}), "bad_input");

    f.refuses(&session("visitor"), input.clone(), "owner_only");
    f.refuses(&Caller::socket(CallerKind::Person, "owner", Some(501)), input.clone(), "owner_only");
    let (mate, _) = {
        f.register(FIRST_MATE);
        f.hold(FIRST_MATE, "mate")
    };
    f.refuses(&mate, input.clone(), "owner_only");
    f.ok(&f.owner, Limit::NAME, input, "limit");
}

#[test]
fn a_failure_at_any_write_leaves_nothing_and_the_same_key_can_succeed() {
    let f = Fixture::new();
    let id = f.register("engineer");
    let input = f.confirmed(&id);
    let extra = "INSERT INTO authority_authorization (id, role, capability, scope, mode, kind, source, granted_by, reason, created_at, revoked_at, revoked_by)
        VALUES ('au_extra', NEW.role, 'threads', NEW.scope, 'automatic', 'standing', 'default', 'engine', 'Fixture', 1, 1, 'fixture');";
    let fail = "SELECT RAISE(ABORT, 'fixture');";
    for (table, when, body) in [
        // The sixth row, the last row's log entry, and the key remembered after every row and the receipt.
        ("authority_authorization", "(SELECT count(*) FROM authority_authorization) = 6", fail),
        ("authority_log", "(SELECT count(*) FROM authority_authorization) = 11 AND NEW.kind = 'authority.granted'", fail),
        ("idempotency", "NEW.op = 'authority.limit_to_messaging'", fail),
        // A row that would stop the first binding from opening threads, caught by the comparison with the preview.
        ("authority_authorization", "NEW.capability = 'external.merge'", extra),
    ] {
        f.db().execute_batch(&format!("CREATE TRIGGER fixture AFTER INSERT ON {table} WHEN {when} BEGIN {body} END;")).unwrap();
        let before = f.counts();
        let reply = f.send(&f.owner, Limit::NAME, input.clone(), "limit");
        assert_eq!(reply.error.unwrap().code, ErrorCode::Internal, "{table}");
        assert_eq!(f.counts(), (before.0, before.1, before.2, before.3 + 1), "{table}: only the refusal's receipt is kept");
        assert!(auths(&f.db(), "a.role = ?1", [&id]).unwrap().is_empty());
        f.db().execute_batch("DROP TRIGGER fixture").unwrap();
    }
    f.ok(&f.owner, Limit::NAME, input, "limit");
}

#[test]
fn the_same_key_returns_the_first_reply_and_writes_nothing() {
    let f = Fixture::new();
    let id = f.register("engineer");
    let other = f.register("designer");
    let input = f.confirmed(&id);
    let first = f.send(&f.owner, Limit::NAME, input.clone(), "limit");
    assert!(first.ok);
    let after = f.counts();
    assert_eq!(json!(f.send(&f.owner, Limit::NAME, input.clone(), "limit")), json!(first));
    assert_eq!(f.counts(), after);

    let reused = f.send(&f.owner, Limit::NAME, f.confirmed(&other), "limit");
    assert_eq!(reused.error.unwrap().details["reason"], "idempotency_key_reused");
    assert!(f.live_rules(&other).is_empty());
    // Another key is another decision, and the role has rules now.
    f.refuses(&f.owner, input.clone(), "rules_exist");

    // The first reply is still there once the role has a holder.
    f.hold("engineer", "holder");
    let after = f.counts();
    assert_eq!(json!(f.send(&f.owner, Limit::NAME, input, "limit")), json!(first));
    assert_eq!(f.counts(), after);
}

#[test]
fn a_racing_claim_is_either_refused_for_or_shown_the_limit() {
    // The claim commits after the owner's preview and before the limit's transaction.
    let f = Fixture::new();
    let id = f.register("engineer");
    let input = f.confirmed(&id);
    let other = f.another();
    f.engine.before_next_write(move || assert!(send(&other, &session("engineer"), "crew.claim", claiming("engineer", "first"), "first").ok));
    let reply = f.send(&f.owner, Limit::NAME, input, "limit");
    assert_eq!(reply.error.unwrap().details["reason"], "claim_pending");
    assert!(f.live_rules(&id).is_empty());

    // The limit commits while a claim waits to write.
    let f = Fixture::new();
    let id = f.register("engineer");
    let (input, owner, other) = (f.confirmed(&id), f.owner.clone(), f.another());
    f.engine.before_next_write(move || assert!(send(&other, &owner, Limit::NAME, input, "limit").ok));
    f.claim("engineer", "second");
    let cards = f.ok(&f.owner, "authority.requests", json!({"state":"pending"}), "");
    only_messaging("engineer", &cards["requests"][0]["facts"]["preview"]["rules"]);
}

mod menu;

/// Compose both test operations with the guarded composer on one disposable Engine.
pub(in crate::registry) fn with_messaging_limits(engine: Engine) -> Engine {
    engine.serving::<menu::Preview>(menu::preview).serving::<Limit>(limit)
}

pub(in crate::registry) fn assert_messaging_role(db: &Connection, id: &str) {
    let target = role(db, id).unwrap().unwrap();
    let live = auths(db, "a.role = ?1 AND a.revoked_at IS NULL", [id]).unwrap();
    let rules = live.iter().map(|a| json!({"capability":a.capability,"scope":a.scope,"mode":a.mode})).collect();
    only_messaging_in(&target.name, &target.ship, &rules);
}
