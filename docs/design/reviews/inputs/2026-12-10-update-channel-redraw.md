# Review input: Update channel redraw

| Field | Holds |
|---|---|
| Change | Two redrawn sketches for the updater. Sketch 1, "Build chip and Feedback note": the build strip at the sidebar foot in six states and two widths, the update popover, the channel select and menu, and the Feedback composer. Sketch 2, "Previews, going back, and update failures": a preview's whole life, going back to the previous build, and every update state and failure. Both are drawn in Midnight and Fieldnotes. |
| Problem and workflow | The owner runs Marlotte builds from CI. He needs to see which build he's on, take a newer one, try a Job's preview and get back out, go back a build when one is bad, and send feedback that reaches the right place. |
| Stage | `proposal`. This re-reviews [2026-12-10-update-channel-proposal.md](../2026-12-10-update-channel-proposal.md) after its redraw. |
| Owning Job | Update Delivery, Armada session `b800fea2` |
| Build | Nothing is built. Branch `armada/b800-update-review`, based on `armada/session-3cffcbec`. |
| Authority | The R03 specimens, the registry (`crates/marlotte/design/registry/v1.json`), the Midnight and Fieldnotes packs (1.3.0), and these ledger entries: v19 `voyage-slice-rulings-2026-12-10-round-2` (findings 8, 9, 10), v20 `fieldnotes-selection-edge`, v21 `popover-divider-edge`, and `control-roles-provisional`. The owner's direction is §1 to §10 of the first review. |
| Evidence | `evidence/2026-12-10-update-channel-redraw/`. The PNGs are browser renders of the sketch HTML, with each mock's CSS and HTML as sent. Lucide icons render in Bridge but are missing from these PNGs, so read the `data-icon` names in the JSON. The JSON files are the exact sketch bodies, with every colour declared as a CSS variable named after its registry role. |
| Reused | The shared button (`shared-states`) for the button shape only. Finding 22 is still open, and these sketches draw R03 geometry: a 6pt radius in Midnight and 8pt in Fieldnotes, with the quiet button edged in `control-border`. |
| New | The build strip as a sidebar status row with two targets. Planned shared components, not built: select and menu, popover, text area, progress, and operation receipt. |
| Limitations | Not native, so there are no `--shot` renders, and keyboard, focus and Reduce Motion are specified in text only (sketch 1 box "Keyboard, motion and names"). There's no failure-edge role, so failure blocks use the `failure-surface` fill with no edge. Fieldnotes is drawn with no illustration. |
| Questions | 1. Strip wording at 240pt: the restart-required state reads "Nightly 61 installed" with the refresh icon in `attention`, and the restart itself is explained in the popover. Is that clear enough? 2. Going back skips the build you left. Is that right? 3. In the preview popover, is putting the Job handle under Details enough for finding 18? |

## What each original finding maps to

| Finding | Where the redraw answers it |
|---|---|
| 1 Preview lifecycle | Sketch 2: enter, running with Return, returning strip, returned receipt, launch failure with automatic return, ended (merged and not merged), and where feedback goes after a preview ends |
| 2 Control edges | Select and text area: `window` fill, `control-border` edge. Menu and popover panels: `elevated` with a `divider` edge (v21) |
| 3 Strip wording | "Nightly 61 ready", "Nightly 59 Up to date", with no verbs |
| 4 Restart once | One "Update and restart". "Restart required" only when a voyage is running (sketch 2, every-state grid) |
| 5 Strip forms | In progress (static loader, `execution`), installed and needing a restart (`attention`), failed (`failure`) |
| 6 Restoration copy | "will try to reopen your 3 windows", and receipts count what happened ("3 of 3", "2 of 3 … could not be reopened"). No snapshot claim. |
| 7 Revert | Sketch 2: the link in the popover, a confirm, then reverted and partly reverted receipts |
| 11 Composer | A non-modal popover anchored to Feedback. Cancel and Esc keep the draft, focus returns to Feedback, and the footer says where reports are kept |
| 12 Failures | Check failed: Try again. Interrupted download: Resume. Disk space: names the space needed. Signature: Report and Skip. "Recovered" is a neutral receipt. |
| 14 Menu highlight | Checkmark on the chosen value, one highlight fill (with `selection-edge` in Fieldnotes) |
| 15 Colours | Role names only |
| 16 Type and heights | `title-md` 17, `body-sm` 13 for running text, `label-md` 13/500 for strip and button labels, `caption-md` 12, `mono-sm` and `annotation-sm` only for sketch annotations. Strip and select at 32 (`control_height_standard`), buttons at 28 |
| 17 Preview header | "You're running a preview", in sentence case, the label style, `attention` |
| 18 Job name | Job title, truncated, with the full title as its name and tooltip. Handle only under Details. Drawn at 240 and 200. |
| 19 Two targets | A hover for each target alone, a name for each, and the icon-only Feedback has a tooltip |
| 21 Keyboard, motion, names | Sketch 1 box "Keyboard, motion and names" |
| 23 Hint line, Later | Both dropped |
