//! `marlotte build offer`: builds and signs Marlotte.app from this worktree as a preview build, hands it to this Mac's
//! app on the Preview channel, and publishes the same bytes to GitHub Releases. Every command it runs goes through a
//! [`Shell`], so tests pass their own and nothing is built or published.

use std::io;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};

use clap::Args;
use marlotte_delivery::{data_dir, offer_here, Channel, Manifest};
use serde::Serialize;

use crate::out;
use crate::{Ctx, Failure};

#[derive(Args)]
pub struct OfferArgs {
    /// Armada session ID. Defaults to the ID in the branch name armada/session-<id>.
    #[arg(long, alias = "job", value_name = "ID")]
    session: Option<String>,
    /// The short name the person reads for it, 1 to 4 words. Required.
    #[arg(long, value_name = "SHORT")]
    name: Option<String>,
    /// The full title, shown only under Build details. Defaults to the last commit's subject.
    #[arg(long, value_name = "TEXT")]
    title: Option<String>,
    /// Build it and hand it to this Mac only; publish nothing.
    #[arg(long)]
    no_publish: bool,
}

/// A program, its arguments and extra environment, run from `dir`.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Cmd {
    pub program: String,
    pub args: Vec<String>,
    pub env: Vec<(String, String)>,
    pub dir: PathBuf,
}

impl Cmd {
    fn new(program: impl Into<String>, args: &[&str], dir: &Path) -> Self {
        Self { program: program.into(), args: args.iter().map(ToString::to_string).collect(), env: Vec::new(), dir: dir.to_path_buf() }
    }

    fn env(mut self, env: &[(String, String)]) -> Self {
        self.env = env.to_vec();
        self
    }
}

/// The commands an offer runs. `System` runs them; tests pass their own.
pub trait Shell {
    /// Runs `cmd` to the end and returns its stdout, trimmed. The error says why it failed.
    fn output(&self, cmd: &Cmd) -> Result<String, String>;
    /// Runs `cmd` with all its output on stderr, so the person sees it work and stdout stays the result's.
    fn stream(&self, cmd: &Cmd) -> Result<(), String>;
}

/// Runs each command for real.
pub struct System;

impl System {
    fn command(cmd: &Cmd) -> Command {
        let mut command = Command::new(&cmd.program);
        command.args(&cmd.args).envs(cmd.env.iter().map(|(key, value)| (key, value))).current_dir(&cmd.dir);
        command
    }
}

impl Shell for System {
    fn output(&self, cmd: &Cmd) -> Result<String, String> {
        let output = Self::command(cmd).stderr(Stdio::piped()).output().map_err(|e| not_run(cmd, &e))?;
        if !output.status.success() {
            let stderr = String::from_utf8_lossy(&output.stderr).trim().to_owned();
            return Err(if stderr.is_empty() { format!("{} failed with {}", cmd.program, output.status) } else { stderr });
        }
        Ok(String::from_utf8_lossy(&output.stdout).trim().to_owned())
    }

    fn stream(&self, cmd: &Cmd) -> Result<(), String> {
        let status = Self::command(cmd).stdout(Stdio::from(io::stderr())).status().map_err(|e| not_run(cmd, &e))?;
        if status.success() { Ok(()) } else { Err(format!("{} failed with {status}", cmd.program)) }
    }
}

fn not_run(cmd: &Cmd, e: &io::Error) -> String {
    format!("{} could not run: {}", cmd.program, crate::reason(e))
}

/// What an offer made, for the person and under `--json`.
#[derive(Debug, Serialize)]
pub struct Offered {
    pub build: String,
    #[serde(rename = "job")]
    pub session: String,
    pub name: String,
    pub title: String,
    pub commit: String,
    pub zip: String,
    pub size: u64,
    pub sha256: String,
    /// The offer's folder on this Mac.
    pub offer: String,
    pub published: bool,
}

/// `{"ok":true,"result":…}`, as an Engine reply is shaped.
#[derive(Serialize)]
struct Done<'a> {
    ok: bool,
    result: &'a Offered,
}

