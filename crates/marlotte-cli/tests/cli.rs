//! The built `marlotte` binary against a real Fleet, served in this process on a short home.

use std::io::{BufRead, BufReader};
use std::os::unix::fs::MetadataExt;
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Output, Stdio};
use std::sync::mpsc;
use std::sync::Arc;
use std::thread::JoinHandle;
use std::time::Duration;

use marlotte_fleet::api::{Call, Caller, CallerKind, Reply};
use marlotte_fleet::{Fleet, ManualClock};
use marlotte_fleet_client::FleetClient;
use marlotte_fleetd::{Instance, Server};
use serde_json::{json, Value};
use tempfile::TempDir;
use time::OffsetDateTime;
use tokio::sync::oneshot;

const MARLOTTE: &str = env!("CARGO_BIN_EXE_marlotte");
const WAIT: Duration = Duration::from_secs(5);

/// A 1×1 PNG.
const PNG: &[u8] = &[
    0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0x00, 0x00, 0x00, 0x0D, 0x49, 0x48, 0x44, 0x52, 0x00, 0x00,
    0x00, 0x01, 0x00, 0x00, 0x00, 0x01, 0x08, 0x06, 0x00, 0x00, 0x00, 0x1F, 0x15, 0xC4, 0x89, 0x00, 0x00, 0x00,
    0x0D, 0x49, 0x44, 0x41, 0x54, 0x78, 0x9C, 0x63, 0xF8, 0xCF, 0xC0, 0xF0, 0x1F, 0x00, 0x05, 0x00, 0x01, 0xFF,
    0x89, 0x99, 0x3D, 0x1D, 0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4E, 0x44, 0xAE, 0x42, 0x60, 0x82,
];

/// A short folder under /tmp: a socket path must fit in 104 bytes.
fn short_dir() -> TempDir {
    tempfile::Builder::new().prefix("mc-").tempdir_in("/tmp").unwrap()
}

/// Fleet served on its own thread for one test, on a clock that stands still so two calls'
/// receipts carry the same time. Stopped, and its socket removed, when dropped.
struct Running {
    dir: TempDir,
    home: PathBuf,
    fleet: Arc<Fleet>,
    stop: Option<oneshot::Sender<()>>,
    served: Option<JoinHandle<()>>,
}

impl Running {
    fn start() -> Self {
        Self::start_at(OffsetDateTime::now_utc().replace_nanosecond(0).unwrap())
    }

    /// Fleet whose clock stands at `now`.
    fn start_at(now: OffsetDateTime) -> Self {
        let dir = short_dir();
        let home = dir.path().join("h");
        let fleet = Arc::new(Fleet::open_with_clock(&home, Arc::new(ManualClock::new(now))).unwrap());
        let (stop, stopped) = oneshot::channel::<()>();
        let (ready, is_ready) = mpsc::channel();
        let (serving, at) = (fleet.clone(), home.clone());
        let served = std::thread::spawn(move || {
            let runtime = tokio::runtime::Builder::new_current_thread().enable_all().build().unwrap();
            runtime.block_on(async move {
                let instance = Instance::acquire(&at).unwrap().expect("a fresh home is unlocked");
                let server = Server::bind(serving, instance).unwrap();
                ready.send(()).unwrap();
                server
                    .run(async {
                        let _ = stopped.await;
                    })
                    .await
                    .unwrap();
            });
        });
        is_ready.recv_timeout(WAIT).expect("Fleet listens within 5 s");
        Self {
            dir,
            home,
            fleet,
            stop: Some(stop),
            served: Some(served),
        }
    }

    /// `marlotte` with this Fleet's home, as the owner, in UTC, with no colour or width.
    fn command(&self, args: &[&str]) -> Command {
        marlotte(&self.home, args)
    }

    fn run(&self, args: &[&str]) -> Output {
        self.command(args).output().unwrap()
    }

