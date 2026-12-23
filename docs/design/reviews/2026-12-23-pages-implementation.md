# UX review: Pages in the desktop app, implementation

| | |
|---|---|
| Date | 2026-12-23 |
| Stage | `implementation` |
| Owning Job | The desktop/pages implementer |
| Build | `desktop/pages`. Pass 1: `3f08726..6f3464d`. Pass 2, the recheck: `6f3464d..ac54e49`. Pass 3, the second recheck: `ac54e49..cade1a0`. Pass 4, a narrow recheck: `cade1a0..af72200`. Pass 5, findings 21 and 22 only: `af72200..d8e8a29` |
| Reviewer | `ux-reviewer` subagent of the dispatching session, all five passes |
| Input | The five dispatch prompts, kept as private crew evidence outside the repository |

## Summary

Findings 21 and 22 are fixed at `d8e8a29`. A to-do keeps the tick it shows when several lines are pasted into it, and Enter at the start of a block leaves the block with its text. One Suggestion is new.

## Verdict

Approved with nonblocking refinements. Findings 18 and 23 are open and do not block. Nothing Blocking or Major is open.

## Findings

Findings 1 to 9 come from pass 1, 10 to 18 from pass 2, 19 to 20 from pass 3, 21 to 22 from pass 4 and 23 from pass 5. The contracts and `AGENTS.md` are engineering authority, outside the numbered steps of `authority.md`. The amendment and `principles.md` are step 1. Findings 1 to 17 and 19 to 22 carry their recheck result. Open findings come first.

### UXR-20261223-pages-18: Common marks are missed and undo steps can be large

| | |
|---|---|
| Kind | Quality |
| Severity | Suggestion |
| Surface | Page editor |
| Issue | `* `, `[ ] ` and `## ` stay literal while `- `, `[] ` and `# ` work. Nothing on screen mentions marks. Typing without a one-second pause is one undo step, however long: 118 characters went in one ⌘Z. |
| Evidence | Typed-mark runs; one steady run at 40 ms a key. |
| Authority | `docs/design/principles.md`, Native craftsmanship |
| User impact | People used to other editors miss some marks, and one ⌘Z can remove a paragraph. Redo brings it back. |
| Correction | Accept the three extra marks and end an undo step at a sentence or a length limit. |
| Acceptance criteria | The extra marks work, and a long steady paragraph undoes in parts. |
| Recheck at `cade1a0` | Open by the dispatcher's decision. Pasted `## ` lines are now read as headings. Typed marks were not rechecked, and pasted `* ` and `[ ] ` lines stay literal. |
| Design system gap | No |

### UXR-20261223-pages-23: Enter over a whole done to-do leaves an empty ticked item

| | |
|---|---|
| Kind | Quality |
| Severity | Suggestion |
| Surface | Page editor, to-dos |
| Issue | Select all the text of a done to-do and press Enter. The text goes, and an empty item that is still ticked stays above a new open one. A paste over the same selection leaves no tick. |
| Evidence | Pressed at `d8e8a29` on a to-do just ticked and one loaded as done. ⌘Z restores the text. |
| Authority | `AGENTS.md`, Architecture to keep: show the true state |
| User impact | Rare. An empty line shows as finished work. |
| Correction | When no text is left, leave no tick, as a paste does. |
| Acceptance criteria | Enter over all the text of a done to-do leaves two open empty items. |
| Design system gap | No |

### UXR-20261223-pages-21: A paste after ticking a to-do puts the old tick back

