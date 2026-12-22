//! Private offline coordination. Membership and messages confer no grants.
use super::{NoInput, Operation, Permission};
use schemars::JsonSchema;
use serde::{Deserialize, Serialize};

#[derive(Clone, Debug, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct Member {
    pub scope: String,
    pub role: String,
    pub provider: String,
    pub session: String,
    pub status: String,
    /// Expected revision on set (0 for creation). Committed revision on read.
    pub epoch: u64,
}

#[derive(Debug, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "lowercase")]
pub enum Contact {
    Direct,
    Deferred,
    Held,
}

/// Current recipient availability only. Never an input or a grant.
#[derive(Debug, Serialize, Deserialize, JsonSchema)]
pub struct ListedMember {
    #[serde(flatten)]
    pub member: Member,
    pub contact: Contact,
}

#[derive(Debug, Serialize, Deserialize, JsonSchema)]
pub struct Members {
    pub members: Vec<ListedMember>,
}

#[derive(Debug, Serialize, Deserialize, JsonSchema)]
pub struct Enrollment {
    pub member: Member,
}

#[derive(Debug, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct SendMessage {
    pub scope: String,
    pub role: String,
    pub epoch: u64,
    pub body: String,
}

#[derive(Debug, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct MessageId {
    pub id: String,
}

#[derive(Debug, Serialize, Deserialize, JsonSchema)]
pub struct Message {
    pub id: String,
    pub scope: String,
    pub role: String,
    pub epoch: u64,
    pub from: String,
    pub session: String,
    pub body: String,
}

#[derive(Debug, Serialize, Deserialize, JsonSchema)]
pub struct PendingDelivery {
    pub id: String,
    pub scope: String,
    pub role: String,
    pub epoch: u64,
}

/// Counts include pending records beyond the oldest 32 in each direction.
#[derive(Debug, Serialize, Deserialize, JsonSchema)]
pub struct Inbox {
    pub messages: Vec<Message>,
    pub incoming_count: u64,
    pub outgoing_count: u64,
    pub outgoing: Vec<PendingDelivery>,
}

#[derive(Debug, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct CheckIn {
    pub epoch: u64,
    pub status: String,
}

operation!(
    Presence,
    "crew.presence",
    1,
    None,
    true,
    CheckIn,
    Enrollment
);
operation!(List, "crew.list", 1, None, false, NoInput, Members);
operation!(Set, "crew.set", 1, None, true, Member, Enrollment);
operation!(Send, "crew.send", 1, None, true, SendMessage, MessageId);
operation!(Read, "crew.inbox", 1, None, false, NoInput, Inbox);
operation!(Note, "crew.note", 1, None, false, MessageId, Message);
operation!(Ack, "crew.ack", 1, None, true, MessageId, MessageId);

#[derive(Debug, Serialize, Deserialize, JsonSchema)]
pub struct Delivery {
    pub id: String,
    pub status: String,
    /// Only present while a note with a signal is pending. A taken signal
    /// proves a committed claim, not that a process saw it or resumed work.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub wake: Option<String>,
}

operation!(Leave, "crew.leave", 1, None, true, SendMessage, MessageId);
operation!(
    DeliveryStatus,
    "crew.delivery",
    1,
    None,
    false,
    MessageId,
    Delivery
);

/// Indicates an eligible signal, never permission to execute a task.
#[derive(Debug, Serialize, Deserialize, JsonSchema)]
pub struct PendingWake {
    pub pending: bool,
}

#[derive(Debug, Serialize, Deserialize, JsonSchema)]
pub struct TakenWake {
    pub id: Option<String>,
}

operation!(Wake, "crew.wake", 1, None, true, MessageId, MessageId);
operation!(Wakes, "crew.wakes", 1, None, false, NoInput, PendingWake);
operation!(
    TakeWake,
    "crew.take_wake",
    1,
    None,
    true,
    NoInput,
    TakenWake
);
