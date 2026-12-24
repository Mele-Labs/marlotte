//! Crew registration through `dispatch` (crew-messaging plan §3.13, §3.14.9 steps 5 to 8): the owner token, the
//! binding credential and its live check, and `crew.roles`, `crew.register`, `crew.claim`, `crew.bind` and
//! `crew.release`. The R numbers are the plan's tests.
#![allow(unexpected_cfgs)]
#![cfg(crew_messaging)]

use std::fs;
use std::os::unix::fs::PermissionsExt;
use std::path::Path;
use std::sync::{Arc, Barrier};
use std::thread;
use std::time::Duration;

use marlotte_engine::api::{Call, Caller, CallerKind, Credential, ErrorCode, Reply};
use marlotte_engine::registry::sha256_hex;
use marlotte_engine::{Engine, ManualClock};
use rusqlite::Connection;
use serde_json::{json, Value};
use tempfile::TempDir;

const SHIP: &str = "marlotte";

fn home() -> (TempDir, Engine) {
    let dir = tempfile::tempdir().unwrap();
    let engine = Engine::open(dir.path()).unwrap();
    (dir, engine)
}

/// An Engine whose clock stands still at the start of a minute, for limits that are counted by the minute.
fn home_at_one_minute() -> (TempDir, Engine, Arc<ManualClock>) {
    let dir = tempfile::tempdir().unwrap();
    let clock = Arc::new(ManualClock::new(time::OffsetDateTime::from_unix_timestamp(1_800_000_000).unwrap()));
    let engine = Engine::open_with_clock(dir.path(), clock.clone()).unwrap();
    (dir, engine, clock)
}

fn owner_token(home: &Path) -> String {
    fs::read_to_string(home.join("private/owner.token")).unwrap()
}

fn owner(home: &Path) -> Caller {
    Caller::presenting(Credential::Owner { token_sha256: sha256_hex(owner_token(home).as_bytes()) }, Some(501))
}

fn holder(token: &str) -> Caller {
    Caller::presenting(Credential::Binding { token_sha256: sha256_hex(token.as_bytes()) }, Some(501))
}

/// Who calls with no credential, as today: an asserted caller.
fn asserted(kind: CallerKind, id: &str) -> Caller {
    Caller::socket(kind, id, Some(501))
}

fn call(engine: &Engine, caller: &Caller, op: &str, input: Value, key: Option<&str>) -> Reply {
    let mut call = Call::new(op, input);
    if let Some(key) = key {
        call = call.with_idempotency_key(key);
    }
    engine.dispatch(call, caller)
}

fn ok(reply: Reply) -> Value {
    assert!(reply.ok, "refused: {:?}", reply.error);
    reply.result.unwrap()
}

fn refused(reply: &Reply, code: ErrorCode, reason: Option<&str>) {
    let error = reply.error.as_ref().unwrap_or_else(|| panic!("not refused: {:?}", reply.result));
    assert_eq!(error.code, code, "{error:?}");
    assert!(reply.result.is_none());
    if let Some(reason) = reason {
        assert_eq!(error.details["reason"], json!(reason), "{error:?}");
    }
}

fn register(engine: &Engine, home: &Path, role: &str) -> String {
    let input = json!({ "scope": { "ship": SHIP }, "role": role, "title": "First mate" });
    ok(call(engine, &owner(home), "crew.register", input, Some(&format!("register-{role}"))))["role"]
        .as_str()
        .unwrap()
        .to_owned()
}

fn claim_input(role: &str, token: &str) -> Value {
    json!({
        "scope": { "ship": SHIP }, "role": role, "provider": "Anthropic", "harness": "Claude Code",
        "label": "Opus in wt-crewmsg", "token_sha256": sha256_hex(token.as_bytes()),
    })
}

/// A claim by a session with no credential; its claim id and code.
fn claim(engine: &Engine, role: &str, token: &str) -> (String, String) {
    let reply = call(engine, &asserted(CallerKind::Agent, "session"), "crew.claim", claim_input(role, token), Some(&format!("claim-{}", &sha256_hex(token.as_bytes())[..8])));
    let result = ok(reply);
    (result["claim"].as_str().unwrap().to_owned(), result["code"].as_str().unwrap().to_owned())
}

fn bind(engine: &Engine, home: &Path, claim: &str, code: &str, key: &str) -> Reply {
    call(engine, &owner(home), "crew.bind", json!({ "claim": claim, "code": code }), Some(key))
}

/// Registers `first-mate` and binds `token` to it.
fn bound(engine: &Engine, home: &Path, token: &str) -> Value {
    let (claim_id, code) = claim(engine, "first-mate", token);
    ok(bind(engine, home, &claim_id, &code, &format!("bind-{code}")))
}

fn post(engine: &Engine, caller: &Caller, key: &str) -> Reply {
    let input = json!({
        "voyage": "crew-test", "kind": "voyage", "level": "recorded",
        "body": { "title": "Crew test", "goal": "Prove the live check", "status": "open" },
    });
    call(engine, caller, "voyage.record", input, Some(key))
}

fn receipts(home: &Path, outcome: &str) -> Vec<Value> {
    let conn = Connection::open(home.join("fleet.sqlite")).unwrap();
    let mut stmt = conn.prepare("SELECT caller FROM receipts WHERE outcome = ?1 ORDER BY at, id").unwrap();
    let rows = stmt.query_map([outcome], |r| r.get::<_, String>(0)).unwrap();
    rows.map(|row| serde_json::from_str(&row.unwrap()).unwrap()).collect()
}

fn owner_row(home: &Path) -> Option<String> {
    let conn = Connection::open(home.join("fleet.sqlite")).unwrap();
    conn.query_row("SELECT token_sha256 FROM crew_owner", [], |r| r.get(0)).ok()
}

// ---- Step 5: the owner token ----

