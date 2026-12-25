//! What the native comparison window sends for a claim made outside the app, and what it never
//! sends. A socket that is no Engine answers scripted rows and keeps every call it receives.
//! There is no daemon, credential, provider or session here.
//!
//!     RUSTFLAGS="--cfg crew_messaging" cargo test --offline --locked -p marlotte-approvals --test outside_window
//!
//! Without that cfg this file compiles to no tests. `claims.rs` covers the same window against
//! the real daemon.
#![allow(unexpected_cfgs)]
#![cfg(crew_messaging)]
use marlotte_approvals::enrollment::Role;
use marlotte_approvals::native::{NativeButton, Ticket, Window};
use marlotte_approvals::{Approvals, Choice, Outcome};
use marlotte_engine_api::{catalogue, EngineError, OpInfo, RequestState};
use marlotte_engine_client::EngineClient;
use serde_json::{json, Value};
use std::{
    collections::VecDeque,
    fs,
    future::Future,
    io::{Read, Write},
    os::unix::{
        fs::PermissionsExt,
        net::{UnixListener, UnixStream},
    },
    path::PathBuf,
    pin::pin,
    sync::{Arc, Mutex},
    task::{Context, Waker},
};

const SHIP: &str = "fixture";
const REQUEST: &str = "rq_01MACT9GYVKCJDC88FQSJQ7GS2";
const NEXT: &str = "rq_01MACT9GYVKCJDC88FQSJQ7GS3";
const CODE: &str = "ABCD-1234";
const CATALOGUE: &str = "catalogue.list";
const READ: &str = "authority.requests";
const BIND: &str = "crew.bind";
const DECIDE: &str = "authority.decide";

/// What the stand-in says to a catalogue read or a decision.
enum Said {
    Ok(Value),
    Refused,
    /// It takes the call and closes without a reply.
    Nothing,
}

struct Script {
    /// One page a read. The last page answers every later read.
    pages: VecDeque<Vec<Value>>,
    catalogue: Said,
    roster: Option<Value>,
    said: Said,
    asked: Vec<Value>,
}

struct Fixture {
    dir: tempfile::TempDir,
    script: Arc<Mutex<Script>>,
}

impl Fixture {
    fn new(pages: impl IntoIterator<Item = Vec<Value>>) -> Self {
        Self::saying(pages, Said::Ok(bound()))
    }

    fn saying(pages: impl IntoIterator<Item = Vec<Value>>, said: Said) -> Self {
        let dir = tempfile::Builder::new()
            .prefix("ma-window-")
            .permissions(std::fs::Permissions::from_mode(0o700))
            .tempdir_in("/private/tmp")
            .unwrap();
        fs::set_permissions(dir.path(), fs::Permissions::from_mode(0o700)).unwrap();
        let script = Arc::new(Mutex::new(Script {
            pages: pages.into_iter().collect(),
            roster: None,
            catalogue: Said::Ok(json!(catalogue())),
            said,
            asked: Vec::new(),
        }));
        let listener = UnixListener::bind(dir.path().join("fleet.sock")).unwrap();
        let answering = script.clone();
        std::thread::spawn(move || {
            for stream in listener.incoming() {
                answer(&mut stream.unwrap(), &answering);
            }
        });
        let fixture = Self { dir, script };
        Approvals::enroll(&fixture.root(), SHIP).unwrap();
        fixture
    }

    fn root(&self) -> PathBuf {
        self.dir.path().canonicalize().unwrap()
    }
    fn client(&self) -> Approvals {
        let root = self.root();
        Approvals::open(EngineClient::at(&root), SHIP.into(), &root).unwrap()
    }
    fn window(&self) -> Window {
        Window::new(self.client())
    }

    /// Every operation the stand-in was asked for, in order.
    fn ops(&self) -> Vec<String> {
        let script = self.script.lock().unwrap();
        let op = |call: &Value| call["op"].as_str().unwrap().to_owned();
        script.asked.iter().map(op).collect()
    }
    fn catalogue(&self, said: Said) {
        self.script.lock().unwrap().catalogue = said;
    }
    fn last(&self) -> Value {
        self.script.lock().unwrap().asked.last().unwrap().clone()
    }

    /// Only reads, each for this Ship alone, and no answer left to reconcile.
    fn sent_nothing(&self, reads: usize, case: &str) {
        assert_eq!(self.ops(), vec![READ; reads], "{case}");
        for call in &self.script.lock().unwrap().asked {
            assert_eq!(call["input"]["ship"], SHIP, "{case}");
        }
        assert!(self.window().outstanding().unwrap().is_empty(), "{case}");
    }
}

fn answer(stream: &mut UnixStream, script: &Mutex<Script>) {
    let mut bytes = Vec::new();
    let call: Value = loop {
        let mut more = [0; 4096];
        // A window dropped mid-call hangs up. A call cut short is never recorded as asked.
        let Ok(n @ 1..) = stream.read(&mut more) else {
            return;
        };
        bytes.extend_from_slice(&more[..n]);
        // The client sends one JSON body, so it is whole once it parses.
        let Some(at) = bytes.windows(4).position(|w| w == b"\r\n\r\n") else {
            continue;
        };
        if let Ok(call) = serde_json::from_slice(&bytes[at + 4..]) {
            break call;
        }
    };
    let mut script = script.lock().unwrap();
    script.asked.push(call.clone());
    let op = call["op"].as_str().unwrap();
    let reply = if op == "crew.roles" {
        assert_eq!(call["input"]["scope"], json!({"ship":SHIP}));
        reply(op, Ok(script.roster.clone().unwrap()))
    } else if op == READ {
        let page = if script.pages.len() > 1 {
            script.pages.pop_front().unwrap()
        } else {
            script.pages[0].clone()
        };
        reply(op, Ok(json!({ "as_of": "t", "requests": page })))
    } else {
        let said = if op == CATALOGUE {
            &script.catalogue
        } else {
            &script.said
        };
        match said {
            Said::Ok(result) => reply(op, Ok(result.clone())),
            Said::Refused => reply(op, Err(EngineError::refused("request_closed", "Closed."))),
            Said::Nothing => return,
        }
    };
    drop(script);
    let body = reply.to_string();
    let _ = write!(
        stream,
        "HTTP/1.1 200 OK\r\ncontent-length: {}\r\n\r\n{body}",
        body.len()
    );
}

