"""Deterministic races in a disposable Cargo layout. No installed or live inputs."""
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

import slot


class Sampling(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name).resolve()
        self.deps = self.root / "controls/debug/deps"
        self.deps.mkdir(parents=True)

    def test_concurrent_cargo_temp_replacement(self):
        # Force the historical interleaving after readdir, before lstat.
        transient = self.deps / "libcrate.rmeta.tmp"
        transient.write_bytes(b"temporary")
        stable = self.deps / "libcrate.rlib"
        stable.write_bytes(b"x" * 8192)
        real = Path.lstat

        def publish():
            transient.unlink()
            (self.deps / "next.rmeta.tmp").write_bytes(b"next")

        def racing(path):
            if path == transient:
                worker.submit(publish).result(timeout=3)
            return real(path)

        with ThreadPoolExecutor(max_workers=1) as worker, patch.object(Path, "lstat", racing):
            size, missing = slot.active_bytes(self.root)
        self.assertEqual(missing, 1)
        self.assertGreaterEqual(size, stable.stat().st_blocks * 512)
        self.assertEqual(slot.active_bytes(self.root)[1], 0)

    def test_root_loss_and_hard_errors_propagate(self):
        with self.assertRaises(FileNotFoundError):
            slot.active_bytes(self.root / "absent")
        real = Path.lstat

        def denied(path):
            if path == self.deps:
                raise PermissionError()
            return real(path)

        with patch.object(Path, "lstat", denied), self.assertRaises(PermissionError):
            slot.active_bytes(self.root)

    def test_links(self):
        a = self.root / "data"
        a.write_bytes(b"x" * 8192)
        (self.root / "also").hardlink_to(a)
        (self.root / "loop").symlink_to(self.root)
        expected = sum(p.lstat().st_blocks * 512 for p in (
            self.root, self.deps, self.deps.parent, self.deps.parent.parent,
            a, self.root / "loop"))
        self.assertEqual(slot.active_bytes(self.root), (expected, 0))

    def test_changed_root_and_strict_settled_check(self):
        s = slot.Slot.__new__(slot.Slot)
        s.root = s.e = s.seed = self.root
        s.owner = slot.identity(self.root)
        with patch.object(slot, "identity", side_effect=[s.owner, [0, 0]]), \
                self.assertRaisesRegex(ValueError, "replaced"):
            s.space(samples=[])
        with patch.object(slot, "allocated", side_effect=OSError()), self.assertRaises(OSError):
            s.space()
        with patch.object(slot, "active_bytes", return_value=(8 * slot.GIB, 1)), \
                self.assertRaisesRegex(ValueError, "capacity"):
            s.space(samples=[])


if __name__ == "__main__":
    unittest.main(verbosity=2)
