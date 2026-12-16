# Review a Marlotte checkout offline

This development workflow runs on a trusted Mac with Git, cached Cargo dependencies, Python 3, Node 24 and local Unix sockets. No per-task script is required. The offline Engine runs as a standalone Rust executable. The reusable host and worker adapters use Python. The operator desktop view observes the same session.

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

## Observe in the desktop

With a trusted local Electron 45.7.0 executable in `ELECTRON`, use the same absolute Voyage directory and staged bin directory as in the plan. Open a window only when requested. This command uses a new disposable desktop profile. It leaves the installed app alone.

```sh
BASE=$(mktemp -d /private/tmp/d21-operator-XXXXXXXX)
mkdir "$BASE/home" "$BASE/tmp" "$BASE/chromium"
node desktop/package.mjs "$BASE" integration test operator "$DIR" "$ROOT/bin" &&
  env -i HOME="$BASE/home" TMPDIR="$BASE/tmp" PATH=/usr/bin:/bin LANG=en_US.UTF-8 \
  "$ELECTRON" --user-data-dir="$BASE/chromium" "$BASE/integration/src" --build-marlotte
```

Choose Open Voyage. The view polls the active CLI. After closure it verifies a private copy against the last closing witness. It shows task phases, attempt IDs, manifests and selected log summaries. By default this view is read-only. The view cannot start a provider. A custody conflict, incompatible build or edited evidence can make the view unavailable. Preserve the original records.

### Optional controls for a trusted local test

To control a fresh proposal from the desktop, pause after planning. Append `--control` after `"$ROOT/bin"` on the packaging line above. Use only a private plan, tools and source you prepared and trust, at the same committed revision. This binds the desktop to the original operator on disk. Keep the checkout unchanged until closure.

Choose Review permission and check the goal, named checks, revision and session. Cancel leaves the proposal untouched. Approve and run starts one offline run immediately. Use one approval route. Stop run asks the operator to stop permanently for this run. Wait for a sealed stopped record and inspect process exit and receipts. If the view is unavailable, work may still be running. Use the operator Stop command above when necessary. Preserve uncertain outcomes. Never retry to learn what happened.

## Start Build Marlotte in the desktop

Use a trusted local test build and a new disposable base. After staging the Engine as above, set ELECTRON to your trusted test executable. Only launch a visible window when requested.

```sh
BASE=$(mktemp -d /private/tmp/d21-operator-XXXXXXXX)
mkdir "$BASE/home" "$BASE/tmp" "$BASE/chromium"
node desktop/package.mjs "$BASE" integration test operator "$BASE/run" "$ROOT/bin" --compose &&
  env -i HOME="$BASE/home" TMPDIR="$BASE/tmp" PATH=/usr/bin:/bin LANG=en_US.UTF-8 \
  "$ELECTRON" --user-data-dir="$BASE/chromium" "$BASE/integration/src" --build-marlotte
```

Choose Start Voyage, enter a one-line goal and choose Prepare plan. This rehearsal always offers the same independent checks. The goal supplies context. It cannot add commands. Review the proposed checks, source revision and session before approving. Cancel leaves the proposal intact. Stop is permanent for this run. To reopen use the same Electron command with the same BASE. Keep the original stage, checkout and bin directory. Never rebuild over an existing session.

Headless clients can add `--simulate` to the plan command above. The same MCP coordinator proposes work and selects the next eligible check. Each CLI worker claims and starts its own attempt. A trusted host adapter checks the Engine snapshot and receipts, then records one consumed permit before the synthetic turn. Accounts goes to simulated Claude. Startup and location go to simulated Codex. Each separate process receives only the goal, named task, step, attempt, session and source revision. It can propose the approved check. The worker executes the known command, attaches evidence and returns the result for inspection.

Expand evidence and compare the proposed checklist with the actual output. The manifest covers the original HTML, structured turn and local log. The inline preview reconstructs passive markup for these fixtures in a sandbox without scripts or network access. Preserve the originals in any investigation. This preview does not define a general evidence format policy.

If the simulator hangs or loses a reply, the worker reports that the check never ran and keeps its permit consumed. Independent checks may proceed. This is safe only because the stand-in cannot perform the check itself. Keep uncertain real effects held. The desktop scheduler is sequential. The separate replacement test demonstrates a new coordinator under an intact owner, with the same role ticket. It does not fence two overlapping coordinators.

The host permits only simulation with no spend and no provider access. Its 60-second expiry uses the private grant receipt timestamp. The Engine binds plan and step. The trusted adapter supplies revision, source, provider and expiry. This is insufficient for live authorization. A stop can race a send, and local files and clocks require trusted custody.

## Repeatable desktop check

```sh
scripts/check-operator-desktop --electron "$ELECTRON" --bin "$ROOT/bin"
```

