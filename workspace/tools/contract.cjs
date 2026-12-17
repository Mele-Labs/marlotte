const a = require('node:assert/strict'),
  fs = require('node:fs')
const tmp = fs.mkdtempSync(require('node:os').tmpdir() + '/w12-')
try {
  require('node:child_process').execFileSync('tsc', ['--outDir', tmp], { stdio: 'inherit' })
  const { compare, replay, substitutions, wrong, response } = require(tmp + '/fixtures/replay')
  const { reports } = require(tmp + '/fixtures/reports')
  const { identity, event, scenario } = require(tmp + '/fixtures/events')
  const { session } = require(tmp + '/application/session')
  const { example } = require(tmp + '/fixtures/example')
  const { evidenceMatches } = require(tmp + '/model/ship')
  const cases = [
    ['A-B-equal', 2, 'fern', 'mint', []],
    ['B-A-equal', 2, 'mint', 'fern', []],
    ['A-B-past', 2, 'fern', 'mint', ['sage']],
    ['B-A-past', 2, 'mint', 'fern', ['plum']],
    ['fork-equal', 3, 'plum', 'oak', []],
    ['fork-past', 3, 'plum', 'oak', ['pine']],
  ]
  a.equal(substitutions.length, 6)
  substitutions.forEach((item, i) => {
    const { name, expected, actual, page } = wrong(item)
    const seen = [
      name,
      actual.record.report,
      expected.record.note,
      actual.record.note,
      page.events.map((x) => x.data.summary),
    ]
    a.deepEqual(seen, cases[i])
    a.equal(expected.record.report, actual.record.report)
    a.notEqual(expected.observation.id, actual.observation.id)
    a.ok(replay(name).hold)
    a.equal(replay(name).record, undefined)
    console.log('HELD', JSON.stringify(seen))
  })
  for (const name of ['Duplicate observation', 'Delayed observation', 'Recover connection']) {
    a.deepEqual(replay(name).record, response)
    a.equal(replay(name).count, 3)
  }
  for (const name of [
    'Empty replay',
    'Retention gap',
    'Replace Engine',
    'Restore history',
    'Same number',
    'Missing observation',
    'Reordered observations',
    'unsupported',
  ]) {
    a.equal(replay(name).count, 0)
    a.ok(replay(name).hold)
  }
  const empty = { events: [], next_cursor: 'c_0000000000000003' }
  a.ok(compare(empty, response, true).hold)
  a.ok(compare(empty, response, false).hold)
  a.equal(reports().pages[2].kind, 'report')
  console.log(
    'PASS bounded sample replay, empty, missing, gap, wrong order, same number and identical bytes without provenance',
  )
  let saved,
    sends = 0
  const ship = example()
  const open = () =>
    session({
      read: () => ship,
      expected: identity,
      restore: () => structuredClone(saved),
      save: (s) => (saved = structuredClone(s)),
      submit: (request) => {
        a.deepEqual(saved.pending, request)
        sends++
        return 'unknown'
      },
      lookup: () => event(10),
    })
  let app = open()
  app.draft().text = 'One'
  a.ok(app.submit(app.proposal()))
  app.suspend('disconnected')
  app.observe({ ...event(1), access: false })
  app = open()
  a.equal(app.recover(event(1)), false)
  a.ok(app.state.revoked)
  a.equal(app.recover(event(2), true), false)
  a.equal(app.recover({ ...event(3), complete: false }), false)
  a.equal(app.recover({ ...event(4), identity: { ...identity, history: 'fork' } }), false)
  a.ok(app.state.uncertain)
  app.draft().text = 'Two'
  a.ok(app.recover({ ...event(5), attempt: 1, status: 'accepted' }))
  a.equal(app.draft().text, 'Two')
  a.equal(sends, 1)
  a.ok(app.submit(app.proposal()))
  app.observe({ ...event(6), attempt: 1, status: 'accepted' })
  a.equal(app.state.pending.id, 2)
  a.equal(sends, 2)
  for (const e of ['Correct revision', 'Reassess', 'Approval recorded']) scenario(app, e)
  a.ok(ship.approved)
  const old = structuredClone(ship.reviews[0])
  scenario(app, 'Change evidence')
  scenario(app, 'Approval recorded')
  a.equal(ship.approved, undefined)
  a.deepEqual(ship.reviews[0], old)
  a.ok(!evidenceMatches(ship, old))
  scenario(app, 'Reassess')
  a.ok(evidenceMatches(ship, ship.reviews[0]))
  a.equal(ship.approved, undefined)
  console.log(
    'PASS overlapping holds, fresh history, stale receipt vs newer intent, no retry, changed basis, retained history',
  )
} finally {
  fs.rmSync(tmp, { recursive: true, force: true })
}
