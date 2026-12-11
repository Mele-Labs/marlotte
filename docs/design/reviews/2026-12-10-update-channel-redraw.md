# UX review: update channel and Job preview, proposal (redraw)

| | |
|---|---|
| Date | 2026-12-10 |
| Stage | `proposal` |
| Owning Job | Update Delivery, Armada session `b800fea2` |
| Build | No UI is built. Sketches "Build chip and Feedback note" (`b800-s1.json`) and "Previews, going back, and update failures" (`b800-s2.json`), with their PNGs, in `docs/design/reviews/evidence/2026-12-10-update-channel-redraw/`. Branch `armada/b800-update-review`, based on `armada/session-3cffcbec`. |
| Reviewer | A subagent of the owning Job `b800fea2`, run on the `ux-reviewer` brief as a general-purpose subagent |
| Input | `docs/design/reviews/inputs/2026-12-10-update-channel-redraw.md`, a re-review of `docs/design/reviews/2026-12-10-update-channel-proposal.md` |

This file takes the name the dispatcher gave it. Under the naming rule in `docs/design/reviews/README.md` a second proposal review on the same day would be `2026-12-10-update-channel-proposal-2.md`.

## Summary

The redraw answers most of the first review and reads as Marlotte: the preview has a way in and a way home, every update state has its own recovery action, and the copy no longer promises a snapshot restore. One edge still fails, as the quiet buttons on Midnight's failure surface read 2.85:1 against a 3:1 floor. Two behaviours need settling before building: Marlotte restarts on its own when a voyage ends with no way to hold it, and neither Go back nor Return says what happens to data the newer build wrote.

## Verdict

Changes required

## Findings

### Original findings re-assessed

Judged against each finding's acceptance criteria in `docs/design/reviews/2026-12-10-update-channel-proposal.md`. At proposal stage "met" means the drawn sketch meets them. Anything an acceptance criterion asks of a build is checked at implementation.

