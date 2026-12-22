//! Disposable enrollments of a synthetic Ship, with the structure tests' stand-ins. The ignored
//! tests need the crew daemon built first from the same source, then --include-ignored.
use super::super::structure::tests::{
    daemon, replace_project, request, role, stand_in, Base, Daemon, SHIP, TOKEN,
};
use super::*;
use marlotte_engine_api::{Call, Reply};
use marlotte_engine_client::EngineClient;
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::{
    io::{Read, Write},
    os::unix::net::{UnixListener, UnixStream},
    path::PathBuf,
    sync::{Arc, Mutex},
};

fn roster() -> Value {
    json!({
        "ok": true,
        "result": { "roles": [
            { "role": { "kind": "role", "id": "cr_a", "title": "A" }, "ship": SHIP, "name": "a",
              "holder": { "binding": "bd_held", "epoch": 3, "provider": "codex", "harness": "cli",
                "label": "night \u{202e}watch", "since": "2026-12-21T00:00:00Z" },
              "claims": [{ "claim": "cl_waiting", "code": "CODE", "provider": "p", "harness": "h",
                "label": "l", "claimed_at": "2026-12-21T00:00:00Z" }] },
            { "role": { "kind": "role", "id": "cr_b", "title": "B" }, "ship": SHIP, "name": "b", "claims": [] },
        ]},
        "receipt": {
            "id": "rc_1", "op": "crew.roles", "v": 1, "at": "2026-12-21T00:00:00Z", "outcome": "ok",
            "owner_channel": "file",
            "caller": { "kind": "person", "id": "owner", "via": "socket", "authenticated": true },
        },
    })
}

/// The stand-in answers only a roster, so a release it was sent would be unknown.
fn enrolled(base: &Base) -> DesktopHost {
    base.host(base.client().with_owner_token(TOKEN))
}

fn state(release: &HolderRelease) -> String {
    json!(release)["state"].as_str().unwrap().to_owned()
}

#[tokio::test]
async fn a_review_shows_the_holder_and_never_the_binding() {
    let base = Base::new();
    let asked = stand_in(&base.home(), roster);
    let host = enrolled(&base);
    let held = json!(host.review_holder("cr_a").await.unwrap());
    let ticket = held["ticket"].as_str().unwrap();
    assert!(ticket.len() == 64 && ticket.bytes().all(|b| b.is_ascii_hexdigit()));
    let shown = json!({ "role": "cr_a", "name": "a", "title": "A", "ticket": ticket, "holder": {
        "provider": "codex", "harness": "cli", "label": "night \u{fffd}watch",
        "since": "2026-12-21T00:00:00Z",
    }});
    assert_eq!(held, shown);
    assert_eq!(
        asked.lock().unwrap()[0]["input"],
        json!({ "scope": { "ship": SHIP } })
    );

    let vacant = json!(host.review_holder("cr_b").await.unwrap());
    assert_eq!(vacant, json!({ "role": "cr_b", "name": "b", "title": "B" }));
}

#[tokio::test]
async fn a_ticket_is_good_once_and_only_while_it_is_the_latest() {
    let base = Base::new();
    let asked = stand_in(&base.home(), roster);
    let host = enrolled(&base);
    let refused = |ticket: String| {
        let host = &host;
        async move {
            let error = host.release_holder(&ticket).await.unwrap_err();
            assert_eq!(error, HolderError::NotReviewed);
            assert!(!format!("{error} {error:?}").contains(&ticket) || ticket.is_empty());
        }
    };
    let review = |role: &'static str| {
        let host = &host;
        async move { host.review_holder(role).await.unwrap().ticket }
    };
    refused(String::new()).await;

    // Used: the stand-in answers a release with a roster, which proves nothing.
    let used = review("cr_a").await.unwrap();
    assert_eq!(state(&host.release_holder(&used).await.unwrap()), "unknown");
    refused(used).await;

    // Replaced by a later review, also of a vacant role or one that fails.
    let first = review("cr_a").await.unwrap();
    let second = review("cr_a").await.unwrap();
    assert_ne!(first, second);
    refused(first).await;
    // Trying the wrong ticket used up the right one.
    refused(second).await;
    let third = review("cr_a").await.unwrap();
    assert_eq!(review("cr_b").await, None);
    refused(third).await;
    let fourth = review("cr_a").await.unwrap();
    assert!(host.review_holder("cr_none").await.is_err());
    refused(fourth).await;

    let sent = asked.lock().unwrap().clone();
    let releases: Vec<_> = sent.iter().filter(|c| c["op"] == "crew.release").collect();
    assert_eq!(releases.len(), 1);
    assert_eq!(releases[0]["input"]["binding"], "bd_held");
}

