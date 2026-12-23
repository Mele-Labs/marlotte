# UX review: The trial when it can't save or back up, implementation

| | |
|---|---|
| Date | 2026-12-23 |
| Stage | `implementation` |
| Owning Job | The `desktop/try` implementer |
| Build | `desktop/try` at `580e050f` |
| Reviewer | Review subagent of the dispatching session |
| Input | The dispatch prompt, kept as private crew evidence outside the repository |

The reviewer returned its findings to the dispatcher and filed nothing. The dispatcher sent the corrections to the owning Job, which wrote this record from them. It never saw the full report, so where the template asks for something it wasn't given, this record says so.

## Summary

What `scripts/try-marlotte` and its window say when writing can't be saved or backed up. The question a quit asks, "Quit without your latest words?", was approved as built. The alerts and the stopped window needed plainer words and fewer controls.

## Verdict

Not passed on to the owning Job in the template's terms. The quit question was approved. Four corrections were asked for.

## Findings

The corrections came without severities. The owning Job gave them the ones below.

### UXR-20261223-trial-stops-saving-1: A stopped window still offers Save

| | |
|---|---|
| Kind | Quality |
| Severity | Major |
| Surface | Pages, one Page and the list, once saving has stopped |
| Issue | Save and Discard draft stay, though neither can work, and the notice has the color of ordinary text |
| Evidence | Not passed on |
| Authority | Not passed on |
| User impact | The window offers something it can't do, and the warning is easy to miss |
| Correction | Hide both, and use the warning color, in the list too |
| Acceptance criteria | Neither button shows, and the notice is in the warning color on a Page and in the list |
| Design system gap | Not assessed |

### UXR-20261223-trial-stops-saving-2: The backup alert explains the machinery

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | Alert, a backup failed |
| Issue | It speaks of copies and gives a raw reason. It says the same whether Marlotte is open or closed, and doesn't say that a full disk puts new words at risk. |
| Evidence | Not passed on |
| Authority | Not passed on |
| User impact | He can't tell what is at risk or what to do |
| Correction | Title "Marlotte can’t back up your writing". Open: "Last backup: {time}. Marlotte keeps trying." On a full disk add "Your disk is full, so new words may not save. Make room now." Closed: "Last backup: {time}. Marlotte will try again when you open it." |
| Acceptance criteria | Those words, in those cases |
| Design system gap | Not assessed |

### UXR-20261223-trial-stops-saving-3: The stopped alert gives a technical reason, and speaks of a window that is gone

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | Alert, saving has stopped |
| Issue | It shows the reason and a folder path. After Marlotte has closed it still says that the window stays open. |
| Evidence | Not passed on |
| Authority | Not passed on |
| User impact | The path means nothing to him, and the sentence is untrue once it has closed |
| Correction | Log the reason. After closing, drop "The window stays open…". |
| Acceptance criteria | No reason or path in the alert, and no window mentioned after closing |
| Design system gap | Not assessed |

### UXR-20261223-trial-stops-saving-4: A refused stop claims to know why

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | `scripts/try-marlotte`, when the window won't close |
| Issue | It says that the window has words it can't save, which the script doesn't know |
| Evidence | Not passed on |
| Authority | Not passed on |
| User impact | He may look for words that aren't there |
| Correction | "Marlotte is still open. It may have words it can’t save. Copy them out, then quit its window." |
| Acceptance criteria | Those words |
| Design system gap | Not assessed |

## Art direction within DC09

Not reported by the reviewer. No art is affected.

## Craftsmanship checks

Not passed on.

## Shared component assessment

Not passed on.

## Words and composition

Findings 2, 3 and 4 are about words. The rest was not passed on.

## Design decisions

None passed on.

## Validation coverage

Not passed on. The owning Job has not seen either alert or the quit question on screen: tests run hidden and read their words.

## Engineering handoff

Correct all four.

## Independence

A subagent with its own context. Same session and model family, so independence is partial. The record is in the owning Job's words, from the corrections it was sent.

## Resolution

All four are corrected on `desktop/try`, in the commit that adds this record. That correction has not had an independent UX recheck.

| Finding | Status | What changed |
|---|---|---|
| 1 | resolved | Save and Discard draft are hidden and ⌘S sends nothing. The notice uses `--attention` on a Page and in the list. `pages-press.cjs` checks both at 1440 and 390, in both themes. |
| 2 | resolved | The words asked for. With no backup yet it says "Last backup: none." |
| 3 | resolved | The reason goes to the log only, and the sentence about the window is left out once it has closed. |
| 4 | resolved | The words asked for. |
