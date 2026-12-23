use super::super::structure::tests::{replace_project, stand_in, Base, SHIP, TOKEN};
use super::*;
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
fn refusal(op: &str, code: &str) -> Value {
    let mut said = reply(op, Value::Null);
    said["ok"] = json!(false);
    said["error"] = json!({ "code": code, "message": "private Engine text" });
    said["receipt"]["outcome"] = json!(code);
    said.as_object_mut().unwrap().remove("result");
    said
}
fn edit() -> PageChange {
    serde_json::from_value(json!({
        "kind": "edit", "page": "pg_a", "base": 1, "title": "Plan",
        "paragraphs": [{ "id": "para_a", "text": "Mine" }],
    }))
    .unwrap()
}
fn version(revision: u64) -> Value {
    json!({ "ship": SHIP, "page": "pg_a", "revision": revision, "title": "Plan",
        "paragraphs": [{ "id": "para_a", "text": "Theirs" }] })
}
fn saved(revision: u64) -> Value {
    json!({ "id": "rc_9", "page": "pg_a", "revision": revision })
}
fn owner(base: &Base) -> DesktopHost {
    base.host(base.client().with_owner_token(TOKEN))
}

/// What a save becomes when the Engine says `said`.
async fn save(said: Value) -> Result<PageReceipt, PageError> {
    let base = Base::new();
    let host = owner(&base);
    stand_in(&base.home(), move || said.clone());
    host.save_page(edit(), "k-1".into()).await
}

#[tokio::test]
async fn the_ship_is_the_hosts_and_the_key_is_the_callers() {
    let base = Base::new();
    let host = owner(&base);
    let asked = stand_in(&base.home(), || reply("pages.save", saved(2)));
    assert_eq!(
        host.save_page(edit(), "k-1".into()).await.unwrap().revision,
        2
    );
    let call = asked.lock().unwrap()[0].clone();
    assert_eq!(call["op"], "pages.save");
    assert_eq!(call["v"], 1);
    assert_eq!(call["idempotency_key"], "k-1");
    assert_eq!(call["input"]["ship"], SHIP);
    assert!(!call.to_string().contains(TOKEN));
}

#[tokio::test]
async fn only_a_receipt_for_this_change_is_a_save() {
    let mut other_owner = reply("pages.save", saved(2));
    other_owner["receipt"]["caller"]["authenticated"] = json!(false);
    let mut other_page = saved(2);
    other_page["page"] = json!("pg_b");
    for said in [
        reply("pages.save", saved(1)),
        reply("pages.save", saved(3)),
        reply("pages.save", other_page),
        reply("pages.list", saved(2)),
        reply("pages.save", json!({})),
        refusal("pages.save", "internal"),
        other_owner,
        json!("no reply"),
    ] {
        assert_eq!(save(said.clone()).await, Err(PageError::Unknown), "{said}");
    }
}

#[tokio::test]
async fn a_conflict_returns_both_texts_and_is_checked_against_the_change() {
    let mut receipt = saved(4);
    receipt["conflict"] = json!({ "base": version(1), "current": version(4), "proposed": edit() });
    let kept = save(reply("pages.save", receipt.clone())).await.unwrap();
    let conflict = kept.conflict.unwrap();
    assert_eq!(conflict.proposed, edit());
    assert_eq!(conflict.current.paragraphs[0].text, "Theirs");
    receipt["conflict"]["proposed"]["title"] = json!("Another change");
    assert_eq!(
        save(reply("pages.save", receipt)).await,
        Err(PageError::Unknown)
    );
}

#[tokio::test]
async fn a_refusal_is_a_code_and_an_engine_without_pages_is_named() {
    let refused = |code| Err(PageError::Refused { code });
    assert_eq!(
        save(refusal("pages.save", "too_large")).await,
        refused(ErrorCode::TooLarge)
    );
    assert_eq!(
        save(refusal("pages.save", "not_found")).await,
        refused(ErrorCode::NotFound)
    );
    assert_eq!(
        save(refusal("pages.save", "unknown_op")).await,
        Err(PageError::Unsupported)
    );

    let base = Base::new();
    let host = owner(&base);
    stand_in(&base.home(), || refusal("pages.list", "unknown_op"));
    assert_eq!(host.list_pages(None).await, Err(PageError::Unsupported));
}

#[tokio::test]
async fn a_read_is_of_the_page_and_revision_asked_for() {
    let base = Base::new();
    let host = owner(&base);
    stand_in(&base.home(), || reply("pages.read", version(3)));
    assert_eq!(
        host.read_page("pg_a".into(), Some(3))
            .await
            .unwrap()
            .revision,
        3
    );
    assert_eq!(
        host.read_page("pg_a".into(), None).await.unwrap().revision,
        3
    );
    assert_eq!(
        host.read_page("pg_a".into(), Some(2)).await,
        Err(PageError::Unavailable)
    );
    assert_eq!(
        host.read_page("pg_b".into(), None).await,
        Err(PageError::Unavailable)
    );
}

#[tokio::test]
async fn nothing_is_sent_without_an_engine_an_enrollment_or_a_plain_edit() {
    let base = Base::new();
    let host = owner(&base);
    assert_eq!(
        host.save_page(edit(), "k-1".into()).await,
        Err(PageError::Unavailable)
    );
    let asked = stand_in(&base.home(), || reply("pages.save", saved(2)));
    let restore = PageChange::Restore {
        page: "pg_a".into(),
        base: 1,
        revision: 1,
    };
    assert!(matches!(
        host.save_page(restore, "k-1".into()).await,
        Err(PageError::Refused { .. })
    ));
    replace_project(base.0.path());
    assert_eq!(
        host.save_page(edit(), "k-1".into()).await,
        Err(PageError::Unavailable)
    );
    assert_eq!(host.list_pages(None).await, Err(PageError::Unavailable));
    assert_eq!(
        host.read_page("pg_a".into(), None).await,
        Err(PageError::Unavailable)
    );
    assert!(asked.lock().unwrap().is_empty());
}
