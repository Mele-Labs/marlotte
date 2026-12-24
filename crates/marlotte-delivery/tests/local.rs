//! Builds of `main` made on this Mac, offered as updates.

mod common;

use std::fs;

use common::World;
use marlotte_delivery::{offer_here, Channel, Manifest, UpdateError};

fn tags(world: &World, running: &str) -> Vec<String> {
    world.updater(running).check(Channel::Local).unwrap().builds.into_iter().map(|build| build.tag).collect()
}

#[test]
fn the_newest_local_build_is_offered_installed_and_gone_back_from() {
    let world = World::new("local-9-abcdef0");
    world.net.0.borrow_mut().offline = true;
    world.offer_local(9);
    world.offer_local(10);
    let updater = world.updater("local-9-abcdef0");
    let build = updater.check(Channel::Local).unwrap().offer().unwrap().clone();
    assert_eq!((build.tag.as_str(), build.label().as_str()), ("local-10-abcdef0", "Build 10"));
    let staged = updater.stage(&updater.download(&build, &mut |_, _| {}).unwrap()).unwrap();
    updater.switch(&staged, Vec::new()).unwrap();
    let updater = world.updater("local-10-abcdef0");
    updater.on_launch().unwrap();
    updater.confirm_healthy().unwrap();
    assert_eq!(world.installed(), "local-10-abcdef0");
    updater.revert(Vec::new()).unwrap();
    assert_eq!(world.installed(), "local-9-abcdef0");
    assert!(tags(&world, "local-9-abcdef0").is_empty(), "the one left is not offered again");
}

#[test]
fn a_local_build_is_never_older_and_never_mixed_with_another_channel() {
    let mut world = World::new("local-9-abcdef0");
    world.publish("build-61-abcdef0", &["nightly", "local"]);
    world.offer_local(8);
    world.offer_local(9);
    assert!(tags(&world, "local-9-abcdef0").is_empty());
    assert!(tags(&world, "build-3-abcdef0").is_empty(), "a Nightly's number says nothing about a local one's");
    assert!(tags(&world, "dev").is_empty());
    let updater = world.updater("local-3-abcdef0");
    assert!(updater.check(Channel::Nightly).unwrap().builds.is_empty());
    assert!(updater.check(Channel::Preview).unwrap().builds.is_empty());
}

#[test]
fn a_local_build_whose_commit_passed_no_checks_is_not_offered() {
    let world = World::new("local-1-abcdef0");
    let good = world.offer_local(2);
    let from = world.dir.path().join("build/local-2-abcdef0");
    let unchecked = Manifest { checked: None, ..good.clone() };
    let mut another = good.clone();
    another.checked.as_mut().unwrap().commit = "0".repeat(40);
    let mut nothing = good;
    nothing.checked.as_mut().unwrap().commands.clear();
    let mut elsewhere = Manifest { commit: "0".repeat(40), ..unchecked.clone() };
    elsewhere.checked = Some(marlotte_delivery::Checked { commit: elsewhere.commit.clone(), ..common::checked("local-2-abcdef0") });
    for bad in [unchecked, another, nothing, elsewhere] {
        assert!(offer_here(&world.data(), &from, &bad).is_err());
        // Nor when the offer was put there some other way.
        fs::write(world.data().join("Updates/offers/local-2-abcdef0/manifest.json"), serde_json::to_vec(&bad).unwrap()).unwrap();
        let check = world.updater("local-1-abcdef0").check(Channel::Local).unwrap();
        assert!(check.builds.is_empty() && check.rejected.len() == 1, "{check:?}");
    }
}

#[test]
fn only_the_newest_local_builds_are_kept_and_previews_stay() {
    let world = World::new("local-1-abcdef0");
    world.offer("preview-b800fea2-1b20889", "b800fea2", "Update picker");
    for number in [9, 10, 11] {
        world.offer_local(number);
    }
    assert_eq!(tags(&world, "local-1-abcdef0"), ["local-10-abcdef0", "local-11-abcdef0"]);
    assert!(world.data().join("Updates/offers/preview-b800fea2-1b20889").is_dir());
}

/// What the recheck of 7cca1f7d installed: a manifest that says whatever it likes, beside another build.
#[test]
fn a_zip_that_holds_another_build_or_other_checks_is_not_installed() {
    use sha2::{Digest, Sha256};
    let world = World::new("local-9-abcdef0");
    let good = world.offer_local(10);
    let from = world.dir.path().join("build/local-10-abcdef0");
    let updater = world.updater("local-9-abcdef0");
    let mut typed = good.clone();
    typed.checked.as_mut().unwrap().commands = vec!["true".into()];
    let mut other = good;
    let zip = common::make_zip(&from, "local-10-abcdef1");
    other.sha256 = Sha256::digest(&zip).iter().map(|byte| format!("{byte:02x}")).collect();
    other.size = zip.len() as u64;
    for (manifest, zip, why) in [(typed, None, "was not made with the checks"), (other, Some(zip), "the app is local-10-abcdef1")] {
        if let Some(zip) = zip {
            fs::write(from.join(&manifest.zip), zip).unwrap();
        }
        offer_here(&world.data(), &from, &manifest).unwrap();
        let build = updater.check(Channel::Local).unwrap().offer().unwrap().clone();
        let _ = fs::remove_dir_all(world.data().join("Updates/downloads"));
        let staged = updater.stage(&updater.download(&build, &mut |_, _| {}).unwrap());
        assert!(matches!(&staged, Err(UpdateError::SignatureMismatch { cause }) if cause.contains(why)), "{staged:?}");
    }
}

#[test]
fn an_offer_that_is_a_link_is_not_offered() {
    use std::os::unix::fs::symlink;
    let world = World::new("local-9-abcdef0");
    let zip = world.offer_local(10).zip;
    let offers = world.data().join("Updates/offers");
    let offer = offers.join("local-10-abcdef0");
    for path in [offer.clone(), offer.join("manifest.json"), offer.join(zip), offers] {
        assert_eq!(tags(&world, "local-9-abcdef0"), ["local-10-abcdef0"]);
        let away = world.dir.path().join("away");
        fs::rename(&path, &away).unwrap();
        symlink(&away, &path).unwrap();
        let check = world.updater("local-9-abcdef0").check(Channel::Local).unwrap();
        assert!(check.builds.is_empty() && check.rejected.len() == 1, "{} {check:?}", path.display());
        fs::remove_file(&path).unwrap();
        fs::rename(&away, &path).unwrap();
    }
}
