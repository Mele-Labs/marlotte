'use strict'
// What of a Voyage's work stands accepted now, from its whole journal. Every screen that says "Accepted" asks here.
//
// The Engine's acceptance names an assignment, not the result it was about, and a crew member can report again after
// it. So an acceptance covers one handback: the one the owner had in front of them, which their press kept
// (sitting.cjs), or for a record that is no press of this app's, the one that stood when it was made. A later or
// corrected handback isn't accepted by it.
//
// It is the owner's only with the proof of a press. Any program on this Mac can record as person:owner.
const { createHash } = require('node:crypto')
const { approvalOf, approves, begun, same: alike } = require('./plan-approval.cjs'), { moved, on } = require('./plan-lines.cjs')

const OWNER = 'person:owner'
const isOwner = name => name === 'owner' || String(name).startsWith('person:')
// What a step asked for, as a press keeps it.
const asks = s => createHash('sha256').update(JSON.stringify([s.title, s.outcome ?? ''])).digest('hex')
const who = caller => String(caller).slice(String(caller).indexOf(':') + 1).replace(/@[a-z0-9-]+$/, '')

// Who did what an entry says, as far as this app can know. `pressed(entry)` is the one test of whether the owner did it:
// they pressed that, here, on those words (sitting.cjs). Without it an entry under their name is by someone, and one
// that names them in its text is only what its writer says.
const people = (pressed = () => false) => {
  const outside = x => isOwner(x.caller) && !pressed(x), by = x => outside(x) ? 'someone' : who(x.caller)
  return { own: x => pressed(x), outside, by, named: (name, x) => isOwner(name) && !pressed(x) ? by(x) : name,
    // A crew member's word that the owner did this.
    claims: (name, x) => isOwner(name) && !isOwner(x.caller) }
}

// What a step was when the plan `was` stood, if it promised other things about it then (plan-lines.cjs).
function relined(was, plan, s) {
  const had = was?.body.steps.find(x => x?.id === s.id), then = had && on(was, had)
  if (then && plan && moved(then, on(plan, s))) return { title: then.title, outcome: then.outcome, lines: then.lines ?? [] }
}

// Whether a step that hasn't started again said something else, or was dropped, in any plan since `then`, the one its result came
// under. It is done again, so nobody accepts that result or sends it back. 'plan' while the owner has yet to approve it.
function redoing(all, pressed, then, s) {
  if (!then || begun(s) || !approvalOf(all, pressed)) return
  const at = p => { const x = p.body.steps.find(x => x?.id === s.id); return x && on(p, x) }, was = at(then)
  if (was && all.some(p => p.kind === 'plan' && p.seq > then.seq && !(at(p) && alike(at(p), was)))) return approves(all, pressed)(s) ? 'now' : 'plan'
}

