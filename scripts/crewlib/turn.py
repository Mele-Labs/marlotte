"""One deterministic offline proposal. No approval, execution or recovery authority."""

import base64
import hashlib
import math
import struct
import json
import os
from pathlib import Path
import re
import select
import stat
import subprocess
import sys
import time

_TIMEOUT = 3.0
_INPUT = 4096
_OUTPUT = 12288
_FIELDS = {"goal", "step", "task", "attempt", "session", "revision"}
_CHECKLIST = {
    "accounts": (
        "A visible account alone cannot authorize a connection.",
        "Compare synthetic identities and look for denied or stale consent.",
        "Check that transport and custody reject a mismatched account."
    ),
    "startup": (
        "A startup failure can leave resources in use.",
        "Check ownership before opening a profile and after acquiring the lock.",
        "Look for cleanup on refusal and safe reopening of the original profile."
    ),
    "location": (
        "A path alias can point a disposable run at an existing profile.",
        "Compare the development location with explicit disposable locations.",
        "Check rejected overrides, links and protected Engine paths."
    ),
}


class TurnError(RuntimeError):
    """Do not infer a safe retry or completion from an absent or invalid proposal."""


def _wire(value):
    return (json.dumps(value, sort_keys=True, ensure_ascii=False, separators=(",", ":"))
            + "\n").encode()


def _validate(provider, request):
    if (type(provider) is not str or provider not in ("claude", "codex")
            or type(request) is not dict or request.keys() != _FIELDS
            or any(type(v) is not str or not v.isprintable() or not v
                   or len(v.encode()) > 512 for v in request.values())
            or request["step"] not in _CHECKLIST
            or not re.fullmatch("attempt-[1-9][0-9]{0,8}", request["attempt"])
            or not re.fullmatch("[0-9a-f]{32}", request["session"])
            or not re.fullmatch("[0-9a-f]{40}", request["revision"])):
        raise ValueError("Invalid offline turn")


def _illustration(step):
    # Small synthetic examples. Neither clip represents a worker result.
    if step == "accounts":
        data = Path(__file__).with_name("stages.webm").read_bytes()
        uri = "data:video/webm;base64," + base64.b64encode(data).decode()
        return (f'<figure><video src="{uri}" aria-label="Connection stages"></video>'
                '<figcaption>Illustration only. The marker moves from identity to permission '
                'to connection.</figcaption></figure>')
    if step == "startup":
        samples = bytes(round(128 + 24 * math.sin(i * math.tau * 440 / 8000)
                              * math.sin(i * math.pi / 2000)) for i in range(2000))
        wav = struct.pack("<4sI8sIHHIIHH4sI", b"RIFF", 36 + len(samples), b"WAVEfmt ",
                          16, 1, 1, 8000, 8000, 1, 8, b"data", len(samples)) + samples
        uri = "data:audio/wav;base64," + base64.b64encode(wav).decode()
        return (f'<figure><audio src="{uri}" aria-label="Example cue"></audio>'
                '<figcaption>Illustration only. A short, soft tone.</figcaption></figure>')
    return ""


def _proposal(provider, request):
    step, attempt = request["step"], request["attempt"]
    reason, first, second = _CHECKLIST[step]
    # Bind even fields that must never be copied into the evidence document.
    binding = hashlib.sha256(provider.encode() + b"\0" + _wire(request)).hexdigest()
    summary = f"Simulated {provider.title()} proposes the {step} check. {reason}"
    document = f"""<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; base-uri 'none'; form-action 'none'">
<title>Offline proposal for {step}</title></head>
<body><main><h1>Proposed {step} check</h1>
<p>{summary}</p><p>Proposal only. Inspect the separate worker result before drawing conclusions.</p>
<details open><summary>Verification checklist</summary>
<ol><li><label><input type="checkbox">{first}</label></li>
<li><label><input type="checkbox">{second}</label></li>
<li><label><input type="checkbox">Compare the exit status and output with the evidence for {attempt}.</label></li></ol></details>
<details name="compare"><summary>Proposal</summary><p>{reason}</p></details>
<details name="compare"><summary>Worker result</summary><p>Use the separate output log for {attempt}.</p></details>
<details><summary>Request fingerprint</summary><code>{binding}</code></details>
</main></body></html>"""
    # Proposal guidance is separate from the actual outcome in the local log.
    summary = (f"**Simulated {provider.title()}** proposes the `{step}` check. {reason}\n\n"
               f"| Review | What to look for |\n| --- | --- |\n"
               f"| Scope | {first} |\n| Evidence | {second} |")
    illustration = _illustration(step)
    # Exclude the chart itself. Measure the three independent strings before
    # concatenation and after JSON escaping, without string delimiters.
    parts = [summary, document, illustration]
    chart = dict(title="Proposal size before adding this chart",
                 labels=["Message", "Review markup", "Media figure"],
                 series=[dict(name="Original text", unit="bytes",
                              values=[len(part.encode()) for part in parts]),
                         dict(name="JSON-escaped text", unit="bytes",
                              values=[len(_wire(part)) - 3 for part in parts])])
    body = "<chart>" + _wire(chart).decode().strip() + "</chart>"
    document = document.replace("</main>", illustration + body + "</main>")
    return dict(step=step, attempt=attempt, summary=summary, html=document)


