//! The Voyage journal through `dispatch`, as `marlotte call` drives it.

use std::sync::{Arc, Barrier};
use std::thread;

use marlotte_engine::api::{Brief, Call, Caller, CallerKind, EntryPage, ErrorCode, Grants, Permission, Reply};
use marlotte_engine::{Engine, ManualClock};
use serde_json::{json, Value};
use tempfile::TempDir;
use time::macros::datetime;

struct Harness {
    dir: TempDir,
    clock: Arc<ManualClock>,
    engine: Engine,
}

impl Harness {
    fn new() -> Self {
        let dir = tempfile::tempdir().unwrap();
        let clock = Arc::new(ManualClock::new(datetime!(2026-12-16 09:00:00 UTC)));
        let engine = Engine::open_with_clock(dir.path().join("Engine"), clock.clone()).unwrap();
        Self { dir, clock, engine }
    }

    fn reopen(self) -> Self {
        let Harness { dir, clock, engine } = self;
        drop(engine);
        let engine = Engine::open_with_clock(dir.path().join("Engine"), clock.clone()).unwrap();
        Self { dir, clock, engine }
    }

    fn call_as(&self, caller: &Caller, op: &str, input: Value, key: Option<&str>) -> Reply {
        let mut call = Call::new(op, input);
        if let Some(key) = key {
            call = call.with_idempotency_key(key);
        }
        self.engine.dispatch(call, caller)
    }

    fn record_as(&self, caller: &Caller, key: &str, input: Value) -> Reply {
        self.call_as(caller, "voyage.record", input, Some(key))
    }

    /// `voyage.record` at version `v`, rather than the newest.
    fn record_v(&self, v: u32, key: &str, input: Value) -> Reply {
        let mut call = Call::new("voyage.record", input).with_idempotency_key(key);
        call.v = Some(v);
        self.engine.dispatch(call, &first_mate())
    }

    fn brief_v(&self, v: u32, voyage: &str) -> Brief {
        let mut call = Call::new("voyage.brief", json!({ "voyage": voyage }));
        call.v = Some(v);
        let reply = self.engine.dispatch(call, &owner());
        assert!(reply.ok, "voyage.brief v{v} failed: {:?}", reply.error);
        serde_json::from_value(reply.result.unwrap()).unwrap()
    }

    /// `voyage.entries` at version `v`, as the raw reply.
    fn entries_v(&self, v: u32, input: Value) -> Reply {
        let mut call = Call::new("voyage.entries", input);
        call.v = Some(v);
        self.engine.dispatch(call, &owner())
    }

    fn record(&self, key: &str, input: Value) -> Reply {
        self.record_as(&first_mate(), key, input)
    }

    /// Records and returns the new entry's id.
    fn put(&self, key: &str, input: Value) -> String {
        let reply = self.record(key, input);
        assert!(reply.ok, "{key}: {:?}", reply.error);
        reply.result.unwrap()["id"].as_str().unwrap().to_owned()
    }

    fn read(&self, op: &str, input: Value) -> Value {
        let reply = self.call_as(&owner(), op, input, None);
        assert!(reply.ok, "{op} failed: {:?}", reply.error);
        reply.result.unwrap()
    }

    fn entries(&self, input: Value) -> EntryPage {
        self.entries_as(&owner(), input)
    }

    fn entries_as(&self, caller: &Caller, input: Value) -> EntryPage {
        let reply = self.call_as(caller, "voyage.entries", input, None);
        assert!(reply.ok, "voyage.entries failed: {:?}", reply.error);
        serde_json::from_value(reply.result.unwrap()).unwrap()
    }

    fn brief(&self, voyage: &str) -> (Brief, usize) {
        let value = self.read("voyage.brief", json!({ "voyage": voyage }));
        let size = serde_json::to_vec(&value).unwrap().len();
        (serde_json::from_value(value).unwrap(), size)
    }

    fn db(&self) -> rusqlite::Connection {
        rusqlite::Connection::open(self.dir.path().join("Engine/fleet.sqlite")).unwrap()
    }
}

fn owner() -> Caller {
    Caller::socket(CallerKind::Person, "owner", Some(501))
}

fn first_mate() -> Caller {
    Caller::socket(CallerKind::Agent, "first-mate", Some(501))
}

fn error(reply: &Reply) -> (ErrorCode, String, Value) {
    assert!(!reply.ok, "expected an error, got {:?}", reply.result);
    let error = reply.error.clone().unwrap();
    let field = error.details.get("field").cloned().unwrap_or(Value::Null);
    (error.code, error.message, field)
}

fn reason(reply: &Reply) -> Value {
    reply.error.as_ref().unwrap().details.get("reason").cloned().unwrap_or(Value::Null)
}

fn voyage(slug: &str) -> Value {
    json!({
        "voyage": slug, "kind": "voyage", "level": "recorded",
        "body": { "title": "Voyage journal", "goal": "Record the dogfood Voyage", "status": "open" },
    })
}

fn assignment(slug: &str, step: &str) -> Value {
    json!({
        "voyage": slug, "kind": "assignment", "level": "recorded",
        "body": {
            "step": step,
            "holder": { "role": "engine", "alias": "engine-r1", "provider": "Claude", "harness": "Claude Code" },
            "branch": "engine/r1-voyage-journal", "baseline": "73a1da8",
        },
    })
}

#[test]
fn an_entry_is_recorded_read_back_and_announced() {
    let h = Harness::new();
    let first = h.record("k-voyage", voyage("r1"));
    assert!(first.ok, "{:?}", first.error);
    let recorded = first.result.unwrap();
    assert!(recorded["id"].as_str().unwrap().starts_with("ve_"));
    let sha = "a".repeat(64);
    let id = h.put(
        "k-handback",
        json!({
            "voyage": "r1", "kind": "handoff", "level": "external",
            "occurred_at": "2026-12-15T22:10:00+01:00",
            "refs": [
                { "kind": "commit", "id": "e4824cf" },
                { "kind": "file", "id": "/Users/someone/Development/marlotte/.marlotte/crew/evidence/r1/log.txt", "sha256": sha },
            ],
            "body": { "from": "first-mate", "in_flight": ["R1 review"], "next": "Fix findings", "questions": [] },
        }),
    );
    let page = h.entries(json!({ "voyage": "r1" }));
    assert_eq!(page.entries.len(), 2);
    assert_eq!(page.next_after, None);
    let entry = serde_json::to_value(&page.entries[1]).unwrap();
    assert_eq!(entry["id"], json!(id));
    assert_eq!(entry["kind"], json!("handoff"));
    assert_eq!(entry["level"], json!("external"));
    assert_eq!(entry["trust"], json!("asserted"), "nobody is authenticated yet");
    assert_eq!(entry["caller"], json!("agent:first-mate"));
    assert_eq!(entry["occurred_at"], json!("2026-12-15T21:10:00Z"));
    assert_eq!(entry["recorded_at"], json!("2026-12-16T09:00:00Z"));
    assert_eq!(entry["key"], json!("k-handback"));
    assert_eq!(entry["refs"][1]["sha256"], json!(sha));
    assert_eq!(entry["body"]["next"], json!("Fix findings"));
    assert!(page.entries[0].seq < page.entries[1].seq);

    let events: Vec<_> = h.engine.read_events(None, None).unwrap().events;
    let recorded: Vec<_> = events.iter().filter(|e| e.kind == "voyage.recorded").collect();
    assert_eq!(recorded.len(), 2);
    assert_eq!(recorded[1].data["entry"], json!(id));
    assert_eq!(recorded[1].data["kind"], json!("handoff"));
    assert_eq!(recorded[1].voyage.as_ref().unwrap().id, "r1");
    assert_eq!(recorded[1].voyage.as_ref().unwrap().kind, "voyage");
}

