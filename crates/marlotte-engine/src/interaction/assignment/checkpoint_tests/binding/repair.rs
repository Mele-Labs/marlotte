//! One explicit repair of a synthetic proposal. Only test code may seed turns.
//! Engine permits, SQLite receipts, seal reconciliation and views are real.
use super::verify::{accept, sha256};
use super::*;
use std::time::Instant;

const SCOPE: &str = "Set limit to 2 in changed root label-<lowercase>.py files.";
const REPAIR: &str = "Repair the failed limits against the same baseline.";

// A trusted test decision names the exact failure the reviewer inspected.
// Persist the second synthetic proposal and consume the decision together.
fn repair(
    e: &mut Disposable,
    a: &Allocation,
    seen: &Snapshot,
    failed: &ResultRecord,
    request: Request,
) -> Result<(), Hold> {
    if !e.allowed()
        || !e.evidence.submit
        || !e.evidence.host_owned
        || !e.evidence.eligible
        || !e.evidence.reservation_intact
        || !e.evidence.bootstrap
        || !e.evidence.cost_enforced
        || e.evidence.capacity_including_own == 0
        || e.evidence.actual != e.evidence.approved.route
        || request.body != REPAIR
        || request.intent != "desktop-2"
        || seen.objective != SCOPE
        || seen.state != "blocked"
        || seen.verification != "failed"
        || seen.base != a.baseline
        || seen.checkpoint != failed.checkpoint
        || seen.tree != failed.tree
        || failed.permit.kind != Regression
        || failed.passed
        || !failed.reclaimed
        || failed.cancelled
        || &e.view(a)? != seen
    {
        return Err(Hold::Denied);
    }
    let mut s = e.state()?;
    let w = s.work.as_mut().ok_or(Hold::Integrity)?;
    if w.pending.is_some()
        || w.receipts.last() != Some(failed)
        || w.inputs.len() != 1
        || s.records.len() != 1
        || w.view.instructions.len() != 1
    {
        return Err(Hold::Denied);
    }
    let turn = &s.records[0].turn;
    let mut target = turn.target.clone().ok_or(Hold::Integrity)?;
    if seen.attempt.as_ref() != Some(&target.attempt)
        || target.assignment != a.assignment
        || turn.message.intent != w.request().intent
        || turn.disputed
        || !turn.has(Fact::Reclaimed)
        || !turn.has(Fact::Completed)
    {
        return Err(Hold::Conflict);
    }
    target.attempt = e.id();
    target.dispatch = e.id();
    w.view.attempt = Some(target.attempt.clone());
    let mut message = turn.message.clone();
    message.body = request.body.clone();
    message.intent = request.intent.clone();
    message.revision = "2".into();
    message.approval = format!("proposal-{}", request.intent);
    s.records.push(Record {
        turn: Turn {
            message,
            receipt: e.id(),
            target: Some(target),
            facts: vec![
                Fact::Answer("Synthetic repair proposal".into()),
                Fact::Completed,
                Fact::Reclaimed,
            ],
            stops: vec![],
            disputed: false,
        },
        frames: vec![],
        intake: None,
    });
    w.view.instructions.push(Instruction {
        intent: request.intent.clone(),
        body: request.body.clone(),
        revision: 2,
        ship: a.ship.clone(),
        assignment: a.assignment.clone(),
        state: "accepted".into(),
    });
    w.inputs.push(request);
    w.step = 0;
    w.view.files.clear();
    w.view.patch = None;
    w.view.preview = None;
    w.view.verification = "pending".into();
    w.transition(
        "investigating",
        "Explicit offline repair of the failed checkpoint",
    );
    e.commit(s, "fixture", &a.assignment, "repair", true)
}

fn scoped(pair: &Pair) -> Result<Vec<String>, Hold> {
    let files = pair.inventory()?;
    for name in &files {
        if !name
            .strip_prefix("label-")
            .and_then(|n| n.strip_suffix(".py"))
            .is_some_and(|stem| !stem.is_empty() && stem.bytes().all(|c| c.is_ascii_lowercase()))
        {
            return Err(Hold::Denied);
        }
    }
    Ok(files)
}

