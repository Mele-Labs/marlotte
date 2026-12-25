//! Fakes for the updater's parts, and a world in a temp dir: an installed app, a data dir and a feed. Nothing here
//! touches /Applications, the network or a window.

#![allow(dead_code)]

use std::cell::{Cell, RefCell};
use std::collections::HashMap;
use std::fs;
use std::io::{self, Read};
use std::path::{Path, PathBuf};
use std::process::Command;
use std::rc::Rc;

use marlotte_delivery::{offer_here, Checked, Config, Disk, Engine, EngineStart, Http, Manifest, Older, Parts, Relaunch, Updater, Verify, BUNDLED_ENGINED, BUNDLE_ID, DESKTOP_ID, SIGNER_SHA1};
use sha2::{Digest, Sha256};

pub const FEED: &str = "https://feed.test/releases";

#[derive(Default)]
pub struct Net {
    pub files: HashMap<String, Vec<u8>>,
    /// The next `open` of this URL fails after this many bytes.
    pub cut: HashMap<String, usize>,
    /// The server ignores Range and always sends the whole file.
    pub no_ranges: bool,
    pub offline: bool,
    /// Each `open`'s URL and starting byte.
    pub opened: Vec<(String, u64)>,
}

#[derive(Clone, Default)]
pub struct FakeHttp(pub Rc<RefCell<Net>>);

impl Http for FakeHttp {
    fn get(&self, url: &str) -> Result<Vec<u8>, String> {
        let net = self.0.borrow();
        if net.offline {
            return Err("offline".into());
        }
        net.files.get(url).cloned().ok_or_else(|| format!("{url}: status code 404"))
    }

    fn open(&self, url: &str, from: u64) -> Result<(u64, Box<dyn Read>), String> {
        let mut net = self.0.borrow_mut();
        if net.offline {
            return Err("offline".into());
        }
        net.opened.push((url.to_string(), from));
        let bytes = net.files.get(url).cloned().ok_or_else(|| format!("{url}: status code 404"))?;
        let start = if net.no_ranges { 0 } else { from };
        let body = bytes[start as usize..].to_vec();
        match net.cut.remove(url) {
            Some(after) => Ok((start, Box::new(Cut { body, at: 0, after }))),
            None => Ok((start, Box::new(io::Cursor::new(body)))),
        }
    }
}

/// A body that fails part way.
struct Cut {
    body: Vec<u8>,
    at: usize,
    after: usize,
}

impl Read for Cut {
    fn read(&mut self, buf: &mut [u8]) -> io::Result<usize> {
        if self.at >= self.after {
            return Err(io::Error::new(io::ErrorKind::ConnectionReset, "connection reset"));
        }
        let n = buf.len().min(self.after - self.at).min(self.body.len() - self.at);
        buf[..n].copy_from_slice(&self.body[self.at..self.at + n]);
        self.at += n;
        Ok(n)
    }
}

pub struct FakeDisk(pub u64);

impl Disk for FakeDisk {
    fn free(&self, _path: &Path) -> io::Result<u64> {
        Ok(self.0)
    }
}

/// Accepts any signature: for the flows past verification. The real `Codesign` has its own tests.
pub struct AcceptAll;

impl Verify for AcceptAll {
    fn verify(&self, _app: &Path, _manifest: &Manifest) -> Result<(), String> {
        Ok(())
    }
}

#[derive(Default)]
pub struct Launches {
    pub relaunched: Vec<PathBuf>,
    /// Whether it was told to leave the app in use in front, before it relaunched anything.
    pub behind: bool,
    /// Watchdog scripts started, never run.
    pub watched: Vec<PathBuf>,
    pub exits: usize,
}

#[derive(Clone, Default)]
pub struct FakeRelaunch(pub Rc<RefCell<Launches>>);

impl Relaunch for FakeRelaunch {
    fn relaunch(&self, app: &Path) -> io::Result<()> {
        self.0.borrow_mut().relaunched.push(app.to_path_buf());
        Ok(())
    }

    fn behind(&self) {
        assert!(self.0.borrow().relaunched.is_empty(), "it is told before anything opens");
        self.0.borrow_mut().behind = true;
    }

    fn watch(&self, script: &Path) -> io::Result<()> {
        self.0.borrow_mut().watched.push(script.to_path_buf());
        Ok(())
    }

    fn exit(&self) {
        self.0.borrow_mut().exits += 1;
    }
}

