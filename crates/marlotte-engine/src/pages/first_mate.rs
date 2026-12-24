//! What First mate's binding opens: its own Ship's Pages and the owner's reports. And who it does not open them to.
use super::*;

/// Registers `role` in `ship` once, claims it and has the owner bind it.
pub(super) fn bind(f: &Fixture, ship: &str, role: &str, label: &str) -> (Caller, Value) {
    ok(run(
        &f.engine,
        &f.owner,
        "crew.register",
        json!({"scope":{"ship":ship},"role":role,"title":role}),
        &format!("register-{role}-{ship}"),
    ));
    let hash = registry::sha256_hex(label.as_bytes());
    let claim = ok(run(
        &f.engine,
        &Caller::socket(CallerKind::Agent, "outside", Some(501)),
        "crew.claim",
        json!({"scope":{"ship":ship},"role":role,"provider":"Fixture","harness":"Test","label":label,"token_sha256":hash}),
        label,
    ));
    let bound = ok(run(
        &f.engine,
        &f.owner,
        "crew.bind",
        json!({"claim":claim["claim"],"code":claim["code"]}),
        &format!("bind-{label}"),
    ));
    (
        Caller::presenting(Credential::Binding { token_sha256: hash }, Some(501)),
        json!({"binding":bound["binding"],"epoch":bound["epoch"]}),
    )
}

fn save(f: &Fixture, who: &Caller, ship: &str, key: &str, change: Value) -> Reply {
    run(&f.engine, who, "pages.save", json!({"ship":ship,"change":change}), key)
}

fn edit(page: &Value, base: u64, text: &str) -> Value {
    json!({"kind":"edit","page":page,"base":base,"title":"Notes","paragraphs":[{"text":text}]})
}

pub(super) fn reason(reply: Reply) -> String {
    assert!(reply.result.is_none());
    let error = reply.error.unwrap();
    error.details.get("reason").and_then(Value::as_str).unwrap_or(error.code.as_str()).to_owned()
}

/// Every call First mate's binding opens, as `who` makes them against `page` in `ship`.
fn attempts(f: &Fixture, who: &Caller, ship: &str, page: &Value, label: &str) -> Vec<(String, Reply)> {
    let mut out = Vec::new();
    for v in [1, 2, 3] {
        out.push((format!("list v{v}"), run_v(&f.engine, who, "pages.list", v, json!({"ship":ship}))));
        for revision in [json!(null), json!(1)] {
            let input = json!({"ship":ship,"page":page,"revision":revision});
            out.push((format!("read v{v} at {revision}"), run_v(&f.engine, who, "pages.read", v, input)));
        }
    }
    out.push(("create".into(), save(f, who, ship, &format!("{label}-create"), create())));
    out.push(("edit".into(), save(f, who, ship, &format!("{label}-edit"), edit(page, 1, "theirs"))));
    let arrange = json!({"ship":ship,"page":page,"base":0,"change":{"kind":"archive"}});
    out.push(("arrange".into(), run(&f.engine, who, "pages.arrange", arrange, &format!("{label}-arrange"))));
    let look = json!({"ship":ship,"base":0,"look":{"v":1,"parts":{"world":{"choice":"space","locked":false}}}});
    out.push(("look".into(), run(&f.engine, who, "looks.set", look, &format!("{label}-look"))));
    out.push(("looks".into(), run(&f.engine, who, "looks.list", json!({"ship":ship}), "")));
    let layout = json!({"ship":ship,"base":0,"layout":{"v":1,"blocks":[]}});
    out.push(("layout".into(), run(&f.engine, who, "layouts.set", layout, &format!("{label}-layout"))));
    out.push(("layouts".into(), run(&f.engine, who, "layouts.list", json!({"ship":ship}), "")));
    out
}

