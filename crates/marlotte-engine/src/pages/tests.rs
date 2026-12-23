use super::*;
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
            ErrorCode::UnknownOp
        );
        {
            let mut db = engine.lock_db();
            install(&mut db).unwrap();
            assert_eq!(
                db.execute(
                    "UPDATE crew_owner SET token_sha256=?1 WHERE singleton=1",
                    [registry::sha256_hex(b"synthetic")]
                )
                .unwrap(),
                1
            );
        }
        Self {
            dir,
            engine: engine.with_local_pages().unwrap(),
            owner,
        }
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
        run(
            &self.engine,
            caller,
            "pages.read",
            json!({"ship":"ship","page":page,"revision":rev}),
            "",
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
        2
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
        engine: reopened.with_local_pages().unwrap(),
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
    let peer = Engine::open(f.dir.path())
        .unwrap()
        .with_local_pages()
        .unwrap();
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
    let peer = Engine::open(f.dir.path())
        .unwrap()
        .with_local_pages()
        .unwrap();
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

#[path = "editor.rs"]
mod editor;
