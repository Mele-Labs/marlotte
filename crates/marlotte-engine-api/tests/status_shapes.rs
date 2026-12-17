//! `fleet.status` across versions: the build identity fields are additive, so an old client reads a new Engine's
//! status and a new client reads an old Engine's.

use marlotte_engine_api::{Cursor, EngineBuild, EngineStatus, ReportCounts};
use serde::Deserialize;
use serde_json::{json, Value};

/// `EngineStatus` as main 46c643e declared it, before the build identity fields.
#[allow(dead_code)]
#[derive(Debug, Deserialize)]
struct OldEngineStatus {
    version: String,
    home: String,
    pid: u32,
    uptime_ms: u64,
    reports: ReportCounts,
    attachment_bytes: u64,
    database_bytes: u64,
    cursor: Cursor,
}

fn status(build: Option<EngineBuild>, fleetd_sha256: Option<&str>, schema: Option<u32>) -> EngineStatus {
    EngineStatus {
        version: "0.1.0".to_owned(),
        home: "/tmp/mv2-a/h".to_owned(),
        pid: 4242,
        uptime_ms: 10,
        reports: ReportCounts { latest: Some(3), count: 2 },
        attachment_bytes: 5,
        database_bytes: 4096,
        cursor: Cursor::default(),
        build,
        fleetd_sha256: fleetd_sha256.map(str::to_owned),
        schema,
    }
}

#[test]
fn an_old_engines_status_reads_with_no_build_identity() {
    let old = json!({
        "version": "0.1.0", "home": "/tmp/mv2-a/h", "pid": 4242, "uptime_ms": 10,
        "reports": {"latest": 3, "count": 2}, "attachment_bytes": 5, "database_bytes": 4096,
        "cursor": serde_json::to_value(Cursor::default()).unwrap(),
    });
    let read: EngineStatus = serde_json::from_value(old.clone()).unwrap();
    assert_eq!(read, status(None, None, None));
    // And it writes back the same shape: absent fields stay absent.
    assert_eq!(serde_json::to_value(&read).unwrap(), old);
}

#[test]
fn a_new_engines_status_reads_in_an_old_client() {
    let build = EngineBuild { build: "142".to_owned(), channel: "nightly".to_owned(), commit: "46c643e".to_owned() };
    let new = serde_json::to_value(status(Some(build), Some("ab".repeat(32).as_str()), Some(2))).unwrap();
    assert_eq!(new["build"], json!({"build": "142", "channel": "nightly", "commit": "46c643e"}));
    assert_eq!(new["fleetd_sha256"], Value::String("ab".repeat(32)));
    assert_eq!(new["schema"], json!(2));
    let old: OldEngineStatus = serde_json::from_value(new).unwrap();
    assert_eq!((old.pid, old.home.as_str(), old.database_bytes), (4242, "/tmp/mv2-a/h", 4096));
}
