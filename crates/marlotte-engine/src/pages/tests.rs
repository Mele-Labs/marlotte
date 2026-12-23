use super::*;
use crate::engine::Engine;
use marlotte_engine_api::{Call, Credential, ErrorCode, Reply};
use serde_json::{json, Value};
use tempfile::TempDir;

struct Fixture {
    dir: TempDir,
    engine: Engine,
    owner: Caller,
}
fn run(engine: &Engine, caller: &Caller, op: &str, input: Value, key: &str) -> Reply {
    let mut call = Call::new(op, input);
    if !key.is_empty() {
        call = call.with_idempotency_key(key)
    }
    engine.dispatch(call, caller)
}
fn run_v(engine: &Engine, caller: &Caller, op: &str, v: u32, input: Value) -> Reply {
    let mut call = Call::new(op, input);
    call.v = Some(v);
    engine.dispatch(call, caller)
}
fn ok(reply: Reply) -> Value {
    assert!(reply.ok, "{:?}", reply.error);
    reply.result.unwrap()
}
fn create() -> Value {
    json!({"kind":"create","title":"Notes","paragraphs":["one","two"]})
}
impl Fixture {
    fn new() -> Self {
        let dir = tempfile::tempdir().unwrap();
        let engine = Engine::open(dir.path()).unwrap();
        let owner = Caller::presenting(
            Credential::Owner {
                token_sha256: registry::sha256_hex(b"synthetic"),
            },
            Some(501),
        );
        let asserted = Caller::socket(CallerKind::Person, "owner", Some(501));
        assert_eq!(
            run(&engine, &asserted, "pages.read", json!({}), "")
                .error
                .unwrap()
                .code,
            ErrorCode::Forbidden
        );
        assert_eq!(
            engine
                .lock_db()
                .execute(
                    "UPDATE crew_owner SET token_sha256=?1 WHERE singleton=1",
                    [registry::sha256_hex(b"synthetic")]
                )
                .unwrap(),
            1
        );
        Self { dir, engine, owner }
    }
    /// The Engine stops and another opens the same disposable store. Its
    /// synthetic owner file is retired unread, and the known fixture identity
    /// is bound to the replacement.
    fn restart(self) -> Self {
        let Self { dir, engine, owner } = self;
        drop(engine);
        std::fs::remove_file(dir.path().join("private/owner.token")).unwrap();
        let engine = Engine::open(dir.path()).unwrap();
        engine
            .lock_db()
            .execute(
                "UPDATE crew_owner SET token_sha256=?1 WHERE singleton=1",
                [registry::sha256_hex(b"synthetic")],
            )
            .unwrap();
        Self { dir, engine, owner }
    }
    fn list(&self, input: Value) -> Reply {
        run_v(&self.engine, &self.owner, "pages.list", 1, input)
    }
    fn count(&self, table: &str) -> u32 {
        self.engine
            .lock_db()
            .query_row(&format!("SELECT count(*) FROM {table}"), [], |r| r.get(0))
            .unwrap()
    }
    fn save(&self, key: &str, change: Value) -> Reply {
        run(
            &self.engine,
            &self.owner,
            "pages.save",
            json!({"ship":"ship","change":change}),
            key,
        )
    }
    fn read(&self, caller: &Caller, page: &Value, rev: Option<u64>) -> Reply {
        run_v(
            &self.engine,
            caller,
            "pages.read",
            1,
            json!({"ship":"ship","page":page,"revision":rev}),
        )
    }
    fn bind(&self, label: &str) -> (Caller, Value) {
        let hash = registry::sha256_hex(label.as_bytes());
        let request = json!({"scope":{"ship":"ship"},"role":"reader","provider":"Fixture","harness":"Test","label":label,"token_sha256":hash});
        let claim = ok(run(
            &self.engine,
            &Caller::socket(CallerKind::Agent, "outside", Some(501)),
            "crew.claim",
            request,
            label,
        ));
        let bound = ok(run(
            &self.engine,
            &self.owner,
            "crew.bind",
            json!({"claim":claim["claim"],"code":claim["code"]}),
            &format!("bind-{label}"),
        ));
        (
            Caller::presenting(Credential::Binding { token_sha256: hash }, Some(501)),
            json!({"binding":bound["binding"],"epoch":bound["epoch"]}),
        )
    }
}

