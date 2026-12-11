//! The Releases feed: which builds are ready on a channel.

use std::io::Read;

use serde::{Deserialize, Serialize};

use crate::paths::{BUNDLE_ID, SIGNER_SHA1};
use crate::UpdateError;

/// Releases asked for per page of the feed.
const PER_PAGE: usize = 100;
/// Pages read at most in one check. Pages run newest first, so a check stops well before this once it reaches the
/// running build.
const MAX_PAGES: usize = 10;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Channel {
    Nightly,
    Beta,
    Stable,
}

impl Channel {
    /// The name a manifest's `channels` lists, such as `beta`.
    pub fn name(self) -> &'static str {
        match self {
            Self::Nightly => "nightly",
            Self::Beta => "beta",
            Self::Stable => "stable",
        }
    }

    /// The name the person reads, such as `Beta`.
    pub fn label(self) -> &'static str {
        match self {
            Self::Nightly => "Nightly",
            Self::Beta => "Beta",
            Self::Stable => "Stable",
        }
    }
}

/// A release's `manifest.json`, as `scripts/bundle-app` writes it and `promote.yml` extends it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Manifest {
    pub schema: u32,
    pub build: String,
    pub channels: Vec<String>,
    pub commit: String,
    pub built_at: String,
    pub zip: String,
    pub sha256: String,
    pub size: u64,
    pub bundle_id: String,
    pub signer_sha1: String,
}

/// A build ready to install from the channel it was offered on.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Build {
    /// The release tag, such as `build-61-a681ef3`.
    pub tag: String,
    /// The run number in the tag, which orders builds.
    pub run: u64,
    pub channel: Channel,
    pub manifest: Manifest,
    /// Where the zip downloads from.
    pub zip_url: String,
}

impl Build {
    /// What the person reads, such as `Nightly 61`.
    pub fn label(&self) -> String {
        format!("{} {}", self.channel.label(), self.run)
    }
}

/// A release the check left out, and why.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Rejected {
    pub tag: String,
    pub reason: String,
}

/// What a check found on a channel.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Check {
    pub channel: Channel,
    /// Builds on the channel newer than the running one and not skipped, oldest first.
    pub builds: Vec<Build>,
    /// Newer releases left out because their manifest is missing, malformed or not ours.
    pub rejected: Vec<Rejected>,
}

impl Check {
    /// The build to offer: the newest. None until the channel passes the running build.
    pub fn offer(&self) -> Option<&Build> {
        self.builds.last()
    }
}

/// The run number in a release tag: 61 for `build-61-a681ef3`. None for any other tag, and for a dev build's `dev`.
pub fn run_number(tag: &str) -> Option<u64> {
    let (run, suffix) = tag.strip_prefix("build-")?.split_once('-')?;
    if suffix.is_empty() || !run.bytes().all(|b| b.is_ascii_digit()) {
        return None;
    }
    run.parse().ok()
}

/// The network, as the updater uses it. `Ureq` is the real one; tests pass their own.
pub trait Http {
    /// A whole response body. An error is a status other than success, or no connection.
    fn get(&self, url: &str) -> Result<Vec<u8>, String>;

    /// A response body from byte `from` on, asking with a Range header when `from` is not 0. Returns the byte the body
    /// starts at: `from` when the server honoured the range, 0 when it sent the whole file.
    fn open(&self, url: &str, from: u64) -> Result<(u64, Box<dyn Read>), String>;
}

/// The real network, through a blocking `ureq` agent. It follows the redirects GitHub's asset URLs answer with.
pub struct Ureq;

impl Http for Ureq {
    fn get(&self, url: &str) -> Result<Vec<u8>, String> {
        let response = ureq::get(url).header("Accept", "application/vnd.github+json").call().map_err(|error| error.to_string())?;
        response.into_body().with_config().limit(16 * 1024 * 1024).read_to_vec().map_err(|error| error.to_string())
    }

    fn open(&self, url: &str, from: u64) -> Result<(u64, Box<dyn Read>), String> {
        let mut request = ureq::get(url);
        if from > 0 {
            request = request.header("Range", format!("bytes={from}-"));
        }
        let response = request.call().map_err(|error| error.to_string())?;
        let start = if response.status().as_u16() == 206 { from } else { 0 };
        Ok((start, Box::new(response.into_body().into_reader())))
    }
}

#[derive(Deserialize)]
struct Release {
    tag_name: String,
    #[serde(default)]
    draft: bool,
    #[serde(default)]
    assets: Vec<Asset>,
}

#[derive(Deserialize)]
struct Asset {
    name: String,
    browser_download_url: String,
}

