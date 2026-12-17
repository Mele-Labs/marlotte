# Product decisions

<a id="nicks-earlier-decisions-for-the-new-app"></a>

Nick made these between 6 and 9 Dec 2026, before Round 3 settled the direction, except the [rulings of 16 Dec 2026](#owner-rulings-16-dec-2026). On 10 Dec 2026 he went through each one again and chose what carries into Marlotte, and in what form. These are requirements and directions. The [status table](../README.md#status) describes the implementation.

Where one of these and `DIRECTION.md` or a contract in `contracts/` disagree, Round 3's docs win.

## Where rules come from

*9 Dec 2026.* Marlotte takes only useful core code from Armada Classic. Classic's rules, rulings, memory, Logbook lessons, contracts and practices do not come over. Every rule in Marlotte traces to Round 3's docs, design's replies, or Nick's own words for Marlotte. When a request is ambiguous, such as "learn from Classic's mistakes", ask what he means before choosing sources.

## Everything is a setting

*6 Dec 2026.* "Everything and I mean everything must be a setting in a settings panel." No hard-coded value a person might want to change. The test for any piece: could he do it himself from Settings, without asking an agent?

- Every place gets its settings as it is built.
- Every label can be renamed. Strings live in a words file keyed by id, never in the code. He renames in place: a rename mode outlines every label, he presses one and types the new word in a popover that shows the old one.
- Every style value is a named token, and a test fails a literal.
- Each animation is its own setting.

On 10 Dec he dropped the Customise mode for dragging and resizing modules. Placing blocks follows `contracts/app.md`.

## Blocks of a kind

*6 Dec 2026.* "I want the app to literally be a playground where we have certain building blocks." Every part is a block of a kind, and every container is a slot that takes some kinds: a menu takes buttons, but not the composer. A drop where the kind does not fit is refused. Build general slot-and-kind rules, never one-off drags.

On 10 Dec he kept only this. The floating part toolbar and the ways of opening it are to be decided again.

## Keys and macros

*6 Dec 2026.* Keys are heavily used, intuitive, and set in place.

- In a text box, plain keys type. Only keys marked for boxes act there, plus ⌘ keys, never a plain key.
- The same act has the same key everywhere.
- Hold ⌘ to badge buttons with their keys. Every tooltip names the key, and each place has a key sheet.
- Right-click a part to set its key. A clash is shown with an offer to swap.
- When a place and the app use the same key, the place you are in wins.
- Macros are recorded, then edited as a list of acts. A macro acts on the current selection.

## Crew talk as a chat

*6 Dec 2026.* "When agents message each other we need to use the avatars and make it look like they are chatting with each other." A message between crew posts or Voyages, such as a child asking its parent or a handover, is a chat bubble beside the sender's portrait and name, as a group chat reads. His own messages sit on the right, and he can join in.

## Crew art

*6 Dec 2026.* The app keeps small animations and drawings that make it feel alive.

- Drawings are SVG in named layers, moved by a small motion file the app plays.
- First: crew avatars (idle, working, waiting, done), empty states, and the Voyage pane's ship.
- An avatar plays a small loop while working and is still otherwise. The ship shows its place on the route from the plan's steps done. An empty state draws the crew member who owns that place doing something idle.
- No generated sounds. He imports his own.
- An artist proposes takes and he picks. Nothing is added unasked.

On 10 Dec the owner deferred the preference for Gemini as a third agent CLI for an artist role until after the core runs. No provider capability is assumed.

## Artifacts are never lost

Artifacts such as pages, sketches, drafts, quizzes, plans and screenshots keep stable identities and are archived, never deleted. A Ship can hold them directly. Filing in an originating Voyage associates the artifact with that work. Several Voyages can reference one resource, and archiving a Voyage preserves the shared resource. Search respects permissions across the Ship. See [Workspace](contracts/app.md#workspace).

[Owner’s original rationale, 7 Dec 2026](https://github.com/Mele-Labs/marlotte/blob/6607f2e95cecd82467a638a8e6a52ec7df34ba6a/docs/DECISIONS.md#artifacts-are-never-lost) preserves the historical wording.

## Debugging from day one

*7 Dec 2026.* When the app breaks early, he and agents must be able to get at what happened.

- **Report.** A key on any part bundles the part id and its file and line, a screenshot, recent wire events, Engine log lines and the Voyage in view.
- **One cleanup session** takes all app feedback, in order, with a slot cap. Never a Skiff per fix: "If you give me a skiff for each fix it's going to turn into a nightmare where I have 20 skiffs going that start to turn into bigger pieces of work and next thing we know my machine is maxed out and I've burned through all my tokens."
- **The Engine Room** inside the app, turned on from Settings or a key. Show one row per agent session, including sessions associated with Voyages, posts, Skiffs and subagents. A row opens its raw thread, tool calls, wire events, terminal, Checks and log. When the app itself is broken, the CLI is the fallback.
- **Every act is an operation**, look, layout and words included, and the build fails without one. A block kind declares its acts once, and every instance inherits them, so no button is slowed by it.

## Rust, with a fast loop from data

The current app and interchange proof use Rust and gpui. **K1 / D-01 remains open.** No final shell is selected here. Keep the Engine independent of the shell. The [earlier stack preference](https://github.com/Mele-Labs/marlotte/blob/6607f2e95cecd82467a638a8e6a52ec7df34ba6a/docs/DECISIONS.md#rust-with-a-fast-loop-from-data) is historical.

The earlier development-loop direction uses HTML references, reloadable data for layout, blocks, words, settings and tokens, and small crates for fast rebuilds. An edit-time measurement and hot-patching spike were proposed. No spike or stack change is authorized here.

## The next interchange version takes the design library

*7 Dec 2026, folded into `contracts/component-interchange.md` on 10 Dec.* There is one library, not a second format beside the interchange. Its next version takes:

- One neutral spec file per part: named pieces (`data-part`), fields as JSON Schema, states, and a look in tokens and a small layout set only.
- Generators from the spec: the HTML kit, used by prototypes and Pocket, and a gpui view in the original proposal, with behaviour hand-written beside it. Also a lint that writes a spec from an HTML prototype part, and an adopt step for an existing native part.
- A picture check of both renderings.
- Piece ids are what words, notes and Report name. A token change reaches every part on the Mac and Pocket.

## Studio, after the Design Lab

*7 Dec 2026.* A Studio for prototyping comes after the Design Lab, reusing its component views:

- Start a prototype from a Voyage. Its HTML and assets become artifacts of that Voyage.
- One take opens by default, and takes compare side by side only when asked. Mac, narrow and phone sizes. Knobs apply to every take, and Play runs a take at full size.
- A preview link carries the Ship, any associated Voyage, prototype, take and revision, and replays its fixture and knob values. Switching a preview never touches the real config.
- Notes pin to named parts and keep their original target when a later revision moves the part.
- Pick one take, keeping parts from the others. Each take has a history, and any two revisions compare. Build this turns the picked revision and its notes into a new Voyage.

## Owner rulings, 16 Dec 2026

*16 Dec 2026, recorded under [A-008](amendments/A-008-first-mate-communication.md).*

**How First mate talks to him.** Plain language he can read on a phone. Each decision says what is proposed, why it matters, the recommendation and the real tradeoffs. Technical detail stays available but is never required. First mate settles routine, reversible matters, hands engineering to Architecture and design to UX, checks earlier decisions before asking, and brings him only product direction, changes in authority, meaningful risk, spending and irreversible commitments. The [First mate communication contract](contracts/first-mate-communication.md) holds the rule.

**Mission.** Mission is a product concept. Ships contain Missions, which contain Voyages, with room for each Ship to arrange them differently. He said this was already established. No earlier record was found, so this is where it is written down. The [glossary](design/product-terminology.md#product-vocabulary) has the entry.

**Building Marlotte in Marlotte.** He approved the crew's recommended path to working inside the app as early as practical, which includes:

- This work gets its own Engine home, never the daily instance's, until the main store can take it over. Its records move across later by an import that gives a receipt.
- The Engine gains a Voyage journal: one storage migration, entries kept for the Voyage's life, and an independent review before it lands. A small backup and restart fix lands first.
- Until callers are authenticated, journal entries and decisions made in the desktop are marked as asserted. A run hosted by the desktop is never shown as more than Engine-recorded.
- The crew syncs through the command line by default. The MCP connection is optional and read-only.
- A guidance-only startup change follows the journal. The earlier Voyage that ran outside Marlotte is recorded as external.
- He runs, himself, a usage-only extraction from provider records to measure usage.
- The development desktop is the daily app for now, with a small Sitting for decisions. It hosts First mate's harness, First mate only, under a profile he sets up by hand. Marlotte never touches the credential.
- In the desktop, the harness's permission requests appear as action cards, with no bypass mode. Quitting while First mate works asks first, then stops it, so nothing runs unsupervised. The live output stream is not stored in the Engine or in Marlotte's files.

Still separate: paid provider usage needs its own approval. For this Voyage's work, as he set it when approving it, nothing is pushed or opened as a pull request before he approves the handback; this is not a general rule for pull requests. **The desktop shell is not ruled, and K1 stays open.** The interim desktop does not choose the final app technology.

Decision history · [A-003](amendments/A-003-working-environment.md) · [A-004](amendments/A-004-engine-terminology.md) · [A-007](amendments/A-007-documentation-governance.md) · [A-008](amendments/A-008-first-mate-communication.md)
