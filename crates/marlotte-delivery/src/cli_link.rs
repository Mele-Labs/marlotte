//! The stable `marlotte` command: `~/.local/bin/marlotte` links to the CLI inside the installed app, so a switch to a
//! new build keeps it working with no step on the person's side, and a path they put on `PATH` once stays good.

use std::fs;
use std::io;
use std::os::unix::fs::symlink;
use std::path::{Path, PathBuf};

use crate::paths::installed_app;

/// The CLI inside a bundle, beside the app's own executable. Not `marlotte`: a bundle's `Contents/MacOS` is on a
/// case-insensitive volume, where that is the app's `Marlotte`.
const BUNDLED_CLI: &str = "Contents/MacOS/marlotte-cli";

/// What [`install_cli_link`] did.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum CliLink {
    /// There was no link; it was made.
    Created,
    /// It pointed into another `Marlotte.app`, or at one that is gone; it points here now.
    Replaced,
    /// It already pointed here.
    Unchanged,
    /// Something else holds the name: a file, or a link to somewhere that is no `Marlotte.app`, such as a
    /// cargo-installed binary. It was left alone.
    Foreign(PathBuf),
}

/// Makes `~/.local/bin/marlotte` a symlink to the CLI inside `app`, creating `~/.local/bin` when missing. Replaces only
/// a link of Marlotte's own, one into some `Marlotte.app`; anything else on that name is someone's own install.
pub fn install_cli_link(app: &Path) -> io::Result<CliLink> {
    let home = std::env::var_os("HOME").filter(|home| !home.is_empty()).ok_or_else(|| io::Error::other("HOME is not set"))?;
    link_in(Path::new(&home), app)
}

fn link_in(home: &Path, app: &Path) -> io::Result<CliLink> {
    let bin = home.join(".local/bin");
    let link = bin.join("marlotte");
    let target = app.join(BUNDLED_CLI);
    let replaces = match fs::symlink_metadata(&link) {
        Err(error) if error.kind() == io::ErrorKind::NotFound => false,
        Err(error) => return Err(error),
        Ok(meta) if !meta.file_type().is_symlink() => return Ok(CliLink::Foreign(link)),
        Ok(_) => {
            let current = fs::read_link(&link)?;
            if current == target {
                return Ok(CliLink::Unchanged);
            }
            if !into_marlotte_app(&current) {
                return Ok(CliLink::Foreign(link));
            }
            true
        }
    };
    fs::create_dir_all(&bin)?;
    // A link made beside it and renamed over it, so `marlotte` never goes missing in between.
    let staging = bin.join(format!(".marlotte.{}", std::process::id()));
    let _ = fs::remove_file(&staging);
    symlink(&target, &staging)?;
    if let Err(error) = fs::rename(&staging, &link) {
        let _ = fs::remove_file(&staging);
        return Err(error);
    }
    Ok(if replaces { CliLink::Replaced } else { CliLink::Created })
}

/// Whether a link's target is inside a bundle named `Marlotte.app`.
fn into_marlotte_app(target: &Path) -> bool {
    installed_app(target).is_some_and(|app| app.file_name().is_some_and(|name| name == "Marlotte.app"))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn app(dir: &Path, parent: &str) -> PathBuf {
        dir.join(parent).join("Marlotte.app")
    }

    fn linked_to(home: &Path) -> PathBuf {
        fs::read_link(home.join(".local/bin/marlotte")).unwrap()
    }

    #[test]
    fn a_missing_link_is_made_with_its_directory() {
        let home = tempfile::tempdir().unwrap();
        let app = app(home.path(), "Applications");
        assert_eq!(link_in(home.path(), &app).unwrap(), CliLink::Created);
        assert_eq!(linked_to(home.path()), app.join("Contents/MacOS/marlotte-cli"));
    }

    #[test]
    fn a_link_already_here_is_left_as_it_is() {
        let home = tempfile::tempdir().unwrap();
        let app = app(home.path(), "Applications");
        link_in(home.path(), &app).unwrap();
        assert_eq!(link_in(home.path(), &app).unwrap(), CliLink::Unchanged);
        assert_eq!(linked_to(home.path()), app.join("Contents/MacOS/marlotte-cli"));
    }

    #[test]
    fn a_link_into_another_marlotte_app_is_replaced() {
        let home = tempfile::tempdir().unwrap();
        link_in(home.path(), &app(home.path(), "Old")).unwrap();
        let new = app(home.path(), "Applications");
        assert_eq!(link_in(home.path(), &new).unwrap(), CliLink::Replaced);
        assert_eq!(linked_to(home.path()), new.join("Contents/MacOS/marlotte-cli"));
    }

    #[test]
    fn someone_elses_file_or_link_is_left_alone() {
        let home = tempfile::tempdir().unwrap();
        let app = app(home.path(), "Applications");
        let bin = home.path().join(".local/bin");
        let link = bin.join("marlotte");
        fs::create_dir_all(&bin).unwrap();

        fs::write(&link, "their own build").unwrap();
        assert_eq!(link_in(home.path(), &app).unwrap(), CliLink::Foreign(link.clone()));
        assert_eq!(fs::read_to_string(&link).unwrap(), "their own build");

        fs::remove_file(&link).unwrap();
        let cargo = home.path().join(".cargo/bin/marlotte");
        symlink(&cargo, &link).unwrap();
        assert_eq!(link_in(home.path(), &app).unwrap(), CliLink::Foreign(link.clone()));
        assert_eq!(fs::read_link(&link).unwrap(), cargo);
    }
}
