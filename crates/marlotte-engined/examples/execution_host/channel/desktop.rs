//! Fixed offline peer, using the installed profile's request oracle.
//! Only the current input is reflected, as JSON data in user-item events.
use super::*;
use serde_json::{json, Value};

pub(super) fn identity(bytes: [u8; 16]) -> String {
    format!("{:032x}", u128::from_le_bytes(bytes))
}

pub(super) fn check(n: usize, bytes: &[u8], thread: &str, stop: bool) -> Option<String> {
    let mut body = String::new();
    if n == 8 {
        let frame: Value = serde_json::from_slice(bytes).ok()?;
        body = frame["params"]["input"][0]["text"].as_str()?.into();
        if body.trim().is_empty() || body.len() > 4096 {
            return None;
        }
    }
    super::super::offline::installed::profile_request(n, bytes, stop, thread, &body).then_some(body)
}

pub(super) fn serve(mut input: impl BufRead, mut out: impl Write) -> io::Result<u8> {
    let thread = std::env::var("D22_THREAD").map_err(|_| invalid())?;
    if thread.len() != 32 || !thread.bytes().all(|b| b.is_ascii_hexdigit()) {
        return Err(invalid());
    }
    let scoped = |line: &str| {
        line.replace("\"T\"", &json!(thread).to_string())
            .replace("\"S\"", &format!("\"session-{thread}\""))
            .replace("0.177.4", "0.178.0-alpha.5")
            .replace(
                "\"resetsAt\":999",
                if cfg!(c2_fixture) {
                    "\"resetsAt\":null"
                } else {
                    "\"resetsAt\":999"
                },
            )
    };
    let frames = GOLDEN.lines().map(scoped).collect::<Vec<_>>();
    #[cfg(d3_native)]
    let mut frames = frames;
    #[cfg(d3_native)]
    {
        let mut reply: Value = serde_json::from_str(&frames[3])?;
        let v = &mut reply["result"];
        v["approvalPolicy"] = json!("on-request");
        v["approvalsReviewer"] = json!("auto_review");
        v["activePermissionProfile"] = Value::Null;
        #[cfg(d3_mounted)]
        {
            v["instructionSources"] = json!(["/empty/AGENTS.md"]);
        }
        v["multiAgentMode"] = json!("explicitRequestOnly");
        v["runtimeWorkspaceRoots"] = json!(["/empty"]);
        v["sandbox"] = json!({"type":"workspaceWrite","writableRoots":[],"networkAccess":false,"excludeTmpdirEnvVar":true,"excludeSlashTmp":true});
        frames[3] = reply.to_string();
        let activity = crate::channel::development::frames(&thread);
        #[cfg(d3_mounted)]
        let activity = {
            let mut a = activity;
            let mut start: Value = serde_json::from_str(&frames[11])?;
            start["params"]["item"]["phase"] = json!("commentary");
            start["params"]["item"]["id"] = json!("note");
            let mut end = start.clone();
            end["method"] = json!("item/completed");
            end["params"].as_object_mut().unwrap().remove("startedAtMs");
            end["params"]["completedAtMs"] = json!(2500);
            end["params"]["item"]["text"] = json!("Reviewing");
            let delta = json!({"method":"item/agentMessage/delta","params":{"itemId":"note","turnId":"U","threadId":thread,"delta":"Reviewing"}});
            a.insert(1,json!({"method":"item/commandExecution/outputDelta","params":{"threadId":thread,"turnId":"U","itemId":"cmd","delta":"untrusted output"}}).to_string());
            a.splice(..0, [start.to_string(), delta.to_string(), end.to_string()]);
            a.push(json!({"method":"turn/diff/updated","params":{"threadId":thread,"turnId":"U","diff":"informational only"}}).to_string());
            a
        };
        frames[11] = activity
            .into_iter()
            .chain([frames[11].clone()])
            .collect::<Vec<_>>()
            .join("\n");
    }
    let mut rich = false;
    let mut stop_case = false;
    let mut expanded = String::new();
    let mut from = 0;
    for (i, cut) in [1, 1, 1, 2, 3, 5, 6, 12].into_iter().enumerate() {
        let mut wire = Vec::new();
        (&mut input).take(26001).read_until(b'\n', &mut wire)?;
        let body = check(i + 1, &wire, &thread, false).ok_or_else(invalid)?;
        if i == 7 {
            #[cfg(d3_crew)]
            crew::perform(&body)?;
            #[cfg(d3_assignment)]
            {
                expanded = match body.as_str() {
                    #[cfg(d3_native)]
                    marlotte_engine::interaction::assignment::NATIVE => {
                        "Inspect the resulting change."
                    }
                    "Change the greeting to Hello, crew!" => "Hello, crew!",
                    "Make it Hello, Marlotte crew!" => "Hello, Marlotte crew!",
                    "Exercise the failing greeting regression" => "Bad",
                    _ => return Err(invalid()),
                }
                .into();
            }
            rich = body == "Show a Markdown example";
            stop_case = body == "Stop this simulated exchange"
                || (cfg!(d3_mounted) && std::env::var_os("D3_TEST_STOP").is_some());
            if cfg!(c2_fixture) && body.len() == 4096 {
                expanded = "## A long reply\n\n".to_owned()
                    + &"Quoted text 🌱 and `code` after a long paragraph.\n\n".repeat(950);
            }
        }
        for line in &frames[from..cut] {
            writeln!(
                out,
                "{}",
                line.replace(&json!(FIRST).to_string(), &json!(body).to_string())
            )?;
        }
        from = cut;
        match i + 1 {
            1 => writeln!(
                out,
                "{}",
                json!({"method":"remoteControl/status/changed","params":{"status":"disabled","serverName":"local","installationId":"fiction","environmentId":null},"emittedAtMs":1234})
            )?,
            3 => writeln!(
                out,
                "{}",
                json!({"id":8,"result":{"authMethod":"chatgpt","authToken":null,"requiresOpenaiAuth":true}})
            )?,
            _ => {}
        }
        out.flush()?;
    }
    let mut stop = Vec::new();
    if !cfg!(c2_fixture) || stop_case {
        (&mut input).take(512).read_until(b'\n', &mut stop)?;
    } else {
        thread::sleep(Duration::from_millis(950));
    }
    if !stop.is_empty() {
        check(9, &stop, &thread, true).ok_or_else(invalid)?;
        for line in INTERRUPTED.lines().skip(12) {
            writeln!(out, "{}", scoped(line))?
        }
        out.flush()?;
        if input.read(&mut [0])? != 0 {
            return Err(invalid());
        }
        return Ok(0);
    }
    let (first, second) = if cfg!(d3_assignment) {
        expanded.split_at(1)
    } else if !expanded.is_empty() {
        ("Response\n\n", expanded.as_str())
    } else if rich {
        (
            "## A simulated review\n\n**Review",
            include_str!("response.md"),
        )
    } else {
        ("I received your message. ", "This is a simulated reply.")
    };
    let limits: Value = serde_json::from_str(&frames[5])?;
    writeln!(
        out,
        "{}",
        json!({"method":"account/rateLimits/updated","params":{"rateLimits":limits["result"]["rateLimits"]}})
    )?;
    for (i, line) in frames.iter().enumerate().skip(12) {
        let mut v: Value = serde_json::from_str(line)?;
        match i {
            12 => v["params"]["delta"] = json!(first),
            13 => v["params"]["delta"] = json!(second),
            14 => v["params"]["item"]["text"] = json!(format!("{first}{second}")),
            _ => {}
        }
        writeln!(out, "{v}")?;
    }
    out.flush()?;
    if cfg!(c2_fixture) && input.read(&mut [0])? != 0 {
        return Err(invalid());
    }
    Ok(0)
}
