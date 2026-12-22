//! The crew structure through `dispatch`: what the owner reads and sets, every refusal and that it changes
//! nothing, that no other caller reaches it, and that it grants no role anything. Disposable homes only.
#![allow(unexpected_cfgs)]
#![cfg(crew_messaging)]

use std::fs;

use marlotte_engine::api::{Call, Caller, CallerKind, Credential, ErrorCode, Reply};
use marlotte_engine::registry::sha256_hex;
use marlotte_engine::Engine;
use rusqlite::Connection;
use serde_json::{json, Value};
use tempfile::TempDir;

const SHIP: &str = "marlotte";

struct Home {
    dir: TempDir,
    engine: Engine,
}

impl Home {
    fn new() -> Self {
        let dir = tempfile::tempdir().unwrap();
        let engine = Engine::open(dir.path()).unwrap();
        Self { dir, engine }
    }

    fn owner(&self) -> Caller {
        let token = fs::read_to_string(self.dir.path().join("private/owner.token")).unwrap();
        Caller::presenting(Credential::Owner { token_sha256: sha256_hex(token.as_bytes()) }, Some(501))
    }

    fn call(&self, caller: &Caller, op: &str, input: Value, key: Option<&str>) -> Reply {
        let mut call = Call::new(op, input);
        if let Some(key) = key {
            call = call.with_idempotency_key(key);
        }
        self.engine.dispatch(call, caller)
    }

    fn role(&self, ship: &str, name: &str) -> String {
        let input = json!({ "scope": { "ship": ship }, "role": name, "title": format!("The {name}") });
        ok(self.call(&self.owner(), "crew.register", input, Some(&format!("reg-{ship}-{name}"))))["role"].as_str().unwrap().to_owned()
    }

    /// Claims and binds `name` with `token`: its caller.
    fn bind(&self, name: &str, token: &str) -> Caller {
        let session = Caller::socket(CallerKind::Agent, "session", Some(501));
        let input = json!({
            "scope": { "ship": SHIP }, "role": name, "provider": "Anthropic", "harness": "Claude Code",
            "label": name, "token_sha256": sha256_hex(token.as_bytes()),
        });
        let claim = ok(self.call(&session, "crew.claim", input, Some(&format!("claim-{name}"))));
        let input = json!({ "claim": claim["claim"], "code": claim["code"] });
        ok(self.call(&self.owner(), "crew.bind", input, Some(&format!("bind-{name}"))));
        Caller::presenting(Credential::Binding { token_sha256: sha256_hex(token.as_bytes()) }, Some(501))
    }

    fn read(&self) -> Value {
        ok(self.call(&self.owner(), "crew.structure", json!({ "scope": { "ship": SHIP } }), None))
    }

    fn set(&self, expected: u32, roles: Value, key: &str) -> Reply {
        self.call(&self.owner(), "crew.set_structure", change(expected, roles), Some(key))
    }

    fn db(&self) -> Connection {
        Connection::open(self.dir.path().join("fleet.sqlite")).unwrap()
    }

    /// Every row of every table whose name starts with one of `prefixes`, as text.
    fn rows(&self, prefixes: &[&str]) -> Vec<String> {
        let db = self.db();
        let names: Vec<String> = db
            .prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name")
            .unwrap()
            .query_map([], |r| r.get(0))
            .unwrap()
            .map(Result::unwrap)
            .collect();
        let mut out = Vec::new();
        for name in names.iter().filter(|n| prefixes.iter().any(|p| n.starts_with(p))) {
            let mut stmt = db.prepare(&format!("SELECT * FROM {name} ORDER BY rowid")).unwrap();
            let width = stmt.column_count();
            let mut rows = stmt.query([]).unwrap();
            while let Some(row) = rows.next().unwrap() {
                let cells: Vec<String> = (0..width).map(|i| format!("{:?}", row.get_ref(i).unwrap())).collect();
                out.push(format!("{name}: {}", cells.join("|")));
            }
        }
        out
    }
}

fn change(expected: u32, roles: Value) -> Value {
    json!({ "scope": { "ship": SHIP }, "expected_revision": expected, "roles": roles })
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
    serde_json::to_value(&error.details).unwrap()
}

