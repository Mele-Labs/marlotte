//! One private, bounded return review. The trusted host owns the only
//! command pipe. Recorded selection and owner permission are separate.
use super::*;
use base64::{engine::general_purpose::STANDARD, Engine as _};
use digest::sha256;
use Refusal::{Conflict, Expired, Invalid, Scope, Stale};

#[derive(Serialize, Deserialize, PartialEq, Eq, Clone)]
#[serde(deny_unknown_fields)]
pub(super) struct Action {
    at: i64,
    request: Request,
}

fn choices(input: &AssignmentReturn) -> Result<Vec<Target>, Refusal> {
    let digest = sha256(&serde_json::to_vec(&input.evidence).map_err(|_| Held)?);
    Ok([
        ("architecture-hashes", "engineering-hashes"),
        ("architecture-inventory", "ux-inventory"),
    ]
    .map(|(assignment, worker)| Target {
        assignment: assignment.into(),
        worker: worker.into(),
        generation: 1,
        plan: input.plan,
        import_id: input.id.clone(),
        input_digest: input.input_digest.clone(),
        evidence_digest: digest.clone(),
    })
    .into())
}

impl Record {
    fn selection(&self) -> Option<&Target> {
        self.actions.first()?.request.binding().map(|b| b.3)
    }
    fn permission(&self) -> Option<(&str, i64)> {
        match &self.actions.get(1)?.request {
            Request::Grant { id, expires, .. } => Some((id, *expires)),
            _ => None,
        }
    }
    fn check_time(&self, now: i64) -> Result<(), Refusal> {
        if now <= 0 || self.actions.last().is_some_and(|a| a.at > now) {
            return Err(Held);
        }
        Ok(())
    }
    fn active(&self, now: i64) -> Result<(), Refusal> {
        self.check_time(now)?;
        if now >= self.permission().ok_or(Held)?.1 {
            return Err(Expired);
        }
        Ok(())
    }
    fn project(&self, now: i64) -> Result<Option<Followup>, Refusal> {
        let Some(input) = &self.external else {
            return Ok(None);
        };
        let grant = self.permission();
        let phase = match self.state.head {
            3 => Phase::Available,
            4 => Phase::Assigned,
            5 => {
                self.check_time(now)?;
                if now >= grant.ok_or(Held)?.1 {
                    Phase::Expired
                } else {
                    Phase::Granted
                }
            }
            6 if self.state.receipts[5].op == Operation::Revoke => Phase::Revoked,
            6 => Phase::Unknown,
            7 => Phase::Returned,
            _ => return Err(Held),
        };
        Ok(Some(Followup {
            reason: self.reason.clone(),
            choices: choices(input)?,
            target: self.selection().cloned(),
            phase,
            selected_by: self.selection().map(|_| "First mate".into()),
            grant_id: grant.map(|g| g.0.into()),
            expires: grant.map(|g| g.1),
            verified: false,
            result: self.result.clone(),
        }))
    }

