//! The Engine through `dispatch`, as the daemon and CLI will drive it.

use std::path::Path;
use std::sync::{mpsc, Arc};

use base64::engine::general_purpose::STANDARD;
use base64::Engine as _;
use marlotte_engine::api::{
    Call, Caller, CallerKind, Cursor, ErrorCode, EventsPage, Grants, Permission, Reply, ReportList,
    ReportShown,
};
use marlotte_engine::{Engine, ManualClock};
use serde_json::{json, Value};
use tempfile::TempDir;
use time::macros::datetime;
use time::Duration;

const PNG: &[u8] = b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR fake pixels";

struct Harness {
    dir: TempDir,
    clock: Arc<ManualClock>,
    engine: Engine,
}

impl Harness {
    fn new() -> Self {
        let dir = tempfile::tempdir().unwrap();
        let clock = Arc::new(ManualClock::new(datetime!(2026-12-10 21:04:11 UTC)));
        let engine = Engine::open_with_clock(dir.path().join("Engine"), clock.clone()).unwrap();
        Self { dir, clock, engine }
    }

    fn reopen(self) -> Self {
        let Harness { dir, clock, engine } = self;
        drop(engine);
        let engine = Engine::open_with_clock(dir.path().join("Engine"), clock.clone()).unwrap();
        Self { dir, clock, engine }
    }

    fn call_as(&self, caller: &Caller, op: &str, input: Value) -> Reply {
        self.engine.dispatch(Call::new(op, input), caller)
    }

    fn call(&self, op: &str, input: Value) -> Reply {
        self.call_as(&owner(), op, input)
    }

    fn ok(&self, op: &str, input: Value) -> Value {
        let reply = self.call(op, input);
        assert!(reply.ok, "{op} failed: {:?}", reply.error);
        reply.result.unwrap()
    }

    fn create(&self, input: Value) -> u64 {
        self.ok("reports.create", input)["report"].as_u64().unwrap()
    }

    fn events(&self, cursor: Option<&str>) -> EventsPage {
        let input = match cursor {
            Some(cursor) => json!({ "cursor": cursor }),
            None => json!({}),
        };
        serde_json::from_value(self.ok("events.since", input)).unwrap()
    }

    fn home(&self) -> &Path {
        self.engine.home()
    }
}

/// Why a report past the age limit is removed. In the crew build only a resolved one is, by when it was resolved.
#[allow(unexpected_cfgs)]
const AGED: &str = if cfg!(crew_messaging) { "resolved more than 90 days ago" } else { "older than 90 days" };

/// Resolves a report in the crew build, whose sweep leaves open ones alone. The default build has no states.
#[allow(unexpected_cfgs)]
fn settle(#[allow(unused_variables)] h: &Harness, #[allow(unused_variables)] report: u64) {
    #[cfg(crew_messaging)]
    {
        let token = std::fs::read(h.home().join("private/owner.token")).unwrap();
        let token_sha256 = marlotte_engine::registry::sha256_hex(&token);
        let owner = Caller::presenting(marlotte_engine_api::Credential::Owner { token_sha256 }, Some(501));
        let call = Call::new("reports.resolve", json!({ "report": report, "resolved": true }));
        let reply = h.engine.dispatch(call.with_idempotency_key(format!("resolve-{report}")), &owner);
        assert!(reply.ok, "{:?}", reply.error);
    }
}

/// The newest `reports.list` and `reports.show`, which a call that names no version gets.
#[allow(unexpected_cfgs)]
const REPORTS_V: u32 = if cfg!(crew_messaging) { 2 } else { 1 };

/// What the crew build's newest version adds to a report nobody has resolved.
#[allow(unexpected_cfgs)]
fn opened(mut report: Value) -> Value {
    if cfg!(crew_messaging) {
        report.as_object_mut().unwrap().extend([
            ("state".to_owned(), json!("open")),
            ("state_by".to_owned(), Value::Null),
            ("state_at".to_owned(), Value::Null),
        ]);
    }
    report
}

fn owner() -> Caller {
    Caller::socket(CallerKind::Person, "owner", Some(501))
}

fn build() -> Value {
    json!({ "version": "0.1.0", "channel": "dev", "commit": "b0c6c44" })
}

/// The least `reports.create` accepts: Engine refuses a report that says nothing.
fn minimal() -> Value {
    json!({ "build": build(), "note": "Minimal" })
}

fn error(reply: &Reply) -> (ErrorCode, String, Value) {
    assert!(!reply.ok, "expected an error, got {:?}", reply.result);
    let error = reply.error.clone().unwrap();
    let field = error.details.get("field").cloned().unwrap_or(Value::Null);
    (error.code, error.message, field)
}

