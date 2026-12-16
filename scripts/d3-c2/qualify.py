"""Run under scripts/heavy in the owning engineering worktree, never in the specimen."""
import json
import os
from pathlib import Path
import shutil
import signal
import subprocess as sp
import sys
import time

from inputs import check, digest, verify
from slot import BASE, REPO, HELPERS, PROBE, RUST, WORDS, Slot, identity, save

APP = "Marlotte Development"
CARGO = ["--frozen", "-j2", "-p", "marlotte-engined", "--example", HELPERS[0]]
BUILD = ["cargo", "build", *CARGO, "--example", HELPERS[1], "--message-format=json"]
TEST = ["cargo", "test", *CARGO, "c2_limit", "--", "--test-threads=1", "--nocapture"]
RUST_TEST = """
#[test]
fn c2_limit() {
    assert_eq!(TURNS, 11);
    eprintln!("entered c2_limit");
    std::thread::sleep(Duration::from_millis(500));
}
"""
# This probe exists solely in the private candidate, gated by the hidden offline profile.
READY = """else if (!codex && root.endsWith('/preview')) {
      const fs = require('node:fs')
      const capture = async () => {
        if (!chat.read()?.access) return setTimeout(capture, 100)
        const label = await e.sender.executeJavaScript(
          "document.querySelector('nav [data-word=home]').textContent")
        const picture = await e.sender.capturePage()
        fs.writeFileSync(join(root, 'capture.png'), picture.toPNG(), {flag:'wx'})
        fs.writeFileSync(join(root, 'ready.json'), JSON.stringify({
          label, pin: require('./package.json').pin, engine: chat.read().complete,
          hidden: !win.isVisible() && !win.isFocused(), size: picture.getSize()
        }), {flag:'wx'})
        await close([...views], true)
      }
      setTimeout(capture, 450)
    } else win.rendered = true"""


def replace(s, file, old, new):
    path = s.work / file
    text = path.read_text()
    check(text.count(old) == 1, file)
    path.write_text(text.replace(old, new))


def compile_pair(s, name):
    raw = s.run(name, BUILD, 300)
    if name == "cold":
        check(s.events[-1]["active_samples"], "no live Cargo sample")
    artifacts = [r for line in raw.read_bytes().splitlines()
                 if (r := json.loads(line))["reason"] == "compiler-artifact"]
    pair = {r["target"]["name"]: digest(Path(r["executable"]))
            for r in artifacts if r.get("executable") and r["target"]["name"] in HELPERS}
    changed = [r["target"]["name"] for r in artifacts if not r["fresh"]]
    check(set(pair) == set(HELPERS), "helpers")
    save(s.e / (name + ".reuse"), dict(helpers=pair, built=changed, total=len(artifacts)))
    return pair, changed


def held(action):
    try:
        action()
    except (ValueError, FileNotFoundError):
        return
    raise RuntimeError("negative control admitted")


def recovery(s):
    # Existing Git is sufficient. Both diffs apply to the same exact enrolled commit in order.
    s.guard()
    files = [s.e / "index.patch", s.e / "work.patch"]

    def snapshot():
        return [s.git("diff", "--binary", "--full-index", *args) + "\n"
                for args in (["--cached"], [])]

    original = snapshot()
    for p, text in zip(files, original):
        p.write_text(text)
    hashes = list(map(digest, files))
    save(s.e / "checkpoint", dict(base=BASE, hashes=hashes))
    old = s.root / "displaced"
    s.work.rename(old)
    held(s.guard)
    s.git("init", "-q", "-b", "candidate", s.work, cwd=s.root)
    s.git("fetch", "-q", "--depth=1", "--no-tags", REPO, BASE)
    s.git("checkout", "-q", "-B", "candidate", "FETCH_HEAD")
    check(s.git("rev-parse", "HEAD") == BASE and hashes == list(map(digest, files)), "restore")
    s.git("apply", "--index", files[0])
    s.git("apply", files[1])
    held(s.guard)
    check(snapshot() == original and all(digest(s.work / f) == digest(old / f)
                                        for f in (RUST, WORDS)), "state")
    s.source_id = identity(s.work)
    s.guard()
    # External repair before compilation. Leave presentation unchanged until Rust is measured.
    replace(s, WORDS, "home: 'Preview,", "home: 'Home',")
    check(s.git("diff") == "" and s.git("diff", "--cached", "--name-only") == RUST, "index")
    save(s.e / "reattached", dict(identity=s.source_id, hashes=hashes))


