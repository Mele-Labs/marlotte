"""Private trusted harness for one enrolled Marlotte revision. Portable except where host.py says."""
import fcntl
import json
import os
from pathlib import Path
import re
import resource
import shutil
import signal
import stat
import subprocess as sp
import sys
import tempfile
import time

import host
from inputs import DIGEST, STOCK, check, digest

HARNESS = Path(__file__).resolve().parents[2]
GIB = 1 << 30
CHECKPOINT = ("checkpoint", "index.patch", "work.patch", "commits.bundle")
STEP = re.compile(r"[a-z][a-z0-9-]{0,63}")


def save(path, data):
    with path.open("x") as f:
        json.dump(data, f, sort_keys=True)
        f.flush()
        os.fsync(f.fileno())


def record(path, data):
    """save(), but the record appears whole or not at all: written and synced under a
    unique name.partial-* name, then linked into place, which fails if the record
    already exists. The record exists exactly when the link succeeded. A partial left by
    a failure or a crash was never linked; it is kept as evidence and blocks nothing."""
    partial = Path(tempfile.mktemp(prefix=path.name + ".partial-", dir=path.parent))
    save(partial, data)
    os.link(partial, path)
    partial.unlink()
    fd = os.open(path.parent, os.O_RDONLY)
    try:
        os.fsync(fd)
    finally:
        os.close(fd)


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


def refused(action):
    """True when a guarded action is refused rather than admitted."""
    try:
        action()
    except (ValueError, FileNotFoundError):
        return True
    return False


def git_env(path):
    return dict(PATH=path, LANG="en_US.UTF-8", GIT_CONFIG_GLOBAL="/dev/null",
                GIT_CONFIG_NOSYSTEM="1", GIT_TERMINAL_PROMPT="0", GIT_ALLOW_PROTOCOL="file",
                GIT_OPTIONAL_LOCKS="0", GIT_AUTHOR_DATE="1797360007 +0000",
                GIT_COMMITTER_DATE="1797360007 +0000")


def git_in(work, env, *args, raw=False):
    data = sp.check_output(["git", "-c", "core.hooksPath=/dev/null", *args],
                           cwd=work, env=env, timeout=60)
    return data if raw else data.decode("utf-8", "surrogateescape").removesuffix("\n")


def trees(work, env):
    """The index and the working files (untracked included, ignored excluded) as Git trees.

    A private index copy is used, so the real index and its stat cache are untouched.
    Equal trees mean equal content as Git stores it. Under eol, text or filter attributes
    that is not the bytes on disk, so recovery also compares files directly."""
    gitdir = Path(git_in(work, env, "rev-parse", "--absolute-git-dir"))
    private = gitdir / "d3-snapshot.index"
    private.unlink(missing_ok=True)
    try:
        shutil.copy2(gitdir / "index", private)  # Keep the mtime: Git's racy-edit check uses it.
        env = dict(env, GIT_INDEX_FILE=str(private))
        staged = git_in(work, env, "write-tree")
        git_in(work, env, "add", "--all")
        return staged, git_in(work, env, "write-tree")
    finally:
        private.unlink(missing_ok=True)


def files(work, env):
    """Type, executable bit and bytes or link target of every working file Git would
    track or add. A file replaced by a directory is reached through its children."""
    names = git_in(work, env, "ls-files", "-z", "--cached", "--others", "--exclude-standard")
    found = {}
    for name in sorted(set(filter(None, names.split("\0")))):
        path = work / name
        if not os.path.lexists(path):
            found[name] = None
            continue
        st = path.lstat()
        if stat.S_ISLNK(st.st_mode):
            found[name] = ("link", os.readlink(path))
        elif stat.S_ISREG(st.st_mode):
            found[name] = ("file", bool(st.st_mode & 0o100), digest(path))
        else:
            found[name] = ("other", stat.S_IFMT(st.st_mode))
    return found


def stop(child):
    for sig in [signal.SIGTERM, signal.SIGKILL]:
        if not host.processes(child.pid):
            break
        try:
            os.killpg(child.pid, sig)
        except ProcessLookupError:
            break
        until = time.monotonic() + 2
        while time.monotonic() < until:
            child.poll()
            if not host.processes(child.pid):
                break
            time.sleep(.05)
    child.wait(timeout=3)
    check(not host.processes(child.pid), "group retained")


