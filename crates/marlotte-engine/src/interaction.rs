//! A2 only. No production constructor, v1 dispatch, Q2 store or provider.
//! Exclusive mutable custody models the fence. The harness must retain it
//! independently across SQLite reopen. This cannot establish OS isolation.
#![allow(unexpected_cfgs)]
#[cfg(d3_assignment)]
pub mod assignment;
#[cfg(any(test, voyage_offline))]
mod voyage;

#[cfg(all(voyage_offline, not(test)))]
pub fn offline_voyage() -> Result<(), Hold> {
    voyage::tests::driver::interfaces::serve_offline()
}
#[cfg(all(
    voyage_offline,
    any(not(d22_desktop), s6_live, d3_assignment, d22_attended, build_voyage)
))]
compile_error!("voyage_offline requires an isolated offline desktop profile");
use crate::{agent_turn as b, ids, store, Clock};
use marlotte_engine_api::interaction::*;
use rusqlite::Connection;
use serde::{Deserialize, Serialize};
use time::OffsetDateTime;

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum Cut {
    None,
    Audit,
    Prepared,
    Committed,
    Sealed,
    BeforeWrite,
    PartialWrite,
    AfterWrite,
}

/// Injected facts from the trusted test peer, never from a Submit payload.
pub struct Evidence {
    pub approved: Message,
    pub actual: Route,
    pub read: bool,
    pub submit: bool,
    pub interrupt: bool,
    pub bootstrap: bool,
    pub eligible: bool,
    pub cost_enforced: bool,
    pub host_owned: bool,
    pub host_generation: u64,
    pub reservation_intact: bool,
    pub capacity_including_own: u32,
    pub valid_until: i64,
    pub reported_tokens: Option<u64>,
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
struct Record {
    turn: Turn,
    frames: Vec<Fact>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    intake: Option<sealed::Intake>,
}
#[derive(Clone, Serialize, Deserialize)]
struct State {
    #[cfg(any(test, voyage_offline))]
    #[serde(default, skip_serializing_if = "Option::is_none")]
    voyage: Option<voyage::Log>,
    #[cfg(any(test, voyage_offline))]
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    commands: Vec<voyage::Command>,
    #[cfg(d3_assignment)]
    #[serde(default, skip_serializing_if = "Option::is_none")]
    work: Option<assignment::Work>,
    origin: Origin,
    head: u64,
    records: Vec<Record>,
    // Private attributable decisions. Audit does not move the observed head.
    audit: Vec<(String, i64, u64, String, String, String)>,
}

#[derive(Default)]
pub struct SyntheticCustody {
    #[cfg(d22_desktop)]
    directory: Option<std::path::PathBuf>,
    seal: Option<Vec<u8>>,
    prepared: Option<Vec<u8>>,
    held: std::cell::Cell<bool>,
    epoch: u64,
    denied: u64,
    // The one attended stream retains raw evidence only under the original
    // writer's custody. SQLite records positions and the admitted projection.
    #[cfg(s6_live)]
    originals: Option<(Target, Vec<sealed::Frame>)>,
}

// The trusted disposable desktop persists the same custody comparison across
// process restarts. Only the exact prepared successor can finish after process loss.
// Simultaneous rollback of the entire private profile remains out of scope.
#[cfg(d22_desktop)]
impl SyntheticCustody {
    pub fn desktop(dir: &std::path::Path, fresh: bool) -> Result<Self, Hold> {
        let seal = if fresh {
            None
        } else {
            Some(std::fs::read(dir.join("seal")).map_err(|_| Hold::Integrity)?)
        };
        let mut c = Self {
            seal,
            directory: Some(dir.to_owned()),
            ..Self::default()
        };
        if dir
            .join("prepared")
            .try_exists()
            .map_err(|_| Hold::Storage)?
        {
            c.prepared = Some(std::fs::read(dir.join("prepared")).map_err(|_| Hold::Integrity)?);
        }
        Ok(c)
    }
    fn persist(&self, image: Option<&[u8]>) -> Result<(), Hold> {
        use std::io::Write;
        let Some(dir) = &self.directory else {
            return Ok(());
        };
        let pending = dir.join("prepared");
        if let Some(data) = image {
            let temp = dir.join("writing");
            let mut f = std::fs::File::create_new(&temp).map_err(|_| Hold::Storage)?;
            f.write_all(data)
                .and_then(|_| f.sync_all())
                .map_err(|_| Hold::Storage)?;
            std::fs::rename(temp, &pending).map_err(|_| Hold::Storage)?;
        } else {
            std::fs::rename(pending, dir.join("seal")).map_err(|_| Hold::Storage)?;
        }
        std::fs::File::open(dir)
            .and_then(|f| f.sync_all())
            .map_err(|_| Hold::Storage)
    }
}
impl SyntheticCustody {
    pub fn known_restore(&mut self) {
        self.held.set(true)
    }
    /// Negative fixture only. Fork a refusal-only prefix, never a live claim.
    pub fn fork_refusals(&self) -> Result<Self, Hold> {
        if self.prepared.is_some() || self.held.get() {
            return Err(Hold::Integrity);
        }
        let s: State = serde_json::from_slice(self.seal.as_ref().ok_or(Hold::Integrity)?)
            .map_err(|_| Hold::Integrity)?;
        if !s.records.iter().all(|r| r.turn.has(Fact::Refused)) {
            return Err(Hold::Integrity);
        }
        Ok(Self {
            seal: self.seal.clone(),
            epoch: self.epoch,
            denied: self.denied,
            #[cfg(s6_live)]
            originals: None,
            ..Self::default()
        })
    }
}

/// One injected sink. Implementations count real callback entries, not rows.
pub trait Effects {
    /// Positive observation only. Missing or mismatched evidence spends the launch right.
    fn launch(&mut self, target: &Target) -> Option<Target>;
    fn write(&mut self, target: &Target, body: &str, partial: bool) -> Option<(Target, String)>;
    fn cancel(&mut self, target: &Target);
}

pub struct Disposable<'a> {
    db: Connection,
    custody: &'a mut SyntheticCustody,
    clock: &'a dyn Clock,
    sink: &'a mut dyn Effects,
    origin: Origin,
    pub evidence: Evidence,
    pub cut: Cut,
    ticket: Option<Stamp>,
    last: Option<(Stamp, String)>,
    live: Option<Target>,
}

const STATE_LIMIT: usize = 2 * 1024 * 1024;
fn bytes(s: &State) -> Result<Vec<u8>, Hold> {
    let data = serde_json::to_vec(s).map_err(|_| Hold::Storage)?;
    if data.len() > STATE_LIMIT {
        return Err(Hold::Busy);
    }
    Ok(data)
}
fn read(db: &Connection) -> Result<Vec<u8>, Hold> {
    db.query_row(
        "SELECT body FROM interaction WHERE singleton=1",
        [],
        |row| row.get(0),
    )
    .map_err(|_| Hold::Storage)
}
/// Single owner-approved S6.10.3 input, exclusive to the disabled attended profile.
#[cfg(all(s6_live, d3_mounted, d3_assignment))]
pub const ATTENDED_MESSAGE: &str = assignment::NATIVE;
#[cfg(all(s6_live, not(d3_mounted)))]
pub const ATTENDED_MESSAGE: &str =
    "What makes a software development tool enjoyable to use every day?";

fn binding<'a>(
    m: &'a Message,
    route: &'a Route,
    origin: &'a Origin,
    target: &'a Target,
) -> Option<b::Binding<'a>> {
    #[cfg(s6_live)]
    let billing = match route.payer.as_str() {
        #[cfg(all(d3_mounted, d3_assignment, any(c2_fixture, d3_attended)))]
        "managed-chatgpt"
            if m.body == assignment::NATIVE
                && route.input_limit == m.body.len()
                && m.source == "draft"
                && m.intent == format!("desktop-{}", m.revision)
                && m.approval == format!("proposal-{}", m.intent)
                && target.assignment == origin.history
                && origin.actor == "owner"
                && !route.final_only
                && route.generation == 1
                && route.epoch == 1 =>
        {
            b::Billing::ManagedChatGpt
        }
        #[cfg(not(d3_mounted))]
        "managed-chatgpt"
            if (if cfg!(d22_attended) {
                !m.body.trim().is_empty()
                    && m.body.len() <= 4096
                    && route.input_limit == 4096
                    && m.revision
                        .parse::<u64>()
                        .is_ok_and(|r| r > 0 && r.to_string() == m.revision)
            } else {
                m.body == ATTENDED_MESSAGE && m.revision == "1" && route.input_limit == m.body.len()
            }) && m.intent == "send-1"
                && m.source == "draft"
                && !route.final_only
                && route.generation == 1
                && route.epoch == 1
                && origin.actor == "owner"
                && m.approval == format!("owner-{}", origin.history) =>
        {
            b::Billing::ManagedChatGpt
        }
        #[cfg(test)]
        "included" if route.model == "fictional" => b::Billing::IncludedOnly,
        _ => return None,
    };
    #[cfg(not(s6_live))]
    let billing = b::Billing::IncludedOnly;
    Some(b::Binding {
        approval: &m.approval,
        assignment: &target.assignment,
        attempt: &target.attempt,
        purpose: if cfg!(d3_mounted) {
            "development"
        } else {
            "conversation"
        },
        scope: &origin.scope,
        grant: &origin.actor,
        grant_epoch: route.epoch,
        expires: OffsetDateTime::from_unix_timestamp(route.expires).ok()?,
        connection: &route.connection,
        generation: route.generation,
        account: &route.account,
        organization: if cfg!(s6_live) {
            &route.account
        } else {
            "fictional"
        },
        payer: &route.payer,
        billing,
        recipient: &route.recipient,
        destination: &route.destination,
        model: &route.model,
        runtime: if cfg!(s6_live) {
            "codex-app-server"
        } else {
            "synthetic"
        },
        limits: b::Limits {
            input_bytes: route.input_limit,
            output_tokens: if cfg!(s6_live) && route.payer == "managed-chatgpt" {
                0
            } else {
                256
            },
            seconds: if cfg!(s6_live) { 120 } else { 60 },
            micro_usd: 0,
        },
        review_attempts: 1,
        review_micro_usd: 0,
        tools: if cfg!(d3_mounted) {
            &[
                "repository-inspection",
                "workspace-edit",
                "development-commands",
            ]
        } else {
            &[]
        },
        additions: &[],
        intermediaries: &[],
        retries: 0,
    })
}
fn selection(m: &Message) -> b::Selection<'_> {
    b::Selection {
        source: &m.source,
        revision: &m.revision,
        text: &m.body,
    }
}
impl<'a> Disposable<'a> {
    pub fn open(
        path: &std::path::Path,
        origin: Origin,
        custody: &'a mut SyntheticCustody,
        evidence: Evidence,
        clock: &'a dyn Clock,
        sink: &'a mut dyn Effects,
    ) -> Result<Self, Hold> {
        if custody.held.get() {
            return Err(Hold::Integrity);
        }
        let fresh = custody.seal.is_none();
        let db = store::interaction_db(path, fresh).map_err(|_| Hold::Storage)?;
        if fresh {
            let body = bytes(&State {
                #[cfg(any(test, voyage_offline))]
                voyage: None,
                #[cfg(any(test, voyage_offline))]
                commands: Vec::new(),
                #[cfg(d3_assignment)]
                work: None,
                origin: origin.clone(),
                head: 0,
                records: vec![],
                audit: vec![],
            })?;
            db.execute("UPDATE interaction SET body=?1", [&body])
                .map_err(|_| Hold::Storage)?;
            #[cfg(d22_desktop)]
            {
                custody.persist(Some(&body))?;
                custody.persist(None)?;
            }
            custody.seal = Some(body);
        }
        let actual = read(&db)?;
        #[cfg(d22_desktop)]
        if custody.directory.is_some() && custody.prepared.is_some() {
            if custody.prepared.as_ref() != Some(&actual) {
                return Err(Hold::Integrity);
            }
            custody.persist(None)?;
        }
        if let Some(prepared) = &custody.prepared {
            if actual != *prepared {
                custody.held.set(true);
                return Err(Hold::Integrity);
            }
            custody.seal = custody.prepared.take();
        }
        let mut engine = Self {
            db,
            custody,
            clock,
            sink,
            origin,
            evidence,
            cut: Cut::None,
            ticket: None,
            last: None,
            live: None,
        };
        engine.state()?;
        #[cfg(d3_assignment)]
        if let Some(w) = engine.state()?.work {
            engine.custody.denied = engine.custody.denied.max(w.denied_through);
        }
        engine.refresh_grant();
        Ok(engine)
    }

