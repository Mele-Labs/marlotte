//! Going back when the newer build upgraded the data, on a real store in a temp dir. What a kill or a full disk leaves is
//! tested in `src/kill.rs`.

mod common;

use std::fs;

use common::{FakeEngine, World};
use marlotte_delivery::{Channel, GoingBack, Launch, Since, UpdateError, Written};
use rusqlite::Connection;

const STORE: &str = "Fleet/fleet.sqlite";
const ONE_PAGE: Written = Written { pages: 1, voyages: 0, messages: 0, reports: 0, decisions: 0, rules: 0, more: false };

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

/// As [`updated_with_rollback`], with an Engine that cannot take the data back, so the copy from before goes in whole.
fn updated(schema: u32) -> World {
    let world = updated_with_rollback(schema);
    world.older.refuses.set(true);
    world
}

/// 60 wrote Page `a` at schema 9. 61 is installed and healthy, and moved the store to `schema`.
fn updated_with_rollback(schema: u32) -> World {
    let mut world = World::new("build-60-abcdef0");
    fs::create_dir_all(world.data().join("Fleet")).unwrap();
    store(&world).execute_batch("PRAGMA journal_mode = WAL; CREATE TABLE page_version (ship, page, revision); PRAGMA user_version = 9;").unwrap();
    write_page(&world, "a");
    update(&mut world, "build-60-abcdef0", "build-61-abcdef0");
    store(&world).pragma_update(None, "user_version", schema).unwrap();
    world
}

fn healthy(world: &World, build: &str) {
    assert_eq!(world.updater(build).on_launch().unwrap(), Launch::Pending);
    world.updater(build).confirm_healthy().unwrap();
}

/// What `build` says going back would leave.
fn since(world: &World, build: &str) -> Since {
    world.updater(build).going_back().unwrap().since.expect("the data has to go back")
}

fn schema(world: &World) -> u32 {
    store(world).pragma_query_value(None, "user_version", |row| row.get(0)).unwrap()
}

/// Installs `to` over `from`.
fn update(world: &mut World, from: &str, to: &str) {
    world.publish(to, &["nightly"]);
    let updater = world.updater(from);
    let build = updater.check(Channel::Nightly).unwrap().offer().unwrap().clone();
    let staged = updater.stage(&updater.download(&build, &mut |_, _| {}).unwrap()).unwrap();
    updater.switch(&staged, Vec::new()).unwrap();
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
    assert_eq!(updater.going_back().unwrap().since, None);
    updater.revert(Vec::new()).unwrap();
    assert_eq!((world.installed().as_str(), pages(&world)), ("build-60-abcdef0", vec!["a".into(), "b".into()]));
}

#[test]
fn going_back_over_an_upgrade_needs_agreement_to_what_was_written_since() {
    let world = updated(11);
    healthy(&world, "build-61-abcdef0");
    write_page(&world, "b");
    let updater = world.updater("build-61-abcdef0");
    let one = since(&world, "build-61-abcdef0");
    assert_eq!(one.written, ONE_PAGE);
    assert_eq!(updater.revert(Vec::new()), Err(UpdateError::WrittenSince(one.clone())), "never without asking");

    // More was written after the person read the count.
    write_page(&world, "c");
    let (engine, two) = (running(), since(&world, "build-61-abcdef0"));
    assert_eq!(two.written, Written { pages: 2, ..ONE_PAGE });
    assert_eq!(updater.revert_with_data(Vec::new(), &engine, &one.state), Err(UpdateError::WrittenSince(two.clone())));
    assert!(engine.calls.borrow().is_empty(), "nothing was stopped");
    assert_eq!(world.installed(), "build-61-abcdef0");

    updater.revert_with_data(Vec::new(), &engine, &two.state).unwrap();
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
    world.updater("build-61-abcdef0").revert_with_data(Vec::new(), &running(), &since(&world, "build-61-abcdef0").state).unwrap();
    healthy(&world, "build-60-abcdef0");
    write_page(&world, "z");
    let updater = world.updater("build-60-abcdef0");
    let kept = updater.kept_data().remove(0);
    let beside = updater.written_beside(&kept).unwrap();
    assert_eq!(beside.written, ONE_PAGE);
    let engine = running();
    assert!(updater.bring_back(&kept, &engine, &beside.state).is_err(), "60 cannot open it");
    assert_eq!(pages(&world), ["a", "z"]);

    store(&world).pragma_update(None, "user_version", 11).unwrap();
    let beside = updater.written_beside(&kept).unwrap();
    updater.bring_back(&kept, &engine, &beside.state).unwrap();
    assert_eq!(pages(&world), ["a", "b"]);
    assert_eq!(engine.calls.borrow().last().unwrap(), "start");
    assert_eq!(updater.kept_data().len(), 2, "what 60 wrote is kept as well");
    assert!(updater.bring_back("../snapshots", &engine, &beside.state).is_err());
}

