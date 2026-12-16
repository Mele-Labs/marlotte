"""Explicit retirement only for the completed, private, synthetic C2 runs."""
import fcntl
import json
import os
from pathlib import Path
import re
import shutil
import subprocess as sp
import sys
import time

from slot import BASE, allocated, check, digest, identity, save


def release(e, expected, keep):
    start = time.monotonic()
    identity(e)
    with (e / "lease").open() as lease:
        fcntl.flock(lease, fcntl.LOCK_EX | fcntl.LOCK_NB)
        record = json.loads((e / "owner").read_bytes())
        outcome = json.loads((e / "result").read_bytes())
        root = Path(record["root"])
        check(root == expected and re.fullmatch(r"/private/tmp/d21-c2-[\w-]+", str(root))
              and identity(root) == record["identity"] and record["baseline"] == BASE
              and e.name == record["assignment"] and not any(e.glob("*.pending"))
              and all(item["group_empty"] for item in outcome["checks"]), "ownership")
        check(not (e / "release").exists() and not (e / "disposition").exists(), "already decided")
        manifest = root / "candidate/manifest"
        check(digest(manifest) == outcome["preview"]["sha256"], "preview")
        check((e / "candidate.bundle").is_file() and (e / "capture.png").is_file(), "proof")
        check([digest(e / p) for p in ("index.patch", "work.patch")] ==
              json.loads((e / "checkpoint").read_bytes())["hashes"], "checkpoint")
        def git(*args, tree="source", raw=False):
            data = sp.check_output(["git", "--no-optional-locks", "-C", root / tree, *args],
                                   env={"PATH": os.environ["PATH"], "GIT_CONFIG_GLOBAL": "/dev/null",
                                        "GIT_CONFIG_NOSYSTEM": "1"})
            return data if raw else data.decode().removesuffix("\n")
        check(git("rev-parse", "HEAD") == outcome["candidate"]
              and not git("status", "--porcelain", "--ignored"), "source changed")
        git("bundle", "verify", e / "candidate.bundle")
        check(git("rev-parse", "HEAD", tree="displaced") == BASE and
              not git("ls-files", "--others", tree="displaced"), "displaced source")
        for name, opts in [("index", ["--cached"]), ("work", [])]:
            check(git("diff", "--binary", "--full-index", *opts, tree="displaced", raw=True) ==
                  (e / (name + ".patch")).read_bytes(), "new work")
        check(git("bundle", "list-heads", e / "candidate.bundle") ==
              outcome["candidate"] + " refs/heads/candidate" and
              digest(e / "candidate.bundle") == outcome["bundle"], "bundle integrity")
        allowed = {"aborted", "candidate", "displaced", "initial", "preview", "repeat",
                   "source", "target", "tools", "controls"}
        check({p.name for p in root.iterdir()} <= allowed, "unclassified")
        for parent, dirs, files in os.walk(root):
            for name in dirs + files:
                st = (Path(parent) / name).lstat()
                check(st.st_uid == os.getuid() and st.st_dev == record["identity"][0], "boundary")
        live = sp.run(["/usr/sbin/lsof", "-nP", "+D", root], capture_output=True, timeout=60)
        check(live.returncode == 1 and not live.stdout and not live.stderr, "activity")
        retain = {"source", "candidate", "preview"} if keep else set()
        before = allocated(root)
        save(e / "disposition", dict(assigned=before, retain=sorted(retain)))
        check(identity(root) == record["identity"], "changed root")
        for p in root.iterdir():
            if p.name not in retain:
                check(not p.is_symlink(), "unexpected top link")
                if p.is_dir():
                    shutil.rmtree(p)
                else:
                    p.unlink()
        if not keep:
            root.rmdir()
        check(root.exists() == keep, "release")
        result = dict(before=before, after=allocated(root) if keep else 0,
                      free=shutil.disk_usage(e).free, evidence=allocated(e),
                      elapsed_ms=round(1000*(time.monotonic()-start)))
        save(e / "release", result)
        print(result)


if __name__ == "__main__":
    _, evidence, expected, decision = sys.argv
    check(decision in ("retain-preview", "release"), "decision")
    release(Path(evidence), Path(expected), decision == "retain-preview")
