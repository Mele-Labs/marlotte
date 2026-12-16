pub(in crate::interaction) mod driver;
use super::*;
use serde_json::json;

struct NoEffects;
impl Effects for NoEffects {
    fn launch(&mut self, _: &Target) -> Option<Target> {
        panic!("offline only")
    }
    fn write(&mut self, _: &Target, _: &str, _: bool) -> Option<(Target, String)> {
        panic!("offline only")
    }
    fn cancel(&mut self, _: &Target) {
        panic!("offline only")
    }
}
struct Fixture {
    #[cfg(test)]
    dir: tempfile::TempDir,
    clock: crate::ManualClock,
    sink: NoEffects,
    custody: SyntheticCustody,
}
impl Fixture {
    fn new() -> Self {
        Self {
            #[cfg(test)]
            dir: tempfile::tempdir().unwrap(),
            clock: crate::ManualClock::new(OffsetDateTime::UNIX_EPOCH),
            sink: NoEffects,
            custody: SyntheticCustody::default(),
        }
    }
    #[cfg(test)]
    fn open(&mut self) -> Result<Disposable<'_>, Hold> {
        self.open_at(&self.dir.path().to_owned(), "fixture")
    }
    fn open_at(&mut self, dir: &std::path::Path, engine: &str) -> Result<Disposable<'_>, Hold> {
        let origin = Origin {
            engine: engine.into(),
            history: "design".into(),
            scope: "sample".into(),
            actor: "owner".into(),
        };
        let approved = Message {
            intent: "I".into(),
            approval: "P".into(),
            source: "draft".into(),
            revision: "1".into(),
            body: "Unused".into(),
            route: Route {
                recipient: "Codex".into(),
                account: "workspace".into(),
                payer: "included".into(),
                destination: "direct".into(),
                connection: "local".into(),
                generation: 8,
                model: "fictional".into(),
                context: "body".into(),
                epoch: 1,
                expires: 100,
                input_limit: 4096,
                final_only: false,
            },
        };
        let evidence = Evidence {
            actual: approved.route.clone(),
            approved: approved.clone(),
            read: true,
            submit: true,
            interrupt: true,
            bootstrap: true,
            eligible: true,
            cost_enforced: true,
            host_owned: true,
            host_generation: 3,
            reservation_intact: true,
            capacity_including_own: 2,
            valid_until: 200,
            reported_tokens: None,
        };
        Disposable::open(
            &dir.join("engine"),
            origin,
            &mut self.custody,
            evidence,
            &self.clock,
            &mut self.sink,
        )
    }
    #[cfg(test)]
    fn read(&mut self) -> View {
        self.open().unwrap().voyage_log().unwrap().view().unwrap()
    }
    #[cfg(test)]
    fn apply(&mut self, stage: &str, entry: Entry) -> View {
        let mut e = self.open().unwrap();
        let seq = e.record(&principal(&entry.action), &entry).unwrap();
        let log = e.voyage_log().unwrap();
        assert_eq!(log.receipt(&entry), Ok(Some(seq)));
        let view = log.view().unwrap();
        snapshot(stage, &view, Some(&entry), seq);
        view
    }
    #[cfg(test)]
    fn deny(&mut self, entry: Entry) {
        let mut e = self.open().unwrap();
        let before = read(&e.db).unwrap();
        assert!(matches!(
            e.record(&principal(&entry.action), &entry),
            Err(Hold::Denied | Hold::Conflict)
        ));
        assert_eq!(read(&e.db).unwrap(), before);
    }
}
#[cfg(test)]
fn snapshot(stage: &str, v: &View, action: Option<&Entry>, seq: usize) {
    let phases: BTreeMap<_, _> = v
        .approved
        .iter()
        .flat_map(|p| &p.steps)
        .map(|s| (&s.id, v.phase(&s.id)))
        .collect();
    println!(
        "VOYAGE {}",
        json!({"stage":stage,"sequence":seq,"action":action,"snapshot":v,"phases":phases,"eligible":v.eligible()})
    );
}
fn principal(action: &Action) -> Actor {
    match action {
        Action::Create { .. } | Action::Approve(_) | Action::Answer(..) => Actor::Owner,
        Action::Grant(_) | Action::Revoke(_) => Actor::Grantor,
        Action::Started(_) | Action::Finished(_) => Actor::Observer,
        _ => Actor::Planner("first-mate".into()),
    }
}
fn entry(id: &str, action: Action) -> Entry {
    let actor = principal(&action);
    Entry {
        ship: "sample".into(),
        voyage: "design".into(),
        id: id.into(),
        actor,
        action,
    }
}
fn plan() -> Plan {
    let step = |id: &str, owner: &str, outcome: &str, needs: &[&str]| Step {
        id: id.into(),
        owner: owner.to_ascii_lowercase(),
        name: owner.into(),
        outcome: outcome.into(),
        needs: needs.iter().map(|s| s.to_string()).collect(),
    };
    Plan {
        revision: 7,
        steps: vec![
            step(
                "finding",
                "Surveyor",
                "Identify ambiguous page references",
                &[],
            ),
            step(
                "labels",
                "Carpenter",
                "Show source when titles collide",
                &["finding"],
            ),
            step(
                "navigation",
                "Surveyor",
                "Check reference identity and draft continuity",
                &["finding"],
            ),
            step(
                "inspect",
                "Navigator",
                "Inspect labels and navigation together",
                &["labels", "navigation"],
            ),
        ],
    }
}
fn create() -> Entry {
    entry(
        "create",
        Action::Create {
            goal: "Keep Navigation notes from Marlotte and the handbook distinguishable.".into(),
            planner: "first-mate".into(),
        },
    )
}
#[cfg(test)]
fn run(p: &Plan, id: &str, attempt: &str) -> Run {
    Run {
        scope: p.scope(id).unwrap(),
        attempt: attempt.into(),
    }
}
fn finding(run: &Run, evidence: &str) -> Finding {
    Finding {
        run: run.clone(),
        candidate: "b421e70".into(),
        evidence: evidence.into(),
        passed: true,
    }
}
#[cfg(test)]
fn approved(f: &mut Fixture) -> Plan {
    let p = plan();
    f.apply("created", create());
    f.apply("proposed", entry("plan", Action::Propose(p.clone())));
    let v = f.apply("approved", entry("approve", Action::Approve(p.clone())));
    assert!(v.grants.is_empty() && v.eligible().is_empty());
    p
}
#[cfg(test)]
fn grant(f: &mut Fixture, r: &Run) {
    f.apply(
        "grant",
        entry(
            &format!("grant-{}", r.attempt),
            Action::Grant(r.scope.clone()),
        ),
    );
}
fn reserve(r: &Run) -> Entry {
    entry(
        &format!("reserve-{}", r.attempt),
        Action::Reserve(r.clone()),
    )
}
fn start(r: &Run) -> Entry {
    entry(&format!("start-{}", r.attempt), Action::Started(r.clone()))
}
fn finish(outcome: Finding) -> Entry {
    entry(
        &format!("finish-{}", outcome.run.attempt),
        Action::Finished(outcome),
    )
}
#[cfg(test)]
fn begin(f: &mut Fixture, r: &Run) {
    let selected = Run {
        scope: f.read().next_scope().unwrap(),
        attempt: r.attempt.clone(),
    };
    assert_eq!(&selected, r);
    f.apply("reserved", reserve(&selected));
    f.apply("observed start", start(r));
}
fn source_choice(source: Finding) -> Result<Decision, Hold> {
    let plan = source.run.scope.revision;
    Ok(Decision {
        id:"source".into(),
        plan,
        proposal:plan.checked_add(1).ok_or(Hold::Invalid)?,
        step:"labels".into(),
        outcome:"Always show the page source".into(),
        question:"Always show the source, or only for matching titles?".into(),
        consequence:"Showing it always costs space but preserves context after removal. Access stays unchanged.".into(),
        recommendation:"Show the source even after removing the other reference.".into(),
        source,
    })
}
#[cfg(test)]
fn held(f: &mut Fixture) -> Decision {
    let p = approved(f);
    let review = run(&p, "finding", "review-1");
    let nav = run(&p, "navigation", "navigation-1");
    grant(f, &nav);
    grant(f, &review);
    assert_eq!(f.read().eligible(), ["finding"]);
    begin(f, &review);
    let source = finding(
        &review,
        "Distinct references have identical titles at b421e70.",
    );
    f.apply("finding", finish(source.clone()));
    let d = source_choice(source).unwrap();
    let v = f.apply("scoped hold", entry("hold", Action::Hold(d.clone())));
    assert_eq!(v.phase("labels"), "held");
    assert_eq!(v.eligible(), ["navigation"]);
    begin(f, &nav);
    d
}

