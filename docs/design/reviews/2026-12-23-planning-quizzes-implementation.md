# UX review: planning and quizzes, implementation

| | |
|---|---|
| Date | 2026-12-23 |
| Stage | `implementation` |
| Owning Job | `desktop/slice` builder |
| Build | `desktop/slice` at 26c41d43 |
| Reviewer | `ux-reviewer` subagent |
| Input | The coordinator's message, the branch and its commit message |

## Summary

The quiz feels like First mate asking, inside the Voyage, and not like a form. Changing an answer, asking for changes and the hold all work. The plan itself is where it falls short: what he is approving, what starts and whether he is still needed.

## Verdict

Changes required at 26c41d43. Approved at d744f3fa, with two Minor findings open (see Resolution)

## Findings

### UXR-20261223-planning-quizzes-1: Voyage: it says "Nothing needs you" beside a plan that waits for him

| | |
|---|---|
| Kind | Compliance |
| Severity | Major |
| Surface | Voyage |
| Issue | After he asks for changes and the plan comes back, the plan asks "Approve this plan?". Beside it the Voyage says "Nothing needs you in this Voyage." and "Approve this plan? · Recorded · The plan has changed since". Both lines stay after he approves. Must be fixed before he gets it. |
| Evidence | Staged app: Ask for changes, then the Overview, before and after Approve; 1440 and 390 |
| Authority | `docs/design/principles.md`, true state; an open question has one place |
| User impact | He can't tell whether his approval is still wanted, or whether it counted. |
| Correction | Leave the approval out of the settled list. Say nothing about need while the plan asks. After he approves, "You approved this plan" is enough. |
| Acceptance criteria | With a plan waiting, no line on the Voyage says nothing is needed. After Approve, only one line speaks of it. |
| Design system gap | No |

### UXR-20261223-planning-quizzes-2: Quiz, finished: it never says a plan is coming or ready

| | |
|---|---|
| Kind | Quality |
| Severity | Major |
| Surface | Quiz, finished |
| Issue | "Your answers" says First mate has them, with "Continue with First mate" and "Open Voyage". The plan arrived while he was on that screen, and the screen stayed the same. It is the same after a changed answer puts a step on hold. Must be fixed before he gets it. |
| Evidence | Staged app: finished the quiz and waited until First mate had written the plan; 1440 and 390 |
| Authority | UX review rubric, feedback and next step |
| User impact | The quiz ends on a dead end at the moment he is most curious. |
| Correction | Say "First mate is writing the plan", then "Your plan is ready" with Read the plan as the main button. After a change, name the steps on hold. |
| Acceptance criteria | Staying on that screen, he sees the plan arrive and reaches it in one press. |
| Design system gap | No |

### UXR-20261223-planning-quizzes-3: Approval: it doesn't say what starts, or who does it

| | |
|---|---|
| Kind | Quality |
| Severity | Major |
| Surface | Approval |
| Issue | The box says only "First mate starts once you approve." Each step's crew member is recorded and not shown. A question he skipped may still be open above, and the box doesn't say the plan was made without it. A step needs only a title, so a plan can arrive as two short titles and be approvable. Must be fixed before he gets it. |
| Evidence | Staged app with four steps that name a crew member; `desktop/tools-server.cjs`, STEP requires only `title`; the builder's pictures of a plan with two titles |
| Authority | `docs/contracts/first-mate-communication.md`, the decision's shape |
| User impact | He is asked to approve work without knowing what he sets going. |
| Correction | Say "Starts with step 1, Show a reminder on the lock screen. Engineer does it." Show who does each step. Name an open question: "Which classes first? is still open." Have the plan tool refuse a step with no outcome, and ask for the Page when the reasons don't fit in the steps. |
| Acceptance criteria | From the plan alone he can say what each step gives him, who does it and what starts first. A plan of titles never reaches him. |
| Design system gap | No |

### UXR-20261223-planning-quizzes-4: Plan: what each step will do disappears once he approves

| | |
|---|---|
| Kind | Quality |
| Severity | Major |
| Surface | Plan |
| Issue | Before approval each step has its result under it. After it, three of the four, and the one in progress, say "Reported by First mate" there instead. A step on hold shows its result again. Must be fixed before he gets it. |
| Evidence | Staged app, before and after Approve; 1440 and 390, both themes |
| Authority | `docs/design/principles.md`, true state; `docs/design/editorial-restraint-amendment.md`, repetition |
| User impact | He can no longer read what is being made, and the same words repeat down the plan. |
| Correction | Keep the result under every step. Say who reported it once for the plan, or only on a step whose state was reported. |
| Acceptance criteria | The result line stays the same through waiting, in progress, on hold and done. |
| Design system gap | No |

