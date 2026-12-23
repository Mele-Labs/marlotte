//! The independent review's attacks on Ship decisions.
use super::super::rules::tests::*;
use marlotte_engine_api::{Call, Caller, CallerKind, Reply, PLAN_RULE};
use serde_json::{json, Value};

use crate::engine::Engine;

fn named(d: &str, r: u32) -> Value {
    json!({ "decision": d, "revision": r })
}
fn drafted(f: &Fixture, by: &str, d: &str, base: u32, words: &str, more: Value) -> Reply {
    let mut i = json!({ "ship": "cafe", "decision": d, "base": base, "question": "How?", "words": words });
    more.as_object().into_iter().flatten().for_each(|(k, v)| i[k] = v.clone());
    f.run(&f.crew("cafe", by), "decisions.draft", i)
}
fn save(f: &Fixture, d: &str, base: u32, words: &str, replaces: Value) -> Reply {
    let mut i = decision_input("cafe", d, base, words);
    if !replaces.is_null() {
        i["replaces"] = replaces;
    }
    f.owner("decisions.save", i)
}
fn read(f: &Fixture, d: &str) -> Value {
    ok(f.owner("decisions.read", json!({ "ship": "cafe", "decision": d })))
}
fn entry(f: &Fixture, by: &Caller, earlier: Option<&Value>, status: &str, words: &str) -> Value {
    let mut i = json!({ "voyage": "work", "kind": "decision", "level": "recorded",
        "body": { "question": "Which?", "status": status, "resolution": words, "source": "owner in chat" } });
    if let Some(e) = earlier {
        i["supersedes"] = e.clone();
    }
    ok(f.run(by, "voyage.record", i))["id"].clone()
}
fn from(f: &Fixture, d: &str, e: &Value) -> Reply {
    f.owner("decisions.save", json!({ "ship": "cafe", "decision": d, "base": 0, "from": { "kind": "voyage", "entry": e } }))
}
/// Runs `call` on another Engine over the same store just before this one's next write.
fn race(f: &Fixture, by: Caller, op: &'static str, input: Value) {
    let home = f.engine.home().to_owned();
    f.engine.before_next_write(move || {
        let other = Engine::open(&home).unwrap();
        other.lock_db().execute("UPDATE crew_owner SET token_sha256 = ?1", [hash("synthetic")]).unwrap();
        ok(other.dispatch(Call::new(op, input).with_idempotency_key("race"), &by));
    });
}

#[test]
fn confirm_racing_a_newer_draft_keeps_the_words_the_owner_named() {
    let f = Fixture::new();
    let seen = ok(drafted(&f, "checker", "soup", 0, "Seen.", Value::Null));
    race(&f, f.crew("cafe", "checker"), "decisions.draft",
        json!({ "ship": "cafe", "decision": "soup", "base": 0, "question": "How?", "words": "Swapped." }));
    let made = ok(f.owner("decisions.confirm", json!({ "ship": "cafe", "draft": seen["draft"] })));
    assert_eq!(made["decision"]["words"], "Seen.");
    // The swapped draft can no longer be confirmed, nor over a decision the owner saves meanwhile.
    let late = ok(drafted(&f, "checker", "soup", 1, "Late.", Value::Null));
    race(&f, f.owner.clone(), "decisions.save", decision_input("cafe", "soup", 1, "Owner's."));
    assert_eq!(reason(f.owner("decisions.confirm", json!({ "ship": "cafe", "draft": late["draft"] }))), "stale_revision");
    assert_eq!(read(&f, "soup")["decision"]["words"], "Owner's.");
}

