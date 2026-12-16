"""scripts/heavy python3 -IB scripts/crewlib/test_permit.py /absolute/staged/bin -v

docs/crew/repeatable.md: prove only the exact started attempt may consume once.
Keep the synthetic stores for inspection. No turn, model or tool dispatch.
"""
import os
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parent))
import permit
from protocol import Session, encode, load, pins, save
from roles import check_source, plan

BIN = Path(sys.argv.pop(1)).resolve(strict=True)
os.umask(0o077)
BASE = Path(tempfile.mkdtemp(prefix="permit-")).resolve()
print("Private fixtures", BASE, flush=True)


class Permit(unittest.TestCase):
    def setUp(self):
        self.root = BASE / self._testMethodName
        self.folder = self.root / "receipts"
        self.folder.mkdir(parents=True)
        (self.root / "source").mkdir()
        (self.root / "source/input").write_text("synthetic")
        c = self.config = dict(bin=str(BIN), pins=pins(BIN), goal="Check offline",
                               simulation=True, checks=["startup", "accounts"],
                               revision="a"*40, source=check_source(self.root))
        c["steps"] = plan(c)
        owner = self.owner = Session(self.root, c, "owner").__enter__()
        self.addCleanup(self.close_writer)
        c["session"] = owner.sid
        save(self.root / "plan.json", c)
        state = owner.change(owner.read(), "create", goal=c["goal"])
        state = Session(self.root, c, "mcp").change(state, "propose", steps=c["steps"])
        state = owner.change(state, "approve", plan=1)
        self.cli = Session(self.root, c, "cli")
        self.state = self.start(state, "startup")
        self.marker = self.folder / "attempt-1.permit"

    def close_writer(self):
        # Outstanding starts intentionally cannot obtain a clean closure seal.
        child = self.owner.child
        child.stdin.close()
        child.stdout.read()
        child.stdout.close()
        child.wait(timeout=12)

    def start(self, state, step):
        s = self.owner.change(state, "grant", plan=1, step=step)
        s = self.cli.change(s, "claim", plan=1, step=step)
        return self.cli.change(s, "start", attempt=s["view"]["attempts"][-1]["id"])

    def take(self, **changes):
        args = dict(root=self.root, config=self.config, state=self.state, step="startup",
                    attempt="attempt-1", provider="codex")
        return permit.consume(**{**args, **changes})

    def test_once_and_next(self):
        record = self.take()
        self.assertEqual(load(self.marker), record)
        self.assertEqual(self.marker.stat().st_mode & 0o777, 0o600)
        self.assertIs(record["network"], False)
        self.assertEqual(record["spend"], 0)
        original = self.marker.read_bytes()
        with self.assertRaises(FileExistsError):
            self.take()
        self.assertEqual(self.marker.read_bytes(), original)
        self.assertEqual(self.cli.read(), self.state)
        k = dict(attempt="attempt-1", manifest="b"*64)
        s = self.cli.change(self.state, "attach", **k, artifacts=1,
                            revision=self.config["revision"], candidate=self.config["source"])
        s = self.cli.change(s, "report", attempt="attempt-1", evidence="check", outcome="done")
        s = self.owner.change(s, "inspect", **k, status="intact")
        s = self.owner.change(s, "verify", **k, outcome="passed", evidence="checked")
        s = self.start(s, "accounts")
        self.assertEqual(self.take(state=s, step="accounts", attempt="attempt-2",
                                   provider="claude")["head"], 13)

    def test_bindings_and_stop(self):
        for change in [dict(provider="claude"), dict(attempt="../x"), dict(step="accounts"),
                       dict(config=dict(self.config, simulation=1)),
                       dict(config=dict(self.config, revision="c"*40))]:
            with self.assertRaises(ValueError):
                self.take(**change)
        with patch.object(permit.time, "time_ns", return_value=(self.folder/"4").stat().st_mtime_ns
                          + permit.TTL_NS), self.assertRaisesRegex(ValueError, "expired"):
            self.take()
        (self.root / "STOP").touch()
        with self.assertRaisesRegex(ValueError, "Stopped"):
            self.take()
        self.assertFalse(self.marker.exists())
        self.assertEqual(self.cli.read(), self.state)

    def test_replay_after_uncertain_exit(self):
        original = permit._burn

        def lose_reply(path, record):
            original(path, record)
            raise OSError("lost response after burn")

        with patch.object(permit, "_burn", lose_reply), self.assertRaises(OSError):
            self.take()
        before = self.marker.read_bytes()
        with self.assertRaises(FileExistsError):
            self.take()
        self.assertEqual(before, self.marker.read_bytes())

    def test_duplicate_key(self):
        path = self.folder / "3.intent"
        path.write_bytes(b'{"role":"cli",' + path.read_bytes()[1:])
        with self.assertRaisesRegex(ValueError, "Noncanonical"):
            self.take()
        self.assertFalse(self.marker.exists())

    def test_source_change_during_release(self):
        original = permit._burn

        def drift(path, record):
            original(path, record)
            (self.root / "source/input").write_text("changed")

        with patch.object(permit, "_burn", drift), self.assertRaisesRegex(ValueError, "Changed"):
            self.take()
        self.assertTrue(self.marker.is_file())

    def test_pending(self):
        (self.root / "pending.json").symlink_to("missing")
        with self.assertRaisesRegex(ValueError, "unresolved"):
            self.take()
        self.assertFalse(self.marker.exists())

    def test_owner_and_intent(self):
        path = self.folder / "4"
        path.write_text(encode(dict(load(path), principal="cli")) + "\n")
        with self.assertRaisesRegex(ValueError, "mismatch"):
            self.take()
        self.assertFalse(self.marker.exists())

    def test_stop_during_consumption(self):
        original = permit._burn

        def interrupt(path, record):
            original(path, record)
            (self.root / "STOP").touch()

        with patch.object(permit, "_burn", interrupt), self.assertRaisesRegex(ValueError, "Stopped"):
            self.take()
        self.assertTrue(self.marker.is_file(), "Never discard a potentially released attempt")
        self.assertEqual(self.cli.read(), self.state)

    def test_paused_engine(self):
        self.owner.invoke("pause", dict(head=6, session=self.owner.sid, id="f"*32))
        with self.assertRaisesRegex(ValueError, "Stale"):
            self.take()
        self.assertFalse(self.marker.exists())


if __name__ == "__main__":
    unittest.main()