    // Select from the validated manifest only. No text or markup is evaluated.
    // The import and the derived assignment share one transaction and intent.
    pub(super) fn select(&mut self, at: i64) -> Result<(), Refusal> {
        let input = self.external.as_ref().ok_or(Held)?;
        let (worker, reason) = if input.evidence.iter().any(|file| file.name == "index.html") {
            ("engineering-hashes","The evidence includes index.html. The assignment covers SHA-256 checks for each file.")
        } else {
            ("ux-inventory","The evidence has no index.html. The assignment covers file sizes, text encoding and line counts.")
        };
        let target = choices(input)?
            .into_iter()
            .find(|t| t.worker == worker)
            .ok_or(Held)?;
        let request = Request::Assign {
            scope: self.state.scope.clone(),
            id: sha256(format!("auto-v1:{}:{}", self.state.scope, input.id).as_bytes())[..32]
                .into(),
            head: 3,
            target,
        };
        self.advance(Action { at, request })?;
        self.reason = Some(reason.into());
        Ok(())
    }
    // Only state transitions here. Rebuilding a receipt prefix cannot run work.
    fn advance(&mut self, action: Action) -> Result<(), Refusal> {
        let (scope, id, head, target, op) = action.request.binding().ok_or(Invalid)?;
        if scope != self.state.scope {
            return Err(Scope);
        }
        if !valid_id(id) {
            return Err(Invalid);
        }
        if self.state.receipts.iter().any(|r| r.id == id) {
            return Err(Conflict);
        }
        if head != self.state.head || !self.state.approved {
            return Err(Stale);
        }
        self.check_time(action.at)?;
        match (&action.request, head) {
            (Request::Assign { .. }, 3) => {
                if !choices(self.external.as_ref().ok_or(Held)?)?.contains(target) {
                    return Err(Scope);
                }
            }
            (Request::Grant { expires, .. }, 4) => {
                if Some(target) != self.selection() {
                    return Err(Scope);
                }
                if *expires <= action.at {
                    return Err(Expired);
                }
                if *expires > action.at.saturating_add(300) {
                    return Err(Invalid);
                }
            }
            (Request::Revoke { grant_id, .. } | Request::Dispatch { grant_id, .. }, 5) => {
                if Some(target) != self.selection() || grant_id != self.permission().ok_or(Held)?.0
                {
                    return Err(Scope);
                }
                self.active(action.at)?;
            }
            _ => return Err(Stale),
        }
        if self.version != 4 {
            self.version = 3;
        }
        self.state.head += 1;
        self.state.receipts.push(Receipt {
            op,
            id: id.into(),
            head: self.state.head,
        });
        self.actions.push(action);
        Ok(())
    }

    fn finish(&mut self, result: Inventory) -> Result<(), Refusal> {
        let start = self.state.receipts.last().ok_or(Held)?;
        if start.op != Operation::Dispatch || self.state.head != 6 {
            return Err(Held);
        }
        let hashes = self.selection().ok_or(Held)?.worker == "engineering-hashes";
        let evidence = &self.external.as_ref().ok_or(Held)?.evidence;
        if result.files.len() != evidence.len() || result != package(result.files.clone(), hashes)?
        {
            return Err(Held);
        }
        // Structural validation of sealed observations, never a fresh computation.
        for (entry, file) in result.files.iter().zip(evidence) {
            let (name, size) = match entry {
                Entry::Hash {
                    name,
                    bytes,
                    sha256,
                } if hashes
                    && sha256.len() == 64
                    && sha256.bytes().all(|b| b.is_ascii_hexdigit()) =>
                {
                    (name, *bytes)
                }
                Entry::Inventory {
                    name,
                    bytes,
                    utf8,
                    lines,
                } if !hashes && *utf8 == lines.is_some() && lines.is_none_or(|n| n <= *bytes) => {
                    (name, *bytes)
                }
                _ => return Err(Held),
            };
            let len = file.base64.len() / 4 * 3
                - file.base64.bytes().rev().take_while(|b| *b == b'=').count();
            if name != &file.name || size != len {
                return Err(Held);
            }
        }
        self.state.receipts.push(Receipt {
            op: Operation::Result,
            id: start.id.clone(),
            head: 7,
        });
        self.state.head = 7;
        self.result = Some(result);
        Ok(())
    }
    pub(super) fn restore_followup(&mut self, stored: &Self) -> Result<(), Refusal> {
        if stored.actions.len() > 3 {
            return Err(Held);
        }
        let mut actions = stored.actions.iter();
        if self.version == 4 && self.external.is_some() {
            // Re-derive the exact action and reason, never trust a saved choice.
            self.select(actions.next().ok_or(Held)?.at)
                .map_err(|_| Held)?;
        }
        for action in actions {
            self.advance(action.clone()).map_err(|_| Held)?;
        }
        if let Some(result) = &stored.result {
            self.finish(result.clone())?;
        }
        Ok(())
    }
    pub(super) fn extends(&self, prior: &Self) -> bool {
        let delta = if self.version == 4 && prior.state.head == 2 {
            2
        } else {
            1
        };
        self.state.head == prior.state.head + delta
            && self.state.receipts.starts_with(&prior.state.receipts)
            && (prior.external.is_none() || self.external == prior.external)
            && self.actions.starts_with(&prior.actions)
    }
}

