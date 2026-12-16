//! One fixed peer, owned by the existing C4 Worker. Only in the joint offline build.
use super::offline::{request, FIRST, GOLDEN, INTERRUPTED, RACE, SECOND};
use super::*;
use marlotte_engine::api::interaction::Target;
use std::fs::{self, File};
use std::io::{BufRead, BufReader};
use std::os::unix::fs::{MetadataExt, PermissionsExt};
use std::os::unix::process::ExitStatusExt;
use std::process::{Command, Stdio};
use tempfile::TempDir;

const READY: Duration = Duration::from_secs(3);
const LIFETIME: Duration = Duration::from_secs(30);

const CASES: [Mode; 11] = [
    Mode::Golden,
    Mode::Delayed,
    Mode::Raced,
    Mode::Interrupted,
    Mode::Short,
    Mode::Timeout,
    Mode::Unconfirmed,
    Mode::Truncated,
    Mode::Trailing,
    Mode::UnexpectedExit,
    Mode::Deadline,
];

#[cfg(d3_crew)]
#[path = "crew.rs"]
mod crew;
#[cfg(d22_desktop)]
#[path = "desktop.rs"]
mod desktop;
fn matches_request(n: usize, data: &[u8]) -> bool {
    let Some(expected) = request(n) else {
        return false;
    };
    data == expected.as_bytes() || (n == 7 && data == expected.replace(FIRST, SECOND).as_bytes())
}

fn check_descriptors() -> io::Result<()> {
    // opendir itself contributes the fourth descriptor. No inherited channels
    // beyond the three redirected streams may be present at readiness.
    let mut descriptors = Vec::new();
    for entry in fs::read_dir("/dev/fd")? {
        let fd = entry?
            .file_name()
            .to_str()
            .ok_or_else(invalid)?
            .parse::<u32>()
            .map_err(|_| invalid())?;
        descriptors.push(fd);
    }
    descriptors.sort_unstable();
    if descriptors != [0, 1, 2, 3] {
        return Err(invalid());
    }
    Ok(())
}

// Peer side. Only compile-time fixture bytes are emitted. A zero exit requires
// every request in order, one exact encoded question and no input after it
// other than the single required interrupt on the two Stop paths.
pub(crate) fn fixture_main() -> io::Result<u8> {
    let case = std::env::var("C3_CASE").map_err(|_| invalid())?;
    #[cfg(d3_crew)]
    if case == "OfflineCrew" {
        return crew::worker();
    }
    let mode = CASES
        .into_iter()
        .find(|m| format!("{m:?}") == case)
        .ok_or_else(invalid)?;
    if check_descriptors().is_err() {
        return Ok(66);
    }
    // Backstop even if the runner disappears while we wait for input.
    thread::spawn(|| {
        thread::sleep(LIFETIME);
        std::process::exit(124)
    });
    #[cfg(not(c2_fixture))]
    io::stderr().write_all(b"ready\n")?;
    let mut input = BufReader::with_capacity(512, io::stdin().lock());
    let mut out = io::stdout().lock();
    #[cfg(d22_desktop)]
    if mode == Mode::Delayed {
        return desktop::serve(input, out);
    }
    let trace = match mode {
        Mode::Raced => RACE,
        Mode::Interrupted => INTERRUPTED,
        _ => GOLDEN,
    };
    let mut lines = trace.split_inclusive('\n');
    let mut sent = 0;
    let mut text = format!("\"{FIRST}\"");
    let mut emit = |through: usize, text: &str| -> io::Result<()> {
        while sent < through {
            let line = lines.next().ok_or_else(invalid)?;
            if line.contains(FIRST) {
                out.write_all(line.replace(&format!("\"{FIRST}\""), text).as_bytes())?;
            } else {
                out.write_all(line.as_bytes())?
            }
            sent += 1;
        }
        out.flush()
    };
    let stop = matches!(mode, Mode::Raced | Mode::Interrupted);
    for n in 1..=if stop { 8 } else { 7 } {
        let limit = request(n).ok_or_else(invalid)?.len();
        let mut bytes = Vec::new();
        (&mut input)
            .take(limit as u64 + 1)
            .read_until(b'\n', &mut bytes)?;
        if !matches_request(n, &bytes) {
            return Err(invalid());
        }
        if n == 7 {
            if bytes != request(n).unwrap().as_bytes() {
                text = format!("\"{SECOND}\"")
            }
        }
        let cut = match n {
            1..=6 => [1, 1, 2, 3, 5, 6][n - 1],
            7 if matches!(mode, Mode::Timeout | Mode::Unconfirmed) => 6,
            7 if stop || matches!(mode, Mode::Delayed | Mode::Deadline | Mode::UnexpectedExit) => {
                12
            }
            7 => 17,
            8 if mode == Mode::Interrupted => 14,
            8 => 15,
            _ => return Err(invalid()),
        };
        emit(cut, &text)?;
    }
    drop(emit);
    if mode == Mode::Trailing {
        out.write_all(b"{\n")?;
        out.flush()?;
    }
    if input.read(&mut [0; 1])? != 0 {
        return Err(invalid());
    }
    match mode {
        Mode::Timeout => return Ok(25),
        Mode::Unconfirmed => return Ok(26),
        Mode::UnexpectedExit => return Ok(23),
        Mode::Deadline => {
            thread::sleep(Duration::from_secs(5));
            return Ok(24);
        }
        Mode::Delayed => {
            for line in lines.by_ref() {
                out.write_all(line.as_bytes())?
            }
        }
        Mode::Truncated => out.write_all(b"{")?,
        _ => {}
    }
    out.flush()?;
    if lines.next().is_some() {
        return Err(invalid());
    }
    Ok(0)
}