/// The builds on `channel` newer than run `running` that are not skipped, read from the feed newest page first.
pub(crate) fn check(http: &dyn Http, feed: &str, channel: Channel, running: u64, skipped: &[String]) -> Result<Check, UpdateError> {
    let mut found = Check { channel, builds: Vec::new(), rejected: Vec::new() };
    for page in 1..=MAX_PAGES {
        let url = format!("{feed}?per_page={PER_PAGE}&page={page}");
        let body = http.get(&url).map_err(|cause| UpdateError::CheckFailed { cause })?;
        let releases: Vec<Release> = serde_json::from_slice(&body)
            .map_err(|error| UpdateError::CheckFailed { cause: format!("the feed is not a list of releases: {error}") })?;
        let full = releases.len() == PER_PAGE;
        let mut newer_on_page = false;
        for release in releases {
            let Some(run) = run_number(&release.tag_name) else { continue };
            if release.draft || run <= running {
                continue;
            }
            newer_on_page = true;
            if skipped.contains(&release.tag_name) {
                continue;
            }
            match ready(http, &release, run, channel)? {
                Ready::Build(build) => found.builds.push(*build),
                Ready::OffChannel => {}
                Ready::Rejected(reason) => found.rejected.push(Rejected { tag: release.tag_name, reason }),
            }
        }
        if !full || !newer_on_page {
            break;
        }
    }
    found.builds.sort_by_key(|build| build.run);
    Ok(found)
}

enum Ready {
    Build(Box<Build>),
    OffChannel,
    Rejected(String),
}

/// A release's build if its manifest is ours and lists `channel`. An error is the network's.
fn ready(http: &dyn Http, release: &Release, run: u64, channel: Channel) -> Result<Ready, UpdateError> {
    let tag = &release.tag_name;
    let Some(asset) = release.assets.iter().find(|asset| asset.name == "manifest.json") else {
        return Ok(Ready::Rejected("the release has no manifest.json".into()));
    };
    let body = http.get(&asset.browser_download_url).map_err(|cause| UpdateError::CheckFailed { cause: format!("{tag}'s manifest.json: {cause}") })?;
    let manifest: Manifest = match serde_json::from_slice(&body) {
        Ok(manifest) => manifest,
        Err(error) => return Ok(Ready::Rejected(format!("manifest.json is malformed: {error}"))),
    };
    if let Err(reason) = ours(&manifest, tag) {
        return Ok(Ready::Rejected(reason));
    }
    let Some(zip) = release.assets.iter().find(|asset| asset.name == manifest.zip) else {
        return Ok(Ready::Rejected(format!("the release has no {}", manifest.zip)));
    };
    if !manifest.channels.iter().any(|name| name == channel.name()) {
        return Ok(Ready::OffChannel);
    }
    Ok(Ready::Build(Box::new(Build { tag: tag.clone(), run, channel, zip_url: zip.browser_download_url.clone(), manifest })))
}

/// Whether a manifest describes one of our builds, published under `tag`.
fn ours(manifest: &Manifest, tag: &str) -> Result<(), String> {
    if manifest.schema != 1 {
        return Err(format!("manifest schema {} is not 1", manifest.schema));
    }
    if manifest.build != *tag {
        return Err(format!("manifest.json names build {}, not {tag}", manifest.build));
    }
    if manifest.zip != format!("Marlotte-{tag}.zip") {
        return Err(format!("manifest.json names zip {}, not Marlotte-{tag}.zip", manifest.zip));
    }
    if manifest.sha256.len() != 64 || !manifest.sha256.bytes().all(|b| b.is_ascii_hexdigit()) {
        return Err(format!("manifest sha256 {} is not a sha256", manifest.sha256));
    }
    if manifest.bundle_id != BUNDLE_ID {
        return Err(format!("bundle id {} is not {BUNDLE_ID}", manifest.bundle_id));
    }
    if !manifest.signer_sha1.eq_ignore_ascii_case(SIGNER_SHA1) {
        return Err(format!("signer {} is not Marlotte Dev's {SIGNER_SHA1}", manifest.signer_sha1));
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn run_numbers_come_from_build_tags_only() {
        assert_eq!(run_number("build-61-a681ef3"), Some(61));
        assert_eq!(run_number("build-1-27677ec"), Some(1));
        assert_eq!(run_number("dev"), None);
        assert_eq!(run_number("build-x-27677ec"), None);
        assert_eq!(run_number("build-+1-27677ec"), None);
        assert_eq!(run_number("build-1-"), None);
        assert_eq!(run_number("v1.0"), None);
    }
}
