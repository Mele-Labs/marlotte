//! No queue or timer. Every wake begins with the sealed log. The worker can
//! compute only the fixed, in-memory reference example under an exact grant.
use super::*;
mod app;
pub(in crate::interaction) mod interfaces;
mod journal;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum Lose {
    Reservation,
    Start,
    Finish,
}

#[derive(Default)]
struct Worker {
    calls: Vec<String>,
    lose: Option<Lose>,
    duplicate_identity: bool,
}

const TITLE: &str = "Navigation notes";
const ALWAYS: &str = "Always show the page source";

impl Worker {
    fn record(&mut self, e: &mut Disposable, at: Lose, op: Entry) -> Result<(), Hold> {
        if self.lose == Some(at) {
            self.lose = None;
            e.cut = Cut::Committed;
        }
        let actor = if at == Lose::Reservation {
            Actor::Planner("first-mate".into())
        } else {
            Actor::Observer
        };
        e.record(&actor, &op)?;
        Ok(())
    }

    fn execute(&mut self, e: &mut Disposable, v: &View, r: &Run) -> Result<(), Hold> {
        self.calls.push(r.attempt.clone());
        self.record(e, Lose::Start, start(r))?;
        let pages = [
            ("ref-m", "Marlotte", TITLE),
            (
                if self.duplicate_identity {
                    "ref-m"
                } else {
                    "ref-h"
                },
                "Handbook",
                TITLE,
            ),
        ];
        let unique = pages[0].0 != pages[1].0;
        let collision = pages[0].2 == pages[1].2;
        let result = match r.scope.step.id.as_str() {
            "finding" => (
                unique && collision,
                format!(
                    "{} and {} share title {TITLE}. Distinct IDs = {unique}",
                    pages[0].1, pages[1].1
                ),
            ),
            "navigation" => {
                let original = (pages.map(|p| p.0), "private fixture draft");
                let bytes = serde_json::to_vec(&original).unwrap();
                let restored: ([&str; 2], &str) = serde_json::from_slice(&bytes).unwrap();
                let ok = unique && original == restored;
                (ok, format!("Reference and draft round trip = {ok}"))
            }
            "labels" => {
                let always = r.scope.step.outcome == ALWAYS;
                let render = |page: (&str, &str, &str), both: bool| {
                    if always || both && collision {
                        format!("{} ({})", page.2, page.1)
                    } else {
                        page.2.to_owned()
                    }
                };
                let labels = pages.map(|p| render(p, true));
                let remaining = render(pages[0], false);
                (
                    labels[0] != labels[1],
                    serde_json::to_string(&(labels, remaining)).unwrap(),
                )
            }
            "inspect" => {
                let labels = &v.finished["labels"];
                let (both, remaining): ([String; 2], String) =
                    serde_json::from_str(&labels.evidence).map_err(|_| Hold::Integrity)?;
                let expected = if v.answer == Some(Choice::Apply) {
                    "Navigation notes (Marlotte)"
                } else {
                    TITLE
                };
                let ok = remaining == expected
                    && both == ["Navigation notes (Marlotte)", "Navigation notes (Handbook)"]
                    && v.finished["navigation"].passed;
                (
                    ok,
                    format!("Independent label comparison after removal = {ok}"),
                )
            }
            _ => return Err(Hold::Denied),
        };
        let mut f = finding(r, &result.1);
        f.passed = result.0;
        self.record(e, Lose::Finish, finish(f))
    }
}

