//! Fixed offline verifier. Read the pinned blobs as data, never import the
//! candidate or evaluate its code. Only the Engine decides the next permit.
use super::*;
use std::io::Write;
use std::process::Stdio;
use std::time::Instant;

#[test]
fn checked_pair_reopens_with_bound_preview() {
    scenario(Cut::None, Some(2));
}

#[test]
fn mismatched_limit_blocks_preview_across_reopen() {
    scenario(Cut::None, Some(3));
}

// The fixture language is one literal assignment and a one-digit data file.
// Exit 1 is a measured check failure. Unexpected exceptions fail the harness.
const CHECK: &str = r#"
import ast, re, sys
stage, source, data = sys.argv[1:]
def check(ok, detail):
    print(detail)
    sys.exit(0 if ok else 1)

if stage == "Format":
    check(re.fullmatch(r"limit = [0-9]\n", source) and re.fullmatch(r"[0-9]\n", data),
          "canonical assignment and data line")
if stage == "Build":
    compile(source, "label.py", "exec")
    print("compiled label.py", int(data))
    sys.exit(0)
[node] = ast.parse(source).body
[target] = node.targets
assert isinstance(target, ast.Name) and target.id == "limit"
value = ast.literal_eval(node.value)
limit = int(data)
if stage == "Unit":
    check(type(value) is int and value == 2 and 1 <= limit <= 9, f"value {value}, limit {limit}")
if stage == "Regression":
    check(value == limit, f"label.py {value}, limit.txt {limit}")
assert stage == "Preview" and type(value) is int and value == limit
print(f"<!doctype html><title>Limit</title><p>Limit {value}</p>")
"#;

pub(super) fn sha256(bytes: &[u8]) -> String {
    let mut child = Command::new("python3")
        .env_clear()
        .env("PATH", std::env::var_os("PATH").unwrap())
        .args([
            "-I",
            "-B",
            "-S",
            "-c",
            "import sys, hashlib; print(hashlib.sha256(sys.stdin.buffer.read()).hexdigest())",
        ])
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .spawn()
        .unwrap();
    child.stdin.take().unwrap().write_all(bytes).unwrap();
    let out = child.wait_with_output().unwrap();
    assert!(out.status.success());
    String::from_utf8(out.stdout).unwrap().trim().into()
}

fn observe(pair: &Pair, p: Permit, preview: &Path) -> (ResultRecord, Vec<u8>) {
    assert_eq!(p.checkpoint, pair.candidate);
    assert_eq!(p.tree, pair.tree(&pair.candidate));
    let started = Instant::now();
    let blob = |name| {
        let bytes = git(
            pair.root,
            &["cat-file", "blob", &format!("{}:{name}", pair.candidate)],
        );
        assert!(bytes.len() <= 64);
        String::from_utf8(bytes).unwrap()
    };
    let out = Command::new("python3")
        .env_clear()
        .env("PATH", std::env::var_os("PATH").unwrap())
        .current_dir(preview.parent().unwrap())
        .args([
            "-I",
            "-B",
            "-S",
            "-c",
            CHECK,
            &format!("{:?}", p.kind),
            &blob("label.py"),
            &blob("limit.txt"),
        ])
        .output()
        .unwrap();
    assert!(
        matches!(out.status.code(), Some(0 | 1)) && out.stderr.is_empty(),
        "{out:?}"
    );
    assert!(!out.stdout.is_empty() && out.stdout.len() <= 256);
    if p.kind == Kind::Preview && out.status.success() {
        fs::File::create_new(preview)
            .unwrap()
            .write_all(&out.stdout)
            .unwrap();
    }
    let r = ResultRecord {
        tree: p.tree.clone(),
        checkpoint: p.checkpoint.clone(),
        permit: p,
        passed: out.status.success(),
        cancelled: false,
        patch: None,
        digest: sha256(&out.stdout),
        bytes: out.stdout.len() as u64,
        elapsed_ms: started.elapsed().as_millis() as u64,
        reclaimed: true,
    };
    println!(
        "observed {:?} passed={} sha256={} output={:?}",
        r.permit.kind,
        r.passed,
        r.digest,
        String::from_utf8_lossy(&out.stdout)
    );
    (r, out.stdout)
}

// The fixture host holds the observation independently from the proposed
// receipt. In particular, Format cannot substitute another checkpoint here.
pub(super) fn accept(
    e: &mut Disposable,
    observed: &ResultRecord,
    proposed: ResultRecord,
    output: &[u8],
) -> Result<(), Hold> {
    if &proposed != observed
        || proposed.bytes != output.len() as u64
        || proposed.digest != sha256(output)
    {
        return Err(Hold::Integrity);
    }
    e.receive_work(proposed)
}

