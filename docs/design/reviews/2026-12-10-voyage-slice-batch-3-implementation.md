# UX review: Voyage slice batch 3, live output, run receipt and action card, implementation

| | |
|---|---|
| Date | 2026-12-10 |
| Stage | `implementation` |
| Owning Job | Armada session 3cffcbec |
| Build | `armada/session-3cffcbec` at `dc783d1` (batch 3) and `80378b5` (fixes 35 to 45), rendered from the shared working tree. That tree held another agent's uncommitted edits to `shell.rs`, `lab_tests.rs` and `design/registry/v1.json`; none touch `live.rs`. |
| Reviewer | `ux-reviewer` subagent |
| Input | `live-output` (none, queued, executing, streaming, paused, interrupted, reconnecting, resumed, gap, unresolved), `run-receipt` (complete, failed, cancelled, evidence-saved) and `action-card` (requested, focused, pressed, sending, approved, stale, refused, offline, replayed) in `crates/marlotte/src/voyage_slice/live.rs` and `live_tests.rs`. Fixes 35 to 45 against `2026-12-10-voyage-slice-batches-1-2-implementation.md`. Spec `docs/design/voyage-slice-scope.md`, ledger v19 to v21. Fresh `--shot` renders of all 23 states, both themes, at 1440 and 360; the Job's `g4-live` (1440, 1024, 768, 360) and `g4-shell/fixes-35-45` renders. |

Finding numbers continue from 46, after the batches 1 and 2 record.

## Summary

The live output is honest and calm: every run state says what Fleet said in words, the gap names what was lost without inventing lines, paused holds the reading place and counts what arrived, and every ink clears 4.5:1 on its real surface in both themes, the code surface included. The action card's approve-once lock works, as the tests prove, but the card drops keyboard focus whenever Approve leaves or becomes disabled, and its recovery action, Retry, reads weaker than the disabled button beside it. Fixes 35 to 45 landed: ten are met, and 35 is partial only at 360, where a fix is already decided.

## Verdict

Changes required

No finding is Blocking. The two Major findings sit on the approve path, which is what this batch exists to prove, so they should land before the card is composed into the Voyage page.

## Findings

### UXR-20261210-voyage-slice-batch-3-46: The action card drops keyboard focus when Approve goes away or becomes disabled

