//! After a switch, the new build restarts Fleet when the bundled `marlotte-fleetd` changed, through a fake Fleet.

mod common;

use common::{FakeFleet, World};
use marlotte_delivery::{Channel, FleetRestart, Launch, Op, Outcome, UpdateError};

/// Build 60 installed with `installed` as its fleetd, then the switch to 61 carrying `published`, and 61's first
/// launch.
fn switched_to_61(installed: Option<&str>, published: Option<&str>) -> World {
    let mut world = World::new("build-60-abcdef0");
    if let Some(fleetd) = installed {
        world.install_fleetd(fleetd);
    }
    world.publish_with_fleetd("build-61-abcdef0", &["nightly"], published);
    let updater = world.updater("build-60-abcdef0");
    let build = updater.check(Channel::Nightly).unwrap().offer().unwrap().clone();
    let staged = updater.stage(&updater.download(&build, &mut |_, _| {}).unwrap()).unwrap();
    updater.switch(&staged, Vec::new()).unwrap();
    assert_eq!(world.updater("build-61-abcdef0").on_launch().unwrap(), Launch::Pending);
    world
}

fn running(pid: u32) -> FakeFleet {
    FakeFleet { pid: Some(pid), ..FakeFleet::default() }
}

#[test]
fn a_switch_that_changes_fleetd_stops_then_starts_fleet_once_healthy() {
    let world = switched_to_61(Some("fleetd 60"), Some("fleetd 61"));
    let updater = world.updater("build-61-abcdef0");
    let fleet = running(4242);
    assert_eq!(updater.restart_fleet(&fleet).unwrap(), FleetRestart::Unchanged, "not before it is confirmed healthy");
    assert!(fleet.calls.borrow().is_empty());

    updater.confirm_healthy().unwrap();
    assert_eq!(updater.restart_fleet(&fleet).unwrap(), FleetRestart::Restarted);
    assert_eq!(*fleet.calls.borrow(), ["status", "stop 4242", "start"]);
    let record = updater.records().pop().unwrap();
    assert_eq!((record.op, record.outcome, record.build.as_deref()), (Op::Fleet, Outcome::Ok, Some("build-61-abcdef0")));

    assert_eq!(updater.restart_fleet(&fleet).unwrap(), FleetRestart::Unchanged, "once per switch");
    assert_eq!(fleet.calls.borrow().len(), 3);
}

#[test]
fn a_switch_with_the_same_fleetd_leaves_fleet_alone() {
    let world = switched_to_61(Some("fleetd 60"), Some("fleetd 60"));
    let updater = world.updater("build-61-abcdef0");
    updater.confirm_healthy().unwrap();
    let fleet = running(4242);
    assert_eq!(updater.restart_fleet(&fleet).unwrap(), FleetRestart::Unchanged);
    assert!(fleet.calls.borrow().is_empty());
}

#[test]
fn a_build_that_ships_no_fleetd_leaves_fleet_alone() {
    let world = switched_to_61(Some("fleetd 60"), None);
    let updater = world.updater("build-61-abcdef0");
    updater.confirm_healthy().unwrap();
    let fleet = running(4242);
    assert_eq!(updater.restart_fleet(&fleet).unwrap(), FleetRestart::Unchanged);
    assert!(fleet.calls.borrow().is_empty());
}

#[test]
fn a_build_that_first_ships_fleetd_restarts_fleet() {
    let world = switched_to_61(None, Some("fleetd 61"));
    let updater = world.updater("build-61-abcdef0");
    updater.confirm_healthy().unwrap();
    let fleet = running(4242);
    assert_eq!(updater.restart_fleet(&fleet).unwrap(), FleetRestart::Restarted);
    assert_eq!(*fleet.calls.borrow(), ["status", "stop 4242", "start"]);
}

#[test]
fn an_unreachable_fleet_has_nothing_stopped() {
    let world = switched_to_61(Some("fleetd 60"), Some("fleetd 61"));
    let updater = world.updater("build-61-abcdef0");
    updater.confirm_healthy().unwrap();
    let fleet = FakeFleet::default();
    assert_eq!(updater.restart_fleet(&fleet).unwrap(), FleetRestart::Unreachable("Fleet isn't running".into()));
    assert_eq!(*fleet.calls.borrow(), ["status"], "no stop, no start");
    assert_eq!(updater.restart_fleet(&fleet).unwrap(), FleetRestart::Unchanged, "and it is not tried again");
}

#[test]
fn a_fleet_that_does_not_stop_is_not_started_again() {
    let world = switched_to_61(Some("fleetd 60"), Some("fleetd 61"));
    let updater = world.updater("build-61-abcdef0");
    updater.confirm_healthy().unwrap();
    let fleet = FakeFleet { pid: Some(4242), stop_fails: true, ..FakeFleet::default() };
    let error = updater.restart_fleet(&fleet).unwrap_err();
    assert_eq!(error, UpdateError::FleetRestartFailed { cause: "stopping Fleet 4242: still running".into() });
    assert_eq!(*fleet.calls.borrow(), ["status", "stop 4242"]);
    let record = updater.records().pop().unwrap();
    assert_eq!((record.op, record.outcome), (Op::Fleet, Outcome::Failed));
}

#[test]
fn a_revert_that_changes_fleetd_restarts_fleet_too() {
    let world = switched_to_61(Some("fleetd 60"), Some("fleetd 61"));
    let updater = world.updater("build-61-abcdef0");
    updater.confirm_healthy().unwrap();
    updater.restart_fleet(&running(4242)).unwrap();
    updater.revert(Vec::new()).unwrap();

    let updater = world.updater("build-60-abcdef0");
    assert_eq!(updater.on_launch().unwrap(), Launch::Pending);
    updater.confirm_healthy().unwrap();
    let fleet = running(5151);
    assert_eq!(updater.restart_fleet(&fleet).unwrap(), FleetRestart::Restarted);
    assert_eq!(*fleet.calls.borrow(), ["status", "stop 5151", "start"]);
}