/// Does to the store what the Engine's rollback does, or refuses.
#[derive(Clone, Default)]
pub struct FakeOlder {
    pub refuses: Rc<Cell<bool>>,
    /// Each `marlotte-fleetd` it was asked to run.
    pub ran: Rc<RefCell<Vec<PathBuf>>>,
}

impl Older for FakeOlder {
    fn step_down(&self, engined: &Path, home: &Path, backup: &Path, _export: &Path) -> Result<(), String> {
        self.ran.borrow_mut().push(engined.to_path_buf());
        if self.refuses.get() {
            return Err("no rollback in this build".into());
        }
        let manifest: serde_json::Value = serde_json::from_slice(&fs::read(backup.with_file_name("manifest.json")).unwrap()).unwrap();
        assert_eq!(backup.parent().unwrap().parent().unwrap(), home.join("upgrade"));
        let conn = rusqlite::Connection::open(home.join("fleet.sqlite")).unwrap();
        let tables = |conn: &rusqlite::Connection| -> Vec<String> {
            let mut read = conn.prepare("SELECT name FROM sqlite_schema WHERE type = 'table'").unwrap();
            let names = read.query_map([], |row| row.get(0)).unwrap().collect::<Result<_, _>>().unwrap();
            names
        };
        let had = tables(&rusqlite::Connection::open(backup).unwrap());
        for table in tables(&conn).iter().filter(|table| !had.contains(table)) {
            conn.execute_batch(&format!("DROP TABLE \"{table}\"")).unwrap();
        }
        conn.pragma_update(None, "user_version", manifest["from"].as_u64().unwrap()).map_err(|error| error.to_string())
    }
}

/// An Engine that answers with `pid`, or not at all, and records each call in order. It stops and starts nothing.
#[derive(Default)]
pub struct FakeEngine {
    pub pid: Option<u32>,
    pub stop_fails: bool,
    /// What a start says when the new Engine has not answered yet.
    pub still_starting: Option<String>,
    pub calls: RefCell<Vec<String>>,
}

impl Engine for FakeEngine {
    fn pid(&self) -> Result<u32, String> {
        self.calls.borrow_mut().push("status".into());
        self.pid.ok_or_else(|| "Engine isn't running".into())
    }

    fn stop(&self, pid: u32) -> Result<(), String> {
        self.calls.borrow_mut().push(format!("stop {pid}"));
        if self.stop_fails {
            return Err("still running".into());
        }
        Ok(())
    }

    fn start(&self) -> Result<EngineStart, String> {
        self.calls.borrow_mut().push("start".into());
        Ok(self.still_starting.clone().map_or(EngineStart::Running, EngineStart::Starting))
    }
}

/// A folder that goes with this, or one that somebody else looks after.
pub enum Dir {
    Own(tempfile::TempDir),
    Given(PathBuf),
}

impl Dir {
    pub fn path(&self) -> &Path {
        match self {
            Self::Own(dir) => dir.path(),
            Self::Given(dir) => dir,
        }
    }
}

/// An installed app, a data dir and a feed, all in one temp dir.
pub struct World {
    pub dir: Dir,
    pub net: FakeHttp,
    pub launches: FakeRelaunch,
    pub older: FakeOlder,
    /// Releases newest first, as GitHub lists them.
    releases: Vec<serde_json::Value>,
}

impl World {
    /// `installed` is the tag of the app in the fake /Applications.
    pub fn new(installed: &str) -> Self {
        Self::new_in(Dir::Own(tempfile::tempdir().unwrap()), installed)
    }

    /// The World another process or test made in `dir`, without what it published.
    pub fn at(dir: Dir) -> Self {
        Self { dir, net: FakeHttp::default(), launches: FakeRelaunch::default(), older: FakeOlder::default(), releases: Vec::new() }
    }

    pub fn new_in(dir: Dir, installed: &str) -> Self {
        let world = Self::at(dir);
        let app = world.app();
        fs::create_dir_all(app.join("Contents/Resources")).unwrap();
        fs::write(app.join("Contents/Resources/which"), installed).unwrap();
        write_build(&app, installed);
        fs::create_dir_all(world.data()).unwrap();
        fs::write(world.data().join("settings.json"), "{\"theme\":\"midnight\"}").unwrap();
        world
    }

    pub fn app(&self) -> PathBuf {
        self.dir.path().join("Applications/Marlotte.app")
    }

    pub fn data(&self) -> PathBuf {
        self.dir.path().join("Application Support/Marlotte")
    }