#[test]
fn explicit_extension_and_private_replay() {
    let f = Fixture::new();
    let catalogue = ok(run(&f.engine, &f.owner, "catalogue.list", json!({}), ""));
    assert_eq!(
        catalogue["operations"]
            .as_array()
            .unwrap()
            .iter()
            .filter(|i| i["name"].as_str().unwrap().starts_with("pages."))
            .count(),
        8
    );
    assert!(!f.save("", create()).ok);
    let first = ok(f.save("a", create()));
    let page = &first["page"];
    assert_eq!(ok(f.save("a", create())), first);
    let mut fake = Caller::socket(CallerKind::Person, "owner", Some(501));
    for authenticated in [false, true] {
        fake.authenticated = authenticated;
        assert!(!f.read(&fake, page, Some(1)).ok);
        assert!(
            !run(
                &f.engine,
                &fake,
                "pages.save",
                json!({"ship":"ship","change":create()}),
                "a"
            )
            .ok
        );
    }
    assert!(
        !run(
            &f.engine,
            &f.owner,
            "pages.read",
            json!({"ship":"different","page":page}),
            ""
        )
        .ok
    );
    let db = f.engine.lock_db();
    db.execute("DELETE FROM idempotency", []).unwrap();
    drop(db);
    drop(f.engine);
    // Reopen only the disposable store. Retire its synthetic owner file
    // unread, then bind the known fixture identity to the replacement.
    std::fs::remove_file(f.dir.path().join("private/owner.token")).unwrap();
    let reopened = Engine::open(f.dir.path()).unwrap();
    assert!(!run(&reopened, &fake, "pages.read", json!({}), "").ok);
    reopened
        .lock_db()
        .execute(
            "UPDATE crew_owner SET token_sha256=?1 WHERE singleton=1",
            [registry::sha256_hex(b"synthetic")],
        )
        .unwrap();
    let f = Fixture {
        engine: reopened,
        ..f
    };
    assert_eq!(ok(f.save("a", create())), first);
    assert_eq!(
        f.save(
            "a",
            json!({"kind":"create","title":"different","paragraphs":[]})
        )
        .error
        .unwrap()
        .details["reason"],
        "idempotency_key_reused"
    );
    assert_eq!(ok(f.read(&f.owner, page, None))["revision"], 1);
}

#[test]
fn stable_fragments_conflicting_edits_and_append_only_rollback() {
    let f = Fixture::new();
    let page = ok(f.save("p", create()))["page"].clone();
    let base = ok(f.read(&f.owner, &page, None));
    let id = &base["paragraphs"][1]["id"];
    let edit = |id: &Value, text: &str| json!({"kind":"edit","page":page,"base":1,"title":"Moved","paragraphs":[{"id":id,"text":text},{"text":"third"}]});
    assert!(!f.save("bad", edit(&json!("foreign"), "unsaved")).ok);
    let mut duplicate = edit(id, "unsaved");
    duplicate["paragraphs"][1]["id"] = id.clone();
    assert!(!f.save("dup", duplicate).ok);
    let result = ok(f.save("one", edit(id, "accepted")));
    assert_eq!(result["revision"], 2);
    let now = ok(f.read(&f.owner, &page, None));
    assert_eq!(now["paragraphs"][0]["id"], *id);
    assert_ne!(now["paragraphs"][1]["id"], base["paragraphs"][0]["id"]);
    let proposed = edit(id, "losing draft");
    let conflict = ok(f.save("two", proposed.clone()));
    assert_eq!(conflict["conflict"]["base"], base);
    assert_eq!(conflict["conflict"]["current"], now);
    assert_eq!(
        conflict["conflict"]["proposed"]["paragraphs"][0]["text"],
        "losing draft"
    );
    let restore = json!({"kind":"restore","page":page,"base":2,"revision":1});
    assert_eq!(ok(f.save("restore", restore.clone()))["revision"], 3);
    assert!(ok(f.save("stale", restore)).get("conflict").is_some());
    assert_eq!(ok(f.read(&f.owner, &page, Some(2))), now);
    let restored = ok(f.read(&f.owner, &page, None));
    assert_eq!(restored["revision"], 3);
    assert_eq!(restored["paragraphs"], base["paragraphs"]);
    assert_eq!(ok(f.save("two", proposed)), conflict);
}

