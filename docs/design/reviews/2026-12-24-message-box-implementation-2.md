# UX review: message box, implementation, second look

| | |
|---|---|
| Date | 2026-12-24 |
| Stage | `implementation` |
| Owning Job | The composer build |
| Build | `desktop/composer`, `d88a9b68`, against the findings on `3f20fb3f` |
| Reviewer | `ux-reviewer` subagent |
| Input | The dispatch message, and `docs/design/reviews/2026-12-24-message-box-implementation.md` |

## Summary

All twelve findings are fixed, the Blocking one included, and the box can land. Being asked is now the calm, exact moment it needed to be. One untruth about refused commands is left in the conversation above it. `main` already has it, and it should go next.

## Verdict

Approved with nonblocking refinements

## Findings

What became of the first twelve, each tried again on `d88a9b68`:

| Finding | Result | How |
|---|---|---|
| 1, typed answers lost (Blocking) | Fixed | Words and ticks stay through a second request, Next and Back, and leaving for a Voyage and returning. A withdrawal or Stop puts the words under what the message box already holds, and says so |
| 2, Return after a number | Fixed | 2, Return answers. A press in the first 0.6 seconds is ignored and the choice stays |
| 3, + behind a question | Fixed | It is gone while asked |
| 4, Escape in a reply | Fixed | Leaves the field, keeps the words and stops nothing |
| 5, Stop's tip | Fixed | On Home it says only “Stop” |
| 6, a request says it is running | Fixed in the box | “Run this command?”, “Edit … ?”, “Open this page?”, with the command once. See 13 for the conversation |
| 7, Always allow | Fixed | Plain words, the rule, and how long, all readable at 390, for one and for several. See 16 |
| 8, Never asks | Fixed | Its own icon, and its words on the row |
| 9, the box repeats the page | Fixed | See 15 for the header |
| 10, Stop looks like a checkbox | Fixed | A solid square in both themes |
| 11, a waiting message can't be read | Fixed | Two lines, then the whole message on a press or Return |
| 12, the line covers the Ship's name | Fixed | Clear at rest, focused and open |

“Not sent yet” is right: apart from “When it's done”, with Send now while idle, Add now while working, and Remove. More than two fold to one line.

### UXR-20261224-message-box-13: A refused command reads “Ran”

| | |
|---|---|
| Kind | Compliance |
| Severity | Major |
| Surface | Conversation, refused and withdrawn requests |
| Issue | A command without a description that he refuses stays in the conversation as “Ran rm -rf build”, with “You said no” beside it. An edit reads “Edited src/a.ts, +1 −1, You said no”, and a page “Opened”. A request that is withdrawn does the same. None of it happened. `main` already has this, so this work didn’t cause it. |
| Evidence | `g.cjs`, `denied`; `toolLine` in `workspace/components/own-session.ts` chooses the past tense whenever the tool isn’t running. |
| Authority | `AGENTS.md`, show the true state; finding 6, which fixed the same thing in the box |
| User impact | After saying no to a dangerous command he reads that it ran. |
| Correction | For a denied or withdrawn request, say what it wanted: “Wanted to run rm -rf build”, “Wanted to edit src/a.ts”, without the line counts. |
| Acceptance criteria | No denied or withdrawn request uses Ran, Edited, Wrote or Opened. A check covers a command, an edit and a page. |
| Design system gap | No |

### UXR-20261224-message-box-14: Typing on when a request goes away loses the keys

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | Asking box, withdrawal |
| Issue | His words move to the message box, but the keyboard goes to the box’s frame. If he is still typing, the rest goes nowhere. |
| Evidence | `e.cjs`: typed “Use ”, the request was withdrawn, typed “UTC”; the message box holds “Use”. |
| Authority | `ux-review.md`, keyboard; finding 1 |
| User impact | The end of his sentence is missing. |
| Correction | If he was typing the answer, put the keyboard in the message box, after the words that moved. Return must not send in the first moment, as with a new request. |
| Acceptance criteria | Typing across a withdrawal leaves the whole sentence in the message box, and a Return meant for the answer doesn’t send it. |
| Design system gap | No |

