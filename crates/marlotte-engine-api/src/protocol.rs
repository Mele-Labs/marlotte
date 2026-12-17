//! A call, its reply and its receipt: the shapes on `POST /v1/call`.

use std::fmt;

use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};

use crate::caller::Caller;
use crate::ops::Operation;

/// One operation call. `v` left out means the newest version.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Call {
    pub op: String,
    #[serde(default)]
    pub v: Option<u32>,
    #[serde(default)]
    pub input: Value,
    #[serde(default)]
    pub idempotency_key: Option<String>,
}

impl Call {
    /// A call to `op` at its newest version.
    pub fn new(op: impl Into<String>, input: Value) -> Self {
        Self {
            op: op.into(),
            v: None,
            input,
            idempotency_key: None,
        }
    }

    /// A call to a known operation with its typed input, at that operation's version.
    pub fn of<O: Operation>(input: &O::Input) -> Self {
        Self {
            op: O::NAME.to_owned(),
            v: Some(O::V),
            input: serde_json::to_value(input).unwrap_or(Value::Null),
            idempotency_key: None,
        }
    }

    pub fn with_idempotency_key(mut self, key: impl Into<String>) -> Self {
        self.idempotency_key = Some(key.into());
        self
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ErrorCode {
    UnknownOp,
    BadInput,
    Forbidden,
    NotFound,
    StaleRevision,
    Refused,
    TooLarge,
    Internal,
}

impl ErrorCode {
    pub fn as_str(self) -> &'static str {
        match self {
            ErrorCode::UnknownOp => "unknown_op",
            ErrorCode::BadInput => "bad_input",
            ErrorCode::Forbidden => "forbidden",
            ErrorCode::NotFound => "not_found",
            ErrorCode::StaleRevision => "stale_revision",
            ErrorCode::Refused => "refused",
            ErrorCode::TooLarge => "too_large",
            ErrorCode::Internal => "internal",
        }
    }
}

/// An error reply: a stable code, a plain sentence, and any fields the code carries (`field` for
/// `bad_input`, `reason` for `refused`, `current_revision` and `prior_decision` for `stale_revision`).
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct EngineError {
    pub code: ErrorCode,
    pub message: String,
    #[serde(flatten, default)]
    pub details: Map<String, Value>,
}

impl EngineError {
    pub fn new(code: ErrorCode, message: impl Into<String>) -> Self {
        Self {
            code,
            message: message.into(),
            details: Map::new(),
        }
    }

    pub fn with(mut self, key: &str, value: impl Into<Value>) -> Self {
        self.details.insert(key.to_owned(), value.into());
        self
    }

    /// `accepted` is the versions of `op` this Engine runs, oldest first; empty when it has no
    /// operation of that name. A refusal of a version names them, and carries them as `accepted`.
    pub fn unknown_op(op: &str, v: Option<u32>, accepted: &[u32]) -> Self {
        let (Some(v), [rest @ .., last]) = (v, accepted) else {
            return Self::new(ErrorCode::UnknownOp, format!("There is no operation {op}."));
        };
        let runs = match rest {
            [] => format!("version {last}"),
            _ => {
                let rest: Vec<String> = rest.iter().map(u32::to_string).collect();
                format!("versions {} and {last}", rest.join(", "))
            }
        };
        Self::new(
            ErrorCode::UnknownOp,
            format!("There is no operation {op} version {v}. This Engine runs {runs}."),
        )
        .with("accepted", accepted.to_vec())
    }

    /// `field` is the input's path, such as `part.line`, or empty for the input as a whole.
    pub fn bad_input(field: &str, message: impl Into<String>) -> Self {
        Self::new(ErrorCode::BadInput, message).with("field", field)
    }

    pub fn forbidden(op: &str, permission: &str) -> Self {
        Self::new(
            ErrorCode::Forbidden,
            format!("{op} needs the permission {permission}, which this caller does not hold."),
        )
    }

    pub fn not_found(message: impl Into<String>) -> Self {
        Self::new(ErrorCode::NotFound, message)
    }

    pub fn refused(reason: &str, message: impl Into<String>) -> Self {
        Self::new(ErrorCode::Refused, message).with("reason", reason)
    }

    pub fn too_large(message: impl Into<String>) -> Self {
        Self::new(ErrorCode::TooLarge, message)
    }

    pub fn internal(message: impl Into<String>) -> Self {
        Self::new(ErrorCode::Internal, message)
    }
}

impl fmt::Display for EngineError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "{}: {}", self.code.as_str(), self.message)
    }
}

impl std::error::Error for EngineError {}

/// The record every call leaves, refused or not. `outcome` is `ok` or the error code.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct Receipt {
    /// The stored receipt's id, `rc_…`. Empty, and left out of the reply, only when a refusal's receipt was not
    /// kept because its bound was reached (crew-messaging plan K5); the error's `receipt` detail then says so.
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub id: String,
    pub op: String,
    pub v: Option<u32>,
    pub caller: Caller,
    pub at: String,
    pub outcome: String,
    /// The authorization a crew role's call ran under, `au_…` (A-011). Absent for the owner and for calls no
    /// authorization decides.
    #[cfg(crew_messaging)]
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub authorization: Option<String>,
    /// The rule the call ran under: the authorization's mode and source.
    #[cfg(crew_messaging)]
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub rule: Option<crate::ops::Rule>,
    /// How the owner proved it acted: `file`, the owner token, now; `signed` later. Absent unless the owner acted.
    #[cfg(crew_messaging)]
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub owner_channel: Option<String>,
}

/// The reply to every call, whatever happened.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Reply {
    pub ok: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub result: Option<Value>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub error: Option<EngineError>,
    pub receipt: Receipt,
}

impl Reply {
    pub fn success(result: Value, receipt: Receipt) -> Self {
        Self {
            ok: true,
            result: Some(result),
            error: None,
            receipt,
        }
    }

    pub fn failure(error: EngineError, receipt: Receipt) -> Self {
        Self {
            ok: false,
            result: None,
            error: Some(error),
            receipt,
        }
    }

    /// The result as an operation's typed output, or the error reply.
    pub fn into_result<O: Operation>(self) -> Result<O::Output, EngineError> {
        match (self.result, self.error) {
            (_, Some(error)) => Err(error),
            (Some(result), None) => serde_json::from_value(result)
                .map_err(|e| EngineError::internal(format!("The reply's result did not read: {e}."))),
            (None, None) => Err(EngineError::internal("The reply had neither result nor error.")),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn unknown_op_names_the_versions_this_engine_runs() {
        let several = EngineError::unknown_op("reports.list", Some(4), &[1, 2, 3]);
        assert_eq!(
            several.message,
            "There is no operation reports.list version 4. This Engine runs versions 1, 2 and 3."
        );
        assert_eq!(several.details["accepted"], serde_json::json!([1, 2, 3]));
        let none = EngineError::unknown_op("reports.nope", Some(1), &[]);
        assert_eq!(none.message, "There is no operation reports.nope.");
        assert!(none.details.get("accepted").is_none());
    }
}
