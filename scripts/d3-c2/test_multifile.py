"""Offline C-A4.1 scenario. Use a fresh private directory outside the checkout.

    scripts/heavy python3 -B scripts/d3-c2/test_multifile.py "$E"

The fixture asks for an inclusive eight-byte label limit. The test author supplies
the edits and one explicit repair. No provider, desktop, or Engine runs here.
Retain the seed, disposable slot (see evidence/owner), and receipts for review.
"""
import json
import os
from pathlib import Path
import sys

import enroll
import host
from inputs import check, digest
from slot import GIB, Slot, git_env, git_in, save, trees

AUTHOR = ["-c", "user.name=Offline fixture", "-c", "user.email=fixture@example.invalid"]
LABEL = "def fits(text, limit):\n    return len(text) < limit\n"
PARTIAL = LABEL.replace("<", "<=")
FIXED = PARTIAL.replace("len(text)", "len(text.encode('utf-8'))")
PYTHON = [sys.executable, "-I", "-B", "-c"]
# Outside the specimen, identical before and after repair. Keep the boundary
# cases independent of both the edited configuration and the implementation.
VERIFY = PYTHON + ["""
from pathlib import Path
from runpy import run_path

limit = int(Path("limit.txt").read_text())
fits = run_path("label.py")["fits"]
if limit != 8 or not fits("12345678", limit) or fits("123456789", limit):
    raise SystemExit("ASCII boundary")
if not fits("éééé", limit) or fits("ééééa", limit):
    raise SystemExit("UTF-8 boundary")
print("both boundaries passed")
"""]


def seed(repo):
    repo.mkdir()
    env = git_env(host.search_path("git"))
    git_in(repo, env, "init", "-q", "-b", "fixture")
    (repo / "limit.txt").write_text("4\n")
    (repo / "label.py").write_text(LABEL)
    git_in(repo, env, "add", "limit.txt", "label.py")
    git_in(repo, env, *AUTHOR, "commit", "-qm", "Start with exclusive character limit")
    return enroll.describe(str(repo), git_in(repo, env, "rev-parse", "HEAD"), "label-limit")


def expect_refusal(reason, action):
    try:
        action()
    except ValueError as exc:
        if str(exc) == reason:
            return
        raise
    raise AssertionError("unexpected admission: " + reason)


def repair(s):
    # This scenario grants one correction. Slot itself permits explicit retries
    # of recorded failures and does not set a global assignment budget.
    check(s.attempts("repair") == 0, "repair spent")
    check(s.attempts("verify") == 1, "verification count")
    failure = json.loads((s.e / "verify.json").read_bytes())
    check(failure["outcome"] == "exit" and failure["exit"] == 1 and
          (s.e / "verify.err").read_text() == "UTF-8 boundary\n", "wrong failure")
    check((s.work / "label.py").read_text() == PARTIAL, "changed source")
    s.run("repair", PYTHON + ["from pathlib import Path; import sys; "
                              "Path('label.py').write_text(sys.argv[1])", FIXED])
    log = s.run("verify", VERIFY, retry=True)
    check(log.read_text() == "both boundaries passed\n", "missing verdict")


def exercise(s):
    s.prepare()
    (s.work / "limit.txt").write_text("8\n")
    s.git("add", "limit.txt")
    s.interrupt("edit", "label.py", " < ", " <= ")
    expect_refusal("unknown outcome", lambda: s.begin("verify"))
    check((s.work / "label.py").read_text() == PARTIAL, "partial edit missing")
    s.reconcile("edit")
    _, failed = s.attempt("verify", VERIFY)
    check(not failed["ok"], "expected red check")
    expect_refusal("duplicate", lambda: s.begin("verify"))
    point = s.checkpoint()
    check(point["inventory"] == dict(committed=[], staged=["limit.txt"],
                                     unstaged=["label.py"], untracked=[]), "inventory")
    prior = s.state()
    s.restore()
    # Simulate a new attachment from pre-displacement state under the same lease.
    restored = Slot.attach(prior)
    expect_refusal("source displaced", restored.guard)
    restored.reattach()
    check(trees(restored.work, restored.env) == (point["staged"], point["working"]),
          "restored content")
    for retry in (False, True):
        expect_refusal("unreconciled", lambda: restored.begin("edit", retry=retry))
    repair(restored)
    expect_refusal("repair spent", lambda: repair(restored))
    check(restored.attempts("verify") == 2 and restored.attempts("edit") == 1 and
          restored.attempts("repair") == 1, "unexpected attempt")
    check(restored.guard() == point["inventory"], "unexpected delta")
    restored.git("diff", "--check", restored.base)
    tested = trees(restored.work, restored.env)[1]
    restored.git("add", "label.py")
    restored.git(*AUTHOR, "commit", "-qm", "Limit labels to eight UTF-8 bytes inclusive")
    check(not restored.git("status", "--porcelain", "--ignored"), "dirty candidate")
    check(restored.git("rev-parse", "HEAD^{tree}") == tested, "untested candidate")
    check((s.e / "edit.unknown").is_file() and not any(s.e.glob("*.pending")),
          "lost or unresolved receipt")
    patch = s.e / "review.diff"
    patch.write_bytes(restored.git("diff", "--binary", restored.base, "HEAD", raw=True))
    save(s.e / "result", dict(base=s.base, candidate=restored.git("rev-parse", "HEAD"),
                              tree=restored.git("rev-parse", "HEAD^{tree}"),
                              inventory=point["inventory"], diff=digest(patch),
                              checkpoint=digest(s.e / "checkpoint"), edit="unknown",
                              checks=s.events + restored.events, allocated=s.space()))


if __name__ == "__main__":
    os.umask(0o077)
    out = Path(sys.argv[1]).resolve()
    check(not out.is_relative_to(Path(__file__).resolve().parents[2]), "use external evidence")
    out.mkdir(mode=0o700)
    slot = Slot(out / "evidence", seed(out / "seed"), reserve=3 * GIB,
                ceiling=2 * GIB, floor=GIB)
    try:
        exercise(slot)
        print("PASS recovered two files, unknown edit closed, one repair, two checks")
    finally:
        slot.lease.close()