// `pressed(entry)` says whether it is a press made in this app, and `saw(entry)` what was on show at it, as [{ handback, step }].
function open(all = [], { pressed = () => false, saw = () => [] } = {}) {
  const replaced = new Map()
  for (const x of all) if (x.supersedes && !replaced.has(x.supersedes)) replaced.set(x.supersedes, x.seq)
  const stands = x => !replaced.has(x.id), stood = (x, seq) => x.seq < seq && !(replaced.get(x.id) < seq)
  const about = (kind, id) => all.filter(x => x.kind === kind && x.body.assignment === id)
  const newest = id => about('handback', id).filter(stands).at(-1), { by } = people(pressed)

  // What an acceptance was about, and whether it is the owner's.
  function read(record) {
    const backs = about('handback', record.body.assignment)
    if (pressed(record)) {
      const shown = saw(record), now = newest(record.body.assignment)
      if (shown.length) return { own: true, shown, on: backs.find(h => h.id === now?.id && shown.some(s => s.handback === h.id)) ?? backs.find(h => h.id === shown.at(-1).handback) }
      // A press from before that was kept can only have been about the one result there was to accept.
      const could = backs.filter(h => h.seq < record.seq && !all.some(r => r.kind === 'return' && r.body.handback === h.id && r.seq < record.seq))
      if (could.length === 1) return { own: true, shown, on: could[0] }
    }
    return { own: false, shown: [], on: backs.filter(h => stood(h, record.seq)).at(-1) }
  }

  const { claims } = people(pressed)
  // The acceptance that counts for an assignment. The owner's own press stands, whatever was recorded over it. A crew
  // member saying the owner accepted it is no acceptance of theirs, so it closes nothing: `claimed` gives that.
  function of(id) {
    const records = about('acceptance', id), mine = records.filter(pressed)
    const record = mine.filter(x => !mine.some(y => y.supersedes === x.id)).at(-1) ?? records.filter(x => stands(x) && !claims(x.body.accepted_by, x)).at(-1)
    if (!record) return undefined
    const back = newest(id), found = read(record)
    return { record, ...found, back, covers: back?.id === found.on?.id }
  }
  const claimed = id => about('acceptance', id).filter(x => stands(x) && claims(x.body.accepted_by, x) && read(x).on?.id === newest(id)?.id).at(-1)
  // Whether the Engine takes no send-back of it any more: it asks only whether any acceptance stands.
  const final = id => about('acceptance', id).some(stands)

  const plans = all.filter(x => x.kind === 'plan' && Array.isArray(x.body.steps))
  const highest = list => list.reduce((a, b) => a && a.body.revision > b.body.revision ? a : b, undefined)
  const planAt = seq => highest(plans.filter(p => stood(p, seq))), stepAt = (id, seq) => planAt(seq)?.body.steps.find(s => s?.id === id)
  const plan = highest(plans.filter(stands))
  // The work a step stands on: the newest given out for what the step asks for now, or the newest of all. What was
  // reported before that is history, which nobody accepts or sends back any more.
  const same = (s, x) => { const was = stepAt(s.id, x.seq); return !was || (s.outcome ? was.outcome === s.outcome : !was.outcome && was.title === s.title) }
  function deciding(id) {
    const works = all.filter(x => x.kind === 'assignment' && x.body.step === id && stands(x)), s = plan?.body.steps.find(s => s?.id === id)
    return (s && works.findLast(x => same(s, x))) ?? works.at(-1)
  }
  const sentBack = h => all.some(r => r.kind === 'return' && r.body.handback === h.id && (stands(r) || pressed(r)))
  const redo = s => { const work = deciding(s.id), back = work && newest(work.id); return back && !sentBack(back) ? redoing(all, pressed, planAt(back.seq), s) : undefined }
  // Whether a check that failed still counts against a result: any since it, or of what it handed over, until an
  // independent one of the same work passes.
  function failing(works, work, back) {
    const made = [...(back.body.commits ?? []), ...(back.refs ?? []).filter(r => r.kind === 'commit').map(r => r.id)]
    const checks = works.flatMap(a => about('verification', a.id)).filter(stands), own = [work.body.holder.role, who(back.caller)]
    const clears = (c, f) => c.seq > f.seq && c.body.assignment === work.id && c.body.exit_code === 0 && c.body.independent &&
      ![c.body.run_by, who(c.caller)].some(r => own.includes(r)) && (!made.length || made.includes(c.body.candidate))
    return checks.some(f => f.body.exit_code !== 0 && (f.seq > back.seq || (f.body.assignment === work.id && made.includes(f.body.candidate))) &&
      !checks.some(c => clears(c, f)))
  }

  // What the owner accepted this work for, when the step has other words or lines now. Those on show at the press, where kept.
  function reworded(s, work) {
    const got = of(work), taken = got?.own && got.covers && got.back, other = taken && relined(planAt(got.record.seq), plan, s)
    if (!taken || other) return other ? { ...got, ...other } : undefined
    const kept = got.shown.findLast(x => x.handback === got.back.id)?.step, was = stepAt(s.id, all.find(x => x.id === work).seq)
    if (kept ? kept === asks(s) : was && (s.outcome ? was.outcome === s.outcome : !was.outcome && was.title === s.title) && asks(stepAt(s.id, got.record.seq) ?? {}) === asks(s)) return undefined
    const then = kept ? plans.flatMap(p => p.body.steps).find(x => x?.id === s.id && asks(x) === kept) : [stepAt(s.id, got.record.seq), was].find(x => x && asks(x) !== asks(s))
    return { ...got, title: then?.title, outcome: then?.outcome }
  }
  // Whether an accept pressed on this result, for these words of its step, would change nothing.
  function settled(id, words) {
    const got = of(id), s = plan?.body.steps.find(s => asks(s) === words)
    return !!got?.own && got.covers && !(s && reworded(s, id))
  }

  // A step that was done and is under way again, with no result since it was started again.
  function again(s) {
    if (!['queued', 'running'].includes(s.status)) return false
    const was = plans.map(p => [p.seq, p.body.steps.find(y => y?.id === s.id)?.status]), done = was.findLastIndex(([, status]) => status === 'done')
    const from = done < 0 ? undefined : was.slice(done + 1).find(([, status]) => ['queued', 'running'].includes(status))?.[0], work = deciding(s.id)
    return from !== undefined && !(work?.seq > from) && !(work && newest(work.id)?.seq > from)
  }

  // Whether the owner accepted what this step of the plan ends in, for what it asks now, and nothing has gone wrong since.
  function step(s) {
    if (!['running', 'done'].includes(s.status) || again(s)) return false
    const works = all.filter(x => x.kind === 'assignment' && x.body.step === s.id && stands(x)), work = deciding(s.id)
    const got = work && of(work.id)
    if (!got?.own || !got.covers || !got.back) return false
    return !reworded(s, work.id) && !sentBack(got.back) && !failing(works, work, got.back)
  }

  // The steps of the plan whose newest result waits for the owner. `was` is what was accepted before it, or for other words.
  const waiting = () => (plan?.body.steps ?? []).flatMap((s, i) => {
    if (again(s) || redo(s)) return []
    const works = all.filter(x => x.kind === 'assignment' && x.body.step === s.id && stands(x)), work = deciding(s.id), back = work && newest(work.id)
    if (!back || sentBack(back)) return []
    const got = of(work.id), was = got ? got.covers && !reworded(s, work.id) ? undefined : got : works.filter(a => a.seq < work.seq).map(a => of(a.id)).findLast(g => g?.on)
    return got && !was ? [] : [{ n: i + 1, title: s.title, by: by(back), was }]
  })

  // Who has a step in hand: given to them for what it asks now, and not handed back since it was last started.
  // Whether they are at work on it is for the app to say, which sees their sessions.
  const inHand = () => (plan?.body.steps ?? []).filter(s => s?.status === 'running').flatMap(s => {
    const work = deciding(s.id), holder = work?.body.holder
    if (typeof holder?.role !== 'string' || !stepAt(s.id, work.seq) || !same(s, work) || !(again(s) || (!newest(work.id) && !of(work.id)))) return []
    return [{ role: holder.role, ...(holder.alias === undefined ? {} : { alias: holder.alias }), ...(holder.provider === undefined ? {} : { provider: holder.provider }) }]
  })

  return { of, read, inHand, sentBack, newest, deciding, claimed, final, reworded, settled, again, redo, step, plan, waiting, accepted: () => !!plan?.body.steps.length && plan.body.steps.every(step) }
}

