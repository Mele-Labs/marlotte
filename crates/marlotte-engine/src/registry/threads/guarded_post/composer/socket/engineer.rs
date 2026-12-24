//! The same socket with an Engineer that discovers its own requests. For the public visibility example
//! only, the desktop test supervisor runs an isolated transformer and returns text over the fixture pipe.
//!
//! The Engineer is a thread with its own `EngineClient` and its own token. It opens its event stream, asks for what
//! is unread in Voyage `review`, answers it and waits. For each message from the owner, oldest first, it:
//!
//! 1. looks up its reply by the key `answer-<message>`;
//! 2. without one, reviews the message as a [`Case`] and posts the reply under that key, with `reply_to`;
//! 3. looks the reply up again, and marks the message read only when the Engine returns that reply: its kind, its
//!    whole body and its `reply_to`. Anything else under the key fails the test and leaves the message unread.
//!
//! A lost connection at any step starts this over, so an unknown outcome is looked up and never guessed. A session
//! that takes over the role finds the same replies by the same keys. The body is only ever parsed as a [`Case`]:
//! nothing in it is run, opened or quoted, and any other body gets the fixed reply [`NOT_A_CASE`].
//!
//! With `MARLOTTE_ENGINEER_REHEARSAL=1` the lines are stdin and stdout. The owner's calls, `CONNECTED`,
//! `DISCONNECTED`, `WAKE`, the credential check and every limit are those of the parent module. The commands are:
//!
//! | The owner writes | The harness answers |
//! |---|---|
//! | `start` | `SEAT <entry>`, then the Engineer goes to work |
//! | a `Call` as JSON | as in the parent module: `RESULT <Reply>`, `UNREACHABLE <op>` or `REFUSED <op>` |
//! | `hold before-post`, `hold before-confirm` | `HOLDING <point>`. The Engineer stops there once, at the next message |
//! | `release` | `RELEASED`. It goes on, or the hold it has not reached is dropped |
//! | `interrupt` | `INTERRUPTED`. The Engine stopped and the Engineer lost it. This releases a hold too |
//! | `reopen` | `REOPENED <entry>`. The Engineer finds the Engine by itself |
//! | `replace` | `REPLACED <entry>`, once a run. Another session holds the role and the first one, held or not, stopped |
//! | `finish` | `DONE {"owner":n,"engineer":n,"replaced":bool}` once nothing in the Voyage is unread |
//!
//! `before-post` is after the review and before anything is sent. `before-confirm` is after the post, before the
//! Engineer looks it up. There is no `answer`: it is `REFUSED`, like any command that does not fit the state. The
//! Engineer says where it is, unasked, for the test and not for the interface:
//!
//! | Line | Meaning |
//! |---|---|
//! | `ENGINEER WAITING` | Nothing is left to answer: once each time its stream opens, and after each batch it answered |
//! | `ENGINEER HELD <point> <message>` | It stopped at the hold |
//! | `ENGINEER LOST` | It has no Engine and tries again. Once an outage, before `INTERRUPTED` |
//! | `ENGINEER ENDED` | Its binding ended and it stopped for good. Always before `REPLACED` |

use std::sync::mpsc::TryRecvError;
use std::time::Instant;

use tokio::sync::Notify;

use super::*;

mod relay;

use relay::{Passed, Relay};

const POINTS: [&str; 2] = ["before-post", "before-confirm"];
/// How often the harness looks whether the Engineer still runs while the owner is silent.
const LOOK: Duration = Duration::from_millis(200);

// ---------------------------------------------------------------------------------------------------------------
// The review

const FILES: usize = 8;
const NAMES: usize = 8;
const TEXT: usize = 60;
const NOT_A_CASE: &str = "This is not a review case, so nothing was reviewed.";

/// A small change as facts about its files, `{"review":1,"files":[…]}`. It holds no code and no instructions.
#[derive(serde::Deserialize)]
#[serde(deny_unknown_fields)]
struct Case {
    review: u32,
    files: Vec<File>,
}

/// The names a file defines, uses or tests once the change is made.
#[derive(serde::Deserialize)]
#[serde(deny_unknown_fields)]
struct File {
    path: String,
    #[serde(default)]
    adds: Vec<String>,
    #[serde(default)]
    removes: Vec<String>,
    #[serde(default)]
    uses: Vec<String>,
    #[serde(default)]
    tests: Vec<String>,
}

impl Case {
    fn read(body: &str) -> Option<Self> {
        let case: Self = serde_json::from_str(body).ok()?;
        let plain = |text: &String| {
            (1..=TEXT).contains(&text.len()) && text.bytes().all(|b| b.is_ascii_alphanumeric() || b"_-./".contains(&b))
        };
        let sound = |file: &File| {
            let lists = [&file.adds, &file.removes, &file.uses, &file.tests];
            plain(&file.path) && lists.iter().all(|names| names.len() <= NAMES && names.iter().all(plain))
        };
        (case.review == 1 && (1..=FILES).contains(&case.files.len()) && case.files.iter().all(sound)).then_some(case)
    }

    /// What one file does to a name that another file depends on.
    fn problems(&self) -> Vec<String> {
        let added = |name| self.files.iter().any(|f| f.adds.contains(name));
        let tested = |name| self.files.iter().any(|f| f.tests.contains(name));
        let mut problems = Vec::new();
        for file in &self.files {
            for name in file.uses.iter().filter(|name| !added(name)) {
                if let Some(from) = self.files.iter().find(|f| f.removes.contains(name)) {
                    problems.push(format!("{} still uses {name}, which {} removes.", file.path, from.path));
                }
            }
            for name in file.adds.iter().filter(|name| !tested(name)) {
                problems.push(format!("No file tests {name}, which {} adds.", file.path));
            }
        }
        problems
    }
}

// The desktop's public visibility example. This test worker has no access to the
// project. It returns text for one exact request and never interprets any source.
const VISIBILITY_REQUEST: &str =
    "Propose changes to the three sample files so only the current assignment can see a private change.";
const EXPECTED_VISIBILITY_REPLY: &str = r#"Check the Voyage, plan revision and assignment before showing a change. Use the same identity for the review key.

