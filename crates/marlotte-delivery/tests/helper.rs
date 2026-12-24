//! The updater as the desktop app runs it.

mod common;

use std::cell::Cell;
use std::fs;
use std::time::Duration;

use common::{AcceptAll, FakeDisk, World};
use marlotte_delivery::{helper, Change, Parts};
use rusqlite::Connection;
use serde_json::{json, Value};

/// The app quits after `quits_after` looks, or never.
struct Mac<'a> {
    world: &'a World,
    quits_after: Option<u32>,
    looks: Cell<u32>,
}

impl helper::Host for Mac<'_> {
    fn parts(&self) -> Parts {
        Parts { http: Box::new(self.world.net.clone()), disk: Box::new(FakeDisk(1 << 40)), verify: Box::new(AcceptAll), relaunch: Box::new(self.world.launches.clone()), older: Box::new(self.world.older.clone()) }
    }

    fn running(&self, pid: u32) -> bool {
        assert_eq!(pid, 42);
        assert!(self.world.launches.0.borrow().relaunched.is_empty(), "nothing opens while the app may be there");
        self.looks.set(self.looks.get() + 1);
        self.quits_after.is_none_or(|after| self.looks.get() <= after)
    }

    fn sleep(&self, _time: Duration) {}
}

/// Runs `args` for the installed build, with `typed` on standard input.
fn run_on(world: &World, quits_after: Option<u32>, typed: &str, args: &[&str]) -> (Result<(), String>, Vec<Value>) {
    let mac = Mac { world, quits_after, looks: Cell::new(0) };
    let mut all: Vec<String> = args.iter().map(ToString::to_string).collect();
    all.extend(["--data".into(), world.data().display().to_string()]);
    let mut out = Vec::new();
    let result = helper::run(&all, world.app(), &world.installed(), &mac, &mut typed.as_bytes(), &mut out);
    (result, String::from_utf8(out).unwrap().lines().map(|line| serde_json::from_str(line).unwrap()).collect())
}

fn run(world: &World, args: &[&str]) -> Value {
    let (result, mut said) = run_on(world, Some(3), "go\n", args);
    result.unwrap();
    said.pop().unwrap()
}

const APPLY: [&str; 5] = ["apply", "--app-pid", "42", "--tag", "local-10-abcdef0"];

fn world() -> World {
    let world = World::new("local-9-abcdef0");
    world.offer_local(10);
    world
}

fn updated() -> World {
    let world = world();
    run(&world, &APPLY);
    *world.launches.0.borrow_mut() = Default::default();
    assert_eq!(run(&world, &["launch"])["launch"], "pending");
    run(&world, &["confirm"]);
    world
}

#[test]
fn an_update_waits_for_the_app_to_quit_and_opens_the_new_build() {
    let world = world();
    let status = run(&world, &["status"]);
    assert_eq!((&status["label"], &status["offer"]["label"], &status["previous"]), (&json!("Build 9"), &json!("Build 10"), &Value::Null));
    assert_eq!(run(&world, &APPLY), json!({ "ready": true }));
    assert_eq!(world.installed(), "local-10-abcdef0");
    assert_eq!(world.launches.0.borrow().relaunched, [world.app()]);
}

#[test]
fn the_app_the_person_is_in_stays_in_front() {
    for (typed, behind) in [("go\n", false), ("go behind\n", true)] {
        let world = world();
        run_on(&world, Some(1), typed, &APPLY).0.unwrap();
        assert_eq!(world.launches.0.borrow().relaunched, [world.app()]);
        assert_eq!(world.launches.0.borrow().behind, behind);
    }
    // The same when the new build could not be put in place, and this one opens again.
    let world = world();
    fs::create_dir_all(world.data().join("Fleet")).unwrap();
    fs::write(world.data().join("Fleet/fleet.sqlite"), "damaged").unwrap();
    run_on(&world, Some(1), "go behind\n", &APPLY).0.unwrap_err();
    assert!(world.launches.0.borrow().behind && world.launches.0.borrow().relaunched.len() == 1);
}

#[test]
fn an_update_that_is_not_told_to_go_changes_nothing() {
    for (quits_after, typed) in [(Some(0), ""), (Some(0), "stop\n"), (Some(0), "go on\n"), (None, "go\n")] {
        let world = world();
        let (result, said) = run_on(&world, quits_after, typed, &APPLY);
        assert!(result.unwrap_err().contains("nothing was changed"));
        assert!(said.contains(&json!({ "ready": true })));
        assert_eq!(world.installed(), "local-9-abcdef0");
        assert!(world.launches.0.borrow().relaunched.is_empty());
        assert!(world.updater("local-9-abcdef0").snapshots().is_empty());
    }
}

