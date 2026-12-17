//! A-005. No discovery or production constructor. The private host must
//! supply protected storage, independent custody, time and revocable grants.
use crate::api::{
    qualified::{Failure::*, *},
    Caller, CallerKind, Cursor, Event, Report, REPORT_CREATED,
};
use crate::witness::{id, sql, Entry, Seal, Store};
pub use crate::witness::{Custody, Receipt};
use rusqlite::params;
use std::{collections::HashMap, path::Path, sync::Mutex};

#[derive(Clone, Copy, PartialEq, Debug)]
pub enum Cut {
    None,
    BeforePrepare,
    Prepared,
    StoreSync,
    Committed,
    SealSync,
    Ack,
    Recovery,
    Stage,
    Population,
    Selector,
    BeforeSwitch,
    AfterSwitch,
}
#[derive(Clone, Default, PartialEq)]
pub struct Grant {
    pub principal: String,
    pub recipient: String,
    pub epoch: u64,
    pub discovery: bool,
    pub whole: bool,
    pub sharing: bool,
    pub reports: bool,
    pub events: bool,
    pub resync: bool,
    pub labels_known: bool,
    pub writer: bool,
    pub retained: bool,
    /// Protected host policy for the four positions. Any restriction
    /// closes the entire projection, including an otherwise empty page.
    pub restricted: [bool; 4],
    pub pruned_through: u64,
}
impl Grant {
    fn permits(&self, c: &Call, root: &Head) -> Check<()> {
        require(
            self.discovery
                && self.whole
                && !self.restricted.contains(&true)
                && self.sharing
                && self.reports
                && self.labels_known
                && self.retained
                && c.scope == root.scope
                && self.principal == c.principal
                && self.recipient == c.recipient
                && self.epoch == c.epoch
                && token(&self.principal)
                && token(&self.recipient)
                && token(&c.request)
                && c.op == c.input.op()
                && c.projection == c.op
                && (c.op == SHOW || self.events)
                && (c.op != SNAP || self.resync),
            Denied,
        )
    }
}
/// Host-attested preflight for a closed source. Failure never activates a stage.
pub struct Preflight {
    pub quiescent: bool,
    pub capacity: bool,
    pub backup_verified: bool,
    pub compatible: bool,
    pub ownership: bool,
}
impl Preflight {
    fn check(&self) -> Check<()> {
        require(
            self.quiescent
                && self.capacity
                && self.backup_verified
                && self.compatible
                && self.ownership,
            NoProof,
        )
    }
}
/// Immutable testimony exported under the exclusive host capability.
pub struct Ancestor(Seal);
impl Custody {
    pub fn enroll(path: &Path, witness: &Path, scope: String) -> Check<Self> {
        require(token(&scope), Denied)?;
        let root = Head {
            engine: id()?,
            history: id()?,
            writer: id()?,
            scope,
            commit: id()?,
            position: 0,
        };
        Self::create(
            path,
            witness,
            Seal {
                active: root.history.clone(),
                root,
                log: vec![],
                prepared: None,
                generation: 0,
                candidate: None,
                clean: true,
                excluded: None,
            },
        )
    }
    pub fn ancestor(&mut self) -> Check<Ancestor> {
        require(
            !self.held
                && self.expected.clean
                && self.expected.prepared.is_none()
                && self.expected.candidate.is_none(),
            NoProof,
        )?;
        self.fenced(Self::verified_ancestor)
    }
    fn verified_ancestor(&mut self) -> Check<Ancestor> {
        let s = self.open()?;
        self.inspect(&s)?;
        let e = &self.expected;
        require(
            e.clean && e.candidate.is_none() && e.prepared.is_none() && e.active == e.root.history,
            NoProof,
        )?;
        s.verify(e)?;
        Ok(Ancestor(e.clone()))
    }
    /// Verify a closed backup against the separately retained ancestor before
    /// accepting shared rows. New history and writer never resume the old seal.
    pub fn stage(
        &mut self,
        path: &Path,
        backup: &Path,
        ancestor: &Ancestor,
        preserve_ancestry: bool,
        pre: &Preflight,
        cut: Cut,
    ) -> Check<()> {
        pre.check()?;
        let old = &ancestor.0;
        self.fenced(|_| crate::witness::verify_backup(backup, old))?;
        let mut candidate = old.clone();
        if !preserve_ancestry {
            candidate.root.engine = id()?;
        }
        candidate.root.history = id()?;
        candidate.root.writer = id()?;
        candidate.root.commit = id()?;
        candidate.active = candidate.root.history.clone();
        candidate.candidate = None;
        candidate.generation = self.expected.generation;
        candidate.excluded = None;
        // Preserve old receipt attribution in the ancestor. Each staged copy
        // records its own import effect linked to the new predecessor.
        let mut prev = candidate.root.commit.clone();
        for e in &mut candidate.log {
            if !preserve_ancestry {
                e.row.event.id = id()?;
                e.row.reference = Reference {
                    origin_engine: candidate.root.engine.clone(),
                    origin_history: candidate.root.history.clone(),
                    logical: id()?,
                    revision: id()?,
                    integrity: id()?,
                };
            }
            e.receipt = Receipt {
                intent: id()?,
                actor: candidate.root.writer.clone(),
                generation: 0,
                predecessor: prev,
                effect: id()?,
            };
            prev = e.receipt.effect.clone();
        }
        self.fenced(|owner| owner.stage_db(path, candidate, cut == Cut::Population))?;
        // The durable intent and unopened candidate survive the staging cut.
        require(cut != Cut::Stage, Interrupted)
    }
    pub fn adopt(&mut self, pre: &Preflight, cut: Cut) -> Check<()> {
        pre.check()?;
        self.fenced(|owner| owner.switch(cut == Cut::BeforeSwitch, cut == Cut::Selector))?;
        require(cut != Cut::AfterSwitch, Interrupted)
    }
    /// Only the retained pre-transaction cut evidence can authorize exclusion.
    /// If the host loses that evidence, even an intact predecessor must hold.
    pub fn exclude_unstarted(&mut self) -> Check<()> {
        require(!self.held && self.expected.prepared.is_some(), NoProof)?;
        self.fenced(Self::record_exclusion)
    }
    fn record_exclusion(&mut self) -> Check<()> {
        let s = self.open()?;
        self.inspect(&s)?;
        let mut next = self.expected.clone();
        let entry = next.prepared.take().ok_or(NoProof)?;
        require(
            next.excluded.is_none()
                && self.before_transaction.as_ref() == Some(&entry)
                && entry.receipt.actor == next.root.writer
                && entry.receipt.generation == next.generation
                && next.root.history == next.active
                && next.candidate.is_none()
                && !next.clean
                && entry.receipt.predecessor == next.head()?.commit
                && entry.row.position == next.log.len() as u64 + 1,
            NoProof,
        )?;
        s.verify(&next)?;
        next.excluded = Some(entry.receipt.intent);
        self.save(&s, next)?;
        self.before_transaction = None;
        Ok(())
    }
    pub fn acquire(&mut self, grant: Grant, cut: Cut) -> Check<Port<'_>> {
        require(
            grant.retained
                && grant.labels_known
                && self
                    .last_grant
                    .as_ref()
                    .is_none_or(|old| grant.epoch > old.epoch || &grant == old),
            Denied,
        )?;
        require(token(&grant.principal) && token(&grant.recipient), Denied)?;
        require(self.expected.candidate.is_none() && !self.held, NoProof)?;
        let session = id()?;
        self.lock()?;
        let opened = (|| {
            let s = self.open()?;
            self.inspect(&s)?;
            let mut next = self.expected.clone();
            require(
                next.active == next.root.history && next.candidate.is_none(),
                NoProof,
            )?;
            if let Some(entry) = next.prepared.take() {
                require(
                    entry.receipt.generation == next.generation
                        && entry.receipt.actor == next.root.writer,
                    NoProof,
                )?;
                if let Some(proof) = &self.before_transaction {
                    require(
                        *proof == entry
                            && entry.receipt.predecessor == next.head()?.commit
                            && !next.clean
                            && entry.row.position == next.log.len() as u64 + 1,
                        NoProof,
                    )?;
                    s.verify(&next)?;
                    // The sole intact, unstarted case. A separate exclusion
                    // decision is required before any writer may proceed.
                    return Ok(None);
                }
                next.log.push(entry);
                s.verify(&next).map_err(|_| NoProof)?;
                require(cut != Cut::Recovery, Interrupted)?;
            }
            s.verify(&next)?;
            next.generation = next.generation.checked_add(1).ok_or(NoProof)?;
            next.clean = false;
            self.save(&s, next)?;
            Ok(Some(s))
        })();
        match opened {
            Ok(None) => {
                self.unlock()?;
                Err(NoProof)
            }
            Ok(Some(s)) => {
                self.last_grant = Some(grant.clone());
                Ok(Port(Mutex::new(Session {
                    owner: self,
                    s,
                    session,
                    grant,
                    issued: HashMap::new(),
                    released: HashMap::new(),
                    budget: std::cell::Cell::new(320),
                    #[cfg(test)]
                    pause_audit: std::cell::Cell::new(false),
                })))
            }
            Err(e) => {
                if e != Interrupted {
                    self.invalid.set(true);
                }
                self.unlock()?;
                Err(e)
            }
        }
    }
}
struct Session<'a> {
    owner: &'a mut Custody,
    s: Store,
    session: String,
    grant: Grant,
    issued: HashMap<String, Call>,
    released: HashMap<String, Call>,
    budget: std::cell::Cell<usize>,
    #[cfg(test)]
    pause_audit: std::cell::Cell<bool>,
}
impl Drop for Session<'_> {
    fn drop(&mut self) {
        if self.owner.unlock().is_err() {
            self.owner.quarantine();
        }
    }
}
#[derive(PartialEq)]
pub struct WritePermit {
    session: String,
    epoch: u64,
    generation: u64,
    prior: Head,
}
pub struct Port<'a>(Mutex<Session<'a>>);
impl Session<'_> {
    fn checked(&self) -> Check<&Seal> {
        require(self.grant.retained && self.grant.labels_known, Denied)?;
        self.owner.evidence(self.owner.inspect(&self.s))?;
        let seal = &self.owner.expected;
        require(seal.prepared.is_none(), NoProof)?;
        self.owner.evidence(require(
            seal.active == seal.root.history && !seal.clean && seal.candidate.is_none(),
            NoProof,
        ))?;
        self.owner.evidence(self.s.verify(seal))?;
        Ok(seal)
    }
    fn project(&self, c: &Call) -> Check<Answer> {
        self.grant.permits(c, &self.owner.expected.root)?;
        require(c.v == 2, if c.v < 2 { Legacy } else { Unsupported })?;
        let seal = self.checked()?;
        let head = seal.head()?;
        if let Some(old) = c.input.prior() {
            head.source(old)?;
            require(seal.at(old.position as usize)? == *old, Diverged)?;
            if c.op == NEXT {
                require(old.position >= self.grant.pruned_through, Gap)?;
            }
        }
        let result = match &c.input {
            Input::Snapshot {} => Output::Rows(seal.rows()),
            Input::Since { prior } => Output::Rows(seal.rows().split_off(prior.position as usize)),
            Input::Show { reference, .. } => {
                require(
                    seal.log.iter().any(|e| {
                        e.row.reference.origin_engine == reference.origin_engine
                            && e.row.reference.origin_history == reference.origin_history
                    }),
                    Foreign,
                )?;
                let row = &seal
                    .log
                    .iter()
                    .find(|e| e.row.reference.logical == reference.logical)
                    .ok_or(Unavailable)?
                    .row;
                row.reference.matches(reference)?;
                Output::Report(Box::new(Item {
                    reference: reference.clone(),
                    report: row.report.clone(),
                }))
            }
        };
        Ok(Answer {
            v: 2,
            op: c.op.clone(),
            epoch: c.epoch,
            request: c.request.clone(),
            head,
            result,
        })
    }
    // Decisions describe permission at this gate, never delivery. Include a
    // fresh internal key even for repeated or malformed frames. The original
    // request remains correlated across phases without trusting arbitrary text.
    fn decision<T>(
        &self,
        phase: &str,
        request: Option<&str>,
        op: &str,
        result: Check<T>,
    ) -> Check<T> {
        if phase != "dispatch" {
            self.owner
                .helpers
                .set(self.owner.helpers.get().saturating_add(1));
        }
        let record = (|| {
            self.owner.inspect(&self.s)?;
            let n = self.owner.audit_count.get();
            require(n < 320 && self.budget.get() > 0, Denied)?;
            let link = request.filter(|v| token(v)).unwrap_or("host");
            let key = format!("{phase}/{link}/{}", id()?);
            let outcome = match &result {
                Ok(_) => "allowed".to_owned(),
                Err(e) => format!("refused.{e:?}"),
            };
            let tx = sql(self.s.witness.unchecked_transaction())?;
            require(
                sql(tx.execute(
                    "INSERT INTO audit VALUES(?1,?2,?3,?4,?5,?6,?7,?8,?9)",
                    params![
                        self.session,
                        self.grant.principal,
                        self.grant.recipient,
                        self.grant.epoch,
                        key,
                        op,
                        self.owner.expected.root.scope,
                        self.owner.expected.head()?.commit,
                        outcome
                    ],
                ))? == 1,
                NoProof,
            )?;
            #[cfg(test)]
            require(!self.pause_audit.get(), Interrupted)?;
            sql(tx.commit())?;
            self.owner.audit_count.set(n + 1);
            self.budget.set(self.budget.get() - 1);
            Ok(())
        })();
        if self.owner.evidence(record).is_err() {
            return Err(Denied);
        }
        result
    }
}
impl Port<'_> {
    /// Non-authorizing channel binding supplied only to the private host.
    pub fn binding(&self) -> Check<String> {
        Ok(self.0.lock().map_err(|_| NoProof)?.session.clone())
    }
    pub fn close(self) -> Check<()> {
        let s = self.0.into_inner().map_err(|_| NoProof)?;
        let mut seal = s.checked()?.clone();
        seal.clean = true;
        s.owner.save(&s.s, seal)
    }
    pub fn change(&self, next: Grant) -> Check<()> {
        let mut s = self.0.lock().map_err(|_| NoProof)?;
        s.decision(
            "grant",
            None,
            "replace",
            require(
                next.epoch > s.grant.epoch && token(&next.principal) && token(&next.recipient),
                Denied,
            ),
        )?;
        s.issued.clear();
        s.released.clear();
        s.owner.last_grant = Some(next.clone());
        s.grant = next;
        Ok(())
    }
    pub fn genesis(&self) -> Check<Head> {
        let s = self.0.lock().map_err(|_| NoProof)?;
        let g = &s.grant;
        s.decision(
            "helper",
            None,
            "genesis",
            (|| {
                require(
                    g.discovery
                        && g.whole
                        && g.reports
                        && g.sharing
                        && !g.restricted.contains(&true),
                    Denied,
                )?;
                Ok(s.checked()?.root.clone())
            })(),
        )
    }
    /// Private host registration only. A ticket can describe a negative
    /// probe. It cannot authorize access. Scope is already known to the
    /// host and must not be handed to an unauthenticated reader.
    pub fn issue(&self, input: Input) -> Check<Call> {
        let mut s = self.0.lock().map_err(|_| NoProof)?;
        let request = id()?;
        s.decision(
            "issue",
            Some(&request),
            input.op(),
            require(s.issued.len() + s.released.len() < 80, Denied),
        )?;
        let g = &s.grant;
        let c = Call {
            v: 2,
            op: input.op().into(),
            projection: input.op().into(),
            input,
            principal: g.principal.clone(),
            recipient: g.recipient.clone(),
            scope: s.owner.expected.root.scope.clone(),
            epoch: g.epoch,
            request,
        };
        s.issued.insert(c.request.clone(), c.clone());
        Ok(c)
    }
    /// The closure writes to the private peer while the revocation gate is held.
    pub fn dispatch(
        &self,
        body: &[u8],
        release: impl FnOnce(Check<Answer>) -> Check<()>,
    ) -> Check<()> {
        let mut s = self.0.lock().map_err(|_| NoProof)?;
        let mut req = None;
        let mut op = String::from("unrecognized");
        let answer = (|| {
            let c: Call = match decode(body) {
                Ok(c) => c,
                Err(_) => {
                    // Only classify an omitted version for an otherwise exact
                    // registered request. Reject malformed or duplicate keys.
                    let mut obj = decode::<serde_json::Value>(body).map_err(|_| Denied)?;
                    require(obj.is_object() && obj.get("v").is_none(), Denied)?;
                    obj["v"] = 0.into();
                    decode(&encode(&obj)?).map_err(|_| Denied)?
                }
            };
            if token(&c.request) {
                req = Some(c.request.clone());
                op = c.input.op().to_owned();
            }
            let mut ticket = s.issued.remove(&c.request).ok_or(Denied)?;
            op = ticket.op.clone();
            req = Some(ticket.request.clone());
            s.grant.permits(&c, &s.owner.expected.root)?;
            ticket.v = c.v;
            require(ticket == c, Denied)?;

            let a = s.project(&c)?;
            s.released.insert(c.request.clone(), c);
            Ok(a)
        })();
        let audited = s.decision("dispatch", req.as_deref(), &op, answer);
        if s.owner.unavailable() {
            s.released.clear();
        }
        release(audited)
    }
    /// Host can tighten audit admission, never replenish spent capacity.
    pub fn limit(&self, remaining: usize) -> Check<()> {
        let s = self.0.lock().map_err(|_| NoProof)?;
        s.budget.set(s.budget.get().min(remaining));
        Ok(())
    }
    pub fn receipt(&self, intent: &str) -> Check<Receipt> {
        let s = self.0.lock().map_err(|_| NoProof)?;
        s.decision(
            "helper",
            Some(intent),
            "receipt",
            (|| {
                require(s.grant.writer, Denied)?;
                s.checked()?
                    .log
                    .iter()
                    .find(|e| e.receipt.intent == intent)
                    .map(|e| e.receipt.clone())
                    .ok_or(Unavailable)
            })(),
        )
    }
    pub fn writer(&self) -> Check<WritePermit> {
        let s = self.0.lock().map_err(|_| NoProof)?;
        s.decision(
            "helper",
            None,
            "writer",
            (|| {
                require(s.grant.writer, Denied)?;
                let b = s.checked()?;
                Ok(WritePermit {
                    session: s.session.clone(),
                    epoch: s.grant.epoch,
                    generation: b.generation,
                    prior: b.head()?,
                })
            })(),
        )
    }
    /// Internal writer only. No public transport maps to this method.
    pub fn append(
        &self,
        permit: &WritePermit,
        intent: &str,
        note: &str,
        at: &str,
        cut: Cut,
    ) -> Check<Receipt> {
        let mut guard = self.0.lock().map_err(|_| NoProof)?;
        let s = &mut *guard;
        let validation = (|| {
            require(s.grant.writer && token(intent), Denied)?;
            let next = s.checked()?.clone();
            require(
                permit.session == s.session
                    && permit.epoch == s.grant.epoch
                    && permit.generation == next.generation
                    && permit.prior == next.head()?,
                Denied,
            )?;
            require(next.excluded.as_deref() != Some(intent), Denied)?;
            require(!next.log.iter().any(|e| e.receipt.intent == intent), Denied)?;
            let pos = next.log.len() as u64 + 1;
            require(pos <= 4 && note.len() <= MAX, Coverage)?;
            let report = Report {
                report: pos,
                created_at: at.into(),
                note: Some(note.into()),
                build: None,
                part: None,
                voyage: None,
                attached: vec![],
                sent_by: decode(&encode(&Caller::socket(
                    CallerKind::Service,
                    s.grant.principal.clone(),
                    None,
                ))?)?,
                attachments: vec![],
                expired: false,
            };
            let event = Event {
                id: id()?,
                cursor: Cursor::from_seq(pos),
                at: at.into(),
                kind: REPORT_CREATED.into(),
                v: 1,
                voyage: None,
                data: event_data(&report)?,
            };
            let reference = Reference {
                origin_engine: next.root.engine.clone(),
                origin_history: next.root.history.clone(),
                logical: id()?,
                revision: id()?,
                integrity: id()?,
            };
            let row = Row {
                position: pos,
                event,
                report,
                reference,
            };
            let receipt = Receipt {
                intent: intent.into(),
                actor: next.root.writer.clone(),
                generation: next.generation,
                predecessor: next.head()?.commit,
                effect: id()?,
            };
            let entry = Entry {
                row,
                receipt: receipt.clone(),
                label: "scope".into(),
            };
            let mut rows = next.rows();
            rows.push(entry.row.clone());
            validate(&rows)?;
            Ok((next, entry, receipt))
        })();
        let (mut next, entry, receipt) =
            s.decision("writer", Some(intent), "append", validation)?;
        require(cut != Cut::BeforePrepare, Interrupted)?;
        next.prepared = Some(entry.clone());
        s.owner.save(&s.s, next.clone())?;
        if cut == Cut::Prepared {
            s.owner.before_transaction = Some(entry.clone());
            return Err(Interrupted);
        }
        if s.s.commit(&entry).is_err() {
            s.owner.quarantine();
            return Err(NoProof);
        }
        if cut == Cut::StoreSync {
            s.owner.held = true;
            s.owner.sync_uncertain = true;
            return Err(NoProof);
        }
        require(cut != Cut::Committed, Interrupted)?;
        next.log.push(entry);
        next.prepared = None;
        s.owner.evidence(s.s.verify(&next))?;
        s.owner.save(&s.s, next)?;
        if cut == Cut::SealSync {
            s.owner.held = true;
            s.owner.sync_uncertain = true;
            return Err(NoProof);
        }
        require(cut != Cut::Ack, Interrupted)?;
        Ok(receipt)
    }
}
impl Verifier for Port<'_> {
    fn checkpoint(&self, actor: &str, recipient: &str, epoch: u64, prior: &Head) -> Check<Head> {
        let s = self.0.lock().map_err(|_| NoProof)?;
        let g = &s.grant;
        s.decision(
            "helper",
            None,
            "checkpoint",
            (|| {
                require(
                    g.epoch == epoch
                        && g.principal == actor
                        && g.recipient == recipient
                        && g.whole
                        && !g.restricted.contains(&true)
                        && g.discovery
                        && g.reports
                        && g.events
                        && g.sharing,
                    Denied,
                )?;
                require(
                    s.checked()?.at(prior.position as usize)? == *prior,
                    Diverged,
                )?;
                Ok(prior.clone())
            })(),
        )
    }
    fn before(&self, c: &Call, send: &mut dyn FnMut() -> Check<()>) -> Check<()> {
        let s = self.0.lock().map_err(|_| NoProof)?;
        let check = require(s.issued.get(&c.request) == Some(c), Denied).and_then(|_| s.project(c));
        s.decision("pin", Some(&c.request), c.input.op(), check)?;
        send()
    }
    fn apply(
        &self,
        c: &Call,
        a: &Answer,
        validation: Check<()>,
        install: &mut dyn FnMut(),
    ) -> Check<()> {
        let mut s = self.0.lock().map_err(|_| NoProof)?;
        let check = (|| {
            require(s.released.remove(&c.request).as_ref() == Some(c), Denied)?;
            require(s.project(c)? == *a, Integrity)?;
            validation
        })();
        s.decision("install", Some(&c.request), c.input.op(), check)?;
        install();
        Ok(())
    }
}