#[test]
fn a_build_that_upgraded_the_data_and_never_started_leaves_a_way_back() {
    let world = updated(11);
    let failed = world.updater("build-61-abcdef0");
    failed.on_launch().unwrap();
    assert!(matches!(failed.on_launch().unwrap(), Launch::RolledBack(_)));
    let updater = world.updater("build-60-abcdef0");
    assert_eq!(updater.on_launch().unwrap(), Launch::Normal);
    let since = since(&world, "build-60-abcdef0");
    assert!(since.written.is_empty());
    updater.return_data(&running(), &since.state).unwrap();
    assert_eq!(schema(&world), 9);
    assert_eq!(updater.going_back().unwrap(), GoingBack { build: None, since: None });
}

#[test]
fn when_the_build_gone_back_to_never_starts_the_newer_one_has_its_data_again() {
    let world = updated(11);
    healthy(&world, "build-61-abcdef0");
    write_page(&world, "b");
    world.updater("build-61-abcdef0").revert_with_data(Vec::new(), &running(), &since(&world, "build-61-abcdef0").state).unwrap();
    let failed = world.updater("build-60-abcdef0");
    failed.on_launch().unwrap();
    assert!(matches!(failed.on_launch().unwrap(), Launch::RolledBack(_)));
    let updater = world.updater("build-61-abcdef0");
    assert_eq!(updater.on_launch().unwrap(), Launch::Normal);
    assert_eq!(updater.aside(), None);
    assert_eq!(updater.going_back().unwrap(), GoingBack { build: None, since: None }, "61 can open what it has");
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
    let result = world.updater("build-61-abcdef0").revert_with_data(Vec::new(), &engine, &since(&world, "build-61-abcdef0").state);
    assert!(result.unwrap_err().cause().contains("still running"));
    assert_eq!(*engine.calls.borrow(), ["status"]);
    assert_eq!((world.installed().as_str(), pages(&world)), ("build-61-abcdef0", vec!["a".into()]));
}

// What the independent review of 24b7e112 found. Each of these failed there.

#[test]
fn more_edits_to_the_same_page_are_asked_about_again() {
    let world = updated(11);
    healthy(&world, "build-61-abcdef0");
    write_page(&world, "b");
    let asked = since(&world, "build-61-abcdef0");
    for revision in 2..50 {
        store(&world).execute("INSERT INTO page_version VALUES ('cafe', 'b', ?1)", [revision]).unwrap();
    }
    let now = since(&world, "build-61-abcdef0");
    assert_eq!(asked.written, now.written, "the counts alone cannot tell");
    let result = world.updater("build-61-abcdef0").revert_with_data(Vec::new(), &running(), &asked.state);
    assert_eq!(result, Err(UpdateError::WrittenSince(now)));
    assert_eq!((world.installed().as_str(), schema(&world)), ("build-61-abcdef0", 11));
}

#[test]
fn more_of_what_is_only_told_as_more_is_asked_about_again() {
    let world = updated(11);
    healthy(&world, "build-61-abcdef0");
    store(&world).execute_batch("CREATE TABLE settings (key, value); INSERT INTO settings VALUES ('x', 'y');").unwrap();
    let asked = since(&world, "build-61-abcdef0");
    assert!(asked.written.more);
    for key in 0..50 {
        store(&world).execute("INSERT INTO settings VALUES (?1, 'y')", [key]).unwrap();
    }
    assert!(world.updater("build-61-abcdef0").revert_with_data(Vec::new(), &running(), &asked.state).is_err());
    assert_eq!(world.installed(), "build-61-abcdef0");
}

#[test]
fn settings_and_pictures_stay_when_the_store_goes_back() {
    let world = updated(11);
    healthy(&world, "build-61-abcdef0");
    fs::create_dir_all(world.data().join("Fleet/reports/1")).unwrap();
    fs::write(world.data().join("Fleet/reports/1/screenshot.png"), "new").unwrap();
    fs::write(world.data().join("settings.json"), "changed").unwrap();
    let since = since(&world, "build-61-abcdef0");
    assert!(since.written.is_empty(), "and so there is nothing to tell");
    world.updater("build-61-abcdef0").revert_with_data(Vec::new(), &running(), &since.state).unwrap();
    healthy(&world, "build-60-abcdef0");
    assert_eq!(schema(&world), 9);
    assert_eq!(fs::read_to_string(world.data().join("settings.json")).unwrap(), "changed");
    assert_eq!(fs::read_to_string(world.data().join("Fleet/reports/1/screenshot.png")).unwrap(), "new");
}

/// An Engine that is started by something else as soon as it is stopped.
struct Restarted<'a>(&'a World, std::cell::RefCell<Option<fs::File>>);

