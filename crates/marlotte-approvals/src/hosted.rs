//! App main only. Keep the guard with the child, never with a renderer.
//! A missing reply, lost window or broken socket is not evidence of exit.
use crate::{Approvals, Outcome};
use marlotte_engine_api::{
    CatalogueList, CrewClaimHosted, CrewWithdrawHosted, NoInput, OpInfo, Reply, RequestKind,
    RequestState, Scope, WithdrawHosted,
};

/// Created before a launch. An older Engine cannot safely host.
pub struct Hosting<'a>(&'a Approvals);

/// Scoped to an authenticated launch and the exact Engine instance used to read it.
/// Non-clonable and never reconstructed from renderer fields.
pub struct HostedExit<'a> {
    app: &'a Approvals,
    input: WithdrawHosted,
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

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn hosting_requires_both_operations_at_the_expected_version_and_shape() {
        let claim = OpInfo::of::<CrewClaimHosted>();
        let exit = OpInfo::of::<CrewWithdrawHosted>();
        assert!(!compatible(std::slice::from_ref(&claim)));
        assert!(!compatible(std::slice::from_ref(&exit)));
        assert!(compatible(&[claim.clone(), exit.clone()]));
        assert!(!compatible(&[claim.clone(), exit.clone(), exit.clone()]));
        let mut changed = exit.clone();
        changed.v += 1;
        assert!(!compatible(&[claim.clone(), changed]));
        let mut changed = exit;
        changed.mutating = false;
        assert!(!compatible(&[claim, changed]));
    }
}
