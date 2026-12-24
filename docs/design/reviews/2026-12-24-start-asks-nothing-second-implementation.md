# UX review: starting a crew member asks nothing, second implementation

| | |
|---|---|
| Date | 2026-12-24 |
| Stage | `implementation` |
| Owning Job | desktop/start-asks-nothing |
| Build | 5fa752b6 |
| Reviewer | `ux-reviewer` subagent |
| Input | The coordinator's message, two pictures of the permissions sheet, and the change against main |

## Summary

Both of the owner's complaints are answered in the running app: nothing is asked when First mate or the Engineer starts, and they use the Ship's folder. The list that failed in the first review is gone.

## Verdict

Approved with nonblocking refinements

It can land.

## The first review's findings

The first record is at 2180476c on `review/start-asks-nothing-ux`.

| | Now | How it was checked |
|---|---|---|
| UXR-20261224-start-asks-nothing-1, Blocking: "What First mate may do" fails after a start | Resolved: removed | The menu under the three dots was opened but its words weren't read. A search of the app's code found nothing pointing at the list or at the old project question |
| UXR-20261224-start-asks-nothing-2, Minor: the permissions sheet is one run of Engine terms | Resolved | The two pictures supplied, light and dark: one plain line for each difference |
| UXR-20261224-start-asks-nothing-3, Minor: the folder is in every message box | Open, as agreed | Seen. It belongs to the message box redesign |

## Findings

### UXR-20261224-start-asks-nothing-4: Permissions sheet: "release" alone doesn't say what

| | |
|---|---|
| Kind | Quality |
| Severity | Suggestion |
| Surface | Permissions sheet |
| Issue | "First mate may release without asking you." doesn't say what is released. The other lines name their subject. |
| Evidence | The supplied pictures, light and dark |
| Authority | `docs/design/editorial-restraint-amendment.md` |
| User impact | Small. It is the line with the most effect outside Marlotte |
| Correction | "First mate may release finished work without asking you." |
| Acceptance criteria | The line can be understood alone |
| Design system gap | No |

## What he sees

- **No folder yet.** "Which folder is this Ship's work in?" stands above the message box, with one button. Return says "Choose this Ship's folder first." and keeps his words. After choosing, the cursor is back in the box.
- **First message.** First mate and the Engineer each answered with no question asked.
- **The folder is gone.** "This Ship's folder isn't there", its path, Try again and Choose a folder. The message stays as "Not sent", with Send again. Choosing another folder worked for both crew members.
- **The folder is changing.** Return was pressed repeatedly during a change. The words stayed in the box with "The Ship's folder is still changing. Try again in a moment.", and went when sent afterwards. While someone works, the folder button is disabled.

## Art direction within DC09

No artwork changed.

## Craftsmanship checks

Pictures were taken from the real app in a hidden window. They are not kept in the repository.

| ID | Result | Screenshot | Viewport | Theme | Component | Finding | Correction |
|---|---|---|---|---|---|---|---|
| DC-A03 | Pass | Folder gone | 1440, 390 | Both | Status: "Not running" in the conversation, "Didn't start" in the sidebar | | |
| DC-A05 | Pass | Folder gone, folder changed | 1440, 390 | Both | The notice and the message box | | |
| DC-A01, DC-A02, DC-A04, DC-A06, DC-A07, DC-A08, DC-A09, DC-A10 | Not tested: not looked at on their own | | | | | | |
| DC-A11 | This review | | | | | | |

## Shared component assessment

- Reused: the menu, the notice and the message box.
- Missing shared components: none.
- Bespoke where a shared one exists: none seen.

## Words and composition

- Product terminology: no wrong terms.
- Editorial quality: finding 4. The rest is short and plain.
- Editorial pass: the input doesn't say one was made.

## Design decisions

- Existing approved requirements applied: the owner's words, "I should not have to do this" and "Im already in a ship".
- Proposed refinements (not approved until the owner says so): None.
- New decisions needing the owner's approval: None.

## Validation coverage

| Area | Checked | How | Not checked, and why |
|---|---|---|---|
| Themes and widths | Midnight and Fieldnotes, 1440 and 390 | Pictures | Not every state in every pair. The folder question was read as text, not pictured |
| Interaction states | No folder, chosen, first message, changing, changing while busy, gone, chosen again | The real app beside a disposable Engine, with a stand-in for Claude Code | A change of folder with a Page open beside the conversation |
| The permissions sheet | Words | The pictures supplied | It wasn't brought up by the reviewer, nor was the one for a role another session holds |
| Keyboard | Return and the cursor after choosing | Keys | A full tab order |
| Contrast, text scaling, Reduce Motion | No | | Not measured or tried |
| Screen reader | No | | Unverified unless the owner checked it with VoiceOver |
| Checks run | `own-role.cjs` 15, `own-session.cjs` 59 with 1 skipped, `crew-preload.cjs` 28: none failed | | `conversation.cjs` and `mission-press.cjs` weren't run |

## Engineering handoff

1. Land it.
2. The wording in finding 4, whenever the sheet is next touched.

## Independence

A subagent of the coordinating session, with its own context. It wrote the first review and none of the code. The Engine and bridge were built from an earlier commit with the same Engine crates.

## Resolution

None yet.