#[test]
fn r1_an_asserted_owner_never_holds_crew_roles_and_the_token_does() {
    let (dir, engine) = home();
    let input = json!({ "scope": { "ship": SHIP }, "role": "first-mate", "title": "First mate" });
    for caller in [asserted(CallerKind::Person, "owner"), asserted(CallerKind::Service, "owner")] {
        let reply = call(&engine, &caller, "crew.register", input.clone(), Some("r1"));
        refused(&reply, ErrorCode::Forbidden, None);
        assert!(reply.error.unwrap().message.contains("crew.roles"));
    }
    let forbidden = receipts(dir.path(), "forbidden");
    assert_eq!(forbidden.len(), 2, "each refusal leaves a receipt");
    assert!(forbidden.iter().all(|caller| caller.get("authenticated").is_none()));

    let reply = call(&engine, &owner(dir.path()), "crew.register", input, Some("r1"));
    assert!(reply.ok, "{:?}", reply.error);
    let caller = serde_json::to_value(&reply.receipt.caller).unwrap();
    assert_eq!((&caller["kind"], &caller["id"], &caller["authenticated"]), (&json!("person"), &json!("owner"), &json!(true)));

    // A token that is not the owner's proves nothing, whatever it claims to be.
    let stranger = Caller::presenting(Credential::Owner { token_sha256: sha256_hex(b"guess") }, Some(501));
    let reply = call(&engine, &stranger, "fleet.status", json!({}), None);
    refused(&reply, ErrorCode::Forbidden, Some("unknown_owner_token"));
    // Its receipt names no one: not the owner it failed to prove.
    let caller = serde_json::to_value(&reply.receipt.caller).unwrap();
    assert_eq!((&caller["kind"], &caller["id"]), (&json!("person"), &json!("unauthenticated")), "{caller}");
    assert_eq!(receipts(dir.path(), "forbidden").last().unwrap()["id"], json!("unauthenticated"));
}

#[test]
fn the_owner_token_is_the_owners_alone_and_matches_the_row() {
    let (dir, _engine) = home();
    let file = dir.path().join("private/owner.token");
    assert_eq!(fs::metadata(&file).unwrap().permissions().mode() & 0o777, 0o600);
    let token = owner_token(dir.path());
    assert_eq!(token.len(), 64);
    assert!(token.bytes().all(|b| b.is_ascii_hexdigit()));
    assert_eq!(owner_row(dir.path()), Some(sha256_hex(token.as_bytes())));
    let leftovers: Vec<_> = fs::read_dir(dir.path().join("private"))
        .unwrap()
        .map(|e| e.unwrap().file_name().into_string().unwrap())
        .filter(|name| name.starts_with("owner.token."))
        .collect();
    assert!(leftovers.is_empty(), "{leftovers:?}");
}

#[test]
fn r10_a_start_that_stopped_before_the_token_was_written_replaces_the_row_once() {
    let dir = tempfile::tempdir().unwrap();
    drop(Engine::open(dir.path()).unwrap());
    let old = owner_token(dir.path());
    // The migration committed the row, and the start stopped before owner.token was written.
    fs::remove_file(dir.path().join("private/owner.token")).unwrap();

    let engine = Engine::open(dir.path()).unwrap();
    let new = owner_token(dir.path());
    assert_ne!(new, old);
    assert_eq!(owner_row(dir.path()), Some(sha256_hex(new.as_bytes())));
    let stale = Caller::presenting(Credential::Owner { token_sha256: sha256_hex(old.as_bytes()) }, Some(501));
    refused(&call(&engine, &stale, "crew.roles", json!({}), None), ErrorCode::Forbidden, Some("unknown_owner_token"));
    assert!(call(&engine, &owner(dir.path()), "crew.roles", json!({}), None).ok);
    drop(engine);

    // A start with the row and the file agreeing changes neither.
    drop(Engine::open(dir.path()).unwrap());
    assert_eq!(owner_token(dir.path()), new, "replaced once");
    assert_eq!(owner_row(dir.path()), Some(sha256_hex(new.as_bytes())));
}

#[test]
fn r10_a_token_file_the_row_does_not_match_is_replaced() {
    let dir = tempfile::tempdir().unwrap();
    drop(Engine::open(dir.path()).unwrap());
    let old = owner_token(dir.path());
    fs::write(dir.path().join("private/owner.token"), "0".repeat(64)).unwrap();

    let engine = Engine::open(dir.path()).unwrap();
    let new = owner_token(dir.path());
    assert!(new != old && new != "0".repeat(64));
    for token in [old, "0".repeat(64)] {
        let stale = Caller::presenting(Credential::Owner { token_sha256: sha256_hex(token.as_bytes()) }, Some(501));
        refused(&call(&engine, &stale, "crew.roles", json!({}), None), ErrorCode::Forbidden, Some("unknown_owner_token"));
    }
    assert!(call(&engine, &owner(dir.path()), "crew.roles", json!({}), None).ok);
}

#[test]
fn s4_a_store_upgraded_before_the_owner_row_existed_gets_one_on_its_next_start() {
    let dir = tempfile::tempdir().unwrap();
    drop(Engine::open(dir.path()).unwrap());
    // A store taken to schema 5 by a build that wrote no owner: no row, no file.
    Connection::open(dir.path().join("fleet.sqlite")).unwrap().execute("DELETE FROM crew_owner", []).unwrap();
    fs::remove_file(dir.path().join("private/owner.token")).unwrap();
    assert_eq!(owner_row(dir.path()), None);

    let engine = Engine::open(dir.path()).unwrap();
    let token = owner_token(dir.path());
    assert_eq!(owner_row(dir.path()), Some(sha256_hex(token.as_bytes())), "never left without an owner");
    register(&engine, dir.path(), "first-mate");

    // The row without its file is the same fault from the other side: a new token, the row replaced.
    drop(engine);
    Connection::open(dir.path().join("fleet.sqlite")).unwrap().execute("DELETE FROM crew_owner", []).unwrap();
    drop(Engine::open(dir.path()).unwrap());
    let again = owner_token(dir.path());
    assert_ne!(again, token, "a file the store no longer vouches for is not trusted");
    assert_eq!(owner_row(dir.path()), Some(sha256_hex(again.as_bytes())));
}

