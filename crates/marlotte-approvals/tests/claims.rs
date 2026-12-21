//! Build the matching crew daemon first, then run with --include-ignored.
//! Only the fresh private test home is used. No real app, account or crew.
#![allow(unexpected_cfgs)]
#![cfg(crew_messaging)]
use marlotte_approvals::{Approvals, Choice, Outcome};
use marlotte_engine_api::{
    Call, ClaimRole, CrewClaim, CrewRegister, RegisterRole, RequestState, Scope,
};
use marlotte_engine_client::EngineClient;
use std::process::{Child, Command, Stdio};
use std::time::Duration;
use tokio::io::{copy, copy_bidirectional, AsyncReadExt};
use tokio::net::{UnixListener, UnixStream};

struct Daemon(Child);
impl Drop for Daemon {
    fn drop(&mut self) {
        let _ = self.0.kill();
        let _ = self.0.wait();
    }
}

fn scope() -> Scope {
    Scope {
        ship: "fixture".into(),
    }
}

async fn outside(client: &EngineClient, seed: char) -> String {
    let input = ClaimRole {
        scope: scope(),
        role: "first-mate".into(),
        provider: "fixture".into(),
        harness: "synthetic".into(),
        label: "local test".into(),
        token_sha256: seed.to_string().repeat(64),
    };
    let call = Call::of::<CrewClaim>(&input).with_idempotency_key(format!("claim-{seed}"));
    client
        .call(call)
        .await
        .unwrap()
        .into_result::<CrewClaim>()
        .unwrap()
        .code
}