#[tokio::test]
async fn an_expired_ticket_sends_nothing_by_either_clock() {
    let base = Base::new();
    let asked = stand_in(&base.home(), roster);
    let host = enrolled(&base);
    let old = |review: &mut Review| review.at -= LIFE;
    let slept = |review: &mut Review| review.clock -= LIFE;
    let set_back = |review: &mut Review| review.clock += LIFE;
    for age in [
        &old as &dyn Fn(&mut Review),
        &slept as &dyn Fn(&mut Review),
        &set_back as &dyn Fn(&mut Review),
    ] {
        let ticket = host.review_holder("cr_a").await.unwrap().ticket.unwrap();
        age(host.review.lock().unwrap().as_mut().unwrap());
        let before = asked.lock().unwrap().len();
        let error = host.release_holder(&ticket).await.unwrap_err();
        assert_eq!(error, HolderError::NotReviewed);
        assert_eq!(asked.lock().unwrap().len(), before);
    }
}

#[tokio::test]
async fn an_enrollment_that_no_longer_holds_reviews_and_releases_nothing() {
    let lost = HolderError::Release(ReleaseError::Unavailable);
    // Lost before the review.
    let base = Base::new();
    let asked = stand_in(&base.home(), roster);
    let host = enrolled(&base);
    replace_project(base.0.path());
    assert_eq!(host.review_holder("cr_a").await.err(), Some(lost));
    assert!(asked.lock().unwrap().is_empty());

    // Lost between the review and the confirmation.
    let base = Base::new();
    let asked = stand_in(&base.home(), roster);
    let host = enrolled(&base);
    let ticket = host.review_holder("cr_a").await.unwrap().ticket.unwrap();
    replace_project(base.0.path());
    assert_eq!(host.release_holder(&ticket).await.err(), Some(lost));
    assert_eq!(asked.lock().unwrap().len(), 1);

    // Lost while a read is waiting: the review's own, then the confirmation's.
    for reads in [1, 2] {
        let base = Base::new();
        let root = base.0.path().to_owned();
        let count = Mutex::new(0);
        let asked = stand_in(&base.home(), move || {
            let mut count = count.lock().unwrap();
            *count += 1;
            if *count == reads {
                replace_project(&root);
            }
            roster()
        });
        let host = enrolled(&base);
        let review = host.review_holder("cr_a").await;
        if reads == 1 {
            assert_eq!(review.err(), Some(lost));
            assert!(host.review.lock().unwrap().is_none());
        } else {
            let ticket = review.unwrap().ticket.unwrap();
            assert_eq!(host.release_holder(&ticket).await.err(), Some(lost));
        }
        let asked = asked.lock().unwrap();
        assert_eq!(asked.len(), reads);
        assert!(asked.iter().all(|call| call["op"] == "crew.roles"));
    }
}

#[tokio::test]
async fn an_enrolled_client_that_is_not_the_owner_sends_nothing() {
    let base = Base::new();
    let asked = stand_in(&base.home(), roster);
    let host = base.host(base.client());
    let error = host.review_holder("cr_a").await.err();
    assert_eq!(error, Some(HolderError::Release(ReleaseError::NotOwner)));
    assert!(asked.lock().unwrap().is_empty());
}

/// What the relay does with a release.
enum Fate {
    Pass,
    LoseRequest,
    LoseReply,
}

/// A disposable Engine, and a relay on the enrolled socket that sees each call first.
struct Rig {
    _server: Daemon,
    base: Base,
    owner: EngineClient,
    engine: PathBuf,
    token: String,
    sent: Arc<Mutex<Vec<String>>>,
}

impl Rig {
    async fn new() -> Self {
        let base = Base::new();
        let engine = base.dir("engine");
        let (server, token) = daemon(&base, &engine).await;
        Self {
            _server: server,
            owner: EngineClient::at(&engine).with_owner_token(&token),
            base,
            engine,
            token,
            sent: Default::default(),
        }
    }