/// What each start that replaced the owner token left: the kept rows' reasons, and the events' data.
fn replacements(home: &Path) -> (Vec<String>, Vec<Value>) {
    let conn = Connection::open(home.join("fleet.sqlite")).unwrap();
    let mut stmt = conn.prepare("SELECT reason FROM crew_owner_replaced ORDER BY rowid").unwrap();
    let kept = stmt.query_map([], |r| r.get(0)).unwrap().map(Result::unwrap).collect();
    let mut stmt = conn.prepare("SELECT data FROM events WHERE type = 'crew.owner_replaced' ORDER BY seq").unwrap();
    let events = stmt
        .query_map([], |r| r.get::<_, String>(0))
        .unwrap()
        .map(|data| serde_json::from_str(&data.unwrap()).unwrap())
        .collect();
    (kept, events)
}

#[test]
fn s4_a_token_file_an_editor_gave_a_trailing_newline_is_still_the_owners() {
    let dir = tempfile::tempdir().unwrap();
    drop(Engine::open(dir.path()).unwrap());
    let token = owner_token(dir.path());
    fs::write(dir.path().join("private/owner.token"), format!("{token}\n")).unwrap();

    let engine = Engine::open(dir.path()).unwrap();
    // Compared without printing: a failure must not show a token.
    assert!(owner_token(dir.path()) == format!("{token}\n"), "the file is left as it is");
    assert!(owner_row(dir.path()) == Some(sha256_hex(token.as_bytes())), "not replaced");
    // A client trims what it reads, as the header path does.
    let trimmed = Caller::presenting(Credential::Owner { token_sha256: sha256_hex(token.as_bytes()) }, Some(501));
    assert!(call(&engine, &trimmed, "crew.roles", json!({}), None).ok);
    assert_eq!(replacements(dir.path()), (vec![], vec![]), "nothing replaced, nothing recorded");
}

#[test]
fn s4_every_replacement_of_the_owner_token_is_kept_with_its_time_and_reason_and_announced() {
    let dir = tempfile::tempdir().unwrap();
    drop(Engine::open(dir.path()).unwrap());
    assert_eq!(replacements(dir.path()), (vec![], vec![]), "the first token is made, not replaced");

    // The file lost, a different file, then the row lost.
    fs::remove_file(dir.path().join("private/owner.token")).unwrap();
    drop(Engine::open(dir.path()).unwrap());
    fs::write(dir.path().join("private/owner.token"), "0".repeat(64)).unwrap();
    drop(Engine::open(dir.path()).unwrap());
    Connection::open(dir.path().join("fleet.sqlite")).unwrap().execute("DELETE FROM crew_owner", []).unwrap();
    drop(Engine::open(dir.path()).unwrap());
    // A start where they agree records nothing.
    drop(Engine::open(dir.path()).unwrap());

    let (kept, events) = replacements(dir.path());
    assert_eq!(kept, ["no_file", "mismatch", "no_row"]);
    assert_eq!(events, [json!({ "reason": "no_file" }), json!({ "reason": "mismatch" }), json!({ "reason": "no_row" })]);
    let conn = Connection::open(dir.path().join("fleet.sqlite")).unwrap();
    let times: Vec<i64> = conn
        .prepare("SELECT at FROM crew_owner_replaced")
        .unwrap()
        .query_map([], |r| r.get(0))
        .unwrap()
        .map(Result::unwrap)
        .collect();
    assert!(times.iter().all(|at| *at > 1_700_000_000), "{times:?}");
    // Kept: the store refuses to change or remove them.
    assert!(conn.execute("DELETE FROM crew_owner_replaced", []).is_err());
    assert!(conn.execute("UPDATE crew_owner_replaced SET reason = 'mismatch'", []).is_err());
    // No token or hash in what is kept.
    let token = owner_token(dir.path());
    let dumped: String = conn
        .query_row("SELECT group_concat(at || reason) FROM crew_owner_replaced", [], |r| r.get(0))
        .unwrap();
    assert!(!dumped.contains(&token) && !dumped.contains(&sha256_hex(token.as_bytes())[..16]));
}

#[test]
fn a_home_where_the_token_cannot_be_written_does_not_open() {
    let dir = tempfile::tempdir().unwrap();
    drop(Engine::open(dir.path()).unwrap());
    fs::remove_file(dir.path().join("private/owner.token")).unwrap();
    // A folder where the file belongs: the rename fails, so the Engine refuses to open rather than run owner-less.
    fs::create_dir(dir.path().join("private/owner.token")).unwrap();
    fs::write(dir.path().join("private/owner.token/keep"), "x").unwrap();
    let error = Engine::open(dir.path()).err().expect("opened without an owner token");
    assert_eq!(error.code, ErrorCode::Internal);
    assert!(error.message.contains("owner.token"), "{}", error.message);
}

// ---- Step 6: crew.register and crew.roles ----

