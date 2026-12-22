//! `reviewHolder(role)` and `releaseHolder(ticket)`, for trusted main only.
//! JS gets words to show and an opaque ticket. The Ship, the owner and the binding stay here.
use super::{fault, NativeCrew};
use marlotte_approvals::hosted::session::desktop::HolderError;
use napi_derive::napi;
use serde_json::Value;

#[napi]
impl NativeCrew {
    /// Resolves to `{role, name, title, holder?: {provider, harness, label, since}, ticket?}`.
    /// A vacant role has no holder and no ticket.
    #[napi]
    pub async fn review_holder(&self, role: String) -> napi::Result<Value> {
        let review = self.host.review_holder(&role).await.map_err(refused)?;
        serde_json::to_value(review).map_err(fault)
    }

    /// Resolves to `{state: "released", ended_at}`, `{state: "changed"}` or `{state: "unknown"}`.
    /// It rejects only when this call released no one.
    #[napi]
    pub async fn release_holder(&self, ticket: String) -> napi::Result<Value> {
        let release = self.host.release_holder(&ticket).await.map_err(refused)?;
        serde_json::to_value(release).map_err(fault)
    }
}

/// The messages are fixed. None repeats the Engine, a path, a ticket or a credential.
fn refused(error: HolderError) -> napi::Error {
    napi::Error::from_reason(error.to_string())
}
