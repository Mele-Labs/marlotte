# UX review: the lantern animations, implementation

| | |
|---|---|
| Date | 2026-12-24 |
| Stage | `implementation` |
| Owning Job | `claude/lanterns-only` |
| Build | `ff4fba5b` |
| Reviewer | `ux-reviewer` subagent |
| Input | The owner's words on animation, and the coordinating session's questions |

## Summary

Lamplight gives the app quiet life, and never shows somebody working who isn't. But it goes dark too easily: one Engineer on two Voyages rests both, and a Voyage waiting for him looks like one at rest.

## Verdict

Changes required

The drawings, the calm and the switches are right. Findings 1 and 2 come first.

## Findings

### UXR-20261224-lanterns-1: One crew member with steps in two Voyages turns every light off

| | |
|---|---|
| Kind | Quality |
| Severity | Major |
| Surface | Home, the sidebar and the plan |
| Issue | When the Engineer has a step in more than one Voyage and is working, each of those Voyages, and each step, gets a still lantern and the words "Activity unknown". The app does know: the Engineer's own row says Working. It only can't say which of the Voyages it's for. With three crew sharing work across ten Voyages, five of the nine started ones said "Activity unknown", and no Voyage moved. |
| Evidence | Ten Voyages, three crew working, two or three Voyages each, at 1440 and 390 in both themes. With one Voyage each, the right lanterns moved |
| Authority | The owner's request for little animations that Voyages are in progress when he looks at lists; docs/design/principles.md, true state |
| User impact | A normal day with one Engineer loses the life he asked for, and reads as a fault. The same words also mean the Engine can't be reached |
| Correction | Keep the light still, as that is true, but use the words for what is known, such as "Engineer is working", and keep "Activity unknown" for lost contact. Better, move the one Voyage whose step was given to them last, if the session can say so |
| Acceptance criteria | With one Engineer on two Voyages, neither says "Activity unknown" while the Engineer's own row says Working |
| Design system gap | No |

### UXR-20261224-lanterns-2: A Voyage held up by a question to him says "Not working"

| | |
|---|---|
| Kind | Quality |
| Severity | Major |
| Surface | The Voyage list, Home and the plan |
| Issue | When whoever holds the step stops to ask him something, their own row says "Waiting on you" with the amber lantern. The Voyage says "Not working" with the same steady lantern as any Voyage at rest. |
| Evidence | The Engineer set to waiting: the crew row called, the Voyage's row and card said "Not working". `at-work.ts` puts waiting among the resting states |
| Authority | The owner's rule that waits must be obvious; docs/DECISIONS.md, Lamplight: a small lantern says how a Voyage stands |
| User impact | The list hides the Voyages that need him behind words that sound like a fault |
| Correction | Give the Voyage and its step the waiting lantern and "Waiting on you" when their holder is waiting and has no other Voyage |
| Acceptance criteria | A crew member's question shows on their Voyage in the list, on Home and in the plan, and goes when he answers |
| Design system gap | No |

### UXR-20261224-lanterns-3: Working and only started look alike when nothing moves

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | The sidebar |
| Issue | With Reduce Motion, or Voyages under way switched off, a Voyage somebody is working on and one that was only started have the same lantern, and the sidebar shows no word for either. Only a screen reader is told. |
| Evidence | "Faster first launch" (working) beside "Night colours" (started) in still frames, both themes. Home's cards do say it in words |
| Authority | ux-review.md, accessibility: no state by motion alone |
| User impact | He can't tell them apart in the list |
| Correction | Draw the started one without its glow, or show "Working" under the name as "Not working" already is |
| Acceptance criteria | In a still picture of the sidebar the two can be told apart |
| Design system gap | No |

### UXR-20261224-lanterns-4: "2 active" counts a step nobody is working on

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | The open Voyage's line in the sidebar |
| Issue | With one holder working and the other stopped, the plan says "Not working" beside the second step and the sidebar says "2 active". |
| Evidence | Two steps in progress, the Quartermaster stopped |
| Authority | docs/design/principles.md, true state |
| User impact | Two places disagree |
| Correction | Count only steps whose holder is working |
| Acceptance criteria | The number matches the lanterns moving in the plan |
| Design system gap | No |

## What was asked