#[test]
fn create_list_show_round_trip_with_every_field_and_a_screenshot() {
    let h = Harness::new();
    let caller = Caller::socket(CallerKind::Agent, "crew-8b03ffe6", Some(501));
    let reply = h.call_as(
        &caller,
        "reports.create",
        json!({
            "note": "The Voyage row clips its title\nSecond line with detail",
            "build": build(),
            "part": { "id": "voyage-row.title", "file": "src/voyage_row.rs", "line": 42 },
            "voyage": { "id": "voy-7", "title": "Engine core" },
            "screenshot": { "media_type": "image/png", "data": STANDARD.encode(PNG) },
            "wire_events": "{\"type\":\"a\"}\n{\"type\":\"b\"}\n",
            "fleet_log": "21:04:10 started\n",
            "attached": [{ "kind": "file", "id": "docs/fleet/api.md", "title": "API" }],
        }),
    );
    assert!(reply.ok, "{:?}", reply.error);
    assert_eq!(
        reply.result,
        Some(json!({ "report": 1, "message": "Saved as report 1 in Marlotte's Engine." }))
    );
    assert_eq!(reply.receipt.op, "reports.create");
    assert_eq!(reply.receipt.v, Some(1));
    assert_eq!(reply.receipt.outcome, "ok");
    assert_eq!(reply.receipt.at, "2026-12-10T21:04:11Z");
    assert!(reply.receipt.id.starts_with("rc_"));

    let list = h.ok("reports.list", json!({}));
    serde_json::from_value::<ReportList>(list.clone()).unwrap();
    assert_eq!(
        list,
        json!({ "reports": [opened(json!({
            "report": 1,
            "created_at": "2026-12-10T21:04:11Z",
            "channel": "dev",
            "version": "0.1.0",
            "sent_by": { "kind": "agent", "id": "crew-8b03ffe6", "via": "socket", "uid": 501 },
            "summary": "The Voyage row clips its title",
            "has_screenshot": true,
            "expired": false,
            "note": null,
        }))], "next_before": null })
    );

    let shown = h.ok("reports.show", json!({ "report": 1 }));
    let home = h.home().to_string_lossy().into_owned();
    assert_eq!(
        shown,
        opened(json!({
            "report": 1,
            "created_at": "2026-12-10T21:04:11Z",
            "note": "The Voyage row clips its title\nSecond line with detail",
            "build": build(),
            "part": { "id": "voyage-row.title", "file": "src/voyage_row.rs", "line": 42 },
            "voyage": { "id": "voy-7", "title": "Engine core" },
            "attached": [{ "kind": "file", "id": "docs/fleet/api.md", "title": "API" }],
            "sent_by": { "kind": "agent", "id": "crew-8b03ffe6", "via": "socket", "uid": 501 },
            "attachments": [
                { "kind": "screenshot", "media_type": "image/png", "bytes": PNG.len(),
                  "path": format!("{home}/reports/1/screenshot.png"), "pruned": null },
                { "kind": "wire_events", "media_type": "application/x-ndjson", "bytes": 26,
                  "path": format!("{home}/reports/1/wire-events.jsonl"), "pruned": null },
                { "kind": "fleet_log", "media_type": "text/plain; charset=utf-8", "bytes": 17,
                  "path": format!("{home}/reports/1/fleet-log.txt"), "pruned": null },
            ],
            "expired": false,
        }))
    );
    assert_eq!(std::fs::read(h.home().join("reports/1/screenshot.png")).unwrap(), PNG);
    assert_eq!(
        std::fs::read_to_string(h.home().join("reports/1/fleet-log.txt")).unwrap(),
        "21:04:10 started\n"
    );
    assert!(matches!(serde_json::from_value(shown).unwrap(), ReportShown::Kept(_)));

    let events = h.events(None).events;
    assert_eq!(events.len(), 1);
    assert_eq!(events[0].kind, "report.created");
    assert_eq!(
        events[0].data,
        json!({
            "report": 1,
            "build": build(),
            "sent_by": { "kind": "agent", "id": "crew-8b03ffe6", "via": "socket", "uid": 501 },
            "summary": "The Voyage row clips its title",
            "has_screenshot": true,
        })
    );
}

#[test]
fn list_pages_and_filters_by_channel() {
    let h = Harness::new();
    for channel in ["dev", "beta", "dev"] {
        h.create(json!({ "note": "n", "build": { "version": "1", "channel": channel, "commit": "c" } }));
    }
    let numbers = |input: Value| -> Vec<u64> {
        let list: ReportList = serde_json::from_value(h.ok("reports.list", input)).unwrap();
        list.reports.iter().map(|row| row.report).collect()
    };
    assert_eq!(numbers(json!({})), [3, 2, 1]);
    assert_eq!(numbers(json!({ "limit": 1 })), [3]);
    assert_eq!(numbers(json!({ "before": 3 })), [2, 1]);
    assert_eq!(numbers(json!({ "channel": "dev" })), [3, 1]);
}

#[test]
fn a_page_says_where_the_next_one_starts_only_when_older_reports_match() {
    let h = Harness::new();
    for channel in ["dev", "beta", "dev", "dev"] {
        h.create(json!({ "note": "n", "build": { "version": "1", "channel": channel } }));
    }
    let next = |input: Value| h.ok("reports.list", input)["next_before"].clone();
    assert_eq!(next(json!({})), Value::Null, "all four fit on a page");
    assert_eq!(next(json!({ "limit": 4 })), Value::Null, "a page that is exactly full has no next");
    assert_eq!(next(json!({ "limit": 3 })), json!(2));
    assert_eq!(next(json!({ "limit": 3, "before": 3 })), Value::Null);
    assert_eq!(next(json!({ "limit": 2, "channel": "dev" })), json!(3));
    assert_eq!(next(json!({ "limit": 3, "channel": "dev" })), Value::Null, "only three are on dev");
    let page = h.ok("reports.list", json!({ "limit": 3 }));
    assert_eq!(page["reports"].as_array().unwrap().len(), 3, "the extra row is not returned");
}

#[test]
fn a_summary_is_cut_to_120_characters_on_a_character_boundary() {
    let h = Harness::new();
    let exact = "x".repeat(120);
    let long = "é".repeat(125);
    for note in [exact.clone(), long.clone(), format!("{}\nsecond line", "y".repeat(121))] {
        h.create(json!({ "note": note }));
    }
    let list: ReportList = serde_json::from_value(h.ok("reports.list", json!({}))).unwrap();
    let summaries: Vec<String> = list.reports.iter().rev().map(|row| row.summary.clone().unwrap()).collect();
    assert_eq!(summaries[0], exact, "120 characters are kept whole");
    assert_eq!(summaries[1], format!("{}…", "é".repeat(119)), "119 characters and the ellipsis");
    assert_eq!(summaries[2], format!("{}…", "y".repeat(119)));
    assert!(summaries.iter().all(|summary| summary.chars().count() <= 120));

    let created: Vec<Value> = h.events(None).events.into_iter().map(|event| event.data["summary"].clone()).collect();
    assert_eq!(created[1], json!(summaries[1]), "the event carries the same cut summary");
    let shown = h.ok("reports.show", json!({ "report": 2 }));
    assert_eq!(shown["note"], json!(long), "the note itself is kept whole");
}

#[test]
fn a_report_sent_with_no_build_has_none_and_one_with_no_commit_has_a_null_commit() {
    let h = Harness::new();
    assert_eq!(h.create(json!({ "note": "From a terminal" })), 1);
    assert_eq!(h.create(json!({ "note": "Built", "build": { "version": "0.4.2", "channel": "beta" } })), 2);

    assert_eq!(h.ok("reports.show", json!({ "report": 1 }))["build"], Value::Null);
    assert_eq!(
        h.ok("reports.show", json!({ "report": 2 }))["build"],
        json!({ "version": "0.4.2", "channel": "beta", "commit": null })
    );
    let list = h.ok("reports.list", json!({}));
    assert_eq!(list["reports"][1]["channel"], Value::Null);
    assert_eq!(list["reports"][1]["version"], Value::Null);
    assert_eq!(list["reports"][0]["channel"], json!("beta"));
    let events = h.events(None).events;
    assert_eq!(events[0].data["build"], Value::Null);
    assert_eq!(events[1].data["build"], json!({ "version": "0.4.2", "channel": "beta", "commit": null }));
}

