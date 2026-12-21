//! Main-only capabilities. A caller can select an existing Voyage thread but
//! cannot supply a client, credential, Ship or acting role.
pub mod outbox;
use super::{Gate, Session};
use marlotte_engine_api::{MessageKind, PostMessage, ReadThread, Reply, RoleHolder, ThreadScope};
use marlotte_engine_client::bound_thread::{
    BoundThread, Opening, SubscriptionError, ThreadError, ThreadTarget,
};
use outbox::Intent;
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
    fn current_file(
        &mut self,
        generation: &Arc<()>,
    ) -> Result<Arc<super::super::Pending>, ThreadError> {
        if !Arc::ptr_eq(&self.generation, generation) {
            return Err(ThreadError::InvalidSession);
        }
        self.live_file()
    }

    fn live_file(&mut self) -> Result<Arc<super::super::Pending>, ThreadError> {
        if self.stopped || !self.active {
            return Err(ThreadError::InvalidSession);
        }
        self.check_store()
            .map_err(|_| ThreadError::InvalidSession)?;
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
async fn dispatch<F, T: Send + 'static>(
    gate: &Arc<Mutex<Gate>>,
    generation: &Arc<()>,
    write: F,
) -> Result<T, ThreadError>
where
    F: std::future::Future<Output = Result<T, ThreadError>> + Send + 'static,
{
    let generation = generation.clone();
    let gate = gate.clone();
    let (file, permit) = {
        let mut state = gate.lock().map_err(|_| ThreadError::InvalidSession)?;
        let file = state.current_file(&generation)?;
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
            .current_file(&generation)?;
        let result = write.await;
        gate.lock()
            .map_err(|_| ThreadError::Unconfirmed)?
            .current_file(&generation)
            .map_err(|_| ThreadError::Unconfirmed)?;
        result
    })
    .await
    .map_err(|_| ThreadError::Unconfirmed)?
}

/// No raw client or reusable event source escapes the session.
pub struct Conversation {
    posts: Option<Arc<outbox::Store>>,
    generation: Arc<()>,
    gate: Arc<Mutex<Gate>>,
    route: Arc<BoundThread>,
}

impl Session {
    /// The desktop bridge cannot reuse a legacy session prepared without
    /// the supervisor's protected root and its enrolled post store.
    pub fn desktop_messaging(&self, holder: &RoleHolder) -> Result<Messaging, ThreadError> {
        let mut gate = self.gate.lock().map_err(|_| ThreadError::InvalidSession)?;
        gate.required_posts
            .as_ref()
            .ok_or(ThreadError::InvalidSession)?;
        gate.live_file()?;
        Ok(self.pinned(holder, gate.generation.clone()))
    }

    /// Pin the host's expected holder without retaining the launch owner.
    /// Each operation still verifies the live publication and Engine binding.
    pub fn messaging(&self, holder: &RoleHolder) -> Messaging {
        let gate = self.gate.lock().unwrap_or_else(|e| e.into_inner());
        self.pinned(holder, gate.generation.clone())
    }

    /// Lose all thread capabilities on an unverified supervisor observation.
    /// A later successful check can issue new handles, never revive old ones.
    pub fn revoke_threads(&self) {
        let mut gate = self.gate.lock().unwrap_or_else(|e| e.into_inner());
        gate.generation = Arc::new(());
        gate.routes.stop();
    }

    fn pinned(&self, holder: &RoleHolder, generation: Arc<()>) -> Messaging {
        Messaging {
            generation,
            gate: self.gate.clone(),
            posts: self.posts.clone(),
            home: self.home.clone(),
            ship: self.ship.clone(),
            role: self.role.clone(),
            binding: holder.binding.clone(),
            epoch: holder.epoch,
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
        self.messaging(holder)
            .open_thread(voyage, peer, subject, key)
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
        self.messaging(holder)
            .conversation(voyage, peer, thread)
            .await
    }
}

/// Session-scoped access. No worker sender, strong publication reference,
/// reusable credential or authority to keep the host alive after Stop.
pub struct Messaging {
    generation: Arc<()>,
    gate: Arc<Mutex<Gate>>,
    posts: Option<Arc<outbox::Store>>,
    home: std::path::PathBuf,
    ship: String,
    role: String,
    binding: String,
    epoch: u32,
}

impl Messaging {
    /// The immutable launch pin. A caller can compare a persisted opening
    /// before retry. Engine authorization still runs on every dispatch.
    pub fn holder(&self) -> Result<(&str, &str, &str, u32), ThreadError> {
        self.gate
            .lock()
            .map_err(|_| ThreadError::InvalidSession)?
            .current_file(&self.generation)?;
        Ok((&self.ship, &self.role, &self.binding, self.epoch))
    }

