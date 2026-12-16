"""Offline supervised First mate and crew. Use assignment.md and scripts/heavy."""
import json
import os
from pathlib import Path
import runpy
import tempfile

# The execution host requires the physical path of the enrolled executable.
for key in ("CARGO_TARGET_DIR", "TMPDIR"):
    os.environ[key] = str(Path(os.environ[key]).resolve(strict=True))

native = runpy.run_path(str(Path(__file__).with_name("native_test.py")))
Desktop = native["Desktop"]
request = dict(intent="desktop-41", body=native["QUESTION"])


def exercise(case):
    root = Path(tempfile.mkdtemp(prefix="crew-")).resolve()
    print("Retained", root, case, flush=True)
    allocation = native["a1"]["allocate"](root)
    (root / "enrollment.json").write_text(json.dumps(allocation))
    source = root / "allocation/work/src/main.rs"
    fixture = root / "fixture/src/main.rs"
    before = fixture.read_bytes()
    expected = before.replace(b'"Hello"', b'"Hello, crew!"', 1)
    assert expected != before
    client = Desktop(root, allocation, True)
    try:
        assert client.call("observe")["state"] == "idle"
        assert client.call("submit", intent="desktop-41", body="other") is None
        assert source.read_bytes() == before
        started = client.call("submit", **request)
        assert source.read_bytes() == expected
        if case == "stop":
            result = client.call("interrupt", attempt=started["attempt"])
            assert result["state"] == "interrupted" and result["patch"]
        elif case == "success":
            result = client.finish("review")
            assert result["preview"] and result["patch"]
    finally:
        client.close()

    modified = source.stat().st_mtime_ns
    client = Desktop(root, allocation)
    try:
        latest = client.call("observe")
        assert latest["state"] == ("interrupted" if case == "stop" else "review")
        assert latest["usage"]["attempts"] == 1
        assert client.call("submit", **request)["state"] == latest["state"]
        assert client.call("observe")["usage"]["attempts"] == 1
    finally:
        client.close()
    assert source.stat().st_mtime_ns == modified and source.read_bytes() == expected
    assert fixture.read_bytes() == before and not list(root.glob("s51-*"))
    (root / "outcome.json").write_text(json.dumps(latest))
    print("PASS", case, latest["state"], flush=True)


if __name__ == "__main__":
    os.umask(0o077)
    for case in ("success", "stop", "detached"):
        exercise(case)
