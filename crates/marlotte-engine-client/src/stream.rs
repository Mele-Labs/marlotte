//! The `GET /v1/events` WebSocket: events after a cursor in order, then live ones.

use futures_util::StreamExt;
use marlotte_engine_api::{ControlMessage, Cursor, Event, CALLER_HEADER};
use serde_json::Value;
use tokio::net::UnixStream;
use tokio_tungstenite::tungstenite::client::IntoClientRequest;
use tokio_tungstenite::tungstenite::http::{HeaderName, HeaderValue};
use tokio_tungstenite::tungstenite::protocol::frame::coding::CloseCode;
use tokio_tungstenite::tungstenite::{self, Message};
use tokio_tungstenite::WebSocketStream;

use crate::{ClientError, EngineClient};

/// One message on the event stream.
#[derive(Clone, Debug, PartialEq)]
pub enum StreamItem {
    Event(Event),
    /// Such as `subscription.gap`, sent before the events that follow it. It has no id and is
    /// never replayed.
    Control(ControlMessage),
}

/// The Engine's events as they come. Store each event's cursor; after an error, open a new stream from
/// the last one.
pub struct EventStream {
    socket: WebSocketStream<UnixStream>,
}

impl EngineClient {
    /// Opens the event stream: every event after `cursor` (from the oldest kept when `None`), a
    /// `subscription.gap` first when retention removed some of them, then live events. Only the opening has a limit,
    /// [`crate::ANSWER_WAIT`]: a silent stream is an idle Engine.
    pub async fn events(&self, cursor: Option<Cursor>) -> Result<EventStream, ClientError> {
        let uri = match cursor {
            Some(cursor) => format!("ws://localhost/v1/events?cursor={cursor}"),
            None => "ws://localhost/v1/events".to_owned(),
        };
        let mut request = uri
            .into_client_request()
            .map_err(|e| ClientError::Transport(format!("The stream request could not be made: {e}.")))?;
        if let Some((name, value)) = self.caller_header() {
            let shown = if name == CALLER_HEADER { value } else { "token" };
            let value = HeaderValue::from_str(value).map_err(|_| {
                ClientError::Transport(format!("The {name} {shown} cannot be sent as a header."))
            })?;
            let name = HeaderName::from_bytes(name.as_bytes())
                .map_err(|e| ClientError::Transport(format!("The caller header could not be made: {e}.")))?;
            request.headers_mut().insert(name, value);
        }
        let stream = self.open().await?;
        let Ok(opened) = tokio::time::timeout(crate::ANSWER_WAIT, tokio_tungstenite::client_async(request, stream)).await else {
            return Err(self.not_answering());
        };
        match opened {
            Ok((socket, _)) => Ok(EventStream { socket }),
            Err(tungstenite::Error::Http(response)) => Err(crate::error::rejected(
                response.status().as_u16(),
                response.body().as_deref().unwrap_or_default(),
            )),
            Err(e) => Err(ClientError::Transport(format!("The event stream did not open: {e}."))),
        }
    }
}

impl EventStream {
    /// The next event or control message. `None` once the Engine closed the stream normally.
    pub async fn next(&mut self) -> Option<Result<StreamItem, ClientError>> {
        loop {
            let message = match self.socket.next().await? {
                Ok(message) => message,
                Err(tungstenite::Error::ConnectionClosed | tungstenite::Error::AlreadyClosed) => return None,
                Err(e) => return Some(Err(ClientError::Transport(format!("The event stream broke: {e}.")))),
            };
            match message {
                Message::Text(text) => return Some(read(text.as_str())),
                Message::Close(Some(frame)) if frame.code != CloseCode::Normal => {
                    return Some(Err(ClientError::Closed {
                        code: frame.code.into(),
                        reason: frame.reason.to_string(),
                    }));
                }
                Message::Close(_) => return None,
                Message::Binary(_) | Message::Ping(_) | Message::Pong(_) | Message::Frame(_) => {}
            }
        }
    }
}

/// An event has an `id`; a control message never does.
fn read(text: &str) -> Result<StreamItem, ClientError> {
    let unreadable = |e: serde_json::Error| ClientError::Transport(format!("A stream message did not read: {e}."));
    let value: Value = serde_json::from_str(text).map_err(unreadable)?;
    if value.get("id").is_some() {
        serde_json::from_value(value).map(StreamItem::Event).map_err(unreadable)
    } else {
        serde_json::from_value(value).map(StreamItem::Control).map_err(unreadable)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_message_with_an_id_is_an_event_and_one_without_is_control() {
        let gap = r#"{"type":"subscription.gap","data":{"missed_from":"c_0000000000000001","resume_cursor":"c_0000000000000002","state":{"reports":{"latest":3,"count":1}}}}"#;
        assert!(matches!(read(gap), Ok(StreamItem::Control(ControlMessage::Gap(_)))), "{:?}", read(gap));
        let event = r#"{"id":"ev_1","cursor":"c_0000000000000001","at":"2026-12-10T21:04:11Z","type":"report.created","v":1,"voyage":null,"data":{"report":1}}"#;
        assert!(matches!(read(event), Ok(StreamItem::Event(_))), "{:?}", read(event));
        assert!(matches!(read("{"), Err(ClientError::Transport(_))));
    }
}
