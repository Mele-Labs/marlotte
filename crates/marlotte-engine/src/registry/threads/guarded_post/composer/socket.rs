//! The composer's Engine behind its real socket, so a desktop test loses and regains an actual connection.
//!
//! A disposable Engine with the three proposed operations is served by `marlotte-engined`'s own `Server` on
//! `<temporary home>/fleet.sock`. The owner's calls, the owner's event stream and the Engineer's answer are three
//! `EngineClient` uses of that socket. This process holds both synthetic identities. A line
//! that contains either token or its hash fails the test and is never written.
//!
//! With `MARLOTTE_SOCKET_REHEARSAL=1` the lines are stdin and stdout, for a desktop adapter. Otherwise a thread in
//! this test plays the owner and nothing reads stdin. Every line read gets exactly one answer, in order:
//!
//! | The owner writes | The harness answers |
//! |---|---|
//! | `start` | `SEAT <entry>`, the `crew.roles` entry of `engineer`, once the Engine listens |
//! | a `Call` as JSON, `v` 1, for an operation in [`SERVED`] | `RESULT <Reply>`, or `UNREACHABLE <op>` when no Engine answers |
//! | a `Call` for any other operation | `REFUSED <op>`. It is never sent |
//! | `answer` | `ANSWERED <message>`. The Engineer read the owner's last request and replied to it |
//! | `interrupt` | `INTERRUPTED`. The Engine stopped and its store is closed |
//! | `reopen` | `REOPENED <entry>`. A new Engine on the same store listens |
//! | `reopen-answered` | `ANSWERED <message>`. As `reopen`, with the answer posted before the owner's stream returns |
//! | `finish` | `DONE {"owner":n,"engineer":n}`, the messages stored from each, and the test ends |
//!
//! A command that does not fit the current state is `REFUSED <command>`. Three lines come unasked, all from what
//! the owner's stream saw on the socket:
//!
//! | Line | Meaning |
//! |---|---|
//! | `CONNECTED` | The stream opened from its last cursor. Always before the answer to the command that caused it |
//! | `DISCONNECTED <code>` | The stream ended: the Engine's close code, or `broken`. Always before `INTERRUPTED` |
//! | `WAKE <thread>` | A committed message to the owner. It is a hint to read, at any time |
//!
//! A line that is not a `Call`, more than [`LINES`] lines, [`IDLE`] without a line or an early end of input fails
//! the test. Every wait inside it ends after [`WAIT`].

use std::path::{Path, PathBuf};
use std::sync::mpsc::RecvTimeoutError;
use std::sync::Arc;
use std::time::Duration;

use marlotte_engine_api::Cursor;
use marlotte_engine_client::{ClientError, EngineClient, StreamItem};
use tokio::runtime::{Builder, Runtime};
use tokio::sync::{oneshot, Mutex};
use tokio::time::{sleep, timeout};

use super::*;
use crate::instance::Instance;
use crate::server::Server;

mod engineer;

const WAIT: Duration = Duration::from_secs(5);
/// How long a stream may take to open, or the Engineer's call to answer, before it counts as lost. macOS can leave a
/// connection made while a listener closes open with nobody at the other end, so a client that tries again at once,
/// as both here do, sometimes waits on one for good. Short enough to try again within [`WAIT`].
const STRANDED: Duration = Duration::from_secs(2);
const IDLE: Duration = Duration::from_secs(60);
const RETRY: Duration = Duration::from_millis(50);
/// The Engineer's credential, only ever presented on the socket.
const HOLDER: &str = "temporary fixture engineer";
/// The Engineer's public name, which `SEAT`, `REOPENED` and `crew.roles` show.
const LABEL: &str = "first";
/// The credential of the Engineer who takes over in [`engineer`]. The lines above never bind it.
const REPLACEMENT: &str = "temporary fixture replacement";
const PROPOSED: [&str; 3] = ["authority.preview_messaging_limit", "authority.limit_to_messaging", PostToHolder::NAME];

type Say = Arc<dyn Fn(String) + Send + Sync>;

