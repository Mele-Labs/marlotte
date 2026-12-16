//! Single attended app-server. Only A's private composition constructs Bootstrap.
//! Nothing in this module performs login, probes an account or grants eligibility.
use super::*;
use marlotte_engine::api::interaction::Target;
use std::fs::{self, File};
use std::os::unix::fs::{MetadataExt, PermissionsExt};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::atomic::{AtomicBool, Ordering};
use tempfile::TempDir;

const IMAGE: &str =
    "/Applications/ChatGPT.app/Contents/Resources/codex-cli/CodexCLI.app/Contents/MacOS/codex";
const DIGEST: &str = "3b5d27fa797887349bf144e55dfcd1529edb0aee72f073d0f0ec1afacc7a8b56";
// C2 grants a bounded idle period before a single active turn.
// The guardian shortens its hard cutoff when the owner submits.
const COMPOSE: u64 = if cfg!(d22_attended) { 480 } else { 0 };
const ACTIVE: Duration = Duration::from_secs(COMPOSE + 110);
const TOTAL: Duration = Duration::from_secs(COMPOSE + 120);
const STEP: Duration = Duration::from_millis(50);
static CLAIMED: AtomicBool = AtomicBool::new(false);

// The runner attests the installed image and owns the outer group deadline.
// These inputs must never be deserialized from a browser or derived from
// environment switches. Unknown prerequisites prevent construction by A.
pub(crate) struct Bootstrap {
    pub(crate) started: Instant,
    pub(crate) home: PathBuf,
    pub(crate) scratch: PathBuf,
    pub(crate) image_sha256: String,
    pub(crate) version: String,
    pub(crate) capacity_reserved: bool,
    pub(crate) startup_approved: bool,
    pub(crate) trusted_runtime: bool,
    pub(crate) managed_chatgpt: bool,
}

impl Bootstrap {
    fn approved(&self, now: Instant) -> bool {
        self.image_sha256 == DIGEST
            && self.version == "0.178.0-alpha.5"
            && self.capacity_reserved
            && self.startup_approved
            && self.trusted_runtime
            && self.managed_chatgpt
            && active(self.started, now)
    }
}

fn active(start: Instant, now: Instant) -> bool {
    now.checked_duration_since(start)
        .is_some_and(|elapsed| elapsed < ACTIVE)
}

#[derive(Debug, PartialEq, Eq)]
pub(crate) enum Poll {
    Frames,
    Pending,
    Eof,
    Incomplete,
}

// Only aggregate process evidence. Never format a Frame, principal, path,
// protocol body, environment value or diagnostic for retained evidence.
#[derive(Debug)]
pub(crate) struct Summary {
    pub(crate) pid: u32,
    pub(crate) writes: usize,
    pub(crate) write_bytes: usize,
    pub(crate) frames: usize,
    pub(crate) read_bytes: usize,
    pub(crate) covered: usize,
    pub(crate) stderr_bytes: u64,
    pub(crate) eof: bool,
    pub(crate) clean: bool,
    pub(crate) uncertain: bool,
    pub(crate) exit_code: Option<i32>,
    pub(crate) deadline_killed: bool,
    pub(crate) reclaimed: bool,
}

#[derive(PartialEq, Eq)]
struct Image(u64, u64, i64, i64);
fn image() -> io::Result<Image> {
    #[cfg(not(c2_fixture))]
    let path = Path::new(IMAGE);
    #[cfg(c2_fixture)]
    let path: &Path = &std::env::current_exe()?.with_file_name("execution_host");
    let m = path.symlink_metadata()?;
    if !m.is_file()
        || (!cfg!(c2_fixture) && m.len() != 293918848)
        || m.mode() & 0o022 != 0
        || path.canonicalize()? != path
    {
        return Err(invalid());
    }
    Ok(Image(m.dev(), m.ino(), m.ctime(), m.ctime_nsec()))
}

