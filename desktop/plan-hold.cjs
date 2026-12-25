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

const MATE = 'first-mate', BEGUN = ['queued', 'running', 'done', 'failed']
// Who has the step `id`, or nobody: whoever First mate gave it to since its role was last decided, else that role, else,
// with no role, the crew member who began or reported it. First mate starting or reporting a step for someone doesn't
// make it First mate's, and no one's own start or report takes a step another has.
function has(all, id) {
  let given, role, by, was
  for (const { kind, body, caller } of all) {
    const who = /^agent:([^@]+)/.exec(caller)?.[1]
    if (kind === 'assignment' && body.step === id && body.holder.role !== MATE) {
      if (who === body.holder.role) by ??= who
      else given = body.holder.role
    }
    if (kind !== 'plan') continue
    // A plan may say a role as a person would, such as First mate.
    const s = body.steps.find(x => x.id === id), now = s?.role?.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-') || undefined
    if (now !== role || !s) given = by = undefined
    if (s?.status === 'waiting') by = undefined
    else if (BEGUN.includes(s?.status) && !BEGUN.includes(was) && who !== MATE) by ??= who
    role = now
    was = s?.status
  }
  return given ?? role ?? by
}
// Why this role may not mark the step `now` as `state`, or nothing. First mate holds a step and lets it go on, as the
// owner does in the app (A-011). Any other crew member marks its own steps. It puts one on hold to ask First mate, who
// is told why (handover.cjs), and leaves a held one.
function refuses({ me, all, plan }, now, state) {
  if (me === MATE) return
  if (now.status === 'held' && state === 'held') {
    const said = why(plan, now.id)
    return `“${now.title}” is already on hold${said ? `: “${said}”` : ''}. Only First mate changes that or lets it go on.`
  }
  if (now.status === 'held') return `“${now.title}” is on hold, and only First mate lets it go on. Tell First mate what you found. Nothing was recorded.`
  const who = has(all, now.id)
  if (who && who !== me) return `“${now.title}” is with ${who}, who marks where it stands. If that isn’t right, tell First mate. Nothing was recorded.`
}
// Who reports the step `id` when it isn't this role, or nobody. `by` is who its open result is with. Whoever has it now
// comes before whoever had it, but a result First mate recorded waits for the owner first.
function reports({ me, all }, id, by) {
  const who = has(all, id)
  if (me === MATE) return who !== MATE && by !== MATE ? by : undefined
  return who && who !== me ? who : by === MATE ? by : undefined
}
// Only First mate writes a plan. Any other crew member marks its own steps in it.
const writes = (me, Said) => { if (me !== MATE) throw new Said('Only First mate writes the plan. Tell First mate what should change. Nothing was recorded.') }

module.exports = { carry, has, reads: read, refuses, reports, why, writes }
