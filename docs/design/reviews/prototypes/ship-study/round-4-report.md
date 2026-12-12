> Imported from `evidence/ship/review/round-4-report.md` in *Marlotte Canonical UX Integration v1.0* (archive sha256 `c45e7d480a8882ed5eec45c002dee8030ab1a796ff388ad90c846c0374fd45a1`).
>
> - Source sha256: `5d80f31746653648bb18db6b44d815655c41854baa7240f2dded1b7a6bcec832`
> - Import: curated: named lines redacted
> - Removed: the reviewer's local scratch paths on line 10, each replaced by `<reviewer scratch path>`
> - Status on import: evidence only: prototype review records, not UX review records and not design authority (see [README.md](../README.md))

# Ship study UX review, round 4

Reviewer: independent UX reviewer (subagent). Date: 2026-12-12.
Input: `rounds/round-4-brief.md`, the "Round 3" section of `rounds/dispositions.md`, `screens/`, `screens-round-3/`, and the running study at `http://127.0.0.1:8794/`, reloaded and Reset before each path.

**Verdict: approve with fixes.** Blocking: none. Major: one (R4-M1).

## How I reviewed

Every render was headless, using the Playwright headless shell, and no window was opened or brought to the front. My renders are under `<reviewer scratch path>` and my scripts under `<reviewer scratch path>`. I changed nothing in the study.

| Script | What it checks | Result |
|---|---|---|
| `node r4check.js` (supplied) | The R3-M1 paths and the Fieldnotes hover and selected fills | All as stated, no page errors |
| `node rv4a.js` | Every path from round 3, plus the @ and + composer menus, the Add crew pick and the Ship switch. Keyboard only, in Midnight and Fieldnotes at 1024. Focus after each step, the next Tab from a focused heading, and the heading's outline | 47 steps per theme. Every one lands on a sensible target, with no page errors |
| `node rv4b.js` | What the focused heading is on each view; whether it can be edited; heading levels; Tabs from a conversation heading to the composer | The page title is editable and takes typing (R4-M1). Heading levels are mixed (R4-m1). The composer is 4 Tabs from the conversation heading |
| `node rv4c.js` | Rail hover against selection in both themes; the keyboard focus ring on rail rows | Hover is now quieter than selection in Fieldnotes. The rail focus ring is visible in both themes |

I viewed these renders: `a-page-heading-Fieldnotes.png` and `d-hover-pages-Fieldnotes.png`.

## 1. R3-M1: verified, with one exception

The results were identical in both themes.

| Path | Focus afterwards |
|---|---|
| Rail places, a Voyage row, its Engine Room row, the return row | That rail row (Home for the return) |
| Rail + | Name field of the New Voyage view |
| Ship menu | Current Ship item |
| Ship menu, Escape | Ship button |
| Ship menu, switch Ship | Home |
| ⌘K | Search field |
| ⌘K, Escape | The element focused before ⌘K (Home) |
| ⌘K, pick a conversation | Its heading; the next Tab reaches Add crew |
| To picker | Current recipient |
| To picker, Escape | To button |
| To picker, pick | Composer |
| Conversation row | Heading |
| File row | Heading |
| Artifact row | Heading |
| Voyage Material row | Heading |
| Recent row for a page | The page title. Focus is correct, but the title is editable: see R4-M1 |
| New conversation, Discuss | Composer |
| Start a Voyage | Name field |
| Cancel | Composer |
| Start | The new Voyage's heading; the next Tab reaches the first Material row |
| Add crew | First candidate |
| Add crew, Escape or pick | Add crew button |
| @ button, Escape | @ button |
| @ button, pick | Draft, with "@First mate " inserted |
| + reference menu, Escape | + button |
| Workspace Add, Escape | Add |
| Workspace Add, pick | The new block's handle |
| Move a block with ArrowDown | Stays on the handle |
| Removing every block | Add |

## 2. The focus rule