#[test]
fn a_crew_authored_resolution_is_never_the_owners() {
    let f = Fixture::with(&["cafe"]);
    let mate = f.crew("cafe", "first-mate");
    let e = entry(&f, &mate, None, "resolved", "Owner said yes.");
    assert_eq!(reason(from(&f, "yes", &e)), "not_the_owners_decision");
    // A crew entry that replaces the owner's ends it as a source.
    let mine = entry(&f, &f.owner, None, "resolved", "No.");
    entry(&f, &mate, Some(&mine), "resolved", "Yes.");
    assert_eq!(reason(from(&f, "no", &mine)), "not_the_owners_decision");
}

#[test]
fn no_loop_or_fork_of_replacements() {
    let f = Fixture::new();
    for d in ["a", "b", "c"] {
        ok(save(&f, d, 0, d, Value::Null));
    }
    ok(save(&f, "b", 1, "b", named("a", 1)));
    ok(save(&f, "c", 1, "c", named("b", 2)));
    assert_eq!(reason(save(&f, "a", 1, "a", named("c", 2))), "replaced");
    assert_eq!(reason(save(&f, "c", 2, "c", named("a", 1))), "replaced");
    assert_eq!(reason(save(&f, "d", 0, "d", named("b", 2))), "replaced");
    ok(save(&f, "c", 2, "c", Value::Null));
    assert_eq!(read(&f, "b")["replaced_by"], named("c", 2));
    ok(drafted(&f, "checker", "x", 0, "x", Value::Null));
    // Direct SQL says the same.
    let db = f.engine.lock_db();
    for (verb, d, r, by, at) in [("INSERT", "a", 2, "'c'", "3"), ("INSERT OR REPLACE", "c", 4, "'a'", "1"), ("INSERT OR IGNORE", "a", 2, "NULL", "NULL"), ("REPLACE", "c", 3, "NULL", "NULL")] {
        let sql = format!("{verb} INTO ship_decision VALUES ('cafe','{d}',{r},'{{}}',{by},{at},'x','r',1)");
        assert!(db.execute_batch(&sql).is_err(), "{sql}");
    }
    for sql in ["UPDATE OR REPLACE ship_decision SET revision = 9", "DELETE FROM ship_decision", "UPDATE decision_draft SET content = 'x'",
        "INSERT INTO ship_decision VALUES ('cafe','c',4,'{}',NULL,NULL,'x','r',1) ON CONFLICT DO UPDATE SET content = 'x'; INSERT INTO ship_decision VALUES ('cafe','c',4,'{}',NULL,NULL,'x','r',1) ON CONFLICT DO UPDATE SET content = 'x'"] {
        assert!(db.execute_batch(sql).is_err(), "{sql}");
    }
}

/// One question, asked then resolved, must not become two decisions.
#[test]
fn a_question_is_recorded_once_however_its_entries_supersede() {
    let f = Fixture::new();
    let asked = entry(&f, &f.owner, None, "requested", "");
    let settled = entry(&f, &f.owner, Some(&asked), "resolved", "All.");
    ok(from(&f, "first", &settled));
    let mut own = decision_input("cafe", "second", 0, "None.");
    own["from"]["asked_in"] = asked;
    let by_asked = f.owner("decisions.save", own);
    let changed = entry(&f, &f.owner, Some(&settled), "resolved", "Some.");
    let by_changed = from(&f, "third", &changed);
    assert_eq!((by_asked.ok, by_changed.ok), (false, false), "one question, three live decisions");
}

/// Once its decision is replaced, the same entry can't bring the old words back as a live decision.
#[test]
fn a_replaced_decisions_entry_is_not_recorded_again() {
    let f = Fixture::new();
    let settled = entry(&f, &f.owner, None, "resolved", "Old words.");
    ok(from(&f, "first", &settled));
    ok(save(&f, "next", 0, "New words.", named("first", 1)));
    assert!(!from(&f, "again", &settled).ok, "the old words are live again beside the new ones");
}

