"""Private one-operation D3 host companion. Trusted local fixture only.

The enrolling host supplies a stable private slot outside the checkout. Never
pass renderer input here. The journal records observations, not Engine receipts.
"""
import fcntl
import hashlib
import io
import json
import os
from pathlib import Path
import re
import resource
import selectors
import select
import shutil
import signal
import stat
import subprocess as sp
import sys
import time
import zipfile

GIB = 1 << 30
RESERVE = 5 * GIB
LIMIT = GIB
SOURCE = "src/main.rs"
FILES = ["AGENTS.md", "Cargo.toml", SOURCE]
FIXTURE = Path(__file__).resolve().parent / "development_fixture"
KEYS = ("ship", "repository", "assignment", "environment", "baseline")
COMMANDS = ("inspect", "format", "build", "unit", "regression", "preview")
TOKEN = re.compile(r"[a-zA-Z0-9_-]{1,64}")
SHA = re.compile(r"[a-f0-9]{40}")
PATH = "/opt/homebrew/bin:/usr/bin:/bin:/usr/sbin:/sbin"


class Hold(Exception):
    pass


def require(ok, reason="identity"):
    if not ok:
        raise Hold(reason)


def sha(data):
    return hashlib.sha256(data).hexdigest()


def encoded(value):
    return json.dumps(value, sort_keys=True, separators=(",", ":"), allow_nan=False).encode()


def identity(path):
    st = path.lstat()
    require(st.st_uid == os.getuid() and not stat.S_ISLNK(st.st_mode))
    return [st.st_dev, st.st_ino]


def directory(path):
    require(path.is_absolute() and path.resolve(strict=True) == path and path.is_dir())
    return identity(path)


def read(path, maximum=65536):
    st = path.lstat()
    require(stat.S_ISREG(st.st_mode) and st.st_nlink == 1 and st.st_size <= maximum)
    identity(path)
    return path.read_bytes()


def flush(path):
    fd = os.open(path, os.O_RDONLY | os.O_DIRECTORY)
    try:
        os.fsync(fd)
    finally:
        os.close(fd)


def write(path, data):
    temp = path.with_name(path.name + ".pending")
    with temp.open("xb") as f:
        f.write(data)
        f.flush()
        os.fsync(f.fileno())
    os.replace(temp, path)
    flush(path.parent)


def allocated(root):
    total = 0
    device = identity(root)[0]
    for folder, dirs, files in os.walk(root, onerror=lambda e: require(False, "usage")):
        for name in dirs + files:
            p = Path(folder) / name
            require(identity(p)[0] == device, "mount")
            total += p.lstat().st_blocks * 512
    return total


def usage(root):
    return dict(allocated_bytes=allocated(root), free_bytes=shutil.disk_usage(root).free)


def capacity(root):
    u = usage(root)
    require(u["allocated_bytes"] < LIMIT and u["free_bytes"] >= RESERVE + LIMIT, "capacity")
    return u


def env(root):
    return dict(PATH=PATH, HOME=str(root / "home"), TMPDIR=str(root / "tmp"),
                GIT_CONFIG_NOSYSTEM="1", GIT_CONFIG_GLOBAL="/dev/null",
                GIT_TERMINAL_PROMPT="0", GIT_OPTIONAL_LOCKS="0",
                GIT_AUTHOR_NAME="D3", GIT_COMMITTER_NAME="D3",
                GIT_AUTHOR_EMAIL="d3@example.invalid", GIT_COMMITTER_EMAIL="d3@example.invalid",
                CARGO_NET_OFFLINE="true", CARGO_BUILD_JOBS="2", CARGO_INCREMENTAL="1", RUSTC_WRAPPER="",
                CARGO_HOME=str(root / "cargo"), RUST_TEST_THREADS="1", LC_ALL="C")


