//! Offline A2 only. Exclusive single-threaded test custody, no real authority.
use marlotte_engine::{
    api::interaction::*,
    interaction::{Cut, Disposable, Effects, Evidence, Step, SyntheticCustody},
    ManualClock,
};
use marlotte_engine_client::interaction::{Conversation, Local};
use std::{fs, io::Write, path::PathBuf};
use tempfile::TempDir;
use time::OffsetDateTime;
use Fact::*;
const BODY: &str = "How can I tell two pages with the same title apart?";
fn origin() -> Origin {
    Origin {
        engine: "A".into(),
        history: "iris".into(),
        scope: "private".into(),
        actor: "owner".into(),
    }
}
fn message() -> Message {
    Message {
        intent: "I".into(),
        approval: "P".into(),
        source: "draft".into(),
        revision: "1".into(),
        body: BODY.into(),
        route: Route {
            recipient: "Codex".into(),
            account: "fiction".into(),
            payer: "included".into(),
            destination: "direct".into(),
            connection: "one".into(),
            generation: 7,
            model: "fixture".into(),
            context: "body".into(),
            epoch: 1,
            expires: 100,
            input_limit: 4096,
            final_only: false,
        },
    }
}
fn evidence() -> Evidence {
    Evidence {
        approved: message(),
        actual: message().route,
        read: true,
        submit: true,
        interrupt: true,
        bootstrap: true,
        eligible: true,
        host_owned: true,
        host_generation: 3,
        cost_enforced: true,
        reservation_intact: true,
        capacity_including_own: 2,
        valid_until: 200,
        reported_tokens: None,
    }
}

#[derive(Clone, Default)]
struct Counts {
    starts: Vec<Target>,
    writes: Vec<(Target, bool)>,
    stops: Vec<Target>,
}
impl Effects for Counts {
    fn launch(&mut self, t: &Target) -> Option<Target> {
        self.starts.push(t.clone());
        Some(t.clone())
    }
    fn write(&mut self, t: &Target, s: &str, partial: bool) -> Option<(Target, String)> {
        assert_eq!(s, BODY);
        self.writes.push((t.clone(), partial));
        (!partial).then(|| (t.clone(), s.to_owned()))
    }
    fn cancel(&mut self, t: &Target) {
        self.stops.push(t.clone())
    }
}
struct Rig {
    dir: TempDir,
    c: SyntheticCustody,
    clock: ManualClock,
    sink: Counts,
}
impl Rig {
    fn new() -> Self {
        Self {
            dir: tempfile::tempdir().unwrap(),
            c: SyntheticCustody::default(),
            clock: ManualClock::new(OffsetDateTime::UNIX_EPOCH),
            sink: Counts::default(),
        }
    }
    fn open(&mut self) -> Disposable<'_> {
        Disposable::open(
            &self.dir.path().join("engine"),
            origin(),
            &mut self.c,
            evidence(),
            &self.clock,
            &mut self.sink,
        )
        .unwrap()
    }
    fn local(&self) -> Disk {
        let d = Disk(self.dir.path().join("checkpoint"));
        d.write(&Checkpoint {
            origin: origin(),
            draft: BODY.into(),
            outbound: None,
            stop: None,
            head: 0,
            floor: 0,
            epoch: 1,
            denied_through: 0,
            closed: false,
            receipt: None,
            used: vec![],
        })
        .unwrap();
        d
    }
}
#[derive(Clone)]
struct Disk(PathBuf);
impl Disk {
    fn write(&self, c: &Checkpoint) -> Result<(), Hold> {
        let path = self.0.with_extension("next");
        let mut f = fs::File::create_new(&path).map_err(|_| Hold::Storage)?;
        f.write_all(&serde_json::to_vec(c).unwrap()).unwrap();
        f.sync_all().unwrap();
        fs::rename(path, &self.0).unwrap();
        Ok(())
    }
}
impl Local for Disk {
    fn load(&self) -> Result<Checkpoint, Hold> {
        serde_json::from_slice(&fs::read(&self.0).unwrap()).map_err(|_| Hold::Integrity)
    }
    fn save(&mut self, expected: &Checkpoint, next: &Checkpoint) -> Result<(), Hold> {
        // Exclusive application writer, synchronous fault injection.
        if self.load()? != *expected {
            return Err(Hold::Conflict);
        }
        self.write(next)
    }
}
fn op(e: &mut impl Port, o: Operation) -> Result<Projection, Hold> {
    let s = e.issue();
    e.exchange(&s, o)
}
fn observe(e: &mut impl Port) -> Result<Projection, Hold> {
    op(
        e,
        Operation::Observe {
            intent: "I".into(),
            stop: None,
        },
    )
}
fn turn(e: &mut impl Port) -> Turn {
    observe(e).unwrap().turn.unwrap()
}
fn admit(e: &mut impl Port) -> Target {
    op(e, Operation::Submit(message()))
        .unwrap()
        .turn
        .unwrap()
        .target
        .unwrap()
}
fn launch(e: &mut Disposable, t: &Target) {
    e.stage(t, Step::Claim).unwrap();
    e.stage(t, Step::Launch).unwrap()
}
fn start(e: &mut Disposable) -> Target {
    let t = admit(e);
    launch(e, &t);
    e.stage(&t, Step::Release).unwrap();
    t
}
fn stop(e: &mut impl Port, t: &Target, key: &str) -> Result<Projection, Hold> {
    op(
        e,
        Operation::Interrupt {
            intent: "I".into(),
            target: t.clone(),
            key: key.into(),
        },
    )
}
fn frames() -> [Fact; 4] {
    [Acknowledged, Started, Answer("result".into()), Completed]
}
fn complete(e: &mut Disposable, t: &Target) {
    for (i, f) in frames().into_iter().enumerate() {
        assert_eq!(e.ingest(t, i + 1, f), Ok(i + 1))
    }
}
fn reclaim() -> Step {
    Step::Reclaim {
        domain_closed: true,
        storage_closed: true,
        detached: true,
    }
}

