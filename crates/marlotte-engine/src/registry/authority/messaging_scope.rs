//! Exercise the actual preview and first-bind default writer in an empty store.
//! No credentials, live roles, or changes to how the Engine grants authority.
use super::*;

#[test]
fn messaging_scope_must_cover_every_other_default_before_first_binding() {
    for name in [FIRST_MATE, "engineer"] {
        let dir = tempfile::tempdir().unwrap();
        let db = store::open(&dir.path().join("fixture.sqlite")).unwrap();
        let now = OffsetDateTime::now_utc();
        db.execute(
            "INSERT INTO crew_role VALUES ('cr_test','fixture',?1,?1,'person:owner',1)",
            [name],
        )
        .unwrap();
        let target = role(&db, "cr_test").unwrap().unwrap();
        let initial = pending_defaults(&db, &target).unwrap();
        assert!(initial
            .iter()
            .any(|(c, _, m)| *c == "voyage.write" && *m == Mode::Automatic));
        // Model an explicit owner prohibition for every other default. Leave
        // threads to the default writer so a later rebind does not refill rows.
        for (cap, scope, _) in &initial {
            if *cap != "threads" {
                let row = fresh(
                    &target.id,
                    cap,
                    scope,
                    Mode::Prohibited,
                    "standing",
                    Source::Owner,
                    "owner",
                    "Messaging rehearsal",
                    now,
                );
                insert(&db, &row).unwrap();
            }
        }
        let pending = pending_defaults(&db, &target).unwrap();
        assert_eq!(
            pending,
            vec![("threads", "ship:fixture".to_string(), Mode::Automatic)]
        );
        for bound in [false, true] {
            let preview = preview::rules(&db, &target, now.unix_timestamp()).unwrap();
            let rules = preview["rules"].as_array().unwrap();
            assert_eq!(rules.len(), initial.len());
            let allowed: Vec<_> = rules.iter().filter(|r| r["mode"] != "prohibited").collect();
            assert_eq!(allowed.len(), 1);
            assert_eq!(allowed[0]["capability"], "threads");
            assert_eq!(allowed[0]["scope"], "ship:fixture");
            assert_eq!(allowed[0]["mode"], "automatic");
            assert_eq!(allowed[0]["new"] == true, !bound);
            assert!(rules
                .iter()
                .all(|r| r["known"] == true && r["delegable"] == false && r["held"] == false));
            if !bound {
                write_defaults(&db, &target.id, &pending, false, now).unwrap();
                assert!(pending_defaults(&db, &target).unwrap().is_empty());
            }
        }
    }
}
