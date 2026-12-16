//! One disposable client slot. The journal identifies what to look up.
//! It never grants authority or supplies a command to resend.
use super::*;
use std::fs::{self, File};
use std::io::Write;
use std::path::Path;

#[derive(Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(deny_unknown_fields)]
struct Pending {
    origin: Origin,
    intent: Entry,
}

impl Pending {
    fn save(
        e: &Disposable,
        path: &Path,
        decision: &Decision,
        choice: Choice,
    ) -> Result<Self, Hold> {
        let pending = Self {
            origin: e.origin.clone(),
            intent: entry(&e.id(), Action::Answer(decision.clone(), choice)),
        };
        let bytes = serde_json::to_vec(&pending).map_err(|_| Hold::Integrity)?;
        let mut file = File::create_new(path).map_err(|_| Hold::Storage)?;
        file.write_all(&bytes)
            .and_then(|_| file.sync_all())
            .map_err(|_| Hold::Storage)?;
        drop(file);
        if Self::load(path)? != pending {
            return Err(Hold::Integrity);
        }
        Ok(pending)
    }
    fn load(path: &Path) -> Result<Self, Hold> {
        let bytes = fs::read(path).map_err(|_| Hold::Unknown)?;
        serde_json::from_slice(&bytes).map_err(|_| Hold::Integrity)
    }
}

// All three consumers read one scoped decision and its original receipt.
// No mutable Engine reference, adapter or submission entry point here.
#[derive(Debug, Serialize, PartialEq, Eq)]
struct Resolution {
    decision: Decision,
    intent: String,
    sequence: usize,
    choice: Choice,
}
fn query(e: &Disposable, pending: &Pending) -> Result<Resolution, Hold> {
    let op = &pending.intent;
    if pending.origin != e.origin
        || op.ship != e.origin.scope
        || op.voyage != e.origin.history
        || op.actor != Actor::Owner
    {
        return Err(Hold::Denied);
    }
    let Action::Answer(decision, choice) = &op.action else {
        return Err(Hold::Invalid);
    };
    let log = e.voyage_log()?;
    let sequence = log.receipt(op)?.ok_or(Hold::Unknown)?;
    let v = log.view()?;
    if v.decision.as_ref() != Some(decision) || v.answer != Some(*choice) {
        return Err(Hold::Conflict);
    }
    Ok(Resolution {
        decision: decision.clone(),
        intent: op.id.clone(),
        sequence,
        choice: *choice,
    })
}
// Private app fixture. Only a newly created journal may release an answer.
pub(super) fn submit(
    e: &mut Disposable,
    path: &Path,
    d: &Decision,
    choice: Choice,
    lose: bool,
) -> Result<(), Hold> {
    if e.voyage_log()?.view()?.answer.is_some() {
        let prior = query(e, &Pending::load(path)?)?;
        return if prior.decision == *d && prior.choice == choice && !lose {
            Ok(())
        } else {
            Err(Hold::Conflict)
        };
    }
    let saved = Pending::save(e, path, d, choice)?;
    if lose {
        e.cut = Cut::Committed;
    }
    e.record(&Actor::Owner, &saved.intent)?;
    Ok(())
}

pub(super) fn check(e: &Disposable, path: &Path) -> Result<(), Hold> {
    query(e, &Pending::load(path)?).map(|_| ())
}

#[cfg(test)]
fn projections(e: &Disposable, path: &Path) -> Result<Resolution, Hold> {
    let all=["Voyage","Inbox","Sitting"].map(|surface|{
        let reading=Pending::load(path).and_then(|pending|query(e,&pending));
        println!("PROJECTION {}",json!({"surface":surface,"status":match &reading {Ok(_)=>"confirmed",Err(Hold::Unknown)=>"unknown",_=>"held"},"receipt":reading.as_ref().ok()}));
        reading
    });
    assert_eq!(all[0], all[1]);
    assert_eq!(all[0], all[2]);
    all.into_iter().next().unwrap()
}

#[cfg(test)]
fn before_loss(f: &mut Fixture, path: &Path, send: bool) {
    let mut worker = Worker::default();
    let p = approved(f);
    authorize(f, &p);
    let held = wake(f, &mut worker).unwrap();
    assert_eq!(held.phase("labels"), "held");
    assert_eq!(held.phase("navigation"), "done");
    authorize(f, held.proposed.as_ref().unwrap());
    idle(f, &mut worker);
    let decision = held.decision.unwrap();
    let mut e = f.open().unwrap();
    let pending = Pending::save(&e, path, &decision, Choice::Apply).unwrap();
    let previous = read(&e.db).unwrap();
    assert_eq!(projections(&e, path), Err(Hold::Unknown));
    assert_eq!(read(&e.db).unwrap(), previous);
    println!(
        "JOURNAL {}",
        json!({"stage":"saved","intent":pending,"calls":worker.calls,"evidence":held.finished})
    );
    if send {
        e.cut = Cut::Committed;
        assert_eq!(e.record(&Actor::Owner, &pending.intent), Err(Hold::Unknown));
        assert!(matches!(e.voyage_log(), Err(Hold::Integrity)));
        println!(
            "JOURNAL {}",
            json!({"stage":"acknowledgement lost","status":"unknown"})
        );
    }
    // Drop writer, worker, plan, decision and every in-memory copy of the intent.
}

