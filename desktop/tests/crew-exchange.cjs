'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const { exchanges } = require('../crew-exchange.cjs')
const { fakeThreadEngine } = require('./fakes/thread-engine.cjs')
const tick = () => new Promise(done => setImmediate(done))

function fixture(send = () => true, deadline) {
  const engine = fakeThreadEngine()
  const scope = { ship: engine.ship, voyage: 'work' }
  const names = ['first-mate', 'engineer']
  const roles = names.map(name => ({ name, id: engine.role(name) }))
  const held = roles.map(r => engine.bind(r.id))
  const thread = engine.open(scope, roles.map(r => r.id))
  const signals = [], feeds = [], authors = []
  function threads(name) {
    const i = names.indexOf(name)
    const id = { ...scope, thread, role: roles[i], peer: roles[1-i].id, ...held[i] }
    const call = async (op, input) => JSON.stringify(await engine.transportFor(id.binding)({ op, input, v: 1 }))
    const identity = () => JSON.stringify(id)
    return { conversation: () => ({
      identity,
      listing: () => call('threads.list', { scope }),
      readPage: after => call('threads.read', { thread, after: Number(after) }),
      begin: () => ({ open: () => {
        const feed = feeds[i] = {
          identity, close() { this.closed = true },
          next() { this.read = Promise.withResolvers(); return this.read.promise },
        }
        return feed
      } }),
    }) }
  }
  const service = exchanges(scope.ship, threads, (id, valid, signal, author) => {
    authors.push(author)
    signals.push(id.role.name)
    return send(id, valid, signal)
  }, deadline)
  return {
    signals, service, feeds, engine, roles, authors, held,
    arm: () => service.arm({ thread, voyage: scope.voyage, sender: names[0], recipient: names[1] }),
    post: async (i, kind, reply_to) => (await engine.as(held[i].binding).post(thread, 'peer content', { kind, reply_to })).result.message,
    hint: async value => {
      for (const feed of feeds) feed.read.resolve(JSON.stringify({ event: 'c_0000000000000001', value }))
      await tick()
    },
  }
}

test('one verified request and one linked reply, no echo or duplicate turn', async () => {
  const f = fixture()
  const live = await f.arm()
  await assert.rejects(f.arm())
  const request = await f.post(0, 'request')
  await f.hint('1')
  await f.hint('catch-up')
  assert.deepEqual(f.signals, ['engineer'])
  await f.post(1, 'message', request)
  await f.hint('2')
  assert.equal(await live.done, 'signalled')
  assert.deepEqual(f.signals, ['engineer', 'first-mate'])
  assert.deepEqual(f.authors, [undefined, { id: f.roles[1].id, binding: f.held[1].binding, epoch: f.held[1].epoch }])
  assert.ok(f.feeds.every(x => x.closed))
  await assert.rejects(f.arm())
  assert.equal(f.signals.length, 2)
})

test('history, wrong direction, non-request and unrelated reply cannot trigger turns', async () => {
  const old = fixture()
  await old.post(0, 'request')
  await assert.rejects(old.arm())
  assert.deepEqual(old.signals, [])
  for (const [i, kind] of [[1,'request'],[0,'message']]) {
    const f = fixture()
    const live = await f.arm()
    await f.post(i, kind)
    await f.hint('1')
    assert.equal(await live.done, 'refused')
    assert.deepEqual(f.signals, [])
  }
  const f = fixture()
  const live = await f.arm()
  await f.post(0, 'request')
  await f.hint('1')
  await f.post(1, 'message')
  await f.hint('2')
  assert.equal(await live.done, 'refused')
  assert.deepEqual(f.signals, ['engineer'])
})

test('revocation cancels a held signal before release', async () => {
  const gate = Promise.withResolvers()
  const sent = []
  const f = fixture(async (id, valid, signal) => {
    await gate.promise
    if (!signal.aborted && valid()) sent.push(id)
    return false
  })
  const live = await f.arm()
  await f.post(0, 'request')
  await f.hint('1')
  assert.deepEqual(f.signals, ['engineer'])
  f.service.invalidate('first-mate')
  gate.resolve()
  await tick()
  assert.equal(await live.done, 'stopped')
  assert.deepEqual(sent, [])
})

test('Stop releases an arm held in native lookup without waiting for the endpoint', async () => {
  const service = exchanges('ship', () => ({ conversation: () => new Promise(() => {}) }), assert.fail)
  const input = { sender: 'a', recipient: 'b' }
  const held = service.arm(input)
  service.invalidate('a')
  await assert.rejects(held)
  const second = service.arm(input)
  service.close()
  await assert.rejects(second)
})

test('deadline frees both subscriptions and permits another arm', async () => {
  const f = fixture(assert.fail, 50)
  const keepAlive = setTimeout(assert.fail, 2000)
  try {
    const live = await f.arm()
    assert.equal(await live.done, 'expired')
    assert.ok(f.feeds.every(x => x.closed))
    const again = await f.arm()
    again.stop()
    assert.equal(await again.done, 'stopped')
  } finally { clearTimeout(keepAlive) }
})