// Setup and interrupt belong to the scoped adapter borrow. Ordinal eight
// cannot be sent through Session. One invocation of release spends C's latch
// even when no bytes were written. The Engine owns the authoritative fence.
#[derive(Default)]
struct Gate {
    target: Option<Target>,
    release_used: bool,
    initialized: usize,
}
impl Gate {
    fn bind(&mut self, target: &Target, sent: usize) -> bool {
        if self.target.is_some() || self.release_used || sent != 7 {
            return false;
        }
        self.target = Some(target.clone());
        true
    }
    fn claim(&mut self, target: &Target) -> bool {
        !std::mem::replace(&mut self.release_used, true) && self.target.as_ref() == Some(target)
    }
    fn adapter(&self, n: usize, stopping: bool) -> bool {
        match n {
            1..=7 => !stopping && self.target.is_none() && !self.release_used,
            9 => stopping && self.target.is_some() && self.release_used,
            _ => false,
        }
    }
}

// B verifies the schema and correlation, A checks the complete canonical
// question envelope. Limit even a malformed driver to the nine known slots.
fn permitted_slot(n: usize) -> bool {
    !cfg!(s67_presend) || (1..=7).contains(&n)
}

#[cfg(all(test, s67_presend))]
#[test]
fn startup_writes_only() {
    for n in 0..=10 {
        assert_eq!(permitted_slot(n), (1..=7).contains(&n));
    }
    let turn = b"{\"id\":6,\"method\":\"turn/start\",\"params\":{}}\n";
    for n in 1..=9 {
        assert!(!(permitted_slot(n) && bounded(n, turn, 0)));
    }
}

fn bounded(n: usize, bytes: &[u8], initialized: usize) -> bool {
    let max = if cfg!(any(d3_probe, d3_mounted)) && n == 6 {
        2048
    } else if cfg!(d22_attended) && n == 8 {
        26000
    } else {
        512
    };
    if bytes.len() > max || (n == 3 && initialized > 512 - bytes.len()) {
        return false;
    }
    let method = match n {
        1 => "initialize",
        2 => "initialized",
        3 => "getAuthStatus",
        4 => "account/read",
        5 => "model/list",
        6 => "thread/start",
        7 => "account/rateLimits/read",
        8 => "turn/start",
        9 => "turn/interrupt",
        _ => return false,
    };
    let Some(body) = bytes.strip_suffix(b"\n") else {
        return false;
    };
    let Ok(value) = serde_json::from_slice::<serde_json::Value>(body) else {
        return false;
    };
    let id = match n {
        1 => Some(1),
        2 => None,
        3 => Some(8),
        _ => Some((n - 2) as u64),
    };
    if n == 3
        && value
            != serde_json::json!({"id":8,"method":"getAuthStatus","params":{"includeToken":false,"refreshToken":false}})
    {
        return false;
    }
    value.get("method").and_then(|v| v.as_str()) == Some(method)
        && value.get("id").map(|v| v.as_u64()) == id.map(Some)
        && serde_json::to_vec(&value).is_ok_and(|canonical| canonical == body)
}

pub(crate) struct Live {
    worker: Worker,
    started: Instant,
    identity: Image,
    area: Option<TempDir>,
    cwd: PathBuf,
    #[cfg(d3_mounted)]
    checkout: (u64, u64),
    gate: Gate,
    bytes: usize,
    disposed: bool,
    lost: bool,
}

fn unchanged(queue: &Queue, position: usize) -> bool {
    position > 0
        && queue.originals.len() == position
        && !(queue.fault || queue.abort || queue.eof || queue.stopping)
}

const LIVE_FRAMES: usize = 1024;
const LIVE_BYTES: usize = 1 << 20;
pub(super) fn live_intake(id: StreamId, deadline: Instant) -> Intake {
    Intake {
        window: LIVE_FRAMES,
        max_frames: LIVE_FRAMES,
        max_bytes: LIVE_BYTES,
        ..Intake::new(id, FRAMES, deadline)
    }
}

#[cfg(d3_mounted)]
fn checkout_id(cwd: &Path) -> io::Result<(u64, u64)> {
    let meta = cwd.symlink_metadata()?;
    let rules = cwd.join("AGENTS.md");
    if !meta.is_dir()
        || cwd.canonicalize()? != cwd
        || !rules.symlink_metadata()?.is_file()
        || fs::read(rules)? != include_bytes!("../development_fixture/AGENTS.md")
    {
        return Err(invalid());
    }
    Ok((meta.dev(), meta.ino()))
}

