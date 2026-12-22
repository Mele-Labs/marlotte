//! Offline-only exposure, historical receipts and mailbox identity.
// `crew_messaging` builds the crew-messaging pilot's schema 5 (marlotte-engine, store.rs).
#![allow(unexpected_cfgs)]

use marlotte_engine::{
    api::{Call, Caller, CallerKind},
    Engine,
};
use serde_json::json;

#[cfg(not(voyage_offline))]
#[test]
fn no_crew_catalogue_dispatch_or_tables_by_default() {
    let home = tempfile::tempdir().unwrap();
    let db = Engine::open(home.path()).unwrap();
    let caller = Caller::socket(CallerKind::Service, "owner", None);
    let crew: Vec<String> = db
        .dispatch(Call::new("catalogue.list", json!({})), &caller)
        .into_result::<marlotte_engine::api::CatalogueList>()
        .unwrap()
        .operations
        .into_iter()
        .map(|op| op.name)
        .filter(|name| name.starts_with("crew."))
        .collect();
    #[cfg(not(crew_messaging))]
    assert!(crew.is_empty(), "{crew:?}");
    // A `crew_messaging` build serves crew registration and the roster, and none of the offline host's operations.
    #[cfg(crew_messaging)]
    assert_eq!(crew, ["crew.roles", "crew.register", "crew.claim", "crew.claim_hosted", "crew.lookup_hosted", "crew.withdraw_hosted", "crew.bind", "crew.release", "crew.structure", "crew.set_structure", "crew.roster"]);
    for op in [
        "list",
        "set",
        "send",
        "inbox",
        "ack",
        "presence",
        "leave",
        "delivery",
        "wake",
        "wakes",
        "take_wake",
        "note",
    ] {
        let reply = db.dispatch(Call::new(format!("crew.{op}"), json!({})), &caller);
        assert_eq!(
            reply.error.unwrap().code,
            marlotte_engine::api::ErrorCode::UnknownOp
        );
    }
    drop(db);
    let sql = rusqlite::Connection::open(home.path().join("fleet.sqlite")).unwrap();
    #[cfg(not(crew_messaging))]
    assert_eq!(
        sql.query_row(
            "SELECT COUNT(*) FROM sqlite_master WHERE name GLOB 'crew_*'",
            [],
            |r| r.get::<_, i64>(0)
        )
        .unwrap(),
        0
    );
    // A `crew_messaging` build holds schema 5's tables, and still none of the offline host's.
    #[cfg(crew_messaging)]
    {
        let mut tables = sql
            .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name GLOB 'crew_*' ORDER BY name")
            .unwrap();
        let tables: Vec<String> = tables
            .query_map([], |r| r.get(0))
            .unwrap()
            .map(Result::unwrap)
            .collect();
        assert_eq!(
            tables,
            [
                "crew_agreement",
                "crew_binding",
                "crew_claim",
                "crew_message",
                "crew_message_state",
                "crew_owner",
                "crew_owner_replaced",
                "crew_role",
                "crew_structure",
                "crew_structure_role",
                "crew_thread",
                "crew_thread_party"
            ]
        );
    }
}

#[cfg(voyage_offline)]
mod offline {
    use super::*;
    use marlotte_engine::{
        api::{Grants, Reply},
        ManualClock,
    };
    use serde_json::Value;
    use std::sync::Arc;
    use time::{Duration, OffsetDateTime};

    fn local(id: &str) -> Caller {
        Caller::socket(
            if id == "owner" || id == "observer" {
                CallerKind::Service
            } else {
                CallerKind::Agent
            },
            id,
            None,
        )
    }

    fn apply(db: &Engine, id: &str, op: &str, input: Value, key: &str) -> Reply {
        let mut call = Call::new(format!("crew.{op}"), input);
        if !key.is_empty() {
            call = call.with_idempotency_key(key);
        }
        db.dispatch(call, &local(id))
    }

