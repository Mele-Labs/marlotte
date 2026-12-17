//! Offline crew v1 through the real dispatcher. See docs/crew/repeatable.md.
//! These callers represent resolved local tickets. No message is a work grant.
#![allow(unexpected_cfgs)]
#![cfg(voyage_offline)]

use marlotte_engine::api::{Call, Caller, CallerKind, ErrorCode, Grants, Reply, Via};
use marlotte_engine::{Engine, ManualClock};
use serde_json::{json, Value};
use std::sync::{Arc, Barrier};
use tempfile::TempDir;
use time::{macros::datetime, Duration};

fn owner() -> Caller {
    Caller::socket(CallerKind::Service, "owner", Some(501))
}

fn agent(alias: &str) -> Caller {
    Caller::socket(CallerKind::Agent, alias, Some(501))
}

fn call(db: &Engine, who: &Caller, op: &str, input: Value, key: &str) -> Reply {
    db.dispatch(
        Call {
            op: format!("crew.{op}"),
            v: Some(1),
            input,
            idempotency_key: (!key.is_empty()).then(|| key.to_owned()),
        },
        who,
    )
}

fn ok(reply: Reply) -> Value {
    assert!(reply.ok, "unexpected refusal: {:?}", reply.error);
    assert_eq!(reply.receipt.v, Some(1));
    reply.result.unwrap()
}

fn denied(reply: Reply) {
    assert!(
        !matches!(
            reply.error.as_ref().map(|e| e.code),
            Some(ErrorCode::Internal | ErrorCode::UnknownOp)
        ),
        "expected a policy refusal, got {:?}",
        reply.error
    );
    assert!(
        !reply.ok && reply.result.is_none(),
        "unexpected access: {:?}",
        reply.result
    );
}

fn members(db: &Engine, who: &Caller) -> Vec<Value> {
    ok(call(db, who, "list", json!({}), ""))["members"]
        .as_array()
        .unwrap()
        .clone()
}

fn snapshot(db: &Engine, who: &Caller) -> Value {
    ok(call(db, who, "inbox", json!({}), ""))
}

fn inbox(db: &Engine, who: &Caller) -> Vec<Value> {
    snapshot(db, who)["messages"].as_array().unwrap().clone()
}

fn member(scope: &str, role: &str, alias: &str, expected: u64) -> Value {
    json!({"scope":scope,"role":role,"provider":"codex","session":alias,
           "status":"available","epoch":expected})
}

fn direct(mut row: Value) -> Value {
    row["contact"] = json!("direct");
    row
}

fn register(db: &Engine, scope: &str, role: &str, alias: &str) {
    let result = ok(call(
        db,
        &owner(),
        "set",
        member(scope, role, alias, 0),
        alias,
    ));
    assert_eq!(result["member"], member(scope, role, alias, 1));
}

fn pair(db: &Engine) {
    register(db, "ship", "first-mate", "mate-one");
    register(db, "ship", "reviewer", "review-one");
}

fn note(epoch: u64) -> Value {
    json!({"scope":"ship","role":"reviewer","epoch":epoch,"body":"Review the plan"})
}

#[test]
fn only_local_owner_changes_members_and_cache_does_not_bypass_authority() {
    let dir = TempDir::new().unwrap();
    let db = Engine::open(dir.path()).unwrap();
    let input = member("ship", "first-mate", "mate-one", 0);
    let mut network = owner();
    network.via = Via::Network;
    let mut stripped = owner();
    stripped.grants = Grants::none();
    let set = |who: &Caller, key: &str| call(&db, who, "set", input.clone(), key);
    denied(set(&owner(), ""));
    for who in [
        &network,
        &stripped,
        &agent("owner"),
        &Caller::socket(CallerKind::Service, "other", None),
    ] {
        denied(set(who, "new"));
    }
    assert!(members(&db, &owner()).is_empty());
    let first = set(&owner(), "new");
    assert_eq!(first.receipt.id, set(&owner(), "new").receipt.id);
    ok(first);
    denied(set(&network, "new"));
    denied(set(&stripped, "new"));
    denied(set(&agent("mate-one"), "other"));
    denied(call(&db, &agent("unknown"), "list", json!({}), ""));
    assert_eq!(
        members(&db, &owner()),
        vec![direct(member("ship", "first-mate", "mate-one", 1))]
    );
}

#[test]
fn exact_recipient_only_across_reopen_and_provider_handoff() {
    let dir = TempDir::new().unwrap();
    let db = Engine::open(dir.path()).unwrap();
    pair(&db);
    let sender = agent("mate-one");
    let recipient = agent("review-one");
    let mut spoof = note(1);
    spoof["session"] = json!("review-one");
    denied(call(&db, &sender, "send", spoof, "spoof"));
    denied(call(&db, &sender, "send", note(0), "stale"));
    denied(call(&db, &sender, "send", note(1), ""));
    denied(call(&db, &owner(), "send", note(1), "owner"));
    assert!(inbox(&db, &recipient).is_empty());
    let sent = ok(call(&db, &sender, "send", note(1), "send-one"));
    let id = sent["id"].clone();
    assert!(!id.is_null());
    drop(db);
    let db = Engine::open(dir.path()).unwrap();
    assert_eq!(ok(call(&db, &sender, "send", note(1), "send-one")), sent);
    let mut changed = note(1);
    changed["body"] = json!("Changed");
    denied(call(&db, &sender, "send", changed, "send-one"));
    let expected = json!({"id":id,"scope":"ship","role":"reviewer","epoch":1,
                          "from":"first-mate","session":"mate-one","body":"Review the plan"});
    let ack = json!({"id":id});
    denied(call(&db, &owner(), "inbox", json!({}), ""));
    denied(call(
        &db,
        &sender,
        "inbox",
        json!({"session":"review-one"}),
        "",
    ));
    assert!(inbox(&db, &sender).is_empty());
    denied(call(&db, &sender, "ack", ack.clone(), "wrong"));
    denied(call(&db, &recipient, "ack", ack.clone(), ""));
    let mut next = member("ship", "reviewer", "review-two", 1);
    next["provider"] = json!("claude");
    denied(call(&db, &owner(), "set", next.clone(), "unread"));
    assert_eq!(inbox(&db, &recipient), vec![expected]);
    let acknowledged = ok(call(&db, &recipient, "ack", ack.clone(), "ack-one"));
    assert_eq!(acknowledged, ack);
    assert_eq!(
        ok(call(&db, &recipient, "ack", ack, "ack-one")),
        acknowledged
    );
    assert!(inbox(&db, &recipient).is_empty());
    let installed = ok(call(&db, &owner(), "set", next.clone(), "replace"));
    next["epoch"] = json!(2);
    assert_eq!(installed["member"], next);
    denied(call(&db, &recipient, "list", json!({}), ""));
    denied(call(&db, &recipient, "inbox", json!({}), ""));
    denied(call(
        &db,
        &owner(),
        "set",
        member("ship", "reviewer", "review-one", 2),
        "recycle",
    ));
    denied(call(&db, &sender, "send", note(1), "old-epoch"));
    let new_recipient = agent("review-two");
    assert!(inbox(&db, &new_recipient).is_empty());
    ok(call(&db, &sender, "send", note(2), "fresh"));
    assert_eq!(inbox(&db, &new_recipient).len(), 1);
}