impl Live {
    pub(crate) fn launch(b: Bootstrap) -> io::Result<Self> {
        if !cfg!(all(target_os = "macos", target_arch = "aarch64"))
            || !b.approved(Instant::now())
            || CLAIMED.swap(true, Ordering::AcqRel)
        {
            return Err(invalid());
        }
        let root = b.scratch.symlink_metadata()?;
        if !root.is_dir()
            || root.mode() & 0o777 != 0o700
            || !b.scratch.starts_with("/private/tmp")
            || b.scratch.canonicalize()? != b.scratch
            || (if cfg!(all(c2_fixture, d3_mounted)) {
                b.home != b.scratch
            } else {
                b.home.parent() != Some(Path::new("/Users"))
            })
            || !b.home.is_dir()
            || b.home.canonicalize()? != b.home
            || b.home.metadata()?.uid() != root.uid()
        {
            return Err(invalid());
        }
        let area = tempfile::Builder::new()
            .prefix("s6-")
            .permissions(fs::Permissions::from_mode(0o700))
            .tempdir_in(&b.scratch)?;
        let cwd = area.path().join("empty");
        let tmp = area.path().join("tmp");
        for p in [&cwd, &tmp] {
            fs::create_dir(p)?;
        }
        #[cfg(any(d3_probe, d3_mounted))]
        let cwd = {
            let path = b.scratch.join("allocation/work");
            if path.canonicalize()? != path
                || fs::read(path.join("AGENTS.md"))?
                    != include_bytes!("../development_fixture/AGENTS.md")
                || fs::read(path.join("src/main.rs"))?
                    != include_bytes!("../development_fixture/src/main.rs")
            {
                return Err(invalid());
            }
            path
        };
        #[cfg(d3_mounted)]
        let checkout = checkout_id(&cwd)?;
        let mut random = [0; 32];
        File::open("/dev/urandom")?.read_exact(&mut random)?;
        let (connection, incarnation) = random.split_at(16);
        let id = StreamId {
            target: format!(
                "{:032x}",
                u128::from_be_bytes(connection.try_into().unwrap())
            )
            .into(),
            incarnation: incarnation.try_into().unwrap(),
        };
        let identity = image()?;
        if !active(b.started, Instant::now()) {
            return Err(invalid());
        }
        #[cfg(not(c2_fixture))]
        let child = Command::new(IMAGE)
            .args(["app-server", "--listen", "stdio://"])
            .current_dir(&cwd)
            .env_clear()
            .env("HOME", &b.home)
            .env("TMPDIR", tmp)
            .env("LANG", "en_US.UTF-8")
            .envs(
                cfg!(any(d3_probe, d3_attended))
                    .then_some(("PATH", "/opt/homebrew/bin:/usr/bin:/bin:/usr/sbin:/sbin")),
            )
            .envs(cfg!(any(d3_probe, d3_attended)).then_some(("CARGO_BUILD_JOBS", "2")))
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .spawn()?;
        #[cfg(c2_fixture)]
        let child = Command::new(std::env::current_exe()?.with_file_name("execution_host"))
            .current_dir(&cwd)
            .env_clear()
            .env("C3_CASE", "Delayed")
            .env("D22_THREAD", id.target.as_ref())
            .envs(
                std::env::var_os("D3_TEST_STOP")
                    .filter(|_| cfg!(d3_mounted))
                    .map(|_| ("D3_TEST_STOP", "1")),
            )
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .spawn()?;
        // No ready sentinel. Only B's correlated initialize result is readiness.
        let worker = Worker::start_with_intake(child, live_intake(id, b.started + TOTAL), None);
        let mut peer = Self {
            worker,
            started: b.started,
            identity,
            area: Some(area),
            cwd,
            #[cfg(d3_mounted)]
            checkout,
            gate: Gate::default(),
            bytes: 0,
            disposed: false,
            lost: false,
        };
        if !peer.current() {
            return Err(invalid());
        }
        Ok(peer)
    }

