"""Consume once after Engine start, before a fixed offline simulation only.

The trusted serial operator authenticates the plan digest. CLI cannot query
owner receipts, so require the operator's private originals and matching intents.
No receipt or file in this module grants a live provider operation.
"""
import json
import os
import re
import stat
import time

from protocol import Session, encode, require, sha
from roles import check_source, plan

TTL_NS = 60_000_000_000


def _private(path, directory=False):
    st = path.lstat()
    kind = stat.S_ISDIR(st.st_mode) if directory else stat.S_ISREG(st.st_mode) and st.st_nlink == 1
    require(kind and st.st_uid == os.getuid() and not st.st_mode & 0o077, "Unsafe permit custody")
    return st


def _original(path):
    _private(path)
    raw = path.read_bytes()
    value = json.loads(raw)
    require(raw == (encode(value) + "\n").encode(), "Noncanonical record: " + path.name)
    return value


def _check_open(root):
    for name in ("STOP", "pending.json", "result.json"):
        try:
            (root / name).lstat()
        except FileNotFoundError:
            continue
        raise ValueError("Stopped or unresolved operation")


def _chain(config, attempts):
    yield "owner", "create", dict(goal=config["goal"])
    yield "mcp", "propose", dict(steps=config["steps"])
    yield "owner", "approve", dict(plan=1)
    for index, item in enumerate(attempts, 1):
        key = item["id"]
        require(key == f"attempt-{index}" and item["worker"] == "cli" and
                item["generation"] is None, "Unexpected attempt identity")
        yield "owner", "grant", dict(plan=1, step=item["step"])
        yield "cli", "claim", dict(plan=1, step=item["step"])
        yield "cli", "start", dict(attempt=key)
        if index != len(attempts):
            require(item["phase"] in ("passed", "failed") and item["bundle"]["status"] == "intact",
                    "Previous attempt unresolved")
            manifest = item["bundle"]["manifest"]
            yield "cli", "attach", dict(attempt=key, manifest=manifest, revision=config["revision"],
                                        candidate=config["source"], artifacts=1)
            yield "cli", "report", dict(attempt=key, **item["report"])
            yield "owner", "inspect", dict(attempt=key, manifest=manifest, status="intact")
            yield "owner", "verify", dict(attempt=key, **item["verification"])


def _receipts(folder, config, state):
    session = config["session"]
    chain = list(_chain(config, state["view"]["attempts"]))
    require(len(chain) == state["head"], "Unexpected receipt count")
    expected = {str(i) + suffix for i in range(1, len(chain) + 1) for suffix in ("", ".intent")}
    expected.update(a["id"] + ".permit" for a in state["view"]["attempts"][:-1])
    observed = {p.name for p in folder.iterdir()}
    marker = state["view"]["attempts"][-1]["id"] + ".permit"
    require(observed in (expected, expected | {marker}), "Missing or unexpected receipts")
    ids, records = set(), []
    for head, (role, op, fields) in enumerate(chain, 1):
        path = folder / str(head)
        intent = folder / (str(head) + ".intent")
        r = _original(path)
        key = r["id"]
        require(re.fullmatch("[a-f0-9]{32}", key) and key not in ids, "Invalid operation ID")
        ids.add(key)
        request = dict(id=key, session=session, head=head-1, **fields)
        receipt = dict(id=key, session=session, head=head, principal=role,
                       op="assignment." + op, v=1, input=request)
        # Dict equality in Python equates True and 1. Compare serialized types as well.
        require(_same(r, receipt) and _same(_original(intent), dict(role=role, op=op, request=request)),
                f"Receipt or intent mismatch at {head}")
        records.append(r)
    return records


def _same(a, b):
    return json.dumps(a, sort_keys=True) == json.dumps(b, sort_keys=True)


def _burn(path, record):
    # Never remove even a partial write. An interrupted turn needs reconciliation.
    fd = os.open(path, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600)
    with os.fdopen(fd, "wb") as out:
        out.write((encode(record) + "\n").encode())
        out.flush()
        os.fsync(out.fileno())
    directory = os.open(path.parent, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW)
    try:
        os.fsync(directory)
    finally:
        os.close(directory)


def consume(root, config, state, step, attempt, provider):
    folder = root / "receipts"
    _private(root, True)
    _private(folder, True)
    _check_open(root)
    require(config.get("simulation") is True and encode(config) == encode(_original(root / "plan.json")),
            "Only the approved simulation plan may run")
    require(re.fullmatch("[0-9a-f]{40}", config["revision"]) and
            re.fullmatch("[0-9a-f]{64}", config["source"]) and
            config["source"] == check_source(root), "Wrong revision or source")
    require(step in config["checks"] and config["steps"] == plan(config) and
            provider == ("claude" if step == "accounts" else "codex"), "Wrong task or provider")
    view = state["view"]
    require(state["session"] == config["session"] and view["plan"] == 1 and
            view["goal"] == config["goal"] and view["approved"] is True and
            view["mode"] == "running" and view["outstanding"] == 1, "No active approved plan")
    tasks = [{k: s[k] for k in ("id", "task", "worker", "needs")} for s in view["steps"]]
    require(tasks == config["steps"], "Approved tasks changed")
    item = next(s for s in view["steps"] if s["id"] == step)
    current = view["attempts"][-1]
    require(item["attempt"] == current["id"] == attempt and current["step"] == step and
            item["phase"] == current["phase"] == "started" and current["bundle"] is None and
            item["delegate"] is None and item["generation"] is None and item["granted"] is False,
            "Expected one started CLI attempt")
    records = _receipts(folder, config, state)
    grant, claim, start = records[-3:]
    grant_stat = _private(folder / str(grant["head"]))
    issued = grant_stat.st_mtime_ns
    expires = min(issued, getattr(grant_stat, "st_birthtime_ns", issued)) + TTL_NS

    def fence():
        _check_open(root)
        require(issued <= time.time_ns() < expires, "Grant expired or clock changed")

    fence()
    with Session(root, config, "cli") as cli:
        for receipt in (claim, start):
            reply = cli.invoke("receipt", dict(session=cli.sid, id=receipt["id"]))
            require(_same(reply["receipt"], receipt), "Engine receipt changed")
        require(_same(cli.read(), state), "Stale Engine snapshot")
        fence()
        record = dict(v=1, simulation=True, network=False, spend=0, uses=1, provider=provider,
                      session=cli.sid, plan=1, head=state["head"], step=step, task=item["task"],
                      attempt=attempt, revision=config["revision"], source=config["source"],
                      approval=sha(encode(config).encode()), chain=sha(encode(records).encode()),
                      grant=grant["id"], claim=claim["id"], start=start["id"], expires_ns=expires)
        _burn(folder / (attempt + ".permit"), record)
        require(_same(cli.read(), state), "Engine changed after consumption")
        require(encode(config) == encode(_original(root / "plan.json")) and
                config["source"] == check_source(root) and
                _same(_receipts(folder, config, state), records) and
                _same(_original(folder / (attempt + ".permit")), record),
                "Changed release evidence")
        fence()
        return record
