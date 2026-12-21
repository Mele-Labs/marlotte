//! Build the matching crew daemon first, then run with --include-ignored.
//! Only the fresh private test home is used. No real app, account or crew.
#![allow(unexpected_cfgs)]
#![cfg(crew_messaging)]
use marlotte_approvals::{Approvals, Choice, Outcome};
use marlotte_engine_api::{Call, ClaimRole, CrewClaim, RequestState, Scope};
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

fn lose_reply(
    relay_home: &std::path::Path,
    observer: &EngineClient,
    before: usize,
    after: usize,
) -> tokio::task::JoinHandle<()> {
    let listener = UnixListener::bind(relay_home.join("fleet.sock")).unwrap();
    let socket = observer.socket_path();
    tokio::spawn(async move {
        for _ in 0..before {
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
        for _ in 0..after {
            // Only a read produces the request page the client requires.
            let (mut from_app, _) = listener.accept().await.unwrap();
            let mut to_engine = UnixStream::connect(&socket).await.unwrap();
            copy_bidirectional(&mut from_app, &mut to_engine)
                .await
                .unwrap();
        }
        // No automatic second write, even if the reply vanished.
        assert!(
            tokio::time::timeout(Duration::from_millis(150), listener.accept())
                .await
                .is_err()
        );
    })
}

async fn start_fixture(dir: &tempfile::TempDir, home: &std::path::Path) -> (Daemon, EngineClient) {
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
            .env("MARLOTTE_FLEET_HOME", home)
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .spawn()
            .unwrap(),
    );
    let observer = EngineClient::at(home);
    for _ in 0..250 {
        if observer.is_running().await {
            break;
        }
        tokio::time::sleep(Duration::from_millis(20)).await;
    }
    assert!(observer.is_running().await);
    (server, observer)
}

