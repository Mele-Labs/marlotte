//! Exercise the desktop client across a restart against a real CLI listener.
use super::*;

#[test]
#[ignore = "requires Node and the desktop checkout"]
fn voyage_round_trip() {
    let pair = Pair::start();
    let thread = pair.open();
    let roster = pair.as_owner("crew.roles", json!({}), "");
    let role = |name: &str| roster["roles"].as_array().unwrap().iter().find(|r| r["name"] == name).unwrap();
    let mate = role("first-mate");
    let peer = role("engineer");
    let pins = json!({
        "ship":"marlotte", "voyage":"review", "thread":thread,
        "role":{"name":"first-mate","id":mate["role"]["id"]}, "peer":peer["role"]["id"],
        "binding":mate["holder"]["binding"], "epoch":mate["holder"]["epoch"]
    });
    let desktop = |step: &str| {
        let mut command = Command::new("node");
        command
            .arg("../../desktop/tests/fixtures/external-thread.cjs")
            .arg(step).arg(MARLOTTE).arg(&pair.running.home).arg(&pair.mate)
            .arg(pins.to_string()).arg(peer["holder"].to_string())
            .env_clear().env("HOME", &pair.running.home).env("CODEX_HOME", pair.running.home.join("bindings"))
            .env("PATH", std::env::var_os("PATH").unwrap());
        if step != "protected" { command.env_remove("CODEX_HOME"); }
        let child = command.stdout(Stdio::piped()).stderr(Stdio::piped()).spawn().unwrap();
        let (code, out, err) = output_within(child);
        assert_eq!(code, Some(0), "{out}{err}");
    };
    desktop("protected");
    desktop("wrong");
    let listener = scoped_wait(&pair, &["--voyage", "review"]);
    until_listening(&pair.running, 1);
    desktop("send");
    let (received, request) = pair.receive(&pair.engineer, listener);
    assert_eq!(received, thread);
    assert_eq!(request["body"], "Check the merge order.\nInclude outstanding checks.");
    pair.reply(&pair.engineer, &thread, &request, "API before desktop. Review pending.");
    pair.done_with(&pair.engineer, &thread, &request);
    desktop("recover");
    assert_eq!(pair.history(&pair.mate, &thread).len(), 2);
    assert_eq!(pair.unread(&pair.mate), 1);
    let replacement = pair.bind("first-mate", "replacement");
    desktop("stale");
    // Simulate a path now containing the successor's valid token. Even
    // though it can post to this very thread, the old intent must not run.
    let input = json!({"thread":thread, "kind":"message", "body":"Do not send."});
    let error = pair.refused(&replacement, &[
        "call", "threads.post", "--input", &input.to_string(),
        "--expect-binding", pins["binding"].as_str().unwrap(), "--idempotency-key", "swapped",
    ]);
    assert_eq!(error["reason"], "binding_ended");
    assert_eq!(pair.history(&replacement, &thread).len(), 2);
}

/// Only the disposable Engine holds the invented owner identity. Node receives
/// replies over pipes and never sees an owner token or an Engine home.
#[test]
#[ignore = "requires Node and the desktop checkout"]
fn owner_voyage_conversation() {
    owner_exchange(false, false);
}

#[test]
#[ignore = "requires Node and the desktop checkout"]
fn owner_interrupted_before_dispatch() {
    owner_exchange(true, false);
}

#[test]
#[ignore = "requires Node and the desktop checkout"]
fn competing_recovered_drafts() {
    owner_exchange(true, true);
}

fn owner_exchange(interrupt: bool, competing: bool) {
    check_exchange(interrupt, competing, false);
}

#[test]
#[ignore = "requires staged renderer and Chromium"]
fn home_first_mate_restart() {
    if std::env::var_os("MARLOTTE_DIALOGUE_STAGE").is_some() {
        check_exchange(false, false, true);
    }
}

