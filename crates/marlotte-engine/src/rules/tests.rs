//! Two Ships in one disposable Engine: `app`, which is software, and `cafe`, which is not. Every caller is proved
//! by a synthetic credential.
use super::*;
use crate::engine::Engine;
use crate::registry;
use marlotte_engine_api::{Call, CallerKind, Credential, ErrorCode, Reply};
use serde_json::{json, Value};
use std::cell::Cell;
use tempfile::TempDir;

struct Fixture {
    _dir: TempDir,
    engine: Engine,
    owner: Caller,
    keys: Cell<u32>,
}

fn hash(of: &str) -> String {
    registry::sha256_hex(of.as_bytes())
}

fn ok(reply: Reply) -> Value {
    assert!(reply.ok, "{:?}", reply.error);
    reply.result.unwrap()
}

fn reason(reply: Reply) -> String {
    let error = reply.error.expect("refused");
    error.details.get("reason").and_then(Value::as_str).unwrap_or(error.code.as_str()).to_owned()
}

/// An item whose content went from `before` to `after`; an empty string is no content at all.
fn part(name: &str, before: &str, after: &str) -> Value {
    let mut part = json!({ "name": name });
    for (key, text) in [("before", before), ("after", after)] {
        if !text.is_empty() {
            part[key] = json!(hash(text));
        }
    }
    part
}

fn judged(note: &str) -> Value {
    json!({ "kind": "judged", "note": note })
}

fn ran(check: &str, checked: u32, failing: &[&str]) -> Value {
    json!({ "kind": "ran", "check": hash(check), "checked": checked, "failing": failing, "log": hash("log") })
}

impl Fixture {
    fn new() -> Self {
        let dir = tempfile::tempdir().unwrap();
        let engine = Engine::open(dir.path()).unwrap();
        let owner = Caller::presenting(Credential::Owner { token_sha256: hash("synthetic") }, Some(501));
        engine.lock_db().execute("UPDATE crew_owner SET token_sha256 = ?1", [hash("synthetic")]).unwrap();
        let f = Self { _dir: dir, engine, owner, keys: Cell::new(0) };
        for ship in ["app", "cafe"] {
            for role in ["first-mate", "maker", "checker", "runner"] {
                ok(f.owner("crew.register", json!({ "scope": { "ship": ship }, "role": role, "title": role })));
                f.bind(ship, role);
            }
        }
        ok(f.owner("voyage.record", json!({ "voyage": "work", "kind": "voyage", "level": "recorded", "body": { "title": "Work", "status": "open" } })));
        f
    }

    fn run(&self, caller: &Caller, op: &str, input: Value) -> Reply {
        self.keys.set(self.keys.get() + 1);
        self.engine.dispatch(Call::new(op, input).with_idempotency_key(format!("k{}", self.keys.get())), caller)
    }

    fn owner(&self, op: &str, input: Value) -> Reply {
        self.run(&self.owner, op, input)
    }

    fn crew(&self, ship: &str, role: &str) -> Caller {
        Caller::presenting(Credential::Binding { token_sha256: hash(&format!("{role}@{ship}")) }, Some(501))
    }

    fn bind(&self, ship: &str, role: &str) {
        let claim = ok(self.run(
            &Caller::socket(CallerKind::Agent, "outside", Some(501)),
            "crew.claim",
            json!({ "scope": { "ship": ship }, "role": role, "provider": "Fixture", "harness": "Test", "label": role,
                    "token_sha256": hash(&format!("{role}@{ship}")) }),
        ));
        ok(self.owner("crew.bind", json!({ "claim": claim["claim"], "code": claim["code"] })));
    }

    fn assignment(&self, holder: &str) -> String {
        let body = json!({ "step": "s1", "holder": { "role": holder } });
        let entry = ok(self.owner("voyage.record", json!({ "voyage": "work", "kind": "assignment", "level": "recorded", "body": body })));
        entry["id"].as_str().unwrap().to_owned()
    }

    fn rule(&self, ship: &str, rule: &str, areas: &[&str], held_by: Value) -> Value {
        ok(self.owner("rules.save", rule_input(ship, rule, 0, areas, held_by, "enforced")))
    }