#[test]
fn a_number_never_issued_is_not_found() {
    let h = Harness::new();
    let (code, message, _) = error(&h.call("reports.show", json!({ "report": 9999 })));
    assert_eq!(code, ErrorCode::NotFound);
    assert_eq!(message, "There is no report 9999.");
}

#[test]
fn numbers_are_never_reused_after_expiry_and_an_expired_report_keeps_its_note() {
    let h = Harness::new();
    assert_eq!(h.create(minimal()), 1);
    assert_eq!(h.create(json!({ "build": build(), "fleet_log": "log" })), 2);
    assert!(h.home().join("reports/2/fleet-log.txt").exists());
    settle(&h, 1);
    settle(&h, 2);

    h.clock.advance(Duration::days(90) + Duration::hours(1));
    let swept = h.engine.sweep().unwrap();
    assert_eq!(swept.expired, [1, 2]);
    assert!(!h.home().join("reports/2").exists());

    assert_eq!(h.create(minimal()), 3);
    let shown = h.ok("reports.show", json!({ "report": 1 }));
    assert_eq!(
        shown,
        json!({
            "report": 1,
            "created_at": "2026-12-10T21:04:11Z",
            "expired_at": "2027-03-10T22:04:11Z",
            "expired": true,
            "note": format!("Report 1 was removed on 10 Mar 2027 because it was {AGED}."),
        })
    );
    let list: ReportList = serde_json::from_value(h.ok("reports.list", json!({}))).unwrap();
    let rows: Vec<(u64, bool, Option<String>, Option<String>)> =
        list.reports.into_iter().map(|row| (row.report, row.expired, row.channel, row.note)).collect();
    let removed = |n: u64| Some(format!("Report {n} was removed on 10 Mar 2027 because it was {AGED}."));
    assert_eq!(
        rows,
        [(3, false, Some("dev".into()), None), (2, true, None, removed(2)), (1, true, None, removed(1))],
        "a removed report's row carries its note, so a list needs no show for it"
    );

    let expired: Vec<Value> = h
        .events(None)
        .events
        .into_iter()
        .filter(|event| event.kind == "report.expired")
        .map(|event| event.data)
        .collect();
    assert_eq!(
        expired,
        [
            json!({ "report": 1, "note": format!("Report 1 was removed on 10 Mar 2027 because it was {AGED}.") }),
            json!({ "report": 2, "note": format!("Report 2 was removed on 10 Mar 2027 because it was {AGED}.") }),
        ]
    );

    let status = h.ok("fleet.status", json!({}));
    assert_eq!(status["reports"], json!({ "latest": 3, "count": 1 }));
}

/// An open report never goes. A resolved one goes 90 days after it was last resolved, not after it was made.
#[test]
#[allow(unexpected_cfgs)]
#[cfg(crew_messaging)]
fn only_a_resolved_report_expires_and_opening_it_again_keeps_it() {
    let h = Harness::new();
    for _ in 0..3 {
        h.create(json!({ "build": build(), "fleet_log": "log" }));
    }
    settle(&h, 2);
    let token = std::fs::read(h.home().join("private/owner.token")).unwrap();
    let token_sha256 = marlotte_engine::registry::sha256_hex(&token);
    let owner = Caller::presenting(marlotte_engine_api::Credential::Owner { token_sha256 }, Some(501));
    let reopen = Call::new("reports.resolve", json!({ "report": 2, "resolved": false })).with_idempotency_key("reopen");
    assert!(h.engine.dispatch(reopen, &owner).ok);
    h.clock.advance(Duration::days(400));
    assert!(h.engine.sweep().unwrap().expired.is_empty(), "all three are open");

    settle(&h, 3);
    h.clock.advance(Duration::days(89));
    assert!(h.engine.sweep().unwrap().expired.is_empty(), "resolved 89 days ago");
    h.clock.advance(Duration::days(2));
    assert_eq!(h.engine.sweep().unwrap().expired, [3]);
    assert!(h.home().join("reports/1/fleet-log.txt").exists() && !h.home().join("reports/3").exists());

    let rows = h.ok("reports.list", json!({}))["reports"].clone();
    let states: Vec<_> = rows.as_array().unwrap().iter().map(|r| r["state"].clone()).collect();
    assert_eq!(states, [Value::Null, json!("open"), json!("open")]);
    let again = Call::new("reports.resolve", json!({ "report": 3, "resolved": false })).with_idempotency_key("gone");
    assert_eq!(h.engine.dispatch(again, &owner).error.unwrap().details["reason"], "report_removed");
}

#[test]
fn idempotent_create_returns_the_first_reply_and_receipt_and_changes_nothing() {
    let h = Harness::new();
    let call = Call::new("reports.create", minimal()).with_idempotency_key("send-1");
    let first = h.engine.dispatch(call.clone(), &owner());
    h.clock.advance(Duration::seconds(5));
    let again = h.engine.dispatch(call.clone(), &owner());
    assert!(first.ok);
    // Grants never go on the wire, so the replies are compared as sent.
    assert_eq!(serde_json::to_value(&again).unwrap(), serde_json::to_value(&first).unwrap());
    assert_eq!(h.events(None).events.len(), 1);

    let other = Caller::socket(CallerKind::Agent, "agent-1", None);
    let theirs = h.engine.dispatch(call, &other);
    assert_eq!(theirs.result.unwrap()["report"], 2);

    let reused = h.engine.dispatch(
        Call::new("settings.set", json!({ "key": "retention.report_max_age_days", "value": 30 }))
            .with_idempotency_key("send-1"),
        &owner(),
    );
    let (code, _, _) = error(&reused);
    assert_eq!(code, ErrorCode::Refused);
    assert_eq!(reused.error.unwrap().details["reason"], "idempotency_key_reused");
}

