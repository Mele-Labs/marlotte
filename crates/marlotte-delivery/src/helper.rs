//! The updater as a program beside the desktop app, which has no network of its own and cannot replace itself while it
//! runs. It answers with one JSON object a line. [`run`] is the whole of `marlotte-update`:
//!
//!     marlotte-update ahead   --data <dir>                  what `launch` has to do, before it is asked to
//!     marlotte-update launch  --data <dir>                  first, before the app opens anything
//!     marlotte-update confirm --data <dir>                  once its window is up
//!     marlotte-update engine  --data <dir> --pid <pid>      each time the app has started its Engine
//!     marlotte-update status  --data <dir> [--channel local]
//!     marlotte-update seen    --data <dir>                  the window has opened for `recovery` by itself
//!     marlotte-update dismiss --data <dir>                  the person has read `recovery`
//!     marlotte-update count   --data <dir> [--name <name>]   with the Engine stopped: what going back would leave
//!     marlotte-update return  --data <dir> --agreed <state>  before the Engine starts, after a failed upgrade
//!
//! `count` answers with `written`, the counts for the person to read, `copied` when the copy from before the update goes in
//! whole, and `state`, which is what they agree to. That is the data's exact state, so when anything has changed since, the
//! answer is an error with all three anew, to ask again. `status` only says with `dataGoesBack` whether to count, or null
//! when it cannot tell. The app asks before it puts damaged data right, so nothing about the data is an error there.
//!
//! Every error has a `kind`, which the window has its own sentence for: see [`UpdateError::kind`]. `error` is the detail.
//!
//! `aside` names data that a failed way back left aside, for the person to bring back with `kept`. `launch` and `status`
//! both have it until then, whether or not `message` was dismissed.
//!
//! `ahead` changes nothing and answers `clear`, `busy` while another program puts a build in place, or what `launch` has to
//! put back, which can take a minute: `back` is the earlier build after an update that didn't start, and `return` the later
//! one, or its data, after going back didn't work.
//!
//! After `launch` ends, open nothing unless it answered `normal` or `pending`. With `rolledBack` the previous build is back,
//! and with `replaced` another program has put a build in this one's place. Neither is opened by `launch`, as the app that
//! asks still holds its folder: it lets go of that, opens the app that is installed now, and quits.
//!
//!     marlotte-update rollback --data <dir> --app <bundle>  what the watchdog runs, from the previous build's bundle
//!     marlotte-update offer --data <dir> --from <dir>       what scripts/offer-build runs, from the build it made
//!
//! These take the app's place, so each gets ready while the app is open, says `{"ready":true}` and waits for the line
//! `go` on standard input, or `go behind` when the person is in another app, which then stays in front. Standard input that
//! ends without either changes nothing. After `go` the app stops its Engine and
//! quits; nothing here ever closes it. If it is still running after a minute, nothing is changed.
//!
//!     marlotte-update apply   --data <dir> --app-pid <pid> --tag <tag> [--channel local]
//!     marlotte-update back    --data <dir> --app-pid <pid> [--agreed <state>]
//!     marlotte-update kept    --data <dir> --app-pid <pid> --name <name> --agreed <state>

use std::io::{self, BufRead, Write};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::thread;
use std::time::Duration;

use serde_json::{json, Value};

use crate::stage::says_the_same;
use crate::{Ahead, local_number, offer_here, run_number, Build, Change, Channel, Config, Engine, EngineStart, Held, Launch, Manifest, Op, OpenNew, Parts, Relaunch, Since, UpdateError, Updater};

/// What the helper asks of the Mac beside [`Parts`]. `System` is the real one; tests pass their own.
pub trait Host {
    fn parts(&self) -> Parts;
    /// Whether process `pid` is running.
    fn running(&self, pid: u32) -> bool;
    fn sleep(&self, time: Duration);
}

pub struct System;

impl Host for System {
    fn parts(&self) -> Parts {
        Parts::system()
    }

    fn running(&self, pid: u32) -> bool {
        // `kill -0` fails too when it cannot run. Then the process counts as there, and nothing is replaced.
        let status = Command::new("/bin/kill").args(["-0", &pid.to_string()]).stderr(Stdio::null()).status();
        status.map_or(true, |status| status.success())
    }

    fn sleep(&self, time: Duration) {
        thread::sleep(time);
    }
}

/// The desktop app stops its own Engine before it quits and starts it when it opens, so there is none to stop here.
/// The updater still checks the Engine's lock before it moves any data.
struct AppsOwn;

impl Engine for AppsOwn {
    fn pid(&self) -> Result<u32, String> {
        Err("the app stops its own Engine".into())
    }

    fn stop(&self, _pid: u32) -> Result<(), String> {
        Ok(())
    }

    fn start(&self) -> Result<EngineStart, String> {
        Ok(EngineStart::Running)
    }
}