fn reply(op: &str, result: Result<Value, EngineError>) -> Value {
    let outcome = result.as_ref().map_or_else(|e| e.code.as_str(), |_| "ok");
    let mut reply = json!({
        "ok": result.is_ok(),
        "receipt": {
            "id": "rc_1", "op": op, "v": 1, "at": "2026-12-21T00:00:00Z", "outcome": outcome,
            "owner_channel": "file",
            "caller": { "kind": "person", "id": "owner", "via": "socket", "authenticated": true },
        },
    });
    match result {
        Ok(result) => reply["result"] = result,
        Err(error) => reply["error"] = serde_json::to_value(error).unwrap(),
    }
    reply
}

/// A vacant role claimed by a session the app did not start.
fn row() -> Value {
    json!({
        "request": REQUEST, "ship": SHIP, "kind": "bind", "state": "pending",
        "role": { "kind": "role", "id": "cr_mate", "title": "First mate" },
        "created_at": "2026-12-21T00:00:00Z", "capability": "crew.bind",
        "claim": "cl_first", "code": CODE, "epoch": 0,
        "session": { "provider": "fixture", "harness": "synthetic", "label": "local test" },
        "facts": { "hosted": false, "vacant": true, "preview": {
            "version": 1, "role": "cr_mate", "ship": SHIP, "name": "first-mate", "rules": [],
        }},
    })
}

/// `row()` with each JSON pointer set to a value.
fn with(changes: &[(&str, Value)]) -> Value {
    let mut row = row();
    for (pointer, value) in changes {
        let (parent, field) = pointer.rsplit_once('/').unwrap();
        row.pointer_mut(parent).unwrap()[field] = value.clone();
    }
    row
}

fn bound() -> Value {
    json!({ "binding": "bd_new", "epoch": 1 })
}

fn allowed() -> Outcome {
    Outcome::Closed {
        request: REQUEST.into(),
        state: RequestState::Allowed,
        receipt: Some("rc_1".into()),
    }
}

async fn ticket(window: &mut Window) -> Ticket {
    window.present(REQUEST).await.unwrap().ticket
}

#[tokio::test]
async fn one_explicit_acceptance_binds_the_claim_shown_exactly_once() {
    let fixture = Fixture::new([vec![row()]]);
    let mut window = fixture.window();
    let prompt = window.present(REQUEST).await.unwrap();
    assert_eq!((prompt.ship, prompt.code), (SHIP, Some(CODE)));
    assert_eq!(prompt.claim.role(), ("cr_mate", "First mate"));
    assert_eq!(
        prompt.claim.labels(),
        ("fixture", "synthetic", "local test")
    );
    assert_eq!(prompt.claim.holder(), None);
    let ticket = prompt.ticket;
    fixture.sent_nothing(1, "showing a claim only reads");

    let closed = window.finish(ticket, NativeButton::CodesMatch).await;
    assert_eq!(closed, Ok(Some(allowed())));
    assert_eq!(fixture.ops(), [READ, READ, BIND]);
    let sent = fixture.last();
    assert_eq!(sent["input"], json!({ "claim": "cl_first", "code": CODE }));
    assert_eq!(sent["idempotency_key"], format!("owner-card-{REQUEST}"));

    // The same press again, and the same request selected again.
    let again = window.finish(ticket, NativeButton::CodesMatch).await;
    assert_eq!(again, Err(Outcome::Changed));
    assert_eq!(window.present(REQUEST).await.err(), Some(Outcome::Changed));
    assert_eq!(fixture.ops(), [READ, READ, BIND, READ]);
}

#[tokio::test]
async fn two_windows_accepting_one_claim_bind_it_once() {
    let fixture = Fixture::new([vec![row()]]);
    let (mut one, mut two) = (fixture.window(), fixture.window());
    let (first, second) = (ticket(&mut one).await, ticket(&mut two).await);
    let (left, right) = tokio::join!(
        one.finish(first, NativeButton::CodesMatch),
        two.finish(second, NativeButton::CodesMatch)
    );
    let (left, right) = (left.unwrap().unwrap(), right.unwrap().unwrap());
    assert!(
        [(&left, &right), (&right, &left)].contains(&(&allowed(), &Outcome::Unknown)),
        "{left:?} {right:?}"
    );
    let binds = fixture.ops().iter().filter(|op| *op == BIND).count();
    assert_eq!(binds, 1);
}

#[tokio::test]
async fn cancelling_or_closing_sends_nothing() {
    let fixture = Fixture::new([vec![row()]]);
    let mut window = fixture.window();
    let cancelled = ticket(&mut window).await;
    let result = window.finish(cancelled, NativeButton::Cancel).await;
    assert_eq!(result, Ok(None));
    let closed = ticket(&mut window).await;
    window.dismiss();
    let replaced = ticket(&mut window).await;
    let mut other = fixture.window();
    let elsewhere = ticket(&mut other).await;
    ticket(&mut window).await;
    for old in [cancelled, closed, replaced, elsewhere] {
        for button in [NativeButton::CodesMatch, NativeButton::Decline] {
            assert_eq!(window.finish(old, button).await, Err(Outcome::Changed));
        }
    }
    fixture.sent_nothing(5, "five presentations");
}