#[test]
fn r15_roles_are_slugs_registered_once_and_the_presets_are_seven() {
    let (dir, engine) = home();
    let o = owner(dir.path());
    for (name, role) in [("upper", "First-Mate"), ("space", "first mate"), ("edge", "-mate"), ("end", "mate-"), ("empty", ""), ("long", &"a".repeat(65))] {
        let input = json!({ "scope": { "ship": SHIP }, "role": role, "title": "Mate" });
        let reply = call(&engine, &o, "crew.register", input, Some(name));
        refused(&reply, ErrorCode::BadInput, None);
        assert_eq!(reply.error.unwrap().details["field"], json!("role"), "{name}");
    }
    let bad_ship = json!({ "scope": { "ship": "Marlotte" }, "role": "first-mate", "title": "Mate" });
    refused(&call(&engine, &o, "crew.register", bad_ship, Some("ship")), ErrorCode::BadInput, None);
    let bad_title = json!({ "scope": { "ship": SHIP }, "role": "first-mate", "title": "two\nlines" });
    refused(&call(&engine, &o, "crew.register", bad_title, Some("title")), ErrorCode::BadInput, None);

    let id = register(&engine, dir.path(), "first-mate");
    assert!(id.starts_with("cr_"));
    let again = json!({ "scope": { "ship": SHIP }, "role": "first-mate", "title": "Another" });
    refused(&call(&engine, &o, "crew.register", again, Some("again")), ErrorCode::Refused, Some("role_exists"));

    let listed = ok(call(&engine, &asserted(CallerKind::Agent, "anyone"), "crew.roles", json!({ "presets": true }), None));
    let presets: Vec<&str> = listed["presets"].as_array().unwrap().iter().map(|p| p["name"].as_str().unwrap()).collect();
    assert_eq!(presets, ["first-mate", "navigator", "bosun", "carpenter", "lookout", "surveyor", "quartermaster"]);
    let roles = listed["roles"].as_array().unwrap();
    assert_eq!(roles.len(), 1);
    assert_eq!((&roles[0]["role"]["id"], &roles[0]["name"], &roles[0]["ship"]), (&json!(id), &json!("first-mate"), &json!(SHIP)));
    assert!(roles[0].get("holder").is_none());
    let other_ship = ok(call(&engine, &o, "crew.roles", json!({ "scope": { "ship": "elsewhere" } }), None));
    assert_eq!(other_ship, json!({ "roles": [] }));
}

// ---- Step 7: claim, bind and release ----

#[test]
fn r3_a_claim_or_bind_for_what_was_never_registered_is_not_found() {
    let (dir, engine) = home();
    let reply = call(&engine, &asserted(CallerKind::Agent, "s"), "crew.claim", claim_input("navigator", "t1"), Some("k"));
    refused(&reply, ErrorCode::NotFound, None);
    refused(&bind(&engine, dir.path(), "cl_01NOTHING", "0000-0000", "b"), ErrorCode::NotFound, None);
}

#[test]
fn r2_a_wrong_code_is_refused_and_the_claim_stays_pending() {
    let (dir, engine) = home();
    register(&engine, dir.path(), "first-mate");
    let (claim_id, code) = claim(&engine, "first-mate", "token-a");
    let expected = sha256_hex(b"token-a")[..8].to_ascii_uppercase();
    assert_eq!(code, format!("{}-{}", &expected[..4], &expected[4..]));

    refused(&bind(&engine, dir.path(), &claim_id, "0000-0000", "wrong"), ErrorCode::Refused, Some("code_mismatch"));
    let roles = ok(call(&engine, &owner(dir.path()), "crew.roles", json!({}), None));
    let claims = roles["roles"][0]["claims"].as_array().unwrap();
    assert_eq!((claims.len(), &claims[0]["claim"], &claims[0]["code"]), (1, &json!(claim_id), &json!(code)));
    assert!(roles["roles"][0].get("holder").is_none());

    // The code is read without its dash and in either case.
    let bound = ok(bind(&engine, dir.path(), &claim_id, &code.replace('-', "").to_lowercase(), "right"));
    assert_eq!(bound["epoch"], 1);
    assert!(bound.get("replaced").is_none());
}

/// Review F2: a pending claim's code is the owner's check, so crew.roles shows it to the owner only. A binding, an
/// asserted session and an unauthenticated reader see the claim without its code.
#[test]
fn a_pending_claims_code_is_shown_to_the_owner_only() {
    let (dir, engine) = home();
    register(&engine, dir.path(), "first-mate");
    bound(&engine, dir.path(), "token-held");
    let (claim_id, code) = claim(&engine, "first-mate", "token-pending");
    let claims = |caller: &Caller| ok(call(&engine, caller, "crew.roles", json!({}), None))["roles"][0]["claims"].clone();

    let mine = claims(&owner(dir.path()));
    assert_eq!((&mine[0]["claim"], &mine[0]["code"]), (&json!(claim_id), &json!(code)));
    for caller in [
        holder("token-held"),
        asserted(CallerKind::Agent, "session"),
        Caller::socket(CallerKind::Service, "app:observer", Some(501)),
    ] {
        let theirs = claims(&caller);
        assert_eq!(theirs.as_array().unwrap().len(), 1, "{caller:?} still sees that a claim waits");
        assert_eq!(theirs[0]["claim"], json!(claim_id));
        assert!(theirs[0].get("code").is_none(), "{caller:?} was shown the code: {theirs}");
    }
}

#[test]
fn a_session_with_no_credential_cannot_bind_and_a_token_is_claimed_once() {
    let (dir, engine) = home();
    register(&engine, dir.path(), "first-mate");
    let (claim_id, code) = claim(&engine, "first-mate", "token-a");
    let input = json!({ "claim": claim_id, "code": code });
    refused(&call(&engine, &asserted(CallerKind::Person, "owner"), "crew.bind", input, Some("b")), ErrorCode::Forbidden, None);
    let again = call(&engine, &asserted(CallerKind::Agent, "s"), "crew.claim", claim_input("first-mate", "token-a"), Some("again"));
    refused(&again, ErrorCode::Refused, Some("token_used"));
    let not_hex = json!({ "scope": { "ship": SHIP }, "role": "first-mate", "provider": "p", "harness": "h", "label": "l", "token_sha256": "token-a" });
    refused(&call(&engine, &asserted(CallerKind::Agent, "s"), "crew.claim", not_hex, Some("hex")), ErrorCode::BadInput, None);
}

