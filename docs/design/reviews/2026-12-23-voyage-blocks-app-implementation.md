# UX review: the Voyage overview he can arrange, implementation

| | |
|---|---|
| Date | 2026-12-23 |
| Stage | `implementation` |
| Owning Job | `desktop/voyage-blocks` builder |
| Build | `desktop/voyage-blocks` at c2d059ed |
| Reviewer | `ux-reviewer` subagent |
| Input | The coordinator's message, the branch and its commit message |

## Summary

Moving, copying, removing and undoing feel right, and the page is calm when he isn't arranging. The First mate conversation isn't ready: it can speak of the wrong Voyage. Resizing, which he asked for, is there and hidden.

## Verdict

Changes required

## Findings

### UXR-20261223-voyage-blocks-app-1: Conversation block: First mate is told the wrong Voyage, or none

| | |
|---|---|
| Kind | Quality |
| Severity | Blocking |
| Surface | Conversation block |
| Issue | In Harbor charts the block's message box said "Voyage: Tide alerts", because he had pressed Ask First mate about this Voyage there before. "What is left to do in this Voyage?" went out with "the owner has the Voyage Tide alerts open". Without that earlier press, the box names no Voyage and First mate isn't told one. Adding the block also takes away "Ask First mate about this Voyage", which did name it. |
| Evidence | Staged app: Ask First mate in Tide alerts, open Harbor charts, send from its conversation block. Read in the stand-in's record of the message |
| Authority | `docs/design/principles.md`, true state |
| User impact | He asks about the Voyage in front of him and First mate works on another. |
| Correction | In a Voyage's block, the message box names that Voyage, with the same way to take it off. A message half written for another Voyage keeps saying so, and asks before it is sent from here. |
| Acceptance criteria | A message sent from a Voyage's block tells First mate that Voyage. |
| Design system gap | No |

### UXR-20261223-voyage-blocks-app-2: Resizing: nothing shows that a block can be resized

| | |
|---|---|
| Kind | Quality |
| Severity | Major |
| Surface | Resizing |
| Issue | Pointing at a block shows only the dots for moving. The edges are 8 pixels wide, appear only when the pointer is exactly on them, and have no words. The block's menu has three heights and no widths. |
| Evidence | Staged app, 1440: with the pointer on the plan, every edge mark is invisible |
| Authority | The owner: "any block I want from the voyage. A snippet from a page, a view of PRs, the plan, a first mate chat. I should be able to drag them around and resize them" |
| User impact | He asked to resize, and will conclude he can't. |
| Correction | Show the block's bottom edge and the column's edge faintly while the pointer is on the block. Add Narrower and Wider to its menu. |
| Acceptance criteria | Someone new finds both height and width without being told. |
| Design system gap | No |

### UXR-20261223-voyage-blocks-app-3: Conversation block: it is half as wide as its column, and moves as messages arrive

| | |
|---|---|
| Kind | Quality |
| Severity | Major |
| Surface | Conversation block |
| Issue | With short messages the name, the "…" button and his message sit in 261 of 520 pixels, while the message box is full width. A longer message pushes them all to the right. |
| Evidence | Staged app, 1440: before and after a long message |
| Authority | The owner's ruling that things do not move under him |
| User impact | It looks broken from the first message. |
| Correction | Let the messages fill the block. |
| Acceptance criteria | The "…" button stays in one place whatever is said. |
| Design system gap | No |

### UXR-20261223-voyage-blocks-app-4: Crew block: with the conversation on the page it is an empty "Pages"

| | |
|---|---|
| Kind | Quality |
| Severity | Major |
| Surface | Crew block |
| Issue | Once the conversation is added, the block he knows as Crew has only the heading Pages and New Page. It doesn't say that the Voyage has no Pages. Its menu and the Add menu call it Crew, and nothing in the Add menu says Pages. |
| Evidence | Staged app, both Voyages, 1440 and 390 |
| Authority | `docs/design/principles.md`, true state; the coordinator's question whether a block says it has nothing to show |
| User impact | A heading with nothing under it, and a block he can't find by its name. |
| Correction | Make Pages a block of its own, which says "No Pages in this Voyage yet." Show Crew only what is the crew's, and "Nothing from the crew yet." when there is none. |
| Acceptance criteria | Every block on the page has something under its heading, and the name in the menu is the heading. |
| Design system gap | No |

