//! One attended connection. No command, environment or renderer value is an
//! attestation of startup policy, authorization or billing.
use super::*;
use crate::{
    channel::{Bootstrap, Live, Poll, StreamId},
    codex_text,
};
use marlotte_engine::{interaction::ATTENDED_MESSAGE, SystemClock};
use std::{
    process::ExitCode,
    time::{Duration, Instant},
};

pub(super) const PIN: &str = "3b5d27fa797887349bf144e55dfcd1529edb0aee72f073d0f0ec1afacc7a8b56";

pub(super) fn qualification(
    input: &mut impl Read,
    scratch: PathBuf,
    home: PathBuf,
) -> Result<Bootstrap, Hold> {
    use std::os::unix::fs::MetadataExt;
    let started = Instant::now();
    let mut registration = [0u8; 10];
    input
        .read_exact(&mut registration)
        .map_err(|_| Hold::Denied)?;
    let meta = scratch.symlink_metadata().map_err(|_| Hold::Denied)?;
    if &registration != b"S61-armed\n"
        || !scratch.starts_with("/private/tmp")
        || scratch.canonicalize().ok().as_ref() != Some(&scratch)
        || !meta.is_dir()
        || meta.mode() & 0o777 != 0o700
        || home.parent() != Some(std::path::Path::new("/Users"))
        || home.canonicalize().ok().as_ref() != Some(&home)
        || home.metadata().map_err(|_| Hold::Denied)?.uid() != meta.uid()
    {
        return Err(Hold::Denied);
    }
    // A's single-use launcher reserves capacity and pins the image before
    // C arms the group. Consume the local reservation before any bootstrap.
    let trial = PathBuf::from(option_env!("S61_TRIAL_DIR").ok_or(Hold::Denied)?);
    let slot = trial.join("window");
    let binding = format!("{}\n{}\n{}", scratch.display(), home.display(), PIN);
    if std::env::current_exe().map_err(|_| Hold::Denied)?
        != trial.join(if cfg!(any(d22_attended, d3_attended)) {
            "Marlotte Development.app/Contents/Resources/workspace_interaction"
        } else {
            "debug/examples/workspace_interaction"
        })
        || fs::read(&slot).map_err(|_| Hold::Denied)? != binding.as_bytes()
    {
        return Err(Hold::Denied);
    }
    let latch = fs::File::create_new(trial.join("consumed")).map_err(|_| Hold::Denied)?;
    latch.sync_all().map_err(|_| Hold::Storage)?;
    fs::File::open(&trial)
        .and_then(|file| file.sync_all())
        .map_err(|_| Hold::Storage)?;
    fs::remove_file(slot).map_err(|_| Hold::Denied)?;
    Ok(Bootstrap {
        started,
        home,
        scratch,
        image_sha256: PIN.into(),
        version: "0.178.0-alpha.5".into(),
        capacity_reserved: true,
        startup_approved: true,
        // S6-F grants startup only. The adapter must still prove the route.
        trusted_runtime: true,
        managed_chatgpt: true,
    })
}

fn eligible(mode: &str, allowed: bool, reset: Option<u64>, now: i64) -> bool {
    mode == "chatgpt" && allowed && reset.is_none_or(|at| i64::try_from(at).is_ok_and(|t| t > now))
}

pub(crate) fn main() -> ExitCode {
    std::panic::set_hook(Box::new(|_| eprintln!("Attended session held")));
    let Some(home) = std::env::var_os("HOME") else {
        return ExitCode::from(78);
    };
    let Ok(auth) = qualification(
        &mut std::io::stdin().lock(),
        std::env::temp_dir(),
        home.into(),
    ) else {
        eprintln!("Held before startup.");
        return ExitCode::from(78);
    };
    let result = session(auth);

    let exit = match result {
        Ok(()) => ExitCode::SUCCESS,
        Err(_) => {
            eprintln!("Session held. No replacement submission.");
            ExitCode::FAILURE
        }
    };
    eprintln!("s63 {}", codex_text::report());
    exit
}

