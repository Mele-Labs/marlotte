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
