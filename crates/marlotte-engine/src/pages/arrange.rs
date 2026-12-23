//! Where a Page belongs, whether it is archived, whether a report is open, and saved looks. `first_mate.rs` holds who is
//! refused.
use super::first_mate::{bind, reason};
use super::*;

fn arrange(f: &Fixture, who: &Caller, page: &Value, base: u64, change: Value, key: &str) -> Reply {
    run(&f.engine, who, "pages.arrange", json!({"ship":"ship","page":page,"base":base,"change":change}), key)
}
fn to(kind: &str, id: &str) -> Value {
    json!({"kind":"move","place":{"kind":kind,"id":id}})
}
/// Starts a Voyage as `who`, in `scope`.
fn voyage(f: &Fixture, who: &Caller, slug: &str, scope: &str) {
    let body = json!({"title":slug,"status":"open","scope":scope});
    let input = json!({"voyage":slug,"kind":"voyage","level":"recorded","body":body});
    ok(run(&f.engine, who, "voyage.record", input, &format!("voyage-{slug}")));
}
fn listed(f: &Fixture, filter: Value) -> Vec<Value> {
    let mut input = json!({"ship":"ship"});
    input.as_object_mut().unwrap().extend(filter.as_object().unwrap().clone());
    ok(run(&f.engine, &f.owner, "pages.list", input, ""))["pages"].as_array().unwrap().iter().map(|p| p["page"].clone()).collect()
}
/// A second Engine on the same store, as another process would have.
fn peer(f: &Fixture) -> Engine {
    std::fs::remove_file(f.dir.path().join("private/owner.token")).unwrap();
    let peer = Engine::open(f.dir.path()).unwrap();
    peer.lock_db()
        .execute("UPDATE crew_owner SET token_sha256=?1 WHERE singleton=1", [registry::sha256_hex(b"synthetic")])
        .unwrap();
    peer
}

#[test]
fn a_page_moves_between_the_ship_a_mission_and_a_voyage_and_says_who_moved_it() {
    let f = Fixture::new();
    let (mate, _) = bind(&f, "ship", "first-mate", "mate");
    voyage(&f, &f.owner, "sail", "mission:north");
    let page = ok(f.save("p", create()))["page"].clone();
    let other = ok(f.save("q", create()))["page"].clone();
    let at = |page: &Value| ok(run(&f.engine, &f.owner, "pages.read", json!({"ship":"ship","page":page}), ""))["arrangement"].clone();
    assert_eq!(at(&page), json!({"number":0,"place":{"kind":"ship"},"archived":false,"by":null,"at":null}));

    let moved = ok(arrange(&f, &f.owner, &page, 0, to("voyage", "sail"), "a"));
    assert_eq!(moved["arrangement"]["place"], json!({"kind":"voyage","id":"sail"}));
    assert_eq!((&moved["arrangement"]["number"], &moved["arrangement"]["by"]), (&json!(1), &json!("person:owner")));
    assert!(moved["arrangement"]["at"].is_string() && moved.get("conflict").is_none());
    let next = ok(arrange(&f, &mate, &page, 1, to("mission", "north"), "b"));
    assert_eq!((&next["arrangement"]["number"], &next["arrangement"]["by"]), (&json!(2), &json!("agent:first-mate@ship")));
    assert_eq!(at(&page), next["arrangement"]);

    // Each place lists its own, exactly. A Page nobody moved is the Ship's.
    assert_eq!(listed(&f, json!({"place":{"kind":"mission","id":"north"}})), [page.clone()]);
    assert!(listed(&f, json!({"place":{"kind":"voyage","id":"sail"}})).is_empty());
    assert_eq!(listed(&f, json!({"place":{"kind":"ship"}})), [other.clone()]);
    assert_eq!(listed(&f, json!({})), [other.clone(), page.clone()]);
    ok(arrange(&f, &f.owner, &page, 2, json!({"kind":"move","place":{"kind":"ship"}}), "c"));
    assert_eq!(listed(&f, json!({"place":{"kind":"ship"}})), [other, page.clone()]);

    // Its text and revisions are untouched, and the history keeps every move.
    assert_eq!((f.count("page_version"), f.count("page_arrangement")), (2, 3));
    // Asking for what already holds records nothing and still names who made it so.
    let same = ok(arrange(&f, &mate, &page, 3, json!({"kind":"move","place":{"kind":"ship"}}), "d"));
    assert_eq!((&same["arrangement"]["number"], &same["arrangement"]["by"]), (&json!(3), &json!("person:owner")));
    let f = f.restart();
    let input = json!({"ship":"ship","page":page});
    assert_eq!(ok(run(&f.engine, &f.owner, "pages.read", input, ""))["arrangement"], same["arrangement"]);
}

