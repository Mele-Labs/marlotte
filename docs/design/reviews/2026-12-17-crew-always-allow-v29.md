# UX review: Crew permission "Always allow" (ledger v29), proposal

| | |
|---|---|
| Date | 2026-12-17 |
| Stage | `proposal` |
| Owning Job | UX Principal, on `design/crew-conversation-v29` |
| Build | Branch `design/crew-conversation-v29` at df85af1, plus the uncommitted changes to `docs/design/components.md`, `design-ledger.md`, `design-ledger.json`, `desktop-composition.md`, the changed `v29-*-ask`, `-allowed`, `-quit`, `-quitask` renders and the untracked `v29-*-scope`, `v29-midnight-1440-always.png`, `v29-midnight-1440-always-rules.png` |
| Reviewer | `ux-reviewer` subagent |
| Input | The dispatch message. It names the owner's request (Always allow, with a choice of what it covers), the v29 rules, `crew-permission-in-conversation`, the `action-card` (authority) row, the mock `.marlotte/crew/evidence/crew-enrollment/mock/crew.html` and `crew.css`, and the renders above |

## Summary

The design answers the owner's request: Always allow is never one click, the narrowest choice is selected first, and the What and For pair is quick to read in both themes. But the editable prefix can grant something as broad as every command, which the entry itself says no choice may do. The mock's prefix field also doesn't select its own radio, so what you type isn't what you get. And where the host keeps the rule is unsettled against a host plan that still says "No always-allow" and "a local settings file can't loosen anything". The direction is right. It needs these fixes before the owner approves it.

## Verdict

Changes required

## Findings

The IDs follow the template's `UXR-YYYYMMDD-SURFACE-N` form, as `findings.md` does. Blocking first.

