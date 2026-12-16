# UX review: profile refusal notice, implementation

| | |
|---|---|
| Date | 2026-12-16 |
| Stage | `implementation` |
| Owning Job | D2.3-B-P2 (correction D2.3-B-P2.1) |
| Build | `claude/pensive-cray-psjjwx`: round 1 on the staged P2 work over 81b0c55, round 2 on the same before 739d164, round 3 on the P2.1 correction over 739d16497d2e58f68d182a30c2a34ee18793b302, committed as d00429306fd068ab99bceb5287dc7250b080130e |
| Reviewer | `ux-reviewer` subagent of the implementing Job, three rounds |
| Input | The dispatch prompts of each round. Surface: `notice()` in `desktop/startup.cjs`, `refuse()` and the exit paths in `desktop/main.cjs`, the startup section of `docs/development.md` |

## Summary

A native warning alert with Quit as its only action. It is shown before any window when Marlotte Development refuses its data folder. The copy now separates a confirmed incompatibility from a folder that couldn't be checked, states only what each verdict establishes, and makes no claim about the folder's contents being unchanged. The native alert hasn't been rendered or operated yet, and when no safe temporary folder exists, startup still ends silently.

## Verdict

Insufficient evidence

No Blocking finding is open. Everything judgeable on Linux conforms to the rulings, and finding 14 is resolved. When the Mac evidence in finding 15 shows no defect, the verdict becomes Approved with nonblocking refinements, with finding 13 left open as an accepted limitation.

## Findings

Findings 1 to 12 were raised in rounds 1 and 2. Their outcome is under Resolution. The text quoted for each is the text at the time.

### UXR-20261216-profile-refusal-1: A file-system error bypassed the notice

| | |
|---|---|
| Kind | Quality |
| Severity | Blocking |
| Surface | Startup refusal notice |
| Issue | `decide()` called `identify()` outside any `try`. A full disk threw to the top level of `main.cjs`, so no refusal notice appeared |
| Evidence | Simulated: `fs.openSync` made to throw ENOSPC for `profile.pending-*`, and `decide` threw. Inferred: Electron's raw main-process error dialog is shown |
| Authority | editorial-restraint-amendment.md §17 (problem, impact, recovery), step 1; Architecture's requirement for an accessible refusal notice |
| User impact | A stack trace with local paths instead of the notice; holding folder not released; wrong exit code |
| Correction | Map file-system errors in `decide` and `recheck` to uncertain `unavailable` |
| Acceptance criteria | No path from `decide`, `recheck` or `launch` throws; a test injects ENOSPC |
| Design system gap | No |

### UXR-20261216-profile-refusal-2: `unsafe` stated a cause the code didn't know

| | |
|---|---|
| Kind | Compliance |
| Severity | Major |
| Surface | Startup refusal notice, `unsafe` |
| Issue | "The data folder isn't private to your account." was also shown when the location changed between resolutions, or for links and read errors |
| Evidence | `attemptIdentity` returned `unsafe` when revalidation failed |
| Authority | Amendment §16 (verify behaviour before describing it), §17, step 1 |
| User impact | A false diagnosis sends the person to fix the wrong thing |
| Correction | Report a failed revalidation as `location`; state no cause the verdict doesn't establish |
| Acceptance criteria | The text holds for every path that returns `unsafe` |
| Design system gap | No |

### UXR-20261216-profile-refusal-3: `unrecognized` claimed where the files came from

| | |
|---|---|
| Kind | Compliance |
| Severity | Major |
| Surface | Startup refusal notice, `unrecognized` |
| Issue | "...files that Marlotte Development didn't create." The verdict only establishes a folder that isn't empty and has no identity |
| Evidence | `inspect` in `desktop/profile.cjs` |
| Authority | Amendment §16, step 1 |
| User impact | Likely false: Electron, Chromium or Finder may have created the files |
| Correction | "The data folder contains files that Marlotte Development can't identify." |
| Acceptance criteria | The text makes no claim about provenance |
| Design system gap | No |

### UXR-20261216-profile-refusal-4: Headlines inconsistent and partly inaccurate

