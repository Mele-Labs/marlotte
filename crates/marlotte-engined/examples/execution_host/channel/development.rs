//! Thread-local native workspace permissions. Assignment intent is checked separately.
use serde_json::{json, Value};

// Native workspace-write includes the cwd. The runtime may list it explicitly.
// Never authorize an extra repository, network access or an unrestricted fallback.
pub(crate) fn policy(v: &Value, cwd: &str) -> bool {
    let s = &v["sandbox"];
    let profile = &v["activePermissionProfile"];
    (profile.is_null()
        || profile == &json!({"id":":workspace"})
        || profile == &json!({"id":":workspace","extends":null}))
        && s["type"] == "workspaceWrite"
        && s["networkAccess"] == false
        && (s["writableRoots"] == json!([]) || s["writableRoots"] == json!([cwd]))
        && s["excludeTmpdirEnvVar"].is_boolean()
        && s["excludeSlashTmp"].is_boolean()
        && s.as_object().is_some_and(|m| m.len() == 5)
        && matches!(
            v["approvalPolicy"].as_str(),
            Some("on-request" | "untrusted" | "on-failure" | "never")
        )
        && matches!(
            v["approvalsReviewer"].as_str(),
            Some("user" | "auto_review")
        )
}

pub(crate) fn scope(p: &mut Value) {
    let m = p.as_object_mut().unwrap();
    m.remove("approvalPolicy");
    m.remove("approvalsReviewer");
    p["sandbox"] = json!("workspace-write");
    let features = p["config"]["features"].as_object_mut().unwrap();
    features.remove("shell_tool");
    features.remove("unified_exec");
}

#[derive(Default)]
pub(crate) struct Activity {
    open: Option<Value>,
    operations: usize,
}

impl Activity {
    pub(crate) fn output(&self, kind: &str, id: &str) -> bool {
        self.open
            .as_ref()
            .is_some_and(|v| v["type"] == kind && v["id"] == id)
    }
    pub(crate) fn idle(&self) -> bool {
        self.open.is_none()
    }
    pub(crate) fn item(
        &mut self,
        item: &Value,
        opening: bool,
        after_input: bool,
        cwd: &str,
    ) -> Result<bool, ()> {
        let command = item["type"] == "commandExecution";
        if !command && item["type"] != "fileChange" {
            if !matches!(
                item["type"].as_str(),
                Some("reasoning" | "userMessage" | "agentMessage")
            ) {
                return Err(());
            }
            return if self.open.is_none() {
                Ok(false)
            } else {
                Err(())
            };
        }
        if !after_input || opening != self.open.is_none() || self.operations >= 32 {
            return Err(());
        }
        let mut value = item.clone();
        let map = value.as_object_mut().ok_or(())?;
        let failed = command && !opening && item["status"] == "failed";
        if map.remove("status")
            != Some(json!(if opening {
                "inProgress"
            } else if failed {
                "failed"
            } else {
                "completed"
            }))
        {
            return Err(());
        }
        if command {
            let cmd = item["command"].as_str().ok_or(())?;
            let dir = std::path::Path::new(item["cwd"].as_str().ok_or(())?);
            if cmd.trim().is_empty()
                || cmd.len() > 16384
                || cmd.contains('\0')
                || !dir.starts_with(cwd)
                || dir
                    .components()
                    .any(|x| x == std::path::Component::ParentDir)
                || !matches!(
                    item["source"].as_str(),
                    Some("agent" | "unifiedExecStartup" | "unifiedExecInteraction")
                )
                || !item["pluginId"].is_null()
                || !item["scriptPath"].is_null()
                || !item["commandActions"]
                    .as_array()
                    .is_some_and(|a| a.len() <= 128 && a.iter().all(|v| v.is_object()))
            {
                return Err(());
            }
            if !(if opening {
                item["exitCode"].is_null()
            } else if failed {
                item["exitCode"].as_i64().is_some_and(|n| n != 0)
            } else {
                item["exitCode"] == 0
            }) {
                return Err(());
            }
            if !item["aggregatedOutput"].is_null()
                && !item["aggregatedOutput"]
                    .as_str()
                    .is_some_and(|s| s.len() <= 16384)
            {
                return Err(());
            }
            for field in ["exitCode", "durationMs", "aggregatedOutput"] {
                map.remove(field);
            }
            if map.keys().any(|k| {
                !matches!(
                    k.as_str(),
                    "id" | "type"
                        | "cwd"
                        | "command"
                        | "processId"
                        | "source"
                        | "commandActions"
                        | "pluginId"
                        | "scriptPath"
                )
            }) {
                return Err(());
            }
        } else {
            let changes = item["changes"].as_array().ok_or(())?;
            if changes.is_empty() || changes.len() > 128 || map.len() != 3 {
                return Err(());
            }
            for change in changes {
                let file = std::path::Path::new(change["path"].as_str().ok_or(())?);
                let relative = if file.is_absolute() {
                    file.strip_prefix(cwd).map_err(|_| ())?
                } else {
                    file
                };
                if relative.as_os_str().is_empty()
                    || relative
                        .components()
                        .any(|x| !matches!(x,std::path::Component::Normal(n) if n!=".git"))
                    || change.as_object().is_none_or(|v| v.len() != 3)
                    || ![
                        json!({"type":"update","movePath":null}),
                        json!({"type":"add"}),
                        json!({"type":"delete"}),
                    ]
                    .contains(&change["kind"])
                    || !change["diff"]
                        .as_str()
                        .is_some_and(|d| !d.is_empty() && d.len() <= 65536)
                {
                    return Err(());
                }
            }
        }
        if opening {
            self.open = Some(value)
        } else {
            if self.open.take() != Some(value) {
                return Err(());
            }
            self.operations += 1;
        }
        Ok(true)
    }
}