    /// Runs `marlotte` and returns its stdout, failing the test unless it exits 0.
    fn ok(&self, args: &[&str]) -> String {
        let output = self.run(args);
        assert_eq!(output.status.code(), Some(0), "{args:?}: {}", text(&output.stderr));
        text(&output.stdout)
    }

    /// The same call straight through the client, as the API.
    fn api(&self, call: Call) -> Reply {
        let runtime = tokio::runtime::Builder::new_current_thread().enable_all().build().unwrap();
        runtime.block_on(FleetClient::at(&self.home).call(call)).unwrap()
    }

    fn owner(&self) -> Caller {
        Caller::socket(CallerKind::Person, "owner", Some(std::fs::metadata(&self.home).unwrap().uid()))
    }

    fn stop(&mut self) {
        if let Some(stop) = self.stop.take() {
            let _ = stop.send(());
        }
        if let Some(served) = self.served.take() {
            served.join().unwrap();
        }
    }
}

impl Drop for Running {
    fn drop(&mut self) {
        self.stop();
    }
}

fn marlotte(home: &Path, args: &[&str]) -> Command {
    marlotte_at(Path::new(MARLOTTE), home, args)
}

fn marlotte_at(program: &Path, home: &Path, args: &[&str]) -> Command {
    let mut command = Command::new(program);
    command
        .args(args)
        .env("MARLOTTE_FLEET_HOME", home)
        .env("TZ", "UTC")
        .env("NO_COLOR", "1")
        .env_remove("MARLOTTE_CALLER")
        .env_remove("COLUMNS")
        .stdin(Stdio::null());
    command
}

fn text(bytes: &[u8]) -> String {
    String::from_utf8_lossy(bytes).into_owned()
}

/// A reply as JSON with its receipt id checked and blanked, the one field two calls never share.
fn comparable(reply: Value) -> Value {
    let mut reply = reply;
    assert!(reply["receipt"]["id"].as_str().unwrap().starts_with("rc_"), "{reply}");
    reply["receipt"]["id"] = json!("rc_");
    reply
}

/// Stdout's lines as they come, so a test can wait for one with a deadline.
fn lines(child: &mut Child) -> mpsc::Receiver<String> {
    let stdout = child.stdout.take().unwrap();
    let (send, lines) = mpsc::channel();
    std::thread::spawn(move || {
        for line in BufReader::new(stdout).lines().map_while(Result::ok) {
            if send.send(line).is_err() {
                break;
            }
        }
    });
    lines
}

fn exit_code_within(child: &mut Child, wait: Duration) -> Option<i32> {
    let deadline = std::time::Instant::now() + wait;
    loop {
        if let Some(status) = child.try_wait().unwrap() {
            return status.code();
        }
        if std::time::Instant::now() >= deadline {
            let _ = child.kill();
            panic!("marlotte did not exit within {wait:?}");
        }
        std::thread::sleep(Duration::from_millis(20));
    }
}

#[test]
fn a_report_sent_with_a_png_lists_and_shows() {
    let fleet = Running::start();
    let shot = fleet.dir.path().join("shot.png");
    std::fs::write(&shot, PNG).unwrap();

    let sent = fleet.ok(&[
        "reports",
        "send",
        "--note",
        "The footer overlaps the Save button\nIt starts below 600 px.",
        "--screenshot",
        shot.to_str().unwrap(),
        "--build-version",
        "0.2.0",
        "--channel",
        "beta",
        "--commit",
        "b0c6c44",
        "--part-id",
        "save-button",
        "--part-file",
        "src/footer.rs",
        "--part-line",
        "42",
    ]);
    assert_eq!(
        sent,
        "Saved as report 1 in Marlotte's Fleet. Read it: marlotte reports show 1\n"
    );

    let list = fleet.ok(&["reports", "list"]);
    let rows: Vec<&str> = list.lines().collect();
    assert_eq!(rows.len(), 2, "{list}");
    assert!(rows[0].starts_with("#  When"), "{list}");
    assert!(rows[1].starts_with("1  "), "{list}");
    assert!(
        rows[1].ends_with("  beta 0.2.0  person:owner  The footer overlaps the Save button"),
        "{list}"
    );

    let show = fleet.ok(&["reports", "show", "1"]);
    let lines: Vec<&str> = show.lines().collect();
    assert!(lines[0].starts_with("Report 1 sent "), "{show}");
    assert!(lines[0].ends_with(" by person:owner"), "{show}");
    assert!(show.contains("\nBuild        0.2.0 on beta, commit b0c6c44\n"), "{show}");
    assert!(show.contains("\nPart         save-button at src/footer.rs:42\n"), "{show}");
    assert!(show.contains("\nThe footer overlaps the Save button\nIt starts below 600 px.\n"), "{show}");
    let screenshot = lines.iter().find(|line| line.starts_with("Screenshot ")).expect(&show);
    let path = screenshot.split_whitespace().last().unwrap();
    assert!(Path::new(path).is_absolute(), "{show}");
    assert_eq!(std::fs::read(path).unwrap(), PNG, "the path holds the screenshot sent");
}

