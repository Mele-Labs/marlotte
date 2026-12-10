# UX review: update channel and Job preview, proposal

| | |
|---|---|
| Date | 2026-12-10 |
| Stage | `proposal` |
| Owning Job | Update Delivery, Armada session `b800fea2` |
| Build | No UI is built. Sketch "Build chip and Feedback note" (Job `b800fea2`, revision 3) and the earlier take "page" of "Where the Update list opens". Branch `armada/session-b800fea2` at `1dee548` holds the release pipeline only. The shared components plan (`updater-components-brief.md`, Job `3cffcbec`) is not built on any branch. |
| Reviewer | Armada Job `2c92367f`, dispatched by the design system owner (`3cffcbec`) |
| Input | `updater-review-brief.md` in Job `3cffcbec`'s scratch; owner direction in `docs/design/reviews/inputs/2026-12-10-update-channel-owner-review.md` |

## Summary

The direction is sound and reads as Marlotte: a quiet strip at the foot of the sidebar, a popover that decides before it acts, feedback tied to an exact build, and honest wording through most of the lifecycle ("no progress to report, so no percentage", "Nothing was installed"). The proposal is not ready to build from. The preview's way out and its end of life aren't designed, the strip loses an update's status once the popover closes, and some copy promises restoration that nothing guarantees yet. Several owner decisions are also open: the Updates page next to the popover, where feedback on a regular build goes, and the Fieldnotes state surfaces the menu depends on.

## Verdict

Design decision required

## Findings

### UXR-20261210-update-channel-1: The way out of a preview, and its end of life, are not designed

| | |
|---|---|
| Kind | Quality |
| Severity | Blocking |
| Surface | Preview popover, build strip (preview state) |
| Issue | The sketch draws a preview already running and a "Return to Nightly 59" button. It doesn't show how a preview starts, what Return does (a restart? what comes back?), what happens when the preview crashes on launch or won't open, or what happens when the owning Job merges, ends or withdraws the preview. Feedback to an ended Job has no destination. |
| Evidence | Sketch node "preview"; no node covers entry, exit, a crash or expiry |
| Authority | Owner direction for this feature, §4: "Provide an obvious action to return to the regular installed build"; "Preserve relevant workspace state when entering or leaving a preview"; "Users should never feel trapped inside an experimental build." Principles, Human-centered agent activity (step 1). |
| User impact | A person running a preview that breaks, or whose Job has gone, has no designed way home. That is the "trapped" case the owner ruled out. |
| Correction | Draw the full preview lifecycle: entering (what the person agrees to, and what restarts), Return (confirm, restart, what comes back), launch failure (an automatic return to the regular build, with a receipt saying so), and the preview ending (the Job merged, ended or withdrew it: say so on the strip and offer Return). Say where feedback goes once the Job has ended. |
| Acceptance criteria | Sketch or specimen states exist for: entering, Return in progress, returned, launch failure with automatic return, and preview ended. Each names what comes back and what doesn't. Feedback has a destination after the Job ends. |
| Design system gap | No |

### UXR-20261210-update-channel-2: Select, menu and text-area edges fail non-text contrast

| | |
|---|---|
| Kind | Compliance |
| Severity | Blocking |
| Surface | Channel select, channel menu, feedback text area (Midnight); popover buttons (Fieldnotes) |
| Issue | The select, menu and text area are edged with `#4A5D6E`, which isn't a registry value. On the elevated surface it reads 2.17:1. The registry's `control-border` (`#617382`) reads 3.02:1. Fields sit on `canvas`, where R03 puts inputs on the window surface. The Fieldnotes button edge `#9A9184` is also off the registry. |
| Evidence | Sketch nodes "popover", "menu", "feedback", "preview"; `crates/marlotte/design/registry/v1.json` (min UI contrast 3.0; `control-border` optional role, fallback `divider`); computed contrast against `elevated` `#1B2936` |
| Authority | R03 TextInput and TextArea: "window surface, control border" (step 1); registry contrast minimums (step 1, tier 3); ledger `control-roles-provisional` (open question). WCAG 2.2 SC 1.4.11. |
| User impact | A low-vision person can't find the select or the text box's edge. |
| Correction | Draw every control edge with the `control-border` role and put fields on the `window` surface, as the components brief already plans. Use no hex the registry doesn't hold. |
| Acceptance criteria | Every control edge in both themes resolves to `control-border` and reads at least 3:1 against its surface. `both_appearances_meet_the_contrast_minimums` covers the pairs. |
| Design system gap | No |

