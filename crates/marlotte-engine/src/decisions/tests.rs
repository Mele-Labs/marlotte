//! The same two Ships as the rules' tests, `app` and `cafe`, and callers proved by synthetic credentials.
use super::super::rules::tests::*;
use super::*;
use marlotte_engine_api::{Caller, CallerKind, PLAN_RULE};
use serde_json::{json, Value};

use crate::engine::Engine;
use marlotte_engine_api::{Call, Reply};

fn named(decision: &str, revision: u32) -> Value {
    json!({ "decision": decision, "revision": revision })
}

fn draft_input(decision: &str, base: u32, words: &str) -> Value {
    json!({ "ship": "cafe", "decision": decision, "base": base, "question": "How?", "words": words })
}

impl Fixture {
    fn decide(&self, decision: &str, base: u32, words: &str) -> Value {
        ok(self.owner("decisions.save", decision_input("cafe", decision, base, words)))
    }

    fn replace(&self, decision: &str, replaces: Value) -> Reply {
        let mut input = decision_input("cafe", decision, 0, "Instead.");
        input["replaces"] = replaces;
        self.owner("decisions.save", input)
    }

    fn read(&self, decision: &str) -> Value {
        ok(self.owner("decisions.read", json!({ "ship": "cafe", "decision": decision })))
    }

    fn names(&self, caller: &Caller) -> Vec<String> {
        let list = ok(self.run(caller, "decisions.list", json!({ "ship": "cafe" })));
        list["decisions"].as_array().unwrap().iter().map(|d| d["decision"].as_str().unwrap().to_owned()).collect()
    }

    fn count(&self, table: &str) -> i64 {
        self.engine.lock_db().query_row(&format!("SELECT count(*) FROM {table}"), [], |r| r.get(0)).unwrap()
    }

    /// A decision entry in the Voyage `work`.
    fn asked(&self, by: &Caller, earlier: Option<&Value>, body: Value) -> Value {
        let mut input = json!({ "voyage": "work", "kind": "decision", "level": "recorded", "body": body });
        if let Some(earlier) = earlier {
            input["supersedes"] = earlier.clone();
        }
        ok(self.run(by, "voyage.record", input))["id"].clone()
    }

    fn follow(&self, rule: &str, base: u32, source: Value, standing: &str) -> Reply {
        let mut input = rule_input("cafe", rule, base, &["menu"], reviewer(), standing);
        input["source"] = source;
        self.owner("rules.save", input)
    }

    fn plan_following(&self, by: &Caller, assignment: &str, base: u32, follows: Value) -> Reply {
        let mut input = plan_input("cafe", assignment, base, &["menu"]);
        input["follows"] = follows;
        self.run(by, "rules.plan", input)
    }
}

/// The owner's words come back exactly, at every revision, to the owner and to the Ship's crew.
#[test]
fn a_decision_is_read_back_exactly_at_every_revision() {
    let f = Fixture::new();
    let words = "  \u{201c}Soup\u{201d} \\ \"stew\"\r\n\tcafe\u{301} caf\u{e9} \u{1f35c} {\"a\":1} \u{2028}\u{7f} ' -- \n";
    let first = f.decide("allergens", 0, words);
    assert_eq!((&first["decision"]["words"], &first["decision"]["revision"]), (&json!(words), &json!(1)));
    let longest = "\u{e9}".repeat(2048);
    f.decide("allergens", 1, &longest);

    let checker = f.crew("cafe", "checker");
    let read = |revision: Value| f.run(&checker, "decisions.read", json!({ "ship": "cafe", "decision": "allergens", "revision": revision }));
    assert_eq!(ok(read(json!(1)))["decision"]["words"], words);
    assert_eq!(ok(read(json!(1)))["latest"], 2);
    assert_eq!(ok(read(json!(2)))["decision"]["words"], longest);
    assert_eq!(f.read("allergens")["decision"]["words"], longest, "the latest when none is named");
    for none in [0, 3] {
        assert_eq!(reason(read(json!(none))), "not_found");
    }
    assert_eq!(f.names(&checker), ["allergens", "house"]);

    for bad in [format!("{longest}a"), " \n".to_owned(), String::new()] {
        assert_eq!(reason(f.owner("decisions.save", decision_input("cafe", "other", 0, &bad))), "bad_input");
        assert_eq!(reason(f.run(&checker, "decisions.draft", draft_input("other", 0, &bad))), "bad_input");
    }
    assert_eq!(reason(f.owner("decisions.save", decision_input("cafe", "Not A Name", 0, "x"))), "bad_input");
}