def commit(s, subject):
    s.guard()
    s.git("add", RUST, PROBE, WORDS)
    s.git("-c", "user.name=Offline fixture", "-c", "user.email=fixture@example.invalid",
          "commit", "-qm", subject)
    check(not s.git("status", "--porcelain"), "dirty")


def validate(s, slot, pin, review=None):
    folder = s.root / slot
    app = folder / (APP + ".app")
    c = app / "Contents"
    meta = json.loads((folder / "manifest").read_bytes())
    check(meta["pin"] == pin == s.git("rev-parse", "HEAD") and meta["silent"]
          and meta["root"] == str(s.root / "preview") and meta["slot"] == slot
          and not s.git("status", "--porcelain"), "candidate")
    for key, path in [("asar", "Resources/app.asar"), ("binary", "MacOS/" + APP),
                      ("plist", "Info.plist")]:
        check(meta[key] == digest(c / path), key)
    for name in HELPERS:
        check(meta["helpers"][name] == digest(c / "Resources" / name), name)
    s.run(review or "verify-" + slot, ["/usr/bin/codesign", "--verify", "--deep", "--strict", app])
    return meta


def package(s, slot, cancel=False):
    verify(Path(s.env["STOCK_ZIP"]), s.tools, [s.seed / "npm"])
    check(not s.git("status", "--porcelain"), "dirty")
    args = ["node", "desktop/package.mjs", s.root, slot, "preview", "hidden"]
    s.run("package-" + slot, args, 300,
          (lambda rows: any(p == "ditto" for _, p in rows)) if cancel else None)
    if cancel:
        check(not (s.root / slot / "manifest").exists(), "cancelled package")
        return
    err = (s.e / ("package-" + slot + ".err")).read_text()
    check("Finished" in err and "Compiling " not in err, "unexpected Rust rebuild")
    return validate(s, slot, s.git("rev-parse", "HEAD"))


def loss(s):
    # Kill a command owner after durable intent and a partial write, before a receipt.
    path = s.e / "lost.pending"
    # An on-demand supervisor inherits this assignment's lease and dies after
    # editing. The outer qualification observer survives to reconcile the journal.
    script = """import json, os, sys, signal
from pathlib import Path
from slot import Slot, WORDS
s = Slot.__new__(Slot)
s.e, s.root, s.seed = map(Path, sys.argv[1:4])
s.work = s.root / "source"
s.owner, s.source_id = json.loads(sys.argv[4])
s.env = dict(os.environ)
s.begin("lost")
words = s.work / WORDS
old = words.read_text()
assert old.count("home: 'Home'") == 1
words.write_text(old.replace("home: 'Home'", "home: 'Preview"))
os.kill(os.getpid(), signal.SIGKILL)"""
    proc = sp.run([sys.executable, "-B", "-c", script, s.e, s.root, s.seed,
                   json.dumps([s.owner, s.source_id])], cwd=Path(__file__).resolve().parent,
                  pass_fds=(s.lease.fileno(),), env=s.env, timeout=10)
    check(proc.returncode == -signal.SIGKILL, "loss")
    held(lambda: s.begin("lost"))
    held(lambda: s.begin("another"))
    check("home: 'Preview," in (s.work / WORDS).read_text(), "partial")
    # No retry. Fixture owner explicitly retires only after reaping and reconciling effects.
    path.rename(s.e / "lost.unknown")
    held(lambda: s.begin("lost"))
    save(s.e / "loss", dict(exit=proc.returncode, blocked=True, replay=False))


