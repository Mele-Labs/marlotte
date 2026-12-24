# UX review: Settings, proposal

| | |
|---|---|
| Date | 2026-12-24 |
| Stage | `proposal` |
| Owning Job | design/settings |
| Build | `docs/design/settings` at cda6c3ab |
| Reviewer | `ux-reviewer` subagent |
| Input | The coordinator's message, the owner's three pictures of today's window, and the prototype on invented data |

## Summary

This is a different and much better window than today's. A setting is a name and a value, it changes in one press, and "This device", "Effective", "Inherited" and "Profile · Personal" are gone. The line about where a change applied isn't safe yet: "Undo" doesn't undo his last change, and "Only this Ship" can leave his other Ships changed.

## Verdict

Changes required

One Blocking finding and five Major. The structure stands. None of them needs the owner.

## Findings

### UXR-20261224-settings-1: Largest text, narrow: setting names break into single letters

| | |
|---|---|
| Kind | Compliance |
| Severity | Blocking |
| Surface | Every row with a menu of choices |
| Issue | The choice keeps its width as text grows, and the name gets what is left. At 390 and 150%, "Files and commands" is eight lines of two or three letters and "Every Ship" is one letter a line. Words start to break at 120%. At 768 and 150%, 4 of 10 names in Crew break too. |
| Evidence | Crew, Permissions and What I've changed at 390, 480, 600, 768 and 1024, each at 100 to 150%. Hidden Firefox shows the same at 390. The builder's test "words fit at the largest text size at 390" passes because it only looks for words that are cut or outside the window |
| Authority | Craftsmanship addendum, DC03; the owner's ruling that text can be made larger |
| User impact | Someone who needs large text can't read the names, and Permissions becomes 3,084 pixels tall |
| Correction | When the row is narrow for its text, put the choice on its own line under the name. Decide by the row's width in ems, so it covers 768 as well |
| Acceptance criteria | No word breaks in any section, at any text size, at 390, 768 and 1440. The test measures broken words |
| Design system gap | No |

### UXR-20261224-settings-2: "Undo" doesn't undo what he just did, or say what he'll get

| | |
|---|---|
| Kind | Quality |
| Severity | Major |
| Surface | "Changed for this Ship. Undo" |
| Issue | Harbor uses Fable. He tries Haiku, then presses Undo. He gets Opus, the other Ships' model, not Fable. The line looks the same months after a change, so there is nothing recent for Undo to mean. |
| Evidence | Crew, Model, from Harbor: Fable 5.2, Haiku 5.5, Undo, Opus 5.6 |
| Authority | "Every control does what its name says", product decisions, 23 Dec |
| User impact | He loses the value he had, and finds out only by reading the box again |
| Correction | "Only in Harbor. Use Opus 5.6, like your other Ships." The button names the value. Keep "Undo" for the last change |
| Acceptance criteria | The value he'll get is named before he presses. No button called Undo gives a value other than the last one |
| Design system gap | No |

### UXR-20261224-settings-3: "Only this Ship" can leave every other Ship changed

| | |
|---|---|
| Kind | Quality |
| Severity | Major |
| Surface | "Now for every Ship. Only this Ship" |
| Issue | Thinking is High everywhere. He tries Max, then Low, then presses Only this Ship. Harbor gets Low and Lighthouse is left on Max. The line remembers the value before the last change, not before he started. |
| Evidence | Crew, Thinking, from Harbor; then opened from Lighthouse |
| Authority | AGENTS.md, nothing is overwritten silently |
| User impact | Trying two values and keeping one here changes a Ship he wasn't looking at, and nothing says so |
| Correction | Remember the value from before the first change while the line is showing. Say "Changed in every Ship. Change only Harbor", because "every Ship" beside "only this Ship" first reads as two claims |
| Acceptance criteria | After any number of changes and Only, every other place has the value it had when he opened the section |
| Design system gap | No |

### UXR-20261224-settings-4: Some settings change only this Ship and don't say so

