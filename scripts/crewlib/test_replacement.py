"""scripts/heavy python3 -IB scripts/crewlib/test_replacement.py /absolute/staged/bin -v

Real disposable Engine and clients. Synthetic coordinator, workers and barriers.
The operator retains custody. No replacement of the Engine or its owner.
"""
from contextlib import contextmanager
import json
import os
from pathlib import Path
import select
import signal
import subprocess
import sys
import tempfile
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parent))
from protocol import Session, encode, env, load, pins, require

os.umask(0o077)


def select_step(state):
    view = state["view"]
    require(view["approved"] and view["mode"] == "running", "No approved work")
    candidates = [s["id"] for s in view["steps"] if s["id"] in view["eligible"]
                  and s["worker"] == "cli" and not s["attempt"]]
    return dict(session=state["session"], head=state["head"],
                step=next(iter(candidates), None))


def child(role):
    # Only the pinned transport binding, no cached state or earlier selection.
    binding = json.loads(input())
    root = Path.cwd()
    if role == "worker":
        cli = Session(root, binding, "cli")
        state = cli.change(cli.read(), "claim", plan=1, step="draft")
        attempt = state["view"]["attempts"][-1]["id"]
        cli.change(state, "start", attempt=attempt)
        print(encode(dict(attempt=attempt)), flush=True)
        input()  # test barrier before the synthetic worker could return
        sys.exit(17)

    mate = Session(root, binding, "mcp")
    state = mate.read()
    if role == "original":
        steps = [dict(id=name, worker="cli", task=task, needs=needs) for name, task, needs in (
            ("draft", "Prepare a draft", []),
            ("publishable", "Check the draft", ["draft"]),
            ("length", "Count UTF-8 bytes in the fixture", []))]
        state = mate.change(state, "propose", steps=steps)
        print(encode(dict(proposed=state["head"])), flush=True)
        input()
    while True:
        print(encode(select_step(mate.read())), flush=True)
        if input() == "exit":
            return


@contextmanager
def participant(root, binding, role):
    process = subprocess.Popen([sys.executable, "-IB", str(Path(__file__).resolve()), "--role", role],
                               stdin=-1, stdout=-1, cwd=root, env=env(root))
    try:
        send(process, encode(binding))
        yield process
    finally:
        if process.poll() is None:
            process.kill()
        process.wait(timeout=5)
        process.stdin.close()
        process.stdout.close()


def send(process, line):
    process.stdin.write((line + "\n").encode())
    process.stdin.flush()


def receive(process):
    require(select.select([process.stdout], [], [], 15)[0], "Participant timed out")
    return json.loads(process.stdout.readline(2048))


