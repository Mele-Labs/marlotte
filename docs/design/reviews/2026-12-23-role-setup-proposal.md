# UX review: the role page and triggers, proposal

| | |
|---|---|
| Date | 2026-12-23 |
| Stage | `proposal` |
| Owning Job | design/role-setup |
| Build | `docs/design/role-setup` at 1342bd7b |
| Reviewer | `ux-reviewer` subagent |
| Input | The coordinator's message, the proposal's README and its clickable prototype on invented data |

## Summary

Making a crew member is a pleasure: a face at once, five briefs that work, and a trigger that reads as a sentence and changes where he presses. A new trigger says what it would have done last week before he turns it on. The weak part is what follows a held review. The Voyage says nothing needs him while work stands still, and a finding he disagrees with has no answer.

## Verdict

Changes required at 1342bd7b. Approved at 8eb592f6 (see Resolution)

## Findings

### UXR-20261223-role-setup-1: Voyage: it says "Nothing needs you" while a review that can't start holds the work

| | |
|---|---|
| Kind | Compliance |
| Severity | Blocking |
| Surface | Voyage |
| Issue | With Claude Code signed out, Inspector can't start and holds two steps and a pull request. Only the person can sign in or choose Go on without it. The Voyage still says "Nothing needs you in this Voyage." Home and the sidebar say nothing either. |
| Evidence | The strip's It can't start, then the Voyage, Home and sidebar, 1440 |
| Authority | AGENTS.md, show the true state; product decisions, triggers: a review that can't start is shown as waiting |
| User impact | The work stands still and the app says he isn't needed. He finds out only by scrolling the plan. |
| Correction | One line under Needs you, on Home and in the Voyage: "Inspector can't start: Claude Code is signed out. 2 steps and #218 wait." with Try again and Go on without it. The rows in the plan keep the state and drop the repeated reason. |
| Acceptance criteria | With a held review that can't start, Home, the Voyage and the sidebar all say he is needed, once for the cause and not once for each step. |
| Design system gap | No |

### UXR-20261223-role-setup-2: Review with findings: there is no way on, and nothing says who has it

| | |
|---|---|
| Kind | Quality |
| Severity | Major |
| Surface | Review with findings |
| Issue | After Inspector finds two things, the row says "The step waits for this" with Open the review and Why Inspector. "Engineer has both" is only inside the conversation. Go on without it is offered only when a review can't start, though the README's question 2 promises it always. |
| Evidence | The strip's It finds something; README, question 2; src/role.ts, line() |
| Authority | README; docs/contracts/first-mate-communication.md, the decision's shape |
| User impact | If he disagrees with a finding, the step is held with no answer he can give. |
| Correction | Say "Engineer is fixing both" on the row. Keep Go on without it in the row's menu in every holding state, recorded and undoable as it is now. |
| Acceptance criteria | From a found, running, queued or stuck review that holds, he can go on without it, and a found review names who has it. |
| Design system gap | No |

### UXR-20261223-role-setup-3: Role page at 390: the look pushes the name and brief off the first screen

| | |
|---|---|
| Kind | Quality |
| Severity | Major |
| Surface | Role page at 390 |
| Issue | The picture and nine rows come first. The name starts at 728 of 800 and the brief at 867. At 1440 the character is a pleasure and doesn't outweigh the brief, though nine rows of the same weight are more than a first look needs. |
| Evidence | Inspector, Set up, 390, both themes |
| Authority | DC-A06; the owner's words, the character creator mixed with the brief |
| User impact | In a narrow window a role looks like a dress-up page. |
| Correction | At 390: small portrait beside the name, then brief and triggers. Show Reroll and one Change the look at every width, with the rows behind it. A new crew member can open with them showing at 1440. |
| Acceptance criteria | At 390 the name, the brief's first lines and the portrait share the first screen. |
| Design system gap | No |

### UXR-20261223-role-setup-4: Keyboard: focus is lost at the presses that matter

| | |
|---|---|
| Kind | Quality |
| Severity | Major |
| Surface | Keyboard |
| Issue | Turn on, Go on without it, Undo, Try again, and the last Undo of a look each drop focus to the page or the whole Voyage. |
| Evidence | Pressed each by Return and read the focused element |
| Authority | DC-A10 |
| User impact | By keyboard he starts again from the top after every answer, just when Undo is offered. |
| Correction | Keep focus in the same row: on Undo after Go on without it, on the row after Try again, on the trigger's menu after Turn on, on Reroll when Undo runs out. |
| Acceptance criteria | After each press, the next Tab lands inside the same row. |
| Design system gap | No |

