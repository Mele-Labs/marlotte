//! `scripts/check-engine-deps` finds every way a crate could turn on `by-hand`, on or not.

use std::path::Path;
use std::process::Command;

use serde_json::{json, Value};

#[test]
fn no_crate_can_declare_a_way_to_name_a_repository_by_hand() {
    let root = Path::new(env!("CARGO_MANIFEST_DIR")).join("../..");
    let graph = Command::new(env!("CARGO"))
        .args(["metadata", "--format-version", "1", "--locked", "--features", "marlotte-crew-bridge/node"])
        .current_dir(&root)
        .output()
        .unwrap();
    assert!(graph.status.success(), "{}", String::from_utf8_lossy(&graph.stderr));
    let graph: Value = serde_json::from_slice(&graph.stdout).unwrap();
    let dir = tempfile::tempdir().unwrap();
    // The check on this workspace, with `crate_name` also declaring these.
    let check = |crate_name: &str, dependency: Option<Value>, feature: Option<(&str, &str)>| {
        let mut graph = graph.clone();
        let package = graph["packages"].as_array_mut().unwrap().iter_mut().find(|package| package["name"] == crate_name).unwrap();
        package["dependencies"].as_array_mut().unwrap().extend(dependency);
        if let Some((name, turns_on)) = feature {
            package["features"][name] = json!([turns_on]);
        }
        let file = dir.path().join("graph.json");
        std::fs::write(&file, graph.to_string()).unwrap();
        let done = Command::new("python3").arg(root.join("scripts/check-engine-deps")).arg("--metadata").arg(&file).output().unwrap();
        (done.status.success(), format!("{}{}", String::from_utf8_lossy(&done.stdout), String::from_utf8_lossy(&done.stderr)))
    };
    let on = |features: &[&str], rename: Option<&str>, kind: Option<&str>| {
        Some(json!({"name": "marlotte-github", "rename": rename, "optional": kind.is_none(), "features": features, "kind": kind}))
    };
    let engine = "marlotte-engine";

    let allowed = [check(engine, None, None), check(engine, on(&[], None, None), Some(("pulls", "dep:marlotte-github")))];
    for (passed, said) in allowed {
        assert!(passed, "{said}");
    }
    for (why, (passed, said)) in [
        ("an optional dependency", check(engine, on(&["by-hand"], None, None), None)),
        ("a dev-dependency", check(engine, on(&["by-hand"], None, Some("dev")), None)),
        ("a feature that is off", check(engine, on(&[], None, None), Some(("live", "marlotte-github/by-hand")))),
        ("a feature of an optional dependency", check(engine, on(&[], None, None), Some(("live", "marlotte-github?/by-hand")))),
        ("a renamed dependency", check(engine, on(&[], Some("pulls"), None), Some(("live", "pulls/by-hand")))),
        ("another feature of the crate itself", check("marlotte-github", None, Some(("live", "by-hand")))),
    ] {
        assert!(!passed && said.contains("turns on by-hand"), "{why}: {said}");
    }
}
