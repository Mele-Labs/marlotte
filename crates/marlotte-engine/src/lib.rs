//! Marlotte's Engine: the store, `dispatch`, the event log and retention, as a library.
//!
//! The design is `docs/fleet/api.md`; the wire types are `marlotte-engine-api`, re-exported here as
//! [`api`]. Everything a client can do goes through [`Engine::dispatch`], so permissions, input
//! checks, idempotency and receipts are the same for every entry point. The daemon
//! (`marlotte-fleetd`) owns the listeners, the socket, the hourly sweep timer and the WebSocket: it
//! resolves a [`api::Caller`] and hands each [`api::Call`] to `dispatch`.
//!
//! The crate is synchronous: one SQLite connection behind a mutex. The daemon runs calls on a
//! blocking thread and forwards events from [`Engine::subscribe`] into its own channels.

// Private until the protected submission path is authorized.
#[allow(dead_code)]
mod agent_turn;
mod clock;
mod events;
#[allow(unexpected_cfgs)]
mod engine;
mod ids;
#[allow(unexpected_cfgs)]
mod journal;
/// Crew registration, built only under `--cfg crew_messaging` (crew-messaging plan §3.13); empty otherwise. In that
/// build, listeners hash a presented token with `registry::sha256_hex`.
#[allow(unexpected_cfgs)]
pub mod registry;
mod reports;
mod retention;
mod settings;
// `crew_messaging` builds the crew-messaging pilot's schema 5 (store.rs).
#[allow(unexpected_cfgs)]
mod store;

pub use marlotte_engine_api as api;

pub use clock::{Clock, ManualClock, SystemClock};
pub use engine::{default_home, Engine, Listener, Subscription, SubscriptionId, HOME_ENV};
pub use retention::Swept;
/// `marlotte-fleetd upgrade` and `rollback`, in the crew-messaging build only: the default build ships neither.
#[allow(unexpected_cfgs)]
mod crew_only {
    #[cfg(crew_messaging)]
    pub use crate::store::upgrade;
}
#[allow(unused_imports)]
pub use crew_only::*;

/// Tests only: the daemon's own listener over this test build. Empty without `--cfg crew_messaging --cfg crew_rehearsal`.
#[cfg(test)]
#[allow(unexpected_cfgs)]
mod rehearsal;
#[cfg(test)]
extern crate self as marlotte_engine;
#[cfg(test)]
#[allow(unused_imports)]
use rehearsal::*;

mod witness;
pub mod qualified;

#[doc(hidden)]
pub mod interaction;
