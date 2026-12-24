# Reviews: Pages that save by themselves, implementation

| | |
|---|---|
| Date | 2026-12-23 |
| Stage | `implementation` |
| Owning Job | The desktop/page-saving builder |
| Build | `desktop/page-saving` at `b9c429f2` |
| Reviewer | Two independent reviewers, one for UX and one for code and security. The builder filed this record from First mate's summary and the security reviewer's attack script, not from the full reports. Only the first finding's severity is the reviewer's |
| Input | First mate's brief, outside the repository |

## Summary

No words were lost and no version was overwritten. Notices that came by themselves moved the text he was writing. The checks on what may be saved without a press were long, and a script could still get past them.

## Verdict

Changes asked for, all listed below. First mate chose the security reviewer's simpler rule for saving without a press.

## Findings

| Finding | Severity | Issue | Correction |
|---|---|---|---|
| UXR-20261223-page-saving-1 | Major | On a short Page each failed save pushes the text down, 33 px at 1440 and 53 px at 390, and his next key pulls it back. A conflict and ⌘S on an untitled Page move it too | Nothing automatic moves the text |
| UXR-20261223-page-saving-2 | Minor | An untitled draft opened again and then titled shows Save for 10 seconds, then saves itself | Hide Save |
| UXR-20261223-page-saving-3 | Major | About 240 lines check that he wrote what is saved. A script gets past them in several ways, and before this change could already do worse by relabeling a button | Let a real edit permit one save of exactly what the editor shows, and claim no more than that |
| UXR-20261223-page-saving-4 | Major | A script that uses up the rate makes his draft say it couldn't be kept | Never say so of a draft that is kept |
| UXR-20261223-page-saving-5 | Major | Typing in a draft from an earlier run, or Cut and Paste from the menu, still leaves it needing a press | Save the whole Page as shown, and say so where a press is needed |
| UXR-20261223-page-saving-6 | Minor | Six picture parts of `pages-press.cjs` expect a draft that now saves. No check was found for the order `rescue()` keeps | Correct the parts, and name the check |

## What a script in the page can still do

This is the one list of what is accepted. A save by itself needs a real edit in the only editor on screen, and is of exactly what that editor shows. It does not show that he wrote it. So a script that is already running in the page can have these saved:

- Words it put in the editor, or a box it ticked, or a line whose kind it changed, with his next edit. It can also move his selection first, or swap what he pastes or drags in.
- The same in another Page, if it makes the editor name that Page, its current revision and its paragraphs.
- What he types somewhere else, if it makes that place the only editor on screen. An editor made see-through counts as on screen.
- Anything at all, with one press anywhere, if it puts a Save button under the pointer. This was so before Pages saved by themselves.

Each needs a press or an edit of his, one for each save, and saves without a press are held to six at once and then one in ten seconds. Each adds a version. None replaces one, and none goes over a version saved elsewhere unless a press is stolen.

These are refused, and `attack` in `workspace/tools/pages-press.cjs` holds them: a Page only opened; an edit, press or paste that a script made; other words, title, Page, revision, draft or paragraph ids than the editor shows, control characters and lookalike letters included; a second save from one edit; a hidden editor or a second one; a choice between two versions.

Added on `desktop/page-blocks`, and not reviewed yet. These count as an edit too: a press on a choice in a block's menu or on "+", Return while that menu is open, ⌘⇧↑, ⌘⇧↓ and Tab in the text, and a handle let go more than 4 px from where it was pressed. So is a choice under Turn Into in the Mac's own right-click menu, which only the app itself can send. So do ⌘B, ⌘I, ⌘E and ⌘⇧S or ⌘⇧X in the text, a press on the bar over a selection, and Return in its link field. Opening the menu, or the one under “Turn into”, does not. What goes out is still exactly what the editor shows. Since words can be bold, italic, struck through, code or a link, and are stored as Markdown, the preload now reads a stored paragraph with the workspace's own reader (`workspace/model/page-text.ts`, put into the preload when it is built) and compares each stretch of words with its styles and address. A script could already put a Save button under a press. Now it could put a menu's button there instead, which gets it less: only what the editor shows, once, and within the rate.

A link opens outside Marlotte only from a real press on it, or on its address in the bar over it. The preload passes on that one address, once, and only if it is the one under the press. The main process then opens it with the Mac's default app if it is an `http`, `https` or `mailto` address, and refuses every other kind (`desktop/page-link.cjs`). A script in the page could still change where a link goes just before a press, so a press can open an address the owner did not see. A link to a Page or a Voyage is stored as `marlotte:page/…` or `marlotte:voyage/…`, opens in the app, and never reaches the main process.

