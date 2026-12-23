//! One operation sent once as the enrolled owner, and what its reply proves.

use std::time::Duration;

use marlotte_engine_api::{Call, CallerKind, ErrorCode, Operation, Receipt, Reply, Via, OWNER_HEADER};

use crate::{ClientError, EngineClient};

/// How long one call may take. A change that has not answered by then may still be made.
const WAIT: Duration = Duration::from_secs(10);

#[derive(Clone, Debug)]
pub(crate) struct OwnerCalls {
    client: EngineClient,
}

impl OwnerCalls {
    /// `None` when the client presents no usable owner token.
    pub(crate) fn new(client: EngineClient) -> Option<Self> {
        match client.caller_header() {
            // A token no header can carry would fail before it was sent and read as an unknown outcome.
            Some((OWNER_HEADER, token)) if !token.is_empty() && token.bytes().all(|b| b.is_ascii_graphic()) => {
                Some(Self { client })
            }
            _ => None,
        }
    }

    /// Sends one call, once.
    pub(crate) async fn send<O: Operation>(&self, input: &O::Input, key: Option<String>) -> Answer<O::Output> {
        let Ok(input) = serde_json::to_value(input) else { return Answer::NotSent };
        let mut call = Call::new(O::NAME, input);
        call.v = Some(O::V);
        if let Some(key) = key {
            call = call.with_idempotency_key(key);
        }
        match tokio::time::timeout(WAIT, self.client.call(call)).await {
            Ok(Ok(reply)) => answer::<O>(reply),
            Ok(Err(ClientError::NoHome | ClientError::Unreachable(_))) => Answer::NotSent,
            Ok(Err(ClientError::Rejected { status, error })) if status < 500 && error.code != ErrorCode::Internal => {
                Answer::Refused { code: error.code, reason: None }
            }
            Ok(Err(_)) | Err(_) => Answer::Unknown,
        }
    }
}

pub(crate) enum Answer<T> {
    Ok(T),
    /// The Engine ran nothing, or rolled back what it ran.
    Refused { code: ErrorCode, reason: Option<String> },
    NotSent,
    /// No answer, an answer that proves nothing, or a fault inside the Engine.
    Unknown,
}

/// Believes a reply only when its receipt is this operation's, made by the proved owner, and agrees with it.
fn answer<O: Operation>(reply: Reply) -> Answer<O::Output> {
    let Reply { ok, result, error, receipt } = reply;
    if receipt.op != O::NAME || receipt.v != Some(O::V) {
        return Answer::Unknown;
    }
    match (ok, result, error) {
        (true, Some(result), None) if by_owner(&receipt) && receipt.outcome == "ok" => {
            serde_json::from_value(result).map_or(Answer::Unknown, Answer::Ok)
        }
        // A token that proves nobody is refused before anything runs, with a receipt that names no owner.
        (false, None, Some(error))
            if receipt.outcome == error.code.as_str()
                && error.code != ErrorCode::Internal
                && (by_owner(&receipt) || (error.code == ErrorCode::Forbidden && !receipt.caller.authenticated)) =>
        {
            let reason = error.details.get("reason").and_then(|reason| reason.as_str()).map(str::to_owned);
            Answer::Refused { code: error.code, reason }
        }
        _ => Answer::Unknown,
    }
}

pub(super) fn by_owner(receipt: &Receipt) -> bool {
    let caller = &receipt.caller;
    receipt.id.starts_with("rc_")
        && caller.kind == CallerKind::Person
        && caller.id == "owner"
        && caller.via == Via::Socket
        && caller.authenticated
        && caller.binding.is_none()
        && receipt.owner_channel.as_deref() == Some("file")
}