struct Link<'a> {
    port: &'a mut dyn Port,
    disk: Disk,
    drop_command: bool,
    offline: bool,
    calls: [usize; 3],
    alter: fn(&mut Projection),
}
impl<'a> Link<'a> {
    fn new(port: &'a mut dyn Port, disk: &Disk) -> Self {
        Self {
            port,
            disk: disk.clone(),
            drop_command: false,
            offline: false,
            calls: [0; 3],
            alter: |_| {},
        }
    }
}
impl Port for Link<'_> {
    fn issue(&mut self) -> Stamp {
        self.port.issue()
    }
    fn current(&self, v: &Projection, key: &str) -> bool {
        self.port.current(v, key)
    }
    fn exchange(&mut self, s: &Stamp, o: Operation) -> Result<Projection, Hold> {
        let i = match &o {
            Operation::Submit(m) => {
                let c = self.disk.load()?;
                assert_eq!(c.outbound.as_ref(), Some(m));
                assert!(c.draft.is_empty());
                assert_eq!(c.used.len(), 1);
                0
            }
            Operation::Interrupt { key, .. } => {
                assert_eq!(self.disk.load()?.stop.as_ref(), Some(key));
                1
            }
            Operation::Observe { intent, .. } => {
                assert_eq!(intent, "I");
                2
            }
        };
        self.calls[i] += 1;
        if i == 2 && self.offline {
            return Err(Hold::Unknown);
        }
        if i != 2 && self.drop_command {
            return Err(Hold::Unknown);
        }
        let mut v = self.port.exchange(s, o)?;
        if i != 2 {
            return Err(Hold::Unknown);
        }
        (self.alter)(&mut v);
        Ok(v)
    }
}
#[test]
fn capture_failure_selection_duplicate_refusal_and_revision() {
    let mut rig = Rig::new();
    let d = rig.local();
    let mut e = rig.open();
    let mut c = Conversation::reopen(d.clone(), &mut e).unwrap();
    let mut link = Link::new(&mut e, &d);
    assert_eq!(BODY.len(), 51);
    for body in ["  ".into(), "é".repeat(2049)] {
        c.edit(body.clone()).unwrap();
        assert_eq!(
            c.send(
                &mut link,
                Message {
                    body: body.clone(),
                    ..message()
                }
            ),
            Err(Hold::Invalid)
        );
        assert_eq!(c.draft(), body)
    }
    c.edit(BODY.into()).unwrap();
    let mut lower = message();
    lower.route.input_limit = 50;
    assert_eq!(c.send(&mut link, lower), Err(Hold::Invalid));
    assert_eq!(
        c.send(
            &mut link,
            Message {
                body: BODY[0..3].into(),
                ..message()
            }
        ),
        Err(Hold::Invalid)
    );
    fs::create_dir(d.0.with_extension("next")).unwrap();
    assert_eq!(c.send(&mut link, message()), Err(Hold::Storage));
    assert_eq!(link.calls, [0; 3]);
    assert_eq!(c.draft(), BODY);
    assert_eq!(c.entry_count(), 0);
    fs::remove_dir(d.0.with_extension("next")).unwrap();
    drop(link);
    e.evidence.eligible = false;
    let mut link = Link::new(&mut e, &d);
    link.offline = true;
    assert_eq!(c.send(&mut link, message()), Err(Hold::Unknown));
    assert_eq!(c.entry_count(), 1);
    assert_eq!(c.send(&mut link, message()), Err(Hold::Busy));
    c.edit("later".into()).unwrap();
    link.offline = false;
    c.resume(&mut link).unwrap();
    assert_eq!(link.calls, [1, 0, 2]);
    assert_eq!(c.refused_body(), Some(BODY));
    assert_eq!(c.draft(), "later");
    drop(link);
    let revised = Message {
        intent: "J".into(),
        approval: "P2".into(),
        revision: "2".into(),
        body: "later".into(),
        ..message()
    };
    e.evidence.eligible = true;
    e.evidence.approved = revised.clone();
    c.send(&mut e, revised).unwrap();
    assert!(c.turn().unwrap().has(Admitted));
}
#[test]
fn uncertain_before_first_delivery_never_retries() {
    let mut rig = Rig::new();
    let d = rig.local();
    let mut e = rig.open();
    let mut l = Link::new(&mut e, &d);
    l.drop_command = true;
    let mut c = Conversation::reopen(d.clone(), &mut l).unwrap();
    assert_eq!(c.send(&mut l, message()), Err(Hold::Unknown));
    drop(c);
    let mut c = Conversation::reopen(d.clone(), &mut l).unwrap();
    assert!(c.turn().is_none());
    assert_eq!(c.problem(), Some(Hold::Unknown));
    assert_eq!(l.calls, [1, 0, 2]);
    drop(l);
    admit(&mut e);
    c.resume(&mut e).unwrap();
    assert_eq!(c.entry_count(), 1);
}
fn once(s: &Counts, t: &Target) -> bool {
    s.starts == [t.clone()] && s.writes == [(t.clone(), false)]
}
fn proved(v: &Projection) -> bool {
    v.turn
        .as_ref()
        .is_some_and(|t| t.answer() == Some("result"))
}
#[test]
fn cold_reopen_ordered_coverage_and_false_success_controls() {
    let mut r = Rig::new();
    let d = r.local();
    let mut e = r.open();
    let mut c = Conversation::reopen(d.clone(), &mut e).unwrap();
    let mut l = Link::new(&mut e, &d);
    l.offline = true;
    assert_eq!(c.send(&mut l, message()), Err(Hold::Unknown));
    assert_eq!(l.calls, [1, 0, 1]);
    c.edit("D2".into()).unwrap();
    drop(c);
    drop(l);
    let first = turn(&mut e);
    let t = first.target.clone().unwrap();
    assert_eq!(first.facts, [Admitted]);
    e.stage(&t, Step::Claim).unwrap();
    assert!(e.stage(&t, Step::Claim).is_err());
    e.stage(&t, Step::Launch).unwrap();
    assert!(e.stage(&t, Step::Launch).is_err());
    assert!(!turn(&mut e).has(Exposed));
    e.stage(&t, Step::Release).unwrap();
    assert!(e.stage(&t, Step::Release).is_err());
    drop(e);
    assert!(fs::metadata(r.dir.path().join("engine")).unwrap().len() > 0);
    let mut e = r.open();
    let mut c = Conversation::reopen(d.clone(), &mut e).unwrap();
    assert_eq!(c.turn().unwrap().receipt, first.receipt);
    c.expand(true);
    let mut prefix = 0;
    let mut seen = vec![];
    for i in [1, 1, 3, 2, 3, 4] {
        match e.ingest(&t, i, frames()[i - 1].clone()) {
            Ok(n) => prefix = n,
            Err(h) => assert_eq!(h, Hold::Unknown),
        }
        seen.push(prefix);
        c.resume(&mut e).unwrap();
        let tr = c.turn().unwrap();
        assert_eq!(tr.answer().is_some(), i == 4);
        if prefix == 1 {
            assert_eq!(tr.activity(), Some(&Acknowledged));
            assert!(!tr.has(Started))
        }
        if prefix == 2 {
            assert_eq!(tr.activity(), Some(&Started));
            assert!(!proved(&observe(&mut e).unwrap()))
        }
        assert_eq!(c.history(), Some(tr.facts.as_slice()))
    }
    assert_eq!(seen, [1, 1, 1, 2, 3, 4]);
    assert_eq!(c.draft(), "D2");
    let mut v = observe(&mut e).unwrap();
    assert!(proved(&v));
    v.turn = None;
    assert!(!proved(&v));
    let mut l = Link::new(&mut e, &d);
    for _ in 0..2 {
        c.resume(&mut l).unwrap()
    }
    assert_eq!(l.calls, [0, 0, 2]);
    assert_eq!(c.entry_count(), 1);
    drop(l);
    drop(e);
    let mut e = r.open();
    let c = Conversation::reopen(d, &mut e).unwrap();
    assert_eq!(c.turn().unwrap().answer(), Some("result"));
    drop(e);
    assert!(once(&r.sink, &t));
    let mut bad = r.sink.clone();
    bad.writes.push((t.clone(), false));
    assert!(!once(&bad, &t));
    println!("capture 1 -> admission 1 -> lost receipt -> claim 1 -> launch {} -> release {} -> reopen -> sealed prefix {seen:?} -> single answer, D2 preserved",r.sink.starts.len(),r.sink.writes.len())
}
#[test]
fn authenticated_lookup_duplicate_changed_bytes_spent_approval_and_audit() {
    let mut r = Rig::new();
    let mut e = r.open();
    let t = admit(&mut e);
    let v = observe(&mut e).unwrap();
    assert_eq!(admit(&mut e), t);
    assert_eq!(observe(&mut e).unwrap().head, v.head);
    let mut changed = message();
    changed.body.pop();
    changed.body.push('!');
    assert_eq!(op(&mut e, Operation::Submit(changed)), Err(Hold::Conflict));
    assert_eq!(turn(&mut e).receipt, v.turn.unwrap().receipt);
    let s = e.issue();
    assert!(e.exchange(&s, Operation::Submit(message())).is_ok());
    assert_eq!(
        e.exchange(&s, Operation::Submit(message())),
        Err(Hold::Denied)
    );
    launch(&mut e, &t);
    e.stage(&t, Step::Release).unwrap();
    complete(&mut e, &t);
    e.stage(&t, Step::Exit).unwrap();
    e.stage(&t, reclaim()).unwrap();
    let next = Message {
        intent: "J".into(),
        ..message()
    };
    e.evidence.approved = next.clone();
    assert!(op(&mut e, Operation::Submit(next))
        .unwrap()
        .turn
        .unwrap()
        .has(Refused));
    e.evidence.submit = false;
    assert_eq!(op(&mut e, Operation::Submit(message())), Err(Hold::Denied));
    e.evidence.interrupt = false;
    assert_eq!(stop(&mut e, &t, "S"), Err(Hold::Denied));
    e.revoke().unwrap();
    for intent in ["I", "absent", ""] {
        assert_eq!(
            op(
                &mut e,
                Operation::Observe {
                    intent: intent.into(),
                    stop: None
                }
            ),
            Err(Hold::Denied)
        )
    }
    e.cut = Cut::Audit;
    assert_eq!(observe(&mut e), Err(Hold::Storage));
    e.cut = Cut::None;
    assert_eq!(observe(&mut e), Err(Hold::Integrity));
}
#[test]
fn cuts_and_reopening_never_recreate_authority() {
    for cut in [Cut::Prepared, Cut::Committed, Cut::Sealed] {
        let mut r = Rig::new();
        let mut e = r.open();
        e.cut = cut;
        assert_eq!(op(&mut e, Operation::Submit(message())), Err(Hold::Unknown));
        drop(e);
        let opened = Disposable::open(
            &r.dir.path().join("engine"),
            origin(),
            &mut r.c,
            evidence(),
            &r.clock,
            &mut r.sink,
        );
        if cut == Cut::Prepared {
            assert!(matches!(opened, Err(Hold::Integrity)));
            continue;
        }
        let mut e = opened.unwrap();
        let t = turn(&mut e).target.unwrap();
        assert_eq!(admit(&mut e), t);
        assert!(e.stage(&t, Step::Claim).is_err());
    }
    for cut in [
        Cut::Committed,
        Cut::Sealed,
        Cut::BeforeWrite,
        Cut::PartialWrite,
        Cut::AfterWrite,
    ] {
        let mut r = Rig::new();
        let mut e = r.open();
        let t = admit(&mut e);
        launch(&mut e, &t);
        e.cut = cut;
        assert_eq!(e.stage(&t, Step::Release), Err(Hold::Unknown));
        drop(e);
        let mut e = r.open();
        let tr = turn(&mut e);
        assert!(tr.has(Exposed) && !tr.has(Sent) && !tr.resolved());
        assert!(e.stage(&t, Step::Release).is_err());
        drop(e);
        assert_eq!(
            r.sink.writes.len(),
            usize::from(matches!(cut, Cut::PartialWrite | Cut::AfterWrite))
        );
        if let Some((_, partial)) = r.sink.writes.first() {
            assert_eq!(*partial, cut == Cut::PartialWrite)
        }
        println!(
            "release cut {cut:?} -> possible exposure, callbacks {}, no retry",
            r.sink.writes.len()
        )
    }
    let mut r = Rig::new();
    let mut e = r.open();
    let t = admit(&mut e);
    e.cut = Cut::Sealed;
    assert_eq!(e.stage(&t, Step::Claim), Err(Hold::Unknown));
    e.cut = Cut::None;
    assert!(e.stage(&t, Step::Launch).is_err());
    drop(e);
    let mut e = r.open();
    assert!(e.stage(&t, Step::Launch).is_err());
    drop(e);
    assert!(r.sink.starts.is_empty())
}
#[test]
fn b_admission_and_final_fence() {
    for change in 0..14 {
        for late in [false, true] {
            let mut r = Rig::new();
            let mut e = r.open();
            let target = late.then(|| {
                let t = admit(&mut e);
                launch(&mut e, &t);
                t
            });
            let a = &mut e.evidence;
            match change {
                0 => a.actual.destination.push('x'),
                1 => a.actual.account.push('x'),
                2 => a.actual.payer.push('x'),
                3 => a.actual.context = "history".into(),
                4 => a.actual.recipient = "other".into(),
                5 => a.bootstrap = false,
                6 => {
                    a.reported_tokens = Some(0);
                    a.cost_enforced = false
                }
                7 => a.valid_until = 0,
                8 => a.capacity_including_own = 1,
                9 => a.reservation_intact = false,
                10 => a.actual.generation += 1,
                11 => a.host_generation = 0,
                12 => a.actual.final_only = true,
                _ => a.eligible = false,
            }
            if let Some(t) = target {
                assert!(e.stage(&t, Step::Release).is_err());
                e.evidence = evidence();
                assert!(e.stage(&t, Step::Release).is_err())
            } else {
                let result = op(&mut e, Operation::Submit(message()));
                if change == 7 {
                    assert_eq!(result, Err(Hold::Denied))
                } else {
                    assert!(result.unwrap().turn.unwrap().has(Refused))
                }
            }
            drop(e);
            assert!(r.sink.writes.is_empty())
        }
    }
    let mut r = Rig::new();
    r.clock
        .set(OffsetDateTime::from_unix_timestamp(100).unwrap());
    assert!(op(&mut r.open(), Operation::Submit(message()))
        .unwrap()
        .turn
        .unwrap()
        .has(Refused));
}
#[test]
fn ordered_text_final_only_and_conflicting_evidence() {
    let mut r = Rig::new();
    let mut e = r.open();
    let t = start(&mut e);
    assert!(e.ingest(&t, 1, Answer("result".into())).is_err());
    assert!(turn(&mut e).disputed);
    for mismatch in [false, true] {
        let mut r = Rig::new();
        let mut e = r.open();
        let t = start(&mut e);
        for (n, f) in [
            Acknowledged,
            Started,
            Text("res".into()),
            Text("ult".into()),
        ]
        .into_iter()
        .enumerate()
        {
            e.ingest(&t, n + 1, f).unwrap();
        }
        assert!(!turn(&mut e).resolved());
        if mismatch {
            assert!(e.ingest(&t, 5, Answer("other".into())).is_err());
            continue;
        }
        e.ingest(&t, 5, Answer("result".into())).unwrap();
        assert!(turn(&mut e).answer().is_none());
        e.ingest(&t, 6, Completed).unwrap();
        assert_eq!(e.ingest(&t, 6, Completed), Ok(6));
        assert_eq!(e.ingest(&t, 6, Failed), Err(Hold::Integrity));
        drop(e);
        let tr = turn(&mut r.open());
        assert!(tr.disputed && tr.has(Started) && tr.answer().is_none());
    }
    let mut r = Rig::new();
    let mut e = r.open();
    let mut m = message();
    m.route.final_only = true;
    e.evidence.approved = m.clone();
    e.evidence.actual = m.route.clone();
    let t = op(&mut e, Operation::Submit(m))
        .unwrap()
        .turn
        .unwrap()
        .target
        .unwrap();
    launch(&mut e, &t);
    e.stage(&t, Step::Release).unwrap();
    e.ingest(&t, 1, Answer("result".into())).unwrap();
    assert!(!turn(&mut e).resolved());
    e.ingest(&t, 2, Completed).unwrap();
    let tr = turn(&mut e);
    assert_eq!(tr.answer(), Some("result"));
    assert!(!tr.has(Started) && !tr.facts.iter().any(|f| matches!(f, Usage(_))))
}
#[test]
fn stop_wins_or_revocation_wins_at_stalled_claim_and_before_release() {
    for launched in [false, true] {
        for revoked in [false, true] {
            let mut r = Rig::new();
            let d = r.local();
            let mut e = r.open();
            let mut c = Conversation::reopen(d.clone(), &mut e).unwrap();
            c.send(&mut e, message()).unwrap();
            let t = c.turn().unwrap().target.clone().unwrap();
            e.stage(&t, Step::Claim).unwrap();
            if launched {
                e.stage(&t, Step::Launch).unwrap()
            }
            if revoked {
                e.revoke().unwrap();
                e.evidence.read = true;
                e.evidence.actual.epoch += 1
            } else {
                let mut l = Link::new(&mut e, &d);
                l.offline = true;
                assert_eq!(c.interrupt(&mut l, "S".into()), Err(Hold::Unknown));
                assert!(c.stop_unknown() && c.turn().unwrap().has(Admitted));
                assert_eq!(l.calls, [0, 1, 1]);
                drop(l);
                drop(c);
                let c = Conversation::reopen(d, &mut e).unwrap();
                assert!(!c.stop_unknown());
                stop(&mut e, &t, "S").unwrap();
            }
            stop(&mut e, &t, "S2").unwrap();
            assert!(e.stage(&t, Step::Launch).is_err());
            assert!(e.stage(&t, Step::Release).is_err());
            assert!(turn(&mut e).has(Blocked));
            drop(e);
            assert_eq!(r.sink.starts.len(), usize::from(launched));
            assert_eq!(r.sink.stops.len(), usize::from(launched));
            assert!(r.sink.writes.is_empty())
        }
    }
}
#[test]
fn remote_stop_evidence_and_supervisor_loss() {
    for outcome in [Stopped, StopFailed] {
        let mut r = Rig::new();
        let mut e = r.open();
        let t = start(&mut e);
        stop(&mut e, &t, "S").unwrap();
        e.ingest(&t, 1, StopAcknowledged).unwrap();
        assert!(!turn(&mut e).resolved());
        e.ingest(&t, 2, outcome.clone()).unwrap();
        assert_eq!(turn(&mut e).resolved(), outcome == Stopped);
        assert!(!turn(&mut e).has(Exited))
    }
    let mut r = Rig::new();
    let mut e = r.open();
    let t = start(&mut e);
    e.ingest(&t, 1, Acknowledged).unwrap();
    e.ingest(&t, 2, Started).unwrap();
    e.stage(&t, Step::Lost).unwrap();
    e.evidence.host_owned = false;
    assert!(e.stage(&t, Step::Exit).is_err());
    assert!(e.stage(&t, reclaim()).is_err());
    assert!(turn(&mut e).has(Started));
    assert!(!turn(&mut e).resolved());
}
fn safe_release(t: &Turn, helper_alive: bool) -> bool {
    !t.has(Reclaimed) || (t.has(Exited) && !helper_alive)
}
#[test]
fn late_result_and_same_generation_reassignment() {
    let mut r = Rig::new();
    let d = r.local();
    let mut e = r.open();
    let mut c = Conversation::reopen(d, &mut e).unwrap();
    c.send(&mut e, message()).unwrap();
    c.edit("later".into()).unwrap();
    let t = c.turn().unwrap().target.clone().unwrap();
    launch(&mut e, &t);
    e.stage(&t, Step::Release).unwrap();
    c.interrupt(&mut e, "S".into()).unwrap();
    stop(&mut e, &t, "S2").unwrap();
    e.stage(&t, Step::Exit).unwrap();
    let mut bad = turn(&mut e);
    assert!(bad.has(StopRequested) && !bad.resolved() && safe_release(&bad, true));
    bad.facts.push(Reclaimed);
    assert!(!safe_release(&bad, true));
    for (domain_closed, storage_closed, detached) in [
        (false, true, true),
        (true, false, true),
        (true, true, false),
    ] {
        assert!(e
            .stage(
                &t,
                Step::Reclaim {
                    domain_closed,
                    storage_closed,
                    detached
                }
            )
            .is_err())
    }
    complete(&mut e, &t);
    assert_eq!(e.ingest(&t, 4, Completed), Ok(4));
    c.resume(&mut e).unwrap();
    assert_eq!(c.draft(), "later");
    assert_eq!(c.turn().unwrap().answer(), Some("result"));
    assert!(c.turn().unwrap().has(StopRequested));
    assert_eq!(c.entry_count(), 1);
    let mut next = Message {
        intent: "J".into(),
        approval: "P2".into(),
        ..message()
    };
    e.evidence.approved = next.clone();
    assert!(op(&mut e, Operation::Submit(next.clone()))
        .unwrap()
        .turn
        .unwrap()
        .has(Refused));
    e.stage(&t, reclaim()).unwrap();
    assert!(safe_release(&turn(&mut e), false));
    next.intent = "K".into();
    next.approval = "P3".into();
    e.evidence.approved = next.clone();
    let t2 = op(&mut e, Operation::Submit(next))
        .unwrap()
        .turn
        .unwrap()
        .target
        .unwrap();
    assert_ne!(t.assignment, t2.assignment);
    assert_eq!(t.generation, t2.generation);
    launch(&mut e, &t2);
    assert_eq!(
        stop(&mut e, &t, "delayed")
            .unwrap()
            .turn
            .unwrap()
            .stops
            .last()
            .unwrap()
            .outcome,
        StopDecision::TooLate
    );
    assert_eq!(
        op(
            &mut e,
            Operation::Interrupt {
                intent: "K".into(),
                target: t2.clone(),
                key: "S".into()
            }
        ),
        Err(Hold::Conflict)
    );
    assert!(e.ingest(&t, 5, Failed).is_err());
    e.stage(&t2, Step::Release).unwrap();
    complete(&mut e, &t2);
    assert!(op(
        &mut e,
        Operation::Interrupt {
            intent: "K".into(),
            target: t2,
            key: "late".into()
        }
    )
    .unwrap()
    .turn
    .unwrap()
    .has(TooLate));
    drop(e);
    assert_eq!(r.sink.stops, [t]);
    assert_eq!(r.sink.writes.len(), 2);
    println!("release -> stop x2 -> exit with helper held -> late answer -> cleanup -> same generation, distinct assignment, one cancellation")
}
#[test]
fn delayed_projections_authority_floors_and_stale_client() {
    let mut r = Rig::new();
    let d = r.local();
    let mut e = r.open();
    let mut c = Conversation::reopen(d.clone(), &mut e).unwrap();
    c.send(&mut e, message()).unwrap();
    let t = c.turn().unwrap().target.clone().unwrap();
    launch(&mut e, &t);
    e.stage(&t, Step::Release).unwrap();
    c.resume(&mut e).unwrap();
    c.expand(true);
    c.edit("D2".into()).unwrap();
    let mut older = Conversation::reopen(d.clone(), &mut e).unwrap();
    e.ingest(&t, 1, Acknowledged).unwrap();
    e.ingest(&t, 2, Started).unwrap();
    let late = observe(&mut e).unwrap();
    assert_eq!(late.head, 8);
    assert!(e.current(&late, "I"));
    e.ingest(&t, 3, Answer("result".into())).unwrap();
    e.ingest(&t, 4, Completed).unwrap();
    assert!(!e.current(&late, "I"));
    let pending = observe(&mut e).unwrap();
    assert_eq!(pending.head, 10);
    assert!(c.history().is_some());
    e.revoke().unwrap();
    assert!(!e.current(&pending, "I"));
    assert_eq!(c.resume(&mut e), Err(Hold::Denied));
    assert!(c.history().is_none() && c.turn().is_none());
    let checkpoint = d.load().unwrap();
    assert_eq!((checkpoint.floor, checkpoint.denied_through), (6, 0));
    c.invalidate(10, 1).unwrap();
    assert_eq!(older.edit("stale".into()), Err(Hold::Conflict));
    assert_eq!(d.load().unwrap().head, 6);
    drop(c);
    drop(e);
    let mut e = r.open();
    let mut c = Conversation::reopen(d.clone(), &mut e).unwrap();
    assert!(c.turn().is_none());
    assert_eq!(c.draft(), "D2");
    e.evidence.actual.epoch = 2;
    let mut l = Link::new(&mut e, &d);
    let changes: [fn(&mut Projection); 6] = [
        |v| v.head = 3,
        |v| v.stamp.nonce.clear(),
        |v| v.stamp.origin.history.push('x'),
        |v| v.turn = None,
        |v| v.turn.as_mut().unwrap().receipt.push('x'),
        |v| v.turn.as_mut().unwrap().facts.clear(),
    ];
    for alter in changes {
        l.alter = alter;
        assert_eq!(c.resume(&mut l), Err(Hold::Integrity));
        assert!(c.turn().is_none())
    }
    drop(l);
    c.resume(&mut e).unwrap();
    assert_eq!(c.turn().unwrap().answer(), Some("result"));
    assert!(c.history().is_none());
    assert_eq!(d.load().unwrap().head, 11);
    assert_eq!(c.draft(), "D2");
    c.invalidate(12, 1).unwrap();
    drop(c);
    e.evidence.actual.epoch = 3;
    let c = Conversation::reopen(d.clone(), &mut e).unwrap();
    assert!(c.turn().is_none());
    let saved = d.load().unwrap();
    assert_eq!((saved.floor, saved.head), (12, 11));
    println!("head 8 delayed, boundary 10 held, restored through 11, floor 12 prevents stale installation")
}