| | |
|---|---|
| Kind | Compliance |
| Severity | Major |
| Surface | Page editor, to-dos |
| Issue | Tick a to-do, then paste several lines into it: its text is no longer ticked. Untick it, then paste: it is ticked again. The paste uses the tick from when the block was last drawn. Ticks loaded with the Page are handled correctly. |
| Evidence | At `af72200`, pressed the tick box and pasted two lines: at the end after ticking, and at the end and the start after unticking. All three brought the old state back. Reopening the Page between the tick and a paste at the end gave the right result. A paste in the middle or over a selection straight after a tick was not run. `check.onchange` in `workspace/browser/page-drafts.ts` changes the document without drawing it again, and `onpaste` reads the old block (read in the source). This case was not run at `cade1a0`. |
| Authority | `AGENTS.md`, Architecture to keep: show the true state |
| User impact | Finished work shows as open, or open work as finished, and the person did not touch the tick. ⌘Z restores it. |
| Correction | Read the block from the current document when pasting. |
| Acceptance criteria | Tick or untick a to-do and paste at once: the original text keeps the state it showed. The press test covers both directions. |
| Recheck at `d8e8a29` | Fixed by `cd21e62`. Pressed the tick box, then pasted two lines at the start, middle and end, over the start, middle and end of the text, and over all of it, after ticking and after unticking, with plain lines and with to-do marks. The original text kept the state it showed every time, the caret followed the pasted text, and one ⌘Z restored it. Text pasted over all of a done to-do is not done, which is right. |
| Design system gap | No |

### UXR-20261223-pages-22: Enter at the start of a done to-do moves its tick

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | Page editor, to-dos |
| Issue | With the caret before "Oil the winch", ticked, Enter leaves a ticked empty item above and "Oil the winch" unticked. A paste at the same place now keeps the tick with the text. |
| Evidence | Enter at the start of a to-do stored as done, at `af72200`. The commit does not change how Enter splits a block (read in the source). |
| Authority | `AGENTS.md`, Architecture to keep: show the true state |
| User impact | Adding an item above a finished one reopens the finished one. |
| Correction | Follow the paste rule: at the start of the text, the new empty item is the one without a tick. |
| Acceptance criteria | Enter at the start of a done to-do adds an open item above it and leaves its tick alone. |
| Recheck at `d8e8a29` | Fixed by `cd21e62` for a to-do just ticked, just unticked and loaded as done: the open empty item goes above, the text keeps its tick, and one ⌘Z restores it. Enter at the start of a heading or quote puts an empty paragraph above it. That is right for the person: they are making room above, and the heading stays a heading. The caret stays at the start of the text that moved down, and one press of the up arrow reaches the new line. |
| Design system gap | No |

### UXR-20261223-pages-19: Paragraphs pasted after a list become list items

| | |
|---|---|
| Kind | Quality |
| Severity | Major |
| Surface | Page editor |
| Issue | After a pasted `- ` or `- [ ] ` line, every unmarked line becomes another bullet or to-do until the next mark. A blank line between them does not end the list. |
| Evidence | Pasted ordinary notes: "- Tide gauge", a blank line, then "We agreed to sail on Friday." The sentence became a bullet, and so did the one after it. A paragraph after a to-do became a to-do. `paste-notes` render at `cade1a0`. |
| Authority | WE-F05 (`docs/architecture/working-environment.md`); the owner's direction that Marlotte is a workspace for writing |
| User impact | Notes that hold a list come in wrong, and each paragraph after it has to be corrected by hand. |
| Correction | Continue a list only for lines pasted into a list that was already there. Once the pasted text has its own marks, an unmarked line is a paragraph, or at least one after a blank line is. |
| Acceptance criteria | Pasting a list, a blank line and a sentence gives a list and a paragraph. Three plain lines pasted into a list still make three items. |
| Recheck at `af72200` | Fixed by `af72200`. Sentences after a pasted list, to-do or heading are paragraphs, with or without a blank line, and also when pasted into a list item. Three plain lines still continue a bullet or to-do list. |
| Design system gap | No |

### UXR-20261223-pages-20: Previous and Next show when there is nothing to step to

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | Page, Choose a version |
| Issue | With one difference and both versions in view, "1 place differs" still brings Previous and Next. Pressing them only moves a tint between the two texts. They have the same border as the two version choices, so four boxed buttons stand together. At 390 the first press also adds a line to the bar and moves the text down. |
| Evidence | `c-short` and `c-one` renders at 1440 and 390 in both themes; measured positions of the bar. |
| Authority | `docs/design/editorial-restraint-amendment.md`, §14 |
| User impact | The decision competes with controls that do nothing useful on a short Page. |
| Correction | Show the two buttons only when a difference is out of view, or give them less weight than the choices. Keep the count. Reserve the line for the place at 390. |
| Acceptance criteria | A short conflict with one difference shows the count and two boxed buttons. The first press of Next at 390 does not move the text by itself. |
| Recheck at `af72200` | Fixed by `af72200`. One difference in view shows the count and the two choices only, in both themes at 1440, 1024 and 390. The steps appear when the difference starts out of view or a smaller window hides it, and then stay. The first press of Next at 390 scrolls to the place and adds no height. |
| Design system gap | No |

