'use strict'
// What of a Voyage's plan the owner approved, read from its journal. The one rule: a step starts only while its exact
// words, what must be true when it is done and the lines about it under the plan (plan-lines.cjs) are in the plan the owner last approved by their own press, and no plan
// since has been without it: dropping a step ends its approval. `approves` is the only place that decides it. The tool that records a plan asks it (tools-server.cjs), and so does the page.
//
// First mate asks with one decision that names the plan's entry. The owner's press names the plan they had in front of
// them too, so an answer is always about exactly that revision, whoever wrote it and whether or not it was asked about.
const decision = require('./decision-text.cjs'), { bare, on, stepsOf } = require('./plan-lines.cjs')

const OWNER = 'person:owner'
const APPROVE = 'Approve', CHANGES = 'Ask for changes'
const QUESTION = { question: 'Approve this plan?', choices: [{ choice: APPROVE }, { choice: CHANGES }] }
const mate = caller => /^agent:first-mate(@|$)/.test(caller)
// What the plan is, however its steps stand. The Engine gives a step's fields back in its own order.
const work = plan => stepsOf(plan).map(s => JSON.stringify([s.id, s.title, s.outcome ?? '', s.role ?? '', s.needs ?? [], bare(s.lines)])).join('\n')

// The steps that some plan recorded after this one was without, by id. One of them that is there again was dropped and
// came back. Saving a plan again, moving its steps or changing their words drops nothing.
const dropped = (all, plan) => { const later = all.filter(x => x.kind === 'plan' && x.seq > plan.seq); return new Set(plan.body.steps.map(s => s.id).filter(id => later.some(p => !p.body.steps.some(s => s.id === id)))) }
// Whether `now` is still the plan `was`, so that what the owner said to the one stands for the other.
const still = (all, was, now) => work(was) === work(now) && !dropped(all, was).size

const asks = x => x.kind === 'decision' && x.body.status === 'requested' && mate(x.caller) && x.body.question === QUESTION.question && x.body.options?.join() === [APPROVE, CHANGES].join() && !!x.refs?.length

// Whether the answer `x` is about a plan: `question` is the last one asked before it, and `plan` the plan it names. An
// answer to something else put in the question's place says nothing of the plan. Pressed on the plan itself, it does.
const ofPlan = (x, question, plan) => asks(question) || x.body.question === QUESTION.question && !!plan

// The last such question, from where it was first asked (`asked`) to how it stands (`now`), and `current`, the plan in
// force. `covers` is every entry of all of them, and `answers` is everything the owner said to any of them, oldest first, each with the `plan` it is about, and
// `answer` the last when the question stands on it. `approved` is the last approval. `pressed(entry)` says whether an
// entry is the owner's own press: an approval that isn't counts as none.
function approvalOf(all, pressed) {
  const byId = new Map(all.map(x => [x.id, x])), next = new Map(all.filter(x => x.supersedes).map(x => [x.supersedes, x]))
  const planOf = x => x?.refs?.map(r => byId.get(r.id)).find(p => p?.kind === 'plan')
  const rows = all.filter(x => asks(x) && !(x.supersedes && asks(byId.get(x.supersedes) ?? {})) && planOf(x)).map(asked => {
    const chain = [asked]
    while (next.has(chain.at(-1).id)) chain.push(next.get(chain.at(-1).id))
    return { asked, chain }
  })
  const last = rows.at(-1)
  if (!last) return
  const options = last.asked.body.options, now = last.chain.at(-1)
  const answers = rows.flatMap(({ asked, chain }) => chain.flatMap((x, i) => x.body.status === 'resolved' && x.caller === OWNER && ofPlan(x, chain.slice(0, i).findLast(y => y.body.status === 'requested'), planOf(x))
    ? [{ ...decision.readAnswer(options, x.body.resolution), entry: x, asked, plan: planOf(x) ?? planOf(chain.slice(0, i).findLast(asks)) }] : []))
    .filter(a => a.choice !== APPROVE || pressed(a.entry)).sort((a, b) => a.entry.seq - b.entry.seq)
  return { asked: last.asked, now, chain: last.chain.map(x => x.id), covers: rows.flatMap(r => r.chain.map(x => x.id)), plan: planOf(last.chain.findLast(asks)), options, answers,
    answer: answers.find(a => a.entry === now), approved: answers.findLast(a => a.choice === APPROVE),
    current: all.filter(x => x.kind === 'plan' && !next.has(x.id)).reduce((a, b) => a && a.body.revision > b.body.revision ? a : b, undefined) }
}

// With their lines where they were read with them, as stepsOf gives them.
const same = (a, b) => a.id === b.id && a.title === b.title && (a.outcome ?? '') === (b.outcome ?? '') && bare(a.lines).join() === bare(b.lines).join()
const named = role => String(role ?? '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
// The same work for the same crew member. Given to somebody else, a step hasn't started.
const alike = (a, b) => same(a, b) && named(a.role) === named(b.role)
// Whether the owner approved a step as it is worded now, for whoever does it now. One that no longer waits for a step it
// needed would start before they expect it, so it is theirs to approve again. One that waits for more isn't. Its lines are
// those of the plan in force, or of `next`, which is about to be recorded.
function approves(all, pressed, next) {
  const { approved, current } = approvalOf(all, pressed) ?? {}, plan = approved?.plan
  if (!plan) return () => false
  const gone = dropped(all, plan), agreed = stepsOf(plan)
  return step => !gone.has(step.id) && agreed.some(s => alike(s, on(next ?? current, step)) && (s.needs ?? []).every(id => step.needs?.includes(id)))
}

// Whether the last thing the owner said to the plan is to change it. What was started goes on, and nothing new starts.
const paused = (all, pressed) => approvalOf(all, pressed)?.answers.at(-1)?.choice === CHANGES
const begun = s => ['queued', 'running', 'done', 'failed'].includes(s?.status)
// Whether a started step goes on as it was. One recorded as done before steps named anybody is still done when it gets a name.
const goesOn = (was, step) => alike(was, step) || was.status === 'done' && !was.role && same(was, step)
// Whether recording `step` in the place of `was` starts it. Reporting how started work ended starts nothing.
const starts = (was, step) => begun(step) && !(begun(was) && goesOn(was, step) && (was.status === step.status || ['done', 'failed'].includes(step.status)))

module.exports = { alike, asks, ofPlan, APPROVE, CHANGES, QUESTION, approvalOf, approves, begun, dropped, goesOn, named, paused, same, starts, still }
