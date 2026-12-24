# UX review: starting a crew member asks nothing, implementation

| | |
|---|---|
| Date | 2026-12-24 |
| Stage | `implementation` |
| Owning Job | desktop/start-asks-nothing |
| Build | eb91ce76, on a clean copy |
| Reviewer | `ux-reviewer` subagent |
| Input | The coordinator's message and the commit |

## Summary

Changes first, for one thing. Both of the owner's complaints are answered: First mate and the Engineer start from his message with nothing in the way, and nothing asks for a project. But the new list of what a crew member may do fails in the real app as soon as that crew member has started.

## Verdict

Changes required

## Findings

### UXR-20261224-start-asks-nothing-1: Conversation menu: "What First mate may do" never opens once First mate has started

| | |
|---|---|
| Kind | Quality |
| Severity | Blocking |
| Surface | Conversation menu |
| Issue | Before a start the list opens. After it, for First mate and for the Engineer, nothing opens and a line under the message box says "Marlotte's Engine isn't answering, so this can't be shown now." The Engine is answering. Its `crew.roles` answer has no rules in it (`RoleShown` in `crates/marlotte-engine-api/src/ops/registry.rs`), and the app expects them there. The builder's pictures used a made-up answer. The branch's own `conversation.cjs` stops at this step too. The false line stayed under the box on Home as well. |
| Evidence | The real app and a disposable Engine, by pointer and by keyboard, both roles; the Engine's answer read directly |
| Authority | `docs/design/principles.md`, true state; the commit says the list replaces the sheet |
| User impact | The question that told him what a crew member may do is gone, and its replacement fails for every crew member he has started and blames the wrong thing. |
| Correction | Read the rules from where the Engine keeps them. Keep the Engine line only for an Engine that doesn't answer. |
| Acceptance criteria | In the real app, after First mate and the Engineer have each answered a message, the list opens with their rules, and `conversation.cjs` passes that step. |
| Design system gap | No |

### UXR-20261224-start-asks-nothing-2: Permissions sheet: one run of Engine terms

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | Permissions sheet |
| Issue | With three changed permissions it reads: "First mate's permissions aren't the usual ones. Bind crew roles (this Ship): Asks you first. Release outside Marlotte (this Ship): Does it without asking. Close Voyages (this Ship): Never." The menu calls the same things "Give crew members their roles" and "Release". |
| Evidence | The real app with three permissions changed; the sheet's words recorded, not drawn |
| Authority | `docs/design/editorial-restraint-amendment.md` |
| User impact | It takes more than one read, and he can't match it to the menu. |
| Correction | One line for each difference, in the menu's words, without "(this Ship)". For example "Never: close Voyages". |
| Acceptance criteria | Each difference has its own line and uses the menu's words. |
| Design system gap | No |

### UXR-20261224-start-asks-nothing-3: Message box: the Ship's folder is still in every message box

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | Message box |
| Issue | The folder has its own button in First mate's, the Engineer's and Home's message box, first in the row. "Choose another folder", for the whole crew, sits in each crew member's menu. At 390 it pushes the model to a second row. |
| Evidence | Home and both conversations, 1440 and 390 |
| Authority | The owner: "Im already in a ship .... which is the "project"" |
| User impact | He never has to choose it now, but he is still shown it each time he writes. |
| Correction | In the message box redesign, move the folder to the Ship's settings and keep only a sign when a crew member works in his own files. Nothing to do in this update. |
| Acceptance criteria | A usual message box doesn't name the folder. |
| Design system gap | No |

## Art direction within DC09

No artwork changed.

## Craftsmanship checks

Pictures were taken from the real app in a hidden window at 1440 by 900 and 390 by 844, in Midnight and Fieldnotes. They are not kept in the repository.