#[test]
fn create_approve_and_grant_are_distinct() {
    let mut f = Fixture::new();
    let p = plan();
    f.deny(entry("plan", Action::Propose(p.clone())));
    let mut empty = create();
    if let Action::Create { goal, .. } = &mut empty.action {
        goal.clear();
    }
    f.deny(empty);
    f.apply("create", create());
    let mut duplicate = p.clone();
    duplicate.steps.push(p.steps[0].clone());
    f.deny(entry("dup", Action::Propose(duplicate)));
    let mut missing = p.clone();
    missing.steps[0].needs.push("missing".into());
    f.deny(entry("missing", Action::Propose(missing)));
    let mut cycle = p.clone();
    cycle.steps[0].needs.push("inspect".into());
    f.deny(entry("bad", Action::Propose(cycle)));
    f.apply("propose", entry("plan", Action::Propose(p.clone())));
    let r = run(&p, "finding", "proposal");
    f.deny(entry("early", Action::Grant(r.scope.clone())));
    let mut changed = p.clone();
    changed.steps[0].owner = "Other".into();
    f.deny(entry("approve", Action::Approve(changed.clone())));
    f.apply("approve", entry("approve", Action::Approve(p.clone())));
    f.deny(reserve(&r));
    f.deny(entry(
        "grant",
        Action::Grant(changed.scope("finding").unwrap()),
    ));
    let mut wrong = entry("grant", Action::Grant(r.scope.clone()));
    wrong.actor = Actor::Owner;
    f.deny(wrong);
    grant(&mut f, &r);
    f.deny(start(&r));
    f.deny(finish(finding(&r, "unstarted")));
    let mut e = f.open().unwrap();
    e.evidence.read = false;
    assert!(matches!(e.voyage_log(), Err(Hold::Denied)));
    assert_eq!(
        e.record(&Actor::Planner("first-mate".into()), &reserve(&r)),
        Err(Hold::Denied)
    );
}

