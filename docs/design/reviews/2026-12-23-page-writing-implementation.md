# UX review: writing a Page, implementation

| | |
|---|---|
| Date | 2026-12-23 |
| Stage | `implementation` |
| Owning Job | The desktop/page-writing builder |
| Build | `desktop/page-writing`. Pass 1: `075185c7`. Pass 2: `1f12f35f` |
| Reviewer | An independent UX reviewer for each pass. First mate filed this record from their reports |
| Input | First mate's brief, outside the repository |

## Summary

Writing holds up: every word typed stayed, the caret stayed put through saves, and long titles wrap. What remains is keeping his place after a save conflict.

## Verdict

Approved with nonblocking refinements. Pass 1 found three Major faults (Tab left the text, a long title was clipped, a save took focus) and four minor ones. Pass 2 confirmed the three Major fixes and did not retest the minor ones one by one.

A separate independent code review of `1f12f35f` accepted it. An earlier one had rejected `075185c7`, because words typed beside a to-do's box were lost while the Page said "Saved". The second ran 92 random editing sequences, comparing screen with draft or saved Page after each step, and 486 Select All cases, and found no lost words. `check-pages-desktop` passed 11 of 11 on the real Engine.

## Findings

Four from pass 2, and one from the code review. All are open and follow this change.

| Finding | Severity | Issue | Correction |
|---|---|---|---|
| UXR-20261223-page-writing-1 | Major | Choosing a version in Compare returns him to the first heading, scrolled to the top | Restore his block, offset and scroll; if the block is gone, the nearest |
| UXR-20261223-page-writing-2 | Minor | Compare is one-way: Escape does nothing, and reopening from Pages returns to the choice | Add "Keep writing", also on Escape, restoring his place |
| UXR-20261223-page-writing-3 | Minor | "Not saved" has the same green dot as a safe draft | Use the warning color |
| UXR-20261223-page-writing-4 | Minor | Up from the middle of the first line needs two presses to reach the title | Go to the title's last line, same column |
| UXR-20261223-page-writing-5 | Minor | `rescue()` compares blocks by position, so a page changed outside the editor's own commands can come back in the old order. Reached only by editing the page's elements by hand | Rebuild the blocks from the screen, in screen order |

## Not tested

Real macOS input methods, dictation and Writing Tools; dragging text with a real mouse; VoiceOver; the packaged app; 150% text in Midnight at 1440 and Fieldnotes at 390. The craftsmanship rows and art direction were not assessed one by one.

## Resolution

All five are corrected on `desktop/page-saving` in `bd1d4589`, each held by a check in `workspace/tools/pages-press.cjs` that failed before. For the fifth it is `never apart from the screen`. A draft with two versions now opens as his text with the notice, and shows both when he asks. Not yet confirmed by a UX reviewer.
