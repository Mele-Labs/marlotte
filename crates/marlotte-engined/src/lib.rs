//! Marlotte's Engine as a service, `marlotte-fleetd`: one instance per home, held by a lock; the
//! listeners, each resolving who calls and handing [`marlotte_engine::Engine::dispatch`] the call;
//! the `GET /v1/events` WebSocket; the hourly retention sweep; and the launchd login item. The
//! design is `docs/fleet/api.md`, "Running Engine".
//!
//! The binary is a thin `main` over this library, so tests run the server in-process.

mod instance;
mod launchd;
#[allow(unexpected_cfgs)]
mod listeners;
mod log;
mod routes;
mod server;
#[allow(unexpected_cfgs)]
mod stream;

pub use instance::Instance;
pub use launchd::{install, install_as, plist, plist_path, uninstall, uninstall_as, LABEL};
pub use log::log;
pub use server::{Server, SWEEP_EVERY};

pub use routes::serve_qualified_once;
