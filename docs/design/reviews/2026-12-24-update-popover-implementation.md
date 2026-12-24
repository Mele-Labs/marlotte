# UX review: the update popover, implementation

| | |
|---|---|
| Date | 2026-12-24 |
| Stage | `implementation` |
| Owning Job | The update popover build |
| Build | `desktop/update-popover`, `c626f6b7` |
| Reviewer | `ux-reviewer` subagent |
| Input | The dispatch message, and the design ledger's Update channel rulings 8 to 10 |

## Summary

This looks and behaves like a finished part of the app: one row, one small popover, one main button, and true progress. The calm path is ready. The worried path isn't. When an update fails he may not be told, and in two of three cases he isn't told that his work is safe. The real updater's messages would also reach him as they are, and they read like a log.

## Verdict

Changes required

Four Major findings, no Blocking. They are mostly words, one popover that opens by itself, and one change to what the updater sends. None needs the owner.

## Can he tell in five seconds that his work is safe?

| Moment | Answer |
|---|---|
| The build didn't start, data untouched | Yes, once he opens the popover (findings 2 and 3) |
| It didn't start, and data is set aside | No (finding 2) |
| It didn't start, and data has to go back | No (finding 2) |
| Going back | Nearly. “What's set aside stays on this Mac” is true and there, but last (findings 4 and 5) |
| The download failed | Yes. It says which build he has, and nothing was replaced. The words need finding 1 |

## Do the parts left out show as gaps?

- “When I quit”: no. Update and restart waits by itself, so nothing seems missing.
- Previews: no. Nothing hints at them.
- Offline: yes, for builds that come over the network. A check that fails would show the updater's own text (finding 1).

## Findings

### UXR-20261224-update-popover-1: The Mac app will show him the updater’s own error text

| | |
|---|---|
| Kind | Quality |
| Severity | Major |
| Surface | A failed check, download or install |
| Issue | The popover prints whatever sentence the updater sends. The stand-in sends friendly ones. The real updater sends “sha256 mismatch: the manifest says 9f2c…, the zip is 01ab…”, “not enough disk space at /Users/…/updates: 512000000 bytes needed, 120000000 free” and “check failed: error sending request for url (…)”. |
| Evidence | `err-sha`, `err-space`, `err-net`, `err-check`: the formats in `error.rs` on `desktop/self-update-app` (`ab5ef157`), with sample values, sent through the stand-in. `helper.rs` passes them on as text. |
| Authority | AGENTS.md, Words; `editorial-restraint-amendment.md`; the owner, “Why does it feel like the app is a hack still” |
| User impact | The first real failure looks like a developer tool, and doesn’t say what to do. |
| Correction | Have the updater send the kind of failure, which it already knows, and write one sentence for each here: “There isn’t room for Build 1533. Free up about 400 MB and try again.” “The download stopped. Try again to carry on from there.” “Marlotte couldn’t look for a newer build. Try again later.” “Build 1533 arrived damaged, so it wasn’t installed. Try again.” Anything else: “The update didn’t go through. You’re still on Build 1531.” The original text stays in the log. |
| Acceptance criteria | Each kind the updater can send shows a sentence with no path, hash, byte count or address, checked against the updater’s own list. |
| Design system gap | No |

### UXR-20261224-update-popover-2: A failed update doesn’t say his work is safe in two of its three forms

| | |
|---|---|
| Kind | Quality |
| Severity | Major |
| Surface | The popover after a build that didn’t start |
| Issue | With data set aside: “The data you had before is set aside on this Mac.” It doesn’t say that what he is looking at now is an older copy, that nothing is lost, or what Bring it back will do. Where the data has to go back: “can’t open your data until it’s put back the way it was”, with no word that it is safe. Only the plain form reassures: “Your data is on this Mac, and none of it was removed.” |
| Evidence | `rec-aside`, `rec-returns`, `rec-plain`. In the updater, data stays set aside only when he went back, the older build didn’t start, and something changed since (`take_data_back` in `lib.rs`). |
| Authority | The dispatch’s test: safe or not, in five seconds. AGENTS.md, show the true state |
| User impact | At the worst moment he sees Pages missing and reads that his data was moved somewhere. He could take that as loss. |
| Correction | Put safety first, in the same place each time. Set aside: “Nothing is lost. You’re seeing an older copy of your work. The newer one is on this Mac.”, then Bring it back. Has to go back: “Your data is safe on this Mac, but Build 1531 can’t open it yet.”, then Put it back. Plain: “Your work is safe. You’re on Build 1531 again.” |
| Acceptance criteria | In all three forms the first sentence under the heading says the work is safe. The set aside form says that what shows now is older. |
| Design system gap | No |