#[test]
fn a_place_must_be_a_mission_or_voyage_of_the_same_ship() {
    let f = Fixture::new();
    let assigned = |voyage: &str, ship: &str| {
        json!({"voyage":voyage,"kind":"assignment","level":"recorded","ship":ship,"body":{"step":"s","holder":{"role":"builder"}}})
    };
    // Who wrote a Voyage's record names its Ship, or an assignment in it does.
    let (elsewhere, _) = bind(&f, "other", "first-mate", "elsewhere");
    voyage(&f, &elsewhere, "theirs", "mission:south");
    voyage(&f, &f.owner, "ours", "mission:north");
    voyage(&f, &f.owner, "nobodys", "ship");
    bind(&f, "ship", "first-mate", "mate");
    ok(run(&f.engine, &f.owner, "voyage.record", assigned("ours", "ship"), "ours-is"));
    let page = ok(f.save("p", create()))["page"].clone();
    // The owner's own record names no Ship, until an assignment does.
    ok(arrange(&f, &f.owner, &page, 0, to("voyage", "nobodys"), "free"));
    ok(run(&f.engine, &f.owner, "voyage.record", assigned("nobodys", "other"), "assign"));
    for (n, (place, why)) in [
        (to("voyage", "theirs"), "other_ship"),
        (to("mission", "south"), "other_ship"),
        (to("voyage", "nobodys"), "other_ship"),
        (to("voyage", "none"), "not_found"),
        (to("mission", "none"), "not_found"),
        (to("voyage", ""), "not_found"),
        (json!({"kind":"move","place":{"kind":"ship","id":"x"}}), "bad_input"),
        (json!({"kind":"move"}), "bad_input"),
    ]
    .into_iter()
    .enumerate()
    {
        assert_eq!(reason(arrange(&f, &f.owner, &page, 1, place.clone(), &format!("bad-{n}"))), why, "{place}");
    }
    assert_eq!(reason(arrange(&f, &f.owner, &json!("pg_none"), 0, json!({"kind":"archive"}), "gone")), "not_found");
    assert_eq!(reason(arrange(&f, &f.owner, &page, 9, json!({"kind":"archive"}), "ahead")), "bad_input");
    assert_eq!(reason(arrange(&f, &f.owner, &page, 1, json!({"kind":"archive"}), "")), "bad_input", "no key");
    ok(arrange(&f, &f.owner, &page, 1, to("mission", "north"), "ours"));
    assert_eq!(f.count("page_arrangement"), 2);
}

