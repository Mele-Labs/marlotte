//! Disabled, supervised D3 exercise. EOF detaches presentation, never retries work.
use super::*;
use marlotte_engine::api::interaction::assignment::*;
use std::{
    sync::mpsc,
    time::{Duration, Instant},
};
#[path = "development_host.rs"]
mod host;

fn projection(e: &Disposable, a: &Allocation) -> Result<Value, Hold> {
    checked_view(a, e.view(a)?)
}
fn checked_view(a: &Allocation, v: Snapshot) -> Result<Value, Hold> {
    let mut out = json!(v);
    if matches!(v.state.as_str(), "idle" | "review") && host::current(a, &v).is_err() {
        out["state"] = json!("blocked");
        out["verification"] = json!("unknown");
        out["preview"] = Value::Null;
        out["reason"] = json!("Allocation unavailable or changed");
    }
    Ok(out)
}
fn output(n: u64, value: Value) {
    let _ = writeln!(std::io::stdout().lock(), "{}", json!([n, "done", value]));
}
fn input() -> mpsc::Receiver<(u64, String, Value)> {
    let (tx, rx) = mpsc::sync_channel(1);
    std::thread::spawn(move || {
        let mut stdin = std::io::stdin().lock();
        loop {
            let mut buf = Vec::new();
            if stdin
                .by_ref()
                .take(LIMIT + 1)
                .read_until(b'\n', &mut buf)
                .is_err()
                || buf.len() > LIMIT as usize
                || buf.last() != Some(&b'\n')
            {
                break;
            }
            let Ok(command) = serde_json::from_slice(&buf) else {
                break;
            };
            if tx.send(command).is_err() {
                break;
            }
        }
    });
    rx
}
#[cfg(d3_attended)]
fn output_connection(model: &str, plan: &str, account: &str) {
    let _ = writeln!(
        std::io::stdout().lock(),
        "{}",
        json!([0,"connection",{"model":model,"plan":plan,"account":account}])
    );
}
pub fn run_assignment() -> Result<(), Hold> {
    let dir = std::env::current_dir().map_err(|_| Hold::Storage)?;
    let a: Allocation =
        serde_json::from_str(&std::env::var("D3_ALLOCATION").map_err(|_| Hold::Denied)?)
            .map_err(|_| Hold::Invalid)?;
    #[cfg(d3_mounted)]
    if cfg!(c2_fixture) || std::env::var("D22_NEW").as_deref() != Ok("1") {
        let mut arm = [0; 10];
        std::io::stdin()
            .lock()
            .read_exact(&mut arm)
            .map_err(|_| Hold::Denied)?;
        if &arm != b"S61-armed\n" {
            return Err(Hold::Denied);
        }
    }
    let lock = fs::File::open(&dir).map_err(|_| Hold::Storage)?;
    lock.try_lock().map_err(|_| Hold::Busy)?;
    let fresh = fs::read_dir(&dir)
        .map_err(|_| Hold::Storage)?
        .next()
        .is_none();
    if fresh && std::env::var("D22_NEW").as_deref() != Ok("1") {
        return Err(Hold::Integrity);
    }
    #[cfg(d3_mounted)]
    if fresh != (std::env::var("D22_NEW").as_deref() == Ok("1")) {
        return Err(Hold::Integrity);
    }
    #[cfg(d3_mounted)]
    if !fresh {
        #[cfg(d3_attended)]
        {
            let trial = PathBuf::from(option_env!("S61_TRIAL_DIR").ok_or(Hold::Denied)?);
            if !trial.join("consumed").is_file() || trial.join("window").exists() {
                return Err(Hold::Denied);
            }
        }
        let disk = Disk(dir.join("checkpoint"));
        for (index, (n, op, value)) in input().iter().enumerate() {
            if index >= 512 || n != index as u64 + 1 || op != "observe" || value != json!({}) {
                return Err(Hold::Denied);
            }
            let cp = disk.load()?;
            if cp.origin != origin() {
                return Err(Hold::Integrity);
            }
            let view =
                marlotte_engine::interaction::assignment::retained(&dir, &cp.origin, &a, &cp.used)?;
            output(n, checked_view(&a, view)?);
        }
        return Ok(());
    }
    #[cfg(d3_attended)]
    let grant = attended::qualification(
        &mut std::io::stdin().lock(),
        dir.parent().ok_or(Hold::Denied)?.to_owned(),
        PathBuf::from(std::env::var_os("HOME").ok_or(Hold::Denied)?),
    )?;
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
    #[cfg(not(d3_mounted))]
    let live = sink.live.clone();
    #[cfg(not(d3_mounted))]
    let clock = ManualClock::new(OffsetDateTime::UNIX_EPOCH);
    let mut proof = evidence();
    #[cfg(d3_mounted)]
    let clock = marlotte_engine::SystemClock;
    #[cfg(d3_mounted)]
    let mut cwd = PathBuf::new();
    #[cfg(d3_mounted)]
    let mut setup = None;
    #[cfg(d3_mounted)]
    let mut channel = None;
    #[cfg(d3_mounted)]
    let started = Instant::now();
    #[cfg(d3_mounted)]
    {
        let now = OffsetDateTime::now_utc().unix_timestamp();
        proof.valid_until = now + 420;
        proof.submit = false;
        // A reopened desktop may inspect, never launch a replacement.
        if fresh {
            #[cfg(d3_attended)]
            let mut h = crate::channel::Live::launch(grant).map_err(|_| Hold::Unknown)?;
            #[cfg(c2_fixture)]
            let scratch = dir.parent().ok_or(Hold::Invalid)?.to_owned();
            #[cfg(c2_fixture)]
            let mut h = crate::channel::Live::launch(crate::channel::Bootstrap {
                started,
                home: scratch.clone(),
                scratch,
                image_sha256: attended::PIN.into(),
                version: "0.178.0-alpha.5".into(),
                capacity_reserved: true,
                startup_approved: true,
                trusted_runtime: true,
                managed_chatgpt: true,
            })
            .map_err(|_| Hold::Unknown)?;
            cwd = h.cwd().to_owned();
            let boot = attended::bootstrap(&mut h, &cwd, started)?;
            let snap = boot.snapshot().map_err(|_| Hold::Integrity)?;
            #[cfg(d3_attended)]
            output_connection(snap.model, snap.plan, snap.account);
            let route = &mut proof.actual;
            route.model = snap.model.into();
            route.account = snap.account.into();
            route.generation = 1;
            route.expires = now + 110;
            route.input_limit = marlotte_engine::interaction::assignment::NATIVE.len();
            route.payer = "managed-chatgpt".into();
            route.connection = h.stream().target.to_string();
            proof.host_generation = u64::from(h.pid());
            proof.eligible = snap.eligible;
            proof.approved.route = route.clone();
            proof.submit = true;
            setup = Some(boot);
            channel = Some(Rc::new(RefCell::new(h)));
            sink.channel = channel.clone();
        }
    }
    let mut engine = Disposable::open(
        &dir.join("engine"),
        origin(),
        &mut custody,
        proof,
        &clock,
        &mut sink,
    )?;
    let e = &mut engine;
    if disk.load()?.origin != origin() {
        return Err(Hold::Integrity);
    }
    e.enroll(&a, fresh)?;
    let mut client = Conversation::reopen(disk.clone(), e)?;
    e.desktop_room(&disk.load()?.used)?;
    if let Some(t) = client.turn() {
        if !t.resolved() && !t.has(Lost) && !t.has(Reclaimed) {
            e.stage(t.target.as_ref().ok_or(Hold::Integrity)?, Step::Lost)?;
        }
    }
    let slots: [OnceCell<rx::Source>; 2] = Default::default();
    let commands = input();
    let mut seq = 0;
    let mut active: Option<(&rx::Source, Driver<'_>)> = None;
    let mut due: Option<Instant> = None;
    let mut verification_deadline = None;
    #[cfg(d3_mounted)]
    let mut pending_stop = None;
    let mut detached = false;
    let mut deferred = None;
    loop {
        let next = if deferred.is_some() {
            deferred.take()
        } else if detached {
            None
        } else if let Some(t) = due {
            match commands.recv_timeout(t.saturating_duration_since(Instant::now())) {
                Ok(v) => Some(v),
                Err(mpsc::RecvTimeoutError::Timeout) => None,
                Err(_) => {
                    detached = true;
                    None
                }
            }
        } else {
            #[cfg(d3_mounted)]
            if setup.is_some() {
                commands
                    .recv_timeout(Duration::from_secs(105).saturating_sub(started.elapsed()))
                    .ok()
            } else {
                commands.recv().ok()
            }
            #[cfg(not(d3_mounted))]
            {
                commands.recv().ok()
            }
        };
        let mut stop = None;
        let mut reply = 0;
        if let Some((n, op, value)) = next {
            seq += 1;
            if n != seq || n > 512 {
                return Err(Hold::Invalid);
            }
            reply = n;
            match op.as_str() {
                "observe" if value == json!({}) => {}
                "submit" => {
                    #[cfg(d3_mounted)]
                    if !fresh || setup.is_none() || started.elapsed().as_secs() >= 105 {
                        output(n, Value::Null);
                        continue;
                    }
                    let Ok(req) = serde_json::from_value::<Request>(value) else {
                        output(n, Value::Null);
                        continue;
                    };
                    let before = e.view(&a)?;
                    if host::current(&a, &before).is_err() || !e.desktop_room(&disk.load()?.used)? {
                        output(n, Value::Null);
                        continue;
                    }
                    match e.admit_work(req.clone()) {
                        Ok(false) => {
                            output(n, projection(e, &a)?);
                            continue;
                        }
                        Err(Hold::Conflict | Hold::Denied) => {
                            output(n, Value::Null);
                            continue;
                        }
                        Err(err) => return Err(err),
                        Ok(true) => {}
                    }
                    let index = disk.load()?.used.len();
                    let mut m = message();
                    m.approval = format!("proposal-{}", req.intent);
                    m.intent = req.intent;
                    m.body = req.body;
                    m.revision = e
                        .view(&a)?
                        .instructions
                        .last()
                        .ok_or(Hold::Integrity)?
                        .revision
                        .to_string();
                    #[cfg(d3_mounted)]
                    {
                        m.route = e.evidence.actual.clone();
                    }
                    e.evidence.approved = m.clone();
                    client.edit(m.body.clone())?;
                    client.send(e, m)?;
                    let turn = client.turn().ok_or(Hold::Unknown)?.clone();
                    let target = turn.target.clone().ok_or(Hold::Denied)?;
                    e.stage(&target, Step::Claim)?;
                    e.stage(&target, Step::Launch)?;
                    #[cfg(not(d3_mounted))]
                    let (src, driver) = {
                        let mut slot = live.borrow_mut();
                        let h = slot.as_mut().ok_or(Hold::Unknown)?;
                        let src = slots
                            .get(index)
                            .ok_or(Hold::Busy)?
                            .get_or_init(|| source(turn, h));
                        let (mut driver, wire) = desktop::prepare_thread(e, src, h)?;
                        release(e, src, h, &mut driver, &wire)?;
                        desktop::observe(h, &mut driver, if cfg!(d3_native) { 18 } else { 14 })?;
                        seal(e, src, h, &driver, false)?;
                        (src, driver)
                    };
                    #[cfg(d3_mounted)]
                    let (src, driver) = {
                        let mut h = channel.as_ref().ok_or(Hold::Denied)?.borrow_mut();
                        let mut boot = setup.take().ok_or(Hold::Denied)?;
                        boot.read(&h.session()).map_err(|_| Hold::Integrity)?;
                        let snap = boot.snapshot().map_err(|_| Hold::Integrity)?;
                        if !snap.eligible
                            || snap.auth_mode != "chatgpt"
                            || snap.resets_at.is_some_and(|x| {
                                x <= OffsetDateTime::now_utc().unix_timestamp() as u64
                            })
                        {
                            return Err(Hold::Denied);
                        }
                        let stream = h.stream().clone();
                        let src = slots
                            .get(index)
                            .ok_or(Hold::Busy)?
                            .get_or_init(|| rx::Source {
                                origin: origin(),
                                target: target.clone(),
                                message: turn.message,
                                peer: format!("codex/{}", h.pid()),
                                incarnation: stream.incarnation,
                                principal: snap.principal.to_owned(),
                            });
                        rx::bind(e, src)?;
                        let mut driver = boot
                            .attach(src, &h.session())
                            .map_err(|_| Hold::Integrity)?;
                        let seen = h.status().last;
                        let wire = driver.start(&h.session()).map_err(|_| Hold::Integrity)?;
                        let thread = driver.thread().ok_or(Hold::Integrity)?.to_owned();
                        host::current(&a, &e.view(&a)?)?;
                        rx::release(e, src, &thread, &wire, |bytes| {
                            if started.elapsed().as_secs() >= 110 || h.status().last != seen {
                                return false;
                            }
                            let outcome = h.release(&stream, &target, bytes, seen);
                            driver.confirm(&h.session(), bytes, outcome).is_ok()
                        })?;
                        e.work_transmitted()?;
                        (src, driver)
                    };
                    #[cfg(not(d3_mounted))]
                    e.work_started()?;
                    active = Some((src, driver));
                    due = Some(
                        Instant::now()
                            + Duration::from_millis(if cfg!(d3_mounted) { 35 } else { 650 }),
                    );
                }
                "interrupt" => {
                    let v = e.view(&a)?;
                    if due.is_none() || v.attempt.is_none() || value != json!({"attempt":v.attempt})
                    {
                        output(n, Value::Null);
                        continue;
                    }
                    stop = v.attempt;
                }
                _ => {
                    output(n, Value::Null);
                    continue;
                }
            }
        } else if due.is_none() {
            break;
        }
        if stop.is_some() || due.is_some_and(|t| detached || Instant::now() >= t) {
            if let Some((src, mut d)) = active.take() {
                #[cfg(not(d3_mounted))]
                {
                    if let Some(attempt) = stop.as_deref() {
                        client.stop_attempt(e, attempt)?;
                        let key = disk.load()?.stop.ok_or(Hold::Unknown)?;
                        let mut slot = live.borrow_mut();
                        let peer = slot.as_mut().ok_or(Hold::Unknown)?;
                        interrupt(e, src, peer, &mut d, &key)?;
                        desktop::observe(peer, &mut d, if cfg!(d3_native) { 20 } else { 16 })?;
                    }
                    let mut h = live.borrow_mut().take().ok_or(Hold::Unknown)?;
                    if !d.done() && !h.deliver() {
                        return Err(Hold::Unknown);
                    }
                    close_peer(&mut h);
                    d.finish(&h.session()).map_err(|_| Hold::Integrity)?;
                    seal(e, src, &mut h, &d, false)?;
                }
                #[cfg(d3_mounted)]
                {
                    if let Some(attempt) = stop.take() {
                        if disk.load()?.stop.is_none() {
                            client.stop_attempt(e, &attempt)?;
                            pending_stop = disk.load()?.stop;
                        }
                    }
                    let mut h = channel.as_ref().ok_or(Hold::Unknown)?.borrow_mut();
                    let previous = e.view(&a)?.sequence;
                    let step = (|| -> Result<bool, Hold> {
                        if started.elapsed().as_secs() >= 110 {
                            return Err(Hold::Unknown);
                        }
                        d.read(&h.session()).map_err(|_| Hold::Integrity)?;
                        if d.can_interrupt() {
                            if let Some(key) = pending_stop.take() {
                                rx::interrupt(e, src, &key, || {
                                    d.interrupt(&mut h.session(), &key)
                                        .map_err(|_| Hold::Integrity)
                                })?;
                            }
                        }
                        if d.done() {
                            if !h.close() {
                                return Err(Hold::Unknown);
                            }
                            d.finish(&h.session()).map_err(|_| Hold::Integrity)?;
                        }
                        let before = h.status().covered;
                        attended::accept(e, src, &mut h, &d, d.done())?;
                        if (d.done() || h.status().covered > before)
                            && e.view(&a)?.state == "accepted"
                        {
                            // Acknowledgement may arrive long before a completed tool item.
                            if d.done()
                                || h.originals()
                                    .iter()
                                    .take(h.status().covered)
                                    .skip(before)
                                    .any(|f| {
                                        serde_json::from_slice::<Value>(&f.bytes).is_ok_and(|v| {
                                            v["method"] == "item/completed"
                                                && v["params"]["item"]["status"] == "completed"
                                                && v["params"]["item"]["type"] == "fileChange"
                                        })
                                    })
                            {
                                e.work_started()?;
                            }
                        }
                        Ok(d.done())
                    })();
                    match step {
                        Ok(false) => {
                            active = Some((src, d));
                            due = Some(Instant::now() + Duration::from_millis(35));
                            if !detached {
                                if reply != 0 || e.view(&a)?.sequence != previous {
                                    output(reply, projection(e, &a)?)
                                }
                            } else {
                                std::thread::sleep(Duration::from_millis(30));
                            }
                            continue;
                        }
                        Err(_) => {
                            h.cancel();
                            e.stage(&src.target, Step::Lost)?;
                            e.hold_work("Provider outcome unconfirmed. Inspect the checkout before continuing.")?;
                            due = None;
                            if !detached {
                                output(reply, projection(e, &a)?)
                            }
                            continue;
                        }
                        Ok(true) => {}
                    }
                    if disk.load()?.stop.is_some() {
                        stop = Some(src.target.attempt.clone())
                    }
                    let summary = h.summary();
                    eprintln!(
                        "assignment writes={} frames={} covered={} clean={} reclaimed={}",
                        summary.writes,
                        summary.frames,
                        summary.covered,
                        summary.clean,
                        summary.reclaimed
                    );
                }
                if let Some((position, u)) = d.usage().last() {
                    eprintln!(
                        "usage intent={} frame={} last_tokens={} cumulative_tokens={}",
                        src.message.intent, position, u.last.total_tokens, u.total.total_tokens
                    );
                }
                e.stage(&src.target, Step::Exit)?;
                e.stage(&src.target, reclaim())?;
                client.resume(e)?;
                verification_deadline = Some(Instant::now() + Duration::from_secs(300));
                // A stopped provider may have already modified source. Collect only a checkpoint.
                if cfg!(d3_native) && stop.is_some() && host::current(&a, &e.view(&a)?).is_err() {
                    let saved = e
                        .next_work()
                        .and_then(|p| {
                            if p.kind == Kind::Checkpoint {
                                host::perform(&a, p, false, &mut || false)
                            } else {
                                Err(Hold::Denied)
                            }
                        })
                        .and_then(|r| e.receive_work(r));
                    if saved.is_err() {
                        e.hold_work("Provider stopped, source custody unconfirmed")?;
                        stop = None;
                    }
                }
            } else if stop.is_none() {
                let v = e.view(&a)?;
                let deadline = verification_deadline.ok_or(Hold::Unknown)?;
                let result = e
                    .next_work()
                    .and_then(|p| {
                        if Instant::now() >= deadline {
                            return Err(Hold::Unknown);
                        }
                        if p.kind != Kind::Checkpoint {
                            host::current(&a, &v)?;
                        }
                        host::perform(&a, p, v.usage.attempts == 2, &mut || {
                            if Instant::now() >= deadline {
                                return true;
                            }
                            // An automatic Observe must not mask a queued Stop.
                            if deferred.is_none() {
                                deferred = commands.try_recv().ok();
                                if deferred.as_ref().is_some_and(|(id, op, val)| {
                                    *id == seq + 1
                                        && *id <= 512
                                        && op == "observe"
                                        && *val == json!({})
                                }) {
                                    seq += 1;
                                    output(seq, projection(e, &a).unwrap_or(Value::Null));
                                    deferred = commands.try_recv().ok();
                                }
                            }
                            deferred.as_ref().is_some_and(|(id, op, val)| {
                                *id == seq + 1
                                    && *id <= 512
                                    && op == "interrupt"
                                    && *val == json!({"attempt":v.attempt})
                            })
                        })
                    })
                    .and_then(|r| e.receive_work(r));
                if e.view(&a)?.state == "interrupted" && deferred.is_some() {
                    seq += 1;
                    reply = seq;
                    deferred = None;
                }
                if result.is_err() {
                    e.hold_work("Host result or allocation could not be verified")?
                }
            }
            if let Some(id) = stop {
                e.stop_work(&id)?
            }
            due = matches!(
                e.view(&a)?.state.as_str(),
                "investigating" | "changed" | "verifying"
            )
            .then(|| Instant::now() + Duration::from_millis(45));
        }
        if !detached {
            output(reply, projection(e, &a)?)
        }
    }
    Ok(())
}

#[cfg(all(test, d3_native))]
#[test]
fn native_boundaries_withdrawal_before_intent_lookup() {
    let mut rig = Rig::new();
    let origin = Origin {
        engine: "studio".into(),
        history: "one".into(),
        scope: "ship".into(),
        actor: "owner".into(),
    };
    rig.c = SyntheticCustody::desktop(rig.dir.path(), true).unwrap();
    let mut engine = Disposable::open(
        &rig.dir.path().join("engine"),
        origin.clone(),
        &mut rig.c,
        evidence(),
        &rig.clock,
        &mut rig.sink,
    )
    .unwrap();
    let a = Allocation {
        ship: "demo".into(),
        repository: "greeting".into(),
        assignment: "one".into(),
        environment: "local".into(),
        baseline: "a8807331a66e14683fbacaf5fc95ff6341ca71cb".into(),
        tree: "302ee5febd04244fae68e6ffc2688cc22d42ed4c".into(),
        checkpoint: "c".repeat(40),
        root_id: "1-2".into(),
    };
    let mut wrong = a.clone();
    wrong.baseline = "0".repeat(40);
    assert_eq!(engine.enroll(&wrong, true), Err(Hold::Denied));
    engine.enroll(&a, true).unwrap();
    let r = Request {
        intent: "desktop-63".into(),
        body: marlotte_engine::interaction::assignment::NATIVE.into(),
    };
    assert_eq!(engine.admit_work(r.clone()), Ok(true));
    assert_eq!(engine.view(&a).unwrap().instructions[0].revision, 63);
    assert_eq!(engine.admit_work(r.clone()), Ok(false));
    let mut conflict = r.clone();
    conflict.body.push('!');
    assert_eq!(engine.admit_work(conflict.clone()), Err(Hold::Conflict));
    engine.evidence.submit = false;
    assert_eq!(engine.admit_work(r.clone()), Err(Hold::Denied));
    assert_eq!(engine.admit_work(conflict.clone()), Err(Hold::Denied));
    engine.evidence.submit = true;
    engine.revoke().unwrap();
    assert_eq!(engine.view(&a), Err(Hold::Denied));
    for request in [
        r,
        conflict,
        Request {
            intent: "new".into(),
            body: "other".into(),
        },
    ] {
        assert_eq!(engine.admit_work(request), Err(Hold::Denied));
    }
    engine.evidence.read = true;
    assert_eq!(engine.view(&a), Err(Hold::Denied));
    drop(engine);
    let mut new_custody = SyntheticCustody::desktop(rig.dir.path(), false).unwrap();
    let engine = Disposable::open(
        &rig.dir.path().join("engine"),
        origin,
        &mut new_custody,
        evidence(),
        &rig.clock,
        &mut rig.sink,
    )
    .unwrap();
    assert_eq!(engine.view(&a), Err(Hold::Denied));
}
