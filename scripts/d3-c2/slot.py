"""Private trusted harness for one reviewed Marlotte source fixture on macOS."""
import fcntl
import json
import os
from pathlib import Path
import resource
import shutil
import signal
import stat
import subprocess as sp
import tempfile
import time

from inputs import DIGEST, STOCK, check, digest, materialize

BASE = "ec1b41f54a38176673ab06744ee2e05e3cd37469"
REPO = Path(__file__).resolve().parents[2]
RUST = "crates/marlotte-engined/examples/workspace_interaction/desktop.rs"
WORDS = "workspace/model/words.ts"
PROBE = "desktop/main.cjs"
HELPERS = ["workspace_interaction", "execution_host"]
GIB = 1 << 30


def save(path, data):
    with path.open("x") as f:
        json.dump(data, f, sort_keys=True)
        f.flush()
        os.fsync(f.fileno())


def allocated(root):
    return 1024 * int(sp.check_output(["du", "-sk", root]).split()[0])


def active_bytes(root):
    """Sample without following links. Cargo can rename children during traversal."""
    seen = set()
    missing = 0

    def count(path):
        nonlocal missing
        st = path.lstat()
        key = (st.st_dev, st.st_ino)
        if key in seen:
            return 0
        seen.add(key)
        size = st.st_blocks * 512
        if stat.S_ISDIR(st.st_mode):
            with os.scandir(path) as entries:
                for entry in entries:
                    try:
                        size += count(Path(entry.path))
                    except FileNotFoundError:
                        # Only a vanished descendant. Other errors still stop custody.
                        missing += 1
        return size

    return count(root), missing


def identity(root):
    st = root.lstat()
    check(root.is_dir() and root.resolve() == root and st.st_uid == os.getuid()
          and not st.st_mode & 0o077, "ownership")
    return [st.st_dev, st.st_ino]


def processes(group):
    table = sp.check_output(["/bin/ps", "-axo", "pgid=,rss=,comm="], text=True)
    return [(int(row[1]), Path(row[2]).name) for line in table.splitlines()
            if len(row := line.split(None, 2)) == 3 and row[0] == str(group)]


def stop(child):
    for sig in [signal.SIGTERM, signal.SIGKILL]:
        if not processes(child.pid):
            break
        try:
            os.killpg(child.pid, sig)
        except ProcessLookupError:
            break
        until = time.monotonic() + 2
        while time.monotonic() < until:
            child.poll()
            if not processes(child.pid):
                break
            time.sleep(.05)
    child.wait(timeout=3)
    check(not processes(child.pid), "group retained")


