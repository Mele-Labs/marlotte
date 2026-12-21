//! Who is calling, and what they may do.

use std::collections::BTreeSet;
use std::fmt;

use schemars::JsonSchema;
use serde::{Deserialize, Serialize};

/// The HTTP header that names the caller, as `kind:id`.
pub const CALLER_HEADER: &str = "Marlotte-Caller";

/// The HTTP header that carries the owner token from `<home>/private/owner.token` (crew-messaging plan §3.13.3).
#[cfg(crew_messaging)]
pub const OWNER_HEADER: &str = "Marlotte-Owner";

/// The HTTP header that carries a crew binding's token (crew-messaging plan §3.13.3).
#[cfg(crew_messaging)]
pub const BINDING_HEADER: &str = "Marlotte-Binding";

#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "lowercase")]
pub enum CallerKind {
    Person,
    Agent,
    #[serde(rename = "job")]
    LegacyJob,
    App,
    Service,
}

impl CallerKind {
    pub const ALL: [CallerKind; 5] = [
        CallerKind::Person,
        CallerKind::Agent,
        CallerKind::LegacyJob,
        CallerKind::App,
        CallerKind::Service,
    ];

    pub fn as_str(self) -> &'static str {
        match self {
            CallerKind::Person => "person",
            CallerKind::Agent => "agent",
            CallerKind::LegacyJob => "job",
            CallerKind::App => "app",
            CallerKind::Service => "service",
        }
    }

    pub fn parse(s: &str) -> Option<Self> {
        Self::ALL.into_iter().find(|kind| kind.as_str() == s)
    }
}

/// The listener a call came in on.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "lowercase")]
pub enum Via {
    Socket,
    Network,
}

/// What an operation needs the caller to hold.
#[derive(
    Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize, JsonSchema,
)]
pub enum Permission {
    #[serde(rename = "reports.read")]
    ReportsRead,
    #[serde(rename = "reports.write")]
    ReportsWrite,
    #[serde(rename = "events.read")]
    EventsRead,
    #[serde(rename = "settings.read")]
    SettingsRead,
    #[serde(rename = "settings.write")]
    SettingsWrite,
    #[serde(rename = "voyage.read")]
    VoyageRead,
    #[serde(rename = "voyage.write")]
    VoyageWrite,
    /// Writing the owner-facing narrative (A-011 `narrative.write`). Never an asserted caller's. The owner holds it;
    /// a binding passes this gate and its role's authorization decides.
    #[serde(rename = "narrative.write")]
    NarrativeWrite,
    /// Registering roles (A-011 `crew.roles`). The owner holds it; a binding passes this gate and its role's
    /// authorization decides. An asserted caller never holds it.
    #[cfg(crew_messaging)]
    #[serde(rename = "crew.roles")]
    CrewRoles,
    /// Binding a claim, or replacing or removing a holder (A-011 `crew.bind`). Held as `crew.roles` is.
    #[cfg(crew_messaging)]
    #[serde(rename = "crew.bind")]
    CrewBind,
    /// Listing and reading the caller's own threads. Proved callers only: the owner and live bindings.
    #[cfg(crew_messaging)]
    #[serde(rename = "threads.read")]
    ThreadsRead,
    /// Opening threads and posting to them. Proved callers only.
    #[cfg(crew_messaging)]
    #[serde(rename = "threads.write")]
    ThreadsWrite,
}

impl Permission {
    /// Every permission an asserted socket caller holds. `narrative.write` and the crew permissions are not here.
    pub const ALL: [Permission; 7] = [
        Permission::ReportsRead,
        Permission::ReportsWrite,
        Permission::EventsRead,
        Permission::SettingsRead,
        Permission::SettingsWrite,
        Permission::VoyageRead,
        Permission::VoyageWrite,
    ];

    pub fn as_str(self) -> &'static str {
        match self {
            Permission::ReportsRead => "reports.read",
            Permission::ReportsWrite => "reports.write",
            Permission::EventsRead => "events.read",
            Permission::SettingsRead => "settings.read",
            Permission::SettingsWrite => "settings.write",
            Permission::VoyageRead => "voyage.read",
            Permission::VoyageWrite => "voyage.write",
            Permission::NarrativeWrite => "narrative.write",
            #[cfg(crew_messaging)]
            Permission::CrewRoles => "crew.roles",
            #[cfg(crew_messaging)]
            Permission::CrewBind => "crew.bind",
            #[cfg(crew_messaging)]
            Permission::ThreadsRead => "threads.read",
            #[cfg(crew_messaging)]
            Permission::ThreadsWrite => "threads.write",
        }
    }
}

