# Files and other live blocks in a Page

Status: the owner has approved the file block ([product decisions](../../DECISIONS.md), on `main`). Formatted Markdown, which he asked for next, and the other blocks are proposed. The prototype, pictures and clip use invented data, and nothing here is built in the app or the Engine.

Open [prototype/index.html](prototype/index.html), or watch [the clip](renders/page-blocks.mp4). The strip along the top makes things happen to the code. [Pictures](renders) are in both themes.

## The file block

A quiet line names the file, its lines and its branch, with the code under it. Everything else waits behind one settings button.

| To add it | |
|---|---|
| Type "/" and part of a file's name | The file opens beside the Page. Drag over the lines you want, or use the arrows and Shift |
| Paste a path, `src/charts/tiles.ts:13-23` | Becomes the block. Undo gives the words back |
| Paste a GitHub link to lines | The same, for this Ship's repository, read from this Mac. A link to a commit stays at it |
| Drag an open file's name into the Page | Lands where you let go |

Settings holds the lines, the branch, worktree or commit, the code or what changed, one column or side by side, following or keeping, line numbers and wrapping. Each acts at once.

## When the code changes

The Page keeps a copy of the code you wrote about and its commit. The Engine finds those lines in the newest commit and compares.

| What happened | What you see |
|---|---|
| The lines moved | New line numbers, nothing else |
| The code changed | "Changed since you wrote about it", both versions, who and why. "My words still fit" takes the new code. "Keep the old code" fixes it to its commit |
| The file was renamed | The new name, and what it was |
| The code was removed | The kept copy, marked. If the same lines are in another file it offers that one, and never goes there by itself |
| The branch was merged or removed | The kept copy, with "Follow it in main" |
| The Engine isn't answering | The kept copy and when it was last checked |

## Markdown files

A Markdown file opens **Formatted**, in the Page's look a step smaller, and can't be typed in. **Raw**, where "Side by side" stands, is the block above. Each block keeps its choice.

| | In Formatted |
|---|---|
| Headings | Stay out of the Page's outline |
| Choosing | Whole paragraphs, lists, tables and code, and the foot says which lines |
| Something cut in half | "Part of a table, lines 16–20", with "Show all of it". Rows keep their headings, and code stays code |
| Changes and suggestions | Marked on the words. If it reads the same, it says so and points to Raw |
| Links | A file in the Ship opens beside the Page, at the same branch or commit. A web address is shown first |
| Pictures | The Ship's own show. One from the internet names its site and waits, because loading it tells that site someone opened it |
| HTML, front matter | Text that never runs, and one line of names |

Diagrams stay as code until the graph and diagram library exists. Later, **SVG** could show as its picture, **CSV** as a table, and **JSON** as names and values that fold.

Colors for code are in one file, [blocks-ink.ts](prototype/src/blocks-ink.ts), for pull requests to use too. It knows TypeScript, JavaScript, JSON, CSS, Rust, Markdown and `.env`. Any other language gets no colors.

## Suggestions

You, First mate or a reviewer can suggest a change to the lines shown. Accepting changes no code. It becomes work in the Voyage's plan, and the block says where it stands: in the plan, being made, made but not in main, then "Changed as you accepted" once the Engine finds it there. A waiting one keeps its count when the code changes under it. On a Page outside a Voyage, you choose the Voyage when you accept.

## Secrets and other files

- **Secrets.** If a file's name or contents look secret, its names show and its values never leave the Engine. The Page saves no copy, and this can't be turned off. Detection can miss one, so a file Git ignores also has no copy until you press to keep one.
- **Long.** 28 lines show, with "Show 32 more lines". A selection too long for a Page's 64 KiB keeps only its reference and says so.
- **Pictures** show. Sound and other files show a size. **No access** says the folder is not part of the Ship.

## What is saved

A file or check is fenced code, with the reference on its first line and the copy beneath. A decision is a link holding its words, the form the databases design uses.

````
```ts marlotte:file/src/charts/tiles.ts?lines=13-23&on=main&at=9f31c02
````

Search, history, reading offline and copying all work on the copy. Today's app saves these back unchanged, so blocks need no storage change. Suggestions need a new Engine record, which joins the one upgrade planned after the owner's next copy.

## Other blocks, in order

All share this frame, "/" menu, settings and notice.

| | Block | Where its truth comes from | Why it beats text |
|---|---|---|---|
| 1 | Decision, quoted live | The Ship's decisions | Says when you changed your mind. Old words you keep are marked "Replaced". Its look belongs to `design/decisions` |
| 2 | Check, with its last result | The run and the commit it ran on | A pass on older code reads "Out of date" |
| 3 | Requirement, and whether it is met | Its row in the requirements database | The plan and the list can't disagree |
| 4 | Options to choose from | The question. Your choice becomes a decision | You answer where the reasons are |
| 5 | Diagram that steps | The diagram's text in the Page | One path at a time. Belongs to the library's own session |
| 6 | Picture before and after | Screens saved at two commits | Shows what a diff can't |
| 7 | Folder's shape | The files on a branch | A typed tree goes stale |

1 and 2 are in the prototype. The pull request block comes from `design/pull-requests`.

## Order to build

1. The frame, the saved form and the decision block.
2. The Engine reads a file at a branch or commit, and hides secrets. It reads no files today ([API](../../fleet/api.md)). Needs the question below.
3. The file block, then Formatted, with a tested Markdown reader in place of the prototype's small one.
4. What changed, side by side, and worktrees with uncommitted work.
5. Suggestions, with the storage upgrade.
6. The check block, once the Engine has a runner.

## Question for the owner

**May the Engine read files and Git history, read only, in the folders you add to a Ship?** [K10](../../contracts/fleet.md) leaves this open. Recommended: yes, for those folders and their worktrees only.

## Checked

`prototype/check.cjs` drives 31 cases in hidden Chromium, and a lone copy of `index.html` was used in hidden Firefox 162. Not tested: real history, a large repository, secret detection or a screen reader. Not in the prototype: no access, ignored files, the 64 KiB limit, choosing a Voyage, and Markdown's reference links and footnotes.
