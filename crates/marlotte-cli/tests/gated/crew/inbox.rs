//! `threads inbox` between sessions that hold only a token file, on the disposable `Pair`.

use std::io::{Read, Write};
use std::os::unix::net::{UnixListener, UnixStream};

use super::*;

const SCOPE: [&str; 4] = ["--ship", "marlotte", "--voyage", "review"];

/// What a session gets from `threads inbox`, which prints its own JSON and no reply envelope.
fn inbox(pair: &Pair, file: &Path, thread: &str) -> Value {
    let output = pair.session(file, &[&["threads", "inbox", thread][..], &SCOPE].concat());
    assert_eq!(output.status.code(), Some(0), "{}{}", text(&output.stdout), text(&output.stderr));
    json_of(&text(&output.stdout))
}

fn say(pair: &Pair, file: &Path, thread: &str, body: &str) -> Value {
    pair.ok(file, &["threads", "post", thread, "--body", body, "--idempotency-key", body])
}

/// The stored delivery and read times of one message for one party, read without calling the Engine.
fn state(pair: &Pair, message: &Value, party: &Value) -> (Option<i64>, Option<i64>) {
    let db = rusqlite::Connection::open(pair.running.home.join("fleet.sqlite")).unwrap();
    db.query_row(
        "SELECT delivered_at, read_at FROM crew_message_state WHERE message = ?1 AND party = ?2",
        [message["message"].as_str().unwrap(), party.as_str().unwrap()],
        |row| Ok((row.get(0)?, row.get(1)?)),
    )
    .unwrap()
}

fn posted(pair: &Pair) -> i64 {
    let db = rusqlite::Connection::open(pair.running.home.join("fleet.sqlite")).unwrap();
    db.query_row("SELECT COUNT(*) FROM crew_message", [], |row| row.get(0)).unwrap()
}

/// A Pair with a third role, `design`, and one thread all three are in.
fn three() -> (Pair, PathBuf, String) {
    let pair = Pair::start();
    pair.limit_to_messages("design");
    let design = pair.bind("design", "first");
    let opened = pair.ok(
        &pair.mate,
        &[&["threads", "open"][..], &SCOPE, &["--with", "engineer", "--with", "design", "--subject", "Three", "--idempotency-key", "three"]]
            .concat(),
    );
    (pair, design, opened["thread"].as_str().unwrap().to_owned())
}

#[test]
fn it_returns_the_oldest_unread_message_and_changes_nothing_but_its_delivery() {
    let pair = Pair::start();
    let thread = pair.open();
    let empty = inbox(&pair, &pair.engineer, &thread);
    assert_eq!(empty["message"], Value::Null);
    let me = empty["role"]["id"].clone();

    let own = say(&pair, &pair.engineer, &thread, "mine");
    let first = say(&pair, &pair.mate, &thread, "first");
    let second = say(&pair, &pair.mate, &thread, "second");
    for _ in 0..2 {
        let got = inbox(&pair, &pair.engineer, &thread);
        assert_eq!((&got["message"]["message"], &got["message"]["body"]), (&first["message"], &json!("first")));
        assert_eq!(got["thread"]["scope"], json!({"ship":"marlotte","voyage":"review"}));
    }
    let (delivered, read) = state(&pair, &first, &me);
    assert!(delivered.is_some() && read.is_none());
    assert_eq!(state(&pair, &second, &me), (None, None), "a message that was not printed is not delivered");
    assert_eq!(posted(&pair), 3);

    // First mate's oldest unread is the Engineer's message, and the role named is First mate's own.
    let mate = inbox(&pair, &pair.mate, &thread);
    assert_eq!((&mate["role"]["name"], &mate["message"]["message"]), (&json!("first-mate"), &own["message"]));

    pair.done_with(&pair.engineer, &thread, &first);
    assert_eq!(inbox(&pair, &pair.engineer, &thread)["message"]["message"], second["message"]);
    pair.done_with(&pair.engineer, &thread, &second);
    assert_eq!(inbox(&pair, &pair.engineer, &thread)["message"], Value::Null);
}