// Whether a step's newest result was sent back, and how many of those still say running from before that.
const wasSentBack = (work, s) => { const given = work.deciding(s.id), back = given && work.newest(given.id); return !!back && work.sentBack(back) }
const returned = work => (work.plan?.body.steps ?? []).filter(s => s?.status === 'running' && !work.again(s) && wasSentBack(work, s)).length

// The steps of a plan that the owner hasn't approved as they are now: those that started all the same, by title, and those
// whose result was sent back. One they accepted just as it is now is neither. Those sent back did start with their word, and only their new words wait. `again` are the others that
// were started before, or have a result, and are done again for their new words.
function unapproved(all, given, book) {
  const work = given.length ? open(all, book) : undefined, steps = given.filter(s => !work.step(s)), redone = steps.filter(s => wasSentBack(work, s)), early = steps.filter(s => begun(s) && !redone.includes(s))
  const did = s => !!work.deciding(s.id) || all.some(x => x.kind === 'plan' && x.body.steps?.some(y => y?.id === s.id && begun(y)))
  return { redone, early: early.map(s => s.title), again: steps.filter(s => !redone.includes(s) && !early.includes(s) && did(s)).map(s => s.title) }
}

// What First mate is told of started steps, as they are in a new plan that sends them back to wait for the owner. `all` is
// from before it.
function halted(all, steps, book) {
  if (!steps.length) return {}
  const work = open(all, book), done = steps.filter(s => work.plan.body.steps.some(x => x.id === s.id && work.step(x))).map(s => s.title)
  return { stopped: steps.map(s => s.title), stop: 'These had started. Their words or lines changed, so they wait for the owner again. Stop any work on them.',
    ...(done.length ? { accepted_before: done, again: 'The owner had accepted these. Once they approve the change, they are done again. If the change needs no new work, put these back as they were and give the line to a step still to come.' } : {}) }
}