| | |
|---|---|
| Kind | Quality |
| Severity | Major |
| Surface | Crew, Planning, Permissions |
| Issue | In Crew, Model changes every Ship and says so. Under it, First mate's model changes only Harbor and says nothing. Planning mixes the two as well. Permissions belongs to Harbor and sits under Work, above the Harbor heading. |
| Evidence | Engineer set to Haiku and "Ask again about a decision" set to Never from Harbor: no line, and unchanged from Lighthouse |
| Authority | The owner: "its a very confusing experience"; settings say where they apply without confusing him |
| User impact | Two rows on one screen act differently. This is the confusion he reported, now hidden |
| Correction | Put everything that belongs to one Ship under that Ship's name in the list: Permissions, each crew member's model, and asking again about a decision. Then place says it, and no line is needed |
| Acceptance criteria | Every setting outside the Ship's group applies everywhere or says where. Every setting inside it applies to that Ship |
| Design system gap | No |

### UXR-20261224-settings-5: What a change does next is lost when there are two Ships

| | |
|---|---|
| Kind | Quality |
| Severity | Major |
| Surface | Model, Thinking, Files and commands, Works in |
| Issue | These take effect from the crew's next conversation. With two Ships, "Now for every Ship" takes that line's place, so it is never said. Where the Ship already differs, the reverse happens: "From their next conversation" replaces "Changed for this Ship. Undo" until he leaves and comes back. |
| Evidence | Thinking from Harbor; Model from Harbor, before and after leaving the section |
| Authority | Editorial restraint amendment: material consequences are stated |
| User impact | He picks "Never asks", goes back to the conversation, and it still asks |
| Correction | One line with both: "Changed in every Ship, from their next conversation." |
| Acceptance criteria | Both facts show after a change, with one Ship, two Ships and from a Mission |
| Design system gap | No |

### UXR-20261224-settings-6: "What I've changed" misses things he changed

| | |
|---|---|
| Kind | Quality |
| Severity | Major |
| Surface | What I've changed; search |
| Issue | A permission changed for Engineer is listed only while Engineer is the crew member chosen in Permissions. From Harbor, Lighthouse's World is listed, but its folder and where its finished work goes aren't. Search has the first fault too: "merge" finds only the chosen crew member's. |
| Evidence | Engineer, Merge everyday changes set to Do it, then First mate chosen |
| Authority | AGENTS.md, show the true state; the design's README: "It shows only what differs from how Marlotte came" |
| User impact | This is where he checks what is unusual, and it can leave out a crew member who merges without telling him |
| Correction | List every crew member and every Ship, named on the row |
| Acceptance criteria | The list is the same wherever it is opened from and whoever is chosen |
| Design system gap | No |

### UXR-20261224-settings-7: The list on the left is long for what is behind it

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | The section list |
| Issue | Each section is calm. The list isn't: 16 entries under 3 headings, where today has 5. Notifications, Conversations, Project and Sidebar have 3 rows each, and Planning, Accounts and Updates have 2. Each crew member's model and permissions are also on their own page in the role design, so they would have two homes. |
| Evidence | All sections at 1440 and 390 |
| Authority | Editorial restraint amendment, §14 |
| User impact | More places to look in than things to find |
| Correction | Put Planning in Crew. Make Project and Sidebar one entry, named for the Ship. Make Accounts, Updates and Privacy and data one entry. Keep a crew member's model and permissions on their page, with a row here that opens it |
| Acceptance criteria | No more than about 10 entries, and one place to change each thing |
| Design system gap | No |

### UXR-20261224-settings-8: Search has dead ends for likely words

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | Find a setting |
| Issue | Most everyday words work, and changing a result in place is excellent. "undo", "defaults", "what have I changed", "default model", "skills", "mcp" and "instructions" find nothing. "reset" finds only Normal text size. "pull requests" misses Finished work goes, though "pull request" finds it. "Nothing by that name" offers no way on. |
| Evidence | More than 50 searches typed at 1440 |
| Authority | The owner's rule that he can do it himself from Settings |
| User impact | He concludes that a setting isn't there |
| Correction | Match plurals. Let reset, undo and defaults find What I've changed. Give skills, connected servers and instructions an answer row, as Saving has |
| Acceptance criteria | Each of those words finds a setting or an answer |
| Design system gap | No |

### UXR-20261224-settings-9: Some names need a second read

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | Names and values |
| Issue | "Ask again about a decision: After 3 exceptions" doesn't say what an exception is. "Room for their pictures and logs" depends on the row above, and in search that row may not be there. "Files and commands" and "Permissions" both govern what crew may do, and nothing tells them apart. The Ship's own name is under "Project". "When they'd change it" has no clear "they". |
| Evidence | Every section, and search for "disk" |
| Authority | Product terminology; editorial restraint amendment |
| User impact | He changes the wrong one or skips it |
| Correction | "Ask again when a decision is broken: After 3 times". "Space for note pictures and logs". "Asks before using files and commands". "Ship" in place of "Project". "Only when needed" |
| Acceptance criteria | Each name makes sense alone, as a search result |
| Design system gap | No |