    /// An assignment for `maker`, planned by First mate.
    fn planned(&self, ship: &str, areas: &[&str]) -> String {
        let assignment = self.assignment("maker");
        ok(self.run(&self.crew(ship, "first-mate"), "rules.plan", plan_input(ship, &assignment, 0, areas)));
        assignment
    }

    fn submit(&self, ship: &str, assignment: &str, on: &str, parts: Value) -> String {
        let input = json!({ "ship": ship, "assignment": assignment, "work": { "on": on, "parts": parts } });
        ok(self.run(&self.crew(ship, "maker"), "rules.submit", input))["work"].as_str().unwrap().to_owned()
    }

    #[allow(clippy::too_many_arguments)]
    fn answer(&self, by: &Caller, ship: &str, assignment: &str, rule: &str, work: &str, outcome: &str, evidence: Value) -> Reply {
        let ready = self.ready(ship, assignment);
        let revision = ready["rules"].as_array().unwrap().iter().find(|r| r["rule"] == rule).map_or(json!(1), |r| r["revision"].clone());
        self.run(
            by,
            "rules.answer",
            json!({ "ship": ship, "assignment": assignment, "rule": rule, "revision": revision, "work": work, "outcome": outcome, "evidence": evidence }),
        )
    }

    /// The reviewer says the work keeps to its plan.
    fn keeps_to_plan(&self, ship: &str, assignment: &str, work: &str) {
        ok(self.answer(&self.crew(ship, "checker"), ship, assignment, PLAN_RULE, work, "holds", judged("Compared it with the plan.")));
    }

    fn ready(&self, ship: &str, assignment: &str) -> Value {
        ok(self.owner("rules.ready", json!({ "ship": ship, "assignment": assignment })))
    }

    fn state(&self, ship: &str, assignment: &str, rule: &str) -> String {
        let ready = self.ready(ship, assignment);
        let found = ready["rules"].as_array().unwrap().iter().find(|r| r["rule"] == rule);
        found.map_or("does not apply".to_owned(), |r| r["state"].as_str().unwrap().to_owned())
    }
}

fn rule_input(ship: &str, rule: &str, base: u32, areas: &[&str], held_by: Value, standing: &str) -> Value {
    json!({ "ship": ship, "rule": rule, "base": base, "statement": format!("About {rule}."), "source": { "kind": "owner", "words": "Exactly this." },
            "areas": areas, "held_by": held_by, "standing": standing })
}

fn plan_input(ship: &str, assignment: &str, base: u32, areas: &[&str]) -> Value {
    json!({ "ship": ship, "assignment": assignment, "base": base, "does": "Change one thing.", "areas": areas, "reviewer": "checker" })
}

fn program(check: &str) -> Value {
    json!({ "kind": "program", "role": "runner", "command": "run the tests", "check": hash(check) })
}

fn reviewer() -> Value {
    json!({ "kind": "reviewer", "role": "checker" })
}

