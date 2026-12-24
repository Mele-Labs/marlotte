# UX review: decisions, proposal

| | |
|---|---|
| Date | 2026-12-23 |
| Stage | `proposal` |
| Owning Job | design/decisions |
| Build | `design/decisions` at c806428b, on a clean copy |
| Reviewer | `ux-reviewer` subagent |
| Input | The coordinator's message, the proposal's README and its clickable prototype on invented data |

## Summary

The part the owner sent back is now the best part: each decision says at once whether it is kept and how that is known. The answer is honest on the decision's own page. It isn't yet honest on the Voyage, and "Kept" can claim more than its check.

## Verdict

Changes required at c806428b. Approved at 35b2e41c (see Resolution)

## Findings

### UXR-20261223-decisions-1: Voyage plan: a crew member's report is shown as "Kept"

| | |
|---|---|
| Kind | Compliance |
| Severity | Major |
| Surface | Voyage plan |
| Issue | Step 1 is Reported done and says "Kept 1 decision". Its menu is headed "Kept", with "Inspector said it's kept" in small print. The decision itself says "Not checked since 3 Dec". Beside the plan, the Voyage's Decisions block says nothing for decisions that are proven, only reported, or out of date, so all three look alike. "Broken" is there in small grey words. |
| Evidence | Harbor charts, step 1 and the Decisions block, 1440, both themes; the same decision's own page |
| Authority | `docs/design/principles.md`, true state; the README's own table, where "Kept" needs a result Marlotte read |
| User impact | The one place he watches while work goes on tells him a report is proof. |
| Correction | On the step: "Inspector said 1 decision is kept", or "Followed 1 decision" when nobody checked. In the block, give every decision the mark and short words the list has. |
| Acceptance criteria | "Kept" and the whole tick appear only where Marlotte read a passing result, on every surface, and the block and the list agree. |
| Design system gap | No |

### UXR-20261223-decisions-2: Kept: the word covers more than its check does

| | |
|---|---|
| Kind | Quality |
| Severity | Major |
| Surface | Kept |
| Issue | "We don't track anybody. If it crashes, ask before sending anything." says Kept because one test found no tracking code. Nothing checks the second sentence. With one check its name isn't shown, so he can't see the gap. "Big enough for a glove." says Kept from pull request 217, while 211 and 216 also use it and have no result. 217 isn't merged. |
| Evidence | Both decisions, 1440; `data.js` for the hidden rule, "No tracking code in the app" |
| Authority | `docs/design/principles.md`, true state; the README's own table, where "Kept" needs a result Marlotte read |
| User impact | Kept reads as settled, so he stops looking at the part nobody checks. |
| Correction | Always list what checks it by name, even one. Say where: "Kept in pull request 217", as Broken already does, and name work that has no result yet. Let him press "This doesn't cover all of it", which changes the answer to "Partly checked". |
| Acceptance criteria | From the first screen he can say which check passed, where, and what it leaves out. |
| Design system gap | No |

### UXR-20261223-decisions-3: Two that disagree: "This one holds" ends the other decision and doesn't say so

| | |
|---|---|
| Kind | Quality |
| Severity | Major |
| Surface | Two that disagree |
| Issue | Choosing the tide times replaces all of "Only on Wi-Fi. Never use mobile data", so charts could download on mobile data too. The next screen is titled with the losing decision and says "Work will follow this instead". It never says the Wi-Fi decision stops counting. After Replace, no Undo is offered. |
| Evidence | Tide times, This one holds, Replace, 1440 |
| Authority | `docs/contracts/first-mate-communication.md`, the decision's shape |
| User impact | He settles one small exception and loses a rule he still wants. |
| Correction | Say what ends: "Only on Wi-Fi stops counting. Charts could then use mobile data." Offer first the wording that keeps both, "Only on Wi-Fi, except tide times", for him to edit. Give Undo after Replace. |
| Acceptance criteria | Before the last press he can say which decision ends and what becomes allowed, and one press brings it back. |
| Design system gap | No |

### UXR-20261223-decisions-4: After a change: the same difference is repeated on everything that uses it

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | After a change |
| Issue | Changing the old charts decision shows the same old and new words four times, each in its own box. The glove decision shows them five times before Show more. |
| Evidence | Both decisions after Save the change, 1440 |
| Authority | `docs/design/editorial-restraint-amendment.md`, repetition |
| User impact | The buttons, which are what differ, are hard to find. |
| Correction | Show the difference once, under the answer. Give each row its one line and its button. |
| Acceptance criteria | One difference on the page, and all the buttons in view for four things. |
| Design system gap | No |

### UXR-20261223-decisions-5: Keyboard: saving a rule loses the place

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | Keyboard |
| Issue | After Save the rule, focus goes to the top of the page. The rule's name also leaves the page, so nothing shows what was saved. |
| Evidence | Tiles, Update the rule, Save the rule, by Return |
| Authority | DC-A10 |
| User impact | He starts again from the top, and can't see the new wording. |
| Correction | Keep focus on the rule's row, and keep the row with its new words. |
| Acceptance criteria | The next Tab lands inside the same part, and the new words are in view. |
| Design system gap | No |

## Art direction within DC09

