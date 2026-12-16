"""Explicit retirement only for completed, private, synthetic C2 runs, macOS or portable.

Evidence written before C-A4.0 lacks the enrollment and checkpoint fields this reads and
is refused. Retire it with release.py from 5e868896e07b9dee92426ae02ca42d9d265dbe0a.

Known limits, recorded in C-A4.1:
- Verifying the displaced source computes its trees, which writes loose objects and a
  temporary index into displaced/.git and refreshes object times before any decision.
  No working file changes and nothing is removed until every check has passed.
- The checkpoint's change inventory is not compared here; trees and per-file digests
  are. Ignored files in source/ make release refuse. Ignored files elsewhere in the
  root, such as displaced/ and target/, are not verified and are removed with it,
  consistent with the checkpoint, which does not cover them."""
import fcntl
import json
import os
from pathlib import Path
import re
import shutil
import subprocess as sp
import sys
import time

import host
from slot import allocated, check, digest, digest_files, git_env, identity, save, trees


def release(e, expected, keep):
    start = time.monotonic()
    identity(e)
    with (e / "lease").open() as lease:
        fcntl.flock(lease, fcntl.LOCK_EX | fcntl.LOCK_NB)
        record = json.loads((e / "owner").read_bytes())
        outcome = json.loads((e / "result").read_bytes())
        root = Path(record["root"])
        pattern = re.escape(str(host.scratch() / host.PREFIX)) + r"[\w-]+"
        check(root == expected and re.fullmatch(pattern, str(root))
              and identity(root) == record["identity"]
              and record["baseline"] == record["enrollment"]["revision"] == outcome["baseline"]
              and e.name == record["run"] and not any(e.glob("*.pending"))
              and all(item["group_empty"] for item in outcome["checks"]), "ownership")
        check(not (e / "release").exists() and not (e / "disposition").exists(), "already decided")
        if outcome.get("kind") != "portable":  # Only a portable run lacks the preview.
            check(digest(root / "candidate/manifest") == outcome["preview"]["sha256"], "preview")
            check((e / "capture.png").is_file(), "proof")
        check((e / "candidate.bundle").is_file(), "proof")
        point = json.loads((e / "checkpoint").read_bytes())
        check([digest(e / p) for p in ("index.patch", "work.patch")] == point["hashes"],
              "checkpoint")
        def git(*args, tree="source", raw=False):
            data = sp.check_output(["git", "--no-optional-locks", "-C", root / tree, *args],
                                   env={"PATH": os.environ["PATH"], "GIT_CONFIG_GLOBAL": "/dev/null",
                                        "GIT_CONFIG_NOSYSTEM": "1"})
            return data if raw else data.decode().removesuffix("\n")
        check(git("rev-parse", "HEAD") == outcome["candidate"]
              and not git("status", "--porcelain", "--ignored"), "source changed")
        git("bundle", "verify", e / "candidate.bundle")
        # The displaced source still holds exactly the checkpointed work, untracked included.
        check(git("rev-parse", "HEAD", tree="displaced") == point["head"] and
              list(trees(root / "displaced", git_env(os.environ["PATH"]))) ==
              [point["staged"], point["working"]] and
              digest_files(root / "displaced", git_env(os.environ["PATH"])) ==
              point["files"], "displaced source")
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
        check(host.idle(root), "activity")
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
