'use strict'
// Closing for an update, and an updater that fails, is cancelled or can't be started around that moment.
const assert = require('node:assert/strict')
const { test } = require('node:test')
const { closer } = require('../closing.cjs')
const { tick, BUILDS, make, ready, older } = require('./fixtures/updates-app.cjs')

// The real closing.cjs, joined to it as main.cjs does.
function closes({ status, slow = 20 } = {}) {
  const it = make({ status }), { own, phase, now, did } = it, views = new Set(), page = { answer: true, slow }
  const view = { send() {}, async executeJavaScript() { await tick(page.slow); return page.answer } }
  views.add(view)
  const c = closer({ app: { exit: code => did.push('exit ' + code) }, views, windowOf: v => views.has(v) ? { isFocused: () => true, destroy() { views.delete(v); now.away = true } } : null,
    end: async () => { await page.ending?.(); await phase.end() }, why() {}, phase })
  now.quits = () => c.close([...views], true, 'update')
  return { ...it, page, c, views }
}

test('an updater that ends while Marlotte gets ready to close keeps it open, and that is said', async () => {
  const { own, did, children } = closes({ slow: 60 })
  void own.act('update', BUILDS[0].tag)
  await tick()
  await ready(children[0])
  children[0].emit('close')
  await tick(100)
  assert.ok(!did.some(did => did.startsWith('exit')), did.join())
  assert.deepEqual([(await own.read()).state, (await own.read()).problem.kind], ['idle', 'unknown'])
})

test('one that ends when closing can’t be undone any more opens Marlotte again', async () => {
  const { own, did, page, children } = closes()
  page.ending = async () => { children[0].emit('close') }
  void own.act('update', BUILDS[0].tag)
  await tick()
  await ready(children[0])
  await tick(60)
  assert.deepEqual(did.slice(-2), ['relaunch', 'exit 0'])
})

test('an ordinary quit never opens Marlotte again', async () => {
  const { own, did, c, views } = closes()
  await own.read()
  await c.close([...views], true)
  assert.deepEqual(did, ['status', 'exit 0'])
})

test('Cancel while a refused quit is tried again keeps Marlotte open', async () => {
  const { own, did, page, children } = closes()
  page.answer = false
  void own.act('update', BUILDS[0].tag)
  await tick()
  await ready(children[0])
  await tick(60)
  assert.equal((await own.read()).state, 'waiting')
  Object.assign(page, { answer: true, slow: 100 })
  await tick(1000)
  assert.equal(did.filter(did => did === 'quit').length, 2)
  await own.act('cancel')
  await tick(200)
  assert.ok(!did.some(did => did.startsWith('exit')), did.join())
  assert.equal((await own.read()).state, 'idle')
})

test('what a cancelled updater still had to say is not heard', async () => {
  const { own, did, children } = make()
  void own.act('update', BUILDS[0].tag)
  await tick()
  await own.act('cancel')
  await ready(children[0])
  assert.equal((await own.read()).state, 'idle')
  assert.ok(!did.includes('quit'))
})

for (const away of [false, true]) test(`an updater that can’t be started says so and can be pressed again${away ? ', and with no window the Engine runs' : ''}`, async () => {
  const { own, did, now, children } = make({ status: older })
  await own.act('countKept', 'one')
  Object.assign(now, { unspawnable: true, away })
  await own.act('bringBack', { name: 'one', state: 'seen' }).catch(() => {})
  await tick()
  const view = await own.read()
  assert.deepEqual([view.state, view.problem], ['idle', { kind: 'unknown', details: 'spawn EPERM' }])
  assert.equal(did.includes('resume'), away)
  Object.assign(now, { unspawnable: false, away: false })
  void own.act('update', BUILDS[0].tag)
  await tick()
  assert.equal(children.length, 1)
  children[0].emit('close')
})

for (const what of ['look', 'quits']) test(`${what === 'look' ? 'looking at who is working' : 'the quit'} fails: the update is let go, said, and the Engine runs`, async () => {
  const { own, did, now, children } = make({ status: older })
  await own.act('countKept', 'one')
  void own.act('bringBack', { name: 'one', state: 'seen' })
  await tick()
  now[what] = async () => { throw Error('it broke') }
  await ready(children[0])
  await tick()
  const view = await own.read()
  assert.deepEqual([view.state, view.problem], ['idle', { kind: 'unknown', details: 'it broke' }])
  assert.equal(did.at(-1), 'resume')
  assert.equal(children[0].wrote, '')
})
