'use strict'
// Why a step of a plan is on hold. The Engine keeps that a step is held and has no field for the reason, so the
// plan's entry carries it among its refs, as one of the app's own addresses: marlotte:hold/STEP/REASON. It lasts
// as long as the step is held, and leaves the step's own words alone, so nothing already checked against them changes.
const HOLD = /^marlotte:hold\/([^/]+)\/([^/]+)$/
const write = (step, why) => ({ kind: 'url', id: `marlotte:hold/${encodeURIComponent(step)}/${encodeURIComponent(why.trim())}` })
function read(ref) {
  const [, step, why] = (ref?.kind === 'url' && HOLD.exec(ref.id)) || []
  try { return step && { step: decodeURIComponent(step), why: decodeURIComponent(why) } } catch { /* not one of ours */ }
}
const why = (plan, step) => plan?.refs?.map(read).find(h => h?.step === step)?.why
// A next plan's refs: what the last one had, less the reasons for steps no longer held, with the new ones in place.
const carry = (refs, steps, reasons = {}) => [...(refs ?? []).filter(r => { const h = read(r); return !h || (!(h.step in reasons) && steps.some(s => s.id === h.step && s.status === 'held')) }),
  ...Object.entries(reasons).map(([step, said]) => write(step, said))]

const BEGUN = ['queued', 'running', 'done', 'failed']
const words = s => JSON.stringify([s.title, s.outcome ?? ''])
// Who has a step: whoever it was last given to, else the role it is for, else whoever began it by themselves.
function has(all, s) {
  // A plan may say it as a person would, such as First mate.
  const given = all.findLast(x => x.kind === 'assignment' && x.body.step === s.id)?.body.holder.role ?? s.role?.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-')
  if (given || !BEGUN.includes(s.status)) return given
  let by
  for (const { body, caller } of all.filter(x => x.kind === 'plan')) {
    if (!BEGUN.includes(body.steps.find(x => x.id === s.id)?.status)) by = undefined
    else by ??= caller.replace(/^agent:/, '').split('@')[0]
  }
  return by
}
// Why this role may not record `steps` as the Voyage's next plan, or nothing. First mate holds a step and lets it go
// on, as the owner does in the app (A-011). Any other crew member marks where its own steps stand, and leaves a held one.
function refuses({ me, all = [], plan }, steps, reasons = {}) {
  if (me === 'first-mate') return
  const old = plan?.body.steps ?? [], next = new Map(steps.map(s => [s.id, s])), held = s => s?.status === 'held'
  const moved = old.find(s => held(s) && (!held(next.get(s.id)) || (s.id in reasons && reasons[s.id].trim() !== why(plan, s.id)))) ??
    steps.find(s => held(s) && !held(old.find(x => x.id === s.id)))
  if (moved) return `Only First mate puts a step on hold or lets it go on, and this is about “${moved.title}”. Tell First mate what you found. Nothing was recorded.`
  for (const s of old) {
    const now = next.get(s.id), who = has(all, s)
    // One with other words is other work, which goes back to waiting by itself.
    if (now && now.status !== s.status && words(now) === words(s) && who && who !== me) return `“${s.title}” is with ${who}, who marks where it stands. Nothing was recorded.`
  }
}

module.exports = { carry, refuses, why }
