# Marlotte — Engine Room & Execution Experience

The owner's direction, handed to engineering on 10 Dec 2026 and kept here word for word. It is approved direction under [authority.md](authority.md). It does not reorder the agreed implementation sequence. The engineering response is [engine-room-assessment.md](engine-room-assessment.md).

---

## Engineering handoff

This document establishes the approved product direction for Marlotte's Above Deck and Below Deck experiences, contextual execution inspection, operational observability and runtime interaction.

This is an architectural and design direction handoff. It is not a request to interrupt the current implementation sequence or immediately implement the complete Engine Room.

## 1. Product philosophy

Marlotte has two complementary experiences:

**Above Deck — Work with your crew.**

**Below Deck — Work with the machine.**

Above Deck is the human-centered collaborative workspace. It is expressive, approachable, visual and organized around accomplishing meaningful work.

Below Deck is the Engine Room. It provides a more technical, precise and operational perspective of the same underlying system.

These are not separate applications, execution environments or duplicated state models. They are complementary perspectives of the same operations, resources, sessions and execution state.

## 2. Above Deck

Above Deck is the primary Marlotte experience.

It includes:

- Voyages, Skiffs and collaborative workspaces.
- Crew assignments and coordination.
- Living conversations.
- Rich visual and interactive artifacts.
- Plans, decisions, resources and deliverables.
- Live verification and meaningful progress.
- Contextual source references and supporting evidence.
- Human-centered operational feedback.

Users should be able to accomplish sophisticated technical work without constantly interacting with raw infrastructure.

However, the abstraction must never prevent users from understanding or inspecting what is actually happening.

Above Deck should remain expressive without becoming theatrical or obscuring important information.

## 3. Below Deck — The Engine Room

The Engine Room is a dedicated technical workspace for inspecting, understanding and controlling Marlotte's underlying machinery.

Its eventual scope includes:

- Fleet connectivity and health.
- Active and historical execution sessions.
- Agent and worker processes.
- Raw conversation and execution events.
- Model requests and responses, where available.
- Tool calls, arguments, results and execution traces.
- Terminals and command execution.
- Jobs, worktrees and execution environments.
- Plugin lifecycle and diagnostics.
- Runtime performance and resource utilization.
- Persistence and synchronization.
- Connection recovery and reconciliation.
- Application build and update diagnostics.
- Scoped operational controls.

The Engine Room should feel like a polished native developer tool, not a themed illustration of a ship's engine room.

Do not introduce literal machinery backgrounds, nautical decorations, ocean effects or theatrical visual treatments.

Use the established Marlotte design system, with an appropriately technical information density, precise typography and semantic status treatments.

## 4. The Waterline transition

The transition between Above Deck and Below Deck is called the Waterline.

The approved direction is restrained and spatially coherent.

- Maximum duration: 320ms.
- Approximately 10pt directional content translation combined with a crossfade.
- Persistent navigation and window chrome remain anchored.
- Below Deck may use deeper semantic surfaces to establish a subtle change in atmosphere.
- Reverse the directional transition when returning Above Deck.
- Preserve selection, workspace identity, scroll position and focus.
- Allow interrupted transitions to resolve from their current visual state.
- Respect system Reduce Motion preferences.

Do not use literal water, waves, animated machinery, cinematic camera movements or elaborate scene transitions.

The Waterline should communicate a change in perspective, not a change of application.

## 5. Contextual execution inspection

The Engine Room must not be accessible only through global navigation.

Above Deck objects should expose contextual inspection wherever meaningful underlying execution exists.

Examples include:

- An active crew assignment.
- A pending Fleet request.
- A running or failed tool call.
- A live verification block.
- An agent-produced artifact.
- A Job or execution session.
- A failed or delayed operation.

An Inspect execution action should navigate directly to the corresponding technical context.

It must not create a new execution session, restart the operation or interrupt ongoing work.

Returning Above Deck should restore the user's previous workspace context, selection, scroll position and focus.

The global Engine Room and contextual inspection should share the same underlying execution and diagnostic components.

## 6. Shared operation identity

A stable operation identity is a foundational requirement.

Where supported, the same operation identity should connect:

