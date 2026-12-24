use super::super::structure::tests::{stand_in, Base, SHIP, TOKEN};
use super::*;
use marlotte_engine_api::ErrorCode;
use serde_json::{json, Value};

fn reply(op: &str, result: Value) -> Value {
    json!({
        "ok": true, "result": result,
        "receipt": {
            "id": "rc_1", "op": op, "v": 1, "at": "2026-12-23T00:00:00Z", "outcome": "ok",
            "owner_channel": "file",
            "caller": { "kind": "person", "id": "owner", "via": "socket", "authenticated": true },
        },
    })
}
fn input() -> CreateReport {
    serde_json::from_value(json!({ "note": "It jumps", "attached": [{ "kind": "note", "id": "n1" }] })).unwrap()
}

#[test]
fn an_answer_names_its_report_first() {
    assert_eq!(answer("Report 12: Fixed in build abc."), Some((12, "Fixed in build abc.")));
    assert_eq!(answer(" report 3:\nSeen."), Some((3, "Seen.")));
    for other in ["Report 12", "Report 12:", "Report : x", "Report 12 is odd", "See Report 12: x", "Reports 1: x"] {
        assert_eq!(answer(other), None, "{other}");
    }
}

#[tokio::test]
async fn a_report_is_saved_only_by_the_owners_receipt_for_it() {
    let created = json!({ "report": 7, "message": "Saved as report 7 in Marlotte's Engine." });
    let mut asserted = reply("reports.create", created.clone());
    asserted["receipt"]["caller"]["authenticated"] = json!(false);
    for (said, saved) in [
        (reply("reports.create", created.clone()), Ok(7)),
        (reply("reports.list", created), Err(PageError::Unknown)),
        (reply("reports.create", json!({})), Err(PageError::Unknown)),
        (asserted, Err(PageError::Unknown)),
        (json!("no reply"), Err(PageError::Unknown)),
    ] {
        let base = Base::new();
        let host = base.host(base.client().with_owner_token(TOKEN));
        let asked = stand_in(&base.home(), move || said.clone());
        assert_eq!(host.create_report(input(), "k-1".into()).await.map(|c| c.report), saved);
        let call = asked.lock().unwrap()[0].clone();
        assert_eq!((&call["op"], &call["idempotency_key"]), (&json!("reports.create"), &json!("k-1")));
        assert_eq!(call["input"]["note"], "It jumps");
    }
    let base = Base::new();
    let host = base.host(base.client().with_owner_token(TOKEN));
    assert_eq!(host.create_report(input(), "k-1".into()).await, Err(PageError::Unavailable));
}

#[tokio::test]
async fn a_refusal_is_told_and_another_report_is_never_shown() {
    let base = Base::new();
    let host = base.host(base.client().with_owner_token(TOKEN));
    let mut no = reply("reports.show", Value::Null);
    no["ok"] = json!(false);
    no["error"] = json!({ "code": "not_found", "message": "private" });
    no["receipt"]["outcome"] = json!("not_found");
    no.as_object_mut().unwrap().remove("result");
    stand_in(&base.home(), move || no.clone());
    assert_eq!(host.show_report(9).await, Err(PageError::Refused { code: ErrorCode::NotFound }));

    let base = Base::new();
    let host = base.host(base.client().with_owner_token(TOKEN));
    let gone = json!({ "report": 8, "created_at": "a", "expired_at": "b", "expired": true, "note": "Removed." });
    stand_in(&base.home(), move || reply("reports.show", gone.clone()));
    assert!(host.show_report(8).await.is_ok());
    assert_eq!(host.show_report(9).await, Err(PageError::Unavailable));
    assert_eq!(host.report_picture(8).await, Ok(None));
}

