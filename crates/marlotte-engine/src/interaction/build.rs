//! Private owner-only planning store. No provider or project execution authority.
//! The host keeps the random origin independently. Joint rollback of the private
//! profile and its custody files is outside this trusted development boundary.
mod digest;
mod followup;
use super::{read, store, SyntheticCustody};
use crate::api::interaction::build::*;
use rusqlite::{Connection, TransactionBehavior};
use serde::{Deserialize, Serialize};
use std::fs::{self, File};
use std::os::unix::fs::{DirBuilderExt, MetadataExt};
use std::path::Path;
use Refusal::Held;

#[derive(Clone, Copy, PartialEq, Eq)]
enum Profile {
    Plan,
    Review,
    Manual,
    Auto,
}

pub struct Build {
    db: Connection,
    custody: SyntheticCustody,
    scope: String,
    writer: File,
    profile: Profile,
    #[cfg(test)]
    test_time: Option<i64>,
    #[cfg(test)]
    calls: u32,
    #[cfg(test)]
    stop_before_worker: bool,
    #[cfg(test)]
    stop_before_result: bool,
}

// Each scope names exactly one Ship/Voyage pair. There is one immutable
// proposal and one possible review. Compare full inputs rather than a digest.
#[derive(Serialize, Deserialize, PartialEq, Eq)]
#[serde(deny_unknown_fields)]
struct Record {
    version: u8,
    objective: String,
    author: String,
    reviewer: Option<String>,
    execution_granted: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    external: Option<Box<AssignmentReturn>>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    actions: Vec<followup::Action>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    reason: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    result: Option<Inventory>,
    state: State,
}

const SNAPSHOT: &str = "01d20f6addb7b507a9002f59a49ece4d6589487b";
const INPUT: &str = "4ac2e4d38b9110ec86706ec56e9bc8b819ba8b58b25bc6959834cb3a85b6db84";

// This assignment already happened externally. The trusted host pins the
// supplied source input. The Engine never interprets the returned file bytes.
fn validate_return(item: &AssignmentReturn) -> Result<(), Refusal> {
    use base64::{engine::general_purpose::STANDARD, Engine as _};
    if item.snapshot != SNAPSHOT
        || item.input_digest != INPUT
        || item.assignment != "architecture-recovery"
        || item.step != "architecture"
    {
        return Err(Refusal::Scope);
    }
    let report = &item.report;
    if report.findings.len() > 16
        || report.limits.len() > 16
        || !(1..=8).contains(&item.evidence.len())
    {
        return Err(Refusal::Invalid);
    }
    for text in std::iter::once(&report.summary)
        .chain(&report.findings)
        .chain(&report.limits)
    {
        if text.trim().is_empty()
            || text.len() > 4096
            || text
                .chars()
                .any(|c| c.is_control() && !matches!(c, '\n' | '\r' | '\t'))
        {
            return Err(Refusal::Invalid);
        }
    }
    let mut remaining: usize = 256 * 1024;
    for (i, file) in item.evidence.iter().enumerate() {
        let name = &file.name;
        if name.is_empty()
            || name.len() > 128
            || !name.as_bytes()[0].is_ascii_alphanumeric()
            || !name
                .bytes()
                .all(|b| b.is_ascii_alphanumeric() || b"._-".contains(&b))
            || item.evidence[..i]
                .iter()
                .any(|p| p.name.eq_ignore_ascii_case(name))
            || file.base64.is_empty()
            || file.base64.len() > remaining.div_ceil(3) * 4
        {
            return Err(Refusal::Invalid);
        }
        let decoded = STANDARD
            .decode(&file.base64)
            .map_err(|_| Refusal::Invalid)?;
        remaining = remaining
            .checked_sub(decoded.len())
            .ok_or(Refusal::Invalid)?;
    }
    Ok(())
}