#[test]
fn ship_homes_and_scope_boundaries_are_independent() {
    let dir = TempDir::new().unwrap();
    let a = Engine::open(dir.path().join("a")).unwrap();
    let b = Engine::open(dir.path().join("b")).unwrap();
    pair(&a);
    assert!(members(&b, &owner()).is_empty());
    register(&a, "mission:build", "reviewer", "mission-one");
    register(&a, "voyage:build", "reviewer", "voyage-one");
    let mission = agent("mission-one");
    denied(call(&a, &mission, "send", note(1), "cross-scope"));
    assert!(inbox(&a, &agent("review-one")).is_empty());
    denied(call(&b, &mission, "list", json!({}), ""));
    denied(call(
        &a,
        &owner(),
        "set",
        member("ship", "other", "mission-one", 0),
        "alias",
    ));
    assert_eq!(members(&a, &owner()).len(), 4);
    assert_eq!(
        members(&a, &mission),
        vec![direct(member(
            "mission:build",
            "reviewer",
            "mission-one",
            1
        ))]
    );
}

#[test]
fn presence_expires_without_silently_refreshing_a_ticket() {
    let dir = TempDir::new().unwrap();
    let clock = Arc::new(ManualClock::new(datetime!(2026-12-10 21:04:11 UTC)));
    let db = Engine::open_with_clock(dir.path(), clock.clone()).unwrap();
    pair(&db);
    clock.advance(Duration::seconds(299));
    assert!(members(&db, &owner())
        .iter()
        .all(|m| m["status"] == "available"));
    clock.advance(Duration::seconds(1));
    let before = members(&db, &owner());
    assert_eq!(before.len(), 2);
    assert!(before
        .iter()
        .all(|m| m["status"] == "unknown" && m["epoch"] == 1));
    denied(call(&db, &agent("mate-one"), "send", note(1), "expired"));
    // Replaying a retained success cannot renew presence.
    register(&db, "ship", "reviewer", "review-one");
    assert_eq!(before, members(&db, &owner()));
    ok(call(
        &db,
        &owner(),
        "set",
        member("ship", "first-mate", "mate-one", 1),
        "renew-sender",
    ));
    denied(call(
        &db,
        &agent("mate-one"),
        "send",
        note(1),
        "expired-target",
    ));
    ok(call(
        &db,
        &owner(),
        "set",
        member("ship", "reviewer", "review-one", 1),
        "renew-target",
    ));
    denied(call(
        &db,
        &agent("mate-one"),
        "send",
        note(1),
        "stale-target",
    ));
    ok(call(&db, &agent("mate-one"), "send", note(2), "renewed"));
}

#[test]
fn two_connections_cannot_both_replace_the_same_epoch() {
    let dir = TempDir::new().unwrap();
    let a = Engine::open(dir.path()).unwrap();
    let b = Engine::open(dir.path()).unwrap();
    register(&a, "ship", "reviewer", "review-one");
    let gate = Arc::new(Barrier::new(2));
    let threads = [(a, "review-two"), (b, "review-three")].map(|(db, alias)| {
        let gate = gate.clone();
        std::thread::spawn(move || {
            gate.wait();
            call(
                &db,
                &owner(),
                "set",
                member("ship", "reviewer", alias, 1),
                alias,
            )
        })
    });
    let replies = threads.map(|t| t.join().unwrap());
    let winners: Vec<_> = replies.iter().filter(|r| r.ok).collect();
    assert!(
        replies.iter().any(|r| r
            .error
            .as_ref()
            .is_some_and(|err| err.code == ErrorCode::StaleRevision)),
        "loser must report stale epoch"
    );
    assert_eq!(winners.len(), 1, "inspect stale-epoch serialization");
    let db = Engine::open(dir.path()).unwrap();
    let rows = members(&db, &owner());
    assert_eq!(rows.len(), 1);
    assert_eq!(rows[0]["epoch"], 2);
    assert_eq!(
        rows[0],
        direct(winners[0].result.as_ref().unwrap()["member"].clone())
    );
}

#[test]
fn observer_is_read_only_and_vacancy_cannot_receive() {
    let dir = TempDir::new().unwrap();
    let db = Engine::open(dir.path()).unwrap();
    let observer = Caller::socket(CallerKind::Service, "observer", Some(501));
    register(&db, "ship", "first-mate", "mate-one");
    let mut vacant = member("ship", "reviewer", "", 0);
    vacant["provider"] = json!("none");
    vacant["status"] = json!("vacant");
    denied(call(&db, &observer, "set", vacant.clone(), "observer"));
    ok(call(&db, &owner(), "set", vacant, "vacant"));
    denied(call(&db, &observer, "inbox", json!({}), ""));
    denied(call(&db, &observer, "send", note(1), "observe"));
    denied(call(&db, &agent("mate-one"), "send", note(1), "vacant"));
    let before = members(&db, &owner());
    assert_eq!(members(&db, &observer), before);
    for scope in ["mission:", "voyage:../ship", "ship:other", "mission:Upper"] {
        denied(call(
            &db,
            &owner(),
            "set",
            member(scope, "another", "second", 0),
            "bad-scope",
        ));
    }
    assert_eq!(members(&db, &owner()), before);
}