### UXR-20261210-update-channel-3: "Update" on the strip reads as an action the strip doesn't take

| | |
|---|---|
| Kind | Quality |
| Severity | Major |
| Surface | Build strip, update-available state |
| Issue | The update state shows "Nightly 59" and then the word "Update" in primary colour inside the clickable identity. It reads as a button that updates now. Clicking it opens the popover. |
| Evidence | Sketch node "strips" |
| Authority | Owner direction §1: "Clicking the build identity should open an update popover rather than immediately triggering an update." |
| User impact | People either hesitate to click it, fearing an immediate restart, or click it expecting the update to start and find a popover. |
| Correction | Say what's waiting, not what to do: for example "Nightly 61 ready" next to the arrow icon, or the icon and the running build alone, with the state carried by the icon and colour. |
| Acceptance criteria | No verb that names an action appears in the strip's identity. The update state is still told apart by icon and colour. |
| Design system gap | No |

### UXR-20261210-update-channel-4: "Download and restart" doesn't match what it does

| | |
|---|---|
| Kind | Quality |
| Severity | Major |
| Surface | Update popover, lifecycle |
| Issue | The primary button promises a restart. The lifecycle stops at "Ready · restart required" and asks again with "When I quit" and "Restart now". |
| Evidence | Sketch nodes "popover" and "life" |
| Authority | Principles, Human-centered agent activity: "Do not claim operational states that are not supported" (step 1); owner direction §6 |
| User impact | The person agrees to a restart and isn't restarted, or is asked a second time about something they thought they had answered. |
| Correction | Pick one flow. Either "Download" and then ask about the restart once it is ready (the flow drawn), or "Download and restart" restarts by itself once it is verified, with a way to cancel. |
| Acceptance criteria | The button's label describes exactly what follows. The restart is asked about once. |
| Design system gap | No |

### UXR-20261210-update-channel-5: The strip loses an update's status when the popover closes

| | |
|---|---|
| Kind | Quality |
| Severity | Major |
| Surface | Build strip |
| Issue | The strip has three states: up to date, update available and preview. Downloading, verifying, ready and restart required, installing, failed and recovered appear only in the popover. Close it mid-download, and the strip still says an update is available. |
| Evidence | Sketch nodes "strips" and "life" |
| Authority | Owner direction §6: "Acknowledge user actions immediately"; "avoid blocking unrelated workspace interaction". Principles, Human-centered agent activity (step 1). |
| User impact | The person can't tell whether the update they started is running, done or failed without reopening the popover. Downloading in the background then means wondering. |
| Correction | Give the strip a quiet form of each lasting state: in progress (a static icon with text, no persistent animation, per owner §1), restart required, and failed. Keep the three primary states as they are. |
| Acceptance criteria | Each state that outlives a closed popover has a strip form, in both themes, told apart by icon and text and not by colour alone. None animates while idle. |
| Design system gap | No |

### UXR-20261210-update-channel-6: Restoration copy promises what nothing guarantees yet

| | |
|---|---|
| Kind | Compliance |
| Severity | Major |
| Surface | Update popover, preview popover, lifecycle "Complete" |
| Issue | "Your windows, Voyage, scroll and drafts come back after the restart. Your data is snapshotted first." "Your 3 windows came back." "Leaving brings back your windows and drafts." No contract or engineering plan guarantees restoring windows, scroll or drafts across an update restart, or a snapshot before installing. `docs/contracts/runtime-themes.md` guarantees state across a theme switch, not a restart. |
| Evidence | Sketch nodes "popover", "life", "preview"; `docs/contracts/app.md`; `docs/contracts/runtime-themes.md`; delivery branch `1dee548` (pipeline only) |
| Authority | Principles, Human-centered agent activity: "Do not claim operational states that are not supported by runtime evidence" (step 1). Owner direction §8: the visual approval is not approval of the installation architecture. |
| User impact | If restoration falls short, the promise turns a small loss into a broken trust. |
| Correction | Write the copy from what engineering commits to. Until then, use conditional wording ("Marlotte will try to reopen your windows"), and report only what actually came back ("3 of 3 windows reopened"). Drop the snapshot claim until the snapshot exists. |
| Acceptance criteria | Each restoration claim names an engineering guarantee, or is worded as an attempt. "Complete" reports a counted result. |
| Design system gap | No |