def git(root, cwd, *args, index=None, exact=False):
    e = env(root)
    if index:
        e["GIT_INDEX_FILE"] = str(index)
    data = sp.check_output(["/usr/bin/git", "-c", "core.hooksPath=/dev/null",
                            "-c", "core.fsmonitor=false", *args],
                           stdin=sp.DEVNULL, stderr=sp.DEVNULL, timeout=10,
                           env=e, cwd=cwd).decode("utf-8")
    return data if exact else data.strip()


def verify_files(work, *, checkout=False):
    # A reviewed whole-repository fixture, never a partial repository grant.
    directory(work)
    directory(work / "src")
    directory(work / ".git")
    names = {p.name for p in work.iterdir()}
    # Cargo products are not source. Never import them into a trusted build,
    # a source checkpoint or the preview. Leave them in the accounted checkout.
    if checkout and "target" in names:
        directory(work / "target")
        names.remove("target")
    require(names - {"Cargo.lock"} == {".git", "AGENTS.md", "Cargo.toml", "src"}, "scope")
    require([p.name for p in (work / "src").iterdir()] == ["main.rs"], "scope")
    files = FILES + (["Cargo.lock"] if "Cargo.lock" in names else [])
    for name in files:
        if name != SOURCE:
            require(read(work / name) == read(FIXTURE / name), "instructions-or-input")
    read(work / SOURCE, 16384)
    return sorted(files)


def checkout(root, source, commit):
    # No linked registration, shared index, alternates, hooks or source remotes.
    work = root / "work"
    require(not os.path.lexists(work), "occupied")
    git(root, root, "init", "-q", "-b", "candidate", "work")
    git(root, work, "fetch", "-q", "--no-tags", str(source), commit)
    git(root, work, "reset", "--hard", commit)  # freshly created empty index only
    verify_files(work)
    return directory(work)


def snapshot(root, s, op, save=False):
    work = root / "work"
    require(directory(work) == s["work"], "checkout-replaced")
    names = verify_files(work, checkout=True)
    def g(*args, **kw):
        return git(root, work, *args, **kw)
    head = g("rev-parse", "HEAD")
    g("merge-base", "--is-ancestor", s["baseline"], head)
    require(set(g("diff", "--name-only", s["baseline"], head).splitlines()) <= {SOURCE}, "scope")
    stage = g("write-tree")
    idx = root / "tmp" / ("index-" + op)
    try:
        g("read-tree", head, index=idx)
        g("add", "-f", "--", *names, index=idx)
        tree = g("write-tree", index=idx)
    finally:
        idx.unlink(missing_ok=True)
    for t in [stage, tree]:
        require(set(g("ls-tree", "-r", "--name-only", t).splitlines()) <= set(names), "index")
        require(set(g("diff", "--name-only", head, t).splitlines()) <= {SOURCE, "Cargo.lock"}, "scope")
        require(all(l.startswith("100644 blob ") for l in g("ls-tree", "-r", t).splitlines()), "mode")
    if save:
        # Two parent-linked commits preserve staged and unstaged versions independently.
        staged = g("commit-tree", stage, "-p", head, "-m", "staged " + op)
        cp = g("commit-tree", tree, "-p", staged, "-m", "work " + op)
        vault = root / "vault.git"
        require(directory(vault) == s["vault"])
        ref = "refs/heads/save-" + op
        g("push", "-q", str(vault), cp + ":" + ref)
        require(git(root, vault, "rev-parse", ref) == cp)
        git(root, vault, "fsck", "--connectivity-only", "--no-dangling", cp)
        s.update(tree=tree, checkpoint=cp, staged=stage, head=head)
    return tree, stage, head


def restore(root, s):
    vault = root / "vault.git"
    cp = s["checkpoint"]
    require(directory(vault) == s["vault"])
    git(root, vault, "fsck", "--full", "--no-dangling", cp)
    require(git(root, vault, "rev-parse", cp + "^{tree}") == s["tree"])
    s["work"] = checkout(root, vault, cp)
    work = root / "work"
    git(root, work, "reset", "--soft", s["head"])
    git(root, work, "read-tree", s["staged"])


