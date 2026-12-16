//! One offline assignment in the existing sealed interaction store.
//! A completed provider turn is only a proposal. Local effects require a
//! separate, exact, one-use host permit and tree-bound verification.
use super::*;
use marlotte_engine_api::interaction::assignment::*;
use Kind::{Build, Edit, Format, Inspect, Regression, Unit};
const CHECKS: [Kind; 7] = [
    Inspect,
    Edit,
    Format,
    Build,
    Unit,
    Regression,
    Kind::Preview,
];
pub const NATIVE:&str="Change the greeting in this application to 'Hello, crew!' and leave the application ready for verification.";
fn revision(intent: &str, index: usize) -> Option<u64> {
    if let Some(value) = intent.strip_prefix("desktop-") {
        let n = value.parse::<u64>().ok()?;
        return (n > 0 && n <= 9007199254740991 && value == n.to_string()).then_some(n);
    }
    Some(index as u64 + 1)
}
const FIRST: &str = "Change the greeting to Hello, crew!";
const NEXT: &str = "Make it Hello, Marlotte crew!";
const FAIL: &str = "Exercise the failing greeting regression";
pub(crate) fn hex(id: &str, n: usize) -> bool {
    id.len() == n && id.bytes().all(|b| b.is_ascii_hexdigit())
}
fn key(s: &str) -> bool {
    (1..=64).contains(&s.len())
        && s.bytes()
            .all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_')
}

