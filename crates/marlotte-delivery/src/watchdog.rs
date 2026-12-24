//! The watchdog: a `/bin/sh` script that outlives the process that switched or reverted, and rolls back a build that
//! never confirmed it started, so a build that crashes at launch does not wait for the person to open Marlotte again.
//!
//! The script finds the new build's process by its main executable: any process other than the old one whose first
//! argument is `<app>/Contents/MacOS/Marlotte`, from `ps -axo pid=,args=`. Only that one counts, so a helper run from
//! the bundle, such as a voyage's keeper that outlives the app, never passes for a build that started. Its decision
//! table is generated from
//! [`verdict`], so the script and the tested function cannot disagree.

use std::io;
use std::path::Path;

use serde::Serialize;

use crate::install::{Pending, State};
use crate::paths::Layout;

/// How long the watchdog waits for the new build to confirm it started.
pub(crate) const LIMIT_SECS: u32 = 90;

/// Stands in for the time in the records the script writes; it prints the real one in its place.
const TIME: &str = "@@TIME@@";

/// What the watchdog does after one look.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum Verdict {
    /// The new build confirmed it started: nothing to do.
    Done,
    /// Look again in a second.
    Wait,
    /// Unconfirmed and not running: put the previous build back.
    RollBack,
    /// Unconfirmed but still running at the time limit: leave it, and let its next launch decide.
    LeaveAlone,
}

/// `seen_running` is whether any look so far found the new build running; `timed_out`, whether the limit has passed.
/// A build not yet seen running is given until the limit to start.
pub(crate) fn verdict(confirmed: bool, running: bool, seen_running: bool, timed_out: bool) -> Verdict {
    match (confirmed, running, seen_running, timed_out) {
        (true, ..) => Verdict::Done,
        (false, true, _, true) => Verdict::LeaveAlone,
        (false, true, _, false) => Verdict::Wait,
        (false, false, true, _) | (false, false, _, true) => Verdict::RollBack,
        (false, false, false, false) => Verdict::Wait,
    }
}

/// `open -n <app>`, the relaunch the real watchdog runs after a rollback.
pub(crate) fn open_new(app: &Path) -> String {
    format!("open -n {}", quote(&app.to_string_lossy()))
}

