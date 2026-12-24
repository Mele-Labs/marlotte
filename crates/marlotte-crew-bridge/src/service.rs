//! Native main owns the enrolled service. No JS constructor, raw Engine
//! client, credential, generic operation or filesystem authority crosses it.
#[cfg(any(feature = "messaging-review", feature = "messaging-rehearsal"))]
mod comparison;
mod conversation;
#[cfg(all(feature = "messaging-dialogue", feature = "messaging-rehearsal"))]
compile_error!("enrolled messaging cannot use rehearsal credentials");
#[cfg(any(feature = "messaging-dialogue", feature = "messaging-rehearsal"))]
mod dialogue;
mod layouts;
mod left_over;
mod pages;
mod release;
mod reports;
mod structure;
use crate::SessionThreads;
use marlotte_approvals::{
    enrollment::{Button, Review, Role},
    hosted::{
        decision::Button as Choice,
        session::{desktop::DesktopHost, Review as Question, Session, Start},
    },
    Approvals, Outcome,
};
use marlotte_engine_api::RoleHolder;
use napi::bindgen_prelude::{Either, Null};
use napi_derive::napi;
use std::{
    io::Write as _,
    path::{Path, PathBuf},
    sync::{
        atomic::{AtomicU32, Ordering},
        Arc, Mutex as Lock,
    },
};

fn fault<T>(_: T) -> napi::Error {
    napi::Error::from_reason("Crew hosting unavailable")
}
/// JavaScript still gets the one message. What went wrong goes to the app's stderr, so a crew that
/// does not open can be explained. An outcome holds no path, credential or message.
fn told(what: &str) -> impl FnOnce(Outcome) -> napi::Error + '_ {
    move |outcome| {
        let _ = writeln!(std::io::stderr(), "{what}: {outcome:?}");
        fault(outcome)
    }
}
static NEXT: AtomicU32 = AtomicU32::new(1);

#[napi]
pub struct NativeCrew {
    host: Arc<DesktopHost>,
    app: Arc<Approvals>,
    host_dir: PathBuf,
    repo: PathBuf,
    worktrees: PathBuf,
    pending: Lock<Option<(u32, Role)>>,
    #[cfg(any(feature = "messaging-review", feature = "messaging-rehearsal"))]
    comparison: Lock<Option<comparison::Pending>>,
    #[cfg(feature = "messaging-rehearsal")]
    limits: Lock<Option<comparison::LimitReview>>,
    opening: Lock<Option<std::fs::File>>,
}
impl NativeCrew {
    /// Only the trusted native bootstrap supplies the enrolled owner client.
    pub fn open(
        app: Arc<Approvals>,
        host_dir: &Path,
        repo: &Path,
        worktrees: &Path,
    ) -> napi::Result<Self> {
        let host = DesktopHost::open_enrolled(app.clone(), host_dir, repo, worktrees)
            .map_err(told("The crew's folders did not open"))?;
        Ok(Self {
            host: Arc::new(host),
            app,
            host_dir: host_dir.into(),
            repo: repo.into(),
            worktrees: worktrees.into(),
            pending: Lock::new(None),
            #[cfg(any(feature = "messaging-review", feature = "messaging-rehearsal"))]
            comparison: Lock::new(None),
            #[cfg(feature = "messaging-rehearsal")]
            limits: Lock::new(None),
            opening: Lock::new(None),
        })
    }
    async fn card(&self, role: Role) -> napi::Result<Card> {
        self.host.verify().map_err(fault)?;
        let existing = matches!(
            self.app.review_role(role).await.map_err(fault)?,
            Review::Existing(_)
        );
        let mut pending = self.pending.lock().map_err(fault)?;
        if pending.is_some() {
            return Err(fault(()));
        }
        let ticket = if existing {
            None
        } else {
            let id = NEXT
                .fetch_update(Ordering::SeqCst, Ordering::SeqCst, |n| n.checked_add(1))
                .map_err(fault)?;
            *pending = Some((id, role));
            Some(id)
        };
        Ok(Card {
            ship: self.host.scope().0.into(),
            role: role.name().into(),
            ticket,
            existing,
        })
    }
    fn take(&self, ticket: f64) -> napi::Result<Role> {
        let mut pending = self.pending.lock().map_err(fault)?;
        let (id, role) = (*pending).ok_or_else(|| fault(()))?;
        if f64::from(id) != ticket {
            return Err(fault(()));
        }
        *pending = None;
        Ok(role)
    }
}
#[napi(object)]
pub struct Card {
    pub ship: String,
    pub role: String,
    pub ticket: Option<u32>,
    pub existing: bool,
}
#[napi(object)]
pub struct LaunchInput {
    pub ship: String,
    pub role: String,
    pub provider: String,
    pub harness: String,
    pub label: String,
    pub saved: Option<Saved>,
}
#[napi(object)]
pub struct Saved {
    pub claim: String,
    pub request: String,
    pub role: String,
    pub ship: String,
    pub holder: Holder,
}
#[derive(Clone)]
#[napi(object)]
pub struct Holder {
    pub binding: String,
    pub epoch: f64,
    pub provider: String,
    pub harness: String,
    pub label: String,
    pub since: String,
}
impl Holder {
    fn checked(&self) -> napi::Result<RoleHolder> {
        if !(1.0..=f64::from(u32::MAX)).contains(&self.epoch)
            || self.epoch.fract() != 0.0
            || self.binding.is_empty()
        {
            return Err(fault(()));
        }
        Ok(RoleHolder {
            binding: self.binding.clone(),
            epoch: self.epoch as u32,
            provider: self.provider.clone(),
            harness: self.harness.clone(),
            label: self.label.clone(),
            since: self.since.clone(),
        })
    }
}
#[napi]
impl NativeCrew {
    /// Main compares its package pins. These inputs never select a client or path.
    #[napi]
    pub fn matches(
        &self,
        ship: String,
        home: String,
        host_dir: String,
        repo: String,
        worktrees: String,
    ) -> bool {
        let (name, path) = self.host.scope();
        name == ship
            && path.as_os_str() == home.as_str()
            && self.host_dir.as_os_str() == host_dir.as_str()
            && self.repo.as_os_str() == repo.as_str()
            && self.worktrees.as_os_str() == worktrees.as_str()
            && self
                .host
                .verify()
                .map_err(told("The crew's folders are not as they were"))
                .is_ok()
    }
    /// Bound service only. Never accepts a path or a caller from JavaScript.
    #[napi]
    pub async fn check_desktop(&self) -> napi::Result<bool> {
        self.host
            .check_desktop()
            .await
            .map_err(told("The Engine did not pass its check"))
    }

