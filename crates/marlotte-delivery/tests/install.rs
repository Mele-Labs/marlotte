mod common;

use std::fs;

use common::World;
use marlotte_delivery::{Channel, Launch, Op, Outcome, Recovery, UpdateError, WindowState};

fn windows() -> Vec<WindowState> {
    vec![
        WindowState { kind: "voyage".into(), id: "v-1".into() },
        WindowState { kind: "design-lab".into(), id: "lab".into() },
    ]
}

/// Builds 60 installed and running, 61 published on Nightly, then the switch to 61.
fn switched_to_61() -> World {
    let mut world = World::new("build-60-abcdef0");
    world.publish("build-61-abcdef0", &["nightly"]);
    let updater = world.updater("build-60-abcdef0");
    let build = updater.check(Channel::Nightly).unwrap().offer().unwrap().clone();
    let staged = updater.stage(&updater.download(&build, &mut |_, _| {}).unwrap()).unwrap();
    updater.switch(&staged, windows()).unwrap();
    world
}

#[test]
fn a_switch_snapshots_saves_the_session_swaps_and_relaunches() {
    let world = switched_to_61();
    assert_eq!(world.installed(), "build-61-abcdef0");
    let launches = world.launches.0.borrow();
    assert_eq!(launches.relaunched, [world.app()], "relaunched the installed app, through the fake");
    assert_eq!(launches.exits, 1);
    let [script] = launches.watched.as_slice() else { panic!("one watchdog: {:?}", launches.watched) };
    let script = fs::read_to_string(script).unwrap();
    assert!(script.contains(&format!("EXE='{}/Contents/MacOS/Marlotte'", world.app().display())));
    assert!(script.contains(&format!("OLD_PID={}", std::process::id())));
    assert!(script.contains("LIMIT=90"));
    assert!(script.contains(&format!("DATA='{}'", world.data().display())));
    drop(launches);

    let updater = world.updater("build-61-abcdef0");
    assert_eq!(updater.previous_build().as_deref(), Some("build-60-abcdef0"));
    let snapshots = updater.snapshots();
    assert_eq!(snapshots.len(), 1);
    assert_eq!(fs::read_to_string(snapshots[0].join("settings.json")).unwrap(), "{\"theme\":\"midnight\"}");
    assert!(snapshots[0].to_string_lossy().ends_with("-build-60-abcdef0"));

    let session = updater.take_session().unwrap();
    assert_eq!((session.from.as_str(), session.to.as_str()), ("build-60-abcdef0", "build-61-abcdef0"));
    assert_eq!(session.windows, windows());
    assert_eq!(updater.take_session(), None, "a session restores once");

    let staged = world.dir.path().join("Applications/.Marlotte-updates/staged/build-61-abcdef0");
    assert!(!staged.exists());
    let record = updater.records().pop().unwrap();
    assert_eq!((record.op, record.outcome, record.build.as_deref()), (Op::Install, Outcome::Ok, Some("build-61-abcdef0")));
}

#[test]
fn a_new_build_that_confirms_it_is_healthy_stays() {
    let world = switched_to_61();
    let updater = world.updater("build-61-abcdef0");
    assert_eq!(updater.on_launch().unwrap(), Launch::Pending);
    updater.confirm_healthy().unwrap();
    assert_eq!(updater.on_launch().unwrap(), Launch::Normal);
    assert_eq!(world.installed(), "build-61-abcdef0");
    assert_eq!(world.launches.0.borrow().exits, 1, "only the switch relaunched");
    assert_eq!(updater.previous_build().as_deref(), Some("build-60-abcdef0"), "kept for Revert");
}