struct Attached<'a> {
    runtime: &'a RefCell<Live>,
    stream: StreamId,
    owner: Option<Target>,
}
impl Effects for Attached<'_> {
    fn launch(&mut self, target: &Target) -> Option<Target> {
        if self.owner.is_some() || !self.runtime.borrow_mut().attach(&self.stream, target) {
            return None;
        }
        self.owner = Some(target.clone());
        self.owner.clone()
    }
    fn write(&mut self, _: &Target, _: &str, _: bool) -> Option<(Target, String)> {
        None
    }
    fn cancel(&mut self, target: &Target) {
        if self.owner.as_ref() == Some(target) {
            self.runtime.borrow_mut().request_stop()
        }
    }
}

fn session(auth: Bootstrap) -> Result<(), Hold> {
    let started = auth.started;
    let until = started + Duration::from_secs(110);
    if !(auth.trusted_runtime
        && auth.managed_chatgpt
        && auth.startup_approved
        && auth.capacity_reserved
        && Instant::now() < until)
    {
        return Err(Hold::Denied);
    }
    let dir = tempfile::tempdir_in(&auth.scratch).map_err(|_| Hold::Storage)?;
    let managed_chatgpt = auth.managed_chatgpt;
    let reserved = auth.capacity_reserved;
    let runtime = RefCell::new(Live::launch(auth).map_err(|_| Hold::Unknown)?);
    let result = interact(&runtime, dir.path(), started, managed_chatgpt, reserved);
    let mut host = runtime.into_inner();
    #[cfg(d3_probe)]
    if !host.reclaimed() {
        host.close();
    }
    #[cfg(d3_probe)]
    for frame in host.originals() {
        if let Ok(row) = serde_json::from_slice::<Value>(&frame.bytes) {
            if row["id"] != 4 {
                continue;
            }
            let v = &row["result"];
            let sandbox = &v["sandbox"];
            let roots = &sandbox["writableRoots"];
            let cwd = host.cwd().to_str().ok_or(Hold::Invalid)?;
            let kind = match sandbox["type"].as_str() {
                Some("workspaceWrite") => "workspaceWrite",
                Some("readOnly") => "readOnly",
                Some("dangerFullAccess") => "full",
                _ => "other",
            };
            let error = row["error"]["message"]
                .as_str()
                .unwrap_or("")
                .to_lowercase();
            let category = [
                "permission",
                "profile",
                "config",
                "sandbox",
                "write",
                "deny",
                "invalid",
            ]
            .into_iter()
            .find(|k| error.contains(k))
            .unwrap_or("other");
            let approval = match v["approvalPolicy"].as_str() {
                Some("on-request") => "request",
                Some("untrusted") => "untrusted",
                Some("never") => "never",
                Some("on-failure") => "failure",
                _ => "other",
            };
            let profile = &v["activePermissionProfile"];
            eprintln!("d3 reply={} native={} workspace={} legacy={} roots={} network_off={} approval={} reviewer={} profile={} instructions={} git={} error_family={}",
                v.is_object(), crate::channel::development::policy(v,cwd),
                v["runtimeWorkspaceRoots"]==json!([cwd]),kind,
                if roots==&json!([]){"default"}else if roots==&json!([cwd]){"cwd"}else{"other"},
                sandbox["networkAccess"]==false,approval,match v["approvalsReviewer"].as_str(){Some("user")=>"user", Some("auto_review")=>"auto_review",_=>"other"},
                if profile.is_null(){"null"}else if profile["id"]==":workspace"{"workspace"}else{"other"},
                if v["instructionSources"]==json!([]){"none"} else if v["instructionSources"]==json!([format!("{cwd}/AGENTS.md")]){"fixture"}else{"other"},
                if v["thread"]["gitInfo"].is_null(){"none"}else if v["thread"]["gitInfo"]["sha"]=="a8807331a66e14683fbacaf5fc95ff6341ca71cb"{"baseline"}else{"other"},
                if row.get("error").is_some(){category}else{"none"});
        }
    }
    if !host.reclaimed() && !host.cancel() {
        return Err(Hold::Unknown);
    }
    let summary = host.summary();
    eprintln!(
        "writes={} frames={} covered={} eof={} clean={} reclaimed={}",
        summary.writes,
        summary.frames,
        summary.covered,
        summary.eof,
        summary.clean,
        summary.reclaimed
    );
    dir.close().map_err(|_| Hold::Storage)?;
    result
}

