# UX review: the pull request view, proposal

| | |
|---|---|
| Date | 2026-12-23 |
| Stage | `proposal` |
| Owning Job | design/pull-requests |
| Build | `docs/design/pull-requests` at a80d83d8 |
| Reviewer | `ux-reviewer` subagent |
| Input | The coordinator's message, the proposal's README and its clickable prototype on invented data |

## Summary

In the plan he can see within seconds which one is next and what blocks the rest, and the view gives one answer with its reasons under it. A failed deploy and a condition nobody can read are handled well: neither is ever counted as met, and the view admits that GitHub would allow a merge Marlotte would hold. What is missing is who can move it, which the plan leaves out and the table sometimes gets wrong.

## Verdict

Changes required

## Findings

### UXR-20261223-pull-requests-1: Plan: a blocked pull request doesn't say who can move it

| | |
|---|---|
| Kind | Quality |
| Severity | Major |
| Surface | Plan |
| Issue | The rows give the first reason and "and 2 more". #217 waits only for an approval he can give, and the plan says "Waits for an approval on GitHub". The view and the database both name the person. |
| Evidence | Plan at moments 1, 3, 5 and 7, 1440 and 390 |
| Authority | The owner's question, how the plan shows conditions; docs/design/pull-requests README, one list with the same look everywhere |
| User impact | He can tell what goes next and what blocks it in seconds, but not whether it is his to move. |
| Correction | End the reason with the person: "Waits for your approval", "Rosa has to approve the new commit", "Engineer has the failed deploy". Put a condition that is his first. |
| Acceptance criteria | On every blocked row in the plan he can say who moves it without opening anything. |
| Design system gap | No |

### UXR-20261223-pull-requests-2: Database: "You, by merging #216" when he can't merge it

| | |
|---|---|
| Kind | Quality |
| Severity | Major |
| Surface | Database |
| Issue | #218 names him as the one who moves it, while #216 itself waits for Rosa and the Inspector. The same happens at moment 1 for #218 behind #216. |
| Evidence | Work under review, moments 1 and 5 |
| Authority | AGENTS.md, show the true state |
| User impact | The one column that says what is his sends him to something he can't do. |
| Correction | Follow the chain: "Rosa, then you", or "Nobody yet: #216 comes first". Name him only when he can act now. |
| Acceptance criteria | Every row that says You can be moved by him at that moment. |
| Design system gap | No |

### UXR-20261223-pull-requests-3: Approval for an older commit: only the view says it

| | |
|---|---|
| Kind | Quality |
| Severity | Major |
| Surface | Approval for an older commit |
| Issue | In the plan and the database an approval that was set aside looks the same as one nobody gave. The view is right: "Rosa Lind approved the commit before". |
| Evidence | Moment 5, plan, database and view of #216 |
| Authority | README, the approval stays in the list, marked as for the commit before |
| User impact | He remembers that Rosa approved, and the plan seems wrong. |
| Correction | "Rosa approved the commit before" as the reason in the plan and the table. |
| Acceptance criteria | At moment 5 all three places say the approval was for the earlier commit. |
| Design system gap | No |

### UXR-20261223-pull-requests-4: A failed check that isn't required: nothing explains it

| | |
|---|---|
| Kind | Quality |
| Severity | Major |
| Surface | A failed check that isn't required |
| Issue | #217 says "3 things are met" and the table says "3 of 3", while its tab says "1 failed" in red. "Not required" appears only inside the tab. |
| Evidence | #217, view, Checks and database, moment 1 |
| Authority | DC-A09; AGENTS.md, show the true state |
| User impact | Two places say all is well and one says it failed. |
| Correction | Count every check in the table, "3 of 4", and add one line under the answer: "Reading level failed. GitHub doesn't require it." |
| Acceptance criteria | The table, the answer and the tab agree about #217. |
| Design system gap | No |

### UXR-20261223-pull-requests-5: The word Next on a pull request that can't go

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | The word Next on a pull request that can't go |
| Issue | Next sits beside Stopped, Waiting and Can't tell. It means the order, and reads as something to do. |
| Evidence | Plan, moments 3, 5 and 7 |
| Authority | docs/design/editorial-restraint-amendment.md |
| User impact | He may try to merge the one that is stopped. |
| Correction | Show Next only when it is ready. The order is already clear from the line that joins the rows. |
| Acceptance criteria | Next never appears beside a state that can't merge. |
| Design system gap | No |

### UXR-20261223-pull-requests-6: View: a few lines too many at the top

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | View |
| Issue | "Wait for something else" and "Merging it clears one of the 3 things #218 waits for" each take a row, even when it is stopped. The reason is said in the answer and again in the first row. "Your notes" is a Page and "Your review" holds the notes. At 390 the answer wraps in half the width beside Open on GitHub. |
| Evidence | #216 at moments 3 and 5, #218 at 390 |
| Authority | Editorial restraint amendment; DC-A06 |
| User impact | The answer is clear, but the changes start below the fold. |
| Correction | Show what merging releases only when it can merge. Put Wait for something else in a menu. Call the Page "Page". At 390 put the button under the answer. |
| Acceptance criteria | At 1440 a stopped pull request shows its first changed line without scrolling, and at 390 the answer uses the full width. |
| Design system gap | No |