def prepare(root, s, req):
    source = Path(req["source"])
    directory(source)
    require(not source.is_relative_to(root) and not root.is_relative_to(source))
    require(read(source / SOURCE) == read(FIXTURE / SOURCE), "fixture")
    names = verify_files(source)
    base = s["baseline"]
    require(git(root, source, "rev-parse", "HEAD") == base, "baseline")
    require(git(root, source, "ls-files").splitlines() == names, "source")
    require(not git(root, source, "status", "--porcelain"), "dirty-source")
    for name in ("home", "tmp", "cargo", "targets", "previews"):
        (root / name).mkdir()
    git(root, root, "init", "--bare", "-q", "vault.git")
    s["products"] = product_index(root)
    s.update(work=checkout(root, source, base), vault=directory(root / "vault.git"),
             targets=directory(root / "targets"), previews_root=directory(root / "previews"),
             files=[SOURCE], instructions=["AGENTS.md"], checks=list(COMMANDS))
    require(read(root / "work" / SOURCE) == read(FIXTURE / SOURCE))
    if "Cargo.lock" not in names:
        write(root / "work/Cargo.lock", read(FIXTURE / "Cargo.lock"))
    snapshot(root, s, req["id"], True)


def limits():
    resource.setrlimit(resource.RLIMIT_CPU, (45, 50))
    resource.setrlimit(resource.RLIMIT_FSIZE, (256 << 20, 256 << 20))
    resource.setrlimit(resource.RLIMIT_CORE, (0, 0))


def group_alive(pid):
    try:
        os.killpg(pid, 0)
        return True
    except ProcessLookupError:
        return False


def supervise(root, argv, cancel, timeout=60):
    # The accepted fixture and tools stay in their group. No arbitrary commands.
    start = time.monotonic()
    if cancel():
        return dict(outcome="interrupted", reason="cancelled", exit=None, elapsed_ms=0,
                    output_bytes=0, output_sha256=sha(b""), complete=False, peak_kib=0,
                    peak_processes=0, reclaimed=True, started=False), b""
    p = sp.Popen(argv, cwd=root / "work", env=env(root), stdin=sp.DEVNULL,
                 stdout=sp.PIPE, stderr=sp.STDOUT, start_new_session=True, preexec_fn=limits)
    out = bytearray()
    peak = count = 0
    reason = None
    try:
        with selectors.DefaultSelector() as sel:
            sel.register(p.stdout, selectors.EVENT_READ)
            sample = start
            while sel.get_map() or p.poll() is None:
                now = time.monotonic()
                if cancel() or now - start >= timeout:
                    reason = "cancelled" if cancel() else "deadline"
                    break
                if now >= sample:
                    stats = sp.check_output(["/bin/ps", "-axo", "pgid=,rss="],
                                            env=env(root), timeout=2, text=True)
                    rss = [int(a[1]) for row in stats.splitlines()
                           if len(a := row.split()) == 2 and a[0] == str(p.pid)]
                    peak, count = max(peak, sum(rss)), max(count, len(rss))
                    if peak > 1536 * 1024 or count > 24:
                        reason = "pressure"
                        break
                    capacity(root)
                    sample = now + .25
                for key, _ in sel.select(.025):
                    data = os.read(key.fd, 8192)
                    if not data:
                        sel.unregister(key.fileobj)
                    out.extend(data)
                if len(out) > 65536:
                    reason = "output-limit"
                    break
    finally:
        p.stdout.close()
        if p.poll() is None or group_alive(p.pid):
            reason = reason or "descendants"
            for sig in (signal.SIGTERM, signal.SIGKILL):
                try:
                    os.killpg(p.pid, sig)
                except ProcessLookupError:
                    pass
                end = time.monotonic() + 1
                while time.monotonic() < end:
                    if p.poll() is not None and not group_alive(p.pid):
                        break
                    time.sleep(.02)
                if p.poll() is not None and not group_alive(p.pid):
                    break
        require(p.poll() is not None and not group_alive(p.pid), "custody")
    return dict(outcome="interrupted" if reason else ("passed" if p.returncode == 0 else "failed"),
                reason=reason, exit=p.returncode, elapsed_ms=round((time.monotonic()-start)*1000),
                output_bytes=len(out), output_sha256=sha(out), complete=not reason,
                peak_kib=peak, peak_processes=count, reclaimed=True), bytes(out)


