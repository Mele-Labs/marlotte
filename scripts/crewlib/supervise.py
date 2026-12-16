"""Offline POSIX supervision for trusted workers that stay in their process group.

The host owns a private directory, a fresh log path and a sticky stop file.
This is not containment for a worker that daemonizes or creates another group.
Unknown means hold for reconciliation, never infer that a retry is safe.
"""

import math
import os
import signal
import subprocess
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


def _watch(child, output, stop, deadline):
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


def run(argv, cwd, env, timeout, stop, log):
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
        with open(log, "xb", opener=lambda path, flags: os.open(path, flags, 0o600)) as output:
            deadline = time.monotonic() + timeout
            if _latched(stop):
                return {"status": "stopped", "pid": None, "exit": None}
            child = subprocess.Popen(
                argv, cwd=cwd, env=env, stdin=subprocess.DEVNULL,
                stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                start_new_session=True, close_fds=True, shell=False,
            )
            with child.stdout:
                try:
                    status = _watch(child, output, stop, deadline)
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