#[test]
fn before_any_change_every_registered_role_is_there_with_no_place_and_no_default() {
    let home = Home::new();
    assert_eq!(home.read(), json!({ "ship": SHIP, "revision": 0, "roles": [] }));
    let (first, eng) = (home.role(SHIP, "first-mate"), home.role(SHIP, "engineering"));
    home.role("other", "first-mate");
    assert_eq!(
        home.read(),
        json!({ "ship": SHIP, "revision": 0, "roles": [
            { "id": eng, "name": "engineering", "title": "The engineering" },
            { "id": first, "name": "first-mate", "title": "The first-mate" },
        ] })
    );
}

#[test]
fn a_change_replaces_the_whole_structure_keeps_the_earlier_one_and_survives_a_restart() {
    let mut home = Home::new();
    let (a, b, c) = (home.role(SHIP, "a"), home.role(SHIP, "b"), home.role(SHIP, "c"));
    // A child may be listed before its parent, and the text is kept as written.
    let text = "  Ships the Engine.\n\t- and its tests — é ";
    let set = ok(home.set(
        0,
        json!([{ "id": c, "reports_to": b }, { "id": b, "reports_to": a, "responsibilities": text }, { "id": a }]),
        "s1",
    ));
    assert_eq!(
        set,
        json!({ "ship": SHIP, "revision": 1, "roles": [
            { "id": a, "name": "a", "title": "The a" },
            { "id": b, "name": "b", "title": "The b", "reports_to": a, "responsibilities": text },
            { "id": c, "name": "c", "title": "The c", "reports_to": b },
        ] })
    );
    assert_eq!(home.read(), set);
    let first = home.rows(&["crew_structure"]);
    assert_eq!(first.len(), 4);

    // What the next one leaves out is cleared, and two roles may stand at the top.
    let set = ok(home.set(1, json!([{ "id": a }, { "id": b }, { "id": c, "reports_to": a }]), "s2"));
    assert_eq!(set["revision"], 2);
    assert_eq!(set["roles"][1], json!({ "id": b, "name": "b", "title": "The b" }));
    let now = home.rows(&["crew_structure"]);
    assert_eq!(now.len(), 8);
    assert!(first.iter().all(|row| now.contains(row)), "the first structure is kept as it was");

    let dir = home.dir;
    drop(home.engine);
    home = Home { engine: Engine::open(dir.path()).unwrap(), dir };
    assert_eq!(home.read(), set);
}

#[test]
fn a_change_from_an_old_revision_or_an_old_roster_is_refused() {
    let home = Home::new();
    let a = home.role(SHIP, "a");
    refused(&home.set(1, json!([{ "id": a }]), "ahead"), ErrorCode::Refused, "stale_revision");
    ok(home.set(0, json!([{ "id": a }]), "s1"));
    let details = refused(&home.set(0, json!([{ "id": a }]), "s2"), ErrorCode::Refused, "stale_revision");
    assert_eq!(details["revision"], 1);

    // A role registered since has no place, at the same revision, until the owner gives it one.
    let b = home.role(SHIP, "b");
    let read = home.read();
    assert_eq!(read["revision"], 1);
    assert_eq!(read["roles"][1], json!({ "id": b, "name": "b", "title": "The b" }));
    let details = refused(&home.set(1, json!([{ "id": a }]), "s3"), ErrorCode::Refused, "stale_roster");
    assert_eq!(details["roles"], json!([b]));
    refused(&home.set(1, json!([]), "s4"), ErrorCode::Refused, "stale_roster");
    assert_eq!(home.read(), read);
    assert_eq!(ok(home.set(1, json!([{ "id": a }, { "id": b, "reports_to": a }]), "s5"))["revision"], 2);

    let empty = json!({ "scope": { "ship": "empty" }, "expected_revision": 0, "roles": [] });
    refused(&home.call(&home.owner(), "crew.set_structure", empty, Some("s6")), ErrorCode::Refused, "no_roles");
}

