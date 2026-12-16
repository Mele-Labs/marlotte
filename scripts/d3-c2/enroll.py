"""Record, then recheck, the one repository revision an assignment may qualify.

    python3 -B scripts/d3-c2/enroll.py REPOSITORY REVISION ASSIGNMENT RECORD

REPOSITORY is a canonical absolute path to a local Git repository that holds REVISION,
a full commit ID. The record is written once and checked again before every use, so a
missing commit, a changed tree or an edited record stops the run before any effect. No
ref is recorded: moving a branch afterwards neither matters nor is detected.
Enrollment names what may be qualified. It grants no authority to act on it.
"""
import json
import os
from pathlib import Path
import re
import subprocess as sp
import sys

from inputs import check

FIELDS = {"version", "repository", "revision", "tree", "assignment", "instructions"}
REVISION = re.compile(r"[0-9a-f]{40}|[0-9a-f]{64}")
ASSIGNMENT = re.compile(r"[A-Za-z0-9][A-Za-z0-9._-]{0,63}")


def git(repo, *args):
    env = dict(PATH=os.environ.get("PATH", "/usr/bin:/bin"), GIT_CONFIG_GLOBAL="/dev/null",
               GIT_CONFIG_NOSYSTEM="1", GIT_TERMINAL_PROMPT="0", GIT_OPTIONAL_LOCKS="0")
    try:
        return sp.check_output(["git", "-c", "core.hooksPath=/dev/null", "-C", repo, *args],
                               env=env, stderr=sp.DEVNULL, timeout=60).decode().strip()
    except sp.CalledProcessError:
        raise ValueError("git " + args[0]) from None


def describe(repository, revision, assignment):
    repo = Path(repository)
    check(repo.is_absolute() and repo.resolve() == repo and repo.is_dir(), "repository path")
    check(isinstance(revision, str) and REVISION.fullmatch(revision), "full revision")
    check(isinstance(assignment, str) and ASSIGNMENT.fullmatch(assignment), "assignment")
    check(git(repo, "rev-parse", "--verify", "--end-of-options", revision + "^{commit}")
          == revision, "revision")
    try:
        instructions = git(repo, "rev-parse", "--verify", revision + ":AGENTS.md")
    except ValueError:
        instructions = None
    return dict(version=1, repository=str(repo), revision=revision,
                tree=git(repo, "rev-parse", revision + "^{tree}"),
                assignment=assignment, instructions=instructions)


def load(path):
    record = json.loads(Path(path).read_bytes())
    check(isinstance(record, dict) and set(record) == FIELDS and record["version"] == 1,
          "enrollment record")
    check(describe(record["repository"], record["revision"], record["assignment"]) == record,
          "enrollment changed")
    return record


if __name__ == "__main__":
    _, repository, revision, assignment, out = sys.argv
    record = describe(repository, revision, assignment)
    with open(out, "x") as f:
        json.dump(record, f, sort_keys=True, indent=1)
        f.write("\n")
    print(json.dumps(record, sort_keys=True))