#[test]
fn archiving_hides_a_page_from_version_3_lists_and_keeps_every_revision() {
    let f = Fixture::new();
    let page = ok(f.save("p", create()))["page"].clone();
    let other = ok(f.save("q", create()))["page"].clone();
    ok(arrange(&f, &f.owner, &page, 0, json!({"kind":"archive"}), "a"));
    assert_eq!(listed(&f, json!({})), [other.clone()]);
    assert_eq!(listed(&f, json!({"archived":"only"})), [page.clone()]);
    assert_eq!(listed(&f, json!({"archived":"include"})), [other.clone(), page.clone()]);
    // Earlier versions cannot mark one or ask for one, so they keep showing it.
    for v in [1, 2] {
        let old = ok(run_v(&f.engine, &f.owner, "pages.list", v, json!({"ship":"ship"})));
        assert_eq!(old["pages"].as_array().unwrap().len(), 2);
        assert!(old["pages"][1].get("arrangement").is_none());
    }
    // It still reads and saves.
    let edit = json!({"kind":"edit","page":page,"base":1,"title":"Notes","paragraphs":[{"text":"more"}]});
    assert_eq!(ok(f.save("edit", edit))["revision"], 2);
    assert!(f.read(&f.owner, &page, Some(1)).ok);
    let back = ok(arrange(&f, &f.owner, &page, 1, json!({"kind":"unarchive"}), "b"));
    assert_eq!((&back["arrangement"]["archived"], &back["arrangement"]["number"]), (&json!(false), &json!(2)));
    assert_eq!(listed(&f, json!({})), [other, page]);
    // One at a time, a hidden Page neither shortens a page of the list nor ends it.
    let third = ok(f.save("r", create()))["page"].clone();
    ok(arrange(&f, &f.owner, &third, 0, json!({"kind":"archive"}), "c"));
    let first = ok(run(&f.engine, &f.owner, "pages.list", json!({"ship":"ship","limit":1}), ""));
    assert_eq!(first["pages"].as_array().unwrap().len(), 1);
    assert!(first["next_before"].is_string());
}

#[test]
fn a_reader_of_one_shared_revision_is_not_told_where_the_page_is() {
    let f = Fixture::new();
    let (reader, target) = bind(&f, "ship", "reader", "reader");
    let page = ok(f.save("p", create()))["page"].clone();
    ok(f.save("share", json!({"kind":"share","page":page,"base":1,"reader":target,"allow":true})));
    ok(arrange(&f, &f.owner, &page, 0, json!({"kind":"archive"}), "a"));
    let read = ok(run(&f.engine, &reader, "pages.read", json!({"ship":"ship","page":page,"revision":1}), ""));
    assert_eq!((read["title"].as_str(), &read["arrangement"]), (Some("Notes"), &Value::Null));
}

/// Two writers from the same number: the second sees the first's change and changes nothing, whichever Engine it is on.
#[test]
fn of_two_moves_at_once_the_second_conflicts_and_a_repeat_gets_the_first_reply() {
    let f = Fixture::new();
    let (mate, _) = bind(&f, "ship", "first-mate", "mate");
    voyage(&f, &f.owner, "sail", "ship");
    let page = ok(f.save("p", create()))["page"].clone();
    let (other, who, on) = (peer(&f), mate.clone(), page.clone());
    f.engine.before_next_write(move || {
        let input = json!({"ship":"ship","page":on,"base":0,"change":{"kind":"archive"}});
        ok(run(&other, &who, "pages.arrange", input, "theirs"));
    });
    let late = ok(arrange(&f, &f.owner, &page, 0, to("voyage", "sail"), "mine"));
    assert_eq!(late["conflict"]["proposed"], to("voyage", "sail"));
    assert_eq!(late["conflict"]["base"]["number"], 0);
    assert_eq!((&late["arrangement"]["archived"], &late["arrangement"]["by"]), (&json!(true), &json!("agent:first-mate@ship")));
    assert_eq!(f.count("page_arrangement"), 1);
    // The conflict is the answer to that key for good. Another input under it is refused.
    ok(arrange(&f, &f.owner, &page, 1, to("voyage", "sail"), "again"));
    assert_eq!(ok(arrange(&f, &f.owner, &page, 0, to("voyage", "sail"), "mine")), late);
    assert_eq!(reason(arrange(&f, &f.owner, &page, 2, to("voyage", "sail"), "mine")), "idempotency_key_reused");

    // The same call sent twice at once is made once.
    let (other, who, on) = (peer(&f), f.owner.clone(), page.clone());
    f.engine.before_next_write(move || {
        let input = json!({"ship":"ship","page":on,"base":2,"change":{"kind":"unarchive"}});
        ok(run(&other, &who, "pages.arrange", input, "twice"));
    });
    let twice = ok(arrange(&f, &f.owner, &page, 2, json!({"kind":"unarchive"}), "twice"));
    assert!(twice.get("conflict").is_none());
    assert_eq!((&twice["arrangement"]["number"], f.count("page_arrangement")), (&json!(3), 3));
}

