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

    def caps(self):
        return json.loads((self.root / "limits.json").read_text())["caps"]

    def commit(self, message="work"):
        self.git("add", "-A")
        self.git("commit", "-qm", message)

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

    def test_record_keeps_the_cap_of_what_grew(self):
        self.write("a.py", function("same", 15))
        self.write("b.py", function("same", 12))
        self.limits(None, {"a.py": {"same": [15]}, "b.py": {"same": [12]}})
        self.land()
        self.write("a.py", function("same", 16))
        self.write("b.py", "y = 1\n")
        self.write("c.py", function("same", 11))
        self.run_check("--record")
        self.assertEqual(self.caps()["function-lines"], {"a.py": {"same": [15]}, "c.py": {"same": [11]}})
        self.assert_broken("same is 16 lines", "may not pass 15")

    def test_record_gives_each_size_the_smallest_cap_that_covers_it(self):
        self.write("a.py", function("same", 18))
        self.write("b.py", function("same", 13))
        self.limits(None, {"a.py": {"same": [18]}, "b.py": {"same": [13]}})
        self.land()
        self.write("a.py", "y = 1\n")
        self.write("b.py", "y = 2\n")
        self.write("c.py", function("same", 12))
        self.write("d.py", function("same", 17))
        self.assertEqual(self.run_check("--record")[0], 0)
        self.assertEqual(self.caps()["function-lines"], {"c.py": {"same": [12]}, "d.py": {"same": [17]}})

    def test_a_function_can_move_beside_a_smaller_one_of_the_same_name(self):
        self.write("a.py", function("run", 11))
        self.write("b.py", function("run", 12))
        self.limits(None, {"a.py": {"run": [11]}, "b.py": {"run": [12]}})
        self.land()
        self.write("a.py", function("run", 11) + function("run", 12))
        (self.root / "b.py").unlink()
        self.limits({"a.py": {"": [23]}}, {"a.py": {"run": [12, 11]}})
        self.assertNotIn("The cap of 12", self.run_check()[1])
        self.write("a.py", function("run", 12) + "y = 1\n")
        self.limits(None, {"a.py": {"run": [11]}, "b.py": {"run": [12]}})
        self.assertEqual(self.run_check("--record", "a.py", "b.py")[0], 0)
        self.assertEqual(self.caps()["function-lines"], {"a.py": {"run": [12]}})

    def test_record_keeps_a_place_s_cap_for_the_one_that_grew(self):
        self.write("a.py", function("same", 15))
        self.limits(None, {"a.py": {"same": [15]}})
        self.land()
        self.write("a.py", function("same", 16) + function("same", 11))
        self.run_check("--record", "a.py")
        self.assertEqual(self.caps()["function-lines"], {"a.py": {"same": [15]}})

    def test_record_of_some_files_leaves_the_others_alone(self):
        for name in ("a.txt", "b.txt"):
            self.write(name, "x\n" * 30)
        self.limits({"a.txt": {"": [30]}, "b.txt": {"": [30]}})
        self.land()
        for name in ("a.txt", "b.txt"):
            self.write(name, "x\n" * 25)
        self.assertEqual(self.run_check("--record", "a.txt")[0], 0)
        self.assertEqual(self.caps()["file-lines"], {"a.txt": {"": [25]}, "b.txt": {"": [30]}})
        self.assertEqual(self.run_check("--record", "nowhere.txt")[0], 2)

    def test_a_renamed_file_keeps_its_cap_untracked_grown_or_replaced(self):
        long = "".join(f"line {i} of a long file\n" for i in range(30))
        self.write("a.txt", long)
        self.limits({"a.txt": {"": [30]}})
        self.land()
        (self.root / "a.txt").rename(self.root / "b.txt")  # not staged
        self.assert_broken("It was a.txt, which has a cap", "scripts/check-limits --record b.txt")
        self.assertEqual(self.git("status", "--porcelain"), "D a.txt\n?? b.txt")
        self.write("a.txt", "something else\n")
        self.assertEqual(self.run_check("--record", "b.txt")[0], 0)
        self.assertEqual(self.caps()["file-lines"], {"b.txt": {"": [30]}})
        self.write("b.txt", long + "more\n")
        self.assertIn("RAISED  b.txt, file-lines: 30 to 31", self.run_check("--raise", "both grew it", "b.txt")[1])
        self.assertEqual(self.caps()["file-lines"], {"b.txt": {"": [31]}})

    def test_a_stricter_limit_takes_caps_for_what_it_newly_covers(self):
        self.write("a.txt", "x\n" * 19)
        self.write("docs/b.txt", "x\n" * 30)
        self.write("c.txt", "x\n" * 25)
        self.limits({"c.txt": {"": [25]}})
        self.land()
        self.limits({"c.txt": {"": [25]}}, rules=[{**RULES[0], "limit": 15}, RULES[1]], leave_out=["*.json"])
        self.assert_broken("a.txt", "docs/b.txt")
        self.write("c.txt", "x\n" * 26)
        self.run_check("--record")
        self.assertEqual(self.caps()["file-lines"], {"a.txt": {"": [19]}, "c.txt": {"": [25]}, "docs/b.txt": {"": [30]}})
        self.write("c.txt", "x\n" * 25)
        self.assert_holds()

    def test_code_moved_out_of_a_left_out_place_gets_no_cap(self):
        self.write("docs/a.py", function("big", 18) + "y = 1\n" * 12)
        self.limits()
        self.land()
        self.git("mv", "docs/a.py", "a.py")
        self.assert_broken("a.py  [file-lines]", args=("--record", "a.py"))
        self.assertEqual(self.caps(), {"file-lines": {}, "function-lines": {}})
        # Unless the place itself is no longer left out.
        self.limits(leave_out=["*.json"])
        self.assertEqual(self.run_check("--record", "a.py")[0], 0)
        self.assert_holds()

    # What Lizard would skip

    def test_nothing_hides_a_long_function(self):
        self.write(".gitignore", "hidden.py\n")
        self.limits()
        self.land()
        long = function("long_one", 11)
        for name, text in (("a.mts", function("long_one", 11, "ts")), ("a.py", "# GENERATED " + "CODE\n" + long),
                           ("b.py", "# #lizard " + "forgive global\n" + long), ("c.py", "# #lizard " + "forgives\n" + long),
                           ("hidden.py", long), ("d.py", long), ("e.py", long)):
            self.write(name, text)
        self.git("add", "-Af")
        out = self.run_check()[1]
        self.assertEqual(out.count("long_one is 11 lines"), 7, out)

    def test_a_file_lizard_can_not_read_is_not_a_pass(self):
        self.limits()
        self.land()
        self.write("docs/lizard", '#!/bin/sh\n[ "$1" = --version ] && echo 1.26.2 || echo "Error: Fail to parse a file" >&2\n')
        (self.root / "docs/lizard").chmod(0o755)
        code, out = self.run_check(env={"LIZARD": str(self.root / "docs/lizard")})
        self.assertEqual(code, 2, out)
        self.assertIn("Fail to parse", out)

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

    def test_a_raise_does_not_cover_what_is_new_or_more_than_it_says(self):
        self.write("a.txt", "x\n" * 30)
        self.limits({"a.txt": {"": [30]}})
        self.land()
        self.write("new.txt", "x\n" * 30)
        self.assertEqual(self.run_check("--raise", "why", "new.txt")[0], 2)
        entry = {"rule": "file-lines", "name": "", "from": 30, "to": 40, "why": "both grew it", "file": "a.txt"}
        self.write("a.txt", "x\n" * 35)
        self.limits({"a.txt": {"": [41]}}, raised=[entry])
        self.assert_broken("The cap of 41 for a.txt is new or higher")
        self.limits({"a.txt": {"": [40]}}, raised=[{**entry, "why": " "}])
        self.assert_broken("The cap of 40 for a.txt is new or higher")

    def test_a_raise_does_not_cover_a_new_function_in_an_old_file(self):
        self.write("a.py", function("old", 9))
        self.limits()
        self.land()
        self.write("a.py", function("old", 9) + function("new", 11))
        code, out = self.run_check("--raise", "why", "a.py")
        self.assertEqual(code, 2, out)
        self.assertIn("New there: new in a.py", out)
        self.assertEqual(self.caps(), {"file-lines": {}, "function-lines": {}})
        self.write("a.py", function("old", 11))
        self.assertIn("RAISED  a.py old, function-lines: 10 to 11", self.run_check("--raise", "both grew it", "a.py")[1])

    def test_landings_that_hold_one_by_one_hold_against_an_older_published_base(self):
        self.write("a.txt", "x\n" * 30)
        self.limits({"a.txt": {"": [30]}})
        self.land()
        self.git("branch", "published", "main")

        def next_landing(*args, code=0):
            self.assertEqual(self.run_check(*args)[0], code) if args else None
            self.commit()
            self.assert_holds("--at", "HEAD", "--base", "main")
            self.git("push", "-q", ".", "HEAD:main")
            return self.assert_holds("--at", "HEAD", "--base", "published")

        self.write("new.txt", "x\n" * 20)
        self.write("a.txt", "x\n" * 33)
        next_landing("--raise", "one and two", "a.txt")
        self.write("a.txt", "x\n" * 35)
        self.write("new.txt", "x\n" * 24)
        out = next_landing("--raise", "three", "a.txt", "new.txt")
        self.assertIn("RAISED  a.txt, file-lines: 30 to 35. one and two; three", out)
        self.assertIn("RAISED  new.txt, file-lines: 20 to 24. three", out)
        self.write("a.txt", "x\n" * 32)  # shrinking after a raise
        self.assertIn("30 to 32", next_landing("--record", "a.txt"))
        self.write("a.txt", "x\n" * 35)  # and the same size again
        next_landing("--raise", "three", "a.txt")
        self.git("mv", "a.txt", "b.txt")
        self.assertIn("RAISED  b.txt, file-lines: 30 to 35", next_landing("--record", "b.txt"))

    def test_what_was_raised_can_move_and_be_renamed_before_the_next_publish(self):
        self.write("a.py", function("f", 15))
        self.write("a.txt", "".join(f"line {i}\n" for i in range(30)))
        self.limits({"a.txt": {"": [30]}}, {"a.py": {"f": [15]}})
        self.land()
        self.git("branch", "published", "main")

        def next_landing(*args):
            self.assertEqual(self.run_check(*args)[0], 0, self.run_check()[1])
            self.commit()
            self.assert_holds("--at", "HEAD", "--base", "main")
            self.git("push", "-q", ".", "HEAD:main")
            return self.assert_holds("--at", "HEAD", "--base", "published")

        self.write("a.py", function("f", 16))
        self.write("n.txt", "".join(f"other {i}\n" for i in range(19)))
        self.git("mv", "a.txt", "b.txt")
        self.write("limits.json", (self.root / "limits.json").read_text().replace("a.txt", "b.txt"))
        next_landing("--raise", "one", "a.py")
        self.write("n.txt", "".join(f"other {i}\n" for i in range(22)))
        self.write("b.txt", "".join(f"line {i}\n" for i in range(32)))
        next_landing("--raise", "two", "n.txt", "b.txt")
        (self.root / "a.py").unlink()
        self.write("b.py", "y = 1\n" + function("f", 16))
        self.git("mv", "n.txt", "m.txt")
        self.git("mv", "b.txt", "c.txt")
        out = next_landing("--record", "a.py", "b.py", "m.txt", "c.txt")
        for line in ("b.py f, function-lines: 15 to 16. one", "m.txt, file-lines: 20 to 22. two", "c.txt, file-lines: 30 to 32. two"):
            self.assertIn(line, out)

    def test_a_raise_stays_on_record(self):
        self.write("a.txt", "x\n" * 30)
        entry = {"rule": "file-lines", "name": "", "from": 25, "to": 30, "why": "both grew it", "file": "a.txt"}
        self.limits({"a.txt": {"": [30]}}, raised=[entry])
        self.land()
        self.limits({"a.txt": {"": [30]}})
        self.assert_broken('gone from "raised"')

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
        self.assertEqual(self.run_check("--raise", " ", "short.py")[0], 2)
        self.assertEqual(self.run_check("short.py")[0], 2)
        (self.root / "limits.json").write_bytes(b"\xff")  # an error this script doesn't expect
        self.assertEqual(self.run_check()[0], 2)

    def test_any_command_can_measure(self):
        size = {"id": "build-time", "unit": "seconds", "limit": 60, "new": "Make it quicker.", "grown": "Make it quicker."}
        self.limits(rules=[{**size, "measure": ["echo", '{"file": "app", "value": 60}']}], caps={})
        self.land()
        self.assert_holds()
        self.limits(rules=[{**size, "measure": ["echo", '{"file": "app", "value": 60.2}']}], caps={})
        self.assert_broken("app  [build-time]", "61 seconds. The limit is 60. Make it quicker.")
        found = json.loads(self.run_check("--json")[1])
        self.assertEqual((found["holds"], found["rules"][0]["largest"], found["broken"][0]["allowed"]), (False, 61, 60))


if __name__ == "__main__":
    unittest.main()
