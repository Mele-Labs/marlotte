//! First mate's narratives through `dispatch`: what `narratives.record` refuses, and when `narratives.latest` reads
//! a narrative as out of date. Crew build only: a default Engine has no narratives until the pilot is promoted.
#![allow(unexpected_cfgs)]
#![cfg(crew_messaging)]

use std::sync::Arc;

use marlotte_engine::api::{Call, Caller, CallerKind, Credential, ErrorCode, Reply};
use marlotte_engine::registry::sha256_hex;
use marlotte_engine::{Engine, ManualClock};
use serde_json::{json, Value};
use tempfile::TempDir;
use time::macros::datetime;

struct Harness {
    _dir: TempDir,
    engine: Engine,
    first_mate: Caller,
}

impl Harness {
    fn new() -> Self {
        let dir = tempfile::tempdir().unwrap();
        let clock = Arc::new(ManualClock::new(datetime!(2026-12-17 09:00:00 UTC)));
        let engine = Engine::open_with_clock(dir.path().join("Engine"), clock).unwrap();
        let first_mate = first_mate(&engine, &dir.path().join("Engine"));
        Self { _dir: dir, engine, first_mate }
    }

    fn call(&self, op: &str, input: Value, key: Option<&str>) -> Reply {
        let mut call = Call::new(op, input);
        if let Some(key) = key {
            call = call.with_idempotency_key(key);
        }
        self.engine.dispatch(call, &self.first_mate)
    }

    /// Records a journal entry and returns its id and seq.
    fn entry(&self, key: &str, input: Value) -> (String, u64) {
        let reply = self.call("voyage.record", input, Some(key));
        assert!(reply.ok, "{key}: {:?}", reply.error);
        let result = reply.result.unwrap();
        (result["id"].as_str().unwrap().to_owned(), result["seq"].as_u64().unwrap())
    }

    fn record(&self, key: &str, input: Value) -> Reply {
        self.call("narratives.record", input, Some(key))
    }

    fn put(&self, key: &str, input: Value) -> Value {
        let reply = self.record(key, input);
        assert!(reply.ok, "{key}: {:?}", reply.error);
        reply.result.unwrap()
    }

    fn latest(&self, subject: &str) -> Value {
        let reply = self.call("narratives.latest", json!({ "subject": subject }), None);
        assert!(reply.ok, "latest {subject}: {:?}", reply.error);
        reply.result.unwrap()
    }
}

/// First mate's role registered in the Ship and bound to a session: the caller presents the binding token, and the
/// Engine resolves it to `first-mate@marlotte` with the role's grants. An asserted caller holds no
/// `narrative.write`.
fn first_mate(engine: &Engine, home: &std::path::Path) -> Caller {
    let token = std::fs::read_to_string(home.join("private/owner.token")).unwrap();
    let owner = Caller::presenting(Credential::Owner { token_sha256: sha256_hex(token.trim().as_bytes()) }, Some(501));
    let ok = |caller: &Caller, op: &str, input: Value, key: &str| {
        let reply = engine.dispatch(Call::new(op, input).with_idempotency_key(key), caller);
        assert!(reply.ok, "{op}: {:?}", reply.error);
        reply.result.unwrap()
    };
    ok(&owner, "crew.register", json!({ "scope": { "ship": "marlotte" }, "role": "first-mate", "title": "First mate" }), "register");
    let claim = json!({
        "scope": { "ship": "marlotte" }, "role": "first-mate", "provider": "Anthropic", "harness": "Claude Code",
        "label": "test session", "token_sha256": sha256_hex(b"token-mate"),
    });
    let claimed = ok(&Caller::socket(CallerKind::Agent, "session", Some(501)), "crew.claim", claim, "claim");
    ok(&owner, "crew.bind", json!({ "claim": claimed["claim"], "code": claimed["code"] }), "bind");
    Caller::presenting(Credential::Binding { token_sha256: sha256_hex(b"token-mate") }, Some(501))
}