### UXR-20261210-update-channel-7: There is no way to go back to an earlier build by choice

| | |
|---|---|
| Kind | Quality |
| Severity | Major |
| Surface | Update popover |
| Issue | Rollback appears only as the automatic "Recovered" state after a failure. A person who updated and dislikes the result has no Revert. The earlier take had "Revert to build-58"; revision 3 dropped it. "Build history" may lead there, but it isn't drawn. |
| Evidence | Sketch nodes "popover" and "life"; take "page" of "Where the Update list opens" |
| Authority | `docs/contracts/app.md:19`: "Stage tested builds for an explicit Update with Revert" (product contract). Owner direction §2: "Relevant recovery actions". |
| User impact | A bad Nightly with no failure (a regression, a wrong look) leaves the person stuck on it until the next build. |
| Correction | Offer Revert to the previous build in the popover, under the installed build or in its disclosure, with the same restart and restoration states as an update. |
| Acceptance criteria | A drawn Revert path from the popover, through confirmation and restart, to a reverted receipt. |
| Design system gap | No |

### UXR-20261210-update-channel-8: What changing the channel does isn't designed

| | |
|---|---|
| Kind | Quality |
| Severity | Major |
| Surface | Channel select and menu |
| Issue | The menu lists Stable, Beta and Nightly with descriptions. It doesn't show whether a choice applies at once, downloads at once, or waits. Moving from Nightly 61 to a Stable that is older is a downgrade, and may meet data written by the newer build. |
| Evidence | Sketch node "menu" |
| Authority | Owner direction §4 (a channel is an ongoing preference) and §8 (compatibility with existing application data). Principles, Native craftsmanship: predictable navigation (step 1). |
| User impact | A menu choice that silently downgrades the app, or that silently does nothing until the next build, surprises the person either way. |
| Correction | Say in the popover what the choice does: "You'll move to Stable when Stable passes Nightly 61", or ask before a downgrade. Engineering states whether a downgrade is safe for data. |
| Acceptance criteria | A drawn state for choosing a channel whose newest build is older than the running one, and one for a newer one. Each says what happens next. |
| Design system gap | No |

### UXR-20261210-update-channel-9: The Updates page, its "2 new" badge and its Previews tab compete with the strip and popover

| | |
|---|---|
| Kind | Quality |
| Severity | Major |
| Surface | Sidebar nav "Updates", Updates page |
| Issue | The owner picked take "page": an Updates sidebar entry with a "2 new" pill and a page with tabs Stable, Beta, Nightly and Previews. Revision 3 places the strip below "Updates · 2 new". Two places now say an update is waiting. The badge is a pill. The Previews tab puts previews among channels. The page isn't drawn in revision 3, and its link to the popover's "Build history" is undefined. |
| Evidence | Take "page" of "Where the Update list opens"; thread note placing the strip; sketch node "popover" ("Build history") |
| Authority | Owner direction §1: "Avoid unnecessary badges"; §4: channels and previews are separate concepts. R03: "No gratuitous pills" (step 1). `reference-index.md` badge §7: "no pill or count badge". |
| User impact | Duplicate signals in the sidebar compete for attention, and a Previews tab teaches people that a preview is a channel. |
| Correction | An owner decision: whether the page stays alongside the popover. If it stays, it should be the "Build history" target, carry no count badge, and list previews apart from channels. |
| Acceptance criteria | The owner rules. The ruling is drawn, and only one sidebar element signals an available update. |
| Design system gap | No |

### UXR-20261210-update-channel-10: Where feedback on a regular build goes is unclear

| | |
|---|---|
| Kind | Quality |
| Severity | Major |
| Surface | Feedback composer, regular-build footer |
| Issue | For a preview, the destination is the owning Job. For a regular build, the footer says "Saved on this Mac for the next Job working on Marlotte", which doesn't name a reader or say when it is read. |
| Evidence | Sketch node "receipts" |
| Authority | Owner direction §5: "For regular builds, make the intended feedback destination clear." `docs/contracts/fleet.md:17`: report capture with explicit attachment. |
| User impact | People don't know whether anyone will read their note, so they stop sending it. |
| Correction | An owner decision on the destination, then a footer that names it: a Job, a queue or a project the person recognises. |
| Acceptance criteria | The owner rules. The footer names a destination the person can find again. |
| Design system gap | No |

### UXR-20261210-update-channel-11: The feedback composer's container, focus and draft handling aren't specified

