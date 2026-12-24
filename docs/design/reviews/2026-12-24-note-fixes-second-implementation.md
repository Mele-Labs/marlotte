# UX review: the owner's small notes, second implementation

| | |
|---|---|
| Date | 2026-12-24 |
| Stage | `implementation` |
| Owning Job | desktop/note-fixes |
| Build | `desktop/note-fixes` at e237018b, pressed as merged on the landing at 9b5f47b4 |
| Reviewer | `ux-reviewer` subagent |
| Input | The coordinator's message, the [first review](2026-12-24-note-fixes-implementation.md), the builder's pictures and the staged app |

## Summary

The chart now reads as a chart with no lines set, the full name no longer slices the line under it, the tip is quicker, and the button and page share a name. Two small things are left on the chart. The first line he sets makes that card twice as wide as First mate's, and at some widths "Engineer" breaks in the middle of the word.

## Verdict

Approved with nonblocking refinements

It can land. Fix 5 and 6 soon, because he may meet 5 the first time he sets a line. Nothing needs the owner.

## The four findings

| ID | Now | What I saw |
|---|---|---|
| UXR-20261224-note-fixes-1 | Resolved | With two, four and six crew and no lines, First mate is on top at half width. The rest are below, side by side in rows of up to three, under "No reporting line yet". None is wider than First mate and no line is drawn. Those who haven't started are quieter. At 390 they stack |
| UXR-20261224-note-fixes-2 | Resolved | The tip says the name and "0/1 verified" together, in both themes. A Page's name of two lines covers the row under it whole. No text in the sidebar is cut through. The tip touches the top of "Needs you" on Home, which is fair for a tip |
| UXR-20261224-note-fixes-3 | Resolved | The first name showed in about 300 milliseconds, and the next in under 10. Sweeping the pointer down the list showed none |
| UXR-20261224-note-fixes-4 | Resolved | "Org chart" on the button, in Search, in the Ship's menu, and as the page's title and path |

## Findings

### UXR-20261224-note-fixes-5: Org chart: the first line set makes that card the widest on the page

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | Org chart, one person reporting to First mate |
| Issue | The only card under First mate fills the page, 920 points against First mate's 452. The line down to it has a small break and a stray curl halfway. The source means it to be half width with a straight line, but two stronger rules win over the ones for a single report. |
| Evidence | Edit Engineer, Reports to First mate, Save changes, at 1440. Also at 768 and 1100, both themes. The builder's own `org-four-some` pictures show it |
| Authority | ux-review.md, B; the first review's finding 1 |
| User impact | Setting his first line makes the chart look less like one |
| Correction | Make the rules for a single report win over `ul[data-reports]` and `li:last-child::before` |
| Acceptance criteria | One report is no wider than First mate and joined by one straight line. The check measures reports too, not only those without a line |
| Design system gap | No |

### UXR-20261224-note-fixes-6: Org chart: at some widths a name breaks in the middle of the word

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | Org chart, three or more without a line |
| Issue | "Engineer" reads "Enginee" over "r", and "Edit" reads "Edi" over "t". Three across is too tight for a card that has Edit. |
| Evidence | Windows about 640 to 780 wide, and 1024 to 1032 with the sidebar open. Clean at 390, 1060, 1100 and 1440 |
| Authority | DC-A05 |
| User impact | It looks broken in a half-screen window. A longer name would break at more widths |
| Correction | Go to two across when a card would be under about 240 points, and never break a name or a button inside a word |
| Acceptance criteria | No name or button breaks inside a word at any width from 360 to 1440 |
| Design system gap | No |

## Art direction within DC09

No new artwork.

| Contract | Result and evidence | Consequence | Correction and retest |
|---|---|---|---|
| AD01 to AD08 | Not tested: nothing new to compare | None seen | None |

## Craftsmanship checks

The staged app was pressed in a hidden browser with invented crew. This is not the packaged Mac app. Pictures are not kept in the repository.

| ID | Result | Screenshot | Viewport | Theme | Component | Finding | Correction |
|---|---|---|---|---|---|---|---|
| DC-A01 | Pass | Org chart | 1440, 390 | Both | Labels | | |
| DC-A02 | Pass | Sidebar | 1440 | Both | Rows, tip | | |
| DC-A03 | Pass | Working, ready, not started | 1440, 390 | Both | Crew cards | | |
| DC-A05 | Fail | Four crew, no lines | 768, 1024 | Fieldnotes | Crew cards | 6 | Two across when tight |
| DC-A06 | Fail | One report | 1440 | Both | Chart | 5 | Half width |
| DC-A10 | Pass | Tab, Enter, arrows, Escape | 1440 | Both | Chart, tip | | |
| DC-A04, DC-A07, DC-A08, DC-A09 | Not tested: not touched by this change | | | | | | |
| DC-A11 | This review | | | | | The one Major finding is fixed | |

## Shared component assessment

- Reused: the one tip for every cut-off name.
- Missing shared components: None.
- Bespoke where a shared one exists: None.

## Words and composition

- Product terminology: one name now, "Org chart".
- Editorial quality: "No reporting line yet" is plain and true.
- Visual composition: findings 5 and 6.
- Interaction quality: no findings. Edit, Save changes and Message each did what they say.
- Editorial pass: the input doesn't say one was made.
- First mate communication: not applicable.

## Design decisions

- Existing approved requirements applied: the owner's notes from the first session.
- Proposed refinements (not approved until the owner says so): None.
- New decisions needing the owner's approval: None.

## Validation coverage

| Area | Checked | How | Not checked, and why |
|---|---|---|---|
| Themes | Both | My own pictures | The Edit window in Fieldnotes. My setup lost the theme there |
| Widths | 390, 768, 1100, 1440, and every 4 points from 480 to 1440 for names | Four crew, no lines | |
| Interaction states | No lines, some, all, one deep chain, five under First mate | Measured each | Real crew in the Engine |
| Assembled composition and long content | Chart, sidebar, Home | Long Voyage and Page names | Long crew names |
| Visible copy | Chart, Edit window, tips | Read as text and in pictures | |
| Contrast | No | | Not measured |
| Keyboard and focus | Yes | The button opens the chart with Enter, and Tab reaches every control with a ring | |
| Names and roles | Partly | The button's name read | |
| Screen reader | No | | Unverified unless the owner checked it with VoiceOver |
| Text scaling | No | | Not tried |
| Reduce Motion | No | | Nothing here moves |

`names-press` was run by me against the staged app: 49 checks pass and none fail. `crew-press` was not run as a whole. I pressed the chart with my own script on its stand-in. Its chart part measures only 1440 and 390, and only the width of those without a line, so it catches neither 5 nor 6.

## Engineering handoff

1. Half width and a straight line for one report (5).
2. Two across when three are too tight (6).

## Independence

A subagent of the coordinating session, with its own context. It pressed the staged app itself and changed nothing in the branch or the landing.

## Resolution

Findings 1 to 4 are resolved. 5 and 6 are open.
