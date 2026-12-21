//! Main-process bindings. The native host supplies a hosted session
//! and the expected holder or a verified conversation. There is no JavaScript factory, credential or path input.
//! Enable only with the crew pilot and the node feature in the final addon.
#![allow(unexpected_cfgs)]
#![cfg(all(crew_messaging, feature = "node"))]
mod thread;
pub use thread::{SessionThreads, ThreadEndpoint};