None is affected. The Voyage keeps its own picture.

## Craftsmanship checks

Pictures were taken from the prototype in a hidden browser at 1440 by 800 and 390 by 800, in Midnight and Fieldnotes. They are not kept in the repository.

| ID | Result | Screenshot | Viewport | Theme | Component | Finding | Correction |
|---|---|---|---|---|---|---|---|
| DC-A01 | not tested | Not kept | 1440, 390 | Both | Decisions | Not looked at on its own. |  |
| DC-A02 | not tested | Not kept | 1440, 390 | Both | Decisions | Not looked at on its own. |  |
| DC-A03 | not tested | Not kept | 1440, 390 | Both | Decisions | Not looked at on its own. |  |
| DC-A04 | not tested | Not kept | 1440, 390 | Both | Decisions | Not looked at on its own. |  |
| DC-A06 | fail | Not kept | 1440, 390 | Both | Decisions | Repeated differences after a change. | Finding 4 |
| DC-A10 | fail | Not kept | 1440, 390 | Both | Decisions | Focus lost once. | Finding 5 |
| DC-A05 | pass | Not kept | 1440, 390 | Both | Decisions | Nothing is wider than the window at 390. |  |
| DC-A07 | not tested | Not kept | 1440, 390 | Both | Decisions | Not looked at on its own. |  |
| DC-A08 | not tested | Not kept | 1440, 390 | Both | Decisions | Not looked at on its own. |  |
| DC-A09 | not tested | Not kept | 1440, 390 | Both | Decisions | Not looked at on its own. |  |
| DC-A11 | this review | Not kept | 1440, 390 | Both | Decisions |  |  |

Corrected 2026-12-24. DC-A01 held a remark about alignment, but it checks for decorative capitals and code type. DC-A02 held a remark about controls on a decision, but it checks navigation. DC-A03 and DC-A04 held remarks about reading order and width. They belong to DC-A06, which already failed, and DC-A05. DC-A11 said not tested, though this review is that check. No finding's severity and no verdict changed.

## Shared component assessment

- Reused: the database block, the plan, the menus and the marks.
- Missing shared components: none.
- Bespoke where a shared one exists: none seen.

## Words and composition

- Product terminology: no wrong terms seen.
- Editorial quality: the answers are short and plain. Finding 4.
- Visual composition: calm with none, three and forty things using a decision.
- Interaction quality: findings 3 and 5.
- Editorial pass: the input shows none.
- First mate communication: the suggestion that two disagree says what was seen and when. Finding 3 is about what follows it.

## Design decisions

- Existing approved requirements applied: the owner's words and the working rules in product decisions, 23 December 2026.
- Proposed refinements (not approved until the owner says so): None.
- New decisions needing the owner's approval: None.

## Validation coverage

| Area | Checked | How | Not checked, and why |
|---|---|---|---|
| Themes | Midnight and Fieldnotes | Pictures | Not every state in both |
| Widths | 1440 and 390 | Pictures; the list and two decisions at 390, narrowed from 1440 | Changing one at 390 |
| Interaction states | Each kind of answer except one rule waiting for a release; changing, replacing, both hold, updating a rule, having someone look | Pressed | Drafts, bringing a record in, the quiz and quotes in a Page |
| Assembled composition and long content | A decision used by forty things, the list of 25, a Voyage | Same | |
| Visible copy | On those surfaces | Read | |
| Contrast | No | | Not measured |
| Keyboard and focus | Changing, saving a rule, the step's menu, search, Command-K | Same | |
| Names and roles | Partly | Labels read at focus | |
| Screen reader | No | | Unverified unless the owner checked it with VoiceOver |
| Text scaling | No | | Unavailable: not honoured yet |
| Reduce Motion | No | | Not tried |

The prototype shows invented data and calls nothing, so timing, limits and anything behind the screen are the README's claims, not checked here.

## Engineering handoff

1. The Voyage says Kept only where it is proven (1).
2. Name the check and where it passed (2).
3. Say what ends when two disagree (3).
4. The rest (4, 5).

## Independence

A subagent of the coordinating session, with its own context. It pressed the prototype itself. It read the README and data, and then the owner's words on main.

## Resolution

Rechecked at 35b2e41c on 23 December 2026, on the builder's one-file prototype, at 1440 in both themes and 390 in Midnight. Only the earlier findings and their fixes were looked at.

| Finding | Result |
|---|---|
| 1 | Resolved. The step says "Inspector said 1 decision is kept", and the Voyage's block carries the same marks and words as the list |
| 2 | Resolved. "Kept in pull request 217", the check by name, and "Pull requests 211 and 216 have no result yet". The tracking decision says "Partly checked" and quotes the words nothing checks. He sees which words a rule covers when he saves it, in place of a button to dispute it later |
| 3 | Resolved. The wording that keeps both comes first and can be edited. Keeping one says which stops counting and what that allows. Undo brings it back in one press |
| 4 | Resolved. The difference shows once, and each thing has one line and one button |
| 5 | Resolved. After saving, focus stays on the rule, which shows its new words. The next Tab goes on from there |

The builder's `check.cjs` was run: 146 checks held and none failed. Contrast and screen reader were not checked.