def approved_source(data):
    # C1 exercises only the reviewed greeting fixture, including a compile-negative.
    template = read(FIXTURE / SOURCE)
    require(data == b"fn main( {" or any(
        data == template.replace(b'"Hello"', label, 1).replace(b"fn main()", spelling)
        for label in (b'"Hello"', b'"Hello, crew!"', b'"Hello, Marlotte crew!"', b'"Bad"')
        for spelling in (b"fn main()", b"fn  main()")), "unreviewed-source")


def product_index(root):
    entries = []
    for p in sorted((root / "targets").rglob("*")):
        dev, ino = identity(p)
        st = p.stat()
        require(dev == root.stat().st_dev and (p.is_file() or p.is_dir()), "product")
        entries.append([str(p.relative_to(root)), ino, st.st_size, st.st_mtime_ns])
    return sha(encoded(entries))


def pack_preview(root, op, tree, binary, html):
    # A deterministic, self-contained offline package. No listener or app activation.
    manifest = dict(tree=tree, html=sha(html), executable=binary_hash(binary))
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as z:
        for name, body in (("index.html", html), ("manifest.json", encoded(manifest))):
            z.writestr(zipfile.ZipInfo(name), body)
    bundle = root / "previews" / (op + ".zip")
    require(not os.path.lexists(bundle))
    write(bundle, buf.getvalue())
    with zipfile.ZipFile(bundle) as z:
        require(z.testzip() is None and z.read("index.html") == html)
        require(json.loads(z.read("manifest.json")) == manifest)
    return sha(read(bundle))


def binary_hash(path):
    require(stat.S_ISREG(path.lstat().st_mode) and path.stat().st_size < 64 << 20)
    return sha(path.read_bytes())


def recipe(root, s, req):
    kind = req["kind"]
    work = root / "work"
    profile = req.get("config", "debug")
    require(profile in ("debug", "optimized"), "config")
    compiler = sp.check_output(["rustc", "-vV"], env=env(root), timeout=5)
    cargo = sp.check_output(["cargo", "--version"], env=env(root), timeout=5)
    key = sha(compiler + cargo + encoded([s["baseline"], profile, "offline-v1",
                                         sha(read(work / "Cargo.toml"))]))
    require(directory(root / "targets") == s["targets"])
    target = root / "targets" / key
    if not target.exists():
        target.mkdir()
    directory(target)
    opts = ["--offline", "--frozen", "-j2", "--target-dir", str(target),
            "--message-format=json"]
    config = ["--config", "profile.dev.opt-level=1"] if profile == "optimized" else []
    if kind == "preview":
        require(all(any(r["kind"] == name and r.get("key") == key and
                        r["tree"] == s["tree"] and r["outcome"] == "passed"
                        for r in s["results"].values())
                    for name in ("build", "unit", "regression")), "unverified")
        binary = target / "debug/greeting"
        require(binary_hash(binary) == s["binaries"].get(key, {}).get(s["tree"]),
                "stale-binary")
        return key, [str(binary)], binary
    if kind == "build":
        return key, ["cargo", *config, "build", *opts], target / "debug/greeting"
    return key, ["cargo", *config, "test", *opts, "--", kind, "--exact", "--test-threads=1"], None


