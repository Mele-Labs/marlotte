"""Offline POSIX supervision for trusted workers that stay in their process group.

The host owns a private directory, a fresh log path and a sticky stop file.
This is not containment for a worker that daemonizes or creates another group.
On loss of the operator channel, NAME.log gets a separate NAME.interruption.json
with version 1, reason owner_lost, signed exit, leader pid and drained or unknown.
Missing or uncertain observations never authorize reconciliation or retry.
"""

import json
import math
import os
from pathlib import Path
import select
import signal
import subprocess
import sys
import tempfile
import time

LOG_LIMIT = 1024 * 1024
_POLL = 0.02
_GRACE = 0.4
_DRAIN = 2.0


def _latched(path):
    try:
        path.lstat()  # A dangling link also stops the run.
    except FileNotFoundError:
        return False
    return True


def _group(pid, sig=0):
    try:
        os.killpg(pid, sig)
    except ProcessLookupError:
        return False
    return True


def _watch(child, output, stop, deadline, lost):
    pipe = child.stdout.fileno()
    os.set_blocking(pipe, False)
    remaining = LOG_LIMIT
    eof = False
    reason = None
    gone = False
    killed = False
    monitor_failed = False
    while True:
        # Limit work per pass so even a continuous writer cannot starve stop.
        for batch in range(16):
            if eof:
                break
            try:
                data = os.read(pipe, 65536)
            except BlockingIOError:
                break
            except OSError:
                monitor_failed = True
                eof = True
                break
            if not data:
                eof = True
                break
            if remaining:
                try:
                    remaining -= output.write(data[:remaining])
                except OSError:
                    monitor_failed = True
                    remaining = 0

        code = child.poll()
        if code is not None and not gone:
            gone = not _group(child.pid)
        now = time.monotonic()
        if reason is None:
            try:
                stopped = _latched(stop)
            except OSError:
                monitor_failed = True
            if monitor_failed:
                reason = "unknown"
            elif lost():
                reason = "owner_lost"
            elif stopped:
                reason = "stopped"
            elif now >= deadline:
                reason = "timeout"
            elif code is not None:
                if gone and eof:
                    return "success" if code == 0 else "failed"
                # A clean leader exit alone cannot certify a successful run.
                if gone:
                    # Only the pipe remains. Bound any inherited open descriptor.
                    deadline = min(deadline, now + _DRAIN)
                else:
                    reason = "unknown"
            if reason is not None:
                escalate = now + _GRACE
                finish = escalate + _DRAIN
                if not gone:
                    _group(child.pid, signal.SIGTERM)

        if reason is not None:
            if gone and eof:
                return "unknown" if monitor_failed else reason
            if now >= finish:
                return "unknown"
            if not gone and not killed and now >= escalate:
                _group(child.pid, signal.SIGKILL)
                killed = True

        # A full batch may have more buffered bytes behind it.
        if eof or batch < 15:
            time.sleep(_POLL)


def _supervise(argv, cwd, env, timeout, stop, log, lost):
    """Return status, leader pid and signed exit code (None if unavailable)."""
    child = None
    status = "unknown"
    try:
        if _latched(stop):
            return {"status": "stopped", "pid": None, "exit": None}
        if not math.isfinite(timeout) or timeout <= 0 or not isinstance(env, dict):
            raise ValueError("invalid supervision parameters")
        if not isinstance(argv, list) or not argv:
            raise ValueError("expected an argument list")
        if _latched(log.with_suffix(".interruption.json")):
            raise ValueError("prior interruption")
        with open(log, "xb", opener=lambda path, flags: os.open(path, flags, 0o600)) as output:
            deadline = time.monotonic() + timeout
            if _latched(stop):
                return {"status": "stopped", "pid": None, "exit": None}
            if lost():
                return {"status": "unknown", "pid": None, "exit": None}
            child = subprocess.Popen(
                argv, cwd=cwd, env=env, stdin=subprocess.DEVNULL,
                stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                start_new_session=True, close_fds=True, shell=False,
            )
            with child.stdout:
                try:
                    status = _watch(child, output, stop, deadline, lost)
                except BaseException:
                    # On monitor failure still make a bounded attempt to drain.
                    if child.returncode is None:
                        _group(child.pid, signal.SIGKILL)
                        child.wait(timeout=_DRAIN)
                    raise
            output.flush()
            os.fsync(output.fileno())
    except (OSError, ValueError, TypeError, subprocess.SubprocessError):
        status = "unknown" if child is not None else "failed"
    return {
        "status": status,
        "pid": child.pid if child is not None else None,
        "exit": child.returncode if child is not None else None,
    }