#[tokio::test]
async fn another_ships_report_is_neither_shown_nor_pictured_nor_told_of() {
    let ship = |id: &str| json!({ "kind": "ship", "id": id });
    for (named, shown) in [
        (vec![ship("elsewhere")], false),
        (vec![ship("elsewhere"), ship("other")], false),
        (vec![ship(SHIP)], true),
        (vec![ship("elsewhere"), ship(SHIP)], true),
        // One from a terminal names none, and the Engine gives it to every Ship.
        (vec![json!({ "kind": "note", "id": "elsewhere" })], true),
    ] {
        let base = Base::new();
        let host = base.host(base.client().with_owner_token(TOKEN));
        let report = json!({
            "report": 7, "created_at": "a", "note": "Look", "build": null, "part": null, "voyage": null, "attached": named,
            "sent_by": { "kind": "person", "id": "owner", "via": "socket", "authenticated": true }, "attachments": [], "expired": false,
        });
        stand_in(&base.home(), move || reply("reports.show", report.clone()));
        let refused = PageError::Refused { code: ErrorCode::NotFound };
        if shown {
            assert!(host.show_report(7).await.is_ok(), "{named:?}");
            assert_eq!(host.report_picture(7).await, Ok(None), "{named:?}");
        } else {
            assert_eq!(host.show_report(7).await, Err(refused), "{named:?}");
            assert_eq!(host.report_picture(7).await, Err(refused), "{named:?}");
        }
    }
}

#[tokio::test]
async fn a_list_says_whether_this_engine_can_resolve_and_tells_no_summary() {
    let op = |name: &str, v: u32| json!({ "name": name, "v": v, "permission": null, "mutating": false, "input_schema": {}, "result_schema": {} });
    let old = vec![op("reports.list", 1)];
    let new = vec![op("reports.list", 1), op("reports.list", 2), op("reports.resolve", 1)];
    for (known, v, resolves) in [(old, 1, false), (new, 2, true)] {
        let base = Base::new();
        let host = base.host(base.client().with_owner_token(TOKEN));
        let mut row = json!({ "report": 7, "created_at": "a", "channel": null, "version": null, "sent_by": null, "summary": "Private",
            "has_screenshot": false, "expired": false, "note": null });
        if resolves {
            row["state"] = json!("resolved");
            row["state_by"] = json!("agent:first-mate@fixture");
            row["state_at"] = json!("b");
        }
        let turn = std::sync::atomic::AtomicUsize::new(0);
        let asked = stand_in(&base.home(), move || match turn.fetch_add(1, std::sync::atomic::Ordering::SeqCst) {
            0 => reply("catalogue.list", json!({ "operations": known.clone() })),
            _ => {
                let mut said = reply("reports.list", json!({ "reports": [row.clone()], "next_before": null }));
                said["receipt"]["v"] = json!(v);
                said
            }
        });
        let listed = host.list_reports(None).await.unwrap();
        assert_eq!(asked.lock().unwrap()[1]["v"], v);
        assert_eq!((listed.resolves, listed.list.reports[0].state.is_some()), (resolves, resolves));
        assert_eq!(listed.list.reports[0].row.summary, None);
    }
}

#[tokio::test]
async fn a_report_is_resolved_only_in_this_ship() {
    for (ship, sent) in [(SHIP, true), ("elsewhere", false)] {
        let base = Base::new();
        let host = base.host(base.client().with_owner_token(TOKEN));
        let report = json!({
            "report": 7, "created_at": "a", "note": "Look", "build": null, "part": null, "voyage": null, "attached": [{ "kind": "ship", "id": ship }],
            "sent_by": { "kind": "person", "id": "owner", "via": "socket", "authenticated": true }, "attachments": [], "expired": false,
        });
        let turn = std::sync::atomic::AtomicUsize::new(0);
        let asked = stand_in(&base.home(), move || match turn.fetch_add(1, std::sync::atomic::Ordering::SeqCst) {
            0 => reply("reports.show", report.clone()),
            _ => reply("reports.resolve", json!({ "report": 7, "state": "resolved", "state_by": "person:owner", "state_at": "b" })),
        });
        let said = host.resolve_report(7, true, "k-1".into()).await;
        let calls = asked.lock().unwrap().clone();
        if sent {
            assert_eq!(said.unwrap().state_by.as_deref(), Some("person:owner"));
            assert_eq!((&calls[1]["op"], &calls[1]["idempotency_key"]), (&json!("reports.resolve"), &json!("k-1")));
            assert_eq!(calls[1]["input"], json!({ "report": 7, "resolved": true }));
        } else {
            assert_eq!(said, Err(PageError::Refused { code: ErrorCode::NotFound }));
            assert_eq!(calls.len(), 1);
        }
    }
}

