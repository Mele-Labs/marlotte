# UX review: the window while an update is put back

| | |
|---|---|
| Date | 2026-12-24 |
| Stage | `implementation` |
| Owning Job | The self-update build |
| Build | `desktop/self-update-app`, `31b2d80e` |
| Reviewer | `ux-reviewer` subagent, which also reviewed the update popover |
| Input | The dispatch message. The author's note on how to see it hadn't arrived; the page was rendered from `desktop/putting-back.cjs` instead |

## Summary

Showing a window is right, and so is having it lead back to the good version by itself. But its two lines leave out what he needs: that an update failed, that his work is safe, and how long this takes. Nothing in it moves, so it looks like the hang it was made to explain. The words are the fix.

## Verdict

Changes required

One Major, four Minor, none Blocking. The fix is a few lines in one file.

## What was asked

| Question | Answer |
|---|---|
| Does it say what is happening, and that nothing is lost? | Half of the first, none of the second (1) |
| Does a minute feel looked after? | No. A still window with no word about time (1) |
| Both themes | It follows the Mac's light or dark, not Marlotte's own theme. That is right here, as his theme can't be read safely before the folder is in order. Both are readable |
| Reduce Motion | Nothing moves today. What finding 1 adds must stop with it |
| Screen reader | Probably the title only (5). Unverified |
| Is the sentence after it clear? | In this commit, partly: the sidebar's foot says “Back on Build 1531”, and the reason shows only when he presses it. On `desktop/update-popover` it opens once by itself and says “Build 1532 didn’t start”, “Your work is safe. You’re on Build 1531 again.” and “Build 1532 won’t be offered again.” That is clear |
| Does it say what he can do next? | On `desktop/update-popover`, yes: OK, or Bring it back when data was set aside. Nothing else is asked of him, which is right |

So this must reach the app together with `desktop/update-popover` and `desktop/update-kinds`. Alone, the good version opens with only a small line at the foot of the sidebar, and none at all where the sidebar is folded (UXR-20261224-update-popover-3).

## Findings

### UXR-20261224-update-putting-back-1: The window says neither what went wrong nor that his work is safe, and stands still

| | |
|---|---|
| Kind | Quality |
| Severity | Major |
| Surface | The small window |
| Issue | “Putting Marlotte back… It opens by itself when it’s done.” He opened Marlotte and expected his Pages. It doesn’t say that an update failed, that nothing of his is lost, or that this can take a minute. Nothing on it moves: there are no animations in either form. |
| Evidence | Both forms rendered in light and dark at 320 by 100, the space inside the window. |
| Authority | The dispatch: does it say what is happening and that nothing is lost, and does a minute feel looked after. The owner on another wait: “it hung and I didn’t realize something was happening” |
| User impact | After ten seconds it looks frozen, at the moment he is most likely to fear for his work and force it to quit. |
| Correction | Three lines: “The update didn’t go through”, “Putting the earlier version back. Your work is safe.”, “Marlotte opens by itself. This can take a minute.” Under them a thin bar that moves without claiming a share. For `busy`: “Finishing the update”, “Your work is safe.” and the same last line. With Reduce Motion the bar stands still and the words are enough. All of it is CSS, so the window stays without script. Make the window as tall as this needs, about 170. |
| Acceptance criteria | Both forms say what is happening, that his work is safe and how long it can take. Something moves, except with Reduce Motion. |
| Design system gap | No |

### UXR-20261224-update-putting-back-2: In this commit the words are in Times

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | The small window |
| Issue | `-apple-system` alone isn’t known to Chromium, which falls back to a serif. |
| Evidence | Measured: the heading is 157 wide, the same as Times. `system-ui` is 168. Already corrected in `1d7ffdb5` on `desktop/update-kinds`, read in the source. |
| Authority | The Mac’s own type |
| User impact | It looks like an error page. |
| Correction | Land `1d7ffdb5` with this. |
| Acceptance criteria | The rendered heading isn’t a serif. |
| Design system gap | No |

