"""Enrollment, custody, repair cycles and recovery against disposable Git repositories.

Portable: no Cargo, Node, packaging, network or macOS tools. Each test owns its own
repository, evidence directory and private root, and removes them.

    python3 -B scripts/d3-c2/test_enrollment.py
"""
import json
import os
from pathlib import Path
import shutil
import stat
import subprocess as sp
import sys
import tempfile
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parent))
import enroll  # noqa: E402
import host  # noqa: E402
import portable  # noqa: E402
import release  # noqa: E402
from slot import GIB, Slot, git_env, refused, trees  # noqa: E402

MIB = 1 << 20
ENV = git_env(host.search_path("git"))


def setUpModule():
    # The entry points run with this umask; private roots must not be group or world readable.
    unittest.addModuleCleanup(os.umask, os.umask(0o077))


def git(repo, *args):
    return sp.check_output(["git", "-c", "user.name=T", "-c", "user.email=t@example.invalid",
                            *args], cwd=repo, env=ENV).decode().strip()


class Fixture(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.tmp = Path(tmp.name).resolve()
        self.repo = self.tmp / "repo"
        self.repo.mkdir()
        git(self.repo, "init", "-q", "-b", "main")
        for name in ("AGENTS.md", "README.md", "docs/a.md", "docs/b.md"):
            (self.repo / name).parent.mkdir(exist_ok=True)
            (self.repo / name).write_text(f"# {name}\n")
        (self.repo / ".gitignore").write_text("ignored/\n")
        git(self.repo, "add", "-A")
        git(self.repo, "commit", "-qm", "base")
        self.rev = git(self.repo, "rev-parse", "HEAD")
        self.record = enroll.describe(str(self.repo), self.rev, "c-a4-test")

    def slot(self, name="e", **limits):
        limits = dict(dict(reserve=64 * MIB, ceiling=GIB, floor=32 * MIB), **limits)
        s = Slot(self.tmp / name, self.record, **limits)
        self.addCleanup(lambda: s.root.exists() and shutil.rmtree(s.root))
        self.addCleanup(s.lease.close)
        return s

    def prepared(self, **limits):
        s = self.slot(**limits)
        s.prepare()
        return s


class Enrollment(Fixture):
    def test_record(self):
        self.assertEqual(self.record["tree"], git(self.repo, "rev-parse", "HEAD^{tree}"))
        self.assertEqual(self.record["instructions"], git(self.repo, "rev-parse", "HEAD:AGENTS.md"))
        path = self.tmp / "enrollment.json"
        path.write_text(json.dumps(self.record))
        self.assertEqual(enroll.load(path), self.record)

    def test_refusals(self):
        tree = self.record["tree"]
        for repo, rev, name in [
                (str(self.repo), self.rev[:12], "a"),               # abbreviated
                (str(self.repo), "0" * 40, "a"),                    # absent
                (str(self.repo), tree, "a"),                        # a tree, not a commit
                (str(self.repo), "HEAD", "a"),                      # a ref moves
                ("repo", self.rev, "a"),                            # relative
                (str(self.tmp / "missing"), self.rev, "a"),
                (str(self.repo), self.rev, "../escape")]:
            with self.subTest(rev=rev, repo=repo, name=name), self.assertRaises(ValueError):
                enroll.describe(repo, rev, name)

    def test_edited_record(self):
        path = self.tmp / "enrollment.json"
        for field, value in [("tree", "0" * 40), ("extra", 1), ("assignment", "other")]:
            changed = dict(self.record, **{field: value})
            if field == "assignment":
                changed["assignment"] = value
                changed["tree"] = "1" * 40
            path.write_text(json.dumps(changed))
            with self.subTest(field=field), self.assertRaises(ValueError):
                enroll.load(path)

    def test_successor_revision(self):
        (self.repo / "docs/c.md").write_text("successor\n")
        git(self.repo, "add", "-A")
        git(self.repo, "commit", "-qm", "successor")
        rev = git(self.repo, "rev-parse", "HEAD")
        self.record = enroll.describe(str(self.repo), rev, "successor")
        s = self.prepared()
        self.assertEqual(s.git("rev-parse", "HEAD"), rev)
        self.assertTrue((s.work / "docs/c.md").is_file())
        owner = json.loads((s.e / "owner").read_bytes())
        self.assertEqual((owner["baseline"], owner["assignment"]), (rev, "successor"))


class Custody(Fixture):
    def test_no_path_fence(self):
        s = self.prepared()
        for i in range(12):
            path = s.work / f"pkg{i % 3}/deep/file{i}.txt"
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text(str(i))
        for name in ("README.md", "docs/a.md", "docs/b.md"):
            (s.work / name).write_text("changed\n")
        s.git("add", "docs")
        found = s.guard()
        self.assertEqual(len(found["untracked"]), 12)
        self.assertEqual(found["staged"], ["docs/a.md", "docs/b.md"])
        self.assertEqual(found["unstaged"], ["README.md"])

    def test_displaced_or_foreign_source(self):
        s = self.prepared()
        s.git("checkout", "-q", "--orphan", "elsewhere")
        s.git("-c", "user.name=T", "-c", "user.email=t@example.invalid",
              "commit", "-qm", "unrelated", "--allow-empty")
        self.assertTrue(refused(s.guard))
        s.git("checkout", "-q", "candidate")
        s.guard()
        s.work.rename(s.root / "moved")
        self.assertTrue(refused(s.guard))

    def test_capacity_refuses_before_intent(self):
        s = self.prepared(ceiling=1)
        self.assertTrue(refused(lambda: s.begin("step")))
        self.assertFalse(list(s.e.glob("*.pending")))

    def test_lease_is_exclusive(self):
        s = self.prepared()
        with self.assertRaises(FileExistsError):
            Slot(s.e, self.record, reserve=0)


class Repair(Fixture):
    def test_failed_check_correction_and_repeat(self):
        s = self.prepared()
        (s.work / "flag").write_text("bad")
        _, first = s.attempt("check", ["sh", "-c", "test \"$(cat flag)\" = good"])
        self.assertFalse(first["ok"])
        self.assertEqual(first["key"], "check")
        self.assertTrue(refused(lambda: s.begin("check")))      # Same request, no replay.
        (s.work / "flag").write_text("good")
        s.run("check", ["sh", "-c", "test \"$(cat flag)\" = good"], retry=True)
        s.run("check", ["true"], retry=True)                     # Repeated verification.
        self.assertEqual(sorted(p.name for p in s.e.glob("check*.json")),
                         ["check.json", "check.retry2.json", "check.retry3.json"])
        self.assertTrue(refused(lambda: s.begin("never", retry=True)))
        self.assertTrue(refused(lambda: s.begin("Bad.Name")))

    def test_unknown_outcome_holds_only_its_step(self):
        s = self.prepared()
        s.interrupt("edit", "README.md", "# README.md", "# READ")
        self.assertTrue(refused(lambda: s.begin("other")))       # Pending blocks dispatch.
        self.assertEqual((s.work / "README.md").read_text(), "# READ\n")
        s.reconcile("edit")
        self.assertTrue(refused(lambda: s.begin("edit", retry=True)))
        s.run("other", ["true"])                                 # Independent work resumes.

    def test_deadline_reaps_the_group(self):
        s = self.prepared()
        _, event = s.attempt("slow", ["sh", "-c", "sleep 30 & sleep 30"], limit=1)
        self.assertEqual((event["outcome"], event["ok"]), ("deadline", False))
        self.assertTrue(event["group_empty"])


class Recovery(Fixture):
    def edit(self, s):
        (s.work / "docs/a.md").write_text("trailing   \n")              # unstaged
        (s.work / "docs/b.md").write_text("staged\n")
        s.git("add", "docs/b.md")
        (s.work / "docs/b.md").write_text("staged then edited\n")       # both
        s.git("rm", "-q", "--cached", "README.md")                       # untracked again
        s.git("rm", "-q", "AGENTS.md")                                   # deleted
        new = s.work / "new/deeper"
        new.mkdir(parents=True)
        (new / "blob.bin").write_bytes(bytes(range(256)))
        (new / "tool.sh").write_text("#!/bin/sh\n")
        (new / "tool.sh").chmod(0o755)
        (new / "link").symlink_to("blob.bin")
        (s.work / "ignored").mkdir()
        (s.work / "ignored/cache").write_text("not recovered")

    def test_round_trip_with_commits(self):
        s = self.prepared()
        (s.work / "docs/c.md").write_text("committed\n")
        s.git("add", "docs/c.md")
        s.git("-c", "user.name=T", "-c", "user.email=t@example.invalid", "commit", "-qm", "c")
        self.edit(s)
        before = s.guard()
        point = s.checkpoint()
        self.assertTrue(point["bundle"])
        old = s.restore()
        self.assertEqual(s.guard(), before)
        self.assertEqual(trees(s.work, s.env), trees(old, s.env))
        tool = s.work / "new/deeper/tool.sh"
        self.assertTrue(tool.stat().st_mode & stat.S_IXUSR)
        self.assertEqual((s.work / "docs/a.md").read_text(), "trailing   \n")
        self.assertTrue((s.work / "new/deeper/link").is_symlink())
        self.assertFalse((s.work / "ignored").exists())           # Stated limit.

    def test_clean_source(self):
        s = self.prepared()
        point = s.checkpoint()
        self.assertEqual((point["bundle"], point["staged"]), (None, self.record["tree"]))
        s.restore()

    def test_tampered_checkpoint_is_refused(self):
        s = self.prepared()
        self.edit(s)
        s.checkpoint()
        with (s.e / "work.patch").open("ab") as f:
            f.write(b"\n")
        with self.assertRaises(ValueError):
            s.restore()
        self.assertTrue((s.root / "displaced").is_dir())          # Original preserved.


class ReviewFindings(Fixture):
    """Regressions for the independent review of e4a7132."""

    def test_conversion_is_refused_not_reported_exact(self):
        (self.repo / ".gitattributes").write_text("* text=auto\n")
        git(self.repo, "add", "-A")
        git(self.repo, "commit", "-qm", "attributes")
        self.record = enroll.describe(str(self.repo), git(self.repo, "rev-parse", "HEAD"), "eol")
        s = self.prepared()
        (s.work / "crlf.txt").write_bytes(b"line1\r\nline2\r\n")
        s.checkpoint()
        with self.assertRaisesRegex(ValueError, "bytes"):
            s.restore()
        self.assertEqual((s.root / "displaced/crlf.txt").read_bytes(), b"line1\r\nline2\r\n")

    def test_intent_to_add_is_refused(self):
        s = self.prepared()
        (s.work / "new.txt").write_text("x\n")
        s.git("add", "-N", "new.txt")
        s.checkpoint()
        with self.assertRaisesRegex(ValueError, "inventory"):
            s.restore()

    def test_inventory_refusal_detaches(self):
        s = self.prepared()
        (s.work / "new.txt").write_text("x\n")
        s.git("add", "-N", "new.txt")
        s.checkpoint()
        self.assertTrue(refused(s.restore))
        self.assertTrue(refused(lambda: s.begin("next")))

    def test_index_flags_are_refused(self):
        s = self.prepared()
        s.git("update-index", "--skip-worktree", "README.md")
        with self.assertRaisesRegex(ValueError, "skip-worktree"):
            s.checkpoint()

    def test_file_replaced_by_directory(self):
        s = self.prepared()
        (s.work / "README.md").unlink()
        (s.work / "README.md").mkdir()
        (s.work / "README.md/index.md").write_text("moved\n")
        before = s.guard()
        self.assertIn("README.md/index.md", before["untracked"])
        s.checkpoint()
        s.restore()
        self.assertEqual((s.work / "README.md/index.md").read_text(), "moved\n")

    def test_non_utf8_name(self):
        s = self.prepared()
        name = os.fsdecode(b"caf\xe9.txt")
        (s.work / name).write_text("bytes\n")
        self.assertIn(name, s.guard()["untracked"])
        s.checkpoint()
        s.restore()
        self.assertTrue((s.work / name).is_file())

    def test_reconcile_a_retry(self):
        s = self.prepared()
        s.attempt("edit", ["false"])
        self.assertEqual(s.begin("edit", retry=True), "edit.retry2")   # Its owner is lost.
        s.reconcile("edit.retry2")
        self.assertTrue((s.e / "edit.retry2.unknown").exists())
        self.assertTrue(refused(lambda: s.begin("edit", retry=True)))

    def test_search_path_keeps_system_last(self):
        path = host.search_path("git", "python3").split(":")
        self.assertEqual(path[-len(host.SYSTEM):], host.SYSTEM)
        self.assertEqual(len(path), len(set(path)))


class Portable(Fixture):
    def test_portable_run_then_release(self):
        s = self.slot("run", reserve=64 * MIB, ceiling=GIB, floor=32 * MIB)
        with patch.dict(os.environ):
            os.environ.pop("D3_CARGO_HOME", None)
            portable.qualify(s)
        result = json.loads((s.e / "result").read_bytes())
        self.assertEqual(result["cargo"], "skipped: D3_CARGO_HOME unset")
        self.assertIn("d3-portable/blob.bin", result["changed"])
        self.assertIn("whitespace.retry2", [c["key"] for c in result["checks"]])
        s.lease.close()
        if shutil.which("lsof") is None and not host.MAC:
            self.skipTest("lsof unavailable: release fails closed")
        self.assertTrue(refused(lambda: release.release(s.e, s.root.parent / "other", False)))
        release.release(s.e, s.root, False)
        self.assertFalse(s.root.exists())
        self.assertTrue(refused(lambda: release.release(s.e, s.root, False)))


if __name__ == "__main__":
    unittest.main()
