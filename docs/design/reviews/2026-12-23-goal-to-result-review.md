# UX review: goal to result, design

| | |
|---|---|
| Date | 2026-12-23 |
| Stage | `proposal` |
| Owning Job | The design/goal-to-result designer |
| Build | `design/goal-to-result`. Pass 1: `f2aab3da`. Pass 2: `e2e4ac4d` |
| Reviewer | An independent UX review, sent on by First mate. This record was filed by the designer from those messages, not written by the reviewer |
| Input | First mate's messages, outside the repository |

## Summary

Pass 1 required changes: three Blocking, two Major, one Minor. Pass 2 found those settled and asked for two more, findings 7 and 8. Finding 9 is First mate's, not the reviewer's. The messages gave no severity for 7 to 9, so the index calls 7 Blocking, 8 Major and 9 Minor; those are the designer's.

## Findings

| Finding | Severity | Surface | Issue | Correction | Status |
|---|---|---|---|---|---|
| UXR-20261223-goal-to-result-1 | Blocking | Quiz, plan, Decisions, result | A quiz answer doesn't reach the plan or the rules. Choosing text messages changed the plan's step while the rules still said "lock screen". "Only students who ask" promised a sign-up step the plan lacked. | Every choice carries through plan, decisions and result, or fewer choices are offered. | resolved in `e2e4ac4d` |
| UXR-20261223-goal-to-result-2 | Blocking | Rules | An accepted result's unchecked rule is listed as Kept. The rule his result skipped showed under Kept. | A separate group, and the step named on the rule. | resolved in `e2e4ac4d` |
| UXR-20261223-goal-to-result-3 | Blocking | Garden Club | The second Ship has no goal, quiz or Page. Its journey couldn't be walked, so nothing showed the design works for a Ship that isn't software. | Draw them. | resolved in `e2e4ac4d` |
| UXR-20261223-goal-to-result-4 | Major | Rules | One-off choices are called rules. "Lock screen" is an answer, not a limit on all work. | Decisions, holding Rules with check states and Choices without. | resolved in `e2e4ac4d` |
| UXR-20261223-goal-to-result-5 | Major | Review at 390 | An unchecked rule isn't on the first screen. He could accept without seeing it. | Name the rule under the summary, and say so on the accepted step. | resolved in `e2e4ac4d` |
| UXR-20261223-goal-to-result-6 | Minor | Sitting | Approval opens on a disabled "Record answer". It stood beside "Your answer" with nothing chosen. | "Choose an answer" until something is chosen. | resolved in `e2e4ac4d` |
| UXR-20261223-goal-to-result-7 | Blocking (relayed: not stated) | Voyage, Decisions | Changing a choice erases the approved plan and work under way. The Voyage said "No plan yet"; the accepted step and running work were gone. | Keep them. Put only affected steps on hold, warn first, and wait for his approval of the new plan. | resolved in `52af009b`, not rechecked |
| UXR-20261223-goal-to-result-8 | Major (relayed: not stated) | Decisions | An answer in his own words loses its question. The list said only "As a poster in the hall." | Show the question with each choice, in the list and its detail. | resolved in `52af009b`, not rechecked |
| UXR-20261223-goal-to-result-9 | Minor (relayed: not stated) | Decisions | "Not checked" and "Not tested yet" read alike. A reader can't tell a skipped check from a rule no work has used. | Names that explain themselves. | resolved in `52af009b`, not rechecked |

## Not tested

VoiceOver, a real phone, and the installed app. This is a clickable design with sample data; none of it is built.

## Resolution

Findings 1 to 6 are fixed in `e2e4ac4d`, which the reviewer saw. Findings 7 to 9 are fixed in `52af009b`, which no reviewer has seen. The designer pressed a changed choice through both Ships at 1440 and 390 in both themes: cancelled, changed back, approved, kept and sent back for changes.
