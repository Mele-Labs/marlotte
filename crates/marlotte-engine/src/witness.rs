//! Protected witness outside the database replacement domain. Host retains
//! the Custody capability and serializes all changes including revocation.
use crate::api::qualified::{Failure::*, *};
use rusqlite::{params, Connection, OpenFlags};
use serde::{Deserialize, Serialize};
use std::{
    fs::{File, OpenOptions},
    os::unix::fs::{MetadataExt, OpenOptionsExt},
    path::{Path, PathBuf},
};

pub(crate) fn sql<T>(r: rusqlite::Result<T>) -> Check<T> {
    r.map_err(|_| NoProof)
}
pub(crate) fn id() -> Check<String> {
    let mut bytes = [0u8; 16];
    getrandom::getrandom(&mut bytes).map_err(|_| NoProof)?;
    Ok(format!("{:032x}", u128::from_be_bytes(bytes)))
}
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Receipt {
    pub intent: String,
    pub actor: String,
    pub generation: u64,
    pub predecessor: String,
    pub effect: String,
}
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub(crate) struct Entry {
    pub row: Row,
    pub receipt: Receipt,
    pub label: String,
}
#[derive(Clone, PartialEq, Serialize, Deserialize)]
pub(crate) struct Seal {
    pub root: Head,
    pub log: Vec<Entry>,
    pub prepared: Option<Entry>,
    pub generation: u64,
    pub active: String,
    pub candidate: Option<Box<Seal>>,
    pub clean: bool,
    pub excluded: Option<String>,
}
impl Seal {
    pub fn rows(&self) -> Vec<Row> {
        self.log.iter().map(|e| e.row.clone()).collect()
    }
    pub fn at(&self, n: usize) -> Check<Head> {
        let mut h = self.root.clone();
        if n > 0 {
            h.commit = self.log.get(n - 1).ok_or(Behind)?.receipt.effect.clone();
        }
        h.position = n as u64;
        Ok(h)
    }
    pub fn head(&self) -> Check<Head> {
        self.at(self.log.len())
    }
    pub fn check(&self) -> Check<()> {
        validate(&self.rows())?;
        let mut prev = &self.root.commit;
        for e in &self.log {
            require(
                e.label == "scope"
                    && e.receipt.predecessor == *prev
                    && e.receipt.generation <= self.generation,
                Integrity,
            )?;
            prev = &e.receipt.effect;
        }
        Ok(())
    }
}
struct Bound {
    path: PathBuf,
    file: File,
    // Engine unit controls share only in-memory SQL between successive
    // handles. The daemon suite always uses ordinary private SQLite files.
    #[cfg(test)]
    memory: (String, Connection),
}
impl Bound {
    fn new(path: &Path) -> Check<Self> {
        let file = OpenOptions::new()
            .read(true)
            .write(true)
            .create_new(true)
            .mode(0o600)
            .open(path)
            .map_err(|_| NoProof)?;
        Ok(Self {
            path: path.into(),
            file,
            #[cfg(test)]
            memory: {
                let uri = format!("file:{}?mode=memory&cache=shared", id()?);
                let anchor = sql(Connection::open(&uri))?;
                (uri, anchor)
            },
        })
    }
    fn validate(&self) -> Check<()> {
        let a = self.file.metadata().map_err(|_| NoProof)?;
        let b = self.path.symlink_metadata().map_err(|_| NoProof)?;
        require(
            b.is_file() && a.nlink() == 1 && (a.dev(), a.ino()) == (b.dev(), b.ino()),
            NoProof,
        )
    }
    fn open(&self) -> Check<Connection> {
        self.validate()?;
        #[cfg(test)]
        let c = sql(Connection::open(&self.memory.0))?;
        #[cfg(not(test))]
        let c = sql(Connection::open_with_flags(
            &self.path,
            OpenFlags::SQLITE_OPEN_READ_WRITE,
        ))?;
        self.validate()?;
        sql(c.execute_batch(
            "PRAGMA synchronous=FULL; PRAGMA fullfsync=ON; PRAGMA foreign_keys=ON;",
        ))?;
        Ok(c)
    }
}
/// Only a trusted test host may allocate these capabilities. No path-based
/// reconstruction. Loss of this independent high-water requires quarantine.
pub struct Custody {
    db: Bound,
    staged: Option<Bound>,
    retired: Option<Bound>,
    pub(crate) last_grant: Option<crate::qualified::Grant>,
    pub(crate) helpers: std::cell::Cell<usize>,
    pub(crate) audit_count: std::cell::Cell<usize>,
    pub(crate) invalid: std::cell::Cell<bool>,
    outside: Bound,
    pub(crate) expected: Seal,
    pub(crate) held: bool,
    pub(crate) sync_uncertain: bool,
    pub(crate) before_transaction: Option<Entry>,
    lease: Bound,
}
pub(crate) struct Store {
    pub db: Connection,
    pub witness: Connection,
}
const SCHEMA:&str="BEGIN IMMEDIATE;
 PRAGMA user_version=3;
 CREATE TABLE binding(one INTEGER PRIMARY KEY CHECK(one=1),format TEXT,root BLOB,head TEXT);
 CREATE TABLE records(pos INTEGER PRIMARY KEY CHECK(pos BETWEEN 1 AND 4),event TEXT UNIQUE,logical TEXT UNIQUE,integrity TEXT UNIQUE,body BLOB);
 CREATE TABLE effects(actor TEXT,intent TEXT,pos INTEGER UNIQUE REFERENCES records,receipt BLOB,PRIMARY KEY(actor,intent));
 COMMIT;";
