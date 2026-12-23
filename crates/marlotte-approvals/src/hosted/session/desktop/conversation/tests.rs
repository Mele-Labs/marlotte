use super::super::structure::tests::{daemon, replace_project, role, stand_in, Asked, Base, SHIP, TOKEN};
use super::*;
use marlotte_engine_api::Call;
use serde_json::{json, Value};
use std::sync::atomic::{AtomicUsize, Ordering};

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
fn roles() -> Value {
    reply(
        "crew.roles",
        json!({ "roles": [
            { "role": { "kind": "role", "id": "cr_o", "title": "First mate" }, "ship": "other", "name": "first-mate", "claims": [] },
            { "role": { "kind": "role", "id": "cr_m", "title": "First mate" }, "ship": SHIP, "name": "first-mate", "claims": [] },
        ]}),
    )
}
fn thread(id: &str, at: &str, voyage: Option<&str>, subject: &str, parties: &[&str]) -> Value {
    let mut scope = json!({ "ship": SHIP });
    if let Some(voyage) = voyage {
        scope["voyage"] = json!(voyage);
    }
    json!({ "thread": id, "subject": subject, "scope": scope, "opened_at": at, "unread": 0, "unread_from": [],
        "participants": parties.iter().map(|p| json!({ "party": p })).collect::<Vec<_>>() })
}
const OURS: &str = "Conversation with First mate";
fn listed(threads: Vec<Value>) -> Value {
    reply("threads.list", json!({ "threads": threads }))
}
fn ours() -> Value {
    listed(vec![thread("th_1", "2026-12-23T00:00:00Z", None, OURS, &["cr_m", "owner"])])
}
fn posted(message: &str) -> Value {
    reply("threads.post", json!({ "message": message, "seq": 1 }))
}

/// A stand-in that gives these answers in turn.
fn says(base: &Base, answers: Vec<Value>) -> Asked {
    let next = AtomicUsize::new(0);
    stand_in(&base.home(), move || {
        answers[next.fetch_add(1, Ordering::SeqCst).min(answers.len() - 1)].clone()
    })
}
fn owner(base: &Base) -> DesktopHost {
    base.host(base.client().with_owner_token(TOKEN))
}
async fn post(host: &DesktopHost) -> Result<(String, Posted), PageError> {
    host.post_conversation(Role::FirstMate, "Hello".into(), None, "k-1".into())
        .await
}

#[tokio::test]
async fn only_the_thread_of_the_two_of_them_is_used() {
    let at = "2026-12-22T00:00:00Z";
    let threads = [
        thread("th_voyage", at, Some("booking"), OURS, &["cr_m", "owner"]),
        thread("th_three", at, None, OURS, &["cr_e", "cr_m", "owner"]),
        thread("th_other_role", at, None, OURS, &["cr_e", "owner"]),
        thread("th_other_talk", at, None, "Release", &["cr_m", "owner"]),
        thread("th_later", "2026-12-23T00:00:01Z", None, OURS, &["cr_m", "owner"]),
        thread("th_1", "2026-12-23T00:00:00Z", None, OURS, &["cr_m", "owner"]),
    ]
    .map(|t| serde_json::from_value(t).unwrap());
    assert_eq!(conversation(threads.to_vec(), SHIP, "cr_m", OURS).as_deref(), Some("th_1"));
    assert_eq!(conversation(threads[..4].to_vec(), SHIP, "cr_m", OURS), None);
    assert_eq!(conversation(threads.to_vec(), "other", "cr_m", OURS), None);
}

#[tokio::test]
async fn the_words_go_to_the_role_of_this_ship_as_the_owner() {
    let base = Base::new();
    let host = owner(&base);
    let asked = says(&base, vec![roles(), listed(vec![]), reply("threads.open", json!({ "thread": "th_9" })), posted("ms_1")]);
    let (thread, message) = post(&host).await.unwrap();
    assert_eq!((thread.as_str(), message.message.as_str()), ("th_9", "ms_1"));
    let calls = asked.lock().unwrap().clone();
    let ops: Vec<_> = calls.iter().map(|c| c["op"].as_str().unwrap()).collect();
    assert_eq!(ops, ["crew.roles", "threads.list", "threads.open", "threads.post"]);
    assert_eq!(calls[2]["input"]["with"], json!([{ "ship": SHIP, "role": "first-mate" }]));
    assert_eq!(calls[2]["input"]["scope"], json!({ "ship": SHIP }));
    assert_eq!(calls[2]["idempotency_key"], format!("conversation-{SHIP}-first-mate"));
    assert_eq!(calls[3]["input"]["thread"], "th_9");
    assert_eq!(calls[3]["input"]["body"], "Hello");
    assert_eq!(calls[3]["idempotency_key"], "k-1");
    assert!(!json!(calls).to_string().contains(TOKEN));
}

