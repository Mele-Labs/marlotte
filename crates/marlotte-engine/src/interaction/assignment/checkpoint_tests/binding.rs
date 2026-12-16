//! Offline only. The trusted fixture owns the repository and pins both commits
//! independently of the proposed receipt. No working-tree or provider input.
mod repair;
mod verify;
use super::*;
use std::{fs, path::Path, process::Command};

fn git(root: &Path, args: &[&str]) -> Vec<u8> {
    let out = Command::new("git")
        .current_dir(root)
        .env_clear()
        .env("PATH", std::env::var_os("PATH").unwrap())
        .env("GIT_CONFIG_NOSYSTEM", "1")
        .env("GIT_CONFIG_GLOBAL", "/dev/null")
        .env("GIT_NO_REPLACE_OBJECTS", "1")
        .env("GIT_AUTHOR_DATE", "2001-01-01T00:00:00Z")
        .env("GIT_COMMITTER_DATE", "2001-01-01T00:00:00Z")
        .args([
            "-c",
            "user.name=Fixture",
            "-c",
            "user.email=test@example.invalid",
        ])
        .args(args)
        .output()
        .unwrap();
    assert!(out.status.success(), "{args:?} {:?}", out.stderr);
    out.stdout
}

struct Pair<'a> {
    root: &'a Path,
    base: String,
    candidate: String,
}

impl<'a> Pair<'a> {
    fn new(root: &'a Path, limit: u8) -> Self {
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
        fs::write(root.join("label.py"), "limit = 1\n").unwrap();
        let base = commit(root, "base");
        fs::write(root.join("label.py"), "limit = 2\n").unwrap();
        fs::write(root.join("limit.txt"), format!("{limit}\n")).unwrap();
        let candidate = commit(root, "candidate");
        Self {
            root,
            base,
            candidate,
        }
    }

    fn tree(&self, pin: &str) -> String {
        String::from_utf8(git(self.root, &["rev-parse", &format!("{pin}^{{tree}}")]))
            .unwrap()
            .trim()
            .into()
    }

    fn diff(&self, options: &[&str]) -> Result<String, Hold> {
        let mut args = vec![
            "diff",
            "--no-ext-diff",
            "--no-textconv",
            "--no-renames",
            "--no-color",
        ];
        args.extend_from_slice(options);
        args.extend([&*self.base, &*self.candidate, "--"]);
        String::from_utf8(git(self.root, &args)).map_err(|_| Hold::Invalid)
    }

    // Accept only regular text additions and modifications at simple root names
    // in this fixture. No pathspec, rename collapse or patch header parsing.
    fn inventory(&self) -> Result<Vec<String>, Hold> {
        let raw = self.diff(&["--raw", "-z"])?;
        let mut fields = raw.split_terminator('\0');
        let mut paths = Vec::new();
        while let Some(header) = fields.next() {
            let path = fields.next().ok_or(Hold::Integrity)?;
            let parts: Vec<_> = header.split_whitespace().collect();
            if !matches!(
                parts.as_slice(),
                [":100644", "100644", _, _, "M"] | [":000000", "100644", _, _, "A"]
            ) || path.starts_with('.')
                || path.is_empty()
                || !path
                    .bytes()
                    .all(|c| c.is_ascii_alphanumeric() || b"._-".contains(&c))
            {
                return Err(Hold::Invalid);
            }
            paths.push(path.to_owned());
        }
        if paths.is_empty()
            || self
                .diff(&["--numstat", "-z"])?
                .split_terminator('\0')
                .any(|s| s.starts_with("-\t"))
        {
            return Err(Hold::Invalid);
        }
        Ok(paths)
    }

    fn patch(&self) -> Result<String, Hold> {
        self.diff(&["--patch", "--full-index"])
    }

    fn receive(&self, e: &mut Disposable, paths: &[&str], r: ResultRecord) -> Result<(), Hold> {
        self.receive_from(e, paths, r, &self.base)
    }

    fn receive_from(
        &self,
        e: &mut Disposable,
        paths: &[&str],
        r: ResultRecord,
        previous: &str,
    ) -> Result<(), Hold> {
        if r.permit.kind != Kind::Checkpoint || !r.passed {
            return Err(Hold::Invalid);
        }
        e.receive_with_checkpoint(r, |w, r| {
            if w.allocation.repository != "fixture"
                || w.allocation.root_id != self.root.to_str().unwrap()
                || w.allocation.baseline != self.base
                || w.view.base != self.base
                || r.permit.checkpoint != previous
                || w.view.checkpoint != previous
                || r.permit.tree != self.tree(previous)
                || w.view.tree != r.permit.tree
                || r.checkpoint != self.candidate
                || r.tree != self.tree(&self.candidate)
                || paths != self.inventory()?
                || r.patch.as_ref() != Some(&self.patch()?)
            {
                return Err(Hold::Integrity);
            }
            Ok(paths)
        })
    }
}

fn commit(root: &Path, name: &str) -> String {
    git(root, &["add", "-A"]);
    git(root, &["commit", "-qm", name]);
    String::from_utf8(git(root, &["rev-parse", "HEAD"]))
        .unwrap()
        .trim()
        .into()
}

