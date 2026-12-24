# UX review: the message box, what is new since the third review

| | |
|---|---|
| Date | 2026-12-24 |
| Stage | `implementation` |
| Owning Job | The message box build |
| Build | `desktop/composer-land`, `1b4460e8` |
| Reviewer | `ux-reviewer` subagent |
| Input | The dispatch message, the author’s pictures, and the ten rules for the first version |

## Summary

An ordinary command is still quick to read: what it’s for, the command, Allow once. Nothing extra shows unless the request has something extra. One row must change before it lands, because beside a Voyage it hides the command that ran.

## Verdict

Changes required

## What was asked

| Question | Answer |
|---|---|
| Is the card quick to read when it’s ordinary? | Yes for the request. The small print under it is too long (finding 21) |
| Full path, other fields, outside the folder, the plan’s own permissions | Right. Each shows only when it’s unusual |
| “Show the rest” in place of Allow once | Right |
| Hidden characters | Right. The marks name each one |
| A half-written message when a question lands | Right. The words stay where he was typing, and a Return already on its way sends nothing |
| Low windows | The answers and Stop stay in view. A long command shows less than one line in the author’s low 390 picture, with its length beside the heading. Acceptable at that size |
| Rules 1, 4 and 9 | Held in the box and the header. “Available” on Home in my pictures comes from the stand-in; the source gives Home the waiting state |
| Rule 10 | Finding 23 |

UXR-20261224-message-box-18 still shows: for “Always allow this command”, a long command is printed again below the buttons.

## Findings

### UXR-20261224-message-box-20: Beside a Voyage and at 390, a command that a hook allowed vanishes from its own row

| | |
|---|---|
| Kind | Quality |
| Severity | Major |
| Surface | First mate’s column beside a Voyage at 1440, and the conversation at 390: a finished command |
| Issue | The row reads only “A hook of yours allowed this, and may have changed it”. “May have run” and the command have no width left. |
| Evidence | Measured: the command’s part is 0px wide at 390, and also at 1440 in First mate’s column beside a Voyage, where the row runs 18px past the column too. In the wide conversation at 1100 it reads well. |
| Authority | The dispatch: a card that tells the whole truth |
| User impact | The one row that should make him look says nothing about what ran. |
| Correction | In the row: “A hook allowed it”. “May have run” already carries the doubt. Put the whole sentence, “A hook of yours allowed this, and may have changed it.”, inside the row when it’s opened. Also let the note shrink before the command does. |
| Acceptance criteria | At 390 and beside a Voyage, the row shows “May have run” and the start of the command. |
| Design system gap | No |

### UXR-20261224-message-box-21: The small print under an ordinary command is longer than all the rest

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | The request card, when it offers Always allow |
| Issue | `git status --short` has 46 words on its card, and 27 of them explain Always allow. The rule is said in words and again in code. At 390 it takes four lines. |
| Evidence | Three real commands pressed at 1440 and 390. |
| Authority | `editorial-restraint-amendment.md`; UXR-20261224-message-box-16 |
| User impact | He sees it dozens of times a day, and learns to skip the line that matters when it’s unusual. |
| Correction | “Any command that starts with `git status`, for Claude Code in this Ship’s folder. Saved as `Bash(git status *)` in .claude/settings.local.json.” For the whole Mac: “…for Claude Code on this Mac. Saved as `…` in ~/.claude/settings.json.” For everyone: “…for everyone in this Ship’s folder. Saved as `…` in .claude/settings.json.” For the session: “…until this conversation ends or Marlotte closes.” Use the same endings in a list. |
| Acceptance criteria | One line at 1440, and at most three at 390, for one ordinary rule. What it covers, how long, the rule and the file are all still there. |
| Design system gap | No |

### UXR-20261224-message-box-22: “Changed before it reached you: the command” isn’t a sentence

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | The request card and a question |
| Issue | It reads like a field name. |
| Evidence | Seen in both themes. |
| Authority | `editorial-restraint-amendment.md`, plain words |
| User impact | It’s a warning, and should be understood at once. |
| Correction | “The command was changed before it reached you.” With more: “The command and the time limit were changed before they reached you.” |
| Acceptance criteria | A whole sentence for one and for several. |
| Design system gap | No |

### UXR-20261224-message-box-23: The model and mode menus have their own outline

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | The message box’s menus |
| Issue | The chosen row uses `--control-border`, so Midnight draws an outline there and Fieldnotes a grey one. |
| Evidence | Read in `theme.css`, and seen in the pictures. |
| Authority | `design-ledger.md`, `fieldnotes-selection-edge` (owner, 10 Dec) |
| User impact | Two looks for one state. |
| Correction | Use `--selection-edge`. When `desktop/one-menu` is in, add `[data-own-menu]` to its one panel rule and drop the menu’s own shadow and corner. |
| Acceptance criteria | Green outline in Fieldnotes, none in Midnight, flat in both. |
| Design system gap | No |

## Art direction within DC09

| Contract | Result and evidence | Consequence | Correction and retest |
|---|---|---|---|
| AD01 to AD08 | Not tested: no new artwork | None | None |

## Craftsmanship checks

| ID | Result | Screenshot | Viewport | Theme | Component | Finding | Correction |
|---|---|---|---|---|---|---|---|
| DC-A01 to DC-A11 | Not tested one by one. The changed states were judged as a whole | Not kept in the repository | 1440, 1100, 390 | Both | The message box and the conversation | message-box-20 | As there |

## Words and composition

- Findings 20, 21 and 22 give the exact words.

## Validation coverage

| Area | Checked | How | Not checked, and why |
|---|---|---|---|
| The author’s check | `composer-press` 684 of 684 | Hidden Chromium on a staged build | |
| Cards | `git status`, a `cargo test` with two rules, and an edit, in the conversation and on Home, 1440 Midnight and 390 Fieldnotes; the finished rows at 390 and 1100 | The same | A real Claude Code request: no live calls |
| Kept through quitting | The author’s checks | A stand-in | Quitting the real app |
| The host’s tests | `own-session` 95 passed, 1 skipped; `rulings` 40 passed | Run in the copy | `own-role`; `conversation.cjs` ran no tests when started by itself |
| Screen reader | | | Unverified |

## Independence

I took no part in the build.

## Resolution

| Finding | Resolution | Commit |
|---|---|---|
| UXR-20261224-message-box-20 | | |
| UXR-20261224-message-box-21 | | |
| UXR-20261224-message-box-22 | | |
| UXR-20261224-message-box-23 | | |
