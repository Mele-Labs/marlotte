# UX review: Below Deck and the right-click menus, as built

| | |
|---|---|
| Date | 2026-12-24 |
| Stage | `implementation` |
| Owning Job | desktop/below-deck |
| Build | `desktop/below-deck`, `2e4bdec7` |
| Reviewer | `ux-reviewer` subagent |
| Input | The dispatch message, the design at `a8780722` with the menus at `4c27a7ea`, and the owner's words quoted there |

## Summary

It is the design the owner approved: the ring, the band, one large sentence, where it came from, what it is joined to and what changed it. On a real Voyage and a real Page it answers “where did this come from” at a glance. Two things are wrong underneath. A result waiting for him isn't reached by the menus, and a Page's connections depend on which Voyage is open.

## Verdict

Changes required

Two Major findings, no Blocking one. Both are small to fix. With 1 and 2 done it can land without another full review.

## What was asked

- **Is it the approved design?** Yes, side by side at 1440 and 390 in both themes. The menus are the approved shape, with icons, groups, shortcuts and submenus, and no name ends in dots. They carry fewer things about the item, since only what the app can do is listed, and more general ones (3).
- **Where did this come from, at a glance?** Yes: “First mate started it today at 3:11 AM.”, “You wrote it today at 3:11 AM, with the first version of the Page.” A long Voyage and a one-line Page both read well.
- **Are the “Not recorded” lines few and fair?** Few, yes. Fair, except “Nothing recorded after it” on a Page (2), and the ones that are always there (7).
- **Are the menus short, in one order, and right for the thing?** One order, apart from a Page's row. Longer than designed (3). Right for a Voyage, step, question, crew member, message and Page, and wrong for a result (1).

## Findings

### UXR-20261224-below-deck-1: A result waiting for him is out of reach of the menus

| | |
|---|---|
| Kind | Quality |
| Severity | Major |
| Surface | Right-click, Waiting for you, Below Deck |
| Issue | Right-click “Review step 2, Draw every berth” under Pending work and the menu is for “Pending work”. Its Below Deck opens the whole Voyage, and Pick another does the same. In a Voyage’s “Waiting for you”, choosing the result opens the Overview and not the result. Questions work in all of these. |
| Evidence | Pressed at 1440 and 390 on a real Engine’s records; Waiting for you also on the staged sample. The row carries the assignment’s id and `things.ts` looks for the handback’s. The menu sends the handback’s id and `handbackStep` looks for the assignment’s |
| Authority | The commit: a result offers what the app can do with it; `docs/design/inspect-menus-tabs/README.md` |
| User impact | The thing that most needs him is the one thing the menu gets wrong. |
| Correction | Accept either id in both `own()` in `workspace/browser/things.ts` and `handbackStep()` in `workspace/components/journal.ts`. |
| Acceptance criteria | The row’s menu is headed by the work, Below Deck opens that result, and Waiting for you opens its step. |
| Design system gap | No |

### UXR-20261224-below-deck-2: What a Page is connected to changes with the Voyage he has open

| | |
|---|---|
| Kind | Quality |
| Severity | Major |
| Surface | Below Deck on a Page or a block |
| Issue | The plan of Tide alerts names the Page “How tides are shown”. With Tide alerts open, the panel says “After it: Tide alerts, Its plan names this Page”. With another Voyage open, the same Page says “Nothing recorded after it”, and Tide alerts moves to “Before it, Linked in it”. |
| Evidence | Pressed both ways on a real Engine’s records, 1440 and 390. `read()` in `deck.ts` reads only the open Voyage’s records for a Page. A Page named when a Voyage started is also left out: only the newest plan is looked at |
| Authority | `docs/design/inspect-menus-tabs/README.md`: it says only what a record names; UXR-20261224-voyage-tabs-10 |
| User impact | It says nothing is recorded when something is, in the one place meant to be exact. He can’t trust the other panels after that. |
| Correction | Read every listed Voyage’s records for a Page, and count a Page named at the start of a Voyage. While some can’t be read, leave out “Nothing recorded after it” and say which weren’t read. |
| Acceptance criteria | The panel for a Page is the same whichever Voyage is open, and never says nothing is recorded about something that wasn’t read. |
| Design system gap | No |

### UXR-20261224-below-deck-3: The menus are longer than the design, and a Page’s row has a different one

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | Menus |
| Issue | Leave several notes, Report an issue and Notes and reports end every menu, often with Customize. On a message that is three app-wide items after the only two about it, and a Voyage’s menu has nine. The approved menus end at Below Deck. A Page’s row has none of these, and also lacks “Ask First mate about it”, which the same Page’s own menu has. |
| Evidence | Menus read on a Voyage, step, question, crew member, message, Page and Page row |
| Authority | `docs/design/inspect-menus-tabs/README.md`, Menus; `editorial-restraint-amendment.md` |
| User impact | What he can do with the thing is mixed with what he can always do, and a Page offers different things in different places. |
| Correction | On a thing, end with Add a note, Below Deck and Report an issue. Keep the other two for empty space; both are in the command palette, and notes have a button at the top. Give the Page row Ask First mate about it. |
| Acceptance criteria | A message has three items, a Page has the same items in the sidebar, the list and its own screen apart from Open, and the order is the same everywhere. |
| Design system gap | No |

