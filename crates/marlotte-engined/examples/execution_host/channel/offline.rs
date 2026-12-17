//! Fixed in-process peer for the disposable workspace. No process, transport,
//! interpreter, callback, repository input or independent receipt authority.
use super::*;
use marlotte_engine::api::interaction::Target;

pub(super) const REQUESTS: &str = include_str!("requests.jsonl");
pub(super) const GOLDEN: &str = include_str!("golden.jsonl");
pub(super) const RACE: &str = include_str!("race.jsonl");
pub(super) const INTERRUPTED: &str = include_str!("interrupted.jsonl");
pub(super) const FIRST: &str = "How can I tell two pages with the same title apart?";
pub(super) const SECOND: &str = "Which label should I use?";

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) enum Mode {
    Golden,
    Raced,
    Interrupted,
    Delayed,
    Truncated,
    Trailing,
    Short,
    Timeout,
    Unconfirmed,
    #[cfg(s51_supervised)]
    UnexpectedExit,
    #[cfg(s51_supervised)]
    Deadline,
}

// Compare the actual encoded bytes with B's fixed request transcript. No
// parsing, normalization or caller-supplied response data.
pub(super) fn request(n: usize) -> Option<&'static str> {
    REQUESTS.split_inclusive('\n').nth(n.checked_sub(1)?)
}

#[cfg(any(d22_desktop, all(test, s6_live)))]
#[path = "installed.rs"]
pub(super) mod installed;

struct Peer {
    mode: Mode,
    received: Vec<Vec<u8>>,
    input_closed: bool,
    second: bool,
}

impl Peer {
    fn accepts(&self, n: usize, bytes: &[u8], stopping: bool) -> bool {
        if self.input_closed || n != self.received.len() + 1 || bytes.len() > BYTES {
            return false;
        }
        if n == 8 {
            if !stopping || !matches!(self.mode, Mode::Raced | Mode::Interrupted) {
                return false;
            }
        } else if stopping {
            return false;
        }
        let Some(expected) = request(n) else {
            return false;
        };
        bytes == expected.as_bytes()
            || (n == 7 && bytes == expected.replace(FIRST, SECOND).as_bytes())
    }

    fn output(&self) -> &'static str {
        match self.mode {
            Mode::Raced => RACE,
            Mode::Interrupted => INTERRUPTED,
            _ => GOLDEN,
        }
    }

    fn respond(&self, intake: &Intake, through: usize) {
        let from = intake.queue.lock().unwrap().originals.len();
        for line in self.output().split_inclusive('\n').take(through).skip(from) {
            if self.second && line.contains(FIRST) {
                intake.read_batch(line.replace(FIRST, SECOND).as_bytes(), false);
            } else {
                intake.read_batch(line.as_bytes(), false);
            }
        }
    }
}

impl Write for Peer {
    fn write(&mut self, bytes: &[u8]) -> io::Result<usize> {
        let start = self.received.len() == 6;
        let n = if start && self.mode == Mode::Short {
            7
        } else {
            bytes.len()
        };
        self.received.push(bytes[..n].to_vec());
        if start {
            self.second = bytes != request(7).unwrap().as_bytes();
            // Deterministic loss after possible disclosure, never sleep or retry.
            if self.mode == Mode::Timeout {
                return Err(io::ErrorKind::TimedOut.into());
            }
        }
        Ok(n)
    }
    fn flush(&mut self) -> io::Result<()> {
        Ok(())
    }
}

pub(crate) struct Offline {
    intake: Intake,
    tx: Tx,
    peer: Option<Peer>,
    retained: Vec<Vec<u8>>,
    #[cfg(all(test, s6_live))]
    installed: bool,
}

