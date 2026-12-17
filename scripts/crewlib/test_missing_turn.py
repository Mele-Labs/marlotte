"""Exercise a lost reply and a hung fixture in a private copy of the adapter."""
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import unittest

SCRIPTS = Path(__file__).resolve().parents[1]
BIN = Path(sys.argv.pop(1)).resolve(strict=True)
os.umask(0o077)


class MissingTurn(unittest.TestCase):
    def trial(self, failure):
        # An ignored child directory keeps git show bound to the real checkout.
        target = SCRIPTS.parent / "target"
        target.mkdir(exist_ok=True)
        with tempfile.TemporaryDirectory(dir=target) as stage, tempfile.TemporaryDirectory() as lab:
            tools = Path(stage) / "scripts"
            lib = tools / "crewlib"
            lib.mkdir(parents=True)
            for name in ("protocol", "roles", "supervise", "permit", "turn"):
                shutil.copy(SCRIPTS / "crewlib" / (name + ".py"), lib)
            op = tools / "marlotte-work"
            shutil.copy(SCRIPTS / op.name, op)
            child = lib / "turn.py"
            source = child.read_text()
            send = "        sys.stdout.buffer.write(_wire(_proposal(sys.argv[1], turn)))"
            self.assertEqual(source.count(send), 1)
            child.write_text(source.replace(send, """        if turn["step"] == "startup":
            with open("received", "x") as trace:
                trace.write(turn["attempt"])
            """ + failure + "\n" + send))
            root = Path(lab).resolve() / "run"
            subprocess.run([op, "plan", root, "--bin", BIN, "--goal", "Check startup and location",
                            "--checks", "startup", "location", "--simulate"], check=True,
                           capture_output=True, timeout=35)
            approval = hashlib.sha256((root / "plan.json").read_bytes().removesuffix(b"\n")).hexdigest()
            args = [op, "run", root, "--approve", approval]
            run = subprocess.run(args, capture_output=True, timeout=45)
            self.assertEqual(run.returncode, 1, run.stderr)
            attempts = json.loads((root / "result.json").read_bytes())["view"]["attempts"]
            self.assertEqual([(a["step"], a["phase"]) for a in attempts],
                             [("startup", "failed"), ("location", "passed")])
            evidence = root / "evidence"
            self.assertEqual((evidence / "startup/provider/received").read_text(), "attempt-1")
            self.assertNotIn(b"startup PASS", (evidence / "startup/output.log").read_bytes())
            self.assertIn(b"location PASS", (evidence / "location/output.log").read_bytes())
            self.assertEqual(len(list((root / "receipts").glob("*.permit"))), 2)
            self.assertTrue((root / "closure.json").is_file())
            before = {p: p.read_bytes() for p in root.rglob("*") if p.is_file()}
            replay = subprocess.run(args, capture_output=True, timeout=10)
            self.assertIn(b"Already run", replay.stderr)
            self.assertEqual(before, {p: p.read_bytes() for p in root.rglob("*") if p.is_file()})

    def test_lost(self):
        self.trial("sys.exit(0)")

    def test_hung(self):
        self.trial("time.sleep(30)")


if __name__ == "__main__":
    unittest.main()