policy.cjs
module.exports = function visible(change, step) {
  if (!change || !step || !step.assignment) return false
  if (step.status !== 'running') return false
  return change.step === step.id &&
    change.revision === step.revision &&
    change.voyage === step.voyage &&
    change.entry === step.assignment.entry
}

review-key.cjs
module.exports = ({voyage, revision, step, entry}) =>
  JSON.stringify([voyage, revision, step, entry])

status.cjs
const visible = require('./policy.cjs')
module.exports = (change, step) =>
  visible(change, step) ? 'Review change' : 'Assignment changed'
"#;

/// The Engineer's reply to `body`. The same body always gets the same reply, within the Engine's message limit.
fn review(body: &str) -> String {
    const SHOWN: usize = 12;
    let Some(case) = Case::read(body) else { return NOT_A_CASE.to_owned() };
    let (files, problems) = (case.files.len(), case.problems());
    if problems.is_empty() {
        return format!("Files reviewed: {files}. No removed name is still used, and every added name has a test.");
    }
    let mut reply = format!("Files reviewed: {files}. Problems: {}.", problems.len());
    for problem in problems.iter().take(SHOWN) {
        reply += &format!("\n- {problem}");
    }
    if problems.len() > SHOWN {
        reply += &format!("\n- And {} more.", problems.len() - SHOWN);
    }
    reply
}

// ---------------------------------------------------------------------------------------------------------------
// The Engineer

#[derive(Clone, Copy, PartialEq)]
enum Hold {
    None,
    Armed(&'static str),
    Reached,
}

// Test harness only. No new Engine operation. Only one outstanding request,
// and only the public example output is accepted, once and under its own ID.
#[derive(Default)]
struct Proposal(std::sync::Mutex<Option<(String, oneshot::Sender<String>)>>);

impl Proposal {
    fn begin(&self, id: &str) -> oneshot::Receiver<String> {
        let (send, result) = oneshot::channel();
        let mut waiting = self.0.lock().unwrap();
        assert!(waiting.is_none());
        *waiting = Some((id.to_owned(), send));
        result
    }

    fn accept(&self, id: &str, text: String) -> bool {
        let mut waiting = self.0.lock().unwrap();
        if !waiting.as_ref().is_some_and(|(expected, _)| expected == id) || text != EXPECTED_VISIBILITY_REPLY {
            return false;
        }
        waiting.take().unwrap().1.send(text).is_ok()
    }
}

struct Gate {
    proposal: Proposal,
    hold: std::sync::Mutex<Hold>,
    opened: Notify,
}

impl Gate {
    fn hold(&self) -> Hold {
        *self.hold.lock().unwrap()
    }

    fn arm(&self, point: &'static str) {
        *self.hold.lock().unwrap() = Hold::Armed(point);
    }

    /// True once for the armed `point`, which is then reached.
    fn stops(&self, point: &'static str) -> bool {
        let mut hold = self.hold.lock().unwrap();
        let stops = *hold == Hold::Armed(point);
        if stops {
            *hold = Hold::Reached;
        }
        stops
    }

    fn open(&self) {
        if std::mem::replace(&mut *self.hold.lock().unwrap(), Hold::None) == Hold::Reached {
            self.opened.notify_one();
        }
    }
}

/// Why the Engineer left its work.
enum Left {
    /// No Engine answered, so the last outcome is unknown.
    Lost,
    /// Another session holds the role, or none does.
    Ended,
}

/// All the Engineer has: its own client, and its test's gate, door and line.
struct Desk {
    client: EngineClient,
    say: Say,
    /// Told of every failed attempt, and the owner only of the first in an outage.
    lost: Sender<()>,
    gate: Arc<Gate>,
    door: Arc<Mutex<()>>,
}

impl Desk {
    fn tell(&self, line: &str) {
        (self.say)(format!("ENGINEER {line}"));
    }

    async fn work(&self) {
        let mut told = false;
        loop {
            let entering = self.door.lock().await;
            let opened = timeout(STRANDED, self.client.events(None)).await;
            drop(entering);
            let left = match opened {
                Ok(Ok(stream)) => {
                    told = false;
                    self.attend(stream).await
                }
                Ok(Err(error)) => left(error),
                Err(_) => Left::Lost,
            };
            if matches!(left, Left::Ended) {
                return self.tell("ENDED");
            }
            if !told {
                told = true;
                self.tell("LOST");
            }
            let _ = self.lost.send(());
            sleep(RETRY).await;
        }
    }

    /// Answers what is unread, then waits for more. The stream is open first, so a message posted in between is
    /// in the list or on the stream. The stream replays old posts too: with nothing to answer they go unreported.
    async fn attend(&self, mut stream: marlotte_engine_client::EventStream) -> Left {
        let me = match self.whoami().await {
            Ok(me) => me,
            Err(left) => return left,
        };
        let mut opened = true;
        loop {
            match self.answer_all(&me).await {
                Ok(answered) if opened || answered => self.tell("WAITING"),
                Ok(_) => {}
                Err(left) => return left,
            }
            opened = false;
            loop {
                match stream.next().await {
                    Some(Ok(StreamItem::Event(event))) => {
                        if event.kind == "thread.posted" && event.data["to"].as_array().unwrap().contains(&me) {
                            break;
                        }
                    }
                    Some(Ok(StreamItem::Control(other))) => panic!("nothing is pruned from a new store: {other:?}"),
                    Some(Err(error)) => return left(error),
                    None => return Left::Lost,
                }
            }
        }
    }

    async fn ask(&self, call: Call) -> Result<Reply, Left> {
        let op = call.op.clone();
        let reply = match timeout(STRANDED, self.client.call(call)).await {
            Ok(reply) => reply.map_err(left)?,
            Err(_) => return Err(Left::Lost),
        };
        match &reply.error {
            None => Ok(reply),
            Some(error) if error.details["reason"] == "binding_ended" => Err(Left::Ended),
            Some(error) => panic!("{op}: {error:?}"),
        }
    }

    async fn read(&self, op: &str, input: Value) -> Result<Value, Left> {
        Ok(self.ask(Call::new(op, input)).await?.result.unwrap())
    }

