> Imported from `evidence/ship/review/round-5-report.md` in *Marlotte Canonical UX Integration v1.0* (archive sha256 `c45e7d480a8882ed5eec45c002dee8030ab1a796ff388ad90c846c0374fd45a1`).
>
> - Source sha256: `dcf48c3e73c61c995138e1e2a831d1a0123888335092e24b8826d7b3b2dd852f`
> - Import: curated: named lines redacted
> - Removed: the reviewer's local scratch paths on line 10, each replaced by `<reviewer scratch path>`
> - Status on import: evidence only: prototype review records, not UX review records and not design authority (see [README.md](../README.md))

# Ship study UX review, round 5

Reviewer: independent UX reviewer (subagent). Date: 2026-12-12.
Input: `rounds/round-5-brief.md`, the "Round 4" section of `rounds/dispositions.md`, `screens/` (including `check-new-page-title.png`), `screens-round-4/`, and the running study at `http://127.0.0.1:8794/`, reloaded and Reset before each path.

**Verdict: approve.** Blocking: none. Major: none. R4-M1, R4-m1 and R4-m2 are fixed, and nothing regressed. Two Minor findings and one nit remain. None of them holds the study.

## How I reviewed

Every render was headless, using the Playwright headless shell, and no window was opened or brought to the front. My renders are under `<reviewer scratch path>` and my scripts under `<reviewer scratch path>`. I changed nothing in the study. I read `ship.js` (`settleFocus`, the `data-landing` captions) and `ship.css` (the round-4 rules) but did not edit them.

| Script | What it checks | Result |
|---|---|---|
| `node r4check.js` (supplied; identical to `scripts/round-5-checks.js`, checked with `diff -q`) | The landing paths, typing on an opened page, the Tab after the landing, New page focus and ring, heading levels, Fieldnotes hover | All as stated, no page errors |
| `node rv5a.js` | My round-4 walk, unchanged: 47 keyboard steps per theme in Midnight and Fieldnotes at 1024 | Every step lands where it did in round 4, except that pages, files, artifacts and Material rows now land on the caption. No page errors. Full output in `ship-review-5/walk.txt` |
| `node rv5b.js` | For each opened item, in both themes: the landing element, its outline, and the next Tabs. Pressing x, Space, Backspace and Enter on an opened page. Opening a terminal and a page from ⌘K. New page focus and ring. Heading levels on every rail view | See sections 1 to 3 |
| `node rv5c.js` | The page title and body reached by Tab: focus ring, caret | The title shows the 2 px ring. The body shows a caret and no ring |
| `node rv5d.js` | The page title and body clicked with the mouse | The title shows the ring on a mouse click too (R5-m1) |
| `node rv5e.js` | Rail hover against selection, and the rail focus ring, in both themes (my round-4 `rv4c.js`) | Identical to round 4 |
| `node rv5f.js` | Typing "@Na" in the composer: where the mention menu sits, and the pick | The menu is above the composer and clear of the rail in both themes. Enter inserts "@Navigator " and keeps focus in the composer |

I viewed these renders: `Midnight-page-landing.png`, `Midnight-page-title-tabbed.png`, `Fieldnotes-new-page.png` and `Midnight-title-mouse.png`.

## 1. R4-M1: verified

The results were identical in both themes.

| Path | Focus afterwards | Next Tab |
|---|---|---|
| Pages → first row (Navigation notes) | caption "Page · Edited by you 25 min ago" | Discuss |
| Home → Recent row (page) | the same caption | Discuss |
| ⌘K → "Navigation notes" | the same caption | — |
| Files → file | caption "marlotte · app/src/shell" | Discuss |
| ⌘K → file | caption "marlotte · crates/marlotte-fleet/src" | — |
| Artifacts → first row | caption "Artifact · filed in Engine architecture · rev …" | Discuss |
| Voyage → Material row | the file caption | — |
| ⌘K → "Terminal in marlotte" | the terminal's command input | — |
| Conversations → row, or ⌘K → conversation | H1 "Ship terminology" (not editable) | Add crew |

- **Typing on an opened page changes nothing.** With focus on the landing I pressed x, Space, Backspace and Enter. The title stayed "Navigation notes", the body length stayed 304 characters, nothing scrolled, and focus stayed on the caption.
- **The landing never lands on an editable element.** In every row of the table the landed element has `contenteditable` false. The ⌘K terminal pick is a new terminal, so focusing its command input is a deliberate target, like New conversation focusing the composer. Nothing runs until Enter.
- **New page focuses the title, and the title shows the ring.** The ring is a 2 px solid line in `rgb(143,162,247)` in Midnight and `rgb(88,111,213)` in Fieldnotes, with a 4 px offset. It is visible in `Fieldnotes-new-page.png` and in `screens/check-new-page-title.png`. Typed text goes into the title.
- **The caption has no focus indicator.** That is the same treatment the heading landing has had since round 3, and I accept it for the same reason: the landing is a place, not a control. It does nothing on Enter or Space, and the next Tab reaches the first action next to it. What a screen reader announces there is a separate question (R5-m2).