| | |
|---|---|
| Kind | Evidence |
| Severity | Major |
| Surface | Feedback composer |
| Issue | The sketch doesn't say whether the composer is a popover, a sheet or a panel, whether it is modal, where focus goes when it opens and closes, or where a receipt lives once it closes. Cancel with text in it discards the draft without warning. |
| Evidence | Sketch nodes "feedback" and "receipts" |
| Authority | Owner direction §5: "Preserve the feedback draft if submission fails". Principles, Accessibility: focus restoration (step 1). `docs/contracts/app.md`: focus returns to the control that opened an inspector. |
| User impact | Without these, the build may lose a half-written note to a stray Escape, or leave focus stranded. |
| Correction | Name the container and its modality. Keep the draft on Cancel and Escape, or confirm before discarding. Return focus to the Feedback button on close. Say where the delivered or failed receipt can be found again. |
| Acceptance criteria | The specification names each of these, and the implementation review sees them in renders and tests. |
| Design system gap | No |

### UXR-20261210-update-channel-12: Failure states offer the wrong action and miss common failures

| | |
|---|---|
| Kind | Quality |
| Severity | Major |
| Surface | Popover lifecycle, failure and recovered |
| Issue | A failed signature check offers "Try again", which will fail the same way unless the build changes. The common failures aren't drawn: an update check that can't reach the server, a dropped connection mid-download, not enough disk space. "Recovered" uses failure styling though the person is safe. |
| Evidence | Sketch node "life" |
| Authority | Owner direction §2 ("Relevant recovery actions when an update fails") and §6 (failure states) |
| User impact | Actions that can't help waste the person's time, and the failures they'll actually meet have no designed wording. |
| Correction | Make each failure's action fit its cause: for a signature failure, skip this build and report it; for the network, retry; for disk space, say how much is needed. Draw the check-failed, interrupted-download and disk-space states. Style "Recovered" as a neutral receipt that names the failure. |
| Acceptance criteria | Each drawn failure has an action that can succeed. Offline, interrupted and disk-space states exist. |
| Design system gap | No |

### UXR-20261210-update-channel-13: Fieldnotes select, menu and text area are not drawn, and their state surfaces aren't approved

| | |
|---|---|
| Kind | Evidence |
| Severity | Major |
| Surface | Channel select and menu, feedback text area, Fieldnotes |
| Issue | The menu, the select's expanded state and the text area appear only in Midnight. Fieldnotes hover, pressed, selection and selection edge are an open question in the ledger, so the Fieldnotes menu has no approved fills to draw with. |
| Evidence | Sketch nodes "menu", "popover" and "feedback" (Midnight only); ledger `fieldnotes-state-surfaces` (open question) |
| Authority | Principles, Themes and assets: "Validate new components in both Midnight and Fieldnotes" (step 1). Owner direction §9. |
| User impact | Fieldnotes users might get a menu whose highlight doesn't show. |
| Correction | Draw these in Fieldnotes once the owner rules on `fieldnotes-state-surfaces`, and check every pair against the contrast minimums. |
| Acceptance criteria | Fieldnotes versions of each, on approved roles, passing the contrast test. |
| Design system gap | No. Routed to the design system owner (`3cffcbec`): the ledger entry is theirs. |

### UXR-20261210-update-channel-14: The menu highlights two rows at once

| | |
|---|---|
| Kind | Compliance |
| Severity | Minor |
| Surface | Channel menu |
| Issue | The chosen row (Nightly) has the selection fill and a checkmark. The hovered row (Beta) has a different fill, `#22323F`, which isn't the registry's `hover` (`#1D2B38`). The canonical menu uses the selection fill for the keyboard and pointer highlight, so with this design two rows look highlighted. |
| Evidence | Sketch node "menu"; primitives sheet §5 (menu) |
| Authority | Primitives sheet §5, tier 2 (step 2). Owner direction §3: "Selected option indicated by a checkmark." |
| User impact | Keyboard users can't tell which row ↩ will choose. |
| Correction | Mark the chosen value with the checkmark alone. Use the menu's one highlight fill for the row under the pointer or keyboard. |
| Acceptance criteria | In every state, at most one row has a fill, and the chosen row carries a checkmark. |
| Design system gap | No |

### UXR-20261210-update-channel-15: Status surfaces and hover use colours the registry doesn't hold