#[test]
fn sharing_never_follows_edits_replacements_or_rollback() {
    let f = Fixture::new();
    ok(run(
        &f.engine,
        &f.owner,
        "crew.register",
        json!({"scope":{"ship":"ship"},"role":"reader","title":"Reader"}),
        "register",
    ));
    let (who, target) = f.bind("first");
    let page = ok(f.save("p", create()))["page"].clone();
    let share =
        |allow: bool| json!({"kind":"share","page":page,"base":1,"reader":target,"allow":allow});
    assert!(!f.read(&who, &page, Some(1)).ok);
    assert!(
        !run(
            &f.engine,
            &who,
            "pages.save",
            json!({"ship":"ship","change":share(true)}),
            "s"
        )
        .ok
    );
    let mut wrong = share(true);
    wrong["reader"]["epoch"] = json!(9);
    assert!(!f.save("wrong", wrong).ok);
    ok(f.save("s", share(true)));
    assert!(f.read(&who, &page, Some(1)).ok);
    assert!(!f.read(&who, &page, None).ok);
    ok(f.save(
        "edit",
        json!({"kind":"edit","page":page,"base":1,"title":"private","paragraphs":[]}),
    ));
    ok(f.save(
        "restore",
        json!({"kind":"restore","page":page,"base":2,"revision":1}),
    ));
    assert!(!f.read(&who, &page, Some(2)).ok);
    assert!(!f.read(&who, &page, Some(3)).ok);
    ok(f.save("withdraw", share(false)));
    ok(f.save("s", share(true)));
    assert!(!f.read(&who, &page, Some(1)).ok);
    ok(f.save("again", share(true)));
    let (next, _) = f.bind("second");
    assert!(!f.read(&next, &page, Some(1)).ok);
    assert!(!f.read(&who, &page, Some(1)).ok);
    assert!(!f.save("ended", share(true)).ok);
}

#[test]
fn receipt_failure_rolls_back_content() {
    let f = Fixture::new();
    f.engine.lock_db().execute_batch("CREATE TRIGGER refuse BEFORE INSERT ON page_receipt BEGIN SELECT RAISE(ABORT,'test'); END;").unwrap();
    assert!(!f.save("failure", create()).ok);
    assert_eq!(
        f.engine
            .lock_db()
            .query_row("SELECT COUNT(*) FROM page_version", [], |r| r
                .get::<_, u32>(0))
            .unwrap(),
        0
    );
}