#[test]
fn first_mate_lists_reads_makes_and_saves_every_page_of_its_ship_under_its_own_name() {
    let f = Fixture::new();
    let (mate, _) = bind(&f, "ship", "first-mate", "mate");
    let private = ok(f.save("p", create()))["page"].clone();
    // Never shared: read at its head, then saved over.
    let read = ok(run(&f.engine, &mate, "pages.read", json!({"ship":"ship","page":private}), ""));
    assert_eq!((read["saved_by"].as_str(), read["revision"].as_u64()), (Some("person:owner"), Some(1)));
    assert!(read["saved_at"].is_string());
    let saved = save(&f, &mate, "ship", "mate-edit", edit(&private, 1, "from First mate"));
    assert_eq!(saved.receipt.caller.id, "first-mate@ship");
    assert!(saved.receipt.authorization.is_some(), "its receipt names the authorization it ran under");
    assert_eq!(ok(saved)["revision"], 2);
    let made = ok(save(&f, &mate, "ship", "mate-create", create()))["page"].clone();

    // The owner sees who wrote each revision, the earlier one included.
    for (page, revision, by) in [
        (&private, 1, "person:owner"),
        (&private, 2, "agent:first-mate@ship"),
        (&made, 1, "agent:first-mate@ship"),
    ] {
        let input = json!({"ship":"ship","page":page,"revision":revision});
        assert_eq!(ok(run(&f.engine, &f.owner, "pages.read", input, ""))["saved_by"], by);
    }
    let listed = ok(run(&f.engine, &mate, "pages.list", json!({"ship":"ship"}), ""));
    assert_eq!(listed, ok(run(&f.engine, &f.owner, "pages.list", json!({"ship":"ship"}), "")));
    assert_eq!(listed["pages"].as_array().unwrap().len(), 2);
    for row in listed["pages"].as_array().unwrap() {
        assert_eq!(row["saved_by"], "agent:first-mate@ship");
    }
    let writers: Vec<String> = f
        .engine
        .lock_db()
        .prepare("SELECT DISTINCT writer FROM page_receipt ORDER BY writer")
        .unwrap()
        .query_map([], |r| r.get(0))
        .unwrap()
        .collect::<rusqlite::Result<_>>()
        .unwrap();
    assert_eq!(writers, ["agent:first-mate@ship", "person:owner"]);

    // Version 1 is as it was: an older client is not handed the new fields.
    let old = ok(f.read(&f.owner, &private, None));
    let mut fields: Vec<_> = old.as_object().unwrap().keys().collect();
    fields.sort();
    assert_eq!(fields, ["page", "paragraphs", "revision", "ship", "title"]);
    serde_json::from_value::<PageVersion>(old).unwrap();
}

#[test]
fn a_stale_save_conflicts_for_either_writer_and_overwrites_nothing() {
    let f = Fixture::new();
    let (mate, _) = bind(&f, "ship", "first-mate", "mate");
    let page = ok(f.save("p", create()))["page"].clone();
    ok(f.save("owner-edit", edit(&page, 1, "the owner's")));
    let stale = ok(save(&f, &mate, "ship", "stale", edit(&page, 1, "First mate's")));
    assert_eq!(stale["conflict"]["current"]["paragraphs"][0]["text"], "the owner's");
    assert_eq!(stale["conflict"]["proposed"]["paragraphs"][0]["text"], "First mate's");
    assert_eq!(ok(f.read(&f.owner, &page, None))["paragraphs"][0]["text"], "the owner's");
    assert_eq!(f.count("page_version"), 2);

    ok(save(&f, &mate, "ship", "fresh", edit(&page, 2, "First mate's")));
    let owner = ok(f.save("owner-stale", edit(&page, 2, "the owner's again")));
    assert_eq!(owner["conflict"]["current"]["paragraphs"][0]["text"], "First mate's");
    assert_eq!(f.count("page_version"), 3);
}

#[test]
fn one_writers_key_never_answers_another() {
    let f = Fixture::new();
    let (mate, _) = bind(&f, "ship", "first-mate", "mate");
    let first = ok(f.save("k", create()));
    assert_eq!(reason(save(&f, &mate, "ship", "k", create())), "idempotency_key_reused");
    let own = ok(save(&f, &mate, "ship", "m", create()));
    assert_eq!(reason(f.save("m", create())), "idempotency_key_reused");
    // A lost reply sent again saves once.
    assert_eq!(ok(save(&f, &mate, "ship", "m", create())), own);
    assert_eq!(ok(f.save("k", create())), first);
    assert_eq!(f.count("page_version"), 2);
}

#[test]
fn only_the_owner_shares() {
    let f = Fixture::new();
    let (mate, _) = bind(&f, "ship", "first-mate", "mate");
    let (_, reader) = bind(&f, "ship", "reader", "reader");
    let page = ok(f.save("p", create()))["page"].clone();
    for allow in [true, false] {
        let share = json!({"kind":"share","page":page,"base":1,"reader":reader,"allow":allow});
        assert_eq!(reason(save(&f, &mate, "ship", &format!("share-{allow}"), share)), "owner_only");
    }
    assert_eq!(f.count("page_access"), 0);
}