A paragraph can also be a heading of three sizes (`# `, `## `, `### `), a divider (`---`) or code between fences, all stored as Markdown. The preload compares the language written on a fence too. A Page saved earlier with one of these written out as text now shows it as that block. Its stored text does not change until it is edited.

While saving goes well the corner says "Saved" or nothing. It speaks when there is something to do or know: a Page with no title, a draft waiting for Save, a save that failed, or words still unsaved after three minutes.

### Two writers

First mate can save a Page too, and a save emits no event. Most of those saves come from First mate's session in this same app, which sees its own tool calls. Whatever knows of one calls `pagesChanged(id)`, on the desktop's crew host or as the `pages-changed` message to the window, and the window asks the Engine at once. Without that, it asks when he comes back to the window, when he opens a Page, and once a minute while the window can be seen. It never asks while hidden. Each question leaves a receipt that the Engine keeps for 90 days, so an hour in view is about 60. A session calls the hook only once the crew's own-session work joins this. Until then First mate's words can take a minute to show.

If he is in the middle of something when a newer revision is heard of, such as a menu or a save on its way, it is tried again each second without asking the Engine.

A newer revision of the open Page is joined into it (`workspace/model/page-join.ts`), before a save or when a save meets it. Changes to different blocks are joined. If both changed one block or the title, one took out a block the other changed, or both moved blocks, nothing is joined: the text stays as it is, and the save leads to the choice between two versions. Undo takes back only the owner's edits, and ends at a step that can't be joined.

The draft on this Mac then moves to the new revision in one write (`keep` with the revision it stood on). The host refuses that while a save may still be made, and while there are two versions to choose from.

When a save meets another edit, the desktop itself says whether the two join (`joinDraft` in the same file). If they don't, it files the conflict and the save permit ends, so nothing goes out until he chooses. Only that choice settles a filed conflict. If they do, no conflict is filed, and the preload keeps the permit: for what the editor shows, or, once he has left the Page, for the text as the desktop joined it. So words he leaves behind are joined and saved without a press, then or when the Engine is back. A join made on screen is told to the preload at once, which lets that text go out after he leaves only if the editor he edited shows it. The joined text can hold words First mate wrote, which the Engine already has.

### A draft left when the app closed

A draft that was on this Mac when the app closed saves or joins by itself when the app opens again and the Engine answers, without being opened. A real conflict, a draft with no title and a draft nobody permitted still wait for him.

- **The permit on disk.** When the preload passes on a draft to keep, it says whether the text is what his last edit left. The page's call has no such argument. The desktop then writes the SHA-256 of that exact Ship, Page, revision, title and text to `page-permits-v1/<draft>.json`, beside the drafts. The draft counts as his only while its text still has that name.
- **A crash.** The permit is written before the draft and names both the old text and the new, so either one is known. `killed at each step` in `desktop/tests/pages-main.cjs` stops the app at every write and on both sides of every save, and nothing is saved twice.
- **An older build.** The draft files have not changed, so one opens and saves them as before and never looks at the permits. Text it changes has no permit, and waits for Save when a newer build opens it. So do drafts it wrote itself.
- **What it does not stop.** A program running as the same user can write both files, as it could already write the drafts. A script in the page gains nothing beyond the list above.

## Not tested

Real macOS dictation and Writing Tools, and VoiceOver. The menu a right click opens is made and pressed in the packaged app, in a hidden window, and never drawn. The corrections have had no second review.

## Resolution

All six are corrected on `desktop/page-saving`, in the commit that adds this record.

1. A notice stands at the foot of the view, over room that is always there. `still` in `pages-press.cjs` measures the text through eight notices at 1440 and 390, on a short Page and at the end of a long one.
2. Once he edits a draft it saves by itself, so Save is hidden. `words from before` holds it.
3. The rule above replaced the checks.
4. A draft that something else saved or dropped gets a name of its own and is kept.
5. A draft he has only opened says "Draft on this Mac. Press Save to save this Page."
6. The parts are corrected. `never apart from the screen` moves a block on screen and checks it stays where it shows.

## Last recheck

Of `287a68ba`, by both reviewers. First mate made these three changes from their exact corrections, and nobody has reviewed them since:

- After a failed save, leaving the Page and coming back now tries again without waiting for him to type.
- One edit can no longer save two Pages when a script relabels the editor.
- At 1440 a notice covered half of the last visible line. The room kept for it is now `6em`.

The UX reviewer confirmed page-writing findings 1 to 4, and could not confirm 5. Not tested: carried-over words, the packaged app and VoiceOver.

Not reviewed since either: once Marlotte has stopped saving, no save goes out by itself or by a press, that notice stands in place of every other, and a comparison closes to show his text. A draft opened from Home as it is being saved opens its Page.