    #[cfg(d22_attended)]
    pub fn single_exchange_room(&self) -> Result<bool, Hold> {
        let state = self.state()?;
        Ok(state.records.is_empty()
            && state.head == 0
            && self
                .custody
                .seal
                .as_ref()
                .is_some_and(|seal| seal.len() <= 4096))
    }

    #[cfg(d22_desktop)]
    pub fn desktop_room(&self, used: &[String]) -> Result<bool, Hold> {
        let s = self.state()?;
        if !s.records.iter().map(|r| &r.turn.message.intent).eq(used) {
            return Err(Hold::Unknown);
        }
        // Reserve the entire fixed peer exchange before admitting a turn.
        // At most two escaped copies of 4096 bytes (48 KiB), two user
        // echoes as decimal byte arrays (192 KiB), plus 144 KiB for the
        // fixed frames, response, receipts and remaining audit operations.
        let size = self.custody.seal.as_ref().ok_or(Hold::Integrity)?.len();
        Ok(size <= STATE_LIMIT - 384 * 1024)
    }
    fn state(&self) -> Result<State, Hold> {
        if self.custody.held.get() || self.custody.prepared.is_some() {
            return Err(Hold::Integrity);
        }
        let data = read(&self.db)?;
        if Some(&data) != self.custody.seal.as_ref() {
            self.custody.held.set(true);
            return Err(Hold::Integrity);
        }
        let s: State = serde_json::from_slice(&data).map_err(|_| Hold::Integrity)?;
        if s.origin != self.origin {
            return Err(Hold::Integrity);
        }
        // The fictional desktop alone retains its synthetic frames across restart.
        #[cfg(all(s6_live, not(all(c2_fixture, d3_mounted))))]
        let s = {
            let mut state = s;
            for record in &mut state.records {
                if let Some(prefix) = record.intake.as_mut().and_then(|i| i.prefix.as_mut()) {
                    let (target, originals) =
                        self.custody.originals.as_ref().ok_or(Hold::Unknown)?;
                    if record.turn.target.as_ref() != Some(target)
                        || originals.len() != prefix.frames.len()
                        || originals
                            .iter()
                            .zip(&prefix.frames)
                            .any(|(a, b)| a.position != b.position)
                    {
                        return Err(Hold::Integrity);
                    }
                    prefix.frames.clone_from(originals);
                }
            }
            state
        };
        Ok(s)
    }
    fn allowed(&self) -> bool {
        let epoch = self.evidence.actual.epoch;
        self.evidence.read
            && self.clock.now().unix_timestamp() < self.evidence.valid_until
            && epoch > self.custody.denied
            && epoch == self.custody.epoch
    }
    fn refresh_grant(&mut self) {
        let epoch = self.evidence.actual.epoch;
        self.custody.epoch = self.custody.epoch.max(epoch);
        if !self.evidence.read {
            self.custody.denied = self.custody.denied.max(epoch)
        }
        if !self.allowed() {
            self.live = None;
            self.last = None
        }
    }
    pub fn revoke(&mut self) -> Result<(), Hold> {
        self.evidence.read = false;
        self.refresh_grant();
        self.ticket = None;
        let mut s = self.state()?;
        #[cfg(d3_assignment)]
        if let Some(w) = s.work.as_mut() {
            if w.denied_through < self.custody.denied {
                w.denied_through = self.custody.denied;
                let id = w.allocation.assignment.clone();
                self.commit(s, "revoke", &id, "assignment access withdrawn", true)?;
                s = self.state()?;
            }
        }
        let Some(t) = s
            .records
            .iter_mut()
            .map(|r| &mut r.turn)
            .find(|t| t.target.is_some() && !t.has(Fact::Reclaimed))
        else {
            return Ok(());
        };
        if t.has(Fact::ContainmentRequested) {
            return Ok(());
        }
        let target = t.target.clone().ok_or(Hold::Integrity)?;
        let cancel = t.has(Fact::Launched)
            && !t.has(Fact::Exited)
            && !t.has(Fact::StopRequested)
            && !t.has(Fact::Lost)
            && self.owns(t, &target);
        let intent = t.message.intent.clone();
        t.facts.push(Fact::ContainmentRequested);
        if !t.has(Fact::Exposed) && !t.has(Fact::Blocked) {
            t.facts.push(Fact::Blocked)
        }
        self.commit(s, "revoke", &intent, "containment requested", true)?;
        if cancel {
            self.sink.cancel(&target)
        }
        Ok(())
    }
    fn authorized(&self, m: &Message, t: &Target) -> bool {
        let e = &self.evidence;
        let expected = &e.approved;
        if !self.allowed()
            || !e.reservation_intact
            || !e.submit
            || !e.bootstrap
            || !e.host_owned
            || t.host_generation == 0
            || t.host_generation != e.host_generation
            || expected != m
            || m.body.trim().is_empty()
            || m.route.context != "body"
            || e.actual.context != "body"
            || e.actual.final_only != m.route.final_only
            || t.generation != e.actual.generation
        {
            return false;
        }
        let Some(binding_expected) = binding(expected, &expected.route, &self.origin, t) else {
            return false;
        };
        let approval = b::Approval {
            binding: binding_expected,
            selected: selection(expected),
        };
        let actual = binding(m, &e.actual, &self.origin, t).and_then(|actual| {
            Some(b::Evidence {
                actual,
                valid_until: OffsetDateTime::from_unix_timestamp(e.valid_until).ok()?,
                grant_active: e.submit,
                eligible: e.eligible,
                sharing: e.read,
                host_enforced: e.host_owned,
                cost_enforced: e.cost_enforced,
                capacity: b::Capacity {
                    attempts: e.capacity_including_own,
                    micro_usd: 0,
                },
                reported_tokens: e.reported_tokens,
            })
        });
        b::construct(self.clock, selection(m), &approval, actual).is_ok()
    }
    fn id(&self) -> String {
        ids::ulid(self.clock.now())
    }
    fn commit(
        &mut self,
        mut s: State,
        op: &str,
        intent: &str,
        result: &str,
        changed: bool,
    ) -> Result<(), Hold> {
        #[cfg(any(test, voyage_offline))]
        if s.voyage.is_some() {
            #[cfg(d3_assignment)]
            if s.work.is_some() {
                return Err(Hold::Conflict);
            }
            if !s.records.is_empty() {
                return Err(Hold::Conflict);
            }
        }
        if s.audit.len() >= 1024 || self.cut == Cut::Audit {
            self.custody.held.set(true);
            return Err(Hold::Storage);
        }
        if changed {
            s.head += 1
        }
        s.audit.push((
            self.id(),
            self.clock.now().unix_timestamp(),
            self.custody.epoch,
            op.into(),
            intent.into(),
            result.into(),
        ));
        let successor = bytes(&s)?;
        self.custody.prepared = Some(successor.clone());
        #[cfg(d22_desktop)]
        self.custody.persist(Some(&successor))?;
        if self.cut == Cut::Prepared {
            return Err(Hold::Unknown);
        }
        let tx = self
            .db
            .transaction_with_behavior(rusqlite::TransactionBehavior::Immediate)
            .map_err(|_| Hold::Storage)?;
        if read(&tx)? != *self.custody.seal.as_ref().ok_or(Hold::Integrity)? {
            return Err(Hold::Integrity);
        }
        tx.execute("UPDATE interaction SET body=?1", [&successor])
            .map_err(|_| Hold::Storage)?;
        tx.commit().map_err(|_| Hold::Storage)?;
        if self.cut == Cut::Committed {
            return Err(Hold::Unknown);
        }
        if read(&self.db)? != successor {
            return Err(Hold::Integrity);
        }
        #[cfg(d22_desktop)]
        self.custody.persist(None)?;
        self.custody.seal = self.custody.prepared.take();
        if self.cut == Cut::Sealed {
            self.live = None;
            return Err(Hold::Unknown);
        }
        Ok(())
    }