/// Only the owner's credential writes one, whatever a caller says it is.
#[test]
fn crew_cannot_write_or_change_a_decision() {
    let f = Fixture::new();
    f.decide("allergens", 0, "Name every one.");
    let drafted = ok(f.run(&f.crew("cafe", "checker"), "decisions.draft", draft_input("allergens", 1, "Name none.")));
    let writes = [
        ("decisions.save", decision_input("cafe", "allergens", 1, "Name none.")),
        ("decisions.save", decision_input("cafe", "new", 0, "Name none.")),
        ("decisions.confirm", json!({ "ship": "cafe", "draft": drafted["draft"] })),
    ];
    for (op, input) in &writes {
        for role in ["first-mate", "maker", "checker"] {
            assert_eq!(reason(f.run(&f.crew("cafe", role), op, input.clone())), "owner_only", "{role} {op}");
        }
    }
    let owners_reads = [("decisions.list", json!({ "ship": "cafe" })), ("decisions.drafts", json!({ "ship": "cafe" }))];
    for (kind, id) in [(CallerKind::Person, "owner"), (CallerKind::Agent, "checker@cafe"), (CallerKind::Agent, "someone")] {
        for authenticated in [false, true] {
            let mut fake = Caller::socket(kind, id, Some(501));
            fake.authenticated = authenticated;
            for (op, input) in writes.iter().chain(&owners_reads) {
                assert!(!f.run(&fake, op, input.clone()).ok, "{id} {op}");
            }
            assert!(!f.run(&fake, "decisions.draft", draft_input("new", 0, "Mine.")).ok, "{id}");
        }
    }
    assert_eq!((f.read("allergens")["decision"]["words"].as_str(), f.count("ship_decision")), (Some("Name every one."), 3));
    assert_eq!(f.count("decision_draft"), 1);

    // The owner's own saved reply is not handed to a crew member who sends the same key.
    let save = Call::new("decisions.save", decision_input("cafe", "kept", 0, "Yes.")).with_idempotency_key("same");
    assert!(f.engine.dispatch(save.clone(), &f.owner).ok);
    assert_eq!(reason(f.engine.dispatch(save, &f.crew("cafe", "checker"))), "owner_only");
}

/// A role limited to messages can neither read decisions nor draft one.
#[test]
fn a_messaging_only_role_reads_and_drafts_none() {
    let f = Fixture::new();
    let role = ok(f.owner("crew.register", json!({ "scope": { "ship": "cafe" }, "role": "greeter", "title": "Greeter" })))["role"].clone();
    let preview = ok(f.owner("authority.preview_messaging_limit", json!({ "role": role })));
    ok(f.owner("authority.limit_to_messaging", json!({ "role": role, "pin": preview["pin"] })));
    f.bind("cafe", "greeter");
    let greeter = f.crew("cafe", "greeter");
    for (op, input) in [
        ("decisions.list", json!({ "ship": "cafe" })),
        ("decisions.drafts", json!({ "ship": "cafe" })),
        ("decisions.read", json!({ "ship": "cafe", "decision": "house" })),
        ("decisions.draft", draft_input("new", 0, "Mine.")),
    ] {
        assert_eq!(reason(f.run(&greeter, op, input)), "prohibited", "{op}");
    }
}