    fn host(&self, on_release: impl Fn() -> Fate + Send + 'static) -> DesktopHost {
        let listener = UnixListener::bind(self.base.home().join("fleet.sock")).unwrap();
        let (engine, sent) = (self.engine.clone(), self.sent.clone());
        std::thread::spawn(move || {
            for stream in listener.incoming() {
                let mut stream = stream.unwrap();
                let bytes = request(&mut stream);
                let body = bytes.windows(4).position(|w| w == b"\r\n\r\n").unwrap() + 4;
                let call: Value = serde_json::from_slice(&bytes[body..]).unwrap();
                let op = call["op"].as_str().unwrap().to_owned();
                let fate = if op == "crew.release" {
                    on_release()
                } else {
                    Fate::Pass
                };
                sent.lock().unwrap().push(op);
                if matches!(fate, Fate::LoseRequest) {
                    continue;
                }
                let mut to_engine = UnixStream::connect(engine.join("fleet.sock")).unwrap();
                to_engine.write_all(&bytes).unwrap();
                let mut answer = vec![0; 65536];
                let n = to_engine.read(&mut answer).unwrap();
                if matches!(fate, Fate::Pass) {
                    stream.write_all(&answer[..n]).unwrap();
                }
            }
        });
        self.base
            .host(self.base.client().with_owner_token(&self.token))
    }

    fn releases(&self) -> usize {
        let sent = self.sent.lock().unwrap();
        sent.iter().filter(|op| *op == "crew.release").count()
    }

    /// The binding that holds `role` now, asked of the Engine itself.
    async fn holder(&self, role: &str) -> Option<String> {
        let roles = ask(&self.owner, "crew.roles", json!({}), None).await;
        let roles = roles.result.unwrap()["roles"].clone();
        let mut roles = roles.as_array().unwrap().iter();
        let shown = roles.find(|shown| shown["role"]["id"] == role).unwrap();
        shown["holder"]["binding"].as_str().map(str::to_owned)
    }

    /// Whether the session with this token still has its access.
    async fn session(&self, token: &str) -> Reply {
        let session = EngineClient::at(&self.engine).with_binding_token(token);
        ask(&session, "crew.roles", json!({}), None).await
    }
}

async fn ask(client: &EngineClient, op: &str, input: Value, key: Option<&str>) -> Reply {
    let mut call = Call::new(op, input);
    if let Some(key) = key {
        call = call.with_idempotency_key(key);
    }
    client.call(call).await.unwrap()
}

/// Appoints a session that has `token`: it claims the role and the owner binds it.
async fn appoint(owner: &EngineClient, ship: &str, name: &str, token: &str) -> String {
    let input = json!({ "scope": { "ship": ship }, "role": name, "provider": "synthetic",
        "harness": "test", "label": format!("session {token}"),
        "token_sha256": format!("{:x}", Sha256::digest(token)) });
    let claim = ask(owner, "crew.claim", input, Some(&format!("claim-{token}"))).await;
    let claim = claim.result.unwrap_or_else(|| panic!("{:?}", claim.error));
    let input = json!({ "claim": claim["claim"], "code": claim["code"] });
    let bound = ask(owner, "crew.bind", input, Some(&format!("bind-{token}"))).await;
    let bound = bound.result.unwrap_or_else(|| panic!("{:?}", bound.error));
    bound["binding"].as_str().unwrap().to_owned()
}

#[tokio::test]
#[ignore = "requires the sibling crew daemon built from the same source"]
async fn releasing_a_holder_ends_its_access_and_no_other() {
    let rig = Rig::new().await;
    let mate = role(&rig.owner, SHIP, "first-mate").await;
    let engineer = role(&rig.owner, SHIP, "engineer").await;
    let foreign = role(&rig.owner, "other", "engineer").await;
    let held = appoint(&rig.owner, SHIP, "engineer", "tok-engineer").await;
    let mates = appoint(&rig.owner, SHIP, "first-mate", "tok-mate").await;
    let theirs = appoint(&rig.owner, "other", "engineer", "tok-other").await;
    let host = rig.host(|| Fate::Pass);

    let error = host.review_holder(&foreign).await.err();
    assert_eq!(error, Some(HolderError::Release(ReleaseError::NoSuchRole)));
    let review = host.review_holder(&engineer).await.unwrap();
    let words = json!(review).to_string();
    assert!(words.contains("session tok-engineer"));
    for secret in [&held, &mates, &rig.token] {
        assert!(!words.contains(secret.as_str()));
    }
    assert!(rig.session("tok-engineer").await.ok);

    let ticket = review.ticket.unwrap();
    let released = host.release_holder(&ticket).await.unwrap();
    assert_eq!(state(&released), "released");
    assert!(!json!(released).to_string().contains(&held));
    let refused = rig.session("tok-engineer").await.error.unwrap();
    assert_eq!(refused.details["reason"], "binding_ended");
    assert_eq!(rig.holder(&engineer).await, None);
    assert_eq!(rig.holder(&mate).await, Some(mates));
    assert_eq!(rig.holder(&foreign).await, Some(theirs));
    assert!(rig.session("tok-mate").await.ok && rig.session("tok-other").await.ok);
    let again = host.release_holder(&ticket).await.err();
    assert_eq!(again, Some(HolderError::NotReviewed));
    assert_eq!(rig.releases(), 1);

    // The role is vacant and can be filled again.
    assert!(host
        .review_holder(&engineer)
        .await
        .unwrap()
        .ticket
        .is_none());
    let next = appoint(&rig.owner, SHIP, "engineer", "tok-next").await;
    assert_eq!(rig.holder(&engineer).await, Some(next));
    assert!(host
        .review_holder(&engineer)
        .await
        .unwrap()
        .ticket
        .is_some());
}

