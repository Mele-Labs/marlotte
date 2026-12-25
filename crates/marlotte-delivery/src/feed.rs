//! The Releases feed: which builds are ready on a channel.

use std::fs;
use std::io::{self, Read};
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};

use crate::paths::{bundle_id, offers_dir, SIGNER_SHA1};
use crate::UpdateError;

/// Releases asked for per page of the feed.
const PER_PAGE: usize = 100;
/// Published previews read at most in one check, newest first. Each costs a manifest request on a feed read without a
/// token, so older previews are left out.
const MAX_PREVIEWS: usize = 10;
/// Pages read at most in one check. Pages run newest first, so a check stops well before this once it reaches the
/// running build.
const MAX_PAGES: usize = 10;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Channel {
    Nightly,
    Beta,
    Stable,
    /// A preview build, offered to try before it merges: `marlotte build offer` publishes it or hands it to this Mac.
    /// The person reads it as a preview build, with provenance in details.
    Preview,
    /// Builds of `main` made on this Mac and handed over by `offer_here`. Their numbers count commits, so they order
    /// among themselves and against no other channel's.
    Local,
}

impl Channel {
    /// The name a manifest's `channels` lists, such as `beta`.
    pub fn name(self) -> &'static str {
        match self {
            Self::Nightly => "nightly",
            Self::Beta => "beta",
            Self::Stable => "stable",
            Self::Preview => "preview",
            Self::Local => "local",
        }
    }

    /// The name the person reads, such as `Beta`.
    pub fn label(self) -> &'static str {
        match self {
            Self::Nightly => "Nightly",
            Self::Beta => "Beta",
            Self::Stable => "Stable",
            Self::Preview => "Preview builds",
            Self::Local => "This Mac",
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
    /// The source Armada session, on the Preview channel only.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[serde(rename = "job")]
    pub session: Option<String>,
    /// The source session’s full original title, shown only under Build details.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[serde(rename = "job_title")]
    pub session_title: Option<String>,
    /// A preview's short display name, 1 to 4 words, which the person reads in place of a run number.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub name: Option<String>,
    /// The checks its commit passed, on the Local channel only. A local build without them is not offered.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub checked: Option<Checked>,
    /// What went into the app lately, newest first, on the Local channel only. The build's own bundle holds the same
    /// list, so what is new in another build is what its list has beyond the running one's.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub changes: Vec<Change>,
}

/// A commit that changed the app, by the subject its author gave it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Change {
    pub commit: String,
    pub subject: String,
}

/// The checks a local build's commit passed before it was offered, as the command that offered it ran them.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Checked {
    pub commit: String,
    /// Each command that passed.
    pub commands: Vec<String>,
    /// UTC, RFC 3339.
    pub at: String,
}

/// A build ready to install from the channel it was offered on.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Build {
    /// The release tag, such as `build-61-a681ef3`, or `local-1532-a681ef3` for one made on this Mac.
    pub tag: String,
    /// The number in the tag, which orders builds. 0 for a preview, whose tag has none.
    pub run: u64,
    pub channel: Channel,
    pub manifest: Manifest,
    /// Where the zip downloads from: a `file://` URL for one offered on this Mac.
    pub zip_url: String,
}

