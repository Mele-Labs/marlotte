//! Delegated authority for crew roles (A-011). Built only under `--cfg crew_messaging`.
//!
//! An authorization, `au_…`, gives a role one capability at one scope in one mode. Capabilities are open strings,
//! `<area>.<verb>`, and scopes are `ship:<id>`, `voyage:<id>`, `role:<id>` or `app`; the Engine refuses one it
//! does not know as `bad_input`. Conditions and request facts are open JSON objects the Engine checks by type, per
//! capability, and a condition it does not know fails closed. A request, `rq_…`, is a claim or an escalation
//! waiting for the owner.
use super::{Operation, Permission};
use crate::reports::Ref;
use schemars::JsonSchema;
use serde::{Deserialize, Serialize};
use serde_json::Value;

/// How an authorization lets its capability run. Ordered from least to most automatic, so a mode `<` another is
/// narrower.
#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum Mode {
    /// Never: refused with `prohibited`, and no request is made.
    Prohibited,
    /// Ask me first: creates a request and waits for the owner.
    ApprovalRequired,
    /// Tell me after: runs, is recorded and emits `authority.used`.
    Notify,
    /// Do it: runs and is recorded.
    Automatic,
}

impl Mode {
    pub fn as_str(self) -> &'static str {
        match self {
            Mode::Automatic => "automatic",
            Mode::Notify => "notify",
            Mode::ApprovalRequired => "approval_required",
            Mode::Prohibited => "prohibited",
        }
    }

    pub fn parse(mode: &str) -> Option<Self> {
        [Mode::Automatic, Mode::Notify, Mode::ApprovalRequired, Mode::Prohibited].into_iter().find(|m| m.as_str() == mode)
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum Kind {
    /// Lasts until it is revoked.
    Standing,
    /// Consumed by the commit of the one action it allows.
    OneTime,
}

/// Where an authorization came from.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum Source {
    /// The Engine's defaults, made when a role is first bound.
    Default,
    /// The owner gave it.
    Owner,
    /// A role holding `authority.delegate` gave it.
    Delegated,
    /// Schema 7's migration made it from a binding's permission set.
    Migrated,
}

/// The rule a call ran under: its authorization's mode and source. Every receipt of a role's call names it.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct Rule {
    pub mode: Mode,
    pub source: Source,
}

#[derive(Clone, Debug, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct Grant {
    /// The role given it, `cr_…`.
    pub role: String,
    pub capability: String,
    pub scope: String,
    pub mode: Mode,
    /// `standing` when absent. A one-time authorization comes only from an allowed request, so naming it here is
    /// refused: `bad_input` from the owner, `escalation_requires_owner` from a role.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub kind: Option<Kind>,
    /// Typed per capability, such as `{ provider, account?, budget: { unit, limit, period } }` for
    /// `external.paid_runs`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub conditions: Option<Value>,
    /// Whether the grantee may delegate it again. The owner's to set.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub delegable: Option<bool>,
    /// RFC 3339. Stored; idle expiry is later work.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub not_after: Option<String>,
    pub reason: String,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct AuthorizationShown {
    /// `au_…`.
    pub id: String,
    pub role: Ref,
    pub capability: String,
    pub scope: String,
    pub mode: Mode,
    pub kind: Kind,
    pub source: Source,
    /// `owner`, `engine` or `<role>@<epoch>`.
    pub granted_by: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub parent: Option<String>,
    pub delegable: bool,
    /// The request a one-time authorization answers.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub request: Option<String>,
    /// The sha256 of the one subject a one-time authorization allows, such as a merge's repository, pull request
    /// and head commit.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub subject_digest: Option<String>,
    /// Exists but grants nothing until the owner reviews it: rows made by schema 7's migration, and First mate's
    /// defaults beside them.
    pub held: bool,
    /// The row this one succeeded: a mode change, a clamp or a release from hold revokes a row and adds its successor.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub replaces: Option<String>,
    /// When a one-time authorization was used.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub consumed_at: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub conditions: Option<Value>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub not_after: Option<String>,
    pub reason: String,
    pub created_at: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub revoked_at: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub revoked_by: Option<String>,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct Granted {
    pub authorization: AuthorizationShown,
}

#[derive(Clone, Debug, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct SetMode {
    pub authorization: String,
    pub mode: Mode,
    /// A narrower scope, when the change narrows it too.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub scope: Option<String>,
    /// The owner's release of a held row: its successor is not held.
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub release_hold: bool,
    pub reason: String,
}

/// A mode change is a replacement: the row is revoked and its successor made in one commit, with every row
/// delegated from it replaced to hang from the successor.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct ModeSet {
    /// The successor.
    pub authorization: AuthorizationShown,
    pub replaced: String,
    /// The successors of the rows delegated from it, their mode no more automatic than the new one.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub children: Vec<String>,
    /// Rows delegated from it whose scope fell outside the new scope, revoked with everything below them.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub revoked: Vec<String>,
}

