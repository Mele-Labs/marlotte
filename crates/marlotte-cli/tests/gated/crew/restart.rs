//! `crew wait` and `threads inbox` when the Engine goes away under a listening session, on the disposable `Pair`.

use std::io::{Read, Write};
use std::os::unix::net::{UnixListener, UnixStream};
use std::sync::atomic::{AtomicBool, AtomicUsize, Ordering};
use std::time::Instant;

use super::*;

const SCOPE: [&str; 4] = ["--ship", "marlotte", "--voyage", "review"];
/// How long `crew wait` goes without listening before it gives up.
const LIMIT: Duration = Duration::from_secs(10);
/// Longer than the limit, so a wait that passes it fails its test.
const GIVES_UP: Duration = Duration::from_secs(20);

/// Opens the stopped Engine's store again without listening, so what follows happens while every session is cut off.
fn reopen(pair: &mut Pair) {
    pair.running.engine = Arc::new(Engine::open_with_clock(&pair.running.home, pair.running.clock.clone()).unwrap());
    pair.owner = Pair::made_up_owner(&pair.running);
}

/// Posts as First mate straight into the store, needing no socket.
fn post_unserved(pair: &Pair, thread: &str, body: &str) -> String {
    let token_sha256 = marlotte_engine_client::sha256_hex(&pair.mate).unwrap();
    let mate = Caller::presenting(marlotte_engine::api::Credential::Binding { token_sha256 }, Some(501));
    let call = Call::new("threads.post", json!({"thread":thread,"kind":"message","body":body})).with_idempotency_key(body.replace(' ', "-"));
    let reply = pair.running.engine.dispatch(call, &mate);
    assert!(reply.ok, "{:?}", reply.error);
    reply.result.unwrap()["message"].as_str().unwrap().to_owned()
}

/// A command that is killed when its test ends early, so a failed assertion leaves nothing running.
struct Bounded(Option<Child>);

impl Drop for Bounded {
    fn drop(&mut self) {
        if let Some(mut child) = self.0.take() {
            let _ = child.kill();
            let _ = child.wait();
        }
    }
}

fn listening(pair: &Pair) -> Bounded {
    let events = pair.running.engine.read_events(None, Some(5000)).unwrap().events;
    let before = events.iter().filter(|e| e.kind == "crew.listening" && e.data["listening"] == json!(true)).count();
    let wait = Bounded(Some(scoped_wait(pair, &SCOPE[2..])));
    until_listening(&pair.running, before + 1);
    wait
}

/// Exit code and stdout of a command that must show neither a session's token nor its hash.
fn ended(pair: &Pair, mut wait: Bounded, within: Duration) -> (Option<i32>, String) {
    let code = exit_code_within(wait.0.as_mut().unwrap(), within);
    let mut child = wait.0.take().unwrap();
    let _ = child.kill();
    let output = child.wait_with_output().unwrap();
    hides_credentials(pair, &output);
    (code, text(&output.stdout))
}

fn hides_credentials(pair: &Pair, output: &Output) {
    let shown = text(&output.stdout) + &text(&output.stderr);
    for file in [&pair.mate, &pair.engineer] {
        let token = std::fs::read_to_string(file).unwrap();
        let hash = marlotte_engine_client::sha256_hex(file).unwrap();
        assert!(!shown.contains(token.trim()) && !shown.contains(&hash), "a credential was printed");
    }
}

fn inbox(pair: &Pair, file: &Path, thread: &str) -> Value {
    let output = pair.session(file, &[&["threads", "inbox", thread][..], &SCOPE].concat());
    assert_eq!(output.status.code(), Some(0), "{}", text(&output.stderr));
    hides_credentials(pair, &output);
    json_of(&text(&output.stdout))
}

/// The one line a wait printed, which names one unread thread.
fn one_wake(stdout: &str, thread: &str) {
    assert_eq!(stdout.lines().count(), 1, "{stdout}");
    let unread = json_of(stdout)["unread"].clone();
    assert_eq!((unread.as_array().unwrap().len(), &unread[0]["thread"]), (1, &json!(thread)), "{stdout}");
}

