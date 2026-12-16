//! A-006 disposable in-process values. No catalogue, endpoint or wire version.
//! Serialization is only for the isolated SQLite and client checkpoints.
#![allow(unexpected_cfgs)]
#[cfg(d3_assignment)]
pub mod assignment;
use serde::{Deserialize, Serialize};

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct Origin {
    pub engine: String,
    pub history: String,
    pub scope: String,
    pub actor: String,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct Route {
    pub recipient: String,
    pub account: String,
    pub payer: String,
    pub destination: String,
    pub connection: String,
    pub generation: u64,
    pub model: String,
    pub context: String,
    pub epoch: u64,
    pub expires: i64,
    pub input_limit: usize,
    pub final_only: bool,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct Message {
    pub intent: String,
    pub approval: String,
    pub source: String,
    pub revision: String,
    pub body: String,
    pub route: Route,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct Target {
    pub assignment: String,
    pub attempt: String,
    pub dispatch: String,
    pub host_generation: u64,
    pub generation: u64,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub enum Fact {
    Admitted,
    Refused,
    Claimed,
    LaunchConsumed,
    Launched,
    Exposed,
    Sent,
    Acknowledged,
    Started,
    Text(String),
    Answer(String),
    Completed,
    Failed,
    ContainmentRequested,
    StopRequested,
    StopAcknowledged,
    Stopped,
    StopFailed,
    TooLate,
    Lost,
    Exited,
    Reclaimed,
    Usage(u64),
    Blocked,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct StopReceipt {
    pub key: String,
    pub receipt: String,
    pub outcome: StopDecision,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub enum StopDecision {
    Requested,
    AlreadyRequested,
    TooLate,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct Turn {
    pub message: Message,
    pub receipt: String,
    pub target: Option<Target>,
    pub facts: Vec<Fact>,
    pub stops: Vec<StopReceipt>,
    pub disputed: bool,
}

impl Turn {
    pub fn has(&self, fact: Fact) -> bool {
        self.facts.contains(&fact)
    }
    pub fn resolved(&self) -> bool {
        !self.disputed
            && (self.has(Fact::Refused)
                || self.has(Fact::Blocked)
                || self.has(Fact::Completed)
                || self.has(Fact::Failed)
                || self.has(Fact::Stopped))
    }
    pub fn answer(&self) -> Option<&str> {
        if self.disputed || !self.has(Fact::Completed) {
            return None;
        }
        self.facts.iter().find_map(|f| match f {
            Fact::Answer(s) => Some(s.as_str()),
            _ => None,
        })
    }
    pub fn activity(&self) -> Option<&Fact> {
        self.facts.iter().rev().find(|f| {
            !matches!(
                f,
                Fact::Usage(_) | Fact::Text(_) | Fact::Answer(_) | Fact::Reclaimed
            )
        })
    }
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Operation {
    Submit(Message),
    Interrupt {
        intent: String,
        target: Target,
        key: String,
    },
    Observe {
        intent: String,
        stop: Option<String>,
    },
}
impl Operation {
    pub fn intent(&self) -> &str {
        match self {
            Self::Submit(m) => &m.intent,
            Self::Interrupt { intent, .. } | Self::Observe { intent, .. } => intent,
        }
    }
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Stamp {
    pub origin: Origin,
    pub epoch: u64,
    pub nonce: String,
}
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Projection {
    pub stamp: Stamp,
    pub head: u64,
    pub turn: Option<Turn>,
}
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Hold {
    Denied,
    Unknown,
    Conflict,
    Integrity,
    Invalid,
    Busy,
    Storage,
}

/// Injected by the test boundary. A nonce is consumed by exactly one exchange.
/// Installation independently rechecks current custody and the exact sealed view.
pub trait Port {
    fn issue(&mut self) -> Stamp;
    fn exchange(&mut self, stamp: &Stamp, op: Operation) -> Result<Projection, Hold>;
    fn current(&self, view: &Projection, intent: &str) -> bool;
}

/// Private application state for the disposable harness, never a dispatch right.
/// A projected answer must always be revalidated on opening another view.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct Checkpoint {
    pub origin: Origin,
    pub draft: String,
    pub outbound: Option<Message>,
    pub stop: Option<String>,
    pub head: u64,
    pub floor: u64,
    pub epoch: u64,
    pub denied_through: u64,
    pub closed: bool,
    pub receipt: Option<String>,
    pub used: Vec<String>,
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn observation_and_interruption_address_the_original_intent() {
        let observation = Operation::Observe {
            intent: "original".into(),
            stop: Some("stop".into()),
        };
        let interrupt = Operation::Interrupt {
            intent: "original".into(),
            key: "stop".into(),
            target: Target {
                assignment: "a".into(),
                attempt: "t".into(),
                dispatch: "x".into(),
                generation: 7,
                host_generation: 2,
            },
        };
        assert_eq!(observation.intent(), "original");
        assert_eq!(interrupt.intent(), observation.intent());
    }
}

#[allow(unexpected_cfgs)]
#[cfg(all(unix, d22_desktop, build_voyage))]
pub mod build;
