//! Crew threads (crew-messaging plan §3.14): conversations between the owner and roles, scoped to a Ship or to a
//! Voyage of it, with per-party delivered and read states. Built only under `--cfg crew_messaging`.
//!
//! A party is `owner` or a role's id, `cr_…`. A role takes part through its live binding, so a replacement holder
//! inherits the role's threads and its unread messages. Messages are append-only.
use super::{Operation, Permission};
use crate::reports::Ref;
use crate::RefKind;
use schemars::JsonSchema;
use serde::{Deserialize, Serialize};

/// The owner's party name.
pub const OWNER_PARTY: &str = "owner";

/// Where a thread belongs, fixed when it opens: a Ship, or a Voyage of that Ship. A Voyage records no Ship, so a
/// Voyage-scoped thread names both.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct ThreadScope {
    pub ship: String,
    /// A Voyage that exists, such as `crew-messaging`. Absent for a Ship-scoped thread.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub voyage: Option<String>,
}

/// A role by its Ship and name.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct RoleName {
    pub ship: String,
    pub role: String,
}

/// Someone to open a thread with: a role, or `"owner"`.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(untagged)]
pub enum With {
    Role(RoleName),
    /// Only `"owner"`.
    Named(String),
}

#[derive(Clone, Debug, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct OpenThread {
    /// Everyone besides the caller, who always takes part.
    pub with: Vec<With>,
    /// One line, at most 200 characters.
    pub subject: String,
    pub scope: ThreadScope,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct Opened {
    /// `th_…`.
    pub thread: String,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "lowercase")]
pub enum MessageKind {
    Message,
    Request,
    Proposal,
}

impl MessageKind {
    pub fn as_str(self) -> &'static str {
        match self {
            MessageKind::Message => "message",
            MessageKind::Request => "request",
            MessageKind::Proposal => "proposal",
        }
    }
}

/// Evidence by reference, as `voyage.record` takes it, with a title to show.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct MessageRef {
    pub kind: RefKind,
    pub id: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub sha256: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub title: Option<String>,
}

#[derive(Clone, Debug, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct PostMessage {
    pub thread: String,
    pub kind: MessageKind,
    /// Text, 1 to 4096 bytes.
    pub body: String,
    /// At most 32.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub refs: Vec<MessageRef>,
    /// A message in the same thread this answers.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub reply_to: Option<String>,
    /// The caller's own earlier message in the same thread this corrects.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub corrects: Option<String>,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct Posted {
    /// `ms_…`.
    pub message: String,
    pub seq: u64,
}

#[derive(Clone, Debug, Default, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct ListThreads {
    /// Only threads with a message the caller has not marked read.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub unread: Option<bool>,
    /// Only threads with this scope: a Ship's own threads, or a Voyage's.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub scope: Option<ThreadScope>,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct Threads {
    /// The caller's threads, most recent activity first.
    pub threads: Vec<ThreadShown>,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct ThreadShown {
    pub thread: String,
    pub subject: String,
    pub scope: ThreadScope,
    pub participants: Vec<Participant>,
    /// RFC 3339.
    pub opened_at: String,
    /// RFC 3339; absent before the first message.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub last_message_at: Option<String>,
    /// Messages to the caller it has not marked read.
    pub unread: u64,
    /// Who sent those, as parties, in the order of their first unread message.
    pub unread_from: Vec<String>,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct Participant {
    /// `owner` or `cr_…`.
    pub party: String,
    /// The role, `{ kind: "role", id, title }`; absent for the owner.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub role: Option<Ref>,
}

#[derive(Clone, Debug, Default, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct ReadThread {
    pub thread: String,
    /// Only messages after this seq.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub after: Option<u64>,
    /// At most this many, 1 to 500; 100 when left out.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub limit: Option<u32>,
    /// Only the caller's own message posted with this idempotency key: after an unknown outcome, look it up here
    /// and resend with the same key, never a new one.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub key: Option<String>,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct ThreadMessages {
    pub thread: String,
    pub messages: Vec<MessageShown>,
    /// The seq to pass as `after` for more; absent at the end.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub next_after: Option<u64>,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct MessageShown {
    pub message: String,
    pub seq: u64,
    /// `owner` or `cr_…`.
    pub from: String,
    /// For a role, the binding and epoch that sent it.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub from_binding: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub from_epoch: Option<u32>,
    pub kind: MessageKind,
    pub body: String,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub refs: Vec<MessageRef>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub reply_to: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub corrects: Option<String>,
    /// RFC 3339.
    pub posted_at: String,
    /// One per recipient party.
    pub states: Vec<MessageState>,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct MessageState {
    pub party: String,
    /// RFC 3339: when the party's credential first fetched it.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub delivered_at: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub delivered_binding: Option<String>,
    /// RFC 3339: when the party marked it read.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub read_at: Option<String>,
}

#[derive(Clone, Debug, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct MarkRead {
    pub thread: String,
    /// A message in the thread: it and every message to the caller before it are marked read.
    pub through: String,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct MarkedRead {
    /// The seq every message to the caller is read through, after this call; 0 when none is.
    pub read_through: u64,
    /// False when `through` was at or before what was already read: read never goes backwards.
    pub moved: bool,
}

/// `thread.opened` data.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct ThreadOpenedData {
    pub thread: String,
    pub subject: String,
    /// Every participant, the opener included.
    pub with: Vec<String>,
}

/// `thread.posted` data: a doorbell, never the body.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct ThreadPostedData {
    pub thread: String,
    pub message: String,
    pub seq: u64,
    pub kind: MessageKind,
    pub from: String,
    /// Every other participant.
    pub to: Vec<String>,
}

/// `crew.listening` data.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct ListeningData {
    pub role: Ref,
    pub binding: String,
    pub listening: bool,
}

pub const THREAD_OPENED: &str = "thread.opened";
pub const THREAD_POSTED: &str = "thread.posted";
pub const CREW_LISTENING: &str = "crew.listening";

operation!(
    /// Opens a thread with roles or the owner. A role opens only with the owner or roles of its own Ship.
    ThreadsOpen, "threads.open", 1, Some(Permission::ThreadsWrite), true, OpenThread, Opened
);
operation!(
    /// Posts a message to a thread the caller is in. Needs an idempotency key.
    ThreadsPost, "threads.post", 1, Some(Permission::ThreadsWrite), true, PostMessage, Posted
);
operation!(
    /// The caller's threads, with unread counts.
    ThreadsList, "threads.list", 1, Some(Permission::ThreadsRead), false, ListThreads, Threads
);
operation!(
    /// A thread's messages with their states. Records them delivered to the caller the first time.
    ThreadsRead, "threads.read", 1, Some(Permission::ThreadsRead), false, ReadThread, ThreadMessages
);
operation!(
    /// Marks the caller's messages in a thread read, through one message. Never goes backwards.
    ThreadsMarkRead, "threads.mark_read", 1, Some(Permission::ThreadsRead), false, MarkRead, MarkedRead
);

operation!(
    /// A-013 local pilot, owner only.
    ThreadsPostToHolder, "threads.post_to_holder", 1, Some(Permission::ThreadsWrite), true, serde_json::Value, Posted
);
