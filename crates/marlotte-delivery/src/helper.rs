//! The updater as a program beside the desktop app, which has no network of its own and cannot replace itself while it
//! runs. It answers with one JSON object a line. [`run`] is the whole of `marlotte-update`:
//!
//!     marlotte-update launch  --data <dir>                  first, before the app opens anything
//!     marlotte-update confirm --data <dir>                  once its window is up
//!     marlotte-update status  --data <dir> [--channel local]
//!     marlotte-update return  --data <dir> --agreed <state>  before the Engine starts, after a failed upgrade
//!
//! `<state>` is the `state` that came with `written`, the counts the person read. It is the data's exact state, so when
//! anything has changed since, the answer is an error with the new `written` and `state`, to ask again. `aside` names data
//! that a failed way back left aside, for the person to bring back with `kept`.
//!
//! `launch` that ends well and says nothing has put the previous build back and opened it, so the app quits at once.
//!
//! These take the app's place, so each gets ready while the app is open, says `{"ready":true}` and waits for the line
//! `go` on standard input. Standard input that ends without it changes nothing. After `go` the app stops its Engine and
//! quits; nothing here ever closes it. If it is still running after a minute, nothing is changed.
//!
//!     marlotte-update apply   --data <dir> --app-pid <pid> --tag <tag> [--channel local]
//!     marlotte-update back    --data <dir> --app-pid <pid> [--agreed <state>]
//!     marlotte-update kept    --data <dir> --app-pid <pid> --name <name> --agreed <state>

use std::io::{BufRead, Write};
use std::path::PathBuf;
use std::process::{Command, Stdio};
use std::thread;
use std::time::Duration;

use serde_json::{json, Value};

use crate::{local_number, run_number, Build, Channel, Config, Engine, Launch, Parts, UpdateError, Updater};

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

    fn start(&self) -> Result<(), String> {
        Ok(())
    }
}

const QUIT_WAIT: Duration = Duration::from_secs(60);
const LOOK_EVERY: Duration = Duration::from_millis(100);

struct Args {
    data: PathBuf,
    channel: Channel,
    app_pid: Option<u32>,
    tag: Option<String>,
    name: Option<String>,
    agreed: Option<String>,
}