    fn slot(role: &str, session: &str, epoch: u64) -> Value {
        json!({"scope":"voyage:local","role":role,"session":session,"provider":"claude","status":"available","epoch":epoch})
    }

    fn set(db: &Engine, role: &str, session: &str, epoch: u64, key: &str) -> Reply {
        apply(db, "owner", "set", slot(role, session, epoch), key)
    }

    fn unread(db: &Engine, id: &str) -> Vec<Value> {
        apply(db, id, "inbox", json!({}), "").result.unwrap()["messages"]
            .as_array()
            .unwrap()
            .clone()
    }

    #[test]
    fn observer_sees_no_slot_after_invalid_enrollment() {
        let tmp = tempfile::tempdir().unwrap();
        let db = Engine::open(tmp.path()).unwrap();
        for session in ["owner", "observer", "Upper", "", "a/b"] {
            assert!(!set(&db, "first-mate", session, 0, "set").ok);
        }
        for input in [Value::Null, json!([]), json!({"role":"observer"})] {
            assert!(!apply(&db, "observer", "list", input, "").ok);
        }
        assert_eq!(
            apply(&db, "observer", "list", json!({}), "")
                .result
                .unwrap(),
            json!({"members":[]})
        );
    }

    #[test]
    fn heartbeat_replay_does_not_renew_and_old_epoch_never_routes_to_successor() {
        let tmp = tempfile::tempdir().unwrap();
        let clock = Arc::new(ManualClock::new(OffsetDateTime::UNIX_EPOCH));
        let db = Engine::open_with_clock(tmp.path(), clock.clone()).unwrap();
        let first = set(&db, "first-mate", "mate", 0, "create");
        assert!(first.ok);
        clock.advance(Duration::seconds(300));
        assert_eq!(
            first.receipt.id,
            set(&db, "first-mate", "mate", 0, "create").receipt.id
        );
        assert_eq!(
            apply(&db, "observer", "list", json!({}), "")
                .result
                .unwrap()["members"][0]["status"],
            "unknown"
        );
        assert!(set(&db, "first-mate", "mate", 1, "renew").ok);
        assert!(set(&db, "review", "worker", 0, "worker").ok);
        let note =
            json!({"scope":"voyage:local","role":"first-mate","epoch":2,"body":"Ready for review"});
        let sent = apply(&db, "worker", "send", note.clone(), "reply");
        assert!(sent.ok);
        assert!(set(&db, "first-mate", "mate", 2, "refresh").ok);
        assert_eq!(unread(&db, "mate")[0]["epoch"], 2);
        assert!(!set(&db, "first-mate", "other", 3, "replace").ok);
        let ack = sent.result.unwrap();
        assert!(apply(&db, "mate", "ack", ack.clone(), "read").ok);
        drop(db);
        let db = Engine::open_with_clock(tmp.path(), clock).unwrap();
        assert!(set(&db, "first-mate", "other", 3, "new-owner").ok);
        assert!(!apply(&db, "mate", "ack", ack, "read").ok);
        assert!(!set(&db, "review", "mate", 1, "reuse-retired").ok);
        assert!(!apply(&db, "worker", "send", note.clone(), "fresh-key").ok);
        assert_eq!(
            apply(&db, "worker", "send", note.clone(), "reply")
                .receipt
                .id,
            sent.receipt.id
        );
        let remote = Caller::network(CallerKind::Agent, "worker", "device", Grants::all());
        assert!(
            !db.dispatch(
                Call::new("crew.send", note).with_idempotency_key("reply"),
                &remote
            )
            .ok
        );
        assert!(unread(&db, "other").is_empty());
    }