#[test]
fn a_message_posted_while_the_engine_was_away_wakes_once_and_is_answered_once() {
    let mut pair = Pair::start();
    let thread = pair.open();
    let wait = listening(&pair);
    pair.running.stop();
    reopen(&mut pair);
    let message = post_unserved(&pair, &thread, "sent while away");
    pair.running.serve();

    let (code, stdout) = ended(&pair, wait, GIVES_UP);
    assert_eq!(code, Some(0), "{stdout}");
    one_wake(&stdout, &thread);
    assert!(!stdout.contains("sent while away"));

    for _ in 0..2 {
        let got = inbox(&pair, &pair.engineer, &thread);
        assert_eq!((&got["message"]["message"], &got["message"]["body"]), (&json!(message), &json!("sent while away")));
    }
    let request = json!({"message": message});
    let first = pair.reply(&pair.engineer, &thread, &request, "done");
    let again = pair.reply(&pair.engineer, &thread, &request, "done");
    assert_eq!(first["message"], again["message"]);
    pair.done_with(&pair.engineer, &thread, &request);
    assert_eq!(inbox(&pair, &pair.engineer, &thread)["message"], Value::Null);
    assert_eq!(pair.history(&pair.mate, &thread).len(), 2);

    // Handled, so the next wait blocks until there is something new.
    let mut next = listening(&pair);
    std::thread::sleep(Duration::from_millis(500));
    assert!(next.0.as_mut().unwrap().try_wait().unwrap().is_none(), "a handled message woke the next wait");
}

#[test]
fn a_session_replaced_while_the_engine_was_away_is_refused_when_it_returns() {
    let mut pair = Pair::start();
    let thread = pair.open();
    let claim = pair.claim("engineer", "second");
    let id = claim["claim"].as_str().unwrap().to_owned();
    let wait = listening(&pair);
    pair.running.stop();
    reopen(&mut pair);
    pair.as_owner("crew.bind", json!({"claim":id,"code":claim["code"]}), &format!("bind-{id}"));
    let message = post_unserved(&pair, &thread, "for the successor");
    pair.running.serve();

    let (code, stdout) = ended(&pair, wait, GIVES_UP);
    assert_eq!(code, Some(1), "{stdout}");
    assert_eq!(json_of(&stdout)["error"]["reason"], "binding_ended");
    assert!(!stdout.contains(&thread), "{stdout}");
    let refused = pair.refused(&pair.engineer, &[&["threads", "inbox", &thread][..], &SCOPE].concat());
    assert_eq!(refused["reason"], "binding_ended");

    let successor = pair.running.home.join("bindings").join(format!("{id}.token"));
    assert_eq!(inbox(&pair, &successor, &thread)["message"]["message"], json!(message));
}

#[test]
fn an_outage_longer_than_the_wait_tries_ends_it_and_the_next_wait_finds_the_message() {
    let mut pair = Pair::start();
    let thread = pair.open();
    let wait = listening(&pair);
    pair.running.stop();
    let (code, stdout) = ended(&pair, wait, GIVES_UP);
    assert_eq!(code, Some(2), "{stdout}");
    assert_eq!(json_of(&stdout)["error"]["code"], "unreachable");

    reopen(&mut pair);
    post_unserved(&pair, &thread, "sent while away");
    pair.running.serve();
    let (code, stdout) = ended(&pair, Bounded(Some(scoped_wait(&pair, &SCOPE[2..]))), GIVES_UP);
    assert_eq!(code, Some(0), "{stdout}");
    one_wake(&stdout, &thread);
}

/// Ends the proxy's `accept` when its scope is left, by a panic too: the scope joins that thread before it unwinds.
struct Closing<'a>(&'a AtomicBool, &'a Path);

impl Drop for Closing<'_> {
    fn drop(&mut self) {
        self.0.store(true, Ordering::SeqCst);
        let _ = UnixStream::connect(self.1);
    }
}

/// What the proxy does with one connection.
#[derive(Clone, Copy, PartialEq)]
enum Fate {
    Pass,
    /// Closed unanswered, as when the Engine stops mid-request.
    Cut,
    /// Held open and never answered.
    Stall,
    /// The Engine's response head is passed on, then the connection closes.
    Drop,
}

/// How a wait through the proxy went.
struct Through {
    code: Option<i32>,
    stdout: String,
    took: Duration,
    /// How many connections did not pass.
    met: usize,
}

