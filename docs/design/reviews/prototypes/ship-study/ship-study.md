> Imported from `evidence/ship/SHIP-STUDY.md` in *Marlotte Canonical UX Integration v1.0* (archive sha256 `c45e7d480a8882ed5eec45c002dee8030ab1a796ff388ad90c846c0374fd45a1`).
>
> - Source sha256: `dfe0b184d3469f13d8d8553e6423ffcbd3594e2d9df9099e7e1c1fa3004da650`
> - Import: verbatim
> - Removed: nothing
> - Status on import: evidence only: prototype review records, not UX review records and not design authority (see [README.md](../README.md))

# Ship Experience Study: what it proposes

Study: [study/index.html](study/index.html). Brief: [brief.md](brief.md). Screens: [screens/](screens/). Review reports and dispositions: [review/](review/). Overview: [REPORT.md](REPORT.md).

Everything here is a proposal for the design documentation closeout. None of it is canonical until the owner accepts it.

## Navigation contract

| Question the person has | Where the answer is |
|---|---|
| Which Ship am I in? | The Ship name beside the emblem, always in the top bar. It is also the Ship switcher. |
| Am I in the Ship or in a Voyage? | The rail. At Ship scope its top lists Home, Conversations, Pages, Files, Artifacts and Workspace. Inside a Voyage that list is replaced by one return row: "‹ Marlotte", with the place you left as its caption. |
| Which Voyage? | The open Voyage is selected in the rail's Voyages list and expands into Conversation, Workspace and Engine Room. |
| How do I get back to Ship work? | The return row. It goes back to the exact place you left, not to Home, and keyboard focus lands on that place's rail row. The caption wraps rather than truncates. |
| How do I switch? | Any Voyage row in the rail, the Ship switcher, or quick open (⌘K) across Voyages, pages, conversations, files and artifacts. |

Rules:

- One rail. No second sidebar and no breadcrumb.
- Crew rows in the rail say what a member is doing here ("Replying") ahead of where they are crew ("In 3 Voyages").
- Each scope keeps its own last place. Entering a Voyage does not overwrite the Ship's place, and the reverse holds too.
- Drafts are kept per composer: per Ship, per scope and per conversation. Line selections are kept per file, and scroll per place. A Workspace arrangement belongs to its Workspace.
- Switching Ships keeps each Ship's scope and places.

Keyboard focus:

- When an action removes the focused control, focus never falls to the page. A popup that closes returns focus to the control that opened it. A view that opens takes focus on its landing: the caption above an opened item's actions, named for the item, or otherwise the view's heading.
- Focus never lands on something editable unless you opened it in order to type: New page focuses the title, and New conversation, Discuss and New Voyage focus their first field. An editable title shows the focus ring when reached by keyboard, and a caret only when clicked.
- Each view has one level-1 heading, named by what it shows.
- The mention list opens against the composer's edge, never over the draft or the rail.

## Conversation contract

| Act | What it does | Where |
|---|---|---|
| Address | Chooses who the next message is to. Defaults to First mate, or to whoever you last addressed in that conversation. | The "To" control in the composer opens a portrait picker. |
| Mention | Notifies a crew member in the text. It does not add them, and the thread says so. | @ in the composer, or typing @ at the start of a word. The letters you type after @ stay in the draft and narrow the list; Enter or Tab picks a match, and with no match Enter sends. |
| Add | Makes a crew member a participant who sees the whole conversation and can be addressed. | "Add crew" in the conversation header, or the picker's footer. |

Ways to start one, all into the same thread and composer:

- Type on Ship Home. The first message creates the conversation, titled from what you wrote.
- Press a crew member in the rail. It opens a new conversation addressed to them.
- "Discuss" on a page, file or artifact. The material rides along as a reference chip.
- "Discuss these lines" on a file selection. The chip names the line range.
- "New conversation" in Conversations.

Conversations are listed in Conversations: Ship conversations first, then each Voyage's conversation under "In Voyages".

A conversation never becomes a Voyage by itself. A crew member may suggest one, and the thread then offers "Start a Voyage".

## Voyage contract

- Voyages are a group in the rail and a section on Ship Home: always visible, never the whole screen.
- There are two ways to make one, both without a wizard:
  - "New Voyage" from the rail "+" or Ship Home. It is one form: name, objective, material to bring along, crew.
  - "Start a Voyage" in a conversation's header. It is an inline sheet under the thread, prefilled from the conversation: name, objective, the conversation and its references as cited (line ranges included) to bring along, First mate and the participants as crew. A crew member's suggestion stays text; the header action is the only button.
- Bring-along links material. It never copies it. The Voyage's Material groups it under "From Marlotte", apart from "Made in this Voyage", and the conversation gets one line naming the Voyage started from it. The linking is shown by that structure, not explained in copy.

## Shared material contract

| Material | Behaviour in the study |
|---|---|
| Working roots | Three independent roots: a repository (read and write), a folder inside another repository (read only), and a plain folder (read and write). The Ship is not one repository. |
| Files | Open directly from Files, Recent or quick open, with no Voyage needed. Lines can be selected by number (shift-click extends), then discussed. A file shows "Read only" only when its root is. |
| Pages | Create, edit and save in the Ship. |
| Artifacts | Each shows its origin: filed in the Ship, or made in a Voyage. |
| Terminal | Simulated. It is yours, opens on a read-and-write root, and runs a handful of canned commands. It is not a crew attempt. Removing it from a Workspace says it keeps running. |
| Workspace | The Ship has its own Workspace, using the same blocks as a Voyage's. Blocks can be arranged by drag or arrow keys. Removing a block leaves the material in the Ship. |
| From a Voyage | Ship material opens in place inside the Voyage. It stays the Ship's. |

## Limitations

- Everything is simulated. There is no filesystem, no terminal, no provider and no collaborative editing. Crew replies are scripted, and only Navigator's conversation about navigation.rs develops into an objective.
- Restoring context on relaunch is not simulated: Reset clears everything. Restoring across scopes and Ships within a session is.
- Screen reader behaviour is not verified. Names and roles were read from the accessibility tree only.
- Text scaling and full motion (Reduce motion off) were not reviewed.
- Only Chromium was rendered. The scenario captures use reduced motion.
- The Engine Room and the Voyage views reuse the approved Voyage prototype's styling. They are here for continuity, not re-reviewed as new design.

## Open questions for the closeout

1. Should the rail's Crew section stay permanent at Ship scope, or move behind the recipient picker and Ship Home? It is the most direct way to start a conversation with someone, but it takes vertical space at 900 px.
2. Should the Ship switcher also hold Ship settings and roots, or should those live in a Ship place of their own?
3. Is "Engine Room" right as a Voyage sub-item at Ship level, or only within the Voyage?
