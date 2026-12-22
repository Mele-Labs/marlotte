//! A-010 M3 and CM2. A successor must be able to settle a post without sending anything.
use super::*;

fn lookup(pair: &Pair, holder: &Path, thread: &str, key: &str) -> Value {
    pair.ok(holder, &["threads", "read", thread, "--key", key])["messages"].clone()
}

#[test]
fn previous_reply_is_recovered_by_the_new_holder_without_consuming_an_unread_request() {
    let pair = Pair::start();
    let thread = pair.open();
    let asked = pair.ask(&thread, "Check the change.");
    let request = json!({"message":asked});
    let key = format!("reply-{asked}");
    let posted = pair.reply(&pair.engineer, &thread, &request, "Reviewed.");
    let original = lookup(&pair, &pair.engineer, &thread, &key);
    assert_eq!(original.as_array().unwrap().len(), 1);
    assert_eq!(original[0]["message"], posted["message"]);
    assert_eq!(original[0]["reply_to"], asked);
    assert_eq!(original[0]["body"], "Reviewed.");
    assert_eq!(original[0]["from_epoch"], 1);
    assert_eq!(lookup(&pair, &pair.mate, &thread, &key), json!([]));

    let next = pair.bind("engineer", "second");
    let stale = pair.refused(&pair.engineer, &["threads", "read", &thread, "--key", &key]);
    assert_eq!(stale["reason"], "binding_ended");
    assert_eq!(lookup(&pair, &next, &thread, &key), original);
    assert_eq!(lookup(&pair, &next, &thread, "missing"), json!([]));
    let other = pair.ok(&pair.mate, &["threads", "open", "--ship", "marlotte", "--voyage", "review",
        "--with", "engineer", "--subject", "Another review", "--idempotency-key", "second-thread"]);
    assert_eq!(lookup(&pair, &next, other["thread"].as_str().unwrap(), &key), json!([]));
    assert_eq!(pair.unread(&next), 1);
    let history = pair.history(&pair.mate, &thread);
    assert_eq!(history.len(), 2);
    assert!(history[0]["states"][0]["delivered_at"].is_null());
    assert!(history[0]["states"][0]["read_at"].is_null());

    // Explicit retry is still the old message. A different answer cannot reuse the key.
    assert_eq!(pair.reply(&next, &thread, &request, "Reviewed."), posted);
    let conflict = pair.refused(&next, &["threads", "post", &thread, "--reply-to", &asked, "--body",
        "Something else.", "--idempotency-key", &key]);
    assert_eq!(conflict["reason"], "idempotency_key_reused");
    assert_eq!(pair.history(&pair.mate, &thread).len(), 2);
}

#[test]
fn unknown_key_never_falls_back_to_history_and_rejects_pagination() {
    let pair = Pair::start();
    let thread = pair.open();
    pair.ask(&thread, "Private request.");
    for args in [&["--key", ""][..], &["--key", "bad key"], &["--key", "k", "--after", "0"], &["--key", "k", "--limit", "1"]] {
        let output = pair.session(&pair.engineer, &[&["threads", "read", &thread][..], args].concat());
        assert_eq!(output.status.code(), Some(64));
        assert!(!text(&output.stdout).contains("Private request."));
    }
    let output = pair.running.command(&["threads", "read", &thread, "--key", "ask"])
        .env(BINDING_FILE, &pair.engineer).output().unwrap();
    assert!(output.status.success());
    assert!(text(&output.stdout).contains("No matching post"));
    assert_eq!(pair.unread(&pair.engineer), 1);
}
