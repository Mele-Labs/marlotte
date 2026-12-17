# Desktop composition

How to bring the desktop app's shell and Voyage overview in line with the approved target. The decisions are in the [design ledger](design-ledger.md#desktop-target-and-owner-rulings-version-26), version 26, and in the version 25 entries it builds on. This note decides nothing. Where it and the ledger differ, the ledger wins, and the difference is a defect in this note.

## Where the desktop app draws today

Read in the source on 17 Dec 2026, at `d2ccd65`.

| Part | Where | What it does now |
|---|---|---|
| Page skeleton | `desktop/package.mjs`, the `index.html` it emits | `header`, then `.shell` with `nav` and `main`; Home has a return button (`data-return`) |
| Top row and rail | `workspace/components/desktop.ts`, `frame` | A Ship button with a chevron and the Ship menu, then `/` and the current place. The rail lists Home and Conversations |
| Page logic | `workspace/browser/development.ts` | Places, the Voyage rows, the return button and the journal view |
| Voyage view | `workspace/components/journal.ts`, `journalHTML` | Title, goal, a meta line, "Waiting on you", the plan, other open decisions, the handoff and what was decided |
| Voyage rows | `journal.ts`, `journalRow` and `voyageRow` | A row per Voyage with a status line and a chevron |
| Tokens | `workspace/design/theme.css` | Both themes; the `--desk-*` sizes are the desktop's |
| Helpers | `workspace/design/ui.ts` | `button`, `icon`, `portrait`, `emblem`, `escape` |

`workspace/components/workspace.ts` draws the browser fixture page, not the desktop app. Don't restyle it for this work.

## Pull request A: the shell