### UXR-20261223-pull-requests-7: Keyboard: keeping a note loses the place

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | Keyboard |
| Issue | Command-Return keeps the note and drops focus to the page. Choosing lines, asking First mate and Back all keep it. |
| Evidence | #216, moment 4 |
| Authority | DC-A10 |
| User impact | He starts from the top after each note. |
| Correction | Return focus to the line the note is on. |
| Acceptance criteria | After Command-Return, Tab goes on from the same line. |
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
| DC-A05 | Not tested | | | | | | |
| DC-A06 | Fail | View | 1440 | Both | Order | 6 | Fewer rows |
| DC-A10 | Fail | Keeping a note | 1440 | Midnight | Focus | 7 | Back to the line |
| DC-A01 | Not tested | | | | | | |
| DC-A02 | Not tested | | | | | | |
| DC-A04 | Not tested | | | | | | |
| DC-A07 | Not tested | | | | | | |
| DC-A08 | Not tested | | | | | | |
| DC-A09 | Fail | #217 | 1440 | Midnight | Checks | 4 | Agree |
| DC-A11 | This review | | | | | | |

Corrected 2026-12-24. DC-A03 held counts of checks, but it checks the status of crew. Two places that disagree are DC-A09. DC-A05 failed for an answer that wraps in half the width. It checks for text that is cut off, and none was. Finding 6 stands under DC-A06. Findings 4 and 6 cited a wrong check as authority, now corrected. No finding's severity and no verdict changed.

## Shared component assessment

- Reused: the database block, plan steps, status marks, menus.
- Missing shared components: None.
- Bespoke where a shared one exists: None.

## Words and composition

- Product terminology: no wrong terms.
- Editorial quality: "Merge on GitHub" and "Copy and open on GitHub" are honest. The first goes to GitHub and changes nothing here, and the second says Marlotte sends nothing itself. The builder's strip only describes the jump, so the jump itself wasn't seen.
- Visual composition: calm. Finding 6.
- Interaction quality: nothing moved or flickered on hover in the view, the plan or the table. Back returns to the same row. Finding 7.
- Editorial pass: the input doesn't say one was made.
- First mate communication: the invented messages lead with the outcome.

## Design decisions

- Existing approved requirements applied: the owner's words and the working rules in product decisions, 23 December 2026.
- Proposed refinements (not approved until the owner says so): None.
- New decisions needing the owner's approval: The README's three questions stand.

## Validation coverage

| Area | Checked | How | Not checked, and why |
|---|---|---|---|
| Themes | Both | The prototype's own setting | |
| Widths | 1440 and 390 by 800 | Fresh page at each | Between them |
| Interaction states | Moments 1 to 8 in the plan; the view at 1, 2, 3, 4 with GitHub cut off, 5 and 7; the later version that can write was not used | Pressed each | Adding a condition was opened, not completed |
| Assembled composition and long content | The whole Voyage or Page, scrolled | | Very long content |
| Visible copy | Every screen reached | Read as text and in pictures | |
| Contrast | No | | Not measured |
| Keyboard and focus | View, lines, asking, notes, Back | Tab, arrows, Shift, Return, Command-Return | |
| Hover | Every visible control on the surface | Read every element's box before and during, and counted redraws | |
| Names and roles | Partly | Labels read at focus | |
| Screen reader | No | | Unverified unless the owner checked it with VoiceOver |
| Text scaling | No | | Unavailable: not honoured yet |
| Reduce Motion | No | | Not tried with the setting on |

The prototype shows invented data and calls nothing, so timing, limits and anything behind the screen are the README's claims, not checked here.

## Engineering handoff

1. Name who moves it, in the plan and truthfully in the table (1, 2).
2. Say the older approval everywhere (3).
3. Make the checks agree (4).
4. The rest (5, 6, 7).

The designer's later commit adds private notes in the Engine and a pull request that waits only for him under Needs you. At a80d83d8 the Voyage says nothing needs him while #214 is ready. That is listed as not done in the README, so it isn't a finding, and it needs a look when it lands.

## Independence

A subagent of the coordinating session, with its own context. It pressed the prototype itself. The branch had uncommitted work, so the findings were confirmed on a copy of a80d83d8. The pictures at 390, the cut-off GitHub view and moments 1 to 8 in the plan were taken from the branch folder just before that and may include some of that work. The coordinator asked for this in one run with two other proposals. All three records are on `review/role-setup-ux`, so the findings table has one new edit instead of three.

## Resolution

