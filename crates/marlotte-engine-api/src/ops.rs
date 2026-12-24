//! The operation catalogue: each operation's name, version, permission, and typed input and result.

use schemars::{JsonSchema, Schema};
use serde::de::DeserializeOwned;
use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::caller::Permission;
use crate::events::{Cursor, EventsPage, EventsSince, ReportCounts};
use crate::narrative::{LatestNarrative, NarrativeLatest, RecordNarrative};
use crate::reports::{Created, CreateReport, ListReports, ReportList, ReportShown, ShowReport};
use crate::settings::{SetSetting, SettingChanged, Settings};
use crate::voyage::{
    Brief, BriefV3, BriefVoyage, EntryPage, ListEntries, ListVoyages, RecordEntry, RecordEntryV1, Recorded, VoyageList,
    WithoutReturn,
};

/// One operation at one version. Engine's `dispatch` serves each, and the CLI and agent tools are
/// built from [`catalogue`].
pub trait Operation {
    const NAME: &'static str;
    const V: u32;
    /// `None` when any caller may run it.
    const PERMISSION: Option<Permission>;
    /// Whether it changes anything, so an `idempotency_key` applies.
    const MUTATING: bool;
    type Input: Serialize + DeserializeOwned + JsonSchema + 'static;
    type Output: Serialize + DeserializeOwned + JsonSchema + 'static;
}

