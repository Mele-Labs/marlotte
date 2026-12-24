//! Disposable enrollments of a synthetic Ship. The ignored test needs the crew daemon built
//! first from the same source, then --include-ignored.
use super::*;
use crate::Approvals;
use marlotte_engine_api::{Call, ErrorCode};
use marlotte_engine_client::EngineClient;
use serde_json::{json, Value};
use std::{
    fs,
    io::{Read, Write},
    os::unix::{
        fs::PermissionsExt,
        net::{UnixListener, UnixStream},
    },
    path::{Path, PathBuf},
    process::{Child, Command, Stdio},
    sync::{Arc, Mutex},
};

pub const SHIP: &str = "fixture";
/// No Engine issued it.
pub const TOKEN: &str = "synthetic-token-for-a-stand-in-socket";

pub struct Base(pub tempfile::TempDir);
impl Base {
    pub fn new() -> Self {
        let base = Self(
            tempfile::Builder::new()
                .prefix("d21-crew-")
                .permissions(fs::Permissions::from_mode(0o700))
                .tempdir_in("/private/tmp")
                .unwrap(),
        );
        base.dir("fixture");
        base.dir("project");
        base
    }
    pub fn dir(&self, name: &str) -> PathBuf {
        let path = self.0.path().join(name);
        fs::create_dir(&path).unwrap();
        fs::set_permissions(&path, fs::Permissions::from_mode(0o700)).unwrap();
        path
    }
    pub fn home(&self) -> PathBuf {
        self.0.path().join("fixture")
    }
    pub fn client(&self) -> EngineClient {
        EngineClient::at(self.home())
    }
    /// Enrolled once, as setup does it, then opened as the app does.
    pub fn host(&self, client: EngineClient) -> DesktopHost {
        let at = |name: &str| self.0.path().join(name);
        // Setup comes before an Engine's first start, so what a test already listens on is not there yet.
        let (socket, away) = (at("fixture/fleet.sock"), at("away"));
        let listening = fs::rename(&socket, &away).is_ok();
        let app = Approvals::install_desktop(client, SHIP.into(), &at("project")).unwrap();
        if listening {
            fs::rename(&away, &socket).unwrap();
        }
        DesktopHost::open_enrolled(
            app,
            &at("fixture.crew-hosts/fixture"),
            &at("project"),
            &at("fixture.crew-worktrees/fixture"),
        )
        .unwrap()
    }
}

/// Enrollment stops holding: the checkout it pinned is another directory.
pub fn replace_project(base: &Path) {
    fs::rename(base.join("project"), base.join("moved")).unwrap();
    fs::create_dir(base.join("project")).unwrap();
}

/// Reads one request, headers and body.
pub fn request(stream: &mut UnixStream) -> Vec<u8> {
    let mut bytes = Vec::new();
    loop {
        let mut more = [0; 4096];
        let n = stream.read(&mut more).unwrap();
        bytes.extend_from_slice(&more[..n]);
        let text = String::from_utf8_lossy(&bytes).to_lowercase();
        let Some((head, body)) = text.split_once("\r\n\r\n") else {
            assert!(n > 0, "the request ended early");
            continue;
        };
        let length = head
            .lines()
            .find_map(|line| line.strip_prefix("content-length:"))
            .map_or(0, |n| n.trim().parse().unwrap());
        if body.len() >= length {
            return bytes;
        }
    }
}

pub type Asked = Arc<Mutex<Vec<Value>>>;

/// A socket that is no Engine. It keeps each request's body, then answers what `say` returns.
pub fn stand_in(home: &Path, say: impl Fn() -> Value + Send + 'static) -> Asked {
    let listener = UnixListener::bind(home.join("fleet.sock")).unwrap();
    let asked = Asked::default();
    let kept = asked.clone();
    std::thread::spawn(move || {
        for stream in listener.incoming() {
            let mut stream = stream.unwrap();
            let bytes = request(&mut stream);
            let body = bytes.windows(4).position(|w| w == b"\r\n\r\n").unwrap() + 4;
            kept.lock()
                .unwrap()
                .push(serde_json::from_slice(&bytes[body..]).unwrap());
            let body = say().to_string();
            let _ = write!(
                stream,
                "HTTP/1.1 200 OK\r\ncontent-length: {}\r\n\r\n{body}",
                body.len()
            );
        }
    });
    asked
}

