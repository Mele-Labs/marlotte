//! The disposable opener for scripts/check-structure-native. It is no model for the final
//! addon: it takes its base from the environment and reads a token a test Engine just made.
#[cfg(not(debug_assertions))]
compile_error!("a test addon has no release build");

use marlotte_approvals::Approvals;
use marlotte_crew_bridge::{install_desktop, NativeCrew};
use marlotte_engine_client::EngineClient;
#[cfg(not(feature = "packaged-fixture"))]
use std::{env, fs};
use std::{path::PathBuf, sync::Arc};

const SHIP: &str = "fixture";

fn fault<T>(_: T) -> napi::Error {
    napi::Error::from_reason("The disposable enrollment failed")
}

/// Only a directory the test made in /private/tmp, checked before anything in it is read.
#[cfg(not(feature = "packaged-fixture"))]
fn base(replay: bool) -> napi::Result<PathBuf> {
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
    if ours && real(base.clone()) && (replay || real(base.join("engine/private/owner.token"))) {
        Ok(base)
    } else {
        Err(fault(()))
    }
}

// Unlike the standalone harness, a packaged fixture has no runtime path,
// mode, credential file or install fallback. The test creates the enrollment.
#[cfg(feature = "packaged-fixture")]
fn open() -> napi::Result<NativeCrew> {
    use std::os::unix::fs::PermissionsExt;
    let base = PathBuf::from(env!("MARLOTTE_PACKAGED_FIXTURE"));
    if base.parent() != Some(std::path::Path::new("/private/tmp"))
        || !base
            .file_name()
            .unwrap()
            .to_string_lossy()
            .starts_with("d21-crew-")
        || base.canonicalize().map_err(fault)? != base
        || base.metadata().map_err(fault)?.permissions().mode() & 0o777 != 0o700
    {
        return Err(fault(()));
    }
    let host = base.join("fixture.crew-hosts/marlotte");
    let repo = base.join("repo");
    let trees = base.join("fixture.crew-worktrees/marlotte");
    let client = EngineClient::at(base.join(SHIP)).with_owner_token("temporary-fixture-owner");
    let app = Approvals::open(client, "marlotte".into(), &host).map_err(fault)?;
    NativeCrew::open(Arc::new(app), &host, &repo, &trees)
}

#[cfg(not(feature = "packaged-fixture"))]
fn open() -> napi::Result<NativeCrew> {
    let mode = env::var("STRUCTURE_SMOKE_OPEN");
    // Debug only. The disposable Engine has a fixed synthetic owner.
    // Never read the credential file for this exercise.
    if matches!(mode.as_deref(), Ok("dialogue" | "resume-dialogue")) {
        let base = base(true)?;
        let client =
            EngineClient::at(base.join("fixture")).with_owner_token("temporary-fixture-owner");
        let host = base.join("fixture.crew-hosts/marlotte");
        let repo = base.join("repo");
        let trees = base.join("fixture.crew-worktrees/marlotte");
        let app = if mode.as_deref() == Ok("dialogue") {
            Approvals::install_desktop(client, "marlotte".into(), &repo)
        } else {
            Approvals::open(client, "marlotte".into(), &host).map(Arc::new)
        };
        return NativeCrew::open(app.map_err(fault)?, &host, &repo, &trees);
    }
    let replay = matches!(mode.as_deref(), Ok("replay" | "recover-replay"));
    let base = base(replay)?;
    let client = EngineClient::at(base.join("fixture"));
    // The scripted socket serves generated rows without any credential.
    let client = if replay {
        client
    } else {
        let token = fs::read_to_string(base.join("engine/private/owner.token")).map_err(fault)?;
        client.with_owner_token(token.trim())
    };
    let (host, repo, trees) = (
        base.join("fixture.crew-hosts/fixture"),
        base.join("project"),
        base.join("fixture.crew-worktrees/fixture"),
    );
    // Enrolling is asked for by name, and a failed reopen never falls back to it.
    let app = match mode.as_deref() {
        Ok("enroll" | "replay") => Approvals::install_desktop(client, SHIP.into(), &repo),
        Ok("reopen" | "recover-replay") => {
            Approvals::open(client, SHIP.into(), &host).map(Arc::new)
        }
        _ => return Err(fault(())),
    };
    NativeCrew::open(app.map_err(fault)?, &host, &repo, &trees)
}

#[napi::module_init]
fn init() {
    assert!(install_desktop(open));
}