/// The code, the `field` or `reason` detail, and `current_revision`.
fn error(reply: &Reply) -> (ErrorCode, Value, Value) {
    assert!(!reply.ok, "expected an error, got {:?}", reply.result);
    let error = reply.error.clone().unwrap();
    let detail = error.details.get("field").or_else(|| error.details.get("reason")).cloned().unwrap_or(Value::Null);
    (error.code, detail, error.details.get("current_revision").cloned().unwrap_or(Value::Null))
}

fn voyage(slug: &str) -> Value {
    json!({
        "voyage": slug, "kind": "voyage", "level": "recorded",
        "body": { "title": "Narratives", "goal": "Brief the owner", "status": "open" },
    })
}

fn plan(slug: &str, revision: u32, engine: &str) -> Value {
    json!({
        "voyage": slug, "kind": "plan", "level": "recorded",
        "body": { "revision": revision, "steps": [
            { "id": "engine", "title": "Engine calls", "role": "engine", "status": engine },
            { "id": "ui", "title": "Rail", "role": "desktop", "needs": ["engine"], "status": "waiting" },
        ]},
    })
}

fn assignment(slug: &str, step: &str) -> Value {
    json!({
        "voyage": slug, "kind": "assignment", "level": "recorded",
        "body": {
            "step": step,
            "holder": { "role": "engine", "alias": "engine-n1", "provider": "Claude", "harness": "Claude Code" },
        },
    })
}

/// A Ship narrative read at `basis_seq`.
fn ship(basis_seq: u64) -> Value {
    json!({ "subject": "ship", "title": "Owner-facing narrative", "line": "Engine is adding narratives.", "basis_seq": basis_seq })
}

/// `n1` with a running plan at revision 1 and an open engine assignment, and the seq it ends at.
fn underway(h: &Harness) -> u64 {
    h.entry("v", voyage("n1"));
    h.entry("p1", plan("n1", 1, "running"));
    h.entry("a1", assignment("n1", "engine")).1
}

fn voyage_narrative(basis_seq: u64, revision: u32) -> Value {
    json!({ "subject": "voyage:n1", "basis_seq": basis_seq, "plan_revision": revision, "line": "The Engine calls are going in." })
}

#[test]
fn a_ship_narrative_is_recorded_read_back_and_announced() {
    let h = Harness::new();
    let through = underway(&h);
    let recorded = h.put("n-1", ship(through));
    assert!(recorded["id"].as_str().unwrap().starts_with("nr_"));
    let latest = h.latest("ship");
    assert_eq!(latest["narrative"]["id"], recorded["id"]);
    assert_eq!(latest["narrative"]["title"], json!("Owner-facing narrative"));
    assert_eq!(latest["narrative"]["line"], json!("Engine is adding narratives."));
    assert_eq!(latest["narrative"]["caller"], json!("agent:first-mate@marlotte"));
    assert_eq!(latest["narrative"]["basis_seq"], json!(through));
    assert_eq!(latest["stale"], Value::Null, "nothing happened after it");
    assert_eq!(latest["next"], Value::Null);
    let events = h.engine.read_events(None, None).unwrap().events;
    let announced: Vec<_> = events.iter().filter(|e| e.kind == "narrative.recorded").collect();
    assert_eq!(announced.len(), 1);
    assert_eq!(announced[0].data["narrative"], recorded["id"]);
    assert_eq!(announced[0].data["subject"], json!("ship"));
    assert_eq!(announced[0].data["caller"], json!("agent:first-mate@marlotte"));
    assert!(announced[0].voyage.is_none(), "the Ship's narrative is about no one Voyage");
}

#[test]
fn no_narrative_reads_as_none() {
    let h = Harness::new();
    assert_eq!(h.latest("ship"), json!({ "narrative": null, "stale": null, "next": null }));
}

