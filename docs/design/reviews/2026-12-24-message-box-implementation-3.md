# UX review: the message box, third implementation review

| | |
|---|---|
| Date | 2026-12-24 |
| Stage | `implementation` |
| Owning Job | The message box build |
| Build | `desktop/composer-next`, `683ba2dd` |
| Reviewer | `ux-reviewer` subagent |
| Input | The dispatch message, and the review of `d88a9b68` |

## Summary

Can land. Met for the first time, this is a quiet box: a place to write, the model by its own name, what First mate does without asking, and Send. Choosing a model takes one press, with real names and one line on each. A refused command no longer says it ran. A 500-line command keeps its answers in reach everywhere.

## Verdict

Approved with nonblocking refinements

Two Minor findings and a Suggestion.

## The four from the last review

| Finding | Result | How it was checked |
|---|---|---|
| 13, a refused command reads “Ran” (Major) | Fixed | “Wanted to run rm -rf build”, “Wanted to edit src/a.ts” and the same for writing, opening, making a Page and reading, refused or no longer needed, without line counts |
| 14, typing across a withdrawal | Fixed | “Use ”, withdrawn, “UTC”, Return: the box holds “Use UTC”, the keyboard is there, nothing was sent. On Home and in the conversation, both themes and widths |
| 15, the name sits high | Fixed | “Ready” is gone, and the name is centred on the portrait at rest and at work |
| 16, one rule takes five lines | Fixed | One paragraph for one rule, a list for several, with the same bullets on Home |

Also asked: Home's line changes to “Turn in progress” and “Waiting on you”. The tall request on Home at 390 is fixed when the conversation is open there, and not when it is closed (17).

## A 500-line command

| | 1440 | 390 |
|---|---|---|
| Starts at its first line | Yes | Yes |
| Allow once, Always allow, Deny and Stop in view | Yes | Yes |
| Scrolls in its own space, page no wider | Yes | Yes |
| Deny by Tab | Yes | Yes |

## Findings

### UXR-20261224-message-box-17: A tall request still covers First mate on Home when the conversation is closed there

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | Home, message box at the foot |
| Issue | With the conversation open on Home nothing is covered. With it closed, which is how Home starts, a ten-line command at 390 covers the portrait and “First mate, Waiting on you”. The box also runs up to 69 points past the bottom of the window until he scrolls, so the model row is out of sight. At 1440 it happens only when the rule under the buttons is long too. The question and Allow, Deny and Stop are always in view. |
| Evidence | `hm-ten-untouched-390`, `hm-500-untouched-390`, `long-first-home-1440`. At 390 the box is at 302 to 913 of 844. `683ba2dd` changes the open view only, and its check opens the conversation first |
| Authority | `craftsmanship-addendum.md`, DC03; the author’s own check, “covers nothing on Home” |
| User impact | He sees a request, but not who is asking, and part of the box is cut off. |
| Correction | Give the closed box the same limit: no taller than the space under First mate’s line, with the command taking the loss. Or open the conversation there when a request is taller than that. |
| Acceptance criteria | At 390 and 1440, with the conversation closed, a 10-line and a 500-line command leave First mate’s line clear and the whole box in the window. |
| Design system gap | No |

### UXR-20261224-message-box-18: A long command is printed twice, and its length isn’t said

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | Permission, a command of its own |
| Issue | When always allowing covers just that command, all of it is printed again under the buttons, in smaller type and a scrolling space of its own. Neither copy says that there are 500 lines. About 12 show at 1440 and 4 long ones at 390. |
| Evidence | `long-first-conversation`, both widths |
| Authority | `editorial-restraint-amendment.md`; UXR-20261224-message-box-16 |
| User impact | The second copy fills a fifth of the box and tells him nothing. He can allow 500 lines having seen 12, without knowing. |
| Correction | When the rule is the command shown, write “Exactly this command, for all Claude Code work in this Ship’s folder, until …”. Beside the description of a command that doesn’t fit, write “500 lines”. |
| Acceptance criteria | A command appears once. One that is cut says how many lines it has. |
| Design system gap | No |

### UXR-20261224-message-box-19: One state has three names on Home

| | |
|---|---|
| Kind | Quality |
| Severity | Suggestion |
| Surface | Home while First mate works |
| Issue | First mate’s line says “Turn in progress”, the sidebar says “Working”, and the box says “Thinking”, all in view at once. |
| Evidence | `working-home`, both widths |
| Authority | `product-terminology.md`; `editorial-restraint-amendment.md` |
| User impact | “Turn” is the software’s word, not his. |
| Correction | Say “Working” on Home’s line, as the sidebar does. The box may keep saying what it is doing. |
| Acceptance criteria | Home and the sidebar use the same word. |
| Design system gap | No |

## Art direction within DC09

| Contract | Result and evidence | Consequence | Correction and retest |
|---|---|---|---|
| AD01 to AD08 | Not tested: no artwork changes | None | Finding 17 for the covered portrait |

## Craftsmanship checks

| ID | Result | Screenshot | Viewport | Theme | Component | Finding | Correction |
|---|---|---|---|---|---|---|---|
| DC-A01 to DC-A11 | Not tested one by one. The assembled box was judged as a whole | Not kept in the repository | 1440, 390 | Both | Message box | 17 | As there |

## Shared component assessment

- Reused: the app's buttons, menus and marks.
- Missing shared components: none.
- Bespoke where a shared one exists: none seen.

## Words and composition

- Product terminology: right, apart from the Suggestion.
- Editorial quality: plain. The rule under Always allow is now as short as it can truthfully be, apart from 18.
- Visual composition: good, at rest and at work.
- Interaction quality: good. A press meant for what stood there a moment before does nothing.
- First mate communication: not applicable.

## Design decisions

- Existing approved requirements applied: as in the first two reviews.
- Proposed refinements (not approved until the owner says so): finding 19.
- New decisions needing the owner's approval: None.

## Validation coverage

| Area | Checked | How | Not checked, and why |
|---|---|---|---|
| Themes and widths | Midnight and Fieldnotes at 1440 and 390, Home and the conversation | Pressed on my own build, with a stand-in First mate | A real Claude Code session, and the Mac app itself |
| Author's check | `composer-press.cjs`: 488 of 488 | Run by me | `cards-press.cjs` and the desktop tests |
| Menus, adding, waiting messages, plan, question | The author's check, run by me, and its pictures | | Not pressed again by hand |
| Contrast, largest text, screen reader | No | | Not tried, and unverified |

## Engineering handoff

Land it. 17 and 18 are small and can follow together.

## Independence

The same reviewer as for the first two reviews, with a new build from the commit.

## Resolution

Filled in by the owning Job.