/// For `launch`. The app that asks opens the build that was put back, once it has let go of its folder.
struct AppOpens;

impl Relaunch for AppOpens {
    fn relaunch(&self, _app: &Path) -> io::Result<()> {
        Ok(())
    }

    fn behind(&self) {}

    fn watch(&self, script: &Path) -> io::Result<()> {
        OpenNew::default().watch(script)
    }

    fn exit(&self) {}
}

const QUIT_WAIT: Duration = Duration::from_secs(60);
/// More than a person reads through.
const HISTORY: usize = 100;
const LOOK_EVERY: Duration = Duration::from_millis(100);

struct Args {
    data: PathBuf,
    app: Option<PathBuf>,
    from: Option<PathBuf>,
    channel: Channel,
    app_pid: Option<u32>,
    pid: Option<u32>,
    tag: Option<String>,
    name: Option<String>,
    agreed: Option<String>,
}

fn parse(args: &[String]) -> Result<Args, String> {
    let mut parsed = Args { data: PathBuf::new(), app: None, from: None, channel: Channel::Local, app_pid: None, pid: None, tag: None, name: None, agreed: None };
    let mut rest = args.iter();
    while let Some(flag) = rest.next() {
        let value = rest.next().ok_or_else(|| format!("{flag} needs a value"))?;
        let bad = |error: serde_json::Error| format!("{flag}: {error}");
        match flag.as_str() {
            "--data" => parsed.data = PathBuf::from(value),
            "--app" => parsed.app = Some(PathBuf::from(value)),
            "--from" => parsed.from = Some(PathBuf::from(value)),
            "--channel" => parsed.channel = serde_json::from_value(Value::from(value.as_str())).map_err(bad)?,
            "--app-pid" | "--pid" => {
                let pid = value.parse().ok().filter(|pid| *pid > 1).ok_or_else(|| format!("{flag} is not a process"))?;
                *(if flag == "--pid" { &mut parsed.pid } else { &mut parsed.app_pid }) = Some(pid);
            }
            "--tag" => parsed.tag = Some(value.clone()),
            "--name" => parsed.name = Some(value.clone()),
            "--agreed" => parsed.agreed = Some(value.clone()),
            _ => return Err(format!("{flag} is not an option")),
        }
    }
    if !parsed.data.is_absolute() {
        return Err("--data must be a full path".into());
    }
    Ok(parsed)
}

/// Runs one command for the app at `app`, which is `build`, and answers on `out`. The error is for the app to show or
/// log; it is on `out` too.
pub fn run(args: &[String], app: PathBuf, build: &str, host: &dyn Host, input: &mut dyn BufRead, out: &mut dyn Write) -> Result<(), String> {
    let result = command(args, app, build, host, input, out);
    if let Err(error) = &result {
        let mut line = match error {
            Failure::Update(UpdateError::WrittenSince(since)) => leaving(Some(since)),
            _ => json!({}),
        };
        line["error"] = Value::from(error.to_string());
        line["kind"] = Value::from("unknown");
        if let Failure::Update(error) = error {
            line["kind"] = Value::from(error.kind());
            if let UpdateError::NotEnoughSpace { needed, free, .. } = error {
                (line["needed"], line["free"]) = (Value::from(*needed), Value::from(*free));
            }
        }
        say(out, &line);
    }
    result.map_err(|error| error.to_string())
}

enum Failure {
    Usage(String),
    Update(UpdateError),
}

impl std::fmt::Display for Failure {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            Self::Usage(why) => f.write_str(why),
            Self::Update(error) => error.fmt(f),
        }
    }
}

impl From<UpdateError> for Failure {
    fn from(error: UpdateError) -> Self {
        Self::Update(error)
    }
}

impl From<String> for Failure {
    fn from(why: String) -> Self {
        Self::Usage(why)
    }
}

