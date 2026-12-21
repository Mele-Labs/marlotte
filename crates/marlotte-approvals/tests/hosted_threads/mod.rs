use super::*;
use marlotte_approvals::{
    enrollment::{Button as Add, Review, Role},
    hosted::{
        decision::Button,
        session::{Session, Start},
    },
};
use marlotte_engine_api::{CrewRoles, ListRoles, MessageKind, RoleHolder};
use marlotte_engine_client::bound_thread::{SubscriptionError, ThreadWake};
use serde_json::json;
use std::{os::unix::process::CommandExt, sync::Arc};

async fn start(app: &Arc<Approvals>, role: Role) -> (Session, Child, Outcome) {
    let Review::Missing(card) = app.review_role(role).await.unwrap() else {
        panic!()
    };
    card.finish(Add::Register).await.unwrap().unwrap();
    let session = Session::prepare(
        app.clone(),
        role.name().into(),
        Start::Fresh {
            provider: "fixture".into(),
            harness: "synthetic".into(),
            label: "same label".into(),
        },
    )
    .await
    .unwrap();
    let child = Command::new("/bin/cat")
        .env_clear()
        .process_group(0)
        .stdin(Stdio::piped())
        .stdout(Stdio::null())
        .spawn()
        .unwrap();
    session.record_process(Some(child.id())).await.unwrap();
    session.activate().unwrap();
    let approved = session
        .present()
        .await
        .unwrap()
        .finish(Button::Bind)
        .await
        .unwrap()
        .unwrap();
    assert!(matches!(
        approved,
        Outcome::Closed {
            state: RequestState::Allowed,
            ..
        }
    ));
    app.acknowledge(session.request(), &approved).await.unwrap();
    (session, child, approved)
}

async fn holder(observer: &EngineClient, name: &str) -> RoleHolder {
    observer
        .call(Call::of::<CrewRoles>(&ListRoles {
            scope: Some(scope()),
            presets: None,
        }))
        .await
        .unwrap()
        .into_result::<CrewRoles>()
        .unwrap()
        .roles
        .into_iter()
        .find(|r| r.name == name)
        .unwrap()
        .holder
        .unwrap()
}

#[tokio::test]
#[ignore = "requires sibling crew daemon, disposable home and inert children"]
async fn exchange_and_stop() {
    exercise(false).await
}

#[tokio::test]
#[ignore = "slow, withholds the daemon reply past the real client deadline"]
async fn timeout_after_commit() {
    exercise(true).await
}

