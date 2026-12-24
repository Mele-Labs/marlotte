"""What scripts/measure-size keeps of what it measured before."""
import os
import shutil

from ship import Ship, function


class Kept(Ship):
    def test_what_was_measured_before_is_not_read_again_and_the_answer_is_the_same(self):
        self.limits(functions={"long.py": {"long": [12]}})
        self.write("long.py", function("long", 12) + function("short", 3))
        self.write("same.rs", function("same", 4, "rs"))
        self.land()
        real, asked = shutil.which("lizard", path=os.environ["PATH"] + ":" + os.path.expanduser("~/.local/bin")), self.cache.with_name("asked")
        spy = self.cache.with_name("lizard")
        spy.write_text(f'#!/bin/sh\n[ "$1" = --version ] || {{ for last; do :; done; wc -l < "$last" >> "{asked}"; }}\nexec "{real}" "$@"\n')
        spy.chmod(0o755)
        see = lambda *args: self.run_check(*args, env={"LIZARD": str(spy)})
        cold = see("--json")
        self.assertEqual(cold[0], 0, cold[1])
        self.assertEqual(see("--json"), cold)
        self.assertEqual(asked.read_text().split(), ["2"])  # The list has no newline at its end, so one less than its files.
        kept = self.cache.read_bytes()
        for damaged in (b"", b"no", kept[:-9], kept.replace(b'"long",1,12', b'"long",1,10'), kept.partition(b"\n")[2]):
            self.cache.write_bytes(damaged)
            self.assertEqual(see("--json"), cold)
            self.assertEqual(self.cache.read_bytes(), kept)
        self.assertEqual(asked.read_text().split(), ["2"] * 6)
        # The same words in another language are another thing, and one more line is noticed.
        self.write("moved/long.py", function("long", 12) + function("short", 3))
        self.write("same.txt", function("long", 13))
        self.write("long.py", function("long", 13) + function("short", 3))
        code, out = see()
        self.assertEqual(code, 1)
        self.assertIn("long is 13 lines. It was already over and may not pass 12.", out)
        self.assertIn("moved/long.py:1", out)
        self.assertEqual(asked.read_text().split(), ["2"] * 6 + ["0"])

    def test_without_a_place_to_keep_anything_it_measures_all_the_same(self):
        self.limits()
        self.land()
        self.write("long.py", function("long", 11))
        for place in ("/dev/null/cache", str(self.root)):
            code, out = self.run_check(env={"LIMITS_CACHE": place})
            self.assertEqual((code, out.count("long is 11 lines")), (1, 1), out)
        self.assertEqual(sorted(path.name for path in self.cache.parent.iterdir()), ["ship"])
