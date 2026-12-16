//! Private adapter to the trusted, fixed offline checkout. No path, command,
//! source text or authorization evidence is accepted from the renderer.
use super::*;
use std::{
    os::unix::fs::MetadataExt,
    process::{Command, Stdio},
    time::Instant,
};
const SRC: &str = include_str!("../execution_host/development_fixture/src/main.rs");
const RULES: &str = include_str!("../execution_host/development_fixture/AGENTS.md");
const HOST: &str = concat!(
    env!("CARGO_MANIFEST_DIR"),
    "/examples/execution_host/development.py"
);
fn field(v: &Value, key: &str) -> Result<String, Hold> {
    v[key].as_str().map(str::to_owned).ok_or(Hold::Unknown)
}
fn root(a: &Allocation) -> Result<PathBuf, Hold> {
    let path = std::env::current_dir()
        .map_err(|_| Hold::Storage)?
        .parent()
        .ok_or(Hold::Invalid)?
        .join("allocation");
    let s = path.symlink_metadata().map_err(|_| Hold::Storage)?;
    if !s.is_dir() || s.mode() & 0o077 != 0 || format!("{}-{}", s.dev(), s.ino()) != a.root_id {
        return Err(Hold::Conflict);
    }
    Ok(path)
}
fn run(a: &Allocation, req: Value) -> Result<Value, Hold> {
    controlled(a, req, &mut || false)
}
fn controlled(a: &Allocation, req: Value, cancel: &mut dyn FnMut() -> bool) -> Result<Value, Hold> {
    if fs::read(HOST).map_err(|_| Hold::Storage)?
        != include_bytes!("../execution_host/development.py")
    {
        return Err(Hold::Integrity);
    }
    let mut child = Command::new("/opt/homebrew/bin/python3")
        .args(["-I", "-B", HOST])
        .arg(root(a)?)
        .env_clear()
        .env("PATH", "/opt/homebrew/bin:/usr/bin:/bin")
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()
        .map_err(|_| Hold::Storage)?;
    let mut pipe = child.stdin.take().ok_or(Hold::Storage)?;
    let sent = writeln!(pipe, "{req}");
    let mut reader = child.stdout.take().ok_or(Hold::Storage)?;
    let output = std::thread::spawn(move || {
        let mut buf = Vec::new();
        reader
            .by_ref()
            .take(262145)
            .read_to_end(&mut buf)
            .map(|_| buf)
    });
    let mut stopping = false;
    let start = Instant::now();
    let status = loop {
        if let Some(exit) = child.try_wait().map_err(|_| Hold::Unknown)? {
            break exit;
        }
        if !stopping && (cancel() || start.elapsed().as_secs() >= 60) {
            let _ = pipe.write_all(b"!");
            stopping = true;
        }
        std::thread::sleep(std::time::Duration::from_millis(5));
    };
    let bytes = output
        .join()
        .map_err(|_| Hold::Unknown)?
        .map_err(|_| Hold::Unknown)?;
    if sent.is_err() || !status.success() || bytes.len() > 262144 {
        return Err(Hold::Unknown);
    }
    serde_json::from_slice(&bytes).map_err(|_| Hold::Integrity)
}
fn request(a: &Allocation, id: &str, kind: Value) -> Value {
    json!({"assignment":a.assignment,"ship":a.ship,"repository":a.repository,"environment":a.environment,
 "baseline":a.baseline,"kind":kind,"id":id})
}
pub fn current(a: &Allocation, v: &Snapshot) -> Result<(), Hold> {
    let reply = run(a, request(a, "observe", json!("status")))?;
    if reply["outcome"] != "passed"
        || reply["current"] != true
        || reply["present"] != true
        || !reply["pending"].is_null()
        || reply["tree"] != v.tree
        || reply["checkpoint"] != v.checkpoint
        || reply["head"] != a.baseline
        || reply["released"] != false
        || reply["results"]["prepare"]["tree"] != a.tree
        || reply["results"]["prepare"]["checkpoint"] != a.checkpoint
    {
        return Err(Hold::Integrity);
    }
    if let Some(expected) = &v.preview {
        let actual = &reply["previews"][&expected.id];
        if actual["id"] != expected.id
            || actual["tree"] != v.tree
            || actual["state"] != "retained"
            || actual["sha256"] != expected.sha256
            || actual["bytes"] != expected.bytes
        {
            return Err(Hold::Integrity);
        }
    }
    Ok(())
}
fn source(label: &str) -> String {
    SRC.replacen("\"Hello\"", &format!("\"{label}\""), 1)
}
pub fn perform(
    a: &Allocation,
    p: Permit,
    follow: bool,
    cancel: &mut dyn FnMut() -> bool,
) -> Result<ResultRecord, Hold> {
    let started = Instant::now();
    let mut req = request(a, &p.id, json!(p.kind));
    req["tree"] = json!(p.tree);
    if let Some(label) = &p.replacement {
        req["text"] = json!(source(label))
    }
    if cfg!(d3_native) {
        req["native"] = json!(true);
        req["checkpoint"] = json!(p.checkpoint);
    }
    let v = controlled(a, req, cancel)?;
    let cancelled =
        v["outcome"] == "interrupted" && v["reason"] == "cancelled" && v["complete"] == false;
    let mut patch = None;
    if v["kind"] != json!(p.kind)
        || v["id"] != p.id
        || v["reclaimed"] != true
        || !cancelled && !matches!(v["outcome"].as_str(), Some("passed" | "failed"))
    {
        return Err(Hold::Unknown);
    }
    let passed = v["outcome"] == "passed";
    let tree = field(&v, "tree")?;
    let checkpoint = field(&v, "checkpoint")?;
    let mut digest = field(&v, "request")?;
    let mut bytes = 0;
    if p.kind == Kind::Checkpoint {
        if v["changed"] != json!(["src/main.rs"]) {
            return Err(Hold::Integrity);
        }
        patch = Some(field(&v, "patch")?);
    } else if p.kind == Kind::Inspect {
        let text = source(if follow { "Hello, crew!" } else { "Hello" });
        if v["instructions"] != json!(["AGENTS.md"])
            || v["guidance"] != RULES
            || v["source"] != text
            || !text.lines().any(|l| l.starts_with("fn greeting()"))
        {
            return Err(Hold::Integrity);
        }
    } else if p.kind != Kind::Edit {
        let exit = v["exit"].as_i64();
        if exit.is_none() && !(cancelled && v["started"] == false && v["exit"].is_null()) {
            return Err(Hold::Unknown);
        }
        let mismatch = cfg!(d3_native)
            && p.kind == Kind::Preview
            && v["reason"] == "objective-mismatch"
            && !passed;
        if !cancelled && (v["complete"] != true || (passed || mismatch) != (exit == Some(0))) {
            return Err(Hold::Integrity);
        }
        bytes = v["output_bytes"].as_u64().ok_or(Hold::Unknown)?;
        digest = field(&v, "output_sha256")?;
        if passed && p.kind == Kind::Preview {
            let item = &v["preview"];
            if item["tree"] != tree || item["state"] != "retained" || item["id"] != p.id {
                return Err(Hold::Integrity);
            }
            digest = field(item, "sha256")?;
            bytes = item["bytes"].as_u64().ok_or(Hold::Integrity)?;
        }
    }
    let elapsed_ms = started.elapsed().as_millis() as u64;
    eprintln!(
        "host {:?} {} {} passed={} bytes={} ms={} reclaimed=true",
        p.kind, p.id, tree, passed, bytes, elapsed_ms
    );
    Ok(ResultRecord {
        permit: p,
        tree,
        checkpoint,
        passed,
        cancelled,
        patch,
        elapsed_ms,
        bytes,
        digest,
        reclaimed: true,
    })
}