def native_source(work):
    # Never build arbitrary provider code with the owner's compiler privileges.
    original = read(FIXTURE / SOURCE)
    prefix, suffix = original.split(b'"Hello"', 1)
    data = read(work / SOURCE, 16384)
    # The compile-negative is a reviewed type error with no executable change.
    require(data == prefix+b"123"+suffix or re.fullmatch(
        re.escape(prefix) + rb'"[A-Za-z0-9 ,.?!-]{1,100}"' + re.escape(suffix), data),
        "needs-source-review")
    return data


def perform(root, s, req, cancel):
    op, kind = req["id"], req["kind"]
    work = root / "work"
    result = dict(id=op, kind=kind, outcome="passed", reclaimed=True)
    if kind == "prepare":
        prepare(root, s, req)
    elif kind == "recover":
        restore(root, s)
        require(snapshot(root, s, op) == (s["tree"], s["staged"], s["head"]), "restore")
    elif kind == "checkpoint":
        snapshot(root, s, op, True)
        if req.get("native"):
            require(s["head"] == s["baseline"], "base")
            patch = git(root, work, "diff", "--no-ext-diff", "--no-textconv",
                        s["baseline"], s["checkpoint"], "--", SOURCE, exact=True)
            require(patch and len(patch.encode()) <= 32768, "diff")
            result.update(patch=patch, changed=[SOURCE])
    else:
        old = (s["tree"], s["staged"], s["head"])
        require(snapshot(root, s, op) == old, "checkpoint-required")
        if kind == "inspect":
            result.update(source=read(work / SOURCE).decode(), instructions=["AGENTS.md"],
                          guidance=read(work / "AGENTS.md").decode())
        elif kind == "edit":
            text = req["text"].encode()
            approved_source(text)
            require(len(text) <= 16384 and b"\0" not in text, "edit")
            write(work / SOURCE, text)
            snapshot(root, s, op, True)
        elif kind == "release":
            require(req.get("accepted") == s["checkpoint"], "acceptance")
            require(directory(root / "targets") == s["targets"])
            require(directory(root / "previews") == s["previews_root"])
            require(product_index(root) == s["products"], "unknown-product")
            for item in s["previews"].values():
                require(sha(read(root / "previews" / (item["id"] + ".zip"))) == item["package_sha256"])
                require(sha(read(root / "previews" / (item["id"] + ".html"))) == item["sha256"])
            require({p.name for p in (root / "previews").iterdir()} ==
                    {k + ext for k in s["previews"] for ext in (".html", ".zip")}, "unknown-preview")
            # Keep source and vault for external recovery. Only owned derived trees expire.
            for name in ("previews", "targets"):
                shutil.rmtree(root / name)
                require(not os.path.lexists(root / name), "cleanup")
            flush(root)
            for row in s["previews"].values():
                row["state"] = "released"
            s["released"] = True
        else:
            if req.get("native"):
                native_source(work)
            else:
                approved_source(read(work / SOURCE))
            require(product_index(root) == s["products"], "changed-product")
            if kind == "format":
                argv = ["rustfmt", "--edition", "2021", "--config", "skip_children=true", SOURCE]
                if req.get("native"):
                    argv.insert(1, "--check")
            else:
                key, argv, binary = recipe(root, s, req)
                result["key"] = key
                if kind != "preview":
                    # An external editor or restore may preserve or backdate mtime.
                    # The test harness and binary use distinct Cargo artifacts.
                    product = key + ("-bin" if kind == "build" else "-test")
                    changed = s["compiled"].get(product) != s["tree"]
                    if changed:
                        os.utime(work / SOURCE, follow_symlinks=False)
                    s["compiled"].pop(product, None)
            outcome, data = supervise(root, argv, cancel)
            result.update(outcome)
            s["products"] = product_index(root)
            if (kind == "format" and not req.get("native")) or snapshot(root, s, op) != old:
                snapshot(root, s, op, True)
                if kind != "format":
                    result.update(outcome="unknown", reason="source-changed")
            if (req.get("native") and kind == "preview" and result["outcome"] == "passed"
                    and data != b"<main><h1>Hello, crew!</h1></main>\n"):
                result.update(outcome="failed", reason="objective-mismatch")
            if result["outcome"] == "passed":
                if kind in ("build", "unit", "regression"):
                    artifacts = [json.loads(line) for line in data.splitlines()
                                 if line.startswith(b'{"reason":"compiler-artifact"')]
                    require(len(artifacts) == 1 and artifacts[0]["target"]["name"] == "greeting",
                            "artifact")
                    result["fresh"] = artifacts[0]["fresh"]
                    require(not (changed and result["fresh"]), "unverified-reuse")
                    s["compiled"][product] = s["tree"]
                if kind == "build":
                    s["binaries"].setdefault(key, {})[s["tree"]] = binary_hash(binary)
                elif kind in ("unit", "regression"):
                    require(b"test result: ok. 1 passed; 0 failed;" in data, "test-count")
                elif kind == "preview":
                    require(re.fullmatch(rb"<main><h1>[A-Za-z0-9 ,.?!-]{1,100}</h1></main>\n", data),
                            "preview-shape")
                    greeting = re.search(rb'    "([^"]+)"', read(work / SOURCE))[1]
                    require(data == b"<main><h1>" + greeting + b"</h1></main>\n", "old-binary")
                    html = (b'<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" '
                            b'content="default-src \'none\'"><title>Greeting</title>' + data)
                    require(directory(root / "previews") == s["previews_root"])
                    dest = root / "previews" / (op + ".html")
                    require(not os.path.lexists(dest))
                    write(dest, html)
                    require(read(dest) == html)
                    item = dict(id=op, tree=s["tree"], sha256=sha(html), bytes=len(html), state="retained")
                    item["package_sha256"] = pack_preview(root, op, s["tree"], binary, html)
                    s["previews"][op] = item
                    result["preview"] = item.copy()
    return result