#[test]
fn concurrent_retry_returns_the_committed_receipt_and_an_owner_change_stops_the_next_write() {
    let f = Fixture::new();
    std::fs::remove_file(f.dir.path().join("private/owner.token")).unwrap();
    let peer = Engine::open(f.dir.path()).unwrap();
    peer.lock_db()
        .execute(
            "UPDATE crew_owner SET token_sha256=?1 WHERE singleton=1",
            [registry::sha256_hex(b"synthetic")],
        )
        .unwrap();
    let owner = f.owner.clone();
    let (send, recv) = std::sync::mpsc::channel();
    f.engine.before_next_write(move || {
        let result = run(
            &peer,
            &owner,
            "pages.save",
            json!({"ship":"ship","change":create()}),
            "retry",
        );
        assert!(result.ok);
        send.send(result).unwrap();
    });
    let retried = f.save("retry", create());
    // The stored wire receipt intentionally omits in-memory caller grants.
    assert_eq!(json!(retried), json!(recv.recv().unwrap()));
    let db = Connection::open(f.dir.path().join("fleet.sqlite")).unwrap();
    f.engine.before_next_write(move || {
        db.execute(
            "UPDATE crew_owner SET token_sha256=?1 WHERE singleton=1",
            [registry::sha256_hex(b"rotated")],
        )
        .unwrap();
    });
    assert!(!f.save("after-rotation", create()).ok);
    assert_eq!(
        f.engine
            .lock_db()
            .query_row("SELECT count(*) FROM page_version", [], |r| r
                .get::<_, u32>(0))
            .unwrap(),
        1
    );
}

#[test]
fn invalid_edits_do_not_become_durable_conflicts() {
    let f = Fixture::new();
    for (key, paragraphs) in [
        ("many", vec![String::new(); 257]),
        ("expands", vec!["x".repeat(244); 256]),
        ("large", vec!["y".repeat(PAGE_BYTES)]),
    ] {
        assert_eq!(
            f.save(
                key,
                json!({"kind":"create","title":"Title","paragraphs":paragraphs})
            )
            .error
            .unwrap()
            .code,
            ErrorCode::TooLarge
        );
    }
    let page = ok(f.save("create", create()))["page"].clone();
    ok(f.save(
        "edit",
        json!({"kind":"edit","title":"New","page":page,"base":1,"paragraphs":[]}),
    ));
    for (key, title, text) in [("blank", "  ", "ok"), ("nul", "valid", "\0")] {
        assert_eq!(f.save(key,json!({"kind":"edit","title":title,"page":page,"base":1,"paragraphs":[{"text":text}]})).error.unwrap().code,ErrorCode::BadInput);
    }
    assert_eq!(
        f.engine
            .lock_db()
            .query_row("SELECT count(*) FROM page_receipt", [], |r| r
                .get::<_, u32>(0))
            .unwrap(),
        2
    );
}

#[test]
fn ship_boundary_and_withdrawal_before_read_transaction() {
    let f = Fixture::new();
    ok(run(
        &f.engine,
        &f.owner,
        "crew.register",
        json!({"scope":{"ship":"ship"},"role":"reader","title":"Reader"}),
        "register",
    ));
    let (who, target) = f.bind("first");
    let other = ok(run(
        &f.engine,
        &f.owner,
        "pages.save",
        json!({"ship":"different","change":create()}),
        "other",
    ));
    let change = |page: &Value, allow| json!({"kind":"share","page":page,"base":1,"reader":target,"allow":allow});
    assert!(
        !run(
            &f.engine,
            &f.owner,
            "pages.save",
            json!({"ship":"different","change":change(&other["page"],true)}),
            "share-other"
        )
        .ok
    );
    let page = ok(f.save("p", create()))["page"].clone();
    ok(f.save("share", change(&page, true)));
    std::fs::remove_file(f.dir.path().join("private/owner.token")).unwrap();
    let peer = Engine::open(f.dir.path()).unwrap();
    peer.lock_db()
        .execute(
            "UPDATE crew_owner SET token_sha256=?1 WHERE singleton=1",
            [registry::sha256_hex(b"synthetic")],
        )
        .unwrap();
    let owner = f.owner.clone();
    let withdraw = json!({"ship":"ship","change":change(&page,false)});
    f.engine.before_next_write(move || {
        ok(run(&peer, &owner, "pages.save", withdraw, "withdraw"));
    });
    assert_eq!(
        f.read(&who, &page, Some(1)).error.unwrap().code,
        ErrorCode::NotFound
    );
}

