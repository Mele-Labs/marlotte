//! The listener sources of `marlotte-engined`, compiled into this crate's test build.
//!
//! Only a test build has [`Engine::serving`](crate::Engine), and a test build's `Engine` is a different type from
//! the one `marlotte-engined` links. Compiling the daemon's files here lets a test serve that Engine through the
//! real [`Server`](server::Server). The unit tests inside those files come along, except the event stream's, which
//! stays in its own crate.
#![allow(dead_code)]

#[cfg(all(crew_messaging, crew_rehearsal))]
#[path = "../../marlotte-engined/src/instance.rs"]
pub(crate) mod instance;
#[cfg(all(crew_messaging, crew_rehearsal))]
#[path = "../../marlotte-engined/src/listeners/mod.rs"]
pub(crate) mod listeners;
#[cfg(all(crew_messaging, crew_rehearsal))]
#[path = "../../marlotte-engined/src/log.rs"]
pub(crate) mod log;
#[cfg(all(crew_messaging, crew_rehearsal))]
#[path = "../../marlotte-engined/src/routes.rs"]
pub(crate) mod routes;
#[cfg(all(crew_messaging, crew_rehearsal))]
#[path = "../../marlotte-engined/src/server.rs"]
pub(crate) mod server;
#[cfg(all(crew_messaging, crew_rehearsal))]
#[path = "../../marlotte-engined/src/stream.rs"]
pub(crate) mod stream;