#[test]
fn prepared_mismatch_stays_held() {
    let mut f = Fixture::new();
    {
        let mut e = f.open().unwrap();
        e.cut = Cut::Prepared;
        assert_eq!(e.record(&Actor::Owner, &create()), Err(Hold::Unknown));
    }
    assert!(matches!(f.open(), Err(Hold::Integrity)));
    assert!(matches!(f.open(), Err(Hold::Integrity)));
}
#[test]
fn lost_reservation_and_start_cannot_dispatch_twice() {
    let mut f = Fixture::new();
    let p = approved(&mut f);
    let r = run(&p, "finding", "first");
    grant(&mut f, &r);
    for op in [reserve(&r), start(&r)] {
        {
            let mut e = f.open().unwrap();
            e.cut = Cut::Committed;
            assert_eq!(e.record(&principal(&op.action), &op), Err(Hold::Unknown));
        }
        let mut e = f.open().unwrap();
        let log = e.voyage_log().unwrap();
        let receipt = log.receipt(&op).unwrap().unwrap();
        assert!(log.view().unwrap().eligible().is_empty());
        assert_eq!(e.record(&principal(&op.action), &op), Ok(receipt));
        assert_eq!(e.voyage_log().unwrap().0, log.0);
        drop(e);
        f.deny(reserve(&run(&p, "finding", "different")));
    }
}