### UXR-20261223-pages-10: A double press on Discard draft erases the draft

| | |
|---|---|
| Kind | Compliance |
| Severity | Blocking |
| Surface | Page bar, Discard draft |
| Issue | The question replaces the button in place, and its own Discard lands under the pointer. A second press at the same point discards the draft at once. |
| Evidence | Pressed twice at the centre of "Discard draft". At 1440 and 390 the draft was gone and the list said "No Pages yet." At 1024 the centre landed on Keep, but the left half of the button was still Discard. Present in pass 1 and missed there. |
| Authority | `AGENTS.md`, Architecture to keep: nothing is lost silently; `docs/design/editorial-restraint-amendment.md`, §16 |
| User impact | A never-saved Page is lost for good. Discard has no undo. |
| Correction | Keep Discard out from under the pointer, for example by putting Keep first, and ignore a second press that belongs to the same double press. |
| Acceptance criteria | A double press anywhere on "Discard draft" leaves the draft in place at 1440, 1024 and 390. |
| Recheck at `cade1a0` | Fixed by `25964bc`. "Keep draft" takes the whole place of "Discard draft", and Discard sits on the line below. At 1440, 1024 and 390, double, triple and slow double clicks and held Enter and Space all kept the draft. A slow second click presses "Keep draft". The same presses on Save never chose a version, and on either version choice they made that one choice only. |
| Recheck at `af72200` | Still fixed after the redesign. The question, "Keep draft" and Discard share one line below the bar, and the old button's place stays empty. Double, triple, ten fast and slow clicks at the left, centre and right of that place, and held Enter and Space, all left the draft and the open question alone at 1440, 1024 and 390. Focus stays on "Keep draft", whose description is the question. Tab goes to Discard and then the title. |
| Design system gap | No |

### UXR-20261223-pages-11: The version choices are the quietest text on the page

| | |
|---|---|
| Kind | Quality |
| Severity | Major |
| Surface | Page, Choose a version |
| Issue | "Save my draft" and "Use the saved version" are 13 px text with no edge until hovered. Their explanations are 14 px. The second explanation then runs straight into the "Your draft" heading. |
| Evidence | `most-1440` and `most-390` renders in both themes; computed sizes. |
| Authority | `docs/design/principles.md`, Native craftsmanship: clear information hierarchy; the bordered buttons already used in `[data-journal] [data-needs]` and `[data-home-needs]` in `workspace/design/theme.css` |
| User impact | The one decision that replaces saved text does not look like something to press. |
| Correction | Use the established bordered button for both, with equal weight because neither is the safe default. Leave more space above the two versions. |
| Acceptance criteria | Both choices read as buttons without hovering, in both themes and at 390. |
| Recheck at `cade1a0` | Fixed by `02648c2`. Both choices have the bordered button and equal weight in both themes at 1440, 1024 and 390, with space above the versions. Finding 20 covers the new buttons beneath them. |
| Design system gap | No |

### UXR-20261223-pages-12: Several pasted lines become one block

| | |
|---|---|
| Kind | Quality |
| Severity | Major |
| Surface | Page editor |
| Issue | Pasting several lines keeps them all in one block. Three lines pasted into a list make one bullet, and pasted `# ` and `- ` lines stay as characters. |
| Evidence | Inserted text in a paragraph and in a bullet, then saved and reopened; `paste-list` render. Text was inserted by script, not through the system clipboard. |
| Authority | WE-F05 (`docs/architecture/working-environment.md`); the owner's direction that Marlotte is a workspace for writing |
| User impact | Bringing in existing notes means rebuilding every list by hand. |
| Correction | Split pasted lines into blocks, continue the current list and read the same marks as typing. Make the paste one undo step. |
| Acceptance criteria | Three lines pasted in a list make three items, and one ⌘Z removes them. |
| Recheck at `cade1a0` | Fixed by `1066a9c`. Lines pasted into plain text, a list, a to-do, a selection and the middle of a sentence became blocks, blank lines were dropped, and one ⌘Z removed each paste. A paste that is too large changes nothing and says so. Pasted by a scripted paste event. Finding 19 covers paragraphs after a list. |
| Design system gap | No |

