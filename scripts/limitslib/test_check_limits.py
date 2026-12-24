"""python3 -m unittest discover -s scripts/limitslib    Needs Lizard, as scripts/measure-size says."""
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


class Limits(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.root = pathlib.Path(folder.name)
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
        run = subprocess.run([str(SCRIPTS / "check-limits"), *args], cwd=self.root, env={**os.environ, **(env or {})}, capture_output=True, text=True)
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

    # New code

    def test_new_file_at_and_over_the_limit(self):
        self.limits()
        self.land()
        self.write("a.txt", "x\n" * 20)
        self.assert_holds()
        self.write("a.txt", "x\n" * 21)
        self.assert_broken("a.txt  [file-lines]", "21 lines", "The limit is 20. Split it.")

    def test_last_line_without_a_newline_counts(self):
        self.limits()
        self.land()
        self.write("a.txt", "x\n" * 20 + "x")
        self.assert_broken("21 lines")

    def test_new_function_over_the_limit_in_several_languages(self):
        for language in ("py", "rs", "ts", "go"):
            with self.subTest(language):
                self.limits()
                self.land()
                self.write(f"a.{language}", function("long_one", 10, language))
                self.assert_holds()
                self.write(f"a.{language}", function("long_one", 11, language))
                self.assert_broken(f"a.{language}:1  [function-lines]", "long_one", "11 lines")
                (self.root / f"a.{language}").unlink()

    def test_script_without_an_extension_is_read_by_its_first_line(self):
        self.limits()
        self.land()
        self.write("tool", "#!/usr/bin/env python3\n" + function("long_one", 11))
        self.assert_broken("tool:2  [function-lines]")

    # Code already over

    def test_what_is_already_over_may_shrink_and_not_grow(self):
        self.write("a.py", function("old", 15) + "y = 1\n" * 15)
        self.limits({"a.py": {"": [30]}}, {"a.py": {"old": [15]}})
        self.land()
        self.assert_holds()
        self.write("a.py", function("old", 16) + "y = 1\n" * 14)
        self.assert_broken("old is 16 lines", "may not pass 15", "Take some out.")
        self.write("a.py", function("old", 14) + "y = 1\n" * 17)
        self.assert_broken("This file is 31 lines", "may not pass 30")

    def test_a_second_function_of_the_same_name_needs_its_own_cap(self):
        self.write("a.py", function("same", 15))
        self.limits(None, {"a.py": {"same": [15]}})
        self.land()
        self.write("a.py", function("same", 15) + function("same", 12))
        self.limits({"a.py": {"": [27]}}, {"a.py": {"same": [15]}})
        self.assert_broken("a.py:16  [function-lines]", "same is 12 lines", "The limit is 10")

    # The caps themselves

    def test_a_cap_can_not_rise_or_be_added(self):
        self.write("a.txt", "x\n" * 30)
        self.limits({"a.txt": {"": [30]}})
        self.land()
        self.write("a.txt", "x\n" * 31)
        self.limits({"a.txt": {"": [31]}})
        self.assert_broken("The cap of 31 for a.txt is new or higher")
        self.write("a.txt", "x\n" * 30)
        self.write("b.txt", "x\n" * 30)
        self.limits({"a.txt": {"": [30]}, "b.txt": {"": [30]}})
        self.assert_broken("The cap of 30 for b.txt is new or higher")

    def test_a_limit_can_not_rise_a_rule_can_not_go_and_nothing_more_is_left_out(self):
        self.limits()
        self.write("a.txt", "x\n")
        self.land()
        self.limits(rules=[{**RULES[0], "limit": 21}, RULES[1]])
        self.assert_broken("The limit went from 20 lines to 21 lines")
        self.limits(rules=RULES[:1], caps={})
        self.assert_broken("[function-lines]", "taken out")
        self.limits(leave_out=["*.json", "docs/*", "a.txt"])
        self.assert_broken('"a.txt" is newly left out')

    def test_limits_may_get_stricter(self):
        self.limits()
        self.land()
        self.limits(rules=[{**RULES[0], "limit": 19}, RULES[1]], leave_out=["*.json"])
        self.assert_holds()

    def test_a_cap_follows_a_renamed_file_and_a_moved_function(self):
        self.write("a.py", function("old", 15) + "y = 1\n" * 15)
        self.limits({"a.py": {"": [30]}}, {"a.py": {"old": [15]}})
        self.land()
        self.git("mv", "a.py", "b.py")
        self.assert_broken("b.py")
        self.assertEqual(self.run_check("--record")[0], 0)
        self.assert_holds()
        self.write("c.py", function("old", 15))
        self.write("b.py", "y = 1\n" * 15)
        self.git("add", "-A")
        self.assertEqual(self.run_check("--record")[0], 0)
        self.assertEqual(json.loads((self.root / "limits.json").read_text())["caps"], {"file-lines": {}, "function-lines": {"c.py": {"old": [15]}}})

    def test_one_cap_does_not_cover_two_copies(self):
        self.write("a.py", function("old", 15))
        self.limits(None, {"a.py": {"old": [15]}})
        self.land()
        self.write("b.py", function("old", 15))
        self.limits(None, {"a.py": {"old": [15]}, "b.py": {"old": [15]}})
        self.assert_broken("b.py is new or higher")

    def test_record_lowers_and_never_raises(self):
        self.write("a.txt", "x\n" * 30)
        self.write("b.txt", "x\n" * 30)
        self.limits({"a.txt": {"": [30]}, "b.txt": {"": [30]}})
        self.land()
        self.write("a.txt", "x\n" * 25)
        self.write("b.txt", "x\n" * 35)
        self.write("d.txt", "x\n" * 35)
        self.assertEqual(self.run_check("--record")[0], 1)
        self.assertEqual(json.loads((self.root / "limits.json").read_text())["caps"]["file-lines"], {"a.txt": {"": [25]}, "b.txt": {"": [30]}})

    # A commit, and what it is compared with

    def test_a_commit_is_checked_as_committed(self):
        self.limits()
        self.land()
        self.write("a.txt", "x\n" * 21)
        self.git("add", "-A")
        self.git("commit", "-qm", "long")
        (self.root / "a.txt").unlink()
        self.assert_holds()
        self.assert_broken("a.txt", args=("--at", "HEAD"))
        self.assertEqual(self.git("status", "--porcelain"), "D a.txt")

    # Two finished branches that grew one file

    def test_a_raise_is_exact_on_record_and_shown(self):
        self.write("a.py", function("old", 15) + "y = 1\n" * 15)
        self.write("b.txt", "x\n" * 18)
        self.limits({"a.py": {"": [30]}}, {"a.py": {"old": [15]}})
        self.land()
        self.write("a.py", function("old", 17) + "y = 1\n" * 16)
        self.write("b.txt", "x\n" * 22)
        self.assert_broken("a.py", "b.txt")
        self.assertEqual(self.run_check("--raise", "", "a.py")[0], 2)
        code, out = self.run_check("--raise", "both grew it", "a.py")
        self.assertEqual(code, 1, out)  # b.txt was not named
        self.assertNotIn("a.py  [", out)
        out = self.run_check("--raise", "both grew it", "b.txt")[1]
        for line in ("RAISED  a.py, file-lines: 30 to 33. both grew it", "RAISED  a.py old, function-lines: 15 to 17.", "RAISED  b.txt, file-lines: 20 to 22."):
            self.assertIn(line, out)
        self.git("add", "-A")
        self.git("commit", "-qm", "sum")
        self.assertIn("RAISED", self.assert_holds("--at", "HEAD", "--base", "main"))
        self.git("push", "-q", ".", "HEAD:main")
        self.assertNotIn("RAISED", self.assert_holds())
        self.write("b.txt", "x\n" * 23)
        self.assert_broken("b.txt", "may not pass 22")

    def test_a_raise_does_not_cover_a_new_file_or_more_than_is_there(self):
        self.write("a.txt", "x\n" * 30)
        self.limits({"a.txt": {"": [30]}})
        self.land()
        self.write("new.txt", "x\n" * 30)
        self.assertEqual(self.run_check("--raise", "why", "new.txt")[0], 2)
        entry = {"rule": "file-lines", "name": "", "from": 30, "to": 40, "why": "room"}
        self.write("a.txt", "x\n" * 35)
        self.limits({"a.txt": {"": [40]}}, raised=[{**entry, "file": "a.txt"}])
        self.assert_broken("The cap of 40 for a.txt is new or higher")
        self.limits({"a.txt": {"": [30]}, "new.txt": {"": [30]}}, raised=[{**entry, "file": "new.txt", "to": 30}])
        self.assert_broken("The cap of 30 for new.txt is new or higher")

    # When it can't check, it never says that it holds

    def test_can_not_check(self):
        self.land()
        self.assertEqual(self.run_check()[0], 2)
        cases = [{"rules": [{**RULES[0], "measure": ["false"]}]}, {"rules": [{**RULES[0], "measure": ["true"]}]},
                 {"rules": [{**RULES[0], "measure": ["echo", "hello"]}]}, {"rules": [{**RULES[0], "measure": ["no-such-program"]}]},
                 {"rules": [{"id": "x"}]}, {"caps": {"unknown": {}}}]
        for change in cases:
            with self.subTest(change):
                self.limits(**{"caps": {}, **change})
                self.assertEqual(self.run_check()[0], 2)
        self.limits()
        self.assertEqual(self.run_check(env={"LIZARD": "/usr/bin/true"})[0], 2)
        self.assertEqual(self.run_check("--base", "nowhere")[0], 2)

    def test_any_command_can_measure(self):
        size = {"id": "build-time", "unit": "seconds", "limit": 60, "new": "Make it quicker.", "grown": "Make it quicker."}
        self.limits(rules=[{**size, "measure": ["echo", '{"file": "app", "value": 59}']}], caps={})
        self.land()
        self.assert_holds()
        self.limits(rules=[{**size, "measure": ["echo", '{"file": "app", "value": 61}']}], caps={})
        self.assert_broken("app  [build-time]", "61 seconds. The limit is 60. Make it quicker.")
        found = json.loads(self.run_check("--json")[1])
        self.assertEqual((found["holds"], found["rules"][0]["largest"], found["broken"][0]["allowed"]), (False, 61, 60))


if __name__ == "__main__":
    unittest.main()