// Emitted by the fictional child. The test independently supplies the file bytes.
pub(crate) fn frames(thread: &str) -> Vec<String> {
    let mut result = vec![];
    for command in [true, false] {
        for opening in [true, false] {
            let mut item = if command {
                json!({"type":"commandExecution","id":"cmd","pluginId":null,"scriptPath":null,"command":"cat AGENTS.md src/main.rs","cwd":"/empty","processId":"123","source":"agent","commandActions":[],"aggregatedOutput":null,"exitCode":null,"durationMs":null})
            } else {
                json!({"type":"fileChange","id":"edit","changes":[{"path":"/empty/src/main.rs","kind":{"type":"update","movePath":null},"diff":"@@ -2 +2 @@\n-    \"Hello\"\n+    \"Hello, crew!\""}]})
            };
            if command && !opening {
                item["exitCode"] = json!(0);
                item["durationMs"] = json!(1);
            }
            item["status"] = json!(if opening { "inProgress" } else { "completed" });
            let mut params = json!({"threadId":thread,"turnId":"U","item":item});
            params[if opening {
                "startedAtMs"
            } else {
                "completedAtMs"
            }] = json!(2500);
            result.push(
                json!({"method":if opening{"item/started"}else{"item/completed"},"params":params})
                    .to_string(),
            );
        }
    }
    result
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn native_boundaries() {
        let v = json!({"approvalPolicy":"on-request","approvalsReviewer":"user","sandbox":{"type":"workspaceWrite","writableRoots":[],"networkAccess":false,"excludeTmpdirEnvVar":false,"excludeSlashTmp":false}});
        assert!(policy(&v, "/empty"));
        let mut automatic = v.clone();
        automatic["approvalsReviewer"] = json!("auto_review");
        assert!(policy(&automatic, "/empty"));
        automatic["approvalsReviewer"] = json!("other");
        assert!(!policy(&automatic, "/empty"));
        for (field, value) in [
            ("type", json!("dangerFullAccess")),
            ("networkAccess", json!(true)),
            ("writableRoots", json!(["/other"])),
        ] {
            let mut bad = v.clone();
            bad["sandbox"][field] = value;
            assert!(!policy(&bad, "/empty"));
        }
        let items = frames("T")
            .into_iter()
            .map(|s| serde_json::from_str::<Value>(&s).unwrap()["params"]["item"].clone())
            .collect::<Vec<_>>();
        let mut params = json!({"cwd":"/empty","sandbox":"read-only","config":{"features":{}}});
        scope(&mut params);
        assert_eq!(params["sandbox"], "workspace-write");
        for name in ["permissions", "approvalPolicy", "approvalsReviewer"] {
            assert!(params.get(name).is_none());
        }
        for command in [
            "cargo fmt",
            "cargo build",
            "cargo test",
            "git status",
            "rg greeting",
            "/bin/zsh -lc 'cat src/main.rs'",
        ] {
            let mut a = Activity::default();
            for (i, v) in items[..2].iter().enumerate() {
                let mut tool = v.clone();
                tool["command"] = json!(command);
                tool["commandActions"] = json!([{"type":"unknown","command":command}]);
                assert_eq!(a.item(&tool, i == 0, true, "/empty"), Ok(true));
            }
        }
        let mut trial = Activity::default();
        let mut failed = items[1].clone();
        failed["exitCode"] = json!(101);
        failed["status"] = json!("failed");
        assert!(trial.item(&items[0], true, true, "/empty").is_ok());
        assert!(trial.output("commandExecution", "cmd"));
        assert!(!trial.output("commandExecution", "other"));
        assert!(trial.item(&failed, false, true, "/empty").is_ok());
        for _ in 1..32 {
            assert!(trial.item(&items[0], true, true, "/empty").is_ok());
            assert!(trial.item(&items[1], false, true, "/empty").is_ok());
        }
        assert!(trial.idle());
        assert!(trial.item(&items[0], true, true, "/empty").is_err());
        let mut a = Activity::default();
        for kind in [
            "mcpToolCall",
            "webSearch",
            "dynamicToolCall",
            "collabAgentToolCall",
            "newTool",
        ] {
            assert!(a
                .item(&json!({"type":kind,"id":"tool"}), true, true, "/empty")
                .is_err());
        }

        for (i, v) in items.iter().enumerate() {
            assert_eq!(a.item(v, i % 2 == 0, true, "/empty"), Ok(true));
        }
        for (i, key, text) in [
            (0, "/command", ""),
            (0, "/cwd", "/"),
            (2, "/changes/0/path", "/empty/../else"),
            (2, "/changes/0/kind/movePath", "/outside"),
            (2, "/changes/0/path", "/empty/.git/config"),
        ] {
            let mut bad = items[i].clone();
            *bad.pointer_mut(key).unwrap() = json!(text);
            assert!(a.item(&bad, true, true, "/empty").is_err());
        }
        assert!(a.item(&items[0], true, true, "/empty").unwrap());
        assert!(a.item(&items[0], true, true, "/empty").is_err());
        assert!(a.item(&items[3], false, true, "/empty").is_err());
    }
}
