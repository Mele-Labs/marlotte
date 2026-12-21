//! Delegated authority through `dispatch` (A-011): the defaults a first binding gets, the four modes, the owner's
//! answers and one-time allowances, replacement and revocation, delegation limits, external merges and paid runs,
//! outcomes, receipts and history.
#![allow(unexpected_cfgs)]
#![cfg(crew_messaging)]

use std::fs;
use std::path::Path;
use std::sync::Arc;

use marlotte_engine::api::{Call, Caller, Credential, ErrorCode, Reply};
use marlotte_engine::registry::sha256_hex;
use marlotte_engine::{Engine, ManualClock};
use rusqlite::Connection;
use serde_json::{json, Value};
use tempfile::TempDir;

const SHIP: &str = "marlotte";

struct Home {
    dir: TempDir,
    clock: Arc<ManualClock>,
    engine: Engine,
}

impl Home {
    fn new() -> Self {
        let dir = tempfile::tempdir().unwrap();
        let clock = Arc::new(ManualClock::new(time::OffsetDateTime::now_utc()));
        let engine = Engine::open_with_clock(dir.path(), clock.clone()).unwrap();
        Self { dir, clock, engine }
    }

    fn path(&self) -> &Path {
        self.dir.path()
    }

    fn owner(&self) -> Caller {
        let token = fs::read_to_string(self.path().join("private/owner.token")).unwrap();
        Caller::presenting(Credential::Owner { token_sha256: sha256_hex(token.as_bytes()) }, Some(501))
    }

    fn call(&self, caller: &Caller, op: &str, input: Value, key: Option<&str>) -> Reply {
        let mut call = Call::new(op, input);
        if let Some(key) = key {
            call = call.with_idempotency_key(key);
        }
        self.engine.dispatch(call, caller)
    }

    fn owner_call(&self, op: &str, input: Value, key: &str) -> Value {
        ok(self.call(&self.owner(), op, input, Some(key)))
    }

    /// Registers `name`, claims it with `token` and binds it: the role id, the binding id and its caller.
    fn crew(&self, name: &str, token: &str) -> (String, String, Caller) {
        let role = self.owner_call("crew.register", json!({ "scope": { "ship": SHIP }, "role": name, "title": name }), &format!("reg-{name}"))["role"]
            .as_str()
            .unwrap()
            .to_owned();
        let session = Caller::socket(marlotte_engine::api::CallerKind::Agent, "session", Some(501));
        let claim = ok(self.call(
            &session,
            "crew.claim",
            json!({
                "scope": { "ship": SHIP }, "role": name, "provider": "Anthropic", "harness": "Claude Code",
                "label": name, "token_sha256": sha256_hex(token.as_bytes()),
            }),
            Some(&format!("claim-{name}")),
        ));
        let bound = self.owner_call("crew.bind", json!({ "claim": claim["claim"], "code": claim["code"] }), &format!("bind-{name}"));
        let caller = Caller::presenting(Credential::Binding { token_sha256: sha256_hex(token.as_bytes()) }, Some(501));
        (role, bound["binding"].as_str().unwrap().to_owned(), caller)
    }

    fn db(&self) -> Connection {
        Connection::open(self.path().join("fleet.sqlite")).unwrap()
    }

    /// The live row for `capability` held by `role`.
    fn row(&self, role: &str, capability: &str) -> Option<(String, String, String, bool)> {
        self.db()
            .query_row(
                "SELECT id, scope, mode, held FROM authority_authorization
                 WHERE role = ?1 AND capability = ?2 AND kind = 'standing' AND revoked_at IS NULL",
                [role, capability],
                |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get::<_, i64>(3)? == 1)),
            )
            .ok()
    }

    fn row_role(&self, binding: &str) -> String {
        self.db().query_row("SELECT role FROM crew_binding WHERE id = ?1", [binding], |r| r.get(0)).unwrap()
    }

    fn logged(&self, kind: &str) -> i64 {
        self.db().query_row("SELECT count(*) FROM authority_log WHERE kind = ?1", [kind], |r| r.get(0)).unwrap()
    }

    fn requests(&self, role: &str, state: &str) -> Vec<String> {
        let db = self.db();
        let mut stmt = db.prepare("SELECT id FROM authority_request WHERE role = ?1 AND state = ?2 ORDER BY id").unwrap();
        stmt.query_map([role, state], |r| r.get(0)).unwrap().map(Result::unwrap).collect()
    }
}

#[track_caller]
fn ok(reply: Reply) -> Value {
    assert!(reply.ok, "refused: {:?}", reply.error);
    reply.result.unwrap()
}

#[track_caller]
fn refused(reply: &Reply, code: ErrorCode, reason: &str) -> Value {
    let Some(error) = reply.error.as_ref() else { panic!("not refused: {:?}", reply.result) };
    assert_eq!(error.code, code, "{error:?}");
    assert_eq!(error.details["reason"], json!(reason), "{error:?}");
    assert!(reply.result.is_none());
    serde_json::to_value(&error.details).unwrap()
}

fn record(slug: &str, status: &str) -> Value {
    json!({
        "voyage": slug, "kind": "voyage", "level": "recorded",
        "body": { "title": "Authority", "goal": "Prove the modes", "status": status },
    })
}

fn passing(head: &str, patch: &str, declared: &str, labels: Value) -> Value {
    let fact = json!({ "head": head, "base": "b0", "state": "passed" });
    json!({
        "ci": fact, "reviews": fact, "findings": fact, "scope": fact,
        "classification": { "head": head, "base": "b0", "declared": declared },
        "paths": [{ "path": "crates/marlotte-app/src/lib.rs" }], "labels": labels, "patch_id": patch,
    })
}

fn merge(binding: &str, head: &str, facts: Value) -> Value {
    json!({
        "binding": binding, "capability": "external.merge", "scope": format!("ship:{SHIP}"),
        "subject": { "repository": "Mele-Labs/marlotte", "pull_request": 7, "head": head }, "facts": facts,
    })
}

// ---- Defaults and the four modes ----

#[test]
fn a_first_binding_gets_its_defaults_live_and_each_mode_does_what_it_says() {
    let h = Home::new();
    let (fm, _, first_mate) = h.crew("first-mate", "fm-token");
    let (ux, _, ux_caller) = h.crew("ux-principal", "ux-token");

    // First mate's defaults, not held: a first bind is the owner's act.
    for (capability, mode) in [
        ("voyage.read", "automatic"),
        ("voyage.write", "automatic"),
        ("threads", "automatic"),
        ("assignments.manage", "automatic"),
        ("narrative.write", "automatic"),
        ("voyage.close", "notify"),
        ("crew.bind", "notify"),
        ("crew.roles", "notify"),
        ("authority.delegate", "notify"),
        ("ship.settings", "notify"),
        ("external.merge", "notify"),
        ("app.settings", "approval_required"),
        ("external.release", "approval_required"),
    ] {
        let row = h.row(&fm, capability).unwrap_or_else(|| panic!("{capability}"));
        assert_eq!((row.2.as_str(), row.3), (mode, false), "{capability}");
    }
    assert!(h.row(&fm, "external.paid_runs").is_none(), "paid runs are never a default");
    assert_eq!(h.row(&ux, "crew.roles").unwrap().2, "prohibited");
    assert!(h.row(&ux, "external.paid_runs").is_none());

    // automatic: runs and tells no one.
    ok(h.call(&first_mate, "voyage.record", record("modes", "open"), Some("auto")));
    assert_eq!(h.logged("authority.used"), 0);

    // notify: runs and tells the owner.
    ok(h.call(&first_mate, "voyage.record", record("modes", "done"), Some("notify")));
    assert_eq!(h.logged("authority.used"), 1);

    // approval_required: refused, and the request it raised waits for the owner.
    let details = refused(&h.call(&first_mate, "settings.set", json!({ "key": "retention.report_max_age_days", "value": 30 }), Some("approval")), ErrorCode::Refused, "approval_required");
    let request = details["request"].as_str().unwrap();
    assert!(request.starts_with("rq_"));
    assert!(h.requests(&fm, "pending").contains(&request.to_owned()));

    // prohibited: refused, with no request.
    let pending = h.requests(&ux, "pending").len();
    refused(&h.call(&ux_caller, "crew.register", json!({ "scope": { "ship": SHIP }, "role": "x", "title": "X" }), Some("never")), ErrorCode::Refused, "prohibited");
    assert_eq!(h.requests(&ux, "pending").len(), pending);
}

#[test]
fn a_role_with_no_row_for_a_capability_is_forbidden_with_no_authorization() {
    let h = Home::new();
    let (_, binding, ux) = h.crew("ux-principal", "ux-token");
    let input = json!({
        "binding": binding, "capability": "external.paid_runs", "scope": format!("ship:{SHIP}"),
        "subject": { "provider": "anthropic", "session": "s1" },
    });
    refused(&h.call(&ux, "authority.use", input, Some("paid")), ErrorCode::Forbidden, "no_authorization");
}

#[test]
fn an_unknown_capability_scope_or_mode_is_bad_input() {
    let h = Home::new();
    let (fm, _, _) = h.crew("first-mate", "fm-token");
    for (capability, scope, mode) in [("voyage.erase", "app", "automatic"), ("voyage.read", "galaxy:1", "automatic"), ("voyage.read", "app", "sometimes")] {
        let input = json!({ "role": fm, "capability": capability, "scope": scope, "mode": mode, "reason": "test" });
        let reply = h.call(&h.owner(), "authority.grant", input, Some(&format!("bad-{capability}-{scope}-{mode}")));
        assert_eq!(reply.error.as_ref().map(|e| e.code), Some(ErrorCode::BadInput), "{reply:?}");
    }
}

// ---- Replacement, revocation and delegation ----

#[test]
fn set_mode_replaces_the_row_and_revoke_cascades_to_what_was_delegated_from_it() {
    let h = Home::new();
    let (fm, _, first_mate) = h.crew("first-mate", "fm-token");
    let (ux, _, ux_caller) = h.crew("ux-principal", "ux-token");

    // First mate gives UX crew.roles at no more than its own notify.
    let input = |mode: &str| json!({ "role": ux, "capability": "crew.roles", "scope": format!("ship:{SHIP}"), "mode": mode, "reason": "Let UX register reviewers." });
    let more = h.call(&first_mate, "authority.grant", input("automatic"), Some("more"));
    refused(&more, ErrorCode::Refused, "escalation_requires_owner");
    let release = h.call(&first_mate, "authority.grant", json!({ "role": ux, "capability": "external.release", "scope": format!("ship:{SHIP}"), "mode": "approval_required", "reason": "x" }), Some("release"));
    refused(&release, ErrorCode::Refused, "escalation_requires_owner");
    let selfish = h.call(&first_mate, "authority.grant", json!({ "role": fm, "capability": "crew.roles", "scope": format!("ship:{SHIP}"), "mode": "automatic", "reason": "x" }), Some("self"));
    refused(&selfish, ErrorCode::Refused, "escalation_requires_owner");

    // UX's own crew.roles is Never. A delegated row beside it would lift the block, so only the owner can.
    refused(&h.call(&first_mate, "authority.grant", input("notify"), Some("over-never")), ErrorCode::Refused, "escalation_requires_owner");
    let (never, ..) = h.row(&ux, "crew.roles").unwrap();
    h.owner_call("authority.set_mode", json!({ "authorization": never, "mode": "notify", "reason": "UX may register reviewers." }), "ux-own");

    let child = ok(h.call(&first_mate, "authority.grant", input("notify"), Some("child")));
    let child_id = child["authorization"]["id"].as_str().unwrap().to_owned();
    assert_eq!(child["authorization"]["source"], json!("delegated"));

    // The owner changes First mate's crew.roles by replacement: the old row is revoked and the new one names it.
    let (old, ..) = h.row(&fm, "crew.roles").unwrap();
    let set = h.owner_call("authority.set_mode", json!({ "authorization": old, "mode": "approval_required", "reason": "Ask me first." }), "set");
    let new = set["authorization"]["id"].as_str().unwrap().to_owned();
    assert_eq!(set["replaced"], json!(old));
    assert_eq!(set["authorization"]["replaces"], json!(old));
    assert_eq!(set["authorization"]["scope"], json!(format!("ship:{SHIP}")), "every other field is copied");
    let (live, _, mode, _) = h.row(&fm, "crew.roles").unwrap();
    assert_eq!((live.as_str(), mode.as_str()), (new.as_str(), "approval_required"));
    let gone: Option<i64> = h.db().query_row("SELECT revoked_at FROM authority_authorization WHERE id = ?1", [&old], |r| r.get(0)).unwrap();
    assert!(gone.is_some(), "the replaced row is kept, revoked");
    // The child no longer exceeds its giver only by clamping: it is replaced too, at no more than approval_required.
    let child_mode: (Option<i64>, String) = h
        .db()
        .query_row("SELECT revoked_at, mode FROM authority_authorization WHERE id = ?1", [&child_id], |r| Ok((r.get(0)?, r.get(1)?)))
        .unwrap();
    assert!(child_mode.0.is_some(), "the child was replaced");
    let successor: String = h.db().query_row("SELECT mode FROM authority_authorization WHERE replaces = ?1 AND revoked_at IS NULL", [&child_id], |r| r.get(0)).unwrap();
    assert_eq!(successor, "approval_required");

    // Revoking the giver's row revokes what hangs from it.
    let revoked = h.owner_call("authority.revoke", json!({ "authorization": new, "reason": "No more." }), "revoke");
    assert!(revoked["revoked"].as_array().unwrap().len() >= 2, "{revoked}");
    let live_children: i64 = h
        .db()
        .query_row("SELECT count(*) FROM authority_authorization WHERE source = 'delegated' AND revoked_at IS NULL", [], |r| r.get(0))
        .unwrap();
    assert_eq!(live_children, 0);
    refused(
        &h.call(&first_mate, "crew.register", json!({ "scope": { "ship": SHIP }, "role": "y", "title": "Y" }), Some("after")),
        ErrorCode::Forbidden,
        "no_authorization",
    );
    let _ = ux_caller;
}

