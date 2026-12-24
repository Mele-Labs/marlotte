use super::super::pages::tests::{refusal, reply};
use super::super::structure::tests::{replace_project, stand_in, Base, SHIP, TOKEN};
use super::*;
use marlotte_engine_api::ErrorCode;
use serde_json::{json, Value};

fn layout(order: u32) -> Value {
    json!({ "v": 1, "blocks": [{ "id": "a", "kind": "page", "shows": { "page": "pg_a" }, "column": 0, "order": order, "width": 7, "height": 0 }] })
}
fn saved(voyage: Value, number: u64, layout: Value) -> Value {
    json!({ "voyage": voyage, "number": number, "layout": layout, "by": "person:owner", "at": "2026-12-23T00:00:00Z" })
}
fn owner(base: &Base) -> DesktopHost {
    base.host(base.client().with_owner_token(TOKEN))
}
fn change() -> Option<Layout> {
    serde_json::from_value(layout(1)).unwrap()
}
async fn set(said: Value) -> Result<LayoutSet, PageError> {
    let base = Base::new();
    let host = owner(&base);
    stand_in(&base.home(), move || said.clone());
    host.set_layout(Some("tides".into()), 2, change(), "k-1".into()).await
}

#[tokio::test]
async fn the_ship_is_the_hosts_and_the_key_is_the_callers() {
    let base = Base::new();
    let host = owner(&base);
    let asked = stand_in(&base.home(), || reply("layouts.set", json!({ "id": "rc_9", "saved": saved(Value::Null, 1, Value::Null) })));
    host.set_layout(None, 0, None, "k-1".into()).await.unwrap();
    let call = asked.lock().unwrap()[0].clone();
    assert_eq!((&call["op"], &call["idempotency_key"]), (&json!("layouts.set"), &json!("k-1")));
    assert_eq!(call["input"], json!({ "ship": SHIP, "base": 0, "layout": null }));
    assert!(!call.to_string().contains(TOKEN));
}

#[tokio::test]
async fn only_an_answer_for_this_change_is_believed() {
    let said = |saved: Value| reply("layouts.set", json!({ "id": "rc_9", "saved": saved }));
    for number in [2, 3] {
        assert_eq!(set(said(saved(json!("tides"), number, layout(1)))).await.unwrap().saved.number, number);
    }
    for wrong in [
        said(saved(json!("tides"), 4, layout(1))),
        said(saved(json!("tides"), 3, layout(2))),
        said(saved(json!("other"), 3, layout(1))),
        said(saved(Value::Null, 3, layout(1))),
        refusal("layouts.set", "internal"),
        json!("no reply"),
    ] {
        assert_eq!(set(wrong.clone()).await, Err(PageError::Unknown), "{wrong}");
    }
}

#[tokio::test]
async fn a_conflict_returns_what_was_sent_and_what_holds() {
    let conflict = |proposed: Value| {
        reply("layouts.set", json!({ "id": "rc_9", "saved": saved(json!("tides"), 5, layout(9)),
            "conflict": { "base": saved(json!("tides"), 2, layout(3)), "proposed": proposed } }))
    };
    let said = set(conflict(layout(1))).await.unwrap();
    assert_eq!((said.saved.number, said.conflict.unwrap().proposed), (5, change()));
    assert_eq!(set(conflict(layout(4))).await, Err(PageError::Unknown));
}

#[tokio::test]
async fn an_older_engine_and_a_refusal_are_named() {
    assert_eq!(set(refusal("layouts.set", "unknown_op")).await, Err(PageError::Unsupported));
    assert_eq!(set(refusal("layouts.set", "bad_input")).await, Err(PageError::Refused { code: ErrorCode::BadInput }));
}

#[tokio::test]
async fn a_list_is_of_the_voyage_asked_for_and_nothing_is_sent_without_an_enrollment() {
    let base = Base::new();
    let host = owner(&base);
    let asked = stand_in(&base.home(), || {
        reply("layouts.list", json!({ "layouts": [saved(Value::Null, 1, layout(1)), saved(json!("tides"), 2, Value::Null)], "next_after": null }))
    });
    assert_eq!(host.list_layouts("tides".into()).await.unwrap().layouts.len(), 2);
    assert_eq!(host.list_layouts("other".into()).await, Err(PageError::Unavailable));
    let sent = asked.lock().unwrap().len();
    replace_project(base.0.path());
    assert_eq!(host.list_layouts("tides".into()).await, Err(PageError::Unavailable));
    assert_eq!(host.set_layout(None, 0, None, "k-1".into()).await, Err(PageError::Unavailable));
    assert_eq!(asked.lock().unwrap().len(), sent);
}
