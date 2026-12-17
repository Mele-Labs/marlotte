//! D3-A1 private values. No daemon operation or renderer-selected path.
use super::Hold;
use serde::{Deserialize, Serialize};

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(deny_unknown_fields)]
pub struct Allocation {
    pub ship: String,
    pub repository: String,
    pub assignment: String,
    pub environment: String,
    pub baseline: String,
    pub tree: String,
    pub checkpoint: String,
    pub root_id: String,
}
#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(deny_unknown_fields)]
pub struct Request {
    pub intent: String,
    pub body: String,
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
pub struct Event {
    pub position: usize,
    pub kind: String,
    pub detail: String,
    pub intent: String,
}
#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
pub struct Usage {
    pub attempts: usize,
    pub tokens: Option<u64>,
}
#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
pub struct Preview {
    pub id: String,
    pub tree: String,
    pub sha256: String,
    pub bytes: u64,
    pub state: String,
}
#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
pub struct Instruction {
    pub intent: String,
    pub revision: u64,
    pub ship: String,
    pub assignment: String,
    pub body: String,
    pub state: String,
}
#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
pub struct Snapshot {
    #[serde(default)]
    pub instructions: Vec<Instruction>,
    pub preview: Option<Preview>,
    pub assignment: String,
    pub ship: String,
    pub repository: String,
    pub base: String,
    pub environment: String,
    pub agent: String,
    pub connection: String,
    pub objective: String,
    pub sequence: u64,
    pub state: String,
    pub attempt: Option<String>,
    pub context: String,
    pub files: Vec<String>,
    #[serde(default)]
    pub patch: Option<String>,
    pub tree: String,
    pub checkpoint: String,
    pub verification: String,
    pub usage: Usage,
    pub events: Vec<Event>,
    pub requirements: Vec<String>,
    pub destination: String,
}
#[derive(Clone, Copy, Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum Kind {
    Checkpoint,
    Inspect,
    Edit,
    Format,
    Build,
    Unit,
    Regression,
    Preview,
}
#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
pub struct Permit {
    pub id: String,
    pub kind: Kind,
    pub tree: String,
    pub checkpoint: String,
    pub replacement: Option<String>,
}
#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
pub struct ResultRecord {
    pub permit: Permit,
    pub tree: String,
    pub checkpoint: String,
    pub passed: bool,
    #[serde(default)]
    pub cancelled: bool,
    #[serde(default)]
    pub patch: Option<String>,
    pub elapsed_ms: u64,
    pub bytes: u64,
    pub digest: String,
    pub reclaimed: bool,
}
pub trait AssignmentPort {
    fn view(&self, allocation: &Allocation) -> Result<Snapshot, Hold>;
}
