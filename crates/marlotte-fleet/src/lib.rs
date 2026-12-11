//! Marlotte's Fleet: the store, `dispatch`, the event log and retention, as a library.
//!
//! The design is `docs/fleet/api.md`; the wire types are `marlotte-fleet-api`, re-exported here as
//! [`api`]. Everything a client can do goes through [`Fleet::dispatch`], so permissions, input
//! checks, idempotency and receipts are the same for every entry point. The daemon
//! (`marlotte-fleetd`) owns the listeners, the socket, the hourly sweep timer and the WebSocket: it
//! resolves a [`api::Caller`] and hands each [`api::Call`] to `dispatch`.
//!
//! The crate is synchronous: one SQLite connection behind a mutex. The daemon runs calls on a
//! blocking thread and forwards events from [`Fleet::subscribe`] into its own channels.

mod clock;
mod events;
mod fleet;
mod ids;
mod reports;
mod retention;
mod settings;
mod store;

pub use marlotte_fleet_api as api;

pub use clock::{Clock, ManualClock, SystemClock};
pub use fleet::{default_home, Fleet, Listener, Subscription, SubscriptionId, HOME_ENV};
pub use retention::Swept;