#[test]
fn paused_member_can_clear_existing_mail_without_accepting_new_work() {
    let dir = TempDir::new().unwrap();
    let db = Engine::open(dir.path()).unwrap();
    pair(&db);
    let sender = agent("mate-one");
    let recipient = agent("review-one");
    let mut body = note(1);
    body["body"] = json!("é".repeat(2049));
    denied(call(&db, &sender, "send", body.clone(), "large"));
    body["body"] = json!("é".repeat(2048));
    let sent = ok(call(&db, &sender, "send", body.clone(), "limit"));
    let mut pause = member("ship", "reviewer", "review-one", 1);
    pause["status"] = json!("paused");
    ok(call(&db, &owner(), "set", pause, "pause"));
    denied(call(&db, &sender, "send", note(2), "to-paused"));
    let mut reverse = note(1);
    reverse["role"] = json!("first-mate");
    denied(call(&db, &recipient, "send", reverse, "from-paused"));
    let messages = inbox(&db, &recipient);
    assert_eq!(messages.len(), 1);
    assert_eq!(messages[0]["body"], body["body"]);
    assert_eq!(messages[0]["epoch"], 1);
    ok(call(&db, &recipient, "ack", sent, "clear"));
    assert!(inbox(&db, &recipient).is_empty());
}

#[test]
fn concurrent_send_or_replacement_never_redirects_the_message() {
    let dir = TempDir::new().unwrap();
    let db = Engine::open(dir.path()).unwrap();
    pair(&db);
    let other = Engine::open(dir.path()).unwrap();
    let gate = Arc::new(Barrier::new(2));
    let ready = gate.clone();
    let send = std::thread::spawn(move || {
        ready.wait();
        call(&other, &agent("mate-one"), "send", note(1), "race-mail")
    });
    gate.wait();
    let replace = call(
        &db,
        &owner(),
        "set",
        member("ship", "reviewer", "review-two", 1),
        "new-ticket",
    );
    let sent = send.join().unwrap();
    assert_ne!(
        replace.ok, sent.ok,
        "check unread and stale epoch in the same transaction"
    );
    drop(db);
    let db = Engine::open(dir.path()).unwrap();
    if replace.ok {
        assert!(inbox(&db, &agent("review-two")).is_empty());
        denied(call(&db, &agent("review-one"), "inbox", json!({}), ""));
    } else {
        let messages = inbox(&db, &agent("review-one"));
        assert_eq!(messages.len(), 1);
        assert_eq!(messages[0]["id"], ok(sent)["id"]);
        denied(call(&db, &agent("review-two"), "inbox", json!({}), ""));
    }
}

#[test]
fn service_aliases_never_become_unreachable_recipients() {
    let dir = TempDir::new().unwrap();
    let db = Engine::open(dir.path()).unwrap();
    for reserved in ["owner", "observer"] {
        denied(call(
            &db,
            &owner(),
            "set",
            member("ship", "reviewer", reserved, 0),
            reserved,
        ));
    }
    assert!(members(&db, &owner()).is_empty());
}

#[test]
fn retired_sender_cannot_replay_and_current_sender_cannot_change_provider_in_place() {
    let dir = TempDir::new().unwrap();
    let db = Engine::open(dir.path()).unwrap();
    pair(&db);
    let old = agent("mate-one");
    let send = || call(&db, &old, "send", note(1), "old-mail");
    let sent = ok(send());
    let mut replacement = member("ship", "first-mate", "mate-one", 1);
    replacement["provider"] = json!("claude");
    denied(call(&db, &owner(), "set", replacement.clone(), "reuse"));
    replacement["session"] = json!("mate-two");
    ok(call(&db, &owner(), "set", replacement, "handoff"));
    denied(send());
    let messages = inbox(&db, &agent("review-one"));
    assert_eq!(messages.len(), 1);
    assert_eq!(messages[0]["id"], sent["id"]);
    assert_eq!(messages[0]["session"], "mate-one");
}

#[test]
fn duplicate_sends_across_connections_commit_one_delivery_and_replay_one_receipt() {
    contend("Review the plan", "Review the plan");
}

#[test]
fn conflicting_sends_across_connections_reject_the_loser_without_redirecting_mail() {
    contend("Review this plan", "Review another plan");
}

fn contend(left: &'static str, right: &'static str) {
    let dir = TempDir::new().unwrap();
    let first = Engine::open(dir.path()).unwrap();
    pair(&first);
    let second = Engine::open(dir.path()).unwrap();
    let gate = Arc::new(Barrier::new(2));
    let threads = [(first, left), (second, right)].map(|(db, body)| {
        let gate = gate.clone();
        std::thread::spawn(move || {
            let mut input = note(1);
            input["body"] = json!(body);
            gate.wait();
            let reply = call(
                &db,
                &agent("mate-one"),
                "send",
                input.clone(),
                "one-delivery",
            );
            (input, reply)
        })
    });
    let replies = threads.map(|t| t.join().unwrap());
    let db = Engine::open(dir.path()).unwrap();
    let mail = inbox(&db, &agent("review-one"));
    assert_eq!(mail.len(), 1);
    let mut accepted = 0;
    for (input, reply) in replies {
        let replay = call(
            &db,
            &agent("mate-one"),
            "send",
            input.clone(),
            "one-delivery",
        );
        if input["body"] == mail[0]["body"] {
            accepted += 1;
            assert!(
                reply.ok,
                "winning input must replay after serialization: {:?}",
                reply.error
            );
            assert_eq!(reply.receipt.id, replay.receipt.id);
            assert_eq!(reply.result, replay.result);
            assert_eq!(mail[0]["id"], ok(replay)["id"]);
        } else {
            for rejection in [reply, replay] {
                let error = rejection
                    .error
                    .expect("different input reused the winning key");
                assert_eq!(error.code, ErrorCode::Refused);
                assert_eq!(error.details["reason"], "idempotency_key_reused");
            }
        }
    }
    assert_eq!(accepted, if left == right { 2 } else { 1 });
    assert_eq!(inbox(&db, &agent("review-one")), mail);
}

