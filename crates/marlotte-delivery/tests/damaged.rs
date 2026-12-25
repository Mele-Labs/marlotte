//! What the start and the watchdog run, in every state an update can leave, when the store in use is damaged, gone, empty
//! or cannot be read. The app's keeper puts that right from its own copies, and it only runs once these have answered.

mod common;

use std::collections::BTreeMap;
use std::fs;
use std::os::unix::fs::PermissionsExt;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU32, Ordering};
use std::time::{Duration, SystemTime};

use common::{AcceptAll, FakeDisk, World};
use marlotte_delivery::{helper, Parts};
use rusqlite::Connection;
use serde_json::{json, Value};

const OLD: &str = "local-9-abcdef0";
const NEW: &str = "local-10-abcdef0";

struct Mac<'a>(&'a World);

impl helper::Host for Mac<'_> {
    fn parts(&self) -> Parts {
        let world = self.0;
        Parts { http: Box::new(world.net.clone()), disk: Box::new(FakeDisk(1 << 40)), verify: Box::new(AcceptAll), relaunch: Box::new(world.launches.clone()), older: Box::new(world.older.clone()) }
    }

    fn running(&self, _pid: u32) -> bool {
        false
    }

    fn sleep(&self, _time: Duration) {}
}

fn run_as(world: &World, build: &str, args: &[&str]) -> Result<Value, String> {
    let mut all: Vec<String> = args.iter().map(ToString::to_string).collect();
    all.extend(["--data".into(), world.data().display().to_string()]);
    let mut out = Vec::new();
    world.launches.0.borrow_mut().relaunched.clear();
    helper::run(&all, world.app(), build, &Mac(world), &mut &b"go\n"[..], &mut out)?;
    Ok(serde_json::from_str(String::from_utf8(out).unwrap().lines().last().unwrap()).unwrap())
}

fn run(world: &World, args: &[&str]) -> Value {
    run_as(world, &world.installed(), args).unwrap_or_else(|error| panic!("{args:?}: {error}"))
}

fn live(world: &World) -> PathBuf {
    world.data().join("Fleet/fleet.sqlite")
}

fn store(world: &World) -> Connection {
    Connection::open(live(world)).unwrap()
}

fn pages(path: &Path) -> Vec<String> {
    let conn = Connection::open(path).unwrap();
    let mut read = conn.prepare("SELECT page FROM page_version ORDER BY page").unwrap();
    let pages = read.query_map([], |row| row.get(0)).unwrap().collect::<Result<_, _>>().unwrap();
    pages
}

fn record(world: &World) -> PathBuf {
    world.data().join("Updates/engine.json")
}

/// The app writes down the Engine it has just started.
fn engine_started(world: &World) {
    static NEXT: AtomicU32 = AtomicU32::new(1);
    fs::create_dir_all(world.data().join("Updates")).unwrap();
    fs::write(record(world), json!({ "pid": NEXT.fetch_add(1, Ordering::Relaxed) }).to_string()).unwrap();
}

#[derive(Debug, Clone, Copy, PartialEq)]
enum State {
    /// Never updated.
    Fresh,
    /// Installed, and not opened yet.
    Placed,
    /// Opened once, and never confirmed.
    Opened,
    /// An update that is confirmed, with the data brought up to date.
    Updated,
    /// An update that never started and was put back. It had brought the data up to date.
    PutBack,
    /// Gone back, with the data. Opened and confirmed.
    WentBack,
    /// Gone back, with the data. The older build opened once and started no Engine.
    WayBackOpened,
    /// The same, and it started one.
    WayBackRan,
    /// That way back failed and the newer build is in its place again, and has not opened yet. No Engine was started.
    Return,
    /// The same, and an Engine was.
    ReturnRan,
}

use State::{Fresh, Opened, Placed, PutBack, Return, ReturnRan, Updated, WayBackOpened, WayBackRan, WentBack};
const ALL: [State; 10] = [Fresh, Placed, Opened, Updated, PutBack, WentBack, WayBackOpened, WayBackRan, Return, ReturnRan];

