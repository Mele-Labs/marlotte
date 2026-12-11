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
