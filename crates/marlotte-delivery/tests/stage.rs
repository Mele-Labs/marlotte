mod common;

use std::fs;
use std::path::Path;
use std::process::Command;

use common::{make_zip, manifest, zip_app, World};
use marlotte_delivery::{Channel, Codesign, Downloaded, Op, Outcome, UpdateError, Verify, BUNDLE_ID};

fn offered(world: &World, running: &str) -> marlotte_delivery::Build {
    world.updater(running).check(Channel::Nightly).unwrap().offer().unwrap().clone()
}

#[test]
fn a_build_downloads_checks_and_unpacks_beside_the_installed_app() {
    let mut world = World::new("build-60-abcdef0");
    world.publish("build-61-abcdef0", &["nightly"]);
    let updater = world.updater("build-60-abcdef0");
    let build = offered(&world, "build-60-abcdef0");
    let mut seen = Vec::new();
    let downloaded = updater.download(&build, &mut |got, total| seen.push((got, total))).unwrap();
    assert_eq!(seen.last(), Some(&(build.manifest.size, build.manifest.size)));
    let staged = updater.stage(&downloaded).unwrap();
    assert_eq!(staged.app, world.dir.path().join("Applications/.Marlotte-updates/staged/build-61-abcdef0/Marlotte.app"));
    assert_eq!(fs::read_to_string(staged.app.join("Contents/Resources/which")).unwrap(), "build-61-abcdef0");
    assert_eq!(world.installed(), "build-60-abcdef0", "staging leaves the installed app alone");
    let ops: Vec<_> = updater.records().iter().map(|r| (r.op, r.outcome)).collect();
    assert!(ops.ends_with(&[(Op::Download, Outcome::Ok), (Op::Verify, Outcome::Ok)]), "{ops:?}");
}

#[test]
fn an_interrupted_download_reports_its_bytes_and_resumes_from_them() {
    let mut world = World::new("build-60-abcdef0");
    world.publish("build-61-abcdef0", &["nightly"]);
    let updater = world.updater("build-60-abcdef0");
    let build = offered(&world, "build-60-abcdef0");
    let url = world.zip_url("build-61-abcdef0");
    world.net.0.borrow_mut().cut.insert(url.clone(), 70_000);

    let error = updater.download(&build, &mut |_, _| {}).unwrap_err();
    assert_eq!(error, UpdateError::DownloadInterrupted { bytes: 70_000, total: build.manifest.size, cause: "connection reset".into() });

    let downloaded = updater.download(&build, &mut |_, _| {}).unwrap();
    assert_eq!(world.net.0.borrow().opened, [(url.clone(), 0), (url, 70_000)], "the second try asks for the rest");
    updater.stage(&downloaded).unwrap();
}

#[test]
fn a_server_that_ignores_the_range_restarts_the_download() {
    let mut world = World::new("build-60-abcdef0");
    world.publish("build-61-abcdef0", &["nightly"]);
    let updater = world.updater("build-60-abcdef0");
    let build = offered(&world, "build-60-abcdef0");
    world.net.0.borrow_mut().cut.insert(world.zip_url("build-61-abcdef0"), 70_000);
    updater.download(&build, &mut |_, _| {}).unwrap_err();
    world.net.0.borrow_mut().no_ranges = true;
    let downloaded = updater.download(&build, &mut |_, _| {}).unwrap();
    assert_eq!(fs::metadata(&downloaded.zip).unwrap().len(), build.manifest.size);
    updater.stage(&downloaded).unwrap();
}

#[test]
fn a_preview_offered_on_this_mac_is_copied_from_disk_and_checked_as_a_download_is() {
    let world = World::new("build-60-abcdef0");
    let manifest = world.offer("preview-b800fea2-1b20889", "b800fea2", "Update picker");
    world.net.0.borrow_mut().offline = true;
    let updater = world.updater("build-60-abcdef0");
    let build = updater.check(Channel::Preview).unwrap().offer().unwrap().clone();
    let mut seen = Vec::new();
    let downloaded = updater.download(&build, &mut |got, total| seen.push((got, total))).unwrap();
    assert!(world.net.0.borrow().opened.is_empty(), "nothing is fetched");
    assert_eq!(seen, [(manifest.size, manifest.size)]);
    let offered = world.data().join("Updates/offers/preview-b800fea2-1b20889").join(&manifest.zip);
    assert_eq!(fs::read(&downloaded.zip).unwrap(), fs::read(offered).unwrap());
    let staged = updater.stage(&downloaded).unwrap();
    assert_eq!(fs::read_to_string(staged.app.join("Contents/Resources/which")).unwrap(), "preview-b800fea2-1b20889");
}