### UXR-20261223-pages-13: Backspace does not leave a list or heading

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | Page editor |
| Issue | At the start of the first block, Backspace does nothing, even in an empty heading or bullet. In a later bullet it joins the item to the line above. |
| Evidence | Keyboard runs on a first bullet, an empty first heading and a second bullet. |
| Authority | `docs/contracts/app.md`, shared keyboard behaviour |
| User impact | The usual way out of a list or heading does not work, or merges two lines. |
| Correction | Let the first Backspace at the start of a bullet, to-do, heading or quote make it a paragraph. The next one joins. |
| Acceptance criteria | Backspace at the start of any marked block removes the mark first. |
| Recheck at `cade1a0` | Fixed by `47635e6`, for all four marked types when first and empty, and for a second bullet with text. |
| Design system gap | No |

### UXR-20261223-pages-14: Undo is lost on leaving a Page

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | Page editor |
| Issue | Going to the list and back clears the undo history, for a saved Page and for a draft. |
| Evidence | Emptied a Page, went back to the list, reopened it and pressed ⌘Z: the text stayed empty. |
| Authority | `docs/contracts/app.md`, shared keyboard behaviour |
| User impact | A mistake noticed after leaving cannot be undone. For a never-saved Page that text is gone. |
| Correction | Keep each Page's history until the window closes. |
| Acceptance criteria | ⌘Z works after leaving and reopening a Page in the same session. |
| Recheck at `cade1a0` | Fixed by `c1fcf01`. ⌘Z worked after leaving and returning, after a save, after both, and on a draft never saved. Discarding a draft still cannot be undone. |
| Design system gap | No |

### UXR-20261223-pages-15: A plain failed save does not say the text is safe

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | Page status |
| Issue | "Not saved. The Engine isn’t answering." omits that the draft is on this Mac. The unconfirmed and older-Engine messages both say it. |
| Evidence | `notsaved-off` renders and status text; the list called the same Page "Draft on this Mac". |
| Authority | `docs/design/editorial-restraint-amendment.md`, §17: errors give problem, impact and recovery |
| User impact | The most ordinary failure is the least reassuring. |
| Correction | Add "Your draft is safe on this Mac." when it is. |
| Acceptance criteria | All three failed-save messages say where the text is. |
| Recheck at `cade1a0` | Fixed by `23d1c99`: "Not saved. The Engine isn’t answering. Your draft is safe on this Mac." |
| Design system gap | No |

### UXR-20261223-pages-16: Search describes an older Engine in the old words

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | Ship Search |
| Issue | Search says "This Engine is older than Pages needs, so they aren’t in these results." and offers Try again. The list says the Engine needs an update and offers no retry. |
| Evidence | `old-search` renders at 1440 and 390. |
| Authority | `docs/design/editorial-restraint-amendment.md`, §17: errors give problem, impact and recovery |
| User impact | The same problem reads as two, and Try again cannot help. |
| Correction | Use the list's wording and drop Try again for this cause. |
| Acceptance criteria | Search and the list agree, and neither offers a retry that cannot work. |
| Recheck at `cade1a0` | Fixed by `30e7887`. Try again is gone for this cause and still offered when the Engine is not answering. |
| Design system gap | No |

### UXR-20261223-pages-17: On a long Page nothing points to the differences

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | Page, Choose a version |
| Issue | With twelve paragraphs and changes in the ninth and eleventh, the first screen shows two identical texts and no sign that anything differs. |
| Evidence | `conflict-long` renders at 1440 and 390. |
| Authority | WE-F05, explicit conflict handling |
| User impact | The person has to hunt before choosing, or chooses blind. |
| Correction | Say how many places differ above the texts, or fold long runs that match. |
| Acceptance criteria | The first screen says that the texts differ and how to reach the first place. |
| Recheck at `cade1a0` | Fixed by `9400883`. The first screen counts the places, and Previous and Next reach each one. The bar stays in view and covered no passage it moved to at any width. Finding 20 covers short Pages. |
| Design system gap | No |