#[test]
fn a_record_needs_an_idempotency_key_and_a_repeat_returns_the_first() {
    let h = Harness::new();
    let through = underway(&h);
    let reply = h.call("narratives.record", ship(through), None);
    assert_eq!(error(&reply), (ErrorCode::BadInput, json!("idempotency_key"), Value::Null));
    let first = h.put("n-1", ship(through));
    assert_eq!(h.put("n-1", ship(through)), first, "a retry records nothing new");
    let mut other = ship(through);
    other["line"] = json!("Something else.");
    assert_eq!(error(&h.record("n-1", other)), (ErrorCode::Refused, json!("idempotency_key_reused"), Value::Null));
}

#[test]
fn the_ships_first_narrative_needs_a_title_and_later_ones_carry_it() {
    let h = Harness::new();
    let through = underway(&h);
    let mut bare = ship(through);
    bare.as_object_mut().unwrap().remove("title");
    assert_eq!(error(&h.record("n-0", bare.clone())).1, json!("title"));
    h.put("n-1", ship(through));
    h.put("n-2", bare);
    assert_eq!(h.latest("ship")["narrative"]["title"], json!("Owner-facing narrative"), "the title carries forward");
}

#[test]
fn the_title_and_line_have_limits() {
    let h = Harness::new();
    let through = underway(&h);
    let mut long = ship(through);
    long["title"] = json!("t".repeat(81));
    assert_eq!(error(&h.record("n-1", long)).1, json!("title"));
    let mut long = ship(through);
    long["line"] = json!("l".repeat(201));
    assert_eq!(error(&h.record("n-2", long)).1, json!("line"));
    let mut blank = ship(through);
    blank["line"] = json!("  ");
    assert_eq!(error(&h.record("n-3", blank)).1, json!("line"));
    let mut most = ship(through);
    most["title"] = json!("t".repeat(80));
    most["line"] = json!("l".repeat(200));
    h.put("n-4", most);
}

#[test]
fn a_basis_older_than_the_newest_or_past_the_journal_is_stale() {
    let h = Harness::new();
    let through = underway(&h);
    assert_eq!(error(&h.record("n-0", ship(through + 1))), (ErrorCode::StaleRevision, Value::Null, json!(through)));
    h.put("n-1", ship(through));
    assert_eq!(error(&h.record("n-2", ship(through - 1))), (ErrorCode::StaleRevision, Value::Null, json!(through)));
    h.put("n-3", ship(through));
}

#[test]
fn a_voyage_narrative_names_its_current_plan_revision() {
    let h = Harness::new();
    assert_eq!(error(&h.record("n-0", voyage_narrative(0, 1))).0, ErrorCode::NotFound, "no such Voyage");
    h.entry("v", voyage("n1"));
    assert_eq!(error(&h.record("n-1", voyage_narrative(1, 1))).1, json!("plan_revision"), "no plan yet");
    let (_, through) = h.entry("p1", plan("n1", 1, "running"));
    assert_eq!(error(&h.record("n-2", voyage_narrative(through, 2))), (ErrorCode::StaleRevision, Value::Null, json!(1)));
    let mut unrevised = voyage_narrative(through, 1);
    unrevised.as_object_mut().unwrap().remove("plan_revision");
    assert_eq!(error(&h.record("n-3", unrevised)).1, json!("plan_revision"));
    let mut titled = voyage_narrative(through, 1);
    titled["title"] = json!("No");
    assert_eq!(error(&h.record("n-4", titled)).1, json!("title"), "only the Ship has a title");
    let mut shipped = ship(through);
    shipped["plan_revision"] = json!(1);
    assert_eq!(error(&h.record("n-5", shipped)).1, json!("plan_revision"));
    assert_eq!(error(&h.record("n-6", json!({ "subject": "fleet", "line": "x", "basis_seq": 0 }))).1, json!("subject"));
    let mut old = voyage_narrative(through, 1);
    old["up_next"] = json!("Review.");
    assert_eq!(error(&h.record("n-7", old)).0, ErrorCode::BadInput, "up_next is gone");
    h.put("n-8", voyage_narrative(through, 1));
    let latest = h.latest("voyage:n1");
    assert_eq!(latest["narrative"]["plan_revision"], json!(1));
    assert_eq!(latest["stale"], Value::Null);
    assert_eq!(h.latest("ship")["narrative"], Value::Null, "the Ship has its own narratives");
}

