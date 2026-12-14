mod common;

use common::{manifest, World};
use marlotte_delivery::{Channel, Op, Outcome, UpdateError};

fn tags(check: &marlotte_delivery::Check) -> Vec<&str> {
    check.builds.iter().map(|build| build.tag.as_str()).collect()
}

#[test]
fn a_build_is_on_the_channels_its_manifest_lists_ordered_by_run() {
    let mut world = World::new("build-50-abcdef0");
    world.publish("build-51-abcdef0", &["nightly", "beta", "stable"]);
    world.publish("build-53-abcdef0", &["nightly"]);
    world.publish("build-52-abcdef0", &["nightly", "beta"]);
    let updater = world.updater("build-50-abcdef0");

    let nightly = updater.check(Channel::Nightly).unwrap();
    assert_eq!(tags(&nightly), ["build-51-abcdef0", "build-52-abcdef0", "build-53-abcdef0"]);
    assert_eq!(nightly.offer().unwrap().label(), "Nightly 53");
    assert_eq!(tags(&updater.check(Channel::Beta).unwrap()), ["build-51-abcdef0", "build-52-abcdef0"]);
    assert_eq!(tags(&updater.check(Channel::Stable).unwrap()), ["build-51-abcdef0"]);
}

#[test]
fn a_channel_change_waits_until_the_new_channel_passes_the_running_build() {
    let mut world = World::new("build-59-abcdef0");
    world.publish("build-52-abcdef0", &["nightly", "beta"]);
    world.publish("build-59-abcdef0", &["nightly"]);
    world.publish("build-60-abcdef0", &["nightly"]);
    let updater = world.updater("build-59-abcdef0");

    let beta = updater.check(Channel::Beta).unwrap();
    assert_eq!(beta.offer(), None, "Beta's newest is 52, behind the running 59: no downgrade");
    assert!(beta.builds.is_empty());

    world.promote("build-60-abcdef0", &["nightly", "beta"]);
    let updater = world.updater("build-59-abcdef0");
    assert_eq!(updater.check(Channel::Beta).unwrap().offer().unwrap().tag, "build-60-abcdef0");
}

#[test]
fn the_running_build_itself_is_not_offered() {
    let mut world = World::new("build-60-abcdef0");
    world.publish("build-60-abcdef0", &["nightly"]);
    assert_eq!(world.updater("build-60-abcdef0").check(Channel::Nightly).unwrap().offer(), None);
}

#[test]
fn a_manifest_that_is_missing_malformed_or_not_ours_is_skipped() {
    let mut world = World::new("build-50-abcdef0");
    world.publish("build-51-abcdef0", &["nightly"]);
    world.publish_raw("build-52-abcdef0", None, Some(b"zip".to_vec()));
    world.publish_raw("build-53-abcdef0", Some(b"{\"schema\":1,".to_vec()), Some(b"zip".to_vec()));
    let mut theirs = manifest("build-54-abcdef0", &["nightly"], b"zip");
    theirs.bundle_id = "com.example.marlotte".into();
    world.publish_raw("build-54-abcdef0", Some(serde_json::to_vec(&theirs).unwrap()), Some(b"zip".to_vec()));
    let mut signed_by_another = manifest("build-55-abcdef0", &["nightly"], b"zip");
    signed_by_another.signer_sha1 = "0000000000000000000000000000000000000000".into();
    world.publish_raw("build-55-abcdef0", Some(serde_json::to_vec(&signed_by_another).unwrap()), Some(b"zip".to_vec()));
    let no_zip = manifest("build-56-abcdef0", &["nightly"], b"zip");
    world.publish_raw("build-56-abcdef0", Some(serde_json::to_vec(&no_zip).unwrap()), None);
    let mut renamed = manifest("build-57-abcdef0", &["nightly"], b"zip");
    renamed.build = "build-99-abcdef0".into();
    world.publish_raw("build-57-abcdef0", Some(serde_json::to_vec(&renamed).unwrap()), Some(b"zip".to_vec()));
    world.publish_raw("v1.0", None, None);

    let check = world.updater("build-50-abcdef0").check(Channel::Nightly).unwrap();
    assert_eq!(tags(&check), ["build-51-abcdef0"]);
    let rejected: Vec<(&str, &str)> = check.rejected.iter().map(|r| (r.tag.as_str(), r.reason.as_str())).collect();
    assert_eq!(rejected.len(), 6, "{rejected:#?}");
    let reason = |tag: &str| rejected.iter().find(|(t, _)| *t == tag).unwrap().1;
    assert_eq!(reason("build-52-abcdef0"), "the release has no manifest.json");
    assert!(reason("build-53-abcdef0").starts_with("manifest.json is malformed"));
    assert_eq!(reason("build-54-abcdef0"), "bundle id com.example.marlotte is not com.melelabs.marlotte");
    assert!(reason("build-55-abcdef0").starts_with("signer 0000000000000000000000000000000000000000 is not"));
    assert_eq!(reason("build-56-abcdef0"), "the release has no Marlotte-build-56-abcdef0.zip");
    assert!(reason("build-57-abcdef0").starts_with("manifest.json names build build-99-abcdef0"));
}

#[test]
fn a_dev_build_is_offered_nothing_and_asks_no_one() {
    let mut world = World::new("dev");
    world.publish("build-51-abcdef0", &["nightly"]);
    world.net.0.borrow_mut().offline = true;
    assert_eq!(world.updater("dev").check(Channel::Nightly).unwrap().offer(), None);
}