### UXR-20261224-settings-10: The way to make one Ship different is hidden until he points at it

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | The row's "…" at 1440 |
| Issue | "Different for a Ship or Mission" is only in a menu that can't be seen until the pointer or the keys reach the row. After he leaves the section, the "Only this Ship" line is gone too, and this is the only way. At 390 the menu always shows. |
| Evidence | Works in at rest and pointed at, 1440 |
| Authority | ux-review.md, A: complexity disclosed progressively |
| User impact | He may think a Ship can't have its own |
| Correction | Show "…" faintly at rest on the rows that may differ |
| Acceptance criteria | At rest he can tell which rows may differ |
| Design system gap | No |

### UXR-20261224-settings-11: Things he has asked for that have no place yet

| | |
|---|---|
| Kind | Evidence |
| Severity | Suggestion |
| Surface | The list of settings |
| Issue | Product decisions also name: macros; a key for the Engine Room; plain keys, and keys for one place; and sounds he imports himself, where the prototype answers only "Marlotte makes none". Names lists 7 names, and the sidebar's Pages and Voyages aren't among them, though every label is to be renameable. |
| Evidence | docs/DECISIONS.md, Everything is a setting, Keys and macros, Crew art, Debugging from day one; Names |
| Authority | The same |
| User impact | "We're missing a bunch of settings" stays partly true |
| Correction | List them in the README as known and later, each with the feature that brings it |
| Acceptance criteria | Each is in the list, or left out with a reason |
| Design system gap | No |

## What the owner asked, answered

**Can he find and change something in seconds?** Yes. Theme is one press from opening, a model is two, and "dark mode", "zoom", "yolo" and "badge" go straight there. He never meets how settings are stored.

**Is the line clear at first read?** "Now for every Ship" is. "Only this Ship" beside it takes a second read. What Undo goes back to isn't clear, and isn't what he'd expect (2, 3).

**Does 55 feel like a wall?** No single section does. The list of sections nearly does (7).

**Which would nobody miss?** Count how I use Marlotte, because nothing counts yet. Ask again about a decision. Update Claude Code, until something does it. Activity arriving and Pointing at a button would hardly be missed either, but he asked for each animation to have its own setting, so they stay.

## The first version

It shows only what works. No row is there to say "later".

| Section | What is in it | What it needs |
|---|---|---|
| Appearance | Theme, crew portraits, text size, keyboard outline | Nothing new |
| Motion | Reduce motion, replies arriving, activity arriving, pointing at a button, pressing a button | Nothing new |
| Conversations | Show what crew did. Send with Return or ⌘Return | Send is new in the app's own store |
| Shortcuts | The four he can change, by pressing the keys. The fixed ones listed as plain text, not buttons | Pressing keys widens what the app's own store accepts |
| Notes | How long answered notes and reports are kept, and space for their pictures and logs | The Engine has both, with a way to read and change them. That the app may call it wasn't checked |
| Names | As drawn | Nothing new |
| What I've changed | As drawn, for these | Nothing new |

- **No Ship lines at all.** Nothing here differs by Ship, so findings 2 to 6 don't hold this version up. Findings 1 and 8 do.
- **Leave out** World, the four lanterns, Notifications, Code, Crew, Permissions, Planning, Project, Sidebar, Accounts, Updates, the usage count and the Engine Room. Each arrives with its feature.
- **Leave out the answers that aren't true yet**: quiet hours, secrets in files, reviews on a crew member's page, and pin, snooze or pause.
- **One risk.** The app's store refuses a whole profile that has a value it doesn't know. After Send with or a new key is saved, an older copy of the app would refuse the whole profile and fall back to recovery. This was read in the source, not tried. Make it skip what it doesn't know first, or ship those two later.
- **What it doesn't fix.** It ends the confusion and "Profile · Personal". It adds three settings and freer keys, so "missing a bunch" waits for the next one: model, thinking, and files and commands. Those need the Engine to keep values for a Ship.

## Art direction within DC09

No new artwork. The portraits and theme samples are the app's own.

| Contract | Result and evidence | Consequence | Correction and retest |
|---|---|---|---|
| AD01 to AD08 | Not tested: nothing new to compare | None | None |

## Craftsmanship checks

