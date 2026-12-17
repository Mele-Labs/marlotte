//! The Voyage journal through `dispatch`, as `marlotte call` drives it.

use std::sync::Arc;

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
