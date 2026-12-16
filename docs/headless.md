# Run the Engine without a window

For real repository checks, start with [Run offline work](crew/offline-work.md). The reusable `scripts/marlotte-work` command runs without Electron. First mate proposes the plan over MCP and selects the next check from Engine state. CLI workers perform approved checks on committed source. The supervisor records exits, verifies returned evidence and holds uncertain outcomes. The [operator view](crew/offline-work.md#observe-in-the-desktop) reads this same Voyage. The older desktop planning diagnostic below still uses its own store.

## Desktop protocol diagnostic

Use this development example to check whether Build Marlotte preserves a proposed plan after a restart. The desktop and this example use the same [Rust entry point](../crates/marlotte-engined/examples/build_marlotte.rs). The example uses its own private directory. You won't see this Voyage in your desktop profile.

### Start and recover a plan

From the checkout root on macOS, with locked dependencies cached, build the offline helper. Both configuration flags are required. Without them the example exits with code 64.

```sh
RUSTFLAGS="--cfg d22_desktop --cfg build_voyage" cargo build --offline --locked \
  --target-dir target/headless -p marlotte-engined --example build_marlotte
```

Run this with Python 3. It saves the request before sending it. The second process reads the same store without sending Start again.

```sh
python3 - target/headless/debug/examples/build_marlotte <<'PYTHON'
import json, os, secrets, subprocess, sys, tempfile
from pathlib import Path

os.umask(0o077)
engine = Path(sys.argv[1]).resolve(strict=True)
root = Path(tempfile.mkdtemp(prefix="marlotte-")).resolve()
print("Keep this private directory for inspection", root, flush=True)
scope = secrets.token_hex(16)
read = {"op": "read"}
start = {"op": "start", "scope": scope, "id": secrets.token_hex(16), "head": 0}
(root / "intent.json").write_text(json.dumps(start))

def call(mode, requests):
    with (root / (mode + ".jsonl")).open("x") as log:
        subprocess.run([engine, mode, root / "store", scope], cwd=root,
                       input="".join(json.dumps(r) + "\n" for r in requests),
                       text=True, stdout=log, check=True, timeout=10)
    replies = [json.loads(line) for line in Path(log.name).read_text().splitlines()]
    if len(replies) != len(requests) or not all(r["ok"] for r in replies):
        raise RuntimeError("Inspect the saved replies before proceeding")
    return [r["state"] for r in replies]

empty, proposed = call("create", [read, start])
reopened, = call("open", [read])
if (empty["head"] != 0 or proposed != reopened or reopened["head"] != 1
        or reopened["approved"] is not False or not reopened["steps"]
        or [r["id"] for r in reopened["receipts"]] != [start["id"]]):
    raise RuntimeError("Unexpected plan or receipt")
print("Restored one unapproved plan", [s["title"] for s in reopened["steps"]])
PYTHON
```

Expect one unapproved plan and its step titles. The private directory contains the intent and both response logs. Compare the receipt ID in `open.jsonl` with `intent.json`. The plan should still be at revision 1. No provider or crew process starts. Each invocation creates a separate temporary directory.

### When something goes wrong

If a reply is missing or the Engine reports a hold, preserve the directory and request ID. Check the original receipt and writer ownership before considering another action. A new run cannot tell you what happened in an earlier one. Never open an active desktop store with this example.

## Where CLI and MCP fit

This helper accepts one JSON request per line on standard input. See the [request types](../crates/marlotte-engine-api/src/interaction/build.rs). The separate experimental assignment host supports CLI and MCP clients. Those clients can propose work, claim scoped assignments and attach evidence under their respective permissions. They do not yet share this desktop store. A successful local check establishes neither provider authentication nor permission to run agents.

## Preview a development Engine update

Run [engine-preview](../scripts/engine-preview) on macOS with two trusted, distinct offline builds of the helper. Supply the paths and SHA-256 digests from the corresponding reviewed build records. Preserve each build in a separate directory under its original name. A digest calculated from an unknown download does not establish trust.

```sh
scripts/engine-preview "$OLD/build_marlotte" "$OLD_SHA256" "$NEW/build_marlotte" "$NEW_SHA256"
```

The command creates a new private lab and prints its location. It starts a plan, previews the candidate with a copy of the store, then selects it after the old process exits. It records a separate test approval on the candidate, verifies the old reader against a copy of that newer state, and selects the earlier build again. Look for the final check that the current SQLite database and seal stayed byte-for-byte identical through rollback. The approval should survive.

On failure keep the directory, including any intent without a completion record. Do not reuse that lab. Each invocation is a separate compatibility test. This covers the planning profile only. It does not install software, migrate an active Voyage or establish that a signed desktop update is safe.
