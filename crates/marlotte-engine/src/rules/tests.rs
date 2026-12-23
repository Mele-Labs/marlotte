//! Two Ships in one disposable Engine: `app`, which is software, and `cafe`, which is not. Every caller is proved
//! by a synthetic credential.
use super::*;
use crate::engine::Engine;
use crate::registry;
use marlotte_engine_api::{Call, CallerKind, Credential, ErrorCode, Reply};
use serde_json::{json, Value};
use std::cell::Cell;
use tempfile::TempDir;

pub(crate) struct Fixture {
    _dir: TempDir,
    pub(crate) engine: Engine,
    pub(crate) owner: Caller,
    keys: Cell<u32>,
}

pub(crate) fn hash(of: &str) -> String {
    registry::sha256_hex(of.as_bytes())
}

pub(crate) fn ok(reply: Reply) -> Value {
    assert!(reply.ok, "{:?}", reply.error);
    reply.result.unwrap()
}

pub(crate) fn reason(reply: Reply) -> String {
    let error = reply.error.expect("refused");
    error.details.get("reason").and_then(Value::as_str).unwrap_or(error.code.as_str()).to_owned()
}

/// An item whose content went from `before` to `after`; an empty string is no content at all.
pub(crate) fn part(name: &str, before: &str, after: &str) -> Value {
    let mut part = json!({ "name": name });
    for (key, text) in [("before", before), ("after", after)] {
        if !text.is_empty() {
            part[key] = json!(hash(text));
        }
    }
    part
}

pub(crate) fn judged(note: &str) -> Value {
    json!({ "kind": "judged", "note": note })
}

fn ran(check: &str, checked: u32, failing: &[&str]) -> Value {
    json!({ "kind": "ran", "check": hash(check), "checked": checked, "failing": failing, "log": hash("log") })
}

impl Fixture {
    pub(crate) fn new() -> Self {
        Self::with(&["app", "cafe"])
    }

    pub(crate) fn with(ships: &[&str]) -> Self {
        let dir = tempfile::tempdir().unwrap();
        let engine = Engine::open(dir.path()).unwrap();
        let owner = Caller::presenting(Credential::Owner { token_sha256: hash("synthetic") }, Some(501));
        engine.lock_db().execute("UPDATE crew_owner SET token_sha256 = ?1", [hash("synthetic")]).unwrap();
        let f = Self { _dir: dir, engine, owner, keys: Cell::new(0) };
        for ship in ships {
            for role in ["first-mate", "maker", "checker", "runner"] {
                ok(f.owner("crew.register", json!({ "scope": { "ship": ship }, "role": role, "title": role })));
                f.bind(ship, role);
            }
        }
        for ship in ships {
            ok(f.owner("decisions.save", decision_input(ship, "house", 0, "Exactly this.")));
        }
        ok(f.owner("voyage.record", json!({ "voyage": "work", "kind": "voyage", "level": "recorded", "body": { "title": "Work", "status": "open" } })));
        f
    }

    pub(crate) fn run(&self, caller: &Caller, op: &str, input: Value) -> Reply {
        self.keys.set(self.keys.get() + 1);
        self.engine.dispatch(Call::new(op, input).with_idempotency_key(format!("k{}", self.keys.get())), caller)
    }

    pub(crate) fn owner(&self, op: &str, input: Value) -> Reply {
        self.run(&self.owner, op, input)
    }

    pub(crate) fn crew(&self, ship: &str, role: &str) -> Caller {
        Caller::presenting(Credential::Binding { token_sha256: hash(&format!("{role}@{ship}")) }, Some(501))
    }

    pub(crate) fn bind(&self, ship: &str, role: &str) {
        let claim = ok(self.run(
            &Caller::socket(CallerKind::Agent, "outside", Some(501)),
            "crew.claim",
            json!({ "scope": { "ship": ship }, "role": role, "provider": "Fixture", "harness": "Test", "label": role,
                    "token_sha256": hash(&format!("{role}@{ship}")) }),
        ));
        ok(self.owner("crew.bind", json!({ "claim": claim["claim"], "code": claim["code"] })));
    }

    pub(crate) fn assignment(&self, ship: &str, holder: &str) -> String {
        self.replacing(None, ship, holder)
    }

    pub(crate) fn replacing(&self, earlier: Option<&str>, ship: &str, holder: &str) -> String {
        let entry = ok(self.owner("voyage.record", assignment_input(earlier, Some(ship), holder)));
        entry["id"].as_str().unwrap().to_owned()
    }

    /// First mate plans an assignment.
    pub(crate) fn plans(&self, ship: &str, assignment: &str, areas: &[&str], reviewer: &str) -> Reply {
        let mut plan = plan_input(ship, assignment, 0, areas);
        plan["reviewer"] = json!(reviewer);
        self.run(&self.crew(ship, "first-mate"), "rules.plan", plan)
    }

    fn planned_for(&self, ship: &str, holder: &str, areas: &[&str], reviewer: &str) -> String {
        let assignment = self.assignment(ship, holder);
        ok(self.plans(ship, &assignment, areas, reviewer));
        assignment
    }

    fn submit_as(&self, by: &str, ship: &str, assignment: &str, on: &str, parts: Value) -> Reply {
        let mut input = json!({ "ship": ship, "assignment": assignment, "work": { "on": on, "parts": parts } });
        if parts == json!([]) {
            input["work"]["changed_nothing"] = json!(true);
        }
        self.run(&self.crew(ship, by), "rules.submit", input)
    }

    pub(crate) fn rule(&self, ship: &str, rule: &str, areas: &[&str], held_by: Value) -> Value {
        ok(self.owner("rules.save", rule_input(ship, rule, 0, areas, held_by, "enforced")))
    }

    /// An assignment for `maker`, planned by First mate.
    pub(crate) fn planned(&self, ship: &str, areas: &[&str]) -> String {
        self.planned_for(ship, "maker", areas, "checker")
    }

    pub(crate) fn submit(&self, ship: &str, assignment: &str, on: &str, parts: Value) -> String {
        ok(self.submit_as("maker", ship, assignment, on, parts))["work"].as_str().unwrap().to_owned()
    }