#[test]
fn a_failed_receipt_moves_nothing() {
    let f = Fixture::new();
    let page = ok(f.save("p", create()))["page"].clone();
    f.engine
        .lock_db()
        .execute_batch("CREATE TRIGGER fail BEFORE INSERT ON idempotency BEGIN SELECT RAISE(ABORT,'no room'); END;")
        .unwrap();
    assert!(!arrange(&f, &f.owner, &page, 0, json!({"kind":"archive"}), "a").ok);
    assert_eq!(f.count("page_arrangement"), 0);
}

#[test]
fn a_report_is_open_until_resolved_and_two_who_resolve_it_at_once_get_the_same_answer() {
    let f = Fixture::new();
    let (mate, _) = bind(&f, "ship", "first-mate", "mate");
    ok(run(&f.engine, &f.owner, "reports.create", json!({"note":"The menu is empty."}), "r"));
    let resolve = |who: &Caller, resolved: bool, key: &str| run(&f.engine, who, "reports.resolve", json!({"report":1,"resolved":resolved}), key);
    let show = || ok(run(&f.engine, &f.owner, "reports.show", json!({"report":1}), ""));
    assert_eq!((&show()["state"], &show()["state_by"], &show()["state_at"]), (&json!("open"), &Value::Null, &Value::Null));
    assert!(ok(run_v(&f.engine, &f.owner, "reports.show", 1, json!({"report":1}))).get("state").is_none());

    let (other, who) = (peer(&f), mate.clone());
    f.engine.before_next_write(move || {
        ok(run(&other, &who, "reports.resolve", json!({"report":1,"resolved":true}), "theirs"));
    });
    let mine = ok(resolve(&f.owner, true, "mine"));
    assert_eq!((&mine["state"], &mine["state_by"]), (&json!("resolved"), &json!("agent:first-mate@ship")));
    assert!(mine["state_at"].is_string());
    assert_eq!(f.count("report_state"), 1);
    assert_eq!(ok(resolve(&f.owner, false, "open"))["state_by"], "person:owner");
    // A repeat of the first call gets its first reply and resolves nothing again.
    assert_eq!(ok(resolve(&f.owner, true, "mine")), mine);
    assert_eq!((&show()["state"], f.count("report_state")), (&json!("open"), 2));

    ok(run(&f.engine, &f.owner, "reports.create", json!({"note":"Second"}), "r2"));
    ok(run(&f.engine, &mate, "reports.resolve", json!({"report":2,"resolved":true}), "second"));
    let numbers = |state: Value| -> Vec<Value> {
        let listed = ok(run(&f.engine, &mate, "reports.list", json!({"state":state}), ""));
        listed["reports"].as_array().unwrap().iter().map(|r| json!([r["report"], r["state"]])).collect()
    };
    assert_eq!(numbers(Value::Null), [json!([2, "resolved"]), json!([1, "open"])]);
    assert_eq!(numbers(json!("open")), [json!([1, "open"])]);
    assert_eq!(numbers(json!("resolved")), [json!([2, "resolved"])]);
    assert_eq!(reason(run(&f.engine, &f.owner, "reports.resolve", json!({"report":9,"resolved":true}), "none")), "not_found");
    assert_eq!(reason(resolve(&f.owner, true, "")), "bad_input", "no key");
}

fn look(world: &str) -> Value {
    json!({"v":1,"parts":{"world":{"choice":world,"locked":true},"crew":{"choice":[{"species":"cat"},{"species":"frog"}],"locked":false}}})
}