macro_rules! operation {
    ($(#[$doc:meta])* $ty:ident, $name:literal, $v:literal, $perm:expr, $mutating:literal, $input:ty, $output:ty) => {
        $(#[$doc])*
        #[derive(Clone, Copy, Debug)]
        pub struct $ty;

        impl Operation for $ty {
            const NAME: &'static str = $name;
            const V: u32 = $v;
            const PERMISSION: Option<Permission> = $perm;
            const MUTATING: bool = $mutating;
            type Input = $input;
            type Output = $output;
        }
    };
}

operation!(
    /// Every operation with its schemas.
    CatalogueList, "catalogue.list", 1, None, false, NoInput, Catalogue
);
operation!(
    /// Version, home, uptime, report count, store size, current cursor.
    EngineStatusOp, "fleet.status", 1, None, false, NoInput, EngineStatus
);
operation!(
    /// Saves a report and returns its number.
    ReportsCreate, "reports.create", 1, Some(Permission::ReportsWrite), true, CreateReport, Created
);
operation!(
    /// Reports newest first, one line each.
    ReportsList, "reports.list", 1, Some(Permission::ReportsRead), false, ListReports, ReportList
);
operation!(
    /// One report in full, or the note left when it was removed.
    ReportsShow, "reports.show", 1, Some(Permission::ReportsRead), false, ShowReport, ReportShown
);
operation!(
    /// Events after a cursor, in order.
    EventsSinceOp, "events.since", 1, Some(Permission::EventsRead), false, EventsSince, EventsPage
);
operation!(
    /// The Engine's settings and their defaults.
    SettingsGet, "settings.get", 1, Some(Permission::SettingsRead), false, NoInput, Settings
);
operation!(
    /// Changes one setting.
    SettingsSet, "settings.set", 1, Some(Permission::SettingsWrite), true, SetSetting, SettingChanged
);
operation!(
    /// Appends one entry to a Voyage's journal. Needs an idempotency key. Version 1 refuses a `return`.
    VoyageRecord, "voyage.record", 1, Some(Permission::VoyageWrite), true, RecordEntryV1, Recorded
);
operation!(
    /// Appends one entry to a Voyage's journal, `return` included. Needs an idempotency key.
    VoyageRecordV2, "voyage.record", 2, Some(Permission::VoyageWrite), true, RecordEntry, Recorded
);
operation!(
    /// What a session starting on a Voyage needs, at most 8 KB. Its `last_kind` is never `return`.
    VoyageBrief, "voyage.brief", 1, Some(Permission::VoyageRead), false, BriefVoyage, WithoutReturn<Brief>
);
operation!(
    /// What a session starting on a Voyage needs, at most 8 KB. Its `last_kind` may be `return`.
    VoyageBriefV2, "voyage.brief", 2, Some(Permission::VoyageRead), false, BriefVoyage, Brief
);
operation!(
    /// Version 2's brief and what is underway: one row per open assignment, with its state and since when.
    VoyageBriefV3, "voyage.brief", 3, Some(Permission::VoyageRead), false, BriefVoyage, BriefV3
);
operation!(
    /// Voyages with their title, status and lowest level.
    VoyageListOp, "voyage.list", 1, Some(Permission::VoyageRead), false, ListVoyages, VoyageList
);
operation!(
    /// A Voyage's entries in order, paged, leaving out each `return`, a kind version 1 does not know.
    VoyageEntries, "voyage.entries", 1, Some(Permission::VoyageRead), false, WithoutReturn<ListEntries>,
    WithoutReturn<EntryPage>
);
operation!(
    /// A Voyage's entries in order, paged, every kind included.
    VoyageEntriesV2, "voyage.entries", 2, Some(Permission::VoyageRead), false, ListEntries, EntryPage
);
operation!(
    /// Records First mate's narrative about the Ship or one Voyage. Needs an idempotency key.
    NarrativesRecord, "narratives.record", 1, Some(Permission::NarrativeWrite), true, RecordNarrative, Recorded
);
operation!(
    /// A subject's newest narrative and the first journal entry that outdates it.
    NarrativesLatest, "narratives.latest", 1, Some(Permission::VoyageRead), false, LatestNarrative, NarrativeLatest
);

#[cfg(voyage_offline)]
pub mod crew;
/// Crew registration, built only under `--cfg crew_messaging` (crew-messaging plan §3.13).
#[cfg(crew_messaging)]
mod registry;
#[cfg(crew_messaging)]
pub use registry::*;
/// Crew threads, built only under `--cfg crew_messaging` (crew-messaging plan §3.14).
#[cfg(crew_messaging)]
mod threads;
#[cfg(crew_messaging)]
mod authority;
#[cfg(crew_messaging)]
pub use authority::*;
#[cfg(crew_messaging)]
pub use threads::*;
#[cfg(crew_messaging)]
mod pages;
#[cfg(crew_messaging)]
pub use pages::*;
#[cfg(crew_messaging)]
mod places;
#[cfg(crew_messaging)]
pub use places::*;
#[cfg(crew_messaging)]
mod decisions;
#[cfg(crew_messaging)]
pub use decisions::*;
#[cfg(crew_messaging)]
mod rules;
#[cfg(crew_messaging)]
pub use rules::*;
/// The credential headers, re-exported here so their `cfg` sits where unknown cfgs are allowed.
#[cfg(crew_messaging)]
pub use crate::caller::{Credential, BINDING_HEADER, OWNER_HEADER};

/// The input of an operation that takes none: `{}`, or left out.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct NoInput {}

/// One catalogue entry, as `catalogue.list` returns it.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct OpInfo {
    pub name: String,
    pub v: u32,
    pub permission: Option<Permission>,
    pub mutating: bool,
    pub input_schema: Value,
    pub result_schema: Value,
}

impl OpInfo {
    pub fn of<O: Operation>() -> Self {
        Self {
            name: O::NAME.to_owned(),
            v: O::V,
            permission: O::PERMISSION,
            mutating: O::MUTATING,
            input_schema: schema_value(schemars::schema_for!(O::Input)),
            result_schema: schema_value(schemars::schema_for!(O::Output)),
        }
    }
}

fn schema_value(schema: Schema) -> Value {
    schema.to_value()
}

/// `catalogue.list` result.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct Catalogue {
    pub operations: Vec<OpInfo>,
}