#[derive(Clone, Debug, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct Revoke {
    pub authorization: String,
    pub reason: String,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct Revoked {
    /// The authorization and every one whose parent chain leads to it, revoked in one commit.
    pub revoked: Vec<String>,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum RequestKind {
    /// A claim on a role. Made by `crew.claim`, never by `authority.request`.
    Bind,
    /// A capability, scope or condition the role does not hold, or one call its rule sends to the owner.
    Grant,
    /// A mode change on one authorization.
    Mode,
    /// An action outside Marlotte, raised by its use: a merge, a paid session, a release.
    External,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum RequestState {
    Pending,
    Allowed,
    Declined,
    Withdrawn,
    Superseded,
    Expired,
}

#[derive(Clone, Debug, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct RequestAuthority {
    /// `grant` or `mode`. A claim is `crew.claim`'s, and an external request is raised by its use.
    pub kind: RequestKind,
    pub capability: String,
    pub scope: String,
    /// For `mode`: the mode asked for.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub mode: Option<Mode>,
    /// For `mode`: the authorization whose mode would change.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub authorization: Option<String>,
    /// What the owner is asked about, when it is one thing.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub subject: Option<Value>,
    /// Conditions proposed for the authorization, such as a budget.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub conditions: Option<Value>,
    pub reason: String,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct Requested {
    /// `rq_…`.
    pub request: String,
    /// `pending` while it waits for the owner; `allowed` when the role's own rule let it run.
    pub state: RequestState,
    /// The authorization it ran under, when it ran.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub authorization: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub rule: Option<Rule>,
    /// Why it waits, such as a merge fact that is missing or a consequential path.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub because: Vec<String>,
}

/// The owner's answer to a request.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum Answer {
    Allowed,
    Declined,
}

#[derive(Clone, Debug, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct Decide {
    pub request: String,
    pub answer: Answer,
    /// Allow exactly what was asked, once: a one-time authorization bound to the request's subject. Required for
    /// an `external` request and for any request with a subject. Without it an allowed `grant` request becomes a
    /// standing authorization.
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub once: bool,
    /// The head commit the owner was shown, for a request whose subject names one. A request whose subject has
    /// moved on is refused with `request_changed`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub head: Option<String>,
    /// For a standing authorization allowed from a `grant` request: the conditions the owner sets, such as a
    /// raised budget. The request's own are used when absent.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub conditions: Option<Value>,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct Decided {
    pub request: String,
    pub state: RequestState,
    /// The one-time authorization an allowed request gave.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub authorization: Option<String>,
}

#[derive(Clone, Debug, Default, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct History {
    /// Only this role, `cr_…`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub role: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub capability: Option<String>,
    /// Only entries at or after this time, RFC 3339.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub since: Option<String>,
    /// Entries after this one.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub cursor: Option<u64>,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct HistoryEntry {
    pub seq: u64,
    pub at: String,
    /// `granted`, `mode_set`, `revoked`, `used`, `refused`, `requested`, `decided`, `closed` or `ended`.
    pub kind: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub role: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub capability: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub authorization: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub request: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub receipt: Option<String>,
    /// `owner`, `engine` or `<role>@<epoch>`.
    pub by: String,
    pub data: Value,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct HistoryPage {
    pub entries: Vec<HistoryEntry>,
    /// The last entry's `seq`; pass it back for the next page.
    pub cursor: u64,
}

pub const AUTHORITY_USED: &str = "authority.used";
pub const AUTHORITY_REQUESTED: &str = "authority.requested";
pub const AUTHORITY_DECIDED: &str = "authority.decided";
pub const AUTHORITY_REQUEST_CLOSED: &str = "authority.request_closed";
pub const AUTHORITY_OUTCOME: &str = "authority.outcome";

/// The registry of known values (A-011 "Unknown values"). A write naming anything else is refused with
/// `bad_input`; a stored record holding anything else grants nothing.
pub const CAPABILITIES: [&str; 14] = [
    "voyage.read",
    "voyage.write",
    "voyage.close",
    "threads",
    "assignments.manage",
    "crew.bind",
    "crew.roles",
    "authority.delegate",
    "ship.settings",
    "app.settings",
    "external.merge",
    "external.paid_runs",
    "external.release",
    // The Ship's and each Voyage's narrative. Its operation arrives with the narratives store.
    "narrative.write",
];
/// Scope kinds, as `<kind>:<id>`, and the bare `app`.
pub const SCOPE_KINDS: [&str; 4] = ["ship", "voyage", "role", "app"];
/// Condition kinds, by capability: the top-level keys a capability's conditions may hold.
pub const CONDITION_KINDS: [(&str, &[&str]); 1] = [("external.paid_runs", &["provider", "account", "budget"])];
pub const BUDGET_PERIODS: [&str; 2] = ["month", "none"];
pub const OWNER_CHANNELS: [&str; 1] = ["file"];