    fn submit(&mut self, s: &mut State, m: Message) -> Result<bool, Hold> {
        if let Some(record) = s.records.iter().find(|r| r.turn.message.intent == m.intent) {
            return if record.turn.message == m {
                Ok(false)
            } else {
                Err(Hold::Conflict)
            };
        }
        #[cfg(d3_assignment)]
        if !s.work.as_ref().is_some_and(|w| w.admits(&m)) {
            return Err(Hold::Denied);
        }
        if s.records.len() >= 32 {
            return Err(Hold::Busy);
        }
        let target = Target {
            #[cfg(not(d3_assignment))]
            assignment: self.id(),
            #[cfg(d3_assignment)]
            assignment: s
                .work
                .as_ref()
                .map_or_else(|| self.id(), |w| w.allocation.assignment.clone()),
            attempt: self.id(),
            dispatch: self.id(),
            host_generation: self.evidence.host_generation,
            generation: m.route.generation,
        };
        let available = s.records.iter().all(|r| {
            r.turn.has(Fact::Refused) || (r.turn.resolved() && r.turn.has(Fact::Reclaimed))
        });
        let admitted = available
            && !s
                .records
                .iter()
                .any(|r| r.turn.message.approval == m.approval)
            && self.authorized(&m, &target);
        let turn = Turn {
            message: m,
            receipt: self.id(),
            target: admitted.then_some(target),
            facts: vec![if admitted {
                Fact::Admitted
            } else {
                Fact::Refused
            }],
            stops: vec![],
            disputed: false,
        };
        s.records.push(Record {
            turn,
            frames: vec![],
            intake: None,
        });
        Ok(true)
    }
    fn stop(&self, s: &mut State, intent: &str, t: &Target, key: &str) -> Result<bool, Hold> {
        if !self.evidence.interrupt {
            return Err(Hold::Denied);
        }
        if key.trim().is_empty() || key.len() > 128 {
            return Err(Hold::Invalid);
        }
        if let Some(prior) = s
            .records
            .iter()
            .find(|r| r.turn.stops.iter().any(|k| k.key == key))
        {
            return if prior.turn.message.intent == intent && prior.turn.target.as_ref() == Some(t) {
                Ok(false)
            } else {
                Err(Hold::Conflict)
            };
        }
        let turn = &mut s
            .records
            .iter_mut()
            .find(|r| r.turn.message.intent == intent && r.turn.target.as_ref() == Some(t))
            .ok_or(Hold::Conflict)?
            .turn;
        if turn.stops.len() >= 16 {
            return Err(Hold::Busy);
        }
        let outcome = if turn.resolved() || turn.has(Fact::Reclaimed) {
            StopDecision::TooLate
        } else if turn.stops.is_empty() {
            StopDecision::Requested
        } else {
            StopDecision::AlreadyRequested
        };
        turn.stops.push(StopReceipt {
            key: key.to_owned(),
            receipt: self.id(),
            outcome,
        });
        if turn.stops.len() == 1 {
            if turn.resolved() || turn.has(Fact::Reclaimed) {
                turn.facts.push(Fact::TooLate)
            } else {
                turn.facts.push(Fact::StopRequested);
                if !turn.has(Fact::Exposed) {
                    turn.facts.push(Fact::Blocked)
                }
            }
        }
        Ok(true)
    }
}

fn lookup(s: &State, key: &str) -> Option<Turn> {
    s.records
        .iter()
        .find(|r| r.turn.message.intent == key)
        .map(|r| {
            let mut t = r.turn.clone();
            if r.intake.is_some() && t.disputed {
                t.facts.retain(|f| {
                    !matches!(
                        f,
                        Fact::Answer(_) | Fact::Completed | Fact::Stopped | Fact::Failed
                    )
                });
            }
            t
        })
}
impl Port for Disposable<'_> {
    fn issue(&mut self) -> Stamp {
        self.refresh_grant();
        self.last = None;
        let stamp = Stamp {
            origin: self.origin.clone(),
            epoch: self.evidence.actual.epoch,
            nonce: self.id(),
        };
        self.ticket = Some(stamp.clone());
        stamp
    }
    fn exchange(&mut self, stamp: &Stamp, op: Operation) -> Result<Projection, Hold> {
        self.refresh_grant();
        if self.ticket.take().as_ref() != Some(stamp) {
            return Err(Hold::Denied);
        }
        let mut s = self.state()?;
        let key = op.intent();
        let (name, permission) = match &op {
            Operation::Submit(_) => ("submit".to_owned(), self.evidence.submit),
            Operation::Interrupt { key, .. } => {
                (format!("interrupt/{key}"), self.evidence.interrupt)
            }
            Operation::Observe { stop, .. } => (format!("observe/{stop:?}"), true),
        };
        let name = format!("{}/{}", stamp.nonce, name);
        let decision = if !permission || !self.allowed() || stamp.epoch != self.custody.epoch {
            Err(Hold::Denied)
        } else if key.trim().is_empty() || key.len() > 128 {
            Err(Hold::Invalid)
        } else {
            match &op {
                Operation::Submit(m)
                    if m.body.trim().is_empty() || m.body.len() > 4096.min(m.route.input_limit) =>
                {
                    Err(Hold::Invalid)
                }
                Operation::Submit(m) => self.submit(&mut s, m.clone()),
                Operation::Interrupt {
                    target, key: stop, ..
                } => self.stop(&mut s, key, target, stop),
                Operation::Observe { .. } => Ok(false),
            }
        };
        let changed = match decision {
            Err(h) => {
                self.commit(s, &name, key, &format!("{h:?}"), false)?;
                return Err(h);
            }
            Ok(c) => c,
        };
        let turn = lookup(&s, key);
        let result = match (&op, &turn) {
            (_, None) => "absent",
            (Operation::Observe { .. }, _) => "read",
            _ if !changed => "duplicate",
            (Operation::Submit(_), Some(t)) if t.target.is_none() => "refused",
            (Operation::Submit(_), _) => "admitted",
            (_, Some(t))
                if t.stops
                    .last()
                    .is_some_and(|s| s.outcome == StopDecision::TooLate) =>
            {
                "too late"
            }
            (_, Some(t)) if t.stops.len() > 1 => "already requested",
            _ => "requested",
        };
        let head = s.head + u64::from(changed);
        self.commit(s, &name, key, result, changed)?;
        if changed {
            if let Some(t) = &turn {
                match &op {
                    Operation::Submit(_) if t.target.is_some() => self.live = t.target.clone(),
                    Operation::Interrupt { target, .. } if t.has(Fact::StopRequested) => {
                        if self.live.as_ref() == Some(target) {
                            self.live = None
                        }
                        if t.stops.len() == 1
                            && t.has(Fact::Launched)
                            && !t.has(Fact::Lost)
                            && !t.has(Fact::Exited)
                            && !t.has(Fact::ContainmentRequested)
                            && self.owns(t, target)
                        {
                            self.sink.cancel(target)
                        }
                    }
                    _ => (),
                }
            }
        }
        self.last = Some((stamp.clone(), key.into()));
        Ok(Projection {
            stamp: stamp.clone(),
            head,
            turn,
        })
    }
    fn current(&self, v: &Projection, key: &str) -> bool {
        self.allowed()
            && self
                .last
                .as_ref()
                .is_some_and(|(stamp, intent)| stamp == &v.stamp && intent == key)
            && v.stamp.epoch == self.custody.epoch
            && self
                .state()
                .is_ok_and(|s| s.head == v.head && lookup(&s, key) == v.turn)
    }
}

/// Simulated custody transitions under the same exclusive writer as Stop.
#[derive(Clone, Copy, Debug)]
pub enum Step {
    Claim,
    Launch,
    Release,
    Lost,
    Exit,
    Reclaim {
        domain_closed: bool,
        storage_closed: bool,
        detached: bool,
    },
}