/// The prompt still on screen must die with its window, and with a newer read that fails.
#[tokio::test]
async fn a_prompt_no_longer_shown_cannot_be_accepted() {
    let fixture = Fixture::new([vec![row()], vec![row()], vec![]]);
    let mut window = fixture.window();
    let closed = ticket(&mut window).await;
    window.dismiss();
    let result = window.finish(closed, NativeButton::CodesMatch).await;
    assert_eq!(result, Err(Outcome::Changed));

    let shown = ticket(&mut window).await;
    assert_eq!(window.present(REQUEST).await.err(), Some(Outcome::Changed));
    let result = window.finish(shown, NativeButton::CodesMatch).await;
    assert_eq!(result, Err(Outcome::Changed));
    fixture.sent_nothing(3, "the claim was gone at the third read");
}

#[tokio::test]
async fn a_claim_that_is_not_this_ships_pending_outside_claim_is_never_shown() {
    let cases = [
        // Rows no reply for this Ship may hold. The whole read is distrusted.
        (
            "another Ship",
            vec![with(&[("/ship", json!("other"))])],
            Outcome::Offline,
        ),
        (
            "another Ship beside it",
            vec![
                row(),
                with(&[("/request", json!(NEXT)), ("/ship", json!("other"))]),
            ],
            Outcome::Offline,
        ),
        (
            "already expired",
            vec![with(&[("/state", json!("expired"))])],
            Outcome::Offline,
        ),
        // Rows this window does not answer for.
        ("gone", vec![], Outcome::Changed),
        (
            "replaced by a newer claim",
            vec![with(&[("/request", json!(NEXT))])],
            Outcome::Changed,
        ),
        ("listed twice", vec![row(), row()], Outcome::Changed),
        (
            "started by the app",
            vec![with(&[("/facts/hosted", json!(true))])],
            Outcome::Changed,
        ),
        (
            "holder and vacancy disagree",
            vec![with(&[("/binding", json!("bd_old"))])],
            Outcome::Changed,
        ),
        (
            "no code",
            vec![with(&[("/code", Value::Null)])],
            Outcome::Changed,
        ),
    ];
    for (case, page, expected) in cases {
        let fixture = Fixture::new([page]);
        let mut window = fixture.window();
        assert_eq!(
            window.present(REQUEST).await.err(),
            Some(expected),
            "{case}"
        );
        fixture.sent_nothing(1, case);
    }
}

#[tokio::test]
async fn a_claim_that_changes_after_it_is_shown_is_not_answered() {
    let cases = [
        (
            "another Ship",
            vec![with(&[("/ship", json!("other"))])],
            Outcome::Offline,
        ),
        (
            "another role",
            vec![with(&[
                ("/role/id", json!("cr_engineer")),
                ("/facts/preview/role", json!("cr_engineer")),
            ])],
            Outcome::Changed,
        ),
        (
            "another claim",
            vec![with(&[("/claim", json!("cl_second"))])],
            Outcome::Changed,
        ),
        (
            "another code",
            vec![with(&[("/code", json!("ABCD-1235"))])],
            Outcome::Changed,
        ),
        (
            "another session",
            vec![with(&[("/session/label", json!("elsewhere"))])],
            Outcome::Changed,
        ),
        (
            "a holder arrived",
            vec![with(&[
                ("/binding", json!("bd_old")),
                ("/epoch", json!(1)),
                ("/facts/vacant", json!(false)),
            ])],
            Outcome::Changed,
        ),
        (
            "expired by a newer claim",
            vec![
                with(&[("/state", json!("superseded"))]),
                with(&[("/request", json!(NEXT)), ("/claim", json!("cl_second"))]),
            ],
            Outcome::Changed,
        ),
        (
            "expired",
            vec![with(&[("/state", json!("expired"))])],
            Outcome::Changed,
        ),
        (
            "allowed elsewhere",
            vec![with(&[("/state", json!("allowed"))])],
            Outcome::Changed,
        ),
        ("gone", vec![], Outcome::Unknown),
        ("listed twice", vec![row(), row()], Outcome::Unknown),
    ];
    for (case, page, expected) in cases {
        for decline in [false, true] {
            let fixture = Fixture::new([vec![row()], page.clone()]);
            let mut window = fixture.window();
            let ticket = ticket(&mut window).await;
            let button = if decline {
                NativeButton::Decline
            } else {
                NativeButton::CodesMatch
            };
            let result = window.finish(ticket, button).await;
            assert_eq!(result.unwrap().as_ref(), Some(&expected), "{case}");
            fixture.sent_nothing(2, case);
        }
    }
}

#[tokio::test]
async fn a_claim_whose_facts_or_code_cannot_be_trusted_offers_no_acceptance() {
    let held = json!([{
        "id": "au_1", "capability": "voyage.read", "scope": "ship:fixture", "mode": "automatic",
        "source": "migrated", "held": true, "expired": false, "known": true, "delegable": false,
    }]);
    let cases = [
        ("role", with(&[("/facts/preview/role", json!("cr_other"))])),
        ("Ship", with(&[("/facts/preview/ship", json!("other"))])),
        ("version", with(&[("/facts/preview/version", json!(2))])),
        ("no preview", with(&[("/facts/preview", Value::Null)])),
        ("held rule", with(&[("/facts/preview/rules", held)])),
        ("short code", with(&[("/code", json!("ABCD-123"))])),
        ("other code form", with(&[("/code", json!("abcd1234"))])),
        ("not a code", with(&[("/code", json!("ABCD-12G4"))])),
    ];
    for (case, row) in cases {
        let fixture = Fixture::new([vec![row]]);
        let mut window = fixture.window();
        let prompt = window.present(REQUEST).await.unwrap();
        assert_eq!(prompt.code, None, "{case}");
        let ticket = prompt.ticket;
        let result = window.finish(ticket, NativeButton::CodesMatch).await;
        assert_eq!(result, Err(Outcome::ReviewRequired), "{case}");
        fixture.sent_nothing(1, case);
    }
}

