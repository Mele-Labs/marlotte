"""Run python3 -IB scripts/crewlib/test_operator.py /absolute/staged/bin on the trusted checkout."""
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import time
import unittest

BIN = Path(sys.argv.pop(1)).resolve(strict=True)
COMMAND = Path(__file__).resolve().parents[1] / "marlotte-work"
os.umask(0o077)


class Operator(unittest.TestCase):
    def setUp(self):
        self.root = Path(tempfile.mkdtemp(prefix="crew-check-")) / "voyage"
        print("Retained", self.root, flush=True)

    def call(self, verb, *args, code=0):
        result = subprocess.run([COMMAND, verb, self.root, *args],
                                capture_output=True, text=True, timeout=90)
        self.assertEqual(result.returncode, code, result.stderr + result.stdout)
        return result.stdout + result.stderr

    def plan(self, *steps):
        output = self.call("plan", "--bin", BIN, "--goal", "Assess the development checkout",
                           "--checks", *steps)
        self.assertFalse((self.root / "result.json").exists())
        return output.split("Approval digest ")[1].strip()

    def test_return(self):
        digest = self.plan("startup", "location")
        self.assertIn("Approval mismatch", self.call("run", "--approve", "wrong", code=1))
        self.assertIn("head 2", self.call("status"))
        self.call("run", "--approve", digest)
        self.assertIn("location passed", self.call("evidence"))
        self.assertIn("Already run", self.call("run", "--approve", digest, code=1))
        receipts = [json.loads((self.root / "receipts" / str(i)).read_bytes()) for i in range(1, 18)]
        self.assertEqual(receipts[1]["principal"], "mcp")
        for step in ("claim", "start", "attach", "report"):
            self.assertEqual([r["principal"] for r in receipts if r["op"] == "assignment." + step],
                             ["cli", "cli"])
        log = self.root / "evidence/startup/output.log"
        log.write_bytes(log.read_bytes() + b"changed")
        self.assertIn("Evidence changed", self.call("evidence", code=1))
        self.assertIn("head 17", self.call("status"))

    def test_stop_before_release(self):
        digest = self.plan("location")
        self.call("stop")
        self.assertIn("Stopped", self.call("run", "--approve", digest, code=1))
        self.assertIn("Stop latched", self.call("status"))
        self.assertFalse((self.root / "location.log").exists())

    def test_stop_after_start(self):
        digest = self.plan("accounts", "startup")
        with subprocess.Popen([COMMAND, "run", self.root, "--approve", digest]) as process:
            deadline = time.monotonic() + 30
            while not (self.root / "evidence/accounts/output.log").exists():
                self.assertIsNone(process.poll())
                self.assertLess(time.monotonic(), deadline)
                time.sleep(.02)
            self.call("stop")
            self.assertEqual(process.wait(timeout=30), 2)
        self.assertIn("accounts stopped", self.call("status"))
        self.assertFalse((self.root / "startup.log").exists())
        self.assertIn("Stopped", self.call("run", "--approve", digest, code=1))


if __name__ == "__main__":
    unittest.main()
