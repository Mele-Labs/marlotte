//! Owned handles for native main. Each launch has its own worker and stop gate.
//! A lost handle never reports process exit. Durable reservations survive it.
use super::{
    decision::{Button, Stop},
    HostedExit, Published,
};
use crate::{Approvals, Outcome};
use marlotte_engine_api::RoleHolder;
use std::sync::{Arc, Mutex};
use tokio::sync::{mpsc, oneshot, OwnedMutexGuard};

pub mod desktop;
pub mod threads;

pub enum Start {
    Fresh {
        provider: String,
        harness: String,
        label: String,
    },
    Resume {
        claim: String,
        request: String,
        holder: RoleHolder,
    },
}

type Answer = (Button, oneshot::Sender<Option<Outcome>>);
type Slot = Arc<Mutex<Option<oneshot::Sender<Answer>>>>;

/// The display copy and the callback are paired by possession, never by a renderer ID.
pub struct Review {
    facts: serde_json::Value,
    slot: Slot,
    _exclusive: OwnedMutexGuard<()>,
}
impl Review {
    pub fn facts(&self) -> &serde_json::Value {
        &self.facts
    }
    pub async fn finish(self, button: Button) -> Result<Option<Outcome>, Outcome> {
        let send = self
            .slot
            .lock()
            .map_err(|_| Outcome::Unknown)?
            .take()
            .ok_or(Outcome::Changed)?;
        let (tx, rx) = oneshot::channel();
        send.send((button, tx)).map_err(|_| Outcome::Changed)?;
        rx.await.map_err(|_| Outcome::Unknown)
    }
}
impl Drop for Review {
    fn drop(&mut self) {
        if let Ok(mut s) = self.slot.lock() {
            s.take();
        }
    }
}

#[derive(Default)]
struct Gate {
    // Desktop launches require the enrolled outbox throughout the session.
    required_posts: Option<Arc<threads::outbox::Store>>,
    stopped: bool,
    active: bool,
    submitted: bool,
    spawned: bool,
    // Only the worker retains the lock. Activation must check its original
    // open file even if a replacement has the same name and permissions.
    publication: std::sync::Weak<super::Pending>,
    generation: Arc<()>,
    routes: threads::Routes,
    writes: Arc<tokio::sync::RwLock<()>>,
    stop: Option<Stop>,
    pending: Option<Slot>,
}

impl Gate {
    fn check_store(&mut self) -> Result<(), Outcome> {
        if let Some(store) = &self.required_posts {
            if let Err(e) = store.verify() {
                self.invalidate();
                return Err(e);
            }
        }
        Ok(())
    }

    fn invalidate(&mut self) {
        self.stopped = true;
        if let Some(stop) = &self.stop {
            stop.invalidate();
        }
        self.routes.stop();
        if let Some(slot) = self.pending.take() {
            slot.lock().unwrap_or_else(|e| e.into_inner()).take();
        }
    }
}

enum Command {
    Record(Option<u32>, oneshot::Sender<()>),
    Present(
        OwnedMutexGuard<()>,
        oneshot::Sender<Result<Review, Outcome>>,
    ),
    Exit,
}
pub struct Session {
    posts: Option<Arc<threads::outbox::Store>>,
    home: std::path::PathBuf,
    ship: String,
    role: String,
    claim: String,
    request: String,
    gate: Arc<Mutex<Gate>>,
    exclusive: Arc<tokio::sync::Mutex<()>>,
    send: mpsc::Sender<Command>,
    task: Option<tokio::task::JoinHandle<Outcome>>,
}

impl Session {
    /// The caller supplies trusted connector settings and the enrolled client.
    /// No credential, launch path or process ID is returned to the renderer.
    pub async fn prepare(app: Arc<Approvals>, role: String, start: Start) -> Result<Self, Outcome> {
        Self::prepare_inner(app, role, start, None).await
    }