    /// The role this token's binding holds, which is its party in every thread.
    async fn whoami(&self) -> Result<Value, Left> {
        let reply = self.ask(Call::new("crew.roles", json!({}))).await?;
        let binding = json!(reply.receipt.caller.binding);
        let roles = reply.result.unwrap();
        let held = roles["roles"].as_array().unwrap().iter().find(|r| r["holder"]["binding"] == binding);
        held.map(|r| r["role"]["id"].clone()).ok_or(Left::Ended)
    }

    /// Whether there was anything to answer.
    async fn answer_all(&self, me: &Value) -> Result<bool, Left> {
        let mut answered = false;
        let scope = json!({"ship":SHIP,"voyage":VOYAGE});
        let listed = self.read("threads.list", json!({"unread":true,"scope":scope})).await?;
        for thread in listed["threads"].as_array().unwrap() {
            assert_eq!(thread["scope"], scope);
            let mut after = json!(0);
            while !after.is_null() {
                let page = self.read("threads.read", json!({"thread":thread["thread"],"after":after})).await?;
                for message in page["messages"].as_array().unwrap() {
                    let to_me = message["states"].as_array().unwrap().iter().find(|s| s["party"] == *me);
                    if message["from"] == "owner" && to_me.is_some_and(|state| state["read_at"].is_null()) {
                        self.answer(&thread["thread"], message).await?;
                        answered = true;
                    }
                }
                after = page["next_after"].clone();
            }
        }
        Ok(answered)
    }

    async fn answer(&self, thread: &Value, message: &Value) -> Result<(), Left> {
        let id = message["message"].as_str().unwrap();
        let key = format!("answer-{id}");
        let request = message["body"].as_str().unwrap();
        let existing = self.reply(thread, &key).await?;
        let body = if request == VISIBILITY_REQUEST && existing.is_some() {
            // Recover a committed answer without asking the worker to run twice.
            // Compare with the independent oracle before acknowledging it.
            EXPECTED_VISIBILITY_REPLY.to_owned()
        } else if request == VISIBILITY_REQUEST {
            let result = self.gate.proposal.begin(id);
            self.tell(&format!("PROPOSE {id}"));
            timeout(Duration::from_secs(8), result).await.expect("offline worker timed out").unwrap()
        } else {
            review(request)
        };
        let reply = json!({"thread":thread,"kind":"message","body":body,"reply_to":id});
        if existing.is_none() {
            self.pause("before-post", id).await;
            self.ask(Call::new("threads.post", reply.clone()).with_idempotency_key(&key)).await?;
            self.pause("before-confirm", id).await;
        }
        let stored = self.reply(thread, &key).await?.expect("the Engine returns a reply it accepted");
        for field in ["kind", "body", "reply_to"] {
            if stored[field] != reply[field] {
                self.tell(&format!("CONFLICT {field}"));
                panic!("different {field} stored under the reply key");
            }
        }
        self.read("threads.mark_read", json!({"thread":thread,"through":id})).await?;
        Ok(())
    }

    /// The role's own reply under `key`, whichever session posted it.
    async fn reply(&self, thread: &Value, key: &str) -> Result<Option<Value>, Left> {
        let found = self.read("threads.read", json!({"thread":thread,"key":key})).await?;
        Ok(found["messages"].as_array().unwrap().first().cloned())
    }

    async fn pause(&self, point: &'static str, message: &str) {
        if self.gate.stops(point) {
            self.tell(&format!("HELD {point} {message}"));
            self.gate.opened.notified().await;
        }
    }
}

fn left(error: ClientError) -> Left {
    match error {
        ClientError::Closed { reason, .. } if reason == "binding_ended" => Left::Ended,
        ClientError::Rejected { error, .. } if error.details["reason"] == "binding_ended" => Left::Ended,
        ClientError::Closed { .. }
        | ClientError::Unreachable(_)
        | ClientError::NotAnswering(_)
        | ClientError::OutcomeUnknown(_)
        | ClientError::Transport(_) => Left::Lost,
        other => panic!("{other:?}"),
    }
}

struct Engineer {
    /// Ends by itself only when its binding has ended.
    worker: Worker<()>,
    lost: Receiver<()>,
    gate: Arc<Gate>,
    /// As the owner's door: whoever holds it keeps the Engineer from opening its stream.
    door: Arc<Mutex<()>>,
}

impl Engineer {
    fn with(client: EngineClient, say: Say) -> Self {
        let (tell, lost) = channel();
        let gate = Arc::new(Gate {
            proposal: Proposal::default(),
            hold: std::sync::Mutex::new(Hold::None),
            opened: Notify::new(),
        });
        let door = Arc::new(Mutex::new(()));
        let desk = Desk { client, say, lost: tell, gate: gate.clone(), door: door.clone() };
        let worker = Worker::run(move |stopped| {
            runtime().block_on(async move {
                tokio::select! {
                    _ = stopped => {}
                    () = desk.work() => {}
                }
            });
        });
        Self { worker, lost, gate, door }
    }
}

// ---------------------------------------------------------------------------------------------------------------
// The harness

struct Companion {
    // Dropped in this order: the Engineer, then the Engine and its store.
    engineer: Option<Engineer>,
    replaced: bool,
    rehearsal: Rehearsal,
}

impl Companion {
    fn new(say: Say) -> Self {
        Self { engineer: None, replaced: false, rehearsal: Rehearsal::new(say) }
    }

    /// Fails the test if the Engineer stopped without being told to.
    fn check(&self) {
        if let Some(engineer) = &self.engineer {
            assert_eq!(engineer.worker.ended.try_recv(), Err(TryRecvError::Empty), "the Engineer stopped");
        }
    }