#[test]
fn another_recipients_read_state_never_stands_in_for_this_roles() {
    let (pair, design, thread) = three();
    let first = say(&pair, &pair.mate, &thread, "first");
    let second = say(&pair, &pair.mate, &thread, "second");
    // Each side has read a different amount, so taking any one state, or requiring all of them, fails for one side.
    pair.done_with(&design, &thread, &first);
    assert_eq!(inbox(&pair, &pair.engineer, &thread)["message"]["message"], first["message"]);
    assert_eq!(inbox(&pair, &design, &thread)["message"]["message"], second["message"]);
    pair.done_with(&pair.engineer, &thread, &second);
    assert_eq!(inbox(&pair, &pair.engineer, &thread)["message"], Value::Null);
    let got = inbox(&pair, &design, &thread);
    assert_eq!(got["message"]["message"], second["message"]);
    assert_eq!((&got["role"]["name"], got["thread"]["participants"].as_array().unwrap().len()), (&json!("design"), 3));
}

/// `threads read` returns 100 messages a page by default, so the oldest unread one is past its first page here.
#[test]
fn it_finds_a_message_beyond_the_default_page() {
    let pair = Pair::start();
    let thread = pair.open();
    let mut last = Value::Null;
    for n in 0..101 {
        let call = Call::new("threads.post", json!({"thread":thread,"kind":"message","body":format!("old {n}")}))
            .with_idempotency_key(format!("old-{n}"));
        let token = Caller::presenting(
            marlotte_engine::api::Credential::Binding { token_sha256: marlotte_engine_client::sha256_hex(&pair.mate).unwrap() },
            Some(501),
        );
        let reply = pair.running.engine.dispatch(call, &token);
        assert!(reply.ok, "{:?}", reply.error);
        last = reply.result.unwrap();
    }
    pair.done_with(&pair.engineer, &thread, &last);
    let wanted = say(&pair, &pair.mate, &thread, "wanted");
    let page = pair.ok(&pair.engineer, &["threads", "read", &thread, "--limit", "100"]);
    assert!(page["next_after"].is_u64(), "the message has to be on a later page");
    assert_eq!(inbox(&pair, &pair.engineer, &thread)["message"]["message"], wanted["message"]);
}

#[test]
fn a_thread_outside_the_named_ship_and_voyage_is_refused_before_it_is_read() {
    let pair = Pair::start();
    let thread = pair.open();
    let me = inbox(&pair, &pair.engineer, &thread)["role"]["id"].clone();
    let message = say(&pair, &pair.mate, &thread, "private");
    let whole_ship = pair.ok(
        &pair.mate,
        &["threads", "open", "--ship", "marlotte", "--with", "engineer", "--subject", "Ship", "--idempotency-key", "ship"],
    );
    let whole_ship = whole_ship["thread"].as_str().unwrap();
    for (thread, ship, voyage) in [
        (thread.as_str(), "marlotte", "other"),
        (thread.as_str(), "other", "review"),
        (whole_ship, "marlotte", "review"),
        ("th_absent", "marlotte", "review"),
    ] {
        let output = pair.session(&pair.engineer, &["threads", "inbox", thread, "--ship", ship, "--voyage", voyage]);
        assert_eq!(output.status.code(), Some(1), "{thread} {ship} {voyage}: {}", text(&output.stdout));
        assert_eq!(json_of(&text(&output.stdout))["error"]["code"], "not_found");
        assert!(!text(&output.stdout).contains("private"));
    }
    assert_eq!(state(&pair, &message, &me), (None, None));
}

#[test]
fn a_replaced_session_is_refused_and_its_successor_gets_the_same_message() {
    let pair = Pair::start();
    let thread = pair.open();
    let message = say(&pair, &pair.mate, &thread, "waiting");
    let before = inbox(&pair, &pair.engineer, &thread);
    let successor = pair.bind("engineer", "second");

    let refused = pair.refused(&pair.engineer, &[&["threads", "inbox", &thread][..], &SCOPE].concat());
    assert_eq!((&refused["code"], &refused["reason"]), (&json!("forbidden"), &json!("binding_ended")), "{refused}");
    assert_eq!(refused["message"], "This role was given to another session.");

    let after = inbox(&pair, &successor, &thread);
    assert_eq!(after["message"]["message"], message["message"]);
    assert_eq!(after["role"]["id"], before["role"]["id"]);
    assert_ne!(after["role"]["binding"], before["role"]["binding"]);
    assert!(after["role"]["epoch"].as_u64() > before["role"]["epoch"].as_u64(), "{before} {after}");
}