fn reply(op: &str) -> Value {
    json!({
        "ok": true,
        "result": { "ship": SHIP, "revision": 1, "roles": [
            { "id": "cr_a", "name": "a", "title": "A", "responsibilities": "Work" },
        ]},
        "receipt": {
            "id": "rc_1", "op": op, "v": 1, "at": "2026-12-21T00:00:00Z", "outcome": "ok",
            "owner_channel": "file",
            "caller": { "kind": "person", "id": "owner", "via": "socket", "authenticated": true },
        },
    })
}

fn change(value: Value) -> StructureChange {
    serde_json::from_value(value).unwrap()
}
fn asking() -> StructureChange {
    change(
        json!({ "expected_revision": 0, "roles": [{ "id": "cr_a", "responsibilities": "Work" }] }),
    )
}

#[tokio::test]
async fn it_asks_for_the_enrolled_ship_with_the_enrolled_client() {
    let base = Base::new();
    let asked = stand_in(&base.home(), || reply("crew.set_structure"));
    let host = base.host(base.client().with_owner_token(TOKEN));
    let saved = host.save_structure(asking()).await.unwrap();
    assert!(
        matches!(saved, StructureSave::Saved { .. }),
        "{saved:?} is not saved"
    );
    let calls = asked.lock().unwrap().clone();
    assert_eq!(calls.len(), 1);
    assert_eq!(calls[0]["input"]["scope"]["ship"], SHIP);

    let foreign = change(
        json!({ "scope": { "ship": "other" }, "expected_revision": 0, "roles": [{ "id": "cr_a" }] }),
    );
    let refused = host.save_structure(foreign).await.unwrap_err();
    assert!(matches!(refused, StructureError::ForeignScope));
    assert_eq!(asked.lock().unwrap().len(), 1, "nothing else was sent");
}

#[tokio::test]
async fn an_enrolled_client_that_is_not_the_owner_sends_nothing() {
    let base = Base::new();
    let asked = stand_in(&base.home(), || reply("crew.structure"));
    let host = base.host(base.client());
    let read = host.read_structure().await.unwrap_err();
    let save = host.save_structure(asking()).await.unwrap_err();
    assert!(matches!(read, StructureError::NotOwner));
    assert!(matches!(save, StructureError::NotOwner));
    assert!(asked.lock().unwrap().is_empty());
}

#[tokio::test]
async fn an_enrollment_that_no_longer_holds_sends_nothing() {
    let base = Base::new();
    let asked = stand_in(&base.home(), || reply("crew.structure"));
    let host = base.host(base.client().with_owner_token(TOKEN));
    replace_project(base.0.path());
    for error in [
        host.read_structure().await.unwrap_err(),
        host.save_structure(asking()).await.unwrap_err(),
    ] {
        assert!(matches!(error, StructureError::Unavailable));
        let words = format!("{error} {error:?}");
        assert!(!words.contains(TOKEN) && !words.contains("d21-crew"));
    }
    assert!(asked.lock().unwrap().is_empty());
}

#[tokio::test]
async fn enrollment_lost_while_waiting_withholds_a_read_but_not_a_saved_change() {
    for op in ["crew.structure", "crew.set_structure"] {
        let base = Base::new();
        let root = base.0.path().to_owned();
        let asked = stand_in(&base.home(), move || {
            replace_project(&root);
            reply(op)
        });
        let host = base.host(base.client().with_owner_token(TOKEN));
        if op == "crew.structure" {
            let read = host.read_structure().await.unwrap_err();
            assert!(matches!(read, StructureError::Unavailable));
        } else {
            let saved = host.save_structure(asking()).await.unwrap();
            assert!(matches!(saved, StructureSave::Saved { .. }));
        }
        assert!(host.verify().is_err());
        assert_eq!(asked.lock().unwrap().len(), 1);
    }
}

pub struct Daemon(Child);
impl Drop for Daemon {
    fn drop(&mut self) {
        let _ = self.0.kill();
        let _ = self.0.wait();
    }
}

/// The crew daemon on a home of its own, and the owner token it made there.
pub async fn daemon(base: &Base, home: &Path) -> (Daemon, String) {
    let exe = std::env::current_exe().unwrap();
    // Cargo versions keep test programs at different depths, so take the nearest folder that holds it.
    let path = exe
        .ancestors()
        .map(|folder| folder.join("marlotte-fleetd"))
        .find(|path| path.is_file())
        .expect("build marlotte-engined first");
    let server = Daemon(
        Command::new(path)
            .env_clear()
            .env("HOME", base.0.path())
            .env("MARLOTTE_FLEET_HOME", home)
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .spawn()
            .unwrap(),
    );
    let client = EngineClient::at(home);
    for _ in 0..250 {
        if client.is_running().await {
            break;
        }
        tokio::time::sleep(std::time::Duration::from_millis(20)).await;
    }
    assert!(client.is_running().await);
    let token = fs::read_to_string(home.join("private/owner.token")).unwrap();
    (server, token.trim().to_owned())
}