**The rule serves keyboard users.**
- After an open, focus lands on the view's heading at the top of the viewport (a conversation heading sits at y 90–114 of 768). The next Tab reaches the view's first control.
- A screen reader would announce the heading as the new place. That is unverified: I did not run a screen reader.
- Restoring focus to the trigger when a popup closes is the standard pattern, and it now holds for every popup I reached.
- **No focus ring on a heading:** acceptable. The heading is not a control, it is the first thing on the view, and controls keep their 2px ring (`rgb(88,111,213)` in Fieldnotes, `rgb(143,162,247)` in Midnight). The exception is the editable page title; see R4-M1.

**Would the main input serve better anywhere?**
- **No for reading views:** pages, files, artifacts, the Voyage overview after Start, and an existing conversation opened from a list or ⌘K. You open those to read before you act. The composer is 4 Tabs below a conversation's heading, which is short.
- **Yes where you open something in order to type:** New conversation, Discuss, the Start sheet's Name field and New Voyage already do this. Keep them as the exceptions to the rule.
- **Not the page body:** a page is a reading view first, and putting a caret in it invites the same accidental-edit problem as R4-M1.

## 3. R3-m1: verified

- In Fieldnotes, hover on rail places and crew rows is now a 5% ink wash: `color(srgb 0.12 0.14 0.13 / 0.05)` on crew rows.
- The selected row keeps its green tint `rgb(223,234,226)`, its medium weight and its coloured icon.
- In `d-hover-pages-Fieldnotes.png`, the selected Conversations row clearly reads as current, and the hovered Pages row reads as a quieter grey.
- Midnight is unchanged and was already correctly ordered.

## 4. Findings

### R4-M1. Opening a page focuses its editable title, invisibly, and the next keystroke changes the title. Major (DC-A10, data integrity)

- **Seen at runtime** (`rv4b.js`): Enter on the "Navigation notes" row focuses the page's `<h1 contenteditable="true">` with its outline removed. Typing "x" turned the title into "xNavigation notes".
- In `a-page-heading-Fieldnotes.png` nothing shows that the title is being edited.
- The view-heading rule treats an editable field as a landmark. A keyboard user who opens a page and presses a letter, or Space to scroll, silently rewrites the page's title. That is an unintended change to user content.
- **Fix:** when the view's heading is editable, focus a non-editable landmark instead. The page's "Page · Edited by you 25 min ago" line, or the page view's container with `tabindex="-1"`, would do. Keep focusing the title only for a new page, where you open it in order to name it. If an editable title ever does take focus, give it the normal focus ring.

### R4-m1. View headings use mixed levels. Minor

- **Seen at runtime** (`rv4b.js`): the conversation title and the Workspace title are `<h2>`. Home, Conversations, Pages, Files, Artifacts, a page, a file, an artifact and the Voyage overview use `<h1>`.
- Since focus now lands on these headings, a screen-reader user would hear "heading level 2" for a conversation's title. That is unverified, since I did not run a screen reader.
- **Fix:** make each view's title an `<h1>`.

### R4-m2. The page view's actions come before the heading in Tab order. Minor

- From the focused page heading, Tab moves into the page text. Discuss and the Workspace toggle sit above the title, so they are reached only with Shift+Tab.
- The file view has the same order: Tab from the heading enters the code.
- This does not lose focus. It does make the view's actions harder to reach after an open.
- **Fix:** whichever landmark takes focus under R4-M1, put it before the action row in DOM order. Choosing the kind-and-date line, which sits above the actions, does that.

### Regressions

| Area | Result |
|---|---|
| Rail rows | The R2-M2 results hold. |
| Mention menu | The R2-M1 placement holds. |
| Rail focus ring | Unchanged in both themes. |
| Page errors | None in either theme. |
| Other regressions | Apart from R4-M1, which the new rule introduced, none found. |

## 5. Validation coverage

| Check | Coverage |
|---|---|
| Themes | Midnight and Fieldnotes at 1024 for every focus path. Hover in both themes. |
| Reduced motion | Not compared. |
| Screen reader behaviour | Unverified. Announcements are inferred from the DOM. |
| Text scaling | Not checked. |

## Summary

- **Verdict:** approve with fixes.
- **Blocking:** none.
- **Major:** R4-M1. Opening a page focuses its editable title without a visible ring, so the next keystroke silently edits the title. Focus a non-editable landmark for existing pages, and keep title focus for new pages.