/// The window has no button for a mismatch and takes no typed code. A person who sees two
/// different codes declines, or cancels as above. `CodeMismatch` comes only from `answer`.
#[tokio::test]
async fn a_code_mismatch_never_binds() {
    let declined = json!({ "request": REQUEST, "state": "declined" });
    let fixture = Fixture::saying([vec![row()]], Said::Ok(declined));
    for code in ["ABCD-1235", "ABCD-123", ""] {
        let app = fixture.client();
        let claim = app.outside().await.unwrap().pop().unwrap();
        let outcome = app.answer(claim, Choice::Compare(code.into())).await;
        assert_eq!(outcome, Outcome::CodeMismatch);
    }
    fixture.sent_nothing(3, "three codes that differ from the one shown");

    let mut window = fixture.window();
    let ticket = ticket(&mut window).await;
    let result = window.finish(ticket, NativeButton::Decline).await;
    assert!(matches!(
        result,
        Ok(Some(Outcome::Closed {
            state: RequestState::Declined,
            ..
        }))
    ));
    assert_eq!(fixture.ops()[3..], [READ, READ, DECIDE]);
    let input = fixture.last()["input"].clone();
    assert_eq!(
        (&input["request"], &input["answer"]),
        (&json!(REQUEST), &json!("declined"))
    );
}

/// The window is not told which role the person meant to fill. It shows the claim's own role, so
/// a sound claim for another role is stopped only by the person reading it.
#[tokio::test]
async fn a_sound_claim_for_another_role_is_shown_as_that_role_and_can_be_accepted() {
    let engineer = with(&[
        ("/role/id", json!("cr_engineer")),
        ("/role/title", json!("Engineer")),
        ("/facts/preview/role", json!("cr_engineer")),
        ("/facts/preview/name", json!("engineer")),
    ]);
    let fixture = Fixture::new([vec![engineer]]);
    let mut window = fixture.window();
    let prompt = window.present(REQUEST).await.unwrap();
    assert_eq!(prompt.claim.role(), ("cr_engineer", "Engineer"));
    assert_eq!(prompt.code, Some(CODE));
    let cancelled = prompt.ticket;
    let result = window.finish(cancelled, NativeButton::Cancel).await;
    assert_eq!(result, Ok(None));
    fixture.sent_nothing(1, "the person read the role and cancelled");
    let accepted = ticket(&mut window).await;
    let result = window.finish(accepted, NativeButton::CodesMatch).await;
    assert_eq!(result, Ok(Some(allowed())));
}

/// `expires` is shown, not checked. The Engine owns the clock and refuses a claim past it.
#[tokio::test]
async fn an_engine_refusal_is_reported_and_leaves_nothing_to_reconcile() {
    let past = "2000-01-01T00:00:00Z";
    let late = with(&[("/not_after", json!(past))]);
    let fixture = Fixture::saying([vec![late]], Said::Refused);
    let mut window = fixture.window();
    let prompt = window.present(REQUEST).await.unwrap();
    assert_eq!(prompt.expires, Some(past));
    let ticket = prompt.ticket;
    let result = window.finish(ticket, NativeButton::CodesMatch).await;
    assert_eq!(result, Ok(Some(Outcome::Refused)));
    assert_eq!(fixture.ops(), [READ, READ, BIND]);
    assert!(window.outstanding().unwrap().is_empty());
}

#[tokio::test]
async fn an_unproven_bind_is_unknown_and_is_never_sent_again() {
    let cases = [
        ("lost reply", Said::Nothing),
        (
            "wrong epoch",
            Said::Ok(json!({ "binding": "bd_new", "epoch": 2 })),
        ),
        ("no binding", Said::Ok(json!({ "binding": "", "epoch": 1 }))),
        (
            "replaced a holder that was not shown",
            Said::Ok(json!({ "binding": "bd_new", "epoch": 1, "replaced": "bd_old" })),
        ),
    ];
    for (case, said) in cases {
        let fixture = Fixture::saying([vec![row()]], said);
        let mut window = fixture.window();
        let ticket = ticket(&mut window).await;
        let result = window.finish(ticket, NativeButton::CodesMatch).await;
        assert_eq!(result, Ok(Some(Outcome::Unknown)), "{case}");

        // A new window, as after a restart, can only read.
        let mut window = fixture.window();
        assert_eq!(window.outstanding().unwrap(), [REQUEST], "{case}");
        assert_eq!(
            window.present(REQUEST).await.err(),
            Some(Outcome::Changed),
            "{case}"
        );
        let recovery = window.recover(REQUEST).await.unwrap();
        assert_eq!(recovery.outcome, &Outcome::Unknown, "{case}");
        assert!(recovery.ticket.is_none(), "{case}");
        assert_eq!(fixture.ops(), [READ, READ, BIND, READ, READ], "{case}");
    }
}

/// `row()` as a claim for the Engineer.
fn engineer() -> Value {
    with(&[
        ("/role/id", json!("cr_engineer")),
        ("/role/title", json!("Engineer")),
        ("/facts/preview/role", json!("cr_engineer")),
        ("/facts/preview/name", json!("engineer")),
    ])
}