pub async fn role(owner: &EngineClient, ship: &str, name: &str) -> String {
    let input = json!({ "scope": { "ship": ship }, "role": name, "title": name });
    let call = Call::new("crew.register", input).with_idempotency_key(format!("{ship}-{name}"));
    let reply = owner.call(call).await.unwrap();
    reply.result.unwrap()["role"].as_str().unwrap().to_owned()
}

#[tokio::test]
#[ignore = "requires the sibling crew daemon built from the same source"]
async fn a_disposable_engine_keeps_the_enrolled_ships_chart() {
    let base = Base::new();
    let (_server, token) = daemon(&base, &base.home()).await;
    let owner = base.client().with_owner_token(&token);
    let mate = role(&owner, SHIP, "first-mate").await;
    let engineer = role(&owner, SHIP, "engineer").await;
    let foreign = role(&owner, "other", "engineer").await;
    let host = base.host(owner);

    let before = host.read_structure().await.unwrap();
    assert_eq!((before.ship.as_str(), before.revision), (SHIP, 0));
    let next = json!({ "expected_revision": 0, "roles": [
        { "id": mate, "responsibilities": "Coordinate." }, { "id": engineer, "reports_to": mate },
    ]});
    let StructureSave::Saved { chart } = host.save_structure(change(next.clone())).await.unwrap()
    else {
        panic!("not saved");
    };
    assert_eq!(chart.revision, 1);
    let read = host.read_structure().await.unwrap();
    assert_eq!(json!(read), json!(chart));

    // Asked again, the same change is the one already saved. Another at that revision is not.
    let again = host.save_structure(change(next)).await.unwrap();
    assert!(matches!(again, StructureSave::Saved { chart } if chart.revision == 1));
    let stale = json!({ "expected_revision": 0, "roles": [{ "id": mate }, { "id": engineer }] });
    let stale = host.save_structure(change(stale)).await.unwrap();
    assert!(matches!(stale, StructureSave::Conflict));
    let outsider = json!({ "expected_revision": 1, "roles": [
        { "id": mate }, { "id": engineer }, { "id": foreign },
    ]});
    let refused = host.save_structure(change(outsider)).await.unwrap_err();
    assert!(matches!(refused, StructureError::Refused(code) if code != ErrorCode::Internal));
    assert_eq!(host.read_structure().await.unwrap().revision, 1);
}

#[tokio::test]
#[ignore = "requires the sibling crew daemon built from the same source"]
async fn a_lost_reply_is_unknown_and_the_change_is_saved_once() {
    let base = Base::new();
    let engine = base.dir("engine");
    let (_server, token) = daemon(&base, &engine).await;
    let owner = EngineClient::at(&engine).with_owner_token(&token);
    let mate = role(&owner, SHIP, "first-mate").await;
    // The enrolled socket forwards to the Engine. The first reply is dropped once it exists.
    let listener = UnixListener::bind(base.home().join("fleet.sock")).unwrap();
    let sent = Arc::new(Mutex::new(0));
    let count = sent.clone();
    std::thread::spawn(move || {
        for stream in listener.incoming() {
            let mut stream = stream.unwrap();
            let bytes = request(&mut stream);
            let mut to_engine = UnixStream::connect(engine.join("fleet.sock")).unwrap();
            to_engine.write_all(&bytes).unwrap();
            let mut answer = vec![0; 65536];
            let n = to_engine.read(&mut answer).unwrap();
            let mut sent = count.lock().unwrap();
            *sent += 1;
            if *sent > 1 {
                stream.write_all(&answer[..n]).unwrap();
            }
        }
    });
    let host = base.host(base.client().with_owner_token(&token));
    let next = json!({ "expected_revision": 0, "roles": [{ "id": mate, "responsibilities": "Coordinate." }] });
    let lost = host.save_structure(change(next.clone())).await.unwrap();
    assert!(matches!(lost, StructureSave::Unknown));
    assert_eq!(*sent.lock().unwrap(), 1, "it is not sent again by itself");
    let again = host.save_structure(change(next)).await.unwrap();
    assert!(matches!(again, StructureSave::Saved { chart } if chart.revision == 1));
}
