//! Private Build Marlotte development profile. No v1 operations or grants.
use serde::{Deserialize, Serialize};

#[derive(Debug, Deserialize)]
#[serde(tag = "op", rename_all = "lowercase", deny_unknown_fields)]
pub enum Request {
    Read {},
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
    Invalid,
    Scope,
    Stale,
    Conflict,
    Held,
}

#[derive(Debug)]
pub struct Reply {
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