    pub(crate) fn session(&mut self) -> Session<'_> {
        Session(self)
    }
    pub(crate) fn stream(&self) -> &StreamId {
        &self.worker.intake.id
    }
    pub(crate) fn cwd(&self) -> &Path {
        if cfg!(c2_fixture) {
            Path::new("/empty")
        } else {
            &self.cwd
        }
    }
    pub(crate) fn pid(&self) -> u32 {
        self.worker.child.id()
    }
    pub(crate) fn exited(&self) -> bool {
        self.worker.exit.is_some()
    }
    pub(crate) fn exit_code(&self) -> Option<i32> {
        self.worker.exit.and_then(|s| s.code())
    }
    pub(crate) fn reclaimed(&self) -> bool {
        self.disposed && self.exited()
    }
    pub(crate) fn deadline_killed(&self) -> bool {
        use std::os::unix::process::ExitStatusExt;
        self.worker.deadline_kill && self.worker.exit.is_some_and(|s| s.signal() == Some(9))
    }
    pub(crate) fn status(&self) -> Status {
        // Worker only reports stderr overflow or read failure at join. While
        // input is open even early stderr EOF is insufficient custody for a
        // further write. Do not consume the helper or lose close evidence.
        if self.worker.child.stdin.is_some()
            && self.worker.errors.as_ref().is_none_or(|t| t.is_finished())
        {
            self.worker.abort();
        }
        self.worker.status()
    }
    pub(crate) fn originals(&self) -> Vec<Frame> {
        self.worker.intake.queue.lock().unwrap().originals.clone()
    }
    pub(crate) fn credit(&mut self, id: &StreamId, physical: usize) -> bool {
        let state = self.status();
        if self.lost
            || self.gate.target.is_none()
            || id != self.stream()
            || physical < state.covered
            || physical > state.last
        {
            return false;
        }
        self.originals()[state.covered..physical]
            .iter()
            .all(|f| self.worker.acknowledge(f))
    }
    pub(crate) fn summary(&self) -> Summary {
        let state = self.status();
        let q = self.worker.intake.queue.lock().unwrap();
        Summary {
            pid: self.pid(),
            writes: self.worker.tx.sent,
            write_bytes: self.bytes,
            frames: q.originals.len(),
            read_bytes: q.originals.iter().map(|f| f.bytes.len()).sum(),
            covered: q.covered,
            stderr_bytes: self.worker.diagnostics,
            eof: state.eof,
            clean: state.closure == Closure::Clean,
            uncertain: self.worker.tx.uncertain,
            exit_code: self.exit_code(),
            deadline_killed: self.deadline_killed(),
            reclaimed: self.reclaimed(),
        }
    }

    fn current(&mut self) -> bool {
        if self.lost
            || self.worker.child.stdin.is_none()
            || !image().is_ok_and(|i| i == self.identity)
            || !self.worker.live().unwrap_or(false)
        {
            return false;
        }
        let state = self.status();
        state.closure == Closure::Open && !state.eof && active(self.started, Instant::now())
    }
    pub(crate) fn attach(&mut self, id: &StreamId, target: &Target) -> bool {
        if cfg!(s67_presend)
            || id != self.stream()
            || self.status().stopping
            || !self.current()
            || !self.gate.bind(target, self.worker.tx.sent)
        {
            self.worker.abort();
            return false;
        }
        true
    }
    pub(crate) fn release(
        &mut self,
        id: &StreamId,
        target: &Target,
        bytes: &[u8],
        validated: usize,
    ) -> WriteOutcome {
        if !self.gate.claim(target) || id != self.stream() || self.status().stopping {
            self.worker.abort();
            return WriteOutcome::Rejected;
        }
        self.write(8, bytes, Some(validated))
    }
    fn write(&mut self, n: usize, bytes: &[u8], validated: Option<usize>) -> WriteOutcome {
        use WriteOutcome::*;
        if !permitted_slot(n)
            || !bounded(n, bytes, self.gate.initialized)
            || !self.current()
            || !self.worker.tx.reserve(n, bytes)
        {
            self.worker.abort();
            return Rejected;
        }
        if n == 2 {
            self.gate.initialized = bytes.len()
        }
        // Only one write, even above PIPE_BUF. A short result spends the latch
        // and leaves uncertainty. The independent guardian bounds a blocked syscall.
        let until = (self.started + ACTIVE).min(Instant::now() + Duration::from_secs(1));
        // Serialize the last local observation check with publication of
        // complete frames. No claim about changes still upstream or in flight.
        let guard = validated.map(|_| self.worker.intake.queue.lock().unwrap());
        if let (Some(q), Some(position)) = (&guard, validated) {
            if !unchanged(q, position) || Instant::now() >= until {
                drop(guard);
                self.worker.abort();
                return Rejected;
            }
        }
        let result = self.worker.child.stdin.as_mut().unwrap().write(bytes);
        drop(guard);
        if let Ok(len) = &result {
            self.bytes += *len
        }
        let outcome = self.worker.tx.observe(bytes.len(), result);
        if outcome != Complete(bytes.len()) {
            self.worker.unconfirmed()
        } else if !self.current() || Instant::now() >= until {
            self.worker.unconfirmed();
            return Uncertain;
        }
        outcome
    }

    pub(crate) fn poll(&mut self, after: usize, budget: Duration) -> Poll {
        let until = Instant::now() + budget.min(STEP);
        loop {
            let s = self.status();
            if s.closure == Closure::Incomplete || after > s.last {
                self.worker.abort();
                return Poll::Incomplete;
            }
            if !self.exited() && !active(self.started, Instant::now()) {
                self.cancel();
                return Poll::Incomplete;
            }
            if s.last > after {
                return Poll::Frames;
            }
            if s.eof {
                return Poll::Eof;
            }
            let now = Instant::now();
            if now >= until {
                return Poll::Pending;
            }
            thread::sleep((until - now).min(Duration::from_millis(2)));
        }
    }

    pub(crate) fn request_stop(&mut self) {
        self.worker.request_stop()
    }
    pub(crate) fn lose_custody(&mut self) -> bool {
        self.lost = true;
        self.worker.abort();
        self.cancel()
    }
    pub(crate) fn cancel(&mut self) -> bool {
        if !self.exited() {
            self.worker.abort()
        }
        self.close()
    }
    pub(crate) fn close(&mut self) -> bool {
        if self.exited() {
            return self.reclaimed();
        }
        if !active(self.started, Instant::now()) {
            self.worker.abort()
        }
        if self.worker.close().is_err() {
            self.worker.abort();
            if let Some(area) = self.area.take() {
                let _ = area.keep();
            }
            return false;
        }
        let Some(area) = self.area.take() else {
            return false;
        };
        let path = area.path().to_owned();
        #[cfg(d3_probe)]
        let intact = fs::read(self.cwd.join("src/main.rs"))
            .is_ok_and(|bytes| bytes == include_bytes!("../development_fixture/src/main.rs"));
        #[cfg(d3_mounted)]
        let intact = checkout_id(&self.cwd).is_ok_and(|id| id == self.checkout);
        #[cfg(not(any(d3_probe, d3_mounted)))]
        let intact = fs::read_dir(&self.cwd).is_ok_and(|mut it| it.next().is_none());
        self.disposed = area.close().is_ok() && matches!(path.try_exists(), Ok(false));
        if !intact
            || !self.disposed
            || self.started.elapsed() >= TOTAL
            || !image().is_ok_and(|i| i == self.identity)
        {
            self.worker.abort();
            return false;
        }
        self.disposed
    }
}