#[test]
fn r4_r5_a_bind_ends_the_old_binding_and_its_token_in_the_same_commit() {
    let (dir, engine) = home();
    register(&engine, dir.path(), "first-mate");
    let first = bound(&engine, dir.path(), "token-a");
    assert_eq!(first["epoch"], 1);
    let a = holder("token-a");
    assert!(post(&engine, &a, "a-1").ok, "a live binding writes to the journal");
    refused(&call(&engine, &a, "reports.create", json!({}), Some("r")), ErrorCode::Forbidden, None);
    // A-011: First mate holds `crew.roles` by default, so its register gets past the gate to the input check.
    refused(&call(&engine, &a, "crew.register", json!({}), Some("x")), ErrorCode::BadInput, None);

    // A newer claim expires the older pending one, so binding the older is stale.
    let (stale_claim, stale_code) = claim(&engine, "first-mate", "token-b");
    let (claim_id, code) = claim(&engine, "first-mate", "token-c");
    refused(&bind(&engine, dir.path(), &stale_claim, &stale_code, "stale"), ErrorCode::Refused, Some("stale_epoch"));

    let second = ok(bind(&engine, dir.path(), &claim_id, &code, "replace"));
    assert_eq!((&second["epoch"], &second["replaced"]), (&json!(2), &first["binding"]));
    let ended = post(&engine, &a, "a-2");
    refused(&ended, ErrorCode::Forbidden, Some("binding_ended"));
    assert!(post(&engine, &holder("token-c"), "c-1").ok);
    refused(&bind(&engine, dir.path(), &claim_id, &code, "rebind"), ErrorCode::Refused, Some("stale_epoch"));

    let roles = ok(call(&engine, &owner(dir.path()), "crew.roles", json!({}), None));
    let shown = &roles["roles"][0];
    assert_eq!((&shown["holder"]["binding"], &shown["holder"]["epoch"]), (&second["binding"], &json!(2)));
    assert_eq!(shown["claims"], json!([]));
    let conn = Connection::open(dir.path().join("fleet.sqlite")).unwrap();
    let reasons: Vec<(u32, Option<String>)> = conn
        .prepare("SELECT epoch, end_reason FROM crew_binding ORDER BY epoch")
        .unwrap()
        .query_map([], |r| Ok((r.get(0)?, r.get(1)?)))
        .unwrap()
        .map(Result::unwrap)
        .collect();
    assert_eq!(reasons, [(1, Some("replaced".to_owned())), (2, None)]);
}

#[test]
fn r4_two_owners_binding_at_once_make_one_binding_and_the_loser_is_stale() {
    let dir = tempfile::tempdir().unwrap();
    let engine = Engine::open(dir.path()).unwrap();
    register(&engine, dir.path(), "first-mate");
    let (claim_id, code) = claim(&engine, "first-mate", "token-a");
    let barrier = Arc::new(Barrier::new(2));
    let binders: Vec<_> = ["one", "two"]
        .into_iter()
        .map(|key| {
            let (path, barrier, claim_id, code) = (dir.path().to_owned(), barrier.clone(), claim_id.clone(), code.clone());
            thread::spawn(move || {
                // Each its own Engine, so its own connection to the store.
                let engine = Engine::open(&path).unwrap();
                barrier.wait();
                bind(&engine, &path, &claim_id, &code, key)
            })
        })
        .collect();
    let replies: Vec<Reply> = binders.into_iter().map(|b| b.join().unwrap()).collect();
    let won: Vec<_> = replies.iter().filter(|r| r.ok).collect();
    let lost: Vec<_> = replies.iter().filter(|r| !r.ok).collect();
    assert_eq!((won.len(), lost.len()), (1, 1), "{replies:?}");
    refused(lost[0], ErrorCode::Refused, Some("stale_epoch"));
    let count: i64 = Connection::open(dir.path().join("fleet.sqlite"))
        .unwrap()
        .query_row("SELECT count(*) FROM crew_binding", [], |r| r.get(0))
        .unwrap();
    assert_eq!(count, 1);
}

#[test]
fn r7_a_replayed_call_gets_its_first_reply_and_a_reused_key_is_refused() {
    let (dir, engine) = home();
    register(&engine, dir.path(), "first-mate");
    let session = asserted(CallerKind::Agent, "session");
    let first = call(&engine, &session, "crew.claim", claim_input("first-mate", "token-a"), Some("claim"));
    let replay = call(&engine, &session, "crew.claim", claim_input("first-mate", "token-a"), Some("claim"));
    assert!(first.ok);
    assert_eq!((replay.receipt.id.as_str(), &replay.result), (first.receipt.id.as_str(), &first.result));
    let other = call(&engine, &session, "crew.claim", claim_input("first-mate", "token-b"), Some("claim"));
    refused(&other, ErrorCode::Refused, Some("idempotency_key_reused"));

    let result = first.result.unwrap();
    let (claim_id, code) = (result["claim"].as_str().unwrap(), result["code"].as_str().unwrap());
    let bound = bind(&engine, dir.path(), claim_id, code, "bind");
    let again = bind(&engine, dir.path(), claim_id, code, "bind");
    assert!(bound.ok);
    assert_eq!((again.receipt.id.as_str(), &again.result), (bound.receipt.id.as_str(), &bound.result));
    refused(&bind(&engine, dir.path(), claim_id, "0000-0000", "bind"), ErrorCode::Refused, Some("idempotency_key_reused"));

    // A binding's keys are its own: an asserted caller naming the binding's id never gets its replies.
    let binding = bound.result.unwrap()["binding"].as_str().unwrap().to_owned();
    let a = holder("token-a");
    let posted = post(&engine, &a, "shared");
    assert!(posted.ok);
    let impostor = asserted(CallerKind::Agent, &binding);
    let theirs = post(&engine, &impostor, "shared");
    assert_ne!(theirs.receipt.id, posted.receipt.id);
}

