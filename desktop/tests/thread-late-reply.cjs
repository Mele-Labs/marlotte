'use strict'
// node --test desktop/tests/thread-late-reply.cjs. A consumer that already shows
// a message learns of a reply that arrives on a later page, a wake, a resumed
// route or a new one. Everything runs over the in-memory fake Engine.
const test = require('node:test')
const assert = require('node:assert/strict')
const { createThreadClient } = require('../thread-delivery.cjs')
const { createThreadRoutes } = require('../thread-route.cjs')
const { fakeThreadEngine } = require('./fakes/thread-engine.cjs')
const tick = () => new Promise(done => setImmediate(done))
const settle = async () => { for (let i = 0; i < 20; i++) await tick() }

function fixture() {
  const engine = fakeThreadEngine()
  const scope = { ship: engine.ship, voyage: 'work' }
  const me = engine.role('first-mate'), peer = engine.role('engineer')
  const thread = engine.open(scope, [me, peer])
  const routes = createThreadRoutes()
  const f = {
    engine, thread, rows: [], feeds: [],
    mine: engine.bind(me), theirs: engine.bind(peer),
    replaceMe: () => { f.mine = engine.bind(me) },
    replacePeer: () => { f.theirs = engine.bind(peer) },
    post: async (holder, body, options = {}) => (await engine.as(holder.binding).post(thread, body, options)).result.message,
    open: (extra = {}) => routes.open({
      route: { ...scope, thread, role: { id: me, name: 'first-mate' }, peer, ...f.mine },
      session: {
        call: engine.transportFor(f.mine.binding),
        subscribe: async (route, callbacks) => {
          f.feeds.push(callbacks)
          return { thread: route.thread, binding: route.binding, epoch: route.epoch, close() {} }
        },
      },
      consumer: page => { f.rows.push(...page.messages) }, limit: 1, ...extra,
    }),
    // The writable client a session uses directly, given the same displayed rows.
    client: async displayed => {
      const c = createThreadClient({ ...scope, thread, role: { id: me, name: 'first-mate' }, peer, ...f.mine,
        transport: engine.transportFor(f.mine.binding), displayed })
      await c.attach()
      return c
    },
    wake: async seq => { f.feeds.at(-1).hint({ thread, seq }); await settle() },
    reads: () => engine.calls.filter(c => c.op === 'threads.read').map(c => c.input.after),
    kept: () => f.rows.map(({ message, seq, from }) => ({ message, seq, from })),
    onlyReads: () => assert.deepEqual([...new Set(engine.calls.map(c => c.op))].filter(op => !['threads.list', 'threads.read'].includes(op)), []),
  }
  // The setup posts through the same fake, so only the route's calls count.
  f.quietly = async work => { const n = engine.calls.length; const x = await work(); engine.calls.splice(n); return x }
  return f
}
const answers = f => f.rows.map(m => [m.seq, m.answers])

test('a reply on a later page of one catch-up names the message shown on page one', async () => {
  const f = fixture()
  const request = await f.quietly(() => f.post(f.mine, 'Check this.', { kind: 'request' }))
  await f.quietly(() => f.post(f.theirs, 'Checked.', { reply_to: request }))
  await f.open().start()
  assert.deepEqual(answers(f), [[1, null], [2, request]])
  f.onlyReads()
})

test('a reply that arrives on a wake, or while disconnected, comes once and rereads nothing', async () => {
  const f = fixture()
  const request = await f.quietly(() => f.post(f.mine, 'Check this.', { kind: 'request' }))
  const route = f.open()
  await route.start()
  await f.quietly(() => f.post(f.theirs, 'Looking.', { reply_to: request }))
  f.engine.calls.length = 0
  await f.wake(2)
  await f.wake(2)
  assert.deepEqual(answers(f), [[1, null], [2, request]])
  assert.deepEqual(f.reads(), [1])

  f.feeds.at(-1).disconnected('closed')
  await f.quietly(() => f.post(f.theirs, 'Checked.', { reply_to: request }))
  await route.resume()
  assert.deepEqual(answers(f), [[1, null], [2, request], [3, request]])
  assert.ok(f.reads().every(after => after >= 1))
  f.onlyReads()
})

test('a new route learns of a reply to a message it was given, without reading that message', async () => {
  const f = fixture()
  const request = await f.quietly(() => f.post(f.mine, 'Check this.', { kind: 'request' }))
  const first = f.open()
  await first.start()
  const { cursor } = first.stop()
  await f.quietly(() => f.post(f.theirs, 'Checked.', { reply_to: request }))
  f.engine.calls.length = 0
  await f.open({ displayed: f.kept() }).start({ after: cursor })
  assert.deepEqual(answers(f), [[1, null], [2, request]])
  assert.ok(f.reads().every(after => after >= 1))
  assert.equal(f.rows[1].read, false)
  f.onlyReads()
})

