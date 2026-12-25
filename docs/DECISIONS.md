# Product decisions

<a id="nicks-earlier-decisions-for-the-new-app"></a>

Nick made these between 6 and 9 Dec 2026, before Round 3 settled the direction, except the rulings of [10 Dec](#owner-rulings-10-dec-2026), [16 Dec](#owner-rulings-16-dec-2026), [17 Dec](#owner-rulings-17-dec-2026) and [23 Dec 2026](#owner-rulings-23-dec-2026). On 10 Dec 2026 he went through each one again and chose what carries into Marlotte, and in what form. These are requirements and directions. The [status table](../README.md#status) describes the implementation.

Where one of these and `DIRECTION.md` or a contract in `contracts/` disagree, Round 3's docs win.

## Where rules come from

*9 Dec 2026.* Marlotte takes only useful core code from Armada Classic. Classic's rules, rulings, memory, Logbook lessons, contracts and practices do not come over. Every rule in Marlotte traces to Round 3's docs, design's replies, or Nick's own words for Marlotte. When a request is ambiguous, such as "learn from Classic's mistakes", ask what he means before choosing sources.

## Everything is a setting

*6 Dec 2026.* "Everything and I mean everything must be a setting in a settings panel." No hard-coded value a person might want to change. The test for any piece: could he do it himself from Settings, without asking an agent?

- Every place gets its settings as it is built.
- Every label can be renamed. Strings live in a words file keyed by id, never in the code. He renames in place: a rename mode outlines every label, he presses one and types the new word in a popover that shows the old one.
- Every style value is a named token, and a test fails a literal.
- Each animation is its own setting.

On 10 Dec he dropped the Customise mode for dragging and resizing modules. On 23 Dec he asked for dragging and resizing on the Voyage overview, which [replaces that there](#owner-rulings-23-dec-2026). Placing blocks follows `contracts/app.md`.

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

## Owner rulings, 10 Dec 2026

**Scripted app windows stay hidden.** A batch of test renders kept opening and closing windows in front of the owner's work. A scripted run never shows a window or takes focus. A window the owner asks to see is the exception.

**No Armada preview for Marlotte.** "Dont use armadas preview feature for this". Open the app itself when the owner asks to see it, or send pictures.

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

## Owner rulings, 17 Dec 2026

**Talk to any crew.** In the development app the owner can talk with every crew role, with no spending cap on sessions started there. This replaces the First mate only limit in the 16 Dec rulings. Each role keeps its own identity, and Marlotte never touches the provider credential. The everyday instance and release promotion are outside this ruling.

**Security serves autonomy.** "I don't want us to turn building an agent orchestration application into an endless security infrastructure project." Protect credentials, authenticate identities and require independent approval for a rise in privilege. Avoid permanent blanket bans on actions the owner authorizes. Weigh each new restriction against its cost in use and in building.

**Progress per token.** Give crew short, current context and let them fetch depth when they need it. Scale review to risk, avoid repeated investigation and repeated verification, and use programs for mechanical checks.

## Owner rulings, 23 Dec 2026

These are product direction. They do not change a contract, or approve installing a build, upgrading data, new crew access or a live crew session.

**What Marlotte is.** "Its an agentic workspace. A combination of a notion like app with a crew of agents working on missions and voyages in ships." Pages organize a Ship's work for people and crew, and help the owner find what matters. The owner states a goal, approves or changes a short plan, and sees the result in plain language. Checking code is the crew's work. The owner can look at code and never has to.

**Pages write like Notion.** "Remember pages must be seamlessly editable. Like in writing in a notion page." Judge each change to Pages by writing in one.

**Planning and quizzes.** The owner chose each of these:

- First mate asks a quiz before a plan only when the answers would change it. A clear goal goes straight to a plan that lists its assumptions.
- A plan is short steps to approve, linked to an editable Page that holds the reasoning, sketches and answers.
- Finished quiz answers become Ship decisions that people and crew can find. Later Voyages follow them and do not ask again.
- Past decisions can go stale, and the quiz is where that is caught. The owner: "This is where quizzes shine, when building something new, aligning it with past decisions to detect what might possibly be stale". So a settled decision is asked about again only when something suggests it may no longer fit the new work. A reviewed design proposes what counts as a sign and how the quiz asks: [Goal to result](design/goal-to-result/README.md).
- An open question has one place. While a quiz holds it, it is counted and answered under Quiz, and the Sitting leaves it out. First mate's reading of the owner's pictures of the trial.
- What First mate was told of the owner's answers is known from the press that carried them. The press keeps a key for each answer in the Mac's drafts, beside the message still to go, and the answers themselves stay in the Engine.
- When crew find something that changes an approved plan, pause the affected steps and ask. Unrelated steps continue.
  - First mate’s choice in building it: a changed or late quiz answer goes to First mate by itself. It names the old and new answers and, after an approved plan, asks First mate to hold only the steps it changes. A step on hold must say why. The Engine’s plan has no field for that, so the reason is kept in the plan entry’s references, with no format change.
- The owner approves each plan before First mate starts it, and can say in their own words what to change. First mate's choices in building it:
  - One question for each plan, asked in the plan itself and in Home's one row for that Voyage. A newer plan takes over the waiting question. A step moving on asks nothing. Any change to the plan asks again, a word put right too.
  - The answer is about exactly the revision on show. If the plan changes while it is being read, what changed is shown before it can be approved.
  - No step starts unless its exact words, and what must be true when it is done, are in the plan the owner approved by their own press. It is checked at the one place a plan is recorded (`desktop/plan-approval.cjs`), for every crew member. Nobody can say it for the owner: First mate can't record that they said to go ahead, and a started step whose words change goes back to waiting. A plan anyone rewrites is shown with both wordings, whether or not it was asked about.
  - Work too small for a plan has no plan, so it has no step to start or approve. No setting or flag lets a plan's step start for that reason.
  - This binds Marlotte's own tools. The Engine doesn't check it, so a crew member that records through the Engine's command line could still mark a step started. The plan then says that it started without approval.
  - The owner's last press always wins. After Ask for changes they can still approve that plan as it is. What First mate hears last is what they decided last: an older message that never went is not sent after it, and any change they asked for in it goes under the newer word.
  - A step that only moves on changes nothing the owner is approving, so it neither asks again nor undoes an answer on its way.
  - Every step says what the owner will have when it is done. Marlotte's tools refuse a new or changed step that doesn't.
  - Beside Approve, the plan says which step starts, who does it and which quiz questions are still open. Once First mate has the approval, it is one line under Decided.
  - The finished quiz says that a plan is being written only while First mate's own conversation shows it writing the plan or its Page. While its turn is about the answers, it says that they are being read. Once there is a plan, it links to it.
  - A step recorded again without its id keeps the id of the one step with the same words. If the words changed too and a step would be dropped, First mate has to say which step it means. The approval rule still compares exact words.
  - A finished step that is started again says "Started again", whatever became of its earlier result, until it has a new one. Until then nothing asks for a review of the earlier result.
  - Dropping a step ends its approval. If it comes back, even word for word, it shows as new and needs the owner's press again. The id of a dropped step is never given to a different one.
  - The approval is a decision that names the plan's entry, in the references the format already has, so there is no format change.
- An answer that never reached the journal comes along to the next build, shown as not sent, and goes only when the owner sends it. An answer this app has no proof was pressed here is never called someone else's: it stays recorded, asks for nothing, and can be sent. Accepting work and sending it back are not carried yet. That is left to the result screen.

**First use of the trial app.** The owner called it "severely dissapointing". What he asked for:

- Both halves, always. "You swung to hard to pages not remembering that this is a notion + agentic development environment. Im only seeing one side of the equation". An app given to him has Missions, Voyages and crew conversations in it as well as Pages. One that can't hold a conversation isn't ready for him.
- Home shows the work and starts it: existing Missions and Voyages, New Voyage, and a conversation. It does not lead with New Page.
- ⌘K opens the command palette. It had opened the search in Settings.
- Search works, and looks right: "The search UI looks awful".
- Pages save by themselves: "i shouldn't need to hit save on a page".
- In a Page, "/" adds a block, and blocks move by dragging.
- Page lists need redoing: "page lists suck".

**The next copy is one vertical slice.** After more use the same day: "Overall this does not feel like a completed app or a polished app. I would expect to be able to use a vertical slice of the app". He named two parts:

- "Ship -> Mission -> Voyage -> Organizing Pages and running quizzes"
- "Chatting with first mate (like you and I are here)"

He also showed a hovered row in the Pages list whose text touches the edges of its highlight: it "just doesn't look refined". Small finish like that counts.

**The message box, and where the conversation opens.** On pictures of Home and a Voyage from `desktop/shell`: "That's much closer but the screenshots you sent need refined. Like the message first mate box. It's in a weird spot and what happens once I start messaging them". First mate's reading of it, not the owner's words:

- One message box, at the foot of Home, in the same place as in the conversation. Sending leaves it there, and the conversation takes Home's place above it. Escape or Home goes back, and Home shows First mate's last words as one line that opens the conversation again.
  Later the owner noted on that line: "It would be cool if I could somehow just start chatting right here." So pressing it opens the conversation there, and the one message box goes with it. Escape puts the box back at the foot. Sending from the foot is as above.
- The plan has a Voyage's main column. Overview, Sitting and Review are on the Voyage, not in the sidebar, so the tree is a Mission and its Voyages.
- One column holds the box, Needs you, the Missions and Pages, on Home, in the conversation and on a Voyage. A Mission's page shows its Voyages as the same cards.
- An idle crew member is only a name in the sidebar, and a role nobody holds isn't listed, except First mate.
- A Voyage marks the step in progress where it stands in the plan, and its side column has the conversation with First mate. Its own Pages are under that.
- A Page belongs to its Ship, a Mission or a Voyage. It is moved by dragging it onto one in the sidebar, or by Move to in its menu. The sidebar lists a filed Page under its Mission or Voyage, and the Ship's own under Pages. A Mission's and a Voyage's page list theirs too, and New Page there makes one that belongs there. All Pages lists every one and says where it is.
- A Page is archived, never deleted. Archive and Move to can be undone at once, and archived Pages stay in a list under All Pages, each with Restore. Search leaves them out. An Engine that can't record a Page's place shows none of this.
- Needs you offers Discuss, which opens First mate with the question, and Dismiss in a menu. Words drafted in Explain or Clarify by an earlier build stay in the drafts file, and aren't shown.
- A Mission's page is built like a Voyage's: its place in the Ship, a scene, what it is for, its Voyages on the cards Home uses, New Voyage and a way to ask First mate about it. The counts line and "Start here" are gone. The sidebar marks the Mission alone.
- A Voyage's goal no longer has a line under it for who reported it. A record that came another way still says so.
- After an independent design review: Home's scene is lower in a lower window, so the work starts on screen, and Needs you shows three with a way to the rest. The Sitting and Review keep the Voyage's title, with its Mission in the path. A new Voyage isn't sent until the owner says what it is. Every crew member shows its own portrait wherever it appears, and initials show only for someone who chose them.

The design records say what this replaces: [`home-briefing`](design/design-ledger.md#home-briefing), [`voyage-overview-briefing`](design/design-ledger.md#voyage-overview-briefing) and [`sitting-in-rail`](design/design-ledger.md#sitting-in-rail).

**Every control does what its name says.** Exploring the same copy, the owner found that Annotate and Report an issue "just start a new page", Customize "takes me to settings", and Below Deck "opens a modal with so little information". "Every time im like, oh ill just explore it a bit more, its the most shallow app." A copy given to him has no stand-in controls: each one does its job in full or is left out until it does. What Report bundles was settled on 7 Dec under "Debugging from day one". Under this rule, Rename labels is out of the desktop: it reached three labels and listed internal names. "Every label can be renamed" (6 Dec, below) still stands, and renaming comes back when it covers every label. Names already given are kept.

**An answer can be an option with a note.** The owner picks an option and adds a note to it when he answers questions, so choosing one does not cancel the other. Both go in the decision's one resolution: the option on the first line, his words after it. With no option chosen the first line is empty, and a decision that offered no options has only the words. `desktop/decision-text.cjs` writes and reads it. First mate relayed this on 23 Dec.

**The app has the life the prototypes had.** "There is no life in the app either. [...] its lacking ambient design and life that we had in all of the prototypes. What happened to the prototype I was presented before?" The 22 Dec artwork prototype (harbor Home, Voyage scenes, ships and crew) had stayed on its own branch, partly unsaved. It extends "Crew art" of 6 Dec: scenery and crew belong on Home, in Voyages and in empty places. The ship still moves only on real progress, and Reduce Motion is honoured.

**Push to GitHub often.** Asked whether to push the prototype and local `main` to the public repository as a backup, the owner answered: "Yes. Commit to main often and push up." This replaces waiting for a separate go-ahead before each push of `main`. The required `ci` check still has to pass, and each push is checked for secrets first. Code that reaches `main` on GitHub publishes a Nightly.

**First mate can do everything a Claude Code session can.** First mate had limited the first conversation to talk only, without asking him. "Why can't first mate open files? Who the fuck said that?" Offered reading freely with each edit and command approved, he answered: "No stop all this security bullshit. Why are we trying to restrict tool usage. I want to be able to do anything I can do in this session like we are with all of the custom Marlotte features and tools on top of it".

- A First mate session in the app has the tools, project access, settings, instructions, skills, connected servers and permission modes that Claude Code gives him on this Mac. Marlotte adds no limit of its own on what a session he starts may use.
- Marlotte's own features are tools First mate can use on top: Pages, Missions, Voyages, plans, quizzes, decisions, annotations, reports and other crew.
- In the Engine this means First mate can list, read, make and save its own Ship's Pages, recorded as the writer, and read notes and reports. Other crew still see only a Page revision he shared with them. Unsaved drafts stay his alone.
- It replaces the earlier rule of no live crew tools for sessions he starts in the app. Crew proposing new limits bring them to him before building them.

**Notes in the app are how the owner reviews it.** "As long as I can quickly annotate and send feedback to you then let's keep moving and I'll leave notes when I try it out." First mate's reading of it, for the next copy:

- Leaving a note is quick, from any screen, and saving it is sending it. The crew can read it at once, with the screen, the thing it is on and a picture.
- First mate picks notes up without the owner carrying them, and answers on the note.
- Notes and reported issues are Engine records, read and answered through the Engine. "You're reading the notes and annotations through the engine right? It shouldn't be some external script or tool you built." The first build kept them in files beside the Engine; that store is removed in favour of `reports.create`, `reports.list` and `reports.show`.
- Work continues between copies without waiting for approval of each screen.

**Shared records go in the Engine, and a check holds it.** The owner had to point out that notes were kept in files beside the Engine: "Once again missing something and I needed to remind you." The rule was already in AGENTS.md. The same mistake was then found in the quiz's questions and in First mate's conversation. All three move to the Engine. `scripts/check-engine-deps` now fails when the app gains a store that is not listed with its reason. Unsent words may stay on the Mac as drafts.

**An idea, not yet a decision: a UI system of whole blocks.** The owner is thinking about "a Marlotte UI system. Some way to quickly iterate on these changes without the need to write crazy amounts of code", with tests, contracts, design elements, state and business logic bundled for each module. "And I don't mean a typical component library. I mean an entire way of building complex UIs that can be composed together and quickly iterated on and agents have all the knowledge about that block right there."

- It builds on [Blocks of a kind](#blocks-of-a-kind) and [the design library](#the-next-interchange-version-takes-the-design-library).
- Codex's experiment 026 (21 Dec 2026, uncommitted) described three small blocks as data. An author given the exact recipe passed on the first try. Given only a goal, the author scored 0 of 2 on format. It ran in a terminal with fixtures, so it shows nothing about real screens or composition.
- "We could even track analytics and build metrics around specific blocks to get real insights into where inefficiencies in the app are." Each block would carry its own numbers: what it costs to build, how it runs and how it is used. Where usage numbers are kept, and whether they ever leave the Mac, is not decided.
- First mate's proposal: after the next copy, rebuild the quiz as one block, use the same block in a Voyage, a conversation and a Page, and compare files touched, lines written and time to a visible change. Nothing is built until then.

**Programs catch drift.** "I'm sick of constantly reminding agents that what they're building is not part of the agreed plan or deviates from the plan. There has to be a deterministic way to enforce and check these things." The owner named a Lookout, static analysis, linting and tests, and named build metrics, code modularity, settings and earlier decisions as likely misses. This covers the development of any Ship.

**No forgetting, no repeated work, no bloated start.** The owner asked how agents can avoid forgetting and repeating checks without a large initial context. First mate's working rule from this: record each owner decision here, where every agent can find it, and never only in an agent's private notes.

**Finished work lands in `main` without a pull request.** "We need to move faster. Things should just land in main automatically. We're the only ones working on this and dogfooding it. All agents need every update as they are ready. We don't need to move things through this complicated PR/CI process. Im pretty sure that was already a decision."

It was. On 17 Dec, commit `4ff8dbf8` put dogfooding before GitHub, on a branch that never reached the rules agents read. This ruling replaces that commit's separate integration branch with local `main`.

First mate's working rules from this, which the owner has not ruled on separately:

- `main` here is the branch in this Mac's repository, which every worktree shares. Work lands there as soon as its own checks pass, and agents merge it in.
- A consequential change still gets its independent review before it lands. The owner removed the pull request and the wait on CI, and did not mention reviews.
- Pushing to GitHub is a separate step that still needs the owner's go-ahead, because the repository is public and a push of code publishes a Nightly. The `ci` check stays required there.

**Better and faster, with less.** "We have to be better at consuming less tokens, not forgetting things, deterministically enforcing our coding patterns and business requirements, consuming less resources. All while moving quicker." "This app must be better, the way we develop the app must be better. We must think outside of the box." The owner asked to be shown the difference, so First mate reports it in measured numbers, before and after.

**A usable app and enforced rules, together.** "It is insane we have this many problems and I haven't even been able to use the app yet." First mate first took this to mean the app comes before tooling, and the owner corrected it: "We're putting more into tooling and process because you can't follow rules and requirements." "Im asking for the car to keep driving while fixing the engine." So both run at the same time, and neither waits for the other: a build of `main` the owner can open and use, and programs that hold agents to the rules. Opening or installing one still needs the owner's go-ahead.

**Rule enforcement is part of Marlotte.** "So how are we building this rule enforcement so that its part of Marlottes Engine? We shouldn't be building some external tooling that only aids in the development of marlotte and cannot be used within Marlotte Development or Marlotte." Rules, checks, saved results and landing belong to the Engine and work for any Ship. Building Marlotte uses the same feature.

**The trial app's data may be upgraded.** First mate asked: "Do you approve upgrading your trial app's data and installing the new trial app that goes with it, once the practice run on a copy passes?" The owner answered: "Yes I have barely even used it. As long as the missions and voyages and everything get put back".

- It covers one storage upgrade, from schema 9 to 11, on the trial app's home only, and the trial app built to go with it. The crew's own Engine and its data are not part of it and need their own approval.
- His condition: after the upgrade every Mission, Voyage, Page, message, note and decision that was there is there again, and he can see it in the app. First mate checks this record by record on a copy, and again in the app, before handing it over. If anything is missing, the upgrade doesn't run on his data.
- Only the owner runs the upgrade. It makes a checked backup first.

**The Voyage overview is built from blocks the owner arranges.** "I should be able to customize the voyage overview page with any block I want from The voyage. A snipped from a page, a view of PRs, the plan, a first mate chat. I should be able to drag them around and resize them".

- This replaces, for the Voyage overview, the 10 Dec decision that dropped dragging and resizing. It brings forward the movable blocks that [`desktop-overview-panels`](design/design-ledger.md#desktop-overview-panels) left for a later step. The drag, resize and keyboard rulings of 10 Dec apply.
- The blocks he named: part of a Page, the Voyage's pull requests, the plan, and a First mate conversation.

First mate's working rules from this, which the owner has not ruled on separately:

- An arrangement is shared state, so the Engine keeps it, for each Voyage. It goes into the same storage upgrade the owner approved, before that upgrade runs on his data.
- Each block is live and shows the thing itself: a First mate block is the same conversation, and a Page block changes when the Page does.
- What waits on the owner stays visible: "Needs you" can be moved and not removed.
- This is the first use of the whole blocks he described above, in place of the quiz trial. It comes in the copy after the next one, so the next one isn't held up.

**Pages hold databases with live fields.** "The pages should be able to have databases like Notion except with more rich data. Like a database of PRs with real time fields, or a database of requirements with real time status and progress, or anything".

**What an agent fills in carries its recipe.** "if an agent fills in a page with data, just like our below deck idea, the blocks in that page should also get a recipe for how to rebuild it so future agents don't have to guess."

**A command in a conversation has a play button.** "conversations need to have simple things like when an agent presents a command for me To run I should get a play button to run it".

**A Voyage can adapt while it is under way.** "Sometimes during a voyage, later in the voyage things come up and you need to adapt": "sub plans for follow up work", "production support (rescue voyages)", "monitoring and feature flag enablement". "We need to be able to support rich features like this".

First mate's working rules from these, which the owner has not ruled on separately:

- The Engine keeps databases and recipes. Databases are general, and pull requests and requirements are the first two uses, not special cases in the code.
- A live field shows its real source and when it was last read. When the source can't be reached it shows the last value and its age, never a guess.
- A requirement's status comes from its checks and evidence where it has them. Nobody types "done" over a failing check.
- A recipe names its sources and the steps that made the block, and holds no secret. Rebuilding never replaces words the owner wrote without showing him both.
- The play button runs exactly the command shown, on the owner's press, with no second question. Its output stays with the command, and First mate can read it.
- Follow-up work gets its own plan, linked to the step it came from. The approved plan stays as he approved it.
- The play button goes into the next copy if it is ready, and doesn't hold it up. The others come after it. Databases and recipes need a storage change, so a separate upgrade with its own approval for his data.

**No browser-style toggles.** On the triangle beside "Inspect evidence", which is the browser's own: "I hate this toggle style. We can do better". First mate's reading: no fold anywhere in the app shows the browser's triangle, every fold uses one Marlotte control, and evidence for a result he's asked to accept is shown on the screen, not folded away.

**Small animations show what is happening.** The owner asked for "beautiful ambient animations for the app that fit it's customizable worlds", and then said what they meant: "loading and working animations and little animations that voyages are in progress when you're looking at lists, or that things are in flight, or if a lookout is reviewing things, animations for the characters and crews." This adds to [Crew art](#crew-art). Moving scenery is not what was asked for.

**Those animations are lantern light.** *23 Dec 2026.* Shown three directions as clips, and then two of them side by side, the owner chose "Lamplight". A small lantern says how a Voyage stands, a pool of light covers what is loading or being read, and a working crew member is lit by their lantern. Each world has a lantern of its own.

**Pull requests have their own view.** After using the databases prototype: "The databases look amazing. I am impressed." Then: "Marlotte needs its own view for PRs. we had prototyped this a while ago but it needs more work. I think a database of PRs, the PR should open to that view." The plan has to show pull requests "that have conditions for merging [...] like deployments of other PRs and other checks".

**Crew review by themselves when set conditions are met.** "just like our rules that we discussed earlier, certain crew members should be triggered to review things when certain conditions are met in a plan": "Step complete with certain files changed", "PR opened with certain files changed". "Classic had a concept similar to this but we definitely need it."

**A Ship has a role setup page.** "I would love to see the role setup page on a ship. I imagine this is like the character creator, mixed with the brief for what that role should do, along with certain things that trigger the role to review something."

First mate's working rules from these, which the owner has not ruled on separately:

- What a pull request waits for is shown by name, with its real state and source: a check, a review, another pull request merged, another pull request deployed somewhere, or the owner. An unknown state says unknown.
- The Engine notices that a trigger's conditions are met and records the request for a review. It doesn't depend on First mate remembering. If the crew member can't start, the plan shows the review as waiting.
- A review asked for by a trigger can be one of the things a step or a pull request waits for.
- Triggers and Ship rules share one way of saying "when these files change". A trigger starts a crew member; a rule runs a check.

**Tasks buried in Pages can be gathered in one place.** "It would be sweet to be able to aggregate tasks that are buried in pages in voyages, missions and ships".

First mate's working rules from this, which the owner has not ruled on separately:

- A gathered task is the same task as the one in its Page, never a copy. Ticking it in either place ticks it in both, and it opens at its line.
- It can be gathered for a Voyage, a Mission or a Ship.
- The Engine finds the tasks. The app keeps no list of its own.

**Marlotte may read pull requests with the Mac's GitHub sign-in.** Asked "Do you approve Marlotte using your Mac's existing GitHub sign-in to read pull requests, their checks and deployments, and nothing else?", the owner answered "Yes".

This covers reading pull requests, their checks and their deployments. Merging, commenting, reviewing, changing anything on GitHub, reading anything else there, and copying or storing the sign-in each need their own approval.

**A Page can show a snippet of a file from the Ship.** "in a page I should be able to add a snippet of a file from the ship. I should be able to configure that snippet": "Line numbers to show", "Diff of changes/suggestions", "Branch/worktree to show". He also asked for more of the kind: "We should think of other things like this that might be helpful to show during planning or in any documentation page".

**Decisions get a real place in the app.** "Also I wish decisions were more of a first class citizen somewhere".

**The sidebar can be customized.** "I should be able to customize the side rail a bit more": "Pin certain pages, voyages", "Snooze/Pause voyages", "Customize the number of things that show", "Hide sections".

**The file block is approved as designed.** On the `design/page-blocks` prototype: "The files in the page is perfect." One addition: "What about files that render markdown though and I want to toggle between formatted and the raw" Markdown.

**Marlotte gets a library for graphs and diagrams.** "I think we should work on a Marlotte Graph/Diagram library that will allow agents to build static/live graphs and diagrams in pages and plans. This is part of the Marlotte UI." To be explored in a session of its own.

**The pull request design needs more work.** After trying the prototype on `design/pull-requests`: "In voyages it was hard to tell those were Pull requests in the plan". "I dont like the 'things are met' part of the top card". "There is no where for me to ask for a review of the PR or to guide me through the PR. I like the chat with first mate but thats not easy to find". "The file diffs need the syntax color highlighting".

**The decisions design needs more work.** After trying the prototype on `design/decisions`: "Decisions needs more work, specifically the what follows it section."

**Pausing a Voyage** was answered in an Armada Classic quiz: "Yes, its crew stops at the next turn and pace skips it". Carried over here for the sidebar's Pause. It isn't offered in the app until the crew's work really stops.

**The pull request guide has to guide him.** After trying the reworked prototype: "The guide needs a lot of work. I dont feel guided at all". Also: "I need to see what happens when the reviewers find something".

**Tasks show on Home and in a Mission.** After trying the tasks prototype: "Surprised to see nothing on the Home for tasks or in the missions view".

**The decisions design is approved.** After its rework: "Looks good." His one larger thought: "by area makes me think that we should have a view of areas of a ship." A view of a Ship's areas is to be designed. What an area is, and who names it, is open until he has seen that design.

**The lantern animations merge after planning and quizzes.** "yes, merge the lantern animations after planning and quizzes lands". This covers `claude/ambient-worlds-0391b3` going into local `main`, once planning and quizzes has landed. The owner was told three things come first: an independent check of the fixes made since its last review, a lantern that stops when the crew member stops, and every check plus a look at the packaged app with a real crew member.

**Big graphs need a better answer than a list.** After trying the graphs prototype on `claude/graphs-diagrams-704982`: "Everything in harbor, the big chart is terrible. [...] We need to find a better solution for those big complex charts". The list with arrows, used above 24 parts, is turned down. Also: "On charts with no signal i can't drag the first big chart on the page".

**An idea to think through: routines.** Raised by the owner after a video, as "something i saw and wanted to put out there": "Marlotte should support scheduling common routines in a ship", for "tedious tasks we often forget about", with clean-up, "digging through the app for issues" and optimizations as examples. No design is chosen. The proposal on `design/role-setup` lets a crew member start a review when a step finishes or a pull request opens. It has no moment set by the clock.

**The crew's Voyages come over to the trial app.** Its first update showed no Missions or Voyages, because that app never had any. Asked whether First mate may copy the crew Engine's data and read the Missions and Voyages in that copy to bring them over, the owner answered: "Yes, copy the data and bring my voyages over." This covers one copy, read only, and adding its Voyages to the trial app beside whatever is there. The crew Engine and its data stay as they are, and the last step on the trial app is the owner's to run. The crew's own Engine isn't upgraded by this.

**The pull request design, third round.** After trying the prototype at f5be7dbf on `design/pull-requests`, the owner asked for five changes:

- "When a reviewer finds something, I should have an option to discuss it with the reviewer or get a second opinion".
- "I need a quicker way to copy the PR link or open it on github".
- "The hold the merge for this feels weird when I click on it. Like im not sure what it does".
- "The settled state doesnt feel settled, or its hard to tell its settled".
- "The guide is closer but the "next" button with the text of the item is confusing. maybe it should say next with the next items title as subtext or something".

**Starting a crew member asks nothing.** Trying the app, the owner said of the sheet "Start First mate in marlotte?": "This confirmation is so dumb. I should not have to do this. it feels like overkill". Their own press to message a role is the agreement that it holds the role with its usual permissions. The app still asks when something is out of the ordinary: a permission that isn't the usual one, or a role someone else holds.

**A Ship knows its project.** "Why do I need to select a project when i start first mate? Im already in a ship .... which is the "project"". The folder belongs to the Ship and is set once, with the Ship. Starting or messaging a crew member never asks for it.

**The message composer gets redesigned.** Using the app, the owner said: "the model selection sucks in the message composer. Honestly the entire message composer sucks." The composer as built, with its folder, permission and model menus, is turned down. The owner sees new directions before one is built.

**Marlotte has to be a real app that updates itself.** Using the trial build, the owner asked: "Why does it feel like the app is a hack still. When do we get the full preview update functionality?" The commands that build and open the trial are a stopgap. The desktop app still has to join the update design the owner already settled (design ledger, Update channel findings 8 to 10). Today the Nightly publishes `marlotte-app`, the earlier window, and not the desktop app the owner uses. Installing the app over what is on their Mac, moving their data and changing what a release channel publishes each still need their go-ahead.

**Starting a Voyage has to be an experience of its own.** After starting a first Voyage in the app: "the building of a voyage is awful. It started a voyage and didn't even show me a rich card. So far the conversation experience and building a voyage is really bad". A note in the app says the same of the New Voyage button, which only types into the message box. New Voyage opens a real place to start one. In a conversation, a Voyage, a plan and a quiz are cards to look at and answer there, and what a tool sent or returned is never shown as raw fields or JSON. First mate decided that the planning and quizzes update waits for this. The owner sees directions for the start of a Voyage before it is built out.

**The first session in the app: 4 out of 10.** "Its definitely making good progress but I would still give it a 4/10". The notes left in the app's Engine ask for these, in First mate's words:

- Below Deck is a large floating panel tied to the thing being inspected, not a sidebar.
- Menus on a right click get better submenus.
- "All Pages" in the sidebar must not look like something that unfolds.
- The composer's toolbar uses icons in place of most of its words.
- A name that is cut off shows in full when pointed at.
- A Voyage's tabs get a better design.
- A Voyage's conversation is on its page, without a press to reach it.
- A Voyage without a plan offers to start planning, and says so while First mate is asking questions first.
- "New Page" lines up with the text in the rows under it.
- The owner can start chatting from First mate's line on Home.
- Settings are more complete, and saying where a setting applies is no longer confusing. "Profile · Personal" goes.
- The org chart shows the whole crew, including anyone who hasn't started yet.
- The way to the org chart is subtler than a row among the crew.

**Leaving notes.** "I think it can be a more intuitive experience." Right clicking "is really nice" and stays. The shortcut, Command-Option-N, "doesn't feel as good. I should be able to drag across an area to leave a note". "I dont like the little stickies that take over the screen": a note already left must not cover the app.

**Customize.** "customize sucks so far". It is redesigned, and the owner sees it before it is built.

**Comments on Pages, and discussing them with First mate.** "On pages, I seem to have no way to select one or multiple blocks and leave a comment or have the option to discuss with first mate". In a Page, one or several blocks, or some words, can be selected, and then commented on or taken into a conversation with First mate.

**One version to try, when it is ready.** "This is a lot. the app is looking better but ill be ready to try it out once all this is ready". The owner listed feedback, updates, combining the Engines' data, notifications, graphs and diagrams, ambient animations, the feature work, and planning with quizzes. Smaller updates are not sent to the owner before that. Work still lands in main as it is finished.

Asked whether to wait for the prototypes too, the owner answered "Send the first group". That version has planning and quizzes with their conversation cards, the feedback from the first session, the owner's Voyages, the updater, notifications, the lanterns, the finished-work screen, the play button and Voyage blocks. Graphs and diagrams, databases, tasks, the pull request view, decisions and areas follow as later updates.

**Starting a Voyage: Talk it through, with the look of Write it.** Shown three directions in `design/voyage-start`, the owner answered: "I like a combination of 2 + 3. If I could resize the convesation part and take some of the nice UI from 2, I would go with 3". So New Voyage opens First mate with the Voyage beside it, the line between the two can be dragged, and the Voyage's side is the Page from the second direction.

**Customize happens on the page.** Shown two directions in `design/notes-customize`, the owner answered: "Build the on the page one. Also the pull requests block sucks but thats a different thing". There is no mode to enter: a block's handle and edges show when it is pointed at. The pull requests block is redesigned on its own.

**Notifications work as the prototype shows.** After opening the prototype in `design/notifications` on `claude/notifications-2da630`: "Yes, this is how notifications should work". One mark with a number in the top corner opens a list over the work, and nothing pops up inside Marlotte. A Mac notification comes only when work is stuck: a question, a permission request, or a crew member who stopped and can't go on. Finished work adds to the Dock count and waits quietly. Closing the window keeps Marlotte in the Dock, where it can still reach the owner. Quit quits, and then it is silent. How the rest behaves is in that folder's README, under "How loud each thing is" and "How it behaves". This approves the design. What the Engine must newly record, and the contract change that goes with it, come to the owner in the one shared storage upgrade.

**The combined Voyage start is approved, and its waits must be obvious.** After trying the combined version at 58f742ed on `design/voyage-start`: "Voyage start looks good. When i was done answering the initial questions, it hung and I didn't realize something was happening. it needs to be more obvious especially since in reality that might take a little bit". From the last answer until the plan arrives, both the conversation and the Voyage's Page show that First mate is working on it.

**The pull request view is on the right track, and its quizzes stay.** After trying the third round at b1baf029 on `design/pull-requests`: "For pull requests this is looking much better. I love the idea of adding little quizzes into it. that is perfect". The short questions in the guide are part of the view when it is built.

**Tasks look good, and need people and a way to talk about them.** After trying the prototype at 1c9be8bd on `design/databases`: "Tasks looks good, I should be able to tag assignees or an agent should somehow. So a task could tag me or a crew member. then it shows who needs to perform that item." And: "i also need a quick way to start discussing a task with whoever created it or the first mate. I should also be able to request changes to it or ask for an update". Still open: whether naming a crew member on a task also starts them on it. The design proposes an answer.

**Below Deck is the floating panel, with some polish to come.** After trying 3e66a4e8 on `design/inspect-menus-tabs`: "Below deck is much closer to what I wanted. That is great. I think the panel could use a bit of a touch up". The panel joined to the thing being inspected stays, and its finish is refined before it is built.

**A Voyage has tabs, with First mate beside the work.** Shown two layouts in `design/inspect-menus-tabs` at 3e66a4e8, the owner answered: "go with tabs, keep first mate beside the work". Overview, Plan, Questions, Results, Pull requests and Pages are tabs, and the conversation stays beside every one of them. The layout with everything on one long page is turned down.

**Below Deck is approved.** After the touch-up at a8780722 on `design/inspect-menus-tabs`: "Below deck looks great". It is built as drawn there. First mate reads that as covering the panel's finish too: its mint edge, rounder corners and shadow stay as drawn, an exception to the flat rule for popovers, which still holds for every menu and every other floating panel.

**The installed app may be replaced.** Asked for on 24 December 2026: "You can update my installed app. Everything in it is just me playing around". This covers putting the first version in place of the installed Marlotte app once it is ready and tested. The old app and its data are kept aside, so going back stays possible. It does not cover a signing key, what Nightly publishes, or the app's own new data folder, which were not named.

**Approving a plan starts the crew member its first step names.** This is First mate's reading, not the owner's words. The owner approved the way a Voyage starts ("Voyage start looks good"), where the card beside Approve says which step starts and who does it. On 24 December 2026 a live run showed that nothing started that crew member. The owner's press on Approve is therefore taken as the agreement that the named role is held by a session with its usual permissions, as a press to message the role already is. The app still asks when a permission isn't the usual one or someone else holds the role. No role gains a permission: First mate hands out the step, and the crew member reports on it. The owner is told on 24 December 2026, and can have the app ask before a role's first start instead.

**Accepted work is merged by Marlotte, with First mate for the complicated cases.** Shown three ways for accepted work to reach the project on 24 December 2026, the owner answered: "We probably need a combination of the two for when things get complicated". The two are the app merging the accepted work into the project folder, and First mate doing it. Marlotte merges only a step the owner accepted, never starts over uncommitted changes, never forces or pushes, and takes a merge back when it conflicts. First mate's reading of the complicated case: First mate settles the conflict in its own copy, runs the tests there and shows what it changed, the owner accepts that, and Marlotte merges it. That way nothing but the merge itself writes to the project folder. The owner was told of this reading the same day.

**Watching builds and resources belongs in Marlotte, for any Ship.** On 24 December 2026 the disk had nearly filled with build output, and First mate answered with a script. The owner: "Why are you writing monitoring scripts? How does that get back into Marlotte's Engine for monitoring resources and builds on ships?" This is the same direction as [rule enforcement being part of Marlotte](#owner-rulings-23-dec-2026). The free-space check in `scripts/heavy` is a stopgap for this repository, and goes when the Engine does it. First mate's proposal, not yet a decision, starts from "explicit resource budgets and workload-aware admission" in [package 07.2](architecture/packages/07.2-performance-reliability.md): the Engine records each build and test run with its Voyage, step, time, result and disk use, lets heavy work take turns within a Ship's limits, and offers to clear build output once the work has landed. The owner sees it in the app.

**Tasks need a page of their own, and handing over has to be clear.** After the round at 419e586e on `design/databases`: "I think when I click view all we need a permanent tasks page that I can jump to". And: "Handover is confusing. I am not sure what is happening there, its not intuitive". The panel that sorts many tasks into steps across several plans is turned down as drawn.

**A question about steps, not yet decided.** After the Voyage start prototype: "How much should first mate and me be able to configure when a step starts and when its considered done and what kind of evidence should be provided?" And: "What happens when you need more quizzing?" First mate's proposal: First mate fills in when a step starts, when it is done and what evidence it needs, the owner can change each before approving, and a Ship can have its own defaults.

**Pull requests need a permanent home in the Ship, and the guide has to be steady.** After trying the prototypes at 56702519 (the block) and 66df01b8 (the view), on 24 December 2026:

- "Just like decisions, tasks, I think we need a permanent home for ship PRs where I can search through them, create filters and ask first mate to find me a specific set of PRs via natural language".
- "I should be able to dispatch a review by right clicking on a PR".
- "The empty state needs some work and ambient illustrations".
- "Why does the "Guide me through it" only seem to appear in certain situations. Im confused why its not there in every test scenario".
- "I like the quizzes, but when I answer the UI changes so much I am not sure what I am looking at. Its not immediately obvious what I got "right" or "wrong"".

First mate's reading: the guide is offered in the same place on every pull request, whatever its state, and an answer to a question is marked where it was given, without moving the rest of the screen.

**The first routines a Ship can schedule.** On 24 December 2026, about clearing old build files: "This needs to be part of the routines we talked about, also cleaning up documenation and ensuring the readme is up to date". So the design of routines covers these three first, for any Ship: clearing build files, tidying documentation, and checking that the README still matches the project.

The owner also pointed at Armada Classic: "Like something about "o" files with rust taking up room it didn't realize". What Classic learned, read in its documents, and how Marlotte stood that morning:

- A debug build on macOS keeps its debug information in loose `.o` files in `deps/`. Each incremental rebuild writes new names and nothing removes the old ones. Classic found 110 GiB in one folder, nearly all of it used by no program. Marlotte had 53 GB of loose `.o` files in 61 build folders, not yet sorted into used and unused.
- Classic reads which `.o` files each built program names (`nm -ap`, the `N_OSO` entries) and removes the rest. It leaves a folder alone while a build holds Cargo's lock, or when a program can't be read.
- It clears by free space as well as by age: first unused `.o` files, then incremental caches, then whole build folders of merged work.
- It does not share one build folder between worktrees. That broke builds.
- A `target` folder can hold more than Cargo's output, so a cleanup removes only the profile folders that hold a `.cargo-lock`.

**The crew looks after the machine, and the owner can see how it is doing.** On 24 December 2026: "You don't need to ask me. You all created that, you should clean up after yourselves". And: "I shouldn't have to babysit you about this routine maintenance and care of the machine. Cleaning up disk space and background tests that have gone crazy". So the crew clears its own build files and leftovers, and stops its own runaway tests, without asking. This covers only what the crew made and nothing uses. It never covers the owner's data, preserved evidence or uncommitted work.

On whose job it is: "This isn't the first mates job, but maybe a new role. But it's the first mates job to ensure that crew is running". First mate's proposal, not yet a decision, is the Bosun, a role that already has a name and a portrait and no duty in a contract.

The owner also wants to see it: "I should also have a place in Marlotte to see this below deck view of system metrics". It belongs in Below Deck and works for any Ship. The design is to come.

**Tool calls in conversations get their own design.** 24 December. The owner: "Can we solicit the help of [the ambient animations session] to improve the look/feel/animation of tool calls in conversations and learn from some of what [the graphs session] did". It starts from work at its real size, builds on the work card and the lanterns, and the owner sees a prototype before anything is built.

**The finished pieces of this version may be merged.** 24 December. Told that the notifications merge needed a yes, the owner said: "Yes merge whatever you need". It covers the pieces already planned for this version, notifications among them, once each has passed its review and checks. The graphs, the ship creator, the new app's data folder and the signing key keep their own questions.

**A long Voyage must be shown at its real size.** 24 December. The owner: "At work I tend to work on complex "voyages" that require multiple phases of delivery and have what I discussed with you before about small plans that develop during later phases. There is a lot to keep track of with the system design, phased rollout and stakeholder communication. I want to see an example of a long running voyage like that in the app or prototype". First mate has a prototype made first. Telling people outside the crew is new: no earlier design covers it.

**This Mac is a page like any other.** 24 December, on the machine view design. The owner: "I like this mac, but like any page I should be able to rearrange and reconfigure the blocks. Where do I configure the bosuns scheduled round frequency. How do I chat with the bosun about potential issues with clean up or anything". So it uses the same Customize on the page as Home and Voyages, the round's schedule is set where the Bosun is shown, and the Bosun can be talked to beside the work as First mate can.

**The Bosun works through a Ship's own rules too, on any Ship.** 24 December. The owner asked how Marlotte does on "Build size and speed" and "File line size and other type of things we discussed", and said: "These are also things Bosun should work through on any ship. How much are we adhering to the rules of the ship".

Measured that day on `main`: no limit for file size, function length, build size or build time had been written down, and nothing checks one. `workspace/browser/development.ts` went from 900 lines on 16 December to 5,168. 24 code files are over 1,000 lines, and 139 functions over 100.

First mate's engineering limits from this, for this Ship: a new file stays under 500 lines and a new function under 100; a file already over does not grow. They were to start once this version had landed; the check, `scripts/check-limits`, has in fact held them in `main` since the morning of 24 December. Splitting the largest files is still the first work after this version, because every open branch changes them. They are meant to be Ship rules that Marlotte's Engine keeps and the Bosun measures, with the trend shown in the app. Limits for build size and time follow once the Engine records runs.

**Use existing tools where they fit, and make it work for any codebase.** On 24 December 2026, while the check on file and function sizes was being built, the owner wrote: "Feel free to use tools that are already out there - linters, static analysis, etc. Im open to building our own but there might be things we can leverage that already do this". And: "Well remember that this needs to be adaptable for any ship which means any language/codebase". So a Ship's rule names a command and Marlotte reads its result. For this Ship, Lizard measures functions. Marlotte's own part is holding the limits.

**The owner's own PC before a paid service, to take work off this Mac.** 24 December. The owner asked whether Vercel Sandbox could take work off the machine and what it would cost, then: "Damn nevermind. i would rather use my gaming PC I have sitting in my basement". So no paid service is used for this. Nothing is set up yet, and connecting the PC needs its details and the owner's own yes. Building and testing the Mac app stays on a Mac.

Measured that day: the button and app tests of one landing take about 24 minutes in all, one after another. They haven't been tried on Windows or Linux.

**The tests themselves have to get faster.** 24 December, about the 24 minutes above: "This is the exact thing we have to solve. Your an AI model, there has to be a better way to do this other than 'offloading the work elsewhere'". Then: "Either way we need to fix the problem. if offloading is a solution thats fine but once again this is painful." So the time a change waits for its tests is cut first, and the owner's PC is extra.

**Tasks page, first try.** 24 December. "I have no way to search the tasks". "Keyboard navigation doesn't work at all (its a prototype so I would at least expect the real version to work)". "When I click the page column and get the nice card, there is no way to jump to that page". "When I select a bunch of tasks, I should get more options than just ask first mate. Bulk delete, mark complete, move, etc".

**A wrong quiz answer is a disagreement to resolve.** 24 December, on the pull request guide: "When im wrong on a quiz, what is the follow up action from that. It means there is a misalignment and we need a way to resolve that. Either my understanding was wrong and I just need to learn or the work was done incorrectly and missed a requirement we actually wanted". So a wrong answer leads somewhere: the owner learns it, or the work goes back with what was wanted. First mate's proposal, being drawn: "Makes sense now" or "That's not what I want", with the decision the behaviour came from beside it. It applies to every quiz.

**This Mac and Routines, first try.** 24 December. This Mac: "Some layout issues - add a block button misaligned and overlap on the builds and tests title" and "Clicking make a round now is not clear the round started". Routines: "This is half baked - how do I make a new routine" and "The layout of the routine itself is bad, I can't follow it or skim quickly to find out what happens during the routine."

**Marlotte is multi provider and multi harness.** Owner ruling, 24 December: "Marlotte is multi provider/harness. Absolutely unacceptable", after seeing the new message box: "You built this to only support Claude didn't you?" They were right. The app's crew sessions, permission choices, model list, questions, plans and sign-in are written for Claude Code alone, though the crew role and [first mate communication](contracts/first-mate-communication.md) hold "across providers", and the 10 December ruling calls Gemini a third agent CLI, after Claude and Codex. First mate built it that way and did not say so. First mate's plan: one boundary between Marlotte and any agent CLI, Claude Code behind it unchanged, Codex as the second, each showing only what it can really do. It is part of the coming version, not a later one. A program is to check that no provider is named outside its own adapter.

**What a quiz answer is compared with.** First mate, 24 December, from the owner's question what follows a wrong answer ("Either my understanding was wrong and I just need to learn or the work was done incorrectly and missed a requirement we actually wanted"). An answer is judged by the plan and the decisions, never by the code. If the answer agrees with the plan and the work doesn't, the owner is right and the work missed something: the quiz says so and offers to send it back. If the answer differs from the plan, it shows what was agreed and offers to learn it or change it. If neither the plan nor a decision says, nobody decided it, and the owner decides then. A gap between plan and work is recorded whatever is answered. The owner has not yet seen this.

**The work under way leads a long Voyage.** Owner, 24 December, after a clip of the long phased Voyage in `design/long-voyage`: "The long voyage looks pretty good, but it looks like there is an opportunity to somehow show the active work more prominently and then the full plan that has been worked on if I want to see it." So what is being worked on now comes first, and the whole plan is there when asked for. To be drawn, then built after the first version.

**Tabs and Pages, settled later the same day (one thing, see below).** Owner, 24 December: "I like the new tabs, does first agent have the ability to create any tabs and pages they want? What's the difference between a tab and a page? Can I rearrange the content of a tab? Should we align the two?" First mate recommended aligning them and asked.

**A Voyage that is really a Mission.** Owner, 24 December: "How does a really long voyage turn into a mission? Like when we're planning and first mate is like oh this is more of a mission with 3 voyages." So First mate should see this while planning and propose it. How the split is shown and agreed is to be drawn. Nothing is split without the owner's word.

**First mate's design choices, 24 Dec 2026** (within delegated authority; the owner may change them)

- **What First mate doesn't understand changes nothing.** Where the owner writes in their own words and Marlotte turns it into something (a plan's step, a routine, a filter, a setting), words it couldn't read never become one. It says so once, keeps the words in the field, and offers examples or a question. What it left out is named with a true reason, and a proposed change shows what the owner wrote beside what it became. Found by reviewers in the prototypes: "Never mind" became a new step in a plan, and "mine" a filter with no results.
- **A long Voyage opens on the active work.** Overview starts with who is working, on what and what comes next. The Plan tab opens at today, with finished work folded into one line and later work below. This answers the owner's note that active work should be more prominent, with the full plan there when wanted.

**Who has to review a pull request.** Owner, 24 December, on the pull request prototypes: "one thing that always is a pain is when we have a multiple codeowners assigned to review a PR. So I'll open one across multiple team owned parts of the code. GitHub assigns reviewers round robin based on the team in the codeowners file. So after a minute the PR has 3 teams tagged with specific folks from each team. I need to know what team and who specifically I need to talk to for reviews on the PR." So a pull request says, for each review it still needs, which team it is for, which person was picked, and what part of the change is theirs. To be drawn in `design/pull-requests`, for the version after this one. Reading team membership from GitHub may need more than the approved read of pull requests, checks and deployments; if it does, that is asked for separately.

**The Engine may refuse planned work that breaks an enforced rule.** Asked on 24 December "May Marlotte's Engine refuse to accept planned work that breaks a rule you've chosen to enforce?", the owner answered: "Yes, with every rule only watching at first". So every rule starts on watching, which records what it would have refused and stops nothing. Only the owner turns a rule to enforced, one at a time, and the owner can let any one piece of work through with the reason kept. It comes after the version being finished now. The upgrade to stored data that it needs is not covered by this answer and is asked for separately.

**A shared canvas in Pages, for later.** Owner, 24 December: "I would love if Pages had some kind of canvas where I could kind of create mural-like diagrams. So we have the diagramming and the charting and graphing work that we did, but it would be really cool if there was a collaborative canvas that I could work with agents on. It needs to have all the features, like diagramming features and stickies and everything that Miro has." The owner asked for this to be logged and planned for, without detail yet. It is not in the version being finished now, and nobody is assigned. Two things to carry into the plan: the owner and the crew work on the same canvas, whichever agent a crew member runs on, and it starts from the graphs and diagrams work, so there is one way to draw. "I dont like the little stickies" was said about notes left on the app's screens; stickies on a canvas are asked for here.

**After this version: a real crew, then less for the owner to do, then the phone.** 24 December. The owner asked for "an analysis of everything we have done in this session and what gaps there might be in marlottes feature set to support this kind of collaboration". First mate's answer proposed this order, and the owner said: "I agree with your analysis."

1. **A real crew.** Several crew members at once, more than one of a role, each in their own copy of the project; reviewers who did not write the work; and a queue in the Engine that keeps them from overloading the Mac and tests work together before it lands.
2. **Less for the owner to do.** Pictures and clips in the conversation, saying who checked them; First mate sorting what waits, settling its own and never asking twice; the Decisions page; a page of what First mate may do without asking; a Later list for the Ship.
3. **The phone.** See clips, answer questions, approve. It opens Marlotte beyond the Mac, so it needs its own security design and its own yes from the owner.

**Every planned role, not only an Engineer.** The owner: "We had already had multiple crew roles planned so I'm not sure how just an engineer landed." [Product terminology](design/product-terminology.md) names seven roles: First mate, Navigator, Bosun, Carpenter, Lookout, Surveyor, Quartermaster. `desktop/own-role.cjs` can start two, First mate and Engineer, and Engineer is not one of the seven. The two were what the first working conversation was connected to on 23 December, and nobody carried the rest over. The names in use also differ: designs show an Inspector, and this repository's own crew has a UX Principal and Architecture. One list is to be proposed to the owner before it is built.

**Helpers show in the org chart as temporary crew.** The owner: "I can see subagents showing up under the org chart as kind of like contractors or whatever the themed equivalent of that would be. And they're only temporary and we don't need to manage them, but they're visible." So a helper shows under the crew member who called it, while it works, with no set-up and nothing to manage. Working name: deckhands.

**Work on the other gaps starts now.** 24 December. After agreeing with the analysis and its order, the owner said: "The other gaps need closed as well. Let's get to work on those". First mate reads this as: design all of them now, side by side, and build each once it is reviewed. The version being finished keeps its place at the front of the Mac's queue and takes none of them in. Opening Marlotte to the phone, and any change to how data is stored, still each need the owner's own yes.

**The groups in a long turn are named by what First mate said it was doing.** Shown the [tool calls prototype](design/tool-calls/README.md) at 76bbc278 on 24 December 2026, and asked whether its words or the kind of action should name the groups, the owner answered: "Yes, its words". The cost they were told: First mate's short remarks between actions become those names and stop being messages of their own, so once the turn is done they are read by opening the card. Not said: whether the trail stays when a turn is done, and whether to build it. When First mate says nothing between actions, the prototype groups by kind, because there are no words to use.

**Tool calls should look like Marlotte's own.** On 24 December 2026, after the first prototype at 76bbc278, a log card with a lantern and a line of marks: "Im not going to lie, i was expecting something a bit more unique to marlotte". Shown the work drawn as a course on a chart, with the lantern at its head and crew on courses of their own: "You're on the right track. I don't like the look of the "path" though". The path was a thin line with flags, ticks and rings. That path is turned down. Shown three other paths, as lights, a ribbon and stars: "The direction is right but I'm not sold on any of them. Also the video doesn't show me start of a call to deep into a call". Of a map of islands that grew by a dot for each action: "It looks like I'm looking under a microscope at bacteria. Hell nah". All of those are turned down. A film of this work runs unbroken from the first action to deep in the turn. Shown the project's painted sea with Marlotte's sails: "Closer but takes up too much room. Also it should use the selected ship from the customization per ship and voyage", and "What happens when there are like 5 subsets or crew running?" So the card is small, it shows the Voyage's or the Ship's own ship, and any number of crew share one row. Nothing here is yet an approval to build.

**The working card looks good, and messages between work were asked for.** On 24 December 2026, of the film of the ship card at 19b2288b: "Yes, this looks good, but what happens when you have a bunch of tool calls and then immediately followed by like a message from the agent and then a bunch more tool calls? And so you have these kind of like chain things happening. I want to see what that looks like in a thread." The prototype now shows it.

**The working card with messages between work is approved.** On 24 December 2026, of the film of the [prototype](design/tool-calls/README.md) at 9498fac2: "Looks great!" The film showed messages between stretches of work, First mate's short remarks staying in the thread as the names of folded lines, the list opened while work goes on, one line for the whole turn with the crew counted apart, and a failure that was never put right. The owner was not asked about each of these by itself. They have not said when to build it in the app.

### Looking back over what was shown (24 Dec 2026)

Nick: "There needs to be a more efficient way in Marlotte to playback. [...] you continue working while I'm away and I need to scroll through walls of text to find anything relevant for me to look at. The options are to ask you if I need to see anything or a better option is a way to scroll through assets that have been presented (links, images, videos, pages). Needs you is a good way for the first mate to mark something I need to look at but not for me just looking back at work that has been done recently".

- Marlotte needs one place to scroll through what the crew has shown: pictures, clips, links and Pages. It is for looking back, and is apart from Needs you, which stays for what waits on Nick.
- Known before this, and not enough: "While you were away" in the approved notifications design, news in words that isn't built yet, and "Since you looked" on Home, which waits for A-011.
- First mate's reading: it is designed on top of crew showing their work, so what was shown is gathered from the same record, for any agent. It comes after the version being finished.

**The next step after looking back: what was shown, tied to what it is about.** Nick, the same day: "I really can't emphasize enough the next evolution of that is being able to organize those assets to decisions, [requirements] and the areas. Being able to organize all of that data and sift through what is stale, what is relevant and related to something's not only huge for me but for agents. We talked about blocks and how if we can build the UI around blocks that contain everything you might need, you can even have it link to assets and external sources."

- Direction: what is shown, decisions, requirements, areas, Pages, steps, pull requests and outside sources are tied to each other. Nick and any agent can ask of one thing what relates to it, what still holds and what is stale.
- Blocks are how a person and an agent meet it: a block carries what it needs, with links to what was shown and to outside sources. This joins the idea of a UI system of whole blocks, and recipes, which are recorded above.
- First mate's reading: areas, decisions, databases, recipes and Page blocks each have links and a word for stale of their own today. One design for all of them comes before any of their storage is built, so links are stored once. A storage change still needs Nick's yes.
- Nick, on this: "these independent pieces are great, but bringing it all together is what is going to make Marlotte stand out". So it is judged by one piece of work followed from the question to the result and back again later, in the screens there are, and not by a new screen of its own.
- Found on 24 December, read in the source: the ruling that finished quiz answers become Ship decisions is not met yet. The app keeps an answer as a decision of its Voyage only. The Engine has `decisions.save`, which takes such an entry as its source, and no app code on `main` calls it. The branch `desktop/slice-decisions` has most of both halves, unfinished and untested: saving a quiz answer as a decision, and First mate reading what is decided and being refused a question already answered. First mate's order: it is the first work after the version being finished, together with First mate reading a Ship's decisions before a quiz. Answers given before then stay in their Voyages, and most can be saved from there. One without a record on this Mac of the owner’s own press needs a press from them first, and whether a finished Voyage still offers that is not checked yet.

### Tabs and Pages are one thing, and a plan the owner changes is recorded in their name (24 Dec 2026)

First mate asked both in one prompt, and Nick answered each with a press.

**Tabs and Pages.** "Should I make them the same thing, so you can rearrange any tab and turn any Page into a tab?" Nick: "Yes, same thing". This settles the question about tabs and Pages above.

- A tab is arranged the way a Page is, and any Page can become a tab.
- It comes after the version being finished. The concept and its words go into [product terminology](design/product-terminology.md) with the design. Any stored-data change it needs is asked separately.

**A plan's steps.** "When you change a plan's steps yourself, may Marlotte record the new plan in your name?" Nick: "Yes, in my name".

- It covers only steps Nick changes themself. A change by First mate or another crew member is recorded as theirs.
- `docs/fleet/api.md` lists the owner's writes from the desktop, and a plan is not among them. That text changes with the build. If the build changes a contract's guarantee, it gets an amendment first, for which this is the owner's authorization.

**Codex.** Asked whether their ChatGPT account has credits and whether automatic top-up is on, Nick answered "I have a subscription". Whether there are credits, or a top-up, is still unknown. A live Codex try still needs Nick's yes by name.

### Who reviews for which team is shown as data, without guesses (24 Dec 2026)

Nick, on the clip of "who to talk to" on a pull request: "I don't like The Who to talk to. Lots of probably and the teams read as prose instead of structured data." On reading who is in each GitHub team: "My organization stuff is in my work computer so no you can't read it yet from here."

- Teams, people and where each review stands are shown as structured fields, in the pull request, the block and the list, and not as sentences.
- Nick, a little later: "Armada classic could detect the teams and people for reviews look at that codebase on how to do it". First mate had read the sentence about the work computer as a no. It is about this Mac: their organization can only be reached from the work computer.
- Read in Classic's source: for each team asked to review, it reads that team's member list with the GitHub sign-in on the machine, and puts each person under the first asked team that lists them. Marlotte does the same, read only.
- First mate's reading: "probably" goes. Someone in two asked teams is shown on both until their review says which. Where the sign-in may not read teams, the teams and the people stand unmatched and Marlotte says what is missing.

**The crew hears about its own pull requests.** 24 December, on the new team table: "Team table looks better." Then: "Also when a PR in a voyage gets comments or fails CI does Marlotte automatically let the crew member that opened it know or fallback to first mate?"

- State that day, read in the source: no. The code that reads pull requests, checks and discussion exists (`crates/marlotte-github`), but nothing in the app or the Engine uses it, and no design covered telling the crew.
- Armada Classic does it, read in its source and its docs: a failed check, a conflict, a merge and a reviewer's comment are each told once to the one Job that holds the pull request.
- First mate's reading: Marlotte does the same. The crew member whose step the pull request belongs to is told, on any agent. If they can't take it, First mate is, and says who has it now. The Voyage shows what came in and who is on it.
- First mate's reading: a comment is what somebody said, passed on as a quote, and never an instruction to the crew. A question about what the owner wants goes through First mate to the owner. Nobody answers on GitHub in the owner's name.
- Not settled: pushing a fix to GitHub by itself. The approval above covers reading only, so it needs its own yes.

**Pull request news has to be right, quiet and cheap.** Owner, 24 December: "Classic notified incorrectly though. It was flaky at determining failed CI checks and would be noisy. Marlotte needs to do better and be more efficient with it". This replaces "Marlotte does the same" in the entry above: who is told stays, how a failure is decided does not come from Classic.

- Read in Classic's source and history at f8d4860887: a cancelled or outdated check counts as failed; which check decides goes by a name (`ci`), and without one every check decides; until 2 December a word it didn't know counted as failed; a failure was told while the run was still going and again at each rerun.
- First mate's reading: a failure is news only when GitHub's own rules require the check, it ended as failed on the newest commit, and the run is over. Cancelled, outdated, skipped, still running and unknown are never a failure, and unknown is shown as unknown.
- First mate's reading: a check that fails on the base branch too isn't blamed on the crew member. It is told once for the Ship.
- First mate's reading: a program decides all of this. No agent is started and no log is read until a failure stands.
- First mate's reading: it is tried on the recorded history of real pull requests first, then runs without telling anyone, and starts telling the crew when it has raised no false alarm.

**The crew has seven roles, and their temporary helpers are deckhands.** Owner, 24 December, after the clip of `design/whole-crew` (3218fa90), asked "Shall I use these seven role names, and 'deckhands' for the helpers?": "Yes, use those role names and deckhands".

- The roles: First mate, Navigator, Carpenter, Lookout, Surveyor, Quartermaster and Bosun. Any role can run on any agent.
- Engineer becomes Carpenter, Inspector becomes Lookout, and UX Principal and Architecture become Navigator, each with its own brief.
- An existing conversation with Engineer carries on under the new name. Nothing stored changes.
- First mate's reading: the names arrive together with the whole crew, after the version being finished now.

**Every deckhand gets a face of its own.** Owner, 24 December: "I think we can do better with the deckhand UI. We have the character creator that lets us just randomize a character so we could use that for deckhands and design a deckhand with a bunch of combinations of hair styles and stuff to make each one unique so we don't burn tokens doing it in real time when they start up".

- This replaces the row of words and a dot for a deckhand in `design/whole-crew`.
- One deckhand is designed and drawn once, with hair, headwear, clothing and colours that combine. The app picks the combination from the deckhand's own id, so no agent is asked, it costs no tokens, and the same deckhand looks the same after a restart.
- The creator already works this way: a seed and a table of traits give the same drawing every time (`docs/design/prototypes/voyage-creators/core.js` on `desktop/life`).
- First mate's reading: this covers using the creator's drawing for deckhands, in the version that brings the whole crew. The creator's own screens still wait for the owner's yes.

**The deckhand is the swab.** Owner, 24 December, shown a Highland calf (A) and a swab (B) with 24 faces each, and First mate's recommendation of B: "Agreed".

- The swab is a small round thing that is nearly all hair. Its outline tells one deckhand from another at chart size, and nobody takes it for one of the seven crew members.
- "Swab" names the drawing only. In the app the word is "deckhand".
- It still gets the crew's fur texture and warm light.

**What was drawn gets built.** Owner, 24 December, on the list of what the version being finished lacks: "That's absolutely bonkers. That's a ton that will be missing." Then, leaving for six hours: "let's make progress on all of it to get it working in the app".

- New designs stop until what the owner has already seen and liked works in the app. The list they answered: decisions, crew, Codex, pull requests, Pages (databases, graphs and diagrams, file snippets, canvas), tasks, Voyage settings and phases, sidebar, areas and rules, This Mac and routines, looking back and linking, characters and tool calls, phone, updates.
- First mate's reading: this covers building and landing those in the app. It doesn't cover the separate yeses already named for a change to their stored data, a GitHub write, phone access, a signing key, a paid service or replacing their installed app. Those are built on branches with throwaway data and asked for once.
- The version being finished stays first and doesn't grow.

**Pull requests may be added to the stored data.** Owner, 24 December, asked "May I add both to Marlotte's stored data in one upgrade, in the version after this one?": "Yes I don't care".

- "Both" is what First mate named beside that question: which GitHub repository this Ship uses (corrected in the next ruling: a Ship can have several), and First mate's pull request guides with the owner's quiz answers and what they have read. These are schemas 12 and 13, as one upgrade.
- A copy of the data is made first. An older Marlotte can't open the data after the upgrade.
- It goes into the version after the one being finished, never into this one.
- First mate's reading: this yes is for these two additions. Writing to GitHub, reading names and teams there, and other additions to the stored data keep their own yes.

**A Ship can have several repositories, and chosen folders in one.** Owner, 24 December, correcting the ruling above: "A ship can belong to multiple repos and specific folders in a repo. We covered that during onboarding planning".

- This was already accepted: [WE-F09](architecture/working-environment.md), its WE-T12 and [A-003](amendments/A-003-working-environment.md). The pull request work was built for one repository per Ship and missed it.
- What gets stored: each of the Ship's repositories with an identity of its own, the folders chosen in it (none chosen means all of it), and guides that name their repository. The one-repository form is never put on the owner's data.
- First mate's reading: the yes above, with this correction, covers storing that. It doesn't settle what a crew member may reach when only a folder is chosen (K10 in [the source map](SOURCES.md#open-conflicts)), which still needs an amendment.
- The app on `main` gives a Ship one folder on this Mac, and the crew's working copies and accepted work use it. Changing that is its own piece of work, not part of pull requests.

**First use of the practice copy.** Owner, 25 December: "so far it feels really good. So minor UX stuff like alignment, empty states and duplicate information showing on home or when reviewing the plan for a voyage." And: "The default split state when planning the voyage feels odd now that I used it."

- This reopens how First mate stands beside a Voyage while it is being planned. It doesn't reopen tabs, or First mate beside the work once a plan is under way. What replaces the default isn't settled.
- First mate's reading: these go into the first update after the version being finished, which doesn't grow.

**Plans cover more than the happy path.** Owner, 25 December: "When planning a voyage we must think of everything not just happy path." They pointed to a planning skill, deep plan, to learn from: "The purpose is to understand how we can better plan voyages in Marlotte, not rebuild what they have done."

- What to learn, and a proposal: [Planning for more than the happy path](design/planning-depth/README.md).
- One approval for each plan, and a quiz only when it matters, both stay.

**Each Ship says how often it asks for a go-ahead.** Owner, 25 December, asked about skipping deep plan's go-ahead for every step: "For go ahead I can see some ships I want to go ahead on each step. Developing Marlotte I'm a bit more loose".

- A Ship can ask before every step, or once for the whole plan. The Marlotte Ship asks once.
- This replaces "one approval for each plan" as the only way. The plan itself is still approved first, in every Ship.
- First mate's reading: it is the Ship's usual for when a step starts, "when you say" or "after the step before", as the step settings design already draws it (`design/step-settings`). A Voyage or a single step can differ. A new Ship asks once unless the owner chooses otherwise, and is asked about it when the Ship is set up.

**The crew may change pull requests.** Owner, 25 December: "I never only approved reading from GitHub. Maybe indirectly but agents should be able to make changes to PRs".

- The limit came from First mate's wording. The question of 23 December ended with "and nothing else", and the "Yes" to it was then read as a wish for reading only. This replaces that limit, and "Not settled: pushing a fix to GitHub by itself" under the crew hearing about its own pull requests.
- First mate's reading: the crew may push commits to a pull request's branch, change its title and description, and answer comments, on any agent. The Voyage shows each change and who made it.
- First mate's reading: a comment posted under the owner's sign-in says which crew member wrote it, so a teammate never takes it for the owner's own words. This replaces "Nobody answers on GitHub in the owner's name".
- First mate's reading: merging, approving a review, closing a pull request and force pushing were not named. They stay the owner's until they say otherwise.
- What a pull request's comments say is still information for the crew and never an order. A failure still has to be shown to be real before anyone acts on it.

**Playbooks for the crew come right after the planning change.** Owner, 25 December, asked how Marlotte uses skills to help agents. First mate proposed short playbooks that an agent opens only when it needs one, and asked: "Should I make playbooks the next piece after the planning change". The owner: "Yes".

As proposed to them:

- Marlotte has its own, such as planning a big goal, asking good questions, fixing a bug, reviewing a design and breaking work into Voyages. A session's starting instructions only name them and say when to open each.
- A Ship has its own, such as how it releases or writes tests. The owner can read and edit those as Pages.
- There is one copy of each, opened through a Marlotte tool, so every agent gets the same one whatever its provider. Nothing is added to the owner's project or their own skills folder.
- What must always hold is checked by a program. A playbook only teaches.
- The planning method moves first. Its plans and the tokens used are compared with keeping it in the starting instructions.

First mate's reading: it comes after the version the owner will install and doesn't delay it. Keeping a Ship's playbooks as ordinary Pages needs no new storage; if the build finds that it does, that is asked separately. A playbook written by a crew member, or changed by one, counts for a Ship only once the owner has kept it. Lessons from the owner's corrections could go into these, and are a separate piece that isn't decided.

**Functionality first, and rare cases become follow-ups.** Owner, 25 December: "I want you to focus on delivering functionality. Prioritize edge cases properly. We don't need to hold everything up for what if the app restarts while my Mac is updating and lightning strikes my house. Document it as a follow up (voyages need this ability) and move forward".

- First mate's reading, for what holds a version up: work or words lost, or something wrong shown or done, in ordinary use. Ordinary use includes quitting, reopening, stopping, sending back and two jobs at once. A case that needs several unlikely things together is written down as a follow-up, and the version goes on. A review marks each finding as one or the other.
- **The core tenets still hold.** The owner, straight after: "Don't sacrifice our core tenants of the ship". So how rare a case is never excuses breaking one of these: saved work is never lost, overwritten or undone silently; only the owner's own approval counts as theirs; the app shows the true state and never claims a check that didn't run; secrets stay out of logs and commits; any agent can be used, whatever its provider; a consequential change gets an independent review; required checks run and pass. What can wait is a rare case where Marlotte stops, asks, or needs a second try, and says so.
- **A Voyage can hold follow-ups.** The owner and any crew member can write one down, with where it came from and why it can wait. It stays in view on the Voyage, holds nothing up, and can become a step, a Voyage of its own, or be dropped. This takes in "findings outside the step are parked" in [what else deep plan can teach Marlotte](design/planning-depth/beyond-planning.md).
- This replaces that proposal's rule that open findings must be settled before a Voyage closes. Open ones are listed when it closes and stay findable.

**The app has to carry what the owner and First mate do in this conversation.** Owner, 25 December: "the point of using the app is to perform what we're doing here in the app. So I need to be able to use the mobile version for when I'm away from my Mac." and "Decisions like adding graphs should be an easy click of the button in the app."

- **A yes is one press.** When First mate needs the owner to decide, the app shows what is asked, what each answer leads to, and buttons. It works for anything in the Ship, inside a Voyage or not. Today First mate can only ask on a Voyage. First mate's reading: whether graphs go in is the first question to ask this way. These words don't answer it.
- **The phone moves up.** First mate's reading: it comes right after one-press decisions, follow-ups and playbooks, ahead of joining the other built pieces, and it starts with what the owner does from their phone today: see what waits, look at pictures and clips, answer, and write to First mate. The phone design had writing last. It now belongs to the first version that can answer.
- The three yeses in the phone design (`docs/design/phone` on `design/phone`) for opening anything beyond this Mac still stand, one at a time. Its security work isn't skipped.
- How to judge a piece of work from here: would the owner still need this conversation for it?

**Marlotte's own work belongs in its Engine as Missions and Voyages.** Owner, 25 December: "Would graphs be a voyage? How does the list you gave me align with missions and voyages and steps? I assume you're using the engine to track all of this already?"

- It wasn't. First mate kept the order of work in this file, in Git branches and in a private note. In the crew's Engine the First mate role isn't allowed to read or write Voyages, and First mate worked around the gap instead of raising it.
- First mate's reading: each item on the list becomes a Voyage with its steps, grouped in Missions, and a repository file is no longer where the order of work lives. This starts in the installed app as soon as the owner agrees to install it.
- Graphs is a Voyage. The work left is to join it to the current version, check it, and accept it. Approving its plan is the owner's yes.

**One Marlotte, one Engine.** Owner, 25 December, after First mate answered with yet another separate copy: "Are you fucking kidding me? Do you know what dogfooding means????" and "Stop setting up separate marlottes. The marlotte engine you use should be the same marlotte engine used when you give me the app to use."

- First mate and the crew do Marlotte's work in the owner's own Marlotte, on the Engine that app runs. The work list, decisions, plans, results and follow-ups live there and nowhere else.
- No new separate Marlotte is set up for the crew's work or for the owner to try. An update goes into the one app and keeps its data.
- First mate's reading: automated tests still use their own throwaway data, so that a test can't touch the owner's work. First mate's own tries of a new build happen in the one app, as real work.

**This session's First mate holds the role in the app, then hands over.** Owner, 25 December: "So you will hold the first mate role in the ship in the app. Once we're ready to start using the app full time from my Mac and phone you can resign and we will start a new first mate."

- One First mate for the Ship at a time. Until the handover, the First mate who works from the Claude Code session holds it, on the app's own Engine.
- First mate's reading of when it hands over: the owner says so, once they can do their whole day's work with the crew from the Mac and from the phone.
- The successor starts from what the Ship holds: Missions, Voyages, plans, decisions, follow-ups and Pages. What it would need from the old conversation is a gap to close before the handover.

**Nothing is private to First mate, and what can't surface in the app is a problem to report.** Owner, 25 December: "Remember the goal is that I'm working in the app. Things need to surface to me in the app conversations or voyages and if it can't it's a problem." and "Nothing should be private to you. If I resign you and start a new first mate they shouldn't have to dig for details from your session".

- When the Engine or the app can't do something this work needs, First mate says so at once and it becomes a Voyage or a follow-up.
- Questions, follow-ups, plans and the state of work are written where a successor and the owner find them: in Marlotte once the new build is installed, and until then in the crew's startup files.
- The test before a handover: a fresh First mate, given nothing but those, briefs the owner correctly.

### How a Voyage page looks, and two things from the Claude app (25 December 2026)

- **The look.** The owner called the first follow-ups list "such a bad attempt" and said of a step's row on the overview, with its number, small face and one gray line, "I hate the look of this". Neither goes out as it was. A UX review starts from the whole screen at phone width, before its words. The redrawn list, Now and Next are with the owner and not yet approved.
- **Marking up a picture.** The owner wants to draw on a picture in a conversation and send it back with a comment.
- **Moving in a conversation.** While scrolling up, a small control takes them to their previous message, and one at the bottom takes them back to the end.

### The phone moves up (25 December 2026)

The owner asked: "Would it be possible to give me a link to view the new app from my phone? Like use the phone version first?"

- The phone's version comes before the pieces that were queued ahead of it.
- The phone reaches the Mac through a Cloudflare Tunnel. Asked about Tailscale, the owner said: "No I thought we were using cloudflare" and "Tunnels". The proposal on `design/phone` recommended Tailscale and is replaced on that point.
- Marlotte itself listens on the Mac only. The address is public, so Cloudflare Access and Marlotte's own pairing both stand in front of it.
- The owner said yes on 25 December to opening their own Marlotte to their phone, once the connection has passed its security review, with the sign-in limited to one email address. For now it uses a domain the owner already has, and the `cloudflared` already on the Mac.
- The phone shows the app itself. The owner turned down a sample with made-up data: "Why are you giving me a sample?"

Decision history · [A-003](amendments/A-003-working-environment.md) · [A-004](amendments/A-004-engine-terminology.md) · [A-007](amendments/A-007-documentation-governance.md) · [A-008](amendments/A-008-first-mate-communication.md)