// The steps of `next`, a plan about to be recorded, that a plan before it sent back to wait for their new words or lines and
// that it puts back just as they were done. Each is done again, whatever the plan had called it, so it starts nothing and nobody
// is given it. That is so where the owner accepted that work and none on the step since, or where its result still waits for
// them, nothing newer was given out and they never approved the change. One set waiting with its words as they were stays so.
// `said` is what First mate is told.
function restored(all, next, book) {
  const plans = all.filter(x => x.kind === 'plan' && Array.isArray(x.body.steps)), at = (p, id) => { const s = p?.body.steps.find(x => x?.id === id); return s && on(p, s) }
  const stopped = s => { const n = plans.findLastIndex(p => begun(at(p, s.id)) && alike(at(p, s.id), on(next, s))), after = n < 0 ? undefined : n + 1 < plans.length ? at(plans[n + 1], s.id) : on(next, s); return after && !alike(at(plans[n], s.id), after) }
  const back = next.body.steps.filter(s => s.status === 'waiting' && stopped(s)).map(s => ({ ...s, status: 'done' }))
  if (!back.length) return { steps: [], said: {} }
  const steps = next.body.steps.map(s => back.find(b => b.id === s.id) ?? s)
  const work = open([...all, { ...next, id: 'next', kind: 'plan', seq: all.at(-1).seq + 1, supersedes: plans.at(-1).id, body: { revision: Infinity, steps } }], book), waits = new Set(work.waiting().map(w => w.n))
  const given = id => all.filter(x => x.kind === 'assignment' && x.body.step === id), ok = approves(all, book.pressed, next)
  const accepted = back.filter(s => { const mine = work.deciding(s.id); return work.step(s) && !given(s.id).some(x => work.of(x.id)?.record.seq > work.of(mine.id).record.seq) })
  const waiting = back.filter(s => waits.has(steps.indexOf(s) + 1) && ok(s) && given(s.id).at(-1).id === work.deciding(s.id).id)
  return { steps: [...accepted, ...waiting], said: {
    ...(accepted.length ? { accepted_again: accepted.map(s => s.title), as_accepted: 'These are just as the owner accepted them, so they are done again without new work. Stop any work on them.' } : {}),
    ...(waiting.length ? { result_waits: waiting.map(s => s.title), as_reported: 'These are just as they were when their result was reported, so it waits for the owner again, without new work.' } : {}) } }
}

module.exports = { halted, restored, open, returned, unapproved, asks, people, OWNER }
