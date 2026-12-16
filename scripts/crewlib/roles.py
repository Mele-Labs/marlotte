"""Trusted local workers. Fixed checks only. No shell or free-form execution."""
import os
from pathlib import Path
import subprocess
import sys

from protocol import Session, encode, load, require, save, sha

CHECKS = {
    "accounts": ("Verify offline account identity and consent with synthetic providers",
                 ["--test", "--test-reporter=tap", "desktop/tests/agent-connection.cjs",
                  "desktop/tests/agent-transport.cjs", "desktop/tests/agent-custody.cjs",
                  "desktop/tests/agent-readiness.cjs"]),
    "startup": ("Check desktop startup and safe cleanup", ["desktop/tests/startup.cjs"]),
    "location": ("Check development and disposable profile locations", ["desktop/tests/location.cjs"]),
}


def plan(config):
    return [dict(id=name, worker="cli", task=CHECKS[name][0], needs=[])
            for name in config["checks"]]


def manifest(config, attempt, step, data):
    scope = dict(session=config["session"], plan=1, step=step, attempt=attempt,
                 worker="cli", generation=None, revision=config["revision"],
                 candidate=config["source"])
    asset = dict(name="output.log", type="text/plain", size=len(data), sha256=sha(data))
    entry = dict(id="artifact-1", title=CHECKS[step][0], kind="files", entry=None, files=[asset])
    return dict(v=1, scope=scope, artifacts=[entry])


def check_source(root):
    files = sorted((root / "source").rglob("*"))
    require(all(not p.is_symlink() for p in files), "Unexpected link")
    return sha(encode([(str(p.relative_to(root)), sha(p.read_bytes()))
                       for p in files if p.is_file()]).encode())


def work(api, config, state, step):
    root = api.root
    require(step in config["checks"] and state["view"]["approved"], "Wrong plan")
    require(check_source(root) == config["source"], "Input changed")
    state = api.change(state, "claim", plan=1, step=step)
    attempt = next(s["attempt"] for s in state["view"]["steps"] if s["id"] == step)
    state = api.change(state, "start", attempt=attempt)
    out = root / "evidence" / step
    out.mkdir()
    temp = out / "scratch"
    temp.mkdir()
    require(not (root / "STOP").exists(), "Stopped")
    node = Path(config["node"])
    require(sha(node.read_bytes()) == config["node_digest"], "Runtime changed")
    with (out / "output.log").open("xb") as log:
        result = subprocess.run([node, *CHECKS[step][1]], cwd=root / "source",
                                env=dict(HOME=str(temp), TMPDIR=str(temp), PATH="/usr/bin:/bin",
                                         MAR_UNRELATED_SECRET="sentinel"),
                                stdout=log, stderr=subprocess.STDOUT)
        log.flush()
        os.fsync(log.fileno())
    require((out / "output.log").stat().st_size <= 2**20, "Oversized log")
    data = (out / "output.log").read_bytes()
    record = manifest(config, attempt, step, data)
    save(out / "manifest.json", record)
    digest = sha(encode(record).encode())
    state = api.change(state, "attach", attempt=attempt, revision=config["revision"],
                       candidate=config["source"], manifest=digest, artifacts=1)
    api.change(state, "report", attempt=attempt, outcome="done" if not result.returncode else "failed",
               evidence="Node exit " + str(result.returncode) + "; output SHA-256 " + sha(data))


if __name__ == "__main__":
    os.umask(0o077)
    root = Path.cwd()
    config = load(root / "plan.json")
    step = sys.argv[1]
    selecting = step.startswith("select-")
    with Session(root, config, "mcp" if selecting or step == "first-mate" else "cli") as api:
        state = api.read()
        require(state["view"]["goal"] == config["goal"], "Goal mismatch")
        if selecting:
            view = state["view"]
            require(view["approved"] and view["mode"] == "running" and
                    step == "select-" + str(state["head"]), "Stale decision")
            candidates = [s["id"] for s in view["steps"] if s["phase"] == "ungranted"
                          and not s["attempt"] and s["worker"] == "cli"]
            require(candidates and candidates[0] in config["checks"], "No eligible work")
            save(root / (step + ".json"), dict(session=api.sid, head=state["head"],
                 step=candidates[0], reason="First unattempted independent check in the approved plan"))
        elif step == "first-mate":
            api.change(state, "propose", steps=plan(config))
        else:
            work(api, config, state, step)
