//! What the design-lab example does before it opens a window. Each run gets its own app directory, so two Labs at
//! once no longer delete each other's preferences mid-start, and a step that fails prints why and exits 1. A panic
//! here unwinds through AppKit's Apple Event dispatch, which aborts with SIGABRT and drops the message (#49).

use std::fmt::Display;
use std::path::{Path, PathBuf};

use gpui::App;

use super::{compare, portraits};
use crate::plugin_proof;
use crate::theme;
use crate::theme_proof::install_test_patterns;
use crate::voyage_row_fixture::load_fonts;

/// Run `run`'s own app directory under the Lab's output; the example passes its process id.
pub fn app_dir(run: u32) -> PathBuf {
    PathBuf::from(compare::OUT).join(format!("app-{run}"))
}

/// Removes the app directories under `out` left by runs that have ended, keeping this run's and any whose process
/// `running` says is still alive. A run that exits before its own cleanup (a crash, a kill) leaves one behind.
pub fn sweep_stale(out: &Path, running: impl Fn(u32) -> bool) {
    let Ok(entries) = std::fs::read_dir(out) else { return };
    for entry in entries.flatten() {
        let name = entry.file_name();
        let Some(run) = name.to_str().and_then(|name| name.strip_prefix("app-")).and_then(|run| run.parse::<u32>().ok()) else {
            continue;
        };
        if run != std::process::id() && !running(run) {
            std::fs::remove_dir_all(entry.path()).ok();
        }
    }
}

/// Whether process `run` exists, by `ps`, which answers for another user's process too.
pub fn running(run: u32) -> bool {
    std::process::Command::new("/bin/ps")
        .args(["-p", &run.to_string()])
        .stdout(std::process::Stdio::null())
        .status()
        .is_ok_and(|status| status.success())
}

/// Prints why the Lab can't go on and exits 1. gpui's quit is dispatched to the main queue, so it would never run
/// before the exit; exiting is the quit.
pub fn fail(why: impl Display) -> ! {
    eprintln!("design-lab: {why}");
    std::process::exit(1)
}

/// A fresh preference in `app_dir`, so a view set up from the flags is the same every time, then the packs, plugins
/// and fonts the Lab shows. A step that fails goes through [`fail`].
pub fn prepare(app_dir: &Path, cx: &mut App) {
    std::fs::remove_dir_all(app_dir).ok();
    match theme::init(app_dir, cx) {
        Ok(None) => {}
        Ok(Some(report)) => eprintln!("{report}"),
        Err(report) => fail(report),
    }
    install_test_patterns(cx).unwrap_or_else(|report| fail(format!("the test-pattern packs: {report}")));
    portraits::install_gap(app_dir, cx).unwrap_or_else(|report| fail(format!("the gap crew pack: {report}")));
    plugin_proof::install(cx).unwrap_or_else(|refusal| fail(format!("the proof's plugins: {refusal:?}")));
    load_fonts(cx).unwrap_or_else(|why| fail(format!("the Voyage row's fonts: {why}")));
}

#[cfg(test)]
mod tests {
    use std::fs;
    use std::process::Command;

    use gpui::TestAppContext;

    use super::*;

    #[test]
    fn two_runs_prepare_their_own_app_directories() {
        let (first, second) = (u32::MAX - 1, u32::MAX - 2);
        let (first_dir, second_dir) = (app_dir(first), app_dir(second));
        assert_ne!(first_dir, second_dir);
        assert!(first_dir.starts_with(compare::OUT) && second_dir.starts_with(compare::OUT));

        // The second run's fresh start leaves the first run's preference where it was.
        TestAppContext::single().update(|cx| prepare(&first_dir, cx));
        let preference = fs::read_dir(&first_dir).unwrap().count();
        TestAppContext::single().update(|cx| prepare(&second_dir, cx));
        assert!(preference > 0 && fs::read_dir(&first_dir).unwrap().count() == preference, "the first run's directory is intact");
        for dir in [first_dir, second_dir] {
            fs::remove_dir_all(dir).unwrap();
        }
    }

    #[test]
    fn a_launch_removes_the_directories_of_runs_that_have_ended() {
        let out = std::env::temp_dir().join(format!("marlotte-lab-sweep-{}", std::process::id()));
        let own = format!("app-{}", std::process::id());
        for name in ["app-11", "app-12", own.as_str(), "app-x", "notes"] {
            fs::create_dir_all(out.join(name)).unwrap();
        }
        sweep_stale(&out, |run| run == 12);
        let mut left: Vec<String> = fs::read_dir(&out).unwrap().map(|entry| entry.unwrap().file_name().into_string().unwrap()).collect();
        left.sort();
        let mut expected = vec!["app-12".to_string(), own, "app-x".to_string(), "notes".to_string()];
        expected.sort();
        assert_eq!(left, expected, "only the ended run's directory goes");
        fs::remove_dir_all(out).unwrap();
        assert!(running(std::process::id()) && !running(u32::MAX - 3));
    }

    /// The file standing where the app directory should be, for the run in a process of its own.
    const APP_FILE: &str = "MARLOTTE_LAB_APP_FILE";

    /// Run by `a_failed_theme_init_exits_1_with_its_reason` in a process of its own, since `fail` exits.
    #[test]
    #[ignore = "exits the process; run by a_failed_theme_init_exits_1_with_its_reason"]
    fn prepare_where_the_app_directory_is_a_file() {
        let file = PathBuf::from(std::env::var(APP_FILE).unwrap());
        TestAppContext::single().update(|cx| prepare(&file, cx));
    }

    #[test]
    fn a_failed_theme_init_exits_1_with_its_reason() {
        let file = std::env::temp_dir().join(format!("marlotte-lab-app-file-{}", std::process::id()));
        fs::write(&file, "not a directory").unwrap();
        let out = Command::new(std::env::current_exe().unwrap())
            .env(APP_FILE, &file)
            .args(["--exact", "design_lab::launch::tests::prepare_where_the_app_directory_is_a_file", "--ignored", "--nocapture"])
            .output()
            .unwrap();
        fs::remove_file(file).unwrap();
        let stderr = String::from_utf8_lossy(&out.stderr);
        assert_eq!(out.status.code(), Some(1), "exits 1, not 0 or a panic's 101: {stderr}");
        assert!(stderr.contains("design-lab: "), "prints its reason: {stderr}");
        assert!(!stderr.contains("panicked"), "no panic: {stderr}");
    }
}