#[test]
fn a_new_build_that_never_confirms_is_rolled_back_and_skipped() {
    let mut world = switched_to_61();
    let updater = world.updater("build-61-abcdef0");
    assert_eq!(updater.on_launch().unwrap(), Launch::Pending);
    // It crashed before confirm_healthy; the person opens Marlotte again.
    let Launch::RolledBack(recovery) = updater.on_launch().unwrap() else { panic!("expected a rollback") };
    assert_eq!(recovery.message(), "Nightly 61 didn't start");
    assert_eq!((recovery.failed.as_str(), recovery.restored.as_str()), ("build-61-abcdef0", "build-60-abcdef0"));
    assert_eq!(world.installed(), "build-60-abcdef0");
    assert_eq!(world.launches.0.borrow().relaunched.len(), 2);
    assert_eq!(world.launches.0.borrow().exits, 2);
    assert_eq!(world.launches.0.borrow().watched.len(), 1, "a rollback leaves no watchdog");

    let updater = world.updater("build-60-abcdef0");
    assert_eq!(updater.on_launch().unwrap(), Launch::Normal);
    assert_eq!(updater.recovery().map(|r: Recovery| r.message()).as_deref(), Some("Nightly 61 didn't start"));
    updater.dismiss_recovery().unwrap();
    assert_eq!(updater.recovery(), None);
    assert_eq!(updater.skipped(), ["build-61-abcdef0"]);
    assert_eq!(updater.previous_build(), None);
    let ops: Vec<_> = updater.records().iter().rev().take(2).map(|r| (r.op, r.outcome, r.build.clone())).collect();
    assert_eq!(
        ops,
        [(Op::Recovered, Outcome::Ok, Some("build-60-abcdef0".into())), (Op::Failed, Outcome::Failed, Some("build-61-abcdef0".into()))]
    );
    assert!(updater.take_session().is_some(), "the windows still restore, into the build put back");

    assert_eq!(updater.check(Channel::Nightly).unwrap().offer(), None, "61 is never offered again");
    world.publish("build-62-abcdef0", &["nightly"]);
    assert_eq!(world.updater("build-60-abcdef0").check(Channel::Nightly).unwrap().offer().unwrap().tag, "build-62-abcdef0");
}

#[test]
fn revert_goes_back_to_the_previous_build_and_skips_the_one_left() {
    let mut world = switched_to_61();
    let updater = world.updater("build-61-abcdef0");
    assert_eq!(updater.on_launch().unwrap(), Launch::Pending);
    updater.confirm_healthy().unwrap();
    updater.take_session();

    updater.revert(vec![WindowState { kind: "voyage".into(), id: "v-2".into() }]).unwrap();
    assert_eq!(world.installed(), "build-60-abcdef0");
    assert_eq!(world.launches.0.borrow().exits, 2);
    assert_eq!(world.launches.0.borrow().watched.len(), 2, "the revert left a watchdog too");

    let updater = world.updater("build-60-abcdef0");
    assert_eq!(updater.skipped(), ["build-61-abcdef0"]);
    assert_eq!(updater.previous_build(), None);
    let kept = world.dir.path().join("Applications/.Marlotte-updates/previous/Marlotte.app");
    assert!(kept.is_dir(), "61 is kept until 60 confirms it started");
    assert_eq!(updater.on_launch().unwrap(), Launch::Pending);
    updater.confirm_healthy().unwrap();
    assert!(!kept.exists(), "then removed");
    let session = updater.take_session().unwrap();
    assert_eq!((session.from.as_str(), session.to.as_str()), ("build-61-abcdef0", "build-60-abcdef0"));
    assert_eq!(updater.snapshots().len(), 2);
    let record = updater.records().pop().unwrap();
    assert_eq!((record.op, record.outcome, record.build.as_deref()), (Op::Revert, Outcome::Ok, Some("build-61-abcdef0")));

    assert_eq!(updater.check(Channel::Nightly).unwrap().offer(), None, "the build reverted from is skipped");
    world.publish("build-62-abcdef0", &["nightly"]);
    assert_eq!(world.updater("build-60-abcdef0").check(Channel::Nightly).unwrap().offer().unwrap().tag, "build-62-abcdef0");
}

#[test]
fn a_build_reverted_to_that_never_confirms_is_rolled_back_to_the_one_left() {
    let world = switched_to_61();
    let updater = world.updater("build-61-abcdef0");
    updater.on_launch().unwrap();
    updater.confirm_healthy().unwrap();
    updater.revert(Vec::new()).unwrap();

    let updater = world.updater("build-60-abcdef0");
    assert_eq!(updater.on_launch().unwrap(), Launch::Pending);
    let Launch::RolledBack(recovery) = updater.on_launch().unwrap() else { panic!("expected a rollback") };
    assert_eq!(recovery.message(), "Build 60 didn't start", "a revert's build has no channel to name");
    assert_eq!(world.installed(), "build-61-abcdef0");
    assert_eq!(updater.skipped(), ["build-61-abcdef0", "build-60-abcdef0"]);
    assert_eq!(updater.previous_build(), None);
}