    /// The data's folder is there, and an Engine that was written down.
    pub fn engine_ran(&self) {
        for (dir, file) in [("Fleet", "fleet.lock"), ("Updates", "engine.json")] {
            fs::create_dir_all(self.data().join(dir)).unwrap();
            fs::write(self.data().join(dir).join(file), "{}").unwrap();
        }
    }

    /// Puts `engined` in the installed app as its `marlotte-fleetd`.
    pub fn install_engined(&self, engined: &str) {
        fs::create_dir_all(self.app().join("Contents/MacOS")).unwrap();
        fs::write(self.app().join(BUNDLED_ENGINED), engined).unwrap();
    }

    /// Which build the installed app is.
    pub fn installed(&self) -> String {
        fs::read_to_string(self.app().join("Contents/Resources/which")).unwrap()
    }

    pub fn updater(&self, running: &str) -> Updater {
        self.updater_with(running, Box::new(AcceptAll), 1 << 40)
    }

    pub fn updater_with(&self, running: &str, verify: Box<dyn Verify>, free: u64) -> Updater {
        let mut config = Config::new(self.data(), self.app());
        config.feed = FEED.into();
        config.keep_snapshots = 2;
        let parts = Parts {
            http: Box::new(self.net.clone()),
            disk: Box::new(FakeDisk(free)),
            verify,
            relaunch: Box::new(self.launches.clone()),
            older: Box::new(self.older.clone()),
        };
        Updater::new(config, running, parts)
    }

    /// Publishes a build with a real zip of a stand-in Marlotte.app whose `which` file names it.
    pub fn publish(&mut self, tag: &str, channels: &[&str]) -> Manifest {
        self.publish_with_engined(tag, channels, None)
    }

    /// As [`publish`](Self::publish), the app carrying `engined` as its `marlotte-fleetd` when given.
    pub fn publish_with_engined(&mut self, tag: &str, channels: &[&str], engined: Option<&str>) -> Manifest {
        let zip = make_zip_with_engined(&self.dir.path().join("build").join(tag), tag, engined);
        let manifest = manifest(tag, channels, &zip);
        self.publish_raw(tag, Some(serde_json::to_vec(&manifest).unwrap()), Some(zip));
        manifest
    }

    /// Publishes a release with whatever manifest bytes and zip it is given.
    pub fn publish_raw(&mut self, tag: &str, manifest: Option<Vec<u8>>, zip: Option<Vec<u8>>) {
        let mut assets = Vec::new();
        let mut net = self.net.0.borrow_mut();
        if let Some(manifest) = manifest {
            let url = format!("https://dl.test/{tag}/manifest.json");
            net.files.insert(url.clone(), manifest);
            assets.push(serde_json::json!({ "name": "manifest.json", "browser_download_url": url }));
        }
        if let Some(zip) = zip {
            let name = format!("Marlotte-{tag}.zip");
            let url = format!("https://dl.test/{tag}/{name}");
            net.files.insert(url.clone(), zip);
            assets.push(serde_json::json!({ "name": name, "browser_download_url": url }));
        }
        self.releases.retain(|release| release["tag_name"] != tag);
        self.releases.insert(0, serde_json::json!({ "tag_name": tag, "draft": false, "prerelease": true, "assets": assets }));
        let page = serde_json::to_vec(&self.releases).unwrap();
        net.files.insert(format!("{FEED}?per_page=100&page=1"), page);
    }

    /// Replaces a published manifest, as promote.yml does.
    pub fn promote(&mut self, tag: &str, channels: &[&str]) {
        let url = format!("https://dl.test/{tag}/manifest.json");
        let mut net = self.net.0.borrow_mut();
        let mut manifest: Manifest = serde_json::from_slice(&net.files[&url]).unwrap();
        manifest.channels = channels.iter().map(|c| c.to_string()).collect();
        net.files.insert(url, serde_json::to_vec(&manifest).unwrap());
    }

    /// Hands a preview from Armada session `session` named `name` to this Mac, as `marlotte build offer --no-publish` does.
    pub fn offer(&self, tag: &str, session: &str, name: &str) -> Manifest {
        let from = self.dir.path().join("build").join(tag);
        let zip = make_zip(&from, tag);
        let mut manifest = manifest(tag, &["preview"], &zip);
        manifest.session = Some(session.into());
        manifest.session_title = Some(format!("The full title of {name}"));
        manifest.name = Some(name.into());
        fs::write(from.join(&manifest.zip), zip).unwrap();
        offer_here(&self.data(), &from, &manifest).unwrap();
        manifest
    }