fn checked<T>(op: u8, r: Result<T, codex_text::Hold>) -> Result<T, Hold> {
    r.map_err(|reason| {
        codex_text::failure(reason, op);
        Hold::Integrity
    })
}

pub(super) fn accept(
    e: &mut Disposable,
    src: &rx::Source,
    host: &mut Live,
    driver: &Driver,
    closed: bool,
) -> Result<(), Hold> {
    let status = host.status();
    let stream = host.stream().clone();
    if stream.incarnation != src.incarnation
        || stream.target.as_ref() != src.message.route.connection.as_str()
        || status.output_fault
        || status.closure == Closure::Incomplete
        || (closed
            && !(status.closure == Closure::Clean
                && status.eof
                && host.reclaimed()
                && host.exited()
                && host.exit_code() == Some(0)))
    {
        return Err(Hold::Integrity);
    }
    let decoded = match driver.decoded() {
        Err(codex_text::Hold::Incomplete) if !closed => return Ok(()),
        other => checked(if closed { 10 } else { 8 }, other)?,
    };
    if decoded.prefix.closed != closed {
        return Err(Hold::Integrity);
    }
    let n = decoded.prefix.frames.len();
    let count = decoded.prefix.observations.len();
    if !closed && n <= status.covered {
        return Ok(());
    }
    let mut originals = Vec::new();
    for f in host.originals() {
        if f.stream != stream {
            return Err(Hold::Conflict);
        }
        originals.push(rx::Frame {
            position: f.position,
            raw: f.bytes.to_vec(),
        });
    }
    // The reader can advance concurrently. Leave new frames uncredited
    // until the next complete read, never truncate a final window.
    if !closed && originals.len() > n {
        return Ok(());
    }
    let c = rx::Channel {
        source: src,
        originals: &originals,
        last: originals.len(),
        clean: closed,
        fault: false,
    };
    let credit = rx::receive(e, c, decoded)?;
    if credit.source != *src
        || credit.physical != n
        || credit.observations != count
        || !host.credit(&stream, n)
    {
        return Err(Hold::Integrity);
    }
    Ok(())
}

pub(super) fn bootstrap<'a>(
    h: &mut Live,
    cwd: &'a std::path::Path,
    started: Instant,
) -> Result<codex_text::Bootstrap<'a>, Hold> {
    eprintln!("s61 runtime");
    let mut setup = checked(
        1,
        codex_text::Bootstrap::new(&h.session(), cwd.to_str().ok_or(Hold::Invalid)?),
    )?;
    // Observe the existing private ready call budget from the earlier
    // registration point. Never treat silence as a startup notification.
    let ready_until = started + Duration::from_secs(15);
    loop {
        if Instant::now() >= ready_until {
            codex_text::failure(codex_text::Hold::Incomplete, setup.operation());
            return Err(Hold::Denied);
        }
        let last = h.status().last;
        checked(setup.operation(), setup.read(&h.session()))?;
        if let Some(slot) = setup.next_write() {
            eprintln!("s61 setup={slot}");
        }
        if Instant::now() >= ready_until {
            codex_text::failure(codex_text::Hold::Incomplete, setup.operation());
            return Err(Hold::Denied);
        }
        if checked(setup.operation(), setup.setup(&mut h.session()))? {
            break;
        }
        if setup.next_write().is_none()
            && matches!(
                h.poll(
                    last,
                    ready_until
                        .saturating_duration_since(Instant::now())
                        .min(Duration::from_millis(40))
                ),
                Poll::Eof | Poll::Incomplete
            )
        {
            codex_text::failure(codex_text::Hold::Incomplete, setup.operation());
            return Err(Hold::Unknown);
        }
    }
    let snapshot = checked(6, setup.snapshot())?;
    if !eligible(
        snapshot.auth_mode,
        snapshot.eligible,
        snapshot.resets_at,
        OffsetDateTime::now_utc().unix_timestamp(),
    ) || [
        snapshot.account,
        snapshot.principal,
        snapshot.model,
        snapshot.plan,
        snapshot.thread,
    ]
    .iter()
    .any(|x| x.trim().is_empty() || x.len() > 128 || x.chars().any(char::is_control))
    {
        return Err(Hold::Denied);
    }
    Ok(setup)
}