impl marlotte_delivery::Engine for Restarted<'_> {
    fn pid(&self) -> Result<u32, String> {
        Ok(7)
    }

    fn stop(&self, _pid: u32) -> Result<(), String> {
        let lock = fs::File::create(self.0.data().join("Fleet/fleet.lock")).unwrap();
        lock.try_lock().unwrap();
        *self.1.borrow_mut() = Some(lock);
        Ok(())
    }

    fn start(&self) -> Result<marlotte_delivery::EngineStart, String> {
        Ok(marlotte_delivery::EngineStart::Running)
    }
}

#[test]
fn an_exchange_that_failed_does_nothing_later() {
    let world = updated(11);
    healthy(&world, "build-61-abcdef0");
    write_page(&world, "b");
    world.updater("build-61-abcdef0").revert_with_data(Vec::new(), &running(), &since(&world, "build-61-abcdef0").state).unwrap();
    healthy(&world, "build-60-abcdef0");
    store(&world).pragma_update(None, "user_version", 11).unwrap();
    let updater = world.updater("build-60-abcdef0");
    let kept = updater.kept_data().remove(0);
    let beside = updater.written_beside(&kept).unwrap();
    let engine = Restarted(&world, Default::default());
    assert!(updater.bring_back(&kept, &engine, &beside.state).unwrap_err().cause().contains("still running"));
    write_page(&world, "later");
    drop(engine);
    for _ in 0..2 {
        assert_eq!(updater.on_launch().unwrap(), Launch::Normal);
        assert_eq!((pages(&world), updater.kept_data()), (vec!["a".into(), "later".into()], vec![kept.clone()]));
    }
}

#[test]
fn an_update_after_a_failed_one_still_leads_back_to_data_the_older_build_opens() {
    let mut world = updated(11);
    let failed = world.updater("build-61-abcdef0");
    failed.on_launch().unwrap();
    assert!(matches!(failed.on_launch().unwrap(), Launch::RolledBack(_)));
    // 60 cannot open the data now, and the person takes 62 at once.
    update(&mut world, "build-60-abcdef0", "build-62-abcdef0");
    healthy(&world, "build-62-abcdef0");
    write_page(&world, "n");
    let updater = world.updater("build-62-abcdef0");
    let since = since(&world, "build-62-abcdef0");
    assert_eq!(since.written, ONE_PAGE);
    assert_eq!(updater.revert(Vec::new()), Err(UpdateError::WrittenSince(since.clone())));
    updater.revert_with_data(Vec::new(), &running(), &since.state).unwrap();
    assert_eq!((world.installed().as_str(), schema(&world), pages(&world)), ("build-60-abcdef0", 9, vec!["a".into()]));
}

#[test]
fn a_build_that_failed_long_ago_takes_no_data_back_when_it_is_opened_again() {
    let world = updated(11);
    healthy(&world, "build-61-abcdef0");
    write_page(&world, "b");
    world.updater("build-61-abcdef0").revert_with_data(Vec::new(), &running(), &since(&world, "build-61-abcdef0").state).unwrap();
    healthy(&world, "build-60-abcdef0");
    write_page(&world, "weeks");
    assert_eq!(world.updater("build-61-abcdef0").on_launch().unwrap(), Launch::Normal);
    assert_eq!(pages(&world), ["a", "weeks"]);
}

#[test]
fn what_was_written_before_a_failed_way_back_is_the_persons_to_decide() {
    let world = updated(11);
    healthy(&world, "build-61-abcdef0");
    write_page(&world, "b");
    world.updater("build-61-abcdef0").revert_with_data(Vec::new(), &running(), &since(&world, "build-61-abcdef0").state).unwrap();
    // 60 wrote something, and never confirmed it started.
    write_page(&world, "z");
    let failed = world.updater("build-60-abcdef0");
    failed.on_launch().unwrap();
    assert!(matches!(failed.on_launch().unwrap(), Launch::RolledBack(_)));
    let updater = world.updater("build-61-abcdef0");
    assert_eq!(updater.on_launch().unwrap(), Launch::Normal);
    assert_eq!(pages(&world), ["a", "z"]);
    let aside = updater.aside().expect("the app says so");
    assert_eq!(updater.kept_data(), std::slice::from_ref(&aside));
    updater.dismiss_recovery().unwrap();
    assert_eq!(world.updater("build-61-abcdef0").aside(), Some(aside), "whatever is dismissed");
}

// What the recheck of 7cca1f7d found, and the Engine's own rollback.