### UXR-20261223-planning-quizzes-5: Decided: his approval isn't there, and an answer is folded away

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | Decided |
| Issue | After he approves, Decided still shows "Approve this plan? Chose Ask for changes" and doesn't show the approval. That row also pushes his first quiz answer under "1 earlier decision". |
| Evidence | Staged app after Approve |
| Authority | `docs/design/principles.md`, true state |
| User impact | The list of what he decided leaves out his latest decision. |
| Correction | Keep plan approvals out of Decided, or show the last one. Never fold a quiz answer to make room for one. |
| Acceptance criteria | Every quiz answer is in view, and nothing says he asked for changes as if that were the last word. |
| Design system gap | No |

### UXR-20261223-planning-quizzes-6: Home: First mate's line shows link code

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | Home |
| Issue | "I started [Remind students before class](marlotte:voyage/remind-students-before-class)." It is the first thing Home says after his first goal. |
| Evidence | Staged app, Home, 1440 and 390 |
| Authority | `docs/contracts/first-mate-communication.md`, no internal identifiers |
| User impact | It looks broken. |
| Correction | Show the link's name only. |
| Acceptance criteria | No brackets or addresses in the line. |
| Design system gap | No |

### UXR-20261223-planning-quizzes-7: On hold, and "can't tell": neither says what happens next

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | On hold, and "can't tell" |
| Issue | A step on hold says why, and not who decides or when it goes on. "Marlotte can't tell if First mate got your answers" offers Send and doesn't say whether that could repeat them. |
| Evidence | Staged app for the hold; the staged screens for the other |
| Authority | `docs/contracts/first-mate-communication.md`, the decision's shape |
| User impact | He wonders whether he has to do something. |
| Correction | On hold: "First mate will change the plan and ask you." For Send, say that it won't repeat them, if that is so. |
| Acceptance criteria | Each state says who moves next. |
| Design system gap | No |

### UXR-20261223-planning-quizzes-8: Plan: once approved, a step no longer says who does it

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | Voyage, the plan |
| Issue | Before he approves, each step names its role: Engineer, UX Principal, First mate. After he approves or asks for changes, every step says "Reported by First mate" instead, including the ones in progress. |
| Evidence | Staged app, after Approve and after Ask for changes, 1440 and 390, both themes |
| Authority | `docs/design/editorial-restraint-amendment.md`, repetition |
| User impact | He sees work in progress and can't say who has it. The same grey line repeats on every step. |
| Correction | Keep the role on each step. Say who reported it once, or in the details. |
| Acceptance criteria | Before and after approval, each step names the same person, and no line repeats on every step. |
| Design system gap | No |

### UXR-20261223-planning-quizzes-9: Changed plan: a step that didn't change can show as New and Dropped

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | Approve these changes? |
| Issue | When First mate rewrites the plan and leaves a step's id off, the same step shows twice: "New Tell teachers it is coming" and "Dropped Tell teachers it is coming". He is asked to approve a plan that reads the same. |
| Evidence | Staged app, with a stand-in that sends the step without its id; `plan-approval.ts`, `changes`, which compares ids. Whether a live First mate does this is unknown |
| Authority | `docs/contracts/first-mate-communication.md`, nothing asked that is already decided |
| User impact | He looks for a difference that isn't there. |
| Correction | Match a step with no known id to an earlier one with the same title, outcome and role before calling it new. If nothing differs, don't ask. |
| Acceptance criteria | A plan rewritten in the same words asks for nothing and shows no New or Dropped. |
| Design system gap | No |

## Art direction within DC09

None is changed. The Voyage's picture and First mate's portrait carry the quiz well at both widths.

## Craftsmanship checks

Pictures were taken from the staged app in a hidden window at 1440 by 800 and 390 by 844, in Midnight and Fieldnotes. They are not kept in the repository.

| ID | Result | Screenshot | Viewport | Theme | Component | Finding | Correction |
|---|---|---|---|---|---|---|---|
| DC-A01 | not tested | Not kept | 1440, 390 | Both | Voyage and quiz | Not looked at on its own. |  |
| DC-A03 | not tested | Not kept | 1440, 390 | Both | Voyage and quiz | Not looked at on its own. |  |
| DC-A04 | not tested | Not kept | 1440, 390 | Both | Voyage and quiz | Not looked at on its own. |  |
| DC-A06 | fail | Not kept | 1440, 390 | Both | Voyage and quiz | A repeated sentence under the steps, and a settled line beside a live one. | Findings 1 and 4 |
| DC-A02 | not tested | Not kept | 1440, 390 | Both | Voyage and quiz | Not looked at on its own. |  |
| DC-A05 | pass | Not kept | 1440, 390 | Both | Voyage and quiz | Nothing is wider than the window. |  |
| DC-A07 | not tested | Not kept | 1440, 390 | Both | Voyage and quiz | Not looked at on its own. |  |
| DC-A08 | not tested | Not kept | 1440, 390 | Both | Voyage and quiz | Not looked at on its own. |  |
| DC-A09 | not tested | Not kept | 1440, 390 | Both | Voyage and quiz | Not looked at on its own. |  |
| DC-A10 | not tested | Not kept | 1440, 390 | Both | Voyage and quiz | Not looked at on its own. |  |
| DC-A11 | this review | Not kept | 1440, 390 | Both | Voyage and quiz |  |  |