pub(crate) struct Supervised {
    worker: Worker,
    mode: Mode,
    writes: Vec<Vec<u8>>,
    area: Option<TempDir>,
    delivered: bool,
    lost: bool,
    disposed: bool,
}

impl Supervised {
    pub(crate) fn launch(t: &Target, mode: Mode) -> io::Result<Self> {
        if !cfg!(target_os = "macos") {
            return Err(invalid());
        }
        let deadline = Instant::now() + LIFETIME;
        let image = std::env::current_exe()?.with_file_name("execution_host");
        let meta = image.symlink_metadata()?;
        if !meta.is_file() || meta.mode() & 0o022 != 0 || image.canonicalize()? != image {
            return Err(invalid());
        }
        let parent = image.parent().ok_or_else(invalid)?;
        #[cfg(d22_desktop)]
        let scratch = std::env::temp_dir();
        #[cfg(d22_desktop)]
        let parent = if scratch.is_absolute() {
            scratch.as_path()
        } else {
            parent
        };
        let area = tempfile::Builder::new()
            .prefix("s51-")
            .permissions(fs::Permissions::from_mode(0o700))
            .tempdir_in(parent)?;
        let mut incarnation = [0; 16];
        File::open("/dev/urandom")?.read_exact(&mut incarnation)?;
        let target = serde_json::json!([
            t.assignment,
            t.attempt,
            t.dispatch,
            t.host_generation,
            t.generation
        ])
        .to_string()
        .into();
        let id = StreamId {
            target,
            incarnation,
        };
        // The reviewed fixture runs as the owner. The private cwd and pipes
        // do not restrict the user's filesystem or network access.
        let mut command = Command::new(&image);
        command.env_clear();
        #[cfg(d22_desktop)]
        command.env("D22_THREAD", desktop::identity(incarnation));
        #[cfg(d3_crew)]
        crew::bind(&mut command, parent)?;
        let child = command
            .env("C3_CASE", format!("{mode:?}"))
            .current_dir(area.path())
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .spawn()?;
        let (signal, ready) = std::sync::mpsc::sync_channel(1);
        let worker = Worker::start_inner(child, id, FRAMES, deadline, Some(signal));
        let mut host = Self {
            worker,
            mode,
            writes: Vec::new(),
            area: Some(area),
            delivered: false,
            lost: false,
            disposed: false,
        };
        let failure = match ready.recv_timeout(READY) {
            Err(std::sync::mpsc::RecvTimeoutError::Timeout) => Some("timeout"),
            Err(_) => Some("marker"),
            Ok(()) if !host.worker.live().unwrap_or(false) => Some("exit"),
            Ok(()) if host.status().last != 0 => Some("early-output"),
            Ok(()) => None,
        };
        if let Some(stage) = failure {
            let disposed = host.cancel();
            eprintln!(
                "S51 startup failed pid={} stage={} exit={:?} signal={:?} disposed={}",
                host.pid(),
                stage,
                host.exit_code(),
                host.worker.exit.and_then(|s| s.signal()),
                disposed
            );
            return Err(invalid());
        }
        eprintln!("S51 launch pid={} mode={mode:?} ready=true", host.pid());
        Ok(host)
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
    pub(crate) fn deadline_killed(&self) -> bool {
        self.worker.deadline_kill && self.worker.exit.is_some_and(|s| s.signal() == Some(9))
    }
    pub(crate) fn reclaimed(&self) -> bool {
        self.exited() && self.disposed
    }
    pub(crate) fn stream(&self) -> &StreamId {
        &self.worker.intake.id
    }
    pub(crate) fn session(&mut self) -> Session<'_> {
        Session(self)
    }
    pub(crate) fn status(&self) -> Status {
        self.worker.status()
    }
    pub(crate) fn originals(&self) -> Vec<Frame> {
        self.worker.intake.queue.lock().unwrap().originals.clone()
    }
    pub(crate) fn writes(&self) -> Vec<Vec<u8>> {
        self.writes.clone()
    }
    pub(crate) fn credit(&mut self, id: &StreamId, physical: usize) -> bool {
        let state = self.status();
        if self.lost || id != self.stream() || physical < state.covered || physical > state.last {
            return false;
        }
        self.originals()[state.covered..physical]
            .iter()
            .all(|f| self.worker.acknowledge(f))
    }
    pub(crate) fn request_stop(&mut self) {
        self.worker.request_stop()
    }
    pub(crate) fn wait_frames(&mut self, expected: usize) -> bool {
        let until = self.worker.intake.deadline.min(Instant::now() + READY);
        loop {
            let state = self.status();
            if state.closure != Closure::Open || state.last > expected || Instant::now() >= until {
                break;
            }
            if state.last == expected
                && (self.delivered || (!state.eof && self.worker.live().unwrap_or(false)))
            {
                #[cfg(d3_crew)]
                if expected == 18 {
                    let receipt = self
                        .area
                        .as_ref()
                        .and_then(|a| fs::read(a.path().join("crew.reaped")).ok());
                    let Some(pid) = receipt
                        .and_then(|b| <[u8; 4]>::try_from(b).ok())
                        .map(u32::from_be_bytes)
                    else {
                        break;
                    };
                    if pid <= 1 || pid == self.pid() {
                        break;
                    }
                    eprintln!(
                        "D3 offline first_mate={} crew={} reaped=true edit_checked=true",
                        self.pid(),
                        pid
                    );
                }
                return true;
            }
            if state.eof {
                break;
            }
            thread::sleep(Duration::from_millis(2));
        }
        self.worker.abort();
        false
    }
    pub(crate) fn deliver(&mut self) -> bool {
        if self.delivered
            || self.mode != Mode::Delayed
            || self.status().last
                != if cfg!(d3_native) {
                    18
                } else if cfg!(d22_desktop) {
                    14
                } else {
                    12
                }
            || self.exited()
        {
            return false;
        }
        self.delivered = true;
        self.session().finish_input();
        self.wait_frames(if cfg!(d3_native) {
            24
        } else if cfg!(d22_desktop) {
            20
        } else {
            17
        })
    }
    pub(crate) fn lose_custody(&mut self) -> bool {
        self.lost = true;
        self.worker.abort();
        self.cancel()
    }
    pub(crate) fn cancel(&mut self) -> bool {
        if !self.exited() {
            self.worker.abort();
        }
        self.close()
    }
    pub(crate) fn close(&mut self) -> bool {
        if self.exited() {
            return self.reclaimed();
        }
        if self.mode == Mode::Delayed
            && self.worker.tx.sent == if cfg!(d22_desktop) { 8 } else { 7 }
            && !self.delivered
        {
            // EOF may wake the peer but cannot replace a deliberate delivery.
            self.worker.abort();
        }
        if self.worker.close().is_err() {
            self.worker.abort();
            // Keep unverified ownership under the runner's quarantine.
            if let Some(area) = self.area.take() {
                let _ = area.keep();
            }
            return false;
        }
        if self.worker.diagnostics != 0 {
            self.worker.failed = true
        }
        let Some(area) = self.area.take() else {
            return false;
        };
        let path = area.path().to_owned();
        let clean = fs::read_dir(&path).is_ok_and(|it| {
            it.into_iter().all(|entry| {
                cfg!(d3_crew)
                    && entry.is_ok_and(|e| {
                        e.file_name() == "crew.reaped" && e.file_type().is_ok_and(|t| t.is_file())
                    })
            })
        });
        let disposed = area.close().is_ok() && matches!(path.try_exists(), Ok(false));
        if !clean || !disposed {
            self.worker.failed = true;
            return false;
        }
        self.disposed = true;
        let status = self.status();
        eprintln!("S51 close pid={} mode={:?} writes={} frames={} stderr={} exit={:?} closure={:?} deadline_killed={} reclaimed=true",
            self.pid(),self.mode,self.writes.len(),status.last,self.worker.diagnostics,self.exit_code(),status.closure,self.deadline_killed());
        true
    }
}

