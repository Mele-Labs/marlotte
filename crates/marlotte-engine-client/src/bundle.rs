//! Which `marlotte-fleetd` may run on this Mac's own Engine home, and which build a binary is: the installed app bundle's
//! layout, as `scripts/bundle-app` makes it.

use std::fs::File;
use std::io::{self, Read};
use std::path::{Path, PathBuf};

use marlotte_engine_api::{EngineBuild, EngineStatus};
use sha2::{Digest, Sha256};

/// The app bundle's name; the CLI link and the updater expect it too.
const APP: &str = "Marlotte.app";
/// The bundle's build record, beside `Contents/MacOS`.
const BUILD_JSON: &str = "Contents/Resources/build.json";

/// The `Marlotte.app` that `fleetd` is really in, as `Marlotte.app/Contents/MacOS/<fleetd>` with the bundle's
/// `Contents/Resources/build.json`. `None` for a binary anywhere else, such as one `cargo build` made.
pub fn installed_app(fleetd: &Path) -> Option<PathBuf> {
    let fleetd = fleetd.canonicalize().ok()?;
    let macos = fleetd.parent()?;
    let contents = macos.parent()?;
    let app = contents.parent()?;
    let in_bundle = macos.file_name()? == "MacOS" && contents.file_name()? == "Contents" && app.file_name()? == APP;
    (in_bundle && app.join(BUILD_JSON).is_file()).then(|| app.to_owned())
}

/// The build `fleetd` came from: its bundle's `build.json`, else `commit` (the one it was compiled at, when known) with
/// build and channel `dev`.
pub fn build_of(fleetd: &Path, commit: Option<&str>) -> EngineBuild {
    let recorded = installed_app(fleetd).and_then(|app| {
        let json: serde_json::Value = serde_json::from_slice(&std::fs::read(app.join(BUILD_JSON)).ok()?).ok()?;
        let field = |name: &str| json.get(name).and_then(serde_json::Value::as_str).filter(|v| !v.is_empty()).map(str::to_owned);
        Some(EngineBuild {
            build: field("build")?,
            channel: field("channel")?,
            commit: field("commit")?,
        })
    });
    recorded.unwrap_or_else(|| EngineBuild {
        build: "dev".to_owned(),
        channel: "dev".to_owned(),
        commit: commit.filter(|commit| !commit.is_empty()).unwrap_or("dev").to_owned(),
    })
}

/// The sha256 of the file at `path`, in hex.
pub fn sha256_hex(path: &Path) -> io::Result<String> {
    let mut file = File::open(path)?;
    let mut hasher = Sha256::new();
    let mut buffer = [0u8; 64 * 1024];
    loop {
        let read = file.read(&mut buffer)?;
        if read == 0 {
            break;
        }
        hasher.update(&buffer[..read]);
    }
    Ok(hasher.finalize().iter().map(|byte| format!("{byte:02x}")).collect())
}

/// A sentence saying the running Engine is not the build `fleetd` is, or `None` when they match or either is unknown,
/// such as an Engine older than `fleetd_sha256`. A client shows it and carries on: a mismatch never refuses a call.
pub fn build_mismatch(status: &EngineStatus, fleetd: &Path) -> Option<String> {
    let running = status.fleetd_sha256.as_deref()?;
    let expected = sha256_hex(fleetd).ok()?;
    (running != expected).then(|| {
        format!(
            "The running Engine is not {}: its marlotte-fleetd has sha256 {}, this one {}.",
            fleetd.display(),
            short(running),
            short(&expected)
        )
    })
}