    /// One registry per enrolled Ship. Main retains this service through
    /// settlement. No caller-supplied lock path or early unlock operation.
    #[napi]
    pub fn reserve_openings(&self) -> napi::Result<bool> {
        let mut lease = self.opening.lock().map_err(fault)?;
        if lease.is_some() {
            return Err(fault(()));
        }
        *lease = Some(self.host.opening_lease().map_err(fault)?);
        Ok(true)
    }

    /// Read-only status for the trusted Crew menu. No prompt or binding.
    #[napi]
    pub async fn messaging_connections(&self) -> napi::Result<serde_json::Value> {
        use marlotte_approvals::native::Connection;
        self.host.verify().map_err(fault)?;
        let ([mate, engineer], supported) =
            self.app.messaging_connections().await.map_err(fault)?;
        self.host.verify().map_err(fault)?;
        let state = |value| match value {
            Connection::Missing => "missing",
            Connection::Vacant => "vacant",
            Connection::Held => "held",
            Connection::Multiple => "multiple",
            Connection::AutomaticVoyageWrites => "voyageWrites",
            Connection::Unverified => "unverified",
            Connection::Reviewable => "reviewable",
        };
        Ok(
            serde_json::json!({"ship":self.host.scope().0,"supported":supported,
            "firstMate":state(mate),"engineer":state(engineer)}),
        )
    }