fn interact(
    runtime: &RefCell<Live>,
    dir: &std::path::Path,
    started: Instant,
    managed_chatgpt: bool,
    reserved: bool,
) -> Result<(), Hold> {
    let source = OnceCell::new();
    let compose = if cfg!(d22_attended) { 480 } else { 0 };
    let mut h = runtime.borrow_mut();
    let cwd = h.cwd().to_owned();
    let stream = h.stream().clone();
    let mut until = started + Duration::from_secs(110 + compose);
    let mut setup = bootstrap(&mut h, &cwd, started)?;
    let snapshot = checked(6, setup.snapshot())?;
    #[cfg(s67_presend)]
    if cfg!(d3_probe) {
        // No Engine enrollment, desktop input loop, message or release capability.
        let validated = setup.validated_frames();
        if !h.close() {
            return Err(Hold::Unknown);
        }
        let end = h.summary();
        if !end.clean
            || !end.reclaimed
            || end.uncertain
            || end.writes != 7
            || end.frames != validated
            || end.exit_code != Some(0)
            || end.deadline_killed
        {
            return Err(Hold::Integrity);
        }
        eprintln!("d3 managed=true eligible=true setup=7 zero-turn=true");
        return Ok(());
    }
    let principal = snapshot.principal.to_owned();
    let plan = snapshot.plan.to_owned();
    let thread_id = snapshot.thread.to_owned();
    let reset = snapshot.resets_at;
    let mut o = origin();
    let mut history = [0u8; 16];
    fs::File::open("/dev/urandom")
        .and_then(|mut f| f.read_exact(&mut history))
        .map_err(|_| Hold::Storage)?;
    #[cfg(d22_attended)]
    {
        let mut id = [0; 65];
        std::io::stdin()
            .lock()
            .read_exact(&mut id)
            .map_err(|_| Hold::Denied)?;
        if id[64] != b'\n' || !id[..64].iter().all(u8::is_ascii_hexdigit) {
            return Err(Hold::Denied);
        }
        o.history = String::from_utf8(id[..64].to_vec()).map_err(|_| Hold::Denied)?;
    }
    #[cfg(not(d22_attended))]
    {
        o.history = format!("{:032x}", u128::from_le_bytes(history));
    }
    let expires = OffsetDateTime::now_utc().unix_timestamp()
        + until.saturating_duration_since(Instant::now()).as_secs() as i64;
    let expires = reset.map_or(expires, |at| expires.min(at as i64));
    if expires <= OffsetDateTime::now_utc().unix_timestamp() {
        return Err(Hold::Denied);
    }
    let mut route = Route {
        recipient: "Codex".into(),
        account: snapshot.account.into(),
        payer: "managed-chatgpt".into(),
        destination: "direct".into(),
        connection: stream.target.to_string(),
        generation: 1,
        model: snapshot.model.into(),
        context: "body".into(),
        epoch: 1,
        expires,
        input_limit: if cfg!(d22_attended) {
            4096
        } else {
            ATTENDED_MESSAGE.len()
        },
        final_only: false,
    };
    let approved = Message {
        intent: "send-1".into(),
        approval: format!("owner-{}", o.history),
        source: "draft".into(),
        revision: "1".into(),
        body: if cfg!(d22_attended) {
            String::new()
        } else {
            ATTENDED_MESSAGE.into()
        },
        route: route.clone(),
    };
    let auth = Evidence {
        approved: approved.clone(),
        actual: route.clone(),
        read: true,
        submit: !cfg!(any(s67_presend, d22_attended)),
        interrupt: !cfg!(s67_presend),
        bootstrap: true,
        eligible: snapshot.eligible,
        host_owned: true,
        host_generation: u64::from(h.pid()),
        // Existing credits authorized. No separate metered billing or API fallback.
        cost_enforced: managed_chatgpt && snapshot.auth_mode == "chatgpt" && snapshot.eligible,
        reservation_intact: reserved,
        capacity_including_own: 2,
        valid_until: expires,
        reported_tokens: None,
    };
    let info = json!({"preSendOnly":cfg!(s67_presend),"connection":"ChatGPT · OpenAI","account":snapshot.account,"plan":snapshot.plan,"model":snapshot.model,"message":approved.body,"history":o.history});
    drop(h);
    let mut sink = Attached {
        runtime,
        stream: stream.clone(),
        owner: None,
    };
    let mut custody = SyntheticCustody::default();
    let mut engine = Disposable::open(
        &dir.join("engine"),
        o.clone(),
        &mut custody,
        auth,
        &SystemClock,
        &mut sink,
    )?;
    // C2 reserves the whole fresh store for this single exchange. Frame
    // bytes stay in custody. Persist positions and bounded observations,
    // never a second raw transcript. Leave C1 multi-turn admission unchanged.
    #[cfg(d22_attended)]
    if !engine.single_exchange_room()? {
        return Err(Hold::Storage);
    }
    let disk = Disk::create(dir, o.clone());
    let mut client = Conversation::reopen(disk.clone(), &mut engine)?;
    let mut faults = Faults::default();
    let mut driver = None;
    let mut setup = Some(setup);
    let mut stopping = None;
    let mut input = std::io::stdin().lock();
    for n in 1..=if cfg!(d22_attended) { 2048 } else { 512 } {
        let mut line = vec![];
        input
            .by_ref()
            .take(LIMIT + 1)
            .read_until(b'\n', &mut line)
            .map_err(|_| Hold::Unknown)?;
        if line.len() > LIMIT as usize || line.last() != Some(&b'\n') || Instant::now() >= until {
            return Err(Hold::Unknown);
        }
        #[cfg(d22_attended)]
        let (number, op, value, revision): (u64, String, String, u64) =
            serde_json::from_slice(&line).map_err(|_| Hold::Invalid)?;
        #[cfg(not(d22_attended))]
        let (number, op, value): (u64, String, String) =
            serde_json::from_slice(&line).map_err(|_| Hold::Invalid)?;
        if number != n || (n == 1 && (op != "ready" || !value.is_empty())) {
            return Err(Hold::Invalid);
        }
        #[cfg(any(s67_presend, d22_attended))]
        if cfg!(s67_presend) || (setup.is_some() && op == "observe") {
            if !matches!(op.as_str(), "ready" | "observe" | "finish") || !value.is_empty() {
                return Err(Hold::Denied);
            }
            let mut host = runtime.borrow_mut();
            let boot = setup.as_mut().ok_or(Hold::Denied)?;
            checked(6, boot.read(&host.session()))?;
            let current = checked(6, boot.snapshot())?;
            if current.principal != principal
                || current.account != route.account
                || current.plan != plan
                || current.model != route.model
                || current.thread != thread_id
                || current.resets_at != reset
                || !current.eligible
                || OffsetDateTime::now_utc().unix_timestamp() >= expires
            {
                return Err(Hold::Denied);
            }
            #[cfg(s67_presend)]
            if op == "finish" {
                let seen = boot.validated_frames();
                if !host.close() {
                    return Err(Hold::Unknown);
                }
                let end = host.summary();
                if !end.clean
                    || !end.reclaimed
                    || end.uncertain
                    || end.writes != 7
                    || end.frames != seen
                    || end.exit_code != Some(0)
                    || end.deadline_killed
                {
                    return Err(Hold::Integrity);
                }
                eprintln!("s67 sealed");
            }
        }
        let mut link = Link {
            engine: &mut engine,
            disk: &disk,
            n,
            faults: &mut faults,
        };
        let result = match (op.as_str(), value.as_str()) {
            ("ready", "") if n == 1 => info.clone(),
            ("submit", _)
                if (if cfg!(d22_attended) {
                    !value.trim().is_empty()
                        && value.len() <= 4096
                        && started.elapsed() < Duration::from_secs(480)
                } else {
                    value == ATTENDED_MESSAGE
                }) && n > 1
                    && setup.is_some()
                    && disk.load()?.used.is_empty() =>
            {
                let mut boot = setup.take().ok_or(Hold::Conflict)?;
                checked(7, boot.read(&runtime.borrow_mut().session()))?;
                let now = checked(7, boot.snapshot())?;
                if !eligible(
                    now.auth_mode,
                    now.eligible,
                    now.resets_at,
                    OffsetDateTime::now_utc().unix_timestamp(),
                ) || now.resets_at != reset
                    || now.plan != plan
                    || now.thread != thread_id
                    || OffsetDateTime::now_utc().unix_timestamp() >= expires
                    || now.model != route.model
                    || now.principal != principal
                    || now.account != route.account
                {
                    return Err(Hold::Denied);
                }
                client.edit(value.clone())?;
                #[cfg(not(d22_attended))]
                client.submit_draft(&mut link, route.clone(), approved.approval.clone())?;
                #[cfg(d22_attended)]
                {
                    if revision == 0 || revision > 9_007_199_254_740_991 {
                        return Err(Hold::Invalid);
                    }
                    until = until.min(Instant::now() + Duration::from_secs(110));
                    route.expires = expires.min(OffsetDateTime::now_utc().unix_timestamp() + 110);
                    let grant = Message {
                        body: value,
                        revision: revision.to_string(),
                        route: route.clone(),
                        ..approved.clone()
                    };
                    let evidence = &mut link.engine.evidence;
                    evidence.approved = grant.clone();
                    evidence.actual = route.clone();
                    evidence.valid_until = route.expires;
                    evidence.submit = true;
                    client.send(&mut link, grant)?;
                }
                let turn = client.turn().ok_or(Hold::Unknown)?;
                let target = turn.target.clone().ok_or(Hold::Denied)?;
                let e = &mut *link.engine;
                e.stage(&target, Step::Claim)?;
                e.stage(&target, Step::Launch)?;
                let mut host = runtime.borrow_mut();
                let src = source.get_or_init(|| rx::Source {
                    origin: o.clone(),
                    target: target.clone(),
                    message: turn.message.clone(),
                    peer: format!("codex/{}", host.pid()),
                    incarnation: stream.incarnation,
                    principal: principal.clone(),
                });
                rx::bind(e, src)?;
                let mut d = checked(7, boot.attach(src, &host.session()))?;
                let validated = host.status().last;
                let wire = checked(7, d.start(&host.session()))?;
                let thread = d.thread().ok_or(Hold::Integrity)?.to_owned();
                let released = rx::release(e, src, &thread, &wire, |bytes| {
                    if Instant::now() >= until
                        || OffsetDateTime::now_utc().unix_timestamp() >= route.expires
                        || host.status().last != validated
                        || host.stream() != &stream
                    {
                        return false;
                    }
                    eprintln!("s61 release");
                    let outcome = host.release(&stream, &target, bytes, validated);
                    let confirmed = checked(7, d.confirm(&host.session(), bytes, outcome)).is_ok();
                    eprintln!("s61 confirmed={confirmed}");
                    confirmed
                });
                if released.is_ok() {
                    driver = Some(d)
                } else {
                    host.cancel();
                    e.stage(&target, Step::Lost)?;
                }
                Value::Bool(true)
            }
            ("interrupt", attempt) if driver.is_some() && disk.load()?.stop.is_none() => {
                client.stop_attempt(&mut link, attempt)?;
                stopping = disk.load()?.stop;
                Value::Bool(true)
            }
            ("advance", "") => {
                if let Some(mut d) = driver.take() {
                    let src = source.get().ok_or(Hold::Integrity)?;
                    let mut host = runtime.borrow_mut();
                    let e = &mut *link.engine;
                    let step = (|| -> Result<bool, Hold> {
                        checked(8, d.read(&host.session()))?;
                        if d.can_interrupt() {
                            if let Some(key) = stopping.take() {
                                rx::interrupt(e, src, &key, || {
                                    checked(9, d.interrupt(&mut host.session(), &key))
                                })?;
                            }
                        }
                        if !d.done() {
                            accept(e, src, &mut host, &d, false)?;
                            return Ok(false);
                        }
                        if !host.close() {
                            codex_text::failure(codex_text::Hold::Incomplete, 10);
                            return Err(Hold::Unknown);
                        }
                        checked(10, d.finish(&host.session()))?;
                        accept(e, src, &mut host, &d, true)?;
                        e.stage(&src.target, Step::Exit)?;
                        e.stage(&src.target, reclaim())?;
                        eprintln!("s61 committed");
                        Ok(true)
                    })();
                    match step {
                        Ok(false) => driver = Some(d),
                        Ok(true) => {}
                        Err(_) => {
                            eprintln!("s61 uncertain");
                            host.cancel();
                            e.stage(&src.target, Step::Lost)?;
                        }
                    }
                }
                Value::Bool(driver.is_some())
            }
            ("observe", "") => {
                let rows = client.transcript(&mut link)?;
                if let Some(row) = rows.last() {
                    if row.has(Completed) && row.answer().is_some() && row.has(Reclaimed) {
                        eprintln!("s61 answer");
                    }
                }
                let cp = disk.load()?;
                let mut id = identity();
                id["history"] = json!(o.history);
                json!({"access":true,"identity":id,"sequence":cp.head+1,"complete":true,
                  "grant":cp.epoch,"limit":route.input_limit,"available":setup.is_some(),"records":rows.iter().map(record).collect::<Vec<_>>(),
                  "local":{"request":cp.outbound.as_ref().map(question),"stop":cp.stop}})
            }
            ("finish", "") => {
                emit(n, "done", json!(true));
                return Ok(());
            }
            _ => return Err(Hold::Invalid),
        };
        emit(n, "done", result)
    }
    Err(Hold::Busy)
}

#[test]
fn preflight_denies_unproved_startup_even_before_launch() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().to_owned();
    assert!(qualification(&mut &b"S61-armed\n"[..], path.clone(), path.clone()).is_err());
    assert!(qualification(&mut &b"wrong"[..], path.clone(), path).is_err());
}

#[test]
fn only_managed_and_current() {
    assert!(eligible("chatgpt", true, None, 10));
    assert!(eligible("chatgpt", true, Some(11), 10));
    for mode in ["apiKey", "chatgptAuthTokens", "chatgptAgentIdentity", ""] {
        assert!(!eligible(mode, true, None, 10));
    }
    assert!(!eligible("chatgpt", false, None, 10));
    for reset in [0, 10, u64::MAX] {
        assert!(!eligible("chatgpt", true, Some(reset), 10));
    }
}

#[cfg(test)]
#[path = "startup_tests.rs"]
mod startup_tests;
