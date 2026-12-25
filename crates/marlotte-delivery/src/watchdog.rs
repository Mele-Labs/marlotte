//! The watchdog: a `/bin/sh` script that outlives the process that switched or reverted, and rolls back a build that
//! never confirmed it started, so a build that crashes at launch does not wait for the person to open Marlotte again.
//!
//! The script finds the new build's process by its main executable: any process other than the old one whose first
//! argument is `<app>/Contents/MacOS/Marlotte`, from `ps -axo pid=,args=`. Only that one counts, so a helper run from
//! the bundle, such as a voyage's keeper that outlives the app, never passes for a build that started. Its decision
//! table is generated from [`verdict`], so the script and the tested function cannot disagree.
//!
//! It moves nothing itself, as a shell cannot make two bundles change places in one step. The previous build carries
//! `marlotte-update`, which rolls back as the next launch would. One without it is left to that launch.

use std::path::Path;

use crate::paths::Layout;

/// How long the watchdog waits for the new build to confirm it started.
pub(crate) const LIMIT_SECS: u32 = 90;

/// The updater's own program in a bundle that carries it.
const HELPER: &str = "Contents/MacOS/marlotte-update";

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

/// The script that watches for the launch-pending marker to go. `old_pid` is the process that is exiting.
pub(crate) fn script(layout: &Layout, old_pid: u32, limit: u32) -> String {
    let path = |path: &Path| quote(&path.to_string_lossy());
    format!(
        r#"#!/bin/sh
# Marlotte's update watchdog, written by the build that switched. It waits for the new build to confirm it started,
# and if it never does and is not running, has the previous build put itself back, as the next launch would.
APP={app}
EXE={exe}
HELPER={helper}
DATA={data}
PENDING={pending}
OLD_PID={old_pid}
LIMIT={limit}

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

[ -x "$HELPER" ] || exit 0
exec "$HELPER" rollback --data "$DATA" --app "$APP"
"#,
        app = path(&layout.app),
        exe = path(&layout.app.join("Contents/MacOS/Marlotte")),
        helper = path(&layout.previous().join(HELPER)),
        data = path(&layout.data),
        pending = path(&layout.pending()),
        arms = arms(),
    )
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

/// Single-quoted for the shell.
fn quote(text: &str) -> String {
    format!("'{}'", text.replace('\'', r"'\''"))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::feed::Channel;
    use crate::common::{Dir, World};
    use crate::install::{inode, read_json, write_json, Pending, Recovery, SetAside, State};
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
        world: World,
        layout: Layout,
        script: PathBuf,
    }

    impl Switched {
        fn new(limit: u32) -> Self {
            Self::opened(limit, 1)
        }

        /// 61 was opened `launches` times.
        fn opened(limit: u32, launches: u32) -> Self {
            let world = World::new("build-61-abcdef0");
            let layout = Layout::new(&world.data(), &world.app());
            // As a real bundle has it, but for running the test below in place of `marlotte-update`.
            let helper = layout.previous().join(HELPER);
            fs::create_dir_all(helper.parent().unwrap()).unwrap();
            fs::create_dir_all(layout.previous().join("Contents/Resources")).unwrap();
            fs::write(layout.previous().join("Contents/Resources/which"), "build-60-abcdef0").unwrap();
            let stand_in = "#!/bin/sh\nMARLOTTE_HELPER=\"$1|$2|$3|$4|$5\" exec '@' --exact watchdog::tests::helper --nocapture\n";
            fs::write(&helper, stand_in.replace('@', &std::env::current_exe().unwrap().to_string_lossy())).unwrap();
            fs::set_permissions(&helper, std::os::unix::fs::PermissionsExt::from_mode(0o755)).unwrap();
            let pending = Pending {
                build: "build-61-abcdef0".into(),
                channel: Some(Channel::Nightly),
                previous: "build-60-abcdef0".into(),
                launches,
                revert: false,
                engined_changed: false,
                bundle: inode(&layout.app),
                left: inode(&layout.previous()),
                before: Some("before-61".into()),
                undoing: false,
                aside: Some(crate::Aside { kept: "newer".into(), state: "as left".into(), engine: None }),
            };
            write_json(&layout.pending(), &pending).unwrap();
            let state = State { previous: Some("build-60-abcdef0".into()), skipped: vec!["build-59-abcdef0".into()], before: Some("before-61".into()), aside: None };
            write_json(&layout.state(), &state).unwrap();
            let script = layout.updates.join("watchdog.sh");
            fs::write(&script, super::script(&layout, std::process::id(), limit)).unwrap();
            Self { world, layout, script }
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
            self.world.installed()
        }
    }

    fn assert_rolled_back(switched: &Switched) {
        let layout = &switched.layout;
        assert_eq!(switched.installed(), "build-60-abcdef0");
        assert!(!layout.previous().exists());
        assert!(!layout.pending().exists());
        let state: State = read_json(&layout.state()).unwrap();
        let aside = SetAside { build: "build-60-abcdef0".into(), aside: crate::Aside { kept: "newer".into(), state: "as left".into(), engine: None } };
        assert_eq!(state, State { previous: None, skipped: vec!["build-59-abcdef0".into(), "build-61-abcdef0".into()], before: Some("before-61".into()), aside: Some(aside) });
        let recovery: Recovery = read_json(&layout.recovery()).expect("recovered.json, as on_launch writes it");
        assert_eq!(recovery.message(), "Nightly 61 didn't start");
        assert_eq!(recovery.restored, "build-60-abcdef0");
        assert_eq!(recovery.time.len(), "2026-12-10T22:02:50Z".len());
    }

    /// The same, and it is in the log.
    fn assert_rolled_back_and_logged(switched: &Switched) {
        assert_rolled_back(switched);
        let layout = &switched.layout;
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
        assert_rolled_back_and_logged(&switched);
    }

    #[test]
    fn a_new_build_that_ran_then_stopped_unconfirmed_is_rolled_back_before_the_limit() {
        let switched = Switched::new(300);
        let mut app = switched.start_app("/bin/sleep", &["600"]);
        // Traced, since how long a look takes is up to how busy the Mac is.
        let trace = switched.layout.updates.join("trace");
        let mut watchdog = Command::new("/bin/sh").arg("-x").arg(&switched.script).stdout(std::process::Stdio::null()).stderr(fs::File::create(&trace).unwrap()).spawn().unwrap();
        let traced = |line: &str| fs::read_to_string(&trace).unwrap().lines().any(|found| found == line);
        while !traced("+ seen=1") {
            assert!(watchdog.try_wait().unwrap().is_none(), "ended before it saw the app");
            std::thread::sleep(Duration::from_millis(50));
        }
        app.kill().unwrap();
        app.wait().unwrap();
        assert!(watchdog.wait().unwrap().success());
        assert!(!traced("+ late=1"), "it did not wait for the limit");
        assert_rolled_back_and_logged(&switched);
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
        assert_rolled_back_and_logged(&switched);
    }

    #[test]
    fn a_confirmed_build_ends_the_watch_at_once() {
        let switched = Switched::new(30);
        fs::remove_file(switched.layout.pending()).unwrap();
        // Traced, since how long a look takes is up to how busy the Mac is.
        let out = Command::new("/bin/sh").arg("-x").arg(&switched.script).output().unwrap();
        assert!(out.status.success());
        let trace = String::from_utf8(out.stderr).unwrap();
        assert!(trace.contains("+ case") && !trace.contains("+ sleep"), "ended at the first look: {trace}");
        assert_eq!(switched.installed(), "build-61-abcdef0");
        assert!(switched.layout.previous().exists());
    }

    /// What the stand-in for `marlotte-update` runs. It does nothing unless a watchdog above starts it.
    #[test]
    fn helper() {
        let Ok(asked) = std::env::var("MARLOTTE_HELPER") else { return };
        let args: Vec<String> = asked.split('|').map(str::to_string).collect();
        let data = PathBuf::from(&args[2]);
        let world = World::at(Dir::Given(data.ancestors().nth(2).unwrap().to_path_buf()));
        // Read before anything moves, as the real one's bundle is.
        let build = fs::read_to_string(world.app().parent().unwrap().join(".Marlotte-updates/previous/Marlotte.app/Contents/Resources/which")).unwrap();
        crate::kill::after(std::env::var("MARLOTTE_KILL_AFTER").ok().map(|steps| steps.parse().unwrap()));
        crate::helper::run(&args, PathBuf::from("/nowhere/Marlotte.app"), &build, &world, &mut &b""[..], &mut std::io::stdout()).unwrap();
        crate::kill::after(None);
        assert_eq!(world.launches.0.borrow().relaunched, [world.app()], "opened, through the fake");
    }

    #[test]
    fn a_watchdog_killed_anywhere_leaves_marlotte_installed_and_the_next_launch_settles_it() {
        for (launches, steps) in [0, 1].into_iter().flat_map(|launches| (1..20).map(move |steps| (launches, steps))) {
            let switched = Switched::opened(0, launches);
            let status = Command::new("/bin/sh").arg(&switched.script).env("MARLOTTE_KILL_AFTER", steps.to_string()).stdout(std::process::Stdio::null()).status().unwrap();
            let ended = status.success();
            // Whichever build is there, it is whole, and opening it once or twice ends with the previous one.
            for _ in 0..2 {
                let build = switched.installed();
                switched.world.updater(&build).on_launch().unwrap();
            }
            assert_rolled_back(&switched);
            assert!(!ended || steps > 4, "there was nothing to kill");
            assert!(ended || steps < 19, "it never ends");
        }
    }

    #[test]
    fn a_launch_and_the_watchdog_at_once_roll_back_once() {
        let switched = Switched::new(0);
        let settling = fs::File::create(switched.layout.settling()).unwrap();
        settling.lock().unwrap();
        let mut watchdog = Command::new("/bin/sh").arg(&switched.script).stdout(std::process::Stdio::null()).spawn().unwrap();
        std::thread::sleep(Duration::from_secs(1));
        settling.unlock().unwrap();
        let launch = switched.world.updater("build-61-abcdef0").on_launch();
        watchdog.wait().unwrap();
        assert!(matches!(launch, Ok(crate::Launch::RolledBack(_))), "{launch:?}");
        assert_rolled_back_and_logged(&switched);
    }

    #[test]
    fn a_build_that_carries_no_helper_is_left_to_the_next_launch() {
        let switched = Switched::new(0);
        fs::remove_file(switched.layout.previous().join(HELPER)).unwrap();
        switched.watch();
        assert_eq!(switched.installed(), "build-61-abcdef0");
        assert!(switched.layout.pending().exists());
        assert!(matches!(switched.world.updater("build-61-abcdef0").on_launch(), Ok(crate::Launch::RolledBack(_))));
        assert_rolled_back(&switched);
    }
}
