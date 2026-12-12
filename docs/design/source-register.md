# Design source register

Which design sources the canonical UX integration rests on, where each one is, and what is still missing. It reconciles the package's `inventory/source-inventory.csv`, `inventory/archive-transfer-register.csv` and `inventory/MISSING.md` against this repository and the owner's local archives, checked on 12 Dec 2026.

Evidence only. Authority is in [authority.md](authority.md). Archives stay outside the repository; this page records their hashes so a copy can be checked. Local locations are written from the home folder (`~/`).

| | |
|---|---|
| Package | *Marlotte Canonical UX Integration v1.0*, sha256 `c45e7d480a8882ed5eec45c002dee8030ab1a796ff388ad90c846c0374fd45a1` |
| Package manifest | 82 rows in `MANIFEST.csv`. 70 name files inside the package: 69 match by size and sha256, and `START_HERE.md` does not. It is 2,763 bytes; the manifest records 2,412 bytes and sha256 `c6046c1d…5288`. Its content was read and used; the mismatch is UX's to explain. The other 12 rows name archives held outside the package, each found locally with the expected hash |
| How each source was checked | sha256 of every candidate file under `~/Downloads` and `~/Development`, compared with the package inventory |

## Classes

| Class | Meaning here |
|---|---|
| Installed | Its text is in this repository, with a header naming its source hash |
| Cited | This repository names it with its hash, and the archive is held outside |
| Held | The owner holds a copy with the expected hash; this repository did not cite it before |
| Derivative | Made from other sources: a consolidation, reconstruction or reading copy. Never a recovered original |
| Unavailable | No copy found anywhere checked. Never reconstructed |

## Sources in the package inventory

All 24 were found with the expected size and hash. None is committed to this repository as an archive. The transfer register's ten rows all say "existing source; retain separately", and they are kept that way.

| Source | Package class | Here | sha256 | Held at |
|---|---|---|---|---|
| `stitch_armada_midnight_design_system(11).zip` | Original export | Cited, as (10) | `cc679e3e…11b9` | `~/Downloads/` |
| `armada-design-contract-r03.zip` | Original export | Held | `486a5bec…4c2a` | `~/Downloads/` |
| `armada-stitch-assets-r03.zip` | Original export | Held | `5f5d1560…99fa` | `~/Downloads/` |
| `marlotte-design-addendum.zip` | Original export | Cited | `d95d3ee1…45cd` | `~/Downloads/` |
| `marlotte-brand-v2.zip` | Original export | Held | `9fe4d91a…c2c7` | `~/Development/marlotte-readiness-archive-v1.0/` |
| `marlotte-expedition-crew-v1.zip` | Original export | Cited | `102b296c…be39` | `~/Downloads/` |
| `marlotte-voyage-illustrations.zip` | Original export | Cited | `754ea2eb…e857` | `~/Downloads/` |
| `marlotte-motion-v1.4.zip` | Original export | Cited, by short hash | `b9394b92…57e9` | `~/Downloads/` |
| `marlotte-quiz-v1.0.zip` | Reconstructed study | Held, derivative | `5b5c493b…5c5c` | `~/Downloads/` |
| `marlotte-planning-v1.zip` | Reconstructed study | Held, derivative | `0740e03c…0392` | `~/Downloads/` |
| `marlotte-first-mate-v1.zip` | Reconstructed study | Held, derivative | `f6ba977d…9f2e` | Inside the joint baseline supplement |
| `marlotte-ux-adversarial-review-v1.zip` | Historical evidence | Held | `7c172406…1a70` | `~/Downloads/` |
| `marlotte-ux-reconciliation-v1.zip` | Historical evidence | Held, derivative | `e1ce7eb3…30c1` | Inside the joint baseline supplement |
| `Marlotte_UX_ARCH01_Reconciliation_v0.1(1).md` | Historical evidence | Cited | `b80b4c34…b6aa` | `~/Downloads/` |
| `design-lead-handoff-35beb61.zip` | Historical evidence | Held | `bf416aac…aaa1` | `~/Development/armada-design-reference/` |
| `engineering-design-v3-bef0a31.zip` | Historical evidence | Held | `c2821b87…dbe0` | `~/Development/armada-design-reference/` |
| `00_crew_identity_motion_atmosphere_sheet.html` | Historical evidence | Held | `48ffe0dc…200e` | `~/Downloads/` |
| `armada-handoff.md` | Historical evidence | Held | `9866f806…23de` | `~/Development/marlotte-readiness-archive-v1.0/` |
| `armada.html` | Historical evidence | Held | `c629f53f…e278` | `~/Development/marlotte-readiness-archive-v1.0/` |
| `Marlotte_Joint_Baseline_v1.0_UX_Supplement1.zip` | Consolidated derivative | Cited, partly installed in [joint-baseline/](joint-baseline/) | `ca8b6e5a…60b0` | `~/Downloads/` |
| `Marlotte-Design-Craftsmanship-v1.zip` | New specification | Installed in [craftsmanship/](craftsmanship/ADDENDUM.md) through the package's reading copy | `f08fc01f…7216` | `~/Downloads/` |
| `marlotte-prototype(1).zip` | Reference evidence | Held as `marlotte-prototype.zip` | `ce5e08a1…cd65` | `~/Development/` |
| `marlotte-ship-study-handoff.zip` | Reference evidence | Held; its reports are installed in [reviews/prototypes/ship-study/](reviews/prototypes/ship-study/report.md) | `599a470c…725e` | `~/Development/` |
| `Marlotte-README-Kit-v0.2.zip` | Documentation derivative | Installed in part: [docs/assets/readme/](../assets/readme/MANIFEST.md) | `667c9172…8d89` | `~/Downloads/` |