#[test]
fn no_one_else_gets_what_first_mate_has() {
    let f = Fixture::new();
    let (mate, _) = bind(&f, "ship", "first-mate", "mate");
    let (elsewhere, _) = bind(&f, "other", "first-mate", "elsewhere");
    let (reader, target) = bind(&f, "ship", "reader", "reader");
    let page = ok(f.save("p", create()))["page"].clone();
    ok(run(&f.engine, &f.owner, "reports.create", json!({"note":"The menu is empty."}), "report"));
    let asserted = |id: &str| Caller::socket(CallerKind::Agent, id, Some(501));
    let mut dressed = asserted("first-mate@ship");
    dressed.authenticated = true;
    dressed.binding = Some("bd_made_up".into());
    dressed.epoch = Some(1);
    // Another role that also gives First mate's name is still what its token proves.
    let named = Caller { id: "first-mate@ship".into(), ..reader.clone() };
    let unknown = Caller::presenting(
        Credential::Binding { token_sha256: registry::sha256_hex(b"nobody") },
        Some(501),
    );
    let counts = || ["page_version", "page_receipt", "page_arrangement", "ship_look", "voyage_layout", "report_state"].map(|table| f.count(table));
    let before = counts();
    for who in [&reader, &named, &asserted("first-mate@ship"), &asserted("owner"), &Caller::socket(CallerKind::Person, "owner", Some(501))] {
        let reply = run(&f.engine, who, "reports.resolve", json!({"report":1,"resolved":true}), "resolve");
        assert_eq!(reply.error.unwrap().code, ErrorCode::Forbidden);
    }
    for (name, who) in [
        ("another-role", &reader),
        ("another-role-naming-first-mate", &named),
        ("another-ships-first-mate", &elsewhere),
        ("a-caller-claiming-the-name", &asserted("first-mate@ship")),
        ("a-claimed-name-in-other-case", &asserted("First-Mate@Ship")),
        ("a-claimed-binding", &dressed),
        ("an-unknown-token", &unknown),
    ] {
        for (what, reply) in attempts(&f, who, "ship", &page, name) {
            assert!(!reply.ok && reply.result.is_none(), "{name}: {what}");
        }
    }
    // Nor does First mate reach another Ship, whoever holds its Page.
    for (what, reply) in attempts(&f, &mate, "other", &page, "across") {
        assert!(!reply.ok, "{what}");
    }
    assert_eq!(counts(), before);

    // Other crew keep today's rule: the exact revision shared, and nothing after it.
    ok(f.save("share", json!({"kind":"share","page":page,"base":1,"reader":target,"allow":true})));
    ok(save(&f, &mate, "ship", "next", edit(&page, 1, "later")));
    assert!(f.read(&reader, &page, Some(1)).ok);
    for revision in [None, Some(2)] {
        assert_eq!(f.read(&reader, &page, revision).error.unwrap().code, ErrorCode::NotFound);
    }

    for (op, input) in [("reports.list", json!({})), ("reports.show", json!({"report":1}))] {
        assert!(run(&f.engine, &mate, op, input.clone(), "").ok, "{op}");
        for who in [&reader, &named, &asserted("first-mate@ship"), &unknown] {
            assert_eq!(run(&f.engine, who, op, input.clone(), "").error.unwrap().code, ErrorCode::Forbidden, "{op}");
        }
    }
    assert!(!run(&f.engine, &mate, "reports.create", json!({"note":"x"}), "made").ok, "reading only");
}

#[test]
fn a_released_or_replaced_first_mate_loses_all_of_it_at_once() {
    let f = Fixture::new();
    let page = ok(f.save("p", create()))["page"].clone();
    let refused = |who: &Caller, label: &str| {
        for (what, reply) in attempts(&f, who, "ship", &page, label) {
            assert_eq!(reason(reply), "binding_ended", "{label}: {what}");
        }
        assert_eq!(reason(run(&f.engine, who, "reports.list", json!({}), "")), "binding_ended");
        let resolve = json!({"report":1,"resolved":true});
        assert_eq!(reason(run(&f.engine, who, "reports.resolve", resolve, label)), "binding_ended");
    };
    let (first, _) = bind(&f, "ship", "first-mate", "first");
    ok(save(&f, &first, "ship", "kept", create()));
    let (second, held) = bind(&f, "ship", "first-mate", "second");
    refused(&first, "replaced");
    assert_eq!(reason(save(&f, &first, "ship", "kept", create())), "binding_ended", "not even its own replay");
    assert!(run(&f.engine, &second, "pages.list", json!({"ship":"ship"}), "").ok);
    ok(run(&f.engine, &f.owner, "crew.release", json!({"binding":held["binding"],"reason":"Done"}), "release"));
    refused(&second, "released");
}

