> Imported from `evidence/ship/REPORT.md` in *Marlotte Canonical UX Integration v1.0* (archive sha256 `c45e7d480a8882ed5eec45c002dee8030ab1a796ff388ad90c846c0374fd45a1`).
>
> - Source sha256: `1eb46ce84054ca44c0c00969b3e171d16cf61f8cb681d7183a0f1732b04047cb`
> - Import: verbatim
> - Removed: nothing
> - Status on import: evidence only: prototype review records, not UX review records and not design authority (see [README.md](../README.md))

# Ship Experience Study: report for UX review

**Status.** The study passed six rounds of independent UX review. The last verdict was approve, with no open Blocking, Major or Minor findings. It is a proposal: none of it is canonical until it is accepted in the design documentation closeout. The navigation, recipient selection and layout in particular are exploratory and need your review.

**To open it,** open `study/index.html` in Chrome or Safari. It needs no server and no network. The buttons in the top-right corner switch between Midnight and Fieldnotes and turn reduced motion on or off. Reset clears everything.

## What was asked

The full request is in [brief.md](brief.md). In short:

- Refine the existing Ship study so that a Ship is a place you can work in without starting a Voyage.
- Use the corrected Voyage prototype as the visual benchmark, and leave that prototype untouched.
- Cover the craftsmanship rules DC01–DC09.
- Validate in Midnight and Fieldnotes at 1440, 1180 and 1024 px wide.

| Requirement | What the study does |
|---|---|
| SHX-01 Landing | Ship Home has a composer addressed to First mate, recent work, the Ship's Voyages, and its folders and repositories. |
| SHX-02 Conversation start | First mate is the default recipient. The "To" control opens a picker with crew portraits. A mention notifies a crew member; Add makes them a participant. You can start from Home, a crew row, Discuss on any material, or a line selection. A conversation never turns into a Voyage on its own. |
| SHX-03 Voyages | Voyages are a group in the rail and a section on Home: always visible, never the whole screen. You can start one from scratch, or from a conversation through an inline sheet prefilled from that conversation. There is no wizard. |
| SHX-04 Navigation | There is one rail. Inside a Voyage, the rail's top becomes a return row that names the place you left. Each scope keeps its own last place, drafts, selections and scroll. |
| SHX-05 Material | Pages, files, artifacts, a simulated terminal and a Workspace are all usable at Ship scope. There are three independent working roots, one of them read only. Quick open (⌘K) reaches everything. |

The contracts behind each of these, with the rules for keyboard focus, are in [SHIP-STUDY.md](SHIP-STUDY.md).

## The scenario, in screens

All in `screens/`, named `{theme}-{width}-{step}.jpg`. This table uses Fieldnotes at 1180. Every step also exists in both themes at all three widths.

| Step | Screen |
|---|---|
| Enter the Ship | [01-ship-home](screens/fieldnotes-1180-01-ship-home.jpg) |
| Open a page | [02-page-navigation-notes](screens/fieldnotes-1180-02-page-navigation-notes.jpg) |
| Open a file | [03-files](screens/fieldnotes-1180-03-files.jpg), [04-file-navigation-rs](screens/fieldnotes-1180-04-file-navigation-rs.jpg) |
| Talk to Navigator | [05-discuss-lines-new-conv](screens/fieldnotes-1180-05-discuss-lines-new-conv.jpg), [06-recipient-picker](screens/fieldnotes-1180-06-recipient-picker.jpg), [07-to-navigator-typed](screens/fieldnotes-1180-07-to-navigator-typed.jpg), [08-navigator-reply-1](screens/fieldnotes-1180-08-navigator-reply-1.jpg) |
| Reach an objective | [09-navigator-reply-2](screens/fieldnotes-1180-09-navigator-reply-2.jpg) |
| Start a Voyage, deliberately | [10-start-voyage-sheet](screens/fieldnotes-1180-10-start-voyage-sheet.jpg), [11-new-voyage-overview](screens/fieldnotes-1180-11-new-voyage-overview.jpg), [12-voyage-conversation](screens/fieldnotes-1180-12-voyage-conversation.jpg) |
| Switch Voyages | [13-switch-voyage-engine](screens/fieldnotes-1180-13-switch-voyage-engine.jpg), [14-engine-workspace](screens/fieldnotes-1180-14-engine-workspace.jpg) |
| Return, with context kept | [15-return-to-ship](screens/fieldnotes-1180-15-return-to-ship.jpg) |
| Further states | [16-ship-conversations](screens/fieldnotes-1180-16-ship-conversations.jpg), [17-ship-workspace](screens/fieldnotes-1180-17-ship-workspace.jpg), [18-quick-open](screens/fieldnotes-1180-18-quick-open.jpg), [19-ship-menu](screens/fieldnotes-1180-19-ship-menu.jpg), [20-empty-ship](screens/fieldnotes-1180-20-empty-ship.jpg), [21-crew-talk](screens/fieldnotes-1180-21-crew-talk.jpg), [22-conv-addcrew](screens/fieldnotes-1180-22-conv-addcrew.jpg) |

