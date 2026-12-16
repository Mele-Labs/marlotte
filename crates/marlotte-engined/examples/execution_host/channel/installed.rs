//! In-memory input for the installed profile. The desktop shares only the request oracle.
//! Reuse the peer's channel, reservation, EOF and credit. The test chooses
//! the read boundaries without altering any original fixture.
use super::*;
#[cfg(all(test, s6_live))]
use marlotte_engine::interaction::ATTENDED_MESSAGE;
use serde_json::json;

#[cfg(all(test, s6_live))]
impl Offline {
    pub(crate) fn installed(mode: Mode) -> Self {
        let mut host = Self::launch(
            &Target {
                assignment: "fixture".into(),
                attempt: "attempt".into(),
                dispatch: "dispatch".into(),
                host_generation: 3,
                generation: 1,
            },
            mode,
        )
        .unwrap();
        host.intake.id.target = "one".into();
        // Exercise the installed profile's real lifetime and credit limits.
        #[cfg(s51_supervised)]
        {
            host.intake = live::live_intake(host.intake.id.clone(), host.intake.deadline);
        }
        host.installed = true;
        host
    }

    pub(crate) fn feed(&self, bytes: &[u8]) {
        assert!(self.installed);
        // Split the final LF from the body without faking EOF.
        let (head, tail) = bytes.split_at(bytes.len() - 1);
        self.intake.read_batch(head.chain(tail), false);
    }

    pub(crate) fn contradict(&self) {
        assert!(self.installed);
        self.intake.queue.lock().unwrap().originals[0].bytes = (&b"{}\n"[..]).into();
    }

    pub(crate) fn fixture(&self, start: usize, end: usize) -> String {
        self.peer
            .as_ref()
            .unwrap()
            .output()
            .split_inclusive('\n')
            .take(end)
            .skip(start - 1)
            .collect::<String>()
            .replace(FIRST, ATTENDED_MESSAGE)
            .replace("0.177.4", "0.178.0-alpha.5")
    }
}

#[cfg(all(test, s6_live))]
pub(super) fn matches_request(n: usize, bytes: &[u8], stopping: bool) -> bool {
    profile_request(n, bytes, stopping, "T", ATTENDED_MESSAGE)
}
pub(crate) fn profile_request(
    n: usize,
    bytes: &[u8],
    stopping: bool,
    thread: &str,
    body: &str,
) -> bool {
    let scoped = |i| {
        request(i)
            .unwrap()
            .replace("\"T\"", &json!(thread).to_string())
    };
    if stopping != (n == 9) {
        return false;
    }
    let expected = match n {
        #[cfg(d3_native)]
        1 => {
            let mut frame:serde_json::Value=serde_json::from_str(request(1).unwrap()).unwrap();
            frame["params"]["capabilities"]=json!({"experimentalApi":true});
            format!("{frame}\n")
        }
        #[cfg(not(d3_native))]
        1 => request(n).unwrap().to_owned(),
        2 => request(n).unwrap().to_owned(),
        3 => "{\"id\":8,\"method\":\"getAuthStatus\",\"params\":{\"includeToken\":false,\"refreshToken\":false}}\n".into(),
        5 => {
            let mut frame:serde_json::Value = serde_json::from_str(request(4).unwrap()).unwrap();
            frame["params"]["limit"]=json!(32);
            format!("{frame}\n")
        }
        6 => {
            let mut frame:serde_json::Value = serde_json::from_str(request(5).unwrap()).unwrap();
            frame["params"]["approvalsReviewer"]=json!("user");
            frame["params"]["config"]=json!({
                "web_search":"disabled",
                "features":{"shell_tool":false,"unified_exec":false,"multi_agent":false,
                "multi_agent_v2":false,"js_repl":false,"code_mode":false,"hooks":false,
                "enable_mcp_apps":false},
                "memories":{"generate_memories":false,"use_memories":false}
            });
            #[cfg(d3_native)]
            crate::channel::development::scope(&mut frame["params"]);
            format!("{frame}\n")
        },
        8 => scoped(7).replace(&json!(FIRST).to_string(),&json!(body).to_string()),
        4|7|9 => scoped(n-1),
        _ => return false,
    };
    bytes == expected.as_bytes()
}