/// A draft is nothing until the owner confirms it, and then it is exactly what was drafted, once.
#[test]
fn a_draft_counts_for_nothing_until_the_owner_confirms_it() {
    let f = Fixture::new();
    let checker = f.crew("cafe", "checker");
    let words = "Name every one.\n";
    let drafted = ok(f.run(&checker, "decisions.draft", draft_input("allergens", 0, words)));
    let waiting = |by: &Caller| ok(f.run(by, "decisions.drafts", json!({ "ship": "cafe" })))["drafts"].as_array().unwrap().len();
    assert_eq!((waiting(&f.owner), waiting(&checker)), (1, 1));
    assert_eq!(f.names(&checker), ["house"]);
    assert_eq!(reason(f.owner("decisions.read", json!({ "ship": "cafe", "decision": "allergens" }))), "not_found");
    let a = f.assignment("cafe", "maker");
    for revision in [0, 1] {
        assert!(!f.follow("menu-names-allergens", 0, named("allergens", revision), "enforced").ok);
        assert!(!f.plan_following(&f.crew("cafe", "first-mate"), &a, 0, json!([named("allergens", revision)])).ok);
    }
    assert_eq!(reason(f.replace("other", named("allergens", 1))), "not_found");

    let confirm = |ship: &str, draft: &Value| f.owner("decisions.confirm", json!({ "ship": ship, "draft": draft }));
    assert_eq!(reason(confirm("app", &drafted["draft"])), "not_found", "another Ship's draft");
    let made = ok(confirm("cafe", &drafted["draft"]));
    assert_eq!((&made["decision"]["words"], &made["decision"]["draft"]), (&json!(words), &drafted["draft"]));
    assert_eq!(made["decision"]["revision"], 1);
    assert_eq!(reason(confirm("cafe", &drafted["draft"])), "stale_revision", "confirmed once");
    assert_eq!(waiting(&f.owner), 0);
    ok(f.follow("menu-names-allergens", 0, named("allergens", 1), "enforced"));

    // Two drafts of the next revision, and the owner's own words between them.
    let one = ok(f.run(&checker, "decisions.draft", draft_input("allergens", 1, "One.")));
    ok(f.run(&f.crew("cafe", "maker"), "decisions.draft", draft_input("allergens", 1, "Two.")));
    assert_eq!(waiting(&f.owner), 2, "nobody hides another's draft");
    f.decide("allergens", 1, "Mine.");
    assert_eq!((waiting(&f.owner), reason(confirm("cafe", &one["draft"]))), (0, "stale_revision".to_owned()));
    assert_eq!(f.read("allergens")["decision"]["words"], "Mine.");
    assert_eq!(reason(f.run(&checker, "decisions.draft", draft_input("allergens", 1, "Late."))), "stale_revision");
    assert_eq!(reason(f.owner("decisions.draft", draft_input("new", 0, "Mine."))), "not_a_draft");
}

/// Two edits from the same revision, the second landing between the first's checks and its write.
#[test]
fn of_two_edits_at_once_one_is_refused_and_nothing_is_lost() {
    let f = Fixture::new();
    // Another Engine on the same store saves `input` just before this one's next write.
    let race = |input: Value| {
        let (home, owner) = (f.engine.home().to_owned(), f.owner.clone());
        f.engine.before_next_write(move || {
            let other = Engine::open(&home).unwrap();
            // Opening made the owner's credential match its file again.
            other.lock_db().execute("UPDATE crew_owner SET token_sha256 = ?1", [hash("synthetic")]).unwrap();
            let key = format!("{}{}", input["decision"], input["base"]);
            ok(other.dispatch(Call::new("decisions.save", input).with_idempotency_key(key), &owner));
        });
    };
    f.decide("allergens", 0, "First.");
    race(decision_input("cafe", "allergens", 1, "Theirs."));
    assert_eq!(reason(f.owner("decisions.save", decision_input("cafe", "allergens", 1, "Mine."))), "stale_revision");
    assert_eq!((&f.read("allergens")["decision"]["words"], &f.read("allergens")["latest"]), (&json!("Theirs."), &json!(2)));

    // Two decisions replacing the same one, and a rule saved while its decision moves on.
    let mut theirs = decision_input("cafe", "theirs", 0, "Theirs.");
    theirs["replaces"] = named("allergens", 2);
    race(theirs);
    assert_eq!(reason(f.replace("mine", named("allergens", 2))), "replaced");
    assert_eq!(f.read("allergens")["replaced_by"], named("theirs", 1));
    race(decision_input("cafe", "theirs", 1, "Changed."));
    assert_eq!(reason(f.follow("calm", 0, named("theirs", 1), "enforced")), "stale_revision");
}

