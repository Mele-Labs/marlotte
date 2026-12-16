const fs = require('node:fs'),
  a = require('node:assert/strict')
const dir = fs.mkdtempSync(require('os').tmpdir() + '/w1-model-')
try {
  require('node:child_process').execFileSync('tsc', ['--outDir', dir], { stdio: 'inherit' })
  const { session } = require(dir + '/application/session')
  const { carry, matches, independent } = require(dir + '/model/ship')
  const { example } = require(dir + '/fixtures/example')
  const { identity, event } = require(dir + '/fixtures/events')
  const ship = example()
  let sends = 0,
    checks = 0
  const app = session({
    read: () => ship,
    restore: () => null,
    save: () => {},
    expected: identity,
    lookup: () => {
      checks++
      return event(10)
    },
    submit: () => {
      sends++
      return 'unknown'
    },
  })
  a.equal(matches({}, event(1)), false)
  for (const key of Object.keys(identity))
    a.equal(matches(identity, { ...event(1), identity: { ...identity, [key]: 'other' } }), false)
  for (const sequence of [NaN, undefined, 0, -1, Infinity, 0.5])
    a.equal(matches(identity, event(sequence)), false)
  for (const field of ['access', 'complete'])
    a.equal(matches(identity, { ...event(1), [field]: false }), false)
  a.equal(carry({}, {}).approval, false)
  const full = {
    head: 'a',
    base: 'b',
    standards: 'c',
    destination: 'd',
    actor: 'e',
    operation: 'f',
    policy: 'g',
    wording: 'h',
  }
  a.equal(carry(full, full).approval, true)
  for (const k of Object.keys(full))
    a.deepEqual(carry(full, { ...full, [k]: 'x' }), { technical: k === 'wording', approval: false })
  a.equal(independent({ ...ship.reviews[0], reviewer: 'Carpenter' }), false)
  const original = app.layout()
  app.arrange({ ...original, serial: 1, order: [...original.order, 'view-1'] })
  app.arrange()
  a.equal(app.layout().serial, 1)
  a.deepEqual(app.layout().order, original.order)
  const d = app.draft()
  d.text = 'private'
  d.refs = ['nav']
  app.state.route[app.scope()] = 'Studio · North'
  const first = app.proposal()
  ship.pages[0].revision = 'new'
  a.equal(app.submit(first), false)
  const request = app.proposal()
  a.ok(app.submit(request))
  d.text = 'next'
  a.equal(app.submit(request), false)
  app.observe({ ...event(1), attempt: 1, status: 'accepted' })
  a.equal(app.account(), 'Studio · Harbor')
  a.equal(d.text, 'next')
  a.equal(app.state.submitted[0].draft.text, 'private')
  app.observe({ ...event(1), attempt: 1, status: 'stopped' })
  a.equal(app.state.submitted[0].outcome, 'accepted')
  app.observe(event(3))
  a.ok(app.state.uncertain)
  app.observe(event(2))
  a.ok(app.state.uncertain)
  app.observe(event(NaN), true)
  a.ok(app.state.uncertain)
  app.check()
  a.equal(app.state.uncertain, false)
  app.observe({ ...event(9), attempt: 1, status: 'stopped' })
  a.equal(app.state.submitted[0].outcome, 'accepted')
  a.equal(checks, 1)
  a.equal(sends, 1)
  console.log(
    'PASS fail-closed identity, stream gap, stale, duplicate, safe snapshot, approval inputs, independent attribution, ref drift, one-shot routing, pending, no duplicate',
  )
} finally {
  fs.rmSync(dir, { recursive: true, force: true })
}