/// Every token and its hash.
fn secrets() -> Vec<String> {
    let tokens = [std::str::from_utf8(OWNER).unwrap(), HOLDER, REPLACEMENT];
    tokens.iter().flat_map(|token| [(*token).to_owned(), sha256_hex(token.as_bytes())]).collect()
}

/// `say` for lines without a secret. Any other line fails the test, which does not repeat it.
fn guarded(say: Say) -> Say {
    let secrets = secrets();
    Arc::new(move |line| {
        assert!(!secrets.iter().any(|secret| line.contains(secret)), "a line to the owner contains a credential");
        say(line);
    })
}

fn runtime() -> Runtime {
    Builder::new_current_thread().enable_all().build().unwrap()
}

/// A thread that ends when told to, or when dropped.
struct Worker<T> {
    stop: Option<oneshot::Sender<()>>,
    ended: Receiver<T>,
}

impl<T: Send + 'static> Worker<T> {
    fn run(work: impl FnOnce(oneshot::Receiver<()>) -> T + Send + 'static) -> Self {
        let (stop, stopped) = oneshot::channel();
        let (end, ended) = channel();
        std::thread::spawn(move || drop(end.send(work(stopped))));
        Self { stop: Some(stop), ended }
    }

    fn end(mut self) -> T {
        drop(self.stop.take());
        self.ended.recv_timeout(WAIT).expect("the worker stops when told")
    }
}

impl<T> Drop for Worker<T> {
    fn drop(&mut self) {
        if self.stop.take().is_some() {
            let _ = self.ended.recv_timeout(WAIT);
        }
    }
}

// ---------------------------------------------------------------------------------------------------------------
// The Engine

/// Serves `engine` on its home's socket until the worker ends, which closes the store and frees the home's lock.
fn listen(engine: Engine) -> Worker<std::io::Result<()>> {
    let (ready, listening) = channel();
    let worker = Worker::run(move |stopped| {
        let runtime = runtime();
        let served = runtime.block_on(async move {
            let instance = Instance::acquire(engine.home())?.expect("no other Engine has this home");
            let server = Server::bind(Arc::new(engine), instance)?;
            ready.send(()).unwrap();
            server.run(async { drop(stopped.await) }).await
        });
        drop(runtime);
        served
    });
    if listening.recv_timeout(WAIT).is_err() {
        panic!("the Engine did not listen: {:?}", worker.end());
    }
    worker
}

/// A shipped Engine on the store in `home`, whose last one has stopped, knowing the synthetic owner.
fn reopened(home: &Path) -> Engine {
    // Only this test's fresh TempDir. The generated file is removed unread, as in Fixture::another.
    std::fs::remove_file(home.join("private/owner.token")).unwrap();
    let engine = Engine::open(home).unwrap();
    let db = Connection::open(home.join("fleet.sqlite")).unwrap();
    assert_eq!(db.execute("UPDATE crew_owner SET token_sha256 = ?1 WHERE singleton = 1", [sha256_hex(OWNER)]).unwrap(), 1);
    engine
}

// ---------------------------------------------------------------------------------------------------------------
// The owner's event stream

struct Watch {
    worker: Worker<()>,
    /// True for each `CONNECTED` written and false for each `DISCONNECTED`.
    seen: Receiver<bool>,
    /// Held by the stream while it tries to connect. Whoever else holds it keeps the owner away.
    door: Arc<Mutex<()>>,
}

impl Watch {
    fn over(owner: EngineClient, say: Say) -> Self {
        let (see, seen) = channel();
        let door = Arc::new(Mutex::new(()));
        let entry = door.clone();
        let worker = Worker::run(move |stopped| {
            runtime().block_on(async move {
                tokio::select! {
                    _ = stopped => {}
                    () = follow(&owner, &say, &see, &entry) => {}
                }
            });
        });
        Self { worker, seen, door }
    }

    fn expect(&self, connected: bool) {
        assert_eq!(self.seen.recv_timeout(WAIT), Ok(connected), "the owner's stream");
    }
}

