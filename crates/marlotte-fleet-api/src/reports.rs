//! `reports.create`, `reports.list` and `reports.show`: their inputs and results.

use schemars::JsonSchema;
use serde::{Deserialize, Serialize};

use crate::caller::Caller;

/// Largest attachment Fleet keeps, after base64 decoding: 25 MB.
pub const MAX_ATTACHMENT_BYTES: u64 = 25 * 1024 * 1024;

/// The Marlotte that sent a report.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct Build {
    pub version: String,
    pub channel: String,
    pub commit: String,
}

/// The part the Report key was pressed on.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct Part {
    pub id: String,
    pub file: String,
    pub line: u32,
}

/// The Voyage in view when the report was sent.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct VoyageInView {
    pub id: String,
    pub title: String,
}

/// A reference to anything: a client draws `title`, or kind and id without one.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct Ref {
    pub kind: String,
    pub id: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub title: Option<String>,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub enum ImageType {
    #[serde(rename = "image/png")]
    Png,
    #[serde(rename = "image/jpeg")]
    Jpeg,
}

impl ImageType {
    pub fn as_str(self) -> &'static str {
        match self {
            ImageType::Png => "image/png",
            ImageType::Jpeg => "image/jpeg",
        }
    }
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct Screenshot {
    pub media_type: ImageType,
    /// Base64 (standard alphabet, padded) PNG or JPEG bytes.
    pub data: String,
}

/// `reports.create` input.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct CreateReport {
    /// What the person wrote.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub note: Option<String>,
    pub build: Build,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub part: Option<Part>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub voyage: Option<VoyageInView>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub screenshot: Option<Screenshot>,
    /// Recent wire events, JSON lines as text.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub wire_events: Option<String>,
    /// Fleet log lines as text.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub fleet_log: Option<String>,
    /// Other project context the person chose to attach.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub attached: Vec<Ref>,
}

/// `reports.create` result.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct Created {
    pub report: u64,
    /// "Saved as report N in Marlotte's Fleet.", shown in the app's Feedback footer.
    pub message: String,
}

/// `reports.list` input.
#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct ListReports {
    /// At most this many rows; default 50, at most 1000.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub limit: Option<u32>,
    /// Only reports numbered below this, for paging.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub before: Option<u64>,
    /// Only reports from builds on this channel.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub channel: Option<String>,
}

impl ListReports {
    pub const DEFAULT_LIMIT: u32 = 50;
    pub const MAX_LIMIT: u32 = 1000;
}

/// `reports.list` result, newest first.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct ReportList {
    pub reports: Vec<ReportRow>,
}

/// One line of `reports.list`. A removed report has only `report`, `created_at` and `expired`.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct ReportRow {
    pub report: u64,
    pub created_at: String,
    pub channel: Option<String>,
    pub version: Option<String>,
    pub sent_by: Option<Caller>,
    /// The note's first line.
    pub summary: Option<String>,
    pub has_screenshot: bool,
    pub expired: bool,
}

/// `reports.show` input.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct ShowReport {
    pub report: u64,
}

/// `reports.show` result: the report in full, or the note left when it was removed.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(untagged)]
pub enum ReportShown {
    Kept(Box<Report>),
    Expired(ExpiredReport),
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct Report {
    pub report: u64,
    pub created_at: String,
    pub note: Option<String>,
    pub build: Build,
    pub part: Option<Part>,
    pub voyage: Option<VoyageInView>,
    pub attached: Vec<Ref>,
    pub sent_by: Caller,
    pub attachments: Vec<Attachment>,
    /// Always false here.
    pub expired: bool,
}

/// What is left of a report retention removed.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct ExpiredReport {
    pub report: u64,
    pub created_at: String,
    pub expired_at: String,
    /// Always true here.
    pub expired: bool,
    /// Such as "Report 142 was removed on 10 Mar 2027 because it was older than 90 days."
    pub note: String,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum AttachmentKind {
    Screenshot,
    WireEvents,
    FleetLog,
}

impl AttachmentKind {
    pub const ALL: [AttachmentKind; 3] = [
        AttachmentKind::Screenshot,
        AttachmentKind::WireEvents,
        AttachmentKind::FleetLog,
    ];

    pub fn as_str(self) -> &'static str {
        match self {
            AttachmentKind::Screenshot => "screenshot",
            AttachmentKind::WireEvents => "wire_events",
            AttachmentKind::FleetLog => "fleet_log",
        }
    }

    pub fn parse(s: &str) -> Option<Self> {
        Self::ALL.into_iter().find(|kind| kind.as_str() == s)
    }
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct Attachment {
    pub kind: AttachmentKind,
    pub media_type: String,
    pub bytes: u64,
    /// Readable on this Mac while `pruned` is null.
    pub path: String,
    pub pruned: Option<Pruned>,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct Pruned {
    pub at: String,
    /// Such as "Removed on 10 Mar 2027 to keep reports under 2 GB."
    pub note: String,
}