fn proposal() -> Vec<Step> {
    let step = |id: &str, title: &str, owner: &str, after: &[&str]| Step {
        id: id.into(),
        title: title.into(),
        owner: owner.into(),
        depends_on: after.iter().map(|v| v.to_string()).collect(),
    };
    vec![
        step(
            "architecture",
            "Define execution permissions and recovery boundaries",
            "Architecture",
            &[],
        ),
        step(
            "engine",
            "Connect scoped assignments and evidence to the Voyage",
            "Engineering A",
            &["architecture"],
        ),
        step(
            "experience",
            "Review plan, progress and intervention in the desktop",
            "UX",
            &[],
        ),
        step(
            "verification",
            "Verify interruption and recovery in Marlotte",
            "Engineering A",
            &["engine", "experience"],
        ),
    ]
}

fn canonical(scope: &str, receipts: Vec<Receipt>) -> Result<Record, Refusal> {
    let head = receipts.len() as u64;
    if head > 2 {
        return Err(Held);
    }
    for (i, r) in receipts.iter().enumerate() {
        if r.head != i as u64 + 1
            || r.op != [Operation::Start, Operation::Approve][i]
            || !valid_id(&r.id)
            || receipts[..i].iter().any(|p| p.id == r.id)
        {
            return Err(Held);
        }
    }
    let steps = if head == 0 { vec![] } else { proposal() };
    // Dependencies must precede their consumer in review order.
    for (i, s) in steps.iter().enumerate() {
        let prior = |id: &String| steps[..i].iter().any(|p| p.id == *id);
        if prior(&s.id) || !s.depends_on.iter().all(prior) {
            return Err(Held);
        }
    }
    Ok(Record {
        version: 1,
        objective: "Plan and verify development work inside Marlotte".into(),
        author: "Local development proposal".into(),
        reviewer: (head == 2).then(|| "owner".into()),
        execution_granted: false,
        external: None,
        actions: vec![],
        reason: None,
        result: None,
        state: State {
            scope: scope.into(),
            ship: "Marlotte".into(),
            voyage: "Build Marlotte".into(),
            head,
            plan: (head > 0).then_some(1),
            approved: head == 2,
            steps,
            receipts,
        },
    })
}
impl Record {
    // Reuse the exact same transition on import and on durable reconstruction.
    fn attach(&mut self, item: Box<AssignmentReturn>) -> Result<(), Refusal> {
        let state = &mut self.state;
        if item.scope != state.scope {
            return Err(Refusal::Scope);
        }
        if !valid_id(&item.id) {
            return Err(Refusal::Invalid);
        }
        if !state.approved
            || state.head != 2
            || item.head != state.head
            || Some(item.plan) != state.plan
        {
            return Err(Refusal::Stale);
        }
        validate_return(&item)?;
        if state.receipts.iter().any(|r| r.id == item.id) {
            return Err(Refusal::Conflict);
        }
        state.head += 1;
        state.receipts.push(Receipt {
            op: Operation::Import,
            id: item.id.clone(),
            head: state.head,
        });
        if self.version != 4 {
            self.version = 2;
        }
        self.external = Some(item);
        Ok(())
    }
}
fn initial(scope: &str, receipts: Vec<Receipt>, profile: Profile) -> Result<Record, Refusal> {
    let mut record = canonical(scope, receipts)?;
    // Pin the policy before any owner action, even in an empty store.
    if profile == Profile::Auto {
        record.version = 4;
    }
    Ok(record)
}
fn decode(data: &[u8], scope: &str, profile: Profile) -> Result<Record, Refusal> {
    let record: Record = serde_json::from_slice(data).map_err(|_| Held)?;
    let mut prefix = record.state.receipts.clone();
    if record.external.is_some() {
        if profile == Profile::Plan || !(3..=7).contains(&prefix.len()) {
            return Err(Held);
        }
        prefix.truncate(2);
    }
    let mut expected = initial(scope, prefix, profile)?;
    if let Some(item) = &record.external {
        expected.attach(item.clone()).map_err(|_| Held)?;
    }
    if matches!(profile, Profile::Manual | Profile::Auto) {
        expected.restore_followup(&record)?;
    }
    if record != expected {
        return Err(Held);
    }
    Ok(record)
}
fn private(dir: &Path) -> Result<(), Refusal> {
    let m = dir.symlink_metadata().map_err(|_| Held)?;
    if !m.is_dir() || m.mode() & 0o777 != 0o700 {
        return Err(Held);
    }
    Ok(())
}
impl Build {
    pub fn open(dir: &Path, scope: &str, fresh: bool) -> Result<Self, Refusal> {
        Self::open_profile(dir, scope, fresh, Profile::Plan)
    }
    pub fn open_for_review(
        dir: &Path,
        scope: &str,
        fresh: bool,
        input: &str,
    ) -> Result<Self, Refusal> {
        if input != INPUT {
            return Err(Refusal::Scope);
        }
        Self::open_profile(dir, scope, fresh, Profile::Review)
    }
    pub fn open_for_followup(
        dir: &Path,
        scope: &str,
        fresh: bool,
        input: &str,
    ) -> Result<Self, Refusal> {
        if input != INPUT {
            return Err(Refusal::Scope);
        }
        Self::open_profile(dir, scope, fresh, Profile::Manual)
    }
    pub fn open_auto(dir: &Path, scope: &str, fresh: bool, input: &str) -> Result<Self, Refusal> {
        if input != INPUT {
            return Err(Refusal::Scope);
        }
        Self::open_profile(dir, scope, fresh, Profile::Auto)
    }
    fn open_profile(
        dir: &Path,
        scope: &str,
        fresh: bool,
        profile: Profile,
    ) -> Result<Self, Refusal> {
        if !valid_id(scope) || !dir.is_absolute() {
            return Err(Refusal::Invalid);
        }
        private(dir.parent().ok_or(Held)?)?;
        if fresh {
            fs::DirBuilder::new()
                .mode(0o700)
                .create(dir)
                .map_err(|_| Held)?;
        }
        private(dir)?;
        let writer = File::open(dir).map_err(|_| Held)?;
        writer.try_lock().map_err(|_| Held)?;
        for entry in fs::read_dir(dir).map_err(|_| Held)? {
            let path = entry.map_err(|_| Held)?.path();
            let m = path.symlink_metadata().map_err(|_| Held)?;
            if !m.is_file()
                || m.nlink() != 1
                || m.len() > 1024 * 1024
                || !matches!(
                    path.file_name().and_then(|n| n.to_str()),
                    Some("build.sqlite" | "build.sqlite-journal" | "seal" | "prepared")
                )
            {
                return Err(Held);
            }
        }
        let custody = SyntheticCustody::desktop(dir, fresh).map_err(|_| Held)?;
        if !fresh {
            decode(custody.seal.as_deref().ok_or(Held)?, scope, profile)?;
        }
        let db = store::interaction_db(&dir.join("build.sqlite"), fresh).map_err(|_| Held)?;
        let mut this = Self {
            db,
            custody,
            scope: scope.into(),
            writer,
            profile,
            #[cfg(test)]
            test_time: None,
            #[cfg(test)]
            calls: 0,
            #[cfg(test)]
            stop_before_worker: false,
            #[cfg(test)]
            stop_before_result: false,
        };
        if fresh {
            this.save(&initial(scope, vec![], profile)?)?;
            File::open(dir.parent().ok_or(Held)?)
                .and_then(|f| f.sync_all())
                .map_err(|_| Held)?;
        } else if let Some(next) = this.custody.prepared.as_ref() {
            let prior = decode(this.custody.seal.as_deref().ok_or(Held)?, scope, profile)?;
            let successor = decode(next, scope, profile)?;
            if !successor.extends(&prior) || &read(&this.db).map_err(|_| Held)? != next {
                return Err(Held);
            }
            this.seal()?;
        }
        this.load()?;
        Ok(this)
    }
    fn load(&self) -> Result<Record, Refusal> {
        // Do not replace a lost witness from the in-memory projection.
        let dir = self.custody.directory.as_ref().ok_or(Held)?;
        let locked = self.writer.metadata().map_err(|_| Held)?;
        let current = dir.symlink_metadata().map_err(|_| Held)?;
        let seal = dir.join("seal");
        let witness = seal.symlink_metadata().map_err(|_| Held)?;
        if (locked.dev(), locked.ino()) != (current.dev(), current.ino())
            || !witness.is_file()
            || witness.nlink() != 1
            || witness.len()
                > if self.profile != Profile::Plan {
                    1024 * 1024
                } else {
                    16384
                }
            || dir.join("prepared").try_exists().map_err(|_| Held)?
            || self.custody.seal.as_ref() != Some(&fs::read(seal).map_err(|_| Held)?)
        {
            return Err(Held);
        }
        let data = read(&self.db).map_err(|_| Held)?;
        if self.custody.prepared.is_some()
            || self.custody.seal.as_ref() != Some(&data)
            || self.custody.held.get()
        {
            return Err(Held);
        }
        decode(&data, &self.scope, self.profile)
    }
    fn seal(&mut self) -> Result<(), Refusal> {
        self.custody.persist(None).map_err(|_| Held)?;
        self.custody.seal = self.custody.prepared.take();
        Ok(())
    }
    fn save(&mut self, next: &Record) -> Result<(), Refusal> {
        let bytes = serde_json::to_vec(next).map_err(|_| Held)?;
        let tx = self
            .db
            .transaction_with_behavior(TransactionBehavior::Immediate)
            .map_err(|_| Held)?;
        let prior = read(&tx).map_err(|_| Held)?;
        if prior != self.custody.seal.as_deref().unwrap_or_default() {
            return Err(Held);
        }
        self.custody.prepared = Some(bytes.clone());
        self.custody.persist(Some(&bytes)).map_err(|_| Held)?;
        if tx
            .execute("UPDATE interaction SET body=?1 WHERE singleton=1", [&bytes])
            .map_err(|_| Held)?
            != 1
        {
            return Err(Held);
        }
        tx.commit().map_err(|_| Held)?;
        if read(&self.db).map_err(|_| Held)? != bytes {
            return Err(Held);
        }
        self.seal()
    }
    fn apply(&mut self, request: Request) -> Result<Reply, Refusal> {
        let mut current = self.load()?;
        let state = &current.state;
        let (scope, id, head, op, plan) = match request {
            Request::Assign { .. }
            | Request::Grant { .. }
            | Request::Dispatch { .. }
            | Request::Revoke { .. } => return self.follow(current, request),
            Request::Read {} => return self.reply(current, false),
            Request::Import(item) => {
                if self.profile == Profile::Plan || item.scope != self.scope {
                    return Err(Refusal::Scope);
                }
                if state.receipts.iter().any(|r| r.id == item.id) {
                    if current.external.as_ref() != Some(&item) {
                        return Err(Refusal::Conflict);
                    }
                    return self.reply(current, true);
                }
                current.attach(item)?;
                if self.profile == Profile::Auto {
                    current.select(self.now())?;
                }
                self.save(&current)?;
                return self.reply(current, false);
            }
            Request::Start { scope, id, head } => (scope, id, head, Operation::Start, None),
            Request::Approve {
                scope,
                id,
                head,
                plan,
            } => (scope, id, head, Operation::Approve, Some(plan)),
        };
        if scope != self.scope {
            return Err(Refusal::Scope);
        }
        if !valid_id(&id) {
            return Err(Refusal::Invalid);
        }
        if let Some(r) = state.receipts.iter().find(|r| r.id == id) {
            if r.op != op || head != r.head - 1 || plan.is_some_and(|p| p != 1) {
                return Err(Refusal::Conflict);
            }
            return self.reply(current, true);
        }
        if head != state.head
            || !matches!(
                (op, head, plan),
                (Operation::Start, 0, None) | (Operation::Approve, 1, Some(1))
            )
        {
            return Err(Refusal::Stale);
        }
        let mut receipts = current.state.receipts;
        receipts.push(Receipt {
            op,
            id,
            head: head + 1,
        });
        let next = initial(&self.scope, receipts, self.profile)?;
        self.save(&next)?;
        self.reply(next, false)
    }
}
impl OwnerPort for Build {
    fn dispatch(&mut self, request: Request) -> Result<Reply, Refusal> {
        let reply = self.apply(request);
        if matches!(reply, Err(Held)) {
            self.custody.held.set(true)
        }
        reply
    }
}