/// Reads the stream, and opens it again from the last cursor whenever it ends.
async fn follow(owner: &EngineClient, say: &Say, see: &Sender<bool>, door: &Mutex<()>) {
    let mut cursor: Option<Cursor> = None;
    loop {
        let entering = door.lock().await;
        let mut stream = match timeout(STRANDED, owner.events(cursor)).await {
            Ok(Ok(stream)) => stream,
            failed => {
                if let Ok(Err(error)) = failed {
                    assert!(error.is_unreachable() || matches!(error, ClientError::Transport(_)), "{error:?}");
                }
                drop(entering);
                sleep(RETRY).await;
                continue;
            }
        };
        say("CONNECTED".to_owned());
        see.send(true).unwrap();
        drop(entering);
        let code = loop {
            match stream.next().await {
                Some(Ok(StreamItem::Event(event))) => {
                    cursor = Some(event.cursor);
                    if event.kind == "thread.posted" && event.data["to"] == json!(["owner"]) {
                        say(format!("WAKE {}", event.data["thread"].as_str().unwrap()));
                    }
                }
                Some(Ok(StreamItem::Control(other))) => panic!("nothing is pruned from a new store: {other:?}"),
                Some(Err(ClientError::Closed { code, .. })) => break code.to_string(),
                Some(Err(ClientError::Transport(_))) | None => break "broken".to_owned(),
                Some(Err(error)) => panic!("{error:?}"),
            }
        };
        say(format!("DISCONNECTED {code}"));
        see.send(false).unwrap();
    }
}

// ---------------------------------------------------------------------------------------------------------------
// The harness

struct Rehearsal {
    // Dropped in this order: the stream, the Engine, then the folder both use.
    watch: Option<Watch>,
    engine: Option<Worker<std::io::Result<()>>>,
    /// The Engine before `start`.
    unopened: Option<Engine>,
    runtime: Runtime,
    owner: EngineClient,
    native: bool,
    dialogue: Option<marlotte_engine_client::owner_dialogue::OwnerDialogue>,
    holder: EngineClient,
    say: Say,
    /// The owner's stored messages by key.
    posted: HashMap<String, Value>,
    /// The owner's last request and its thread, until it is answered.
    unanswered: Option<(Value, Value)>,
    answers: usize,
    dir: tempfile::TempDir,
}

impl Rehearsal {
    fn new(say: Say) -> Self {
        Self::from_fixture(say, Fixture::new())
    }

    fn from_fixture(say: Say, fixture: Fixture) -> Self {
        let Fixture { dir, engine, .. } = fixture;
        let at = EngineClient::at(dir.path());
        Self {
            native: false,
            dialogue: None,
            watch: None,
            engine: None,
            unopened: Some(engine),
            runtime: runtime(),
            owner: at.clone().with_owner_token(std::str::from_utf8(OWNER).unwrap()),
            holder: at.with_binding_token(HOLDER),
            say,
            posted: HashMap::new(),
            unanswered: None,
            answers: 0,
            dir,
        }
    }

    fn home(&self) -> PathBuf {
        self.dir.path().to_owned()
    }

    fn db(&self) -> Connection {
        Connection::open(self.home().join("fleet.sqlite")).unwrap()
    }

    fn call(&self, who: &EngineClient, call: Call) -> Result<Reply, ClientError> {
        self.runtime.block_on(async { timeout(WAIT, who.call(call)).await }).expect("a call ends in time")
    }

    fn send(&self, who: &EngineClient, op: &str, input: Value, key: &str) -> Reply {
        self.call(who, Call::new(op, input).with_idempotency_key(key)).unwrap()
    }

    fn ok(&self, who: &EngineClient, op: &str, input: Value, key: &str) -> Value {
        let reply = self.send(who, op, input, key);
        assert!(reply.ok, "{op}: {:?}", reply.error);
        reply.result.unwrap()
    }

    fn seat(&self) -> Value {
        let roster = self.ok(&self.owner, "crew.roles", json!({"scope":{"ship":SHIP}}), "");
        roster["roles"].as_array().unwrap().iter().find(|r| r["name"] == "engineer").unwrap().clone()
    }

    /// The Engineer may use threads and nothing else, by its rules and by an attempt.
    fn restricted(&self) {
        authority::assert_messaging_role(&self.db(), self.seat()["role"]["id"].as_str().unwrap());
        assert_eq!(why(&self.send(&self.holder, "voyage.list", json!({}), "")), "prohibited");
    }

