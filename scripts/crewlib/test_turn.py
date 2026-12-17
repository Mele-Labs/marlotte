"""scripts/heavy python3 -IB scripts/crewlib/test_turn.py -v"""
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import time
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parent))
import turn
from roles import CHECKS


class Turn(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory(prefix="offline-turn-")
        self.addCleanup(temp.cleanup)
        self.scratch = Path(temp.name).resolve()
        self.request = dict(goal="Review écrit <img src=secret> & </details>",
                            task=CHECKS["accounts"][0], step="accounts",
                            attempt="attempt-1", session="a" * 32, revision="b" * 40)

    def invoke(self, provider="claude", **changes):
        return turn.run_turn(provider, dict(self.request, **changes), self.scratch)

    def test_both_simulators(self):
        for provider in ("claude", "codex"):
            for step, (task, _) in CHECKS.items():
                result = self.invoke(provider, step=step, task=task)
                self.assertEqual(set(result), {"step", "attempt", "summary", "html"})
                self.assertEqual((result["step"], result["attempt"]), (step, "attempt-1"))
                self.assertIn("Simulated " + provider.title(), result["summary"])
                doc = result["html"]
                self.assertIn("<details", doc)
                self.assertIn("default-src 'none'", doc)
                self.assertLess(len(doc.encode()), 8192)
                expected = {"accounts": "video/webm", "startup": "audio/wav"}.get(step)
                self.assertEqual(doc.count("src="), int(bool(expected)))
                if expected:
                    self.assertIn(f'src="data:{expected};base64,', doc)
                for token in ("<script", "autoplay", "href=", "secret", "javascript:", "passed"):
                    self.assertNotIn(token, doc.lower())
        self.assertFalse(list(self.scratch.iterdir()))

    def test_prelaunch(self):
        with patch.object(subprocess, "Popen") as launch:
            for change in (dict(provider="other"), dict(step="unknown"), dict(step="startup"),
                           dict(task="anything"), dict(goal="é" * 257), dict(goal="a\nb"),
                           dict(session=True), dict(attempt="attempt-0"), dict(revision="HEAD"),
                           dict(command="extra")):
                with self.subTest(change=change), self.assertRaises(ValueError):
                    self.invoke(**change)
            for scratch in (self.scratch / "missing", self.scratch / "link"):
                if scratch.name == "link":
                    scratch.symlink_to(self.scratch)
                with self.assertRaises(ValueError):
                    turn.run_turn("claude", self.request, scratch)
            self.scratch.chmod(0o755)
            with self.assertRaises(ValueError):
                self.invoke()
            self.scratch.chmod(0o700)
            (self.scratch / "old").touch()
            with self.assertRaises(ValueError):
                self.invoke()
            launch.assert_not_called()

    def test_foreign_or_malformed(self):
        good = self.invoke()
        wire = turn._wire(good)
        for bad in (wire + wire, b'{}', b'{"attempt":"attempt-1",' + wire[1:],
                    turn._wire(dict(good, html="<script>alert()</script>")),
                    turn._wire(dict(good, summary="passed")), turn._wire(dict(good, extra=1))):
            with patch.object(turn, "_exchange", return_value=bad), self.assertRaises(turn.TurnError):
                self.invoke()
        with patch.object(turn, "_exchange", return_value=wire):
            for change in (dict(provider="codex"), dict(attempt="attempt-2"), dict(goal="other"),
                           dict(session="c" * 32), dict(revision="d" * 40)):
                with self.assertRaises(turn.TurnError):
                    self.invoke(**change)

    def fault(self, script):
        # Replace only the child in tests. Exercise real pipes, deadlines and reap.
        real = subprocess.Popen
        children = []

        def substitute(args, **options):
            self.assertEqual(args, [sys.executable, "-IB", str(Path(turn.__file__).resolve()), "claude"])
            self.assertEqual(options["env"], {})
            self.assertEqual(options["cwd"], self.scratch)
            self.assertTrue(options["close_fds"])
            child = real([sys.executable, "-IB", "-c", "import os, sys, time\n" + script], **options)
            children.append(child)
            return child

        with patch.object(subprocess, "Popen", substitute), patch.object(turn, "_TIMEOUT", .5):
            start = time.monotonic()
            with self.assertRaises(turn.TurnError):
                self.invoke()
            self.assertLess(time.monotonic() - start, 2)
        self.assertEqual(len(children), 1)
        self.assertIsNotNone(children[0].returncode)

    def test_lost_reply(self):
        self.fault("""from pathlib import Path
Path('input').write_bytes(sys.stdin.buffer.read())
Path('group').write_text(str(os.getpgrp()))
""")
        self.assertEqual(json.loads((self.scratch / "input").read_bytes()), self.request)
        self.assertEqual(int((self.scratch / "group").read_text()), os.getpgrp())

    def test_hang_and_stream_limits(self):
        for program in ("time.sleep(10)", "os.close(1); os.close(2); time.sleep(10)",
                        "sys.stdout.buffer.write(b'x'*2000000)", "sys.stderr.write('diagnostic')",
                        "sys.exit(2)"):
            with self.subTest(program=program):
                self.fault(program)


if __name__ == "__main__":
    unittest.main()
