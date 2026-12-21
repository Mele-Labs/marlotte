use marlotte_approvals::hosted::session::threads::Conversation;
use marlotte_engine_api::MessageKind;
use marlotte_engine_client::bound_thread::{
    EventStop, Opening as Pending, Subscription, SubscriptionError, ThreadError, ThreadWake,
};
use napi_derive::napi;
use serde_json::json;
use std::sync::Arc;
use std::sync::Mutex as Lock;

fn fault<T>(_: T) -> napi::Error {
    napi::Error::from_reason("Thread unavailable")
}
/// The main process receives this only from an enrolled native launch.
/// Looking up an existing thread cannot create one. Keep the original key
/// and exact arguments for reconciliation if an explicit open loses its reply.
#[napi]
pub struct SessionThreads {
    access: marlotte_approvals::hosted::session::threads::Messaging,
}
impl SessionThreads {
    pub fn new(
        session: &marlotte_approvals::hosted::session::Session,
        holder: &marlotte_engine_api::RoleHolder,
    ) -> napi::Result<Self> {
        Ok(Self {
            access: session.desktop_messaging(holder).map_err(fault)?,
        })
    }
}
#[napi]
impl SessionThreads {
    #[napi]
    pub fn holder(&self) -> napi::Result<String> {
        let (ship, role, binding, epoch) = self.access.holder().map_err(fault)?;
        Ok(json!({ "ship":ship, "role":role, "binding":binding, "epoch":epoch }).to_string())
    }

    #[napi]
    pub async fn conversation(
        &self,
        voyage: String,
        peer: String,
        thread: String,
    ) -> napi::Result<ThreadEndpoint> {
        let route = self
            .access
            .conversation(&voyage, &peer, &thread)
            .await
            .map_err(fault)?;
        Ok(ThreadEndpoint::new(Arc::new(route)))
    }
    #[napi]
    pub async fn open_thread(
        &self,
        voyage: String,
        peer: String,
        subject: String,
        key: String,
    ) -> napi::Result<String> {
        encoded(self.access.open_thread(&voyage, &peer, subject, &key).await)
    }
}

/// Constructible only by the native session owner. Clones of the same
/// conversation share its cancellation and one event subscription slot.
#[napi]
pub struct ThreadEndpoint {
    route: Arc<Conversation>,
}
impl ThreadEndpoint {
    fn new(route: Arc<Conversation>) -> Self {
        Self { route }
    }
}
fn encoded(value: Result<marlotte_engine_api::Reply, ThreadError>) -> napi::Result<String> {
    serde_json::to_string(&value.map_err(fault)?).map_err(fault)
}
#[napi]
impl ThreadEndpoint {
    #[napi]
    pub fn identity(&self) -> napi::Result<String> {
        let (target, thread) = self.route.identity().map_err(fault)?;
        let (role, peer) = self.route.participants();
        Ok(json!({
            "ship":target.scope.ship,"voyage":target.scope.voyage,"thread":thread,
            "role":{"name":target.role,"id":role},"peer":peer,
            "binding":target.binding,"epoch":target.epoch
        })
        .to_string())
    }

    #[napi]
    pub async fn listing(&self) -> napi::Result<String> {
        encoded(self.route.listing().await)
    }
    #[napi]
    pub async fn read_page(&self, after: String, limit: f64) -> napi::Result<String> {
        let cursor = after.parse::<u64>().map_err(fault)?;
        if cursor.to_string() != after
            || cursor > 9_007_199_254_740_991
            || !(1.0..=500.0).contains(&limit)
            || limit.fract() != 0.0
        {
            return Err(fault(()));
        }
        encoded(self.route.read_page(cursor, limit as u32).await)
    }
    #[napi]
    pub async fn pending_posts(&self) -> napi::Result<String> {
        serde_json::to_string(&self.route.pending_posts().await.map_err(fault)?).map_err(fault)
    }
    #[napi]
    pub async fn acknowledge_post(&self, text: String) -> napi::Result<()> {
        let intent = serde_json::from_str(&text).map_err(fault)?;
        self.route.acknowledge_post(&intent).await.map_err(fault)
    }
    #[napi]
    pub async fn lookup(&self, key: String) -> napi::Result<String> {
        encoded(self.route.lookup(&key).await)
    }
    #[napi]
    pub async fn post(
        &self,
        body: String,
        kind: String,
        reply_to: Option<String>,
        key: String,
    ) -> napi::Result<String> {
        let kind: MessageKind = serde_json::from_value(json!(kind)).map_err(fault)?;
        encoded(self.route.post(body, kind, reply_to, &key).await)
    }
    #[napi]
    pub fn begin(&self) -> napi::Result<Opening> {
        let opening = self.route.begin_events().map_err(fault)?;
        Ok(Opening {
            stop: opening.stop_handle(),
            pending: Lock::new(Some(opening)),
        })
    }
}
#[napi]
pub struct Opening {
    stop: EventStop,
    pending: Lock<Option<Pending>>,
}
#[napi]
impl Opening {
    #[napi]
    pub fn cancel(&self) {
        self.stop.cancel();
    }
    #[napi]
    pub async fn open(&self) -> napi::Result<Option<Feed>> {
        let pending = self
            .pending
            .lock()
            .map_err(fault)?
            .take()
            .ok_or_else(|| fault(()))?;
        match pending.open().await {
            Ok(stream) => Ok(Some(Feed { stream })),
            Err(SubscriptionError::Engine(ThreadError::InvalidSession)) => Ok(None),
            Err(e) => Err(fault(e)),
        }
    }
}
#[napi]
pub struct Feed {
    stream: Subscription,
}
#[napi]
impl Feed {
    #[napi]
    pub fn identity(&self) -> napi::Result<String> {
        let (thread, binding, epoch) = self.stream.identity().map_err(fault)?;
        Ok(json!({"thread":thread,"binding":binding,"epoch":epoch}).to_string())
    }
    #[napi]
    pub fn close(&self) {
        self.stream.close();
    }
    #[napi]
    pub async fn next(&self) -> napi::Result<String> {
        let (value, event) = match self.stream.next_hint().await {
            Ok((ThreadWake::Posted(seq), cursor)) => (seq.to_string(), cursor),
            Ok((ThreadWake::CatchUp, cursor)) => ("catch-up".into(), cursor),
            Err(SubscriptionError::Closed) => ("closed".into(), None),
            Err(SubscriptionError::Engine(ThreadError::InvalidSession)) => ("invalid".into(), None),
            Err(SubscriptionError::Engine(_)) => ("disconnected".into(), None),
            Err(SubscriptionError::Busy) => return Err(fault(())),
        };
        Ok(json!({"value":value,"event":event}).to_string())
    }
}