/// The host's record of one external action, before it acts (A-011 "Uses and outcomes"). Recorded through the
/// Engine's host interface, never by the requesting role.
#[derive(Clone, Debug, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct UseExternal {
    /// The binding whose role acts.
    pub binding: String,
    pub capability: String,
    pub scope: String,
    /// What is acted on: a merge's `{ repository, pull_request, head }`, a paid session's
    /// `{ provider, account?, session }`, a release's `{ artifact }`.
    pub subject: Value,
    /// What the host gathered, with refs. For a merge: `head`, `base`, and `ci`, `reviews`, `findings`, `scope`,
    /// each `{ head, base, state: passed | failed, ref }`; `classification { head, base, declared: routine |
    /// consequential, reason }`; `paths`, each `{ path, renamed_from? }`; `labels`; and `consequential_findings`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub facts: Option<Value>,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct UseRecorded {
    /// `us_…`. The host acts only on a recorded use; a refused use has none.
    pub r#use: String,
    pub authorization: String,
    pub rule: Rule,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct OutcomeRecorded {
    pub seq: u64,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum OutcomeKind {
    Succeeded,
    Failed,
    /// Reconciled later, never requested again.
    Unknown,
}

#[derive(Clone, Debug, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct RecordOutcome {
    pub r#use: String,
    pub outcome: OutcomeKind,
    #[serde(default)]
    pub refs: Vec<Value>,
    /// The earlier `unknown` outcome this reconciles.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub reconciles: Option<u64>,
}

/// A paid session's usage as the provider reported it. `amount` absent is usage the host could not learn.
#[derive(Clone, Debug, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct RecordUsage {
    pub authorization: String,
    pub session: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub amount: Option<i64>,
    pub unit: String,
    pub source: String,
    /// Usage still missing when the host's poll for that turn completed.
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub late: bool,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct UsageRecorded {
    /// The counted total for the current period, against the root authorization.
    pub total: i64,
    pub limit: i64,
    /// The host holds the session's new turns.
    pub hold: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub request: Option<String>,
}

/// `authority.outcome`: the host recorded what an external action did.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct AuthorityOutcomeData {
    pub role: Ref,
    pub r#use: String,
    pub outcome: OutcomeKind,
    pub seq: u64,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub reconciles: Option<u64>,
}

/// `authority.used`: a call ran under a `notify` rule.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct AuthorityUsedData {
    pub role: Ref,
    pub authorization: String,
    pub capability: String,
    pub scope: String,
    pub op: String,
    pub receipt: String,
    pub rule: Rule,
    /// An external use's subject, facts and refs.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub subject: Option<Value>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub facts: Option<Value>,
}

/// `authority.requested`: a request waits for the owner.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct AuthorityRequestedData {
    pub role: Ref,
    pub request: String,
    pub kind: RequestKind,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub capability: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub scope: Option<String>,
}

/// `authority.decided`: the owner allowed or declined a request.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct AuthorityDecidedData {
    pub role: Ref,
    pub request: String,
    pub state: RequestState,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub authorization: Option<String>,
}

/// `authority.request_closed`: a request ended without a decision.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct AuthorityRequestClosedData {
    pub role: Ref,
    pub request: String,
    pub state: RequestState,
}

operation!(
    /// Gives a role an authorization. The owner, or a role whose `authority.delegate` allows it, within the
    /// delegation limits.
    AuthorityGrant, "authority.grant", 1, None, true, Grant, Granted
);
operation!(
    /// Changes an authorization's mode. Toward `automatic` is the owner's alone.
    AuthoritySetMode, "authority.set_mode", 1, None, true, SetMode, ModeSet
);
operation!(
    /// Revokes an authorization and, in the same commit, everything delegated from it.
    AuthorityRevoke, "authority.revoke", 1, None, true, Revoke, Revoked
);
operation!(
    /// A role asks for what its rules do not let it do, or records an external action's facts.
    AuthorityRequest, "authority.request", 1, None, true, RequestAuthority, Requested
);
operation!(
    /// The owner allows a request once, or declines it.
    AuthorityDecide, "authority.decide", 1, None, true, Decide, Decided
);
/// The owner's review of a role's held authorizations: every held row of the role is released, each by
/// replacement with a successor that isn't held, in one commit.
#[derive(Clone, Debug, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct ReleaseHold {
    /// The role, `cr_…`.
    pub role: String,
    pub reason: String,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct HoldReleased {
    /// The successors, in the order of the rows they replace.
    pub released: Vec<String>,
    /// The held rows they replace.
    pub replaced: Vec<String>,
}

