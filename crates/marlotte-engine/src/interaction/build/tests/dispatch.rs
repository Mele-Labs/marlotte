use super::*;

fn setup(dir: &Path, choice: usize) -> (Build, Target) {
    let mut w = Build::open_for_followup(dir, S, true, INPUT).unwrap();
    w.test_time = Some(100);
    w.dispatch(start()).unwrap();
    w.dispatch(approve('b', 1)).unwrap();
    let reply = w.dispatch(Request::Import(Box::new(external()))).unwrap();
    let f = reply.followup.unwrap();
    assert_eq!(f.phase, Phase::Available);
    assert!(!f.verified && f.target.is_none());
    (w, f.choices[choice].clone())
}
fn assign(t: &Target) -> Request {
    Request::Assign {
        scope: S.into(),
        id: "1".repeat(32),
        head: 3,
        target: t.clone(),
    }
}
fn grant(t: &Target, expires: i64) -> Request {
    Request::Grant {
        scope: S.into(),
        id: "2".repeat(32),
        head: 4,
        target: t.clone(),
        expires,
    }
}
fn release(t: &Target) -> Request {
    Request::Dispatch {
        scope: S.into(),
        id: "3".repeat(32),
        head: 5,
        target: t.clone(),
        grant_id: "2".repeat(32),
    }
}
fn revoke(t: &Target) -> Request {
    Request::Revoke {
        scope: S.into(),
        id: "4".repeat(32),
        head: 5,
        target: t.clone(),
        grant_id: "2".repeat(32),
    }
}
fn phase(w: &mut Build) -> Phase {
    w.dispatch(Request::Read {})
        .unwrap()
        .followup
        .unwrap()
        .phase
}
#[test]
fn exact_assignment_scoped_expiry_and_revocation() {
    let root = root();
    let dir = root.path().join("cases");
    let (mut w, t) = setup(&dir, 0);
    assert!(w.dispatch(grant(&t, 300)).is_err());
    for mutate in [
        (|t: &mut Target| t.worker.push('!')) as fn(&mut Target),
        |t| t.assignment.push('!'),
        |t| t.import_id.push('!'),
        |t| t.input_digest.clear(),
        |t| t.evidence_digest.clear(),
        |t| t.plan += 1,
        |t| t.generation += 1,
    ] {
        let mut bad = t.clone();
        mutate(&mut bad);
        assert_eq!(w.dispatch(assign(&bad)).unwrap_err(), Refusal::Scope);
    }
    let mut foreign = assign(&t);
    if let Request::Assign { scope, .. } = &mut foreign {
        *scope = "9".repeat(32)
    }
    assert_eq!(w.dispatch(foreign).unwrap_err(), Refusal::Scope);
    let assigned = w.dispatch(assign(&t)).unwrap();
    assert_eq!(assigned.followup.as_ref().unwrap().phase, Phase::Assigned);
    let other = assigned.followup.unwrap().choices[1].clone();
    assert_eq!(w.dispatch(assign(&other)).unwrap_err(), Refusal::Conflict);
    assert_eq!(w.dispatch(grant(&other, 150)).unwrap_err(), Refusal::Scope);
    assert!(w.dispatch(release(&t)).is_err());
    assert_eq!(w.dispatch(grant(&t, 100)).unwrap_err(), Refusal::Expired);
    assert_eq!(w.dispatch(grant(&t, 401)).unwrap_err(), Refusal::Invalid);
    w.dispatch(grant(&t, 400)).unwrap();
    assert_eq!(w.dispatch(grant(&t, 399)).unwrap_err(), Refusal::Conflict);
    let mut wrong = release(&t);
    if let Request::Dispatch { grant_id, .. } = &mut wrong {
        *grant_id = "8".repeat(32)
    }
    assert_eq!(w.dispatch(wrong).unwrap_err(), Refusal::Scope);
    assert_eq!(w.dispatch(release(&other)).unwrap_err(), Refusal::Scope);
    assert_eq!(w.calls, 0);
    w.dispatch(revoke(&t)).unwrap();
    assert_eq!(phase(&mut w), Phase::Revoked);
    assert!(w.dispatch(revoke(&t)).unwrap().replayed);
    assert!(w.dispatch(release(&t)).is_err());
    assert_eq!(w.calls, 0);
    drop(w);
    let mut restored = Build::open_for_followup(&dir, S, false, INPUT).unwrap();
    assert_eq!(phase(&mut restored), Phase::Revoked);
    assert!(restored.dispatch(release(&t)).is_err());
    assert_eq!(restored.calls, 0);
}
#[test]
fn expiration_is_exclusive_and_clock_regression_holds() {
    let root = root();
    let dir = root.path().join("clock");
    let (mut w, t) = setup(&dir, 1);
    w.dispatch(assign(&t)).unwrap();
    w.dispatch(grant(&t, 101)).unwrap();
    w.test_time = Some(101);
    assert_eq!(phase(&mut w), Phase::Expired);
    assert_eq!(w.dispatch(release(&t)).unwrap_err(), Refusal::Expired);
    assert_eq!(w.calls, 0);
    w.test_time = Some(99);
    assert_eq!(w.dispatch(release(&t)).unwrap_err(), Held);
    assert_eq!(w.calls, 0);
}
#[test]
fn start_cuts_never_run_on_reopen() {
    for before in [true, false] {
        let root = root();
        let dir = root.path().join("spent");
        let (mut w, t) = setup(&dir, 1);
        w.dispatch(assign(&t)).unwrap();
        w.dispatch(grant(&t, 300)).unwrap();
        w.stop_before_worker = before;
        w.stop_before_result = !before;
        assert_eq!(w.dispatch(release(&t)).unwrap_err(), Held);
        assert_eq!(w.calls, if before { 0 } else { 1 });
        drop(w);
        assert!(Build::open_for_review(&dir, S, false, INPUT).is_err());
        let bytes = fs::read(dir.join("seal")).unwrap();
        let mut w = Build::open_for_followup(&dir, S, false, INPUT).unwrap();
        assert_eq!(phase(&mut w), Phase::Unknown);
        let replay = w.dispatch(release(&t)).unwrap();
        assert_eq!(replay.state.head, 6);
        assert!(replay.replayed && replay.followup.unwrap().result.is_none());
        assert!(w.dispatch(revoke(&t)).is_err());
        let mut another = release(&t);
        if let Request::Dispatch { id, .. } = &mut another {
            *id = "5".repeat(32)
        }
        assert!(w.dispatch(another).is_err());
        assert_eq!(w.calls, 0);
        assert_eq!(bytes, fs::read(dir.join("seal")).unwrap());
        drop(w);
        if before && std::env::var_os("KEEP_BUILD_CUT").is_some() {
            println!("retained {}", root.keep().display());
        }
    }
}
#[test]
fn both_choices_finish_once_without_unblocking_work() {
    for choice in 0..2 {
        let root = root();
        let dir = root.path().join("done");
        let (mut w, t) = setup(&dir, choice);
        let before = w.load().unwrap();
        w.dispatch(assign(&t)).unwrap();
        w.dispatch(grant(&t, 300)).unwrap();
        assert!(Build::open_for_followup(&dir, S, false, INPUT).is_err());
        drop(w.dispatch(release(&t)).unwrap());
        assert_eq!(w.calls, 1);
        assert_eq!(phase(&mut w), Phase::Returned);
        let done = w.load().unwrap();
        assert!(!done.execution_granted);
        assert_eq!(done.state.steps, before.state.steps);
        assert_eq!(done.external, before.external);
        assert_eq!(done.state.head, 7);
        assert_eq!(done.state.receipts[6].id, done.state.receipts[5].id);
        assert!(w.dispatch(release(&t)).unwrap().replayed);
        assert_eq!(w.calls, 1);
        drop(w);
        let mut restored = Build::open_for_followup(&dir, S, false, INPUT).unwrap();
        for req in [assign(&t), grant(&t, 300), release(&t)] {
            let r = restored.dispatch(req).unwrap();
            assert!(r.replayed);
            let f = r.followup.unwrap();
            assert!(!f.verified && f.result == done.result);
        }
        assert_eq!(restored.calls, 0);
    }
}
