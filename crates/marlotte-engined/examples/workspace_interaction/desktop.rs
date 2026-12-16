//! Private offline desktop entry. One inherited input/output pair, no listener.
//! The supervising process owns the timer and drains even on desktop EOF.
use super::*;
use std::{
    sync::mpsc,
    time::{Duration, Instant},
};

// Keep the fixture comfortably below the Engine record, audit and byte caps.
const TURNS: usize = 12;
fn output(n: u64, v: Value) {
    // A lost renderer must not abort a committed attempt.
    let _ = writeln!(std::io::stdout().lock(), "{}", json!([n, v]));
}
fn snapshot(
    client: &mut Conversation<Disk>,
    e: &mut Disposable,
    disk: &Disk,
) -> Result<Value, Hold> {
    let cp = disk.load()?;
    e.desktop_room(&cp.used)?;
    let turns = client.transcript(e)?;
    let cp = disk.load()?;
    let full = !e.desktop_room(&cp.used)?;
    let records = turns.iter().map(record).collect::<Vec<_>>();
    Ok(
        json!({"access":true,"identity":identity(),"sequence":cp.head+1,"complete":true,
      "grant":cp.epoch,"limit":4096,"available":!full && records.len()<TURNS,
      "records":records,"local":{"storageFull":full,"request":cp.outbound.as_ref().map(question),"stop":cp.stop}}),
    )
}
pub(crate) fn desktop() -> Result<(), Hold> {
    let dir = std::env::current_dir().map_err(|_| Hold::Storage)?;
    let lock = fs::File::open(&dir).map_err(|_| Hold::Storage)?;
    lock.try_lock().map_err(|_| Hold::Busy)?;
    let fresh = fs::read_dir(&dir)
        .map_err(|_| Hold::Storage)?
        .next()
        .is_none();
    if fresh && std::env::var("D22_NEW").as_deref() != Ok("1") {
        return Err(Hold::Integrity);
    }
    let mut custody = SyntheticCustody::desktop(&dir, fresh)?;
    let disk = if fresh {
        Disk::create(&dir, origin())
    } else {
        Disk(dir.join("checkpoint"))
    };
    let mut sink = Host {
        mode: Some(Mode::Delayed),
        ..Host::default()
    };
    let live = sink.live.clone();
    let clock = ManualClock::new(OffsetDateTime::UNIX_EPOCH);
    let mut engine = Disposable::open(
        &dir.join("engine"),
        origin(),
        &mut custody,
        evidence(),
        &clock,
        &mut sink,
    )?;
    let e = &mut engine;
    let prior = disk.load()?;
    if prior.origin != origin() {
        return Err(Hold::Integrity);
    }
    e.desktop_room(&prior.used)?;
    let mut client = Conversation::reopen(disk.clone(), e)?;

    if let Some(t) = client.turn() {
        if !t.resolved() && !t.has(Refused) && !t.has(Reclaimed) && !t.has(Lost) {
            // The old supervisor cannot attest to release or reclamation.
            // Never relaunch on reopen, even before a known release.
            e.stage(t.target.as_ref().ok_or(Hold::Integrity)?, Step::Lost)?;
        }
    }
    output(0, snapshot(&mut client, e, &disk)?);
    let (tx, rx) = mpsc::sync_channel(1);
    std::thread::spawn(move || {
        let mut input = std::io::stdin().lock();
        loop {
            let mut line = Vec::new();
            if input
                .by_ref()
                .take(LIMIT + 1)
                .read_until(b'\n', &mut line)
                .is_err()
                || line.len() > LIMIT as usize
                || line.last() != Some(&b'\n')
            {
                break;
            }
            let Ok(command) = serde_json::from_slice::<(u64, String, String, u64)>(&line) else {
                break;
            };
            if tx.send(command).is_err() {
                break;
            }
        }
    });
    let sources: [OnceCell<rx::Source>; TURNS] = Default::default();
    let mut active: Option<(&rx::Source, Driver<'_>, Instant)> = None;
    let mut sequence = 0;
    loop {
        let mut n = 0;
        let mut eof = false;
        let next = if let Some((_, _, until)) = &active {
            match rx.recv_timeout(until.saturating_duration_since(Instant::now())) {
                Ok(cmd) => Some(cmd),
                Err(reason) => {
                    eof = reason == mpsc::RecvTimeoutError::Disconnected;
                    None
                }
            }
        } else {
            rx.recv().ok()
        };
        if let Some((number, cmd, arg, revision)) = next {
            sequence += 1;
            if number != sequence {
                return Err(Hold::Conflict);
            }
            n = number;
            match cmd.as_str() {
                "submit" if active.is_none() => {
                    let cp = disk.load()?;
                    if cp.used.len() >= sources.len()
                        || !e.desktop_room(&cp.used)?
                        || arg.trim().is_empty()
                        || arg.len() > 4096
                        || revision == 0
                        || cp.outbound.as_ref().is_some_and(|q| {
                            q.revision.parse::<u64>().map_or(true, |r| revision <= r)
                        })
                    {
                        output(n, Value::Null);
                        continue;
                    }
                    let mut nonce = [0u8; 16];
                    fs::File::open("/dev/urandom")
                        .and_then(|mut f| f.read_exact(&mut nonce))
                        .map_err(|_| Hold::Storage)?;
                    let id = format!("{:032x}", u128::from_ne_bytes(nonce));
                    let mut m = message();
                    m.intent = id.clone();
                    m.approval = format!("approval-{id}");
                    m.revision = revision.to_string();
                    m.body = arg;
                    e.evidence.approved = m.clone();
                    client.edit(m.body.clone())?;
                    client.send(e, m)?;
                    let turn = client.turn().ok_or(Hold::Unknown)?.clone();
                    if let Some(t) = turn.target.clone() {
                        e.stage(&t, Step::Claim)?;
                        e.stage(&t, Step::Launch)?;
                        let mut slot = live.borrow_mut();
                        let h = slot.as_mut().ok_or(Hold::Unknown)?;
                        let src = sources[cp.used.len()].get_or_init(|| source(turn, h));
                        let (mut d, bytes) = prepare_thread(e, src, h)?;
                        release(e, src, h, &mut d, &bytes)?;
                        observe(h, &mut d, 14)?;
                        seal(e, src, h, &d, false)?;
                        active = Some((src, d, Instant::now() + Duration::from_millis(1800)));
                    }
                    output(n, snapshot(&mut client, e, &disk)?);
                    continue;
                }
                "interrupt"
                    if active
                        .as_ref()
                        .is_some_and(|(src, _, _)| src.target.attempt == arg) =>
                {
                    client.stop_attempt(e, &arg)?;
                    let (src, d, _) = active.as_mut().unwrap();
                    let key = disk.load()?.stop.ok_or(Hold::Unknown)?;
                    let mut slot = live.borrow_mut();
                    let h = slot.as_mut().ok_or(Hold::Unknown)?;
                    interrupt(e, src, h, d, &key)?;
                    observe(h, d, 16)?;
                }
                _ => {
                    output(n, Value::Null);
                    continue;
                }
            }
        }
        let Some((src, mut d, _)) = active.take() else {
            break;
        };
        let mut h = live.borrow_mut().take().ok_or(Hold::Unknown)?;
        if !d.done() && !h.deliver() {
            return Err(Hold::Unknown);
        }
        close_peer(&mut h);
        d.finish(&h.session()).map_err(|_| Hold::Integrity)?;
        seal(e, src, &mut h, &d, false)?;
        e.stage(&src.target, Step::Exit)?;
        e.stage(&src.target, reclaim())?;
        output(n, snapshot(&mut client, e, &disk)?);
        if eof {
            break;
        }
    }
    Ok(())
}

// Each attempt starts a fresh ephemeral thread. History is a local
// projection only. No restore or release path serializes previous turns.
pub(super) fn prepare_thread<'a>(
    e: &mut Disposable,
    src: &'a rx::Source,
    h: &mut Peer,
) -> Result<(Driver<'a>, Vec<u8>), Hold> {
    rx::bind(e, src)?;
    let mut boot =
        crate::codex_text::Bootstrap::new(&h.session(), "/empty").map_err(|_| Hold::Integrity)?;
    for cut in [0, 2, 2, 3, 4, 5, 7, 8] {
        if cut != 0 && !h.wait_frames(cut) {
            return Err(Hold::Unknown);
        }
        let ready = rx::setup(e, src, || {
            boot.setup(&mut h.session()).map_err(|_| Hold::Integrity)
        })?;
        if ready != (cut == 8) {
            return Err(Hold::Integrity);
        }
    }
    let mut driver = boot
        .attach(src, &h.session())
        .map_err(|_| Hold::Integrity)?;
    let bytes = driver.start(&h.session()).map_err(|_| Hold::Integrity)?;
    Ok((driver, bytes))
}

pub(super) fn observe(h: &mut Peer, d: &mut Driver, cut: usize) -> Result<(), Hold> {
    if !h.wait_frames(cut) {
        return Err(Hold::Unknown);
    }
    d.read(&h.session()).map_err(|_| Hold::Integrity)?;
    Ok(())
}