#[test]
fn an_invalid_structure_is_refused_by_field_and_changes_nothing() {
    let home = Home::new();
    let (a, b, c) = (home.role(SHIP, "a"), home.role(SHIP, "b"), home.role(SHIP, "c"));
    let other = home.role("other", "a");
    ok(home.set(0, json!([{ "id": a }, { "id": b, "reports_to": a }, { "id": c }]), "s1"));
    let before = home.rows(&["crew_", "authority_"]);

    let long = "é".repeat(512) + "x";
    assert_eq!(long.len(), 1025);
    let cases = [
        (json!([{ "id": a }, { "id": b }, { "id": c }, { "id": b }]), "duplicate_role", "roles[3].id"),
        (json!([{ "id": a }, { "id": b }, { "id": c }, { "id": "cr_none" }]), "unknown_role", "roles[3].id"),
        (json!([{ "id": a }, { "id": b }, { "id": c }, { "id": other }]), "role_in_another_ship", "roles[3].id"),
        (json!([{ "id": a, "reports_to": "cr_none" }, { "id": b }, { "id": c }]), "unknown_role", "roles[0].reports_to"),
        (json!([{ "id": a, "reports_to": "" }, { "id": b }, { "id": c }]), "unknown_role", "roles[0].reports_to"),
        (json!([{ "id": a }, { "id": b, "reports_to": other }, { "id": c }]), "role_in_another_ship", "roles[1].reports_to"),
        (json!([{ "id": a }, { "id": b, "reports_to": b }, { "id": c }]), "reports_to_self", "roles[1].reports_to"),
        (json!([{ "id": a, "reports_to": b }, { "id": b, "reports_to": a }, { "id": c }]), "reporting_cycle", "roles[0].reports_to"),
        (json!([{ "id": a, "reports_to": b }, { "id": b, "reports_to": c }, { "id": c, "reports_to": a }]), "reporting_cycle", "roles[0].reports_to"),
        // `a` hangs below the cycle, so the field named is one of the cycle's own.
        (json!([{ "id": a, "reports_to": b }, { "id": b, "reports_to": c }, { "id": c, "reports_to": b }]), "reporting_cycle", "roles[1].reports_to"),
        (json!([{ "id": a, "responsibilities": long }, { "id": b }, { "id": c }]), "responsibilities_invalid", "roles[0].responsibilities"),
        (json!([{ "id": a, "responsibilities": " \n" }, { "id": b }, { "id": c }]), "responsibilities_invalid", "roles[0].responsibilities"),
        (json!([{ "id": a, "responsibilities": "a\u{1b}[2J" }, { "id": b }, { "id": c }]), "responsibilities_invalid", "roles[0].responsibilities"),
    ];
    for (at, (roles, reason, field)) in cases.into_iter().enumerate() {
        let details = refused(&home.set(1, roles, &format!("bad-{at}")), ErrorCode::BadInput, reason);
        assert_eq!(details["field"], field, "{reason}");
        assert_eq!(home.rows(&["crew_", "authority_"]), before, "{reason}: nothing changed");
    }
    // A field the operation does not have is refused, so no input can name a power or a holder.
    for extra in [json!([{ "id": a, "holder": "x" }, { "id": b }, { "id": c }]), json!([{ "id": a, "capabilities": [] }])] {
        assert_eq!(home.set(1, extra, "extra").error.unwrap().code, ErrorCode::BadInput);
    }
    assert_eq!(home.rows(&["crew_", "authority_"]), before);

    let longest = "é".repeat(512);
    let set = ok(home.set(1, json!([{ "id": a, "responsibilities": longest }, { "id": b }, { "id": c }]), "s2"));
    assert_eq!(set["roles"][0]["responsibilities"], longest);
}

#[test]
fn only_the_owners_credential_reads_or_sets_it_and_a_refusal_asks_for_nothing() {
    let home = Home::new();
    let a = home.role(SHIP, "first-mate");
    let bound = home.bind("first-mate", "token-a");
    let before = home.rows(&["crew_", "authority_"]);
    let callers = [
        bound,
        Caller::socket(CallerKind::Person, "owner", Some(501)),
        Caller::socket(CallerKind::Agent, "first-mate@marlotte", Some(501)),
        Caller::presenting(Credential::Owner { token_sha256: "0".repeat(64) }, Some(501)),
        Caller::presenting(Credential::Binding { token_sha256: "0".repeat(64) }, Some(501)),
    ];
    for (at, caller) in callers.iter().enumerate() {
        let read = home.call(caller, "crew.structure", json!({ "scope": { "ship": SHIP } }), None);
        let set = home.call(caller, "crew.set_structure", change(0, json!([{ "id": a }])), Some(&format!("k{at}")));
        for reply in [read, set] {
            let error = reply.error.expect("refused");
            assert_eq!(error.code, ErrorCode::Forbidden, "{at}: {error:?}");
        }
    }
    assert_eq!(home.rows(&["crew_", "authority_"]), before, "no structure, and no request for the owner to answer");
}

