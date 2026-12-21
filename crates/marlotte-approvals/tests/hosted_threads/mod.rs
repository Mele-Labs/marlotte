use super::*;
use marlotte_approvals::{
    enrollment::{Button as Add, Review, Role},
    hosted::{
        decision::Button,
        session::{desktop::DesktopHost, Session, Start},
    },
};
use marlotte_engine_api::{CrewRoles, ListRoles, MessageKind, RoleHolder};
use marlotte_engine_client::bound_thread::{SubscriptionError, ThreadWake};
use serde_json::json;
use std::{os::unix::process::CommandExt, sync::Arc};

async fn pending(app: &Arc<Approvals>, host: &DesktopHost, role: Role) -> (Session, Child) {
    let Review::Missing(card) = app.review_role(role).await.unwrap() else {
        panic!()
    };
    card.finish(Add::Register).await.unwrap().unwrap();
    let session = host
        .prepare(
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
    (session, child)
}

async fn start(app: &Arc<Approvals>, host: &DesktopHost, role: Role) -> (Session, Child, Outcome) {
    let (session, child) = pending(app, host, role).await;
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
    exercise(Case::Exchange).await
}

#[tokio::test]
#[ignore = "slow, withholds the daemon reply past the real client deadline"]
async fn timeout_after_commit() {
    exercise(Case::Timeout).await
}

#[tokio::test]
#[ignore = "requires sibling crew daemon, disposable home and inert child"]
async fn changed_store_during_review() {
    exercise(Case::Review).await
}

enum Case {
    Exchange,
    Timeout,
    Review,
}

async fn exercise(case: Case) {
    let with_timeout = matches!(case, Case::Timeout);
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
    let parent = root.parent().unwrap();
    let repo = parent.join("project");
    let worktrees = parent.join("worktrees");
    std::fs::create_dir(&repo).unwrap();
    std::fs::create_dir(&worktrees).unwrap();
    let open = || DesktopHost::open(app.clone(), &root, &repo, &worktrees);
    assert!(open().is_err());
    app.enroll_posts().unwrap();
    let host = open().unwrap();
    if matches!(case, Case::Review) {
        let (session, mut child) = pending(&app, &host, Role::Engineer).await;
        let sheet = session.present().await.unwrap();
        let folder = root.join("thread-posts-v1-fixture");
        std::fs::rename(&folder, root.join("saved")).unwrap();
        std::fs::create_dir(&folder).unwrap();
        std::fs::set_permissions(&folder, std::os::unix::fs::PermissionsExt::from_mode(0o700))
            .unwrap();
        assert!(matches!(
            sheet.finish(Button::Bind).await,
            Ok(Some(Outcome::Storage))
        ));
        assert!(session.present().await.is_err());
        let rows = observer
            .call(Call::of::<CrewRoles>(&ListRoles {
                scope: Some(scope()),
                presets: None,
            }))
            .await
            .unwrap()
            .into_result::<CrewRoles>()
            .unwrap()
            .roles;
        assert!(rows
            .iter()
            .find(|r| r.name == "engineer")
            .unwrap()
            .holder
            .is_none());
        drop(child.stdin.take());
        assert!(child.wait().unwrap().success());
        assert!(matches!(
            session.confirmed_exit().await,
            Outcome::Closed {
                state: RequestState::Withdrawn,
                receipt: Some(_),
                ..
            }
        ));
        return;
    }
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
    let (mate, mut a, ma) = start(&app, &host, Role::FirstMate).await;
    let (eng, mut b, ea) = start(&app, &host, Role::Engineer).await;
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
    let revoked = eng.desktop_messaging(&e).unwrap();
    let stale = revoked
        .conversation(voyage, "first-mate", id)
        .await
        .unwrap();
    let listener = stale.begin_events().unwrap().open().await.unwrap();
    eng.revoke_threads();
    assert!(revoked.holder().is_err());
    assert!(stale.identity().is_err());
    assert!(stale.begin_events().is_err());
    assert!(stale.listing().await.is_err());
    assert!(listener.identity().is_err());
    let previous = eng.desktop_messaging(&e).unwrap();
    assert!(revoked.holder().is_err());
    assert_eq!(
        previous.holder().unwrap(),
        ("fixture", "engineer", e.binding.as_str(), e.epoch)
    );
    let to = previous
        .conversation(voyage, "first-mate", id)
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
    let pending = from.pending_posts().await.unwrap();
    assert_eq!(pending.len(), 1);
    assert!(to.pending_posts().await.unwrap().is_empty());
    let mut mismatch = pending[0].clone();
    mismatch.body = "Different".into();
    assert!(from.acknowledge_post(&mismatch).await.is_err());
    assert!(from
        .post("Different".into(), MessageKind::Request, None, "request-1")
        .await
        .is_err());
    from.acknowledge_post(&pending[0]).await.unwrap();
    assert!(from.pending_posts().await.unwrap().is_empty());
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
    let posted = to.pending_posts().await.unwrap().pop().unwrap();
    to.acknowledge_post(&posted).await.unwrap();
    let recovered = to.lookup("reply-1").await.unwrap().result.unwrap();
    assert_eq!(
        recovered["messages"][0]["message"],
        reply.result.unwrap()["message"]
    );
    assert_eq!(recovered["messages"][0]["reply_to"], message);
    // Force a definitive refusal after the sender has lost verification.
    // A cancelled recipient of the reply cannot know the outcome. Keep
    // the exact pending intent for explicit conflict reconciliation.
    let socket = observer.socket_path();
    let saved = home.join("delayed.sock");
    std::fs::rename(&socket, &saved).unwrap();
    let relay = UnixListener::bind(&socket).unwrap();
    let task = tokio::spawn(async move {
        from.post(
            "Another body".into(),
            MessageKind::Request,
            None,
            "request-1",
        )
        .await
    });
    let (mut incoming, _) = tokio::time::timeout(Duration::from_secs(3), relay.accept())
        .await
        .unwrap()
        .unwrap();
    drop(relay);
    std::fs::rename(&saved, &socket).unwrap();
    mate.revoke_threads();
    let mut server = UnixStream::connect(&socket).await.unwrap();
    let forward = tokio::spawn(async move {
        let _ = copy_bidirectional(&mut incoming, &mut server).await;
    });
    assert!(matches!(
        task.await.unwrap(),
        Err(marlotte_engine_client::bound_thread::ThreadError::Unconfirmed)
    ));
    forward.await.unwrap();
    let from = mate.conversation(voyage, "engineer", id, &m).await.unwrap();
    let left = from.pending_posts().await.unwrap();
    assert_eq!(left.len(), 1, "late refusal lost its pending intent");
    assert_eq!(left[0].body, "Another body");
    from.acknowledge_conflict(&left[0], &message).await.unwrap();
    assert!(from.pending_posts().await.unwrap().is_empty());

    let denied = from
        .post(
            "Another body".into(),
            MessageKind::Request,
            None,
            "request-1",
        )
        .await
        .unwrap();
    assert!(!denied.ok);
    assert!(from.pending_posts().await.unwrap().is_empty());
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
    assert!(previous.holder().is_err());
    assert!(previous
        .conversation(voyage, "first-mate", id)
        .await
        .is_err());
    assert!(previous
        .open_thread(voyage, "first-mate", "Late".into(), "late-open")
        .await
        .is_err());
    assert!(to.pending_posts().await.is_err());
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
    assert!(host.prepare("engineer".into(), resume()).await.is_err());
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

    if !with_timeout {
        // A different host process owns the session and exits without running
        // destructors. Only the test parent owns the inert child's stdin.
        use std::io::Write;
        let mut inert = Command::new("/bin/cat")
            .env_clear()
            .process_group(0)
            .stdin(Stdio::piped())
            .stdout(Stdio::null())
            .spawn()
            .unwrap();
        let mut worker = Command::new(std::env::current_exe().unwrap())
            .env_clear()
            .args(["--ignored", "--exact", "hosted_threads::crash_writer"])
            .env("MARLOTTE_TEST_WRITER", "1")
            .stdin(Stdio::piped())
            .spawn()
            .unwrap();
        let input = json!({"home":home.canonicalize().unwrap(),"state":root,"thread":id,
            "claim":claim,"request":request,"pid":inert.id(),
            "fixture":std::fs::read_to_string(home.join("private/owner.token")).unwrap()});
        worker
            .stdin
            .take()
            .unwrap()
            .write_all(input.to_string().as_bytes())
            .unwrap();
        assert_eq!(worker.wait().unwrap().code(), Some(37));
        let probe = || host.interrupted("engineer".into(), claim.clone(), request.clone());
        let live = probe().unwrap().unwrap();
        assert_eq!(live.group(), inert.id());
        assert!(probe().is_err());
        assert!(live.confirm_exit().await.is_err());
        drop(inert.stdin.take());
        assert!(inert.wait().unwrap().success());
        let stopped = probe().unwrap().unwrap();
        assert_eq!(stopped.group(), inert.id());
        assert!(stopped.confirm_exit().await.unwrap().starts_with("rc_"));
        assert!(probe().unwrap().is_none());
    }

    // Resume the exact holder and settle by the saved key without resending.
    let next = host.prepare("engineer".into(), resume()).await.unwrap();
    let mut c = Command::new("/bin/cat")
        .env_clear()
        .process_group(0)
        .stdin(Stdio::piped())
        .stdout(Stdio::null())
        .spawn()
        .unwrap();
    next.record_process(Some(c.id())).await.unwrap();
    next.activate().unwrap();
    // Resuming the very same holder cannot reactivate a stopped host's
    // retained access or its previously verified endpoint.
    assert!(previous
        .conversation(voyage, "first-mate", id)
        .await
        .is_err());
    assert!(previous
        .open_thread(voyage, "first-mate", "Late".into(), "late-open")
        .await
        .is_err());
    assert!(to.identity().is_err());
    assert!(to.listing().await.is_err());
    assert!(next
        .messaging(&e)
        .conversation(voyage, "first-mate", id)
        .await
        .is_ok());
    let fresh = next
        .conversation(voyage, "first-mate", id, &e)
        .await
        .unwrap();
    let pending = fresh.pending_posts().await.unwrap();
    if !with_timeout {
        let conflict = pending.iter().find(|p| p.key == "reply-1").unwrap();
        assert!(fresh.acknowledge_post(conflict).await.is_err());
        assert!(fresh.retry_post(conflict).await.is_err());
        assert!(fresh.acknowledge_conflict(conflict, "other").await.is_err());
        let original = recovered["messages"][0]["message"].as_str().unwrap();
        fresh
            .acknowledge_conflict(conflict, original)
            .await
            .unwrap();
        assert!(!fresh
            .pending_posts()
            .await
            .unwrap()
            .iter()
            .any(|p| p.key == "reply-1"));
        let lost = pending.iter().find(|p| p.key == "crash-key").unwrap();
        assert_eq!(lost.body, "Before crash");
        assert!(fresh.retry_post(lost).await.is_err());
        fresh.acknowledge_post(lost).await.unwrap();
        assert!(!fresh
            .pending_posts()
            .await
            .unwrap()
            .iter()
            .any(|p| p.key == "crash-key"));
        let messages = from.read_page(3, 10).await.unwrap().result.unwrap();
        assert_eq!(messages["messages"].as_array().unwrap().len(), 1);
        assert_eq!(messages["messages"][0]["body"], "Before crash");
        let unsent = pending.iter().find(|p| p.key == "unsent-key").unwrap();
        let mut altered = unsent.clone();
        altered.body = "changed".into();
        assert!(fresh.retry_post(&altered).await.is_err());
        assert!(fresh.retry_post(unsent).await.unwrap().ok);
        assert!(fresh.retry_post(unsent).await.is_err());
        fresh.acknowledge_post(unsent).await.unwrap();
        let refusal = fresh
            .post(
                "Bad link".into(),
                MessageKind::Message,
                Some("absent".into()),
                "refusal",
            )
            .await
            .unwrap();
        assert!(!refusal.ok);
        assert!(!fresh
            .pending_posts()
            .await
            .unwrap()
            .iter()
            .any(|p| p.key == "refusal"));
        let page = from.read_page(4, 10).await.unwrap().result.unwrap();
        assert_eq!(page["messages"].as_array().unwrap().len(), 1);
        assert_eq!(page["messages"][0]["body"], "Not sent yet");
    }
    let staged = pending.iter().find(|p| p.key == "held-key").unwrap();
    assert_eq!(staged.body, "Held");
    fresh.acknowledge_post(staged).await.unwrap();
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
    // A restored mode cannot revive handles that observed loss of protection.
    let folder = root.join("thread-posts-v1-fixture");
    std::fs::set_permissions(&folder, std::os::unix::fs::PermissionsExt::from_mode(0o750)).unwrap();
    assert!(fresh.identity().is_err());
    std::fs::set_permissions(&folder, std::os::unix::fs::PermissionsExt::from_mode(0o700)).unwrap();
    assert!(fresh.identity().is_err());
    assert!(next.desktop_messaging(&e).is_err());
    next.invalidate();
    mate.invalidate();
    drop(a.stdin.take());
    drop(c.stdin.take());
    assert!(a.wait().unwrap().success() && c.wait().unwrap().success());
    assert_eq!(next.confirmed_exit().await, ea);
    assert_eq!(mate.confirmed_exit().await, ma);
}

#[tokio::test]
#[ignore = "private helper invoked by exchange_and_stop"]
async fn crash_writer() {
    if std::env::var("MARLOTTE_TEST_WRITER").as_deref() != Ok("1") {
        return;
    }
    let v: serde_json::Value = serde_json::from_reader(std::io::stdin().lock()).unwrap();
    let field = |name: &str| v[name].as_str().unwrap();
    let observer = EngineClient::at(field("home"));
    let expected = holder(&observer, "engineer").await;
    let app = Arc::new(
        Approvals::open(
            observer.with_owner_token(field("fixture")),
            "fixture".into(),
            std::path::Path::new(field("state")),
        )
        .unwrap(),
    );
    let session = Session::prepare(
        app,
        "engineer".into(),
        Start::Resume {
            holder: expected.clone(),
            claim: field("claim").into(),
            request: field("request").into(),
        },
    )
    .await
    .unwrap();
    session
        .record_process(Some(v["pid"].as_u64().unwrap().try_into().unwrap()))
        .await
        .unwrap();
    session.activate().unwrap();
    let route = session
        .conversation("crew-test", "first-mate", field("thread"), &expected)
        .await
        .unwrap();
    let response = route
        .post(
            "Before crash".into(),
            MessageKind::Request,
            None,
            "crash-key",
        )
        .await
        .unwrap();
    assert!(response.ok);
    route
        .stage_post(
            "Not sent yet".into(),
            MessageKind::Message,
            None,
            "unsent-key",
        )
        .unwrap();
    route
        .stage_post(
            "Conflicting draft".into(),
            MessageKind::Request,
            None,
            "reply-1",
        )
        .unwrap();
    std::process::exit(37);
}
