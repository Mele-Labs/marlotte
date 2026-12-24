# UX review: tasks gathered from Pages, proposal

| | |
|---|---|
| Date | 2026-12-23 |
| Stage | `proposal` |
| Owning Job | design/databases |
| Build | `docs/design/databases` at 619615b4 |
| Reviewer | `ux-reviewer` subagent |
| Input | The coordinator's message, the proposal's README and its clickable prototype on invented data |

## Summary

Finding is easy. The list is on the Voyage overview, one press shows the Mission and one the Ship, and a name opens the Page at its line. Ticking works in place with an Undo that names the Page, and nothing moves under the pointer. Hand over shows a preview before it does anything. It needs to say whose plan it changes, and the list carries a database's controls over five to-dos.

## Verdict

Changes required

## Findings

### UXR-20261223-database-tasks-1: Hand over: from the Mission or Ship view it doesn't say whose plan gets the steps

| | |
|---|---|
| Kind | Quality |
| Severity | Major |
| Surface | Hand over |
| Issue | "Steps for the plan" and "Add 3 steps and start 3" cover tasks from more than one Voyage. After pressing in Harbor charts, its plan got two of the three. The third is from Tide alerts, and nothing before or after the press says where it went. In the Voyage view the preview is clear: steps, what First mate can do now, and what is his. |
| Evidence | All of Harbor, Hand over, then Harbor charts' plan, 1440 |
| Authority | Product decisions, follow-up gets its own plan and the approved plan stays; docs/contracts/first-mate-communication.md |
| User impact | One press can change the plan of a Voyage he isn't looking at. |
| Correction | Group the steps by Voyage, "Tide alerts, 1 step", and name them beside the button. Say where a task with no Voyage goes. |
| Acceptance criteria | Before pressing, he can name each plan that will change. |
| Design system gap | No |

### UXR-20261223-database-tasks-2: Ticking a task the crew already has says nothing about the step

| | |
|---|---|
| Kind | Quality |
| Severity | Major |
| Surface | Ticking a task the crew already has says nothing about the step |
| Issue | After handing over "Take out the old download button", he can tick it. The line is ticked and the row leaves, while step 4 stays Queued. The README knows that ticking doesn't finish a step. The screen doesn't say it. |
| Evidence | Hand over, then tick the same row |
| Authority | AGENTS.md, show the true state |
| User impact | He thinks it is off the list, and the crew goes on to do it. |
| Correction | Say "Ticked. The Engineer still has this as step 4." with Take it out of the plan and Undo. |
| Acceptance criteria | Ticking a handed task never hides that its step is still going. |
| Design system gap | No |

### UXR-20261223-database-tasks-3: Ticking a line that was removed: a sort menu opens and nothing is said

| | |
|---|---|
| Kind | Quality |
| Severity | Major |
| Surface | Ticking a line that was removed |
| Issue | The row stays under the pointer, which is right. Pressing it makes the row vanish, the press lands on the table, and "Sort up, Sort down" opens. No message comes. A reworded line works well: it shows the new words, refuses once and says why. |
| Evidence | "Tell support before everyone gets it", removed while the pointer rests on its box, then pressed |
| Authority | README, Ticking: "Refuses and says so"; the owner's point about things moving under the pointer |
| User impact | He doesn't know whether he ticked it, and gets a menu he didn't ask for. |
| Correction | Keep the row until the pointer leaves, struck, and say "This line was removed from Turning it on." End the press on the box. |
| Acceptance criteria | Pressing a removed line says so, moves nothing and opens nothing. |
| Design system gap | No |

### UXR-20261223-database-tasks-4: The controls are too much for a list of to-dos

| | |
|---|---|
| Kind | Quality |
| Severity | Major |
| Surface | The controls are too much for a list of to-dos |
| Issue | Two rows of controls sit over five tasks: three views, plus, Hand over, Filter, Group, Fields, a menu, then "State is Open" and "Place is Harbor charts", which repeat the view he chose. The headings each carry a live sign. List is blank for some rows, and Step for all of them until he hands something over. |
| Evidence | Voyage overview, 1440 and 390, both themes |
| Authority | docs/design/editorial-restraint-amendment.md; DC-A06 |
| User impact | It reads as a database to run and not as what is left to do. |
| Correction | Keep the three views and Hand over. Move Filter, Group, Fields and plus into the menu, and drop the two chips while they are the view's own. Show Step only when a task has one. |
| Acceptance criteria | At rest a Voyage's tasks have one row of controls. |
| Design system gap | No |

