//! Private Build Marlotte development profile. No v1 operations or provider authority.
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "op", rename_all = "lowercase", deny_unknown_fields)]
pub enum Request {
    Read {},
    Assign {
        scope: String,
        id: String,
        head: u64,
        target: Target,
    },
    Grant {
        scope: String,
        id: String,
        head: u64,
        target: Target,
        expires: i64,
    },
    Dispatch {
        scope: String,
        id: String,
        head: u64,
        target: Target,
        #[serde(rename = "grantId")]
        grant_id: String,
    },
    Revoke {
        scope: String,
        id: String,
        head: u64,
        target: Target,
        #[serde(rename = "grantId")]
        grant_id: String,
    },
    Import(Box<AssignmentReturn>),
    Start {
        scope: String,
        id: String,
        head: u64,
    },
    Approve {
        scope: String,
        id: String,
        head: u64,
        plan: u64,
    },
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Operation {
    Start,
    Approve,
    Import,
    Assign,
    Grant,
    Dispatch,
    Revoke,
    Result,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Receipt {
    pub op: Operation,
    pub id: String,
    pub head: u64,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Step {
    pub id: String,
    pub title: String,
    pub owner: String,
    pub depends_on: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct State {
    pub scope: String,
    pub ship: String,
    pub voyage: String,
    pub head: u64,
    pub plan: Option<u64>,
    pub approved: bool,
    pub steps: Vec<Step>,
    pub receipts: Vec<Receipt>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Refusal {
    Expired,
    Invalid,
    Scope,
    Stale,
    Conflict,
    Held,
}

#[derive(Debug)]
pub struct Reply {
    pub followup: Option<Followup>,
    pub assignment_return: Option<Box<AssignmentReturn>>,
    pub objective: String,
    pub state: State,
    pub replayed: bool,
}

pub trait OwnerPort {
    fn dispatch(&mut self, request: Request) -> Result<Reply, Refusal>;
}

pub fn valid_id(s: &str) -> bool {
    s.len() == 32
        && s.bytes()
            .all(|b| b.is_ascii_digit() || matches!(b, b'a'..=b'f'))
}

// Imported external material only. There is no worker, verification or grant field.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct AssignmentReturn {
    pub scope: String,
    pub id: String,
    pub head: u64,
    pub plan: u64,
    pub step: String,
    pub snapshot: String,
    pub assignment: String,
    pub input_digest: String,
    pub report: Review,
    pub evidence: Vec<Attachment>,
}
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Review {
    pub summary: String,
    pub findings: Vec<String>,
    pub limits: Vec<String>,
}
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Attachment {
    pub name: String,
    pub base64: String,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Target {
    pub assignment: String,
    pub worker: String,
    pub generation: u64,
    pub plan: u64,
    pub import_id: String,
    pub input_digest: String,
    pub evidence_digest: String,
}
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Followup {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub reason: Option<String>,
    pub choices: Vec<Target>,
    pub selected_by: Option<String>,
    pub target: Option<Target>,
    pub phase: Phase,
    pub grant_id: Option<String>,
    pub expires: Option<i64>,
    pub verified: bool,
    pub result: Option<Inventory>,
}
#[derive(Clone, Copy, Debug, Serialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum Phase {
    Available,
    Assigned,
    Granted,
    Expired,
    Revoked,
    Unknown,
    Returned,
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(deny_unknown_fields)]
pub struct Inventory {
    pub summary: String,
    pub files: Vec<Entry>,
    pub evidence: Vec<Attachment>,
}
#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(untagged, deny_unknown_fields)]
pub enum Entry {
    Hash {
        name: String,
        bytes: usize,
        sha256: String,
    },
    Inventory {
        name: String,
        bytes: usize,
        utf8: bool,
        lines: Option<usize>,
    },
}

impl Request {
    pub fn binding(&self) -> Option<(&str, &str, u64, &Target, Operation)> {
        let (scope, id, head, target, op) = match self {
            Self::Assign {
                scope,
                id,
                head,
                target,
            } => (scope, id, head, target, Operation::Assign),
            Self::Grant {
                scope,
                id,
                head,
                target,
                ..
            } => (scope, id, head, target, Operation::Grant),
            Self::Dispatch {
                scope,
                id,
                head,
                target,
                ..
            } => (scope, id, head, target, Operation::Dispatch),
            Self::Revoke {
                scope,
                id,
                head,
                target,
                ..
            } => (scope, id, head, target, Operation::Revoke),
            _ => return None,
        };
        Some((scope, id, *head, target, op))
    }
}
