//! One cancellable listener for a verified owner thread. A hint never
//! conveys a message or permission. Main must reconcile on every opening.
use super::OwnerDialogue;
use crate::{ClientError, EngineClient, EventStream, StreamItem};
use futures_util::future::{AbortHandle, Abortable};
use marlotte_engine_api::{ControlMessage, Cursor};
use std::sync::{Arc, Mutex};
use std::time::Duration;

#[derive(PartialEq, Eq, Debug)]
pub enum Wake {
    Connected,
    Hint(String),
    Lost,
    Ended,
}

#[derive(Default)]
struct Feed {
    cursor: Option<Cursor>,
    stream: Option<EventStream>,
}

enum State {
    Idle(Feed),
    Reading(AbortHandle),
    Closed,
}

pub struct Watch {
    thread: String,
    client: EngineClient,
    state: Mutex<State>,
}

impl OwnerDialogue {
    pub fn watch(&mut self) -> Option<Arc<Watch>> {
        if self.watch.is_some() {
            return None;
        }
        let watch = Arc::new(Watch {
            thread: self.thread.clone()?,
            client: self.client.clone(),
            state: Mutex::new(State::Idle(Feed::default())),
        });
        self.watch = Some(watch.clone());
        Some(watch)
    }
}
impl Drop for OwnerDialogue {
    fn drop(&mut self) {
        if let Some(w) = &self.watch {
            w.close()
        }
    }
}

struct Reading<'a>(Option<&'a Watch>);
impl Drop for Reading<'_> {
    fn drop(&mut self) {
        if let Some(w) = self.0 {
            w.close()
        }
    }
}
impl Watch {
    pub fn close(&self) {
        let mut state = self.state.lock().expect("owner event state");
        if let State::Reading(abort) = std::mem::replace(&mut *state, State::Closed) {
            abort.abort()
        }
    }
    pub async fn next(&self) -> Wake {
        let (abort, registration) = AbortHandle::new_pair();
        let mut feed = {
            let mut state = self.state.lock().expect("owner event state");
            if !matches!(*state, State::Idle(_)) {
                return Wake::Ended;
            }
            let State::Idle(feed) = std::mem::replace(&mut *state, State::Reading(abort)) else {
                unreachable!()
            };
            feed
        };
        let mut guard = Reading(Some(self));
        let signal = Abortable::new(self.wait(&mut feed), registration)
            .await
            .unwrap_or(Wake::Ended);
        guard.0 = None;
        let mut state = self.state.lock().expect("owner event state");
        if matches!(*state, State::Closed) {
            return Wake::Ended;
        }
        *state = if signal == Wake::Ended {
            State::Closed
        } else {
            State::Idle(feed)
        };
        signal
    }
    async fn wait(&self, feed: &mut Feed) -> Wake {
        let Some(stream) = feed.stream.as_mut() else {
            return match tokio::time::timeout(
                Duration::from_secs(10),
                self.client.events(feed.cursor),
            )
            .await
            {
                Ok(Ok(stream)) => {
                    feed.stream = Some(stream);
                    Wake::Connected
                }
                Ok(Err(ClientError::Rejected { .. } | ClientError::NoHome)) => Wake::Ended,
                _ => Wake::Lost,
            };
        };
        loop {
            match stream.next().await {
                Some(Ok(StreamItem::Event(event))) => {
                    feed.cursor = Some(event.cursor);
                    if event.kind == "thread.posted"
                        && event.data["thread"] == self.thread
                        && (event.v != 1 || event.data["to"] == serde_json::json!(["owner"]))
                    {
                        return Wake::Hint(self.thread.clone());
                    }
                }
                Some(Ok(StreamItem::Control(ControlMessage::Gap(gap)))) => {
                    feed.cursor = Some(gap.resume_cursor);
                    return Wake::Hint(self.thread.clone());
                }
                Some(Err(ClientError::Rejected { .. } | ClientError::NoHome)) => {
                    return Wake::Ended
                }
                _ => {
                    feed.stream = None;
                    return Wake::Lost;
                }
            }
        }
    }
}