#[tokio::test]
#[ignore = "requires the sibling crew daemon built from the same source"]
async fn recover_by_reading_the_decision_and_never_resend() {
    let dir = tempfile::Builder::new()
        .prefix("ma-")
        .tempdir_in("/tmp")
        .unwrap();
    let home = dir.path().join("fixture");
    let (server, observer) = start_fixture(&dir, &home).await;
    let owner = observer
        .clone()
        .with_owner_token(std::fs::read_to_string(home.join("private/owner.token")).unwrap());
    let state = tempfile::Builder::new().tempdir_in(dir.path()).unwrap();
    let root = state.path().canonicalize().unwrap();
    std::fs::set_permissions(&root, std::os::unix::fs::PermissionsExt::from_mode(0o700)).unwrap();
    Approvals::enroll(&root, "fixture").unwrap();
    let open = || Approvals::open(owner.clone(), "fixture".into(), &root).unwrap();
    let app = open();
    use marlotte_approvals::enrollment::{Button as RoleButton, Review, Role};
    let untrusted = Approvals::open(observer.clone(), "fixture".into(), &root).unwrap();
    assert!(untrusted.review_role(Role::FirstMate).await.is_err());
    let Review::Missing(cancel) = app.review_role(Role::FirstMate).await.unwrap() else {
        panic!()
    };
    assert_eq!(cancel.ship(), "fixture");
    assert_eq!(cancel.role(), Role::FirstMate);
    assert_eq!(cancel.finish(RoleButton::Cancel).await.unwrap(), None);
    let Review::Missing(first) = app.review_role(Role::FirstMate).await.unwrap() else {
        panic!()
    };
    let second = open();
    let Review::Missing(stale) = second.review_role(Role::FirstMate).await.unwrap() else {
        panic!()
    };
    let created = first.finish(RoleButton::Register).await.unwrap().unwrap();
    assert!(created.receipt.starts_with("rc_"));
    assert_eq!(
        stale.finish(RoleButton::Register).await,
        Err(Outcome::Changed)
    );
    let Review::Existing(existing) = open().review_role(Role::FirstMate).await.unwrap() else {
        panic!()
    };
    assert_eq!(existing.id, created.role_id);
    assert!(!existing.has_holder);
    assert_eq!(existing.pending_claims, 0);
    assert!(matches!(
        app.review_role(Role::Engineer).await.unwrap(),
        Review::Missing(_)
    ));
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
    let relay = lose_reply(&relay_home, &observer, 2, 0);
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
    assert_eq!(reopened.outstanding().unwrap(), std::slice::from_ref(&id));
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
    assert_eq!(
        other.outstanding().unwrap(),
        std::slice::from_ref(&declined)
    );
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
    use marlotte_approvals::native::{NativeButton, Window};
    let expected = outside(&observer, 'f').await;
    let request = app
        .outside()
        .await
        .unwrap()
        .pop()
        .unwrap()
        .request()
        .to_owned();
    let mut first = Window::new(open());
    let mut second = Window::new(open());
    let prompt = first.present(&request).await.unwrap();
    assert_eq!(prompt.ship, "fixture");
    assert_eq!(prompt.code, Some(expected.as_str()));
    assert_eq!(
        prompt.claim.labels(),
        ("fixture", "synthetic", "local test")
    );
    assert!(prompt.claim.holder().is_some());
    let stale = prompt.ticket;
    let other_ticket = second.present(&request).await.unwrap().ticket;
    assert_eq!(
        second.finish(stale, NativeButton::Decline).await,
        Err(Outcome::Changed)
    );
    assert_eq!(
        second.finish(other_ticket, NativeButton::Cancel).await,
        Ok(None)
    );
    assert_eq!(
        second.finish(other_ticket, NativeButton::CodesMatch).await,
        Err(Outcome::Changed)
    );
    let replacement = first.present(&request).await.unwrap().ticket;
    assert_eq!(
        first.finish(stale, NativeButton::CodesMatch).await,
        Err(Outcome::Changed)
    );
    first.dismiss();
    assert_eq!(
        first.finish(replacement, NativeButton::Decline).await,
        Err(Outcome::Changed)
    );
    let valid = first.present(&request).await.unwrap().ticket;
    let closed = first
        .finish(valid, NativeButton::CodesMatch)
        .await
        .unwrap()
        .unwrap();
    assert!(matches!(
        closed,
        Outcome::Closed {
            state: RequestState::Allowed,
            ..
        }
    ));
    assert_eq!(
        first.finish(valid, NativeButton::CodesMatch).await,
        Err(Outcome::Changed)
    );
    drop(first);
    let mut restarted = Window::new(open());
    let recovery = restarted.recover(&request).await.unwrap();
    assert_eq!(recovery.request, request);
    assert_eq!(recovery.outcome, &closed);
    let read = recovery.ticket.unwrap();
    assert_eq!(
        restarted.finish(read, NativeButton::Decline).await,
        Err(Outcome::Changed)
    );
    assert_eq!(restarted.acknowledge(valid).await, Err(Outcome::Changed));
    restarted.acknowledge(read).await.unwrap();
    assert_eq!(restarted.acknowledge(read).await, Err(Outcome::Changed));
    assert!(!restarted.outstanding().unwrap().contains(&request));
    // An outside session cannot be mistaken for a hosted one. Use the
    // temporary daemon's authenticated channel for both calls.
    use marlotte_engine_api::{BindClaim, CrewBind, CrewClaimHosted};
    let attested = ClaimRole {
        scope: scope(),
        role: "first-mate".into(),
        provider: "fixture".into(),
        harness: "synthetic".into(),
        label: "exits".into(),
        token_sha256: "1".repeat(64),
    };
    let relay_home = dir.path().join("hosted-exit");
    std::fs::create_dir(&relay_home).unwrap();
    let interrupted = Approvals::open(
        EngineClient::at(&relay_home)
            .with_owner_token(std::fs::read_to_string(home.join("private/owner.token")).unwrap()),
        "fixture".into(),
        &root,
    )
    .unwrap();
    // Forward catalogue and exact card lookup. Lose withdrawal reply.
    let relay = lose_reply(&relay_home, &observer, 2, 1);
    let hosting = interrupted.hosting().await.unwrap();

    let launch = owner
        .call(Call::of::<CrewClaimHosted>(&attested).with_idempotency_key("child"))
        .await
        .unwrap();
    assert!(app.outside().await.unwrap().is_empty());
    let guard = hosting.track("first-mate", launch).await.unwrap();
    let id = guard.request().to_owned();
    let mut child = Command::new("/usr/bin/true").env_clear().spawn().unwrap();
    assert!(child.wait().unwrap().success());
    let end = guard.confirmed_exit().await;
    tokio::time::timeout(Duration::from_secs(3), relay)
        .await
        .unwrap()
        .unwrap();
    assert!(
        matches!(&end,Outcome::Closed{state:RequestState::Withdrawn,request,receipt:Some(_)} if request==&id)
    );
    assert_eq!(open().reconcile(&id).await, end);

    let mut other = attested.clone();
    other.token_sha256 = "2".repeat(64);
    let outside_reply = owner
        .call(Call::of::<CrewClaim>(&other).with_idempotency_key("not-hosted"))
        .await
        .unwrap();
    assert!(app
        .hosting()
        .await
        .unwrap()
        .track("first-mate", outside_reply)
        .await
        .is_err());

    // An explicit owner approval can win the race. Exit must discover
    // the winning receipt and leave the new binding alone.
    other.token_sha256 = "3".repeat(64);
    let launch = owner
        .call(Call::of::<CrewClaimHosted>(&other).with_idempotency_key("won"))
        .await
        .unwrap();
    let body = launch.result.as_ref().unwrap();
    let bind = BindClaim {
        claim: body["claim"].as_str().unwrap().into(),
        code: body["code"].as_str().unwrap().into(),
    };
    let guard = app
        .hosting()
        .await
        .unwrap()
        .track("first-mate", launch)
        .await
        .unwrap();
    let approved = owner
        .call(Call::of::<CrewBind>(&bind).with_idempotency_key("ok"))
        .await
        .unwrap();
    assert!(approved.ok);
    assert!(
        matches!(guard.confirmed_exit().await, Outcome::Closed{state:RequestState::Allowed,receipt:Some(id),..} if id==approved.receipt.id)
    );
    // Drop the launch reply, then allow exactly two reads (full lookup
    // and card) plus a final card check before publication.
    let endpoint = tempfile::Builder::new().tempdir_in(dir.path()).unwrap();
    let route = endpoint.path().canonicalize().unwrap();
    std::fs::set_permissions(&route, std::os::unix::fs::PermissionsExt::from_mode(0o700)).unwrap();
    let relay = lose_reply(&route, &observer, 1, 3);
    let relayed = Approvals::open(
        EngineClient::at(&route)
            .with_owner_token(std::fs::read_to_string(home.join("private/owner.token")).unwrap()),
        "fixture".into(),
        &root,
    )
    .unwrap();
    let launch = relayed
        .hosting()
        .await
        .unwrap()
        .launch("first-mate", "fixture", "synthetic", "launch")
        .await
        .unwrap();
    let original = launch.request().to_owned();
    let path = route
        .join("bindings")
        .join(format!("{}.token", launch.claim()));
    let (published, guard) = launch.publish().await.unwrap();
    assert_eq!(published, path);
    assert_eq!(guard.request(), original);
    assert_eq!(std::fs::metadata(&path).unwrap().len(), 64);
    tokio::time::timeout(Duration::from_secs(3), relay)
        .await
        .unwrap()
        .unwrap();
    // The new credential authenticates only the role once approved.
    use marlotte_engine_api::{Answer, AuthorityDecide, CrewRoles, Decide, ListRoles};
    let decide = Decide {
        request: original,
        answer: Answer::Allowed,
        once: false,
        head: None,
        conditions: None,
    };
    let binding = observer
        .clone()
        .with_binding_token(std::fs::read_to_string(path).unwrap());
    let roles = || binding.call(Call::of::<CrewRoles>(&ListRoles::default()));
    assert!(!roles().await.unwrap().ok);
    assert!(
        owner
            .call(Call::of::<AuthorityDecide>(&decide).with_idempotency_key("allow-launch"))
            .await
            .unwrap()
            .ok
    );
    let granted = roles().await.unwrap();
    assert!(
        granted.ok
            && !granted.receipt.caller.authenticated
            && granted.receipt.caller.binding.is_some()
    );
    assert!(granted.receipt.owner_channel.is_none());

    // Only one main instance can issue a launch for the role. A reopen
    // after loss of the original guard can reconcile but cannot publish.
    let direct = Approvals::open(
        EngineClient::at(home.canonicalize().unwrap())
            .with_owner_token(std::fs::read_to_string(home.join("private/owner.token")).unwrap()),
        "fixture".into(),
        &root,
    )
    .unwrap();
    let first = direct
        .hosting()
        .await
        .unwrap()
        .launch("first-mate", "fixture", "synthetic", "other")
        .await
        .unwrap();
    let key = first.request().to_owned();
    assert!(matches!(
        direct
            .hosting()
            .await
            .unwrap()
            .launch("first-mate", "fixture", "synthetic", "second")
            .await,
        Err(Outcome::Unknown)
    ));
    assert!(matches!(
        direct
            .hosting()
            .await
            .unwrap()
            .recover_launch("first-mate")
            .await,
        Err(Outcome::Unknown)
    ));
    drop(first);
    let recovered = direct
        .hosting()
        .await
        .unwrap()
        .recover_launch("first-mate")
        .await
        .unwrap();
    assert_eq!(recovered.request(), key);
    assert!(matches!(
        recovered.confirmed_exit().await,
        Outcome::Closed {
            state: RequestState::Withdrawn,
            ..
        }
    ));
    assert!(roles().await.unwrap().ok);
    let terminal = direct.reconcile(&key).await;
    assert!(direct
        .hosting()
        .await
        .unwrap()
        .clear_unpublished("first-mate", &end)
        .await
        .is_err());
    direct
        .hosting()
        .await
        .unwrap()
        .clear_unpublished("first-mate", &terminal)
        .await
        .unwrap();
    // The host loses its launch guard with a process still in the group.
    let next = direct
        .hosting()
        .await
        .unwrap()
        .launch("first-mate", "fixture", "synthetic", "new")
        .await
        .unwrap();
    let claim = next.claim().to_owned();
    let request = next.request().to_owned();
    assert_ne!(request, key);
    let (path, published) = next.publish().await.unwrap();
    use std::os::unix::process::CommandExt;
    // The second process shares the leader's group. Both block on private
    // pipes so we can deterministically reap the leader first.
    let cat = |group| {
        Command::new("/bin/cat")
            .env_clear()
            .process_group(group)
            .stdin(Stdio::piped())
            .stdout(Stdio::null())
            .spawn()
            .unwrap()
    };
    let mut leader = cat(0);
    let mut member = cat(leader.id() as i32);
    use marlotte_approvals::hosted::decision::Button;
    let (mut active, stop) = published.register_for_review(leader.id()).unwrap();
    assert!(matches!(active.present().await, Err(Outcome::Changed)));
    active.activate().unwrap();
    assert_eq!(active.activate(), Err(Outcome::Changed));
    let prompt = active.present().await.unwrap();
    assert_eq!(prompt.ship(), "fixture");
    assert_eq!(prompt.claim().request(), request);
    assert_eq!(prompt.claim().labels(), ("fixture", "synthetic", "new"));
    assert!(!prompt.expires().is_empty());
    let facts = prompt.display_facts();
    assert_eq!(facts.as_object().unwrap().len(), 7);
    assert_eq!(facts["ship"], prompt.ship());
    assert_eq!(facts["role"]["id"], prompt.claim().role().0);
    assert_eq!(facts["role"]["title"], prompt.claim().role().1);
    assert_eq!(facts["labels"]["label"], "new");
    assert_eq!(
        facts["holder"]["binding"],
        serde_json::json!(prompt.claim().holder())
    );
    assert_eq!(facts["expires"], prompt.expires());
    assert_eq!(facts["canBind"], prompt.claim().can_bind());
    assert_eq!(facts["preview"]["name"], "first-mate");
    let rules = facts["preview"]["rules"].as_array().unwrap();
    assert_eq!(rules.len(), prompt.claim().preview().unwrap().rules.len());
    assert!(rules
        .iter()
        .all(|r| r["new"].is_boolean() && r["known"] == true));
    assert!(!facts.to_string().contains(&request));
    assert!(!facts.to_string().contains(&claim));
    if std::env::var_os("MARLOTTE_PRINT_SYNTHETIC_DISPLAY").is_some() {
        println!("FIXTURE_DISPLAY={facts}");
    }
    assert_eq!(prompt.finish(Button::Cancel).await, None);
    let prompt = active.present().await.unwrap();
    {
        let answer = prompt.finish(Button::Bind);
        tokio::pin!(answer);
        // Pause the current-thread runtime at the first pending socket read.
        tokio::select! {
            biased;
            _ = &mut answer => panic!("expected a pending preflight"),
            _ = std::future::ready(()) => {}
        }
        assert!(direct.outstanding().unwrap().contains(&request));
        assert!(stop.invalidate());
        assert_eq!(answer.await, Some(Outcome::Changed));
    }
    assert!(matches!(active.present().await, Err(Outcome::Changed)));
    assert!(!direct.outstanding().unwrap().contains(&request));
    let reopened = Approvals::open(
        EngineClient::at(home.canonicalize().unwrap())
            .with_owner_token(std::fs::read_to_string(home.join("private/owner.token")).unwrap()),
        "fixture".into(),
        &root,
    )
    .unwrap();
    let hosting = || reopened.hosting();
    let duplicate = || async {
        assert!(matches!(
            hosting()
                .await
                .unwrap()
                .launch("first-mate", "fixture", "synthetic", "duplicate")
                .await,
            Err(Outcome::Unknown)
        ));
    };
    assert_eq!(
        hosting().await.unwrap().reservation("first-mate").unwrap(),
        Some((claim.clone(), request.clone()))
    );
    duplicate().await;
    assert!(matches!(
        hosting()
            .await
            .unwrap()
            .recover_published("first-mate", &claim, &request)
            .await,
        Err(Outcome::Unknown)
    ));
    assert_eq!(active.confirmed_exit().await, Outcome::Unknown);
    drop(leader.stdin.take());
    assert!(leader.wait().unwrap().success());
    let orphan = hosting()
        .await
        .unwrap()
        .recover_published("first-mate", &claim, &request)
        .await
        .unwrap();
    assert_eq!(orphan.confirmed_exit().await, Outcome::Unknown);
    assert_eq!(
        hosting()
            .await
            .unwrap()
            .finalize_expired_exit("first-mate", &claim, &request)
            .await,
        Outcome::Unknown
    );
    duplicate().await;
    drop(member.stdin.take());
    assert!(member.wait().unwrap().success());
    assert_eq!(
        hosting()
            .await
            .unwrap()
            .finalize_expired_exit("first-mate", &claim, &request)
            .await,
        Outcome::Changed
    );
    duplicate().await;
    assert!(hosting()
        .await
        .unwrap()
        .recover_launch("first-mate")
        .await
        .is_err());
    assert!(hosting()
        .await
        .unwrap()
        .recover_published("other", &claim, &request)
        .await
        .is_err());
    assert!(matches!(
        hosting()
            .await
            .unwrap()
            .recover_published("first-mate", &claim, &key)
            .await,
        Err(Outcome::Changed)
    ));
    assert!(hosting()
        .await
        .unwrap()
        .recover_published("first-mate", "../bad", &request)
        .await
        .is_err());
    let recovered = hosting()
        .await
        .unwrap()
        .recover_published("first-mate", &claim, &request)
        .await
        .unwrap();
    assert_eq!(recovered.request(), request);
    assert!(matches!(
        hosting()
            .await
            .unwrap()
            .recover_published("first-mate", &claim, &request)
            .await,
        Err(Outcome::Unknown)
    ));
    drop(recovered); // Reading and then closing does not withdraw.
    let recovered = hosting()
        .await
        .unwrap()
        .recover_published("first-mate", &claim, &request)
        .await
        .unwrap();
    // Losing the recorded path after a successful read must fence the write.
    let displaced = path.with_extension("displaced");
    std::fs::rename(&path, &displaced).unwrap();
    assert_eq!(recovered.confirmed_exit().await, Outcome::Storage);
    std::fs::rename(&displaced, &path).unwrap();
    let recovered = hosting()
        .await
        .unwrap()
        .recover_published("first-mate", &claim, &request)
        .await
        .unwrap();
    let end = recovered.confirmed_exit().await;
    assert!(matches!(
        &end,
        Outcome::Closed {
            state: RequestState::Withdrawn,
            receipt: Some(_),
            ..
        }
    ));
    assert_eq!(
        hosting()
            .await
            .unwrap()
            .recover_published("first-mate", &claim, &request)
            .await
            .err(),
        Some(end)
    );
    assert!(matches!(
        hosting()
            .await
            .unwrap()
            .recover_published("first-mate", &claim, &key)
            .await,
        Err(Outcome::Changed)
    ));
    assert!(path.is_file());
    assert_eq!(
        hosting().await.unwrap().reservation("first-mate").unwrap(),
        None
    );
    // A missing leader independently blocks a queued native click, even if
    // the supervisor's Stop notification has not yet arrived.
    let gone = hosting()
        .await
        .unwrap()
        .launch("first-mate", "fixture", "synthetic", "gone")
        .await
        .unwrap();
    let gone_request = gone.request().to_owned();
    let (_, published) = gone.publish().await.unwrap();
    let mut child = cat(0);
    let (mut review, still_open) = published.register_for_review(child.id()).unwrap();
    review.activate().unwrap();
    let prompt = review.present().await.unwrap();
    drop(child.stdin.take());
    assert!(child.wait().unwrap().success());
    assert_eq!(prompt.finish(Button::Bind).await, Some(Outcome::Changed));
    assert!(!direct.outstanding().unwrap().contains(&gone_request));
    assert!(still_open.invalidate());
    assert!(matches!(
        review.confirmed_exit().await,
        Outcome::Closed {
            state: RequestState::Withdrawn,
            ..
        }
    ));
    // Closing the owner prompt leaves the claim pending. A separate explicit
    // decline ends only that request and survives a later Stop.
    let launch = hosting()
        .await
        .unwrap()
        .launch("first-mate", "fixture", "synthetic", "decline")
        .await
        .unwrap();
    let declined = launch.request().to_string();
    let (_, published) = launch.publish().await.unwrap();
    let mut declined_child = cat(0);
    let (mut review, stop) = published.register_for_review(declined_child.id()).unwrap();
    review.activate().unwrap();
    drop(review.present().await.unwrap());
    let result = review
        .present()
        .await
        .unwrap()
        .finish(Button::Decline)
        .await
        .unwrap();
    assert!(matches!(
        &result,
        Outcome::Closed {
            state: RequestState::Declined,
            receipt: Some(_),
            ..
        }
    ));
    assert!(!stop.invalidate());
    direct.acknowledge(&declined, &result).await.unwrap();
    drop(declined_child.stdin.take());
    assert!(declined_child.wait().unwrap().success());
    assert_eq!(review.confirmed_exit().await, result);
    // A prior grant must remain intact on reopen. No fresh decision is made.
    let approved_launch = hosting()
        .await
        .unwrap()
        .launch("first-mate", "fixture", "synthetic", "approved")
        .await
        .unwrap();
    let id = approved_launch.claim().to_owned();
    let approval = approved_launch.request().to_owned();
    let (saved, published) = approved_launch.publish().await.unwrap();
    let mut child = cat(0);
    let (mut active, stop) = published.register_for_review(child.id()).unwrap();
    active.activate().unwrap();
    let prompt = active.present().await.unwrap();
    assert!(prompt.claim().can_bind());
    let closed = prompt.finish(Button::Bind).await.unwrap();
    assert!(!stop.invalidate());
    assert!(matches!(active.present().await, Err(Outcome::Changed)));
    assert_eq!(direct.reconcile(&approval).await, closed);
    direct.acknowledge(&approval, &closed).await.unwrap();
    let Outcome::Closed {
        state: RequestState::Allowed,
        receipt: Some(receipt),
        ..
    } = closed
    else {
        panic!("expected approved receipt")
    };
    drop(active);
    assert_eq!(
        hosting()
            .await
            .unwrap()
            .recover_published("first-mate", &id, &approval)
            .await
            .err(),
        Some(Outcome::Closed {
            request: approval.clone(),
            state: RequestState::Allowed,
            receipt: Some(receipt)
        })
    );
    assert!(saved.is_file());
    // A different valid credential under the recorded name is never accepted.
    duplicate().await;
    let stale = direct.reconcile(&request).await;
    assert_eq!(
        hosting()
            .await
            .unwrap()
            .acknowledge_stopped("first-mate", &claim, &request, &stale)
            .await,
        Err(Outcome::Changed)
    );
    duplicate().await;
    let swap = saved.with_extension("hold");
    std::fs::rename(&saved, &swap).unwrap();
    std::fs::rename(&path, &saved).unwrap();
    assert!(matches!(
        hosting()
            .await
            .unwrap()
            .recover_published("first-mate", &id, &approval)
            .await,
        Err(Outcome::Changed)
    ));
    std::fs::rename(&saved, &path).unwrap();
    std::fs::rename(&swap, &saved).unwrap();
    let receipt = direct.reconcile(&approval).await;
    assert_eq!(
        hosting()
            .await
            .unwrap()
            .acknowledge_stopped("first-mate", &id, &approval, &receipt)
            .await,
        Err(Outcome::Unknown)
    );
    duplicate().await;
    drop(child.stdin.take());
    assert!(child.wait().unwrap().success());
    let wrong = Outcome::Closed {
        request: approval.clone(),
        state: RequestState::Allowed,
        receipt: Some("rc_wrong".into()),
    };
    assert_eq!(
        hosting()
            .await
            .unwrap()
            .acknowledge_stopped("first-mate", &id, &approval, &wrong)
            .await,
        Err(Outcome::Changed)
    );
    duplicate().await;
    hosting()
        .await
        .unwrap()
        .acknowledge_stopped("first-mate", &id, &approval, &receipt)
        .await
        .unwrap();
    assert!(saved.is_file());
    assert_eq!(direct.reconcile(&approval).await, receipt);

    let holder = owner
        .call(Call::of::<CrewRoles>(&ListRoles::default()))
        .await
        .unwrap()
        .into_result::<CrewRoles>()
        .unwrap()
        .roles
        .into_iter()
        .find(|row| row.ship == "fixture" && row.name == "first-mate")
        .unwrap()
        .holder
        .unwrap();
    for invalid in [
        marlotte_engine_api::RoleHolder {
            epoch: holder.epoch + 1,
            ..holder.clone()
        },
        marlotte_engine_api::RoleHolder {
            binding: "bd_other".into(),
            ..holder.clone()
        },
        marlotte_engine_api::RoleHolder {
            harness: "other".into(),
            ..holder.clone()
        },
    ] {
        assert!(matches!(
            hosting()
                .await
                .unwrap()
                .resume("first-mate", &id, &approval, &invalid)
                .await,
            Err(Outcome::Changed)
        ));
    }
    assert!(hosting()
        .await
        .unwrap()
        .resume("first-mate", &id, &request, &holder)
        .await
        .is_err());
    let resume = || async {
        hosting()
            .await
            .unwrap()
            .resume("first-mate", &id, &approval, &holder)
            .await
    };
    let ready = resume().await.unwrap();
    assert_eq!(ready.request(), approval);
    duplicate().await;
    let mut child = cat(0);
    let running = ready.spawned(child.id()).unwrap();
    assert!(resume().await.is_err());
    drop(running);
    assert!(resume().await.is_err());
    // An earlier acknowledgment names the same grant, never proof the
    // resumed process stopped.
    assert_eq!(
        hosting()
            .await
            .unwrap()
            .acknowledge_stopped("first-mate", &id, &approval, &receipt)
            .await,
        Err(Outcome::Unknown)
    );
    let (saved_claim, saved_request) = (&id, &approval);
    let recover = |expected| async move {
        hosting()
            .await
            .unwrap()
            .reconcile_current_stopped_slot("first-mate", saved_claim, saved_request, expected)
            .await
    };
    assert_eq!(recover(None).await, Err(Outcome::Unknown));
    drop(child.stdin.take());
    assert!(child.wait().unwrap().success());
    hosting()
        .await
        .unwrap()
        .acknowledge_stopped("first-mate", &id, &approval, &receipt)
        .await
        .unwrap();

    // Lost host after a confirmed failed spawn. A terminal receipt is
    // recoverable even if the desktop did not persist a copy.
    drop(resume().await.unwrap().never_spawned().unwrap());
    assert_eq!(recover(Some("rc_wrong")).await, Err(Outcome::Changed));
    assert!(resume().await.is_err());
    let Outcome::Closed {
        receipt: Some(original),
        ..
    } = &receipt
    else {
        panic!()
    };
    assert_eq!(recover(None).await.as_ref(), Ok(original));
    assert_eq!(recover(None).await, Err(Outcome::Changed));
    // The same approval cannot clear a subsequent live generation.
    let mut next = cat(0);
    drop(resume().await.unwrap().spawned(next.id()).unwrap());
    assert_eq!(recover(Some(original)).await, Err(Outcome::Unknown));
    drop(next.stdin.take());
    assert!(next.wait().unwrap().success());
    assert_eq!(recover(Some(original)).await.as_ref(), Ok(original));
    let no_child = resume().await.unwrap().never_spawned().unwrap();
    assert_eq!(no_child.confirmed_exit().await, receipt);
    let mut child = cat(0);
    let live = resume().await.unwrap().spawned(child.id()).unwrap();
    drop(child.stdin.take());
    assert!(child.wait().unwrap().success());
    assert_eq!(live.confirmed_exit().await, receipt);
    assert_eq!(direct.reconcile(&approval).await, receipt);
    assert!(saved.is_file());

    // Insert a separate overdue claim into this disposable daemon only.
    // Never edit the existing immutable request or advance the system clock.
    use sha2::{Digest, Sha256};
    use std::io::Write;
    use std::os::unix::fs::OpenOptionsExt;
    const OLD_CLAIM: &str = "cl_01MACKCQ04NVXESGFTP49H496H";
    const OLD_REQUEST: &str = "rq_01MACT9GYVKCJDC88FQSJQ7GS2";
    let synthetic = "a1".repeat(32);
    let hash = format!("{:x}", Sha256::digest(synthetic.as_bytes()));
    let sql = format!("BEGIN;
      INSERT INTO crew_claim(id,role,provider,harness,label,token_sha256,claimed_by,claimed_at)
      SELECT '{OLD_CLAIM}',role,provider,harness,label,'{hash}',claimed_by,claimed_at-90000
        FROM crew_claim WHERE id='{id}';
      INSERT INTO authority_request(id,kind,role,claim,created_at,not_after,binding,epoch,facts,session,capability)
      SELECT '{OLD_REQUEST}',kind,role,'{OLD_CLAIM}',created_at-90000,created_at-3600,binding,epoch,facts,session,capability
        FROM authority_request WHERE id='{approval}';
      COMMIT;");
    assert!(Command::new("sqlite3")
        .args(["-batch", "-bail", "-init", "/dev/null"])
        .arg(home.join("fleet.sqlite"))
        .arg(sql)
        .status()
        .unwrap()
        .success());
    let fixture_file = |name: String, bytes: &[u8]| {
        std::fs::OpenOptions::new()
            .write(true)
            .create_new(true)
            .mode(0o600)
            .open(home.join("bindings").join(name))
            .unwrap()
            .write_all(bytes)
            .unwrap();
    };
    fixture_file(format!("{OLD_CLAIM}.token"), synthetic.as_bytes());
    fixture_file(
        "hosted-v1.fixture.first-mate.ids".into(),
        format!("{OLD_CLAIM} {OLD_REQUEST}\nunused\n").as_bytes(),
    );
    let expired = hosting()
        .await
        .unwrap()
        .recover_published("first-mate", OLD_CLAIM, OLD_REQUEST)
        .await
        .err()
        .unwrap();
    assert!(matches!(
        expired,
        Outcome::Closed {
            state: RequestState::Expired,
            receipt: None,
            ..
        }
    ));
    duplicate().await;
    assert_eq!(
        hosting()
            .await
            .unwrap()
            .finalize_expired_exit("first-mate", OLD_CLAIM, &approval)
            .await,
        Outcome::Changed
    );
    duplicate().await;
    let decided = hosting()
        .await
        .unwrap()
        .finalize_expired_exit("first-mate", OLD_CLAIM, OLD_REQUEST)
        .await;
    assert!(matches!(
        decided,
        Outcome::Closed {
            state: RequestState::Expired,
            receipt: Some(_),
            ..
        }
    ));
    assert_eq!(direct.reconcile(OLD_REQUEST).await, decided);
    assert_eq!(direct.reconcile(&approval).await, receipt);
    assert_eq!(
        hosting().await.unwrap().reservation("first-mate").unwrap(),
        None
    );

    let next = direct
        .hosting()
        .await
        .unwrap()
        .launch("first-mate", "fixture", "synthetic", "new")
        .await
        .unwrap();
    assert_ne!(next.request(), key);
    assert!(matches!(resume().await, Err(Outcome::Unknown)));
    let replacement = next.request().to_owned();
    let (_, new_launch) = next.publish().await.unwrap();
    let replacement_guard = new_launch.never_spawned().unwrap();
    let replace = Decide {
        request: replacement,
        ..decide
    };
    assert!(
        owner
            .call(
                Call::of::<AuthorityDecide>(&replace)
                    .with_idempotency_key("replacement-after-resume")
            )
            .await
            .unwrap()
            .ok
    );
    assert!(matches!(
        replacement_guard.confirmed_exit().await,
        Outcome::Closed {
            state: RequestState::Allowed,
            ..
        }
    ));
    assert_eq!(direct.reconcile(&approval).await, receipt);
    assert!(matches!(resume().await, Err(Outcome::Changed)));

    let next = direct
        .hosting()
        .await
        .unwrap()
        .launch(
            "first-mate",
            "fixture",
            "synthetic",
            "pending after replacement",
        )
        .await
        .unwrap();
    assert_ne!(next.request(), key);
    drop(next);
    assert!(direct
        .hosting()
        .await
        .unwrap()
        .clear_unpublished("first-mate", &terminal)
        .await
        .is_err());
    outside(&observer, 'e').await;
    let card = app.outside().await.unwrap().pop().unwrap();
    let pending = second.present(card.request()).await.unwrap().ticket;
    drop(server);
    let offline = second.recover(&replacing).await.unwrap();
    assert_eq!(offline.outcome, &Outcome::Unknown);
    assert!(offline.ticket.is_none());
    assert_eq!(
        second.finish(pending, NativeButton::Decline).await,
        Err(Outcome::Changed)
    );
    assert!(second.outstanding().unwrap().contains(&replacing));
    assert_eq!(app.answer(card, Choice::Decline).await, Outcome::Offline);
    assert_eq!(app.reconcile(&id).await, Outcome::Unknown);
}

#[tokio::test]
#[ignore = "requires the sibling crew daemon built from the same source"]
async fn empty_ship_to_two_independent_session_bindings_and_an_engine_reply() {
    use marlotte_approvals::{
        enrollment::{Button, Review, Role},
        native::{NativeButton, Window},
    };
    use serde_json::json;
    use sha2::{Digest, Sha256};
    let dir = tempfile::Builder::new()
        .prefix("ma-")
        .tempdir_in("/tmp")
        .unwrap();
    let home = dir.path().join("fixture");
    let (_server, observer) = start_fixture(&dir, &home).await;
    let owner_at = |path: &std::path::Path| {
        EngineClient::at(path)
            .with_owner_token(std::fs::read_to_string(home.join("private/owner.token")).unwrap())
    };
    let state = dir.path().join("attempts");
    std::fs::create_dir(&state).unwrap();
    std::fs::set_permissions(&state, std::os::unix::fs::PermissionsExt::from_mode(0o700)).unwrap();
    let root = state.canonicalize().unwrap();
    Approvals::enroll(&root, "fixture").unwrap();
    let app = || Approvals::open(owner_at(&home), "fixture".into(), &root).unwrap();
    let mut clients = Vec::new();
    for role in [Role::FirstMate, Role::Engineer] {
        let client = app();
        if role == Role::Engineer {
            // Sever the socket after registration committed, before reading the response.
            let relay = dir.path().join("relay");
            std::fs::create_dir(&relay).unwrap();
            let lost = lose_reply(&relay, &observer, 4, 0);
            let via = Approvals::open(owner_at(&relay), "fixture".into(), &root).unwrap();
            let Review::Missing(prompt) = via.review_role(role).await.unwrap() else {
                panic!()
            };
            assert_eq!(prompt.finish(Button::Register).await, Err(Outcome::Unknown));
            lost.await.unwrap();
        } else {
            let Review::Missing(prompt) = client.review_role(role).await.unwrap() else {
                panic!()
            };
            prompt.finish(Button::Register).await.unwrap().unwrap();
        }
        let Review::Existing(row) = client.review_role(role).await.unwrap() else {
            panic!()
        };
        assert!(!row.has_holder && row.pending_claims == 0);
        let token = format!("synthetic-{}", role.name());
        let input = ClaimRole {
            scope: scope(),
            role: role.name().into(),
            provider: "fixture".into(),
            harness: "synthetic".into(),
            label: "same display name".into(),
            token_sha256: format!("{:x}", Sha256::digest(token.as_bytes())),
        };
        let claim = observer
            .call(
                Call::of::<CrewClaim>(&input)
                    .with_idempotency_key(format!("claim-{}", role.name())),
            )
            .await
            .unwrap()
            .into_result::<CrewClaim>()
            .unwrap();
        let pending = client.outside().await.unwrap();
        assert_eq!(pending.len(), 1);
        let request = pending[0].request();
        let mut window = Window::new(app());
        let prompt = window.present(request).await.unwrap();
        assert_eq!(prompt.claim.role().0, row.id);
        assert_eq!(prompt.code, Some(claim.code.as_str()));
        let ticket = prompt.ticket;
        let result = window
            .finish(ticket, NativeButton::CodesMatch)
            .await
            .unwrap()
            .unwrap();
        assert!(matches!(
            result,
            Outcome::Closed {
                state: RequestState::Allowed,
                ..
            }
        ));
        client.acknowledge(request, &result).await.unwrap();
        let Review::Existing(current) = client.review_role(role).await.unwrap() else {
            panic!()
        };
        assert!(current.has_holder && current.pending_claims == 0);
        clients.push(observer.clone().with_binding_token(token));
    }
    let [mate, engineer] = clients.as_slice() else {
        panic!()
    };
    // Discover by authenticated role and exact Voyage, before any message fetch.
    use marlotte_engine_client::bound_thread::{ThreadError, ThreadTarget};
    let voyage = mate
        .call(
            Call::new(
                "voyage.record",
                json!({
                    "voyage":"crew-test","kind":"voyage","level":"recorded",
                    "body":{"title":"Review","goal":"Exchange a request","status":"open"}
                }),
            )
            .with_idempotency_key("fixture-voyage"),
        )
        .await
        .unwrap();
    assert!(voyage.ok);
    let thread_scope = json!({"ship":"fixture","voyage":"crew-test"});
    let open = |key: &str| {
        Call::new("threads.open",json!({
        "with":[{"ship":"fixture","role":"engineer"}],"scope":thread_scope,"subject":"Review"
    })).with_idempotency_key(key)
    };
    let first = mate.call(open("first")).await.unwrap();
    let expected = first.result.unwrap()["thread"].as_str().unwrap().to_owned();
    let mut target = ThreadTarget {
        scope: serde_json::from_value(thread_scope.clone()).unwrap(),
        role: "first-mate".into(),
        peer: "engineer".into(),
        binding: first.receipt.caller.binding.unwrap(),
        epoch: first.receipt.caller.epoch.unwrap(),
        thread: None,
    };
    assert!(matches!(
        observer.bound_thread(target.clone()).await,
        Err(ThreadError::InvalidSession)
    ));
    assert!(matches!(
        engineer.bound_thread(target.clone()).await,
        Err(ThreadError::Unconfirmed)
    ));
    let route = mate.bound_thread(target.clone()).await.unwrap();
    assert_eq!(route.thread(), expected);
    let other = mate.call(open("second")).await.unwrap().result.unwrap()["thread"]
        .as_str()
        .unwrap()
        .to_owned();
    assert!(matches!(
        mate.bound_thread(target.clone()).await,
        Err(ThreadError::Ambiguous)
    ));
    // The original route stays pinned when a sibling thread is added.
    drop(route.listen(None).await.unwrap());
    target.thread = Some(expected);
    let route = mate.bound_thread(target).await.unwrap();
    assert_eq!(
        route.listing().await.unwrap().result.unwrap()["threads"]
            .as_array()
            .unwrap()
            .len(),
        1
    );
    let wrong = marlotte_engine_api::ReadThread {
        thread: other.clone(),
        ..Default::default()
    };
    assert!(matches!(
        route.read(wrong).await,
        Err(ThreadError::WrongThread)
    ));
    let post = |id: &str| {
        serde_json::from_value(json!({"thread":id,"kind":"message","body":"Review"})).unwrap()
    };
    assert!(matches!(
        route.post(post(&other), "work").await,
        Err(ThreadError::WrongThread)
    ));
    assert!(matches!(
        route.post(post(route.thread()), "").await,
        Err(ThreadError::InvalidKey)
    ));
    let sent = route.post(post(route.thread()), "work").await.unwrap();
    assert!(sent.ok);
    let recovery = marlotte_engine_api::ReadThread {
        thread: route.thread().into(),
        key: Some("work".into()),
        ..Default::default()
    };
    assert_eq!(
        route.read(recovery).await.unwrap().result.unwrap()["messages"][0]["message"],
        sent.result.unwrap()["message"]
    );

    use marlotte_engine_client::bound_thread::ThreadWake;
    let mut listener = route.listen(None).await.unwrap();
    let send = |thread: &str, key: &str| {
        Call::of::<marlotte_engine_api::ThreadsPost>(&post(thread)).with_idempotency_key(key)
    };
    assert!(engineer.call(send(&other, "sibling")).await.unwrap().ok);
    assert!(
        engineer
            .call(send(route.thread(), "selected"))
            .await
            .unwrap()
            .ok
    );
    let deadline = Duration::from_secs(3);
    // Both our own post and the sibling's post have sequence 1. Neither may wake us.
    assert_eq!(
        tokio::time::timeout(deadline, listener.next_hint())
            .await
            .unwrap()
            .unwrap(),
        ThreadWake::Posted(2)
    );
    let cursor = listener.cursor().unwrap();
    drop(listener);
    assert!(
        engineer
            .call(send(route.thread(), "while-away"))
            .await
            .unwrap()
            .ok
    );
    let mut resumed = route.listen(Some(cursor)).await.unwrap();
    assert_eq!(
        tokio::time::timeout(deadline, resumed.next_hint())
            .await
            .unwrap()
            .unwrap(),
        ThreadWake::Posted(3)
    );
    let sent_page = engineer
        .call(Call::new(
            "threads.read",
            json!({"thread":route.thread(),"key":"while-away"}),
        ))
        .await
        .unwrap();
    let state = &sent_page.result.unwrap()["messages"][0]["states"][0];
    assert!(state["party"].is_string());
    assert!(state.get("delivered_at").is_none() && state.get("read_at").is_none());

    let opened=mate.call(Call::new("threads.open",json!({"with":[{"ship":"fixture","role":"engineer"}],"scope":{"ship":"fixture"},"subject":"Fixture review"})).with_idempotency_key("open")).await.unwrap();
    let sender = opened.receipt.caller.binding.clone().unwrap();
    let thread = opened.result.unwrap()["thread"].clone();
    let sent = mate
        .call(
            Call::new(
                "threads.post",
                json!({"thread":thread,"kind":"request","body":"Review this change"}),
            )
            .with_idempotency_key("assignment"),
        )
        .await
        .unwrap();
    let id = sent.result.unwrap()["message"].clone();
    let read = || Call::new("threads.read", json!({"thread":thread}));
    let received = engineer.call(read()).await.unwrap();
    let recipient = received.receipt.caller.binding.clone().unwrap();
    assert_ne!(sender, recipient);
    let request = &received.result.unwrap()["messages"][0];
    assert_eq!(request["message"], id);
    assert_eq!(request["from_binding"], sender);
    assert_eq!(request["states"][0]["delivered_binding"], recipient);
    let reply = engineer
        .call(
            Call::new(
                "threads.post",
                json!({"thread":thread,"kind":"message","reply_to":id,"body":"Review received"}),
            )
            .with_idempotency_key("reply"),
        )
        .await
        .unwrap();
    assert!(reply.ok);
    let messages = mate.call(read()).await.unwrap().result.unwrap();
    let ack = &messages["messages"][1];
    assert_eq!(ack["reply_to"], id);
    assert_eq!(ack["from_binding"], recipient);
    assert_eq!(ack["message"], reply.result.unwrap()["message"]);

    // Keep the listener open while the owner replaces this exact holder.
    // A later fetch must not silently switch the old route to the successor.
    let code = outside(&observer, 'a').await;
    let active = app();
    let waiting = active.outside().await.unwrap();
    assert_eq!(waiting.len(), 1);
    let request = waiting[0].request();
    let mut window = Window::new(app());
    let prompt = window.present(request).await.unwrap();
    assert_eq!(prompt.code, Some(code.as_str()));
    assert_eq!(prompt.claim.holder(), Some(sender.as_str()));
    let ticket = prompt.ticket;
    let outcome = window
        .finish(ticket, NativeButton::CodesMatch)
        .await
        .unwrap()
        .unwrap();
    assert!(matches!(
        outcome,
        Outcome::Closed {
            state: RequestState::Allowed,
            ..
        }
    ));
    active.acknowledge(request, &outcome).await.unwrap();
    assert_eq!(
        tokio::time::timeout(deadline, resumed.next_hint())
            .await
            .unwrap(),
        Err(ThreadError::InvalidSession)
    );
    assert_eq!(resumed.next_hint().await, Err(ThreadError::InvalidSession));
    // Neither a fresh connection nor an old event cursor authorizes reuse.
    for point in [None, Some(cursor)] {
        assert!(matches!(
            route.listen(point).await,
            Err(ThreadError::InvalidSession)
        ));
    }
    let refused = route
        .read(marlotte_engine_api::ReadThread {
            thread: route.thread().into(),
            ..Default::default()
        })
        .await
        .unwrap();
    assert!(!refused.ok);
    assert_eq!(json!(refused.error)["reason"], "binding_ended");
}

#[tokio::test]
#[ignore = "requires the sibling crew daemon built from the same source"]
async fn native_sessions_own_their_decisions_until_stop() {
    use marlotte_approvals::{
        enrollment::{Button as Add, Review, Role},
        hosted::{
            decision::Button,
            session::{Session, Start},
        },
    };
    use marlotte_engine_api::{CrewRoles, ListRoles};
    use std::{os::unix::process::CommandExt, sync::Arc};
    let dir = tempfile::Builder::new()
        .prefix("ma-")
        .tempdir_in("/tmp")
        .unwrap();
    let home = dir.path().join("fixture");
    let (_daemon, observer) = start_fixture(&dir, &home).await;
    let owner = EngineClient::at(home.canonicalize().unwrap())
        .with_owner_token(std::fs::read_to_string(home.join("private/owner.token")).unwrap());
    let state = tempfile::Builder::new().tempdir_in(dir.path()).unwrap();
    let root = state.path().canonicalize().unwrap();
    std::fs::set_permissions(&root, std::os::unix::fs::PermissionsExt::from_mode(0o700)).unwrap();
    Approvals::enroll(&root, "fixture").unwrap();
    let app = Arc::new(Approvals::open(owner, "fixture".into(), &root).unwrap());
    for role in [Role::FirstMate, Role::Engineer] {
        let Review::Missing(card) = app.review_role(role).await.unwrap() else {
            panic!()
        };
        card.finish(Add::Register).await.unwrap().unwrap();
    }
    let launch = |role: Role| {
        Session::prepare(
            app.clone(),
            role.name().into(),
            Start::Fresh {
                provider: "fixture".into(),
                harness: "synthetic".into(),
                label: "same".into(),
            },
        )
    };
    let child = || {
        Command::new("/bin/cat")
            .env_clear()
            .process_group(0)
            .stdin(Stdio::piped())
            .stdout(Stdio::null())
            .spawn()
            .unwrap()
    };
    let end = |mut c: Child| {
        drop(c.stdin.take());
        assert!(c.wait().unwrap().success());
    };
    // Poll exactly once, then leave the result uncollected while the worker publishes.
    async fn wait_for_reply<F: std::future::Future>(f: &mut std::pin::Pin<Box<F>>) {
        // Keep the receiver unpolled after the worker signals readiness.
        struct Signal(tokio::sync::Notify);
        impl std::task::Wake for Signal {
            fn wake(self: Arc<Self>) {
                self.0.notify_one();
            }
        }
        let signal = Arc::new(Signal(tokio::sync::Notify::new()));
        let waker = std::task::Waker::from(signal.clone());
        assert!(f
            .as_mut()
            .poll(&mut std::task::Context::from_waker(&waker))
            .is_pending());
        tokio::time::timeout(Duration::from_secs(4), signal.0.notified())
            .await
            .unwrap();
    }
    let mut abandoned = Box::pin(launch(Role::Engineer));
    wait_for_reply(&mut abandoned).await;
    let hosting = app.hosting().await.unwrap();
    let hosting = &hosting;
    let slot = |present: bool| async move {
        tokio::time::timeout(Duration::from_secs(4), async {
            loop {
                let row = hosting.reservation("engineer").unwrap();
                if row.is_some() == present {
                    break row;
                }
                tokio::task::yield_now().await;
            }
        })
        .await
        .unwrap()
    };
    let (_, lost) = slot(true).await.unwrap();
    drop(abandoned);
    slot(false).await;
    assert!(matches!(
        app.reconcile(&lost).await,
        Outcome::Closed {
            state: RequestState::Withdrawn,
            ..
        }
    ));

    // Exchange the published file for a byte-identical private copy after
    // registration. Restoring the original cannot reactivate a failed gate.
    let swapped = launch(Role::Engineer).await.unwrap();
    let c = child();
    swapped.record_process(Some(c.id())).await.unwrap();
    let file = home
        .join("bindings")
        .join(format!("{}.token", swapped.claim()));
    let held = file.with_extension("held");
    std::fs::rename(&file, &held).unwrap();
    std::fs::copy(&held, &file).unwrap();
    assert_eq!(swapped.activate(), Err(Outcome::Storage));
    std::fs::rename(&held, &file).unwrap();
    assert_eq!(swapped.activate(), Err(Outcome::Changed));
    assert!(swapped.present().await.is_err());
    end(c);
    assert!(matches!(
        swapped.confirmed_exit().await,
        Outcome::Closed {
            state: RequestState::Withdrawn,
            ..
        }
    ));

    // A lost registration acknowledgement must not let a live child activate,
    // and must not abandon the process guard needed to settle its exit.
    let pending = launch(Role::Engineer).await.unwrap();
    let c = child();
    let mut recording = Box::pin(pending.record_process(Some(c.id())));
    wait_for_reply(&mut recording).await;
    drop(recording);
    assert!(pending.activate().is_err());
    assert!(pending.present().await.is_err());
    pending.invalidate();
    end(c);
    assert!(matches!(
        pending.confirmed_exit().await,
        Outcome::Closed {
            state: RequestState::Withdrawn,
            ..
        }
    ));

    // Also drop the receiver before the worker can send its acknowledgement.
    let early = launch(Role::Engineer).await.unwrap();
    let mut cancelled = Box::pin(early.record_process(None));
    std::future::poll_fn(|cx| {
        assert!(std::future::Future::poll(cancelled.as_mut(), cx).is_pending());
        std::task::Poll::Ready(())
    })
    .await;
    drop(cancelled);
    assert!(matches!(
        early.confirmed_exit().await,
        Outcome::Closed {
            state: RequestState::Withdrawn,
            ..
        }
    ));

    let unused = launch(Role::Engineer).await.unwrap();
    unused.invalidate();
    unused.record_process(None).await.unwrap();
    assert!(unused.activate().is_err());
    assert!(matches!(
        unused.confirmed_exit().await,
        Outcome::Closed {
            state: RequestState::Withdrawn,
            ..
        }
    ));

    let (first, second) = tokio::join!(launch(Role::FirstMate), launch(Role::Engineer));
    let (first, second) = (first.unwrap(), second.unwrap());
    assert_ne!(first.claim(), second.claim());
    assert!(first.activate().is_err());
    assert!(first.present().await.is_err());
    let (a, b) = (child(), child());
    first.record_process(Some(a.id())).await.unwrap();
    second.record_process(Some(b.id())).await.unwrap();
    first.activate().unwrap();
    second.activate().unwrap();
    assert!(first.activate().is_err());
    let old = first.present().await.unwrap();
    assert_eq!(old.facts()["preview"]["name"], "first-mate");
    assert!(first.present().await.is_err());
    assert!(first.record_process(Some(a.id())).await.is_err());
    let other = second.present().await.unwrap();
    assert_eq!(other.facts()["preview"]["name"], "engineer");
    first.invalidate();
    first.invalidate();
    end(a);
    let exit = tokio::time::timeout(Duration::from_secs(3), first.confirmed_exit())
        .await
        .unwrap();
    assert!(matches!(
        exit,
        Outcome::Closed {
            state: RequestState::Withdrawn,
            ..
        }
    ));
    assert_eq!(old.finish(Button::Bind).await, Err(Outcome::Changed));
    assert_eq!(other.finish(Button::Cancel).await.unwrap(), None);
    drop(second.present().await.unwrap());
    let approved = second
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
            receipt: Some(_),
            ..
        }
    ));
    let claim = second.claim().to_owned();
    let request = second.request().to_owned();
    app.acknowledge(&request, &approved).await.unwrap();
    second.invalidate();
    end(b);
    assert_eq!(second.confirmed_exit().await, approved);
    let roles = observer
        .call(Call::of::<CrewRoles>(&ListRoles {
            scope: Some(scope()),
            presets: None,
        }))
        .await
        .unwrap()
        .into_result::<CrewRoles>()
        .unwrap();
    let holder = roles
        .roles
        .into_iter()
        .find(|r| r.name == "engineer")
        .unwrap()
        .holder
        .unwrap();
    // A resumed launch has no approval prompt. It still verifies the
    // original private file when a second name appears after registration.
    let linked = Session::prepare(
        app.clone(),
        "engineer".into(),
        Start::Resume {
            claim: claim.clone(),
            request: request.clone(),
            holder: holder.clone(),
        },
    )
    .await
    .unwrap();
    let c = child();
    linked.record_process(Some(c.id())).await.unwrap();
    let alias = home.join("test-alias");
    std::fs::hard_link(home.join("bindings").join(format!("{claim}.token")), &alias).unwrap();
    assert_eq!(linked.activate(), Err(Outcome::Storage));
    std::fs::remove_file(alias).unwrap();
    assert_eq!(linked.activate(), Err(Outcome::Changed));
    end(c);
    assert_eq!(linked.confirmed_exit().await, approved);

    let resumed = Session::prepare(
        app,
        "engineer".into(),
        Start::Resume {
            claim,
            request,
            holder,
        },
    )
    .await
    .unwrap();
    let c = child();
    resumed.record_process(Some(c.id())).await.unwrap();
    resumed.activate().unwrap();
    assert!(resumed.present().await.is_err());
    resumed.invalidate();
    end(c);
    assert_eq!(resumed.confirmed_exit().await, approved);
}

mod hosted_threads;