    /// Hands build `number` of `main` to this Mac, its commit having passed its checks.
    pub fn offer_local(&self, number: u64) -> Manifest {
        let tag = format!("local-{number}-abcdef0");
        let from = self.dir.path().join("build").join(&tag);
        let zip = make_zip(&from, &tag);
        let mut manifest = manifest(&tag, &["local"], &zip);
        manifest.checked = Some(checked(&tag));
        fs::write(from.join(&manifest.zip), zip).unwrap();
        offer_here(&self.data(), &from, &manifest).unwrap();
        manifest
    }

    pub fn zip_url(&self, tag: &str) -> String {
        format!("https://dl.test/{tag}/Marlotte-{tag}.zip")
    }
}

impl marlotte_delivery::helper::Host for World {
    fn parts(&self) -> Parts {
        Parts { http: Box::new(self.net.clone()), disk: Box::new(FakeDisk(1 << 40)), verify: Box::new(AcceptAll), relaunch: Box::new(self.launches.clone()), older: Box::new(self.older.clone()) }
    }

    fn running(&self, _pid: u32) -> bool {
        false
    }

    fn sleep(&self, _time: std::time::Duration) {}
}

/// A whole commit that `tag` is named after.
pub fn commit(tag: &str) -> String {
    format!("{:0<40}", tag.rsplit('-').next().unwrap())
}

/// The checks every local build here passed.
pub fn checked(tag: &str) -> Checked {
    Checked { commit: commit(tag), commands: vec!["scripts/check-guidance".into()], at: "2026-12-10T22:02:50Z".into() }
}

/// Writes the `build.json` that a real bundle is signed with.
pub fn write_build(app: &Path, tag: &str) {
    let mut made = serde_json::json!({ "build": tag, "commit": commit(tag) });
    if tag.starts_with("local-") {
        made["checked"] = serde_json::to_value(checked(tag)).unwrap();
    }
    fs::create_dir_all(app.join("Contents/Resources")).unwrap();
    fs::write(app.join("Contents/Resources/build.json"), made.to_string()).unwrap();
}

pub fn manifest(tag: &str, channels: &[&str], zip: &[u8]) -> Manifest {
    Manifest {
        schema: 1,
        build: tag.into(),
        channels: channels.iter().map(|c| c.to_string()).collect(),
        commit: commit(tag),
        built_at: "2026-12-10T22:02:50Z".into(),
        zip: format!("Marlotte-{tag}.zip"),
        sha256: Sha256::digest(zip).iter().map(|b| format!("{b:02x}")).collect(),
        size: zip.len() as u64,
        bundle_id: if channels == ["local"] { DESKTOP_ID } else { BUNDLE_ID }.into(),
        signer_sha1: SIGNER_SHA1.into(),
        session: None,
        session_title: None,
        name: None,
        checked: None,
        changes: Vec::new(),
    }
}

/// Zips a stand-in Marlotte.app made in `dir`, as `scripts/bundle-app` does.
pub fn make_zip(dir: &Path, which: &str) -> Vec<u8> {
    make_zip_with_engined(dir, which, None)
}

/// As [`make_zip`], the app carrying `engined` as its `marlotte-fleetd` when given.
pub fn make_zip_with_engined(dir: &Path, which: &str, engined: Option<&str>) -> Vec<u8> {
    let app = dir.join("Marlotte.app");
    fs::create_dir_all(app.join("Contents/Resources")).unwrap();
    fs::write(app.join("Contents/Resources/which"), which).unwrap();
    write_build(&app, which);
    if let Some(engined) = engined {
        fs::create_dir_all(app.join("Contents/MacOS")).unwrap();
        fs::write(app.join(BUNDLED_ENGINED), engined).unwrap();
    }
    // Enough bytes that do not compress that a download takes several reads.
    let mut seed = 0x2545_f491_u32;
    let filler: Vec<u8> = (0..200_000)
        .map(|_| {
            seed = seed.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
            (seed >> 24) as u8
        })
        .collect();
    fs::write(app.join("Contents/Resources/filler"), filler).unwrap();
    zip_app(&app)
}

/// `ditto -c -k --keepParent`, the bytes of the zip.
pub fn zip_app(app: &Path) -> Vec<u8> {
    let zip = app.with_extension("zip");
    let status = Command::new("ditto").args(["-c", "-k", "--keepParent"]).arg(app).arg(&zip).status().unwrap();
    assert!(status.success());
    fs::read(zip).unwrap()
}