/// Every operation Engine serves, in the spec's order.
pub fn catalogue() -> Catalogue {
    Catalogue {
        operations: vec![
            OpInfo::of::<CatalogueList>(),
            OpInfo::of::<EngineStatusOp>(),
            OpInfo::of::<ReportsCreate>(),
            OpInfo::of::<ReportsList>(),
            OpInfo::of::<ReportsShow>(),
            // At schema 11, not approved for real data, as are the Pages' version 3 and the looks below.
            #[cfg(crew_messaging)]
            OpInfo::of::<ReportsListV2>(),
            #[cfg(crew_messaging)]
            OpInfo::of::<ReportsShowV2>(),
            #[cfg(crew_messaging)]
            OpInfo::of::<ReportsResolve>(),
            OpInfo::of::<EventsSinceOp>(),
            OpInfo::of::<SettingsGet>(),
            OpInfo::of::<SettingsSet>(),
            OpInfo::of::<VoyageRecord>(),
            OpInfo::of::<VoyageRecordV2>(),
            OpInfo::of::<VoyageBrief>(),
            OpInfo::of::<VoyageBriefV2>(),
            OpInfo::of::<VoyageBriefV3>(),
            OpInfo::of::<VoyageListOp>(),
            OpInfo::of::<VoyageEntries>(),
            OpInfo::of::<VoyageEntriesV2>(),
            // First mate's narratives: crew build only until the pilot is promoted (schema 6).
            #[cfg(crew_messaging)]
            OpInfo::of::<NarrativesRecord>(),
            #[cfg(crew_messaging)]
            OpInfo::of::<NarrativesLatest>(),
            #[cfg(voyage_offline)]
            OpInfo::of::<crew::List>(),
            #[cfg(voyage_offline)]
            OpInfo::of::<crew::Set>(),
            #[cfg(voyage_offline)]
            OpInfo::of::<crew::Send>(),
            #[cfg(voyage_offline)]
            OpInfo::of::<crew::Read>(),
            #[cfg(voyage_offline)]
            OpInfo::of::<crew::Note>(),
            #[cfg(voyage_offline)]
            OpInfo::of::<crew::Ack>(),
            #[cfg(voyage_offline)]
            OpInfo::of::<crew::Presence>(),
            #[cfg(voyage_offline)]
            OpInfo::of::<crew::Leave>(),
            #[cfg(voyage_offline)]
            OpInfo::of::<crew::DeliveryStatus>(),
            #[cfg(voyage_offline)]
            OpInfo::of::<crew::Wake>(),
            #[cfg(voyage_offline)]
            OpInfo::of::<crew::Wakes>(),
            #[cfg(voyage_offline)]
            OpInfo::of::<crew::TakeWake>(),
            #[cfg(crew_messaging)]
            OpInfo::of::<CrewRoles>(),
            #[cfg(crew_messaging)]
            OpInfo::of::<CrewRegister>(),
            #[cfg(crew_messaging)]
            OpInfo::of::<CrewClaim>(),
            #[cfg(crew_messaging)]
            OpInfo::of::<CrewClaimHosted>(),
            #[cfg(crew_messaging)]
            OpInfo::of::<CrewLookupHosted>(),
            #[cfg(crew_messaging)]
            OpInfo::of::<CrewWithdrawHosted>(),
            #[cfg(crew_messaging)]
            OpInfo::of::<CrewBind>(),
            #[cfg(crew_messaging)]
            OpInfo::of::<CrewRelease>(),
            #[cfg(crew_messaging)]
            OpInfo::of::<CrewStructure>(),
            #[cfg(crew_messaging)]
            OpInfo::of::<CrewSetStructure>(),
            #[cfg(crew_messaging)]
            OpInfo::of::<ThreadsOpen>(),
            #[cfg(crew_messaging)]
            OpInfo::of::<ThreadsPost>(),
            #[cfg(crew_messaging)]
            OpInfo::of::<AuthorityPreviewMessagingLimit>(),
            #[cfg(crew_messaging)]
            OpInfo::of::<AuthorityLimitToMessaging>(),
            #[cfg(crew_messaging)]
            OpInfo::of::<ThreadsPostToHolder>(),
            #[cfg(crew_messaging)]
            OpInfo::of::<ThreadsList>(),
            #[cfg(crew_messaging)]
            OpInfo::of::<ThreadsRead>(),
            #[cfg(crew_messaging)]
            OpInfo::of::<ThreadsMarkRead>(),
            #[cfg(crew_messaging)]
            OpInfo::of::<AuthorityGrant>(),
            #[cfg(crew_messaging)]
            OpInfo::of::<AuthoritySetMode>(),
            #[cfg(crew_messaging)]
            OpInfo::of::<AuthorityRevoke>(),
            #[cfg(crew_messaging)]
            OpInfo::of::<AuthorityRequest>(),
            #[cfg(crew_messaging)]
            OpInfo::of::<AuthorityDecide>(),
            #[cfg(crew_messaging)]
            OpInfo::of::<AuthorityReleaseHold>(),
            #[cfg(crew_messaging)]
            OpInfo::of::<AuthorityHistory>(),
            #[cfg(crew_messaging)]
            OpInfo::of::<AuthorityRequests>(),
            #[cfg(crew_messaging)]
            OpInfo::of::<AuthorityDone>(),
            #[cfg(crew_messaging)]
            OpInfo::of::<CrewRoster>(),
            #[cfg(crew_messaging)]
            OpInfo::of::<AuthorityUse>(),
            #[cfg(crew_messaging)]
            OpInfo::of::<AuthorityOutcome>(),
            #[cfg(crew_messaging)]
            OpInfo::of::<AuthorityUsage>(),
            // The Ship's Pages: crew build only, not approved for real data (schema 9).
            #[cfg(crew_messaging)]
            OpInfo::of::<PagesRead>(),
            #[cfg(crew_messaging)]
            OpInfo::of::<PagesReadV2>(),
            #[cfg(crew_messaging)]
            OpInfo::of::<PagesSave>(),
            #[cfg(crew_messaging)]
            OpInfo::of::<PagesList>(),
            #[cfg(crew_messaging)]
            OpInfo::of::<PagesListV2>(),
            #[cfg(crew_messaging)]
            OpInfo::of::<PagesReadV3>(),
            #[cfg(crew_messaging)]
            OpInfo::of::<PagesListV3>(),
            #[cfg(crew_messaging)]
            OpInfo::of::<PagesArrange>(),
            #[cfg(crew_messaging)]
            OpInfo::of::<LooksSet>(),
            #[cfg(crew_messaging)]
            OpInfo::of::<LooksList>(),
            #[cfg(crew_messaging)]
            OpInfo::of::<LayoutsSet>(),
            #[cfg(crew_messaging)]
            OpInfo::of::<LayoutsList>(),
            // What a Ship has decided, and its rules: crew build only, not approved for real data (schema 10).
            #[cfg(crew_messaging)]
            OpInfo::of::<DecisionsSave>(),
            #[cfg(crew_messaging)]
            OpInfo::of::<DecisionsConfirm>(),
            #[cfg(crew_messaging)]
            OpInfo::of::<DecisionsDraft>(),
            #[cfg(crew_messaging)]
            OpInfo::of::<DecisionsList>(),
            #[cfg(crew_messaging)]
            OpInfo::of::<DecisionsRead>(),
            #[cfg(crew_messaging)]
            OpInfo::of::<DecisionsDrafts>(),
            #[cfg(crew_messaging)]
            OpInfo::of::<RulesSave>(),
            #[cfg(crew_messaging)]
            OpInfo::of::<RulesList>(),
            #[cfg(crew_messaging)]
            OpInfo::of::<RulesPlan>(),
            #[cfg(crew_messaging)]
            OpInfo::of::<RulesSubmit>(),
            #[cfg(crew_messaging)]
            OpInfo::of::<RulesAnswer>(),
            #[cfg(crew_messaging)]
            OpInfo::of::<RulesReady>(),
        ],
    }
}

