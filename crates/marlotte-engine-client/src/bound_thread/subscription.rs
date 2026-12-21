//! One cancellable event stream per shared bound route. Only the host chooses
//! the route. A reconnect uses the last accepted stream cursor, never a message ID.
use super::{BoundThread, ThreadError, ThreadListener, ThreadWake};
use futures_util::future::{AbortHandle, AbortRegistration, Abortable};
use marlotte_engine_api::Cursor;
use std::sync::{Arc, Mutex, Weak};

#[derive(Debug, PartialEq, Eq)]
pub enum SubscriptionError {
    Busy,
    Closed,
    Engine(ThreadError),
}

#[derive(Default)]
pub(super) struct Events(Mutex<State>);
#[derive(Default)]
struct State {
    cursor: Option<Cursor>,
    active: Option<Active>,
}
struct Active {
    id: Arc<()>,
    // Exactly one of these is present while the subscription is active.
    pending: Option<AbortHandle>,
    idle: Option<ThreadListener>,
}

impl Events {
    fn stop(&self, id: Option<&Arc<()>>) {
        let current = {
            let mut state = self.0.lock().expect("event state");
            if id.is_some_and(|id| !state.owns(id)) {
                return;
            }
            state.active.take()
        };
        // Wake waiters and drop the socket outside the state lock.
        if let Some(handle) = current.and_then(|a| a.pending) {
            handle.abort();
        }
    }
}
impl State {
    fn owns(&self, id: &Arc<()>) -> bool {
        self.active.as_ref().is_some_and(|a| Arc::ptr_eq(&a.id, id))
    }
}

/// Reserved synchronously so Stop works even before the executor first polls open.
pub struct Opening {
    stream: Subscription,
    registration: AbortRegistration,
    cursor: Option<Cursor>,
}

pub struct Subscription {
    route: Arc<BoundThread>,
    id: Arc<()>,
}

impl BoundThread {
    pub fn begin_events(self: &Arc<Self>) -> Result<Opening, SubscriptionError> {
        let mut state = self.events.0.lock().expect("event state");
        if state.active.is_some() {
            return Err(SubscriptionError::Busy);
        }
        let (abort, registration) = AbortHandle::new_pair();
        let id = Arc::new(());
        state.active = Some(Active {
            id: id.clone(),
            pending: Some(abort),
            idle: None,
        });
        Ok(Opening {
            stream: Subscription {
                route: self.clone(),
                id,
            },
            registration,
            cursor: state.cursor,
        })
    }

    /// For the host shutting down this whole route. Individual callbacks use close.
    pub fn stop_events(&self) {
        self.events.stop(None);
    }
}

/// A pending desktop request can be cancelled before its open future resolves.
/// Keeping this handle does not keep a route or its binding credential alive.
pub struct EventStop {
    route: Weak<BoundThread>,
    id: Arc<()>,
}
impl EventStop {
    pub fn cancel(&self) {
        if let Some(route) = self.route.upgrade() {
            route.events.stop(Some(&self.id));
        }
    }
}

impl Opening {
    pub fn stop_handle(&self) -> EventStop {
        EventStop {
            route: Arc::downgrade(&self.stream.route),
            id: self.stream.id.clone(),
        }
    }

    pub async fn open(self) -> Result<Subscription, SubscriptionError> {
        let result = Abortable::new(self.stream.route.listen(self.cursor), self.registration).await;
        self.stream.restore(
            result
                .map_err(|_| SubscriptionError::Closed)?
                .map(|listener| (listener, ())),
        )?;
        Ok(self.stream)
    }
}

impl Drop for Subscription {
    fn drop(&mut self) {
        self.close();
    }
}

// Dropping a polled read future must not strand a Busy reservation.
struct Reading<'a>(Option<&'a Subscription>);
impl Drop for Reading<'_> {
    fn drop(&mut self) {
        if let Some(stream) = self.0 {
            stream.close();
        }
    }
}

impl Subscription {
    /// Metadata checked by the Engine during open, never echoed from a desktop request.
    pub fn identity(&self) -> Result<(&str, &str, u32), SubscriptionError> {
        if !self
            .route
            .events
            .0
            .lock()
            .expect("event state")
            .owns(&self.id)
        {
            return Err(SubscriptionError::Closed);
        }
        let (binding, epoch) = self.route.holder();
        Ok((self.route.thread(), binding, epoch))
    }

    pub fn close(&self) {
        self.route.events.stop(Some(&self.id));
    }

    fn restore<T>(
        &self,
        result: Result<(ThreadListener, T), ThreadError>,
    ) -> Result<T, SubscriptionError> {
        let mut state = self.route.events.0.lock().expect("event state");
        if !state.owns(&self.id) {
            return Err(SubscriptionError::Closed);
        }
        let (listener, value) = result.map_err(SubscriptionError::Engine)?;
        state.cursor = listener.cursor();
        let active = state.active.as_mut().expect("checked identity");
        active.pending = None;
        active.idle = Some(listener);
        Ok(value)
    }

    /// The cursor and hint are one observation, even if another handle reconnects.
    pub async fn next_hint(&self) -> Result<(ThreadWake, Option<Cursor>), SubscriptionError> {
        let (mut listener, registration) = {
            let mut state = self.route.events.0.lock().expect("event state");
            let active = state
                .active
                .as_mut()
                .filter(|a| Arc::ptr_eq(&a.id, &self.id))
                .ok_or(SubscriptionError::Closed)?;
            let listener = active.idle.take().ok_or(SubscriptionError::Busy)?;
            let (abort, registration) = AbortHandle::new_pair();
            active.pending = Some(abort);
            (listener, registration)
        };
        let mut guard = Reading(Some(self));
        let result = Abortable::new(listener.next_hint(), registration)
            .await
            .map_err(|_| SubscriptionError::Closed)?;
        let cursor = listener.cursor();
        let hint = self.restore(result.map(|hint| (listener, hint)))?;
        guard.0 = None;
        Ok((hint, cursor))
    }
}
