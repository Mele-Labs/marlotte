# UX review: starting a Voyage, third proposal

| | |
|---|---|
| Date | 2026-12-24 |
| Stage | `proposal` |
| Owning Job | design/voyage-start |
| Build | `docs/design/voyage-start` at b860e001, "Talk and write" |
| Reviewer | `ux-reviewer` subagent |
| Input | The coordinator's message, the owner's words, the README, and the second review at be4a01f0 |

## Summary

Show the owner. All six findings are answered. The wait after the last answer can't be mistaken for a hang: within a third of a second the question is gone, and First mate's portrait, a clock, what it is reading and Stop stand on both sides.

## Verdict

Approved with nonblocking refinements

One Minor finding, in a corner he is unlikely to reach when he tries it.

## The wait

| When | What shows |
|---|---|
| 0.3 seconds | “First mate is writing the plan 0:00”, “Reading your answers”, “You can leave. The plan will be on Home.” and Stop, in the conversation. “The plan is being written” with the same clock where the steps will be. “Being planned” in the sidebar |
| 5 seconds | One line ticked, the next running |
| 17 seconds | “Wrote the Page” ticks, and the text is on the Page |
| 21 seconds | The plan |
| On Home meanwhile | “At work”, “First mate is writing the plan”, a running clock, Open |

At 390 one side shows at a time, and each says it.

## Findings

### UXR-20261224-voyage-start-18: A change he stops is dropped without a word

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | The conversation, after Stop during a change |
| Issue | Beside a plan, send “Add a sound” and then “Also make it green”, and press Stop. The second says “Not read yet”. The first says nothing. Approve then asks about “your message”. Send it first makes the green change, and the sound never comes back. |
| Evidence | Pressed at 1440 and 390 in both themes. The plan ends with “Also make it green” and no step for the sound |
| Authority | UXR-20261224-voyage-start-13: nothing he typed is dropped in silence |
| User impact | He can approve a plan that lacks something he asked for. Change the plan is still offered until he sends the other one. |
| Correction | Mark the stopped one “Not done, you stopped it”, and let Send it first take both along in order. |
| Acceptance criteria | After Stop during a change, every message he sent says whether it was done. |
| Design system gap | No |

## The six from the second review

| | Result | How it was checked |
|---|---|---|
| 12 A question became a step | Resolved | “How long will this take?”, “Thanks, looks good” and “Thanks”, sent during the wait: each answered once the plan is there, which has 3 steps and none of theirs. After Stop, “What happened?” is answered and nothing starts. “Make it blue” becomes a step, as it should |
| 13 “Reads this next” after Stop | Resolved | “Not read yet” after Stop, a failure and no plan. The next press takes them along. Approve asks “First mate hasn't read your message.” What is left is 18 |
| 14 “Wrote the Page” too early | Resolved | The tick and the text came together at 17 seconds |
| 15 He can leave | Resolved | One line in the card |
| 16 Keyboard | Resolved | At 5 seconds the focus is still on the card, after the first new line |
| 17 A wasted line at 390 | Resolved | Stop is on the first row, and the time lines up under the title |

## Art direction within DC09

| Contract | Result and evidence | Consequence | Correction and retest |
|---|---|---|---|
| AD01 to AD08 | Not tested: no new artwork | None | None |

## Craftsmanship checks

| ID | Result | Screenshot | Viewport | Theme | Component | Finding | Correction |
|---|---|---|---|---|---|---|---|
| DC-A01 to DC-A11 | Not tested one by one. The changed states were judged as a whole | Not kept in the repository | 1440, 390 | Both | The changed states | None of drawing | None |

## Shared component assessment

- Reused: as before. Nothing new.

## Words and composition

- Product terminology: right. Editorial quality: short and plain.
- Visual composition: the card in the conversation and the one on the Page are clear together, without shouting.
- First mate communication: the written answers are short and truthful. What the real First mate says isn't known.

## Design decisions

- Existing approved requirements applied: the owner's choice of directions, and his words on the wait.
- Proposed refinements (not approved until the owner says so): None.
- New decisions needing the owner's approval: None.

## Validation coverage

| Area | Checked | How | Not checked, and why |
|---|---|---|---|
| Themes and widths | Midnight and Fieldnotes at 1440 and 390 | Pressed in hidden Chromium. The words were the same in all four | 1024 |
| Keyboard | The questions, sending, Stop, Write the plan, Approve and Send it first, by keys | Pressed | A full tab order |
| The other endings | Stopped, failed, no plan, one more question, each with messages waiting | Pressed | The slow case, beyond the author's check |
| Author's check | 481 checks hold | Run by me | Its Firefox pass |
| Screen reader | No | | Unverified |

This is a prototype on invented data. The real lines must come from what First mate's tools report.

## Independence

A subagent that wrote neither the design nor the earlier two reviews.

## Resolution

Filled in by the owning Job.