    /// Restricts the role before its first claim, as the owner's menu must, then binds the Engineer. All of it
    /// goes over the socket, and none of it can be asked for on the owner's lines.
    fn start(&mut self, engine: Engine) -> String {
        self.engine = Some(listen(engine));
        let owner = &self.owner;
        let title = json!({"scope":{"ship":SHIP},"role":"engineer","title":"Engineer"});
        self.ok(owner, "crew.register", title, "register");
        let role = self.seat()["role"]["id"].clone();
        let preview = self.ok(owner, PROPOSED[0], json!({"role":role}), "");
        let limited = self.ok(owner, PROPOSED[1], json!({"role":role,"pin":preview["pin"]}), "limit");
        assert_eq!(limited["first_binding"], preview["proposal"]["after"]);
        self.bind(LABEL, HOLDER);
        let watch = Watch::over(self.owner.clone(), self.say.clone());
        watch.expect(true);
        self.watch = Some(watch);
        format!("SEAT {}", self.seat())
    }

    /// Binds the session that holds `token` as the Engineer, in place of any other.
    fn bind(&self, label: &str, token: &str) {
        let claim = json!({"scope":{"ship":SHIP},"role":"engineer","provider":"Fixture","harness":"Test","label":label,
            "token_sha256":sha256_hex(token.as_bytes())});
        let session = EngineClient::at(self.home()).with_caller("agent:engineer");
        let claim = self.ok(&session, "crew.claim", claim, &format!("claim-{label}"));
        let bind = json!({"claim":claim["claim"],"code":claim["code"]});
        self.ok(&self.owner, "crew.bind", bind, &format!("bind-{label}"));
        self.restricted();
    }

    /// The one line that answers `line`.
    fn line(&mut self, line: &str) -> String {
        let (live, started) = (self.engine.is_some(), self.watch.is_some());
        match line {
            "start" => match self.unopened.take() {
                Some(engine) => self.start(engine),
                None => "REFUSED start".to_owned(),
            },
            "interrupt" if live => {
                self.engine.take().unwrap().end().unwrap();
                self.watch.as_ref().unwrap().expect(false);
                "INTERRUPTED".to_owned()
            }
            "reopen" if started && !live => {
                self.reopen();
                self.watch.as_ref().unwrap().expect(true);
                format!("REOPENED {}", self.seat())
            }
            "reopen-answered" if started && !live && self.unanswered.is_some() => {
                let door = self.watch.as_ref().unwrap().door.clone();
                let away = door.blocking_lock();
                self.reopen();
                let answered = self.answer();
                assert!(self.watch.as_ref().unwrap().seen.try_recv().is_err(), "the owner is still away");
                drop(away);
                self.watch.as_ref().unwrap().expect(true);
                answered
            }
            "answer" if live && self.unanswered.is_some() => self.answer(),
            "interrupt" | "reopen" | "reopen-answered" | "answer" => format!("REFUSED {line}"),
            _ => self.pass(line),
        }
    }

    /// Opens a new Engine on the same store, with the same Engineer, rules and messages.
    fn reopen(&mut self) {
        let messages = self.stored();
        self.engine = Some(listen(reopened(&self.home())));
        self.restricted();
        assert_eq!(self.stored(), messages);
    }

    fn pass(&mut self, line: &str) -> String {
        assert!(!self.native, "native conversation must use the socket directly");
        let call: Call = serde_json::from_str(line).unwrap();
        assert_eq!(call.v, Some(1));
        let op = call.op.clone();
        if !SERVED.contains(&op.as_str()) {
            return format!("REFUSED {op}");
        }
        let post = (op == PostToHolder::NAME)
            .then(|| (call.idempotency_key.clone().expect("a guarded post carries a key"), call.input["message"]["thread"].clone()));
        let reply = if let Some(route) = &mut self.dialogue {
            self.runtime.block_on(route.send(call)).expect("verified owner conversation reply")
        } else {
            match self.call(&self.owner, call) {
                Ok(reply) => reply,
                Err(error) if error.is_unreachable() => return format!("UNREACHABLE {op}"),
                Err(error) => panic!("{op}: {error:?}"),
            }
        };
        if let (Some((key, thread)), true) = (post, reply.ok) {
            let message = json!(reply.result)["message"].clone();
            match self.posted.get(&key) {
                Some(first) => assert_eq!(first, &message, "one key names one message"),
                None => {
                    self.posted.insert(key, message.clone());
                    self.unanswered = Some((thread, message));
                }
            }
        }
        format!("RESULT {}", json!(reply))
    }