### UXR-20261223-database-tasks-5: That a task is his own note is only in the README

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | That a task is his own note is only in the README |
| Issue | The preview's "Yours" helps, and a handed row shows its step's state. Before that, nothing on the list says where the lines come from beyond "Pages, read just now". At 390 Hand over is a bare arrow. |
| Evidence | Voyage overview before anything is handed over; 390 |
| Authority | docs/design/product-terminology.md; DC-A05 |
| User impact | He may wonder who put them there and whether the crew is on them. |
| Correction | "From your Pages" in place of "Pages, read just now". Keep the words Hand over at 390. |
| Acceptance criteria | Someone new can say that nobody is working on these yet. |
| Design system gap | No |

## Art direction within DC09

No new artwork. AD01 to AD08 were not tested.

| Contract | Result and evidence | Consequence | Correction and retest |
|---|---|---|---|
| AD01 to AD08 | Not tested: no new artwork | None | None |

## Craftsmanship checks

Pictures were taken from the prototype in a hidden browser at 1440 by 800 and 390 by 800, in Midnight and Fieldnotes. They are not kept in the repository.

| ID | Result | Screenshot | Viewport | Theme | Component | Finding | Correction |
|---|---|---|---|---|---|---|---|
| DC-A03 | Not tested | | | | | | |
| DC-A05 | Fail | Tools | 390 | Both | Hand over | 5 | Keep the words |
| DC-A06 | Fail | Voyage overview | 1440 | Both | Controls | 4 | One row |
| DC-A10 | Pass | Space, Return, Escape, Hand over | 1440 | Fieldnotes | Focus | None | None |
| DC-A01 | Not tested | | | | | | |
| DC-A02 | Not tested | | | | | | |
| DC-A04 | Not tested | | | | | | |
| DC-A07 | Not tested | | | | | | |
| DC-A08 | Not tested | | | | | | |
| DC-A09 | Fail | A handed task, ticked | 1440 | Fieldnotes | Step | 2 | Say the step goes on |
| DC-A11 | This review | | | | | | |

Corrected 2026-12-24. DC-A03 held a task and its step, but it checks the status of crew. Two places that disagree are DC-A09. No finding's severity and no verdict changed.

## Shared component assessment

- Reused: the database block, the notice with Undo, menus, plan steps.
- Missing shared components: None.
- Bespoke where a shared one exists: None.

## Words and composition

- Product terminology: no wrong terms. "Place is Harbor charts" goes with finding 4.
- Editorial quality: the preview is clear and short.
- Visual composition: finding 4.
- Interaction quality: findings 2 and 3.
- Editorial pass: the input doesn't say one was made.
- First mate communication: finding 1.

## Design decisions

- Existing approved requirements applied: the owner's words and the working rules in product decisions, 23 December 2026.
- Proposed refinements (not approved until the owner says so): None.
- New decisions needing the owner's approval: The README's question 6 stands, and its recommendation is sound.

## Validation coverage

| Area | Checked | How | Not checked, and why |
|---|---|---|---|
| Themes | Both | The address | |
| Widths | 1440 and 390 by 800 | Fresh page at each | |
| Interaction states | Three views, tick, Undo offered, reworded, removed, Hand over, queued, ready, accepted | Pressed each | An archived Page, plain text and leaving a list out were covered by the builder's check, which was run |
| Assembled composition and long content | The whole Voyage overview | | Hundreds of tasks |
| Visible copy | Every screen reached | Read as text and in pictures | |
| Contrast | No | | Not measured |
| Keyboard and focus | Views, tools, rows, Space, Return, Hand over | Tab, arrows, Space, Return, Escape | |
| Hover | 42 controls | Read every element's box before and during: none moved | |
| Names and roles | Partly | Labels read at focus | |
| Screen reader | No | | Unverified unless the owner checked it with VoiceOver |
| Text scaling | No | | Unavailable: not honoured yet |
| Reduce Motion | No | | Not tried here |

The prototype shows invented data and calls nothing, so timing, limits and anything behind the screen are the README's claims, not checked here.

## Engineering handoff

1. Name the plans before Hand over changes them (1).
2. Tell the truth when a handed or removed task is pressed (2, 3).
3. Thin the controls (4), then the words (5).

## Independence

A subagent of the coordinating session, with its own context. It pressed the prototype itself. It used a copy of the commit, read the README and the block's code, and ran the builder's `check.cjs`: 93 held.

## Resolution

