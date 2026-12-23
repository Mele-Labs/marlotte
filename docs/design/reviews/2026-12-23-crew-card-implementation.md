# UX review: crew permission card, implementation

| | |
|---|---|
| Date | 2026-12-23 |
| Stage | `implementation` |
| Owning Job | The desktop/crew-line builder |
| Build | `desktop/crew-line`. Pass 1: `b2521468`. Pass 2: `27a46f41`. Pass 3: `bc2034aa`. The fixes in `a94f3264` have not been rechecked |
| Reviewer | An independent review, sent on by the coordinating session. This record was filed by the builder from those messages, not written by the reviewer |
| Input | The coordinator's messages, outside the repository |

## Summary

The card could show one thing and stand for another, through lookalike letters, reordering and padding. Those cases are fixed. One low item is open.

## Verdict

The code review's last verdict, on `bc2034aa`, was changes required, for finding 8 only. Findings 8 and 9 were fixed after it. First mate reran finding 8's example and seven other paddings on `a94f3264`; the end stayed visible in each. The reviewer has not seen that commit, and this is not a UX review.

## Findings

Severities are this index's. "Relayed" is the word the message used. The authority for all is `AGENTS.md`, Architecture to keep: show the true state.

### UXR-20261223-crew-card-1: Lookalike characters pass in a command or path

| | |
|---|---|
| Kind | Quality |
| Severity | Blocking (relayed: not stated) |
| Surface | crew-permission-in-conversation |
| Issue | An all-Cyrillic `/ԁеѵ/x` drew as `/dev/x`. Lisu, Cherokee, `maın`, `αdmin`, `ρython` and stand-ins for `/` and `\\` passed too. The list of lookalikes also made ordinary Russian, Greek, emoji and Persian noisy. |
| Correction | Every character outside ASCII in a command or path is marked, with no list, and the card says so. File content and the quoted reason name only what reorders or draws nothing. |
| Status | resolved in `27a46f41` |
| Design system gap | No |

### UXR-20261223-crew-card-2: Right-to-left names swap places in a command

| | |
|---|---|
| Kind | Quality |
| Severity | Major (relayed: not stated) |
| Surface | crew-permission-in-conversation |
| Issue | `mv אלף בית` drew the destination first. |
| Correction | Each word is set apart. |
| Status | resolved in `27a46f41` |
| Design system gap | No |

### UXR-20261223-crew-card-3: A long Write card opens with its question and path scrolled off

| | |
|---|---|
| Kind | Quality |
| Severity | Major (relayed: not stated) |
| Surface | crew-permission-in-conversation |
| Issue | The card opened on Deny and Allow once. |
| Correction | Content scrolls in its own box. |
| Status | resolved in `27a46f41` |
| Design system gap | No |

### UXR-20261223-crew-card-4: A quoted reason can reverse its words and move its closing quote

| | |
|---|---|
| Kind | Quality |
| Severity | Major (relayed: not stated) |
| Surface | crew-permission-in-conversation |
| Issue | U+202E in the reason did both. |
| Correction | The character is named and the reason is set apart. |
| Status | resolved in `27a46f41` |
| Design system gap | No |

### UXR-20261223-crew-card-5: Padding hides the end of a command with Allow once on

| | |
|---|---|
| Kind | Quality |
| Severity | Blocking (relayed: High) |
| Surface | crew-permission-in-conversation |
| Issue | `'cargo test'`, 3,000 spaces, then `'; rm -rf ~/Documents'` showed only `cargo test`. Line breaks, tabs and a padded path did the same. |
| Correction | Long runs of whitespace are counted. A command or path is never boxed. A card too tall for the window keeps Allow once off until its end has been in view. |
| Status | resolved in `bc2034aa` |
| Design system gap | No |

### UXR-20261223-crew-card-6: The question and path leave the view in a short window

| | |
|---|---|
| Kind | Quality |
| Severity | Major (relayed: Medium) |
| Surface | crew-permission-in-conversation |
| Issue | At 600 px high a long Edit scrolled them away; at 390x844 the question was clipped. |
| Correction | Content boxes shrink to the room there is. |
| Status | resolved in `bc2034aa` |
| Design system gap | No |

