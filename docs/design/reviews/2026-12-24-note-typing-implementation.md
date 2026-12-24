# UX review: typing on while a report is saved

| | |
|---|---|
| Date | 2026-12-24 |
| Stage | `implementation` |
| Owning Job | fix/note-typing |
| Build | `fix/note-typing`, `1ef33d18` |
| Reviewer | `ux-reviewer` subagent |
| Input | The dispatch message and the author’s pictures |

## Summary

Can land with shorter words. Keeping the box, saying “Report 1 saved” and offering Next report is right. The note’s line, “Note 1 saved. These words came after it. Return sends them.”, is good as it is.

## Verdict

Approved with nonblocking refinements

## Findings

### UXR-20261224-note-typing-1: The sentence under the box is longer than it needs to be, and touches the box

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | The report panel after a save, while he types on |
| Issue | “Your crew can read it now. What you typed after that is kept for your next report.” His words are right above it, so he can see they’re kept. The line sits against the box’s focus ring. |
| Evidence | The author’s pictures at 1440 Midnight and 390 Fieldnotes. |
| Authority | `editorial-restraint-amendment.md` |
| User impact | Small. |
| Correction | “Your crew can read it now. These words start your next report.” The second sentence is the same when he changed what he sent, and after the two sentences for a report that hasn’t gone yet. Leave `--talk-space-8` above the line. |
| Acceptance criteria | Two short sentences, clear of the ring. |
| Design system gap | No |

## Art direction within DC09

| Contract | Result and evidence | Consequence | Correction and retest |
|---|---|---|---|
| AD01 to AD08 | Not tested: no new artwork | None | None |

## Craftsmanship checks

| ID | Result | Screenshot | Viewport | Theme | Component | Finding | Correction |
|---|---|---|---|---|---|---|---|
| DC-A01 to DC-A11 | Not tested one by one. The changed states were judged as a whole | Not kept in the repository | 1440, 390 | Both | The report panel | note-typing-1 | As there |

## Validation coverage

| Area | Checked | How | Not checked, and why |
|---|---|---|---|
| The panel | The source and three of the four pictures | Read | Not pressed by me, and the author’s check wasn’t run |
| Screen reader | | | Unverified |

## Resolution

| Finding | Resolution | Commit |
|---|---|---|
| UXR-20261224-note-typing-1 | | |