### UXR-20261224-below-deck-4: “Waiting for you” names a result by its report and cuts long questions

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | Waiting for you |
| Issue | The result reads “Fifty-two berths drawn from the 2025 survey. Six on the north quay have n…”. The page calls it “Review step 2, Draw every berth from the last survey”. A question ends “Should skippe…”, with nothing more when pointed at. |
| Evidence | A real Voyage, 1440 and 390 |
| Authority | UXR-20261224-voyage-tabs-9; `DECISIONS.md`, a name that is cut off shows in full when pointed at |
| User impact | He can’t tell which step it is, and the end of the question is what is asked. |
| Correction | Use the page’s words for a result. Let names here take three lines, with the whole name on pointing. |
| Acceptance criteria | The same thing has the same name in the menu and on the page. |
| Design system gap | No |

### UXR-20261224-below-deck-5: Some facts are said two or three times

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | Below Deck |
| Issue | On a step the report is under “What was handed back”, again as a card after it, and again under “What changed it”. A new question says “First mate asked it” twice, and a new Page says he wrote it twice. The head of a Voyage says “2 questions are open” while the page and its menu say 3 wait: the result isn’t counted. |
| Evidence | Step, question, one-line Page and Voyage, both widths |
| Authority | `docs/design/inspect-menus-tabs/README.md`: a fact is said once |
| User impact | The panel is longer than what it knows. |
| Correction | Name the card “Result” with its step. Leave out “What changed it” when making it is all that happened. Head the Voyage “3 waiting for you”, as designed. |
| Acceptance criteria | Each fact appears once, and the count agrees with the page. |
| Design system gap | No |

### UXR-20261224-below-deck-6: The check against a real Engine fails as committed

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | `workspace/tools/deck-press.cjs` |
| Issue | Two of its eight parts fail, for a result and a question. They still look for “doesn’t say that the Engine checked these names”, which this commit removed on purpose. |
| Evidence | Run on `2e4bdec7` with the author’s own build of the Engine |
| Authority | `AGENTS.md`: never claim a check not run; `scripts/check-deck-native` |
| User impact | None on screen. The next change can’t tell a real break from this one. |
| Correction | Remove the two old expectations. |
| Acceptance criteria | All eight parts pass. |
| Design system gap | No |

### UXR-20261224-below-deck-7: “Not recorded” that is always there says nothing

| | |
|---|---|
| Kind | Quality |
| Severity | Suggestion |
| Surface | Below Deck on a crew member and a message |
| Issue | The lines are few and true. But no crew member has a recorded origin and no message says what came of it, so each always shows one. |
| Evidence | Engineer; two messages |
| Authority | `editorial-restraint-amendment.md` |
| User impact | Small. It reads as a gap in this one, when it is so for all. |
| Correction | Leave “Where it came from” off a crew member, and “What came of it” off a message, until something can record it. Keep it on a Page and a block, where it means something. |
| Acceptance criteria | “Not recorded” shows only where some other thing of its kind has an answer. |
| Design system gap | No |

## Art direction within DC09

| Contract | Result and evidence | Consequence | Correction and retest |
|---|---|---|---|
| AD01 to AD08 | Not tested: no artwork changes | None | None |

## Craftsmanship checks

| ID | Result | Screenshot | Viewport | Theme | Component | Finding | Correction |
|---|---|---|---|---|---|---|---|
| DC-A01 to DC-A11 | Not tested one by one. The panel and menus were judged as a whole, beside the approved pictures | Not kept in the repository | 1440, 390 | Both | Below Deck, menus | 3, 4, 5 | As there |

## Shared component assessment

- Reused: icons, portraits, one menu for every right click and More button.
- Missing shared components: none.
- Bespoke where a shared one exists: none seen.

## Words and composition

- Product terminology: right.
- Composition: holds with a seven-step Voyage, a three-line question and a one-block Page.

## Design decisions

None for the owner.

## Validation coverage

- Run: `workspace/tools/deck-press.cjs`, 6 of its 8 parts pass (6). `workspace/tools/module-press.cjs`, 60 of 60. `edit-menu.cjs` and `reports.cjs`, 26 of 26.
- Pressed: a seven-step Voyage and a Page of 14 blocks in 8 versions, recorded in a disposable Engine and read by the app's own readers, in a hidden browser at 1440 and 390, Midnight and Fieldnotes. The Engine was the author's build, copied. No heavy build was run.
- Keyboard: Shift-F10, arrows, into a submenu and back, Return, Tab through the panel, and Escape returning to where he was. All work.
- Not tested: the Mac's own menu on a Page's text, seen only through its unit test. The packaged app, a screen reader, live crew records, and a Voyage in a Mission.

## Engineering handoff

Fix 1 and 2 before landing, and 6 with them, since it is the check that covers this. The rest can follow.

## Independence

The reviewer wrote none of this. The same reviewer judged the design.

## Resolution

For the owning Job.