#[test]
fn a_record_without_an_idempotency_key_is_refused() {
    let h = Harness::new();
    let reply = h.call_as(&first_mate(), "voyage.record", voyage("r1"), None);
    let (code, message, field) = error(&reply);
    assert_eq!(code, ErrorCode::BadInput);
    assert_eq!(field, json!("idempotency_key"));
    assert!(message.contains("idempotency key"), "{message}");
    assert!(error(&h.call_as(&owner(), "voyage.entries", json!({ "voyage": "r1" }), None)).0 == ErrorCode::NotFound);
}

#[test]
fn an_idempotency_key_is_short_printable_ascii() {
    let h = Harness::new();
    for key in [String::new(), "k".repeat(129), "has space".to_owned(), "clé".to_owned(), "tab\there".to_owned()] {
        let reply = h.record(&key, voyage("r1"));
        let (code, _, field) = error(&reply);
        assert_eq!(code, ErrorCode::BadInput, "{key:?}");
        assert_eq!(field, json!("idempotency_key"), "{key:?}");
    }
    assert!(h.record(&"k".repeat(128), voyage("r1")).ok);
}

#[test]
fn a_repeated_record_returns_the_first_entry_even_after_the_engine_forgot_the_key() {
    let mut h = Harness::new();
    let first_reply = h.record("k1", voyage("r1"));
    let first = first_reply.result.clone().unwrap();
    let again = h.record("k1", voyage("r1"));
    assert!(again.ok);
    assert_eq!(again.receipt.id, first_reply.receipt.id, "within 90 days the reply is the first one, receipt and all");
    assert_eq!(again.result.unwrap(), first);

    // The dispatch-level memory of keys is kept 90 days. The journal holds its own key for the Voyage's life.
    h = h.reopen();
    h.db().execute("DELETE FROM idempotency", []).unwrap();
    let later = h.record("k1", voyage("r1"));
    assert!(later.ok, "{:?}", later.error);
    assert_ne!(later.receipt.id, first_reply.receipt.id, "after that, the same entry under a new receipt");
    assert_eq!(later.result.unwrap(), first);
    assert_eq!(h.entries(json!({ "voyage": "r1" })).entries.len(), 1);
    let announced = h.engine.read_events(None, None).unwrap().events.iter().filter(|e| e.kind == "voyage.recorded").count();
    assert_eq!(announced, 1, "a replay announces nothing new");

    let mut other = voyage("r1");
    other["body"]["status"] = json!("held");
    let reused = h.record("k1", other);
    assert_eq!(error(&reused).0, ErrorCode::Refused);
    assert_eq!(reason(&reused), json!("idempotency_key_reused"));

    // Keys belong to their caller: the owner's k1 is a different call.
    let mut owners = voyage("r1");
    owners["body"]["status"] = json!("held");
    assert!(h.record_as(&owner(), "k1", owners).ok);
}

#[test]
fn an_unknown_outcome_is_settled_by_reading_entries_by_key() {
    let h = Harness::new();
    h.put("k-voyage", voyage("r1"));
    let id = h.put("k-assign", assignment("r1", "engine"));
    let page = h.entries_as(&first_mate(), json!({ "voyage": "r1", "key": "k-assign" }));
    assert_eq!(page.entries.len(), 1);
    assert_eq!(page.entries[0].id, id);
    assert!(h.entries_as(&first_mate(), json!({ "voyage": "r1", "key": "k-never-sent" })).entries.is_empty());
    // A key is the caller's own: another caller's key finds nothing, as it does in voyage.record.
    assert!(h.entries(json!({ "voyage": "r1", "key": "k-assign" })).entries.is_empty());
}

#[test]
fn an_unknown_voyage_is_not_found_and_must_start_with_a_voyage_entry() {
    let h = Harness::new();
    for (op, input) in [
        ("voyage.entries", json!({ "voyage": "nowhere" })),
        ("voyage.brief", json!({ "voyage": "nowhere" })),
    ] {
        let (code, message, _) = error(&h.call_as(&owner(), op, input, None));
        assert_eq!(code, ErrorCode::NotFound, "{op}");
        assert!(message.contains("nowhere"), "{message}");
    }
    let (code, message, _) = error(&h.record("k", assignment("nowhere", "engine")));
    assert_eq!(code, ErrorCode::NotFound);
    assert!(message.contains("voyage entry first"), "{message}");
    let mut bad = voyage("Not A Slug");
    let (code, _, field) = error(&h.record("k2", bad.clone()));
    assert_eq!((code, field), (ErrorCode::BadInput, json!("voyage")));
    bad["voyage"] = json!("ok");
    bad["body"]["scope"] = json!("fleet");
    let (code, _, field) = error(&h.record("k3", bad));
    assert_eq!((code, field), (ErrorCode::BadInput, json!("body.scope")));
}