pub async fn offer(ctx: &Ctx, args: OfferArgs) -> Result<(), Failure> {
    let data = data_dir().ok_or_else(|| Failure::NoHome("There is no home folder, so there is no app on this Mac to hand the build to.".into()))?;
    let here = std::env::current_dir().map_err(|e| Failure::Usage(format!("The current folder can't be read: {}.", crate::reason(&e))))?;
    let offered = make_offer(&System, &here, &data, args, &mut |line| eprintln!("{line}"))?;
    if ctx.json {
        out::line(&serde_json::to_string(&Done { ok: true, result: &offered }).unwrap_or_default());
        return Ok(());
    }
    let style = ctx.style;
    let published = if offered.published { format!("yes, as {}", release_title(&offered.name)) } else { "no, --no-publish".to_owned() };
    out::line(&format!("Offered {} to this Mac's app as a preview build.", offered.build));
    out::line("");
    out::line(&style.field("Name", &offered.name));
    out::line(&style.field("Armada session", &offered.session));
    out::line(&style.field("Title", &offered.title));
    out::line(&style.field("Commit", &offered.commit));
    out::line(&style.field("Zip", &format!("{}, {}", offered.zip, out::bytes(offered.size))));
    out::line(&style.field("sha256", &offered.sha256));
    out::line(&style.field("Offer", &offered.offer));
    out::line(&style.field("Published", &published));
    Ok(())
}

/// The whole offer, from the worktree at `here`, handing the build to the app whose data is `data`. `say` gets each
/// step as it starts.
pub fn make_offer(shell: &dyn Shell, here: &Path, data: &Path, args: OfferArgs, say: &mut dyn FnMut(&str)) -> Result<Offered, Failure> {
    let git = |args: &[&str]| shell.output(&Cmd::new("git", args, here));
    let root = PathBuf::from(git(&["rev-parse", "--show-toplevel"]).map_err(|_| Failure::Usage(format!("{} isn't in a git worktree.", here.display())))?);
    let commit = git(&["rev-parse", "HEAD"]).map_err(failed("The commit could not be read"))?;
    let session = match args.session {
        Some(session) => session,
        None => {
            let branch = git(&["rev-parse", "--abbrev-ref", "HEAD"]).map_err(failed("The branch could not be read"))?;
            session_from_branch(&branch).ok_or_else(|| {
                Failure::Usage(format!("The branch {branch} doesn't name an Armada session, as armada/session-<id> does. Name one: marlotte build offer --session <id>"))
            })?
        }
    };
    if !is_session_id(&session) {
        return Err(Failure::Usage("--session must be an Armada session ID, such as b800fea2.".into()));
    }
    let name = short_name(args.name.as_deref())?;
    let title = match args.title {
        Some(title) => title,
        None => git(&["log", "-1", "--format=%s"]).map_err(failed("The last commit's subject could not be read"))?,
    };
    let title = title.trim().to_owned();
    if title.is_empty() {
        return Err(Failure::Usage("--title can't be empty.".into()));
    }
    let build = preview_tag(&session, &commit);
    let short = &commit[..commit.len().min(7)];
    let publish = !args.no_publish;
    if publish {
        let on_origin = git(&["branch", "-r", "--contains", &commit, "--list", "origin/*"]).map_err(failed("The branches on origin could not be read"))?;
        if on_origin.is_empty() {
            return Err(Failure::Usage(format!(
                "Commit {short} isn't on origin yet, so GitHub can't make a release of it. Push it first: git push origin HEAD"
            )));
        }
    }
    // Untracked files count: the build would include them, and the commit would not.
    if !git(&["status", "--porcelain"]).map_err(failed("The worktree's changes could not be read"))?.is_empty() {
        return Err(Failure::Usage(
            "This worktree has uncommitted changes, so the build would not match its commit. Commit or stash them first.".into(),
        ));
    }

    let env = vec![
        ("MARLOTTE_BUILD".to_owned(), build.clone()),
        ("MARLOTTE_CHANNEL".to_owned(), Channel::Preview.name().to_owned()),
        ("MARLOTTE_COMMIT".to_owned(), commit.clone()),
    ];
    say(&format!("Building {build} from {short}."));
    let cargo = Cmd::new("cargo", &["build", "--release", "-p", "marlotte-app", "-p", "marlotte-engined", "-p", "marlotte-cli"], &root).env(&env);
    shell.stream(&cargo).map_err(failed("The build failed"))?;
    let target = target_dir(shell, &root)?;
    let dist = target.join("offer");
    say("Bundling and signing Marlotte.app.");
    let binary = target.join("release/marlotte-app");
    let bundle = Cmd::new(root.join("scripts/bundle-app").display().to_string(), &[&binary.display().to_string(), &dist.display().to_string()], &root).env(&env);
    shell.stream(&bundle).map_err(failed("Bundling failed"))?;

    let manifest_path = dist.join("manifest.json");
    let written = std::fs::read(&manifest_path).map_err(|e| Failure::Failed(format!("{} can't be read: {}.", manifest_path.display(), crate::reason(&e))))?;
    let mut manifest: Manifest =
        serde_json::from_slice(&written).map_err(|e| Failure::Failed(format!("{} is not a manifest: {e}.", manifest_path.display())))?;
    manifest.session = Some(session.clone());
    manifest.session_title = Some(title.clone());
    manifest.name = Some(name.clone());
    let json = serde_json::to_vec_pretty(&manifest).unwrap_or_default();
    std::fs::write(&manifest_path, json).map_err(|e| Failure::Failed(format!("{} can't be written: {}.", manifest_path.display(), crate::reason(&e))))?;

    say("Handing it to this Mac's app.");
    let offered = offer_here(data, &dist, &manifest).map_err(|e| Failure::Failed(format!("The build could not be handed to this Mac's app: {e}.")))?;
    if publish {
        say("Publishing it to GitHub Releases as a prerelease.");
        let zip = dist.join(&manifest.zip).display().to_string();
        let notes = format!("{title}\n\nPreview build for Armada session {session}, built from {commit}.");
        let release = release_title(&name);
        let gh = Cmd::new(
            "gh",
            &["release", "create", &build, "--prerelease", "--target", &commit, "--title", &release, "--notes", &notes, &zip, &format!("{zip}.sha256"), &manifest_path.display().to_string()],
            &root,
        );
        shell.stream(&gh).map_err(failed("Publishing failed"))?;
    }
    Ok(Offered {
        build,
        session,
        name,
        title,
        commit,
        zip: manifest.zip,
        size: manifest.size,
        sha256: manifest.sha256,
        offer: offered.display().to_string(),
        published: publish,
    })
}