fn checkpoint(e: &mut Disposable, a: &Allocation, pair: &Pair) -> Result<(), Hold> {
    let view = e.view(a)?;
    if view.objective != SCOPE
        || view.base != pair.base
        || a.root_id != pair.root.to_str().unwrap()
        || git(pair.root, &["rev-list", "--parents", "-1", &pair.candidate])
            != format!("{} {}\n", pair.candidate, view.checkpoint).as_bytes()
    {
        return Err(Hold::Conflict);
    }
    // Check the full baseline delta AND the repair delta. Reverting a failed
    // path out of the final inventory must not skip its regression check.
    let files = scoped(pair)?;
    let delta = Pair {
        root: pair.root,
        base: view.checkpoint.clone(),
        candidate: pair.candidate.clone(),
    };
    if scoped(&delta)?.iter().any(|p| !files.contains(p)) {
        return Err(Hold::Denied);
    }
    let patch = pair.patch()?;
    if patch.is_empty() || patch.len() > 32768 {
        return Err(Hold::Invalid);
    }
    let permit = e.next_work()?;
    assert_eq!(permit.kind, Kind::Checkpoint);
    let result = ResultRecord {
        permit,
        tree: pair.tree(&pair.candidate),
        checkpoint: pair.candidate.clone(),
        passed: true,
        cancelled: false,
        bytes: patch.len() as u64,
        digest: sha256(patch.as_bytes()),
        patch: Some(patch),
        elapsed_ms: 0,
        reclaimed: true,
    };
    let paths: Vec<_> = files.iter().map(String::as_str).collect();
    pair.receive_from(e, &paths, result, &view.checkpoint)
}

// Fixed checker compiles literals without importing or running the candidate.
// Evaluate every blob even after a failed predicate. Only validated names and
// numeric literals enter the preview.
const CHECK: &str = r#"
import ast,json,re,sys
stage = sys.argv[1]
rows = []
for name, source in json.loads(sys.argv[2]):
    if stage == 'Format':
        passed = re.fullmatch(r'limit = [0-9]+\n',source) is not None
    elif stage == 'Build':
        compile(source,name,'exec')
        passed = True
    else:
        [node] = ast.parse(source).body
        value = ast.literal_eval(node.value)
        passed = type(value) is int and 0 < value <= 9
        if stage != 'Unit':
            passed = passed and value == 2
    rows.append((name,passed))
ok = all(passed for _,passed in rows)
if stage == 'Preview' and ok:
    print('<!doctype html><title>Limits</title>' + ''.join(f'<p>{name} = 2</p>' for name,_ in rows))
else:
    print(json.dumps([stage,rows]))
sys.exit(0 if ok else 1)
"#;

fn verify_all(
    e: &mut Disposable,
    a: &Allocation,
    pair: &Pair,
    preview: &Path,
    old: &[ResultRecord],
) {
    let view = e.view(a).unwrap();
    assert_eq!(view.files, scoped(pair).unwrap());
    assert_eq!(view.patch, Some(pair.patch().unwrap()));
    assert_eq!(view.verification, "pending");
    assert!(view.preview.is_none());
    for kind in [Format, Build, Unit, Regression, Kind::Preview] {
        let p = e.next_work().unwrap();
        assert_eq!(p.kind, kind);
        assert_eq!(p.checkpoint, pair.candidate);
        assert_eq!(p.tree, pair.tree(&pair.candidate));
        assert_eq!(e.next_work(), Err(Hold::Denied));
        if let Some(prior) = old.iter().find(|r| r.permit.kind == kind) {
            assert_eq!(e.receive_work(prior.clone()), Err(Hold::Integrity));
        }
        let started = Instant::now();
        let inputs: Vec<_> = view
            .files
            .iter()
            .map(|name| {
                let bytes = git(
                    pair.root,
                    &["cat-file", "blob", &format!("{}:{name}", p.checkpoint)],
                );
                assert!(bytes.len() <= 64);
                (name, String::from_utf8(bytes).unwrap())
            })
            .collect();
        let data = serde_json::to_string(&inputs).unwrap();
        assert!(data.len() <= 32768);
        let out = Command::new("python3")
            .env_clear()
            .env("PATH", std::env::var_os("PATH").unwrap())
            .current_dir(preview.parent().unwrap())
            .args(["-I", "-S", "-B", "-c", CHECK, &format!("{kind:?}"), &data])
            .output()
            .unwrap();
        assert!(
            matches!(out.status.code(), Some(0 | 1)) && out.stderr.is_empty(),
            "{out:?}"
        );
        assert!(!out.stdout.is_empty() && out.stdout.len() <= 32768);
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
        if kind == Kind::Preview {
            assert!(r.passed);
            fs::write(preview, &out.stdout).unwrap();
            assert_eq!(fs::read(preview).unwrap(), out.stdout);
        }
        println!(
            "check {} {:?} {}",
            r.checkpoint,
            kind,
            String::from_utf8_lossy(&out.stdout).trim_end()
        );
        if !r.passed || kind == Kind::Preview {
            e.cut = Cut::Committed;
            assert_eq!(accept(e, &r, r.clone(), &out.stdout), Err(Hold::Unknown));
            assert_eq!(e.next_work(), Err(Hold::Integrity));
            return;
        }
        accept(e, &r, r.clone(), &out.stdout).unwrap();
        assert_eq!(e.view(a).unwrap().verification, "running");
    }
}

