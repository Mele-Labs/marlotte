use super::super::structure::tests::{replace_project, stand_in, Base, SHIP, TOKEN};
use super::*;
use serde_json::{json, Value};

pub(in super::super) fn reply(op: &str, result: Value) -> Value {
    json!({
        "ok": true, "result": result,
        "receipt": {
            "id": "rc_1", "op": op, "v": 1, "at": "2026-12-23T00:00:00Z", "outcome": "ok",
            "owner_channel": "file",
            "caller": { "kind": "person", "id": "owner", "via": "socket", "authenticated": true },
        },
    })
}
pub(in super::super) fn refusal(op: &str, code: &str) -> Value {
    let mut said = reply(op, Value::Null);
    said["ok"] = json!(false);
    said["error"] = json!({ "code": code, "message": "private Engine text" });
    said["receipt"]["outcome"] = json!(code);
    said.as_object_mut().unwrap().remove("result");
    said
}
/// An answer to version 2 of a read, signed by whoever saved it.
fn signed(op: &str, mut result: Value) -> Value {
    let row = if op == "pages.list" {
        &mut result["pages"][0]
    } else {
        &mut result
    };
    row["saved_by"] = json!(format!("agent:first-mate@{SHIP}"));
    row["saved_at"] = json!("2026-12-23T00:00:00Z");
    let mut said = reply(op, result);
    said["receipt"]["v"] = json!(2);
    said
}
/// An Engine from before some versions: it refuses each from `newest` down to the one `then` answers.
fn older(op: &'static str, newest: u64, then: Value) -> impl Fn() -> Value + Send + 'static {
    let calls = std::sync::atomic::AtomicU64::new(0);
    let refused = newest - then["receipt"]["v"].as_u64().unwrap();
    move || {
        let at = calls.fetch_add(1, std::sync::atomic::Ordering::SeqCst) % (refused + 1);
        if at == refused {
            return then.clone();
        }
        let mut said = refusal(op, "unknown_op");
        said["receipt"]["v"] = json!(newest - at);
        said
    }
}
fn listing() -> Value {
    json!({ "pages": [{ "page": "pg_a", "title": "Plan", "revision": 3, "saved_at": "2026-12-23T00:00:00Z" }], "next_before": null })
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
    // The refusal of version 1 is the one that says there are no Pages at all.
    let asked = stand_in(
        &base.home(),
        older("pages.list", 3, refusal("pages.list", "unknown_op")),
    );
    assert_eq!(host.list_pages(None).await, Err(PageError::Unsupported));
    assert_eq!(asked.lock().unwrap().len(), 3);
}

#[tokio::test]
async fn a_list_says_who_saved_each_revision_and_an_older_engine_still_lists_and_reads() {
    let base = Base::new();
    let host = owner(&base);
    stand_in(
        &base.home(),
        older("pages.list", 3, signed("pages.list", listing())),
    );
    let said = serde_json::to_value(host.list_pages(None).await.unwrap()).unwrap();
    assert_eq!(
        said["pages"][0]["saved_by"],
        format!("agent:first-mate@{SHIP}")
    );

    let base = Base::new();
    let host = owner(&base);
    let asked = stand_in(
        &base.home(),
        older("pages.list", 3, reply("pages.list", listing())),
    );
    let said = serde_json::to_value(host.list_pages(None).await.unwrap()).unwrap();
    assert_eq!(said, listing());
    let versions: Vec<_> = asked
        .lock()
        .unwrap()
        .iter()
        .map(|call| call["v"].clone())
        .collect();
    assert_eq!(versions, [3, 2, 1]);

    let base = Base::new();
    let host = owner(&base);
    stand_in(
        &base.home(),
        older("pages.read", 2, reply("pages.read", version(3))),
    );
    let found = host.read_page("pg_a".into(), None).await.unwrap();
    assert_eq!((found.version.revision, found.saved_by), (3, None));
}

#[tokio::test]
async fn a_read_is_of_the_page_and_revision_asked_for() {
    let base = Base::new();
    let host = owner(&base);
    stand_in(&base.home(), || signed("pages.read", version(3)));
    for revision in [Some(3), None] {
        let found = host.read_page("pg_a".into(), revision).await.unwrap();
        assert_eq!(found.version.revision, 3);
        assert_eq!(found.saved_by, Some(format!("agent:first-mate@{SHIP}")));
    }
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

fn arrangement(number: u64, kind: &str, archived: bool) -> Value {
    let mut place = json!({ "kind": kind });
    if kind != "ship" {
        place["id"] = json!("tides");
    }
    json!({ "number": number, "place": place, "archived": archived, "by": "person:owner", "at": "2026-12-23T00:00:00Z" })
}
fn to_tides() -> ArrangeChange {
    serde_json::from_value(json!({ "kind": "move", "place": { "kind": "voyage", "id": "tides" } }))
        .unwrap()
}

/// What a change made from number 1 becomes when the Engine says `said`.
async fn arrange(change: ArrangeChange, said: Value) -> Result<PageArranged, PageError> {
    let base = Base::new();
    let host = owner(&base);
    stand_in(&base.home(), move || said.clone());
    host.arrange_page("pg_a".into(), 1, change, "k-1".into())
        .await
}
fn arranged(now: Value) -> Value {
    reply(
        "pages.arrange",
        json!({ "id": "rc_9", "page": "pg_a", "arrangement": now }),
    )
}

#[tokio::test]
async fn a_page_is_moved_or_archived_only_when_the_engine_says_so() {
    let moved = arrange(to_tides(), arranged(arrangement(2, "voyage", false))).await;
    assert_eq!(moved.unwrap().arrangement.number, 2);
    // It was there already.
    assert!(
        arrange(to_tides(), arranged(arrangement(1, "voyage", false)))
            .await
            .is_ok()
    );
    let archive = ArrangeChange::Archive {};
    assert!(
        arrange(archive.clone(), arranged(arrangement(2, "ship", true)))
            .await
            .is_ok()
    );
    let mut other_page = arranged(arrangement(2, "voyage", false));
    other_page["result"]["page"] = json!("pg_b");
    for (change, said) in [
        (to_tides(), other_page),
        (to_tides(), arranged(arrangement(2, "mission", false))),
        (to_tides(), arranged(arrangement(3, "voyage", false))),
        (archive, arranged(arrangement(2, "ship", false))),
        (
            ArrangeChange::Unarchive {},
            arranged(arrangement(2, "ship", true)),
        ),
        (to_tides(), json!("no reply")),
    ] {
        assert_eq!(
            arrange(change, said.clone()).await,
            Err(PageError::Unknown),
            "{said}"
        );
    }
    assert_eq!(
        arrange(to_tides(), refusal("pages.arrange", "unknown_op")).await,
        Err(PageError::Unsupported)
    );
    assert_eq!(
        arrange(to_tides(), refusal("pages.arrange", "not_found")).await,
        Err(PageError::Refused {
            code: ErrorCode::NotFound
        })
    );
}

#[tokio::test]
async fn a_move_from_an_older_number_is_told_what_holds() {
    let mut said = arranged(arrangement(4, "mission", false));
    said["result"]["conflict"] =
        json!({ "base": arrangement(1, "ship", false), "proposed": to_tides() });
    let kept = arrange(to_tides(), said.clone()).await.unwrap();
    assert_eq!(
        (kept.arrangement.number, kept.conflict.is_some()),
        (4, true)
    );
    said["result"]["conflict"]["proposed"] = json!({ "kind": "archive" });
    assert_eq!(arrange(to_tides(), said).await, Err(PageError::Unknown));
}

#[tokio::test]
async fn the_list_has_places_where_the_engine_holds_them_and_is_whole_where_it_does_not() {
    let base = Base::new();
    let host = owner(&base);
    let row = json!({ "page": "pg_a", "title": "Plan", "revision": 1, "saved_by": "person:owner",
        "saved_at": "2026-12-23T00:00:00Z", "arrangement": arrangement(2, "voyage", true) });
    let listing = json!({ "pages": [row], "next_before": null });
    let asked = stand_in(&base.home(), move || {
        let mut said = reply("pages.list", listing.clone());
        said["receipt"]["v"] = json!(3);
        said
    });
    match host.list_pages(None).await.unwrap() {
        ListedPages::Placed(list) => assert_eq!(list.pages[0].arrangement.number, 2),
        plain => panic!("{plain:?}"),
    }
    let call = asked.lock().unwrap()[0].clone();
    assert_eq!(
        (&call["v"], &call["input"]["archived"]),
        (&json!(3), &json!("include"))
    );
}