#[test]
fn saved_pages_survive_a_restart_and_are_listed_and_read() {
    let f = Fixture::new();
    let page = ok(f.save("p", create()))["page"].clone();
    ok(f.save(
        "edit",
        json!({"kind":"edit","page":page,"base":1,"title":"Renamed","paragraphs":[{"text":"kept"}]}),
    ));
    let (listed, read) = (
        ok(f.list(json!({"ship":"ship"}))),
        ok(f.read(&f.owner, &page, None)),
    );
    let f = f.restart();
    assert_eq!(ok(f.list(json!({"ship":"ship"}))), listed);
    assert_eq!(ok(f.read(&f.owner, &page, None)), read);
    assert_eq!(read["paragraphs"][0]["text"], "kept");
    assert_eq!(listed["pages"][0]["title"], "Renamed");
    assert_eq!(ok(f.read(&f.owner, &page, Some(1)))["title"], "Notes");
}

#[test]
fn a_list_pages_through_one_ship_at_its_newest_revisions_without_text() {
    let f = Fixture::new();
    assert_eq!(
        ok(f.list(json!({"ship":"ship"}))),
        json!({"pages":[],"next_before":null})
    );
    let mut pages: Vec<String> = (0..5)
        .map(|n| {
            let change = json!({"kind":"create","title":format!("Page {n}"),"paragraphs":["body"]});
            ok(f.save(&format!("k{n}"), change))["page"]
                .as_str()
                .unwrap()
                .to_owned()
        })
        .collect();
    let other = ok(run(
        &f.engine,
        &f.owner,
        "pages.save",
        json!({"ship":"different","change":create()}),
        "other",
    ));
    pages.sort();
    pages.reverse();
    let walk = |edit: bool| {
        let (mut seen, mut before) = (Vec::<String>::new(), Value::Null);
        loop {
            let mut input = json!({"ship":"ship","limit":2});
            if !before.is_null() {
                input["before"] = before;
            }
            let reply = ok(f.list(input));
            seen.extend(
                reply["pages"]
                    .as_array()
                    .unwrap()
                    .iter()
                    .map(|p| p["page"].as_str().unwrap().to_owned()),
            );
            // Editing the oldest Page while the list is read moves nothing.
            if edit && seen.len() == 2 {
                ok(f.save(
                    "edit",
                    json!({"kind":"edit","page":pages[4],"base":1,"title":"Edited","paragraphs":[]}),
                ));
            }
            before = reply["next_before"].clone();
            if before.is_null() {
                return seen;
            }
        }
    };
    assert_eq!(walk(true), pages);
    assert_eq!(walk(false), pages);
    let exact = ok(f.list(json!({"ship":"ship","limit":5})));
    assert_eq!(exact["next_before"], Value::Null, "nothing follows a full page");

    let row = &exact["pages"][4];
    assert_eq!(row["title"], "Edited");
    assert_eq!(row["revision"], 2);
    let saved_at: i64 = f
        .engine
        .lock_db()
        .query_row(
            "SELECT saved_at FROM page_version WHERE page=?1 AND revision=2",
            [&pages[4]],
            |r| r.get(0),
        )
        .unwrap();
    assert_eq!(row["saved_at"], rfc3339(saved_at));
    let mut fields: Vec<_> = row.as_object().unwrap().keys().collect();
    fields.sort();
    assert_eq!(fields, ["page", "revision", "saved_at", "title"]);

    let different = ok(f.list(json!({"ship":"different"})));
    assert_eq!(different["pages"].as_array().unwrap().len(), 1);
    assert_eq!(different["pages"][0]["page"], other["page"]);
    for limit in [0, 1001] {
        let error = f.list(json!({"ship":"ship","limit":limit})).error.unwrap();
        assert_eq!(error.code, ErrorCode::BadInput, "{limit}");
    }
    assert!(f.list(json!({"ship":"ship","limit":1000})).ok);
    assert!(!f.list(json!({"ship":"Not a slug"})).ok);
    assert!(!f.list(json!({})).ok, "a list names its Ship");
}

