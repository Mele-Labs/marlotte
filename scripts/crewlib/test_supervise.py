"""Run with python3 -IB scripts/crewlib/test_supervise.py. Retains private logs."""

import os
from pathlib import Path
import signal
import sys
import tempfile
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parent))
import supervise

ROOT = Path(tempfile.mkdtemp(prefix="crew-supervise-"))
print("Retained", ROOT, flush=True)


class Supervisor(unittest.TestCase):
    def setUp(self):
        self.cwd = ROOT / self._testMethodName
        self.cwd.mkdir(mode=0o700)
        self.stop = self.cwd / "stop"
        self.log = self.cwd / "log"

    def invoke(self, program, timeout=5):
        return supervise.run(
            [sys.executable, "-IB", "-c", program, "$(touch unwanted)"],
            self.cwd, {"ONLY": "synthetic"}, timeout, self.stop, self.log,
        )

    def test_contract(self):
        result = self.invoke("""
import os, sys
assert sys.stdin.read() == ''
assert os.getenv('ONLY') == 'synthetic' and 'HOME' not in os.environ
assert sys.argv[1] == '$(touch unwanted)'
assert os.getpid() == os.getpgrp()
os.write(1, b'out')
os.write(2, b'err')
""")
        self.assertEqual(result["status"], "success")
        self.assertGreater(result["pid"], 0)
        self.assertEqual(result["exit"], 0)
        self.assertEqual(self.log.read_bytes(), b"outerr")
        self.assertEqual(self.log.stat().st_mode & 0o777, 0o600)
        self.assertFalse((self.cwd / "unwanted").exists())

    def test_failure_and_flood(self):
        result = self.invoke("import sys; sys.stderr.write('a'*4000000); sys.exit(17)")
        self.assertEqual((result["status"], result["exit"]), ("failed", 17))
        self.assertEqual(self.log.stat().st_size, supervise.LOG_LIMIT)

    def test_latched(self):
        self.stop.touch()
        self.assertEqual(self.invoke("pass"), {"status": "stopped", "pid": None, "exit": None})
        self.assertFalse(self.log.exists())

    def test_existing_log(self):
        self.log.write_bytes(b"keep")
        self.assertIsNone(self.invoke("pass")["pid"])
        self.assertEqual(self.log.read_bytes(), b"keep")

    def test_stop_group(self):
        result = self.invoke("""
import os, signal, time
signal.signal(signal.SIGTERM, signal.SIG_IGN)
if os.fork() == 0:
    open('stop', 'x').close()
while True:
    os.write(1, b'x'*65536)
""")
        self.assertEqual(result["status"], "stopped")
        self.assertEqual(result["exit"], -signal.SIGKILL)
        self.assertFalse(supervise._group(result["pid"]))
        self.assertLessEqual(self.log.stat().st_size, supervise.LOG_LIMIT)

    def test_timeout(self):
        result = self.invoke("import time; time.sleep(10)", 0.3)
        self.assertEqual(result["status"], "timeout")
        self.assertFalse(supervise._group(result["pid"]))

    def test_stray_without_pipe(self):
        result = self.invoke("""
import os, time
if os.fork() == 0:
    os.close(1)
    os.close(2)
    time.sleep(10)
""")
        self.assertEqual(result["exit"], 0)
        self.assertEqual(result["status"], "unknown")
        self.assertFalse(supervise._group(result["pid"]))

    def test_log_sync_failure(self):
        with patch.object(os, "fsync", side_effect=OSError("synthetic")):
            result = self.invoke("print('done')")
        self.assertEqual(result["status"], "unknown")
        self.assertEqual(result["exit"], 0)

    def test_stop_observation_failure(self):
        with patch.object(supervise, "_latched", side_effect=[False, False, OSError("synthetic")]):
            result = self.invoke("import time; time.sleep(10)")
        self.assertEqual(result["status"], "unknown")
        self.assertFalse(supervise._group(result["pid"]))

    def test_unconfirmed_group(self):
        with patch.object(supervise, "_group", return_value=True), \
             patch.object(supervise, "_GRACE", 0.02), patch.object(supervise, "_DRAIN", 0.1):
            self.assertEqual(self.invoke("pass")["status"], "unknown")


if __name__ == "__main__":
    unittest.main(verbosity=2)