#[test]
fn a_ship_and_a_voyage_keep_a_chosen_look_until_it_is_cleared() {
    let f = Fixture::new();
    let (mate, _) = bind(&f, "ship", "first-mate", "mate");
    voyage(&f, &f.owner, "sail", "ship");
    let set = |who: &Caller, voyage: Value, base: u64, look: Value, key: &str| {
        run(&f.engine, who, "looks.set", json!({"ship":"ship","voyage":voyage,"base":base,"look":look}), key)
    };
    let looks = || ok(run(&f.engine, &mate, "looks.list", json!({"ship":"ship"}), ""));
    assert_eq!(looks(), json!({"looks":[],"next_after":null}));
    let sail = ok(set(&mate, json!("sail"), 0, look("forest"), "a"))["saved"].clone();
    let own = ok(set(&f.owner, Value::Null, 0, look("space"), "b"))["saved"].clone();
    assert_eq!((&own["voyage"], &own["look"], &own["by"]), (&Value::Null, &look("space"), &json!("person:owner")));
    assert_eq!((&sail["voyage"], &sail["number"], &sail["by"]), (&json!("sail"), &json!(1), &json!("agent:first-mate@ship")));
    assert_eq!(looks()["looks"], json!([own, sail]));
    let page = ok(run(&f.engine, &mate, "looks.list", json!({"ship":"ship","limit":1}), ""));
    assert_eq!((page["looks"].as_array().unwrap().len(), &page["next_after"]), (1, &json!("")));
    let rest = ok(run(&f.engine, &mate, "looks.list", json!({"ship":"ship","after":""}), ""));
    assert_eq!(rest, json!({"looks":[sail],"next_after":null}));

    let stale = ok(set(&f.owner, json!("sail"), 0, look("space"), "c"));
    assert_eq!((&stale["saved"], &stale["conflict"]["proposed"]), (&sail, &look("space")));
    let cleared = ok(set(&f.owner, json!("sail"), 1, Value::Null, "d"))["saved"].clone();
    assert_eq!((&cleared["number"], &cleared["look"]), (&json!(2), &Value::Null));
    assert_eq!(looks()["looks"][1], cleared, "its number is there to start the next change from");
    assert_eq!(f.count("ship_look"), 3);
}

#[test]
fn a_look_is_bounded_and_its_names_are_never_read() {
    let f = Fixture::new();
    let set = |look: Value, key: &str| {
        run(&f.engine, &f.owner, "looks.set", json!({"ship":"ship","voyage":null,"base":0,"look":look}), key)
    };
    let part = |choice: Value| json!({"v":1,"parts":{"world":{"choice":choice,"locked":false}}});
    let many: serde_json::Map<_, _> = (0..32).map(|n| (format!("t{n}"), json!("x".repeat(64)))).collect();
    for (n, (bad, why)) in [
        (json!({"v":0,"parts":{"world":{"choice":"a","locked":false}}}), "bad_input"),
        (json!({"v":1,"parts":{}}), "bad_input"),
        (json!({"v":1,"parts":{"world":{"choice":"a"}}}), "bad_input"),
        (json!({"v":1,"parts":{"a world":{"choice":"a","locked":false}}}), "bad_input"),
        (json!({"v":1,"parts":{},"more":1}), "bad_input"),
        (part(json!("")), "bad_input"),
        (part(json!("x".repeat(65))), "bad_input"),
        (part(json!("a\nb")), "bad_input"),
        (part(json!(7)), "bad_input"),
        (part(json!({"deep":{"er":"x"}})), "bad_input"),
        (part(json!(vec![json!({"a":"b"}); 33])), "bad_input"),
        (part(json!([many, many])), "too_large"),
    ]
    .into_iter()
    .enumerate()
    {
        assert_eq!(reason(set(bad.clone(), &format!("bad-{n}"))), why, "{bad}");
    }
    let gone = run(&f.engine, &f.owner, "looks.set", json!({"ship":"ship","voyage":"none","base":0,"look":look("sea")}), "v");
    assert_eq!(reason(gone), "not_found");
    assert_eq!(f.count("ship_look"), 0);
    // A world, part or trait no Engine has heard of is kept as it is.
    let new = json!({"v":7,"parts":{"weather":{"choice":{"storm":"très fort"},"locked":true},"world":{"choice":"desert","locked":false}}});
    assert_eq!(ok(set(new.clone(), "new"))["saved"]["look"], new);
}

