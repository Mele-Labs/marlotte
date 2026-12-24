# UX review: finished work in another Voyage on Home, second look, implementation

| | |
|---|---|
| Date | 2026-12-24 |
| Stage | `implementation` |
| Owning Job | desktop/result-loop-waiting |
| Build | 6a85d83f, on a clean copy |
| Reviewer | `ux-reviewer` subagent |
| Input | The coordinator's message, the first review (2f8fe17e on `review/result-loop-ux`) and the commit |

## Summary

The countdown is gone, and a start with six Voyages is quiet and quick. The sidebar and the cards agree. But the new line for a Voyage that couldn't be read never reaches the screen, so Home can look clear when it isn't.

## Verdict

Changes required

One Blocking finding with a small fix. Nothing needs the owner.

## Findings

### UXR-20261224-waiting-recheck-1: Home never says which Voyage it couldn't check

| | |
|---|---|
| Kind | Compliance |
| Severity | Blocking |
| Surface | Home |
| Issue | With one Voyage that can't be read, Home says nothing about it. With all five unreadable, Home looks as if nothing is waiting, for as long as it stays that way. The line "Marlotte couldn't check…" is built and reads well, but it never comes up, because the app always believes a read is on its way. Every other Voyage stays marked as being read, even after it has been. |
| Evidence | The commit's own `journal.cjs` and `rulings.cjs` over a real Engine, with a program in between that refuses to read chosen Voyages, watched for 4 to 9 seconds, at 1440 and 390. The cause, read in the source: `rulings.listed` compares each row's `through`, and `listed` in `journal.cjs` (line 362) doesn't pass it on. The tests hand in rows that have it, so all 33 pass |
| Authority | AGENTS.md: show the true state. ux-review.md, D |
| User impact | Finished work can wait where he isn't told to look, and Home gives no hint. A Voyage may also keep saying Accepted when what is there now couldn't be read (read in the source, not seen) |
| Correction | In `rulings.listed`, take `through` from the rows of the latest look, by Voyage, instead of from the row it is given. Add one test that goes through `journal.open`, not only `rulings` |
| Acceptance criteria | Over a real Engine, one unreadable Voyage is named on Home within a second or so, stays named, and goes once it is read. With that one change made in the reviewer's harness, all of this worked |
| Design system gap | No |

### UXR-20261224-waiting-recheck-2: Many Voyages: the page still moves several times at a start

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | Home |
| Issue | With six Voyages Home moves once, in the first 0.1 to 0.4 seconds, as the finished work comes in. With sixty and three results it moves three times in 0.8 to 2.1 seconds, 297 points in all at 1440 and 424 at 390. When each read is slow, it goes on for 14 seconds. Results stand in the list's order, so one that comes in later can also go above the one he is about to open. |
| Evidence | Six and sixty Voyages, short journals, over a real Engine, with every move timed. The slow case was made by adding 0.6 seconds to each read |
| Authority | The first review's acceptance: nothing on Home moves |
| User impact | The cards move as he reaches for one, or Open turns into another Voyage's |
| Correction | At a start, hold what is found until the round ends or one second has passed, then show it together. After that, add new results under those already on show |
| Acceptance criteria | With sixty Voyages Home moves at most once in the first second, and a row never changes place under the pointer |
| Design system gap | No |

### UXR-20261224-waiting-recheck-3: Slow reads: the "still checking" line can flash and go

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | Home |
| Issue | When reads took 2.6 seconds each, "Marlotte is still checking other Voyages for finished work." came up after about 8 seconds, stood for less than a tenth of a second and went. The page moved 46 points down and back. |
| Evidence | Seen twice, with 93 and 58 milliseconds between |
| Authority | Editorial restraint amendment; ux-review.md, D |
| User impact | A flicker he can't read |
| Correction | Show it once five seconds have passed since the start, whether or not anything else changed, and keep it for at least two seconds. Or leave it out when the last reads are the only ones left |
| Acceptance criteria | Whenever the line is shown it can be read, and it never comes up just as the reading ends |
| Design system gap | No |

### UXR-20261224-waiting-recheck-4: Three rows on show, and a button to show all three

| | |
|---|---|
| Kind | Quality |
| Severity | Suggestion |
| Surface | Needs you, at 1440 |
| Issue | With three results, all three are on show and "Show all 3" stands under them. This was there before the change, but it will now come up more often. |
| Evidence | Sixty Voyages, three results, 1440 |
| Authority | Every control does what its name says, product decisions, 23 Dec |
| User impact | A button that shows nothing new |
| Correction | Show it only when a row is hidden |
| Acceptance criteria | The button is there only when it adds something |
| Design system gap | No |