    #[test]
    fn wake_beyond_first_page_remains_retrievable_only_by_its_recipient() {
        let tmp = tempfile::tempdir().unwrap();
        let db = Engine::open(tmp.path()).unwrap();
        assert!(set(&db, "first-mate", "mate", 0, "create").ok);
        let mut target = slot("review", "worker", 0);
        target["provider"] = json!("codex");
        assert!(apply(&db, "owner", "set", target, "review").ok);
        assert!(set(&db, "other", "peer", 0, "other").ok);
        let mut last = Value::Null;
        for n in 0..33 {
            let note = json!({"scope":"voyage:local","role":"review","epoch":1,"body":n.to_string()});
            last = apply(&db, "mate", "send", note, &n.to_string()).result.unwrap();
        }
        let first = unread(&db, "worker");
        assert_eq!(first.len(), 32);
        assert!(first.iter().all(|m| m["id"] != last["id"]));
        assert!(apply(&db, "mate", "wake", last.clone(), "signal").ok);
        let taken = apply(&db, "worker", "take_wake", json!({}), "take").result.unwrap();
        assert_eq!(taken, last);
        drop(db);
        let db = Engine::open(tmp.path()).unwrap();
        let read = |who| apply(&db, who, "note", taken.clone(), "");
        let note = read("worker").result.expect("wake ID must resolve past the inbox page");
        assert_eq!(note["body"], "32");
        assert_eq!(note["id"], last["id"]);
        for other in ["mate", "peer", "observer", "owner", "unknown"] {
            assert!(!read(other).ok);
        }
        assert!(set(&db, "review", "replacement", 1, "replace").result.is_none());
        assert_eq!(unread(&db, "worker"), first);
        assert!(apply(&db, "worker", "ack", last, "ack").ok);
        assert!(!read("worker").ok);
        assert_eq!(unread(&db, "worker"), first);
    }

    #[test]
    fn oldest_unread_page_advances_only_by_ack() {
        let tmp = tempfile::tempdir().unwrap();
        let db = Engine::open(tmp.path()).unwrap();
        assert!(set(&db, "first-mate", "mate", 0, "create").ok);
        assert!(set(&db, "review", "worker", 0, "review").ok);
        for n in 0..33 {
            let message =
                json!({"scope":"voyage:local","role":"review","epoch":1,"body":n.to_string()});
            assert!(apply(&db, "mate", "send", message, &n.to_string()).ok);
        }
        let snapshot = |who: &str| apply(&db, who, "inbox", json!({}), "").result.unwrap();
        let sent = snapshot("mate");
        let received = snapshot("worker");
        assert_eq!(sent["incoming_count"], 0);
        assert_eq!(sent["outgoing_count"], 33);
        assert_eq!(sent["outgoing"].as_array().unwrap().len(), 32);
        assert_eq!(received["incoming_count"], 33);
        assert_eq!(received["outgoing_count"], 0);
        assert_eq!(received["outgoing"], json!([]));
        let first = unread(&db, "worker");
        for (i, message) in first.iter().enumerate() {
            assert_eq!(
                sent["outgoing"][i],
                json!({
                    "id": message["id"], "scope":"voyage:local","role":"review","epoch":1
                })
            );
        }
        assert_eq!(first.len(), 32);
        assert_eq!(first, unread(&db, "worker"));
        assert_eq!(first[0]["body"], "0");
        assert!(apply(&db, "worker", "ack", json!({"id":first[0]["id"]}), "ack").ok);
        let next = unread(&db, "worker");
        assert_eq!(next[..31], first[1..]);
        assert_eq!(next[31]["body"], "32");
        assert_eq!(snapshot("worker")["incoming_count"], 32);
        let remaining = snapshot("mate");
        assert_eq!(remaining["outgoing_count"], 32);
        assert_eq!(remaining["outgoing"][31]["id"], next[31]["id"]);
        assert_eq!(remaining["outgoing"][0]["id"], first[1]["id"]);
        assert!(set(&db, "first-mate", "successor", 1, "replace").ok);
        assert!(!apply(&db, "mate", "inbox", json!({}), "").ok);
        assert_eq!(
            snapshot("successor"),
            json!({"messages":[],"outgoing":[],
            "incoming_count":0,"outgoing_count":0})
        );
        assert_eq!(unread(&db, "worker"), next);
    }