#[tokio::test]
async fn keeping_is_read_and_changed_only_by_its_own_two_settings() {
    let op = |name: &str| json!({ "name": name, "v": 1, "permission": null, "mutating": false, "input_schema": {}, "result_schema": {} });
    let settings = vec![op("settings.get"), op("settings.set")];
    let resolving = vec![op("settings.get"), op("settings.set"), op("reports.resolve")];
    for (known, said) in [
        (vec![op("settings.get")], Err(PageError::Unsupported)),
        (settings, Ok(Keeping { age: None, room: 2048 })),
        (resolving, Ok(Keeping { age: Some(90), room: 2048 })),
    ] {
        let base = Base::new();
        let host = base.host(base.client().with_owner_token(TOKEN));
        let turn = std::sync::atomic::AtomicUsize::new(0);
        stand_in(&base.home(), move || match turn.fetch_add(1, std::sync::atomic::Ordering::SeqCst) {
            0 => reply("catalogue.list", json!({ "operations": known.clone() })),
            _ => reply("settings.get", json!({ "settings": [
                { "key": "retention.attachments_max_bytes", "value": 2048, "default": 1 },
                { "key": "retention.report_max_age_days", "value": 90, "default": 90 },
            ] })),
        });
        assert_eq!(host.keeping().await, said);
    }
    for (what, name) in [(Keeps::Age, "retention.report_max_age_days"), (Keeps::Room, "retention.attachments_max_bytes")] {
        // Anything but its own value back is not known to have changed.
        for (value, said) in [(json!(30), Ok(())), (json!(31), Err(PageError::Unknown))] {
            let base = Base::new();
            let host = base.host(base.client().with_owner_token(TOKEN));
            let asked = stand_in(&base.home(), move || reply("settings.set", json!({ "key": name, "value": value, "previous": 90 })));
            assert_eq!(host.keep(what, 30, "k-1".into()).await, said);
            let call = asked.lock().unwrap()[0].clone();
            assert_eq!((&call["op"], &call["idempotency_key"]), (&json!("settings.set"), &json!("k-1")));
            assert_eq!(call["input"], json!({ "key": name, "value": 30 }));
        }
    }
    let base = Base::new();
    let host = base.host(base.client().with_owner_token(TOKEN));
    assert_eq!(host.keep(Keeps::Age, 30, "k-1".into()).await, Err(PageError::Unavailable));
}

#[tokio::test]
async fn answers_come_from_the_crew_in_this_ship_and_are_read_once() {
    let base = Base::new();
    let host = base.host(base.client().with_owner_token(TOKEN));
    let thread = |id: &str, ship: &str| {
        json!({ "thread": id, "subject": "Notes", "scope": { "ship": ship }, "opened_at": "a", "last_message_at": "b", "unread": 1, "unread_from": [],
            "participants": [{ "party": "owner" }, { "party": "cr_1", "role": { "kind": "role", "id": "cr_1", "title": "First mate" } }] })
    };
    let message = |seq: u64, from: &str, body: &str| {
        json!({ "message": format!("ms_{seq}"), "seq": seq, "from": from, "kind": "message", "body": body, "posted_at": "c", "states": [] })
    };
    let turn = std::sync::atomic::AtomicUsize::new(0);
    let threads = json!({ "threads": [thread("th_1", SHIP), thread("th_2", "elsewhere")] });
    let messages = json!({ "thread": "th_1", "messages": [message(1, "owner", "Report 1: mine"), message(2, "cr_1", "Hello"), message(3, "cr_1", "Report 1: Seen.")] });
    let asked = stand_in(&base.home(), move || match turn.fetch_add(1, std::sync::atomic::Ordering::SeqCst) {
        1 => reply("threads.read", messages.clone()),
        _ => reply("threads.list", threads.clone()),
    });
    let first = host.report_answers(None).await.unwrap();
    let said = Answer { report: 1, text: "Seen.".into(), at: "c".into(), from: "First mate".into() };
    assert_eq!(first.answers, Some(vec![said]));
    let again = host.report_answers(Some(first.cursor.clone())).await.unwrap();
    assert_eq!(again, Answers { cursor: first.cursor, answers: None });
    assert_eq!(asked.lock().unwrap().len(), 3);
}
