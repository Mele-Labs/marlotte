# Agent work in Marlotte

These requirements apply to planned agent work. Crew means the agents collaborating with the person. First mate is optional. The following coordination duties apply when one is present. The First mate and person agree step coverage using Ship defaults and any Voyage choices. The First mate proposes a checklist and full plan, brings decisions into the discussion and shows revisions where the discussion happens. Rewrite unclear quiz choices in place. Present a person's freeform answer for confirmation. Save answers across clients. Approval binds to the exact revision. [Planning journey](https://github.com/Mele-Labs/armada/blob/f3766b3acc/crates/armada-mac/PRODUCT-PLAN.md#make-decisions-with-the-first-mate)

## Working an assignment

Use one bounded work loop with adapters for different harnesses. Give the next crew member the assignment, approved outcome, linked evidence, last checkpoint and access to running checks. Continue authorized runnable work across ordinary turn boundaries. Expose usable assignment tools and discover technical project tools on demand. A quiet Voyage may contain only human work and has no obligation to produce a PR or close. A Skiff is a standalone agent session. It can link its source and evidence and shares results back on request. [Discovery rulings](https://github.com/Mele-Labs/armada/blob/f3766b3acc/crates/armada-mac/VOYAGE-DISCOVERY-HANDOFF.md)

During a proposed plan change, hold affected steps and continue independent work. Surface one decision across Voyage, Inbox and Sitting. Retain earlier sign-off and landed work in the diff. The First mate judges which evidence still applies. Dropped work keeps its checkpoint and evidence. A Ship reviewer may recommend a response to a confirmed Lookout risk. Present what changed, why it matters and the First mate’s recommendation for the person's decision. A draft PR may open with the finding tracked in Marlotte. Mark it ready once the person decides to proceed. [Working model](https://github.com/Mele-Labs/armada/blob/f3766b3acc/crates/armada-mac/WORKING-MODEL.md)

### When part of an assignment waits

[05-V2](../voyage-lessons.md#when-work-waits) applies the owner's coordination direction to planned agent work. Preserve the step, dependency, exact candidate, responsible person or crew member, next receiver, evidence and condition for resuming. Record which independent work can still proceed. A review hold protects the submitted candidate. Run independent checks or prepare a separate change without altering that candidate. Keep deliberate independent verification separate even when two assignments look similar.

Distinguish the state of the work from the availability of the worker. Continue useful eligible steps inside the current grant. When none remain, expose availability for other authorized work. The optional First mate can match needs across assignments within scope. Preserve the original obligation and check for overlap before another start. Otherwise wait without polling a model or inventing work. A human-only Voyage can remain quiet.

When a dependency changes, the Engine reassesses affected work against the current intent, revision, evidence, authority, existing attempts, budget and resources. A repeated event must not admit a second attempt. Reconcile uncertain effects before any conflicting work. A changed revision may invalidate only some evidence. Keep qualifying work moving and explain any remaining hold. See [observation and delivery](fleet.md#observation-and-delivery).

Group related decisions that need the same person's judgment. Preserve distinct consequences, affected work and individual resolution. Give the person the original request, progress, change, reason for intervention, options and consequences, recommendation and what resumes. Recheck visibility and currency on return. Opening or dismissing a notice cannot approve a change. The same obligations apply without a First mate. When First mate brings the decision, it follows the [First mate communication contract](first-mate-communication.md) ([A-008](../amendments/A-008-first-mate-communication.md)).

### Learning from a Voyage

Under [05-V2.1](../voyage-lessons.md#using-a-lesson), an ordinary assignment requires no lessons lookup, retrospective model call or new memory service. Never inject the backlog, historical entries or retired advice into an agent prompt. Fix a failing control where it is enforced. Prefer enforced behaviour, a regression check or an effective setting over a reminder.

Only a specific unresolved judgment can justify contextual knowledge. Use a concise current source within the existing context budget. Check audience, Ship, repository, task and revision first. Omit irrelevant, stale, conflicting, unauthorized or unverifiable guidance. If required authoritative input is missing, hold just the affected action. Record the source and reason with existing evidence when used. Never treat frequency as approval or automatically turn an observation into an instruction.

Start with assisted improvement. Use existing checkpoints, receipts and reviews to identify friction. Lookout, when present, can recommend a change. A recommendation cannot change standing authority. Record whose decision applies, its scope and revision, and a check for the next comparable case. Keep the original record when narrowing or retiring a practice. Reassess affected work before adopting a change. Preserve private preferences and the Ship's authorized knowledge destinations. Never transfer private examples or authority implicitly across Ships.

**Acceptance.** Exercise [coordination scenarios C01–C03](../voyage-lessons.md#coordination-scenarios) with and without a First mate. Require the same permission, identity, recovery and duplicate prevention outcomes in both runs.

## Work for the person

The First mate reviews crew suggestions before adding human tasks. Show the task in its Voyage, Ship Home and My tasks with its waiting step. The person and First mate can adjust Whenever, Soon or Urgent. Raising a task to Urgent creates an Inbox alert. Snoozing retains it in the Voyage and produces a reminder when due. The person may complete it, or the First mate may do so with a link to the answer. Respect the Ship’s authority over the dependent step. Dismissing a prerequisite asks what to do with that step. [Product plan](https://github.com/Mele-Labs/armada/blob/f3766b3acc/crates/armada-mac/PRODUCT-PLAN.md)

A command recommendation grants no authority. Execution requires its own authorization and exposes the command, working directory, environment, permissions and material consequences.

## Agents building the product

Use new-app decisions and approved design revisions as authority. Reuse useful core code after checking that it implements those decisions. Compare native and reference screenshots at matched dimensions, including the inventory and structure of elements. Run independent visual and interaction reviews with the design contract and source designs. Bring intentional visual deviations to the owner with the comparison. Keep implementation modular and investigate resource, dependency and warm-build regressions using the crate's cached checks. [New-app foundations](https://github.com/Mele-Labs/armada/blob/f3766b3acc/crates/armada-mac/FOUNDATIONS.md)

**Acceptance.** Change an approved plan mid-assignment and switch harnesses while a test is running. Show the successor its checkpoint and the same running test, the person one actionable decision and the Sitting the original evidence. Leave a human-only Voyage quiet until its next requested reminder.

Agents Marlotte starts or manages inherit no session ownership, instructions, tools or credentials from Armada Classic. See [isolation requirements](../amendments/A-001-classic-isolation.md).

Decision history · [A-003](../amendments/A-003-working-environment.md) · [A-007](../amendments/A-007-documentation-governance.md)

## Harness capabilities and Voyage continuity

**Standing direction, 05-H1.** Preserve access to each harness as it evolves. People can discover, manage and invoke harness features without asking a crew member. Keep provider-specific names, settings and native access. Apply [Classic isolation](../amendments/A-001-classic-isolation.md) and the [protected interaction](../amendments/A-006-protected-interaction.md) unchanged. The initial protected text exercise remains restricted.

### Trusted development default

**Owner direction, 05-H1 / H2.** For a trusted harness working on a trusted whole repository on the owner's workstation, preserve the ordinary native development experience by default. Resolve existing personal and repository configuration, subject to native and platform controls, applicable policy, [Classic isolation](../amendments/A-001-classic-isolation.md) and explicit Ship choices. No prior per-feature enrollment or Marlotte equivalent of a native control is required for ordinary eligible use. Do not select the most permissive native mode or turn disabled capabilities on. Keep the [protected text interaction](../amendments/A-006-protected-interaction.md) separate.

- **Intent** records the requested outcome, relevant work, approved context and limits. A named defect guides the work. It creates no implicit one-file fence. Review the complete change, explain incidental edits and preserve unrelated work.
- **Availability** describes what the selected harness, machine, profile and session can do. Preserve ordinary repository inspection and editing, builds and tests, Git, skills, plugins, MCP, hooks, subagents, web access, memory, context, native configuration and continuation as supported. Keep a safe native route while dedicated support is pending.
- **Authority** determines whether this operation may proceed for this purpose and destination. The authorized assignment can cover routine local commands within its scope. A recommendation grants nothing. Preserve native approval prompts. A tool, hook or delegated agent cannot widen authority. Check the applicable grant and delivery conditions for consequential actions, including external disclosure, push, publication, merge, deployment, account changes and new expenditure. Reuse valid standing authority within its limits. Where authority is missing or the effect is uncertain, hold the affected action and reconcile.

Before launch, check A-001 provenance and authority for automatic startup effects, including hooks and transitive configuration. Hold an inseparable unsafe launch. Before releasing work, recheck actual session identity, effective permissions, authority and custody. Repeat on resume.

Work in the [Engine-owned worktree](fleet.md#worktrees). Preserve capacity, recovery, operation evidence and external repair. A worktree separates working state. It does not by itself enforce filesystem, network or credential isolation. Apply [working-root and execution requirements](../architecture/working-environment.md) at the actual effect boundary. Where a required protection cannot be enforced, withhold the affected operation or placement. Do not describe a filtered display, prompt or retrospective event as prevention.

Explain every reduction from the ordinary native experience by naming the protected guarantee, applicable native limitation or chosen profile, its scope, evidence and remedy. Remove fixture-only constraints from trusted development. Keep restricted modes for their own purposes. A trust change invalidates affected eligibility without discarding work. This direction grants no authority for an untrusted repository, broader root, unrelated account or new delivery destination.

### Continuing capability discovery

**Proposed contract for review.** For a Ship assignment, show the selected machine, repository, harness, profile, version and source. Distinguish what is installed, configured, permitted, available in this session and actually observed. Explain missing evidence, required connections, pending restarts and blocking policy. Record the effective selection and its applicability with the assignment. Recheck before use and after external change, handoff or restart. A setting, a tool name or a provider assertion cannot authorize work. The Engine decides eligibility and receipts. Preserve a native route where supported and safe, including a fresh session when continuation is unavailable. Do not silently transfer a writer or disclose private context.

The Quartermaster discovers local prerequisites. Lookout follows upstream changes. An optional First mate coordinates relevance and the engineering crew verifies changes through ordinary delivery. Each responsibility remains available without that role. Compare by operation and surface, flag lost working behavior separately and keep one actionable issue per gap. Allow independent work to continue. Recheck deployed artifact, environment, consumer coverage and freshness when a dependent action needs a rollout. Hold the affected action through uncertain visibility. Resume from evidence after restart.

Preserve [K10](../SOURCES.md). Selected directories grant no parent, sibling, Git metadata or history access. Block unapproved instruction imports or ancestor discovery. A whole-repository checkout requires whole-repository authority.

A Voyage can span multiple repositories and machines. Preserve assignment-private incremental work through review, compatible handoff and recovery. Follow [development resource checks](../development.md#development-resource-checks) for custody, compatibility and release. A clean checkout or ended conversation gives no permission to remove work.

**Acceptance scenarios for future qualification**

- A server is configured on two Macs but signed in on only one. Place required work only on the eligible Mac. Show a stale observation when it disconnects and recheck before continuing.
- A plugin changes while a user edits its settings. Preserve the external edit, explain the conflict and require review of any expanded effects. A Classic-owned hook and a missing prerequisite never become implicit grants.
- A new upstream skill appears, a command is deprecated and a previous operation breaks. Refresh compatible metadata without executing it, retain safe native access, group the regression once and close it only against independent evidence. Offline or incomplete discovery cannot prove removal.
- A delivery restarts after a partial rollout. Verify the exact target again, keep the dependent action waiting and preserve unaffected work. Surface one decision if access needs a person.
- Replace the working directory during verification. Refuse reattachment until identity and byte-exact recovery agree. Transfer ownership explicitly before releasing any prior resource.