class Slot:
    def __init__(self, evidence, inputs):
        self.e = evidence
        self.e.mkdir(mode=0o700)
        self.lease = (self.e / "lease").open("x")
        fcntl.flock(self.lease, fcntl.LOCK_EX | fcntl.LOCK_NB)
        self.seed = inputs
        self.root = Path(tempfile.mkdtemp(prefix="d21-c2-", dir="/private/tmp"))
        self.owner = identity(self.root)
        self.work = self.root / "source"
        self.tools = self.root / "tools"
        self.target = self.root / "target"
        self.events = []
        self.free = shutil.disk_usage(self.root).free
        check(self.free > 13 * GIB, "reservation")
        self.env = dict(
            HOME=str(self.root), TMPDIR=str(self.root) + "/",
            PATH=str(Path(shutil.which("node")).parent) + ":/opt/homebrew/bin:/usr/bin:/bin:/usr/sbin:/sbin",
            LANG="en_US.UTF-8", GIT_CONFIG_GLOBAL="/dev/null", GIT_CONFIG_NOSYSTEM="1",
            GIT_AUTHOR_DATE="1797360007 +0000", GIT_COMMITTER_DATE="1797360007 +0000",
            GIT_TERMINAL_PROMPT="0", GIT_ALLOW_PROTOCOL="file", GIT_OPTIONAL_LOCKS="0",
            CARGO_HOME=str(Path.home() / ".cargo"), CARGO_TARGET_DIR=str(self.target),
            CARGO_NET_OFFLINE="true", CARGO_PROFILE_DEV_DEBUG="0", CARGO_INCREMENTAL="1",
            CARGO_BUILD_JOBS="2", RUST_TEST_THREADS="1", RUSTC_WRAPPER="",
            RUSTFLAGS="--cfg s5_offline --cfg s51_supervised --cfg d22_desktop",
            D3_INPUTS=str(inputs), STOCK_ZIP=str(inputs / DIGEST / STOCK), PACK_TOOLS=str(self.tools))
        save(self.e / "owner", dict(ship="Marlotte", repository="marlotte", assignment=self.e.name,
             root=str(self.root), identity=self.owner, baseline=BASE, free=self.free,
             implementation=self.git("rev-parse", "HEAD", cwd=REPO)))

    def git(self, *args, cwd=None):
        return sp.check_output(["git", "-c", "core.hooksPath=/dev/null", *args],
                               cwd=cwd or self.work, env=self.env, timeout=60).decode().removesuffix("\n")

    def space(self, samples=None):
        check(identity(self.root) == self.owner, "replaced")
        if samples is None:
            used = allocated(self.root)
        else:
            used, missing = active_bytes(self.root)
            samples.append(dict(root_bytes_estimate=used, vanished=missing))
        used += allocated(self.e) + allocated(self.seed)
        check(identity(self.root) == self.owner, "replaced during sample")
        check(used < 8 * GIB and shutil.disk_usage(self.root).free > 5 * GIB, "capacity")
        return used

    def prepare(self):
        self.git("init", "-q", "-b", "candidate", self.work, cwd=self.root)
        self.git("fetch", "-q", "--no-tags", "--depth=1", REPO, BASE)
        self.git("checkout", "-q", "-B", "candidate", "FETCH_HEAD")
        check(self.git("rev-parse", "HEAD") == BASE, "base")
        self.source_id = identity(self.work)
        self.test_exclusion()
        save(self.e / "inputs", dict(materialize(self.seed, self.tools),
             instructions=digest(self.work / "AGENTS.md"),
             tools=[sp.check_output([cmd, "--version"], env=self.env, text=True).strip()
                    for cmd in ("node", "tsc", "rustc", "cargo", "git")]))

    def test_exclusion(self):
        with (self.e / "lease").open() as contender:
            try:
                fcntl.flock(contender, fcntl.LOCK_EX | fcntl.LOCK_NB)
            except BlockingIOError:
                return
            raise RuntimeError("lease conflict")

    def guard(self):
        check(identity(self.work) == self.source_id, "source displaced")
        check(not self.git("ls-files", "--others"), "unexpected files")
        for args in [[], ["--cached"], [BASE]]:
            paths = self.git("diff", "--name-only", "--no-renames", *args).splitlines()
            check(set(paths) <= {RUST, WORDS, PROBE}, "unapproved path")
            for p in paths:
                digest(self.work / p)

    def begin(self, name):
        check(not any(self.e.glob("*.pending")), "unknown outcome")
        check(not any((self.e / (name + suffix)).exists()
                      for suffix in (".json", ".unknown")), "duplicate")
        self.guard()
        self.space()
        save(self.e / (name + ".pending"), {"head": self.git("rev-parse", "HEAD")})

    def run(self, name, argv, limit=60, cancel=None):
        self.begin(name)
        log = self.e / (name + ".out")
        peak, reason, observed = 0, "exit", set()
        before = resource.getrusage(resource.RUSAGE_CHILDREN)
        start = time.monotonic()
        sample = start
        samples = []
        with log.open("xb") as out, (self.e / (name + ".err")).open("xb") as err:
            child = sp.Popen(argv, env=self.env, cwd=self.work, stdin=sp.DEVNULL,
                             stdout=out, stderr=err, start_new_session=True)
            try:
                while child.poll() is None:
                    rows = processes(child.pid)
                    peak = max(peak, sum(n for n, _ in rows))
                    observed.update(p for _, p in rows)
                    now = time.monotonic()
                    if now - start >= limit:
                        reason = "deadline"
                        break
                    if cancel and cancel(rows) and child.poll() is None:
                        reason = "cancel"
                        break
                    if now >= sample + 2:
                        self.space(samples=samples)
                        sample = now
                    time.sleep(.04)
            finally:
                stop(child)
        after = resource.getrusage(resource.RUSAGE_CHILDREN)
        cpu = after.ru_utime + after.ru_stime - before.ru_utime - before.ru_stime
        event = dict(kind=name, outcome=reason, exit=child.returncode,
                     elapsed_ms=round((time.monotonic()-start)*1000), sampled_kib=peak,
                     child_cpu_ms=round(cpu*1000), observed=sorted(observed), group_empty=True,
                     active_samples=samples, allocated=self.space())
        self.guard()
        self.events.append(event)
        save(self.e / (name + ".json"), event)
        (self.e / (name + ".pending")).unlink()
        print(name, reason, child.returncode, event["elapsed_ms"], flush=True)
        check((reason == "cancel" and child.returncode != 0) if cancel else
              (reason == "exit" and child.returncode == 0), name)
        return log