The renders named `check-*` show particular fixes:
- where the mention list opens on Home and in a conversation, at 1024 and 1440
- Fieldnotes hover against the selected row
- a new page's title with keyboard focus

## For your decision

These are the points the study proposes but cannot settle.

1. **Navigation model.** It uses one rail, a return row in place of a breadcrumb, and a remembered place for each scope. The reviewer approved how it works, but the model itself needs your acceptance.
2. **Recipient selection.** It proposes the "To" picker, the split between mention and add, and First mate as the default recipient.
3. **Layout.** Three findings from round 1 were left as built, with reasons. You may see them differently:
   - m11: page actions sit at the right edge of the 720 px text column, not the window's edge.
   - m12: list views share an 880 px column.
   - m13: a code block in the Workspace cuts off part of its last line, as the cue that it scrolls.
4. **Crew section.** Should it stay permanent in the rail at Ship scope? It takes vertical space at 900 px tall.
5. **Ship settings.** Should the Ship switcher also hold Ship settings and roots, or should they have a place of their own?
6. **Engine Room.** Should it be a Voyage sub-item at Ship level, or appear only inside the Voyage?
7. **Deferred to the closeout:**
   - m14: quick open doesn't show why a result matched. Match highlighting is a decision for the quick-open component.
   - m6: every Voyage uses the same hero illustration.

## Review history

The same independent reviewer ran all six rounds, using the keyboard and the mouse in both themes and at all three widths. Each report is in `review/`. Every finding and what was done about it is in [review/dispositions.md](review/dispositions.md).

| Round | Verdict | Blocking | Major | Minor | Main themes |
|---|---|---|---|---|---|
| 1 | Approve with fixes | 0 | 8 | 16 | Typed mentions, keyboard return, linking copy said four times, crew counts, a terminal's removal not saying what happens |
| 2 | Approve with fixes | 0 | 2 | 1 | Where the mention list opens; focus after rail navigation |
| 3 | Approve with fixes | 0 | 1 | 1 | Focus falling to the page after opening content or closing popups; Fieldnotes hover outranking the selection |
| 4 | Approve with fixes | 0 | 1 | 2 | Opening a page focused its editable title; heading levels |
| 5 | Approve | 0 | 0 | 2 + 1 nit | Focus ring when the title is clicked; the focused caption not naming the item |
| 6 | Approve | 0 | 0 | 1 | Every page's heading was named "Page title" |

The round-6 finding was fixed afterwards. I checked the fix in the accessibility tree, but the reviewer has not re-reviewed it.

## Limitations

- Everything is simulated. There is no filesystem, no running terminal, no provider and no collaborative editing. Crew replies are scripted.
- Context is restored within a session. Restoring it after a relaunch is not simulated.
- Screen reader output is unverified. Names and roles were read from the accessibility tree only.
- Text scaling and full motion (with reduced motion off) were not reviewed.
- Only Chromium was rendered.
- The Voyage views and Engine Room reuse the approved Voyage prototype's styling, and were not reviewed again as new design.
- A native gpui build needs its own validation.

## What is in this folder

| Path | What |
|---|---|
| `REPORT.md` | This report |
| `study/` | The study. Open `study/index.html`. |
| `SHIP-STUDY.md` | The proposed contracts, limitations and open questions |
| `brief.md` | The request, restated |
| `review/` | Six review reports and every finding's disposition |
| `screens/` | 132 scenario screens and 6 check renders, at 1×, in JPEG |

The full evidence is kept separately: every earlier round's screens at 2×, the round briefs, and the capture and check scripts.

In this copy's review reports and brief, local paths start at `~/` rather than the full home directory. Nothing else in them was changed. Paths such as `/private/tmp/...` and `http://127.0.0.1:...` refer to the reviewer's working machine. They are kept as written, and you don't need them.
