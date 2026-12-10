# New Fleet

These are delivery requirements. The archived proof demonstrates selected operations. Its storage and transport choices do not establish the production wire format.

## Ownership and recovery

Marlotte runs its own Fleet with independent processes, project state, agent launches, API and CLI. It must run with Classic stopped. Implementations can share low-level Rust for harnesses and tools. A machine capacity service coordinates CPU, memory and disk. During a capacity outage, keep running work and queue expensive starts. For direct starts, expose the wait and the locally safe start choice. Show holds on the affected assignment and in machine status. Resume eligible queued work when capacity returns. [Fleet boundary rulings](https://github.com/Mele-Labs/armada/blob/f3766b3acc/crates/armada-mac/VOYAGE-DISCOVERY-HANDOFF.md#fleet-boundary-rulings)

Fleet ships with no worktree or slot system: no slot pool, no leases, no write guard, and no worktree creation, merging back or cleanup. Agents and their harness make and manage their own worktrees. Each project and Voyage decides how builds are shared and how work is merged back. Build a slot system only if one of these happens: agents write into the owner's own checkout, or orphaned worktrees fill the disk. *Nick, 10 Dec 2026: "we just ship without any worktree slot system and see how it goes. If we need it then we build it."*

Expose operations through one versioned catalogue usable by an API client, CLI or agent tool. Setup accepts interactive answers or equivalent scripted input. Apply the same permissions, revision checks and receipts at every entry point. A stale approval returns the current state and prior decision. Approval of a specific revision starts eligible work once, including after replay or restart. Retain the checkpoint and identity of running work across client and daemon restarts. If an external side effect has uncertain status, reconcile with its provider before retrying and surface an unresolved outcome. [Product plan](https://github.com/Mele-Labs/armada/blob/f3766b3acc/crates/armada-mac/PRODUCT-PLAN.md)

## Observation and delivery

A subscriber resumes from its cursor, receives missed events in order, then live events. Replayed events retain their IDs. When retention leaves a gap, identify it and supply current state and a resume cursor. On reopening a Voyage, return its current state and offer changes since the last visit. Playback reconstructs the decision, revision and evidence visible at the time. [Product plan](https://github.com/Mele-Labs/armada/blob/f3766b3acc/crates/armada-mac/PRODUCT-PLAN.md)

Track outcomes, assignments, checkpoints, holds, PRs and environment dependencies independently. Associate automated and manual evidence with the step, plan revision and PR it verifies. A deployment prerequisite identifies the environment and merged commit. A dependent PR stays held until the required observation arrives. Keep open findings inside Marlotte. Project landing rules govern whether later changes need review. Default to asking again when Lookout finds a new risk. [Delivery and Lookout](https://github.com/Mele-Labs/armada/blob/f3766b3acc/crates/armada-mac/PRODUCT-PLAN.md#automatic-lookout-review-when-a-pr-opens)

Expose the Voyage's processes, sessions, logs, brief, revisions, files, evidence and diagnostic records to authorized clients. Project Posts subscribe to signals such as incoming Marlotte reports. Report capture previews Marlotte diagnostics and optional notes, with explicit attachment of other project context. [Investigation and reports](https://github.com/Mele-Labs/armada/blob/f3766b3acc/crates/armada-mac/PRODUCT-PLAN.md#investigate-a-voyage-and-report-an-armada-fault)

**Acceptance.** With the app closed, set up a project, approve a revision, disconnect a subscriber during a failed check, reconnect, review evidence and land eligible work. Replay the approval and verify one assignment. Restart one daemon and observe continuity on both sides of the boundary.