#[test]
fn six_substitutions_plus_equal_content_on_real_disposable_stores() {
    // A2 analogues. Equal or advanced interaction heads, same trusted origin
    // labels. Fork after sealing two shared decisions, then replace the file.
    for (name, left, right, past, fork) in [
        ("A-B-equal", "fern", "mint", false, false),
        ("B-A-equal", "mint", "fern", false, false),
        ("A-B-past", "fern", "mint", true, false),
        ("B-A-past", "mint", "fern", true, false),
        ("fork-equal", "plum", "oak", false, true),
        ("fork-past", "plum", "oak", true, true),
        ("same-content", "same", "same", false, false),
    ] {
        let mut a = Rig::new();
        let mut b = Rig::new();
        let pa = a.dir.path().join("engine");
        let pb = b.dir.path().join("engine");
        let refused = |r: &mut Rig, key: &str, body: &str| {
            let mut e = r.open();
            e.evidence.eligible = false;
            let v = op(
                &mut e,
                Operation::Submit(Message {
                    intent: key.into(),
                    body: body.into(),
                    ..message()
                }),
            )
            .unwrap();
            assert!(v.turn.as_ref().unwrap().has(Refused));
            v
        };
        refused(&mut a, "1", "iris");
        if fork {
            refused(&mut a, "2", "fern");
            fs::copy(&pa, &pb).unwrap();
            b.c = a.c.fork_refusals().unwrap();
        } else {
            refused(&mut b, "1", "iris");
        }
        let va = refused(&mut a, "I", left);
        let vb = refused(&mut b, "I", right);
        assert_eq!(va.head, vb.head);
        assert_ne!(va.turn.unwrap().receipt, vb.turn.unwrap().receipt);
        if past {
            assert!(refused(&mut b, "suffix", "more").head > va.head)
        }
        fs::copy(&pb, &pa).unwrap();
        assert!(matches!(
            Disposable::open(&pa, origin(), &mut a.c, evidence(), &a.clock, &mut a.sink),
            Err(Hold::Integrity)
        ));
        println!(
            "{name}: substituted SQLite rejected at trusted head {}",
            va.head
        )
    }
    let mut r = Rig::new();
    admit(&mut r.open());
    r.c.known_restore();
    assert!(matches!(
        Disposable::open(
            &r.dir.path().join("engine"),
            origin(),
            &mut r.c,
            evidence(),
            &r.clock,
            &mut r.sink
        ),
        Err(Hold::Integrity)
    ));
}