### Notes on the table

- **Stitch export (10) and (11).** [reference-index.md](reference-index.md) cites `stitch_armada_midnight_design_system (10).zip`, sha256 `27d2b04e…190a`. The package names (11), sha256 `cc679e3e…11b9`. Both hold the same 120 entries with the same names and CRC-32 values; only the archive's own metadata differs. Same frozen content, so the reference index stands unchanged.
- **Durable copies not in the tree.** [reference-index.md](reference-index.md) and [authority.md](authority.md) name durable copies under `crates/marlotte/design/reference/`. Current main tracks no file there. That gap predates this integration and is listed under Residual issues in [canonical-ux-integration.md](canonical-ux-integration.md#remaining-conflicts-and-limitations).
- **Reconstructed studies.** The quiz, planning and First mate packages are reconstructions. They stand in for interactive originals that are unavailable (below), and they are not those originals.

## Prototype review archives

`MISSING.md` lists two archives as unavailable. Both are held locally and complete.

| Archive | sha256 | Held at | Contents | Here |
|---|---|---|---|---|
| `marlotte-craftsmanship-review.zip`, Voyage prototype review | `e553d26e93ce36e8a0fca6dc01aa1247ea349cdaed80bdfe00d62f53dc157db7` | `~/Development/` | 227 ZIP entries: 211 files and 16 folders. The "227 files" in `MISSING.md` counts the folders too | Brief, report and README of all four rounds in [reviews/prototypes/voyage/](reviews/prototypes/voyage/review.md) |
| `marlotte-ship-study-review.zip`, Ship study review | `89eab48db77fd9ac4a9f55feae12a580c71e2af75010c8ea8e3363d2289ff7f5` | `~/Development/` | 846 ZIP entries: 837 files and 9 folders. Six rounds with briefs, reports, renders at 2x, scripts and logs | Every brief and report, the review README and the dispositions in [reviews/prototypes/ship-study/](reviews/prototypes/ship-study/review.md) |

The Ship reports and dispositions in the package are byte-identical to the archive's. Renders, screenshots, logs, validation scripts, `node_modules` and build output stay in the archives.

Other copies found, not used:

| File | sha256 | Why not used |
|---|---|---|
| `~/Development/marlotte-ship-study.zip` | `552941bff1f90bd7ec1614412ed8966d744ac759972d130a4d67e6cfbf0d1438` | The Ship prototype's source, not review evidence |
| `~/Downloads/Marlotte-Ship-Study.zip` | `58f3e2aba8a9598d7edcfe518d6c6895bbbac1ec25cf0c1dff256e17ab785863` | An earlier copy of the prototype source |

## Unavailable originals

Found nowhere checked. Each is named as the package names it; none has an established filename or hash. Nothing here is reconstructed.

| Missing | What stands in for it |
|---|---|
| The inline living-thread studies | Their summary in the joint baseline |
| The standalone ARCH–UX03 exchange | Its summary in the joint baseline |
| Quiz studies Q01 to Q07, as interactive originals | `marlotte-quiz-v1.0.zip`, reconstructed |
| Planning studies V01 to V09, as interactive originals | `marlotte-planning-v1.zip`, reconstructed |
| First mate studies F01 to F08, R01 and F07B, as interactive originals | `marlotte-first-mate-v1.zip`, reconstructed |
| The full canonical ADRs, and the DOM and DT originals that UC21 refers to | [docs/architecture/decisions.md](../architecture/decisions.md) records ADR statuses; the originals are not reconstructed |
| R03 component sheets for alert, badge, button, card, dropdown-menu, input-field, list, tabs, typography and action-card | The foundational primitives sheet and the design addendum's mapping. The alert sheet survives in part |
| Architecture 02's original response, and the F06 and F07B studies | Summarized in the frozen dossier, not claimed verbatim |
| The WE-K01 to WE-K06 shared knowledge refinements | Nothing. See below |

## Outstanding items

The owner can close rows 1 to 3, and UX row 4. Until then, each stays unavailable, and nothing is drafted in its place.

| # | Needed | Expected name and hash | Unblocks |
|---|---|---|---|
| 1 | The interactive originals of quiz Q01–Q07, planning V01–V09 and First mate F01–F08, R01 and F07B, if they still exist as files | Unknown; the package says no filename was established | Replacing the reconstructions as evidence |
| 2 | The ten R03 component sheets above | Unknown; the freeze advertises paths its export does not contain | Tier-1 coverage of those components |
| 3 | The living-thread studies and the ARCH–UX03 exchange, if they were ever exported | Unknown | Evidence behind the joint baseline's summary |
| 4 | UX's disposition of `START_HERE.md`'s difference from its manifest row | `START_HERE.md`, 2,412 bytes, sha256 `c6046c1df6480a512d523c0e3d56d4510d534cf3a54fc5c5907bf3a260295288` | A clean package manifest |

Architecture's to recover or reconcile, not the owner's:

| Item | Status |
|---|---|
| The full ADR, DOM and DT originals | [decisions.md](../architecture/decisions.md) holds their statuses, and this integration changes none of them |
| WE-K01 to WE-K06 | No file in the package, the joint baseline, A-003 or P03.3 defines them. Architecture owns their reconciliation (12 Dec 2026). Until then they stay unavailable, and nothing is drafted in their place |

## Outstanding documentation

| Deliverable | Status |
|---|---|
| The Product Evolution Register | Neither the package nor this repository holds it. Tracked as a separate documentation deliverable, as Architecture directed on 12 Dec 2026, outside this integration |
