"""Portable D3-C2 controls for one enrolled revision, on Linux or macOS.

No packaging, signing, app launch, provider, network, installation or adoption. The edits
are synthetic and content-agnostic: ordinary multi-file development, a failed check, its
correction and a repeated check, a lost supervisor, and recovery of the whole source.

    python3 -B scripts/d3-c2/enroll.py "$REPOSITORY" "$REVISION" "$ASSIGNMENT" "$D3_ENROLLMENT"
    scripts/heavy python3 -B scripts/d3-c2/portable.py "$E"

With D3_CARGO_HOME set to a provisioned offline Cargo home, it also runs the enrolled
revision's crate-boundary check and the marlotte-engine-api tests.
"""
import json
import os
from pathlib import Path
import sys
import time

from enroll import load
from inputs import check, digest
from slot import GIB, Slot, refused, save

AREA = "d3-portable"
MARK = "Synthetic portable edit."


def append(s, path, text):
    with (s.work / path).open("a") as f:
        f.write(text)


def develop(s):
    """Edit, stage, delete and add across several files, as ordinary development does."""
    texts = [p for p in s.git("ls-files", "-z", "--", "*.md").split("\0")
             if p and (s.work / p).is_file() and not (s.work / p).is_symlink()]
    check(len(texts) >= 3, "three tracked text files")
    unstaged, staged, deleted = texts[:3]
    append(s, unstaged, "\n" + MARK + "  \n")  # Trailing spaces: the first check fails.
    append(s, staged, "\nSynthetic staged edit.\n")
    s.git("add", "--", staged)
    s.git("rm", "-q", "--", deleted)
    area = s.work / AREA
    area.mkdir()
    (area / "notes.txt").write_text("Untracked note.\n")
    (area / "blob.bin").write_bytes(bytes(range(256)) * 4)
    (area / "run.sh").write_text("#!/bin/sh\nexit 0\n")
    (area / "run.sh").chmod(0o755)
    (area / "link").symlink_to("notes.txt")
    found = s.guard()
    check(found["unstaged"] == [unstaged] and found["staged"] == sorted([staged, deleted])
          and len(found["untracked"]) == 4, "inventory")
    return unstaged


def correct(s, path):
    text = (s.work / path).read_text()
    check(text.count(MARK + "  \n") == 1, "correction")
    (s.work / path).write_text(text.replace(MARK + "  \n", MARK + "\n"))


def cargo(s):
    if "D3_CARGO_HOME" not in os.environ:
        return "skipped: D3_CARGO_HOME unset"
    s.run("deps", ["scripts/check-engine-deps"], 120)
    s.run("engine-api", ["cargo", "test", "--frozen", "-j2", "-p", "marlotte-engine-api"], 900)
    return "ran"


def qualify(s):
    start = time.monotonic()
    s.prepare()
    save(s.e / "preparation", dict(elapsed_ms=round((time.monotonic()-start)*1000),
                                   allocated=s.space()))
    s.run("sampler", [sys.executable, "-B", Path(__file__).with_name("test_sampler.py").resolve()])
    if (s.work / "scripts/check-guidance").is_file():
        s.run("guidance", ["scripts/check-guidance"])
    rust = cargo(s)
    path = develop(s)
    # A failed check is an outcome, not a custody failure. Correct it and check again.
    _, failed = s.attempt("whitespace", ["git", "diff", "--check"])
    check(not failed["ok"] and failed["exit"] != 0, "failed check")
    check(refused(lambda: s.begin("whitespace")), "replay admitted")
    correct(s, path)
    s.run("whitespace", ["git", "diff", "--check"], retry=True)
    check(refused(lambda: s.begin("first-check", retry=True)), "retry without an attempt")
    s.interrupt("lost", path, MARK, MARK[:-1])
    s.reconcile("lost")
    correct_lost = (s.work / path).read_text()
    check(correct_lost.count(MARK[:-1] + "\n") == 1, "partial")
    (s.work / path).write_text(correct_lost.replace(MARK[:-1] + "\n", MARK + "\n"))
    before = s.guard()
    restore_start = time.monotonic()
    point = s.checkpoint()
    s.restore()
    check(s.guard() == before, "inventory after recovery")
    save(s.e / "restore-time", round(1000 * (time.monotonic() - restore_start)))
    s.guard()
    s.git("add", "--all")
    s.git("-c", "user.name=Offline fixture", "-c", "user.email=fixture@example.invalid",
          "commit", "-qm", "Exercise portable multi-file development")
    check(not s.git("status", "--porcelain"), "dirty")
    s.run("candidate-check", ["git", "diff", "--check", s.base, "HEAD"])
    head = s.git("rev-parse", "HEAD")
    s.git("bundle", "create", "-q", s.e / "candidate.bundle", s.base + "..candidate")
    s.git("bundle", "verify", "-q", s.e / "candidate.bundle")
    s.git("fetch", "-q", s.e / "candidate.bundle", "candidate", cwd=s.root / "displaced")
    check(s.git("rev-parse", "FETCH_HEAD", cwd=s.root / "displaced") == head, "bundle")
    save(s.e / "result", dict(
        kind="portable", baseline=s.base, candidate=head, tree=s.git("rev-parse", "HEAD^{tree}"),
        changed=s.git("diff", "--name-only", "--no-renames", s.base).splitlines(),
        checks=s.events, cargo=rust, checkpoint=digest(s.e / "checkpoint"),
        recovered=point["working"], bundle=digest(s.e / "candidate.bundle"),
        usage=s.space(), host=sys.platform,
        elapsed_ms=round((time.monotonic()-start)*1000)))


if __name__ == "__main__":
    os.umask(0o077)
    qualify(Slot(Path(sys.argv[1]), load(os.environ["D3_ENROLLMENT"]),
                 reserve=3 * GIB, ceiling=2 * GIB, floor=1 * GIB))