- **Does it give life?** Yes. The Lookout's sweeping beam, the light on what is being read or written, and the lit, moving portraits are the best of it. A working Voyage's swing is small, so it's noticed more than watched, which suits a list.
- **Calm with ten Voyages and three at work?** Yes. Only the Voyages and crew really at work move, all on slow loops.
- **Is every light true?** It never moves for nobody: idle, stopped, lost, interrupted, waiting and a lost Engine each rested the Voyage at once. The mistakes are the other way (findings 1 and 2).
- **Without colour or motion?** Off, waiting, on hold, failed, review, done, reading, writing and running a command each have a drawing. Working and started don't (finding 3).
- **Reduce Motion and the four switches:** right. Each switch stops its own kind and nothing else. Reduce Motion, from the Mac or in Settings, stops everything.
- **Does it move words or rows?** Not when the work or its kind changes. When a crew member goes idle, their row loses its second line and the rows below rise 4 points. Whether that is older than this branch wasn't checked.
- **Does it keep the Mac busy?** With nobody at work no lantern runs. The scenery's 19 slow movements go on, as they are meant to, and have their own switch. Processor use wasn't measured.
- **Known:** a step started again after being handed back keeps a resting lantern until the Voyage is opened. It wasn't tested again. It is untrue only toward rest, so it needn't hold this up.

## Art direction within DC09

New artwork: the lantern in three worlds, and moving portraits. Only the Nautical lantern is in use.

| Contract | Result and evidence | Consequence | Correction and retest |
|---|---|---|---|
| AD01 to AD08 | Partly tested: the Nautical lantern was looked at in every state, both themes, and sits well with the scenery and the crew. Not compared with the reference pictures | None seen | Compare each world before it is offered |

## Craftsmanship checks

The app's own page at that commit, in a hidden browser with a stand-in for the Engine and crew. Pictures are not kept in the repository.

| ID | Result | Screenshot | Viewport | Theme | Component | Finding | Correction |
|---|---|---|---|---|---|---|---|
| DC-A01 | Pass | Own captures of Home, the sidebar, a Voyage, the Engineer and a sheet of all fifteen lanterns | 1440, 390 | Both | Headings and small lines | | |
| DC-A02 | Pass | Own captures of Home, the sidebar, a Voyage, the Engineer and a sheet of all fifteen lanterns | 1440, 390 | Both | Rows and buttons | | |
| DC-A03 | Pass | Own captures of Home, the sidebar, a Voyage, the Engineer and a sheet of all fifteen lanterns | 1440, 390 | Both | States | | |
| DC-A05 | Pass | Own captures of Home, the sidebar, a Voyage, the Engineer and a sheet of all fifteen lanterns | 1440, 390 | Both | Text | | |
| DC-A06 | Pass | Own captures of Home, the sidebar, a Voyage, the Engineer and a sheet of all fifteen lanterns | 1440, 390 | Both | Composition | | |
| DC-A10 | Pass | Own captures of Home, the sidebar, a Voyage, the Engineer and a sheet of all fifteen lanterns | 1440, 390 | Both | Keyboard | | |
| DC-A04, DC-A07, DC-A08, DC-A09 | Not tested: not looked at on their own | | | | | | |
| DC-A11 | Fail | | | | | Two Major findings are open | Findings 1 and 2 |

## Shared component assessment

- Reused: the lantern replaces the old signal everywhere it was looked for.
- Missing shared components: None.
- Bespoke where a shared one exists: None seen.

## Words and composition

- "Not working" on a Voyage can be heard as broken. "Nobody at work" is plainer; routine wording, the author's to settle.
- Editorial pass: the input doesn't say one was made.

## Design decisions

- Existing approved requirements applied: Lamplight, in docs/DECISIONS.md.
- Proposed refinements (not approved until the owner says so): None.
- New decisions needing the owner's approval: None.

## Validation coverage

| Area | Checked | How | Not checked, and why |
|---|---|---|---|
| Midnight and Fieldnotes | Yes | Home, sidebar, Voyage and all lanterns | |
| Widths | 1440 and 390 | The same | Between them |
| Truth | Yes | A crew member set to each state while watching the Voyage, card and row | A real crew session: the page ran on a stand-in |
| Switches | Yes | Read in Settings at 1440; their effect counted by setting each on the page | Pressing each in Settings |
| Loading and messages on their way | Partly | Drawn on a sheet in the page, still and moving | Not caught in a real wait or a real send |
| Firefox | No | | The app is Electron |
| Contrast | No | | Not measured. Lantern colours were judged by eye |
| Names and roles | No | | |
| Screen reader | No | | Unverified unless the owner checked it with VoiceOver |
| Text scaling | No | | Not tried |
| Reduce Motion | Partly | Everything was pressed with it on | Not compared with it off |

