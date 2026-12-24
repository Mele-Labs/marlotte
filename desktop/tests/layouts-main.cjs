'use strict'
// node --test desktop/tests/layouts-main.cjs. How a Voyage is arranged, in trusted main: what is sent,
// under which key, and what a window is told when the answer is lost, refused or another's.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { layouts } = require('../layouts-main.cjs')
const layout = order => ({ v: 1, blocks: [{ id: 'a', kind: 'plan', shows: {}, column: 0, order, width: 7, height: 0 }] })

// The Engine's own rules: one change per key, and the number it began from.
function setup() {
  const kept = new Map(), keys = new Map(), f = { calls: [], kept, lose: undefined, stopped: false, off: false }
  const now = voyage => kept.get(voyage ?? '') ?? { voyage: voyage ?? null, number: 0, layout: null, by: null, at: null }
  const native = {
    async listLayouts(voyage) { return f.off ? { state: 'unavailable' } : f.list ?? { state: 'ok', list: { layouts: [now(), now(voyage)].filter(l => l.number), next_after: null } } },
    async setLayout(text, key) {
      if (f.off) return { state: 'unavailable' }
      const change = JSON.parse(text), lose = f.lose
      f.calls.push([key, change])
      f.lose = undefined
      if (lose === 'request') return { state: 'unknown' }
      if (f.say) return f.say
      if (!keys.has(key)) {
        const at = now(change.voyage)
        if (at.number === change.base) kept.set(change.voyage ?? '', { ...at, number: at.number + 1, layout: change.layout, by: 'person:owner' })
        keys.set(key, { state: at.number === change.base ? 'saved' : 'conflict', saved: now(change.voyage) })
      }
      return lose === 'reply' ? { state: 'unknown' } : keys.get(key)
    },
  }
  f.host = layouts({ native, check() { if (f.revoked) throw Error('Scope changed') }, submit: async write => { if (f.revoked) throw Error('Scope changed'); return write() }, stopped: () => f.stopped })
  return f
}
const change = (base, order, voyage = 'tides') => ({ voyage, base, layout: layout(order) })

test('no arrangements when the native host has none', () => assert.equal(layouts({ native: {} }), undefined))

test('a Voyage is arranged, read again, and put back to the default', async () => {
  const f = setup(), me = {}
  assert.deepEqual(await f.host.list(me, 'tides'), { state: 'ok', layouts: [] })
  assert.deepEqual(await f.host.set(me, change(0, 1)), { state: 'saved', saved: { voyage: 'tides', number: 1, layout: layout(1) } })
  await f.host.set(me, { base: 0, layout: layout(5) })
  assert.deepEqual((await f.host.list(me, 'tides')).layouts, [{ number: 1, layout: layout(5) }, { voyage: 'tides', number: 1, layout: layout(1) }])
  assert.equal((await f.host.set(me, { voyage: 'tides', base: 1, layout: null })).saved.layout, null)
  assert.equal(new Set(f.calls.map(c => c[0])).size, 3)
})

test('two windows from one number: the second is told, and nothing is written over', async () => {
  const f = setup()
  await f.host.set({}, change(0, 1))
  const met = await f.host.set({}, change(0, 2))
  assert.deepEqual([met.state, met.saved.layout], ['conflict', layout(1)])
  assert.deepEqual(f.kept.get('tides').layout, layout(1))
})

for (const lose of ['request', 'reply']) test(`a lost ${lose} is asked for again under its own key, and made once`, async () => {
  const f = setup(), me = {}
  f.lose = lose
  assert.deepEqual(await f.host.set(me, change(0, 1)), { state: 'unavailable' })
  // Between them the Engine is away, which says nothing of the first.
  f.off = true
  assert.deepEqual(await f.host.set(me, change(0, 1)), { state: 'unavailable' })
  f.off = false
  assert.equal((await f.host.set(me, change(0, 1))).saved.number, 1)
  assert.equal(new Set(f.calls.map(c => c[0])).size, 1)
})

test('a further change after a lost reply follows the first, and never meets it as another’s', async () => {
  const f = setup(), me = {}
  f.lose = 'reply'
  await f.host.set(me, change(0, 1))
  const said = await f.host.set(me, change(0, 2))
  assert.deepEqual([said.state, said.saved.number, said.saved.layout], ['saved', 2, layout(2)])
  // Another window's, from the same number, does.
  f.lose = 'reply'
  await f.host.set(me, change(2, 3))
  assert.equal((await f.host.set({}, change(2, 4))).state, 'conflict')
})

test('what a view may not send, and what the Engine may not say', async () => {
  const f = setup(), me = {}
  for (const bad of [undefined, {}, { base: 0 }, { ...change(0, 1), ship: 'other' }, { ...change(0, 1), voyage: '../x' }, change(-1, 1), { base: 0, layout: 'x' },
    { base: 0, layout: { v: 1, blocks: ['x'.repeat(21000)] } }]) assert.deepEqual(await f.host.set(me, bad), { state: 'refused' })
  assert.deepEqual(await f.host.list(me, '../x'), { state: 'refused' })
  assert.equal(f.calls.length, 0)
  f.list = { state: 'ok', list: { layouts: [{ voyage: 'tides', number: -1, layout: null }] } }
  assert.deepEqual(await f.host.list(me, 'tides'), { state: 'unavailable' })
  f.list = { state: 'unsupported' }
  assert.deepEqual(await f.host.list(me, 'tides'), { state: 'unsupported' })
  f.say = { state: 'refused', code: 'other_ship' }
  assert.deepEqual(await f.host.set(me, change(0, 1)), { state: 'refused' })
  f.revoked = true
  assert.deepEqual(await f.host.set(me, change(0, 1)), { state: 'unavailable' })
  assert.deepEqual(await f.host.list(me, 'tides'), { state: 'unavailable' })
})