#[test]
fn heartbeat_is_self_only_and_never_lifts_an_explicit_hold() {
    let dir = TempDir::new().unwrap();
    let clock = Arc::new(ManualClock::new(datetime!(2026-12-10 21:04:11 UTC)));
    let db = Engine::open_with_clock(dir.path(), clock.clone()).unwrap();
    pair(&db);
    let reviewer = agent("review-one");
    let beat = |epoch: u64, status: &str, key: &str| {
        call(
            &db,
            &reviewer,
            "presence",
            json!({"epoch":epoch,"status":status}),
            key,
        )
    };
    let busy = json!({"epoch":1,"status":"busy"});
    denied(call(&db, &owner(), "presence", busy, "service"));
    denied(call(
        &db,
        &reviewer,
        "presence",
        json!({"epoch":1,"status":"busy","session":"mate-one"}),
        "other",
    ));
    denied(beat(1, "busy", ""));
    clock.advance(Duration::seconds(301));
    let refreshed = ok(beat(1, "busy", "refresh"));
    let mut expected = member("ship", "reviewer", "review-one", 2);
    expected["status"] = json!("busy");
    assert_eq!(refreshed["member"], expected);
    assert!(members(&db, &owner())
        .iter()
        .any(|m| m["session"] == "mate-one" && m["status"] == "unknown" && m["epoch"] == 1));
    denied(beat(1, "available", "stale"));
    ok(beat(2, "paused", "hold"));
    denied(beat(3, "available", "unpause"));
    // A historic reply is not a current presence signal.
    assert_eq!(ok(beat(1, "busy", "refresh")), refreshed);
    let rows = members(&db, &owner());
    assert!(rows
        .iter()
        .any(|m| m["session"] == "review-one" && m["status"] == "paused" && m["epoch"] == 3));
    expected["status"] = json!("unknown");
    expected["epoch"] = json!(3);
    ok(call(&db, &owner(), "set", expected, "uncertain"));
    denied(beat(4, "available", "clear-unknown"));
    assert!(members(&db, &owner())
        .iter()
        .any(|m| m["session"] == "review-one" && m["status"] == "unknown" && m["epoch"] == 4));
}

fn delivery(db: &Engine, who: &Caller, message: &Value) -> Reply {
    call(db, who, "delivery", message.clone(), "")
}

#[test]
fn leave_queues_for_timed_out_claude_without_reactivating_or_reassigning() {
    for status in ["available", "busy"] {
        let dir = TempDir::new().unwrap();
        let clock = Arc::new(ManualClock::new(datetime!(2026-12-10 21:04:11 UTC)));
        let reopen = || Engine::open_with_clock(dir.path(), clock.clone()).unwrap();
        let db = reopen();
        let mut target = member("ship", "reviewer", "review-one", 0);
        target["provider"] = json!("claude");
        target["status"] = json!(status);
        ok(call(&db, &owner(), "set", target, "target"));
        clock.advance(Duration::seconds(300));
        register(&db, "ship", "first-mate", "mate-one");
        let sender = agent("mate-one");
        let to = agent("review-one");
        let before = members(&db, &owner());
        assert!(before.iter().any(|m| m["session"] == "review-one"
            && m["status"] == "unknown"
            && m["contact"] == "deferred"));
        denied(call(&db, &sender, "send", note(1), "not-live"));
        let original = call(&db, &sender, "leave", note(1), "leave-1");
        let receipt = original.receipt.id.clone();
        let message = ok(original);
        let id = message["id"].as_str().unwrap();
        assert_eq!(message, json!({"id":id}));
        assert_eq!(
            members(&db, &owner()),
            before,
            "a note changed registry state"
        );
        denied(call(&db, &sender, "send", note(1), "still-not-live"));
        drop(db);

        let db = reopen();
        let repeat = call(&db, &sender, "leave", note(1), "leave-1");
        assert_eq!(repeat.receipt.id, receipt);
        assert_eq!(ok(repeat), message);
        denied(call(&db, &sender, "send", note(1), "leave-1"));
        let pending = json!({"id":id,"status":"pending"});
        assert_eq!(ok(delivery(&db, &sender, &message)), pending);
        let mail = inbox(&db, &to);
        assert_eq!(mail.len(), 1);
        assert_eq!(mail[0]["id"], id);
        assert_eq!(mail[0]["body"], note(1)["body"]);
        assert_eq!(mail[0]["session"], "mate-one");
        assert_eq!(
            ok(delivery(&db, &sender, &message)),
            pending,
            "reading is not acknowledgement"
        );
        let next = member("ship", "reviewer", "review-two", 1);
        denied(call(&db, &owner(), "set", next.clone(), "blocked"));
        denied(call(&db, &sender, "ack", message.clone(), "wrong"));
        assert_eq!(inbox(&db, &to), mail);
        ok(call(&db, &to, "ack", message.clone(), "ack-1"));
        ok(call(&db, &owner(), "set", next, "replace"));
        drop(db);

        let db = reopen();
        assert_eq!(
            ok(delivery(&db, &sender, &message)),
            json!({"id":id,"status":"acknowledged"})
        );
        assert_eq!(ok(call(&db, &sender, "leave", note(1), "leave-1")), message);
        assert!(inbox(&db, &agent("review-two")).is_empty());
        denied(call(&db, &sender, "leave", note(1), "old-epoch"));
    }
}