| | |
|---|---|
| Kind | Quality |
| Severity | Major |
| Surface | Startup refusal notice, headline |
| Issue | "This version can't open your data" didn't fit `wrong-kind`. "Marlotte Development can't check your data" didn't fit cases with no data |
| Evidence | Printed variants, round 1 |
| Authority | Amendment §9, §17; the architecture requirement to separate uncertain from confirmed |
| User impact | Blurs the one distinction the notice must make |
| Correction | "Marlotte Development can't use your data" / "Marlotte Development couldn't check its data folder" |
| Acceptance criteria | Every confirmed variant carries the first headline and every uncertain one the second, and both fit every reason |
| Design system gap | No |

### UXR-20261216-profile-refusal-5: Two different "unchanged" sentences

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | Startup refusal notice |
| Issue | "Nothing was changed." versus "Nothing was opened or changed." with no distinction the person can see |
| Evidence | Printed variants, round 1 |
| Authority | Amendment §9 |
| User impact | Unexplained variation, and an unverified claim on the recheck path |
| Correction | One sentence for every variant |
| Acceptance criteria | Ten variants share it |
| Design system gap | No |

### UXR-20261216-profile-refusal-6: `interrupted` wording ambiguous

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | Startup refusal notice, `interrupted` |
| Issue | "Open it again." had no clear referent and came before the consequence |
| Evidence | Printed variants, round 1 |
| Authority | Amendment §9, §17 |
| User impact | Unclear instruction |
| Correction | Reorder, and name the app |
| Acceptance criteria | No ambiguous reference |
| Design system gap | No |

### UXR-20261216-profile-refusal-7: `refuse-newer-data` had no recovery step

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | Startup refusal notice, `refuse-newer-data` |
| Issue | No recovery step was stated |
| Evidence | Printed variants, round 1 |
| Authority | Amendment §17 |
| User impact | The person isn't told how to proceed |
| Correction | Proposed "Open it with that version." |
| Acceptance criteria | Superseded by ruling 5 of D2.3-B-P2.1 |
| Design system gap | No |

### UXR-20261216-profile-refusal-8: `location` vague

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | Startup refusal notice, `location` |
| Issue | "The data folder's location isn't allowed." read as policy |
| Evidence | Printed variants, round 1 |
| Authority | Amendment §9 |
| User impact | Opaque |
| Correction | State only what the verdict establishes |
| Acceptance criteria | Fits every `location` path |
| Design system gap | No |

### UXR-20261216-profile-refusal-9: "Record" was engineering vocabulary

| | |
|---|---|
| Kind | Quality |
| Severity | Suggestion |
| Surface | Startup refusal notice, `unreadable` |
| Issue | "The record that identifies your data..." |
| Evidence | Printed variants, round 1 |
| Authority | product-terminology.md, Ordinary words |
| User impact | Less concrete than "file" |
| Correction | "The file that identifies your data..." |
| Acceptance criteria | "file" is used |
| Design system gap | No |

### UXR-20261216-profile-refusal-10: Finder could make a folder with no identity unrecognized

| | |
|---|---|
| Kind | Evidence |
| Severity | Minor |
| Surface | Startup refusal and `inspect` |
| Issue | A `.DS_Store` in a folder with no identity reads as `unrecognized`, and the shown path invites the person to look in Finder |
| Evidence | `inspect` in `desktop/profile.cjs`, inferred Finder behaviour |
| Authority | Architecture's rule that a nonempty root is never adopted |
| User impact | A recoverable refusal can become persistent until the person cleans the folder by hand |
| Correction | Routed to Architecture |
| Acceptance criteria | A ruling |
| Design system gap | No |

### UXR-20261216-profile-refusal-11: Startup docs contradicted the code

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | `docs/development.md`, the development desktop |
| Issue | The docs said a linked application-data parent reads as `unsafe` (startup refuses it as `location`), and that `unavailable` means only "could not be created" |
| Evidence | `docs/development.md` lines 236 and 238 at round 2 |
| Authority | CLAUDE.md, Where the truth is |
| User impact | Engineers misread the refusal they see |
| Correction | Say which layer reports what |
| Acceptance criteria | No contradiction with `startup.cjs` |
| Design system gap | No |