#[test]
fn a_preview_offered_on_this_mac_still_has_its_sha256_checked() {
    let world = World::new("build-60-abcdef0");
    let manifest = world.offer("preview-b800fea2-1b20889", "b800fea2", "Update picker");
    let offered = world.data().join("Updates/offers/preview-b800fea2-1b20889").join(&manifest.zip);
    let mut bytes = fs::read(&offered).unwrap();
    let last = bytes.len() - 1;
    bytes[last] ^= 0xff;
    fs::write(&offered, bytes).unwrap();
    world.net.0.borrow_mut().offline = true;
    let updater = world.updater("build-60-abcdef0");
    let build = updater.check(Channel::Preview).unwrap().offer().unwrap().clone();
    let downloaded = updater.download(&build, &mut |_, _| {}).unwrap();
    assert!(matches!(updater.stage(&downloaded), Err(UpdateError::ShaMismatch { .. })));
}

#[test]
fn a_file_url_outside_the_offers_dir_is_not_read() {
    let mut world = World::new("build-60-abcdef0");
    world.publish("build-61-abcdef0", &["nightly"]);
    let mut build = offered(&world, "build-60-abcdef0");
    build.zip_url = format!("file://{}", world.dir.path().join("build/build-61-abcdef0/Marlotte.zip").display());
    world.net.0.borrow_mut().offline = true;
    let error = world.updater("build-60-abcdef0").download(&build, &mut |_, _| {}).unwrap_err();
    assert!(matches!(error, UpdateError::DownloadInterrupted { bytes: 0, .. }), "{error:?}");
}

#[test]
fn an_offer_path_that_climbs_out_of_the_offers_dir_is_not_read() {
    let world = World::new("build-60-abcdef0");
    let manifest = world.offer("preview-b800fea2-1b20889", "b800fea2", "Update picker");
    let updater = world.updater("build-60-abcdef0");
    let mut build = updater.check(Channel::Preview).unwrap().offer().unwrap().clone();
    // It starts with the offers dir, and ends at a real zip outside it.
    let outside = format!("../../../../build/preview-b800fea2-1b20889/{}", manifest.zip);
    let url = format!("file://{}", world.data().join("Updates/offers").join(&outside).display());
    assert!(Path::new(&url["file://".len()..]).is_file(), "{url}");
    build.zip_url = url;
    world.net.0.borrow_mut().offline = true;
    let error = updater.download(&build, &mut |_, _| {}).unwrap_err();
    assert!(matches!(error, UpdateError::DownloadInterrupted { bytes: 0, .. }), "{error:?}");
}

#[test]
fn a_download_needs_the_space_for_the_bytes_left() {
    let mut world = World::new("build-60-abcdef0");
    world.publish("build-61-abcdef0", &["nightly"]);
    let build = offered(&world, "build-60-abcdef0");
    let updater = world.updater_with("build-60-abcdef0", Box::new(common::AcceptAll), 1_000);
    match updater.download(&build, &mut |_, _| {}) {
        Err(UpdateError::NotEnoughSpace { needed, free, .. }) => assert_eq!((needed, free), (build.manifest.size, 1_000)),
        other => panic!("expected NotEnoughSpace, got {other:?}"),
    }
}

#[test]
fn a_zip_whose_sha256_is_not_the_manifests_is_refused_and_deleted() {
    let mut world = World::new("build-60-abcdef0");
    let mut manifest = world.publish("build-61-abcdef0", &["nightly"]);
    manifest.sha256 = "0".repeat(64);
    world.publish_raw("build-61-abcdef0", Some(serde_json::to_vec(&manifest).unwrap()), Some(make_zip(&world.dir.path().join("other"), "build-61-abcdef0")));
    let updater = world.updater("build-60-abcdef0");
    let build = offered(&world, "build-60-abcdef0");
    let downloaded = updater.download(&build, &mut |_, _| {}).unwrap();

    match updater.stage(&downloaded) {
        Err(UpdateError::ShaMismatch { expected, actual }) => {
            assert_eq!(expected, "0".repeat(64));
            assert_eq!(actual.len(), 64);
        }
        other => panic!("expected ShaMismatch, got {other:?}"),
    }
    assert!(!downloaded.zip.exists(), "the next download starts over");
    assert!(!world.dir.path().join("Applications/.Marlotte-updates/staged/build-61-abcdef0").exists());
    let record = updater.records().pop().unwrap();
    assert_eq!((record.op, record.outcome), (Op::Verify, Outcome::Failed));
}