/// With two Ships a role can read no Voyage, so decisions must not tell it one's name or which ids exist.
#[test]
fn asked_in_tells_a_role_nothing_of_a_voyage_it_cannot_read() {
    let f = Fixture::new();
    let checker = f.crew("cafe", "checker");
    let blocked = f.run(&checker, "voyage.brief", json!({ "voyage": "work" }));
    assert!(!blocked.ok, "the premise: it cannot read the Voyage");
    let e = entry(&f, &f.owner, None, "resolved", "All.");
    let real = drafted(&f, "checker", "guess", 0, "x", json!({ "asked_in": e }));
    let fake = drafted(&f, "checker", "guess", 0, "x", json!({ "asked_in": "ve_none" }));
    ok(from(&f, "soup", &e));
    let shown = ok(f.run(&checker, "decisions.list", json!({ "ship": "cafe" }))).to_string();
    let leaks = [("oracle", real.ok != fake.ok), ("voyage name", shown.contains("\"work\"")), ("entry id", shown.contains(e.as_str().unwrap()))];
    assert!(leaks.iter().all(|(_, l)| !l), "{leaks:?}");
}

#[test]
fn words_come_back_exactly_through_every_route() {
    let f = Fixture::new();
    let words = "\u{feff}\r\n\u{202e}e\u{301}\u{e9}\u{85}\u{2028}\u{0}".trim_end_matches('\0').to_owned() + "\u{1}\u{fffd}\u{10ffff}  ";
    let d = ok(drafted(&f, "checker", "a", 0, &words, Value::Null));
    assert_eq!(ok(f.owner("decisions.confirm", json!({ "ship": "cafe", "draft": d["draft"] })))["decision"]["words"], json!(words));
    ok(from(&f, "b", &entry(&f, &f.owner, None, "resolved", &words)));
    assert_eq!(read(&f, "b")["decision"]["words"], json!(words));
    let mut rule = rule_input("cafe", "r", 0, &["menu"], reviewer(), "enforced");
    rule["source"] = named("b", 1);
    assert_eq!(ok(f.owner("rules.save", rule))["words"], json!(words));
    assert_eq!(reason(save(&f, "nul", 0, "a\0b", Value::Null)), "bad_input");
    let reopened = Engine::open(f.engine.home()).unwrap();
    let got = reopened.dispatch(Call::new("decisions.list", json!({ "ship": "cafe" })), &f.crew("cafe", "checker"));
    assert_eq!(ok(got)["decisions"][0]["words"], json!(words));
    for (n, good) in [(4096, true), (4097, false)] {
        assert_eq!(drafted(&f, "maker", &format!("n{n}"), 0, &"a".repeat(n), Value::Null).ok, good);
    }
}

/// First mate alone can't shed "broken" about a rule or a plan by what the plan follows.
#[test]
fn broken_is_not_shed_by_what_a_plan_follows() {
    let f = Fixture::new();
    let mate = f.crew("cafe", "first-mate");
    f.rule("cafe", "calm", &["menu"], reviewer());
    let a = f.planned("cafe", &["menu"]);
    let item = json!([part("menu/lunch", "soup", "stew")]);
    let work = f.submit("cafe", &a, "today", item.clone());
    let checker = f.crew("cafe", "checker");
    for rule in ["calm", PLAN_RULE] {
        ok(f.answer(&checker, "cafe", &a, rule, &work, "broken", judged("No.")));
    }
    let mut change = plan_input("cafe", &a, 1, &["menu"]);
    change["follows"] = json!([named("house", 1)]);
    assert_eq!(reason(f.run(&mate, "rules.plan", change.clone())), "escalation_requires_owner");
    let b = f.replacing(Some(&a), "cafe", "maker");
    (change["assignment"], change["base"]) = (json!(b), json!(0));
    assert_eq!(reason(f.run(&mate, "rules.plan", change.clone())), "escalation_requires_owner");
    // An unrelated new assignment.
    let c = f.assignment("cafe", "maker");
    change["assignment"] = json!(c);
    ok(f.run(&mate, "rules.plan", change));
    f.submit("cafe", &c, "today", item);
    assert_eq!(f.state("cafe", &c, "calm"), "broken");
    assert_eq!(f.state("cafe", &c, PLAN_RULE), "broken", "same work, same sentence, one more decision followed");
}