### UXR-20261224-update-popover-3: A failed update can go unseen

| | |
|---|---|
| Kind | Quality |
| Severity | Major |
| Surface | The row at the foot of the sidebar |
| Issue | The app closes, opens again on another build, and the only sign is a line at the foot of the sidebar, “Back on Build 1531”. With the sidebar folded at 1440, or in a narrow window where it starts closed, there is no sign at all. |
| Evidence | `recovered-first-sight` at 390, `recovered-rail-folded` at 1440, both themes |
| Authority | AGENTS.md, nothing is rolled back silently |
| User impact | He can work for days on the old build, or on an older copy of his data, without knowing. |
| Correction | After a build that didn’t start, open this popover once by itself when the app opens, wherever the sidebar is. Once he has answered it, the row is enough. Nothing else here should open by itself. |
| Acceptance criteria | After a failed start the popover shows at 1440 with the sidebar open and folded, and at 390, without a press, and doesn’t return once answered. |
| Design system gap | No |

### UXR-20261224-update-popover-4: Going back doesn’t say that he can’t return to this build

| | |
|---|---|
| Kind | Quality |
| Severity | Major |
| Surface | “Go back to Build 1528?” |
| Issue | Once the older build has started, the updater never offers the one he left again and no longer keeps it. Data set aside then waits for a build newer than the one he left. The question says only “A build that can open it can bring it back”. |
| Evidence | `goback-1440`. `settle` in `lib.rs` at `ab5ef157` skips the build left and clears the previous one; its notes on `revert` say the same. Read in the source, not seen on a real update |
| Authority | AGENTS.md, explicit outcomes; the brief, “what exactly gets set aside” |
| User impact | He may go back for a quick look, expecting to come forward again, and find his latest Pages out of reach until the next build. |
| Correction | Say it above the buttons: “Build 1531 won’t be offered again. What’s set aside stays on this Mac until a newer build can open it.” With nothing set aside, the first sentence alone. The same first sentence belongs with a failed update: “Build 1533 won’t be offered again.” |
| Acceptance criteria | Before he agrees, he has read that this build won’t come back, and when the data set aside can. |
| Design system gap | No |

### UXR-20261224-update-popover-5: What gets set aside is counted, not named

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | The list in the going back question |
| Issue | “2 Pages” and “1 Voyage” don’t say which. “Changes that Marlotte can’t count” can be the only line, and then says nothing he can weigh. That it all stays on this Mac comes last, under up to seven lines. |
| Evidence | `goback-1440`, `goback-more`, `goback-copy-390` |
| Authority | The brief; `editorial-restraint-amendment.md` |
| User impact | He can tell it isn’t deleted, but not whether it is what he is working on. |
| Correction | Now: open with “Nothing is deleted. Build 1528 can’t open these, so they’re set aside on this Mac:”, and call the last line “Some settings and history”, if that is what it holds. Next: have the updater send titles, and name up to three Pages and Voyages. |
| Acceptance criteria | The safety sentence is above the list. Titles show when there are three or fewer. |
| Design system gap | No |

### UXR-20261224-update-popover-6: Waiting for unsaved words doesn’t say which, or what to do

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | “Waiting to restart” |
| Issue | Crew are named, and it says Marlotte restarts when they finish. With words alone it says only “Some of your words aren’t saved yet.” and Cancel. |
| Evidence | `wait-words`, `wait-both` |
| Authority | The brief: does it name them and wait? |
| User impact | It does wait, but he doesn’t know for what, so it looks stuck. |
| Correction | “A message to First mate isn’t sent and a Page isn’t saved. Marlotte restarts when they are.” If the app can’t tell where they are yet: “Some of your words aren’t saved yet. Marlotte restarts when they are.” |
| Acceptance criteria | The line says what it waits for and that it then restarts, with and without crew. |
| Design system gap | No |

