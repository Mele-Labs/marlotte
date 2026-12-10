# Handoff: Marlotte's first proofs

Written 9 Dec 2026 for the first Job in this repository.

## Why this repository exists

Marlotte was called "New Armada" and was built inside Mele-Labs/armada, beside Armada Classic.
Every agent working there loaded Classic's rules: its memory, its Logbook, its CLAUDE.md, skills and hooks.
A Job then wrote new-app contracts from those rules, against the new direction Nick had set with the Job "New Armada - Round 3".
Nick moved the new app here so that it starts clean.

His rule for what comes over from Classic: **only core code that is useful to Marlotte.
No rule, decision, memory ruling, Logbook lesson, contract or practice from Classic.**
Every rule here traces to the Round 3 direction docs, design's replies, or Nick's own words for Marlotte.
The Midnight visual direction supersedes Chartroom and Maritime Command.

## What is in this commit

Only what the Voyage row interchange proof needs, copied from Mele-Labs/armada `main` at 1f948c10b2:

| Here | Copied from `crates/armada-mac/` | Changed |
|---|---|---|
| `crates/marlotte/src/labels.rs` | `src/labels.rs` | Its calls into Classic's `web` module (embedded web pages) are cut |
| `crates/marlotte/src/voyage_row_fixture.rs` | `src/voyage_row_fixture.rs` | First doc line, which named Classic's parity walk |
| `crates/marlotte/src/interchange_fixture.rs` | `src/interchange_fixture.rs` | `ipc::decode` replaced by `serde_json`, so no Classic crate is linked |
| `crates/marlotte/design/fixtures/voyage-row/` | `design/fixtures/voyage-row/` | Nothing |
| `Cargo.lock` | `Cargo.lock` | Nothing: still Classic's full lockfile |

`Cargo.toml`, `build.rs` (the two fixture fonts only), `src/lib.rs` and `.github/workflows/ci.yml` are new.

It has been compiled only by CI: the Job that seeded it could not build outside Classic's slots.
CI (`macos-15`, `cargo build --tests` then `cargo test`) runs on every push and pull request, and the seed merged once `ci` passed.
Its one test is `voyage_row_interchange_round_trip`, which needs `python3` for `exchange.py`.
Commit the pruned `Cargo.lock` your first local build writes.

Not here yet: a README, a CLAUDE.md. The licence is MIT or Apache-2.0, at the user's option.

## The direction and contracts

`docs/DIRECTION.md` and the five contracts in `docs/contracts/` came over from the Job "New Armada - Round 3"
in pull request 2. Read them before writing any rule of your own; they are the source of truth for the direction.
They keep Fleet, Voyage, Skiff, Sitting and First mate as product terms.

`docs/DECISIONS.md` holds Nick's earlier decisions for the new app (6 to 9 Dec), as he reviewed them for Marlotte on 10 Dec.
Read it with the direction; where the two disagree, Round 3's docs win.

Round 3's longer documents are readable in Mele-Labs/armada at the tag `armada-mac-v3-final`
(`crates/armada-mac/{PRODUCT-PLAN,FOUNDATIONS,WORKING-MODEL,TERMINOLOGY,VOYAGE-DISCOVERY-HANDOFF}.md`).
These are Round 3's documents, not Classic rules.

Design's reply of 9 Dec 2026, verbatim:
https://github.com/Mele-Labs/armada/blob/main/crates/armada-mac/design/engineering-handoff-v3/design-reply-2026-12-09.md
The runtime-theme contract with design's rulings is `docs/contracts/runtime-themes.md`;
its section "Minimum proof before finalizing shared components" is the proof's spec.

## The work design asked for

Design asked for the minimum runtime theme and plugin-host proofs, extending the component interchange contract, and for a native Design Lab as the primary component acceptance environment.
Visual fidelity is judged against the expressive Midnight references, not just function and token use.
Design supplies the Stitch references and production artwork as separate versioned inputs; none is in this repository yet.

Nick approved this plan in the Classic Job before the move. Each task is worded as he approved it.

**Runtime theme proof**
1. Bring the interchange checker and design fixtures over from the archive.
2. Resolver that publishes a numbered theme snapshot.
3. Load appearance, crew and illustration packs from local manifests, refusing bad ones.
4. Midnight plus a second crew pack mixed, with the crew fallback chain.
5. Switch in two windows, keeping focus, draft, scroll and block identity.
6. Voyage row exports the same interchange JSON before and after a switch.

**Plugin host proof**
1. Plugin-registered component kind drawn by the host.
2. Bounded custom view with host-owned drag gutter, resize, focus and labels.
3. Disable and fail a plugin, keeping block identity, place, size, config and evidence.
4. Shared unavailable, offline, repair, loading and error states.

**Design Lab**
1. A Design Lab shell. The archive has no separate gallery; its nearest pieces are `onboarding/foundation_pages.rs` and `onboarding/visual_probe.rs`, both inside the 3,255-line onboarding flow.
2. Pick a component, its state, theme, width and Reduce Motion.
3. Show the reference image beside the native component.
4. Bring the visual-check comparator over and run it from the Design Lab.
5. Independent visual and interaction reviews.

## Code worth reading in the archive

In Mele-Labs/armada, `git show armada-mac-v3-final:<path>`. Take code, never the rules or comments that cite Classic.

| Path | What it is | Watch for |
|---|---|---|
| `crates/armada-mac/design/fixtures/interchange/check.py` | The version-1 component spec checker | Its token vocabulary is Classic's `packages/tokens/tokens.json` plus Chartroom's `home/maritime-home.css`. Replace it with the names Marlotte's theme registry defines. |
| `crates/armada-mac/src/onboarding/preview_theme.rs` | An earlier theme preview | Built for Chartroom |
| `crates/armada-mac/ui/src/tokens.rs` | Token loading | Reads Classic's token files |
| `crates/armada-mac/design/fixtures/visual-check/{capture.cjs,check.py,audit.py}` | Screenshot comparator | |
| `crates/armada-mac/src/voyage_row_fixture.rs` | A later Voyage row than the one copied here (15 lines differ) | Compare before the theme proof changes the row |

## Open for Nick

Nothing. The licence is settled: MIT or Apache-2.0 (`LICENSE-MIT`, `LICENSE-APACHE`).