fn world(state: State) -> World {
    let world = World::new(OLD);
    world.older.refuses.set(true);
    world.offer_local(10);
    fs::create_dir_all(world.data().join("Fleet")).unwrap();
    store(&world).execute_batch("PRAGMA journal_mode = WAL; CREATE TABLE page_version (ship, page, revision); PRAGMA user_version = 9; INSERT INTO page_version VALUES ('cafe', 'a', 1);").unwrap();
    engine_started(&world);
    if state == Fresh {
        return world;
    }
    run(&world, &["apply", "--app-pid", "42", "--tag", NEW]);
    if state == Placed {
        return world;
    }
    assert_eq!(run(&world, &["launch"])["launch"], "pending");
    if state == Opened {
        return world;
    }
    engine_started(&world);
    store(&world).execute_batch("PRAGMA user_version = 11; INSERT INTO page_version VALUES ('cafe', 'b', 1);").unwrap();
    if state == PutBack {
        assert_eq!(run(&world, &["launch"])["launch"], "rolledBack");
        return world;
    }
    run(&world, &["confirm"]);
    if state == Updated {
        return world;
    }
    let agreed = run(&world, &["count"])["state"].as_str().unwrap().to_string();
    run(&world, &["back", "--app-pid", "42", "--agreed", &agreed]);
    assert_eq!(run(&world, &["launch"])["launch"], "pending");
    if [WentBack, WayBackRan, ReturnRan].contains(&state) {
        engine_started(&world);
    }
    if state == WentBack {
        run(&world, &["confirm"]);
    }
    if [Return, ReturnRan].contains(&state) {
        assert_eq!(run(&world, &["rollback"])["rolledBack"], Value::Null, "only the one that is put back is asked");
        assert!(run_as(&world, NEW, &["rollback", "--app", &world.app().display().to_string()]).unwrap()["rolledBack"].is_string());
        assert_eq!(world.installed(), NEW);
    }
    world
}

#[derive(Debug, Clone, Copy, PartialEq)]
enum Harm {
    Damaged,
    /// Its first page is whole, so that its schema can be read, and a later one is not.
    Inside,
    Gone,
    /// With its folder.
    AllGone,
    Empty,
    Unreadable,
}

const HARMS: [Harm; 6] = [Harm::Damaged, Harm::Inside, Harm::Gone, Harm::AllGone, Harm::Empty, Harm::Unreadable];

fn harm(world: &World, harm: Harm) {
    let live = live(world);
    // As the last program that had it open leaves it.
    store(world).query_row("PRAGMA wal_checkpoint(TRUNCATE)", [], |_| Ok(())).unwrap();
    for end in ["-wal", "-shm"] {
        let _ = fs::remove_file(format!("{}{end}", live.display()));
    }
    match harm {
        Harm::Damaged => {
            fs::write(&live, "no store at all").unwrap();
            fs::write(format!("{}-wal", live.display()), "nor a log").unwrap();
        }
        Harm::Inside => {
            let mut bytes = fs::read(&live).unwrap();
            bytes[4096..].fill(0xff);
            fs::write(&live, bytes).unwrap();
        }
        Harm::Gone => fs::remove_file(&live).unwrap(),
        Harm::AllGone => fs::remove_dir_all(live.parent().unwrap()).unwrap(),
        Harm::Empty => fs::write(&live, "").unwrap(),
        Harm::Unreadable => fs::set_permissions(&live, fs::Permissions::from_mode(0o000)).unwrap(),
    }
}

/// Every store in the updater's copies and in what it set aside, to the byte.
fn copies(world: &World) -> BTreeMap<PathBuf, Vec<u8>> {
    let mut found = BTreeMap::new();
    for (dir, file) in [("snapshots", "Fleet/fleet.sqlite"), ("kept", "fleet.sqlite")] {
        for entry in fs::read_dir(world.data().join("Updates").join(dir)).into_iter().flatten() {
            let entry = entry.unwrap().path();
            // Cut short, and never counted as a copy.
            if entry.to_string_lossy().ends_with(".partial") {
                continue;
            }
            let path = entry.join(file);
            found.insert(path.clone(), fs::read(&path).unwrap());
        }
    }
    found
}

/// Opens the app as desktop/installed.cjs does, until it goes on to its keeper. Returns what `status` says then.
fn start(world: &World, what: &str) -> Value {
    for _ in 0..4 {
        let build = world.installed();
        let ask = |args: &[&str]| run_as(world, &build, args).unwrap_or_else(|error| panic!("{what}: {args:?} of {build}: {error}"));
        let ahead = ask(&["ahead"])["ahead"].clone();
        let launch = ask(&["launch"])["launch"].clone();
        if ahead == "clear" {
            assert!(launch == "normal" || launch == "pending", "{what}: {launch}");
            let status = ask(&["status"]);
            if launch == "pending" {
                ask(&["ahead"]);
            }
            return status;
        }
    }
    panic!("{what}: the start never gets past the updater")
}