class Slot:
    """One writer for one fresh evidence directory and one private root.

    enrollment comes from enroll.load. inputs is the immutable packaging seed, or None
    for portable work. Capacity limits are sampled checks, not filesystem quotas. The
    defaults are the macOS qualification's: 13 GiB free to start, 8 GiB used, 5 GiB floor."""
    ceiling, floor = 8 * GIB, 5 * GIB

    def __init__(self, evidence, enrollment, inputs=None, reserve=13 * GIB,
                 ceiling=ceiling, floor=floor):
        self.e = evidence
        self.e.mkdir(mode=0o700)
        self.lease = (self.e / "lease").open("x")
        fcntl.flock(self.lease, fcntl.LOCK_EX | fcntl.LOCK_NB)
        self.enrollment = enrollment
        self.base = enrollment["revision"]
        self.seed = inputs
        self.ceiling, self.floor = ceiling, floor
        self.root = Path(tempfile.mkdtemp(prefix=host.PREFIX, dir=host.scratch()))
        made = os.lstat(self.root)
        try:
            self.setup(enrollment, inputs, reserve)
        except BaseException:
            self.reclaim(made)
            raise

    def reclaim(self, made):
        """After a failed initialization, remove the root only if it is still the empty
        directory this process created. rmdir cannot remove anything inside it, and any
        doubt about identity, ownership or contents preserves it."""
        try:
            st = os.lstat(self.root)
            if (stat.S_ISDIR(st.st_mode) and (st.st_dev, st.st_ino) == (made.st_dev, made.st_ino)
                    and st.st_uid == os.getuid() and not os.listdir(self.root)):
                os.rmdir(self.root)
        except OSError:
            pass

    def setup(self, enrollment, inputs, reserve):
        self.owner = identity(self.root)
        self.work = self.root / "source"
        self.tools = self.root / "tools"
        self.target = self.root / "target"
        self.events = []
        self.free = shutil.disk_usage(self.root).free
        check(self.free > reserve, "reservation")
        self.env = dict(
            git_env(host.search_path("node", "git", "python3", "tsc", "cargo", "rustc",
                                     "rustfmt")),
            HOME=str(self.root), TMPDIR=str(self.root) + "/",
            CARGO_HOME=os.environ.get("D3_CARGO_HOME", str(Path.home() / ".cargo")),
            CARGO_TARGET_DIR=str(self.target),
            CARGO_NET_OFFLINE="true", CARGO_PROFILE_DEV_DEBUG="0", CARGO_INCREMENTAL="1",
            CARGO_BUILD_JOBS="2", RUST_TEST_THREADS="1", RUSTC_WRAPPER="",
            RUSTFLAGS="--cfg s5_offline --cfg s51_supervised --cfg d22_desktop")
        rustup = os.environ.get("RUSTUP_HOME", str(Path.home() / ".rustup"))
        if Path(rustup).is_dir():  # A rustup proxy needs its toolchains despite the private HOME.
            self.env["RUSTUP_HOME"] = rustup
        if inputs is not None:
            self.env.update(D3_INPUTS=str(inputs), STOCK_ZIP=str(inputs / DIGEST / STOCK),
                            PACK_TOOLS=str(self.tools))
        save(self.e / "owner", dict(
            ship="Marlotte", run=self.e.name, assignment=enrollment["assignment"],
            enrollment=enrollment, root=str(self.root), identity=self.owner,
            baseline=self.base, free=self.free, host=sys.platform,
            implementation=git_in(HARNESS, git_env(self.env["PATH"]), "rev-parse", "HEAD")))

    def state(self):
        """What an on-demand supervisor inherits to act under this slot's lease."""
        return dict(e=str(self.e), root=str(self.root), owner=self.owner,
                    source_id=self.source_id, env=self.env, enrollment=self.enrollment,
                    seed=self.seed and str(self.seed), limits=[self.ceiling, self.floor])

    @classmethod
    def attach(cls, state):
        s = cls.__new__(cls)
        s.e, s.root = Path(state["e"]), Path(state["root"])
        s.work = s.root / "source"
        s.owner, s.source_id, s.env = state["owner"], state["source_id"], state["env"]
        s.enrollment = state["enrollment"]
        s.base = s.enrollment["revision"]
        s.seed = state["seed"] and Path(state["seed"])
        s.ceiling, s.floor = state["limits"]
        s.events = []
        return s

    def git(self, *args, cwd=None, raw=False):
        return git_in(cwd or self.work, self.env, *args, raw=raw)

    def space(self, samples=None):
        check(identity(self.root) == self.owner, "replaced")
        if samples is None:
            used = allocated(self.root)
        else:
            used, missing = active_bytes(self.root)
            samples.append(dict(root_bytes_estimate=used, vanished=missing))
        used += allocated(self.e) + (allocated(self.seed) if self.seed else 0)
        check(identity(self.root) == self.owner, "replaced during sample")
        check(used < self.ceiling and shutil.disk_usage(self.root).free > self.floor, "capacity")
        return used

    def checkout(self, work):
        """A private clone of exactly the enrolled revision on branch candidate."""
        repo = self.enrollment["repository"]
        self.git("init", "-q", "-b", "candidate", work, cwd=self.root)
        self.git("fetch", "-q", "--no-tags", "--depth=1", repo, self.base, cwd=work)
        self.git("checkout", "-q", "-B", "candidate", "FETCH_HEAD", cwd=work)
        check(self.git("rev-parse", "HEAD", cwd=work) == self.base and
              self.git("rev-parse", "HEAD^{tree}", cwd=work) == self.enrollment["tree"], "base")

    def prepare(self):
        """Once per slot, into a vacant root. Never over a source, displaced or rebuilt."""
        check(not any(os.path.lexists(p) for p in (self.work, self.root / "displaced",
                                                    self.e / "restoring")), "already prepared")
        self.checkout(self.work)
        self.source_id = identity(self.work)
        self.test_exclusion()

    def test_exclusion(self):
        with (self.e / "lease").open() as contender:
            try:
                fcntl.flock(contender, fcntl.LOCK_EX | fcntl.LOCK_NB)
            except BlockingIOError:
                return
            raise RuntimeError("lease conflict")

    def changes(self):
        """Every path that differs from the enrolled revision, by state. No path fence:
        a trusted whole-repository assignment may touch any number of files."""
        def names(*args):
            return sorted(p for p in self.git(args[0], "-z", *args[1:]).split("\0") if p)
        return dict(committed=names("diff", "--name-only", "--no-renames", self.base, "HEAD"),
                    staged=names("diff", "--name-only", "--no-renames", "--cached"),
                    unstaged=names("diff", "--name-only", "--no-renames"),
                    untracked=names("ls-files", "--others", "--exclude-standard"))

    def guard(self):
        """Identity and custody, not scope: the source is at the slot's own path with its
        own Git directory path, still descends from the enrolled revision, and every
        changed path is a readable file, link or directory. A Git directory swapped in
        place for another clone of the same history is not detected."""
        return self.inspect(self.source_id)

    def inspect(self, expected):
        """guard() against a given identity. None, the detached state, matches nothing.
        Once a restore is committed, only the identity in the reattached record matches,
        so a supervisor restarted from older state cannot act on any other source."""
        check(expected is not None and identity(self.work) == expected, "source displaced")
        if os.path.lexists(self.e / "restoring"):
            reattached = self.e / "reattached"
            check(reattached.exists() and
                  json.loads(reattached.read_bytes())["identity"] == list(expected),
                  "restore committed")
        return self.changes_checked()

    def changes_checked(self):
        """The Git directory, lineage and change inventory of the source at self.work."""
        check(Path(self.git("rev-parse", "--absolute-git-dir")) == self.work / ".git",
              "git directory")
        check(sp.run(["git", "merge-base", "--is-ancestor", self.base, "HEAD"], cwd=self.work,
                     env=self.env, timeout=60).returncode == 0, "lineage")
        found = self.changes()
        for p in set().union(*found.values()):
            path = self.work / p
            if os.path.lexists(path):
                mode = path.lstat().st_mode
                check(stat.S_ISREG(mode) or stat.S_ISLNK(mode) or stat.S_ISDIR(mode),
                      "unexpected file type")
                if stat.S_ISREG(mode):
                    digest(path)
        return found

    def key(self, name, attempt):
        return name if attempt == 1 else f"{name}.retry{attempt}"

    def attempts(self, name):
        n = 0
        while any((self.e / (self.key(name, n + 1) + s)).exists()
                  for s in (".json", ".unknown", ".pending")):
            n += 1
        return n

    def begin(self, name, retry=False):
        """Durable intent before any effect. A repeated request is refused. A new attempt
        must say so and follows only a recorded outcome, never an unknown one."""
        check(STEP.fullmatch(name), "step name")
        check(not any(self.e.glob("*.pending")), "unknown outcome")
        n = self.attempts(name)
        if n:
            check(not (self.e / (self.key(name, n) + ".unknown")).exists(), "unreconciled")
        check(n > 0 if retry else n == 0, "retry" if retry else "duplicate")
        key = self.key(name, n + 1)
        changes = self.guard()
        self.space()
        save(self.e / (key + ".pending"), dict(head=self.git("rev-parse", "HEAD"),
                                               attempt=n + 1, changes=changes))
        return key

    def attempt(self, name, argv, limit=60, cancel=None, retry=False):
        """Run one supervised step. Returns (stdout log, event) and raises only on custody."""
        key = self.begin(name, retry)
        log = self.e / (key + ".out")
        peak, reason, observed = 0, "exit", set()
        before = resource.getrusage(resource.RUSAGE_CHILDREN)
        start = time.monotonic()
        sample = start
        samples = []
        with log.open("xb") as out, (self.e / (key + ".err")).open("xb") as err:
            child = sp.Popen(argv, env=self.env, cwd=self.work, stdin=sp.DEVNULL,
                             stdout=out, stderr=err, start_new_session=True)
            try:
                while child.poll() is None:
                    rows = host.processes(child.pid)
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
        ok = ((reason == "cancel" and child.returncode != 0) if cancel else
              (reason == "exit" and child.returncode == 0))
        event = dict(kind=name, key=key, outcome=reason, exit=child.returncode, ok=ok,
                     elapsed_ms=round((time.monotonic()-start)*1000), sampled_kib=peak,
                     child_cpu_ms=round(cpu*1000), observed=sorted(observed), group_empty=True,
                     active_samples=samples, allocated=self.space())
        event["changes"] = self.guard()
        self.events.append(event)
        save(self.e / (key + ".json"), event)
        (self.e / (key + ".pending")).unlink()
        print(key, reason, child.returncode, event["elapsed_ms"], flush=True)
        return log, event

    def run(self, name, argv, limit=60, cancel=None, retry=False):
        log, event = self.attempt(name, argv, limit, cancel, retry)
        check(event["ok"], event["key"])
        return log

    def interrupt(self, name, path, old, new):
        """Kill an on-demand supervisor after durable intent and a partial edit, before
        any receipt. It inherits this lease. The observer survives to reconcile."""
        script = ("import json, os, signal, sys\nfrom pathlib import Path\nfrom slot import Slot\n"
                  "s = Slot.attach(json.loads(sys.argv[1]))\ns.begin(sys.argv[2])\n"
                  "p = s.work / sys.argv[3]\nold = p.read_text()\n"
                  "assert old.count(sys.argv[4]) == 1\n"
                  "p.write_text(old.replace(sys.argv[4], sys.argv[5]))\n"
                  "os.kill(os.getpid(), signal.SIGKILL)\n")
        proc = sp.run([sys.executable, "-B", "-c", script, json.dumps(self.state()), name,
                       path, old, new], cwd=Path(__file__).resolve().parent,
                      pass_fds=(self.lease.fileno(),), env=self.env, timeout=10)
        check(proc.returncode == -signal.SIGKILL, "loss")
        check(refused(lambda: self.begin(name)) and refused(lambda: self.begin("another")),
              "unknown outcome admitted")
        return proc.returncode

    def reconcile(self, key):
        """The owner, after reaping and inspecting effects, retires a pending intent as
        unknown. Nothing is replayed, and the step stays closed. key is the attempt's
        record name, such as step or step.retry2."""
        pending = self.e / (key + ".pending")
        check(pending.exists(), "nothing pending")
        pending.rename(self.e / (key + ".unknown"))
        name = key.split(".retry")[0]
        check(refused(lambda: self.begin(name)) and refused(lambda: self.begin(name, True)),
              "unknown replayed")

    def checkpoint(self):
        """Recovery point for the whole source: commits beyond the base, the index and the
        working files, new and untracked ones included. Ignored files are not covered.
        One per evidence directory: a second is refused before anything is written."""
        check(not any(os.path.lexists(self.e / n) for n in CHECKPOINT), "checkpoint exists")
        inventory = self.guard()
        flags = {line[:2] for line in self.git("ls-files", "-v").splitlines()}
        check(flags <= {"H "}, "skip-worktree or assume-unchanged entries are not recoverable")
        head = self.git("rev-parse", "HEAD")
        staged, working = trees(self.work, self.env)
        files = dict(index=self.e / "index.patch", work=self.e / "work.patch")
        files["index"].write_bytes(self.git("diff", "--binary", "--full-index", head, staged,
                                            raw=True))
        files["work"].write_bytes(self.git("diff", "--binary", "--full-index", staged,
                                           working, raw=True))
        bundle = None
        if head != self.base:
            bundle = self.e / "commits.bundle"
            self.git("bundle", "create", "-q", bundle, self.base + "..HEAD")
        record = dict(base=self.base, head=head, staged=staged, working=working,
                      inventory=inventory, files=digest_files(self.work, self.env),
                      hashes=[digest(files["index"]), digest(files["work"])],
                      bundle=bundle and digest(bundle))
        save(self.e / "checkpoint", record)
        return record

    def verify_point(self, point):
        """The checkpoint's own integrity evidence: its base, bundle and patch digests."""
        check(point["base"] == self.base, "checkpoint base")
        if point["bundle"]:
            check(digest(self.e / "commits.bundle") == point["bundle"], "bundle")
        else:
            check(not os.path.lexists(self.e / "commits.bundle"), "bundle")
        check([digest(self.e / "index.patch"), digest(self.e / "work.patch")] ==
              point["hashes"], "restore")

    def restore(self):
        """Displace the source, rebuild it from the checkpoint alone in a vacant checkout,
        and prove the index and working trees, the change inventory and every working
        file's bytes, mode and link target match the record. When they cannot, as with
        eol or filter conversion or an intent-to-add entry, it refuses and the displaced
        source remains the recovery point. The branch is always candidate.

        The commit point is the restoring record. Before it, restore only reads: it
        verifies the checkpoint's digests and that the source still matches the
        checkpoint. A failure there, including failing to write the record, leaves the
        original in place and attached, and restore may be tried again. Once the record
        exists the restore is committed: the slot detaches, restore and prepare refuse
        for good, and only the identity named in the reattached record is admissible,
        even to a supervisor restarted from older state. The rebuilt source is attached
        only after every check passes and the reattached record is in place. Any
        failure after the commit point, of any kind, leaves the slot detached; the
        source, original or displaced, keeps its bytes for external recovery.

        The reattached record says the rebuilt source was verified with that identity.
        Attachment itself lives in a process; reattach() re-establishes it after a
        restart only from that record and a fresh verification."""
        point = json.loads((self.e / "checkpoint").read_bytes())
        old = self.root / "displaced"
        check(not os.path.lexists(old), "displaced exists")
        check(not os.path.lexists(self.e / "restoring"), "restore already committed")
        self.verify_point(point)
        check(self.guard() == point["inventory"] and
              self.git("rev-parse", "HEAD") == point["head"] and
              trees(self.work, self.env) == (point["staged"], point["working"]) and
              digest_files(self.work, self.env) == point["files"], "source changed")
        try:
            record(self.e / "restoring", dict(checkpoint=digest(self.e / "checkpoint"),
                                              source=self.source_id))
        finally:
            if os.path.lexists(self.e / "restoring"):
                self.source_id = None  # Committed, even if the record call then failed.
        self.work.rename(old)
        self.checkout(self.work)
        if point["bundle"]:
            self.git("fetch", "-q", "--no-tags", self.e / "commits.bundle", "HEAD")
            self.git("checkout", "-q", "-B", "candidate", "FETCH_HEAD")
        check(self.git("rev-parse", "HEAD") == point["head"], "head")
        self.verify_point(point)
        patches = [self.e / "index.patch", self.e / "work.patch"]
        if patches[0].stat().st_size:
            self.git("apply", "--index", "--whitespace=nowarn", patches[0])
        if patches[1].stat().st_size:
            self.git("apply", "--whitespace=nowarn", patches[1])
        self.verify_rebuilt(point, old)
        rebuilt = identity(self.work)
        record(self.e / "reattached", dict(identity=rebuilt, hashes=point["hashes"]))
        self.source_id = rebuilt
        return old

    def verify_rebuilt(self, point, old):
        check(trees(self.work, self.env) == (point["staged"], point["working"]) ==
              trees(old, self.env), "state")
        check(digest_files(self.work, self.env) == point["files"] ==
              digest_files(old, self.env), "bytes")
        rebuilt = identity(self.work)
        check(self.inspect_unrecorded(rebuilt) == point["inventory"], "inventory")

    def inspect_unrecorded(self, expected):
        """inspect() before the reattached record exists, for restore's own check."""
        check(identity(self.work) == expected, "source displaced")
        return self.changes_checked()

    def reattach(self):
        """After a restart, attach to the rebuilt source only if a committed restore
        recorded it and it still verifies against the checkpoint and the displaced
        source. Otherwise refuse and stay detached."""
        check(os.path.lexists(self.e / "restoring"), "no restore")
        record_ = json.loads((self.e / "reattached").read_bytes())
        point = json.loads((self.e / "checkpoint").read_bytes())
        self.verify_point(point)
        self.verify_rebuilt(point, self.root / "displaced")
        check(identity(self.work) == record_["identity"], "reattached identity")
        check(self.inspect(record_["identity"]) == point["inventory"], "inventory")
        self.source_id = record_["identity"]


def digest_files(work, env):
    """files() as one JSON-stable digest per path, for the checkpoint record."""
    return {k: v and list(v) for k, v in files(work, env).items()}
