//! Which home the Engine and its clients pick, and what may start on this Mac's own one. The only test in this binary,
//! because it changes `HOME` and `MARLOTTE_FLEET_HOME` for the whole process; `HOME` is a disposable folder under /tmp.

use std::path::Path;
use std::process::{Command, Stdio};

use marlotte_engine::api::{Call, EngineStatus};
use marlotte_engine_client::{EngineClient, Started};
use serde_json::json;

const ENGINED: &str = env!("CARGO_BIN_EXE_marlotte-fleetd");
const HOME_ENV: &str = "MARLOTTE_FLEET_HOME";

fn homes() -> (std::path::PathBuf, std::path::PathBuf) {
    let engine = marlotte_engine::default_home().unwrap();
    let client = marlotte_engine_client::default_home().unwrap();
    (engine, client)
}

#[tokio::test]
async fn the_engine_and_its_clients_pick_the_same_home_and_only_an_installed_app_starts_on_this_macs_own() {
    let user = tempfile::Builder::new().prefix("mv2-h").tempdir_in("/tmp").unwrap();
    // Edition 2021: changing the environment is safe, and nothing else in this process reads it meanwhile.
    std::env::set_var("HOME", user.path());
    let standard = user.path().join("Library/Application Support/Marlotte/Fleet");

    // The two copies of the rule agree: no override, an override, and an empty override.
    std::env::remove_var(HOME_ENV);
    assert_eq!(homes(), (standard.clone(), standard.clone()));
    std::env::set_var(HOME_ENV, "/tmp/mv2-moved");
    assert_eq!(homes(), ("/tmp/mv2-moved".into(), "/tmp/mv2-moved".into()));
    std::env::set_var(HOME_ENV, "");
    assert_eq!(homes(), (standard.clone(), standard.clone()));
    std::env::remove_var(HOME_ENV);

    // On this Mac's own home, a binary cargo built does not start, and nothing is made.
    let client = EngineClient::from_env().unwrap();
    assert_eq!(client.home(), standard);
    let error = client.start_if_missing(Some(Path::new(ENGINED))).await.unwrap_err().to_string();
    assert!(error.contains("is not inside an installed Marlotte.app"), "{error}");
    assert!(error.contains("Set MARLOTTE_FLEET_HOME to a disposable folder"), "{error}");
    assert!(!standard.exists(), "nothing ran on {}", standard.display());

    // The same bytes inside an installed Marlotte.app do, and say which build they are.
    let app = user.path().join("Applications/Marlotte.app");
    std::fs::create_dir_all(app.join("Contents/MacOS")).unwrap();
    std::fs::create_dir_all(app.join("Contents/Resources")).unwrap();
    std::fs::write(
        app.join("Contents/Resources/build.json"),
        json!({ "build": "142", "channel": "nightly", "commit": "46c643e", "built_at": "2026-12-16T00:00:00Z" }).to_string(),
    )
    .unwrap();
    let bundled = app.join("Contents/MacOS/marlotte-fleetd");
    std::fs::copy(ENGINED, &bundled).unwrap();
    let Started::Spawned { pid } = client.start_if_missing(Some(&bundled)).await.unwrap() else {
        panic!("nothing else runs on {}", standard.display());
    };
    let reply = client.call(Call::new("fleet.status", json!({}))).await;
    let _ = Command::new("/bin/kill").args(["-KILL", &pid.to_string()]).stderr(Stdio::null()).status();
    let status: EngineStatus = serde_json::from_value(reply.unwrap().result.unwrap()).unwrap();
    let build = status.build.unwrap();
    assert_eq!((build.build.as_str(), build.channel.as_str(), build.commit.as_str()), ("142", "nightly", "46c643e"));
}
