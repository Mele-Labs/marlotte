# Engine contract

<a id="new-fleet"></a>

These are accepted delivery requirements. Archived proof storage and transport do not establish the production wire format. The [current API](../fleet/api.md) implements local reports, settings and events. Worktree management, the keeper and agent workflows are requirements for later work. The [open conflicts](../SOURCES.md#open-conflicts) retain their status.

## Ownership and recovery

Marlotte runs its own Engine with independent processes, Ship state, agent launches, API and CLI. It must run with Classic stopped. Implementations can share low-level Rust for harnesses and tools. A machine capacity service coordinates CPU, memory and disk. During a capacity outage, keep running work and queue expensive starts. For direct starts, expose the wait and the locally safe start choice. Show holds on the affected assignment and in machine status. Resume eligible queued work when capacity returns. [Engine boundary rulings](https://github.com/Mele-Labs/armada/blob/f3766b3acc/crates/armada-mac/VOYAGE-DISCOVERY-HANDOFF.md#fleet-boundary-rulings)

### Worktrees

For whole-repository roots, the Engine owns worktrees. It makes one worktree for each Voyage, Skiff or crew member, in its own folder and never in the owner's checkout, on a branch of its own. The holder keeps it while its agent's keeper lives, so a restart of the Engine or the app does not end the lease. When the keeper is gone, a 10-minute grace passes before the worktree is marked orphaned. The Engine removes a worktree only once its work is pushed or merged. Otherwise it keeps the worktree and flags the unpushed work for the owner, and never deletes it without him. On boot, the Engine checks git's own worktree list against its records and marks any worktree it has no record of. A disk cap set through the capacity service makes a start wait, like any other capacity hold. Every worktree, its holder and its state are readable through the Engine’s API and events, for the Engine Room.

**K10 remains open.** A selected directory grants no access to its parent, siblings, Git metadata or history. A whole-repository worktree cannot stand in for containment. The root binding and Git access mechanism require a separate decision.

### Keeper and recovery

Running agents and their processes must survive Engine and app restarts, including updates. Each agent runs under a detached keeper that owns process pipes and spools output. Commit before acknowledgment. On Engine startup, authenticate reattachment, bound the spool, surface gaps and define a stall policy. Resume from the last committed output. The owner accepted this behavior. K2 remains open for the keeper addendum and evidence. Do not copy the earlier implementation’s acknowledgment order. [Original keeper request and quotation](https://github.com/Mele-Labs/marlotte/blob/6607f2e95cecd82467a638a8e6a52ec7df34ba6a/docs/contracts/fleet.md#ownership-and-recovery)

A Ship operation unrelated to a Voyage needs no Voyage ID. Human terminals share appropriate supervision, admission, identity, output and recovery primitives without becoming provider attempts. Closing a terminal detaches it. Termination is explicit.

Expose operations through one versioned catalogue usable by an API client, CLI or agent tool. Setup accepts interactive answers or equivalent scripted input. Apply the same permissions, revision checks and receipts at every entry point. A stale approval returns the current state and prior decision. Approval of a specific revision starts eligible work once, including after replay or restart. Retain the checkpoint and identity of running work across client and daemon restarts. If an external side effect has uncertain status, reconcile with its provider before retrying and surface an unresolved outcome. [Product plan](https://github.com/Mele-Labs/armada/blob/f3766b3acc/crates/armada-mac/PRODUCT-PLAN.md)

## Observation and delivery

A subscriber resumes from its cursor, receives missed events in order, then live events. Replayed events retain their IDs. When retention leaves a gap, identify it and supply current state and a resume cursor. On reopening a Voyage, return its current state and offer changes since the last visit. Playback reconstructs the decision, revision and evidence visible at the time. [Product plan](https://github.com/Mele-Labs/armada/blob/f3766b3acc/crates/armada-mac/PRODUCT-PLAN.md)

Track outcomes, assignments, checkpoints, holds, PRs and environment dependencies independently. Associate automated and manual evidence with the step, plan revision and PR it verifies. A deployment prerequisite identifies the environment and merged commit. A dependent PR stays held until the required observation arrives. Keep open findings inside Marlotte. Ship landing rules govern whether later changes need review. Default to asking again when Lookout finds a new risk. [Delivery and Lookout](https://github.com/Mele-Labs/armada/blob/f3766b3acc/crates/armada-mac/PRODUCT-PLAN.md#automatic-lookout-review-when-a-pr-opens)

For [partially blocked assignments](agents.md#when-part-of-an-assignment-waits), use dependency changes and reconciled state after reconnect to find eligible work. A notification is a reason to check current state. It grants no execution authority. If two workers observe the same release, at most one may acquire the same execution responsibility. Preserve any separately required independent assessment. Keep an unresolved external effect visible across restart. A missing receipt cannot establish that nothing happened. See [coordination scenarios](../voyage-lessons.md#coordination-scenarios).

The Engine evaluates current permissions, applicable policy, capacity and effect identity independently of model context. Omitting a lesson must never disable a safeguard. Do not wake a model solely to inspect idle capacity, summarize a completed turn or refresh guidance. See [retirement checks](../voyage-lessons.md#retirement-checks).

Expose the Voyage's processes, sessions, logs, brief, revisions, files, evidence and diagnostic records to authorized clients. Ship Posts subscribe to signals such as incoming Marlotte reports. Report capture previews Marlotte diagnostics and optional notes, with explicit attachment of other Ship context. [Investigation and reports](https://github.com/Mele-Labs/armada/blob/f3766b3acc/crates/armada-mac/PRODUCT-PLAN.md#investigate-a-voyage-and-report-an-armada-fault)

**Acceptance.** With the app closed, set up a Ship, approve a revision, disconnect a subscriber during a failed check, reconnect, review evidence and land eligible work. Replay the approval and verify one assignment. Restart one daemon and observe continuity on both sides of the boundary.

Decision history · [A-003](../amendments/A-003-working-environment.md) · [A-004](../amendments/A-004-engine-terminology.md) · [A-007](../amendments/A-007-documentation-governance.md)