struct NoEffects;
impl Effects for NoEffects {
    fn launch(&mut self, _: &Target) -> Option<Target> {
        panic!("no launch")
    }
    fn write(&mut self, _: &Target, _: &str, _: bool) -> Option<(Target, String)> {
        panic!("no write")
    }
    fn cancel(&mut self, _: &Target) {
        panic!("no cancellation")
    }
}

fn open_fixture<'a>(
    pair: &Pair,
    path: &Path,
    custody: &'a mut SyntheticCustody,
    clock: &'a dyn Clock,
    sink: &'a mut NoEffects,
    objective: &str,
) -> (Disposable<'a>, Allocation) {
    let fresh = custody.seal.is_none();
    let root = pair.root;
    let mut w = investigating();
    w.allocation.root_id = root.to_str().unwrap().into();
    w.allocation.baseline = pair.base.clone();
    w.allocation.checkpoint = pair.base.clone();
    w.allocation.tree = pair.tree(&pair.base);
    let allocation = w.allocation.clone();
    w.view.base = pair.base.clone();
    w.view.checkpoint = pair.base.clone();
    w.view.tree = allocation.tree.clone();
    w.view.objective = objective.into();
    w.view.instructions[0].body = objective.into();
    w.inputs[0].body = objective.into();
    let origin = Origin {
        engine: "engine".into(),
        history: allocation.assignment.clone(),
        scope: "private".into(),
        actor: "owner".into(),
    };
    let approved = Message {
        intent: w.request().intent.clone(),
        approval: "P".into(),
        source: "draft".into(),
        revision: "1".into(),
        body: w.request().body.clone(),
        route: Route {
            recipient: "Codex".into(),
            account: "workspace".into(),
            payer: "included".into(),
            destination: "direct".into(),
            connection: "local".into(),
            generation: 8,
            model: "fictional".into(),
            context: "body".into(),
            epoch: 1,
            expires: 100,
            input_limit: 4096,
            final_only: false,
        },
    };
    let evidence = || Evidence {
        actual: approved.route.clone(),
        approved: approved.clone(),
        read: true,
        submit: true,
        interrupt: true,
        bootstrap: true,
        eligible: true,
        cost_enforced: true,
        host_owned: true,
        host_generation: 3,
        reservation_intact: true,
        capacity_including_own: 2,
        valid_until: 200,
        reported_tokens: None,
    };
    let mut e = Disposable::open(path, origin, custody, evidence(), clock, sink).unwrap();
    if !fresh {
        return (e, allocation);
    }
    assert_eq!(e.enroll(&allocation, true), Err(Hold::Denied));
    // Seed only the upstream proposal. Use the real pending permit and receipt path.
    let mut state = e.state().unwrap();
    state.work = Some(w);
    state.records.push(Record {
        turn: Turn {
            message: approved.clone(),
            receipt: "synthetic".into(),
            target: Some(Target {
                assignment: allocation.assignment.clone(),
                attempt: "fixture".into(),
                dispatch: "offline".into(),
                host_generation: 3,
                generation: 8,
            }),
            facts: vec![
                Fact::Answer("proposal".into()),
                Fact::Completed,
                Fact::Reclaimed,
            ],
            stops: vec![],
            disputed: false,
        },
        frames: vec![],
        intake: None,
    });
    e.commit(state, "fixture", "offline", "seed", true).unwrap();
    (e, allocation)
}

