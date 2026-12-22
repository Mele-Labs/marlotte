'use strict'
// Trusted main owns Ship selection, the snapshot and the confirmation sheet.
// A view may propose one edit. Native owns authentication, keys and receipts.
const { isDeepStrictEqual: same } = require('node:util')
const slug = s => typeof s === 'string' && /^[a-z0-9](?:[a-z0-9-]{0,62}[a-z0-9])?$/.test(s)
const id = s => typeof s === 'string' && /^cr_[0-9A-HJKMNP-TV-Z]{26}$/.test(s)
const plain = s => typeof s === 'string' && !/[\p{Cc}\p{Cs}\p{Bidi_Control}]/u.test(s.replace(/[\n\t]/g, '')) && Buffer.byteLength(s) <= 1024
const fields = (obj, allowed) => obj && Object.getPrototypeOf(obj) === Object.prototype && Object.keys(obj).every(k => allowed.includes(k))
function verified(chart, ship) {
  if (!fields(chart, ['ship','revision','roles']) || chart.ship !== ship || !slug(ship) ||
      !Number.isSafeInteger(chart.revision) || chart.revision < 0 || chart.revision > 0xffffffff || !Array.isArray(chart.roles)) return false
  const roles = new Map(), names = new Set()
  for (const r of chart.roles) {
    if (!fields(r, ['id','name','title','reports_to','responsibilities']) || !id(r.id) || roles.has(r.id) ||
        !slug(r.name) || names.has(r.name) || !plain(r.title) || !r.title.trim() || /[\n\t]/.test(r.title) ||
        ('reports_to' in r && !id(r.reports_to)) ||
        ('responsibilities' in r && (!plain(r.responsibilities) || !r.responsibilities.trim()))) return false
    roles.set(r.id, r)
    names.add(r.name)
  }
  const done = new Set()
  for (const role of chart.roles) {
    const seen = new Set()
    let at = role.id
    while (at && !done.has(at)) {
      if (seen.has(at) || !roles.has(at)) return false
      seen.add(at)
      at = roles.get(at).reports_to
    }
    for (const key of seen) done.add(key)
  }
  return true
}

function structure({ native, ship, check, run, display, submit, stopped, parent }) {
  if (typeof native.readStructure !== 'function' || typeof native.saveStructure !== 'function') return
  const snapshots = new WeakMap()
  async function read(sender) {
    const session = {}
    snapshots.set(sender, session)
    try {
      if (stopped() || sender.isDestroyed()) return null
      check()
      const chart = await native.readStructure()
      check()
      if (stopped() || sender.isDestroyed() || session !== snapshots.get(sender) || !verified(chart, ship)) return null
      session.chart = structuredClone(chart)
      return chart
    } catch { return null }
  }

  async function save(sender, request) {
    const cancelled = { state: 'cancelled' }, conflict = { state: 'conflict' }, unknown = { state: 'unknown' }
    const session = snapshots.get(sender)
    if (!session?.chart || session.busy || stopped()) return conflict
    const { chart } = session
    if (!fields(request, ['revision','role','parent','words']) || request.revision !== chart.revision ||
        !plain(request.words) || !id(request.role) || (request.parent !== '' && !id(request.parent))) return conflict
    const current = chart.roles.find(r => r.id === request.role)
    if (!current) return conflict
    const { role, words, parent: reports } = request
    const next = { id: role, name: current.name, title: current.title }
    if (reports) next.reports_to = reports
    if (words.trim()) next.responsibilities = words
    const roles = chart.roles.map(r => r.id === role ? next : r)
    if (same(next, current) || !verified({ ...chart, roles }, ship)) return conflict
    const change = { expected_revision: chart.revision, roles: roles.map(({ name, title, ...placement }) => placement) }
    const who = key => key ? '@' + roles.find(r => r.id === key).name : 'No supervisor'
    const detail = ['Ship ' + ship, 'Reports to ' + who(current.reports_to) + ' → ' + who(reports),
      next.responsibilities ? 'Set responsibilities to\n' + next.responsibilities : 'Clear responsibilities'].join('\n\n')
    let outcome = cancelled
    session.busy = true
    try {
      const win = parent(sender)
      if (!win || win.webContents !== sender) return cancelled
      await run(win, async (window, valid, signal) => {
        const live = () => valid() && !stopped() && session === snapshots.get(sender)
        if (!live()) return 'dismissed'
        const answer = await display(window, { type: 'question', message: 'Save changes to @' + next.name + '?',
          detail, buttons: ['Cancel', 'Save changes'], defaultId: 0, cancelId: 0, signal })
        if (answer?.response !== 1 || !live()) return 'dismissed'
        // A newer revision or registration invalidates the entire proposal.
        outcome = conflict
        const latest = await native.readStructure()
        if (!live() || !same(latest, chart)) return 'dismissed'
        outcome = unknown
        session.chart = undefined
        const result = await submit(() => native.saveStructure(change))
        check()
        if (!live()) return 'dismissed'
        if (result?.state === 'conflict') outcome = conflict
        else if (result?.state === 'saved' && verified(result.chart, ship) &&
          result.chart.revision === chart.revision + 1 && result.chart.roles.length === roles.length &&
          roles.every(row => same(row, result.chart.roles.find(r => r.id === row.id)))) {
          // An idempotent replay returns the historical reply. Check that it
          // is still the current chart before showing it as the new baseline.
          const observed = await native.readStructure()
          check()
          if (!live() || !verified(observed, ship)) return 'dismissed'
          if (!same(observed, result.chart)) {
            outcome = conflict
            return 'dismissed'
          }
          session.chart = structuredClone(result.chart)
          outcome = { state: 'saved', chart: result.chart }
        }
        return 'dismissed'
      })
    } catch { /* Only a verified receipt can change the outcome after submission. */ }
    finally { session.busy = false }
    return outcome
  }
  return { read, save }
}
module.exports = { structure, verified }