pub(super) fn run(pair: &Pair, e: &mut Disposable, preview: &Path) -> Vec<ResultRecord> {
    let mut results: Vec<ResultRecord> = Vec::new();
    for kind in [Format, Build, Unit, Regression, Kind::Preview] {
        let permit = e.next_work().unwrap();
        assert_eq!(permit.kind, kind);
        let (r, mut bytes) = observe(pair, permit, preview);
        let before = read(&e.db).unwrap();
        let mut stale = r.clone();
        stale.checkpoint = pair.base.clone();
        assert_eq!(accept(e, &r, stale, &bytes), Err(Hold::Integrity));
        let mut bad = r.clone();
        bad.passed = !bad.passed;
        assert_eq!(accept(e, &r, bad, &bytes), Err(Hold::Integrity));
        let mut wrong_size = r.clone();
        wrong_size.bytes += 1;
        assert_eq!(accept(e, &r, wrong_size, &bytes), Err(Hold::Integrity));
        let mut wrong = r.clone();
        wrong.permit.id.push('x');
        assert_eq!(e.receive_work(wrong), Err(Hold::Integrity));
        let mut other = r.clone();
        other.tree = pair.tree(&pair.base);
        assert_eq!(e.receive_work(other), Err(Hold::Conflict));
        if let Some(prior) = results.last() {
            assert_eq!(e.receive_work(prior.clone()), Err(Hold::Integrity));
        }
        if kind == Kind::Preview {
            bytes = fs::read(preview).unwrap();
            assert_eq!(
                bytes,
                b"<!doctype html><title>Limit</title><p>Limit 2</p>\n"
            );
        }
        bytes[0] ^= 1;
        assert_eq!(accept(e, &r, r.clone(), &bytes), Err(Hold::Integrity));
        bytes[0] ^= 1;
        assert_eq!(read(&e.db).unwrap(), before);
        let last = !r.passed || kind == Kind::Preview;
        if last {
            e.cut = Cut::Committed;
        }
        let result = accept(e, &r, r.clone(), &bytes);
        results.push(r);
        if last {
            assert_eq!(result, Err(Hold::Unknown));
            break;
        }
        result.unwrap();
        let work = e.state().unwrap().work.unwrap();
        assert_eq!(work.view.verification, "running");
        assert!(work.view.preview.is_none() && !preview.exists());
    }
    results
}

pub(super) fn inspect(
    e: &mut Disposable,
    allocation: &Allocation,
    path: &Path,
    checkpoint: &Snapshot,
    observed: &[ResultRecord],
    success: bool,
) {
    let view = e.view(allocation).unwrap();
    let work = e.state().unwrap().work.unwrap();
    assert!(work.pending.is_none());
    assert_eq!(&work.receipts[1..], observed);
    assert_eq!(
        view.sequence,
        checkpoint.sequence + 2 * observed.len() as u64
    );
    assert_eq!(view.tree, checkpoint.tree);
    assert_eq!(view.checkpoint, checkpoint.checkpoint);
    assert_eq!(view.files, checkpoint.files);
    assert_eq!(view.patch, checkpoint.patch);
    println!("receipts {}", serde_json::to_string(observed).unwrap());
    let last = observed.last().unwrap();
    if success {
        assert_eq!(observed.len(), 5);
        assert!(observed.iter().all(|r| r.passed));
        assert_eq!(view.state, "review");
        assert_eq!(view.verification, "passed");
        let item = view.preview.as_ref().unwrap();
        assert_eq!(item.state, "retained");
        assert_eq!(item.id, last.permit.id);
        assert_eq!(item.tree, view.tree);
        assert_eq!(item.sha256, last.digest);
        assert_eq!(item.bytes, last.bytes);
        let intact = || {
            fs::read(path).is_ok_and(|b| b.len() as u64 == item.bytes && sha256(&b) == item.sha256)
        };
        assert!(intact());
        // Only mutate the disposable copy, after proving the retained bytes.
        let mut changed = fs::read(path).unwrap();
        changed[0] ^= 1;
        fs::write(path, changed).unwrap();
        assert!(!intact());
        fs::rename(path, path.with_extension("held")).unwrap();
        assert!(!intact());
    } else {
        assert_eq!(observed.len(), 4);
        assert_eq!(last.permit.kind, Regression);
        assert!(!last.passed);
        assert_eq!(view.state, "blocked");
        assert_eq!(view.verification, "failed");
        assert!(view.preview.is_none() && !path.exists());
    }
    let before = read(&e.db).unwrap();
    assert_eq!(e.next_work(), Err(Hold::Denied));
    assert_eq!(e.receive_work(last.clone()), Err(Hold::Integrity));
    assert_eq!(read(&e.db).unwrap(), before);
    println!("reopened {}", serde_json::to_string(&view).unwrap());
}