// Only the bounded offline runner provisions these examples and independent witness.
#[allow(unexpected_cfgs)]
mod supervised {
    #[cfg(c3_host)]
    mod process {
        use super::super::*;
        use std::{
            fs::File,
            io::{BufRead, BufReader, Read},
            os::unix::{
                fs::{MetadataExt, PermissionsExt},
                net::UnixStream,
                process::CommandExt,
            },
            process::{Child, Command, Stdio},
            thread,
            time::{Duration, Instant},
        };

        fn fresh() -> String {
            let mut b = [0; 16];
            File::open("/dev/urandom")
                .unwrap()
                .read_exact(&mut b)
                .unwrap();
            format!("{:032x}", u128::from_ne_bytes(b))
        }

        fn binding(key: &str, t: &Target) -> String {
            format!(
                "{} {}",
                key,
                serde_json::json!([
                    t.assignment,
                    t.attempt,
                    t.dispatch,
                    t.host_generation,
                    t.generation
                ])
            )
        }

        fn wait_for(mut ready: impl FnMut() -> bool) {
            let end = Instant::now() + Duration::from_secs(7);
            while !ready() {
                assert!(Instant::now() < end, "witness deadline");
                thread::sleep(Duration::from_millis(10));
            }
        }

        fn reply(stream: &mut BufReader<UnixStream>) -> Option<String> {
            let mut line = String::new();
            stream.take(512).read_line(&mut line).ok()?;
            line.strip_suffix('\n').map(str::to_owned)
        }