| ID | Result | Screenshot | Viewport | Theme | Component | Finding | Correction |
|---|---|---|---|---|---|---|---|
| DC-A01 | not tested | Not kept | 1440, 390 | Both | Home, conversations | Not looked at on its own. |  |
| DC-A03 | not tested | Not kept | 1440, 390 | Both | Home, conversations | Not looked at on its own. |  |
| DC-A04 | not tested | Not kept | 1440, 390 | Both | Home, conversations | Not looked at on its own. |  |
| DC-A02 | not tested | Not kept | 1440, 390 | Both | Home, conversations | Not looked at on its own. |  |
| DC-A05 | pass | Not kept | 1440, 390 | Both | Home, conversations | Nothing is cut at 390. The list fits. |  |
| DC-A06 | pass | Not kept | 1440, 390 | Both | Home, conversations | The folder question leads while the Ship has none. |  |
| DC-A07 | not tested | Not kept | 1440, 390 | Both | Home, conversations | Not looked at on its own. |  |
| DC-A08 | not tested | Not kept | 1440, 390 | Both | Home, conversations | Not looked at on its own. |  |
| DC-A09 | not tested | Not kept | 1440, 390 | Both | Home, conversations | Not looked at on its own. |  |
| DC-A10 | not tested | Not kept | 1440, 390 | Both | Home, conversations | Not looked at on its own. |  |
| DC-A11 | this review | Not kept | 1440, 390 | Both | Home, conversations |  |  |

Corrected 2026-12-24. DC-A01 held a remark about alignment, but it checks for decorative capitals and code type. DC-A03 held a remark about what is read first, which is DC-A06. DC-A03 checks crew portraits and status. DC-A04 held a remark about what fits at 390, which is DC-A05. DC-A04 checks questions and long answers. DC-A11 said not tested, though this review is that check. No finding's severity and no verdict changed.

## Shared component assessment

- Reused: the menu, the primary button and the message box.
- Missing shared components: none.
- Bespoke where a shared one exists: none seen.

## Words and composition

- Start: a first message to First mate, from Home and from its conversation, and to the Engineer was answered with no question. After a restart the Engineer's next message asked nothing either.
- No folder: "Which folder is this Ship's work in?" stands above the message box on Home and in conversations. After a choice, focus returns to the box and his words are still there. Cancelling the picker leaves everything as it was.
- Send off: the green goes, and Return says "Choose this Ship's folder first." A press on the disabled button says nothing, with the question right above it. Good enough.
- "Another session holds First mate. Start it here instead?" with "If you start it here, that one stops." is clear in one read. Cancel, then "First mate hasn't started. Nothing was changed." is clear too.
- The menu item is easy to find under the three dots, and the list is short. "Release" alone could be "Release finished work".
- Product terminology: no Job or Fleet.
- Editorial pass: the input shows none.

## Design decisions

- Existing approved requirements applied: the owner's words and the working rules in product decisions, 23 December 2026.
- Proposed refinements (not approved until the owner says so): None.
- New decisions needing the owner's approval: None.

## Validation coverage

| Area | Checked | How | Not checked, and why |
|---|---|---|---|
| Themes | Midnight and Fieldnotes | Pictures | Some Fieldnotes pictures at 1440 were taken before the theme changed. Those states were judged at 390 |
| Widths | 1440 and 390 | Pictures | |
| Interaction states | No folder, folder chosen, picker cancelled, first message, permissions changed, role released, held by another session, restart | The real app in a hidden window | A folder moved or deleted, and one changed while the crew works |
| The two sheets | Words and buttons | Recorded, never drawn, as a window may not open | How macOS draws them |
| Visible copy | On those surfaces | Read | |
| Contrast | No | | Not measured |
| Keyboard and focus | Choose the folder, send, open the menu and the list, Escape | Keys | A full tab order |
| Names and roles | No | | |
| Screen reader | No | | Unverified unless the owner checked it with VoiceOver |
| Text scaling | No | | Not tried |
| Reduce Motion | No | | Not tried |
| Checks run by the reviewer | `own-role.cjs` 15, `own-session.cjs` 46 and `crew-preload.cjs` 26 passed. The branch's `conversation.cjs` with a longer wait for the Engine to start: failed, "waited for what it may do" | Run | `mission-press.cjs` wasn't run |

The app ran beside a disposable Engine with a stand-in for Claude Code, so no provider was called.

## Engineering handoff

1. Make the list work after a start (1).
2. The sheet's words (2).
3. The folder, in the message box redesign (3).

## Independence

A subagent of the coordinating session, with its own context. It ran and pressed the app itself. The Engine and bridge were built from an earlier commit with the same Engine crates.

## Resolution

