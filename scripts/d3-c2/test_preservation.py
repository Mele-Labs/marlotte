"""Preservation controls on synthetic sources only. Run with a fresh external E.

    scripts/heavy python3 -B scripts/d3-c2/test_preservation.py "$E"

The harness owns the explicit path selection and repair budget. No Engine,
desktop, or provider. Retain each slot and its evidence for inspection.
"""
import os
from pathlib import Path
import sys
from unittest.mock import patch

import enroll
import host
from inputs import check, digest
from slot import GIB, Slot, git_env, git_in, save, trees
from test_multifile import AUTHOR, FIXED, PARTIAL, VERIFY, expect_refusal, repair, seed

OWN = ("label.py", "limit.txt")
OTHER = ("both.bin", "notes", "staged", "local", "shortcut")


def prepare(repo):
    seed(repo)
    env = git_env(host.search_path("git"))
    for name in ("both.bin", "notes"):
        (repo / name).write_bytes(b"original\n")
    git_in(repo, env, "add", "both.bin", "notes")
    git_in(repo, env, *AUTHOR, "commit", "-qm", "Unrelated baseline")
    return git_in(repo, env, "rev-parse", "HEAD")


def unrelated(s):
    (s.work / "both.bin").write_bytes(b"staged\x00\xff\r\n")
    (s.work / "staged").write_bytes(b"new in index\n")
    (s.work / "staged").chmod(0o700)
    s.git("add", "both.bin", "staged")
    (s.work / "both.bin").write_bytes(b"working\x00\xfe\n")
    (s.work / "notes").write_bytes(b"unstaged\r\n")
    (s.work / "local").write_bytes(bytes(range(256)))
    (s.work / "local").chmod(0o700)
    (s.work / "shortcut").symlink_to("local")
    check(s.guard() == dict(committed=[], staged=["both.bin", "staged"],
                            unstaged=["both.bin", "notes"], untracked=["local", "shortcut"]),
          "pre-existing inventory")


def snapshot(s, work):
    """Compare real working bytes and modes separately from exact Git index entries."""
    def read(path):
        return (path.lstat().st_mode, os.readlink(path) if path.is_symlink() else path.read_bytes())

    return dict(index=s.git("ls-files", "--stage", "-z", "--", *OTHER, cwd=work, raw=True),
                status=s.git("status", "--porcelain", "-zuall", "--", *OTHER, cwd=work, raw=True),
                indexed={p: s.git("show", ":" + p, cwd=work, raw=True)
                         for p in ("both.bin", "notes", "staged")},
                files={p: read(work / p) for p in OTHER})


def review(s):
    check(s.git("diff", "--name-only", s.base, "HEAD").splitlines() == list(OWN),
          "candidate contamination")
    check(s.git("show", "HEAD:label.py") == FIXED.rstrip() and
          s.git("show", "HEAD:limit.txt") == "8", "wrong candidate")
    full = s.git("diff", "--binary", s.base, "HEAD", raw=True)
    check(full == s.git("diff", "--binary", s.base, "HEAD", "--", *OWN, raw=True),
          "review contamination")
    return full