#[test]
fn refs_into_a_providers_private_store_are_refused() {
    let h = Harness::new();
    h.put("k-voyage", voyage("r1"));
    let home = std::env::var("HOME").unwrap();
    for (n, id) in [
        "~/.claude/projects/x/session.jsonl".to_owned(),
        "~/.codex/sessions/rollout.jsonl".to_owned(),
        format!("{home}/.claude/projects/x/session.jsonl"),
        format!("{home}/.CODEX/sessions/rollout.jsonl"),
        format!("{home}/Development/../.claude/settings.json"),
        format!("{home}/.claude"),
    ]
    .into_iter()
    .enumerate()
    {
        let mut input = assignment("r1", "engine");
        input["refs"] = json!([{ "kind": "file", "id": id }]);
        let reply = h.record(&format!("k-file-{n}"), input);
        let (code, message, field) = error(&reply);
        assert_eq!(code, ErrorCode::Refused, "{id}");
        assert_eq!(reason(&reply), json!("provider_store"), "{id}");
        assert_eq!(field, Value::Null);
        assert!(message.contains("private store"), "{message}");
    }
    for (n, (kind, id)) in [
        ("url", format!("file://{home}/.claude/history.jsonl")),
        ("url", format!("file://localhost{home}/.claude/history.jsonl")),
        ("url", format!("file:{home}/.claude/history.jsonl")),
        ("url", format!("file://{home}/%2Eclaude/history.jsonl")),
        ("url", format!("{home}/.claude/history.jsonl")),
        ("commit", "~/.codex/sessions/rollout.jsonl".to_owned()),
        ("pr", format!("{home}/.claude/projects/x")),
        ("commit", format!("file://{home}/.claude/projects/secret.jsonl")),
        ("branch", format!("FILE:{home}/.codex/sessions/x.jsonl")),
        ("file", format!("file://localhost{home}/.claude/projects/secret.jsonl")),
    ]
    .into_iter()
    .enumerate()
    {
        let mut input = assignment("r1", "engine");
        input["refs"] = json!([{ "kind": kind, "id": id }]);
        assert_eq!(reason(&h.record(&format!("k-url-{n}"), input)), json!("provider_store"), "{kind} {id}");
    }

    for (n, (id, sha)) in [
        ("~someone/notes.txt", None),
        ("$HOME/.claude/x", None),
        (" ~/.claude/x", None),
        ("../outside.txt", None),
        ("", None),
        ("docs/fleet/api.md", Some("ABC")),
        ("docs/fleet/api.md", Some(&*"A".repeat(64))),
    ]
    .into_iter()
    .enumerate()
    {
        let mut input = assignment("r1", "engine");
        input["refs"] = json!([{ "kind": "file", "id": id, "sha256": sha }]);
        let (code, _, field) = error(&h.record(&format!("k-bad-{n}"), input));
        assert_eq!(code, ErrorCode::BadInput, "{id}");
        assert!(field.as_str().unwrap().starts_with("refs[0]"), "{field}");
    }
    for (n, id) in ["file://example.com/x", "file:relative/x", "file:///x/%zz"].into_iter().enumerate() {
        let mut input = assignment("r1", "engine");
        input["refs"] = json!([{ "kind": "url", "id": id }]);
        assert_eq!(error(&h.record(&format!("k-bad-url-{n}"), input)).0, ErrorCode::BadInput, "{id}");
    }
    let mut fine = assignment("r1", "engine");
    fine["refs"] = json!([
        { "kind": "file", "id": "docs/fleet/api.md", "sha256": "0".repeat(64) },
        { "kind": "file", "id": "~/Development/marlotte/.claude/agents/ux-reviewer.md" },
        { "kind": "url", "id": "https://example.com/.claude/x" },
        { "kind": "branch", "id": "engine/r1-voyage-journal" },
    ]);
    assert!(h.record("k-fine", fine).ok, "a project's own .claude folder is not a provider's store");
}

#[test]
fn only_the_engine_writes_supervised_entries() {
    let h = Harness::new();
    let mut input = voyage("r1");
    input["level"] = json!("supervised");
    let reply = h.record("k", input);
    assert_eq!(error(&reply).0, ErrorCode::Refused);
    assert_eq!(reason(&reply), json!("supervised_is_engine_only"));
}

#[test]
fn an_entry_over_its_size_is_refused() {
    let h = Harness::new();
    h.put("k-voyage", voyage("r1"));
    let mut big = assignment("r1", "engine");
    big["body"]["holder"]["role"] = json!("x".repeat(4100));
    assert_eq!(error(&h.record("k-big", big)).0, ErrorCode::TooLarge);
    let handoff = json!({
        "voyage": "r1", "kind": "handoff", "level": "recorded",
        "body": { "from": "first-mate", "next": "y".repeat(1100) },
    });
    let (code, message, _) = error(&h.record("k-handoff", handoff));
    assert_eq!(code, ErrorCode::TooLarge);
    assert!(message.contains("1024"), "{message}");
    let mut unknown = voyage("r2");
    unknown["colour"] = json!("red");
    assert_eq!(error(&h.record("k-unknown", unknown)).0, ErrorCode::BadInput);
}

#[test]
fn an_entry_supersedes_only_an_earlier_one_of_its_voyage_and_kind() {
    let h = Harness::new();
    let r1 = h.put("k-voyage", voyage("r1"));
    h.put("k-voyage-2", voyage("r2"));
    let a = h.put("k-assign", assignment("r1", "engine"));
    let mut wrong_kind = voyage("r1");
    wrong_kind["supersedes"] = json!(a);
    assert_eq!(error(&h.record("k1", wrong_kind)).2, json!("supersedes"));
    let mut wrong_voyage = assignment("r2", "engine");
    wrong_voyage["supersedes"] = json!(a);
    assert_eq!(error(&h.record("k2", wrong_voyage)).2, json!("supersedes"));
    let mut missing = voyage("r1");
    missing["supersedes"] = json!("ve_missing");
    assert_eq!(error(&h.record("k3", missing)).2, json!("supersedes"));
    let mut held = voyage("r1");
    held["supersedes"] = json!(r1);
    held["body"]["status"] = json!("held");
    assert!(h.record("k4", held).ok);
    let handback = json!({
        "voyage": "r1", "kind": "handback", "level": "recorded",
        "body": { "assignment": "ve_missing", "outcome": "done" },
    });
    assert_eq!(error(&h.record("k5", handback)).2, json!("body.assignment"));
}

fn decision(slug: &str, status: &str) -> Value {
    json!({
        "voyage": slug, "kind": "decision", "level": "recorded",
        "body": { "question": "Which schema number?", "status": status, "waiting_on": "owner" },
    })
}

fn superseding(mut entry: Value, earlier: &str) -> Value {
    entry["supersedes"] = json!(earlier);
    entry
}

fn handback(slug: &str, assignment: &str) -> Value {
    json!({
        "voyage": slug, "kind": "handback", "level": "recorded",
        "body": { "assignment": assignment, "outcome": "Journal recorded" },
    })
}

fn acceptance(slug: &str, assignment: &str) -> Value {
    json!({
        "voyage": slug, "kind": "acceptance", "level": "recorded",
        "body": { "assignment": assignment, "accepted_by": "owner", "judgment": "fine" },
    })
}

fn returning(slug: &str, assignment: &str, handback: &str) -> Value {
    json!({
        "voyage": slug, "kind": "return", "level": "recorded",
        "body": { "assignment": assignment, "handback": handback, "reason": "The race test is missing." },
    })
}

#[test]
fn an_entry_is_superseded_at_most_once() {
    let h = Harness::new();
    h.put("k-voyage", voyage("r1"));
    let q = h.put("k-q", decision("r1", "requested"));
    let r1_reply = h.record("k-r1", superseding(decision("r1", "resolved"), &q));
    assert!(r1_reply.ok, "{:?}", r1_reply.error);
    let r1 = r1_reply.result.clone().unwrap();
    let r1_id = r1["id"].as_str().unwrap().to_owned();

    let second = h.record("k-r2", superseding(decision("r1", "requested"), &q));
    let (code, message, _) = error(&second);
    assert_eq!(code, ErrorCode::Refused);
    assert_eq!(reason(&second), json!("already_superseded"));
    assert!(message.contains(&q) && message.contains(&r1_id), "{message}");
    assert_eq!(second.error.as_ref().unwrap().details["successor"], json!(r1_id));

    // A retry of the first supersede with its own key is the same entry, not a second successor.
    let retry = h.record("k-r1", superseding(decision("r1", "resolved"), &q));
    assert!(retry.ok, "{:?}", retry.error);
    assert_eq!(retry.result.unwrap(), r1, "same id and seq");

    // The chain goes on from its newest entry.
    let r3 = h.put("k-r3", superseding(decision("r1", "requested"), &r1_id));
    let again = h.record("k-r4", superseding(decision("r1", "requested"), &r1_id));
    assert_eq!(reason(&again), json!("already_superseded"));
    assert!(error(&again).1.contains(&r3));

    let page = h.entries(json!({ "voyage": "r1" }));
    let successors: Vec<_> =
        page.entries.iter().filter(|e| e.supersedes.as_deref() == Some(q.as_str())).collect();
    assert_eq!(successors.len(), 1);
    assert_eq!(successors[0].id, r1_id);
    assert_eq!(page.entries.len(), 4, "the refused calls recorded nothing");
}