    #[allow(clippy::too_many_arguments)]
    pub(crate) fn answer(&self, by: &Caller, ship: &str, assignment: &str, rule: &str, work: &str, outcome: &str, evidence: Value) -> Reply {
        let ready = self.ready(ship, assignment);
        let revision = ready["rules"].as_array().unwrap().iter().find(|r| r["rule"] == rule).map_or(json!(1), |r| r["revision"].clone());
        self.run(
            by,
            "rules.answer",
            json!({ "ship": ship, "assignment": assignment, "rule": rule, "revision": revision, "work": work, "outcome": outcome, "evidence": evidence }),
        )
    }

    /// The reviewer says the work keeps to its plan.
    pub(crate) fn keeps_to_plan(&self, ship: &str, assignment: &str, work: &str) {
        ok(self.answer(&self.crew(ship, "checker"), ship, assignment, PLAN_RULE, work, "holds", judged("Compared it with the plan.")));
    }

    pub(crate) fn ready(&self, ship: &str, assignment: &str) -> Value {
        ok(self.owner("rules.ready", json!({ "ship": ship, "assignment": assignment })))
    }

    pub(crate) fn check(&self, ship: &str, assignment: &str, rule: &str) -> Value {
        self.ready(ship, assignment)["rules"].as_array().unwrap().iter().find(|r| r["rule"] == rule).unwrap().clone()
    }

    pub(crate) fn state(&self, ship: &str, assignment: &str, rule: &str) -> String {
        let ready = self.ready(ship, assignment);
        let found = ready["rules"].as_array().unwrap().iter().find(|r| r["rule"] == rule);
        found.map_or("does not apply".to_owned(), |r| r["state"].as_str().unwrap().to_owned())
    }
}

pub(crate) fn rule_input(ship: &str, rule: &str, base: u32, areas: &[&str], held_by: Value, standing: &str) -> Value {
    json!({ "ship": ship, "rule": rule, "base": base, "statement": format!("About {rule}."), "source": { "decision": "house", "revision": 1 },
            "areas": areas, "held_by": held_by, "standing": standing })
}

pub(crate) fn decision_input(ship: &str, decision: &str, base: u32, words: &str) -> Value {
    json!({ "ship": ship, "decision": decision, "base": base, "from": { "kind": "owner", "question": "How?", "words": words } })
}

pub(crate) fn assignment_input(earlier: Option<&str>, ship: Option<&str>, holder: &str) -> Value {
    let mut input = json!({ "voyage": "work", "kind": "assignment", "level": "recorded", "body": { "step": "s1", "holder": { "role": holder } } });
    if let Some(ship) = ship {
        input["ship"] = json!(ship);
    }
    if let Some(earlier) = earlier {
        input["supersedes"] = json!(earlier);
    }
    input
}

pub(crate) fn plan_input(ship: &str, assignment: &str, base: u32, areas: &[&str]) -> Value {
    json!({ "ship": ship, "assignment": assignment, "base": base, "does": "Change one thing.", "areas": areas, "reviewer": "checker" })
}

fn program(check: &str) -> Value {
    json!({ "kind": "program", "role": "runner", "command": "run the tests", "check": hash(check) })
}

pub(crate) fn reviewer() -> Value {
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

    let work = f.submit("cafe", &a, "december-menu", json!([part("menu/lunch", "soup", "soup, celery")]));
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
    let other = json!({ "on": "december-menu", "parts": [part("menu/lunch", "soup", "soup, nuts")] });
    let asked = ok(f.owner("rules.ready", json!({ "ship": "cafe", "assignment": a, "work": other })));
    assert_eq!(asked["ready"], false);
    assert!(asked["needs"][0].as_str().unwrap().contains("changed after it was presented"));

    // The change, presented. The old answers no longer count, and cannot be given again for the old work.
    f.submit("cafe", &a, "december-menu", json!([part("menu/lunch", "soup", "soup, nuts")]));
    assert_eq!(f.ready("cafe", &a)["ready"], false);
    assert_eq!(f.state("cafe", &a, "menu-names-allergens"), "stale");
    assert_eq!(f.state("cafe", &a, PLAN_RULE), "stale");
    assert_eq!(reason(f.answer(&checker, "cafe", &a, "menu-names-allergens", &work, "holds", judged("Still fine."))), "work_changed");

    // Exactly the earlier work again: what was answered for it stands, with nobody asked twice.
    f.submit("cafe", &a, "december-menu", json!([part("menu/lunch", "soup", "soup, celery")]));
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

    // A failure stands until a later run passes, and is still shown then.
    ok(answer(&runner, &moved, "holds", ran("v1", 12, &[])));
    ok(answer(&runner, &moved, "broken", ran("v1", 12, &["wiring"])));
    assert_eq!(f.state("app", &a, "tests-pass"), "broken");
    assert!(f.ready("app", &a)["needs"][0].as_str().unwrap().starts_with("tests-pass is broken, says runner: 1 of 12 failed: wiring"));
    ok(answer(&runner, &moved, "holds", ran("v1", 12, &[])));
    let check = f.check("app", &a, "tests-pass");
    assert_eq!((&check["state"], &check["earlier"][0]["why"]), (&json!("holds"), &json!("1 of 12 failed: wiring")));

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
    let role = ok(f.owner("crew.register", json!({ "scope": { "ship": "cafe" }, "role": "greeter", "title": "Greeter" })))["role"].clone();
    f.rule("cafe", "menu-names-allergens", &["menu"], json!({ "kind": "reviewer", "role": "greeter" }));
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
    let a = f.assignment("cafe", "maker");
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
    let theirs = f.assignment("cafe", "first-mate");
    assert_eq!(reason(f.run(&first_mate, "rules.plan", plan_input("cafe", &theirs, 0, &["menu"]))), "own_work");
    let nobody = f.assignment("cafe", "a-label");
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
    assert_eq!(f.ready("cafe", &a)["ready"], true, "the Engine checks areas, and what the reviewer was asked is the same");
    let mut other = plan_input("cafe", &a, 2, &["menu", "till"]);
    other["does"] = json!("Change another thing.");
    ok(f.owner("rules.plan", other));
    assert_eq!(f.state("cafe", &a, PLAN_RULE), "stale", "other words are asked about again");
}

