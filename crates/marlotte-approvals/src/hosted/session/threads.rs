//! Main-only capabilities. A caller can select an existing Voyage thread but
//! cannot supply a client, credential, Ship or acting role.
use super::{Gate, Session};
use marlotte_engine_api::{MessageKind, PostMessage, ReadThread, Reply, RoleHolder, ThreadScope};
use marlotte_engine_client::bound_thread::{
    BoundThread, Opening, SubscriptionError, ThreadError, ThreadTarget,
};
use std::sync::{Arc, Mutex, Weak};

#[derive(Default)]
pub(super) struct Routes(Vec<Weak<BoundThread>>);

impl Routes {
    pub(super) fn stop(&mut self) {
        for route in self.0.drain(..).filter_map(|r| r.upgrade()) {
            route.stop_events();
        }
    }

    fn share(&mut self, route: BoundThread) -> Arc<BoundThread> {
        self.0.retain(|r| r.strong_count() != 0);
        for current in self.0.iter().filter_map(Weak::upgrade) {
            if current.thread() == route.thread() {
                return current;
            }
        }
        let route = Arc::new(route);
        self.0.push(Arc::downgrade(&route));
        route
    }
}

impl Gate {
    fn live_file(&mut self) -> Result<Arc<super::super::Pending>, ThreadError> {
        if self.stopped || !self.active {
            return Err(ThreadError::InvalidSession);
        }
        match self.publication.upgrade() {
            Some(file) if file.verify().is_ok() => Ok(file),
            _ => {
                self.invalidate();
                Err(ThreadError::InvalidSession)
            }
        }
    }
}

// Dispatch belongs to the host even if its caller drops the reply future.
// Keep the publication locked through completion. The caller retains its
// original key and intent for reconciliation, including after a timeout.
async fn dispatch<F>(gate: &Arc<Mutex<Gate>>, write: F) -> Result<Reply, ThreadError>
where
    F: std::future::Future<Output = Result<Reply, ThreadError>> + Send + 'static,
{
    let gate = gate.clone();
    let (file, permit) = {
        let mut state = gate.lock().map_err(|_| ThreadError::InvalidSession)?;
        let file = state.live_file()?;
        let permit = state
            .writes
            .clone()
            .try_read_owned()
            .map_err(|_| ThreadError::InvalidSession)?;
        (file, permit)
    };
    tokio::spawn(async move {
        let (_file, _permit) = (file, permit);
        gate.lock()
            .map_err(|_| ThreadError::InvalidSession)?
            .live_file()?;
        let result = write.await;
        gate.lock()
            .map_err(|_| ThreadError::Unconfirmed)?
            .live_file()
            .map_err(|_| ThreadError::Unconfirmed)?;
        result
    })
    .await
    .map_err(|_| ThreadError::Unconfirmed)?
}

/// No raw client or reusable event source escapes the session.
pub struct Conversation {
    gate: Arc<Mutex<Gate>>,
    route: Arc<BoundThread>,
}

impl Session {
    fn thread_client(&self) -> Result<marlotte_engine_client::EngineClient, ThreadError> {
        let mut gate = self.gate.lock().map_err(|_| ThreadError::InvalidSession)?;
        gate.live_file()?
            .binding_client(&self.home)
            .map_err(|_| ThreadError::InvalidSession)
    }

    fn target(&self, voyage: &str, peer: &str, holder: &RoleHolder) -> ThreadTarget {
        ThreadTarget {
            scope: ThreadScope {
                ship: self.ship.clone(),
                voyage: Some(voyage.into()),
            },
            role: self.role.clone(),
            peer: peer.into(),
            binding: holder.binding.clone(),
            epoch: holder.epoch,
            thread: None,
        }
    }

    /// Explicit creation only. Discovery never opens a thread as a side effect.
    pub async fn open_thread(
        &self,
        voyage: &str,
        peer: &str,
        holder: &RoleHolder,
        subject: String,
        key: &str,
    ) -> Result<Reply, ThreadError> {
        let client = self.thread_client()?;
        let prepared = client
            .prepare_thread(self.target(voyage, peer, holder))
            .await?;
        let key = key.to_owned();
        dispatch(
            &self.gate,
            async move { prepared.open(subject, &key).await },
        )
        .await
    }

    /// Trusted host metadata, never a renderer request. The binding must match
    /// both the pinned credential and the current holder in the Engine.
    pub async fn conversation(
        &self,
        voyage: &str,
        peer: &str,
        thread: &str,
        holder: &RoleHolder,
    ) -> Result<Conversation, ThreadError> {
        let client = self.thread_client()?;
        let mut target = self.target(voyage, peer, holder);
        target.thread = Some(thread.into());
        let route = client.bound_thread(target).await?;
        let mut gate = self.gate.lock().map_err(|_| ThreadError::InvalidSession)?;
        gate.live_file()?;
        Ok(Conversation {
            gate: self.gate.clone(),
            route: gate.routes.share(route),
        })
    }
}

impl Conversation {
    fn check(&self) -> Result<(), ThreadError> {
        self.gate
            .lock()
            .map_err(|_| ThreadError::InvalidSession)?
            .live_file()?;
        Ok(())
    }

    pub fn participants(&self) -> (&str, &str) {
        self.route.participants()
    }

    pub fn begin_events(&self) -> Result<Opening, SubscriptionError> {
        let mut gate = self.gate.lock().map_err(|_| SubscriptionError::Closed)?;
        gate.live_file().map_err(SubscriptionError::Engine)?;
        self.route.begin_events()
    }

    pub async fn listing(&self) -> Result<Reply, ThreadError> {
        self.check()?;
        let reply = self.route.listing().await?;
        self.check()?;
        Ok(reply)
    }

    async fn fetch(
        &self,
        after: Option<u64>,
        limit: Option<u32>,
        key: Option<String>,
    ) -> Result<Reply, ThreadError> {
        self.check()?;
        let reply = self
            .route
            .read(ReadThread {
                thread: self.route.thread().into(),
                after,
                limit,
                key,
            })
            .await?;
        self.check()?;
        Ok(reply)
    }

    pub async fn read_page(&self, after: u64, limit: u32) -> Result<Reply, ThreadError> {
        self.fetch(Some(after), Some(limit), None).await
    }

    pub async fn lookup(&self, key: &str) -> Result<Reply, ThreadError> {
        self.fetch(None, None, Some(key.into())).await
    }

    /// A stopped in-flight post might have committed. Only recover with its
    /// original key and compare the saved intent before reporting success.
    pub async fn post(
        &self,
        body: String,
        kind: MessageKind,
        reply_to: Option<String>,
        key: &str,
    ) -> Result<Reply, ThreadError> {
        let key = key.to_owned();
        let route = self.route.clone();
        let input = PostMessage {
            thread: route.thread().into(),
            body,
            kind,
            reply_to,
            refs: vec![],
            corrects: None,
        };
        dispatch(&self.gate, async move { route.post(input, &key).await }).await
    }
}