test('after both holders are replaced, each message keeps the holder that posted it', async () => {
  const f = fixture()
  const asked = f.mine
  const request = await f.quietly(() => f.post(asked, 'Check this.', { kind: 'request' }))
  await f.open().start()
  const answered = f.theirs
  await f.quietly(() => f.post(answered, 'Checked.', { reply_to: request }))
  f.replacePeer()
  f.replaceMe()
  const route = f.open({ displayed: f.kept() })
  await route.start({ after: 1 })
  const [shown, reply] = f.rows
  assert.deepEqual([shown.fromBinding, shown.fromEpoch], [asked.binding, asked.epoch])
  // The reply is the peer role's, from the holder that posted it. That says
  // nothing about who holds either role now; the route's own pin does.
  assert.equal(reply.answers, request)
  assert.deepEqual([reply.fromBinding, reply.fromEpoch], [answered.binding, answered.epoch])
  assert.notEqual(reply.fromBinding, f.theirs.binding)
  assert.deepEqual([reply.deliveredBinding, route.status().binding], [f.mine.binding, f.mine.binding])
})

test('only a peer reply to this role counts as an answer', async () => {
  const f = fixture()
  const request = await f.quietly(() => f.post(f.mine, 'Check this.', { kind: 'request' }))
  const theirs = await f.quietly(() => f.post(f.theirs, 'Unrelated.'))
  await f.open().start()
  await f.quietly(() => f.post(f.mine, 'One more thing.', { reply_to: request }))
  await f.quietly(() => f.post(f.theirs, 'Adding to mine.', { reply_to: theirs }))
  await f.open({ displayed: f.kept() }).start({ after: 2 })
  assert.deepEqual(answers(f), [[1, null], [2, null], [3, null], [4, null]])
})

test('a reply to a message this route was not given stays unclaimed, and still names it', async () => {
  const f = fixture()
  const request = await f.quietly(() => f.post(f.mine, 'Check this.', { kind: 'request' }))
  await f.quietly(() => f.post(f.theirs, 'Checked.', { reply_to: request }))
  await f.open().start({ after: 1 })
  assert.deepEqual([f.rows[0].answers, f.rows[0].replyTo], [null, request])
})

test('malformed or repeated displayed rows are refused before any call', () => {
  const f = fixture()
  const row = { message: 'ms_' + '0'.repeat(26), seq: 1, from: 'me' }
  for (const displayed of [null, {}, [null], [{ ...row, message: 'ms_x' }], [{ ...row, seq: 0 }], [{ ...row, from: 'owner' }], [row, row],
    [row, { ...row, from: 'peer' }], [row, { ...row, seq: 2 }], [row, { ...row, message: 'ms_' + '1'.repeat(26) }]])
    assert.throws(() => f.open({ displayed }), { code: 'bad_input' })
  assert.deepEqual(f.engine.calls, [])
})

test('a displayed message cannot be replied to until this client has read it', async () => {
  const f = fixture()
  const own = await f.post(f.mine, 'Check this.', { kind: 'request' })
  const theirs = await f.post(f.theirs, 'Which part?')
  const c = await f.client([{ message: own, seq: 1, from: 'me' }, { message: theirs, seq: 2, from: 'peer' }])
  f.engine.calls.length = 0
  for (const replyTo of [own, theirs])
    await assert.rejects(c.post({ key: 'k1', body: 'All of it.', replyTo }), { code: 'unrelated_reply' })
  assert.deepEqual(f.engine.calls, [])

  // Reading a later reply names the displayed message, and still does not allow a reply to it.
  await f.post(f.theirs, 'Checked.', { reply_to: own })
  assert.equal((await c.read({ after: 2 })).messages[0].answers, own)
  await assert.rejects(c.post({ key: 'k1', body: 'All of it.', replyTo: own }), { code: 'unrelated_reply' })

  await c.read()
  assert.equal((await c.post({ key: 'k1', body: 'All of it.', replyTo: theirs })).seq, 4)
})

test('a message read, recovered or posted by this client can be replied to', async () => {
  const f = fixture()
  const recovered = await f.post(f.mine, 'Check this.', { key: 'first' })
  const c = await f.client([])
  await assert.rejects(c.post({ key: 'k1', body: 'More.', replyTo: recovered }), { code: 'unrelated_reply' })
  await c.recover({ key: 'first' })
  const posted = await c.post({ key: 'k1', body: 'More.', replyTo: recovered })
  assert.equal((await c.post({ key: 'k2', body: 'And more.', replyTo: posted.message })).seq, 3)
})

test("the Engine's messages win over displayed rows that contradict them", async () => {
  const f = fixture()
  const own = await f.post(f.mine, 'Check this.', { kind: 'request' })
  const theirs = await f.post(f.theirs, 'Which part?')
  await f.post(f.theirs, 'Checked.', { reply_to: own })
  await f.post(f.theirs, 'Never mind.', { reply_to: theirs })
  const read = async (displayed, after) => (await (await f.client(displayed)).read({ after })).messages.map(m => m.answers)

  // Read here: the Engine's author and place are used, whatever was displayed.
  assert.deepEqual(await read([{ message: own, seq: 9, from: 'peer' }, { message: theirs, seq: 1, from: 'me' }], 0), [null, null, own, null])
  // Not read here: a row displayed at or after its reply, or in the place of a message that was read, names nothing.
  assert.deepEqual(await read([{ message: own, seq: 3, from: 'me' }], 2), [null, null])
  assert.deepEqual(await read([{ message: own, seq: 9, from: 'me' }], 2), [null, null])
  assert.deepEqual(await read([{ message: own, seq: 2, from: 'me' }], 1), [null, null, null])
  assert.deepEqual(await read([{ message: own, seq: 1, from: 'peer' }], 2), [null, null])
  assert.deepEqual(await read([{ message: own, seq: 1, from: 'me' }], 2), [own, null])
})