        struct Link {
            socket: BufReader<UnixStream>,
            nonce: String,
            seq: u32,
        }

        impl Link {
            fn call(&mut self, op: &str) -> Option<String> {
                self.seq += 1;
                let tag = format!("{} {} ", self.nonce, self.seq);
                writeln!(self.socket.get_mut(), "{tag}{op}").ok()?;
                reply(&mut self.socket)?
                    .strip_prefix(&tag)
                    .map(str::to_owned)
            }
        }

        struct Adapter {
            case: &'static str,
            dir: PathBuf,
            key: String,
            target: Option<Target>,
            host: Option<Child>,
            link: Option<Link>,
            cancels: usize,
            waited: bool,
        }

        impl Adapter {
            fn new(case: &'static str) -> Self {
                let dir = PathBuf::from(std::env::var_os("C3_ROOT").unwrap()).join(case);
                fs::create_dir(&dir).unwrap();
                fs::create_dir(dir.join("empty")).unwrap();
                fs::create_dir(dir.join("evidence")).unwrap();
                Self {
                    case,
                    dir,
                    key: fresh(),
                    target: None,
                    host: None,
                    link: None,
                    cancels: 0,
                    waited: false,
                }
            }
            fn connect(&self, t: &Target) -> Option<Link> {
                let path = self.dir.join("control.sock");
                let socket = UnixStream::connect(&path).unwrap();
                socket
                    .set_read_timeout(Some(Duration::from_secs(10)))
                    .unwrap();
                socket
                    .set_write_timeout(Some(Duration::from_secs(2)))
                    .unwrap();
                let mut socket = BufReader::new(socket);
                let nonce = fresh();
                let hello = format!("{} {}", nonce, binding(&self.key, t));
                writeln!(socket.get_mut(), "{hello}").unwrap();
                let ack = reply(&mut socket).unwrap();
                if ack == "denied" {
                    return None;
                }
                assert_eq!(ack, format!("bound {hello}"));
                Some(Link {
                    socket,
                    nonce,
                    seq: 0,
                })
            }