#[test]
fn conflicting_saves_keep_both_texts_across_a_restart() {
    let f = Fixture::new();
    let page = ok(f.save("p", create()))["page"].clone();
    let edit = |text: &str| json!({"kind":"edit","page":page,"base":1,"title":"Notes","paragraphs":[{"text":text}]});
    ok(f.save("mine", edit("saved first")));
    let conflict = ok(f.save("theirs", edit("saved second")));
    let f = f.restart();
    // Forget the general replay record: the Page receipt alone holds both.
    f.engine
        .lock_db()
        .execute("DELETE FROM idempotency", [])
        .unwrap();
    let again = ok(f.save("theirs", edit("saved second")));
    assert_eq!(again, conflict);
    let both = &again["conflict"];
    assert_eq!(both["current"]["paragraphs"][0]["text"], "saved first");
    assert_eq!(both["proposed"]["paragraphs"][0]["text"], "saved second");
    assert_eq!(ok(f.read(&f.owner, &page, None)), both["current"]);
    assert_eq!(f.count("page_version"), 2, "a conflict is not a revision");
}

#[test]
fn a_lost_reply_retried_after_a_restart_saves_once() {
    let f = Fixture::new();
    // The caller never sees this reply. The commit stands.
    let lost = f.save("lost", create());
    let f = f.restart();
    let first = ok(f.save("lost", create()));
    assert_eq!(first, ok(lost));
    let edit = json!({"kind":"edit","page":first["page"],"base":1,"title":"Two","paragraphs":[]});
    let _ = f.save("lost-edit", edit.clone());
    let f = f.restart();
    let retried = ok(f.save("lost-edit", edit));
    assert_eq!(retried["revision"], 2);
    assert!(retried.get("conflict").is_none(), "a retry is not a conflict");
    assert_eq!((f.count("page_version"), f.count("page_receipt")), (2, 2));
}

/// Answering the second change with the first one's reply would tell the owner that text was saved when it was not.
#[test]
fn a_key_sent_again_with_another_change_is_refused_by_the_page_receipt_alone() {
    let f = Fixture::new();
    let first = ok(f.save("k", create()));
    let edit = json!({"kind":"edit","page":first["page"],"base":1,"title":"Other","paragraphs":[]});
    for other in [edit, json!({"kind":"create","title":"Other","paragraphs":[]})] {
        // Retention forgets the general replay record, which would refuse this first. The Page receipt is kept.
        f.engine.lock_db().execute("DELETE FROM idempotency", []).unwrap();
        let reply = f.save("k", other);
        assert!(reply.result.is_none());
        assert_eq!(reply.error.unwrap().details["reason"], "idempotency_key_reused");
        assert_eq!(f.count("idempotency"), 0, "nothing but the receipt could have refused it");
    }
    assert_eq!((f.count("page_version"), f.count("page_receipt")), (1, 1));
    assert_eq!(ok(f.save("k", create())), first, "the first change still gets its own reply");
}

