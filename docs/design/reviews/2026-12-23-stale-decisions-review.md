# UX review: decisions that may no longer fit, design

| | |
|---|---|
| Date | 2026-12-23 |
| Stage | `proposal` |
| Owning Job | The design/stale-decisions designer |
| Build | `design/stale-decisions`. Pass 1: `b396104f`. Pass 2: `84295fad` |
| Verdict | Pass 1: Changes required. Pass 2: Changes required |
| Reviewer | An independent UX review, sent on by First mate. This record was filed by the designer from those messages, not written by the reviewer |
| Input | First mate's messages, outside the repository |

## Summary

Pass 1 passed "May no longer fit", showing what follows an ended decision, and the unchanged first goal. It asked for seven changes. First mate set the severities of 1 to 7. First mate also asked for changing an answer after the plan is approved to be drawn, and for the number of exceptions that counts as a sign to be a Ship setting that starts at 3.

Pass 2 found all seven fixed, and passed changing an answer after approval. It asked for two more, findings 8 and 9. The message gave no severity for them; Major and Minor are the designer's.

## Findings

| Finding | Severity | Surface | Issue | Correction | Status |
|---|---|---|---|---|---|
| UXR-20261223-stale-decisions-1 | Major | Plan, Decisions | "Answer now" drops the rule from the plan. After Keep or Change on the 120 limit the plan says "3 rules apply" and lists two. | Keep it listed with his answer, and keep this Voyage under "Followed by". | resolved, rechecked at `84295fad` |
| UXR-20261223-stale-decisions-2 | Major | Quiz, Decisions | First mate's words read as the owner's. The note under his earlier answer looks like his reason. "Edit" then "Save" unchanged makes it his. An accepted suggestion says "You wrote". | Label the note, quote only his own words, keep an unchanged note First mate's, and say "You accepted". | resolved, rechecked at `84295fad` |
| UXR-20261223-stale-decisions-3 | Major | Quiz, plan | Skipping hides the doubt. His decision appears under "First mate assumed". | Say it is still followed and may no longer fit, with the sign. | resolved, rechecked at `84295fad` |
| UXR-20261223-stale-decisions-4 | Major | Decisions | "First mate asks when a goal needs one" isn't true for the 120 limit. The goal uses that rule and First mate didn't ask. | "Still followed. First mate asks about two at most for each goal." | resolved, rechecked at `84295fad` |
| UXR-20261223-stale-decisions-5 | Major | Quiz | Keep contradicts itself. It says both "You'll be asked each time" and "You won't be asked again". | "This question won't come back unless something else changes." | resolved, rechecked at `84295fad` |
| UXR-20261223-stale-decisions-6 | Major | Quiz | "Change it" says nothing. The other two answers say what follows. This one doesn't. | Add the suggestion, such as "First mate suggests email." | resolved, rechecked at `84295fad` |
| UXR-20261223-stale-decisions-7 | Minor | Decisions | "2 Voyages still follow it" counts finished ones. A finished Voyage won't change. | Count only those still under way. | resolved, rechecked at `84295fad` |
| UXR-20261223-stale-decisions-8 | Major (relayed: not stated) | Voyage, Sitting | "Keep the approved plan" silently cancels a recorded answer. He had answered that "Tell the waiting list" should change too. | After a change to an approved plan, ask about other Voyages only once the new plan is approved. | resolved, not rechecked |
| UXR-20261223-stale-decisions-9 | Minor (relayed: not stated) | Voyage at 390 | The heading breaks as "Pla / n". | Never wrap "Plan", and put the counts below. | resolved, not rechecked |

## Not tested

By the reviewer: keyboard, screen readers, and widths other than 1440 and 390. By anyone: VoiceOver, a real phone, and the installed app. This is a clickable design with sample data; none of it is built.

## Resolution

Findings 1 to 7 are fixed in `84295fad`, which the reviewer saw. Findings 8 and 9 are fixed in the commit that adds them here, which no reviewer has seen. The designer's scripted walk presses every answer in both Ships at 1440 and 390 in both themes, and changes answers after approval: cancelled, changed back, approved, kept as it was and sent back. It also checks that an answer he recorded about another Voyage stands until he answers again, and that the new question names the old answer.
