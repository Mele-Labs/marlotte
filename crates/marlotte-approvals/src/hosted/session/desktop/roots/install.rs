//! Desktop pilot installation. No discovery via HOME, environment override,
//! renderer input or fallback to the daily Engine. A test build can address
//! only its disposable fixture, never the dogfood installation.
use super::{identity, require, storage, Approvals, Outcome};
use marlotte_engine_client::EngineClient;
use rustix::fs::{mkdirat, open, openat, Mode, OFlags};
use std::{
    fs::File,
    path::{Path, PathBuf},
    sync::Arc,
};

#[cfg(any(test, feature = "disposable-desktop"))]
pub(super) const TEMP: &str = if cfg!(target_os = "macos") {
    "/private/tmp"
} else {
    "/tmp"
};

/// `/Users/<user>/.marlotte-trial`, where `scripts/try-marlotte` keeps the one disposable
/// build that is written in for days, because macOS clears `/private/tmp`.
#[cfg(any(test, feature = "disposable-desktop"))]
fn trials(folder: &Path) -> bool {
    folder
        .parent()
        .is_some_and(|user| user.parent() == Some(Path::new("/Users")))
        && folder.file_name() == Some(std::ffi::OsStr::new(".marlotte-trial"))
}

/// The crew's own Engine.
const DOGFOOD: &str = "Library/Application Support/Marlotte Dogfood/Fleet";
/// The desktop app's Engine, with the owner's data.
const DESKTOP: &str = "Library/Application Support/Marlotte Desktop/Fleet";

/// Whether `home` is exactly `/Users/<user>/<place>`.
fn is(home: &Path, place: &str) -> bool {
    let Some(user) = home.ancestors().nth(4) else {
        return false;
    };
    user.parent() == Some(Path::new("/Users")) && user.join(place).as_os_str() == home.as_os_str()
}

/// The one home a build that is not disposable may open. Chosen when it is built, so the desktop
/// app can never open the crew's Engine, nor the crew's build the owner's.
#[cfg(any(test, not(feature = "disposable-desktop")))]
const OWN: &str = if cfg!(feature = "owner-desktop") {
    DESKTOP
} else {
    DOGFOOD
};

/// What the Engine opens in its home by name, and would follow a link from.
#[cfg(any(test, feature = "owner-desktop"))]
const OPENED: [&str; 5] = [
    "fleet.sqlite",
    "fleet.sqlite-wal",
    "fleet.sqlite-shm",
    "fleet.sock",
    "fleet.lock",
];

/// The folders the Engine makes in its home. It would follow a link in place of one too: `backups` and
/// `upgrade` get whole copies of the store, before a migration and by `marlotte-fleetd upgrade`.
#[cfg(any(test, feature = "owner-desktop"))]
const FOLDERS: [&str; 5] = ["private", "bindings", "reports", "backups", "upgrade"];

/// The owner's home and the folder it is in are private to them, and nothing the Engine opens there
/// is a link to, or a second name of, a file somewhere else.
///
/// This is how things were when it looked. It does not hold them there: what is swapped in afterwards,
/// such as another socket, is not seen. Only something already running as the owner can do that.
#[cfg(any(test, feature = "owner-desktop"))]
fn private(home: &Path) -> Result<(), Outcome> {
    use std::os::unix::fs::{FileTypeExt, MetadataExt};
    identity(home.parent().ok_or(Outcome::Storage)?, true)?;
    identity(home, true)?;
    for name in OPENED {
        let found = match home.join(name).symlink_metadata() {
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => continue,
            found => found.map_err(storage)?,
        };
        let kind = found.file_type();
        let expected = if name == "fleet.sock" {
            kind.is_socket()
        } else {
            kind.is_file()
        };
        require(
            expected && found.nlink() == 1 && found.uid() == rustix::process::geteuid().as_raw(),
        )?;
    }
    for name in FOLDERS {
        let found = match home.join(name).symlink_metadata() {
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => continue,
            found => found.map_err(storage)?,
        };
        require(found.is_dir() && found.uid() == rustix::process::geteuid().as_raw())?;
    }
    Ok(())
}