#[tokio::test]
#[ignore = "requires the sibling crew daemon built from the same source"]
async fn recover_by_reading_the_decision_and_never_resend() {
    let dir = tempfile::Builder::new()
        .prefix("ma-")
        .tempdir_in("/tmp")
        .unwrap();
    let home = dir.path().join("fixture");
    let exe = std::env::current_exe().unwrap();
    let path = exe
        .parent()
        .unwrap()
        .parent()
        .unwrap()
        .join("marlotte-fleetd");
    let server = Daemon(
        Command::new(path)
            .env_clear()
            .env("HOME", dir.path())
            .env("MARLOTTE_FLEET_HOME", &home)
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .spawn()
            .unwrap(),
    );
    let observer = EngineClient::at(&home);
    for _ in 0..250 {
        if observer.is_running().await {
            break;
        }
        tokio::time::sleep(Duration::from_millis(20)).await;
    }
    assert!(observer.is_running().await);
    let owner = observer
        .clone()
        .with_owner_token(std::fs::read_to_string(home.join("private/owner.token")).unwrap());
    let reg = RegisterRole {
        scope: scope(),
        role: "first-mate".into(),
        title: "First mate".into(),
    };
    owner
        .call(Call::of::<CrewRegister>(&reg).with_idempotency_key("register"))
        .await
        .unwrap()
        .into_result::<CrewRegister>()
        .unwrap();
    let state = tempfile::Builder::new().tempdir_in(dir.path()).unwrap();
    let root = state.path().canonicalize().unwrap();
    std::fs::set_permissions(&root, std::os::unix::fs::PermissionsExt::from_mode(0o700)).unwrap();
    Approvals::enroll(&root, "fixture").unwrap();
    let open = || Approvals::open(owner.clone(), "fixture".into(), &root).unwrap();
    let app = open();
    let code = outside(&observer, 'a').await;
    assert!(Approvals::open(observer.clone(), "fixture".into(), &root)
        .unwrap()
        .outside()
        .await
        .is_err());
    let card = app.outside().await.unwrap().pop().unwrap();
    assert_eq!(card.role().1, "First mate");
    let preview = card.preview().unwrap();
    assert_eq!(preview.name, "first-mate");
    assert!(card.can_bind());
    assert!(preview
        .rules
        .iter()
        .any(|r| r.new && r.capability == "narrative.write"));
    assert_eq!(card.labels(), ("fixture", "synthetic", "local test"));
    let old = card.request().to_string();
    assert_eq!(
        app.answer(card, Choice::Compare("wrong".into())).await,
        Outcome::CodeMismatch
    );
    assert_eq!(app.reconcile(&old).await, Outcome::Unknown);
    let stale = app.outside().await.unwrap().pop().unwrap();
    let fresh = outside(&observer, 'b').await;
    assert_eq!(
        app.answer(stale, Choice::Compare(code)).await,
        Outcome::Changed
    );
    assert!(matches!(
        app.reconcile(&old).await,
        Outcome::Closed {
            state: RequestState::Superseded,
            ..
        }
    ));
    // Relay two reads (list and preflight), then cut the socket as the
    // disposable daemon starts to answer the mutation. No request bytes are logged.
    let relay_home = dir.path().join("relay");
    std::fs::create_dir(&relay_home).unwrap();
    let listener = UnixListener::bind(relay_home.join("fleet.sock")).unwrap();
    let socket = observer.socket_path();
    let relay = tokio::spawn(async move {
        for _ in 0..2 {
            let (mut from_app, _) = listener.accept().await.unwrap();
            let mut to_engine = UnixStream::connect(&socket).await.unwrap();
            copy_bidirectional(&mut from_app, &mut to_engine)
                .await
                .unwrap();
        }
        let (mut from_app, _) = listener.accept().await.unwrap();
        let mut to_engine = UnixStream::connect(&socket).await.unwrap();
        let (mut read, mut write) = to_engine.split();
        let mut first = [0u8; 1];
        tokio::select! {
            _ = copy(&mut from_app, &mut write) => panic!("connection ended before the reply"),
            result = read.read_exact(&mut first) => { result.unwrap(); }
        }
        drop(from_app);
        // No automatic second write, even if the reply vanished.
        assert!(
            tokio::time::timeout(Duration::from_millis(150), listener.accept())
                .await
                .is_err()
        );
    });
    let bridged = Approvals::open(
        EngineClient::at(&relay_home)
            .with_owner_token(std::fs::read_to_string(home.join("private/owner.token")).unwrap()),
        "fixture".into(),
        &root,
    )
    .unwrap();
    let card = bridged.outside().await.unwrap().pop().unwrap();
    let id = card.request().to_string();
    assert_eq!(
        bridged.answer(card, Choice::Compare(fresh)).await,
        Outcome::Unknown
    );
    tokio::time::timeout(Duration::from_secs(3), relay)
        .await
        .unwrap()
        .unwrap();
    drop(bridged);
    let reopened = open();
    assert_eq!(reopened.outstanding().unwrap(), [id.clone()]);
    let result = reopened.reconcile(&id).await;
    assert!(
        matches!(
            &result,
            Outcome::Closed {
                state: RequestState::Allowed,
                receipt: Some(_),
                ..
            }
        ),
        "{result:?}"
    );
    assert_eq!(reopened.reconcile(&id).await, result);
    assert_eq!(
        reopened.acknowledge(&id, &Outcome::Unknown).await,
        Err(Outcome::Unknown)
    );
    // Suspend the read after the app opens the marker. Replacing that file
    // must not let the old acknowledgment erase the replacement.
    let relay = UnixListener::bind(relay_home.join("held.sock")).unwrap();
    std::fs::rename(relay_home.join("held.sock"), relay_home.join("fleet.sock")).unwrap();
    let held = Approvals::open(
        EngineClient::at(&relay_home)
            .with_owner_token(std::fs::read_to_string(home.join("private/owner.token")).unwrap()),
        "fixture".into(),
        &root,
    )
    .unwrap();
    let marker = root.join("claim-attempts-v1-fixture").join(&id);
    let replace = async {
        let (mut from_app, _) = relay.accept().await.unwrap();
        std::fs::rename(&marker, root.join("previous")).unwrap();
        use std::os::unix::fs::OpenOptionsExt;
        std::fs::OpenOptions::new()
            .write(true)
            .create_new(true)
            .mode(0o600)
            .open(&marker)
            .unwrap();
        let mut to_engine = UnixStream::connect(observer.socket_path()).await.unwrap();
        copy_bidirectional(&mut from_app, &mut to_engine)
            .await
            .unwrap();
    };
    let check = async { tokio::join!(held.acknowledge(&id, &result), replace) };
    let (attempt, _) = tokio::time::timeout(Duration::from_secs(5), check)
        .await
        .unwrap();
    assert_eq!(attempt, Err(Outcome::Storage));
    assert!(marker.exists());
    reopened.acknowledge(&id, &result).await.unwrap();
    assert!(open().outstanding().unwrap().is_empty());
    assert!(reopened.outside().await.unwrap().is_empty());
    outside(&observer, 'c').await;
    let next = reopened.outside().await.unwrap().pop().unwrap();
    assert!(next.holder().is_some());
    assert!(next
        .preview()
        .unwrap()
        .rules
        .iter()
        .all(|r| !r.new && r.id.is_some()));
    let declined = next.request().to_string();
    let other = open();
    let duplicate = other.outside().await.unwrap().pop().unwrap();
    let (left, right) = tokio::join!(
        reopened.answer(next, Choice::Decline),
        other.answer(duplicate, Choice::Decline)
    );
    let outcome = match (left, right) {
        (Outcome::Unknown, closed) | (closed, Outcome::Unknown) => closed,
        pair => panic!("expected exactly one reservation, got {pair:?}"),
    };
    assert!(matches!(
        outcome,
        Outcome::Closed {
            state: RequestState::Declined,
            ..
        }
    ));
    assert_eq!(reopened.reconcile(&declined).await, outcome);
    assert_eq!(
        other.acknowledge(&declined, &result).await,
        Err(Outcome::Unknown)
    );
    assert_eq!(other.outstanding().unwrap(), [declined.clone()]);
    other.acknowledge(&declined, &outcome).await.unwrap();
    let entered = outside(&observer, 'd')
        .await
        .to_ascii_lowercase()
        .replace('-', "");
    let replacement = app.outside().await.unwrap().pop().unwrap();
    let replacing = replacement.request().to_owned();
    let decision = app.answer(replacement, Choice::Compare(entered)).await;
    assert!(matches!(
        decision,
        Outcome::Closed {
            state: RequestState::Allowed,
            receipt: Some(_),
            ..
        }
    ));
    assert_eq!(open().reconcile(&replacing).await, decision);
    outside(&observer, 'e').await;
    let card = app.outside().await.unwrap().pop().unwrap();
    drop(server);
    assert_eq!(app.answer(card, Choice::Decline).await, Outcome::Offline);
    assert_eq!(app.reconcile(&id).await, Outcome::Unknown);
}
