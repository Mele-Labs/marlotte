"""Host facts for the D3-C2 harness. Portable stages use only these; macOS stages say so."""
from pathlib import Path
import shutil
import subprocess as sp
import sys
import tempfile

MAC = sys.platform == "darwin"
PREFIX = "d21-c2-"
SYSTEM = ["/usr/bin", "/bin", "/usr/sbin", "/sbin"]


def scratch():
    """Parent of private roots. On macOS /tmp is a link, and roots must be canonical."""
    return Path("/private/tmp") if MAC else Path(tempfile.gettempdir()).resolve()


def search_path(*tools):
    """A PATH that holds the directories of the named tools, as found now, then the system.

    The first tool's directory comes first, then Homebrew on macOS, as before C-A4.0. A
    tool found in a system directory does not move that directory ahead of the others."""
    dirs = []
    for i, found in enumerate(map(shutil.which, tools)):
        if found and (d := str(Path(found).parent)) not in dirs + SYSTEM:
            dirs.append(d)
        if i == 0 and MAC and "/opt/homebrew/bin" not in dirs:
            dirs.append("/opt/homebrew/bin")
    return ":".join(dirs + SYSTEM)


def processes(group):
    """(rss KiB, command) for each live member of a process group. ps -axo works on both hosts."""
    table = sp.check_output(["/bin/ps", "-axo", "pgid=,rss=,comm="], text=True)
    return [(int(row[1]), Path(row[2]).name) for line in table.splitlines()
            if len(row := line.split(None, 2)) == 3 and row[0] == str(group)]


def idle(root):
    """True only when lsof positively reports no open file under root. Fails closed."""
    lsof = shutil.which("lsof") or "/usr/sbin/lsof"
    if not Path(lsof).is_file():
        raise ValueError("lsof unavailable")
    live = sp.run([lsof, "-nP", "+D", root], capture_output=True, timeout=60)
    return live.returncode == 1 and not live.stdout and not live.stderr


def mac_only(stage):
    if not MAC:
        raise ValueError(stage + " requires macOS")