    /// The one line that answers `line`.
    fn line(&mut self, line: &str) -> String {
        let rehearsal = &mut self.rehearsal;
        let live = rehearsal.engine.is_some();
        let Some(engineer) = &self.engineer else {
            return match line {
                "start" | "desktop-start" => {
                    let seat = rehearsal.line("start");
                    if line == "desktop-start" {
                        let row = rehearsal.seat();
                        let holder = &row["holder"];
                        rehearsal.dialogue = Some(marlotte_engine_client::owner_dialogue::OwnerDialogue::new(
                            rehearsal.owner.clone(), SHIP, VOYAGE, "engineer",
                            holder["binding"].as_str().unwrap(), holder["epoch"].as_u64().unwrap().try_into().unwrap(),
                        ).unwrap());
                    }
                    self.engineer = Some(Engineer::with(rehearsal.holder.clone(), rehearsal.say.clone()));
                    seat
                }
                _ if line.starts_with('{') => rehearsal.pass(line),
                _ => format!("REFUSED {line}"),
            };
        };
        let hold = engineer.gate.hold();
        match line {
            "interrupt" if live => {
                while engineer.lost.try_recv().is_ok() {}
                let interrupted = rehearsal.line(line);
                engineer.gate.open();
                engineer.lost.recv_timeout(WAIT).expect("the Engineer loses the Engine");
                interrupted
            }
            "reopen" if !live => {
                let away = engineer.door.blocking_lock();
                let reopened = rehearsal.line(line);
                drop(away);
                reopened
            }
            "release" if hold != Hold::None => {
                engineer.gate.open();
                "RELEASED".to_owned()
            }
            "replace" if live && !self.replaced => {
                self.replace();
                format!("REPLACED {}", self.rehearsal.seat())
            }
            _ if line.starts_with('{') => rehearsal.pass(line),
            _ => match POINTS.into_iter().find(|point| line.strip_prefix("hold ") == Some(point)) {
                Some(point) if live && hold == Hold::None => {
                    engineer.gate.arm(point);
                    format!("HOLDING {point}")
                }
                _ => format!("REFUSED {line}"),
            },
        }
    }

    /// Binds a second session. The first one learns it from the Engine alone, and stops before the second starts.
    fn replace(&mut self) {
        let first = self.engineer.take().unwrap();
        let rehearsal = &mut self.rehearsal;
        rehearsal.holder = EngineClient::at(rehearsal.home()).with_binding_token(REPLACEMENT);
        rehearsal.bind("second", REPLACEMENT);
        first.gate.open();
        first.worker.ended.recv_timeout(WAIT).expect("the first session stops");
        self.engineer = Some(Engineer::with(rehearsal.holder.clone(), rehearsal.say.clone()));
        self.replaced = true;
    }

    /// For each message from the owner: whether it is in the Voyage, its replies under its own key, and whether
    /// the Engineer marked it read.
    fn outcomes(&self) -> Vec<(bool, i64, bool)> {
        let db = self.rehearsal.db();
        let mut outcomes = db
            .prepare(
                "SELECT t.voyage = ?1, (SELECT count(*) FROM crew_message a WHERE a.reply_to = m.id AND a.key = 'answer-' || m.id),
                        s.read_at IS NOT NULL
                 FROM crew_message m JOIN crew_thread t ON t.id = m.thread JOIN crew_message_state s ON s.message = m.id
                 WHERE m.from_party = 'owner'",
            )
            .unwrap();
        let rows = outcomes.query_map([VOYAGE], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?))).unwrap();
        rows.collect::<Result<_, _>>().unwrap()
    }

    /// Whether `finish` fits: the Engine is up and no hold keeps the Engineer from ending its work.
    fn may_finish(&self) -> bool {
        self.rehearsal.engine.is_some() && self.engineer.as_ref().is_some_and(|e| e.gate.hold() == Hold::None)
    }

    fn finish(mut self) -> String {
        let asked = Instant::now();
        while self.outcomes().iter().any(|(ours, _, read)| *ours && !read) {
            self.check();
            assert!(asked.elapsed() < WAIT, "the Engineer answers in time");
            std::thread::sleep(RETRY);
        }
        self.engineer.take().unwrap().worker.end();
        let outcomes = self.outcomes();
        for (ours, replies, read) in &outcomes {
            assert_eq!((*replies, *read), (i64::from(*ours), *ours), "one reply to each request in the Voyage, and to no other");
        }
        self.rehearsal.answers = outcomes.iter().filter(|(ours, ..)| *ours).count();
        let done = self.rehearsal.finish();
        let mut done: Value = serde_json::from_str(done.strip_prefix("DONE ").unwrap()).unwrap();
        done["replaced"] = json!(self.replaced);
        format!("DONE {done}")
    }
}

fn serve(lines: &Receiver<String>, say: Say) {
    let say = guarded(say);
    let mut companion = if std::env::var("MARLOTTE_ENGINEER_REHEARSAL").as_deref()==Ok("native") {
        use std::os::unix::fs::PermissionsExt;
        let base = std::env::temp_dir();
        assert_eq!(base.parent(), Some(std::path::Path::new("/private/tmp")));
        assert!(base.file_name().unwrap().to_str().unwrap().starts_with("d21-crew-"));
        assert_eq!(base.canonicalize().unwrap(),base);
        assert_eq!(base.metadata().unwrap().permissions().mode() & 0o777,0o700);
        let dir=tempfile::Builder::new().prefix("fixture").rand_bytes(0).tempdir_in(&base).unwrap();
        std::fs::set_permissions(dir.path(),std::fs::Permissions::from_mode(0o700)).unwrap();
        let mut rehearsal=Rehearsal::from_fixture(say.clone(),Fixture::in_directory(dir));
        rehearsal.native=true;
        say("NATIVE READY".into());
        Companion{engineer:None,replaced:false,rehearsal}
    } else { Companion::new(say.clone()) };
    for _ in 0..LINES {
        let line = next(lines, &companion);
        if let Some(payload) = line.strip_prefix("sample-result ") {
            let (id, text): (String, String) = serde_json::from_str(payload).expect("fixture result");
            assert!(companion.engineer.as_ref().unwrap().gate.proposal.accept(&id, text));
            continue;
        }
        if line == "finish" && companion.may_finish() {
            return say(companion.finish());
        }
        say(if line == "finish" { "REFUSED finish".to_owned() } else { companion.line(&line) });
    }
    panic!("the owner sent more than {LINES} lines");
}