### UXR-20261223-crew-card-7: Blanks and joiners in file content draw as spaces or nothing

| | |
|---|---|
| Kind | Quality |
| Severity | Major (relayed: Medium) |
| Surface | crew-permission-in-conversation |
| Issue | U+00A0, U+3000 and U+2800 drew as spaces, and a joiner between Chinese characters was invisible. |
| Correction | They are named. Joiners stay only in Arabic script and emoji. |
| Status | resolved in `bc2034aa` |
| Design system gap | No |

### UXR-20261223-crew-card-8: Padding hides the end of file content with Allow once on

| | |
|---|---|
| Kind | Quality |
| Severity | Major (relayed: Medium) |
| Surface | crew-permission-in-conversation |
| Issue | `'ls'`, 3,000 spaces, then `'; rm -rf ~/Documents'` showed `ls` in a blank box. |
| Correction | Runs over 60 characters, over 16 tabs or of six or more line breaks are counted in content, Edit text and prompts. The deepest indent in this repository is 52 spaces. |
| Status | resolved in `a94f3264` |
| Design system gap | No |

### UXR-20261223-crew-card-9: A card about as tall as the window clips its question

| | |
|---|---|
| Kind | Quality |
| Severity | Minor (relayed: not stated) |
| Surface | crew-permission-in-conversation |
| Issue | Shown again, the card opened with its question above the window. Reproduced by the builder at 390x600. |
| Correction | A card taller than the window always opens at its question. |
| Status | resolved in `a94f3264` |
| Design system gap | No |

### UXR-20261223-crew-card-10: The two-Tabs item

| | |
|---|---|
| Kind | Quality |
| Severity | Minor (relayed: Low) |
| Surface | crew-permission-in-conversation |
| Issue | On a command too long for the window, pressing Tab twice jumps past its middle to the end, which turns Allow once on before the middle has been on screen. |
| Correction | None yet. Turn Allow once on only after every part has been in view, by keyboard too. |
| Status | open |
| Design system gap | No |

## Art direction within DC09

No art is affected.

## Craftsmanship checks

Not tested as DC-A rows. The relayed messages gave no results for them.

## Shared component assessment

- Reused: the crew card, its answers and its notes.
- Missing shared components: None reported.
- Bespoke where a shared one exists: None reported.

## Words and composition

- Product terminology: None reported.
- Editorial quality: "Let Architecture run this once?" stays. "Asks to write a whole file" stays, since the card isn't told whether the file exists.
- Visual composition: findings 3, 6 and 9.
- Interaction quality: findings 5 and 10.
- Editorial pass: not shown.
- First mate communication: not applicable.

## Design decisions

- Existing approved requirements applied: what is allowed, denied or unclear is unchanged.
- Proposed refinements: None.
- New decisions needing the owner's approval: None.

## Validation coverage

This is the builder's own coverage. The reviewer's was not relayed.

| Area | Checked | How | Not checked, and why |
|---|---|---|---|
| Themes | Midnight | `workspace/tools/crew-press.cjs` pictures | Fieldnotes for the new states: no picture was looked at |
| Widths | 390 and 1440, at 600 px and full height | `crew-press.cjs` | |
| Interaction states | Waiting, and Allow once off until read | `crew-press.cjs` | |
| Assembled composition and long content | Long Write, Edit and command | `crew-press.cjs` | |
| Visible copy | The two new sentences | Pictures and tests | |
| Contrast | | | The mark's contrast was not measured |
| Keyboard and focus | A content box is reached and scrolled by keyboard | `crew-press.cjs` | Finding 10 |
| Names and roles | | | Not reviewed |
| Screen reader | | | Unverified |
| Text scaling | | | Unavailable: not honoured yet |
| Reduce Motion | | | No motion added |

The packaged Electron app was not run.

## Engineering handoff

Describe finding 10, then decide it.

## Independence

The findings came from an independent review. The builder wrote this record and never saw the reviewer's own report.

## Resolution

Findings 1 to 4 are resolved in `27a46f41`, 5 to 7 in `bc2034aa`, and 8 and 9 in `a94f3264`. Finding 10 is open.