/// Runs a scoped wait through a socket that gives each connection the fate `fate` picks from the kind of request and
/// how many like it came before.
fn wait_through(pair: &Pair, fate: impl Fn(&str, usize) -> Fate + Sync, during: impl FnOnce()) -> Through {
    let dir = short_dir();
    let socket = dir.path().join("fleet.sock");
    let listener = UnixListener::bind(&socket).unwrap();
    let (done, met) = (AtomicBool::new(false), AtomicUsize::new(0));
    let (done, met, fate) = (&done, &met, &fate);
    std::thread::scope(|scope| {
        let _closing = Closing(done, &socket);
        scope.spawn(move || {
            let mut seen = std::collections::HashMap::<&str, usize>::new();
            let mut stalled = Vec::new();
            while let Ok((client, _)) = listener.accept() {
                if done.load(Ordering::SeqCst) {
                    break;
                }
                let Some(request) = request(&client) else { continue };
                let kind = ["GET /v1/events", "threads.list"].into_iter().find(|kind| request.contains(kind)).unwrap_or("other");
                let before = seen.entry(kind).or_default();
                *before += 1;
                let fate = fate(kind, *before - 1);
                if fate != Fate::Pass {
                    met.fetch_add(1, Ordering::SeqCst);
                }
                let engine = || {
                    let engine = UnixStream::connect(pair.running.home.join("fleet.sock")).unwrap();
                    (&engine).write_all(request.as_bytes()).unwrap();
                    engine
                };
                match fate {
                    Fate::Pass => {
                        let engine = engine();
                        scope.spawn(move || relay(client, engine));
                    }
                    Fate::Cut => {}
                    Fate::Stall => stalled.push(client),
                    Fate::Drop => {
                        let engine = engine();
                        engine.set_read_timeout(Some(WAIT)).unwrap();
                        let mut head = Vec::new();
                        while !head.ends_with(b"\r\n\r\n") {
                            let mut byte = [0];
                            (&engine).read_exact(&mut byte).unwrap();
                            head.push(byte[0]);
                        }
                        // The wait may have reached its limit and gone.
                        let _ = (&client).write_all(&head);
                    }
                }
            }
        });
        let started = Instant::now();
        let child = Bounded(Some(marlotte(dir.path(), &[&["--json", "crew", "wait"][..], &SCOPE].concat())
            .env(BINDING_FILE, &pair.engineer)
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .spawn()
            .unwrap()));
        during();
        let (code, stdout) = ended(pair, child, GIVES_UP);
        Through { code, stdout, took: started.elapsed(), met: met.load(Ordering::SeqCst) }
    })
}

/// One whole request, or `None` from a client that only looked for the socket.
fn request(client: &UnixStream) -> Option<String> {
    client.set_read_timeout(Some(WAIT)).ok()?;
    let mut reader = BufReader::new(client);
    let (mut head, mut length) = (String::new(), 0);
    while !head.ends_with("\r\n\r\n") {
        let from = head.len();
        if reader.read_line(&mut head).unwrap_or(0) == 0 {
            return None;
        }
        if let Some(value) = head[from..].to_ascii_lowercase().strip_prefix("content-length:") {
            length = value.trim().parse().unwrap();
        }
    }
    let mut body = vec![0; length];
    reader.read_exact(&mut body).unwrap();
    Some(head + &text(&body))
}

fn relay(client: UnixStream, engine: UnixStream) {
    client.set_read_timeout(None).unwrap();
    std::thread::scope(|scope| {
        scope.spawn(|| {
            let _ = std::io::copy(&mut &client, &mut &engine);
            let _ = engine.shutdown(std::net::Shutdown::Both);
        });
        let _ = std::io::copy(&mut &engine, &mut &client);
        let _ = client.shutdown(std::net::Shutdown::Both);
    });
}

/// How many lists of threads the Engine has answered.
fn lists_answered(pair: &Pair) -> usize {
    let db = rusqlite::Connection::open_with_flags(pair.running.home.join("fleet.sqlite"), rusqlite::OpenFlags::SQLITE_OPEN_READ_ONLY).unwrap();
    db.query_row("SELECT count(*) FROM receipts WHERE op='threads.list' AND outcome='ok'", [], |row| row.get(0)).unwrap()
}

/// Posts once the wait has found nothing unread, so the message can only come by the stream.
fn post_after_the_first_list(pair: &Pair, thread: &str, before: usize) {
    let deadline = Instant::now() + WAIT;
    while lists_answered(pair) == before {
        assert!(Instant::now() < deadline, "the wait asked what is unread within {WAIT:?}");
        std::thread::sleep(Duration::from_millis(10));
    }
    post_unserved(pair, thread, "sent once");
}

/// Loses the connection once, at request `lost` of kind `what`, and wakes once for a message posted while it listens.
fn recovers(what: &str, lost: usize) {
    let pair = Pair::start();
    let thread = pair.open();
    let before = lists_answered(&pair);
    let fate = |kind: &str, nth| if kind == what && nth == lost { Fate::Cut } else { Fate::Pass };
    let Through { code, stdout, met, .. } = wait_through(&pair, fate, || post_after_the_first_list(&pair, &thread, before));
    assert_eq!(met, 1, "the connection was not lost: {stdout}");
    assert_eq!(code, Some(0), "{stdout}");
    assert_eq!(stdout.lines().count(), 1, "{stdout}");
    assert!(stdout.contains(&thread) && !stdout.contains("sent once"), "{stdout}");
}

