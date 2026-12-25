//! Build 1's real bytes, and a preview `marlotte build offer` handed to this Mac, through the real `codesign` and `df`.
//! No test installs or launches anything.

mod common;

use std::fs;
use std::path::Path;

use marlotte_delivery::{data_dir, offers_dir, Build, Channel, Codesign, Config, Df, Downloaded, Manifest, Parts, Updater, Ureq};

const BUILD_1: &str = "build-1-27677ec";
/// A verified download of build 1, when this Mac has one.
const LOCAL: &str = "/tmp/b800-nightly.RgLm";

fn updater(dir: &Path) -> Updater {
    let config = Config::new(dir.join("Application Support/Marlotte"), dir.join("Applications/Marlotte.app"));
    let parts = Parts { http: Box::new(Ureq), disk: Box::new(Df), verify: Box::new(Codesign), relaunch: Box::new(common::FakeRelaunch::default()), older: Box::new(common::FakeOlder::default()) };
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

/// The newest preview `marlotte build offer` handed to this Mac, copied into a fresh data dir, is offered on Preview with
/// the network off, copied from disk, and passes its sha256 and the real codesign. Skipped where none was offered.
#[test]
fn a_preview_offered_by_build_offer_on_this_mac_stages_and_verifies() {
    let offers = data_dir().map(|data| offers_dir(&data)).filter(|offers| offers.is_dir());
    let newest = offers.and_then(|offers| {
        let mut found: Vec<_> = fs::read_dir(offers).ok()?.flatten().map(|entry| entry.path()).filter(|path| path.join("manifest.json").is_file()).collect();
        found.sort_by_key(|path| fs::metadata(path.join("manifest.json")).and_then(|meta| meta.modified()).ok());
        found.pop()
    });
    let Some(offer) = newest else {
        eprintln!("skipped: no preview offered on this Mac");
        return;
    };
    let tag = offer.file_name().unwrap().to_string_lossy().into_owned();
    let dir = tempfile::tempdir().unwrap();
    let data = dir.path().join("Application Support/Marlotte");
    let copy = offers_dir(&data).join(&tag);
    fs::create_dir_all(&copy).unwrap();
    for entry in fs::read_dir(&offer).unwrap().flatten() {
        fs::copy(entry.path(), copy.join(entry.file_name())).unwrap();
    }
    let http = common::FakeHttp::default();
    http.0.borrow_mut().offline = true;
    let parts = Parts { http: Box::new(http.clone()), disk: Box::new(Df), verify: Box::new(Codesign), relaunch: Box::new(common::FakeRelaunch::default()), older: Box::new(common::FakeOlder::default()) };
    let updater = Updater::new(Config::new(data, dir.path().join("Applications/Marlotte.app")), "build-0-tests", parts);

    let check = updater.check(Channel::Preview).unwrap();
    let build = check.builds.iter().find(|build| build.tag == tag).unwrap_or_else(|| panic!("{tag} is offered: {check:#?}")).clone();
    assert!(build.manifest.name.is_some(), "an offer carries its name");
    let downloaded = updater.download(&build, &mut |_, _| {}).unwrap();
    assert!(http.0.borrow().opened.is_empty(), "read from disk");
    let staged = updater.stage(&downloaded).unwrap();
    assert!(staged.app.join("Contents/MacOS/Marlotte").is_file());
    eprintln!("{tag} ({}) staged and verified", build.label());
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