**Top row** ([`desktop-navigation`](design-ledger.md#desktop-navigation), [`ship-switcher`](design-ledger.md#ship-switcher)).

- One path: Ship / Voyage / view, for example "Marlotte / Desktop restyle / Overview". Outside a Voyage it is Ship / place.
- The first crumb is the Ship switcher: the Ship's name and a chevron, a button that opens the Ship menu. `frame` already draws this button; keep it and its menu, and make the path follow it.
- The Voyage crumb is a button that opens the Voyage's overview. The last crumb is plain text with `aria-current="page"`.
- The references show search with ⌘K at the right. It opens the command palette, which is not built, so leave it out of the desktop's top row until the palette exists.

**Rail.**

| Order | Group | Rows |
|---|---|---|
| 1 | Ship places | Home, Conversations and the other places the app has today. No Ship card above them |
| 2 | Voyages | The open Voyage first, expanded into its views: Overview, Conversation, Review. Every other Voyage is one line: status glyph, then title |
| 3 | Crew | At the foot: portrait, name and role for each crew member the Engine lists |

- There is no return row. Remove `data-return` from Home once the rail and path reach the same places.
- A Voyage's status glyph comes from the status the Engine records for it, never from the app's guess. Each glyph has an accessible name, the status word ("Running", "Waiting on you", "Done", "Not started", "Held").
- A view that doesn't exist yet in the app (Review, until pull request B) is not shown. Don't add an empty view to fill the rail.

**Narrow window**, below 1024 pt. The rail collapses behind a toggle at the left of the top row and opens over the content with a scrim. While it is open, the content behind is inert and Escape closes it, returning focus to the toggle.

**Tokens.** Use the `theme.css` roles. Add a size to the `--desk-*` set only where none fits, and name it for its role.

## Pull request A: the Voyage overview

From top to bottom: the Voyage title, the Needs you band, then two columns.

**Needs you band** ([`needs-you-top-band`](design-ledger.md#needs-you-top-band), [`needs-you-shortcut`](design-ledger.md#needs-you-shortcut)). Full width, under the title. It replaces today's "Waiting on you" section.

| What waits | The band shows |
|---|---|
| Nothing | One unboxed line, "Nothing needs you" |
| One decision | The decision inline: the question, its context, the options as a radio group, then Record answer with its ⌘↵ keycap. Mock 3.1 also drew Discuss; add it only once the app has somewhere for it to go |
| Several | The decision blocking the most work inline, the others as one-line rows below it. A large decision opens in the Sitting |

- A ⌘⇧D keycap sits beside the "Needs you" heading. ⌘⇧D moves focus to the first option of the first open decision, or to the "Nothing needs you" line.
- In Midnight the only attention colour in the band is the small diamond glyph.
- Recording an answer keeps today's rules in `journal.ts`: the answer is recorded as the owner's on this app's word, it starts or stops no work, and a refused answer comes back to the band. Keep the note that says so.

**Left column, the briefing.** First mate's briefing as the journal records it: the handoff and what changed since the owner last looked. Show only what the Engine recorded. If the journal holds no briefing, the column starts with the plan; don't write one in the app. Where "last looked" is kept is an engineering choice inside the contracts; until it is kept, leave out "Since you last looked" rather than guess.

**Right column, the plan** ([`desktop-overview-panels`](design-ledger.md#desktop-overview-panels)). Every step, never only the current one. Each row: number, title, the holder's portrait and name, and the status word. A role without its own portrait shows its monogram ([`crew-role-portraits`](design-ledger.md#crew-role-portraits)); never borrow another role's portrait.

**Right column, artifacts.** What the Voyage produced, one row each, as the Engine records it. If the journal lists none, leave the section out.

**Layout.** Two columns below the band, the briefing wider: `minmax(0, 1.25fr) minmax(360px, 1fr)` with a 40 px gap, as mock 3.1 drew it. Below the width where both columns fit, they stack in the same order.

**Not in this pull request:** the movable `final_10b` board blocks. They come in a later step.

## Pull request B: decisions, plan and review

- The decision card in the Sitting, with `accepted_04`'s anatomy (the action card).
- Plan rows that open their step.
- The Review view: evidence and receipts, as V-04's review, 10E and `accepted_06` show them. It adds Review to the open Voyage's views in the rail.

## References for each surface

The images in [references/desktop/](references/desktop/) are simulated captures. They show composition and type, not data or working controls.

| Surface | Reference | Rule |
|---|---|---|
| Ship home | `ship-midnight-1440-01-ship-home.jpg`, `ship-fieldnotes-1440-01-ship-home.jpg` | `desktop-navigation` |
| Voyage overview | `v04-midnight-overview.png`, `v04-fieldnotes-overview.png`, and mock 3.1's renders in [reviews/2026-12-17-desktop-mock-3.1](reviews/2026-12-17-desktop-mock-3.1/README.md) for the band | `desktop-overview-panels`, `needs-you-top-band` |
| New Voyage overview | `ship-midnight-1440-11-new-voyage-overview.jpg` | `desktop-overview-panels` |
| Narrow window | `v04-midnight-narrow1024-overview.png` | `desktop-navigation` |
| Sitting | `v04-midnight-consultation.png` | `desktop-target` |
| Review | `v04-midnight-review.png`, `v04-fieldnotes-review.png` | `desktop-target` |

Where a reference shows a return row, a Ship card in the rail or Needs you in the right column, the ledger overrules it ([`desktop-target`](design-ledger.md#desktop-target)).

## Reuse

- `ui.ts`'s `button`, `icon` and `portrait`; `journal.ts`'s row and decision code, restyled rather than rewritten. The answer and refusal paths are already tested.
- The gpui catalogue in [components.md](components.md) is a visual spec only, not code to port: `top-bar`, `nav-row`, `keycap`, `plan-step-row`, `action-card`, `menu`, `glyphs`.

## Leave as it is

| Thing | Why |
|---|---|
| The command palette | Not built, so no ⌘K search in the top row yet |
| Portraits for roles without one | Monograms until each role's portrait exists |
| Voyage illustrations | The slot resolves as it does today ([`voyage-illustrations`](design-ledger.md#voyage-illustrations)) |

## Open: don't settle these in code

- When the `final_10b` board blocks arrive.
- Generated portraits and animation for custom roles, and illustrations for each Voyage: [`crew-and-voyage-art-generation`](design-ledger.md#crew-and-voyage-art-generation).
- The app-wide pack selection, until Architecture amends [runtime themes](../contracts/runtime-themes.md).

If the work needs one of these, stop and ask.

## Accessibility

- The rail is one tab stop. The arrow keys move between rows, Home and End go to the first and last, and Return opens the row.
- The Ship switcher, the crumbs and the rail rows show the shared focus ring.
- Every glyph that carries meaning has an accessible name. Status is never carried by colour alone.
- The options of a decision are a radio group. ⌘↵ records the answer only when an option is chosen.

## Review

Each pull request changes what the owner sees, so it needs the editorial pass and an independent UX review before it lands ([workflow](ux-review-workflow.md)). Give the reviewer renders of the app at 1440 and 1024 in both themes, in each state of the Needs you band.
