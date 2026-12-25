//! What going back would leave behind, and the store that goes in.
//!
//! From schema 9 up the Engine can take a store back with every record the older schema holds, so only what the older
//! build has no place for is left. It is asked to do so on a copy in a scratch home, `Updates/older/`. The store in use
//! is only read. When it cannot, the copy from before the update goes in whole, and [`Since::copied`] says so.

use std::ffi::OsStr;
use std::fs;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};

use serde_json::json;

use crate::log::stamped;
use crate::paths::Layout;
use crate::snapshot::private_dir;
use crate::stage::sha256;
use crate::store::{self, Since, STORE};
use crate::UpdateError;

/// The first schema that the Engine takes a store back to with its records: its own `KEEPS_FROM`.
const KEEPS_FROM: u32 = 9;
/// Ends an agreed [`Since::state`] when the older copy goes in whole.
const WHOLE: &str = "-copy";

/// Takes the store of the stopped home `home` back to the schema of `backup`. `StepDown` is the real one; tests pass
/// their own.
pub trait Older {
    /// `engined` is the newer build's `marlotte-fleetd`. `backup` has its manifest beside it, in `home`'s `upgrade/`.
    fn step_down(&self, engined: &Path, home: &Path, backup: &Path, export: &Path) -> Result<(), String>;
}

/// `marlotte-fleetd rollback`.
pub struct StepDown;

impl Older for StepDown {
    fn step_down(&self, engined: &Path, home: &Path, backup: &Path, export: &Path) -> Result<(), String> {
        let args: [&OsStr; 7] = ["rollback".as_ref(), "--home".as_ref(), home.as_ref(), "--to".as_ref(), backup.as_ref(), "--export".as_ref(), export.as_ref()];
        // With nothing inherited, no other home can be named to it.
        let output = Command::new(engined).args(args).env_clear().env("HOME", home).stdin(Stdio::null()).output().map_err(|error| format!("{}: {error}", engined.display()))?;
        if output.status.success() {
            Ok(())
        } else {
            Err(String::from_utf8_lossy(&output.stderr).trim().to_string())
        }
    }
}

/// The store that goes in, and what that leaves behind.
pub(crate) struct Candidate {
    pub store: PathBuf,
    /// The data it is from.
    pub from: PathBuf,
    pub since: Since,
    /// Why the Engine could not make it, so that it is the copy from before.
    pub why: Option<String>,
}

/// The live store as `engined` takes it back to the schema of `snapshot`, else `snapshot`'s.
pub(crate) fn candidate(layout: &Layout, older: &dyn Older, engined: &Path, snapshot: &Path) -> Result<Candidate, UpdateError> {
    let live = layout.data.join(STORE);
    // First, so that what is written while the copy is made is asked about again.
    let state = store::state(&live)?;
    clear(layout)?;
    let (made, from, why) = match step_down(layout, older, engined, &snapshot.join(STORE)) {
        Ok(made) => (made, layout.older(), None),
        Err(error) => {
            clear(layout)?;
            (snapshot.join(STORE), snapshot.to_path_buf(), Some(error.cause()))
        }
    };
    let written = store::written(&made, &live)?;
    let since = match &why {
        None => Since { written, state, copied: None },
        Some(_) => {
            let name = snapshot.file_name().and_then(|name| name.to_str()).unwrap_or_default();
            Since { written, state: state + WHOLE, copied: Some(stamped(name).unwrap_or_else(|| name.to_string())) }
        }
    };
    Ok(Candidate { store: made, from, since, why })
}

/// The state of the live store in one that was agreed to.
pub(crate) fn live_state(agreed: &str) -> &str {
    agreed.strip_suffix(WHOLE).unwrap_or(agreed)
}

/// Removes the scratch home.
pub(crate) fn clear(layout: &Layout) -> std::io::Result<()> {
    match fs::remove_dir_all(layout.older()) {
        Err(error) if error.kind() != std::io::ErrorKind::NotFound => Err(error),
        _ => Ok(()),
    }
}

fn step_down(layout: &Layout, older: &dyn Older, engined: &Path, was: &Path) -> Result<PathBuf, UpdateError> {
    let home = layout.older();
    let failed = |cause: String| UpdateError::Io { cause };
    let from = store::schema(was)?.filter(|from| *from >= KEEPS_FROM).ok_or_else(|| failed("the earlier store is from before the Engine could".into()))?;
    let upgrade = home.join("upgrade/update");
    private_dir(&home)?;
    private_dir(&home.join("upgrade"))?;
    private_dir(&upgrade)?;
    let (made, backup) = (home.join("fleet.sqlite"), upgrade.join("store.backup"));
    store::copy(&layout.data.join(STORE), &made)?;
    store::copy(was, &backup)?;
    let manifest = json!({ "from": from, "to": store::schema(&made)?, "store_backup_sha256": sha256(&backup)? });
    fs::write(upgrade.join("manifest.json"), manifest.to_string())?;
    crate::step();
    older.step_down(engined, &home, &backup, &home.join("export")).map_err(failed)?;
    crate::step();
    match store::schema(&made)? {
        Some(now) if now == from => Ok(made),
        now => Err(failed(format!("the Engine left schema {now:?}, not {from}"))),
    }
}
