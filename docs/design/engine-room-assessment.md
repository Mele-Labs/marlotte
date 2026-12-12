# Engine Room & Execution Experience: engineering assessment

This is the lead engineer's response to [engine-room-direction.md](engine-room-direction.md) §16, written on 10 Dec 2026. It changes no approved decision. The Voyage slice (g4, then the g5 checkpoint) keeps its order. Everything here either lands inside the slice at no visible cost or waits for it.

Terminology: Fleet below is the service's engineering name. Where a person reads it, the interface says Engine ([product-terminology.md](product-terminology.md)): "Fleet status" is Engine status, "restart Fleet" is Restart Engine, and "awaiting Fleet" is Awaiting acknowledgment.

Two maps were read for this assessment. The first is Marlotte's client, `crates/marlotte` on this branch. The second is Marlotte's Fleet, `origin/armada/session-8b03ffe6`, read through its `docs/fleet/api.md` and its code. Fleet's code today is the reports slice: 8 operations and 4 event types. The run, step, approval, evidence, plan and crew events the slice reads are specified in api.md, but no Fleet code emits them yet.

## 1. What already supports the direction

| Direction | What exists | Where |
|---|---|---|
| One state, two perspectives (§1, §6) | One reducer, `Slice`, derives every view from Fleet events and drops an event id it has already seen | `voyage_slice/mod.rs:62-107` |
| Truthful feedback (§7) | `run_state()`: none, queued, executing, streaming, gap, interrupted, reconnecting, unresolved, complete, failed, cancelled. The action card has requested, pressed, sending, approved, stale, refused and offline. Elapsed time is anchored to Fleet's `started_at` and stops while the feed is down. Nothing shows progress Fleet didn't send | `voyage_slice/mod.rs:270-299`, `live.rs:141-207` |
| Recovery (§12) | Fleet: an opaque cursor, replay that keeps event ids, a gap message carrying a state snapshot and a resume cursor, and WebSocket closes that say "reopen from your cursor". Client: `Connection::{Connected, Interrupted, Reconnecting, Resumed}`, a gap divider, and dedup on event id | api.md "Reading events"; `fleet/mod.rs`, `live.rs:306` |
| Safe retry (§12) | Fleet answers a repeated idempotency key with the first reply and receipt, and refuses a changed input under the same key. The client's approve key is `approve:{approval}:{revision}:{attempt}` | api.md "Calling an operation"; `wire.rs:222` |
| Unknown stays unknown (§7) | `run.unresolved` and `RunStatus::Unresolved`, drawn as unresolved and never guessed | api.md; `wire.rs:78` |
| Deterministic Lab playback (§13) | The fixture `Player` replays a scripted feed by cue. Lab states are named marks in it: `live-output` has 11, `action-card` has 9 | `fleet/fixture.rs`, `design_lab/catalogue.rs` |
| Contextual panel (§5) | `inspector.rs` is content-agnostic: panel, section and field rows, beside the blocks or as a sheet | batch 5, `2247c25` |
| Waterline timing (§4) | `waterline` 320 ms is in the motion registry, and Reduce Motion is read | `design/registry/v1.json:102-112`, `theme/mod.rs:346` |
| Presentation host (§9) | Registered block kinds, a render description, one bounded custom view, a status of Enabled, Disabled or Failed, block identity kept, and unknown instances exported unchanged | `plugin_host/mod.rs` |
| Engine Room is the Debug place | Owner ruling, 10 Dec 2026. DECISIONS.md already sets the Debug place's rows: raw thread, tool calls, wire events, terminal, checks and log | `principles.md:190`, `DECISIONS.md:61-68` |

## 2. Gaps and dependencies

| Gap | Severity | Depends on |
|---|---|---|
| The client's `wire.rs` follows api.md at `4b62476`, 7 commits behind. `Envelope.voyage` is a string where Fleet sends a `Ref`. `Gap.state` is Voyage-shaped where Fleet's all-Fleet stream sends `{reports}`. `Receipt` has no `outcome`. `Call.v` is required where Fleet makes it optional | **Breaks on first contact** with real Fleet | Nothing. A client fix |
| An unknown event type fails decoding. Fleet already emits `report.*` and `settings.changed`, so the stream would fail on them | **Breaks on first contact** | Nothing. A client fix, plus a forward-compatibility rule in api.md (E8) |
| No place routing. `shell.rs` keeps `selected`, but nothing routes to a view or saves and restores a place's selection, scroll and focus | Blocks the Waterline and Inspect execution | The client |
| Motion is single-shot. gpui's `with_animation` restarts from 0, so nothing can resolve from its current visual state, and the registry's curves are parsed but unused | Blocks an interruptible Waterline | The client |
| Events and receipts aren't linked. Nothing ties a call's receipt to the run, events and evidence it caused | Blocks end-to-end operation identity (§6) | Fleet (E1) |
| No agent activity events. Fleet has nothing for reasoning, tool calls, review or response streaming | Blocks "Thinking" and "Using tools" (§7) and crew density (§8) | Fleet (E3), and the owner's question below |
| No cancel operation, and no "cancel requested" state | Blocks §12's four interruption kinds | Fleet (E4) |
| No way to read the status of an uncertain call before a retry. Fleet doesn't remember failed calls, so a retry after an ambiguous failure runs again | Limits safe retry to keyed successes | Fleet (E5) |
| No sessions, processes, logs or diagnostics to read. `fleet.status` has only version, uptime, counts and the cursor | Blocks the Engine Room's content | Fleet (E6) |
| No artifact entity and no source pinning. Revisions are plan and approval numbers only | Blocks provenance (§11) | Fleet (E7) |
| No conversation or thread component. `Slice` models runs, steps, approvals and presence, not messages | Blocks living conversations and density (§8, §9) | The client, after E3 |
| No custom-presentation host (HTML, SVG, JS, Canvas). Plugins are in-process Rust with no sandbox | Blocks §9 tier 3 | An evaluation; owner input later |
| The Lab doesn't mark a specimen as simulated, and has no stepping timeline | §13 asks for both | The client |
| No deeper semantic surface for Below Deck. The registry has no `sunken` role | Cosmetic, later | A theme registry addition, later |

