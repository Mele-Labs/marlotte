//! `marlotte-fleetd`: runs Marlotte's Engine in the foreground; `install` and `uninstall` manage
//! its login item.

use std::io;
use std::process::ExitCode;
use std::sync::Arc;

use marlotte_engine::{default_home, Engine};
use marlotte_engined::{install, log, uninstall, Instance, Server};
use tokio::signal::unix::{signal, SignalKind};

const USAGE: &str = "Usage: marlotte-fleetd [install | uninstall]
  (none)      Runs the Engine in the foreground
  install     Writes the login item and starts it through launchd
  uninstall   Stops it and removes the login item";

fn main() -> ExitCode {
    let args: Vec<String> = std::env::args().skip(1).collect();
    match args.iter().map(String::as_str).collect::<Vec<_>>().as_slice() {
        [] => run(),
        ["install"] => match install() {
            Ok(plist) => {
                log(format!("Installed the login item {} and started the Engine.", plist.display()));
                ExitCode::SUCCESS
            }
            Err(e) => {
                log(format!("The login item was not installed: {e}"));
                ExitCode::FAILURE
            }
        },
        ["uninstall"] => match uninstall() {
            Ok(plist) => {
                log(format!("Stopped the Engine and removed the login item {}.", plist.display()));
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

/// Runs the Engine until SIGTERM or SIGINT. Exits 0 at once when another Engine holds the home's lock.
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
                "Another Engine holds {}, so this one exits.",
                Instance::lock_path(&home).display()
            ));
            return ExitCode::SUCCESS;
        }
        Err(e) => {
            log(format!("The Engine could not take {}: {e}", Instance::lock_path(&home).display()));
            return ExitCode::FAILURE;
        }
    };
    let engine = match Engine::open(&home) {
        Ok(engine) => Arc::new(engine),
        Err(e) => {
            log(format!("The Engine could not open its store in {}: {}", home.display(), e.message));
            return ExitCode::FAILURE;
        }
    };
    let served = tokio::runtime::Builder::new_current_thread()
        .enable_io()
        .enable_time()
        .build()
        .and_then(|runtime| runtime.block_on(serve(engine, instance)));
    match served {
        Ok(()) => {
            log("The Engine stopped.");
            ExitCode::SUCCESS
        }
        Err(e) => {
            log(format!("The Engine stopped on an error: {e}"));
            ExitCode::FAILURE
        }
    }
}

async fn serve(engine: Arc<Engine>, instance: Instance) -> io::Result<()> {
    let mut terminate = signal(SignalKind::terminate())?;
    let mut interrupt = signal(SignalKind::interrupt())?;
    let server = Server::bind(engine, instance)?;
    log(format!("The Engine is listening on {}.", server.socket_path().display()));
    server
        .run(async move {
            tokio::select! {
                _ = terminate.recv() => {}
                _ = interrupt.recv() => {}
            }
        })
        .await
}