            fn call(&mut self, op: &str) -> String {
                self.link
                    .as_mut()
                    .unwrap()
                    .call(op)
                    .expect("control evidence")
            }

            fn reattach(&mut self, t: &Target) {
                self.link.take();
                let mut stale = t.clone();
                stale.host_generation += 1;
                assert!(self.connect(&stale).is_none());
                let mut other = t.clone();
                other.assignment.push('x');
                assert!(self.connect(&other).is_none());
                self.link = Some(self.connect(t).unwrap());
                assert_eq!(self.call("launch"), "held");
            }

            fn finish(&mut self, code: i32) {
                assert_eq!(self.call("finish"), format!("waited {code}"));
                self.waited = true;
            }

            fn closed(&self) -> bool {
                self.waited
                    && self.host.is_none()
                    && self.link.is_none()
                    && !self.dir.join("control.sock").exists()
                    && !self.dir.join("host.lock").exists()
                    && !self.dir.join("empty").exists()
            }

            fn shutdown(&mut self) {
                let path = self.dir.join("host.lock");
                let lock = File::options().read(true).write(true).open(&path).unwrap();
                assert!(matches!(
                    lock.try_lock(),
                    Err(std::fs::TryLockError::WouldBlock)
                ));
                assert_eq!(self.call("shutdown"), "closed");
                self.link.take();
                assert!(self.host.take().unwrap().wait().unwrap().success());
                lock.try_lock().unwrap();
                assert_eq!(
                    lock.metadata().unwrap().ino(),
                    path.symlink_metadata().unwrap().ino()
                );
                assert!(!self.dir.join("control.sock").exists());
                drop(lock);
                fs::remove_file(path).unwrap();
                fs::remove_dir(self.dir.join("empty")).unwrap();
                File::create_new(self.dir.join("done")).unwrap();
                wait_for(|| self.dir.join("checked").exists());
            }
        }