#[cfg(test)]
fn answer(d: &Decision, c: Choice) -> Entry {
    entry("answer", Action::Answer(d.clone(), c))
}

#[test]
fn unchanged_branch_finishes_under_its_pin_and_choice_does_not_grant() {
    let mut f = Fixture::new();
    let d = held(&mut f);
    let mut false_source = d.clone();
    false_source.source.candidate = "other".into();
    f.deny(answer(&false_source, Choice::Apply));
    let mut altered = d.clone();
    altered.outcome = "unrelated".into();
    f.deny(answer(&altered, Choice::Apply));
    let v = f.apply("accepted", answer(&d, Choice::Apply));
    assert_eq!(v.phase("labels"), "ungranted");
    let nav = run(&plan(), "navigation", "navigation-1");
    let mut stale = nav.clone();
    stale.attempt = "former".into();
    f.deny(finish(finding(&stale, "old")));
    f.apply(
        "unaffected completion",
        finish(finding(&nav, "navigation verified")),
    );
    f.deny(answer(&d, Choice::Keep));
    f.deny(entry("other-surface", Action::Answer(d, Choice::Keep)));
}

#[test]
fn keep_base_revoke_and_overlap() {
    let mut f = Fixture::new();
    let d = held(&mut f);
    let r = run(&plan(), "labels", "label-old");
    grant(&mut f, &r);
    f.deny(reserve(&r));
    f.apply("keep", answer(&d, Choice::Keep));
    assert_eq!(f.read().approved, Some(plan()));
    f.apply(
        "revoked",
        entry("withdraw", Action::Revoke(r.scope.clone())),
    );
    f.deny(reserve(&r));
    f.apply(
        "fresh grant",
        entry("fresh", Action::Grant(r.scope.clone())),
    );
    let op = reserve(&r);
    {
        let mut e = f.open().unwrap();
        e.evidence.capacity_including_own = 0;
        assert_eq!(
            e.record(&Actor::Planner("first-mate".into()), &op),
            Err(Hold::Denied)
        );
        e.evidence.capacity_including_own = 1;
        e.evidence.cost_enforced = false;
        assert_eq!(
            e.record(&Actor::Planner("first-mate".into()), &op),
            Err(Hold::Denied)
        );
    }
    f.apply("pending", op);
    f.deny(reserve(&run(&plan(), "labels", "overlap")));
    let nav = run(&plan(), "navigation", "navigation-1");
    f.apply("unrelated", finish(finding(&nav, "verified")));
    assert_eq!(f.read().phase("labels"), "reserved");
    f.clock.advance(time::Duration::seconds(201));
    assert!(matches!(f.open().unwrap().voyage_log(), Err(Hold::Denied)));
}

#[test]
fn principal_and_replay_survive_creation_and_approval_cuts() {
    let mut f = Fixture::new();
    for (op, cut) in [
        (create(), Cut::Sealed),
        (entry("plan", Action::Propose(plan())), Cut::None),
        (entry("sign", Action::Approve(plan())), Cut::Committed),
    ] {
        let actor = principal(&op.action);
        {
            let mut e = f.open().unwrap();
            let prior = read(&e.db).unwrap();
            assert_eq!(e.record(&Actor::Observer, &op), Err(Hold::Denied));
            assert_eq!(prior, read(&e.db).unwrap());
            e.cut = cut;
            let result = e.record(&actor, &op);
            if cut == Cut::None {
                result.unwrap();
            } else {
                assert_eq!(result, Err(Hold::Unknown));
            }
        }
        let mut e = f.open().unwrap();
        let receipt = e.voyage_log().unwrap().receipt(&op).unwrap().unwrap();
        let before = read(&e.db).unwrap();
        assert_eq!(e.record(&actor, &op), Ok(receipt));
        assert_eq!(e.record(&Actor::Observer, &op), Err(Hold::Denied));
        let mut conflict = op.clone();
        conflict.action = Action::Approve(Plan {
            revision: 42,
            steps: vec![],
        });
        assert_eq!(e.record(&actor, &conflict), Err(Hold::Conflict));
        assert_eq!(before, read(&e.db).unwrap());
    }
}