#[test]
fn delivery_status_is_for_the_original_sender_only_even_after_role_handoff() {
    let dir = TempDir::new().unwrap();
    let db = Engine::open(dir.path()).unwrap();
    pair(&db);
    register(&db, "ship", "other", "other-one");
    let sender = agent("mate-one");
    let recipient = agent("review-one");
    let message = ok(call(&db, &sender, "send", note(1), "live-note"));
    assert_eq!(
        ok(delivery(&db, &sender, &message)),
        json!({"id":message["id"],"status":"pending"})
    );
    for who in [
        owner(),
        Caller::socket(CallerKind::Service, "observer", Some(501)),
        recipient.clone(),
        agent("other-one"),
    ] {
        denied(delivery(&db, &who, &message));
    }
    denied(delivery(&db, &sender, &json!({"id":"msg_missing"})));
    denied(delivery(
        &db,
        &recipient,
        &json!({"id":message["id"],"session":"mate-one"}),
    ));
    ok(call(
        &db,
        &owner(),
        "set",
        member("ship", "first-mate", "mate-two", 1),
        "handoff",
    ));
    denied(call(&db, &sender, "inbox", json!({}), ""));
    assert_eq!(
        snapshot(&db, &agent("mate-two")),
        json!({
            "messages":[],"outgoing":[],"incoming_count":0,"outgoing_count":0
        })
    );
    assert_eq!(
        snapshot(&db, &recipient)["messages"][0]["id"],
        message["id"]
    );
    denied(delivery(&db, &sender, &message));
    denied(delivery(&db, &agent("mate-two"), &message));
    ok(call(&db, &recipient, "ack", message.clone(), "ack"));
    denied(delivery(&db, &agent("mate-two"), &message));
}

#[test]
fn leave_does_not_override_an_owner_hold_or_an_inactive_sender() {
    let dir = TempDir::new().unwrap();
    let clock = Arc::new(ManualClock::new(datetime!(2026-12-10 21:04:11 UTC)));
    let db = Engine::open_with_clock(dir.path(), clock.clone()).unwrap();
    pair(&db);
    register(&db, "mission:build", "first-mate", "foreign");
    let sender = agent("mate-one");
    let recipient = agent("review-one");
    denied(call(&db, &sender, "leave", note(1), ""));
    denied(call(&db, &agent("foreign"), "leave", note(1), "foreign"));
    denied(call(&db, &sender, "leave", note(2), "future"));
    let mut spoof = note(1);
    spoof["from"] = json!("owner");
    denied(call(&db, &sender, "leave", spoof, "spoof"));
    clock.advance(Duration::seconds(301));
    denied(call(&db, &sender, "leave", note(1), "expired-sender"));
    ok(call(
        &db,
        &owner(),
        "set",
        member("ship", "first-mate", "mate-one", 1),
        "renew",
    ));
    for (epoch, status) in [(1, "paused"), (2, "unknown"), (3, "vacant")] {
        let mut update = member("ship", "reviewer", "review-one", epoch);
        update["status"] = json!(status);
        if status == "vacant" {
            update["session"] = json!("");
            update["provider"] = json!("none");
        }
        ok(call(&db, &owner(), "set", update, status));
        let before = members(&db, &owner());
        assert!(before
            .iter()
            .any(|m| m["role"] == "reviewer" && m["status"] == status && m["contact"] == "held"));
        denied(call(&db, &sender, "leave", note(epoch + 1), status));
        assert_eq!(before, members(&db, &owner()));
        if status != "vacant" {
            assert!(inbox(&db, &recipient).is_empty());
        }
    }
}

#[test]
fn a_future_refresh_is_not_a_timed_out_recipient() {
    let dir = TempDir::new().unwrap();
    let clock = Arc::new(ManualClock::new(datetime!(2026-12-10 21:04:11 UTC)));
    let db = Engine::open_with_clock(dir.path(), clock.clone()).unwrap();
    register(&db, "ship", "reviewer", "review-one");
    clock.advance(Duration::seconds(-1));
    register(&db, "ship", "first-mate", "mate-one");
    let sender = agent("mate-one");
    assert!(members(&db, &sender)
        .iter()
        .any(|m| m["role"] == "reviewer" && m["status"] == "unknown" && m["contact"] == "held"));
    denied(call(&db, &sender, "send", note(1), "future-live"));
    denied(call(&db, &sender, "leave", note(1), "future-note"));
    assert!(inbox(&db, &agent("review-one")).is_empty());
}

#[test]
fn racing_note_and_handoff_cannot_deliver_to_a_successor() {
    let dir = TempDir::new().unwrap();
    let clock = Arc::new(ManualClock::new(datetime!(2026-12-10 21:04:11 UTC)));
    let open = || Engine::open_with_clock(dir.path(), clock.clone()).unwrap();
    let db = open();
    register(&db, "ship", "reviewer", "review-one");
    clock.advance(Duration::seconds(301));
    register(&db, "ship", "first-mate", "mate-one");
    let other = open();
    let gate = Arc::new(Barrier::new(2));
    let ready = gate.clone();
    let send = std::thread::spawn(move || {
        ready.wait();
        call(&other, &agent("mate-one"), "leave", note(1), "queue")
    });
    gate.wait();
    let change = call(
        &db,
        &owner(),
        "set",
        member("ship", "reviewer", "review-two", 1),
        "move",
    );
    let result = send.join().unwrap();
    drop(db);
    let db = open();
    if change.ok {
        assert!(members(&db, &owner()).contains(&direct(member(
            "ship",
            "reviewer",
            "review-two",
            2
        ))));
        denied(result);
        assert!(inbox(&db, &agent("review-two")).is_empty());
    } else {
        denied(change);
        assert!(members(&db, &owner())
            .iter()
            .any(|m| m["session"] == "review-one"
                && m["epoch"] == 1
                && m["contact"] == "deferred"));
        let message = ok(result);
        let mail = inbox(&db, &agent("review-one"));
        assert_eq!(mail.len(), 1);
        assert_eq!(mail[0]["id"], message["id"]);
        assert_eq!(
            ok(delivery(&db, &agent("mate-one"), &message))["status"],
            "pending"
        );
    }
}

