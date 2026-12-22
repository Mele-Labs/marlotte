//! First-connection rehearsal only. Prohibit other defaults before requesting a
//! session. A separate fresh comparison must still verify the complete preview.
use crate::{enrollment::Role, native::Window, Outcome};
use marlotte_engine_api::{
    AuthorityGrant, CatalogueList, CrewRoster, Grant, Kind, ListRoster, Mode, NoInput, OpInfo,
    RosterRule, RosterState, Source,
};

pub struct Limits {
    role: Role,
    id: String,
    applied: usize,
    changes: Vec<RosterRule>,
    atomic: Option<(String, serde_json::Value)>,
}

impl Limits {
    pub fn atomic(&self) -> bool {
        self.atomic.is_some()
    }

    pub fn remaining(&self) -> usize {
        self.changes.len() - self.applied
    }
}

fn proposed(role: Role, ship: &str) -> Vec<RosterRule> {
    crate::native::NON_THREAD_DEFAULTS
        .iter()
        .copied()
        .chain((role == Role::FirstMate).then_some("narrative.write"))
        .map(|cap| RosterRule {
            capability: cap.into(),
            scope: if cap == "app.settings" {
                "app".into()
            } else {
                format!("ship:{ship}")
            },
            mode: Mode::Prohibited,
            held: false,
            expired: false,
        })
        .collect()
}

impl Window {
    async fn restrictions(&self, role: Role) -> Result<Limits, Outcome> {
        let (roster, _) = self
            .client
            .call::<CrewRoster>(
                &ListRoster {
                    ship: Some(self.client.ship.clone()),
                },
                None,
            )
            .await?;
        let mut candidates = roster.roles.iter().filter(|row| row.name == role.name());
        let row = candidates.next().ok_or(Outcome::Changed)?;
        if candidates.next().is_some()
            || row.ship != self.client.ship
            || row.role.kind != "role"
            || row.role.title.as_deref() != Some(role.title())
            || !row.role.id.starts_with("cr_")
            || row.role.id.len() != 29
            || !row.role.id[3..]
                .bytes()
                .all(|b| b.is_ascii_uppercase() || b.is_ascii_digit())
            || roster
                .roles
                .iter()
                .filter(|r| r.role.id == row.role.id)
                .count()
                != 1
            || row.state != RosterState::Unheld
            || row.holder.is_some()
            || row.listening
            || row.waiting_for_approval
        {
            return Err(Outcome::Changed);
        }
        let rules = row.rules.as_deref().ok_or(Outcome::ReviewRequired)?;
        let changes = proposed(role, &self.client.ship);
        // Only accept an empty roster or equivalent restrictions. Roster data alone
        // cannot prove provenance. Binding always requires the full fresh preview.
        if rules.len() > changes.len() || !changes[..rules.len()].iter().all(|r| rules.contains(r))
        {
            return Err(Outcome::ReviewRequired);
        }
        Ok(Limits {
            role,
            id: row.role.id.clone(),
            applied: rules.len(),
            changes,
            atomic: None,
        })
    }

    pub async fn review_limits(&mut self, role: Role) -> Result<Limits, Outcome> {
        self.dismiss();
        let (catalogue, _) = self.client.call::<CatalogueList>(&NoInput {}, None).await?;
        for required in [OpInfo::of::<AuthorityGrant>(), OpInfo::of::<CrewRoster>()] {
            let mut ops = catalogue
                .operations
                .iter()
                .filter(|o| o.name == required.name && o.v == required.v);
            if ops.next() != Some(&required) || ops.next().is_some() {
                return Err(Outcome::ReviewRequired);
            }
        }
        self.restrictions(role).await
    }

    /// A single confirmation covers only the listed prohibitions. Never undo,
    /// broaden or retry automatically. Reopen to inspect any surviving prefix.
    pub async fn apply_limits(
        &self,
        plan: &Limits,
        check: impl Fn() -> Result<(), Outcome>,
    ) -> Result<(), Outcome> {
        if let Some((pin, expected)) = &plan.atomic {
            let key = format!("messaging-limit-{}-{pin}", plan.id);
            check()?;
            let (result, receipt) = self
                .client
                .call::<atomic::Confirm>(&serde_json::json!({"role":plan.id,"pin":pin}), Some(key))
                .await?;
            if !receipt.starts_with("rc_")
                || result["role"] != plan.id
                || &result["first_binding"] != expected
            {
                return Err(Outcome::Unknown);
            }
            return Ok(());
        }
        for (index, rule) in plan.changes.iter().enumerate().skip(plan.applied) {
            let current = self.restrictions(plan.role).await?;
            if current.id != plan.id || current.applied != index || current.changes != plan.changes
            {
                return Err(Outcome::Changed);
            }
            let input = Grant {
                role: plan.id.clone(),
                capability: rule.capability.clone(),
                scope: rule.scope.clone(),
                mode: Mode::Prohibited,
                kind: Some(Kind::Standing),
                conditions: None,
                delegable: Some(false),
                not_after: None,
                reason: "Limit this role to messaging".into(),
            };
            check()?;
            let key = format!("messaging-limit-v1-{}-{}", plan.id, rule.capability);
            let (result, receipt) = self
                .client
                .call::<AuthorityGrant>(&input, Some(key))
                .await?;
            let a = result.authorization;
            if !receipt.starts_with("rc_")
                || a.role.id != plan.id
                || a.mode != Mode::Prohibited
                || a.scope != rule.scope
                || a.capability != rule.capability
                || a.source != Source::Owner
                || a.kind != Kind::Standing
                || a.delegable
                || a.held
                || a.not_after.is_some()
                || a.revoked_at.is_some()
                || a.conditions.is_some()
                || a.parent.is_some()
            {
                return Err(Outcome::Unknown);
            }
        }
        let final_state = self.restrictions(plan.role).await?;
        check()?;
        if final_state.id != plan.id || final_state.remaining() != 0 {
            return Err(Outcome::Changed);
        }
        Ok(())
    }
}

mod atomic;
