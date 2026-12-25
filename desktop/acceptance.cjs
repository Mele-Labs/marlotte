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
const { alike, approvalOf, approves, begun, goesOn, named } = require('./plan-approval.cjs'), { moved, on } = require('./plan-lines.cjs')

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

// A step as a plan has it, with its lines.
const at = (plan, id) => { const s = plan?.body.steps.find(x => x?.id === id); return s && on(plan, s) }

// The plan that last set a step going again after `seq`, its words as they were, until a later one marks it done. One that changed them sets it waiting for that alone.
const going = (plans, id, seq) => plans.findLast((p, i) => {
  const was = at(plans[i - 1], id), now = at(p, id)
  return !plans.slice(i + 1).some(p => at(p, id)?.status === 'done') && p.seq > seq && was && now && alike(was, now) && was.status !== now.status && (now.status === 'waiting' || ['queued', 'running'].includes(now.status) && ['done', 'failed', 'held'].includes(was.status))
})
// Whether a result made at `seq` for the words `was` answers for `now` too. A plan that gives the step other words and itself
// leaves it done or under way hands its result on to them, for the owner to judge. So does marking the step done for them with nothing newer reported.
function answers(plans, id, seq, was, now) {
  const words = [was], said = x => words.some(y => alike(x, y))
  plans.forEach((p, i) => { const had = at(plans[i - 1], id), has = at(p, id); if (p.seq > seq && had && has && !said(has) && (begun(has) && said(had) || has.status === 'done' && had.status !== 'done')) words.push(has) })
  return said(now)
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
  const planAt = seq => highest(plans.filter(p => stood(p, seq)))
  const plan = highest(plans.filter(stands))
  // The work a step stands on: what was given out for it, or reported, last. Everything before that is history.
  const latest = x => Math.max(x.seq, newest(x.id)?.seq ?? 0)
  const deciding = id => all.filter(x => x.kind === 'assignment' && x.body.step === id && stands(x)).reduce((a, b) => a && latest(a) > latest(b) ? a : b, undefined)
  const sentBack = h => all.some(r => r.kind === 'return' && r.body.handback === h.id && (stands(r) || pressed(r)))
  let approval
  // The one place that says whether a step's newest result still stands. It does while the step says what it said when that
  // result came in, whatever plans came between, and nobody was told to do it again: `why` says what ended it. `again`: it
  // was set going again, by the plan `told`. `sent`: it was sent back. `words`: the step says something else. `plan`: the
  // owner approved something else since, and has yet to approve the step as it was. Given out again, it has no result.
  // `reworded` says that it was made for other words than the step has now.
  function result(s) {
    const work = deciding(s.id), back = work && newest(work.id)
    if (!back) return { work }
    const now = on(plan, s), was = at(planAt(back.seq), s.id), told = going(plans, s.id, back.seq), { approved } = approval ??= approvalOf(all, pressed) ?? {}
    const other = () => { const agreed = approved?.entry.seq > back.seq && at(approved.plan, s.id); return agreed !== false && !(agreed && goesOn(agreed, now)) }
    return { work, back, told, why: told ? 'again' : sentBack(back) ? 'sent' : was && !answers(plans, s.id, back.seq, was, now) ? 'words' : other() ? 'plan' : undefined, reworded: !!was && !alike(was, now) }
  }
  // Whether a step's result is no longer the owner's to judge, as it is done again (`now`, `again`) or waits for them to approve the plan (`plan`).
  const redo = s => { const { why } = result(s); return why === 'words' ? approves(all, pressed)(s) ? 'now' : 'plan' : why === 'sent' ? undefined : why }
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

  // What the owner accepted this work for, when the step has other words or lines now. Their yes is to the words on show at the
  // press, where kept, or in the plan there was then.
  function reworded(s, work) {
    const got = of(work), was = got?.own && got.covers && at(planAt(got.record.seq), s.id), now = was && on(plan, s)
    if (!was) return
    const kept = got.shown.findLast(x => x.handback === got.back.id)?.step ?? asks(was), relined = moved(was, now)
    if (!relined && kept === asks(now)) return
    const then = plans.flatMap(p => p.body.steps).find(x => x?.id === s.id && asks(x) === kept)
    return { ...got, title: then?.title, outcome: then?.outcome, ...(relined ? { lines: was.lines ?? [] } : {}) }
  }
  // Whether an accept pressed on this result, for these words of its step, would change nothing.
  const settled = (id, words) => { const got = of(id), s = plan?.body.steps.find(s => s.id === all.find(x => x.id === id)?.body.step && asks(s) === words); return !!got?.own && got.covers && !(s && reworded(s, id)) }
  // A step that is under way again, with no result since it was started again.
  const again = s => ['queued', 'running'].includes(s.status) && result(s).why === 'again'

  // Whether the owner accepted what this step of the plan ends in, and that still stands, and nothing has gone wrong since.
  function step(s) {
    const { work, back, why } = result(s), works = all.filter(x => x.kind === 'assignment' && x.body.step === s.id && stands(x))
    return !!back && !why && !['failed', 'held'].includes(s.status) && !!of(work.id)?.own && of(work.id).covers && !reworded(s, work.id) && !failing(works, work, back)
  }

  // The steps of the plan whose newest result waits for the owner. `was` is what was accepted before it, or for other words.
  const waiting = () => (plan?.body.steps ?? []).flatMap((s, i) => {
    const { work, back, why } = result(s)
    if (!back || why) return []
    const got = of(work.id), was = got ? got.covers && !reworded(s, work.id) ? undefined : got : all.filter(x => x.kind === 'assignment' && x.body.step === s.id && stands(x) && x.seq < work.seq).map(a => of(a.id)).findLast(g => g?.on)
    return got && !was ? [] : [{ n: i + 1, title: s.title, by: by(back), was }]
  })

  // Who has a step in hand: given to them for what it asks now, and not handed back since it was last started.
  // Whether they are at work on it is for the app to say, which sees their sessions.
  const inHand = () => (plan?.body.steps ?? []).filter(s => s?.status === 'running').flatMap(s => {
    const work = deciding(s.id), holder = work?.body.holder
    if (typeof holder?.role !== 'string' || !at(planAt(work.seq), s.id) || !alike(at(planAt(work.seq), s.id), on(plan, s)) || !(again(s) || (!newest(work.id) && !of(work.id)))) return []
    return [{ role: holder.role, ...(holder.alias === undefined ? {} : { alias: holder.alias }), ...(holder.provider === undefined ? {} : { provider: holder.provider }) }]
  })

  return { of, read, inHand, sentBack, newest, deciding, claimed, final, reworded, result, settled, again, redo, step, plan, waiting, accepted: () => !!plan?.body.steps.length && plan.body.steps.every(step) }
}

