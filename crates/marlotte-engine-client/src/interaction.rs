#![allow(unexpected_cfgs)]
//! Headless one-turn application boundary. No socket or provider path.
use marlotte_engine_api::interaction::*;

pub trait Local {
    fn load(&self) -> Result<Checkpoint, Hold>;
    /// Atomically replace the entire protected client checkpoint or fail.
    fn save(&mut self, expected: &Checkpoint, next: &Checkpoint) -> Result<(), Hold>;
}

pub struct Conversation<L> {
    local: L,
    saved: Checkpoint,
    view: Option<Turn>,
    pending: Option<Stamp>,
    problem: Option<Hold>,
    expanded: bool,
}

impl<L: Local> Conversation<L> {
    pub fn reopen(local: L, port: &mut impl Port) -> Result<Self, Hold> {
        let saved = local.load()?;
        let mut client = Self {
            local,
            saved,
            view: None,
            pending: None,
            problem: None,
            expanded: false,
        };
        if client.saved.outbound.is_some() {
            let _ = client.resume(port);
        }
        Ok(client)
    }
    fn commit(&mut self, next: Checkpoint) -> Result<(), Hold> {
        if let Err(h) = self.local.save(&self.saved, &next) {
            return Err(self.hide(h));
        }
        self.saved = next;
        Ok(())
    }
    pub fn draft(&self) -> &str {
        &self.saved.draft
    }
    pub fn edit(&mut self, text: String) -> Result<(), Hold> {
        self.commit(Checkpoint {
            draft: text,
            ..self.saved.clone()
        })
    }
    pub fn entry_count(&self) -> usize {
        usize::from(self.saved.outbound.is_some())
    }
    pub fn problem(&self) -> Option<Hold> {
        self.problem
    }
    pub fn turn(&self) -> Option<&Turn> {
        self.view.as_ref()
    }
    pub fn expand(&mut self, open: bool) {
        self.expanded = open && self.view.is_some()
    }
    pub fn history(&self) -> Option<&[Fact]> {
        if self.expanded {
            self.view.as_ref().map(|t| t.facts.as_slice())
        } else {
            None
        }
    }
    pub fn refused_body(&self) -> Option<&str> {
        self.view
            .as_ref()
            .filter(|t| t.has(Fact::Refused))
            .map(|t| t.message.body.as_str())
    }
    pub fn stop_unknown(&self) -> bool {
        self.saved.stop.as_ref().is_some_and(|key| {
            !self
                .view
                .as_ref()
                .is_some_and(|t| t.stops.iter().any(|r| &r.key == key))
        })
    }
    fn hide(&mut self, why: Hold) -> Hold {
        self.problem = Some(why);
        self.view = None;
        self.expanded = false;
        self.pending = None;
        why
    }
    /// Called only with independently trusted boundary and revocation evidence.
    /// A generic denial supplies neither number.
    pub fn invalidate(&mut self, floor: u64, denied_through: u64) -> Result<(), Hold> {
        self.hide(Hold::Denied);
        self.commit(Checkpoint {
            closed: true,
            floor: self.saved.floor.max(floor),
            denied_through: self.saved.denied_through.max(denied_through),
            ..self.saved.clone()
        })
    }
    /// Exclusive disposable checkpoint. Intent numbers are local to its history.
    pub fn submit_draft(
        &mut self,
        port: &mut impl Port,
        route: Route,
        approval: String,
    ) -> Result<(), Hold> {
        let revision = (self.saved.used.len() + 1).to_string();
        self.send(
            port,
            Message {
                intent: format!("send-{revision}"),
                approval,
                source: "draft".into(),
                revision,
                body: self.saved.draft.clone(),
                route,
            },
        )
    }
    pub fn stop_attempt(&mut self, port: &mut impl Port, attempt: &str) -> Result<(), Hold> {
        let t = self.view.as_ref().ok_or(Hold::Unknown)?;
        if t.target.as_ref().map(|x| x.attempt.as_str()) != Some(attempt) || t.resolved() {
            return Err(Hold::Conflict);
        }
        self.interrupt(port, format!("stop-{}", t.message.intent))
    }
    /// Under a single writer, revalidate the whole displayed prefix at one head.
    /// Never recover earlier responses from the presentation cache.
    pub fn transcript(&mut self, port: &mut impl Port) -> Result<Vec<Turn>, Hold> {
        self.resume(port)?;
        let mut rows = Vec::new();
        for id in &self.saved.used {
            let turn = if let Some(last) = self.view.as_ref().filter(|t| &t.message.intent == id) {
                last.clone()
            } else {
                let stamp = port.issue();
                let projection = port.exchange(
                    &stamp,
                    Operation::Observe {
                        intent: id.clone(),
                        stop: None,
                    },
                )?;
                if stamp != projection.stamp
                    || stamp.origin != self.saved.origin
                    || stamp.epoch != self.saved.epoch
                    || projection.head != self.saved.head
                    || !port.current(&projection, id)
                {
                    return Err(Hold::Integrity);
                }
                projection.turn.ok_or(Hold::Integrity)?
            };
            if turn.disputed || turn.message.intent != *id {
                return Err(Hold::Integrity);
            }
            rows.push(turn);
        }
        Ok(rows)
    }
    /// No selection parameter. Capture and advance draft ownership together.
    pub fn send(&mut self, port: &mut impl Port, m: Message) -> Result<(), Hold> {
        if self.saved.used.contains(&m.intent)
            || self.saved.used.len() >= 32
            || self.saved.outbound.is_some()
                && !self.view.as_ref().is_some_and(|t| {
                    t.has(Fact::Refused) || (t.resolved() && t.has(Fact::Reclaimed))
                })
        {
            return Err(Hold::Busy);
        }
        if m.body != self.saved.draft
            || m.body.trim().is_empty()
            || m.body.len() > 4096.min(m.route.input_limit)
            || m.intent.trim().is_empty()
            || m.intent.len() > 128
        {
            return Err(Hold::Invalid);
        }
        let stamp = port.issue();
        if stamp.origin != self.saved.origin
            || stamp.epoch != m.route.epoch
            || stamp.epoch <= self.saved.denied_through
            || stamp.epoch < self.saved.epoch
            || self.saved.closed && stamp.epoch <= self.saved.epoch
        {
            return Err(self.hide(Hold::Denied));
        }
        let mut next = self.saved.clone();
        next.used.push(m.intent.clone());
        next.draft.clear();
        next.outbound = Some(m.clone());
        next.stop = None;
        next.receipt = None;
        self.commit(next)?;
        self.hide(Hold::Unknown);
        self.call(port, stamp, Operation::Submit(m))
    }
    pub fn interrupt(&mut self, port: &mut impl Port, key: String) -> Result<(), Hold> {
        if key.len() > 128 || key.trim().is_empty() || self.saved.stop.is_some() {
            return Err(Hold::Busy);
        }
        let t = self.view.as_ref().ok_or(Hold::Unknown)?;
        let target = t.target.clone().ok_or(Hold::Invalid)?;
        let intent = t.message.intent.clone();
        let stamp = port.issue();
        if stamp.origin != self.saved.origin || stamp.epoch != self.saved.epoch {
            return Err(self.hide(Hold::Denied));
        }
        self.commit(Checkpoint {
            stop: Some(key.clone()),
            ..self.saved.clone()
        })?;
        self.call(
            port,
            stamp,
            Operation::Interrupt {
                intent,
                target,
                key,
            },
        )
    }
    /// One read per reconnect, foreground transition or coalesced evidence hint.
    pub fn resume(&mut self, port: &mut impl Port) -> Result<(), Hold> {
        let Some(m) = &self.saved.outbound else {
            return Ok(());
        };
        let op = Operation::Observe {
            intent: m.intent.clone(),
            stop: self.saved.stop.clone(),
        };
        let stamp = port.issue();
        if stamp.origin != self.saved.origin
            || stamp.epoch < self.saved.epoch
            || self.saved.closed && stamp.epoch <= self.saved.epoch
            || stamp.epoch <= self.saved.denied_through
        {
            return Err(self.hide(Hold::Denied));
        }
        self.call(port, stamp, op)
    }
    fn call(&mut self, port: &mut impl Port, stamp: Stamp, op: Operation) -> Result<(), Hold> {
        let observing = matches!(op, Operation::Observe { .. });
        self.pending = Some(stamp.clone());
        let reply = port.exchange(&stamp, op);
        if !observing && matches!(reply, Err(Hold::Unknown)) {
            // Lost acknowledgement. Only a read is allowed, including for Stop.
            self.pending = None;
            return self.resume(port);
        }
        let result = reply.and_then(|v| self.install(port, v));
        if let Err(why) = result {
            if why == Hold::Unknown {
                self.problem = Some(why);
                self.pending = None;
                return Err(why);
            }
            self.hide(why);
            if why == Hold::Denied {
                self.commit(Checkpoint {
                    closed: true,
                    ..self.saved.clone()
                })?;
            }
            return Err(why);
        }
        Ok(())
    }
    fn install(&mut self, port: &impl Port, view: Projection) -> Result<(), Hold> {
        let m = self.saved.outbound.as_ref().ok_or(Hold::Unknown)?;
        if self.pending.take().as_ref() != Some(&view.stamp)
            || view.stamp.origin != self.saved.origin
            || view.stamp.epoch <= self.saved.denied_through
            || view.stamp.epoch < self.saved.epoch
            || self.saved.closed && view.stamp.epoch <= self.saved.epoch
            || view.head < self.saved.floor.max(self.saved.head)
            || !port.current(&view, &m.intent)
        {
            return Err(Hold::Integrity);
        }
        let mut next = self.saved.clone();
        next.floor = view.head;
        next.epoch = view.stamp.epoch;
        next.closed = false;
        let Some(turn) = view.turn else {
            self.commit(next)?;
            return Err(Hold::Unknown);
        };
        if turn.message != *m
            || turn.disputed
            || self
                .saved
                .receipt
                .as_ref()
                .is_some_and(|r| *r != turn.receipt)
        {
            self.commit(next)?;
            return Err(Hold::Integrity);
        }
        next.receipt = Some(turn.receipt.clone());
        next.head = view.head;
        self.commit(next)?;
        self.problem = if self
            .saved
            .stop
            .as_ref()
            .is_some_and(|k| !turn.stops.iter().any(|r| &r.key == k))
        {
            Some(Hold::Unknown)
        } else {
            None
        };
        self.view = Some(turn);
        Ok(())
    }
}

#[allow(unexpected_cfgs)]
#[cfg(all(unix, d22_desktop, build_voyage))]
pub mod build;
