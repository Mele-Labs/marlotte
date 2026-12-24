//! The updater killed after every step it takes on disk, and run with every amount of space that is too little. The kill
//! is a real one, of a process of its own, so nothing is undone on the way out.

use std::cell::Cell;
use std::fs;
use std::path::Path;
use std::process::{Command, Stdio};

use rusqlite::Connection;

use crate::common::{Dir, FakeEngine, World};
use crate::{Channel, Launch, Updater};

thread_local!(static LEFT: Cell<Option<u32>> = const { Cell::new(None) });

/// Has this process end after `steps` more, or not.
pub(crate) fn after(steps: Option<u32>) {
    LEFT.set(steps);
}

/// Ends this process, if it was told to end after this many steps.
pub(crate) fn step() {
    let Some(left) = LEFT.get() else { return };
    LEFT.set(Some(left - 1));
    if left == 1 {
        let _ = Command::new("/bin/kill").args(["-9", &std::process::id().to_string()]).status();
        loop {
            std::thread::park();
        }
    }
}

const B60: &str = "build-60-abcdef0";
const B61: &str = "build-61-abcdef0";
const STORE: &str = "Fleet/fleet.sqlite";

fn store(world: &World) -> Connection {
    Connection::open(world.data().join(STORE)).unwrap()
}

fn write(world: &World, page: &str) {
    store(world).execute("INSERT INTO page_version VALUES ('cafe', ?1, 1)", [page]).unwrap();
}

/// A decision, which only 61 has a place for.
fn decide(world: &World, decision: &str) {
    store(world).execute("INSERT INTO ship_decision VALUES ('cafe', ?1, 1)", [decision]).unwrap();
}

/// The Pages in a store, and the decisions.
fn pages_in(path: &Path) -> Vec<String> {
    let conn = Connection::open(path).unwrap();
    let decides: bool = conn.query_row("SELECT count(*) FROM sqlite_schema WHERE name = 'ship_decision'", [], |row| row.get(0)).unwrap();
    let decisions = if decides { "UNION ALL SELECT decision FROM ship_decision" } else { "" };
    let mut read = conn.prepare(&format!("SELECT page FROM page_version {decisions} ORDER BY 1")).unwrap();
    let pages = read.query_map([], |row| row.get(0)).unwrap().collect::<Result<_, _>>().unwrap();
    pages
}

fn schema(world: &World) -> u32 {
    store(world).pragma_query_value(None, "user_version", |row| row.get(0)).unwrap()
}

/// The installed build's Engine starts. It upgrades an earlier store and refuses a later one, as the real one does.
fn engine_starts(world: &World) {
    assert!(world.data().join(STORE).exists(), "it would make an empty home");
    let opens = if world.installed() == B60 { 9 } else { 11 };
    if schema(world) < opens {
        store(world).execute_batch("CREATE TABLE IF NOT EXISTS ship_decision (ship, decision, revision)").unwrap();
        store(world).pragma_update(None, "user_version", opens).unwrap();
    }
}

fn healthy(world: &World, build: &str) {
    assert_eq!(world.updater(build).on_launch().unwrap(), Launch::Pending);
    engine_starts(world);
    world.updater(build).confirm_healthy().unwrap();
}

fn state(updater: &Updater) -> String {
    updater.going_back().unwrap().since.unwrap().state
}

fn switch(world: &World) -> Result<(), crate::UpdateError> {
    let updater = world.updater(B60);
    let build = updater.check(Channel::Nightly)?.offer().unwrap().clone();
    let staged = updater.stage(&updater.download(&build, &mut |_, _| {})?)?;
    updater.switch(&staged, Vec::new())
}

#[derive(Debug, Clone, Copy, PartialEq)]
enum Doing {
    /// 60 with Page `a` installs 61.
    Switch,
    /// 61 upgraded the data, and wrote `b` and the decision `d`. It goes back.
    Back,
    /// 60, gone back to, confirms it started.
    Confirm,
    /// 60, gone back to, never did, and 61 is put back and opens.
    BackAgain,
    /// 60, gone back to, was never even opened, and the watchdog puts 61 back.
    NeverOpened,
    /// 61 failed after it upgraded the data, and 60 returns to its own.
    Return,
    /// 61 has what 60 wrote, `z`, and brings back its own.
    BringBack,
}