#[test]
fn json_output_parses_and_equals_the_reply() {
    let fleet = Running::start();
    fleet.ok(&["reports", "send", "--note", "One"]);

    for (args, call) in [
        (vec!["--json", "reports", "show", "1"], Call::new("reports.show", json!({ "report": 1 }))),
        (vec!["--json", "reports", "list"], Call::new("reports.list", json!({}))),
    ] {
        let stdout = fleet.ok(&args);
        assert_eq!(stdout.lines().count(), 1, "one line: {stdout}");
        let printed: Value = serde_json::from_str(&stdout).unwrap();
        let mut call = call;
        call.v = Some(1);
        let reply = serde_json::to_value(fleet.api(call)).unwrap();
        assert_eq!(comparable(printed), comparable(reply), "{args:?}");
    }
}

#[test]
fn the_same_operation_through_the_cli_and_the_api_gives_the_same_result_and_receipt() {
    let fleet = Running::start();
    let input = json!({ "note": "Same path", "build": { "version": "0.1.0", "channel": "dev", "commit": "b0c6c44" } });

    let through_cli: Value =
        serde_json::from_str(&fleet.ok(&["--json", "call", "reports.create", "--input", &input.to_string()])).unwrap();
    let through_api = serde_json::to_value(fleet.fleet.dispatch(Call::new("reports.create", input), &fleet.owner())).unwrap();
    assert_eq!(through_cli["result"], json!({ "report": 1, "message": "Saved as report 1 in Marlotte's Fleet." }));
    assert_eq!(through_api["result"], json!({ "report": 2, "message": "Saved as report 2 in Marlotte's Fleet." }));
    let receipt = |reply: &Value| comparable(json!({ "receipt": reply["receipt"] }));
    assert_eq!(receipt(&through_cli), receipt(&through_api));

    for report in [1, 2] {
        let call = Call::new("reports.show", json!({ "report": report }));
        let through_cli: Value = serde_json::from_str(&fleet.ok(&[
            "--json",
            "call",
            "reports.show",
            "--input",
            &call.input.to_string(),
        ]))
        .unwrap();
        let through_api = serde_json::to_value(fleet.fleet.dispatch(call, &fleet.owner())).unwrap();
        assert_eq!(comparable(through_cli), comparable(through_api), "report {report}");
    }
}

