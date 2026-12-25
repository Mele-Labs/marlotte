# Paper test of the planning proposal

25 December. Three goals, each planned twice: as First mate is told to plan at `53e345c28`, and under [the proposal](README.md) as it stood before this test. The plans under the proposal are shown as they read now, after the corrections and a UX review. The code was read for each, so the situations are real.

**This is a weak comparison.** One agent wrote both plans and had read the proposal first. The first goal's "today" plan is the real one from the owner's practice Voyage, written by First mate. The other two "today" plans are this agent's. No live First mate was tested, nothing was timed, and no plan was carried out. Paths below are at `53e345c28`.

| Goal | Caught, and missed by today's plan | Noise | Words the owner reads before approving |
|---|---|---|---|
| Design lab | 5 | 6 | 109, then 176 |
| Say the number of steps once | 0 as proposed. 1 once corrected, by the crew | 0, as nothing was asked | 21, then 21 |
| Delete a Page for good | 7 | 3 | 49, then 162, and one more question |

The words count step titles, results and the two lists, after the corrections. The first draft of the design lab lists nearly doubled its length. Two lines are left of six: two repeated a step, one was an unanswered question, and one changed what a step gives.

## 1. Design lab

**Today:** the practice plan. Three quiz questions, then:

1. *The lab and its catalogue.* You open Design Lab from the sidebar, find any of the app's real components by family or search, and see its states in both themes at three widths, without your own appearance changing.
2. *Design a new component.* You press New component, describe it, and the crew's takes open in the lab, where you can leave notes and ask for another round.
3. *Build the one you pick.* Build this on a take starts a Voyage to build it, and the finished component shows up in the catalogue.

**Under the proposal:** the same three questions and steps, with a corrected second and third result and two lists of one line each. [The prototype](plan.html) shows it whole.

| Caught | How it is known | Where it ended |
|---|---|---|
| Step 3 promises something that can't be true when it is accepted. The app carries its components inside its own bundle, so a new one appears only after an update | Read: `desktop/package.mjs:59`, `:329` | Step 3's result |
| Build this starts a Voyage that needs an approval of its own | Read: `desktop/plan-approval.cjs:2-4` | Step 3's result |
| Nowhere is agreed for keeping the takes. A result's evidence takes pictures and videos, not interactive pages | Read: `desktop/result-media.cjs:16` | The first part of step 2 |
| Showing the lab outside development builds was put off, and only the crew were told | Seen in the practice Voyage | What this won't do |
| A take fails, or Marlotte closes partway | Inferred | If something goes wrong |

For the crew, on the Page: a phone-width sample needs a frame of its own, because the stylesheet has 70 rules that follow the window's width and not the sample's. `desktop/artifact.cjs` shuts a take off from the app's own styles, so it carries a copy that can go stale.

**Noise:** an empty search, many components, two crew members at once, who can see the lab, what it costs, and how anyone notices that it stopped working. All true and none changes the owner's yes.

## 2. Say the number of steps once

Above the steps a waiting plan says "3 steps" (`workspace/components/journal.ts:1935`), and beside Approve it says "3 steps" again (`workspace/components/plan-approval.ts:72`).

**Today, and under the proposal:** one step, no quiz. *Say the number of steps once.* A plan that waits for you says how many steps it has beside Approve only.

The proposal adds nothing to a small change, so it caught nothing. Yet there is something to catch. Once a plan has changed after an approval, the words beside Approve leave the number out, and once it is approved they are gone. Removing the upper line everywhere would leave no number at all. That is for whoever builds it to look at, not for the owner to read. So one line was added for the crew, and none for the owner.

## 3. Delete a Page for good

The owner pasted a password into a Page and wants it gone.

**Today:** two questions. Pages are archived and never deleted by an earlier decision, so should that change? May First mate delete too, or only you? Then:

1. *Delete a Page for good.* On an archived Page you press Delete for good and confirm, and the Page is gone from Marlotte with all its earlier versions.
2. *Links say it was deleted.* Where a plan or a message linked to the Page, you see that it was deleted.

**Under the proposal:** a third question, "What has to be gone: the Page and its versions, or every copy Marlotte keeps, backups too?" Then:

1. *Find every copy.* You get a short list of each place a Page's words are kept, and which of them can be cleared.
2. *Delete a Page for good.* Marlotte asks you before it changes how it stores Pages, and makes a copy of your data first. Then, on an archived Page, you press Delete for good, see which copies will stay, that one included, and confirm. Every other copy is then gone.
3. *Nothing brings it back by accident.* Links say the Page was deleted, and an unsent draft of it can't quietly become a new Page.

> **If something goes wrong**
> - Marlotte closes while a Page is being deleted. The Page stays hidden, and deleting finishes when you open Marlotte again.
>
> **What this won't do**
> - Bring back a deleted Page. Deleting is permanent. Only archived Pages can be deleted.
> - Take back what the crew already read. It went to the agent's service. Change any password that was in it.
> - Open your data in an older Marlotte. Older versions can't read it after this change.

[How it looks](renders/plan-delete-1200-midnight.png).

| Caught | How it is known |
|---|---|
| "Gone from Marlotte" would be false. Every save's receipt keeps the words too, and an answer to a repeated call keeps them for 90 days | Read: `crates/marlotte-engine/src/store.rs:696`, `:104`, `crates/marlotte-engine/src/retention.rs:23` |
| The copy made before an upgrade holds the Page as well | Read: `crates/marlotte-engine/src/store/upgrade.rs:3` |
| The store itself refuses to delete a version or a receipt, so the stored format has to change | Read: `crates/marlotte-engine/src/store.rs:672` |
| An older Marlotte then can't open the data | Read: `crates/marlotte-engine/src/store.rs:1116` |
| A draft of a Page that is gone can be saved as a new Page | Read: `desktop/pages-main.cjs:223-226` |
| What a crew member read has left the Mac | Inferred |
| Closing partway, as drafts are files outside the store | Read: `desktop/pages-main.cjs:13` |

**Noise:** nothing there yet, slow or many, and how it is turned off.

This is the goal where the proposal earned its place. Today's plan would have promised something false about a password.