### UXR-20261216-profile-refusal-12: A rare `unsafe` cause didn't match the copy

| | |
|---|---|
| Kind | Quality |
| Severity | Suggestion |
| Surface | Startup refusal notice, `unsafe` |
| Issue | A foreign `profile.pending-<hex>` entry returns `unsafe`, but the copy said the folder wasn't private |
| Evidence | `inspect` in `desktop/profile.cjs` |
| Authority | Amendment §16 |
| User impact | A false diagnosis in a rare case |
| Correction | Use copy that fits every `unsafe` cause |
| Acceptance criteria | Fits every `unsafe` path |
| Design system gap | No |

### UXR-20261216-profile-refusal-13: Startup ends silently when no safe temporary folder exists

| | |
|---|---|
| Kind | Quality |
| Severity | Major |
| Surface | Startup exit paths, `launch` stages `initial` and `after-lock` |
| Issue | With no safe holding folder, startup prints a sanitized diagnostic on standard error and exits 4 with no notice. A person who opened the app from Finder or the Dock sees it quit without explanation |
| Evidence | `launch` in `desktop/startup.cjs`; `main.cjs` `plan.action === 'exit'`; the launch-sequence test in `desktop/tests/startup.cjs`; the open-limitation paragraph in `docs/development.md` |
| Authority | Amendment §17 (problem, impact, recovery), step 1; ruling 6 of D2.3-B-P2.1 accepts this as an open limitation |
| User impact | Rare: it needs no usable private temporary folder. When it happens the failure is invisible outside a terminal |
| Correction | Open, accepted by ruling. A credible way to evolve: an alert that needs no Chromium data folder, such as `/usr/bin/osascript` `display alert` with the same headline, the `unavailable` sentence and the stopped sentence, then exit 4. That would need its own review |
| Acceptance criteria | A person sees a notice in both stages, or a ruling closes the limitation |
| Design system gap | No |

### UXR-20261216-profile-refusal-14: `unreadable` claimed the file couldn't be read

| | |
|---|---|
| Kind | Compliance |
| Severity | Minor |
| Surface | Startup refusal notice, `unreadable` |
| Issue | "The file that identifies your data couldn't be read." `unreadable` also covers an identity that was read but had changed by the recheck, one that appeared or disappeared in a disposable root, and a disposable root holding only pending scratch, where no complete file exists |
| Evidence | `recheck` and `disposable` in `desktop/startup.cjs` (`refusal('unreadable', ...)`); `inspect`/`judge` in `desktop/profile.cjs` |
| Authority | Ruling 5 of D2.3-B-P2.1 (remove unsupported diagnoses); amendment §16, step 1 |
| User impact | Suggests damage where the cause may be a concurrent change |
| Correction | "The file that identifies your data couldn't be verified." |
| Acceptance criteria | The `unreadable` sentence holds for every path that returns `unreadable` |
| Design system gap | No |

### UXR-20261216-profile-refusal-15: The native alert hasn't been seen or operated

| | |
|---|---|
| Kind | Evidence |
| Severity | Major |
| Surface | Startup refusal notice (NSAlert through `dialog.showMessageBox`) |
| Issue | All review so far is of strings and code, on Linux |
| Evidence | None native |
| Authority | ux-review.md, Evidence |
| User impact | Unknown: layout, keyboard and VoiceOver behaviour are unverified |
| Correction | Supply the Mac evidence listed under Engineering handoff |
| Acceptance criteria | Every item there is shown, with no defect or with defects filed |
| Design system gap | No |

## Art direction within DC09

No artwork is affected. The alert shows only the system's app icon, checked under finding 15.

| Contract | Result and evidence | Consequence | Correction and retest |
|---|---|---|---|
| AD01 Illustration language | Not tested: no artwork | None | None |
| AD02 Environmental artwork | Not tested: no artwork | None | None |
| AD03 Lighting and color | Not tested: no artwork | None | None |
| AD04 Character consistency | Not tested: no artwork | None | None |
| AD05 Brand composition | Not tested: app icon only, needs a Mac render | Finding 15 | Mac render |
| AD06 Visual hierarchy | Not tested: no artwork | None | None |
| AD07 Collection coherence | Not tested: no artwork | None | None |
| AD08 Customization independence | Not tested: no artwork | None | None |