#[test]
fn revert_with_no_previous_build_changes_nothing() {
    let world = World::new("build-60-abcdef0");
    let updater = world.updater("build-60-abcdef0");
    assert_eq!(updater.revert(windows()), Err(UpdateError::NoPreviousBuild));
    assert_eq!(world.installed(), "build-60-abcdef0");
    assert_eq!(world.launches.0.borrow().exits, 0);
    assert!(world.launches.0.borrow().watched.is_empty());
    let record = updater.records().pop().unwrap();
    assert_eq!((record.op, record.outcome), (Op::Revert, Outcome::Failed));
}

#[test]
fn a_launch_of_the_build_left_quits_and_leaves_the_marker_alone() {
    let world = switched_to_61();
    assert_eq!(world.updater("build-60-abcdef0").on_launch().unwrap(), Launch::Replaced);
    assert_eq!(world.updater("build-61-abcdef0").on_launch().unwrap(), Launch::Pending);
}

#[test]
fn snapshots_keep_only_the_newest() {
    let mut world = switched_to_61();
    world.publish("build-62-abcdef0", &["nightly"]);
    world.publish("build-63-abcdef0", &["nightly"]);
    for (running, next) in [("build-61-abcdef0", "build-62-abcdef0"), ("build-62-abcdef0", "build-63-abcdef0")] {
        let updater = world.updater(running);
        updater.on_launch().unwrap();
        updater.confirm_healthy().unwrap();
        let build = updater.check(Channel::Nightly).unwrap().builds.into_iter().find(|b| b.tag == next).unwrap();
        let staged = updater.stage(&updater.download(&build, &mut |_, _| {}).unwrap()).unwrap();
        updater.switch(&staged, Vec::new()).unwrap();
    }
    assert_eq!(world.installed(), "build-63-abcdef0");
    let snapshots = world.updater("build-63-abcdef0").snapshots();
    let labels: Vec<String> = snapshots.iter().map(|path| path.file_name().unwrap().to_string_lossy().split_once('-').unwrap().1.to_string()).collect();
    assert_eq!(labels, ["build-61-abcdef0", "build-62-abcdef0"], "the World keeps two");
}

#[test]
fn two_helpers_at_once_replace_the_app_once_and_keep_the_way_back() {
    let world = World::new("local-9-abcdef0");
    world.offer_local(10);
    let (first, second) = (world.updater("local-9-abcdef0"), world.updater("local-9-abcdef0"));
    let build = first.check(Channel::Local).unwrap().offer().unwrap().clone();
    let staged = first.stage(&first.download(&build, &mut |_, _| {}).unwrap()).unwrap();
    first.switch(&staged, Vec::new()).unwrap();
    assert_eq!(second.switch(&staged, Vec::new()), Err(UpdateError::UnderWay));
    assert_eq!(second.revert(Vec::new()), Err(UpdateError::UnderWay));

    let new = world.updater("local-10-abcdef0");
    assert_eq!(new.previous_build().as_deref(), Some("local-9-abcdef0"));
    assert_eq!(new.on_launch().unwrap(), Launch::Pending);
    new.confirm_healthy().unwrap();
    // Settled, and still not the second one's to replace.
    assert_eq!(second.switch(&staged, Vec::new()), Err(UpdateError::UnderWay));
    new.revert(Vec::new()).unwrap();
    assert_eq!(world.installed(), "local-9-abcdef0");
}

#[test]
fn a_build_put_there_by_hand_opens_and_ends_the_update() {
    let world = switched_to_61();
    fs::rename(world.app(), world.dir.path().join("away")).unwrap();
    let other = World::new("build-70-abcdef0");
    fs::rename(other.app(), world.app()).unwrap();
    assert_eq!(world.updater("build-70-abcdef0").on_launch().unwrap(), Launch::Normal);
    assert!(!world.data().join("Updates/launch-pending.json").exists());
    assert_eq!(world.installed(), "build-70-abcdef0");
}