- The initiating user action.
- Local submission acknowledgment.
- Fleet acknowledgment.
- Agent activity.
- Execution sessions.
- Tool calls.
- Intermediate results.
- Artifacts and their revisions.
- Completion receipts.
- Failures and cancellation.
- Supporting evidence.
- Engine Room diagnostics.

Above Deck and Below Deck must observe the same underlying state.

Avoid creating separate presentation-specific execution models that later require fragile reconciliation.

Assess how existing Fleet and Marlotte contracts can support this requirement. Clearly distinguish existing capabilities from proposed protocol extensions.

## 7. Truthful operational feedback

Marlotte must feel responsive even when Fleet is slow.

Immediate local acknowledgment is separate from remote acceptance and confirmed execution.

The presentation model should distinguish, where supported by actual runtime evidence:

- Sending.
- Waiting for Fleet acknowledgment.
- Received by Fleet.
- Thinking or reasoning activity.
- Using tools.
- Reviewing results.
- Receiving a response.
- Awaiting human input.
- Delayed.
- Running.
- Completed.
- Failed.
- Cancellation requested.
- Cancelled.
- Unknown or last-known state.

Do not display thinking, tool execution or progress merely because time has elapsed.

Do not fabricate percentages, execution milestones or intermediate results.

A delayed operation is not necessarily a failed operation.

Unknown outcomes must remain unknown until reconciled.

Where detailed runtime events are unavailable, present an appropriately truthful coarse-grained state.

Keep the composer, navigation and unrelated workspace operations responsive. Prevent accidental duplicate submissions without unnecessarily disabling unrelated interactions.

## 8. Parallel crew activity

Multiple agents may investigate, implement, verify and deliver results concurrently.

Above Deck should present coordinated work without flooding the conversation with raw operational events.

The approved default conversation density is Balanced.

Support three presentation preferences:

- Quiet: essential coordination and outcomes.
- Balanced: individual crew activity with expandable details.
- Detailed: expanded operational activity.

These are presentation preferences, not execution modes.

Human input requests, actionable failures and important decisions remain discoverable at every density.

Individual operations should remain independently inspectable and interruptible where supported.

The Engine Room provides deeper access to the corresponding sessions, tools, processes and diagnostic evidence.

## 9. Living conversations and rich presentations

Agent conversations should be capable of presenting work as it happens.

Support meaningful operational feedback, progressively arriving content and rich visual results.

Examples include documents, plans, images, diagrams, interactive prototypes, tables, verification results and custom visualizations.

The design system provides consistency without imposing a ceiling on agent expression.

Native presentations are preferred defaults, not mandatory output formats.

The presentation architecture should accommodate:

1. Native presentations for common operations.
2. Composable presentations built from shared primitives.
3. Custom visual and interactive artifacts when predefined presentations are insufficient.

Evaluate appropriate mechanisms for agent-authored SVG, HTML, CSS, JavaScript, Canvas and other expressive presentation formats.

These are desired capabilities, not a mandate to adopt a particular implementation technology without evaluation.

Custom executable content requires appropriate isolation, resource limits, permissions and controlled access to host actions.

Marlotte owns the artifact container, workspace integration, lifecycle, persistence, accessibility integration, permissions and inspection.

Agents retain meaningful freedom over the internal composition and visual expression of their artifacts.

The Engine Room should expose relevant presentation-host and plugin diagnostics.

## 10. Presentation lifecycle and motion

Establish a shared lifecycle that can accommodate both native and custom presentations.

Conceptually:

- Requested.
- Preparing.
- Materializing.
- Interactive.
- Settled.

Not every presentation needs to pass through every state.

Distinguish waiting animation from actual progressive construction and completed-result arrival.

If Fleet returns a completed image, reveal the completed image. Do not simulate incremental image generation.

If a document arrives through real patches, progressively present the received content.

Motion must respond to meaningful events and should settle into durable, reusable workspace objects.

Use shared motion families rather than creating a bespoke animation for every Fleet tool.

A consolidated motion specification and Motion Lab package will follow separately.

## 11. Source references and provenance

Agent-produced results should retain meaningful links to their supporting evidence.

Source references should support, where applicable:

- Hover previews.
- Embedded excerpts.
- Syntax highlighting.
- Highlighted relevant lines.
- File and document navigation.
- Revision-aware provenance.
- Contextual execution inspection.

Preserve the evidence originally referenced by an agent.

Do not silently replace historical evidence with the current version of a file.

Where a source has changed, distinguish the referenced revision from the current revision.

References and artifacts should be reusable across conversations and workspace surfaces.

## 12. Interruption and recovery

Failures should remain localized wherever possible.

An individual tool failure should not imply that the entire Voyage has failed.

Distinguish:

- Stopping a response.
- Interrupting a specific operation.
- Redirecting an agent.
- Cancelling a broader Voyage.

Cancellation is a request until confirmed by the underlying execution system.

Preserve partial work and previously received artifacts where possible.

When connectivity is interrupted:

- Preserve the workspace.
- Preserve editable drafts.
- Preserve previously received content.
- Identify last-confirmed execution states.
- Avoid claiming that remote execution has stopped.
- Keep unrelated local interactions available.

When connectivity returns, reconcile execution state before claiming that the application is synchronized.

Evaluate resumable event delivery, stable event identities, deduplication, cursor-based recovery and safe retry semantics.

Where the current Fleet protocol supports only full resynchronization, document that limitation and provide a truthful fallback.

Do not replay historical arrival animations for events received during reconciliation.

Retry operations only where idempotency is established or the user has explicitly confirmed the potential consequences.

## 13. Native Design Lab

The Design Lab should remain the shared environment for design implementation, engineering validation and independent UX review.

It should eventually support representative Engine Room and Above Deck specimens, including:

- Waterline navigation.
- Contextual inspection and return.
- Fleet activity states.
- Delayed acknowledgments.
- Parallel crew activity.
- Progressive artifact construction.
- Human input requests.
- Failures and retries.
- Cancellation.
- Connectivity interruption and reconciliation.
- Custom presentation lifecycle.
- Both approved appearance themes.
- Reduce Motion and keyboard interaction.

Use deterministic simulated event sequences where appropriate.

Clearly distinguish simulated playback from live runtime behavior.

The Design Lab should make it possible to validate interaction behavior independently of production Fleet availability.

## 14. Design authority and autonomous UX review

Preserve the existing approved design authority hierarchy.

R03 and explicitly approved amendments remain canonical. Accepted component specimens govern component appearance, geometry and interaction states. Theme and pack specifications govern their assigned semantic responsibilities.

This handoff does not authorize unrelated redesigns or changes to the established hierarchy.

Apply the recently established independent UX review workflow.

Engineering agents should resolve routine design and implementation decisions autonomously within the approved design system.

Escalate only material new product decisions, genuine authority conflicts or changes that require owner approval.

## 15. Implementation expectations

Do not interrupt the currently agreed implementation sequence to build the complete Engine Room.

Instead:

1. Reconcile this direction with the existing Marlotte architecture.
2. Identify foundational decisions being made now that could constrain future implementation.
3. Determine which capabilities already exist, are partially implemented or are missing.
4. Identify shared execution, event, artifact and diagnostic foundations that can be established incrementally.
5. Document required Fleet protocol extensions and compatibility limitations.
6. Incorporate the approved direction into the design system and engineering backlog.
7. Preserve the current vertical-slice priorities.

Reuse existing infrastructure wherever appropriate. Do not introduce parallel systems merely to satisfy the conceptual distinction between Above Deck and Below Deck.

## 16. Requested engineering response

Provide a concise assessment covering:

- Existing architecture that supports this direction.
- Architectural gaps and dependencies.
- Decisions that must be made during the current implementation phase.
- Decisions that can safely be deferred.
- Fleet capabilities and required extensions.
- Design Lab implications.
- Proposed incremental implementation sequence.
- Material unresolved decisions requiring design-owner input.

Do not reopen approved design decisions unless there is a concrete technical conflict or newly discovered usability issue.

## Final principle

Marlotte should make sophisticated collaborative work approachable without hiding the machinery that makes it possible.

Above Deck gives users an expressive workspace for working with their crew.

Below Deck gives users precise access to the underlying machine.

Both experiences must remain connected, truthful, responsive and coherent.