    fn thread_client(&self) -> Result<marlotte_engine_client::EngineClient, ThreadError> {
        let mut gate = self.gate.lock().map_err(|_| ThreadError::InvalidSession)?;
        gate.current_file(&self.generation)?
            .binding_client(&self.home)
            .map_err(|_| ThreadError::InvalidSession)
    }

    fn target(&self, voyage: &str, peer: &str) -> ThreadTarget {
        ThreadTarget {
            scope: ThreadScope {
                ship: self.ship.clone(),
                voyage: Some(voyage.into()),
            },
            role: self.role.clone(),
            peer: peer.into(),
            binding: self.binding.clone(),
            epoch: self.epoch,
            thread: None,
        }
    }

    /// Explicit creation only. Discovery never opens a thread as a side effect.
    pub async fn open_thread(
        &self,
        voyage: &str,
        peer: &str,
        subject: String,
        key: &str,
    ) -> Result<Reply, ThreadError> {
        let client = self.thread_client()?;
        let prepared = client.prepare_thread(self.target(voyage, peer)).await?;
        let key = key.to_owned();
        dispatch(&self.gate, &self.generation, async move {
            prepared.open(subject, &key).await
        })
        .await
    }

    /// Trusted host metadata, never a renderer request. The binding must match
    /// both the pinned credential and the current holder in the Engine.
    pub async fn conversation(
        &self,
        voyage: &str,
        peer: &str,
        thread: &str,
    ) -> Result<Conversation, ThreadError> {
        let client = self.thread_client()?;
        let mut target = self.target(voyage, peer);
        target.thread = Some(thread.into());
        let route = client.bound_thread(target).await?;
        let mut gate = self.gate.lock().map_err(|_| ThreadError::InvalidSession)?;
        gate.current_file(&self.generation)?;
        Ok(Conversation {
            generation: self.generation.clone(),
            posts: self.posts.clone(),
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
            .current_file(&self.generation)?;
        Ok(())
    }

    /// Main uses this verified identity to construct the desktop route.
    pub fn identity(&self) -> Result<(&ThreadTarget, &str), ThreadError> {
        self.check()?;
        Ok((self.route.target(), self.route.thread()))
    }

    pub fn participants(&self) -> (&str, &str) {
        self.route.participants()
    }

    pub fn begin_events(&self) -> Result<Opening, SubscriptionError> {
        let mut gate = self.gate.lock().map_err(|_| SubscriptionError::Closed)?;
        gate.current_file(&self.generation)
            .map_err(SubscriptionError::Engine)?;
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

    fn store(&self) -> Result<&outbox::Store, ThreadError> {
        self.posts.as_deref().ok_or(ThreadError::Unconfirmed)
    }

    /// Revalidate the role at the Engine before exposing its private pending
    /// messages to main. Never expose the directory or other threads.
    pub async fn pending_posts(&self) -> Result<Vec<Intent>, ThreadError> {
        if !self.listing().await?.ok {
            return Err(ThreadError::InvalidSession);
        }
        let pending = self
            .store()?
            .pending(self.participants().0, self.route.thread())
            .map_err(|_| ThreadError::Unconfirmed)?;
        self.check()?;
        Ok(pending)
    }

    /// Main acknowledges only after recording the outcome. Check the actual
    /// message rather than trusting a claimed success or a matching key alone.
    pub async fn acknowledge_post(&self, intent: &Intent) -> Result<(), ThreadError> {
        self.settle(intent, None).await
    }

    /// Explicit confirmation that main has recorded a conflict, not a send.
    /// A stale or unrelated message ID must never clear a pending body.
    pub async fn acknowledge_conflict(
        &self,
        intent: &Intent,
        existing_message: &str,
    ) -> Result<(), ThreadError> {
        self.settle(intent, Some(existing_message)).await
    }

    async fn settle(&self, intent: &Intent, conflict: Option<&str>) -> Result<(), ThreadError> {
        if intent.thread != self.route.thread() {
            return Err(ThreadError::WrongThread);
        }
        let result = self
            .lookup(&intent.key)
            .await?
            .into_result::<marlotte_engine_api::ThreadsRead>()
            .map_err(|_| ThreadError::Unconfirmed)?;
        let [m] = result.messages.as_slice() else {
            return Err(ThreadError::Unconfirmed);
        };
        if result.thread != intent.thread
            || result.next_after.is_some()
            || m.from != self.participants().0
            || m.message.is_empty()
        {
            return Err(ThreadError::Unconfirmed);
        }
        let matches = m.kind == intent.kind
            && m.body == intent.body
            && m.reply_to == intent.reply_to
            && m.refs.is_empty()
            && m.corrects.is_none();
        match conflict {
            None if matches => {}
            Some(id) if !matches && id == m.message => {}
            _ => return Err(ThreadError::Unconfirmed),
        }
        self.check()?;
        self.store()?
            .clear(self.participants().0, intent)
            .map_err(|_| ThreadError::Unconfirmed)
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
        let intent = self.stage_post(body, kind, reply_to, key)?;
        self.send_staged(&intent, false).await
    }

    /// Make an explicit send durable before attempting dispatch. No send on
    /// reopen, including for an intent interrupted immediately after this call.
    pub fn stage_post(
        &self,
        body: String,
        kind: MessageKind,
        reply_to: Option<String>,
        key: &str,
    ) -> Result<Intent, ThreadError> {
        self.check()?;
        if key.is_empty() || key.len() > 128 || !key.bytes().all(|b| b.is_ascii_graphic()) {
            return Err(ThreadError::InvalidKey);
        }
        if body.trim().is_empty() || body.len() > 4096 {
            return Err(ThreadError::Unconfirmed);
        }
        let intent = Intent {
            thread: self.route.thread().into(),
            key: key.into(),
            kind,
            body,
            reply_to,
        };
        self.store()?
            .stage(self.participants().0, intent.clone())
            .map_err(|_| ThreadError::Unconfirmed)?;
        Ok(intent)
    }

    /// Only an explicit retry of the exact pending message. A positive lookup
    /// must be reconciled, never treated as another request to dispatch.
    pub async fn retry_post(&self, intent: &Intent) -> Result<Reply, ThreadError> {
        self.send_staged(intent, true).await
    }

    async fn send_staged(&self, intent: &Intent, retry: bool) -> Result<Reply, ThreadError> {
        self.check()?;
        if intent.thread != self.route.thread() {
            return Err(ThreadError::WrongThread);
        }
        let store = self.posts.clone().ok_or(ThreadError::Unconfirmed)?;
        let role = self.participants().0.to_owned();
        let lock = store
            .lock(&role, intent)
            .map_err(|_| ThreadError::Unconfirmed)?;
        if retry {
            let found = self
                .lookup(&intent.key)
                .await?
                .into_result::<marlotte_engine_api::ThreadsRead>()
                .map_err(|_| ThreadError::Unconfirmed)?;
            if found.thread != intent.thread
                || found.next_after.is_some()
                || !found.messages.is_empty()
            {
                return Err(ThreadError::Unconfirmed);
            }
        }
        let intent = intent.clone();
        let route = self.route.clone();
        let (reply, intent, lock) = dispatch(&self.gate, &self.generation, async move {
            let input = PostMessage {
                thread: route.thread().into(),
                body: intent.body.clone(),
                kind: intent.kind,
                reply_to: intent.reply_to.clone(),
                refs: vec![],
                corrects: None,
            };
            let reply = route.post(input, &intent.key).await?;
            Ok((reply, intent, lock))
        })
        .await?;
        // Settle in the receiving future only. If it was dropped, or the
        // launch lost verification during dispatch, recovery still owns the intent.
        let mut gate = self.gate.lock().map_err(|_| ThreadError::Unconfirmed)?;
        gate.current_file(&self.generation)
            .map_err(|_| ThreadError::Unconfirmed)?;
        // Only a checked, key-bound definitive negative settles a refusal.
        // Transport errors and revoked authority are always left pending.
        if !reply.ok
            && reply.error.as_ref().is_some_and(|e| {
                e.code.as_str() == "bad_input"
                    || (e.code.as_str() == "refused"
                        && e.details.get("reason").and_then(|r| r.as_str())
                            == Some("idempotency_key_reused"))
            })
        {
            store
                .clear_locked(&role, &intent, &lock)
                .map_err(|_| ThreadError::Unconfirmed)?;
        }
        Ok(reply)
    }
}