/// A first installation is made before the Engine's first start, so its home is empty. One that holds
/// anything is another Engine's, such as the crew's `Fleet` moved here. What Finder leaves in a folder
/// it has shown is not anything: a plain file named `.DS_Store`, and only that.
///
/// So a second Ship can't be installed once the Engine has run. When there is one, this has to become
/// "empty, or already enrolled here".
#[cfg(any(test, feature = "owner-desktop"))]
fn unused(home: &Path) -> Result<(), Outcome> {
    for entry in home.read_dir().map_err(storage)? {
        let entry = entry.map_err(storage)?;
        // Of the entry itself, so a link by that name is not a file here.
        let plain = entry.file_type().map_err(storage)?.is_file();
        require(plain && entry.file_name() == ".DS_Store")?;
    }
    Ok(())
}

pub(super) fn target(home: &Path, ship: &str, repo: &Path) -> Result<(), Outcome> {
    require(
        !ship.is_empty()
            && ship.len() <= 64
            && !ship.starts_with('-')
            && ship
                .bytes()
                .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-'),
    )?;
    #[cfg(not(any(test, feature = "disposable-desktop")))]
    require(is(home, OWN))?;
    #[cfg(any(test, feature = "disposable-desktop"))]
    {
        let base = home.parent().ok_or(Outcome::Storage)?;
        require(
            !is(home, DOGFOOD)
                && !is(home, DESKTOP)
                && base
                    .parent()
                    .is_some_and(|p| p == Path::new(TEMP) || trials(p))
                && base
                    .file_name()
                    .and_then(|n| n.to_str())
                    .is_some_and(|n| n.starts_with("d21-crew-"))
                && base.join("fixture").as_os_str() == home.as_os_str()
                && repo.starts_with(base),
        )?;
    }
    // The checkout cannot contain App Support data, or lie inside it.
    require(
        repo.is_absolute()
            && !repo.components().any(|c| {
                c.as_os_str()
                    .as_encoded_bytes()
                    .eq_ignore_ascii_case(b"Application Support")
            }),
    )?;
    let base = home.parent().ok_or(Outcome::Storage)?;
    require(!base.starts_with(repo) && !repo.starts_with(home))?;
    // A trial lives beside the user's own files, so nobody else may put anything in it.
    #[cfg(any(test, feature = "disposable-desktop"))]
    if let Some(folder) = base.parent().filter(|p| trials(p)) {
        identity(folder, true)?;
        identity(base, true)?;
    }
    identity(base, false)?;
    identity(home, true)?;
    identity(repo, false)?;
    #[cfg(feature = "owner-desktop")]
    private(home)?;
    for suffix in [".crew-hosts", ".crew-worktrees"] {
        let path = PathBuf::from(format!(
            "{}{suffix}",
            home.to_str().ok_or(Outcome::Storage)?
        ));
        require(!repo.starts_with(&path) && !path.starts_with(repo))?;
    }
    Ok(())
}

const DIR: OFlags = OFlags::RDONLY
    .union(OFlags::DIRECTORY)
    .union(OFlags::NOFOLLOW)
    .union(OFlags::CLOEXEC);

fn present(path: &Path) -> Result<bool, Outcome> {
    match path.symlink_metadata() {
        Ok(_) => Ok(true),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(false),
        Err(_) => Err(Outcome::Storage),
    }
}

fn create(parent: &File, name: &str, shared: bool) -> Result<File, Outcome> {
    match mkdirat(parent, name, Mode::RWXU) {
        Ok(()) => parent.sync_all().map_err(storage)?,
        Err(rustix::io::Errno::EXIST) if shared => (),
        Err(e) => return Err(storage(e)),
    }
    let child = File::from(openat(parent, name, DIR, Mode::empty()).map_err(storage)?);
    crate::attempts::checked(&child, true)?;
    Ok(child)
}