#[test]
fn next_points_at_a_step_and_reads_back_only_while_it_is_still_to_come() {
    let h = Harness::new();
    let through = underway(&h);
    let with_next = |next: Value| {
        let mut n = ship(through);
        n["next"] = next;
        n
    };
    assert_eq!(error(&h.record("n-1", with_next(json!({ "voyage": "absent", "step": "ui" })))).1, json!("next.voyage"));
    assert_eq!(error(&h.record("n-2", with_next(json!({ "voyage": "n1", "step": "nope" })))).1, json!("next.step"));
    let mut elsewhere = voyage_narrative(through, 1);
    elsewhere["next"] = json!({ "voyage": "other", "step": "ui" });
    assert_eq!(error(&h.record("n-3", elsewhere)).1, json!("next.voyage"));
    h.put("n-4", with_next(json!({ "voyage": "n1", "step": "ui" })));
    assert_eq!(h.latest("ship")["next"], json!({ "voyage": "n1", "step": "ui" }), "ui is waiting, unassigned");
    h.entry("a-ui", assignment("n1", "ui"));
    assert_eq!(h.latest("ship")["next"], Value::Null, "an assigned step is no longer next");
    h.put("n-5", with_next(json!({ "voyage": "n1", "step": "engine" })));
    assert_eq!(h.latest("ship")["next"], Value::Null, "a running step is not next");
}

/// The Ship's next may be in any Voyage, and reads back by that Voyage's plan and assignments alone.
#[test]
fn a_ship_next_in_another_voyage_reads_back_by_that_voyages_state() {
    let h = Harness::new();
    underway(&h);
    h.entry("v2", voyage("n2"));
    let through = h.entry("p2", plan("n2", 1, "running")).1;
    let mut n = ship(through);
    n["next"] = json!({ "voyage": "n2", "step": "ui" });
    h.put("n-1", n);
    assert_eq!(h.latest("ship")["next"], json!({ "voyage": "n2", "step": "ui" }));
    h.entry("a-ui-n1", assignment("n1", "ui"));
    assert_eq!(h.latest("ship")["next"], json!({ "voyage": "n2", "step": "ui" }), "n1's ui is another step");
    h.entry("a-ui-n2", assignment("n2", "ui"));
    assert_eq!(h.latest("ship")["next"], Value::Null, "n2's ui is assigned");
}

#[test]
fn a_ship_narrative_goes_stale_at_the_first_milestone_after_its_basis() {
    let h = Harness::new();
    let through = underway(&h);
    h.put("n-1", ship(through));
    let refused = h.call("voyage.record", json!({
        "voyage": "n1", "kind": "handback", "level": "recorded",
        "body": { "assignment": "ve_x", "outcome": "done" },
    }), Some("hb"));
    assert!(!refused.ok);
    assert_eq!(h.latest("ship")["stale"], Value::Null, "a refused entry changes nothing");
    h.entry("v2", voyage("other"));
    h.entry("d1", json!({
        "voyage": "other", "kind": "decision", "level": "recorded",
        "body": { "question": "Which?", "status": "requested", "waiting_on": "engine" },
    }));
    assert_eq!(h.latest("ship")["stale"], Value::Null, "a decision waiting on someone else is no milestone");
    let (asked, _) = h.entry("d2", json!({
        "voyage": "other", "kind": "decision", "level": "recorded",
        "body": { "question": "Ship it?", "status": "requested", "waiting_on": "owner" },
    }));
    h.entry("p2", plan("n1", 2, "running"));
    let stale = &h.latest("ship")["stale"];
    assert_eq!(stale["entry"], json!(asked), "the first milestone names it, in any Voyage");
    assert_eq!(stale["voyage"], json!("other"));
    assert_eq!(stale["kind"], json!("decision"));
    assert_eq!(stale["recorded_at"], json!("2026-12-17T09:00:00Z"));
}