### UXR-20261223-pages-1: Undo changes the wrong text

| | |
|---|---|
| Kind | Compliance |
| Severity | Blocking |
| Surface | Page editor |
| Issue | Pass 1: after a split, a join or a type change, ⌘Z left that change alone, moved to the title and deleted its last characters. |
| Evidence | Pass 1 undo runs at `6f3464d`. Recheck: the same three runs, plus title edits, typed marks, selection replacement and undo past a save. |
| Authority | `docs/contracts/app.md`, shared keyboard behaviour; `AGENTS.md`, nothing is lost silently |
| User impact | Undo destroyed text the person was not looking at. |
| Correction | Give each Page one undo history that covers text and structure. |
| Acceptance criteria | ⌘Z reverses the last change, wherever it was made, and puts the caret there. ⇧⌘Z restores it. |
| Recheck at `ac54e49` | Fixed by `2fb6bec`. Each step reversed the right change and the caret landed where the change was made. |
| Design system gap | No |

### UXR-20261223-pages-2: No lists, and typed marks stay literal

| | |
|---|---|
| Kind | Quality |
| Severity | Blocking |
| Surface | Page editor |
| Issue | Pass 1: there was no bulleted list, and `# `, `- ` and `[] ` stayed as typed characters. |
| Evidence | Pass 1 keyboard run. Recheck: typed marks, Enter, Enter on an empty item, list to-dos, save and reopen. |
| Authority | WE-F05 (`docs/architecture/working-environment.md`); the owner's direction that Marlotte is a workspace for writing |
| User impact | A plain list could not be written. |
| Correction | Add a bulleted list and turn typed marks into blocks. |
| Acceptance criteria | A list can be started, continued and ended from the keyboard, and survives a save. |
| Recheck at `ac54e49` | Fixed by `d54dc92` and `2fb6bec`. Undoing a mark leaves the characters literal, and they stay literal. |
| Design system gap | No |

### UXR-20261223-pages-3: ⌘S does nothing after a press on blank space

| | |
|---|---|
| Kind | Compliance |
| Severity | Blocking |
| Surface | Page editor |
| Issue | Pass 1: a press on blank space took focus out of the Page, and ⌘S then saved nothing and said nothing. |
| Evidence | Pass 1 run. Recheck: presses under and beside the text, then ⌘S. |
| Authority | `docs/contracts/app.md`, shared keyboard and focus behaviour |
| User impact | The person believes the Page is saved. |
| Correction | A press on blank space keeps or places the caret in the text. |
| Acceptance criteria | ⌘S saves after a press on blank space. |
| Recheck at `ac54e49` | Fixed by `ac54e49`. The caret stays in the Page and one ⌘S saves. At `ac54e49`, ⌘S from outside the Page still asks for a second press. The dispatcher has ruled that one press must save; `b8a5f1f` follows. Rechecked at `cade1a0`: one ⌘S saves with the focus in the sidebar. |
| Design system gap | No |

### UXR-20261223-pages-4: The version choice does not say what it will do

| | |
|---|---|
| Kind | Compliance |
| Severity | Blocking |
| Surface | Page, Choose a version |
| Issue | Pass 1: nothing said that one choice replaces the saved text, or that the other text becomes a separate Page. Changes were not marked, and at 390 the second choice was below the whole first text. |
| Evidence | Pass 1 and recheck conflict renders at 1440, 1024 and 390 in both themes. |
| Authority | WE-F05, explicit conflict handling |
| User impact | A person could replace saved work without knowing it. |
| Correction | State each outcome beside its choice, put both choices above the texts and mark what differs. |
| Acceptance criteria | Both outcomes can be read before either press, at every width. |
| Recheck at `ac54e49` | Fixed by `ac54e49`. Finding 11 covers how the choices look and finding 17 long Pages. |
| Design system gap | No |

### UXR-20261223-pages-5: Draft and Saved look alike

