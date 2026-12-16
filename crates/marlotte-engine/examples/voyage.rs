//! Standalone offline writer behind scripts/voyage-offline.
#![allow(unexpected_cfgs)]
#[cfg(voyage_offline)]
fn main() -> std::process::ExitCode {
    match marlotte_engine::interaction::offline_voyage() {
        Ok(()) => std::process::ExitCode::SUCCESS,
        Err(_) => std::process::ExitCode::FAILURE,
    }
}
#[cfg(not(voyage_offline))]
fn main() {
    std::process::exit(64)
}