fn block(id: &str, kind: &str, shows: Value) -> Value {
    json!({"id":id,"kind":kind,"shows":shows,"column":0,"order":0,"width":2,"height":3})
}

#[test]
fn an_overview_keeps_its_layout_until_it_goes_back_to_the_default() {
    let f = Fixture::new();
    let (mate, _) = bind(&f, "ship", "first-mate", "mate");
    voyage(&f, &f.owner, "sail", "ship");
    voyage(&f, &f.owner, "other", "ship");
    let set = |who: &Caller, voyage: Value, base: u64, layout: Value, key: &str| {
        run(&f.engine, who, "layouts.set", json!({"ship":"ship","voyage":voyage,"base":base,"layout":layout}), key)
    };
    let list = |mut more: Value| {
        more["ship"] = json!("ship");
        ok(run(&f.engine, &mate, "layouts.list", more, ""))
    };
    let of = |kind: &str| json!({"v":1,"blocks":[block("b1", kind, json!({}))]});
    assert_eq!(list(json!({})), json!({"layouts":[],"next_after":null}));
    let first = ok(set(&mate, json!("sail"), 0, of("plan"), "a"));
    let sail = first["saved"].clone();
    let own = ok(set(&f.owner, Value::Null, 0, of("page"), "b"))["saved"].clone();
    let other = ok(set(&f.owner, json!("other"), 0, json!({"v":1,"blocks":[]}), "o"))["saved"].clone();
    assert_eq!((&own["voyage"], &own["layout"], &own["by"]), (&Value::Null, &of("page"), &json!("person:owner")));
    assert_eq!((&sail["voyage"], &sail["number"], &sail["by"]), (&json!("sail"), &json!(1), &json!("agent:first-mate@ship")));
    assert!(sail["at"].is_string());
    assert_eq!(list(json!({}))["layouts"], json!([own, other, sail]));
    assert_eq!(list(json!({"voyage":"sail"})), json!({"layouts":[own, sail],"next_after":null}), "all one overview needs");
    assert_eq!(list(json!({"limit":1})), json!({"layouts":[own],"next_after":""}));
    assert_eq!(list(json!({"limit":1,"after":""})), json!({"layouts":[other],"next_after":"other"}));
    assert_eq!(list(json!({"after":"other"})), json!({"layouts":[sail],"next_after":null}));

    let stale = ok(set(&f.owner, json!("sail"), 0, of("page"), "c"));
    assert_eq!((&stale["saved"], &stale["conflict"]["base"]["number"], &stale["conflict"]["proposed"]), (&sail, &json!(0), &of("page")));
    assert_eq!(ok(set(&f.owner, json!("sail"), 1, of("plan"), "same"))["saved"], sail, "what already holds records nothing");
    let back = ok(set(&f.owner, json!("sail"), 1, Value::Null, "d"))["saved"].clone();
    assert_eq!((&back["number"], &back["layout"]), (&json!(2), &Value::Null));
    assert_eq!(ok(set(&mate, json!("sail"), 0, of("plan"), "a")), first, "an exact repeat gets its first reply");
    assert_eq!(list(json!({"voyage":"sail"}))["layouts"][1], back, "its number is there to start the next change from");
    assert_eq!(f.count("voyage_layout"), 4);
    for limit in [0, 101] {
        assert_eq!(reason(run(&f.engine, &mate, "layouts.list", json!({"ship":"ship","limit":limit}), "")), "bad_input");
    }
}

