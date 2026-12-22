//! Trusted main only. No credential, claim ID or choice of Engine crosses into JS.
#[cfg(all(feature = "messaging-rehearsal", not(debug_assertions)))]
compile_error!("connection rehearsal is debug only");
#[cfg(all(feature = "messaging-rehearsal", feature = "messaging-review"))]
compile_error!("connection review cannot be combined with rehearsal");
use super::*;
use marlotte_approvals::native::{NativeButton, Ticket, Window};
use marlotte_engine_api::RequestState;
#[cfg(feature = "messaging-rehearsal")]
use marlotte_engine_client::EngineClient;

pub(super) struct Pending(u32, Window, Ticket);

impl NativeCrew {
    #[cfg(not(feature = "messaging-rehearsal"))]
    fn comparison_window(&self) -> napi::Result<Window> {
        Ok(Window::enrolled(self.app.clone()))
    }

    // Rehearsals never use the enrolled owner client.
    #[cfg(feature = "messaging-rehearsal")]
    fn comparison_window(&self) -> napi::Result<Window> {
        let (ship, home) = self.host.scope();
        let mut parts = home.strip_prefix("/private/tmp").map_err(fault)?.iter();
        let base = parts
            .next()
            .and_then(|s| s.to_str())
            .ok_or_else(|| fault(()))?;
        if ship != "fixture"
            || !base.starts_with("d21-crew-")
            || parts.next() != Some(std::ffi::OsStr::new("fixture"))
            || parts.next().is_some()
            || home.canonicalize().map_err(fault)? != home
        {
            return Err(fault(()));
        }
        let client =
            Approvals::open(EngineClient::at(home), ship.into(), &self.host_dir).map_err(fault)?;
        Ok(Window::new(client))
    }
}

#[napi]
impl NativeCrew {
    #[napi]
    pub async fn review_messaging(&self, name: String) -> napi::Result<serde_json::Value> {
        self.host.verify().map_err(fault)?;
        let role = match name.as_str() {
            "first-mate" => Role::FirstMate,
            "engineer" => Role::Engineer,
            _ => return Err(fault(())),
        };
        let mut window = self.comparison_window()?;
        let prompt = window.pending_messaging(role).await.map_err(fault)?;
        self.host.verify().map_err(fault)?;
        let ticket = prompt.ticket;
        let mut pending = self.comparison.lock().map_err(fault)?;
        if pending.is_some() {
            return Err(fault(()));
        }
        let id = NEXT
            .fetch_update(Ordering::SeqCst, Ordering::SeqCst, |n| n.checked_add(1))
            .map_err(fault)?;
        let result = serde_json::json!({
            "ticket":id, "ship":prompt.ship, "role":name, "code":prompt.code,
            "session":prompt.claim.labels(), "expires":prompt.expires,
            "rehearsal":cfg!(feature = "messaging-rehearsal")
        });
        *pending = Some(Pending(id, window, ticket));
        Ok(result)
    }

    #[napi]
    pub async fn answer_messaging(&self, id: f64, confirmed: bool) -> napi::Result<String> {
        let Pending(_, mut window, ticket) = {
            let mut pending = self.comparison.lock().map_err(fault)?;
            if pending.as_ref().map(|p| f64::from(p.0)) != Some(id) {
                return Err(fault(()));
            }
            pending.take().ok_or_else(|| fault(()))?
        };
        if !confirmed {
            window.dismiss();
            return Ok("cancelled".into());
        }
        self.host.verify().map_err(fault)?;
        Ok(match window
            .finish_guarded(ticket, NativeButton::CodesMatch, || self.host.verify())
            .await
        {
            Ok(Some(Outcome::Closed {
                state: RequestState::Allowed,
                ..
            })) => "allowed",
            Ok(Some(Outcome::Changed)) | Err(Outcome::Changed) => "changedHolder",
            _ => "refresh",
        }
        .into())
    }
}

#[cfg(feature = "messaging-rehearsal")]
pub(super) struct LimitReview(u32, Window, marlotte_approvals::native_limits::Limits, bool);

#[cfg(feature = "messaging-rehearsal")]
#[napi]
impl NativeCrew {
    #[napi]
    pub async fn review_limits(
        &self,
        name: String,
        atomic: Option<bool>,
    ) -> napi::Result<serde_json::Value> {
        self.host.verify().map_err(fault)?;
        let role = match name.as_str() {
            "first-mate" => Role::FirstMate,
            "engineer" => Role::Engineer,
            _ => return Err(fault(())),
        };
        let mut window = self.comparison_window()?;
        let plan = if atomic == Some(true) {
            window.review_atomic_limits(role).await
        } else {
            window.review_limits(role).await
        }
        .map_err(fault)?;
        self.host.verify().map_err(fault)?;
        let atomic = plan.atomic();
        let remaining = plan.remaining();
        let mut pending = self.limits.lock().map_err(fault)?;
        if pending.is_some() {
            return Err(fault(()));
        }
        let id = NEXT
            .fetch_update(Ordering::SeqCst, Ordering::SeqCst, |n| n.checked_add(1))
            .map_err(fault)?;
        *pending = Some(LimitReview(id, window, plan, atomic));
        Ok(
            serde_json::json!({"ticket":id,"atomic":atomic,"remaining":remaining,"role":name,"ship":"fixture"}),
        )
    }

    #[napi]
    pub async fn answer_limits(&self, id: f64, confirmed: bool) -> napi::Result<String> {
        let LimitReview(_, window, plan, first) = {
            let mut pending = self.limits.lock().map_err(fault)?;
            if pending.as_ref().map(|p| f64::from(p.0)) != Some(id) {
                return Err(fault(()));
            }
            pending.take().ok_or_else(|| fault(()))?
        };
        if !confirmed {
            return Ok("cancelled".into());
        }
        self.host.verify().map_err(fault)?;
        Ok(
            match window.apply_limits(&plan, || self.host.verify()).await {
                Ok(()) => "restricted",
                Err(marlotte_approvals::Outcome::Unknown) if first => {
                    // Only the original pinned operation, and only after a
                    // separate explicit decision on a new one-use ticket.
                    let mut pending = self.limits.lock().map_err(fault)?;
                    if pending.is_some() {
                        return Ok("recheck".into());
                    }
                    let ticket = NEXT
                        .fetch_update(Ordering::SeqCst, Ordering::SeqCst, |n| n.checked_add(1))
                        .map_err(fault)?;
                    *pending = Some(LimitReview(ticket, window, plan, false));
                    return Ok(format!("retry:{ticket}"));
                }
                Err(marlotte_approvals::Outcome::Refused) => "refused",
                Err(_) => "recheck",
            }
            .into(),
        )
    }
}