impl Build {
    /// What the person reads, such as `Nightly 61`, or a preview's name.
    pub fn label(&self) -> String {
        match self.channel {
            Channel::Preview => self.manifest.name.clone().unwrap_or_else(|| self.tag.clone()),
            Channel::Local => format!("Build {}", self.run),
            _ => format!("{} {}", self.channel.label(), self.run),
        }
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
    /// Builds on the channel newer than the running one and not skipped, oldest first. On Preview, every preview other
    /// than the running one and not skipped, oldest built first.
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
    number(tag, "build-")
}

/// The commit count in the tag of a build made on this Mac: 1532 for `local-1532-a681ef3`. None for any other tag.
pub fn local_number(tag: &str) -> Option<u64> {
    number(tag, "local-")
}

fn number(tag: &str, prefix: &str) -> Option<u64> {
    let (run, suffix) = tag.strip_prefix(prefix)?.split_once('-')?;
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
        let releases = releases(http, feed, page)?;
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

/// One page of the feed, newest first.
fn releases(http: &dyn Http, feed: &str, page: usize) -> Result<Vec<Release>, UpdateError> {
    let url = format!("{feed}?per_page={PER_PAGE}&page={page}");
    let body = http.get(&url).map_err(|cause| UpdateError::CheckFailed { cause })?;
    serde_json::from_slice(&body).map_err(|error| UpdateError::CheckFailed { cause: format!("the feed is not a list of releases: {error}") })
}

/// The newest published previews other than `running` that are not in `passed`, read from the feed newest page first.
/// A preview has no run number, so its builds are left in the feed's order.
pub(crate) fn previews(http: &dyn Http, feed: &str, running: &str, passed: &[String]) -> Result<Check, UpdateError> {
    let mut found = Check { channel: Channel::Preview, builds: Vec::new(), rejected: Vec::new() };
    let mut read = 0;
    'pages: for page in 1..=MAX_PAGES {
        let releases = releases(http, feed, page)?;
        let full = releases.len() == PER_PAGE;
        for release in releases {
            let tag = &release.tag_name;
            if release.draft || !tag.starts_with("preview-") || *tag == running || passed.contains(tag) {
                continue;
            }
            if read == MAX_PREVIEWS {
                break 'pages;
            }
            read += 1;
            match ready(http, &release, 0, Channel::Preview)? {
                Ready::Build(build) => found.builds.push(*build),
                Ready::OffChannel => {}
                Ready::Rejected(reason) => found.rejected.push(Rejected { tag: release.tag_name, reason }),
            }
        }
        if !full {
            break;
        }
    }
    Ok(found)
}

/// The builds of `main` handed to this Mac that are newer than the running one and not `skipped`, oldest first. A
/// running build from anywhere else has no number to compare, so it is offered none.
pub(crate) fn local_builds(dir: &Path, running: &str, skipped: &[String]) -> Check {
    let mut found = local_offers(dir, Channel::Local, running, skipped);
    let running = local_number(running);
    found.builds.retain(|build| running.is_some_and(|running| build.run > running));
    found.builds.sort_by_key(|build| build.run);
    found
}

/// The builds on `channel`, Preview or Local, handed to this Mac, each in its own `<tag>/` in `dir`, other than
/// `running` and those `skipped`. An offer whose manifest is missing, malformed or not ours is rejected, as a release's
/// would be.
pub(crate) fn local_offers(dir: &Path, channel: Channel, running: &str, skipped: &[String]) -> Check {
    let mut found = Check { channel, builds: Vec::new(), rejected: Vec::new() };
    if linked(dir) {
        found.rejected.push(Rejected { tag: String::new(), reason: "the offers folder is a link to somewhere else".into() });
        return found;
    }
    let Ok(entries) = fs::read_dir(dir) else { return found };
    for entry in entries.flatten() {
        let tag = entry.file_name().to_string_lossy().into_owned();
        // A dot folder is an offer still being written.
        if tag.starts_with('.') || !entry.path().is_dir() || tag == running || skipped.contains(&tag) {
            continue;
        }
        match local_offer(&entry.path(), &tag, channel) {
            Ok(Some(build)) => found.builds.push(build),
            Ok(None) => {}
            Err(reason) => found.rejected.push(Rejected { tag, reason }),
        }
    }
    found
}

/// The build in one offer folder, if it is ours and on `channel`.
fn local_offer(dir: &Path, tag: &str, channel: Channel) -> Result<Option<Build>, String> {
    if linked(dir) || linked(&dir.join("manifest.json")) {
        return Err("the offer is a link to somewhere else".into());
    }
    let body = fs::read(dir.join("manifest.json")).map_err(|_| "the offer has no manifest.json".to_string())?;
    let manifest: Manifest = serde_json::from_slice(&body).map_err(|error| format!("manifest.json is malformed: {error}"))?;
    ours(&manifest, tag)?;
    let zip = dir.join(&manifest.zip);
    if linked(&zip) {
        return Err("the offer is a link to somewhere else".into());
    }
    if !zip.is_file() {
        return Err(format!("the offer has no {}", manifest.zip));
    }
    if !manifest.channels.iter().any(|name| name == channel.name()) {
        return Ok(None);
    }
    let run = if channel == Channel::Local { passed(&manifest)? } else { 0 };
    Ok(Some(Build { tag: tag.to_string(), run, channel, zip_url: format!("file://{}", zip.display()), manifest }))
}

fn linked(path: &Path) -> bool {
    path.symlink_metadata().is_ok_and(|meta| meta.is_symlink())
}

/// The number of a local build whose own commit passed its checks. The manifest is only a file that anything here can
/// write, so this is what to offer. [`stage`](crate::Updater::stage) holds the signed app to the same words.
fn passed(manifest: &Manifest) -> Result<u64, String> {
    let run = local_number(&manifest.build).ok_or_else(|| format!("{} is not a local build's name", manifest.build))?;
    let named = manifest.build.rsplit('-').next().unwrap_or_default();
    let commit = &manifest.commit;
    if commit.len() != 40 || !commit.bytes().all(|b| b.is_ascii_hexdigit()) || named.len() < 7 || !commit.starts_with(named) {
        return Err(format!("{} is not named after its commit {commit}", manifest.build));
    }
    match &manifest.checked {
        Some(checked) if checked.commit == manifest.commit && !checked.commands.is_empty() => Ok(run),
        Some(checked) if checked.commit != manifest.commit => Err(format!("its checks passed on {}, not {}", checked.commit, manifest.commit)),
        _ => Err("no checks passed on its commit".into()),
    }
}

/// Local builds kept on this Mac. Each is a whole app, and only the newest is offered; the one before it may be
/// downloading.
const LOCAL_KEPT: usize = 2;

/// Hands a build to this Mac's app: copies `manifest.zip` from the folder `from` and writes `manifest` into
/// `offers/<build>/` in `data_dir`, where the Preview or Local channel lists it. The offer appears whole or not at all,
/// and replaces an earlier one of the same build. A local build has to have passed its checks, and removes the local
/// builds older than the newest two. Returns its folder.
pub fn offer_here(data_dir: &Path, from: &Path, manifest: &Manifest) -> io::Result<PathBuf> {
    ours(manifest, &manifest.build).map_err(io::Error::other)?;
    let local = manifest.channels.iter().any(|name| name == Channel::Local.name());
    if local {
        passed(manifest).map_err(io::Error::other)?;
    }
    let offers = offers_dir(data_dir);
    let dir = offers.join(&manifest.build);
    let writing = offers.join(format!(".{}", manifest.build));
    if writing.exists() {
        fs::remove_dir_all(&writing)?;
    }
    fs::create_dir_all(&writing)?;
    fs::copy(from.join(&manifest.zip), writing.join(&manifest.zip))?;
    fs::write(writing.join("manifest.json"), serde_json::to_vec_pretty(manifest)?)?;
    if dir.exists() {
        fs::remove_dir_all(&dir)?;
    }
    fs::rename(&writing, &dir)?;
    if local {
        let mut kept: Vec<(u64, PathBuf)> = fs::read_dir(&offers)?
            .flatten()
            .filter_map(|entry| Some((local_number(entry.file_name().to_str()?)?, entry.path())))
            .collect();
        kept.sort();
        for (_, old) in &kept[..kept.len().saturating_sub(LOCAL_KEPT)] {
            fs::remove_dir_all(old)?;
        }
    }
    Ok(dir)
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
    let id = bundle_id(&manifest.channels);
    if manifest.bundle_id != id {
        return Err(format!("bundle id {} is not {id}", manifest.bundle_id));
    }
    if !manifest.signer_sha1.eq_ignore_ascii_case(SIGNER_SHA1) {
        return Err(format!("signer {} is not Marlotte Dev's {SIGNER_SHA1}", manifest.signer_sha1));
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::paths::{BUNDLE_ID, DESKTOP_ID};

    fn manifest() -> Manifest {
        Manifest {
            schema: 1,
            build: "build-61-a681ef3".into(),
            channels: vec!["nightly".into()],
            commit: "a681ef3".into(),
            built_at: "2026-12-10T22:02:50Z".into(),
            zip: "Marlotte-build-61-a681ef3.zip".into(),
            sha256: "0".repeat(64),
            size: 12,
            bundle_id: BUNDLE_ID.into(),
            signer_sha1: SIGNER_SHA1.into(),
            session: None,
            session_title: None,
            name: None,
            checked: None,
            changes: Vec::new(),
        }
    }

    #[test]
    fn a_manifest_without_a_session_reads_and_writes_as_before() {
        let json = serde_json::to_value(manifest()).unwrap();
        assert!(json.get("job").is_none() && json.get("job_title").is_none() && json.get("name").is_none(), "{json}");
        assert_eq!(serde_json::from_value::<Manifest>(json).unwrap(), manifest());
    }

    #[test]
    fn a_manifest_with_a_session_keeps_it() {
        let mut preview = manifest();
        preview.session = Some("b800fea2-5e19".into());
        preview.session_title = Some("Preview builds from a worktree".into());
        preview.name = Some("Update picker".into());
        let json = serde_json::to_value(&preview).unwrap();
        assert_eq!(json["job"], "b800fea2-5e19");
        assert_eq!(json["job_title"], "Preview builds from a worktree");
        assert_eq!(json["name"], "Update picker");
        assert_eq!(json["schema"], 1);
        assert_eq!(serde_json::from_value::<Manifest>(json).unwrap(), preview);
    }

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

    #[test]
    fn the_desktop_app_and_the_earlier_one_never_update_each_other() {
        let named = |channel: &str, bundle_id: &str| Manifest { channels: vec![channel.into()], bundle_id: bundle_id.into(), ..manifest() };
        let tag = manifest().build;
        assert!(ours(&named("local", DESKTOP_ID), &tag).is_ok() && ours(&named("nightly", BUNDLE_ID), &tag).is_ok());
        assert!(ours(&named("local", BUNDLE_ID), &tag).is_err() && ours(&named("nightly", DESKTOP_ID), &tag).is_err());
    }
}
