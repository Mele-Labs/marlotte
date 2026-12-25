//! Going back across a real upgrade, with the Engines of two builds. No Engine but these two is asked anything, and each
//! only runs in a throwaway home.

mod common;

use std::fs;
use std::os::unix::fs::PermissionsExt;
use std::path::{Path, PathBuf};
use std::process::{Command, Output, Stdio};
use std::time::{Duration, Instant};

use common::{AcceptAll, Dir, FakeDisk, FakeEngine, World};
use marlotte_delivery::{Channel, Config, Launch, Parts, StepDown, Updater, Written, BUNDLED_ENGINED};
use rusqlite::Connection;

const B60: &str = "build-60-abcdef0";
const B61: &str = "build-61-abcdef0";

struct Mac(World);

impl Mac {
    fn updater(&self, running: &str) -> Updater {
        let world = &self.0;
        let config = Config { feed: common::FEED.into(), ..Config::new(world.data(), world.app()) };
        let parts = Parts { http: Box::new(world.net.clone()), disk: Box::new(FakeDisk(1 << 40)), verify: Box::new(AcceptAll), relaunch: Box::new(world.launches.clone()), older: Box::new(StepDown) };
        Updater::new(config, running, parts)
    }

    fn home(&self) -> PathBuf {
        self.0.data().join("Fleet")
    }

    fn engine(&self) -> Command {
        let mut command = Command::new(self.0.app().join(BUNDLED_ENGINED));
        command.env_clear().env("HOME", self.0.dir.path()).env("MARLOTTE_FLEET_HOME", self.home());
        command
    }

    /// The installed build's Engine starts, answers its socket, and stops as an app stops it.
    fn runs(&self) -> Output {
        let child = self.engine().stdout(Stdio::piped()).stderr(Stdio::piped()).spawn().unwrap();
        let (socket, since) = (self.home().join("fleet.sock"), Instant::now());
        while std::os::unix::net::UnixStream::connect(&socket).is_err() && since.elapsed() < Duration::from_secs(20) {
            std::thread::sleep(Duration::from_millis(50));
        }
        assert!(Command::new("/bin/kill").args(["-TERM", &child.id().to_string()]).status().unwrap().success());
        let output = child.wait_with_output().unwrap();
        assert!(output.status.success(), "{}", String::from_utf8_lossy(&output.stderr));
        output
    }

    fn store(&self) -> Connection {
        Connection::open(self.home().join("fleet.sqlite")).unwrap()
    }

    fn page(&self, page: &str) {
        let sql = "INSERT INTO page_version (ship, page, revision, content, saved_by, saved_at) VALUES ('cafe', ?1, 1, '{}', 'owner', 1)";
        self.store().execute(sql, [page]).unwrap();
    }

    fn pages(&self) -> Vec<String> {
        let conn = self.store();
        let mut read = conn.prepare("SELECT page FROM page_version ORDER BY page").unwrap();
        let pages = read.query_map([], |row| row.get(0)).unwrap().collect::<Result<_, _>>().unwrap();
        pages
    }

    fn schema(&self) -> u32 {
        self.store().pragma_query_value(None, "user_version", |row| row.get(0)).unwrap()
    }
}

fn put(engined: &str, app: &Path) {
    let engined = std::env::var_os(engined).unwrap_or_else(|| panic!("{engined} names a marlotte-fleetd"));
    fs::create_dir_all(app.join("Contents/MacOS")).unwrap();
    fs::copy(engined, app.join(BUNDLED_ENGINED)).unwrap();
}