fn command(args: &[String], app: PathBuf, build: &str, host: &dyn Host, input: &mut dyn BufRead, out: &mut dyn Write) -> Result<(), Failure> {
    let (command, rest) = args.split_first().ok_or_else(|| "no command".to_string())?;
    let args = parse(rest)?;
    // The build a rollback puts back is not where it is to be.
    let app = match args.app {
        None => app,
        Some(app) if command == "rollback" && app.is_absolute() => app,
        Some(_) => return Err(Failure::Usage("--app is only for rollback, and a full path".into())),
    };
    let mut parts = host.parts();
    if command == "launch" {
        parts.relaunch = Box::new(AppOpens);
    }
    let updater = Updater::new(Config::new(args.data.clone(), app.clone()), build, parts);
    let needs = |what: &str| format!("{command} needs {what}");
    match command.as_str() {
        "ahead" => {
            let ahead = match updater.ahead()? {
                Ahead::Clear => "clear",
                Ahead::Back => "back",
                Ahead::Return => "return",
                Ahead::Busy => "busy",
            };
            say(out, &json!({ "ahead": ahead }));
        }
        "launch" => {
            let (launch, message) = match updater.on_launch()? {
                Launch::Normal => ("normal", updater.recovery().map(|recovery| recovery.message())),
                Launch::Pending => ("pending", None),
                Launch::RolledBack(recovery) => ("rolledBack", Some(recovery.message())),
                Launch::Replaced => ("replaced", None),
            };
            say(out, &json!({ "launch": launch, "message": message, "aside": updater.aside() }));
        }
        "rollback" => {
            let recovery = updater.roll_back_unconfirmed()?;
            say(out, &json!({ "rolledBack": recovery.map(|recovery| recovery.message()) }));
        }
        "confirm" => {
            updater.confirm_healthy()?;
            say(out, &json!({ "confirmed": true }));
        }
        "engine" => {
            updater.engine_started(args.pid.ok_or_else(|| needs("--pid"))?)?;
            say(out, &json!({ "recorded": true }));
        }
        "status" => {
            // What is on this Mac is worth showing even when a channel cannot be read.
            let (builds, problem) = match updater.check(args.channel) {
                Ok(check) => (check.builds, None),
                Err(error) => (Vec::new(), Some(json!({ "kind": error.kind(), "details": error.to_string() }))),
            };
            let had = changes_in(&app);
            let builds: Vec<Value> = builds.iter().rev().map(|build| offered(build, &had)).collect();
            let recovery = updater.recovery();
            let kept: Vec<Value> = updater.kept_data().iter().map(|name| json!({ "name": name, "at": crate::log::stamped(name), "back": updater.opens(name).unwrap_or(false) })).collect();
            say(out, &json!({
                "build": build,
                "label": label(build),
                "offer": builds.first(),
                "builds": builds,
                "problem": problem,
                "previous": updater.previous_build().map(|tag| json!({ "tag": tag, "label": label(&tag) })),
                "dataGoesBack": updater.data_goes_back(),
                "recovery": recovery.as_ref().map(|recovery| recovery.message()),
                "failed": recovery.as_ref().map(|recovery| label(&recovery.failed)),
                "unseen": recovery.as_ref().is_some_and(|recovery| !recovery.seen),
                "restored": recovery.as_ref().map(|recovery| label(&recovery.restored)),
                "aside": updater.aside(),
                "kept": kept,
                "history": history(&updater),
            }));
        }
        "count" => {
            let since = match args.name {
                Some(name) => Some(updater.written_beside(&name)?),
                None => updater.going_back()?.since,
            };
            say(out, &leaving(since.as_ref()));
        }
        "offer" => {
            let from = args.from.ok_or_else(|| needs("--from"))?;
            let read = |why: String| format!("manifest.json: {why}");
            let body = std::fs::read(from.join("manifest.json")).map_err(|error| read(error.to_string()))?;
            let manifest: Manifest = serde_json::from_slice(&body).map_err(|error| read(error.to_string()))?;
            // It is offered by the build it offers, so a folder left over from another is refused.
            if manifest.build != build {
                return Err(Failure::Usage(format!("{} is in {}, not {build}", manifest.build, from.display())));
            }
            says_the_same(&app, &manifest)?;
            let offer = offer_here(&args.data, &from, &manifest).map_err(|error| error.to_string())?;
            say(out, &json!({ "offered": manifest.build, "label": label(build), "offer": offer }));
        }
        "seen" => {
            updater.recovery_seen()?;
            say(out, &json!({ "seen": true }));
        }
        "dismiss" => {
            updater.dismiss_recovery()?;
            say(out, &json!({ "dismissed": true }));
        }
        "return" => {
            updater.return_data(&AppsOwn, &args.agreed.ok_or_else(|| needs("--agreed"))?)?;
            say(out, &json!({ "returned": true }));
        }
        "apply" => {
            let (tag, pid) = (args.tag.ok_or_else(|| needs("--tag"))?, args.app_pid.ok_or_else(|| needs("--app-pid"))?);
            let _whole = updater.begin_install()?;
            let check = updater.check(args.channel)?;
            let build = check.builds.iter().find(|build| build.tag == tag).ok_or_else(|| format!("{tag} is not offered"))?;
            let downloaded = updater.download(build, &mut |bytes, total| say(out, &json!({ "bytes": bytes, "total": total })))?;
            let staged = updater.stage(&downloaded)?;
            let _over = once_quit(&updater, host, pid, input, out)?;
            reopening(&updater, &app, updater.switch(&staged, Vec::new()))?;
        }
        "back" => {
            let pid = args.app_pid.ok_or_else(|| needs("--app-pid"))?;
            let _whole = updater.begin()?;
            // Refused while the app is still open, when there is nothing to go back to or nobody was asked.
            let back = updater.going_back()?;
            if back.build.is_none() {
                return Err(UpdateError::NoPreviousBuild.into());
            }
            let with_data = back.since.is_some();
            if let Some(since) = back.since.filter(|since| args.agreed.as_ref() != Some(&since.state)) {
                return Err(UpdateError::WrittenSince(since).into());
            }
            let _over = once_quit(&updater, host, pid, input, out)?;
            reopening(&updater, &app, match args.agreed.filter(|_| with_data) {
                Some(agreed) => updater.revert_with_data(Vec::new(), &AppsOwn, &agreed),
                None => updater.revert(Vec::new()),
            })?;
        }
        "kept" => {
            let pid = args.app_pid.ok_or_else(|| needs("--app-pid"))?;
            let (name, agreed) = (args.name.ok_or_else(|| needs("--name"))?, args.agreed.ok_or_else(|| needs("--agreed"))?);
            let _whole = updater.begin()?;
            let since = updater.written_beside(&name)?;
            if since.state != agreed {
                return Err(UpdateError::WrittenSince(since).into());
            }
            let _over = once_quit(&updater, host, pid, input, out)?;
            let result = updater.bring_back(&name, &AppsOwn, &agreed);
            // The same build opens again either way.
            let _ = updater.parts.relaunch.relaunch(&app);
            result?;
        }
        other => return Err(Failure::Usage(format!("{other} is not a command"))),
    }
    Ok(())
}