/// A stand-in Marlotte.app signed ad hoc, so it carries no certificate at all.
fn ad_hoc_app(dir: &Path) -> std::path::PathBuf {
    let app = dir.join("Marlotte.app");
    fs::create_dir_all(app.join("Contents/MacOS")).unwrap();
    fs::copy("/usr/bin/true", app.join("Contents/MacOS/Marlotte")).unwrap();
    let plist = format!(
        "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n<!DOCTYPE plist PUBLIC \"-//Apple//DTD PLIST 1.0//EN\" \"http://www.apple.com/DTDs/PropertyList-1.0.dtd\">\n<plist version=\"1.0\"><dict><key>CFBundleIdentifier</key><string>{BUNDLE_ID}</string><key>CFBundleExecutable</key><string>Marlotte</string><key>CFBundlePackageType</key><string>APPL</string></dict></plist>\n"
    );
    fs::write(app.join("Contents/Info.plist"), plist).unwrap();
    let status = Command::new("codesign").args(["--force", "-s", "-", "--identifier", BUNDLE_ID]).arg(&app).status().unwrap();
    assert!(status.success());
    app
}

#[test]
fn an_app_not_signed_by_marlotte_dev_is_a_signature_mismatch() {
    let dir = tempfile::tempdir().unwrap();
    let app = ad_hoc_app(dir.path());
    let manifest = manifest("build-61-abcdef0", &["nightly"], b"zip");
    assert_eq!(Codesign.verify(&app, &manifest), Err("the signature carries no certificate".into()));

    let mut world = World::new("build-60-abcdef0");
    let zip = zip_app(&app);
    let manifest = common::manifest("build-61-abcdef0", &["nightly"], &zip);
    world.publish_raw("build-61-abcdef0", Some(serde_json::to_vec(&manifest).unwrap()), Some(zip));
    let updater = world.updater_with("build-60-abcdef0", Box::new(Codesign), 1 << 40);
    let build = offered(&world, "build-60-abcdef0");
    let downloaded = updater.download(&build, &mut |_, _| {}).unwrap();
    assert_eq!(updater.stage(&downloaded), Err(UpdateError::SignatureMismatch { cause: "the signature carries no certificate".into() }));
    assert!(!world.dir.path().join("Applications/.Marlotte-updates/staged/build-61-abcdef0").exists());
}

#[test]
fn an_app_changed_after_signing_is_a_signature_mismatch() {
    let dir = tempfile::tempdir().unwrap();
    let app = ad_hoc_app(dir.path());
    fs::write(app.join("Contents/MacOS/Marlotte"), "#!/bin/sh\n").unwrap();
    let error = Codesign.verify(&app, &manifest("build-61-abcdef0", &["nightly"], b"zip")).unwrap_err();
    assert!(!error.is_empty());
    assert_ne!(error, "the signature carries no certificate");
}

#[test]
fn a_manifest_naming_another_signer_fails_before_codesign_runs() {
    let mut manifest = manifest("build-61-abcdef0", &["nightly"], b"zip");
    manifest.signer_sha1 = "0".repeat(40);
    let error = Codesign.verify(Path::new("/nonexistent/Marlotte.app"), &manifest).unwrap_err();
    assert!(error.starts_with("the manifest's signer 0000"), "{error}");
}

#[test]
fn a_zip_without_marlotte_app_fails_to_unpack() {
    let mut world = World::new("build-60-abcdef0");
    let other = world.dir.path().join("other/Other.app");
    fs::create_dir_all(&other).unwrap();
    let zip = zip_app(&other);
    let manifest = common::manifest("build-61-abcdef0", &["nightly"], &zip);
    world.publish_raw("build-61-abcdef0", Some(serde_json::to_vec(&manifest).unwrap()), Some(zip));
    let updater = world.updater("build-60-abcdef0");
    let build = offered(&world, "build-60-abcdef0");
    let downloaded: Downloaded = updater.download(&build, &mut |_, _| {}).unwrap();
    assert_eq!(updater.stage(&downloaded), Err(UpdateError::UnpackFailed { cause: "the zip holds no Marlotte.app".into() }));
}