impl Endpoint for Supervised {
    fn intake(&self) -> &Intake {
        &self.worker.intake
    }
    fn status(&self) -> Status {
        self.worker.status()
    }
    fn finish_input(&mut self) {
        self.worker.finish_input()
    }
    fn write_frame(&mut self, n: usize, bytes: &[u8]) -> WriteOutcome {
        use WriteOutcome::*;
        let state = self.status();
        #[cfg(not(d22_desktop))]
        let allowed = n <= 8
            && matches_request(n, bytes)
            && (n != 8 || matches!(self.mode, Mode::Raced | Mode::Interrupted))
            && state.stopping == (n == 8)
            && [0, 1, 1, 2, 3, 5, 6, 12].get(n.wrapping_sub(1)) == Some(&state.last);
        #[cfg(d22_desktop)]
        let allowed = self.mode == Mode::Delayed
            && [
                0,
                2,
                2,
                3,
                4,
                5,
                7,
                8,
                if cfg!(d3_native) { 18 } else { 14 },
            ]
            .get(n.wrapping_sub(1))
                == Some(&state.last)
            && desktop::check(
                n,
                bytes,
                &desktop::identity(self.stream().incarnation),
                state.stopping,
            )
            .is_some();
        if state.closure != Closure::Open
            || state.eof
            || self.worker.child.stdin.is_none()
            || n != self.writes.len() + 1
            || !allowed
        {
            return Rejected;
        }
        // Single bounded write while the peer is reading. Reply cuts ensure at most
        // initialized plus account/read outstanding (102 bytes). No writer
        // thread can survive the exclusive Engine callback.
        let worker = &mut self.worker;
        let until = worker
            .intake
            .deadline
            .min(Instant::now() + Duration::from_secs(1));
        let part = if n == 7 && self.mode == Mode::Short {
            &bytes[..7]
        } else {
            bytes
        };
        if !worker.live().unwrap_or(false) || Instant::now() >= until {
            worker.abort();
            return Rejected;
        }
        if !worker.tx.reserve(n, bytes) {
            return Rejected;
        }
        let result = worker.child.stdin.as_mut().unwrap().write(part);
        if let Ok(count) = &result {
            self.writes.push(part[..*count].to_vec())
        }
        if !worker.live().unwrap_or(false) || Instant::now() >= until {
            worker.unconfirmed();
            return Uncertain;
        }
        // Timeout injects a lost syscall result after possible delivery.
        // Unconfirmed loses the confirmation after observing a full result.
        let result = if n == 7
            && self.mode == Mode::Timeout
            && matches!(&result,Ok(len) if *len==bytes.len())
        {
            Err(io::ErrorKind::TimedOut.into())
        } else {
            result
        };
        let outcome = worker.tx.observe(bytes.len(), result);
        if n == 7 && self.mode == Mode::Unconfirmed && outcome == Complete(bytes.len()) {
            worker.unconfirmed();
            return Uncertain;
        }
        if outcome != Complete(bytes.len()) {
            worker.unconfirmed()
        }
        outcome
    }
}

impl Drop for Supervised {
    fn drop(&mut self) {
        if !self.exited() {
            self.cancel();
        }
    }
}