### UXR-20261223-role-setup-5: Role page: pointing at the brief draws the block handles across the character's face

| | |
|---|---|
| Kind | Quality |
| Severity | Major |
| Surface | Role page |
| Issue | The plus and the grip appear 180 pixels left of the text, over the portrait or the look rows, and follow the pointer from line to line. To reach them he crosses the gap. |
| Evidence | Pointer on the first line, the second bullet and the last line of Inspector's brief, 1440 |
| Authority | The owner's complaint about hovers in the databases prototype; product decisions, a hovered row must look refined |
| User impact | This is the flicker he already disliked. All 42 other controls held still and redrew nothing. |
| Correction | Place the handles in the gap directly left of the brief, or leave them out on a role page. |
| Acceptance criteria | Pointing anywhere in the brief draws nothing over the look. |
| Design system gap | No |

### UXR-20261223-role-setup-6: Plan: repeated links and sentences make several reviews hard to scan

| | |
|---|---|
| Kind | Quality |
| Severity | Major |
| Surface | Plan |
| Issue | Four reviews carry eight links. Each running row also spells out a commit, and one adds who did the work and that two triggers share a review. "Why Inspector" on step 2 opens UX Principal's page, because their trigger set it off. The two lines worth reading, who and whether it holds, are strong. |
| Evidence | The Voyage at its opening state, and Why Inspector on step 2 |
| Authority | docs/design/editorial-restraint-amendment.md; DC-A06 |
| User impact | With three reviewers on one step he reads links instead of states, and one link goes somewhere he didn't ask for. |
| Correction | Let the row itself open the review. Move the commit, the reason and the trigger into it. Drop Why from the plan. Keep buttons only where he must act. |
| Acceptance criteria | A step with three running reviews takes three lines with no links, and each line says who, what state and whether it holds. |
| Design system gap | No |

### UXR-20261223-role-setup-7: Role page: it reports reviews that never ran

| | |
|---|---|
| Kind | Compliance |
| Severity | Major |
| Surface | Role page |
| Issue | Turning on a new trigger that never ran changed "Together: 3 reviews last week" to 4. The trigger's own line rightly says "Would have run once". |
| Evidence | UX Principal, a new trigger on engine/api/, Turn on |
| Authority | AGENTS.md, never invent progress; product decisions, true state |
| User impact | The total is where he judges cost, and it counts something that didn't happen. |
| Correction | Say "Would come to about 4 reviews a week" when any trigger is new or changed, and keep "last week" for reviews that ran. |
| Acceptance criteria | No sentence in the past tense counts a trigger that wasn't on. |
| Design system gap | No |

### UXR-20261223-role-setup-8: What it may do at 390: the last choice is cut off

| | |
|---|---|
| Kind | Quality |
| Severity | Major |
| Surface | What it may do at 390 |
| Issue | The panel is wider than the window, so "No" is off the right edge for every row. Try again and Go on without it also break over two lines. |
| Evidence | Press May, 390, both themes; the plan at 390 |
| Authority | DC-A05 |
| User impact | He can't see or press No, the safest answer. |
| Correction | Put each permission's three choices under its name at 390, and let the actions wrap as whole buttons. |
| Acceptance criteria | At 390 every choice is inside the window and no button breaks inside itself. |
| Design system gap | No |

### UXR-20261223-role-setup-9: Last week's dots: too small to mean something at a glance

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | Last week's dots |
| Issue | Dots are 6 pixels and day letters 9. The number beside them is what he reads. "On" is plain text among pressable things, and turning off is hidden in the menu. |
| Evidence | Inspector, 1440 |
| Authority | Editorial restraint amendment |
| User impact | The dots look like decoration, and he hunts for Turn off. |
| Correction | Make dots 9 or 10 pixels and letters at least the size of the small text, or drop the letters. Make On pressable, opening Turn off. |
| Acceptance criteria | He can tell which days it ran without leaning in, and turn it off from the word On. |
| Design system gap | No |

## Art direction within DC09

The crew portraits are the ones already in the app, on a new quiet backdrop. They were judged by eye in both themes, not against a curated set of references.

| Contract | Result and evidence | Consequence | Correction and retest |
|---|---|---|---|
| AD01 to AD08 | Partly: the portrait is clear at page size and in the sidebar, and the backdrop follows the theme | None seen | None |

## Craftsmanship checks

Pictures were taken from the prototype in a hidden browser at 1440 by 800 and 390 by 800, in Midnight and Fieldnotes. They are not kept in the repository.