/// The script that watches `pending`. `rolled_back` is the state to write if it rolls back, `old_pid` the process
/// that is exiting, and `relaunch` the shell command run after a rollback.
pub(crate) fn script(layout: &Layout, pending: &Pending, rolled_back: &State, old_pid: u32, limit: u32, relaunch: &str) -> io::Result<String> {
    let path = |path: &Path| quote(&path.to_string_lossy());
    let state = serde_json::to_string(rolled_back).map_err(io::Error::other)?;
    let (recovery_before, recovery_after) = around_time(&pending.recovery(TIME.to_string()))?;
    let [failed, recovered] = pending.rollback_records(TIME);
    let (failed_before, failed_after) = around_time(&failed)?;
    let (recovered_before, recovered_after) = around_time(&recovered)?;
    let exe = format!("{}/Contents/MacOS/Marlotte", layout.app.to_string_lossy());
    Ok(format!(
        r#"#!/bin/sh
# Marlotte's update watchdog, written by the build that switched. It waits for the new build to confirm it started,
# and if it never does and is not running, puts the previous build back, as the next launch would.
APP={app}
EXE={exe}
PREVIOUS={previous}
LEAVING={leaving}
PENDING={pending}
STATE={state_path}
RECOVERY={recovery}
LOG={log}
OLD_PID={old_pid}
LIMIT={limit}
STATE_JSON={state}
RECOVERY_BEFORE={recovery_before}
RECOVERY_AFTER={recovery_after}
FAILED_BEFORE={failed_before}
FAILED_AFTER={failed_after}
RECOVERED_BEFORE={recovered_before}
RECOVERED_AFTER={recovered_after}

# A process other than the one exiting, running the app's main executable.
running() {{
  ps -axo pid=,args= | {{
    while read -r pid args; do
      [ "$pid" = "$OLD_PID" ] && continue
      case "$args" in "$EXE"|"$EXE "*) exit 0 ;; esac
    done
    exit 1
  }}
}}

seen=0
waited=0
while :; do
  if [ -e "$PENDING" ]; then confirmed=0; else confirmed=1; fi
  if running; then live=1; seen=1; else live=0; fi
  if [ "$waited" -ge "$LIMIT" ]; then late=1; else late=0; fi
  case "$confirmed$live$seen$late" in
{arms}  esac
  sleep 1
  waited=$((waited + 1))
done

[ -d "$PREVIOUS" ] || exit 0
now=$(date -u +%Y-%m-%dT%H:%M:%SZ)
rm -rf "$LEAVING"
mkdir -p "${{LEAVING%/*}}"
mv "$APP" "$LEAVING" || exit 1
if ! mv "$PREVIOUS" "$APP"; then mv "$LEAVING" "$APP"; exit 1; fi
rm -rf "$LEAVING"
printf '%s\n' "$STATE_JSON" > "$STATE.new" && mv "$STATE.new" "$STATE"
printf '%s%s%s\n' "$RECOVERY_BEFORE" "$now" "$RECOVERY_AFTER" > "$RECOVERY.new" && mv "$RECOVERY.new" "$RECOVERY"
rm -f "$PENDING"
printf '%s%s%s\n' "$FAILED_BEFORE" "$now" "$FAILED_AFTER" >> "$LOG"
printf '%s%s%s\n' "$RECOVERED_BEFORE" "$now" "$RECOVERED_AFTER" >> "$LOG"
{relaunch}
"#,
        app = path(&layout.app),
        exe = quote(&exe),
        previous = path(&layout.previous()),
        leaving = path(&layout.leaving()),
        pending = path(&layout.pending()),
        state_path = path(&layout.state()),
        recovery = path(&layout.recovery()),
        log = path(&layout.log()),
        state = quote(&state),
        recovery_before = quote(&recovery_before),
        recovery_after = quote(&recovery_after),
        failed_before = quote(&failed_before),
        failed_after = quote(&failed_after),
        recovered_before = quote(&recovered_before),
        recovered_after = quote(&recovered_after),
        arms = arms(),
    ))
}

/// One `case` arm per verdict that ends the loop, matching `<confirmed><running><seen><late>` as four 0/1 digits.
fn arms() -> String {
    let mut arms = String::new();
    for (wanted, action) in [(Verdict::Done, "exit 0"), (Verdict::LeaveAlone, "exit 0"), (Verdict::RollBack, "break")] {
        let codes: Vec<String> = (0..16u8)
            .filter(|bits| {
                let [confirmed, running, seen, late] = [8, 4, 2, 1].map(|bit| bits & bit != 0);
                verdict(confirmed, running, seen, late) == wanted
            })
            .map(|bits| format!("{bits:04b}"))
            .collect();
        arms += &format!("    {}) {action} ;; # {wanted:?}\n", codes.join("|"));
    }
    arms
}

/// `value` as one JSON line, split around its time.
fn around_time<T: Serialize>(value: &T) -> io::Result<(String, String)> {
    let json = serde_json::to_string(value).map_err(io::Error::other)?;
    let (before, after) = json.split_once(TIME).ok_or_else(|| io::Error::other("no time to fill in"))?;
    Ok((before.to_string(), after.to_string()))
}

