//! App main only. Keep the guard with the child, never with a renderer.
//! A missing reply, lost window or broken socket is not evidence of exit.
pub mod decision;
mod pending;
pub mod session;
use crate::{Approvals, Outcome};
use marlotte_engine_api::{
    AuthorityDecide, AuthorityRequests, CatalogueList, CrewClaimHosted, CrewRoles,
    CrewWithdrawHosted, NoInput, OpInfo, Reply, RequestKind, RequestState, Scope, WithdrawHosted,
};
use marlotte_engine_api::{ClaimRole, CrewLookupHosted, FindHostedLaunch};
use pending::Pending;

/// Created before a launch. An older Engine cannot safely host.
pub struct Hosting<'a>(&'a Approvals);

/// Scoped to an authenticated launch and the exact Engine instance used to read it.
/// Non-clonable and never reconstructed from renderer fields.
pub struct HostedExit<'a> {
    app: &'a Approvals,
    input: WithdrawHosted,
    // Keep the credential locked until the local host relinquishes its guard.
    // Legacy track() has no local credential and cannot assert this exclusion.
    lock: Option<std::sync::Arc<Pending>>,
    resumed: bool,
}

impl Approvals {
    pub async fn hosting(&self) -> Result<Hosting<'_>, Outcome> {
        let (list, _) = self.call::<CatalogueList>(&NoInput {}, None).await?;
        if !compatible(&list.operations) {
            return Err(Outcome::ReviewRequired);
        }
        Ok(Hosting(self))
    }
}

fn compatible(operations: &[OpInfo]) -> bool {
    for required in [
        OpInfo::of::<CrewClaimHosted>(),
        OpInfo::of::<CrewWithdrawHosted>(),
        OpInfo::of::<CrewLookupHosted>(),
        OpInfo::of::<AuthorityDecide>(),
        OpInfo::of::<AuthorityRequests>(),
        OpInfo::of::<CrewRoles>(),
    ] {
        let mut entries = operations
            .iter()
            .filter(|op| op.name == required.name && op.v == required.v);
        if entries.next() != Some(&required) || entries.next().is_some() {
            return false;
        }
    }
    true
}

impl<'a> Hosting<'a> {
    /// Called with the host's own claim reply before spawning. Never infer a
    /// hosted session from its label or pick the newest claim for a role.
    pub async fn track(self, role: &str, reply: Reply) -> Result<HostedExit<'a>, Outcome> {
        let (launch, _) = Approvals::decode::<CrewClaimHosted>(reply)?;
        let rows = self.0.requests(None).await?;
        let mut found = rows
            .into_iter()
            .filter(|row| row.claim.as_ref() == Some(&launch.claim));
        let row = found.next().ok_or(Outcome::Unknown)?;
        if found.next().is_some()
            || row.kind != RequestKind::Bind
            || row.facts.as_ref().and_then(|f| f["hosted"].as_bool()) != Some(true)
        {
            return Err(Outcome::Unknown);
        }
        if row.state != RequestState::Pending {
            return Err(Outcome::Closed {
                request: row.request,
                state: row.state,
                receipt: row.receipt,
            });
        }
        if row.code.as_ref() != Some(&launch.code)
            || row
                .facts
                .as_ref()
                .and_then(|f| f["preview"]["name"].as_str())
                != Some(role)
        {
            return Err(Outcome::Changed);
        }
        Ok(HostedExit {
            app: self.0,
            lock: None,
            resumed: false,
            input: WithdrawHosted {
                scope: Scope {
                    ship: self.0.ship.clone(),
                },
                role: role.into(),
                claim: launch.claim,
                request: row.request,
            },
        })
    }
}