/// When a decision moves on, what still follows the old one is listed, and changes only when someone changes it.
#[test]
fn a_replaced_decision_lists_what_still_follows_it_and_changes_none() {
    let f = Fixture::new();
    let first_mate = f.crew("cafe", "first-mate");
    f.decide("allergens", 0, "Name every one.");
    ok(f.follow("calm", 0, named("allergens", 1), "enforced"));
    ok(f.follow("gone", 0, named("allergens", 1), "retired"));
    let a = f.assignment("cafe", "maker");
    let plan = ok(f.plan_following(&first_mate, &a, 0, json!([named("house", 1), named("allergens", 1)])));
    assert_eq!(plan["follows"], json!([named("allergens", 1), named("house", 1)]));
    let work = f.submit("cafe", &a, "today", json!([part("menu/lunch", "soup", "stew")]));
    f.keeps_to_plan("cafe", &a, &work);
    ok(f.answer(&f.crew("cafe", "checker"), "cafe", &a, "calm", &work, "holds", judged("Fine.")));
    let before = f.ready("cafe", &a);
    assert_eq!(before["ready"], true);

    let follower = |kind: &str, name: &str, behind: bool| json!({ "kind": kind, "name": name, "follows": named("allergens", 1), "behind": behind });
    assert_eq!(f.read("allergens")["followed_by"], json!([follower("rule", "calm", false), follower("plan", &a, false)]));
    let revised = f.decide("allergens", 1, "Name nuts.");
    let behind = json!([follower("rule", "calm", true), follower("plan", &a, true)]);
    assert_eq!((&revised["followed_by"], &revised["followers"]), (&behind, &json!(2)));
    assert_eq!(f.ready("cafe", &a), before, "nothing moved");
    let rules = ok(f.owner("rules.list", json!({ "ship": "cafe" })));
    assert_eq!((&rules["rules"][0]["words"], &rules["rules"][0]["source"]), (&json!("Name every one."), &named("allergens", 1)));

    // Nothing new follows the old revision, and what already does can still change in other ways.
    assert_eq!(reason(f.follow("new", 0, named("allergens", 1), "enforced")), "stale_revision");
    let b = f.assignment("cafe", "maker");
    assert_eq!(reason(f.plan_following(&first_mate, &b, 0, json!([named("allergens", 1)]))), "stale_revision");
    ok(f.follow("calm", 1, named("allergens", 1), "watching"));

    // Another decision takes its place. Both name what is left behind.
    let instead = ok(f.replace("food-labels", named("allergens", 2)));
    assert_eq!(instead["followed_by"], behind);
    let old = f.read("allergens");
    assert_eq!((&old["followed_by"], &old["replaced_by"]), (&behind, &named("food-labels", 1)));
    assert_eq!(old["decision"]["words"], "Name nuts.", "still there to read");
    assert_eq!(f.names(&first_mate), ["food-labels", "house"]);
    let refused = f.owner("decisions.save", decision_input("cafe", "allergens", 2, "Again."));
    assert_eq!(refused.error.as_ref().unwrap().details["successor"], "food-labels");
    assert_eq!(reason(refused), "replaced");
    assert_eq!(reason(f.replace("third", named("allergens", 2))), "replaced");
    assert_eq!(reason(f.follow("new", 0, named("allergens", 2), "enforced")), "replaced");
    assert_eq!(reason(f.replace("self", named("self", 1))), "bad_input");

    // A replacement keeps what the plan follows. The owner moves each on, and it is asked about again.
    let c = f.replacing(Some(&a), "cafe", "maker");
    assert_eq!(reason(f.plan_following(&first_mate, &c, 0, json!([named("house", 1)]))), "escalation_requires_owner");
    ok(f.plan_following(&first_mate, &c, 0, json!([named("allergens", 1), named("house", 1)])));
    assert_eq!(f.read("allergens")["followed_by"][1]["name"], json!(c), "not the assignment it replaced");
    f.submit("cafe", &c, "today", json!([part("menu/lunch", "soup", "stew")]));
    assert_eq!(f.state("cafe", &c, PLAN_RULE), "holds");
    ok(f.plan_following(&f.owner, &c, 1, json!([named("food-labels", 1), named("house", 1)])));
    assert_eq!(f.state("cafe", &c, PLAN_RULE), "unanswered");
    ok(f.follow("calm", 2, named("food-labels", 1), "enforced"));
    let done = f.read("food-labels");
    assert!(done["followed_by"].as_array().unwrap().iter().all(|f| f["behind"] == false), "{done}");
    assert_eq!((&done["followers"], &f.read("allergens")["followers"]), (&json!(2), &json!(0)));
}

