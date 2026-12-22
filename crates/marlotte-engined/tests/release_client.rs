//! The owner's release client against a stand-in socket that forges, garbles or loses the reply. The host's tests in
//! marlotte-approvals run it against a disposable Engine.
#![allow(unexpected_cfgs)]
#![cfg(crew_messaging)]

use std::io::{BufRead, BufReader, Read, Write};
use std::os::unix::net::UnixListener;
use std::path::PathBuf;
use std::sync::{Arc, Mutex};

use marlotte_engine::api::ErrorCode;
use marlotte_engine_client::release::{CrewReleaseClient, HolderRelease, ReleaseError};
use marlotte_engine_client::EngineClient;
use serde_json::{json, Value};
use tempfile::TempDir;

const SHIP: &str = "marlotte";
/// What a stand-in Engine is sent as the owner token. No Engine ever issued it.
const TOKEN: &str = "synthetic-token-for-a-stand-in-socket";

fn client(home: &PathBuf) -> CrewReleaseClient {
    CrewReleaseClient::new(EngineClient::at(home).with_owner_token(TOKEN), SHIP).unwrap()
}

/// A socket that is no Engine: a roster for `crew.roles`, and `say` for a release, or no answer at all.
struct StandIn {
    _dir: TempDir,
    home: PathBuf,
    asked: Arc<Mutex<Vec<Value>>>,
}

impl StandIn {
    fn new(roles: Value, say: Option<(u16, Value)>) -> Self {
        let dir = tempfile::Builder::new().prefix("mf-").tempdir_in("/tmp").unwrap();
        let home = dir.path().join("h");
        std::fs::create_dir(&home).unwrap();
        let listener = UnixListener::bind(home.join("fleet.sock")).unwrap();
        let asked = Arc::new(Mutex::new(Vec::new()));
        let kept = asked.clone();
        std::thread::spawn(move || {
            for stream in listener.incoming() {
                let mut stream = stream.unwrap();
                let mut reader = BufReader::new(stream.try_clone().unwrap());
                let mut length = 0;
                loop {
                    let mut line = String::new();
                    reader.read_line(&mut line).unwrap();
                    if let Some(value) = line.to_lowercase().strip_prefix("content-length:") {
                        length = value.trim().parse().unwrap();
                    }
                    if line.trim().is_empty() {
                        break;
                    }
                }
                let mut body = vec![0; length];
                reader.read_exact(&mut body).unwrap();
                let call: Value = serde_json::from_slice(&body).unwrap();
                let answer = if call["op"] == "crew.roles" { Some((200, roles.clone())) } else { say.clone() };
                kept.lock().unwrap().push(call);
                let Some((status, body)) = answer else { continue };
                let body = body.to_string();
                write!(stream, "HTTP/1.1 {status} X\r\ncontent-length: {}\r\n\r\n{body}", body.len()).unwrap();
            }
        });
        Self { _dir: dir, home, asked }
    }

    fn releases(&self) -> Vec<Value> {
        self.asked.lock().unwrap().iter().filter(|call| call["op"] == "crew.release").cloned().collect()
    }
}

fn ok(op: &str, result: Value) -> Value {
    json!({ "ok": true, "result": result, "receipt": {
        "id": "rc_1", "op": op, "v": 1, "at": "2026-12-21T00:00:00Z", "outcome": "ok", "owner_channel": "file",
        "caller": { "kind": "person", "id": "owner", "via": "socket", "authenticated": true },
    }})
}

fn refusal(error: Value) -> Value {
    let mut reply = ok("crew.release", json!(null));
    reply["ok"] = json!(false);
    reply["receipt"]["outcome"] = error["code"].clone();
    reply["error"] = error;
    reply.as_object_mut().unwrap().remove("result");
    reply
}

fn held(id: &str, name: &str, binding: &str) -> Value {
    json!({ "role": { "kind": "role", "id": id, "title": "T" }, "ship": SHIP, "name": name, "claims": [],
        "holder": { "binding": binding, "epoch": 1, "provider": "p", "harness": "h", "label": "l",
            "since": "2026-12-21T00:00:00Z" } })
}

fn roster() -> Value {
    ok("crew.roles", json!({ "roles": [held("cr_a", "a", "bd_a"), held("cr_b", "b", "bd_b")] }))
}

/// `reply` with the value at a JSON pointer replaced.
fn with(mut reply: Value, pointer: &str, value: Value) -> Value {
    let (parent, field) = pointer.rsplit_once('/').unwrap();
    reply.pointer_mut(parent).unwrap()[field] = value;
    reply
}

fn forgeries(reply: &Value) -> Vec<Value> {
    [
        ("/receipt/op", json!("crew.bind")),
        ("/receipt/v", json!(2)),
        ("/receipt/id", json!("")),
        ("/receipt/outcome", json!("not_found")),
        ("/receipt/owner_channel", json!(null)),
        ("/receipt/caller/kind", json!("agent")),
        ("/receipt/caller/id", json!("someone")),
        ("/receipt/caller/authenticated", json!(false)),
        ("/receipt/caller/binding", json!("bd_1")),
        ("/ok", json!(!reply["ok"].as_bool().unwrap())),
    ]
    .into_iter()
    .map(|(pointer, value)| with(reply.clone(), pointer, value))
    .collect()
}

