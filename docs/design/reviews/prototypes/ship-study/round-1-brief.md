> Imported from `marlotte-ship-study-review/rounds/round-1-brief.md` in the Ship study prototype's independent review archive, kept outside the repository (archive sha256 `89eab48db77fd9ac4a9f55feae12a580c71e2af75010c8ea8e3363d2289ff7f5`).
>
> - Source sha256: `bc04ac284d8b5801f5cb727de40e362afadd814800cb49fabb18d15d5aef833c`
> - Import: curated: named lines redacted
> - Removed: local paths on line 7, 10, 11, 12, 13, 16, 18, 19, 37: the home folder written as `~/`, and the reviewer's scratch folder as `<reviewer scratch>/`
> - Status on import: evidence only: prototype review records, not UX review records and not design authority (see [README.md](../README.md)). Links to renders, screenshots, validation logs and scripts point into the archive and do not resolve here

# Round 1: brief sent to the reviewer (verbatim)

---

Independent UX review of a disposable browser study of Marlotte's Ship experience. Judge the rendered flows, not the source. The study is the last focused Ship study before design documentation closeout; recommend corrections and removals, not new features.

What was asked (read first): ~/Development/marlotte-ship-study-review/brief.md

The standard:
- Craftsmanship contracts and acceptance checks: ~/Development/marlotte-craftsmanship-review/standard/ADDENDUM.md (DC01–DC09) and ACCEPTANCE.md (DC-A01–DC-A11).
- Repository review guide and editorial standard: ~/Development/marlotte/docs/design/ux-review.md, docs/design/editorial-restraint-amendment.md, docs/design/product-terminology.md.
- Working-environment contract (Ship, Voyage, Workspace, Ship material): ~/Development/marlotte/docs/amendments/A-003* and the working-environment documents it points to.
- Visual benchmark: the frozen, approved Voyage prototype at http://127.0.0.1:8793/index.html (URL params ?theme=midnight|fieldnotes&view=overview|conversation|workspace|engine&t=30) and its screenshots in ~/Development/marlotte-craftsmanship-review/screenshots/.

The study:
- Live at http://127.0.0.1:8794/ . Source in ~/Development/marlotte-ship-study/ (index.html, ship.js, ship-data.js, ship.css; styles.css is the prototype's stylesheet unchanged). Read the source only to confirm a rendering cause.
- The dark top bar ("Ship study, simulated", Reset, Midnight, Fieldnotes, Reduce motion) is study chrome, not product.
- Rendered evidence, 132 PNGs at deviceScaleFactor 2: ~/Development/marlotte-ship-study-review/screens/{midnight,fieldnotes}-{1440,1180,1024}-NN-<step>.png. Steps: 01 ship-home, 02 page-navigation-notes, 03 files, 04 file-navigation-rs (lines 25–35 selected), 05 discuss-lines-new-conv, 06 recipient-picker, 07 to-navigator-typed, 08 navigator-reply-1, 09 navigator-reply-2, 10 start-voyage-sheet, 11 new-voyage-overview, 12 voyage-conversation, 13 switch-voyage-engine, 14 engine-workspace, 15 return-to-ship, 16 ship-conversations, 17 ship-workspace (terminal after `git status`), 18 quick-open ("rece"), 19 ship-menu, 20 empty-ship (Field research), 21 crew-talk (Surveyor from the rail), 22 conv-addcrew.
- The script that made them: <reviewer scratch>/pw/ship.js (`node ship.js <outdir> <theme> <width> [height]`). A headless Chromium is at ~/Library/Caches/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-mac-arm64/chrome-headless-shell and playwright is importable from <reviewer scratch>/pw. Render headless only; never bring a window to the front. Write any renders of your own to <reviewer scratch>/ship-review-1/.

The key test from the owner: are orientation (which Ship, which scope, which Voyage, how to get back to Ship work, how to switch) and starting a conversation intuitive without instructions? Try it fresh: load the study, and without reading the source, try to talk to Navigator about a file, then make a Voyage from it, go to another Voyage and come back.

Design choices I want your view on, not just confirmation:
1. One rail that changes with scope: at Ship scope it lists Ship places; inside a Voyage its top becomes a return row ("‹ Marlotte" with the place you left as a caption) and the open Voyage expands into Conversation, Workspace and Engine Room. Is the scope legible? Is the return row discoverable?
2. Recipient: First mate by default; the composer's "To" control opens a portrait picker; @ mentions notify without adding; "Add crew" adds a participant. Are the three distinct enough?
3. Starting points for a conversation: the Ship Home composer, a crew row in the rail, "Discuss" on a page, file or artifact, "Discuss these lines" on a file selection.
4. "Start a Voyage" from a conversation opens an inline sheet (name, objective, bring-along links, crew) rather than a wizard. A conversation never becomes a Voyage by itself.
5. Ship material inside a Voyage is linked ("From Marlotte"), not copied.

Deliver:
- Answers to the five questions above and to the key test, with the screenshots that show it.
- A table of DC-A01..DC-A11: verdict (pass / fail / partial / not assessable) and the files that justify it.
- Findings ranked Blocking / Major / Minor: file, theme and width, what you saw, and the concrete fix. Read every visible string; wrong terms, redundant copy and clutter are findings.
- Which renders you actually looked at.
- A verdict: approve, approve with fixes, or reject.

Write your report to ~/Development/marlotte-ship-study-review/rounds/round-1-report.md. Change nothing else: not the study, not the prototype, not the repository.