impl HostedExit<'_> {
    pub fn request(&self) -> &str {
        &self.input.request
    }

    /// Use only for confirmed child exit or failed spawn. Never release an
    /// established binding. Unknown delivery is reconciled by read only.
    pub async fn confirmed_exit(self) -> Outcome {
        let published = self.lock.as_ref().filter(|f| f.is_published());
        let role = &self.input.role;
        let claim = &self.input.claim;
        let request = &self.input.request;
        if let Some(file) = published {
            if let Err(e) = file.require_stopped(&self.app.ship, role, claim, request) {
                return e;
            }
        }
        let result = if self.resumed {
            // Resume never creates a request, so it cannot withdraw one.
            self.app.reconcile(request).await
        } else {
            self.withdraw().await
        };
        if let Some(file) = published {
            if terminal(&result, request) {
                if let Err(e) = file.release(&self.app.ship, role, claim, request) {
                    return e;
                }
            }
        }
        result
    }

    async fn withdraw(&self) -> Outcome {
        if let Some(file) = &self.lock {
            if let Err(e) = file.verify() {
                return e;
            }
        }
        let key = format!("exit-{}", self.input.claim);
        if let Ok((result, id)) = self
            .app
            .call::<CrewWithdrawHosted>(&self.input, Some(key))
            .await
        {
            if result.request == self.input.request
                && result.claim == self.input.claim
                && result.state == RequestState::Withdrawn
            {
                return Outcome::Closed {
                    request: result.request,
                    state: result.state,
                    receipt: Some(id),
                };
            }
        }
        self.app.reconcile(&self.input.request).await
    }
}

fn terminal(result: &Outcome, expected: &str) -> bool {
    matches!(result, Outcome::Closed {request, state, receipt:Some(id)}
        if request==expected && *state!=RequestState::Pending && !id.is_empty())
}

/// Candidate held privately until main has saved the launch identifiers.
/// A read after a restart can never reconstruct this single-use handoff.
pub struct Launch<'a> {
    guard: HostedExit<'a>,
    file: Pending,
    shown: marlotte_engine_api::RequestShown,
}

/// Only the original main process sees a published launch. Recovery cannot
/// fill in a missing group or assert that no child was spawned.
pub struct Published<'a>(HostedExit<'a>);

impl<'a> Published<'a> {
    pub fn request(&self) -> &str {
        self.0.request()
    }

    /// The detached child PID from the trusted spawn callback, before
    /// comparison or work. Never accept a PID from a renderer or child.
    pub fn spawned(self, pid: u32) -> Result<HostedExit<'a>, Outcome> {
        self.record(Some(pid))
    }

    /// Only for a cancelled start before spawn or a definitive spawn failure.
    pub fn never_spawned(self) -> Result<HostedExit<'a>, Outcome> {
        self.record(None)
    }

    fn record(self, pid: Option<u32>) -> Result<HostedExit<'a>, Outcome> {
        let guard = self.0;
        guard
            .lock
            .as_ref()
            .ok_or(Outcome::Unknown)?
            .record_process(
                &guard.app.ship,
                &guard.input.role,
                &guard.input.claim,
                &guard.input.request,
                pid,
            )?;
        Ok(guard)
    }
}

impl<'a> Launch<'a> {
    pub fn claim(&self) -> &str {
        &self.guard.input.claim
    }
    pub fn request(&self) -> &str {
        self.guard.request()
    }

    /// Call only after durable host bookkeeping, before spawning exactly once.
    pub async fn publish(self) -> Result<(std::path::PathBuf, Published<'a>), Outcome> {
        if self.guard.app.find(self.request()).await? != self.shown {
            return Err(Outcome::Changed);
        }
        let mut guard = self.guard;
        let _exclusive = self.file.transition()?;
        self.file.reserve(
            &guard.app.ship,
            &guard.input.role,
            &guard.input.claim,
            &guard.input.request,
        )?;
        let (path, file) = self.file.publish(&guard.input.claim)?;
        guard.lock = Some(file.into());
        Ok((path, Published(guard)))
    }
}