#[tokio::test]
async fn words_are_kept_only_when_the_engine_says_so() {
    let mut not_owner = posted("ms_1");
    not_owner["receipt"]["caller"]["authenticated"] = json!(false);
    for said in [not_owner, posted("x"), reply("threads.read", json!({})), json!("no reply")] {
        let base = Base::new();
        let host = owner(&base);
        says(&base, vec![roles(), ours(), said.clone()]);
        assert_eq!(post(&host).await, Err(PageError::Unknown), "{said}");
    }
    // Before the words are sent, nothing can have been kept.
    let base = Base::new();
    let host = owner(&base);
    let asked = says(&base, vec![roles(), listed(vec![]), json!("no reply")]);
    assert_eq!(post(&host).await, Err(PageError::Unavailable));
    assert_eq!(asked.lock().unwrap().len(), 3);
}

#[tokio::test]
async fn nothing_is_sent_without_an_engine_an_enrollment_or_the_role() {
    let base = Base::new();
    let host = owner(&base);
    assert_eq!(post(&host).await, Err(PageError::Unavailable));
    let asked = says(&base, vec![reply("crew.roles", json!({ "roles": [] }))]);
    let missing = PageError::Refused { code: ErrorCode::NotFound };
    assert_eq!(post(&host).await, Err(missing));
    assert_eq!(host.read_conversation(Role::FirstMate, None).await, Err(missing));
    assert_eq!(asked.lock().unwrap().len(), 2);
    replace_project(base.0.path());
    assert_eq!(post(&host).await, Err(PageError::Unavailable));
    assert_eq!(asked.lock().unwrap().len(), 2);
}

#[tokio::test]
#[ignore = "requires the sibling crew daemon built from the same source"]
async fn a_disposable_engine_keeps_each_message_once_and_in_order() {
    let base = Base::new();
    let (_server, token) = daemon(&base, &base.home()).await;
    let client = base.client().with_owner_token(&token);
    role(&client, SHIP, "first-mate").await;
    role(&client, SHIP, "engineer").await;
    let host = base.host(client);
    let mate = Role::FirstMate;
    assert_eq!(host.read_conversation(mate, None).await, Ok(None));

    let (thread, first) = post(&host).await.unwrap();
    assert_eq!(post(&host).await.unwrap(), (thread.clone(), first.clone()), "asked again, kept once");
    let part = |body: &str, key: &str| host.post_conversation(mate, body.into(), Some(first.message.clone()), key.into());
    let (same, second) = part("More", "k-2").await.unwrap();
    assert_eq!((same.as_str(), second.seq), (thread.as_str(), 2));
    // The same key never carries other words, and long words are refused whole.
    assert!(matches!(part("Other", "k-2").await, Err(PageError::Refused { .. })));
    assert!(matches!(part(&"a".repeat(4097), "k-3").await, Err(PageError::Refused { .. })));

    let read = host.read_conversation(mate, None).await.unwrap().unwrap();
    let said: Vec<_> = read.messages.iter().map(|m| (m.from.as_str(), m.body.as_str(), m.reply_to.as_deref())).collect();
    assert_eq!(said, [("owner", "Hello", None), ("owner", "More", Some(first.message.as_str()))]);
    assert_eq!(host.read_conversation(mate, Some(1)).await.unwrap().unwrap().messages.len(), 1);
    // Another role's conversation is another thread.
    assert_eq!(host.read_conversation(Role::Engineer, None).await, Ok(None));
}

#[tokio::test]
#[ignore = "requires the sibling crew daemon built from the same source"]
async fn a_thread_the_role_opened_elsewhere_is_never_taken_for_this_one() {
    let base = Base::new();
    let (_server, token) = daemon(&base, &base.home()).await;
    let client = base.client().with_owner_token(&token);
    role(&client, SHIP, "first-mate").await;
    let open = json!({ "with": [{ "ship": SHIP, "role": "first-mate" }], "subject": "Release", "scope": { "ship": SHIP } });
    let other = client.call(Call::new("threads.open", open).with_idempotency_key("other")).await.unwrap();
    let host = base.host(client);
    let (thread, _) = post(&host).await.unwrap();
    assert_ne!(other.result.unwrap()["thread"], json!(thread));
}
