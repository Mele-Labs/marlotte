# UX review: finished work in another Voyage on Home, implementation

| | |
|---|---|
| Date | 2026-12-24 |
| Stage | `implementation` |
| Owning Job | desktop/result-loop-waiting |
| Build | 1c9de191, on a clean copy |
| Reviewer | `ux-reviewer` subagent |
| Input | The coordinator's message and the commit |

## Summary

Changes first, for one thing. The row is right: it names the step, the Voyage and who handed it back, it is counted, and Open goes to the result with Accept in view. The line about what hasn't been checked is honest, but it is noise on every start.

## Verdict

Changes required

## Findings

### UXR-20261224-result-loop-waiting-1: Home: a line about Marlotte's own checking changes and moves the page at every start

| | |
|---|---|
| Kind | Quality |
| Severity | Major |
| Surface | Home |
| Issue | "Marlotte hasn't checked 4 other Voyages for finished work yet." comes up on Home each time the app opens, counts down, and goes. One Voyage is read every 2.5 seconds, so with six open Voyages it stood for 10 to 13 seconds. When it goes, Voyages jumps up 46 pixels. It does go when First mate has never started, with no project chosen. It stays only in an app without crew sessions, or for a Voyage that can't be read. |
| Evidence | The real app and a disposable Engine, six Voyages, First mate never started, two starts timed |
| Authority | `docs/design/editorial-restraint-amendment.md`; the owner on noise |
| User impact | His first screen each morning reports on the app's own work, and the cards move as he reaches for one. |
| Correction | Read all the other Voyages one after another at the start, without waiting for the next look. Say nothing while that runs. Then show the line only for a Voyage that still isn't read, with its name, such as "Marlotte couldn't check “Print the posters” for finished work." In an app that can't read them at all, keep one line. |
| Acceptance criteria | With six open Voyages, a normal start shows no such line after two seconds and nothing on Home moves. With one unreadable Voyage, its name stays on Home until it is read. |
| Design system gap | No |

### UXR-20261224-result-loop-waiting-2: Sidebar: a Voyage with finished work still says only Running

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | Sidebar |
| Issue | Home counts the result and its card says Needs you. The sidebar's row for the same Voyage has the Running mark, when that Voyage isn't the one last opened. `development.ts` passes questions and unsent answers to the row, and not results. |
| Evidence | Staged pages, 1440, both themes, and the code at line 2630 |
| Authority | UX review rubric, consistency |
| User impact | Two places on one screen disagree about whether it needs him. |
| Correction | Give the sidebar the same answer as the card. |
| Acceptance criteria | The mark and the words match the card for finished and for changed work. |
| Design system gap | No |

## Art direction within DC09

No artwork changed.

## Craftsmanship checks

Pictures were taken from the staged pages in a hidden browser and from the real app in a hidden window, at 1440 by 900 and 390 by 844. They are not kept in the repository.

| ID | Result | Screenshot | Viewport | Theme | Component | Finding | Correction |
|---|---|---|---|---|---|---|---|
| DC-A01 | not tested | Not kept | 1440, 390 | Both | Home | Not looked at on its own. |  |
| DC-A04 | not tested | Not kept | 1440, 390 | Both | Home | Not looked at on its own. |  |
| DC-A02 | not tested | Not kept | 1440, 390 | Both | Home | Not looked at on its own. |  |
| DC-A03 | not tested | Not kept | 1440, 390 | Both | Home | Not looked at on its own. |  |
| DC-A05 | not tested | Not kept | 1440, 390 | Both | Home | Not looked at on its own. |  |
| DC-A06 | not tested | Not kept | 1440, 390 | Both | Home | Not looked at on its own. |  |
| DC-A07 | not tested | Not kept | 1440, 390 | Both | Home | Not looked at on its own. |  |
| DC-A08 | not tested | Not kept | 1440, 390 | Both | Home | Not looked at on its own. |  |
| DC-A09 | not tested | Not kept | 1440, 390 | Both | Home | Not looked at on its own. |  |
| DC-A10 | fail | Not kept | 1440, 390 | Both | Home | The page moves when the line goes. | Finding 1 |
| DC-A11 | this review | Not kept | 1440, 390 | Both | Home |  |  |

Corrected 2026-12-24. DC-A01 held a remark about alignment, but it checks for decorative capitals and code type. DC-A04 held a remark about the page moving, which is DC-A10. DC-A04 checks questions and long answers. DC-A11 said not tested, though this review is that check. No finding's severity and no verdict changed.

## Shared component assessment

- Reused: Needs you rows, Voyage cards.
- Missing shared components: none.
- Bespoke where a shared one exists: none seen.

## Words and composition

- "Review step 2, Choose the paper", then "Print the posters · Engineer handed it back": clear in one read, also with three results, a long title and at 390.
- Product terminology: no Job or Fleet.
- Editorial pass: the input shows none.

## Design decisions

- Existing approved requirements applied: the owner's words and the working rules in product decisions, 23 December 2026.
- Proposed refinements (not approved until the owner says so): None.
- New decisions needing the owner's approval: None.

## Validation coverage

| Area | Checked | How | Not checked, and why |
|---|---|---|---|
| Themes | Midnight and Fieldnotes | Pictures | |
| Widths | 1440 and 390 | Pictures | The unchecked line at 390 |
| Interaction states | One result, three results, one and two unchecked, none, opening the row | Staged pages and the real app | A Voyage that can't be read was staged, not caused |
| Visible copy | On Home | Read | |
| Contrast | No | | Not measured |
| Keyboard and focus | Open, by Return | Keys | A full tab order |
| Names and roles | No | | |
| Screen reader | No | | Unverified unless the owner checked it with VoiceOver |
| Text scaling | No | | Not tried |
| Reduce Motion | No | | Not tried |
| Checks run by the reviewer | `decide-press.cjs` 115 of 115, `mission-press.cjs` 1012 of 1012 with pictures | Run | `conversation.cjs` wasn't run |

The staged pages show invented data. The real app ran beside a disposable Engine, and no provider was called.

## Engineering handoff

1. The line (1).
2. The sidebar (2).

## Independence

A subagent of the coordinating session, with its own context. It ran and pressed the app itself. The Engine was built from an earlier commit.

## Resolution