#[derive(Clone, Serialize, Deserialize)]
pub(super) struct Work {
    #[serde(default)]
    pub(super) denied_through: u64,
    pub(super) allocation: Allocation,
    view: Snapshot,
    inputs: Vec<Request>,
    threads: Vec<String>,
    receipts: Vec<ResultRecord>,
    pending: Option<Permit>,
    step: usize,
}
impl Work {
    pub(super) fn admits(&self, m: &Message) -> bool {
        self.view.state == "accepted"
            && self
                .view
                .instructions
                .last()
                .is_some_and(|i| m.revision == i.revision.to_string())
            && self.request().intent == m.intent
            && self.request().body == m.body
            && m.approval == format!("proposal-{}", m.intent)
    }
    fn request(&self) -> &Request {
        self.inputs.last().unwrap()
    }
    fn event(&mut self, kind: &str, detail: &str) {
        let intent = self
            .inputs
            .last()
            .map_or(String::new(), |r| r.intent.clone());
        self.view.events.push(Event {
            position: self.view.events.len() + 1,
            kind: kind.into(),
            detail: detail.into(),
            intent,
        });
    }
    fn transition(&mut self, state: &str, detail: &str) {
        if let Some(i) = self.view.instructions.last_mut() {
            i.state = match state {
                "review" => "completed",
                "uncertain" | "blocked" | "interrupted" => state,
                _ => "accepted",
            }
            .into();
        }
        self.view.state = state.into();
        self.event(state, detail);
    }
    // The caller supplies already validated paths. Projection confers no approval.
    fn project_checkpoint(&mut self, paths: &[&str], r: &ResultRecord) {
        self.view.patch = r.patch.clone();
        self.view.files = paths.iter().map(|path| (*path).to_owned()).collect();
        self.view.tree = r.tree.clone();
        self.view.checkpoint = r.checkpoint.clone();
        self.transition(
            "changed",
            "Host confirmed the source diff and retained a checkpoint",
        );
    }
    fn active(&self) -> bool {
        matches!(
            self.view.state.as_str(),
            "accepted" | "investigating" | "changed" | "verifying"
        )
    }
    fn replacement(&self) -> &str {
        match self.request().body.as_str() {
            FIRST => "Hello, crew!",
            NEXT => "Hello, Marlotte crew!",
            FAIL => "Bad",
            _ => "",
        }
    }
}
/// Reopen sealed results without reconstructing an executable turn, restoring
/// provider frames, or minting a new connection. An interrupted write is held.
#[cfg(d3_mounted)]
pub fn retained(
    dir: &std::path::Path,
    origin: &Origin,
    allocation: &Allocation,
    used: &[String],
) -> Result<Snapshot, Hold> {
    let custody = SyntheticCustody::desktop(dir, false)?;
    let db = Connection::open_with_flags(
        dir.join("engine"),
        rusqlite::OpenFlags::SQLITE_OPEN_READ_ONLY,
    )
    .map_err(|_| Hold::Storage)?;
    let data = read(&db)?;
    if custody.prepared.is_some() || custody.seal.as_ref() != Some(&data) {
        return Err(Hold::Integrity);
    }
    let s: State = serde_json::from_slice(&data).map_err(|_| Hold::Integrity)?;
    let mut w = s.work.ok_or(Hold::Integrity)?;
    if &s.origin != origin
        || w.denied_through != 0
        || &w.allocation != allocation
        || allocation.assignment != origin.history
        || !s.records.iter().map(|r| &r.turn.message.intent).eq(used)
    {
        return Err(Hold::Denied);
    }
    if w.active() {
        w.transition(
            "uncertain",
            "Execution custody lost. Check the retained work.",
        );
        w.view.verification = "unknown".into();
        w.view.preview = None;
    }
    w.view.attempt = None;
    w.view.sequence = s.head;
    w.view.usage.attempts = s.records.len();
    Ok(w.view)
}
impl AssignmentPort for Disposable<'_> {
    fn view(&self, allocation: &Allocation) -> Result<Snapshot, Hold> {
        if !self.allowed() {
            return Err(Hold::Denied);
        }
        let s = self.state()?;
        let mut w = s.work.ok_or(Hold::Integrity)?;
        w.view.usage.attempts = s.records.len();
        if &w.allocation != allocation {
            return Err(Hold::Conflict);
        }
        Ok(Snapshot {
            sequence: s.head,
            ..w.view
        })
    }
}
impl Disposable<'_> {
    fn work_update<T>(
        &mut self,
        action: &str,
        f: impl FnOnce(&mut Work, &[Record]) -> Result<T, Hold>,
    ) -> Result<T, Hold> {
        if !self.allowed() {
            return Err(Hold::Denied);
        }
        let mut s = self.state()?;
        let w = s.work.as_mut().ok_or(Hold::Integrity)?;
        #[cfg(d3_mounted)]
        if let Some(prefix) = s
            .records
            .last()
            .and_then(|r| r.intake.as_ref())
            .and_then(|v| v.prefix.as_ref())
        {
            // Only observations credited by the receiver, never a cost estimate.
            for frame in prefix.frames.iter().rev() {
                if !frame
                    .raw
                    .windows(25)
                    .any(|part| part == b"thread/tokenUsage/updated")
                {
                    continue;
                }
                let row: serde_json::Value =
                    serde_json::from_slice(&frame.raw).map_err(|_| Hold::Integrity)?;
                if row["method"] == "thread/tokenUsage/updated" {
                    w.view.usage.tokens =
                        row["params"]["tokenUsage"]["total"]["totalTokens"].as_u64();
                    break;
                }
            }
        }
        let v = f(w, &s.records)?;
        let id = w.allocation.assignment.clone();
        self.commit(s, "assignment", &id, action, true)?;
        Ok(v)
    }
    pub fn enroll(&mut self, a: &Allocation, fresh: bool) -> Result<(), Hold> {
        if !self.allowed()
            || a.assignment != self.origin.history
            || cfg!(d3_native)
                && ((if cfg!(d3_mounted) {
                    a.ship.len() != 36
                        || a.assignment.len() != 64
                        || !a.assignment.bytes().all(|b| b.is_ascii_hexdigit())
                } else {
                    a.ship != "demo"
                }) || a.repository != "greeting"
                    || a.environment != "local"
                    || a.baseline != "a8807331a66e14683fbacaf5fc95ff6341ca71cb"
                    || a.tree != "302ee5febd04244fae68e6ffc2688cc22d42ed4c")
            || ![&a.assignment, &a.environment, &a.ship, &a.repository]
                .iter()
                .all(|s| key(s))
            || !hex(&a.baseline, 40)
            || !hex(&a.tree, 40)
            || !hex(&a.checkpoint, 40)
            || a.root_id.is_empty()
            || a.root_id.len() > 100
        {
            return Err(Hold::Denied);
        }
        let mut s = self.state()?;
        if !fresh {
            let w = s.work.as_ref().ok_or(Hold::Integrity)?;
            if w.allocation != *a {
                return Err(Hold::Conflict);
            }
            if w.active() {
                self.hold_work("Execution custody lost")?
            }
            return Ok(());
        }
        if s.work.is_some() || !s.records.is_empty() {
            return Err(Hold::Conflict);
        }
        s.work = Some(Work {
            denied_through: 0,
            allocation: a.clone(),
            inputs: vec![],
            threads: vec![],
            receipts: vec![],
            pending: None,
            step: 0,
            view: Snapshot {
                preview: None,
                assignment: a.assignment.clone(),
                ship: a.ship.clone(),
                repository: a.repository.clone(),
                environment: a.environment.clone(),
                base: a.baseline.clone(),
                tree: a.tree.clone(),
                checkpoint: a.checkpoint.clone(),
                agent: "First mate".into(),
                connection: if cfg!(d3_attended) {
                    "Codex · managed ChatGPT".into()
                } else {
                    "Fictional Codex · workspace".into()
                },
                objective: String::new(),
                state: "idle".into(),
                attempt: None,
                sequence: 0,
                context: "fresh".into(),
                files: vec![],
                instructions: vec![],
                patch: None,
                usage: Usage {
                    attempts: 0,
                    tokens: None,
                },
                events: vec![],
                verification: "pending".into(),
                requirements: vec![
                    "AGENTS.md".into(),
                    if cfg!(d3_native) {
                        "Native workspace edits and commands. Expected change in src/main.rs".into()
                    } else {
                        "src/main.rs only".into()
                    },
                    "format, build, unit, regression and preview".into(),
                    if cfg!(d3_native) {
                        "One assignment, one instruction".into()
                    } else {
                        "Two proposals, one active operation".into()
                    },
                    "1 GiB host admission limit, 60 seconds per command".into(),
                    "No publication".into(),
                ],
                destination: "Private checkpoint and retained preview".into(),
            },
        });
        self.commit(s, "assignment", &a.assignment, "enrolled", true)
    }
    pub fn admit_work(&mut self, r: Request) -> Result<bool, Hold> {
        self.refresh_grant();
        if !(self.allowed()
            && self.evidence.submit
            && self.evidence.bootstrap
            && self.evidence.eligible
            && self.evidence.reservation_intact
            && self.evidence.host_owned
            && self.evidence.cost_enforced
            && self.evidence.capacity_including_own > 0
            && self.evidence.actual == self.evidence.approved.route)
        {
            return Err(Hold::Denied);
        }
        let s = self.state()?;
        let w = s.work.as_ref().ok_or(Hold::Integrity)?;
        if let Some(old) = w.inputs.iter().find(|i| i.intent == r.intent) {
            return if old == &r {
                Ok(false)
            } else {
                Err(Hold::Conflict)
            };
        }
        let revision = revision(&r.intent, w.inputs.len()).ok_or(Hold::Denied)?;
        let planned = if cfg!(d3_native) {
            w.view.state == "idle" && r.body == NATIVE && r.intent.starts_with("desktop-")
        } else {
            matches!(
                (w.view.state.as_str(), r.body.as_str()),
                ("idle", FIRST | FAIL) | ("review", NEXT)
            )
        };
        if !key(&r.intent)
            || !planned
            || w.inputs.len() >= 2
            || w.view
                .instructions
                .last()
                .is_some_and(|i| i.revision >= revision)
        {
            return Err(Hold::Denied);
        }
        self.work_update("accepted", |w, _| {
            if w.inputs.is_empty() {
                w.view.objective = r.body.clone()
            }
            w.view.instructions.push(Instruction {
                intent: r.intent.clone(),
                body: r.body.clone(),
                ship: w.allocation.ship.clone(),
                assignment: w.allocation.assignment.clone(),
                revision,
                state: "accepted".into(),
            });
            w.inputs.push(r);
            w.view.preview = None;
            w.step = 0;
            w.view.patch = None;
            w.view.attempt = None;
            w.view.verification = "pending".into();
            w.transition(
                "accepted",
                "One supervised proposal and scoped local checks",
            );
            Ok(true)
        })
    }
    #[cfg(d3_mounted)]
    pub fn work_transmitted(&mut self) -> Result<(), Hold> {
        self.work_update("transmitted", |w, records| {
            let t = &records.last().ok_or(Hold::Integrity)?.turn;
            if w.view.state != "accepted"
                || w.view.attempt.is_some()
                || !w.admits(&t.message)
                || !t.has(Fact::Sent)
                || t.disputed
            {
                return Err(Hold::Integrity);
            }
            w.view.attempt = Some(t.target.as_ref().ok_or(Hold::Integrity)?.attempt.clone());
            w.event("sent", "Instruction sent to the provider");
            Ok(())
        })
    }
    pub fn work_started(&mut self) -> Result<(), Hold> {
        self.work_update("started", |w, records| {
            let rec = records.last().ok_or(Hold::Integrity)?;
            let t = &rec.turn;
            let thread = rec
                .intake
                .as_ref()
                .and_then(|i| i.thread.clone())
                .ok_or(Hold::Integrity)?;
            if w.view.state != "accepted"
                || w.threads.contains(&thread)
                || t.message.intent != w.request().intent
                || t.message.body != w.request().body
                || !t.has(Fact::Acknowledged)
            {
                return Err(Hold::Integrity);
            }
            w.view.attempt = Some(t.target.as_ref().ok_or(Hold::Integrity)?.attempt.clone());
            w.threads.push(thread);
            #[cfg(d3_native)]
            {
                // Activity comes only from the credited, validated original frames.
                let frames = &rec
                    .intake
                    .as_ref()
                    .and_then(|i| i.prefix.as_ref())
                    .ok_or(Hold::Integrity)?
                    .frames;
                let mut inspected = false;
                let mut edited = false;
                for f in frames {
                    let row: serde_json::Value =
                        serde_json::from_slice(&f.raw).map_err(|_| Hold::Integrity)?;
                    if row["method"] == "item/completed" {
                        let item = &row["params"]["item"];
                        if item["type"] == "commandExecution" && item["status"] == "completed" {
                            inspected = true;
                        }
                        if item["type"] == "fileChange" && item["status"] == "completed" {
                            edited = true;
                        }
                    }
                }
                if !edited && !inspected {
                    if cfg!(d3_mounted) && t.has(Fact::Stopped) {
                        w.transition(
                            "investigating",
                            "Provider stopped before reporting a completed edit",
                        );
                        return Ok(());
                    }
                    return Err(Hold::Integrity);
                }
                if inspected {
                    w.event(
                        "command",
                        "Provider reported a completed development command",
                    );
                }
                if !edited && cfg!(d3_mounted) {
                    w.transition("investigating", "Checking the working directory");
                    return Ok(());
                }
                if edited {
                    w.event(
                        "reported",
                        "Provider reported an edit. Awaiting independent inspection.",
                    );
                }
            }
            w.view.usage.attempts = records.len();
            w.view.context = "unavailable".into();
            w.transition(
                "investigating",
                if cfg!(d3_mounted) {
                    "Checking the reported edit"
                } else {
                    "Fictional proposal acknowledged on a fresh thread"
                },
            );
            Ok(())
        })
    }
    pub fn next_work(&mut self) -> Result<Permit, Hold> {
        let id = self.id();
        if !(self.evidence.submit
            && self.evidence.host_owned
            && self.evidence.reservation_intact
            && self.evidence.eligible)
        {
            return Err(Hold::Denied);
        }
        self.work_update("reserved", |w, records| {
            let t = &records.last().ok_or(Hold::Integrity)?.turn;
            if w.pending.is_some()
                || !w.active()
                || t.message.intent != w.request().intent
                || t.disputed
                || !t.has(Fact::Reclaimed)
                || !(if cfg!(d3_native) {
                    (t.has(Fact::Completed) && t.answer().is_some())
                        || (t.has(Fact::Stopped) && w.step == 0)
                } else {
                    t.has(Fact::Completed) && t.answer() == Some(w.replacement())
                })
                || w.view.attempt.as_ref() != t.target.as_ref().map(|t| &t.attempt)
            {
                return Err(Hold::Denied);
            }
            let kind = if cfg!(d3_native) {
                *[
                    Kind::Checkpoint,
                    Format,
                    Build,
                    Unit,
                    Regression,
                    Kind::Preview,
                ]
                .get(w.step)
                .ok_or(Hold::Busy)?
            } else {
                *CHECKS.get(w.step).ok_or(Hold::Busy)?
            };
            let permit = Permit {
                id,
                kind,
                tree: w.view.tree.clone(),
                checkpoint: w.view.checkpoint.clone(),
                replacement: (kind == Edit).then(|| w.replacement().into()),
            };
            w.pending = Some(permit.clone());
            if kind == Format {
                w.view.verification = "running".into();
                w.transition("verifying", "Running the required checks")
            }
            Ok(permit)
        })
    }
    pub fn receive_work(&mut self, r: ResultRecord) -> Result<(), Hold> {
        self.receive_with_checkpoint(r, |_, _| Ok(&["src/main.rs"]))
    }

    // Resolve inventory only for a successful checkpoint under the pending permit.
    // The greeting host remains the only non-test caller.
    fn receive_with_checkpoint<'p>(
        &mut self,
        r: ResultRecord,
        inventory: impl FnOnce(&Work, &ResultRecord) -> Result<&'p [&'p str], Hold>,
    ) -> Result<(), Hold> {
        if !(self.evidence.submit
            && self.evidence.host_owned
            && self.evidence.reservation_intact
            && self.evidence.eligible)
        {
            return Err(Hold::Denied);
        }
        self.work_update("host receipt", |w, _| {
            let p = &r.permit;
            if !w.active()
                || w.pending.as_ref() != Some(p)
                || !r.reclaimed
                || !hex(&r.tree, 40)
                || !hex(&r.checkpoint, 40)
                || !hex(&r.digest, 64)
                || r.elapsed_ms > 60000
                || w.receipts.iter().any(|o| o.permit.id == p.id)
            {
                return Err(Hold::Integrity);
            }
            let changed = p.tree != r.tree;
            if (p.kind != Format && changed != (p.checkpoint != r.checkpoint))
                || changed != (matches!(p.kind, Edit | Kind::Checkpoint) && r.passed)
            {
                return Err(Hold::Conflict);
            }
            w.pending = None;
            if r.cancelled {
                if r.passed || !matches!(p.kind, Format | Build | Unit | Regression | Kind::Preview)
                {
                    return Err(Hold::Integrity);
                }
                w.view.checkpoint = r.checkpoint.clone();
                w.view.verification = "unknown".into();
                w.transition(
                    "interrupted",
                    "Local command stopped and reclaimed. Source changes retained.",
                );
            } else if !r.passed {
                w.view.verification = "failed".into();
                w.event("failed", &format!("{:?} failed", p.kind));
                w.transition("blocked", "Verification failed. Changes retained.");
            } else {
                match p.kind {
                    Kind::Checkpoint => {
                        if !cfg!(d3_native)
                            || r.patch
                                .as_ref()
                                .is_none_or(|p| p.is_empty() || p.len() > 32768)
                        {
                            return Err(Hold::Integrity);
                        }
                        let paths = inventory(w, &r)?;
                        w.project_checkpoint(paths, &r);
                    }
                    Inspect => w.event(
                        "inspected",
                        "Read AGENTS.md and located greeting in src/main.rs",
                    ),
                    Edit => {
                        w.view.files = vec!["src/main.rs".into()];
                        w.view.tree = r.tree.clone();
                        w.view.checkpoint = r.checkpoint.clone();
                        w.transition("changed", "Updated greeting in src/main.rs")
                    }
                    Kind::Preview => {
                        w.view.preview = Some(Preview {
                            id: p.id.clone(),
                            tree: r.tree.clone(),
                            sha256: r.digest.clone(),
                            bytes: r.bytes,
                            state: "retained".into(),
                        });
                        w.view.verification = "passed".into();
                        w.event("passed", "Format, build, unit and regression passed");
                        w.transition(
                            "review",
                            "Local checkpoint and preview ready for inspection",
                        )
                    }
                    Format => {
                        w.view.checkpoint = r.checkpoint.clone();
                        w.event("passed", "Format passed");
                    }
                    _ => w.event("passed", &format!("{:?} passed", p.kind)),
                }
                w.step += 1;
            }
            w.receipts.push(r);
            Ok(())
        })
    }
    pub fn hold_work(&mut self, reason: &str) -> Result<(), Hold> {
        self.work_update("held", |w, _| {
            w.view.verification = "unknown".into();
            w.transition("uncertain", reason);
            Ok(())
        })
    }
    pub fn stop_work(&mut self, attempt: &str) -> Result<(), Hold> {
        self.work_update("stop", |w, records| {
            if !w.active()
                || w.pending.is_some()
                || w.view.attempt.as_deref() != Some(attempt)
                || !self::stoppable(&records.last().ok_or(Hold::Integrity)?.turn)
            {
                return Err(Hold::Conflict);
            }
            w.view.verification = "unknown".into();
            w.transition("interrupted", "Stopped. Any existing changes remain local.");
            Ok(())
        })
    }
}
fn stoppable(turn: &Turn) -> bool {
    turn.has(Fact::Reclaimed) && (turn.has(Fact::Stopped) || turn.has(Fact::Completed))
}