#[test]
fn a_key_repeated_with_other_input_is_refused_even_after_a_restart() {
    let h = Harness::new();
    let set = |value: u32| {
        Call::new("settings.set", json!({ "key": "retention.report_max_age_days", "value": value }))
            .with_idempotency_key("set-1")
    };
    let first = h.engine.dispatch(set(30), &owner());
    assert!(first.ok, "{:?}", first.error);
    let h = h.reopen();

    let again = h.engine.dispatch(set(30), &owner());
    assert_eq!(serde_json::to_value(&again).unwrap(), serde_json::to_value(&first).unwrap());

    let other = h.engine.dispatch(set(45), &owner());
    let (code, message, _) = error(&other);
    assert_eq!(code, ErrorCode::Refused);
    assert_eq!(other.error.unwrap().details["reason"], "idempotency_key_reused");
    assert_eq!(message, "The idempotency key set-1 was already used for settings.set version 1 with other input.");
    let settings = h.ok("settings.get", json!({}));
    let age = settings["settings"].as_array().unwrap().iter().find(|s| s["key"] == "retention.report_max_age_days");
    assert_eq!(age.unwrap()["value"], 30);
}

#[test]
fn a_caller_without_the_grant_is_forbidden() {
    let h = Harness::new();
    let pocket = Caller::network(
        CallerKind::App,
        "pocket",
        "device-1",
        [Permission::ReportsRead, Permission::EventsRead].into_iter().collect(),
    );
    let reply = h.call_as(&pocket, "reports.create", minimal());
    let (code, message, _) = error(&reply);
    assert_eq!(code, ErrorCode::Forbidden);
    assert_eq!(message, "reports.create needs the permission reports.write, which this caller does not hold.");
    assert_eq!(reply.receipt.outcome, "forbidden");
    assert!(h.call_as(&pocket, "reports.list", json!({})).ok);

    let nobody = Caller::network(CallerKind::Service, "x", "device-2", Grants::none());
    assert_eq!(error(&h.call_as(&nobody, "settings.get", json!({}))).0, ErrorCode::Forbidden);
    assert!(h.call_as(&nobody, "catalogue.list", json!({})).ok);
    assert!(h.call_as(&nobody, "fleet.status", json!({})).ok);
}

#[test]
fn bad_input_names_the_field() {
    let h = Harness::new();
    let cases = [
        ("reports.create", json!({ "build": { "version": "1" } }), "build.channel"),
        ("reports.create", json!({ "build": "0.1.0" }), "build"),
        (
            "reports.create",
            json!({ "build": build(), "part": { "id": "p", "file": "f", "line": "forty" } }),
            "part.line",
        ),
        ("reports.create", json!({ "build": build(), "colour": "red" }), "colour"),
        (
            "reports.create",
            json!({ "build": build(), "screenshot": { "media_type": "image/png", "data": "!!!!" } }),
            "screenshot.data",
        ),
        (
            "reports.create",
            json!({ "build": build(), "screenshot": { "media_type": "image/jpeg", "data": STANDARD.encode(PNG) } }),
            "screenshot.data",
        ),
        (
            "reports.create",
            json!({ "build": build(), "screenshot": { "media_type": "image/gif", "data": "" } }),
            "screenshot.media_type",
        ),
        ("reports.show", json!({ "report": "one" }), "report"),
        ("reports.list", json!({ "limit": 0 }), "limit"),
        ("events.since", json!({ "cursor": "yesterday" }), "cursor"),
        ("events.since", json!({ "cursor": "c_00000000000000ff" }), "cursor"),
        ("events.since", json!({ "limit": 5001 }), "limit"),
        ("settings.set", json!({ "key": "colour", "value": 1 }), "key"),
        ("settings.set", json!({ "key": "retention.report_max_age_days", "value": "ninety" }), "value"),
        ("settings.set", json!({ "key": "retention.report_max_age_days", "value": 0 }), "value"),
    ];
    for (op, input, field) in cases {
        let (code, message, named) = error(&h.call(op, input.clone()));
        assert_eq!(code, ErrorCode::BadInput, "{op} {input}");
        assert_eq!(named, field, "{op} {input}: {message}");
    }
    // A screenshot refused after its row was written leaves no half report.
    assert!(!h.home().join("reports/1").exists());
    assert_eq!(h.create(minimal()), 1);
}

#[test]
fn a_report_that_says_nothing_is_refused_and_leaves_nothing() {
    let h = Harness::new();
    let nothing = "Say what happened: give a note, or attach a screenshot, wire events, an Engine log or a ref.";
    for input in [
        json!({}),
        json!({ "build": build() }),
        json!({ "note": "" }),
        json!({ "note": " \n\t\n " }),
        json!({ "note": "  ", "wire_events": "", "fleet_log": "", "attached": [] }),
    ] {
        let (code, message, field) = error(&h.call("reports.create", input.clone()));
        assert_eq!(code, ErrorCode::BadInput, "{input}");
        assert_eq!((message.as_str(), &field), (nothing, &json!("note")), "{input}");
    }
    assert_eq!(h.ok("fleet.status", json!({}))["reports"]["latest"], Value::Null);
    assert!(h.events(None).events.is_empty());

    // Any one thing to say is enough.
    let shot = STANDARD.encode(PNG);
    for input in [
        json!({ "note": "x" }),
        json!({ "screenshot": { "media_type": "image/png", "data": shot } }),
        json!({ "wire_events": "{}" }),
        json!({ "fleet_log": "line" }),
        json!({ "attached": [{ "kind": "issue", "id": "ENG-12" }] }),
    ] {
        assert!(h.call("reports.create", input.clone()).ok, "{input}");
    }
}

#[test]
fn a_note_loses_its_blank_lines_at_both_ends_and_the_summary_is_its_first_line() {
    let h = Harness::new();
    let note = "\n  \n  The footer overlaps\n\nIt starts below 600 px.\n \n\n";
    assert_eq!(h.create(json!({ "note": note })), 1);
    let shown = h.ok("reports.show", json!({ "report": 1 }));
    assert_eq!(shown["note"], json!("  The footer overlaps\n\nIt starts below 600 px."));
    let list = h.ok("reports.list", json!({}));
    assert_eq!(list["reports"][0]["summary"], json!("The footer overlaps"));
    assert_eq!(h.events(None).events[0].data["summary"], json!("The footer overlaps"));

    // With a screenshot, a blank note is kept as no note.
    let shot = STANDARD.encode(PNG);
    h.create(json!({ "note": "\n\n", "screenshot": { "media_type": "image/png", "data": shot } }));
    let shown = h.ok("reports.show", json!({ "report": 2 }));
    assert_eq!(shown["note"], Value::Null);
    assert_eq!(h.ok("reports.list", json!({}))["reports"][0]["summary"], Value::Null);
}

