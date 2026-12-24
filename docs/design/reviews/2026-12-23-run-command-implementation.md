# UX review: play button on a command, implementation

| | |
|---|---|
| Date | 2026-12-23 |
| Stage | `implementation` |
| Owning Job | `desktop/run-command` builder |
| Build | `desktop/run-command` at 955d6519 |
| Reviewer | `ux-reviewer` subagent |
| Input | The coordinator's message, the branch and its commit message |

## Summary

The play button belongs in Marlotte: the command, its place, its output and its result read as one quiet block in both themes, and the result is still there after a restart. The answer box and long output are not yet true or steady.

## Verdict

Changes required

## Findings

### UXR-20261223-run-command-1: Prompt: a command that asks nothing gets an answer box, and it takes the keyboard

| | |
|---|---|
| Kind | Quality |
| Severity | Major |
| Surface | Prompt |
| Issue | Any unfinished line of output counts as a question. A command that prints "watching 3" and carries on gets "Type an answer" under it, and the box comes and goes as lines end. |
| Evidence | Staged app at 1440: focus went from Stop to the box about two seconds after play. Return, meant for Stop, typed a line into the command. The box moved Stop by 21 px when it appeared near the bottom. `desktop/command-run.cjs` line 189, `seen.column ? 'line'`; `workspace/browser/command.ts`, `type.focus`. |
| Authority | `docs/design/principles.md`, true state; the owner's ruling that things do not move under him |
| User impact | He is told he is being asked when he is not, and cannot reliably stop a progress or watch command from the keyboard. |
| Correction | Treat a line redrawn with a carriage return as progress. Move the keyboard only for a line that ends like a prompt, or for a hidden answer. Once the box is shown, keep its room until the command ends. |
| Acceptance criteria | A watch command and a download counter run for 10 s with focus still on Stop and nothing moving. "Name: ", "[y/N] " and "Password: " still take the keyboard. |
| Design system gap | No |

### UXR-20261223-run-command-2: Long output at 390: the newest lines are cut off

| | |
|---|---|
| Kind | Compliance |
| Severity | Major |
| Surface | Long output at 390 |
| Issue | The last 12 lines wrap to more than the box holds, and the box opens at its top. The end of the output, where an error would be, is below its edge. |
| Evidence | Staged app at 390, a fresh run of the 60,000 line command: it shows 59989 to 59996 and hides 60000. `paintRun` scrolls to the end only while a command is still running. |
| Authority | The code's own rule, "Folded, it shows its end, which is where the news is" |
| User impact | On a narrow window he reads the wrong lines and can miss why a command failed. |
| Correction | Scroll the folded output to its end when a command finishes, and when the width changes. |
| Acceptance criteria | At 390 the last line is in view after a fast run, a slow run and a resize. |
| Design system gap | No |

### UXR-20261223-run-command-3: Long output: "Show all 390 lines" is not all of them

| | |
|---|---|
| Kind | Quality |
| Severity | Major |
| Surface | Long output |
| Issue | The command printed 60,000 lines. The button counts only what was kept. The gap is named only inside the opened output, as "3,088,921 characters left out". |
| Evidence | Staged app, both themes. |
| Authority | `docs/design/principles.md`, true state |
| User impact | He believes he has the whole log and stops looking. |
| Correction | Say what is kept, for example "Show the first and last lines", and name the gap in lines where it falls. |
| Acceptance criteria | No label says "all" when anything was left out. |
| Design system gap | No |

### UXR-20261223-run-command-4: Result: the same sentence under every command

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | Result |
| Issue | "First mate reads this with your next message." stands under each result until he writes. |
| Evidence | Staged app: three in a row in one message. |
| Authority | `docs/design/editorial-restraint-amendment.md`, repetition |
| User impact | A message with several commands gets noisier with each press. |
| Correction | Say it once, beside the message box, for all of them. |
| Acceptance criteria | Three results and one sentence. |
| Design system gap | No |

### UXR-20261223-run-command-5: Running and asking: nothing shows it outside the conversation

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | Running and asking |
| Issue | The sidebar, Home and Conversations look the same while a command runs or waits for his answer. In the conversation, a command waiting for him still says "Running". |
| Evidence | Staged app at 1440 with a command running, on all three. |
| Authority | `docs/design/principles.md`, true state |
| User impact | He can leave a command waiting for an answer and not know. |
| Correction | Say "Waiting for you" on the command, and mark First mate's row in the sidebar while it waits. |
| Acceptance criteria | A waiting command is visible from Home. |
| Design system gap | No |

### UXR-20261223-run-command-6: Command: a flag can break after its dashes

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | Command |
| Issue | A long command wraps between "--" and "environment", so it reads as a different command. |
| Evidence | Staged app at 1440 and 390. |
| Authority | The owner's ruling in `docs/DECISIONS.md` ("runs exactly the command shown ... Its output stays with the command"); he must be able to tell what will run |
| User impact | He has to work out what the line says before pressing play. |
| Correction | Keep a flag whole when it fits on a line. |
| Acceptance criteria | No line ends in "--" unless the command does. |
| Design system gap | No |

