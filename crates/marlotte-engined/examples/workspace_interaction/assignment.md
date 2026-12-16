# D3-A1 offline assignment

This development example has a separate compile switch. From the repository root on the trusted Mac, use a private absolute scratch directory, the existing two-job shared lock, offline dependency cache and one test thread. Run the following together under scripts/heavy with CARGO_TARGET_DIR and TMPDIR set to private, empty directories for the first run. Keep compatible build output for subsequent checks.

```sh
set -eu
export CARGO_NET_OFFLINE=true CARGO_BUILD_JOBS=2 RUST_TEST_THREADS=1
export RUSTFLAGS='--cfg s5_offline --cfg s51_supervised --cfg d22_desktop --cfg d3_assignment'
cargo build --frozen -j2 -p marlotte-engined --example execution_host --example workspace_interaction
/opt/homebrew/bin/python3 -I -B -S crates/marlotte-engined/examples/workspace_interaction/assignment_test.py
```

The test owns its local fixture repository, history, working copy and recovery vault. It prints the patch, preview receipt and projected history before discarding these disposable resources. A real assignment would require explicit retention and adoption decisions. The private vault transfer has no external destination.

## Integration order and authority

1. C prepares a dedicated slot, binds starting revision, repository and environment and returns the tree and checkpoint. Only the trusted runner supplies allocation and history. A private directory lock protects the one writer. A fixture seal beside the database cannot detect simultaneous rollback of both.
2. A owns the Engine state, Rust client composition and fictional codec exchange. The Engine binds the exact request to a proposal. Two turns maximum. Each uses a fresh provider thread and sends only the current instruction. Local history never proves remote continuity. Native usage in these frames is simulated. Real usage stays unknown.
3. A validated final proposal enables one ordered set of local operations. The Engine persists one pending permit at a time. C checks slot identity, scope, checkout, resource admission and fixed recipes. Only the approved greeting literal may change. The host reads instructions and source, executes the edit and checks, and produces a private checkpoint and preview. The fictional peer neither reads files nor runs commands. There is no real agent inference, arbitrary shell, publication or OS isolation claim.
4. B owns presentation. The private runner accepts one line per request, numbered consecutively from one. Use [n,"observe",{}], [n,"submit",{"intent":"one","body":"Change the greeting to Hello, crew!"}] or [n,"interrupt",{"attempt":"current attempt ID"}]. Replies are [n,"done",snapshot] with null for denied requests. Zero indicates an unsolicited projection. Treat a fresh availability failure at equal sequence as grounds to hide the preview. Revalidate before inspection. Follow up once with a distinct intent and “Make it Hello, Marlotte crew!” after review. No path, command or provider setting comes from the renderer.
5. Transport EOF detaches presentation and lets accepted work drain. Reopen with the same enrollment and observe. An exact duplicate does not dispatch another turn. Stop targets the current attempt. Local commands finish at bounded operation boundaries before Stop takes effect. A terminal result may win. Lost execution custody holds the assignment for inspection without replay. A stale tree or missing preview removes review eligibility. Never infer a passing result from a provider reply.

The test simulates custody loss from a copied active checkpoint. Qualifying a real native coding turn will separately require checking the effective workspace grant, tool permissions, cancellation during commands, process reclamation, provider context, and the actual diff and checks against the approved tree.

## D3-A2 offline qualification

Add `--cfg d3_native` to the assignment flags and run native_test.py in place of assignment_test.py. This profile exercises recorded-shape synthetic Codex operations with a separate external test writer. Installed execution is disabled. The Engine supplies the objective alone and never scripts the change. Only the independent host can establish actual changes, checkpoint, test and preview evidence. Automatic trusted checks are restricted to the reviewed fixture source shape. Preserve any other edits for inspection.

The authorized instructions projection identifies the exact intent, revision, Ship, assignment, text and disposition. Keep proposals and unsent drafts separate. In the native fixture Stop can also interrupt a running verification command. Confirm the command group has drained before recovery. Neither kind of interruption undoes edits. The provider permission profile is synthetic and requires separate effective-scope qualification before use.