impl Offline {
    pub(crate) fn launch(t: &Target, mode: Mode) -> io::Result<Self> {
        let mut incarnation = [0; 16];
        std::fs::File::open("/dev/urandom")?.read_exact(&mut incarnation)?;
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
        Ok(Self {
            intake: Intake::new(id, FRAMES, Instant::now() + Duration::from_secs(30)),
            tx: Tx::default(),
            peer: Some(Peer {
                mode,
                received: Vec::new(),
                input_closed: false,
                second: false,
            }),
            retained: Vec::new(),
            #[cfg(all(test, s6_live))]
            installed: false,
        })
    }
    pub(crate) fn stream(&self) -> &StreamId {
        &self.intake.id
    }
    pub(crate) fn session(&mut self) -> Session<'_> {
        Session(self)
    }
    pub(crate) fn status(&self) -> Status {
        self.intake.status(self.tx.uncertain, self.peer.is_none())
    }
    pub(crate) fn originals(&self) -> Vec<Frame> {
        self.intake.queue.lock().unwrap().originals.clone()
    }
    pub(crate) fn writes(&self) -> Vec<Vec<u8>> {
        self.peer
            .as_ref()
            .map_or(&self.retained, |peer| &peer.received)
            .clone()
    }
    pub(crate) fn write_once(&mut self, n: usize, bytes: &[u8]) -> WriteOutcome {
        self.session().write_once(n, bytes)
    }

    pub(crate) fn request_stop(&mut self) {
        if self.peer.is_some() {
            self.intake.queue.lock().unwrap().stopping = true
        }
    }
    pub(crate) fn deliver(&mut self) -> bool {
        let Some(peer) = &self.peer else { return false };
        let state = self.status();
        if peer.mode != Mode::Delayed
            || self.tx.sent != 7
            || state.last != 12
            || state.closure != Closure::Open
        {
            return false;
        }
        peer.respond(&self.intake, 17);
        self.status().last == 17
    }

    // Called only after A has validated the source and both sealed cursors.
    // Credit is cumulative, with exact ordered comparisons inside Intake.
    pub(crate) fn credit(&mut self, stream: &StreamId, physical: usize) -> bool {
        let state = self.status();
        if stream != self.stream() || physical < state.covered || physical > state.last {
            return false;
        }
        self.originals()[state.covered..physical]
            .iter()
            .all(|f| self.intake.acknowledge(f))
    }

    pub(crate) fn cancel(&mut self) -> bool {
        if self.peer.is_some() {
            self.request_stop();
            self.intake.queue.lock().unwrap().abort = true;
            self.intake.credit.notify_all();
        }
        self.close()
    }

    // Release the sole peer synchronously. Keep custody of both transcripts.
    // A reclaimed peer and a clean channel are separate facts.
    pub(crate) fn close(&mut self) -> bool {
        self.session().finish_input();
        if let Some(peer) = self.peer.take() {
            let state = self.status();
            let pending = match peer.mode {
                Mode::Delayed => self.tx.sent == 7 && state.last < 17,
                Mode::Raced | Mode::Interrupted => self.tx.sent == 7,
                _ => false,
            };
            if pending {
                self.intake.queue.lock().unwrap().fault = true
            }
            let tail: &[u8] = if peer.mode == Mode::Truncated && self.tx.sent == 7 {
                b"{"
            } else {
                b""
            };
            self.intake.read_batch(tail, true);
            self.retained = peer.received;
            #[cfg(test)]
            {
                let final_state = self.status();
                eprintln!("C5 {:?} writes={} start_bytes={} frames={} covered_at_close={} eof={} closure={:?} disposed={}",
                    peer.mode, self.retained.len(), self.retained.get(6).map_or(0,Vec::len),
                    final_state.last,final_state.covered, final_state.eof,final_state.closure,self.peer.is_none());
            }
        }
        self.peer.is_none()
    }
}

