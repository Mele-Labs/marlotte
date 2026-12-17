//! The default build's command line is the one 5e2852c shipped: `upgrade` and `rollback` are crew-messaging only
//! (final review S2).
#![allow(unexpected_cfgs)]
#![cfg(not(crew_messaging))]

use std::process::{Command, Stdio};

const ENGINED: &str = env!("CARGO_BIN_EXE_marlotte-fleetd");

/// `marlotte-fleetd --help` at 5e2852c, byte for byte.
const AT_5E2852C: &str = "Usage: marlotte-fleetd [install | uninstall]
  (none)      Runs the Engine in the foreground
  install     Writes the login item and starts it through launchd
  uninstall   Stops it and removes the login item
";

#[test]
fn help_is_the_text_5e2852c_shipped() {
    for flag in ["--help", "-h"] {
        let out = Command::new(ENGINED).arg(flag).stdin(Stdio::null()).output().unwrap();
        assert!(out.status.success(), "{flag}: {:?}", out.status);
        assert_eq!(String::from_utf8(out.stdout).unwrap(), AT_5E2852C, "{flag}");
    }
}

#[test]
fn upgrade_and_rollback_are_not_commands_of_the_default_build() {
    let dir = tempfile::Builder::new().prefix("mvd-").tempdir_in("/tmp").unwrap();
    let home = dir.path().join("h");
    std::fs::create_dir(&home).unwrap();
    let home = home.to_str().unwrap();
    let export = dir.path().join("export");
    for args in [
        vec!["upgrade", "--home", home],
        vec!["rollback", "--home", home, "--to", "x", "--export", export.to_str().unwrap()],
    ] {
        let out = Command::new(ENGINED).args(&args).stdin(Stdio::null()).output().unwrap();
        assert_eq!(out.status.code(), Some(64), "{args:?}");
        assert_eq!(String::from_utf8(out.stderr).unwrap(), AT_5E2852C, "{args:?}: the usage, nothing else");
    }
    assert_eq!(std::fs::read_dir(home).unwrap().count(), 0, "nothing was made in the home");
    assert!(!export.exists());
}