#[test]
fn of_two_writers_racing_to_supersede_one_entry_one_wins() {
    let h = Harness::new();
    h.put("k-voyage", voyage("r1"));
    let q = h.put("k-q", decision("r1", "requested"));
    let path = h.dir.path().join("Engine");
    let barrier = Arc::new(Barrier::new(2));
    let writers: Vec<_> = ["k-a", "k-b"]
        .into_iter()
        .map(|key| {
            let (path, barrier, clock, q) = (path.clone(), barrier.clone(), h.clock.clone(), q.clone());
            thread::spawn(move || {
                // Each writer has its own Engine, so its own connection to the store.
                let engine = Engine::open_with_clock(path, clock).unwrap();
                barrier.wait();
                let call = Call::new("voyage.record", superseding(decision("r1", "resolved"), &q))
                    .with_idempotency_key(key);
                engine.dispatch(call, &first_mate())
            })
        })
        .collect();
    let replies: Vec<Reply> = writers.into_iter().map(|w| w.join().unwrap()).collect();
    let won: Vec<_> = replies.iter().filter(|r| r.ok).collect();
    let lost: Vec<_> = replies.iter().filter(|r| !r.ok).collect();
    assert_eq!((won.len(), lost.len()), (1, 1), "{replies:?}");
    assert_eq!(error(lost[0]).0, ErrorCode::Refused);
    assert_eq!(reason(lost[0]), json!("already_superseded"));
    let winner = won[0].result.as_ref().unwrap()["id"].clone();
    assert!(error(lost[0]).1.contains(winner.as_str().unwrap()));
    let page = h.entries(json!({ "voyage": "r1" }));
    assert_eq!(page.entries.iter().filter(|e| e.supersedes.as_deref() == Some(q.as_str())).count(), 1);
}

#[test]
fn a_returned_assignment_stays_open_and_shows_why() {
    let h = Harness::new();
    h.put("k-voyage", voyage("r1"));
    let a = h.put("k-a", assignment("r1", "engine"));
    let hb = h.put("k-hb", handback("r1", &a));
    let back = h.put("k-return", returning("r1", &a, &hb));

    let brief = h.brief_v(2, "r1");
    assert_eq!(brief.assignments.len(), 1, "a return is not an acceptance");
    assert_eq!(brief.assignments[0].entry, a);
    assert_eq!(serde_json::to_value(brief.assignments[0].last_kind).unwrap(), json!("return"));
    assert_eq!(brief.handbacks.len(), 1);
    let returned = brief.handbacks[0].returned.as_ref().expect("the handback says it was returned");
    assert_eq!(returned.entry, back);
    assert_eq!(returned.reason, "The race test is missing.");

    // Version 1 of the brief does not name a kind it does not know.
    let v1 = h.brief_v(1, "r1");
    assert_eq!(v1.assignments.len(), 1);
    assert_eq!(serde_json::to_value(v1.assignments[0].last_kind).unwrap(), json!("handback"));

    // A second handback is not returned until someone returns it, and accepting it closes the assignment.
    let hb2 = h.put("k-hb2", handback("r1", &a));
    let brief = h.brief_v(2, "r1");
    let second = brief.handbacks.iter().find(|b| b.entry == hb2).unwrap();
    assert!(second.returned.is_none());
    h.put("k-accept", acceptance("r1", &a));
    assert!(h.brief_v(2, "r1").assignments.is_empty());

    let events = h.engine.read_events(None, None).unwrap().events;
    let recorded: Vec<_> = events.iter().filter(|e| e.kind == "voyage.recorded").collect();
    let of_return = recorded.iter().find(|e| e.data["entry"] == json!(back)).unwrap();
    assert_eq!((of_return.v, &of_return.data["kind"]), (2, &json!("return")));
    assert!(recorded.iter().filter(|e| e.data["entry"] != json!(back)).all(|e| e.v == 1));
}

#[test]
fn a_return_can_be_superseded_by_its_author() {
    let h = Harness::new();
    h.put("k-voyage", voyage("r1"));
    let a = h.put("k-a", assignment("r1", "engine"));
    let hb = h.put("k-hb", handback("r1", &a));
    let back = h.put("k-return", returning("r1", &a, &hb));
    let mut fixed = superseding(returning("r1", &a, &hb), &back);
    fixed["body"]["reason"] = json!("The race test and the docs are missing.");
    let fixed = h.put("k-return-2", fixed);
    let brief = h.brief_v(2, "r1");
    let returned = brief.handbacks[0].returned.as_ref().unwrap();
    assert_eq!(returned.entry, fixed);
    assert_eq!(returned.reason, "The race test and the docs are missing.");

    // Superseding changes only the reason: another handback or assignment is another return.
    let hb2 = h.put("k-hb-2", handback("r1", &a));
    let moved = h.record("k-return-3", superseding(returning("r1", &a, &hb2), &fixed));
    assert_eq!(error(&moved).0, ErrorCode::BadInput);
    assert_eq!(error(&moved).2, json!("body.handback"));
    assert!(error(&moved).1.contains(&hb), "{}", error(&moved).1);
    let b = h.put("k-b", assignment("r1", "ui"));
    let hb_b = h.put("k-hb-b", handback("r1", &b));
    let elsewhere = h.record("k-return-4", superseding(returning("r1", &b, &hb_b), &fixed));
    assert_eq!(error(&elsewhere).2, json!("body.assignment"));
    assert_eq!(h.brief_v(2, "r1").handbacks.iter().filter(|b| b.returned.is_some()).count(), 1);
}

#[test]
fn an_accepted_assignment_cannot_be_returned() {
    let h = Harness::new();
    h.put("k-voyage", voyage("r1"));
    let a = h.put("k-a", assignment("r1", "engine"));
    let hb = h.put("k-hb", handback("r1", &a));
    let accepted = h.put("k-accept", acceptance("r1", &a));
    let reply = h.record("k-return", returning("r1", &a, &hb));
    assert_eq!(error(&reply).0, ErrorCode::Refused);
    assert_eq!(reason(&reply), json!("already_accepted"));
    assert!(error(&reply).1.contains(&accepted));

    // An acceptance is superseded only by another acceptance, so a corrected acceptance still refuses it.
    let mut again = acceptance("r1", &a);
    again["supersedes"] = json!(accepted);
    h.put("k-accept-2", again);
    assert_eq!(reason(&h.record("k-return-2", returning("r1", &a, &hb))), json!("already_accepted"));
}