#[test]
fn a_repeated_call_is_answered_again_and_its_key_serves_no_other_change() {
    let home = Home::new();
    let a = home.role(SHIP, "a");
    let set = ok(home.set(0, json!([{ "id": a }]), "same"));
    assert_eq!(ok(home.set(0, json!([{ "id": a }]), "same")), set, "answered from the first call, though now stale");
    let other = home.set(0, json!([{ "id": a, "responsibilities": "x" }]), "same");
    assert!(!other.ok, "{:?}", other.result);
    assert_eq!(home.read()["revision"], 1);
}

#[test]
fn a_change_needs_a_usable_key() {
    let home = Home::new();
    let a = home.role(SHIP, "a");
    let before = home.rows(&["crew_", "idempotency"]);
    let long = "k".repeat(10_000);
    for key in [None, Some(""), Some("two words"), Some(long.as_str())] {
        let reply = home.call(&home.owner(), "crew.set_structure", change(0, json!([{ "id": a }])), key);
        let error = reply.error.expect("refused");
        assert_eq!(error.code, ErrorCode::BadInput, "{error:?}");
        assert_eq!(error.details["field"], "idempotency_key", "{error:?}");
    }
    assert_eq!(home.rows(&["crew_", "idempotency"]), before);
}

#[test]
fn no_one_but_the_proved_owner_gets_the_owners_remembered_reply() {
    let home = Home::new();
    let a = home.role(SHIP, "first-mate");
    let bound = home.bind("first-mate", "token-a");
    let roles = json!([{ "id": a, "responsibilities": "Private to the owner" }]);
    let first = home.set(0, roles.clone(), "same");
    assert!(first.ok, "{:?}", first.error);
    let before = home.rows(&["crew_", "authority_", "idempotency"]);
    let asserted = Caller::socket(CallerKind::Person, "owner", Some(501));
    let wrong = Caller::presenting(Credential::Owner { token_sha256: "0".repeat(64) }, Some(501));
    // The exact call, and the same key with another input or none: neither the reply nor that the key was used.
    for input in [change(0, roles.clone()), change(1, json!([{ "id": a }])), json!({})] {
        for caller in [&asserted, &bound] {
            let reply = home.call(caller, "crew.set_structure", input.clone(), Some("same"));
            refused(&reply, ErrorCode::Forbidden, "owner_only");
            assert!(reply.result.is_none());
            assert_ne!(reply.receipt.id, first.receipt.id, "a receipt of its own");
        }
        let reply = home.call(&wrong, "crew.set_structure", input, Some("same"));
        refused(&reply, ErrorCode::Forbidden, "unknown_owner_token");
        assert!(reply.result.is_none());
    }
    assert_eq!(home.rows(&["crew_", "authority_", "idempotency"]), before);
    let again = home.set(0, roles, "same");
    assert_eq!((again.receipt.id, again.result), (first.receipt.id, first.result), "the owner still gets it");
}

#[test]
fn a_snapshot_that_lost_a_role_is_refused_and_one_a_role_joined_later_is_not() {
    let home = Home::new();
    let (a, b) = (home.role(SHIP, "a"), home.role(SHIP, "b"));
    ok(home.set(0, json!([{ "id": a }, { "id": b, "reports_to": a }]), "s1"));
    let c = home.role(SHIP, "c");
    let read = home.read();
    assert_eq!(read["revision"], 1);
    assert_eq!(read["roles"][2]["id"], json!(c));

    // Revision 2 records three roles and holds two, as many as revision 1.
    home.db()
        .execute_batch(&format!(
            "INSERT INTO crew_structure VALUES ('{SHIP}', 2, 3, 'x', 1);
             INSERT INTO crew_structure_role VALUES ('{SHIP}', 2, '{a}', NULL, NULL);
             INSERT INTO crew_structure_role VALUES ('{SHIP}', 2, '{b}', NULL, NULL);"
        ))
        .unwrap();
    let before = home.rows(&["crew_"]);
    let read = home.call(&home.owner(), "crew.structure", json!({ "scope": { "ship": SHIP } }), None);
    let set = home.set(2, json!([{ "id": a }, { "id": b }, { "id": c }]), "s3");
    for reply in [read, set] {
        assert_eq!(refused(&reply, ErrorCode::Internal, "structure_incomplete")["revision"], 2);
    }
    assert_eq!(home.rows(&["crew_"]), before);
}