### UXR-20261223-voyage-blocks-app-5: Add a block: no pull requests, which he asked for by name

| | |
|---|---|
| Kind | Quality |
| Severity | Major |
| Surface | Add a block |
| Issue | The menu has Part of a Page, First mate conversation, Plan, Needs you, Crew, Crew update and Decided. |
| Evidence | Staged app, the Add menu |
| Authority | The owner: "any block I want from the voyage. A snippet from a page, a view of PRs, the plan, a first mate chat. I should be able to drag them around and resize them" |
| User impact | It is one of the four things he named, so he will look for it first. |
| Correction | Add it when the app reads pull requests. Until then, tell him with the release that it is coming. |
| Acceptance criteria | He has been told, or it is in the menu. |
| Design system gap | No |

### UXR-20261223-voyage-blocks-app-6: The Ship's default: a fixed height leaves a hole in other Voyages

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | The Ship's default |
| Issue | A plan sized to 328 pixels in one Voyage became the default. In Tide alerts "No plan recorded." then has a large gap under it before Needs you. |
| Evidence | Staged app: Make this the Ship's default, then open the other Voyage, 1440 |
| Authority | `docs/design/ux-review.md`, I, visual composition |
| User impact | New Voyages, which have the least in them, look the emptiest. |
| Correction | Treat a height he set as the most a block may take, except for the conversation. |
| Acceptance criteria | A short plan takes a short space. |
| Design system gap | No |

### UXR-20261223-voyage-blocks-app-7: Changed somewhere else: it doesn't say what differs or that one replaces the other

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | Changed somewhere else |
| Issue | "This page was arranged somewhere else too." with Keep mine and Use theirs. Neither says that the other arrangement goes, and nothing confirms the choice. Command-Z does bring his back after Use theirs. |
| Evidence | Staged app: the arrangement was changed through the Engine, then he resized a block |
| Authority | `docs/contracts/first-mate-communication.md`, the decision's shape |
| User impact | He chooses without knowing what he gives up. |
| Correction | "This page was also arranged in another window. Keeping yours replaces it." Then "Now arranged as it is elsewhere", with Undo. |
| Acceptance criteria | Before pressing he can say what is lost, and one press brings it back. |
| Design system gap | No |

### UXR-20261223-voyage-blocks-app-8: Small gaps when removing

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | Small gaps when removing |
| Issue | After Undo on the message, the keyboard goes to Add a block and not to the block that came back. Delete on Needs you does nothing he can see, and its menu has no Remove and no reason. |
| Evidence | Staged app |
| Authority | DC-A10 |
| User impact | He loses his place, or presses twice. |
| Correction | Go to the block that came back. Show "Needs you always stays on the page" where the other messages show. |
| Acceptance criteria | Both presses end with something he can see. |
| Design system gap | No |

## Art direction within DC09

None is changed. The Voyage's picture stays above the blocks at every width.

## Craftsmanship checks

Pictures were taken from the staged app in a hidden window at 1440 by 800 and 390 by 844, in Midnight and Fieldnotes. They are not kept in the repository.

