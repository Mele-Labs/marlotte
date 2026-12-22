//! Disposable connection rehearsal. Never reuse the enrolled owner's client.
#[cfg(not(debug_assertions))]
compile_error!("connection rehearsal is debug only");
use super::*;
use marlotte_approvals::native::{NativeButton, Ticket, Window};
use marlotte_engine_api::RequestState;
use marlotte_engine_client::EngineClient;

pub(super) struct Pending(u32, Window, Ticket);

#[napi]
impl NativeCrew {
    #[napi]
    pub async fn review_messaging(&self, name: String) -> napi::Result<serde_json::Value> {
        self.host.verify().map_err(fault)?;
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
        let role = match name.as_str() {
            "first-mate" => Role::FirstMate,
            "engineer" => Role::Engineer,
            _ => return Err(fault(())),
        };
        let client =
            Approvals::open(EngineClient::at(home), ship.into(), &self.host_dir).map_err(fault)?;
        let mut window = Window::new(client);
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
        let result =
            serde_json::json!({"ticket":id,"ship":prompt.ship,"role":name,"code":prompt.code});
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
        Ok(
            match window.finish(ticket, NativeButton::CodesMatch).await {
                Ok(Some(Outcome::Closed {
                    state: RequestState::Allowed,
                    ..
                })) => "allowed",
                Ok(Some(Outcome::Changed)) | Err(Outcome::Changed) => "changedHolder",
                _ => "refresh",
            }
            .into(),
        )
    }
}
