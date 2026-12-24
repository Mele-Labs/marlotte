"""A small Ship in a folder of its own, for the tests here to change and check."""
import json
import os
import pathlib
import subprocess
import tempfile
import unittest

SCRIPTS = pathlib.Path(__file__).resolve().parents[1]
RULES = [
    {"id": "file-lines", "unit": "lines", "limit": 20, "measure": [str(SCRIPTS / "measure-size"), "files"], "new": "Split it.", "grown": "Take some out."},
    {"id": "function-lines", "unit": "lines", "limit": 10, "measure": [str(SCRIPTS / "measure-size"), "functions"], "new": "Split it.", "grown": "Take some out."},
]


def function(name, lines, language="py"):
    body = {"py": "    x = 1\n", "rs": "    x();\n", "ts": "  x()\n", "go": "\tx()\n"}[language] * (lines - (1 if language == "py" else 2))
    return {"py": f"def {name}():\n{body}", "rs": f"fn {name}() {{\n{body}}}\n", "go": f"func {name}() {{\n{body}}}\n",
            "ts": f"export const {name} = (a: string): void => {{\n{body}}}\n"}[language]


class Ship(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.root = pathlib.Path(folder.name, "ship")
        self.root.mkdir()
        self.cache = pathlib.Path(folder.name, "cache")
        self.git("init", "-q", "-b", "main")
        self.write("short.py", function("short", 2))

    def git(self, *args):
        env = {**os.environ, "GIT_CONFIG_GLOBAL": "/dev/null", "GIT_CONFIG_NOSYSTEM": "1"}
        name = ["-c", "user.name=t", "-c", "user.email=t@example.invalid"]
        return subprocess.run(["git", *name, *args], cwd=self.root, env=env, check=True, capture_output=True, text=True).stdout.strip()

    def write(self, name, text):
        path = self.root / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(text)

    def limits(self, files=None, functions=None, **changes):
        caps = {"file-lines": files or {}, "function-lines": functions or {}}
        self.write("limits.json", json.dumps({"leave_out": ["*.json", "docs/*"], "rules": RULES, "caps": caps, **changes}))

    def land(self):
        """Commits to main, then works on a branch from there."""
        self.git("add", "-A")
        self.git("commit", "-qm", "main", "--allow-empty")
        self.git("switch", "-qC", "work")

    def run_check(self, *args, env=None):
        run = subprocess.run([str(SCRIPTS / "check-limits"), *args], cwd=self.root, env={**os.environ, "LIMITS_CACHE": str(self.cache), **(env or {})}, capture_output=True, text=True)
        return run.returncode, run.stdout + run.stderr

    def assert_broken(self, *words, args=()):
        code, out = self.run_check(*args)
        self.assertEqual(code, 1, out)
        for word in words:
            self.assertIn(word, out)

    def assert_holds(self, *args):
        code, out = self.run_check(*args)
        self.assertEqual(code, 0, out)
        return out

    def caps(self):
        return json.loads((self.root / "limits.json").read_text())["caps"]

    def commit(self, message="work"):
        self.git("add", "-A")
        self.git("commit", "-qm", message)