#[test]
fn every_operation_denies_agents_unverified_callers_and_other_ships() {
    let f = Fixture::new();
    for ship in ["ship", "different"] {
        ok(run(
            &f.engine,
            &f.owner,
            "crew.register",
            json!({"scope":{"ship":ship},"role":"reader","title":"Reader"}),
            &format!("register-{ship}"),
        ));
    }
    let (shared, target) = f.bind("shared");
    // A crew member of another Ship.
    let hash = registry::sha256_hex(b"elsewhere");
    let outside = Caller::socket(CallerKind::Agent, "outside", Some(501));
    let claim = ok(run(
        &f.engine,
        &outside,
        "crew.claim",
        json!({"scope":{"ship":"different"},"role":"reader","provider":"Fixture","harness":"Test","label":"elsewhere","token_sha256":hash}),
        "elsewhere",
    ));
    ok(run(
        &f.engine,
        &f.owner,
        "crew.bind",
        json!({"claim":claim["claim"],"code":claim["code"]}),
        "bind-elsewhere",
    ));
    let elsewhere = Caller::presenting(Credential::Binding { token_sha256: hash }, Some(501));

    let page = ok(f.save("p", create()))["page"].clone();
    ok(f.save(
        "share",
        json!({"kind":"share","page":page,"base":1,"reader":target,"allow":true}),
    ));
    assert!(f.read(&shared, &page, Some(1)).ok, "sharing works as before");

    let mut claimed = Caller::socket(CallerKind::Person, "owner", Some(501));
    claimed.authenticated = true;
    let unknown = Caller::presenting(
        Credential::Owner {
            token_sha256: registry::sha256_hex(b"wrong"),
        },
        Some(501),
    );
    let edit = json!({"kind":"edit","page":page,"base":1,"title":"Theirs","paragraphs":[]});
    let before = (f.count("page_version"), f.count("page_receipt"));
    for (name, caller) in [
        ("the reader it is shared with", &shared),
        ("another Ship's crew", &elsewhere),
        ("an unbound agent", &outside),
        ("an asserted owner", &Caller::socket(CallerKind::Person, "owner", Some(501))),
        ("a claimed authentication", &claimed),
        ("an unknown credential", &unknown),
    ] {
        for ship in ["ship", "different"] {
            let list = run(&f.engine, caller, "pages.list", json!({"ship":ship}), "");
            assert!(!list.ok && list.result.is_none(), "{name} listed {ship}");
            for (n, change) in [create(), edit.clone()].into_iter().enumerate() {
                let input = json!({"ship":ship,"change":change});
                let save = run(&f.engine, caller, "pages.save", input, &format!("{name}-{n}").replace(' ', "-"));
                assert!(!save.ok && save.result.is_none(), "{name} saved in {ship}");
            }
        }
        // The owner's key replays nothing to anyone else.
        assert!(!run(&f.engine, caller, "pages.save", json!({"ship":"ship","change":create()}), "p").ok);
        if name != "the reader it is shared with" {
            assert!(!f.read(caller, &page, Some(1)).ok, "{name} read it");
        }
        assert!(!f.read(caller, &page, None).ok, "{name} read the head");
        assert!(
            !run(&f.engine, caller, "pages.read", json!({"ship":"different","page":page,"revision":1}), "").ok,
            "{name} read it through another Ship"
        );
    }
    assert_eq!((f.count("page_version"), f.count("page_receipt")), before);
    // The owner's own calls stay inside the Ship they name.
    for op in [
        json!({"kind":"edit","page":page,"base":1,"title":"Moved","paragraphs":[]}),
        json!({"kind":"restore","page":page,"base":1,"revision":1}),
    ] {
        let input = json!({"ship":"different","change":op});
        let error = run(&f.engine, &f.owner, "pages.save", input, "cross").error.unwrap();
        assert_eq!(error.code, ErrorCode::NotFound);
    }
}

#[test]
fn each_revision_records_who_saved_it_and_when() {
    let f = Fixture::new();
    let page = ok(f.save("p", create()))["page"].clone();
    ok(f.save(
        "restore",
        json!({"kind":"restore","page":page,"base":1,"revision":1}),
    ));
    let db = f.engine.lock_db();
    let mut rows = db
        .prepare("SELECT revision, saved_by, saved_at FROM page_version ORDER BY revision")
        .unwrap();
    let rows: Vec<(u32, String, i64)> = rows
        .query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))
        .unwrap()
        .map(|r| r.unwrap())
        .collect();
    assert_eq!(rows.len(), 2);
    for (_, by, at) in rows {
        assert_eq!(by, "person:owner");
        assert!(at > 0);
    }
}

#[path = "first_mate.rs"]
mod first_mate;

#[path = "arrange.rs"]
mod arrange;

#[path = "editor.rs"]
mod editor;