Pictures were taken from the prototype in a hidden browser and are not kept in the repository. This is browser evidence, not acceptance of the Mac app.

| ID | Result | Screenshot | Viewport | Theme | Component | Finding | Correction |
|---|---|---|---|---|---|---|---|
| DC-A01 | Pass | All sections | 1440, 390 | Midnight at 1440, Fieldnotes at 390 | Headings, rows | | |
| DC-A02 | Pass | All sections | 1440 | Midnight | Section list | | |
| DC-A05 | Fail | Crew, Permissions, What I've changed | 390, 768 at 150% | Both | Rows | 1 | Choice under the name |
| DC-A06 | Pass | All sections | 1440, 390 | Midnight at 1440, Fieldnotes at 390 | Sections | 7 is about the list | |
| DC-A08 | Not tested: nothing to review here | | | | | | |
| DC-A09 | Fail | What I've changed | 1440 | Midnight | The list | 6 | List everyone |
| DC-A10 | Pass | Tab through Crew; theme switch; reduced motion | 1440 | Fieldnotes | Focus, theme | | |
| DC-A03, DC-A04, DC-A07 | Not tested: no crew status, questions or arranged blocks here | | | | | | |
| DC-A11 | This review | | | | | | |

## Shared component assessment

- Reused: the app's menu, icons, portraits, theme samples and window.
- Missing shared components: None.
- Bespoke where a shared one exists: Not checked against the component list row by row.

## Words and composition

- Product terminology: no Job or Fleet. "Project" for a Ship's own settings is the one to change (9).
- Editorial quality: very good. Most rows have no sentence, and those that do need it. Findings 2, 3 and 9.
- Visual composition: calm sections, aligned controls, one weight of line. Finding 7 on the list.
- Interaction quality: immediate, and findable by keyboard. Findings 2 to 6 and 10.
- Editorial pass: the input doesn't say one was made.
- First mate communication: not applicable.

## Design decisions

- Existing approved requirements applied: Everything is a setting; every control does what its name says; the first session's notes.
- Proposed refinements (not approved until the owner says so): None.
- New decisions needing the owner's approval: The README's six questions stand, and none of them holds the first version up. Permissions waits for A-011. Its "Use services that cost extra" needs a provider and a budget there, which one choice can't hold.

## Validation coverage

| Area | Checked | How | Not checked, and why |
|---|---|---|---|
| Themes | Both | All sections in Midnight at 1440 and Fieldnotes at 390; several the other way round | |
| Widths | 1440 and 390 | The exact file in hidden Chromium. Word breaks also at 480, 600, 768 and 1024 | |
| Firefox | Partly | Hidden Firefox 162: opened, one setting changed at both widths, largest text at 390 | The rest |
| Interaction states | Changing, only here, undo, menu, every place, Engine away, search | Pressed each | Changing keys and renaming by hand; the builder's checks cover them |
| Assembled composition and long content | All sections | | Very long Ship and Mission names |
| Visible copy | Every section | Read as text and in pictures | |
| Contrast | Yes | Edges of the choices measured 3.39 to 1 in Fieldnotes and 3.61 in Midnight. For words, the builder's test at 4.5 to 1, run again by me | |
| Keyboard and focus | Partly | Tab through Crew, a visible outline on each; Escape from a menu keeps the window | |
| Names and roles | Partly | Labels read at focus. The line under a row isn't tied to its control | |
| Screen reader | No | | Unverified unless the owner checked it with VoiceOver |
| Text scaling | Yes | The app's own text size, 100 to 150% | The Mac's own text size |
| Reduce Motion | Yes | Browser setting on: the switches are held, the window says why, and nothing in it animates | |

I ran the builder's checks myself: 23 of 23 passed. They don't look for findings 1 to 6. The prototype's data is invented. What the app and the Engine hold today was read in the source on main, not run.

## Engineering handoff

1. Put the choice under the name when the row is narrow (1), and mend search (8).
2. Build the first version above, after settling how the store treats a value it doesn't know.
3. Before any setting that can differ by Ship: findings 2 to 6 and 10.
4. Shorten the list as sections arrive (7), with the better names (9).
5. Record what is still to come (11).

## Independence

A subagent of the coordinating session, with its own context. It pressed the prototype itself before looking at any of the builder's pictures, and didn't use them. It read the README and the source, and ran the builder's checks once. The coordinator's message carried the questions, not the builder's reasoning.

## Resolution

None yet.