This creates and approves a fresh offline test Voyage with the three named checks. It uses hidden Electron only. Expect exit zero, JSON with passed and preserved true, and matching session, attempt and manifest IDs on reopen. The report gives a private evidence directory with receipts, logs and screenshots. Intermediate record numbers depend on scheduling. The check requires an intermediate state and compares the final state with the Engine. Never publish the directory, which includes local access tickets. Retain the report and original evidence when the check fails.

Append `--controls` for a fresh desktop-driven run or `--stop` for interruption during the first check. The hidden harness substitutes the native dialog response and checks its scope, cancellation and rejection of a scripted DOM click. Inspect the captures and compare them with the original receipts. Does the stopped view distinguish interrupted work from work that never began? Can the person tell whether the checks establish the goal? Review [the contract and remaining gaps](repeatable.md) before deciding. The real system dialog, accessibility and real agents still require separate review.

Add `--compose` to test goal entry, proposal, consent and evidence. Add `--stop` with it for interruption. Use `--reconnect` to lose the desktop while work is active, refuse an alternate build folder, reconnect and verify the completed state on reopen. This exercises build pinning, without installing an update.

Run these additional tests against disposable stores. Inspect the original results and explain any gaps.

```sh
scripts/heavy python3 -IB scripts/crewlib/test_turn.py -v
for name in permit missing_turn replacement view; do
  scripts/heavy python3 -IB "scripts/crewlib/test_$name.py" "$ROOT/bin" -v
done
```

## Operator checks

With the staged tools available, run `python3 -IB scripts/crewlib/test_supervise.py` and `python3 -IB scripts/crewlib/test_operator.py "$ROOT/bin"`. The tests use separate private directories. They cover stale approval, receipt identity, replay refusal, evidence tampering and Stop before and during execution. A stopped run exits with code 2 after confirmed reconciliation. A pending mutation or uncertain process exit requires inspection.

## Inspect an interrupted supervisor

An operator can disappear between a worker starting and a receipt arriving. Keep the original private directory, checkout and tools. Never approve again to find out what happened. With the matching trusted tools, run

```sh
scripts/voyage-view "$DIR" --bin "$ROOT/bin" --inspect-interruption
```

If the operator lock is free and the closing witness is missing, the command checks the local receipt and intent sequence without opening the Engine. The desktop shows the same observations in a read-only recovery view. A missing or inconsistent record can prevent inspection. The latest saved receipt describes past work. A pending operation may already have taken effect. STOP records a request. None of these establishes a current Engine head.

A separate watchdog monitors the direct operator through result acknowledgment. On owner loss it asks the worker group to exit, escalates if necessary and writes a private interruption record beside the log when possible. Observed drain requires the leader's exit, group absence and closed output. It says nothing about escaped descendants, remote processing or charges. Missing evidence, loss of both processes, a crash after acknowledgment or write failure can leave the outcome unknown.

Match the session, step, attempt, intent, receipts and any evidence with the original operator. Check for local effects even if a report never arrived. Preserve the hold when a clean closing witness or authoritative outcome is missing. There is no automatic replay, takeover or unsealed restore.

For a repeatable trial add `--loss` to the desktop check above. This creates a fresh startup-only Voyage, terminates only that fixture's operator after the worker starts and reopens the record twice. Compare the screenshot with the start receipt and interruption record. Confirm the original files stayed unchanged and no retry is offered.

## Provider qualification boundary

The offline accounts assignment includes synthetic custody, restart and readiness tests. Bootstrap the shared host record only during explicit first enrollment. Retain its digest independently of the record and both profiles. On restart use the retained digest to reopen the same custody for both providers. Missing, held, partly initialized or replaced records require investigation. Never bootstrap to clear a hold.

Before a live trial, qualify isolated runtimes and establish stable Claude principal and organization identity and Codex user and workspace identity. Account checks need separate attended permission. They do not authorize an assignment. Require a one-use Engine work grant bound to the exact attempt, revision, identity, permitted data and tools, network, payer and spend limit. Recheck expiry and revocation before sending. Reconcile uncertain remote results against the original attempt. No live dispatch is enabled by these checks.

## Read crew reports

After an offline crew return, inspect the assignment in the Voyage, read Crew updates in Conversations in a fresh operator profile, or open the generated report under Pages on Ship Home. These are views of the same verified returns. The report is read-only. Personal notes have a separate local Markdown preview and stay out of the crew report.

Use Markdown tables, task lists, quotations and fenced code for replies. A standalone embedded PNG can carry a screenshot. For richer evidence the offline worker supplies review.html. The sandbox allows passive content including expandable details and validated PNGs. Scripts, navigation and remote assets are unavailable. Check the explanation and readable source when a preview is refused. Keep originals with the evidence. These previews cover a subset of possible formats.

Run scripts/check-operator-desktop with the documented Electron and binary paths and --compose to compare the three views and check selection across refresh. Inspect the captures for readability and correct attribution as well. A matching body alone cannot establish either.