impl Endpoint for Offline {
    fn intake(&self) -> &Intake {
        &self.intake
    }
    fn status(&self) -> Status {
        Offline::status(self)
    }
    fn finish_input(&mut self) {
        if let Some(peer) = &mut self.peer {
            peer.input_closed = true
        }
    }
    fn write_frame(&mut self, n: usize, bytes: &[u8]) -> WriteOutcome {
        let state = self.status();
        let Some(peer) = self.peer.as_mut() else {
            return WriteOutcome::Rejected;
        };
        #[cfg(all(test, s6_live))]
        if self.installed {
            if state.closure != Closure::Open
                || peer.input_closed
                || !installed::matches_request(n, bytes, state.stopping)
                || Instant::now() >= self.intake.deadline
                || !self.tx.reserve(n, bytes)
            {
                return WriteOutcome::Rejected;
            }
            peer.received.push(bytes.to_vec());
            return self.tx.observe(bytes.len(), Ok(bytes.len()));
        }
        if state.closure != Closure::Open
            || !peer.accepts(n, bytes, state.stopping)
            || Instant::now() >= self.intake.deadline
            || !self.tx.reserve(n, bytes)
        {
            return WriteOutcome::Rejected;
        }
        let result = peer.write(bytes);
        if Instant::now() >= self.intake.deadline || (n == 7 && peer.mode == Mode::Unconfirmed) {
            return WriteOutcome::Uncertain;
        }
        let outcome = self.tx.observe(bytes.len(), result);
        if outcome == WriteOutcome::Complete(bytes.len()) {
            let through = match n {
                1 | 2 => 1,
                3 => 2,
                4 => 3,
                5 => 5,
                6 => 6,
                7 if matches!(peer.mode, Mode::Raced | Mode::Interrupted | Mode::Delayed) => 12,
                7 => 17,
                8 if peer.mode == Mode::Interrupted => 14,
                8 => 15,
                _ => unreachable!(),
            };
            peer.respond(&self.intake, through);
            if n == 7 && peer.mode == Mode::Trailing {
                self.intake.read_batch(&b"{\n"[..], false);
            }
        }
        outcome
    }
}

