//! Owner-only bootstrap for an empty Ship. Register a permanent role, never
//! a session. Claim, comparison, binding and thread delivery remain separate.
use crate::{Approvals, Outcome};
use marlotte_engine_api::{
    CatalogueList, CrewRegister, CrewRoles, ListRoles, NoInput, OpInfo, RegisterRole, RoleShown,
    Scope,
};

/// Trusted app choices. A renderer cannot supply a role, title or Ship.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Role {
    FirstMate,
    Engineer,
}
impl Role {
    pub fn name(self) -> &'static str {
        match self {
            Self::FirstMate => "first-mate",
            Self::Engineer => "engineer",
        }
    }
    pub fn title(self) -> &'static str {
        match self {
            Self::FirstMate => "First mate",
            Self::Engineer => "Engineer",
        }
    }
}

/// An existing role remains separate from proof that this caller created it.
/// Do not return owner-only pending codes or any session labels here.
#[derive(Debug, PartialEq, Eq)]
pub struct Existing {
    pub id: String,
    pub has_holder: bool,
    pub pending_claims: usize,
}

pub enum Review<'a> {
    Existing(Existing),
    Missing(Registration<'a>),
}

pub struct Registration<'a> {
    client: &'a Approvals,
    role: Role,
}

pub enum Button {
    Cancel,
    Register,
}
#[derive(Debug, PartialEq, Eq)]
pub struct Created {
    pub role_id: String,
    pub receipt: String,
}

impl Approvals {
    /// A read-only check, including after uncertain completion. A role is
    /// unique within its Ship. Never reassign a holder or relabel an existing role.
    pub async fn review_role(&self, role: Role) -> Result<Review<'_>, Outcome> {
        let (catalogue, _) = self.call::<CatalogueList>(&NoInput {}, None).await?;
        for required in [OpInfo::of::<CrewRoles>(), OpInfo::of::<CrewRegister>()] {
            let mut matches = catalogue
                .operations
                .iter()
                .filter(|op| op.name == required.name && op.v == required.v);
            if matches.next() != Some(&required) || matches.next().is_some() {
                return Err(Outcome::ReviewRequired);
            }
        }
        let Some(row) = self.roster_role(role).await? else {
            return Ok(Review::Missing(Registration { client: self, role }));
        };
        Ok(Review::Existing(Existing {
            id: row.role.id,
            has_holder: row.holder.is_some(),
            pending_claims: row.claims.len(),
        }))
    }

    pub(crate) async fn roster_role(&self, role: Role) -> Result<Option<RoleShown>, Outcome> {
        Ok(Self::role_in(&self.ship_roster().await?, role)?.cloned())
    }

    pub(crate) async fn ship_roster(&self) -> Result<Vec<RoleShown>, Outcome> {
        let (rows, _) = self
            .call::<CrewRoles>(
                &ListRoles {
                    scope: Some(Scope {
                        ship: self.ship.clone(),
                    }),
                    presets: None,
                },
                None,
            )
            .await?;
        if rows.roles.iter().any(|r| r.ship != self.ship) {
            return Err(Outcome::Changed);
        }
        let mut ids = std::collections::HashSet::new();
        let mut claims = std::collections::HashSet::new();
        if rows
            .roles
            .iter()
            .any(|r| !ids.insert(&r.role.id) || r.claims.iter().any(|c| !claims.insert(&c.claim)))
        {
            return Err(Outcome::Changed);
        }
        Ok(rows.roles)
    }

    pub(crate) fn role_in(rows: &[RoleShown], role: Role) -> Result<Option<&RoleShown>, Outcome> {
        let mut found = rows.iter().filter(|r| r.name == role.name());
        let Some(row) = found.next() else {
            return Ok(None);
        };
        if found.next().is_some()
            || row.role.kind != "role"
            || row.role.id.len() <= 3
            || !row.role.id.starts_with("cr_")
            || row.role.title.as_deref() != Some(role.title())
        {
            return Err(Outcome::Changed);
        }
        Ok(Some(row))
    }
}

impl Registration<'_> {
    pub fn ship(&self) -> &str {
        &self.client.ship
    }
    pub fn role(&self) -> Role {
        self.role
    }
    /// The native window owns this one-use prompt and drops it on close.
    /// After any error, refresh the roster. Never auto-approve or auto-retry.
    pub async fn finish(self, button: Button) -> Result<Option<Created>, Outcome> {
        if matches!(button, Button::Cancel) {
            return Ok(None);
        }
        if !matches!(
            self.client.review_role(self.role).await?,
            Review::Missing(_)
        ) {
            return Err(Outcome::Changed);
        }
        let input = RegisterRole {
            scope: Scope {
                ship: self.client.ship.clone(),
            },
            role: self.role.name().into(),
            title: self.role.title().into(),
        };
        let key = format!("app-register-v1-{}-{}", self.role.name(), self.client.ship);
        let (created, receipt) = self.client.call::<CrewRegister>(&input, Some(key)).await?;
        match self.client.review_role(self.role).await {
            Ok(Review::Existing(row)) if row.id == created.role => Ok(Some(Created {
                role_id: row.id,
                receipt,
            })),
            _ => Err(Outcome::Unknown),
        }
    }
}
