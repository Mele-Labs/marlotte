# UX review: the update window as it lands, and the app’s icon

| | |
|---|---|
| Date | 2026-12-24 |
| Stage | `implementation` |
| Owning Job | The self-update build |
| Build | `desktop/update-land`, `fee1b0ae` |
| Reviewer | `ux-reviewer` subagent |
| Input | The dispatch message, and the recheck at `0f167499` |

## Summary

The window can land. The icon needs its sails redrawn with smooth curves, which is a change to one file.

## Verdict

Approved with nonblocking refinements

## The window

`79b12afb` was already in `619776a4`, which the last recheck approved, and the window hasn’t changed since. Rendered again in its three forms, light and dark.

| Question | Answer |
|---|---|
| What is happening | Clear. “The update didn’t go through. Putting the earlier version back.” |
| Is anything lost | “Your work is safe.” is on every form |
| What is safe to do | There is nothing to press, and it says that Marlotte opens by itself in about a minute. Quit does nothing meanwhile, without a word. That’s right for a minute |
| When putting back fails | The window closes and a Mac dialog says “Marlotte couldn’t put the earlier version back. Your work is still on this Mac. Open Marlotte again to try once more.”, with Quit. Plain, and it claims no more than is known |

If it fails every time, the same words come back with no other way out. That can wait, but it should be known.

“Some of your changes aren’t saved yet” in the update popover is right too.

## Findings

### UXR-20261224-app-icon-1: The sails have torn edges and a hole

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | The app’s icon, in the Dock and Finder |
| Issue | The sails were traced from a small picture, corner by corner. Their edges are ragged, both peaks are lumpy, and there are specks of the background in the peaks. The wave is slightly stepped. |
| Evidence | The five sizes taken from the built app’s `marlotte.icns`, on light and dark. Clear from 256 up, just visible at 128, and lost at 32 and 16. |
| Authority | AD contracts on finish; the owner sees it in the Dock every day |
| User impact | The app looks unfinished before it opens. |
| Correction | In `desktop/icon.svg`, replace the two paths with the two below. Same shape, colours and place, with smooth curves. `workspace/design/art/emblem-dark.svg` has the same traced sails, so it should get the same paths; look at `emblem-light.svg` too. |
| Acceptance criteria | Smooth at 512 and 1024, with no specks, and the same silhouette. |
| Design system gap | No |

```svg
<path fill="#F8E8D1" d="M157 25C152 64 147 104 134 148C104 138 68 146 15 177C64 128 111 75 157 25ZM238 16C229 55 226 100 238 136C242 146 247 151 256 154C230 163 198 154 190 130C173 132 158 139 143 150C160 100 188 52 238 16Z"/><path fill="#65C5BC" d="M34 201C62 171 100 158 146 167C184 175 214 192 266 174C230 208 192 210 146 193C108 180 72 181 34 201Z"/>
```

## Art direction within DC09

| Contract | Result and evidence | Consequence | Correction and retest |
|---|---|---|---|
| AD01 to AD08 | The icon only, for finish. The silhouette, colours and Mac icon margin are right | app-icon-1 | The two paths, laid over the old shape: they follow it within the ragged edge |

## Craftsmanship checks

| ID | Result | Screenshot | Viewport | Theme | Component | Finding | Correction |
|---|---|---|---|---|---|---|---|
| DC-A01 to DC-A11 | Not tested one by one | Not kept in the repository | 380 by 170; icon at 16, 32, 128, 256 and 512 | Both | The window, the icon | app-icon-1 | As there |

## Validation coverage

| Area | Checked | How | Not checked, and why |
|---|---|---|---|
| The window | Three forms, light and dark | Hidden Chromium | The real window, the failure dialog, Quit and shutting down: read in the source only |
| The icon | The built app’s own file, and the new paths beside it | Pictures | The Dock itself. The app wasn’t opened |
| Screen reader | | | Unverified |

## Resolution

| Finding | Resolution | Commit |
|---|---|---|
| UXR-20261224-app-icon-1 | | |