const ALL: [Doing; 7] = [Doing::Switch, Doing::Back, Doing::Confirm, Doing::BackAgain, Doing::NeverOpened, Doing::Return, Doing::BringBack];

/// The world just before. With `whole`, the Engine cannot take data back, so the copy from before goes in whole.
fn before(doing: Doing, whole: bool, dir: Dir) -> World {
    let mut world = World::new_in(dir, B60);
    world.older.refuses.set(whole);
    fs::create_dir_all(world.data().join("Fleet")).unwrap();
    store(&world).execute_batch("PRAGMA journal_mode = WAL; CREATE TABLE page_version (ship, page, revision); PRAGMA user_version = 9;").unwrap();
    write(&world, "a");
    world.publish(B61, &["nightly"]);
    if doing == Doing::Switch {
        return world;
    }
    switch(&world).unwrap();
    if doing == Doing::Return {
        assert_eq!(world.updater(B61).on_launch().unwrap(), Launch::Pending);
        engine_starts(&world);
        assert!(matches!(world.updater(B61).on_launch().unwrap(), Launch::RolledBack(_)));
        assert_eq!(world.updater(B60).on_launch().unwrap(), Launch::Normal);
        return world;
    }
    healthy(&world, B61);
    write(&world, "b");
    decide(&world, "d");
    if doing == Doing::Back {
        return world;
    }
    let updater = world.updater(B61);
    updater.revert_with_data(Vec::new(), &FakeEngine::default(), &state(&updater)).unwrap();
    if doing == Doing::NeverOpened {
        return world;
    }
    assert_eq!(world.updater(B60).on_launch().unwrap(), Launch::Pending);
    if doing == Doing::BringBack {
        write(&world, "z");
        assert!(matches!(world.updater(B60).on_launch().unwrap(), Launch::RolledBack(_)));
        assert_eq!(world.updater(B61).on_launch().unwrap(), Launch::Normal);
        engine_starts(&world);
    }
    world
}

fn act(doing: Doing, world: &World) -> Result<(), crate::UpdateError> {
    let engine = FakeEngine::default();
    match doing {
        Doing::Switch => switch(world),
        Doing::Back => {
            let updater = world.updater(B61);
            updater.revert_with_data(Vec::new(), &engine, &updater.going_back()?.since.unwrap().state)
        }
        Doing::Confirm => world.updater(B60).confirm_healthy(),
        Doing::BackAgain => {
            world.updater(B60).on_launch()?;
            world.updater(B61).on_launch().map(drop)
        }
        Doing::NeverOpened => {
            world.updater(B61).roll_back_unconfirmed()?.expect("it puts 61 back");
            world.updater(B61).on_launch().map(drop)
        }
        Doing::Return => {
            let updater = world.updater(B60);
            updater.return_data(&engine, &updater.going_back()?.since.unwrap().state)
        }
        Doing::BringBack => {
            let updater = world.updater(B61);
            let kept = updater.aside().unwrap();
            updater.bring_back(&kept, &engine, &updater.written_beside(&kept)?.state)
        }
    }
}