#[test]
fn any_new_plan_outdates_the_ships_line() {
    let h = Harness::new();
    let through = underway(&h);
    h.put("n-1", ship(through));
    let (same, _) = h.entry("p1b", plan("n1", 1, "held"));
    assert_eq!(h.latest("ship")["stale"]["entry"], json!(same));
}

#[test]
fn a_voyage_narrative_goes_stale_at_each_kind_of_milestone() {
    let cases: Vec<(&str, Box<dyn Fn(&Harness, &str) -> Value>)> = vec![
        ("a new plan revision", Box::new(|_, _| plan("n1", 2, "running"))),
        ("an acceptance", Box::new(|_, open| json!({
            "voyage": "n1", "kind": "acceptance", "level": "recorded",
            "body": { "assignment": open, "accepted_by": "owner", "judgment": "fine" },
        }))),
        ("a decision resolved", Box::new(|_, _| json!({
            "voyage": "n1", "kind": "decision", "level": "recorded",
            "body": { "question": "Which?", "status": "resolved", "resolution": "6" },
        }))),
        ("a decision for the owner", Box::new(|_, _| json!({
            "voyage": "n1", "kind": "decision", "level": "recorded",
            "body": { "question": "Which?", "status": "requested", "waiting_on": "owner" },
        }))),
        ("a return", Box::new(|h, open| {
            let (handback, _) = h.entry("hb", json!({
                "voyage": "n1", "kind": "handback", "level": "recorded",
                "body": { "assignment": open, "outcome": "done" },
            }));
            json!({
                "voyage": "n1", "kind": "return", "level": "recorded",
                "body": { "assignment": open, "handback": handback, "reason": "Missing a test." },
            })
        })),
    ];
    for (case, milestone) in cases {
        let h = Harness::new();
        h.entry("v", voyage("n1"));
        h.entry("p1", plan("n1", 1, "running"));
        let (open, _) = h.entry("a1", assignment("n1", "engine"));
        let entry = milestone(&h, &open);
        let through = h.call("voyage.entries", json!({ "voyage": "n1" }), None).result.unwrap()["entries"]
            .as_array()
            .unwrap()
            .last()
            .unwrap()["seq"]
            .as_u64()
            .unwrap();
        h.put("n-1", voyage_narrative(through, 1));
        let (id, _) = h.entry("m", entry);
        let stale = &h.latest("voyage:n1")["stale"];
        assert_eq!(stale["entry"], json!(id), "{case}");
        assert_eq!(stale["voyage"], json!("n1"), "{case}");
        let step = if case == "an acceptance" || case == "a return" { json!("engine") } else { Value::Null };
        assert_eq!(stale["step"], step, "{case}");
    }
}

#[test]
fn a_same_revision_plan_does_not_outdate_a_voyage_narrative() {
    let h = Harness::new();
    h.entry("v", voyage("n1"));
    let (first, through) = h.entry("p1", plan("n1", 1, "running"));
    h.put("n-1", voyage_narrative(through, 1));
    let mut held = plan("n1", 1, "held");
    held["supersedes"] = json!(first);
    h.entry("p2", held);
    assert_eq!(h.latest("voyage:n1")["stale"], Value::Null, "only a higher revision");
}

#[test]
fn narratives_cannot_be_changed_or_removed_in_the_store() {
    let h = Harness::new();
    let through = underway(&h);
    h.put("n-1", ship(through));
    let db = rusqlite::Connection::open(h._dir.path().join("Engine/fleet.sqlite")).unwrap();
    assert!(db.execute("UPDATE narratives SET body = '{}'", []).is_err());
    assert!(db.execute("DELETE FROM narratives", []).is_err());
}