fn hosted(h: &Home, name: &str, token: &str) -> Value {
    let claim = h.owner_call("crew.claim_hosted", json!({
        "scope":{"ship":SHIP}, "role":name, "provider":"Anthropic", "harness":"Claude Code",
        "label": name, "token_sha256":sha256_hex(token.as_bytes()),
    }), &format!("hosted-{token}"));
    json!({"claim":claim["claim"],"code":claim["code"]})
}

/// A session's claim on `name` in `ship`, as `crew.bind` takes it.
fn claim(h: &Home, ship: &str, name: &str, token: &str) -> Value {
    let session = Caller::socket(marlotte_engine::api::CallerKind::Agent, "session", Some(501));
    let claim = ok(h.call(
        &session,
        "crew.claim",
        json!({
            "scope": { "ship": ship }, "role": name, "provider": "Anthropic", "harness": "Claude Code",
            "label": name, "token_sha256": sha256_hex(token.as_bytes()),
        }),
        Some(&format!("claim-{ship}-{name}-{token}")),
    ));
    json!({ "claim": claim["claim"], "code": claim["code"] })
}

#[test]
fn only_the_owner_binds_first_mate_in_any_scope() {
    let h = Home::new();
    let (_, _, first_mate) = h.crew("first-mate", "fm-token");
    // A new holder of this Ship's First mate role.
    let here = claim(&h, SHIP, "first-mate", "fm-next");
    refused(&h.call(&first_mate, "crew.bind", here, Some("bind-here")), ErrorCode::Refused, "escalation_requires_owner");
    // First mate in another Ship.
    h.owner_call("crew.register", json!({ "scope": { "ship": "elsewhere" }, "role": "first-mate", "title": "First mate" }), "reg-elsewhere");
    let there = claim(&h, "elsewhere", "first-mate", "fm-there");
    refused(&h.call(&first_mate, "crew.bind", there.clone(), Some("bind-there")), ErrorCode::Refused, "escalation_requires_owner");
    // The owner can.
    h.owner_call("crew.bind", there, "owner-there");
}

#[test]
fn a_handoff_rebinds_first_mate_and_keeps_its_narrative_row() {
    let h = Home::new();
    let (fm, _, old) = h.crew("first-mate", "fm-token");
    let (before, scope, mode, held) = h.row(&fm, "narrative.write").unwrap();
    assert_eq!((scope.as_str(), mode.as_str(), held), (format!("ship:{SHIP}").as_str(), "automatic", false));
    let (ux, ..) = h.crew("ux-principal", "ux-token");
    assert!(h.row(&ux, "narrative.write").is_none(), "no other role holds it by default");

    h.owner_call("crew.bind", claim(&h, SHIP, "first-mate", "fm-next"), "handoff");
    let (after, ..) = h.row(&fm, "narrative.write").unwrap();
    assert_eq!(after, before, "the row is the role's, not the binding's");
    refused(&h.call(&old, "voyage.record", record("handoff", "open"), Some("old")), ErrorCode::Forbidden, "binding_ended");
    let new = Caller::presenting(Credential::Binding { token_sha256: sha256_hex(b"fm-next") }, Some(501));
    ok(h.call(&new, "voyage.record", record("handoff", "open"), Some("new")));
}

#[test]
fn a_role_never_lifts_its_own_never() {
    let h = Home::new();
    let (fm, _, first_mate) = h.crew("first-mate", "fm-token");
    // Lowering to Never is the role's own call.
    let (app, ..) = h.row(&fm, "app.settings").unwrap();
    let never = ok(h.call(&first_mate, "authority.set_mode", json!({ "authorization": app, "mode": "prohibited", "reason": "Not mine." }), Some("lower")));
    let never = never["authorization"]["id"].as_str().unwrap().to_owned();
    // Revoking it, or narrowing it, would lift the block: the owner's call.
    refused(&h.call(&first_mate, "authority.revoke", json!({ "authorization": never, "reason": "x" }), Some("lift")), ErrorCode::Refused, "escalation_requires_owner");
    let (ship, ..) = h.row(&fm, "ship.settings").unwrap();
    let ship_never = ok(h.call(&first_mate, "authority.set_mode", json!({ "authorization": ship, "mode": "prohibited", "reason": "x" }), Some("lower-ship")));
    let ship_never = ship_never["authorization"]["id"].as_str().unwrap().to_owned();
    refused(
        &h.call(&first_mate, "authority.set_mode", json!({ "authorization": ship_never, "mode": "prohibited", "scope": "voyage:one", "reason": "x" }), Some("narrow")),
        ErrorCode::Refused,
        "escalation_requires_owner",
    );
    assert_eq!(h.row(&fm, "app.settings").unwrap().0, never, "the Never stands");
    // Revoking a row that isn't a Never is still the role's own call.
    let (close, ..) = h.row(&fm, "voyage.close").unwrap();
    ok(h.call(&first_mate, "authority.revoke", json!({ "authorization": close, "reason": "Not closing." }), Some("drop")));
    assert!(h.row(&fm, "voyage.close").is_none());
    // The owner can lift it.
    h.owner_call("authority.revoke", json!({ "authorization": never, "reason": "Lifted." }), "owner-lift");
}

#[test]
fn a_role_only_lowers_its_own_rules_and_only_the_owner_decides_releases_and_records_usage() {
    let h = Home::new();
    let (fm, _, first_mate) = h.crew("first-mate", "fm-token");
    let (ux, _, _) = h.crew("ux-principal", "ux-token");
    let (app, ..) = h.row(&fm, "app.settings").unwrap();
    let (theirs, ..) = h.row(&ux, "voyage.write").unwrap();
    refused(
        &h.call(&first_mate, "authority.set_mode", json!({ "authorization": app, "mode": "automatic", "reason": "x" }), Some("raise")),
        ErrorCode::Refused,
        "escalation_requires_owner",
    );
    refused(
        &h.call(&first_mate, "authority.set_mode", json!({ "authorization": app, "mode": "approval_required", "release_hold": true, "reason": "x" }), Some("hold")),
        ErrorCode::Refused,
        "escalation_requires_owner",
    );
    for (op, input) in [
        ("authority.set_mode", json!({ "authorization": theirs, "mode": "prohibited", "reason": "x" })),
        ("authority.revoke", json!({ "authorization": theirs, "reason": "x" })),
    ] {
        refused(&h.call(&first_mate, op, input, Some(op)), ErrorCode::Refused, "escalation_requires_owner");
    }
    for (op, input) in [
        ("authority.decide", json!({ "request": "rq_x", "answer": "allowed" })),
        ("authority.release_hold", json!({ "role": fm, "reason": "x" })),
        ("authority.usage", json!({ "authorization": app, "session": "s", "amount": 1, "unit": "u", "source": "x" })),
    ] {
        refused(&h.call(&first_mate, op, input, Some(op)), ErrorCode::Forbidden, "owner_only");
    }
    // Lowering its own rule is the role's to do.
    let lowered = ok(h.call(&first_mate, "authority.set_mode", json!({ "authorization": app, "mode": "prohibited", "reason": "Not mine." }), Some("lower")));
    assert_eq!(lowered["authorization"]["mode"], json!("prohibited"));
}

// ---- The owner's answers ----

#[test]
fn an_allowed_request_with_no_subject_grants_a_standing_row_and_a_declined_one_grants_nothing() {
    let h = Home::new();
    let (fm, _, first_mate) = h.crew("first-mate", "fm-token");
    let details = refused(&h.call(&first_mate, "settings.set", json!({ "key": "retention.report_max_age_days", "value": 30 }), Some("ask1")), ErrorCode::Refused, "approval_required");
    let first = details["request"].as_str().unwrap().to_owned();
    let decided = h.owner_call("authority.decide", json!({ "request": first, "answer": "declined" }), "no");
    assert_eq!(decided["state"], json!("declined"));
    assert_eq!(h.row(&fm, "app.settings").unwrap().2, "approval_required", "a decline changes nothing");
    // A decided request isn't decided again.
    refused(&h.call(&h.owner(), "authority.decide", json!({ "request": first, "answer": "allowed" }), Some("again")), ErrorCode::Refused, "request_closed");

    let asked = ok(h.call(
        &first_mate,
        "authority.request",
        json!({ "kind": "mode", "capability": "app.settings", "scope": "app", "mode": "notify", "authorization": h.row(&fm, "app.settings").unwrap().0, "reason": "Let me set the theme." }),
        Some("ask2"),
    ));
    let decided = h.owner_call("authority.decide", json!({ "request": asked["request"], "answer": "allowed" }), "yes");
    assert_eq!(decided["state"], json!("allowed"));
    assert_eq!(h.row(&fm, "app.settings").unwrap().2, "notify");
    ok(h.call(&first_mate, "settings.set", json!({ "key": "retention.report_max_age_days", "value": 30 }), Some("set")));
}

#[test]
fn a_request_names_only_a_row_with_its_own_capability_and_scope() {
    let h = Home::new();
    let (fm, _, first_mate) = h.crew("first-mate", "fm-token");
    let (settings, settings_scope, settings_mode, _) = h.row(&fm, "app.settings").unwrap();
    let (_, voyage_scope, _, _) = h.row(&fm, "voyage.read").unwrap();
    assert_ne!(settings_scope, voyage_scope);
    // The card would read as one capability or scope while allowing it replaced another row.
    for (i, (kind, capability, scope)) in [
        ("mode", "voyage.read", voyage_scope.as_str()),
        ("grant", "voyage.read", voyage_scope.as_str()),
        ("mode", "app.settings", voyage_scope.as_str()),
        ("grant", "app.settings", voyage_scope.as_str()),
    ]
    .into_iter()
    .enumerate()
    {
        let input = json!({ "kind": kind, "capability": capability, "scope": scope, "mode": "notify", "authorization": settings, "reason": "x" });
        let reply = h.call(&first_mate, "authority.request", input.clone(), Some(&format!("mismatch{i}")));
        assert_eq!(reply.error.as_ref().map(|e| e.code), Some(ErrorCode::BadInput), "{input}: {reply:?}");
    }
    assert!(h.requests(&fm, "pending").is_empty());
    assert_eq!(h.row(&fm, "app.settings").unwrap(), (settings.clone(), settings_scope.clone(), settings_mode, false));
    // Naming the row with its own capability and scope still asks.
    ok(h.call(
        &first_mate,
        "authority.request",
        json!({ "kind": "mode", "capability": "app.settings", "scope": settings_scope, "mode": "notify", "authorization": settings, "reason": "x" }),
        Some("match"),
    ));
}

