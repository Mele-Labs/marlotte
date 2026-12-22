//! The owner's crew structure client against a disposable Engine on its own socket, and against a stand-in socket
//! that loses, forges or garbles the reply.
#![allow(unexpected_cfgs)]
#![cfg(crew_messaging)]

use std::io::{BufRead, BufReader, Read, Write};
use std::os::unix::net::UnixListener;
use std::path::PathBuf;
use std::sync::{Arc, Mutex};

use marlotte_engine::api::{Call, Caller, Credential, ErrorCode, Reply};
use marlotte_engine::registry::sha256_hex;
use marlotte_engine::Engine;
use marlotte_engine_client::structure::{CrewStructureClient, StructureChange, StructureError, StructureSave};
use marlotte_engine_client::EngineClient;
use marlotte_engined::{Instance, Server};
use serde_json::{json, Value};
use tempfile::TempDir;

const SHIP: &str = "marlotte";
/// What a stand-in Engine is sent as the owner token. No Engine ever issued it.
const TOKEN: &str = "synthetic-token-for-a-stand-in-socket";

fn short_home() -> (TempDir, PathBuf) {
    let dir = tempfile::Builder::new().prefix("mf-").tempdir_in("/tmp").unwrap();
    let home = dir.path().join("h");
    (dir, home)
}

/// The Engine served in this process on a home of its own, with the owner token it made there.
struct Running {
    _dir: TempDir,
    home: PathBuf,
    engine: Arc<Engine>,
    token: String,
}

impl Running {
    fn start() -> Self {
        let (dir, home) = short_home();
        let instance = Instance::acquire(&home).unwrap().expect("a fresh home is unlocked");
        let engine = Arc::new(Engine::open(&home).unwrap());
        let server = Server::bind(engine.clone(), instance).unwrap();
        tokio::spawn(server.run(std::future::pending::<()>()));
        let token = std::fs::read_to_string(home.join("private/owner.token")).unwrap().trim().to_owned();
        Self { _dir: dir, home, engine, token }
    }

    fn client(&self, ship: &str) -> CrewStructureClient {
        CrewStructureClient::new(EngineClient::at(&self.home).with_owner_token(&self.token), ship).unwrap()
    }

    fn owner(&self, op: &str, input: Value, key: &str) -> Reply {
        let token_sha256 = sha256_hex(self.token.as_bytes());
        let owner = Caller::presenting(Credential::Owner { token_sha256 }, Some(501));
        self.engine.dispatch(Call::new(op, input).with_idempotency_key(key), &owner)
    }

    fn role(&self, ship: &str, name: &str) -> String {
        let input = json!({ "scope": { "ship": ship }, "role": name, "title": format!("The {name}") });
        let reply = self.owner("crew.register", input, &format!("reg-{ship}-{name}"));
        reply.result.unwrap_or_else(|| panic!("{:?}", reply.error))["role"].as_str().unwrap().to_owned()
    }
}

fn change(value: Value) -> StructureChange {
    serde_json::from_value(value).unwrap()
}

fn json_of(save: &StructureSave) -> Value {
    serde_json::to_value(save).unwrap()
}

#[tokio::test]
async fn reads_and_saves_in_the_engines_field_names() {
    let engine = Running::start();
    let (mate, eng) = (engine.role(SHIP, "first-mate"), engine.role(SHIP, "engineering"));
    let client = engine.client(SHIP);
    let empty = json!({ "ship": SHIP, "revision": 0, "roles": [
        { "id": eng, "name": "engineering", "title": "The engineering" },
        { "id": mate, "name": "first-mate", "title": "The first-mate" },
    ]});
    assert_eq!(serde_json::to_value(client.read().await.unwrap()).unwrap(), empty);

    let saved = client
        .save(change(json!({ "expected_revision": 0, "roles": [
            { "id": mate, "reports_to": null },
            { "id": eng, "reports_to": mate, "responsibilities": "Builds it.\nTests it." },
        ]})))
        .await
        .unwrap();
    let chart = json!({ "ship": SHIP, "revision": 1, "roles": [
        { "id": eng, "name": "engineering", "title": "The engineering", "reports_to": mate,
          "responsibilities": "Builds it.\nTests it." },
        { "id": mate, "name": "first-mate", "title": "The first-mate" },
    ]});
    assert_eq!(json_of(&saved), json!({ "state": "saved", "chart": chart }));
    assert_eq!(serde_json::to_value(client.read().await.unwrap()).unwrap(), chart);
}

