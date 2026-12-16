//! Private single-stream transport. Only the host holds a Worker.
#![allow(unexpected_cfgs)]
#[cfg(all(
    d3_crew,
    not(all(
        s5_offline,
        s51_supervised,
        d22_desktop,
        d3_assignment,
        d3_native,
        not(any(s6_live, d3_mounted, d3_probe, d3_attended, c2_fixture, d22_attended))
    ))
))]
compile_error!("d3_crew is exclusive to the offline native assignment fixture");
use std::io::{self, Read, Write};
use std::process::{Child, ChildStdin};
use std::sync::{Arc, Condvar, Mutex};
use std::thread::{self, JoinHandle};
use std::time::{Duration, Instant};

#[cfg(s5_offline)]
#[path = "channel/offline.rs"]
mod offline;
#[cfg(s5_offline)]
pub(super) use offline::{Mode, Offline};

#[cfg(all(s5_offline, s51_supervised))]
#[path = "channel/supervised.rs"]
mod supervised;
#[cfg(all(s5_offline, s51_supervised))]
#[allow(unused_imports)]
pub(super) use supervised::{fixture_main, Supervised};

#[cfg(all(s5_offline, s51_supervised, s6_live))]
#[path = "channel/live.rs"]
mod live;
#[cfg(all(s5_offline, s51_supervised, s6_live))]
#[allow(unused_imports)]
pub(super) use live::{Bootstrap, Live, Poll, Summary};

fn invalid() -> io::Error {
    io::ErrorKind::InvalidData.into()
}

#[cfg(any(d3_native, d3_probe))]
#[path = "channel/development.rs"]
pub(crate) mod development;
const BYTES: usize = 65536;
const FRAMES: usize = 64;

#[derive(Clone, Debug, PartialEq, Eq)]
pub(super) struct StreamId {
    pub(super) target: Arc<str>,
    pub(super) incarnation: [u8; 16],
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub(super) struct Frame {
    pub(super) stream: StreamId,
    pub(super) position: usize,
    pub(super) bytes: Arc<[u8]>,
}

#[derive(Debug, PartialEq, Eq)]
pub(super) enum Closure {
    Open,
    Clean,
    Incomplete,
}

pub(super) struct Status {
    pub(super) last: usize,
    pub(super) covered: usize,
    pub(super) blocked: bool,
    pub(super) output_fault: bool,
    pub(super) eof: bool,
    pub(super) stopping: bool,
    pub(super) closure: Closure,
}

#[derive(Default)]
struct Queue {
    // Keep exact comparison evidence even after returning logical credit.
    originals: Vec<Frame>,
    covered: usize,
    blocked: bool,
    fault: bool,
    eof: bool,
    stopping: bool,
    abort: bool,
}

struct Intake {
    id: StreamId,
    queue: Mutex<Queue>,
    credit: Condvar,
    window: usize,
    max_frames: usize,
    max_bytes: usize,
    deadline: Instant,
}

impl Intake {
    fn new(id: StreamId, window: usize, deadline: Instant) -> Self {
        assert!((1..=FRAMES).contains(&window));
        Self {
            id,
            queue: Mutex::default(),
            credit: Condvar::new(),
            window,
            max_frames: FRAMES,
            max_bytes: BYTES,
            deadline,
        }
    }

    fn acknowledge(&self, proof: &Frame) -> bool {
        let mut q = self.queue.lock().unwrap();
        let Some(index) = proof.position.checked_sub(1) else {
            return false;
        };
        if index > q.covered || q.originals.get(index) != Some(proof) {
            return false;
        }
        if index == q.covered {
            q.covered += 1;
            self.credit.notify_one();
        }
        true
    }

    fn drain(&self, reader: impl Read) {
        self.read_batch(reader, true);
    }

