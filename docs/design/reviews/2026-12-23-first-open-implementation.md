# UX review: First open, implementation

| | |
|---|---|
| Date | 2026-12-23 |
| Stage | `implementation` |
| Owning Job | The `desktop/first-open` implementer |
| Build | `desktop/first-open` at `519d3099` |
| Reviewer | Independent UX review subagent of the dispatching session |
| Input | The dispatch prompt, kept as private crew evidence outside the repository |

The reviewer returned its findings to the dispatcher and filed nothing. The owning Job copied them here from the dispatcher's summary. Where the template asks for something that summary did not include, this record says so.

## Summary

The first open of an empty Ship is approved with corrections: one older Major in Settings, three Minor and one polish item.

## Verdict

Approved with nonblocking refinements.

## Findings

The reviewer called the fifth finding Polish. This record maps Polish to Suggestion.

### UXR-20261223-first-open-1: Labels offers renames that do nothing

| | |
|---|---|
| Kind | Quality (assigned by the owning Job) |
| Severity | Major |
| Surface | Settings, Labels |
| Issue | Labels has 96 rename rows, some for things this build lacks: Files, Artifacts, Engine Room. Renaming "Pages" saves and changes nothing in the rail or on Home. Older than this commit. |
| Evidence | Not itemised in the summary |
| Authority | Not itemised in the summary |
| User impact | A person changes a setting, is told it saved, and sees no change. (written by the owning Job) |
| Correction | Omit the whole section from the desktop. The dispatch narrowed this, because the owner wants Marlotte configurable: keep a row only if renaming it changes what he sees now. |
| Acceptance criteria | Every row in Labels changes something on screen when renamed. (written by the owning Job) |
| Design system gap | Not assessed |

### UXR-20261223-first-open-2: No crew is said more than once

| | |
|---|---|
| Kind | Quality (assigned by the owning Job) |
| Severity | Minor |
| Surface | Rail, Home and Conversations with no crew |
| Issue | With no crew, the rail shows a Crew heading and "No crew yet", Home repeats it under the title when there is a Voyage, and Conversations says it again. |
| Evidence | Not itemised in the summary |
| Authority | Not itemised in the summary |
| User impact | The same absence is repeated in places that offer nothing to do about it. (written by the owning Job) |
| Correction | Keep the Conversations sentence. Hide the rail heading and line, and Home's line. Keep "Engine not reached". |
| Acceptance criteria | With no crew, Home doesn't repeat what the rail says. (written by the owning Job) |
| Design system gap | Not assessed |

### UXR-20261223-first-open-3: Pages and Crew headings ignore text size

| | |
|---|---|
| Kind | Quality (assigned by the owning Job) |
| Severity | Minor |
| Surface | Headings that use `--desk-label` |
| Issue | At 150% text the "Pages" and "Crew" headings stay at 12px while the text around them grows. |
| Evidence | Not itemised in the summary |
| Authority | Not itemised in the summary |
| User impact | Someone who needs larger text gets headings smaller than the rows under them. (written by the owning Job) |
| Correction | Scale both lengths in `--desk-label` by `var(--scale)`, and check everything else that uses it at 100% and 150%. |
| Acceptance criteria | The headings are 18px at 150%, and nothing that uses the token is clipped. (written by the owning Job) |
| Design system gap | Not assessed |

### UXR-20261223-first-open-4: Conversation defaults with nobody to talk to

| | |
|---|---|
| Kind | Quality (assigned by the owning Job) |
| Severity | Minor |
| Surface | Settings, Conversation defaults |
| Issue | Settings offers Conversation defaults when the build has no crew. |
| Evidence | Not itemised in the summary |
| Authority | Not itemised in the summary |
| User impact | The setting has no effect the person can see. (written by the owning Job) |
| Correction | Hide the section when there is no crew. |
| Acceptance criteria | With no crew the section and its filter results are gone, and they return with a crew. (written by the owning Job) |
| Design system gap | Not assessed |

### UXR-20261223-first-open-5: Search names Voyages when there are none

| | |
|---|---|
| Kind | Quality (assigned by the owning Job) |
| Severity | Suggestion |
| Surface | Search |
| Issue | The field says "Search Voyages and Pages" in a Ship with no Voyages. |
| Evidence | Not itemised in the summary |
| Authority | Not itemised in the summary |
| User impact | It names something the person has not met yet. (written by the owning Job) |
| Correction | Say "Search Pages" when there are no Voyages. |
| Acceptance criteria | The placeholder and the accessible name say "Search Pages" in a Ship with no Voyages, and name both otherwise. (written by the owning Job) |
| Design system gap | Not assessed |

## Art direction within DC09

Not itemised in the summary. The corrections change no art.

## Craftsmanship checks

DC-A01 to DC-A11 were not passed on row by row. Not tested, for want of a record.

## Shared component assessment

Not itemised in the summary.

## Words and composition

Findings 2 and 5 are the wording findings. No separate assessment was passed on.

## Design decisions

- Existing approved requirements applied: not itemised in the summary
- Proposed refinements: the corrections above
- New decisions needing the owner's approval: None

## Validation coverage

| Area | Checked | How | Not checked, and why |
|---|---|---|---|
| Themes | Not itemised | | |
| Widths | Not itemised | | |
| Interaction states | Empty Ship, and a Voyage with no crew | Not itemised | |
| Assembled composition and long content | Not itemised | | |
| Visible copy | Yes | Findings 2 and 5 | |
| Contrast | | | Not tested |
| Keyboard and focus | | | Full keyboard traversal not tested |
| Names and roles | Not itemised | | |
| Screen reader | | | VoiceOver not tested |
| Text scaling | 150% | Finding 3 | |
| Reduce Motion | | | Not tested |

The packaged app and a real Engine were not tested.

## Engineering handoff

Fix finding 1 first, then 2 to 5.

## Independence

A subagent with its own context, not the implementer. Same session and model family, so independence is partial.

## Resolution

All five are corrected on `desktop/first-open`, in the commit that adds this record. That correction has not had an independent UX recheck.

| Finding | Status | What changed |
|---|---|---|
| 1 | resolved | Labels lists only words this build shows: 52 with no crew, 58 with one. Most name parts of Settings itself. Pages, Files, Artifacts, Engine Room, Crew and Voyages are gone from it. Failure notices and names only a screen reader hears are left out too. `first-open-press.cjs` renames every word and fails if a row changes nothing, or if a word it finds on screen has no row. |
| 2 | resolved | The rail keeps its Crew heading and "No crew yet", as `crew-in-rail` v29 in the [design ledger](../design-ledger.md) says; that entry wins over the correction. Home no longer repeats it under the title. Conversations says "There’s no crew to talk to yet.", because the host reports an empty roster the same way whether the build has no crew or none has started. |
| 3 | resolved | The token scales, and stays at 12px below 100%. |
| 4 | resolved | The section and its filter results go with the crew and come back with it. |
| 5 | resolved | "Search Pages" when the Ship has no Voyages. |