| Finding | Status | Why |
|---|---|---|
| UXR-20261210-update-channel-1 | Partly met | Enter, running, Return in progress, returned, launch failure with automatic return, and ended (merged) are drawn, and feedback after the Job ends goes to the report list. No state says what doesn't come back: data the preview wrote is never mentioned (27). "Ended without merging" is a quoted sentence, not a drawn state, and the strip after a preview ends isn't drawn (33). |
| UXR-20261210-update-channel-2 | Partly met | Select, text area and quiet buttons now use `control-border`, and fields sit on `window`. Select and text area read 3.02 M and 3.75 F on `elevated`. The quiet buttons on `failure-surface` read 2.85:1 in Midnight (25). |
| UXR-20261210-update-channel-3 | Met | The strip reads "Nightly 61 ready" with no verb. Package icon in `primary` against a check in `ink-secondary` tells it apart from "Up to date". |
| UXR-20261210-update-channel-4 | Met | One "Update and restart" button, and the restart is agreed once. The auto-restart in the restart-required state is a new concern (26). |
| UXR-20261210-update-channel-5 | Met | In progress (loader, `execution`, "42%"), installed (refresh, `attention`) and failed (alert, `failure`) are drawn in both themes with icon and text, and the strip doesn't animate. The verify step's strip text isn't drawn, and "Update failed" also stands for a failed check. |
| UXR-20261210-update-channel-6 | Met | "Will try to reopen your 3 windows", and the receipts count what reopened ("2 of 3 windows reopened", naming the one that didn't). |
| UXR-20261210-update-channel-7 | Met | Go back is a link with a confirm whose default is Cancel, plus reverted and partly reverted receipts. The data question is raised as 27. |
| UXR-20261210-update-channel-11 | Partly met | Non-modal popover, draft kept on Cancel and Esc, focus back to Feedback, Cmd-Return named. Sent and failed receipts are drawn as side cards, but the sketch doesn't say where they appear in the app or for how long, and a kept draft has no way to be thrown away. |
| UXR-20261210-update-channel-12 | Met | Try again, Resume, Check again, and Report with Skip this build. The recovered receipt is neutral. Offline, interrupted download and full disk are drawn. |
| UXR-20261210-update-channel-14 | Met | One highlight fill (Beta, keyboard), one checkmark (Nightly, chosen). |
| UXR-20261210-update-channel-15 | Met | Every colour in both sketches is a role variable whose value matches the pack 1.3.0 binding. No hex literals, no failure edge. |
| UXR-20261210-update-channel-16 | Partly met | Strip and select 32pt, buttons 28pt, `title-md`, `body-sm` and `caption-md` match the registry. Popover state headings are 13/600, which no registry style defines (`label-md` is 13/500). Menu rows are 28pt; the primitives sheet §5 and `row_height_min` give 32. |
| UXR-20261210-update-channel-17 | Met | "You're running a preview" in sentence case and `attention`. Its 13/600 weight is folded into 16. |
| UXR-20261210-update-channel-18 | Partly met | The strip truncates the Job title at 240pt and 200pt, and the accessible name carries the whole title. The handle line ("Job s-3cffcbec · build p-0412-9f3e21c") is on the label of the Details row, which is drawn collapsed, so the handle shows at rest. |
| UXR-20261210-update-channel-19 | Met | Each strip target has its own hover and name in both themes, and icon-only Feedback at 200pt gets a tooltip. Fieldnotes `hover` is 1.05:1 on `sidebar` (approved in v20), so the label and icon do the separating. Names are checked again at implementation. |
| UXR-20261210-update-channel-21 | Partly met | The spec box covers the strip, the update popover, the channel select and the composer. It leaves out the preview popovers, the enter and go-back confirms, the failure actions, the indeterminate verify bar, and the popover's loader glyph under Reduce Motion. The acceptance tests and `--reduce-motion` renders belong to implementation. |
| UXR-20261210-update-channel-23 | Met | The hint line and "Later" are gone. |

The input's mapping table is wrong in three places: it says the control edges are fixed (the failure-surface buttons are not), it says the preview header uses "the label style" (it is 13/600), and it says the handle shows "only under Details" (it shows on the collapsed row).

Answers to the input's questions:

1. Is "Nightly 61 installed" with the attention refresh icon clear enough? No. It reads as the running build. See 28.
2. Is it right that going back skips the build you left? Yes, as long as Build history can still install it. What happens to that build's data is open. See 27.
3. Is the Job handle under Details enough for finding 18? Yes, if Details really starts collapsed with the handle inside it. See 18 above.

### UXR-20261210-update-channel-25: Quiet buttons on Midnight's failure surface fail 3:1

| | |
|---|---|
| Kind | Compliance |
| Severity | Blocking |
| Surface | Update failure cards and the composer's send failure |
| Issue | The failure cards set their actions (Try again, Resume, Check again, Report, Skip this build, and the composer's Try again) as transparent buttons edged in `control-border` on `failure-surface`. In Midnight `control-border` #617382 on `failure-surface` #2C2B35 reads 2.85:1. The button's edge is its only boundary. Fieldnotes reads 3.33:1. |
| Evidence | `b800-s1.json` node "fb" and `b800-s2.json` node "lc", `.rc.fs` cards with `.b.bq` buttons; computed from the pack hex |
| Authority | Registry `min_ui_contrast` 3.0; ledger `control-roles-provisional` ("reads under 3:1 on state fills"); `crates/marlotte/src/theme/tests.rs` holds `control-border` at 3:1 only on window, canvas, surface, sidebar, elevated and card |
| User impact | In Midnight a person with low vision can't see where the recovery buttons start and end, on exactly the cards where they need them. |
| Correction | Move the actions off the status fill (for example a plain row under a failure line on `elevated`), or draw them as the R03 secondary button (`elevated` fill with control border) and check that pair. If failure actions are to sit on status surfaces, the design system owner extends `control-border` and its test to cover them. |
| Acceptance criteria | Every button edge in the failure states reads at least 3:1 against its ground in both themes, computed from pack values and covered by the contrast test once built. |
| Design system gap | No. First sighting: no rule says whether controls may sit on status surfaces, and the contrast test doesn't cover them. Route that to `3cffcbec`. |

### UXR-20261210-update-channel-26: Marlotte restarts by itself after a voyage, with no way to hold it

| | |
|---|---|
| Kind | Quality |
| Severity | Major |
| Surface | Restart-required state in the update popover |
| Issue | "A voyage is still running, so Marlotte waited. It restarts once that voyage stops, or now." The only action is Restart now. There is no way to put the restart off, and no notice before it happens. Restoring windows is only an attempt, so an unattended restart can lose open work. "Or now" also trails off as a fragment. |
| Evidence | `b800-s2.json` node "lc", the "Nightly 61 is installed" card |
| Authority | Owner direction §6: "avoid blocking unrelated workspace interaction", "Preserve drafts and workspace state across updates and restarts wherever possible"; original finding 4's correction ("with a way to cancel") |
| User impact | Someone writing in another window when a voyage ends sees Marlotte quit under them. |
| Correction | Give the person a hold (such as "Restart when I quit") and say before any automatic restart that it is about to happen. Or drop the automatic restart and wait for Restart now or a quit. Rewrite the line as a full sentence. |
| Acceptance criteria | The restart-required state offers a way to hold the restart, and any automatic restart is announced before it happens. If the Job wants an automatic restart with no hold, the owner rules on it. |
| Design system gap | No |

### UXR-20261210-update-channel-27: Going back and leaving a preview don't say what happens to data the newer build wrote

| | |
|---|---|
| Kind | Quality |
| Severity | Major |
| Surface | Go back confirm, enter-preview confirm, preview Return |
| Issue | Go back installs an older build, and Return leaves a preview for the regular one. Neither confirm says whether workspaces, drafts or settings the newer build changed still open in the older one. Ledger v19 ruled that a channel change never downgrades, for this kind of reason, and these paths downgrade anyway. |
| Evidence | `b800-s2.json` nodes "pv" and "rv": "Go back to Nightly 58?", "Try this preview?", "Return to Nightly 59" |
| Authority | Owner direction §8 (compatibility with existing application data, reliable rollback) and §4 ("Preserve relevant workspace state when entering or leaving a preview"); ledger v19 `voyage-slice-rulings-2026-12-10-round-2`; original finding 1 ("names what comes back and what doesn't") |
| User impact | A person goes back to escape a bug and finds a workspace won't open, with nothing having warned them. |
| Correction | Engineering states the guarantee (what the older build reads, and what is kept aside). The confirms then say in a line what is kept and what isn't. If a build can't safely read the data, draw that blocked state. |
| Acceptance criteria | The Go back, enter and Return confirms each name what happens to data written by the build being left. A state is drawn for a build that can't be gone back to. |
| Design system gap | No |

### UXR-20261210-update-channel-28: "Nightly 61 installed" reads as the build that is running

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | Build strip, restart-required state |
| Issue | From "ready" onward the strip names the incoming build, not the running one. "Nightly 61 installed" says the person is on 61 while 59 is still running. Only the accessible name says a restart is needed. |
| Evidence | `b800-s1.json` node "strip"; name "Nightly 61 installed, needs a restart, opens update details" |
| Authority | Principles, Human-centered agent activity ("Do not claim operational states not supported by runtime evidence") |
| User impact | A sighted person reports feedback against the wrong build, or doesn't know a restart is still owed. |
| Correction | Make the visible text say the restart is pending, without a command verb, and fit it at 240pt and 200pt (for example "Nightly 61 on restart"). |
| Acceptance criteria | The strip's visible text in the restart-required state doesn't read as the running build, in both widths. |
| Design system gap | No |

### UXR-20261210-update-channel-29: The signature failure uses a check icon

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | Signature failure card |
| Issue | "Nightly 61 isn't signed by Marlotte Dev" carries `shield-check`, a tick, coloured `failure`. The verifying state uses the same glyph in `execution`. |
| Evidence | `b800-s2.json` node "lc", `data-icon='shield-check'` with class `fail` |
| Authority | Principles, Accessibility (state not by colour alone) |
| User impact | The shape says "verified" while the words say it failed. Without colour the two states look the same. |
| Correction | Use `shield-x` or `shield-alert` for the failure. |
| Acceptance criteria | The signature failure's icon differs in shape from the verifying icon and doesn't show a check. |
| Design system gap | No |

### UXR-20261210-update-channel-30: Restart buttons get initial focus

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | Update popover, preview popover |
| Issue | The update popover opens with focus on "Update and restart", and the running-preview popover with focus on "Return to Nightly 59". Return on the strip followed by Return restarts Marlotte. The go-back confirm focuses Cancel, so the three disagree. |
| Evidence | `b800-s1.json` spec box ("popover focus starts on main button"); `b800-s2.json` node "pv", focused Return |
| Authority | Owner direction §6 ("Prevent accidental duplicate submissions") |
| User impact | A double Return from the keyboard restarts the app and closes whatever was open. |
| Correction | Start focus on the popover or its first control that doesn't restart. The main button can stay the default if it isn't focused. |
| Acceptance criteria | No popover opens with focus on a control that restarts Marlotte, and the spec says the same for every popover and confirm. |
| Design system gap | No |

### UXR-20261210-update-channel-31: The feedback commands disagree with the ledger and aren't set in mono

| | |
|---|---|
| Kind | Compliance |
| Severity | Minor |
| Surface | Composer footer, sent receipt |
| Issue | The sketch says `marlotte feedback list` and `marlotte feedback show 142`. The plan recorded with ledger v19 names `marlotte reports list` and `marlotte reports show`. The commands are set in body and caption type, not mono. |
| Evidence | `b800-s1.json` node "fb" |
| Authority | Ledger v19 `voyage-slice-rulings-2026-12-10-round-2`; registry `mono-md` and `mono-sm` |
| User impact | A person types the command from the footer and it doesn't exist. |
| Correction | Use the command names Job `8b03ffe6` ships, and set them in mono. |
| Acceptance criteria | The footer and receipt name the planned commands, in a mono style from the registry. |
| Design system gap | No |

### UXR-20261210-update-channel-32: Spec notes are drawn as interface copy

| | |
|---|---|
| Kind | Evidence |
| Severity | Minor |
| Surface | Composer, feedback receipts, ended preview |
| Issue | Lines that read as notes to the builder sit in interface type inside the mocks: "A popover from Feedback. You can keep using the window.", "Draft kept. Cancel and Esc close without losing it. Focus goes back to Feedback.", the "On a preview" card, and the ended popover's "If a Job ends without merging: …". |
| Evidence | `b800-s1.json` node "fb"; `b800-s2.json` node "pv" |
| Authority | `docs/design/ux-review.md`, the evidence a proposal review needs |
| User impact | None yet. The builder can't tell which lines ship. |
| Correction | Move notes into the spec box or an annotation in `annotation-sm`, and keep only shipping copy in the mocks. |
| Acceptance criteria | Every line inside a mock is copy that ships. |
| Design system gap | No |

### UXR-20261210-update-channel-33: Three preview states aren't drawn

| | |
|---|---|
| Kind | Evidence |
| Severity | Minor |
| Surface | Preview popover, build strip |
| Issue | Not drawn: a preview that ended without merging (only quoted), the strip once a preview has ended, and a new Nightly arriving while a preview runs. |
| Evidence | `b800-s2.json` node "pv" |
| Authority | Owner direction §4 ("Do not silently replace an actively evaluated preview with a newly available Nightly"); original finding 1 |
| User impact | Someone whose preview ended doesn't see it from the sidebar, and a new Nightly could take the preview's place without asking. |
| Correction | Draw these three states, including the strip text for an ended preview at 240pt and 200pt. |
| Acceptance criteria | The three states are drawn in both themes. |
| Design system gap | No |

### UXR-20261210-update-channel-34: A still loader in the strip reads as a frozen spinner

| | |
|---|---|
| Kind | Quality |
| Severity | Suggestion |
| Surface | Build strip, in-progress state |
| Issue | The strip uses `loader-circle` and says it doesn't spin. A spinner glyph that doesn't move looks stuck. |
| Evidence | `b800-s1.json` node "strip" ("static icon, no spin") |
| Authority | Principles, Motion |
| User impact | The download looks hung while it runs. |
| Correction | Use a glyph that doesn't suggest motion, such as `arrow-down-circle`, next to the percentage. |
| Acceptance criteria | The in-progress strip icon isn't a spinner shape. |
| Design system gap | No |

## Shared component assessment

### Reused

- Only the shared button's shape. Finding 22 is still open, and the transparent quiet button with a control edge matches neither R03's secondary (`elevated` with control border) nor its quiet button (text).

### Missing shared components

- Select and menu, popover, text area, determinate and indeterminate progress, operation receipt, tooltip, confirm container, and the sidebar build strip. The sketch's tooltip uses 2pt by 8pt padding where R03 gives 6pt by 8pt.

### Bespoke where a shared one exists

- None: nothing is built.

## Design decisions

### Existing approved requirements applied

- Ledger v19: a channel to an older build waits ("You'll move to Stable when Stable passes Nightly 59…"); Build history stays, with no badge; feedback is a numbered report whose number the footer names.
- Ledger v20: the Fieldnotes channel menu highlight draws `selection` with a 1pt `selection-edge` and a semibold label.
- Ledger v21: popovers and the channel menu are `elevated` with a 1pt `divider` edge. The select and text area keep `control-border`.

### Proposed refinements

- Hold the auto-restart, or drop it (26).
- State the data guarantee for going back and leaving a preview (27).
- Show restart-pending in the strip's visible text (28).

### New decisions needing owner's approval

- Only if the Job keeps the automatic restart after a voyage with no way to hold it (26).
- Whether controls may sit on status surfaces is the design system owner's to settle (25).

## Validation coverage

| Area | Checked | How | Not checked, and why |
|---|---|---|---|
| Themes | Partly | Read both sketches' CSS against both packs' bindings, and both PNGs | No native renders: nothing is built. The Fieldnotes halves are the same HTML with Fieldnotes variables. |
| Widths | Partly | The strip at 240pt and 200pt | No window widths: nothing is built |
| Interaction states | Partly | Drawn: rest, hover, focus, keyboard highlight, chosen, expanded select, every update and preview state | Pressed and disabled aren't drawn |
| Contrast | Yes | Computed from pack hex. Edges: `control-border` on `elevated` 3.02 M, 3.75 F; on `window` 3.78 M, 3.13 F; on `failure-surface` 2.85 M (fails), 3.33 F; focus on `elevated` 6.12 M, 4.52 F. Text: every pair passes, the lowest `ink-secondary` on `selection` 5.67 M, `failure` on `failure-surface` 4.96 M. | `both_appearances_meet_the_contrast_minimums` not run: no new roles are bound. Its coverage was read. |
| Keyboard and focus | Partly | The sketch's written spec | No tests: nothing is built. Preview popovers and confirms aren't specified (21). |
| Names and roles | Partly | Names written in the sketch for the strip targets | No `labelled` calls exist |
| Screen reader | No | | Unverified: no agent can check VoiceOver, and the owner hasn't |
| Text scaling | No | | Unavailable: not honoured yet |
| Reduce Motion | Partly | The written spec for popovers, strip and progress bar | The indeterminate bar and popover loaders aren't specified. No renders. |

## Engineering handoff

1. Fix 25: move the failure actions off `failure-surface` or redraw them as secondary buttons, and check them at 3:1. Raise status-surface controls with `3cffcbec`.
2. Decide 26 (hold or no automatic restart) and get engineering's answer for 27, then redraw the confirms with it.
3. Redraw: strip restart-pending text (28), `shield-x` for the signature failure (29), initial focus off restart buttons (30), the `reports` commands in mono (31), notes out of the mocks (32), the three missing preview states (33), the Details row collapsed with the handle inside (18), popover headings in a registry style and menu rows at 32pt (16).
4. Extend the keyboard, motion and names spec to the preview popovers, confirms, failure actions and indeterminate bar (21). Say where feedback receipts show and how a kept draft is thrown away (11).
5. Build on the shared components only, then dispatch the implementation review with native `--shot` renders in both themes, focused and `--reduce-motion` states, and the key and focus tests.

## Independence

A subagent of the owning Job `b800fea2`, same model family, with no access to the implementer's reasoning beyond the input file. That is partial independence under `docs/design/ux-review-workflow.md`. It didn't message any other Job.

## Resolution

Owner answers, quiz "Update channel: data and restarts", 2026-12-10:

| Finding | Ruling | Redraw |
|---|---|---|
| 26 | No automatic restart. An installed build starts on Restart now or the next quit. The strip reads "Restart for Nightly 61". Voyages run under a keeper outside the app, so a restart never stops one. | Restart-required card: "Nightly 61 starts the next time Marlotte opens. Restart now, or it waits until you quit." "Running voyages keep going" shows only while a voyage runs. |
| 27 | Going back keeps the work done on the newer build, unless that build changed how data is stored. Then Marlotte puts back the snapshot taken at the switch and sets later work aside in a copy. A preview runs on your real data, under the same rule. | Two Go back confirms (data kept; data put back, naming the snapshot time and how much work is set aside), receipts `reverted-data` and `returned-restored`, and the preview Enter copy. |

Contrast on status fills (25) follows 55ea9aa: one filled primary button, and a second action is an ink-primary link. The Fieldnotes `failure-surface` and `attention-surface` tints (1.02:1 and 1.11:1) are with Armada session 3cffcbec as a token question. Until then a failure card carries a 1px inset ring at 30% `--failure`.