    // The pipe is a single continuous read. The in-process fixture yields only
    // at complete LF boundaries. Neither kind of read replenishes lifetime credit.
    fn read_batch(&self, mut reader: impl Read, final_input: bool) {
        let (mut count, mut left) = {
            let q = self.queue.lock().unwrap();
            if q.abort || q.fault || q.eof {
                return;
            }
            let used: usize = q.originals.iter().map(|frame| frame.bytes.len()).sum();
            (q.originals.len(), self.max_bytes - used)
        };
        let mut chunk = [0; 1024];
        let mut tail = Vec::new();
        let mut eof = false;
        'read: loop {
            // One extra byte can disprove exact-limit EOF. Never append it.
            let limit = if count == self.max_frames {
                1
            } else {
                chunk.len().min(left + 1)
            };
            let Ok(n) = reader.read(&mut chunk[..limit]) else {
                break;
            };
            if n == 0 {
                eof = true;
                break;
            }
            for &b in &chunk[..n] {
                if left == 0 || count == self.max_frames {
                    break 'read;
                }
                if tail.is_empty() {
                    let mut q = self.queue.lock().unwrap();
                    while !q.abort
                        && count - q.covered >= self.window
                        && Instant::now() < self.deadline
                    {
                        q.blocked = true;
                        q = self
                            .credit
                            .wait_timeout(
                                q,
                                self.deadline.saturating_duration_since(Instant::now()),
                            )
                            .unwrap()
                            .0;
                    }
                    q.blocked = false;
                    if q.abort || Instant::now() >= self.deadline {
                        break 'read;
                    }
                }
                left -= 1;
                tail.push(b);
                if b == b'\n' {
                    let mut q = self.queue.lock().unwrap();
                    if q.abort {
                        break 'read;
                    }
                    count += 1;
                    q.originals.push(Frame {
                        stream: self.id.clone(),
                        position: count,
                        bytes: std::mem::take(&mut tail).into(),
                    });
                }
            }
        }
        let mut q = self.queue.lock().unwrap();
        q.eof = final_input && eof;
        q.fault = !eof || !tail.is_empty() || Instant::now() >= self.deadline;
    }
}

#[derive(Debug, PartialEq, Eq)]
pub(super) enum WriteOutcome {
    Rejected,
    Complete(usize),
    Short(usize),
    Uncertain,
}

#[derive(Default)]
struct Tx {
    sent: usize,
    bytes: usize,
    uncertain: bool,
}

impl Tx {
    fn reserve(&mut self, position: usize, bytes: &[u8]) -> bool {
        if self.uncertain
            || position != self.sent + 1
            || self.sent == FRAMES
            || bytes.len() > BYTES - self.bytes
            || bytes.last() != Some(&b'\n')
            || bytes[..bytes.len() - 1].contains(&b'\n')
        {
            return false;
        }
        self.uncertain = true;
        self.sent += 1;
        self.bytes += bytes.len();
        true
    }

    fn observe(&mut self, len: usize, result: io::Result<usize>) -> WriteOutcome {
        match result {
            Ok(n) if n == len => {
                self.uncertain = false;
                WriteOutcome::Complete(n)
            }
            Ok(n) if n < len => WriteOutcome::Short(n),
            _ => WriteOutcome::Uncertain,
        }
    }
}

type Writer = JoinHandle<(ChildStdin, io::Result<usize>)>;
pub(super) struct Worker {
    child: Child,
    intake: Arc<Intake>,
    reader: Option<JoinHandle<()>>,
    errors: Option<JoinHandle<io::Result<u64>>>,
    writer: Option<Writer>,
    tx: Tx,
    pub(super) exit: Option<std::process::ExitStatus>,
    pub(super) diagnostics: u64,
    failed: bool,
    deadline_kill: bool,
}

impl Intake {
    fn status(&self, failed: bool, success: bool) -> Status {
        let q = self.queue.lock().unwrap();
        let closure = if q.fault || q.abort || failed {
            Closure::Incomplete
        } else if success && q.eof {
            Closure::Clean
        } else {
            Closure::Open
        };
        Status {
            last: q.originals.len(),
            covered: q.covered,
            blocked: q.blocked,
            output_fault: q.fault,
            eof: q.eof,
            stopping: q.stopping,
            closure,
        }
    }
}