/// A step that failed, as `What failed: why`.
fn failed(what: &'static str) -> impl Fn(String) -> Failure {
    move |cause| Failure::Failed(format!("{what}: {cause}"))
}

/// Where cargo builds this workspace, as `cargo metadata` says.
fn target_dir(shell: &dyn Shell, root: &Path) -> Result<PathBuf, Failure> {
    let metadata = shell
        .output(&Cmd::new("cargo", &["metadata", "--format-version", "1", "--no-deps"], root))
        .map_err(|cause| Failure::Failed(format!("cargo metadata failed: {cause}")))?;
    serde_json::from_str::<serde_json::Value>(&metadata)
        .ok()
        .and_then(|metadata| metadata.get("target_directory")?.as_str().map(PathBuf::from))
        .ok_or_else(|| Failure::Failed("cargo metadata named no target directory.".into()))
}

/// The Armada session ID in a branch named `armada/session-<id>`.
pub fn session_from_branch(branch: &str) -> Option<String> {
    branch.strip_prefix("armada/session-").filter(|id| !id.is_empty()).map(ToOwned::to_owned)
}

/// Letters, digits and dashes, with no dash in its first eight characters, which go into the tag.
fn is_session_id(session: &str) -> bool {
    !session.is_empty() && session.chars().all(|c| c.is_ascii_alphanumeric() || c == '-') && session.chars().take(8).all(|c| c.is_ascii_alphanumeric())
}

/// A preview's short name, which the person reads: 1 to 4 words, with its spacing tidied.
fn short_name(name: Option<&str>) -> Result<String, Failure> {
    let words: Vec<&str> = name.unwrap_or_default().split_whitespace().collect();
    match words.len() {
        0 => Err(Failure::Usage("A preview needs a short name of 1 to 4 words: marlotte build offer --name <short>".into())),
        1..=4 => Ok(words.join(" ")),
        n => Err(Failure::Usage(format!("--name is {n} words, and a preview's name is 1 to 4; put the rest in --title."))),
    }
}

/// A preview's release tag: `preview-<session's first 8>-<sha7>`.
pub fn preview_tag(session: &str, commit: &str) -> String {
    let session: String = session.chars().take(8).collect();
    let short: String = commit.chars().take(7).collect();
    format!("preview-{session}-{short}")
}

