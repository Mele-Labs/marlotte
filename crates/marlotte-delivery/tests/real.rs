//! Build 1's real bytes through the real `codesign` and `df`. Neither test installs or launches anything.

mod common;

use std::fs;
use std::path::Path;

use marlotte_delivery::{Build, Channel, Codesign, Config, Df, Downloaded, Manifest, Parts, Updater, Ureq};

const BUILD_1: &str = "build-1-27677ec";
/// A verified download of build 1, when this Mac has one.
const LOCAL: &str = "/tmp/b800-nightly.RgLm";

fn updater(dir: &Path) -> Updater {
    let config = Config::new(dir.join("Application Support/Marlotte"), dir.join("Applications/Marlotte.app"));
    let parts = Parts { http: Box::new(Ureq), disk: Box::new(Df), verify: Box::new(Codesign), relaunch: Box::new(common::FakeRelaunch::default()) };
    Updater::new(config, "build-0-tests", parts)
}

/// Build 1's zip and manifest from the local download, checked and unpacked with the real codesign. Skipped where
/// the download is absent, as on CI.
#[test]
fn build_1s_local_bytes_stage_and_verify() {
    let local = Path::new(LOCAL);
    if !local.join("manifest.json").exists() {
        eprintln!("skipped: no build 1 download at {LOCAL}");
        return;
    }
    let manifest: Manifest = serde_json::from_slice(&fs::read(local.join("manifest.json")).unwrap()).unwrap();
    assert_eq!(manifest.build, BUILD_1);
    let dir = tempfile::tempdir().unwrap();
    let zip = dir.path().join(&manifest.zip);
    fs::copy(local.join(&manifest.zip), &zip).unwrap();
    let build = Build { tag: BUILD_1.into(), run: 1, channel: Channel::Nightly, zip_url: String::new(), manifest };
    let staged = updater(dir.path()).stage(&Downloaded { build, zip }).unwrap();
    assert!(staged.app.join("Contents/MacOS/Marlotte").is_file());
}

/// The real feed lists build 1 on Nightly, and its zip downloads, matches its sha256 and is signed by Marlotte Dev.
/// Reaches GitHub, so it runs only when asked: `cargo test -p marlotte-delivery -- --ignored`.
#[test]
#[ignore = "reaches GitHub"]
fn the_live_feed_offers_build_1_and_its_bytes_verify() {
    let dir = tempfile::tempdir().unwrap();
    let updater = updater(dir.path());
    let check = updater.check(Channel::Nightly).unwrap();
    assert!(check.rejected.is_empty(), "{:#?}", check.rejected);
    let build = check.builds.iter().find(|build| build.tag == BUILD_1).expect("build 1 is on Nightly").clone();
    assert_eq!(build.manifest.signer_sha1, marlotte_delivery::SIGNER_SHA1);
    let downloaded = updater.download(&build, &mut |_, _| {}).unwrap();
    assert_eq!(fs::metadata(&downloaded.zip).unwrap().len(), build.manifest.size);
    let staged = updater.stage(&downloaded).unwrap();
    assert!(staged.app.join("Contents/MacOS/Marlotte").is_file());
}