    #[test]
    fn check_in_is_self_only_and_never_overrides_a_hold() {
        let tmp = tempfile::tempdir().unwrap();
        let clock = Arc::new(ManualClock::new(OffsetDateTime::UNIX_EPOCH));
        let db = Engine::open_with_clock(tmp.path(), clock.clone()).unwrap();
        assert!(set(&db, "first-mate", "mate", 0, "mate").ok);
        assert!(set(&db, "review", "reviewer", 0, "review").ok);
        clock.advance(Duration::seconds(301));
        let check = |alias: &str, epoch: u64, status: &str, key: &str| {
            apply(
                &db,
                alias,
                "presence",
                json!({"epoch":epoch,"status":status}),
                key,
            )
        };
        let read = || {
            apply(&db, "observer", "list", json!({}), "")
                .result
                .unwrap()["members"]
                .clone()
        };
        let initial = read();
        for alias in ["owner", "observer", "stranger"] {
            assert!(!check(alias, 1, "available", "check").ok);
        }
        assert!(!check("mate", 1, "busy", "").ok);
        assert!(!check("mate", 1, "vacant", "noop").ok);
        assert!(
            !apply(
                &db,
                "mate",
                "presence",
                json!({"epoch":1,"status":"busy","session":"reviewer"}),
                "spoof"
            )
            .ok
        );
        assert_eq!(read(), initial);
        let renewal = check("mate", 1, "busy", "check");
        assert!(renewal.ok);
        assert_eq!(renewal.result.unwrap()["member"]["epoch"], 2);
        assert_eq!(read()[1], initial[1]);
        assert!(!check("mate", 1, "available", "stale").ok);
        assert!(!check("mate", 2, "paused", "check").ok);
        assert!(check("mate", 2, "paused", "pause").ok);
        assert!(!check("mate", 3, "available", "resume").ok);
        assert_eq!(
            renewal.receipt.id,
            check("mate", 1, "busy", "check").receipt.id
        );
        assert_eq!(read()[0]["status"], "paused");
        for (epoch, status) in [(3, "unknown"), (4, "paused")] {
            let mut update = slot("first-mate", "mate", epoch);
            update["status"] = json!(status);
            assert!(apply(&db, "owner", "set", update, status).ok);
            assert!(!check("mate", epoch + 1, "available", "resume").ok);
            assert_eq!(read()[0]["status"], status);
        }
        assert!(set(&db, "first-mate", "mate", 5, "restore").ok);
        assert!(check("mate", 6, "available", "fresh").ok);
        let mut listed = slot("first-mate", "mate", 7);
        listed["contact"] = json!("direct");
        assert_eq!(read()[0], listed);
    }

