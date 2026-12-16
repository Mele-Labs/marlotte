//! A-005. Caller must supply an independently authenticated private peer.
//! No discovery, fallback, persistent storage or submission capability.
use marlotte_engine_api::qualified::{Failure::*, *};
use std::{
    io::{Read, Write},
    net::Shutdown,
    os::unix::net::UnixStream,
    time::Duration,
};

fn transfer(
    mut peer: UnixStream,
    header: &[u8],
    data: &[u8],
    guard: Option<(&dyn Verifier, &Call)>,
) -> Check<Vec<u8>> {
    let t = Some(Duration::from_secs(3));
    peer.set_read_timeout(t).map_err(|_| Interrupted)?;
    peer.set_write_timeout(t).map_err(|_| Interrupted)?;
    let mut send = || {
        peer.write_all(header)
            .and_then(|_| peer.write_all(data))
            .and_then(|_| peer.shutdown(Shutdown::Write))
            .map_err(|_| Interrupted)
    };
    if let Some((pin, c)) = guard {
        pin.before(c, &mut send)?
    } else {
        send()?
    }
    let mut raw = vec![];
    peer.take((MAX + 4097) as u64)
        .read_to_end(&mut raw)
        .map_err(|_| Interrupted)?;
    require(raw.len() <= MAX + 4096, Interrupted)?;
    let n = raw
        .windows(4)
        .position(|w| w == b"\r\n\r\n")
        .ok_or(Interrupted)?
        + 4;
    let (header, body) = raw.split_at(n);
    let matches = |status: &str| {
        header
            == format!(
                "HTTP/1.1 {status}\r\nContent-Length: {}\r\nConnection: close\r\n\r\n",
                body.len()
            )
            .as_bytes()
    };
    if matches("403 Forbidden") && body == br#"{"error":"Denied"}"# {
        return Err(Denied);
    }
    if matches("409 Conflict") {
        return Err(decode::<ErrorBody>(body)?.error);
    }
    require(matches("200 OK"), Interrupted)?;
    Ok(body.to_vec())
}
/// An injected host must bind each socket to the attested session. No
/// filesystem connector is provided by this crate.
pub trait Peer: Verifier {
    fn binding(&self) -> Check<String>;
    fn open(&self) -> Check<UnixStream>;
}
/// No access to unverified fields outside the typed installation gate.
#[derive(Clone)]
pub struct Pending(Answer);
impl Pending {
    pub fn parse(bytes: &[u8]) -> Check<Self> {
        decode(bytes).map(Self)
    }
}
pub struct Profile(String);
impl Profile {
    pub fn negotiate(peer: &impl Peer) -> Check<Self> {
        let binding = peer.binding()?;
        let name = transfer(
            peer.open()?,
            b"GET /q2/profile HTTP/1.1\r\nHost: localhost\r\n\r\n",
            b"",
            None,
        )?;
        require(name == b"Q2", Unsupported)?;
        require(binding == peer.binding()?, Foreign)?;
        Ok(Self(binding))
    }
    /// The host pins both socket ends to the same negotiated peer under its
    /// authority. The verifier checks that enrollment again before any write.
    pub fn read(&self, host: &impl Peer, c: &Call) -> Check<Pending> {
        require(self.0 == host.binding()?, Foreign)?;
        let peer = host.open()?;
        require(self.0 == host.binding()?, Foreign)?;
        let body = encode(c)?;
        let h = format!(
            "POST /q2/call HTTP/1.1\r\nHost: localhost\r\nContent-Length: {}\r\n\r\n",
            body.len()
        );
        Pending::parse(&transfer(peer, h.as_bytes(), &body, Some((host, c)))?)
    }
}
#[derive(Default)]
pub struct View {
    pair: Option<(Head, Vec<Row>, String, String, u64)>,
    pending: Option<Call>,
    used: std::collections::HashSet<String>,
}
impl View {
    pub fn checkpoint(&self, v: &dyn Verifier) -> Option<Head> {
        let (head, _, actor, recipient, epoch) = self.pair.as_ref()?;
        v.checkpoint(actor, recipient, *epoch, head).ok()
    }
    fn prior(&self) -> Option<&Head> {
        self.pair.as_ref().map(|p| &p.0)
    }
    pub fn begin(&mut self, c: &Call) -> Check<()> {
        self.pending = None;
        require(
            self.used.len() < 80 && self.used.insert(c.request.clone()),
            Interrupted,
        )?;
        require(
            c.v == 2 && c.op == c.input.op() && c.op == c.projection,
            Unsupported,
        )?;
        // Never reveal cached membership from an unverified begin.
        self.pending = Some(c.clone());
        Ok(())
    }
    pub fn invalidate(&mut self) {
        self.pending = None;
    }
    /// This is the sole release path from a view. There is no cached-data getter.
    pub fn finish(&mut self, v: &dyn Verifier, Pending(a): Pending) -> Check<Output> {
        let c = self.pending.as_ref().ok_or(Interrupted)?;
        require(a.request == c.request, Interrupted)?;
        let c = self.pending.take().ok_or(Interrupted)?;
        let staged = self.stage(&c, &a);
        let verdict = staged.as_ref().map(|_| ()).map_err(|e| *e);
        let mut released = Err(NoProof);
        v.apply(&c, &a, verdict, &mut || {
            if let Ok(pair) = &staged {
                if let Some(pair) = pair {
                    self.pair = Some(pair.clone());
                }
                released = Ok(a.result.clone());
            }
        })?;
        released
    }
    fn stage(&self, c: &Call, a: &Answer) -> Check<Option<(Head, Vec<Row>, String, String, u64)>> {
        if let Some((_, _, actor, recipient, _)) = &self.pair {
            require(c.principal == *actor && c.recipient == *recipient, Denied)?;
        }
        match &c.input {
            Input::Snapshot {} => require(self.pair.is_none(), Diverged)?,
            Input::Since { prior } => require(self.prior() == Some(prior), Coverage)?,
            Input::Show { prior, .. } => require(
                self.prior().map_or(prior.position == 0, |h| h == prior),
                Coverage,
            )?,
        }
        require(
            a.v == 2 && a.op == c.op && a.epoch == c.epoch && a.head.scope == c.scope,
            Integrity,
        )?;
        if let Some(h) = c.input.prior() {
            a.head.source(h)?;
        }
        let staged = match (&c.input, &a.result) {
            (Input::Show { reference, .. }, Output::Report(item)) => {
                item.reference.matches(reference)?;
                None
            }
            (Input::Snapshot {} | Input::Since { .. }, Output::Rows(rows)) => {
                let mut next = self.pair.as_ref().map(|p| p.1.clone()).unwrap_or_default();
                next.extend_from_slice(rows);
                require(next.len() as u64 == a.head.position, Coverage)?;
                validate(&next)?;
                Some((
                    a.head.clone(),
                    next,
                    c.principal.clone(),
                    c.recipient.clone(),
                    c.epoch,
                ))
            }
            _ => return Err(Integrity),
        };
        Ok(staged)
    }
}