/// The slice end to end in a Ship that is not software.
#[test]
fn a_cafe_menu_is_not_ready_until_its_rule_holds_and_a_change_makes_the_answer_stale() {
    let f = Fixture::new();
    f.rule("cafe", "menu-names-allergens", &["menu"], reviewer());
    f.rule("cafe", "suppliers-are-local", &["suppliers"], reviewer());
    let a = f.planned("cafe", &["menu"]);

    // The agent starts with only what applies, and the owner's words.
    let mine = ok(f.run(&f.crew("cafe", "maker"), "rules.list", json!({ "ship": "cafe", "assignment": a })));
    assert_eq!(mine["rules"].as_array().unwrap().len(), 1, "{mine}");
    assert_eq!(mine["rules"][0]["rule"], "menu-names-allergens");
    assert_eq!(mine["rules"][0]["words"], "Exactly this.");
    assert_eq!(mine["plan"]["holder"], "maker");
    assert_eq!(ok(f.owner("rules.list", json!({ "ship": "cafe" })))["rules"].as_array().unwrap().len(), 2);
    assert_eq!(f.ready("cafe", &a)["ready"], false, "no work yet");

    let work = f.submit("cafe", &a, "December menu", json!([part("menu/lunch", "soup", "soup, celery")]));
    f.keeps_to_plan("cafe", &a, &work);
    let waiting = f.ready("cafe", &a);
    assert_eq!(waiting["ready"], false);
    assert_eq!(waiting["needs"], json!(["menu-names-allergens has no answer: checker answers it. About menu-names-allergens."]));

    let checker = f.crew("cafe", "checker");
    ok(f.answer(&checker, "cafe", &a, "menu-names-allergens", &work, "holds", judged("Celery is marked.")));
    let ready = f.ready("cafe", &a);
    assert_eq!((&ready["ready"], &ready["needs"]), (&json!(true), &json!([])));
    assert_eq!(ready["rules"][1]["answered_by"], "agent:checker@cafe");

    // About to print something other than what was checked.
    let other = json!({ "on": "December menu", "parts": [part("menu/lunch", "soup", "soup, nuts")] });
    let asked = ok(f.owner("rules.ready", json!({ "ship": "cafe", "assignment": a, "work": other })));
    assert_eq!(asked["ready"], false);
    assert!(asked["needs"][0].as_str().unwrap().contains("changed after it was presented"));

    // The change, presented. The old answers no longer count, and cannot be given again for the old work.
    f.submit("cafe", &a, "December menu", json!([part("menu/lunch", "soup", "soup, nuts")]));
    assert_eq!(f.ready("cafe", &a)["ready"], false);
    assert_eq!(f.state("cafe", &a, "menu-names-allergens"), "stale");
    assert_eq!(f.state("cafe", &a, PLAN_RULE), "stale");
    assert_eq!(reason(f.answer(&checker, "cafe", &a, "menu-names-allergens", &work, "holds", judged("Still fine."))), "work_changed");

    // Exactly the earlier work again: what was answered for it stands, with nobody asked twice.
    f.submit("cafe", &a, "December menu", json!([part("menu/lunch", "soup", "soup, celery")]));
    assert_eq!(f.ready("cafe", &a)["ready"], true);
}

/// The slice in a software Ship: a rule held by a program takes a run of that check and nothing else.
#[test]
fn a_program_rule_takes_only_a_run_of_its_own_check() {
    let f = Fixture::new();
    f.rule("app", "tests-pass", &["crates"], program("v1"));
    let a = f.planned("app", &["crates/engine"]);
    let parts = json!([part("crates/engine/lib.rs", "old", "new")]);
    let work = f.submit("app", &a, "commit-1", parts.clone());
    f.keeps_to_plan("app", &a, &work);
    let runner = f.crew("app", "runner");
    let answer = |by: &Caller, work: &str, outcome: &str, evidence: Value| f.answer(by, "app", &a, "tests-pass", work, outcome, evidence);

    assert_eq!(reason(answer(&runner, &work, "holds", judged("Looks right."))), "needs_the_program");
    assert_eq!(reason(answer(&f.owner, &work, "holds", judged("Looks right."))), "needs_the_program");
    assert_eq!(reason(answer(&runner, &work, "holds", ran("always passes", 12, &[]))), "check_changed");
    assert_eq!(reason(answer(&runner, &work, "holds", ran("v1", 0, &[]))), "nothing_proved");
    assert_eq!(reason(answer(&runner, &work, "holds", ran("v1", 12, &["wiring"]))), "nothing_proved");
    ok(answer(&runner, &work, "not_run", ran("v1", 0, &[])));
    assert_eq!(f.state("app", &a, "tests-pass"), "unanswered", "a crash settles nothing");
    ok(answer(&runner, &work, "holds", ran("v1", 12, &[])));
    assert_eq!(f.ready("app", &a)["ready"], true);

    // The same change on a newer base: the run no longer counts, the judgement of the change does.
    let moved = f.submit("app", &a, "commit-2", parts.clone());
    assert_eq!(f.state("app", &a, "tests-pass"), "stale");
    assert_eq!(f.state("app", &a, PLAN_RULE), "holds");

    // A failure stands: running it until it passes gets nowhere.
    ok(answer(&runner, &moved, "broken", ran("v1", 12, &["wiring"])));
    ok(answer(&runner, &moved, "holds", ran("v1", 12, &[])));
    assert_eq!(f.state("app", &a, "tests-pass"), "broken");
    assert!(f.ready("app", &a)["needs"][0].as_str().unwrap().starts_with("tests-pass is broken"));

    // A changed check is a changed rule, so what the old one passed is stale.
    f.submit("app", &a, "commit-1", parts);
    assert_eq!(f.ready("app", &a)["ready"], true);
    ok(f.owner("rules.save", rule_input("app", "tests-pass", 1, &["crates"], program("v2"), "enforced")));
    assert_eq!(f.state("app", &a, "tests-pass"), "stale");
}