impl Drop for Offline {
    fn drop(&mut self) {
        if self.peer.is_some() {
            self.cancel();
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use WriteOutcome::*;

    fn setup(mode: Mode) -> Offline {
        let target = Target {
            assignment: "a".into(),
            attempt: "b".into(),
            dispatch: "d".into(),
            host_generation: 3,
            generation: 7,
        };
        let mut host = Offline::launch(&target, mode).unwrap();
        assert_eq!(host.stream().target.as_ref(), r#"["a","b","d",3,7]"#);
        for (n, last) in [1, 1, 2, 3, 5, 6].into_iter().enumerate() {
            let bytes = request(n + 1).unwrap().as_bytes();
            assert_eq!(
                host.session().write_once(n + 1, bytes),
                Complete(bytes.len())
            );
            assert_eq!(host.status().last, last);
        }
        host
    }
    fn transcript(host: &Offline) -> Vec<u8> {
        let mut out = Vec::new();
        for (i, f) in host.originals().iter().enumerate() {
            assert_eq!(&f.stream, host.stream());
            assert_eq!(f.position, i + 1);
            assert_eq!(f.bytes.last(), Some(&b'\n'));
            out.extend_from_slice(&f.bytes);
        }
        out
    }
    fn start(host: &mut Offline) {
        let encoded = request(7).unwrap().as_bytes();
        assert_eq!(
            host.session().write_once(7, encoded),
            Complete(encoded.len())
        );
        assert_eq!(host.session().write_once(7, encoded), Rejected);
        assert_eq!(host.writes().len(), 7);
    }
    #[test]
    fn golden() {
        let mut h = setup(Mode::Golden);
        assert_eq!(h.write_once(7, format!("{FIRST}\n").as_bytes()), Rejected);
        assert_eq!(
            h.write_once(
                7,
                request(7)
                    .unwrap()
                    .replace("\"id\":6", "\"id\":5")
                    .as_bytes()
            ),
            Rejected
        );
        start(&mut h);
        h.session().finish_input();
        assert_eq!(h.status().closure, Closure::Open);
        assert!(h.close() && h.peer.is_none());
        assert_eq!(h.session().status().closure, Closure::Clean);
        assert_eq!(transcript(&h), GOLDEN.as_bytes());
        assert_eq!(
            h.writes().concat(),
            REQUESTS
                .split_inclusive('\n')
                .take(7)
                .collect::<String>()
                .as_bytes()
        );
        let id = h.stream().clone();
        let mut other = id.clone();
        other.incarnation[0] ^= 1;
        assert!(!h.credit(&other, 17));
        assert!(!h.credit(&id, 18));
        assert_eq!(h.status().covered, 0);
        assert!(h.credit(&id, 17) && h.credit(&id, 17));
        assert!(!h.credit(&id, 16));
        assert_eq!(h.status().covered, 17);
        assert!(h.session().frame(17).is_none());
        assert_eq!(transcript(&h), GOLDEN.as_bytes());
    }

    #[test]
    fn delayed() {
        let mut h = setup(Mode::Delayed);
        start(&mut h);
        let prefix = h.originals();
        assert_eq!(prefix.len(), 12);
        let id = h.stream().clone();
        assert!(h.credit(&id, 12));
        assert_eq!(h.status().closure, Closure::Open);
        assert!(h.deliver() && !h.deliver());
        assert_eq!(&h.originals()[..12], prefix.as_slice());
        assert_eq!(h.session().frame(13).unwrap().position, 13);
        assert_eq!(h.session().frame(14).unwrap().position, 14);
        assert_eq!(h.status().closure, Closure::Open);
        assert!(h.close());
        assert_eq!(h.status().closure, Closure::Clean);
        assert_eq!(transcript(&h), GOLDEN.as_bytes());
        assert!(h.credit(&id, 17));
        assert_eq!(h.writes().len(), 7);
    }

    #[test]
    fn stop() {
        let mut before = setup(Mode::Golden);
        before.request_stop();
        assert_eq!(
            before.write_once(7, request(7).unwrap().as_bytes()),
            Rejected
        );
        assert!(before.cancel());
        assert_eq!(before.writes().len(), 6);
        assert_eq!(before.status().closure, Closure::Incomplete);

        for mode in [Mode::Raced, Mode::Interrupted] {
            let mut h = setup(mode);
            let encoded = request(7).unwrap().replace(FIRST, SECOND);
            assert_eq!(h.write_once(7, encoded.as_bytes()), Complete(encoded.len()));
            assert_eq!(h.status().last, 12);
            let interrupt = request(8).unwrap().as_bytes();
            assert_eq!(h.write_once(8, interrupt), Rejected);
            h.request_stop();
            assert!(h.session().status().stopping);
            assert_eq!(h.write_once(7, encoded.as_bytes()), Rejected);
            assert_eq!(h.write_once(8, interrupt), Complete(interrupt.len()));
            assert_eq!(h.write_once(8, interrupt), Rejected);
            assert!(h.close());
            assert_eq!(h.status().closure, Closure::Clean);
            let trace = if mode == Mode::Raced {
                RACE
            } else {
                INTERRUPTED
            };
            assert_eq!(transcript(&h), trace.replace(FIRST, SECOND).as_bytes());
            assert_eq!(
                h.writes().concat(),
                REQUESTS.replace(FIRST, SECOND).as_bytes()
            );
        }
    }

    #[test]
    fn uncertain() {
        let encoded = request(7).unwrap().as_bytes();
        for mode in [Mode::Short, Mode::Timeout, Mode::Unconfirmed] {
            let mut h = setup(mode);
            let short = mode == Mode::Short;
            let outcome = h.session().write_once(7, encoded);
            assert_eq!(outcome, if short { Short(7) } else { Uncertain });
            assert_eq!(h.write_once(7, encoded), Rejected);
            h.request_stop();
            assert_eq!(h.write_once(8, request(8).unwrap().as_bytes()), Rejected);
            assert!(h.close());
            assert_eq!(h.status().closure, Closure::Incomplete);
            assert_eq!(h.status().last, 6);
            assert_eq!(h.writes().len(), 7);
            assert_eq!(
                h.writes()[6].as_slice(),
                if short { &encoded[..7] } else { encoded }
            );
        }
    }

    #[test]
    fn incomplete() {
        for mode in [Mode::Truncated, Mode::Trailing, Mode::Delayed] {
            let mut h = setup(mode);
            start(&mut h);
            let prefix = h.originals();
            if mode == Mode::Delayed {
                assert!(h.cancel());
                assert!(!h.deliver());
            }
            assert!(h.close());
            assert_eq!(prefix, h.originals());
            if mode == Mode::Trailing {
                // Malformed JSON is B's decision. Transport preserved the LF.
                assert_eq!(h.status().closure, Closure::Clean);
                assert_eq!(&*prefix[17].bytes, b"{\n");
            } else {
                assert_eq!(h.status().closure, Closure::Incomplete);
                assert_eq!(prefix.len(), if mode == Mode::Delayed { 12 } else { 17 });
            }
            assert_eq!(h.write_once(7, request(7).unwrap().as_bytes()), Rejected);
            assert_eq!(h.writes().len(), 7);
        }
    }
}
