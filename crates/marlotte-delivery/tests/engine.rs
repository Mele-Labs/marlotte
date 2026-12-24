//! After a switch, the new build restarts the Engine when the bundled `marlotte-fleetd` changed, through a fake Engine.

mod common;

use common::{FakeEngine, World};
use marlotte_delivery::{Channel, EngineRestart, Launch, Op, Outcome, UpdateError};

/// Build 60 installed with `installed` as its engined, then the switch to 61 carrying `published`, and 61's first
/// launch.
fn switched_to_61(installed: Option<&str>, published: Option<&str>) -> World {
    let mut world = World::new("build-60-abcdef0");
    if let Some(engined) = installed {
        world.install_engined(engined);
    }
    world.publish_with_engined("build-61-abcdef0", &["nightly"], published);
    let updater = world.updater("build-60-abcdef0");
    let build = updater.check(Channel::Nightly).unwrap().offer().unwrap().clone();
    let staged = updater.stage(&updater.download(&build, &mut |_, _| {}).unwrap()).unwrap();
    updater.switch(&staged, Vec::new()).unwrap();
    assert_eq!(world.updater("build-61-abcdef0").on_launch().unwrap(), Launch::Pending);
    world
}

fn running(pid: u32) -> FakeEngine {
    FakeEngine { pid: Some(pid), ..FakeEngine::default() }
}

#[test]
fn a_switch_that_changes_engined_stops_then_starts_engine_once_healthy() {
    let world = switched_to_61(Some("engined 60"), Some("engined 61"));
    let updater = world.updater("build-61-abcdef0");
    let engine = running(4242);
    assert_eq!(updater.restart_engine(&engine).unwrap(), EngineRestart::Unchanged, "not before it is confirmed healthy");
    assert!(engine.calls.borrow().is_empty());

    updater.confirm_healthy().unwrap();
    assert_eq!(updater.restart_engine(&engine).unwrap(), EngineRestart::Restarted);
    assert_eq!(*engine.calls.borrow(), ["status", "stop 4242", "start"]);
    let record = updater.records().pop().unwrap();
    assert_eq!((record.op, record.outcome, record.build.as_deref()), (Op::Engine, Outcome::Ok, Some("build-61-abcdef0")));

    assert_eq!(updater.restart_engine(&engine).unwrap(), EngineRestart::Unchanged, "once per switch");
    assert_eq!(engine.calls.borrow().len(), 3);
}

#[test]
fn a_switch_with_the_same_engined_leaves_engine_alone() {
    let world = switched_to_61(Some("engined 60"), Some("engined 60"));
    let updater = world.updater("build-61-abcdef0");
    updater.confirm_healthy().unwrap();
    let engine = running(4242);
    assert_eq!(updater.restart_engine(&engine).unwrap(), EngineRestart::Unchanged);
    assert!(engine.calls.borrow().is_empty());
}

#[test]
fn a_build_that_ships_no_engined_leaves_engine_alone() {
    let world = switched_to_61(Some("engined 60"), None);
    let updater = world.updater("build-61-abcdef0");
    updater.confirm_healthy().unwrap();
    let engine = running(4242);
    assert_eq!(updater.restart_engine(&engine).unwrap(), EngineRestart::Unchanged);
    assert!(engine.calls.borrow().is_empty());
}

#[test]
fn a_build_that_first_ships_engined_restarts_engine() {
    let world = switched_to_61(None, Some("engined 61"));
    let updater = world.updater("build-61-abcdef0");
    updater.confirm_healthy().unwrap();
    let engine = running(4242);
    assert_eq!(updater.restart_engine(&engine).unwrap(), EngineRestart::Restarted);
    assert_eq!(*engine.calls.borrow(), ["status", "stop 4242", "start"]);
}

#[test]
fn an_unreachable_engine_has_nothing_stopped() {
    let world = switched_to_61(Some("engined 60"), Some("engined 61"));
    let updater = world.updater("build-61-abcdef0");
    updater.confirm_healthy().unwrap();
    let engine = FakeEngine::default();
    assert_eq!(updater.restart_engine(&engine).unwrap(), EngineRestart::Unreachable("Engine isn't running".into()));
    assert_eq!(*engine.calls.borrow(), ["status"], "no stop, no start");
    assert_eq!(updater.restart_engine(&engine).unwrap(), EngineRestart::Unchanged, "and it is not tried again");
}

#[test]
fn an_engine_still_starting_is_not_a_failed_restart() {
    let world = switched_to_61(Some("engined 60"), Some("engined 61"));
    let updater = world.updater("build-61-abcdef0");
    updater.confirm_healthy().unwrap();
    let said = "The Engine is still starting".to_owned();
    let engine = FakeEngine { pid: Some(4242), still_starting: Some(said.clone()), ..FakeEngine::default() };
    assert_eq!(updater.restart_engine(&engine).unwrap(), EngineRestart::Starting(said));
    assert_eq!(*engine.calls.borrow(), ["status", "stop 4242", "start"], "it is not stopped again");
    let record = updater.records().pop().unwrap();
    assert_eq!((record.op, record.outcome), (Op::Engine, Outcome::Ok));
    assert_eq!(updater.restart_engine(&engine).unwrap(), EngineRestart::Unchanged, "once per switch");
}

#[test]
fn a_engine_that_does_not_stop_is_not_started_again() {
    let world = switched_to_61(Some("engined 60"), Some("engined 61"));
    let updater = world.updater("build-61-abcdef0");
    updater.confirm_healthy().unwrap();
    let engine = FakeEngine { pid: Some(4242), stop_fails: true, ..FakeEngine::default() };
    let error = updater.restart_engine(&engine).unwrap_err();
    assert_eq!(error, UpdateError::EngineRestartFailed { cause: "stopping Engine 4242: still running".into() });
    assert_eq!(*engine.calls.borrow(), ["status", "stop 4242"]);
    let record = updater.records().pop().unwrap();
    assert_eq!((record.op, record.outcome), (Op::Engine, Outcome::Failed));
}

#[test]
fn a_revert_that_changes_engined_restarts_engine_too() {
    let world = switched_to_61(Some("engined 60"), Some("engined 61"));
    let updater = world.updater("build-61-abcdef0");
    updater.confirm_healthy().unwrap();
    updater.restart_engine(&running(4242)).unwrap();
    updater.revert(Vec::new()).unwrap();

    let updater = world.updater("build-60-abcdef0");
    assert_eq!(updater.on_launch().unwrap(), Launch::Pending);
    updater.confirm_healthy().unwrap();
    let engine = running(5151);
    assert_eq!(updater.restart_engine(&engine).unwrap(), EngineRestart::Restarted);
    assert_eq!(*engine.calls.borrow(), ["status", "stop 5151", "start"]);
}
