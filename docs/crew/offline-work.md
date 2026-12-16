# Review a Marlotte checkout offline

This development workflow runs on a trusted Mac with Git, cached Cargo dependencies, Python 3, Node 24 and local Unix sockets. No per-task script is required. The offline Engine runs as a standalone Rust executable. The reusable host and worker adapters use Python. The desktop uses a separate store.

First mate uses MCP to coordinate work. Crew use the CLI to run repository checks. Both roles are simulated locally. The check results come from actual tools running against the selected checkout. No Claude or Codex account participates.

The local operator owns plan approval. Marlotte launches deterministic First mate and crew processes. First mate proposes the requested checks and picks the next independent step from the approved plan over MCP. The host validates this choice, grants the step and supervises a CLI worker. That worker claims, starts, runs Node, attaches the evidence manifest and reports. The host checks source, exit and output before verification. This verifies the selected checks only. It does not qualify model reasoning or arbitrary commands.

## Before starting

From the intended repository root, record `git rev-parse --show-toplevel`, `git rev-parse HEAD` and `git status --short`. Keep local changes visible in the handoff. A commit ID alone cannot identify an edited checkout.

Use a trusted checkout with local build prerequisites already available. The launcher selects the repository by its own location. Only use directories and executables you trust. The run directory contains tickets, checksums, executable paths and a closing witness. Keep it private and outside the checkout. Workers run as the local user. Process group supervision is not isolation from hostile code. Plan materializes the required files from HEAD. Uncommitted edits are excluded. Keep the original host and staged binaries for reopening. Run the following commands in order, stopping on error.

## Propose and review

Build the offline tools once for this revision. Give each plan a fresh Voyage directory. Reuse the launcher and select checks by name for subsequent work.

```sh
ROOT=$(mktemp -d /private/tmp/mw.XXXXXXXX)
DIR="$ROOT/voyage"
printf 'Voyage directory: %s\n' "$DIR"
scripts/build-voyage-offline "$ROOT/bin"
scripts/marlotte-work plan "$DIR" --bin "$ROOT/bin" \
  --goal 'Check desktop account handling, startup and profile location offline' \
  --checks accounts startup location
scripts/marlotte-work status "$DIR"
```

Read the proposed goal and check list. The goal explains the work. The named checks determine what runs. Even `accounts` is an offline check. If anything differs from the intended scope, withhold approval and propose a corrected plan in a fresh directory.

## Approve and observe

Replace `DIGEST` with the exact digest printed by the reviewed plan. This approves one run.

```sh
scripts/marlotte-work run "$DIR" --approve DIGEST
```

In another terminal at the same checkout, set `DIR` to the printed absolute Voyage directory. Check progress and inspect receipts and output with

```sh
scripts/marlotte-work status "$DIR"
scripts/marlotte-work evidence "$DIR"
```

Status can observe a running check. Use evidence after the writer closes. A closed session reopens with its last witness and produces a new one. Never copy, edit or restore a witness manually. Numbered files in `receipts/` identify the principal, operation and request ID. Step logs are under `evidence/`. Keep partial logs even when no manifest was registered.

To stop, run `scripts/marlotte-work stop "$DIR"`. Stop persists for this Voyage. Check status again and inspect evidence for work already performed. A stop request alone cannot establish worker exit or undo completed work. If a reply is lost or the outcome remains unknown, preserve the directory and reconcile the original receipts before considering another run. Never retry an uncertain dispatch automatically.

## Decide what the evidence supports

- Match the request, checkout and check to the returned evidence. Acknowledging an assignment does not establish that a check ran.
- Account for all three requested checks individually. A missing receipt leaves that check unconfirmed. A stopped or timed-out check cannot count as a pass.
- Read the outcome and diagnostics together. Report missing prerequisites separately from failures in the source. Preserve the original result when requesting a recheck.
- If the checkout changed during the run, identify what changed before attributing the result to a revision. Keep unrelated edits intact.
- Hand back the revision, check, receipt reference, outcome and any unresolved limits. Follow the [development guide](../development.md#start-an-assignment) for the remaining reviews. A passing check grants no permission to merge, deploy or start a provider.

## Operator checks

With the staged tools available, run `python3 -IB scripts/crewlib/test_supervise.py` and `python3 -IB scripts/crewlib/test_operator.py "$ROOT/bin"`. The tests use separate private directories. They cover stale approval, receipt identity, replay refusal, evidence tampering and Stop before and during execution. A stopped run exits with code 2 after confirmed reconciliation. A pending mutation or uncertain process exit requires inspection.
