'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const { PassThrough } = require('node:stream')
const { fakeThreadEngine } = require('./fakes/thread-engine.cjs')
const { createThreadClient } = require('../thread-delivery.cjs')
const { reviewBroker, offlineReviews } = require('../review-broker.cjs')

function fixture({ corrupt, record, after } = {}) {
  const engine = fakeThreadEngine()
  const scope = { ship: engine.ship, voyage: 'work' }
  const names = ['first-mate', 'engineer']
  const roles = names.map(name => ({ name, id: engine.role(name) }))
  const held = roles.map(r => engine.bind(r.id))
  const thread = engine.open(scope, roles.map(r => r.id))
  const live = { current: () => true, done: new Promise(() => {}) }
  const events = []
  function access(name) {
    const i = names.indexOf(name)
    const id = { ...scope, thread, role: roles[i], peer: roles[1-i].id, ...held[i] }
    const call = (op, input, key) => engine.transportFor(id.binding)({ op, input, v: 1, idempotency_key: key })
    return { conversation: () => ({
      identity: () => JSON.stringify(id),
      listing: async () => JSON.stringify(await call('threads.list', { scope })),
      async post(body, kind, reply, key) {
        events.push('post')
        await call('threads.post', { thread, body, kind, ...(reply && { reply_to: reply }) }, key)
        after?.()
        throw Error('Reply lost')
      },
      async lookup(key) {
        events.push('lookup')
        const reply = await call('threads.read', { thread, key })
        corrupt?.(reply.result.messages[0])
        return JSON.stringify(reply)
      },
      acknowledgePost() { events.push('ack') },
    }) }
  }
  return { ...scope, access, thread, live, events, client: createThreadClient,
    record(row) { events.push('record'); record?.(row) } }
}

test('lost receipt recovers by key before durable recording and acknowledgment', async () => {
  const f = fixture()
  const broker = await reviewBroker(f)
  const send = () => broker.dispatch('first-mate', [f.thread, 'request', 'check'])
  await assert.rejects(send())
  broker.enable()
  assert.deepEqual(await send(), { ok: true })
  await assert.rejects(send())
  assert.deepEqual(f.events, ['post', 'lookup', 'record', 'ack'])
})

for (const fault of ['body', 'record', 'stop']) test('no acknowledgment or resend after ' + fault + ' failure', async () => {
  let broker
  const f = fixture({
    corrupt(m) { if (fault === 'body') m.body = 'different' },
    record() { if (fault === 'record') throw Error('Disk full') },
    after() { if (fault === 'stop') broker.close() },
  })
  broker = await reviewBroker(f)
  broker.enable()
  const send = () => broker.dispatch('first-mate', [f.thread, 'request', 'check'])
  await assert.rejects(send())
  await assert.rejects(send())
  assert.deepEqual(f.events, ['post', 'lookup', 'record'].slice(0, { stop: 1, body: 2, record: 3 }[fault]))
})

test('temporary verification loss retires consent, terminal exit destroys the pipe', async () => {
  const f = fixture()
  const service = offlineReviews(f)
  const pipe = new PassThrough()
  service.bind('first-mate', pipe)
  service.bind('engineer', new PassThrough())
  const previous = await service.prepare(f)
  service.retire()
  assert.throws(() => previous.enable())
  assert.equal(pipe.destroyed, false)
  const next = await service.prepare(f)
  next.enable()
  service.invalidate('first-mate')
  assert.equal(pipe.destroyed, true)
  await assert.rejects(service.prepare(f))
  service.stop()
})
