'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const { nativeThreadSession } = require('../native-thread-session.cjs')
const route = { thread: 't', binding: 'b', epoch: 2 }
const event = 'c_000000000000000a'
const tick = () => new Promise(resolve => setImmediate(resolve))
function fixture() {
  const opens = [], calls = [], hints = [], lost = []
  const session = nativeThreadSession({
    begin() {
      const wait = Promise.withResolvers()
      const stream = {
        cancels: 0, closes: 0, reads: [],
        identity: () => JSON.stringify(route),
        close() { this.closes++ },
        next() { const read = Promise.withResolvers(); this.reads.push(read); return read.promise },
        grant() { wait.resolve(this) },
      }
      opens.push(stream)
      return { open: () => wait.promise, cancel: () => { stream.cancels++ } }
    },
    listing() { calls.push('list'); return '{}' },
    readPage(after, limit) { calls.push([after, limit]); return '{}' },
  })
  const start = () => {
    const controller = new AbortController()
    const handle = session.subscribe(route, { hint: h => hints.push(h), disconnected: r => lost.push(r) }, controller.signal)
    return { controller, handle, stream: opens.at(-1) }
  }
  return { opens, calls, hints, lost, session, start }
}

test('abort cancels pending native work synchronously and a late grant closes only itself', async () => {
  const f = fixture()
  const a = f.start()
  await assert.rejects(f.start().handle)
  assert.equal(f.opens.length, 1)
  a.controller.abort()
  assert.equal(a.stream.cancels, 1)
  const b = f.start()
  b.stream.grant()
  const handle = await b.handle
  a.stream.grant()
  await assert.rejects(a.handle)
  assert.deepEqual(f.opens.map(s => s.closes), [1, 0])
  b.controller.abort()
  handle.close()
  b.stream.reads[0].resolve(JSON.stringify({ value: '1', event }))
  await tick()
  assert.deepEqual([b.stream.closes, f.hints, f.lost], [1, [], []])
})

test('a different native holder never reads or provides a handle', async () => {
  const f = fixture()
  const a = f.start()
  a.stream.identity = () => JSON.stringify({ ...route, epoch: 1 })
  a.stream.grant()
  await assert.rejects(a.handle)
  assert.deepEqual([a.stream.closes, a.stream.reads.length], [1, 0])
})

test('only page reads on this thread and scoped listing pass, with no integer truncation', async () => {
  const f = fixture()
  const send = (op, input) => f.session.call({ op, input, v: 1 })
  await assert.rejects(send('threads.list'))
  const a = f.start()
  a.stream.grant()
  const handle = await a.handle
  await send('threads.list')
  await send('threads.read', { thread: 't', after: 2 ** 40 })
  for (const input of [{ thread: 'x' }, { thread: 't', key: 'x' }, { thread: 't', limit: 501 }])
    await assert.rejects(send('threads.read', input))
  await assert.rejects(send('threads.post'))
  await assert.rejects(send('threads.mark_read'))
  handle.close()
  await assert.rejects(send('threads.list'))
  assert.deepEqual(f.calls, ['list', [String(2 ** 40), 100]])
})

test('forward hints alone and distinguish a revoked holder from a broken stream', async () => {
  const f = fixture()
  for (const value of ['invalid', 'disconnected', '01']) {
    const a = f.start()
    a.stream.grant()
    await a.handle
    a.stream.reads[0].resolve(JSON.stringify({ value: '4', event, body: 'omitted' }))
    await tick()
    a.stream.reads[1].resolve(JSON.stringify({ value, event }))
    await tick()
    assert.equal(a.stream.closes, 1)
  }
  assert.deepEqual(f.hints, Array(3).fill({ thread: 't', event, seq: 4 }))
  assert.deepEqual(f.lost, ['binding_ended', undefined, undefined])
})

test('revocation during open ends the holder even when cancellation throws', async () => {
  const lost = []
  const session = nativeThreadSession({
    begin: () => ({ open: async () => null, cancel() { throw Error('failed cleanup') } }),
  })
  await assert.rejects(session.subscribe(route, { disconnected: x => lost.push(x) }, new AbortController().signal))
  assert.deepEqual(lost, ['binding_ended'])
})

test('a broken native close cannot suppress disconnect or leak a rejected cleanup promise', async () => {
  const f = fixture()
  for (const fail of [() => { throw Error() }, () => Promise.reject(Error())]) {
    const a = f.start()
    a.stream.close = fail
    a.stream.grant()
    await a.handle
    a.stream.reads[0].reject(Error())
    await tick()
  }
  assert.deepEqual(f.lost, [undefined, undefined])
})

test('a late page cannot cross attempts', async () => {
  const reply = Promise.withResolvers()
  const session = nativeThreadSession({
    begin: () => ({ open: async () => ({
      identity: () => JSON.stringify(route), close() {}, next: () => new Promise(() => {}),
    }) }),
    readPage: () => reply.promise,
  })
  const open = () => session.subscribe(route, {}, new AbortController().signal)
  const first = await open()
  const read = session.call({ op: 'threads.read', v: 1, input: { thread: route.thread } })
  first.close()
  const next = await open()
  reply.resolve('{}')
  await assert.rejects(read)
  next.close()
})