    /// Read only. Unknown outcomes retain their marker and cannot be acknowledged.
    #[napi]
    pub async fn pending_decisions(&self) -> napi::Result<Vec<Decision>> {
        self.host.verify().map_err(fault)?;
        let mut decisions = Vec::new();
        for request in self.app.outstanding().map_err(fault)? {
            let outcome = self.app.reconcile(&request).await;
            decisions.push(Decision {
                app: self.app.clone(),
                request,
                outcome: Lock::new(Some(outcome)),
            });
        }
        self.host.verify().map_err(fault)?;
        Ok(decisions)
    }
    #[napi]
    pub async fn first_mate(&self) -> napi::Result<Card> {
        self.card(Role::FirstMate).await
    }
    #[napi]
    pub async fn engineer(&self) -> napi::Result<Card> {
        self.card(Role::Engineer).await
    }
    #[napi]
    pub fn cancel(&self, ticket: f64) -> napi::Result<()> {
        self.take(ticket).map(drop)
    }
    #[napi]
    pub async fn register(&self, ticket: f64) -> napi::Result<String> {
        let role = self.take(ticket)?;
        self.host.verify().map_err(fault)?;
        let Review::Missing(prompt) = self.app.review_role(role).await.map_err(fault)? else {
            return Err(fault(()));
        };
        Ok(prompt
            .finish(Button::Register)
            .await
            .map_err(fault)?
            .ok_or_else(|| fault(()))?
            .receipt)
    }
    #[napi]
    pub fn interrupted(&self, saved: Saved) -> napi::Result<Option<ExitProbe>> {
        if saved.ship != self.host.scope().0
            || !matches!(saved.role.as_str(), "first-mate" | "engineer")
        {
            return Err(fault(()));
        }
        saved.holder.checked()?;
        Ok(self
            .host
            .interrupted(saved.role, saved.claim, saved.request)
            .map_err(fault)?
            .map(|probe| ExitProbe {
                group: probe.group(),
                probe: Lock::new(Some(probe)),
            }))
    }
    #[napi]
    pub async fn prepare(&self, input: LaunchInput) -> napi::Result<Launch> {
        let LaunchInput {
            ship,
            role,
            provider,
            harness,
            label,
            saved,
        } = input;
        if ship != self.host.scope().0
            || !matches!(role.as_str(), "first-mate" | "engineer")
            || [&provider, &harness, &label].iter().any(|s| s.is_empty())
        {
            return Err(fault(()));
        }
        let answered = self.host.check_desktop().await.map_err(fault)?;
        answered.then_some(()).ok_or_else(|| fault(()))?;
        let (start, holder) = match saved {
            Some(s) => {
                if s.role != role
                    || s.ship != ship
                    || s.holder.provider != provider
                    || s.holder.harness != harness
                    || s.holder.label != label
                {
                    return Err(fault(()));
                }
                (
                    Start::Resume {
                        claim: s.claim,
                        request: s.request,
                        holder: s.holder.checked()?,
                    },
                    Some(s.holder),
                )
            }
            None => (
                Start::Fresh {
                    provider,
                    harness,
                    label,
                },
                None,
            ),
        };
        let session = self
            .host
            .prepare(role.clone(), start)
            .await
            .map_err(fault)?;
        Ok(Launch {
            ship,
            role,
            holder,
            session: Lock::new(Some(Arc::new(session))),
            app: self.app.clone(),
        })
    }
}
#[napi]
pub struct Launch {
    ship: String,
    role: String,
    holder: Option<Holder>,
    session: Lock<Option<Arc<Session>>>,
    app: Arc<Approvals>,
}
impl Launch {
    fn get(&self) -> napi::Result<Arc<Session>> {
        self.session
            .lock()
            .map_err(fault)?
            .clone()
            .ok_or_else(|| fault(()))
    }
}
#[napi]
pub struct Sheet {
    review: Lock<Option<Question>>,
    app: Arc<Approvals>,
    request: String,
}
fn terminal(out: &Outcome, request: &str) -> napi::Result<String> {
    match out {
        Outcome::Closed {
            request: id,
            state,
            receipt: Some(rc),
        } if id == request && rc.starts_with("rc_") => Ok(format!("{state:?}")),
        _ => Err(fault(())),
    }
}
#[napi(object)]
pub struct Identity {
    pub holder: Option<Holder>,
    pub claim: String,
    pub request: String,
    pub role: String,
    pub ship: String,
}
#[napi(object)]
pub struct Closure {
    pub claim: String,
    pub request: String,
    pub state: String,
    pub receipt: String,
}
#[napi]
impl Launch {
    #[napi]
    pub fn identity(&self) -> napi::Result<Identity> {
        let session = self.get()?;
        Ok(Identity {
            holder: self.holder.clone(),
            claim: session.claim().into(),
            request: session.request().into(),
            role: self.role.clone(),
            ship: self.ship.clone(),
        })
    }
    #[napi]
    pub async fn record_process(&self, pid: Either<Null, f64>) -> napi::Result<bool> {
        let pid = match pid {
            Either::A(_) => None,
            Either::B(n) if (2.0..=f64::from(i32::MAX)).contains(&n) && n.fract() == 0.0 => {
                Some(n as u32)
            }
            _ => return Err(fault(())),
        };
        self.get()?.record_process(pid).await.map_err(fault)?;
        Ok(true)
    }
    #[napi]
    pub fn revoke_threads(&self) -> napi::Result<bool> {
        self.get()?.revoke_threads();
        Ok(true)
    }
    #[napi]
    pub fn threads(&self, holder: Holder) -> napi::Result<SessionThreads> {
        SessionThreads::new(self.get()?.as_ref(), &holder.checked()?)
    }
    #[napi]
    pub fn activate(&self) -> napi::Result<bool> {
        self.get()?.activate().map_err(fault)?;
        Ok(true)
    }
    #[napi]
    pub fn invalidate(&self) -> napi::Result<bool> {
        self.get()?.invalidate();
        Ok(true)
    }
    #[napi]
    pub async fn present(&self) -> napi::Result<Sheet> {
        let session = self.get()?;
        let review = session.present().await.map_err(fault)?;
        Ok(Sheet {
            review: Lock::new(Some(review)),
            app: self.app.clone(),
            request: session.request().into(),
        })
    }
    #[napi]
    pub async fn finish(&self) -> napi::Result<Closure> {
        let s = {
            let mut lock = self.session.lock().map_err(fault)?;
            let Some(session) = lock.as_ref() else {
                return Err(fault(()));
            };
            session.invalidate();
            if Arc::strong_count(session) != 1 {
                return Err(fault(()));
            }
            Arc::try_unwrap(lock.take().unwrap()).map_err(fault)?
        };
        let request = s.request().to_owned();
        let claim = s.claim().into();
        let out = s.confirmed_exit().await;
        let receipt = match &out {
            Outcome::Closed {
                receipt: Some(id), ..
            } => id.clone(),
            _ => return Err(fault(())),
        };
        let state = terminal(&out, &request)?.to_ascii_lowercase();
        Ok(Closure {
            claim,
            request,
            state,
            receipt,
        })
    }
}
#[napi]
impl Sheet {
    #[napi]
    pub fn display(&self) -> napi::Result<String> {
        Ok(self
            .review
            .lock()
            .map_err(fault)?
            .as_ref()
            .ok_or_else(|| fault(()))?
            .facts()
            .to_string())
    }
    #[napi]
    pub async fn answer(&self, choice: String) -> napi::Result<String> {
        let review = self
            .review
            .lock()
            .map_err(fault)?
            .take()
            .ok_or_else(|| fault(()))?;
        let button = match choice.as_str() {
            "cancel" => Choice::Cancel,
            "bind" => Choice::Bind,
            "decline" => Choice::Decline,
            _ => return Err(fault(())),
        };
        let Some(out) = review.finish(button).await.map_err(fault)? else {
            return Ok("cancelled".into());
        };
        if self.app.reconcile(&self.request).await != out {
            return Err(fault(()));
        }
        // Submission alone never proves the owner saw the outcome.
        terminal(&out, &self.request)
    }
}

