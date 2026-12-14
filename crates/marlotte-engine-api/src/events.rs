//! The event envelope, cursors, and the `subscription.gap` control message.

use std::borrow::Cow;
use std::fmt;

use schemars::{json_schema, JsonSchema, Schema, SchemaGenerator};
use serde::{Deserialize, Deserializer, Serialize, Serializer};
use serde_json::Value;

use crate::caller::Caller;
use crate::reports::{AttachmentKind, Build, Ref};

/// The event types Engine emits now. `settings.changed` carries [`crate::SettingChanged`].
pub const REPORT_CREATED: &str = "report.created";
pub const REPORT_PRUNED: &str = "report.pruned";
pub const REPORT_EXPIRED: &str = "report.expired";
pub const SETTINGS_CHANGED: &str = "settings.changed";

/// `report.created` data.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct ReportCreatedData {
    pub report: u64,
    /// Null for a report sent with no build.
    pub build: Option<Build>,
    pub sent_by: Caller,
    /// The note's first line, at most [`crate::SUMMARY_MAX_CHARS`] characters.
    pub summary: Option<String>,
    /// Whether the report has a screenshot. Events saved before this field existed read as false.
    #[serde(default)]
    pub has_screenshot: bool,
}

/// `report.pruned` data.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct ReportPrunedData {
    pub report: u64,
    pub attachments: Vec<AttachmentKind>,
    pub note: String,
}

/// `report.expired` data.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct ReportExpiredData {
    pub report: u64,
    pub note: String,
}

/// A place in the event log. Clients store it and send it back; they never parse or compare it.
/// The Engine and the daemon compare cursors to order events.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub struct Cursor(u64);

impl Cursor {
    /// The cursor before every event.
    pub const START: Cursor = Cursor(0);

    pub fn parse(s: &str) -> Option<Self> {
        let hex = s.strip_prefix("c_")?;
        if hex.len() != 16 || !hex.bytes().all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b)) {
            return None;
        }
        u64::from_str_radix(hex, 16).ok().map(Cursor)
    }

    /// For Engine's store: the cursor of the event with this sequence number.
    #[doc(hidden)]
    pub fn from_seq(seq: u64) -> Self {
        Cursor(seq)
    }

    /// For Engine's store: the sequence number this cursor stands after.
    #[doc(hidden)]
    pub fn seq(self) -> u64 {
        self.0
    }
}

impl fmt::Display for Cursor {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "c_{:016x}", self.0)
    }
}

impl Serialize for Cursor {
    fn serialize<S: Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        serializer.collect_str(self)
    }
}

impl<'de> Deserialize<'de> for Cursor {
    fn deserialize<D: Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        let s = Cow::<str>::deserialize(deserializer)?;
        Cursor::parse(&s).ok_or_else(|| serde::de::Error::custom("not an Engine cursor"))
    }
}

impl JsonSchema for Cursor {
    fn schema_name() -> Cow<'static, str> {
        "Cursor".into()
    }

    fn json_schema(_: &mut SchemaGenerator) -> Schema {
        json_schema!({ "type": "string", "description": "Opaque. Store it and send it back." })
    }
}

/// One change the Engine made. Envelope fields never sit beside `data`.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct Event {
    /// `ev_…`, the same on every replay.
    pub id: String,
    pub cursor: Cursor,
    /// RFC 3339, UTC.
    pub at: String,
    /// A singular noun and a past verb, such as `report.created`.
    #[serde(rename = "type")]
    pub kind: String,
    /// The version of this type's `data`.
    pub v: u32,
    /// The Voyage it belongs to, or null.
    pub voyage: Option<Ref>,
    pub data: Value,
}

/// `events.since` input.
#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct EventsSince {
    /// Leave out to start at the oldest event kept.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub cursor: Option<Cursor>,
    /// At most this many events; default 500, at most 5000.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub limit: Option<u32>,
}

impl EventsSince {
    pub const DEFAULT_LIMIT: u32 = 500;
    pub const MAX_LIMIT: u32 = 5000;
}

/// `events.since` result, and a page of the WebSocket's replay.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct EventsPage {
    pub events: Vec<Event>,
    /// Send this back for the next page. It is the cursor sent when there was nothing new.
    pub next_cursor: Cursor,
    /// Present when retention removed events after the cursor sent.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub gap: Option<Gap>,
}

/// Events after `missed_from` were removed by retention; the page continues from `resume_cursor`.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct Gap {
    pub missed_from: Cursor,
    pub resume_cursor: Cursor,
    /// The current state of what the subscription covers.
    pub state: EngineState,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[schemars(rename = "FleetState")]
pub struct EngineState {
    pub reports: ReportCounts,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct ReportCounts {
    /// The newest report number issued, kept or removed; null before the first.
    pub latest: Option<u64>,
    /// Reports kept, not counting removed ones.
    pub count: u64,
}

/// A WebSocket message that is not an event. It has no `id` and is never replayed.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(tag = "type", content = "data")]
pub enum ControlMessage {
    #[serde(rename = "subscription.gap")]
    Gap(Gap),
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn cursor_reads_back_what_it_writes() {
        let cursor = Cursor::from_seq(31);
        assert_eq!(cursor.to_string(), "c_000000000000001f");
        assert_eq!(Cursor::parse("c_000000000000001f"), Some(cursor));
        assert_eq!(Cursor::parse("c_1f"), None);
        assert_eq!(Cursor::parse("c_000000000000001F"), None);
        assert_eq!(Cursor::parse("x_000000000000001f"), None);
    }

    #[test]
    fn gap_message_has_the_spec_shape() {
        let gap = ControlMessage::Gap(Gap {
            missed_from: Cursor::from_seq(1),
            resume_cursor: Cursor::from_seq(9),
            state: EngineState {
                reports: ReportCounts { latest: Some(142), count: 97 },
            },
        });
        assert_eq!(
            serde_json::to_value(gap).unwrap(),
            serde_json::json!({
                "type": "subscription.gap",
                "data": {
                    "missed_from": "c_0000000000000001",
                    "resume_cursor": "c_0000000000000009",
                    "state": { "reports": { "latest": 142, "count": 97 } }
                }
            })
        );
    }
}