/// 60 installed 61, which upgraded the data and wrote the Page `b` and the decision `d`.
fn updated() -> (tempfile::TempDir, Mac) {
    // A short folder, as a socket's path must fit in 104 bytes.
    let dir = tempfile::Builder::new().prefix("me-").tempdir_in("/private/tmp").unwrap();
    let mut mac = Mac(World::new_in(Dir::Given(dir.path().to_path_buf()), B60));
    fs::create_dir_all(mac.home()).unwrap();
    fs::set_permissions(mac.home(), fs::Permissions::from_mode(0o700)).unwrap();
    put("OLDER_ENGINE", &mac.0.app());
    mac.runs();
    mac.page("a");

    mac.0.publish(B61, &["nightly"]);
    let updater = mac.updater(B60);
    let build = updater.check(Channel::Nightly).unwrap().offer().unwrap().clone();
    let staged = updater.stage(&updater.download(&build, &mut |_, _| {}).unwrap()).unwrap();
    put("NEWER_ENGINE", &staged.app);
    updater.switch(&staged, Vec::new()).unwrap();
    let updater = mac.updater(B61);
    assert_eq!(updater.on_launch().unwrap(), Launch::Pending);
    let upgraded = mac.engine().args(["upgrade", "--home"]).arg(mac.home()).output().unwrap();
    assert!(upgraded.status.success(), "{}", String::from_utf8_lossy(&upgraded.stderr));
    mac.runs();
    updater.confirm_healthy().unwrap();
    assert_eq!(mac.schema(), 11);
    mac.page("b");
    mac.store()
        .execute_batch(r#"INSERT INTO ship_decision (ship, decision, revision, content, saved_by, receipt, saved_at) VALUES ('cafe', 'd', 1, '{"decision":"d","revision":1}', 'owner', 'r', 1)"#)
        .unwrap();

    (dir, mac)
}

#[test]
#[ignore = "needs OLDER_ENGINE at schema 9 and NEWER_ENGINE at schema 11, both built with crew_messaging"]
fn the_data_goes_back_through_the_real_engines() {
    let (_dir, mac) = updated();
    let updater = mac.updater(B61);
    let since = updater.going_back().unwrap().since.unwrap();
    assert_eq!((since.written, &since.copied), (Written { decisions: 1, ..Written::default() }, &None), "{:?}", updater.records());
    mac.runs();
    assert_eq!(updater.going_back().unwrap().since.unwrap().state, since.state, "an Engine that only starts and stops changes nothing that was agreed to");
    updater.revert_with_data(Vec::new(), &FakeEngine::default(), &since.state).unwrap();
    assert_eq!((mac.0.installed().as_str(), mac.schema(), mac.pages()), (B60, 9, vec!["a".into(), "b".into()]));

    let updater = mac.updater(B60);
    assert_eq!(updater.on_launch().unwrap(), Launch::Pending);
    mac.runs();
    updater.confirm_healthy().unwrap();
    assert_eq!((mac.schema(), mac.pages(), updater.kept_data().len()), (9, vec!["a".into(), "b".into()], 1));
}

/// 60, gone back to, starts its Engine and never opens a window. That Engine lives on, as Engines do.
#[test]
#[ignore = "needs OLDER_ENGINE at schema 9 and NEWER_ENGINE at schema 11, both built with crew_messaging"]
fn a_real_engine_that_a_failed_way_back_left_is_stopped() {
    let (_dir, mac) = updated();
    let updater = mac.updater(B61);
    let since = updater.going_back().unwrap().since.unwrap();
    updater.revert_with_data(Vec::new(), &FakeEngine::default(), &since.state).unwrap();
    let updater = mac.updater(B60);
    assert_eq!(updater.on_launch().unwrap(), Launch::Pending);
    let mut left = mac.engine().stdout(Stdio::null()).stderr(Stdio::null()).spawn().unwrap();
    updater.engine_started(left.id()).unwrap();
    let (socket, since) = (mac.home().join("fleet.sock"), Instant::now());
    while std::os::unix::net::UnixStream::connect(&socket).is_err() {
        assert!(since.elapsed() < Duration::from_secs(20), "it never answered");
        std::thread::sleep(Duration::from_millis(50));
    }
    assert!(matches!(mac.updater(B60).on_launch().unwrap(), Launch::RolledBack(_)));
    let opened = mac.updater(B61).on_launch();
    let ended = left.try_wait().unwrap();
    let _ = left.kill();
    let _ = left.wait();
    assert_eq!(opened.unwrap(), Launch::Normal);
    assert!(ended.is_some_and(|status| status.success()), "it was stopped as an Engine is always stopped: {ended:?}");
    // Either 61 has its own data again, or the start of 60's Engine wrote something and 61 says what is aside.
    assert!(mac.schema() == 11 || mac.updater(B61).aside().is_some());
    eprintln!("61 opens schema {}", mac.schema());
}