### UXR-20261224-update-popover-7: Going back refuses while crew work, where updating waits

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | “Go back to Build 1528” |
| Issue | Update and restart waits for the crew and names them. Going back, when data must go too, answers in red “Wait until your crew has finished, then try again.”, names nobody, and shows Check again beside it. |
| Evidence | `crew-refused`; the sentence is the real one, from `halt` in `updates.cjs` at `ab5ef157` |
| Authority | `ux-review.md`, I, interaction quality |
| User impact | Two buttons in one popover act differently, and this one reads as a fault. |
| Correction | Name who is working, in plain text and not red, and leave Go back there to press again: “Architecture is still working. Go back once they’ve finished.” |
| Acceptance criteria | The names show, and nothing is red. |
| Design system gap | No |

### UXR-20261224-update-popover-8: A new build hides that data is still set aside

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | The sidebar’s row |
| Issue | “Data set aside” shows only when nothing else does. With a newer build offered, the row says “Build 1533 ready”. The popover still has Bring back the data set aside, as its first quiet link. |
| Evidence | My press, “aside with offer”, all four windows |
| Authority | The brief: data still set aside is named in the sidebar |
| User impact | Builds come daily, so the reminder goes within a day while his work is still out of sight. |
| Correction | Let data he can bring back outrank a newer build in the row, until it is back. |
| Acceptance criteria | With both, the row says Data set aside, and the popover still offers the update. |
| Design system gap | No |

## Art direction within DC09

| Contract | Result and evidence | Consequence | Correction and retest |
|---|---|---|---|
| AD01 to AD08 | Not applicable, no artwork changes | None | None |

## Craftsmanship checks

| ID | Result | Screenshot | Viewport | Theme | Component | Finding | Correction |
|---|---|---|---|---|---|---|---|
| DC-A01 to DC-A11 | Not tested one by one. The popover was judged as a whole and no fault of drawing was found | `ready`, `goback`, `rec-aside` | 1440, 390 | Both | Row, popover, Build history | None | None |

## Shared component assessment

- Reused: the app's buttons, popover edge and icons.
- Missing shared components: none.
- Bespoke where a shared one exists: none seen.

## Words and composition

- Product terminology: right. No Job, Fleet or internal name on the calm path.
- Editorial quality: brief and plain, apart from findings 1, 2 and 5.
- Visual composition: good. One main button each time, and the quiet links stay quiet. Build history reads well as a page.
- Interaction quality: good. A press on the row starts nothing. Escape or a press outside, while it asks, cancels and changes nothing.
- Editorial pass: the input doesn't show one.
- First mate communication: not applicable.

## Design decisions

- Existing approved requirements applied: Build history is a page, with no “new” badge (ruling 9); the popover has a divider edge and no shadow.
- Not in this build: channels and “You'll move to Stable when” (ruling 8), and the feedback list (ruling 10). Nothing on screen promises either.
- Proposed refinements (not approved until the owner says so): naming titles in finding 5.
- New decisions needing the owner's approval: none.

## Validation coverage

| Area | Checked | How | Not checked, and why |
|---|---|---|---|
| States | Ready, checking, downloading, preparing, counting, waiting, restarting, the three failed forms, going back, putting data back, data set aside, Build history | The author's check and my presses, on my own build against the stand-in | A real update, replacement or going back. No real updater was run |
| A yes only for that list | The yes carries the count it was asked with; something written since asks again with the new numbers | The author's check, run by me; the updater's side read in the source | |
| Themes and widths | Midnight and Fieldnotes at 1440 and 390 | Hidden Chromium, my pictures | Widths between |
| Keyboard | Opening moves the keyboard into the popover. Tab goes through its buttons in order, and Escape returns to the row | Pressed | At 390, Escape after tabbing past the last button closes the sidebar too. Not filed |
| Contrast | 5.3 or better on the failed popover's text, both themes | Measured | Other states |
| Author's check | `update-press.cjs`: 101 of 101 | Run by me | `updates-view.cjs` wasn't run |
| Search's two commands | Read in the source | | Not pressed |
| Screen reader | No | | Unverified |
| Largest text | No | | Not tried |

## Engineering handoff

1. Take 1 with the updater's branch, because the kind of failure has to reach the window. Do it before the two are joined.
2. Fix 2, 3 and 4, and press them at 1440, folded and open, and at 390.
3. Take 5 to 8 with them. They are words and one order.

## Independence

A subagent with its own build from the commit. It saw the code, the real updater's branch and the dispatch message, not the author's reasoning.

## Resolution

Filled in by the owning Job.