def status(root, s):
    # Never refresh the index or create objects during reconciliation.
    work = root / "work"
    present = current = False
    report = dict(s, outcome="unknown", previews={})
    try:
        present = directory(work) == s.get("work")
        require(present)
        names = verify_files(work, checkout=True)
        require(git(root, work, "rev-parse", "HEAD") == s["head"])
        git(root, work, "diff", "--no-ext-diff", "--quiet", "--cached", s["staged"], "--")
        listing = git(root, work, "ls-tree", "-r", s["tree"]).splitlines()
        require(len(names) == len(listing))
        for entry, name in zip(listing, names):
            p = work / name
            require(not p.stat().st_mode & 0o111)
            digest = git(root, work, "hash-object", "--no-filters", "--", name)
            require(entry == f"100644 blob {digest}\t{name}")
        require(directory(root / "vault.git") == s["vault"])
        require(git(root, root / "vault.git", "rev-parse", s["checkpoint"] + "^{tree}") == s["tree"])
        current = True
    except (OSError, KeyError, Hold, sp.SubprocessError):
        pass
    intact = True
    for op, item in s["previews"].items():
        row = item.copy()
        if row["state"] == "retained":
            try:
                require(directory(root / "previews") == s["previews_root"])
                require(sha(read(root / "previews" / (op + ".html"))) == item["sha256"])
                require(sha(read(root / "previews" / (op + ".zip"))) == item["package_sha256"])
            except (OSError, Hold):
                row["state"] = "unavailable"
                intact = False
        report["previews"][op] = row
    healthy = current and intact and not s["pending"] and not (root / "state.json.pending").exists()
    report.update(present=present, current=healthy, usage=usage(root),
                  outcome="passed" if healthy else "unknown")
    return report


