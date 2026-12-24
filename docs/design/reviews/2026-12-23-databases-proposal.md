# UX review: databases and recipes, proposal

| | |
|---|---|
| Date | 2026-12-23 |
| Stage | `proposal` |
| Owning Job | design/databases |
| Build | `docs/design/databases` at 11a26071 |
| Reviewer | `ux-reviewer` subagent |
| Input | The coordinator's message, the proposal's README and its clickable prototype on invented data |

## Summary

Where data is live this is better than Notion: a value shows where it came from, when, and what it was before, a row holds still under his hand, and a source that can't be reached says so with its age. A requirement can't be called met over a failing check. Two things aren't ready. The proposal doesn't say what live reading needs, and a recipe doesn't tell him what Rebuild will do or give his words back.

## Verdict

Changes required at 11a26071. Approved at 619615b4 (see Resolution)

## Findings

### UXR-20261223-databases-1: Live fields: the proposal promises reading that nothing does today

| | |
|---|---|
| Kind | Compliance |
| Severity | Blocking |
| Surface | Live fields |
| Issue | The README has the Engine read GitHub every 30 seconds on screen and every 5 minutes otherwise, and run a flags program every ten minutes. It lists only two things as missing, both about Ship rules. It doesn't say that this needs regular reading with nobody at the keyboard, access to GitHub, and leave to run programs. The adapting-Voyages proposal says the Engine has no timer today and that nothing is read while no crew session runs. |
| Evidence | README, Live fields, Missing today, Questions; the adapting-Voyages README, After release |
| Authority | AGENTS.md, Decide or escalate (a new credential, permission or network use needs the owner); product decisions, a live field shows its real source |
| User impact | He would approve live tables without knowing what he is agreeing to, and two proposals tell him different things. |
| Correction | Say what doesn't exist: regular reading, the GitHub access and whose it is, and running programs. Add them to the questions, with what the table shows while nothing is reading. Agree one answer with the adapting-Voyages proposal. |
| Acceptance criteria | Both READMEs say the same about when anything is read, and each new permission is a question he can answer. |
| Design system gap | No |

### UXR-20261223-databases-2: Recipe: he can't tell what Rebuild will do before he presses it

| | |
|---|---|
| Kind | Quality |
| Severity | Major |
| Surface | Recipe |
| Issue | Beside the button it says only whether the facts changed. That his own words are safe, that he will be shown both, and that a database keeps what he filled in are in the README, or appear afterwards. Steps such as "Write two sentences" need an agent, but nothing says who does them, how long it takes or that it uses his Claude session. In the prototype it takes two seconds. A rebuilt table says "The words already matched." |
| Evidence | Below Deck, Recipe, for a text block and for Requirements, before and after Rebuild |
| Authority | Product decisions, recipes; docs/design/principles.md |
| User impact | He hesitates over a button that sounds as if it wipes his Page. |
| Correction | One line under the button for each case, such as "First mate writes this again from today's facts. Your own words stay." and, for a table, "Reads the live fields again. Need, Note and your Pages stay." Say in the README who runs the steps. |
| Acceptance criteria | Before pressing, he can say what will change, what won't and who does it, for text and for a table. |
| Design system gap | No |

### UXR-20261223-databases-3: Recipe: "Use the rebuilt one" throws his words away with no way back

| | |
|---|---|
| Kind | Quality |
| Severity | Major |
| Surface | Recipe |
| Issue | Pressing it replaced his line at once. No Undo was offered, and Command-Z right after did nothing. The panel still said "Your own words were left as they are." and the Page marked his own press "Changed elsewhere". |
| Evidence | What is in the way: Rebuild, then Use the rebuilt one, then Command-Z |
| Authority | Product decisions, rebuilding never replaces words the owner wrote without showing him both; AGENTS.md, nothing is lost silently |
| User impact | One press loses a sentence he wrote, while the screen says it was kept. |
| Correction | Offer Undo, as an ordinary rebuild does. Say "The rebuilt one is on the Page." Don't mark his own press as someone else's. |
| Acceptance criteria | After choosing the rebuilt one, one press brings his words back, and no line on screen is untrue. |
| Design system gap | No |

### UXR-20261223-databases-4: Recipe: the two versions can be about different things

