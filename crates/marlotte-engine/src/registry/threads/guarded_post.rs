//! A test-only proof for #44: the owner posts to a role only while the session the owner was shown still holds it.
//!
//! [`post_to_holder`] checks the thread and the holder, then calls the shipped [`post`](super::post) in the same
//! transaction. Only [`Fixture`] serves it, through the Engine's own `dispatch`, on a store in a temporary folder.
//! No shipped Engine serves it and no catalogue lists it.

use std::sync::Barrier;

use marlotte_engine_api::{Call, Caller, CallerKind, Credential, Operation, Permission, Reply};
use serde::Deserialize;
use serde_json::{json, Value};

use super::super::{authority, sha256_hex};
use super::*;
use crate::Engine;

mod composer;

// ---------------------------------------------------------------------------------------------------------------
// The proposed operation

struct PostToHolder;

impl Operation for PostToHolder {
    const NAME: &'static str = "threads.post_to_holder";
    const V: u32 = 1;
    const PERMISSION: Option<Permission> = Some(Permission::ThreadsWrite);
    const MUTATING: bool = true;
    type Input = Value;
    type Output = Posted;
}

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

fn post_to_holder(ctx: &mut Ctx<'_>, input: Value) -> Result<Posted, EngineError> {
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

// ---------------------------------------------------------------------------------------------------------------
// The disposable store

const SHIP: &str = "marlotte";
const VOYAGE: &str = "review";
const OWNER: &[u8] = b"temporary fixture owner";

struct Fixture {
    dir: tempfile::TempDir,
    engine: Engine,
    owner: Caller,
}

/// A thread between the owner and `engineer`, and what the owner was shown about it.
struct Shown {
    thread: String,
    expected: Value,
    holder: Caller,
}

impl Fixture {
    fn new() -> Self {
        let dir = tempfile::tempdir().unwrap();
        let engine = Engine::open(dir.path()).unwrap().serving::<PostToHolder>(post_to_holder);
        let owner = Caller::presenting(Credential::Owner { token_sha256: sha256_hex(OWNER) }, Some(501));
        let f = Self { dir, engine, owner };
        f.know_owner();
        for voyage in [VOYAGE, "other-voyage"] {
            let started = json!({"voyage":voyage,"kind":"voyage","level":"recorded",
                "body":{"title":"Sample","goal":"Synthetic","status":"open"}});
            f.ok(&Caller::socket(CallerKind::Person, "fixture", Some(501)), "voyage.record", started, voyage);
        }
        f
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
        let other = Engine::open(self.dir.path()).unwrap().serving::<PostToHolder>(post_to_holder);
        self.know_owner();
        other
    }

    fn db(&self) -> Connection {
        Connection::open(self.dir.path().join("fleet.sqlite")).unwrap()
    }

    fn count(&self, sql: &str) -> i64 {
        self.db().query_row(sql, [], |r| r.get(0)).unwrap()
    }

    fn messages(&self) -> i64 {
        self.count("SELECT count(*) FROM crew_message")
    }

    fn ok(&self, who: &Caller, op: &str, input: Value, key: &str) -> Value {
        ok(&self.engine, who, op, input, key)
    }

    fn register(&self, ship: &str, name: &str) {
        let input = json!({"scope":{"ship":ship},"role":name,"title":format!("Title of {name}")});
        self.ok(&self.owner, "crew.register", input, &format!("register-{ship}-{name}"));
    }

    /// A session's claim to `engineer`, ready for the owner to bind.
    fn claim(&self, label: &str) -> Value {
        let input = json!({"scope":{"ship":SHIP},"role":"engineer","provider":"Fixture","harness":"Test","label":label,
            "token_sha256":sha256_hex(fixture_token(label).as_bytes())});
        let claim = self.ok(&Caller::socket(CallerKind::Agent, "engineer", Some(501)), "crew.claim", input, &format!("claim-{label}"));
        json!({"claim":claim["claim"],"code":claim["code"]})
    }

    fn hold(&self, label: &str) -> Caller {
        let claim = self.claim(label);
        self.ok(&self.owner, "crew.bind", claim, &format!("bind-{label}"));
        session(label)
    }

    /// Who holds `engineer`, read from the shipped roster as a composer would.
    fn seat(&self) -> Value {
        let roster = self.ok(&self.owner, "crew.roles", json!({"scope":{"ship":SHIP}}), "");
        roster["roles"].as_array().unwrap().iter().find(|r| r["name"] == "engineer").unwrap().clone()
    }

    fn expected(&self) -> Value {
        let holder = &self.seat()["holder"];
        json!({"ship":SHIP,"voyage":VOYAGE,"role":"engineer","binding":holder["binding"],"epoch":holder["epoch"]})
    }

    fn open(&self, scope: Value, with: Value) -> String {
        let input = json!({"scope":scope,"with":with,"subject":"Voyage conversation"});
        let key = format!("open-{}", self.count("SELECT count(*) FROM crew_thread"));
        self.ok(&self.owner, "threads.open", input, &key)["thread"].as_str().unwrap().to_owned()
    }

    fn shown(&self) -> Shown {
        self.register(SHIP, "engineer");
        let holder = self.hold("first");
        let thread = self.open(json!({"ship":SHIP,"voyage":VOYAGE}), json!([{"ship":SHIP,"role":"engineer"}]));
        Shown { thread, expected: self.expected(), holder }
    }

    fn guarded(&self, input: &Value, key: &str) -> Reply {
        send(&self.engine, &self.owner, PostToHolder::NAME, input.clone(), key)
    }

    /// Sends a guarded post that must be refused as `reason` and leave only the refusal's receipt.
    fn refuses(&self, who: &Caller, input: &Value, key: &str, reason: &str) {
        let written = || {
            ["crew_message", "crew_message_state", "events", "idempotency", "authority_authorization", "authority_log"]
                .map(|table| self.count(&format!("SELECT count(*) FROM {table}")))
        };
        let (before, receipts) = (written(), self.count("SELECT count(*) FROM receipts"));
        let reply = send(&self.engine, who, PostToHolder::NAME, input.clone(), key);
        assert!(reply.result.is_none());
        assert_eq!(why(&reply), reason, "{:?}", reply.error);
        assert_eq!(written(), before, "{reason}");
        assert_eq!(self.count("SELECT count(*) FROM receipts"), receipts + 1);
    }
}

impl Shown {
    fn message(&self, body: &str) -> Value {
        json!({"thread":self.thread,"kind":"request","body":body})
    }

    fn input(&self, body: &str) -> Value {
        json!({"expected":self.expected,"message":self.message(body)})
    }
}

// The public label is returned in roster replies. Never use it as the synthetic secret.
fn fixture_token(label: &str) -> String {
    format!("disposable-guarded-binding-{label}-test-only")
}

fn session(label: &str) -> Caller {
    Caller::presenting(Credential::Binding { token_sha256: sha256_hex(fixture_token(label).as_bytes()) }, Some(501))
}

fn send(engine: &Engine, who: &Caller, op: &str, input: Value, key: &str) -> Reply {
    engine.dispatch(Call::new(op, input).with_idempotency_key(key), who)
}

fn ok(engine: &Engine, who: &Caller, op: &str, input: Value, key: &str) -> Value {
    let reply = send(engine, who, op, input, key);
    assert!(reply.ok, "{op}: {:?}", reply.error);
    reply.result.unwrap()
}

fn why(reply: &Reply) -> String {
    let error = reply.error.as_ref().unwrap();
    error.details.get("reason").and_then(Value::as_str).unwrap_or(error.code.as_str()).to_owned()
}

/// The bodies of a session's messages in a thread, as it reads them.
fn read_by(f: &Fixture, who: &Caller, thread: &str) -> Vec<String> {
    let page = f.ok(who, "threads.read", json!({"thread":thread}), "");
    page["messages"].as_array().unwrap().iter().map(|m| m["body"].as_str().unwrap().to_owned()).collect()
}

// ---------------------------------------------------------------------------------------------------------------
// Tests

/// The gap: with shipped operations alone, a holder checked before `threads.post` can be gone when it commits.
#[test]
fn a_roster_check_before_the_shipped_post_does_not_hold_the_recipient() {
    let f = Fixture::new();
    let shown = f.shown();
    let (claim, other, owner) = (f.claim("second"), f.another(), f.owner.clone());
    assert_eq!(f.expected(), shown.expected, "the check passes");
    f.engine.before_next_write(move || drop(ok(&other, &owner, "crew.bind", claim, "bind-second")));
    f.ok(&f.owner, "threads.post", shown.message("For the first session"), "send");
    assert_eq!(read_by(&f, &session("second"), &shown.thread), ["For the first session"]);
}

#[test]
fn a_guarded_post_is_the_shipped_post() {
    let f = Fixture::new();
    let shown = f.shown();
    let rules = f.count("SELECT count(*) FROM authority_authorization");
    let reply = f.guarded(&shown.input("Hello"), "send");
    assert!(reply.ok, "{:?}", reply.error);
    assert_eq!(reply.result.unwrap()["seq"], 1);
    assert_eq!(read_by(&f, &shown.holder, &shown.thread), ["Hello"]);
    assert_eq!((f.messages(), f.count("SELECT count(*) FROM crew_message_state")), (1, 1));
    assert_eq!(f.count("SELECT count(*) FROM events WHERE type = 'thread.posted'"), 1);
    assert_eq!(f.count("SELECT count(*) FROM authority_authorization"), rules);

    // The shipped post still judges the message.
    f.refuses(&f.owner, &shown.input(" "), "blank", "bad_input");
    let foreign = json!({"expected":shown.expected,"message":{"thread":shown.thread,"kind":"message","body":"x","reply_to":"ms_none"}});
    f.refuses(&f.owner, &foreign, "foreign", "bad_input");
}

#[test]
fn a_replacement_before_dispatch_refuses_the_post() {
    let f = Fixture::new();
    let shown = f.shown();
    let second = f.hold("second");
    f.refuses(&f.owner, &shown.input("Hello"), "send", "holder_changed");
    // A repeat of the refused call stays refused.
    f.refuses(&f.owner, &shown.input("Hello"), "send", "holder_changed");
    assert!(read_by(&f, &second, &shown.thread).is_empty());

    // The owner reviews the new holder and sends again.
    let again = json!({"expected":f.expected(),"message":shown.message("Hello")});
    assert!(f.guarded(&again, "send-again").ok);
    assert_eq!(read_by(&f, &second, &shown.thread), ["Hello"]);
}

#[test]
fn a_replacement_between_the_checks_and_the_write_refuses_the_post() {
    let f = Fixture::new();
    let shown = f.shown();
    let (claim, other, owner) = (f.claim("second"), f.another(), f.owner.clone());
    f.engine.before_next_write(move || drop(ok(&other, &owner, "crew.bind", claim, "bind-second")));
    let reply = f.guarded(&shown.input("Hello"), "send");
    assert_eq!(why(&reply), "holder_changed");
    assert_ne!(f.expected(), shown.expected, "the replacement committed");
    assert_eq!(f.messages(), 0);
}

/// Two Engines, two threads, no hook. Whichever write commits first, no message follows a replacement.
#[test]
fn a_post_and_a_replacement_at_once_never_reach_the_wrong_holder() {
    let f = Fixture::new();
    let mut shown = f.shown();
    let other = f.another();
    let mut posted = 0;
    for round in 0..16 {
        let label = format!("round-{round}");
        let (claim, start) = (f.claim(&label), Barrier::new(2));
        let reply = std::thread::scope(|s| {
            let post = s.spawn(|| {
                start.wait();
                f.guarded(&shown.input(&label), &format!("send-{round}"))
            });
            start.wait();
            ok(&other, &f.owner, "crew.bind", claim, &format!("bind-{round}"));
            post.join().unwrap()
        });
        let at = |kind: &str| f.count(&format!("SELECT COALESCE(MAX(seq), 0) FROM events WHERE type = '{kind}'"));
        if reply.ok {
            posted += 1;
            assert!(at("thread.posted") < at("crew.bound"), "the message committed while its recipient held the role");
        } else {
            assert_eq!(why(&reply), "holder_changed");
        }
        assert_eq!(f.messages(), posted);
        shown.expected = f.expected();
    }
}

#[test]
fn a_replay_after_a_replacement_returns_the_first_outcome() {
    let f = Fixture::new();
    let shown = f.shown();
    let first = f.guarded(&shown.input("Hello"), "send");
    assert!(first.ok);
    let second = f.hold("second");
    let events = f.count("SELECT count(*) FROM events");
    assert_eq!(json!(f.guarded(&shown.input("Hello"), "send")), json!(first), "the same reply and receipt");

    // Retention forgets old keys. The message itself still answers, so a late retry is not told "holder_changed".
    f.db().execute("DELETE FROM idempotency", []).unwrap();
    let late = f.guarded(&shown.input("Hello"), "send");
    assert_eq!(late.result, first.result);
    assert_eq!((f.messages(), f.count("SELECT count(*) FROM events")), (1, events));

    // The role inherits its messages, so the replacement can read the one its predecessor was sent.
    assert_eq!(read_by(&f, &second, &shown.thread), ["Hello"]);
}

#[test]
fn a_key_never_makes_a_second_message() {
    let f = Fixture::new();
    let shown = f.shown();
    assert!(f.guarded(&shown.input("Hello"), "guarded").ok);
    f.ok(&f.owner, "threads.post", shown.message("Plain"), "plain");
    let mut elsewhere = shown.input("Hello");
    elsewhere["expected"]["epoch"] = json!(2);

    // With the key remembered by `dispatch`, then with only the message left to remember it.
    for _ in 0..2 {
        f.refuses(&f.owner, &shown.input("Changed"), "guarded", "idempotency_key_reused");
        f.refuses(&f.owner, &elsewhere, "guarded", "idempotency_key_reused");
        f.refuses(&f.owner, &shown.input("Plain"), "plain", "idempotency_key_reused");
        let crossed = send(&f.engine, &f.owner, "threads.post", shown.message("Hello"), "guarded");
        assert_eq!(why(&crossed), "idempotency_key_reused");
        f.db().execute("DELETE FROM idempotency", []).unwrap();
    }
    f.refuses(&f.owner, &shown.input("No key"), "", "bad_input");
    assert_eq!(f.messages(), 2);
}

/// The same call through two Engines at once: the second may fail, and its retry gives the first outcome.
#[test]
fn the_same_call_twice_at_once_posts_once() {
    let f = Fixture::new();
    let shown = f.shown();
    let (other, owner, input) = (f.another(), f.owner.clone(), shown.input("Hello"));
    f.engine.before_next_write(move || drop(ok(&other, &owner, PostToHolder::NAME, input, "send")));
    let racing = f.guarded(&shown.input("Hello"), "send");
    assert!(!racing.ok);
    assert_eq!(why(&racing), "internal");
    assert_eq!(f.messages(), 1);
    assert_eq!(f.guarded(&shown.input("Hello"), "send").result.unwrap()["seq"], 1);
    assert_eq!(f.messages(), 1);
}

#[test]
fn a_thread_or_holder_other_than_the_one_shown_refuses_the_post() {
    let f = Fixture::new();
    let shown = f.shown();
    f.register(SHIP, "designer");
    f.register("elsewhere", "engineer");
    let scope = json!({"ship":SHIP,"voyage":VOYAGE});
    let engineer = json!({"ship":SHIP,"role":"engineer"});

    let holder = f.seat()["holder"].clone();
    let (binding, epoch) = (holder["binding"].clone(), holder["epoch"].clone());
    for (n, (field, value, reason)) in [
        ("ship", json!("elsewhere"), "wrong_scope"),
        ("voyage", json!("other-voyage"), "wrong_scope"),
        ("role", json!("designer"), "wrong_participants"),
        ("role", json!("nobody"), "wrong_participants"),
        ("binding", json!("cb_none"), "holder_changed"),
        ("epoch", json!(epoch.as_i64().unwrap() + 1), "holder_changed"),
        ("epoch", json!(0), "holder_changed"),
        ("binding", Value::Null, "bad_input"),
        ("extra", binding, "bad_input"),
    ]
    .into_iter()
    .enumerate()
    {
        let mut input = shown.input("Hello");
        input["expected"][field] = value;
        f.refuses(&f.owner, &input, &format!("expected-{n}"), reason);
    }

    for (n, (thread, reason)) in [
        (f.open(json!({"ship":SHIP}), json!([engineer])), "wrong_scope"),
        (f.open(json!({"ship":SHIP,"voyage":"other-voyage"}), json!([engineer])), "wrong_scope"),
        (f.open(json!({"ship":"elsewhere","voyage":VOYAGE}), json!([engineer])), "wrong_scope"),
        (f.open(scope.clone(), json!([engineer, {"ship":SHIP,"role":"designer"}])), "wrong_participants"),
        (f.open(scope.clone(), json!([{"ship":SHIP,"role":"designer"}])), "wrong_participants"),
        (f.open(scope, json!([{"ship":"elsewhere","role":"engineer"}])), "wrong_participants"),
        ("th_none".to_owned(), "not_participant"),
    ]
    .into_iter()
    .enumerate()
    {
        let mut input = shown.input("Hello");
        input["message"]["thread"] = json!(thread);
        f.refuses(&f.owner, &input, &format!("thread-{n}"), reason);
    }

    // A role that nobody holds any more.
    f.ok(&f.owner, "crew.release", json!({"binding":shown.expected["binding"],"reason":"Finished."}), "release");
    f.refuses(&f.owner, &shown.input("Hello"), "vacant", "holder_changed");
    assert_eq!(f.messages(), 0);
}

#[test]
fn only_the_owner_posts_this_way() {
    let f = Fixture::new();
    let shown = f.shown();
    assert!(f.guarded(&shown.input("Hello"), "send").ok);
    // The role is in the thread, and the owner's key and input are right.
    f.refuses(&shown.holder, &shown.input("Hello"), "send", "owner_only");
    f.refuses(&shown.holder, &json!({}), "malformed", "owner_only");
    for (n, kind) in [CallerKind::Agent, CallerKind::Person].into_iter().enumerate() {
        let asserted = Caller::socket(kind, "owner", Some(501));
        let reply = send(&f.engine, &asserted, PostToHolder::NAME, shown.input("Hello"), &format!("asserted-{n}"));
        assert_eq!(reply.error.unwrap().code, ErrorCode::Forbidden);
    }
    let wrong = Caller::presenting(Credential::Owner { token_sha256: sha256_hex(b"another owner") }, Some(501));
    assert!(!send(&f.engine, &wrong, PostToHolder::NAME, shown.input("Hello"), "wrong").ok);
    assert_eq!(f.messages(), 1);
}

#[test]
fn a_shipped_engine_neither_serves_nor_lists_the_guarded_post() {
    let dir = tempfile::tempdir().unwrap();
    let engine = Engine::open(dir.path()).unwrap();
    let reply = send(&engine, &Caller::socket(CallerKind::Person, "fixture", Some(501)), PostToHolder::NAME, json!({}), "send");
    assert_eq!(reply.error.unwrap().code, ErrorCode::UnknownOp);
    assert!(marlotte_engine_api::catalogue().operations.iter().all(|op| op.name != PostToHolder::NAME));
}