impl Endpoint for Live {
    fn intake(&self) -> &Intake {
        &self.worker.intake
    }
    fn status(&self) -> Status {
        Live::status(self)
    }
    fn write_frame(&mut self, n: usize, bytes: &[u8]) -> WriteOutcome {
        if !self.gate.adapter(n, self.status().stopping) {
            return WriteOutcome::Rejected;
        }
        self.write(n, bytes, None)
    }
    fn finish_input(&mut self) {
        self.worker.finish_input()
    }
}
impl Drop for Live {
    fn drop(&mut self) {
        if !self.exited() {
            self.cancel();
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn live_intake_bounds() {
        for (frames, bytes, ok) in [
            (1024, 1048576, true),
            (1025, 1025, false),
            (1, 1048577, false),
        ] {
            let intake = live_intake(
                StreamId {
                    target: "test".into(),
                    incarnation: [0; 16],
                },
                Instant::now() + Duration::from_secs(5),
            );
            let mut data = vec![b'x'; bytes];
            data[..frames - 1].fill(b'\n');
            data[bytes - 1] = b'\n';
            intake.drain(&data[..]);
            let q = intake.queue.lock().unwrap();
            assert_eq!(q.fault, !ok);
            assert_eq!(q.eof, ok);
            assert_eq!(q.originals.len(), if ok { frames } else { frames - 1 });
        }
    }

    #[test]
    fn release_requires_the_validated_prefix() {
        let mut q = Queue::default();
        assert!(!unchanged(&q, 0));
        let f = Frame {
            position: 1,
            stream: StreamId {
                target: "connection".into(),
                incarnation: [1; 16],
            },
            bytes: Arc::from(&b"{}\n"[..]),
        };
        q.originals.push(f.clone());
        assert!(unchanged(&q, 1));
        q.stopping = true;
        assert!(!unchanged(&q, 1));
        q.stopping = false;
        q.originals.push(Frame { position: 2, ..f });
        assert!(!unchanged(&q, 1));
        q.fault = true;
        assert!(!unchanged(&q, 2));
    }

    #[test]
    fn preflight() {
        let now = Instant::now();
        for mask in 0..64 {
            let b = Bootstrap {
                started: now,
                home: PathBuf::new(),
                scratch: PathBuf::new(),
                image_sha256: if mask & 1 != 0 {
                    DIGEST.into()
                } else {
                    String::new()
                },
                version: if mask & 2 != 0 {
                    "0.178.0-alpha.5".into()
                } else {
                    "0.177.4".into()
                },
                capacity_reserved: mask & 4 != 0,
                startup_approved: mask & 8 != 0,
                trusted_runtime: mask & 16 != 0,
                managed_chatgpt: mask & 32 != 0,
            };
            assert_eq!(b.approved(now), mask == 63);
            assert!(!b.approved(now + ACTIVE));
        }
    }

    #[test]
    fn ordering() {
        let target = Target {
            assignment: "a".into(),
            attempt: "b".into(),
            dispatch: "c".into(),
            host_generation: 1,
            generation: 2,
        };
        let mut gate = Gate::default();
        for n in 0..=10 {
            assert_eq!(gate.adapter(n, false), (1..=7).contains(&n));
            assert!(!gate.adapter(n, true));
        }
        assert!(!gate.bind(&target, 6));
        assert!(gate.bind(&target, 7));
        assert!(!gate.bind(&target, 7));
        assert!(!gate.adapter(8, false));
        assert!(!gate.adapter(9, true));
        assert!(gate.claim(&target));
        assert!(!gate.claim(&target));
        assert!(!gate.adapter(9, false));
        assert!(gate.adapter(9, true));
        let mut wrong = Gate::default();
        assert!(wrong.bind(&target, 7));
        assert!(!wrong.claim(&Target {
            generation: 3,
            ..target.clone()
        }));
        assert!(!wrong.claim(&target));
        let mut early = Gate::default();
        assert!(!early.claim(&target));
        assert!(!early.bind(&target, 7));
    }

    #[test]
    fn window() {
        let now = Instant::now();
        assert!(!active(now + STEP, now));
        assert!(active(now, now + ACTIVE - STEP));
        assert!(!active(now, now + ACTIVE));
        assert!(!active(now, now + TOTAL));
        assert_eq!(TOTAL - ACTIVE, Duration::from_secs(10));
    }

    #[test]
    fn framing() {
        let notice = b"{\"method\":\"initialized\"}\n";
        let read = b"{\"id\":8,\"method\":\"getAuthStatus\",\"params\":{\"includeToken\":false,\"refreshToken\":false}}\n";
        for key in ["includeToken", "refreshToken"] {
            let mut request: serde_json::Value = serde_json::from_slice(read).unwrap();
            request["params"][key] = serde_json::json!(true);
            let mut bytes = serde_json::to_vec(&request).unwrap();
            bytes.push(b'\n');
            assert!(!bounded(3, &bytes, 0));
        }
        assert!(bounded(4, b"{\"id\":2,\"method\":\"account/read\"}\n", 0));
        assert!(bounded(2, notice, 0));
        assert!(bounded(3, read, 512 - read.len()));
        assert!(!bounded(3, read, 513 - read.len()));
        assert!(!bounded(3, &read[..read.len() - 1], 0));
        assert!(!bounded(
            3,
            &[read.as_slice(), notice.as_slice()].concat(),
            0
        ));
        assert!(!bounded(3, b"{\"id\":3,\"method\":\"account/read\"}\n", 0));
        let make = |len: usize| {
            format!(
                "{{\"id\":6,\"method\":\"turn/start\",\"params\":\"{}\"}}\n",
                "x".repeat(len)
            )
        };
        let pad = (if cfg!(d22_attended) { 26000 } else { 512 }) - make(0).len();
        assert!(bounded(8, make(pad).as_bytes(), 0));
        assert!(!bounded(8, make(pad + 1).as_bytes(), 0));
        for n in [1, 2, 3, 4, 5, 6, 7, 9] {
            assert!(!bounded(n, make(0).as_bytes(), 0))
        }
    }
}