#[napi]
pub struct Decision {
    app: Arc<Approvals>,
    request: String,
    outcome: Lock<Option<Outcome>>,
}
#[napi(object)]
pub struct ResultCard {
    pub request: String,
    pub state: String,
    pub receipt: Option<String>,
}
#[napi]
impl Decision {
    #[napi]
    pub fn display(&self) -> napi::Result<ResultCard> {
        let lock = self.outcome.lock().map_err(fault)?;
        let out = lock.as_ref().ok_or_else(|| fault(()))?;
        let (state, receipt) = match out {
            Outcome::Closed {
                receipt: Some(id), ..
            } => (terminal(out, &self.request)?, Some(id.clone())),
            _ => ("Unknown".into(), None),
        };
        Ok(ResultCard {
            request: self.request.clone(),
            state,
            receipt,
        })
    }
    /// Trusted main calls once after explicit owner acknowledgement.
    #[napi]
    pub async fn acknowledge(&self) -> napi::Result<()> {
        let out = self
            .outcome
            .lock()
            .map_err(fault)?
            .take()
            .ok_or_else(|| fault(()))?;
        terminal(&out, &self.request)?;
        self.app
            .acknowledge(&self.request, &out)
            .await
            .map_err(fault)
    }
}

#[napi]
pub struct ExitProbe {
    group: u32,
    probe: Lock<Option<marlotte_approvals::hosted::session::desktop::Interrupted>>,
}

#[napi]
impl ExitProbe {
    #[napi(getter)]
    pub fn group(&self) -> u32 {
        self.group
    }

    #[napi]
    pub fn cancel(&self) -> napi::Result<()> {
        self.probe.lock().map_err(fault)?.take();
        Ok(())
    }

    #[napi]
    pub async fn confirm_exit(&self) -> napi::Result<String> {
        let guard = self
            .probe
            .lock()
            .map_err(fault)?
            .take()
            .ok_or_else(|| fault(()))?;
        guard.confirm_exit().await.map_err(fault)
    }
}
