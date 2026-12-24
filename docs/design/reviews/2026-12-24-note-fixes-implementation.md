# UX review: the owner's small notes, implementation

| | |
|---|---|
| Date | 2026-12-24 |
| Stage | `implementation` |
| Owning Job | desktop/note-fixes |
| Build | `desktop/note-fixes` at d4c50990 |
| Reviewer | `ux-reviewer` subagent |
| Input | The coordinator's message, the builder's before and after pictures, and the app's own page staged from that commit |

## Summary

Five of the six are done, and done quietly. "All Pages" no longer looks like it folds, New Page lines up, "Profile · Personal" is gone, and the org chart has a small button that can still be found. The chart now holds everyone, but it reads as a list.

## Verdict

Approved with nonblocking refinements

Fix findings 1 and 2 before he opens it, because both are in places he asked about. Nothing needs the owner.

## Findings

### UXR-20261224-note-fixes-1: Org chart: with no reporting lines, it is a list of cards

| | |
|---|---|
| Kind | Quality |
| Severity | Major |
| Surface | Org chart |
| Issue | Everyone is there now, and who hasn't started says so. But a role gets no reporting line when it starts, so what he sees is four cards of the same width, one under another. When some lines are set, First mate stands over a proper tree, and anyone without a line lies under it as the widest card on the page, which reads as the base everyone stands on. |
| Evidence | First mate and Engineer; four crew with no lines; four crew with two lines, 1440 and 390, both themes |
| Authority | The owner: "The org chart shows the whole crew, including anyone who hasn't started yet"; ux-review.md, B |
| User impact | He asked for a chart of his crew and gets a list, unless he sets each line himself |
| Correction | Draw nothing the Engine doesn't hold. Keep First mate at the top at its usual half width. Put everyone without a line in one row beneath, side by side at the same width, under a small heading "No reporting line yet", with no line drawn. Give the ones who haven't started a quieter card. Edit already sets the line for anyone who has started |
| Acceptance criteria | With 2, 4 and 6 crew and no lines set, First mate is on top and the rest are side by side below. A card without a line is never wider than First mate's. No line is drawn that isn't recorded |
| Design system gap | No |

### UXR-20261224-note-fixes-2: Cut-off names: the full name slices through the line under it

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | Sidebar, a Voyage with a second line |
| Issue | The box with the full name covers the top third of "0/1 verified", so a sliced line of text shows under it. On rows with one line it sits exactly over the name and is clean. It also runs over what is on Home beside the sidebar, 413 points wide, which is fair for a tip. |
| Evidence | "Build something really cool that a crew would be proud to sail", 1440, both themes, measured |
| Authority | DC03: nothing overlapped |
| User impact | It looks broken in the very place he asked to have fixed |
| Correction | On a row with two lines, make the tip cover both and repeat the second, or trim its padding so it ends above the second line |
| Acceptance criteria | No text shows partly covered while a tip is up |
| Design system gap | No |

### UXR-20261224-note-fixes-3: Cut-off names: a little slow for a list he is scanning

| | |
|---|---|
| Kind | Quality |
| Severity | Suggestion |
| Surface | The wait before a tip |
| Issue | The first name takes half a second of holding still. After that, moving from one to the next is immediate, and by keyboard it is always immediate. |
| Evidence | The delay in the source, and pointing at three rows |
| Authority | The coordinator's question, whether it is quick |
| User impact | He may move on before it shows |
| Correction | Try 250 milliseconds |
| Acceptance criteria | It feels immediate without flashing as the pointer crosses the list |
| Design system gap | No |

### UXR-20261224-note-fixes-4: Org chart: the button and the page have different names

| | |
|---|---|
| Kind | Quality |
| Severity | Suggestion |
| Surface | Org chart |
| Issue | The button, Search and the Ship's menu say "Org chart". The page's title and path say "Crew". |
| Evidence | Org chart opened from the sidebar |
| Authority | Product terminology: one name for one thing |
| User impact | A moment of doubt about being in the right place |
| Correction | Title the page Org chart |
| Acceptance criteria | The same name in all four places |
| Design system gap | No |

## The six notes

