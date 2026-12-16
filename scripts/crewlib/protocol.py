"""Offline host boundaries. No client can submit an owner operation via MCP."""
import hashlib
import json
import os
from pathlib import Path
import secrets
import subprocess
import sys


def require(ok, reason):
    if not ok:
        raise ValueError(reason)


def encode(data):
    return json.dumps(data, separators=(",", ":"), ensure_ascii=False)


def sha(data):
    return hashlib.sha256(data).hexdigest()


def save(path, data):
    with path.open("x") as out:
        out.write(encode(data) + "\n")
        out.flush()
        os.fsync(out.fileno())
    fd = os.open(path.parent, os.O_RDONLY)
    try:
        os.fsync(fd)
    finally:
        os.close(fd)


def load(path):
    return json.loads(path.read_bytes())


def pins(folder):
    return {p.name: sha(p.read_bytes()) for p in sorted(folder.iterdir())
            if p.is_file() and not p.is_symlink()}


def env(root):
    return dict(HOME=str(root), TMPDIR=str(root),
                PATH=str(Path(sys.executable).parent) + ":/usr/bin:/bin")


class Session:
    def __init__(self, root, config, role):
        self.root, self.role = root, role
        folder = Path(config["bin"])
        require(pins(folder) == config["pins"], "Build changed")
        self.exe = folder / "voyage"
        self.store = root / "store"
        self.child = None
        self.sid = config.get("session")
        self.ticket = ["--ticket", self.store / (role + ".ticket")]

    def __enter__(self):
        if self.role == "owner":
            args = ["assign", self.store]
            if self.sid:
                seal = self.root / "closure.json"
                previous = load(seal)
                require(previous["session"] == self.sid, "Wrong session")
                seal.rename(self.root / ("used-" + secrets.token_hex(12)))
                args = ["restore", self.store, self.sid, previous["seal"]]
            self.child = subprocess.Popen([self.exe, *args], cwd=self.root,
                                          env=env(self.root), stdin=-1, stdout=-1)
            try:
                ready = self.receive()
                require(ready["ok"] and ready["ready"] and
                        self.sid in (None, ready["session"]), "Engine unavailable")
                self.sid = ready["session"]
            except BaseException:
                self.child.stdin.close()
                self.child.wait(timeout=12)
                raise
        return self

    def receive(self):
        data = self.child.stdout.readline(262144)
        require(data.endswith(b"\n"), "No Engine reply")
        return json.loads(data)

    def __exit__(self, exc, *_):
        if self.child:
            self.child.stdin.close()
            try:
                closing = self.receive()
            finally:
                code = self.child.wait(timeout=12)
            require(not code and closing.get("closed") and closing["session"] == self.sid,
                    "Engine held the session")
            if exc is None:
                save(self.root / "closure.json", closing)

    def invoke(self, op, data):
        name = "assignment." + op
        if self.role == "owner":
            wire = ("call " + name + " " + encode(data) + "\n").encode()
            require(len(wire) <= 4096, "Request too large")
            self.child.stdin.write(wire)
            self.child.stdin.flush()
            reply = self.receive()
        elif self.role == "cli":
            result = subprocess.run([self.exe, "call", self.store, name, encode(data),
                                     *self.ticket], env=env(self.root), cwd=self.root,
                                    stdout=-1, timeout=10, check=True)
            reply = json.loads(result.stdout)
        else:
            require(self.role == "mcp", "Unknown role")
            frames = [
                dict(id=1, method="initialize", params=dict(protocolVersion="2025-06-18",
                     capabilities={}, clientInfo=dict(name="first-mate", version="1"))),
                dict(method="notifications/initialized"),
                dict(id=2, method="tools/call", params=dict(name=name, arguments=data))]
            wire = "".join(encode(dict(jsonrpc="2.0", **f)) + "\n" for f in frames)
            require(all(len(line.encode()) < 4096 for line in wire.splitlines()), "Frame too large")
            output = subprocess.run([self.exe, "mcp", self.store, *self.ticket],
                                    input=wire.encode(), cwd=self.root, stdout=-1,
                                    env=env(self.root), check=True, timeout=12)
            init, response = map(json.loads, output.stdout.splitlines())
            require(init["id"] == 1 and "tools" in init["result"]["capabilities"]
                    and response["id"] == 2 and not response["result"]["isError"],
                    "MCP request refused")
            return response["result"]["structuredContent"]
        require(reply["ok"], "Engine refused " + op)
        return reply["result"]

    def read(self):
        state = self.invoke("read", {})
        require(state["session"] == self.sid, "Session mismatch")
        return state

    def change(self, state, op, **fields):
        key = secrets.token_hex(16)
        request = dict(id=key, session=self.sid, head=state["head"], **fields)
        pending = self.root / "pending.json"
        save(pending, dict(role=self.role, op=op, request=request))
        receipt = self.invoke(op, request)["receipt"]
        require(receipt["input"] == request and receipt["principal"] == self.role and
                receipt["id"] == key and receipt["session"] == self.sid and
                receipt["op"] == "assignment." + op and receipt["head"] == state["head"] + 1,
                "Receipt mismatch")
        save(self.root / "receipts" / str(receipt["head"]), receipt)
        current = self.read()
        require(current["head"] == receipt["head"], "Unexpected concurrent change")
        pending.rename(self.root / "receipts" / (str(current["head"]) + ".intent"))
        return current