| | |
|---|---|
| Kind | Quality |
| Severity | Major |
| Surface | Page status, Pages list |
| Issue | Pass 1: "Draft on this Mac" and "Saved" had the same grey text. |
| Evidence | Recheck renders of the list and the Page in both themes. |
| Authority | `AGENTS.md`, Architecture to keep: show the true state |
| User impact | Unsaved work is easy to miss. |
| Correction | Give unsaved text its own mark. |
| Acceptance criteria | The two states differ by more than colour. |
| Recheck at `ac54e49` | Fixed by `ac54e49`: a dot and stronger ink, and heavier weight on the Page. |
| Design system gap | No |

### UXR-20261223-pages-6: Recovery wording leaves the person guessing

| | |
|---|---|
| Kind | Quality |
| Severity | Major |
| Surface | Page status, Pages list |
| Issue | Pass 1: an unconfirmed save did not say the text was safe or that trying again was harmless. The list showed the title twice without a reason. An older Engine offered only Try again. |
| Evidence | Recheck renders of an unconfirmed save, an unavailable Engine and an older Engine. |
| Authority | `docs/design/editorial-restraint-amendment.md`, §17: errors give problem, impact and recovery |
| User impact | The person fears losing or duplicating a Page. |
| Correction | Say that the text is safe, that a retry makes no second copy and that the Engine needs an update. |
| Acceptance criteria | Each state says what happened, what is safe and what to do. |
| Recheck at `ac54e49` | Fixed by `ac54e49` on the Page and in the list. Findings 15 and 16 cover two messages it did not reach. |
| Design system gap | No |

### UXR-20261223-pages-7: Search ignores drafts without saying so

| | |
|---|---|
| Kind | Quality |
| Severity | Major |
| Surface | Ship Search |
| Issue | Pass 1: a title that exists only in a draft gave "No results match". |
| Evidence | Recheck: the same search, with the draft still open. |
| Authority | WE-F06 (`docs/architecture/working-environment.md`), truthful discovery |
| User impact | The person concludes that the Page is gone. |
| Correction | Search drafts, or say they are not searched. |
| Acceptance criteria | A person with drafts is told Search does not cover them. |
| Recheck at `ac54e49` | Fixed by `9698a88`: "Drafts on this Mac aren’t searched." shows whenever there is a draft. |
| Design system gap | No |

### UXR-20261223-pages-8: Filters take three rows at 390

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | Ship Search |
| Issue | Pass 1: filters took 136 px, mostly zeros, with Pages last. |
| Evidence | Measured again: one 44 px row of All, Pages and Decisions at 390. |
| Authority | `docs/design/editorial-restraint-amendment.md`, §14 |
| User impact | Results start low on a narrow window. |
| Correction | Hide empty types and put Pages near the front. |
| Acceptance criteria | One row at 390 for a Ship with few record types. |
| Recheck at `ac54e49` | Fixed by `9698a88`. |
| Design system gap | No |

### UXR-20261223-pages-9: Placeholder colour is not from the theme

| | |
|---|---|
| Kind | Compliance |
| Severity | Minor |
| Surface | Page title and text |
| Issue | Pass 1: the browser's own grey, about 3.9:1 in Midnight and 4.2:1 in Fieldnotes. |
| Evidence | Computed colours in both themes; ratios calculated from them. |
| Authority | `docs/design/token-reconciliation.md`, theme inks |
| User impact | The prompt to write is faint. |
| Correction | Use the secondary ink. |
| Acceptance criteria | At least 4.5:1 in both themes. |
| Recheck at `ac54e49` | Fixed by `ac54e49`: about 8.5:1 in Midnight and 7.0:1 in Fieldnotes. |
| Design system gap | No |

## Art direction within DC09

Pages shows no illustration, portrait or curated set. The rail's crew portraits are unchanged by this work, so AD01 to AD08 have nothing to judge here.

| Contract | Result and evidence | Consequence | Correction and retest |
|---|---|---|---|
| AD01 Illustration language | Not tested: no art on this surface | None | None |
| AD02 Environmental artwork | Not tested: no art on this surface | None | None |
| AD03 Lighting and color | Not tested: no art on this surface | None | None |
| AD04 Character consistency | Not tested: no art on this surface | None | None |
| AD05 Brand composition | Not tested: no art on this surface | None | None |
| AD06 Visual hierarchy | Not tested: no art on this surface | None | None |
| AD07 Collection coherence | Not tested: no art on this surface | None | None |
| AD08 Customization independence | Not tested: no art on this surface | None | None |

