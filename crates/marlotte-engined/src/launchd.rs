//! The login item: `~/Library/LaunchAgents/com.marlotte.fleet.plist`, run by launchd at login and
//! again whenever Engine exits on a failure. A clean exit stays down: an Engine that found the lock
//! held exits 0 and would otherwise be started again every few seconds, and after a clean stop the
//! next client starts the Engine on first use.

use std::fs::{self, DirBuilder};
use std::io;
use std::os::unix::fs::DirBuilderExt;
use std::path::{Path, PathBuf};
use std::time::Duration;

use marlotte_engine::HOME_ENV;
use marlotte_engine_client::{
    installed_app, launchd_domain, standard_home_in, EngineClient, Launchctl, SystemLaunchctl, LAUNCHD_LABEL, STOP_WAIT,
};

use crate::log::log;

/// The login item's launchd label.
pub const LABEL: &str = LAUNCHD_LABEL;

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

/// `marlotte-fleetd install`: writes the login item for this program and starts it through
/// launchd, replacing one already loaded. Returns the plist's path.
pub fn install() -> io::Result<PathBuf> {
    let exe = std::env::current_exe()?.canonicalize()?;
    let moved = std::env::var_os(HOME_ENV).filter(|home| !home.is_empty()).map(PathBuf::from);
    install_as(&exe, &user_home()?, moved.as_deref(), &SystemLaunchctl)
}

/// [`install`] for the program `exe`, the user whose home folder is `user_home` and `MARLOTTE_FLEET_HOME` as `moved`,
/// through `launchctl`.
///
/// The login item runs only an installed `Marlotte.app`'s `marlotte-fleetd`, on this Mac's own Engine home. Refused,
/// before anything is written or launchd is asked, when `exe` is not inside an installed app or `moved` is set: a
/// development build or a disposable home runs without a login item.
pub fn install_as(exe: &Path, user_home: &Path, moved: Option<&Path>, launchctl: &dyn Launchctl) -> io::Result<PathBuf> {
    if let Some(moved) = moved {
        return Err(io::Error::other(format!(
            "{HOME_ENV} is set to {}. The login item runs only this Mac's own Engine home, so a disposable Engine needs none: a client starts it on first use.",
            moved.display()
        )));
    }
    if installed_app(exe).is_none() {
        return Err(io::Error::other(format!(
            "{} is not inside an installed Marlotte.app, so it is not installed as the login item. Set {HOME_ENV} to a disposable folder, such as /tmp/mf-try, to run it.",
            exe.display()
        )));
    }
    let engine_home = standard_home_in(user_home);
    DirBuilder::new().recursive(true).mode(0o700).create(&engine_home)?;

    let path = plist_path(user_home);
    if let Some(agents) = path.parent() {
        fs::create_dir_all(agents)?;
    }
    fs::write(&path, plist(exe, &engine_home, None))?;

    let domain = launchd_domain(user_home)?;
    let service = format!("{domain}/{LABEL}");
    if launchctl.run(&["print", &service])?.success {
        launchctl.run(&["bootout", &service])?;
    }
    let plist_arg = path.to_string_lossy();
    let bootstrapped = launchctl.run(&["bootstrap", &domain, &plist_arg])?;
    if !bootstrapped.success {
        return Err(io::Error::other(format!(
            "launchctl bootstrap {domain} {plist_arg} failed. {}",
            bootstrapped.stderr.trim()
        )));
    }
    Ok(path)
}

/// `marlotte-fleetd uninstall`: stops the login item through launchd and removes it, then stops an Engine a client
/// started on this Mac's own Engine home. Returns the plist's path.
pub fn uninstall() -> io::Result<PathBuf> {
    let user_home = user_home()?;
    uninstall_as(&user_home, &standard_home_in(&user_home), &SystemLaunchctl, STOP_WAIT)
}

/// [`uninstall`] for the user whose home folder is `user_home` and the Engine home `engine_home`, through `launchctl`,
/// waiting up to `wait` for a client-started Engine to stop.
pub fn uninstall_as(user_home: &Path, engine_home: &Path, launchctl: &dyn Launchctl, wait: Duration) -> io::Result<PathBuf> {
    let service = format!("{}/{LABEL}", launchd_domain(user_home)?);
    let booted_out = launchctl.run(&["bootout", &service])?;
    if !booted_out.success {
        log(format!("launchd had no {service} running."));
    }
    let path = plist_path(user_home);
    match fs::remove_file(&path) {
        Ok(()) => {}
        Err(e) if e.kind() == io::ErrorKind::NotFound => {}
        Err(e) => return Err(e),
    }
    // launchd stops only the Engine it started; one a client started would keep running from the removed app.
    let stopped = tokio::runtime::Builder::new_current_thread()
        .enable_io()
        .enable_time()
        .build()?
        .block_on(EngineClient::at(engine_home).stop(launchctl, wait))
        .map_err(|e| io::Error::other(format!("Removed the login item {}, but {e}", path.display())))?;
    if let Some(stopped) = stopped {
        log(format!("Stopped the Engine a client started (pid {}).", stopped.pid));
    }
    Ok(path)
}

