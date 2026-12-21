//! Recovery for explicit crew posts. No background send or replay. Enroll once
//! beside the protected approval state, never implicitly on reopen. The staged
//! message belongs to a Ship role, not a particular provider or process.
use crate::{attempts::checked, Approvals, Outcome};
use marlotte_engine_api::MessageKind;
use rustix::fs::{
    mkdirat, open, openat, renameat_with, unlinkat, AtFlags, Dir, Mode, OFlags, RenameFlags,
};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::{
    fs::File,
    io::{Read, Write},
    os::unix::fs::MetadataExt,
    path::PathBuf,
};

#[derive(Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct Intent {
    pub thread: String,
    pub key: String,
    pub kind: MessageKind,
    pub body: String,
    pub reply_to: Option<String>,
}

#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct Record {
    role: String,
    intent: Intent,
}

pub(in crate::hosted::session) struct Store {
    base: File,
    dir: File,
    path: PathBuf,
}

fn storage<T>(_: T) -> Outcome {
    Outcome::Storage
}
fn digest(bytes: &[u8]) -> String {
    format!("{:x}", Sha256::digest(bytes))
}
fn name(role: &str, key: &str) -> String {
    format!(
        "{}-{}.json",
        digest(role.as_bytes()),
        digest(key.as_bytes())
    )
}
fn same(file: &File, path: &std::path::Path) -> Result<(), Outcome> {
    let pinned = file.metadata().map_err(storage)?;
    let at = path.symlink_metadata().map_err(storage)?;
    if (pinned.dev(), pinned.ino()) != (at.dev(), at.ino()) {
        return Err(Outcome::Storage);
    }
    Ok(())
}
const MAX: u64 = 32 * 1024;

impl Approvals {
    /// One-time installation action for this pilot. Existing sessions with
    /// no enrolled outbox can still read, but cannot dispatch a new post.
    pub fn enroll_posts(&self) -> Result<(), Outcome> {
        Store::open(self, true).map(drop)
    }
}
impl Store {
    pub(in crate::hosted::session) fn open(app: &Approvals, enroll: bool) -> Result<Self, Outcome> {
        let root = app.attempts.parent()?;
        let flags = OFlags::RDONLY | OFlags::DIRECTORY | OFlags::CLOEXEC | OFlags::NOFOLLOW;
        let base = File::from(open(root, flags, Mode::empty()).map_err(storage)?);
        checked(&base, true)?;
        let folder = format!("thread-posts-v1-{}", app.ship);
        if enroll {
            mkdirat(&base, folder.as_str(), Mode::RWXU).map_err(storage)?;
            base.sync_all().map_err(storage)?;
        }
        let dir =
            File::from(openat(&base, folder.as_str(), flags, Mode::empty()).map_err(storage)?);
        let store = Self {
            base,
            dir,
            path: root.join(folder),
        };
        store.verify()?;
        Ok(store)
    }
    pub(in crate::hosted::session) fn verify(&self) -> Result<(), Outcome> {
        checked(&self.base, true)?;
        same(&self.base, self.path.parent().ok_or(Outcome::Storage)?)?;
        checked(&self.dir, true)?;
        if self.path.canonicalize().map_err(storage)? != self.path {
            return Err(Outcome::Storage);
        }
        same(&self.dir, &self.path)
    }
    // Independent opens contend across processes. Posts lock individual
    // records only. No record lock is held while obtaining this lease.
    pub(in crate::hosted::session) fn opening_lease(&self) -> Result<File, Outcome> {
        self.verify()?;
        let flags = OFlags::RDONLY | OFlags::DIRECTORY | OFlags::NOFOLLOW | OFlags::CLOEXEC;
        let lock = File::from(openat(&self.base, ".", flags, Mode::empty()).map_err(storage)?);
        lock.try_lock().map_err(storage)?;
        self.verify()?;
        same(&lock, self.path.parent().ok_or(Outcome::Storage)?)?;
        Ok(lock)
    }

