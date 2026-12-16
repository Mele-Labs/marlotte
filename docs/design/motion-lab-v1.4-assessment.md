# Motion Lab v1.4: engineering assessment

Five of the fourteen studies (action feedback, spatial placement, approval, failure and retry, reconnect) land on native components that already exist and that the Voyage slice needs; the other nine wait on components or Engine extensions that are not built, and L5 builds them last. The v1.4 tokens match `motion-curves-and-durations` except the 240 ms dependency step and the two offsets, which v1.4 adds, and the code's gpui `ease_in_out`, which disagrees with both and moves onto the registry curves in L5. No decorative coloured left edge exists in native code or the Design Lab proposals, the fixture copy needs routine glossary fixes, and nothing needs the owner.

Sources: [README](https://github.com/Mele-Labs/marlotte/blob/4ef2f46a76f02f42acb74e1f2668b4a5d2ae60f1/docs/design/motion-lab-v1.4/README.md), [IMPLEMENTATION](https://github.com/Mele-Labs/marlotte/blob/4ef2f46a76f02f42acb74e1f2668b4a5d2ae60f1/docs/design/motion-lab-v1.4/IMPLEMENTATION.md), [motion-tokens.json](https://github.com/Mele-Labs/marlotte/blob/4ef2f46a76f02f42acb74e1f2668b4a5d2ae60f1/docs/design/motion-lab-v1.4/motion-tokens.json), [fixtures.json](https://github.com/Mele-Labs/marlotte/blob/4ef2f46a76f02f42acb74e1f2668b4a5d2ae60f1/docs/design/motion-lab-v1.4/fixtures.json), [scenario-contract.json](https://github.com/Mele-Labs/marlotte/blob/4ef2f46a76f02f42acb74e1f2668b4a5d2ae60f1/docs/design/motion-lab-v1.4/scenario-contract.json), [refinement-fixtures.json](https://github.com/Mele-Labs/marlotte/blob/4ef2f46a76f02f42acb74e1f2668b4a5d2ae60f1/docs/design/motion-lab-v1.4/refinement-fixtures.json), and `motion-lab.html` served locally and scrubbed study by study. v1.4 is approved behaviour ([authority.md:101](authority.md)); its tokens are provisional ([authority.md:110](authority.md)). File and line references are to this commit. `voyage_slice/*` and `design_lab/*` are being edited in parallel, so their lines may drift.

## 1. Study map

"New" names were checked against [components.md](components.md): none of them is in the catalogue, the Planned list or the Specified list.

| # | Study | Behaviour it fixes | Native owner | Fixture or scenario | Voyage slice needs it |
|---|---|---|---|---|---|
| 01 | Action feedback | Press acknowledged at once; remote acceptance separate and later; delayed is not failed | `action-card`, `crates/marlotte/src/voyage_slice/live.rs:445` (pressed and sending at :486) | `fixtures.json` `delayed-action` | Yes: pressed and sending ([voyage-slice-scope.md:131-132](voyage-slice-scope.md)). Delayed is not in the slice |
| 02 | Agent activity | Pending, thinking, tools, streamed text as content-driven arrival | new: `activity-row` | `fixtures.json` `living-thread`; `refinement-fixtures.json` `tool_result_offsets_ms` | No: no thread in the element map ([voyage-slice-scope.md:14-79](voyage-slice-scope.md)) |
| 03 | Engine tools | Compact inline tool rows, stationary glyph, result on event | new: `activity-row`, drawing `glyphs` (`crates/marlotte/src/glyphs.rs`) | `refinement-fixtures.json` `tool_result_offsets_ms` | No: as 02 |
| 04 | Living threads | Received, grouped crew, inline citation, diff, decision, delivery | new: `conversation-thread`; decision through `action-card` | `refinement-fixtures.json` `combined_thread` | No: as 02 |
| 05 | Artifact construction | Document assembles in parts; image appears only when received | new: `artifact-lifecycle`; image in `illustration-slot` (`theme_proof.rs`) | `fixtures.json` `artifact` | No: no atmosphere slot ([voyage-slice-scope.md:157](voyage-slice-scope.md)) |
| 06 | Source references | Text-height citation, revision-pinned excerpt, no reflow on hover | new: `source-reference` (`resource-row` is a different, card-sized component) | none; static in the HTML | No: the slice's references are `resource-row` cards ([voyage-slice-scope.md:62](voyage-slice-scope.md)) |
| 07 | Waterline | Same operation below deck and back, context kept | new: Waterline transition (S1, [engine-room-assessment.md:103](engine-room-assessment.md)) | none; static in the HTML | No: not in the element map |
| 08 | Spatial interactions | Move, copy, resize, undo; direct manipulation is immediate | `drag-resize` and `insertion`, `crates/marlotte/src/plugin_host/page.rs:180`; `toast`, `crates/marlotte/src/toast.rs:19`; `column-layout` | `workspace-10b` marks `dragging-move`, `dragging-copy`, `toast` ([voyage-slice-scope.md:235-237](voyage-slice-scope.md)) | Yes ([voyage-slice-scope.md:51-52, 188](voyage-slice-scope.md)) |
| 09 | Parallel crew | Independent delivery; Quiet, Balanced, Detailed density | new: `crew-activity`, with `segmented-control` (`shared_states.rs`) for density and `crew-avatar` | `fixtures.json` `parallel-crew` | No: presence only, from Fleet ([voyage-slice-scope.md:139-149](voyage-slice-scope.md)) |
| 10 | Custom artifacts | Native, composed and custom content share one lifecycle | new: custom-presentation host inside `block-wrapper` (`plugin_host/page.rs`) | `scenario-contract.json` `custom-artifact` | No: S6 waits on the owner's technology decision ([engine-room-assessment.md:108](engine-room-assessment.md)) |
| 11 | Approval | One crew member waits; others continue | `action-card` (`live.rs:445`); `presence-card` waiting (`voyage_slice/shell.rs:565`) | `scenario-contract.json` `approval` | Yes ([voyage-slice-scope.md:126-149](voyage-slice-scope.md)) |
| 12 | Failure and retry | Localized failure, work kept, explicit retry | `action-card` refused with Retry (`live.rs:507`); `run-receipt` failed (`live.rs:365`); `state_body` (`shared_states.rs`) | `scenario-contract.json` `retry`; `fixtures.json` `recovery` | Yes ([voyage-slice-scope.md:114, 135](voyage-slice-scope.md)) |
| 13 | Scoped interruption | Confirm scope; stopping until confirmed | new: `interrupt-confirm` (needs E4); `run-receipt` cancelled for the end | `scenario-contract.json` `interrupt`; `fixtures.json` `cancel` | Partly: the cancelled receipt only ([voyage-slice-scope.md:115](voyage-slice-scope.md)); no stop control |
| 14 | Reconnect | Last-known state, draft kept, reconcile, no replay | `live-output` interrupted, reconnecting, resumed, gap (`live.rs:264`); `presence-card` offline; `Connection` (`crates/marlotte/src/fleet/mod.rs:11`) | `scenario-contract.json` `reconnect`; `fixtures.json` `recovery` | Yes ([voyage-slice-scope.md:108-112, 147](voyage-slice-scope.md)) |

## 2. Token reconciliation

Ledger: [`motion-curves-and-durations`](design-ledger.md#motion-curves-and-durations), bound as `host.motion` in `crates/marlotte/design/registry/v1.json:102-113`, parsed by `theme/registry.rs:60-71`. All stay provisional.

| v1.4 token | v1.4 | Ledger and registry | Code today | Verdict | Resolution |
|---|---|---|---|---|---|
| `instant` | 0 | `direct-manipulation` 0; transitions `drag`, `pointer-resize` | Drag and resize follow the pointer with no tween | Same (name differs) | Keep the registry name; the scenario loader maps `instant` to it |
| `feedback` | 80 | 80; transition `hover` | Not read | Same | None |
| `press` | 100 | 100 | Not read | Same | None |
| `fast` | 140 | 140; transition `popover` | Tooltip `shared_states.rs:336` and toast `toast.rs:158` fade over `popover` | Same | None |
| `standard` | 180 | 180; transition `inspector` | Inspector does not animate | Same | None |
| `navigation` | 220 | 220 | Not read | Same | None |
| `dependency` | 240 | Not on the scale: `unmapped_ms.dependency-resolution` 240; listed Missing ([authority.md:143](authority.md)) | Not read | v1.4 adds | Read it from `unmapped_ms` during L5. Move it onto `durations_ms` as `dependency` only with a ledger line after native validation |
| `arrival` | 280 | 280 | Not read | Same | None |
| `waterline` | 320 | 320 | Not read | Same | None |
| Curves `standard`, `enter`, `exit`, `linear` | [0.2,0,0,1], [0.2,0.8,0.2,1], [0.4,0,1,1], [0,0,1,1] | Identical | Parsed and unused; both fades use gpui `ease_in_out` | Conflict (code against both) | L5.1 evaluates the registry curves; L5.7 moves both fades onto them |
| `waterline_offset_pt` | 10 | None | None | v1.4 adds | Add `offsets_pt` to `host.motion` with a ledger line, provisional, when the Waterline is built |
| `arrival_offset_pt` | 7 | None | None | v1.4 adds | As above, with the first arrival tween |
| `reduced_motion` | No displacement or decorative loops; semantic feedback immediate | Not in the ledger entry | Tooltip and toast skip the fade; crew avatar holds a still (`theme_proof.rs:347-373`) | Same as code | None |
| Reference hover delay (v1.3) | about 250 | None | gpui tooltip default 500 (`gpui-pre` 0.3.11 `elements/div.rs:53`) | v1.4 adds, for source references only | Applies to `source-reference`; tooltips keep their delay |
| Reference fade, expansion (v1.3) | 140, 180 | `fast`, `standard` | None | Same | None |
| Scenario times (approval 1400, confirmation 900, reconnect 1200 to 6500) | Fixture data | Not tokens | None | Not a token | Live in scenario scripts, never in the registry |

## 3. Conflicts with authority

Precedence is [authority.md](authority.md): R03 and approved amendments, then tier-2 specimens, compositions, Design Lab evidence, exploratory work. The HTML already uses glossary words in several places where `fixtures.json` does not; the native scripts take the native copy below.

### Terminology

| Fixture string | Where | Rule | Native copy |
|---|---|---|---|
| "Waiting for Engine" | `fixtures.json:8` | Amendment §5: "Awaiting acknowledgment"; Engine not repeated in ordinary copy | Awaiting acknowledgment |
| "Still waiting for Engine" | `fixtures.json:15` | §5; §17 state "Delayed" | Delayed |
| "Engine acknowledged" | `fixtures.json:22` | §5: "Request accepted" | Request accepted |
| "Initializing session" | `fixtures.json:29` | Plain words ([product-terminology.md](product-terminology.md)) | Starting session |
| "Executing" | `fixtures.json:168, 219` | §17 "Running"; the slice says "Running" ([voyage-slice-scope.md:106](voyage-slice-scope.md)) | Running |
| "Connection lost; outcome unknown" | `fixtures.json:175` | §5 "Connection lost"; §17 keeps Unknown its own state | Connection lost (connection); Outcome unknown (operation). Live output keeps its approved "Interrupted" for the stream |
| "Resumed from cursor" | `fixtures.json:189` | Cursors are underlying technical words ([product-terminology.md:77](product-terminology.md)) | Synchronizing, then the reconciled state |
| "Cancellation requested" | `fixtures.json:226` | §17 "Stopping"; no claimed cancel before confirmation | Stopping |
| "Cancellation confirmed" | `fixtures.json:233` | §17 "Stopped" | Stopped. The run receipt keeps "Cancelled by …" ([voyage-slice-scope.md:115](voyage-slice-scope.md)) |
| "Reviewing workspace" (thinking) | `fixtures.json:58` | §17: don't manufacture activity | Thinking, and only from an activity event (E3) |
| "Response complete" | `fixtures.json:94` | §17: minimal acknowledgment | Complete |

Already right: Sending message, Message received, Request submitted, Request accepted, Reconnecting, Preparing diagram, Reading layout.rs, Creating implementation plan, Assigning Carpenter, Verification failed, Diagram saved. No fixture or HTML string says Job or Fleet.

### Other disagreements

| Item | Disagrees with | Winner | Native result |
|---|---|---|---|
| "No … animated character portraits" (`IMPLEMENTATION.md:7`) | Owner ruling "crew art may loop while working" ([authority.md:89](authority.md), [design-ledger.md:330](design-ledger.md)) | The ruling: v1.4 does not name it as superseded ([authority.md:44](authority.md)) | `crew-avatar` keeps its working loop; Reduce Motion stills it, as now. Tool glyphs stay stationary |
| Study 01 shows "Active session", "✓ Session started" and "Session ready" together; 05 shows "Document assembled ✓", "✓ Document revision 1 saved" and "Complete"; 02 shows "Awaiting acknowledgment" twice | §17: don't repeat one confirmation | Amendment | One state change and one receipt per outcome |
| Study 07 shows CPU 12.8% and Memory 1.4 GB, marked "Illustrative" | §17: don't manufacture; the Engine has no such reads yet (E6) | Amendment | The Engine Room shows only what the feed reads (S1); metrics wait on E6 |
| Study 02 and `living-thread` stage thinking and planning on a timer | §17; [engine-room-assessment.md:84](engine-room-assessment.md) (E3 not built) | Amendment | Activity draws only from activity events; Lab scenarios label them simulated |
| Study 11 says "Approve" and "Keep existing" | Slice action card "Approve Step 2", "Open Sitting" ([voyage-slice-scope.md:130](voyage-slice-scope.md)) | Composition (step 3) over Design Lab evidence (step 4) for words | Slice copy stays; v1.4 fixes the behaviour only |
| `IMPLEMENTATION.md`: "Never blindly retry" | Action card Retry after `refused` | No conflict: a refusal is a definite reply | An ambiguous failure stays unresolved; retry needs E5 or the "This may run twice" confirmation ([engine-room-assessment.md:86](engine-room-assessment.md)) |
| Owner requirements (content-driven motion, compact activity, text-height references, Balanced default, extensible presentations, truthful feedback, Engine terms, no decorative left edges) | Nothing native | Approved | Not reopened |

## 4. Left-edge border audit

`attention edge` appears nowhere in the repository. No element in the v1.4 HTML has a left border of 2px or more in any study (computed styles, every study at its end state). No decorative coloured left edge was found, so nothing is removed.

### Native code

| Location | What it is | Class | Action |
|---|---|---|---|
| `crates/marlotte/src/inspector.rs:49` | Panel `border_l`, hairline, `divider` | Neutral pane boundary | Keep |
| `crates/marlotte/src/design_lab/review.rs:679` | Specification panel `border_l`, hairline, `divider` | Neutral pane boundary | Keep |
| `crates/marlotte/src/design_lab/illustrations.rs:93` | Banner art split `border_l`, hairline, `divider` | Neutral divider | Keep |
| `crates/marlotte/src/voyage_slice/shell.rs:251` | Sidebar edge line, hairline; `primary` while active | Functional resize | Keep |
| `crates/marlotte/src/voyage_slice/shell.rs:270` | Its 8pt hit area | Functional resize | Keep |
| `crates/marlotte/src/plugin_host/page.rs:1410` | Column divider line; `primary` while active | Functional resize | Keep |
| `crates/marlotte/src/plugin_host/page.rs:180-192` | `insertion`: dots, line, "Insert here" | Functional insertion | Keep |
| `crates/marlotte/src/voyage_slice/rows.rs:39-40` | Selected row: full 1pt `selection-edge` outline (v20) | Approved selection, all sides | Keep |
| `crates/marlotte/src/design_lab/chrome.rs:53` | Tree row selection | Functional selection | Keep |
| `crates/marlotte/src/app/lab_nav.rs:277` | Search caret, hairline `primary` | Functional text caret | Keep |

### Design Lab proposal docs (`docs/design/proposals/integrated-design-lab/`)

| Location | What it is | Class | Action |
|---|---|---|---|
| `lab.css:158` | Panel `border-left`, hairline, `divider` | Neutral | Keep |
| `08-motion-lab.html:47` | `.detail` `border-left`, hairline, `divider` | Neutral | Keep |
| `12-specification.html:31` | `.tokens` `border-left`, hairline, `divider` | Neutral | Keep |
| `12-specification.html:18, 19, 24` | Redline extension lines | Functional measurement | Keep |
| `01-above-deck.html:17` | `.gutter i`, 2px `divider` bar in the drag gutter | Functional column divider | Keep |
| `08-motion-lab.html:33, 35, 43-44` | Timeline `.bar`, `.inst` marker, `.playhead` | Functional timeline marks | Keep |
| `14-focus.html:26, 29` | `.playhead`, `.bar` | Functional timeline marks | Keep |

## 5. Operation contract

IMPLEMENTATION.md's separated states against native types. Extensions E1 to E8 and stages S2 to S4 are [engine-room-assessment.md:82-106](engine-room-assessment.md).

| v1.4 state or rule | Native type today | Gap | Closes with |
|---|---|---|---|
| Local submit | `action-card` `pressed`: buttons lock at once, no event ([voyage-slice-scope.md:131](voyage-slice-scope.md)) | Approval only; no general operation state | S2: one operation state per action in `Slice` |
| Remote ack | `sending` until `approval.recorded`; `run.accepted` to `Run::Queued` (`voyage_slice/mod.rs:28`) | No call-to-event correlation | E1 `cause` |
| Delayed | None | Missing; must never become Failed on a timer (§17) | S2, timed from a registry duration |
| Running | `Run::Executing` (`mod.rs:29`); `run_state` executing, streaming (`mod.rs:271-286`) | Runs only; no session or crew activity | E3, S3 |
| Completion | `Run::Finished` passed (`mod.rs:31`); `run-receipt`; `approval.recorded` | None for runs and approvals | |
| Failure | `Run::Finished` failed; `action-card` refused | None; localized already | |
| Cancel | `Run::Cancelled { by }` (`mod.rs:32`); `RunStatus::Cancelled` (`fleet/wire.rs:81`) | No Stopping state, no cancel call | E4, S4 |
| Unknown is not failed | `Run::Unresolved` (`mod.rs:30`, `wire.rs:78`); a gap's terminal status reads Unresolved unless already ended (`mod.rs:199-206`); "Outcome unknown · Checking" | An approve with no reply stays `sending`; no way to ask | E5 `calls.show`, or the "This may run twice" confirmation |
| Disconnect shows last confirmed | `Connection::Interrupted` (`fleet/mod.rs:14`); lines kept, clock stops | None for live output and presence | |
| Reconnect reconciles, no replay | `Connection::Reconnecting`, `Resumed` (`fleet/mod.rs:16, 18`); dedup by event id; gap redraws from state (`mod.rs:194-206`) | No Synchronizing word; no rule yet that replayed or scrubbed events start no arrival motion | L5.5 |
| Scroll and focus kept | `Follow` (`live.rs:264`); `ViewState` (`src/view_state.rs`) | None | |
| Stable ids | `Ref` per run, approval, step; key `approve:{approval}:{revision}:{attempt}` (`wire.rs:227`) | No session or artifact-revision ids | E7 |
| Scope: stop response | None | Missing | E4 scope `response` |
| Scope: interrupt operation | None | Missing | E4 scope `operation` |
| Scope: redirect agent | None | Missing, and not in E4 | A new Engine operation; E4 does not cover it |
| Scope: cancel Voyage | None | Missing | E4 scope `Voyage` |

## 6. L5 build plan

Each step is one commit with its test. Code lands in a new `src/motion` module and scenario scripts under `crates/marlotte/design/fixtures/motion-lab/`. Steps that touch `design_lab/*` or `voyage_slice/*` wait for the agent editing them now.

| Step | Build | Test that holds it |
|---|---|---|
| L5.1 | Registry motion accessors (`duration`, `curve`) and a cubic-bezier evaluator over `host.motion.curves` | Each curve maps 0 to 0 and 1 to 1 and is monotonic; every v1.4 duration name resolves to a registry key or `unmapped_ms` |
| L5.2 | `motion::Clock` trait; the app's frame clock; `ScenarioClock` with play, pause, seek, speed (0.25, 0.5, 1, 2), replay | Pause holds time; speed 2 advances twice as fast; seek clamps to the script length; replay returns to 0 |
| L5.3 | `motion::Driven`: a tween named by registry duration and curve, retargeted from its current look; Reduce Motion read from `theme.reduce_motion(cx)`, so `LabScope`'s override (`design_lab/mod.rs:121-191`) applies | Retarget mid-way leaves the look continuous; under Reduce Motion displacement is 0 and the end state is immediate; a Lab preview set to On reduces while the app is Off |
| L5.4 | Scenario scripts: timed Fleet envelopes through `fixture::Player` (`fleet/fixture.rs:36`) behind the Lab's `Simulated` feed (`design_lab/mod.rs:77`); scrub to T replays 0 to T into a fresh `Slice` (`replay`, `voyage_slice/mod.rs:325`); copy as section 3 | Scrub to every cue equals play to that cue; a feed that panics on `call` runs every scenario; script labels contain no "Engine", "cursor", "Executing", "Job" or "Fleet" |
| L5.5 | Arrival suppression: no tween starts for events replayed after a reconnect, for a gap's redraw, or for a scrub | Reconnect with replayed events starts no tween; scrubbing backward never animates |
| L5.6 | Timeline in the Motion Lab: play, pause, replay, scrub, speed, cue marks, "Simulated feed" in the Lab frame (D5) | Keyboard walk (Space plays and pauses, arrows step cues) through the label book; renders in both themes |
| L5.7 | Toast and tooltip fades move from keyed `with_animation` (`toast.rs:158`, `shared_states.rs:336`) to `Driven` on the registry curve | End-state renders unchanged in both themes and `--reduce-motion`; toast still hides after 5 s |
| L5.8 | Voyage scenarios first: approval (requested, pressed, sending, approved, stale, refused, offline); live output (queued to streaming, interrupted, reconnecting, resumed, gap, unresolved, complete, failed, cancelled); placement (lift, insertion, drop, toast, undo); presence (idle, working, waiting, offline) | `--shot` at each mark in both themes and `.rm`; scrub equals play at each mark |
| L5.9 | The other studies listed in the Lab as waiting, with what they wait on: thread and density (E3, S3), Waterline (S1), artifacts and references (E7, S6), custom artifacts (owner's technology decision), scoped interruption (E4, S4) | Listed only; nothing drawn |
| L5.10 | L6: native evidence, then the Stage 2 UX review | The review record |

## 7. Not measured

| Item | Why |
|---|---|
| Real-time playback in the HTML | Driven by scrubbing the timeline, not by watching it play; README calls playback unverified |
| Study 04 after 10.8 s | The decision cue pauses the script; cues 12.0 to 16.2 s were not reached |
| Press branches in studies 11, 12, 13 (confirmation delay 900 ms) | Not pressed |
| Waterline mid-transition frames, Reduce Motion and Fieldnotes in the HTML | Not toggled |
| Drag and resize gestures in study 08; hover delay in study 06 | Not performed |
| Native frame timing, curve plots, VoiceOver | No native code was run for this assessment |
| Whether gpui allows a per-element tooltip delay | Not checked |
| The 240 ms dependency step and both offsets in native use | No native evidence exists yet |