#[test]
fn a_return_names_a_live_handback_of_its_assignment() {
    let h = Harness::new();
    h.put("k-voyage", voyage("r1"));
    h.put("k-voyage-2", voyage("r2"));
    let a = h.put("k-a", assignment("r1", "engine"));
    let other = h.put("k-other", assignment("r1", "ui"));
    let elsewhere = h.put("k-elsewhere", assignment("r2", "engine"));
    let hb = h.put("k-hb", handback("r1", &a));
    let hb_other = h.put("k-hb-other", handback("r1", &other));
    let hb_elsewhere = h.put("k-hb-elsewhere", handback("r2", &elsewhere));
    let note = h.put("k-decision", decision("r1", "requested"));

    for (key, handback) in [
        ("k1", "ve_missing".to_owned()),
        ("k2", hb_other.clone()),
        ("k3", hb_elsewhere),
        ("k4", note),
        ("k5", a.clone()),
    ] {
        let reply = h.record(key, returning("r1", &a, &handback));
        assert_eq!(error(&reply).0, ErrorCode::BadInput, "{key}");
        assert_eq!(error(&reply).2, json!("body.handback"), "{key}");
    }
    // The assignment rule is the one every kind that names an assignment keeps.
    assert_eq!(error(&h.record("k6", returning("r1", &hb, &hb))).2, json!("body.assignment"));
    assert_eq!(error(&h.record("k7", returning("r1", "ve_missing", &hb))).2, json!("body.assignment"));

    // A superseded handback is not live: return the one that replaced it.
    let mut corrected = handback("r1", &a);
    corrected["supersedes"] = json!(hb);
    let hb2 = h.put("k-hb-2", corrected);
    assert_eq!(error(&h.record("k8", returning("r1", &a, &hb))).2, json!("body.handback"));
    assert!(h.record("k9", returning("r1", &a, &hb2)).ok);

    let mut extra = returning("r1", &a, &hb2);
    extra["body"]["colour"] = json!("red");
    assert_eq!(error(&h.record("k10", extra)).0, ErrorCode::BadInput);
}

#[test]
fn version_1_of_record_refuses_a_return() {
    let h = Harness::new();
    h.put("k-voyage", voyage("r1"));
    let a = h.put("k-a", assignment("r1", "engine"));
    let hb = h.put("k-hb", handback("r1", &a));
    let reply = h.record_v(1, "k-return", returning("r1", &a, &hb));
    assert_eq!(error(&reply).0, ErrorCode::BadInput);
    assert_eq!(error(&reply).2, json!("kind"));
    assert_eq!(h.entries(json!({ "voyage": "r1" })).entries.len(), 3, "nothing was recorded");
    // Every other kind still records at version 1, and the same key at version 2 is a fresh call.
    assert!(h.record_v(1, "k-hb-2", handback("r1", &a)).ok);
    assert!(h.record_v(2, "k-return", returning("r1", &a, &hb)).ok);
}

#[test]
fn version_1_of_entries_leaves_out_returns_and_pages_past_them() {
    let h = Harness::new();
    h.put("k-voyage", voyage("r1"));
    let a = h.put("k-a", assignment("r1", "engine"));
    let hb = h.put("k-hb", handback("r1", &a));
    let back = h.put("k-return", returning("r1", &a, &hb));
    let handoff = h.put("k-handoff", json!({
        "voyage": "r1", "kind": "handoff", "level": "recorded",
        "body": { "from": "first-mate", "next": "Fix the race test" },
    }));

    // Version 2 lists every kind.
    let all = h.entries_v(2, json!({ "voyage": "r1" })).result.unwrap();
    let ids: Vec<_> = all["entries"].as_array().unwrap().iter().map(|e| e["id"].as_str().unwrap()).collect();
    assert_eq!(ids.len(), 5);
    assert!(ids.contains(&back.as_str()));
    let only = h.entries_v(2, json!({ "voyage": "r1", "kind": "return" })).result.unwrap();
    assert_eq!(only["entries"].as_array().unwrap().len(), 1);
    assert_eq!(only["entries"][0]["kind"], json!("return"));

    // Version 1 never yields one, and pages across it one entry at a time.
    let mut seen = Vec::new();
    let mut after = None::<u64>;
    loop {
        let mut input = json!({ "voyage": "r1", "limit": 1 });
        if let Some(after) = after {
            input["after"] = json!(after);
        }
        let reply = h.entries_v(1, input);
        assert!(reply.ok, "{:?}", reply.error);
        let page = reply.result.unwrap();
        for entry in page["entries"].as_array().unwrap() {
            assert_ne!(entry["kind"], json!("return"));
            seen.push(entry["id"].as_str().unwrap().to_owned());
        }
        match page["next_after"].as_u64() {
            Some(next) => after = Some(next),
            None => break,
        }
    }
    assert_eq!(seen.len(), 4, "{seen:?}");
    assert_eq!(seen.last(), Some(&handoff), "the entry after the return is reached");
    assert!(!seen.contains(&back));

    // Asking version 1 for the kind it does not have is refused, as before version 2 existed.
    let reply = h.entries_v(1, json!({ "voyage": "r1", "kind": "return" }));
    assert_eq!(error(&reply).0, ErrorCode::BadInput);
    assert_eq!(error(&reply).2, json!("kind"));

    // The version 1 brief still reads the rest of the journal.
    let v1 = h.brief_v(1, "r1");
    assert_eq!(v1.handoff.as_ref().unwrap().body.next, "Fix the race test");
    assert_eq!(v1.assignments.len(), 1);
}

#[test]
fn an_older_handback_can_be_returned_while_a_newer_one_waits() {
    let h = Harness::new();
    h.put("k-voyage", voyage("r1"));
    let a = h.put("k-a", assignment("r1", "engine"));
    let older = h.put("k-hb-1", handback("r1", &a));
    let newer = h.put("k-hb-2", handback("r1", &a));
    // Both are live handbacks of the assignment, so either may be returned. Only the one named shows it.
    let back = h.put("k-return", returning("r1", &a, &older));
    let brief = h.brief_v(2, "r1");
    assert_eq!(brief.assignments.len(), 1, "still open");
    let of = |id: &str| brief.handbacks.iter().find(|b| b.entry == id).unwrap().returned.clone();
    assert_eq!(of(&older).unwrap().entry, back);
    assert!(of(&newer).is_none(), "the newer handback is not returned by it");
}

#[test]
fn the_list_shows_each_voyage_at_its_lowest_level() {
    let h = Harness::new();
    h.put("k1", voyage("r1"));
    h.put("k2", assignment("r1", "engine"));
    let mut v2 = voyage("v2");
    v2["level"] = json!("external");
    v2["body"]["scope"] = json!("mission:dogfood");
    h.put("k3", v2);
    let mut held = voyage("r1");
    held["body"]["status"] = json!("held");
    h.put("k4", held);
    let list = h.read("voyage.list", json!({}));
    let voyages = list["voyages"].as_array().unwrap();
    assert_eq!(voyages.len(), 2);
    let r1 = voyages.iter().find(|v| v["voyage"] == "r1").unwrap();
    assert_eq!(r1["status"], json!("held"), "the latest voyage entry wins");
    assert_eq!(r1["level"], json!("recorded"));
    assert_eq!(r1["scope"], json!("ship"));
    assert_eq!(r1["entries"], json!(3));
    let mut external = assignment("r1", "ui");
    external["level"] = json!("external");
    h.put("k5", external);
    let list = h.read("voyage.list", json!({ "scope": "ship" }));
    assert_eq!(list["voyages"].as_array().unwrap().len(), 1);
    assert_eq!(list["voyages"][0]["level"], json!("external"), "never stronger than its weakest part");
    let mut moved = voyage("r1");
    moved["body"]["scope"] = json!("mission:dogfood");
    assert_eq!(error(&h.record("k6", moved)).2, json!("body.scope"), "the first entry fixes the scope");
}