#[cfg(test)]
mod tests {
    mod dispatch;
    use super::*;
    use std::os::unix::fs::PermissionsExt;
    const S: &str = "12345678123456781234567812345678";
    fn root() -> tempfile::TempDir {
        let dir = tempfile::tempdir().unwrap();
        fs::set_permissions(dir.path(), fs::Permissions::from_mode(0o700)).unwrap();
        dir
    }
    fn start() -> Request {
        Request::Start {
            scope: S.into(),
            id: "a".repeat(32),
            head: 0,
        }
    }
    fn approve(id: char, plan: u64) -> Request {
        Request::Approve {
            scope: S.into(),
            id: id.to_string().repeat(32),
            head: 1,
            plan,
        }
    }

    fn external() -> AssignmentReturn {
        AssignmentReturn {
            scope: S.into(),
            id: "d".repeat(32),
            head: 2,
            plan: 1,
            step: "architecture".into(),
            snapshot: SNAPSHOT.into(),
            assignment: "architecture-recovery".into(),
            input_digest: INPUT.into(),
            report: Review {
                summary: "Offline fixture".into(),
                findings: vec![],
                limits: vec!["Synthetic".into()],
            },
            evidence: vec![Attachment {
                name: "control.bin".into(),
                base64: "AP+A".into(),
            }],
        }
    }
    #[test]
    fn external_return_is_exact_durable_and_never_a_grant() {
        let root = root();
        let dir = root.path().join("store");
        let import = || Request::Import(Box::new(external()));
        let mut old = Build::open(&dir, S, true).unwrap();
        old.dispatch(start()).unwrap();
        assert_eq!(old.dispatch(import()).unwrap_err(), Refusal::Scope);
        drop(old);
        assert!(Build::open_for_review(&dir, S, false, &"0".repeat(64)).is_err());
        let open = || Build::open_for_review(&dir, S, false, INPUT).unwrap();
        let mut writer = open();
        assert_eq!(writer.dispatch(import()).unwrap_err(), Refusal::Stale);
        let approved = writer.dispatch(approve('b', 1)).unwrap().state;
        for (field, value) in [
            ("head", "1"),
            ("plan", "2"),
            ("scope", "other"),
            ("step", "engine"),
            ("snapshot", "different"),
            ("inputDigest", "wrong"),
            ("assignment", "other"),
            ("id", "bad"),
        ] {
            let mut json = serde_json::to_value(external()).unwrap();
            json[field] = match field {
                "plan" | "head" => serde_json::from_str(value).unwrap(),
                _ => value.into(),
            };
            let bad = serde_json::from_value(json).unwrap();
            assert!(writer.dispatch(Request::Import(bad)).is_err());
        }
        assert_eq!(writer.dispatch(Request::Read {}).unwrap().state, approved);
        drop(writer.dispatch(import()).unwrap());
        drop(writer);
        assert!(Build::open(&dir, S, false).is_err());
        let mut writer = open();
        let done = writer.dispatch(Request::Read {}).unwrap();
        assert_eq!(done.assignment_return.as_deref(), Some(&external()));
        assert_eq!(done.state.head, 3);
        assert!(done.state.approved && done.state.receipts.starts_with(&approved.receipts));
        assert_eq!(done.state.steps, approved.steps);
        assert!(!writer.load().unwrap().execution_granted);
        for request in [start(), approve('b', 1), import()] {
            let replay = writer.dispatch(request).unwrap();
            assert!(replay.replayed);
            assert_eq!(replay.state, done.state);
            assert_eq!(replay.assignment_return, done.assignment_return);
        }
        let mut altered = external();
        altered.report.summary.push('!');
        assert_eq!(
            writer
                .dispatch(Request::Import(Box::new(altered)))
                .unwrap_err(),
            Refusal::Conflict
        );
        let mut changed = writer.load().unwrap();
        changed.external.as_mut().unwrap().id = "e".repeat(32);
        assert!(matches!(
            decode(&serde_json::to_vec(&changed).unwrap(), S, Profile::Review),
            Err(Held)
        ));
    }