#[test]
fn an_error_reply_exits_1_with_its_sentence() {
    let fleet = Running::start();

    let missing = fleet.run(&["reports", "show", "99"]);
    assert_eq!(missing.status.code(), Some(1));
    assert_eq!(text(&missing.stderr), "There is no report 99. See all reports: marlotte reports list\n");
    assert!(missing.stdout.is_empty());

    fleet.ok(&["reports", "send", "--note", "One"]);
    let missing = fleet.run(&["reports", "show", "99"]);
    assert_eq!(text(&missing.stderr), "There is no report 99. The newest is 1: marlotte reports list\n");

    // A typed command names the flag; `marlotte call` names the input field.
    let flag = fleet.run(&["reports", "list", "--limit", "0"]);
    assert_eq!(flag.status.code(), Some(1));
    assert_eq!(text(&flag.stderr), "--limit must be from 1 to 1000.\n");
    let bad = fleet.run(&["call", "reports.list", "--input", r#"{"limit":0}"#]);
    assert_eq!(bad.status.code(), Some(1));
    assert_eq!(text(&bad.stderr), "`limit` must be from 1 to 1000.\nField: limit\n");

    let json = fleet.run(&["--json", "reports", "show", "99"]);
    assert_eq!(json.status.code(), Some(1));
    let reply: Value = serde_json::from_slice(&json.stdout).unwrap();
    assert_eq!(reply["ok"], json!(false));
    assert_eq!(reply["error"]["code"], json!("not_found"));
}

#[test]
fn a_cursor_fleet_refuses_before_running_it_exits_1_with_its_sentence_and_what_to_do() {
    let fleet = Running::start();
    let refused = fleet.run(&["events", "follow", "--cursor", "c_00000000000fffff"]);
    assert_eq!(refused.status.code(), Some(1));
    assert_eq!(
        text(&refused.stderr),
        "The cursor c_00000000000fffff is not one this Fleet issued. \
         Leave out --cursor to start live, or use --from-start for the oldest kept event.\n"
    );

    let json = fleet.run(&["--json", "events", "follow", "--cursor", "c_00000000000fffff"]);
    assert_eq!(json.status.code(), Some(1));
    let refusal: Value = serde_json::from_slice(&json.stdout).unwrap();
    assert_eq!(refusal["ok"], json!(false));
    assert_eq!(refusal["error"]["code"], json!("bad_input"));
    assert!(refusal.get("receipt").is_none(), "nothing ran, so nothing was recorded");
}

#[test]
fn a_caller_that_is_not_kind_and_id_exits_64_before_anything_is_sent() {
    // No Fleet is running here: the check is local.
    let dir = short_dir();
    let home = dir.path().join("h");
    let flag = "--caller must be KIND:ID, such as job:8b03ffe6. KIND is person, agent, job, app or service.";

    let output = marlotte(&home, &["--caller", "robot:x", "reports", "list"]).output().unwrap();
    assert_eq!(output.status.code(), Some(64));
    assert!(output.stdout.is_empty());
    assert_eq!(text(&output.stderr), format!("{flag}\n"));

    let env = marlotte(&home, &["reports", "list"]).env("MARLOTTE_CALLER", "robot").output().unwrap();
    assert_eq!(env.status.code(), Some(64));
    assert_eq!(
        text(&env.stderr),
        "MARLOTTE_CALLER is \"robot\"; it must be KIND:ID, such as job:8b03ffe6.\n"
    );

    // Under --json the one failure object is on stdout and stderr is empty.
    let json = marlotte(&home, &["--json", "--caller", "robot:x", "reports", "list"]).output().unwrap();
    assert_eq!(json.status.code(), Some(64));
    assert!(json.stderr.is_empty(), "{}", text(&json.stderr));
    let failure: Value = serde_json::from_slice(&json.stdout).unwrap();
    assert_eq!(failure, json!({ "ok": false, "error": { "code": "usage", "message": flag } }));
}

#[test]
fn with_no_home_folder_fleet_cannot_be_reached_so_it_exits_2() {
    let output = marlotte(Path::new("/unused"), &["reports", "list"])
        .env_remove("MARLOTTE_FLEET_HOME")
        .env_remove("HOME")
        .output()
        .unwrap();
    assert_eq!(output.status.code(), Some(2));
    assert_eq!(text(&output.stderr), "Can't find a home folder: set MARLOTTE_FLEET_HOME.\n");

    let json = marlotte(Path::new("/unused"), &["--json", "reports", "list"])
        .env_remove("MARLOTTE_FLEET_HOME")
        .env_remove("HOME")
        .output()
        .unwrap();
    assert_eq!(json.status.code(), Some(2));
    assert!(json.stderr.is_empty());
    let failure: Value = serde_json::from_slice(&json.stdout).unwrap();
    assert_eq!(failure["error"]["code"], json!("unreachable"));
}

#[test]
fn an_unreachable_fleet_exits_2_and_a_failed_start_leaves_out_the_install_hint() {
    // The binary alone in a folder, with an empty PATH, finds no marlotte-fleetd to start.
    let dir = short_dir();
    let alone = dir.path().join("marlotte");
    std::fs::copy(MARLOTTE, &alone).unwrap();
    let home = dir.path().join("h");

    let output = marlotte_at(&alone, &home, &["reports", "list"]).env("PATH", "").output().unwrap();
    assert_eq!(output.status.code(), Some(2));
    assert!(output.stdout.is_empty());
    assert_eq!(
        text(&output.stderr),
        "Fleet isn't running and couldn't be started: marlotte-fleetd is neither beside this program nor on PATH.\n"
    );

    let status = marlotte_at(&alone, &home, &["fleet", "status"]).env("PATH", "").output().unwrap();
    assert_eq!(status.status.code(), Some(2));
    assert!(
        text(&status.stdout).starts_with(
            "Fleet isn't running. Any marlotte command starts it. To keep it running after a restart: marlotte-fleetd install\n"
        ),
        "{}",
        text(&status.stdout)
    );
}

/// The first stderr line a follow prints once it is stopped, read after it exits.
fn stderr_of(child: &mut Child) -> String {
    let mut text = String::new();
    std::io::Read::read_to_string(child.stderr.as_mut().unwrap(), &mut text).unwrap();
    text
}

fn interrupt(child: &Child) {
    let interrupted = Command::new("kill").args(["-INT", &child.id().to_string()]).status().unwrap();
    assert!(interrupted.success());
}

#[test]
fn events_follow_starts_live_so_nothing_before_it_is_replayed() {
    let fleet = Running::start();
    fleet.ok(&["reports", "send", "--note", "Before following"]);
    let head = fleet.api(Call::new("fleet.status", json!({}))).result.unwrap()["cursor"].as_str().unwrap().to_owned();

    let mut follow = fleet
        .command(&["--json", "events", "follow"])
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .unwrap();
    let lines = lines(&mut follow);
    assert!(lines.recv_timeout(Duration::from_millis(500)).is_err(), "an old event was replayed");

    fleet.ok(&["--caller", "job:8b03ffe6", "reports", "send", "--note", "While following"]);
    let live: Value = serde_json::from_str(&lines.recv_timeout(WAIT).unwrap()).unwrap();
    assert_eq!(live["data"]["report"], json!(2));
    assert_eq!(live["data"]["sent_by"]["kind"], json!("job"));

    interrupt(&follow);
    assert_eq!(exit_code_within(&mut follow, WAIT), Some(0));
    let cursor = live["cursor"].as_str().unwrap();
    assert_ne!(cursor, head);
    assert_eq!(
        stderr_of(&mut follow),
        format!("Stopped after {cursor}. To pick up from here: marlotte events follow --cursor {cursor}\n")
    );
}

#[test]
fn events_follow_from_start_replays_then_says_it_is_live() {
    let fleet = Running::start();
    fleet.ok(&["reports", "send", "--note", "Before following"]);

    let mut follow = fleet
        .command(&["--json", "events", "follow", "--from-start"])
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .unwrap();
    let lines = lines(&mut follow);
    let replayed: Value = serde_json::from_str(&lines.recv_timeout(WAIT).unwrap()).unwrap();
    assert_eq!(replayed["type"], json!("report.created"));
    assert_eq!(replayed["data"]["summary"], json!("Before following"));
    let since = fleet.api(Call::new("events.since", json!({})));
    assert_eq!(replayed, since.result.unwrap()["events"][0], "the envelope as Fleet sent it");

    interrupt(&follow);
    assert_eq!(exit_code_within(&mut follow, WAIT), Some(0));
    let cursor = replayed["cursor"].as_str().unwrap();
    // Under --json stdout stays events, so the marker goes to stderr.
    assert_eq!(
        stderr_of(&mut follow),
        format!("Live from here.\nStopped after {cursor}. To pick up from here: marlotte events follow --cursor {cursor}\n")
    );
}

#[test]
fn events_follow_reads_each_event_and_ends_with_exit_2_when_fleet_stops() {
    let mut fleet = Running::start();
    fleet.ok(&["--caller", "job:8b03ffe6", "reports", "send", "--note", "Footer overlaps"]);
    fleet.ok(&["call", "settings.set", "--input", r#"{"key":"retention.report_max_age_days","value":30}"#]);

    let mut follow = fleet
        .command(&["events", "follow", "--from-start"])
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .unwrap();
    let lines = lines(&mut follow);
    let created = lines.recv_timeout(WAIT).unwrap();
    assert!(created.ends_with("  report.created    report 1 from job:8b03ffe6: Footer overlaps"), "{created}");
    let changed = lines.recv_timeout(WAIT).unwrap();
    assert!(changed.ends_with("  settings.changed  retention.report_max_age_days set to 30 (was 90)"), "{changed}");
    assert_eq!(lines.recv_timeout(WAIT).unwrap(), "Live from here.");

    fleet.stop();
    assert_eq!(exit_code_within(&mut follow, WAIT), Some(2));
    let stderr = stderr_of(&mut follow);
    assert!(stderr.starts_with("Stopped after c_"), "{stderr}");
    assert!(stderr.ends_with("Fleet is stopping, so the stream has ended.\n"), "{stderr}");
}

#[test]
fn events_from_an_earlier_day_show_their_date() {
    let then = OffsetDateTime::now_utc().replace_nanosecond(0).unwrap() - time::Duration::days(2);
    let fleet = Running::start_at(then);
    fleet.ok(&["reports", "send", "--note", "Two days ago"]);
    let mut follow = fleet
        .command(&["events", "follow", "--from-start"])
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .unwrap();
    let lines = lines(&mut follow);
    let stamp = then
        .format(&time::macros::format_description!("[day padding:none] [month repr:short] [hour]:[minute]:[second]"))
        .unwrap();
    let line = lines.recv_timeout(WAIT).unwrap();
    assert!(line.starts_with(&stamp), "{line}");
    assert!(line[stamp.len()..].trim_start().starts_with("report.created"), "{line}");
    interrupt(&follow);
    assert_eq!(exit_code_within(&mut follow, WAIT), Some(0));
}

#[test]
fn events_follow_takes_a_cursor_or_from_start_not_both() {
    let fleet = Running::start();
    let both = fleet.run(&["events", "follow", "--from-start", "--cursor", "c_0000000000000001"]);
    assert_eq!(both.status.code(), Some(64));
}

#[test]
fn a_report_without_a_build_shows_none_and_a_build_needs_both_flags() {
    let fleet = Running::start();
    fleet.ok(&["reports", "send", "--note", "No build here"]);

    let show = fleet.ok(&["reports", "show", "1"]);
    assert!(!show.contains("Build"), "{show}");
    assert!(show.ends_with("\n\nNo build here\n"), "{show}");
    let list = fleet.ok(&["reports", "list"]);
    assert!(list.lines().next().unwrap().starts_with("#  When"), "{list}");
    assert!(!list.contains("Build"), "{list}");

    let json: Value = serde_json::from_str(&fleet.ok(&["--json", "reports", "show", "1"])).unwrap();
    assert_eq!(json["result"]["build"], Value::Null);

    // The commit is optional: the line says it only when there is one.
    fleet.ok(&["reports", "send", "--build-version", "0.4.2", "--channel", "beta", "--note", "Built"]);
    let show = fleet.ok(&["reports", "show", "2"]);
    assert!(show.contains("\nBuild        0.4.2 on beta\n"), "{show}");

    for args in [
        vec!["reports", "send", "--channel", ""],
        vec!["reports", "send", "--build-version", ""],
        vec!["reports", "send", "--build-version", "1"],
        vec!["reports", "send", "--channel", "beta"],
    ] {
        let refused = fleet.run(&args);
        assert_eq!(refused.status.code(), Some(64), "{args:?}: {}", text(&refused.stderr));
    }
}

#[test]
fn a_list_with_older_reports_says_how_to_read_them_and_one_without_says_nothing() {
    let fleet = Running::start();
    for note in ["One", "Two", "Three"] {
        fleet.ok(&["reports", "send", "--build-version", "0.1.0", "--channel", "beta", "--note", note]);
    }
    let page = fleet.ok(&["reports", "list", "--limit", "2", "--channel", "beta"]);
    assert!(
        page.ends_with("\nOlder reports: marlotte reports list --before 2 --limit 2 --channel beta\n"),
        "{page}"
    );
    let last = fleet.ok(&["reports", "list", "--limit", "3"]);
    assert!(!last.contains("Older reports"), "{last}");
    let rest = fleet.ok(&["reports", "list", "--before", "2", "--limit", "2"]);
    assert!(!rest.contains("Older reports"), "{rest}");
}

#[test]
fn call_catalogue_list_prints_a_row_per_operation_and_json_the_full_reply() {
    let fleet = Running::start();
    let rows = fleet.ok(&["call", "catalogue.list"]);
    assert!(rows.lines().count() > 5, "{rows}");
    assert!(rows.contains("reports.create  v1  writes  reports.write\n"), "{rows}");
    assert!(rows.contains("reports.list    v1  reads   reports.read\n"), "{rows}");
    assert!(rows.contains("fleet.status    v1  reads   none\n"), "{rows}");

    let json: Value = serde_json::from_str(&fleet.ok(&["--json", "call", "catalogue.list"])).unwrap();
    assert_eq!(json["ok"], json!(true));
    assert!(json["result"]["operations"].as_array().unwrap().len() > 5);
}

#[test]
fn a_screenshot_without_a_note_lists_as_that() {
    let fleet = Running::start();
    let shot = fleet.dir.path().join("shot.png");
    std::fs::write(&shot, PNG).unwrap();
    fleet.ok(&["reports", "send", "--screenshot", shot.to_str().unwrap()]);
    let list = fleet.ok(&["reports", "list"]);
    assert!(list.trim_end().ends_with("  Screenshot, no note."), "{list}");
}

#[test]
fn fleet_status_of_a_stopped_fleet_is_an_unreachable_failure_under_json() {
    let dir = short_dir();
    let home = dir.path().join("h");
    let json = marlotte(&home, &["--json", "fleet", "status"]).output().unwrap();
    assert_eq!(json.status.code(), Some(2));
    assert!(json.stderr.is_empty());
    let failure: Value = serde_json::from_slice(&json.stdout).unwrap();
    assert_eq!(failure["error"]["code"], json!("unreachable"));
}

#[test]
fn fleet_status_says_where_and_how_full() {
    let fleet = Running::start();
    fleet.ok(&["reports", "send"]);
    let status = fleet.ok(&["fleet", "status"]);
    let home = fleet.home.display().to_string();
    assert!(status.starts_with("Fleet        running for 0s, version "), "{status}");
    assert!(status.contains(&format!("\nHome         {home}\n")), "{status}");
    assert!(status.contains(&format!("\nSocket       {home}/fleet.sock\n")), "{status}");
    assert!(status.contains("\nReports      1 kept, the latest is report 1\n"), "{status}");
    assert!(status.contains("\nAttachments  0 B of 2 GB\n"), "{status}");
    assert!(status.ends_with("\nRetention    reports are removed after 90 days\n"), "{status}");
}