/// A preview's release title: `Preview build: <name>`.
pub fn release_title(name: &str) -> String {
    format!("Preview build: {name}")
}

#[cfg(test)]
mod tests {
    use std::cell::RefCell;
    use std::fs;

    use marlotte_delivery::{offers_dir, BUNDLE_ID, SIGNER_SHA1};

    use super::*;

    const COMMIT: &str = "1b20889c0ffee0ddba11fee1dead0b0e5ca1ab1e";

    /// A worktree whose git answers as told, and whose bundle-app writes a stand-in zip and manifest.
    struct Fake {
        root: PathBuf,
        branch: String,
        on_origin: String,
        status: String,
        ran: RefCell<Vec<Cmd>>,
    }

    impl Fake {
        fn new(root: &Path) -> Self {
            Self { root: root.to_path_buf(), branch: "armada/session-b800fea2".into(), on_origin: "  origin/main".into(), status: String::new(), ran: RefCell::new(Vec::new()) }
        }

        fn programs(&self) -> Vec<String> {
            self.ran.borrow().iter().map(|cmd| format!("{} {}", Path::new(&cmd.program).file_name().unwrap().to_string_lossy(), cmd.args.first().cloned().unwrap_or_default())).collect()
        }

        fn ran(&self, program: &str) -> Option<Cmd> {
            self.ran.borrow().iter().find(|cmd| cmd.program.ends_with(program)).cloned()
        }
    }

    impl Shell for Fake {
        fn output(&self, cmd: &Cmd) -> Result<String, String> {
            self.ran.borrow_mut().push(cmd.clone());
            let args: Vec<&str> = cmd.args.iter().map(String::as_str).collect();
            Ok(match (cmd.program.as_str(), args.as_slice()) {
                ("git", ["rev-parse", "--show-toplevel"]) => self.root.display().to_string(),
                ("git", ["rev-parse", "HEAD"]) => COMMIT.into(),
                ("git", ["rev-parse", "--abbrev-ref", "HEAD"]) => self.branch.clone(),
                ("git", ["log", "-1", "--format=%s"]) => "marlotte-cli: offer preview builds".into(),
                ("git", ["branch", "-r", "--contains", ..]) => self.on_origin.clone(),
                ("git", ["status", "--porcelain"]) => self.status.clone(),
                ("cargo", ["metadata", ..]) => serde_json::json!({ "target_directory": self.root.join("target") }).to_string(),
                other => return Err(format!("unexpected {other:?}")),
            })
        }

        fn stream(&self, cmd: &Cmd) -> Result<(), String> {
            self.ran.borrow_mut().push(cmd.clone());
            if cmd.program.ends_with("scripts/bundle-app") {
                let build = &cmd.env.iter().find(|(key, _)| key == "MARLOTTE_BUILD").unwrap().1;
                let dist = PathBuf::from(&cmd.args[1]);
                fs::create_dir_all(&dist).unwrap();
                let zip = format!("Marlotte-{build}.zip");
                fs::write(dist.join(&zip), b"zip").unwrap();
                let manifest = serde_json::json!({
                    "schema": 1, "build": build, "channels": ["preview"], "commit": COMMIT, "built_at": "2026-12-10T22:02:50Z",
                    "zip": zip, "sha256": "0".repeat(64), "size": 3, "bundle_id": BUNDLE_ID, "signer_sha1": SIGNER_SHA1,
                });
                fs::write(dist.join("manifest.json"), manifest.to_string()).unwrap();
            }
            Ok(())
        }
    }

    fn args(session: Option<&str>, title: Option<&str>, no_publish: bool) -> OfferArgs {
        OfferArgs { session: session.map(Into::into), name: Some("Update picker".into()), title: title.map(Into::into), no_publish }
    }

    fn offered(result: Result<Offered, Failure>) -> Offered {
        match result {
            Ok(offered) => offered,
            Err(Failure::Usage(message) | Failure::Failed(message)) => panic!("expected an offer, got: {message}"),
            Err(_) => panic!("expected an offer, got another failure"),
        }
    }

    fn usage(result: Result<Offered, Failure>) -> String {
        match result {
            Err(Failure::Usage(message)) => message,
            Err(_) => panic!("expected a usage failure, got another failure"),
            Ok(offered) => panic!("expected a usage failure, got {offered:?}"),
        }
    }