def exercise(s, case):
    s.prepare()
    unrelated(s)
    before = snapshot(s, s.work)
    save(s.e / "before", dict(index=before["index"].hex(), status=before["status"].hex(),
                               indexed={p: v.hex() for p, v in before["indexed"].items()},
                               files={p: [m, v.hex() if isinstance(v, bytes) else v]
                                      for p, (m, v) in before["files"].items()}))

    def preserved(work):
        check(snapshot(s, work) == before, "unrelated work changed")

    if case == "success":
        # Make the index match the working copy without changing a working byte.
        entry = s.git("ls-files", "--stage", "--", "both.bin").split()
        s.git("add", "both.bin")
        expect_refusal("unrelated work changed", lambda: preserved(s.work))
        s.git("update-index", "--cacheinfo", entry[0], entry[1], "both.bin")
        (s.work / "local").chmod(0o600)
        expect_refusal("unrelated work changed", lambda: preserved(s.work))
        (s.work / "local").chmod(0o700)
        preserved(s.work)

    (s.work / "limit.txt").write_text("8\n")
    (s.work / "label.py").write_text(PARTIAL)
    s.git("add", "limit.txt")
    _, bad = s.attempt("verify", VERIFY)
    check(bad["exit"] == 1 and (s.e / "verify.err").read_text() == "UTF-8 boundary\n",
          "unexpected failure")
    preserved(s.work)
    if case == "success":
        repair(s)
    else:
        # The repair wrote its effect but its supervisor died before a receipt.
        s.interrupt("repair", "label.py", "len(text)", "len(text.encode('utf-8'))")
        expect_refusal("unknown outcome", lambda: s.begin("verify", retry=True))
        check((s.work / "label.py").read_text() == FIXED, "inspect effect")
        preserved(s.work)
        s.reconcile("repair")
        point = s.checkpoint()
        prior = s.state()
        if case == "failed-restore":
            # Corrupt only the new copy after patch application, before attachment.
            verify = s.verify_rebuilt

            def damage(record, old):
                (s.work / "shortcut").unlink()
                (s.work / "shortcut").symlink_to("notes")
                expect_refusal("unrelated work changed", lambda: preserved(s.work))
                verify(record, old)

            with patch.object(s, "verify_rebuilt", damage):
                expect_refusal("state", s.restore)
            old = s.root / "displaced"
            preserved(old)
            check(trees(old, s.env) == (point["staged"], point["working"]), "displaced trees")
            check(s.source_id is None and not (s.e / "reattached").exists(), "attached")
            expect_refusal("source displaced", Slot.attach(prior).guard)
            expect_refusal("displaced exists", s.restore)
            expect_refusal("source displaced", lambda: s.begin("verify", retry=True))
            expect_refusal("unreconciled", lambda: s.begin("repair", retry=True))
            check(s.git("rev-parse", "HEAD") == s.base and not (s.e / "review.diff").exists(),
                  "failed restore produced candidate")
            return "detached, original preserved"
        old = s.restore()
        preserved(old)
        current = Slot.attach(prior)
        expect_refusal("source displaced", current.guard)
        current.reattach()
        preserved(current.work)
        for retry in (False, True):
            expect_refusal("unreconciled", lambda: current.begin("repair", retry=retry))
        check((s.e / "repair.unknown").is_file() and not (s.e / "repair.json").exists(),
              "invented receipt")
        # Verify independently. A passing check never promotes the unknown repair.
        log = current.run("verify", VERIFY, retry=True)
        check(log.read_text() == "both boundaries passed\n", "verification")
        s.events.extend(current.events)
        s = current
    expect_refusal("repair spent", lambda: repair(s))
    check(s.attempts("repair") == 1 and s.attempts("verify") == 2, "attempt counts")
    s.guard()
    preserved(s.work)
    # Demonstrate that an unrestricted staged diff would include unrelated work.
    check(s.git("diff", "--cached", "--name-only", s.base).splitlines() ==
          ["both.bin", "limit.txt", "staged"], "missing contamination control")
    s.git(*AUTHOR, "commit", "-qm", "Limit labels to eight bytes", "--only", "--", *OWN)
    preserved(s.work)
    (s.e / "review.diff").write_bytes(review(s))
    return s.git("rev-parse", "HEAD")


if __name__ == "__main__":
    os.umask(0o077)
    out = Path(sys.argv[1]).resolve()
    check(not out.is_relative_to(Path(__file__).resolve().parents[2]), "external evidence")
    out.mkdir(mode=0o700)
    repo = out / "seed"
    base = prepare(repo)
    for case in ("success", "recovered", "failed-restore"):
        slot = Slot(out / case, enroll.describe(str(repo), base, case),
                    reserve=3 * GIB, ceiling=2 * GIB, floor=GIB)
        try:
            outcome = exercise(slot, case)
            check(not any(slot.e.glob("*.pending")), "pending")
            diff = slot.e / "review.diff"
            save(slot.e / "result", dict(
                case=case, outcome=outcome, checks=slot.events,
                repair_unknown=(slot.e / "repair.unknown").is_file(),
                diff=digest(diff) if diff.exists() else None, allocated=slot.space()))
            print("PASS", case, outcome)
        finally:
            slot.lease.close()
    check((out / "success/review.diff").read_bytes() ==
          (out / "recovered/review.diff").read_bytes(), "different review")
