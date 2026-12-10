//! `marlotte-fleetd`: runs Marlotte's Fleet in the foreground; `install` and `uninstall` manage
//! its login item.

use std::io;
use std::process::ExitCode;
use std::sync::Arc;

use marlotte_fleet::{default_home, Fleet};
use marlotte_fleetd::{install, log, uninstall, Instance, Server};
use tokio::signal::unix::{signal, SignalKind};

const USAGE: &str = "Usage: marlotte-fleetd [install | uninstall]
  (none)      Runs Fleet in the foreground
  install     Writes the login item and starts it through launchd
  uninstall   Stops it and removes the login item";

fn main() -> ExitCode {
    let args: Vec<String> = std::env::args().skip(1).collect();
    match args.iter().map(String::as_str).collect::<Vec<_>>().as_slice() {
        [] => run(),
        ["install"] => match install() {
            Ok(plist) => {
                log(format!("Installed the login item {} and started Fleet.", plist.display()));
                ExitCode::SUCCESS
            }
            Err(e) => {
                log(format!("The login item was not installed: {e}"));
                ExitCode::FAILURE
            }
        },
        ["uninstall"] => match uninstall() {
            Ok(plist) => {
                log(format!("Stopped Fleet and removed the login item {}.", plist.display()));
                ExitCode::SUCCESS
            }
            Err(e) => {
                log(format!("The login item was not removed: {e}"));
                ExitCode::FAILURE
            }
        },
        ["-h" | "--help"] => {
            println!("{USAGE}");
            ExitCode::SUCCESS
        }
        _ => {
            eprintln!("{USAGE}");
            ExitCode::from(64)
        }
    }
}

/// Runs Fleet until SIGTERM or SIGINT. Exits 0 at once when another Fleet holds the home's lock.
fn run() -> ExitCode {
    let home = match default_home() {
        Ok(home) => home,
        Err(e) => {
            log(e.message);
            return ExitCode::FAILURE;
        }
    };
    let instance = match Instance::acquire(&home) {
        Ok(Some(instance)) => instance,
        Ok(None) => {
            log(format!(
                "Another Fleet holds {}, so this one exits.",
                Instance::lock_path(&home).display()
            ));
            return ExitCode::SUCCESS;
        }
        Err(e) => {
            log(format!("Fleet could not take {}: {e}", Instance::lock_path(&home).display()));
            return ExitCode::FAILURE;
        }
    };
    let fleet = match Fleet::open(&home) {
        Ok(fleet) => Arc::new(fleet),
        Err(e) => {
            log(format!("Fleet could not open its store in {}: {}", home.display(), e.message));
            return ExitCode::FAILURE;
        }
    };
    let served = tokio::runtime::Builder::new_current_thread()
        .enable_io()
        .enable_time()
        .build()
        .and_then(|runtime| runtime.block_on(serve(fleet, instance)));
    match served {
        Ok(()) => {
            log("Fleet stopped.");
            ExitCode::SUCCESS
        }
        Err(e) => {
            log(format!("Fleet stopped on an error: {e}"));
            ExitCode::FAILURE
        }
    }
}

async fn serve(fleet: Arc<Fleet>, instance: Instance) -> io::Result<()> {
    let mut terminate = signal(SignalKind::terminate())?;
    let mut interrupt = signal(SignalKind::interrupt())?;
    let server = Server::bind(fleet, instance)?;
    log(format!("Fleet is listening on {}.", server.socket_path().display()));
    server
        .run(async move {
            tokio::select! {
                _ = terminate.recv() => {}
                _ = interrupt.recv() => {}
            }
        })
        .await
}