| | |
|---|---|
| Kind | Quality |
| Severity | Major |
| Surface | Recipe |
| Issue | "Yours" was about the oldest iPad, and "Rebuilt" was about sunlight. They were paired because both are the second line. Keeping his loses the new fact, and taking the new one loses his note. |
| Evidence | The same Rebuild after two requirements changed |
| Authority | Product decisions, recipes |
| User impact | He is asked to choose between two lines that don't compete. |
| Correction | Match lines by the row they came from. Where his line has no match, keep it and add the new one. Offer "Keep both". |
| Acceptance criteria | A rebuilt line about another requirement never asks him to give up his. |
| Design system gap | No |

### UXR-20261223-databases-5: Table at 390 and beside Below Deck: fields vanish without a sign

| | |
|---|---|
| Kind | Quality |
| Severity | Major |
| Surface | Table at 390 and beside Below Deck |
| Issue | The name stays put while the rest scrolls, which is right. But nothing shows that there is more: beside Below Deck at 1440, Need is off the edge and Latest evidence is cut mid-word. At 1024 "Should" is cut to "Shou". At 390 only Status shows, also cut. View names break into "A / ll" and "By / statu / s". On a Voyage at 390 the whole page slides sideways, 888 wide in 390, so Needs you goes off screen. At 1024 Below Deck covers most of the table it rebuilds. |
| Evidence | Requirements and Harbor charts at 1440 with Below Deck, 1024 and 390, both themes, with five and seven fields |
| Authority | DC-A05; UX review rubric, narrow widths |
| User impact | He doesn't know that Need or Note exist, and on a Voyage he loses the question that needs him. |
| Correction | Fade the edge where more fields wait. Put views in one menu at 390. Keep the sideways scroll inside the block on a Voyage, as it is on a Page. At 390 show each row as its name with the two first fields under it. |
| Acceptance criteria | At 390 no word breaks inside itself, the page itself never scrolls sideways, and a cut edge always shows there is more. |
| Design system gap | No |

### UXR-20261223-databases-6: What he may type in: the first column gives no sign, and one of them shouldn't be typed over

| | |
|---|---|
| Kind | Quality |
| Severity | Major |
| Surface | What he may type in |
| Issue | Live fields carry a signal sign, and typing on one says why it can't be written. That works. But a pull request's name has no sign and refuses typing. A requirement's name also has none and accepts it, even when the row comes from a recorded decision, so the table can then say something else than the decision does. |
| Evidence | Typed on each field of a pull request and on "Tiles are kept for thirty days", which came from a decision of 18 December |
| Authority | Product decisions, quiz answers become Ship decisions; docs/design/principles.md |
| User impact | He learns the rule and then meets a column that breaks it. A decision can be reworded without anyone deciding. |
| Correction | Put the signal sign on a name that comes from a source. For a row made from a decision, open the decision to change it. Names he added stay his. |
| Acceptance criteria | Every field that refuses typing shows the sign first, and a recorded decision can't be changed from a table. |
| Design system gap | No |

### UXR-20261223-databases-7: Words and small gaps

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | Words and small gaps |
| Issue | "Each row names the requirement it is for" stands over a view that doesn't show it. "Newer facts" doesn't say newer than what, and beside Below Deck it shrinks to a sign with no words. A new database doesn't put the cursor in its name. After Escape closes Below Deck the keyboard is left on nothing. |
| Evidence | Work under review; slash, New database; Below Deck closed by key |
| Authority | Editorial restraint amendment; DC-A10 |
| User impact | Small stumbles in something he will use every day. |
| Correction | Show Requirement in the first view. Say "Out of date" or "The facts changed". Start in the name. Return the keyboard to what opened Below Deck. |
| Acceptance criteria | Each is gone in the next prototype. |
| Design system gap | No |

## Art direction within DC09

No new artwork. AD01 to AD08 were not tested.

| Contract | Result and evidence | Consequence | Correction and retest |
|---|---|---|---|
| AD01 to AD08 | Not tested: no new artwork | None | None |

## Craftsmanship checks

Pictures were taken from the prototype in a hidden browser at 1440 by 800, 1024 by 800 and 390 by 844, in Midnight and Fieldnotes. They are not kept in the repository.