/// An older prompt must be dead: neither button sends anything.
async fn dead(window: &mut Window, old: Ticket, case: &str) {
    for button in [NativeButton::CodesMatch, NativeButton::Decline] {
        let result = window.finish(old, button).await;
        assert_eq!(result, Err(Outcome::Changed), "{case}");
    }
}

#[tokio::test]
async fn a_claim_for_the_selected_role_is_shown_and_binds_once() {
    let cases = [
        (Role::FirstMate, "cr_mate", row()),
        (Role::Engineer, "cr_engineer", engineer()),
    ];
    for (role, id, row) in cases {
        let fixture = Fixture::new([vec![row]]);
        let mut window = fixture.window();
        let prompt = window.present_for_role(role, id, REQUEST).await.unwrap();
        assert_eq!((prompt.ship, prompt.code), (SHIP, Some(CODE)));
        assert_eq!(prompt.claim.role(), (id, role.title()));
        let ticket = prompt.ticket;
        assert_eq!(fixture.ops(), [CATALOGUE, READ]);
        assert!(window.outstanding().unwrap().is_empty());

        let closed = window.finish(ticket, NativeButton::CodesMatch).await;
        assert_eq!(closed, Ok(Some(allowed())));
        dead(&mut window, ticket, id).await;
        assert_eq!(fixture.ops(), [CATALOGUE, READ, READ, BIND]);
        let sent = fixture.last();
        assert_eq!(sent["input"], json!({ "claim": "cl_first", "code": CODE }));
    }
}

#[tokio::test]
async fn a_claim_that_is_not_for_the_selected_role_is_never_shown() {
    let mate = Role::FirstMate;
    // The row and its preview agree on this ID, so only the ID's own form is wrong.
    let id = |id: &str| with(&[("/role/id", json!(id)), ("/facts/preview/role", json!(id))]);
    let set = |pointer: &str, value: Value| with(&[(pointer, value)]);
    let changed = Outcome::Changed;
    let review = Outcome::ReviewRequired;
    let cases = [
        (
            "claim for another role",
            mate,
            "cr_mate",
            engineer(),
            &changed,
        ),
        (
            "another role selected",
            Role::Engineer,
            "cr_mate",
            row(),
            &changed,
        ),
        ("another ID selected", mate, "cr_other", row(), &changed),
        ("no ID selected", mate, "", row(), &changed),
        ("ID in another case", mate, "CR_MATE", row(), &changed),
        ("not a role ID", mate, "bd_mate", id("bd_mate"), &changed),
        ("empty role ID", mate, "cr_", id("cr_"), &changed),
        (
            "not a role",
            mate,
            "cr_mate",
            set("/role/kind", json!("session")),
            &changed,
        ),
        (
            "another title",
            mate,
            "cr_mate",
            set("/role/title", json!("First Mate")),
            &changed,
        ),
        (
            "no title",
            mate,
            "cr_mate",
            set("/role/title", Value::Null),
            &changed,
        ),
        (
            "another request",
            mate,
            "cr_mate",
            set("/request", json!(NEXT)),
            &changed,
        ),
        (
            "another name",
            mate,
            "cr_mate",
            set("/facts/preview/name", json!("engineer")),
            &review,
        ),
        (
            "title as name",
            mate,
            "cr_mate",
            set("/facts/preview/name", json!("First mate")),
            &review,
        ),
        (
            "no preview",
            mate,
            "cr_mate",
            set("/facts/preview", Value::Null),
            &review,
        ),
        (
            "newer preview",
            mate,
            "cr_mate",
            set("/facts/preview/version", json!(2)),
            &review,
        ),
    ];
    for (case, role, id, claim, expected) in cases {
        let fixture = Fixture::new([vec![row()], vec![claim]]);
        let mut window = fixture.window();
        let old = ticket(&mut window).await;
        let result = window.present_for_role(role, id, REQUEST).await;
        assert_eq!(result.err().as_ref(), Some(expected), "{case}");
        dead(&mut window, old, case).await;
        assert_eq!(fixture.ops(), [READ, CATALOGUE, READ], "{case}");
        assert!(window.outstanding().unwrap().is_empty(), "{case}");
    }
}

/// The claim itself is sound here, so only the catalogue can refuse it. It is refused before
/// any request is read.
#[tokio::test]
async fn a_missing_or_incompatible_operation_shows_nothing() {
    type Break = fn(&mut Vec<OpInfo>, usize);
    let breaks: [(&str, Break); 7] = [
        ("missing", |ops, at| drop(ops.remove(at))),
        ("another version", |ops, at| ops[at].v += 1),
        ("another permission", |ops, at| {
            ops[at].permission = match ops[at].permission {
                Some(_) => None,
                None => catalogue().operations.iter().find_map(|op| op.permission),
            }
        }),
        ("mutating differs", |ops, at| ops[at].mutating ^= true),
        ("another input", |ops, at| ops[at].input_schema = json!({})),
        ("another result", |ops, at| {
            ops[at].result_schema = json!({})
        }),
        ("listed twice", |ops, at| ops.push(ops[at].clone())),
    ];
    let mut cases = vec![("nothing served".to_owned(), vec![])];
    for op in [READ, DECIDE, BIND] {
        for (what, change) in breaks {
            let mut ops = catalogue().operations;
            let at = ops.iter().position(|info| info.name == op).unwrap();
            change(&mut ops, at);
            assert_ne!(ops, catalogue().operations, "{op} {what}");
            cases.push((format!("{op} {what}"), ops));
        }
    }
    for (case, ops) in cases {
        let fixture = Fixture::new([vec![row()]]);
        fixture.catalogue(Said::Ok(json!({ "operations": ops })));
        let mut window = fixture.window();
        let old = ticket(&mut window).await;
        let result = window
            .present_for_role(Role::FirstMate, "cr_mate", REQUEST)
            .await;
        assert_eq!(result.err(), Some(Outcome::ReviewRequired), "{case}");
        dead(&mut window, old, &case).await;
        assert_eq!(fixture.ops(), [READ, CATALOGUE], "{case}");
        assert!(window.outstanding().unwrap().is_empty(), "{case}");
    }
}