#[test]
fn lost_answer_recovers_from_journal_without_resending() {
    let mut f = Fixture::new();
    let path = f.dir.path().join("pending");
    before_loss(&mut f, &path, true);
    let mut replacement = Worker::default();
    let (resolution, prior) = {
        let e = f.open().unwrap();
        let before = read(&e.db).unwrap();
        let result = projections(&e, &path).unwrap();
        let log = e.voyage_log().unwrap();
        let ready = log.view().unwrap();
        assert_eq!(result.sequence, log.0.len());
        assert_eq!(ready.eligible(), ["labels"]);
        assert!(!ready.started.contains("labels"));
        assert_eq!(ready.finished["finding"], result.decision.source);
        assert_eq!(ready.phase("navigation"), "done");
        assert!(replacement.calls.is_empty());
        assert_eq!(read(&e.db).unwrap(), before);
        println!(
            "JOURNAL {}",
            json!({"stage":"confirmed","receipt":result,"eligible":ready.eligible(),"calls":replacement.calls})
        );
        (result, log)
    };
    let done = wake(&mut f, &mut replacement).unwrap();
    idle(&mut f, &mut replacement);
    let e = f.open().unwrap();
    assert_eq!(projections(&e, &path), Ok(resolution));
    let log = e.voyage_log().unwrap();
    assert!(log.0.starts_with(&prior.0));
    assert_eq!(
        log.0
            .iter()
            .filter(|op| matches!(op.action, Action::Answer(..)))
            .count(),
        1
    );
    for (id, evidence) in prior.view().unwrap().finished {
        assert_eq!(done.finished[&id], evidence);
    }
    let resumed: Vec<_> = log.0[prior.0.len()..]
        .iter()
        .filter_map(|op| match &op.action {
            Action::Started(r) => Some(r.attempt.clone()),
            _ => None,
        })
        .collect();
    assert_eq!(resumed, replacement.calls);
    for step in &done.approved.as_ref().unwrap().steps {
        assert_eq!(done.phase(&step.id), "done");
        let r = &done.finished[&step.id].run;
        for event in [
            Action::Reserve(r.clone()),
            Action::Started(r.clone()),
            Action::Finished(done.finished[&step.id].clone()),
        ] {
            assert_eq!(log.0.iter().filter(|op| op.action == event).count(), 1);
        }
    }
    println!(
        "JOURNAL {}",
        json!({"stage":"idle","calls":replacement.calls,"evidence":done.finished,"head":log.0.len()})
    );
    println!("RECOVERED_EVENTS {}", json!(log));
}

#[test]
fn absent_receipt_never_borrows_another_answer() {
    let mut f = Fixture::new();
    let path = f.dir.path().join("pending");
    before_loss(&mut f, &path, false);
    let e = f.open().unwrap();
    let before = read(&e.db).unwrap();
    assert_eq!(projections(&e, &path), Err(Hold::Unknown));
    assert_eq!(read(&e.db).unwrap(), before);
    let d = e.voyage_log().unwrap().view().unwrap().decision.unwrap();
    assert!(matches!(
        Pending::save(&e, &path, &d, Choice::Apply),
        Err(Hold::Storage)
    ));
    drop(e);
    idle(&mut f, &mut Worker::default());
    // Another surface resolved the same decision under its own intent.
    f.apply("other surface", answer(&d, Choice::Keep));
    assert_eq!(projections(&f.open().unwrap(), &path), Err(Hold::Unknown));
}

#[test]
fn reject_conflicts_foreign_scope_and_unreadable_journal() {
    let mut f = Fixture::new();
    let path = f.dir.path().join("pending");
    before_loss(&mut f, &path, true);
    let mut e = f.open().unwrap();
    let before = read(&e.db).unwrap();
    for change in [
        (|p: &mut Pending| p.origin.engine.push('x')) as fn(&mut Pending),
        |p| p.intent.ship.push('x'),
        |p| p.intent.voyage.push('x'),
        |p| p.intent.actor = Actor::Observer,
    ] {
        let mut other = Pending::load(&path).unwrap();
        change(&mut other);
        assert_eq!(query(&e, &other), Err(Hold::Denied));
    }
    let mut conflict = Pending::load(&path).unwrap();
    let Action::Answer(_, choice) = &mut conflict.intent.action else {
        unreachable!()
    };
    *choice = Choice::Keep;
    assert_eq!(query(&e, &conflict), Err(Hold::Conflict));
    e.evidence.read = false;
    assert_eq!(projections(&e, &path), Err(Hold::Denied));
    assert_eq!(read(&e.db).unwrap(), before);
    assert_eq!(
        Pending::load(&f.dir.path().join("absent")),
        Err(Hold::Unknown)
    );
    fs::write(&path, b"{").unwrap();
    assert_eq!(Pending::load(&path), Err(Hold::Integrity));
}