#[tokio::test]
async fn the_same_change_saved_again_is_applied_once_from_any_client_in_any_order() {
    let engine = Running::start();
    let (mate, eng) = (engine.role(SHIP, "first-mate"), engine.role(SHIP, "engineering"));
    let first = json!({ "expected_revision": 0, "roles": [{ "id": mate }, { "id": eng, "reports_to": mate }] });
    let turned = json!({ "scope": { "ship": SHIP }, "expected_revision": 0,
        "roles": [{ "id": eng, "reports_to": mate }, { "id": mate }] });
    let saved = json_of(&engine.client(SHIP).save(change(first.clone())).await.unwrap());
    assert_eq!(saved["state"], "saved");
    // A new client holds nothing from the first, as after a restart.
    assert_eq!(json_of(&engine.client(SHIP).save(change(turned)).await.unwrap()), saved);
    assert_eq!(engine.client(SHIP).read().await.unwrap().revision, 1);

    // Another change at the revision already used is a conflict, and so is a chart that lacks a new role.
    let other = json!({ "expected_revision": 0, "roles": [{ "id": mate }, { "id": eng }] });
    assert_eq!(json_of(&engine.client(SHIP).save(change(other)).await.unwrap()), json!({ "state": "conflict" }));
    let design = engine.role(SHIP, "design");
    let short = json!({ "expected_revision": 1, "roles": [{ "id": mate }, { "id": eng }] });
    assert_eq!(json_of(&engine.client(SHIP).save(change(short)).await.unwrap()), json!({ "state": "conflict" }));

    // Past later changes, the first change still answers with its own chart.
    let next = json!({ "expected_revision": 1, "roles": [{ "id": mate }, { "id": eng }, { "id": design }] });
    assert_eq!(json_of(&engine.client(SHIP).save(change(next)).await.unwrap())["chart"]["revision"], 2);
    assert_eq!(json_of(&engine.client(SHIP).save(change(first)).await.unwrap()), saved);
    assert_eq!(engine.client(SHIP).read().await.unwrap().revision, 2);
}

#[tokio::test]
async fn another_ship_is_refused_and_unchanged() {
    let engine = Running::start();
    let (ours, theirs) = (engine.role(SHIP, "first-mate"), engine.role("other", "first-mate"));
    let client = engine.client(SHIP);
    let named = json!({ "scope": { "ship": "other" }, "expected_revision": 0, "roles": [{ "id": theirs }] });
    assert_eq!(client.save(change(named)).await.unwrap_err(), StructureError::ForeignScope);
    for roles in [json!([{ "id": theirs }]), json!([{ "id": ours, "reports_to": theirs }])] {
        let refused = client.save(change(json!({ "expected_revision": 0, "roles": roles }))).await.unwrap_err();
        assert_eq!(refused, StructureError::Refused(ErrorCode::BadInput));
    }
    assert_eq!(client.read().await.unwrap().revision, 0);
    assert_eq!(engine.client("other").read().await.unwrap().revision, 0);
}

#[tokio::test]
async fn only_a_proved_owner_reads_or_saves() {
    let engine = Running::start();
    let mate = engine.role(SHIP, "first-mate");
    let at = || EngineClient::at(&engine.home);
    for client in [at(), at().with_caller("person:owner"), at().with_binding_token("bt"), at().with_owner_token(" "),
        at().with_owner_token("two\nlines")]
    {
        assert_eq!(CrewStructureClient::new(client, SHIP).unwrap_err(), StructureError::NotOwner);
    }
    let wrong = CrewStructureClient::new(at().with_owner_token(TOKEN), SHIP).unwrap();
    assert_eq!(wrong.read().await.unwrap_err(), StructureError::Refused(ErrorCode::Forbidden));
    let roles = json!({ "expected_revision": 0, "roles": [{ "id": mate }] });
    assert_eq!(wrong.save(change(roles)).await.unwrap_err(), StructureError::Refused(ErrorCode::Forbidden));
    assert_eq!(engine.client(SHIP).read().await.unwrap().revision, 0);
    assert!(!format!("{wrong:?}").contains(TOKEN));
}

#[test]
fn a_change_names_no_key_credential_or_other_field() {
    let role = json!({ "id": "cr_a", "title": "Captain" });
    for value in [
        json!({ "expected_revision": 0, "roles": [], "idempotency_key": "mine" }),
        json!({ "expected_revision": 0, "roles": [], "ship": "other" }),
        json!({ "expected_revision": 0, "roles": [role] }),
        json!({ "expected_revision": -1, "roles": [] }),
        json!({ "roles": [] }),
    ] {
        assert!(serde_json::from_value::<StructureChange>(value.clone()).is_err(), "{value}");
    }
}

/// How a stand-in Engine answers each request.
enum Say {
    Reply(Value),
    Status(u16, Value),
    /// Closes the connection once it has read the request.
    Nothing,
}