#[test]
fn bad_input_says_what_was_wrong_in_plain_words() {
    let h = Harness::new();
    let cases = [
        ("reports.show", json!({ "report": "one" }), "report must be a whole number, such as 142."),
        ("reports.show", json!({ "report": -1 }), "report must be a whole number, such as 142."),
        ("reports.show", json!({}), "The input needs report."),
        ("reports.show", json!({ "report": 1, "extra": 1 }), "The input has no field called extra."),
        ("reports.show", json!("one"), "The input must be an object."),
        ("reports.list", json!({ "limit": "ten" }), "limit must be a whole number, such as 20."),
        ("reports.list", json!({ "limit": 0 }), "limit must be from 1 to 1000."),
        ("reports.list", json!({ "channel": 5 }), "channel must be text."),
        ("reports.create", json!({ "note": true }), "note must be text."),
        ("reports.create", json!({ "build": "0.1.0" }), "build must be an object."),
        ("reports.create", json!({ "attached": "issue" }), "attached must be a list."),
        ("reports.create", json!({ "build": { "version": "1" } }), "The input needs build.channel."),
        (
            "reports.create",
            json!({ "note": "x", "screenshot": { "media_type": "image/gif", "data": "" } }),
            "screenshot.media_type must be one of image/png, image/jpeg.",
        ),
        ("events.since", json!({ "cursor": "yesterday" }), "cursor must be a cursor the Engine gave you."),
        ("settings.set", json!({ "key": "colour", "value": 1 }), "The Engine has no setting colour; it has retention.attachments_max_bytes and retention.report_max_age_days."),
    ];
    for (op, input, expected) in cases {
        let (code, message, _) = error(&h.call(op, input.clone()));
        assert_eq!(code, ErrorCode::BadInput, "{op} {input}");
        assert_eq!(message, expected, "{op} {input}");
        assert!(!message.contains('`') && !message.contains("u64") && !message.contains("invalid type"), "{message}");
    }
}

#[test]
fn an_attachment_over_25_mb_is_too_large_and_leaves_nothing() {
    let h = Harness::new();
    let log = "x".repeat(25 * 1024 * 1024 + 1);
    let reply = h.call("reports.create", json!({ "build": build(), "fleet_log": log }));
    let (code, message, _) = error(&reply);
    assert_eq!(code, ErrorCode::TooLarge);
    assert_eq!(message, "The Engine log is 25.0 MB; an attachment can be at most 25.0 MB.");
    let list: ReportList = serde_json::from_value(h.ok("reports.list", json!({}))).unwrap();
    assert!(list.reports.is_empty());
    assert!(h.events(None).events.is_empty());
}

#[test]
fn unknown_op_and_versions() {
    let h = Harness::new();
    let (code, message, _) = error(&h.call("reports.delete", json!({})));
    assert_eq!(code, ErrorCode::UnknownOp);
    assert_eq!(message, "There is no operation reports.delete.");

    let mut call = Call::new("reports.create", json!({}));
    call.v = Some(2);
    let reply = h.engine.dispatch(call, &owner());
    let (code, message, _) = error(&reply);
    assert_eq!(code, ErrorCode::UnknownOp);
    assert_eq!(message, "There is no operation reports.create version 2. This Engine runs version 1.");
    assert_eq!(reply.error.as_ref().unwrap().details["accepted"], json!([1]));
    assert_eq!(reply.receipt.v, Some(2));

    let newest = h.call("reports.list", json!({}));
    assert_eq!(newest.receipt.v, Some(REPORTS_V));
}

