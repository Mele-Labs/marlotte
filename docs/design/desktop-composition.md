# Desktop composition

How to bring the desktop app's shell and Voyage overview in line with the approved target. The decisions are in the [design ledger](design-ledger.md#desktop-target-and-owner-rulings-version-26), version 26, in the version 25 entries it builds on, and, for the Sitting, in [version 27](design-ledger.md#the-sitting-version-27). This note decides nothing. Where it and the ledger differ, the ledger wins, and the difference is a defect in this note.

## Where the desktop app draws today

Read in the source on 17 Dec 2026, at `d2ccd65`.

| Part | Where | What it does now |
|---|---|---|
| Page skeleton | `desktop/package.mjs`, the `index.html` it emits | `header`, then `.shell` with `nav` and `main`. Home has a "Continue working" entry (`data-return`) |
| Top row and rail | `workspace/components/desktop.ts`, `frame` | A Ship button with the emblem, a chevron and the Ship menu, then `/` and the current place. The rail lists Home and Conversations |
| Page logic | `workspace/browser/development.ts` | Places, the Voyage rows, the Continue working entry and the Voyage view. `attachJourney` has four modes: `journal`, `operator`, `buildPlan` and the page labels fallback |
| Voyage view | `workspace/components/journal.ts`, `journalHTML` | See [today's sections](#todays-sections-and-where-they-go) |
| Voyage rows | `journal.ts`, `journalRow` and `voyageRow` | A row per Voyage with a status line and a chevron |
| Desktop bridge | `desktop/preload.cjs` | Preferences, the draft, the turn and the menu. No roster or artifact call |
| Tokens | `workspace/design/theme.css` | Both themes; the `--desk-*` sizes are the desktop's |
| Helpers | `workspace/design/ui.ts` | `button`, `icon`, `portrait`, `emblem`, `escape` |

`workspace/components/workspace.ts` draws the browser fixture page, not the desktop app. Don't restyle it for this work.

Pull request A restyles the `journal` mode. The `operator`, `buildPlan` and page labels modes take the new top row and rail, with their path as Ship / place, and keep their content as it is.

## Pull request A: the shell

**Top row** ([`desktop-navigation`](design-ledger.md#desktop-navigation), [`ship-switcher`](design-ledger.md#ship-switcher)).

- One path: Ship / Voyage / view, for example "Marlotte / Desktop restyle / Overview". Outside a Voyage it is Ship / place.
- The first crumb is the Ship switcher. `frame` already draws it: keep the button, its emblem (inside the switcher, not a crumb of its own), its chevron and its menu, and make the path follow it.
- Keep the menu's keyboard behaviour in `development.ts`: Down or Up opens it on the first or last item, the arrows cycle, Escape closes it and returns focus to the switcher, and a press outside closes it.
- Keep the menu's items as they are. A list of Ships waits until there is more than one Ship.
- The Voyage crumb is a button that opens the Voyage's overview. The last crumb is plain text with `aria-current="page"`.
- Search with ⌘K opens the command palette, which is not built. Leave it out of the top row until the palette exists.

**Rail.**

| Order | Group | Rows |
|---|---|---|
| 1 | Ship places | Home, Conversations and the other places the app has today. No Ship card above them |
| 2 | Voyages | In the Engine's list order. The open Voyage expands in place into its views: Overview for now. Conversation joins once a Voyage has a conversation of its own (today the app's places are only Home and Conversations). Pull request B adds the Sitting, under Overview, while something waits, and Review. When all are there the order is Overview, Sitting, Review. Every other Voyage is one line: status glyph, then title |
| 3 | Crew | Not in pull request A: the desktop bridge has no roster call. See [Open](#open-dont-settle-these-in-code) |

Opening a Voyage moves no other row.

A Voyage row shows only the status the Engine records, in the app's existing words (`voyageText` in `journal.ts`):

| Engine status | Word and glyph |
|---|---|
| `open` | None, as today |
| `held` | "On hold" |
| `done` | "Done" |
| `archived` | "Archived" |

`voyage.list` carries no waiting count, so no row in the list claims that a Voyage waits on the owner. The open Voyage's row may show the waiting glyph, from its own journal (`journalWaiting`), named "Waits on you". Other rows show it only once the Engine lists a waiting count.

A view that doesn't exist yet in the app is not shown. Don't add an empty view to fill the rail.

**Remembered place.** The [v23 location direction](workspace-refinements.md) removes the return row but keeps its remembered-place behaviour. So:

- There is no return row inside a Voyage.
- Home in the rail opens Ship home. Its "Continue working" entry is how the app returns to remembered Ship work, so it stays, with what it restores today.
- A Voyage row reopens that Voyage on the view it was last on.

**Narrow window.** From [`voyage-slice-rulings-2026-12-10-round-2`](design-ledger.md#voyage-slice-rulings-2026-12-10-round-2), ruling 1, and `accepted_07`'s drawer:

- Below 1024 pt the rail becomes an overlay at the rail's width (`--desk-rail`). The ruling's saved width applies once the rail can be dragged, which isn't built.
- A toggle at the left of the top row and ⌘\ open and close it.
- While it is open, a scrim covers the content, the content is inert, and Escape closes it and returns focus to the toggle.
- The overview's columns stack when the briefing can no longer hold a readable line, and at 768 at the latest. With the rail open at 1024 the briefing would get about 310 pt, so the [narrow reference](references/desktop/v04-midnight-narrow1024-overview.png) shows them stacked there.

**Tokens.** Use the `theme.css` roles. Add a size to the `--desk-*` set only where none fits, and name it for its role.

## Ship home

Pull request A changes only Ship home's rail and top row. Its content stays as it is today, the Continue working entry included. Bringing its content to the Ship study (the composer to First mate, Recent, the Voyages list, New Voyage, folders and repositories) is a later step, with its own proposal.

## Pull request A: the Voyage overview

From top to bottom:

1. The Voyage's illustration, above the title when the `voyage.atmosphere` slot resolves. It collapses when the slot doesn't resolve.
2. The title, with the goal under it.
3. The connection-lost or partial-read notice.
4. The meta line.
5. The Needs you band.
6. Two columns.

**Needs you band** ([`needs-you-top-band`](design-ledger.md#needs-you-top-band), [`needs-you-shortcut`](design-ledger.md#needs-you-shortcut)). Full width, under the meta line. It replaces today's "Waiting on you" and holds the same decisions: those waiting on the owner.

| What waits | The band shows |
|---|---|
| Nothing | One unboxed line, "Nothing needs you" |
| One decision | The decision inline: the question, its context, the options as a radio group, the words field ("Or in your words", or "Your answer" when it has no options), then Record answer with its ⌘↵ keycap |
| Several | The one that has waited longest inline, the others as one-line rows below it, oldest first ([`needs-you-oldest-first`](design-ledger.md#needs-you-oldest-first)). A row opens its decision inline in the band |

- A ⌘⇧D keycap sits beside the "Needs you" heading. On the overview, ⌘⇧D moves focus to the first option of the first open decision, or to its words field when it has no options, or to the "Nothing needs you" line. Until pull request B builds the Sitting, ⌘⇧D from any other view opens the open Voyage's overview and does the same; with no Voyage open it opens the Voyage last opened, and when none has been, it shows a short "Nothing needs you" line, announced politely, without moving focus. After that, other views open the Sitting ([`sitting-shortcut`](design-ledger.md#sitting-shortcut)).
- Record answer and ⌘↵ work once an option is chosen or words are typed. A decision with no options is answered in words.
- Keycaps are left out below 768. The shortcuts still work.
- In Midnight the only attention colour in the band is the small diamond glyph.
- Recording an answer keeps today's rules in `journal.ts`. The answer is recorded as the owner's on this app's word. It starts or stops no work. A refused answer comes back to the band with the option that was sent still chosen. Keep the note that says so.
- Mock 3.1 also drew Discuss. Add it only once the app has somewhere for it to go.
- Every decision is answered inline until pull request B builds the Sitting. After that the band keeps [`needs-you-top-band`](design-ledger.md#needs-you-top-band)'s shape: the decision that has waited longest is answered inline, and the one-line rows, a large one included, open the Sitting on that decision (a UX Principal addition in [`sitting-in-rail`](design-ledger.md#sitting-in-rail)).

**Left column, the briefing.** First mate's handoff, as the journal records it. Show only what the Engine recorded. If the journal holds no handoff, the column starts with what was decided. Don't write a briefing in the app. Leave out "Since you last looked" until the app keeps when the owner last looked; where it's kept is an engineering choice inside the contracts.

**Right column, the plan** ([`desktop-overview-panels`](design-ledger.md#desktop-overview-panels)). Every step, never only the current one.

- Each row has the number, the title, the holder's portrait and name, and the status word.
- The status word and its tone come from `status()` in `journal.ts`, unchanged. A step the plan calls done without a passing independent check reads "Reported done", in the quiet tone.
- A role without its own portrait shows its monogram ([`crew-role-portraits`](design-ledger.md#crew-role-portraits)). Never borrow another role's portrait.

**Artifacts.** Not in pull request A. `JournalView` has no artifacts, and the app has no other source for them. The section ships when the Engine gives the app a read for them. Never fill it from fixtures. See [Open](#open-dont-settle-these-in-code).

**Layout.** Two columns below the band, the briefing wider. Mock 3.1 drew `minmax(0, 1.25fr) minmax(360px, 1fr)` with a 40 px gap. Those numbers are candidates: name them as `--desk-*` roles when built. Today `--desk-width` (744 px) caps the content at every width, even 1440. The overview needs a wider measure of its own: lift that cap for the overview, or give it its own role, and keep 744 for the reading pages that use it. The columns stack as in [Narrow window](#pull-request-a-the-shell), in the same order.

**Not in this pull request:** the movable `final_10b` board blocks. They come in a later step.

### Today's sections and where they go

Every section `journalHTML` draws today keeps a place. Nothing that reports state or records the owner's word is dropped.

| Today | Pull request A | Pull request B |
|---|---|---|
| Title | Under the illustration | |
| Goal | Under the title | |
| Connection lost, or couldn't read the latest journal (`data-lost`, `role="status"`) | Above the meta line, unchanged | |
| Meta line: status, "Read only", the shared source, "Latest entries not read", "Last recorded" | Under the notice, unchanged | |
| "Waiting on you" and its answer forms | The Needs you band | The decision card in the Sitting |
| The note that answers are recorded on this app's word | In the band, under the decisions | |
| Plan, with its revision | Right column, the revision beside the heading | |
| Evidence and the handback disclosure in a plan row, and its Accept form | Stay in the row | Move to the step that the row opens |
| Other open decisions, waiting on the crew | Right column, under the plan | |
| Handoff | Left column, as the briefing | |
| Decided, with its disclosure | Left column, under the briefing | |
| "Some entries aren't shown here" | At the foot | |
| Loading, empty, unreachable and unavailable states | Unchanged, under the new shell | |

## Pull request B: decisions, plan and review

- The Sitting, below ([`sitting-in-rail`](design-ledger.md#sitting-in-rail), [`sitting-build-now`](design-ledger.md#sitting-build-now)).
- Plan rows that open their step, where the step's evidence and Accept move.
- The Review view: evidence and receipts, as V-04's review, 10E and `accepted_06` show them. It adds Review to the open Voyage's views in the rail.

### The Sitting

**In the rail.** A view of the open Voyage, under Overview: "Sitting" with a count. The count is the number of decisions still waiting on the owner: the decision filter `journalWaiting` uses, never its handbacks. A decision stops counting when Record answer is pressed, so the rail and the band drop together; its row stays in the list, showing its state, until the Engine confirms it (a refused answer counts again). The item shows while a decision waits or an answer is in flight. Answering the last one inside the Sitting leaves the view in place, reading "Nothing needs you", until the owner goes elsewhere; then it leaves the rail. While a handback still waits, it reads "No open decisions" instead, with a link to the handback's step under it, and the rail item is named "Sitting, no open decisions". The path reads Ship / Voyage / Sitting. The band's one-line rows lead there. ⌘⇧D opens it from anywhere but the Voyage overview ([`sitting-shortcut`](design-ledger.md#sitting-shortcut)), choosing the first open decision with focus on its first option, or its words field; with nothing waiting it opens the overview on "Nothing needs you". With no Voyage open it opens the Voyage last opened: its Sitting if something waits there, otherwise its overview on "Nothing needs you". The Voyage whose decision has waited longest waits on the Engine listing what waits in each Voyage. When no Voyage has ever been opened, ⌘⇧D shows a short "Nothing needs you" line where the owner is, announced politely, and moves no focus. On the overview, ⌘⇧D still moves to the band.

**Layout.** Two columns. They stack when the card can no longer hold a readable line, and at 768 at the latest: the list sits above the card. At 360 the list folds into one disclosure row that reads "N open decisions", and opens the list below it. No reference draws the Sitting below 1440; the narrow renders at review settle it.

| Left: the open decisions | Right: the decision card |
|---|---|
| Every decision waiting on the owner, longest-waiting first, as the band orders them. One row each: a glyph for the row's state (waiting, Recording, held, refused), then the question. The chosen row has `aria-current="true"`. Answered ones leave the list once the Engine confirms them | The chosen decision. Opening the Sitting chooses the first |

**The card**, in the anatomy of `accepted_04_action_card_collaborative_clarification` and the `action-card` states in [components.md](components.md), from top to bottom:

1. The question, as the card's heading. The waiting line under it when the journal has one.
2. The options as a radio group, each a full-width row. The one the recommendation names exactly carries "Recommended". A recommendation that names none of them reads "Recommended: …" under the question, as `journal.ts` does today.
3. "Or in your words", or "Your answer" when there are no options.
4. Record answer, with the ⌘↵ keycap from 768. It works once an option is chosen or words are typed. Pressed, it reads "Recording…" at Record answer's width, as `development.ts` holds it today.
5. The note that answers are recorded on this app's word.

**After recording.** The card keeps the chosen option checked and shows the answer and what became of it, as `journal.ts` does. Focus moves to the next open decision's first option; with none left, to the "Nothing needs you" line. A refused answer returns the card with the sent option still chosen. Offline, the answer is held and sent when the connection is back, as `journal.ts` does today. Each answer is recorded on its own: there is no "Review and submit".

**Not in it yet**, each waiting on something real: option descriptions, pros and cons and pictures (the Engine has to record them, separate work for Architecture); "Question 1 of 3" and "Review and submit" (the Engine doesn't group decisions); the Discuss panel and each option's Discuss (a Voyage has no conversation of its own); the list's group header, such as "Consultation, revision 2" with its author and time (the Engine doesn't group decisions); "In practice" and the replay table (evidence isn't linked to options).

## References for each surface

The images in [references/desktop/](references/desktop/) are simulated captures. They show composition and type, not data or working controls.

| Surface | Reference | Rule |
|---|---|---|
| Ship home (rail and top row only, for now) | `ship-midnight-1440-01-ship-home.jpg`, `ship-fieldnotes-1440-01-ship-home.jpg` | `desktop-navigation` |
| Voyage overview | `v04-midnight-overview.png`, `v04-fieldnotes-overview.png`, and mock 3.1's renders in [reviews/2026-12-17-desktop-mock-3.1](reviews/2026-12-17-desktop-mock-3.1/README.md) for the band | `desktop-overview-panels`, `needs-you-top-band` |
| New Voyage overview | `ship-midnight-1440-11-new-voyage-overview.jpg` | `desktop-overview-panels` |
| Narrow window | `v04-midnight-narrow1024-overview.png` | `voyage-slice-rulings-2026-12-10-round-2` |
| Sitting | `v04-midnight-consultation.png`, for its two columns and the card only; see [The Sitting](#the-sitting) for what's left out | `sitting-in-rail`, `sitting-build-now` |
| Review | `v04-midnight-review.png`, `v04-fieldnotes-review.png` | `desktop-target` |

**Not adopted from the references.** The ledger approves none of these ([`desktop-target`](design-ledger.md#desktop-target)):

| In the references | Instead |
|---|---|
| A return row inside a Voyage | The top-row path |
| A Ship card in the rail | The Ship switcher crumb |
| Needs you at the head of the right column | The band under the title |
| The rail view "Consultation" | It is the Sitting |
| A wordmark crumb before the Ship | The path starts at the Ship |
| "Above Deck" and "Below Deck" rail groups, and the Workspace and Engine Room views | Not part of this work |
| "Inspect execution" | Not part of this work |
| "Search & commands" and ⌘K | Waits for the command palette |
| The eyebrow "Voyage V-04" | No eyebrow |
| "Open conversation" and "Open workspace" buttons | The rail's views |
| "Material" | Artifacts |
| Status words such as "Paused since Tuesday" and "Waiting on your decision" | The Engine's statuses, in the app's words |
| The prototype harness bar | Not part of the app |

## Reuse

- `ui.ts`'s `button`, `icon` and `portrait`; `journal.ts`'s row and decision code, restyled rather than rewritten. The answer and refusal paths are already tested.
- The gpui catalogue in [components.md](components.md) is a visual spec only, not code to port: `top-bar`, `nav-row`, `keycap`, `plan-step-row`, `action-card`, `menu`, `glyphs`.

## Leave as it is

| Thing | Why |
|---|---|
| The command palette | Not built, so no ⌘K search in the top row yet |
| Portraits for roles without one | Monograms until each role's portrait exists |
| Voyage illustrations | The slot resolves as it does today ([`voyage-illustrations`](design-ledger.md#voyage-illustrations)) |
| Ship home's content | A later step, above |

## Open: don't settle these in code

- ⌘⇧D with no Voyage open: the Voyage whose decision has waited longest, once the Engine lists what waits in each Voyage ([`sitting-shortcut`](design-ledger.md#sitting-shortcut)).
- When the `final_10b` board blocks arrive.
- Crew in the rail: the Engine needs to give the desktop a roster read first.
- Artifacts on the overview: the Engine needs to give the app a read for them first.
- Ordering several decisions by the work they block: the Engine records nothing about what a decision blocks.
- Ship home's content, to the Ship study.
- Generated portraits and animation for custom roles, and illustrations for each Voyage: [`crew-and-voyage-art-generation`](design-ledger.md#crew-and-voyage-art-generation).
- The app-wide pack selection, until Architecture amends [runtime themes](../contracts/runtime-themes.md).

If the work needs one of these, stop and ask.

## Accessibility

- The rail is a `nav` holding a tree. Ship places and Voyages are `treeitem`s. The open Voyage has `aria-expanded="true"` and its views are its children. The current row has `aria-current="page"`.
- The tree is one tab stop with a roving tabindex. Up and Down move between rows, Left and Right collapse and expand the open Voyage, Home and End go to the first and last row, and Return or Space opens the row.
- The Ship switcher, the crumbs and the rail rows show the shared focus ring.
- Every glyph that carries meaning has an accessible name. Status is never carried by colour alone.
- The options of a decision are a radio group, with the words field after it.
- The Sitting's rail item names its count in words, such as "Sitting, 2 open decisions", and "Sitting, nothing needs you" once the last is answered and the view stays. While an answer is in flight and nothing else waits, the item shows no digit and is named "Sitting, recording your answer".
- The Sitting's list is one tab stop with a roving tabindex, as the rail is. Up and Down move through it and choose, so the card follows; Home and End go to the first and last row. Tab then enters the card.

## Review

Each pull request changes what the owner sees, so it needs the editorial pass and an independent UX review before it lands ([workflow](ux-review-workflow.md)). Give the reviewer renders of the app at 1440 and 1024 in both themes, in each state of the Needs you band, and with the connection-lost notice.