impl Disposable<'_> {
    fn owns(&self, t: &Turn, target: &Target) -> bool {
        let e = &self.evidence;
        e.host_owned
            && e.host_generation == target.host_generation
            && e.actual.generation == target.generation
            && e.actual.connection == t.message.route.connection
            && t.target.as_ref() == Some(target)
    }
    pub fn stage(&mut self, target: &Target, step: Step) -> Result<(), Hold> {
        self.stage_with(target, step, None)
    }

    fn stage_with(
        &mut self,
        target: &Target,
        step: Step,
        encoded: Option<(&str, &mut dyn FnMut() -> bool)>,
    ) -> Result<(), Hold> {
        use Fact::*;
        self.refresh_grant();
        let mut s = self.state()?;
        let record = s
            .records
            .iter_mut()
            .find(|r| r.turn.target.as_ref() == Some(target))
            .ok_or(Hold::Conflict)?;
        if matches!(step, Step::Release)
            && record.intake.as_ref().is_some_and(|i| i.encoded) != encoded.is_some()
        {
            return Err(Hold::Denied);
        }
        let t = &mut record.turn;
        if t.has(Reclaimed) || t.disputed {
            return Err(Hold::Conflict);
        }
        let m = t.message.clone();
        let fact = match step {
            Step::Lost if !t.has(Lost) => Lost,
            Step::Exit if t.has(Launched) && !t.has(Exited) && self.owns(t, target) => Exited,
            Step::Reclaim {
                domain_closed: true,
                storage_closed: true,
                detached: true,
            } if self.owns(t, target)
                && (t.has(Exited) || (!t.has(LaunchConsumed) && t.has(Blocked))) =>
            {
                Reclaimed
            }
            Step::Claim if !t.has(Claimed) => Claimed,
            Step::Launch if t.has(Claimed) && !t.has(LaunchConsumed) => LaunchConsumed,
            Step::Release if t.has(Launched) && !t.has(Exposed) => Exposed,
            _ => return Err(Hold::Conflict),
        };
        if matches!(fact, Claimed | LaunchConsumed | Exposed) {
            if self.live.as_ref() != Some(target)
                || t.resolved()
                || t.has(StopRequested)
                || t.has(Exited)
                || t.has(Lost)
            {
                return Err(Hold::Unknown);
            }
            if !self.authorized(&m, target) {
                self.live = None;
                t.facts.push(Blocked);
                self.commit(s, "gate", &m.intent, "blocked", true)?;
                return Err(Hold::Denied);
            }
        }
        if let Some((thread, _)) = &encoded {
            record.intake.as_mut().ok_or(Hold::Conflict)?.thread = Some((*thread).to_owned());
        }
        t.facts.push(fact);
        if self.live.as_ref() == Some(target) && !matches!(step, Step::Claim | Step::Launch) {
            self.live = None
        }
        self.commit(s, "host", &m.intent, &format!("{step:?}"), true)?;
        if matches!(step, Step::Launch | Step::Release) && !self.authorized(&m, target) {
            self.live = None;
            return Err(Hold::Unknown);
        }
        match step {
            Step::Launch => {
                if self.sink.launch(target).as_ref() != Some(target) {
                    self.live = None;
                    return Err(Hold::Unknown);
                }
                let mut s = self.state()?;
                let record = s
                    .records
                    .iter_mut()
                    .find(|r| r.turn.target.as_ref() == Some(target))
                    .ok_or(Hold::Integrity)?;
                record.turn.facts.push(Launched);
                self.commit(s, "launch", &m.intent, "observed", true)?;
            }
            Step::Release => {
                if self.cut == Cut::BeforeWrite {
                    return Err(Hold::Unknown);
                }
                if let Some((_, write)) = encoded {
                    if self.cut == Cut::PartialWrite || !write() {
                        return Err(Hold::Unknown);
                    }
                } else {
                    let observed = self
                        .sink
                        .write(target, &m.body, self.cut == Cut::PartialWrite);
                    if !matches!(observed,Some((ref actual,ref body)) if actual==target && body==&m.body)
                    {
                        return Err(Hold::Unknown);
                    }
                }
                if matches!(self.cut, Cut::PartialWrite | Cut::AfterWrite) {
                    return Err(Hold::Unknown);
                }
                let mut s = self.state()?;
                let record = s
                    .records
                    .iter_mut()
                    .find(|r| r.turn.target.as_ref() == Some(target))
                    .ok_or(Hold::Integrity)?;
                record.turn.facts.push(Sent);
                self.commit(s, "release", &m.intent, "sent", true)?;
            }
            _ => (),
        }
        Ok(())
    }

    /// Test input only. Correlation to the supplied assignment is assumed
    /// independently verified by the synthetic host. Never accepts client facts.
    pub fn ingest(&mut self, target: &Target, seq: usize, fact: Fact) -> Result<usize, Hold> {
        use Fact::*;
        let mut s = self.state()?;
        let r = s
            .records
            .iter_mut()
            .find(|r| r.turn.target.as_ref() == Some(target))
            .ok_or(Hold::Conflict)?;
        // A bound stream cannot also be completed by the legacy fixture path.
        if r.intake.is_some() {
            return Err(Hold::Conflict);
        }
        let t = &mut r.turn;
        if !self.owns(t, target) || !t.has(Exposed) || t.has(Reclaimed) || t.has(Lost) || t.disputed
        {
            return Err(Hold::Conflict);
        }
        let n = r.frames.len();
        if seq == 0 || seq > n + 1 {
            return Err(Hold::Unknown);
        }
        if seq <= n && r.frames[seq - 1] == fact {
            return Ok(n);
        }
        let intent = t.message.intent.clone();
        let answer = t.facts.iter().any(|f| matches!(f, Answer(_)));
        let ordered = t.message.route.final_only || t.has(Started);
        let text: String = r
            .frames
            .iter()
            .filter_map(|f| {
                if let Text(s) = f {
                    Some(s.as_str())
                } else {
                    None
                }
            })
            .collect();
        let valid = seq == n + 1
            && n < 64
            && !t.resolved()
            && match &fact {
                Acknowledged => !t.has(Acknowledged) && !answer,
                Started => t.has(Acknowledged) && !t.has(Started) && !answer,
                Text(chunk) => {
                    t.has(Started)
                        && !answer
                        && !chunk.is_empty()
                        && chunk.len() <= 65536 - text.len()
                }
                Answer(body) => {
                    ordered
                        && !answer
                        && !body.trim().is_empty()
                        && body.len() <= 65536
                        && (text.is_empty() || &text == body)
                }
                Completed => ordered && answer,
                Failed => true,
                Stopped => t.has(StopRequested),
                StopFailed => t.has(StopRequested) && !t.has(StopFailed),
                StopAcknowledged => {
                    t.has(StopRequested) && !t.has(StopAcknowledged) && !t.has(StopFailed)
                }
                Usage(_) => !r.frames.iter().any(|f| matches!(f, Usage(_))),
                _ => false,
            };
        if !valid {
            t.disputed = true;
            self.commit(s, "frame", &intent, "quarantine", true)?;
            return Err(Hold::Integrity);
        }
        r.frames.push(fact.clone());
        t.facts.push(fact);
        self.commit(s, "frame", &intent, &seq.to_string(), true)?;
        Ok(seq)
    }
}

// Private to the disposable writer until the protected host join is qualified.
// C supplies originals and independent closure. B attests decoding of those
// exact bytes. Neither an application operation nor a second codec.
#[allow(dead_code)]
mod sealed {
    use super::*;
    use Fact::*;