/// A Voyage's decision becomes the Ship's with its exact words and where it was asked, and only once.
#[test]
fn a_resolved_voyage_decision_becomes_the_ships_word_for_word() {
    let f = Fixture::new();
    let words = " Name \"every\" allergen,\n always \u{1f35c} ";
    let body = |status: &str| json!({ "question": "Which\tones?", "status": status, "resolution": words, "source": "owner in chat" });
    let from = |decision: &str, entry: &Value| {
        f.owner("decisions.save", json!({ "ship": "cafe", "decision": decision, "base": 0, "from": { "kind": "voyage", "entry": entry } }))
    };
    // The socket's unproved "owner" is how an agent could invent one.
    let invented = f.asked(&Caller::socket(CallerKind::Person, "owner", Some(501)), None, body("resolved"));
    let open = f.asked(&f.owner, None, body("requested"));
    for entry in [&invented, &open, &json!("ve_none")] {
        assert_eq!(reason(from("allergens", entry)), "not_the_owners_decision");
    }
    let settled = f.asked(&f.owner, Some(&open), body("resolved"));
    let made = ok(from("allergens", &settled));
    assert_eq!((&made["decision"]["question"], &made["decision"]["words"]), (&json!("Which\tones?"), &json!(words)));
    assert_eq!(made["decision"]["asked_in"], json!({ "voyage": "work", "entry": settled }));
    let again = from("food", &settled);
    assert_eq!(again.error.as_ref().unwrap().details["decision"], "allergens");
    assert_eq!(reason(again), "already_recorded");

    // What someone else wrote down for the owner, saved by the owner in their own words.
    let mut own = decision_input("cafe", "labels", 0, "On the menu.");
    own["from"]["asked_in"] = invented.clone();
    assert_eq!(ok(f.owner("decisions.save", own.clone()))["decision"]["asked_in"]["entry"], invented);
    own["decision"] = json!("other");
    own["from"]["asked_in"] = json!("ve_none");
    assert_eq!(reason(f.owner("decisions.save", own)), "not_found");
    // Changed later in the Voyage: the Ship keeps what it has, and the old entry can't be used again.
    let changed = f.asked(&f.owner, Some(&settled), body("resolved"));
    ok(f.owner("decisions.save", json!({ "ship": "cafe", "decision": "allergens", "base": 1, "from": { "kind": "voyage", "entry": changed } })));
    assert_eq!(reason(from("late", &settled)), "not_the_owners_decision");
}