#[test]
fn the_brief_folds_open_work_and_stays_within_eight_kilobytes() {
    let h = Harness::new();
    h.put("v", voyage("r1"));
    h.put("plan", json!({
        "voyage": "r1", "kind": "plan", "level": "recorded",
        "body": { "revision": 1, "steps": [
            { "id": "engine", "title": "Engine journal", "role": "engine", "status": "running" },
            { "id": "ui", "title": "Journal view", "role": "desktop", "needs": ["engine"], "status": "waiting" },
        ]},
    }));
    let done = h.put("a-done", assignment("r1", "docs"));
    let open = h.put("a-open", assignment("r1", "engine"));
    h.put("accept", json!({
        "voyage": "r1", "kind": "acceptance", "level": "recorded",
        "body": { "assignment": done, "accepted_by": "owner", "judgment": "fine" },
    }));
    let asked = h.put("d1", json!({
        "voyage": "r1", "kind": "decision", "level": "recorded",
        "body": { "question": "Which schema number?", "status": "requested", "waiting_on": "owner" },
    }));
    h.put("d2", json!({
        "voyage": "r1", "kind": "decision", "level": "recorded", "supersedes": asked,
        "body": { "question": "Which schema number?", "status": "resolved", "resolution": "4" },
    }));
    h.put("d3", json!({
        "voyage": "r1", "kind": "decision", "level": "recorded",
        "body": { "question": "Ship it?", "recommendation": "yes", "status": "requested", "waiting_on": "owner" },
    }));
    h.put("hb", json!({
        "voyage": "r1", "kind": "handback", "level": "recorded",
        "refs": [{ "kind": "commit", "id": "e4824cf" }],
        "body": { "assignment": open, "outcome": "Journal recorded", "commits": ["e4824cf"] },
    }));
    h.put("check", json!({
        "voyage": "r1", "kind": "verification", "level": "recorded",
        "refs": [{ "kind": "file", "id": "/private/tmp/r1/test.log", "sha256": "b".repeat(64) }],
        "body": { "assignment": open, "candidate": "e4824cf", "command": "cargo test", "exit_code": 0,
                  "run_by": "reviewer", "independent": true },
    }));
    h.put("handoff", json!({
        "voyage": "r1", "kind": "handoff", "level": "recorded",
        "body": { "from": "first-mate", "next": "Review R1" },
    }));
    let (brief, size) = h.brief("r1");
    assert!(size <= 8192);
    assert_eq!(brief.voyage.title, "Voyage journal");
    assert_eq!(brief.plan.as_ref().unwrap().steps.len(), 2);
    assert_eq!(brief.assignments.len(), 1, "the accepted assignment is not open");
    assert_eq!(brief.assignments[0].entry, open);
    assert_eq!(serde_json::to_value(brief.assignments[0].last_kind).unwrap(), json!("verification"));
    assert_eq!(brief.decisions.len(), 1, "the resolved decision is not open");
    assert_eq!(brief.decisions[0].question, "Ship it?");
    assert_eq!(brief.decisions[0].waiting_on.as_deref(), Some("owner"));
    assert_eq!(brief.handbacks.len(), 1);
    assert_eq!(brief.handbacks[0].checks.len(), 1);
    assert!(brief.handbacks[0].checks[0].independent);
    assert_eq!(brief.handoff.as_ref().unwrap().body.next, "Review R1");
    assert_eq!(brief.omitted, Default::default());

    // Far more than fits: every section is cut to stay within the cap, and says how much it left out.
    let long = "z".repeat(900);
    for n in 0..40 {
        let mut a = assignment("r1", &format!("step-{n}"));
        a["body"]["holder"]["role"] = json!(long);
        let id = h.put(&format!("a{n}"), a);
        h.put(&format!("d{n}x"), json!({
            "voyage": "r1", "kind": "decision", "level": "recorded",
            "body": { "question": long, "recommendation": long, "status": "requested" },
        }));
        h.put(&format!("h{n}"), json!({
            "voyage": "r1", "kind": "handback", "level": "recorded",
            "body": { "assignment": id, "outcome": long },
        }));
    }
    let steps: Vec<Value> = (0..30)
        .map(|n| json!({ "id": format!("s{n}"), "title": "t".repeat(80), "status": "queued" }))
        .collect();
    h.put("plan2", json!({
        "voyage": "r1", "kind": "plan", "level": "recorded", "body": { "revision": 2, "steps": steps },
    }));
    let (brief, size) = h.brief("r1");
    assert!(size <= 8192, "{size} bytes");
    assert!(brief.omitted.assignments > 0 && brief.omitted.decisions > 0 && brief.omitted.handbacks > 0, "{:?}", brief.omitted);
    assert_eq!(brief.plan.as_ref().unwrap().revision, 2);
    assert!(brief.handoff.is_some(), "the handoff is kept");
    assert_eq!(brief.voyage.through, h.entries(json!({ "voyage": "r1", "limit": 500 })).entries.last().unwrap().seq);

    // Version 3: rows only for the assignments the brief kept, and a trimmed assignment's row gives its room back,
    // so the brief stops trimming within one item of the cap.
    let mut call = Call::new("voyage.brief", json!({ "voyage": "r1" }));
    call.v = Some(3);
    let v3 = h.engine.dispatch(call, &owner()).result.unwrap();
    let size = serde_json::to_vec(&v3).unwrap().len();
    let kept: Vec<&Value> = v3["assignments"].as_array().unwrap().iter().map(|a| &a["entry"]).collect();
    let rows: Vec<&Value> = v3["underway"].as_array().unwrap().iter().map(|r| &r["assignment"]).collect();
    assert_eq!(rows, kept, "one row per kept assignment, in its order");
    assert!(kept.len() < 8, "some of the eight newest assignments were trimmed: {}", kept.len());
    let largest = ["assignments", "decisions", "handbacks", "underway"]
        .iter()
        .flat_map(|section| v3[section].as_array().unwrap())
        .chain(v3["plan"]["steps"].as_array().unwrap())
        .map(|item| serde_json::to_vec(item).unwrap().len() + 1)
        .max()
        .unwrap();
    assert!(size <= 8192 && 8192 - size < 2 * largest, "{size} bytes; the largest item is {largest}");
}

#[test]
fn reading_needs_voyage_read_and_writing_needs_voyage_write() {
    let h = Harness::new();
    h.put("k", voyage("r1"));
    let reader = Caller::network(CallerKind::App, "pocket", "dev-1", [Permission::VoyageRead].into_iter().collect::<Grants>());
    assert!(h.call_as(&reader, "voyage.list", json!({}), None).ok);
    let (code, _, _) = error(&h.call_as(&reader, "voyage.record", voyage("r2"), Some("k2")));
    assert_eq!(code, ErrorCode::Forbidden);
    let nobody = Caller::network(CallerKind::App, "pocket", "dev-1", Grants::default());
    assert_eq!(error(&h.call_as(&nobody, "voyage.brief", json!({ "voyage": "r1" }), None)).0, ErrorCode::Forbidden);
}