## Craftsmanship checks

Screenshots are the reviewer's own renders, kept as private crew evidence outside the repository. "Both" means Midnight and Fieldnotes.

| ID | Result | Screenshot | Viewport | Theme | Component | Finding | Correction |
|---|---|---|---|---|---|---|---|
| DC-A01 | Pass | `list`, `page`, `saved`, `most` | 1440, 390 | Both | List, Page, Choose a version | None | None |
| DC-A02 | Pass for the selected Pages row; the count cases do not apply, as the row has no count | `list`, `page` | 1440 | Both | Rail | None | None |
| DC-A03 | Not tested: this work does not change crew rows | | | | | | |
| DC-A04 | Not tested: Pages asks no Sitting questions | | | | | | |
| DC-A05 | Pass: long titles, warnings and both versions wrap. The bar that counts differences covers no passage it moves to | `many`, `search`, `conflict-long`, `old-page`, `c-long` | 1440, 1024, 390 | Long titles in Fieldnotes in pass 2 and both in pass 1; conflicts and warnings in both | List, Search, Choose a version | None | None |
| DC-A06 | Not tested: no Voyage overview or thread here | | | | | | |
| DC-A07 | Pass for contextual controls: the type menu and "+ Add block" appear on hover or focus. Panes were not resized | `no-hover`, `select-focus`, `add-focus` | 1440 | Midnight | Page editor | None | None |
| DC-A08 | Pass at `af72200` for the choices, long Pages and short Pages | `c-long`, `short`, `single`, `shrunk` | 1440, 1024, 390 | Both | Choose a version | 11, 17 and 20 resolved | None |
| DC-A09 | Not tested: no review or revision counts here | | | | | | |
| DC-A10 | Pass at `cade1a0` for undo after leaving and for leaving a list. Keyboard-only create, save, return and reopen passed in pass 2. Reduced motion passed in pass 1 and was not repeated. The theme was not switched while a Page was open | `kb`, `c-kb` | 1440 | Midnight | Page editor | 13 and 14 resolved | None |
| DC-A11 | Done: this record, on the running interface in headless Chromium | All | 1440, 1024, 390 | Both | All | 10 to 23 | 18 and 23 open |

## Shared component assessment

- Reused: the rail row, page heading, Ship Search and its filters, the focus ring and the theme inks.
- Missing shared components: none.
- Bespoke where a shared one exists: none at `cade1a0`. The version choices now use the established bordered button (finding 11).

## Words and composition

- Product terminology: passes. Page, Pages, Engine, Voyages and "this Mac" are used correctly, and neither Job nor Fleet appears.
- Editorial quality: the main surface says little and says it plainly. The failed-save and Search messages now match the rest. The unconfirmed row in the list is long, but it explains a duplicate title, so it earns its length.
- Visual composition: the text leads and the controls recede. The Page at rest shows nothing it did not show at `ac54e49`. The question about discarding reads from left to right as a question and its two answers, on one line at 390 too. The gap it leaves in the bar looks like spare space. "Different" still helps when most blocks differ, because neighbouring changes share one mark. It shows where to look, not which words changed. A short version choice is quiet again.
- Interaction quality: undo, lists, Backspace and double presses work as expected, and one ⌘S saves with the focus in the sidebar. Repeat clicks after "Discard draft" doing nothing is better than closing the question, because the person sees the question they caused. When a paste splits a done to-do in the middle, both halves of the old text staying ticked is what a person would expect: neither half was reopened. Findings 18 and 23 remain.
- Saving status: calm. During steady typing "Keeping a draft…" stays still, then becomes "Draft on this Mac" about a second after the last key. Nothing beside it moves. Changes made while typing are marked not to be announced.
- "+ Add block" and the type menu: both can be reached with Tab, show the focus ring and become visible on focus. Both have names in the accessibility tree while hidden from sight.
- Editorial pass: the inputs name none. The commits show one in effect, since `ac54e49` rewrites the status, conflict and Engine messages.
- First mate communication: not applicable.

## Design decisions