/// One Ship's crew neither reads, drafts nor follows another's decisions.
#[test]
fn another_ships_decision_is_out_of_reach() {
    let f = Fixture::new();
    ok(f.owner("decisions.save", decision_input("app", "secret", 0, "App only.")));
    let checker = f.crew("cafe", "checker");
    let mut draft = draft_input("new", 0, "Mine.");
    draft["ship"] = json!("app");
    for (op, input) in [
        ("decisions.list", json!({ "ship": "app" })),
        ("decisions.drafts", json!({ "ship": "app" })),
        ("decisions.read", json!({ "ship": "app", "decision": "secret" })),
        ("decisions.draft", draft),
    ] {
        assert_eq!(reason(f.run(&checker, op, input)), "forbidden", "{op}");
    }
    assert_eq!(reason(f.run(&checker, "decisions.read", json!({ "ship": "cafe", "decision": "secret" }))), "not_found");
    assert_eq!(reason(f.replace("other", named("secret", 1))), "not_found");
    assert_eq!(reason(f.follow("calm", 0, named("secret", 1), "enforced")), "not_found");
    let a = f.assignment("cafe", "maker");
    assert_eq!(reason(f.plan_following(&f.crew("cafe", "first-mate"), &a, 0, json!([named("secret", 1)]))), "not_found");
    // The same name in two Ships is two decisions.
    f.decide("secret", 0, "Cafe's.");
    assert_eq!(ok(f.owner("decisions.read", json!({ "ship": "app", "decision": "secret" })))["decision"]["words"], "App only.");
}

/// A retry changes nothing twice, a key never carries other input, and every write names its receipt.
#[test]
fn a_retry_writes_once_and_a_key_never_carries_other_input() {
    let f = Fixture::new();
    let checker = f.crew("cafe", "checker");
    let send = |by: &Caller, op: &str, input: Value, key: &str| f.engine.dispatch(Call::new(op, input).with_idempotency_key(key), by);
    let first = send(&f.owner, "decisions.save", decision_input("cafe", "one", 0, "Yes."), "k-save");
    let again = send(&f.owner, "decisions.save", decision_input("cafe", "one", 0, "Yes."), "k-save");
    assert_eq!((first.receipt.id.clone(), first.result), (again.receipt.id, again.result));
    assert_eq!(reason(send(&f.owner, "decisions.save", decision_input("cafe", "one", 1, "No."), "k-save")), "idempotency_key_reused");
    let drafted = ok(send(&checker, "decisions.draft", draft_input("two", 0, "Yes."), "k-draft"));
    assert_eq!(ok(send(&checker, "decisions.draft", draft_input("two", 0, "Yes."), "k-draft")), drafted);
    assert_eq!(ok(send(&checker, "decisions.draft", draft_input("two", 0, "Yes."), "k-other")), drafted, "the same draft after its key is forgotten");
    let confirm = json!({ "ship": "cafe", "draft": drafted["draft"] });
    let made = ok(send(&f.owner, "decisions.confirm", confirm.clone(), "k-confirm"));
    assert_eq!(ok(send(&f.owner, "decisions.confirm", confirm, "k-confirm")), made);
    assert_eq!((f.count("ship_decision"), f.count("decision_draft")), (4, 1));
    let kept: String = f.engine.lock_db().query_row("SELECT receipt FROM ship_decision WHERE decision = 'one'", [], |r| r.get(0)).unwrap();
    assert_eq!(kept, first.receipt.id);

    let reopened = Engine::open(f.engine.home()).unwrap();
    let read = reopened.dispatch(Call::new("decisions.read", json!({ "ship": "cafe", "decision": "two" })), &checker);
    assert_eq!(ok(read)["decision"]["words"], "Yes.");
}