#[cfg(test)]
mod controls {
    use super::*;
    use std::fs;
    use tempfile::tempdir;

    fn grant() -> Grant {
        Grant {
            principal: format!("{:032x}", 11),
            recipient: format!("{:032x}", 12),
            epoch: 1,
            discovery: true,
            whole: true,
            sharing: true,
            reports: true,
            events: true,
            resync: true,
            labels_known: true,
            writer: true,
            retained: true,
            ..Grant::default()
        }
    }
    thread_local! {static METERS:std::cell::Cell<(usize,usize)>=const{std::cell::Cell::new((0,0))};}
    fn state(run: impl FnOnce(&mut Custody, &Path)) {
        let t = tempdir().unwrap();
        fs::create_dir(t.path().join("trust")).unwrap();
        let mut owner = Custody::enroll(
            &t.path().join("db"),
            &t.path().join("trust/w"),
            id().unwrap(),
        )
        .unwrap();
        run(&mut owner, t.path());
        METERS.with(|m| {
            let (h, d) = m.get();
            m.set((h + owner.helper_attempts(), d + owner.decisions()));
        });
        drop(owner);
        t.close().unwrap();
    }
    fn held(owner: &mut Custody) {
        assert!(owner.unavailable());
        assert!(owner.acquire(grant(), Cut::None).is_err());
        assert!(owner.ancestor().is_err());
        assert!(owner.exclude_unstarted().is_err());
        assert!(owner.unavailable());
    }
    fn add(owner: &mut Custody) {
        let p = owner.acquire(grant(), Cut::None).unwrap();
        p.append(
            &p.writer().unwrap(),
            &id().unwrap(),
            "iris",
            "2026-12-14T00:00:00Z",
            Cut::None,
        )
        .unwrap();
        p.close().unwrap()
    }
    // Construct prior and successor values in memory without another fault cut.
    fn prepared(owner: &mut Custody, started: bool) {
        add(owner);
        let db = owner.open().unwrap();
        let mut sealed = owner.expected.clone();
        sealed.clean = false;
        let e = sealed.log.pop().unwrap();
        if !started {
            db.db
                .execute_batch("DELETE FROM effects;DELETE FROM records")
                .unwrap();
            db.db
                .execute("UPDATE binding SET head=?1", [&sealed.root.commit])
                .unwrap();
            owner.before_transaction = Some(e.clone());
        }
        sealed.prepared = Some(e);
        owner.save(&db, sealed).unwrap();
    }
    fn mismatch_cases() {
        for phase in [
            "ancestry",
            "acquisition",
            "exclusion",
            "prepared-acquire",
            "recovery",
            "selection",
            "missing-witness",
            "lost-fence",
        ] {
            state(|o, path| {
                match phase {
                    "exclusion" | "prepared-acquire" => prepared(o, false),
                    "recovery" => prepared(o, true),
                    "selection" => {
                        let mut next = o.expected.clone();
                        next.root.history = id().unwrap();
                        next.active = next.root.history.clone();
                        o.fenced(|c| c.stage_db(&path.join("stage"), next, false))
                            .unwrap();
                    }
                    _ => {}
                }
                let object = path.join(match phase {
                    "selection" => "stage",
                    "missing-witness" => "trust/w",
                    "lost-fence" => "trust/w.lease",
                    _ => "db",
                });
                fs::rename(&object, path.join("away")).unwrap();
                if phase != "missing-witness" {
                    fs::copy(path.join("away"), &object).unwrap();
                }
                match phase {
                    "ancestry" => assert!(o.ancestor().is_err()),
                    "exclusion" => assert!(o.exclude_unstarted().is_err()),
                    "selection" => assert!(o.fenced(|c| c.switch(false, false)).is_err()),
                    _ => assert!(o.acquire(grant(), Cut::None).is_err()),
                }
                assert!(o.unavailable());
                fs::rename(path.join("away"), &object).unwrap();
                held(o);
                if phase == "selection" {
                    assert!(o.fenced(|c| c.switch(false, false)).is_err());
                }
                println!(
                    "CASE {phase} independent healthy domain mismatch latched before restoration"
                );
            })
        }
        state(|o, _| {
            prepared(o, false);
            let proof = o.before_transaction.clone();
            o.before_transaction.as_mut().unwrap().receipt.actor = id().unwrap();
            assert!(o.exclude_unstarted().is_err());
            o.before_transaction = proof;
            held(o)
        });
        state(|o, _| {
            let s = o.open().unwrap();
            let older = encode(&o.expected).unwrap();
            drop(s);
            add(o);
            let s = o.open().unwrap();
            let current = encode(&o.expected).unwrap();
            s.witness
                .execute("UPDATE witness SET body=?1", [older])
                .unwrap();
            assert!(o.acquire(grant(), Cut::None).is_err());
            s.witness
                .execute("UPDATE witness SET body=?1", [current])
                .unwrap();
            held(o)
        });
        for started in [true, false] {
            state(|o, _| {
                prepared(o, started);
                let s = o.open().unwrap();
                let marker = o.expected.prepared.as_ref().unwrap().receipt.clone();
                s.db.execute("UPDATE binding SET head='different'", [])
                    .unwrap();
                assert!(o.acquire(grant(), Cut::None).is_err());
                let correct = if started {
                    marker.effect
                } else {
                    marker.predecessor
                };
                s.db.execute("UPDATE binding SET head=?1", [correct])
                    .unwrap();
                held(o);
            })
        }
        println!("CASE prepared predecessor and recovered successor marker changes held after restoration");
        println!("CASE wrong owner exclusion and stale witness with newer store latched");
    }

