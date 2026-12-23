//! One disposable Pages store and one child editor, connected only by pipes.
//! Run the explicit command at the top of workspace/tools/page-roundtrip.cjs.
use super::*;
use std::io::{BufRead, BufReader, Write};
use std::process::{Command, Stdio};

#[test]
#[ignore = "explicit local TypeScript editor rehearsal; requires Node 24"]
fn roundtrip() {
    let mut f = Fixture::new();
    ok(run(
        &f.engine,
        &f.owner,
        "crew.register",
        json!({"scope":{"ship":"ship"},"role":"reader","title":"Reader"}),
        "register",
    ));
    let (reader, _) = f.bind("editor-reader");

    let mut child = Command::new("node")
        .current_dir(env!("CARGO_MANIFEST_DIR"))
        .arg("../../workspace/tools/page-roundtrip.cjs")
        .env_clear()
        .env("PATH", std::env::var_os("PATH").unwrap())
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .spawn()
        .expect("Node 24 required");
    let mut input = child.stdin.take().unwrap();
    let output = BufReader::new(child.stdout.take().unwrap());
    let mut done = false;
    let mut restarted = false;
    for line in output.lines().take(64) {
        let line = line.unwrap();
        if line == "done" {
            done = true;
            break;
        }
        if line == "restart" {
            assert!(!restarted);
            restarted = true;
            // The final SQLite connection closes before reopening the committed
            // database in a fresh fixture home. No existing credentials are used.
            drop(f.engine);
            let dir = tempfile::tempdir().unwrap();
            std::fs::rename(
                f.dir.path().join("fleet.sqlite"),
                dir.path().join("fleet.sqlite"),
            )
            .unwrap();
            let engine = Engine::open(dir.path()).unwrap();
            assert_eq!(
                engine
                    .lock_db()
                    .execute(
                        "UPDATE crew_owner SET token_sha256=?1 WHERE singleton=1",
                        [registry::sha256_hex(b"synthetic")]
                    )
                    .unwrap(),
                1
            );
            f = Fixture {
                dir,
                engine: engine.with_local_pages().unwrap(),
                owner: f.owner,
            };
            writeln!(input, "true").unwrap();
            continue;
        }
        let (action, body, key): (String, Value, String) = serde_json::from_str(&line).unwrap();
        let (caller, op) = match action.as_str() {
            "read" => (&f.owner, "pages.read"),
            "save" => (&f.owner, "pages.save"),
            "reader" => (&reader, "pages.read"),
            _ => panic!("unexpected editor action"),
        };
        let reply = run(&f.engine, caller, op, body, &key);
        if action == "reader" {
            assert_eq!(reply.error.as_ref().unwrap().code, ErrorCode::NotFound);
        }
        writeln!(input, "{}", json!(reply)).unwrap();
    }
    drop(input);
    assert!(child.wait().unwrap().success());
    assert!(done && restarted);
    let db = f.engine.lock_db();
    let counts: (u32, u32) = db
        .query_row(
            "SELECT (SELECT count(*) FROM page_version), (SELECT count(*) FROM page_receipt)",
            [],
            |row| Ok((row.get(0)?, row.get(1)?)),
        )
        .unwrap();
    assert_eq!(counts, (3, 4));
}
