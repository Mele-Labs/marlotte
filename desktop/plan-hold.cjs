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

module.exports = { carry, why }
