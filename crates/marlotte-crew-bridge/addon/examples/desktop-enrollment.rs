//! Offline enrollment for the exact workspace compiled into the desktop addon.
//! This executable never loads the addon, reads credentials or contacts the Engine.
#[cfg(not(crew_messaging))]
compile_error!("desktop setup requires the local crew pilot");
#[cfg(all(feature = "disposable-desktop", not(debug_assertions)))]
compile_error!("a test installer has no release build");

#[path = "../src/seal.rs"]
mod seal;
use marlotte_approvals::{hosted::session::desktop::DesktopHost, Approvals, Outcome};
use marlotte_engine_client::EngineClient;
use seal::{Seal, SEAL};
use std::{env, path::Path, process::ExitCode, sync::Arc};

fn run() -> Result<&'static str, Outcome> {
    let Seal { home, ship, repo } = SEAL.ok_or(Outcome::Storage)?;
    let repo = Path::new(repo);
    let args: Vec<_> = env::args_os().skip(1).collect();
    let [action] = args.as_slice() else {
        return Err(Outcome::Refused);
    };
    if action == "--check" {
        Approvals::check_desktop_install(Path::new(home), ship, repo)?;
        return Ok("Ready for first enrollment. No directories created.");
    }
    if action == "--enroll" {
        Approvals::install_desktop(EngineClient::at(home), ship.into(), repo)?;
    } else if action != "--verify" {
        return Err(Outcome::Refused);
    }
    // Verify from scratch. Reopening never installs or repairs missing storage.
    let hosts = format!("{home}.crew-hosts/{ship}");
    let trees = format!("{home}.crew-worktrees/{ship}");
    let host = Path::new(&hosts);
    let app = Approvals::reopen_desktop(EngineClient::at(home), ship.into(), repo)?;
    DesktopHost::open_enrolled(Arc::new(app), host, repo, Path::new(&trees))?.verify()?;
    Ok("Verified desktop enrollment.")
}

fn main() -> ExitCode {
    match run() {
        Ok(message) => {
            println!("{message}");
            ExitCode::SUCCESS
        }
        Err(_) => {
            eprintln!("Desktop enrollment unavailable. Check the sealed workspace and existing storage before proceeding.");
            ExitCode::FAILURE
        }
    }
}
