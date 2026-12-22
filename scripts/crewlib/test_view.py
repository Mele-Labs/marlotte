"""python3 -IB scripts/crewlib/test_view.py /absolute/staged/bin"""
import fcntl
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import unittest

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from protocol import Session, load, sha
from roles import check_summary, completed_cases

BIN = Path(sys.argv.pop(1)).resolve(strict=True)
VIEW = HERE.parent / "voyage-view"
OP = HERE.parent / "marlotte-work"
os.umask(0o077)


class View(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory(prefix="view-test-")
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name).resolve() / "op"
        stage = self.root.parent / "stage"
        (stage / "crewlib").mkdir(parents=True)
        for name in ("voyage-view", "voyage-offline", "crewlib/protocol.py", "crewlib/roles.py"):
            shutil.copy(VIEW.parent / name, stage / name)
        self.reader = stage / VIEW.name
        output = self.operator("plan", "--bin", BIN, "--goal", "Review location",
                               "--checks", "location", "accounts", "startup")
        self.digest = output.split("Approval digest ")[1].strip()
        self.config = load(self.root / "plan.json")

    def operator(self, verb, *args):
        return subprocess.check_output([OP, verb, self.root, *args], text=True, timeout=90)

    def view(self, held=False, folder=BIN, inspect=False):
        child = subprocess.run([sys.executable, "-I", "-B", self.reader, self.root, "--bin", folder,
                                *(["--inspect-interruption"] if inspect else [])], capture_output=True,
                               text=True, timeout=20, cwd=self.root,
                               env=dict(os.environ, TMPDIR=str(self.root)))
        self.assertEqual(child.stderr, "")
        self.assertEqual(child.returncode, 2 if held else 0, child.stdout)
        if held:
            self.assertEqual(child.stdout, '{"error":"held"}\n')
        self.assertNotIn(str(self.root), child.stdout)
        self.assertNotIn("ticket", child.stdout)
        return json.loads(child.stdout)

    def snapshot(self):
        return {p.relative_to(self.root): sha(p.read_bytes())
                for p in self.root.rglob("*") if p.is_file()}

    def test_active_and_sealed(self):
        before = self.snapshot()
        proposal = self.view()
        self.assertEqual(proposal["head"], 2)
        self.assertFalse(proposal["approved"])
        self.assertIsNone(proposal["steps"][0]["attempt"])
        self.assertEqual(before, self.snapshot())
        fd = os.open(self.root, os.O_RDONLY)
        try:
            fcntl.flock(fd, fcntl.LOCK_EX)
            self.view(held=True)
            with Session(self.root, self.config, "owner") as owner:
                self.addCleanup(owner.child.stdout.close)
                self.assertEqual(proposal, self.view())
                self.assertEqual(owner.read()["head"], 2)
        finally:
            os.close(fd)
        self.assertEqual(proposal, self.view())

    def test_missing_witness_is_read_only(self):
        (self.root / "closure.json").rename(self.root / "lost")
        self.view(held=True)
        before = self.snapshot()
        self.assertEqual(self.view(inspect=True), dict(session=self.config["session"], recovery=True,
                         receipt=2, operation="assignment.propose", pending=False,
                         stopped=False, drain="unknown"))
        self.assertEqual(before, self.snapshot())
        intent = self.root / "receipts/2.intent"
        intent.rename(self.root / "pending.json")
        self.assertTrue(self.view(inspect=True)["pending"])
        (self.root / "pending.json").write_text('{"secret":"private"}')
        self.view(held=True, inspect=True)
        (self.root / "pending.json").rename(intent)
        intent.unlink()
        intent.symlink_to(self.root / "receipts/1.intent")
        self.view(held=True, inspect=True)

    def test_simulated_evidence(self):
        self.root = self.root.parent / "simulation"
        text = self.operator("plan", "--bin", BIN, "--goal", "Review location",
                             "--checks", "location", "--simulate")
        self.operator("run", "--approve", text.split("Approval digest ")[1].strip())
        original = self.view()
        self.assertTrue(original["simulation"])
        self.assertIn("<details", original["steps"][0]["html"])
        for asset in ("review.html", "turn.json"):
            path = self.root / "evidence/location" / asset
            raw = path.read_bytes()
            path.write_bytes(raw.replace(b"Simulated", b"Altered"))
            self.assertNotEqual(raw, path.read_bytes())
            self.view(held=True)
            path.write_bytes(raw)
        self.assertEqual(original, self.view())

    def test_completed(self):
        self.operator("run", "--approve", self.digest)
        before = self.snapshot()
        done = self.view()
        self.assertTrue(done["approved"])
        step, accounts, startup = done["steps"]
        self.assertEqual(accounts["log"], "64 of 64 expected checks passed")
        self.assertEqual(startup["log"], "15 of 15 expected checks passed")
        self.assertEqual(step["phase"], "passed")
        self.assertEqual(step["log"], "7 of 7 expected checks passed")
        self.assertEqual(len(step["manifest"]), 64)
        self.assertEqual(before, self.snapshot())
        for key, count in (("location", 7), ("startup", 15), ("accounts", 64)):
            raw = (self.root / "evidence" / key / "output.log").read_bytes()
            lines = raw.splitlines(keepends=True)
            self.assertEqual(completed_cases(key, raw), count)
            for phase in ("reported", "failed", "unknown"):
                self.assertNotIn("passed", check_summary(key, phase, raw))
            self.assertNotIn("private", check_summary(key, "failed", b"private"))
            self.assertNotIn("passed", check_summary(key, "passed", lines[0]))
            for bad in (lines[0], raw[:-1], b"".join(lines[:-1]), raw + lines[-1],
                        lines[1] + lines[0] + b"".join(lines[2:]), lines[0] + b"".join(lines[:-1])):
                self.assertEqual(completed_cases(key, bad), 0)
            if key == "accounts":
                for old, new in ((b"ok 1 -", b"not ok 1 -"), (b"# pass 64", b"# pass 63"),
                                 (b"# skipped 0", b"# skipped 1"), (b"1..64", b"1..63")):
                    self.assertEqual(completed_cases(key, raw.replace(old, new)), 0)
        for name in ("manifest.json", "output.log"):
            path = self.root / "evidence/location" / name
            original = path.read_bytes()
            path.write_bytes(original + b"secret")
            self.view(held=True)
            path.write_bytes(original)
        self.assertEqual(done, self.view())

    def test_uncertain_or_changed(self):
        self.view(held=True, folder=self.root)
        for name in ("pending.json", "closure.json", "store/engine", "store/closed"):
            path = self.root / name
            original = path.read_bytes() if path.exists() else None
            path.write_bytes(b"{}")
            before = self.snapshot()
            self.view(held=True)
            self.assertEqual(before, self.snapshot())
            if original is None:
                path.unlink()
            else:
                path.write_bytes(original)
        plan = self.root / "plan.json"
        plan.write_text(json.dumps(dict(self.config, bin=str(self.root))))
        self.view(held=True)


if __name__ == "__main__":
    unittest.main()