Corrected 2026-12-24. DC-A01 held a remark about alignment, but it checks for decorative capitals and code type. DC-A03 held a remark about what is read first, which is DC-A06. DC-A03 checks crew portraits and status. DC-A06 already failed, so the remark is dropped. DC-A04 held a remark about what fits at 390, which is DC-A05. DC-A04 checks questions and long answers. DC-A11 said not tested, though this review is that check. No finding's severity and no verdict changed.

## Shared component assessment

- Reused: the Voyage's header and tabs, Home's Needs you, the marks and the buttons.
- Missing shared components: none.
- Bespoke where a shared one exists: none seen.

## Words and composition

- Product terminology: no wrong terms seen.
- Editorial quality: findings 4 and 6.
- Visual composition: the quiz is calm and clear at 1440 and 390 in both themes.
- Interaction quality: findings 1, 2 and 3.
- Editorial pass: the input shows none.
- First mate communication: findings 3 and 7. The messages came from a stand-in.

## Design decisions

- Existing approved requirements applied: the owner's words and the working rules in product decisions, 23 December 2026.
- Proposed refinements (not approved until the owner says so): None.
- New decisions needing the owner's approval: None.

## Validation coverage

| Area | Checked | How | Not checked, and why |
|---|---|---|---|
| Themes | Midnight and Fieldnotes | Pictures of each stage | |
| Widths | 1440 and 390 | Pictures | |
| Interaction states | A goal, picking, own words, skipping, finishing, the plan, its Page, asking for changes, what changed, approving, a restart, changing an answer, a hold | Hidden staged app with a real Engine and a stand-in for Claude. For the hold, the stand-in was told which step to hold | Answering the skipped question after approval |
| Not sent, and "can't tell" | Yes | The builder's `quiz-press.cjs`, run here on the staged screens: 235 passed. Its pictures were read | Not reached in the staged app with a real Engine |
| Assembled composition and long content | A plan of four steps | Same | A long plan |
| Visible copy | All of these screens | Read | |
| Contrast | No | | Not measured |
| Keyboard and focus | Command-Return to answer, finish, ask and save; Return to approve | Same | Choosing with arrow keys worked once; Tab order through the plan was not followed |
| Names and roles | Partly | Labels read at focus | |
| Screen reader | No | | Unverified unless the owner checked it with VoiceOver |
| Text scaling | No | | Unavailable: not honoured yet |
| Reduce Motion | No | | Not tried |

A stand-in took the place of Claude, so nothing here shows a live model. The commands really ran.

## Engineering handoff

1. Findings 1 to 4 before the owner gets it.
2. Finding 6 is small and is the first thing he sees, so it is worth doing with them.
3. Findings 5 and 7 can follow.

## Independence

A subagent of the coordinating session, with its own context. It pressed the staged app itself. It did not build the change. It read the source, the planning test and the coordinator's request, and used its own quiz and plan. The coordinator said a delivery review found that unapproved work could start. That is not covered here.

## Resolution

Rechecked at d744f3fa on 23 December 2026 in the hidden staged app with a real Engine and a stand-in for Claude: a goal, four questions with one skipped, the plan, asking for changes twice, approving as it is, approving a changed plan and changing an answer afterwards. Midnight and Fieldnotes, 1440 and 390.

| Finding | Result |
|---|---|
| 1 | Resolved. Review names no false "Nothing needs you". The wording with a plan open was read in the source and not reached in the app |
| 2 | Resolved. "First mate is working on your plan now", then "Your plan is ready" with Read the plan |
| 3 | Resolved. "Nothing has started. Approve starts step 1, ... Engineer does it." The question he skipped is named there too |
| 4 | Resolved. What each step will do stays. Its role doesn't (finding 8) |
| 5 | Resolved. "You approved this plan." with its time, and all the answers in view |
| 6 | Resolved. Plain words |
| 7 | Resolved. "Getting them twice does no harm" was seen in the builder's pictures. The words for a step on hold were read in the source only |

The builder's `quiz-press.cjs` was run: 283 passed. Contrast and screen reader were not checked. No live model was used.
