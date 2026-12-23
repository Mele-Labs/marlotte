//! Settles a launch the app stopped before its claim was answered, so that the role can be started
//! again. `interrupted` and `confirmExit` are for one whose binding main has saved.
use super::{fault, ExitProbe, Lock, NativeCrew};
use napi_derive::napi;

#[napi]
impl NativeCrew {
    /// Null when nothing is left. Main checks the probe's group is gone before it settles.
    #[napi]
    pub fn left_over(
        &self,
        role: String,
        claim: String,
        request: String,
    ) -> napi::Result<Option<ExitProbe>> {
        if !matches!(role.as_str(), "first-mate" | "engineer") {
            return Err(fault(()));
        }
        Ok(self
            .host
            .interrupted(role, claim, request)
            .map_err(fault)?
            .map(|probe| ExitProbe {
                group: probe.group(),
                probe: Lock::new(Some(probe)),
            }))
    }
}

#[napi]
impl ExitProbe {
    /// Withdraws a claim nobody answered. A binding the owner gave stays as it is.
    #[napi]
    pub async fn settle(&self) -> napi::Result<String> {
        let guard = self
            .probe
            .lock()
            .map_err(fault)?
            .take()
            .ok_or_else(|| fault(()))?;
        guard.settle().await.map_err(fault)
    }
}
