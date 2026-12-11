# Nick's earlier decisions for the new app

Nick made these between 6 and 9 Dec 2026, before Round 3 settled the direction. On 10 Dec 2026 he went through each one again and chose what carries into Marlotte, and in what form. Only what he kept is here.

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

He wants a third agent CLI, Gemini, for an artist post, but on 10 Dec he moved it to after the core runs.

## Artifacts are never lost

*7 Dec 2026.* He is "sick of artifacts being stuck to a job and lost when it closes". Whatever a Voyage makes (pages, sketches, drafts, quizzes, plans, screenshots) keeps a stable id, can be searched across the project, and is archived, never deleted. Filing follows `contracts/app.md`: new artifacts go in their originating Voyage and can be moved.

## Debugging from day one

*7 Dec 2026.* When the app breaks early, he and agents must be able to get at what happened.

- **Report.** A key on any part bundles the part id and its file and line, a screenshot, recent wire events, Fleet log lines and the Voyage in view.
- **One cleanup session** takes all app feedback, in order, with a slot cap. Never a Skiff per fix: "If you give me a skiff for each fix it's going to turn into a nightmare where I have 20 skiffs going that start to turn into bigger pieces of work and next thing we know my machine is maxed out and I've burned through all my tokens."
- **A Debug place** inside the app, turned on from Settings or a key. Every session (Voyages, posts, Skiffs, subagents) is one row, and a row opens its raw thread, tool calls, wire events, terminal, Checks and log. When the app itself is broken, the CLI is the fallback.
- **Every act is an operation**, look, layout and words included, and the build fails without one. A block kind declares its acts once, and every instance inherits them, so no button is slowed by it.

## The app moves to Tauri

*11 Dec 2026.* Nick reopened the stack question ("Is gpui really the best framework… Now is the time to decide if its worth it") and had both tested: the Voyage screen and the Design Lab built in Tauri v2 beside the gpui ones, from the same tokens, packs and fixtures ([spikes/tauri-voyage/RESULTS.md](../spikes/tauri-voyage/RESULTS.md)). Having seen both side by side, he chose to move to Tauri.

- What decided it: Fit zoom, motion, web content for artifacts and plugin views, and HTML designs that no longer have to be drawn a second time natively. gpui-pre 0.3.11 blocked or slowed each of them.
- The cost he accepted: about 2.2× the memory (278 MB against 108 MB for the Lab), 130 to 440 ms slower to first paint, four processes, and native-feel gaps to close (undo in text fields, window height, artifact frames reloading on move).
- Not yet measured: 120 Hz smoothness, VoiceOver and focus on either side.
- The Rust crates for delivery, the Engine client and the theme resolver stay. The gpui UI layer (`crates/marlotte`) is replaced.
- On hold: the migration plan, the UI toolkit inside Tauri and every other architectural change wait on Nick's full architecture deep dive (11 Dec 2026).

This supersedes the 7 Dec section below.

## Rust, with a fast loop from data

*7 Dec 2026, superseded on 11 Dec 2026 by "The app moves to Tauri".* The app stays Rust and gpui. Electron and Tauri were offered and not chosen: the web loop's speed comes at the cost of feel and load. The fast loop comes from data instead.

- The look is designed in HTML.
- Layout, blocks, words, settings and tokens live in data files the running app reloads.
- One small crate per place, so a code edit rebuilds in seconds.
- A spike measures the edit-rebuild time and tries hot-patching a running gpui binary (Dioxus `subsecond`).

Do not reopen the stack question unprompted.

## The next interchange version takes the design library

*7 Dec 2026, folded into `contracts/component-interchange.md` on 10 Dec.* There is one library, not a second format beside the interchange. Its next version takes:

- One neutral spec file per part: named pieces (`data-part`), fields as JSON Schema, states, and a look in tokens and a small layout set only.
- Generators from the spec: the HTML kit, used by prototypes and Pocket, and the gpui view, with behaviour hand-written beside it. Also a lint that writes a spec from an HTML prototype part, and an adopt step for an existing native part.
- A picture check of both renderings.
- Piece ids are what words, notes and Report name. A token change reaches every part on the Mac and Pocket.

## Studio, after the Design Lab

*7 Dec 2026.* A Studio for prototyping comes after the Design Lab, reusing its component views:

- Start a prototype from a Voyage. Its HTML and assets become artifacts of that Voyage.
- One take opens by default, and takes compare side by side only when asked. Mac, narrow and phone sizes. Knobs apply to every take, and Play runs a take at full size.
- A preview link carries the project, Voyage, prototype, take and revision, and replays its fixture and knob values. Switching a preview never touches the real config.
- Notes pin to named parts and keep their original target when a later revision moves the part.
- Pick one take, keeping parts from the others. Each take has a history, and any two revisions compare. Build this turns the picked revision and its notes into a new Voyage.