// Contact is a projection of the recipient, not a grant to the viewing ticket.
#[test]
fn contact_distinguishes_expiry_from_an_explicit_hold_across_reopen() {
    let dir = TempDir::new().unwrap();
    let clock = Arc::new(ManualClock::new(datetime!(2026-12-10 21:04:11 UTC)));
    let open = || Engine::open_with_clock(dir.path(), clock.clone()).unwrap();
    let db = open();
    pair(&db);
    let observer = Caller::socket(CallerKind::Service, "observer", Some(501));
    let recipient = agent("review-one");
    let sender = agent("mate-one");
    let mut forged = member("ship", "reviewer", "review-one", 1);
    forged["contact"] = json!("direct");
    denied(call(&db, &owner(), "set", forged, "forged-contact"));
    clock.advance(Duration::seconds(299));
    assert_eq!(members(&db, &observer), members(&db, &sender));
    assert!(members(&db, &owner()).contains(&direct(member("ship", "reviewer", "review-one", 1))));
    clock.advance(Duration::seconds(1));
    let mut expired = member("ship", "reviewer", "review-one", 1);
    expired["status"] = json!("unknown");
    expired["contact"] = json!("deferred");
    assert!(members(&db, &observer).contains(&expired));
    drop(db);

    let db = open();
    assert!(members(&db, &sender).contains(&expired));
    let refresh = ok(call(
        &db,
        &recipient,
        "presence",
        json!({"epoch":1,"status":"busy"}),
        "refresh",
    ));
    assert!(refresh["member"].get("contact").is_none());
    let mut busy = member("ship", "reviewer", "review-one", 2);
    busy["status"] = json!("busy");
    assert!(members(&db, &sender).contains(&direct(busy)));
    for op in ["send", "leave"] {
        denied(call(&db, &sender, op, note(2), op));
    }
    assert!(inbox(&db, &recipient).is_empty());
    ok(call(
        &db,
        &sender,
        "presence",
        json!({"epoch":1,"status":"available"}),
        "sender-back",
    ));
    let sent = ok(call(&db, &sender, "send", note(2), "direct-now"));
    let mut hold = member("ship", "reviewer", "review-one", 2);
    hold["status"] = json!("unknown");
    ok(call(&db, &owner(), "set", hold.clone(), "hold"));
    hold["epoch"] = json!(3);
    hold["contact"] = json!("held");
    assert!(members(&db, &observer).contains(&hold));
    denied(call(&db, &sender, "leave", note(3), "held"));
    assert_eq!(ok(delivery(&db, &sender, &sent))["status"], "pending");
    ok(call(&db, &recipient, "ack", sent.clone(), "clear"));
    assert_eq!(ok(delivery(&db, &sender, &sent))["status"], "acknowledged");
    assert!(
        members(&db, &owner()).contains(&hold),
        "ack changed an owner hold"
    );
}

#[test]
fn pending_totals_are_session_local_and_ack_advances_both_windows() {
    let dir = TempDir::new().unwrap();
    let db = Engine::open(dir.path()).unwrap();
    pair(&db);
    register(&db, "ship", "other", "other-one");
    let sender = agent("mate-one");
    let recipient = agent("review-one");
    let other = agent("other-one");
    let mut sent = Vec::new();
    for i in 0..33 {
        let op = if i % 2 == 0 { "send" } else { "leave" };
        let message = ok(call(&db, &sender, op, note(1), &format!("note-{i}")));
        sent.push(json!({"id":message["id"],"scope":"ship","role":"reviewer","epoch":1}));
    }
    let extra = ok(call(&db, &other, "send", note(1), "extra"));
    // The address on pending mail stays pinned even after a fresh check-in.
    ok(call(
        &db,
        &recipient,
        "presence",
        json!({"epoch":1,"status":"busy"}),
        "check-in",
    ));
    let back = ok(call(
        &db,
        &recipient,
        "send",
        json!({"scope":"ship","role":"first-mate","epoch":1,"body":"Return note"}),
        "return",
    ));
    let incoming = json!([{"id":back["id"],"scope":"ship","role":"first-mate","epoch":1,
        "from":"reviewer","session":"review-one","body":"Return note"}]);
    let first = json!({"id":sent[0]["id"]});
    for service in [
        owner(),
        Caller::socket(CallerKind::Service, "observer", Some(501)),
    ] {
        denied(call(&db, &service, "inbox", json!({}), ""));
    }
    denied(call(
        &db,
        &other,
        "inbox",
        json!({"session":"mate-one"}),
        "",
    ));
    denied(call(&db, &sender, "ack", first.clone(), "self-ack"));
    denied(call(&db, &other, "ack", first.clone(), "other-ack"));
    drop(db);

    let db = Engine::open(dir.path()).unwrap();
    let before = snapshot(&db, &sender);
    assert_eq!(
        before,
        json!({"messages":incoming,"incoming_count":1,"outgoing_count":33,
                              "outgoing":&sent[..32]})
    );
    let separate = snapshot(&db, &other);
    assert_eq!(
        separate,
        json!({"messages":[],"incoming_count":0,"outgoing_count":1,
        "outgoing":[{"id":extra["id"],"scope":"ship","role":"reviewer","epoch":1}]})
    );
    let check_incoming = |count: usize, expected: &[Value]| {
        let view = snapshot(&db, &recipient);
        assert_eq!(view["incoming_count"], count);
        assert_eq!(view["outgoing_count"], 1);
        assert_eq!(
            view["outgoing"],
            json!([{"id":back["id"],"scope":"ship","role":"first-mate","epoch":1}])
        );
        let rows = view["messages"].as_array().unwrap();
        assert_eq!(rows.len(), 32);
        for (row, pending) in rows.iter().zip(expected) {
            assert_eq!(row["id"], pending["id"]);
        }
    };
    check_incoming(34, &sent[..32]);
    assert_eq!(snapshot(&db, &sender), before);
    assert_eq!(ok(delivery(&db, &sender, &first))["status"], "pending");
    for _ in 0..2 {
        ok(call(&db, &recipient, "ack", first.clone(), "received"));
    }
    check_incoming(33, &sent[1..]);
    assert_eq!(
        snapshot(&db, &sender),
        json!({"messages":incoming,"incoming_count":1,
        "outgoing_count":32,"outgoing":&sent[1..]})
    );
    assert_eq!(snapshot(&db, &other), separate);
    assert_eq!(ok(delivery(&db, &sender, &first))["status"], "acknowledged");
}

