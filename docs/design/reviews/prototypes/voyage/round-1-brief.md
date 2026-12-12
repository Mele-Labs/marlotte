> Imported from `marlotte-craftsmanship-review/rounds/round-1-brief.md` in the Voyage prototype's independent review archive, kept outside the repository (archive sha256 `e553d26e93ce36e8a0fca6dc01aa1247ea349cdaed80bdfe00d62f53dc157db7`).
>
> - Source sha256: `fc4507f4e50217ad30f4eee6ef67ceabf0ccfa0cc090bb46a945d2e01aded42a`
> - Import: curated: named lines redacted
> - Removed: local paths on line 8, 9, 10, 12, 15, 17, 19: the home folder written as `~/`, and the reviewer's scratch folder as `<reviewer scratch>/`
> - Status on import: evidence only: prototype review records, not UX review records and not design authority (see [README.md](../README.md)). Links to renders, screenshots, validation logs and scripts point into the archive and do not resolve here

# Round 1: brief sent to the reviewer (verbatim)

---

Independent visual review of a disposable browser prototype of Marlotte after a craftsmanship correction pass. Judge the rendered compositions, not the source. Tests passing does not waive a visual finding.

The standard (owner-approved, read all three first):
- <reviewer scratch>/craft/craftsmanship/ADDENDUM.md (contracts DC01–DC09)
- <reviewer scratch>/craft/craftsmanship/ACCEPTANCE.md (checks DC-A01–DC-A11)
- <reviewer scratch>/craft/craftsmanship/specimens.html and the regression examples in .../craftsmanship/before/*.webp

Also read the repo's review guide: ~/Development/marlotte/docs/design/ux-review.md and docs/design/editorial-restraint-amendment.md. Note: the craftsmanship addendum is also in open PR #17 as docs/design/craftsmanship-addendum.md, not on main.

Rendered evidence (open each PNG with Read and look at it):
- Matched before/after, 1440x900, scenario at t=30s: ~/Development/marlotte-prototype/screenshots/before/{midnight,fieldnotes}-{overview,conversation,workspace,consultation,review,engine}.png versus the same names in ~/Development/marlotte-prototype/screenshots/after/
- After-only states (no before exists for these): in screenshots/after/: *-consult-summary (review-and-submit with one answer), *-workspace-selected (inspector shown), *-focus-nav (keyboard focus on a nav row), *-hover-block (hover controls on a workspace view), *-conversation-details (Voyage details rail toggled on), *-narrow1024-* and *-narrow1180-* (overview, review, engine, consultation, workspace).
- Live: the prototype is served at http://127.0.0.1:8793/index.html. URL params: ?theme=midnight|fieldnotes&view=overview|conversation|workspace|consultation|review|engine&t=<seconds 0-42>. If you want your own renders, a headless Chromium is at ~/Library/Caches/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-mac-arm64/chrome-headless-shell and node's playwright is importable from <reviewer scratch>/pw (see proto.js there as an example). Render headless only; never bring a window to the front. Write any renders you make to <reviewer scratch>/review-renders/.

Scope limits: the top dark "Prototype, simulated" bar is prototype chrome, not product; judge it only for legibility. Functional scope must not grow; recommend removals and corrections, not new features. The prototype app is ~/Development/marlotte-prototype/{index.html,app.js,data.js,styles.css}; read them only to confirm a rendering cause.

Things I already know and want your view on, not just confirmation:
1. Is the Above Deck vs Below Deck (Engine Room) surface distinction clear enough in both themes, especially Fieldnotes?
2. A click on a workspace view header snaps it to an 8px grid (pre-existing), which can make the canvas scroll horizontally by a few px with the inspector open.
3. At 1024 width the consultation discussion rail stacks below the question, at 240px tall.

Deliver:
- A table: each of DC-A01..DC-A11, verdict (pass / fail / partial / not assessable), and the screenshot file(s) that justify it.
- Findings ranked Blocking / Major / Minor, each with the file, what you saw at which theme and width, and the concrete fix.
- Composition evidence: which renders you actually looked at.
- An overall verdict: approve, approve with fixes, or reject.
Change nothing in the prototype or the repo.

The Logbook, for where you work. Each line stands. The `recall` tool searches the rest.

How the owner works:
- When the person asks what a question or message means, explain it in prose in the thread first. Do not answer with another AskUserQuestion.
- Once the person approves or dismisses a walk or waiting item, do not show it again. They approved the same walk twice and then said "STOP SHOWING ME THIS. I APPROVED IT ALREADY."
- Decide merges yourself once CI is green, except for a visual change: show the person a sketch or screenshot first. They asked "Why did you merge without showing me this change?"
- For UI restyles, the person reviews the running preview at localhost:5373 and critiques the look. They rejected an underline for the selected tab and flagged misaligned curves. Check shape and curve alignment before showing, and expect latitude to rework neighbouring components.
- The person sets when to be asked about context size again: at 303k they chose 'Ask again at 600k', at 301k 'Stay, don't ask again this Job'. Ask only at the limit they set, and not at all after 'don't ask again'.
- When a bug, red test (including one that also fails on main), leftover or Armada/Fleet misbehaviour turns up outside the current work, dispatch a Job for it or report it, and keep working. Do not fix it or dig into it in the current Job.
- Workflow Walk steps are being replaced by previews ("ready to try"); do not add Walk steps. Propose ends on plan approval and Deliver ends at the merge.
- When the person sends a sketch back as unclear, redraw it with `show_sketch` under the same title: simpler, with enough context to read alone and each part labelled in terms they know.
- Give UI real colour and style; do not default to monotone or plain rows. Reuse shared components, such as the shared Job card and PR card and the progress-panel chips, for rows and panels.
- Show the person a walk of visual changes before running tests. They said they had not seen a walk and asked why tests were running.
- The person often reviews from Pocket or their phone, where they cannot open files, links or walk cards. Send screenshots or a sketch that reads on a phone, such as one walk for the work.
- For UI, workflow or feature design, issue triage, or any request whose meaning is unclear, quiz the person with AskUserQuestion before building. Keep asking until your words match their intent or they say stop.
- A walk must show the exact behaviour the person asked about, end to end (including what starts the Job), clicking through to the exact state under review in the Job browser on the mock. Check it against the approved sketch before showing; walks that left things out were rejected.

How the owner works with Jobs, from his Settings. Fleet checks it.
Results: lead every result with a picture through show_sketch, a mock for a screen and a diagram for anything else, with two lines of text under it. The done card says when no picture was shown. The result picture rides on the done card, so it asks no approval of its own.
Questions with options that look different: draw each option as a mock and offer them as pictures, with the parts he might take from one and not another named by data-part.
Answers: ask every question with two to four options, your pick first, a cost on each, one decision a question. A question without options is sent back.
