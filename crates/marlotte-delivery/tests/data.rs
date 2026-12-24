//! Going back when the newer build upgraded the data, on a real store in a temp dir.

mod common;

use std::fs;

use common::{FakeEngine, World};
use marlotte_delivery::{Channel, Launch, UpdateError, Written};
use rusqlite::Connection;

const STORE: &str = "Fleet/fleet.sqlite";
const ONE_PAGE: Written = Written { pages: 1, voyages: 0, messages: 0, reports: 0, more: false };

fn store(world: &World) -> Connection {
    Connection::open(world.data().join(STORE)).unwrap()
}

fn write_page(world: &World, page: &str) {
    store(world).execute("INSERT INTO page_version VALUES ('cafe', ?1, 1)", [page]).unwrap();
}

fn pages(world: &World) -> Vec<String> {
    let conn = store(world);
    let mut read = conn.prepare("SELECT page FROM page_version ORDER BY page").unwrap();
    let pages = read.query_map([], |row| row.get(0)).unwrap().collect::<Result<_, _>>().unwrap();
    pages
}

/// 60 wrote Page `a` at schema 9. 61 is installed and healthy, and moved the store to `schema`.
fn updated(schema: u32) -> World {
    let mut world = World::new("build-60-abcdef0");
    fs::create_dir_all(world.data().join("Fleet")).unwrap();
    store(&world).execute_batch("PRAGMA journal_mode = WAL; CREATE TABLE page_version (ship, page, revision); PRAGMA user_version = 9;").unwrap();
    write_page(&world, "a");
    world.publish("build-61-abcdef0", &["nightly"]);
    let updater = world.updater("build-60-abcdef0");
    let build = updater.check(Channel::Nightly).unwrap().offer().unwrap().clone();
    let staged = updater.stage(&updater.download(&build, &mut |_, _| {}).unwrap()).unwrap();
    updater.switch(&staged, Vec::new()).unwrap();
    store(&world).pragma_update(None, "user_version", schema).unwrap();
    world
}

fn healthy(world: &World, build: &str) {
    assert_eq!(world.updater(build).on_launch().unwrap(), Launch::Pending);
    world.updater(build).confirm_healthy().unwrap();
}

fn running() -> FakeEngine {
    FakeEngine { pid: Some(7), ..FakeEngine::default() }
}

#[test]
fn going_back_on_the_same_schema_keeps_everything_written() {
    let world = updated(9);
    healthy(&world, "build-61-abcdef0");
    write_page(&world, "b");
    let updater = world.updater("build-61-abcdef0");
    assert_eq!(updater.going_back().unwrap().written, None);
    updater.revert(Vec::new()).unwrap();
    assert_eq!((world.installed().as_str(), pages(&world)), ("build-60-abcdef0", vec!["a".into(), "b".into()]));
}

#[test]
fn going_back_over_an_upgrade_needs_agreement_to_what_was_written_since() {
    let world = updated(11);
    healthy(&world, "build-61-abcdef0");
    write_page(&world, "b");
    let updater = world.updater("build-61-abcdef0");
    assert_eq!(updater.going_back().unwrap().written, Some(ONE_PAGE));
    assert_eq!(updater.revert(Vec::new()), Err(UpdateError::WrittenSince(ONE_PAGE)), "never without asking");

    // More was written after the person read the count.
    write_page(&world, "c");
    let (engine, two) = (running(), Written { pages: 2, ..ONE_PAGE });
    assert_eq!(updater.revert_with_data(Vec::new(), &engine, ONE_PAGE), Err(UpdateError::WrittenSince(two)));
    assert!(engine.calls.borrow().is_empty(), "nothing was stopped");
    assert_eq!(world.installed(), "build-61-abcdef0");

    updater.revert_with_data(Vec::new(), &engine, two).unwrap();
    assert_eq!(*engine.calls.borrow(), ["status", "stop 7"], "60 starts its own");
    assert_eq!((world.installed().as_str(), pages(&world)), ("build-60-abcdef0", vec!["a".into()]));
    healthy(&world, "build-60-abcdef0");
    assert_eq!(world.updater("build-60-abcdef0").kept_data().len(), 1);
}

#[test]
fn the_newer_data_can_be_returned_to_once_a_build_can_open_it() {
    let world = updated(11);
    healthy(&world, "build-61-abcdef0");
    write_page(&world, "b");
    world.updater("build-61-abcdef0").revert_with_data(Vec::new(), &running(), ONE_PAGE).unwrap();
    healthy(&world, "build-60-abcdef0");
    write_page(&world, "z");
    let updater = world.updater("build-60-abcdef0");
    let kept = updater.kept_data().remove(0);
    let beside = updater.written_beside(&kept).unwrap();
    assert_eq!(beside, ONE_PAGE);
    let engine = running();
    assert!(updater.bring_back(&kept, &engine, beside).is_err(), "60 cannot open it");
    assert_eq!(pages(&world), ["a", "z"]);

    store(&world).pragma_update(None, "user_version", 11).unwrap();
    updater.bring_back(&kept, &engine, beside).unwrap();
    assert_eq!(pages(&world), ["a", "b"]);
    assert_eq!(engine.calls.borrow().last().unwrap(), "start");
    assert_eq!(updater.kept_data().len(), 2, "what 60 wrote is kept as well");
    assert!(updater.bring_back("../snapshots", &engine, beside).is_err());
}

#[test]
fn a_build_that_upgraded_the_data_and_never_started_leaves_a_way_back() {
    let world = updated(11);
    let failed = world.updater("build-61-abcdef0");
    failed.on_launch().unwrap();
    assert!(matches!(failed.on_launch().unwrap(), Launch::RolledBack(_)));
    let updater = world.updater("build-60-abcdef0");
    assert_eq!(updater.on_launch().unwrap(), Launch::Normal);
    let written = updater.going_back().unwrap().written.expect("60 cannot open the data as it is");
    assert!(written.is_empty());
    updater.return_data(&running(), written).unwrap();
    assert_eq!(store(&world).pragma_query_value(None, "user_version", |row| row.get::<_, u32>(0)).unwrap(), 9);
    assert_eq!(updater.going_back().unwrap().written, None);
}

#[test]
fn when_the_build_gone_back_to_never_starts_the_newer_one_has_its_data_again() {
    let world = updated(11);
    healthy(&world, "build-61-abcdef0");
    write_page(&world, "b");
    world.updater("build-61-abcdef0").revert_with_data(Vec::new(), &running(), ONE_PAGE).unwrap();
    let failed = world.updater("build-60-abcdef0");
    failed.on_launch().unwrap();
    assert!(matches!(failed.on_launch().unwrap(), Launch::RolledBack(_)));
    assert_eq!(world.updater("build-61-abcdef0").on_launch().unwrap(), Launch::Normal);
    assert_eq!((world.installed().as_str(), pages(&world)), ("build-61-abcdef0", vec!["a".into(), "b".into()]));
}

#[test]
fn an_engine_that_does_not_stop_keeps_the_build_and_the_data() {
    let world = updated(11);
    healthy(&world, "build-61-abcdef0");
    // It answers nobody, and still has the store open.
    let lock = fs::File::create(world.data().join("Fleet/fleet.lock")).unwrap();
    lock.try_lock().unwrap();
    let engine = FakeEngine::default();
    let result = world.updater("build-61-abcdef0").revert_with_data(Vec::new(), &engine, Written::default());
    assert!(result.unwrap_err().cause().contains("still running"));
    assert_eq!(*engine.calls.borrow(), ["status"]);
    assert_eq!((world.installed().as_str(), pages(&world)), ("build-61-abcdef0", vec!["a".into()]));
}
