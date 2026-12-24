//! Where things live: the data dir, the updater's own files inside it, and the staging area beside the installed app.

use std::path::{Path, PathBuf};

/// The bundle identifier `scripts/bundle-app` signs with. A manifest or app that names another is not ours.
pub const BUNDLE_ID: &str = "com.melelabs.marlotte";

/// The one `scripts/package-app` signs the desktop app with. It is another app, with data of its own, so neither can ever
/// be an update of the other, and macOS keeps apart what each was allowed.
pub const DESKTOP_ID: &str = "com.melelabs.marlotte.desktop";

/// The identifier that builds of these channels carry. The Local channel has the desktop app and nothing else.
pub fn bundle_id(channels: &[String]) -> &'static str {
    if channels == ["local"] { DESKTOP_ID } else { BUNDLE_ID }
}

/// The certificate a test package is signed with, when this was compiled for one. `scripts/package-app` sets it for a
/// throwaway home only. Such an updater takes nothing that Marlotte Dev signed, and the owner's takes nothing of its.
pub(crate) const THROWAWAY: Option<&str> = option_env!("MARLOTTE_THROWAWAY_SIGNER");

/// The SHA-1 of Marlotte Dev's certificate, the self-signed identity `scripts/bundle-app` signs with. The pin.
pub const SIGNER_SHA1: &str = match THROWAWAY {
    Some(signer) => signer,
    None => "fa368c50afa701756e20b8c6b275a8641b9fdcdd",
};

/// The Releases feed `.github/workflows/nightly.yml` publishes to.
pub const FEED: &str = "https://api.github.com/repos/Mele-Labs/marlotte/releases";

/// Where Marlotte keeps this Mac's data: `~/Library/Application Support/Marlotte`.
///
/// Nothing in the app writes a data or support dir yet, so this is the one place the path is defined. `None` when
/// `HOME` is unset.
pub fn data_dir() -> Option<PathBuf> {
    let home = std::env::var_os("HOME").filter(|home| !home.is_empty())?;
    Some(PathBuf::from(home).join("Library/Application Support/Marlotte"))
}

/// Where `marlotte build offer` hands a preview to this Mac's app: `Updates/offers/` in `data_dir`, one `<build>/`
/// each holding the zip and its manifest.json. Snapshots leave it out with the rest of `Updates/`.
pub fn offers_dir(data_dir: &Path) -> PathBuf {
    data_dir.join("Updates/offers")
}

/// The `.app` bundle an executable runs from, such as `/Applications/Marlotte.app` for
/// `/Applications/Marlotte.app/Contents/MacOS/Marlotte`. `None` for a binary outside a bundle, such as `cargo run`'s.
pub fn installed_app(exe: &Path) -> Option<PathBuf> {
    exe.ancestors().find(|dir| dir.extension().is_some_and(|ext| ext == "app")).map(Path::to_path_buf)
}

/// The updater's files. Its own state sits in `Updates/` inside the data dir, which snapshots leave out; the app it
/// stages and the build it keeps sit in `.Marlotte-updates/` beside the installed app, on the same volume, so each
/// swap is a rename.
#[derive(Debug, Clone)]
pub(crate) struct Layout {
    pub data: PathBuf,
    pub updates: PathBuf,
    pub app: PathBuf,
    beside: PathBuf,
}

impl Layout {
    pub fn new(data: &Path, app: &Path) -> Self {
        let parent = app.parent().map(Path::to_path_buf).unwrap_or_default();
        Self { data: data.to_path_buf(), updates: data.join("Updates"), app: app.to_path_buf(), beside: parent.join(".Marlotte-updates") }
    }

    pub fn state(&self) -> PathBuf {
        self.updates.join("state.json")
    }

    pub fn log(&self) -> PathBuf {
        self.updates.join("log.jsonl")
    }

    pub fn pending(&self) -> PathBuf {
        self.updates.join("launch-pending.json")
    }

    pub fn session(&self) -> PathBuf {
        self.updates.join("session.json")
    }

    pub fn recovery(&self) -> PathBuf {
        self.updates.join("recovered.json")
    }

    /// Left by `confirm_healthy` when the switch it confirms changed `marlotte-fleetd`, until the Engine is restarted.
    pub fn engined_changed(&self) -> PathBuf {
        self.updates.join("fleetd-changed")
    }

    /// The Engine that the app started last: see `src/left.rs`.
    pub fn engine(&self) -> PathBuf {
        self.updates.join("engine.json")
    }

    pub fn downloads(&self) -> PathBuf {
        self.updates.join("downloads")
    }

    pub fn offers(&self) -> PathBuf {
        offers_dir(&self.data)
    }

    pub fn snapshots(&self) -> PathBuf {
        self.updates.join("snapshots")
    }

    /// Stores set aside when a copy took their place, one folder each. The updater removes none of them.
    pub fn kept(&self) -> PathBuf {
        self.updates.join("kept")
    }

    /// A store about to change places with the live one and, just after, the one that was live.
    pub fn incoming(&self) -> PathBuf {
        self.updates.join("incoming.sqlite")
    }

    /// The record of an exchange under way.
    pub fn exchange(&self) -> PathBuf {
        self.updates.join("exchange.json")
    }

    /// The app unpacked in [`staging`](Self::staging).
    pub fn staged(&self, tag: &str) -> PathBuf {
        self.staging(tag).join("Marlotte.app")
    }

    /// Where a build is unpacked: `.Marlotte-updates/staged/<tag>/`.
    pub fn staging(&self, tag: &str) -> PathBuf {
        self.beside.join("staged").join(tag)
    }

    /// The build kept for Revert.
    pub fn previous(&self) -> PathBuf {
        self.beside.join("previous/Marlotte.app")
    }

    /// The scratch home in which the Engine makes a store that an older one can open.
    pub fn older(&self) -> PathBuf {
        self.updates.join("older")
    }

    /// Held by one helper from before it downloads anything until it is done.
    pub fn updating(&self) -> PathBuf {
        self.updates.join("updating.lock")
    }

    /// Held by the one program that is replacing, confirming or putting back a build.
    pub fn settling(&self) -> PathBuf {
        self.updates.join("settling.lock")
    }

    /// The watchdog script a switch or revert leaves running.
    pub fn watchdog(&self) -> PathBuf {
        self.updates.join("watchdog.sh")
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_app_is_the_enclosing_bundle() {
        let exe = Path::new("/Applications/Marlotte.app/Contents/MacOS/Marlotte");
        assert_eq!(installed_app(exe), Some(PathBuf::from("/Applications/Marlotte.app")));
        assert_eq!(installed_app(Path::new("/repo/target/debug/marlotte-app")), None);
    }

    #[test]
    fn staging_sits_beside_the_app() {
        let layout = Layout::new(Path::new("/data"), Path::new("/Apps/Marlotte.app"));
        assert_eq!(layout.staging("build-2-abcdef0"), Path::new("/Apps/.Marlotte-updates/staged/build-2-abcdef0"));
        assert_eq!(layout.previous(), Path::new("/Apps/.Marlotte-updates/previous/Marlotte.app"));
        assert_eq!(layout.log(), Path::new("/data/Updates/log.jsonl"));
        assert_eq!(layout.offers(), Path::new("/data/Updates/offers"));
    }
}