// Only these fixture generators choose filenames. Neither admission nor the
// verification loop knows the generated inventory in advance.
fn edit(root: &Path, stem: &str, value: u8) {
    fs::write(
        root.join(format!("label-{stem}.py")),
        format!("limit = {value}\n"),
    )
    .unwrap();
}
fn checkpoint_commit(root: &Path, message: &str) -> String {
    git(root, &["add", "--", "label-*.py"]);
    git(
        root,
        &["commit", "-qm", message, "--only", "--", "label-*.py"],
    );
    String::from_utf8(git(root, &["rev-parse", "HEAD"]))
        .unwrap()
        .trim()
        .into()
}

fn cycle(additions: &[&str], repair_additions: &[&str], success: bool) {
    let dir = tempfile::tempdir().unwrap();
    let root = &dir.path().join("fixture");
    fs::create_dir(root).unwrap();
    git(
        root,
        &[
            "init",
            "--template=",
            "--object-format=sha1",
            "-b",
            "fixture",
        ],
    );
    edit(root, "start", 1);
    let base = commit(root, "base");
    let notes = root.join("notes");
    fs::write(&notes, "staged").unwrap();
    git(root, &["add", "notes"]);
    fs::write(&notes, "unstaged").unwrap();
    let staged = git(root, &["show", ":notes"]);
    let unrelated = git(root, &["diff", "--", "notes"]);
    edit(root, "start", 2);
    for stem in additions {
        edit(root, stem, 2);
    }
    let faulty = additions.last().copied().unwrap_or("start");
    edit(root, faulty, 3);
    let first = Pair {
        root,
        base: base.clone(),
        candidate: checkpoint_commit(root, "failed"),
    };
    let path = dir.path().join("db");
    let preview = dir.path().join("preview.html");
    let clock = crate::ManualClock::new(OffsetDateTime::UNIX_EPOCH);
    let mut custody = SyntheticCustody::default();
    let mut sink = NoEffects;
    let (mut e, a) = open_fixture(&first, &path, &mut custody, &clock, &mut sink, SCOPE);
    let request = || Request {
        intent: "desktop-2".into(),
        body: REPAIR.into(),
    };
    assert_eq!(e.admit_work(request()), Err(Hold::Denied));
    checkpoint(&mut e, &a, &first).unwrap();
    let pending = e.view(&a).unwrap();
    let initial = e.state().unwrap().work.unwrap().receipts.pop().unwrap();
    assert_eq!(
        repair(&mut e, &a, &pending, &initial, request()),
        Err(Hold::Denied)
    );
    verify_all(&mut e, &a, &first, &preview, &[]);
    drop(e);
    let (mut e, _) = open_fixture(&first, &path, &mut custody, &clock, &mut sink, SCOPE);
    let failure = e.view(&a).unwrap();
    let original = e.state().unwrap();
    let first_work = original.work.unwrap();
    let old = &first_work.receipts;
    let failed = old.last().unwrap();
    assert_eq!(failure.state, "blocked");
    assert_eq!(failed.permit.kind, Regression);
    assert!(!failed.passed && !preview.exists());
    println!("failure {}", serde_json::to_string(&failure).unwrap());
    assert_eq!(e.next_work(), Err(Hold::Denied));
    let before = read(&e.db).unwrap();
    let mut stale = failure.clone();
    stale.sequence -= 1;
    assert_eq!(
        repair(&mut e, &a, &stale, failed, request()),
        Err(Hold::Denied)
    );
    let mut wrong = failed.clone();
    wrong.permit.id.push('x');
    assert_eq!(
        repair(&mut e, &a, &failure, &wrong, request()),
        Err(Hold::Denied)
    );
    let mut unknown = failure.clone();
    unknown.state = "uncertain".into();
    assert_eq!(
        repair(&mut e, &a, &unknown, failed, request()),
        Err(Hold::Denied)
    );
    assert_eq!(read(&e.db).unwrap(), before);
    e.cut = Cut::Committed;
    assert_eq!(
        repair(&mut e, &a, &failure, failed, request()),
        Err(Hold::Unknown)
    );
    assert_eq!(
        repair(&mut e, &a, &failure, failed, request()),
        Err(Hold::Integrity)
    );
    drop(e);
    let (mut e, _) = open_fixture(&first, &path, &mut custody, &clock, &mut sink, SCOPE);
    assert_eq!(
        repair(&mut e, &a, &failure, failed, request()),
        Err(Hold::Denied)
    );
    assert_eq!(checkpoint(&mut e, &a, &first), Err(Hold::Conflict));
    let repairing = e.view(&a).unwrap();
    assert_ne!(repairing.attempt, failure.attempt);
    assert_eq!(repairing.verification, "pending");
    edit(root, faulty, 2);
    for stem in repair_additions {
        edit(root, stem, if success { 2 } else { 4 });
    }
    let second = Pair {
        root,
        base,
        candidate: checkpoint_commit(root, "repair"),
    };
    checkpoint(&mut e, &a, &second).unwrap();
    verify_all(&mut e, &a, &second, &preview, old);
    drop(e);
    let (mut e, _) = open_fixture(&first, &path, &mut custody, &clock, &mut sink, SCOPE);
    let final_view = e.view(&a).unwrap();
    let state = e.state().unwrap();
    assert_eq!(state.records.len(), 2);
    assert_ne!(state.records[0].turn.receipt, state.records[1].turn.receipt);
    assert_ne!(
        state.records[0].turn.target.as_ref().unwrap().dispatch,
        state.records[1].turn.target.as_ref().unwrap().dispatch
    );
    assert!(state.records.starts_with(&original.records));
    let w = state.work.unwrap();
    assert!(w.pending.is_none());
    assert!(w.receipts.starts_with(old));
    assert!(final_view.events.starts_with(&failure.events));
    assert!(final_view.instructions.starts_with(&failure.instructions));
    assert_eq!(final_view.base, first.base);
    assert_eq!(final_view.attempt, repairing.attempt);
    assert_eq!(final_view.files, scoped(&second).unwrap());
    assert_eq!(final_view.patch, Some(second.patch().unwrap()));
    assert_ne!(failure.tree, final_view.tree);
    let fresh = &w.receipts[old.len()..];
    for r in fresh {
        assert_eq!(r.tree, final_view.tree);
        assert_eq!(r.checkpoint, second.candidate);
        assert!(old.iter().all(|o| o.permit.id != r.permit.id));
    }
    let last = fresh.last().unwrap();
    if success {
        assert_eq!(final_view.state, "review");
        assert_eq!(final_view.verification, "passed");
        assert_eq!(last.permit.kind, Kind::Preview);
        assert!(fresh.iter().all(|r| r.passed));
        let item = final_view.preview.as_ref().unwrap();
        let bytes = fs::read(&preview).unwrap();
        let body: String = final_view
            .files
            .iter()
            .map(|f| format!("<p>{f} = 2</p>"))
            .collect();
        assert_eq!(
            bytes,
            format!("<!doctype html><title>Limits</title>{body}\n").as_bytes()
        );
        assert_eq!(item.tree, final_view.tree);
        assert_eq!(item.id, last.permit.id);
        assert_eq!(item.bytes, bytes.len() as u64);
        assert_eq!(item.sha256, sha256(&bytes));
    } else {
        assert_eq!(final_view.state, "blocked");
        assert_eq!(final_view.verification, "failed");
        assert_eq!(last.permit.kind, Regression);
        assert!(!last.passed && final_view.preview.is_none() && !preview.exists());
    }
    let sealed = read(&e.db).unwrap();
    assert_eq!(
        repair(&mut e, &a, &final_view, last, request()),
        Err(Hold::Denied)
    );
    assert_eq!(e.receive_work(last.clone()), Err(Hold::Integrity));
    assert_eq!(e.next_work(), Err(Hold::Denied));
    assert_eq!(read(&e.db).unwrap(), sealed);
    assert_eq!(git(root, &["show", ":notes"]), staged);
    assert_eq!(git(root, &["diff", "--", "notes"]), unrelated);
    assert_eq!(fs::read(&notes).unwrap(), b"unstaged");
    println!("receipts {}", serde_json::to_string(&w.receipts).unwrap());
    println!("final {}", serde_json::to_string(&final_view).unwrap());
}

