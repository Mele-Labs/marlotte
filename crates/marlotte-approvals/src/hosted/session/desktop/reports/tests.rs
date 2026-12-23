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
    let base = Base::new();
    let host = base.host(base.client().with_owner_token(TOKEN));
    let row = json!({ "report": 7, "created_at": "a", "channel": null, "version": null, "sent_by": null, "summary": "Private",
        "has_screenshot": false, "expired": false, "note": null });
    stand_in(&base.home(), move || reply("reports.list", json!({ "reports": [row], "next_before": null })));
    let list = host.list_reports(None).await.unwrap();
    assert_eq!(list.reports[0].summary, None);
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