#[test]
fn crew_cannot_change_a_rule_or_answer_as_someone_else() {
    let f = Fixture::new();
    f.rule("cafe", "menu-names-allergens", &["menu"], reviewer());
    let a = f.planned("cafe", &["menu"]);
    let work = f.submit("cafe", &a, "today", json!([part("menu/lunch", "soup", "stew")]));
    let loosen = rule_input("cafe", "menu-names-allergens", 1, &["menu"], reviewer(), "retired");
    for role in ["first-mate", "maker", "checker"] {
        assert_eq!(reason(f.run(&f.crew("cafe", role), "rules.save", loosen.clone())), "owner_only", "{role}");
    }

    let answer = |by: &Caller, rule: &str| f.answer(by, "cafe", &a, rule, &work, "holds", judged("Fine."));
    for rule in ["menu-names-allergens", PLAN_RULE] {
        assert_eq!(reason(answer(&f.crew("cafe", "maker"), rule)), "own_work");
        assert_eq!(reason(answer(&f.crew("cafe", "first-mate"), rule)), "not_yours_to_answer");
        assert_eq!(reason(answer(&f.crew("app", "checker"), rule)), "forbidden", "a role of another Ship");
    }
    // Naming a role, or the owner, proves nothing, even marked as authenticated.
    for (kind, id) in [(CallerKind::Agent, "checker@cafe"), (CallerKind::Agent, "someone"), (CallerKind::Person, "owner")] {
        for authenticated in [false, true] {
            let mut fake = Caller::socket(kind, id, Some(501));
            fake.authenticated = authenticated;
            assert!(!answer(&fake, "menu-names-allergens").ok);
            for (op, input) in [
                ("rules.save", loosen.clone()),
                ("rules.plan", plan_input("cafe", &a, 1, &["menu", "till"])),
                ("rules.ready", json!({ "ship": "cafe", "assignment": a })),
                ("rules.list", json!({ "ship": "cafe" })),
            ] {
                assert_eq!(f.run(&fake, op, input).error.unwrap().code, ErrorCode::Forbidden, "{id} {op}");
            }
        }
    }
    for op in ["rules.list", "rules.ready"] {
        assert_eq!(reason(f.run(&f.crew("app", "checker"), op, json!({ "ship": "cafe", "assignment": a }))), "forbidden");
    }
    let theirs = json!({ "ship": "cafe", "assignment": a, "work": { "on": "today", "parts": [part("menu/lunch", "soup", "pie")] } });
    assert_eq!(reason(f.run(&f.crew("cafe", "checker"), "rules.submit", theirs.clone())), "not_the_holder");
    assert_eq!(reason(f.owner("rules.submit", theirs)), "not_the_holder");
    assert_eq!(f.state("cafe", &a, "menu-names-allergens"), "unanswered", "nothing above counted");
    let rules: u32 = f.engine.lock_db().query_row("SELECT count(*) FROM ship_rule", [], |r| r.get(0)).unwrap();
    assert_eq!(rules, 1);
}