// Whether a step's newest result was sent back, and how many of those still say running from before that.
const wasSentBack = (work, s) => { const given = work.deciding(s.id), back = given && work.newest(given.id); return !!back && work.sentBack(back) }
const comeBack = work => (work.plan?.body.steps ?? []).filter(s => s?.status === 'running' && !work.again(s) && wasSentBack(work, s)).map(s => s.id), returned = work => comeBack(work).length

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
  return { stopped: steps.map(s => s.title), stop: 'These had started. Their words, their lines or who does them changed, so they wait for the owner again. Stop any work on them.',
    ...(done.length ? { accepted_before: done, again: 'The owner had accepted these. Once they approve the change, they are done again. If the change needs no new work, put these back as they were and give the line to a step still to come.' } : {}) }
}

// The steps of `next`, a plan about to be recorded, that wait only because a plan before it gave them other words or lines, and
// that it puts back as the owner approved them. Each goes back to where it stood: one whose result still stands, and First
// mate's own, which it goes on with. Anyone else's with no result to stand is given to them anew. `said` is what First mate is told.
function restored(all, next, book) {
  const plans = all.filter(x => x.kind === 'plan' && Array.isArray(x.body.steps)), ok = approves(all, book.pressed, next)
  const work = open([...all, { ...next, id: 'next', kind: 'plan', seq: all.at(-1).seq + 1, supersedes: plans.at(-1)?.id, body: { ...next.body, revision: Infinity } }], book)
  const back = next.body.steps.flatMap(s => {
    const status = s.status === 'waiting' && ok(s) && plans.map(p => at(p, s.id)).findLast(x => x && alike(x, on(next, s)))?.status, { back, why } = work.result(s)
    return status && status !== 'waiting' && (back && !why || named(s.role) === 'first-mate' && why !== 'sent') ? [{ step: { ...s, status }, stands: back && !why }] : []
  })
  const names = list => list.map(b => b.step.title), stands = back.filter(b => b.stands), accepted = stands.filter(b => work.step(b.step)), waiting = stands.filter(b => !accepted.includes(b))
  return { steps: back.map(b => b.step), said: {
    ...(accepted.length ? { accepted_again: names(accepted), as_accepted: 'These are just as the owner accepted them, so that still counts, without new work. Stop any work on them.' } : {}),
    ...(waiting.length ? { result_waits: names(waiting), as_reported: 'These are just as they were when their result was reported, so it waits for the owner again, without new work.' } : {}) } }
}

module.exports = { comeBack, halted, sentBack: (all, id) => wasSentBack(open(all), { id }), restored, open, returned, unapproved, asks, people, OWNER }