#[cfg(test)]
mod checkpoint_tests {
    #[cfg(d3_native)]
    mod binding;
    use super::*;

    fn investigating() -> Work {
        let allocation = Allocation {
            ship: "demo".into(),
            repository: "fixture".into(),
            assignment: "offline".into(),
            environment: "local".into(),
            baseline: "a".repeat(40),
            tree: "b".repeat(40),
            checkpoint: "a".repeat(40),
            root_id: "synthetic".into(),
        };
        let request = Request {
            intent: "desktop-1".into(),
            body: "Synthetic edit".into(),
        };
        Work {
            view: Snapshot {
                instructions: vec![Instruction {
                    intent: request.intent.clone(),
                    revision: 1,
                    ship: allocation.ship.clone(),
                    assignment: allocation.assignment.clone(),
                    body: request.body.clone(),
                    state: "accepted".into(),
                }],
                preview: None,
                assignment: allocation.assignment.clone(),
                ship: allocation.ship.clone(),
                repository: allocation.repository.clone(),
                base: allocation.baseline.clone(),
                environment: allocation.environment.clone(),
                agent: "First mate".into(),
                connection: "Offline".into(),
                objective: request.body.clone(),
                sequence: 1,
                state: "investigating".into(),
                attempt: Some("fixture".into()),
                context: "unavailable".into(),
                files: vec![],
                patch: None,
                tree: allocation.tree.clone(),
                checkpoint: allocation.checkpoint.clone(),
                verification: "pending".into(),
                usage: Usage {
                    attempts: 1,
                    tokens: None,
                },
                events: vec![],
                requirements: vec![],
                destination: "Private".into(),
            },
            allocation,
            denied_through: 0,
            inputs: vec![request],
            threads: vec![],
            receipts: vec![],
            pending: None,
            step: 0,
        }
    }