    #[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
    pub struct Source {
        pub origin: Origin,
        pub target: Target,
        pub message: Message,
        pub peer: String,
        pub incarnation: [u8; 16],
        pub principal: String,
    }
    #[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
    pub struct Correlation {
        pub session: String,
        pub thread: String,
        pub turn: String,
        pub input_item: String,
        pub answer_item: String,
        pub start_rpc: u64,
    }
    #[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
    pub struct Frame {
        pub position: usize,
        #[cfg_attr(all(s6_live, not(all(c2_fixture, d3_mounted))), serde(skip))]
        pub raw: Vec<u8>,
    }
    #[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
    pub struct Observation {
        pub position: usize,
        // One-based contributors, including a deferred start and its reply.
        pub contributors: Vec<usize>,
        pub fact: Fact,
    }
    #[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
    pub struct Prefix {
        pub ids: Correlation,
        pub frames: Vec<Frame>,
        pub observations: Vec<Observation>,
        pub stop_reply: Option<(String, u64)>,
        pub closed: bool,
    }
    #[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
    pub(super) struct Intake {
        pub source: Source,
        pub prefix: Option<Prefix>,
        #[serde(default)]
        pub encoded: bool,
        #[serde(default)]
        pub thread: Option<String>,
        // The original Stop receipt authorizes at most one physical attempt.
        #[serde(default)]
        pub interrupt_consumed: bool,
    }
    pub struct Channel<'a> {
        pub source: &'a Source,
        pub originals: &'a [Frame],
        pub last: usize,
        pub clean: bool,
        pub fault: bool,
    }
    pub enum Finish<'a> {
        Answer(&'a str),
        Interrupted,
        Failed,
    }
    pub struct Decoded<'a> {
        pub source: &'a Source,
        pub prefix: &'a Prefix,
        pub pending_rpc: bool,
        pub fault: bool,
        // Successful codec finish, with the independently verified final item.
        pub finished: Option<Finish<'a>>,
    }
    #[derive(Debug, PartialEq, Eq)]
    pub struct Credit {
        pub source: Source,
        pub physical: usize,
        pub observations: usize,
    }

    fn id(v: &str) -> bool {
        !v.trim().is_empty() && v.len() <= 128 && !v.chars().any(char::is_control)
    }
    impl Prefix {
        fn verify(
            &self,
            c: &Channel,
            d: &Decoded,
            stop: Option<&StopReceipt>,
            prior: Option<&Prefix>,
        ) -> Result<(), Hold> {
            let n = self.frames.len();
            let m = self.observations.len();
            if c.fault || d.fault {
                return Err(Hold::Integrity);
            }
            let limit = if cfg!(s6_live) { 1024 } else { 64 };
            if n > limit || m > limit || c.last > limit || c.originals.len() > limit {
                return Err(Hold::Integrity);
            }
            // A gap cannot erase contradictions at known positions. Compare
            // by ordinal before deciding whether this window is complete.
            if let Some(old) = prior {
                let contradicts = |f: &Frame| {
                    f.position
                        .checked_sub(1)
                        .and_then(|i| old.frames.get(i))
                        .is_some_and(|sealed| sealed != f)
                };
                // A delayed open prefix may be shorter. A clean end cannot
                // contradict any physical position already sealed.
                if old.ids != self.ids
                    || (c.clean && c.last < old.frames.len())
                    || (old.closed
                        && (c.last > old.frames.len()
                            || n > old.frames.len()
                            || c.originals.len() > old.frames.len()))
                    || self.frames.iter().chain(c.originals).any(contradicts)
                    || self.observations.iter().any(|o| {
                        o.position
                            .checked_sub(1)
                            .and_then(|i| old.observations.get(i))
                            .is_some_and(|sealed| sealed != o)
                    })
                    || (old.stop_reply.is_some()
                        && self.stop_reply.is_some()
                        && self.stop_reply != old.stop_reply)
                {
                    return Err(Hold::Integrity);
                }
            }
            if n == 0 || c.last != n || c.originals.len() != n {
                return Err(Hold::Unknown);
            }
            let mut left = if cfg!(s6_live) {
                1_048_576usize
            } else {
                65536usize
            };
            for (i, f) in self.frames.iter().enumerate() {
                if f.position != i + 1 || c.originals[i].position != i + 1 {
                    return Err(Hold::Unknown);
                }
                left = left.checked_sub(f.raw.len()).ok_or(Hold::Integrity)?;
                if f.raw.last() != Some(&b'\n')
                    || f.raw[..f.raw.len() - 1].contains(&b'\n')
                    || *f != c.originals[i]
                {
                    return Err(Hold::Integrity);
                }
            }
            let k = &self.ids;
            if ![
                &k.session,
                &k.thread,
                &k.turn,
                &k.input_item,
                &k.answer_item,
            ]
            .iter()
            .all(|s| id(s))
                || k.input_item == k.answer_item
                || k.start_rpc != 6
            {
                return Err(Hold::Integrity);
            }
            if self.closed && (!c.clean || d.pending_rpc || d.finished.is_none()) {
                return Err(Hold::Unknown);
            }
            let mut text = String::new();
            let mut answer = None;
            let mut last_text = 0;
            let mut started = 0;
            let mut ack = 0;
            let mut stop_ack = 0;
            for (i, o) in self.observations.iter().enumerate() {
                if o.position != i + 1 {
                    return Err(Hold::Unknown);
                }
                let at = *o.contributors.last().ok_or(Hold::Integrity)?;
                if o.contributors.len() > 2
                    || o.contributors[0] == 0
                    || at > n
                    || o.contributors.windows(2).any(|p| p[0] >= p[1])
                    || (!matches!(o.fact, Started) && o.contributors.len() != 1)
                {
                    return Err(Hold::Integrity);
                }
                match &o.fact {
                    Acknowledged if i == 0 => ack = at,
                    Started
                        if i == 1
                            && at >= ack
                            && (at != ack || o.contributors.len() == 2)
                            && (o.contributors.len() == 1 || o.contributors.contains(&ack)) =>
                    {
                        started = at
                    }
                    Text(part)
                        if started > 0
                            && at > started.max(last_text)
                            && at != stop_ack
                            && !part.is_empty()
                            && part.len() <= 65536 - text.len()
                            && answer.is_none() =>
                    {
                        text.push_str(part);
                        last_text = at;
                    }
                    StopAcknowledged
                        if stop.is_some_and(|r| {
                            self.stop_reply.as_ref().is_some_and(|(key, rpc)| {
                                key == &r.key && *rpc == 7 && r.outcome == StopDecision::Requested
                            })
                        }) && ack > 0
                            && at > ack.max(started).max(last_text)
                            && stop_ack == 0
                            && answer.is_none() =>
                    {
                        stop_ack = at
                    }
                    Answer(body)
                        if self.closed
                            && i + 2 == m
                            && started > 0
                            && at > started.max(last_text)
                            && at != stop_ack
                            && body.len() <= 65536
                            && !body.trim().is_empty()
                            && (text.is_empty() || text == *body)
                            && matches!(&d.finished,Some(Finish::Answer(final_body)) if *final_body==body.as_str()) =>
                    {
                        answer = Some(at)
                    }
                    Completed
                        if self.closed
                            && i + 1 == m
                            && answer.is_some_and(|p| p < at)
                            && at != stop_ack =>
                    {
                        ()
                    }
                    Stopped
                        if self.closed
                            && i + 1 == m
                            && stop_ack > 0
                            && at > stop_ack.max(last_text)
                            && matches!(d.finished, Some(Finish::Interrupted)) =>
                    {
                        ()
                    }
                    Failed
                        if self.closed
                            && i + 1 == m
                            && ack > 0
                            && at > ack.max(started).max(last_text).max(stop_ack)
                            && matches!(d.finished, Some(Finish::Failed)) =>
                    {
                        ()
                    }
                    _ => return Err(Hold::Integrity),
                }
            }
            if self.stop_reply.is_some() != (stop_ack > 0) {
                return Err(Hold::Integrity);
            }
            if self.closed {
                if !matches!(
                    self.observations.last().map(|o| &o.fact),
                    Some(Completed | Stopped | Failed)
                ) {
                    return Err(Hold::Integrity);
                }
            } else if d.finished.is_some() {
                return Err(Hold::Integrity);
            }
            Ok(())
        }
    }
    impl Disposable<'_> {
        #[cfg(test)]
        fn bind_stream(&mut self, source: &Source) -> Result<(), Hold> {
            self.bind_checked(source, false)
        }
        pub(super) fn bind_checked(&mut self, source: &Source, encoded: bool) -> Result<(), Hold> {
            self.refresh_grant();
            let mut s = self.state()?;
            let t = &source.target;
            let r = s
                .records
                .iter_mut()
                .find(|r| r.turn.target.as_ref() == Some(t))
                .ok_or(Hold::Conflict)?;
            if source.origin != self.origin
                || source.message != r.turn.message
                || source.message.route.final_only
                || !id(&source.peer)
                || !id(&source.principal)
                || source.incarnation == [0; 16]
                || !self.authorized(&r.turn.message, t)
                || !self.owns(&r.turn, t)
            {
                return Err(Hold::Denied);
            }
            if r.intake.is_some()
                || self.live.as_ref() != Some(t)
                || !r.turn.has(Launched)
                || r.turn.has(Exposed)
                || r.turn.has(Exited)
                || r.turn.has(StopRequested)
                || r.turn.has(Lost)
            {
                return Err(Hold::Conflict);
            }
            r.intake = Some(Intake {
                source: source.clone(),
                prefix: None,
                encoded,
                thread: None,
                interrupt_consumed: false,
            });
            self.commit(s, "stream", &source.message.intent, "bound", true)
        }

        // C retains the bounded original window. Each call proves a cumulative
        // prefix from position one. No credit for unsealed or missing bytes.
        pub(super) fn receive(&mut self, c: Channel, d: Decoded) -> Result<Credit, Hold> {
            self.refresh_grant();
            let mut s = self.state()?;
            let src = c.source;
            let key = &src.message.intent;
            let t = &src.target;
            let r = s
                .records
                .iter_mut()
                .find(|r| r.turn.target.as_ref() == Some(t))
                .ok_or(Hold::Conflict)?;
            let intake = r.intake.as_mut().ok_or(Hold::Conflict)?;
            if src != &intake.source || d.source != src {
                let intent = r.turn.message.intent.clone();
                self.commit(s, "receive", &intent, "source mismatch", false)?;
                return Err(Hold::Conflict);
            }
            if !self.owns(&r.turn, t)
                || !self.authorized(&r.turn.message, t)
                || r.turn.has(ContainmentRequested)
            {
                self.commit(s, "receive", key, "denied", false)?;
                return Err(Hold::Denied);
            }
            if r.turn.disputed
                || r.turn.has(Lost)
                || r.turn.has(Reclaimed)
                || !r.turn.has(Launched)
                || !r.turn.has(Exposed)
                || !r.turn.has(Sent)
            {
                return Err(Hold::Conflict);
            }
            let p = d.prefix;
            let old = intake.prefix.as_ref();
            let result = if intake.encoded
                && (intake.thread.as_deref() != Some(p.ids.thread.as_str())
                    || (p.stop_reply.is_some() && !intake.interrupt_consumed))
            {
                Err(Hold::Integrity)
            } else {
                p.verify(&c, &d, r.turn.stops.first(), old)
            }
            .and_then(|()| {
                if let Some(prior) = old {
                    if prior == p {
                        return Ok(false);
                    }
                    if p.frames.len() < prior.frames.len()
                        || p.observations.len() < prior.observations.len()
                    {
                        return Err(Hold::Unknown);
                    }
                    if prior.closed || (!p.closed && p.frames.len() == prior.frames.len()) {
                        return Err(Hold::Integrity);
                    }
                }
                Ok(true)
            });
            let changed = match result {
                Err(Hold::Unknown) => {
                    self.commit(s, "receive", key, "incomplete", false)?;
                    return Err(Hold::Unknown);
                }
                Err(_) => {
                    r.turn.disputed = true;
                    self.commit(s, "receive", key, "quarantine", true)?;
                    return Err(Hold::Integrity);
                }
                Ok(changed) => changed,
            };
            if changed {
                let from = old.map_or(0, |o| o.observations.len());
                // Provisional text stays in protected provenance. Only release
                // the checked final item and completion in the same successor.
                for o in &p.observations[from..] {
                    if !matches!(o.fact, Text(_)) {
                        r.turn.facts.push(o.fact.clone())
                    }
                }
                intake.prefix = Some(p.clone());
                #[cfg(s6_live)]
                {
                    self.custody.originals = Some((t.clone(), p.frames.clone()));
                }
            }
            let credit = Credit {
                source: src.clone(),
                physical: p.frames.len(),
                observations: p.observations.len(),
            };
            self.commit(
                s,
                "receive",
                key,
                &format!(
                    "{} {}/{}",
                    if changed { "sealed" } else { "duplicate" },
                    credit.physical,
                    credit.observations
                ),
                changed,
            )?;
            Ok(credit)
        }
    }
    #[cfg(test)]
    mod tests {
        use super::*;
        use crate::ManualClock;
        use serde_json::{json, Value};
        use time::OffsetDateTime;

        // Fixed test data from B3 sealed_answer_and_native_usage, not a decoder.
        const Q: &str = "How can I tell two pages with the same title apart?";
        fn line(v: Value) -> Vec<u8> {
            let mut b = serde_json::to_vec(&v).unwrap();
            b.push(b'\n');
            b
        }
        fn event(name: &str, p: Value) -> Value {
            json!({"method":name,"params":p})
        }
        fn thread() -> Value {
            json!({"id":"T","sessionId":"S","forkedFromId":null,"parentThreadId":null,"preview":"","ephemeral":true,
            "section":null,"sectionEnteredAt":null,"projectId":null,"historyMode":"full","modelProvider":"openai",
            "model":"fictional","reasoningEffort":"medium","createdAt":1,"updatedAt":1,"recencyAt":null,
            "status":{"type":"idle"},"path":null,"cwd":"/empty","cliVersion":"0.177.4","originator":"marlotte",
            "source":"appServer","threadSource":null,"agentNickname":null,"agentRole":null,"gitInfo":null,"name":null,"turns":[]})
        }
        fn turn() -> Value {
            json!({"id":"U","clientTurnId":null,"rootTurnId":"U","items":[],"itemsView":"full","status":"inProgress",
            "error":null,"startedAt":2,"completedAt":null,"durationMs":null})
        }
        fn error() -> Value {
            json!({"message":"offline","codexErrorInfo":null,"additionalDetails":null,"misalignment":null})
        }
        fn terminal(status: &str) -> Value {
            let mut t = turn();
            t["status"] = json!(status);
            t["itemsView"] = json!("notLoaded");
            t["completedAt"] = json!(3);
            t["durationMs"] = json!(1000);
            if status == "failed" {
                t["error"] = error();
            }
            event("turn/completed", json!({"threadId":"T","turn":t}))
        }
        fn response(id: u64) -> Value {
            let r = match id {
                1 => {
                    json!({"userAgent":"fiction","codexHome":"/private-fixture","platformFamily":"unix","platformOs":"macos"})
                }
                2 => {
                    json!({"account":{"type":"chatgpt","email":null,"planType":"plus","workspaceName":null},"userId":"person","requiresOpenaiAuth":true})
                }
                3 => {
                    json!({"data":[{"id":"fictional","model":"fictional","upgrade":null,"upgradeInfo":null,"availabilityNux":null,
                    "displayName":"M","description":"","modelSpecialty":null,"hidden":false,"supportedReasoningEfforts":[],
                    "defaultReasoningEffort":"medium","inputModalities":["text"],"supportsPersonality":false,"multiAgentVersion":null,
                    "additionalSpeedTiers":[],"serviceTiers":[],"defaultServiceTier":null,"availableAccessPrograms":null,"isDefault":true}],"nextCursor":null})
                }
                4 => {
                    json!({"thread":thread(),"model":"fictional","modelProvider":"openai","serviceTier":null,
                    "disabledPluginIds":[],"cwd":"/empty","instructionSources":[],"approvalPolicy":"never","approvalsReviewer":"user",
                    "sandbox":{"type":"readOnly","networkAccess":false},"reasoningEffort":"medium"})
                }
                5 => {
                    json!({"ordinaryUsageAllowed":true,"rateLimits":{"limitId":"codex","limitName":null,"normalModelSlug":null,
                    "primary":{"usedPercent":10,"windowDurationMins":300,"resetsAt":999},"secondary":null,"credits":null,
                    "individualLimit":null,"spendControlReached":false,"planType":"plus","rateLimitReachedType":null},
                    "rateLimitsByLimitId":null,"rateLimitResetCredits":null,"accountId":"workspace","rateLimitUpsell":null})
                }
                6 => json!({"turn":turn()}),
                7 => json!({}),
                _ => unreachable!(),
            };
            json!({"id":id,"result":r})
        }
        fn started() -> Value {
            event("turn/started", json!({"threadId":"T","turn":turn()}))
        }
        fn user() -> Value {
            json!({"type":"userMessage","id":"x","clientId":null,"content":[{"type":"text","text":Q,"text_elements":[]}]})
        }
        fn answer(text: &str) -> Value {
            json!({"type":"agentMessage","id":"y","text":text,"moderation":null,"phase":"final_answer","memoryCitation":null,"delivery":null,"questions":null})
        }
        fn open(i: Value) -> Value {
            let ms = if i["type"] == "agentMessage" {
                2500
            } else {
                2000
            };
            event(
                "item/started",
                json!({"threadId":"T","turnId":"U","item":i,"startedAtMs":ms}),
            )
        }
        fn close(i: Value) -> Value {
            event(
                "item/completed",
                json!({"threadId":"T","turnId":"U","item":i,"completedAtMs":2500}),
            )
        }
        fn delta(text: &str) -> Value {
            event(
                "item/agentMessage/delta",
                json!({"threadId":"T","turnId":"U","itemId":"y","delta":text}),
            )
        }
        fn idle() -> Value {
            event(
                "thread/status/changed",
                json!({"threadId":"T","status":{"type":"idle"}}),
            )
        }
        fn golden() -> Prefix {
            let total = json!({"totalTokens":18,"inputTokens":12,"cachedInputTokens":4,"cacheWriteInputTokens":1,"outputTokens":6,"reasoningOutputTokens":2});
            let last = json!({"totalTokens":9,"inputTokens":6,"cachedInputTokens":2,"cacheWriteInputTokens":0,"outputTokens":3,"reasoningOutputTokens":1});
            let usage = event(
                "thread/tokenUsage/updated",
                json!({"threadId":"T","turnId":"U",
            "tokenUsage":{"total":total,"last":last,"modelContextWindow":8000}}),
            );
            let wire = [
                response(1),
                response(2),
                response(3),
                response(4),
                event("thread/started", json!({"thread":thread()})),
                response(5),
                started(),
                response(6),
                idle(),
                open(user()),
                close(user()),
                open(answer("")),
                delta("Path "),
                delta("Path "),
                close(answer("Path Path ")),
                terminal("completed"),
                usage,
            ];
            let facts = [
                (vec![8], Acknowledged),
                (vec![7, 8], Started),
                (vec![13], Text("Path ".into())),
                (vec![14], Text("Path ".into())),
                (vec![15], Answer("Path Path ".into())),
                (vec![16], Completed),
            ];
            Prefix {
                ids: Correlation {
                    session: "S".into(),
                    thread: "T".into(),
                    turn: "U".into(),
                    input_item: "x".into(),
                    answer_item: "y".into(),
                    start_rpc: 6,
                },
                frames: wire
                    .into_iter()
                    .enumerate()
                    .map(|(i, v)| Frame {
                        position: i + 1,
                        raw: line(v),
                    })
                    .collect(),
                observations: facts
                    .into_iter()
                    .enumerate()
                    .map(|(i, (contributors, fact))| Observation {
                        position: i + 1,
                        contributors,
                        fact,
                    })
                    .collect(),
                stop_reply: None,
                closed: true,
            }
        }
        fn partial() -> Prefix {
            let mut p = golden();
            p.frames.truncate(14);
            p.observations.truncate(4);
            p.closed = false;
            p
        }
        fn host<'a>(src: &'a Source, p: &'a Prefix) -> Channel<'a> {
            Channel {
                source: src,
                originals: &p.frames,
                last: p.frames.len(),
                clean: p.closed,
                fault: false,
            }
        }
        fn decoded<'a>(src: &'a Source, p: &'a Prefix) -> Decoded<'a> {
            Decoded {
                source: src,
                prefix: p,
                pending_rpc: false,
                fault: false,
                finished: p.closed.then_some(Finish::Answer("Path Path ")),
            }
        }
        fn deliver(e: &mut Disposable, src: &Source, p: &Prefix) -> Result<Credit, Hold> {
            e.receive(host(src, p), decoded(src, p))
        }
        #[derive(Default)]
        struct Sink {
            launch: Option<Target>,
            writes: usize,
            cancels: usize,
        }
        impl Effects for Sink {
            fn launch(&mut self, t: &Target) -> Option<Target> {
                assert!(self.launch.replace(t.clone()).is_none());
                Some(t.clone())
            }
            fn write(&mut self, t: &Target, s: &str, partial: bool) -> Option<(Target, String)> {
                assert_eq!(self.launch.as_ref(), Some(t));
                assert_eq!(s, Q);
                assert!(!partial);
                self.writes += 1;
                Some((t.clone(), s.into()))
            }
            fn cancel(&mut self, t: &Target) {
                assert_eq!(self.launch.as_ref(), Some(t));
                self.cancels += 1
            }
        }
        fn view(e: &mut Disposable) -> Result<Turn, Hold> {
            let stamp = e.issue();
            let v = e.exchange(
                &stamp,
                Operation::Observe {
                    intent: "I".into(),
                    stop: None,
                },
            )?;
            assert!(e.current(&v, "I"));
            Ok(v.turn.unwrap())
        }
        fn scenario(test: impl FnOnce(&mut Disposable, &Source), reopen: Option<Cut>) {
            let dir = tempfile::tempdir().unwrap();
            let path = dir.path().join("db");
            let mut custody = SyntheticCustody::default();
            let mut sink = Sink::default();
            let clock = ManualClock::new(OffsetDateTime::UNIX_EPOCH);
            let origin = Origin {
                engine: "engine".into(),
                history: "history".into(),
                scope: "private".into(),
                actor: "owner".into(),
            };
            let approved = Message {
                intent: "I".into(),
                approval: "P".into(),
                source: "draft".into(),
                revision: "1".into(),
                body: Q.into(),
                route: Route {
                    recipient: "Codex".into(),
                    account: "workspace".into(),
                    payer: "included".into(),
                    destination: "direct".into(),
                    connection: "local".into(),
                    generation: 8,
                    model: "fictional".into(),
                    context: "body".into(),
                    epoch: 1,
                    expires: 100,
                    input_limit: 4096,
                    final_only: false,
                },
            };
            let evidence = || Evidence {
                actual: approved.route.clone(),
                approved: approved.clone(),
                read: true,
                submit: true,
                interrupt: true,
                bootstrap: true,
                eligible: true,
                cost_enforced: true,
                host_owned: true,
                host_generation: 3,
                reservation_intact: true,
                capacity_including_own: 2,
                valid_until: 200,
                reported_tokens: None,
            };
            let mut e = Disposable::open(
                &path,
                origin.clone(),
                &mut custody,
                evidence(),
                &clock,
                &mut sink,
            )
            .unwrap();
            let stamp = e.issue();
            let target = e
                .exchange(&stamp, Operation::Submit(approved.clone()))
                .unwrap()
                .turn
                .unwrap()
                .target
                .unwrap();
            let src = Source {
                origin: origin.clone(),
                message: approved.clone(),
                target,
                peer: "host".into(),
                principal: "person".into(),
                incarnation: [1; 16],
            };
            let t = &src.target;
            assert_eq!(e.bind_stream(&src), Err(Hold::Conflict));
            e.stage(t, Step::Claim).unwrap();
            e.stage(t, Step::Launch).unwrap();
            e.bind_stream(&src).unwrap();
            assert_eq!(e.bind_stream(&src), Err(Hold::Conflict));
            assert_eq!(deliver(&mut e, &src, &golden()), Err(Hold::Conflict));
            e.stage(t, Step::Release).unwrap();
            assert_eq!(e.ingest(t, 1, Acknowledged), Err(Hold::Conflict));
            test(&mut e, &src);
            drop(e);
            if let Some(cut) = reopen {
                let result =
                    Disposable::open(&path, origin, &mut custody, evidence(), &clock, &mut sink);
                if cut == Cut::Prepared {
                    assert!(matches!(result, Err(Hold::Integrity)));
                } else {
                    let mut e = result.unwrap();
                    let before = view(&mut e).unwrap();
                    assert_eq!(before.answer(), Some("Path Path "));
                    assert_eq!(deliver(&mut e, &src, &golden()).unwrap().observations, 6);
                    assert_eq!(before, view(&mut e).unwrap());
                    assert_eq!(e.stage(t, Step::Release), Err(Hold::Conflict));
                }
            }
            assert_eq!(sink.writes, 1);
            assert!(sink.cancels <= 1);
            dir.close().unwrap();
        }
        #[cfg(s6_live)]
        #[test]
        fn managed_trial_requires_exact_grant_and_route() {
            scenario(
                |e, src| {
                    let mut m = src.message.clone();
                    m.body = ATTENDED_MESSAGE.into();
                    m.intent = "send-1".into();
                    m.approval = format!("owner-{}", src.origin.history);
                    m.route.input_limit = if cfg!(d22_attended) {
                        4096
                    } else {
                        m.body.len()
                    };
                    m.route.payer = "managed-chatgpt".into();
                    m.route.generation = 1;
                    let mut target = src.target.clone();
                    target.generation = 1;
                    e.evidence.approved = m.clone();
                    e.evidence.actual = m.route.clone();
                    assert!(e.authorized(&m, &target));
                    #[cfg(d22_attended)]
                    {
                        let mut replaced = m.clone();
                        replaced.body.push('!');
                        assert!(!e.authorized(&replaced, &target));
                        replaced = m.clone();
                        replaced.revision = "2".into();
                        assert!(!e.authorized(&replaced, &target));
                    }
                    let previous = "What are three practical ways to make a collaborative software workspace easier to use?";
                    for (text, limit) in [
                        (previous, previous.len()),
                        (Q, Q.len()),
                        (ATTENDED_MESSAGE, m.body.len() + 1),
                        (ATTENDED_MESSAGE, m.body.len() - 1),
                    ] {
                        let mut wrong = m.clone();
                        wrong.body = text.into();
                        wrong.route.input_limit = limit;
                        e.evidence.approved = wrong.clone();
                        e.evidence.actual = wrong.route.clone();
                        assert!(!e.authorized(&wrong, &target));
                    }
                    e.evidence.approved = m.clone();
                    e.evidence.actual = m.route.clone();
                    for payer in ["included", "metered", "apiKey", ""] {
                        e.evidence.actual.payer = payer.into();
                        assert!(!e.authorized(&m, &target));
                    }
                    e.evidence.actual = m.route.clone();
                    e.evidence.cost_enforced = false;
                    assert!(!e.authorized(&m, &target));
                    e.evidence.cost_enforced = true;
                    m.body.push('!');
                    m.route.input_limit = m.body.len();
                    e.evidence.approved = m.clone();
                    e.evidence.actual = m.route.clone();
                    assert!(!e.authorized(&m, &target));
                },
                None,
            )
        }
        fn withheld(t: &Turn) {
            assert!(t.answer().is_none());
            assert!(!t
                .facts
                .iter()
                .any(|f| matches!(f, Text(_) | Answer(_) | Completed)))
        }
        #[cfg(s6_live)]
        #[test]
        fn private_frames_require_continuous_custody() {
            scenario(
                |e, src| {
                    let p = partial();
                    deliver(e, src, &p).unwrap();
                    let stored: Value = serde_json::from_slice(&read(&e.db).unwrap()).unwrap();
                    let frames = stored["records"][0]["intake"]["prefix"]["frames"]
                        .as_array()
                        .unwrap();
                    assert_eq!(frames.len(), p.frames.len());
                    assert!(frames.iter().all(|f| f.get("raw").is_none()));
                    assert_eq!(
                        e.state().unwrap().records[0]
                            .intake
                            .as_ref()
                            .unwrap()
                            .prefix
                            .as_ref(),
                        Some(&p)
                    );
                    e.custody.originals = None;
                    assert_eq!(deliver(e, src, &golden()), Err(Hold::Unknown));
                },
                None,
            )
        }
        #[test]
        fn golden_coverage_and_idempotent_credit() {
            scenario(
                |e, src| {
                    let p = partial();
                    let before = deliver(e, src, &p).unwrap();
                    assert_eq!((before.physical, before.observations), (14, 4));
                    assert_eq!(before.source, *src);
                    assert_eq!(deliver(e, src, &p), Ok(before));
                    let mut short = p.clone();
                    short.observations.truncate(2);
                    assert_eq!(deliver(e, src, &short), Err(Hold::Unknown));
                    let prior = view(e).unwrap();
                    withheld(&prior);
                    assert!(prior.has(Started));
                    let mut open = golden();
                    open.closed = false;
                    open.observations.truncate(4);
                    let pending = deliver(e, src, &open).unwrap();
                    assert_eq!((pending.physical, pending.observations), (17, 4));
                    withheld(&view(e).unwrap());
                    let g = golden();
                    assert_eq!(g.frames[12].raw, g.frames[13].raw);
                    let mark = e.state().unwrap().head;
                    let credit = deliver(e, src, &g).unwrap();
                    assert_eq!((credit.physical, credit.observations), (17, 6));
                    assert_eq!(deliver(e, src, &g), Ok(credit));
                    assert_eq!(e.state().unwrap().head, mark + 1);
                    let final_view = view(e).unwrap();
                    assert_eq!(final_view.answer(), Some("Path Path "));
                    assert_eq!(
                        &final_view.facts[prior.facts.len()..],
                        &[Answer("Path Path ".into()), Completed]
                    );
                    let sealed = e.state().unwrap();
                    assert_eq!(
                        sealed.records[0].intake.as_ref().unwrap().prefix.as_ref(),
                        Some(&g)
                    );
                    assert!(sealed
                        .audit
                        .iter()
                        .any(|a| a.3 == "receive" && a.4 == "I" && a.5 == "sealed 17/6"));
                    println!("B3 receiver 17/6, private text, one terminal transaction");
                },
                None,
            )
        }
        #[test]
        fn pending_gap_and_wrong_stream_never_credit() {
            scenario(
                |e, src| {
                    let p = golden();
                    for i in 0..12 {
                        let mut bad = src.clone();
                        match i {
                            0 => bad.target.assignment.push('x'),
                            1 => bad.target.attempt.push('x'),
                            2 => bad.target.dispatch.push('x'),
                            3 => bad.target.host_generation += 1,
                            4 => bad.target.generation += 1,
                            5 => bad.incarnation[0] += 1,
                            6 => bad.principal.push('x'),
                            7 => bad.peer.push('x'),
                            8 => bad.message.body.push(' '),
                            9 => bad.message.approval.push('x'),
                            10 => bad.origin.history.push('x'),
                            _ => bad.message.route.account.push('x'),
                        }
                        assert_eq!(deliver(e, &bad, &p), Err(Hold::Conflict));
                        assert_eq!(
                            e.receive(host(src, &p), decoded(&bad, &p)),
                            Err(Hold::Conflict)
                        );
                    }
                    for i in 0..6 {
                        let mut q = p.clone();
                        if i == 0 {
                            q.frames.remove(8);
                        }
                        if i == 1 {
                            q.observations[1].position += 1;
                        }
                        let mut c = host(src, &q);
                        let mut d = decoded(src, &q);
                        match i {
                            2 => c.last += 1,
                            3 => c.clean = false,
                            4 => d.pending_rpc = true,
                            5 => d.finished = None,
                            _ => (),
                        }
                        assert_eq!(e.receive(c, d), Err(Hold::Unknown));
                        withheld(&view(e).unwrap());
                    }
                    assert_eq!(deliver(e, src, &p).unwrap().observations, 6)
                },
                None,
            )
        }
        #[test]
        fn conflicting_provenance_and_trailing_faults_are_sticky() {
            for i in 0..14 {
                scenario(
                    |e, src| {
                        deliver(e, src, &partial()).unwrap();
                        let mut p = golden();
                        match i {
                            0 | 13 => p.frames[12].raw[0] = 0,
                            1 => p.ids.turn.push('x'),
                            2 => p.observations[3].fact = Text("wrong".into()),
                            3 => p.observations[5].fact = Started,
                            4 => p.observations[4].contributors = vec![18],
                            5 => p.frames[16].raw.push(b'\n'),
                            6 => p.frames[16].raw = vec![0; 65537],
                            7 => p.observations[4].fact = Answer("wrong".into()),
                            8 => p.observations[1].contributors = vec![8],
                            9 => p.ids.start_rpc += 1,
                            _ => (),
                        }
                        let mut c = host(src, &p);
                        let mut d = decoded(src, &p);
                        let other = golden();
                        if i == 13 {
                            d.pending_rpc = true;
                        }
                        if i == 10 {
                            c.fault = true
                        }
                        if i == 11 {
                            d.fault = true
                        }
                        let mut bytes = other.frames.clone();
                        if i == 12 {
                            bytes[16].raw[0] = 0;
                            c.originals = &bytes
                        }
                        assert_eq!(e.receive(c, d), Err(Hold::Integrity), "case {i}");
                        assert_eq!(deliver(e, src, &golden()), Err(Hold::Conflict));
                        let t = view(e).unwrap();
                        assert!(t.has(Started) && t.disputed);
                        withheld(&t);
                    },
                    None,
                )
            }
        }
        #[test]
        fn lost_ack_and_crash_boundaries() {
            for cut in [Cut::Prepared, Cut::Committed, Cut::Sealed] {
                scenario(
                    |e, src| {
                        deliver(e, src, &partial()).unwrap();
                        e.cut = cut;
                        assert_eq!(deliver(e, src, &golden()), Err(Hold::Unknown));
                        let data = read(&e.db).unwrap();
                        let state: State = serde_json::from_slice(&data).unwrap();
                        let t = &state.records[0].turn;
                        assert_eq!(t.has(Completed), cut != Cut::Prepared);
                        assert_eq!(t.has(Answer("Path Path ".into())), t.has(Completed));
                        assert_eq!(
                            state.records[0]
                                .intake
                                .as_ref()
                                .unwrap()
                                .prefix
                                .as_ref()
                                .unwrap()
                                .closed,
                            t.has(Completed)
                        );
                    },
                    Some(cut),
                )
            }
        }
        #[test]
        fn withdrawal_and_current_authority() {
            scenario(
                |e, src| {
                    deliver(e, src, &partial()).unwrap();
                    let stamp = e.issue();
                    let v = e
                        .exchange(
                            &stamp,
                            Operation::Observe {
                                intent: "I".into(),
                                stop: None,
                            },
                        )
                        .unwrap();
                    e.revoke().unwrap();
                    assert!(!e.current(&v, "I"));
                    assert_eq!(view(e), Err(Hold::Denied));
                    assert_eq!(deliver(e, src, &golden()), Err(Hold::Denied));
                    e.evidence.read = true;
                    assert_eq!(view(e), Err(Hold::Denied));
                    e.evidence.actual.epoch += 1;
                    withheld(&view(e).unwrap());
                    assert_eq!(deliver(e, src, &golden()), Err(Hold::Denied))
                },
                None,
            );
            scenario(
                |e, src| {
                    e.evidence.reservation_intact = false;
                    assert_eq!(deliver(e, src, &golden()), Err(Hold::Denied));
                    e.evidence.reservation_intact = true;
                    e.evidence.host_owned = false;
                    assert_eq!(deliver(e, src, &golden()), Err(Hold::Denied));
                    withheld(&view(e).unwrap())
                },
                None,
            )
        }
        #[test]
        fn shorter_open_replay_waits_but_shorter_clean_end_disputes() {
            scenario(
                |e, src| {
                    let mut p = golden();
                    deliver(e, src, &p).unwrap();
                    assert_eq!(deliver(e, src, &partial()), Err(Hold::Unknown));
                    assert_eq!(view(e).unwrap().answer(), Some("Path Path "));

                    // Removing only the trailing usage frame leaves all six
                    // facts unchanged but contradicts the original clean EOF.
                    p.frames.truncate(16);
                    assert_eq!(deliver(e, src, &p), Err(Hold::Integrity));
                    let disputed = view(e).unwrap();
                    assert!(disputed.disputed && disputed.has(Started));
                    withheld(&disputed);
                    assert_eq!(deliver(e, src, &golden()), Err(Hold::Conflict));
                },
                None,
            )
        }
        #[test]
        fn sealed_closure_cannot_grow() {
            scenario(
                |e, src| {
                    let p = golden();
                    deliver(e, src, &p).unwrap();
                    let mut c = host(src, &p);
                    c.last += 1;
                    assert_eq!(e.receive(c, decoded(src, &p)), Err(Hold::Integrity));
                    withheld(&view(e).unwrap());
                },
                None,
            )
        }
        #[test]
        fn stop_reply_and_native_terminal_are_distinct() {
            // B3 stop_ack_exit_and_turn_outcome_are_distinct. A raced
            // completion precedes RPC 7 on the pipe but follows it in facts.
            for case in ["race", "failed", "interrupted", "wrong key", "reuse"] {
                scenario(
                    |e, src| {
                        let mut p = golden();
                        let mut wire = vec![
                            response(6),
                            started(),
                            open(user()),
                            close(user()),
                            open(answer("")),
                            delta("Path"),
                        ];
                        let mut facts =
                            vec![(7, Acknowledged), (8, Started), (12, Text("Path".into()))];
                        let finish = if case == "failed" {
                            wire.push(terminal("failed"));
                            facts.push((13, Failed));
                            Finish::Failed
                        } else {
                            let stamp = e.issue();
                            e.exchange(
                                &stamp,
                                Operation::Interrupt {
                                    intent: "I".into(),
                                    target: src.target.clone(),
                                    key: "K".into(),
                                },
                            )
                            .unwrap();
                            p.stop_reply =
                                Some((if case == "wrong key" { "other" } else { "K" }.into(), 7));
                            if case == "interrupted" {
                                wire.extend([response(7), terminal("interrupted")]);
                                facts.extend([(13, StopAcknowledged), (14, Stopped)]);
                                Finish::Interrupted
                            } else {
                                wire.extend([
                                    close(answer("Path")),
                                    terminal("completed"),
                                    response(7),
                                ]);
                                facts.extend([
                                    (if case == "reuse" { 12 } else { 15 }, StopAcknowledged),
                                    (13, Answer("Path".into())),
                                    (14, Completed),
                                ]);
                                Finish::Answer("Path")
                            }
                        };
                        p.frames.truncate(6);
                        for v in wire {
                            p.frames.push(Frame {
                                position: p.frames.len() + 1,
                                raw: line(v),
                            })
                        }
                        p.observations = facts
                            .into_iter()
                            .enumerate()
                            .map(|(i, (at, fact))| Observation {
                                position: i + 1,
                                contributors: vec![at],
                                fact,
                            })
                            .collect();
                        let mut d = decoded(src, &p);
                        d.finished = Some(finish);
                        let result = e.receive(host(src, &p), d);
                        let t = view(e).unwrap();
                        match case {
                            "wrong key" | "reuse" => {
                                assert_eq!(result, Err(Hold::Integrity));
                                withheld(&t)
                            }
                            "race" => {
                                let credit = result.unwrap();
                                assert_eq!((credit.physical, credit.observations), (15, 6));
                                assert_eq!(t.answer(), Some("Path"));
                                assert!(t.has(StopAcknowledged) && !t.has(Stopped))
                            }
                            "failed" => {
                                result.unwrap();
                                assert!(t.has(Failed));
                                withheld(&t)
                            }
                            _ => {
                                result.unwrap();
                                assert!(t.has(Stopped) && !t.has(Exited));
                                withheld(&t)
                            }
                        }
                    },
                    None,
                )
            }
        }
        #[test]
        fn original_stop_can_coexist_with_late_answer() {
            scenario(
                |e, src| {
                    deliver(e, src, &partial()).unwrap();
                    let op = Operation::Interrupt {
                        intent: "I".into(),
                        target: src.target.clone(),
                        key: "K".into(),
                    };
                    for _ in 0..2 {
                        let stamp = e.issue();
                        e.exchange(&stamp, op.clone()).unwrap();
                    }
                    e.stage(&src.target, Step::Exit).unwrap();
                    deliver(e, src, &golden()).unwrap();
                    let t = view(e).unwrap();
                    assert!(t.has(Exited) && t.has(StopRequested) && !t.has(Stopped));
                    assert_eq!(t.stops.len(), 1);
                    assert_eq!(t.answer(), Some("Path Path "));
                    let mut bad = golden();
                    bad.frames[16].raw[0] = 0;
                    assert_eq!(deliver(e, src, &bad), Err(Hold::Integrity));
                    withheld(&view(e).unwrap())
                },
                None,
            )
        }
    }
}

