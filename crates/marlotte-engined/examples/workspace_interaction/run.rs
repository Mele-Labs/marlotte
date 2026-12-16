//! Runner-owned offline workspace only. Exclusive single-threaded test custody, no real authority.
#[cfg(d3_assignment)]
#[path = "assignment.rs"]
pub(crate) mod assignment;
#[cfg(d22_desktop)]
#[path = "desktop.rs"]
pub(crate) mod desktop;
use marlotte_engine::{
    api::interaction::*,
    interaction::{Disposable, Effects, Evidence, Step, SyntheticCustody},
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
        engine: "studio".into(),
        #[cfg(d22_desktop)]
        history: std::env::var("D22_HISTORY").expect("desktop enrollment"),
        #[cfg(not(d22_desktop))]
        history: "history-1".into(),
        scope: "ship".into(),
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
            account: "workspace".into(),
            payer: "included".into(),
            destination: "direct".into(),
            connection: "one".into(),
            generation: 7,
            model: "fictional".into(),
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

#[cfg(not(s51_supervised))]
use super::channel::Offline as Peer;
#[cfg(s51_supervised)]
use super::channel::Supervised as Peer;
use super::{
    channel::{Closure, Mode},
    codex_text::Driver,
};
use marlotte_engine::interaction::receiver as rx;
use std::{
    cell::{OnceCell, RefCell},
    rc::Rc,
};
#[derive(Default)]
struct Host {
    #[cfg(d3_mounted)]
    channel: Option<Rc<RefCell<crate::channel::Live>>>,
    live: Rc<RefCell<Option<Peer>>>,
    starts: Vec<Target>,
    stops: Vec<Target>,
    mode: Option<Mode>,
}
impl Effects for Host {
    fn launch(&mut self, t: &Target) -> Option<Target> {
        #[cfg(d3_mounted)]
        if let Some(channel) = &self.channel {
            let mut h = channel.borrow_mut();
            let stream = h.stream().clone();
            if !self.starts.is_empty() || !h.attach(&stream, t) {
                return None;
            }
            self.starts.push(t.clone());
            return Some(t.clone());
        }
        if cfg!(d3_mounted) {
            return None;
        }
        let mut slot = self.live.borrow_mut();
        assert!(slot.is_none());
        let mode = self.mode.unwrap_or(if self.starts.is_empty() {
            Mode::Delayed
        } else {
            Mode::Raced
        });
        let peer = Peer::launch(t, mode)
            .map_err(|err| {
                eprintln!(
                    "peer launch failed mode={mode:?} kind={:?} os={:?}",
                    err.kind(),
                    err.raw_os_error()
                )
            })
            .ok()?;
        #[cfg(s51_supervised)]
        eprintln!(
            "S51 bound pid={} parent={} mode={mode:?} attempt={} incarnation={:?}",
            peer.pid(),
            std::process::id(),
            t.attempt,
            peer.stream().incarnation
        );
        *slot = Some(peer);
        self.starts.push(t.clone());
        Some(t.clone())
    }
    fn write(&mut self, _: &Target, _: &str, _: bool) -> Option<(Target, String)> {
        panic!("plaintext release forbidden")
    }
    fn cancel(&mut self, t: &Target) {
        assert_eq!(self.starts.last(), Some(t));
        #[cfg(d3_mounted)]
        if let Some(channel) = &self.channel {
            channel.borrow_mut().request_stop();
            return;
        }
        self.live.borrow_mut().as_mut().unwrap().request_stop();
        self.stops.push(t.clone())
    }
}
fn peer_id(h: &Peer) -> String {
    #[cfg(s51_supervised)]
    {
        format!("fictional-host/{}", h.pid())
    }
    #[cfg(not(s51_supervised))]
    {
        let _ = h;
        "fictional-host".into()
    }
}
fn source(turn: Turn, h: &Peer) -> rx::Source {
    rx::Source {
        origin: origin(),
        target: turn.target.unwrap(),
        message: turn.message,
        peer: peer_id(h),
        incarnation: h.stream().incarnation,
        principal: "person".into(),
    }
}

// The fixed peer pauses at these cuts. Wait outside the writer callback.
// No timer establishes an observation and no write is repeated.
fn read_cut(h: &mut Peer, d: &mut Driver, n: usize) {
    #[cfg(s51_supervised)]
    if n != 0 {
        assert!(h.wait_frames(n), "missing physical cut {n}");
    }
    let status = h.status();
    assert_eq!(status.closure, Closure::Open);
    assert_eq!(status.last, n);
    assert!(!status.eof && !status.output_fault);
    d.read(&h.session()).unwrap();
}
fn prepare<'a>(e: &mut Disposable, src: &'a rx::Source, h: &mut Peer) -> (Driver<'a>, Vec<u8>) {
    rx::bind(e, src).unwrap();
    let mut d = Driver::new(src, &h.session()).unwrap();
    for n in [0, 1, 1, 2, 3, 5, 6] {
        read_cut(h, &mut d, n);
        if rx::setup(e, src, || {
            d.setup(&mut h.session()).map_err(|_| Hold::Integrity)
        })
        .unwrap()
        {
            assert_eq!(n, 6);
            assert_eq!(h.writes().len(), 6);
            let bytes = d.start(&h.session()).unwrap();
            return (d, bytes);
        }
    }
    panic!("incomplete setup")
}
fn release(
    e: &mut Disposable,
    src: &rx::Source,
    h: &mut Peer,
    d: &mut Driver,
    bytes: &[u8],
) -> Result<(), Hold> {
    let t = &src.target;
    let target = json!([
        t.assignment,
        t.attempt,
        t.dispatch,
        t.host_generation,
        t.generation
    ])
    .to_string();
    if peer_id(h) != src.peer
        || h.stream().incarnation != src.incarnation
        || h.stream().target.as_ref() != target.as_str()
    {
        return Err(Hold::Conflict);
    }
    let thread = d.thread().unwrap().to_owned();
    let slot = if cfg!(d22_desktop) { 8 } else { 7 };
    rx::release(e, src, &thread, bytes, |wire| {
        let mut session = h.session();
        let outcome = session.write_once(slot, wire);
        d.confirm(&session, wire, outcome).is_ok()
    })?;
    assert_eq!(h.writes()[slot - 1], bytes);
    #[cfg(not(d22_desktop))]
    eprintln!(
        "{} {:?} stream={:?} encoded={:?}",
        src.message.intent,
        src.target,
        src.incarnation,
        std::str::from_utf8(bytes).unwrap()
    );
    Ok(())
}
fn interrupt(
    e: &mut Disposable,
    src: &rx::Source,
    h: &mut Peer,
    d: &mut Driver,
    key: &str,
) -> Result<(), Hold> {
    if peer_id(h) != src.peer || h.stream().incarnation != src.incarnation {
        return Err(Hold::Conflict);
    }
    rx::interrupt(e, src, key, || {
        d.interrupt(&mut h.session(), key)
            .map_err(|_| Hold::Unknown)
    })
}
// Compare both complete LF windows to the accepted S5 artifacts. They
// are assertions only. Actual input to the receiver always comes from C and B.
fn equivalent(h: &Peer, src: &rx::Source, interrupted: bool) {
    assert_eq!(h.status().closure, Closure::Clean);
    assert!(h.status().eof);
    #[cfg(s51_supervised)]
    assert!(h.exited() && h.exit_code() == Some(0) && h.reclaimed());
    let requests = include_str!("../execution_host/channel/requests.jsonl");
    let golden = include_str!("../execution_host/channel/golden.jsonl");
    let raced = include_str!("../execution_host/channel/race.jsonl");
    let stopped = include_str!("../execution_host/channel/interrupted.jsonl");
    let writes = h.writes();
    let transcript = if interrupted {
        stopped
    } else if writes.len() == 8 {
        raced
    } else {
        golden
    };
    assert_eq!(writes.len(), if transcript == golden { 7 } else { 8 });
    let q = src.message.body.as_str();
    assert!(q == BODY || q == NEXT);
    for (i, (sent, line)) in writes
        .iter()
        .zip(requests.split_inclusive('\n'))
        .enumerate()
    {
        let expected = if i == 6 {
            line.replace(BODY, q)
        } else {
            line.to_owned()
        };
        assert_eq!(sent.as_slice(), expected.as_bytes());
    }
    let originals = h.originals();
    assert_eq!(originals.len(), transcript.lines().count());
    for (i, (f, line)) in originals
        .iter()
        .zip(transcript.split_inclusive('\n'))
        .enumerate()
    {
        let expected = if matches!(i, 8 | 9) {
            line.replace(BODY, q)
        } else {
            line.to_owned()
        };
        assert_eq!(f.position, i + 1);
        assert_eq!(&f.stream, h.stream());
        assert_eq!(f.bytes.as_ref(), expected.as_bytes());
    }
    #[cfg(s51_supervised)]
    eprintln!(
        "S51 equivalent pid={} attempt={} writes={} start_bytes={} originals={} exit=0",
        h.pid(),
        src.target.attempt,
        writes.len(),
        writes[6].len(),
        originals.len()
    );
}
fn close_peer(h: &mut Peer) {
    assert!(h.close());
    #[cfg(s51_supervised)]
    {
        assert!(h.exited() && h.reclaimed());
        eprintln!(
            "S51 disposed pid={} exit={:?} eof={} closure={:?} reclaimed=true",
            h.pid(),
            h.exit_code(),
            h.status().eof,
            h.status().closure
        );
    }
}