Checks run: `mission-press.cjs` 1067 of 1067. `lamp`, `at-work`, `life`, `journal` and `crew-conversation` tests all passed. `own-session.cjs`: 55 passed, 1 skipped, 1 failed, twice, both while this Mac was busy: "each session's tools answer as its own role", held up for 594 ms. It is about time, not light, and needs a quiet run before landing. `crew-host.cjs`: 51 passed. The packaged app was not run.

## Engineering handoff

Fix findings 1 and 2, then look again at those two on the merged commit.

## Independence

A subagent of the coordinating session, with its own context.

## Resolution

Second look, 24 Dec 2026, at `efd49b6a`. Verdict: Changes required, for finding 5 alone.

| Finding | Now |
|---|---|
| 1, one Engineer on two Voyages | Resolved. Neither says "Activity unknown". The Voyage the session names lights, with its step; the other keeps still |
| 2, a Voyage waiting for him | Resolved in the sidebar, on Home's card, on the step and as a mark on a folded Mission. It wins over another crew member working on the same Voyage |
| 3, working and started when nothing moves | Resolved. Only a Voyage somebody is on has a glow, in still pictures too |
| 4, "2 active" | Resolved. With one of two holders at work the line names that one |

### 5. A session that says it is on another Voyage still lights the one it holds

- Kind: Compliance
- Severity: Major
- Surface: the Voyage list, Home's cards and the plan
- Issue: when a crew member holds work in one Voyage and their session names a different one, the held Voyage and its step still move and say "Working". Stopped to ask, it calls him with "Waiting on you". What the session named is only looked at when the crew member holds work in two or more Voyages.
- Evidence: the Carpenter holding "Faster first launch" and naming "Printed harbour lists": the first said Working, then Waiting on you. The Engineer holding one step and naming another Voyage: the step's light moved. `doing` in `at-work.ts`: `placed = !split || …`
- Authority: docs/DECISIONS.md, Lamplight; docs/design/principles.md, true state
- Impact: the light says something the app has been told is not so, and can send him to the wrong Voyage for a question
- Correction: when the session names a Voyage or step, go by that. Only when it names nothing go by whether it holds just one
- Acceptance: in both cases above the held Voyage and its step keep still, and it doesn't say "Waiting on you"

### 6. The other Voyage's words read as if it were the one

- Kind: Quality
- Severity: Minor
- Surface: the sidebar, Home's cards and the plan
- Issue: when the session has named one Voyage, the Engineer's others still say "Engineer is working" or "Engineer is waiting on you", and other steps say "Working" or "Waiting on you". The app knows it's elsewhere. The open Voyage's own page also says "Running" under its title while its step is waiting on him.
- Evidence: the Engineer waiting on "Charts without signal": "Tide alerts" said "Engineer is waiting on you", on the card and in the sidebar
- Authority: Editorial restraint amendment; the owner's rule that waits must be obvious
- Impact: small, as the light is right, but he may open the wrong Voyage to answer
- Correction: once the session has named one, let the others say "Not working". Keep the Engineer's name for when it hasn't. Give the page's title line the same word as the list
- Acceptance: one question shows "waiting on you" on one Voyage

- **At a glance?** Yes. Moving and glowing is work, amber with its mark is waiting for him, and unlit or without a glow is still. It holds with Reduce Motion, in both themes.
- **"Needs you" or "Waiting on you"?** "Waiting on you" on a Voyage, a card and a step, whatever is asked, because each is a state. "Needs you" stays the name of the list, and for a folded Mission, whose mark means something inside belongs on that list. Routine wording; it needn't hold the landing.
- **Checked:** nine crew arrangements on Home and in a Voyage, at 1440 and 390 in both themes, and with Reduce Motion at 1440 in Midnight and 390 in Fieldnotes, where nothing moved. The page ran on a stand-in for the Engine and crew. The packaged app and a real session were not run.
- **Tests:** `mission-press.cjs` 1084 of 1084. `lamp`, `at-work`, `life`, `journal`, `crew-conversation` and `missions` passed. `own-session.cjs`: 67 passed, 1 skipped, none failed.