## 3. Decisions made now, inside the slice

These are engineering calls within the approved system. They cost little now and would be expensive to undo later. None changes what the slice looks like, except D5, and that is Lab chrome.

| # | Decision | Why now |
|---|---|---|
| D1 | Bring `wire.rs` level with api.md's head, including `Envelope.voyage: Option<Ref>`, a gap state that is a tagged scope, `Receipt.outcome`, and an optional `v` | The fixture hides the divergence. The first real feed would fail on it |
| D2 | Decoding keeps an unknown event type or field as raw JSON instead of failing. The reducer ignores it, and it stays readable | Forward compatibility, and it is the Engine Room's raw-event view for free |
| D3 | The feed keeps a bounded log of raw envelopes, keyed by event id, beside the reduced `Slice`. Above Deck reads `Slice`. The Engine Room reads `Slice` and the log. There is no second pipeline | §6: no presentation-specific execution model |
| D4 | The theme-switch state keeper being built for #22 (selection, focus, scroll, follow, card state, split, heights, sidebar width) becomes one reusable `ViewState` snapshot. Place switches, the Waterline and the return from Inspect execution reuse it | The same mechanism later serves §4 and §5 |
| D5 | A Lab specimen driven by the fixture feed says so in the Lab frame ("Simulated feed"), never inside the component | §13: playback is told apart from live behaviour |
| D6 | The operation key is Fleet's: a `Ref` for the run, approval or step, plus the call's idempotency key. The client invents no ids of its own except the key's `attempt` | §6: one identity, owned by Fleet |
| D7 | New motion reads the registry's durations and curves. An animation that must be interruptible is not built on keyed `with_animation` | The Waterline needs retargeting. This avoids building more on a shape that can't do it |

## 4. Decisions that can safely wait

