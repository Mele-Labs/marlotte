//! Trusted, deterministic offline worker. No renderer path or arbitrary edit.
//! The supervisor binds the already enrolled allocation and source inode.
//! Only the crew subprocess edits. First mate must reap it and verify the result.
use super::*;
use marlotte_engine::api::interaction::assignment::Allocation;
use std::io::{Seek, SeekFrom};
use std::path::Path;

const BEFORE: &str = include_str!("../development_fixture/src/main.rs");
const AFTER: &str = "Hello, crew!";

fn identity(m: &fs::Metadata) -> String {
    format!("{}-{}", m.dev(), m.ino())
}

fn source(root: &Path, allocation: &str) -> io::Result<std::path::PathBuf> {
    let m = root.symlink_metadata()?;
    let path = root.join("work/src/main.rs");
    if !m.is_dir()
        || m.mode() & 0o077 != 0
        || identity(&m) != allocation
        || path.canonicalize()? != path
    {
        return Err(invalid());
    }
    Ok(path)
}

fn check(m: &fs::Metadata) -> io::Result<()> {
    if !m.is_file() || m.nlink() != 1 || m.len() != BEFORE.len() as u64 {
        return Err(invalid());
    }
    Ok(())
}

// The trusted D3 allocation was checked against the Engine before launch.
// The new peer gets only the fixture identities, never a caller-selected path.
pub(super) fn bind(command: &mut Command, scratch: &Path) -> io::Result<()> {
    let a: Allocation =
        serde_json::from_str(&std::env::var("D3_ALLOCATION").map_err(|_| invalid())?)?;
    let state = std::env::current_dir()?;
    if state != scratch.join("state") || a.repository != "greeting" || a.environment != "local" {
        return Err(invalid());
    }
    let path = source(&scratch.join("allocation"), &a.root_id)?;
    let m = path.symlink_metadata()?;
    check(&m)?;
    if fs::read(path)? != BEFORE.as_bytes() {
        return Err(invalid());
    }
    command
        .env("CREW_ROOT_ID", a.root_id)
        .env("CREW_FILE_ID", identity(&m));
    Ok(())
}

pub(super) fn perform(body: &str) -> io::Result<()> {
    if body != marlotte_engine::interaction::assignment::NATIVE {
        return Err(invalid());
    }
    let area = std::env::current_dir()?;
    if !area
        .file_name()
        .and_then(|s| s.to_str())
        .is_some_and(|s| s.starts_with("s51-"))
    {
        return Err(invalid());
    }
    let root = area.parent().ok_or_else(invalid)?.join("allocation");
    let allocation = std::env::var("CREW_ROOT_ID").map_err(|_| invalid())?;
    let file = std::env::var("CREW_FILE_ID").map_err(|_| invalid())?;
    let path = source(&root, &allocation)?;
    let original = fs::read(&path)?;
    if original != BEFORE.as_bytes() {
        return Err(invalid());
    }
    let mut crew = Command::new(std::env::current_exe()?)
        .env_clear()
        .env("C3_CASE", "OfflineCrew")
        .env("CREW_ROOT_ID", &allocation)
        .env("CREW_FILE_ID", &file)
        .stdin(Stdio::piped())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn()?;
    let id = crew.id();
    let deadline = Instant::now() + Duration::from_secs(2);
    let result = (|| {
        crew.stdin
            .take()
            .ok_or_else(invalid)?
            .write_all(body.as_bytes())?;
        while Instant::now() < deadline {
            if let Some(status) = crew.try_wait()? {
                return if status.success() {
                    Ok(())
                } else {
                    Err(invalid())
                };
            }
            thread::sleep(Duration::from_millis(2));
        }
        Err(io::ErrorKind::TimedOut.into())
    })();
    if result.is_err() {
        let _ = crew.kill();
        crew.wait()?;
        return result;
    }
    let expected = BEFORE.replacen("\"Hello\"", "\"Hello, crew!\"", 1);
    if identity(&path.symlink_metadata()?) != file || fs::read(path)? != expected.as_bytes() {
        return Err(invalid());
    }
    File::create_new("crew.reaped")?.write_all(&id.to_be_bytes())?;
    Ok(())
}

