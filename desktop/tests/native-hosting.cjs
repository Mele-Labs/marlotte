'use strict'
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { EventEmitter } = require('node:events')
const { nativeHosting } = require('../native-hosting.cjs')

const labels = { provider: 'test', harness: 'synthetic', label: 'Test' }
const base = { ship: 'test', role: 'engineer', resume: false, move: false, ...labels }
const ids = { ship: base.ship, role: base.role, claim: 'cl_one', request: 'rq_one' }
const holder = { binding: 'bd_one', epoch: 1, ...labels, since: '2026-12-01T00:00:00Z' }
const saved = { ...ids, version: 1, holder, session: 'session' }
const surface = () => Object.assign(new EventEmitter(), { isDestroyed: () => false })
const window = () => Object.assign(surface(), { webContents: surface() })
const tick = () => new Promise(resolve => setImmediate(resolve))

function setup(options = {}) {
  const calls = []
  const session = {
    identity: () => ({ ...ids, ...options.identity }),
    async recordProcess(pid) { calls.push(pid); await options.record; return true },
    activate() { calls.push('activate'); return true },
    invalidate() { calls.push('invalidate'); return true },
    async present() {
      calls.push('present')
      await options.present
      return {
        display: () => JSON.stringify({
          ship: base.ship, role: { id: 'cr_one', title: 'Engineer' }, labels, holder: null,
          expires: new Date(Date.now() + 60000).toISOString(), canBind: true,
          preview: { version: 1, ship: base.ship, role: 'cr_one', name: base.role, rules: [] },
          ...options.facts,
        }),
        async answer(button) {
          calls.push(button)
          await options.answer
          return { bind: 'Allowed', decline: 'Declined', cancel: 'cancelled' }[button]
        },
      }
    },
    async finish() { calls.push('exit'); return { ...ids, state: 'withdrawn', receipt: 'rc_one', ...options.exit } },
    ...options.session,
  }
  const native = { async prepare(input) { calls.push('prepare'); await options.prepare; return session } }
  const hosting = nativeHosting({ ship: base.ship, native, show: options.show ?? (async () => ({ response: 2 })) })
  async function active(input = base) {
    const handle = await hosting.prepare(input)
    assert.equal(await handle.recordProcess(123), true)
    assert.equal(handle.activate(), true)
    return handle
  }
  return { calls, hosting, active }
}

test('only an activated, fresh handle may open a role sheet', async () => {
  const { hosting, calls } = setup()
  const h = await hosting.prepare(base)
  assert.equal(await hosting.review(base.role, window()), 'unavailable')
  assert.throws(() => h.activate())
  await h.recordProcess(42)
  h.activate()
  await assert.rejects(h.recordProcess(42))
  assert.throws(() => h.activate())
  assert.equal(await hosting.review(base.role, window()), 'allowed')
  assert.equal(h.invalidate(), true)
  assert.equal(h.invalidate(), true)
  assert.equal(await hosting.review(base.role, window()), 'unavailable')
  await h.finish()
  await assert.rejects(h.finish())
  assert.deepEqual(calls, ['prepare', 42, 'activate', 'present', 'bind', 'invalidate', 'exit'])
})

test('Resume requires exact saved holder and never presents another binding request', async () => {
  const input = { ...base, resume: true, saved }
  for (const identity of [{}, { holder: { ...holder, epoch: 2 } }, { holder, claim: 'cl_other' }]) {
    const { hosting, calls } = setup({ identity })
    await assert.rejects(hosting.prepare(input))
    assert.deepEqual(calls, ['prepare', 'invalidate', null, 'exit'])
  }
  const { hosting, active } = setup({ identity: { holder } })
  const h = await active(input)
  assert.deepEqual(h.expectedBinding, { binding: holder.binding, epoch: 1 })
  assert.equal(await hosting.review(base.role, window()), 'unavailable')
  h.invalidate()
  await h.finish()
})

test('Quit during prepare records no spawn and cleans up the pending launch', async () => {
  const gate = Promise.withResolvers()
  const { hosting, calls } = setup({ prepare: gate.promise })
  const pending = hosting.prepare(base)
  await assert.rejects(hosting.prepare(base))
  hosting.stop()
  gate.resolve()
  await assert.rejects(pending)
  assert.deepEqual(calls, ['prepare', 'invalidate', null, 'exit'])
})

// Each takes the one lock an Engine's folder has for launches (crates/marlotte-approvals pending.rs), and is refused while another has it.
test('two roles started at the same moment are readied one after the other, also when the first fails', async () => {
  for (const fails of [false, true]) {
    let busy = false
    const native = { async prepare({ role }) {
      if (busy) throw Error('locked')
      busy = true; await tick(); busy = false
      if (fails && role === 'first-mate') throw Error('offline')
      return { ...session, identity: () => ({ ...ids, role }) }
    } }, session = { recordProcess: async () => true, activate: () => true, invalidate: () => true, finish: async () => ids, present() {} }
    const hosting = nativeHosting({ ship: base.ship, native }), out = await Promise.allSettled(['first-mate', 'engineer'].map(role => hosting.prepare({ ...base, role })))
    assert.deepEqual(out.map(x => x.status), [fails ? 'rejected' : 'fulfilled', 'fulfilled'])
  }
})

test('one that waits for its turn is never readied once Marlotte quits, or the owner stopped it', async () => {
  for (const quits of [true, false]) {
    const asked = [], first = Promise.withResolvers()
    let off = false
    const hosting = nativeHosting({ ship: base.ship, native: { prepare({ role }) { asked.push(role); return first.promise } } })
    const both = Promise.allSettled(['first-mate', 'engineer'].map(role => hosting.prepare({ ...base, role, ...(role === 'engineer' ? { off: () => off } : {}) })))
    await tick()
    if (quits) hosting.stop(); else off = true
    first.reject(Error('offline'))
    assert.deepEqual([(await both).map(x => x.status), asked], [['rejected', 'rejected'], ['first-mate']])
  }
})

