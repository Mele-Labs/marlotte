//! Disabled C4 entry point. One private assignment, no provider transport.
#![allow(unexpected_cfgs)]
#![cfg_attr(all(s5_offline, s51_supervised), allow(dead_code, unused_imports))]
use std::fs::{self, File, Permissions};
use std::io::{self, BufRead, BufReader, Read, Write};
use std::os::unix::fs::{MetadataExt, PermissionsExt};
use std::os::unix::net::{UnixListener, UnixStream};
use std::path::Path;
use std::process::{Command, Stdio};
use std::thread;
use std::time::{Duration, Instant};

const TIMEOUT: Duration = Duration::from_secs(3);
const MESSAGE: &str = "How can I tell two pages with the same title apart?";

fn invalid() -> io::Error {
    io::Error::from(io::ErrorKind::InvalidData)
}

fn line(input: &mut impl BufRead) -> io::Result<String> {
    let mut s = String::new();
    input.take(512).read_line(&mut s)?;
    if s.pop() != Some('\n') {
        return Err(invalid());
    }
    Ok(s)
}

#[path = "execution_host/channel.rs"]
mod channel;
use channel::{Worker, WriteOutcome};

fn launch(case: &str, binding: &str, deadline: Instant) -> io::Result<Worker> {
    let mut incarnation = [0; 16];
    File::open("/dev/urandom")?.read_exact(&mut incarnation)?;
    let target = binding.split_once(' ').ok_or_else(invalid)?.1.into();
    let id = channel::StreamId {
        target,
        incarnation,
    };
    let window = if matches!(case, "pressure" | "cancel_output") {
        2
    } else {
        64
    };
    let exe = std::env::current_exe()?.with_file_name("inert_text");
    if !exe.symlink_metadata()?.is_file() {
        return Err(invalid());
    }
    let cwd = if case == "failed_spawn" {
        "missing"
    } else {
        "empty"
    };
    let child = Command::new(exe)
        .env_clear()
        .env("C3_WITNESS", std::env::current_dir()?.join("evidence"))
        .env("C3_CASE", case)
        .current_dir(cwd)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()?;

    let ready = format!("evidence/ready.{}", child.id());
    let mut worker = Worker::start(child, id, window, deadline);
    let until = Instant::now() + TIMEOUT;
    while !Path::new(&ready).exists() {
        if Instant::now() >= until || !worker.live()? {
            return Err(invalid());
        }
        thread::sleep(Duration::from_millis(5));
    }
    if !worker.live()? {
        return Err(invalid());
    }
    Ok(worker)
}

struct Host {
    case: String,
    binding: String,
    claimed: bool,
    worker: Option<channel::Worker>,
    cancels: usize,
    sessions: Vec<String>,
    deadline: Instant,
}

impl Host {
    fn command(&mut self, op: &str) -> io::Result<String> {
        if op == "launch" && !self.claimed {
            self.claimed = true;
            match launch(&self.case, &self.binding, self.deadline) {
                Ok(child) => {
                    self.worker = Some(child);
                    return Ok("ready".into());
                }
                Err(e) if self.case == "failed_spawn" && e.kind() == io::ErrorKind::NotFound => {
                    return Ok("no-child".into());
                }
                Err(e) => return Err(e),
            }
        }
        let Some(worker) = &mut self.worker else {
            return Ok("held".into());
        };
        if let Some(body) = op.strip_prefix("write ") {
            if body != MESSAGE || self.case == "lost_launch" {
                return Ok("held".into());
            }
            let bytes = format!("{body}\n");
            let result = if self.case == "partial_write" {
                worker.inject_short(bytes.as_bytes(), 7)
            } else {
                worker.session().write_once(1, bytes.as_bytes())
            };
            if result == WriteOutcome::Complete(bytes.len()) {
                return Ok(format!("written {body}"));
            }
            return Ok(match result {
                WriteOutcome::Short(_) => "short",
                WriteOutcome::Uncertain => "unknown",
                _ => "held",
            }
            .into());
        }
        if op == "finish" || op == "cancel" {
            if op == "cancel" {
                if self.cancels != 0 || worker.exit.is_some() {
                    return Ok("held".into());
                }
                worker.request_stop();
                worker.abort();
                self.cancels += 1;
            }
            return Ok(match worker.close()?.code() {
                Some(code) => format!("waited {code}"),
                None => "signalled".into(),
            });
        }
        if op == "retained" {
            let until = Instant::now() + TIMEOUT;
            while worker.session().status().last < 4 {
                if Instant::now() >= until {
                    return Err(invalid());
                }
                thread::sleep(Duration::from_millis(5));
            }
            if !worker.live()? {
                return Err(invalid());
            }
            return Ok("4 live".into());
        }

        // Only fixed fixture operations cross the test control socket.
        if matches!(
            self.case.as_str(),
            "wire" | "truncated" | "pressure" | "cancel_output"
        ) {
            match op {
                "first" => return Ok(format!("{:?}", worker.session().write_once(1, b"\xff\0\n"))),
                "second" => return Ok(format!("{:?}", worker.session().write_once(2, b"next\n"))),
                "stop" => worker.request_stop(),
                "end" => worker.session().finish_input(),
                "blocked" | "eof" => {
                    let until = Instant::now() + TIMEOUT;
                    loop {
                        let state = worker.session().status();
                        let ready = if op == "blocked" {
                            state.blocked && state.last - state.covered == 2
                        } else {
                            state.eof
                        };
                        if ready {
                            break;
                        }
                        if Instant::now() >= until {
                            return Err(invalid());
                        }
                        thread::sleep(Duration::from_millis(5));
                    }
                }
                _ => {}
            }
            if matches!(op, "stop" | "end" | "blocked" | "eof" | "state") {
                let s = worker.session().status();
                return Ok(format!(
                    "{:?} {} {} {} {}",
                    s.closure, s.last, s.covered, s.stopping, worker.diagnostics
                ));
            }
            if let Some(pos) = op.strip_prefix("raw ") {
                let session = worker.session();
                if let Some(frame) = session.frame(pos.parse().map_err(|_| invalid())?) {
                    if &frame.stream != session.stream() || frame.bytes.len() > 64 {
                        return Err(invalid());
                    }
                    return Ok(format!("{} {:02x?}", frame.position, frame.bytes));
                }
            }
        }
        let s = worker.session().status();
        if op == "status" {
            return Ok(format!(
                "{} {} {} {}",
                s.covered,
                s.last - s.covered,
                s.output_fault,
                self.cancels
            ));
        }
        if let Some(pos) = op.strip_prefix("get ") {
            let n = pos.parse().map_err(|_| invalid())?;
            if let Some(frame) = worker.session().frame(n) {
                let text = std::str::from_utf8(&frame.bytes).map_err(|_| invalid())?;
                return Ok(format!(
                    "{n} {}",
                    text.strip_suffix('\n').ok_or_else(invalid)?
                ));
            }
        }
        if let Some(pos) = op.strip_prefix("ack ") {
            let n = pos.parse().map_err(|_| invalid())?;
            // Numeric fixture ACK only. Future credit needs sealed coverage.
            let frame = worker.session().frame(n);
            if frame.is_some_and(|f| worker.acknowledge(&f)) {
                return Ok(format!("trimmed {n}"));
            }
        }
        Ok("held".into())
    }