pub(super) fn worker() -> io::Result<u8> {
    check_descriptors()?;
    thread::spawn(|| {
        thread::sleep(Duration::from_secs(2));
        std::process::exit(124)
    });
    let mut instruction = Vec::new();
    io::stdin().lock().take(512).read_to_end(&mut instruction)?;
    if instruction != marlotte_engine::interaction::assignment::NATIVE.as_bytes() {
        return Err(invalid());
    }
    let area = std::env::current_dir()?;
    if !area
        .file_name()
        .and_then(|s| s.to_str())
        .is_some_and(|s| s.starts_with("s51-"))
    {
        return Err(invalid());
    }
    let root = area.parent().ok_or_else(invalid)?.join("allocation");
    let allocation = std::env::var("CREW_ROOT_ID").map_err(|_| invalid())?;
    let file = std::env::var("CREW_FILE_ID").map_err(|_| invalid())?;
    edit(&root, &allocation, &file)?;
    Ok(0)
}

fn edit(root: &Path, allocation: &str, file: &str) -> io::Result<()> {
    let path = source(root, allocation)?;
    let mut handle = File::options().read(true).write(true).open(&path)?;
    handle.try_lock().map_err(|_| invalid())?;
    let m = handle.metadata()?;
    check(&m)?;
    if identity(&m) != file {
        return Err(invalid());
    }
    let mut original = String::new();
    (&mut handle).take(16385).read_to_string(&mut original)?;
    if original != BEFORE || identity(&path.symlink_metadata()?) != file {
        return Err(invalid());
    }
    let changed = original.replacen("\"Hello\"", &format!("\"{AFTER}\""), 1);
    if changed == original {
        return Err(invalid());
    }
    // Keep partial edits observable on interruption. Never repair or retry.
    handle.seek(SeekFrom::Start(0))?;
    handle.write_all(changed.as_bytes())?;
    handle.sync_all()?;
    if fs::read(&path)? != changed.as_bytes() {
        return Err(invalid());
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_the_enrolled_original_can_be_edited_once() {
        let private = tempfile::tempdir().unwrap();
        let root = private.path().canonicalize().unwrap().join("allocation");
        let src = root.join("work/src/main.rs");
        fs::create_dir_all(src.parent().unwrap()).unwrap();
        fs::set_permissions(&root, fs::Permissions::from_mode(0o700)).unwrap();
        fs::write(&src, BEFORE).unwrap();
        let allocation = identity(&root.metadata().unwrap());
        let file = identity(&src.metadata().unwrap());
        assert!(perform("another instruction").is_err());
        assert!(edit(&root, "foreign", &file).is_err());
        assert!(edit(&root, &allocation, "stale").is_err());
        assert_eq!(fs::read(&src).unwrap(), BEFORE.as_bytes());
        edit(&root, &allocation, &file).unwrap();
        assert!(edit(&root, &allocation, &file).is_err());
        assert_eq!(
            fs::read_to_string(src).unwrap(),
            BEFORE.replacen("\"Hello\"", "\"Hello, crew!\"", 1)
        );
    }

    #[test]
    fn aliases_and_changed_baselines_are_held() {
        let private = tempfile::tempdir().unwrap();
        let root = private.path().canonicalize().unwrap().join("allocation");
        let src = root.join("work/src/main.rs");
        fs::create_dir_all(src.parent().unwrap()).unwrap();
        fs::set_permissions(&root, fs::Permissions::from_mode(0o700)).unwrap();
        let allocation = identity(&root.metadata().unwrap());
        let other = private.path().join("other");
        fs::write(&other, BEFORE).unwrap();
        let file = identity(&other.metadata().unwrap());
        std::os::unix::fs::symlink(&other, &src).unwrap();
        assert!(edit(&root, &allocation, &file).is_err());
        fs::rename(&src, private.path().join("alias")).unwrap();
        fs::hard_link(&other, &src).unwrap();
        assert!(edit(&root, &allocation, &file).is_err());
        fs::rename(&src, private.path().join("link")).unwrap();
        let drift = BEFORE.replacen("Hello", "Other", 1);
        fs::write(&src, &drift).unwrap();
        assert!(edit(&root, &allocation, &identity(&src.metadata().unwrap())).is_err());
        assert_eq!(fs::read_to_string(src).unwrap(), drift);
        assert_eq!(fs::read_to_string(other).unwrap(), BEFORE);
    }
}