#[test]
fn entries_cannot_be_changed_or_removed_in_the_store() {
    let h = Harness::new();
    h.put("k", voyage("r1"));
    let db = h.db();
    assert!(db.execute("UPDATE voyage_entries SET level = 'supervised'", []).is_err());
    assert!(db.execute("DELETE FROM voyage_entries", []).is_err());
    // INSERT OR REPLACE would remove the row it collides with, so a colliding insert is refused outright.
    let columns = "voyage, kind, trust, caller_kind, caller_id, occurred_at, recorded_at, supersedes, refs, body, call";
    for (n, (seq, id, key)) in [("seq", "id", "key"), ("seq", "'other'", "'other'"), ("NULL", "id", "'other'"), ("NULL", "'other'", "key")]
        .into_iter()
        .enumerate()
    {
        let sql = format!(
            "INSERT OR REPLACE INTO voyage_entries (seq, id, key, level, {columns})
             SELECT {seq}, {id}, {key}, 'supervised', {columns} FROM voyage_entries"
        );
        assert!(db.execute(&sql, []).is_err(), "case {n}: {sql}");
    }
    assert_eq!(h.entries(json!({ "voyage": "r1" })).entries[0].level, marlotte_engine::api::Level::Recorded);
    assert_eq!(h.entries(json!({ "voyage": "r1" })).entries.len(), 1);
}

#[test]
fn entries_page_in_order() {
    let h = Harness::new();
    h.put("k0", voyage("r1"));
    for n in 1..5 {
        h.put(&format!("k{n}"), assignment("r1", &format!("s{n}")));
    }
    let first = h.entries(json!({ "voyage": "r1", "limit": 3 }));
    assert_eq!(first.entries.len(), 3);
    let next = h.entries(json!({ "voyage": "r1", "limit": 3, "after": first.next_after.unwrap() }));
    assert_eq!(next.entries.len(), 2);
    assert_eq!(next.next_after, None);
    let kinds = h.entries(json!({ "voyage": "r1", "kind": "voyage" }));
    assert_eq!(kinds.entries.len(), 1);
    assert_eq!(error(&h.call_as(&owner(), "voyage.entries", json!({ "voyage": "r1", "limit": 0 }), None)).2, json!("limit"));
}

#[test]
fn a_verification_names_its_log_with_a_sha256() {
    let h = Harness::new();
    h.put("v", voyage("r1"));
    let open = h.put("a", assignment("r1", "engine"));
    let check = |refs: Value| {
        json!({
            "voyage": "r1", "kind": "verification", "level": "recorded", "refs": refs,
            "body": { "assignment": open, "candidate": "e4824cf", "command": "cargo test", "exit_code": 0,
                      "run_by": "reviewer", "independent": true },
        })
    };
    for (n, refs) in [json!([]), json!([{ "kind": "file", "id": "/private/tmp/r1/test.log" }])].into_iter().enumerate() {
        let (code, _, field) = error(&h.record(&format!("c{n}"), check(refs)));
        assert_eq!(code, ErrorCode::BadInput);
        assert_eq!(field, json!("refs"));
    }
    assert!(h.record("c-ok", check(json!([{ "kind": "file", "id": "/private/tmp/r1/test.log", "sha256": "c".repeat(64) }]))).ok);
}

#[test]
fn a_handoff_from_a_caller_with_a_long_id_still_briefs() {
    let h = Harness::new();
    h.put("v", voyage("r1"));
    let long = Caller::socket(CallerKind::Agent, &"x".repeat(20_000), Some(501));
    let reply = h.record_as(&long, "h", json!({
        "voyage": "r1", "kind": "handoff", "level": "recorded",
        "body": { "from": "first-mate", "next": "Review R1" },
    }));
    assert!(reply.ok, "{:?}", reply.error);
    let (brief, size) = h.brief("r1");
    assert!(size <= 8192, "{size} bytes");
    assert_eq!(brief.handoff.unwrap().caller.chars().count(), 80);
}

#[test]
fn the_list_says_whether_any_assignment_has_been_recorded() {
    let h = Harness::new();
    let started = |h: &Harness| h.read("voyage.list", json!({}))["voyages"][0]["started"].clone();
    h.put("v", voyage("r1"));
    h.put("plan", json!({
        "voyage": "r1", "kind": "plan", "level": "recorded",
        "body": { "revision": 1, "steps": [{ "id": "engine", "title": "Engine", "role": "engine", "status": "running" }] },
    }));
    assert_eq!(started(&h), json!(false), "a plan alone, even running, is not started");
    h.put("a1", assignment("r1", "engine"));
    assert_eq!(started(&h), json!(true));
    let (brief, _) = h.brief("r1");
    assert_eq!(brief.voyage.started, Some(true), "the brief's summary carries it too");
}

#[test]
fn a_summary_without_started_or_waiting_reads_as_unknown() {
    let mut old = serde_json::to_value(h_summary()).unwrap();
    old.as_object_mut().unwrap().remove("started");
    old.as_object_mut().unwrap().remove("waiting");
    let read: marlotte_engine::api::VoyageSummary = serde_json::from_value(old).unwrap();
    assert_eq!((read.started, read.waiting), (None, None), "an older Engine's list is unknown, never false or 0");
}

fn h_summary() -> marlotte_engine::api::VoyageSummary {
    let h = Harness::new();
    h.put("v", voyage("r1"));
    let list = h.read("voyage.list", json!({}));
    serde_json::from_value(list["voyages"][0].clone()).unwrap()
}

#[test]
fn the_list_counts_the_live_decisions_waiting_on_the_owner() {
    let h = Harness::new();
    let waiting = |h: &Harness| h.read("voyage.list", json!({}))["voyages"][0]["waiting"].clone();
    h.put("v", voyage("r1"));
    assert_eq!(waiting(&h), json!(0));
    let asked = h.put("d1", decision("r1", "requested"));
    h.put("d2", decision("r1", "requested"));
    let mut elsewhere = decision("r1", "requested");
    elsewhere["body"]["waiting_on"] = json!("engine");
    h.put("d3", elsewhere);
    assert_eq!(waiting(&h), json!(2), "only decisions waiting on the owner");
    let mut resolved = superseding(decision("r1", "resolved"), &asked);
    resolved["body"]["resolution"] = json!("6");
    resolved["body"].as_object_mut().unwrap().remove("waiting_on");
    h.put("d4", resolved);
    assert_eq!(waiting(&h), json!(1), "a resolved decision no longer waits");
}

/// `voyage.brief` version 3's rows, by assignment.
fn underway(h: &Harness, voyage: &str) -> Vec<Value> {
    let mut call = Call::new("voyage.brief", json!({ "voyage": voyage }));
    call.v = Some(3);
    let reply = h.engine.dispatch(call, &owner());
    assert!(reply.ok, "voyage.brief v3 failed: {:?}", reply.error);
    let brief = reply.result.unwrap();
    assert!(brief["assignments"].is_array(), "version 2's brief is all there");
    brief["underway"].as_array().unwrap().clone()
}

fn staged(revision: u32, engine: &str, ui: &str) -> Value {
    json!({
        "voyage": "r1", "kind": "plan", "level": "recorded",
        "body": { "revision": revision, "steps": [
            { "id": "engine", "title": "Engine calls", "role": "engine", "status": engine },
            { "id": "ui", "title": "The rail", "role": "desktop", "needs": ["engine"], "status": ui },
        ]},
    })
}

