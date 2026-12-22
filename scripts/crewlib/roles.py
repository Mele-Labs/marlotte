"""Trusted local workers. Fixed checks only. No shell or free-form execution."""
import json
import os
import re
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


# Reviewed ordered case names on the supported Node 24 / macOS runner.
# Timing is intentionally excluded. See docs/crew/offline-work.md for updates.
INVENTORY = {
    "accounts": (64, "705ee4a3eb7507f0d05e4180526247981437a5da75e3e73f6270bd4c1768e2e3"),
    "startup": (15, "71d446ebf2647d68034fdfe0a100941b04c01b422ccbf95a9dc17ad466d4f51c"),
    "location": (7, "5473851ed181ad3850776001e1e9421832aa448a26a7dc7e2fcdc631690cf02e"),
}


def completed_cases(step, data):
    """Only a complete, known passing transcript earns a count."""
    if step not in INVENTORY or not data.endswith(b"\n"):
        return 0
    count, expected = INVENTORY[step]
    lines = data[:-1].split(b"\n")
    if step == "accounts":
        if len(lines) != 1 + 6 * count + 9 or lines[0] != b"TAP version 13":
            return 0
        duration = rb"[0-9]+(?:\.[0-9]+)?"
        names = []
        for i in range(count):
            start = 1 + 6 * i
            title, result, begin, timing, kind, end = lines[start:start+6]
            name = title.removeprefix(b"# Subtest: ")
            if (title == name or result != b"ok %d - " % (i+1) + name
                    or (begin, kind, end) != (b"  ---", b"  type: 'test'", b"  ...")
                    or not re.fullmatch(b"  duration_ms: " + duration, timing)):
                return 0
            names.append(name)
        if (lines[-9:-1] != [b"1..%d" % count, b"# tests %d" % count, b"# suites 0",
                             b"# pass %d" % count, b"# fail 0", b"# cancelled 0",
                             b"# skipped 0", b"# todo 0"]
                or not re.fullmatch(b"# duration_ms " + duration, lines[-1])):
            return 0
    else:
        names = lines
    return count if len(names) == count and sha(b"\n".join(names)) == expected else 0


def check_summary(step, phase, data):
    # Do not forward raw process output or claim a pass before verification.
    count = completed_cases(step, data)
    if count and phase == "passed":
        return f"{count} of {count} expected checks passed"
    if data == b"Host: simulated proposal unavailable. Check not run.\n":
        return "Check not run. The simulated proposal was unavailable."
    if phase == "failed":
        return "Verification failed. Check the process exit and compare the log with the expected tests."
    return "The complete set of expected results has not been verified."


def plan(config):
    return [dict(id=name, worker="cli", task=CHECKS[name][0], needs=[])
            for name in config["checks"]]


def manifest(config, attempt, step, data, response=None):
    scope = dict(session=config["session"], plan=1, step=step, attempt=attempt,
                 worker="cli", generation=None, revision=config["revision"],
                 candidate=config["source"])
    asset = dict(name="output.log", type="text/plain", size=len(data), sha256=sha(data))
    entry = dict(id="artifact-1", title=CHECKS[step][0], kind="files", entry=None, files=[asset])
    if config.get("simulation"):
        result = json.loads(response)
        require(result["step"] == step and result["attempt"] == attempt
                and isinstance(result["summary"], str) and len(result["summary"].encode()) <= 4096
                and isinstance(result["html"], str) and len(result["html"].encode()) <= 32768,
                "Unbound provider result")
        for name, mime, raw in (("turn.json", "application/json", response),
                                ("review.html", "text/html", result["html"].encode())):
            entry["files"].append(dict(name=name, type=mime, size=len(raw), sha256=sha(raw)))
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
    response = None
    missed = False
    if config.get("simulation"):
        from permit import consume
        from turn import run_turn, TurnError
        provider = "claude" if step == "accounts" else "codex"
        request = dict(goal=config["goal"], step=step, task=CHECKS[step][0], attempt=attempt,
                       session=api.sid, revision=config["revision"])
        scratch = out / "provider"
        scratch.mkdir()
        permit = consume(root, config, state, step, attempt, provider)
        require(not os.path.lexists(root / "STOP"), "Stopped before send")
        # A fixture can only propose a check. A missing proposal means the
        # host never ran that check. Never apply this inference to a live turn.
        import time
        require(time.time_ns() < permit["expires_ns"], "Expired before dispatch")
        try:
            reply = run_turn(provider, request, scratch)
        except TurnError:
            missed = True
            reply = dict(step=step, attempt=attempt, origin="host",
                         summary="No valid simulated reply. The local check did not run.",
                         html="<p>Host observation. No proposal was accepted. No retry was made.</p>")
        require(reply["step"] == step and reply["attempt"] == attempt, "Wrong provider turn")
        save(out / "turn.json", reply)
        response = (out / "turn.json").read_bytes()
        with (out / "review.html").open("xb") as review:
            review.write(reply["html"].encode())
            review.flush()
            os.fsync(review.fileno())
        require(not os.path.lexists(root / "STOP") and check_source(root) == config["source"],
                "Stopped or source changed")
    node = Path(config["node"])
    require(sha(node.read_bytes()) == config["node_digest"], "Runtime changed")
    with (out / "output.log").open("xb") as log:
        if missed:
            log.write(b"Host: simulated proposal unavailable. Check not run.\n")
            reason = "Simulated proposal unavailable"
            passed = False
        else:
            result = subprocess.run([node, *CHECKS[step][1]], cwd=root / "source",
                                    env=dict(HOME=str(temp), TMPDIR=str(temp), PATH="/usr/bin:/bin",
                                             MAR_UNRELATED_SECRET="sentinel"),
                                    stdout=log, stderr=subprocess.STDOUT)
            passed = result.returncode == 0
            reason = "Node exit " + str(result.returncode)
        log.flush()
        os.fsync(log.fileno())
    require((out / "output.log").stat().st_size <= 2**20, "Oversized log")
    data = (out / "output.log").read_bytes()
    record = manifest(config, attempt, step, data, response)
    save(out / "manifest.json", record)
    digest = sha(encode(record).encode())
    state = api.change(state, "attach", attempt=attempt, revision=config["revision"],
                       candidate=config["source"], manifest=digest, artifacts=1)
    api.change(state, "report", attempt=attempt, outcome="done" if passed else "failed",
               evidence=reason + "; output SHA-256 " + sha(data))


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