/// A role limited to messages (A-013) can neither read a Ship's rules nor answer one.
#[test]
fn a_messaging_only_role_can_do_none_of_it() {
    let f = Fixture::new();
    f.rule("cafe", "menu-names-allergens", &["menu"], json!({ "kind": "reviewer", "role": "greeter" }));
    let role = ok(f.owner("crew.register", json!({ "scope": { "ship": "cafe" }, "role": "greeter", "title": "Greeter" })))["role"].clone();
    let preview = ok(f.owner("authority.preview_messaging_limit", json!({ "role": role })));
    ok(f.owner("authority.limit_to_messaging", json!({ "role": role, "pin": preview["pin"] })));
    f.bind("cafe", "greeter");
    let a = f.planned("cafe", &["menu"]);
    let work = f.submit("cafe", &a, "today", json!([part("menu/lunch", "soup", "stew")]));
    let greeter = f.crew("cafe", "greeter");
    assert_eq!(reason(f.answer(&greeter, "cafe", &a, "menu-names-allergens", &work, "holds", judged("Fine."))), "prohibited");
    assert_eq!(reason(f.run(&greeter, "rules.list", json!({ "ship": "cafe" }))), "prohibited");
}

/// Reviewer finding 1: an agent widened its own plan. Findings 2 and 4: work the plan does not say, or outside it.
#[test]
fn the_plan_is_not_the_workers_to_write_or_widen() {
    let f = Fixture::new();
    let a = f.assignment("maker");
    let maker = f.crew("cafe", "maker");
    let first_mate = f.crew("cafe", "first-mate");
    let work = json!({ "ship": "cafe", "assignment": a, "work": { "on": "today", "parts": [part("menu/lunch", "soup", "stew")] } });

    assert_eq!(f.ready("cafe", &a)["ready"], false);
    assert!(f.ready("cafe", &a)["needs"][0].as_str().unwrap().contains("no plan"));
    assert_eq!(reason(f.run(&maker, "rules.submit", work)), "needs_plan");
    assert_eq!(reason(f.run(&maker, "rules.plan", plan_input("cafe", &a, 0, &["menu"]))), "prohibited");
    let mut own = plan_input("cafe", &a, 0, &["menu"]);
    own["reviewer"] = json!("maker");
    assert_eq!(reason(f.run(&first_mate, "rules.plan", own)), "own_work");
    assert_eq!(reason(f.run(&first_mate, "rules.plan", plan_input("cafe", &a, 0, &[]))), "bad_input");
    // First mate doing the work does not plan it either.
    let theirs = f.assignment("first-mate");
    assert_eq!(reason(f.run(&first_mate, "rules.plan", plan_input("cafe", &theirs, 0, &["menu"]))), "own_work");
    let nobody = f.assignment("a-label");
    assert_eq!(reason(f.run(&first_mate, "rules.plan", plan_input("cafe", &nobody, 0, &["menu"]))), "holder_unregistered");

    ok(f.run(&first_mate, "rules.plan", plan_input("cafe", &a, 0, &["menu"])));
    assert_eq!(reason(f.run(&first_mate, "rules.plan", plan_input("cafe", &a, 1, &["menu", "till"]))), "escalation_requires_owner");

    let parts = json!([part("menu/lunch", "soup", "stew"), part("till/prices", "4", "5")]);
    let work = f.submit("cafe", &a, "today", parts);
    f.keeps_to_plan("cafe", &a, &work);
    let ready = f.ready("cafe", &a);
    assert_eq!(ready["ready"], false, "a yes from the reviewer does not widen the plan");
    assert!(ready["needs"][0].as_str().unwrap().starts_with("till/prices is outside the plan"));

    ok(f.owner("rules.plan", plan_input("cafe", &a, 1, &["menu", "till"])));
    assert_eq!(f.state("cafe", &a, PLAN_RULE), "stale", "a changed plan is asked about again");
    f.keeps_to_plan("cafe", &a, &work);
    assert_eq!(f.ready("cafe", &a)["ready"], true);
}