def _exchange(provider, wire, scratch):
    end = time.monotonic() + _TIMEOUT
    child = subprocess.Popen([sys.executable, "-IB", str(Path(__file__).resolve()), provider],
                             cwd=scratch, env={}, stdin=-1, stdout=-1, stderr=-1, close_fds=True)
    try:
        # Keep the worker's process group. No descendant can inherit operator
        # tickets or a response channel other than these dedicated pipes.
        reply = bytearray()
        pipes = [child.stdout, child.stderr]
        writing = [child.stdin]
        for stream in pipes + writing:
            os.set_blocking(stream.fileno(), False)
        while pipes or writing:
            ready, writable, _ = select.select(pipes, writing, [], max(0, end - time.monotonic()))
            if time.monotonic() >= end:
                raise TimeoutError
            if writable:
                wire = wire[os.write(child.stdin.fileno(), wire):]
                if not wire:
                    writing.pop().close()
            for stream in ready:
                data = os.read(stream.fileno(), _OUTPUT + 1 - len(reply))
                if not data:
                    pipes.remove(stream)
                elif stream is child.stderr or len(data) + len(reply) > _OUTPUT:
                    raise ValueError
                else:
                    reply.extend(data)
        if child.wait(timeout=max(0, end - time.monotonic())) != 0:
            raise ValueError
        return bytes(reply)
    finally:
        for stream in (child.stdin, child.stdout, child.stderr):
            stream.close()
        if child.poll() is None:
            child.kill()
            child.wait(timeout=1)


def run_turn(provider, request, scratch):
    """Propose exactly one approved named check in a trusted private directory."""
    _validate(provider, request)
    from roles import CHECKS  # Host catalogue only. The child receives no command.
    if request["task"] != CHECKS[request["step"]][0] or not isinstance(scratch, Path):
        raise ValueError("Wrong offline check or directory")
    try:
        info = scratch.lstat()
        safe = (stat.S_ISDIR(info.st_mode) and info.st_uid == os.getuid()
                and not info.st_mode & 0o077 and not any(scratch.iterdir()))
    except OSError:
        safe = False
    wire = _wire(request)
    if not safe or len(wire) > _INPUT:
        raise ValueError("Invalid offline turn boundary")
    expected = _wire(_proposal(provider, request))
    try:
        reply = _exchange(provider, wire, scratch)
    except (OSError, ValueError, subprocess.SubprocessError):
        raise TurnError("Offline proposal unavailable") from None
    # This exact comparison is specific to a deterministic fixture. It rejects
    # extra frames, duplicate keys, executable markup and foreign bindings.
    if reply != expected:
        raise TurnError("Offline proposal mismatch")
    return json.loads(reply)


if __name__ == "__main__":
    try:
        raw = sys.stdin.buffer.read(_INPUT + 1)
        if len(raw) > _INPUT or len(sys.argv) != 2:
            raise ValueError
        turn = json.loads(raw)
        _validate(sys.argv[1], turn)
        if raw != _wire(turn):
            raise ValueError
        sys.stdout.buffer.write(_wire(_proposal(sys.argv[1], turn)))
    except (ValueError, RecursionError):
        sys.exit(2)
