//! `threads inbox` between sessions that hold only a token file, on the disposable `Pair`.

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