#[test]
#[allow(unexpected_cfgs)]
fn catalogue_lists_every_operation_with_schemas() {
    let h = Harness::new();
    let catalogue = h.ok("catalogue.list", Value::Null);
    let ops: Vec<(String, u64, Value)> = catalogue["operations"]
        .as_array()
        .unwrap()
        .iter()
        .map(|op| {
            assert!(op["input_schema"].is_object() && op["result_schema"].is_object());
            (op["name"].as_str().unwrap().to_owned(), op["v"].as_u64().unwrap(), op["permission"].clone())
        })
        .collect();
    assert_eq!(
        ops,
        [
            ("catalogue.list".into(), 1, Value::Null),
            ("fleet.status".into(), 1, Value::Null),
            ("reports.create".into(), 1, json!("reports.write")),
            ("reports.list".into(), 1, json!("reports.read")),
            ("reports.show".into(), 1, json!("reports.read")),
            #[cfg(crew_messaging)]
            ("reports.list".into(), 2, json!("reports.read")),
            #[cfg(crew_messaging)]
            ("reports.show".into(), 2, json!("reports.read")),
            #[cfg(crew_messaging)]
            ("reports.resolve".into(), 1, Value::Null),
            ("events.since".into(), 1, json!("events.read")),
            ("settings.get".into(), 1, json!("settings.read")),
            ("settings.set".into(), 1, json!("settings.write")),
            ("voyage.record".into(), 1, json!("voyage.write")),
            ("voyage.record".into(), 2, json!("voyage.write")),
            ("voyage.brief".into(), 1, json!("voyage.read")),
            ("voyage.brief".into(), 2, json!("voyage.read")),
            ("voyage.brief".into(), 3, json!("voyage.read")),
            ("voyage.list".into(), 1, json!("voyage.read")),
            ("voyage.entries".into(), 1, json!("voyage.read")),
            ("voyage.entries".into(), 2, json!("voyage.read")),
            #[cfg(crew_messaging)]
            ("narratives.record".into(), 1, json!("narrative.write")),
            #[cfg(crew_messaging)]
            ("narratives.latest".into(), 1, json!("voyage.read")),
            #[cfg(voyage_offline)]
            ("crew.list".into(), 1, Value::Null),
            #[cfg(voyage_offline)]
            ("crew.set".into(), 1, Value::Null),
            #[cfg(voyage_offline)]
            ("crew.send".into(), 1, Value::Null),
            #[cfg(voyage_offline)]
            ("crew.inbox".into(), 1, Value::Null),
            #[cfg(voyage_offline)]
            ("crew.note".into(), 1, Value::Null),
            #[cfg(voyage_offline)]
            ("crew.ack".into(), 1, Value::Null),
            #[cfg(voyage_offline)]
            ("crew.presence".into(), 1, Value::Null),
            #[cfg(voyage_offline)]
            ("crew.leave".into(), 1, Value::Null),
            #[cfg(voyage_offline)]
            ("crew.delivery".into(), 1, Value::Null),
            #[cfg(voyage_offline)]
            ("crew.wake".into(), 1, Value::Null),
            #[cfg(voyage_offline)]
            ("crew.wakes".into(), 1, Value::Null),
            #[cfg(voyage_offline)]
            ("crew.take_wake".into(), 1, Value::Null),
            #[cfg(crew_messaging)]
            ("crew.roles".into(), 1, Value::Null),
            #[cfg(crew_messaging)]
            ("crew.register".into(), 1, json!("crew.roles")),
            #[cfg(crew_messaging)]
            ("crew.claim".into(), 1, Value::Null),
            #[cfg(crew_messaging)]
            ("crew.claim_hosted".into(), 1, Value::Null),
            #[cfg(crew_messaging)]
            ("crew.lookup_hosted".into(), 1, Value::Null),
            #[cfg(crew_messaging)]
            ("crew.withdraw_hosted".into(), 1, Value::Null),
            #[cfg(crew_messaging)]
            ("crew.bind".into(), 1, json!("crew.bind")),
            #[cfg(crew_messaging)]
            ("crew.release".into(), 1, Value::Null),
            #[cfg(crew_messaging)]
            ("crew.structure".into(), 1, Value::Null),
            #[cfg(crew_messaging)]
            ("crew.set_structure".into(), 1, Value::Null),
            #[cfg(crew_messaging)]
            ("threads.open".into(), 1, json!("threads.write")),
            #[cfg(crew_messaging)]
            ("threads.post".into(), 1, json!("threads.write")),
            #[cfg(crew_messaging)]
            ("authority.preview_messaging_limit".into(), 1, Value::Null),
            #[cfg(crew_messaging)]
            ("authority.limit_to_messaging".into(), 1, Value::Null),
            #[cfg(crew_messaging)]
            ("threads.post_to_holder".into(), 1, json!("threads.write")),
            #[cfg(crew_messaging)]
            ("threads.list".into(), 1, json!("threads.read")),
            #[cfg(crew_messaging)]
            ("threads.read".into(), 1, json!("threads.read")),
            #[cfg(crew_messaging)]
            ("threads.mark_read".into(), 1, json!("threads.read")),
            #[cfg(crew_messaging)]
            ("authority.grant".into(), 1, Value::Null),
            #[cfg(crew_messaging)]
            ("authority.set_mode".into(), 1, Value::Null),
            #[cfg(crew_messaging)]
            ("authority.revoke".into(), 1, Value::Null),
            #[cfg(crew_messaging)]
            ("authority.request".into(), 1, Value::Null),
            #[cfg(crew_messaging)]
            ("authority.decide".into(), 1, Value::Null),
            #[cfg(crew_messaging)]
            ("authority.release_hold".into(), 1, Value::Null),
            #[cfg(crew_messaging)]
            ("authority.history".into(), 1, Value::Null),
            #[cfg(crew_messaging)]
            ("authority.requests".into(), 1, Value::Null),
            #[cfg(crew_messaging)]
            ("authority.done".into(), 1, Value::Null),
            #[cfg(crew_messaging)]
            ("crew.roster".into(), 1, Value::Null),
            #[cfg(crew_messaging)]
            ("authority.use".into(), 1, Value::Null),
            #[cfg(crew_messaging)]
            ("authority.outcome".into(), 1, Value::Null),
            #[cfg(crew_messaging)]
            ("authority.usage".into(), 1, Value::Null),
            #[cfg(crew_messaging)]
            ("pages.read".into(), 1, Value::Null),
            #[cfg(crew_messaging)]
            ("pages.read".into(), 2, Value::Null),
            #[cfg(crew_messaging)]
            ("pages.save".into(), 1, Value::Null),
            #[cfg(crew_messaging)]
            ("pages.list".into(), 1, Value::Null),
            #[cfg(crew_messaging)]
            ("pages.list".into(), 2, Value::Null),
            #[cfg(crew_messaging)]
            ("pages.read".into(), 3, Value::Null),
            #[cfg(crew_messaging)]
            ("pages.list".into(), 3, Value::Null),
            #[cfg(crew_messaging)]
            ("pages.arrange".into(), 1, Value::Null),
            #[cfg(crew_messaging)]
            ("looks.set".into(), 1, Value::Null),
            #[cfg(crew_messaging)]
            ("looks.list".into(), 1, Value::Null),
            #[cfg(crew_messaging)]
            ("layouts.set".into(), 1, Value::Null),
            #[cfg(crew_messaging)]
            ("layouts.list".into(), 1, Value::Null),
            #[cfg(crew_messaging)]
            ("decisions.save".into(), 1, Value::Null),
            #[cfg(crew_messaging)]
            ("decisions.confirm".into(), 1, Value::Null),
            #[cfg(crew_messaging)]
            ("decisions.draft".into(), 1, Value::Null),
            #[cfg(crew_messaging)]
            ("decisions.list".into(), 1, Value::Null),
            #[cfg(crew_messaging)]
            ("decisions.read".into(), 1, Value::Null),
            #[cfg(crew_messaging)]
            ("decisions.drafts".into(), 1, Value::Null),
            #[cfg(crew_messaging)]
            ("rules.save".into(), 1, Value::Null),
            #[cfg(crew_messaging)]
            ("rules.list".into(), 1, Value::Null),
            #[cfg(crew_messaging)]
            ("rules.plan".into(), 1, Value::Null),
            #[cfg(crew_messaging)]
            ("rules.submit".into(), 1, Value::Null),
            #[cfg(crew_messaging)]
            ("rules.answer".into(), 1, Value::Null),
            #[cfg(crew_messaging)]
            ("rules.ready".into(), 1, Value::Null),
        ]
    );
    let create = &catalogue["operations"][2]["input_schema"];
    // Rust names can evolve independently of the v1 schema consumed by older tools.
    assert_eq!(catalogue["operations"][1]["result_schema"]["title"], "FleetStatus");
    let events = catalogue["operations"].as_array().unwrap().iter().find(|op| op["name"] == "events.since").unwrap();
    assert!(events["result_schema"]["$defs"]["FleetState"].is_object());
    assert!(create["properties"]["fleet_log"].is_object());
    assert!(create["properties"].get("engine_log").is_none());
    assert!(create.get("required").is_none(), "a report needs nothing: {create}");
    assert_eq!(create["$defs"]["Build"]["required"], json!(["version", "channel"]));
    // Version 1 of each Voyage operation does not mention the kind version 2 added, in input or result.
    let schemas = |name: &str, v: u64| -> String {
        let ops = catalogue["operations"].as_array().unwrap();
        let op = ops.iter().find(|op| op["name"] == name && op["v"] == v).unwrap();
        format!("{}\n{}", op["input_schema"], op["result_schema"])
    };
    for name in ["voyage.record", "voyage.brief", "voyage.entries"] {
        let (v1, v2) = (schemas(name, 1), schemas(name, 2));
        let ops = catalogue["operations"].as_array().unwrap();
        let op = ops.iter().find(|op| op["name"] == name && op["v"] == 1).unwrap();
        for schema in [&op["input_schema"], &op["result_schema"]] {
            let object = schema.as_object().unwrap();
            assert!(object.contains_key("properties") || object.contains_key("oneOf"), "{name} v1 is empty: {schema}");
        }
        assert!(!v1.contains("\"return\"") && !v1.contains("ReturnBody"), "{name} v1: {v1}");
        assert!(v2.contains("\"return\""), "{name} v2 names return: {v2}");
    }
    // The record schema still offers every other kind at version 1.
    let kinds = |v: u64| {
        let ops = catalogue["operations"].as_array().unwrap();
        let op = ops.iter().find(|op| op["name"] == "voyage.record" && op["v"] == v).unwrap();
        op["input_schema"]["oneOf"].as_array().unwrap().len()
    };
    assert_eq!(kinds(2), kinds(1) + 1);
}