impl Approvals {
    /// Same storage preflight as first installation. No creation, connection
    /// or reservation. Installation repeats this and uses exclusive creation.
    pub fn check_desktop_install(home: &Path, ship: &str, repo: &Path) -> Result<(), Outcome> {
        Self::fresh_roots(home, ship, repo).map(drop)
    }

    fn fresh_roots(
        home: &Path,
        ship: &str,
        repo: &Path,
    ) -> Result<(File, String, String), Outcome> {
        target(home, ship, repo)?;
        #[cfg(feature = "owner-desktop")]
        unused(home)?;
        let base = home.parent().ok_or(Outcome::Storage)?;
        let parent = File::from(open(base, DIR, Mode::empty()).map_err(storage)?);
        let name = home
            .file_name()
            .and_then(|s| s.to_str())
            .ok_or(Outcome::Storage)?;
        let hosts = format!("{name}.crew-hosts");
        let work = format!("{name}.crew-worktrees");
        for root in [&hosts, &work] {
            let path = base.join(root);
            if present(&path)? {
                identity(&path, true)?;
                require(!present(&path.join(ship))?)?;
            }
        }
        Ok((parent, hosts, work))
    }

    /// Explicit trusted setup only. An existing Ship on either side must
    /// never be silently repaired, cleared or enrolled again.
    pub fn install_desktop(
        client: EngineClient,
        ship: String,
        repo: &Path,
    ) -> Result<Arc<Self>, Outcome> {
        let home = client.home();
        let (parent, hosts, work) = Self::fresh_roots(home, &ship, repo)?;
        let h = create(&parent, &hosts, true)?;
        let w = create(&parent, &work, true)?;
        let _host = create(&h, &ship, false)?;
        let _tree = create(&w, &ship, false)?;
        Self::enroll_desktop(client, ship, repo)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::{
        fs,
        os::unix::fs::{symlink, PermissionsExt},
    };

    #[test]
    fn each_place_is_only_its_exact_path() {
        for (place, folder) in [(DOGFOOD, "Marlotte Dogfood"), (DESKTOP, "Marlotte Desktop")] {
            let valid = format!("/Users/someone/{place}");
            assert!(is(Path::new(&valid), place));
            for bad in [
                valid.replace(folder, "Marlotte"),
                valid.replace(folder, &format!("{folder} copy")),
                valid.replace(folder, &folder.to_lowercase()),
                valid.replace("someone", "someone/nested"),
                format!("{valid}/nested"),
                valid.replace("Fleet", "../Marlotte/Fleet"),
            ] {
                assert!(!is(Path::new(&bad), place), "{bad}");
            }
        }
    }

    #[test]
    fn a_build_has_one_home_and_never_the_others() {
        let (own, other) = if cfg!(feature = "owner-desktop") {
            (DESKTOP, DOGFOOD)
        } else {
            (DOGFOOD, DESKTOP)
        };
        assert_eq!(OWN, own);
        assert!(!is(&Path::new("/Users/someone").join(other), OWN));
    }

    #[test]
    fn only_the_exact_trial_folder_qualifies() {
        assert!(trials(Path::new("/Users/someone/.marlotte-trial")));
        for bad in [
            "/Users/.marlotte-trial",
            "/Users/someone",
            "/Users/someone/marlotte-trial",
            "/Users/someone/.marlotte-trial/nested",
            "/Users/someone/nested/.marlotte-trial",
            "/Users/someone/Library/Application Support/Marlotte Dogfood",
            "/tmp/someone/.marlotte-trial",
        ] {
            assert!(!trials(Path::new(bad)), "{bad}");
        }
    }

    #[test]
    fn installer_excludes_aliases_and_partial_ships_before_creating_state() {
        let tmp = tempfile::Builder::new()
            .prefix("d21-crew-")
            .permissions(fs::Permissions::from_mode(0o700))
            .tempdir_in(TEMP)
            .unwrap();
        let base = tmp.path();
        let home = base.join("fixture");
        let repo = base.join("project");
        let dir = |p: &Path| {
            fs::create_dir(p).unwrap();
            fs::set_permissions(p, fs::Permissions::from_mode(0o700)).unwrap()
        };
        dir(&home);
        dir(&repo);
        let install = |h: &Path, ship: &str, r: &Path| {
            Approvals::install_desktop(EngineClient::at(h), ship.into(), r)
        };
        let hosts = base.join("fixture.crew-hosts");
        let trees = base.join("fixture.crew-worktrees");
        let alias = base.join("alias");
        symlink(&home, &alias).unwrap();
        assert!(install(&alias, "demo", &repo).is_err());
        assert!(install(&home, "../bad", &repo).is_err());
        assert!(install(&home, "demo", &alias).is_err());
        assert!(!hosts.exists() && !trees.exists());
        dir(&trees);
        symlink(base.join("missing"), trees.join("alias")).unwrap();
        assert!(install(&home, "alias", &repo).is_err());
        assert!(!hosts.exists());
        dir(&trees.join("partial"));
        assert!(install(&home, "partial", &repo).is_err());
        assert!(!hosts.exists());
        install(&home, "demo", &repo).unwrap();
        let marker = hosts.join("demo/desktop-roots-v2");
        let bytes = fs::read(&marker).unwrap();
        assert!(install(&home, "demo", &repo).is_err());
        install(&home, "second", &repo).unwrap();
        assert_eq!(fs::read(marker).unwrap(), bytes);
    }

    /// A home as the app makes it: `Marlotte Desktop` and `Fleet`, by the names a test build takes.
    fn made() -> (tempfile::TempDir, PathBuf, PathBuf) {
        let tmp = tempfile::Builder::new()
            .prefix("d21-crew-")
            .permissions(fs::Permissions::from_mode(0o700))
            .tempdir_in(TEMP)
            .unwrap();
        let (home, repo) = (tmp.path().join("fixture"), tmp.path().join("project"));
        for path in [&home, &repo] {
            fs::create_dir(path).unwrap();
            mode(path, 0o700);
        }
        (tmp, home, repo)
    }

    fn mode(path: &Path, mode: u32) {
        fs::set_permissions(path, fs::Permissions::from_mode(mode)).unwrap();
    }

    #[test]
    fn the_folder_around_the_owners_home_is_private_too() {
        let (tmp, home, _) = made();
        private(&home).unwrap();
        for path in [tmp.path(), &home] {
            for open in [0o777, 0o755, 0o750, 0o701] {
                mode(path, open);
                assert!(private(&home).is_err(), "{open:o} {}", path.display());
            }
            mode(path, 0o700);
        }
        private(&home).unwrap();
    }

    #[test]
    fn nothing_the_engine_opens_is_linked_from_elsewhere() {
        let (tmp, home, _) = made();
        let elsewhere = tmp.path().join("elsewhere");
        fs::write(&elsewhere, "the crew's").unwrap();
        for name in OPENED {
            let path = home.join(name);
            symlink(&elsewhere, &path).unwrap();
            assert!(private(&home).is_err(), "{name} is a link");
            fs::remove_file(&path).unwrap();
            symlink(tmp.path().join("missing"), &path).unwrap();
            assert!(private(&home).is_err(), "{name} links to nothing");
            fs::remove_file(&path).unwrap();
            fs::hard_link(&elsewhere, &path).unwrap();
            assert!(private(&home).is_err(), "{name} is a second name");
            fs::remove_file(&path).unwrap();
            fs::create_dir(&path).unwrap();
            assert!(private(&home).is_err(), "{name} is a folder");
            fs::remove_dir(&path).unwrap();
            if name == "fleet.sock" {
                drop(std::os::unix::net::UnixListener::bind(&path).unwrap());
            } else {
                fs::write(&path, "its own").unwrap();
            }
            private(&home).unwrap();
        }
    }

    #[test]
    fn the_folders_the_engine_makes_are_real_ones() {
        let (tmp, home, _) = made();
        let elsewhere = tmp.path().join("elsewhere");
        fs::create_dir(&elsewhere).unwrap();
        for name in FOLDERS {
            let path = home.join(name);
            symlink(&elsewhere, &path).unwrap();
            assert!(private(&home).is_err(), "{name} is a link");
            fs::remove_file(&path).unwrap();
            symlink(tmp.path().join("missing"), &path).unwrap();
            assert!(private(&home).is_err(), "{name} links to nothing");
            fs::remove_file(&path).unwrap();
            fs::write(&path, "").unwrap();
            assert!(private(&home).is_err(), "{name} is a file");
            fs::remove_file(&path).unwrap();
            fs::create_dir(&path).unwrap();
            private(&home).unwrap();
        }
    }

    #[test]
    fn only_a_plain_file_that_finder_leaves_is_looked_past() {
        let (tmp, home, _) = made();
        let left = home.join(".DS_Store");
        fs::write(&left, "Finder's").unwrap();
        unused(&home).unwrap();
        fs::write(home.join("fleet.sqlite"), "another Engine's").unwrap();
        assert!(unused(&home).is_err(), "it hides nothing beside it");
        fs::remove_file(home.join("fleet.sqlite")).unwrap();
        fs::remove_file(&left).unwrap();
        fs::create_dir(&left).unwrap();
        assert!(unused(&home).is_err(), "a folder by that name");
        fs::remove_dir(&left).unwrap();
        fs::write(tmp.path().join("elsewhere"), "").unwrap();
        symlink(tmp.path().join("elsewhere"), &left).unwrap();
        assert!(unused(&home).is_err(), "a link by that name");
    }

    #[test]
    fn a_first_installation_takes_only_an_empty_home() {
        let (_tmp, home, _) = made();
        unused(&home).unwrap();
        for name in ["fleet.sqlite", ".left"] {
            fs::write(home.join(name), "another Engine's").unwrap();
            assert!(unused(&home).is_err(), "{name}");
            fs::remove_file(home.join(name)).unwrap();
        }
    }

    /// The same three, through what the desktop calls.
    #[cfg(feature = "owner-desktop")]
    #[test]
    fn the_owners_home_is_held_to_all_of_it_when_installed_and_when_reopened() {
        let (tmp, home, repo) = made();
        let hosts = tmp.path().join("fixture.crew-hosts");
        let install = || Approvals::install_desktop(EngineClient::at(&home), "demo".into(), &repo);
        let reopen = || Approvals::reopen_desktop(EngineClient::at(&home), "demo".into(), &repo);
        let store = home.join("fleet.sqlite");
        // The crew's `Fleet`, moved into place with its store.
        fs::write(&store, "the crew's").unwrap();
        assert!(install().is_err());
        assert!(Approvals::check_desktop_install(&home, "demo", &repo).is_err());
        fs::remove_file(&store).unwrap();
        mode(tmp.path(), 0o777);
        assert!(install().is_err());
        mode(tmp.path(), 0o700);
        assert!(!hosts.exists(), "a refusal makes nothing");
        install().unwrap();

        // The Engine has started since, and its own store is there.
        fs::write(&store, "its own").unwrap();
        reopen().unwrap();
        mode(tmp.path(), 0o755);
        assert!(reopen().is_err());
        mode(tmp.path(), 0o700);
        let own = tmp.path().join("own");
        fs::rename(&store, &own).unwrap();
        symlink(&own, &store).unwrap();
        assert!(reopen().is_err());
        fs::remove_file(&store).unwrap();
        symlink(tmp.path().join("fleet.sock"), home.join("fleet.sock")).unwrap();
        assert!(reopen().is_err());
        fs::remove_file(home.join("fleet.sock")).unwrap();
        fs::rename(&own, &store).unwrap();
        reopen().unwrap();
    }
}
