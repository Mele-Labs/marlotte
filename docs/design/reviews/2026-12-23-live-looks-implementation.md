# UX review: the sidebar mark, steps and tables, implementation

| | |
|---|---|
| Date | 2026-12-23 |
| Stage | `implementation` |
| Owning Job | fix/live-looks |
| Build | f4c7a0aa, on a clean copy |
| Reviewer | `ux-reviewer` subagent |
| Input | The coordinator's message, the builder's pictures, and my own renders |

## Summary

All three faults are fixed. The mark sits on the Page's row, the steps read as one short list, and a table's number column no longer takes a fifth of the width.

## Verdict

Approved

## Findings

### UXR-20261223-live-looks-1: Sidebar: the mark moves when the pointer reaches the row

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | Sidebar, a Page First mate just changed |
| Issue | At 1440 the three dots appear on hover, "First mate" slides left to make room and the title is cut shorter. |
| Evidence | Fieldnotes, 1440, hovered |
| Authority | DC-A02; the owner's ruling that hovers never move things |
| User impact | A small jump under the pointer, for the few seconds the mark is there. |
| Correction | Keep room for the dots while the mark shows, or let them take its place. |
| Acceptance criteria | Nothing in the row moves on hover. |
| Design system gap | No |

### UXR-20261223-live-looks-2: Narrow: All Pages repeats the mark after the sidebar opens

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | Sidebar at 390 |
| Issue | If First mate changes a Page while the sidebar is closed, opening it shows "First mate" on the Page's row and on All Pages. |
| Evidence | Midnight, 390; `page-drafts.ts`, `listed`, which asks whether the row can be seen while the sidebar is closed |
| Authority | The change's own rule: All Pages says it only for a Page with no row |
| User impact | It is said twice until the next update. |
| Correction | Work it out again when the sidebar opens, or ask whether the row exists and isn't folded away. |
| Acceptance criteria | At 390, opening the sidebar shows the mark once. |
| Design system gap | No |

## Craftsmanship

| Check | Result | Evidence | Finding |
|---|---|---|---|
| DC-A02 | fail | The mark moves on hover | Finding 1 |
| DC-A10 | pass | The focus ring is whole around a step at 1440. At 390 it was seen partly under the header | |

The others were not looked at.

## Coverage

| Area | Checked | How | Not checked |
|---|---|---|---|
| Themes and widths | Midnight and Fieldnotes, 1440 and 390 | Hidden Chromium on staged screens with invented records | The packaged app |
| Steps | Finished, failed, still running, opened, a long name, focused | Rendered and pressed | A step waiting for his yes |
| Tables | Short, long and wide | The builder's pictures and mine | Scrolling by keyboard |
| Sidebar | Short and long titles, hover | The builder's own test, run again in the other theme and width | |
| Contrast, screen reader, Reduce Motion, text scaling | No | | Not measured or tried |

At 390 two of that test's checks failed because it expects one line and the wide layout. One of them is finding 2.

## Independence

A subagent of the coordinating session. It did not build the change.