#[test]
fn events_come_in_order_with_stable_ids_and_page_by_cursor() {
    let h = Harness::new();
    for _ in 0..3 {
        h.create(minimal());
    }
    let all = h.events(None);
    let numbers: Vec<Value> = all.events.iter().map(|event| event.data["report"].clone()).collect();
    assert_eq!(numbers, [json!(1), json!(2), json!(3)]);
    assert!(all.events.windows(2).all(|pair| pair[0].cursor < pair[1].cursor));
    assert!(all.events.iter().all(|event| event.id.starts_with("ev_") && event.v == 1));
    assert_eq!(all.next_cursor, all.events[2].cursor);
    assert!(all.gap.is_none());

    let first = &all.events[0];
    // Compared as a set: the workspace build turns on serde_json's preserve_order (through gpui),
    // so key order differs between `cargo test -p` and a whole-workspace `cargo test`.
    let mut keys = serde_json::to_value(first).unwrap().as_object().unwrap().keys().cloned().collect::<Vec<_>>();
    keys.sort();
    assert_eq!(keys, ["at", "cursor", "data", "id", "type", "v", "voyage"]);

    let mut cursor: Option<String> = None;
    let mut paged = Vec::new();
    loop {
        let mut input = json!({ "limit": 1 });
        if let Some(cursor) = &cursor {
            input["cursor"] = json!(cursor);
        }
        let page: EventsPage = serde_json::from_value(h.ok("events.since", input)).unwrap();
        if page.events.is_empty() {
            assert_eq!(page.next_cursor.to_string(), cursor.clone().unwrap());
            break;
        }
        cursor = Some(page.next_cursor.to_string());
        paged.extend(page.events);
    }
    assert_eq!(paged, all.events);

    let after_first = h.events(Some(&first.cursor.to_string()));
    assert_eq!(after_first.events, all.events[1..]);
}

#[test]
fn a_cursor_older_than_retention_kept_gets_a_gap_with_current_state() {
    let h = Harness::new();
    h.create(minimal());
    let after_first = h.events(None).next_cursor.to_string();
    h.create(minimal());
    let after_second = h.events(None).next_cursor.to_string();
    assert!(h.events(Some(&after_first)).gap.is_none());
    settle(&h, 1);
    settle(&h, 2);

    h.clock.advance(Duration::days(91));
    // Its sweep expires reports 1 and 2 and removes their 91-day-old report.created events.
    h.create(minimal());

    // A client that saw only the first event missed the second.
    let page = h.events(Some(&after_first));
    let gap = page.gap.expect("a gap");
    assert_eq!(gap.missed_from.to_string(), after_first);
    assert_eq!(gap.resume_cursor.to_string(), after_second);
    assert_eq!(
        serde_json::to_value(&gap.state).unwrap(),
        json!({ "reports": { "latest": 3, "count": 1 } })
    );
    let kinds: Vec<&str> = page.events.iter().map(|event| event.kind.as_str()).collect();
    assert_eq!(kinds, ["report.created", "report.expired", "report.expired"]);

    let from_start = h.events(Some(&Cursor::START.to_string()));
    assert_eq!(from_start.gap.unwrap().resume_cursor.to_string(), after_second);
    // One that saw everything removed missed nothing, and neither does a new client.
    assert!(h.events(Some(&after_second)).gap.is_none());
    assert!(h.events(None).gap.is_none());
    assert!(h.events(Some(&page.next_cursor.to_string())).gap.is_none());
}

#[test]
fn attachments_past_the_cap_are_pruned_oldest_first_with_a_note() {
    let h = Harness::new();
    let set = h.ok("settings.set", json!({ "key": "retention.attachments_max_bytes", "value": 100 }));
    assert_eq!(
        set,
        json!({ "key": "retention.attachments_max_bytes", "value": 100, "previous": 2147483648u64 })
    );
    let log = "x".repeat(40);
    let shot = STANDARD.encode(PNG);
    h.create(json!({ "build": build(), "fleet_log": log, "screenshot": { "media_type": "image/png", "data": shot } }));
    h.create(json!({ "build": build(), "fleet_log": log }));
    h.create(json!({ "build": build(), "fleet_log": log }));

    // Each create sweeps. Report 2 makes 24 + 40 + 40 = 104 bytes, so report 1's screenshot goes;
    // report 3 makes 120, so report 1's log goes. Report 2's log, newer, stays.
    let shown = h.ok("reports.show", json!({ "report": 1 }));
    let note = "Removed on 10 Dec 2026 to keep reports under 100 bytes.";
    for attachment in shown["attachments"].as_array().unwrap() {
        assert_eq!(attachment["pruned"], json!({ "at": "2026-12-10T21:04:11Z", "note": note }));
    }
    assert!(!h.home().join("reports/1/screenshot.png").exists());
    assert!(!h.home().join("reports/1/fleet-log.txt").exists());
    let kept = h.ok("reports.show", json!({ "report": 2 }));
    assert_eq!(kept["attachments"][0]["pruned"], Value::Null);
    assert!(h.home().join("reports/2/fleet-log.txt").exists());

    let list: ReportList = serde_json::from_value(h.ok("reports.list", json!({ "before": 2 }))).unwrap();
    assert!(!list.reports[0].has_screenshot);
    assert_eq!(h.ok("fleet.status", json!({}))["attachment_bytes"], 80);

    let events = h.events(None).events;
    let kinds: Vec<&str> = events.iter().map(|event| event.kind.as_str()).collect();
    assert_eq!(
        kinds,
        [
            "settings.changed",
            "report.created",
            "report.created",
            "report.pruned",
            "report.created",
            "report.pruned",
        ]
    );
    assert_eq!(
        events[3].data,
        json!({ "report": 1, "attachments": ["screenshot"], "note": note })
    );
    assert_eq!(
        events[5].data,
        json!({ "report": 1, "attachments": ["fleet_log"], "note": note })
    );
    assert_eq!(
        events[0].data,
        json!({ "key": "retention.attachments_max_bytes", "value": 100, "previous": 2147483648u64 })
    );
}