        impl Effects for Adapter {
            fn launch(&mut self, t: &Target) -> Option<Target> {
                assert!(self.target.replace(t.clone()).is_none());
                let exe = std::env::var_os("C3_HOST").unwrap();
                let mut child = Command::new(exe)
                    .env_clear()
                    .env("C3_CASE", self.case)
                    .current_dir(&self.dir)
                    .process_group(0)
                    .stdin(Stdio::piped())
                    .stdout(Stdio::null())
                    .stderr(Stdio::null())
                    .spawn()
                    .unwrap();
                let mut bootstrap = child.stdin.take().unwrap();
                let pid = child.id();
                self.host = Some(child);
                File::create_new(self.dir.join(format!("host.{pid}"))).unwrap();
                wait_for(|| self.dir.join("registered").exists());
                writeln!(bootstrap, "{}", binding(&self.key, t)).unwrap();
                drop(bootstrap);
                let path = self.dir.join("control.sock");
                wait_for(|| {
                    path.metadata()
                        .is_ok_and(|m| m.permissions().mode() & 0o777 == 0o600)
                });
                wait_for(|| self.dir.join("socket_checked").exists());
                self.link = Some(self.connect(t).unwrap());
                let result = self.link.as_mut()?.call("launch");
                match self.case {
                    "failed_spawn" => assert_eq!(result.as_deref(), Some("no-child")),
                    "lost_launch" => assert!(result.is_none()),
                    _ => assert_eq!(result.as_deref(), Some("ready")),
                }
                (result.as_deref() == Some("ready")).then(|| t.clone())
            }

            fn write(&mut self, t: &Target, body: &str, partial: bool) -> Option<(Target, String)> {
                assert_eq!(self.target.as_ref(), Some(t));
                assert_eq!(body, BODY);
                assert_eq!(partial, self.case == "partial_write");
                let result = self.link.as_mut()?.call(&format!("write {body}"));
                match self.case {
                    "partial_write" => assert_eq!(result.as_deref(), Some("short")),
                    "lost_write" => assert!(result.is_none()),
                    _ => assert_eq!(result, Some(format!("written {body}"))),
                }
                Some((t.clone(), result?.strip_prefix("written ")?.to_owned()))
            }

            fn cancel(&mut self, t: &Target) {
                assert_eq!(self.target.as_ref(), Some(t));
                self.cancels += 1;
                assert_eq!(self.call("cancel"), "waited 0");
                self.waited = true;
            }
        }

        fn open<'a>(r: &'a mut Rig, a: &'a mut Adapter) -> Disposable<'a> {
            Disposable::open(
                &r.dir.path().join("engine"),
                origin(),
                &mut r.c,
                evidence(),
                &r.clock,
                a,
            )
            .unwrap()
        }

        fn check_unknown(tr: &Turn, launch: bool) -> bool {
            tr.has(LaunchConsumed)
                && tr.has(Launched) == launch
                && tr.has(Exposed) == launch
                && !tr.has(Sent)
                && !tr.has(Exited)
                && !tr.has(Reclaimed)
                && !tr.resolved()
        }