#[test]
fn it_needs_a_binding_a_ship_and_a_voyage_before_connecting() {
    let dir = short_dir();
    let home = dir.path().join("absent");
    let whole = [&["threads", "inbox", "th_test"][..], &SCOPE].concat();
    for (args, wants) in [
        (&whole[..], "--binding"),
        (&["threads", "inbox", "th_test", "--ship", "marlotte"][..], "--voyage"),
        (&["threads", "inbox", "th_test", "--voyage", "review"][..], "--ship"),
    ] {
        let out = marlotte(&home, args).env(BINDING_FILE, "").output().unwrap();
        assert_eq!(out.status.code(), Some(64), "{args:?}: {}", text(&out.stderr));
        assert!(text(&out.stderr).contains(wants), "{args:?}: {}", text(&out.stderr));
        assert!(!home.exists());
    }
}

/// Runs `threads inbox` as the Engineer against a socket of its own. The Pair's Engine answers each call, and
/// `alter` may change the reply on its way back.
fn altered(pair: &Pair, thread: &str, flags: &[&str], alter: impl Fn(&str, &mut Value) + Sync) -> Output {
    let dir = short_dir();
    let socket = dir.path().join("fleet.sock");
    let listener = UnixListener::bind(&socket).unwrap();
    let done = std::sync::atomic::AtomicBool::new(false);
    let (done, alter) = (&done, &alter);
    std::thread::scope(|scope| {
        // The thread owns the listener, so a panic in it closes the socket and the client fails at once.
        scope.spawn(move || {
            while let Ok((stream, _)) = listener.accept() {
                if done.load(std::sync::atomic::Ordering::SeqCst) {
                    break;
                }
                answer(pair, stream, alter);
            }
        });
        let args = [flags, &["threads", "inbox", thread], &SCOPE].concat();
        let output = marlotte(dir.path(), &args).env(BINDING_FILE, &pair.engineer).output();
        done.store(true, std::sync::atomic::Ordering::SeqCst);
        let _ = UnixStream::connect(&socket);
        output.unwrap()
    })
}

fn answer(pair: &Pair, stream: UnixStream, alter: &impl Fn(&str, &mut Value)) {
    // The client first connects only to see whether an Engine is there, and may be gone already.
    if stream.set_read_timeout(Some(WAIT)).is_err() {
        return;
    }
    let mut reader = BufReader::new(stream);
    let mut length = 0;
    loop {
        let mut line = String::new();
        if reader.read_line(&mut line).unwrap_or(0) == 0 {
            return;
        }
        if line == "\r\n" {
            break;
        }
        if let Some(value) = line.to_ascii_lowercase().strip_prefix("content-length:") {
            length = value.trim().parse().unwrap();
        }
    }
    let mut body = vec![0; length];
    reader.read_exact(&mut body).unwrap();
    let call: Call = serde_json::from_slice(&body).unwrap();
    let op = call.op.clone();
    let token_sha256 = marlotte_engine_client::sha256_hex(&pair.engineer).unwrap();
    let caller = Caller::presenting(marlotte_engine::api::Credential::Binding { token_sha256 }, Some(501));
    let mut reply = serde_json::to_value(pair.running.engine.dispatch(call, &caller)).unwrap();
    alter(&op, &mut reply);
    let body = reply.to_string();
    write!(
        reader.get_mut(),
        "HTTP/1.1 200 OK\r\ncontent-type: application/json\r\ncontent-length: {}\r\nconnection: close\r\n\r\n{body}",
        body.len()
    )
    .unwrap();
}

/// Clears the screen, sets the window title, returns the carriage, uses a C1 control, and reverses direction.
const HOSTILE: &str = "\u{1b}[2J\u{1b}]0;x\u{7}\r\u{9b}1m\u{7f}\u{202e}\u{2066}\u{200f}\u{2028}";
const ESCAPED: &str = "\\u{1b}[2J\\u{1b}]0;x\\u{7}\\r\\u{9b}1m\\u{7f}\\u{202e}\\u{2066}\\u{200f}\\u{2028}";