#[test]
fn an_app_that_could_not_be_replaced_opens_again() {
    let world = world();
    fs::create_dir_all(world.data().join("Fleet")).unwrap();
    fs::write(world.data().join("Fleet/fleet.sqlite"), "damaged").unwrap();
    let (result, _) = run_on(&world, Some(1), "go\n", &APPLY);
    assert!(result.unwrap_err().contains("could not be copied"));
    assert_eq!(world.installed(), "local-9-abcdef0");
    assert_eq!(world.launches.0.borrow().relaunched, [world.app()]);
}

#[test]
fn going_back_is_one_step_when_nothing_would_be_left_behind() {
    let world = updated();
    let status = run(&world, &["status"]);
    assert_eq!((&status["previous"]["label"], &status["dataGoesBack"]), (&json!("Build 9"), &json!(false)));
    assert_eq!(run(&world, &["count"]), json!({ "written": null, "state": null, "copied": null }));
    run(&world, &["back", "--app-pid", "42"]);
    assert_eq!(world.installed(), "local-9-abcdef0");
    *world.launches.0.borrow_mut() = Default::default();
    run(&world, &["launch"]);
    run(&world, &["confirm"]);
    let (none, said) = run_on(&world, Some(0), "go\n", &["back", "--app-pid", "42"]);
    assert_eq!(none.unwrap_err(), "no previous build is kept");
    assert_eq!(said, [json!({ "error": "no previous build is kept", "kind": "noEarlier" })]);
}

#[test]
fn going_back_over_an_upgrade_asks_with_numbers_first_while_the_app_is_open() {
    let world = world();
    world.older.refuses.set(true);
    fs::create_dir_all(world.data().join("Fleet")).unwrap();
    let store = || Connection::open(world.data().join("Fleet/fleet.sqlite")).unwrap();
    store().execute_batch("CREATE TABLE page_version (ship, page, revision); PRAGMA user_version = 9;").unwrap();
    run(&world, &APPLY);
    *world.launches.0.borrow_mut() = Default::default();
    run(&world, &["launch"]);
    run(&world, &["confirm"]);
    store().execute_batch("PRAGMA user_version = 11; INSERT INTO page_version VALUES ('cafe', 'a', 1), ('cafe', 'b', 1);").unwrap();

    let (result, said) = run_on(&world, Some(0), "go\n", &["back", "--app-pid", "42"]);
    assert!(result.is_err());
    assert_eq!(said.len(), 1, "it was never ready");
    assert_eq!(said[0]["kind"], "writtenSince");
    let written = said[0]["written"].clone();
    assert_eq!(written, json!({ "pages": 2, "voyages": 0, "messages": 0, "reports": 0, "decisions": 0, "rules": 0, "more": false }));
    let count = run(&world, &["count"]);
    assert_eq!((&count["written"], &count["state"], &count["copied"]), (&written, &said[0]["state"], &said[0]["copied"]));
    assert!(count["copied"].as_str().unwrap().ends_with('Z'), "it says that the older copy goes in whole");
    assert_eq!(run(&world, &["status"])["dataGoesBack"], true);
    run(&world, &["back", "--app-pid", "42", "--agreed", said[0]["state"].as_str().unwrap()]);
    assert_eq!(world.installed(), "local-9-abcdef0");
    assert_eq!(store().pragma_query_value(None, "user_version", |row| row.get::<_, u32>(0)).unwrap(), 9);
    let status = run(&world, &["status"]);
    assert_eq!(status["kept"].as_array().unwrap().len(), 1);
    assert_eq!((&status["kept"][0]["back"], status["kept"][0]["at"].as_str().unwrap().len()), (&json!(false), 20));
}

#[test]
fn what_it_does_not_know_is_refused() {
    let world = world();
    for args in [&["remove"][..], &["status", "--force", "1"], &["status", "--channel", "weekly"], &["apply", "--tag", "local-10-abcdef0"], &["apply", "--app-pid", "0", "--tag", "x"], &["apply", "--app-pid", "42", "--tag", "local-11-abcdef0"]] {
        assert!(run_on(&world, Some(0), "go\n", args).0.is_err(), "{args:?}");
    }
    assert!(helper::run(&["status".into(), "--data".into(), "here".into()], world.app(), "x", &Mac { world: &world, quits_after: None, looks: Cell::new(0) }, &mut &b""[..], &mut Vec::new()).is_err());
    assert_eq!(world.installed(), "local-9-abcdef0");
}