#[test]
fn a_binding_is_released_by_its_holder_or_the_owner_once() {
    let (dir, engine) = home();
    register(&engine, dir.path(), "first-mate");
    let binding = bound(&engine, dir.path(), "token-a")["binding"].as_str().unwrap().to_owned();
    let release = json!({ "binding": binding, "reason": "Done for the day" });
    for stranger in [asserted(CallerKind::Person, "owner"), asserted(CallerKind::Agent, "first-mate@marlotte")] {
        refused(&call(&engine, &stranger, "crew.release", release.clone(), Some("r")), ErrorCode::Forbidden, None);
    }
    let released = ok(call(&engine, &holder("token-a"), "crew.release", release.clone(), Some("r")));
    assert_eq!(released["binding"], json!(binding));
    refused(&post(&engine, &holder("token-a"), "after"), ErrorCode::Forbidden, Some("binding_ended"));
    refused(&call(&engine, &owner(dir.path()), "crew.release", release, Some("r2")), ErrorCode::Refused, Some("binding_ended"));

    // The owner can release a binding it did not hold.
    let next = bound(&engine, dir.path(), "token-b");
    assert_eq!((&next["epoch"], next.get("replaced")), (&json!(2), None));
    let release = json!({ "binding": next["binding"], "reason": "Reassigned" });
    assert!(call(&engine, &owner(dir.path()), "crew.release", release, Some("r3")).ok);

    let page = ok(call(&engine, &owner(dir.path()), "events.since", json!({}), None));
    let kinds: Vec<&str> = page["events"].as_array().unwrap().iter().map(|e| e["type"].as_str().unwrap()).collect();
    // Each claim is also an A-011 `bind` request, closed allowed by the bind.
    let round = ["crew.claimed", "authority.requested", "authority.request_closed", "crew.bound", "crew.released"];
    assert_eq!(kinds, [round, round].concat());
}

#[test]
fn r8_no_token_is_kept_in_the_store_receipts_or_events() {
    let (dir, engine) = home();
    register(&engine, dir.path(), "first-mate");
    let tokens = ["token-alpha-7f3a", "token-bravo-91c2"];
    bound(&engine, dir.path(), tokens[0]);
    assert!(post(&engine, &holder(tokens[0]), "p").ok);
    bound(&engine, dir.path(), tokens[1]);
    refused(&post(&engine, &holder(tokens[0]), "q"), ErrorCode::Forbidden, Some("binding_ended"));
    refused(&post(&engine, &holder("token-unknown-x"), "q"), ErrorCode::Forbidden, Some("unknown_binding"));
    let owner_token = owner_token(dir.path());
    drop(engine);

    for entry in fs::read_dir(dir.path()).unwrap() {
        let path = entry.unwrap().path();
        if path.is_dir() || path.file_name().unwrap() == "owner.token" {
            continue;
        }
        let bytes = fs::read(&path).unwrap();
        for token in tokens.iter().copied().chain(["token-unknown-x", owner_token.as_str()]) {
            assert!(!bytes.windows(token.len()).any(|w| w == token.as_bytes()), "{token} in {}", path.display());
        }
    }
}

// ---- Step 8: the binding credential and its live check ----

#[test]
fn r6_an_unknown_token_is_refused_with_a_bounded_number_of_receipts() {
    let (dir, engine, _) = home_at_one_minute();
    for n in 0..12 {
        let reply = call(&engine, &holder("random-token"), "fleet.status", json!({}), None);
        refused(&reply, ErrorCode::Forbidden, Some("unknown_binding"));
        if n >= 5 {
            let error = reply.error.as_ref().unwrap();
            assert_eq!(error.details["receipt"], json!("not kept: capped at 5 refusals a minute for this token"));
            // Past the cap no receipt is stored, so the reply names none.
            assert_eq!(reply.receipt.id, "", "no id for a receipt that was not kept");
            assert!(serde_json::to_value(&reply).unwrap()["receipt"].get("id").is_none());
            assert_eq!(reply.receipt.outcome, "forbidden");
        } else {
            assert!(reply.receipt.id.starts_with("rc_"));
        }
    }
    assert_eq!(receipts(dir.path(), "forbidden").len(), 5, "five a minute for one token");

    // Each token has its own count, under one cap for all unknown binding tokens.
    for n in 0..80 {
        let reply = call(&engine, &holder(&format!("t{n}")), "fleet.status", json!({}), None);
        refused(&reply, ErrorCode::Forbidden, None);
        if n >= 55 {
            let error = reply.error.unwrap();
            assert_eq!(error.details["receipt"], json!("not kept: capped at 60 unknown_binding refusals a minute"));
        }
    }
    assert_eq!(receipts(dir.path(), "forbidden").len(), 60, "sixty a minute in all");
}

/// The bound is on the store, by the clock's minute: two floods either side of its turn each fill one minute's cap.
#[test]
fn r6_two_floods_either_side_of_a_minutes_turn_keep_a_minutes_receipts_each() {
    let (dir, engine, clock) = home_at_one_minute();
    let flood = |name: &str| {
        for n in 0..80 {
            let reply = call(&engine, &holder(&format!("{name}-{n}")), "fleet.status", json!({}), None);
            refused(&reply, ErrorCode::Forbidden, Some("unknown_binding"));
        }
        receipts(dir.path(), "forbidden").len()
    };
    clock.advance(time::Duration::seconds(59));
    assert_eq!(flood("before"), 60);
    clock.advance(time::Duration::seconds(1));
    assert_eq!(flood("after"), 120);
    assert_eq!(flood("more"), 120, "and no more in that minute");
}