## The first review's findings

| Finding | Now |
|---|---|
| UXR-20261224-result-loop-waiting-1, the counting line | Its noise is resolved: no line and no countdown with six. Its second half, that an unreadable Voyage stays named, isn't met (1) |
| UXR-20261224-result-loop-waiting-2, the sidebar | Resolved. The row, the card and a folded Mission say Needs you together, also for a result that lands while the app is open, which took about 2.5 seconds |

## What was asked

- **Six Voyages:** one move, in the first 0.4 seconds, and no line.
- **Sixty:** all found in 0.8 to 2.1 seconds, in three moves (2).
- **One that can't be read:** not said (1).
- **Never suggesting that nothing waits:** Home never says in words that nothing waits. While it reads, it is simply without Needs you, for under half a second with six Voyages, which is fine. When it can't read, that silence is the problem (1).

## Art direction within DC09

No artwork changed.

| Contract | Result and evidence | Consequence | Correction and retest |
|---|---|---|---|
| AD01 to AD08 | Not tested: nothing new to compare | None seen | None |

## Craftsmanship checks

Pictures are not kept in the repository. The page ran in a hidden browser, fed by the commit's own reading code and a disposable Engine. It is not the packaged Mac app.

| ID | Result | Screenshot | Viewport | Theme | Component | Finding | Correction |
|---|---|---|---|---|---|---|---|
| DC-A01 | Pass | Home | 1440, 390 | Both | Needs you, the line under it | | |
| DC-A02 | Pass | Sidebar | 1440 | Both | Marks | | |
| DC-A03 | Fail | Home, one and five unreadable | 1440, 390 | Both | The line | 1 | Pass on what it compares |
| DC-A04 | Fail | Home, sixty Voyages | 1440, 390 | Both | The page moves | 2, 3 | Show results together |
| DC-A05 | Pass | The line and rows wrap | 390 | Both | Text | | |
| DC-A06 to DC-A10 | Not tested: not touched by this change | | | | | | |
| DC-A11 | This review | | | | | | |

## Shared component assessment

- Reused: Needs you rows, Voyage cards, the sidebar's marks.
- Missing shared components: None.
- Bespoke where a shared one exists: None.

## Words and composition

- Product terminology: no wrong terms.
- Editorial quality: "Marlotte couldn't check “Fix the reminders” for finished work." is clear in one read, and so is the count when there are more than three.
- Visual composition: the line sits well under Needs you, and in its place when there is nothing in the list.
- Interaction quality: finding 2.
- Editorial pass: the input doesn't say one was made.
- First mate communication: not applicable.

## Design decisions

- Existing approved requirements applied: the charter's rule to show the true state.
- Proposed refinements (not approved until the owner says so): None.
- New decisions needing the owner's approval: None.

## Validation coverage

| Area | Checked | How | Not checked, and why |
|---|---|---|---|
| Themes | Both | My own pictures and the builder's two | Sixty Voyages at 1440 in Midnight only, and at 390 in Fieldnotes only |
| Widths | 1440 by 900 and 390 by 844 | The same | Between them |
| Interaction states | Six and sixty; one and five unreadable; unreadable then mended; slow; a new result while open, in and out of a Mission | Over a real Engine | A long journal; a Voyage on hold; opening a row |
| Assembled composition and long content | Home and sidebar, sixty Voyages | | |
| Visible copy | Home | Read | |
| Contrast | No | | Not measured. No colours were added |
| Keyboard and focus | No | | Not touched |
| Names and roles | No | | |
| Screen reader | No | | Unverified unless the owner checked it with VoiceOver |
| Text scaling | No | | Not tried |
| Reduce Motion | No | | Nothing here moves by animation |
| Checks run by the reviewer | `desktop/tests/rulings.cjs`, 33 of 33 | Run | `mission-press.cjs`, `missions.cjs` and `conversation.cjs` weren't run |

The builder's two pictures show the line because they hand the page a Voyage already marked as failed. The Engine's binary was built from the commit before this one, which has the same Engine code. The app itself wasn't opened, so its own start-up time isn't in these numbers.

## Engineering handoff

1. Pass on what `rulings.listed` compares, and test it through `journal.open` (1).
2. Show a start's results together, and new ones under the old (2).
3. The flashing line (3) and the button (4).

## Independence

A subagent of the coordinating session, with its own context. It read the first review and the change, then ran the commit's own code.

## Resolution

None yet.
