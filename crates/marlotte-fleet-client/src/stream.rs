//! The `GET /v1/events` WebSocket: events after a cursor in order, then live ones.

use futures_util::StreamExt;
use marlotte_fleet_api::{ControlMessage, Cursor, Event, CALLER_HEADER};
use serde_json::Value;
use tokio::net::UnixStream;
use tokio_tungstenite::tungstenite::client::IntoClientRequest;
use tokio_tungstenite::tungstenite::http::{HeaderName, HeaderValue};
use tokio_tungstenite::tungstenite::protocol::frame::coding::CloseCode;
use tokio_tungstenite::tungstenite::{self, Message};
use tokio_tungstenite::WebSocketStream;

use crate::{ClientError, FleetClient};

/// One message on the event stream.
#[derive(Clone, Debug, PartialEq)]
pub enum StreamItem {
    Event(Event),
    /// Such as `subscription.gap`, sent before the events that follow it. It has no id and is
    /// never replayed.
    Control(ControlMessage),
}

/// Fleet's events as they come. Store each event's cursor; after an error, open a new stream from
/// the last one.
pub struct EventStream {
    socket: WebSocketStream<UnixStream>,
}

impl FleetClient {
    /// Opens the event stream: every event after `cursor` (from the oldest kept when `None`), a
    /// `subscription.gap` first when retention removed some of them, then live events.
    pub async fn events(&self, cursor: Option<Cursor>) -> Result<EventStream, ClientError> {
        let uri = match cursor {
            Some(cursor) => format!("ws://localhost/v1/events?cursor={cursor}"),
            None => "ws://localhost/v1/events".to_owned(),
        };
        let mut request = uri
            .into_client_request()
            .map_err(|e| ClientError::Transport(format!("The stream request could not be made: {e}.")))?;
        if let Some(caller) = &self.caller {
            let value = HeaderValue::from_str(caller).map_err(|_| {
                ClientError::Transport(format!("The caller `{caller}` cannot be sent as a header."))
            })?;
            let name = HeaderName::from_bytes(CALLER_HEADER.as_bytes())
                .map_err(|e| ClientError::Transport(format!("The caller header could not be made: {e}.")))?;
            request.headers_mut().insert(name, value);
        }
        let stream = self.open().await?;
        match tokio_tungstenite::client_async(request, stream).await {
            Ok((socket, _)) => Ok(EventStream { socket }),
            Err(tungstenite::Error::Http(response)) => Err(ClientError::Rejected {
                status: response.status().as_u16(),
                message: response
                    .body()
                    .as_deref()
                    .map(|body| String::from_utf8_lossy(body).into_owned())
                    .unwrap_or_default(),
            }),
            Err(e) => Err(ClientError::Transport(format!("The event stream did not open: {e}."))),
        }
    }
}

impl EventStream {
    /// The next event or control message. `None` once Fleet closed the stream normally.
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