#[test]
fn other_ships_and_unproved_callers_learn_nothing() {
    let f = Fixture::new();
    ok(f.owner("decisions.save", decision_input("app", "secret", 0, "App only.")));
    let app = ok(f.run(&f.crew("app", "checker"), "decisions.draft", json!({ "ship": "app", "decision": "hid", "base": 0, "question": "Q", "words": "W" })));
    let me = f.crew("cafe", "checker");
    let there = f.run(&me, "decisions.drafts", json!({ "ship": "cafe", "before": app["draft"] })).error.unwrap();
    let gone = f.run(&me, "decisions.drafts", json!({ "ship": "cafe", "before": "dd_none" })).error.unwrap();
    assert_eq!(there.code, gone.code);
    for ship in ["app", "nowhere"] {
        assert_eq!(reason(f.run(&me, "decisions.read", json!({ "ship": ship, "decision": "secret" }))), "forbidden");
    }
    assert_eq!(reason(drafted(&f, "checker", "x", 0, "x", json!({ "replaces": named("secret", 1) }))), "not_found");
    let nobody = Caller::socket(CallerKind::Person, "owner", Some(501));
    assert!(!f.run(&nobody, "decisions.list", json!({ "ship": "cafe" })).ok);
}

/// Direct SQL: what the frozen tables let in. Each `true` is a row that can never be corrected.
#[test]
fn direct_rows_that_cannot_be_read_are_refused() {
    let f = Fixture::new();
    ok(drafted(&f, "checker", "x", 0, "x", Value::Null));
    let took = {
        let db = f.engine.lock_db();
        let mut took = vec![];
        for (what, sql) in [
            ("not JSON", "INSERT INTO ship_decision VALUES ('cafe','bad',1,'not json',NULL,NULL,'x','r',1)"),
            ("other name inside", r#"INSERT INTO ship_decision VALUES ('cafe','mine',1,'{"decision":"other","revision":7,"question":"q","words":"w","decided_at":"x"}',NULL,NULL,'x','r',1)"#),
            ("draft past every seq", "INSERT INTO decision_draft SELECT 9223372036854775807,'dd_z',ship,'y',0,content,drafted_by,binding,receipt,1 FROM decision_draft LIMIT 1"),
        ] {
            if db.execute_batch(sql).is_ok() {
                took.push(what);
            }
        }
        took
    };
    let list = f.owner("decisions.list", json!({ "ship": "cafe" }));
    let e = entry(&f, &f.owner, None, "resolved", "All.");
    let save = from(&f, "after", &e);
    assert!(took.is_empty() && list.ok && save.ok, "{took:?} list {:?} save {:?}", list.error, save.error);
}

// ---- Recheck of ff9ff90b ----

/// Rollbacks, refused rows and two Engines leave every numbered table writable, with no gap.
#[test]
fn aborted_and_competing_writes_leave_the_tables_writable() {
    let f = Fixture::with(&["cafe"]);
    let other = Engine::open(f.engine.home()).unwrap();
    f.engine.lock_db().execute("UPDATE crew_owner SET token_sha256 = ?1", [hash("synthetic")]).unwrap();
    let a = f.planned("cafe", &["menu"]);
    let copy = |t: &str, col: &str| format!("INSERT INTO {t} SELECT NULL, {col} FROM {t} LIMIT 1");
    let cols = "'dd_x'||random(), ship, decision, base, content, drafted_by, binding, receipt, drafted_at";
    for n in 0..4 {
        ok(drafted(&f, "checker", &format!("d{n}"), 0, "x", Value::Null));
        let work = f.submit("cafe", &a, &format!("t{n}"), json!([part("menu/lunch", "a", &format!("b{n}"))]));
        ok(f.answer(&f.crew("cafe", "checker"), "cafe", &a, PLAN_RULE, &work, "holds", judged("Fine.")));
        {
            let db = f.engine.lock_db();
            // Rolled back whole, rolled back to a savepoint, many at once, and refused partway.
            db.execute_batch(&format!("BEGIN; {0}; {0}; ROLLBACK; BEGIN; {0}; SAVEPOINT s; {0}; {0}; ROLLBACK TO s; {0}; COMMIT", copy("decision_draft", cols))).unwrap();
            db.execute_batch(&format!("INSERT INTO decision_draft SELECT NULL, {cols} FROM decision_draft")).unwrap();
            assert!(db.execute_batch(&format!("INSERT INTO decision_draft SELECT 1 + (SELECT max(seq) FROM decision_draft) + 2 * (seq - 1), {cols} FROM decision_draft")).is_err());
            for t in ["decision_draft", "rule_work", "rule_answer"] {
                for verb in ["INSERT", "INSERT OR REPLACE", "INSERT OR IGNORE", "INSERT OR FAIL"] {
                    let names: Vec<String> = db.prepare(&format!("SELECT * FROM {t}")).unwrap().column_names().iter().skip(1).map(|c| if *c == "id" { "'z'||random()".to_owned() } else { (*c).to_owned() }).collect();
                    for seq in ["9223372036854775807", "(SELECT max(seq) + 2 FROM T)"] {
                        assert!(db.execute_batch(&format!("{verb} INTO {t} SELECT {}, {} FROM {t} LIMIT 1", seq.replace('T', t), names.join(", "))).is_err(), "{t} {verb} {seq}");
                    }
                }
            }
            db.execute_batch("VACUUM").unwrap();
        }
        let i = json!({ "ship": "cafe", "decision": format!("o{n}"), "base": 0, "question": "How?", "words": "x" });
        ok(other.dispatch(Call::new("decisions.draft", i).with_idempotency_key(format!("o{n}")), &f.crew("cafe", "maker")));
        for t in ["decision_draft", "rule_work", "rule_answer"] {
            let whole: bool = f.engine.lock_db().query_row(&format!("SELECT count(*) = max(seq) AND min(seq) = 1 FROM {t}"), [], |r| r.get(0)).unwrap();
            assert!(whole, "{t}");
        }
    }
}

/// Each longest and strangest value a caller may send is stored, whatever SQLite thinks of its JSON.
#[test]
fn what_the_engine_accepts_the_tables_accept() {
    let f = Fixture::new();
    let name = "a".repeat(64);
    let odd = "\u{1}\u{7f}\u{85}\u{2028}\u{ffff}\u{10ffff}\"\\'e\u{301}".to_owned();
    let big = "\u{1}".repeat(4096);
    ok(drafted(&f, "checker", &name, 0, &big, Value::Null));
    for base in 0..3 {
        ok(save(&f, &name, base, if base == 1 { &odd } else { &big }, Value::Null));
    }
    let mut rule = rule_input("cafe", &name, 0, &["caf\u{e9}/\u{1f35c}"], json!({ "kind": "program", "role": "runner", "command": odd, "check": hash("c") }), "enforced");
    rule["statement"] = json!(odd);
    rule["source"] = named(&name, 3);
    ok(f.owner("rules.save", rule));
    let a = f.assignment("cafe", "maker");
    let mut plan = plan_input("cafe", &a, 0, &["caf\u{e9}/\u{1f35c}"]);
    plan["does"] = json!(odd);
    ok(f.run(&f.crew("cafe", "first-mate"), "rules.plan", plan));
    let work = f.submit("cafe", &a, "t", json!([part("caf\u{e9}/\u{1f35c}/e\u{301}\"\\", "a", "b")]));
    ok(f.answer(&f.crew("cafe", "checker"), "cafe", &a, PLAN_RULE, &work, "holds", judged(&odd)));
}

/// `asked_in` after the right to read its Voyage goes: lists, reads, the same draft again and a replayed key.
#[test]
fn asked_in_is_silent_once_the_voyage_cannot_be_read() {
    let f = Fixture::with(&["cafe"]);
    let (checker, maker) = (f.crew("cafe", "checker"), f.crew("cafe", "maker"));
    let e = entry(&f, &f.owner, None, "requested", "");
    let input = json!({ "ship": "cafe", "decision": "soup", "base": 0, "question": "How?", "words": "x", "asked_in": e });
    let send = |by: &Caller, key: &str| f.engine.dispatch(Call::new("decisions.draft", input.clone()).with_idempotency_key(key), by);
    let draft = ok(send(&checker, "one"));
    ok(f.owner("crew.register", json!({ "scope": { "ship": "app" }, "role": "x", "title": "x" })));
    let id = e.as_str().unwrap();
    let replies = |by: &Caller| {
        ["decisions.drafts", "decisions.list"].map(|op| f.run(by, op, json!({ "ship": "cafe" }))).into_iter()
            .chain([f.run(by, "decisions.read", json!({ "ship": "cafe", "decision": "soup" })), f.run(by, "rules.list", json!({ "ship": "cafe" }))])
            .map(|r| serde_json::to_string(&r).unwrap()).collect::<Vec<_>>()
    };
    let quiet = |all: Vec<String>| all.iter().for_each(|r| assert!(!r.contains(id) && !r.contains("\"work\""), "{r}"));
    quiet(replies(&checker));
    ok(f.owner("decisions.confirm", json!({ "ship": "cafe", "draft": draft["draft"] })));
    quiet(replies(&checker));
    quiet(replies(&maker));
    let late = send(&maker, "two").error.unwrap(); assert!(!late.message.contains(id), "{late:?}");
}

/// A reviewer's yes for one plan is not undone by their yes for another with the same words.
#[test]
fn a_yes_under_other_decisions_does_not_undo_one() {
    let f = Fixture::with(&["cafe"]);
    let item = json!([part("menu/lunch", "soup", "stew")]);
    let a = f.planned("cafe", &["menu"]);
    let work = f.submit("cafe", &a, "today", item.clone());
    f.keeps_to_plan("cafe", &a, &work);
    let c = f.assignment("cafe", "maker");
    let mut plan = plan_input("cafe", &c, 0, &["menu"]);
    plan["follows"] = json!([named("house", 1)]);
    ok(f.run(&f.crew("cafe", "first-mate"), "rules.plan", plan));
    let work = f.submit("cafe", &c, "today", item);
    assert_eq!(f.state("cafe", &c, PLAN_RULE), "unanswered");
    f.keeps_to_plan("cafe", &c, &work);
    assert_eq!((f.state("cafe", &a, PLAN_RULE).as_str(), f.state("cafe", &c, PLAN_RULE).as_str()), ("holds", "holds"));
}

/// Valid JSON that is no decision, which direct SQL can still store, is named and hides nothing else. The review's
/// test asked the table to refuse it, but schema 10's SQL is frozen.
#[test]
fn valid_json_that_is_no_decision_is_named_and_the_rest_listed() {
    let f = Fixture::with(&["cafe"]);
    f.engine
        .lock_db()
        .execute_batch(r#"INSERT INTO ship_decision VALUES ('cafe','mine',1,'{"decision":"mine","revision":1}',NULL,NULL,'x','r',1)"#)
        .unwrap();
    ok(save(&f, "after", 0, "x", Value::Null));
    let list = ok(f.owner("decisions.list", json!({ "ship": "cafe" })));
    let names: Vec<&str> = list["decisions"].as_array().unwrap().iter().map(|d| d["decision"].as_str().unwrap()).collect();
    assert_eq!((names, &list["unreadable"]), (vec!["after", "house"], &json!([{ "decision": "mine", "revision": 1 }])));
}
