//! Crew threads through `dispatch` (crew-messaging plan §3.14.2 to §3.14.6, §3.14.9 step 9): `threads.open`, `post`,
//! `list`, `read` and `mark_read`. The M numbers are the plan's tests.
#![allow(unexpected_cfgs)]
#![cfg(crew_messaging)]

use std::fs;
use std::path::Path;

use marlotte_engine::api::{Call, Caller, CallerKind, Credential, ErrorCode, Reply};
use marlotte_engine::registry::sha256_hex;
use marlotte_engine::Engine;
use rusqlite::Connection;
use serde_json::{json, Value};
use tempfile::TempDir;

const SHIP: &str = "marlotte";

fn home() -> (TempDir, Engine) {
    let dir = tempfile::tempdir().unwrap();
    let engine = Engine::open(dir.path()).unwrap();
    (dir, engine)
}

fn owner(home: &Path) -> Caller {
    let token = fs::read_to_string(home.join("owner.token")).unwrap();
    Caller::presenting(Credential::Owner { token_sha256: sha256_hex(token.trim().as_bytes()) }, Some(501))
}

fn holder(token: &str) -> Caller {
    Caller::presenting(Credential::Binding { token_sha256: sha256_hex(token.as_bytes()) }, Some(501))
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

fn refused(reply: &Reply, code: ErrorCode, reason: Option<&str>) -> String {
    let error = reply.error.as_ref().unwrap_or_else(|| panic!("not refused: {:?}", reply.result));
    assert_eq!(error.code, code, "{error:?}");
    assert!(reply.result.is_none());
    if let Some(reason) = reason {
        assert_eq!(error.details["reason"], json!(reason), "{error:?}");
    }
    error.message.clone()
}

/// Registers `role` in `ship` and binds a session holding `token` to it. Returns the caller.
fn crew(engine: &Engine, home: &Path, ship: &str, role: &str, token: &str) -> Caller {
    let input = json!({ "scope": { "ship": ship }, "role": role, "title": "Crew" });
    ok(call(engine, &owner(home), "crew.register", input, Some(&format!("register-{ship}-{role}"))));
    let claim = json!({
        "scope": { "ship": ship }, "role": role, "provider": "Anthropic", "harness": "Claude Code",
        "label": "test session", "token_sha256": sha256_hex(token.as_bytes()),
    });
    let claimed = ok(call(engine, &Caller::socket(CallerKind::Agent, "session", Some(501)), "crew.claim", claim, Some(&format!("claim-{role}"))));
    let input = json!({ "claim": claimed["claim"], "code": claimed["code"] });
    ok(call(engine, &owner(home), "crew.bind", input, Some(&format!("bind-{role}"))));
    holder(token)
}

fn role(ship: &str, role: &str) -> Value {
    json!({ "ship": ship, "role": role })
}

fn open(engine: &Engine, caller: &Caller, with: Value, voyage: Option<&str>, key: &str) -> Reply {
    let mut scope = json!({ "ship": SHIP });
    if let Some(voyage) = voyage {
        scope["voyage"] = json!(voyage);
    }
    call(engine, caller, "threads.open", json!({ "with": with, "subject": "Step 9 review", "scope": scope }), Some(key))
}

fn post(engine: &Engine, caller: &Caller, thread: &str, body: &str, key: &str) -> Reply {
    call(engine, caller, "threads.post", json!({ "thread": thread, "kind": "message", "body": body }), Some(key))
}

fn read(engine: &Engine, caller: &Caller, input: Value) -> Reply {
    call(engine, caller, "threads.read", input, None)
}

fn db(home: &Path) -> Connection {
    Connection::open(home.join("fleet.sqlite")).unwrap()
}

fn count(home: &Path, sql: &str) -> i64 {
    db(home).query_row(sql, [], |r| r.get(0)).unwrap()
}

/// Two roles in the Ship, one in another, and a thread between the first two.
struct Crew {
    dir: TempDir,
    engine: Engine,
    mate: Caller,
    engineer: Caller,
    stranger: Caller,
    thread: String,
}

fn crew_with_thread() -> Crew {
    let (dir, engine) = home();
    let mate = crew(&engine, dir.path(), SHIP, "first-mate", "token-mate");
    let engineer = crew(&engine, dir.path(), SHIP, "engineer", "token-engineer");
    let stranger = crew(&engine, dir.path(), SHIP, "stranger", "token-stranger");
    let thread = ok(open(&engine, &mate, json!([role(SHIP, "engineer")]), None, "open-1"))["thread"].as_str().unwrap().to_owned();
    Crew { dir, engine, mate, engineer, stranger, thread }
}

#[test]
fn a_thread_carries_messages_between_its_parties_and_records_delivery_and_reading() {
    let c = crew_with_thread();
    assert!(c.thread.starts_with("th_"));
    let posted = ok(post(&c.engine, &c.mate, &c.thread, "Please review step 9.", "post-1"));
    assert_eq!(posted["seq"], json!(1));

    // Listed as unread for the engineer, read by the sender.
    let listed = ok(call(&c.engine, &c.engineer, "threads.list", json!({ "unread": true }), None));
    let threads = listed["threads"].as_array().unwrap();
    assert_eq!(threads.len(), 1);
    assert_eq!(threads[0]["unread"], json!(1));
    assert_eq!(threads[0]["unread_from"].as_array().unwrap().len(), 1);
    assert_eq!(threads[0]["participants"].as_array().unwrap().len(), 2);
    assert!(ok(call(&c.engine, &c.mate, "threads.list", json!({ "unread": true }), None))["threads"].as_array().unwrap().is_empty());

    // The first read sets delivered with the binding; a second does not move it.
    let first = ok(read(&c.engine, &c.engineer, json!({ "thread": c.thread })));
    let state = &first["messages"][0]["states"][0];
    assert!(state["delivered_at"].is_string() && state["delivered_binding"].is_string(), "{state}");
    assert!(state["read_at"].is_null());
    let second = ok(read(&c.engine, &c.engineer, json!({ "thread": c.thread })));
    assert_eq!(second["messages"][0]["states"][0], first["messages"][0]["states"][0]);
    assert_eq!(first["messages"][0]["body"], json!("Please review step 9."));

    let marked = ok(call(&c.engine, &c.engineer, "threads.mark_read", json!({ "thread": c.thread, "through": posted["message"] }), None));
    assert_eq!(marked, json!({ "read_through": 1, "moved": true }));
    assert!(ok(call(&c.engine, &c.engineer, "threads.list", json!({ "unread": true }), None))["threads"].as_array().unwrap().is_empty());

    // Each change named the thread in an event; none carries the body.
    let conn = db(c.dir.path());
    let posted_events: Vec<String> = conn
        .prepare("SELECT data FROM events WHERE type = 'thread.posted'")
        .unwrap()
        .query_map([], |r| r.get(0))
        .unwrap()
        .map(Result::unwrap)
        .collect();
    assert_eq!(posted_events.len(), 1);
    assert!(!posted_events[0].contains("Please review"), "{}", posted_events[0]);
    assert_eq!(count(c.dir.path(), "SELECT COUNT(*) FROM events WHERE type = 'thread.opened'"), 1);
}

#[test]
fn m1_a_non_participant_is_refused_exactly_as_for_an_unknown_thread() {
    let c = crew_with_thread();
    ok(post(&c.engine, &c.mate, &c.thread, "Private to the two of us.", "post-1"));
    let unknown = "th_01ZZZZZZZZZZZZZZZZZZZZZZZZ";
    for (op, input) in [
        ("threads.read", json!({ "thread": c.thread })),
        ("threads.mark_read", json!({ "thread": c.thread, "through": "ms_x" })),
    ] {
        let real = call(&c.engine, &c.stranger, op, input.clone(), None);
        let mut ghost_input = input.clone();
        ghost_input["thread"] = json!(unknown);
        let ghost = call(&c.engine, &c.stranger, op, ghost_input, None);
        let real = refused(&real, ErrorCode::Forbidden, Some("not_participant"));
        let ghost = refused(&ghost, ErrorCode::Forbidden, Some("not_participant"));
        assert_eq!(real.replace(&c.thread, "T"), ghost.replace(unknown, "T"), "{op}");
    }
    let real = post(&c.engine, &c.stranger, &c.thread, "Let me in.", "intrude");
    let ghost = post(&c.engine, &c.stranger, unknown, "Let me in.", "intrude-2");
    refused(&real, ErrorCode::Forbidden, Some("not_participant"));
    refused(&ghost, ErrorCode::Forbidden, Some("not_participant"));
    assert!(ok(call(&c.engine, &c.stranger, "threads.list", json!({}), None))["threads"].as_array().unwrap().is_empty());
    assert_eq!(count(c.dir.path(), "SELECT COUNT(*) FROM crew_message"), 1, "nothing was posted");

    // An asserted caller takes no part at all.
    let asserted = Caller::socket(CallerKind::Person, "owner", Some(501));
    refused(&read(&c.engine, &asserted, json!({ "thread": c.thread })), ErrorCode::Forbidden, None);

    // The owner reads any thread, and is told when one does not exist.
    let owner = owner(c.dir.path());
    assert_eq!(ok(read(&c.engine, &owner, json!({ "thread": c.thread })))["messages"].as_array().unwrap().len(), 1);
    refused(&read(&c.engine, &owner, json!({ "thread": unknown })), ErrorCode::NotFound, None);
    // The owner's read of a thread it is not in delivers nothing to anyone.
    assert_eq!(count(c.dir.path(), "SELECT COUNT(*) FROM crew_message_state WHERE delivered_at IS NOT NULL"), 0);
}

#[test]
fn m2_a_role_opens_only_within_its_own_ship_and_the_owner_opens_with_any_role() {
    let (dir, engine) = home();
    let mate = crew(&engine, dir.path(), SHIP, "first-mate", "token-mate");
    let other = crew(&engine, dir.path(), "other-ship", "builder", "token-builder");
    refused(&open(&engine, &mate, json!([role("other-ship", "builder")]), None, "out-1"), ErrorCode::Forbidden, Some("out_of_scope"));
    // Nor a thread scoped to another Ship.
    let input = json!({ "with": ["owner"], "subject": "Elsewhere", "scope": { "ship": "other-ship" } });
    refused(&call(&engine, &mate, "threads.open", input, Some("out-2")), ErrorCode::Forbidden, Some("out_of_scope"));
    assert_eq!(count(dir.path(), "SELECT COUNT(*) FROM crew_thread"), 0);

    // A role may open with the owner; the owner may open with a role in any Ship.
    ok(open(&engine, &mate, json!(["owner"]), None, "with-owner"));
    let input = json!({ "with": [role("other-ship", "builder")], "subject": "Hello", "scope": { "ship": "other-ship" } });
    let thread = ok(call(&engine, &owner(dir.path()), "threads.open", input, Some("owner-open")))["thread"].clone();
    assert_eq!(ok(call(&engine, &other, "threads.list", json!({}), None))["threads"][0]["thread"], thread);

    // with: unknown roles, duplicates, the caller itself and nobody are refused.
    refused(&open(&engine, &mate, json!([role(SHIP, "nobody")]), None, "bad-1"), ErrorCode::NotFound, None);
    refused(&open(&engine, &mate, json!(["owner", "owner"]), None, "bad-2"), ErrorCode::BadInput, None);
    refused(&open(&engine, &mate, json!([role(SHIP, "first-mate")]), None, "bad-3"), ErrorCode::BadInput, None);
    refused(&open(&engine, &mate, json!([]), None, "bad-4"), ErrorCode::BadInput, None);
    refused(&open(&engine, &mate, json!(["someone"]), None, "bad-5"), ErrorCode::BadInput, None);
}

#[test]
fn m3_a_lost_reply_is_found_by_key_and_a_retry_posts_nothing_new() {
    let c = crew_with_thread();
    let first = ok(post(&c.engine, &c.mate, &c.thread, "Once only.", "post-lost"));
    // The reply was lost; the sender looks for its own message by key.
    let found = ok(read(&c.engine, &c.mate, json!({ "thread": c.thread, "key": "post-lost" })));
    assert_eq!(found["messages"].as_array().unwrap().len(), 1);
    assert_eq!(found["messages"][0]["message"], first["message"]);
    // The engineer's key lookup finds none of the mate's messages.
    let none = ok(read(&c.engine, &c.engineer, json!({ "thread": c.thread, "key": "post-lost" })));
    assert!(none["messages"].as_array().unwrap().is_empty());
    // A retry with the same key and body gives the same message.
    let again = ok(post(&c.engine, &c.mate, &c.thread, "Once only.", "post-lost"));
    assert_eq!(again, first);
    // The same key for another body is refused.
    refused(&post(&c.engine, &c.mate, &c.thread, "Something else.", "post-lost"), ErrorCode::Refused, Some("idempotency_key_reused"));
    assert_eq!(count(c.dir.path(), "SELECT COUNT(*) FROM crew_message"), 1);
    // No key: refused.
    let input = json!({ "thread": c.thread, "kind": "message", "body": "No key." });
    refused(&call(&c.engine, &c.mate, "threads.post", input, None), ErrorCode::BadInput, None);
}

#[test]
fn m4_a_new_key_posts_a_second_message() {
    let c = crew_with_thread();
    let a = ok(post(&c.engine, &c.mate, &c.thread, "Same words.", "key-a"));
    let b = ok(post(&c.engine, &c.mate, &c.thread, "Same words.", "key-b"));
    assert_ne!(a["message"], b["message"]);
    assert_eq!((a["seq"].clone(), b["seq"].clone()), (json!(1), json!(2)));
    assert_eq!(count(c.dir.path(), "SELECT COUNT(*) FROM crew_message"), 2);
}

#[test]
fn post_checks_body_refs_replies_and_corrections() {
    let c = crew_with_thread();
    let first = ok(post(&c.engine, &c.mate, &c.thread, "Original.", "p1"));
    let long = "x".repeat(4097);
    refused(&post(&c.engine, &c.mate, &c.thread, &long, "p2"), ErrorCode::BadInput, None);
    refused(&post(&c.engine, &c.mate, &c.thread, "", "p3"), ErrorCode::BadInput, None);
    ok(post(&c.engine, &c.mate, &c.thread, &"x".repeat(4096), "p4"));

    let with = |extra: Value, key: &str, caller: &Caller| {
        let mut input = json!({ "thread": c.thread, "kind": "request", "body": "See this." });
        input.as_object_mut().unwrap().extend(extra.as_object().unwrap().clone());
        call(&c.engine, caller, "threads.post", input, Some(key))
    };
    ok(with(json!({ "reply_to": first["message"] }), "r1", &c.engineer));
    refused(&with(json!({ "reply_to": "ms_nowhere" }), "r2", &c.engineer), ErrorCode::BadInput, None);
    ok(with(json!({ "corrects": first["message"] }), "c1", &c.mate));
    // Only the author corrects.
    refused(&with(json!({ "corrects": first["message"] }), "c2", &c.engineer), ErrorCode::Forbidden, Some("not_author"));
    let refs: Vec<Value> = (0..33).map(|n| json!({ "kind": "commit", "id": format!("{n:040x}") })).collect();
    refused(&with(json!({ "refs": refs }), "f1", &c.mate), ErrorCode::BadInput, None);
    let titled = json!({ "refs": [{ "kind": "commit", "id": "0123456789abcdef0123456789abcdef01234567", "title": "Step 9" }] });
    let posted = ok(with(titled, "f2", &c.mate));
    let shown = ok(read(&c.engine, &c.mate, json!({ "thread": c.thread, "after": posted["seq"].as_u64().unwrap() - 1 })));
    assert_eq!(shown["messages"][0]["refs"][0]["title"], json!("Step 9"));
    refused(&with(json!({ "kind": "gossip" }), "k1", &c.mate), ErrorCode::BadInput, None);
}

#[test]
fn read_pages_by_seq() {
    let c = crew_with_thread();
    for n in 1..=5 {
        ok(post(&c.engine, &c.mate, &c.thread, &format!("Message {n}."), &format!("page-{n}")));
    }
    let page = ok(read(&c.engine, &c.engineer, json!({ "thread": c.thread, "limit": 2 })));
    assert_eq!(page["messages"].as_array().unwrap().len(), 2);
    assert_eq!(page["next_after"], json!(2));
    // Only what was returned is delivered.
    assert_eq!(count(c.dir.path(), "SELECT COUNT(*) FROM crew_message_state WHERE delivered_at IS NOT NULL"), 2);
    let rest = ok(read(&c.engine, &c.engineer, json!({ "thread": c.thread, "after": 2 })));
    assert_eq!(rest["messages"].as_array().unwrap().len(), 3);
    assert!(rest["next_after"].is_null());
    refused(&read(&c.engine, &c.engineer, json!({ "thread": c.thread, "limit": 0 })), ErrorCode::BadInput, None);
    refused(&read(&c.engine, &c.engineer, json!({ "thread": c.thread, "limit": 501 })), ErrorCode::BadInput, None);
}

#[test]
fn m11_mark_read_with_an_older_through_changes_nothing_and_says_so() {
    let c = crew_with_thread();
    let one = ok(post(&c.engine, &c.mate, &c.thread, "One.", "m1"));
    let two = ok(post(&c.engine, &c.mate, &c.thread, "Two.", "m2"));
    let mark = |through: &Value| call(&c.engine, &c.engineer, "threads.mark_read", json!({ "thread": c.thread, "through": through }), None);
    assert_eq!(ok(mark(&two["message"])), json!({ "read_through": 2, "moved": true }));
    let before: Vec<Option<i64>> = db(c.dir.path())
        .prepare("SELECT read_at FROM crew_message_state ORDER BY message")
        .unwrap()
        .query_map([], |r| r.get(0))
        .unwrap()
        .map(Result::unwrap)
        .collect();
    assert_eq!(ok(mark(&one["message"])), json!({ "read_through": 2, "moved": false }));
    let after: Vec<Option<i64>> = db(c.dir.path())
        .prepare("SELECT read_at FROM crew_message_state ORDER BY message")
        .unwrap()
        .query_map([], |r| r.get(0))
        .unwrap()
        .map(Result::unwrap)
        .collect();
    assert_eq!(before, after);
    // A message from another thread is not a place to read through.
    let other = ok(open(&c.engine, &c.mate, json!(["owner"]), None, "open-2"))["thread"].as_str().unwrap().to_owned();
    let elsewhere = ok(post(&c.engine, &c.mate, &other, "Elsewhere.", "m3"));
    refused(&mark(&elsewhere["message"]), ErrorCode::BadInput, None);
    // The sender has nothing to read in its own thread.
    let own = call(&c.engine, &c.mate, "threads.mark_read", json!({ "thread": c.thread, "through": two["message"] }), None);
    assert_eq!(ok(own), json!({ "read_through": 0, "moved": false }));
}

fn record_voyage(engine: &Engine, caller: &Caller, voyage: &str, status: &str, key: &str) {
    let input = json!({
        "voyage": voyage, "kind": "voyage", "level": "recorded",
        "body": { "title": "Crew test", "goal": "Hold a thread", "status": status },
    });
    ok(call(engine, caller, "voyage.record", input, Some(key)));
}

#[test]
fn m19_a_ship_thread_needs_no_voyage_and_outlives_ending_voyages() {
    let c = crew_with_thread();
    let ship_thread = c.thread.clone();
    record_voyage(&c.engine, &c.mate, "crew-test", "open", "v-open");
    let voyage_thread = ok(open(&c.engine, &c.mate, json!([role(SHIP, "engineer")]), Some("crew-test"), "open-v"))["thread"].clone();
    record_voyage(&c.engine, &c.mate, "crew-test", "done", "v-done");
    ok(post(&c.engine, &c.mate, &ship_thread, "Still here.", "after-end"));
    ok(post(&c.engine, &c.mate, voyage_thread.as_str().unwrap(), "Here too.", "after-end-v"));
    let scoped = ok(call(&c.engine, &c.engineer, "threads.list", json!({ "scope": { "ship": SHIP } }), None));
    assert_eq!(scoped["threads"].as_array().unwrap().len(), 1);
    assert_eq!(scoped["threads"][0]["thread"], json!(ship_thread));
    assert!(scoped["threads"][0]["scope"]["voyage"].is_null());
    let in_voyage = ok(call(&c.engine, &c.engineer, "threads.list", json!({ "scope": { "ship": SHIP, "voyage": "crew-test" } }), None));
    assert_eq!(in_voyage["threads"][0]["thread"], voyage_thread);
    let all = ok(call(&c.engine, &c.engineer, "threads.list", json!({}), None));
    assert_eq!(all["threads"].as_array().unwrap().len(), 2);
}

#[test]
fn m21_an_unknown_voyage_is_refused_and_a_thread_keeps_its_scope() {
    let c = crew_with_thread();
    refused(&open(&c.engine, &c.mate, json!(["owner"]), Some("no-such-voyage"), "unknown"), ErrorCode::Refused, Some("unknown_voyage"));
    refused(&open(&c.engine, &c.mate, json!(["owner"]), Some("Not A Slug"), "bad-slug"), ErrorCode::BadInput, None);
    assert_eq!(count(c.dir.path(), "SELECT COUNT(*) FROM crew_thread"), 1);
    let conn = db(c.dir.path());
    for sql in [
        "UPDATE crew_thread SET voyage = 'crew-test', scope_kind = 'voyage'",
        "UPDATE crew_thread SET ship = 'elsewhere'",
        "UPDATE crew_thread SET subject = 'Rewritten'",
    ] {
        let error = conn.execute(sql, []).unwrap_err().to_string();
        assert!(error.contains("keeps the scope and subject"), "{sql}: {error}");
    }
}