#[tokio::test]
#[ignore = "requires the sibling crew daemon built from the same source"]
async fn a_replacement_is_never_released_by_the_old_review() {
    // Replaced between the review and the confirmation: nothing is sent.
    let rig = Rig::new().await;
    let engineer = role(&rig.owner, SHIP, "engineer").await;
    appoint(&rig.owner, SHIP, "engineer", "tok-old").await;
    let host = rig.host(|| Fate::Pass);
    let ticket = host.review_holder(&engineer).await.unwrap().ticket.unwrap();
    let new = appoint(&rig.owner, SHIP, "engineer", "tok-new").await;
    assert_eq!(
        state(&host.release_holder(&ticket).await.unwrap()),
        "changed"
    );
    assert_eq!(rig.releases(), 0);
    assert_eq!(rig.holder(&engineer).await, Some(new));
    assert!(rig.session("tok-new").await.ok);

    // Replaced after the last look, while the release is on its way: the Engine refuses it.
    let rig = Rig::new().await;
    let engineer = role(&rig.owner, SHIP, "engineer").await;
    appoint(&rig.owner, SHIP, "engineer", "tok-old").await;
    let owner = rig.owner.clone();
    let host = rig.host(move || {
        let runtime = tokio::runtime::Builder::new_current_thread()
            .enable_all()
            .build()
            .unwrap();
        runtime.block_on(appoint(&owner, SHIP, "engineer", "tok-new"));
        Fate::Pass
    });
    let ticket = host.review_holder(&engineer).await.unwrap().ticket.unwrap();
    assert_eq!(
        state(&host.release_holder(&ticket).await.unwrap()),
        "changed"
    );
    assert_eq!(rig.releases(), 1);
    assert!(rig.holder(&engineer).await.is_some());
    assert!(rig.session("tok-new").await.ok);
    assert!(!rig.session("tok-old").await.ok);
}

#[tokio::test]
#[ignore = "requires the sibling crew daemon built from the same source"]
async fn a_lost_result_is_unknown_and_a_fresh_review_tells_which() {
    for (reply_lost, still_held) in [(true, false), (false, true)] {
        let rig = Rig::new().await;
        let engineer = role(&rig.owner, SHIP, "engineer").await;
        appoint(&rig.owner, SHIP, "engineer", "tok-engineer").await;
        let host = rig.host(move || {
            if reply_lost {
                Fate::LoseReply
            } else {
                Fate::LoseRequest
            }
        });
        let ticket = host.review_holder(&engineer).await.unwrap().ticket.unwrap();
        assert_eq!(
            state(&host.release_holder(&ticket).await.unwrap()),
            "unknown"
        );
        assert!(host.release_holder(&ticket).await.is_err());
        assert_eq!(rig.releases(), 1, "it is not sent again by itself");
        let fresh = host.review_holder(&engineer).await.unwrap();
        assert_eq!(fresh.ticket.is_some(), still_held);
        assert_eq!(rig.session("tok-engineer").await.ok, still_held);
    }
}

#[tokio::test]
#[ignore = "requires the sibling crew daemon built from the same source"]
async fn a_release_already_sent_is_reported_after_enrollment_is_lost() {
    let rig = Rig::new().await;
    let engineer = role(&rig.owner, SHIP, "engineer").await;
    appoint(&rig.owner, SHIP, "engineer", "tok-engineer").await;
    let root = rig.base.0.path().to_owned();
    let host = rig.host(move || {
        replace_project(&root);
        Fate::Pass
    });
    let ticket = host.review_holder(&engineer).await.unwrap().ticket.unwrap();
    let released = host.release_holder(&ticket).await.unwrap();
    assert_eq!(state(&released), "released");
    assert!(host.verify().is_err());
    assert_eq!(rig.holder(&engineer).await, None);
}
