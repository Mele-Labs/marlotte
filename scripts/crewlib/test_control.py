"""scripts/heavy python3 -IB scripts/crewlib/test_control.py /absolute/staged/bin -v"""
import fcntl
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import time
import unittest

HERE = Path(__file__).resolve().parents[1]
BIN = Path(sys.argv.pop(1)).resolve(strict=True)
os.umask(0o077)
sys.path.insert(0, str(HERE / "crewlib"))
from protocol import Session


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


class Control(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory(prefix="control-")
        self.addCleanup(temp.cleanup)
        base = Path(temp.name).resolve()
        self.root = base / "op"
        self.stage = base / "stage"
        (self.stage / "crewlib").mkdir(parents=True)
        for name in ("voyage-control", "voyage-view", "voyage-offline", "marlotte-work",
                     "crewlib/protocol.py", "crewlib/roles.py", "crewlib/supervise.py"):
            shutil.copyfile(HERE / name, self.stage / name)

    def plan(self, *steps):
        subprocess.run([HERE / "marlotte-work", "plan", self.root, "--bin", BIN,
                        "--goal", "Offline control test", "--checks", *steps],
                       check=True, timeout=90, stdout=subprocess.DEVNULL)
        self.path = self.root / "plan.json"
        self.sid = json.loads(self.path.read_bytes())["session"]
        self.sha = digest(self.path)

    def command(self, action, folder=BIN, session=None, pin=None):
        return [sys.executable, "-IB", self.stage / "voyage-control", self.root,
                "--bin", folder, "--session", session or self.sid, "--plan-sha",
                pin or self.sha, action]

    def check(self, action="run", status="held", code=2, **kwargs):
        child = subprocess.run(self.command(action, **kwargs), cwd=self.stage,
                               capture_output=True, timeout=90)
        self.assertEqual(child.stderr, b"")
        self.assertEqual(child.stdout, ('{"status":"' + status + '"}\n').encode())
        self.assertEqual(child.returncode, code)

    def snapshot(self):
        return {p.relative_to(self.root): digest(p) for p in self.root.rglob("*") if p.is_file()}

    def test_run_once(self):
        self.plan("location")
        self.check(status="completed", code=0)
        before = self.snapshot()
        self.check()
        self.check("stop")
        self.assertEqual(before, self.snapshot())
        receipts = [json.loads(p.read_bytes()) for p in (self.root / "receipts").iterdir()
                    if p.name.isdecimal()]
        for op, actor in (("propose", "mcp"), ("approve", "owner"), ("start", "cli"),
                          ("verify", "owner")):
            self.assertEqual([r["principal"] for r in receipts if r["op"] == "assignment." + op],
                             [actor])
        result = json.loads((self.root / "result.json").read_bytes())
        self.assertEqual(result["view"]["attempts"][0]["phase"], "passed")

    def test_wrong_binding(self):
        self.plan("location")
        before = self.snapshot()
        self.check(session="0" * 32)
        self.check(folder=self.stage)
        self.check(pin=hashlib.sha256(self.path.read_bytes().rstrip()).hexdigest())
        self.check("stop")
        self.assertEqual(before, self.snapshot())
        original = json.loads(self.path.read_bytes())
        for change in (dict(checks=["unknown"]), dict(steps=[]), dict(pins={})):
            self.path.write_text(json.dumps(dict(original, **change), separators=(",", ":")) + "\n")
            before = self.snapshot()
            self.check(pin=digest(self.path))
            self.assertEqual(before, self.snapshot())

    def test_uncertain_or_stale(self):
        self.plan("location")
        for name in ("pending.json", "proposed.json", "store/closed"):
            path = self.root / name
            previous = path.read_bytes() if path.exists() else None
            path.write_bytes(b"{}")
            before = self.snapshot()
            self.check()
            self.assertEqual(before, self.snapshot())
            if previous is None:
                path.unlink()
            else:
                path.write_bytes(previous)

    def test_stop_with_unchecked_attachment(self):
        # Hold the actual Engine at the attach/inspect boundary. No worker
        # process in this fixture. The missing manifest cannot support a pass.
        self.plan("location")
        config = json.loads(self.path.read_bytes())
        fd = os.open(self.root, os.O_RDONLY)
        self.addCleanup(os.close, fd)
        fcntl.flock(fd, fcntl.LOCK_EX)
        cli = Session(self.root, config, "cli")
        with Session(self.root, config, "owner") as owner:
            self.addCleanup(owner.child.stdout.close)
            state = owner.change(owner.read(), "approve", plan=1)
            state = owner.change(state, "grant", plan=1, step="location")
            state = cli.change(state, "claim", plan=1, step="location")
            attempt = state["view"]["steps"][0]["attempt"]
            state = cli.change(state, "start", attempt=attempt)
            fields = dict(attempt=attempt, manifest="a" * 64)
            state = cli.change(state, "attach", revision=config["revision"],
                               candidate=config["source"], artifacts=1, **fields)
            self.assertEqual(state["view"]["attempts"][0]["bundle"]["status"], "unchecked")
            self.check("stop", session="0" * 32)
            self.assertFalse((self.root / "STOP").exists())
            self.check("stop", status="stop_requested", code=0)
            self.assertEqual(state, owner.read())
            state = cli.change(state, "report", attempt=attempt, outcome="failed",
                               evidence="Synthetic attachment boundary")
            state = owner.change(state, "inspect", status="missing", **fields)
            owner.change(state, "verify", outcome="failed", evidence="Missing test fixture", **fields)

    def test_stop(self):
        self.plan("accounts", "startup", "location")
        with subprocess.Popen(self.command("run"), cwd=self.stage, stdout=-1, stderr=-1) as child:
            deadline = time.monotonic() + 30
            while not (self.root / "evidence/accounts/output.log").exists():
                self.assertIsNone(child.poll())
                self.assertLess(time.monotonic(), deadline)
                time.sleep(.01)
            self.check("stop", status="stop_requested", code=0)
            self.assertEqual(child.communicate(timeout=30), (b'{"status":"stopped"}\n', b""))
            self.assertEqual(child.returncode, 2)
        self.assertTrue((self.root / "STOP").is_file())
        self.assertFalse((self.root / "location.log").exists())
        before = self.snapshot()
        self.check()
        self.assertEqual(before, self.snapshot())


if __name__ == "__main__":
    unittest.main()