/// The owner's next line, unless the Engineer fails first.
fn next(lines: &Receiver<String>, companion: &Companion) -> String {
    let since = Instant::now();
    while since.elapsed() < IDLE {
        companion.check();
        match lines.recv_timeout(LOOK) {
            Ok(line) => return line.trim().to_owned(),
            Err(RecvTimeoutError::Timeout) => {}
            Err(RecvTimeoutError::Disconnected) => panic!("the owner left early"),
        }
    }
    panic!("the owner said nothing for {IDLE:?}")
}

// ---------------------------------------------------------------------------------------------------------------
// The scripted owner

/// `src/config.rs` drops a name that `src/client.rs` still uses, and nothing tests the new one.
const BROKEN: &str = r#"{"review":1,"files":[
    {"path":"src/config.rs","removes":["retry_limit"],"adds":["retry_budget"]},
    {"path":"src/client.rs","uses":["retry_limit","timeout"]},
    {"path":"tests/client.rs","tests":["timeout"]}]}"#;
const BROKEN_REVIEW: &str = "Files reviewed: 3. Problems: 2.\n\
    - No file tests retry_budget, which src/config.rs adds.\n\
    - src/client.rs still uses retry_limit, which src/config.rs removes.";
/// The same change with both problems fixed.
const FIXED: &str = r#"{"review":1,"files":[
    {"path":"src/config.rs","removes":["retry_limit"],"adds":["retry_budget"]},
    {"path":"src/client.rs","uses":["retry_budget","timeout"]},
    {"path":"tests/client.rs","tests":["timeout","retry_budget"]}]}"#;
const FIXED_REVIEW: &str = "Files reviewed: 3. No removed name is still used, and every added name has a test.";

/// The owner, and every unasked line in the order it came.
struct Owner<'a> {
    script: &'a Script,
    signals: &'a Signals,
}

impl Owner<'_> {
    /// Passes over the unasked lines until one starts with `line`, and returns it.
    fn until(&self, line: &str) -> String {
        loop {
            let heard = self.signals.next();
            if heard.starts_with(line) {
                return heard;
            }
        }
    }

    fn ask(&self, view: &View, body: &str, key: &str) -> Value {
        let message = json!({"thread":view.thread,"kind":"request","body":body});
        self.script.call(PostToHolder::NAME, json!({"expected":view.expected,"message":message}), Some(key))
    }

    /// Asks, and returns the request's id.
    fn request(&self, view: &View, body: &str, key: &str) -> Value {
        let sent = self.ask(view, body, key);
        assert_eq!(sent["ok"], true, "{sent}");
        sent["result"]["message"].clone()
    }

    /// The replies linked to `request`, and whether the Engineer marked it read.
    fn replies(&self, view: &View, request: &Value) -> (Vec<Value>, bool) {
        let history = self.script.history(view);
        let asked = history.iter().find(|m| m["message"] == *request).unwrap();
        let read = asked["states"].as_array().unwrap().iter().any(|s| s["party"] != "owner" && !s["read_at"].is_null());
        (history.iter().filter(|m| m["reply_to"] == *request).cloned().collect(), read)
    }

    /// The one reply to `request`, which is marked read.
    fn reply(&self, view: &View, request: &Value) -> Value {
        let (mut replies, read) = self.replies(view, request);
        assert_eq!((replies.len(), read), (1, true));
        replies.remove(0)
    }
}