fn parse(args: &[String]) -> Result<Args, String> {
    let mut parsed = Args { data: PathBuf::new(), channel: Channel::Local, app_pid: None, tag: None, name: None, agreed: None };
    let mut rest = args.iter();
    while let Some(flag) = rest.next() {
        let value = rest.next().ok_or_else(|| format!("{flag} needs a value"))?;
        let bad = |error: serde_json::Error| format!("{flag}: {error}");
        match flag.as_str() {
            "--data" => parsed.data = PathBuf::from(value),
            "--channel" => parsed.channel = serde_json::from_value(Value::from(value.as_str())).map_err(bad)?,
            "--app-pid" => parsed.app_pid = Some(value.parse().ok().filter(|pid| *pid > 1).ok_or("--app-pid is not a process")?),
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
        say(out, &match error {
            Failure::Update(UpdateError::WrittenSince(since)) => json!({ "error": error.to_string(), "written": since.written, "state": since.state }),
            _ => json!({ "error": error.to_string() }),
        });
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
    let updater = Updater::new(Config::new(args.data.clone(), app.clone()), build, host.parts());
    let needs = |what: &str| format!("{command} needs {what}");
    match command.as_str() {
        "launch" => {
            let (launch, message) = match updater.on_launch()? {
                Launch::Normal => ("normal", None),
                Launch::Pending => ("pending", None),
                Launch::RolledBack(recovery) => ("rolledBack", Some(recovery.message())),
            };
            say(out, &json!({ "launch": launch, "message": message }));
        }
        "confirm" => {
            updater.confirm_healthy()?;
            say(out, &json!({ "confirmed": true }));
        }
        "status" => {
            // What is on this Mac is worth showing even when a channel cannot be read.
            let (offer, problem) = match updater.check(args.channel) {
                Ok(check) => (check.offer().map(offered), None),
                Err(error) => (None, Some(error.to_string())),
            };
            let back = updater.going_back()?;
            let recovery = updater.recovery();
            say(out, &json!({
                "build": build,
                "label": label(build),
                "offer": offer,
                "problem": problem,
                "previous": back.build.map(|tag| json!({ "tag": tag, "label": label(&tag) })),
                "written": back.since.as_ref().map(|since| since.written),
                "state": back.since.map(|since| since.state),
                "recovery": recovery.as_ref().map(|recovery| recovery.message()),
                "aside": recovery.and_then(|recovery| recovery.aside).map(|aside| aside.kept),
                "kept": updater.kept_data(),
            }));
        }
        "return" => {
            updater.return_data(&AppsOwn, &args.agreed.ok_or_else(|| needs("--agreed"))?)?;
            say(out, &json!({ "returned": true }));
        }
        "apply" => {
            let (tag, pid) = (args.tag.ok_or_else(|| needs("--tag"))?, args.app_pid.ok_or_else(|| needs("--app-pid"))?);
            let check = updater.check(args.channel)?;
            let build = check.builds.iter().find(|build| build.tag == tag).ok_or_else(|| format!("{tag} is not offered"))?;
            let downloaded = updater.download(build, &mut |bytes, total| say(out, &json!({ "bytes": bytes, "total": total })))?;
            let staged = updater.stage(&downloaded)?;
            once_quit(host, pid, input, out)?;
            reopening(host, &app, updater.switch(&staged, Vec::new()))?;
        }
        "back" => {
            let pid = args.app_pid.ok_or_else(|| needs("--app-pid"))?;
            // Refused while the app is still open, when there is nothing to go back to or nobody was asked.
            let back = updater.going_back()?;
            if back.build.is_none() {
                return Err(UpdateError::NoPreviousBuild.into());
            }
            let with_data = back.since.is_some();
            if let Some(since) = back.since.filter(|since| args.agreed.as_ref() != Some(&since.state)) {
                return Err(UpdateError::WrittenSince(since).into());
            }
            once_quit(host, pid, input, out)?;
            reopening(host, &app, match args.agreed.filter(|_| with_data) {
                Some(agreed) => updater.revert_with_data(Vec::new(), &AppsOwn, &agreed),
                None => updater.revert(Vec::new()),
            })?;
        }
        "kept" => {
            let pid = args.app_pid.ok_or_else(|| needs("--app-pid"))?;
            let (name, agreed) = (args.name.ok_or_else(|| needs("--name"))?, args.agreed.ok_or_else(|| needs("--agreed"))?);
            let since = updater.written_beside(&name)?;
            if since.state != agreed {
                return Err(UpdateError::WrittenSince(since).into());
            }
            once_quit(host, pid, input, out)?;
            let result = updater.bring_back(&name, &AppsOwn, &agreed);
            // The same build opens again either way.
            let _ = host.parts().relaunch.relaunch(&app);
            result?;
        }
        other => return Err(Failure::Usage(format!("{other} is not a command"))),
    }
    Ok(())
}

/// Says it is ready, waits for `go`, then for the app to quit.
fn once_quit(host: &dyn Host, pid: u32, input: &mut dyn BufRead, out: &mut dyn Write) -> Result<(), String> {
    say(out, &json!({ "ready": true }));
    let mut line = String::new();
    input.read_line(&mut line).map_err(|error| error.to_string())?;
    if line.trim_end() != "go" {
        return Err("cancelled; nothing was changed".into());
    }
    let mut waited = Duration::ZERO;
    while host.running(pid) {
        if waited >= QUIT_WAIT {
            return Err("Marlotte is still open; nothing was changed".into());
        }
        host.sleep(LOOK_EVERY);
        waited += LOOK_EVERY;
    }
    Ok(())
}

/// The app has quit by now, so one that could not be replaced is opened again.
fn reopening(host: &dyn Host, app: &std::path::Path, result: Result<(), UpdateError>) -> Result<(), UpdateError> {
    if result.is_err() {
        let _ = host.parts().relaunch.relaunch(app);
    }
    result
}

fn offered(build: &Build) -> Value {
    json!({ "tag": build.tag, "label": build.label(), "commit": build.manifest.commit, "builtAt": build.manifest.built_at, "size": build.manifest.size })
}

/// `Build 1532` for one made on this Mac or published, else the tag.
fn label(tag: &str) -> String {
    local_number(tag).or_else(|| run_number(tag)).map_or_else(|| tag.to_string(), |number| format!("Build {number}"))
}

/// The app may have gone, and what was begun is still finished, so a line it cannot read is dropped.
fn say(out: &mut dyn Write, line: &Value) {
    let _ = writeln!(out, "{line}").and_then(|()| out.flush());
}