/// Says it is ready, waits for `go`, then for the app to quit. From `go` on, an app opened again waits for the outcome.
fn once_quit<'a>(updater: &'a Updater, host: &dyn Host, pid: u32, input: &mut dyn BufRead, out: &mut dyn Write) -> Result<(Held<'a>, Held<'a>), Failure> {
    say(out, &json!({ "ready": true }));
    let mut line = String::new();
    input.read_line(&mut line).map_err(|error| error.to_string())?;
    match line.trim_end() {
        "go" => {}
        "go behind" => updater.parts.relaunch.behind(),
        _ => return Err(Failure::Usage("cancelled; nothing was changed".into())),
    }
    let over = updater.take_over()?;
    let mut waited = Duration::ZERO;
    while host.running(pid) {
        if waited >= QUIT_WAIT {
            return Err(Failure::Usage("Marlotte is still open; nothing was changed".into()));
        }
        host.sleep(LOOK_EVERY);
        waited += LOOK_EVERY;
    }
    Ok(over)
}

/// What would be left behind: `written`, the `state` it was counted in and, when the copy from before the update goes in
/// whole, `copied`, when that was made. All null when the data stays as it is.
fn leaving(since: Option<&Since>) -> Value {
    json!({ "written": since.map(|since| since.written), "state": since.map(|since| &since.state), "copied": since.and_then(|since| since.copied.as_ref()) })
}

/// The app has quit by now, so one that could not be replaced is opened again.
fn reopening(updater: &Updater, app: &std::path::Path, result: Result<(), UpdateError>) -> Result<(), UpdateError> {
    if result.is_err() {
        let _ = updater.parts.relaunch.relaunch(app);
    }
    result
}

/// `had` is what the running build has already.
fn offered(build: &Build, had: &[Change]) -> Value {
    let changes: Vec<&str> = build.manifest.changes.iter().filter(|change| !had.iter().any(|old| old.commit == change.commit)).map(|change| change.subject.as_str()).collect();
    json!({ "tag": build.tag, "label": build.label(), "commit": build.manifest.commit, "builtAt": build.manifest.built_at, "size": build.manifest.size, "changes": changes })
}

/// The commits the bundle at `app` was built with. A build made without the list says it had none.
fn changes_in(app: &std::path::Path) -> Vec<Change> {
    std::fs::read(app.join("Contents/Resources/changes.json")).ok().and_then(|body| serde_json::from_slice(&body).ok()).unwrap_or_default()
}

/// Every time this app was replaced, or a build of it failed to start, newest first.
fn history(updater: &Updater) -> Vec<Value> {
    let records = updater.records().into_iter().rev().filter(|record| matches!(record.op, Op::Install | Op::Revert | Op::Recovered | Op::Failed));
    records.map(|record| json!({ "op": record.op, "build": record.build, "label": record.build.as_deref().map(label), "time": record.time, "outcome": record.outcome, "cause": record.cause })).take(HISTORY).collect()
}

/// `Build 1532` for one made on this Mac or published, else the tag.
fn label(tag: &str) -> String {
    local_number(tag).or_else(|| run_number(tag)).map_or_else(|| tag.to_string(), |number| format!("Build {number}"))
}

/// The app may have gone, and what was begun is still finished, so a line it cannot read is dropped.
fn say(out: &mut dyn Write, line: &Value) {
    let _ = writeln!(out, "{line}").and_then(|()| out.flush());
}
