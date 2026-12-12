> Imported from `evidence/ship/review/round-6-report.md` in *Marlotte Canonical UX Integration v1.0* (archive sha256 `c45e7d480a8882ed5eec45c002dee8030ab1a796ff388ad90c846c0374fd45a1`).
>
> - Source sha256: `00f616b47b46a977b76092d1630b2e66f2182108c515d724fe250c0d8aae5dba`
> - Import: curated: named lines redacted
> - Removed: the reviewer's local scratch paths on line 10, each replaced by `<reviewer scratch path>`
> - Status on import: evidence only: prototype review records, not UX review records and not design authority (see [README.md](../README.md))

# Ship study UX review, round 6

Reviewer: independent UX reviewer (subagent). Date: 2026-12-12.
Input: `rounds/round-6-brief.md`, the "Round 5" section of `rounds/dispositions.md`, and the running study at `http://127.0.0.1:8794/`, reloaded and Reset before each path.

**Verdict: approve.** Blocking: none. Major: none. R5-m1, R5-m2 and n1 are fixed in both themes, and nothing regressed. One new Minor finding remains (R6-m1), and it does not hold the study.

## How I reviewed

Every render was headless, using the Playwright headless shell, and no window was opened or brought to the front. My renders are under `<reviewer scratch path>` and my scripts under `<reviewer scratch path>`. I read `ship.js` and `ship.css` to see how the fixes work, and changed nothing in the study.

| Script | What it checks | Result |
|---|---|---|
| `node r4check.js` (supplied; identical to `scripts/round-6-checks.js`, checked with `diff -q`) | The round-5 checks, plus the new page caption, the landing's name after a rename, and the ring on click and on Tab | All as stated, no page errors |
| `node rv6a.js` | My round-4 and round-5 walk: 47 keyboard steps per theme in Midnight and Fieldnotes at 1024 | Diffed against round 5, the only change is the landing's name. The same elements take focus, and there were no page errors. Output in `ship-review-6/walk.txt` |
| `node rv6b.js` | The rv5b checks: landing per item and the next Tabs; x, Space, Backspace and Enter on an opened page; ⌘K terminal and page; New page; heading levels | Unchanged from round 5, apart from the landing names |
| `node rv6c.js`, `node rv6d.js` | Title and body reached by Tab and by mouse (Midnight) | Tab to the title shows the ring. A click shows none. The body shows no ring either way |
| `node rv6e.js`, `node rv6f.js` | Rail hover and focus ring; the typed mention menu | Identical to round 5 |
| `node rv6g.js` | In both themes: the accessibility tree of the page, file and artifact views; the terminal landing; click, Shift+Tab then Tab, and click again on the title; the new page caption through typing and emptying the title | See below |

I viewed these renders: `Fieldnotes-title-click.png` and `Midnight-new-page.png`.

## 1. R5-m1: verified

These results were the same in both themes:

| Step | Title outline |
|---|---|
| Click into "Navigation notes" | none, caret only (`Fieldnotes-title-click.png`) |
| Shift+Tab out, then Tab back | 2 px solid ring |
| Click again | none |
| Tab from the landing (Discuss, In Workspace, title) | 2 px solid ring |
| New page | 2 px solid ring (`Midnight-new-page.png`) |

The marker is set on `pointerdown` and cleared on `focusout`, so a later keyboard arrival shows the ring again. Title and body now behave the same way under the pointer.

## 2. R5-m2: verified in the accessibility tree; screen reader unverified

Playwright's accessibility snapshot of each opened view, the same in both themes:

| Item | Landing | Its contents |
|---|---|---|
| Page | group "Navigation notes" | Page · Edited by you 25 min ago |
| File | group "navigation.rs" | marlotte · app/src/shell |
| Artifact | group "Engine wire protocol" | Artifact · filed in Engine architecture · rev 4 |
| Terminal | group "Terminal in marlotte" | Your terminal · marlotte · ~/Development/marlotte |

The terminal row was read from the DOM after a ⌘K terminal pick, which focuses the command input rather than the landing. The name follows the title. A new page reads "Untitled page"; after I typed "Scratch" it read "Scratch"; after I deleted the text it read "Untitled page" again. The visible caption is unchanged. I did not run a screen reader, so the actual announcement is unverified.

## 3. n1: verified

A new page reads "Page · Created just now" (`Midnight-new-page.png`). After the first keystroke it reads "Page · Saved". It still reads "Saved" after the title is emptied, which is true, because the page was saved.

## 4. Findings

### R6-m1. A page's heading is named "Page title", not by its title. Minor (DC-A10; screen reader unverified)

The editable page title is `<h1 contenteditable aria-label="Page title">`. In the accessibility tree that is `heading "Page title" [level=1]` on every page, and the title text is only its content. In a list of headings, someone navigating by heading would likely hear "Page title" for every page rather than "Navigation notes". Files and artifacts are named by their title (`heading "navigation.rs"`, `heading "Engine wire protocol"`), so only pages differ.

This was already there in earlier rounds. My round-5 scripts logged "H1 Page title", but I read it as the field's label and did not look at the heading name. I found it this round by reading the tree.

The fix is routine: drop the `aria-label` so the heading takes its name from the text, and give the empty state `aria-placeholder="Untitled page"`. The landing group already carries the name, so nothing else changes. For the gpui build, the editable title's accessibility label should be the page's name, with "Page title" at most as its role description.

### Regressions

None. The keyboard walk matches round 5 step for step, apart from the landing names. The following also match round 5:
- Typing x, Space, Backspace and Enter on an opened page leaves it unchanged.
- From the landing, Tab reaches Discuss.
- Every view has one H1.
- The rail hover, selection and focus ring.
- The mention menu sits above the composer, and its pick inserts "@Navigator ".

No script hit a page error.

## 5. Validation coverage

| Check | Status |
|---|---|
| Keyboard walk, both themes, 1024 | Run (rv6a, rv6b, r4check) |
| Title ring: pointer, keyboard, New page | Run (rv6c, rv6d, rv6g, r4check) |
| The landing's accessible name in the accessibility tree, and its update on rename | Run (rv6g, r4check) |
| Screen reader announcement | Not run; unverified |
| Hover, focus ring, mention menu | Run (rv6e, rv6f) |
| Reduce motion, other widths | Not rerun; the changes don't touch them |

## Summary

**Verdict: approve.**

| ID | Severity | Finding |
|---|---|---|
| — | Blocking | None |
| — | Major | None |
| R5-m1, R5-m2, n1 | — | Verified fixed in both themes (R5-m2 in the accessibility tree; screen reader unverified) |
| R6-m1 | Minor | The editable page heading is named "Page title" rather than by its title. Drop the `aria-label`. This was already there in earlier rounds |