// The fixture planner recognizes exactly its approved recipes. Only the
// relevant finding proposes a change. Reassess even after a lost finish ack.
fn drive(e: &mut Disposable, worker: &mut Worker) -> Result<View, Hold> {
    // At most one reservation per step and one hold, then a final idle read.
    for _ in 0..18 {
        let log = e.voyage_log()?;
        let v = log.view()?;
        let approved = v.approved.as_ref().ok_or(Hold::Denied)?;
        if v.ship != "sample" || v.voyage != "design" || v.planner != "first-mate" {
            return Err(Hold::Denied);
        }
        if let Some(f) = v
            .finished
            .get("finding")
            .filter(|f| f.passed && v.decision.is_none() && approved.scope("labels").is_some())
        {
            e.record(
                &Actor::Planner(v.planner.clone()),
                &entry("hold", Action::Hold(source_choice(f.clone())?)),
            )?;
            continue;
        }
        let Some(scope) = v.next_scope() else {
            return Ok(v);
        };
        // Match one fixed recipe independent of ordering or plan length.
        let mut recipe = plan().scope(&scope.step.id).ok_or(Hold::Denied)?.step;
        if recipe.id == "labels" && v.answer == Some(Choice::Apply) {
            recipe.outcome = ALWAYS.into();
        }
        if recipe != scope.step {
            return Err(Hold::Denied);
        }
        let r = Run {
            scope,
            attempt: format!("offline-{}", log.0.len() + 1),
        };
        worker.record(e, Lose::Reservation, reserve(&r))?;
        worker.execute(e, &v, &r)?;
    }
    Err(Hold::Busy)
}

#[cfg(test)]
fn authorize(f: &mut Fixture, p: &Plan) {
    let v = f.read();
    for step in &p.steps {
        if !v.reserved.contains_key(&step.id) && !v.grants.contains(&p.scope(&step.id).unwrap()) {
            let id = format!("grant-{}-{}", p.revision, step.id);
            f.apply(
                "scoped fixture grant",
                entry(&id, Action::Grant(p.scope(&step.id).unwrap())),
            );
        }
    }
}
#[cfg(test)]
fn wake(f: &mut Fixture, w: &mut Worker) -> Result<View, Hold> {
    drive(&mut f.open()?, w)
}
#[cfg(test)]
fn idle(f: &mut Fixture, w: &mut Worker) {
    let mut e = f.open().unwrap();
    let before = read(&e.db).unwrap();
    let calls = w.calls.clone();
    let view = drive(&mut e, w).unwrap();
    assert!(view.eligible().is_empty());
    assert_eq!(read(&e.db).unwrap(), before);
    assert_eq!(w.calls, calls);
}
#[cfg(test)]
fn trace(stage: &str, f: &mut Fixture, w: &Worker) {
    let log = f.open().unwrap().voyage_log().unwrap();
    let v = log.view().unwrap();
    let phases: BTreeMap<_, _> = v
        .approved
        .as_ref()
        .unwrap()
        .steps
        .iter()
        .map(|s| (&s.id, v.phase(&s.id)))
        .collect();
    println!(
        "DRIVER {}",
        json!({"stage":stage,"head":log.0.len(),"revision":v.approved.as_ref().unwrap().revision,"calls":w.calls,"phases":phases,"decision":v.decision,"answer":v.answer,"evidence":v.finished})
    );
}

#[test]
fn continue_until_decision_then_resume() {
    let mut f = Fixture::new();
    let mut worker = Worker::default();
    let p = approved(&mut f);
    idle(&mut f, &mut worker);
    authorize(&mut f, &p);
    trace("approved and granted", &mut f, &worker);
    let held = wake(&mut f, &mut worker).unwrap();
    assert_eq!(held.phase("labels"), "held");
    assert_eq!(held.phase("navigation"), "done");
    assert_eq!(held.phase("inspect"), "waiting");
    trace("independent work complete", &mut f, &worker);
    idle(&mut f, &mut worker);
    assert_eq!(held, f.read());
    let d = held.decision.unwrap();
    authorize(&mut f, held.proposed.as_ref().unwrap());
    idle(&mut f, &mut worker);
    trace("reopened and held", &mut f, &worker);
    let answer = answer(&d, Choice::Apply);
    let ready = f.apply("one answer", answer.clone());
    assert_eq!(ready.eligible(), ["labels"]);
    trace("answer confirmed", &mut f, &worker);
    let done = wake(&mut f, &mut worker).unwrap();
    assert!(p.steps.iter().all(|s| done.phase(&s.id) == "done"));
    assert_eq!(done.finished["navigation"], held.finished["navigation"]);
    idle(&mut f, &mut worker);
    let log = f.open().unwrap().voyage_log().unwrap();
    assert_eq!(log.0.iter().filter(|op| **op == answer).count(), 1);
    assert_eq!(worker.calls.len(), p.steps.len());
    assert_eq!(
        worker.calls.iter().collect::<BTreeSet<_>>().len(),
        worker.calls.len()
    );
    trace("all done and idle", &mut f, &worker);
    println!("DRIVER_EVENTS {}", json!(log));
}