## Craftsmanship checks

| ID | Result | Screenshot | Viewport | Theme | Component | Finding | Correction |
|---|---|---|---|---|---|---|---|
| DC-A01 | Pass on strings: no uppercase or monospace in the copy. Native type not tested | None | None | None | NSAlert | None | None |
| DC-A02 | Not tested: no navigation or counts | | | | | | |
| DC-A03 | Not tested: no crew | | | | | | |
| DC-A04 | Not tested: no questions or answers | | | | | | |
| DC-A05 | Not tested: the wrapping of the long path needs a Mac render | | | Light, Dark | NSAlert | 15 | Mac render |
| DC-A06 | Not tested: no overview or thread | | | | | | |
| DC-A07 | Not tested: no workspace | | | | | | |
| DC-A08 | Not tested: no consultation | | | | | | |
| DC-A09 | Not tested: no counts or reviews | | | | | | |
| DC-A10 | Not tested: keyboard, focus and appearance need a Mac | | | Light, Dark | NSAlert | 15 | Mac evidence |
| DC-A11 | Not run: no running Mac build | | | | | 15 | Mac evidence |

## Shared component assessment

- Reused: the native macOS alert (NSAlert, through Electron `dialog.showMessageBox`). Marlotte themes rightly don't apply, because the theme preference lives in the refused data.
- Missing shared components: None.
- Bespoke where a shared one exists: None.

## Words and composition

- Product terminology: No Job, Fleet or Classic words (the test asserts this), and no maritime metaphor. "Data folder", "version", "build" and "file" are ordinary words. "Workspace" in the stopped sentence was ruled (ruling 5 of D2.3-B-P2.1).
- Editorial quality: Headline, one reason, one consequence and the path. No remedies, reassurance or diagnosis beyond what each verdict establishes.
- Visual composition: The path sits in its own paragraph, abbreviated with `~` under home and omitted when no root is known. Native rendering is unverified (15).
- Interaction quality: Quit is the only action, the default and the cancel action. Cmd-Q while the notice is up ends the same way (exit 3 or 4). Keyboard behaviour is unverified (15). A silent exit when no temporary folder exists (13).
- Editorial pass: The inputs show none as a separate step. The rounds acted as one.

## Design decisions

- Existing approved requirements applied: Amendment §9, §12, §16 and §17; product-terminology.md; Architecture's requirements for an accessible refusal notice with Quit as the safe action, and for separating uncertain from confirmed.
- Proposed refinements (not approved until the owner says so): An alert path that needs no Chromium data folder, to close finding 13.
- New decisions needing the owner's approval: None open. Rulings 2, 5 and 6 of D2.3-B-P2.1 settled finding 10, the copy rules and the silent-exit limitation.

## Validation coverage

| Area | Checked | How | Not checked, and why |
|---|---|---|---|
| Themes | No | | Native alert, system appearance; Linux can't render it |
| Widths | No | | The alert has a system width; no render |
| Interaction states | Partly | Read `launch`, `refuse`, `will-quit`; ran `desktop/tests/startup.cjs` at d00429306fd068ab99bceb5287dc7250b080130e (14 PASS, Node 24.21.0) | Operating the alert needs a Mac |
| Assembled composition and long content | Partly | Printed all ten variants, including the long path | Wrapping needs a Mac render |
| Visible copy | Yes | Printed variants, checked against `inspect`, `judge`, `decide`, `disposable`, `recheck`; finding 14's sentence confirmed in the committed `desktop/startup.cjs` | |
| Contrast | No | | System-drawn; Mac render needed |
| Keyboard and focus | No | | Return and Escape with `defaultId` and `cancelId` both 0 need a Mac |
| Names and roles | No | | AppKit supplies them; needs a Mac |
| Screen reader | No | | Unverified unless the owner checked it with VoiceOver |
| Text scaling | No | | Unavailable: not honoured yet; the alert follows the system |
| Reduce Motion | No | | No motion of Marlotte's own |

## Engineering handoff