#[tokio::test]
async fn a_lookup_that_fails_invalidates_the_prompt_already_shown() {
    let served = || Said::Ok(json!(catalogue()));
    let foreign = with(&[("/ship", json!("other"))]);
    let early: &[&str] = &[CATALOGUE, READ, CATALOGUE];
    let late: &[&str] = &[CATALOGUE, READ, CATALOGUE, READ];
    let cases = [
        (
            "catalogue refused",
            Said::Refused,
            vec![row()],
            Outcome::Refused,
            early,
        ),
        (
            "catalogue reply lost",
            Said::Nothing,
            vec![row()],
            Outcome::Offline,
            early,
        ),
        (
            "not a catalogue",
            Said::Ok(json!({})),
            vec![row()],
            Outcome::Offline,
            early,
        ),
        (
            "another Ship's claim",
            served(),
            vec![foreign],
            Outcome::Offline,
            late,
        ),
        ("claim gone", served(), vec![], Outcome::Changed, late),
        (
            "listed twice",
            served(),
            vec![row(), row()],
            Outcome::Changed,
            late,
        ),
    ];
    for (case, said, page, expected, ops) in cases {
        let fixture = Fixture::new([vec![row()], page]);
        let mut window = fixture.window();
        let select = (Role::FirstMate, "cr_mate");
        let shown = window.present_for_role(select.0, select.1, REQUEST).await;
        let old = shown.unwrap().ticket;
        fixture.catalogue(said);
        let result = window.present_for_role(select.0, select.1, REQUEST).await;
        assert_eq!(result.err(), Some(expected), "{case}");
        dead(&mut window, old, case).await;
        assert_eq!(fixture.ops(), ops, "{case}");
        assert!(window.outstanding().unwrap().is_empty(), "{case}");
    }
}

/// The host may drop a lookup it no longer needs. The prompt it was replacing stays dead.
#[tokio::test]
async fn an_interrupted_lookup_invalidates_the_prompt_already_shown() {
    let fixture = Fixture::new([vec![row()]]);
    let mut window = fixture.window();
    let old = ticket(&mut window).await;
    {
        // The stand-in cannot answer while the script is held.
        let _held = fixture.script.lock().unwrap();
        let mut lookup = pin!(window.present_for_role(Role::FirstMate, "cr_mate", REQUEST));
        let mut context = Context::from_waker(Waker::noop());
        assert!(lookup.as_mut().poll(&mut context).is_pending());
    }
    dead(&mut window, old, "interrupted").await;
    assert!(fixture.ops().iter().all(|op| op == READ || op == CATALOGUE));
    assert!(window.outstanding().unwrap().is_empty());
}

#[tokio::test]
async fn first_messaging_review_never_offers_a_broader_or_replacement_claim() {
    let thread = json!({"capability":"threads","scope":"ship:fixture","source":"default","new":true,
        "mode":"automatic","known":true,"held":false,"expired":false,"delegable":false});
    let deny = json!({"id":"au_deny","capability":"voyage.write","scope":"ship:fixture","source":"owner",
        "mode":"prohibited","known":true,"held":false,"expired":false,"delegable":false});
    let mut rules = vec![thread.clone(), deny];
    for cap in [
        "voyage.read",
        "voyage.close",
        "assignments.manage",
        "crew.bind",
        "crew.roles",
        "authority.delegate",
        "ship.settings",
        "app.settings",
        "external.merge",
        "external.release",
        "narrative.write",
    ] {
        let mut row = rules[1].clone();
        row["capability"] = json!(cap);
        row["id"] = json!(format!("au_{}", rules.len()));
        if cap == "app.settings" {
            row["scope"] = json!("app");
        }
        rules.push(row);
    }
    let mut engineering = engineer();
    engineering["facts"]["preview"]["rules"] = json!(&rules[..rules.len() - 1]);
    let fixture = Fixture::new([vec![engineering]]);
    let mut window = fixture.window();
    let prompt = window
        .present_first_messaging(Role::Engineer, "cr_engineer", REQUEST)
        .await
        .unwrap();
    assert_eq!(prompt.code, Some(CODE));
    window.dismiss();
    assert_eq!(fixture.ops(), [CATALOGUE, READ]);

    let good = with(&[("/facts/preview/rules", json!(rules))]);
    let fixture = Fixture::new([vec![good.clone()]]);
    let mut window = fixture.window();
    let prompt = window
        .present_first_messaging(Role::FirstMate, "cr_mate", REQUEST)
        .await
        .unwrap();
    assert_eq!(prompt.code, Some(CODE));
    let cancel_ticket = prompt.ticket;
    window
        .finish(cancel_ticket, NativeButton::Cancel)
        .await
        .unwrap();
    assert_eq!(fixture.ops(), [CATALOGUE, READ]);
    for (path, value) in [
        ("/epoch", json!(1)),
        ("/facts/preview/rules", json!([])),
        ("/facts/preview/rules", json!([thread])),
        ("/facts/preview/rules/2/id", json!("au_deny")),
        ("/facts/preview/rules/2/capability", json!("voyage.write")),
        ("/facts/preview/rules/1/scope", json!("app")),
        ("/facts/preview/rules/0/scope", json!("ship:other")),
        ("/facts/preview/rules/0/delegable", json!(true)),
        ("/facts/preview/rules/0/held", json!(true)),
        ("/facts/preview/rules/0/expired", json!(true)),
        ("/facts/preview/rules/1/mode", json!("automatic")),
        ("/facts/preview/rules/1/mode", json!("notify")),
        ("/facts/preview/rules/1/mode", json!("approval_required")),
    ] {
        let mut bad = good.clone();
        *bad.pointer_mut(path).unwrap() = value;
        let fixture = Fixture::new([vec![row()], vec![bad]]);
        let mut window = fixture.window();
        let old = ticket(&mut window).await;
        let result = window
            .present_first_messaging(Role::FirstMate, "cr_mate", REQUEST)
            .await;
        assert_eq!(result.err(), Some(Outcome::ReviewRequired), "{path}");
        dead(&mut window, old, path).await;
        assert_eq!(fixture.ops(), [READ, CATALOGUE, READ]);
    }
}

