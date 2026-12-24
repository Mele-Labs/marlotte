# UX review: leaving notes by dragging, implementation

| | |
|---|---|
| Date | 2026-12-24 |
| Stage | `implementation` |
| Owning Job | desktop/notes-drag |
| Build | afa190ac, on a clean copy |
| Reviewer | `ux-reviewer` subagent |
| Input | The coordinator's message and the commit |

## Summary

Ready. All three of the owner's points are answered. A button in the top bar starts it, one drag and a sentence leaves a note, and nothing stays over the app afterwards. Right click is as it was. Four small fixes remain.

## Verdict

Approved with nonblocking refinements

## Findings

### UXR-20261224-notes-drag-1: Top bar at 390: a reply leaves one letter of the page name

| | |
|---|---|
| Kind | Composition |
| Severity | Minor |
| Surface | Top bar at 390 |
| Issue | With a reply and First mate's button both showing, "Deliver messages" gets 19 to 27 pixels and reads "D…". The reply itself is a bare "1" with no word, so neither can be read. |
| Evidence | 390, both themes, First mate started |
| Authority | `docs/design/editorial-restraint-amendment.md` |
| User impact | He sees a number he can't place and a page name he can't read. |
| Correction | Under 48em, while replies show, hide the page name and its slash, and keep the word: "1 reply". The page's own heading sits just below. The reviewer tried it: "1 reply" takes 56 pixels and nothing overflows. |
| Acceptance criteria | At 390 with one and with three replies, "1 reply" and "3 replies" show in full and nothing is cut to a letter. |
| Design system gap | No |

### UXR-20261224-notes-drag-2: While choosing: the orange name tag covers the words beside it

| | |
|---|---|
| Kind | Composition |
| Severity | Minor |
| Surface | While choosing |
| Issue | Pointing at "Resume after restart" puts a filled tag with the same words right above it. On Home the tag "First mate" covers half of "Crew assignments". At 390 it covers "Voyage · No active". |
| Evidence | Home and a Voyage, both widths, both themes |
| Authority | The owner: "I dont like the little stickies" |
| User impact | The saved markers now keep clear of names. This tag is what still sits on them, and mostly repeats what is already outlined. |
| Correction | Show the tag only when the outlined thing doesn't show that name itself, such as a picture or an icon button. |
| Acceptance criteria | Pointing at a step, a heading or a crew row shows the outline alone. |
| Design system gap | No |

### UXR-20261224-notes-drag-3: While choosing: right click does nothing

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | While choosing |
| Issue | With leaving notes on, a right click opens neither the note box nor the menu. |
| Evidence | Home, both widths |
| Authority | The owner: "Right clicking is really nice" |
| User impact | The way he likes best goes dead just when he is leaving notes. |
| Correction | Treat a right click as a click while choosing. |
| Acceptance criteria | A right click while choosing opens the note box on that thing. |
| Design system gap | No |

### UXR-20261224-notes-drag-4: The button in the top bar doesn't say that it is on

| | |
|---|---|
| Kind | Accessibility |
| Severity | Minor |
| Surface | The button in the top bar doesn't say that it is on |
| Issue | It turns green, but has no `aria-pressed`, and its name and tooltip still say "Leave notes" when a press would end it. |
| Evidence | Read from the page while on |
| Authority | `docs/design/ux-review.md`, accessibility |
| User impact | Only colour says it is on. |
| Correction | Set `aria-pressed`. |
| Acceptance criteria | The button reports pressed while notes are being left and not after. |
| Design system gap | No |

### UXR-20261224-notes-drag-5: The words at the foot, and in the empty list

| | |
|---|---|
| Kind | Quality |
| Severity | Suggestion |
| Surface | The words at the foot, and in the empty list |
| Issue | The line at the foot is the same every time. It is needed: it is the only thing that says how to stop. The empty list says "Right-click anything to leave a note." and doesn't name the new way. |
| Evidence | First and later uses, 390 and 1440 |
| Authority | `docs/design/editorial-restraint-amendment.md` |
| User impact | At 390 the line takes two rows over the page. |
| Correction | After the first note he has ever left, shorten it to "Esc when you're done." In the empty list, add the drag: "Right-click anything, or press the note button and drag." |
| Acceptance criteria | The second time, the line at 390 is one row. |
| Design system gap | No |

## Art direction within DC09

No artwork changed.

## Craftsmanship checks