1. On a Mac, supply for finding 15:
   1. Screenshots of all ten variants in Light and Dark, showing the headline, the wrapped detail, the path in its own paragraph, the app icon and Quit as the default.
   2. Return and Escape each activate Quit, with exit 3 or 4. If Escape doesn't, drop `cancelId` and check again.
   3. A VoiceOver pass by the owner on one confirmed and one uncertain variant: headline, then detail and path, then Quit, with focus on Quit.
   4. Cmd-Q during the notice: exit 3 or 4, and no `marlotte-development-*` holding folder left.
   5. The alert comes to the front from Finder, the Dock and Terminal; a second launch is harmless.
   6. A recheck refusal: the root before and after, with `releaseSingleInstanceLock` removing Chromium's `Singleton*` entries and `profile` byte-identical.
   7. Whether `~/Library/Application Support/Marlotte Development` exists before the first launch on the owner's Mac.
   8. Text size and Increase Contrast don't clip the copy.
2. Keep finding 13 open until a notice path exists in both stages or a ruling closes it.

## Independence

`ux-reviewer` subagent of the implementing Job, given only the dispatch prompts. Partial independence: a separate context, the same model family. I could not see the implementer's reasoning. Every run cited here was my own.

## Addendum, 2026-12-16: D2.3-B-P2.2 holding-folder cleanup

Scope: two behaviours that D2.3-B-P2.2 introduced or exposed, at f152d01d12cc2277876b380ab61ead427fc7dcd0, which Architecture accepted. It has no implementation changes and no visible change to the notice. Evidence: `git show f152d01d12cc2277876b380ab61ead427fc7dcd0 -- desktop/startup.cjs desktop/main.cjs docs/development.md`, the Startup order steps in `docs/development.md`, and `desktop/tests/startup.cjs` run at that revision with Node 24.21.0: 15 PASS groups, exit 0, including "release removes only verified, owned folders". All of this was read or run on Linux. Nothing here was seen on a Mac.

### Verdict for this scope

Approved with nonblocking refinements

Finding 13 is extended to the new `before-lock` stage, and it stays open as the limitation accepted by ruling 6. Finding 16 is new and nonblocking. The record's overall verdict is unchanged: Insufficient evidence, until finding 15 is closed.

### Behaviour 1: silent exit at `before-lock`, which extends finding 13

When `decide` refuses, `launch` reuses the holding folder only while it is still the folder this process created: the same device and inode, private, and outside protected data. Otherwise it makes a new folder. If it can't, it prints `{"refused":"unavailable","certainty":"uncertain","stage":"before-lock"}` and exits 4 with no notice.

This is the same experience as `initial` and `after-lock`. The person sees the app quit with no explanation. So I have extended finding 13 rather than filed a new one. Its issue, severity (Major), status (open, accepted by ruling 6), correction and acceptance criteria now apply to all three stages: `initial`, `before-lock` and `after-lock`. A notice path that needs no Chromium data folder would close all three at once.

One more observation, not a separate finding. At `before-lock`, `decide` has already reached a verdict, which may be a confirmed incompatibility (exit 3). The diagnostic and exit code report only `unavailable`, `uncertain` and 4. That is true of the holding folder, but it drops the profile's verdict. This needs a racing process or a temporary folder that becomes unusable within one startup. It is in scope for whoever closes finding 13. Truthful reporting there would mean the profile's verdict survives into the diagnostic or the exit code.

### Behaviour 2: preserved folders are not reported (N5), which is finding 16