#[test]
fn whatever_the_store_is_like_every_start_gets_to_the_keeper() {
    for state in ALL {
        for with in HARMS {
            let what = format!("{state:?}, {with:?}");
            let world = world(state);
            let had = copies(&world);
            harm(&world, with);
            let status = start(&world, &what);
            // Only the one that nobody wrote in is put right here.
            let taken_back = matches!(state, WayBackOpened | Return) && with != Harm::Unreadable;
            if taken_back {
                assert_eq!(pages(&live(&world)), ["a", "b"], "{what}");
                assert_eq!(status["aside"], Value::Null, "{what}");
            } else {
                assert!(with != Harm::Gone || !live(&world).exists(), "{what}: nothing makes a store of its own");
                assert!(with != Harm::Damaged || fs::read(live(&world)).unwrap() == b"no store at all", "{what}: it is left for the keeper");
                // Never updated, or back on the newest build with none kept, there is nothing that data could go back to.
                let newest = matches!(state, WayBackOpened | WayBackRan | Return | ReturnRan);
                let tells = state == Fresh || newest || with == Harm::Inside;
                assert_eq!(status["dataGoesBack"].is_null(), !tells, "{what}: {}", status["dataGoesBack"]);
                assert_eq!(status["aside"].is_string(), newest, "{what}");
            }
            let now = copies(&world);
            for (path, bytes) in &had {
                assert!(now.get(path) == Some(bytes), "{what}: {} changed", path.display());
            }
            assert_eq!(now.len(), had.len(), "{what}: nothing damaged is among the copies");
            // Its window is up, or it is put back once more.
            run(&world, &["confirm"]);
            assert_eq!(run(&world, &["ahead"])["ahead"], "clear", "{what}");
        }
    }
}

#[test]
fn the_watchdog_puts_a_build_back_whatever_the_store_is_like() {
    for state in [Placed, Opened, WayBackOpened, WayBackRan] {
        for with in HARMS {
            let what = format!("{state:?}, {with:?}");
            let world = world(state);
            harm(&world, with);
            let (failed, back) = if matches!(state, Placed | Opened) { (NEW, OLD) } else { (OLD, NEW) };
            assert_eq!(world.installed(), failed);
            let said = run_as(&world, back, &["rollback", "--app", &world.app().display().to_string()]).unwrap_or_else(|error| panic!("{what}: {error}"));
            assert!(said["rolledBack"].is_string(), "{what}");
            assert_eq!(world.installed(), back, "{what}");
            // Kept for its Engine, as long as nobody can tell whether the data still needs it.
            assert!(with == Harm::Inside || back == NEW || world.dir.path().join("Applications/.Marlotte-updates/previous/Marlotte.app").exists(), "{what}");
            start(&world, &what);
        }
    }
}

#[test]
fn damaged_data_nobody_wrote_in_makes_way_and_is_kept() {
    for (with, left) in [(Harm::Damaged, vec!["fleet.sqlite", "fleet.sqlite-wal"]), (Harm::Empty, vec!["fleet.sqlite"]), (Harm::Gone, vec![])] {
        let world = world(Return);
        harm(&world, with);
        assert_eq!(run(&world, &["ahead"])["ahead"], "return");
        run(&world, &["launch"]);
        let aside = world.data().join("Set aside");
        let mut found: Vec<String> = fs::read_dir(&aside).into_iter().flatten().flat_map(|entry| fs::read_dir(entry.unwrap().path()).unwrap()).map(|file| file.unwrap().file_name().into_string().unwrap()).filter(|file| !file.ends_with("-shm")).collect();
        found.sort();
        assert_eq!(found, left, "{with:?}");
        assert!(!world.data().join("Updates/incoming.sqlite").exists());
        assert_eq!(pages(&live(&world)), ["a", "b"]);
    }
}

#[test]
fn data_set_aside_that_is_damaged_itself_replaces_nothing_and_stops_no_start() {
    for with in [None, Some(Harm::Damaged), Some(Harm::Gone)] {
        let world = world(Return);
        for path in copies(&world).into_keys().filter(|path| path.parent().unwrap().parent().unwrap().ends_with("kept")) {
            fs::write(path, "damaged too").unwrap();
        }
        let was = fs::read(live(&world)).unwrap();
        if let Some(with) = with {
            harm(&world, with);
        }
        start(&world, &format!("{with:?}"));
        if with.is_none() {
            assert_eq!(fs::read(live(&world)).unwrap(), was);
        }
        assert!(!live(&world).exists() || fs::read(live(&world)).unwrap() != b"damaged too");
    }
}