#[cfg(test)]
mod tests {
    use std::cell::RefCell;

    use marlotte_engine_client::LaunchctlOutput;

    use super::*;

    /// A `launchctl` that records what it was asked and succeeds, so no test reaches launchd.
    #[derive(Default)]
    struct Recorded(RefCell<Vec<String>>);

    impl Launchctl for Recorded {
        fn run(&self, args: &[&str]) -> io::Result<LaunchctlOutput> {
            self.0.borrow_mut().push(args.join(" "));
            Ok(LaunchctlOutput { success: args[0] != "print", ..LaunchctlOutput::default() })
        }
    }

    /// A disposable user home in /tmp, with an installed-looking `Marlotte.app` and a loose `cargo build` binary.
    fn user_home() -> (tempfile::TempDir, PathBuf, PathBuf) {
        let dir = tempfile::Builder::new().prefix("mv2-").tempdir_in("/tmp").unwrap();
        let app = dir.path().join("Applications/Marlotte.app/Contents");
        fs::create_dir_all(app.join("MacOS")).unwrap();
        fs::create_dir_all(app.join("Resources")).unwrap();
        fs::write(app.join("Resources/build.json"), r#"{"build":"7","channel":"nightly","commit":"abc","built_at":"x"}"#).unwrap();
        fs::write(app.join("MacOS/marlotte-fleetd"), "").unwrap();
        let loose = dir.path().join("src/target/debug/marlotte-fleetd");
        fs::create_dir_all(loose.parent().unwrap()).unwrap();
        fs::write(&loose, "").unwrap();
        let bundled = app.join("MacOS/marlotte-fleetd").canonicalize().unwrap();
        (dir, bundled, loose)
    }

    #[test]
    fn a_binary_outside_an_installed_app_is_not_installed_and_launchd_is_never_asked() {
        let (dir, _bundled, loose) = user_home();
        let launchctl = Recorded::default();
        let error = install_as(&loose, dir.path(), None, &launchctl).unwrap_err();
        assert_eq!(
            error.to_string(),
            format!(
                "{} is not inside an installed Marlotte.app, so it is not installed as the login item. Set MARLOTTE_FLEET_HOME to a disposable folder, such as /tmp/mf-try, to run it.",
                loose.display()
            )
        );
        assert_eq!(*launchctl.0.borrow(), Vec::<String>::new(), "no launchctl call");
        assert!(!plist_path(dir.path()).exists(), "no login item written");
        assert!(!standard_home_in(dir.path()).exists(), "no Engine home made");
    }

    #[test]
    fn a_moved_home_is_not_installed_even_from_an_installed_app() {
        let (dir, bundled, _loose) = user_home();
        let launchctl = Recorded::default();
        let moved = Path::new("/tmp/mv2-moved");
        let error = install_as(&bundled, dir.path(), Some(moved), &launchctl).unwrap_err();
        assert_eq!(
            error.to_string(),
            "MARLOTTE_FLEET_HOME is set to /tmp/mv2-moved. The login item runs only this Mac's own Engine home, so a disposable Engine needs none: a client starts it on first use."
        );
        assert_eq!(*launchctl.0.borrow(), Vec::<String>::new(), "no launchctl call");
        assert!(!plist_path(dir.path()).exists());
    }

    #[test]
    fn an_installed_apps_engine_is_installed_on_this_macs_own_home() {
        let (dir, bundled, _loose) = user_home();
        let launchctl = Recorded::default();
        let path = install_as(&bundled, dir.path(), None, &launchctl).unwrap();
        assert_eq!(path, plist_path(dir.path()));
        let written = fs::read_to_string(&path).unwrap();
        assert_eq!(written, plist(&bundled, &standard_home_in(dir.path()), None));
        let domain = launchd_domain(dir.path()).unwrap();
        assert_eq!(
            *launchctl.0.borrow(),
            vec![format!("print {domain}/com.marlotte.fleet"), format!("bootstrap {domain} {}", path.display())]
        );
    }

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
