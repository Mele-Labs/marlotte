//! Download a build, check it against its manifest, and unpack it beside the installed app.

use std::fs::{self, File, OpenOptions};
use std::io::{self, Read, Write};
use std::path::{Component, Path, PathBuf};
use std::process::Command;

use sha1::Sha1;
use sha2::{Digest, Sha256};

use crate::feed::{Build, Channel, Checked, Http, Manifest};
use crate::paths::{bundle_id, Layout, SIGNER_SHA1};
use crate::UpdateError;

/// A build's zip, whole on disk but not yet checked.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Downloaded {
    pub build: Build,
    pub zip: PathBuf,
}

/// A build unpacked beside the installed app whose sha256 and signature both passed. Only `stage` makes one.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Staged {
    pub build: Build,
    pub app: PathBuf,
}

/// Free space on a volume. `Df` is the real one; tests pass their own.
pub trait Disk {
    /// Bytes free on the volume holding `path`, which exists.
    fn free(&self, path: &Path) -> io::Result<u64>;
}

/// Free space as `df -Pk` reports it.
pub struct Df;

impl Disk for Df {
    fn free(&self, path: &Path) -> io::Result<u64> {
        let output = Command::new("df").arg("-Pk").arg(path).output()?;
        if !output.status.success() {
            return Err(io::Error::other(format!("df: {}", String::from_utf8_lossy(&output.stderr).trim())));
        }
        let text = String::from_utf8_lossy(&output.stdout);
        // Filesystem, 1024-blocks, Used, Available, Capacity, Mounted on. The filesystem and the mount point can hold
        // spaces, so Available is found as the column before Capacity's `NN%`.
        let line = text.lines().nth(1).unwrap_or_default();
        let columns: Vec<&str> = line.split_whitespace().collect();
        let capacity = columns.iter().rposition(|column| column.ends_with('%'));
        capacity
            .filter(|at| *at > 0)
            .and_then(|at| columns[at - 1].parse::<u64>().ok())
            .map(|kib| kib * 1024)
            .ok_or_else(|| io::Error::other(format!("df printed no free space for {}: {line}", path.display())))
    }
}

/// Checks an unpacked app's signature. `Codesign` is the real one; tests pass their own.
pub trait Verify {
    /// Ok when `app` is signed as `manifest` says; the error is why not.
    fn verify(&self, app: &Path, manifest: &Manifest) -> Result<(), String>;
}

/// `codesign --verify --deep --strict`, the signing identifier, and the leaf certificate's SHA-1 against both the
/// manifest's `signer_sha1` and the pinned Marlotte Dev.
pub struct Codesign;

impl Verify for Codesign {
    fn verify(&self, app: &Path, manifest: &Manifest) -> Result<(), String> {
        if !manifest.signer_sha1.eq_ignore_ascii_case(SIGNER_SHA1) {
            return Err(format!("the manifest's signer {} is not Marlotte Dev's {SIGNER_SHA1}", manifest.signer_sha1));
        }
        codesign(&["--verify", "--deep", "--strict"], app)?;
        let details = codesign(&["-dv"], app)?;
        let identifier = details.lines().find_map(|line| line.strip_prefix("Identifier=")).unwrap_or_default();
        let id = bundle_id(&manifest.channels);
        if identifier != id {
            return Err(format!("signed as '{identifier}', not {id}"));
        }
        let certs = app.with_file_name(".certs");
        let _ = fs::remove_dir_all(&certs);
        fs::create_dir_all(&certs).map_err(|error| error.to_string())?;
        let leaf = codesign(&[&format!("--extract-certificates={}/cert", certs.display()), "-d"], app)
            .and_then(|_| fs::read(certs.join("cert0")).map_err(|_| "the signature carries no certificate".to_string()));
        let _ = fs::remove_dir_all(&certs);
        let leaf = hex(&Sha1::digest(leaf?));
        if leaf != manifest.signer_sha1.to_ascii_lowercase() {
            return Err(format!("signed by certificate {leaf}, not Marlotte Dev's {SIGNER_SHA1}"));
        }
        Ok(())
    }
}

