//! The wire types of Marlotte's Engine, with no I/O: calls, replies, receipts and errors; callers and
//! their grants; the event envelope and `subscription.gap`; and every operation's name, version,
//! permission and typed input and result. The CLI, the app and Pocket link this crate; the store
//! and `dispatch` live in `marlotte-engine`. The design is `docs/fleet/api.md`.

#[allow(unexpected_cfgs)]
mod caller;
mod events;
mod narrative;
#[allow(unexpected_cfgs)]
mod ops;
#[allow(unexpected_cfgs)]
mod protocol;
mod reports;
mod settings;
#[allow(unexpected_cfgs)]
mod voyage;

pub use caller::{
    parse_caller_header, BadCallerHeader, Caller, CallerKind, Grants, Permission, Via, CALLER_HEADER,
};
pub use events::{
    ControlMessage, Cursor, Event, EventsPage, EventsSince, EngineState, Gap, ReportCounts,
    ReportCreatedData, ReportExpiredData, ReportPrunedData, REPORT_CREATED, REPORT_EXPIRED,
    REPORT_PRUNED, SETTINGS_CHANGED,
};
pub use narrative::{
    LatestNarrative, Narrative, NarrativeLatest, NarrativeRecordedData, NextStep, RecordNarrative, Stale, LINE_MAX_CHARS,
    NARRATIVE_RECORDED, TITLE_MAX_CHARS,
};
pub use ops::*;
pub use protocol::{Call, ErrorCode, EngineError, Receipt, Reply};
pub use reports::{
    Attachment, AttachmentKind, Build, CreateReport, Created, ExpiredReport, ImageType, ListReports,
    Part, Pruned, Ref, Report, ReportList, ReportRow, ReportShown, Screenshot, ShowReport,
    VoyageInView, MAX_ATTACHMENT_BYTES, SUMMARY_MAX_CHARS,
};
pub use settings::{
    SetSetting, Setting, SettingChanged, SettingSpec, Settings, ATTACHMENTS_MAX_BYTES,
    REPORT_MAX_AGE_DAYS, SETTINGS,
};
pub use voyage::{
    AcceptanceBody, AssignmentBody, Body, Brief, BriefAssignment, BriefCheck, BriefDecision, BriefHandback,
    BriefHandoff, BriefPlan, BriefReturn, BriefVoyage, DecisionBody, DecisionStatus, Entry, EntryKind, EntryPage,
    EvidenceRef, HandbackBody, HandoffBody, Holder, Level, ListEntries, ListVoyages, Omitted, PlanBody,
    PlanStep, BriefV3, BriefUnderway, UnderwayState, RecordEntry, Recorded, RefKind, ReturnBody, StepStatus, WithoutReturn, Trust, VerificationBody, VoyageBody, VoyageList,
    VoyageRecordedData, VoyageStatus, VoyageSummary, BRIEF_MAX_BYTES, ENTRY_MAX_BYTES, HANDOFF_MAX_BYTES,
    VOYAGE_RECORDED,
};
pub mod qualified;

#[doc(hidden)]
pub mod interaction;