test('Stop during registration blocks a late activation', async () => {
  const gate = Promise.withResolvers()
  const { hosting } = setup({ record: gate.promise })
  const h = await hosting.prepare(base)
  const pending = h.recordProcess(123)
  h.invalidate()
  gate.resolve()
  await pending
  assert.throws(() => h.activate())
  await h.finish()
})

for (const event of ['close','closed','destroyed','did-start-navigation','render-process-gone','stop']) {
  test(event + ' before ticket arrival never shows a sheet', async () => {
    const gate = Promise.withResolvers()
    const { hosting, active, calls } = setup({ present: gate.promise, show() { calls.push('shown') } })
    const win = window()
    const h = await active()
    const result = hosting.review(base.role, win)
    await tick()
    assert.equal(await hosting.review(base.role, win), 'busy')
    if (event === 'stop') h.invalidate()
    else (['close','closed'].includes(event) ? win : win.webContents).emit(event)
    gate.resolve()
    assert.equal(await result, 'cancelled')
    h.invalidate()
    await h.finish()
    assert.ok(!calls.includes('shown'))
    assert.ok(calls.includes('cancel'))
    assert.equal(win.listenerCount('close'), 0)
    assert.equal(win.webContents.listenerCount('destroyed'), 0)
  })
}

test('an old window cannot submit a late positive answer', async () => {
  const choice = Promise.withResolvers()
  const { hosting, active, calls } = setup({ show: () => choice.promise })
  const h = await active()
  const w = window()
  const result = hosting.review(base.role, w)
  await tick()
  w.webContents.emit('did-start-navigation')
  choice.resolve({ response: 2 })
  assert.equal(await result, 'cancelled')
  h.invalidate()
  await h.finish()
  assert.deepEqual(calls.slice(-3), ['cancel','invalidate','exit'])
})

test('unrelated facts cancel the exact ticket without showing a sheet', async () => {
  for (const facts of [{ ship: 'other' }, { labels: { ...labels, harness: 'other' } }, { preview: { name: 'other' } }]) {
    const { hosting, active, calls } = setup({ facts })
    const h = await active()
    assert.equal(await hosting.review(base.role,window()), 'unavailable')
    assert.equal(calls.at(-1), 'cancel')
    h.invalidate()
    await h.finish()
  }
})

test('a mismatched receipt keeps the role unavailable', async () => {
  const { hosting, active } = setup({ exit: { request: 'rq_other' } })
  const h = await active()
  h.invalidate()
  await assert.rejects(h.finish())
  await assert.rejects(hosting.prepare(base))
})


test('navigation in the same turn as review prevents ticket collection', async () => {
  const { hosting, active, calls } = setup()
  const h = await active()
  const win = window()
  const result = hosting.review(base.role, win)
  win.webContents.emit('did-start-navigation')
  assert.equal(await result, 'cancelled')
  h.invalidate()
  await h.finish()
  assert.deepEqual(calls, ['prepare', 123, 'activate', 'invalidate', 'exit'])
})

test('confirmed exit proceeds even when the sheet ignores abort', async () => {
  const choice = Promise.withResolvers()
  const { hosting, active, calls } = setup({ show: () => choice.promise })
  const h = await active()
  const result = hosting.review(base.role, window())
  await tick()
  h.invalidate()
  const done = h.finish()
  await tick()
  assert.equal(calls.at(-1), 'exit')
  choice.resolve({ response: 2 })
  await done
  assert.equal(await result, 'cancelled')
  assert.ok(!calls.includes('bind'))
})

test('exit still waits for an answer submitted before stop', async () => {
  const answer = Promise.withResolvers()
  const { hosting, active, calls } = setup({ answer: answer.promise })
  const h = await active()
  const result = hosting.review(base.role, window())
  await tick()
  assert.equal(calls.at(-1), 'bind')
  h.invalidate()
  const done = h.finish()
  await tick()
  assert.ok(!calls.includes('exit'))
  answer.resolve()
  assert.equal(await result, 'allowed')
  await done
  assert.equal(calls.at(-1), 'exit')
})

test('main can obtain thread access only for a verified active holder', async () => {
  const { hosting, active } = setup({ session: { threads: value => value } })
  const launch = await active()
  assert.throws(() => hosting.threads(base.role))
  assert.throws(() => launch.verified({ ...holder, harness: 'other' }))
  launch.verified(holder)
  assert.throws(() => hosting.threads('other'))
  assert.throws(() => launch.verified({ ...holder, epoch: 2 }))
  const pinned = hosting.threads(base.role)
  assert.deepEqual(pinned, holder)
  assert.ok(Object.isFrozen(pinned))
  launch.invalidate()
  assert.throws(() => hosting.threads(base.role))
  assert.throws(() => launch.verified(holder))
  await launch.finish()
})

test('loss of verification suspends messaging until the exact pin is verified again', async () => {
  let revoked = 0
  const { hosting, active } = setup({ session:{
    revokeThreads() { revoked++; return true },
    threads(value) { return value },
  } })
  const launch = await active()
  launch.verified(holder)
  assert.equal(launch.unverified(),true)
  assert.equal(launch.unverified(),true)
  assert.equal(revoked,1)
  assert.throws(() => hosting.threads(base.role))
  assert.throws(() => launch.verified({...holder,binding:'bd_other'}))
  launch.verified(holder)
  assert.deepEqual(hosting.threads(base.role),holder)
  launch.invalidate()
  await launch.finish()
})
