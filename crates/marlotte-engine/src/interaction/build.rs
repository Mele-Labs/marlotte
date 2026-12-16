//! Private owner-only planning store. No conversation, worker or release authority.
//! The host keeps the random origin independently. Joint rollback of the private
//! profile and its custody files is outside this trusted development boundary.
use super::{read, store, SyntheticCustody};
use crate::api::interaction::build::*;
use rusqlite::{Connection, TransactionBehavior};
use serde::{Deserialize, Serialize};
use std::fs::{self, File};
use std::os::unix::fs::{DirBuilderExt, MetadataExt};
use std::path::Path;
use Refusal::Held;

pub struct Build {
    db: Connection,
    custody: SyntheticCustody,
    scope: String,
    writer: File,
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
    state: State,
}

impl Record {
    fn into_reply(self, replayed: bool) -> Reply {
        Reply {
            objective: self.objective,
            state: self.state,
            replayed,
        }
    }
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
fn decode(data: &[u8], scope: &str) -> Result<Record, Refusal> {
    let record: Record = serde_json::from_slice(data).map_err(|_| Held)?;
    if record != canonical(scope, record.state.receipts.clone())? {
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
            decode(custody.seal.as_deref().ok_or(Held)?, scope)?;
        }
        let db = store::interaction_db(&dir.join("build.sqlite"), fresh).map_err(|_| Held)?;
        let mut this = Self {
            db,
            custody,
            scope: scope.into(),
            writer,
        };
        if fresh {
            this.save(&canonical(scope, vec![])?)?;
            File::open(dir.parent().ok_or(Held)?)
                .and_then(|f| f.sync_all())
                .map_err(|_| Held)?;
        } else if let Some(next) = this.custody.prepared.as_ref() {
            let prior = decode(this.custody.seal.as_deref().ok_or(Held)?, scope)?.state;
            let successor = decode(next, scope)?.state;
            if successor.head != prior.head + 1
                || !successor.receipts.starts_with(&prior.receipts)
                || &read(&this.db).map_err(|_| Held)? != next
            {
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
            || witness.len() > 16384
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
        decode(&data, &self.scope)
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
        let current = self.load()?;
        let state = &current.state;
        let (scope, id, head, op, plan) = match request {
            Request::Read {} => return Ok(current.into_reply(false)),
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
            return Ok(current.into_reply(true));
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
        let next = canonical(&self.scope, receipts)?;
        self.save(&next)?;
        Ok(next.into_reply(false))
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
            decode(&serde_json::to_vec(&changed).unwrap(), S),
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
