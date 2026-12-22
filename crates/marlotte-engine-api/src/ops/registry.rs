//! Crew registration in the Engine (crew-messaging plan §3.13). Built only under `--cfg crew_messaging`.
//!
//! A role is a slot in a Ship. A session claims it with the sha256 of a token it made and kept; the owner binds the
//! claim after comparing its code; the binding token then proves the holder on every call (`Marlotte-Binding`). The
//! Engine never sees a token, only its hash: the hex of the sha256 of the token's text as sent in the header.
use super::{Operation, Permission};
use crate::reports::Ref;
use schemars::JsonSchema;
use serde::{Deserialize, Serialize};

/// The seven product roles, offered first; any other lowercase slug is an ordinary name (plan §3.13.2, O15).
pub const PRESETS: [(&str, &str); 7] = [
    ("first-mate", "First mate"),
    ("navigator", "Navigator"),
    ("bosun", "Bosun"),
    ("carpenter", "Carpenter"),
    ("lookout", "Lookout"),
    ("surveyor", "Surveyor"),
    ("quartermaster", "Quartermaster"),
];

/// The Ship a role belongs to, such as `{ "ship": "marlotte" }`.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct Scope {
    pub ship: String,
}

#[derive(Clone, Debug, Default, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct ListRoles {
    /// Only roles in this Ship.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub scope: Option<Scope>,
    /// Also list the seven preset names.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub presets: Option<bool>,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct Roles {
    pub roles: Vec<RoleShown>,
    /// The preset names, when asked for.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub presets: Option<Vec<Preset>>,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct Preset {
    pub name: String,
    pub title: String,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct RoleShown {
    /// `{ kind: "role", id: "cr_…", title }`.
    pub role: Ref,
    pub ship: String,
    pub name: String,
    /// The live binding; absent when no one holds the role.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub holder: Option<RoleHolder>,
    /// Claims waiting for the owner, with the code to compare.
    pub claims: Vec<PendingClaim>,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct RoleHolder {
    pub binding: String,
    pub epoch: u32,
    pub provider: String,
    pub harness: String,
    pub label: String,
    /// RFC 3339.
    pub since: String,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct PendingClaim {
    pub claim: String,
    /// The first 8 hex digits of the claim's token hash, as `7F3A-91C2`. Shown to the owner only, who compares it
    /// with the code the session printed; anyone else gets none.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub code: Option<String>,
    pub provider: String,
    pub harness: String,
    pub label: String,
    /// RFC 3339.
    pub claimed_at: String,
}

#[derive(Clone, Debug, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct RegisterRole {
    pub scope: Scope,
    /// A lowercase name of letters, digits and hyphens, at most 64, not starting or ending with a hyphen.
    pub role: String,
    pub title: String,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct Registered {
    /// `cr_…`.
    pub role: String,
}

#[derive(Clone, Debug, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct ClaimRole {
    pub scope: Scope,
    pub role: String,
    /// Declared, never verified, such as `claude`.
    pub provider: String,
    /// Declared, such as `claude-code`.
    pub harness: String,
    /// Declared, such as the session's title.
    pub label: String,
    /// The hex sha256 of the session's token. The token itself never reaches the Engine.
    pub token_sha256: String,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct Claimed {
    /// `cl_…`.
    pub claim: String,
    /// As `7F3A-91C2`: show it to the owner, who compares it before binding.
    pub code: String,
}

/// Owner channel only. The digest is computed in app main from its own
/// launch credential. Never use the display code for recovery.
#[derive(Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct FindHostedLaunch {
    pub scope: Scope,
    pub role: String,
    pub token_sha256: String,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct HostedLaunch {
    pub claim: String,
    pub request: String,
}

/// Exact pending launch being retired by the trusted desktop host.
#[derive(Clone, Debug, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct WithdrawHosted {
    pub scope: Scope,
    /// The role name in this Ship.
    pub role: String,
    pub claim: String,
    pub request: String,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct HostedWithdrawn {
    pub request: String,
    pub claim: String,
    pub state: super::RequestState,
}

#[derive(Clone, Debug, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct BindClaim {
    pub claim: String,
    /// The code the session showed, with or without its hyphen, in either case.
    pub code: String,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct Bound {
    /// `bd_…`.
    pub binding: String,
    pub epoch: u32,
    /// The binding this one replaced, ended and revoked in the same commit.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub replaced: Option<String>,
}

#[derive(Clone, Debug, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct ReleaseBinding {
    pub binding: String,
    pub reason: String,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct Released {
    pub binding: String,
    /// RFC 3339.
    pub ended_at: String,
}

/// `crew.claimed` data.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct ClaimedData {
    pub claim: String,
    pub role: Ref,
    pub code: String,
    pub provider: String,
    pub label: String,
}

/// `crew.bound` data.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct BoundData {
    pub role: Ref,
    pub binding: String,
    pub epoch: u32,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub replaced: Option<String>,
}