def handle(root, req, cancel=lambda: False):
    # Host-provided slot is the exclusivity domain. Caller retains its binding.
    owner = directory(root)
    require(root.stat().st_mode & 0o077 == 0, "private")
    for k in (*KEYS, "id", "kind"):
        require(isinstance(req[k], str) and TOKEN.fullmatch(req[k]), "binding")
    require(SHA.fullmatch(req["baseline"]), "baseline")
    op, kind = req["id"], req["kind"]
    require(kind in (*COMMANDS, "prepare", "status", "edit", "checkpoint", "recover", "release"), "kind")
    lock = os.open(root, os.O_RDONLY | os.O_DIRECTORY)
    try:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        journal = root / "state.json"
        if not journal.exists():
            require(kind == "prepare" and not any(root.iterdir()), "not-enrolled")
            s = dict({k: req[k] for k in KEYS}, root=owner, results={}, pending=None,
                     previews={}, released=False, binaries={}, compiled={})
        else:
            s = json.loads(read(journal, 4 << 20))
        require(s["root"] == owner and all(s[k] == req[k] for k in KEYS))
        if kind == "status":
            return status(root, s)
        require(not s["pending"], "held")
        require(not (root / "state.json.pending").exists(), "incomplete")
        require(not s["released"] or kind == "release", "held")
        if op in s["results"]:
            r = s["results"][op]
            require(r["request"] == sha(encoded(req)), "conflict")
            return r
        require(not s["released"], "held")
        require(len(s["results"]) < 64, "session-limit")
        if s["results"]:
            require(kind != "prepare" and req["tree"] == s["tree"], "stale")
        if kind == "recover":
            require(not os.path.lexists(root / "work"), "occupied")
        elif kind != "prepare":
            require((root / "work").is_dir() and directory(root / "work") == s["work"], "missing-work")
            if kind != "checkpoint":
                require(snapshot(root, s, op) == (s["tree"], s["staged"], s["head"]),
                        "checkpoint-required")
        if req.get("native"):
            require(kind in ("checkpoint","format","build","unit","regression","preview"))
            require(s["checkpoint"] == req["checkpoint"] and s["head"] == s["baseline"])
            if kind == "checkpoint":
                tree, stage, head = snapshot(root, s, op)
                require(tree != s["tree"] and stage == s["staged"] and head == s["baseline"])
                require(git(root, root / "work", "diff", "--name-only", s["baseline"], tree) == SOURCE)
            else:
                native_source(root / "work")
        if kind == "release":
            require(req.get("accepted") == s.get("checkpoint") and "checkpoint" in s, "acceptance")
        if kind == "edit":
            approved_source(req["text"].encode())
        before = capacity(root)
        s["pending"] = {"id": op, "kind": kind, "outcome": "unknown"}
        write(journal, encoded(s))
        r = perform(root, s, req, cancel)
        r.update(tree=s["tree"], checkpoint=s["checkpoint"], request=sha(encoded(req)),
                 usage=usage(root), before=before)
        s["results"][op] = r
        s["pending"] = None
        write(journal, encoded(s))
        return r
    finally:
        os.close(lock)


def main():
    os.umask(0o077)
    cancelled = []
    def stop(*_):
        cancelled.append(True)
    for sig in (signal.SIGTERM, signal.SIGINT):
        signal.signal(sig, stop)
    try:
        # Do not read ahead into the Stop byte consumed via select/os.read.
        line = sys.stdin.buffer.raw.readline(65537)
        require(len(line) <= 65536 and line.endswith(b"\n"), "frame")
        def stop_requested():
            if select.select([0], [], [], 0)[0] and os.read(0, 1) == b"!":
                cancelled.append(True)
            return bool(cancelled)
        reply = handle(Path(sys.argv[1]), json.loads(line), stop_requested)
    except BlockingIOError:
        reply = dict(outcome="unknown", reason="busy")
    except Hold as e:
        reply = dict(outcome="unknown", reason=str(e))
    except Exception as e:
        reply = dict(outcome="unknown", reason=type(e).__name__)
    print(encoded(reply).decode())


if __name__ == "__main__":
    main()