#[test]
fn r6_a_flood_of_unknown_tokens_leaves_room_for_a_replaced_holder_and_a_wrong_owner_token() {
    let (dir, engine, _) = home_at_one_minute();
    register(&engine, dir.path(), "first-mate");
    bound(&engine, dir.path(), "token-a");
    bound(&engine, dir.path(), "token-b");
    for n in 0..100 {
        call(&engine, &holder(&format!("junk-{n}")), "fleet.status", json!({}), None);
    }
    assert_eq!(receipts(dir.path(), "forbidden").len(), 60, "the unknown tokens' cap is full");

    // The replaced holder's refusal is the receipt it reconciles by, so it is kept.
    let reply = post(&engine, &holder("token-a"), "after-flood");
    refused(&reply, ErrorCode::Forbidden, Some("binding_ended"));
    assert!(reply.receipt.id.starts_with("rc_") && reply.error.as_ref().unwrap().details.get("receipt").is_none());
    let kept: i64 = Connection::open(dir.path().join("fleet.sqlite"))
        .unwrap()
        .query_row("SELECT count(*) FROM receipts WHERE id = ?1", [&reply.receipt.id], |r| r.get(0))
        .unwrap();
    assert_eq!(kept, 1);

    // So is a wrong owner token's.
    let wrong = Caller::presenting(Credential::Owner { token_sha256: sha256_hex(b"not the owner") }, Some(501));
    let reply = call(&engine, &wrong, "crew.roles", json!({}), None);
    refused(&reply, ErrorCode::Forbidden, Some("unknown_owner_token"));
    assert!(reply.receipt.id.starts_with("rc_"));
    assert_eq!(receipts(dir.path(), "forbidden").len(), 62);
}

/// The race left to the store: either may take the writer first. Whichever did, the outcome matches the order the
/// two commits landed in. The order where the bind lands between this call's resolve and its write is forced in
/// `engine::tests::r13_a_bind_that_lands_between_resolve_and_the_write_is_caught_in_the_transaction`.
/// S5 (applying plan C1 to existing operations, crew build only): once a role is registered in a Ship, an asserted
/// caller can no longer use its name there; only a binding speaks for it. Other asserted callers work as before.
#[test]
fn s5_an_asserted_caller_cannot_use_a_registered_roles_name_and_is_told_to_claim_and_bind() {
    let (dir, engine) = home();
    let impostor = asserted(CallerKind::Agent, "first-mate@marlotte");
    // Before the role exists, the name is just an asserted id, as today.
    assert!(post(&engine, &impostor, "before").ok);

    register(&engine, dir.path(), "first-mate");
    for (op, input, key) in [
        (
            "voyage.record",
            json!({
                "voyage": "crew-test", "kind": "voyage", "level": "recorded",
                "body": { "title": "Crew test", "goal": "Prove the live check", "status": "open" },
            }),
            Some("after"),
        ),
        ("voyage.list", json!({}), None),
        ("events.since", json!({}), None),
    ] {
        let reply = call(&engine, &impostor, op, input, key);
        refused(&reply, ErrorCode::Forbidden, Some("role_registered"));
        let message = &reply.error.as_ref().unwrap().message;
        assert!(message.contains("first-mate") && message.contains("crew.claim") && message.contains("bind"), "{message}");
        assert!(reply.receipt.id.starts_with("rc_"), "the refusal is receipted");
    }
    // Every kind: the role's name is what is refused, not the kind.
    let person = asserted(CallerKind::Person, "first-mate@marlotte");
    refused(&call(&engine, &person, "voyage.list", json!({}), None), ErrorCode::Forbidden, Some("role_registered"));
    // In any case.
    for id in ["First-Mate@marlotte", "first-mate@Marlotte"] {
        refused(&call(&engine, &asserted(CallerKind::Agent, id), "voyage.list", json!({}), None), ErrorCode::Forbidden, Some("role_registered"));
    }

    // The way in still works: list the roles, claim, and once bound, the binding speaks for the role.
    assert!(call(&engine, &impostor, "crew.roles", json!({}), None).ok);
    let (claim_id, code) = {
        let reply = call(&engine, &impostor, "crew.claim", claim_input("first-mate", "token-a"), Some("claim"));
        let result = ok(reply);
        (result["claim"].as_str().unwrap().to_owned(), result["code"].as_str().unwrap().to_owned())
    };
    ok(bind(&engine, dir.path(), &claim_id, &code, "bind"));
    assert!(post(&engine, &holder("token-a"), "held").ok);

    // Unregistered names, another Ship's, and ids with no Ship keep working.
    for id in ["navigator@marlotte", "first-mate@other-ship", "session", "first-mate"] {
        assert!(post(&engine, &asserted(CallerKind::Agent, id), &format!("free-{id}")).ok, "{id}");
    }
    let rows = receipts(dir.path(), "forbidden");
    assert_eq!(rows.len(), 6, "{rows:?}");
}