| ID | Result | Screenshot | Viewport | Theme | Component | Finding | Correction |
|---|---|---|---|---|---|---|---|
| DC-A01 | Pass | Table, board, row Page | All | Both | Labels, counts | None | None |
| DC-A02 | Pass | Sidebar and toolbar | 1440 | Both | Rows | None | None |
| DC-A03 | Not tested | | | | | | |
| DC-A05 | Fail | Table | 1440 with Below Deck, 1024, 390 | Both | Fields, view names | 5 | Show there is more |
| DC-A06 | Pass | Page, Voyage | 1440 | Both | Order | None | None |
| DC-A10 | Fail | Below Deck closed by key | 1440 | Midnight | Focus | 7 | Return it |
| DC-A04 | Not tested | | | | | | |
| DC-A07 | Not tested | | | | | | |
| DC-A08 | Not tested | | | | | | |
| DC-A09 | Not tested | | | | | | |
| DC-A11 | This review | | | | | | |

Corrected 2026-12-24. DC-A03 held a pass for live fields, but it checks the status of crew. No finding's severity and no verdict changed.

## Shared component assessment

- Reused: the Page editor, Below Deck, menus, the notice with Undo, status glyphs, movable blocks.
- Missing shared components: an edge that shows more fields (finding 5).
- Bespoke where a shared one exists: None.

## Words and composition

- Product terminology: no wrong terms.
- Editorial quality: plain and short. Findings 2 and 7.
- Visual composition: the table is calm and readable at 1440. Finding 5 elsewhere.
- Interaction quality: typing, arrows, Return and Escape in the table work. Findings 3 and 4.
- Editorial pass: the input doesn't say one was made.
- First mate communication: not judged; the sentences are invented.

## Design decisions

- Existing approved requirements applied: the owner's words and the working rules in product decisions, 23 December 2026.
- Proposed refinements (not approved until the owner says so): None.
- New decisions needing the owner's approval: GitHub access, running programs and regular reading (finding 1). The README's three questions stand; its recommendations are sound.

## Validation coverage

| Area | Checked | How | Not checked, and why |
|---|---|---|---|
| Themes | Both | The prototype's own switch | |
| Widths | 1440, 1024, 390 | Fresh page at each | |
| Interaction states | Live, refused typing, source away, changing, new row, new database, rebuild with and without his changes | Pressed each | Dragging cards; two people changing one row |
| Assembled composition and long content | Table with seven fields, beside Below Deck, on a Voyage | | A long table; many views |
| Visible copy | Every screen reached | Read as text and in pictures | |
| Contrast | No | | Not measured. Values dim when a source is away |
| Keyboard and focus | Cells, menus, new row, rename, Below Deck | Arrows were read in the builder's script, not pressed; Return, Escape and typing were pressed | |
| Names and roles | Partly | Labels read at focus | |
| Screen reader | No | | Unverified unless the owner checked it with VoiceOver |
| Text scaling | No | | Unavailable: not honoured yet |
| Reduce Motion | Yes | Browser setting on while values changed: no animation ran and nothing was lost | |

The prototype shows invented data and calls nothing, so timing, limits and anything behind the screen are the README's claims, not checked here.

## Engineering handoff

1. Say what live reading needs, and agree it with the other proposal (1).
2. Make Rebuild say what it will do, and never lose his words (2, 3, 4).
3. Make the table hold up beside Below Deck and in a narrow window (5).
4. Mark every name that comes from a source (6), then the small ones (7).

## Independence

A subagent of the coordinating session, with its own context. It pressed the prototype itself. It read the README, the block's code and the builder's test script, and ran none of the builder's scripts.

## Resolution

Rechecked at 619615b4 on 23 December 2026, on a clean copy, at 1440 and 390.

| Finding | Result |
|---|---|
| 1 | Resolved. The README says what reads nothing today, what has to be built and what needs his yes, and points to the same limit in the adapting-Voyages proposal |
| 2 | Resolved. Under Rebuild it says who writes, in whose session, and what stays |
| 3 | Resolved, by the builder's check: the rebuilt one is said to be on the Page, and Undo brings his words back |
| 4 | Resolved, by the builder's check: versions are about one requirement, a new line is added, and he can keep both |
| 5 | Resolved. At 390 each row is its name with two fields under it, and views are one menu. Beside Below Deck the edge says "1 more field" |
| 6 | Resolved. Names from a source carry the sign |
| 7 | Resolved, by the builder's check for the keyboard returning to what opened Below Deck. Requirement shows in the first view on a Voyage |

Nothing moved under the pointer: 58 controls on pull requests and 68 on requirements held still, and no row moved in 12 and 15 seconds of live changes. The builder's `check.cjs` was run on the copy: 93 checks held and none failed.

Tasks, new at this commit, have [their own record](2026-12-23-database-tasks-proposal.md).