/// Exactly 50 to a page, 64 to a plan and 200 followers, and nothing is dropped without a word.
#[test]
fn lists_page_and_limits_are_exact() {
    let f = Fixture::with(&["cafe"]);
    let checker = f.crew("cafe", "checker");
    for n in 0..64 {
        f.decide(&format!("d-{n:03}"), 0, "Yes.");
        ok(f.run(&checker, "decisions.draft", draft_input(&format!("p-{n:03}"), 0, "Yes.")));
    }
    let page = |op: &str, key: &str, from: Value| ok(f.run(&checker, op, json!({ "ship": "cafe", key: from })));
    let first = page("decisions.list", "after", Value::Null);
    assert_eq!((first["decisions"].as_array().unwrap().len(), first["next_after"].as_str()), (50, Some("d-049")));
    let rest = page("decisions.list", "after", first["next_after"].clone());
    assert_eq!((rest["decisions"].as_array().unwrap().len(), &rest["next_after"]), (15, &Value::Null));
    let first = page("decisions.drafts", "before", Value::Null);
    assert_eq!((first["drafts"].as_array().unwrap().len(), &first["drafts"][0]["proposes"]["decision"]), (50, &json!("p-063")));
    let rest = page("decisions.drafts", "before", first["next_before"].clone());
    assert_eq!((rest["drafts"].as_array().unwrap().len(), &rest["next_before"]), (14, &Value::Null));

    let first_mate = f.crew("cafe", "first-mate");
    let mut follows: Vec<Value> = (0..64).map(|n| named(&format!("d-{n:03}"), 1)).collect();
    let a = f.assignment("cafe", "maker");
    follows.push(named("house", 1));
    assert_eq!(reason(f.plan_following(&first_mate, &a, 0, json!(follows))), "too_large");
    follows.pop();
    ok(f.plan_following(&first_mate, &a, 0, json!(follows)));
    let b = f.assignment("cafe", "maker");
    assert_eq!(reason(f.plan_following(&first_mate, &b, 0, json!([named("house", 1), named("house", 1)]))), "bad_input");

    {
        let db = f.engine.lock_db();
        let content = json!({ "source": named("house", 1), "standing": "enforced" }).to_string();
        for n in 0..201 {
            db.execute("INSERT INTO ship_rule (ship, rule, revision, content, saved_by, saved_at) VALUES ('cafe', ?1, 1, ?2, 'x', 1)", params![format!("r-{n}"), content]).unwrap();
        }
    }
    let house = f.read("house");
    assert_eq!((house["followed_by"].as_array().unwrap().len(), &house["followers"]), (200, &json!(201)));
}

/// Where the crew can read the Voyage, a draft names the entry and they see it. A question's one live decision may be
/// recorded from its later entry, also after it took another's place.
#[test]
fn a_question_keeps_its_place_for_those_who_can_read_it() {
    let f = Fixture::with(&["cafe"]);
    let checker = f.crew("cafe", "checker");
    let body = |status: &str| json!({ "question": "Which?", "status": status, "resolution": "All.", "source": "owner in chat" });
    let open = f.asked(&f.owner, None, body("requested"));
    let mut draft = draft_input("allergens", 0, "All.");
    draft["asked_in"] = open.clone();
    let drafted = ok(f.run(&checker, "decisions.draft", draft));
    let waiting = ok(f.run(&f.crew("cafe", "maker"), "decisions.drafts", json!({ "ship": "cafe" })));
    assert_eq!(waiting["drafts"][0]["proposes"]["asked_in"], open);
    ok(f.owner("decisions.confirm", json!({ "ship": "cafe", "draft": drafted["draft"] })));
    let read = ok(f.run(&checker, "decisions.read", json!({ "ship": "cafe", "decision": "allergens" })));
    assert_eq!(read["decision"]["asked_in"], json!({ "voyage": "work", "entry": open }));

    let settled = f.asked(&f.owner, Some(&open), body("resolved"));
    let from = |decision: &str, base: u32| {
        f.owner("decisions.save", json!({ "ship": "cafe", "decision": decision, "base": base, "from": { "kind": "voyage", "entry": settled } }))
    };
    ok(from("allergens", 1));
    ok(f.replace("labels", named("allergens", 2)));
    ok(from("labels", 1));
    let other = from("other", 0);
    assert_eq!(other.error.as_ref().unwrap().details["decision"], "labels", "names the one in force");
    assert_eq!(reason(other), "already_recorded");
}

/// A Voyage a role cannot read and an entry that does not exist get the same refusal.
#[test]
fn an_entry_a_role_cannot_read_is_refused_like_one_that_is_not_there() {
    let f = Fixture::new();
    let hidden = f.asked(&f.owner, None, json!({ "question": "Which?", "status": "requested" }));
    let refusal = |entry: Value| {
        let mut draft = draft_input("new", 0, "Mine.");
        draft["asked_in"] = entry;
        f.run(&f.crew("cafe", "checker"), "decisions.draft", draft).error.unwrap()
    };
    assert_eq!(refusal(hidden), refusal(json!("ve_none")));
}