fn package(files: Vec<Entry>, hashes: bool) -> Result<Inventory, Refusal> {
    let (name, label) = if hashes {
        ("hashes.json", "Engineering A computed SHA-256 for")
    } else {
        ("inventory.json", "UX inventoried")
    };
    let evidence = vec![Attachment {
        name: name.into(),
        base64: STANDARD.encode(serde_json::to_vec(&files).map_err(|_| Held)?),
    }];
    Ok(Inventory {
        summary: format!("{label} {} sealed files.", files.len()),
        files,
        evidence,
    })
}

// The only worker entry. Inputs are immutable bytes in memory. No paths or tools.
fn compute(input: &AssignmentReturn, target: &Target) -> Result<Inventory, Refusal> {
    let hashes = target.worker == "engineering-hashes";
    let mut files = Vec::new();
    for item in &input.evidence {
        let raw = STANDARD.decode(&item.base64).map_err(|_| Held)?;
        let name = item.name.clone();
        let bytes = raw.len();
        files.push(if hashes {
            Entry::Hash {
                name,
                bytes,
                sha256: sha256(&raw),
            }
        } else {
            let lines = std::str::from_utf8(&raw)
                .ok()
                .map(|text| text.lines().count());
            Entry::Inventory {
                name,
                bytes,
                utf8: lines.is_some(),
                lines,
            }
        });
    }
    package(files, hashes)
}

impl Build {
    pub(super) fn now(&self) -> i64 {
        #[cfg(test)]
        if let Some(at) = self.test_time {
            return at;
        }
        time::OffsetDateTime::now_utc().unix_timestamp()
    }
    pub(super) fn reply(&self, record: Record, replayed: bool) -> Result<Reply, Refusal> {
        let followup = if matches!(self.profile, Profile::Manual | Profile::Auto) {
            record.project(self.now())?
        } else {
            None
        };
        Ok(Reply {
            followup,
            objective: record.objective,
            assignment_return: record.external,
            state: record.state,
            replayed,
        })
    }
    pub(super) fn follow(
        &mut self,
        mut current: Record,
        request: Request,
    ) -> Result<Reply, Refusal> {
        let (scope, id, _, _, op) = request.binding().ok_or(Invalid)?;
        if !matches!(self.profile, Profile::Manual | Profile::Auto)
            || scope != self.scope
            || (self.profile == Profile::Auto && op == Operation::Assign)
        {
            return Err(Scope);
        }
        if current.state.receipts.iter().any(|r| r.id == id) {
            if !current.actions.iter().any(|a| a.request == request) {
                return Err(Conflict);
            }
            return self.reply(current, true);
        }
        current.advance(Action {
            at: self.now(),
            request,
        })?;
        // One atomic transition reserves the only assignment, spends the grant
        // and records start. A recovered start never carries a release permit.
        self.save(&current)?;
        if op != Operation::Dispatch {
            return self.reply(current, false);
        }
        #[cfg(test)]
        if self.stop_before_worker {
            return Err(Held);
        }
        let mut claimed = self.load()?;
        if claimed != current {
            return Err(Held);
        }
        let input = claimed.external.as_ref().ok_or(Held)?;
        let target = claimed.selection().ok_or(Held)?;
        claimed.active(self.now()).map_err(|_| Held)?;
        #[cfg(test)]
        {
            self.calls += 1;
        }
        let result = compute(input, target)?;
        #[cfg(test)]
        if self.stop_before_result {
            return Err(Held);
        }
        claimed.finish(result)?;
        self.save(&claimed)?;
        self.reply(claimed, false)
    }
}
