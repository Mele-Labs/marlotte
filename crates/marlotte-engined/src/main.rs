//! `marlotte-fleetd`: runs Marlotte's Engine in the foreground; `install` and `uninstall` manage
//! its login item.

// `crew_messaging` builds the crew-messaging pilot, whose `upgrade` and `rollback` the default build leaves out.
#![allow(unexpected_cfgs)]

use std::fs::{self, DirBuilder};
use std::io;
use std::os::unix::fs::DirBuilderExt;
use std::path::{Path, PathBuf};
use std::process::ExitCode;
use std::sync::Arc;

use marlotte_engine::api::ErrorCode;
#[cfg(crew_messaging)]
use marlotte_engine::upgrade::{self, Records, Rollback, Upgrade};
use marlotte_engine::{default_home, Engine};
use marlotte_engine_client::{build_of, sha256_hex, REFUSED_FILE, SOCKET_PATH_MAX};
use marlotte_engined::{install, log, uninstall, Instance, Server};
use tokio::signal::unix::{signal, SignalKind};

#[cfg(not(crew_messaging))]
const USAGE: &str = "Usage: marlotte-fleetd [install | uninstall]
  (none)      Runs the Engine in the foreground
  install     Writes the login item and starts it through launchd
  uninstall   Stops it and removes the login item";

/// The crew-messaging build adds `upgrade` and `rollback`, which move a stopped home's store across a schema change.
#[cfg(crew_messaging)]
const USAGE: &str = "Usage: marlotte-fleetd [install | uninstall | upgrade | rollback]
  (none)      Runs the Engine in the foreground
  install     Writes the login item and starts it through launchd
  uninstall   Stops it and removes the login item
  upgrade --home HOME
              Backs up the stopped home's store, proves the backup restores, then migrates it
  rollback --home HOME --to BACKUP --export DIR
              Exports what changed since that upgrade's BACKUP to DIR, keeps the upgraded store, and puts BACKUP back";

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
        #[cfg(crew_messaging)]
        ["upgrade", "--home", home] => stopped(home, |home| {
            let (result, replacement) = upgrade::upgrade_reporting(home)?;
            let mut message = match result {
                Upgrade::Current(schema) => format!("The store is already at schema {schema}."),
                Upgrade::Upgraded { from, to, backup, manifest } => format!(
                    "Upgraded the store from schema {from} to {to}.\nBackup: {}\nManifest: {}\n{}",
                    backup.display(), manifest.display(), way_back(home, &backup)
                ),
            };
            if let Some(reason) = replacement {
                let notice = format!("The owner token was replaced ({reason}). Reopen the app to reconnect.");
                log(&notice);
                message.push_str(&format!("\n{notice}"));
            } else {
                message.push_str("\nThe owner credential is in the private directory.");
            }
            let kept = upgrade::kept_stores(home);
            if !kept.is_empty() {
                message.push_str(&format!(
                    "\nRecords made after an earlier upgrade and before its rollback, such as Pages, messages and reports, may not be in the store now. Nothing imports them back. Rollbacks kept the stores they replaced:\n  {}",
                    kept.join("\n  ")
                ));
            }
            Ok(message)
        }),
        #[cfg(crew_messaging)]
        ["rollback", "--home", home, "--to", backup, "--export", export] => stopped(home, |home| {
            match upgrade::rollback(home, Path::new(backup), Path::new(export))? {
                Rollback::RolledBack { schema, export, kept, returned, earlier, reports, records } => {
                    let mut said = format!(
                        "Rolled the store back to schema {schema}. Run the Engine that matches it.\nExport: {}\nUpgraded store kept: {}",
                        export.display(),
                        kept.display()
                    );
                    if returned > 0 {
                        said.push_str(&format!(
                            "\n{returned} rows the upgraded store no longer held, deleted or changed since the upgrade, are back as they were; each <table>.removed.jsonl in the export lists them."
                        ));
                    }
                    if let Some(earlier) = earlier {
                        said.push_str(&format!(
                            "\nThe store changed after an earlier rollback was stopped. That run's export was kept: {}",
                            earlier.display()
                        ));
                    }
                    said.push_str(&later_reports(reports));
                    said.push_str(&kept_records(&records));
                    Ok(said)
                }
                Rollback::Already { schema, export, kept, reports, moved, records } => Ok(format!(
                    "The store was already rolled back to schema {schema}. {}\nExport: {}\nUpgraded store kept: {}{}{}",
                    if moved { "Only the files of later reports were moved." } else { "Nothing was changed." },
                    export.display(),
                    kept.display(),
                    later_reports(reports),
                    kept_records(&records)
                )),
            }
        }),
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