// Only private endpoints can lend a Session. No handle, clone or
// independent write capability escapes this borrow.
trait Endpoint {
    fn intake(&self) -> &Intake;
    fn status(&self) -> Status;
    fn write_frame(&mut self, position: usize, bytes: &[u8]) -> WriteOutcome;
    fn finish_input(&mut self);
}

impl Endpoint for Worker {
    fn intake(&self) -> &Intake {
        &self.intake
    }
    fn status(&self) -> Status {
        self.intake.status(
            self.failed || self.tx.uncertain,
            self.exit.is_some_and(|s| s.success()),
        )
    }
    fn write_frame(&mut self, position: usize, bytes: &[u8]) -> WriteOutcome {
        self.send(position, bytes, bytes.len())
    }
    fn finish_input(&mut self) {
        self.child.stdin.take();
    }
}

pub(super) struct Session<'a>(&'a mut dyn Endpoint);

impl Session<'_> {
    pub(super) fn stream(&self) -> &StreamId {
        &self.0.intake().id
    }
    pub(super) fn frame(&self, n: usize) -> Option<Frame> {
        let q = self.0.intake().queue.lock().unwrap();
        if n <= q.covered {
            return None;
        }
        q.originals.get(n - 1).cloned()
    }
    pub(super) fn status(&self) -> Status {
        self.0.status()
    }
    pub(super) fn write_once(&mut self, position: usize, bytes: &[u8]) -> WriteOutcome {
        self.0.write_frame(position, bytes)
    }
    pub(super) fn finish_input(&mut self) {
        self.0.finish_input()
    }
}

