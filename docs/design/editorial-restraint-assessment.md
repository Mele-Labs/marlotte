# Editorial restraint: engineering response

The §30 response to the owner's [editorial restraint amendment](editorial-restraint-amendment.md) (10 Dec 2026). No product decision is open.

## Documentation updated

| Doc | Change |
|---|---|
| [authority.md](authority.md) | An Approved row for the amendment |
| [product-terminology.md](product-terminology.md) | New: the canonical glossary (§4 to §8), with each term's source and the four terminology layers |
| [principles.md](principles.md) | An "Editorial restraint and composition" section |
| [AGENTS.md](../../AGENTS.md) | The glossary, the §24 pass before any review, the §27 autonomy rule. It covers design agents too; there is no separate design-agent file |
| [ux-review.md](ux-review.md), [ux-review-template.md](ux-review-template.md), [ux-review-workflow.md](ux-review-workflow.md), [ux-reviewer agent](../../.claude/agents/ux-reviewer.md) | Criterion I, Words and composition. The editorial pass is a precondition of dispatch. The record has a Visible copy row |
| [integrated-design-lab-assessment.md](integrated-design-lab-assessment.md) §12 | Production copy in specimens, what to validate, a scoped term check (not built yet) |
| [voyage-slice-scope.md](voyage-slice-scope.md), [engine-room-assessment.md](engine-room-assessment.md), [components.md](components.md), [DIRECTION.md](../DIRECTION.md) | Notes mapping Fleet and Job to Marlotte terms |

The owner's direction documents and review records are left as written. The glossary says how to read them.

## Terminology conflicts in the interface

| Where | Now | Becomes | Owner |
|---|---|---|---|
| `voyage_slice/shell.rs:363`, `design_lab/lab.rs:350,365` | "Delegating needs Marlotte's Fleet." | "Delegating isn't in this build." | Voyage slice |
| `voyage_slice/live.rs:220` | "Outcome not known yet. Fleet is checking." | "Outcome unknown · Checking" | Voyage slice |
| `voyage_slice/live.rs:486` | "Waiting for Fleet to record it." | "Awaiting acknowledgment" | Voyage slice |
| `voyage_slice/live.rs:493` | "…Approve returns when Fleet sends the new request." | "Plan changed to rev {n}. Approve returns with the new request." | Voyage slice |
| `design/fixtures/plugin-host/fleet-checks.json:3` | "Fleet checks" | "Checks" (id unchanged) | Voyage slice |
| Design Lab proposal 02 and 08 | "Fleet and connectivity", "Sent, waiting for Fleet", "Simulated Fleet time" | "Engine connection", "Awaiting acknowledgment", "Simulated Engine time" | Design Lab |
| Update and preview designs | "Job Previews", the job title as the strip title, "You're running a preview", feedback routing prose | "Preview builds", a short display name with provenance under Build details, the §21 copy | Update delivery |
| `marlotte` CLI help | "Check that Fleet, the local service…" | Engine in help and output; command names unchanged | Update delivery |

Kept on purpose (§7): raw plugin diagnostics ("Worker exited"), fixture error text shown only as a raw diagnostic, `wire.rs`, `workspaces.*`, `marlotte-fleetd` and the Fleet contract.

## The preview experience

Issues in the current designs (nothing was built): the channel label "Job Previews"; the full work title as the compact strip's title; explanatory prose under the popover headings ("Nothing restarts until you say so", restart timing, feedback routing); "You're running a preview", which repeats the title.

Confirmation copy was checked against `crates/marlotte-delivery`. Switching takes a data snapshot before every restart and keeps the newest five. Going back swaps the build but doesn't restore the snapshot, so changes made during a preview are kept. The §20 sample line "may be lost if rollback requires restoring the backup" would be untrue today. The confirmation says "Data backup: Before restart" and "Going back keeps changes made in the preview." It makes no claim about an older build reading data a newer one changed, because there is no data-format versioning yet.

## Ownership and sequence

| Step (§28) | Owner | State |
|---|---|---|
| 1–4 Glossary, authority, instructions, review criteria | Lead engineer | Done |
| 5–7 Update and preview review, terminology, before-and-after renders | Update delivery Job | On hold until the Design Lab lands (owner, 10 Dec 2026); its screens are then built and reviewed in the Lab |
| 6 Voyage slice strings | Implementation subagent | Queued behind the current Lab work |
| 8 Design Lab | Design subagent (proposal), then L1 to L6 | In the redraw now |
| 9–10 New and existing surfaces | Every implementing agent | Through the editorial pass and review |

The Design Lab-first order is unchanged, and the owner tightened it on 10 Dec 2026: UX work outside the Lab, the update and preview screens included, waits until the Lab lands. The Engine's first slice is paused too.