operation!(
    /// The owner releases every held authorization of a role at once: the first-binding review.
    AuthorityReleaseHold, "authority.release_hold", 1, None, true, ReleaseHold, HoldReleased
);
operation!(
    /// Grants, mode changes, revocations, uses, refusals and requests, oldest first, by cursor.
    AuthorityHistory, "authority.history", 1, None, false, History, HistoryPage
);
operation!(
    /// The host records an external action before it acts: checks the authorization and consumes a one-time one.
    /// Until the host has a caller identity of its own, the owner records it, or the acting binding itself.
    AuthorityUse, "authority.use", 1, None, true, UseExternal, UseRecorded
);
operation!(
    /// The host records what an external action did. An `unknown` outcome is reconciled by a later one naming it.
    AuthorityOutcome, "authority.outcome", 1, None, true, RecordOutcome, OutcomeRecorded
);
operation!(
    /// The host records a paid session's usage. The owner's credential until the host has its own.
    AuthorityUsage, "authority.usage", 1, None, true, RecordUsage, UsageRecorded
);

/// Both filters narrow the authenticated audience. An observer can see only
/// existing public pending claim details, never escalations or codes.
#[derive(Clone, Debug, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct ListAuthorityRequests {
    pub ship: Option<String>,
    pub state: Option<RequestState>,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct RequestShown {
    pub request: String,
    pub ship: String,
    pub role: Ref,
    pub kind: RequestKind,
    /// Effective at the Engine clock. Expiry on read does not write a decision.
    pub state: RequestState,
    pub created_at: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub claim: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub session: Option<Value>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub code: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub capability: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub scope: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub mode: Option<Mode>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub authorization: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub rule: Option<Value>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub binding: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub epoch: Option<i64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub facts: Option<Value>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub conditions: Option<Value>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub subject: Option<Value>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub subject_digest: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub reason: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub not_after: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub decided_by: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub decided_at: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub receipt: Option<String>,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct RequestsShown {
    pub as_of: String,
    pub requests: Vec<RequestShown>,
}

operation!(
    /// Requests visible to this caller, oldest first. Only the owner sees a pending claim code.
    AuthorityRequests, "authority.requests", 1, None, false, ListAuthorityRequests, RequestsShown
);

#[derive(Clone, Debug, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct ListDone {
    /// Continue before this log position with the same filters. Newer uses cannot shift a page.
    pub cursor: Option<u64>,
    pub ship: Option<String>,
    /// Inclusive RFC 3339 lower bound on use time. Re-read outstanding external uses to reconcile them.
    pub since: Option<String>,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum ActivityState {
    Succeeded,
    Failed,
    AwaitingOutcome,
    Unknown,
}

/// A notify-mode use, identified by its receipt. An external use is not proof of success.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct DoneEntry {
    pub ship: String,
    pub at: String,
    pub role: Ref,
    pub op: String,
    pub capability: String,
    pub scope: String,
    pub receipt: String,
    pub state: ActivityState,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub external_use: Option<String>,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct DoneList {
    /// Absent at the end of the matching history.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub cursor: Option<u64>,
    pub as_of: String,
    pub entries: Vec<DoneEntry>,
}

operation!(
    /// Notify-mode uses for the owner or the caller's own role, with current outcomes.
    AuthorityDone, "authority.done", 1, None, false, ListDone, DoneList
);

#[derive(Clone, Debug, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct ListRoster {
    pub ship: Option<String>,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum RosterState {
    Unheld,
    WaitingForApproval,
    Listening,
    NotListening,
}

/// A standing rule, not a grant or a guarantee that an operation will be allowed.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct RosterRule {
    pub capability: String,
    pub scope: String,
    pub mode: Mode,
    pub held: bool,
    pub expired: bool,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct RosterEntry {
    pub role: Ref,
    pub name: String,
    pub ship: String,
    pub holder: Option<crate::RoleHolder>,
    pub state: RosterState,
    /// A replacement claim can coexist with a listening holder.
    pub waiting_for_approval: bool,
    pub listening: bool,
    pub since: Option<String>,
    pub last_reconnect_at: Option<String>,
    /// Hidden outside the owner and this role. Empty means no current standing rules.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub rules: Option<Vec<RosterRule>>,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct RosterList {
    pub as_of: String,
    pub roles: Vec<RosterEntry>,
}

operation!(
    /// Binding state, independently of assignment progress and harness activity.
    CrewRoster, "crew.roster", 1, None, false, ListRoster, RosterList
);

operation!(
    /// A-013 local pilot, owner only.
    AuthorityPreviewMessagingLimit, "authority.preview_messaging_limit", 1, None, false, serde_json::Value, serde_json::Value
);

operation!(
    /// A-013 local pilot, owner only.
    AuthorityLimitToMessaging, "authority.limit_to_messaging", 1, None, true, serde_json::Value, serde_json::Value
);
