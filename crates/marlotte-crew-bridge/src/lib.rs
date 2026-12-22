//! Main-process bindings. The native host supplies a desktop session
//! and the expected holder. There is no JavaScript factory, credential or path selector.
//! Enable only with the crew pilot and the node feature in the final addon.
#![allow(unexpected_cfgs)]
#![cfg(all(crew_messaging, feature = "node"))]
mod bootstrap;
mod service;
mod thread;
pub use bootstrap::{install_desktop, take_desktop};
pub use service::NativeCrew;
pub use thread::{SessionThreads, ThreadEndpoint};