/// Gives every request of kind `what` from number `from` on the same fate, and returns how the wait ended, which
/// must be at its limit and not before or long after.
fn gives_up(what: &str, from: usize, fate: Fate) -> Through {
    let pair = Pair::start();
    let thread = pair.open();
    let before = lists_answered(&pair);
    let through = wait_through(&pair, |kind, nth| if kind == what && nth >= from { fate } else { Fate::Pass }, || {
        if from > 0 {
            post_after_the_first_list(&pair, &thread, before);
        }
    });
    let Through { took, stdout, .. } = &through;
    assert!(*took >= LIMIT - Duration::from_secs(1) && *took < LIMIT + Duration::from_secs(4), "{took:?}: {stdout}");
    assert_eq!(stdout.lines().count(), 1, "{stdout}");
    through
}

fn stalls(what: &str, from: usize) {
    let Through { code, stdout, met, .. } = gives_up(what, from, Fate::Stall);
    assert!(met >= 1, "nothing stalled: {stdout}");
    assert_eq!((code, &json_of(&stdout)["error"]["code"]), (Some(2), &json!("unreachable")), "{stdout}");
}

#[test]
fn a_connection_lost_while_the_stream_opens_is_opened_again() {
    recovers("GET /v1/events", 0);
}

#[test]
fn a_connection_lost_while_asking_what_is_unread_is_opened_again() {
    recovers("threads.list", 0);
}

#[test]
fn a_connection_lost_while_looking_up_a_posted_message_is_opened_again() {
    recovers("threads.list", 1);
}

#[test]
fn a_connection_that_is_lost_every_time_ends_the_wait() {
    let Through { code, stdout, met, .. } = gives_up("threads.list", 0, Fate::Cut);
    assert!(met > 1, "it was not tried again: {stdout}");
    assert_eq!(code, Some(1), "{stdout}");
}

#[test]
fn a_first_request_that_is_never_answered_ends_the_wait() {
    stalls("other", 0);
}

#[test]
fn a_stream_handshake_that_is_never_answered_ends_the_wait() {
    stalls("GET /v1/events", 0);
}

#[test]
fn a_list_of_unread_threads_that_is_never_answered_ends_the_wait() {
    stalls("threads.list", 0);
}

#[test]
fn a_lookup_of_a_posted_message_that_is_never_answered_ends_the_wait() {
    stalls("threads.list", 1);
}

#[test]
fn a_stream_that_closes_as_soon_as_it_opens_every_time_ends_the_wait() {
    let Through { code, stdout, met, .. } = gives_up("GET /v1/events", 0, Fate::Drop);
    assert!(met > 1, "it was not tried again: {stdout}");
    assert_eq!((code, &json_of(&stdout)["error"]["code"]), (Some(2), &json!("unreachable")), "{stdout}");
}

#[test]
fn a_wait_idle_past_the_limit_keeps_listening_and_still_survives_a_restart() {
    let mut pair = Pair::start();
    let thread = pair.open();
    let mut wait = listening(&pair);
    std::thread::sleep(LIMIT + Duration::from_secs(1));
    assert!(wait.0.as_mut().unwrap().try_wait().unwrap().is_none(), "an idle wait ended");
    pair.running.stop();
    reopen(&mut pair);
    std::thread::sleep(Duration::from_secs(1));
    post_unserved(&pair, &thread, "sent while away");
    pair.running.serve();
    let (code, stdout) = ended(&pair, wait, GIVES_UP);
    assert_eq!(code, Some(0), "{stdout}");
    one_wake(&stdout, &thread);
}

/// The guide's reply step: post from a file, look the key up when the outcome is unknown, send again only if absent.
#[test]
fn a_reply_with_an_unknown_outcome_is_looked_up_by_its_key() {
    let pair = Pair::start();
    let thread = pair.open();
    let message = pair.ask(&thread, "Check the change.");
    let key = format!("reply-{message}");
    let found = || pair.ok(&pair.engineer, &["threads", "read", &thread, "--key", &key])["messages"].clone();
    assert_eq!(found(), json!([]));

    let reply = pair.running.home.join("reply.txt");
    std::fs::write(&reply, "Reviewed.").unwrap();
    let post = || {
        let args = ["--json", "threads", "post", &thread, "--body", "-", "--reply-to", &message, "--idempotency-key", &key];
        let output = pair.running.command(&args).env(BINDING_FILE, &pair.engineer).stdin(std::fs::File::open(&reply).unwrap()).output().unwrap();
        assert_eq!(output.status.code(), Some(0), "{}{}", text(&output.stdout), text(&output.stderr));
        json_of(&text(&output.stdout))["result"]["message"].clone()
    };
    let posted = post();
    let kept = found();
    assert_eq!((kept.as_array().unwrap().len(), &kept[0]["message"], &kept[0]["body"]), (1, &posted, &json!("Reviewed.")));
    assert_eq!(kept[0]["reply_to"], message);
    assert_eq!(post(), posted);
    assert_eq!(pair.history(&pair.mate, &thread).len(), 2);
}
