//! The login item: `~/Library/LaunchAgents/com.marlotte.fleet.plist`, run by launchd at login and
//! again whenever Engine exits on a failure. A clean exit stays down: an Engine that found the lock
//! held exits 0 and would otherwise be started again every few seconds, and after a clean stop the
//! next client starts the Engine on first use.

use std::fs::{self, DirBuilder};
use std::io;
use std::os::unix::fs::{DirBuilderExt, MetadataExt};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};

use marlotte_engine::{default_home, HOME_ENV};

use crate::log::log;

/// The login item's launchd label.
pub const LABEL: &str = "com.marlotte.fleet";

/// Where the login item lives for the user whose home folder is `user_home`.
pub fn plist_path(user_home: &Path) -> PathBuf {
    user_home.join("Library/LaunchAgents").join(format!("{LABEL}.plist"))
}

/// The login item: run `exe` at login and again after a failure, logging to `<engine_home>/fleet.log`.
/// `moved_home` is `MARLOTTE_FLEET_HOME` when it is set, passed on to the Engine.
pub fn plist(exe: &Path, engine_home: &Path, moved_home: Option<&Path>) -> String {
    let log = escape(&engine_home.join("fleet.log"));
    let environment = match moved_home {
        Some(home) => format!(
            "\t<key>EnvironmentVariables</key>\n\t<dict>\n\t\t<key>{HOME_ENV}</key>\n\t\t<string>{}</string>\n\t</dict>\n",
            escape(home)
        ),
        None => String::new(),
    };
    format!(
        r#"<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
	<key>Label</key>
	<string>{LABEL}</string>
	<key>ProgramArguments</key>
	<array>
		<string>{exe}</string>
	</array>
	<key>RunAtLoad</key>
	<true/>
	<key>KeepAlive</key>
	<dict>
		<key>SuccessfulExit</key>
		<false/>
	</dict>
	<key>StandardOutPath</key>
	<string>{log}</string>
	<key>StandardErrorPath</key>
	<string>{log}</string>
{environment}</dict>
</plist>
"#,
        exe = escape(exe),
    )
}

fn escape(path: &Path) -> String {
    path.to_string_lossy()
        .replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
}

fn user_home() -> io::Result<PathBuf> {
    std::env::var_os("HOME")
        .filter(|home| !home.is_empty())
        .map(PathBuf::from)
        .ok_or_else(|| io::Error::other("HOME is not set."))
}

/// `gui/<uid>`, the launchd domain of the user who owns the home folder.
fn domain(user_home: &Path) -> io::Result<String> {
    Ok(format!("gui/{}", fs::metadata(user_home)?.uid()))
}

fn launchctl(args: &[&str], quiet: bool) -> io::Result<bool> {
    let mut command = Command::new("launchctl");
    command.args(args);
    if quiet {
        command.stdout(Stdio::null()).stderr(Stdio::null());
    }
    Ok(command.status()?.success())
}

/// `marlotte-fleetd install`: writes the login item for this program and starts it through
/// launchd, replacing one already loaded. Returns the plist's path.
pub fn install() -> io::Result<PathBuf> {
    let exe = std::env::current_exe()?.canonicalize()?;
    let engine_home = std::path::absolute(default_home().map_err(|e| io::Error::other(e.message))?)?;
    DirBuilder::new().recursive(true).mode(0o700).create(&engine_home)?;
    let moved = std::env::var_os(HOME_ENV).filter(|home| !home.is_empty()).map(|_| engine_home.as_path());

    let user_home = user_home()?;
    let path = plist_path(&user_home);
    if let Some(agents) = path.parent() {
        fs::create_dir_all(agents)?;
    }
    fs::write(&path, plist(&exe, &engine_home, moved))?;

    let domain = domain(&user_home)?;
    let service = format!("{domain}/{LABEL}");
    if launchctl(&["print", &service], true)? {
        launchctl(&["bootout", &service], false)?;
    }
    let plist_arg = path.to_string_lossy();
    if !launchctl(&["bootstrap", &domain, &plist_arg], false)? {
        return Err(io::Error::other(format!("launchctl bootstrap {domain} {plist_arg} failed.")));
    }
    Ok(path)
}

/// `marlotte-fleetd uninstall`: stops the login item through launchd and removes it. Returns the
/// plist's path.
pub fn uninstall() -> io::Result<PathBuf> {
    let user_home = user_home()?;
    let service = format!("{}/{LABEL}", domain(&user_home)?);
    if !launchctl(&["bootout", &service], false)? {
        log(format!("launchd had no {service} running."));
    }
    let path = plist_path(&user_home);
    match fs::remove_file(&path) {
        Ok(()) => {}
        Err(e) if e.kind() == io::ErrorKind::NotFound => {}
        Err(e) => return Err(e),
    }
    Ok(path)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_login_item_runs_engine_at_login_restarts_it_after_a_failure_and_logs_to_its_home() {
        let engine_home = Path::new("/Users/nick/Library/Application Support/Marlotte/Fleet");
        let plist = plist(Path::new("/Applications/Marlotte.app/Contents/MacOS/marlotte-fleetd"), engine_home, None);
        assert_eq!(
            plist,
            r#"<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
	<key>Label</key>
	<string>com.marlotte.fleet</string>
	<key>ProgramArguments</key>
	<array>
		<string>/Applications/Marlotte.app/Contents/MacOS/marlotte-fleetd</string>
	</array>
	<key>RunAtLoad</key>
	<true/>
	<key>KeepAlive</key>
	<dict>
		<key>SuccessfulExit</key>
		<false/>
	</dict>
	<key>StandardOutPath</key>
	<string>/Users/nick/Library/Application Support/Marlotte/Fleet/fleet.log</string>
	<key>StandardErrorPath</key>
	<string>/Users/nick/Library/Application Support/Marlotte/Fleet/fleet.log</string>
</dict>
</plist>
"#
        );
    }

    #[test]
    fn a_moved_home_is_passed_on_and_paths_are_escaped() {
        let home = Path::new("/tmp/mf-a&b");
        let plist = plist(Path::new("/opt/<engine>/marlotte-fleetd"), home, Some(home));
        assert!(plist.contains("<string>/opt/&lt;engine&gt;/marlotte-fleetd</string>"), "{plist}");
        assert!(plist.contains("<key>StandardErrorPath</key>\n\t<string>/tmp/mf-a&amp;b/fleet.log</string>"), "{plist}");
        assert!(
            plist.ends_with(
                "\t<key>EnvironmentVariables</key>\n\t<dict>\n\t\t<key>MARLOTTE_FLEET_HOME</key>\n\t\t<string>/tmp/mf-a&amp;b</string>\n\t</dict>\n</dict>\n</plist>\n"
            ),
            "{plist}"
        );
    }

    #[test]
    fn the_login_item_lives_in_launch_agents() {
        assert_eq!(
            plist_path(Path::new("/Users/nick")),
            Path::new("/Users/nick/Library/LaunchAgents/com.marlotte.fleet.plist")
        );
    }
}