    fn session(&mut self, mut socket: UnixStream) -> io::Result<bool> {
        socket.set_read_timeout(Some(TIMEOUT))?;
        socket.set_write_timeout(Some(TIMEOUT))?;
        let mut input = BufReader::new(socket.try_clone()?);
        let hello = line(&mut input)?;
        let (nonce, binding) = hello.split_once(' ').ok_or_else(invalid)?;
        if nonce.len() != 32 || binding != self.binding || self.sessions.iter().any(|s| s == nonce)
        {
            writeln!(socket, "denied")?;
            return Ok(false);
        }
        self.sessions.push(nonce.to_owned());
        writeln!(socket, "bound {nonce} {binding}")?;
        for seq in 1..=32 {
            if input.fill_buf()?.is_empty() {
                return Ok(false);
            }
            let message = line(&mut input)?;
            let tag = format!("{nonce} {seq} ");
            let op = message.strip_prefix(&tag).ok_or_else(invalid)?;
            if Instant::now() >= self.deadline {
                return Err(invalid());
            }
            if op == "shutdown"
                && self.claimed
                && self.worker.as_mut().is_none_or(|w| {
                    let s = w.session().status();
                    w.exit.is_some() && s.covered == s.last
                })
            {
                writeln!(socket, "{tag}closed")?;
                return Ok(true);
            }
            let reply = self.command(op)?;
            // Drop this connection after the physical effect, before acknowledgement.
            if (self.case == "lost_launch" && op == "launch" && reply == "ready")
                || (self.case == "lost_write" && reply.starts_with("written "))
            {
                self.worker.as_mut().unwrap().unconfirmed();
                return Ok(false);
            }
            if let Err(err) = writeln!(socket, "{tag}{reply}") {
                if let Some(w) = self.worker.as_mut() {
                    w.unconfirmed()
                }
                return Err(err);
            }
        }
        Err(invalid())
    }
}

// In the combined build this executable has only the fixed peer entry.
#[cfg(all(s5_offline, s51_supervised))]
fn main() -> std::process::ExitCode {
    std::process::ExitCode::from(channel::fixture_main().unwrap_or(65))
}

#[cfg(not(all(s5_offline, s51_supervised)))]
fn main() -> io::Result<()> {
    let deadline = Instant::now() + Duration::from_secs(20);
    let lock = File::create_new("host.lock")?;
    lock.try_lock().map_err(|_| invalid())?;
    let binding = line(&mut io::stdin().lock())?;
    if binding.len() < 32 {
        return Err(invalid());
    }
    let mut host = Host {
        case: std::env::var("C3_CASE").map_err(|_| invalid())?,
        binding,
        claimed: false,
        worker: None,
        cancels: 0,
        sessions: Vec::new(),
        deadline,
    };
    let path = Path::new("control.sock");
    let listener = UnixListener::bind(path)?;
    fs::set_permissions(path, Permissions::from_mode(0o600))?;
    let inode = path.symlink_metadata()?.ino();
    listener.set_nonblocking(true)?;
    for _ in 0..8 {
        let stream = loop {
            if Instant::now() >= deadline {
                return Err(invalid());
            }
            match listener.accept() {
                Ok((s, _)) => break s,
                Err(e) if e.kind() == io::ErrorKind::WouldBlock => {
                    thread::sleep(Duration::from_millis(5))
                }
                Err(e) => return Err(e),
            }
        };
        stream.set_nonblocking(false)?;
        if host.session(stream)? {
            drop(listener);
            if path.symlink_metadata()?.ino() != inode {
                return Err(invalid());
            }
            fs::remove_file(path)?;
            return Ok(());
        }
    }
    Err(invalid())
}
