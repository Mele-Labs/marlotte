//! The owner's release of the session that holds a role in one Ship: `crew.roles`, then `crew.release`, as a
//! trusted native host calls them. A release names one binding, so it can never end the session that replaced it.

use std::collections::HashSet;
use std::fmt;

use marlotte_engine_api::{
    CrewRelease, CrewRoles, ErrorCode, ListRoles, ReleaseBinding, RoleHolder, RoleShown, Scope,
};
use serde::Serialize;
use sha2::{Digest, Sha256};

use crate::owner_calls::{Answer, OwnerCalls};
use crate::EngineClient;

/// What the Engine records as the reason.
const REASON: &str = "Released by the owner.";

/// One role of the Ship and the binding that holds it. It stays in native code: [`Seat::shown`] is what a person
/// may be shown.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Seat {
    pub role: String,
    pub name: String,
    pub title: String,
    pub holder: Option<RoleHolder>,
}

/// A role and its holder, without the binding, its epoch, any pending claim or a code.
#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
pub struct SeatShown {
    pub role: String,
    pub name: String,
    pub title: String,
    /// Absent when no one holds the role.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub holder: Option<HolderShown>,
}

/// What the session said of itself when it claimed the role. The Engine does not verify any of it but `since`.
#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
pub struct HolderShown {
    pub provider: String,
    pub harness: String,
    pub label: String,
    /// RFC 3339, from the Engine.
    pub since: String,
}

impl Seat {
    pub fn shown(&self) -> SeatShown {
        SeatShown {
            role: self.role.clone(),
            name: plain(&self.name),
            title: plain(&self.title),
            holder: self.holder.as_ref().map(|holder| HolderShown {
                provider: plain(&holder.provider),
                harness: plain(&holder.harness),
                label: plain(&holder.label),
                since: plain(&holder.since),
            }),
        }
    }
}

/// What became of a release: `{"state": "released", "ended_at": …}`, `{"state": "changed"}` or
/// `{"state": "unknown"}`.
#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
#[serde(tag = "state", rename_all = "lowercase")]
pub enum HolderRelease {
    /// That binding is ended. Releasing it again returns the same answer.
    Released { ended_at: String },
    /// This call released no one: that binding no longer holds the role as it was reviewed.
    Changed,
    /// The binding may have ended. Nothing here retries it. Review the role again.
    Unknown,
}

/// Why there is no [`Seat`] and no [`HolderRelease`]. This call released no one. It never carries the Engine's
/// text, a path or a credential.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum ReleaseError {
    /// The client presents no usable owner token.
    NotOwner,
    /// The Ship has no role with this id.
    NoSuchRole,
    /// The roster names another Ship, or names a role or a binding twice.
    Ambiguous,
    /// No Engine answered, or a read's answer could not be trusted.
    Unavailable,
    /// The Engine refused the call.
    Refused(ErrorCode),
}

impl fmt::Display for ReleaseError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(match self {
            Self::NotOwner => "Releasing a holder needs the enrolled owner.",
            Self::NoSuchRole => "This Ship has no such role.",
            Self::Ambiguous => "The Ship's roles are ambiguous.",
            Self::Unavailable => "The role's holder is unavailable.",
            Self::Refused(_) => "The Engine refused the request.",
        })
    }
}

impl std::error::Error for ReleaseError {}

/// The owner's release of one Ship's holders.
#[derive(Clone, Debug)]
pub struct CrewReleaseClient {
    owner: OwnerCalls,
    ship: String,
}

impl CrewReleaseClient {
    /// `client` must present an owner token. Whether the token is the owner's is the Engine's to say.
    pub fn new(client: EngineClient, ship: impl Into<String>) -> Result<Self, ReleaseError> {
        let owner = OwnerCalls::new(client).ok_or(ReleaseError::NotOwner)?;
        Ok(Self { owner, ship: ship.into() })
    }

    /// The role with this id and who holds it now.
    pub async fn seat(&self, role: &str) -> Result<Seat, ReleaseError> {
        let input = ListRoles { scope: Some(Scope { ship: self.ship.clone() }), presets: None };
        let roles = match self.owner.send::<CrewRoles>(&input, None).await {
            Answer::Ok(roster) => roster.roles,
            Answer::Refused { code, .. } => return Err(ReleaseError::Refused(code)),
            Answer::NotSent | Answer::Unknown => return Err(ReleaseError::Unavailable),
        };
        if !self.unambiguous(&roles) {
            return Err(ReleaseError::Ambiguous);
        }
        let shown = roles.into_iter().find(|shown| shown.role.id == role).ok_or(ReleaseError::NoSuchRole)?;
        let RoleShown { role, name, holder, .. } = shown;
        Ok(Seat { role: role.id, title: role.title.unwrap_or_else(|| name.clone()), name, holder })
    }

    /// Sends the release of exactly `holder`'s binding, once. Its idempotency key is derived from the binding.
    pub async fn release(&self, holder: &RoleHolder) -> Result<HolderRelease, ReleaseError> {
        let input = ReleaseBinding { binding: holder.binding.clone(), reason: REASON.to_owned() };
        let key = key(&input);
        match self.owner.send::<CrewRelease>(&input, Some(key)).await {
            Answer::Ok(released) if released.binding == input.binding => {
                Ok(HolderRelease::Released { ended_at: released.ended_at })
            }
            Answer::Ok(_) | Answer::Unknown => Ok(HolderRelease::Unknown),
            Answer::Refused { reason: Some(reason), .. } if reason == "binding_ended" => Ok(HolderRelease::Changed),
            Answer::Refused { code, .. } => Err(ReleaseError::Refused(code)),
            Answer::NotSent => Err(ReleaseError::Unavailable),
        }
    }

    /// Every role is this Ship's, and no id, name or binding is there twice.
    fn unambiguous(&self, roles: &[RoleShown]) -> bool {
        let (mut ids, mut names, mut bindings) = (HashSet::new(), HashSet::new(), HashSet::new());
        roles.iter().all(|shown| {
            shown.ship == self.ship
                && shown.role.kind == "role"
                && ids.insert(&shown.role.id)
                && names.insert(&shown.name)
                && shown.holder.as_ref().is_none_or(|holder| bindings.insert(&holder.binding))
        })
    }
}

fn key(input: &ReleaseBinding) -> String {
    let bytes = serde_json::to_vec(input).expect("a release is plain JSON");
    format!("crew-release-v1-{:x}", Sha256::digest(bytes))
}

/// `text` with each control, invisible or direction-changing character made visible, so that a session's label
/// cannot rearrange the words around it.
fn plain(text: &str) -> String {
    let hidden = |c: char| {
        c.is_control()
            || matches!(c, '\u{ad}' | '\u{61c}' | '\u{180e}' | '\u{200b}'..='\u{200f}' | '\u{2028}'..='\u{202e}'
                | '\u{2060}'..='\u{206f}' | '\u{feff}' | '\u{fff9}'..='\u{fffb}' | '\u{e0000}'..='\u{e007f}')
    };
    text.chars().map(|c| if hidden(c) { '\u{fffd}' } else { c }).collect()
}