| Decision | Waits until |
|---|---|
| The Engine Room's layout, rows and density | It is built, after g5. DECISIONS.md's row list is the starting point |
| The Waterline's exact curve and the 10pt direction (down into Below Deck, up out of it) | The Motion Lab package the direction says is coming |
| The Below Deck surface role: reuse `code-surface` or add an optional `deep-surface` with a fallback | The Engine Room is built, with a theme registry change and both packs |
| The scope of the density preference (Quiet, Balanced, Detailed) | The thread component. It starts as one global preference, Balanced by default |
| The presentation lifecycle's place in the plugin host (Requested to Settled, beside the host status Enabled, Disabled or Failed) | The first progressive presentation. The host status and the lifecycle stay separate |
| The custom-presentation technology | An evaluation spike. See the owner's questions |
| The Engine Room's operational controls (stop a process, restart Fleet) and their confirmations | The controls are proposed. Each is a material decision |
| The worktree ownership model | Decided by the owner on 10 Dec 2026: Fleet owns worktrees (`docs/contracts/fleet.md`, `60e5448`, PR #8). Each Voyage, Skiff or crew member gets one worktree, leased to its agent's keeper. A worktree is marked orphaned after 10 minutes of grace and deleted only once its work is pushed or merged; otherwise it's kept and flagged. Fleet reconciles on boot and enforces a disk cap. `workspaces.*` ops and `workspace.*` events arrive in Fleet's next slice, and the Engine Room reads them under E6 |

## 5. Fleet: what it has and what it would need

**It has now (built):** cursor replay keeping event ids; a gap message with a state snapshot and a resume cursor; WebSocket closes that mean reopen; idempotent calls returning the first receipt; versioned operations and events; error codes including `stale_revision` with the current revision and the prior decision; reports with `wire_events` and `fleet_log` attached.

**Specified, not built:** the run, step, evidence, approval, plan and crew-presence events; a per-Voyage subscription and its state snapshot; `approvals.approve`; the network listener.

**The client works around these limits:** subscription is all-Fleet only, so the client filters by Voyage. A gap means redraw from state, never replay, and arrival animations are suppressed for anything received during reconciliation. Without E5, an ambiguous failure is shown as unresolved, and retry is offered only with an explicit "This may run twice" confirmation.

**Proposed extensions.** None exists yet. Each is additive, and each is for the Fleet Job to accept, reshape or refuse.

| # | Extension | Serves |
|---|---|---|
| E1 | `cause` on an event a call produced: `{receipt, idempotency_key}`. A receipt for a call that starts work names the `Ref` it started | §6 operation identity, end to end |
| E2 | Build the specified per-Voyage subscription and Voyage state snapshot, and fill `Envelope.voyage` | §12 reconciliation per Voyage |
| E3 | Agent activity events: `activity.started` and `activity.finished` with `{session, crew, kind: reasoning \| tool \| review \| responding, tool?, args?, result?}`. Content travels as references to attachments | §7 thinking and tools, §8 density, §3 tool traces |
| E4 | `cancel` with a scope (response, operation, Voyage). It emits `*.cancel_requested`, then `*.cancelled` or a refusal | §12 interruption |
| E5 | `calls.show {idempotency_key}` reads a call's state (in flight, succeeded, failed) so the client can reconcile before a retry | §12 safe retry |
| E6 | Engine Room reads: `sessions.list`, `processes.list`, `logs.read` from a cursor, `diagnostics.show` and `workspaces.list` (worktree ownership decided, Fleet's next slice), with the matching events | §3 Engine Room |
| E7 | An artifact entity with revisions. `artifact.revised {artifact, revision, sources: [{path, commit or digest, lines}]}` | §11 provenance pinned to a revision |
| E8 | A rule in api.md: a client skips an event type or field it doesn't know | Forward compatibility for all of the above |

## 6. Design Lab implications

- A **Simulated feed** label in the Lab frame for every fixture-driven specimen (D5). The slice window says the same in its title until it has a real feed.
- A **timeline stepper**: the fixture's cues as a scrubber, so a reviewer steps through an event sequence instead of opening frozen marks. It lands with the thread component.
- New specimens, each scripted as a fixture sequence: delayed acknowledgement, reconcile after a gap (with no replayed arrival motion), cancel requested then cancelled, the Waterline there and back (Reduce Motion on and off, interrupted halfway), Inspect execution and return, parallel crew at the three densities, a progressive document against an image arriving whole.
- The `--reduce-motion` render flag already exists. The Waterline specimen also needs a mid-transition `--at-ms` frame to prove interruption.

## 7. Incremental sequence

| Step | When | What | Gate |
|---|---|---|---|
| S0 | Inside g4, after batch 6 | D1 to D7. No new screens; Lab chrome only | Tests, UX review of the Lab label |
| S1 | After g5 | Place routing with `ViewState`; an Engine Room place showing connection, Fleet status, raw events and runs from the same store; the Waterline with a retargetable animator; Inspect execution on the run block and the action card | Walk, UX review |
| S2 | When Fleet has E1, E2 and E8 | One operation state per action (sending, awaiting Fleet, received, running, delayed, done, failed, unknown) derived in `Slice` | Lab sequence specimens |
| S3 | When Fleet has E3 | The thread component with crew activity at Quiet, Balanced and Detailed; the Engine Room's tool-call rows | Walk, UX review |
| S4 | When Fleet has E4 and E5 | Stop, interrupt, redirect and cancel; retry after reconcile | Lab sequences |
| S5 | When Fleet has E6 | Engine Room sessions, processes, logs, diagnostics and update diagnostics | Walk |
| S6 | When Fleet has E7, plus the spike | Provenance references; the presentation lifecycle; the custom-presentation host | Owner decision on the technology |

## 8. For the design owner

One question went to the owner first, because it shapes E3 and Fleet's next slice: how much of each agent's work should Fleet keep for the Engine Room? He answered on 10 Dec 2026: **everything, always**. Fleet keeps every model request and response along with the activity markers and tool calls. That means E3 needs a retention and pruning rule and a disk budget from its first slice, since nothing is captured selectively.

Two more are flagged for later, each when its step comes:

- **Custom presentations (S6).** Agent-authored HTML, JavaScript and Canvas could run in a sandboxed system web view (no network, host actions through a message bridge), at the cost of web-rendered islands inside a native app. They could stay native-only, as composable primitives plus SVG, at the cost of a ceiling on what agents can draw. Or they could run as WebAssembly drawing into gpui, at the highest build cost. The engineering pick is the sandboxed web view, after a spike.
- **Engine Room controls (S5).** Which machine controls the Engine Room offers (stop a process, restart Fleet, clear a cache), and which need a confirmation.

## Not measured

- Fleet's code was read at the branch head on 10 Dec 2026. The Fleet Job may already be building some of E1 to E8 under other names.
- It isn't confirmed whether any Fleet client other than the fixture `Player` implements `Feed`.
- gpui's support for retargeting an animation mid-flight wasn't tested. D7 assumes it must be built.