    #[test]
    fn deferred_ack_failure_preserves_original_message_and_delivery_status() {
        let tmp = tempfile::tempdir().unwrap();
        let clock = Arc::new(ManualClock::new(OffsetDateTime::UNIX_EPOCH));
        let db = Engine::open_with_clock(tmp.path(), clock.clone()).unwrap();
        assert!(set(&db, "review", "worker", 0, "review").ok);
        clock.advance(Duration::seconds(300));
        assert!(set(&db, "first-mate", "mate", 0, "mate").ok);
        let msg =
            json!({"scope":"voyage:local","role":"review","epoch":1,"body":"Private handoff"});
        assert!(!apply(&db, "mate", "send", msg.clone(), "now").ok);
        let queued = apply(&db, "mate", "leave", msg.clone(), "later");
        assert!(queued.ok);
        assert_eq!(
            queued.receipt.id,
            apply(&db, "mate", "leave", msg, "later").receipt.id
        );
        let id = queued.result.unwrap();
        let delivery = |engine: &Engine, who: &str| apply(engine, who, "delivery", id.clone(), "");
        let status = |label: &str| Some(json!({"id":id["id"],"status":label}));
        assert_eq!(delivery(&db, "mate").result, status("pending"));
        assert!(!delivery(&db, "worker").ok);
        assert!(!set(&db, "review", "replacement", 1, "change").ok);
        drop(db);
        let db = Engine::open_with_clock(tmp.path(), clock.clone()).unwrap();
        assert_eq!(unread(&db, "worker").len(), 1);
        assert_eq!(delivery(&db, "mate").result, status("pending"));

        // Fail the second half of ack. The original pending note must survive.
        let sql = rusqlite::Connection::open(tmp.path().join("fleet.sqlite")).unwrap();
        sql.execute_batch("CREATE TRIGGER fail_ack BEFORE INSERT ON crew_ack BEGIN SELECT RAISE(ABORT,'cut'); END;").unwrap();
        assert!(!apply(&db, "worker", "ack", id.clone(), "read").ok);
        assert_eq!(unread(&db, "worker")[0]["id"], id["id"]);
        assert_eq!(delivery(&db, "mate").result, status("pending"));
        sql.execute_batch("DROP TRIGGER fail_ack").unwrap();
        drop(sql);
        assert!(apply(&db, "worker", "ack", id.clone(), "read").ok);
        assert!(unread(&db, "worker").is_empty());
        drop(db);
        let db = Engine::open_with_clock(tmp.path(), clock).unwrap();
        assert_eq!(delivery(&db, "mate").result, status("acknowledged"));
        for alias in ["owner", "observer", "worker"] {
            assert!(!delivery(&db, alias).ok);
        }
        assert!(set(&db, "first-mate", "later-mate", 1, "handoff").ok);
        assert!(!delivery(&db, "mate").ok);
        assert!(!delivery(&db, "later-mate").ok);
    }

    #[test]
    fn contact_is_recipient_only_and_distinguishes_expiry_from_a_hold() {
        let tmp = tempfile::tempdir().unwrap();
        let start = OffsetDateTime::UNIX_EPOCH;
        let clock = Arc::new(ManualClock::new(start));
        let db = Engine::open_with_clock(tmp.path(), clock.clone()).unwrap();
        let states = ["available", "busy", "paused", "unknown", "vacant"];
        for state in states {
            let mut entry = slot(state, state, 0);
            entry["status"] = json!(state);
            if state == "vacant" {
                entry["session"] = json!("");
                entry["provider"] = json!("none");
            }
            let installed = apply(&db, "owner", "set", entry.clone(), state)
                .result
                .unwrap();
            entry["epoch"] = json!(1);
            assert_eq!(installed["member"], entry);
            entry["contact"] = json!("direct");
            assert!(!apply(&db, "owner", "set", entry, "inject").ok);
        }
        for (age, route) in [
            (-1, "held"),
            (0, "direct"),
            (299, "direct"),
            (300, "deferred"),
            (301, "deferred"),
        ] {
            clock.set(start + Duration::seconds(age));
            for who in ["owner", "observer", "busy"] {
                let reply = apply(&db, who, "list", json!({}), "");
                let members = reply
                    .into_result::<marlotte_engine::api::crew::List>()
                    .unwrap();
                let rows = serde_json::to_value(members.members).unwrap();
                assert_eq!(rows.as_array().unwrap().len(), states.len());
                for (i, state) in states.iter().enumerate() {
                    let row = &rows[i];
                    assert_eq!(row["role"], *state);
                    assert_eq!(row["epoch"], 1);
                    assert_eq!(row["contact"], if i < 2 { route } else { "held" });
                    assert_eq!(
                        row["status"],
                        if i < 2 && route != "direct" {
                            "unknown"
                        } else {
                            *state
                        }
                    );
                }
            }
        }
        let refreshed = apply(
            &db,
            "busy",
            "presence",
            json!({"epoch":1,"status":"available"}),
            "refresh",
        );
        assert!(refreshed.ok);
        assert!(refreshed.result.unwrap()["member"].get("contact").is_none());
        let current = apply(&db, "observer", "list", json!({}), "")
            .result
            .unwrap();
        assert_eq!(current["members"][1]["contact"], "direct");
        assert_eq!(current["members"][1]["epoch"], 2);
    }