    #[test]
    fn opaque_files_and_report_have_strict_limits() {
        use base64::{engine::general_purpose::STANDARD, Engine as _};
        let mut boundary = external();
        boundary.evidence[0].base64 = STANDARD.encode(vec![255; 256 * 1024]);
        validate_return(&boundary).unwrap();
        boundary.evidence[0].base64 = STANDARD.encode(vec![0; 256 * 1024 + 1]);
        assert_eq!(validate_return(&boundary), Err(Refusal::Invalid));
        let cases: &[fn(&mut AssignmentReturn)] = &[
            |a| a.evidence.clear(),
            |a| a.evidence = vec![a.evidence[0].clone(); 9],
            |a| a.evidence[0].base64.clear(),
            |a| a.evidence[0].base64 = "AA".into(),
            |a| a.evidence[0].name = "../x".into(),
            |a| a.evidence[0].name = "a".repeat(129),
            |a| {
                a.evidence.push(Attachment {
                    name: "CONTROL.bin".into(),
                    base64: "AQ==".into(),
                })
            },
            |a| a.report.summary = " ".into(),
            |a| a.report.summary = "é".repeat(2049),
            |a| a.report.limits = vec!["x".into(); 17],
            |a| a.report.findings.push("x\0".into()),
        ];
        for mutate in cases {
            let mut bad = external();
            mutate(&mut bad);
            assert_eq!(validate_return(&bad), Err(Refusal::Invalid));
        }
    }
    #[test]
    fn receipt_survives_lost_reply_and_conflicting_reviews() {
        let root = root();
        let dir = root.path().join("store");
        let mut writer = Build::open(&dir, S, true).unwrap();
        assert!(Build::open(&dir, S, false).is_err());
        assert_eq!(
            writer.dispatch(approve('b', 1)).unwrap_err(),
            Refusal::Stale
        );
        let proposed = writer.dispatch(start()).unwrap().state;
        assert_eq!(
            writer.dispatch(approve('a', 1)).unwrap_err(),
            Refusal::Conflict
        );
        assert_eq!(
            writer.dispatch(approve('b', 2)).unwrap_err(),
            Refusal::Stale
        );
        assert_eq!(
            writer
                .dispatch(Request::Start {
                    scope: "c".repeat(32),
                    id: "a".repeat(32),
                    head: 0
                })
                .unwrap_err(),
            Refusal::Scope
        );
        drop(writer);
        assert!(Build::open(&dir, S, true).is_err());
        assert!(Build::open(&dir, &"c".repeat(32), false).is_err());
        let mut writer = Build::open(&dir, S, false).unwrap();
        assert_eq!(writer.dispatch(Request::Read {}).unwrap().state, proposed);
        drop(writer.dispatch(approve('b', 1)).unwrap());
        drop(writer);
        let mut writer = Build::open(&dir, S, false).unwrap();
        let done = writer.dispatch(Request::Read {}).unwrap().state;
        assert!(done.approved);
        assert_eq!(done.steps, proposed.steps);
        assert_eq!(done.receipts.len(), 2);
        assert_eq!(done.receipts[1].id, "b".repeat(32));
        assert_eq!(
            writer.dispatch(approve('c', 1)).unwrap_err(),
            Refusal::Stale
        );
        assert_eq!(
            writer.dispatch(approve('b', 2)).unwrap_err(),
            Refusal::Conflict
        );
        for request in [start(), approve('b', 1)] {
            let r = writer.dispatch(request).unwrap();
            assert!(r.replayed);
            assert_eq!(r.state, done);
        }
    }
    #[test]
    fn objective_follows_the_validated_record_across_restart_and_replay() {
        let root = root();
        let dir = root.path().join("store");
        let mut writer = Build::open(&dir, S, true).unwrap();
        for request in [Request::Read {}, start(), approve('b', 1)] {
            let reply = writer.dispatch(request).unwrap();
            let stored: Record =
                serde_json::from_slice(&fs::read(dir.join("seal")).unwrap()).unwrap();
            assert_eq!(reply.objective, stored.objective);
            assert_eq!(reply.state, stored.state);
        }
        drop(writer);
        let mut writer = Build::open(&dir, S, false).unwrap();
        let read = writer.dispatch(Request::Read {}).unwrap();
        assert_eq!(
            read.objective,
            "Plan and verify development work inside Marlotte"
        );
        let replay = writer.dispatch(approve('b', 1)).unwrap();
        assert!(replay.replayed);
        assert_eq!(read.objective, replay.objective);
        assert_eq!(read.state, replay.state);
        let mut changed = writer.load().unwrap();
        changed.objective.push('!');
        assert!(matches!(
            decode(&serde_json::to_vec(&changed).unwrap(), S, Profile::Plan),
            Err(Held)
        ));
    }