fn scenario(cut: Cut, check: Option<u8>) {
    let dir = tempfile::tempdir().unwrap();
    let root = dir.path().join("fixture");
    fs::create_dir(&root).unwrap();
    let limit = check.unwrap_or(2);
    let pair = Pair::new(&root, limit);
    let path = dir.path().join("db");
    let clock = crate::ManualClock::new(OffsetDateTime::UNIX_EPOCH);
    let mut custody = SyntheticCustody::default();
    let mut sink = NoEffects;
    let (mut e, allocation) = open_fixture(
        &pair,
        &path,
        &mut custody,
        &clock,
        &mut sink,
        "Synthetic edit",
    );
    let permit = e.next_work().unwrap();
    assert_eq!(permit.kind, Kind::Checkpoint);
    let inventory = pair.inventory().unwrap();
    let paths: Vec<_> = inventory.iter().map(String::as_str).collect();
    assert_eq!(paths, ["label.py", "limit.txt"]);
    let patch = pair.patch().unwrap();
    assert!(
        patch.contains("-limit = 1\n+limit = 2")
            && patch.contains("new file mode 100644")
            && patch.contains(&format!("\n+{limit}\n"))
    );
    let receipt = ResultRecord {
        permit,
        tree: pair.tree(&pair.candidate),
        checkpoint: pair.candidate.clone(),
        passed: true,
        cancelled: false,
        bytes: patch.len() as u64,
        patch: Some(patch.clone()),
        elapsed_ms: 1,
        digest: "e".repeat(64),
        reclaimed: true,
    };
    let before = e.state().unwrap();
    let unchanged = read(&e.db).unwrap();
    assert_eq!(e.next_work(), Err(Hold::Denied));
    e.evidence.reservation_intact = false;
    assert_eq!(
        pair.receive(&mut e, &paths, receipt.clone()),
        Err(Hold::Denied)
    );
    e.evidence.reservation_intact = true;
    for wrong in [
        &["limit.txt"][..],
        &["label.py"],
        &["label.py", "label.py"],
        &["label.py", "limit.txt", "other"],
        &["/label.py", "limit.txt"],
        &["../label.py", "limit.txt"],
    ] {
        assert_eq!(
            pair.receive(&mut e, wrong, receipt.clone()),
            Err(Hold::Integrity)
        );
    }
    let stale = Pair {
        root: &root,
        base: pair.candidate.clone(),
        candidate: pair.candidate.clone(),
    };
    assert_eq!(
        stale.receive(&mut e, &paths, receipt.clone()),
        Err(Hold::Integrity)
    );
    for change in [
        (|r: &mut ResultRecord| r.permit.id.push('x')) as fn(&mut ResultRecord),
        |r| r.permit.tree = "0".repeat(40),
        |r| r.checkpoint = "1".repeat(40),
        |r| r.tree = "2".repeat(40),
        |r| r.patch = None,
        |r| r.patch = Some("x".repeat(32769)),
        |r| {
            r.patch = Some(
                r.patch
                    .as_ref()
                    .unwrap()
                    .replace("+limit = 2", "+limit = 3"),
            )
        },
        |r| r.reclaimed = false,
    ] {
        let mut bad = receipt.clone();
        change(&mut bad);
        assert_eq!(pair.receive(&mut e, &paths, bad), Err(Hold::Integrity));
    }
    // Move HEAD and add an unsupported path. The immutable original must still work.
    fs::create_dir(root.join("extra")).unwrap();
    fs::write(root.join("extra/file"), "unexpected").unwrap();
    let unsupported = Pair {
        root: &root,
        base: pair.base.clone(),
        candidate: commit(&root, "extra"),
    };
    let mut bad = receipt.clone();
    bad.tree = unsupported.tree(&unsupported.candidate);
    bad.checkpoint = unsupported.candidate.clone();
    bad.patch = Some(unsupported.patch().unwrap());
    assert_eq!(unsupported.receive(&mut e, &paths, bad), Err(Hold::Invalid));
    assert_eq!(read(&e.db).unwrap(), unchanged);
    e.cut = cut;
    let result = pair.receive(&mut e, &paths, receipt.clone());
    if cut == Cut::Committed {
        assert_eq!(result, Err(Hold::Unknown));
    } else {
        result.unwrap();
    }
    drop(e);
    let (mut e, _) = open_fixture(
        &pair,
        &path,
        &mut custody,
        &clock,
        &mut sink,
        "Synthetic edit",
    );
    let after = e.state().unwrap();
    assert_eq!(after.head, before.head + 1);
    assert_eq!(after.audit.len(), before.audit.len() + 1);
    let work = after.work.unwrap();
    assert!(work.pending.is_none());
    assert_eq!(work.step, 1);
    assert_eq!(work.receipts, [receipt.clone()]);
    let view = e.view(&allocation).unwrap();
    assert_eq!(view.files, inventory);
    assert_eq!(view.base, pair.base);
    assert_eq!(view.tree, receipt.tree);
    assert_eq!(view.checkpoint, pair.candidate);
    assert_eq!(view.patch.as_deref(), Some(patch.as_str()));
    assert_eq!(view.state, "changed");
    assert_eq!(view.verification, "pending");
    assert!(view.preview.is_none());
    let sealed = read(&e.db).unwrap();
    assert_eq!(pair.receive(&mut e, &paths, receipt), Err(Hold::Integrity));
    assert_eq!(read(&e.db).unwrap(), sealed);
    if let Some(value) = check {
        let preview = dir.path().join("preview.html");
        // Both variants have the same dirty checkout during verification.
        fs::write(root.join("label.py"), "raise Exception()\n").unwrap();
        fs::write(root.join("limit.txt"), "2\n").unwrap();
        let observations = verify::run(&pair, &mut e, &preview);
        drop(e);
        let (mut reopened, _) = open_fixture(
            &pair,
            &path,
            &mut custody,
            &clock,
            &mut sink,
            "Synthetic edit",
        );
        verify::inspect(
            &mut reopened,
            &allocation,
            &preview,
            &view,
            &observations,
            value == 2,
        );
        return;
    }
    if cut == Cut::None {
        println!("checkpoint {}", serde_json::to_string(&view).unwrap());
    }
    // Native re-enrollment still rejects this synthetic allocation.
    assert_eq!(e.enroll(&allocation, false), Err(Hold::Denied));
}

#[test]
fn immutable_pair_commits_once() {
    scenario(Cut::None, None);
}
#[test]
fn lost_acknowledgement_reopens_without_replay() {
    scenario(Cut::Committed, None);
}