#[test]
fn text_from_other_sessions_is_escaped_for_a_terminal_and_unchanged_in_json() {
    let pair = Pair::start();
    let thread = pair.open();
    say(&pair, &pair.mate, &thread, "body");
    let body = format!("one{HOSTILE}\n\n  caf\u{e9} \u{65e5}\u{672c}\r\nlast\ttab");
    // The Engine refuses controls in a subject or a title, so the reply is altered to carry them.
    let hostile = |op: &str, reply: &mut Value| match op {
        "crew.roles" => {
            for role in reply["result"]["roles"].as_array_mut().unwrap() {
                role["role"]["title"] = json!(format!("me{HOSTILE}\nforged"));
            }
        }
        "threads.list" => {
            let shown = &mut reply["result"]["threads"][0];
            shown["subject"] = json!(format!("subject{HOSTILE}\nforged"));
            for party in shown["participants"].as_array_mut().unwrap() {
                party["role"]["title"] = json!(format!("sender{HOSTILE}\nforged"));
            }
        }
        _ => {
            let message = &mut reply["result"]["messages"][0];
            message["body"] = json!(body);
            message["message"] = json!(format!("ms_1{HOSTILE}\nforged"));
            message["posted_at"] = json!(format!("then{HOSTILE}\nforged"));
        }
    };
    let output = altered(&pair, &thread, &[], hostile);
    assert_eq!(output.status.code(), Some(0), "{}", text(&output.stderr));
    let e = ESCAPED;
    assert_eq!(
        text(&output.stdout),
        format!(
            "For me{e}\\nforged, from sender{e}\\nforged: subject{e}\\nforged\n1  ms_1{e}\\nforged  message  then{e}\\nforged\n  one{e}\n  \n    caf\u{e9} \u{65e5}\u{672c}\n  last\\ttab\n"
        )
    );

    let got = json_of(&text(&altered(&pair, &thread, &["--json"], hostile).stdout));
    assert_eq!(got["message"]["body"], json!(body));
    assert_eq!(got["thread"]["subject"], json!(format!("subject{HOSTILE}\nforged")));
    assert_eq!(got["role"]["title"], json!(format!("me{HOSTILE}\nforged")));

    let empty = altered(&pair, &thread, &[], |op, reply| {
        hostile(op, reply);
        if op == "threads.list" {
            reply["result"]["threads"][0]["unread"] = json!(0);
        }
    });
    assert_eq!(text(&empty.stdout), format!("Nothing unread for me{e}\\nforged in {thread}.\n"));
}

#[test]
fn an_error_that_quotes_a_session_is_escaped_for_a_terminal_and_unchanged_in_json() {
    let pair = Pair::start();
    let thread = pair.open();
    let quoting = |op: &str, reply: &mut Value| {
        if op == "threads.list" {
            reply["ok"] = json!(false);
            reply["error"] = json!({"code":"bad_input","message":format!("No {HOSTILE}\nforged")});
        }
    };
    let output = altered(&pair, &thread, &[], quoting);
    assert_eq!(output.status.code(), Some(1));
    assert_eq!(text(&output.stderr), format!("No {ESCAPED}\\nforged\n"));
    let got = json_of(&text(&altered(&pair, &thread, &["--json"], quoting).stdout));
    assert_eq!(got["error"]["message"], json!(format!("No {HOSTILE}\nforged")));
}

#[test]
fn a_reply_for_another_binding_or_thread_is_refused_and_never_shown() {
    let pair = Pair::start();
    let thread = pair.open();
    say(&pair, &pair.mate, &thread, "private");
    let unaltered = altered(&pair, &thread, &["--json"], |_, _| {});
    assert_eq!(json_of(&text(&unaltered.stdout))["message"]["body"], "private");

    let binding = "The Engine answered for a different binding than this session's.";
    let page = format!("The Engine returned another thread than {thread}.");
    for (at, path, value, wants) in [
        ("threads.list", "/receipt/caller/binding", json!("bd_other"), binding),
        ("threads.list", "/receipt/caller/binding", Value::Null, binding),
        ("threads.read", "/receipt/caller/binding", json!("bd_other"), binding),
        ("threads.read", "/receipt/caller/binding", Value::Null, binding),
        ("threads.read", "/result/thread", json!("th_other"), &page),
    ] {
        for flags in [&["--json"][..], &[]] {
            let output = altered(&pair, &thread, flags, |op, reply| {
                if op == at {
                    *reply.pointer_mut(path).unwrap() = value.clone();
                }
            });
            let all = text(&output.stdout) + &text(&output.stderr);
            assert_eq!(output.status.code(), Some(1), "{at} {path}: {all}");
            assert!(all.contains(wants) && !all.contains("private"), "{at} {path}: {all}");
        }
    }

    // An error is checked too: words meant for another session are not passed on.
    let output = altered(&pair, &thread, &["--json"], |op, reply| {
        if op == "threads.read" {
            reply["ok"] = json!(false);
            reply["error"] = json!({"code":"not_found","message":"private"});
            reply["receipt"]["caller"]["binding"] = json!("bd_other");
        }
    });
    let all = text(&output.stdout);
    assert!(output.status.code() == Some(1) && all.contains(binding) && !all.contains("private"), "{all}");
}
