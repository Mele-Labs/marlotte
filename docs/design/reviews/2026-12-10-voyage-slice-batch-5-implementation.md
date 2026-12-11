# UX review: Voyage slice batch 5, inspector panel and segmented control, implementation

| | |
|---|---|
| Date | 2026-12-10 |
| Stage | `implementation` |
| Owning Job | Armada session 3cffcbec |
| Build | `armada/session-3cffcbec`: batch 5 at `2247c25`, fixes 46 to 48 at `6f4bf90`, fixes 49 to 58 at `7cc4ae4`. Renders come from the shared working tree through `target/debug/examples/design-lab`. The first renders were taken while the tree still held the implementer's uncommitted edits: a refused segment drawn as `Look::Disabled`, and the Source binding's `binding_words`/`Source` change. Those edits have since landed as `cd40616` and `c5b3b0a`, so the renders match `c5b3b0a`. |
| Reviewer | `ux-reviewer` subagent |
| Input | `inspector-panel` (open, custom-height, segment-focused, shared-source) and `segmented-control` (chosen, none, focused, disabled) in `crates/marlotte/src/inspector.rs`, `shared_states.rs` (`segmented`) and `plugin_host/page.rs` (`placement`, `binding`, `about`, `close_inspector`, the sheet test at render). Spec `docs/design/voyage-slice-scope.md` rows 32 to 35 and decisions 2 and 3; ledger v19 D5; `authority.md` line 147; `docs/contracts/app.md` line 15; references `final_10b_voyage_workspace_midnight` (inspector) and tier-2 `accepted_07_navigation_shell_drawer_two_zone_grid` (segmented views). Builder renders in the Job's `batch5` scratch folder. Fixes 46 to 58 against `2026-12-10-voyage-slice-batch-3-implementation.md`. |

Finding numbers continue from 59, after the batch 3 record.

The dispatch lists these as already decided, and this review does not raise them: a refused segment is `Look::Disabled`; Source binding reads "voyage://v-04/plan · Auto-updates on Sitting completion" from a new interchange field; at 1440 the Lab stage cuts off the beside inspector; sheets at 480pt high scroll; finding 50 means no glyph on a cancelled receipt; finding 51 stays as it was.

## Summary

The inspector follows 10B's structure. It sits beside the blocks or becomes a sheet at the 860 line, counting the sidebar exactly as `layout_at` does. Escape and Close return to Inspect, and every ink passes in both themes. The weak point is the band just above the sheet line. From about 1100 to 1300 the inspector stays beside the blocks while the two columns stay two, so blocks drop to about 170pt and break. The segmented control works, but it gives every segment a tab stop, and its unchosen text doesn't line up with the field name above it. Fixes 46 to 58 are all met as written.

## Verdict

Approved with nonblocking refinements

## Findings

### UXR-20261210-voyage-slice-batch-5-59: With the inspector beside, the two columns squeeze to about 170pt and blocks break