    #[test]
    fn prepared_requires_exact_committed_successor() {
        for committed in [true, false] {
            let root = root();
            let dir = root.path().join("store");
            let writer = Build::open(&dir, S, true).unwrap();
            let next = canonical(
                S,
                vec![Receipt {
                    op: Operation::Start,
                    id: "a".repeat(32),
                    head: 1,
                }],
            )
            .unwrap();
            let bytes = serde_json::to_vec(&next).unwrap();
            writer.custody.persist(Some(&bytes)).unwrap();
            if committed {
                writer
                    .db
                    .execute("UPDATE interaction SET body=?1", [&bytes])
                    .unwrap();
            }
            drop(writer);
            let opened = Build::open(&dir, S, false);
            if committed {
                assert_eq!(opened.unwrap().load().unwrap().state, next.state);
                assert!(!dir.join("prepared").exists());
            } else {
                assert!(opened.is_err());
                assert!(dir.join("prepared").is_file());
            }
        }
    }
    #[test]
    fn invalid_plan_or_lost_custody_holds() {
        let root = root();
        let dir = root.path().join("store");
        let mut writer = Build::open(&dir, S, true).unwrap();
        writer.dispatch(start()).unwrap();
        let mut record: Record =
            serde_json::from_slice(&fs::read(dir.join("seal")).unwrap()).unwrap();
        record.state.steps[0].depends_on.push("verification".into());
        let wrong = serde_json::to_vec(&record).unwrap();
        fs::rename(dir.join("seal"), root.path().join("displaced")).unwrap();
        assert_eq!(writer.dispatch(approve('b', 1)).unwrap_err(), Held);
        drop(writer);
        assert!(Build::open(&dir, S, false).is_err());
        store::interaction_db(&dir.join("build.sqlite"), false)
            .unwrap()
            .execute("UPDATE interaction SET body=?1", [&wrong])
            .unwrap();
        fs::write(dir.join("seal"), wrong).unwrap();
        assert!(Build::open(&dir, S, false).is_err());
    }
    #[test]
    fn reject_untrusted_request_fields() {
        for input in [
            r#"{"op":"read","actor":"owner"}"#,
            r#"{"op":"grant"}"#,
            r#"{"op":"approve","scope":"x","id":"y","head":1,"plan":1,"actor":"owner"}"#,
            r#"{"op":"read","op":"start"}"#,
        ] {
            assert!(serde_json::from_str::<Request>(input).is_err());
        }
    }
}