Pictures were taken from the staged app pages in a hidden browser at 1440 by 800 and 390 by 800, in Midnight and Fieldnotes. They are not kept in the repository.

| ID | Result | Screenshot | Viewport | Theme | Component | Finding | Correction |
|---|---|---|---|---|---|---|---|
| DC-A01 | pass | Not kept | 1440, 390 | Both | top bar, note box, list | No decorative capitals or code type. |  |
| DC-A02 | not tested | Not kept | 1440, 390 | Both | top bar, note box, list | Not looked at on its own. |  |
| DC-A03 | not tested | Not kept | 1440, 390 | Both | top bar, note box, list | Not looked at on its own. |  |
| DC-A04 | not tested | Not kept | 1440, 390 | Both | top bar, note box, list | Not looked at on its own. |  |
| DC-A05 | fail | Not kept | 1440, 390 | Both | top bar, note box, list | The page name in the top bar at 390, finding 1. |  |
| DC-A06 | not tested | Not kept | 1440, 390 | Both | top bar, note box, list | Not looked at on its own. |  |
| DC-A07 | not tested | Not kept | 1440, 390 | Both | top bar, note box, list | Not looked at on its own. |  |
| DC-A08 | not tested | Not kept | 1440, 390 | Both | top bar, note box, list | Not looked at on its own. |  |
| DC-A09 | not tested | Not kept | 1440, 390 | Both | top bar, note box, list | Not looked at on its own. |  |
| DC-A10 | pass | Not kept | 1440, 390 | Both | top bar, note box, list | Both themes, by keyboard and with Reduce Motion. |  |
| DC-A11 | pass | Not kept | 1440, 390 | Both | top bar, note box, list | Reviewed on the running pages. Findings are recorded above. |  |

## Shared component assessment

- Reused: the icon button, the note box, the list and the marker.
- Missing shared components: none.
- Bespoke where a shared one exists: none seen.

## Words and composition

- Finding the way in: the button is always in sight in the top bar, with "Leave notes (⌥⌘N)" as its tooltip. It is an icon with no word, so he may meet it by the tooltip or by "Leave several notes" in the menu he already uses.
- The drag: everything outside the area dims, the area keeps its colours, and he can type at once. It feels light.
- In normal use nothing is over the app. Four saved notes left no marker after Esc.
- While leaving notes, markers sat beside names, never on them, in every state pressed.
- An old note from the list: its area is outlined with the note right under or over it. It is plain where it belongs, also after the window changed size.
- "1 reply" is quiet green text beside the button. It is noticed and doesn't nag, and it goes once he has looked. The list marks the answer "New".
- Product terminology: no Job or Fleet.
- Editorial pass: the input shows none.

## Design decisions

- Existing approved requirements applied: the owner's words and the working rules in product decisions, 23 December 2026.
- Proposed refinements (not approved until the owner says so): None.
- New decisions needing the owner's approval: None.

## Validation coverage

| Area | Checked | How | Not checked, and why |
|---|---|---|---|
| Themes | Midnight and Fieldnotes | Pictures, each at both widths | |
| Widths | 1440 and 390 | Pictures | |
| Interaction states | Choosing, dragging, writing, saved, refused, unsent, opened from the list, replies, over a dialog and a menu | Pressed and pictured | Dragging by the top bar in the real window, which moves it at other times |
| Long content | Partly | A long step title | |
| Visible copy | On those surfaces | Read | |
| Contrast | No | | Not measured |
| Keyboard and focus | The button, Tab to each thing, Return, Esc, and focus back on the button | Keys | An area can't be drawn by keys. A thing can be noted by keys |
| Names and roles | The button and the markers | Read from the page | |
| Screen reader | No | | Unverified unless the owner checked it with VoiceOver |
| Text scaling | No | | Not tried |
| Reduce Motion | Yes | Nothing in it moves, with the setting on | |
| Checks run by the reviewer | `module-press.cjs` as committed: 54 passed. Its area checks again in the two pairs the builder skipped: all passed | Run | |

The notes went through the real host to a stand-in for the Engine. The packaged app was not opened.

## Engineering handoff

1. The top bar at 390 (1).
2. The name tag (2).
3. Right click (3) and the pressed state (4).
4. The words (5).

## Independence

A subagent of the coordinating session, with its own context. It ran and pressed the pages itself. The host for notes was the real one with a stand-in for the Engine.

## Resolution