### UXR-20261224-update-putting-back-3: There is something to press: Electron’s own menu

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | The Mac’s menu bar while the window shows |
| Issue | Marlotte’s menu is set only once the app opens (`main.cjs`, line 508). Until then Electron puts up its own, with Quit, Reload and developer tools. Command-Q is the first thing to try on a window that stands still, and the good version then doesn’t open by itself. |
| Evidence | Read in the source. Not run, so what Quit does to the updater is not known. |
| Authority | The commit: “There is nothing to press” |
| User impact | He ends up with no Marlotte and no word about it. |
| Correction | Set a menu with only the app’s name before the window shows, and hold back Quit until it has settled. |
| Acceptance criteria | While it shows, the menu bar offers nothing, and Command-Q changes nothing. |
| Design system gap | No |

### UXR-20261224-update-putting-back-4: If it can’t be put back, he gets the updater’s own words over a window that promises to open

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | The error dialog after a failure, or after 10 minutes |
| Issue | “Marlotte couldn’t open” with the raw error under it and Quit. The small window stays behind it, still saying that it opens by itself. |
| Evidence | Read in the source: `settle` rejects, `failed(error)` shows its message, and nothing closes the window. Not run. |
| Authority | UXR-20261224-update-popover-1: no raw updater text |
| User impact | Two messages that disagree, and nothing about his work. |
| Correction | Close the window first. Say: “Marlotte couldn’t put the earlier version back. Your work is still on this Mac. Open Marlotte again to try once more.” The raw words go to the log. Say the last part only if opening it again does try again. |
| Acceptance criteria | One message, in plain words, that says his work is there and what to do. |
| Design system gap | No |

### UXR-20261224-update-putting-back-5: A screen reader probably hears only the title

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | The small window |
| Issue | `role="status"` is there from the start, and what a page holds when it loads is not usually announced. The second line isn’t in it. The page has no language. |
| Evidence | Read in the markup. No screen reader was used. |
| Authority | `ux-review.md`, accessibility |
| User impact | He may hear “Putting Marlotte back” and nothing more. |
| Correction | Give the page `lang="en"`, put all the lines in one group, and name the window by the whole message: “The update didn’t go through. Putting the earlier version back.” Then listen once with VoiceOver. |
| Acceptance criteria | VoiceOver says what is happening and that his work is safe, without being asked. |
| Design system gap | No |

## Art direction within DC09

| Contract | Result and evidence | Consequence | Correction and retest |
|---|---|---|---|
| AD01 to AD08 | Not tested: no artwork, rightly | None | None |

## Craftsmanship checks

| ID | Result | Screenshot | Viewport | Theme | Component | Finding | Correction |
|---|---|---|---|---|---|---|---|
| DC-A01 to DC-A11 | Not tested one by one. The page was judged as a whole | Not kept in the repository | 320 by 100 | Light and dark | The small window | 1, 2 | As there |

## Shared component assessment

- A page of its own is right: nothing of Marlotte's can be loaded before it is put back.

## Words and composition

- Product terminology: right. “It” in “It opens by itself” has nothing clear to stand for.
- Visual composition: centred and calm. The heading repeats the window's title word for word.

## Design decisions

- Proposed refinements (not approved until the owner says so): None.
- New decisions needing the owner's approval: None.

## Validation coverage

| Area | Checked | How | Not checked, and why |
|---|---|---|---|
| The page, both forms, light and dark | Yes | Hidden Chromium, from the commit's own file | The real window with its title bar: that opens on the owner's screen |
| Timing | | The author's packaged test says it shows and the good build opens. Read, not run | A real minute |
| The message afterwards | Yes | Read in the source on both branches. The popover itself was pressed in its own reviews | The three branches joined |
| The menu, Quit and a failure | | Read in the source | Not run |
| Screen reader | | | Unverified |

## Engineering handoff

1 and 2 now, 3 to 5 with them. Land with the popover and the kinds.

## Independence

The reviewer wrote none of the build.

## Resolution

| Finding | Resolution | Commit |
|---|---|---|
| UXR-20261224-update-putting-back-1 | | |
| UXR-20261224-update-putting-back-2 | | |
| UXR-20261224-update-putting-back-3 | | |
| UXR-20261224-update-putting-back-4 | | |
| UXR-20261224-update-putting-back-5 | | |