def qualify(s):
    start = time.monotonic()
    s.prepare()
    save(s.e / "preparation", dict(elapsed_ms=round((time.monotonic()-start)*1000),
                                  allocated=s.space()))
    s.run("sampler", [sys.executable, "-B", Path(__file__).with_name("test_sampler.py").resolve()])
    s.run("guidance", ["scripts/check-guidance"])
    s.run("deps", ["scripts/check-engine-deps"])
    cold, built = compile_pair(s, "cold")
    warm, rebuilt = compile_pair(s, "warm")
    check(cold == warm and set(HELPERS) <= set(built) and not rebuilt, "cold/warm")
    held(lambda: s.begin("warm"))
    replace(s, RUST, "const TURNS: usize = 12;", "const TURNS: usize = 11;" + "\n" + RUST_TEST)
    s.run("cancel-build", BUILD, 300, lambda rows: any(p == "rustc" for _, p in rows))
    s.run("format", ["rustfmt", "--edition", "2021", "--check", RUST])
    rust, changed = compile_pair(s, "rust")
    check(changed == [HELPERS[0]] and rust[HELPERS[1]] == cold[HELPERS[1]]
          and rust[HELPERS[0]] != cold[HELPERS[0]], "Rust invalidation")
    s.git("add", RUST)
    loss(s)
    restore_start = time.monotonic()
    recovery(s)
    save(s.e / "restore-time", round(1000 * (time.monotonic()-restore_start)))
    s.run("test-build", ["cargo", "test", *CARGO, "--no-run"], 300)
    s.run("cancel-test", TEST, 60,
          lambda _: "entered c2_limit" in (s.e / "cancel-test.err").read_text())
    result = s.run("test", TEST).read_text()
    check("1 passed; 0 failed" in result and "c2_limit ... ok" in result, "focused test")
    # S5 joined controls use a fixed history and transcript, unlike enrolled desktop.
    desktop = s.env["RUSTFLAGS"]
    target = s.env["CARGO_TARGET_DIR"]
    try:
        s.env["RUSTFLAGS"] = "--cfg s5_offline --cfg s51_supervised"
        s.env["CARGO_TARGET_DIR"] = str(s.root / "controls")
        s.run("joined-peer", ["cargo", "build", *CARGO[:-1], HELPERS[1]], 300)
        s.run("joined-build", ["cargo", "test", *CARGO, "--no-run"], 300)
        joined = s.run("joined", ["cargo", "test", *CARGO, "run::joined::", "--",
                                  "--test-threads=1"]).read_text()
    finally:
        s.env["RUSTFLAGS"] = desktop
        s.env["CARGO_TARGET_DIR"] = target
    check("9 passed; 0 failed" in joined, "joined")
    replace(s, PROBE, "else win.rendered = true", READY)
    commit(s, "Exercise offline desktop limit and collect hidden preview evidence")
    extra = s.tools / "node_modules/unexpected.js"
    extra.write_text("/* incompatible */")
    held(lambda: verify(Path(s.env["STOCK_ZIP"]), s.tools, [s.seed / "npm"]))
    extra.unlink()
    compile_pair(s, "after-restore")
    package(s, "aborted", True)
    first = package(s, "initial")
    replace(s, WORDS, "home: 'Home'", "home: 'Preview home'")
    commit(s, "Distinguish the disposable preview in navigation")
    ui, changed = compile_pair(s, "presentation")
    check(ui == rust and not changed, "UI invalidation")
    preview = package(s, "candidate")
    again = package(s, "repeat")
    check(first["asar"] != preview["asar"] and first["helpers"] == preview["helpers"]
          == again["helpers"] and preview["pin"] == again["pin"], "package identity")
    start_hit = time.monotonic()
    envelope = digest(s.root / "candidate/manifest")
    save(s.e / "review", dict(tree=s.git("rev-parse", "HEAD^{tree}"), manifest=envelope))
    check(validate(s, "candidate", preview["pin"], "reuse") == preview and
          digest(s.root / "candidate/manifest") == envelope, "preview reuse")
    save(s.e / "reuse-time", round(1000 * (time.monotonic() - start_hit)))
    s.run("hidden", [s.root / "candidate" / (APP + ".app") / "Contents/MacOS" / APP], 30)
    capture = s.root / "preview"
    ready = json.loads((capture / "ready.json").read_bytes())
    check(ready["label"] == "Preview home" and ready["pin"] == preview["pin"]
          and ready["engine"] and ready["hidden"] and ready["size"]["width"] > 500, "render")
    shutil.copyfile(capture / "capture.png", s.e / "capture.png")
    s.git("bundle", "create", s.e / "candidate.bundle", BASE + "..candidate")
    s.git("bundle", "verify", s.e / "candidate.bundle")
    s.git("fetch", "-q", s.e / "candidate.bundle", "candidate", cwd=s.root / "displaced")
    check(s.git("rev-parse", "FETCH_HEAD", cwd=s.root / "displaced") == preview["pin"], "bundle")
    paths = s.git("diff", "--name-only", BASE).splitlines()
    check(set(paths) == {PROBE, RUST, WORDS}, "delta")
    save(s.e / "result", dict(baseline=BASE, candidate=preview["pin"],
         tree=s.git("rev-parse", "HEAD^{tree}"), changed=paths, checks=s.events,
         checkpoint=digest(s.e / "checkpoint"), bundle=digest(s.e / "candidate.bundle"),
         usage=s.space(), ready=ready,
         preview=dict(id="candidate", sha256=digest(s.root / "candidate/manifest"),
                      state="hidden verified", first=first, final=preview, repeated=again),
         elapsed_ms=round((time.monotonic()-start)*1000)))


if __name__ == "__main__":
    os.umask(0o077)
    qualify(Slot(Path(sys.argv[1]), Path(os.environ["D3_INPUTS"])))