    fn load(&self, id: &str) -> Result<(File, Record), Outcome> {
        self.verify()?;
        let mut file = File::from(
            openat(
                &self.dir,
                id,
                OFlags::RDONLY | OFlags::NOFOLLOW | OFlags::CLOEXEC | OFlags::NONBLOCK,
                Mode::empty(),
            )
            .map_err(storage)?,
        );
        let m = file.metadata().map_err(storage)?;
        if !m.is_file()
            || m.uid() != rustix::process::geteuid().as_raw()
            || m.mode() & 0o7777 != 0o600
            || m.nlink() != 1
            || m.len() > MAX
        {
            return Err(Outcome::Storage);
        }
        let mut bytes = vec![];
        (&mut file)
            .take(MAX + 1)
            .read_to_end(&mut bytes)
            .map_err(storage)?;
        let (sum, row) = bytes.split_at_checked(64).ok_or(Outcome::Storage)?;
        if bytes.len() as u64 != m.len() || sum != digest(row).as_bytes() {
            return Err(Outcome::Storage);
        }
        let record: Record = serde_json::from_slice(row).map_err(storage)?;
        if name(&record.role, &record.intent.key) != id {
            return Err(Outcome::Storage);
        }
        same(&file, &self.path.join(id))?;
        Ok((file, record))
    }