/// Reviewer finding 5, and rules that misquoted their source.
#[test]
fn a_rules_source_is_a_decision_the_owner_recorded_and_carries_its_words() {
    let f = Fixture::new();
    let decision = |caller: &Caller, status: &str| {
        let body = json!({ "question": "Allergens?", "status": status, "resolution": "Name every allergen, always.", "source": "owner in chat" });
        ok(f.run(caller, "voyage.record", json!({ "voyage": "work", "kind": "decision", "level": "recorded", "body": body })))["id"].clone()
    };
    let from = |entry: &Value, base: u32| {
        let mut input = rule_input("cafe", "menu-names-allergens", base, &["menu"], reviewer(), "enforced");
        input["source"] = json!({ "kind": "decision", "entry": entry });
        f.owner("rules.save", input)
    };
    // The socket's unproved "owner" is how an agent could invent one.
    let invented = decision(&Caller::socket(CallerKind::Person, "owner", Some(501)), "resolved");
    for entry in [invented, decision(&f.owner, "requested"), json!("ve_none")] {
        assert_eq!(reason(from(&entry, 0)), "not_the_owners_decision");
    }
    let made = decision(&f.owner, "resolved");
    assert_eq!(ok(from(&made, 0))["words"], "Name every allergen, always.");
    assert_eq!(reason(from(&made, 0)), "stale_revision", "a repeat after a lost reply makes no second rule");
    let named = rule_input("cafe", PLAN_RULE, 0, &[], reviewer(), "watching");
    assert_eq!(reason(f.owner("rules.save", named)), "bad_input");
}

/// Reviewer finding 6: a rule that matched by name missed new and renamed items.
#[test]
fn a_moved_or_new_item_brings_in_the_rules_that_might_be_about_it() {
    let f = Fixture::new();
    f.rule("app", "store-is-reviewed", &["src/store"], reviewer());
    let a = f.planned("app", &["docs", "src/other"]);
    let rule = "store-is-reviewed";
    f.submit("app", &a, "c", json!([part("docs/readme", "a", "b")]));
    assert_eq!(f.state("app", &a, rule), "does not apply");
    f.submit("app", &a, "c", json!([part("SRC/Store/x.rs", "a", "b")]));
    assert_eq!(f.state("app", &a, rule), "unanswered", "a narrow plan hides no rule the work reaches");
    let mut moved = part("src/other/x.rs", "a", "a");
    moved["was"] = json!("src/store/x.rs");
    f.submit("app", &a, "c", json!([moved]));
    let ready = f.ready("app", &a);
    assert_eq!(ready["rules"][1]["uncertain"], false, "its old name is in the rule's area");
    assert!(ready["needs"][0].as_str().unwrap().starts_with("src/store/x.rs is outside the plan"));
    f.submit("app", &a, "c", json!([part("src/other/new.rs", "", "a")]));
    assert_eq!(f.ready("app", &a)["rules"][1]["uncertain"], true, "a new item might be the store under another name");

    for bad in ["src/../src/store", "/src", "src//store", "", "src/store/"] {
        let input = json!({ "ship": "app", "assignment": a, "work": { "on": "c", "parts": [part(bad, "a", "b")] } });
        assert_eq!(reason(f.run(&f.crew("app", "maker"), "rules.submit", input)), "bad_input", "{bad}");
    }
}

/// A new rule can be tried before it stops anyone. One that nothing holds yet goes to the assignment's reviewer, never
/// to the owner.
#[test]
fn a_watched_rule_shows_and_blocks_nothing_and_an_unheld_one_goes_to_the_reviewer() {
    let f = Fixture::new();
    let held = || json!({ "kind": "nothing" });
    ok(f.owner("rules.save", rule_input("cafe", "calm-tone", 0, &[], held(), "watching")));
    let a = f.planned("cafe", &["menu"]);
    let work = f.submit("cafe", &a, "today", json!([part("menu/lunch", "soup", "stew")]));
    f.keeps_to_plan("cafe", &a, &work);
    assert_eq!(f.ready("cafe", &a)["ready"], true);
    assert_eq!(f.state("cafe", &a, "calm-tone"), "unanswered");

    ok(f.owner("rules.save", rule_input("cafe", "calm-tone", 1, &[], held(), "enforced")));
    assert_eq!(f.ready("cafe", &a)["needs"], json!(["calm-tone has no answer: checker answers it. About calm-tone."]));
    let checker = f.crew("cafe", "checker");
    for role in ["maker", "runner", "first-mate"] {
        assert!(!f.answer(&f.crew("cafe", role), "cafe", &a, "calm-tone", &work, "holds", judged("Calm.")).ok, "{role}");
    }
    ok(f.answer(&checker, "cafe", &a, "calm-tone", &work, "broken", judged("Too loud.")));
    assert_eq!(f.state("cafe", &a, "calm-tone"), "broken");
    ok(f.answer(&checker, "cafe", &a, "calm-tone", &work, "holds", judged("I misread it. Fine.")));
    let ready = f.ready("cafe", &a);
    assert_eq!(ready["ready"], true, "a reviewer corrects a judgement, and both stay on record");
    assert_eq!(ready["rules"][1]["answered_by"], "agent:checker@cafe");
    // Trying it again, or retiring it, keeps the answers.
    ok(f.owner("rules.save", rule_input("cafe", "calm-tone", 2, &["menu"], held(), "retired")));
    assert_eq!(f.state("cafe", &a, "calm-tone"), "does not apply");
}

