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

const OWNER = 'person:owner'
// What a step asked for, as a press keeps it.
const asks = s => createHash('sha256').update(JSON.stringify([s.title, s.outcome ?? ''])).digest('hex')
const who = caller => String(caller).slice(String(caller).indexOf(':') + 1).replace(/@[a-z0-9-]+$/, '')

// `pressed(entry)` says whether it is a press made in this app, and `saw(entry)` what was on show at it, as [{ handback, step }].
function open(all = [], { pressed = () => false, saw = () => [] } = {}) {
  const replaced = new Map()
  for (const x of all) if (x.supersedes && !replaced.has(x.supersedes)) replaced.set(x.supersedes, x.seq)
  const stands = x => !replaced.has(x.id), stood = (x, seq) => x.seq < seq && !(replaced.get(x.id) < seq)
  const about = (kind, id) => all.filter(x => x.kind === kind && x.body.assignment === id)
  const newest = id => about('handback', id).filter(stands).at(-1)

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

  // The acceptance that counts for an assignment. The owner's own press stands, whatever was recorded over it.
  function of(id) {
    const records = about('acceptance', id), mine = records.filter(pressed)
    const record = mine.filter(x => !mine.some(y => y.supersedes === x.id)).at(-1) ?? records.filter(stands).at(-1)
    if (!record) return undefined
    const back = newest(id), found = read(record)
    return { record, ...found, back, covers: back?.id === found.on?.id }
  }

  const plans = all.filter(x => x.kind === 'plan' && Array.isArray(x.body.steps))
  const highest = list => list.reduce((a, b) => a && a.body.revision > b.body.revision ? a : b, undefined)
  const stepAt = (id, seq) => highest(plans.filter(p => stood(p, seq)))?.body.steps.find(s => s?.id === id)
  const plan = highest(plans.filter(stands))
  const sentBack = h => all.some(r => r.kind === 'return' && r.body.handback === h.id && (stands(r) || pressed(r)))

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

  // Whether the owner accepted what this step of the plan ends in, for what it asks now, and nothing has gone wrong since.
  function step(s) {
    if (!['running', 'done'].includes(s.status)) return false
    const works = all.filter(x => x.kind === 'assignment' && x.body.step === s.id && stands(x)), work = works.at(-1)
    const got = work && of(work.id)
    if (!got?.own || !got.covers || !got.back) return false
    const was = stepAt(s.id, work.seq), then = stepAt(s.id, got.record.seq), kept = got.shown.findLast(x => x.handback === got.back.id)?.step
    return !!was && (s.outcome ? was.outcome === s.outcome : !was.outcome && was.title === s.title) &&
      (kept ? kept === asks(s) : !!then && asks(then) === asks(s)) &&
      // Nothing reported for this step was sent back or waits.
      !sentBack(got.back) && works.every(a => a === work || !newest(a.id) || sentBack(newest(a.id)) || of(a.id)?.covers) &&
      !failing(works, work, got.back)
  }

  // The steps of the plan whose newest result waits, after an earlier one of the same work was accepted.
  const changed = () => (plan?.body.steps ?? []).flatMap((s, i) => {
    const works = all.filter(x => x.kind === 'assignment' && x.body.step === s.id && stands(x)), work = works.at(-1), back = work && newest(work.id)
    if (!back || sentBack(back)) return []
    const got = of(work.id), was = got ? got.covers ? undefined : got : works.slice(0, -1).map(a => of(a.id)).findLast(g => g?.on)
    return was ? [{ n: i + 1, title: s.title, ...(was.own ? {} : { outside: true }) }] : []
  })

  return { of, read, newest, step, plan, changed, accepted: () => !!plan?.body.steps.length && plan.body.steps.every(step) }
}

module.exports = { open, asks, OWNER }