/// Says where a rollback put the files of reports made after the upgrade.
#[cfg(crew_messaging)]
fn later_reports(moved: Option<upgrade::LaterReports>) -> String {
    let Some(upgrade::LaterReports { at, numbers }) = moved else { return String::new() };
    format!(
        "\nFiles attached to reports made after the upgrade were moved to: {}\nReport numbers: {}. The older Engine will use these numbers again for new reports. The export has the reports' text but not these files.",
        at.display(),
        upgrade::list(&numbers)
    )
}

/// Says what a rollback that kept the store's records left out of sight.
#[cfg(crew_messaging)]
fn kept_records(records: &Records) -> String {
    let Records::Kept { age_was } = records else { return String::new() };
    let mut said = "\nEvery Page, message, Voyage and report is still in the store, those made after the upgrade too. The older Engine \
                    cannot show where Pages belong, which are archived, which reports are resolved, the chosen looks, how each Voyage's overview is arranged, or the \
                    Ship's decisions and rules. Those are in the export, archived Pages show in its lists again, and nothing \
                    puts them back in a later upgrade."
        .to_owned();
    if let Some(days) = age_was {
        said.push_str(&format!(
            "\nThe older Engine removes any report past its age limit, open or not, so the limit was raised from {days} days to \
             its largest. Events are kept as long. It stays raised after a later upgrade. Set it back then, not before: marlotte call \
             settings.set --input '{{\"key\":\"retention.report_max_age_days\",\"value\":{days}}}'"
        ));
    }
    said
}

/// The command that undoes this upgrade, whole, to keep and paste.
#[cfg(crew_messaging)]
fn way_back(home: &Path, backup: &Path) -> String {
    let whole = |path: &Path| std::path::absolute(path).unwrap_or_else(|_| path.to_owned());
    let quoted = |path: &Path| format!("'{}'", whole(path).display().to_string().replace('\'', r"'\''"));
    let fleetd = std::env::current_exe().unwrap_or_else(|_| PathBuf::from("marlotte-fleetd"));
    format!(
        "To go back, stop the Engine and run this, with this build:\n  {} rollback --home {} --to {} --export {}\nDo not use the older build's rollback. It refuses this backup, and with an earlier upgrade's backup it can lose the files attached to reports.",
        quoted(&fleetd),
        quoted(home),
        quoted(backup),
        quoted(&backup.with_file_name("export"))
    )
}

/// Runs `step` on a home only while no Engine runs on it: it holds the home's lock throughout, and refuses, changing
/// nothing, when an Engine or another upgrade holds it.
#[cfg(crew_messaging)]
fn stopped(home: &str, step: impl FnOnce(&Path) -> Result<String, String>) -> ExitCode {
    let home = Path::new(home);
    if let Err(error) = marlotte_engine::registry::check_home(home) {
        eprintln!("{}", error.message);
        return ExitCode::FAILURE;
    }
    let lock = Instance::lock_path(home);
    // A home holds its store or the lock an Engine took on it. Anything else is left as it was, lock and all.
    let lock_existed = lock.is_file();
    if !home.is_dir() || !(lock_existed || home.join("fleet.sqlite").is_file()) {
        eprintln!("{} is not a Marlotte home. Nothing was changed.", home.display());
        return ExitCode::FAILURE;
    }
    // A refusal says "Nothing was changed." Only true if the lock was already there.
    let unchanged = |said: String| {
        if lock_existed {
            said
        } else {
            said.replace(
                "Nothing was changed.",
                &format!("Nothing else was changed; {} was made to hold the home.", lock.display()),
            )
        }
    };
    let _instance = match Instance::acquire(home) {
        Ok(Some(instance)) => instance,
        Ok(None) => {
            eprintln!(
                "An Engine is running on {}: it holds {}. Stop it first. Nothing was changed.",
                home.display(),
                Instance::lock_path(home).display()
            );
            return ExitCode::FAILURE;
        }
        Err(e) => {
            eprintln!("{}", unchanged(format!("Could not take {}: {e}. Nothing was changed.", lock.display())));
            return ExitCode::FAILURE;
        }
    };
    match step(home) {
        Ok(done) => {
            println!("{done}");
            ExitCode::SUCCESS
        }
        Err(why) => {
            eprintln!("{}", unchanged(why));
            ExitCode::FAILURE
        }
    }
}