    #[test]
    fn the_tag_and_title_are_formed_from_the_session_and_commit() {
        assert_eq!(preview_tag("b800fea2-5e19-42b4-bffa-cd43982e3c57", COMMIT), "preview-b800fea2-1b20889");
        assert_eq!(preview_tag("b800", COMMIT), "preview-b800-1b20889");
        assert_eq!(release_title("Update picker"), "Preview build: Update picker");
        assert!(is_session_id("b800fea2-5e19"));
        assert!(!is_session_id("b800-fea2"), "a dash in the first eight would break the tag");
        assert!(!is_session_id("../etc"));
        assert!(!is_session_id(""));
    }

    #[test]
    fn the_session_comes_from_an_armada_session_branch() {
        assert_eq!(session_from_branch("armada/session-b800fea2").as_deref(), Some("b800fea2"));
        assert_eq!(session_from_branch("armada/session-"), None);
        assert_eq!(session_from_branch("main"), None);
        assert_eq!(session_from_branch("HEAD"), None);
    }

    #[test]
    fn an_offer_with_no_publish_builds_bundles_and_hands_it_to_this_mac_only() {
        let dir = tempfile::tempdir().unwrap();
        let data = dir.path().join("data");
        let shell = Fake::new(dir.path());
        let mut said = Vec::new();
        let offered = offered(make_offer(&shell, dir.path(), &data, args(None, None, true), &mut |line| said.push(line.to_owned())));

        assert_eq!((offered.session.as_str(), offered.build.as_str()), ("b800fea2", "preview-b800fea2-1b20889"));
        assert_eq!(offered.name, "Update picker");
        assert_eq!(offered.title, "marlotte-cli: offer preview builds");
        assert!(!offered.published);
        assert!(shell.ran("gh").is_none(), "nothing is published");
        assert!(!shell.programs().iter().any(|p| p == "git branch"), "no push check without publishing");
        let cargo = shell.ran.borrow().iter().find(|cmd| cmd.args.first().is_some_and(|a| a == "build")).cloned().unwrap();
        assert_eq!(cargo.args, ["build", "--release", "-p", "marlotte-app", "-p", "marlotte-engined", "-p", "marlotte-cli"]);
        assert_eq!(
            cargo.env,
            [
                ("MARLOTTE_BUILD".to_owned(), "preview-b800fea2-1b20889".to_owned()),
                ("MARLOTTE_CHANNEL".to_owned(), "preview".to_owned()),
                ("MARLOTTE_COMMIT".to_owned(), COMMIT.to_owned()),
            ]
        );
        assert_eq!(shell.ran("scripts/bundle-app").unwrap().env, cargo.env, "the bundle names the build the binary was stamped with");

        let offer = offers_dir(&data).join("preview-b800fea2-1b20889");
        assert_eq!(PathBuf::from(&offered.offer), offer);
        let manifest: Manifest = serde_json::from_slice(&fs::read(offer.join("manifest.json")).unwrap()).unwrap();
        assert_eq!(manifest.session.as_deref(), Some("b800fea2"));
        assert_eq!(manifest.session_title.as_deref(), Some("marlotte-cli: offer preview builds"));
        assert_eq!(manifest.name.as_deref(), Some("Update picker"));
        assert_eq!(fs::read(offer.join("Marlotte-preview-b800fea2-1b20889.zip")).unwrap(), b"zip");
        assert_eq!(said.first().map(String::as_str), Some("Building preview-b800fea2-1b20889 from 1b20889."));
    }

    #[test]
    fn an_offer_publishes_the_same_bytes_as_a_prerelease_at_the_commit() {
        let dir = tempfile::tempdir().unwrap();
        let shell = Fake::new(dir.path());
        let offered = offered(make_offer(&shell, dir.path(), &dir.path().join("data"), args(Some("b800fea2-5e19"), Some("Preview builds from a worktree"), false), &mut |_| {}));
        assert!(offered.published);
        assert_eq!(offered.session, "b800fea2-5e19");
        let dist = dir.path().join("target/offer");
        let zip = dist.join("Marlotte-preview-b800fea2-1b20889.zip").display().to_string();
        let gh = shell.ran("gh").unwrap();
        assert_eq!(
            gh.args,
            [
                "release",
                "create",
                "preview-b800fea2-1b20889",
                "--prerelease",
                "--target",
                COMMIT,
                "--title",
                "Preview build: Update picker",
                "--notes",
                &format!("Preview builds from a worktree\n\nPreview build for Armada session b800fea2-5e19, built from {COMMIT}."),
                &zip,
                &format!("{zip}.sha256"),
                &dist.join("manifest.json").display().to_string(),
            ]
        );
        let published: Manifest = serde_json::from_slice(&fs::read(dist.join("manifest.json")).unwrap()).unwrap();
        assert_eq!(published.session_title.as_deref(), Some("Preview builds from a worktree"), "the published manifest carries the source session too");
        assert_eq!(published.name.as_deref(), Some("Update picker"));
    }