/// Single-quoted for the shell.
fn quote(text: &str) -> String {
    format!("'{}'", text.replace('\'', r"'\''"))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::feed::Channel;
    use crate::install::{read_json, write_json, Recovery};
    use crate::log::{self, Op, Outcome};
    use std::fs;
    use std::path::PathBuf;
    use std::process::{Child, Command};
    use std::time::{Duration, Instant};

    #[test]
    fn the_verdicts() {
        use Verdict::*;
        // (confirmed, running, seen running, timed out)
        assert_eq!(verdict(true, true, true, true), Done);
        assert_eq!(verdict(true, false, false, false), Done);
        assert_eq!(verdict(false, false, false, false), Wait, "not started yet");
        assert_eq!(verdict(false, true, true, false), Wait, "starting");
        assert_eq!(verdict(false, false, true, false), RollBack, "ran, then stopped unconfirmed");
        assert_eq!(verdict(false, false, false, true), RollBack, "never seen running");
        assert_eq!(verdict(false, true, true, true), LeaveAlone, "still running at the limit");
    }

    #[test]
    fn the_script_covers_every_verdict_but_wait() {
        let arms = arms();
        assert_eq!(arms.lines().count(), 3);
        assert!(arms.contains("1000|1001|1010|1011|1100|1101|1110|1111) exit 0 ;; # Done"), "{arms}");
        assert!(arms.contains("0101|0111) exit 0 ;; # LeaveAlone"), "{arms}");
        assert!(arms.contains("0001|0010|0011) break ;; # RollBack"), "{arms}");
    }

    #[test]
    fn quoting_survives_a_quote() {
        let out = Command::new("/bin/sh").arg("-c").arg(format!("printf %s {}", quote("it's a 'test' $HOME"))).output().unwrap();
        assert_eq!(String::from_utf8(out.stdout).unwrap(), "it's a 'test' $HOME");
    }

    /// Build 61 installed with 60 kept as previous, a pending marker for 61, and the watchdog script for it.
    struct Switched {
        _dir: tempfile::TempDir,
        layout: Layout,
        script: PathBuf,
    }

    impl Switched {
        fn new(limit: u32) -> Self {
            let dir = tempfile::tempdir().unwrap();
            let layout = Layout::new(&dir.path().join("data"), &dir.path().join("Applications/Marlotte.app"));
            for (app, tag) in [(layout.app.clone(), "build-61-abcdef0"), (layout.previous(), "build-60-abcdef0")] {
                fs::create_dir_all(&app).unwrap();
                fs::write(app.join("tag"), tag).unwrap();
            }
            let pending = Pending {
                build: "build-61-abcdef0".into(),
                channel: Some(Channel::Nightly),
                previous: "build-60-abcdef0".into(),
                launches: 1,
                revert: false,
                engined_changed: false,
                aside: Some(crate::Aside { kept: "newer".into(), state: "as left".into() }),
            };
            write_json(&layout.pending(), &pending).unwrap();
            let state = State { previous: Some("build-60-abcdef0".into()), skipped: vec!["build-59-abcdef0".into()], before: Some("before-61".into()) };
            write_json(&layout.state(), &state).unwrap();
            let text = script(&layout, &pending, &pending.rolled_back(state), std::process::id(), limit, "true").unwrap();
            let script = layout.updates.join("watchdog.sh");
            fs::write(&script, text).unwrap();
            Self { _dir: dir, layout, script }
        }

        /// Runs `program` as the app's executable, as `open` starts it: its first argument is the executable's path.
        /// A copy of a system binary cannot stand in, since macOS kills or holds one run from elsewhere.
        fn start_app(&self, program: &str, args: &[&str]) -> Child {
            self.start_from_bundle("Marlotte", program, args)
        }

        /// Runs `program` as `Contents/MacOS/<name>` in the installed bundle.
        fn start_from_bundle(&self, name: &str, program: &str, args: &[&str]) -> Child {
            Command::new("/bin/bash")
                .args(["-c", r#"exec -a "$0" "$@""#])
                .arg(self.layout.app.join("Contents/MacOS").join(name))
                .arg(program)
                .args(args)
                .spawn()
                .unwrap()
        }

        /// Runs the script to its end, returning how long it took.
        fn watch(&self) -> Duration {
            let started = Instant::now();
            let out = Command::new("/bin/sh").arg(&self.script).output().unwrap();
            assert!(out.status.success(), "{}", String::from_utf8_lossy(&out.stderr));
            started.elapsed()
        }

        fn installed(&self) -> String {
            fs::read_to_string(self.layout.app.join("tag")).unwrap()
        }
    }

    fn assert_rolled_back(switched: &Switched) {
        let layout = &switched.layout;
        assert_eq!(switched.installed(), "build-60-abcdef0");
        assert!(!layout.previous().exists() && !layout.leaving().exists());
        assert!(!layout.pending().exists());
        let state: State = read_json(&layout.state()).unwrap();
        assert_eq!(state, State { previous: None, skipped: vec!["build-59-abcdef0".into(), "build-61-abcdef0".into()], before: Some("before-61".into()) });
        let recovery: Recovery = read_json(&layout.recovery()).expect("recovered.json, as on_launch writes it");
        assert_eq!(recovery.message(), "Nightly 61 didn't start");
        assert_eq!(recovery.restored, "build-60-abcdef0");
        assert_eq!(recovery.aside.unwrap().kept, "newer", "the build put back learns which data was its own");
        assert_eq!(recovery.time.len(), "2026-12-10T22:02:50Z".len());
        let records: Vec<_> = log::read(&layout.log()).into_iter().map(|r| (r.op, r.outcome, r.build, r.time.len())).collect();
        assert_eq!(
            records,
            [
                (Op::Failed, Outcome::Failed, Some("build-61-abcdef0".into()), 20),
                (Op::Recovered, Outcome::Ok, Some("build-60-abcdef0".into()), 20),
            ]
        );
    }

    #[test]
    fn a_new_build_that_exits_at_once_is_rolled_back_at_the_limit() {
        let switched = Switched::new(2);
        assert!(switched.start_app("/usr/bin/true", &[]).wait().unwrap().success());
        let took = switched.watch();
        assert!(took >= Duration::from_secs(2), "waited the limit for it to start: {took:?}");
        assert_rolled_back(&switched);
    }

    #[test]
    fn a_new_build_that_ran_then_stopped_unconfirmed_is_rolled_back_before_the_limit() {
        let switched = Switched::new(30);
        let mut app = switched.start_app("/bin/sleep", &["1"]);
        let took = switched.watch();
        app.wait().unwrap();
        assert!(took < Duration::from_secs(10), "rolled back once it stopped: {took:?}");
        assert_rolled_back(&switched);
    }

    #[test]
    fn a_new_build_still_running_unconfirmed_is_left_alone() {
        let switched = Switched::new(2);
        let mut app = switched.start_app("/bin/sleep", &["30"]);
        switched.watch();
        app.kill().unwrap();
        app.wait().unwrap();
        assert_eq!(switched.installed(), "build-61-abcdef0");
        assert!(switched.layout.previous().exists());
        assert!(switched.layout.pending().exists(), "the next launch decides");
        assert!(!switched.layout.recovery().exists());
        assert!(log::read(&switched.layout.log()).is_empty());
    }

    #[test]
    fn a_helper_running_from_the_bundle_is_not_the_new_build() {
        let switched = Switched::new(2);
        let mut keeper = switched.start_from_bundle("marlotte-keeper", "/bin/sleep", &["30"]);
        let mut prefixed = switched.start_from_bundle("Marlotte-helper", "/bin/sleep", &["30"]);
        switched.watch();
        for child in [&mut keeper, &mut prefixed] {
            child.kill().unwrap();
            child.wait().unwrap();
        }
        assert_rolled_back(&switched);
    }

    #[test]
    fn a_confirmed_build_ends_the_watch_at_once() {
        let switched = Switched::new(30);
        fs::remove_file(switched.layout.pending()).unwrap();
        assert!(switched.watch() < Duration::from_secs(5));
        assert_eq!(switched.installed(), "build-61-abcdef0");
        assert!(switched.layout.previous().exists());
    }
}