/// A socket that is no Engine: it keeps each request's body and answers as told.
struct StandIn {
    _dir: TempDir,
    home: PathBuf,
    asked: Arc<Mutex<Vec<Value>>>,
}

impl StandIn {
    fn new(say: Say) -> Self {
        let (dir, home) = short_home();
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
                kept.lock().unwrap().push(serde_json::from_slice(&body).unwrap());
                let (status, body) = match &say {
                    Say::Reply(value) => (200, value.to_string()),
                    Say::Status(status, value) => (*status, value.to_string()),
                    Say::Nothing => continue,
                };
                write!(stream, "HTTP/1.1 {status} X\r\ncontent-length: {}\r\n\r\n{body}", body.len()).unwrap();
            }
        });
        Self { _dir: dir, home, asked }
    }

    fn client(&self) -> CrewStructureClient {
        CrewStructureClient::new(EngineClient::at(&self.home).with_owner_token(TOKEN), SHIP).unwrap()
    }

    fn asked(&self) -> Vec<Value> {
        self.asked.lock().unwrap().clone()
    }
}

fn reply(op: &str) -> Value {
    json!({
        "ok": true,
        "result": { "ship": SHIP, "revision": 4, "roles": [
            { "id": "cr_b", "name": "b", "title": "B", "reports_to": "cr_a", "responsibilities": "Work" },
            { "id": "cr_a", "name": "c", "title": "A" },
        ]},
        "receipt": {
            "id": "rc_1", "op": op, "v": 1, "at": "2026-12-21T00:00:00Z", "outcome": "ok", "owner_channel": "file",
            "caller": { "kind": "person", "id": "owner", "via": "socket", "authenticated": true },
        },
    })
}

fn refusal(op: &str, error: Value) -> Value {
    let mut reply = reply(op);
    reply["ok"] = json!(false);
    reply["receipt"]["outcome"] = error["code"].clone();
    reply["error"] = error;
    reply.as_object_mut().unwrap().remove("result");
    reply
}

fn asking() -> StructureChange {
    change(json!({ "expected_revision": 3, "roles": [
        { "id": "cr_b", "reports_to": "cr_a", "responsibilities": "Work" }, { "id": "cr_a" },
    ]}))
}

/// `reply` with the value at each JSON pointer replaced.
fn with(mut reply: Value, pointer: &str, value: Value) -> Value {
    let (parent, field) = pointer.rsplit_once('/').unwrap();
    let parent = reply.pointer_mut(parent).unwrap();
    match field.parse::<usize>() {
        Ok(at) if parent.is_array() => parent[at] = value,
        _ => parent[field] = value,
    }
    reply
}

/// Every way a reply's receipt can fail to be this operation's, made by the proved owner.
fn forgeries(reply: &Value, other: &str) -> Vec<Value> {
    [
        ("/receipt/op", json!(other)),
        ("/receipt/v", json!(2)),
        ("/receipt/v", json!(null)),
        ("/receipt/id", json!("")),
        ("/receipt/outcome", json!("not_found")),
        ("/receipt/owner_channel", json!("signed")),
        ("/receipt/owner_channel", json!(null)),
        ("/receipt/caller/kind", json!("agent")),
        ("/receipt/caller/id", json!("someone")),
        ("/receipt/caller/via", json!("network")),
        ("/receipt/caller/authenticated", json!(false)),
        ("/receipt/caller/binding", json!("bd_1")),
        ("/ok", json!(!reply["ok"].as_bool().unwrap())),
    ]
    .into_iter()
    .map(|(pointer, value)| with(reply.clone(), pointer, value))
    .collect()
}

#[tokio::test]
async fn a_save_sends_one_call_with_a_key_of_its_own_making() {
    let engine = StandIn::new(Say::Reply(reply("crew.set_structure")));
    assert_eq!(json_of(&engine.client().save(asking()).await.unwrap())["state"], "saved");
    let asked = engine.asked();
    assert_eq!(asked.len(), 1);
    // Pinned: with another key, repeating a change that was saved would answer conflict instead of saved.
    assert_eq!(
        asked[0],
        json!({
            "op": "crew.set_structure", "v": 1,
            "idempotency_key": "crew-structure-v1-67de2db22a3d14f4973f8f5e7088507e90349b760bc0bd17aa88f898af6b0b81",
            "input": { "scope": { "ship": SHIP }, "expected_revision": 3, "roles": [
                { "id": "cr_a" }, { "id": "cr_b", "reports_to": "cr_a", "responsibilities": "Work" },
            ]},
        })
    );
}

