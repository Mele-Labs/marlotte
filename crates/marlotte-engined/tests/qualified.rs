//! One serial, disposable A-005 qualification. No installed server or discovery.
use marlotte_engine::{
    api::qualified::{Failure::*, *},
    qualified::{Custody, Cut, Grant, Port, Preflight},
};
use marlotte_engine_client::qualified::{Peer, Pending, Profile, View};
use marlotte_engined::serve_qualified_once;
use std::{
    cell::{Cell, RefCell},
    fs,
    io::{Read, Write},
    net::Shutdown,
    os::unix::net::UnixStream,
    path::Path,
};

thread_local! { static COUNTS:Cell<([usize;3],usize)>=const{Cell::new(([0;3],0))}; }
fn home(n: usize) {
    COUNTS.with(|c| c.set((c.get().0, n)))
}
fn bill() {
    COUNTS.with(|c| {
        let (mut a, i) = c.get();
        a[i] += 1;
        assert!(a[i] <= 120);
        c.set((a, i))
    })
}
fn key(i: u64) -> String {
    format!("{i:032x}")
}
fn full(epoch: u64) -> Grant {
    Grant {
        principal: key(11),
        recipient: key(12),
        epoch,
        discovery: true,
        whole: true,
        sharing: true,
        reports: true,
        events: true,
        resync: true,
        labels_known: true,
        writer: true,
        retained: true,
        restricted: [false; 4],
        pruned_through: 0,
    }
}
fn pre() -> Preflight {
    Preflight {
        quiescent: true,
        capacity: true,
        backup_verified: true,
        compatible: true,
        ownership: true,
    }
}
fn note(p: &Port<'_>, n: u64, text: &str, cut: Cut) -> Check<()> {
    bill();
    p.append(&p.writer()?, &key(n), text, "2026-12-14T00:00:00Z", cut)
        .map(|_| ())
}
struct Host<'a, 'b> {
    p: &'a Port<'b>,
    peer: RefCell<Option<UnixStream>>,
}
impl Peer for Host<'_, '_> {
    fn binding(&self) -> Check<String> {
        self.p.binding()
    }
    fn open(&self) -> Check<UnixStream> {
        self.peer.borrow_mut().take().ok_or(NoProof)
    }
}
impl Verifier for Host<'_, '_> {
    fn checkpoint(&self, a: &str, r: &str, epoch: u64, h: &Head) -> Check<Head> {
        self.p.checkpoint(a, r, epoch, h)
    }
    fn before(&self, c: &Call, f: &mut dyn FnMut() -> Check<()>) -> Check<()> {
        self.p.before(c, f)
    }
    fn apply(&self, c: &Call, a: &Answer, valid: Check<()>, f: &mut dyn FnMut()) -> Check<()> {
        self.p.apply(c, a, valid, f)
    }
}
fn wire<T>(p: &Port<'_>, run: impl FnOnce(&Host<'_, '_>) -> T) -> T {
    bill();
    let (client, server) = UnixStream::pair().unwrap();
    std::thread::scope(|scope| {
        let t = scope.spawn(move || serve_qualified_once(p, server));
        let h = Host {
            p,
            peer: RefCell::new(Some(client)),
        };
        let result = run(&h);
        drop(h);
        t.join().unwrap().unwrap();
        result
    })
}
fn profile(p: &Port<'_>) -> Profile {
    wire(p, |h| Profile::negotiate(h).unwrap())
}
fn read(p: &Port<'_>, f: &Profile, c: &Call) -> Pending {
    wire(p, |h| f.read(h, c).unwrap())
}
fn raw(p: &Port<'_>, bytes: &[u8]) -> Vec<u8> {
    wire(p, |h| {
        let mut q = h.open().unwrap();
        q.write_all(bytes).unwrap();
        q.shutdown(Shutdown::Write).unwrap();
        let mut response = vec![];
        q.read_to_end(&mut response).unwrap();
        response
    })
}
fn post(p: &Port<'_>, body: &[u8]) -> Vec<u8> {
    let mut frame = format!(
        "POST /q2/call HTTP/1.1\r\nHost: localhost\r\nContent-Length: {}\r\n\r\n",
        body.len()
    )
    .into_bytes();
    frame.extend(body);
    raw(p, &frame)
}
fn refuse(p: &Port<'_>, bytes: &[u8], why: Failure) {
    let response = post(p, bytes);
    let status = if why == Denied {
        "403 Forbidden"
    } else {
        "409 Conflict"
    };
    let body = encode(&ErrorBody { error: why }).unwrap();
    let mut expected = format!(
        "HTTP/1.1 {status}\r\nContent-Length: {}\r\nConnection: close\r\n\r\n",
        body.len()
    )
    .into_bytes();
    expected.extend(body);
    assert!(response == expected);
}
fn rows(o: Output) -> Vec<Row> {
    match o {
        Output::Rows(v) => v,
        _ => panic!("expected rows"),
    }
}
fn snapshot(p: &Port<'_>, f: &Profile) -> (View, Vec<Row>) {
    let c = p.issue(Input::Snapshot {}).unwrap();
    let mut v = View::default();
    v.begin(&c).unwrap();
    let a = read(p, f, &c);
    let r = rows(v.finish(p, a).unwrap());
    (v, r)
}
fn cp(v: &View, p: &Port<'_>) -> Head {
    v.checkpoint(p).unwrap()
}
fn since(h: &Head) -> Input {
    Input::Since { prior: h.clone() }
}
fn show(h: &Head, r: &Reference) -> Input {
    Input::Show {
        prior: h.clone(),
        reference: r.clone(),
    }
}
fn lookup(p: &Port<'_>, f: &Profile, v: &mut View, h: &Head, row: &Row) {
    let old = v.checkpoint(p);
    let c = p.issue(show(h, &row.reference)).unwrap();
    v.begin(&c).unwrap();
    let a = read(p, f, &c);
    assert_eq!(
        v.finish(p, a).unwrap(),
        Output::Report(Box::new(Item {
            report: row.report.clone(),
            reference: row.reference.clone()
        }))
    );
    assert_eq!(old, v.checkpoint(p))
}
fn reject(p: &Port<'_>, input: Input, why: Failure) {
    let c = p.issue(input).unwrap();
    let mut sent = false;
    assert_eq!(
        p.before(&c, &mut || {
            sent = true;
            Ok(())
        }),
        Err(why)
    );
    assert!(!sent);
    // Independently inject the adversarial request at origin with synthetic authority.
    refuse(p, &encode(&c).unwrap(), why);
}
fn unsent(p: &Port<'_>, f: &Profile, input: Input, why: Failure) {
    let c = p.issue(input).unwrap();
    bill();
    let (client, mut observer) = UnixStream::pair().unwrap();
    observer
        .set_read_timeout(Some(std::time::Duration::from_secs(3)))
        .unwrap();
    let host = Host {
        p,
        peer: RefCell::new(Some(client)),
    };
    assert_eq!(f.read(&host, &c).err(), Some(why));
    assert!(host.peer.borrow().is_none());
    let mut bytes = Vec::new();
    observer.read_to_end(&mut bytes).unwrap();
    assert!(bytes.is_empty());
    drop(observer);
    // Inject the saved synthetic request independently at the origin.
    refuse(p, &encode(&c).unwrap(), why);
}
fn legacy(p: &Port<'_>) {
    bill();
    let (client, mut observer) = UnixStream::pair().unwrap();
    let host = Host {
        p,
        peer: RefCell::new(Some(client)),
    };
    observer
        .write_all(b"HTTP/1.1 200 OK\r\nContent-Length: 2\r\nConnection: close\r\n\r\nv1")
        .unwrap();
    observer.shutdown(Shutdown::Write).unwrap();
    assert!(matches!(Profile::negotiate(&host), Err(Unsupported)));
    let mut bytes = Vec::new();
    observer.read_to_end(&mut bytes).unwrap();
    assert_eq!(
        bytes,
        b"GET /q2/profile HTTP/1.1\r\nHost: localhost\r\n\r\n"
    );
    println!("CASE static legacy negotiation refused only profile request observed");
}
fn substitution(p: &Port<'_>, f: &Profile, name: &str, old: &Head, row: &Row, reason: Failure) {
    let lookup = if reason == Diverged {
        Unavailable
    } else {
        Foreign
    };
    unsent(p, f, since(old), reason);
    unsent(p, f, show(&p.genesis().unwrap(), &row.reference), lookup);
    println!(
        "CASE {name} withheld resume={reason:?} reference={lookup:?} typed replay=0B lookup=0B + origin"
    );
}
fn privacy(p: &Port<'_>, a1: &Head, a2: &Head, row: &Row) {
    let forbidden = post(p, b"bad");
    for path in ["GET /v1/health", "GET /v1/events", "POST /v1/call"] {
        assert!(
            raw(
                p,
                format!("{path} HTTP/1.1\r\nHost: localhost\r\n\r\n").as_bytes()
            ) == forbidden
        );
    }
    for op in [
        "catalogue.list",
        "fleet.status",
        "reports.show",
        "events.since",
    ] {
        let data = format!(r#"{{"op":"{op}","v":1,"input":{{}}}}"#);
        let b = format!(
            "POST /v1/call HTTP/1.1\r\nHost: localhost\r\nContent-Length: {}\r\n\r\n{data}",
            data.len()
        );
        assert!(raw(p, b.as_bytes()) == forbidden)
    }
    let root = p.genesis().unwrap();
    for i in 2..=7 {
        let mut g = full(i);
        match i {
            2 => g.reports = false,
            3 => {
                g.reports = false;
                g.events = false
            }
            4 => g.whole = false,
            5 => g.labels_known = false,
            6 => g.sharing = false,
            _ => g.retained = false,
        }
        p.change(g).unwrap();
        for input in [since(&root), since(a2), show(a1, &row.reference)] {
            reject(p, input, Denied)
        }
        if i == 4 {
            let mut missing = row.reference.clone();
            missing.logical = key(777);
            reject(p, show(a2, &missing), Denied);
            reject(p, since(a1), Denied);
            assert!(post(p, b"{") == forbidden);
        }
    }
    p.change(full(8)).unwrap();
    for i in 0..3 {
        let mut c = p.issue(since(a2)).unwrap();
        match i {
            0 => c.principal = key(800),
            1 => c.recipient = key(801),
            _ => c.scope = key(802),
        }
        refuse(p, &encode(&c).unwrap(), Denied)
    }
    for v in [0, 1, 99] {
        let mut c = p.issue(since(a2)).unwrap();
        c.v = v;
        let mut val = serde_json::to_value(c).unwrap();
        if v == 0 {
            val.as_object_mut().unwrap().remove("v");
        }
        refuse(
            p,
            &encode(&val).unwrap(),
            if v == 99 { Unsupported } else { Legacy },
        );
    }
    println!("CASE uniform wire denial including events-only none partial unknown labels sharing expiry identity routes and malformed. legacy omitted unsupported withheld");
}
fn inspect_raw(p: &Port<'_>, c: &Call) -> Answer {
    let r = post(p, &encode(c).unwrap());
    let n = r.windows(4).position(|w| w == b"\r\n\r\n").unwrap() + 4;
    decode(&r[n..]).unwrap()
}
fn mutations(p: &Port<'_>, _f: &Profile, base: &Head, row: &Row) {
    for i in 0..4 {
        let mut r = row.reference.clone();
        let expected = match i {
            0 => {
                r.origin_engine = key(811);
                Foreign
            }
            1 => {
                r.logical = key(812);
                Unavailable
            }
            2 => {
                r.revision = key(813);
                Unavailable
            }
            _ => {
                r.integrity = key(814);
                Integrity
            }
        };
        reject(p, show(base, &r), expected);
    }
    let mut changed = base.clone();
    changed.writer = key(899);
    unsent(p, _f, since(&changed), Diverged);
    let mut bad = base.clone();
    bad.commit = key(818);
    reject(p, since(&bad), Diverged);
    let mut short = base.clone();
    short.position = 5;
    reject(p, since(&short), Behind);
    for i in 0..9 {
        let c = p.issue(Input::Snapshot {}).unwrap();
        let mut v = View::default();
        v.begin(&c).unwrap();
        let mut a = inspect_raw(p, &c);
        let Output::Rows(ref mut r) = a.result else {
            panic!()
        };
        match i {
            0 => {
                r.remove(1);
            }
            1 => r.swap(0, 1),
            2 => r[1] = r[0].clone(),
            3 => r.clear(),
            4 => r[0].event.id = key(90),
            5 => r[0].report.created_at.push('x'),
            6 => a.head.position -= 1,
            7 => r[0].report.note = None,
            _ => a.head.commit = key(99),
        }
        assert!(v
            .finish(p, Pending::parse(&encode(&a).unwrap()).unwrap())
            .is_err());
        assert!(v.checkpoint(p).is_none());
    }
    let c = p.issue(Input::Snapshot {}).unwrap();
    let a = inspect_raw(p, &c);
    let mut val = serde_json::to_value(&a).unwrap();
    val["error"] = "Denied".into();
    assert!(decode::<Answer>(&encode(&val).unwrap()).is_err());
    let s = String::from_utf8(encode(&a).unwrap()).unwrap();
    assert!(decode::<Answer>(format!("{{\"v\":2,{}", &s[1..]).as_bytes()).is_err());
    assert!(decode::<Answer>(&s.as_bytes()[..s.len() / 2]).is_err());
    refuse(p, &encode(&c).unwrap(), Denied);
    println!("CASE origin logical revision integrity earlier-row behind gap omission order duplicate substitution altered head/body/metadata ambiguous truncated duplicate-field and reused ticket withheld");
}
fn denial_on_restore(p: &Port<'_>, f: &Profile, v: &mut View, row: &Row, prior: &Head) {
    assert!(v.checkpoint(p).is_none());
    let refresh = p.issue(since(prior)).unwrap();
    v.begin(&refresh).unwrap();
    assert!(rows(v.finish(p, read(p, f, &refresh)).unwrap()).is_empty());
    let old = cp(v, p);
    let c = p.issue(since(&old)).unwrap();
    v.begin(&c).unwrap();
    let late = read(p, f, &c);
    let before = p.issue(since(&old)).unwrap();
    let mut pinned = false;
    p.before(&before, &mut || {
        pinned = true;
        Ok(())
    })
    .unwrap();
    assert!(pinned);
    let mut g = full(9);
    g.reports = false;
    p.change(g).unwrap();
    assert!(v.checkpoint(p).is_none());
    refuse(p, &encode(&before).unwrap(), Denied);
    p.change(full(10)).unwrap();
    assert_eq!(v.finish(p, late), Err(Denied));
    assert!(v.checkpoint(p).is_none());
    let c = p.issue(since(&old)).unwrap();
    v.begin(&c).unwrap();
    let a = read(p, f, &c);
    assert!(rows(v.finish(p, a).unwrap()).is_empty());
    assert_eq!(cp(v, p), old);
    let mut report = full(11);
    report.events = false;
    report.resync = false;
    p.change(report).unwrap();
    let root = p.genesis().unwrap();
    lookup(p, f, &mut View::default(), &root, row);
    reject(p, since(&root), Denied);
    reject(p, Input::Snapshot {}, Denied);
    let mut mixed = full(12);
    mixed.restricted[1] = true;
    p.change(mixed).unwrap();
    reject(p, since(&root), Denied);
    reject(p, since(&old), Denied);
    reject(p, show(&root, &row.reference), Denied);
    assert!(v.checkpoint(p).is_none());
    let mut gap = full(13);
    gap.pruned_through = 1;
    p.change(gap).unwrap();
    reject(p, since(&root), Gap);
    p.change(full(14)).unwrap();
    println!("CASE mixed host labels deny all pages and checkpoint; authorized earlier cursor receives Gap");
    println!("CASE revoke before release + restoration late discarded fresh proof success report-only genesis exact no events");
}
fn backup(src: &Path, dst: &Path) {
    assert!(!src.with_extension("db-wal").exists() && !src.with_extension("db-journal").exists());
    fs::copy(src, dst).unwrap();
    assert!(fs::read(src).unwrap() == fs::read(dst).unwrap());
}
fn free(path: &Path) {
    let file = fs::File::open(path).unwrap();
    file.try_lock().unwrap();
    file.unlock().unwrap();
}
#[test]
#[ignore = "requires private Q2 allocation"]
fn qualification() {
    let root = std::path::PathBuf::from(
        std::env::var_os("Q2_ROOT").expect("allocated private fixture only"),
    );
    assert!(root.is_absolute() && root.read_dir().unwrap().next().is_none());
    let db = root.join("stores");
    let trust = root.join("trust");
    fs::create_dir(&db).unwrap();
    fs::create_dir(&trust).unwrap();
    let a = db.join("a.db");
    let b = db.join("b.db");
    let fork = db.join("f.db");
    let back = db.join("closed");
    let aw = trust.join("a.db");
    let bw = trust.join("b.db");
    let fw = trust.join("f.db");
    let mut left = Custody::enroll(&a, &aw, key(10)).unwrap();
    let work = ("independent draft", 2..7, Some(41), 1);
    let p = left.acquire(full(1), Cut::None).unwrap();
    assert!(fs::File::open(aw.with_extension("lease"))
        .unwrap()
        .try_lock()
        .is_err());
    assert_eq!(note(&p, 100, "iris", Cut::BeforePrepare), Err(Interrupted));
    drop(p);
    let p = left.acquire(full(1), Cut::None).unwrap();
    assert_eq!(note(&p, 101, "iris", Cut::Prepared), Err(Interrupted));
    drop(p);
    assert!(matches!(left.acquire(full(1), Cut::None), Err(NoProof)));
    left.exclude_unstarted().unwrap();
    let p = left.acquire(full(1), Cut::None).unwrap();
    assert_eq!(note(&p, 101, "iris", Cut::None), Err(Denied));
    note(&p, 102, "iris", Cut::None).unwrap();
    let stale_writer = p.writer().unwrap();
    let first = p.receipt(&key(102)).unwrap();
    legacy(&p);
    let old_profile = profile(&p);
    let (mut view, first_rows) = snapshot(&p, &old_profile);
    let a1 = cp(&view, &p);
    let mut boundary = first_rows.clone();
    let r = &mut boundary[0];
    r.report.note = Some("s".repeat(120));
    r.event.data = event_data(&r.report).unwrap();
    let padding = MAX - encode(&boundary).unwrap().len();
    boundary[0]
        .report
        .note
        .as_mut()
        .unwrap()
        .push_str(&"s".repeat(padding));
    boundary[0].event.data = event_data(&boundary[0].report).unwrap();
    // The truncated summary gains the UTF-8 ellipsis. Adjust after encoding.
    let excess = encode(&boundary).unwrap().len() - MAX;
    let padded = boundary[0].report.note.as_mut().unwrap();
    padded.truncate(padded.len() - excess);
    assert_eq!(encode(&boundary).unwrap().len(), MAX);
    validate(&boundary).unwrap();
    boundary[0].report.note.as_mut().unwrap().push('x');
    assert_eq!(encode(&boundary).unwrap().len(), MAX + 1);
    assert_eq!(validate(&boundary), Err(Coverage));
    let mut unsupported = first_rows.clone();
    unsupported[0].report.expired = true;
    assert_eq!(validate(&unsupported), Err(Unsupported));
    println!("CASE exact canonical 65536 accepted 65537 rejected unsupported metadata refused");
    let iris = &first_rows[0];
    let stale = p.issue(since(&a1)).unwrap();
    p.close().unwrap();
    free(&aw.with_extension("lease"));
    println!("CUT before-prepare intact; prepared held until positive unstarted exclusion; excluded intent blocked. exclusive lease verified");
    backup(&a, &back);
    let imported = COUNTS.with(|c| c.get().0[0]);
    let mut right = Custody::enroll(&db.join("b.prior"), &bw, key(10)).unwrap();
    home(1);
    let p = right.acquire(full(1), Cut::None).unwrap();
    let retired = p.genesis().unwrap();
    p.close().unwrap();
    let mut checks = pre();
    checks.capacity = false;
    let ancestor = left.ancestor().unwrap();
    assert!(right
        .stage(&b, &back, &ancestor, false, &checks, Cut::Stage)
        .is_err());
    checks.capacity = true;
    checks.compatible = false;
    assert!(right
        .stage(&b, &back, &ancestor, false, &checks, Cut::Stage)
        .is_err());
    checks.compatible = true;
    checks.quiescent = false;
    assert!(right
        .stage(&b, &back, &ancestor, false, &checks, Cut::Stage)
        .is_err());
    checks.quiescent = true;
    assert_eq!(
        right.stage(&b, &back, &ancestor, false, &checks, Cut::Stage),
        Err(Interrupted)
    );
    assert!(matches!(right.acquire(full(1), Cut::None), Err(NoProof)));
    assert_eq!(right.adopt(&checks, Cut::BeforeSwitch), Err(Interrupted));
    assert!(matches!(right.acquire(full(1), Cut::None), Err(NoProof)));
    assert!(left.ancestor().is_ok());
    assert_eq!(right.adopt(&checks, Cut::AfterSwitch), Err(Interrupted));
    home(1);
    let p = right.acquire(full(1), Cut::None).unwrap();
    let f = profile(&p);
    reject(&p, since(&retired), Foreign);
    let (_, import) = snapshot(&p, &f);
    assert_eq!(import[0].report, iris.report);
    assert_ne!(import[0].reference, iris.reference);
    reject(&p, show(&p.genesis().unwrap(), &iris.reference), Foreign);
    note(&p, 201, "mint", Cut::None).unwrap();
    let (mut bv, br) = snapshot(&p, &f);
    let b2 = cp(&bv, &p);
    p.close().unwrap();
    println!("CUT stage before-selector after-selector. active work capacity incompatible preflight held. backup verified fresh import new provenance");
    home(0);
    let p = left.acquire(full(1), Cut::None).unwrap();
    assert_eq!(first, p.receipt(&key(102)).unwrap());
    bill();
    assert_eq!(
        p.append(
            &stale_writer,
            &key(110),
            "stale",
            "2026-12-14T00:00:00Z",
            Cut::None
        ),
        Err(Denied)
    );
    let f = profile(&p);
    let no_socket = Host {
        p: &p,
        peer: RefCell::new(None),
    };
    assert!(matches!(old_profile.read(&no_socket, &stale), Err(Foreign)));
    refuse(&p, &encode(&stale).unwrap(), Denied);
    lookup(&p, &f, &mut view, &a1, iris);
    let late_call = p.issue(since(&a1)).unwrap();
    view.begin(&late_call).unwrap();
    let old = read(&p, &f, &late_call);
    assert_eq!(note(&p, 103, "fern", Cut::Committed), Err(Interrupted));
    drop(p);
    assert!(matches!(
        left.acquire(full(1), Cut::Recovery),
        Err(Interrupted)
    ));
    let p = left.acquire(full(1), Cut::None).unwrap();
    let f = profile(&p);
    assert!(p.receipt(&key(103)).unwrap().generation > first.generation);
    let c = p.issue(since(&a1)).unwrap();
    view.begin(&c).unwrap();
    let packet = read(&p, &f, &c);
    view.invalidate();
    assert!(view.finish(&p, packet).is_err());
    assert_eq!(cp(&view, &p), a1);
    let c = p.issue(since(&a1)).unwrap();
    view.begin(&c).unwrap();
    let packet = read(&p, &f, &c);
    let fern = rows(view.finish(&p, packet.clone()).unwrap());
    assert_eq!(fern.len(), 1);
    assert_eq!(fern[0].report.note.as_deref(), Some("fern"));
    let a2 = cp(&view, &p);
    view.invalidate();
    assert!(view.finish(&p, packet).is_err());
    assert!(view.finish(&p, old).is_err());
    assert_eq!(cp(&view, &p), a2);
    let c = p.issue(since(&a2)).unwrap();
    view.begin(&c).unwrap();
    let superseded = read(&p, &f, &c);
    let c2 = p.issue(since(&a2)).unwrap();
    view.begin(&c2).unwrap();
    assert!(view.finish(&p, superseded).is_err());
    assert!(rows(view.finish(&p, read(&p, &f, &c2)).unwrap()).is_empty());
    println!("CUT committed recovery pre-install post-install. clean reopen exact iris next fern once empty sealed duplicate and superseded blocked");
    let stale = p.issue(since(&a2)).unwrap();
    substitution(&p, &f, "B-A-equal", &b2, &br[1], Foreign);
    privacy(&p, &a1, &a2, iris);
    denial_on_restore(&p, &f, &mut view, iris, &a2);
    p.close().unwrap();
    let inherited = COUNTS.with(|c| c.get().0[0]);
    backup(&a, &back);
    let ancestor = left.ancestor().unwrap();
    let mut branch = Custody::enroll(&db.join("f.prior"), &fw, key(10)).unwrap();
    branch
        .stage(&fork, &back, &ancestor, true, &pre(), Cut::None)
        .unwrap();
    branch.adopt(&pre(), Cut::None).unwrap();
    home(1);
    let p = right.acquire(full(1), Cut::None).unwrap();
    let f = profile(&p);
    substitution(&p, &f, "A-B-equal", &a2, &fern[0], Foreign);
    let late = p.issue(since(&b2)).unwrap();
    bv.begin(&late).unwrap();
    let late = read(&p, &f, &late);
    note(&p, 202, "sage", Cut::None).unwrap();
    let newer = p.issue(since(&b2)).unwrap();
    bv.begin(&newer).unwrap();
    let mut forged = inspect_raw(&p, &newer);
    forged.result = Output::Rows(vec![]);
    assert!(bv
        .finish(&p, Pending::parse(&encode(&forged).unwrap()).unwrap())
        .is_err());
    assert_eq!(cp(&bv, &p), b2);
    let newer = p.issue(since(&b2)).unwrap();
    bv.begin(&newer).unwrap();
    assert_eq!(rows(bv.finish(&p, read(&p, &f, &newer)).unwrap()).len(), 1);
    assert!(bv.finish(&p, late).is_err());
    let b3 = cp(&bv, &p);
    assert_eq!(b3.position, 3);
    let exact = p.issue(show(&b3, &br[1].reference)).unwrap();
    bv.begin(&exact).unwrap();
    let mut tamper = inspect_raw(&p, &exact);
    if let Output::Report(ref mut item) = tamper.result {
        item.report.note = Some("changed".into())
    }
    assert!(bv
        .finish(&p, Pending::parse(&encode(&tamper).unwrap()).unwrap())
        .is_err());
    assert_eq!(cp(&bv, &p), b3);
    println!("CASE same-session late after newer install discarded forged empty replay and altered lookup withheld");
    substitution(&p, &f, "A-B-past", &a2, &fern[0], Foreign);
    mutations(&p, &f, &b2, &br[1]);
    assert_eq!(note(&p, 203, "same", Cut::SealSync), Err(NoProof));
    drop(p);
    assert!(matches!(right.acquire(full(1), Cut::None), Err(NoProof)));
    right.renew_flush().unwrap();
    let p = right.acquire(full(1), Cut::None).unwrap();
    let f = profile(&p);
    let (v, br) = snapshot(&p, &f);
    let b4 = cp(&v, &p);
    p.close().unwrap();
    // Compatible reader rollback is simulated by a fresh Q2 reader of
    // the adopted generation, never a switch back to the old database.
    let p = right.acquire(full(1), Cut::None).unwrap();
    let f = profile(&p);
    let (mut restored, r) = snapshot(&p, &f);
    assert_eq!(cp(&restored, &p), b4);
    assert_eq!(r, br);
    let mut changed = full(2);
    changed.recipient = key(55);
    p.change(changed).unwrap();
    assert!(restored.checkpoint(&p).is_none());
    let guessed = p.issue(since(&b4)).unwrap();
    restored.begin(&guessed).unwrap();
    assert_eq!(restored.finish(&p, read(&p, &f, &guessed)), Err(Denied));
    assert!(restored.checkpoint(&p).is_none());
    p.close().unwrap();
    free(&bw.with_extension("lease"));
    println!("CUT seal sync unknown held fresh flush and exact reopen");
    home(0);
    let p = left.acquire(full(14), Cut::None).unwrap();
    refuse(&p, &encode(&stale).unwrap(), Denied);
    assert_eq!(note(&p, 104, "plum", Cut::Ack), Err(Interrupted));
    drop(p);
    let p = left.acquire(full(14), Cut::None).unwrap();
    let f = profile(&p);
    let receipt = p.receipt(&key(104)).unwrap();
    assert_eq!(p.receipt(&key(104)).unwrap(), receipt);
    let (v, ar) = snapshot(&p, &f);
    let a3 = cp(&v, &p);
    assert_eq!(ar.len(), 3);
    substitution(&p, &f, "B-A-past", &b2, &br[1], Foreign);
    assert_eq!(note(&p, 105, "same", Cut::StoreSync), Err(NoProof));
    drop(p);
    assert!(matches!(left.acquire(full(14), Cut::None), Err(NoProof)));
    left.renew_flush().unwrap();
    let p = left.acquire(full(14), Cut::None).unwrap();
    let f = profile(&p);
    let (_, a4) = snapshot(&p, &f);
    assert_eq!(a4[3].report, br[3].report);
    assert_eq!(a4[3].event.cursor, br[3].event.cursor);
    assert_ne!(a4[3].reference, br[3].reference);
    substitution(&p, &f, "same-four", &b4, &br[3], Foreign);
    p.close().unwrap();
    free(&aw.with_extension("lease"));
    println!(
        "CUT ack lost receipt reconciled without resend; store sync unknown held until fresh flush"
    );
    home(2);
    let p = branch.acquire(full(1), Cut::None).unwrap();
    let f = profile(&p);
    let (mut fv, fr) = snapshot(&p, &f);
    assert_eq!(fr[0], *iris);
    let f2 = cp(&fv, &p);
    lookup(&p, &f, &mut fv, &f2, iris);
    substitution(&p, &f, "fork-before", &a3, &ar[2], Diverged);
    note(&p, 301, "oak", Cut::None).unwrap();
    substitution(&p, &f, "fork-equal", &a3, &ar[2], Diverged);
    note(&p, 302, "pine", Cut::None).unwrap();
    substitution(&p, &f, "fork-past", &a3, &ar[2], Diverged);
    let (_, fr) = snapshot(&p, &f);
    assert_eq!(fr.len(), 4);
    let mut five = fr.clone();
    five.push(fr[0].clone());
    assert_eq!(validate(&five), Err(Coverage));
    assert_eq!(work, ("independent draft", 2..7, Some(41), 1));
    let c = p.issue(since(&f2)).unwrap();
    p.limit(0).unwrap();
    refuse(&p, &encode(&c).unwrap(), Denied);
    drop(p);
    assert!(branch.acquire(full(1), Cut::None).is_err());
    free(&fw.with_extension("lease"));
    println!("CASE resync verified ancestor retained old references unchanged audit exhaustion quarantined independent sentinel only");
    // Exercise actual object and high-water checks on closed owned fixtures.

    let original = db.join("original");
    fs::rename(&b, &original).unwrap();
    fs::copy(&original, &b).unwrap();
    assert!(right.acquire(full(3), Cut::None).is_err());
    fs::rename(&original, &b).unwrap();
    assert!(right.acquire(full(3), Cut::None).is_err());
    // Earlier backup on the original object, with a surviving later witness.
    fs::write(&a, fs::read(&back).unwrap()).unwrap();
    assert!(left.acquire(full(14), Cut::None).is_err());
    println!(
        "RESOURCE helper attempts excluding dispatch {:?}",
        [
            left.helper_attempts(),
            right.helper_attempts(),
            branch.helper_attempts()
        ]
    );
    let helpers = [left.decisions(), right.decisions(), branch.decisions()];
    assert!(helpers.iter().all(|n| *n > 0 && *n <= 320));
    println!("RESOURCE committed phase decisions by domain including dispatch {helpers:?}");
    let counts = COUNTS.with(|c| c.get().0);
    assert!(counts[2] + inherited <= 120 && counts[1] + imported <= 120);
    println!("CASE copied object and stale store rejected. exhausted admission holds");
    println!("RESOURCE calls={counts:?} B inherited={imported} F conservative inherited={inherited} rows=4/4/4 one active lease sockets scoped joined");
}