fn pending_wake(db: &Engine, who: &Caller, pending: bool) {
    assert_eq!(
        ok(call(db, who, "wakes", json!({}), "")),
        json!({"pending": pending})
    );
}

fn take(db: &Engine, who: &Caller, key: &str) -> Value {
    ok(call(db, who, "take_wake", json!({}), key))
}

#[test]
fn wake_is_an_explicit_private_hint_and_ack_invalidates_it() {
    let dir = TempDir::new().unwrap();
    let db = Engine::open(dir.path()).unwrap();
    pair(&db);
    register(&db, "ship", "other", "other-one");
    register(&db, "mission:build", "first-mate", "another-mate");
    let sender = agent("mate-one");
    let peer = agent("review-one");
    let other = agent("other-one");
    let message = ok(call(&db, &sender, "send", note(1), "mail"));
    let ordinary = ok(call(&db, &other, "leave", note(1), "ordinary"));
    let mut direct = note(1);
    direct["role"] = json!("first-mate");
    let own = ok(call(&db, &sender, "send", direct, "self"));
    pending_wake(&db, &peer, false);
    denied(call(&db, &sender, "wake", own, "self-wake"));
    denied(call(&db, &other, "wake", ordinary, "other-wake"));
    for who in [&peer, &other, &agent("another-mate")] {
        denied(call(&db, who, "wake", message.clone(), "steal"));
    }
    denied(call(&db, &sender, "wake", message.clone(), ""));
    denied(call(
        &db,
        &sender,
        "wake",
        json!({"id":message["id"],"body":"override"}),
        "override",
    ));
    let before = snapshot(&db, &peer);
    let roster = members(&db, &owner());
    assert_eq!(
        ok(call(&db, &sender, "wake", message.clone(), "request")),
        message
    );
    for who in [
        owner(),
        Caller::socket(CallerKind::Service, "observer", Some(501)),
    ] {
        denied(call(&db, &who, "wake", message.clone(), "service"));
        denied(call(&db, &who, "wakes", json!({}), ""));
        denied(call(&db, &who, "take_wake", json!({}), "take"));
    }
    for who in [&other, &sender] {
        pending_wake(&db, who, false);
        assert_eq!(take(&db, who, "empty"), json!({"id":null}));
    }
    denied(call(&db, &peer, "take_wake", json!({}), ""));
    denied(call(&db, &peer, "take_wake", message.clone(), "select"));
    pending_wake(&db, &peer, true);
    pending_wake(&db, &peer, true);
    assert_eq!(snapshot(&db, &peer), before);
    assert_eq!(members(&db, &owner()), roster);
    ok(call(&db, &peer, "ack", message.clone(), "ack"));
    pending_wake(&db, &peer, false);
    assert_eq!(take(&db, &peer, "after-ack"), json!({"id":null}));
    denied(call(&db, &sender, "wake", message, "after-ack"));
}

#[test]
fn wake_distinguishes_expired_availability_from_busy_and_other_providers() {
    for (provider, status) in [
        ("codex", "available"),
        ("codex", "busy"),
        ("claude", "available"),
    ] {
        let dir = TempDir::new().unwrap();
        let clock = Arc::new(ManualClock::new(datetime!(2026-12-10 21:04:11 UTC)));
        let db = Engine::open_with_clock(dir.path(), clock.clone()).unwrap();
        let mut target = member("ship", "reviewer", "review-one", 0);
        target["provider"] = json!(provider);
        target["status"] = json!(status);
        ok(call(&db, &owner(), "set", target, "target"));
        clock.advance(Duration::seconds(299));
        register(&db, "ship", "first-mate", "mate-one");
        let sender = agent("mate-one");
        let peer = agent("review-one");
        let live = ok(call(&db, &sender, "send", note(1), "live"));
        let request = call(&db, &sender, "wake", live.clone(), "live-request");
        clock.advance(Duration::seconds(1));
        let late = ok(call(&db, &sender, "leave", note(1), "late"));
        let deferred = call(&db, &sender, "wake", late.clone(), "late-request");
        if status == "busy" || provider != "codex" {
            denied(request);
            denied(deferred);
            continue;
        }
        assert_eq!(ok(request), live);
        assert_eq!(ok(deferred), late);
        let before = members(&db, &owner());
        pending_wake(&db, &peer, true);
        assert_eq!(take(&db, &peer, "first"), live);
        assert_eq!(take(&db, &peer, "second"), late);
        assert_eq!(members(&db, &owner()), before);
        assert_eq!(snapshot(&db, &peer)["incoming_count"], 2);
        assert_eq!(ok(delivery(&db, &sender, &late))["status"], "pending");
    }
}

#[test]
fn wake_rechecks_the_pending_note_and_both_bindings_at_consumption() {
    for change in [
        "expiry",
        "sender-hold",
        "rollback",
        "replace",
        "paused",
        "unknown",
        "busy",
        "available",
    ] {
        let dir = TempDir::new().unwrap();
        let clock = Arc::new(ManualClock::new(datetime!(2026-12-10 21:04:11 UTC)));
        let db = Engine::open_with_clock(dir.path(), clock.clone()).unwrap();
        register(&db, "ship", "first-mate", "mate-one");
        clock.advance(Duration::seconds(1));
        register(&db, "ship", "reviewer", "review-one");
        let sender = agent("mate-one");
        let peer = agent("review-one");
        let msg = ok(call(&db, &sender, "send", note(1), "mail"));
        let second = ok(call(&db, &sender, "send", note(1), "another"));
        ok(call(&db, &sender, "wake", msg, "request"));
        pending_wake(&db, &peer, true);
        match change {
            "expiry" => {
                clock.advance(Duration::seconds(298));
                pending_wake(&db, &peer, true);
                clock.advance(Duration::seconds(1));
            }
            "sender-hold" => {
                ok(call(
                    &db,
                    &sender,
                    "presence",
                    json!({"status":"paused","epoch":1}),
                    "pause",
                ));
            }
            "rollback" => clock.advance(Duration::seconds(-1)),
            "replace" => {
                ok(call(
                    &db,
                    &owner(),
                    "set",
                    member("ship", "first-mate", "mate-two", 1),
                    "replace",
                ));
                denied(call(
                    &db,
                    &agent("mate-two"),
                    "wake",
                    second.clone(),
                    "inherit",
                ));
            }
            status => {
                let mut edit = member("ship", "reviewer", "review-one", 1);
                edit["status"] = json!(status);
                ok(call(&db, &owner(), "set", edit, "update"));
            }
        }
        denied(call(&db, &sender, "wake", second, "late"));
        pending_wake(&db, &peer, false);
        assert_eq!(take(&db, &peer, "check"), json!({"id":null}), "{change}");
        assert_eq!(inbox(&db, &peer).len(), 2);
    }
}