| | |
|---|---|
| Kind | Quality |
| Severity | Major |
| Surface | `inspector-panel` (open, custom-height), at a 1100 frame with the 240 sidebar |
| Issue | At 1100 the page is 860 wide, which is not below the 860 line, so the inspector sits beside the blocks. That leaves the content about 452pt after padding. Split 7/5, the right column is about 170pt. The audit block's title wraps, Inspect drops to its own line, and the matrix is clipped to a single stroke. The columns stay two because `columns_stack_below` (1024) reads the window width, not the width the inspector leaves. The same squeeze holds up to about 1300, where the content first reaches about 700pt. |
| Evidence | `ip-open-midnight-1100.png` and `ip-custom-height-fieldnotes-1100.png` (crops `crop-ip-*-1100.png`); `ip-open-midnight-1099.png`, which shows the sheet one point narrower; `shell.rs:109` (`columns` from `window`); `page.rs:1541` (`least` from the page's canvas) |
| Authority | `authority.md` line 147: `columns_stack_below` 1024 is provisional, and the ruling names 768 and 360 (step: engineering proposal, not approved). Ledger v19 D5 sets the sheet line only. Otherwise a Quality judgement (`ux-review.md`, What you judge). |
| User impact | Inspecting a block is exactly when the person is looking at it, and at common laptop widths (1280 with the sidebar out) opening the inspector breaks the blocks it is inspecting. |
| Correction | Stack the columns by the width left for them, not by the window: stack when content width is below two blocks' least width plus the gap (for example `2 × narrow_min_width`). Raising the sheet line to suit is the other option, but it gives up beside-inspection at 1280. Either one changes a provisional role, so the owner rules at the checkpoint. |
| Acceptance criteria | At 1100 and 1280 with the 240 sidebar and the inspector beside, no block is narrower than `narrow_min_width`, every block title fits on one line, and Inspect stays in its row. A lab test holds the stack at the inspector-beside widths. |
| Design system gap | No |

### UXR-20261210-voyage-slice-batch-5-60: Every usable segment is its own tab stop

| | |
|---|---|
| Kind | Compliance |
| Severity | Minor |
| Surface | `segmented-control` (all states), and the Height control in `inspector-panel` |
| Issue | Each usable segment sets `tab_stop(true)`, so Tab walks Compact, Standard and Tall in turn, and Left and Right also move between them. A macOS segmented control and an ARIA radio group take one tab stop, which is the chosen segment or the first usable one when none is chosen, and the arrows move within it. With three presets per inspector section the extra stops add up. Left and Right wrap, and Space and Return choose, which matches the scope and the commit. There is no Up, Down, Home or End. |
| Evidence | `shared_states.rs:492` (`tab_stop(true)` per segment), `:503-507` (left/right through `step_focus`); test `the_inspector_offers_height_presets_where_a_press_and_a_drag_are_one_undo_entry_each` (Right wraps past refused Compact, Space and Enter choose); `sc-focused-*.png` |
| Authority | macOS segmented-control and ARIA radio-group convention (`ux-review.md`, What you judge); `docs/contracts/app.md` line 13 (shared keyboard operations and focus behaviour); scope row 34 (arrows move, Space and Return choose) |
| User impact | Keyboard users tab through every preset to reach the next section, and the control behaves differently from every native segmented control. |
| Correction | Roving tab stop: only the chosen segment, or the first usable one when none is chosen, is a tab stop; Left and Right move focus and wrap as now. Up and Down can mirror Left and Right, as a radio group's arrows do. |
| Acceptance criteria | From the field before the Height control, one Tab lands on the chosen segment (on the first usable one when none is chosen) and the next Tab leaves the control. The existing arrow, Space and Return assertions still pass. |
| Design system gap | No |

### UXR-20261210-voyage-slice-batch-5-61: Close returns to Inspect even when a state's read button opened the inspector

| | |
|---|---|
| Kind | Compliance |
| Severity | Minor |
| Surface | `inspector-panel`, opened from a block's state body ("View cached", "Saved receipt", "Read saved summary") |
| Issue | `inspect()` runs from both the block's Inspect button and the read button in `state_body`. `close_inspector` always focuses `block.inspect`. Opened from the read button, Escape or Close sends focus to Inspect, not to the control the person pressed. The Inspect path is correct and tested. |
| Evidence | `page.rs:897-903` (`close_inspector`), `:1180-1183` (`open` from the read button), `:1099` (from Inspect); test `focus_enters_and_leaves_the_custom_view_and_returns_to_the_control_that_opened_the_inspector` covers Inspect only |
| Authority | `docs/contracts/app.md` line 15: "Return focus to the originating control when an inspector closes." (step: contract) |
| User impact | A keyboard or VoiceOver user lands on a different control from the one they left, inside a block whose state they were reading. |
| Correction | Have `inspect()` take the originating focus handle, keep it with `inspecting`, and focus it on close. |
| Acceptance criteria | A test opens the inspector from a repair or offline block's read button, presses Escape, and finds focus on that button. Close does the same. |
| Design system gap | No |

### UXR-20261210-voyage-slice-batch-5-62: The header puts eyebrow, title, Selected and Close on one row, and a long title wraps mid-row

| | |
|---|---|
| Kind | Compliance |
| Severity | Minor |
| Surface | `inspector-panel` header, beside |
| Issue | 10B stacks the "INSPECTOR" eyebrow above the title, with "Selected" at the right (`justify-between`). The build puts all four on one row: "INSPECTOR  Pack import checks  Selected  [Close]". In the remaining ~140pt, "Midnight contrast audit" wraps to two lines and "Selected" floats beside the middle of the wrap. The words match 10B. `inspector.rs` line 2 still documents the header as "INSPECTOR · <title> · Selected", which the code no longer draws. |
| Evidence | `crop-ip-custom-height-fieldnotes-1100.png`, `crop-ip-segment-focused-midnight-1100.png`; `inspector.rs:31-33`; `final_10b_voyage_workspace_midnight/code.html` lines 334-340 |
| Authority | 10B reference (step: approved reference); scope row 32 |
| User impact | The block's name, the one thing the header is for, is the part that wraps and loses its line. |
| Correction | Stack the eyebrow above the title as 10B does, with Selected (or Close in its place, if the owner prefers) at the right of the eyebrow line. Fix the module comment. |
| Acceptance criteria | Beside at 360, "Midnight contrast audit" sits on one line under the eyebrow; the eyebrow's left edge lines up with the section edges; Close's ring stays concentric. |
| Design system gap | No |

### UXR-20261210-voyage-slice-batch-5-63: The trackless segments' text starts 12pt right of the field names

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | `segmented-control` in `inspector-panel` Layout & placement |
| Issue | With no track, an unchosen segment is bare text inside `px 3` padding. The box lines up with "Height" above it, but "Compact" starts about 12pt to the right, so the only text edge out of line in the section belongs to the control. In the chosen state the fill makes the box the edge, so the misalignment shows most when none is chosen. |
| Evidence | `crop-ip-open-midnight-1100.png`, `ip-open-midnight-1099.png` (Compact against Height), `sc-none-*.png` |
| Authority | Tier-2 07 is trackless, so the trackless choice itself complies. The misalignment is a Quality judgement (`ux-review.md`, What you judge). |
| User impact | Small, but it is the first thing that looks off in a section of strict left edges. |
| Correction | Either pull the group left by the segment padding so the first text edge lines up, or draw a hairline track so the box is visibly the edge. |
| Acceptance criteria | In the `none` and `chosen` states, the first segment's text or its visible box lines up with the field names above it, in both themes. |
| Design system gap | No |

### UXR-20261210-voyage-slice-batch-5-64: The chosen segment's fill is faint against the section

| | |
|---|---|
| Kind | Quality |
| Severity | Suggestion |
| Surface | `segmented-control` (chosen, focused) |
| Issue | `selection` against `elevated` measures 1.25:1 in Midnight and 1.32:1 in Fieldnotes. The chosen state therefore relies on the ink change (on-selection against ink-secondary) more than on the fill. Tier-2 07 draws it the same way, so this is not a compliance break. |
| Evidence | `sc-chosen-midnight.png`, `crop-sc-focused-mn.png`; contrast table below |
| Authority | WCAG 1.4.11 for state indicators; tier-2 07 draws the same |
| User impact | At a glance in Midnight, which preset is set is easy to miss. |
| Correction | Consider a hairline `divider` edge on the chosen segment, or a stronger fill role, at the next pack pass. |
| Acceptance criteria | The chosen segment's edge or fill measures 3:1 against `elevated` in both themes, or the owner accepts 07's look. |
| Design system gap | No |

### UXR-20261210-voyage-slice-batch-5-65: "Width 7 of 12" doesn't say of what

| | |
|---|---|
| Kind | Quality |
| Severity | Suggestion |
| Surface | `inspector-panel` Layout & placement |
| Issue | The Width row reads "7 of 12". The 12 column grid is nowhere else on screen. |
| Evidence | `ip-open-midnight-1099.png` |
| Authority | Quality judgement (`ux-review.md`, What you judge) |
| User impact | Minor. A first-time reader has to guess at the unit. |
| Correction | "7 of 12 columns". |
| Acceptance criteria | The Width value names its unit. |
| Design system gap | No |

## Fixes 46 to 58

| Finding | Status | Evidence |
|---|---|---|
| 46 Focus held on the card after Approve goes | Met | `live.rs` `hold_card_focus`; test `focus_moves_to_the_card_when_approve_goes_or_is_disabled` asserts focus on the card at approved, stale and offline, its Group name with the new state ("Approved · 2. Validate… · rev 4"), and the ring drawn around it. Read, not run. |
| 47 Retry is Filled and lines up | Met | `ac-refused-fieldnotes-1024.png`: Retry is Filled `primary`, unlike the disabled Open Sitting, and its left edge lines up with the body text and the Error tag. |
| 48 Approving… at the press, nothing moves | Met | `ac-pressed-midnight-360.png`: "Approving…" at the press. Tests `command_return_approves_once_and_locks_the_card` and `approve_holds_its_width_while_sending` assert Approve's and Open Sitting's bounds equal across requested, pressed and sending. Read, not run. |
| 49 Unresolved uses Waiting | Met | `lo-unresolved-1440.png`: the dashed Waiting glyph beside "Outcome not known yet. Fleet is checking."; `live_tests.rs` asserts `Glyph::Waiting`. |
| 50 Cancelled receipt | Met (as decided: no glyph) | `rr-cancelled-1440.png`: "Cancelled by Navigator" with no glyph; `the_receipt_lists_failed_checks_first` asserts `None`. |
| 51 | Unchanged, as decided | Queued for the checkpoint. |
| 52 ⌘↵ keycap | Met | `ac-refused-fieldnotes-1024.png` shows ⌘↵ in Retry; `ac-pressed-midnight-360.png` shows none below 768; `ac-stale-midnight-1024.png` shows none on the disabled Approve. `on-primary` on `primary` is 9.94:1 (Midnight) and 7.89:1 (Fieldnotes). Test `approve_and_retry_show_their_keys_from_768`. |
| 53 Status name without ticking seconds | Met | `live.rs:271` labels the count as its own `Role::Timer`; `the_status_line_says_each_run_state_in_words_from_fleets_times` asserts the words and the count apart. VoiceOver unverified. |
| 54 Live output and receipt wider than 360 at 1440 | Met | `lo-unresolved-1440.png` and `rr-cancelled-1440.png`: a 640pt column (`lab.rs` `WIDE_COLUMN`); the gap words sit on one line. |
| 55 No line starts with a bare number | Met | `ac-pressed-midnight-360.png`; `bound` and test `a_number_keeps_to_the_word_before_it`. The stale and approved text at 360 was checked through the test only. |
| 56 Stale says what brings Approve back | Met | `ac-stale-midnight-1024.png`: "The plan changed to rev 4. Approve returns when Fleet sends the new request."; the same sentence is in `voyage-slice-scope.md`. |
| 57 Outcome named once | Met | Test `the_receipt_lists_failed_checks_first`: the summary reads "1 failed · 4 passed · 9.4s" with the Failed glyph. The Region's name keeps "Failed" once, where the glyph has no words. Failed was not rendered. |
| 58 No presence line starts or ends with "·" | Met at 240 | `pc-waiting.png`: "First mate" / "Waiting for you" / "Approve Step 2", with no "·". Test `a_wrapped_presence_word_drops_its_separator`. The 200 sidebar was not rendered. |

## Shared component assessment

- Reused: `button` (Close, `Look::Quiet`), `look`/`Look::Disabled` for refused segments, `ring_around` for the segment ring, `step_focus` (factored out of `menu`), `inert` reasons, the shared tooltip for refusals, `labelled`.
- Missing shared components: None. `inspector_panel`, `inspector_section`, `field_row`, `field_stacked`, `field_note` and `segmented` are new shared pieces, and `components.md` lists them.
- Bespoke where a shared one exists: None found.

## Design decisions

- Existing approved requirements applied: the sheet line is `content_min_width + inspector_width` (860) measured on the page's own width, so it counts an inline sidebar and ignores an overlay one, as `authority.md` line 147 and `layout_at` say. Below it the sheet replaces the blocks, with Close at the top left (`ip-open-midnight-1099.png`). Escape closes and stops propagation. The decided `Look::Disabled` for refused segments and the decided Source binding words are present.
- Proposed refinements (not approved until the owner says so): finding 59's content-width column stack; finding 60's roving tab stop.
- New decisions needing the owner's approval: finding 59, because it changes what the provisional `columns_stack_below` measures. For the checkpoint, a note on a decided item: with `Look::Disabled`, a refused segment gets a `disabled-surface` box while usable unchosen segments have none. In Fieldnotes that box (1.33:1 on `elevated`) makes the refused segments look like the most pressable ones (`crop-sc-disabled-fn.png`: Compact and Tall boxed, Standard chosen). In Midnight `disabled-surface` equals `elevated` (1.00:1), so the box is invisible and only the ink shows the refusal. This record does not raise it as a finding.

## Validation coverage

| Area | Checked | How | Not checked, and why |
|---|---|---|---|
| Themes | Midnight and Fieldnotes | `--shot` renders of all eight states | None |
| Widths | 1440, 1180, 1100, 1099, 1024, 360 for the inspector; 1440 for the segmented specimen | `--shot`; the beside/sheet line from `page.rs:1541`, `shell.rs` and `lab_tests.rs` | 1440 and 1180 cut by the Lab stage, a decided item, so the beside inspector was judged at 1100. The stage's "scroll for the right edge" note makes the cut clear, so it does not mislead. The 320 sidebar line (1180) was judged from the test, not a render. |
| Interaction states | open, custom-height, segment-focused, shared-source; chosen, none, focused, disabled; fixes 46-58 in action-card stale, refused, pressed; live-output unresolved; run-receipt cancelled; presence-card waiting | Renders | Hover was not rendered; pressed and drag were judged from tests. |
| Contrast | Every ink and edge on its real surface in both themes | Pack values, WCAG formula (table below) | None |
| Keyboard and focus | Segment arrows, wrap, Space and Return; Escape and Close return; ring concentricity | Code and test reading; focused renders | Tests were read, not run: the build tree was shared with an implementer mid-edit, and the coordinator asked for no concurrent builds. |
| Names and roles | Region "Inspector: {title}", Heading levels 2 and 3, Group per section, RadioGroup "Height", RadioButton per segment with refusal reasons, Button "Close inspector" | Code (`labelled` calls) | "Selected" and the field rows carry no role; their reading in VoiceOver is unknown. |
| Screen reader | | | Unverified unless the owner checked it with VoiceOver |
| Text scaling | | | Unavailable: not honoured yet |
| Reduce Motion | Off only | Renders | The inspector has no motion of its own. |

Contrast, WCAG ratio, Midnight / Fieldnotes:

| Ink or edge on surface | Midnight | Fieldnotes |
|---|---|---|
| ink-secondary on sidebar (eyebrow) | 7.99 | 6.29 |
| ink-primary on sidebar (title) | 13.61 | 12.69 |
| primary on sidebar ("Selected") | 8.94 | 6.35 |
| ink-secondary on elevated (field names, unchosen segment) | 7.10 | 7.81 |
| ink-primary on elevated (values) | 12.11 | 15.76 |
| on-selection on selection (chosen segment) | 9.66 | 11.95 |
| ink-primary on hover | 11.79 | 12.11 |
| disabled-ink on elevated | 5.69 | 6.19 |
| disabled-ink on disabled-surface (refused segment) | 5.69 | 4.67 |
| on-elevated on elevated (Close) | 12.11 | 15.76 |
| on-primary on primary (keycap) | 9.94 | 7.89 |
| focus on sidebar | 6.88 | 3.64 |
| focus on elevated | 6.12 | 4.52 |
| selection on elevated (chosen fill) | 1.25 | 1.32 |
| disabled-surface on elevated | 1.00 | 1.33 |
| divider on sidebar | 1.39 | 1.26 |
| elevated on sidebar | 1.12 | 1.24 |

Every text ink passes 4.5:1, and focus passes 3:1. The fills and dividers are decorative, apart from the chosen fill (finding 64).

Unavailable evidence: none. Every render in this pass exited 0, some after one retry. Earlier `cargo run` renders failed while the implementer was rebuilding; they were rerun with the built binary.

## Engineering handoff

1. Finding 61: carry the originating focus handle through `inspect()` and return to it on close; add the read-button test.
2. Finding 60: give the segmented control a roving tab stop; keep the arrow, Space and Return tests.
3. Finding 62: stack the inspector header as 10B does; fix the `inspector.rs` module comment.
4. Finding 63: line up the first segment with the field names.
5. Finding 59: take the column-stack question to the checkpoint with the decided-item note above; implement whichever the owner rules.
6. Findings 64 and 65 when convenient.

## Independence

Dispatched as the `ux-reviewer` subagent (`ux-review-workflow.md`, Dispatch). I saw the commits, their messages, the code, the tests and the builder's renders. I didn't see the implementer's reasoning beyond its commit messages. Renders came from the tree the implementer was editing, and the Build row says which of its edits they include.

## Resolution

Filled in by the owning Job, session 3cffcbec.

| Finding | Status | Commit | What changed |
|---|---|---|---|
| UXR-20261210-voyage-slice-batch-5-59 | resolved | bebfada | The page stacks its columns where the width it leaves them, past its padding and an inspector beside them, is under `columns_stack_below`; `layout_at` no longer decides columns. The role stays provisional, now measured on that width at 904: the default 7/5 split's narrower column at `narrow_min_width` past the divider and gaps. With the 240 sidebar and the inspector beside, the columns stack at 1100, 1280 and 1440 and stand side by side at 1600; without the inspector and with the 240 sidebar inline they stack from 1024 to 1207 and stand side by side from 1208 (904 left). Because the overlay sidebar takes no width, they stand side by side again from 968 to 1023 and stack below 968. `lab::tests::the_columns_stack_where_the_inspector_leaves_them_too_little_width`. The value goes to the owner at the checkpoint, as this record asks. |
| UXR-20261210-voyage-slice-batch-5-60 | resolved | bebfada | One tab stop: the chosen choice, or else the first usable one. Up and Down move as Left and Right. Asserted in `plugin_proof::tests::the_inspector_offers_height_presets_where_a_press_and_a_drag_are_one_undo_entry_each`. |
| UXR-20261210-voyage-slice-batch-5-61 | resolved | bebfada | `Page::inspect` takes the opener's focus handle; closing returns focus to it. `plugin_proof::tests::an_inspector_opened_from_a_read_button_returns_focus_to_it`, by Escape and by Close. |
| UXR-20261210-voyage-slice-batch-5-62 | resolved | bebfada | The eyebrow and Selected share a line, the title has the line under them; Close stays at the right beside, top left as a sheet. Module comment fixed. Asserted in `plugin_proof::tests::below_the_width_both_need_the_inspector_is_a_sheet_in_place_of_the_blocks_with_close_at_its_top_left`. |
| UXR-20261210-voyage-slice-batch-5-63 | resolved | bebfada | The group sits out by a choice's padding, so its words line up with the field names. Asserted in the presets test above. |
| UXR-20261210-voyage-slice-batch-5-64 | declined | | Reference 07 governs the chosen-segment fill. Decided by the coordinating Job. |
| UXR-20261210-voyage-slice-batch-5-65 | resolved | bebfada, 4d938c2 | Width reads "7 of 12 columns", and "Full width" while the columns are stacked (4d938c2, asserted in the columns-stack test above). |

The refused-segment box from Design decisions is queued for the #24 checkpoint in [voyage-slice-scope.md](../voyage-slice-scope.md#needs-a-ruling).