fn seal(
    e: &mut Disposable,
    src: &rx::Source,
    h: &mut Peer,
    d: &Driver,
    lose_credit: bool,
) -> Result<(usize, usize), Hold> {
    let status = h.status();
    let stream = h.stream().clone();
    if peer_id(h) != src.peer || stream.incarnation != src.incarnation {
        return Err(Hold::Conflict);
    }
    #[cfg(s51_supervised)]
    if status.closure == Closure::Clean
        && !(status.eof && h.exited() && h.exit_code() == Some(0) && h.reclaimed())
    {
        return Err(Hold::Integrity);
    }
    let originals = h
        .originals()
        .into_iter()
        .map(|f| {
            assert_eq!(f.stream, stream);
            rx::Frame {
                position: f.position,
                raw: f.bytes.to_vec(),
            }
        })
        .collect::<Vec<_>>();
    let decoded = d.decoded().map_err(|_| Hold::Integrity)?;
    let count = decoded.prefix.observations.len();
    let c = rx::Channel {
        source: src,
        originals: &originals,
        last: status.last,
        clean: status.closure == Closure::Clean,
        fault: status.output_fault || status.closure == Closure::Incomplete,
    };
    let credit = rx::receive(e, c, decoded)?;
    assert_eq!(credit.source, *src);
    assert_eq!((credit.physical, credit.observations), (status.last, count));
    if !lose_credit {
        assert!(h.credit(&stream, credit.physical));
        assert_eq!(h.status().covered, credit.physical);
    }
    eprintln!(
        "{} sealed={}/{} closure={:?} credit={} usage_frames={}",
        src.message.intent,
        credit.physical,
        count,
        status.closure,
        h.status().covered,
        d.usage().len()
    );
    Ok((credit.physical, count))
}
fn observe(e: &mut Disposable, id: &str) -> Turn {
    let stamp = e.issue();
    e.exchange(
        &stamp,
        Operation::Observe {
            intent: id.to_string(),
            stop: None,
        },
    )
    .unwrap()
    .turn
    .unwrap()
}
struct Rig {
    dir: TempDir,
    c: SyntheticCustody,
    clock: ManualClock,
    sink: Host,
}
impl Rig {
    fn new() -> Self {
        Self {
            dir: tempfile::tempdir().unwrap(),
            c: SyntheticCustody::default(),
            clock: ManualClock::new(OffsetDateTime::UNIX_EPOCH),
            sink: Host::default(),
        }
    }
    fn local(&self) -> Disk {
        Disk::create(self.dir.path(), origin())
    }
}
impl Disk {
    fn create(dir: &std::path::Path, origin: Origin) -> Self {
        let d = Disk(dir.join("checkpoint"));
        d.write(&Checkpoint {
            origin,
            draft: String::new(),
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
        fs::rename(path, &self.0).map_err(|_| Hold::Storage)?;
        fs::File::open(self.0.parent().unwrap())
            .and_then(|d| d.sync_all())
            .map_err(|_| Hold::Storage)?;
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
use serde_json::{json, Value};
use std::io::{BufRead, Read};
const NEXT: &str = "Which label should I use?";
const LIMIT: u64 = 65536;
const ROUTE: &str = "Fictional Codex · workspace";
fn emit(number: u64, phase: &str, value: Value) {
    let row = json!([number, phase, value]).to_string();
    // One live final item can expand sixfold when escaped for the local page.
    assert!(
        row.len()
            < if cfg!(s6_live) {
                8 * LIMIT as usize
            } else {
                LIMIT as usize
            }
    );
    let mut out = std::io::stdout().lock();
    writeln!(out, "{row}").unwrap();
    out.flush().unwrap();
}
fn question(m: &Message) -> Value {
    let route = if cfg!(s6_live) {
        format!("Codex · {}", m.route.model)
    } else {
        assert_eq!(m.route.account, "workspace");
        ROUTE.to_owned()
    };
    assert_eq!(m.route.recipient, "Codex");
    json!({"id":m.intent,"text":m.body,"route":route,"revision":m.revision.parse::<usize>().unwrap(),"grant":m.route.epoch})
}
fn record(t: &Turn) -> Value {
    let mut row = question(&t.message);
    let mut facts = vec![];
    for f in &t.facts {
        match f {
            Admitted => facts.push("accepted"),
            Refused => facts.push("refused"),
            Launched => facts.push("launched"),
            Sent => facts.push("sent"),
            Acknowledged => facts.push("acknowledged"),
            Started => facts.push("started"),
            Completed => facts.push("answered"),
            Failed => facts.push("failed"),
            StopRequested => facts.push("requested"),
            Stopped => facts.push("confirmed"),
            StopFailed => facts.push("stopFailed"),
            TooLate => facts.extend(["requested", "tooLate"]),
            Exited
                if t.has(StopRequested)
                    && !facts.contains(&"answered")
                    && !facts.contains(&"confirmed") =>
            {
                facts.push("exited")
            }
            Blocked if t.has(StopRequested) && !t.has(Exposed) => facts.push("confirmed"),
            Lost => facts.push("lost"),
            Claimed | LaunchConsumed | Exposed | Answer(_) | Exited | Reclaimed | Usage(_)
            | StopAcknowledged => (),
            _ => panic!("outside fixture profile"),
        }
    }
    row["facts"] = json!(facts);
    row["attempt"] = json!(t.target.as_ref().map_or("none", |x| x.attempt.as_str()));
    row["host"] = json!(t
        .target
        .as_ref()
        .map_or_else(|| "none".to_string(), |x| x.host_generation.to_string()));
    row["detached"] = json!(t.has(Reclaimed));
    if let Some(s) = t.stops.first() {
        row["stop"] = json!(s.key)
    }
    if let Some(a) = t.answer() {
        row["reply"] = json!(a)
    }
    row
}

#[derive(Default)]
struct Faults {
    lost_receipt: Option<String>,
    lose: bool,
    offline: bool,
    withdraw: bool,
}
struct Link<'a, 'b> {
    engine: &'a mut Disposable<'b>,
    disk: &'a Disk,
    n: u64,
    faults: &'a mut Faults,
}
impl Port for Link<'_, '_> {
    fn issue(&mut self) -> Stamp {
        self.engine.issue()
    }
    fn current(&self, v: &Projection, id: &str) -> bool {
        self.engine.current(v, id)
    }
    fn exchange(&mut self, s: &Stamp, op: Operation) -> Result<Projection, Hold> {
        if self.faults.offline {
            return Err(Hold::Unknown);
        }
        let mutation = !matches!(op, Operation::Observe { .. });
        if mutation {
            let saved = self.disk.load()?;
            let m = saved.outbound.unwrap();
            match &op {
                Operation::Submit(q) => {
                    assert_eq!(q, &m);
                    emit(self.n, "saved", question(&m));
                }
                Operation::Interrupt { key, intent, .. } => {
                    assert_eq!(&m.intent, intent);
                    assert_eq!(saved.stop.as_ref(), Some(key));
                    emit(self.n, "saved", json!(key));
                }
                _ => unreachable!(),
            }
            if !cfg!(s6_live) {
                eprintln!("durable {} {:?} before exchange", m.intent, saved.stop);
                std::thread::sleep(std::time::Duration::from_millis(1500));
            }
        }
        let view = self.engine.exchange(s, op)?;
        if mutation && std::mem::take(&mut self.faults.lose) {
            let receipt = view.turn.unwrap().receipt;
            eprintln!("dropped committed receipt {receipt}");
            self.faults.lost_receipt = Some(receipt);
            self.faults.offline = true;
            return Err(Hold::Unknown);
        }
        if !mutation && std::mem::take(&mut self.faults.withdraw) {
            self.engine.revoke()?;
            assert!(!self
                .engine
                .current(&view, &view.turn.as_ref().unwrap().message.intent));
            eprintln!("withdrawn before installation at head {}", view.head);
        }
        Ok(view)
    }
}

fn reclaim() -> Step {
    Step::Reclaim {
        domain_closed: true,
        storage_closed: true,
        detached: true,
    }
}
pub(super) fn run() {
    let sources = [OnceCell::new(), OnceCell::new()];
    let mut active: Option<(&rx::Source, Driver<'_>)> = None;
    let mut writes = 0;
    let mut rig = Rig::new();
    let disk = rig.local();
    let live = rig.sink.live.clone();
    let mut input = std::io::stdin().lock();
    let mut n = 0;
    let mut proof = evidence();
    let mut previous: Option<Target> = None;
    let mut faults = Faults::default();
    'open: loop {
        let mut engine = Disposable::open(
            &rig.dir.path().join("engine"),
            origin(),
            &mut rig.c,
            proof,
            &rig.clock,
            &mut rig.sink,
        )
        .unwrap();
        let mut client = Conversation::reopen(disk.clone(), &mut engine).unwrap();
        if n > 0 {
            assert_eq!(
                Some(&client.turn().unwrap().receipt),
                faults.lost_receipt.as_ref()
            );
            emit(n, "done", json!(client.turn().unwrap().receipt));
        }
        loop {
            let mut line = vec![];
            let len = input
                .by_ref()
                .take(LIMIT + 1)
                .read_until(b'\n', &mut line)
                .unwrap();
            if len == 0 {
                break 'open;
            }
            assert!(len <= LIMIT as usize && line.last() == Some(&b'\n'));
            let (number, cmd, arg): (u64, String, String) = serde_json::from_slice(&line).unwrap();
            n += 1;
            assert!(n == number && n <= 192);
            let saved = disk.load().unwrap();

            let mut link = Link {
                engine: &mut engine,
                disk: &disk,
                n,
                faults: &mut faults,
            };
            let e = &mut *link.engine;
            let mut out = json!(true);
            match cmd.as_str() {
                "observe" => {
                    let rows = client.transcript(&mut link);
                    let cp = disk.load().unwrap();
                    out = if !link.engine.evidence.read {
                        assert!(rows.is_err());
                        client.invalidate(cp.floor, cp.epoch).unwrap();
                        json!({"complete":true,"sequence":cp.head+1,"access":false,"identity":identity(),"withdrawal":{"through":cp.epoch,"floor":cp.floor+1}})
                    } else if link.faults.offline {
                        Value::Null
                    } else {
                        let records = rows.unwrap().iter().map(record).collect::<Vec<_>>();
                        json!({"access":true,"identity":identity(),"sequence":cp.head+1,"complete":true,
                        "grant":cp.epoch,"limit":4096,"available":true,"example":([BODY,NEXT,BODY].get(cp.used.len())),"records":records,"local":{"request":cp.outbound.as_ref().map(question),"stop":cp.stop}})
                    }
                }
                "submit" => {
                    let expected = [BODY, NEXT, BODY].get(saved.used.len()).copied();
                    if expected != Some(arg.as_str()) || !e.evidence.read || link.faults.offline {
                        out = if e.evidence.read && !link.faults.offline {
                            json!({"expected":expected.unwrap_or("")})
                        } else {
                            json!(false)
                        }
                    } else {
                        let index = saved.used.len() + 1;
                        let mut approved = message();
                        approved.body = expected.unwrap().into();
                        approved.route = e.evidence.actual.clone();
                        approved.revision = index.to_string();
                        approved.intent = format!("send-{index}");
                        approved.approval = format!("approval-{index}");
                        e.evidence.approved = approved.clone();
                        client.edit(arg).unwrap();
                        let result =
                            client.submit_draft(&mut link, approved.route, approved.approval);
                        out = json!(format!("{result:?}"));
                        // The client may have lost its receipt. Dispatch from committed Engine state.
                        let e = &mut *link.engine;
                        let turn = observe(e, &approved.intent);
                        if let Some(t) = turn.target.clone() {
                            assert!(active.is_none());
                            if let Some(old) = &previous {
                                assert_eq!(old.generation, t.generation);
                                assert_eq!(old.host_generation, t.host_generation);
                                assert_ne!(old.attempt, t.attempt);
                                assert_eq!(
                                    client.stop_attempt(e, &old.attempt),
                                    Err(Hold::Conflict)
                                );
                                let stamp = e.issue();
                                assert_eq!(
                                    e.exchange(
                                        &stamp,
                                        Operation::Interrupt {
                                            intent: turn.message.intent.clone(),
                                            target: old.clone(),
                                            key: "wrong".into()
                                        }
                                    ),
                                    Err(Hold::Conflict)
                                );
                                assert_eq!(disk.load().unwrap().stop, None);
                                eprintln!(
                            "same-generation stale interruption rejected by client and Engine"
                        );
                            }
                            previous = Some(t.clone());

                            e.stage(&t, Step::Claim).unwrap();
                            e.stage(&t, Step::Launch).unwrap();
                            let mut slot = live.borrow_mut();
                            let host = slot.as_mut().unwrap();
                            let cell = &sources[index - 1];
                            cell.set(source(turn, host)).unwrap();
                            let src = cell.get().unwrap();
                            let (mut d, bytes) = prepare(e, src, host);
                            if let Err(reason) = release(e, src, host, &mut d, &bytes) {
                                // A failed confirmation must not turn into another dispatch.
                                assert!(host.cancel());
                                close_peer(host);
                                e.stage(&src.target, Step::Lost).unwrap();
                                slot.take();
                                eprintln!("release held {reason:?}, observe only");
                                emit(n, "done", out);
                                continue;
                            }
                            read_cut(host, &mut d, 12);
                            assert_eq!(seal(e, src, host, &d, false).unwrap(), (12, index + 1));
                            active = Some((src, d));
                        } else {
                            assert!(turn.has(Refused));
                        }
                    }
                }
                "interrupt" => {
                    let result = client.stop_attempt(&mut link, &arg);
                    out = json!(format!("{result:?}"));
                    if result.is_ok() {
                        let (src, d) = active.as_mut().unwrap();
                        let key = disk.load().unwrap().stop.unwrap();
                        let mut slot = live.borrow_mut();
                        let h = slot.as_mut().unwrap();
                        interrupt(link.engine, src, h, d, &key).unwrap();
                        read_cut(h, d, 15);
                    }
                }
                "lose" => {
                    assert!(saved.used.is_empty());
                    link.faults.lose = true
                }
                "reopen" => {
                    assert!(link.faults.offline);
                    // Reject a damaged replacement. The original checkpoint remains untouched.
                    let damaged = Disk(disk.0.with_extension("damaged"));
                    fs::write(&damaged.0, b"{").unwrap();
                    assert!(matches!(
                        Conversation::reopen(damaged, e),
                        Err(Hold::Integrity)
                    ));
                    assert_eq!(saved, disk.load().unwrap());
                    eprintln!("external recovery rejected damaged copy, retained original");
                    link.faults.offline = false;
                    proof = std::mem::replace(&mut e.evidence, evidence());
                    continue 'open;
                }
                "withdraw" => link.faults.withdraw = true,
                "restore" => {
                    e.evidence.actual.epoch += 1;
                    e.evidence.read = true
                }
                "deny" => e.evidence.eligible = false,
                "drain" => {
                    let (src, mut d) = active.take().unwrap();
                    let mut host = live.borrow_mut().take().unwrap();
                    if !d.done() {
                        assert!(host.deliver());
                    }
                    close_peer(&mut host);
                    d.finish(&host.session()).unwrap();
                    assert_eq!(host.status().closure, Closure::Clean);
                    equivalent(&host, src, false);
                    assert!(observe(e, &src.message.intent).answer().is_none());
                    let counts = seal(e, src, &mut host, &d, false).unwrap();
                    assert_eq!(
                        counts,
                        if src.message.body == BODY {
                            (17, 6)
                        } else {
                            (15, 6)
                        }
                    );
                    let turn = observe(e, &src.message.intent);
                    assert!(turn.has(Completed));
                    eprintln!(
                        "{} receipt={} observed={:?}",
                        src.message.intent, turn.receipt, turn.facts
                    );
                    let frames = host.writes();
                    let starts = frames
                        .iter()
                        .filter(|b| {
                            serde_json::from_slice::<Value>(b).unwrap()["method"] == "turn/start"
                        })
                        .count();
                    assert_eq!(starts, 1);
                    writes += starts;
                    e.stage(&src.target, Step::Exit).unwrap();
                    e.stage(&src.target, reclaim()).unwrap();
                }
                "finish" => {
                    emit(n, "done", json!(true));
                    break 'open;
                }
                _ => panic!("unknown runner input"),
            }
            emit(n, "done", out)
        }
    }
    eprintln!(
        "effects launch={} write={} cancel={}",
        rig.sink.starts.len(),
        writes,
        rig.sink.stops.len()
    );
    assert_eq!(rig.sink.starts.len(), writes);
    assert!(live.borrow().is_none() && active.is_none());
    if !rig.sink.stops.is_empty() {
        assert_eq!(rig.sink.stops, rig.sink.starts[1..2]);
    }
    rig.dir.close().unwrap();
}
fn identity() -> Value {
    let o = origin();
    json!({"engine":o.engine,"authority":o.actor,"stream":o.scope,"history":o.history})
}

#[cfg(test)]
#[path = "joined.rs"]
mod joined;

#[cfg(all(s51_supervised, s6_live))]
#[path = "attended.rs"]
pub(super) mod attended;