| ID | Result | Screenshot | Viewport | Theme | Component | Finding | Correction |
|---|---|---|---|---|---|---|---|
| DC-A01 | not tested | Not kept | 1440, 1024, 390 | Both | Voyage overview | Not looked at on its own. |  |
| DC-A02 | not tested | Not kept | 1440, 1024, 390 | Both | Voyage overview | Not looked at on its own. |  |
| DC-A03 | not tested | Not kept | 1440, 1024, 390 | Both | Voyage overview | Not looked at on its own. |  |
| DC-A04 | not tested | Not kept | 1440, 1024, 390 | Both | Voyage overview | Not looked at on its own. |  |
| DC-A10 | fail | Not kept | 1440, 1024, 390 | Both | Voyage overview | Focus after Undo. | Finding 8 |
| DC-A05 | pass | Not kept | 1440, 1024, 390 | Both | Voyage overview | No sideways scroll at the three widths. Below 1200 the blocks make one column. |  |
| DC-A06 | not tested | Not kept | 1440, 1024, 390 | Both | Voyage overview | Not looked at on its own. |  |
| DC-A07 | pass | Not kept | 1440, 1024, 390 | Both | Voyage overview | At rest there is one extra control, Add a block. The dots show only under the pointer or the keyboard. |  |
| DC-A08 | not tested | Not kept | 1440, 1024, 390 | Both | Voyage overview | Not looked at on its own. |  |
| DC-A09 | not tested | Not kept | 1440, 1024, 390 | Both | Voyage overview | Not looked at on its own. |  |
| DC-A11 | this review | Not kept | 1440, 1024, 390 | Both | Voyage overview |  |  |

Corrected 2026-12-24. DC-A01 held a remark about alignment, but it checks for decorative capitals and code type. Finding 3 stands, outside this table. DC-A02 held a remark about controls that show when needed, which is DC-A07. DC-A03 failed for a gap in a block, but it checks crew portraits and status. Finding 6 stands, outside this table. DC-A04 held a remark about what fits at 390, which is DC-A05. DC-A04 checks questions and long answers. DC-A11 said not tested, though this review is that check. Findings 3 and 6 cited a wrong check as authority, now corrected. No finding's severity and no verdict changed.

## Shared component assessment

- Reused: the menu, the message with Undo, and the Page picker.
- Missing shared components: none.
- Bespoke where a shared one exists: none seen.

## Words and composition

- Product terminology: "Crew" on a block that shows Pages, finding 4.
- Editorial quality: short and plain throughout.
- Visual composition: findings 3 and 6.
- Interaction quality: findings 1, 2, 7 and 8. The line that shows where a block will land, and the Move, Copy and "Can't be copied" labels, are clear.
- Editorial pass: the input shows none.
- First mate communication: not applicable; the messages came from a stand-in.

## Design decisions

- Existing approved requirements applied: the owner's words and the working rules in product decisions, 23 December 2026.
- Proposed refinements (not approved until the owner says so): None.
- New decisions needing the owner's approval: None.

## Validation coverage

| Area | Checked | How | Not checked, and why |
|---|---|---|---|
| Themes | Midnight and Fieldnotes | Pictures of the arranged page. The steps themselves were pressed in Midnight | |
| Widths | 1440, 1024 and 390 | Pictures; menus at 390 | Dragging at 1024 and 390 |
| Interaction states | Adding each kind, part of a Page, moving, copying, a refused copy, width, height, removing all but one, undo and redo, the Ship's default, both ways back, a change made elsewhere, the Engine stopped and Try again, a restart | Hidden staged app with a real Engine and a stand-in for Claude | An arrangement from a newer version; a full page |
| Assembled composition and long content | Two Voyages, one nearly empty | Same | A long plan or a long Page |
| Visible copy | All of these | Read | |
| Contrast | No | | Not measured |
| Keyboard and focus | Picking up, moving, putting down, sizing, menus, Delete | Same | Tab order through the page |
| Names and roles | Partly | Labels read at focus | |
| Screen reader | No | The words it is given were read | Unverified unless the owner checked it with VoiceOver |
| Text scaling | No | | Unavailable: not honoured yet |
| Reduce Motion | No | | Not tried |

A stand-in took the place of Claude, so nothing here shows a live model. The commands really ran.

## Engineering handoff

1. Finding 1 before anybody uses the conversation block.
2. Findings 2, 3 and 4 before the owner gets it, and tell him about 5.
3. Findings 6, 7 and 8 can follow.

## Independence

A subagent of the coordinating session, with its own context. It pressed the staged app itself. It did not build the change. It read the source and the packaged test, and used its own Voyages and Pages. The code is with another reviewer.

## Resolution