/// The permissions a listener resolved for a caller. A socket caller holds them all; the network
/// listener grants what the device was paired with.
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct Grants(BTreeSet<Permission>);

impl Grants {
    pub fn all() -> Self {
        Permission::ALL.into_iter().collect()
    }

    pub fn none() -> Self {
        Self::default()
    }

    /// The owner's, proved by the owner token: every permission, `narrative.write`, `crew.roles`, `crew.bind` and
    /// `threads.*` included.
    #[cfg(crew_messaging)]
    pub fn owner() -> Self {
        Permission::ALL
            .into_iter()
            .chain([Permission::NarrativeWrite, Permission::CrewRoles, Permission::CrewBind, Permission::ThreadsRead, Permission::ThreadsWrite])
            .collect()
    }

    /// A live crew binding's gates: its Voyage work, its own threads, the event stream filtered to what it may see,
    /// and the gates its role's authorizations decide past (A-011): settings, roles, binding and the narrative.
    /// Passing a gate grants nothing; the Engine checks the role's authorization in the call's write transaction.
    #[cfg(crew_messaging)]
    pub fn binding() -> Self {
        [
            Permission::EventsRead,
            Permission::VoyageRead,
            Permission::VoyageWrite,
            Permission::ThreadsRead,
            Permission::ThreadsWrite,
            Permission::SettingsWrite,
            Permission::CrewRoles,
            Permission::CrewBind,
            Permission::NarrativeWrite,
        ]
        .into_iter()
        .collect()
    }

    pub fn allows(&self, permission: Permission) -> bool {
        self.0.contains(&permission)
    }

    pub fn iter(&self) -> impl Iterator<Item = Permission> + '_ {
        self.0.iter().copied()
    }
}

impl FromIterator<Permission> for Grants {
    fn from_iter<I: IntoIterator<Item = Permission>>(iter: I) -> Self {
        Self(iter.into_iter().collect())
    }
}

/// Who made a call, as the listener resolved it. Receipts and `sent_by` record it; `grants` never
/// leaves the Engine, and a deserialized caller holds none.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct Caller {
    pub kind: CallerKind,
    pub id: String,
    pub via: Via,
    /// The macOS user, from the socket's peer credentials.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub uid: Option<u32>,
    /// A paired device's id; network only.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub device: Option<String>,
    #[serde(skip)]
    #[schemars(skip)]
    pub grants: Grants,
    /// True for the owner proved by the owner token; absent for an asserted caller.
    #[cfg(crew_messaging)]
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub authenticated: bool,
    /// The crew binding a binding token proved, `bd_…`.
    #[cfg(crew_messaging)]
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub binding: Option<String>,
    /// That binding's epoch.
    #[cfg(crew_messaging)]
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub epoch: Option<u32>,
    /// On a binding caller's refusal receipt only: the sha256 of the call's idempotency key, so the owner or the
    /// successor can tell what was refused when the reply was lost (plan §3.13.2).
    #[cfg(crew_messaging)]
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub key_sha256: Option<String>,
    /// The credential the listener read, not yet checked. `dispatch` checks it against the store; it never
    /// leaves the Engine.
    #[cfg(crew_messaging)]
    #[serde(skip)]
    #[schemars(skip)]
    pub credential: Option<Credential>,
}

/// A credential a listener read from a request, as the sha256 of its token. The token itself is never kept.
#[cfg(crew_messaging)]
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Credential {
    /// From `Marlotte-Owner`.
    Owner { token_sha256: String },
    /// From `Marlotte-Binding`.
    Binding { token_sha256: String },
}