#[test]
fn settings_have_defaults_and_a_change_to_the_same_value_says_nothing() {
    let h = Harness::new();
    assert_eq!(
        h.ok("settings.get", json!({})),
        json!({ "settings": [
            { "key": "retention.attachments_max_bytes", "value": 2147483648u64, "default": 2147483648u64 },
            { "key": "retention.report_max_age_days", "value": 90, "default": 90 },
        ]})
    );
    h.ok("settings.set", json!({ "key": "retention.report_max_age_days", "value": 90 }));
    assert!(h.events(None).events.is_empty());
    h.ok("settings.set", json!({ "key": "retention.report_max_age_days", "value": 30 }));
    assert_eq!(h.ok("settings.get", json!({}))["settings"][1]["value"], 30);
}

#[test]
fn reopening_the_store_keeps_reports_numbers_cursors_and_settings() {
    let h = Harness::new();
    h.create(json!({ "build": build(), "note": "first" }));
    h.create(minimal());
    h.ok("settings.set", json!({ "key": "retention.report_max_age_days", "value": 30 }));
    let cursor = h.events(None).next_cursor.to_string();
    let listed = h.ok("reports.list", json!({}));

    let h = h.reopen();
    assert_eq!(h.ok("reports.list", json!({})), listed);
    assert_eq!(h.ok("reports.show", json!({ "report": 1 }))["note"], "first");
    assert_eq!(h.ok("settings.get", json!({}))["settings"][1]["value"], 30);
    assert_eq!(h.create(minimal()), 3);
    let page = h.events(Some(&cursor));
    assert_eq!(page.events.len(), 1);
    assert_eq!(page.events[0].data["report"], 3);
}

#[test]
fn every_call_leaves_a_receipt_and_receipts_go_after_90_days() {
    let h = Harness::new();
    h.call("reports.list", json!({}));
    h.call("reports.nope", json!({}));
    h.call("reports.show", json!({ "report": 5 }));
    let nobody = Caller::network(CallerKind::App, "pocket", "d", Grants::none());
    h.call_as(&nobody, "reports.list", json!({}));
    let receipts = || -> Vec<(String, String, String)> {
        let db = rusqlite::Connection::open(h.home().join("fleet.sqlite")).unwrap();
        let mut stmt = db.prepare("SELECT op, outcome, caller FROM receipts ORDER BY rowid").unwrap();
        stmt.query_map([], |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)))
            .unwrap()
            .map(Result::unwrap)
            .collect()
    };
    let got = receipts();
    let outcomes: Vec<(&str, &str)> = got.iter().map(|(op, outcome, _)| (op.as_str(), outcome.as_str())).collect();
    assert_eq!(
        outcomes,
        [
            ("reports.list", "ok"),
            ("reports.nope", "unknown_op"),
            ("reports.show", "not_found"),
            ("reports.list", "forbidden"),
        ]
    );
    assert_eq!(
        serde_json::from_str::<Value>(&got[3].2).unwrap(),
        json!({ "kind": "app", "id": "pocket", "via": "network", "device": "d" })
    );

    h.clock.advance(Duration::days(91));
    let swept = h.engine.sweep().unwrap();
    assert_eq!(swept.receipts_removed, 4);
    assert!(receipts().is_empty());
}

#[test]
fn a_subscriber_hears_events_after_its_head_in_order() {
    let h = Harness::new();
    h.create(minimal());
    let (tx, rx) = mpsc::channel();
    let subscription = h
        .engine
        .subscribe(move |event| tx.send(event.clone()).unwrap())
        .unwrap();
    assert_eq!(subscription.head, h.events(None).next_cursor);

    h.create(minimal());
    h.ok("settings.set", json!({ "key": "retention.report_max_age_days", "value": 30 }));
    let heard: Vec<_> = rx.try_iter().collect();
    let kinds: Vec<&str> = heard.iter().map(|event| event.kind.as_str()).collect();
    assert_eq!(kinds, ["report.created", "settings.changed"]);
    let replayed = h.engine.read_events(Some(subscription.head), None).unwrap();
    assert_eq!(replayed.events, heard);

    h.engine.unsubscribe(subscription.id);
    h.create(minimal());
    assert!(rx.try_iter().next().is_none());
}

#[test]
fn engine_status_reports_the_store() {
    let h = Harness::new();
    h.create(json!({ "build": build(), "fleet_log": "12345" }));
    h.clock.advance(Duration::seconds(3));
    let status = h.ok("fleet.status", json!({}));
    assert_eq!(status["version"], env!("CARGO_PKG_VERSION"));
    assert_eq!(status["home"], h.home().to_string_lossy().as_ref());
    assert_eq!(status["pid"], std::process::id());
    assert_eq!(status["uptime_ms"], 3000);
    assert_eq!(status["reports"], json!({ "latest": 1, "count": 1 }));
    assert_eq!(status["attachment_bytes"], 5);
    assert!(status["database_bytes"].as_u64().unwrap() > 0);
    assert_eq!(status["cursor"], json!(h.events(None).next_cursor));
}

#[test]
fn the_home_folder_is_private() {
    use std::os::unix::fs::PermissionsExt;
    let h = Harness::new();
    let mode = std::fs::metadata(h.home()).unwrap().permissions().mode();
    assert_eq!(mode & 0o777, 0o700);
}
