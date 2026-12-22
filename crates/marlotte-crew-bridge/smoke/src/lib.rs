//! The disposable opener for scripts/check-structure-native. It is no model for the final
//! addon: it takes its base from the environment and reads a token a test Engine just made.
#[cfg(not(debug_assertions))]
compile_error!("a test addon has no release build");

use marlotte_approvals::Approvals;
use marlotte_crew_bridge::{install_desktop, NativeCrew};
use marlotte_engine_client::EngineClient;
use std::{env, fs, path::PathBuf, sync::Arc};

const SHIP: &str = "fixture";

fn fault<T>(_: T) -> napi::Error {
    napi::Error::from_reason("The disposable enrollment failed")
}

/// Only a directory the test made in /private/tmp, checked before anything in it is read.
fn base() -> napi::Result<PathBuf> {
    let base = PathBuf::from(env::var_os("STRUCTURE_SMOKE_BASE").ok_or_else(|| fault(()))?);
    let name = base
        .strip_prefix("/private/tmp")
        .ok()
        .and_then(|p| p.to_str());
    let ours = name.is_some_and(|n| n.starts_with("d21-crew-") && !n.contains('/'));
    let real = |p: PathBuf| {
        p.canonicalize()
            .is_ok_and(|c| c.as_os_str() == p.as_os_str())
    };
    if ours && real(base.clone()) && real(base.join("engine/private/owner.token")) {
        Ok(base)
    } else {
        Err(fault(()))
    }
}

fn open() -> napi::Result<NativeCrew> {
    let base = base()?;
    // The enrolled home holds the test's relay. The Engine and its token are beside it.
    let token = fs::read_to_string(base.join("engine/private/owner.token")).map_err(fault)?;
    let client = EngineClient::at(base.join("fixture")).with_owner_token(token.trim());
    let (host, repo, trees) = (
        base.join("fixture.crew-hosts/fixture"),
        base.join("project"),
        base.join("fixture.crew-worktrees/fixture"),
    );
    // Enrolling is asked for by name, and a failed reopen never falls back to it.
    let app = match env::var("STRUCTURE_SMOKE_OPEN").as_deref() {
        Ok("enroll") => Approvals::install_desktop(client, SHIP.into(), &repo),
        Ok("reopen") => Approvals::open(client, SHIP.into(), &host).map(Arc::new),
        _ => return Err(fault(())),
    };
    NativeCrew::open(app.map_err(fault)?, &host, &repo, &trees)
}

#[napi::module_init]
fn init() {
    assert!(install_desktop(open));
}