async fn exercise(with_timeout: bool) {
    let dir = tempfile::Builder::new()
        .prefix("ma-")
        .tempdir_in("/tmp")
        .unwrap();
    let home = dir.path().join("fixture");
    let (_daemon, observer) = start_fixture(&dir, &home).await;
    let state = tempfile::Builder::new().tempdir_in(dir.path()).unwrap();
    let root = state.path().canonicalize().unwrap();
    std::fs::set_permissions(&root, std::os::unix::fs::PermissionsExt::from_mode(0o700)).unwrap();
    Approvals::enroll(&root, "fixture").unwrap();
    let app = Arc::new(
        Approvals::open(
            EngineClient::at(home.canonicalize().unwrap()).with_owner_token(
                std::fs::read_to_string(home.join("private/owner.token")).unwrap(),
            ),
            "fixture".into(),
            &root,
        )
        .unwrap(),
    );
    let voyage = "crew-test";
    let record = json!({"voyage":voyage,"kind":"voyage","level":"recorded",
            "body":{"title":"Hosted","goal":"Exchange","status":"open"}});
    let recorded = observer
        .clone()
        .with_caller("agent:fixture")
        .call(Call::new("voyage.record", record).with_idempotency_key("fixture-voyage"))
        .await
        .unwrap();
    assert!(recorded.ok);
    let (mate, mut a, ma) = start(&app, Role::FirstMate).await;
    let (eng, mut b, ea) = start(&app, Role::Engineer).await;
    let m = holder(&observer, "first-mate").await;
    let e = holder(&observer, "engineer").await;
    assert!(mate
        .open_thread(voyage, "engineer", &e, "No".into(), "wrong-role")
        .await
        .is_err());
    let open = || mate.open_thread(voyage, "engineer", &m, "Review".into(), "review-thread");
    let opened = open().await.unwrap();
    assert!(opened.ok);
    assert_eq!(opened.receipt.caller.binding.as_ref(), Some(&m.binding));
    let result = opened.result.unwrap();
    assert_eq!(open().await.unwrap().result.as_ref(), Some(&result));
    let id = result["thread"].as_str().unwrap();
    let from = mate.conversation(voyage, "engineer", id, &m).await.unwrap();
    assert!(eng
        .conversation("other", "first-mate", id, &e)
        .await
        .is_err());
    let to = eng
        .conversation(voyage, "first-mate", id, &e)
        .await
        .unwrap();
    let copy = eng
        .conversation(voyage, "first-mate", id, &e)
        .await
        .unwrap();
    let stream = to.begin_events().unwrap().open().await.unwrap();
    assert!(matches!(copy.begin_events(), Err(SubscriptionError::Busy)));
    let sent = from
        .post(
            "Review this".into(),
            MessageKind::Request,
            None,
            "request-1",
        )
        .await
        .unwrap();
    assert!(sent.ok);
    let message = sent.result.unwrap()["message"].as_str().unwrap().to_owned();
    assert_eq!(
        tokio::time::timeout(Duration::from_secs(3), stream.next_hint())
            .await
            .unwrap()
            .unwrap()
            .0,
        ThreadWake::Posted(1)
    );
    let page = to.read_page(0, 10).await.unwrap();
    assert_eq!(page.receipt.caller.binding.as_ref(), Some(&e.binding));
    assert_eq!(page.result.unwrap()["messages"][0]["message"], message);
    let reply = to
        .post(
            "Reviewed".into(),
            MessageKind::Message,
            Some(message.clone()),
            "reply-1",
        )
        .await
        .unwrap();
    assert!(reply.ok);
    let recovered = to.lookup("reply-1").await.unwrap().result.unwrap();
    assert_eq!(
        recovered["messages"][0]["message"],
        reply.result.unwrap()["message"]
    );
    assert_eq!(recovered["messages"][0]["reply_to"], message);
    // Hold a real post between client and daemon, then lose its caller.
    // Only this disposable socket is moved. Restore it before testing exit.
    let socket = observer.socket_path();
    let saved = home.join("held.sock");
    std::fs::rename(&socket, &saved).unwrap();
    let relay = UnixListener::bind(&socket).unwrap();
    let task = tokio::spawn(async move {
        copy.post("Held".into(), MessageKind::Message, None, "held-key")
            .await
    });
    let (mut incoming, _) = tokio::time::timeout(Duration::from_secs(3), relay.accept())
        .await
        .unwrap()
        .unwrap();
    drop(relay);
    std::fs::rename(&saved, &socket).unwrap();
    task.abort();
    assert!(task.await.unwrap_err().is_cancelled());
    let claim = eng.claim().to_owned();
    let request = eng.request().to_owned();
    let resume = || Start::Resume {
        claim: claim.clone(),
        request: request.clone(),
        holder: e.clone(),
    };
    eng.invalidate();
    assert!(matches!(
        stream.next_hint().await,
        Err(SubscriptionError::Closed)
    ));
    assert!(to.begin_events().is_err());
    assert!(to.read_page(0, 10).await.is_err());
    assert!(to
        .post("late".into(), MessageKind::Message, None, "late")
        .await
        .is_err());
    assert_eq!(
        from.read_page(0, 10).await.unwrap().result.unwrap()["messages"]
            .as_array()
            .unwrap()
            .len(),
        2
    );
    drop(b.stdin.take());
    assert!(b.wait().unwrap().success());
    let mut exiting = tokio::spawn(eng.confirmed_exit());
    assert!(
        tokio::time::timeout(Duration::from_millis(80), &mut exiting)
            .await
            .is_err()
    );
    assert!(Session::prepare(app.clone(), "engineer".into(), resume())
        .await
        .is_err());
    let mut server = UnixStream::connect(&socket).await.unwrap();
    let forwarding = tokio::spawn(async move {
        let _ = copy_bidirectional(&mut incoming, &mut server).await;
    });
    assert_eq!(
        tokio::time::timeout(Duration::from_secs(4), &mut exiting)
            .await
            .unwrap()
            .unwrap(),
        ea
    );
    forwarding.await.unwrap();

    // Resume the exact holder and settle by the saved key without resending.
    let next = Session::prepare(app.clone(), "engineer".into(), resume())
        .await
        .unwrap();
    let mut c = Command::new("/bin/cat")
        .env_clear()
        .process_group(0)
        .stdin(Stdio::piped())
        .stdout(Stdio::null())
        .spawn()
        .unwrap();
    next.record_process(Some(c.id())).await.unwrap();
    next.activate().unwrap();
    let fresh = next
        .conversation(voyage, "first-mate", id, &e)
        .await
        .unwrap();
    let held = fresh.lookup("held-key").await.unwrap().result.unwrap();
    assert_eq!(held["messages"].as_array().unwrap().len(), 1);
    assert_eq!(held["messages"][0]["body"], "Held");
    assert_eq!(held["messages"][0]["seq"], 3);
    assert!(to.listing().await.is_err());
    if with_timeout {
        // Forward the whole request. Hold back the response after the daemon
        // answers, keeping the client socket alive until its own timeout.
        std::fs::rename(&socket, &saved).unwrap();
        let relay = UnixListener::bind(&socket).unwrap();
        let withheld = tokio::spawn(async move {
            let (mut connection, _) = relay.accept().await.unwrap();
            drop(relay);
            std::fs::rename(&saved, &socket).unwrap();
            let mut server = UnixStream::connect(&socket).await.unwrap();
            let (mut read, mut write) = server.split();
            let receiving = async {
                let mut first = [0; 1];
                read.read_exact(&mut first).await.unwrap();
                tokio::time::sleep(Duration::from_secs(15)).await;
            };
            tokio::select! {
                result=tokio::io::copy(&mut connection,&mut write)=>{result.unwrap();},
                _=receiving=>panic!("no client timeout"),
            }
        });
        let start = std::time::Instant::now();
        let sent = fresh
            .post("Timed".into(), MessageKind::Message, None, "timeout-key")
            .await;
        assert!(matches!(
            sent,
            Err(marlotte_engine_client::bound_thread::ThreadError::Unconfirmed)
        ));
        assert!(start.elapsed() >= Duration::from_secs(9));
        tokio::time::timeout(Duration::from_secs(3), withheld)
            .await
            .unwrap()
            .unwrap();
        let page = fresh.lookup("timeout-key").await.unwrap().result.unwrap();
        assert_eq!(page["messages"].as_array().unwrap().len(), 1);
        assert_eq!(page["messages"][0]["body"], "Timed");
        assert_eq!(page["messages"][0]["seq"], 4);
    }
    next.invalidate();
    mate.invalidate();
    drop(a.stdin.take());
    drop(c.stdin.take());
    assert!(a.wait().unwrap().success() && c.wait().unwrap().success());
    assert_eq!(next.confirmed_exit().await, ea);
    assert_eq!(mate.confirmed_exit().await, ma);
}