#[test]
fn what_is_new_in_a_build_is_what_the_running_one_was_not_made_with() {
    let world = world();
    let change = |commit: &str, subject: &str| Change { commit: commit.into(), subject: subject.into() };
    // The oldest is on both, and the newest came in with a merge that put it beside work the running build has.
    let had = [change("c2", "Keep the sidebar's width"), change("c1", "Open a Page")];
    for (number, changes) in [(10, vec![change("c3", "Name each reviewer")]), (11, vec![change("c4", "Copy a link"), change("c3", "Name each reviewer")])] {
        let mut manifest = world.offer_local(number);
        manifest.changes = changes.into_iter().chain(had.clone()).collect();
        let offer = world.data().join("Updates/offers").join(&manifest.build).join("manifest.json");
        assert!(offer.is_file());
        fs::write(offer, serde_json::to_vec(&manifest).unwrap()).unwrap();
    }
    let new = |status: &Value| -> Vec<Value> { status["builds"].as_array().unwrap().iter().map(|build| json!([build["label"], build["changes"]])).collect() };
    let all = json!(["Copy a link", "Name each reviewer", "Keep the sidebar's width", "Open a Page"]);
    assert_eq!(new(&run(&world, &["status"]))[0], json!(["Build 11", all]), "the running build has no list");
    fs::write(world.app().join("Contents/Resources/changes.json"), serde_json::to_vec(&had).unwrap()).unwrap();
    let status = run(&world, &["status"]);
    assert_eq!(new(&status), [json!(["Build 11", ["Copy a link", "Name each reviewer"]]), json!(["Build 10", ["Name each reviewer"]])]);
    assert_eq!(status["offer"], status["builds"][0]);
}

#[test]
fn a_build_that_did_not_start_is_in_the_history_and_is_told_until_it_is_dismissed() {
    let world = world();
    run(&world, &APPLY);
    assert_eq!(run(&world, &["launch"])["launch"], "pending");
    run(&world, &["launch"]);
    assert_eq!(world.installed(), "local-9-abcdef0");
    let status = run(&world, &["status"]);
    assert_eq!((&status["recovery"], &status["restored"]), (&json!("Build 10 didn't start"), &json!("Build 9")));
    assert_eq!((&status["failed"], &status["unseen"], &status["builds"]), (&json!("Build 10"), &json!(true), &json!([])), "it is not offered again");
    run(&world, &["seen"]);
    run(&world, &["launch"]);
    let status = run(&world, &["status"]);
    assert_eq!((&status["recovery"], &status["unseen"]), (&json!("Build 10 didn't start"), &json!(false)), "shown once, and still told");
    let history: Vec<Value> = status["history"].as_array().unwrap().iter().map(|entry| json!([entry["op"], entry["label"], entry["outcome"]])).collect();
    assert_eq!(history, [json!(["recovered", "Build 9", "ok"]), json!(["failed", "Build 10", "failed"]), json!(["install", "Build 10", "ok"])]);
    assert_eq!(run(&world, &["dismiss"]), json!({ "dismissed": true }));
    let status = run(&world, &["status"]);
    assert_eq!((&status["recovery"], &status["history"][1]["label"]), (&Value::Null, &json!("Build 10")));
}

#[test]
fn a_launch_says_first_what_it_has_to_do_and_leaves_opening_the_build_to_the_app() {
    let world = world();
    let ahead = || run(&world, &["ahead"])["ahead"].clone();
    assert_eq!(ahead(), "clear");
    run(&world, &APPLY);
    assert_eq!(ahead(), "clear");
    assert_eq!(run(&world, &["launch"])["launch"], "pending", "asking first is not a start");
    assert_eq!((ahead(), ahead()), (json!("back"), json!("back")));
    let held = world.updater("local-10-abcdef0");
    let marker = fs::read(world.data().join("Updates/launch-pending.json")).unwrap();
    let settling = fs::File::open(world.data().join("Updates/settling.lock")).unwrap();
    settling.lock().unwrap();
    assert_eq!(ahead(), "busy");
    drop((settling, held));
    assert_eq!(fs::read(world.data().join("Updates/launch-pending.json")).unwrap(), marker);
    *world.launches.0.borrow_mut() = Default::default();
    let said = run(&world, &["launch"]);
    assert_eq!((&said["launch"], &said["message"]), (&json!("rolledBack"), &json!("Build 10 didn't start")));
    assert_eq!(world.installed(), "local-9-abcdef0");
    assert!(world.launches.0.borrow().relaunched.is_empty(), "the app still has its folder");
    assert_eq!(ahead(), "clear");
}

