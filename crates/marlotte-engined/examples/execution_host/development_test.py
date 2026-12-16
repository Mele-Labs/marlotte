"""Disposable D3 exercise. Run from the implementation commit under scripts/heavy."""
import fcntl
import hashlib
import json
import os
from pathlib import Path
import shutil
import signal
import subprocess as sp
import sys
import tempfile
import time
import zipfile
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parent))
import development as d

os.umask(0o077)
start = time.monotonic()
initial = d.read(d.FIXTURE / d.SOURCE).decode()
edit = initial.replace('"Hello"', '"Hello, crew!"', 1)
follow = initial.replace('"Hello"', '"Hello, Marlotte crew!"', 1)


def fixture(base):
    src = base / "repo"
    shutil.copytree(d.FIXTURE, src, ignore=shutil.ignore_patterns("CLAUDE.md"))
    d.git(base, src, "init", "-q", "-b", "main")
    d.git(base, src, "add", ".")
    d.git(base, src, "commit", "-qm", "disposable")
    return src


class Session:
    def __init__(self, base, src, label):
        self.base, self.src = base, src
        self.root = base / label
        self.root.mkdir()
        self.baseline = d.git(base, src, "rev-parse", "HEAD")
        self.binding = dict(ship="demo", repository="greeting", assignment="one",
                            environment=label, baseline=self.baseline)
        self.tree = None
        self.n = 0

    def request(self, kind, **kw):
        self.n += 1
        req = dict(self.binding, id=f"op{self.n}", kind=kind)
        if kind == "prepare":
            req["source"] = str(self.src)
        elif kind != "status":
            req["tree"] = self.tree
        return {**req, **kw}

    def launch(self, req):
        child = sp.Popen([sys.executable, "-I", "-B", d.__file__, str(self.root)],
                         stdin=sp.PIPE, stdout=sp.PIPE, env=d.env(self.base))
        child.stdin.write(d.encoded(req) + b"\n")
        child.stdin.close()
        return child

    def read(self, p):
        with p.stdout:
            raw = p.stdout.read()
        assert p.wait(timeout=5) == 0
        return json.loads(raw)

    def call(self, kind, expected="passed", **kw):
        req = self.request(kind, **kw)
        r = self.read(self.launch(req))
        if r["outcome"] != expected:
            print("FAIL", kind, r.get("reason"), r.get("exit"), flush=True)
            raise AssertionError(r["outcome"])
        if expected != "unknown":
            self.tree = r["tree"]
        if kind != "status":
            print(kind, expected, r.get("reason"), r.get("elapsed_ms"), r.get("peak_kib"),
                  r.get("usage", {}).get("allocated_bytes"), flush=True)
        return r

    def interrupt(self, kind):
        req = self.request(kind)
        p = self.launch(req)
        # Observe the actual direct cargo child before signalling the host.
        deadline = time.monotonic() + 8
        while p.poll() is None and time.monotonic() < deadline:
            out = sp.check_output(["/bin/ps", "-axo", "ppid=,pid=,comm="], text=True)
            children = [x for row in out.splitlines() if len(x := row.split(None, 2)) == 3
                        and x[0] == str(p.pid) and x[2].endswith("cargo")]
            if children:
                # Ignore the brief version probe.
                time.sleep(.03)
                if d.group_alive(int(children[0][1])):
                    p.send_signal(signal.SIGTERM)
                    break
            time.sleep(.005)
        r = self.read(p)
        assert r["outcome"] == "interrupted" and r["reclaimed"] and not r["complete"], r
        assert not d.group_alive(int(children[0][1]))
        assert self.read(self.launch(req)) == r
        assert self.call("status")["results"][req["id"]] == r
        print("PASS interrupted", kind, r["exit"], "no replay", flush=True)


def verified_manifest(session, preview, key):
    path = session.root / "previews" / preview["id"]
    html = d.read(path.with_suffix(".html"))
    bundle = path.with_suffix(".zip")
    assert preview["package_sha256"] == d.sha(d.read(bundle))
    assert preview["sha256"] == d.sha(html) and len(html) == preview["bytes"]
    with zipfile.ZipFile(bundle) as package:
        assert package.namelist() == ["index.html", "manifest.json"]
        assert package.read("index.html") == html and package.testzip() is None
        manifest = json.loads(package.read("manifest.json"))
    assert manifest == dict(tree=session.tree, html=d.sha(html),
                            executable=d.binary_hash(session.root / "targets" / key / "debug/greeting"))
    return manifest