    fn assert_projection(paths: &[&str], patch: &str) {
        assert!((1..=32768).contains(&patch.len()));
        let mut work = investigating();
        let result = ResultRecord {
            permit: Permit {
                id: "fixture".into(),
                kind: Kind::Checkpoint,
                tree: work.view.tree.clone(),
                checkpoint: work.view.checkpoint.clone(),
                replacement: None,
            },
            tree: "c".repeat(40),
            checkpoint: "d".repeat(40),
            passed: true,
            cancelled: false,
            patch: Some(patch.into()),
            elapsed_ms: 1,
            bytes: patch.len() as u64,
            digest: "e".repeat(64),
            reclaimed: true,
        };
        let mut expected = work.view.clone();
        expected.files = paths.iter().map(|p| p.to_string()).collect();
        expected.patch = Some(patch.to_owned());
        expected.tree = result.tree.clone();
        expected.checkpoint = result.checkpoint.clone();
        expected.state = "changed".into();
        expected.events.push(Event {
            position: 1,
            kind: "changed".into(),
            detail: "Host confirmed the source diff and retained a checkpoint".into(),
            intent: "desktop-1".into(),
        });

        work.project_checkpoint(paths, &result);

        assert_eq!(work.view.files, paths);
        assert_eq!(work.view.verification, "pending");
        assert!(work.view.preview.is_none());
        assert_eq!(work.view.instructions[0].state, "accepted");
        assert_eq!(work.view, expected);
    }

    #[test]
    fn greeting_projection_is_unchanged() {
        assert_projection(
            &["src/main.rs"],
            r#"diff --git a/src/main.rs b/src/main.rs
--- a/src/main.rs
+++ b/src/main.rs
@@ -1 +1 @@
-    "Hello"
+    "Hello, crew!"
"#,
        );
    }

    #[test]
    fn two_files_share_one_pending_checkpoint() {
        assert_projection(
            &["label.py", "limit.txt"],
            r#"diff --git a/label.py b/label.py
--- a/label.py
+++ b/label.py
@@ -2 +2 @@
-    return len(text) < limit
+    return len(text.encode('utf-8')) <= limit
diff --git a/limit.txt b/limit.txt
--- a/limit.txt
+++ b/limit.txt
@@ -1 +1 @@
-4
+8
"#,
        );
    }
}