/// An answer is reused for the same work under another assignment, but never to let someone pass their own work.
#[test]
fn an_answer_is_reused_across_assignments_unless_the_holder_gave_it() {
    let f = Fixture::new();
    f.rule("cafe", "menu-names-allergens", &["menu"], reviewer());
    let parts = json!([part("menu/lunch", "soup", "stew")]);
    let first = f.planned("cafe", &["menu"]);
    let work = f.submit("cafe", &first, "today", parts.clone());
    ok(f.answer(&f.crew("cafe", "checker"), "cafe", &first, "menu-names-allergens", &work, "holds", judged("Marked.")));

    let second = f.planned("cafe", &["menu"]);
    f.submit("cafe", &second, "tomorrow", parts.clone());
    assert_eq!(f.state("cafe", &second, "menu-names-allergens"), "holds");
    assert_eq!(f.state("cafe", &second, PLAN_RULE), "unanswered", "another plan is another question");

    let checkers = f.assignment("checker");
    let mut plan = plan_input("cafe", &checkers, 0, &["menu"]);
    plan["reviewer"] = json!("runner");
    ok(f.run(&f.crew("cafe", "first-mate"), "rules.plan", plan));
    let input = json!({ "ship": "cafe", "assignment": checkers, "work": { "on": "today", "parts": parts } });
    ok(f.run(&f.crew("cafe", "checker"), "rules.submit", input));
    assert_eq!(f.state("cafe", &checkers, "menu-names-allergens"), "unanswered");
    // The rule names the one doing this work, so the plan's reviewer answers instead.
    assert_eq!(f.ready("cafe", &checkers)["rules"][1]["answerer"], "runner");
}

/// The same key and input give the first reply, and the answers outlive a restart.
#[test]
fn a_retry_answers_once_and_a_restart_keeps_the_state() {
    let f = Fixture::new();
    f.rule("cafe", "menu-names-allergens", &["menu"], reviewer());
    let a = f.planned("cafe", &["menu"]);
    let work = f.submit("cafe", &a, "today", json!([part("menu/lunch", "soup", "stew")]));
    f.keeps_to_plan("cafe", &a, &work);
    let input = json!({ "ship": "cafe", "assignment": a, "rule": "menu-names-allergens", "revision": 1, "work": work,
                        "outcome": "holds", "evidence": judged("Marked.") });
    let send = |input: &Value| f.engine.dispatch(Call::new("rules.answer", input.clone()).with_idempotency_key("once"), &f.crew("cafe", "checker"));
    let first = ok(send(&input));
    assert_eq!(ok(send(&input)), first);
    let mut other = input.clone();
    other["outcome"] = json!("broken");
    assert_eq!(reason(send(&other)), "idempotency_key_reused");

    let before = f.ready("cafe", &a);
    assert_eq!(before["ready"], true);
    let Fixture { _dir: dir, engine, .. } = f;
    drop(engine);
    std::fs::remove_file(dir.path().join("private/owner.token")).unwrap();
    let engine = Engine::open(dir.path()).unwrap();
    let checker = Caller::presenting(Credential::Binding { token_sha256: hash("checker@cafe") }, Some(501));
    let after = engine.dispatch(Call::new("rules.ready", json!({ "ship": "cafe", "assignment": a })), &checker);
    assert_eq!(ok(after), before);
}