def _interruption(log, result):
    # This records process custody only. Never write a normal operator receipt.
    confirmed = result["exit"] is not None and result["status"] in {
        "owner_lost", "stopped", "timeout", "success", "failed"
    }
    record = dict(version=1, reason="owner_lost", pid=result["pid"], exit=result["exit"],
                  status="drained" if confirmed else "unknown")
    target = log.with_suffix(".interruption.json")
    with tempfile.NamedTemporaryFile(dir=log.parent) as temp:
        temp.write(json.dumps(record, separators=(",", ":")).encode() + b"\n")
        temp.flush()
        os.fsync(temp.fileno())
        os.link(temp.name, target)  # Atomic publication, never replace a record.
    directory = os.open(log.parent, os.O_RDONLY | os.O_DIRECTORY)
    try:
        os.fsync(directory)
    finally:
        os.close(directory)


def _watchdog():
    # A fresh interpreter holds no operator locks, sockets or Engine pipes.
    # Only the operator writes stdin. EOF or reparenting ends custody.
    parent, argv, cwd, env, timeout, stop, log = json.loads(sys.stdin.buffer.readline())
    log = Path(log)

    def lost():
        return os.getppid() != parent or bool(select.select([0], [], [], 0)[0])

    result = _supervise(argv, cwd, env, timeout, Path(stop), log, lost)
    if result["status"] != "owner_lost" and not lost():
        try:
            os.write(1, json.dumps(result).encode() + b"\n")
            if not select.select([0], [], [], _DRAIN)[0]:
                # A slow owner alone is not proof that it disappeared.
                if not lost():
                    sys.exit(2)
            elif os.read(0, 1) == b"!":
                return
        except BrokenPipeError:
            pass
    _interruption(log, result)
    sys.exit(2)


def run(argv, cwd, env, timeout, stop, log):
    """Wait for the sole watchdog and acknowledge its result before returning."""
    unknown = dict(status="unknown", pid=None, exit=None)
    try:
        if not isinstance(argv, list) or not argv or not isinstance(env, dict):
            raise ValueError("invalid invocation")
        if not math.isfinite(timeout) or timeout <= 0:
            raise ValueError("invalid timeout")
        request = [os.getpid(), [os.fsdecode(a) for a in argv], os.fsdecode(cwd),
                   {os.fsdecode(k): os.fsdecode(v) for k, v in env.items()},
                   timeout, os.fsdecode(stop), os.fsdecode(log)]
        wire = json.dumps(request).encode() + b"\n"
        guard = subprocess.Popen(
            [sys.executable, "-IB", os.path.abspath(__file__)], env={}, start_new_session=True,
            stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
        )
    except (OSError, ValueError, TypeError, subprocess.SubprocessError):
        return dict(status="failed", pid=None, exit=None)
    try:
        with guard.stdout, guard.stdin:
            guard.stdin.write(wire)
            guard.stdin.flush()
            result = json.loads(guard.stdout.readline(1024))
            guard.stdin.write(b"!")
        return result if guard.wait(timeout=_DRAIN) == 0 else unknown
    except (OSError, ValueError, subprocess.SubprocessError):
        return unknown
    finally:
        # Closing the private pipe asks the surviving monitor to drain. Never
        # kill it on a caller-side error while it may still own a worker.
        if guard.poll() is None:
            try:
                guard.wait(timeout=_GRACE + 2 * _DRAIN)
            except subprocess.TimeoutExpired:
                pass


if __name__ == "__main__":
    _watchdog()