/// Runs codesign on `app`; its report is on stderr.
fn codesign(args: &[&str], app: &Path) -> Result<String, String> {
    let output = Command::new("codesign").args(args).arg(app).output().map_err(|error| format!("codesign: {error}"))?;
    let report = String::from_utf8_lossy(&output.stderr).trim().to_string();
    if output.status.success() {
        Ok(report)
    } else {
        Err(report)
    }
}

/// Downloads `build`'s zip into the downloads dir, resuming a part left by an earlier try.
pub(crate) fn download(layout: &Layout, http: &dyn Http, disk: &dyn Disk, build: &Build, progress: &mut dyn FnMut(u64, u64)) -> Result<Downloaded, UpdateError> {
    let total = build.manifest.size;
    let dir = layout.downloads();
    fs::create_dir_all(&dir)?;
    let zip = dir.join(&build.manifest.zip);
    if fs::metadata(&zip).is_ok_and(|meta| meta.len() == total) {
        progress(total, total);
        return Ok(Downloaded { build: build.clone(), zip });
    }
    let part = dir.join(format!("{}.part", build.manifest.zip));
    if let Some(offered) = offered_here(layout, build) {
        return copy_offer(&offered, &part, &zip, disk, build, progress);
    }
    let mut have = fs::metadata(&part).map(|meta| meta.len()).unwrap_or(0);
    if have > total {
        fs::remove_file(&part)?;
        have = 0;
    }
    if have < total {
        let free = disk.free(&dir)?;
        if free < total - have {
            return Err(UpdateError::NotEnoughSpace { needed: total - have, free, path: dir });
        }
        let interrupted = |bytes: u64, cause: String| UpdateError::DownloadInterrupted { bytes, total, cause };
        let (start, body) = http.open(&build.zip_url, have).map_err(|cause| interrupted(have, cause))?;
        if start != 0 && start != have {
            return Err(interrupted(have, format!("the server sent bytes from {start}, not {have}")));
        }
        let mut file = if start == 0 { File::create(&part)? } else { OpenOptions::new().append(true).open(&part)? };
        let mut body = body.take(total - start);
        let mut got = start;
        let mut buffer = vec![0; 64 * 1024];
        loop {
            let read = match body.read(&mut buffer) {
                Ok(0) => break,
                Ok(read) => read,
                Err(error) if error.kind() == io::ErrorKind::Interrupted => continue,
                Err(error) => return Err(interrupted(got, error.to_string())),
            };
            file.write_all(&buffer[..read])?;
            got += read as u64;
            progress(got, total);
        }
        file.sync_all()?;
        if got < total {
            return Err(interrupted(got, "the connection closed early".into()));
        }
    }
    fs::rename(&part, &zip)?;
    Ok(Downloaded { build: build.clone(), zip })
}

/// The zip of a preview handed to this Mac, which is copied from the offers dir rather than fetched. None for any
/// other build, or a `file://` URL outside the offers dir, `..` components included: `starts_with` compares them
/// as written, so a path may begin with the offers dir and climb out of it.
fn offered_here(layout: &Layout, build: &Build) -> Option<PathBuf> {
    let path = Path::new(build.zip_url.strip_prefix("file://")?);
    let climbs = path.components().any(|part| part == Component::ParentDir);
    (matches!(build.channel, Channel::Preview | Channel::Local) && path.starts_with(layout.offers()) && !climbs).then(|| path.to_path_buf())
}

/// Copies an offer's zip into the downloads dir, as a download would leave it. `stage` checks it all the same.
fn copy_offer(offered: &Path, part: &Path, zip: &Path, disk: &dyn Disk, build: &Build, progress: &mut dyn FnMut(u64, u64)) -> Result<Downloaded, UpdateError> {
    let total = build.manifest.size;
    let dir = part.parent().unwrap_or(part);
    let free = disk.free(dir)?;
    if free < total {
        return Err(UpdateError::NotEnoughSpace { needed: total, free, path: dir.to_path_buf() });
    }
    let copied = fs::copy(offered, part)?;
    if copied != total {
        let _ = fs::remove_file(part);
        return Err(UpdateError::DownloadInterrupted { bytes: copied, total, cause: "the offer's zip is not the size its manifest says".into() });
    }
    progress(total, total);
    fs::rename(part, zip)?;
    Ok(Downloaded { build: build.clone(), zip: zip.to_path_buf() })
}