#[tokio::test]
async fn a_save_it_cannot_confirm_is_unknown_and_sent_once() {
    let op = "crew.set_structure";
    let good = reply(op);
    let mut says = vec![
        Say::Nothing,
        Say::Reply(json!("not a reply")),
        Say::Status(502, json!({ "ok": false })),
        Say::Status(500, json!({ "ok": false, "error": { "code": "bad_input", "message": "" } })),
        Say::Status(400, json!({ "ok": false, "error": { "code": "internal", "message": "" } })),
        Say::Reply(refusal(op, json!({ "code": "internal", "message": "", "reason": "stale_revision" }))),
    ];
    says.extend(forgeries(&good, "crew.structure").into_iter().map(Say::Reply));
    let stale = refusal(op, json!({ "code": "refused", "message": "", "reason": "stale_revision" }));
    says.extend(forgeries(&stale, "crew.structure").into_iter().map(Say::Reply));
    says.extend(
        [
            ("/result", json!({ "ship": SHIP })),
            ("/result/ship", json!("other")),
            ("/result/revision", json!(3)),
            ("/result/revision", json!(5)),
            ("/result/roles", json!([])),
            ("/result/roles/0/reports_to", json!(null)),
            ("/result/roles/0/responsibilities", json!("Rest")),
            ("/result/roles/1/id", json!("cr_c")),
            ("/error", json!({ "code": "refused", "message": "" })),
        ]
        .map(|(pointer, value)| Say::Reply(with(good.clone(), pointer, value))),
    );
    for say in says {
        let what = match &say {
            Say::Reply(value) | Say::Status(_, value) => value.to_string(),
            Say::Nothing => "nothing".to_owned(),
        };
        let engine = StandIn::new(say);
        let save = engine.client().save(asking()).await;
        assert_eq!(save.as_ref().map(json_of), Ok(json!({ "state": "unknown" })), "{what}");
        assert_eq!(engine.asked().len(), 1, "{what}");
    }
}

#[tokio::test]
async fn a_read_it_cannot_confirm_is_unavailable_and_sent_once() {
    let good = reply("crew.structure");
    let mut says = vec![Say::Nothing, Say::Reply(with(good.clone(), "/result/ship", json!("other")))];
    says.extend(forgeries(&good, "crew.set_structure").into_iter().map(Say::Reply));
    for say in says {
        let engine = StandIn::new(say);
        assert_eq!(engine.client().read().await.unwrap_err(), StructureError::Unavailable);
        let input = json!({ "scope": { "ship": SHIP } });
        let asked = json!({ "op": "crew.structure", "v": 1, "idempotency_key": null, "input": input });
        assert_eq!(engine.asked(), [asked]);
    }
}

#[tokio::test]
async fn a_refusal_and_an_absent_engine_are_errors_that_repeat_nothing_they_were_told() {
    let op = "crew.set_structure";
    let told = "the secret text";
    let refused = refusal(op, json!({ "code": "refused", "message": told, "reason": "no_roles" }));
    let engine = StandIn::new(Say::Reply(refused));
    let error = engine.client().save(asking()).await.unwrap_err();
    assert_eq!(error, StructureError::Refused(ErrorCode::Refused));
    assert!(!format!("{error} {error:?}").contains(told));
    assert_eq!(engine.asked().len(), 1);

    let rejected = json!({ "ok": false, "error": { "code": "forbidden", "message": told } });
    let engine = StandIn::new(Say::Status(403, rejected));
    assert_eq!(engine.client().save(asking()).await.unwrap_err(), StructureError::Refused(ErrorCode::Forbidden));

    let (_dir, home) = short_home();
    let client = CrewStructureClient::new(EngineClient::at(&home).with_owner_token(TOKEN), SHIP).unwrap();
    assert_eq!(client.save(asking()).await.unwrap_err(), StructureError::Unavailable);
    assert_eq!(client.read().await.unwrap_err(), StructureError::Unavailable);
    assert!(!home.exists(), "nothing was started");
}

/// The Engine has the change and its answer never comes.
#[tokio::test(start_paused = true)]
async fn a_save_with_no_answer_in_time_is_unknown() {
    let (_dir, home) = short_home();
    std::fs::create_dir(&home).unwrap();
    let silent = UnixListener::bind(home.join("fleet.sock")).unwrap();
    let client = CrewStructureClient::new(EngineClient::at(&home).with_owner_token(TOKEN), SHIP).unwrap();
    let began = tokio::time::Instant::now();
    assert_eq!(json_of(&client.save(asking()).await.unwrap()), json!({ "state": "unknown" }));
    assert!(began.elapsed() < std::time::Duration::from_secs(11), "{:?}", began.elapsed());
    let mut sent = String::new();
    silent.accept().unwrap().0.read_to_string(&mut sent).unwrap();
    assert!(sent.contains("crew.set_structure"), "{sent}");
    assert_eq!(client.read().await.unwrap_err(), StructureError::Unavailable);
}
