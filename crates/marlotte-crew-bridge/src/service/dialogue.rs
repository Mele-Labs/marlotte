//! One restricted conversation in trusted main. No client, path or credential in JS.
use super::{fault, NativeCrew};
use marlotte_approvals::hosted::session::desktop::DesktopHost;
use marlotte_engine_api::Call;
use marlotte_engine_client::owner_dialogue::OwnerDialogue;
use napi_derive::napi;
use std::sync::{Arc, Mutex};

#[napi]
pub struct NativeDialogue {
    host: Arc<DesktopHost>,
    route: Mutex<Option<OwnerDialogue>>,
}

#[napi]
impl NativeCrew {
    #[napi]
    pub async fn dialogue_recipient(&self, name: String) -> napi::Result<String> {
        use marlotte_approvals::enrollment::Role;
        let role = [Role::Engineer, Role::FirstMate]
            .into_iter()
            .find(|r| r.name() == name)
            .ok_or_else(|| fault(()))?;
        let (peer, binding, epoch, since) =
            self.host.dialogue_recipient(role).await.map_err(fault)?;
        Ok(serde_json::json!({
            "peer": peer, "binding": binding, "epoch": epoch, "since": since
        })
        .to_string())
    }

    #[napi]
    pub async fn owner_dialogue(
        &self,
        voyage: String,
        role: String,
        binding: String,
        epoch: f64,
    ) -> napi::Result<NativeDialogue> {
        if epoch.fract() != 0.0 || !(1.0..=u32::MAX as f64).contains(&epoch) {
            return Err(fault(()));
        }
        let route = self
            .host
            .owner_dialogue(&voyage, &role, &binding, epoch as u32)
            .await
            .map_err(fault)?;
        Ok(NativeDialogue {
            host: self.host.clone(),
            route: Mutex::new(Some(route)),
        })
    }
}

impl NativeDialogue {
    async fn one(&self, op: &str, payload: String) -> napi::Result<String> {
        if payload.len() > 32768 {
            return Err(fault(()));
        }
        let mut call: Call = serde_json::from_str(&payload).map_err(fault)?;
        if !call.op.is_empty() || call.v != Some(1) {
            return Err(fault(()));
        }
        call.op = op.into();
        // Taking the route also refuses concurrent requests. A lost reply,
        // cancellation or invalid enrollment retires this handle. Main must
        // recover the saved draft with a newly verified handle.
        let mut route = self
            .route
            .lock()
            .map_err(fault)?
            .take()
            .ok_or_else(|| fault(()))?;
        self.host.verify().map_err(fault)?;
        let reply = route.send(call).await.ok_or_else(|| fault(()))?;
        self.host.verify().map_err(fault)?;
        let encoded = serde_json::to_string(&reply).map_err(fault)?;
        *self.route.lock().map_err(fault)? = Some(route);
        Ok(encoded)
    }
}

#[napi]
impl NativeDialogue {
    #[napi]
    pub async fn roster(&self, payload: String) -> napi::Result<String> {
        self.one("crew.roles", payload).await
    }
    #[napi]
    pub async fn open(&self, payload: String) -> napi::Result<String> {
        self.one("threads.open", payload).await
    }
    #[napi]
    pub async fn list(&self, payload: String) -> napi::Result<String> {
        self.one("threads.list", payload).await
    }
    #[napi]
    pub async fn read(&self, payload: String) -> napi::Result<String> {
        self.one("threads.read", payload).await
    }
    #[napi]
    pub async fn post_to_holder(&self, payload: String) -> napi::Result<String> {
        self.one("threads.post_to_holder", payload).await
    }
}

use marlotte_engine_client::owner_dialogue::{Wake, Watch};

#[napi]
pub struct NativeOwnerWatch {
    host: Arc<DesktopHost>,
    feed: Arc<Watch>,
}
#[napi]
impl NativeDialogue {
    #[napi]
    pub fn watch(&self) -> napi::Result<NativeOwnerWatch> {
        self.host.verify().map_err(fault)?;
        let feed = self
            .route
            .lock()
            .map_err(fault)?
            .as_mut()
            .and_then(OwnerDialogue::watch)
            .ok_or_else(|| fault(()))?;
        Ok(NativeOwnerWatch {
            host: self.host.clone(),
            feed,
        })
    }
}
impl Drop for NativeOwnerWatch {
    fn drop(&mut self) {
        self.feed.close()
    }
}
#[napi]
impl NativeOwnerWatch {
    #[napi]
    pub fn close(&self) {
        self.feed.close()
    }
    #[napi]
    pub async fn next(&self) -> String {
        if self.host.verify().is_err() {
            self.close();
            return "ended".into();
        }
        let signal = self.feed.next().await;
        if self.host.verify().is_err() {
            self.close();
            return "ended".into();
        }
        match signal {
            Wake::Connected => "connected".into(),
            Wake::Lost => "lost".into(),
            Wake::Ended => "ended".into(),
            Wake::Hint(thread) => thread,
        }
    }
}