## 2. R4-m1: verified

Every rail view has exactly one H1: Home "Marlotte", Conversations, Pages, Files, Artifacts and Workspace. An opened conversation's title "Ship terminology" is H1. Sections below it are H2 ("Recent", "In Voyages", "marlotte"). In the renders, the size and weight are unchanged.

## 3. R4-m2: verified

From the landing caption on a page, Tab reaches Discuss, then In Workspace, then the title, then the body. On a file it reaches Discuss, then Add to Workspace, then the file contents. On an artifact it reaches Discuss, then In Workspace. Tab order now follows reading order on all three.

## 4. Findings

### R5-m1. The title's focus ring also shows on a mouse click, and only the title has one. Minor (composition)

`.ptitle:focus-visible` matches on any focus of a `contenteditable`, so clicking into the title of "Navigation notes" draws a full-width 2 px box around it (`Midnight-title-mouse.png`). Clicking or Tabbing into the body draws nothing, only a caret. On an existing page the title then looks like a form field, and title and body, the two parts of the same document, behave differently.

The ring is right for New page, where focus is placed for the person, and when the title is reached by Tab. Show it only then: for example, a class set by the New page action and by keyboard arrival, removed on pointer focus. Clicking into a title would then show the caret, as clicking into the body does. This is routine; the study owner can decide it without the product owner.

### R5-m2. The landing names the metadata, not the item. Minor (DC-A10; screen reader unverified)

The element that takes focus is the caption, so its text is what a screen reader would most likely announce on arrival: "Page · Edited by you 25 min ago", "marlotte · app/src/shell" or "Artifact · filed in Engine architecture · rev 2". None of these names the item: not "Navigation notes" and not "navigation.rs". A sighted person sees the title right below, but a screen reader user is told the kind and the age before learning what opened.

I did not run a screen reader, so the actual announcement is unverified. The fix is small: associate the landing with the item's name, for example `aria-labelledby` pointing at the title and then the caption. In the product, give the landing an accessibility label that starts with the item's name. Carry this into the gpui implementation notes. That build has its own accessibility tree, and this study cannot settle it.

### n1. A new, empty page says "Edited by you just now". Nit (DC04)

After New page, the caption reads "Page · Edited by you just now" before anything has been typed (`Fieldnotes-new-page.png`). Nothing was edited, so "Created just now" or no time at all is the truthful line.

### Regressions

None found. Compared with round 4:

- **The round-4 walk.** It is unchanged except for the intended caption landings: rail rows, Ship menu, ⌘K, To picker, Start a Voyage (Name, Cancel and Start), Add crew, the @ and + menus, and Workspace Add, move and remove.
- **The mention menu.** Typed "@Na" opens it above the composer (x 272–492, y 592–658), clear of the rail, which ends at x 240. The pick works in both themes.
- **Hover and focus.** Fieldnotes hover is still `color(srgb 0.12 0.14 0.13 / 0.05)` against the selected fill `rgb(223,234,226)`. Midnight hover is `rgb(27,41,54)` against selected `rgb(38,58,70)`. The rail focus ring is unchanged.
- **Page errors.** There were none in any script.

## 5. Validation coverage

| Check | Status |
|---|---|
| Keyboard paths, both themes, 1024 | Run (r4check, rv5a, rv5b, rv5c) |
| Typing after the landing | Run (rv5b, r4check) |
| Heading levels | Run (rv5b, r4check) |
| Focus ring on the title: New page, Tab, mouse | Run (rv5b, rv5c, rv5d) |
| Hover and selection, rail focus ring | Run (rv5e, r4check) |
| Mention menu placement and pick | Run (rv5f) |
| Screen reader announcement of the landing | Not run; unverified |
| Reduce motion, other widths | Not rerun this round; nothing in the change touches them |

## Summary

**Verdict: approve.**

| ID | Severity | Finding |
|---|---|---|
| — | Blocking | None |
| — | Major | None |
| R5-m1 | Minor | The title's focus ring also shows on a mouse click, and the body has none. Show it only for New page and keyboard arrival |
| R5-m2 | Minor | The landing caption does not name the item. Associate the title with the caption. Screen reader unverified |
| n1 | Nit | A new, empty page says "Edited by you just now" |