#[test]
fn a_layout_is_bounded_and_what_its_blocks_name_is_never_read() {
    let f = Fixture::new();
    let set = |layout: Value, key: &str| {
        run(&f.engine, &f.owner, "layouts.set", json!({"ship":"ship","base":0,"layout":layout}), key)
    };
    let of = |blocks: Vec<Value>| json!({"v":1,"blocks":blocks});
    let one = |shows: Value| of(vec![block("b1", "page", shows)]);
    let with = |field: &str, value: Value| {
        let mut b = block("b1", "page", json!({}));
        b[field] = value;
        of(vec![b])
    };
    let blocks = |n: usize| of((0..n).map(|n| block(&format!("b{n}"), "plan", json!({}))).collect());
    let names: serde_json::Map<_, _> = (0..33).map(|n| (format!("n{n}"), json!("x"))).collect();
    // The byte limit itself, met and passed by one byte.
    let sized = |bytes: usize| {
        let texts = |n: usize, last: usize| {
            let mut list = vec!["x".repeat(256); n];
            list.push("x".repeat(last));
            one(json!({"list":list}))
        };
        let short = bytes - texts(60, 1).to_string().len() + 1;
        texts(60 + (short - 1) / 259, (short - 1) % 259 + 1)
    };
    assert_eq!(sized(16_384).to_string().len(), 16_384);
    for (n, (bad, why)) in [
        (json!({"v":0,"blocks":[]}), "bad_input"),
        (json!({"v":1}), "bad_input"),
        (json!({"v":1,"blocks":[],"more":1}), "bad_input"),
        (blocks(33), "bad_input"),
        (of(vec![block("b1", "page", json!({})), block("b1", "plan", json!({}))]), "bad_input"),
        (with("id", json!("")), "bad_input"),
        (with("id", json!("x".repeat(65))), "bad_input"),
        (with("kind", json!("a page")), "bad_input"),
        (with("width", json!(-1)), "bad_input"),
        (with("width", json!(1.5)), "bad_input"),
        (with("height", json!(10_000)), "bad_input"),
        (with("more", json!(1)), "bad_input"),
        (one(json!({"a page":"x"})), "bad_input"),
        (one(json!({"page":""})), "bad_input"),
        (one(json!({"page":"a\nb"})), "bad_input"),
        (one(json!({"page":"x".repeat(257)})), "bad_input"),
        (one(json!({"page":{"deep":"er"}})), "bad_input"),
        (one(json!({"page":7})), "bad_input"),
        (one(json!(names)), "bad_input"),
        (sized(16_385), "too_large"),
    ]
    .into_iter()
    .enumerate()
    {
        assert_eq!(reason(set(bad.clone(), &format!("bad-{n}"))), why, "{bad}");
    }
    for call in ["layouts.set", "layouts.list"] {
        let mut input = json!({"ship":"ship","voyage":"none"});
        if call == "layouts.set" {
            input["base"] = json!(0);
            input["layout"] = blocks(1);
        }
        assert_eq!(reason(run(&f.engine, &f.owner, call, input, "v")), "not_found", "{call}");
    }
    assert_eq!(f.count("voyage_layout"), 0);
    // A Page and a conversation that aren't there, and a kind no Engine has heard of, are kept as they are.
    let new = of(vec![
        block("b1", "page", json!({"page":"pg_gone","paragraphs":["para_1","para_2"]})),
        block("b2", "conversation", json!({"conversation":"th_gone"})),
        block("b3", "weather", json!({"storm":"très fort"})),
    ]);
    for (n, fits) in [new, blocks(32), sized(16_384)].into_iter().enumerate() {
        let input = json!({"ship":"ship","base":n,"layout":fits});
        assert_eq!(ok(run(&f.engine, &f.owner, "layouts.set", input, &format!("fits-{n}")))["saved"]["layout"], fits);
    }
}