    #[test]
    fn both_pages_and_counts_observe_one_snapshot_during_ack() {
        // One self-addressed fixture appears on both sides of the same mailbox.
        // A concurrent ack must remove it from both, or neither, in one read.
        let tmp = tempfile::tempdir().unwrap();
        let db = Engine::open(tmp.path()).unwrap();
        let other = Engine::open(tmp.path()).unwrap();
        assert!(set(&db, "first-mate", "mate", 0, "create").ok);
        let message =
            json!({"scope":"voyage:local","role":"first-mate","epoch":1,"body":"private"});
        let sent = apply(&db, "mate", "leave", message, "send").result.unwrap();
        let read = || apply(&db, "mate", "inbox", json!({}), "").result.unwrap();
        let before = read();
        assert_eq!(before["incoming_count"], 1);
        assert_eq!(before["outgoing_count"], 1);
        assert_eq!(before["messages"][0]["id"], sent["id"]);
        assert_eq!(
            before["outgoing"][0],
            json!({"id":sent["id"],"scope":"voyage:local",
            "role":"first-mate","epoch":1})
        );
        let gate = Arc::new(std::sync::Barrier::new(2));
        let ready = gate.clone();
        let ack = std::thread::spawn(move || {
            ready.wait();
            apply(&other, "mate", "ack", sent, "ack")
        });
        gate.wait();
        let during = read();
        assert!(ack.join().unwrap().ok);
        let after = read();
        assert_eq!(
            after,
            json!({"messages":[],"outgoing":[],"incoming_count":0,"outgoing_count":0})
        );
        assert!(during == before || during == after);
    }

    #[test]
    fn wake_consumption_and_receipt_are_atomic_across_reopen() {
        let tmp = tempfile::tempdir().unwrap();
        let db = Engine::open(tmp.path()).unwrap();
        assert!(set(&db, "first-mate", "mate", 0, "mate").ok);
        let mut peer = slot("review", "worker", 0);
        peer["provider"] = json!("codex");
        assert!(apply(&db, "owner", "set", peer, "peer").ok);
        let note = apply(
            &db,
            "mate",
            "leave",
            json!({"scope":"voyage:local","role":"review","epoch":1,"body":"private"}),
            "note",
        )
        .result
        .unwrap();
        assert!(apply(&db, "mate", "wake", note.clone(), "request").ok);
        let before = unread(&db, "worker");
        let path = tmp.path().join("fleet.sqlite");
        let sql = rusqlite::Connection::open(path).unwrap();
        sql.execute_batch("CREATE TRIGGER cut BEFORE INSERT ON receipts WHEN NEW.op='crew.take_wake' BEGIN SELECT RAISE(ABORT,'cut'); END;").unwrap();
        assert!(!apply(&db, "worker", "take_wake", json!({}), "lost").ok);
        drop(db);
        sql.execute_batch("DROP TRIGGER cut").unwrap();
        let db = Engine::open(tmp.path()).unwrap();
        assert_eq!(
            apply(&db, "worker", "wakes", json!({}), "").result.unwrap(),
            json!({"pending":true})
        );
        let taken = apply(&db, "worker", "take_wake", json!({}), "take");
        assert_eq!(taken.result.unwrap(), note);
        drop(db);
        let db = Engine::open(tmp.path()).unwrap();
        assert_eq!(
            apply(&db, "worker", "take_wake", json!({}), "take")
                .receipt
                .id,
            taken.receipt.id
        );
        assert_eq!(
            apply(&db, "worker", "take_wake", json!({}), "new")
                .result
                .unwrap(),
            json!({"id":null})
        );
        assert_eq!(unread(&db, "worker"), before);
        assert!(apply(&db, "worker", "ack", note, "ack").ok);
        assert_eq!(
            sql.query_row("SELECT COUNT(*) FROM crew_wake", [], |r| r.get::<_, i64>(0))
                .unwrap(),
            0
        );
    }
}
