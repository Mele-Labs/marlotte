"""Run with python3 -IB scripts/crewlib/test_supervise.py. Retains private logs."""

import json
import os
from pathlib import Path
import signal
import subprocess
import sys
import tempfile
import time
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

    def injected(self, program):
        # Patches belong inside the watchdog, not its client.
        return supervise._supervise([sys.executable, "-IB", "-c", program], self.cwd,
                                    {}, 5, self.stop, self.log, lambda: False)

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
        self.assertFalse(self.log.with_suffix(".interruption.json").exists())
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
            result = self.injected("print('done')")
        self.assertEqual(result["status"], "unknown")
        self.assertEqual(result["exit"], 0)

    def test_stop_observation_failure(self):
        original = supervise._watch

        def faulty_watch(*args):
            with patch.object(supervise, "_latched", side_effect=OSError("synthetic")):
                return original(*args)

        with patch.object(supervise, "_watch", faulty_watch):
            result = self.injected("import time; time.sleep(10)")
        self.assertEqual(result["status"], "unknown")
        self.assertFalse(supervise._group(result["pid"]))

    def test_unconfirmed_group(self):
        with patch.object(supervise, "_group", return_value=True), \
             patch.object(supervise, "_GRACE", 0.02), patch.object(supervise, "_DRAIN", 0.1):
            self.assertEqual(self.injected("pass")["status"], "unknown")


    def lose_owner(self, program):
        self.log = self.cwd / "work.log"
        record = self.cwd / "work.interruption.json"
        script = """
import sys
from pathlib import Path
sys.path.insert(0, sys.argv[1])
import supervise
root = Path.cwd()
supervise.run([sys.executable, '-IB', '-c', sys.argv[2]], root, {},
              10, root / 'stop', root / 'work.log')
"""
        with subprocess.Popen([sys.executable, "-IB", "-c", script,
                               str(Path(supervise.__file__).parent), program],
                              cwd=self.cwd, env={}) as owner:
            ready = self.cwd / "ready"
            deadline = time.monotonic() + 5
            while not ready.exists():
                if owner.poll() is not None or time.monotonic() > deadline:
                    owner.kill()
                    self.fail("worker failed to signal readiness")
                time.sleep(.01)
            start = time.monotonic()
            owner.kill()
            self.assertEqual(owner.wait(timeout=2), -signal.SIGKILL)
        while not record.exists():
            self.assertLess(time.monotonic() - start, 4)
            time.sleep(.01)
        data = json.loads(record.read_bytes())
        self.assertEqual(set(data), {"version", "reason", "status", "pid", "exit"})
        self.assertEqual(record.stat().st_mode & 0o777, 0o600)
        self.assertEqual(data["version"], 1)
        self.assertEqual(data["reason"], "owner_lost")
        self.assertEqual(data["status"], "drained")
        self.assertEqual(data["pid"], int((self.cwd / "leader").read_text()))
        self.assertFalse(supervise._group(data["pid"]))
        self.assertFalse((self.cwd / "work.process.json").exists())
        return data

    def test_owner_killed(self):
        result = self.lose_owner("""
import os, time
from pathlib import Path
Path('leader').write_text(str(os.getpid()))
os.write(1, b'private worker output')
Path('ready').touch()
time.sleep(10)
""")
        self.assertEqual(result["exit"], -signal.SIGTERM)
        self.assertEqual(self.log.read_bytes(), b"private worker output")

    def test_owner_killed_stubborn_descendant(self):
        result = self.lose_owner("""
import os, signal, time
from pathlib import Path
Path('leader').write_text(str(os.getpid()))
if os.fork() == 0:
    signal.signal(signal.SIGTERM, signal.SIG_IGN)
    os.close(1)
    os.close(2)
    Path('descendant').write_text(str(os.getpid()))
    Path('ready').touch()
    time.sleep(10)
else:
    while True:
        os.write(1, b'x'*65536)
""")
        self.assertEqual(result["exit"], -signal.SIGTERM)
        with self.assertRaises(ProcessLookupError):
            os.kill(int((self.cwd / "descendant").read_text()), 0)
        self.assertLessEqual(self.log.stat().st_size, supervise.LOG_LIMIT)

    def test_unconfirmed_interruption(self):
        with patch.object(supervise, "_group", return_value=True), \
             patch.object(supervise, "_GRACE", 0.02), patch.object(supervise, "_DRAIN", 0.1):
            result = self.injected("pass")
        self.assertEqual((result["exit"], result["status"]), (0, "unknown"))
        supervise._interruption(self.log, result)
        path = self.log.with_suffix(".interruption.json")
        before = path.read_bytes()
        self.assertEqual(json.loads(before)["status"], "unknown")
        with self.assertRaises(FileExistsError):
            supervise._interruption(self.log, dict(result, status="owner_lost"))
        self.log.rename(self.cwd / "original")
        self.assertIsNone(self.invoke("pass")["pid"])
        self.assertFalse(self.log.exists())
        self.assertEqual(before, path.read_bytes())


if __name__ == "__main__":
    unittest.main(verbosity=2)