class Replacement(unittest.TestCase):
    def test_loss(self):
        with tempfile.TemporaryDirectory(prefix="replacement-") as temp:
            root = Path(temp).resolve()
            (root / "receipts").mkdir()
            binding = dict(bin=str(BIN), pins=pins(BIN))
            with Session(root, binding, "owner") as owner:
                self.addCleanup(owner.child.stdout.close)
                binding["session"] = owner.sid
                owner.change(owner.read(), "create", goal="Check a fixture offline")
                with participant(root, binding, "original") as first:
                    self.assertEqual(receive(first), {"proposed": 2})
                    state = owner.change(owner.read(), "approve", plan=1)
                    for step in ("draft", "publishable", "length"):
                        state = owner.change(state, "grant", plan=1, step=step)
                    with participant(root, binding, "worker") as worker:
                        draft = receive(worker)["attempt"]
                        send(first, "select")
                        abandoned = receive(first)
                        underway = owner.read()
                        self.assertEqual(underway["view"]["attempts"][0]["phase"], "started")
                        self.assertEqual(abandoned, dict(session=owner.sid, head=8, step="length"))
                        first.kill()
                        self.assertEqual(first.wait(timeout=5), -signal.SIGKILL)
                        self.assertEqual(owner.read(), underway)
                        with participant(root, binding, "replacement") as fresh:
                            self.assertEqual(receive(fresh), abandoned)
                            self.assertIsNone(worker.poll())
                            self.assertEqual(owner.read(), underway)
                            send(worker, "lose return")
                            self.assertEqual(worker.wait(timeout=5), 17)
                            held = owner.change(underway, "lost", attempt=draft,
                                                reason="No worker return")
                            self.assertNotEqual(abandoned["head"], held["head"])
                            self.refuse(root, abandoned, "stale_revision")
                            self.assertEqual(owner.read(), held)
                            send(fresh, "refresh")
                            choice = receive(fresh)
                            self.assertEqual(choice, select_step(held))
                            self.assertEqual(choice["step"], "length")
                            state = self.advance(root, binding, owner, choice)
                            send(fresh, "refresh")
                            self.assertEqual(receive(fresh), dict(session=owner.sid,
                                             head=state["head"], step=None))
                            send(fresh, "exit")
                            self.assertEqual(fresh.wait(timeout=5), 0)
                phases = {s["id"]: s["phase"] for s in state["view"]["steps"]}
                self.assertEqual(phases, dict(draft="unknown", publishable="waiting", length="passed"))
                self.assertEqual(state["view"]["outstanding"], 1)
                self.refuse(root, dict(session=owner.sid, head=state["head"],
                                       step="publishable"), "ineligible")
                self.assertEqual(owner.read(), state)
                final = owner.change(state, "reconcile", attempt=draft, outcome="failed",
                                     evidence="Fixture worker exited 17 before return")
                self.assertEqual(final["view"]["eligible"], [])
                self.assertEqual(final["view"]["outstanding"], 0)
            with Session(root, binding, "owner") as reopened:
                self.addCleanup(reopened.child.stdout.close)
                self.assertEqual(reopened.read(), final)
                self.verify_receipts(root, binding, final, reopened)

    def refuse(self, root, choice, reason):
        store = root / "store"
        request = dict(choice, id="negative-" + str(choice["head"]), plan=1)
        result = subprocess.run([BIN / "voyage", "call", store, "assignment.claim",
                                 encode(request), "--ticket", store / "cli.ticket"],
                                cwd=root, env=env(root), stdout=-1, timeout=10)
        self.assertEqual(result.returncode, 1)
        self.assertEqual(json.loads(result.stdout)["error"]["code"], reason)

    def advance(self, root, binding, owner, choice):
        cli = Session(root, binding, "cli")
        current = cli.read()
        self.assertEqual(select_step(current), choice)
        state = cli.change(current, "claim", plan=1, step=choice["step"])
        attempt = state["view"]["attempts"][-1]["id"]
        state = cli.change(state, "start", attempt=attempt)
        # Exclusive creation makes a duplicated effect fail even with a new ID.
        with (root / "length").open("x") as output:
            output.write(str(len("Café".encode("utf-8"))))
        state = cli.change(state, "report", attempt=attempt, outcome="done",
                           evidence=(root / "length").read_text() + " bytes")
        self.assertEqual(state["view"]["attempts"][-1]["report"]["evidence"], "5 bytes")
        self.assertEqual((root / "length").read_bytes(), b"5")
        return owner.change(state, "verify", attempt=attempt, outcome="passed",
                            evidence="Expected byte count confirmed")

    def verify_receipts(self, root, binding, final, reopened):
        expected = ["owner.create", "mcp.propose", "owner.approve", "owner.grant",
                    "owner.grant", "owner.grant", "cli.claim", "cli.start", "owner.lost",
                    "cli.claim", "cli.start", "cli.report", "owner.verify", "owner.reconcile"]
        self.assertEqual(final["head"], len(expected))
        receipts = []
        for head, label in enumerate(expected, 1):
            receipt = load(root / "receipts" / str(head))
            actor, op = label.split(".")
            self.assertEqual((receipt["principal"], receipt["op"], receipt["head"]),
                             (actor, "assignment." + op, head))
            client = reopened if actor == "owner" else Session(root, binding, actor)
            saved = client.invoke("receipt", dict(id=receipt["id"], session=binding["session"]))
            self.assertEqual(saved["receipt"], receipt)
            receipts.append(receipt)
        self.assertEqual(len({r["id"] for r in receipts}), len(expected))
        self.assertEqual([r["input"]["step"] for r in receipts[3:6]],
                         ["draft", "publishable", "length"])
        self.assertEqual(Session(root, binding, "mcp").read(), final)
        self.assertEqual(Session(root, binding, "cli").read(), final)
        lost, checked = final["view"]["attempts"]
        self.assertEqual([r["input"]["attempt"] for r in receipts if r["op"] == "assignment.start"],
                         [lost["id"], checked["id"]])
        self.assertEqual((lost["step"], lost["phase"], lost["lost"], lost["report"]),
                         ("draft", "failed", "No worker return", None))
        self.assertEqual(lost["reconciliation"]["outcome"], "failed")
        self.assertEqual((checked["step"], checked["phase"], checked["verification"]["outcome"]),
                         ("length", "passed", "passed"))
        print(encode(final["view"]["attempts"]))
        print("Reopened head", final["head"], "verified", " ".join(expected))


if __name__ == "__main__":
    if sys.argv[1] == "--role":
        child(sys.argv[2])
    else:
        BIN = Path(sys.argv.pop(1)).resolve(strict=True)
        unittest.main()