| | |
|---|---|
| Kind | Quality |
| Severity | Major |
| Surface | `action-card` |
| Issue | Approve holds the card's `approve` focus handle. When Fleet records the approval, Approve is removed and nothing tracks the handle. When the reply is stale, or the feed drops, Approve is redrawn with `disabled_button`, a new element with no focus handle and no tab stop. In all three cases a person who pressed ⌘↵ or Return on Approve is left with focus on nothing. The card then has no focusable element: Open Sitting is inert, the receipt line is text. |
| Evidence | `live.rs` `action_card` lines 314 to 341: `approved` returns `None` for the button; `stale` and `offline` return `disabled_button(...)`. Only `requested`, `pressed`, `sending` and `refused` use `approve`. The test `command_return_approves_once_and_locks_the_card` checks focus while locked, but not after approved, stale or offline. |
| Authority | Principles, Accessibility: "Focus restoration", "Keyboard navigation". The scope's action-card map: approved, stale and offline are states reached while the person is on the card. |
| User impact | A keyboard or VoiceOver user approves, then hears nothing and has to find their way back from the top of the window. The same happens when the feed drops while they are deciding. |
| Correction | Keep focus on the card. When Approve leaves or is disabled, move focus to the card itself (track the `approve` handle on the card's group, programmatic focus only, no extra tab stop) or to the line that replaced Approve, so the receipt or reason is what is read next. |
| Acceptance criteria | A test focuses Approve, then replays to `approval-answered`, `approval-stale` and `interrupted`; after each, `window.focused()` is the card or an element inside it, and its accessible name or description includes the new line ("Approved by you…", "The plan changed…", "Offline…"). |
| Design system gap | No |

### UXR-20261210-voyage-slice-batch-3-47: Retry looks weaker than the disabled Open Sitting beside it

| | |
|---|---|
| Kind | Quality |
| Severity | Major |
| Surface | `action-card` refused |
| Issue | Refused draws Retry with `State::Error.recover()`'s `Look::Accent`, which is an `elevated` fill with `primary` ink. On the card that fill disappears in Fieldnotes (`elevated` and `card` are both `#FFFFFF`, 1.00:1), so Retry reads as loose green text, offset 12pt from the chip and reason above it, while Open Sitting, which is disabled, has a visible `disabled-surface` box. In Midnight Retry's box is `#1B2936`, the same colour as the disabled Open Sitting's `disabled-surface`, so the two differ only by ink. |
| Evidence | `action-card --state refused`, both themes, 1440 and 360. Pack values: Fieldnotes `card` is a ref to `elevated`; Midnight `elevated` and `disabled-surface` are both `#1B2936`. |
| Authority | Principles, native quality: "Clear information hierarchy". The scope's refused row: "the shared error state with the reason, and Retry". Retry takes Approve's place, so it is the card's primary action. |
| User impact | After a refusal, the one thing the person can do looks like the least pressable thing on the card. |
| Correction | Draw Retry in the card with `Look::Filled`, as Approve was. If the shared error state should keep Accent elsewhere, the card overrides it, or Accent gets a container that shows on `card`. |
| Acceptance criteria | `action-card --state refused` in both themes: Retry has a visible container, its fill differs from Open Sitting's, and its text starts on the same left edge as the chip and reason once the container's padding is counted. |
| Design system gap | Yes: `Look::Accent` has no visible container on `card` in Fieldnotes. |

### UXR-20261210-voyage-slice-batch-3-48: The lock doesn't show at the press, and the button shrinks under the pointer

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | `action-card` pressed, sending |
| Issue | Pressed draws exactly what requested draws: same words, same Filled look, the lock only in the tooltip ("Sending your approval."). The words change at sending. Then Approve narrows from "Approve Step 2" to "Approving…", about 21pt, and Open Sitting moves left under a pointer that may still be there. This is apart from the pressed fill for Filled buttons, which is going to the design checkpoint. |
| Evidence | `action-card --state pressed` and `requested` are identical in both themes; in `sending` at 1440, Open Sitting's left edge is 21pt further left than in `requested`. |
| Authority | Scope action-card map, pressed: "Pressed button at once; the card's buttons lock". Principles, human-centered agent activity: "Users should never have to wonder whether Marlotte received their action", and distinguish immediate local acknowledgment from pending dispatch. |
| User impact | Someone who clicks and sees nothing change may click again; the lock catches it, but the card gave no sign the first press landed. A moving neighbour invites a misclick. |
| Correction | Change the words to "Approving…" at the press (pressed), and keep sending as is. Hold Approve's width across both labels with a minimum of its requested width. |
| Acceptance criteria | `pressed` and `requested` differ in what is drawn. Open Sitting's left edge is the same in `requested`, `pressed` and `sending` at 1440 and 360. |
| Design system gap | No |

### UXR-20261210-voyage-slice-batch-3-49: Unresolved uses the "Decision needed" glyph while Fleet is the one checking

| | |
|---|---|
| Kind | Compliance |
| Severity | Minor |
| Surface | `live-output` unresolved |
| Issue | "Outcome not known yet. Fleet is checking." is drawn with `Glyph::Decision`, which `glyphs.rs` names "Decision needed". Nothing is asked of the person here. The same glyph is right on the stale card, where the person must review. |
| Evidence | `live-output --state unresolved`, both themes; `live.rs` `run_status`. |
| Authority | Foundations §7's status glyphs, as built in `glyphs.rs`: Decision means the person must decide. |
| User impact | A person scanning glyphs reads "your move" on a state where they should wait. |
| Correction | Use `Glyph::Waiting` for unresolved, keeping the `attention` ink. |
| Acceptance criteria | `live-output --state unresolved` shows the Waiting shape; the status-words test checks the glyph too. |
| Design system gap | No |

### UXR-20261210-voyage-slice-batch-3-50: A cancelled run's receipt uses the Waiting glyph for a run that has ended

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | `run-receipt` cancelled |
| Issue | "Cancelled by Navigator" is drawn with `Glyph::Waiting`, the dashed ring that interrupted and reconnecting use. A receipt is final, and the glyph says something is still to come. |
| Evidence | `run-receipt --state cancelled`, both themes. |
| Authority | Foundations §7: Waiting is a state that will change. Scope: the receipt is the run's end state. |
| User impact | Cancelled reads as paused or pending next to an interrupted live run. |
| Correction | Draw cancelled with no glyph, or add a stopped shape to the §7 set and use it here. |
| Acceptance criteria | `run-receipt --state cancelled` uses a shape no live, non-final state uses. |
| Design system gap | Yes: §7 has no shape for a stopped or cancelled run. |

### UXR-20261210-voyage-slice-batch-3-51: In Fieldnotes the gap divider's rules are bright cream stubs on the dark code surface

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | `live-output` gap, unresolved |
| Issue | The gap's two rules take `divider`, a surface role. On the Fieldnotes code surface that is `#D6CEC0` on `#1A2023`, 10.55:1, so the rules are the brightest marks in the log after the text. In Midnight the same rules are 1.54:1 and quiet, as intended. |
| Evidence | `live-output --state gap` and `unresolved`, Fieldnotes, 1440 and 360. Ratios from pack values. |
| Authority | Principles, native quality: "Clear information hierarchy". In Midnight the same rule is quiet, so the two themes disagree on what the rule is. |
| User impact | The eye lands on the rules before the words that explain them. |
| Correction | Give the code surface its own rule role (a `code-divider`, close to the code surface in both themes) and use it here. This can ride with the `code-output-inks` checkpoint. |
| Acceptance criteria | The gap rule is between 1.3:1 and 2:1 on `code-surface` in both themes, and the contrast test checks it. |
| Design system gap | Yes: no divider role for the code surface. |

### UXR-20261210-voyage-slice-batch-3-52: ⌘↵ is never shown on the card

| | |
|---|---|
| Kind | Compliance |
| Severity | Minor |
| Surface | `action-card` |
| Issue | ⌘↵ works on the card in requested and refused, but it is only in the button's `aria_description`. Sighted people never see it. |
| Evidence | `live.rs` `pressable`; `action-card --state requested` and `focused`, both themes. |
| Authority | Scope element 30 cites `04_action_card_native_macos_compact` (Esc, ⌘↵), which shows the shortcut as a keycap on the primary button. Esc being unbound is already decided and not raised here. |
| User impact | The fastest way to approve goes unnoticed. |
| Correction | Show ⌘↵ as a keycap on Approve (and on Retry when it takes Approve's place), using the keycap already drawn in `search-field`. |
| Acceptance criteria | `action-card --state requested` and `refused` show ⌘↵ on the primary button in both themes; the keycap ink is 4.5:1 or more on its fill. |
| Design system gap | Yes: the keycap is bespoke to `search-field`; a second use is the point to share it. |

### UXR-20261210-voyage-slice-batch-3-53: The status line's name changes every second inside a Status node

| | |
|---|---|
| Kind | Evidence |
| Severity | Minor |
| Surface | `live-output` executing, streaming, gap |
| Issue | The status line is labelled `Role::Status` with its full words, "Streaming · 25s". The decided local clock will change that name every second. If VoiceOver treats Status as a live region, it will announce the elapsed time without pause. |
| Evidence | `live.rs` `live_output` line 194. Screen reader behaviour is unverified. |
| Authority | Principles, Accessibility: "Screen reader behavior" is validated, not assumed. |
| User impact | A screen reader user hears a running count over whatever they are reading. |
| Correction | Name the Status node by its state ("Streaming", "Interrupted · last update 14:22:26") and keep the elapsed time in the drawn text and the description, outside the live name. |
| Acceptance criteria | The status-words test asserts the Status node's name has no ticking seconds while the drawn text keeps them; VoiceOver confirmation recorded when the owner checks it. |
| Design system gap | No |

### UXR-20261210-voyage-slice-batch-3-54: The Lab draws batch 3 only in a 360pt column

| | |
|---|---|
| Kind | Evidence |
| Severity | Minor |
| Surface | Design Lab: `live-output`, `run-receipt`, `action-card` |
| Issue | `ground` caps every specimen at `narrow_min_width` (360pt), so the 1440, 1024 and 768 shots of these three components are the 360pt layout on a wider ground. No shot shows the log or receipt at the block width it will have in the Voyage page. That is why the gap divider wraps to two lines even at 1440. |
| Evidence | `lab.rs` `ground`, line 55; `live-output --state gap` at 1440 and 360. |
| Authority | Ledger v19 D5 and the scope's widths: components are judged at 1440, 1024, 768 and 360. |
| User impact | None directly; a wide-layout problem would go unseen until composition. |
| Correction | Let `live-output` and `run-receipt` take the frame's width up to the block's maximum in the Lab, keeping the 360 cap for rows and the card. |
| Acceptance criteria | `live-output --state gap --width 1440` draws the log wider than 360pt and the gap words on one line; at 360 they may wrap, with the rules centred on the words. |
| Design system gap | No |

### UXR-20261210-voyage-slice-batch-3-55: "rev 2" and the time break across lines at 360

| | |
|---|---|
| Kind | Quality |
| Severity | Suggestion |
| Surface | `action-card` stale, approved |
| Issue | At 360 "Earlier: approved by you · 14:10 · rev 2" wraps with "2" alone on the second line. |
| Evidence | `action-card --state stale --width 360`, both themes. |
| Authority | None beyond readability. |
| User impact | A lone "2" is hard to read as a revision. |
| Correction | Join "rev" and its number, and the "·" with the item after it, with non-breaking spaces, as the presence heading now does. |
| Acceptance criteria | At 360 no line of the stale or approved text starts with a bare number or "·". |
| Design system gap | No |

### UXR-20261210-voyage-slice-batch-3-56: Stale asks the person to review with no way to do it from the card

| | |
|---|---|
| Kind | Quality |
| Severity | Suggestion |
| Surface | `action-card` stale |
| Issue | "The plan changed to rev 4. Review it before approving." comes with Approve disabled and nothing to press. Nothing says that Approve comes back when the first mate asks again at rev 4, which is what the fixture does next. |
| Evidence | `action-card --state stale`; fixture `fleet-events.jsonl` lines 29 to 31. |
| Authority | Scope stale row (words as written). Principles, human-centered agent activity: distinguish requests for human input. |
| User impact | The person may look for a review control that isn't there. |
| Correction | Keep the scope's words and add what happens next, for example "Approve returns when the first mate asks again.", or point to the plan step once the plan is on the page. A wording change needs the scope updated too. |
| Acceptance criteria | The stale card says what re-enables Approve, and the scope's row says the same. |
| Design system gap | No |

### UXR-20261210-voyage-slice-batch-3-57: The receipt summary says "Failed" twice

| | |
|---|---|
| Kind | Quality |
| Severity | Suggestion |
| Surface | `run-receipt` failed |
| Issue | "Failed · 1 failed · 4 passed · 9.4s". The glyph and ink already say failed. |
| Evidence | `run-receipt --state failed`, both themes. |
| Authority | None beyond concision. |
| User impact | Small; one more word to read. |
| Correction | "1 failed · 4 passed · 9.4s" with the Failed glyph, and "5 passed · 4.2s" with the Done glyph for complete. |
| Acceptance criteria | The receipt summary names the outcome once. |
| Design system gap | No |

### UXR-20261210-voyage-slice-batch-3-58: The wrapped presence heading now starts its second line with "·"

| | |
|---|---|
| Kind | Quality |
| Severity | Suggestion |
| Surface | `presence-card` |
| Issue | Fix 44 met its words: no line ends in "·". At 200 the heading now reads "First mate" then "· Working", and "· Waiting for you" in the waiting state. |
| Evidence | `sidebar-shell --state min` and `presence-card --state waiting`, Fieldnotes, `fixes-35-45`. |
| Authority | Finding 44's intent: the separator doesn't dangle. |
| User impact | Small; a stray dot leads the line. |
| Correction | When the state wraps, drop the "·" and let the state stand on its own line. |
| Acceptance criteria | At 200 and 240, no presence line starts or ends with "·". |
| Design system gap | No |

## Fixes 35 to 45

| Finding | Status | What I checked |
|---|---|---|
| 35 Top bar crumbs | Partial | 1440, 1024 and 768, both themes: no overlap, ☰ first, ⌕ in place of the field, crumbs end in "…". At 360 the crumbs collapse to "Marlotte / .. / ..": the fix (drop the project crumb, keep the voyage crumb) is already decided and in progress, so this is not re-raised. More opens the shared menu with Customize and the disabled Delegate. Test `the_top_bars_controls_never_overlap_and_the_sidebar_toggle_stays_first` passes. |
| 36 Selected plan step semibold | Met | `plan-step-row --state selected`, Fieldnotes: semibold title on `selection` with the edge. Test `a_selected_rows_title_is_semibold` passes. |
| 37 Inspect disabled | Met | `resource-row` rest and focused: `disabled_button`, which has no hover style. |
| 38 Overlay focus | Met | `sidebar-shell --state overlay` at 768 shows focus on Voyages. Test `the_overlay_sidebar_takes_focus_and_gives_it_back` covers open, Escape, outside press, focus back to ☰ and the tab walk. |
| 39 Inert reasons | Met | Tooltip shots of Delegate Step's reason, both themes. Test `every_disabled_control_is_marked_disabled_and_shows_its_reason_on_hover` asserts the disabled flag on a row, the search field and a button, and the tooltip on the button. |
| 40 Overlay fill | Met | `elevated` with a divider edge on its right, both themes, 768. |
| 41 Glyphs | Met | `sidebar-shell --state min` (200): five place glyphs of one weight on one vertical line; ☰ and ⌕ centred in their boxes. |
| 42 Status shapes | Met | `glyphs --state status`: six distinct shapes; Done, Running, Ready and Failed differ. |
| 43 Resource title | Met | `tooltip --state full-title` shows the whole title under the focused row; the shared tooltip shows on hover and focus. |
| 44 Presence break | Met | No line ends in "·" at 200 or 240. Finding 58 suggests a follow-up. |
| 45 Lab 360 column | Met | `resource-row --width 360` shows the whole row. Finding 54 is the other side of the same cap. |

## Shared component assessment

- Reused: `shared_states::button`, `disabled_button`, `inert`, `state_chip` (Error, Offline), `State::Error.recover()`, `ring_around`, the shared tooltip, `glyph` and the §7 status set, `avatar_at`, `labels::labelled`.
- Missing shared components: a shared keycap (finding 52); a code-surface divider role (finding 51); a stopped glyph (finding 50).
- Bespoke where a shared one exists: None. The gap divider and status line are new and local, which is right for one use.

## Design decisions

- Existing approved requirements applied: the scope's live output and action-card maps, ledger v20 selection, v21 flat floating surfaces with a divider edge, §7 status glyphs, the settled items in the brief (log tab stop, Esc unbound, paused wording, local clock, fixture time, MORE_BELOW, one popover at a time), and the checkpoint items (Fieldnotes code surface inks, no pressed fill for Filled, Evidence as a label), none of which I raised.
- Proposed refinements (not approved until the owner says so): Retry drawn Filled on the card (finding 47); "Approving…" at the press (finding 48); a code-surface divider role (finding 51); a stopped glyph (finding 50).
- New decisions needing the owner's approval: None. Finding 56 changes the scope's stale wording only if the owner agrees.

Checked and passed, with no finding:

| Check | Result |
|---|---|
| Streaming and follow | The log follows its newest line; scrolling up pauses and holds the place while lines arrive; "Paused · N new lines ↓" counts them; pressing it or scrolling back to the bottom follows again. Tests `the_output_follows_…` and `scrolling_back_…` pass. The paused control sits on the status line, right edge flush with the log, at 1440 and 360. |
| Gap wording | "Some output wasn't kept. Showing the current state." between two rules, then only the current line; no invented lines. At 360 it wraps to two lines with the rules centred on the words. |
| Unresolved wording | "Outcome not known yet. Fleet is checking." The scope's words exactly (glyph aside, finding 49). |
| Approve-once lock | Two ⌘↵ and a click send one call; focus stays on the locked button; `press_approve` refuses stale and offline. Test `command_return_approves_once_and_locks_the_card` passes. |
| Disabled reasons | Open Sitting "Sittings aren't in this build.", stale and offline Approve reasons, all in the shared tooltip and as the AccessKit description; tests pass. Stale and offline also say their reason in the card's text. |
| Edges | Status glyph, log, receipt title, summary and evidence line share one left edge; the paused control's right edge meets the log's. Card chip, reason, receipt line and buttons share the body's left edge (Retry in Fieldnotes aside, finding 47). |
| Corners | Log and card both `radius-md`; button and chip corners `radius-xs`. |
| Focus ring | Approve's ring is concentric with its `radius-xs` corners in both themes (`focused`, zoomed). The More menu's focused item ring sits inside the panel without clipping at 360. |
| Ink contrast | Every text ink 4.5:1 or more on its real surface, both themes (table below). |

| Ink on surface | Midnight | Fieldnotes |
|---|---|---|
| `on-code-surface` on `code-surface` | 15.13 | 13.81 |
| `code-running` / `code-success` / `code-failure` / `code-attention` on `code-surface` | 8.52 / 9.94 / 6.58 / 9.78 | 7.58 / 8.84 / 5.86 / 8.70 |
| `execution` / `attention` / `success` / `failure` / `ink-secondary` on `surface` (status lines) | 8.15 / 9.36 / 9.51 / 6.30 / 8.49 | 6.34 / 5.75 / 7.12 / 6.03 / 7.05 |
| `ink-primary` / `ink-secondary` / `ink-muted` on `card` | 13.61 / 7.99 / 6.39 | 15.76 / 7.81 / 6.19 |
| `success` / `attention` on `card` (approved, stale) | 8.94 / 8.80 | 7.89 / 6.36 |
| `on-primary` on `primary` (Approve) | 9.94 | 7.89 |
| `primary` on `elevated` (Retry) | 7.96 | 7.89 |
| `disabled-ink` on `disabled-surface` | 5.69 | 4.67 |
| `failure` on `failure-surface` (Error chip) | 4.96 | 5.94 |
| `attention` on `window` (Offline chip) | 9.78 | 5.31 |
| `focus` on `card` / `code-surface` (3:1) | 6.88 / 7.65 | 4.52 / 3.65 |
| `divider` on `code-surface` (gap rule) | 1.54 | 10.55 (finding 51) |

Midnight `card` resolves to `sidebar` (`#141F2B`). The contrast test checks status inks on `card` and `selection` but not on `surface`, where the status lines sit; all pass today.

## Validation coverage

| Area | Checked | How | Not checked, and why |
|---|---|---|---|
| Themes | Midnight, Fieldnotes | `--shot` from the working tree and the Job's renders | None |
| Widths | 1440 and 360 for all 23 states; 1024 and 768 from the Job's renders | `--width` | Product widths for the log and receipt: the Lab caps them at 360 (finding 54) |
| Interaction states | Every catalogue state of the three components | `--shot` and tests | Hover on a locked Approve and the paused control's focused look: no Lab state for either |
| Contrast | Every text ink on its real surface, plus rules, chips, buttons and focus | WCAG ratios from `midnight/pack.json` and `fieldnotes/pack.json` | None |
| Keyboard and focus | ⌘↵, the lock, focus while locked, focus after state changes (finding 46), Approve's ring | Tests, code reading and `focused` shots | A live tab walk through a composed Voyage page: not composed yet |
| Names and roles | Region, Log, Status, ListItem, Splitter, Group, Button, disabled flags and descriptions | Code and the tests' label book | Whether `Splitter` is the right role for the gap divider in VoiceOver: unverified |
| Screen reader | No | | Unverified unless the owner checked it with VoiceOver (see finding 53) |
| Text scaling | No | | Unavailable: not honoured yet |
| Reduce Motion | The card's avatar takes `reduce_motion`; the tooltip respects it; the status glyphs are static | Code reading | Motion on a live window |

Tests: `cargo test -p marlotte --lib voyage_slice` on the working tree, 21 passed.

## Engineering handoff

1. Finding 46: keep focus on the card when Approve is removed or disabled; add the test.
2. Finding 47: draw Retry Filled on the card.
3. Finding 48: "Approving…" at the press, and a fixed width for Approve.
4. Finding 49: Waiting glyph for unresolved. One line.
5. Finding 53: keep the seconds out of the Status node's name.
6. Finding 54: a wider Lab frame for `live-output` and `run-receipt`, then re-shoot gap at 1440.
7. Findings 50, 51 and 52 need a shared piece (stopped glyph, code divider, keycap); 51 can go with `code-output-inks`.
8. Findings 55 to 58 as time allows.

## Independence

`ux-reviewer` subagent dispatched by the owning Job. I saw the code at `dc783d1` and `80378b5`, the working tree, the Job's renders and the brief's lists of settled and checkpoint items, which I did not raise. I did not see the implementer's reasoning beyond code comments and commit messages.

## Resolution

Filled in by the owning Job.
