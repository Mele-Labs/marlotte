# UX review: crew permission card, implementation

| | |
|---|---|
| Date | 2026-12-23 |
| Stage | `implementation` |
| Owning Job | The desktop/crew-line builder |
| Build | `desktop/crew-line`. Pass 1: `b2521468`. Pass 2: `27a46f41`. Pass 3: `bc2034aa`. Pass 4, an independent UX review: `e2509438`. The fixes in `a94f3264` and `fc5b7c64` have not been rechecked |
| Reviewer | An independent review, sent on by the coordinating session. This record was filed by the builder from those messages, not written by the reviewer |
| Input | The coordinator's messages, outside the repository |

## Summary

The card could show one thing and stand for another, through lookalike letters, reordering and padding. Those cases are fixed. A UX review of `e2509438` then found the card safe but hard to read; its five findings, 11 to 15, are fixed too. One low item is open.

## Verdict

The code review's last verdict, on `bc2034aa`, was changes required, for finding 8 only. Findings 8 and 9 were fixed after it. First mate reran finding 8's example and seven other paddings on `a94f3264`; the end stayed visible in each. That reviewer has not seen that commit, and that was not a UX review.

The independent UX review of `e2509438` required findings 11 to 15. They are fixed in `fc5b7c64`, which the UX reviewer has not seen. First mate compared pictures of an ordinary file and a padded command in both themes with the prescribed fixes, and read the drawing code: all request text is escaped. On that basis the change lands, with finding 10 open.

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

### UXR-20261223-crew-card-11: Spelled-out line breaks and tabs crowd an ordinary file

| | |
|---|---|
| Kind | Quality |
| Severity | Major |
| Surface | crew-permission-in-conversation |
| Issue | Every `\n` and `\t` drew as strongly as the text, and a tab took two characters, so indentation did not show. |
| Correction | Both are drawn in 55% `--on-code` over `--code`, and a tab mark is at least 4ch wide. |
| Status | resolved in `fc5b7c64` |
| Design system gap | No |

### UXR-20261223-crew-card-12: Counted blank space looks like part of the request

| | |
|---|---|
| Kind | Quality |
| Severity | Major |
| Surface | crew-permission-in-conversation |
| Issue | `\{3,000 spaces}` drew as plain text, in commands and in content, with nothing saying what it was. |
| Correction | It is marked in both, and the card adds "Long blank space is counted above." |
| Status | resolved in `fc5b7c64` |
| Design system gap | No |

### UXR-20261223-crew-card-13: Marks are faint in Fieldnotes

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | crew-permission-in-conversation |
| Issue | The underline and fill of a marked character barely showed on the dark code box. |
| Correction | The underline is 60% `--attention` mixed with `--on-code`, the fill 45%. As in the reviewer's prototype, one rule serves both themes. |
| Status | resolved in `fc5b7c64` |
| Design system gap | No |

### UXR-20261223-crew-card-14: The composer asks for an answer that is still off

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | crew-permission-in-conversation |
| Issue | While a long command's end was unread, the placeholder said "Answer the request above first". |
| Correction | It says "Read to the end of the request to answer" until the end has been in view. |
| Status | resolved in `fc5b7c64` |
| Design system gap | No |

### UXR-20261223-crew-card-15: The marked-character sentence is hard to follow

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | crew-permission-in-conversation |
| Issue | "This contains characters that can look like others, marked or spelled out above." |
| Correction | "Marked characters may not be the letters they look like." |
| Status | resolved in `fc5b7c64` |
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
| Themes | Midnight; Fieldnotes for a file, a padded command and forged marks | `workspace/tools/crew-press.cjs` pictures | Fieldnotes for the other states: no picture was looked at |
| Widths | 390 and 1440, at 600 px and full height | `crew-press.cjs` | |
| Interaction states | Waiting, and Allow once off until read | `crew-press.cjs` | |
| Assembled composition and long content | Long Write, Edit and command | `crew-press.cjs` | |
| Forged marks | Text that spells a mark, with 0 to 5 backslashes before it, and 4,000 random mixes read back to the request | `desktop/tests/crew-conversation.cjs`, `crew-press.cjs` | The UX reviewer did not test forged input |
| Copying | A copy is what the card shows, except a last line feed, which Chromium leaves off with or without marks | `crew-press.cjs` | |
| Visible copy | The new sentences and placeholder | Pictures and tests | |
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

Findings 1 to 10 came from an independent review, and 11 to 15 from a separate independent UX review of `e2509438`. The builder wrote this record and never saw either reviewer's own report.

## Resolution

Findings 1 to 4 are resolved in `27a46f41`, 5 to 7 in `bc2034aa`, 8 and 9 in `a94f3264`, and 11 to 15 in `fc5b7c64`. Finding 10 is open.