/// Reviewer finding 5, and rules that misquoted their source. A rule holds the decision's name and revision alone.
#[test]
fn a_rules_source_is_a_ship_decision_and_carries_its_words() {
    let f = Fixture::new();
    let from = |decision: &str, revision: u32, base: u32| {
        let mut input = rule_input("cafe", "menu-names-allergens", base, &["menu"], reviewer(), "enforced");
        input["source"] = json!({ "decision": decision, "revision": revision });
        f.owner("rules.save", input)
    };
    ok(f.owner("decisions.save", decision_input("app", "allergens", 0, "Another Ship's.")));
    assert_eq!(reason(from("allergens", 1, 0)), "not_found", "another Ship's decision");
    ok(f.owner("decisions.save", decision_input("cafe", "allergens", 0, "Name every allergen, always.")));
    assert_eq!(reason(from("allergens", 2, 0)), "stale_revision", "a revision nobody has saved");
    assert_eq!(ok(from("allergens", 1, 0))["words"], "Name every allergen, always.");
    assert_eq!(reason(from("allergens", 1, 0)), "stale_revision", "a repeat after a lost reply makes no second rule");
    assert_eq!(ok(f.owner("rules.list", json!({ "ship": "cafe" })))["rules"][0]["words"], "Name every allergen, always.");
    let kept: String = f.engine.lock_db().query_row("SELECT content FROM ship_rule", [], |r| r.get(0)).unwrap();
    assert!(!kept.contains("words") && !kept.contains("Name every"), "no second copy: {kept}");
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

    let checkers = f.assignment("cafe", "checker");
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

fn unheld() -> Value {
    json!({ "kind": "nothing" })
}

/// Review finding 1. A "broken" follows the work: neither another assignment nor a replacement gets a friendlier
/// answer, and only whoever said it, the owner or other work clears it.
#[test]
fn a_broken_answer_is_not_escaped_by_asking_another_reviewer() {
    let f = Fixture::new();
    f.rule("cafe", "calm-tone", &["menu"], unheld());
    let parts = json!([part("menu/lunch", "soup", "stew")]);
    let (checker, runner) = (f.crew("cafe", "checker"), f.crew("cafe", "runner"));
    let a = f.planned("cafe", &["menu"]);
    let work = f.submit("cafe", &a, "today", parts.clone());
    for rule in [PLAN_RULE, "calm-tone"] {
        ok(f.answer(&checker, "cafe", &a, rule, &work, "broken", judged("Too loud.")));
    }
    assert_eq!(reason(f.answer(&runner, "cafe", &a, "calm-tone", &work, "holds", judged("Fine."))), "not_yours_to_answer");

    let other = f.planned_for("cafe", "maker", &["menu"], "runner");
    let replacement = f.replacing(Some(&a), "cafe", "maker");
    ok(f.plans("cafe", &replacement, &["menu"], "runner"));
    for b in [&other, &replacement] {
        f.submit("cafe", b, "tomorrow", parts.clone());
        let work = f.submit("cafe", b, "today", parts.clone());
        for rule in [PLAN_RULE, "calm-tone"] {
            ok(f.answer(&runner, "cafe", b, rule, &work, "holds", judged("Fine.")));
            assert_eq!(f.state("cafe", b, rule), "broken");
        }
    }
    let needs = f.ready("cafe", &other)["needs"].to_string();
    assert!(needs.contains("calm-tone is broken, says checker: Too loud. "), "{needs}");

    // Whoever said it takes it back where the work is now, though this assignment asks someone else.
    for rule in [PLAN_RULE, "calm-tone"] {
        ok(f.answer(&checker, "cafe", &replacement, rule, &work, "holds", judged("I misread it.")));
    }
    assert_eq!(f.ready("cafe", &replacement)["ready"], true, "the runner's yes was already there");
    assert_eq!(reason(f.answer(&checker, "cafe", &replacement, "calm-tone", &work, "holds", judged("Again."))), "not_yours_to_answer");
    ok(f.answer(&runner, "cafe", &replacement, "calm-tone", &work, "broken", judged("Now I hear it.")));
    ok(f.answer(&f.owner, "cafe", &replacement, "calm-tone", &work, "holds", judged("I like it.")));
    assert_eq!(f.ready("cafe", &replacement)["ready"], true, "the owner's word settles it");
}

/// A yes counts only from whoever this assignment asks.
#[test]
fn a_yes_from_another_assignments_reviewer_does_not_count_here() {
    let f = Fixture::new();
    f.rule("cafe", "calm-tone", &["menu"], unheld());
    let parts = json!([part("menu/lunch", "soup", "stew")]);
    let a = f.planned("cafe", &["menu"]);
    f.submit("cafe", &a, "today", parts.clone());
    let b = f.planned_for("cafe", "maker", &["menu"], "runner");
    let work = f.submit("cafe", &b, "today", parts);
    ok(f.answer(&f.crew("cafe", "runner"), "cafe", &b, "calm-tone", &work, "holds", judged("Fine.")));
    assert_eq!((f.state("cafe", &b, "calm-tone"), f.state("cafe", &a, "calm-tone")), ("holds".into(), "unanswered".into()));
}

/// Review finding 2. Passing work on, whole, with more added, or changed under a replacement, does not make its maker
/// a reviewer of it, and someone else can always be named without the owner.
#[test]
fn nobody_answers_for_work_they_did_under_another_assignment() {
    let f = Fixture::new();
    f.rule("cafe", "calm-tone", &["menu"], unheld());
    f.rule("cafe", "allergens", &["menu"], json!({ "kind": "reviewer", "role": "maker" }));
    let maker = f.crew("cafe", "maker");
    let lunch = part("menu/lunch", "soup", "stew");
    let a = f.planned("cafe", &["menu"]);
    f.submit("cafe", &a, "today", json!([lunch]));
    let refused = |b: &str, parts: Value| {
        let work = ok(f.submit_as("checker", "cafe", b, "today", parts))["work"].as_str().unwrap().to_owned();
        for rule in [PLAN_RULE, "calm-tone", "allergens"] {
            for outcome in ["holds", "broken"] {
                assert_eq!(reason(f.answer(&maker, "cafe", b, rule, &work, outcome, judged("Mine, fine."))), "own_work", "{rule}");
            }
        }
        let ready = f.ready("cafe", b);
        assert_eq!((&ready["ready"], &ready["rules"][0]["answerer"]), (&json!(false), &Value::Null));
        assert!(ready["needs"][0].as_str().unwrap().contains("name another reviewer"), "{ready}");
    };
    let b = f.planned_for("cafe", "checker", &["menu"], "maker");
    refused(&b, json!([lunch]));
    refused(&b, json!([part("MENU/Lunch", "other", "stew"), part("menu/tea", "a", "b")]));
    // Taking the assignment over and editing every item is still partly the maker's work.
    let taken = f.replacing(Some(&a), "cafe", "checker");
    ok(f.plans("cafe", &taken, &["menu"], "maker"));
    refused(&taken, json!([part("menu/lunch", "soup", "stew!")]));

    let again = f.replacing(Some(&taken), "cafe", "checker");
    ok(f.plans("cafe", &again, &["menu"], "runner"));
    let work = ok(f.submit_as("checker", "cafe", &again, "today", json!([lunch])))["work"].as_str().unwrap().to_owned();
    for rule in [PLAN_RULE, "calm-tone", "allergens"] {
        ok(f.answer(&f.crew("cafe", "runner"), "cafe", &again, rule, &work, "holds", judged("Fine.")));
    }
    assert_eq!(f.ready("cafe", &again)["ready"], true);

    // Having worked on the same item before is not having done this work.
    let next = f.planned_for("cafe", "checker", &["menu"], "maker");
    let work = ok(f.submit_as("checker", "cafe", &next, "today", json!([part("menu/lunch", "stew", "pie")])))["work"].as_str().unwrap().to_owned();
    ok(f.answer(&maker, "cafe", &next, PLAN_RULE, &work, "holds", judged("Fine.")));
}

/// Review finding 3. A replacement carries the plan on, so First mate can change who, and never what.
#[test]
fn replacing_an_assignment_does_not_widen_its_plan_and_ends_the_old_one() {
    let f = Fixture::new();
    let a = f.planned("cafe", &["menu"]);
    let work = f.submit("cafe", &a, "today", json!([part("menu/lunch", "soup", "stew")]));
    f.keeps_to_plan("cafe", &a, &work);
    assert_eq!(f.ready("cafe", &a)["ready"], true);
    let unplanned = f.replacing(Some(&a), "cafe", "maker");
    // Through one that never got a plan, too.
    let b = f.replacing(Some(&unplanned), "cafe", "maker");
    for areas in [&["menu", "till"][..], &["till"]] {
        assert_eq!(reason(f.plans("cafe", &b, areas, "checker")), "escalation_requires_owner");
    }
    let first_mate = f.crew("cafe", "first-mate");
    let mut other_work = plan_input("cafe", &b, 0, &["menu"]);
    other_work["does"] = json!("Change everything.");
    assert_eq!(reason(f.run(&first_mate, "rules.plan", other_work)), "escalation_requires_owner");

    let ready = f.ready("cafe", &a);
    assert_eq!(ready["ready"], false);
    assert!(ready["needs"][0].as_str().unwrap().contains(&unplanned), "{ready}");
    assert_eq!(reason(f.submit_as("maker", "cafe", &a, "today", json!([part("menu/lunch", "a", "b")]))), "replaced");
    assert_eq!(reason(f.run(&first_mate, "rules.plan", plan_input("cafe", &a, 1, &["menu"]))), "replaced");
    let answer = json!({ "ship": "cafe", "assignment": a, "rule": PLAN_RULE, "revision": 1, "work": work, "outcome": "holds", "evidence": judged("Yes.") });
    assert_eq!(reason(f.run(&f.crew("cafe", "checker"), "rules.answer", answer)), "replaced");

    ok(f.plans("cafe", &b, &["MENU/lunch"], "runner"));
    let c = f.replacing(Some(&b), "cafe", "maker");
    assert_eq!(reason(f.plans("cafe", &c, &["menu"], "checker")), "escalation_requires_owner", "it follows the last plan");
    ok(f.owner("rules.plan", plan_input("cafe", &c, 0, &["menu", "till"])));
}

/// Review finding 4. What the work sits on, and each name, has one spelling, so a failed run is not left behind.
#[test]
fn a_failed_run_is_not_escaped_by_respelling_the_work() {
    let f = Fixture::new();
    f.rule("app", "tests-pass", &["crates"], program("v1"));
    let a = f.planned("app", &["crates"]);
    let runner = f.crew("app", "runner");
    let parts = json!([part("crates/caf\u{e9}.rs", "old", "new")]);
    let work = f.submit("app", &a, "commit-1", parts.clone());
    ok(f.answer(&runner, "app", &a, "tests-pass", &work, "holds", ran("v1", 12, &[])));
    ok(f.answer(&runner, "app", &a, "tests-pass", &work, "broken", ran("v1", 12, &["wiring"])));
    assert_eq!(f.state("app", &a, "tests-pass"), "broken", "a later failure beats an earlier pass");
    for on in ["commit-1 ", " commit-1", "Commit-1", "commit-1\u{200b}", "commit_1", ""] {
        assert_eq!(reason(f.submit_as("maker", "app", &a, on, parts.clone())), "bad_input", "{on:?}");
    }
    assert_eq!(f.submit("app", &a, "commit-1", json!([part("Crates/CAF\u{c9}.rs", "old", "new")])), work);
    // Nor by another assignment.
    let b = f.planned("app", &["crates"]);
    f.submit("app", &b, "commit-1", parts);
    assert_eq!(f.state("app", &b, "tests-pass"), "broken");
    let twice = json!([part("crates/a.rs", "a", "b"), part("crates/A.rs", "a", "c")]);
    assert_eq!(reason(f.submit_as("maker", "app", &a, "commit-1", twice)), "bad_input");
}

/// Review finding 5. é has two spellings the Engine does not join, so a name with one brings in every rule, and does
/// not hide who did the work.
#[test]
fn a_name_outside_ascii_brings_in_every_rule() {
    let f = Fixture::new();
    f.rule("cafe", "price-check", &["caf\u{e9}/prices"], reviewer());
    let a = f.planned("cafe", &["cafe\u{301}"]);
    let listed = ok(f.run(&f.crew("cafe", "maker"), "rules.list", json!({ "ship": "cafe", "assignment": a })));
    assert_eq!(listed["rules"][0]["rule"], "price-check", "before there is any work");
    f.submit("cafe", &a, "today", json!([part("CAFE\u{301}/prices", "4", "5")]));
    let ready = f.ready("cafe", &a);
    assert_eq!((&ready["rules"][1]["rule"], &ready["rules"][1]["uncertain"]), (&json!("price-check"), &json!(true)));
    assert!(!ready["needs"].to_string().contains("outside the plan"), "{ready}");

    let b = f.planned_for("cafe", "checker", &["caf\u{e9}"], "maker");
    let work = ok(f.submit_as("checker", "cafe", &b, "today", json!([part("caf\u{e9}/prices", "4", "5")])))["work"].as_str().unwrap().to_owned();
    assert_eq!(reason(f.answer(&f.crew("cafe", "maker"), "cafe", &b, PLAN_RULE, &work, "holds", judged("Fine."))), "own_work");
}

/// Review finding 6. The reviewer, and nobody doing the work, says a rule the Engine could not place is not about it.
#[test]
fn a_rule_a_new_item_brought_in_can_be_said_not_to_apply() {
    let f = Fixture::new();
    f.rule("app", "migrations-checked", &["src/store"], program("v1"));
    f.rule("app", "store-is-reviewed", &["src/store"], json!({ "kind": "reviewer", "role": "runner" }));
    f.rule("app", "docs-are-plain", &["docs"], reviewer());
    let a = f.planned("app", &["docs"]);
    let work = f.submit("app", &a, "c", json!([part("docs/new.md", "", "hello")]));
    f.keeps_to_plan("app", &a, &work);
    let (checker, runner) = (f.crew("app", "checker"), f.crew("app", "runner"));
    let say = |by: &Caller, rule: &str, outcome: &str| f.answer(by, "app", &a, rule, &work, outcome, judged("It is a page of docs."));

    assert_eq!(reason(say(&checker, "docs-are-plain", "does_not_apply")), "scope_is_settled");
    assert_eq!(reason(say(&checker, PLAN_RULE, "does_not_apply")), "bad_input");
    ok(say(&checker, "docs-are-plain", "holds"));
    assert_eq!(reason(f.answer(&runner, "app", &a, "migrations-checked", &work, "holds", ran("v1", 0, &[]))), "nothing_proved");
    assert_eq!(reason(say(&f.crew("app", "maker"), "migrations-checked", "does_not_apply")), "own_work");
    assert_eq!(reason(say(&runner, "migrations-checked", "does_not_apply")), "not_yours_to_answer");
    assert!(f.ready("app", &a)["needs"][0].as_str().unwrap().contains("or checker says it does not apply"));
    for rule in ["migrations-checked", "store-is-reviewed"] {
        ok(say(&checker, rule, "does_not_apply"));
        assert_eq!(f.state("app", &a, rule), "does_not_apply");
    }
    let ready = f.ready("app", &a);
    assert_eq!((&ready["ready"], &ready["rules"][2]["answered_by"]), (&json!(true), &json!("agent:checker@app")), "{ready}");

    // The rule's own reviewer found the work breaks it, so it was about it after all.
    ok(say(&runner, "store-is-reviewed", "broken"));
    assert_eq!(f.state("app", &a, "store-is-reviewed"), "broken");
    ok(say(&runner, "store-is-reviewed", "holds"));
    // Taken back, and for other work it is asked again.
    ok(say(&checker, "migrations-checked", "applies"));
    assert_eq!(f.state("app", &a, "migrations-checked"), "unanswered");
    ok(say(&checker, "migrations-checked", "does_not_apply"));
    f.submit("app", &a, "c", json!([part("docs/new.md", "", "CREATE TABLE")]));
    assert_eq!(f.state("app", &a, "migrations-checked"), "unanswered");
}

/// Review finding 7. Nobody who is not there can be asked, so a typing mistake never needs the owner.
#[test]
fn only_a_registered_role_can_be_asked() {
    let f = Fixture::new();
    let a = f.assignment("cafe", "maker");
    assert_eq!(reason(f.plans("cafe", &a, &["menu"], "cheker")), "role_unregistered");
    ok(f.plans("cafe", &a, &["menu"], "checker"));
    let mut check = program("v1");
    check["role"] = json!("runer");
    for held in [check, json!({ "kind": "reviewer", "role": "cheker" })] {
        assert_eq!(reason(f.owner("rules.save", rule_input("cafe", "x", 0, &[], held, "enforced"))), "role_unregistered");
    }
}

/// Review finding 8.
#[test]
fn work_that_changed_only_a_mode_or_nothing_or_very_much_can_be_presented() {
    let f = Fixture::new();
    f.rule("app", "tests-pass", &["bin"], program("v1"));
    f.rule("app", "calm-tone", &["bin"], unheld());
    let checker = f.crew("app", "checker");
    let a = f.planned("app", &["bin"]);
    let mut run = part("bin/run", "same", "same");
    run["mode"] = json!({ "before": "100644", "after": "100755" });
    let work = f.submit("app", &a, "c", json!([run]));
    f.keeps_to_plan("app", &a, &work);
    assert_eq!(f.state("app", &a, "tests-pass"), "unanswered");
    for (before, after) in [("100644", "100644"), ("644", "755"), ("100644", "+x")] {
        run["mode"] = json!({ "before": before, "after": after });
        assert_eq!(reason(f.submit_as("maker", "app", &a, "c", json!([run]))), "bad_input");
    }

    // Nothing needed changing. The rules over its plan still apply, and nobody else's empty work answers for it.
    let work = f.submit("app", &a, "c", json!([]));
    ok(f.answer(&checker, "app", &a, "calm-tone", &work, "holds", judged("Nothing was needed.")));
    assert_eq!(f.state("app", &a, "calm-tone"), "holds");
    let b = f.planned("app", &["bin"]);
    f.submit("app", &b, "c", json!([]));
    assert_eq!(f.state("app", &b, "calm-tone"), "unanswered");

    let many = |n: usize| (0..n).map(|i| part(&format!("bin/{i}"), "a", "b")).collect::<Vec<_>>();
    ok(f.submit_as("maker", "app", &b, "c", json!(many(MAX_PARTS))));
    assert_eq!(f.ready("app", &b)["ready"], false);
    assert_eq!(reason(f.submit_as("maker", "app", &b, "c", json!(many(MAX_PARTS + 1)))), "too_large");
}

/// Takes an assignment's Ship out of the store, as going back to schema 9 does.
fn lose_the_ship(f: &Fixture, assignment: &str) {
    let db = f.engine.lock_db();
    let trigger: String = db.query_row("SELECT sql FROM sqlite_master WHERE name = 'assignment_ship_never_goes'", [], |r| r.get(0)).unwrap();
    db.execute_batch("DROP TRIGGER assignment_ship_never_goes").unwrap();
    assert_eq!(db.execute("DELETE FROM assignment_ship WHERE assignment = ?1", [assignment]).unwrap(), 1);
    db.execute_batch(&trigger).unwrap();
}

/// The owner may have replaced an assignment under another Ship while its own was lost. Its repeat is still answered,
/// and puts nothing back, so no line of assignments is in two Ships.
#[test]
fn a_repeat_puts_no_ship_back_on_an_assignment_that_was_replaced() {
    for answer_kept in [true, false] {
        let f = Fixture::new();
        let repeat = || f.engine.dispatch(Call::new("voyage.record", assignment_input(None, Some("app"), "maker")).with_idempotency_key("first"), &f.owner);
        let first = ok(repeat());
        let id = first["id"].as_str().unwrap();
        lose_the_ship(&f, id);
        let next = f.replacing(Some(id), "cafe", "maker");
        if !answer_kept {
            f.engine.lock_db().execute("DELETE FROM idempotency WHERE key = 'first'", []).unwrap();
        }
        assert_eq!(ok(repeat()), first, "answer kept: {answer_kept}");
        assert_eq!(ok(repeat()), first, "answer kept: {answer_kept}");
        let ships: Vec<(String, String)> = f.engine.lock_db().prepare("SELECT assignment, ship FROM assignment_ship").unwrap()
            .query_map([], |r| Ok((r.get(0)?, r.get(1)?))).unwrap().collect::<rusqlite::Result<_>>().unwrap();
        assert_eq!(ships, [(next, "cafe".to_owned())], "answer kept: {answer_kept}");
    }
}

/// Only the session that recorded an assignment can send its call again. Once that one is released, the advice is a
/// replacement, or nothing when the work is handed back.
#[test]
fn a_lost_ship_is_asked_for_again_only_while_its_recorder_can_send_it() {
    let f = Fixture::with(&["cafe"]);
    let mate = f.crew("cafe", "first-mate");
    let a = ok(f.run(&mate, "voyage.record", assignment_input(None, Some("cafe"), "maker")))["id"].as_str().unwrap().to_owned();
    lose_the_ship(&f, &a);
    let needs = || f.ready("cafe", &a)["needs"][0].as_str().unwrap().to_owned();
    assert!(needs().contains("again, unchanged"), "{}", needs());
    let binding: String = f.engine.lock_db()
        .query_row("SELECT substr(caller_kind, 9) FROM voyage_entries WHERE id = ?1", [&a], |r| r.get(0)).unwrap();
    ok(f.owner("crew.release", json!({ "binding": binding, "reason": "done" })));
    assert!(needs().contains("replaces it") && !needs().contains("again, unchanged"), "{}", needs());
    ok(f.owner("voyage.record", json!({ "voyage": "work", "kind": "handback", "level": "recorded", "body": { "assignment": a, "outcome": "done" } })));
    assert!(needs().contains("handed back") && !needs().contains("replaces it"), "{}", needs());
}

/// An assignment belongs to one Ship, so it cannot follow another's rules, or none.
#[test]
fn an_assignment_is_planned_only_in_the_ship_it_names() {
    let f = Fixture::new();
    let a = f.assignment("cafe", "maker");
    assert_eq!(reason(f.plans("app", &a, &["menu"], "checker")), "other_ship");
    let nowhere = ok(f.owner("voyage.record", assignment_input(None, None, "maker")))["id"].as_str().unwrap().to_owned();
    assert_eq!(reason(f.plans("cafe", &nowhere, &["menu"], "checker")), "needs_ship");
    let needs = |f: &Fixture| f.ready("cafe", &nowhere)["needs"][0].as_str().unwrap().to_owned();
    assert!(needs(&f).contains("names no Ship") && needs(&f).contains("replaces it"));
    // Replacing one that was handed back would detach the finished work.
    let voyage: String = f.engine.lock_db().query_row("SELECT voyage FROM voyage_entries WHERE id = ?1", [&nowhere], |r| r.get(0)).unwrap();
    ok(f.owner("voyage.record", json!({"voyage": voyage, "kind": "handback", "level": "recorded", "body": {"assignment": nowhere, "outcome": "done"}})));
    assert!(needs(&f).contains("handed back") && !needs(&f).contains("replaces it"));
    assert_eq!(reason(f.owner("voyage.record", assignment_input(Some(&a), Some("app"), "maker"))), "other_ship");
    // A replacement keeps the Ship without being told.
    let next = ok(f.owner("voyage.record", assignment_input(Some(&a), None, "maker")))["id"].as_str().unwrap().to_owned();
    ok(f.plans("cafe", &next, &["menu"], "checker"));
    ok(f.plans("cafe", &f.replacing(Some(&nowhere), "cafe", "maker"), &["menu"], "checker"));
}

/// In a home with one Ship, First mate records assignments: the Engine names the Ship, and nothing it does alone
/// widens the plan.
#[test]
fn first_mate_alone_neither_leaves_the_ship_nor_widens_the_plan() {
    let f = Fixture::with(&["cafe"]);
    let first_mate = f.crew("cafe", "first-mate");
    assert_eq!(reason(f.run(&first_mate, "voyage.record", assignment_input(None, Some("app"), "maker"))), "other_ship");
    let a = ok(f.run(&first_mate, "voyage.record", assignment_input(None, None, "maker")))["id"].as_str().unwrap().to_owned();
    ok(f.plans("cafe", &a, &["menu"], "checker"));
    let next = ok(f.run(&first_mate, "voyage.record", assignment_input(Some(&a), None, "maker")))["id"].as_str().unwrap().to_owned();
    assert_eq!(reason(f.plans("cafe", &next, &["menu", "till"], "checker")), "escalation_requires_owner");
    ok(f.plans("cafe", &next, &["menu"], "runner"));
}

/// The same key with other input is refused for every change.
#[test]
fn a_reused_key_never_carries_other_input() {
    let f = Fixture::new();
    let a = f.assignment("cafe", "maker");
    let send = |who: &Caller, op: &str, input: Value| f.engine.dispatch(Call::new(op, input).with_idempotency_key("same"), who);
    let (first_mate, maker) = (f.crew("cafe", "first-mate"), f.crew("cafe", "maker"));
    let work = |after: &str| json!({ "ship": "cafe", "assignment": a, "work": { "on": "t", "parts": [part("menu/lunch", "soup", after)] } });
    for (who, op, one, two) in [
        (&first_mate, "rules.plan", plan_input("cafe", &a, 0, &["menu"]), plan_input("cafe", &a, 0, &["menu", "till"])),
        (&maker, "rules.submit", work("stew"), work("pie")),
        (&f.owner, "rules.save", rule_input("cafe", "x", 0, &[], reviewer(), "enforced"), rule_input("cafe", "x", 0, &[], reviewer(), "watching")),
    ] {
        ok(send(who, op, one));
        assert_eq!(reason(send(who, op, two)), "idempotency_key_reused", "{op}");
    }
}

/// Second review, S1. Listing the plan's areas again does not ask a friendlier reviewer anew.
#[test]
fn a_broken_plan_answer_outlives_a_narrower_replacement() {
    let f = Fixture::new();
    let parts = json!([part("menu/lunch", "soup", "stew")]);
    let a = f.planned("cafe", &["menu", "till"]);
    let work = f.submit("cafe", &a, "today", parts.clone());
    ok(f.answer(&f.crew("cafe", "checker"), "cafe", &a, PLAN_RULE, &work, "broken", judged("Does more than the plan.")));
    let b = f.replacing(Some(&a), "cafe", "maker");
    ok(f.plans("cafe", &b, &["menu"], "runner"));
    f.submit("cafe", &b, "today", parts);
    ok(f.answer(&f.crew("cafe", "runner"), "cafe", &b, PLAN_RULE, &work, "holds", judged("Fine.")));
    assert_eq!(f.state("cafe", &b, PLAN_RULE), "broken");
}

/// Second review, S2. Changed work is asked about anew, with what was wrong before shown beside the answer.
#[test]
fn an_earlier_broken_is_shown_beside_the_answer_for_changed_work() {
    let f = Fixture::new();
    f.rule("cafe", "calm-tone", &["menu"], unheld());
    let a = f.planned("cafe", &["menu"]);
    let work = f.submit("cafe", &a, "today", json!([part("menu/lunch", "soup", "stew")]));
    ok(f.answer(&f.crew("cafe", "checker"), "cafe", &a, "calm-tone", &work, "broken", judged("Too loud.")));
    let b = f.replacing(Some(&a), "cafe", "maker");
    ok(f.plans("cafe", &b, &["menu"], "runner"));
    let work = f.submit("cafe", &b, "today", json!([part("menu/lunch", "soup", "stew ")]));
    assert_eq!(f.check("cafe", &b, "calm-tone")["earlier"][0]["why"], "Too loud.");
    for rule in [PLAN_RULE, "calm-tone"] {
        ok(f.answer(&f.crew("cafe", "runner"), "cafe", &b, rule, &work, "holds", judged("Quieter now.")));
    }
    assert_eq!(f.ready("cafe", &b)["ready"], true);
    let check = f.check("cafe", &b, "calm-tone");
    assert_eq!((&check["why"], check["earlier"].as_array().unwrap().len()), (&json!("Quieter now."), 1));
    assert_eq!((&check["earlier"][0]["why"], &check["earlier"][0]["answered_by"]), (&json!("Too loud."), &json!("agent:checker@cafe")));
}

/// Second review, S3.
#[test]
fn a_failed_run_is_not_hidden_by_saying_the_rule_does_not_apply() {
    let f = Fixture::new();
    f.rule("app", "tests-pass", &["src"], program("v1"));
    let a = f.planned("app", &["lib"]);
    let work = f.submit("app", &a, "c1", json!([part("lib/new.rs", "", "x")]));
    f.keeps_to_plan("app", &a, &work);
    let (checker, runner) = (f.crew("app", "checker"), f.crew("app", "runner"));
    let not_about_it = || ok(f.answer(&checker, "app", &a, "tests-pass", &work, "does_not_apply", judged("Not about it.")));
    not_about_it();
    assert_eq!(f.ready("app", &a)["ready"], true);
    ok(f.answer(&runner, "app", &a, "tests-pass", &work, "broken", ran("v1", 12, &["wiring"])));
    not_about_it();
    let ready = f.ready("app", &a);
    assert_eq!((&ready["ready"], &ready["rules"][1]["state"]), (&json!(false), &json!("broken")), "in either order");
    ok(f.answer(&runner, "app", &a, "tests-pass", &work, "holds", ran("v1", 12, &[])));
    let ready = f.ready("app", &a);
    assert_eq!((&ready["ready"], &ready["rules"][1]["earlier"][0]["why"]), (&json!(true), &json!("1 of 12 failed: wiring")));
}

/// Second review, S4. Someone who said "broken" and then did some of the work can't take it back, so the reviewer asked
/// now answers. Someone who could still take it back is not overruled.
#[test]
fn a_no_its_giver_cannot_take_back_goes_to_the_reviewer_asked_now() {
    let f = Fixture::new();
    f.rule("cafe", "calm-tone", &["menu"], unheld());
    let shared = part("menu/lock", "1", "2");
    let parts = json!([shared, part("menu/lunch", "soup", "stew")]);
    let (checker, runner) = (f.crew("cafe", "checker"), f.crew("cafe", "runner"));
    let a = f.planned("cafe", &["menu"]);
    let work = f.submit("cafe", &a, "today", parts.clone());
    ok(f.answer(&checker, "cafe", &a, "calm-tone", &work, "broken", judged("Too loud.")));
    let b = f.replacing(Some(&a), "cafe", "maker");
    ok(f.plans("cafe", &b, &["menu"], "runner"));
    f.submit("cafe", &b, "today", parts);
    let fine = || ok(f.answer(&runner, "cafe", &b, "calm-tone", &work, "holds", judged("Calm enough.")));
    fine();
    assert_eq!(f.state("cafe", &b, "calm-tone"), "broken");
    // Nobody in the role: First mate can end a binding, and that must not clear the answer.
    f.engine.lock_db().execute("UPDATE crew_binding SET ended_at = 9, end_reason = 'released' WHERE token_sha256 = ?1", [hash("checker@cafe")]).unwrap();
    fine();
    assert_eq!(f.state("cafe", &b, "calm-tone"), "broken");

    let f = Fixture::new();
    f.rule("cafe", "calm-tone", &["menu"], unheld());
    let parts = json!([shared, part("menu/lunch", "soup", "stew")]);
    let a = f.planned("cafe", &["menu"]);
    f.submit("cafe", &a, "today", parts.clone());
    let b = f.planned_for("cafe", "maker", &["menu"], "runner");
    f.submit("cafe", &b, "today", parts);
    ok(f.answer(&runner, "cafe", &b, "calm-tone", &work, "holds", judged("Calm.")));
    ok(f.answer(&checker, "cafe", &a, "calm-tone", &work, "broken", judged("Too loud.")));
    let own = f.planned_for("cafe", "checker", &["menu"], "runner");
    ok(f.submit_as("checker", "cafe", &own, "today", json!([shared])));
    assert_eq!(reason(f.answer(&checker, "cafe", &a, "calm-tone", &work, "holds", judged("I was wrong."))), "own_work");
    assert_eq!(f.state("cafe", &b, "calm-tone"), "broken", "a yes from before the no does not answer it");
    ok(f.answer(&runner, "cafe", &b, "calm-tone", &work, "holds", judged("I looked again. Calm enough.")));
    let check = f.check("cafe", &b, "calm-tone");
    assert_eq!((&check["state"], &check["why"]), (&json!("holds"), &json!("I looked again. Calm enough.")));
    assert_eq!(check["earlier"][0]["why"], "Too loud.");
}

/// Second review, S5. Ready says what it was only told, and by whom, and an empty list is never a slip.
#[test]
fn ready_names_what_was_only_reported_and_nothing_must_be_said() {
    let f = Fixture::new();
    f.rule("app", "tests-pass", &["src"], program("v1"));
    let a = f.planned("app", &["src"]);
    let present = |work: Value| f.run(&f.crew("app", "maker"), "rules.submit", json!({ "ship": "app", "assignment": a, "work": work }));
    assert_eq!(reason(present(json!({ "on": "c", "parts": [] }))), "bad_input");
    assert_eq!(reason(present(json!({ "on": "c", "parts": [part("src/a", "a", "b")], "changed_nothing": true }))), "bad_input");
    let work = ok(present(json!({ "on": "c", "parts": [], "changed_nothing": true })))["work"].as_str().unwrap().to_owned();
    f.keeps_to_plan("app", &a, &work);
    ok(f.answer(&f.crew("app", "runner"), "app", &a, "tests-pass", &work, "holds", ran("v1", 12, &[])));
    let ready = f.ready("app", &a);
    assert_eq!(ready["ready"], true);
    assert_eq!(
        ready["reported"],
        json!([{ "what": "items", "reported_by": "maker" }, { "what": "base", "reported_by": "maker" }, { "what": "run of tests-pass", "reported_by": "runner" }])
    );

    // Its own handback says otherwise.
    let handback = json!({ "voyage": "work", "kind": "handback", "level": "recorded", "body": { "assignment": a, "outcome": "Done", "commits": ["abc"] } });
    ok(f.owner("voyage.record", handback));
    let ready = f.ready("app", &a);
    assert_eq!(ready["ready"], false);
    assert!(ready["needs"][0].as_str().unwrap().contains("its handback names commits"), "{ready}");
    assert_eq!(reason(present(json!({ "on": "c", "parts": [], "changed_nothing": true }))), "changed_something");
}

/// The Ship is kept beside the entry, so a reader that knows nothing of it reads the same body as before.
#[test]
fn an_assignments_ship_is_not_in_its_journal_entry() {
    let f = Fixture::new();
    let a = f.assignment("cafe", "maker");
    let page = ok(f.owner("voyage.entries", json!({ "voyage": "work", "kind": "assignment" })));
    assert_eq!(page["entries"][0]["body"], json!({ "step": "s1", "holder": { "role": "maker" } }));
    assert_eq!(page["entries"][0].get("ship"), None);
    let kept: String = f.engine.lock_db().query_row("SELECT ship FROM assignment_ship WHERE assignment = ?1", [a], |r| r.get(0)).unwrap();
    assert_eq!(kept, "cafe");
    let mut voyage = json!({ "voyage": "other", "kind": "voyage", "level": "recorded", "body": { "title": "Other", "status": "open" } });
    voyage["ship"] = json!("cafe");
    assert_eq!(reason(f.owner("voyage.record", voyage)), "bad_input");
}

/// Third review, T3. Removing two different items is two changes, however their names are spelled.
#[test]
fn two_removals_are_one_change_only_under_the_same_name() {
    let f = Fixture::with(&["cafe"]);
    let answers = |removed: Value| {
        let own = f.planned_for("cafe", "checker", &["menu"], "runner");
        ok(f.submit_as("checker", "cafe", &own, "t", json!([removed])));
    };
    let a = f.planned("cafe", &["menu"]);
    let work = f.submit("cafe", &a, "t", json!([part("menu/caf\u{e9}", "y", "")]));
    answers(part("menu/th\u{e9}", "x", ""));
    f.keeps_to_plan("cafe", &a, &work);
    answers(part("menu/CAF\u{c9}", "y", ""));
    let checker = f.crew("cafe", "checker");
    assert_eq!(reason(f.answer(&checker, "cafe", &a, PLAN_RULE, &work, "holds", judged("Mine."))), "own_work");

    // The same content under another spelling is still one change.
    let b = f.planned("cafe", &["menu"]);
    let work = f.submit("cafe", &b, "t", json!([part("menu/r\u{e9}sum\u{e9}", "a", "b")]));
    answers(part("menu/re\u{301}sume\u{301}", "a", "b"));
    assert_eq!(reason(f.answer(&checker, "cafe", &b, PLAN_RULE, &work, "holds", judged("Mine."))), "own_work");
}