def exercise(base):
    src = fixture(base)
    assert all(x.split("#[test]", 1)[1] == initial.split("#[test]", 1)[1] for x in (edit, follow))
    try:
        d.approved_source(initial.replace('"Hello"', '"Bad"'))
    except d.Hold:
        pass
    else:
        raise AssertionError("regression oracle changed")
    s = Session(base, src, "primary")
    assert s.call("prepare", "unknown", baseline="0"*40)["reason"] == "baseline"
    # A denied reservation stays held. Use a distinct private slot.
    s = Session(base, src, "owned")
    r = s.call("prepare")
    assert s.tree == d.git(base, src, "rev-parse", "HEAD^{tree}")
    work = s.root / "work"
    assert s.call("inspect")["source"] == initial
    assert s.call("inspect", "unknown", assignment="other")["reason"] == "identity"
    assert s.call("inspect", "unknown", tree="1"*40)["reason"] == "stale"
    fd = os.open(s.root, os.O_RDONLY)
    try:
        fcntl.flock(fd, fcntl.LOCK_EX)
        assert s.call("edit", "unknown", text=edit)["reason"] == "busy"
    finally:
        os.close(fd)
    floor = d.RESERVE
    try:
        d.RESERVE = 1 << 62
        try:
            d.handle(s.root, s.request("build"))
        except d.Hold as e:
            assert str(e) == "capacity"
        else:
            raise AssertionError("capacity")
    finally:
        d.RESERVE = floor
    assert not s.call("status")["pending"]
    print("PASS ownership, admission and capacity")
    s.call("edit", text=edit.replace("fn main()", "fn  main()"))
    s.call("format")
    assert d.read(work / d.SOURCE).decode() == edit
    one = s.call("build")
    two = s.call("build")
    assert one["key"] == two["key"] and not one["fresh"] and two["fresh"]
    s.call("unit")
    s.call("regression")
    p = s.call("preview")["preview"]
    original = verified_manifest(s, p, one["key"])
    repeat = s.call("preview")["preview"]
    assert verified_manifest(s, repeat, one["key"]) == original
    assert repeat["package_sha256"] == p["package_sha256"]
    dest = s.root / "previews" / (p["id"] + ".html")
    dest.rename(base/"away")
    missing = s.call("status", "unknown")
    assert not missing["current"] and missing["previews"][p["id"]]["state"] == "unavailable"
    (base/"away").rename(dest)
    assert s.call("status")["current"]
    assert p["sha256"] == d.sha(d.read(dest)) and b"Hello, crew!" in d.read(dest)
    s.call("edit", text=follow)
    three = s.call("build")
    assert not three["fresh"] and three["key"] == one["key"] and three["tree"] != one["tree"]
    changed = s.call("build", config="optimized")
    assert changed["key"] != one["key"]
    print("MEASURE cold warm edited config ms", *(x["elapsed_ms"] for x in (one,two,three,changed)))
    assert p["sha256"] == d.sha(d.read(dest))
    (work / d.SOURCE).write_text(initial.replace('"Hello"', '"Bad"', 1))
    os.utime(work / d.SOURCE, (1000000000, 1000000000))
    assert s.call("regression", "unknown")["reason"] == "checkpoint-required"
    s.call("checkpoint")
    bad = s.call("regression", "failed")
    assert bad["exit"] != 0 and bad["reclaimed"]
    s.call("edit", text="fn main( {")
    assert s.call("build", "failed")["exit"] != 0
    s.call("edit", text=follow)
    # Ordinary external Git and file operations while the application is absent.
    d.git(base, work, "add", d.SOURCE)
    assert not s.call("status", "unknown")["current"]
    (work / d.SOURCE).write_text(edit)
    assert not s.call("status", "unknown")["current"]
    cp = s.call("checkpoint")
    vault = s.root / "vault.git"
    assert d.git(base, vault, "show", cp["checkpoint"] + ":" + d.SOURCE) == edit.strip()
    assert d.git(base, vault, "show", cp["checkpoint"] + "^:" + d.SOURCE) == follow.strip()
    work.rename(base / "displaced")
    assert not s.call("status", "unknown")["present"]
    assert s.call("inspect", "unknown")["reason"] == "missing-work"
    s.call("recover")
    assert d.read(work / d.SOURCE).decode() == edit
    assert d.git(base, work, "show", ":" + d.SOURCE) == follow.strip()
    assert d.git(base, work, "rev-parse", "HEAD") == s.baseline
    assert s.call("inspect")["source"] == edit
    print("PASS external continuation, staged and unstaged recovery")
    s.call("build")
    s.call("unit")
    s.call("regression")
    last = s.call("preview")
    assert last["preview"]["sha256"] == p["sha256"]
    assert s.call("release", "unknown", accepted="wrong")["outcome"] == "unknown"
    assert dest.exists()
    assert s.call("edit", "unknown", text="unreviewed")["reason"] == "unreviewed-source"
    assert not s.call("status")["pending"]
    with zipfile.ZipFile(dest.with_suffix(".zip")) as package:
        assert package.read("index.html") == d.read(dest)
    restored = verified_manifest(s, last["preview"], one["key"])
    assert restored["tree"] == original["tree"] and restored["html"] == original["html"]
    assert (p["package_sha256"] == last["preview"]["package_sha256"]) == (
        restored["executable"] == original["executable"])
    print("PASS repeat package and restored manifest", original, restored)
    if len(sys.argv) > 1:
        evidence = Path(sys.argv[1])
        evidence.mkdir(mode=0o700)
        for path in (dest, dest.with_suffix(".zip")):
            shutil.copyfile(path, evidence / path.name)
        (evidence / "observations.json").write_bytes(d.encoded(s.call("status")))
    t = Session(base, src, "interrupt")
    t.call("prepare")
    t.interrupt("build")
    t.call("build")
    t.interrupt("unit")
    t.call("unit")
    t.call("regression")
    preview = t.call("preview")
    released = t.call("release", accepted=preview["checkpoint"])
    assert t.call("release", id=released["id"], accepted=preview["checkpoint"]) == released
    assert not (t.root / "targets").exists() and not (t.root / "previews").exists()
    assert t.call("status")["released"] and (t.root / "vault.git").is_dir()
    print("PASS intentional release, retained vault", released["usage"])
    req = s.request("inspect")
    with patch.object(d, "perform", side_effect=InterruptedError):
        try:
            d.handle(s.root, req)
        except InterruptedError:
            pass
        else:
            raise AssertionError("expected host interruption")
    assert s.call("status","unknown")["pending"]["kind"] == "inspect"
    assert s.read(s.launch(req))["outcome"] == "unknown"
    assert s.call("build","unknown")["reason"] == "held"
    assert d.git(base, src, "rev-parse", "HEAD") == s.baseline
    assert not d.git(base, src, "status", "--porcelain")
    d.git(base, src, "commit", "-q", "--allow-empty", "-m", "new baseline")
    u = Session(base, src, "newbase")
    u.call("prepare")
    assert u.call("build")["key"] != one["key"]
    (u.root/"targets/foreign").write_text("preserve")
    assert u.call("release", "unknown", accepted=u.call("status")["checkpoint"])["reason"] == "unknown-product"
    assert (u.root/"targets/foreign").read_text() == "preserve"
    print("PASS baseline invalidation and refusal to reclaim unknown material")
    print("PASS uncertain request held and canonical source unchanged")


if __name__ == "__main__":
    assert __debug__
    base = Path(tempfile.mkdtemp(prefix="d3c-", dir="/private/tmp"))
    ident = d.directory(base)
    print("START", base, ident, d.usage(base), flush=True)
    try:
        exercise(base)
    finally:
        assert d.directory(base) == ident
        print("END", d.usage(base), flush=True)
        shutil.rmtree(base)
        assert not base.exists()
        print("teardown", not base.exists(), round(time.monotonic()-start,2), flush=True)