### UXR-20261216-profile-refusal-16: Preserved holding folders accumulate with no indication

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | Startup exit paths: `cleanup()` from `launch` in `desktop/startup.cjs`, called by `desktop/main.cjs` |
| Issue | Cleanup preserves every holding folder it can't verify: a replacement directory, a link, or a folder left under a `.release-<hex>` name. `cleanup()` returns the preserved paths in `{ removed, preserved }`, but every call in `main.cjs` discards the result. Such folders can accumulate in the temporary folder, each possibly holding Chromium data, with nothing to tell the person or a developer. Step 6 of the Startup order says the `.release-<hex>` name is one "which cleanup reports". It is reported only to the caller, which ignores it |
| Evidence | `release` and `cleanup` in `desktop/startup.cjs` and `plan.cleanup()` in `desktop/main.cjs`, at f152d01d12cc2277876b380ab61ead427fc7dcd0; step 6 of the Startup order in `docs/development.md` |
| Authority | Amendment §17: show the true state, and an error names its problem; CLAUDE.md: nothing is lost or left behind silently |
| User impact | Low and rare: it needs a folder swapped or replaced during one startup. When it happens, disk space and Chromium data are left behind silently. The person has no reason to look, and the system's periodic cleanup of the temporary folder is the only remedy |
| Correction | Don't add a notice or any interface: preserving the folders is correct, and the person can't act on them at startup. When `preserved` isn't empty, write a path-free line on standard error, such as `{"preserved":N}`, matching the existing diagnostic rule that never names a path. Make step 6 say the result reaches standard error, not that cleanup "reports" it. A later Engine Room or diagnostics surface may list the folders |
| Acceptance criteria | A run that preserves a folder leaves a path-free line on standard error, a test asserts it, and `docs/development.md` describes what actually reports it. Or a ruling accepts silent preservation as a limitation |
| Design system gap | No |

### Validation for this scope

| Area | Checked | How | Not checked, and why |
|---|---|---|---|
| Visible copy | Yes | `notice()` is unchanged at f152d01d12cc2277876b380ab61ead427fc7dcd0 | |
| Exit paths | Yes, by reading | `launch`, `release`, `cleanup`, `main.cjs`; ran `desktop/tests/startup.cjs` (15 PASS) | Native behaviour needs a Mac (finding 15) |
| Accumulation in the macOS temporary folder | No | | Needs a Mac, and is rare by construction |

## Resolution

| Finding | Status | How |
|---|---|---|
| 1 | resolved | `decide` and `recheck` map file-system errors to `unavailable`; `launch` returns a plan for every failure and never throws. Tested. 739d164, kept in d00429306fd068ab99bceb5287dc7250b080130e |
| 2 | resolved | A failed revalidation and a linked parent return `location` (739d164). The text is now "The data folder didn't pass a safety check." under ruling 5 (d00429306fd068ab99bceb5287dc7250b080130e) |
| 3 | resolved | "The data folder contains files that Marlotte Development can't identify." d00429306fd068ab99bceb5287dc7250b080130e |
| 4 | resolved | Headlines as proposed. 739d164, kept in d00429306fd068ab99bceb5287dc7250b080130e |
| 5 | resolved | Answered by ruling 5: "Startup stopped before your workspace opened." in every variant. d00429306fd068ab99bceb5287dc7250b080130e |
| 6 | resolved | Answered by ruling 5: "The data folder changed while it was being checked." with no remedy. d00429306fd068ab99bceb5287dc7250b080130e |
| 7 | resolved | Answered by ruling 5: no remediation advice. d00429306fd068ab99bceb5287dc7250b080130e |
| 8 | resolved | "The data folder's location couldn't be confirmed." d00429306fd068ab99bceb5287dc7250b080130e |
| 9 | resolved | "file", not "record". d00429306fd068ab99bceb5287dc7250b080130e |
| 10 | resolved | Answered by ruling 2: no `.DS_Store` exception; such a folder is never deleted or adopted; documented in `docs/development.md`. d00429306fd068ab99bceb5287dc7250b080130e |
| 11 | resolved | `docs/development.md` now says which layer reports `unsafe` and `location`, and widens `unavailable`. 739d164, kept in d00429306fd068ab99bceb5287dc7250b080130e |
| 12 | resolved | The ruled `unsafe` text fits every cause. d00429306fd068ab99bceb5287dc7250b080130e |
| 13 | open | Accepted limitation, ruling 6. Extended by the 2026-12-16 addendum to the `before-lock` stage added at f152d01d12cc2277876b380ab61ead427fc7dcd0 |
| 14 | resolved | "The file that identifies your data couldn't be verified." d00429306fd068ab99bceb5287dc7250b080130e |
| 15 | open | Awaits Mac evidence |
| 16 | open | Filed by the 2026-12-16 addendum at f152d01d12cc2277876b380ab61ead427fc7dcd0 |