// Client retains its last confirmed view and original intent across database
// reopen. Only matching receipt lookup advances the view after a lost reply.
#[test]
fn voyage_home() {
    let mut f = Fixture::new();
    let d = held(&mut f);
    let next = f.read().proposed.unwrap();
    let label = run(&next, "labels", "labels-1");
    grant(&mut f, &label);
    let nav = run(&plan(), "navigation", "navigation-1");
    let original = answer(&d, Choice::Apply);
    let mut confirmed = f.read();
    let mut unknown = false;
    let key = json!({"ship":"sample","voyage":"design","plan":7,"proposal":8,"decision":"source","attempt":"review-1"});
    let inputs = [
        ("open", json!({})),
        ("defer", json!({})),
        ("separateCheckFinished", json!({})),
        ("reopen", json!({})),
        ("answer", json!({"voyage":"desktop"})),
        ("answer", json!({"ship":"other"})),
        ("answer", json!({"plan":6})),
        ("answer", json!({"proposal":9})),
        ("answer", json!({"decision":"other"})),
        ("answer", json!({"attempt":"review-2"})),
        ("answerLostAck", json!({})),
        ("answer", json!({})),
        ("reopen", json!({})),
        ("answerConfirmed", json!({})),
        ("answerConfirmed", json!({})),
        ("answer", json!({})),
        ("started", json!({"proposal":7})),
        ("started", json!({})),
        ("started", json!({})),
        ("reopen", json!({})),
    ];
    for (event, changes) in inputs {
        let mut input = key.clone();
        input
            .as_object_mut()
            .unwrap()
            .extend(changes.as_object().unwrap().clone());
        let mut bound = d.clone();
        bound.id = input["decision"].as_str().unwrap().into();
        bound.plan = input["plan"].as_u64().unwrap() as u32;
        bound.proposal = input["proposal"].as_u64().unwrap() as u32;
        bound.source.run.attempt = input["attempt"].as_str().unwrap().into();
        let mut op = answer(&bound, Choice::Apply);
        op.ship = input["ship"].as_str().unwrap().into();
        op.voyage = input["voyage"].as_str().unwrap().into();
        input["event"] = json!(event);
        match event {
            "open" | "defer" | "reopen" => {
                let _ = f.open().unwrap();
            }
            "separateCheckFinished" => {
                f.apply(
                    "independent finish",
                    finish(finding(
                        &nav,
                        "Both references and the draft survived navigation.",
                    )),
                );
            }
            "answerLostAck" => {
                let mut e = f.open().unwrap();
                e.cut = Cut::Committed;
                assert_eq!(e.record(&Actor::Owner, &op), Err(Hold::Unknown));
                unknown = true;
            }
            "answer" if unknown => {}
            "answer" if op != original => f.deny(op),
            "answer" => {
                let mut e = f.open().unwrap();
                let before = read(&e.db).unwrap();
                e.record(&Actor::Owner, &op).unwrap();
                assert_eq!(before, read(&e.db).unwrap());
            }
            "answerConfirmed" => {
                let log = f.open().unwrap().voyage_log().unwrap();
                assert!(log.receipt(&op).unwrap().is_some());
                unknown = false;
            }
            "started" => {
                let mut r = label.clone();
                r.scope.revision = bound.proposal;
                if r != label {
                    f.deny(reserve(&r));
                    f.deny(start(&r));
                } else if confirmed.phase("labels") == "eligible" {
                    begin(&mut f, &r);
                } else {
                    f.apply("duplicate observation", start(&r));
                }
            }
            _ => unreachable!(),
        }
        let log = f.open().unwrap().voyage_log().unwrap();
        if !unknown {
            confirmed = log.view().unwrap();
        }
        let status = if unknown {
            "unknown"
        } else if confirmed.answer.is_some() {
            "accepted"
        } else {
            "open"
        };
        let actual = json!({"decision":status,"dependent":confirmed.phase("labels"),"independent":confirmed.phase("navigation"),
            "applied":confirmed.approved.as_ref().unwrap().revision,
            "submissions":log.0.iter().filter(|e|matches!(e.action,Action::Answer(..))).count(),
            "starts":log.0.iter().filter(|e|e.action==Action::Started(label.clone())).count()});
        println!(
            "TRACE {}",
            json!({"input":input,"actual":actual,"confirmed":confirmed,"head":log.0.len()})
        );
    }
    f.apply(
        "label finish",
        finish(finding(&label, "Source visible for both references.")),
    );
    let inspect = run(&next, "inspect", "inspect-1");
    grant(&mut f, &inspect);
    begin(&mut f, &inspect);
    let final_view = f.apply(
        "final inspection",
        finish(finding(&inspect, "Labels and navigation checked together.")),
    );
    assert!(final_view.eligible().is_empty());
    assert!(next.steps.iter().all(|s| final_view.phase(&s.id) == "done"));
    let log = f.open().unwrap().voyage_log().unwrap();
    assert_eq!(log.view().unwrap(), final_view);
    println!("EVENTS {}", json!(log));
    let mut replay = View::default();
    for (i, op) in log.0.iter().enumerate() {
        replay.apply(op).unwrap();
        snapshot("replay", &replay, Some(op), i + 1);
    }
    assert_eq!(replay, final_view);
    for (i, op) in log.0.iter().enumerate() {
        let mut e = f.open().unwrap();
        let before = read(&e.db).unwrap();
        assert_eq!(e.record(&principal(&op.action), op), Ok(i + 1));
        assert_eq!(before, read(&e.db).unwrap());
    }
}

