//! The owner's crew structure for one Ship: `crew.structure` and `crew.set_structure`, as a trusted native host
//! calls them. The host fixes the Ship and supplies the enrolled owner client. Whoever asks for a change names
//! roles and a revision, never a Ship, a credential or an idempotency key.

use std::fmt;

use marlotte_engine_api::{
    CrewSetStructure, CrewStructure, ErrorCode, PlacedRole, ReadStructure, Scope, SetStructure, Structure,
};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};

use crate::owner_calls::{Answer, OwnerCalls};
use crate::EngineClient;

/// A whole arrangement of the Ship's roles, in the Engine's field names. An unknown field is refused.
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct StructureChange {
    /// May be left out. When present it must name the host's own Ship.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub scope: Option<Scope>,
    pub expected_revision: u32,
    pub roles: Vec<PlacedRole>,
}

/// What became of a change that reached the Engine: `{"state": "saved", "chart": …}`, `{"state": "conflict"}` or
/// `{"state": "unknown"}`.
#[derive(Clone, Debug, Serialize)]
#[serde(tag = "state", rename_all = "lowercase")]
pub enum StructureSave {
    /// Committed. `chart` is the structure as that change left it. Saving the same change again returns the same
    /// chart, though later changes may have replaced it since.
    Saved { chart: Structure },
    /// Nothing was saved: the revision or the roster moved on. Read again and make the change there.
    Conflict,
    /// The change may have been saved. Nothing here retries it. Read again, or save the same change again, which
    /// the Engine applies at most once.
    Unknown,
}

/// Why there is no chart and no [`StructureSave`]. For a save, this call saved nothing. It never carries the
/// Engine's text, a path or a credential.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum StructureError {
    /// The client presents no usable owner token.
    NotOwner,
    /// The change names another Ship. Nothing was sent.
    ForeignScope,
    /// No Engine answered, or a read's answer could not be trusted.
    Unavailable,
    /// The Engine refused the call.
    Refused(ErrorCode),
}

impl fmt::Display for StructureError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(match self {
            Self::NotOwner => "The crew structure needs the enrolled owner.",
            Self::ForeignScope => "The change names another Ship.",
            Self::Unavailable => "The crew structure is unavailable.",
            Self::Refused(_) => "The Engine refused the request.",
        })
    }
}

impl std::error::Error for StructureError {}

/// The owner's crew structure for one Ship.
#[derive(Clone, Debug)]
pub struct CrewStructureClient {
    owner: OwnerCalls,
    ship: String,
}

impl CrewStructureClient {
    /// `client` must present an owner token. Whether the token is the owner's is the Engine's to say.
    pub fn new(client: EngineClient, ship: impl Into<String>) -> Result<Self, StructureError> {
        let owner = OwnerCalls::new(client).ok_or(StructureError::NotOwner)?;
        Ok(Self { owner, ship: ship.into() })
    }

    /// The Ship's chart now, at revision 0 before any was set.
    pub async fn read(&self) -> Result<Structure, StructureError> {
        let input = ReadStructure { scope: self.scope() };
        match self.owner.send::<CrewStructure>(&input, None).await {
            Answer::Ok(chart) if chart.ship == self.ship => Ok(chart),
            Answer::Refused { code, .. } => Err(StructureError::Refused(code)),
            Answer::Ok(_) | Answer::NotSent | Answer::Unknown => Err(StructureError::Unavailable),
        }
    }

    /// Sends `change` once. Its idempotency key is derived from the change itself, so it is the same after a
    /// restart and for the same roles in another order.
    pub async fn save(&self, change: StructureChange) -> Result<StructureSave, StructureError> {
        let StructureChange { scope, expected_revision, mut roles } = change;
        if scope.is_some_and(|scope| scope.ship != self.ship) {
            return Err(StructureError::ForeignScope);
        }
        // The Engine compares a repeated key's input exactly, so the order sent is the order hashed.
        roles.sort_by(|a, b| a.id.cmp(&b.id));
        let input = SetStructure { scope: self.scope(), expected_revision, roles };
        let key = key(&input);
        match self.owner.send::<CrewSetStructure>(&input, Some(key)).await {
            Answer::Ok(chart) if made(&chart, &input) => Ok(StructureSave::Saved { chart }),
            Answer::Ok(_) | Answer::Unknown => Ok(StructureSave::Unknown),
            Answer::Refused { reason: Some(reason), .. } if matches!(&*reason, "stale_revision" | "stale_roster") => {
                Ok(StructureSave::Conflict)
            }
            Answer::Refused { code, .. } => Err(StructureError::Refused(code)),
            Answer::NotSent => Err(StructureError::Unavailable),
        }
    }

    fn scope(&self) -> Scope {
        Scope { ship: self.ship.clone() }
    }
}

/// Whether `chart` is what `input` asked for: its Ship, the next revision, and every role where it was placed.
/// `input.roles` is in order of id.
fn made(chart: &Structure, input: &SetStructure) -> bool {
    let mut placed: Vec<_> = chart.roles.iter().map(|r| (&r.id, &r.reports_to, &r.responsibilities)).collect();
    placed.sort_by_key(|(id, ..)| *id);
    chart.ship == input.scope.ship
        && input.expected_revision.checked_add(1) == Some(chart.revision)
        && placed.into_iter().eq(input.roles.iter().map(|r| (&r.id, &r.reports_to, &r.responsibilities)))
}

fn key(input: &SetStructure) -> String {
    let bytes = serde_json::to_vec(input).expect("a structure change is plain JSON");
    format!("crew-structure-v1-{:x}", Sha256::digest(bytes))
}