### UXR-20261224-message-box-15: The name sits high while First mate works

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | Conversation header |
| Issue | The state line is kept empty while it works or asks, so the name stands about ten points above the middle of the portrait beside a gap. It returns to “Ready” after each turn. |
| Evidence | `head-idle`, `head-working` at 1440 and 390, both themes: the name is at the same height in both, and the line under it is blank. |
| Authority | `editorial-restraint-amendment.md`; `craftsmanship-addendum.md`, alignment |
| User impact | The header looks unfinished for as long as it works. |
| Correction | Leave out “Ready” too, which tells him nothing the open box doesn’t, and centre the name on the portrait. Show a line only for something he needs to know, such as stopped or failed. Keep the words for screen readers, and the header’s height. |
| Acceptance criteria | Ready, working and asking all show the name in the same place, centred on the portrait. |
| Design system gap | No |

### UXR-20261224-message-box-16: One rule takes five lines, and looks different on Home

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | Permission, what always allowing covers |
| Issue | Under “Always allow npm test” come a heading, a bullet list of one, the rule, and a line on where it holds. The words are right. For the usual single rule they outweigh the question. The bullet shows in the conversation and not on Home, where the text is indented beside nothing. |
| Evidence | `permission-1440-fieldnotes`, `home2-perm-390`, `home-foot-perm-1440` |
| Authority | `editorial-restraint-amendment.md` |
| User impact | The small print is longer than what he is deciding. |
| Correction | For one rule, no heading and no list: “Any command that starts with npm test, for all Claude Code work in this Ship’s folder, until you remove it from .claude/settings.local.json there. Rule: Bash(npm test *)”. Keep the heading and list for several, with the same bullets everywhere. |
| Acceptance criteria | One rule reads as one paragraph, still whole at 390. Several look the same on Home and in the conversation. |
| Design system gap | No |

## Art direction within DC09

The work changes no artwork.

| Contract | Result and evidence | Consequence | Correction and retest |
|---|---|---|---|
| AD01 to AD08 | Not tested, art unchanged | None | None |

## Craftsmanship checks

This second look judged only what changed. The full table is in the first record.

| ID | Result | Screenshot | Viewport | Theme | Component | Finding | Correction |
|---|---|---|---|---|---|---|---|
| DC-A01 to DC-A11 | Not tested again | None | None | None | None | The first record stands, with 15 for the header | None |

## Shared component assessment

- Reused: the box's own buttons, menus and tips.
- Missing shared components: none.
- Bespoke where a shared one exists: none seen.

## Words and composition

- Product terminology: right. “Claude Code” is named where its own settings decide.
- Editorial quality: findings 13 and 16.
- Visual composition: finding 15.
- Interaction quality: finding 14.
- Editorial pass: the input doesn't show one.
- First mate communication: a request says what it wants and what each answer allows.

## Design decisions

- Existing approved requirements applied: none new.
- Proposed refinements (not approved until the owner says so): none.
- New decisions needing the owner's approval: none.

## Validation coverage

| Area | Checked | How | Not checked, and why |
|---|---|---|---|
| Themes | Both | My pictures and the author's | |
| Widths | 1440 and 390 | Hidden Chromium on a stage I built from `d88a9b68` | |
| Interaction states | Question, permission, plan, several rules, working, waiting, held, withdrawn, stopped, refused | `composer-press.cjs`: 316 of 316 passed, run by me; my own presses in `a`, `e`, `f` and `g.cjs` | The box beside a Voyage |
| Assembled composition and long content | Conversation and Home | Pictures | Home's own “Available” while First mate works or asks: it comes from the crew list, which the stage doesn't update |
| Visible copy | Every request, tip and list above | Pictures and text read from the page | |
| Contrast | No | | The author's check covers sizes and names, not contrast |
| Keyboard and focus | Escape, Return, numbers, Tab order, folding | My presses | |
| Names and roles | Buttons and choices | Read from the page | |
| Screen reader | No | | Unverified. The owner hasn't checked it with VoiceOver |
| Text scaling | No | | Unavailable: not honoured yet |
| Reduce Motion | No | | Nothing here moves differently since the first record |

“What First mate may do” was left aside, as asked. A real Claude Code session wasn't used: the rules and their places come from the author's reading of 2.1.351.

## Engineering handoff

1. Land the box.
2. Fix 13 next, with or right after it. It is one place, `toolLine`.
3. Take 14, 15 and 16 as refinements.

## Independence

A subagent with its own worktree and its own build. It saw the code, the checks and the dispatch message, not the author's reasoning.

## Resolution

Filled in by the owning Job.