impl Custody {
    pub(crate) fn create(path: &Path, out: &Path, seal: Seal) -> Check<Self> {
        seal.check()?;
        require(path.parent() != out.parent(), Denied)?;
        let db = Bound::new(path)?;
        let outside = Bound::new(out)?;
        let lease = Bound::new(&out.with_extension("lease"))?;
        let c = db.open()?;
        sql(c.execute_batch(SCHEMA))?;
        sql(c.execute(
            "INSERT INTO binding VALUES(1,'Q2',?1,?2)",
            params![encode(&seal.root)?, seal.root.commit],
        ))?;
        let w = outside.open()?;
        sql(w.execute_batch("CREATE TABLE witness(one INTEGER PRIMARY KEY CHECK(one=1),body BLOB);
       CREATE TABLE audit(session TEXT,actor TEXT,recipient TEXT,epoch INTEGER,request TEXT,op TEXT,scope TEXT,seal TEXT,outcome TEXT,UNIQUE(session,request));"))?;
        sql(w.execute("INSERT INTO witness VALUES(1,?1)", [encode(&seal)?]))?;
        let mut store = Store { db: c, witness: w };
        for e in &seal.log {
            store.commit(e)?;
        }
        store.verify(&seal)?;
        Ok(Self {
            db,
            outside,
            expected: seal,
            staged: None,
            retired: None,
            last_grant: None,
            helpers: std::cell::Cell::new(0),
            audit_count: std::cell::Cell::new(0),
            invalid: std::cell::Cell::new(false),
            lease,
            held: false,
            sync_uncertain: false,
            before_transaction: None,
        })
    }
    pub(crate) fn stage_db(&mut self, path: &Path, next: Seal, interrupt: bool) -> Check<()> {
        let current = self.open()?;
        self.inspect(&current)?;
        let mut old = self.expected.clone();
        require(
            old.clean
                && old.prepared.is_none()
                && old.candidate.is_none()
                && old.log.is_empty()
                && self.retired.is_none()
                && old.root.scope == next.root.scope,
            Denied,
        )?;
        current.verify(&old)?;
        let bound = Bound::new(path)?;
        let c = bound.open()?;
        sql(c.execute_batch(SCHEMA))?;
        sql(c.execute(
            "INSERT INTO binding VALUES(1,'Q2',?1,?2)",
            params![encode(&next.root)?, next.root.commit],
        ))?;
        let mut stage = Store {
            db: c,
            witness: self.outside.open()?,
        };
        for e in &next.log {
            stage.commit(e)?;
            if interrupt {
                // No selector change. An incomplete candidate cannot be adopted.
                self.invalid.set(true);
                return Err(Interrupted);
            }
        }
        stage.verify(&next)?;
        old.candidate = Some(Box::new(next));
        self.save(&current, old)?;
        self.staged = Some(bound);
        Ok(())
    }
    pub(crate) fn switch(&mut self, before: bool, after_selector: bool) -> Check<()> {
        let current = self.open()?;
        self.inspect(&current)?;
        current.verify(&self.expected)?;
        let next = self.expected.candidate.as_deref().ok_or(NoProof)?.clone();
        let candidate = Store {
            db: self.staged.as_ref().ok_or(NoProof)?.open()?,
            witness: self.outside.open()?,
        };
        candidate.verify(&next)?;
        require(!before, Interrupted)?;
        // Sole durable selector. Neither object exposes an independent open capability.
        self.save(&current, next)?;
        if after_selector {
            self.invalid.set(true);
            return Err(Interrupted);
        }
        let selected = self.staged.take().ok_or(NoProof)?;
        self.retired = Some(std::mem::replace(&mut self.db, selected));
        Ok(())
    }
    // Only internal evidence checks enter this gate. A caller's bad cursor,
    // admission refusal or an explicitly pending transition is not corruption.
    pub(crate) fn evidence<T>(&self, result: Check<T>) -> Check<T> {
        result.inspect_err(|_| self.invalid.set(true))
    }
    pub(crate) fn lock(&self) -> Check<()> {
        require(!self.invalid.get(), NoProof)?;
        self.evidence(self.lease.validate())?;
        self.lease.file.try_lock().map_err(|_| Denied)?;
        if let Err(e) = self.evidence(self.lease.validate()) {
            let _ = self.lease.file.unlock();
            return Err(e);
        }
        Ok(())
    }
    pub(crate) fn unlock(&self) -> Check<()> {
        let stable = self.evidence(self.lease.validate());
        self.evidence(self.lease.file.unlock().map_err(|_| NoProof))?;
        stable
    }
    pub(crate) fn fenced<T>(&mut self, f: impl FnOnce(&mut Self) -> Check<T>) -> Check<T> {
        self.lock()?;
        let result = f(self);
        if !matches!(result, Err(Interrupted | Denied)) && result.is_err() {
            self.invalid.set(true)
        }
        self.unlock()?;
        result
    }
    pub(crate) fn open(&self) -> Check<Store> {
        require(!self.held && !self.invalid.get(), NoProof)?;
        Ok(Store {
            witness: self.outside.open()?,
            db: self.db.open()?,
        })
    }
    pub(crate) fn inspect(&self, s: &Store) -> Check<()> {
        require(!self.held && !self.invalid.get(), NoProof)?;
        self.lease.validate()?;
        self.db.validate()?;
        self.outside.validate()?;
        let bytes: Vec<u8> =
            sql(s
                .witness
                .query_row("SELECT body FROM witness WHERE one=1", [], |r| r.get(0)))?;
        require(bytes == encode(&self.expected)?, NoProof)?;
        let n: usize = sql(s
            .witness
            .query_row("SELECT count(*) FROM audit", [], |r| r.get(0)))?;
        require(n == self.audit_count.get(), NoProof)?;
        self.expected.check()
    }
    pub(crate) fn save(&mut self, s: &Store, new: Seal) -> Check<()> {
        self.evidence(self.inspect(s))?;
        self.held = true;
        require(
            sql(s.witness.execute(
                "UPDATE witness SET body=?1 WHERE one=1 AND body=?2",
                params![encode(&new)?, encode(&self.expected)?],
            ))? == 1,
            NoProof,
        )?;
        self.expected = new;
        self.held = false;
        Ok(())
    }
    /// A real failed I/O remains quarantined. The injected lost sync result
    /// requires fresh successful flushes of the bound closed files and directories.
    pub fn renew_flush(&mut self) -> Check<()> {
        require(self.held && self.sync_uncertain, NoProof)?;
        self.fenced(Self::flush_bound)
    }
    fn flush_bound(&mut self) -> Check<()> {
        for b in [&self.db, &self.outside] {
            b.validate()?;
            b.file.sync_all().map_err(|_| NoProof)?;
            File::open(b.path.parent().ok_or(NoProof)?)
                .and_then(|f| f.sync_all())
                .map_err(|_| NoProof)?;
        }
        self.sync_uncertain = false;
        self.held = false;
        Ok(())
    }
    pub fn unavailable(&self) -> bool {
        self.invalid.get() || self.held
    }
    pub fn helper_attempts(&self) -> usize {
        self.helpers.get()
    }
    pub fn decisions(&self) -> usize {
        self.audit_count.get()
    }
    pub fn quarantine(&mut self) {
        self.invalid.set(true);
        self.sync_uncertain = false;
        self.held = true;
    }
}
impl Store {
    pub fn commit(&mut self, e: &Entry) -> Check<()> {
        let t = sql(self.db.transaction())?;
        let r = &e.row;
        sql(t.execute(
            "INSERT INTO records VALUES(?1,?2,?3,?4,?5)",
            params![
                r.position,
                r.event.id,
                r.reference.logical,
                r.reference.integrity,
                encode(r)?
            ],
        ))?;
        sql(t.execute(
            "INSERT INTO effects VALUES(?1,?2,?3,?4)",
            params![
                e.receipt.actor,
                e.receipt.intent,
                r.position,
                encode(&e.receipt)?
            ],
        ))?;
        require(
            sql(t.execute(
                "UPDATE binding SET head=?1 WHERE one=1 AND head=?2",
                params![e.receipt.effect, e.receipt.predecessor],
            ))? == 1,
            Diverged,
        )?;
        sql(t.commit())
    }
    pub fn verify(&self, seal: &Seal) -> Check<()> {
        seal.check()?;
        let (version,root,head,n,m):(u32,Vec<u8>,String,usize,usize)=sql(self.db.query_row(
    "SELECT (SELECT user_version FROM pragma_user_version),root,head,(SELECT count(*) FROM records),(SELECT count(*) FROM effects) FROM binding WHERE one=1 AND format='Q2'",[],
    |r|Ok((r.get(0)?,r.get(1)?,r.get(2)?,r.get(3)?,r.get(4)?))))?;
        require(version == 3 && root == encode(&seal.root)?, NoProof)?;
        require(
            head == seal.head()?.commit && n == seal.log.len() && n == m,
            Diverged,
        )?;
        for e in &seal.log {
            let r = &e.row;
            let yes:bool=sql(self.db.query_row("SELECT EXISTS(SELECT 1 FROM records JOIN effects USING(pos)
          WHERE pos=?1 AND event=?2 AND logical=?3 AND integrity=?4 AND body=?5 AND actor=?6 AND intent=?7 AND receipt=?8)",
          params![r.position,r.event.id,r.reference.logical,r.reference.integrity,encode(r)?,e.receipt.actor,e.receipt.intent,encode(&e.receipt)?],|x|x.get(0)))?;
            require(yes, Integrity)?;
        }
        Ok(())
    }
}
pub(crate) fn verify_backup(path: &Path, seal: &Seal) -> Check<()> {
    let db = sql(Connection::open_with_flags(
        path,
        OpenFlags::SQLITE_OPEN_READ_ONLY,
    ))?;
    let store = Store {
        db,
        witness: sql(Connection::open_in_memory())?,
    };
    store.verify(seal)
}