| | |
|---|---|
| Kind | Compliance |
| Severity | Minor |
| Surface | Lifecycle failure states, preview strip and popover, menu hover |
| Issue | Failure fills `#3A2A2D` and `#F6E4DF` (registry `failure-surface` `#2C2B35` and `#F7F0EE`), failure borders `#5A3A3E` and `#D9B5AA` (no role), the Fieldnotes preview fill `#F5EBDD` (registry `attention-surface` `#F6F1ED`), and hover `#22323F`. |
| Evidence | Sketch nodes "strips", "life", "menu", "receipts"; `crates/marlotte/design/registry/v1.json` and the pack bindings |
| Authority | Principles, Themes and assets: "Use canonical semantic tokens rather than hardcoded theme-specific colors" (step 1) |
| User impact | Hand-picked colours drift from the theme, and a pack can't restyle them. |
| Correction | Use the semantic roles. Where a role is missing, such as a failure edge, raise it with the design system owner rather than inventing a hex. |
| Acceptance criteria | Every colour in the specification is a role name. |
| Design system gap | No |

### UXR-20261210-update-channel-16: Type sizes and the strip height are off the scale

| | |
|---|---|
| Kind | Compliance |
| Severity | Minor |
| Surface | Build strip, popovers, composer |
| Issue | Text at 12.5px and 11.5px, a 16px popover title (`title-md` is 17), and a 34pt strip. The registry's control heights are 28 and 32. |
| Evidence | Sketch nodes "strips", "popover", "feedback"; registry text scale and `control_height_*` |
| Authority | Registry text scale and lengths (step 1, tier 3) |
| User impact | Small mismatches that make the updater look a little apart from the rest of the app. |
| Correction | Use the scale's styles and a registry height. |
| Acceptance criteria | Each text style and height in the specification is a registry name. |
| Design system gap | No |

### UXR-20261210-update-channel-17: A status sentence is set as an uppercase mono eyebrow

| | |
|---|---|
| Kind | Compliance |
| Severity | Minor |
| Surface | Preview popover header |
| Issue | "You're running a preview" is set in uppercase monospace. It's a sentence about state, not a structural label. |
| Evidence | Sketch node "preview" |
| Authority | R03 voice: "Use sentence case for headings, buttons, and labels… Reserve uppercase monospace for structural eyebrows" (step 1) |
| User impact | Uppercase mono reads as machinery Above Deck, and is harder to read as a sentence. |
| Correction | Sentence case, in the body or label style, keeping the attention colour and the flask icon. |
| Acceptance criteria | The preview header carries no uppercase mono sentence. |
| Design system gap | No |

### UXR-20261210-update-channel-18: The preview strip shows a machine handle, and long names aren't drawn

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | Build strip, preview state |
| Issue | The strip reads "Preview s-3cffcbec". The person knows the Job by its title. A long title, and the preview state at the 200pt sidebar, aren't drawn. Only the update state is shown narrow. |
| Evidence | Sketch node "strips" |
| Authority | Principles, Above Deck and Below Deck (step 1). Owner direction §4: "Identify the owning Job and the purpose of the preview". |
| User impact | A handle tells the person nothing about which preview they're in. |
| Correction | Show the Job's title, truncated with the full title as a tooltip and accessible name. Keep the handle in the disclosure. Draw the preview state narrow, with a long title. |
| Acceptance criteria | Drawn states with a long title at 240pt and at 200pt. The handle appears only in Details. |
| Design system gap | No |

### UXR-20261210-update-channel-19: The strip's two targets are told apart only by a faint divider, and have no names

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | Build strip |
| Issue | The strip is two buttons, the identity and Feedback, split by a divider at 1.39:1 (Midnight) and 1.26:1 (Fieldnotes). At 200pt Feedback becomes an icon. No accessible names are given for either target. |
| Evidence | Sketch node "strips"; computed contrast of `divider` against `sidebar` |
| Authority | Principles, Accessibility: accessible names and roles, hit areas (step 1) |
| User impact | Pointer users may not see that the strip has two targets. VoiceOver users hear an icon with no name. |
| Correction | Give each target its own hover. Name both, including the state in the identity's name ("Nightly 59, update ready, opens update details"). Give the icon-only Feedback a name and a tooltip. |
| Acceptance criteria | Both targets have names in the label book, and a hover render shows each target alone. |
| Design system gap | No |