#[test]
fn r13_a_call_racing_the_bind_that_replaces_it_lands_whole_or_not_at_all() {
    for round in 0..4 {
        let dir = tempfile::tempdir().unwrap();
        let engine = Engine::open(dir.path()).unwrap();
        register(&engine, dir.path(), "first-mate");
        bound(&engine, dir.path(), "token-a");
        let (claim_id, code) = claim(&engine, "first-mate", "token-b");
        drop(engine);

        // Hold the writer so both calls read the binding live and then wait for the store.
        let gate = Connection::open(dir.path().join("fleet.sqlite")).unwrap();
        gate.execute_batch("BEGIN IMMEDIATE").unwrap();
        let path = dir.path().to_owned();
        let poster = {
            let path = path.clone();
            thread::spawn(move || post(&Engine::open(&path).unwrap(), &holder("token-a"), "racing"))
        };
        let binder = thread::spawn(move || bind(&Engine::open(&path).unwrap(), &path, &claim_id, &code, "replace"));
        thread::sleep(Duration::from_millis(150 + 50 * round));
        gate.execute_batch("COMMIT").unwrap();
        let posted = poster.join().unwrap();
        let bound = binder.join().unwrap();
        assert!(bound.ok);

        // The two receipts in the order their commits landed.
        let mut stmt = gate.prepare("SELECT op, outcome FROM receipts WHERE id IN (?1, ?2) ORDER BY rowid").unwrap();
        let order: Vec<(String, String)> = stmt
            .query_map([&posted.receipt.id, &bound.receipt.id], |r| Ok((r.get(0)?, r.get(1)?)))
            .unwrap()
            .map(Result::unwrap)
            .collect();
        let order: Vec<(&str, &str)> = order.iter().map(|(op, outcome)| (op.as_str(), outcome.as_str())).collect();
        let entries: i64 = gate.query_row("SELECT count(*) FROM voyage_entries", [], |r| r.get(0)).unwrap();
        if posted.ok {
            assert_eq!(order, [("voyage.record", "ok"), ("crew.bind", "ok")], "round {round}: committed before the bind");
            assert_eq!(entries, 1, "round {round}");
        } else {
            refused(&posted, ErrorCode::Forbidden, Some("binding_ended"));
            assert_eq!(order, [("crew.bind", "ok"), ("voyage.record", "forbidden")], "round {round}: refused after the bind");
            assert_eq!(entries, 0, "round {round}");
            let caller = serde_json::to_value(&posted.receipt.caller).unwrap();
            assert_eq!((&caller["epoch"], &caller["key_sha256"]), (&json!(1), &json!(sha256_hex(b"racing"))));
        }
    }
}

#[test]
fn r14_an_ended_token_is_refused_on_every_operation_and_a_claim_needs_none() {
    let (dir, engine) = home();
    register(&engine, dir.path(), "first-mate");
    bound(&engine, dir.path(), "token-a");
    bound(&engine, dir.path(), "token-b");
    let catalogue = ok(call(&engine, &asserted(CallerKind::Person, "owner"), "catalogue.list", json!({}), None));
    for op in catalogue["operations"].as_array().unwrap() {
        let mut c = Call::new(op["name"].as_str().unwrap(), json!({})).with_idempotency_key("old");
        c.v = op["v"].as_u64().map(|v| v as u32);
        let reply = engine.dispatch(c, &holder("token-a"));
        refused(&reply, ErrorCode::Forbidden, Some("binding_ended"));
    }
    let (claim_id, _) = claim(&engine, "first-mate", "token-c");
    assert!(claim_id.starts_with("cl_"));
}

#[test]
fn already_current_stores_finish_the_private_move_on_upgrade_or_open() {
    for explicit in [true, false] {
        let (dir, engine) = home();
        drop(engine);
        let home = dir.path();
        let private = home.join("private/owner.token");
        let legacy = home.join("owner.token");
        let original = owner_row(home);
        fs::rename(&private, &legacy).unwrap();
        fs::remove_dir(home.join("private")).unwrap();
        if explicit {
            use marlotte_engine::upgrade::{upgrade, Upgrade};
            assert!(matches!(upgrade(home).unwrap(), Upgrade::Current(11)));
        } else {
            drop(Engine::open(home).unwrap());
        }
        assert!(!legacy.exists());
        assert_eq!(fs::metadata(home.join("private")).unwrap().permissions().mode() & 0o777, 0o700);
        assert_eq!(fs::metadata(&private).unwrap().permissions().mode() & 0o777, 0o600);
        assert!(Some(sha256_hex(owner_token(home).as_bytes())) == original);
        assert!(replacements(home).0.is_empty());
        drop(Engine::open(home).unwrap());
        assert!(replacements(home).0.is_empty());
    }
}

#[test]
fn interrupted_moves_and_reupgrades_prefer_only_the_file_matching_the_store() {
    for stale in ["neither", "private", "legacy"] {
        let (dir, engine) = home();
        drop(engine);
        let home = dir.path();
        let private = home.join("private/owner.token");
        let legacy = home.join("owner.token");
        let original = owner_row(home);
        fs::copy(&private, &legacy).unwrap();
        if stale == "private" { fs::write(&private, "0".repeat(64)).unwrap(); }
        if stale == "legacy" { fs::write(&legacy, "0".repeat(64)).unwrap(); }
        drop(Engine::open(home).unwrap());
        assert!(!legacy.exists());
        assert!(Some(sha256_hex(owner_token(home).as_bytes())) == original);
        assert!(replacements(home).0.is_empty());
    }
}

#[test]
fn unsafe_owner_paths_stop_startup_without_rotating_or_retiring_the_legacy_file() {
    for bad in ["directory-link","file-link","legacy-link","permissions","hard-link","private-mode"] {
        let (dir, engine) = home();
        drop(engine);
        let home = dir.path();
        let private = home.join("private/owner.token");
        let legacy = home.join("owner.token");
        let original = owner_row(home);
        fs::copy(&private,&legacy).unwrap();
        match bad {
            "directory-link" => {
                fs::rename(home.join("private"),home.join("elsewhere")).unwrap();
                std::os::unix::fs::symlink(home.join("elsewhere"),home.join("private")).unwrap();
            }
            "file-link" => {
                fs::remove_file(&private).unwrap();
                std::os::unix::fs::symlink(&legacy,&private).unwrap();
            }
            "legacy-link" => {
                fs::remove_file(&legacy).unwrap();
                std::os::unix::fs::symlink(&private,&legacy).unwrap();
            }
            "hard-link" => fs::hard_link(&private,home.join("alias")).unwrap(),
            "permissions" => fs::set_permissions(&private,fs::Permissions::from_mode(0o644)).unwrap(),
            _ => fs::set_permissions(home.join("private"),fs::Permissions::from_mode(0o755)).unwrap(),
        }
        assert!(Engine::open(home).is_err(), "{bad}");
        assert!(legacy.exists());
        assert!(owner_row(home)==original);
        assert!(replacements(home).0.is_empty());
    }
}