/// Opens Marlotte until it stays open, and checks that every Page is in use, or said to be aside, or in data that this
/// build says it cannot open. `crew` was written after what was cut short.
fn opened(doing: Doing, world: &World, crew: bool, what: &str) {
    let launch = |world: &World| {
        for _ in 0..3 {
            let updater = world.updater(&world.installed());
            if !matches!(updater.on_launch().unwrap_or_else(|error| panic!("{what}: {error}")), Launch::RolledBack(_)) {
                return updater;
            }
        }
        panic!("{what}: it never stays open")
    };
    let updater = launch(world);
    let live = pages_in(&world.data().join(STORE));
    let kept: Vec<Vec<String>> = updater.kept_data().iter().map(|name| pages_in(&world.data().join("Updates/kept").join(name).join("fleet.sqlite"))).collect();
    let say = format!("{what}: {} has {live:?} at {}, kept {kept:?}", world.installed(), schema(world));
    assert!(live.contains(&"a".to_string()), "{say}");
    assert!(!crew || live.contains(&"crew".to_string()) || kept.iter().flatten().any(|page| page == "crew"), "{say}");
    for mine in ["b", "d"] {
        if doing != Doing::Switch && doing != Doing::Return && !live.contains(&mine.to_string()) {
            assert!(kept.iter().flatten().any(|page| page == mine), "{say}");
            assert!(world.installed() == B60 || updater.aside().is_some(), "61 has lost its data and does not say so. {say}");
        }
    }
    assert!(!world.data().join("Updates/launch-pending.json").exists() || world.installed() != B61 || doing == Doing::Switch, "{say}");
    if world.installed() == B60 && schema(world) > 9 {
        let back = updater.going_back().unwrap();
        assert!(back.since.is_some(), "60 cannot open its data and does not say so. {say}");
    }
    assert!(!world.data().join("Updates/incoming.sqlite").exists() && !world.data().join("Updates/exchange.json").exists(), "{say}");

    // Nothing is left that acts later.
    engine_starts(world);
    updater.confirm_healthy().unwrap();
    write(world, "later");
    let settled = (world.installed(), pages_in(&world.data().join(STORE)), updater.kept_data());
    for _ in 0..2 {
        launch(world);
        assert_eq!((world.installed(), pages_in(&world.data().join(STORE)), updater.kept_data()), settled, "{say}");
    }
}

/// The process that is killed. It does nothing unless a test below starts it.
#[test]
fn child() {
    let Ok(asked) = std::env::var("MARLOTTE_KILL") else { return };
    let mut asked = asked.splitn(4, ' ');
    let mut next = || asked.next().unwrap();
    let (doing, whole, steps, dir) = (ALL[next().parse::<usize>().unwrap()], next() == "true", next().parse().unwrap(), next().to_string());
    let world = before(doing, whole, Dir::Given(dir.into()));
    LEFT.set(Some(steps));
    act(doing, &world).unwrap();
    LEFT.set(None);
}

fn killed_everywhere(doing: Doing) {
    for whole in [false, true] {
        // The others take the same steps either way.
        if !whole || !matches!(doing, Doing::Switch | Doing::Confirm | Doing::BringBack) {
            killed(doing, whole);
        }
    }
}

fn killed(doing: Doing, whole: bool) {
    let index = ALL.iter().position(|each| *each == doing).unwrap();
    for steps in 1.. {
        assert!(steps < 60, "it never ends");
        let mut ended = false;
        // The app opens next, or the Engine does and the crew writes, or only the Engine.
        for (engine_first, crew) in [(false, false), (true, false), (true, true)] {
            let dir = tempfile::tempdir().unwrap();
            let status = Command::new(std::env::current_exe().unwrap())
                .args(["--exact", "kill::child"])
                .env("MARLOTTE_KILL", format!("{index} {whole} {steps} {}", dir.path().display()))
                .stdout(Stdio::null())
                .status()
                .unwrap();
            assert!(status.success() || std::os::unix::process::ExitStatusExt::signal(&status) == Some(9), "{doing:?} {steps}: {status}");
            ended = status.success();
            let world = World::at(Dir::Given(dir.path().to_path_buf()));
            world.older.refuses.set(whole);
            if engine_first {
                engine_starts(&world);
            }
            let refused = world.installed() == B60 && schema(&world) > 9;
            if crew && !refused {
                write(&world, "crew");
            }
            opened(doing, &world, crew && !refused, &format!("{doing:?}, whole {whole}, killed after step {steps}, Engine first {engine_first}, crew {crew}"));
        }
        if ended {
            eprintln!("{doing:?} was killed after each of {} steps", steps - 1);
            assert!(steps > 2, "there was nothing to kill");
            return;
        }
    }
}

