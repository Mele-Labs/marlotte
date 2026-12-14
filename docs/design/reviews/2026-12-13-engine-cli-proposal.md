# UX review of Engine CLI, proposal

| Field | Value |
|---|---|
| Date | 2026-12-13 |
| Stage | Proposal |
| Owning Job | Architecture Study 04-C |
| Build | `study/04c-engine` at `51bf79b` |
| Reviewer | Codex UX subagent |
| Input | Dispatch text for Engine status, reports, preview offers, callers and settings errors |

## Summary

The proposed commands use familiar product terms and preserve old invocations. The report receipt gives the number and a direct way to read it. Preview provenance needs one qualifier.

## Verdict

Approved with nonblocking refinements

## Findings

### UXR-20261213-engine-cli-1 — Identify the preview’s source

| Field | Value |
|---|---|
| Kind | Compliance |
| Severity | Minor |
| Surface | `build offer` help and details |
| Issue | “Source session” omits the source system. |
| Evidence | Proposal label and “Source session ID” help. `crates/marlotte-cli/src/build.rs` reads `armada/session-<id>` by default. |
| Authority | Step 1, `product-terminology.md`, The four layers, and A-004 |
| User impact | A person could mistake the identifier for a Marlotte execution session. |
| Correction | Use “Armada session” in provenance details. Use “Armada session ID. Defaults to the ID in the branch name armada/session-<id>.” in help. |
| Acceptance criteria | The help and details identify Armada explicitly. Routine progress describes the build. `--session` remains the primary flag. |
| Design system gap | No prior matching finding |

## Shared component assessment

Existing terminal commands and fields suffice. No native component applies or is missing.

## Words and composition

- **Product terminology** — Engine and agent fit. See UXR-20261213-engine-cli-1 for preview provenance.
- **Editorial quality** — The single receipt gives an actionable read command. Keep the valid keys in the public unknown-setting response per §17. The short form matches the internal path.
- **Visual composition** — Short fields keep technical details scannable. No added ornament.
- **Interaction quality** — Hidden aliases preserve established invocations. Runtime outcomes remain unverified.
- **Editorial pass** — The implementer removed Job as a product entity, shortened titles and confined raw legacy values to details.

## Design decisions

Apply A-004, the glossary and editorial §§6–7, 17–19. A-004 supersedes the older instruction to retain Fleet in engineering. No new decision or owner ruling needed.

## Validation coverage

| Area | Checked | How | Not checked, and why |
|---|---|---|---|
| Themes | No | — | Terminal controls appearance |
| Widths | No | — | Proposal has no wrapping evidence |
| Interaction states | Partial | Read proposed success and error text | Runtime pending |
| Visible copy | Yes | Read all supplied text | Full command output pending |
| Contrast | No | — | Terminal dependent |
| Keyboard and focus | No | — | No native controls |
| Names and roles | Partial | Read labels | No native role changes |
| Screen reader | No | — | VoiceOver unverified |
| Text scaling | No | — | App scaling unavailable, terminal dependent |
| Reduce Motion | No | — | No motion |

## Engineering handoff

Qualify provenance, retain actionable errors and verify canonical help, aliases, confirmed receipts and failure output with disposable data. Send terminal transcripts for implementation review.

## Independence

Separate Codex subagent, same model family and task, with the review input and repository sources. Partial independence. No implementation edits or runtime tests.

## Resolution

Resolved in 52ea32e. The implementation reviewer verified the Armada label and help at 79895d4.