#[test]
fn the_card_cannot_relabel_a_capability_even_when_scope_matches() {
    let h = Home::new();
    let (fm, _, caller) = h.crew("first-mate", "fm-token");
    let read = h.row(&fm, "voyage.read").unwrap();
    let write = h.row(&fm, "voyage.write").unwrap();
    assert_eq!(read.1, write.1);
    for kind in ["mode", "grant"] {
        let input = json!({ "kind": kind, "capability": "voyage.read", "scope": read.1,
            "authorization": write.0, "mode": "notify", "reason": "Change read notices." });
        let reply = h.call(&caller, "authority.request", input, Some(kind));
        assert_eq!(reply.error.as_ref().map(|e| e.code), Some(ErrorCode::BadInput));
    }
    assert!(h.requests(&fm, "pending").is_empty());
    assert_eq!(h.row(&fm, "voyage.write").unwrap(), write);
    let asked = ok(h.call(
        &caller,
        "authority.request",
        json!({ "kind": "mode", "capability": "voyage.read", "scope": read.1,
            "authorization": read.0, "mode": "notify", "reason": "Change read notices." }),
        Some("read"),
    ));
    let answer = h.owner_call("authority.decide", json!({ "request": asked["request"], "answer": "allowed" }), "approve");
    let after = h.row(&fm, "voyage.read").unwrap();
    assert_eq!(answer["authorization"], after.0);
    assert_eq!(after.1, read.1);
    assert_eq!(after.2, "notify");
    assert_eq!(h.row(&fm, "voyage.write").unwrap(), write);
}

#[test]
fn a_one_time_merge_approval_cannot_be_replaced_by_a_standing_request() {
    let h = Home::new();
    let (fm, binding, caller) = h.crew("first-mate", "fm-token");
    let standing = h.row(&fm, "external.merge").unwrap();
    let operation = merge(&binding, "h1", passing("h1", "p1", "consequential", json!([])));
    let asked = refused(&h.call(&caller, "authority.use", operation.clone(), Some("ask")), ErrorCode::Refused, "approval_required");
    let answer = h.owner_call("authority.decide", json!({ "request": asked["request"], "answer": "allowed", "once": true, "head": "h1" }), "once");
    for kind in ["grant", "mode"] {
        let input = json!({ "kind": kind, "capability": "external.merge", "scope": standing.1,
            "authorization": answer["authorization"], "mode": "notify", "reason": "Change notices." });
        let reply = h.call(&caller, "authority.request", input, Some(kind));
        assert_eq!(reply.error.as_ref().map(|e| e.code), Some(ErrorCode::BadInput));
    }
    assert!(h.requests(&fm, "pending").is_empty());
    assert_eq!(h.row(&fm, "external.merge").unwrap(), standing);
    let used = ok(h.call(&caller, "authority.use", operation, Some("use")));
    assert_eq!(used["authorization"], answer["authorization"]);
}

#[test]
fn both_binding_routes_expire_together_at_the_deadline_without_displacing_the_holder() {
    for direct in [true, false] {
        let h = Home::new();
        let (role, holder, _) = h.crew("first-mate", "original");
        let bind = claim(&h, SHIP, "first-mate", "replacement");
        let request = h.requests(&role, "pending").pop().unwrap();
        h.clock.advance(time::Duration::days(1));
        let decide = json!({ "request": request, "answer": "allowed" });
        let (op, body) = if direct { ("crew.bind", bind.clone()) } else { ("authority.decide", decide.clone()) };
        refused(&h.call(&h.owner(), op, body, Some("late")), ErrorCode::Refused, "request_closed");
        assert_eq!(h.requests(&role, "expired"), vec![request]);
        refused(&h.call(&h.owner(), "crew.bind", bind, Some("again")), ErrorCode::Refused, "stale_epoch");
        refused(&h.call(&h.owner(), "authority.decide", decide, Some("again-card")), ErrorCode::Refused, "request_closed");
        let live: String = h.db().query_row("SELECT id FROM crew_binding WHERE role = ?1 AND ended_at IS NULL", [&role], |r| r.get(0)).unwrap();
        assert_eq!(live, holder);
    }
}

#[test]
fn an_expired_delegated_bind_never_records_a_successful_use() {
    let h = Home::new();
    let (_, _, fm) = h.crew("first-mate", "fm");
    let (role, _, _) = h.crew("engineer", "old");
    let bind = claim(&h, SHIP, "engineer", "next");
    let before = h.logged("authority.used");
    h.clock.advance(time::Duration::days(2));
    refused(&h.call(&fm, "crew.bind", bind.clone(), Some("late")), ErrorCode::Refused, "request_closed");
    assert_eq!(h.logged("authority.used"), before);
    refused(&h.call(&h.owner(), "crew.bind", bind, Some("owner-late")), ErrorCode::Refused, "request_closed");
    assert_eq!(h.requests(&role, "expired").len(), 1);
}

#[test]
fn a_closed_request_cannot_be_bound_even_if_a_legacy_claim_is_still_pending() {
    let h = Home::new();
    let (role, _, _) = h.crew("first-mate", "original");
    let bind = claim(&h, SHIP, "first-mate", "replacement");
    let request = h.requests(&role, "pending").pop().unwrap();
    h.db().execute("UPDATE authority_request SET state = 'expired', decided_by = 'engine', decided_at = not_after WHERE id = ?1", [request]).unwrap();
    refused(&h.call(&h.owner(), "crew.bind", bind, Some("retry")), ErrorCode::Refused, "request_closed");
}

// ---- External merges and Land ----

#[test]
fn a_consequential_merge_asks_and_the_owners_one_time_yes_covers_that_diff_once() {
    let h = Home::new();
    let (fm, binding, first_mate) = h.crew("first-mate", "fm-token");

    // Routine with passing facts: First mate merges under notify.
    let used = ok(h.call(&first_mate, "authority.use", merge(&binding, "h0", passing("h0", "p0", "routine", json!([]))), Some("m0")));
    assert_eq!(used["rule"]["mode"], json!("notify"));
    // Missing facts ask the owner.
    let missing = refused(&h.call(&first_mate, "authority.use", merge(&binding, "h0", json!({ "patch_id": "p0" })), Some("m-missing")), ErrorCode::Refused, "approval_required");
    assert!(missing["because"].as_array().unwrap().iter().any(|b| b == "ci is missing"), "{missing}");
    // A path on the consequential list asks too.
    let mut touching = passing("h0", "p0", "routine", json!([]));
    touching["paths"] = json!([{ "path": "crates/marlotte-engine/src/store/upgrade.rs" }]);
    let listed = refused(&h.call(&first_mate, "authority.use", merge(&binding, "h0", touching), Some("m-path")), ErrorCode::Refused, "approval_required");
    assert!(listed["because"].as_array().unwrap().iter().any(|b| b.as_str().unwrap().starts_with("touches ")), "{listed}");

    // Labelled consequential with passing checks: a request, then the owner's yes for head h1.
    let facts = passing("h1", "p1", "routine", json!(["consequential"]));
    let asked = refused(&h.call(&first_mate, "authority.use", merge(&binding, "h1", facts.clone()), Some("m1")), ErrorCode::Refused, "approval_required");
    let request = asked["request"].as_str().unwrap().to_owned();
    // The head moved since the card was drawn: nothing is granted and the request closes.
    refused(&h.call(&h.owner(), "authority.decide", json!({ "request": request, "answer": "allowed", "once": true, "head": "h9" }), Some("stale")), ErrorCode::Refused, "request_changed");
    assert!(!h.requests(&fm, "pending").contains(&request));

    let asked = refused(&h.call(&first_mate, "authority.use", merge(&binding, "h1", facts.clone()), Some("m2")), ErrorCode::Refused, "approval_required");
    let request = asked["request"].as_str().unwrap().to_owned();
    // A subject's yes is once.
    let reply = h.call(&h.owner(), "authority.decide", json!({ "request": request, "answer": "allowed", "head": "h1" }), Some("not-once"));
    assert_eq!(reply.error.as_ref().map(|e| e.code), Some(ErrorCode::BadInput));
    let decided = h.owner_call("authority.decide", json!({ "request": request, "answer": "allowed", "once": true, "head": "h1" }), "land");
    let one_time = decided["authorization"].as_str().unwrap().to_owned();

    // Another diff for the same pull request isn't covered.
    let mut other = facts.clone();
    other["patch_id"] = json!("p2");
    refused(&h.call(&first_mate, "authority.use", merge(&binding, "h1", other), Some("m-diff")), ErrorCode::Refused, "request_changed");
    // Another head isn't either.
    refused(&h.call(&first_mate, "authority.use", merge(&binding, "h2", passing("h2", "p1", "routine", json!(["consequential"]))), Some("m-head")), ErrorCode::Refused, "request_changed");
    // Failing checks leave only Return.
    let mut failing = facts.clone();
    failing["ci"]["state"] = json!("failed");
    let details = refused(&h.call(&first_mate, "authority.use", merge(&binding, "h1", failing), Some("m-fail")), ErrorCode::Refused, "facts_failing");
    assert_eq!(details["authorization"], json!(one_time));
    assert!(details["because"].as_array().is_some_and(|b| !b.is_empty()), "{details}");
    assert!(details.get("request").is_none(), "failing facts raise no request: {details}");

    let used = ok(h.call(&first_mate, "authority.use", merge(&binding, "h1", facts.clone()), Some("m3")));
    assert_eq!(used["authorization"], json!(one_time));
    let consumed: i64 = h.db().query_row("SELECT count(*) FROM authority_consumed WHERE authorization = ?1", [&one_time], |r| r.get(0)).unwrap();
    assert_eq!(consumed, 1);
    refused(&h.call(&first_mate, "authority.use", merge(&binding, "h1", facts), Some("m4")), ErrorCode::Refused, "authorization_used");
}

#[test]
fn land_writes_the_decision_and_then_an_acceptance_naming_the_request_and_its_receipt() {
    let h = Home::new();
    let (_, binding, first_mate) = h.crew("first-mate", "fm-token");
    let slug = "land";
    ok(h.call(&first_mate, "voyage.record", record(slug, "open"), Some("v")));
    let assignment = ok(h.call(
        &first_mate,
        "voyage.record",
        json!({
            "voyage": slug, "kind": "assignment", "level": "recorded",
            "body": { "step": "P1", "holder": { "role": "engine", "alias": "p1", "provider": "Claude", "harness": "Claude Code" }, "branch": "engine/x", "baseline": "abc" },
        }),
        Some("a"),
    ))["id"]
        .as_str()
        .unwrap()
        .to_owned();
    ok(h.call(&first_mate, "voyage.record", json!({ "voyage": slug, "kind": "handback", "level": "recorded", "body": { "assignment": assignment, "outcome": "done" } }), Some("hb")));

    let facts = passing("h1", "p1", "consequential", json!([]));
    let asked = refused(&h.call(&first_mate, "authority.use", merge(&binding, "h1", facts), Some("m1")), ErrorCode::Refused, "approval_required");
    let request = asked["request"].as_str().unwrap().to_owned();

    let decide = h.call(&h.owner(), "authority.decide", json!({ "request": request, "answer": "allowed", "once": true, "head": "h1" }), Some("land-decide"));
    let receipt = decide.receipt.id.clone();
    ok(decide);
    let acceptance = json!({
        "voyage": slug, "kind": "acceptance", "level": "recorded",
        "body": { "assignment": assignment, "accepted_by": "person:owner", "judgment": "Land at h1" },
        "refs": [{ "kind": "request", "id": request }, { "kind": "receipt", "id": receipt }],
    });
    let accepted = ok(h.call(&h.owner(), "voyage.record", acceptance.clone(), Some("land-accept")));
    let page = h.owner_call("voyage.entries", json!({ "voyage": slug }), "read");
    let entry = page["entries"].as_array().unwrap().iter().find(|e| e["id"] == accepted["id"]).cloned().unwrap();
    assert_eq!(entry["kind"], json!("acceptance"));
    assert_eq!(entry["refs"][0], json!({ "kind": "request", "id": request }), "{entry}");
    assert_eq!(entry["refs"][1], json!({ "kind": "receipt", "id": receipt }), "{entry}");
    // The decision came first: the request is closed as allowed before the acceptance names it.
    assert!(h.requests(&h.row_role(&binding), "allowed").contains(&request));
    // The idempotency key makes a retried Land one acceptance.
    let again = ok(h.call(&h.owner(), "voyage.record", acceptance, Some("land-accept")));
    assert_eq!(again["id"], accepted["id"]);
}

// ---- Paid runs ----