    async fn prepare_inner(
        app: Arc<Approvals>,
        role: String,
        start: Start,
        required_posts: Option<Arc<threads::outbox::Store>>,
    ) -> Result<Self, Outcome> {
        let posts = required_posts
            .clone()
            .or_else(|| threads::outbox::Store::open(&app, false).ok().map(Arc::new));
        let home = app.client.home().to_owned();
        let ship = app.ship.clone();
        let role_name = role.clone();
        let gate = Arc::new(Mutex::new(Gate {
            required_posts: required_posts.clone(),
            ..Gate::default()
        }));
        let control = gate.clone();
        let (send, rx) = mpsc::channel(1);
        let (ready, wait) = oneshot::channel();
        let (accept, accepted) = oneshot::channel();
        let task = tokio::spawn(async move {
            let result = prepare(&app, &role, start, required_posts.as_deref()).await;
            let (claim, request, published) = match result {
                Ok(value) => value,
                Err(e) => return e,
            };
            // Until the receiving future acknowledges the handoff, the trusted
            // host cannot have spawned. Cancellation here is conclusive.
            if ready.send((claim, request)).is_err() || accepted.await.is_err() {
                return match published.never_spawned() {
                    Ok(guard) => guard.confirmed_exit().await,
                    Err(e) => e,
                };
            }
            run(published, control, rx).await.unwrap_or_else(|e| e)
        });
        let Ok((claim, request)) = wait.await else {
            return Err(task.await.unwrap_or(Outcome::Unknown));
        };
        // No suspension between acknowledgment and returning the only handle.
        accept.send(()).map_err(|_| Outcome::Unknown)?;
        Ok(Self {
            posts,
            home,
            ship,
            role: role_name,
            claim,
            request,
            gate,
            exclusive: Arc::default(),
            send,
            task: Some(task),
        })
    }
    pub fn claim(&self) -> &str {
        &self.claim
    }
    pub fn request(&self) -> &str {
        &self.request
    }

    /// Call once even if stopped during start. None means conclusively never spawned.
    pub async fn record_process(&self, pid: Option<u32>) -> Result<(), Outcome> {
        {
            let mut gate = self.gate.lock().map_err(|_| Outcome::Unknown)?;
            if gate.submitted {
                return Err(Outcome::Changed);
            }
            gate.submitted = true;
        }
        let (tx, rx) = oneshot::channel();
        self.send
            .try_send(Command::Record(pid, tx))
            .map_err(|_| Outcome::Changed)?;
        rx.await.map_err(|_| Outcome::Unknown)?;
        // Only the receiving future can enable activation. A timeout leaves
        // the worker alive for exit, never authorized for owner review.
        self.gate.lock().map_err(|_| Outcome::Unknown)?.spawned = pid.is_some();
        Ok(())
    }
    pub fn activate(&self) -> Result<(), Outcome> {
        let mut gate = self.gate.lock().map_err(|_| Outcome::Unknown)?;
        if gate.active || gate.stopped || !gate.spawned || self.send.is_closed() {
            return Err(Outcome::Changed);
        }
        if let Err(e) = gate
            .publication
            .upgrade()
            .ok_or(Outcome::Changed)
            .and_then(|file| file.verify())
        {
            gate.invalidate();
            return Err(e);
        }
        gate.check_store()?;
        if let Some(stop) = &gate.stop {
            stop.activate()?;
        }
        gate.active = true;
        Ok(())
    }
    /// Stop is synchronous even while a native sheet or Engine call is pending.
    /// An already dispatched decision still needs reconciliation.
    pub fn invalidate(&self) {
        let mut gate = self.gate.lock().unwrap_or_else(|e| e.into_inner());
        gate.invalidate();
    }
    pub async fn present(&self) -> Result<Review, Outcome> {
        let permit = self
            .exclusive
            .clone()
            .try_lock_owned()
            .map_err(|_| Outcome::Changed)?;
        {
            let mut g = self.gate.lock().map_err(|_| Outcome::Unknown)?;
            g.check_store()?;
            if !g.active || g.stopped || g.stop.is_none() {
                return Err(Outcome::Changed);
            }
        }
        let (tx, rx) = oneshot::channel();
        self.send
            .try_send(Command::Present(permit, tx))
            .map_err(|_| Outcome::Changed)?;
        rx.await.map_err(|_| Outcome::Unknown)?
    }
    /// Call only on confirmed exit. The process group is checked again in Rust.
    pub async fn confirmed_exit(mut self) -> Outcome {
        self.invalidate();
        if self.send.send(Command::Exit).await.is_err() {
            return Outcome::Unknown;
        }
        self.task
            .take()
            .expect("owned worker")
            .await
            .unwrap_or(Outcome::Unknown)
    }
}
impl Drop for Session {
    fn drop(&mut self) {
        self.invalidate();
    }
}