async fn release(say: Option<(u16, Value)>) -> (Result<HolderRelease, ReleaseError>, Vec<Value>) {
    let engine = StandIn::new(roster(), say);
    let client = client(&engine.home);
    let holder = client.seat("cr_a").await.unwrap().holder.unwrap();
    (client.release(&holder).await, engine.releases())
}

#[tokio::test]
async fn a_release_names_one_binding_and_is_sent_once() {
    let good = ok("crew.release", json!({ "binding": "bd_a", "ended_at": "2026-12-21T01:00:00Z" }));
    let (released, sent) = release(Some((200, good))).await;
    assert_eq!(released, Ok(HolderRelease::Released { ended_at: "2026-12-21T01:00:00Z".into() }));
    assert_eq!(sent.len(), 1);
    assert_eq!(sent[0]["input"], json!({ "binding": "bd_a", "reason": "Released by the owner." }));
    assert!(sent[0]["idempotency_key"].as_str().unwrap().starts_with("crew-release-v1-"));
}

#[tokio::test]
async fn a_release_it_cannot_confirm_is_unknown_and_sent_once() {
    let good = ok("crew.release", json!({ "binding": "bd_a", "ended_at": "2026-12-21T01:00:00Z" }));
    let ended = refusal(json!({ "code": "refused", "message": "", "reason": "binding_ended" }));
    let mut says = vec![
        None,
        Some((200, json!("not a reply"))),
        Some((502, json!({ "ok": false }))),
        Some((200, with(good.clone(), "/result/binding", json!("bd_b")))),
        Some((200, refusal(json!({ "code": "internal", "message": "" })))),
    ];
    says.extend(forgeries(&good).into_iter().map(|reply| Some((200, reply))));
    says.extend(forgeries(&ended).into_iter().map(|reply| Some((200, reply))));
    for say in says {
        let (released, sent) = release(say.clone()).await;
        assert_eq!(released, Ok(HolderRelease::Unknown), "{say:?}");
        assert_eq!(sent.len(), 1, "{say:?}");
    }
}

#[tokio::test]
async fn an_ended_binding_is_a_change_and_other_refusals_are_errors() {
    let refused = |code: &str, reason: &str| {
        Some((200, refusal(json!({ "code": code, "message": "the secret text", "reason": reason }))))
    };
    assert_eq!(release(refused("refused", "binding_ended")).await.0, Ok(HolderRelease::Changed));
    for (code, reason, expected) in [
        ("not_found", "", ErrorCode::NotFound),
        ("forbidden", "", ErrorCode::Forbidden),
        ("refused", "other", ErrorCode::Refused),
    ] {
        let error = release(refused(code, reason)).await.0.unwrap_err();
        assert_eq!(error, ReleaseError::Refused(expected));
        assert!(!format!("{error} {error:?}").contains("secret"));
    }
}

#[tokio::test]
async fn a_roster_that_is_foreign_ambiguous_or_forged_gives_no_holder() {
    let second = |role: Value| with(roster(), "/result/roles", json!([held("cr_a", "a", "bd_a"), role]));
    let mut cases = vec![
        (second(held("cr_a", "b", "bd_b")), ReleaseError::Ambiguous),
        (second(held("cr_b", "a", "bd_b")), ReleaseError::Ambiguous),
        (second(held("cr_b", "b", "bd_a")), ReleaseError::Ambiguous),
        (second(with(held("cr_b", "b", "bd_b"), "/ship", json!("other"))), ReleaseError::Ambiguous),
        (second(with(held("cr_b", "b", "bd_b"), "/role/kind", json!("ship"))), ReleaseError::Ambiguous),
        (with(roster(), "/result/roles", json!([])), ReleaseError::NoSuchRole),
    ];
    let mut op = forgeries(&roster());
    op.push(json!("not a reply"));
    cases.extend(op.into_iter().map(|reply| (reply, ReleaseError::Unavailable)));
    for (reply, expected) in cases {
        let engine = StandIn::new(reply.clone(), None);
        assert_eq!(client(&engine.home).seat("cr_a").await.unwrap_err(), expected, "{reply}");
        assert_eq!(engine.asked.lock().unwrap().len(), 1);
    }
}

#[tokio::test]
async fn an_absent_engine_or_a_caller_that_is_not_the_owner_starts_nothing() {
    let dir = tempfile::Builder::new().prefix("mf-").tempdir_in("/tmp").unwrap();
    let home = dir.path().join("h");
    let holder = serde_json::from_value(held("cr_a", "a", "bd_a")["holder"].clone()).unwrap();
    assert_eq!(client(&home).seat("cr_a").await.unwrap_err(), ReleaseError::Unavailable);
    assert_eq!(client(&home).release(&holder).await.unwrap_err(), ReleaseError::Unavailable);
    assert!(!home.exists());
    let at = || EngineClient::at(&home);
    for client in [at(), at().with_caller("person:owner"), at().with_binding_token("bt"), at().with_owner_token(" ")] {
        assert_eq!(CrewReleaseClient::new(client, SHIP).unwrap_err(), ReleaseError::NotOwner);
    }
    assert!(!format!("{:?}", client(&home)).contains(TOKEN));
}