    /// The Engineer reads the owner's last request, then posts the linked answer with the shipped operation.
    fn answer(&mut self) -> String {
        let (thread, request) = self.unanswered.take().unwrap();
        let page = self.ok(&self.holder, "threads.read", json!({ "thread": thread }), "");
        assert!(page["messages"].as_array().unwrap().iter().any(|m| m["message"] == request && m["from"] == "owner"));
        let body = match self.answers {
            0 => ANSWER,
            1 => "The API review passed. After restart, the draft came back but the last reply was missing.",
            _ => "I can check those once you approve the run.",
        };
        let reply = json!({"thread":thread,"kind":"message","body":body,"reply_to":request});
        let answer = self.ok(&self.holder, "threads.post", reply, &format!("answer-{}", request.as_str().unwrap()));
        self.answers += 1;
        format!("ANSWERED {}", answer["message"].as_str().unwrap())
    }

    /// The messages stored from the owner and from the Engineer.
    fn stored(&self) -> (usize, usize) {
        let count = |sql| self.db().query_row(sql, [], |r| r.get::<_, i64>(0)).unwrap() as usize;
        (
            count("SELECT count(*) FROM crew_message WHERE from_party = 'owner'"),
            count("SELECT count(*) FROM crew_message WHERE from_party != 'owner'"),
        )
    }

    fn finish(mut self) -> String {
        self.restricted();
        let (owner, engineer) = self.stored();
        if self.native {
            // The native addon posts directly to the Engine socket. No post
            // request is routed through this test process's command pipe.
            assert!(self.posted.is_empty());
            assert_eq!((owner, engineer), (4, 4));
            assert_eq!(self.answers, 4);
            let confirmed:i64=self.db().query_row(
                "SELECT count(*) FROM receipts WHERE op='threads.post_to_holder' AND outcome='ok' AND owner_channel='file'",
                [], |r|r.get(0)).unwrap();
            assert_eq!(confirmed,4,"each committed request has an authenticated guarded receipt");
        } else {
            assert_eq!((owner, engineer), (self.posted.len(), self.answers));
        }
        self.watch.take().unwrap().worker.end();
        self.engine.take().unwrap().end().unwrap();
        assert!(!self.home().join("fleet.sock").exists());
        format!("DONE {}", json!({"owner":owner,"engineer":engineer}))
    }
}

fn serve(lines: &Receiver<String>, say: Say) {
    let say = guarded(say);
    let mut rehearsal = Rehearsal::new(say.clone());
    for _ in 0..LINES {
        let line = match lines.recv_timeout(IDLE) {
            Ok(line) => line.trim().to_owned(),
            Err(RecvTimeoutError::Timeout) => panic!("the owner said nothing for {IDLE:?}"),
            Err(RecvTimeoutError::Disconnected) => panic!("the owner left early"),
        };
        if line == "finish" && rehearsal.engine.is_some() {
            return say(rehearsal.finish());
        }
        say(if line == "finish" { "REFUSED finish".to_owned() } else { rehearsal.line(&line) });
    }
    panic!("the owner sent more than {LINES} lines");
}

/// Plays `run` over stdin and stdout.
fn stdio(run: fn(&Receiver<String>, Say)) {
    let (to, lines) = channel();
    std::thread::spawn(move || {
        for line in std::io::stdin().lines() {
            if to.send(line.unwrap()).is_err() {
                break;
            }
        }
    });
    // The test runner leaves its own line open, so every line starts on a new one.
    run(
        &lines,
        Arc::new(|line| {
            println!("\n{line}");
            std::io::stdout().flush().unwrap();
        }),
    );
}

// ---------------------------------------------------------------------------------------------------------------
// The scripted owner

/// What the owner's stream reported, apart from the answers [`Script`] reads.
struct Signals(Receiver<String>);

