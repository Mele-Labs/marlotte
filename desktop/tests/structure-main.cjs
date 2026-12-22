'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const { structure } = require('../structure-main.cjs')
const mate = 'cr_' + '1'.repeat(26), engineer = 'cr_' + '2'.repeat(26)
const edit = { revision: 3, role: engineer, parent: mate, words: 'Implement changes.' }
function setup() {
  const sender = { isDestroyed: () => false }
  const win = { webContents: sender }
  const chart = { ship: 'demo', revision: 3, roles: [
    { name: 'first-mate', title: 'First mate', id: mate, responsibilities: 'Coordinate.' },
    { name: 'engineer', title: 'Engineer', id: engineer },
  ] }
  const calls = [], prompts = []
  const f = { sender, win, chart, calls, prompts, live: true, response: 1 }
  const native = {
    async readStructure() { return structuredClone(chart) },
    async saveStructure(change) {
      calls.push(change)
      if (f.fail) throw Error('private path')
      chart.revision++
      Object.assign(chart.roles[1], { reports_to: mate, responsibilities: edit.words })
      return { state: 'saved', chart: structuredClone(chart) }
    },
  }
  const bridge = structure({
    native, ship: 'demo', stopped: () => !f.live, check() { if (f.revoked) throw Error('Scope changed') }, parent: () => win,
    run: (w, fn) => fn(w, () => f.live, new AbortController().signal),
    display: async (w, sheet) => { prompts.push(sheet); await f.during?.(); return { response: f.response } },
    submit: write => write(),
  })
  return Object.assign(f, { native, read: () => bridge.read(sender), save: (r = edit) => bridge.save(sender, r) })
}

test('no read or edit port when the enrolled client lacks either method', () => {
  assert.equal(structure({ native: { readStructure() {} } }), undefined)
  assert.equal(structure({ native: { saveStructure() {} } }), undefined)
})
test('one role changes from a trusted snapshot with a cancel-first confirmation', async () => {
  const f = setup()
  const chart = await f.read()
  chart.roles[0].responsibilities = 'Untrusted'
  const saved = await f.save()
  assert.equal(saved.state, 'saved')
  assert.equal(f.prompts[0].defaultId, 0)
  assert.match(f.prompts[0].detail, /@first-mate/)
  assert.match(f.prompts[0].message, /@engineer/)
  assert.deepEqual(f.calls, [{ expected_revision: 3, roles: [
    { id: mate, responsibilities: 'Coordinate.' }, { id: engineer, reports_to: mate, responsibilities: edit.words },
  ] }])
  assert.equal((await f.save()).state, 'conflict')
})
test('unsafe or unrelated chart fields never reach the renderer', async () => {
  for (const bad of [{ ship: 'foreign' }, { token: 'private' }, { revision: -1 }]) {
    const f = setup()
    Object.assign(f.chart, bad)
    assert.equal(await f.read(), null)
    assert.equal((await f.save()).state, 'conflict')
  }
})
test('malformed changes and cycles never reach the native confirmation', async () => {
  const f = setup()
  f.chart.roles[0].reports_to = engineer
  await f.read()
  for (const args of [{}, { parent: engineer }, { role: mate, parent: '' , words: 'x', scope: 'other' },
    { parent: '', words: '🛟'.repeat(257) }, { parent: '', words: '\u202e' }, { revision: 4 }]) {
    assert.equal((await f.save({ ...edit, ...args })).state, 'conflict')
  }
  assert.equal(f.prompts.length, 0)
})
test('a stale roster, superseding read, or closed view cancels an open confirmation', async () => {
  for (const update of [f => { f.chart.revision++ }, f => { f.chart.roles.pop() }, f => f.read(), f => { f.live = false }]) {
    const f = setup()
    await f.read()
    f.during = () => update(f)
    assert.notEqual((await f.save()).state, 'saved')
    assert.equal(f.calls.length, 0)
  }
})
test('cancellation and repeated presses cannot submit a second change', async () => {
  const f = setup()
  await f.read()
  f.response = 0
  assert.equal((await f.save()).state, 'cancelled')
  assert.equal(f.calls.length, 0)
  f.response = 1
  const result = await Promise.all([f.save(), f.save()])
  assert.deepEqual(result.map(r => r.state), ['saved', 'conflict'])
  assert.equal(f.calls.length, 1)
})
test('lost response consumes the snapshot without a retry', async () => {
  const f = setup()
  await f.read()
  f.fail = true
  assert.deepEqual(await f.save(), { state: 'unknown' })
  assert.equal((await f.save()).state, 'conflict')
  assert.equal(f.calls.length, 1)
})
test('unexpected receipt content cannot be reported as saved', async () => {
  const f = setup()
  await f.read()
  f.native.saveStructure = async () => ({ state: 'saved', chart: { ...f.chart, revision: 4 } })
  assert.deepEqual(await f.save(), { state: 'unknown' })
})
test('scope revoked during a native mutation leaves the result unconfirmed', async () => {
  const f = setup()
  await f.read()
  const gate = Promise.withResolvers(), sent = Promise.withResolvers()
  const write = f.native.saveStructure
  f.native.saveStructure = async change => {
    const result = await write(change)
    sent.resolve()
    await gate.promise
    return result
  }
  const pending = f.save()
  await sent.promise
  f.revoked = true
  gate.resolve()
  assert.deepEqual(await pending, { state: 'unknown' })
  assert.equal((await f.save()).state, 'conflict')
  assert.equal(f.calls.length, 1)
})
test('a valid historical receipt cannot replace a newer chart', async () => {
  const f = setup()
  await f.read()
  const write = f.native.saveStructure
  f.native.saveStructure = async change => {
    const previous = await write(change)
    f.chart.revision++
    return previous
  }
  assert.deepEqual(await f.save(), { state: 'conflict' })
  assert.equal((await f.read()).revision, 5)
  assert.equal(f.calls.length, 1)
})
