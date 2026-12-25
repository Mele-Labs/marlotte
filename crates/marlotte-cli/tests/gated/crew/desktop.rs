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