impl Signals {
    fn next(&self) -> String {
        self.0.recv_timeout(WAIT).expect("the stream reports in time")
    }

    fn none(&self) {
        assert_eq!(self.0.try_recv().ok(), None);
    }
}

/// Plays `run` against `owner` on a thread of its own.
fn rehearsed(run: fn(&Receiver<String>, Say), owner: impl FnOnce(&Script, &Signals) + Send + 'static) {
    let (to, lines) = channel();
    let (answers, from) = channel();
    let (signals, seen) = channel();
    let owner = std::thread::spawn(move || owner(&Script { to, from }, &Signals(seen)));
    let say: Say = Arc::new(move |line| {
        let unasked = ["CONNECTED", "DISCONNECTED ", "WAKE ", "ENGINEER "].iter().any(|kind| line.starts_with(kind));
        let _ = if unasked { &signals } else { &answers }.send(line);
    });
    run(&lines, say);
    owner.join().unwrap();
}

// ---------------------------------------------------------------------------------------------------------------
// Tests

/// The test a desktop adapter runs with `MARLOTTE_SOCKET_REHEARSAL=1`.
#[test]
fn a_lost_connection_resumes_with_the_answer_posted_while_it_was_down() {
    if std::env::var("MARLOTTE_SOCKET_REHEARSAL").as_deref() == Ok("1") {
        return stdio(serve);
    }
    rehearsed(serve, |owner, stream| {
        let roles = json!({"op":"crew.roles","v":1,"input":{"scope":{"ship":SHIP}}}).to_string();
        assert_eq!(owner.say(&roles), "UNREACHABLE crew.roles", "nothing listens yet");
        for early in ["interrupt", "reopen", "reopen-answered", "answer", "finish"] {
            assert_eq!(owner.say(early), format!("REFUSED {early}"));
        }

        let seat: Value = serde_json::from_str(owner.say("start").strip_prefix("SEAT ").unwrap()).unwrap();
        assert_eq!(stream.next(), "CONNECTED");
        let view = owner.attach();
        assert_eq!(seat["holder"]["binding"], view.expected["binding"]);
        assert!(seat["holder"].to_string().contains(LABEL), "the label is public");
        let wake = format!("WAKE {}", view.thread.as_str().unwrap());

        // Connected: the answer's commit reaches the owner through the socket.
        assert_eq!(owner.post(&view, "draft-1")["ok"], true);
        let first = owner.say("answer");
        assert_eq!(stream.next(), wake);
        assert_eq!(owner.say("answer"), "REFUSED answer", "it is answered");

        // The Engine stops with a request waiting. The stream ends and calls find nothing.
        let sent = owner.post(&view, "draft-2");
        assert_eq!(sent["ok"], true, "{sent}");
        stream.none();
        assert_eq!(owner.say("interrupt"), "INTERRUPTED");
        assert_eq!(stream.next(), "DISCONNECTED 1001");
        assert_eq!(owner.say(&roles), "UNREACHABLE crew.roles");
        for down in ["start", "interrupt", "answer", "finish"] {
            assert_eq!(owner.say(down), format!("REFUSED {down}"));
        }

        // The answer commits before the owner's stream returns, which finds it from the last cursor, once.
        let second = owner.say("reopen-answered");
        assert_eq!((stream.next(), stream.next()), ("CONNECTED".to_owned(), wake.clone()));
        let restarted = owner.attach();
        assert_eq!((&restarted.thread, &restarted.expected), (&view.thread, &view.expected));
        assert_eq!(owner.post(&restarted, "draft-2"), sent, "the same call returns the first reply");

        // A second loss replays nothing.
        assert_eq!(owner.say("interrupt"), "INTERRUPTED");
        assert_eq!(stream.next(), "DISCONNECTED 1001");
        let again: Value = serde_json::from_str(owner.say("reopen").strip_prefix("REOPENED ").unwrap()).unwrap();
        assert_eq!((again, stream.next()), (seat, "CONNECTED".to_owned()));
        assert_eq!(owner.post(&restarted, "draft-3")["ok"], true);
        let third = owner.say("answer");
        assert_eq!(stream.next(), wake);

        let history = owner.history(&restarted);
        let answers: Vec<_> = history.iter().filter(|m| m["from"] != "owner").map(|m| m["message"].as_str().unwrap()).collect();
        assert_eq!(answers, [&first, &second, &third].map(|line| line.strip_prefix("ANSWERED ").unwrap()));
        assert_eq!(owner.finish(), json!({"owner":3,"engineer":3}));
        stream.none();
    });
}

