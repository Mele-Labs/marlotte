"""Provider names outside an agent's own folder, held by scripts/check-limits. Needs nothing installed."""
import json
import os
import pathlib
import subprocess
import tempfile
import unittest

SCRIPTS = pathlib.Path(__file__).resolve().parents[1]
RULE = {"id": "provider-names", "unit": "provider names", "limit": 0, "measure": [str(SCRIPTS / "measure-names")], "new": "Put it in its adapter.", "grown": "Take one out."}


class Names(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.root = pathlib.Path(folder.name)
        self.git("init", "-q", "-b", "main")
        self.write("desktop/shared.cjs", "// Claude Code\n// Codex\n")
        self.write("desktop/plain.cjs", "// any agent\n")
        self.write("desktop/agents/codex/index.cjs", "// Codex, by OpenAI\n")
        self.limits({"desktop/shared.cjs": {"": [2]}})
        self.commit()
        self.git("switch", "-qc", "work")

    def git(self, *args):
        env = {**os.environ, "GIT_CONFIG_GLOBAL": "/dev/null", "GIT_CONFIG_NOSYSTEM": "1"}
        subprocess.run(["git", "-c", "user.name=t", "-c", "user.email=t@example.invalid", *args], cwd=self.root, env=env, check=True, capture_output=True)

    def commit(self):
        self.git("add", "-A")
        self.git("commit", "-qm", "t")

    def write(self, name, text):
        path = self.root / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(text)

    def limits(self, caps):
        self.write("limits.json", json.dumps({"leave_out": ["*.json"], "rules": [RULE], "caps": {"provider-names": caps}}))

    def check(self, *args):
        self.git("add", "-A")
        run = subprocess.run([str(SCRIPTS / "check-limits"), *args], cwd=self.root, capture_output=True, text=True)
        return run.returncode, run.stdout + run.stderr

    def assert_broken(self, name):
        code, out = self.check()
        self.assertEqual(code, 1, out)
        self.assertIn(name, out)

    def assert_holds(self, *args):
        code, out = self.check(*args)
        self.assertEqual(code, 0, out)

    def test_a_name_added_to_a_shared_file_fails(self):
        self.assert_holds()
        for words in ("Claude", "ANTHROPIC_API_KEY", "mcp__marlotte__voyages", "Sonnet", "chatgpt", "gpt-6"):
            self.write("desktop/plain.cjs", f"// {words}\n")
            self.assert_broken("desktop/plain.cjs")
        self.write("desktop/plain.cjs", "// any agent\n")
        self.write("desktop/shared.cjs", "// Claude Code\n// Codex\n// Codex\n")
        self.assert_broken("desktop/shared.cjs")

    def test_an_adapter_names_itself_and_no_other(self):
        self.write("desktop/agents/codex/more.cjs", "// Codex, OpenAI, gpt-6\n")
        self.write("desktop/agents/index.cjs", "// Claude Code and Codex\n")
        self.write("desktop/tests/both.cjs", "// Claude Code and Codex\n")
        self.assert_holds()
        self.write("desktop/agents/codex/more.cjs", "// as Claude Code does\n")
        self.assert_broken("desktop/agents/codex/more.cjs")

    def test_a_count_that_went_down_stays_down(self):
        self.write("desktop/shared.cjs", "// Codex\n")
        self.assert_holds("--record", "desktop/shared.cjs")
        self.assert_holds()
        self.write("desktop/shared.cjs", "// Codex\n// Claude Code\n")
        self.assert_broken("desktop/shared.cjs")
        # Nor by writing the old count back, once the lower one is in main.
        self.write("desktop/shared.cjs", "// Codex\n")
        self.commit()
        self.git("branch", "-f", "main", "work")
        self.write("desktop/shared.cjs", "// Codex\n// Claude Code\n")
        self.limits({"desktop/shared.cjs": {"": [2]}})
        self.assert_broken("desktop/shared.cjs")


if __name__ == "__main__":
    unittest.main()