| Note | Result |
|---|---|
| "All Pages" | Done. A stack in place of the arrow, at both widths. The Mission's arrow now points down when shut and up when open, so only things that fold have one |
| Cut-off names | Works in the sidebar, on Home and over Search, by pointer and by keyboard, and Escape puts it away. Finding 2 on rows with two lines, and 3 on the delay |
| "New Page" lines up | Done, on Home and in All Pages, at both widths |
| "Profile · Personal" | Gone. "Personal", "This device" and "Default" still stand under each setting, and he called those confusing too. The Settings redesign removes them |
| The whole crew | Everyone is there. Finding 1 on its shape |
| A subtler way in | Done. A 24-point button beside the plus, with a name when pointed at. Tab reaches it, and Search and the Ship's menu both have "Org chart" by name. That is enough to find it |

## Art direction within DC09

No new artwork. The crew portraits are the app's own.

| Contract | Result and evidence | Consequence | Correction and retest |
|---|---|---|---|
| AD01 to AD08 | Not tested: nothing new to compare | None seen | None |

## Craftsmanship checks

The page was staged from the commit and pressed in a hidden browser with an invented Engine. This is not the packaged Mac app. Pictures are not kept in the repository.

| ID | Result | Screenshot | Viewport | Theme | Component | Finding | Correction |
|---|---|---|---|---|---|---|---|
| DC-A01 | Pass | Home, All Pages, chart | 1440, 390 | Both | Labels | | |
| DC-A02 | Pass | Sidebar, headings and their buttons | 1440, 390 | Both | Sidebar | | |
| DC-A03 | Pass | Org chart: working, ready, not started | 1440, 390 | Both | Crew cards | | |
| DC-A05 | Fail | Tip over a two-line row | 1440 | Both | Cut-off names | 2 | Cover both lines, or end above |
| DC-A06 | Pass | Org chart | 1440, 390 | Both | Chart | 1 is about its shape | |
| DC-A10 | Pass | Arrows, Tab, Escape | 1440 | Midnight | Sidebar | | |
| DC-A04, DC-A07, DC-A08, DC-A09 | Not tested: not touched by this change | | | | | | |
| DC-A11 | This review | | | | | | |

## Shared component assessment

- Reused: one tip for every cut-off name, in place of the sidebar's own.
- Missing shared components: None.
- Bespoke where a shared one exists: None.

## Words and composition

- Product terminology: "Org chart" and "Crew" for one page (4).
- Editorial quality: "Hasn't started yet" and "Writes the code, checks it and hands it back." are plain and useful. "No responsibilities set" is gone.
- Visual composition: finding 1.
- Interaction quality: finding 2.
- Editorial pass: the input doesn't say one was made.
- First mate communication: not applicable.

## Design decisions

- Existing approved requirements applied: the owner's notes from the first session.
- Proposed refinements (not approved until the owner says so): None.
- New decisions needing the owner's approval: None. Who reports to whom stays his to set.

## Validation coverage

| Area | Checked | How | Not checked, and why |
|---|---|---|---|
| Themes | Both | My own pictures and the builder's | |
| Widths | 1440 and 390 | The same | Between them |
| Interaction states | Pointed at, focused, chart with no lines, some lines, someone working | Pressed each | Editing a reporting line |
| Assembled composition and long content | Sidebar, Home, All Pages, chart | Long names | More than four crew |
| Visible copy | Those screens | Read as text and in pictures | |
| Contrast | No | | Not measured. No colours were added |
| Keyboard and focus | Yes | Arrows, Tab and Escape in the sidebar | |
| Names and roles | Partly | The button's name read | |
| Screen reader | No | | Unverified unless the owner checked it with VoiceOver |
| Text scaling | No | | Not tried |
| Reduce Motion | No | | Nothing here moves |

The builder's `names-press` was run again by me, staged from this commit: 45 checks pass and none fail. It checks that a tip is inside the window, not what it covers. The change also takes the arrow off other rows that open something, such as View checks and Review changes. I read those in the source and didn't look at each on screen.

## Engineering handoff

1. Give the chart its shape without inventing a line (1).
2. Stop the tip slicing the second line (2).
3. The delay and the page's name (3, 4).

## Independence

A subagent of the coordinating session, with its own context. It staged the commit and pressed it itself, looked at the builder's pictures as well, and read the change.

## Resolution

None yet.