#[test]
fn a_check_that_cannot_reach_the_feed_fails_and_says_so() {
    let mut world = World::new("build-50-abcdef0");
    world.publish("build-51-abcdef0", &["nightly"]);
    world.net.0.borrow_mut().offline = true;
    let updater = world.updater("build-50-abcdef0");
    assert_eq!(updater.check(Channel::Nightly), Err(UpdateError::CheckFailed { cause: "offline".into() }));
    let record = updater.records().pop().unwrap();
    assert_eq!((record.op, record.outcome, record.cause.as_deref()), (Op::Check, Outcome::Failed, Some("check failed: offline")));
}

#[test]
fn a_full_page_of_newer_builds_reads_the_next_page() {
    let world = World::new("build-0-abcdef0");
    let mut net = world.net.0.borrow_mut();
    let mut release = |run: u32| {
        let tag = format!("build-{run}-abcdef0");
        let manifest = manifest(&tag, &["nightly"], b"zip");
        let url = format!("https://dl.test/{tag}/manifest.json");
        net.files.insert(url.clone(), serde_json::to_vec(&manifest).unwrap());
        let zip = format!("Marlotte-{tag}.zip");
        serde_json::json!({ "tag_name": tag, "assets": [
            { "name": "manifest.json", "browser_download_url": url },
            { "name": zip, "browser_download_url": format!("https://dl.test/{tag}/{zip}") },
        ]})
    };
    let page_one: Vec<_> = (2..=101).rev().map(&mut release).collect();
    let page_two = vec![release(1)];
    net.files.insert(format!("{}?per_page=100&page=1", common::FEED), serde_json::to_vec(&page_one).unwrap());
    net.files.insert(format!("{}?per_page=100&page=2", common::FEED), serde_json::to_vec(&page_two).unwrap());
    drop(net);
    let check = world.updater("build-0-abcdef0").check(Channel::Nightly).unwrap();
    assert_eq!(check.builds.len(), 101);
    assert_eq!(check.builds.first().unwrap().run, 1);
    assert_eq!(check.offer().unwrap().run, 101);
}

#[test]
fn a_preview_offered_on_this_mac_is_on_preview_and_no_other_channel() {
    let mut world = World::new("build-50-abcdef0");
    world.publish("build-51-abcdef0", &["nightly"]);
    world.offer("preview-b800fea2-1b20889", "b800fea2", "Update picker");
    let updater = world.updater("build-50-abcdef0");

    assert_eq!(tags(&updater.check(Channel::Nightly).unwrap()), ["build-51-abcdef0"]);
    assert!(updater.check(Channel::Beta).unwrap().builds.is_empty());
    assert!(updater.check(Channel::Stable).unwrap().builds.is_empty());
    let preview = updater.check(Channel::Preview).unwrap();
    assert_eq!(tags(&preview), ["preview-b800fea2-1b20889"]);
    let offer = preview.offer().unwrap();
    assert!(offer.zip_url.starts_with("file://"), "{}", offer.zip_url);
    assert_eq!(offer.manifest.session.as_deref(), Some("b800fea2"));
    assert_eq!(offer.label(), "Update picker");
    assert_eq!(offer.manifest.session_title.as_deref(), Some("The full title of Update picker"));
    assert_eq!(Channel::Preview.label(), "Preview builds");
}

#[test]
fn previews_on_this_mac_and_published_are_listed_once_each() {
    let mut world = World::new("build-50-abcdef0");
    world.publish("preview-aaaaaaaa-1111111", &["preview"]);
    world.publish("preview-b800fea2-1b20889", &["preview"]);
    world.publish("build-51-abcdef0", &["nightly"]);
    world.offer("preview-b800fea2-1b20889", "b800fea2", "Update picker");
    let preview = world.updater("build-50-abcdef0").check(Channel::Preview).unwrap();
    assert_eq!(tags(&preview), ["preview-aaaaaaaa-1111111", "preview-b800fea2-1b20889"]);
    let local = preview.builds.iter().find(|build| build.tag == "preview-b800fea2-1b20889").unwrap();
    assert!(local.zip_url.starts_with("file://"), "the copy on this Mac wins: {}", local.zip_url);
}

#[test]
fn previews_on_this_mac_are_offered_while_the_feed_cannot_be_read() {
    let world = World::new("build-50-abcdef0");
    world.offer("preview-b800fea2-1b20889", "b800fea2", "Update picker");
    world.net.0.borrow_mut().offline = true;
    let updater = world.updater("build-50-abcdef0");
    assert_eq!(tags(&updater.check(Channel::Preview).unwrap()), ["preview-b800fea2-1b20889"]);
    let failed = updater.records().into_iter().find(|record| record.outcome == Outcome::Failed).unwrap();
    assert_eq!((failed.op, failed.cause.as_deref()), (Op::Check, Some("check failed: offline")));

    let empty = World::new("build-50-abcdef0");
    empty.net.0.borrow_mut().offline = true;
    assert_eq!(empty.updater("build-50-abcdef0").check(Channel::Preview), Err(UpdateError::CheckFailed { cause: "offline".into() }));
}

#[test]
fn the_running_preview_is_not_offered_and_a_dev_build_is_offered_none() {
    let mut world = World::new("preview-b800fea2-1b20889");
    world.publish("preview-b800fea2-1b20889", &["preview"]);
    world.offer("preview-b800fea2-1b20889", "b800fea2", "Running");
    assert!(world.updater("preview-b800fea2-1b20889").check(Channel::Preview).unwrap().builds.is_empty());
    world.net.0.borrow_mut().offline = true;
    assert!(world.updater("dev").check(Channel::Preview).unwrap().builds.is_empty());
}