// Linked only in the disposable example build. No dispatcher or serialization
// entry. One synchronous borrow covers validation through the actual effect.
#[allow(unexpected_cfgs)]
mod example {
    #[cfg(s5_offline)]
    pub mod receiver {
        pub use super::super::sealed::{
            Channel, Correlation, Credit, Decoded, Finish, Frame, Observation, Prefix, Source,
        };
        use super::super::*;

        pub fn bind(e: &mut Disposable, src: &Source) -> Result<(), Hold> {
            e.bind_checked(src, true)
        }
        fn current(e: &mut Disposable, src: &Source, stop: Option<&str>) -> Result<(), Hold> {
            e.refresh_grant();
            let state = e.state()?;
            let record = state
                .records
                .iter()
                .find(|r| {
                    r.intake
                        .as_ref()
                        .is_some_and(|i| i.encoded && &i.source == src)
                })
                .ok_or(Hold::Conflict)?;
            let t = &record.turn;
            if !e.authorized(&t.message, &src.target)
                || !e.owns(t, &src.target)
                || t.disputed
                || t.resolved()
                || t.has(Fact::Exited)
                || t.has(Fact::Lost)
                || t.has(Fact::ContainmentRequested)
            {
                return Err(Hold::Denied);
            }
            let allowed = match stop {
                None => {
                    e.live.as_ref() == Some(&src.target)
                        && !t.has(Fact::Exposed)
                        && !t.has(Fact::StopRequested)
                }
                Some(key) => {
                    e.evidence.interrupt
                        && t.has(Fact::Sent)
                        && t.has(Fact::StopRequested)
                        && t.stops
                            .first()
                            .is_some_and(|s| s.key == key && s.outcome == StopDecision::Requested)
                }
            };
            if allowed {
                Ok(())
            } else {
                Err(Hold::Conflict)
            }
        }
        pub fn setup<T>(
            e: &mut Disposable,
            src: &Source,
            step: impl FnOnce() -> Result<T, Hold>,
        ) -> Result<T, Hold> {
            current(e, src, None)?;
            step()
        }
        pub fn interrupt(
            e: &mut Disposable,
            src: &Source,
            key: &str,
            write: impl FnOnce() -> Result<(), Hold>,
        ) -> Result<(), Hold> {
            current(e, src, Some(key))?;
            let mut state = e.state()?;
            let intake = state
                .records
                .iter_mut()
                .filter_map(|r| r.intake.as_mut())
                .find(|i| &i.source == src)
                .ok_or(Hold::Conflict)?;
            if intake.interrupt_consumed {
                return Err(Hold::Conflict);
            }
            intake.interrupt_consumed = true;
            // Seal before the callback. An uncertain interrupt is never reissued.
            e.commit(
                state,
                "host",
                &src.message.intent,
                "interrupt consumed",
                true,
            )?;
            current(e, src, Some(key))?;
            write()
        }
        pub fn release(
            e: &mut Disposable,
            src: &Source,
            thread: &str,
            wire: &[u8],
            mut write: impl FnMut(&[u8]) -> bool,
        ) -> Result<(), Hold> {
            current(e, src, None)?;
            if thread.trim().is_empty() || thread.len() > 128 || wire.len() > 65536 {
                return Err(Hold::Invalid);
            }
            // Match the entire approved turn envelope, including its LF.
            // Never send this comparison copy or fall back to a plaintext write.
            let mut expected=serde_json::to_vec(&serde_json::json!({"id":6,"method":"turn/start","params":{
                "threadId":thread,"input":[{"type":"text","text":src.message.body,"text_elements":[]}]
            }})).map_err(|_|Hold::Invalid)?;
            expected.push(b'\n');
            if expected != wire {
                return Err(Hold::Invalid);
            }
            e.stage_with(
                &src.target,
                Step::Release,
                Some((thread, &mut || write(wire))),
            )
        }
        pub fn receive(e: &mut Disposable, c: Channel, d: Decoded) -> Result<Credit, Hold> {
            e.receive(c, d)
        }
    }
}
#[allow(unused_imports)]
pub use example::*;

#[allow(unexpected_cfgs)]
#[cfg(all(unix, d22_desktop, build_voyage))]
pub mod build;