/// `crew.released` data.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct ReleasedData {
    pub role: Ref,
    pub binding: String,
    pub reason: String,
}

/// `crew.owner_replaced` data: why a start replaced the owner token. Never the token or its hash.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct OwnerReplacedData {
    /// `no_row`, `no_file` or `mismatch`.
    pub reason: String,
}

/// The most bytes of UTF-8 a role's responsibilities may take.
pub const RESPONSIBILITIES_MAX: usize = 1024;

#[derive(Clone, Debug, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct ReadStructure {
    pub scope: Scope,
}

/// The whole structure of a Ship's crew: every registered role once, no other.
#[derive(Clone, Debug, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct SetStructure {
    pub scope: Scope,
    /// The revision this change was made from. The call is refused if it is no longer the Ship's.
    pub expected_revision: u32,
    pub roles: Vec<PlacedRole>,
}

#[derive(Clone, Debug, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct PlacedRole {
    /// The registered role, `cr_…`.
    pub id: String,
    /// The role it reports to, `cr_…`, in the same Ship. Absent when it reports to none.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub reports_to: Option<String>,
    /// Plain text, at most 1024 bytes of UTF-8. Absent when none are set.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub responsibilities: Option<String>,
}

/// A Ship's crew structure. It describes the crew and grants nothing.
#[derive(Clone, Debug, Serialize, Deserialize, JsonSchema)]
pub struct Structure {
    pub ship: String,
    /// 0 until the owner first sets a structure, then one more for each change.
    pub revision: u32,
    /// Every role registered in the Ship, by name. A role registered since the last change has no place yet.
    pub roles: Vec<StructureRole>,
}

#[derive(Clone, Debug, Serialize, Deserialize, JsonSchema)]
pub struct StructureRole {
    pub id: String,
    pub name: String,
    pub title: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub reports_to: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub responsibilities: Option<String>,
}

pub const CREW_OWNER_REPLACED: &str = "crew.owner_replaced";
pub const CREW_CLAIMED: &str = "crew.claimed";
pub const CREW_BOUND: &str = "crew.bound";
pub const CREW_RELEASED: &str = "crew.released";

operation!(
    /// Roles with their holder and pending claims; the presets when asked. Open to any caller: it grants nothing.
    CrewRoles, "crew.roles", 1, None, false, ListRoles, Roles
);
operation!(
    /// Registers a role in a Ship. The owner, or a role whose `crew.roles` authorization allows it (A-011).
    CrewRegister, "crew.register", 1, Some(Permission::CrewRoles), true, RegisterRole, Registered
);
operation!(
    /// Asks for a role with a token's hash. Open to any caller: a claim grants nothing until the owner binds it.
    CrewClaim, "crew.claim", 1, None, true, ClaimRole, Claimed
);
operation!(
    /// Owner attestation for an explicit app launch. Never accept a credential hash supplied by a child.
    CrewClaimHosted, "crew.claim_hosted", 1, None, true, ClaimRole, Claimed
);
operation!(
    /// Recover exact identifiers after a lost hosted claim reply. No launch or approval.
    CrewLookupHosted, "crew.lookup_hosted", 1, None, false, FindHostedLaunch, HostedLaunch
);
operation!(
    /// App main reports the exit of its own pending hosted launch. Never releases a binding.
    CrewWithdrawHosted, "crew.withdraw_hosted", 1, None, true, WithdrawHosted, HostedWithdrawn
);
operation!(
    /// Binds a pending claim whose code matches, ending and revoking the role's previous binding in the same commit.
    CrewBind, "crew.bind", 1, Some(Permission::CrewBind), true, BindClaim, Bound
);
operation!(
    /// Ends a binding. Its holder or the owner.
    CrewRelease, "crew.release", 1, None, true, ReleaseBinding, Released
);
operation!(
    /// Who each of a Ship's roles reports to and what it answers for. The owner only.
    CrewStructure, "crew.structure", 1, None, false, ReadStructure, Structure
);
operation!(
    /// Replaces a Ship's crew structure whole, if it is still at the revision the change was made from. The owner
    /// only, and with an idempotency key. It changes no authorization, binding or holder.
    CrewSetStructure, "crew.set_structure", 1, None, true, SetStructure, Structure
);