/// `fleet.status` result.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[schemars(rename = "FleetStatus")]
pub struct EngineStatus {
    /// The Engine library's version.
    pub version: String,
    pub home: String,
    /// The process id of the running Engine, so an updater can stop the one that runs.
    pub pid: u32,
    /// Since this Engine opened its store.
    pub uptime_ms: u64,
    pub reports: ReportCounts,
    /// Screenshots and logs kept, not counting pruned ones.
    pub attachment_bytes: u64,
    /// `fleet.sqlite` and its write-ahead log.
    pub database_bytes: u64,
    /// The cursor of the newest event.
    pub cursor: Cursor,
    /// Which build of `marlotte-fleetd` answers. Identifies the build, not this Engine: two Engines of one build share
    /// it. Absent from an Engine older than this field.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub build: Option<EngineBuild>,
    /// The sha256 of the running `marlotte-fleetd`, in hex, so a client can tell whether the binary it would start is
    /// the one that runs. Absent from an older Engine, or when the Engine could not read its own binary.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub fleetd_sha256: Option<String>,
    /// The store's schema version, `fleet.sqlite`'s `user_version`. Absent from an older Engine.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub schema: Option<u32>,
}

/// The build a running `marlotte-fleetd` came from: its bundle's `build.json`, else the commit it was compiled at.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct EngineBuild {
    /// The build number, such as `142`; `dev` outside an app bundle.
    pub build: String,
    /// The release channel, such as `nightly`; `dev` outside an app bundle.
    pub channel: String,
    /// The commit it was built from; `dev` when that is not known.
    pub commit: String,
}