    fn decisions() {
        state(|o, _| {
            let p = o.acquire(grant(), Cut::None).unwrap();
            let root = p.genesis().unwrap();
            let mut wrong = root.clone();
            wrong.commit = id().unwrap();
            let g = grant();
            assert_eq!(
                p.checkpoint(&g.principal, &g.recipient, 1, &wrong),
                Err(Diverged)
            );
            let c = p.issue(Input::Snapshot {}).unwrap();
            p.before(&c, &mut || Ok(())).unwrap();
            let mut answer = None;
            p.dispatch(&encode(&c).unwrap(), |a| {
                answer = Some(a?);
                Ok(())
            })
            .unwrap();
            let a = answer.unwrap();
            let mut applied = false;
            p.apply(&c, &a, Ok(()), &mut || applied = true).unwrap();
            assert!(applied);
            let mut revoked = g.clone();
            revoked.epoch = 2;
            revoked.retained = false;
            p.change(revoked).unwrap();
            assert_eq!(p.genesis(), Err(Denied));
            assert_eq!(
                p.checkpoint(&g.principal, &g.recipient, 2, &root),
                Err(Denied)
            );
            let denied = p.issue(Input::Snapshot {}).unwrap();
            assert_eq!(p.before(&denied, &mut || panic!()), Err(Denied));
            p.dispatch(&encode(&denied).unwrap(), |a| {
                assert_eq!(a, Err(Denied));
                Ok(())
            })
            .unwrap();
            assert_eq!(p.apply(&c, &a, Ok(()), &mut || panic!()), Err(Denied));
            let s = p.0.lock().unwrap();
            let mut stmt=s.s.witness.prepare("SELECT session,actor,recipient,epoch,request,op,scope,seal,outcome FROM audit ORDER BY rowid").unwrap();
            let mut records = stmt.query([]).unwrap();
            let mut actual = vec![];
            while let Some(r) = records.next().unwrap() {
                let value = |n: usize| r.get::<_, String>(n).unwrap();
                assert_eq!(value(0), s.session);
                assert_eq!(value(1), g.principal);
                assert_eq!(value(2), g.recipient);
                let epoch = r.get::<_, u64>(3).unwrap();
                assert_eq!(value(6), root.scope);
                assert_eq!(value(7), root.commit);
                let k = value(4);
                let fields = k.split('/').collect::<Vec<_>>();
                assert_eq!(fields.len(), 3);
                assert!(token(fields[2]));
                if matches!(fields[0], "pin" | "dispatch" | "issue" | "install") {
                    assert_eq!(
                        fields[1],
                        if epoch == 1 || fields[0] == "install" {
                            &c.request
                        } else {
                            &denied.request
                        }
                    );
                }
                actual.push(format!("{} {} {} {}", epoch, fields[0], value(5), value(8)));
            }
            assert_eq!(
                actual,
                [
                    "1 helper genesis allowed",
                    "1 helper checkpoint refused.Diverged",
                    "1 issue snapshot allowed",
                    "1 pin snapshot allowed",
                    "1 dispatch snapshot allowed",
                    "1 install snapshot allowed",
                    "1 grant replace allowed",
                    "2 helper genesis refused.Denied",
                    "2 helper checkpoint refused.Denied",
                    "2 issue snapshot allowed",
                    "2 pin snapshot refused.Denied",
                    "2 dispatch snapshot refused.Denied",
                    "2 install snapshot refused.Denied"
                ]
            );
            println!("CASE audit 13 exact decisions with correlation phase operation actor recipient scope epoch session seal and outcome");
        });
        for commit_cut in [true, false] {
            state(|o, _| {
                let p = o.acquire(grant(), Cut::None).unwrap();
                let permit = p.writer().unwrap();
                let c = p.issue(Input::Snapshot {}).unwrap();
                let mut a = None;
                if commit_cut {
                    p.dispatch(&encode(&c).unwrap(), |out| {
                        a = Some(out?);
                        Ok(())
                    })
                    .unwrap();
                }
                let count = {
                    let s = p.0.lock().unwrap();
                    if commit_cut {
                        s.pause_audit.set(true)
                    } else {
                        s.s.witness.execute_batch("CREATE TEMP TRIGGER reject_decision BEFORE INSERT ON audit BEGIN SELECT RAISE(ABORT,'audit unavailable'); END;").unwrap();
                    }
                    s.owner.audit_count.get()
                };
                if let Some(answer) = a {
                    assert_eq!(
                        p.apply(&c, &answer, Ok(()), &mut || panic!("advanced")),
                        Err(Denied)
                    );
                } else {
                    p.dispatch(&encode(&c).unwrap(), |out| {
                        assert_eq!(out, Err(Denied));
                        Ok(())
                    })
                    .unwrap();
                }
                assert!(p.0.lock().unwrap().owner.unavailable());
                assert!(p.writer().is_err());
                assert!(p
                    .append(
                        &permit,
                        &id().unwrap(),
                        "x",
                        "2026-12-14T00:00:00Z",
                        Cut::None
                    )
                    .is_err());
                {
                    let s = p.0.lock().unwrap();
                    assert_eq!(
                        s.s.witness
                            .query_row("SELECT count(*) FROM audit", [], |r| r.get::<_, usize>(0))
                            .unwrap(),
                        count
                    );
                    assert_eq!(
                        s.s.db
                            .query_row("SELECT count(*) FROM effects", [], |r| r.get::<_, usize>(0))
                            .unwrap(),
                        0
                    );
                }
                drop(p);
                held(o)
            });
        }
        println!("CUT before audit commit rolls back install; actual SQLite INSERT rejection holds through reopen, no disclosure writer or false receipt");
    }
    #[test]
    #[ignore = "private W1.4b-3 allocation only"]
    fn corrective_controls() {
        assert!(std::env::var_os("Q2_ROOT").is_some());
        state(|o, _| {
            let p = o.acquire(grant(), Cut::None).unwrap();
            p.close().unwrap();
            let mut different = grant();
            different.recipient = id().unwrap();
            assert!(matches!(o.acquire(different, Cut::None), Err(Denied)));
            o.acquire(grant(), Cut::None).unwrap().close().unwrap();
        });
        mismatch_cases();
        decisions();
        // Nonempty staging and the selector-to-handle interval are independent.
        let mut source = None;
        state(|o, _| {
            add(o);
            add(o);
            assert_eq!(o.expected.log.len(), 2);
            source = Some(o.expected.clone());
        });
        let source = source.unwrap();
        for during_population in [true, false] {
            state(|o, path| {
                let mut next = source.clone();
                next.root.scope = o.expected.root.scope.clone();
                let staged = o.fenced(|c| c.stage_db(&path.join("stage"), next, during_population));
                if during_population {
                    assert_eq!(staged, Err(Interrupted));
                    assert!(o.fenced(|c| c.switch(false, false)).is_err());
                } else {
                    staged.unwrap();
                    assert_eq!(o.fenced(|c| c.switch(false, true)), Err(Interrupted));
                }
                held(o);
            });
        }
        println!("CUT row population and durable selector before capability swap held; no old or partial admission");
        // All former observations are deliberately lost. No mutable input
        // distinguishes this model from the same authorized earlier state.
        state(|o, _| {
            let old = o.expected.clone();
            add(o);
            assert_ne!(o.expected.head().unwrap(), old.head().unwrap());
            let s = o.open().unwrap();
            s.db.execute_batch("DELETE FROM effects;DELETE FROM records")
                .unwrap();
            s.db.execute("UPDATE binding SET head=?1", [&old.root.commit])
                .unwrap();
            s.witness
                .execute("UPDATE witness SET body=?1", [encode(&old).unwrap()])
                .unwrap();
            s.witness.execute("DELETE FROM audit", []).unwrap();
            o.audit_count.set(0);
            o.expected = old;
            o.last_grant = None;
            drop(s);
            let p = o.acquire(grant(), Cut::None).unwrap();
            assert_eq!(p.genesis().unwrap().position, 0);
            p.close().unwrap();
            o.quarantine();
            held(o);
        });
        METERS.with(|m| {
            println!(
                "RESOURCE unit helper attempts and retained decisions across serial controls {:?}",
                m.get()
            )
        });
        println!("CASE LIMIT joint rollback modeled accepted without contrary observation, known restore held");
    }
}
