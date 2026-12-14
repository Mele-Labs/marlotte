# UX review: Engine CLI, implementation

| | |
|---|---|
| Date | 2026-12-13 |
| Stage | implementation |
| Owning Job | Architecture Study 04-C |
| Build | `study/04c-engine` at `79895d4` |
| Reviewer | Codex subagent `terminal_review` |
| Input | Study 04-C dispatch and the final 115 lines of `../marlotte-docs/Marlotte-04C/verification.log` |

## Summary

The CLI identifies the Engine consistently and gives concrete next commands for starting it and reading a saved report. Preview help clearly identifies Armada as the source of the session ID and states the publishing consequence.

## Verdict

Approved

## Findings

None new. The rendered `--session` help satisfies proposal finding `UXR-20261213-engine-cli-1`.

## Shared component assessment

- Reused existing clap help and aligned status fields.
- Missing shared components — None.
- Bespoke controls — None.

## Words and composition

- Product terminology — Engine names the service. `job` appears as a caller value. Installed commands, socket paths and old output retain compatibility spellings.
- Editorial quality — The stopped state separates immediate startup from persistent installation. The invalid setting error names valid keys.
- Visual composition — Usage, options and examples remain distinct. Running status leads with service state and places paths and retention below it.
- Interaction quality — Save confirmation includes the report number and exact read command. Preview help identifies `--no-publish` alongside the default publication behaviour.
- Editorial pass — The implementer removed Job as an entity, qualified Armada provenance and clarified recovery while preserving literal identifiers and historical replies.

## Design decisions

- Existing requirements — Step 1 editorial restraint §§5–6 and product terminology apply. A-004 supersedes the earlier service wording in `docs/fleet/api.md:392` for new output and preserves historical records.
- Proposed refinements — None.
- New owner decisions — None.

## Validation coverage

| Area | Checked | How | Not checked, and why |
|---|---|---|---|
| Themes | No | — | Terminal controls appearance |
| Widths | Partial | Captured alignment | No narrow terminal capture |
| Interaction states | Partial | Stopped, running, send, invalid setting, preview help | No live signing or publication |
| Visible copy | Yes | Read supplied output and checked `build.rs` and `engine.rs` | Published notes inspected in source only |
| Contrast | No | — | Plain text capture |
| Keyboard and focus | No | — | No interactive controls changed |
| Names and roles | No | — | Terminal owns accessibility tree |
| Screen reader | No | — | No owner VoiceOver evidence |
| Text scaling | No | — | Terminal controls font size |
| Reduce Motion | N/A | Static text | No motion |

## Engineering handoff

Record the proposal finding as resolved against the reviewed build. No further CLI copy changes required.

## Independence

Separate Codex subagent in the same study and model family. Partial independence. Reviewed supplied output and repository sources without the implementer’s reasoning or an independent execution.

## Resolution

No new findings. UXR-20261213-engine-cli-1 verified at 79895d4.