impl Worker {
    pub(super) fn start(child: Child, id: StreamId, window: usize, deadline: Instant) -> Self {
        Self::start_inner(child, id, window, deadline, None)
    }
    fn start_inner(
        child: Child,
        id: StreamId,
        window: usize,
        deadline: Instant,
        ready: Option<std::sync::mpsc::SyncSender<()>>,
    ) -> Self {
        Self::start_with_intake(child, Intake::new(id, window, deadline), ready)
    }
    fn start_with_intake(
        mut child: Child,
        intake: Intake,
        ready: Option<std::sync::mpsc::SyncSender<()>>,
    ) -> Self {
        let stdout = child.stdout.take().unwrap();
        let mut stderr = child.stderr.take().unwrap();
        let intake = Arc::new(intake);
        let source = intake.clone();
        let reader = thread::spawn(move || source.drain(stdout));
        let errors = thread::spawn(move || {
            if let Some(signal) = ready {
                let mut marker = [0; 6];
                stderr.read_exact(&mut marker)?;
                if &marker != b"ready\n" {
                    return Err(invalid());
                }
                signal.send(()).map_err(|_| invalid())?;
            }
            io::copy(&mut stderr.take(4097), &mut io::sink())
        });
        Self {
            child,
            intake,
            reader: Some(reader),
            errors: Some(errors),
            writer: None,
            tx: Tx::default(),
            exit: None,
            diagnostics: 0,
            failed: false,
            deadline_kill: false,
        }
    }
    pub(super) fn session(&mut self) -> Session<'_> {
        Session(self)
    }
    pub(super) fn acknowledge(&self, proof: &Frame) -> bool {
        self.intake.acknowledge(proof)
    }
    pub(super) fn live(&mut self) -> io::Result<bool> {
        Ok(self.child.try_wait()?.is_none())
    }
    pub(super) fn unconfirmed(&mut self) {
        self.tx.uncertain = true;
        self.child.stdin.take();
    }
    pub(super) fn inject_short(&mut self, bytes: &[u8], limit: usize) -> WriteOutcome {
        self.send(1, bytes, limit.min(bytes.len()))
    }
    fn send(&mut self, position: usize, bytes: &[u8], limit: usize) -> WriteOutcome {
        let until = self
            .intake
            .deadline
            .min(Instant::now() + Duration::from_secs(1));
        if self.child.stdin.is_none()
            || Instant::now() >= until
            || {
                let q = self.intake.queue.lock().unwrap();
                q.fault || q.eof || q.abort
            }
            || !self.tx.reserve(position, bytes)
        {
            return WriteOutcome::Rejected;
        }
        let mut pipe = self.child.stdin.take().unwrap();
        let data = bytes[..limit].to_vec();
        // A pipe write may block. Never start a second writer or retry a suffix.
        self.writer = Some(thread::spawn(move || {
            let result = pipe.write(&data);
            (pipe, result)
        }));
        while !self.writer.as_ref().unwrap().is_finished() {
            if Instant::now() >= until {
                return WriteOutcome::Uncertain;
            }
            thread::sleep(Duration::from_millis(1));
        }
        let Ok((pipe, result)) = self.writer.take().unwrap().join() else {
            return WriteOutcome::Uncertain;
        };
        if Instant::now() >= until {
            return WriteOutcome::Uncertain;
        }
        let outcome = self.tx.observe(bytes.len(), result);
        if !self.tx.uncertain {
            self.child.stdin = Some(pipe)
        }
        outcome
    }
    pub(super) fn request_stop(&self) {
        self.intake.queue.lock().unwrap().stopping = true;
    }
    pub(super) fn abort(&self) {
        self.intake.queue.lock().unwrap().abort = true;
        self.intake.credit.notify_all();
    }
    pub(super) fn close(&mut self) -> io::Result<std::process::ExitStatus> {
        if let Some(code) = self.exit {
            return Ok(code);
        }
        self.session().finish_input();
        let until = Instant::now() + Duration::from_secs(2);
        while self.child.try_wait()?.is_none() {
            if Instant::now() >= until {
                self.abort();
                self.child.kill()?;
                self.deadline_kill = true;
                break;
            }
            thread::sleep(Duration::from_millis(5));
        }
        // A kill request isn't exit evidence. Poll through an independent
        // bounded reap/drain interval before joining any helper.
        let end = until + Duration::from_secs(1);
        let status = loop {
            if let Some(status) = self.child.try_wait()? {
                break status;
            }
            if Instant::now() >= end {
                return Err(io::ErrorKind::TimedOut.into());
            }
            thread::sleep(Duration::from_millis(5));
        };
        while self.reader.as_ref().is_some_and(|t| !t.is_finished())
            || self.errors.as_ref().is_some_and(|t| !t.is_finished())
            || self.writer.as_ref().is_some_and(|t| !t.is_finished())
        {
            if Instant::now() >= until {
                self.abort()
            }
            if Instant::now() >= end {
                return Err(io::ErrorKind::TimedOut.into());
            }
            thread::sleep(Duration::from_millis(5));
        }
        if let Some(writer) = self.writer.take() {
            drop(writer.join().map_err(|_| invalid())?)
        }
        self.reader
            .take()
            .ok_or_else(invalid)?
            .join()
            .map_err(|_| invalid())?;
        let count = self
            .errors
            .take()
            .ok_or_else(invalid)?
            .join()
            .map_err(|_| invalid())?;
        self.failed = !status.success() || count.is_err() || matches!(count,Ok(n) if n>4096);
        self.diagnostics = count.unwrap_or_default();
        self.exit = Some(status);
        Ok(status)
    }
}
impl Drop for Worker {
    fn drop(&mut self) {
        if self.exit.is_none() {
            self.abort();
            let _ = self.child.kill();
            let _ = self.close();
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    fn intake() -> Intake {
        Intake::new(
            StreamId {
                target: r#"["a","b","c",1,1]"#.into(),
                incarnation: [7; 16],
            },
            64,
            Instant::now() + Duration::from_secs(2),
        )
    }

    #[test]
    fn split_and_coalesced() {
        let bytes = b"\xff\0\r\n\nx\nx\n";
        for split in 0..=bytes.len() {
            let s = intake();
            s.drain((&bytes[..split]).chain(&bytes[split..]));
            let q = s.queue.lock().unwrap();
            assert!(q.eof && !q.fault);
            assert_eq!(q.originals.len(), 4);
            for (i, f) in q.originals.iter().enumerate() {
                assert_eq!(f.position, i + 1);
                assert_eq!(f.stream, s.id);
                assert_eq!(
                    &*f.bytes,
                    [&bytes[..4], &bytes[4..5], &bytes[5..7], &bytes[7..]][i]
                );
            }
        }
    }

    #[test]
    fn exact_and_excess() {
        for (size, count, accepted, fail) in [
            (65536, 1, 1, false),
            (65537, 1, 0, true),
            (65536, 64, 64, false),
            (65537, 64, 63, true),
            (65, 65, 64, true),
        ] {
            let mut data = vec![b'x'; size];
            data[..count - 1].fill(b'\n');
            data[size - 1] = b'\n';
            let s = intake();
            s.drain(&data[..]);
            let q = s.queue.lock().unwrap();
            assert_eq!(q.fault, fail);
            assert_eq!(q.originals.len(), accepted);
            let total: usize = q.originals.iter().map(|f| f.bytes.len()).sum();
            assert_eq!(total, if fail { accepted } else { size });
            assert_eq!(q.eof, !fail);
        }
    }

    #[test]
    fn coverage() {
        let s = intake();
        s.drain(&b"x\ny\n"[..]);
        let frames = s.queue.lock().unwrap().originals.clone();
        assert!(!s.acknowledge(&frames[1]));
        for covered in 0..=1 {
            let mut wrong = frames[0].clone();
            wrong.bytes = Arc::from(&b"x\r\n"[..]);
            assert!(!s.acknowledge(&wrong));
            wrong = frames[0].clone();
            wrong.stream.incarnation[0] ^= 1;
            assert!(!s.acknowledge(&wrong));
            for target in [
                r#"["X","b","c",1,1]"#,
                r#"["a","X","c",1,1]"#,
                r#"["a","b","X",1,1]"#,
                r#"["a","b","c",2,1]"#,
                r#"["a","b","c",1,2]"#,
            ] {
                wrong = frames[0].clone();
                wrong.stream.target = target.into();
                assert!(!s.acknowledge(&wrong));
            }
            assert_eq!(s.queue.lock().unwrap().covered, covered);
            assert!(s.acknowledge(&frames[0]));
        }
        assert_eq!(s.queue.lock().unwrap().covered, 1);
        assert!(s.acknowledge(&frames[1]));
    }

    #[test]
    fn writes() {
        for result in [
            Ok(0),
            Ok(1),
            Err(io::Error::from(io::ErrorKind::BrokenPipe)),
        ] {
            let mut tx = Tx::default();
            for bad in [&b""[..], b"x", b"x\ny\n"] {
                assert!(!tx.reserve(1, bad))
            }
            assert!(tx.reserve(1, b"x\n"));
            let expected = match &result {
                Ok(n) => WriteOutcome::Short(*n),
                Err(_) => WriteOutcome::Uncertain,
            };
            let outcome = tx.observe(2, result);
            assert_eq!(outcome, expected);
            assert_ne!(outcome, WriteOutcome::Complete(2));
            assert!(!tx.reserve(1, b"x\n"));
            assert!(!tx.reserve(2, b"y\n"));
        }
        let mut tx = Tx::default();
        let mut bytes = vec![b'x'; 65537];
        bytes[65536] = b'\n';
        assert!(!tx.reserve(1, &bytes));
        assert!(tx.reserve(1, &bytes[1..]));
        assert_eq!(tx.observe(65536, Ok(65536)), WriteOutcome::Complete(65536));
        assert!(!tx.reserve(2, b"\n"));
    }

    #[test]
    fn read_error() {
        struct Broken;
        impl Read for Broken {
            fn read(&mut self, _: &mut [u8]) -> io::Result<usize> {
                Err(invalid())
            }
        }
        let s = intake();
        s.drain((&b"ok\n"[..]).chain(Broken));
        let q = s.queue.lock().unwrap();
        assert!(q.fault && !q.eof);
        assert_eq!(q.originals.len(), 1);
    }
}
