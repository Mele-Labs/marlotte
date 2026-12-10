//! What goes wrong before Fleet replies. An error reply (`ok: false`) is not one of these: it is a
//! [`marlotte_fleet_api::Reply`].

use std::fmt;

#[derive(Clone, Debug, PartialEq, Eq)]
pub enum ClientError {
    /// No Fleet answers on the socket, and none could be started. The CLI exits 2.
    Unreachable(String),
    /// Fleet answered with an HTTP status other than 200 before running anything: a body that is
    /// not a call, a caller header it cannot read, a stream it will not open. `message` is Fleet's
    /// plain sentence.
    Rejected { status: u16, message: String },
    /// The connection broke, or what came back was not a reply.
    Transport(String),
    /// Fleet closed the event stream, such as when the client fell behind or Fleet stopped. Open
    /// it again from the last cursor seen.
    Closed { code: u16, reason: String },
}

impl ClientError {
    /// Whether Fleet could not be reached at all, as opposed to a fault after it answered.
    pub fn is_unreachable(&self) -> bool {
        matches!(self, ClientError::Unreachable(_))
    }
}

impl fmt::Display for ClientError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            ClientError::Unreachable(message) | ClientError::Transport(message) => f.write_str(message),
            ClientError::Rejected { status, message } => write!(f, "Fleet refused the request ({status}): {message}"),
            ClientError::Closed { code, reason } => write!(f, "Fleet closed the event stream ({code}): {reason}"),
        }
    }
}

impl std::error::Error for ClientError {}