- Existing approved requirements applied: durable drafts, meaningful revisions and explicit conflict handling (WE-F05); visible keyboard focus. An explicit Save fits these, and no source found requires saving automatically.
- Judged acceptable: the title and text show a caret and no ring, because the caret marks where the keyboard is.
- Proposed refinements (not approved until the owner says so): none.
- New decisions needing the owner's approval: none.

## Validation coverage

| Area | Checked | How | Not checked, and why |
|---|---|---|---|
| Themes | Midnight and Fieldnotes | Renders of the list, Page, conflict, failure and Search | Switching theme with a Page open |
| Widths | 1440, 1024 and 390 | Renders and measured filter positions | Other widths |
| Interaction states | New, draft, saved, saving failure, unconfirmed, older Engine, conflict, discard. Pass 3 repeated all but unconfirmed, and added a paste that is too large | Pressed in headless Chromium over the repository's fake Engine | The packaged app and a real Engine. The Edit menu's Undo and Redo were read in `desktop/main.cjs`, not pressed. An unreadable draft was read in the source only |
| Assembled composition and long content | Yes | Ten Pages, a long title, a twelve-paragraph conflict | Very long Pages |
| Visible copy | Every string on the renders above | Read on the renders and in the page text | None known |
| Contrast | Placeholders in both themes | Computed colours, ratios calculated | Other pairs, judged by eye only |
| Keyboard and focus | Create, save, return, reopen, undo, lists, type menu, "+ Add block", version choices. Pass 3: held Enter and Space, ⌘S from the sidebar, Tab to Previous and Next | Keyboard only, with focus read after each press. The app's own ⌘S gate runs outside the renders: its repository test passed here | Search was opened with the pointer. Input methods were not tried. The system clipboard was not used: pastes were scripted |
| Names and roles | Page and Choose a version | Accessibility tree snapshot | List and Search |
| Screen reader | No. The tree names "Previous difference" and "Next difference" in a "Differences" group, and each press puts the place and its text in a polite live region | Accessibility tree and page text | What is spoken is unverified unless the owner checked it with VoiceOver |
| Text scaling | Stand-in only | 720 and 512 px wide windows for 200%: no sideways overflow | Real text scaling is not honoured yet |
| Reduce Motion | Pass 1 only | No transitions in Pages with reduced motion on | Not repeated since |

The builder's `workspace/tools/pages-press.cjs` also passed on the reviewer's own stage at all five commits. The four paste expectations changed in `af72200` are right for the person, and none was weakened: text pasted over a whole done to-do is not done, an unmarked line after a marked one is a paragraph (two cases), and the caret's label follows from that. The discard checks became stricter. At `d8e8a29` the tick checks press the real tick box first and cover findings 21 and 22.

## Engineering handoff

1. Finding 18 stays open by the dispatcher's decision.
2. Finding 23 is optional.
3. No recheck is needed before landing.

## Independence

Subagent. The reviewer worked from the diffs, the contracts and its own stage in its own checkout, and pressed the interface itself. It did not see the implementer's conversation. The dispatch named the areas to look at hardest and one known issue. The builder's screenshots were not used as evidence.

## Resolution

The reviewer confirmed findings 1 to 9 as resolved at `ac54e49`, 10 to 17 at `cade1a0`, 19 and 20 at `af72200`, and 21 and 22 at `d8e8a29`. The owning Job fills in 18 and 23:

| Finding | Status | Commit |
|---|---|---|
| 1 | resolved | `2fb6bec` |
| 2 | resolved | `d54dc92`, `2fb6bec` |
| 3 | resolved | `ac54e49` |
| 4, 5, 6, 9 | resolved | `ac54e49` |
| 7, 8 | resolved | `9698a88` |
| 10 | resolved | `25964bc` |
| 11 | resolved | `02648c2` |
| 12 | resolved | `1066a9c` |
| 13 | resolved | `47635e6` |
| 14 | resolved | `c1fcf01` |
| 15 | resolved | `23d1c99` |
| 16 | resolved | `30e7887` |
| 17 | resolved | `9400883` |
| 18 | open | Left open by the dispatcher's decision |
| 19, 20 | resolved | `af72200` |
| 21, 22 | resolved | `cd21e62` |
| 23 | open | |