#[test]
fn a_paid_run_starts_within_its_budget_and_unknown_or_spent_usage_holds_it() {
    let h = Home::new();
    let (fm, binding, first_mate) = h.crew("first-mate", "fm-token");
    let conditions = json!({ "provider": "anthropic", "budget": { "unit": "usd_cents", "limit": 100, "period": "month" } });
    // A budget is required.
    let reply = h.call(&h.owner(), "authority.grant", json!({ "role": fm, "capability": "external.paid_runs", "scope": format!("ship:{SHIP}"), "mode": "notify", "reason": "x" }), Some("nobudget"));
    assert_eq!(reply.error.as_ref().map(|e| e.code), Some(ErrorCode::BadInput));
    let granted = h.owner_call(
        "authority.grant",
        json!({ "role": fm, "capability": "external.paid_runs", "scope": format!("ship:{SHIP}"), "mode": "notify", "conditions": conditions, "reason": "A month of runs." }),
        "grant",
    );
    let id = granted["authorization"]["id"].as_str().unwrap().to_owned();
    let start = |provider: &str, session: &str| {
        json!({
            "binding": binding, "capability": "external.paid_runs", "scope": format!("ship:{SHIP}"),
            "subject": { "provider": provider, "session": session },
        })
    };
    refused(&h.call(&first_mate, "authority.use", start("openai", "s0"), Some("other")), ErrorCode::Forbidden, "no_authorization");
    ok(h.call(&first_mate, "authority.use", start("anthropic", "s1"), Some("s1")));

    // Unknown usage is never zero: the session is held and the owner asked.
    let unknown = h.owner_call("authority.usage", json!({ "authorization": id, "session": "s1", "unit": "usd_cents", "source": "poll" }), "u0");
    assert_eq!((unknown["hold"].clone(), unknown["total"].clone()), (json!(true), json!(0)));
    assert!(unknown["request"].as_str().unwrap().starts_with("rq_"));
    let mismatch = h.owner_call("authority.usage", json!({ "authorization": id, "session": "s1", "amount": 5, "unit": "tokens", "source": "poll" }), "u1");
    assert_eq!(mismatch["hold"], json!(true));

    let under = h.owner_call("authority.usage", json!({ "authorization": id, "session": "s1", "amount": 60, "unit": "usd_cents", "source": "poll" }), "u2");
    assert_eq!((under["hold"].clone(), under["total"].clone()), (json!(false), json!(60)));
    let spent = h.owner_call("authority.usage", json!({ "authorization": id, "session": "s1", "amount": 40, "unit": "usd_cents", "source": "poll" }), "u3");
    assert_eq!((spent["hold"].clone(), spent["total"].clone()), (json!(true), json!(100)));
    let details = refused(&h.call(&first_mate, "authority.use", start("anthropic", "s2"), Some("s2")), ErrorCode::Refused, "budget_exceeded");
    assert_eq!((details["total"].clone(), details["limit"].clone()), (json!(100), json!(100)));
}

// ---- Outcomes, receipts and history ----