| ID | Result | Screenshot | Viewport | Theme | Component | Finding | Correction |
|---|---|---|---|---|---|---|---|
| DC-A03 | Fail | Voyage, Home | 1440 | Both | Needs you | 1 | Say he is needed |
| DC-A05 | Fail | May panel, plan actions | 390 | Both | Choices | 8 | Fit the window |
| DC-A06 | Fail | Role page, plan | 390, 1440 | Both | Order, links | 3, 6 | Brief first, fewer links |
| DC-A10 | Fail | Turn on, Go on without it, Undo | 1440 | Midnight | Focus | 4 | Keep it in the row |
| DC-A01 | Not tested | | | | | | |
| DC-A02 | Not tested | | | | | | |
| DC-A04 | Not tested | | | | | | |
| DC-A07 | Not tested | | | | | | |
| DC-A08 | Not tested | | | | | | |
| DC-A09 | Not tested | | | | | | |
| DC-A11 | This review | | | | | | |

## Shared component assessment

- Reused: the Page editor, crew portraits, menus, status marks, plan steps.
- Missing shared components: None.
- Bespoke where a shared one exists: None.

## Words and composition

- Product terminology: no wrong terms.
- Editorial quality: the trigger sentence is excellent. Findings 6 and 7.
- Visual composition: strong at 1440. Finding 3 at 390.
- Interaction quality: findings 4 and 5.
- Editorial pass: the input doesn't say one was made.
- First mate communication: not judged; the sentences are invented.

## Design decisions

- Existing approved requirements applied: the owner's words and the working rules in product decisions, 23 December 2026.
- Proposed refinements (not approved until the owner says so): None.
- New decisions needing the owner's approval: The README's three questions stand. Its recommendation on question 2 is right and the prototype doesn't do it yet (finding 2).

## Validation coverage

| Area | Checked | How | Not checked, and why |
|---|---|---|---|
| Themes | Both | The prototype's own setting | |
| Widths | 1440 and 390 by 800 | Fresh page at each | Between them |
| Interaction states | New crew member, starter briefs, own words, every trigger part, search for files, running, changed, found, passed, can't start, gone without, undone | Pressed each | Removing a trigger; choosing another reviewer isn't drawn |
| Assembled composition and long content | The whole Voyage or Page, scrolled | | Very long content |
| Visible copy | Every screen reached | Read as text and in pictures | |
| Contrast | No | | Not measured |
| Keyboard and focus | Creation, trigger editing, answers in the plan | Tab, Return, arrows, Escape. Tab indents inside the brief and Escape leaves it, as in Pages | |
| Hover | Every visible control on the surface | Read every element's box before and during, and counted redraws | |
| Names and roles | Partly | Labels read at focus | |
| Screen reader | No | | Unverified unless the owner checked it with VoiceOver |
| Text scaling | No | | Unavailable: not honoured yet |
| Reduce Motion | Partly | The New crew member page opened with the browser setting on | Working marks with it on |

The prototype shows invented data and calls nothing, so timing, limits and anything behind the screen are the README's claims, not checked here.

## Engineering handoff

1. Say he is needed when a held review can't start (1).
2. Give every held review a way on (2).
3. Put the brief first at 390 and tuck the look away (3).
4. Focus, handles and the lighter plan row (4, 5, 6).
5. The rest (7, 8, 9).

## Independence

A subagent of the coordinating session, with its own context. It pressed the prototype itself. It read the README, the prototype's source and the builder's script, and ran none of the builder's scripts. The coordinator asked for this in one run with two other proposals. All three records are on `review/role-setup-ux`, so the findings table has one new edit instead of three.

## Resolution

Rechecked at 8eb592f6 on 23 December 2026, on a clean copy, at 1440 and 390, by pointer and keyboard. Fieldnotes was checked at 390.

| Finding | Result |
|---|---|
| 1 | Resolved. Home and the Voyage say "Inspector can't start: Claude Code is signed out. 2 steps and #218 wait." once, with Try again and Go on without it. The sidebar marks the Voyage. Going on without it covers all three, and one Undo brings them back |
| 2 | Resolved. "Engineer is fixing both." is on the row, and Go on without it is in the menu of a running review too, saying what it does |
| 3 | Resolved. At 390 the portrait sits beside the name, and the brief starts at 379 of 800. The look is behind Change the look |
| 4 | Resolved for Turn on, Go on without it, Undo and Try again. The last Undo of a look wasn't pressed again |
| 5 | Resolved. The handles sit between the character and the brief |
| 6 | Resolved. Each review is one line that opens it, and Why is gone |
| 7 | Resolved. "Would come to about 11 reviews a week" |
| 8 | Resolved. Three choices under each name, all inside the window |
| 9 | Resolved. Dots are 9 pixels, letters 12, and On can be pressed |