        fn uncertain(case: &'static str, launched: bool) {
            let mut rig = Rig::new();
            let mut a = Adapter::new(case);
            let mut e = open(&mut rig, &mut a);
            let t = admit(&mut e);
            e.stage(&t, Step::Claim).unwrap();
            if launched {
                e.stage(&t, Step::Launch).unwrap();
                if case == "partial_write" {
                    e.cut = Cut::PartialWrite;
                }
                assert_eq!(e.stage(&t, Step::Release), Err(Hold::Unknown));
            } else {
                assert_eq!(e.stage(&t, Step::Launch), Err(Hold::Unknown));
            }
            drop(e);
            a.reattach(&t);
            if case != "failed_spawn" {
                a.finish(if case == "partial_write" { 3 } else { 0 });
                assert_eq!(a.call("status"), "0 0 false 0");
            }
            let mut e = open(&mut rig, &mut a);
            assert_eq!(admit(&mut e), t);
            assert!(e.stage(&t, Step::Launch).is_err());
            assert!(e.stage(&t, Step::Release).is_err());
            let mut tr = turn(&mut e);
            assert!(check_unknown(&tr, launched));
            if case == "lost_write" {
                tr.facts.push(Sent);
                assert!(!check_unknown(&tr, launched));
            }
            drop(e);
            a.shutdown();
        }

        #[test]
        fn failed_spawn() {
            uncertain("failed_spawn", false)
        }
        #[test]
        fn lost_launch() {
            uncertain("lost_launch", false)
        }
        #[test]
        fn partial_write() {
            uncertain("partial_write", true)
        }
        #[test]
        fn lost_write() {
            uncertain("lost_write", true)
        }

        fn stopped(case: &'static str, after: bool) {
            let mut rig = Rig::new();
            let mut a = Adapter::new(case);
            let mut e = open(&mut rig, &mut a);
            let t = admit(&mut e);
            launch(&mut e, &t);
            assert!(e.stage(&t, reclaim()).is_err());
            if after {
                e.stage(&t, Step::Release).unwrap();
            }
            stop(&mut e, &t, "one").unwrap();
            stop(&mut e, &t, "two").unwrap();
            assert!(e.stage(&t, Step::Release).is_err());
            let tr = turn(&mut e);
            assert!(tr.has(StopRequested) && !tr.has(Stopped));
            assert_eq!(tr.has(Sent), after);
            assert_eq!(tr.stops.len(), 2);
            drop(e);
            assert_eq!(a.cancels, 1);
            assert_eq!(a.call("status"), "0 0 false 1");
            assert!(!a.closed());
            a.shutdown();
            assert!(a.closed());
            let mut e = open(&mut rig, &mut a);
            e.stage(&t, Step::Exit).unwrap();
            e.stage(&t, reclaim()).unwrap();
            let tr = turn(&mut e);
            assert!(tr.has(Reclaimed) && !tr.has(Stopped));
        }
        #[test]
        fn stop_before() {
            stopped("stop_before", false)
        }
        #[test]
        fn stop_after() {
            stopped("stop_after", true)
        }

        fn decode(frame: &str) -> Fact {
            match frame {
                "1 ack" => Acknowledged,
                "2 started" => Started,
                "3 answer result" => Answer("result".into()),
                "4 completed" => Completed,
                _ => panic!("unrecognized fixture frame"),
            }
        }

        #[test]
        fn reconnect() {
            let mut rig = Rig::new();
            // Split access to control and Engine without exposing a second effect right.
            let mut a = Adapter::new("reconnect");
            let mut e = open(&mut rig, &mut a);
            let t = start(&mut e);
            assert!(turn(&mut e).has(Sent));
            drop(e);
            a.link.take();
            let mut e = open(&mut rig, &mut a);
            assert_eq!(turn(&mut e).target.as_ref(), Some(&t));
            drop(e);
            a.reattach(&t);
            assert_eq!(a.call("retained"), "4 live");
            assert_eq!(a.call("get 1"), "1 ack");
            assert_eq!(a.call("ack 3"), "held");
            a.finish(0);
            let data: Vec<_> = (1..=4).map(|n| a.call(&format!("get {n}"))).collect();
            assert_eq!(a.call("status"), "0 4 false 0");
            for (index, frame) in data.iter().enumerate() {
                assert_eq!(decode(frame), frames()[index]);
            }
            let mut prefix = 0;
            for n in [1usize, 1, 3, 2, 3, 4] {
                let mut e = open(&mut rig, &mut a);
                let proof = e.ingest(&t, n, decode(&data[n - 1]));
                assert_eq!(turn(&mut e).has(Completed), n == 4);
                drop(e);
                if n == 3 && prefix == 1 {
                    assert_eq!(proof, Err(Hold::Unknown));
                    assert_eq!(a.call("status"), "1 3 false 0");
                } else {
                    assert_eq!(proof, Ok(n));
                    if n > prefix {
                        assert_eq!(a.call(&format!("ack {n}")), format!("trimmed {n}"));
                        prefix = n;
                    }
                }
            }
            assert_eq!(a.call("status"), "4 0 false 0");
            a.shutdown();
            assert!(a.closed());
            let mut e = open(&mut rig, &mut a);
            e.stage(&t, Step::Exit).unwrap();
            e.stage(&t, reclaim()).unwrap();
            let tr = turn(&mut e);
            assert_eq!(tr.answer(), Some("result"));
            assert_eq!(
                tr.facts,
                [
                    Admitted,
                    Claimed,
                    LaunchConsumed,
                    Launched,
                    Exposed,
                    Sent,
                    Acknowledged,
                    Started,
                    Answer("result".into()),
                    Completed,
                    Exited,
                    Reclaimed
                ]
            );
        }

        #[test]
        fn saturation() {
            let mut rig = Rig::new();
            let mut a = Adapter::new("saturation");
            let mut e = open(&mut rig, &mut a);
            let t = start(&mut e);
            drop(e);
            a.finish(0);
            assert_eq!(a.call("status"), "0 2 true 0");
            for n in 1..=2 {
                let frame = a.call(&format!("get {n}"));
                let mut e = open(&mut rig, &mut a);
                assert_eq!(e.ingest(&t, n, decode(&frame)), Ok(n));
                drop(e);
                assert_eq!(a.call(&format!("ack {n}")), format!("trimmed {n}"));
            }
            assert_eq!(a.call("status"), "2 0 true 0");
            a.shutdown();
            let mut e = open(&mut rig, &mut a);
            e.stage(&t, Step::Lost).unwrap();
            let tr = turn(&mut e);
            assert!(
                tr.has(Started)
                    && tr.has(Lost)
                    && !tr.has(Completed)
                    && !tr.has(Failed)
                    && !tr.resolved()
            );
        }
    }
}