/// Checks the zip's sha256, unpacks it with `ditto` beside the installed app, and verifies the app's signature.
pub(crate) fn stage(layout: &Layout, disk: &dyn Disk, verify: &dyn Verify, downloaded: &Downloaded) -> Result<Staged, UpdateError> {
    let manifest = &downloaded.build.manifest;
    let actual = sha256(&downloaded.zip)?;
    if actual != manifest.sha256.to_ascii_lowercase() {
        let _ = fs::remove_file(&downloaded.zip);
        return Err(UpdateError::ShaMismatch { expected: manifest.sha256.clone(), actual });
    }
    let dir = layout.staging(&downloaded.build.tag);
    if dir.exists() {
        fs::remove_dir_all(&dir)?;
    }
    fs::create_dir_all(&dir)?;
    let needed = unpacked_size(&downloaded.zip)?;
    let free = disk.free(&dir)?;
    if free < needed {
        let _ = fs::remove_dir_all(&dir);
        return Err(UpdateError::NotEnoughSpace { needed, free, path: dir });
    }
    let output = Command::new("ditto").args(["-x", "-k"]).arg(&downloaded.zip).arg(&dir).output()?;
    let app = dir.join("Marlotte.app");
    if !output.status.success() || !app.is_dir() {
        let cause = if output.status.success() { "the zip holds no Marlotte.app".to_string() } else { String::from_utf8_lossy(&output.stderr).trim().to_string() };
        let _ = fs::remove_dir_all(&dir);
        return Err(UpdateError::UnpackFailed { cause });
    }
    if let Err(cause) = verify.verify(&app, manifest) {
        let _ = fs::remove_dir_all(&dir);
        return Err(UpdateError::SignatureMismatch { cause });
    }
    if let Err(cause) = says_the_same(&app, manifest) {
        let _ = fs::remove_dir_all(&dir);
        return Err(UpdateError::SignatureMismatch { cause });
    }
    Ok(Staged { build: downloaded.build.clone(), app })
}

/// Holds the manifest to what the app's own `build.json` says. The app is signed and the manifest is not, so a manifest
/// put beside another build, or one that claims checks the build was not made with, ends here. Whoever can sign as
/// Marlotte can still sign a false one.
pub(crate) fn says_the_same(app: &Path, manifest: &Manifest) -> Result<(), String> {
    #[derive(serde::Deserialize)]
    struct Made {
        build: String,
        commit: String,
        checked: Option<Checked>,
    }
    let body = fs::read(app.join("Contents/Resources/build.json")).map_err(|error| format!("build.json: {error}"))?;
    let made: Made = serde_json::from_slice(&body).map_err(|error| format!("build.json: {error}"))?;
    if made.build != manifest.build || made.commit != manifest.commit {
        return Err(format!("the app is {} at {}, not {} at {}", made.build, made.commit, manifest.build, manifest.commit));
    }
    let local = manifest.channels.iter().any(|name| name == Channel::Local.name());
    if local && (made.checked.is_none() || made.checked != manifest.checked) {
        return Err("the app was not made with the checks its manifest says it passed".into());
    }
    Ok(())
}

pub(crate) fn sha256(path: &Path) -> io::Result<String> {
    let mut hasher = Sha256::new();
    io::copy(&mut File::open(path)?, &mut hasher)?;
    Ok(hex(&hasher.finalize()))
}

/// The bytes a zip unpacks to, from `zipinfo -t`'s `9 files, 8890589 bytes uncompressed, ...`.
fn unpacked_size(zip: &Path) -> Result<u64, UpdateError> {
    let output = Command::new("zipinfo").arg("-t").arg(zip).output()?;
    let text = String::from_utf8_lossy(&output.stdout);
    let size = text.split(',').find_map(|part| part.trim().strip_suffix(" bytes uncompressed")?.parse().ok());
    size.ok_or_else(|| UpdateError::UnpackFailed { cause: format!("zipinfo could not read the zip: {}", String::from_utf8_lossy(&output.stderr).trim()) })
}

fn hex(bytes: &[u8]) -> String {
    bytes.iter().map(|byte| format!("{byte:02x}")).collect()
}
