//! A restart on this Mac's own home, where the login item may run the Engine. `HOME` is a disposable folder under /tmp
//! and launchd is [`FakeLaunchd`], which runs the built `marlotte-fleetd` as launchd would; the real `launchctl` is never
//! run. The only test in this binary, because it changes `HOME` for the whole process.

use std::cell::{Cell, RefCell};
use std::io;
use std::path::Path;
use std::process::{Child, Command, Stdio};
use std::time::{Duration, Instant};

use marlotte_engine::api::{Call, EngineStatus};
use marlotte_engine_client::{EngineClient, Launchctl, LaunchctlOutput, Started};
use serde_json::json;

const ENGINED: &str = env!("CARGO_BIN_EXE_marlotte-fleetd");
const WAIT: Duration = Duration::from_secs(10);

/// The login item, loaded: `kickstart` runs `marlotte-fleetd` with no `MARLOTTE_FLEET_HOME`, and `print` names the pid
/// it runs as, until `forget` says launchd's copy is gone.
#[derive(Default)]
struct FakeLaunchd {
    calls: RefCell<Vec<String>>,
    children: RefCell<Vec<Child>>,
    pid: Cell<Option<u32>>,
}

impl FakeLaunchd {
    fn kickstart(&self) -> u32 {
        let child = Command::new(ENGINED)
            .env_remove("MARLOTTE_FLEET_HOME")
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .spawn()
            .unwrap();
        let pid = child.id();
        self.children.borrow_mut().push(child);
        self.pid.set(Some(pid));
        pid
    }

    fn kickstarts(&self) -> usize {
        self.calls.borrow().iter().filter(|call| call.starts_with("kickstart ")).count()
    }
}

impl Launchctl for FakeLaunchd {
    fn run(&self, args: &[&str]) -> io::Result<LaunchctlOutput> {
        self.calls.borrow_mut().push(args.join(" "));
        let stdout = match args.first() {
            Some(&"kickstart") => {
                self.kickstart();
                String::new()
            }
            Some(&"print") => match self.pid.get() {
                Some(pid) => format!("{} = {{\n\tstate = running\n\tpid = {pid}\n}}\n", args[1]),
                None => format!("{} = {{\n\tstate = not running\n}}\n", args[1]),
            },
            _ => String::new(),
        };
        Ok(LaunchctlOutput { success: true, stdout, stderr: String::new() })
    }
}

impl Drop for FakeLaunchd {
    fn drop(&mut self) {
        for child in self.children.borrow_mut().iter_mut() {
            let _ = child.kill();
            let _ = child.wait();
        }
    }
}

/// Kills, with SIGKILL, the pid it holds, however the test ends. It holds only an Engine still running, so a pid
/// reused by another process is never signalled.
struct Kill(Option<u32>);

impl Drop for Kill {
    fn drop(&mut self) {
        if let Some(pid) = self.0 {
            let _ = Command::new("/bin/kill").args(["-KILL", &pid.to_string()]).stderr(Stdio::null()).status();
        }
    }
}

async fn status(client: &EngineClient) -> EngineStatus {
    let reply = client.call(Call::new("fleet.status", json!({}))).await.unwrap();
    serde_json::from_value(reply.result.unwrap()).unwrap()
}

async fn wait_until_running(client: &EngineClient) {
    let deadline = Instant::now() + WAIT;
    while !client.is_running().await {
        assert!(Instant::now() < deadline, "no Engine on {}", client.home().display());
        tokio::time::sleep(Duration::from_millis(20)).await;
    }
}

#[tokio::test]
async fn on_this_macs_own_home_a_restart_kickstarts_only_launchds_engine_and_stops_nothing_it_cannot_start() {
    let user = tempfile::Builder::new().prefix("mv2-s").tempdir_in("/tmp").unwrap();
    // Edition 2021: changing the environment is safe, and nothing else in this process reads it meanwhile.
    std::env::set_var("HOME", user.path());
    std::env::remove_var("MARLOTTE_FLEET_HOME");
    let client = EngineClient::from_env().unwrap();
    assert_eq!(client.home(), user.path().join("Library/Application Support/Marlotte/Fleet"));
    let launchd = FakeLaunchd::default();
    let loose = Path::new(ENGINED);

    // 1. launchd runs the Engine: restart kickstarts it, even though a client could not start this loose binary.
    let first = launchd.kickstart();
    wait_until_running(&client).await;
    let (stopped, restarted) = client.restart(&launchd, Some(loose), WAIT).await.unwrap();
    let stopped = stopped.expect("an Engine was running");
    assert_eq!(stopped.pid, first);
    assert!(stopped.launchd.as_deref().is_some_and(|service| service.ends_with("/com.marlotte.fleet")), "{stopped:?}");
    assert!(restarted.by_launchd);
    assert_eq!(launchd.kickstarts(), 1);
    assert_ne!(restarted.pid, first);
    assert_eq!(Some(restarted.pid), launchd.pid.get(), "the Engine answering is the one launchd started");
    assert_eq!(restarted.mismatch, None, "the same pid and the same marlotte-fleetd");

    // 2. A client started the Engine that answers while the job stays loaded: launchd's copy is gone. Restarting with a
    //    binary a client may not start here refuses, and stops nothing.
    client.stop(&launchd, WAIT).await.unwrap().expect("launchd's Engine");
    let app = user.path().join("Applications/Marlotte.app");
    std::fs::create_dir_all(app.join("Contents/MacOS")).unwrap();
    std::fs::create_dir_all(app.join("Contents/Resources")).unwrap();
    std::fs::write(app.join("Contents/Resources/build.json"), r#"{"build":"142","channel":"nightly","commit":"46c643e"}"#).unwrap();
    let bundled = app.join("Contents/MacOS/marlotte-fleetd");
    std::fs::copy(ENGINED, &bundled).unwrap();
    let Started::Spawned { pid: client_started } = client.start_if_missing(Some(&bundled)).await.unwrap() else {
        panic!("nothing else runs here");
    };
    let mut kill = Kill(Some(client_started));
    assert_ne!(launchd.pid.get(), Some(client_started));
    let error = client.restart(&launchd, Some(loose), WAIT).await.unwrap_err().to_string();
    assert!(error.starts_with("The Engine was not stopped, because it could not be started again: "), "{error}");
    assert!(error.contains("is not inside an installed Marlotte.app"), "{error}");
    assert_eq!(status(&client).await.pid, client_started, "the same Engine still answers");
    let error = client.restart(&launchd, None, WAIT).await.unwrap_err().to_string();
    assert!(error.contains("marlotte-fleetd is neither beside marlotte nor on PATH."), "{error}");
    assert_eq!(status(&client).await.pid, client_started);

    // 3. With the installed app's binary, the same restart spawns, never kickstarts, and checks what it started.
    let restart = client.restart(&launchd, Some(&bundled), WAIT).await;
    if let Ok((_, restarted)) = &restart {
        kill.0 = Some(restarted.pid);
    }
    let (stopped, restarted) = restart.unwrap();
    assert_eq!(stopped.map(|stopped| (stopped.pid, stopped.launchd)), Some((client_started, None)));
    assert!(!restarted.by_launchd);
    assert_eq!(launchd.kickstarts(), 1, "no kickstart for an Engine launchd did not run");
    assert_ne!(restarted.pid, client_started);
    assert_eq!(restarted.mismatch, None);
    assert_eq!(status(&client).await.build.map(|build| build.channel), Some("nightly".to_owned()));
}