#[test]
fn an_update_killed_anywhere() {
    killed_everywhere(Doing::Switch);
}

#[test]
fn going_back_killed_anywhere() {
    killed_everywhere(Doing::Back);
}

#[test]
fn confirming_killed_anywhere() {
    killed_everywhere(Doing::Confirm);
}

#[test]
fn a_failed_way_back_killed_anywhere() {
    killed_everywhere(Doing::BackAgain);
}

#[test]
fn a_watchdog_putting_the_newer_build_back_killed_anywhere() {
    killed_everywhere(Doing::NeverOpened);
}

#[test]
fn returning_data_killed_anywhere() {
    killed_everywhere(Doing::Return);
}

#[test]
fn bringing_data_back_killed_anywhere() {
    killed_everywhere(Doing::BringBack);
}

/// A small disk of its own, gone with this.
struct SmallDisk(tempfile::TempDir);

impl SmallDisk {
    fn new() -> Self {
        let disk = Self(tempfile::tempdir().unwrap());
        let image = disk.0.path().join("small.dmg");
        hdiutil(&["create", "-quiet", "-size", "20m", "-fs", "APFS", "-volname", "small", &image.to_string_lossy()]);
        hdiutil(&["attach", "-quiet", "-nobrowse", "-noverify", "-mountpoint", &disk.root().to_string_lossy(), &image.to_string_lossy()]);
        disk
    }

    fn root(&self) -> std::path::PathBuf {
        self.0.path().join("disk")
    }
}

impl Drop for SmallDisk {
    fn drop(&mut self) {
        let _ = Command::new("hdiutil").args(["detach", "-quiet", "-force"]).arg(self.root()).status();
    }
}

fn hdiutil(args: &[&str]) {
    assert!(Command::new("hdiutil").args(args).status().unwrap().success(), "hdiutil {args:?}");
}

/// Fills the disk that `path` is on, all but `room` bytes.
fn fill(path: &Path, room: usize) {
    use std::io::Write;
    let held = path.with_extension("held");
    let mut file = fs::File::create(&held).unwrap();
    file.write_all(&vec![1; room]).and_then(|()| file.sync_all()).unwrap();
    let mut file = fs::File::create(path).unwrap();
    for size in [1 << 20, 1 << 16, 1 << 12] {
        for _ in 0..32 {
            if file.write_all(&vec![1; size]).is_err() {
                break;
            }
        }
        let _ = file.sync_all();
    }
    fs::remove_file(held).unwrap();
}

#[test]
#[ignore = "makes a small disk and fills it 56 times, about 100 seconds"]
fn a_full_disk_stops_everything_with_nothing_lost() {
    let disk = SmallDisk::new();
    for doing in ALL {
        let (mut failed, mut done) = (0, 0);
        for room in [0, 128, 256, 512, 768, 1024, 1280, 4096].map(|kilobytes| kilobytes * 1024) {
            let root = disk.root().join("world");
            let world = before(doing, false, Dir::Given(root.clone()));
            // Pages enough that a copy of them does not fit in what is left on any small disk.
            store(&world).execute_batch("CREATE TABLE IF NOT EXISTS filler (words); INSERT INTO filler VALUES (hex(zeroblob(100000)));").unwrap();
            let filler = disk.root().join("filler");
            fill(&filler, room);
            match act(doing, &world) {
                Ok(()) => done += 1,
                Err(_) => failed += 1,
            }
            let what = format!("{doing:?} with {room} bytes free");
            // Opened while it is still full, it may refuse, and must not make anything worse.
            let _ = world.updater(&world.installed()).on_launch();
            fs::remove_file(&filler).unwrap();
            opened(doing, &world, false, &what);
            fs::remove_dir_all(&root).unwrap();
        }
        eprintln!("{doing:?}: {failed} failed, {done} done");
        assert!(done > 0, "{doing:?} never had room");
        assert!(failed > 0 || doing == Doing::Confirm, "{doing:?} was never short of room");
    }
}