## Art direction within DC09

None. The block uses no artwork.

## Craftsmanship checks

Pictures were taken from the staged app in a hidden window at 1440 by 800 and 390 by 844, in Midnight and Fieldnotes. They are not kept in the repository.

| ID | Result | Screenshot | Viewport | Theme | Component | Finding | Correction |
|---|---|---|---|---|---|---|---|
| DC-A01 | not tested | Not kept | 1440, 390 | Both | Command block | Not looked at on its own. |  |
| DC-A02 | not tested | Not kept | 1440, 390 | Both | Command block | Not looked at on its own. |  |
| DC-A03 | not tested | Not kept | 1440, 390 | Both | Command block | Not looked at on its own. |  |
| DC-A04 | not tested | Not kept | 1440, 390 | Both | Command block | Not looked at on its own. |  |
| DC-A05 | fail | Not kept | 1440, 390 | Both | Command block | The end of long output is hidden at 390. | Finding 2 |
| DC-A06 | fail | Not kept | 1440, 390 | Both | Command block | A repeated sentence. | Finding 4 |
| DC-A07 | not tested | Not kept | 1440, 390 | Both | Command block | Not a separate concern on this surface, or not looked at. |  |
| DC-A08 | not tested | Not kept | 1440, 390 | Both | Command block | Not a separate concern on this surface, or not looked at. |  |
| DC-A09 | not tested | Not kept | 1440, 390 | Both | Command block | Not a separate concern on this surface, or not looked at. |  |
| DC-A10 | not tested | Not kept | 1440, 390 | Both | Command block | Not a separate concern on this surface, or not looked at. |  |
| DC-A11 | this review | Not kept | 1440, 390 | Both | Command block |  |  |

Corrected 2026-12-24. DC-A01 held a remark about alignment, but it checks for decorative capitals and code type. DC-A02 failed for Stop moving in a command block, but it checks navigation. Finding 1 stands, outside this table. DC-A03 and DC-A04 held remarks about order and long content. They belong to DC-A06 and DC-A05, which already failed. DC-A11 said not tested, though this review is that check. No finding's severity and no verdict changed.

## Shared component assessment

- Reused: the conversation block, icons and theme tokens.
- Missing shared components: none.
- Bespoke where a shared one exists: none seen.

## Words and composition

- Product terminology: no wrong terms seen.
- Editorial quality: findings 3 and 4.
- Visual composition: calm with three and four commands in a message; findings 2 and 6.
- Interaction quality: findings 1 and 5.
- Editorial pass: the input shows none.
- First mate communication: not applicable; the messages came from a stand-in.

## Design decisions

- Existing approved requirements applied: the owner's words and the working rules in product decisions, 23 December 2026.
- Proposed refinements (not approved until the owner says so): None.
- New decisions needing the owner's approval: None.

## Validation coverage

| Area | Checked | How | Not checked, and why |
|---|---|---|---|
| Area | Checked | How | Not checked, and why |
|---|---|---|---|
| Themes | Midnight and Fieldnotes | Pictures of ready, asking, finished and long output in both | Running and stopped in Fieldnotes; failed was seen in each theme at one width |
| Widths | 1440 and 390; ready also at 1024 | Pictures | |
| Interaction states | Ready, running, asking, hidden answer, finished, failed, stopped, closed with the app, run again, long output folded and open | Hidden staged app with a real Engine and a stand-in for Claude | A command that wants single keys |
| Assembled composition and long content | Four commands in one message, 60,000 lines | Same | |
| Visible copy | All of the command block | Read in the app and the source | |
| Contrast | No | | Not measured |
| Keyboard and focus | Tab, Return, Command-Return, Control-C, answering | Same | The look of the focus ring |
| Names and roles | In the source only | | |
| Screen reader | No | | Unverified unless the owner checked it with VoiceOver |
| Text scaling | No | | Unavailable: not honoured yet |
| Reduce Motion | No | | Nothing here animates that was seen |

A stand-in took the place of Claude, so nothing here shows a live model. The commands really ran.

## Engineering handoff

Findings 1, 2 and 3 before it lands. 4, 5 and 6 can follow.

## Independence

A subagent of the coordinating session, with its own context. It pressed the staged app itself. It did not build the change. It read the source, the commit message and the coordinator's request, and drove the staged app itself.

## Resolution

Findings 1 to 4 and 6 are resolved in the commit that adds this section.

1. Only a line that ends as a question, or a terminal that hides what is typed, asks at once and takes the keyboard. A line written over is progress. A line that ends some other way and stands still for five seconds gets a box, and the keyboard stays where it was. The box keeps its room until the command ends. Stop has moved beside Copy, so output and the box never move it, and the keyboard is never taken from it.
2. Folded output stays at its end, however it wraps.
3. The button names the lines left out, as does the gap in the output.
4. Said once, under the message box.
6. A word with a dash in it is kept whole where it fits.

Finding 5 is open. Home and the sidebar are where the lantern animations are being built, so showing a running or waiting command there is to be built on top of them.