#[test]
fn only_a_checked_build_offers_itself() {
    let world = World::new("local-9-abcdef0");
    let from = world.data().parent().unwrap().join("made");
    fs::create_dir_all(&from).unwrap();
    let mut manifest = World::new("local-8-abcdef0").offer_local(9);
    fs::write(from.join(&manifest.zip), "zip").unwrap();
    // Said of itself, and not what the app was signed with.
    let mut typed = manifest.clone();
    typed.checked.as_mut().unwrap().commands = vec!["true".into()];
    let offer = |manifest: &marlotte_delivery::Manifest| {
        fs::write(from.join("manifest.json"), serde_json::to_vec(manifest).unwrap()).unwrap();
        run_on(&world, None, "", &["offer", "--from", from.to_str().unwrap()]).0
    };
    assert!(offer(&typed).unwrap_err().contains("was not made with the checks"));
    let checked = manifest.checked.take();
    assert!(offer(&manifest).unwrap_err().contains("was not made with the checks"));
    manifest.checked = checked;
    let other = World::new("local-8-abcdef0").offer_local(10);
    assert!(offer(&other).unwrap_err().contains("local-10-abcdef0 is in"));
    assert!(!world.data().join("Updates/offers/local-9-abcdef0").exists() && !world.data().join("Updates/offers/local-10-abcdef0").exists());
    offer(&manifest).unwrap();
    assert!(world.data().join("Updates/offers/local-9-abcdef0/manifest.json").is_file());
}

#[test]
fn a_second_helper_is_refused_while_one_gets_ready() {
    let world = updated();
    world.offer_local(11);
    let first = world.updater("local-10-abcdef0");
    let held = first.begin().unwrap();
    for args in [&["apply", "--app-pid", "42", "--tag", "local-11-abcdef0"][..], &["back", "--app-pid", "42"]] {
        let (result, said) = run_on(&world, Some(0), "go\n", args);
        assert_eq!(result.unwrap_err(), "another update is under way; nothing was changed");
        assert_eq!(said.len(), 1, "it was never ready");
    }
    // The app itself still opens meanwhile, and says what there is.
    assert_eq!(run(&world, &["launch"])["launch"], "normal");
    assert_eq!(run(&world, &["status"])["previous"]["label"], "Build 9");
    drop(held);
    run(&world, &["back", "--app-pid", "42"]);
    assert_eq!(world.installed(), "local-9-abcdef0");
}

#[test]
fn data_left_aside_by_a_failed_way_back_is_said_until_it_is_back() {
    let world = world();
    fs::create_dir_all(world.data().join("Fleet")).unwrap();
    let store = || Connection::open(world.data().join("Fleet/fleet.sqlite")).unwrap();
    store().execute_batch("CREATE TABLE page_version (ship, page, revision); PRAGMA user_version = 9;").unwrap();
    run(&world, &APPLY);
    *world.launches.0.borrow_mut() = Default::default();
    run(&world, &["launch"]);
    run(&world, &["confirm"]);
    store().execute_batch("PRAGMA user_version = 11; CREATE TABLE ship_decision (ship, decision, revision); INSERT INTO ship_decision VALUES ('cafe', 'd', 1);").unwrap();
    let state = run(&world, &["count"])["state"].as_str().unwrap().to_string();
    run(&world, &["back", "--app-pid", "42", "--agreed", &state]);
    // The older Engine changes the data only by starting, and the older build never confirms.
    run(&world, &["launch"]);
    store().execute_batch("CREATE TABLE crew_alias (session)").unwrap();
    assert_eq!(run(&world, &["ahead"])["ahead"], "return");
    assert_eq!(run(&world, &["launch"])["launch"], "rolledBack");
    assert_eq!(world.installed(), "local-10-abcdef0");
    assert_eq!(run(&world, &["ahead"])["ahead"], "clear", "what was written since keeps it aside, however often it opens");

    let said = run(&world, &["launch"]);
    assert_eq!((&said["launch"], &said["message"]), (&json!("normal"), &json!("Build 9 didn't start")));
    let aside = said["aside"].as_str().expect("the newer data is named").to_string();
    run(&world, &["dismiss"]);
    let said = run(&world, &["launch"]);
    assert_eq!((&said["message"], &said["aside"]), (&Value::Null, &json!(aside)));
    let status = run(&world, &["status"]);
    assert_eq!((&status["aside"], &status["kept"][0]["name"]), (&json!(aside), &json!(aside)));

    let state = run(&world, &["count", "--name", &aside])["state"].as_str().unwrap().to_string();
    *world.launches.0.borrow_mut() = Default::default();
    run(&world, &["kept", "--app-pid", "42", "--name", &aside, "--agreed", &state]);
    assert_eq!(run(&world, &["launch"])["aside"], Value::Null);
    assert_eq!(store().query_row("SELECT count(*) FROM ship_decision", [], |row| row.get::<_, u32>(0)).unwrap(), 1);
}