### UXR-20261210-update-channel-20: The popover's edge reads 1.4:1 against the workspace with no shadow

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | Update popover, preview popover |
| Issue | Popovers are flat and edged in `divider`: 1.48:1 against canvas in Midnight, 1.41:1 in Fieldnotes. Elevated against canvas is 1.20:1 and 1.11:1. With no shadow, the popover barely separates from what's behind it. The components plan uses `control-border` here; the sketch uses `divider`. |
| Evidence | Sketch nodes "popover" and "preview"; `updater-components-brief.md`; computed contrasts |
| Authority | R03: flat, no shadows (step 1). Ledger `control-roles-provisional` (open question). |
| User impact | Over a busy workspace, the popover's edge is hard to find. |
| Correction | A design system decision: `divider` (as in the specimens) or `control-border` (as in the plan) for floating surfaces. |
| Acceptance criteria | One role, ruled on and used by every popover. |
| Design system gap | No. Routed to the design system owner (`3cffcbec`). |

### UXR-20261210-update-channel-21: Motion, keyboard, focus and names are unspecified

| | |
|---|---|
| Kind | Evidence |
| Severity | Minor |
| Surface | All surfaces |
| Issue | Only focus rings are drawn. The sketch doesn't specify motion for the popover and progress, Reduce Motion behaviour of the indeterminate bar, keyboard order and Escape in the popovers, typeahead, focus restoration, or accessible names. |
| Evidence | All sketch nodes |
| Authority | Owner direction §3 and §9; ledger `motion-curves-and-durations` (provisional); principles, Motion and Accessibility (step 1) |
| User impact | Not assessable until specified. Expected at proposal stage, required at implementation review. |
| Correction | Specify these per surface, and register focused, expanded and Reduce Motion states in the Design Lab. |
| Acceptance criteria | The implementation review finds tests that press keys and read focus, and `--reduce-motion` renders for each surface. |
| Design system gap | No |

### UXR-20261210-update-channel-22: The shared button's geometry differs from R03

| | |
|---|---|
| Kind | Compliance |
| Severity | Minor |
| Surface | Shared button (`shared-states`), as the updater will use it |
| Issue | `look()` in the shared button uses `radius-xs` (2pt) and `control_height_compact` (28), with no border on the quiet look. R03's Button is 28pt with a 6pt radius, and its secondary is "elevated with control border". The sketch draws 6pt buttons with borders, so building from the shared button will not match the sketch. |
| Evidence | `crates/marlotte/src/shared_states.rs` (`button`, `look()`); R03 Button |
| Authority | R03 Button (step 1) |
| User impact | Updater buttons will look different from the sketch the owner approved, or the updater will be tempted to make its own. |
| Correction | The design system owner reconciles the shared button with R03 before the updater builds on it. |
| Acceptance criteria | The shared button's radius and secondary edge match R03, or a ledger entry records the difference. |
| Design system gap | No (first sighting). Routed to the design system owner (`3cffcbec`). |

### UXR-20261210-update-channel-23: The menu's keyboard hint line and the popover's "Later" add noise

| | |
|---|---|
| Kind | Quality |
| Severity | Suggestion |
| Surface | Channel menu, update popover |
| Issue | The menu ends with "↑↓ move · type to jump · ↩ choose · esc closes". A Mac menu doesn't teach its keys. "Later" does what clicking away already does. |
| Evidence | Sketch nodes "menu" and "popover" |
| Authority | Owner direction §1: "Avoid… additional visual noise"; principles, Native craftsmanship (step 1) |
| User impact | Small clutter in a surface meant to be quick. |
| Correction | Drop the hint line. Drop "Later", or make it mean something dismissal doesn't, such as "Skip this build". |
| Acceptance criteria | Neither appears, or "Later" has a distinct effect. |
| Design system gap | No |

### UXR-20261210-update-channel-24: The planned checkbox has no surface that uses it