#[test]
fn a_release_that_lands_first_stops_a_save_in_flight() {
    let f = Fixture::new();
    let (mate, held) = bind(&f, "ship", "first-mate", "mate");
    std::fs::remove_file(f.dir.path().join("private/owner.token")).unwrap();
    let peer = Engine::open(f.dir.path()).unwrap();
    peer.lock_db()
        .execute(
            "UPDATE crew_owner SET token_sha256=?1 WHERE singleton=1",
            [registry::sha256_hex(b"synthetic")],
        )
        .unwrap();
    let owner = f.owner.clone();
    f.engine.before_next_write(move || {
        ok(run(&peer, &owner, "crew.release", json!({"binding":held["binding"],"reason":"Done"}), "release"));
    });
    assert_eq!(reason(save(&f, &mate, "ship", "late", create())), "binding_ended");
    assert_eq!(f.count("page_version"), 0);
}

/// A-013: a First mate limited to messaging keeps that limit. It still reads a revision the owner shares with it.
#[test]
fn a_first_mate_limited_to_messaging_gets_none_of_it() {
    let f = Fixture::new();
    let role = ok(run(
        &f.engine,
        &f.owner,
        "crew.register",
        json!({"scope":{"ship":"ship"},"role":"first-mate","title":"first-mate"}),
        "register-first-mate-ship",
    ))["role"]
        .clone();
    let shown = ok(run(&f.engine, &f.owner, "authority.preview_messaging_limit", json!({"role":role}), ""));
    ok(run(&f.engine, &f.owner, "authority.limit_to_messaging", json!({"role":role,"pin":shown["pin"]}), "limit"));
    let (mate, target) = bind(&f, "ship", "first-mate", "mate");
    let page = ok(f.save("p", create()))["page"].clone();
    for (what, reply) in attempts(&f, &mate, "ship", &page, "limited") {
        assert_eq!(reason(reply), "prohibited", "{what}");
    }
    for (op, input) in [
        ("reports.list", json!({})),
        ("reports.show", json!({"report":1})),
        ("reports.resolve", json!({"report":1,"resolved":true})),
    ] {
        assert_eq!(reason(run(&f.engine, &mate, op, input, "limited")), "prohibited");
    }
    ok(f.save("share", json!({"kind":"share","page":page,"base":1,"reader":target,"allow":true})));
    assert!(f.read(&mate, &page, Some(1)).ok);
    assert!(!f.read(&mate, &page, None).ok);
}

#[test]
fn first_mate_sees_reports_that_name_its_ship_or_none() {
    let f = Fixture::new();
    let (mate, _) = bind(&f, "ship", "first-mate", "mate");
    let (elsewhere, _) = bind(&f, "other", "first-mate", "elsewhere");
    let named = |ids: &[&str]| {
        let mut attached = vec![json!({"kind":"note","id":"other"})];
        attached.extend(ids.iter().map(|id| json!({"kind":"ship","id":id})));
        json!({"note":"Look","attached":attached})
    };
    for (n, input) in [named(&["ship"]), named(&["other"]), named(&[]), named(&["other", "ship"]), json!({"note":"Bare"})]
        .into_iter()
        .enumerate()
    {
        ok(run(&f.engine, &f.owner, "reports.create", input, &format!("report-{n}")));
    }
    for (who, sees) in [(&mate, vec![5, 4, 3, 1]), (&elsewhere, vec![5, 4, 3, 2]), (&f.owner, vec![5, 4, 3, 2, 1])] {
        // Two at a time: a hidden report neither shortens a page nor ends the list.
        let (mut got, mut before) = (Vec::new(), Value::Null);
        loop {
            let page = ok(run(&f.engine, who, "reports.list", json!({"limit":2,"before":before}), ""));
            got.extend(page["reports"].as_array().unwrap().iter().map(|r| r["report"].as_u64().unwrap()));
            before = page["next_before"].clone();
            if before.is_null() {
                break;
            }
        }
        assert_eq!(got, sees);
        for number in 1..=5 {
            let shown = run(&f.engine, who, "reports.show", json!({"report":number}), "");
            assert_eq!(shown.ok, sees.contains(&number), "{number}");
            let resolve = json!({"report":number,"resolved":false});
            assert_eq!(run(&f.engine, who, "reports.resolve", resolve, &format!("resolve-{number}")).ok, shown.ok, "{number}");
            if !shown.ok {
                assert_eq!(shown.error.unwrap().code, ErrorCode::NotFound);
            }
        }
    }
}