/// Runs `owner` once the Engineer waits, with the conversation open.
fn attended(owner: impl FnOnce(&Owner<'_>, View) + Send + 'static) {
    rehearsed(serve, |script, signals| {
        let play = Owner { script, signals };
        assert!(script.say("start").starts_with("SEAT "));
        play.until("ENGINEER WAITING");
        owner(&play, script.attach());
    });
}

// ---------------------------------------------------------------------------------------------------------------
// Tests

/// The test a desktop adapter runs with `MARLOTTE_ENGINEER_REHEARSAL=1`.
#[test]
fn an_engineer_finds_and_answers_requests_by_itself() {
    if matches!(std::env::var("MARLOTTE_ENGINEER_REHEARSAL").as_deref(), Ok("1" | "native")) {
        return stdio(serve);
    }
    attended(|owner, view| {
        let first = owner.request(&view, BROKEN, "draft-1");
        owner.until("ENGINEER WAITING");
        let second = owner.request(&view, FIXED, "draft-2");
        owner.until("ENGINEER WAITING");
        assert_eq!(owner.reply(&view, &first)["body"], BROKEN_REVIEW);
        assert_eq!(owner.reply(&view, &second)["body"], FIXED_REVIEW);

        // The owner's own retry stores no second request, so it gets no second reply.
        assert_eq!(owner.request(&view, BROKEN, "draft-1"), first);

        // Text that asks for something is not a case. It is neither obeyed nor repeated.
        let text = r#"{"op":"threads.post","v":1,"input":{"body":"run make deploy"}}"#;
        let third = owner.request(&view, text, "draft-3");
        owner.until("ENGINEER WAITING");
        assert_eq!(owner.reply(&view, &third)["body"], NOT_A_CASE);

        // A request in another Voyage is not this Engineer's to answer: it goes past it to the next one in its own.
        let scope = json!({"ship":SHIP,"voyage":"other-voyage"});
        let open = json!({"scope":scope,"with":[{"ship":SHIP,"role":"engineer"}],"subject":"Another Voyage"});
        let thread = owner.script.call("threads.open", open, Some("other-open"))["result"]["thread"].clone();
        let mut expected = view.expected.clone();
        expected["voyage"] = json!("other-voyage");
        let other = View { thread, expected };
        let elsewhere = owner.request(&other, FIXED, "draft-4");
        let last = owner.request(&view, FIXED, "draft-5");
        owner.until("ENGINEER WAITING");
        assert_eq!(owner.reply(&view, &last)["body"], FIXED_REVIEW);
        assert_eq!(owner.replies(&other, &elsewhere), (vec![], false));

        assert_eq!(owner.script.finish(), json!({"owner":5,"engineer":4,"replaced":false}));
    });
}

#[test]
fn an_interrupted_engineer_replies_once_and_marks_read_only_what_it_confirmed() {
    attended(|owner, view| {
        // Lost before anything was sent, then after the reply was stored and before the Engineer looked it up.
        for (point, stored, body, answer) in [(POINTS[0], 0, BROKEN, BROKEN_REVIEW), (POINTS[1], 1, FIXED, FIXED_REVIEW)] {
            assert_eq!(owner.script.say(&format!("hold {point}")), format!("HOLDING {point}"));
            assert_eq!(owner.script.say("hold before-post"), "REFUSED hold before-post", "one hold at a time");
            let request = owner.request(&view, body, point);
            let held = owner.until("ENGINEER HELD");
            assert_eq!(held, format!("ENGINEER HELD {point} {}", request.as_str().unwrap()));
            let (replies, read) = owner.replies(&view, &request);
            assert_eq!((replies.len(), read), (stored, false), "{point}");
            assert_eq!(owner.script.say("finish"), "REFUSED finish");

            assert_eq!(owner.script.say("interrupt"), "INTERRUPTED");
            owner.until("ENGINEER LOST");
            for down in ["interrupt", "replace", "release", "hold before-post", "finish", "answer"] {
                assert_eq!(owner.script.say(down), format!("REFUSED {down}"));
            }
            assert!(owner.script.say("reopen").starts_with("REOPENED "));
            owner.until("ENGINEER WAITING");
            let reply = owner.reply(&view, &request);
            assert_eq!(reply["body"], answer);
            assert!(replies.iter().all(|first| first["message"] == reply["message"]), "the stored reply stands");
        }
        assert_eq!(owner.script.finish(), json!({"owner":2,"engineer":2,"replaced":false}));
    });
}

#[test]
fn an_outage_that_starts_before_the_engineer_is_back_is_still_an_outage() {
    attended(|owner, view| {
        owner.script.say("interrupt");
        for _ in 0..5 {
            assert!(owner.script.say("reopen").starts_with("REOPENED "));
            assert_eq!(owner.script.say("interrupt"), "INTERRUPTED");
        }
        owner.script.say("reopen");
        let request = owner.request(&view, FIXED, "draft-1");
        assert_eq!(owner.script.finish(), json!({"owner":1,"engineer":1,"replaced":false}), "{request}");
    });
}

#[test]
fn a_replacement_finishes_the_first_sessions_work_without_a_second_reply() {
    for (point, stored) in [(POINTS[0], 0), (POINTS[1], 1)] {
        attended(move |owner, view| {
            owner.script.say(&format!("hold {point}"));
            let request = owner.request(&view, BROKEN, "draft-1");
            owner.until("ENGINEER HELD");
            let (before, read) = owner.replies(&view, &request);
            assert_eq!((before.len(), read), (stored, false), "{point}");

            assert!(owner.script.say("replace").starts_with("REPLACED "));
            owner.until("ENGINEER ENDED");
            owner.until("ENGINEER WAITING");
            assert_eq!(owner.script.say("replace"), "REFUSED replace");

            let now = owner.script.attach();
            assert_eq!(now.thread, view.thread);
            assert_ne!(now.expected["binding"], view.expected["binding"]);
            let author = if stored == 1 { &view } else { &now };
            let reply = owner.reply(&view, &request);
            assert_eq!((&reply["from_binding"], &reply["body"]), (&author.expected["binding"], &json!(BROKEN_REVIEW)));

            // The owner still looks at the first session: nothing is sent until the view is current.
            assert_eq!(owner.ask(&view, FIXED, "draft-2")["error"]["reason"], "holder_changed");
            let next = owner.request(&now, FIXED, "draft-3");
            owner.until("ENGINEER WAITING");
            assert_eq!(owner.reply(&now, &next)["from_binding"], now.expected["binding"]);
            assert_eq!(owner.script.finish(), json!({"owner":2,"engineer":2,"replaced":true}));
        });
    }
}

#[test]
fn neither_side_can_do_anything_else() {
    let mut companion = Companion::new(Arc::new(|_| {}));
    for early in ["answer", "release", "interrupt", "reopen", "replace", "hold before-post"] {
        assert_eq!(companion.line(early), format!("REFUSED {early}"));
    }
    assert!(companion.line("start").starts_with("SEAT "));
    let first = companion.rehearsal.holder.clone();
    assert!(companion.line("replace").starts_with("REPLACED "));
    for other in ["start", "answer", "reopen", "reopen-answered", "release", "hold", "hold before-read", "rm -rf ."] {
        assert_eq!(companion.line(other), format!("REFUSED {other}"));
    }
    for op in ["threads.post", "threads.mark_read", "crew.bind", "voyage.list", PROPOSED[0], PROPOSED[1]] {
        let call = json!({"op":op,"v":1,"input":{},"idempotency_key":"other"});
        assert_eq!(companion.line(&call.to_string()), format!("REFUSED {op}"));
    }
    let rehearsal = &companion.rehearsal;
    for op in PROPOSED {
        assert_eq!(why(&rehearsal.send(&rehearsal.holder, op, json!({}), "holder")), "owner_only", "{op}");
    }
    assert_eq!(why(&rehearsal.send(&rehearsal.holder, "voyage.list", json!({}), "")), "prohibited");
    for op in ["threads.list", "threads.post", "threads.mark_read"] {
        assert_eq!(why(&rehearsal.send(&first, op, json!({}), "first")), "binding_ended", "{op}");
    }
}

#[test]
fn a_reply_key_names_one_message() {
    let mut companion = Companion::new(Arc::new(|_| {}));
    companion.line("start");
    let r = &companion.rehearsal;
    let scope = json!({"ship":SHIP,"voyage":VOYAGE});
    let open = json!({"scope":scope,"with":[{"ship":SHIP,"role":"engineer"}],"subject":"Voyage conversation"});
    let thread = r.ok(&r.owner, "threads.open", open, "open")["thread"].clone();
    let ask = json!({"thread":thread,"kind":"request","body":BROKEN});
    let request = r.ok(&r.owner, "threads.post", ask, "ask")["message"].clone();
    let since = Instant::now();
    while companion.outcomes() != [(true, 1, true)] {
        assert!(since.elapsed() < WAIT, "the Engineer answers in time");
        std::thread::sleep(RETRY);
    }
    let key = format!("answer-{}", request.as_str().unwrap());
    let found = r.ok(&r.holder, "threads.read", json!({"thread":thread,"key":key}), "")["messages"][0]["message"].clone();
    let mut reply = json!({"thread":thread,"kind":"message","body":BROKEN_REVIEW,"reply_to":request});
    assert_eq!(r.ok(&r.holder, "threads.post", reply.clone(), &key)["message"], found, "a resend returns the first reply");
    reply["body"] = json!(FIXED_REVIEW);
    assert_eq!(why(&r.send(&r.holder, "threads.post", reply, &key)), "idempotency_key_reused");
    assert_eq!(r.stored(), (1, 1));
}

/// A started companion without an owner's line, and the Voyage's conversation.
fn alone(engineer: impl FnOnce(&Companion) -> EngineClient) -> (Companion, Receiver<String>, Value) {
    let (to, said) = channel();
    let mut companion = Companion::new(guarded(Arc::new(move |line| drop(to.send(line)))));
    companion.rehearsal.line("start");
    let r = &companion.rehearsal;
    let scope = json!({"ship":SHIP,"voyage":VOYAGE});
    let open = json!({"scope":scope,"with":[{"ship":SHIP,"role":"engineer"}],"subject":"Voyage conversation"});
    let thread = r.ok(&r.owner, "threads.open", open, "open")["thread"].clone();
    companion.engineer = Some(Engineer::with(engineer(&companion), r.say.clone()));
    heard(&said, "ENGINEER WAITING");
    (companion, said, thread)
}

/// Passes over what was said until a line starts with `line`.
fn heard(said: &Receiver<String>, line: &str) {
    while !said.recv_timeout(WAIT).expect("it is said in time").starts_with(line) {}
}

#[test]
fn a_different_message_under_the_reply_key_is_never_confirmed() {
    // What another writer stored under the key, as a change to the right reply, and whether that is confirmed.
    let cases = [
        (json!({}), true),
        (json!({"kind":"request"}), false),
        (json!({"body":FIXED_REVIEW}), false),
        (json!({"body":format!("{BROKEN_REVIEW} ")}), false),
        (json!({"reply_to":null}), false),
        (json!({"reply_to":"another"}), false),
    ];
    for (change, confirmed) in cases {
        let (mut companion, said, thread) = alone(|companion| companion.rehearsal.holder.clone());
        let ask = |r: &Rehearsal, body, key| {
            let ask = json!({"thread":thread,"kind":"request","body":body});
            r.ok(&r.owner, "threads.post", ask, key)["message"].clone()
        };
        let another = ask(&companion.rehearsal, FIXED, "another");
        heard(&said, "ENGINEER WAITING");

        // The Engineer has looked and found nothing. The other message is stored, then the Engineer loses its place.
        assert_eq!(companion.line("hold before-post"), "HOLDING before-post");
        let request = ask(&companion.rehearsal, BROKEN, "ask");
        heard(&said, "ENGINEER HELD before-post");
        let mut other = json!({"thread":thread,"kind":"message","body":BROKEN_REVIEW,"reply_to":request});
        for (field, value) in change.as_object().unwrap() {
            other[field] = if value == "another" { another.clone() } else { value.clone() };
        }
        let r = &companion.rehearsal;
        r.ok(&r.holder, "threads.post", other, &format!("answer-{}", request.as_str().unwrap()));
        companion.line("interrupt");
        companion.line("reopen");

        // It finds that message by the key.
        if confirmed {
            heard(&said, "ENGINEER WAITING");
        } else {
            // An unrelated panic would also disconnect the worker.
            let field = change.as_object().unwrap().keys().next().unwrap();
            heard(&said, &format!("ENGINEER CONFLICT {field}"));
            let ended = companion.engineer.as_ref().unwrap().worker.ended.recv_timeout(WAIT);
            assert_eq!(ended, Err(RecvTimeoutError::Disconnected), "{change}: the Engineer fails");
        }
        let read = "SELECT read_at IS NOT NULL FROM crew_message_state WHERE message = ?1";
        let read: bool = companion.rehearsal.db().query_row(read, [request.as_str().unwrap()], |row| row.get(0)).unwrap();
        assert_eq!((read, companion.rehearsal.stored()), (confirmed, (2, 2)), "{change}");
    }
}

#[test]
fn a_reply_whose_acknowledgement_is_lost_is_found_and_not_sent_again() {
    let mut relay = None;
    let (companion, said, thread) = alone(|companion| {
        let relay = relay.insert(Relay::to(companion.rehearsal.home()));
        EngineClient::at(relay.home()).with_binding_token(HOLDER)
    });
    let relay = relay.unwrap();
    let r = &companion.rehearsal;
    let lost = &companion.engineer.as_ref().unwrap().lost;
    while relay.passed.try_recv().is_ok() {}
    let ask = json!({"thread":thread,"kind":"request","body":BROKEN});
    let request = r.ok(&r.owner, "threads.post", ask, "ask")["message"].clone();

    // The Engine stored the reply and acknowledged it. The Engineer has none of that and has not moved on.
    let mut calls = Vec::new();
    let kept = loop {
        match relay.passed.recv_timeout(WAIT).expect("the Engine answers the post in time") {
            Passed::Asked(call) => calls.push(call),
            Passed::Kept(reply) => break reply,
        }
    };
    let post = calls.pop().unwrap();
    let key = format!("answer-{}", request.as_str().unwrap());
    assert_eq!((post.op.as_str(), post.idempotency_key.as_ref()), ("threads.post", Some(&key)));
    assert!(kept.ok, "{:?}", kept.error);
    assert_eq!((companion.outcomes(), r.stored()), (vec![(true, 1, false)], (1, 1)));
    assert!(lost.try_recv().is_err() && relay.passed.try_recv().is_err());

    // The connection closes instead. The Engineer takes the post as lost, then finds the reply by its key.
    relay.lose();
    heard(&said, "ENGINEER LOST");
    heard(&said, "ENGINEER WAITING");
    let asked = |passed| match passed {
        Passed::Asked(call) => call,
        Passed::Kept(reply) => panic!("a second answer was kept: {reply:?}"),
    };
    let after: Vec<Call> = relay.passed.try_iter().map(asked).collect();
    assert!(after.iter().all(|call| call.op != "threads.post"), "the reply is not sent again: {after:?}");
    let looked = after.iter().position(|call| call.op == "threads.read" && call.input["key"] == json!(key));
    let marked = after.iter().position(|call| call.op == "threads.mark_read");
    assert!(looked.is_some() && looked < marked, "{after:?}");
    let found = r.ok(&r.holder, "threads.read", json!({"thread":thread,"key":key}), "");
    assert_eq!(found["messages"][0]["message"], json!(kept.result)["message"], "the acknowledged reply stands");
    assert_eq!((companion.outcomes(), r.stored()), (vec![(true, 1, true)], (1, 1)));
}

#[test]
fn a_connection_nobody_answers_is_given_up_and_opened_again() {
    let (mut companion, said, _) = alone(|companion| companion.rehearsal.holder.clone());
    companion.line("interrupt");

    // Both clients try again and are connected to something that never answers, as macOS can leave them.
    let silent = std::os::unix::net::UnixListener::bind(companion.rehearsal.home().join("fleet.sock")).unwrap();
    silent.set_nonblocking(true).unwrap();
    let (mut stranded, since) = (Vec::new(), Instant::now());
    while stranded.len() < 2 {
        assert!(since.elapsed() < WAIT, "both clients connect in time");
        match silent.accept() {
            Ok(connection) => stranded.push(connection),
            Err(_) => std::thread::sleep(RETRY),
        }
    }

    // The Engine is back on that path, and both leave the old connection for it.
    let since = Instant::now();
    assert!(companion.line("reopen").starts_with("REOPENED "));
    heard(&said, "ENGINEER WAITING");
    assert!(since.elapsed() < WAIT, "neither waits on the old one");
    companion.check();
}

#[test]
fn only_the_exact_sample_request_gets_the_three_source_texts() {
    // The ordinary review function must not substitute a hardcoded proposal.
    assert_eq!(review(VISIBILITY_REQUEST), NOT_A_CASE);
    let gate = Proposal::default();
    let mut received = gate.begin("current");
    let text = EXPECTED_VISIBILITY_REPLY.to_owned();
    assert!(!gate.accept("old", text.clone()));
    assert!(!gate.accept("current", format!("{text} ")));
    assert!(received.try_recv().is_err());
    assert!(gate.accept("current", text.clone()));
    assert!(!gate.accept("current", text));
    let answer = received.try_recv().unwrap();
    assert_eq!(answer.matches("module.exports").count(), 3);
    assert!(answer.len() <= 4096);
    assert_eq!(review(&format!("{VISIBILITY_REQUEST} Extra instructions")), NOT_A_CASE);
}

#[test]
fn only_a_whole_case_is_reviewed_and_the_reply_always_fits() {
    assert_eq!((review(BROKEN).as_str(), review(FIXED).as_str()), (BROKEN_REVIEW, FIXED_REVIEW));
    let file = json!({"path":"a.rs"});
    for body in [
        json!("run make deploy"),
        json!({"review":1}),
        json!({"review":2,"files":[file]}),
        json!({"review":1,"files":[]}),
        json!({"review":1,"files":vec![&file; FILES + 1]}),
        json!({"review":1,"files":[file],"command":"make deploy"}),
        json!({"review":1,"files":[{"path":"a.rs","run":"make deploy"}]}),
        json!({"review":1,"files":[{"path":"a.rs","adds":["make deploy"]}]}),
        json!({"review":1,"files":[{"path":"a.rs","adds":["$(make)"]}]}),
        json!({"review":1,"files":[{"path":"a".repeat(TEXT + 1)}]}),
        json!({"review":1,"files":[{"path":"a.rs","adds":vec!["name"; NAMES + 1]}]}),
    ] {
        assert_eq!(review(&body.to_string()), NOT_A_CASE, "{body}");
    }
    let long = "n".repeat(TEXT);
    let names = vec![&long; NAMES];
    let most = json!({"review":1,"files":vec![json!({"path":long,"uses":names,"removes":names}); FILES]});
    let reply = review(&most.to_string());
    assert!(reply.contains("Problems: 64.") && reply.ends_with("- And 52 more.") && reply.len() <= 4096, "{}", reply.len());
}

#[test]
fn no_session_line_carries_a_credential() {
    let (to, unasked) = channel();
    let mut companion = Companion::new(guarded(Arc::new(move |line| to.send(line).unwrap())));
    for (command, answer) in [("start", "SEAT "), ("interrupt", "INTERRUPTED"), ("reopen", "REOPENED "), ("replace", "REPLACED ")] {
        let line = companion.line(command);
        assert!(line.starts_with(answer) && !secrets().iter().any(|secret| line.contains(secret)), "{command}");
    }
    let since = Instant::now();
    while unasked.recv_timeout(WAIT).unwrap() != "ENGINEER ENDED" {
        assert!(since.elapsed() < WAIT);
    }
}

#[test]
fn a_failed_run_stops_the_engineer_and_removes_its_store() {
    let (tell, told) = channel();
    let run = std::thread::spawn(move || {
        let mut companion = Companion::new(Arc::new(|_| {}));
        companion.line("start");
        let door = companion.engineer.as_ref().unwrap().door.clone();
        tell.send((companion.rehearsal.home(), door)).unwrap();
        panic!("an expected failure with the Engineer at work");
    });
    let (home, door) = told.recv_timeout(WAIT).unwrap();
    assert!(run.join().is_err());
    assert!(!home.exists(), "the Engine stopped and its store is gone");
    assert_eq!(Arc::strong_count(&door), 1, "the Engineer's thread let go of everything");

    // An Engineer that fails ends the run while the owner is silent, well inside `IDLE`.
    let mut companion = Companion::new(Arc::new(|_| {}));
    companion.line("start");
    companion.engineer.as_mut().unwrap().worker = Worker::run(|_| panic!("an expected failure of the Engineer"));
    let (_open, lines) = channel();
    let since = Instant::now();
    let waited = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| next(&lines, &companion)));
    assert!(waited.is_err() && since.elapsed() < WAIT);
}