#[test]
fn repair_rechecks_unchanged_and_added_labels() {
    cycle(&["blue", "red"], &["amber", "violet"], true);
}
#[test]
fn repair_existing_label() {
    cycle(&[], &[], true);
}
#[test]
fn failing_new_label_exhausts_repair() {
    cycle(&["green"], &["purple"], false);
}

#[test]
fn scope_escape_and_unknown_check_do_not_authorize_repair() {
    let dir = tempfile::tempdir().unwrap();
    let root = &dir.path().join("fixture");
    fs::create_dir(root).unwrap();
    git(
        root,
        &[
            "init",
            "--template=",
            "--object-format=sha1",
            "-b",
            "fixture",
        ],
    );
    edit(root, "scope", 1);
    let base = commit(root, "base");
    edit(root, "scope", 3);
    let pair = Pair {
        root,
        base: base.clone(),
        candidate: commit(root, "change"),
    };
    fs::write(root.join("outside.txt"), "excluded").unwrap();
    // Construct a sibling with the same parent so the scope guard is decisive.
    git(root, &["add", "outside.txt"]);
    let tree = String::from_utf8(git(root, &["write-tree"])).unwrap();
    let outside = Pair {
        root,
        base: base.clone(),
        candidate: String::from_utf8(git(
            root,
            &["commit-tree", tree.trim(), "-p", &base, "-m", "outside"],
        ))
        .unwrap()
        .trim()
        .into(),
    };
    let path = dir.path().join("db");
    let clock = crate::ManualClock::new(OffsetDateTime::UNIX_EPOCH);
    let mut custody = SyntheticCustody::default();
    let mut sink = NoEffects;
    let (mut e, a) = open_fixture(&pair, &path, &mut custody, &clock, &mut sink, SCOPE);
    let initial = read(&e.db).unwrap();
    assert_eq!(checkpoint(&mut e, &a, &outside), Err(Hold::Denied));
    assert_eq!(read(&e.db).unwrap(), initial);
    checkpoint(&mut e, &a, &pair).unwrap();
    let p = e.next_work().unwrap();
    assert_eq!(p.kind, Format);
    drop(e);
    let (mut e, _) = open_fixture(&pair, &path, &mut custody, &clock, &mut sink, SCOPE);
    assert_eq!(e.next_work(), Err(Hold::Denied));
    e.hold_work("No receipt after custody loss").unwrap();
    drop(e);
    let (mut e, _) = open_fixture(&pair, &path, &mut custody, &clock, &mut sink, SCOPE);
    let view = e.view(&a).unwrap();
    assert_eq!(view.state, "uncertain");
    let w = e.state().unwrap().work.unwrap();
    assert_eq!(w.pending, Some(p));
    let sealed = read(&e.db).unwrap();
    assert_eq!(
        repair(
            &mut e,
            &a,
            &view,
            w.receipts.last().unwrap(),
            Request {
                intent: "desktop-2".into(),
                body: REPAIR.into()
            }
        ),
        Err(Hold::Denied)
    );
    assert_eq!(e.next_work(), Err(Hold::Denied));
    assert_eq!(read(&e.db).unwrap(), sealed);
}
