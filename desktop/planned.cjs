'use strict'
// Where each step of a Voyage's plan stands in its journal, for handing steps over (handover.cjs) and for putting what
// was accepted into the project (landing.cjs).
const { approvalOf, approves, named, paused, same } = require('./plan-approval.cjs')
const acceptance = require('./acceptance.cjs'), { stepsOf } = require('./plan-lines.cjs')

const MATE = 'first-mate'
const LIVE = ['waiting', 'queued', 'running']
const line = s => String(s ?? '').replace(/\s+/g, ' ').trim()
// A name in one of Marlotte's own lines, which can't look like one of its notes.
const name = s => line(s).replace(/\[/g, '(').replace(/\]/g, ')')
const who = caller => String(caller).replace(/^agent:/, '').split('@')[0]
const when = x => Date.parse(x?.recorded_at) || 0
const keyOf = (kind, ...of) => kind + ':' + JSON.stringify(of)
const read = (kind, key) => { if (key.startsWith(kind + ':')) try { return JSON.parse(key.slice(kind.length + 1)) } catch { /* not one of ours */ } }

// Where a step of the plan stands with the one who does it. `from` is the entry that last set it going: the plan it
// first waited in with these words and this crew member, or the owner's send-back since. `set` is the plan that gave it
// the state it has.
function planned(all, pressed, saw) {
  const plans = all.filter(x => x.kind === 'plan' && Array.isArray(x.body.steps)).sort((a, b) => a.seq - b.seq)
  const work = acceptance.open(all, { pressed, saw }), ok = approves(all, pressed), { plan } = work
  const approved = approvalOf(all, pressed)?.approved, agreed = approved?.plan.body.steps ?? []
  const stepIn = (p, id) => stepsOf(p).find(s => s.id === id)
  const one = (a, b) => !!a && !!b && same(a, b) && named(a.role) === named(b.role)
  // When each of them last recorded anything here.
  const acts = {}
  for (const x of all) { const at = when(x); if (!(acts[who(x.caller)] >= at)) acts[who(x.caller)] = at }
  // Whether a question the owner has yet to answer is open here.
  const over = new Set(all.map(x => x.supersedes)), asks = all.some(x => x.kind === 'decision' && x.body.status === 'requested' && !over.has(x.id))
  function steps() {
    return (plan ? stepsOf(plan) : []).map((s, i) => {
      const role = named(s.role)
      let from, set, was
      for (const p of plans) {
        const now = stepIn(p, s.id), live = LIVE.includes(now?.status)
        // One that its own crew member takes up again goes on from where it was given to them.
        if (one(now, s)) {
          if (live && !(LIVE.includes(was?.status) && one(was, now)) && !(from && who(p.caller) === role)) from = p
          if (!one(was, now) || was.status !== now.status) set = p
        } else from = undefined
        was = now
      }
      const { work: given, back, why, told } = work.result(s)
      // The owner's words with the step's newest result, whoever made it. They stay for as long as the step says the same and
      // has no newer result, also once it was given out again for them, or put on hold and set waiting.
      const works = all.filter(x => x.kind === 'assignment' && x.body.step === s.id).map(x => x.id), result = all.findLast(x => x.kind === 'handback' && works.includes(x.body.assignment))
      const said = result && all.findLast(x => x.kind === 'return' && x.body.handback === result.id && pressed(x)), wants = said && one(stepIn(plans.findLast(p => p.seq < said.seq) ?? plan, s.id), s) ? said : undefined
      const returned = back ? all.findLast(x => x.kind === 'return' && x.body.handback === back.id && pressed(x)) : wants
      if (why === 'again' && from && told.seq > from.seq && who(told.caller) !== role) from = told
      if (returned && !(from?.seq > returned.seq)) from = returned
      // A report leaves the step running, so running from before the owner sent it back says nothing of now.
      const runs = s.status === 'running' && !(from === returned && returned && !(set?.seq > returned.seq))
      // Sent back by another program, which is no word of the owner's, and yet there is nothing left to accept.
      const lost = why === 'sent' && !returned ? all.findLast(x => x.kind === 'return' && x.body.handback === back.id) : undefined, reported = back && (!why || lost) ? back : undefined
      // Marked done with nothing reported, since the owner approved the plan: they have been shown no result.
      const bare = s.status === 'done' && !back && !(returned && returned === from && !(set?.seq > returned.seq)) && !!role && role !== MATE && set?.seq > (approved?.entry.seq ?? Infinity)
      return { n: i + 1, step: s, role, from, set, runs, given, back, returned, result, wants, reported, lost, bare, accepted: !!back && work.step(s), word: back && work.of(given.id)?.record, ok: ok(s),
        // Whether they have it to do: it waits or is under way, or was sent back since it stopped.
        wanted: !!from && !reported && (LIVE.includes(s.status) || from === returned && returned.seq > (set?.seq ?? 0)) }
    })
  }
  // Accepted, and since taken out of the plan by `dropped`. The words are the last the plan had for it.
  function left() {
    const ids = new Set(all.filter(x => x.kind === 'assignment').map(x => x.body.step).filter(id => id && !plan?.body.steps.some(s => s.id === id)))
    return [...ids].flatMap(id => {
      const given = work.deciding(id), got = given && work.of(given.id), n = plans.findLastIndex(p => stepIn(p, id)), dropped = plans[n + 1]
      return got?.own && got.covers && dropped ? [{ step: { ...stepIn(plans[n], id), status: 'done' }, dropped, given, back: got.back, accepted: true, word: got.record, ok: true }] : []
    })
  }
  return { plan, approved, agreed, acts, asks, paused: paused(all, pressed), steps: steps(), left: left(), words: (entry, id) => entry.kind === 'plan' ? stepIn(entry, id) : undefined }
}

module.exports = { planned, MATE, LIVE, line, name, who, when, keyOf, read }