/// Runs the Engine until SIGTERM or SIGINT. Exits 0 at once when another Engine holds the home's lock. An Engine that
/// cannot start says why in `<home>/fleet.refused` as well as `fleet.log`, for the client waiting on it; an Engine that
/// starts removes it. One that refuses its store, as newer or as failing to migrate, also exits 0, so the login item
/// does not restart it. So does a crew-messaging build on a store below its schema that holds anything: only
/// `upgrade` migrates that (`upgrade_required`).
#[allow(unexpected_cfgs)]
fn run() -> ExitCode {
    let home = match default_home() {
        Ok(home) => home,
        Err(e) => {
            log(e.message);
            return ExitCode::FAILURE;
        }
    };
    #[cfg(crew_messaging)]
    if let Err(error) = marlotte_engine::registry::check_home(&home) {
        log(error.message);
        return ExitCode::FAILURE;
    }
    let instance = match Instance::acquire(&home) {
        Ok(Some(instance)) => instance,
        Ok(None) => {
            log(format!(
                "Another Engine holds {}, so this one exits.",
                Instance::lock_path(&home).display()
            ));
            return ExitCode::SUCCESS;
        }
        Err(e) => return refuse(&home, format!("The Engine could not take {}: {e}", Instance::lock_path(&home).display())),
    };
    let socket = home.join("fleet.sock");
    let length = socket.as_os_str().len();
    if length > SOCKET_PATH_MAX {
        return refuse(
            &home,
            format!(
                "The Engine's socket {} would be {length} bytes, longer than the {SOCKET_PATH_MAX} macOS allows. Set MARLOTTE_FLEET_HOME to a shorter folder.",
                socket.display()
            ),
        );
    }
    let exe = std::env::current_exe().ok();
    let build = build_of(exe.as_deref().unwrap_or(Path::new("")), option_env!("MARLOTTE_COMMIT"));
    let sha256 = exe.as_deref().and_then(|exe| sha256_hex(exe).ok());
    let engine = match Engine::open(&home) {
        Ok(engine) => {
            #[cfg(crew_messaging)]
            if let Some(reason) = engine.owner_replaced() {
                // The reason only: never the token or its hash. Kept in the store too, as crew.owner_replaced.
                log(format!(
                    "The owner token in {} was replaced ({reason}). Reopen the app to use the new owner credential.",
                    home.display()
                ));
            }
            Arc::new(engine.with_build(build, sha256))
        }
        Err(e) => {
            let reason = format!("The Engine could not open its store in {}: {}", home.display(), e.message);
            let exit = refuse(&home, reason);
            // A store it refuses stays refused, so the Engine stays down rather than having the login item restart it
            // over and over. Its reason is in fleet.refused for the client.
            return if e.code == ErrorCode::Refused { ExitCode::SUCCESS } else { exit };
        }
    };
    let served = tokio::runtime::Builder::new_current_thread()
        .enable_io()
        .enable_time()
        .build()
        .map_err(Stop::Failed)
        .and_then(|runtime| runtime.block_on(serve(engine, instance, home.clone())));
    match served {
        Ok(()) => {
            log("The Engine stopped.");
            ExitCode::SUCCESS
        }
        Err(Stop::Refused(reason)) => refuse(&home, reason),
        Err(Stop::Failed(e)) => {
            log(format!("The Engine stopped on an error: {e}"));
            ExitCode::FAILURE
        }
    }
}

/// Logs why the Engine does not start and leaves it in `<home>/fleet.refused`, then exits on a failure.
fn refuse(home: &Path, reason: String) -> ExitCode {
    log(&reason);
    let written = DirBuilder::new()
        .recursive(true)
        .mode(0o700)
        .create(home)
        .and_then(|()| fs::write(home.join(REFUSED_FILE), format!("{reason}\n")));
    if let Err(e) = written {
        log(format!("{} could not be written: {e}", home.join(REFUSED_FILE).display()));
    }
    ExitCode::FAILURE
}

enum Stop {
    /// The Engine did not start serving.
    Refused(String),
    /// It served, then stopped on an error.
    Failed(io::Error),
}

impl From<io::Error> for Stop {
    fn from(e: io::Error) -> Self {
        Self::Failed(e)
    }
}

async fn serve(engine: Arc<Engine>, instance: Instance, home: PathBuf) -> Result<(), Stop> {
    let mut terminate = signal(SignalKind::terminate())?;
    let mut interrupt = signal(SignalKind::interrupt())?;
    let server = Server::bind(engine, instance)
        .map_err(|e| Stop::Refused(format!("The Engine could not listen on {}: {e}", home.join("fleet.sock").display())))?;
    match fs::remove_file(home.join(REFUSED_FILE)) {
        Ok(()) => {}
        Err(e) if e.kind() == io::ErrorKind::NotFound => {}
        Err(e) => log(format!("{} could not be removed: {e}", home.join(REFUSED_FILE).display())),
    }
    log(format!("The Engine is listening on {}.", server.socket_path().display()));
    server
        .run(async move {
            tokio::select! {
                _ = terminate.recv() => {}
                _ = interrupt.recv() => {}
            }
        })
        .await
        .map_err(Stop::Failed)
}
