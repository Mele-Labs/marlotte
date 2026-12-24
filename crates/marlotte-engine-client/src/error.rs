//! What goes wrong before the Engine replies. An error reply (`ok: false`) is not one of these: it is a
//! [`marlotte_engine_api::Reply`].

use std::fmt;

use marlotte_engine_api::EngineError;

#[derive(Clone, Debug, PartialEq)]
pub enum ClientError {
    /// Neither `MARLOTTE_FLEET_HOME` nor `HOME` is set, so there is no Engine to look for.
    NoHome,
    /// No Engine answers on the socket, and none could be started. The CLI exits 2.
    Unreachable(String),
    /// The Engine was started and its process is alive, but it did not answer within [`crate::START_WAIT`]. It may be
    /// bringing its store to a newer schema, so nothing stops or replaces it. The CLI exits 2.
    Starting(String),
    /// The Engine accepts connections and gave no answer within 10 seconds to a call that changes nothing, or that
    /// was not sent, so it can be asked again. The CLI exits 2.
    NotAnswering(String),
    /// A call that can change something was sent and no answer came, so whether it was done isn't known. Look before it
    /// is sent again, or send it again with the same idempotency key. The CLI exits 1, since 2 says nothing was sent.
    OutcomeUnknown(String),
    /// The Engine refused the request before running anything, with an HTTP status other than 200 and
    /// an error in a reply's shape but no receipt: another macOS user (`forbidden`), a body that
    /// is not a call, a caller header it cannot read, a stream it will not open (`bad_input`).
    /// Print `error.message`, as for an error reply.
    Rejected { status: u16, error: EngineError },
    /// The connection broke, or what came back was not a reply.
    Transport(String),
    /// The Engine closed the event stream, such as when the client fell behind or the Engine stopped. Open
    /// it again from the last cursor seen.
    Closed { code: u16, reason: String },
}

impl ClientError {
    /// Whether the Engine could not be reached at all, as opposed to a fault after it answered.
    pub fn is_unreachable(&self) -> bool {
        matches!(self, ClientError::Unreachable(_))
    }
}

impl fmt::Display for ClientError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            ClientError::NoHome => f.write_str("Can't find a home folder: set MARLOTTE_FLEET_HOME."),
            ClientError::Unreachable(message)
            | ClientError::Starting(message)
            | ClientError::NotAnswering(message)
            | ClientError::OutcomeUnknown(message)
            | ClientError::Transport(message) => f.write_str(message),
            ClientError::Rejected { error, .. } => f.write_str(&error.message),
            ClientError::Closed { code, reason } => write!(f, "The Engine closed the event stream ({code}): {reason}"),
        }
    }
}

impl std::error::Error for ClientError {}

/// The Engine's answer to a request it refused before running it: the `error` of
/// `{"ok": false, "error": …}`. Anything else under that status is a transport fault.
pub(crate) fn rejected(status: u16, body: &[u8]) -> ClientError {
    let error = serde_json::from_slice::<serde_json::Value>(body)
        .ok()
        .and_then(|mut refusal| serde_json::from_value::<EngineError>(refusal.get_mut("error")?.take()).ok());
    match error {
        Some(error) => ClientError::Rejected { status, error },
        None => ClientError::Transport(format!(
            "The Engine answered HTTP {status} with no error it could read: {}",
            String::from_utf8_lossy(body)
        )),
    }
}

#[cfg(test)]
mod tests {
    use marlotte_engine_api::ErrorCode;

    use super::*;

    #[test]
    fn a_refusal_carries_engines_error_and_prints_its_sentence() {
        let body = br#"{"ok":false,"error":{"code":"forbidden","message":"The Engine answers only the macOS user who runs it."}}"#;
        let error = rejected(403, body);
        assert_eq!(
            error,
            ClientError::Rejected {
                status: 403,
                error: EngineError::new(ErrorCode::Forbidden, "The Engine answers only the macOS user who runs it."),
            }
        );
        assert_eq!(error.to_string(), "The Engine answers only the macOS user who runs it.");
        assert!(!error.is_unreachable());
    }

    #[test]
    fn a_status_without_an_error_is_a_transport_fault() {
        assert_eq!(
            rejected(502, b"Bad Gateway"),
            ClientError::Transport("The Engine answered HTTP 502 with no error it could read: Bad Gateway".to_owned())
        );
    }
}