async fn prepare<'a>(
    app: &'a Approvals,
    role: &str,
    start: Start,
    required: Option<&threads::outbox::Store>,
) -> Result<(String, String, Published<'a>), Outcome> {
    let host = app.hosting().await?;
    if let Some(store) = required {
        store.verify()?;
    }
    let (claim, request, published) = match start {
        Start::Fresh {
            provider,
            harness,
            label,
        } => {
            let launch = host.launch(role, &provider, &harness, &label).await?;
            let claim = launch.claim().to_owned();
            let request = launch.request().to_owned();
            let (_, published) = launch.publish().await?;
            (claim, request, published)
        }
        Start::Resume {
            claim,
            request,
            holder,
        } => {
            let published = host.resume(role, &claim, &request, &holder).await?;
            (claim, request, published)
        }
    };
    if required.is_some_and(|store| store.verify().is_err())
        || !matches!(super::Hosting(app).reservation(role),Ok(Some((ref c, ref r))) if c==&claim && r==&request)
    {
        if let Ok(guard) = published.never_spawned() {
            let _ = guard.confirmed_exit().await;
        }
        return Err(Outcome::Unknown);
    }
    Ok((claim, request, published))
}

enum Process<'a> {
    Review(super::decision::Registered<'a>),
    NoReview(HostedExit<'a>),
}
async fn run(
    published: Published<'_>,
    gate: Arc<Mutex<Gate>>,
    mut rx: mpsc::Receiver<Command>,
) -> Result<Outcome, Outcome> {
    let Some(Command::Record(pid, ack)) = rx.recv().await else {
        return Err(Outcome::Unknown);
    };
    let publication = Arc::downgrade(published.0.lock.as_ref().ok_or(Outcome::Changed)?);
    let (mut process, stop) = match pid {
        Some(pid) if !published.0.resumed => {
            let (registered, stop) = published.register_for_review(pid)?;
            (Process::Review(registered), Some(stop))
        }
        Some(pid) => (Process::NoReview(published.spawned(pid)?), None),
        None => (Process::NoReview(published.never_spawned()?), None),
    };
    {
        let mut g = gate.lock().map_err(|_| Outcome::Unknown)?;
        g.publication = publication;
        g.stop = stop;
        if g.stopped {
            if let Some(s) = &g.stop {
                s.invalidate();
            }
        }
    }
    let _ = ack.send(());
    while let Some(command) = rx.recv().await {
        match command {
            Command::Record(..) => continue,
            Command::Exit => {
                // Stop already excludes new writes. Wait behind calls admitted
                // before Stop, including calls whose JS receiver disappeared.
                let writes = gate.lock().map_err(|_| Outcome::Unknown)?.writes.clone();
                let _drained = writes.write().await;
                return Ok(match process {
                    Process::Review(live) => live.confirmed_exit().await,
                    Process::NoReview(guard) => guard.confirmed_exit().await,
                });
            }
            Command::Present(permit, tx) => {
                let Process::Review(live) = &mut process else {
                    continue;
                };
                let prompt = match live.present().await {
                    Ok(prompt) => prompt,
                    Err(e) => {
                        let _ = tx.send(Err(e));
                        continue;
                    }
                };
                let (answer, receive) = oneshot::channel();
                let slot = Arc::new(Mutex::new(Some(answer)));
                {
                    let mut g = gate.lock().map_err(|_| Outcome::Unknown)?;
                    if g.stopped || g.check_store().is_err() {
                        let _ = tx.send(Err(Outcome::Changed));
                        continue;
                    }
                    g.pending = Some(slot.clone());
                }
                let _ = tx.send(Ok(Review {
                    facts: prompt.display_facts(),
                    slot,
                    _exclusive: permit,
                }));
                if let Ok((button, reply)) = receive.await {
                    let result = prompt
                        .finish_checked(button, || {
                            gate.lock().map_err(|_| Outcome::Unknown)?.check_store()
                        })
                        .await;
                    let _ = reply.send(result);
                }
                gate.lock().map_err(|_| Outcome::Unknown)?.pending = None;
            }
        }
    }
    Err(Outcome::Unknown)
}