impl<'a> Hosting<'a> {
    /// Main chooses the role and trusted connector labels. No token, digest,
    /// launch key, binding path or claimed identity is accepted from the child.
    pub async fn launch(
        self,
        role: &str,
        provider: &str,
        harness: &str,
        label: &str,
    ) -> Result<Launch<'a>, Outcome> {
        let file = Pending::open(self.0.client.home(), &self.0.ship, role, true)?;
        let input = ClaimRole {
            scope: Scope {
                ship: self.0.ship.clone(),
            },
            role: role.into(),
            provider: provider.into(),
            harness: harness.into(),
            label: label.into(),
            token_sha256: file.digest.clone(),
        };
        let key = format!("host-{}", &file.digest[..32]);
        let issued = match self.0.call::<CrewClaimHosted>(&input, Some(key)).await {
            Ok((claimed, _)) => Some(claimed),
            Err(Outcome::Unknown) => None,
            Err(Outcome::Refused) => {
                file.discard()?;
                return Err(Outcome::Refused);
            }
            Err(e) => return Err(e),
        };
        // Read through the same route for success and interrupted delivery.
        let (guard, shown) = self.resolve(role, &file, None).await?;
        if let Some(reply) = issued {
            if guard.input.claim != reply.claim || shown.code.as_ref() != Some(&reply.code) {
                return Err(Outcome::Changed);
            }
        }
        Ok(Launch { guard, file, shown })
    }

    /// Reuse the exact binding previously recorded by trusted main. The
    /// historical grant alone is insufficient. Verify current possession
    /// through a separate binding-only client before reserving a new process.
    /// Main must still recheck identity on spawn and before each turn.
    pub async fn resume(
        self,
        role: &str,
        claim: &str,
        request: &str,
        expected: &marlotte_engine_api::RoleHolder,
    ) -> Result<Published<'a>, Outcome> {
        use marlotte_engine_api::{Call, CallerKind, CrewRoles, ListRoles, Operation};
        let home = self.0.client.home();
        let file = Pending::published(home, &self.0.ship, role, claim)?;
        match self.resolve(role, &file, Some((claim, request))).await {
            Err(Outcome::Closed {
                state: RequestState::Allowed,
                receipt: Some(id),
                ..
            }) if !id.is_empty() => {}
            Err(Outcome::Offline) => return Err(Outcome::Offline),
            _ => return Err(Outcome::Changed),
        }
        let scope = Scope {
            ship: self.0.ship.clone(),
        };
        let query = ListRoles {
            scope: Some(scope.clone()),
            presets: None,
        };
        let client = file.binding_client(home)?;
        let reply = tokio::time::timeout(
            std::time::Duration::from_secs(5),
            client.call(Call::of::<CrewRoles>(&query)),
        )
        .await
        .map_err(|_| Outcome::Offline)?
        .map_err(|_| Outcome::Offline)?;
        let r = &reply.receipt;
        if !reply.ok
            || reply.error.is_some()
            || r.outcome != "ok"
            || r.op != CrewRoles::NAME
            || r.v != Some(CrewRoles::V)
            || r.id.is_empty()
            || r.owner_channel.is_some()
            || r.caller.authenticated
            || r.caller.kind != CallerKind::Agent
            || r.caller.id != format!("{role}@{}", self.0.ship)
            || expected.binding.is_empty()
            || r.caller.binding.as_ref() != Some(&expected.binding)
            || r.caller.epoch != Some(expected.epoch)
        {
            return Err(Outcome::Changed);
        }
        let rows = reply
            .into_result::<CrewRoles>()
            .map_err(|_| Outcome::Unknown)?;
        let mut matched = rows
            .roles
            .iter()
            .filter(|r| r.name == role && r.ship == self.0.ship);
        if matched.next().and_then(|r| r.holder.as_ref()) != Some(expected)
            || matched.next().is_some()
        {
            return Err(Outcome::Changed);
        }
        file.reserve_resume(&self.0.ship, role, claim, request)?;
        Ok(Published(HostedExit {
            app: self.0,
            input: WithdrawHosted {
                scope,
                role: role.into(),
                claim: claim.into(),
                request: request.into(),
            },
            lock: Some(file.into()),
            resumed: true,
        }))
    }

    /// A local recovery hint, never evidence of a running or stopped child.
    /// A missing reservation does not exclude an unpublished pending file.
    pub fn reservation(&self, role: &str) -> Result<Option<(String, String)>, Outcome> {
        Pending::recorded(self.0.client.home(), &self.0.ship, role)
    }

    /// Startup recovery only, serialized before any new launch for this role.
    /// Never call from a process callback. Resumes share the same approval,
    /// so the receipt cannot identify a particular process generation.
    /// Reconcile the current slot only after main has independently
    /// established exit. This releases only its stopped reservation. The
    /// returned receipt records a past approval, never permission to spawn.
    /// Resume must still verify the saved holder, binding and epoch.
    pub async fn reconcile_current_stopped_slot(
        self,
        role: &str,
        claim: &str,
        request: &str,
        expected_receipt: Option<&str>,
    ) -> Result<String, Outcome> {
        let file = Pending::published(self.0.client.home(), &self.0.ship, role, claim)?;
        self.reconcile_locked(file, role, claim, request, expected_receipt, None)
            .await
    }

    async fn reconcile_locked(
        self,
        file: Pending,
        role: &str,
        claim: &str,
        request: &str,
        expected_receipt: Option<&str>,
        group: Option<u32>,
    ) -> Result<String, Outcome> {
        let check_group = || {
            if let Some(expected) = group {
                if file.recorded_group(&self.0.ship, role, claim, request)? != expected {
                    return Err(Outcome::Changed);
                }
            }
            Ok(())
        };
        check_group()?;
        file.require_stopped(&self.0.ship, role, claim, request)?;
        let receipt = match self.resolve(role, &file, Some((claim, request))).await {
            Err(Outcome::Closed {
                request: id,
                state: RequestState::Allowed,
                receipt: Some(rc),
            }) if id == request && !rc.is_empty() => rc,
            Err(Outcome::Closed { .. }) | Ok(_) => return Err(Outcome::Changed),
            Err(e) => return Err(e),
        };
        if expected_receipt.is_some_and(|expected| expected != receipt) {
            return Err(Outcome::Changed);
        }
        // Keep the same credential lock through lookup and release. Release
        // rechecks both the process group and the reservation identifiers.
        check_group()?;
        file.release(&self.0.ship, role, claim, request)?;
        Ok(receipt)
    }

    /// Main has independently established the process group is gone and
    /// already observed a terminal receipt. Reconcile under the credential
    /// lock before freeing just this role slot. No Engine mutation or release
    /// of the role binding. A stale receipt cannot free a newer generation.
    pub async fn acknowledge_stopped(
        self,
        role: &str,
        claim: &str,
        request: &str,
        shown: &Outcome,
    ) -> Result<(), Outcome> {
        if !terminal(shown, request) {
            return Err(Outcome::Unknown);
        }
        let file = Pending::published(self.0.client.home(), &self.0.ship, role, claim)?;
        file.require_stopped(&self.0.ship, role, claim, request)?;
        if self
            .resolve(role, &file, Some((claim, request)))
            .await
            .err()
            .as_ref()
            != Some(shown)
        {
            return Err(Outcome::Changed);
        }
        file.release(&self.0.ship, role, claim, request)
    }

    /// Only after independent confirmation of exit. A read can report expiry
    /// before the Engine has recorded a receipt. Ask the existing owner-only
    /// exit operation to finalize that deadline. Always read back the exact
    /// result before releasing the reservation. Never run this on startup
    /// merely because a credential lock is available.
    pub async fn finalize_expired_exit(self, role: &str, claim: &str, request: &str) -> Outcome {
        let file = match Pending::published(self.0.client.home(), &self.0.ship, role, claim) {
            Ok(file) => file,
            Err(e) => return e,
        };
        if let Err(e) = file.require_stopped(&self.0.ship, role, claim, request) {
            return e;
        }
        let expected = Some((claim, request));
        match self.resolve(role, &file, expected).await {
            Err(Outcome::Closed {
                state: RequestState::Expired,
                receipt: None,
                ..
            }) => {}
            Err(e) => return e,
            Ok(_) => return Outcome::Changed,
        }
        let input = WithdrawHosted {
            scope: Scope {
                ship: self.0.ship.clone(),
            },
            role: role.into(),
            claim: claim.into(),
            request: request.into(),
        };
        let _ = self
            .0
            .call::<CrewWithdrawHosted>(&input, Some(format!("exit-{claim}")))
            .await;
        match self.resolve(role, &file, expected).await {
            Err(result) if terminal(&result, request) => {
                if let Err(e) = file.release(&self.0.ship, role, claim, request) {
                    return e;
                }
                result
            }
            _ => Outcome::Unknown,
        }
    }

    /// Read only. The caller must establish the fate of the original child
    /// independently before reporting an exit. Absence does not mean failure.
    pub async fn recover_launch(self, role: &str) -> Result<HostedExit<'a>, Outcome> {
        let file = Pending::open(self.0.client.home(), &self.0.ship, role, false)?;
        let recorded = self.reservation(role)?;
        let expected = recorded.as_ref().map(|(c, r)| (c.as_str(), r.as_str()));
        self.recover_file(role, file, expected).await
    }

    /// Reopen a published launch using only the identifiers saved by app main
    /// before publication. No new claim, credential, approval or spawn. A free
    /// lock does not establish that a detached process or its group exited.
    /// An Allowed result is historical and cannot authorize resumption.
    pub async fn recover_published(
        self,
        role: &str,
        claim: &str,
        request: &str,
    ) -> Result<HostedExit<'a>, Outcome> {
        let file = Pending::published(self.0.client.home(), &self.0.ship, role, claim)?;
        self.recover_file(role, file, Some((claim, request))).await
    }

    async fn recover_file(
        self,
        role: &str,
        file: Pending,
        expected: Option<(&str, &str)>,
    ) -> Result<HostedExit<'a>, Outcome> {
        let (mut guard, _) = self.resolve(role, &file, expected).await?;
        if let Some((claim, request)) = expected {
            file.require_reservation(&self.0.ship, role, claim, request)?;
        }
        guard.lock = Some(file.into());
        Ok(guard)
    }

    /// Acknowledge a previously observed terminal launch that was never
    /// published. Re-read it under the file lock. Never erase an allowed
    /// binding, an unknown outcome, or a later attempt for the same role.
    pub async fn clear_unpublished(self, role: &str, shown: &Outcome) -> Result<(), Outcome> {
        if !matches!(
            shown,
            Outcome::Closed {
                state: RequestState::Withdrawn
                    | RequestState::Declined
                    | RequestState::Expired
                    | RequestState::Superseded,
                ..
            }
        ) {
            return Err(Outcome::Unknown);
        }
        let file = Pending::open(self.0.client.home(), &self.0.ship, role, false)?;
        let recorded = self.reservation(role)?;
        let expected = recorded.as_ref().map(|(c, r)| (c.as_str(), r.as_str()));
        if self.resolve(role, &file, expected).await.err().as_ref() != Some(shown) {
            return Err(Outcome::Changed);
        }
        if let Some((claim, request)) = expected {
            file.release(&self.0.ship, role, claim, request)?;
        }
        file.discard()
    }

    async fn resolve(
        &self,
        role: &str,
        file: &Pending,
        expected: Option<(&str, &str)>,
    ) -> Result<(HostedExit<'a>, marlotte_engine_api::RequestShown), Outcome> {
        let query = FindHostedLaunch {
            scope: Scope {
                ship: self.0.ship.clone(),
            },
            role: role.into(),
            token_sha256: file.digest.clone(),
        };
        let (ids, _) = self
            .0
            .call::<CrewLookupHosted>(&query, None)
            .await
            .map_err(|_| Outcome::Unknown)?;
        if expected.is_some_and(|pair| pair != (ids.claim.as_str(), ids.request.as_str())) {
            return Err(Outcome::Changed);
        }
        let row = self.0.find(&ids.request).await?;
        file.verify()?;
        if row.claim.as_ref() != Some(&ids.claim)
            || row.facts.as_ref().and_then(|f| f["hosted"].as_bool()) != Some(true)
        {
            return Err(Outcome::Unknown);
        }
        if row.state != RequestState::Pending {
            return Err(Outcome::Closed {
                request: row.request,
                state: row.state,
                receipt: row.receipt,
            });
        }
        let preview = crate::Preview::read(&row).ok_or(Outcome::ReviewRequired)?;
        if preview.name != role || row.code.is_none() {
            return Err(Outcome::Changed);
        }
        let input = WithdrawHosted {
            scope: query.scope,
            role: query.role,
            claim: ids.claim,
            request: ids.request,
        };
        Ok((
            HostedExit {
                app: self.0,
                input,
                lock: None,
                resumed: false,
            },
            row,
        ))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn hosting_requires_all_operations_at_the_expected_version_and_shape() {
        let all = vec![
            OpInfo::of::<CrewClaimHosted>(),
            OpInfo::of::<CrewWithdrawHosted>(),
            OpInfo::of::<CrewLookupHosted>(),
            OpInfo::of::<AuthorityDecide>(),
            OpInfo::of::<AuthorityRequests>(),
            OpInfo::of::<CrewRoles>(),
        ];
        assert!(compatible(&all));
        for index in 0..all.len() {
            let mut missing = all.clone();
            missing.remove(index);
            assert!(!compatible(&missing));
            let mut repeated = all.clone();
            repeated.push(all[index].clone());
            assert!(!compatible(&repeated));
            let mut wrong = all.clone();
            wrong[index].v += 1;
            assert!(!compatible(&wrong));
            let mut wrong = all.clone();
            wrong[index].mutating = !wrong[index].mutating;
            assert!(!compatible(&wrong));
        }
    }
}