/// The Engine test supplies actual synthetic request rows. Only the comparison
/// code is replaced. The socket still scripts catalogue and receipt metadata.
#[tokio::test]
#[ignore = "run scripts/check-messaging-preview to supply Engine rows"]
async fn compare_engine_messaging_previews() {
    let rows: Vec<Value> =
        serde_json::from_str(&std::env::var("MARLOTTE_PREVIEW_ROWS").unwrap()).unwrap();
    let expected = [
        (Role::FirstMate, false),
        (Role::Engineer, false),
        (Role::FirstMate, true),
        (Role::Engineer, true),
        (Role::FirstMate, false),
    ];
    assert_eq!(rows.len(), expected.len());
    for (sample, (role, eligible)) in rows.iter().zip(expected) {
        let row = &sample["card"];
        let roster = &sample["roster"];
        assert_eq!(row["facts"]["preview"]["name"], role.name());
        use marlotte_approvals::native::Connection;
        let status = Fixture::new([vec![row.clone()]]);
        status.script.lock().unwrap().roster = Some(roster.clone());
        let (states, supported) = status.client().messaging_connections().await.unwrap();
        assert!(supported);
        let index = usize::from(role == Role::Engineer);
        if row["epoch"] == 0 {
            assert_eq!(
                states[index],
                if eligible {
                    Connection::Reviewable
                } else {
                    Connection::AutomaticVoyageWrites
                }
            );
            assert_eq!(status.ops(), [CATALOGUE, "crew.roles", READ]);
        } else {
            assert_eq!(states[index], Connection::Held);
            assert_eq!(status.ops(), [CATALOGUE, "crew.roles"]);
        }
        if row["epoch"] == 0 && !eligible {
            // Only a verified automatic default merits the specific explanation.
            for (key, value) in [
                ("mode", json!("approval_required")),
                ("scope", json!("ship:other")),
                ("held", json!(true)),
                ("expired", json!(true)),
                ("known", json!(false)),
            ] {
                let mut altered = row.clone();
                let write = altered["facts"]["preview"]["rules"]
                    .as_array_mut()
                    .unwrap()
                    .iter_mut()
                    .find(|rule| rule["capability"] == "voyage.write")
                    .unwrap();
                write[key] = value;
                let fixture = Fixture::new([vec![altered]]);
                fixture.script.lock().unwrap().roster = Some(roster.clone());
                let (states, _) = fixture.client().messaging_connections().await.unwrap();
                assert_eq!(states[index], Connection::Unverified, "{key}");
                assert_eq!(fixture.ops(), [CATALOGUE, "crew.roles", READ]);
            }
        }
        // A malformed request must not count as evidence of a policy refusal.
        // First prove that the same row is usable in the general role flow.
        let control = Fixture::new([vec![row.clone()]]);
        let mut ordinary = control.window();
        let prompt = ordinary
            .present_for_role(
                role,
                row["role"]["id"].as_str().unwrap(),
                row["request"].as_str().unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(prompt.code, Some(CODE));
        ordinary.dismiss();
        assert_eq!(control.ops(), [CATALOGUE, READ]);
        let fixture = Fixture::new([vec![row.clone()]]);
        let mut window = fixture.window();
        let result = window
            .present_first_messaging(
                role,
                row["role"]["id"].as_str().unwrap(),
                row["request"].as_str().unwrap(),
            )
            .await;
        if eligible {
            let prompt = result.unwrap();
            assert_eq!(prompt.code, Some(CODE));
            let ticket = prompt.ticket;
            window.finish(ticket, NativeButton::Cancel).await.unwrap();
        } else {
            assert!(matches!(result, Err(Outcome::ReviewRequired)));
        }
        assert_eq!(fixture.ops(), [CATALOGUE, READ]);
        fixture.script.lock().unwrap().roster = Some(roster.clone());
        let selected = window.pending_messaging(role).await;
        if eligible {
            let prompt = selected.unwrap();
            assert_eq!(prompt.claim.request(), row["request"].as_str().unwrap());
            assert_eq!(prompt.code, Some(CODE));
            window.dismiss();
        } else {
            assert!(matches!(selected, Err(Outcome::ReviewRequired)));
        }
        let mut ops = vec![CATALOGUE, READ, CATALOGUE, "crew.roles"];
        if row["epoch"] == 0 {
            ops.push(READ);
        }
        if eligible {
            // A stable roster should still allow exactly the displayed
            // claim through the scripted socket after explicit comparison.
            let stable = Fixture::new([vec![row.clone()]]);
            stable.script.lock().unwrap().roster = Some(roster.clone());
            let mut positive = stable.window();
            let ticket = positive.pending_messaging(role).await.unwrap().ticket;
            assert!(matches!(
                positive.finish(ticket, NativeButton::CodesMatch).await,
                Ok(Some(Outcome::Closed {
                    state: RequestState::Allowed,
                    ..
                }))
            ));
            dead(&mut positive, ticket, "already answered").await;
            assert_eq!(
                stable.ops(),
                [CATALOGUE, "crew.roles", READ, "crew.roles", READ, BIND]
            );
            assert_eq!(
                stable.last()["input"],
                json!({"claim":row["claim"],"code":CODE})
            );
            assert_eq!(
                stable.last()["idempotency_key"],
                format!("owner-card-{}", row["request"].as_str().unwrap())
            );

            // A second pending session may appear without changing the
            // original request. Do not act on the earlier sole selection.
            let ticket = window.pending_messaging(role).await.unwrap().ticket;
            let mut changed = roster.clone();
            let claims = changed["roles"]
                .as_array_mut()
                .unwrap()
                .iter_mut()
                .find(|r| r["name"] == role.name())
                .unwrap()["claims"]
                .as_array_mut()
                .unwrap();
            let mut extra = claims[0].clone();
            extra["claim"] = json!("cl_newcomer");
            claims.push(extra);
            fixture.script.lock().unwrap().roster = Some(changed);
            assert_eq!(
                window.finish(ticket, NativeButton::CodesMatch).await,
                Err(Outcome::Changed)
            );
            dead(&mut window, ticket, "competing session").await;
            ops.extend([CATALOGUE, "crew.roles", READ, "crew.roles"]);
        }
        assert_eq!(fixture.ops(), ops);
        assert!(window.outstanding().unwrap().is_empty());
    }
}

#[tokio::test]
async fn selecting_a_role_refuses_ambiguity_and_never_keeps_an_old_comparison() {
    let pending = json!({"claim":"cl_first","provider":"fixture","harness":"synthetic",
        "label":"local test","claimed_at":"2026-12-21T00:00:00Z","code":CODE});
    let entry = json!({"ship":SHIP,"name":"first-mate","role":row()["role"],"claims":[pending]});
    let mut second = pending.clone();
    second["claim"] = json!("cl_second");
    let mut duplicate = entry.clone();
    duplicate["role"]["id"] = json!("cr_other");
    duplicate["name"] = json!("engineer");
    duplicate["role"]["title"] = json!("Engineer");
    let mut competing = entry.clone();
    competing["claims"] = json!([pending, second]);
    let mut absent = entry.clone();
    absent["claims"] = json!([]);
    for (case, roles) in [
        ("missing", json!([])),
        ("no claim", json!([absent])),
        ("duplicate role", json!([entry, entry])),
        ("claim on two roles", json!([entry, duplicate])),
        ("competing", json!([competing])),
    ] {
        let fixture = Fixture::new([vec![row()]]);
        fixture.script.lock().unwrap().roster = Some(json!({"roles":roles}));
        let mut window = fixture.window();
        let old = ticket(&mut window).await;
        assert!(
            matches!(
                window.pending_messaging(Role::FirstMate).await,
                Err(Outcome::Changed)
            ),
            "{case}"
        );
        dead(&mut window, old, case).await;
        assert_eq!(fixture.ops(), [READ, CATALOGUE, "crew.roles"]);
    }
    for (case, rows) in [
        (
            "different claim",
            vec![with(&[("/claim", json!("cl_other"))])],
        ),
        (
            "different code",
            vec![with(&[("/code", json!("1234-ABCD"))])],
        ),
        (
            "different session",
            vec![with(&[("/session/label", json!("different"))])],
        ),
        ("other role", vec![engineer()]),
        ("missing request", vec![]),
        (
            "two requests",
            vec![row(), with(&[("/request", json!(NEXT))])],
        ),
        ("hosted", vec![with(&[("/facts/hosted", json!(true))])]),
    ] {
        let fixture = Fixture::new([vec![row()], rows]);
        fixture.script.lock().unwrap().roster = Some(json!({"roles":[entry]}));
        let mut window = fixture.window();
        let old = ticket(&mut window).await;
        assert!(
            matches!(
                window.pending_messaging(Role::FirstMate).await,
                Err(Outcome::Changed)
            ),
            "{case}"
        );
        dead(&mut window, old, case).await;
        assert_eq!(fixture.ops(), [READ, CATALOGUE, "crew.roles", READ]);
    }
}

#[tokio::test]
async fn connection_status_never_reads_requests_without_a_supported_single_candidate() {
    use marlotte_approvals::native::Connection::*;
    let mut entry = json!({"ship":SHIP,"name":"first-mate","role":row()["role"],"claims":[]});
    let fixture = Fixture::new([vec![row()]]);
    let client = fixture.client();
    let set =
        |entry: &Value| fixture.script.lock().unwrap().roster = Some(json!({"roles":[entry]}));
    set(&entry);
    assert_eq!(
        client.messaging_connections().await.unwrap(),
        ([Vacant, Missing], true)
    );
    let claim = json!({"claim":"cl_first","provider":"fixture","harness":"synthetic",
        "label":"local test","claimed_at":"2026-12-21T00:00:00Z","code":CODE});
    let mut second = claim.clone();
    second["claim"] = json!("cl_second");
    entry["claims"] = json!([claim, second]);
    set(&entry);
    assert_eq!(
        client.messaging_connections().await.unwrap(),
        ([Multiple, Missing], true)
    );
    let mut ops = catalogue().operations;
    ops.retain(|op| op.name != READ);
    fixture.catalogue(Said::Ok(json!({"operations":ops})));
    entry["claims"] = json!([claim]);
    set(&entry);
    assert_eq!(
        client.messaging_connections().await.unwrap(),
        ([Unverified, Missing], false)
    );
    assert_eq!(fixture.ops(), [CATALOGUE, "crew.roles"].repeat(3));
}