fn at(h: &Harness, minute: u8) -> String {
    h.clock.set(time::macros::datetime!(2026-12-16 09:00:00 UTC) + time::Duration::minutes(minute.into()));
    format!("2026-12-16T09:{minute:02}:00Z")
}

#[test]
fn brief_3_folds_each_open_assignment_to_its_state_and_since() {
    let h = Harness::new();
    h.put("v", voyage("r1"));
    at(&h, 1);
    h.put("p1", staged(1, "running", "waiting"));
    let t2 = at(&h, 2);
    let engine = h.put("a-engine", assignment("r1", "engine"));
    let mut ui = assignment("r1", "ui");
    ui["body"]["holder"]["role"] = json!("desktop");
    let ui = h.put("a-ui", ui);
    let rows = underway(&h, "r1");
    assert_eq!(rows.len(), 2);
    assert_eq!(rows[0]["assignment"], json!(ui), "newest first");
    assert_eq!(rows[0]["state"], json!("blocked"));
    assert_eq!(rows[0]["waiting_on"], json!(["engine"]));
    assert_eq!(rows[0]["since"], json!(t2), "blocked before it was assigned, so blocked since its assignment");
    assert_eq!(rows[0]["step_title"], json!("The rail"));
    assert_eq!(rows[0]["role"], json!("desktop"));
    assert_eq!(rows[0]["voyage_title"], json!("Voyage journal"));
    assert_eq!(rows[1]["state"], json!("running"));
    assert_eq!(rows[1]["since"], json!(t2), "since its assignment");

    // Held: since the oldest plan of the unbroken held run.
    let t3 = at(&h, 3);
    h.put("p2", staged(2, "held", "waiting"));
    at(&h, 4);
    h.put("p3", staged(3, "held", "waiting"));
    let rows = underway(&h, "r1");
    assert_eq!((rows[1]["state"].clone(), rows[1]["since"].clone()), (json!("held"), json!(t3)));

    // Finished: a handback that was not returned.
    at(&h, 5);
    h.put("p4", staged(4, "running", "waiting"));
    let t6 = at(&h, 6);
    let handback = h.put("hb", handback("r1", &engine));
    assert_eq!((underway(&h, "r1")[1]["state"].clone(), underway(&h, "r1")[1]["since"].clone()), (json!("finished"), json!(t6)));

    // Returned: running again, since the return.
    let t7 = at(&h, 7);
    h.put("ret", returning("r1", &engine, &handback));
    let rows = underway(&h, "r1");
    assert_eq!((rows[1]["state"].clone(), rows[1]["since"].clone()), (json!("running"), json!(t7)));

    // Done in the plan but not accepted: ui is still blocked. Accepted: engine leaves, and ui runs.
    at(&h, 8);
    h.put("p5", staged(5, "done", "waiting"));
    assert_eq!(underway(&h, "r1")[0]["state"], json!("blocked"), "done is not enough without an acceptance");
    at(&h, 9);
    h.put("acc", acceptance("r1", &engine));
    let rows = underway(&h, "r1");
    assert_eq!(rows.len(), 1, "an accepted assignment is no longer underway");
    assert_eq!(rows[0]["state"], json!("running"));
    assert_eq!(rows[0]["waiting_on"], Value::Null);

    // A done Voyage has nothing underway.
    let mut done = voyage("r1");
    done["body"]["status"] = json!("done");
    h.put("v-done", done);
    assert!(underway(&h, "r1").is_empty());
}

#[test]
fn brief_3_reads_a_failed_step_and_resets_since_when_a_run_breaks_and_resumes() {
    let h = Harness::new();
    h.put("v", voyage("r1"));
    at(&h, 1);
    h.put("p1", staged(1, "running", "waiting"));
    at(&h, 2);
    h.put("a-engine", assignment("r1", "engine"));

    // Failed: since the plan that failed it, after the assignment.
    let t3 = at(&h, 3);
    h.put("p2", staged(2, "failed", "waiting"));
    at(&h, 4);
    h.put("p3", staged(3, "failed", "waiting"));
    let row = underway(&h, "r1")[0].clone();
    assert_eq!((row["state"].clone(), row["since"].clone()), (json!("failed"), json!(t3)), "the run began at p2");

    // Held, running again, then held again: the second held run starts its own since.
    at(&h, 5);
    h.put("p4", staged(4, "held", "waiting"));
    at(&h, 6);
    h.put("p5", staged(5, "running", "waiting"));
    assert_eq!(underway(&h, "r1")[0]["state"], json!("running"));
    let t7 = at(&h, 7);
    h.put("p6", staged(6, "held", "waiting"));
    at(&h, 8);
    h.put("p7", staged(7, "held", "waiting"));
    let row = underway(&h, "r1")[0].clone();
    assert_eq!((row["state"].clone(), row["since"].clone()), (json!("held"), json!(t7)), "the break reset since");
}

/// Review 2: blocked, then met, then blocked again when a later plan takes the need back out of done. The second
/// blocked run starts its own since, at the plan that broke the need, never the first blocked run's.
#[test]
fn brief_3_resets_since_when_a_met_need_is_reopened() {
    let h = Harness::new();
    h.put("v", voyage("r1"));
    at(&h, 1);
    h.put("p1", staged(1, "running", "waiting"));
    at(&h, 2);
    let engine = h.put("a-engine", assignment("r1", "engine"));
    let t3 = at(&h, 3);
    let mut ui = assignment("r1", "ui");
    ui["body"]["holder"]["role"] = json!("desktop");
    let ui = h.put("a-ui", ui);
    let row = |h: &Harness| underway(h, "r1").into_iter().find(|r| r["assignment"] == json!(ui)).unwrap();
    assert_eq!((row(&h)["state"].clone(), row(&h)["since"].clone()), (json!("blocked"), json!(t3)));

    // Met: engine done and accepted, so ui runs.
    at(&h, 4);
    h.put("p2", staged(2, "done", "waiting"));
    at(&h, 5);
    h.put("acc", acceptance("r1", &engine));
    assert_eq!(row(&h)["state"], json!("running"));

    // Reopened: a later plan puts engine back to running, so ui is blocked again, since that plan.
    let t6 = at(&h, 6);
    h.put("p3", staged(3, "running", "waiting"));
    at(&h, 7);
    h.put("p4", staged(4, "running", "waiting"));
    let row = row(&h);
    assert_eq!((row["state"].clone(), row["since"].clone()), (json!("blocked"), json!(t6)), "the met run reset since");
    assert_eq!(row["waiting_on"], json!(["engine"]));
}

#[test]
fn brief_2_has_no_underway() {
    let h = Harness::new();
    h.put("v", voyage("r1"));
    h.put("a", assignment("r1", "engine"));
    let mut call = Call::new("voyage.brief", json!({ "voyage": "r1" }));
    call.v = Some(2);
    let brief = h.engine.dispatch(call, &owner()).result.unwrap();
    assert!(brief.get("underway").is_none());
    assert!(h.read("voyage.brief", json!({ "voyage": "r1" }))["underway"].is_array(), "no version means the newest");
}