#[test]
fn rejected_approval_and_wrong_authority_do_not_advance_head() {
    let mut f = Fixture::new();
    let mut p = plan();
    f.apply("create", create());
    f.apply("proposed", entry("proposal", Action::Propose(p.clone())));
    let old = entry("approve", Action::Approve(p.clone()));
    p.revision += 1;
    f.apply("revised", entry("proposal-2", Action::Propose(p.clone())));
    f.deny(old);
    let op = entry("approve", Action::Approve(p));
    let mut e = f.open().unwrap();
    let before = read(&e.db).unwrap();
    assert_eq!(
        e.record(&Actor::Planner("first-mate".into()), &op),
        Err(Hold::Denied)
    );
    assert_eq!(read(&e.db).unwrap(), before);
    assert_eq!(e.record(&Actor::Owner, &op), Ok(4));
}
#[test]
fn failed_prerequisite_and_busy_worker_stay_ineligible() {
    let mut f = Fixture::new();
    let mut p = plan();
    p.steps[2].needs.clear();
    f.apply("create", create());
    f.apply("propose", entry("plan", Action::Propose(p.clone())));
    f.apply("approve", entry("approval", Action::Approve(p.clone())));
    let review = run(&p, "finding", "review");
    let nav = run(&p, "navigation", "other");
    let label = run(&p, "labels", "label");
    for r in [&review, &nav, &label] {
        grant(&mut f, r);
    }
    begin(&mut f, &review);
    f.deny(reserve(&nav));
    let mut failed = finding(&review, "missing source");
    failed.passed = false;
    let view = f.apply("failed", finish(failed));
    assert_eq!(view.phase("labels"), "waiting");
    assert_eq!(view.eligible(), ["navigation"]);
    f.deny(reserve(&label));
}