| | |
|---|---|
| Kind | Quality |
| Severity | Suggestion |
| Surface | Shared components plan |
| Issue | The components plan builds a checkbox for the updater. No drawn surface uses one. |
| Evidence | `updater-components-brief.md`; all sketch nodes |
| Authority | Coding and scope guidance: build what a surface needs; owner direction §10 (don't expand scope) |
| User impact | None directly. It's work with no user. |
| Correction | Build the checkbox when a surface needs it, or name the surface that does (for example "include screenshot"). |
| Acceptance criteria | The plan names a surface for the checkbox, or drops it. |
| Design system gap | No. Routed to the design system owner (`3cffcbec`). |

## Shared component assessment

- Reused: none built. The plan names the shared button (`shared-states`), and planned shared select and menu, popover, text area, checkbox, progress and operation receipt (`updater-components-brief.md`). Only the button exists today.
- Missing shared components: select and menu, popover, multiline text area, progress (determinate and indeterminate), operation receipt, and a split strip button or a sidebar status row. None of these exists on any branch. The build strip is a new sidebar pattern with no shared row to build from, and should become one so other status strips don't diverge.
- Bespoke where a shared one exists: none yet. The risk is the shared button (finding 22): its geometry doesn't match the sketch.

## Design decisions

- Existing approved requirements applied: R03 inputs on the window surface with a control border, sentence case, flat surfaces, no gratuitous pills; the registry's contrast minimums, text scale and control heights; primitives §5 menu highlight; the principles on unsupported states, tokens and both themes; the app contract's explicit Update with Revert.
- Proposed refinements (not approved until the owner says so): every correction above. In particular, strip forms for in-flight, restart-required and failed states (5); a Revert in the popover (7); conditional restoration copy (6); the checkmark as the only mark of the chosen channel (14).
- New decisions needing the owner's approval:
  1. Whether the Updates page and its "2 new" badge stay alongside the popover, and whether previews belong on it (9).
  2. Where feedback on a regular build goes (10).
  3. Fieldnotes hover, pressed and selection surfaces, ledger `fieldnotes-state-surfaces` (13).
  4. The edge role for floating surfaces: `divider` or `control-border`, ledger `control-roles-provisional` (20).
  5. Whether choosing an older channel downgrades at once, asks first, or waits for that channel to pass the running build (8).

## Validation coverage

| Area | Checked | How | Not checked, and why |
|---|---|---|---|
| Themes | Partly | Read every sketch node against both packs' bindings | Fieldnotes menu, select and text area aren't drawn. No native renders: nothing is built. |
| Widths | Partly | The sketch's 240pt sidebar and its 200pt update state | No other strip state at 200pt. No window widths: nothing is built. |
| Interaction states | Partly | Drawn states in the sketch: rest, hover, selected, focused, disabled, and the lifecycle | Pressed, expanded select, unavailable, and keyboard highlight aren't drawn |
| Contrast | Yes | Computed from registry and sketch hex values (findings 2, 19, 20). Text pairs pass: attention on its surface 6.92 M and 5.40 F; primary on sidebar 8.94 M and 6.35 F; failure ink 4.82 M and 5.44 F; muted ink 4.99 to 6.39. | No renders over art. `both_appearances_meet_the_contrast_minimums` not run: no new roles are bound. |
| Keyboard and focus | No | | Proposal only: no tests exist, and the sketch doesn't specify order or restoration (21) |
| Names and roles | No | | Nothing is labelled: no `labelled` calls exist for these surfaces (19, 21) |
| Screen reader | No | | Unverified: no agent can check VoiceOver, and the owner hasn't |
| Text scaling | No | | Unavailable: not honoured yet |
| Reduce Motion | No | | No motion is specified, and nothing renders (21) |

## Engineering handoff

1. Take the owner's decisions 1, 2 and 5 (Design decisions above) to the owner. Decisions 3 and 4 are the design system owner's to raise.
2. Redraw the sketch with: the preview lifecycle (1); strip forms for in-flight, restart-required and failed (5); a Revert path (7); a channel change to an older build (8); the failure states (12); the composer's container and draft handling (11); long Job titles and the narrow preview state (18).
3. Fix the drawn details: control edges on `control-border` and fields on `window` (2); strip wording (3); the restart label (4); restoration copy (6); the menu highlight (14); colours, type and heights as registry names (15, 16); the preview header in sentence case (17); names for both strip targets (19); drop the hint line and "Later" (23).
4. Wait for the design system owner's shared select, menu, popover, text area, progress, receipt and reconciled button (22) before building. Don't build stand-ins.
5. Specify motion, keyboard, focus and names per surface (21), then build and dispatch the implementation review with native `--shot` renders in both themes at 1440, 1024, 768 and 360, focused and `--reduce-motion` states, and the tests for keys and focus.

## Independence

A separate Armada Job (`2c92367f`), started by the design system owner: its own session, slot and context. It had none of the Update Delivery Job's (`b800fea2`) reasoning beyond what the sketch, its thread note and the owner's direction show, and it didn't message that Job or the Shared Updater Components Job. Same model family as the implementer.

## Resolution

Recorded by session `3cffcbec`, the design system owner's Job. The owner answered design decisions 5, 1 and 2 above (findings 8, 9 and 10) in the quiz "Voyage slice", round 2, on 10 Dec 2026. The rulings are ledger version 19, `voyage-slice-rulings-2026-12-10-round-2`. He answered design decision 3 (finding 13) in the picture takes "Fieldnotes selected row" the same day. That ruling is ledger version 20, `fieldnotes-selection-edge`. He answered design decision 4 (finding 20) in the picture takes "Popover edge", also the same day. That ruling is ledger version 21, `popover-divider-edge`. The owning Job, Update Delivery (`b800fea2`), builds them. Marlotte's Fleet, which the ruling on finding 10 depends on, is not built yet: a separate Job (`8b03ffe6`) is planning its first slice.

| Finding | Status | Commit | What changed |
|---|---|---|---|
| UXR-20261210-update-channel-8 | resolved | | Resolved by ruling: ledger v19 `voyage-slice-rulings-2026-12-10-round-2`. The owner chose "Wait until it passes". Choosing a channel whose newest build is older than the running one never downgrades, and the popover says "You'll move to Stable when Stable passes Nightly 61". He rejected "Ask, then downgrade" and "Downgrade at once". The finding's acceptance asks for a drawn state for an older channel and one for a newer channel. The older one is ruled and not drawn. The newer one is not covered by the ruling and is still to be drawn. Not built. |
| UXR-20261210-update-channel-9 | resolved | | Resolved by ruling: ledger v19 `voyage-slice-rulings-2026-12-10-round-2`. The owner chose "Keep it as Build history". The popover's "Build history" opens the Updates page. It carries no "2 new" count badge, and previews are listed apart from channels. He rejected "Keep it as you picked it" and "Drop it, popover only". The ruling is not drawn yet, and the acceptance criterion that only one sidebar element signals an available update is checked when the sketch is redrawn. Not built. |
| UXR-20261210-update-channel-10 | resolved | | Resolved by ruling: ledger v19 `voyage-slice-rulings-2026-12-10-round-2`. The owner chose "A Marlotte feedback list" and added a note, which overrides the option's wording that placed the list in Armada: "Stored as numbered reports in Marlotte's Fleet, readable from the CLI and API; the footer names the report number." The regular-build footer names the report number. [fleet.md](../../contracts/fleet.md) covers report capture, and Project Posts subscribe to incoming reports. Not built, and it depends on Marlotte's Fleet, which does not exist yet. |
| UXR-20261210-update-channel-13 | resolved | | Resolved by ruling: ledger v20 `fieldnotes-selection-edge`, which settles `fieldnotes-state-surfaces`. The owner chose "Light fill with a 1pt green outline". In Fieldnotes, a selected row or item in every list and menu, the select menus included, has the `selection` fill #D5E4D9, a 1pt inset outline in `selection-edge` (a reference to `primary` #2E5A44, 6.35:1 on `sidebar`), a semibold label in `ink`, and meta text that stays `ink`. `hover` #E8E1D2 and `pressed` #E5DDCD are approved as proposed. He rejected "Light fill, bold text only" (the fill is 1.06:1 on the sidebar) and "Solid green fill, white text" (louder than Midnight, competes with the primary buttons). The finding's acceptance asks for Fieldnotes versions of the menu, the select and the text area on approved roles, and those drawings are not made yet. Not built. |
| UXR-20261210-update-channel-20 | resolved | | Resolved by ruling: ledger v21 `popover-divider-edge`. The owner chose "The divider edge, as in the specimens" and overrode the engineering pick, "The 3:1 control edge". Every popover and floating menu, in both themes, is flat with the `elevated` fill (#1B2936 Midnight, #FFFFFF Fieldnotes) and a 1pt `divider` edge (#293847, #D6CEC0). `control-border` stays the 3:1 edge for controls and is not used for a popover's edge. He accepted the trade-off the finding names: the edge reads about 1.4 to 1.5:1 against the page, so separation comes from the `elevated` fill and the edge together, not from a 3:1 boundary. The sketch's update and preview popovers already draw `divider`. The components plan (`updater-components-brief.md`), which uses `control-border` for popovers, follows this ruling. Not built. |

These rulings (v19, v20 and v21) settle findings 8, 9, 10, 13 and 20. They do not settle findings 1 to 7, 11, 12, 14 to 19 and 21 to 24. Finding 2 stays open. Under v21 the channel menu's panel is edged in `divider`, and the select and the text area keep `control-border`.