| # | Severity | Kind | Issue | Evidence | Fix |
|---|---|---|---|---|---|
| UXR-20261217-crew-always-1 | Blocking | Compliance (the entry's own rule: "There is no choice that covers every command"; charter: authority is scoped) | The prefix is free text, checked only with `startsWith` on characters. For this request it accepts `c`, `car`, `cargo` and `cargo te`. `cargo` alone covers `cargo run`, `cargo install` and build scripts, which is arbitrary code. When a request starts with a shell, interpreter or launcher (`bash`, `sh -c`, `python`, `node`, `env`, `sudo`, `xargs`, `npx`), the first word covers every command. Character prefixes also may not match how Claude Code's prefix rules match words, so the card could promise one scope while the host writes another | Playwright on `crew.html?s=ask&p=scope`: `"c"`, `"cargo"` and `"cargo te"` leave Always allow enabled; `crew.html` permCard `oninput` | Make the prefix a choice of whole words, not free text: offer the word boundaries of the requested command (`cargo test`, `cargo test -p`, `cargo test -p marlotte-engine-api`), and never fewer than two words. When the first word is a shell, interpreter or launcher, offer only "This command only". The host keeps that list. The words the card shows must be exactly the rule the host writes, in Claude Code's matcher terms. Apply the same idea to files (a folder no wider than the request's own folder, and never the worktree root) and fetches (one host, never a wildcard domain) |
| UXR-20261217-crew-always-2 | Blocking | Evidence and Compliance (charter: claim nothing the host doesn't enforce; v29 rule 5) | The entry says the host "adds the rule to that role's Claude Code permission rules" but doesn't say where. The host plan says "Every permission is an action card: Allow once / Deny. No always-allow" (d3-plan, Boundaries). H6 requires that "a local settings file can't loosen anything" and that the host-owned `--settings` file lives outside the worktree "so the role can't edit it". If the rule goes into the worktree's local settings, the role can write allow rules for itself. The Allowed list then can't be complete, and the H6 isolation proof fails. Whether a rule written mid-session takes effect in the running session, and whether Remove does, is unproven (the plan marks the control channel `[unk]`). So "Applies from now on, without asking" and "the next matching request asks again" aren't known to be true yet | `docs/design/design-ledger.md` `crew-permission-in-conversation`; `.marlotte/crew/briefs/d3-plan.md` lines 17, 235–236 | Name the store in the entry: the host-owned settings outside the worktree, which the role can't edit. Ask Architecture to amend the plan's "No always-allow" line and H6 under the owner's request, and to add to A0: a rule takes effect in the running session and after resume, Remove takes effect in the running session, and a rule the role writes in its worktree allows nothing. Until A0 shows this, the card and the note claim only what is proven |
| UXR-20261217-crew-always-3 | Major | Quality (interaction; truthful state) | Clicking or typing in the prefix field leaves "This command only" selected. A person edits the prefix, presses Always allow and gets a different rule from the one they shaped. The opposite also happens: an invalid prefix disables Always allow even while "This command only" is selected | Playwright: after clicking `.pfx` and typing, the radios read `[true, false]`; with `cargo build` typed and "This command only" checked, Always allow is disabled | Focusing or changing the prefix selects "Commands that start with". Check the prefix only while that choice is selected. With the word choice from finding 1 this becomes one control: the choice is the prefix |
| UXR-20261217-crew-always-4 | Major | Quality (truthful scope; v29 rule 5) | "All the crew" reads as every role, now and later. The entry writes the rule "to each hosted role's" rules, so a role that isn't running, or starts later, or starts in a new worktree, doesn't get it. A file rule for All the crew points at Architecture's worktree, which means nothing in another role's worktree. Nothing says whether Remove on one role's page removes the rule for everyone | Ledger entry; `v29-midnight-1440-scope.png`; the Allowed row shows only "Architecture" | Either keep one crew-wide rule set that every role's session loads at start and resume (then "All the crew" is true), or rename the choice to what it does. Hide For for file rules, or state the path relative to each role's worktree. In the Allowed list, a crew-wide rule reads "All the crew", appears on every role's page, and Remove there removes it everywhere |
| UXR-20261217-crew-always-5 | Major | Quality (operational feedback, D) | Always allow has no failure state and no in-flight state of its own. If the host can't write the rule, nothing says whether the request ran once or not at all. While it saves, the card shows the Allow once row, "Deny" and "Allowing…", so the scope the person chose disappears. There's no "sent, waiting" step, though the entry says the request "runs as for Allow once". The outcome is specified only for a prefix; "This command only" has no outcome copy | Playwright after Always allow: card reads "Deny \| Allowing…"; `crew.html` `sending` state | Keep the scope view while saving, with its controls disabled and "Always allow" reading "Allowing…". Add: "Allowed once at 11:35. The rule wasn't saved." with Try again; the sent and waiting line as for Allow once; and "Always allowed at 11:35: `cargo test -p marlotte-engine-api`, for Architecture" for the exact command |
| UXR-20261217-crew-always-6 | Minor | Quality (interaction; accessibility) | When the prefix is invalid, Always allow just goes dim. Nothing says why, and the field shows no invalid state. The muted consequence line isn't tied to the Always allow button, so a screen reader user gets the button without "from now on, without asking" | Render of an invalid prefix (`x`): only the dim button; `.pcn` has no id or `aria-describedby` | With word choices (finding 1) there is no invalid prefix. If free text stays, add a muted line under the field, "Must start the requested command", with `aria-invalid` and `aria-describedby`. Tie the consequence line to the Always allow button with `aria-describedby` |
| UXR-20261217-crew-always-7 | Minor | Compliance (DC03: substantive text wraps cleanly) | The Always allowed outcome line is a flex row, so the inline code becomes its own column. At 1440 it reads "start with `cargo test` , for Architecture" with a stray gap before the comma. At 390 the line breaks into three columns, with the code wrapped by itself in the middle | `v29-midnight-1440-always.png`; my 390 render of `?s=ask&p=always&i=1` | Lay out the outcome text as inline text after the glyph, so the code flows within the sentence and wraps with it |
| UXR-20261217-crew-always-8 | Minor | Quality (truthful history) | After Remove this rule, the card reads "Allowed once at 11:35". That rewrites what happened: the request ran under a standing rule, and the rule may have allowed other commands since. Remove has no in-flight or failure state | Playwright: after Remove, `.pco` reads "Allowed once at 11:35" | Keep the record and add the change: "Always allowed at 11:35 · removed at 11:52". Add "Removing…" and "Couldn't remove the rule" with Try again |
| UXR-20261217-crew-always-9 | Minor | Quality (disclosure; recovery) | A rule is listed only inside each role's "Hosted on this Mac" disclosure, which is closed by default. Its line says nothing about rules existing, so a standing grant is hard to find once the card has scrolled away. "since 11:35" loses its meaning the next day | `v29-midnight-1440-ask.png` (closed line), `v29-midnight-1440-always-rules.png` | When a role has rules, add the count to the source line ("Hosted on this Mac · Architecture since 09:12 · 1 rule"). Give the date when it isn't today ("since 16 Dec"). A crew-wide list of rules is a later refinement, not needed for this slice |
| UXR-20261217-crew-always-10 | Minor | Compliance (DC03, DC-A05 at the 360 minimum) | At 360 the three equal answers don't fit: "Always allow…" runs into the card's padding and out to its right edge | My 360 render of `?s=ask` | Below the width where the three labels fit, stack the answers full width or wrap them to two rows, still at equal weight and in the same order |
| UXR-20261217-crew-always-11 | Suggestion | Quality (editorial) | "Applies from now on, without asking. You can remove it under Hosted on this Mac." "You can" adds nothing | `v29-midnight-1440-scope.png` | "Applies from now on, without asking. Remove it under Hosted on this Mac." |

## Art direction within DC09

No significant artwork is affected. The change is inside the permission card; the rail portrait and initials are as in the v29 review.

| Contract | Result and evidence | Consequence | Correction and retest |
|---|---|---|---|
| AD01 Illustration language | Not tested: no artwork changed | None | None |
| AD02 Environmental artwork | Not tested: no artwork changed | None | None |
| AD03 Lighting and color | Not tested: no artwork changed | None | None |
| AD04 Character consistency | Not tested: no artwork changed | None | None |
| AD05 Brand composition | Not tested: no artwork changed | None | None |
| AD06 Visual hierarchy | Not tested: no artwork changed | None | None |
| AD07 Collection coherence | Not tested: no artwork changed | None | None |
| AD08 Customization independence | Not tested: no artwork changed | None | None |

## Craftsmanship checks

Proposal stage. Judged on headless Chromium renders of the mock and the committed `v29-*` references, not on native Design Lab output.

| ID | Result | Screenshot | Viewport | Theme | Component | Finding | Correction |
|---|---|---|---|---|---|---|---|
| DC-A01 | Pass | `v29-midnight-1440-scope.png` | 1440 | Midnight | Scope legends, labels | Sentence case throughout; mono only for the command and prefix | None |
| DC-A02 | Not tested | None | None | None | Navigation | Not changed | None |
| DC-A03 | Pass | `v29-midnight-1440-always.png` | 1440 | Midnight | Rail row and header | Waiting on you while the scope is open, Working after; rail, header and card agree | None |
| DC-A04 | Not tested | None | None | None | Prototype questions | Not this surface | None |
| DC-A05 | Fail | My 360 and 390 renders | 360, 390 | Midnight | Answers row, outcome line | "Always allow…" overruns the card at 360; the outcome line breaks into columns at 390 | UXR-20261217-crew-always-7, -10 |
| DC-A06 | Pass | `-scope.png` both themes | 1440, 1024 | Both | Card in thread | The scope stays inside the card, with no new container or eyebrow; the request stays in view | None |
| DC-A07 | Not tested | None | None | None | Workspace | Not this surface | None |
| DC-A08 | Not tested | None | None | None | Consultation | Not this surface | None |
| DC-A09 | Fail | `-always-rules.png` | 1440 | Midnight | Card and Allowed list | Card and list agree, but after Remove the card no longer says a rule existed | UXR-20261217-crew-always-8 |
| DC-A10 | Pass with findings | My renders and Playwright key presses | 1440 | Both | Keyboard and focus | Always allow… focuses the checked first radio, with a visible ring; arrows move within a group; Escape from a radio or the field and Back both return to Always allow…; focus lands on the outcome line. The prefix does not select its radio | UXR-20261217-crew-always-3 |
| DC-A11 | Not tested | None | None | None | Running app | Proposal; nothing built | None |

## Shared component assessment

- Reused: `action-card` (authority), `btn`, the source disclosure's `dl`, the status glyphs.
- Missing shared components: Marlotte has no registered radio group. `segmented-control` is the nearest, but it fits a value picker, not a consequential choice with an inline field. A native radio group for the build is reasonable; register it when built.
- Bespoke where a shared one exists: None.

## Words and composition

- Product terminology: Marlotte's words. Crew, role names, Hosted on this Mac. No Job or Fleet leakage. "Rule" is plain and right. "All the crew" is clear but overclaims (finding 4).
- Editorial quality: Short and to the point. "Always allow…" with its ellipsis follows the Mac convention for a choice that asks more, and "Always allow" commits. The consequence is stated once. One redundant "You can" (finding 11). The outcome line names what and for whom, as it should.
- Visual composition: The three answers are equal in weight, size and fill, in both themes. What and For sit on a quiet legend column at 1440 and 1024 and stack cleanly at 390. Back and Always allow are equal in weight; that's right for a deliberate grant. Defects are at 360 and in the outcome line (findings 7, 10).
- Interaction quality: The narrowest choices are selected first, and a single click never grants a standing rule. The defects are the prefix not selecting its radio, the free-text breadth, and the missing failure, in-flight and removal states (findings 1, 3, 5, 8).
- Editorial pass: the input shows none.
- First mate communication: not applicable. First mate doesn't speak on this surface.

## Design decisions

- Existing approved requirements applied: charter (true state; authority scoped); v29 rule 5 (no claim beyond what the host enforces); DP-6 equal weight with no default; DC03.
- Proposed refinements (not approved until the owner says so): whole-word prefix choices and an excluded-launcher list (finding 1); one crew-wide rule set (finding 4); a rule count on the source line (finding 9).
- New decisions needing the owner's approval: None of my own. The owner's request settles the scope. The conflict with `.marlotte/crew/briefs/d3-plan.md` ("No always-allow", H6 local-settings isolation) is Architecture's to amend under that request (finding 2). The host contract changes, so it isn't routine wording.

## Validation coverage

| Area | Checked | How | Not checked, and why |
|---|---|---|---|
| Themes | Yes | Midnight and Fieldnotes at 1440 and 390 | None |
| Widths | Yes | 1440, 1024, 768, 390, 360 | Native widths: nothing built |
| Interaction states | Yes | asked, scope, sending-after-always, always, always with the list open, after Remove, invalid prefix | Failure states: none exist to render (finding 5) |
| Assembled composition and long content | Partly | The card in the full thread, with the rail and composer | A long command with the scope open; prior review's long-command render covers the code block only |
| Visible copy | Yes | Every string in the card, the note, the outcome and the Allowed row | None |
| Contrast | Partly | By eye on renders, both themes | Not measured; the mock isn't the registry |
| Keyboard and focus | Yes | Playwright: Tab order, arrows, Escape, Back, focus after commit and Remove | Native focus: nothing built |
| Names and roles | Partly | DOM: radios named by labels, field "Command start", fieldset legends | Consequence line not described to the button (finding 6) |
| Screen reader | No | | Unverified unless the owner checked it with VoiceOver |
| Text scaling | No | | Unavailable: not honoured yet |
| Reduce Motion | No | | Only the spinner moves; not exercised |

## Engineering handoff

1. Replace the free-text prefix with whole-word choices, at least two words, and only "This command only" for shells, interpreters and launchers. Do the same for files and fetches (finding 1). This also settles findings 3 and 6.
2. Name the rule store in the entry: host-owned, outside the worktree. Ask Architecture to amend d3-plan's "No always-allow" and H6, and to add the A0 checks in finding 2.
3. Settle what "All the crew" means and how its rule appears and is removed (finding 4).
4. Add the saving, failure, sent and exact-command states for Always allow, and the removing and failure states for Remove, keeping the history on the card (findings 5, 8).
5. Fix the outcome line's layout and the 360 answers row; add the rule count and dates; trim the note (findings 7, 9, 10, 11).
6. Re-render `v29-*-scope`, `-always`, `-always-rules` at 1440 and 390 in both themes, plus 360 and an invalid or narrowed-scope case, and ask for a recheck.

## Independence

`ux-reviewer` subagent, started from the dispatch, the ledger, the host plan and the mock. I did not see the UX Principal's reasoning beyond the diff and the mock's comments. Renders came from headless Chromium, which never opened a window.

## Resolution

Filled in by the owning Job.