#[test]
fn an_unknown_outcome_is_reconciled_by_naming_it_and_nothing_else_is() {
    let h = Home::new();
    let (_, binding, first_mate) = h.crew("first-mate", "fm-token");
    let used = ok(h.call(&first_mate, "authority.use", merge(&binding, "h0", passing("h0", "p0", "routine", json!([]))), Some("m0")));
    let r#use = used["use"].as_str().unwrap();
    let first = ok(h.call(&first_mate, "authority.outcome", json!({ "use": r#use, "outcome": "unknown" }), Some("o1")));
    let seq = first["seq"].as_u64().unwrap();
    // A second outcome must reconcile the unknown one.
    let reply = h.call(&first_mate, "authority.outcome", json!({ "use": r#use, "outcome": "succeeded" }), Some("o2"));
    assert_eq!(reply.error.as_ref().map(|e| e.code), Some(ErrorCode::BadInput));
    let second = ok(h.call(&first_mate, "authority.outcome", json!({ "use": r#use, "outcome": "succeeded", "reconciles": seq, "refs": [{ "kind": "commit", "id": "abc" }] }), Some("o3")));
    // A known outcome isn't reconciled.
    let reply = h.call(&first_mate, "authority.outcome", json!({ "use": r#use, "outcome": "failed", "reconciles": second["seq"] }), Some("o4"));
    assert_eq!(reply.error.as_ref().map(|e| e.code), Some(ErrorCode::BadInput));
    // Both outcomes are kept.
    let kept: i64 = h.db().query_row("SELECT count(*) FROM authority_outcome WHERE use_id = ?1", [r#use], |r| r.get(0)).unwrap();
    assert_eq!(kept, 2);
}

#[test]
fn a_receipt_names_the_authorization_and_rule_a_call_ran_under_and_the_owners_channel() {
    let h = Home::new();
    let (fm, _, first_mate) = h.crew("first-mate", "fm-token");
    let reply = h.call(&first_mate, "voyage.record", record("receipts", "open"), Some("r1"));
    let receipt = reply.receipt.id.clone();
    ok(reply);
    let (id, ..) = h.row(&fm, "voyage.write").unwrap();
    let (authorization, rule, channel): (Option<String>, Option<String>, Option<String>) = h
        .db()
        .query_row("SELECT authorization, rule, owner_channel FROM receipts WHERE id = ?1", [&receipt], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))
        .unwrap();
    assert_eq!(authorization.as_deref(), Some(id.as_str()));
    let rule: Value = serde_json::from_str(&rule.unwrap()).unwrap();
    assert_eq!((rule["mode"].clone(), rule["source"].clone()), (json!("automatic"), json!("default")));
    assert_eq!(channel, None);

    // A refusal by rule is attributed too.
    let reply = h.call(&first_mate, "settings.set", json!({ "key": "retention.report_max_age_days", "value": 30 }), Some("r2"));
    let refusal = reply.receipt.id.clone();
    let (app, ..) = h.row(&fm, "app.settings").unwrap();
    let authorization: Option<String> = h.db().query_row("SELECT authorization FROM receipts WHERE id = ?1", [&refusal], |r| r.get(0)).unwrap();
    assert_eq!(authorization.as_deref(), Some(app.as_str()));

    // The owner's calls name the channel they came by.
    let reply = h.call(&h.owner(), "crew.roles", json!({}), None);
    let channel: Option<String> = h.db().query_row("SELECT owner_channel FROM receipts WHERE id = ?1", [&reply.receipt.id], |r| r.get(0)).unwrap();
    assert_eq!(channel.as_deref(), Some("file"));
}

#[test]
fn history_reads_in_pages_of_a_hundred_and_a_role_reads_only_its_own() {
    let h = Home::new();
    let (fm, _, first_mate) = h.crew("first-mate", "fm-token");
    let (ux, _, _) = h.crew("ux-principal", "ux-token");
    for i in 0..110 {
        ok(h.call(&first_mate, "voyage.record", record(&format!("h{i}"), "done"), Some(&format!("k{i}"))));
    }
    let first = h.owner_call("authority.history", json!({ "role": fm, "capability": "voyage.close" }), "h1");
    assert_eq!(first["entries"].as_array().unwrap().len(), 100);
    let second = h.owner_call("authority.history", json!({ "role": fm, "capability": "voyage.close", "cursor": first["cursor"] }), "h2");
    assert_eq!(second["entries"].as_array().unwrap().len(), 10);
    let mine = ok(h.call(&first_mate, "authority.history", json!({ "capability": "voyage.close" }), None));
    assert_eq!(mine["entries"].as_array().unwrap().len(), 100);
    refused(&h.call(&first_mate, "authority.history", json!({ "role": ux }), None), ErrorCode::Forbidden, "no_authorization");
}

// ---- A binding's end ----

#[test]
fn a_binding_that_ended_revokes_its_one_time_allowances() {
    let h = Home::new();
    let (fm, binding, first_mate) = h.crew("first-mate", "fm-token");
    let facts = passing("h1", "p1", "consequential", json!([]));
    let asked = refused(&h.call(&first_mate, "authority.use", merge(&binding, "h1", facts), Some("m1")), ErrorCode::Refused, "approval_required");
    let decided = h.owner_call("authority.decide", json!({ "request": asked["request"], "answer": "allowed", "once": true, "head": "h1" }), "yes");
    let one_time = decided["authorization"].as_str().unwrap().to_owned();
    h.owner_call("crew.release", json!({ "binding": binding, "reason": "Done." }), "end");
    let (revoked_at, revoked_by): (Option<i64>, Option<String>) = h
        .db()
        .query_row("SELECT revoked_at, revoked_by FROM authority_authorization WHERE id = ?1", [&one_time], |r| Ok((r.get(0)?, r.get(1)?)))
        .unwrap();
    assert!(revoked_at.is_some());
    assert!(revoked_by.unwrap_or_default().contains("binding_ended"));
    let _ = fm;
}

// ---- Retention, reuse of an open card, and the giver's current delegate ----

#[test]
fn the_receipt_sweep_keeps_authoritys_receipts_and_those_it_names() {
    let h = Home::new();
    let (fm, _, first_mate) = h.crew("first-mate", "fm-token");
    let plain = h.call(&h.owner(), "voyage.record", record("plain", "open"), Some("plain")).receipt.id.clone();
    let gated = h.call(&first_mate, "voyage.record", record("gated", "open"), Some("gated")).receipt.id.clone();
    let (app, ..) = h.row(&fm, "app.settings").unwrap();
    let lowered = h.call(&first_mate, "authority.set_mode", json!({ "authorization": app, "mode": "prohibited", "reason": "x" }), Some("lower"));
    let authority = lowered.receipt.id.clone();
    let named: String = h.db().query_row("SELECT receipt FROM authority_log WHERE receipt IS NOT NULL ORDER BY rowid LIMIT 1", [], |r| r.get(0)).unwrap();
    h.db().execute("UPDATE receipts SET at = at - 100 * 86400", []).unwrap();

    let swept = h.engine.sweep().unwrap();
    assert!(swept.receipts_removed >= 1);
    let kept = |id: &str| h.db().query_row("SELECT count(*) FROM receipts WHERE id = ?1", [id], |r| r.get::<_, i64>(0)).unwrap() == 1;
    assert!(!kept(&plain), "an ordinary receipt still goes at 90 days");
    for id in [&gated, &authority, &named] {
        assert!(kept(id), "{id} is kept");
    }
}

#[test]
fn asking_again_while_the_card_is_open_reuses_it() {
    let h = Home::new();
    let (fm, _, first_mate) = h.crew("first-mate", "fm-token");
    let mut asked = Vec::new();
    for value in [30, 31, 32, 30] {
        let reply = h.call(&first_mate, "settings.set", json!({ "key": "retention.report_max_age_days", "value": value }), Some(&format!("ask-{value}-{}", asked.len())));
        asked.push(refused(&reply, ErrorCode::Refused, "approval_required")["request"].as_str().unwrap().to_owned());
    }
    assert!(asked.iter().all(|r| *r == asked[0]), "{asked:?}");
    assert_eq!(h.requests(&fm, "pending").len(), 1);
}

#[test]
fn a_giver_raises_what_it_gave_only_while_its_delegate_allows() {
    let h = Home::new();
    let (fm, _, first_mate) = h.crew("first-mate", "fm-token");
    let (ux, _, ux_caller) = h.crew("ux-principal", "ux-token");
    let (rev, ..) = h.crew("reviewer", "rev-token");
    let at_ship = format!("ship:{SHIP}");
    let grant = |to: &str, capability: &str, mode: &str| json!({ "role": to, "capability": capability, "scope": at_ship, "mode": mode, "reason": "x" });

    // Delegation limits.
    refused(&h.call(&first_mate, "authority.grant", grant(&fm, "narrative.write", "automatic"), Some("self")), ErrorCode::Refused, "escalation_requires_owner");
    refused(&h.call(&first_mate, "authority.grant", grant(&ux, "external.merge", "notify"), Some("ext")), ErrorCode::Refused, "escalation_requires_owner");
    let late = json!({ "role": ux, "capability": "narrative.write", "scope": "voyage:v", "mode": "automatic", "not_after": "2099-01-01T00:00:00Z", "reason": "x" });
    h.owner_call("authority.grant", json!({ "role": fm, "capability": "narrative.write", "scope": "voyage:v", "mode": "automatic", "not_after": "2098-01-01T00:00:00Z", "reason": "x" }), "fm-v");
    refused(&h.call(&first_mate, "authority.grant", late, Some("late")), ErrorCode::Refused, "escalation_requires_owner");

    let child = ok(h.call(&first_mate, "authority.grant", grant(&ux, "narrative.write", "approval_required"), Some("child")));
    let child = child["authorization"]["id"].as_str().unwrap().to_owned();
    // Not delegated again without the owner.
    let (ux_delegate, ..) = h.row(&ux, "authority.delegate").unwrap();
    h.owner_call("authority.set_mode", json!({ "authorization": ux_delegate, "mode": "notify", "reason": "x" }), "ux-delegate");
    refused(&h.call(&ux_caller, "authority.grant", grant(&rev, "narrative.write", "approval_required"), Some("again")), ErrorCode::Refused, "escalation_requires_owner");

    // Raising it is checked, and told, like a grant.
    let used = h.logged("authority.used");
    let raised = ok(h.call(&first_mate, "authority.set_mode", json!({ "authorization": child, "mode": "notify", "reason": "x" }), Some("raise")));
    assert_eq!(h.logged("authority.used"), used + 1, "a notify-mode delegate tells the owner");
    let child = raised["authorization"]["id"].as_str().unwrap().to_owned();
    let (delegate, ..) = h.row(&fm, "authority.delegate").unwrap();
    h.owner_call("authority.set_mode", json!({ "authorization": delegate, "mode": "prohibited", "reason": "Stop delegating." }), "stop");
    refused(&h.call(&first_mate, "authority.set_mode", json!({ "authorization": child, "mode": "automatic", "reason": "x" }), Some("raise-2")), ErrorCode::Refused, "escalation_requires_owner");
    // Lowering stays the giver's.
    ok(h.call(&first_mate, "authority.set_mode", json!({ "authorization": child, "mode": "prohibited", "reason": "x" }), Some("lower")));
}

#[test]
fn a_giver_never_sets_a_child_above_its_own_rule_or_binds_a_stronger_role() {
    let h = Home::new();
    let (_, _, first_mate) = h.crew("first-mate", "fm-token");
    let (ux, _, _) = h.crew("ux-principal", "ux-token");
    let child = ok(h.call(&first_mate, "authority.grant", json!({ "role": ux, "capability": "narrative.write", "scope": format!("ship:{SHIP}"), "mode": "notify", "reason": "x" }), Some("child")));
    let child = child["authorization"]["id"].as_str().unwrap().to_owned();
    // First mate's narrative.write is automatic. Lower it, then the child can't go above it.
    let fm_row = h.db().query_row("SELECT id FROM authority_authorization WHERE capability = 'narrative.write' AND source <> 'delegated' AND revoked_at IS NULL AND role <> ?1", [&ux], |r| r.get::<_, String>(0)).unwrap();
    ok(h.call(&first_mate, "authority.set_mode", json!({ "authorization": fm_row, "mode": "approval_required", "reason": "x" }), Some("lower")));
    let child: String = h.db().query_row("SELECT id FROM authority_authorization WHERE replaces = ?1 AND revoked_at IS NULL", [&child], |r| r.get(0)).unwrap_or(child);
    refused(&h.call(&first_mate, "authority.set_mode", json!({ "authorization": child, "mode": "notify", "reason": "x" }), Some("above")), ErrorCode::Refused, "escalation_requires_owner");

    // A role First mate can't match: the owner gives it app.settings at automatic, so First mate can't bind it.
    let (strong, ..) = {
        let role = h.owner_call("crew.register", json!({ "scope": { "ship": SHIP }, "role": "strong", "title": "Strong" }), "reg-strong")["role"].as_str().unwrap().to_owned();
        (role,)
    };
    h.owner_call("authority.grant", json!({ "role": strong, "capability": "app.settings", "scope": "app", "mode": "automatic", "reason": "x" }), "strong-app");
    refused(&h.call(&first_mate, "crew.bind", hosted(&h, "strong", "strong-token"), Some("bind-strong")), ErrorCode::Refused, "escalation_requires_owner");
}

#[test]
fn an_asserted_socket_caller_is_never_the_owner_or_a_role_at_the_authority_ops() {
    let h = Home::new();
    let (fm, binding, _) = h.crew("first-mate", "fm-token");
    let asserted = Caller::socket(marlotte_engine::api::CallerKind::Person, "owner", Some(501));
    let (app, ..) = h.row(&fm, "app.settings").unwrap();
    for (op, input) in [
        ("authority.grant", json!({ "role": fm, "capability": "narrative.write", "scope": "voyage:v", "mode": "automatic", "reason": "x" })),
        ("authority.set_mode", json!({ "authorization": app, "mode": "automatic", "reason": "x" })),
        ("authority.revoke", json!({ "authorization": app, "reason": "x" })),
        ("authority.decide", json!({ "request": "rq_x", "answer": "allowed" })),
        ("authority.release_hold", json!({ "role": fm, "reason": "x" })),
        ("authority.use", merge(&binding, "h0", passing("h0", "p0", "routine", json!([])))),
    ] {
        let reply = h.call(&asserted, op, input, Some(op));
        assert!(!reply.ok, "{op}: {:?}", reply.result);
        assert!(matches!(reply.error.as_ref().map(|e| e.code), Some(ErrorCode::Forbidden | ErrorCode::Refused)), "{op}: {:?}", reply.error);
    }
    assert_eq!(h.row(&fm, "app.settings").unwrap().0, app, "nothing changed");
    let granted: i64 = h.db().query_row("SELECT count(*) FROM authority_authorization WHERE scope = 'voyage:v'", [], |r| r.get(0)).unwrap();
    assert_eq!(granted, 0);
}

#[test]
fn a_use_with_no_outcome_after_fifteen_minutes_is_unknown_and_is_reconciled_before_another() {
    let h = Home::new();
    let (_, binding, first_mate) = h.crew("first-mate", "fm-token");
    let used = ok(h.call(&first_mate, "authority.use", merge(&binding, "h0", passing("h0", "p0", "routine", json!([]))), Some("m0")));
    let r#use = used["use"].as_str().unwrap().to_owned();
    // Within the wait, the host may still record it: no refusal for that alone.
    h.clock.advance(time::Duration::minutes(14));
    let again = h.call(&first_mate, "authority.use", merge(&binding, "h0", passing("h0", "p0", "routine", json!([]))), Some("m1"));
    assert_ne!(again.error.as_ref().map(|e| e.details["reason"].clone()), Some(json!("outcome_unknown")));
    // Past it, the earlier use reads as unknown, and is reconciled before the same thing is used again.
    h.clock.advance(time::Duration::minutes(1));
    let outcomes = h.logged("authority.outcome");
    let details = refused(&h.call(&first_mate, "authority.use", merge(&binding, "h1", passing("h1", "p1", "routine", json!([]))), Some("m2")), ErrorCode::Refused, "outcome_unknown");
    assert_eq!(details["use"], json!(r#use));
    assert_eq!(h.logged("authority.outcome"), outcomes, "nothing is recorded when the wait passes");
    ok(h.call(&first_mate, "authority.outcome", json!({ "use": r#use, "outcome": "succeeded", "refs": [] }), Some("o1")));
    ok(h.call(&first_mate, "authority.use", merge(&binding, "h1", passing("h1", "p1", "routine", json!([]))), Some("m3")));
}

/// Voyages carry no Ship yet. With one Ship a `ship:` row covers every Voyage; once roles are registered for a
/// second Ship it covers none, and the call is refused before anything is written (A-011, fail closed).
#[test]
fn a_ship_row_covers_a_voyage_only_while_there_is_one_ship() {
    let h = Home::new();
    let (fm, _, first_mate) = h.crew("first-mate", "fm-token");
    ok(h.call(&first_mate, "voyage.record", record("one-ship", "open"), Some("one")));
    h.owner_call("crew.register", json!({ "scope": { "ship": "elsewhere" }, "role": "ux", "title": "UX" }), "reg-elsewhere");
    let entries = |h: &Home| h.db().query_row("SELECT count(*) FROM voyage_entries", [], |r| r.get::<_, i64>(0)).unwrap();
    let before = entries(&h);
    refused(&h.call(&first_mate, "voyage.record", record("two-ships", "open"), Some("two")), ErrorCode::Forbidden, "no_authorization");
    assert_eq!(entries(&h), before, "nothing is written");
    // A Voyage-scoped authorization still answers.
    h.owner_call("authority.grant", json!({ "role": fm, "capability": "voyage.write", "scope": "voyage:two-ships", "mode": "automatic", "reason": "x" }), "voy");
    ok(h.call(&first_mate, "voyage.record", record("two-ships", "open"), Some("three")));
}

#[test]
fn request_cards_respect_audience_scope_order_and_the_engine_deadline() {
    let h = Home::new();
    let (fm, _, first_mate) = h.crew("first-mate", "fm");
    let (ux, _, designer) = h.crew("design", "ux");
    let bind = claim(&h, SHIP, "design", "new-ux");
    let asked = ok(h.call(
        &first_mate,
        "authority.request",
        json!({ "kind": "mode", "capability": "app.settings", "scope": "app", "mode": "notify",
            "authorization": h.row(&fm, "app.settings").unwrap().0, "reason": "Let me set the theme." }),
        Some("ask"),
    ));
    let read = |who: &Caller, state: &str, ship: &str| {
        ok(h.call(who, "authority.requests", json!({"state": state, "ship": ship}), None))["requests"].clone()
    };
    let owner = h.owner();
    let cards = read(&owner, "pending", SHIP);
    assert_eq!(cards.as_array().unwrap().len(), 2);
    assert_eq!(cards[0]["role"]["id"], ux);
    assert_eq!(cards[0]["code"], bind["code"]);
    assert_eq!(cards[0]["session"]["label"], "design");
    assert_eq!(cards[1]["request"], asked["request"]);
    assert_eq!(cards[1]["mode"], "notify");
    assert_eq!(read(&first_mate, "pending", SHIP), json!([cards[1]]));
    let theirs = read(&designer, "pending", SHIP);
    assert_eq!(theirs.as_array().unwrap().len(), 1);
    assert!(theirs[0].get("code").is_none());
    assert_eq!(read(&owner, "pending", "other"), json!([]));
    let observer = Caller::socket(marlotte_engine::api::CallerKind::App, "observer", Some(501));
    let visible = read(&observer, "pending", SHIP);
    assert_eq!(visible.as_array().unwrap().len(), 1);
    assert_eq!(visible[0]["claim"], bind["claim"]);
    assert!(visible[0].get("code").is_none());
    assert!(!visible.to_string().contains(&sha256_hex(b"new-ux")));
    assert!(!h.call(&observer, "authority.decide", json!({"request":cards[0]["request"],"answer":"allowed"}), Some("fake")).ok);
    h.clock.advance(time::Duration::days(1));
    assert_eq!(read(&owner, "pending", SHIP), json!([]));
    let expired = read(&owner, "expired", SHIP);
    assert_eq!(expired.as_array().unwrap().len(), 2);
    assert!(expired[0].get("code").is_none());
    assert_eq!(read(&observer, "expired", SHIP), json!([]));
    assert_eq!(h.requests(&ux, "pending").len(), 1, "read did not mutate storage");
}

#[test]
fn request_cards_recover_replacement_and_decision_receipts_without_replaying() {
    let h = Home::new();
    let (_, _, _) = h.crew("first-mate", "original");
    let older = claim(&h, SHIP, "first-mate", "second");
    let newer = claim(&h, SHIP, "first-mate", "third");
    let cards = || ok(h.call(&h.owner(), "authority.requests", json!({}), None))["requests"].clone();
    let before = cards();
    assert_eq!(before[1]["claim"], older["claim"]);
    assert_eq!(before[1]["state"], "superseded");
    assert!(before[1].get("code").is_none());
    assert_eq!(before[2]["claim"], newer["claim"]);
    let reply = h.call(&h.owner(), "authority.decide", json!({"request":before[2]["request"],"answer":"declined"}), Some("decline"));
    assert!(reply.ok);
    let after = cards();
    assert_eq!(after[2]["state"], "declined");
    assert!(after[2].get("code").is_none());
    assert!(after[2]["receipt"].is_string());
    assert_eq!(after[2]["receipt"], json!(reply)["receipt"]["id"]);
}

#[test]
fn request_cards_never_reuse_an_overdue_request_when_work_is_retried() {
    let h = Home::new();
    let (_, _, fm) = h.crew("first-mate", "original");
    let ask = |key| {
        let reply = h.call(&fm, "settings.set", json!({"key":"retention.report_max_age_days","value":30}), Some(key));
        refused(&reply, ErrorCode::Refused, "approval_required")["request"].clone()
    };
    let first = ask("first");
    h.clock.advance(time::Duration::days(1));
    let second = ask("retry");
    assert_ne!(first, second);
    for (state, id) in [("expired", first), ("pending", second)] {
        let cards = ok(h.call(&h.owner(), "authority.requests", json!({"state":state}), None));
        assert_eq!(cards["requests"][0]["request"], id);
    }
}

#[test]
fn a_successor_cannot_recover_another_claim_code_in_nested_bind_inputs() {
    let h = Home::new();
    let (role, _, fm) = h.crew("first-mate", "fm");
    h.crew("engineer", "previous");
    let bind = hosted(&h, "engineer", "candidate");
    let row = h.row(&role, "crew.bind").unwrap().0;
    h.owner_call("authority.set_mode", json!({"authorization":row,"mode":"approval_required","reason":"Ask first."}), "mode");
    refused(&h.call(&fm, "crew.bind", bind.clone(), Some("try")), ErrorCode::Refused, "approval_required");
    let code = bind["code"].as_str().unwrap();
    for op in ["authority.history", "authority.requests"] {
        let read = |caller: &Caller| ok(h.call(caller, op, json!({}), None)).to_string();
        assert!(read(&h.owner()).contains(code));
        assert!(!read(&fm).contains(code));
    }
    h.owner_call("crew.bind", claim(&h, SHIP, "first-mate", "successor"), "switch");
    let next = Caller::presenting(Credential::Binding { token_sha256: sha256_hex(b"successor") }, Some(501));
    for op in ["authority.history", "authority.requests"] {
        let data = ok(h.call(&next, op, json!({}), None)).to_string();
        assert!(data.contains(bind["claim"].as_str().unwrap()));
        assert!(!data.contains(code));
    }
}

#[test]
fn a_delegated_binding_event_retains_the_claim_but_hides_the_submitted_code_from_crew() {
    let h = Home::new();
    let (_, _, fm) = h.crew("first-mate", "fm");
    h.crew("engineer", "previous");
    let bind = hosted(&h, "engineer", "candidate");
    ok(h.call(&fm, "crew.bind", bind.clone(), Some("bind")));
    let input = |caller: &Caller| {
        let page = ok(h.call(caller, "events.since", json!({}), None));
        let event = page["events"].as_array().unwrap().iter().find(|e| e["type"] == "authority.used" && e["data"]["op"] == "crew.bind").unwrap();
        event["data"]["subject"]["input"].clone()
    };
    assert_eq!(input(&h.owner()), bind);
    assert_eq!(input(&fm), json!({"claim":bind["claim"]}));
}

#[test]
fn roster_distinguishes_a_replacement_claim_from_a_holder_and_tracks_stream_transitions() {
    let h = Home::new();
    let owner = h.owner();
    let observer = Caller::socket(marlotte_engine::api::CallerKind::App, "observer", Some(501));
    let roster = |c: &Caller| ok(h.call(c, "crew.roster", json!({"ship":SHIP}), None))["roles"][0].clone();
    h.owner_call("crew.register", json!({"scope":{"ship":SHIP},"role":"design","title":"Design"}), "register");
    assert_eq!(roster(&owner)["state"], "unheld");
    let initial = claim(&h, SHIP, "design", "initial");
    assert_eq!(roster(&owner)["state"], "waiting_for_approval");
    let bound = h.owner_call("crew.bind", initial, "first");
    let binding = bound["binding"].as_str().unwrap();
    assert_eq!(roster(&owner)["state"], "not_listening");
    assert!(roster(&owner)["since"].is_string());
    h.engine.listening(binding, true).unwrap();
    h.engine.listening(binding, true).unwrap();
    h.engine.listening(binding, false).unwrap();
    let pending = claim(&h, SHIP, "design", "replacement");
    let row = roster(&observer);
    assert_eq!(row["state"], "listening");
    assert_eq!(row["waiting_for_approval"], true);
    assert_eq!(row["holder"]["binding"], binding);
    assert!(row["last_reconnect_at"].is_null());
    assert!(row.get("rules").is_none());
    assert!(!row.to_string().contains(pending["code"].as_str().unwrap()));
    assert!(roster(&owner)["rules"].as_array().unwrap().iter().any(|r|r["mode"]=="prohibited"));
    h.engine.listening(binding, false).unwrap();
    let closed = roster(&owner);
    h.clock.advance(time::Duration::seconds(5));
    h.engine.listening(binding, true).unwrap();
    let reopened = roster(&owner);
    assert_ne!(closed["since"], reopened["since"]);
    assert_eq!(reopened["last_reconnect_at"], reopened["since"]);
    h.db().execute("DELETE FROM events", []).unwrap();
    assert_eq!(roster(&owner), reopened);
    h.owner_call("crew.bind", pending, "replace");
    assert_eq!(roster(&owner)["state"], "not_listening");
    assert!(roster(&owner)["last_reconnect_at"].is_null());
    assert_eq!(ok(h.call(&owner, "crew.roster", json!({"ship":"other"}), None))["roles"], json!([]));
}

#[test]
fn roster_resets_a_stream_after_a_crash_even_after_event_retention() {
    let h = Home::new();
    let (_, binding, _) = h.crew("first-mate", "fm");
    h.engine.listening(&binding, true).unwrap();
    h.engine.listening(&binding, false).unwrap();
    h.engine.listening(&binding, true).unwrap();
    let owner = h.owner();
    let before = ok(h.call(&owner,"crew.roster",json!({}),None))["roles"][0].clone();
    h.db().execute("DELETE FROM events", []).unwrap();
    drop(h.engine);
    h.clock.advance(time::Duration::seconds(10));
    let engine = Engine::open_with_clock(h.dir.path(), h.clock.clone()).unwrap();
    let result = ok(engine.dispatch(Call::new("crew.roster",json!({})),&owner));
    let after = &result["roles"][0];
    assert_eq!(after["listening"],false);
    assert_eq!(after["since"],result["as_of"]);
    assert_eq!(after["last_reconnect_at"],before["last_reconnect_at"]);
}

#[test]
fn done_is_notify_only_scoped_and_distinguishes_a_permitted_merge_from_its_outcome() {
    let h = Home::new();
    let (fm, binding, mate) = h.crew("first-mate", "fm");
    let (_, _, other) = h.crew("design", "ux");
    let owner = h.owner();
    let read = |c: &Caller, input| ok(h.call(c,"authority.done",input,None))["entries"].clone();
    ok(h.call(&mate,"voyage.record",record("notify","open"),Some("open")));
    assert_eq!(read(&owner,json!({})),json!([]));
    ok(h.call(&mate,"voyage.record",record("notify","done"),Some("done")));
    h.clock.advance(time::Duration::seconds(2));
    let used = ok(h.call(&mate,"authority.use",merge(&binding,"h0",passing("h0","p0","routine",json!([]))),Some("merge")));
    let entries = read(&owner,json!({"ship":SHIP}));
    assert_eq!(entries.as_array().unwrap().len(),2);
    assert_eq!(entries[1]["state"],"succeeded");
    assert_eq!(entries[0]["state"],"awaiting_outcome");
    assert_eq!(entries[0]["role"]["id"],fm);
    assert_eq!(entries[0]["external_use"],used["use"]);
    assert!(entries[0].get("subject").is_none());
    assert_eq!(read(&mate,json!({})),entries);
    assert_eq!(read(&other,json!({})),json!([]));
    assert_eq!(read(&owner,json!({"ship":"other"})),json!([]));
    assert_eq!(read(&owner,json!({"since":entries[0]["at"]})),json!([entries[0]]));
    let observer = Caller::socket(marlotte_engine::api::CallerKind::App,"observer",Some(501));
    assert!(!h.call(&observer,"authority.done",json!({}),None).ok);
    h.clock.advance(time::Duration::minutes(15));
    assert_eq!(read(&owner,json!({}))[0]["state"],"unknown");
    h.owner_call("authority.outcome",json!({"use":used["use"],"outcome":"failed"}),"failed");
    let reconciled = read(&owner,json!({}));
    assert_eq!(reconciled[0]["state"],"failed");
    assert_eq!(reconciled[0]["receipt"],entries[0]["receipt"]);
}

#[test]
fn failed_listener_writes_do_not_leave_a_phantom_listener_or_false_since_time() {
    let h = Home::new();
    let (_, binding, _) = h.crew("first-mate", "fixture");
    let roster = || ok(h.call(&h.owner(), "crew.roster", json!({}), None))["roles"][0].clone();
    let db = h.db();
    let fail = || db.execute_batch("CREATE TRIGGER fail_listen BEFORE INSERT ON events WHEN NEW.type='crew.listening'
        BEGIN SELECT RAISE(ABORT, 'fixture failure'); END;").unwrap();
    fail();
    assert!(h.engine.listening(&binding, true).is_err());
    assert_eq!(roster()["listening"], false);
    db.execute_batch("DROP TRIGGER fail_listen").unwrap();
    h.engine.listening(&binding, true).unwrap();
    assert_eq!(roster()["listening"], true);
    fail();
    assert!(h.engine.listening(&binding, false).is_err());
    assert_eq!(roster()["listening"], false);
    assert!(roster()["since"].is_null());
}

#[test]
fn done_pages_are_stable_when_a_new_use_shares_the_same_second() {
    let h = Home::new();
    let (_, _, mate) = h.crew("first-mate", "fm");
    let add = |key: &str| ok(h.call(&mate, "voyage.record", record(key,"done"), Some(key)));
    for i in 0..101 {
        add(&format!("use{i}"));
    }
    let first = ok(h.call(&mate, "authority.done", json!({}), None));
    assert_eq!(first["entries"].as_array().unwrap().len(),100);
    assert!(first["cursor"].is_number());
    add("later");
    let second = ok(h.call(&mate, "authority.done", json!({"cursor":first["cursor"]}), None));
    assert_eq!(second["entries"].as_array().unwrap().len(),1);
    assert_eq!(second["entries"][0]["scope"], "voyage:use0");
    assert!(second.get("cursor").is_none());
}

#[test]
fn legacy_roster_recovers_only_connection_times_supported_by_retained_events() {
    let h = Home::new();
    let (_, binding, _) = h.crew("first-mate", "fm");
    for open in [true, false, true, false] {
        h.clock.advance(time::Duration::seconds(5));
        h.engine.listening(&binding, open).unwrap();
    }
    let owner = h.owner();
    let before = ok(h.call(&owner,"crew.roster",json!({}),None));
    h.db().execute("DELETE FROM meta WHERE key LIKE 'crew.%'", []).unwrap();
    drop(h.engine);
    let engine = Engine::open_with_clock(h.dir.path(), h.clock.clone()).unwrap();
    let after = ok(engine.dispatch(Call::new("crew.roster",json!({})),&owner));
    assert_eq!(after,before);
    h.clock.advance(time::Duration::seconds(5));
    engine.listening(&binding,true).unwrap();
    let next = ok(engine.dispatch(Call::new("crew.roster",json!({})),&owner));
    assert_eq!(next["roles"][0]["last_reconnect_at"],next["as_of"]);
}

#[test]
fn release_withdraws_a_replacement_and_a_fresh_claim_can_fill_the_vacancy() {
    let h = Home::new();
    let (role, binding, holder) = h.crew("engineer", "first");
    let bind = claim(&h, SHIP, "engineer", "second");
    let request = h.requests(&role, "pending").pop().unwrap();
    ok(h.call(&holder, "crew.release", json!({"binding":binding,"reason":"Done"}), Some("release")));
    assert_eq!(h.requests(&role, "withdrawn"), vec![request.clone()]);
    refused(&h.call(&h.owner(), "crew.bind", bind, Some("late")), ErrorCode::Refused, "stale_epoch");
    let answer = json!({"request":request,"answer":"allowed"});
    refused(&h.call(&h.owner(), "authority.decide", answer, Some("card")), ErrorCode::Refused, "request_closed");
    h.owner_call("crew.bind", claim(&h, SHIP, "engineer", "third"), "fresh");
}

#[test]
fn neither_approval_path_can_replace_a_different_holder_or_guess_legacy_vacancy() {
    for fields in ["NULL, epoch, facts", "binding, epoch + 1, facts", "binding, epoch, NULL"] {
        let h = Home::new();
        let (role, binding, holder) = h.crew("engineer", "first");
        let bind = claim(&h, SHIP, "engineer", "second");
        let request = h.requests(&role, "pending").pop().unwrap();
        // Cards are immutable. Insert a separate pending fixture with the old or stale facts.
        let db = h.db();
        db.execute("UPDATE authority_request SET state = 'superseded', decided_at = created_at WHERE id = ?1", [&request]).unwrap();
        db.execute(&format!(
            "INSERT INTO authority_request (id,kind,role,claim,created_at,not_after,binding,epoch,facts)
             SELECT 'rq_legacy',kind,role,claim,created_at,not_after,{fields} FROM authority_request WHERE id = ?1"
        ), [&request]).unwrap();
        let check = || {
            let cards = ok(h.call(&h.owner(), "authority.requests", json!({"state":"pending"}), None));
            assert_eq!(cards["requests"], json!([]));
            let roles = ok(h.call(&h.owner(), "crew.roles", json!({}), None));
            assert_eq!(roles["roles"][0]["claims"], json!([]));
            let roster = ok(h.call(&h.owner(), "crew.roster", json!({"ship":SHIP}), None));
            assert_eq!(roster["roles"][0]["waiting_for_approval"], false);
        };
        check();
        let request = "rq_legacy";
        refused(&h.call(&h.owner(), "crew.bind", bind, Some("direct")), ErrorCode::Refused, "holder_changed");
        let answer = json!({"request":request,"answer":"allowed"});
        refused(&h.call(&h.owner(), "authority.decide", answer, Some("card")), ErrorCode::Refused, "holder_changed");
        ok(h.call(&holder, "crew.release", json!({"binding":binding,"reason":"Done"}), Some("release")));
        check();
        assert_eq!(h.requests(&role, "withdrawn"), vec![request]);
        h.owner_call("crew.bind", claim(&h, SHIP, "engineer", "fresh"), "fresh");
    }
}

#[test]
fn identical_labels_never_attest_an_outside_session_or_skip_its_code() {
    let h = Home::new();
    let (_, _, fm) = h.crew("first-mate", "fm");
    let (role, _, _) = h.crew("engineer", "first");
    let bind = claim(&h, SHIP, "engineer", "second");
    let request = h.requests(&role, "pending").pop().unwrap();
    let input = json!({"scope":{"ship":SHIP}, "role":"engineer", "provider":"Anthropic", "harness":"Claude Code",
        "label":"engineer", "token_sha256":sha256_hex(b"other")});
    let fake = Caller::socket(marlotte_engine::api::CallerKind::Person, "owner", Some(501));
    for who in [&fm, &fake] {
        assert!(!h.call(who, "crew.claim_hosted", input.clone(), Some("impersonate")).ok);
    }
    let before = h.logged("authority.used");
    refused(&h.call(&fm, "crew.bind", bind.clone(), Some("delegate")), ErrorCode::Refused, "escalation_requires_owner");
    assert_eq!(h.logged("authority.used"), before);
    let answer = json!({"request":request,"answer":"allowed"});
    refused(&h.call(&h.owner(), "authority.decide", answer, Some("card")), ErrorCode::Refused, "code_required");
    let wrong = json!({"claim":bind["claim"],"code":"wrong"});
    refused(&h.call(&h.owner(), "crew.bind", wrong, Some("wrong")), ErrorCode::Refused, "code_mismatch");
    assert_eq!(h.requests(&role, "pending"), vec![request]);
    h.owner_call("crew.bind", bind, "direct");
    ok(h.call(&fm, "crew.bind", hosted(&h, "engineer", "third"), Some("hosted")));
    let hosted_fm = hosted(&h, "first-mate", "new-fm");
    refused(&h.call(&fm, "crew.bind", hosted_fm, Some("self")), ErrorCode::Refused, "escalation_requires_owner");
    let card = ok(h.call(&h.owner(), "authority.requests", json!({"state":"pending"}), None));
    assert_eq!(card["requests"][0]["facts"]["hosted"], true);
    h.owner_call("authority.decide", json!({"request":card["requests"][0]["request"], "answer":"allowed"}), "launch");
}

#[test]
fn the_default_socket_label_cannot_reserve_or_replay_an_owner_launch_key() {
    let h = Home::new();
    h.crew("engineer", "old");
    let fake = Caller::socket(marlotte_engine::api::CallerKind::Person, "owner", Some(501));
    let owner = h.owner();
    let input = |token: &str| json!({"scope":{"ship":SHIP}, "role":"engineer", "provider":"fixture",
        "harness":"fixture", "label":"fixture", "token_sha256":sha256_hex(token.as_bytes())});
    let launch = |who: &Caller| h.call(who, "crew.claim_hosted", input("hosted"), Some("same"));
    let first = launch(&owner);
    assert!(first.ok);
    assert!(!launch(&fake).ok);
    assert_eq!(launch(&owner).receipt.id, first.receipt.id);
    // Simulate a pre-split authenticated reply and retry both identities.
    assert_eq!(h.db().execute("UPDATE idempotency SET caller_kind='person' WHERE key='same'", []).unwrap(), 1);
    assert!(!launch(&fake).ok);
    assert_eq!(launch(&owner).receipt.id, first.receipt.id);
    let outside = || h.call(&fake, "crew.claim", input("outside"), Some("same"));
    let other = outside();
    assert!(other.ok);
    assert_eq!(outside().receipt.id, other.receipt.id);
    assert_eq!(launch(&owner).receipt.id, first.receipt.id);
    let reserved = h.call(&fake, "crew.claim", input("reserve"), Some("new"));
    assert!(reserved.ok);
    assert!(h.call(&owner, "crew.claim_hosted", input("new"), Some("new")).ok);
}

#[test]
fn voyage_keys_follow_the_writer_while_narrative_keys_follow_the_role() {
    let h = Home::new();
    let (_, _, first) = h.crew("first-mate", "old");
    let write = |who: &Caller| h.call(who, "voyage.record", record("writer", "open"), Some("start"));
    let find = |who: &Caller| ok(h.call(who, "voyage.entries", json!({"voyage":"writer","key":"start"}), None))["entries"].clone();
    let original = ok(write(&first));
    let story = |who: &Caller| h.call(who, "narratives.record",
        json!({"subject":"ship","title":"Work","line":"First day.","basis_seq":original["seq"]}), Some("story"));
    let first_story = story(&first);
    assert!(first_story.ok, "{:?}", first_story.error);
    h.db().execute("DELETE FROM idempotency", []).unwrap();
    assert_eq!(ok(write(&first)), original);
    assert_eq!(find(&first)[0]["caller"], "agent:first-mate@marlotte");
    h.owner_call("crew.bind", claim(&h, SHIP, "first-mate", "next"), "replace");
    refused(&write(&first), ErrorCode::Forbidden, "binding_ended");
    let next = Caller::presenting(Credential::Binding {token_sha256:sha256_hex(b"next")}, Some(501));
    assert_eq!(find(&next), json!([]));
    let second_story = story(&next);
    assert!(second_story.ok);
    assert_eq!(second_story.result, first_story.result);
    assert_ne!(second_story.receipt.id, first_story.receipt.id);
    assert_ne!(second_story.receipt.caller.binding, first_story.receipt.caller.binding);
    let second = ok(write(&next));
    assert_ne!(second, original);
    assert_eq!(find(&next)[0]["id"], second["id"]);
    assert_eq!(find(&next)[0]["key"], "start");
    let fake = Caller::socket(marlotte_engine::api::CallerKind::Agent, "first-mate@marlotte", Some(501));
    refused(&write(&fake), ErrorCode::Forbidden, "role_registered");
}

#[test]
fn voyage_keys_distinguish_the_default_socket_label_from_the_owner_after_cache_pruning() {
    let h = Home::new();
    let owner = h.owner();
    let other = Caller::socket(marlotte_engine::api::CallerKind::Person, "owner", Some(501));
    let write = |who: &Caller| ok(h.call(who, "voyage.record", record("split", "open"), Some("same")));
    let a = write(&owner);
    let b = write(&other);
    assert_ne!(a,b);
    h.db().execute("DELETE FROM idempotency", []).unwrap();
    for (who, expected) in [(&owner, a), (&other,b)] {
        assert_eq!(write(who), expected);
        let rows = ok(h.call(who,"voyage.entries",json!({"voyage":"split","key":"same"}),None));
        assert_eq!(rows["entries"].as_array().unwrap().len(), 1);
        assert_eq!(rows["entries"][0]["id"], expected["id"]);
        assert_eq!(rows["entries"][0]["caller"], "person:owner");
    }
}

#[test]
fn a_role_cannot_inherit_an_asserted_writers_entry_or_cached_reply() {
    let h = Home::new();
    let asserted = Caller::socket(marlotte_engine::api::CallerKind::Agent, "first-mate@marlotte", Some(501));
    let write = |who: &Caller| h.call(who, "voyage.record", record("legacy", "open"), Some("key"));
    let original = ok(write(&asserted));
    let (_, _, fm) = h.crew("first-mate", "first");
    refused(&write(&asserted), ErrorCode::Forbidden, "role_registered");
    refused(&write(&fm), ErrorCode::Refused, "writer_unverified");
    let filtered = ok(h.call(&fm, "voyage.entries", json!({"voyage":"legacy","key":"key"}), None));
    assert_eq!(filtered["entries"],json!([]));
    let all = ok(h.call(&fm,"voyage.entries",json!({"voyage":"legacy"}),None));
    assert_eq!(all["entries"].as_array().unwrap().len(), 1);
    assert_eq!(all["entries"][0]["id"],original["id"]);
}

#[test]
fn only_the_owner_sees_the_claim_rules_and_neither_route_can_approve_changed_authority() {
    for direct in [true,false] {
        let h = Home::new();
        let (_,_,fm) = h.crew("first-mate","fm");
        let (role,holder,engineer) = h.crew("engineer","first");
        let bind = hosted(&h,"engineer","candidate");
        let observer = Caller::socket(marlotte_engine::api::CallerKind::App,"observer",Some(501));
        let cards = |who: &Caller, state: &str| ok(h.call(who,"authority.requests",json!({"state":state}),None))["requests"].clone();
        let shown = cards(&h.owner(),"pending")[0].clone();
        let preview = &shown["facts"]["preview"];
        assert_eq!(preview["role"], role);
        assert!(preview["rules"].as_array().unwrap().iter().any(|r|r["capability"]=="voyage.write" && r["mode"]=="automatic"));
        assert!(shown["facts"].get("rules_pin").is_none());
        for who in [&observer,&engineer] {
            let rows = cards(who,"pending");
            assert_eq!(rows[0]["claim"],bind["claim"]);
            assert!(rows[0]["facts"].get("preview").is_none());
            assert!(rows[0]["facts"].get("rules_pin").is_none());
        }
        let row = h.row(&role,"voyage.write").unwrap().0;
        h.owner_call("authority.set_mode",json!({"authorization":row,"mode":"notify","reason":"Tell me."}),"change");
        assert_eq!(cards(&observer,"pending"),json!([]));
        assert_eq!(cards(&h.owner(),"pending"),json!([]));
        let old = cards(&h.owner(),"superseded");
        assert_eq!(old[0]["request"],shown["request"]);
        assert!(old[0].get("code").is_none());
        let roster = ok(h.call(&h.owner(),"crew.roster",json!({"ship":SHIP}),None));
        let entry = roster["roles"].as_array().unwrap().iter().find(|r|r["role"]["id"]==role).unwrap();
        assert_eq!(entry["waiting_for_approval"],false);
        let before = h.logged("authority.used");
        refused(&h.call(&fm,"crew.bind",bind.clone(),Some("delegate")),ErrorCode::Refused,"request_closed");
        assert_eq!(h.logged("authority.used"),before);
        let answer = json!({"request":shown["request"],"answer":"allowed"});
        let (op,input) = if direct {("crew.bind",bind)} else {("authority.decide",answer)};
        refused(&h.call(&h.owner(),op,input,Some("approve")),ErrorCode::Refused,if direct {"stale_epoch"} else {"request_closed"});
        assert_eq!(h.requests(&role,"superseded"),vec![shown["request"].as_str().unwrap()]);
        let live: String = h.db().query_row("SELECT id FROM crew_binding WHERE role=?1 AND ended_at IS NULL",[&role],|r|r.get(0)).unwrap();
        assert_eq!(live,holder);
        let fresh = hosted(&h,"engineer","fresh");
        let card = &cards(&h.owner(),"pending")[0];
        assert!(card["facts"]["preview"]["rules"].as_array().unwrap().iter().any(|r|r["capability"]=="voyage.write" && r["mode"]=="notify"));
        h.owner_call("crew.bind",fresh,"fresh");
    }
}

#[test]
fn new_role_preview_contains_only_the_defaults_the_binding_installs() {
    let h = Home::new();
    let reg = h.owner_call("crew.register",json!({"scope":{"ship":SHIP},"role":"first-mate","title":"Lead"}),"reg");
    let claim = claim(&h,SHIP,"first-mate","new");
    let cards = ok(h.call(&h.owner(),"authority.requests",json!({"state":"pending"}),None));
    let rules = cards["requests"][0]["facts"]["preview"]["rules"].as_array().unwrap();
    assert!(!rules.is_empty());
    h.owner_call("crew.bind",claim,"approve");
    let role = reg["role"].as_str().unwrap();
    let count: i64 = h.db().query_row("SELECT COUNT(*) FROM authority_authorization WHERE role=?1",[role],|r|r.get(0)).unwrap();
    assert_eq!(count as usize,rules.len());
    for rule in rules {
        let (_,scope,mode,held) = h.row(role,rule["capability"].as_str().unwrap()).unwrap();
        assert_eq!(rule["new"],true);
        assert_eq!(rule["scope"],scope);
        assert_eq!(rule["mode"],mode);
        assert_eq!(rule["held"],held);
    }
}

#[test]
fn revoking_an_added_rule_cannot_revive_a_superseded_claim() {
    let h = Home::new();
    let (role, binding, holder) = h.crew("engineer","old");
    let bind = claim(&h,SHIP,"engineer","new");
    let id = h.requests(&role,"pending").pop().unwrap();
    let grant = h.owner_call("authority.grant",json!({"role":role,"capability":"narrative.write",
        "scope":format!("ship:{SHIP}"),"mode":"notify","reason":"Write a report."}),"grant");
    let assert_closed = || {
        assert_eq!(h.requests(&role,"superseded"),vec![id.clone()]);
        let list = ok(h.call(&h.owner(),"authority.requests",json!({"state":"pending"}),None));
        assert_eq!(list["requests"],json!([]));
    };
    assert_closed();
    h.owner_call("authority.revoke", json!({"authorization":grant["authorization"]["id"],"reason":"Done."}),"undo");
    assert_closed();
    refused(&h.call(&h.owner(),"crew.bind",bind,Some("late")),ErrorCode::Refused,"stale_epoch");
    refused(&h.call(&h.owner(),"authority.decide",json!({"request":id,"answer":"declined"}),Some("decline")),ErrorCode::Refused,"request_closed");
    ok(h.call(&holder,"crew.release",json!({"binding":binding,"reason":"Done"}),Some("release")));
    assert_closed();
}

#[test]
fn a_pre_preview_card_stays_superseded_on_decline_or_release() {
    for decline in [true,false] {
        let h = Home::new();
        let (role, binding, holder) = h.crew("engineer","old");
        claim(&h,SHIP,"engineer","new");
        let request = h.requests(&role,"pending").pop().unwrap();
        let db = h.db();
        db.execute("UPDATE authority_request SET state='superseded', decided_at=created_at WHERE id=?1", [&request]).unwrap();
        db.execute("INSERT INTO authority_request (id,kind,role,claim,created_at,not_after,binding,epoch,facts)
             SELECT 'rq_old',kind,role,claim,created_at,not_after,binding,epoch,json_remove(facts,'$.rules_pin')
             FROM authority_request WHERE id=?1", [&request]).unwrap();
        let read = || {
            let cards = ok(h.call(&h.owner(),"authority.requests",json!({"state":"superseded"}),None));
            assert!(cards["requests"].as_array().unwrap().iter().any(|c|c["request"]=="rq_old" && c.get("code").is_none()));
        };
        read();
        if decline {
            let answer=json!({"request":"rq_old","answer":"declined"});
            refused(&h.call(&h.owner(),"authority.decide",answer,Some("answer")),ErrorCode::Refused,"request_changed");
        } else {
            ok(h.call(&holder,"crew.release",json!({"binding":binding,"reason":"Done"}),Some("release")));
        }
        read();
        assert!(h.requests(&role,"superseded").contains(&"rq_old".to_string()));
    }
}

fn launch_exit(h: &Home, role: &str, launch: &Value) -> Value {
    let cards = ok(h.call(&h.owner(), "authority.requests", json!({"ship":SHIP,"state":"pending"}), None));
    let row = cards["requests"].as_array().unwrap().iter().find(|r| r["claim"] == launch["claim"]).unwrap();
    json!({"scope":{"ship":SHIP}, "role":role, "claim":launch["claim"], "request":row["request"]})
}

#[test]
fn hosted_exit_authenticates_matches_and_replays_without_disturbing_the_holder() {
    let h = Home::new();
    let (role, holder, agent) = h.crew("engineer", "old");
    let launch = hosted(&h, "engineer", "next");
    let input = launch_exit(&h, "engineer", &launch);
    let op = "crew.withdraw_hosted";
    let fake = Caller::socket(marlotte_engine::api::CallerKind::Person, "owner", Some(501));
    for who in [&fake, &agent] {
        assert!(!h.call(who, op, input.clone(), Some("end")).ok);
    }
    let owner = h.owner();
    for field in ["scope", "role", "claim", "request"] {
        let mut wrong = input.clone();
        wrong[field] = if field == "scope" { json!({"ship":"other"}) } else { json!("other") };
        refused(&h.call(&owner, op, wrong, Some(field)), ErrorCode::Refused, "request_closed");
    }
    let before = h.logged("authority.request_closed");
    let end = || h.call(&owner, op, input.clone(), Some("end"));
    let reply = end();
    assert!(reply.ok, "{:?}", reply.error);
    assert_eq!(reply.result.unwrap(), json!({"claim":input["claim"],"request":input["request"],"state":"withdrawn"}));
    assert_eq!(end().receipt.id, reply.receipt.id);
    assert!(!h.call(&fake, op, input.clone(), Some("end")).ok);
    assert_eq!(h.logged("authority.request_closed"), before + 1);
    let cards = ok(h.call(&owner, "authority.requests", json!({"state":"withdrawn"}), None));
    let closed = &cards["requests"][0];
    assert_eq!(closed["request"], input["request"]);
    assert_eq!(closed["receipt"], reply.receipt.id);
    assert_eq!(closed["decided_by"], "engine");
    assert!(closed.get("code").is_none());
    refused(&h.call(&owner, op, input.clone(), Some("again")), ErrorCode::Refused, "request_closed");
    assert!(!h.call(&owner, "crew.bind", launch, Some("direct")).ok);
    let allow = json!({"request":input["request"],"answer":"allowed"});
    refused(&h.call(&owner, "authority.decide", allow, Some("late")), ErrorCode::Refused, "request_closed");
    assert_eq!(h.requests(&role, "withdrawn").len(), 1);
    let live: String = h.db().query_row("SELECT id FROM crew_binding WHERE role=?1 AND ended_at IS NULL", [role], |r| r.get(0)).unwrap();
    assert_eq!(live, holder);
}

#[test]
fn hosted_exit_cannot_close_an_outside_or_replacement_claim() {
    let h = Home::new();
    let (role, _, _) = h.crew("engineer", "initial");
    let outside = claim(&h, SHIP, "engineer", "outside");
    let exit = |v, key| refused(&h.call(&h.owner(), "crew.withdraw_hosted", v, Some(key)), ErrorCode::Refused, "request_closed");
    exit(launch_exit(&h, "engineer", &outside), "outside-exit");
    h.owner_call("crew.bind", outside, "normal");
    let old = launch_exit(&h, "engineer", &hosted(&h, "engineer", "a"));
    let new = launch_exit(&h, "engineer", &hosted(&h, "engineer", "b"));
    exit(old.clone(), "old");
    let mut mixed = old;
    mixed["request"] = new["request"].clone();
    exit(mixed, "mixed");
    assert_eq!(h.requests(&role, "pending"), [new["request"].as_str().unwrap()]);
}

#[test]
fn hosted_exit_observes_deadline_equality() {
    let h = Home::new();
    let (role, _, _) = h.crew("engineer", "old");
    let exit = launch_exit(&h, "engineer", &hosted(&h, "engineer", "expired"));
    h.clock.advance(time::Duration::days(1));
    refused(&h.call(&h.owner(), "crew.withdraw_hosted", exit, Some("end")), ErrorCode::Refused, "request_closed");
    assert_eq!(h.requests(&role, "expired").len(), 1);
    assert!(h.requests(&role, "withdrawn").is_empty());
}

#[test]
fn hosted_exit_and_approval_have_one_winner() {
    let h = Home::new();
    let (role, _, _) = h.crew("engineer", "old");
    let owner = h.owner();
    let exit = launch_exit(&h, "engineer", &hosted(&h, "engineer", "racing"));
    let allow = json!({"request":exit["request"],"answer":"allowed"});
    let barrier = std::sync::Barrier::new(2);
    let (a,b) = std::thread::scope(|s| {
        let left = s.spawn(|| { barrier.wait(); h.call(&owner, "crew.withdraw_hosted", exit.clone(), Some("end")) });
        barrier.wait();
        let right = h.call(&owner, "authority.decide", allow, Some("approve"));
        (left.join().unwrap(),right)
    });
    assert_ne!(a.ok,b.ok, "{:?} {:?}",a.error,b.error);
    let (winner, loser, state) = if a.ok { (a,b,"withdrawn") } else { (b,a,"allowed") };
    refused(&loser, ErrorCode::Refused, "request_closed");
    assert!(h.requests(&role, state).iter().any(|id| id == &exit["request"]));
    let rows = ok(h.call(&owner, "authority.requests", json!({}), None));
    let row = rows["requests"].as_array().unwrap().iter().find(|r| r["request"]==exit["request"]).unwrap();
    assert_eq!(row["receipt"], winner.receipt.id);
}



#[test]
fn hosted_exit_preserves_unknown_provenance_obsolete_previews_and_stale_holders() {
    for (fields, reason, state) in [
        ("epoch,json_remove(facts,'$.hosted')", "request_closed", "pending"),
        ("epoch,json_remove(facts,'$.rules_pin')", "request_changed", "superseded"),
        ("epoch+1,facts", "request_closed", "pending"),
    ] {
        let h = Home::new();
        let (role, _, _) = h.crew("engineer", "current");
        let mut input = launch_exit(&h, "engineer", &hosted(&h, "engineer", "later"));
        let db = h.db();
        let id = input["request"].as_str().unwrap();
        db.execute("UPDATE authority_request SET state='superseded', decided_at=created_at WHERE id=?1", [id]).unwrap();
        db.execute(&format!(
            "INSERT INTO authority_request (id,kind,role,claim,created_at,not_after,binding,epoch,facts)
             SELECT 'rq_old',kind,role,claim,created_at,not_after,binding,{fields}
             FROM authority_request WHERE id=?1"
        ), [id]).unwrap();
        input["request"] = json!("rq_old");
        refused(&h.call(&h.owner(), "crew.withdraw_hosted", input, Some("end")), ErrorCode::Refused, reason);
        assert!(h.requests(&role, state).contains(&"rq_old".to_string()));
        assert!(h.requests(&role, "withdrawn").is_empty());
    }
}

#[test]
fn lookup_hosted_needs_the_full_identity_and_discloses_no_digest() {
    let h = Home::new();
    let (_, _, agent) = h.crew("engineer", "old");
    let owner = h.owner();
    let op = "crew.lookup_hosted";
    let digest = sha256_hex(b"new");
    let input = json!({"scope":{"ship":SHIP},"role":"engineer","token_sha256":digest});
    let lookup = |who:&Caller, query:Value| {
        let reply = h.call(who, op, query, None);
        assert!(!json!(&reply).to_string().contains(&digest));
        reply
    };
    assert!(!lookup(&owner, input.clone()).ok);
    let launch = hosted(&h,"engineer","new");
    let card = launch_exit(&h,"engineer",&launch);
    let ids = json!({"claim":launch["claim"],"request":card["request"]});
    let fake = Caller::socket(marlotte_engine::api::CallerKind::Person,"owner",Some(501));
    let app = Caller::socket(marlotte_engine::api::CallerKind::App,"observer",Some(501));
    for who in [&fake,&app,&agent] {
        assert!(!lookup(who,input.clone()).ok);
    }
    for (field,wrong) in [
        ("scope",json!({"ship":"other"})),
        ("role",json!("other")),
        ("token_sha256",json!(format!("{}{}", &digest[..8], "a".repeat(56)))),
        ("token_sha256",launch["code"].clone()),
    ] {
        let mut q = input.clone();
        q[field] = wrong;
        assert!(!lookup(&owner,q).ok);
    }
    assert_eq!(ok(lookup(&owner,input.clone())),ids);
    let later = hosted(&h,"engineer","later");
    assert_eq!(ok(lookup(&owner,input.clone())),ids);
    h.owner_call("crew.bind",later,"approved");
    assert_eq!(ok(lookup(&owner,input.clone())),ids);
    let outside = claim(&h,SHIP,"engineer","outside");
    let mut other = input.clone();
    other["token_sha256"] = json!(sha256_hex(b"outside"));
    assert!(!lookup(&owner,other).ok);
    h.owner_call("crew.bind",outside,"outside-bind");
    let Home {dir,clock,engine}=h;
    drop(engine);
    let reopened=Engine::open_with_clock(dir.path(),clock).unwrap();
    assert_eq!(ok(reopened.dispatch(Call::new(op,input),&owner)),ids);
}

#[test]
fn lookup_hosted_does_not_choose_between_duplicate_requests() {
    let h = Home::new();
    h.crew("engineer","old");
    let launch=hosted(&h,"engineer","a");
    let db = h.db();
    db.execute("INSERT INTO authority_request (id,kind,role,claim,created_at,not_after,binding,epoch,facts)
        SELECT 'rq_extra',kind,role,claim,created_at,not_after,binding,epoch,facts
        FROM authority_request WHERE claim=?1",[launch["claim"].as_str().unwrap()]).unwrap();
    let query=json!({"scope":{"ship":SHIP},"role":"engineer","token_sha256":sha256_hex(b"a")});
    let reply=h.call(&h.owner(),"crew.lookup_hosted",query,None);
    assert!(!reply.ok && reply.result.is_none());
}
