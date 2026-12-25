use std::fmt;
use std::path::PathBuf;

use crate::Since;

/// Why an update step failed. Each failure state the updater shows has its own variant, so the UI never has to read a
/// message to know which one it is.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum UpdateError {
    /// The Releases feed or a build's manifest could not be read: offline, rate-limited, or GitHub answered an error.
    CheckFailed { cause: String },
    /// The download stopped part way. `bytes` of `total` are kept on disk, so a second `download` resumes from there.
    DownloadInterrupted { bytes: u64, total: u64, cause: String },
    /// There is not enough free space at `path` for what has to be written there.
    NotEnoughSpace { needed: u64, free: u64, path: PathBuf },
    /// The downloaded zip is not the one the manifest describes. It is deleted, so the next download starts over.
    ShaMismatch { expected: String, actual: String },
    /// The unpacked app's signature is broken, or it is not signed by Marlotte Dev as the manifest and the pin say.
    SignatureMismatch { cause: String },
    /// `ditto` could not unpack the zip, or the zip holds no Marlotte.app.
    UnpackFailed { cause: String },
    /// There is no kept previous build to go back to.
    NoPreviousBuild,
    /// Going back means going back to an earlier copy of the data too, and this was written since. The person agrees to
    /// exactly this before it is done, so data that changed meanwhile in any way is refused with the new count.
    WrittenSince(Since),
    /// Another program is replacing the app, or the last update is not settled yet. Nothing was changed.
    UnderWay,
    /// The data is not there, or it is empty, and there has been some. Nothing was changed.
    DataGone,
    /// Reading, writing or moving a file failed.
    Io { cause: String },
    /// The Engine a switch replaced could not be stopped, or the new one could not be started.
    EngineRestartFailed { cause: String },
    /// An Engine or another program has the data open. Nothing was changed.
    EngineBusy { cause: String },
}

impl UpdateError {
    /// One line for the operation log's `cause`.
    pub fn cause(&self) -> String {
        self.to_string()
    }

    /// What the window says a sentence of its own for. `cause` is the detail under it.
    pub fn kind(&self) -> &'static str {
        match self {
            Self::CheckFailed { .. } => "offline",
            Self::DownloadInterrupted { .. } => "interrupted",
            Self::NotEnoughSpace { .. } => "noRoom",
            Self::ShaMismatch { .. } | Self::UnpackFailed { .. } => "damaged",
            Self::SignatureMismatch { .. } => "notMarlotte",
            Self::NoPreviousBuild => "noEarlier",
            Self::WrittenSince(_) => "writtenSince",
            Self::UnderWay => "underWay",
            Self::EngineBusy { .. } => "engineBusy",
            Self::DataGone => "dataGone",
            Self::EngineRestartFailed { .. } => "engineStopped",
            Self::Io { .. } => "unknown",
        }
    }
}

impl fmt::Display for UpdateError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::CheckFailed { cause } => write!(f, "check failed: {cause}"),
            Self::DownloadInterrupted { bytes, total, cause } => {
                write!(f, "download interrupted at {bytes} of {total} bytes: {cause}")
            }
            Self::NotEnoughSpace { needed, free, path } => {
                write!(f, "not enough disk space at {}: {needed} bytes needed, {free} free", path.display())
            }
            Self::ShaMismatch { expected, actual } => write!(f, "sha256 mismatch: the manifest says {expected}, the zip is {actual}"),
            Self::SignatureMismatch { cause } => write!(f, "signature mismatch: {cause}"),
            Self::UnpackFailed { cause } => write!(f, "unpack failed: {cause}"),
            Self::NoPreviousBuild => write!(f, "no previous build is kept"),
            Self::DataGone => write!(f, "Marlotte's data is not there, or it is empty, so nothing was installed"),
            Self::WrittenSince(Since { written, .. }) => write!(
                f,
                "going back would leave {} Pages, {} Voyages, {} messages, {} reports, {} decisions, {} rules{}",
                written.pages,
                written.voyages,
                written.messages,
                written.reports,
                written.decisions,
                written.rules,
                if written.more { " and more" } else { "" }
            ),
            Self::UnderWay => write!(f, "another update is under way; nothing was changed"),
            Self::Io { cause } | Self::EngineBusy { cause } => write!(f, "{cause}"),
            Self::EngineRestartFailed { cause } => write!(f, "Engine restart failed: {cause}"),
        }
    }
}

impl std::error::Error for UpdateError {}

impl From<std::io::Error> for UpdateError {
    fn from(error: std::io::Error) -> Self {
        Self::Io { cause: error.to_string() }
    }
}