#[test]
fn an_update_is_not_installed_over_data_that_is_gone_or_damaged_and_costs_no_good_copy() {
    for with in [Harm::Damaged, Harm::Inside, Harm::Gone, Harm::Empty] {
        let world = world(PutBack);
        world.offer_local(11);
        let had = copies(&world);
        harm(&world, with);
        for _ in 0..6 {
            assert!(run_as(&world, OLD, &["apply", "--app-pid", "42", "--tag", "local-11-abcdef0"]).is_err(), "{with:?}");
        }
        assert_eq!((world.installed().as_str(), copies(&world) == had), (OLD, true), "{with:?}");
    }
}

#[test]
fn once_the_data_is_right_again_the_status_can_tell() {
    let world = world(Updated);
    let whole = fs::read(copies(&world).keys().next().unwrap()).unwrap();
    assert_eq!(run(&world, &["status"])["dataGoesBack"], json!(true));
    harm(&world, Harm::Damaged);
    assert_eq!(run(&world, &["status"])["dataGoesBack"], Value::Null);
    fs::remove_file(format!("{}-wal", live(&world).display())).unwrap();
    fs::write(live(&world), whole).unwrap();
    assert_eq!(run(&world, &["status"])["dataGoesBack"], json!(false));
}

#[test]
fn only_the_very_record_that_was_there_says_that_no_engine_was_started() {
    type Then = fn(&World);
    let cases: [(&str, Then); 4] = [
        // The clock was ahead as the data was set aside, and has been put right since.
        ("a clock that was put back", |world| {
            engine_started(world);
            fs::File::options().write(true).open(record(world)).unwrap().set_modified(SystemTime::UNIX_EPOCH).unwrap();
        }),
        // The app removes the record just before it starts an Engine.
        ("an Engine that could not be written down", |world| fs::remove_file(record(world)).unwrap()),
        ("a build from before this", |world| {
            let state = world.data().join("Updates/state.json");
            let mut now: Value = serde_json::from_slice(&fs::read(&state).unwrap()).unwrap();
            assert!(now["aside"]["aside"].as_object_mut().unwrap().remove("engine").unwrap().is_string());
            fs::write(state, now.to_string()).unwrap();
        }),
        ("neither has a record", |world| {
            fs::remove_file(record(world)).unwrap();
            let state = world.data().join("Updates/state.json");
            let mut now: Value = serde_json::from_slice(&fs::read(&state).unwrap()).unwrap();
            now["aside"]["aside"]["engine"] = Value::Null;
            fs::write(state, now.to_string()).unwrap();
        }),
    ];
    for (what, then) in cases {
        let world = world(Return);
        then(&world);
        harm(&world, Harm::Damaged);
        let status = start(&world, what);
        assert_eq!(fs::read(live(&world)).unwrap(), b"no store at all", "{what}");
        assert!(status["aside"].is_string(), "{what}");
    }
}

#[test]
fn an_update_is_refused_while_the_data_is_gone_and_goes_on_before_there_was_any() {
    for state in [Fresh, Updated, WentBack] {
        for with in [Harm::Gone, Harm::AllGone, Harm::Empty] {
            let world = world(state);
            world.offer_local(13);
            let (build, had) = (world.installed(), copies(&world));
            harm(&world, with);
            let mut out = Vec::new();
            let args = ["apply", "--app-pid", "42", "--tag", "local-13-abcdef0", "--data"].map(String::from).into_iter().chain([world.data().display().to_string()]).collect::<Vec<_>>();
            assert!(helper::run(&args, world.app(), &build, &Mac(&world), &mut &b"go\n"[..], &mut out).is_err());
            let said = String::from_utf8(out).unwrap();
            assert!(!said.contains("\"ready\""), "{state:?}, {with:?}: the app is not asked to quit for it: {said}");
            assert_eq!((world.installed(), copies(&world) == had), (build, true), "{state:?}, {with:?}");
            assert_eq!(serde_json::from_str::<Value>(said.lines().last().unwrap()).unwrap()["kind"], "dataGone", "{state:?}, {with:?}");
        }
    }
    let new = World::new(OLD);
    new.offer_local(10);
    run(&new, &["apply", "--app-pid", "42", "--tag", NEW]);
    assert_eq!(new.installed(), NEW);
}