#[test]
fn another_operation_is_never_sent_and_the_engineer_cannot_use_the_proposed_ones() {
    let mut rehearsal = Rehearsal::new(Arc::new(|_| {}));
    assert!(rehearsal.line("start").starts_with("SEAT "));
    let written = |r: &Rehearsal| {
        ["crew_message", "receipts", "idempotency", "events", "authority_authorization"]
            .map(|t| r.db().query_row(&format!("SELECT count(*) FROM {t}"), [], |row| row.get::<_, i64>(0)).unwrap())
    };
    let before = written(&rehearsal);
    for op in ["threads.post", "crew.bind", "voyage.list", PROPOSED[0], PROPOSED[1]] {
        let call = json!({"op":op,"v":1,"input":{},"idempotency_key":"other"});
        assert_eq!(rehearsal.line(&call.to_string()), format!("REFUSED {op}"));
    }
    assert_eq!(written(&rehearsal), before);
    for op in PROPOSED {
        assert_eq!(why(&rehearsal.send(&rehearsal.holder, op, json!({}), "holder")), "owner_only", "{op}");
    }
}

#[test]
fn a_line_with_either_credential_or_its_hash_is_never_written() {
    let (to, written) = channel();
    let say = guarded(Arc::new(move |line| to.send(line).unwrap()));
    for secret in secrets() {
        for line in ["SEAT", "REOPENED", "RESULT", "WAKE"].map(|kind| format!("{kind} {}", json!({ "label": secret }))) {
            let refused = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| say(line))).unwrap_err();
            assert_eq!(refused.downcast_ref::<&str>(), Some(&"a line to the owner contains a credential"));
        }
    }
    assert!(written.try_recv().is_err());

    // The harness writes through the same check: these answers would repeat the operation's name.
    for secret in secrets() {
        let (to, lines) = channel();
        let (out, written) = channel();
        to.send(json!({"op":secret,"v":1,"input":{}}).to_string()).unwrap();
        let run = std::thread::spawn(move || serve(&lines, Arc::new(move |line| out.send(line).unwrap())));
        assert!(run.join().is_err());
        assert!(written.try_recv().is_err());
    }

    // What the real SEAT and REOPENED carry.
    let mut rehearsal = Rehearsal::new(Arc::new(|_| {}));
    for (command, answer) in [("start", "SEAT "), ("interrupt", "INTERRUPTED"), ("reopen", "REOPENED ")] {
        let line = rehearsal.line(command);
        assert!(line.starts_with(answer) && !secrets().iter().any(|secret| line.contains(secret)), "{command}");
    }
}

#[test]
fn the_reopened_pilot_dispatches_all_three_owner_operations() {
    let mut rehearsal = Rehearsal::new(Arc::new(|_| {}));
    drop(rehearsal.unopened.take());
    rehearsal.engine = Some(listen(reopened(&rehearsal.home())));
    for op in PROPOSED {
        assert_eq!(why(&rehearsal.send(&rehearsal.owner, op, json!({}), "pilot")), "bad_input", "{op}");
    }
}

#[test]
fn a_failed_run_stops_its_engine_and_removes_its_store() {
    let (tell, told) = channel();
    let run = std::thread::spawn(move || {
        let mut rehearsal = Rehearsal::new(Arc::new(|_| {}));
        rehearsal.line("start");
        tell.send(rehearsal.home()).unwrap();
        panic!("an expected failure with the Engine and the stream running");
    });
    let home = told.recv_timeout(WAIT).unwrap();
    assert!(run.join().is_err());
    assert!(!home.exists(), "the Engine stopped and its store is gone");

    let (to, lines) = channel();
    drop(to);
    let left = std::thread::spawn(move || serve(&lines, Arc::new(|_| {})));
    assert!(left.join().is_err(), "an early end of input fails the run");
}