    pub(super) fn stage(&self, role: &str, intent: Intent) -> Result<(), Outcome> {
        self.verify()?;
        let id = name(role, &intent.key);
        let row = serde_json::to_vec(&Record {
            role: role.into(),
            intent: intent.clone(),
        })
        .map_err(storage)?;
        if row.len() + 64 > MAX as usize {
            return Err(Outcome::Storage);
        }
        let mut nonce = [0u8; 16];
        getrandom::getrandom(&mut nonce).map_err(storage)?;
        let temp = format!(".writing-{}", digest(&nonce));
        let mut file = File::from(
            openat(
                &self.dir,
                temp.as_str(),
                OFlags::WRONLY | OFlags::CREATE | OFlags::EXCL | OFlags::CLOEXEC | OFlags::NOFOLLOW,
                Mode::RUSR | Mode::WUSR,
            )
            .map_err(storage)?,
        );
        let mut publish = || -> Result<(), Outcome> {
            file.write_all(digest(&row).as_bytes()).map_err(storage)?;
            file.write_all(&row).map_err(storage)?;
            file.sync_all().map_err(storage)?;
            same(&file, &self.path.join(&temp))?;
            renameat_with(
                &self.dir,
                temp.as_str(),
                &self.dir,
                id.as_str(),
                RenameFlags::NOREPLACE,
            )
            .map_err(storage)
        };
        if let Err(e) = publish() {
            let _ = unlinkat(&self.dir, temp.as_str(), AtFlags::empty());
            return Err(e);
        }
        self.dir.sync_all().map_err(storage)?;
        same(&file, &self.path.join(&id))?;
        let (_, published) = self.load(&id)?;
        if published.role != role || published.intent != intent {
            return Err(Outcome::Storage);
        }
        Ok(())
    }
    pub(super) fn pending(&self, role: &str, thread: &str) -> Result<Vec<Intent>, Outcome> {
        self.verify()?;
        let prefix = format!("{}-", digest(role.as_bytes()));
        let mut pending = vec![];
        for entry in Dir::read_from(&self.dir).map_err(storage)? {
            let entry = entry.map_err(storage)?;
            let id = entry.file_name().to_str().map_err(storage)?;
            if !id.starts_with(&prefix) {
                continue;
            }
            let (_, r) = self.load(id)?;
            if r.role == role && r.intent.thread == thread {
                pending.push(r.intent)
            }
        }
        Ok(pending)
    }
    pub(super) fn lock(&self, role: &str, intent: &Intent) -> Result<File, Outcome> {
        let id = name(role, &intent.key);
        let (file, r) = self.load(&id)?;
        if r.role != role || &r.intent != intent {
            return Err(Outcome::Changed);
        }
        file.try_lock().map_err(storage)?;
        self.verify()?;
        same(&file, &self.path.join(&id))?;
        Ok(file)
    }
    pub(super) fn clear(&self, role: &str, intent: &Intent) -> Result<(), Outcome> {
        let file = self.lock(role, intent)?;
        self.clear_locked(role, intent, &file)
    }
    pub(super) fn clear_locked(
        &self,
        role: &str,
        intent: &Intent,
        file: &File,
    ) -> Result<(), Outcome> {
        let id = name(role, &intent.key);
        self.verify()?;
        same(file, &self.path.join(&id))?;
        unlinkat(&self.dir, id.as_str(), AtFlags::empty()).map_err(storage)?;
        self.dir.sync_all().map_err(storage)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::{
        fs,
        os::unix::fs::{symlink, PermissionsExt},
    };
    fn setup() -> (tempfile::TempDir, Approvals, Intent) {
        let temp = tempfile::tempdir().unwrap();
        let root = temp.path().canonicalize().unwrap();
        fs::set_permissions(&root, fs::Permissions::from_mode(0o700)).unwrap();
        Approvals::enroll(&root, "demo").unwrap();
        let app = Approvals::open(
            marlotte_engine_client::EngineClient::at(&root),
            "demo".into(),
            &root,
        )
        .unwrap();
        assert!(Store::open(&app, false).is_err());
        app.enroll_posts().unwrap();
        assert!(app.enroll_posts().is_err());
        let intent = Intent {
            thread: "thread".into(),
            key: "../../key".into(),
            body: "original".into(),
            kind: MessageKind::Request,
            reply_to: None,
        };
        (temp, app, intent)
    }
    #[test]
    fn exclusive_keys_scope_and_exact_removal() {
        let (_temp, app, intent) = setup();
        let store = Store::open(&app, false).unwrap();
        store.stage("first", intent.clone()).unwrap();
        let reopened = Store::open(&app, false).unwrap();
        assert!(reopened.pending("other", "thread").unwrap().is_empty());
        assert!(reopened.pending("first", "other").unwrap().is_empty());
        assert!(reopened.stage("first", intent.clone()).is_err());
        let mut wrong = intent.clone();
        wrong.body = "other".into();
        assert!(reopened.clear("first", &wrong).is_err());
        assert!(reopened.pending("first", "thread").unwrap() == [intent.clone()]);
        assert_eq!(fs::read_dir(&store.path).unwrap().count(), 1);
        reopened.clear("first", &intent).unwrap();
        assert!(store.pending("first", "thread").unwrap().is_empty());
    }
    #[test]
    fn corrupted_or_aliased_pending_data_is_never_a_recovery_instruction() {
        let (temp, app, intent) = setup();
        let store = Store::open(&app, false).unwrap();
        store.stage("first", intent.clone()).unwrap();
        let file = store.path.join(name("first", &intent.key));
        let other = temp.path().join("alias");
        fs::hard_link(&file, &other).unwrap();
        assert!(store.pending("first", "thread").is_err());
        fs::remove_file(&other).unwrap();
        fs::rename(&file, &other).unwrap();
        symlink(&other, &file).unwrap();
        assert!(store.pending("first", "thread").is_err());
        fs::rename(&other, &file).unwrap();
        fs::write(&file, b"truncated").unwrap();
        assert!(store.pending("first", "thread").is_err());
        assert!(store.clear("first", &intent).is_err());
    }
    #[test]
    fn permission_change_or_replaced_directory_blocks_use() {
        let (temp, app, intent) = setup();
        let store = Store::open(&app, false).unwrap();
        fs::set_permissions(temp.path(), fs::Permissions::from_mode(0o750)).unwrap();
        assert!(store.stage("first", intent.clone()).is_err());
        fs::set_permissions(temp.path(), fs::Permissions::from_mode(0o700)).unwrap();
        fs::rename(&store.path, temp.path().join("moved")).unwrap();
        fs::create_dir(&store.path).unwrap();
        fs::set_permissions(&store.path, fs::Permissions::from_mode(0o700)).unwrap();
        assert!(store.stage("first", intent).is_err());
    }
}
