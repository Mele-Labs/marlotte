'use strict'
// Whether the owner approved a Voyage's plan, read from its journal. First mate's tool asks (tools-server.cjs) with one
// decision that names the plan's entry, so an answer is always about exactly that revision. When the plan is recorded
// again before they answer, the question is asked again of the new entry in the old one's place: there is only ever one.
const decision = require('./decision-text.cjs')

const OWNER = 'person:owner'
const APPROVE = 'Approve', CHANGES = 'Ask for changes'
const QUESTION = { question: 'Approve this plan?', choices: [{ choice: APPROVE }, { choice: CHANGES }] }
const mate = caller => /^agent:first-mate(@|$)/.test(caller)
// What the plan is, however its steps stand.
const step = ({ status, ...s }) => JSON.stringify(s)
const work = plan => plan.body.steps.map(step).join('\n')

const asks = x => x.kind === 'decision' && x.body.status === 'requested' && mate(x.caller) && x.body.question === QUESTION.question && x.body.options?.join() === [APPROVE, CHANGES].join() && !!x.refs?.length

// The last such question, from where it was first asked (`asked`) to how it stands (`now`): with `answer` once settled,
// `plan` the revision it is about and `from` the last one the owner answered before it. `current` is the plan in force.
function approvalOf(all) {
  const byId = new Map(all.map(x => [x.id, x])), next = new Map(all.filter(x => x.supersedes).map(x => [x.supersedes, x]))
  const planOf = q => q.refs.map(r => byId.get(r.id)).find(x => x?.kind === 'plan')
  const rows = all.filter(x => asks(x) && !(x.supersedes && asks(byId.get(x.supersedes) ?? {})) && planOf(x)).map(asked => {
    const chain = [asked]
    while (next.has(chain.at(-1).id)) chain.push(next.get(chain.at(-1).id))
    const now = chain.at(-1), q = chain.findLast(asks), settled = now.body.status === 'resolved'
    return { asked, now, chain: chain.map(x => x.id), plan: planOf(q), options: q.body.options,
      // The owner's own, or what First mate says they told it, with their words.
      ...(settled && (now.caller === OWNER || (mate(now.caller) && now.body.source)) ? { answer: decision.readAnswer(q.body.options, now.body.resolution), mine: now.caller === OWNER } : {}) }
  })
  const last = rows.at(-1)
  if (!last) return
  return { ...last, from: rows.slice(0, -1).findLast(r => r.answer)?.plan, approved: rows.findLast(r => r.answer?.choice === APPROVE),
    current: all.filter(x => x.kind === 'plan' && !next.has(x.id)).reduce((a, b) => a && a.body.revision > b.body.revision ? a : b, undefined) }
}

// Whether a step of the plan in force waits for the owner's approval. What they approved before carries on.
function unapproved(all, id) {
  const a = approvalOf(all), now = a?.current?.body.steps.find(s => s.id === id)
  if (!now || a.answer?.choice === APPROVE) return false
  // Asked for changes, and it has been changed since without a need to ask again.
  if (a.answer && work(a.current) !== work(a.plan)) return false
  return !a.approved?.plan.body.steps.some(s => step(s) === step(now))
}

module.exports = { asks, APPROVE, CHANGES, QUESTION, approvalOf, unapproved, work, step }