impl Caller {
    /// A caller on the socket. It holds every permission.
    pub fn socket(kind: CallerKind, id: impl Into<String>, uid: Option<u32>) -> Self {
        Self {
            kind,
            id: id.into(),
            via: Via::Socket,
            uid,
            device: None,
            grants: Grants::all(),
            #[cfg(crew_messaging)]
            authenticated: false,
            #[cfg(crew_messaging)]
            binding: None,
            #[cfg(crew_messaging)]
            epoch: None,
            #[cfg(crew_messaging)]
            key_sha256: None,
            #[cfg(crew_messaging)]
            credential: None,
        }
    }

    /// A socket caller that sent a credential. It holds nothing until `dispatch` checks the credential.
    #[cfg(crew_messaging)]
    pub fn presenting(credential: Credential, uid: Option<u32>) -> Self {
        let (kind, id) = match credential {
            Credential::Owner { .. } => (CallerKind::Person, "owner"),
            Credential::Binding { .. } => (CallerKind::Agent, "unbound"),
        };
        Self {
            grants: Grants::none(),
            credential: Some(credential),
            ..Self::socket(kind, id, uid)
        }
    }

    /// A caller on the network listener, holding what its device was granted.
    pub fn network(kind: CallerKind, id: impl Into<String>, device: impl Into<String>, grants: Grants) -> Self {
        Self {
            kind,
            id: id.into(),
            via: Via::Network,
            uid: None,
            device: Some(device.into()),
            grants,
            #[cfg(crew_messaging)]
            authenticated: false,
            #[cfg(crew_messaging)]
            binding: None,
            #[cfg(crew_messaging)]
            epoch: None,
            #[cfg(crew_messaging)]
            key_sha256: None,
            #[cfg(crew_messaging)]
            credential: None,
        }
    }
}

/// A `Marlotte-Caller` header the Engine cannot read. The message is the sentence to send back.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct BadCallerHeader(pub String);

impl fmt::Display for BadCallerHeader {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(&self.0)
    }
}

impl std::error::Error for BadCallerHeader {}

/// Reads a `Marlotte-Caller` header value, `kind:id`. No header is `person:owner`.
pub fn parse_caller_header(value: Option<&str>) -> Result<(CallerKind, String), BadCallerHeader> {
    let Some(value) = value else {
        return Ok((CallerKind::Person, "owner".to_owned()));
    };
    let Some((kind, id)) = value.trim().split_once(':') else {
        return Err(BadCallerHeader(format!(
            "The {CALLER_HEADER} header must be kind:id, such as agent:crew-8b03ffe6."
        )));
    };
    let kind = CallerKind::parse(kind).ok_or_else(|| {
        BadCallerHeader(format!(
            "{kind} is not a caller kind; use person, agent, job, app or service."
        ))
    })?;
    if id.is_empty() || id.chars().any(|c| c.is_whitespace() || c.is_control()) {
        return Err(BadCallerHeader(format!(
            "The {CALLER_HEADER} header needs an id after the kind, with no spaces."
        )));
    }
    Ok((kind, id.to_owned()))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn header_absent_is_the_owner() {
        assert_eq!(parse_caller_header(None), Ok((CallerKind::Person, "owner".into())));
    }

    #[test]
    fn header_reads_kind_and_id() {
        assert_eq!(
            parse_caller_header(Some("agent:crew-8b03ffe6")),
            Ok((CallerKind::Agent, "crew-8b03ffe6".into()))
        );
        assert_eq!(
            parse_caller_header(Some("service:a:b")),
            Ok((CallerKind::Service, "a:b".into()))
        );
    }

    #[test]
    fn header_refuses_what_it_cannot_read() {
        assert!(parse_caller_header(Some("agent")).is_err());
        assert!(parse_caller_header(Some("robot:x")).is_err());
        assert!(parse_caller_header(Some("agent:")).is_err());
        assert!(parse_caller_header(Some("agent:a b")).is_err());
    }

    #[test]
    fn caller_json_leaves_out_grants_and_empty_fields() {
        let caller = Caller::socket(CallerKind::LegacyJob, "job-1", Some(501));
        assert_eq!(
            serde_json::to_value(&caller).unwrap(),
            serde_json::json!({ "kind": "job", "id": "job-1", "via": "socket", "uid": 501 })
        );
        let back: Caller = serde_json::from_value(serde_json::to_value(&caller).unwrap()).unwrap();
        assert_eq!(back.grants, Grants::none());
    }
}