#[test]
fn wake_racing_consumers_replay_receipts_without_rearming_after_reopen() {
    let dir = TempDir::new().unwrap();
    let db = Engine::open(dir.path()).unwrap();
    pair(&db);
    let sender = agent("mate-one");
    let peer = agent("review-one");
    let first = ok(call(&db, &sender, "send", note(1), "first"));
    let second = ok(call(&db, &sender, "leave", note(1), "second"));
    let request = call(&db, &sender, "wake", second.clone(), "request");
    let original = request.receipt.id.clone();
    assert_eq!(ok(request), second);
    denied(call(&db, &sender, "wake", first.clone(), "request"));
    denied(call(&db, &sender, "wake", second.clone(), "duplicate"));
    let gate = Arc::new(Barrier::new(2));
    let threads = [(db, "one"), (Engine::open(dir.path()).unwrap(), "two")].map(|(db, key)| {
        let gate = gate.clone();
        std::thread::spawn(move || {
            gate.wait();
            let reply = call(&db, &agent("review-one"), "take_wake", json!({}), key);
            (key, reply)
        })
    });
    let replies = threads.map(|t| t.join().unwrap());
    let db = Engine::open(dir.path()).unwrap();
    let mut hits = 0;
    for (key, reply) in replies {
        let replay = call(&db, &peer, "take_wake", json!({}), key);
        assert_eq!(reply.receipt.id, replay.receipt.id);
        let value = ok(reply);
        assert_eq!(ok(replay), value);
        if value == second {
            hits += 1;
        } else {
            assert_eq!(value, json!({"id":null}));
        }
    }
    assert_eq!(hits, 1);
    let replay = call(&db, &sender, "wake", second.clone(), "request");
    assert_eq!(replay.receipt.id, original);
    assert_eq!(ok(replay), second);
    denied(call(&db, &sender, "wake", second, "another-key"));
    pending_wake(&db, &peer, false);
    assert_eq!(take(&db, &peer, "empty"), json!({"id":null}));
    ok(call(&db, &sender, "wake", first.clone(), "next"));
    assert_eq!(take(&db, &peer, "next"), first);
    assert_eq!(inbox(&db, &peer).len(), 2);
}

#[test]
fn wake_skips_stale_requests_in_request_order_even_when_mail_order_differs() {
    let dir = TempDir::new().unwrap();
    let db = Engine::open(dir.path()).unwrap();
    pair(&db);
    let sender = agent("mate-one");
    let peer = agent("review-one");
    let stale = ok(call(&db, &sender, "send", note(1), "old"));
    ok(call(&db, &sender, "wake", stale, "stale-request"));
    ok(call(
        &db,
        &peer,
        "presence",
        json!({"epoch":1,"status":"available"}),
        "refresh",
    ));
    let a = ok(call(&db, &sender, "send", note(2), "a"));
    let b = ok(call(&db, &sender, "send", note(2), "b"));
    ok(call(&db, &sender, "wake", b.clone(), "request-b"));
    ok(call(&db, &sender, "wake", a.clone(), "request-a"));
    pending_wake(&db, &peer, true);
    assert_eq!(take(&db, &peer, "first"), b);
    assert_eq!(take(&db, &peer, "second"), a);
    pending_wake(&db, &peer, false);
    assert_eq!(inbox(&db, &peer).len(), 3);
}

#[test]
fn wake_freshness_is_checked_inside_the_writer_transaction() {
    use std::sync::atomic::{AtomicBool, Ordering};
    struct Cutoff {
        path: std::path::PathBuf,
        armed: AtomicBool,
    }
    impl marlotte_engine::Clock for Cutoff {
        fn now(&self) -> time::OffsetDateTime {
            let base = datetime!(2026-12-10 21:04:11 UTC);
            if !self.armed.load(Ordering::SeqCst) {
                return base;
            }
            // Model a caller arriving just before expiry but acquiring the
            // writer at expiry. Observe the real lock without timing sleeps.
            let probe = rusqlite::Connection::open(&self.path).unwrap();
            probe.busy_timeout(std::time::Duration::ZERO).unwrap();
            match probe.execute_batch("BEGIN IMMEDIATE; ROLLBACK") {
                Ok(()) => base + Duration::seconds(299),
                Err(e) => {
                    assert_eq!(e.sqlite_error_code(), Some(rusqlite::ErrorCode::DatabaseBusy));
                    base + Duration::seconds(300)
                }
            }
        }
    }
    let dir = TempDir::new().unwrap();
    let clock = Arc::new(Cutoff {
        path: dir.path().join("fleet.sqlite"),
        armed: AtomicBool::new(false),
    });
    let db = Engine::open_with_clock(dir.path(), clock.clone()).unwrap();
    pair(&db);
    let sender = agent("mate-one");
    let peer = agent("review-one");
    let msg = ok(call(&db, &sender, "send", note(1), "mail"));
    ok(call(&db, &sender, "wake", msg, "request"));
    clock.armed.store(true, Ordering::SeqCst);
    assert_eq!(take(&db, &peer, "expired"), json!({"id":null}));
}