#[test]
fn the_engine_takes_the_data_back_with_everything_the_older_build_can_hold() {
    let world = updated_with_rollback(11);
    healthy(&world, "build-61-abcdef0");
    write_page(&world, "b");
    store(&world).execute_batch("CREATE TABLE ship_decision (ship, decision, revision); CREATE TABLE ship_rule (ship, rule, revision); CREATE TABLE ship_look (look); INSERT INTO ship_decision VALUES ('cafe', 'd', 1), ('cafe', 'd', 2);").unwrap();
    let since = since(&world, "build-61-abcdef0");
    assert_eq!((since.written, since.copied.clone()), (Written { decisions: 1, ..Written::default() }, None), "only what 60 has no place for");
    assert!(world.older.ran.borrow().iter().all(|engined| *engined == world.app().join(marlotte_delivery::BUNDLED_ENGINED)));
    assert_eq!(pages(&world), ["a", "b"], "counting changes nothing");
    world.updater("build-61-abcdef0").revert_with_data(Vec::new(), &running(), &since.state).unwrap();
    healthy(&world, "build-60-abcdef0");
    assert_eq!((world.installed().as_str(), schema(&world), pages(&world)), ("build-60-abcdef0", 9, vec!["a".into(), "b".into()]));
    assert_eq!(world.updater("build-60-abcdef0").kept_data().len(), 1);
    assert!(!world.data().join("Updates/older").exists());
}

#[test]
fn what_the_person_agreed_to_is_not_swapped_for_the_whole_copy() {
    let world = updated_with_rollback(11);
    healthy(&world, "build-61-abcdef0");
    write_page(&world, "b");
    let agreed = since(&world, "build-61-abcdef0");
    world.older.refuses.set(true);
    let result = world.updater("build-61-abcdef0").revert_with_data(Vec::new(), &running(), &agreed.state);
    let Err(UpdateError::WrittenSince(now)) = result else { panic!("{result:?}") };
    assert_eq!(now.written, ONE_PAGE, "they are told of the Page that would go");
    assert!(now.copied.is_some());
    assert_eq!((world.installed().as_str(), pages(&world)), ("build-61-abcdef0", vec!["a".into(), "b".into()]));
}

#[test]
fn after_a_failed_update_the_failed_builds_engine_takes_the_data_back() {
    let world = updated_with_rollback(11);
    let failed = world.updater("build-61-abcdef0");
    failed.on_launch().unwrap();
    write_page(&world, "b");
    assert!(matches!(failed.on_launch().unwrap(), Launch::RolledBack(_)));
    let updater = world.updater("build-60-abcdef0");
    assert_eq!(updater.on_launch().unwrap(), Launch::Normal);
    assert_eq!(updater.previous_build(), None, "61 is kept for its Engine, not to go back to");
    let since = since(&world, "build-60-abcdef0");
    assert_eq!((since.written, since.copied), (Written::default(), None));
    let kept = world.dir.path().join("Applications/.Marlotte-updates/previous/Marlotte.app");
    assert_eq!(fs::read_to_string(kept.join("Contents/Resources/which")).unwrap(), "build-61-abcdef0");
    updater.return_data(&running(), &since.state).unwrap();
    assert!(world.older.ran.borrow().iter().all(|engined| *engined == kept.join(marlotte_delivery::BUNDLED_ENGINED)));
    assert!(!kept.exists(), "and gone once it is done");
    assert_eq!((schema(&world), pages(&world)), (9, vec!["a".into(), "b".into()]));
}

#[test]
fn data_that_is_not_there_itself_is_refused_before_anyone_is_asked() {
    use std::os::unix::fs::symlink;
    let refused = |world: &World, why: &str| {
        let updater = world.updater("build-61-abcdef0");
        for error in [updater.going_back().map(drop), updater.revert(Vec::new()), updater.revert_with_data(Vec::new(), &running(), "any")] {
            let cause = error.unwrap_err().cause();
            assert!(cause.contains(why), "{cause}");
        }
        assert_eq!((world.installed().as_str(), pages(world)), ("build-61-abcdef0", vec!["a".into()]));
    };
    let world = updated_with_rollback(11);
    healthy(&world, "build-61-abcdef0");
    let (store, real) = (world.data().join(STORE), world.data().join("Fleet/real.sqlite"));
    fs::rename(&store, &real).unwrap();
    symlink("real.sqlite", &store).unwrap();
    refused(&world, "is a link");
    fs::remove_file(&store).unwrap();
    // As the Engine's own rollback leaves it when it is stopped.
    fs::hard_link(&real, &store).unwrap();
    refused(&world, "stopped halfway");
    assert!(world.updater("build-61-abcdef0").on_launch().unwrap_err().cause().contains("Run the same marlotte-fleetd rollback again"));
    fs::remove_file(&real).unwrap();
    let (updates, away) = (world.data().join("Updates"), world.dir.path().join("away"));
    fs::rename(&updates, &away).unwrap();
    symlink(&away, &updates).unwrap();
    refused(&world, "is a link");
}
