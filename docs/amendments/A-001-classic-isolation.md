# A-001: Agents Marlotte starts inherit nothing from Armada Classic

| Field | Value |
|---|---|
| Status | Accepted |
| Authorized | Owner, repository foundation installation authorization, 12 Dec 2026, §4 (coexistence direction M1) |
| Closes | - |
| Changes | docs/contracts/agents.md |

## Change

The requirement is accepted:

An agent session that Marlotte starts or manages does not implicitly inherit Armada Classic's session ownership, injected instructions, tools or credentials. It gets only what Marlotte gives it explicitly. Armada Classic keeps running beside Marlotte as it is.

The mechanisms below are proposed and not validated. None of them is a security boundary: both products run as the same macOS user and can read the same files. Don't describe them as enforcement until evidence shows what each one does.

| Harness | Candidate mechanism | Meant to | Status |
|---|---|---|---|
| Any | `ARMADA_DRONE=1` in the session's environment | Make Armada's plugin treat the session as no Job of its own, so it files no Job report and claims no ownership | Proposed. Seen: no Job id in the prompt, but Armada's skills still offered. Fleet's side not checked |
| Claude | `--setting-sources project,local` | Skip the user's settings, where Armada's plugin and its hooks are enabled | Proposed. Seen, with the row below and without `ARMADA_DRONE`: no Armada skills, Job id or tools, and the charter still loads. The user's own `~/.claude/CLAUDE.md` still loads |
| Claude | `--strict-mcp-config --mcp-config <Marlotte's own>` | Give the session only the MCP servers Marlotte names | Proposed. Seen: no MCP tools offered |
| Codex | `CODEX_HOME=<Marlotte's data folder>/codex` with `--strict-config` | Keep Codex's configuration separate from the user's own | Proposed. Seen: the charter loads from the root, a crate and `docs/`, with no Armada content |

"Seen" is one check on one Mac, 12 Dec 2026, with Claude Code 2.1.346 and Codex 0.174.0. Each harness sent its first request to a local server that refused it, so no model ran and nothing was paid for. The check shows what the prompt carried. It does not show what the process could read or run, so none of these mechanisms is validated as isolation.

No launcher exists, and none is authorized by this amendment. The change that builds one tests the environment and arguments it hands each session, and shows evidence for each mechanism before calling it validated. A mechanism that turns out not to hold is replaced through a new amendment.

This amendment does not disable Armada Classic, change its configuration, stop its services or touch the sessions it manages. Any credential a Marlotte session needs is granted by its own authorization.

## Why

The owner's coexistence direction M1 of 12 Dec 2026. On a Mac that runs Armada Classic, its plugin adds instructions, hooks, MCP tools and a Job identity to every Claude session the user starts. A session Marlotte manages that picked these up would report to Classic and follow its gates instead of Marlotte's.

## Compatibility and migration

Nothing changes today. Marlotte starts no agents yet. Existing Classic sessions and their data are untouched.
