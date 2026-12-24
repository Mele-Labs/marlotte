'use strict'
// The native reports methods over a list, with the Engine's rules that a view can meet: one report
// for a key, numbers that only go up, and the crew's answers from their threads.
const { isDeepStrictEqual } = require('node:util')
function reportsEngine() {
  const reports = [], keys = new Map(), answers = []
  // `ship` is the one the bridge is for: it refuses a report that names only others.
  // `lose` drops the next save's 'request' or its 'reply'. `off` answers for no Engine, `refuse` refuses.
  const engine = { reports, keeps: { age: 90, room: 2 * 1024 ** 3 }, resolves: true, states: new Map(), ship: 'demo', lose: undefined, off: false, refuse: false, asked: 0,
    answer(report, text) { answers.push({ report, text, at: '2026-12-23T10:00:00Z', from: 'First mate' }) },
    resolve(n, resolved, by) { engine.states.set(n, { state: resolved ? 'resolved' : 'open', state_by: by, state_at: '2026-12-23T10:30:00Z' }) } }
  const away = { state: 'unavailable' }
  engine.native = {
    async createReport(text, key) {
      const input = JSON.parse(text)
      if (engine.off) return away
      if (engine.refuse) return { state: 'refused', code: 'too_large' }
      const lost = engine.lose
      engine.lose = undefined
      if (lost === 'request') return { state: 'unknown' }
      const known = keys.get(key)
      if (known && !isDeepStrictEqual(known.input, input)) return { state: 'refused', code: 'refused' }
      const report = known?.report ?? reports.length + 1
      if (!known) {
        const { note = null, build = null, part = null, voyage = null, screenshot, wire_events, fleet_log, attached = [] } = input
        const file = (kind, media_type, data) => data ? [{ kind, media_type, bytes: data.length, pruned: null }] : []
        reports.push({ report, created_at: new Date(Date.UTC(2026, 11, 23, 9, report)).toISOString(), note, build, part, voyage, attached, expired: false,
          sent_by: { kind: 'person', id: 'owner', via: 'socket' }, picture: screenshot && Buffer.from(screenshot.data, 'base64'),
          attachments: [...file('screenshot', screenshot?.media_type, screenshot?.data), ...file('wire_events', 'application/x-ndjson', wire_events), ...file('fleet_log', 'text/plain', fleet_log)] })
        keys.set(key, { input, report })
      }
      return lost === 'reply' ? { state: 'unknown' } : { state: 'saved', report }
    },
    async listReports(before) {
      if (engine.off) return away
      const some = reports.filter(r => !before || r.report < before).reverse(), page = some.slice(0, 2)
      return { state: 'ok', list: { reports: page.map(({ report, expired }) => ({ report, expired, state: engine.resolves ? 'open' : null, state_by: null, state_at: null, ...(engine.resolves && engine.states.get(report)) })), resolves: engine.resolves, next_before: some.length > 2 ? page.at(-1).report : null } }
    },
    async showReport(n) {
      if (engine.off) return away
      engine.asked++
      const found = reports[n - 1], named = found?.attached.filter(r => r.kind === 'ship') ?? []
      if (!found || (engine.ship && named.length && !named.some(r => r.id === engine.ship))) return { state: 'refused', code: 'not_found' }
      const { picture, ...report } = found
      return { state: 'ok', report: structuredClone(report) }
    },
    async resolveReport(n, resolved, key) {
      if (engine.off) return away
      const got = await engine.native.showReport(n), lost = engine.lose
      engine.lose = undefined
      if (got.state !== 'ok') return got
      engine.keys = [...engine.keys ?? [], key]
      if ((engine.states.get(n)?.state === 'resolved') !== resolved) engine.resolve(n, resolved, 'person:owner')
      return lost ? { state: 'unknown' } : { state: 'ok', now: { report: n, ...engine.states.get(n) } }
    },
    async reportKeeping() { return engine.off ? away : { state: 'ok', ...engine.keeps, ...(!engine.resolves && { age: null }) } },
    async keepReports(what, value, key) {
      if (engine.off) return away
      if (engine.refuse) return { state: 'refused', code: 'invalid' }
      const lost = engine.lose
      engine.lose = undefined
      if (lost !== 'request') engine.keeps[what] = value
      return lost ? { state: 'unknown' } : { state: 'ok' }
    },
    async reportPicture(n) { return reports[n - 1]?.picture ?? null },
    async reportAnswers(cursor) {
      if (engine.off) return away
      const now = 'c' + answers.length
      return { state: 'ok', cursor: now, answers: cursor === now ? null : [...answers] }
    },
  }
  return engine
}
module.exports = { reportsEngine }