fn short(sha: &str) -> &str {
    sha.get(..12).unwrap_or(sha)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    /// `Marlotte.app` in `dir` with `marlotte-fleetd`, and `build.json` when given.
    fn bundle(dir: &Path, name: &str, build_json: Option<&str>) -> PathBuf {
        let app = dir.join(name);
        fs::create_dir_all(app.join("Contents/MacOS")).unwrap();
        fs::create_dir_all(app.join("Contents/Resources")).unwrap();
        fs::write(app.join("Contents/MacOS/marlotte-fleetd"), "fleetd").unwrap();
        if let Some(json) = build_json {
            fs::write(app.join(BUILD_JSON), json).unwrap();
        }
        app.join("Contents/MacOS/marlotte-fleetd")
    }

    #[test]
    fn only_a_fleetd_inside_an_installed_marlotte_app_is_in_a_bundle() {
        let dir = tempfile::tempdir().unwrap();
        let json = r#"{"build":"142","channel":"nightly","commit":"abcdef0","built_at":"2026-12-16T00:00:00Z"}"#;
        let installed = bundle(dir.path(), "Marlotte.app", Some(json));
        assert_eq!(installed_app(&installed), Some(dir.path().join("Marlotte.app").canonicalize().unwrap()));

        let no_record = bundle(&dir.path().join("a"), "Marlotte.app", None);
        let other_name = bundle(dir.path(), "Other.app", Some(json));
        let loose = dir.path().join("target/debug/marlotte-fleetd");
        fs::create_dir_all(loose.parent().unwrap()).unwrap();
        fs::write(&loose, "fleetd").unwrap();
        for outside in [&no_record, &other_name, &loose, &dir.path().join("missing")] {
            assert_eq!(installed_app(outside), None, "{}", outside.display());
        }

        // A link into the bundle counts as the bundle's own binary, as `find_engined` follows it.
        let link = dir.path().join("fleetd-link");
        std::os::unix::fs::symlink(&installed, &link).unwrap();
        assert!(installed_app(&link).is_some());
    }

    #[test]
    fn a_bundles_build_comes_from_build_json_and_a_loose_binary_is_dev() {
        let dir = tempfile::tempdir().unwrap();
        let json = r#"{"build":"142","channel":"nightly","commit":"abcdef0","built_at":"x"}"#;
        let installed = bundle(dir.path(), "Marlotte.app", Some(json));
        let expected = EngineBuild { build: "142".into(), channel: "nightly".into(), commit: "abcdef0".into() };
        assert_eq!(build_of(&installed, Some("ignored")), expected);

        let loose = dir.path().join("marlotte-fleetd");
        fs::write(&loose, "fleetd").unwrap();
        let dev = |commit: &str| EngineBuild { build: "dev".into(), channel: "dev".into(), commit: commit.into() };
        assert_eq!(build_of(&loose, Some("1234567")), dev("1234567"));
        assert_eq!(build_of(&loose, None), dev("dev"));
        assert_eq!(build_of(&loose, Some("")), dev("dev"));
    }

    #[test]
    fn the_sha256_of_a_file_is_its_hex_digest() {
        let dir = tempfile::tempdir().unwrap();
        let file = dir.path().join("f");
        fs::write(&file, "abc").unwrap();
        assert_eq!(sha256_hex(&file).unwrap(), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
    }

    #[test]
    fn a_build_mismatch_is_a_sentence_only_when_both_shas_are_known_and_differ() {
        let dir = tempfile::tempdir().unwrap();
        let fleetd = dir.path().join("marlotte-fleetd");
        fs::write(&fleetd, "abc").unwrap();
        let status = |sha: Option<&str>| {
            serde_json::from_value::<EngineStatus>(serde_json::json!({
                "version": "0.1.0", "home": "/tmp/mv2-a/h", "pid": 7, "uptime_ms": 1,
                "reports": {"latest": null, "count": 0}, "attachment_bytes": 0, "database_bytes": 0,
                "cursor": serde_json::to_value(marlotte_engine_api::Cursor::default()).unwrap(),
                "fleetd_sha256": sha,
            }))
            .unwrap()
        };
        let same = "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad";
        assert_eq!(build_mismatch(&status(Some(same)), &fleetd), None);
        assert_eq!(build_mismatch(&status(None), &fleetd), None, "an older Engine does not say");
        assert_eq!(build_mismatch(&status(Some("00")), &dir.path().join("missing")), None, "nothing to compare");
        let mismatch = build_mismatch(&status(Some("0123456789abcdef")), &fleetd).unwrap();
        assert!(mismatch.contains("sha256 0123456789ab, this one ba7816bf8f01."), "{mismatch}");
    }
}