#[test]
fn unknown_effect_never_reenters_worker() {
    for loss in [Lose::Reservation, Lose::Start, Lose::Finish] {
        let mut f = Fixture::new();
        let p = approved(&mut f);
        authorize(&mut f, &p);
        let mut worker = Worker {
            lose: Some(loss),
            ..Worker::default()
        };
        assert_eq!(wake(&mut f, &mut worker), Err(Hold::Unknown));
        let v = f.read();
        let prior = v.reserved["finding"].clone();
        let mut replacement = Worker::default();
        let recovered = wake(&mut f, &mut replacement).unwrap();
        assert_eq!(prior, recovered.reserved["finding"]);
        assert!(!replacement.calls.contains(&prior.attempt));
        match loss {
            Lose::Reservation => {
                assert!(worker.calls.is_empty());
                assert_eq!(recovered.phase("finding"), "reserved");
            }
            Lose::Start => assert_eq!(recovered.phase("finding"), "working"),
            Lose::Finish => {
                assert_eq!(recovered.phase("labels"), "held");
                assert_eq!(recovered.phase("navigation"), "done");
            }
        }
        let log = f.open().unwrap().voyage_log().unwrap();
        assert_eq!(
            log.0
                .iter()
                .filter(|op| op.action == Action::Reserve(prior.clone()))
                .count(),
            1
        );
        assert_eq!(
            log.0
                .iter()
                .filter(|op| op.action == Action::Started(prior.clone()))
                .count(),
            usize::from(loss != Lose::Reservation)
        );
        idle(&mut f, &mut replacement);
        trace(&format!("reopen after {loss:?}"), &mut f, &replacement);
    }
}

#[test]
fn duplicate_reference_identity_blocks_dependent_work() {
    let mut f = Fixture::new();
    let p = approved(&mut f);
    authorize(&mut f, &p);
    let mut worker = Worker {
        duplicate_identity: true,
        ..Worker::default()
    };
    let v = wake(&mut f, &mut worker).unwrap();
    assert_eq!(v.phase("finding"), "failed");
    assert!(v.decision.is_none());
    assert_eq!(worker.calls.len(), 1);
    assert_eq!(v.phase("labels"), "waiting");
    assert_eq!(v.phase("navigation"), "waiting");
    idle(&mut f, &mut worker);
    trace("failed prerequisite", &mut f, &worker);
}

#[test]
fn revised_order_waits_for_late_grant_and_respects_keep() {
    let mut f = Fixture::new();
    let mut p = plan();
    p.revision = 11;
    p.steps.swap(1, 2);
    f.apply("created", create());
    f.apply("proposed", entry("plan", Action::Propose(p.clone())));
    f.apply("approved", entry("approve", Action::Approve(p.clone())));
    for s in &p.steps {
        if s.id != "navigation" {
            f.apply(
                "grant",
                entry(
                    &format!("grant-{}", s.id),
                    Action::Grant(p.scope(&s.id).unwrap()),
                ),
            );
        }
    }
    let mut w = Worker::default();
    let v = wake(&mut f, &mut w).unwrap();
    assert_eq!(v.phase("navigation"), "ungranted");
    idle(&mut f, &mut w);
    f.apply("keep", answer(v.decision.as_ref().unwrap(), Choice::Keep));
    let v = wake(&mut f, &mut w).unwrap();
    assert_eq!(v.phase("labels"), "done");
    assert_eq!(v.phase("inspect"), "waiting");
    idle(&mut f, &mut w);
    authorize(&mut f, &p);
    let done = wake(&mut f, &mut w).unwrap();
    assert_eq!(done.phase("inspect"), "done");
    assert_eq!(done.approved, Some(p));
    idle(&mut f, &mut w);
    trace("keep and late grant", &mut f, &w);
}
