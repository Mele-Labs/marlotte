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

#[test]
fn first_pair_can_exchange_a_review_after_restriction_through_dispatch() {
    use crate::api::{Call, CallerKind, Credential};
    use crate::registry::sha256_hex;
    use crate::Engine;
    let dir = tempfile::tempdir().unwrap();
    let engine = Engine::open(dir.path()).unwrap();
    // Only the synthetic owner identity is injected. No credential file is
    // read by the test and all role, authority and thread changes use dispatch.
    let hash = sha256_hex(b"temporary fixture owner");
    let db = Connection::open(dir.path().join("fleet.sqlite")).unwrap();
    assert_eq!(
        db.execute(
            "UPDATE crew_owner SET token_sha256=?1 WHERE singleton=1",
            [&hash]
        )
        .unwrap(),
        1
    );
    drop(db);
    let owner = Caller::presenting(Credential::Owner { token_sha256: hash }, Some(501));
    let call = |who: &Caller, op: &str, input: Value, key: &str| {
        let mut call = Call::new(op, input);
        if !key.is_empty() {
            call = call.with_idempotency_key(key);
        }
        let reply = engine.dispatch(call, who);
        assert!(reply.ok, "{op}: {:?}", reply.error);
        reply.result.unwrap()
    };
    call(
        &owner,
        "voyage.record",
        json!({"voyage":"review","kind":"voyage","level":"recorded",
        "body":{"title":"Review","goal":"Check a change","status":"open"}}),
        "voyage",
    );
    if std::env::var("MARLOTTE_PREVIEW_FIXTURE").as_deref() == Ok("1") {
        let mut catalogue = marlotte_engine_api::catalogue();
        catalogue.operations.retain(|op| {
            matches!(
                op.name.as_str(),
                "crew.roles" | "crew.bind" | "authority.requests" | "authority.decide"
            )
        });
        println!("CATALOGUE {}", json!(catalogue));
    }
    let export = |row: &Value| {
        // Optional cross-process contract check. Emit only synthetic rows
        // with a dummy comparison code, never an actionable credential.
        if std::env::var("MARLOTTE_PREVIEW_FIXTURE").as_deref() == Ok("1") {
            let mut sample = row.clone();
            assert!(sample["code"].is_string());
            sample["code"] = json!("ABCD-1234");
            let mut roster = call(
                &owner,
                "crew.roles",
                json!({"scope":{"ship":"fixture"}}),
                "",
            );
            for role in roster["roles"].as_array_mut().unwrap() {
                for pending in role["claims"].as_array_mut().unwrap() {
                    assert_eq!(pending["claim"], row["claim"]);
                    assert_eq!(pending["code"], row["code"]);
                    pending["code"] = sample["code"].clone();
                }
            }
            println!("PREVIEW {}", json!({"card":sample,"roster":roster}));
        }
    };
    for (name, title) in [(FIRST_MATE, "First mate"), ("engineer", "Engineer")] {
        let reg = call(
            &owner,
            "crew.register",
            json!({"scope":{"ship":"fixture"},"role":name,"title":title}),
            &format!("reg-{name}"),
        );
        // Inspect an ordinary broad first claim before restricting the role.
        let session = Caller::socket(CallerKind::Agent, name, Some(501));
        let broad = call(
            &session,
            "crew.claim",
            json!({"scope":{"ship":"fixture"},"role":name,
            "provider":"Fixture","harness":"Test","label":"broad","token_sha256":sha256_hex(format!("broad-{name}").as_bytes())}),
            &format!("broad-{name}"),
        );
        let rows = call(&owner, "authority.requests", json!({"state":"pending"}), "");
        let row = &rows["requests"][0];
        assert_eq!(row["claim"], broad["claim"]);
        export(row);
        // A decline checks the original policy snapshot. Resolve the broad
        // request first, before changing the synthetic role's standing rules.
        let decline = || {
            call(
                &owner,
                "authority.decide",
                json!({"request":row["request"],"answer":"declined"}),
                &format!("decline-{name}"),
            )
        };
        let declined = decline();
        assert_eq!(declined["state"], "declined");
        assert_eq!(decline(), declined);
        let roster = call(
            &owner,
            "crew.roles",
            json!({"scope":{"ship":"fixture"}}),
            "",
        );
        let vacant = roster["roles"]
            .as_array()
            .unwrap()
            .iter()
            .find(|role| role["name"] == name)
            .unwrap();
        assert!(vacant["holder"].is_null());
        assert_eq!(vacant["claims"], json!([]));
        if std::env::var("MARLOTTE_MENU_PIPE").as_deref() == Ok("1") {
            use std::io::Write;
            println!("\nLIMIT {name}");
            let mut remaining: std::collections::HashMap<_, _> = defaults(name, "fixture")
                .into_iter()
                .filter(|(cap, _, _)| *cap != "threads")
                .map(|(cap, scope, _)| (cap, scope))
                .collect();
            let mut complete = false;
            for _ in 0..80 {
                std::io::stdout().flush().unwrap();
                let mut line = String::new();
                assert!(std::io::stdin().read_line(&mut line).unwrap() > 0);
                if line.trim() == "advance" {
                    assert!(remaining.is_empty());
                    complete = true;
                    break;
                }
                let input: Call = serde_json::from_str(&line).unwrap();
                assert_eq!(input.v, Some(1));
                match input.op.as_str() {
                    "authority.grant" => {
                        assert_eq!(input.input["role"], reg["role"]);
                        assert_eq!(input.input["mode"], "prohibited");
                        let cap = input.input["capability"].as_str().unwrap();
                        assert_eq!(remaining.remove(cap).unwrap(), input.input["scope"]);
                        assert_eq!(
                            input.idempotency_key.as_ref().unwrap(),
                            &format!("messaging-limit-v1-{}-{cap}", reg["role"].as_str().unwrap())
                        );
                    }
                    "crew.roster" | "catalogue.list" => {}
                    _ => panic!("unexpected restriction operation"),
                }
                let reply = engine.dispatch(input, &owner);
                assert!(reply.ok, "{:?}", reply.error);
                println!("RESULT {}", json!(reply));
            }
            assert!(complete);
            continue;
        }
        for (cap, scope, _) in defaults(name, "fixture") {
            if cap != "threads" {
                let restrict = || {
                    call(
                        &owner,
                        "authority.grant",
                        json!({"role":reg["role"],"capability":cap,"scope":scope,
                    "mode":"prohibited","reason":"Limit to messaging"}),
                        &format!("limit-{name}-{cap}"),
                    )
                };
                let granted = restrict();
                assert_eq!(granted["authorization"]["mode"], "prohibited");
                assert_eq!(
                    restrict(),
                    granted,
                    "retry must recover the same standing rule"
                );
            }
        }
    }
    let bind = |name: &str, label: &str| {
        let token_sha256 = sha256_hex(label.as_bytes());
        let session = Caller::socket(CallerKind::Agent, name, Some(501));
        let request = call(
            &session,
            "crew.claim",
            json!({"scope":{"ship":"fixture"},"role":name,
            "provider":"Fixture","harness":"Test","label":label,"token_sha256":token_sha256}),
            &format!("claim-{label}"),
        );
        let cards = call(&owner, "authority.requests", json!({"state":"pending"}), "");
        let pending = cards["requests"].as_array().unwrap();
        assert_eq!(pending.len(), 1);
        assert_eq!(pending[0]["claim"], request["claim"]);
        export(&pending[0]);
        let rules = pending[0]["facts"]["preview"]["rules"].as_array().unwrap();
        let active: Vec<_> = rules.iter().filter(|r| r["mode"] != "prohibited").collect();
        assert_eq!(active.len(), 1);
        assert_eq!(active[0]["capability"], "threads");
        assert_eq!(active[0]["scope"], "ship:fixture");
        assert_eq!(active[0]["mode"], "automatic");
        if label != "next-mate" && std::env::var("MARLOTTE_MENU_PIPE").as_deref() == Ok("1") {
            // Permit the test menu to make the decision in this same disposable store.
            // The owner identity is injected here, never sent to the child or socket.
            use std::io::Write;
            println!("\nMENU {name}");
            println!("COMPARE {}", request["code"].as_str().unwrap());
            let mut bound = false;
            let mut advanced = false;
            for _ in 0..32 {
                std::io::stdout().flush().unwrap();
                let mut line = String::new();
                assert!(std::io::stdin().read_line(&mut line).unwrap() > 0);
                if line.trim() == "advance" {
                    assert!(bound);
                    advanced = true;
                    break;
                }
                let input: Call = serde_json::from_str(&line).unwrap();
                assert_eq!(input.v, Some(1));
                match input.op.as_str() {
                    "crew.bind" => {
                        assert!(!bound);
                        assert_eq!(input.input["claim"], request["claim"]);
                        assert_eq!(input.input["code"], request["code"]);
                        assert_eq!(
                            input.idempotency_key.as_ref().unwrap(),
                            &format!("owner-card-{}", pending[0]["request"].as_str().unwrap())
                        );
                        bound = true;
                    }
                    "catalogue.list" | "crew.roles" | "authority.requests" => {}
                    _ => panic!("unexpected menu operation"),
                }
                let reply = engine.dispatch(input, &owner);
                assert!(reply.ok);
                println!("RESULT {}", json!(reply));
            }
            assert!(advanced);
        } else {
            call(
                &owner,
                "crew.bind",
                json!({"claim":request["claim"],"code":request["code"]}),
                &format!("bind-{label}"),
            );
        }
        let role = Caller::presenting(Credential::Binding { token_sha256 }, Some(501));
        let denied = engine.dispatch(Call::new("voyage.list", json!({})), &role);
        assert!(!denied.ok && denied.result.is_none());
        let error = denied.error.unwrap();
        assert_eq!(error.code, ErrorCode::Refused);
        assert_eq!(error.details["reason"], "prohibited", "{error:?}");
        role
    };
    let mate = bind(FIRST_MATE, "initial-mate");
    let engineer = bind("engineer", "initial-engineer");
    let thread = call(
        &mate,
        "threads.open",
        json!({"with":[{"ship":"fixture","role":"engineer"}],
        "subject":"Review a change","scope":{"ship":"fixture","voyage":"review"}}),
        "open",
    )["thread"]
        .clone();
    let request = call(
        &mate,
        "threads.post",
        json!({"thread":thread,"kind":"request","body":"Check the change."}),
        "ask",
    );
    let read = |who| call(who, "threads.read", json!({"thread":thread}), "")["messages"].clone();
    let inbox = call(
        &engineer,
        "threads.list",
        json!({"scope":{"ship":"fixture","voyage":"review"}}),
        "",
    );
    assert_eq!(inbox["threads"][0]["thread"], thread);
    assert_eq!(read(&engineer)[0]["kind"], "request");
    assert_eq!(read(&engineer)[0]["body"], "Check the change.");
    let reply = || {
        call(
            &engineer,
            "threads.post",
            json!({"thread":thread,"kind":"message","reply_to":request["message"],"body":"Reviewed."}),
            "reply",
        )
    };
    assert_eq!(reply(), reply());
    let history = read(&mate);
    assert_eq!(history.as_array().unwrap().len(), 2);
    assert_eq!(history[1]["reply_to"], request["message"]);

    // Replacing a session must not restore any broader role defaults.
    let next = bind(FIRST_MATE, "next-mate");
    let stale = engine.dispatch(Call::new("threads.read", json!({"thread":thread})), &mate);
    assert!(!stale.ok && stale.result.is_none());
    let error = stale.error.unwrap();
    assert_eq!(error.code, ErrorCode::Forbidden);
    assert_eq!(error.details["reason"], "binding_ended");
    let restored = read(&next);
    assert_eq!(restored.as_array().unwrap().len(), 2);
    assert_eq!(restored[1]["reply_to"], request["message"]);
    assert_eq!(restored[1]["body"], "Reviewed.");
}