    #[test]
    fn a_commit_not_on_origin_is_refused_before_anything_is_built() {
        let dir = tempfile::tempdir().unwrap();
        let mut shell = Fake::new(dir.path());
        shell.on_origin = String::new();
        let message = usage(make_offer(&shell, dir.path(), &dir.path().join("data"), args(None, None, false), &mut |_| {}));
        assert_eq!(message, "Commit 1b20889 isn't on origin yet, so GitHub can't make a release of it. Push it first: git push origin HEAD");
        assert!(shell.ran("scripts/bundle-app").is_none() && !shell.programs().iter().any(|p| p == "cargo build"), "{:?}", shell.programs());
    }

    #[test]
    fn a_worktree_with_uncommitted_changes_is_refused_before_anything_is_built() {
        let dir = tempfile::tempdir().unwrap();
        // Modified, staged and untracked files all count.
        for status in [" M crates/marlotte-cli/src/build.rs", "A  notes.md", "?? scratch.txt"] {
            let mut shell = Fake::new(dir.path());
            shell.status = status.into();
            for no_publish in [true, false] {
                let message = usage(make_offer(&shell, dir.path(), &dir.path().join("data"), args(None, None, no_publish), &mut |_| {}));
                assert_eq!(
                    message,
                    "This worktree has uncommitted changes, so the build would not match its commit. Commit or stash them first."
                );
            }
            assert!(shell.ran("scripts/bundle-app").is_none() && !shell.programs().iter().any(|p| p == "cargo build"), "{:?}", shell.programs());
        }
    }

    #[test]
    fn a_branch_that_names_no_session_is_refused_without_session() {
        let dir = tempfile::tempdir().unwrap();
        let mut shell = Fake::new(dir.path());
        shell.branch = "main".into();
        let message = usage(make_offer(&shell, dir.path(), &dir.path().join("data"), args(None, None, true), &mut |_| {}));
        assert_eq!(message, "The branch main doesn't name an Armada session, as armada/session-<id> does. Name one: marlotte build offer --session <id>");
        assert!(!shell.programs().iter().any(|p| p == "cargo build"));

        let named = offered(make_offer(&shell, dir.path(), &dir.path().join("data"), args(Some("feedface"), None, true), &mut |_| {}));
        assert_eq!(named.build, "preview-feedface-1b20889");
    }

    #[test]
    fn a_preview_is_named_in_1_to_4_words_before_anything_is_built() {
        let dir = tempfile::tempdir().unwrap();
        let data = dir.path().join("data");
        let offer = |name: Option<&str>, no_publish: bool| {
            let shell = Fake::new(dir.path());
            let result = make_offer(&shell, dir.path(), &data, OfferArgs { name: name.map(Into::into), ..args(None, None, no_publish) }, &mut |_| {});
            assert!(result.is_ok() || !shell.programs().iter().any(|p| p == "cargo build"), "a refused name builds nothing");
            result
        };

        let missing = "A preview needs a short name of 1 to 4 words: marlotte build offer --name <short>";
        assert_eq!(usage(offer(None, true)), missing, "handing over needs a name");
        assert_eq!(usage(offer(None, false)), missing, "publishing needs a name");
        assert_eq!(usage(offer(Some("   "), true)), missing);
        assert_eq!(usage(offer(Some("Preview builds from a worktree"), true)), "--name is 5 words, and a preview's name is 1 to 4; put the rest in --title.");
        assert_eq!(offered(offer(Some("Picker"), true)).name, "Picker");
        assert_eq!(offered(offer(Some("  Update   picker  fixes now "), true)).name, "Update picker fixes now");
    }
}