fn check_exchange(interrupt: bool, competing: bool, home: bool) {
    use std::io::{BufRead, BufReader, Write};
    let mut pair = Pair::start();
    let roster = pair.as_owner("crew.roles", json!({}), "");
    let role = if home { "first-mate" } else { "engineer" };
    let seat = roster["roles"].as_array().unwrap().iter().find(|r| r["name"] == role).unwrap();
    let drafts = short_dir();
    let desktop = |pair: &Pair, step: &str| {
        let mut cmd = Command::new("node");
        cmd
            .arg("../../desktop/tests/fixtures/voyage-dialogue.cjs")
            .arg(step).arg(seat.to_string()).arg(drafts.path()).env_clear()
            .env("PATH", std::env::var_os("PATH").unwrap())
            .stdin(Stdio::piped()).stdout(Stdio::piped());
        if home { cmd.env("HOME_FIRST_MATE", "1"); }
        if interrupt { cmd.env("DRAFT_INTERRUPT", "1"); }
        if let Some(stage) = std::env::var_os("MARLOTTE_DIALOGUE_STAGE") {
            cmd.env("MARLOTTE_DIALOGUE_STAGE", stage).env("HOME", std::env::var_os("HOME").unwrap());
        }
        if let Some(shots) = std::env::var_os("MARLOTTE_DIALOGUE_SHOTS") {
            cmd.env("MARLOTTE_DIALOGUE_SHOTS", shots);
        }
        let mut child = cmd.spawn().unwrap();
        let mut input = child.stdin.take().unwrap();
        let mut posts = 0;
        for line in BufReader::new(child.stdout.take().unwrap()).lines() {
            let request = json_of(&line.unwrap());
            let op = request["op"].as_str().unwrap();
            assert!(matches!(op, "crew.roles" | "threads.open" | "threads.list" | "threads.post_to_holder" | "threads.read"));
            if op == "threads.post_to_holder" {
                posts += 1;
                assert!(matches!(step, "send" | "competing"));
            }
            let mut call = Call::new(op, request["input"].clone());
            call.idempotency_key = request["idempotency_key"].as_str().map(str::to_owned);
            let reply = pair.running.engine.dispatch(call, &pair.owner);
            assert!(reply.ok, "{op}: {:?}", reply.error);
            writeln!(input, "{}", serde_json::to_string(&reply).unwrap()).unwrap();
        }
        assert!(child.wait().unwrap().success());
        assert_eq!(posts, usize::from(matches!(step, "send" | "competing")));
    };
    if interrupt { desktop(&pair, "interrupted"); }
    let recipient = if home { pair.mate.clone() } else { pair.engineer.clone() };
    let listener = pair.running.command(&["--json", "crew", "wait", "--ship", "marlotte", "--voyage", "review"])
        .env(BINDING_FILE, &recipient).stdout(Stdio::piped()).stderr(Stdio::piped()).spawn().unwrap();
    until_listening(&pair.running, 1);
    desktop(&pair, if competing { "competing" } else { "send" });
    let (thread, request) = pair.receive(&recipient, listener);
    assert_eq!(request["from"], "owner");
    assert_eq!(request["body"], "Which checks block the desktop change?");
    pair.reply(&recipient, &thread, &request, "The API review and the restart test.");
    // Lose both the desktop process and the serving Engine after the
    // owner post committed but before its acknowledgement was recovered.
    if !interrupt {
        pair.running.stop();
        pair.running.engine = Arc::new(Engine::open_with_clock(&pair.running.home, pair.running.clock.clone()).unwrap());
        pair.owner = Pair::made_up_owner(&pair.running);
        pair.running.serve();
    }
    if !competing { desktop(&pair, "resume"); }
    assert_eq!(pair.history(&recipient, &thread).len(), 2);
    if !interrupt && !home {
        let history = pair.history(&recipient, &thread);
        let previous = history[1]["message"].as_str().unwrap();
        pair.ok(&recipient, &[
            "threads", "post", &thread, "--corrects", previous,
            "--body", "The API review passed. Only the restart test remains.",
            "--idempotency-key", "correct-review",
        ]);
        desktop(&pair, "corrected");
        assert_eq!(pair.history(&recipient, &thread).len(), 3);
    }
    let _next = pair.bind(role, "second");
    desktop(&pair, "changed");
}