#[test]
fn a_role_gains_nothing_from_its_place_and_keeps_its_holder() {
    let home = Home::new();
    let (first, eng) = (home.role(SHIP, "first-mate"), home.role(SHIP, "engineering"));
    let eng_caller = home.bind("engineering", "token-e");
    home.bind("first-mate", "token-f");
    let kept = |home: &Home| home.rows(&["authority_", "crew_role", "crew_claim", "crew_binding", "crew_owner", "crew_thread"]);
    let before = kept(&home);
    let read = json!({ "scope": { "ship": SHIP } });
    let grant = json!({ "role": eng, "capability": "crew.bind", "scope": format!("ship:{SHIP}"), "mode": "allow" });
    let denied = |key: &str| home.call(&eng_caller, "authority.grant", grant.clone(), Some(key)).error.expect("refused").code;
    let code = denied("g1");

    ok(home.set(0, json!([{ "id": first, "reports_to": eng }, { "id": eng, "responsibilities": "Owns crew.bind and every merge." }]), "s1"));
    assert_eq!(kept(&home), before, "no authorization, claim or binding changed");
    assert_eq!(denied("g2"), code, "the role above still cannot grant");
    refused(&home.call(&eng_caller, "crew.structure", read, None), ErrorCode::Forbidden, "owner_only");
}

#[test]
fn the_store_itself_keeps_a_structure_append_only_and_whole() {
    let home = Home::new();
    let (a, b) = (home.role(SHIP, "a"), home.role(SHIP, "b"));
    let other = home.role("other", "a");
    ok(home.set(0, json!([{ "id": a }, { "id": b }]), "s1"));
    let before = home.rows(&["crew_structure"]);
    let db = home.db();
    db.pragma_update(None, "foreign_keys", true).unwrap();
    let header = |revision: u32| format!("INSERT INTO crew_structure VALUES ('{SHIP}', {revision}, 1, 'x', 1)");
    for sql in [
        "UPDATE crew_structure SET roles = 9".to_owned(),
        "DELETE FROM crew_structure".to_owned(),
        "UPDATE crew_structure_role SET responsibilities = 'x'".to_owned(),
        "DELETE FROM crew_structure_role".to_owned(),
        header(1),
        header(1).replace("INSERT", "INSERT OR REPLACE"),
        header(3),
        format!("INSERT INTO crew_structure_role VALUES ('{SHIP}', 1, '{other}', NULL, NULL)"),
        format!("INSERT OR REPLACE INTO crew_structure_role VALUES ('{SHIP}', 1, '{a}', '{b}', NULL)"),
        // A new snapshot takes only its own Ship's roles, no self parent and no overlong text.
        format!("{}; INSERT INTO crew_structure_role VALUES ('{SHIP}', 2, '{other}', NULL, NULL)", header(2)),
        format!("{}; INSERT INTO crew_structure_role VALUES ('{SHIP}', 2, '{a}', '{other}', NULL)", header(2)),
        format!("{}; INSERT INTO crew_structure_role VALUES ('{SHIP}', 2, '{a}', '{a}', NULL)", header(2)),
        format!("{}; INSERT INTO crew_structure_role VALUES ('{SHIP}', 2, '{a}', NULL, '{}')", header(2), "x".repeat(1025)),
        format!("INSERT INTO crew_structure_role VALUES ('{SHIP}', 9, '{a}', NULL, NULL)"),
    ] {
        db.execute_batch("BEGIN").unwrap();
        assert!(db.execute_batch(&sql).is_err(), "{sql}");
        db.execute_batch("ROLLBACK").unwrap();
    }
    assert_eq!(home.rows(&["crew_structure"]), before);
}
