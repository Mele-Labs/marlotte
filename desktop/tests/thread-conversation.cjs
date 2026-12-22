'use strict'
// node --test desktop/tests/thread-conversation.cjs. One conversation kept
// across real routes over the in-memory fake Engine.
const test = require('node:test')
const assert = require('node:assert/strict')
const { createThreadConversation } = require('../thread-conversation.cjs')
const { createThreadRoutes } = require('../thread-route.cjs')
const { fakeThreadEngine } = require('./fakes/thread-engine.cjs')
const settle = async () => { for (let i = 0; i < 20; i++) await new Promise(done => setImmediate(done)) }

function fixture() {
  const engine = fakeThreadEngine()
  const me = engine.role('first-mate'), peer = engine.role('engineer')
  const scope = { ship: engine.ship, voyage: 'work' }
  const thread = engine.open(scope, [me, peer])
  const identity = { ...scope, thread, role: { id: me, name: 'first-mate' }, peer }
  const f = { engine, me, peer, thread, identity, routes: createThreadRoutes(), feeds: [], pages: [],
    mine: engine.bind(me), theirs: engine.bind(peer), conversation: createThreadConversation(identity) }
  f.replaceMe = () => { f.mine = engine.bind(me) }
  // The parties' own posts and reads are not the route's, so they are not counted.
  f.quietly = async work => { const n = engine.calls.length; const x = await work(); engine.calls.splice(n); return x }
  f.post = (holder, body, options) => f.quietly(async () => (await engine.as(holder.binding).post(thread, body, options)).result.message)
  f.route = () => ({ ...identity, ...f.mine })
  f.open = (given = f.conversation.prepare(f.route())) => {
    const { binding } = given.route
    // The real routes, with each page noted as it is delivered.
    const noting = { open: x => f.routes.open({ ...x, consumer: page => { f.pages.push(page); return x.consumer(page) } }) }
    const route = given.open(noting, { limit: 1,
      session: {
        call: engine.transportFor(binding),
        subscribe: async (r, callbacks) => { f.feeds.push(callbacks); return { thread: r.thread, binding: r.binding, epoch: r.epoch, close() {} } },
      } })
    return { ...route, start: () => route.start({ after: given.after }) }
  }
  f.wake = async seq => { f.feeds.at(-1).hint({ thread, seq }); await settle() }
  f.held = () => f.conversation.snapshot().messages
  f.brief = () => f.held().map(m => [m.seq, m.from, m.read, m.replies])
  return f
}
// What a preparation hands the routes when it opens, without opening one.
const handed = given => { let x; given.open({ open: y => { x = y } }); return x }
const contradiction = { code: 'contradiction' }

test('a late reply joins the earlier row and leaves its read state alone', async () => {
  const f = fixture()
  const request = await f.post(f.mine, 'Check this.', { kind: 'request' })
  const route = f.open()
  await route.start()
  const before = f.conversation.snapshot()
  const reply = await f.post(f.theirs, 'Checked.', { reply_to: request })
  await f.wake(2)
  assert.deepEqual(f.brief(), [[1, 'me', false, [reply]], [2, 'peer', false, []]])
  assert.deepEqual([before.cursor, before.messages[0].replies], [1, []])
  assert.equal(f.conversation.snapshot().cursor, 2)
  const { replies, ...rest } = f.held()[0], { replies: none, ...was } = before.messages[0]
  assert.deepEqual(rest, was)
  // The Engine agrees that nothing was marked read, and heard only lists and reads.
  assert.equal(f.engine.state(f.thread, reply, f.me).read_at, undefined)
  assert.deepEqual([...new Set(f.engine.calls.map(c => c.op))].sort(), ['threads.list', 'threads.read'])
})

test("this role's own reply is listed on the peer's row, and a party's follow-up to itself is not", async () => {
  const f = fixture()
  const question = await f.post(f.theirs, 'Which part?')
  await f.post(f.theirs, 'I mean the first.', { reply_to: question })
  const answer = await f.post(f.mine, 'All of it.', { reply_to: question })
  await f.open().start()
  assert.deepEqual(f.brief().map(row => row[3]), [[answer], [], []])
})

test('a later holder continues from the captured cursor and rows', async () => {
  const f = fixture()
  const request = await f.post(f.mine, 'Check this.', { kind: 'request' })
  await f.post(f.theirs, 'Looking.')
  await f.open().start()
  f.replaceMe()
  const reply = await f.post(f.theirs, 'Checked.', { reply_to: request })
  f.engine.calls.length = 0
  const given = f.conversation.prepare(f.route())
  assert.equal(given.after, 2)
  assert.deepEqual(given.displayed.map(d => [d.seq, d.from]), [[1, 'me'], [2, 'peer']])
  await f.open(given).start()
  assert.deepEqual(f.engine.calls.filter(c => c.op === 'threads.read').map(c => c.input.after), [2])
  assert.deepEqual(f.brief(), [[1, 'me', false, [reply]], [2, 'peer', false, []], [3, 'peer', false, []]])
})

test('a page that comes again adds nothing, and brings only receipts the Engine has since set', async () => {
  const f = fixture()
  const request = await f.post(f.mine, 'Check this.')
  await f.post(f.theirs, 'Checked.', { reply_to: request })
  await f.open().start()
  const once = f.held()
  await f.quietly(() => f.engine.as(f.theirs.binding).read(f.thread))
  await f.quietly(() => f.engine.as(f.theirs.binding).markRead(f.thread, request))
  const unread = f.pages[0]
  const given = f.conversation.prepare(f.route())
  // Reads it all once more.
  await f.open({ ...given, after: 0, open: (routes, o) => given.open({ open: x => routes.open({ ...x, displayed: [] }) }, o) }).start()
  const [first, second] = f.held()
  assert.deepEqual([first.delivered, first.read, first.deliveredBinding], [true, true, f.theirs.binding])
  assert.deepEqual([first.replies, second], [once[0].replies, once[1]])
  // A page read before the receipt was set does not take it back.
  handed(given).consumer(unread)
  assert.deepEqual(f.held(), [first, second])
  assert.equal(f.conversation.snapshot().cursor, 2)
})

test('preparing displaces nothing; a delivery from a later route does', async () => {
  const f = fixture()
  await f.post(f.mine, 'One.')
  const first = f.open()
  await first.start()
  const later = f.conversation.prepare(f.route())
  await f.post(f.theirs, 'Two.')
  await f.wake(2)
  assert.equal(first.status().cursor, 2)
  handed(later).consumer(f.pages[1])
  await f.post(f.theirs, 'Three.')
  await f.wake(3)
  assert.deepEqual([first.status().cursor, first.status().reading], [2, { at: 'deliver', code: 'consumer_failed' }])
  assert.equal(f.held().length, 2)
})

test('an older preparation opened after a newer route delivered is refused, and the working route stays', async () => {
  const f = fixture()
  await f.post(f.mine, 'One.')
  const older = f.conversation.prepare(f.route()), newer = f.conversation.prepare(f.route())
  const working = f.open(newer)
  await working.start()
  assert.equal(working.status().cursor, 1)
  f.engine.calls.length = 0
  assert.throws(() => f.open(older), { code: 'replaced' })
  await settle()
  assert.deepEqual([f.engine.calls.length, f.feeds.length], [0, 1])
  await f.post(f.theirs, 'Two.')
  await f.wake(2)
  const { state, ended, cursor, reading } = working.status()
  assert.deepEqual({ state, ended, cursor, reading }, { state: 'live', ended: null, cursor: 2, reading: null })
  assert.deepEqual(f.held().map(m => m.seq), [1, 2])
  // Prepared again, it is the latest, and takes over from where the messages end.
  const next = f.open()
  await next.start()
  await f.post(f.theirs, 'Three.')
  await f.wake(3)
  assert.deepEqual([working.status().ended, next.status().cursor, next.status().reading], ['replaced', 3, null])
  assert.deepEqual(f.held().map(m => m.seq), [1, 2, 3])
})

test('an older preparation is refused as soon as a newer one opens, before anything is delivered', async () => {
  const f = fixture()
  await f.post(f.mine, 'One.')
  const older = f.conversation.prepare(f.route()), newer = f.conversation.prepare(f.route())
  const working = f.open(newer)
  assert.throws(() => f.open(older), { code: 'replaced' })
  await working.start()
  assert.deepEqual([working.status().state, working.status().cursor], ['live', 1])
})

test('an older route opened in order but started last does not end the working one', async () => {
  const f = fixture()
  await f.post(f.mine, 'One.')
  const older = f.open(), working = f.open()
  await working.start()
  await older.start()
  assert.deepEqual([older.status().ended, f.feeds.length], ['replaced', 1])
  await f.post(f.theirs, 'Two.')
  await f.wake(2)
  assert.deepEqual([working.status().state, working.status().cursor, working.status().reading], ['live', 2, null])
  assert.deepEqual(f.held().map(m => m.seq), [1, 2])
})

test('a preparation whose route is refused does not block an older one', async () => {
  const f = fixture()
  await f.post(f.mine, 'One.')
  const older = f.conversation.prepare(f.route()), newer = f.conversation.prepare(f.route())
  assert.throws(() => newer.open(f.routes, {}), { code: 'bad_input' })
  const route = f.open(older)
  await route.start()
  assert.deepEqual([route.status().state, route.status().cursor], ['live', 1])
})

test('another thread, role, peer, ship or Voyage gets no cursor or rows', async () => {
  const f = fixture()
  await f.post(f.mine, 'Check this.')
  await f.open().start()
  const other = f.engine.open({ ship: f.engine.ship, voyage: 'work' }, [f.me, f.peer])
  for (const change of [{ thread: other }, { ship: 'other' }, { voyage: 'other' }, { peer: 'owner' },
    { role: { id: f.me, name: 'pilot' } }, { role: { id: f.peer, name: 'first-mate' } },
    { role: { id: f.peer, name: 'engineer' }, peer: f.me }])
    assert.throws(() => f.conversation.prepare({ ...f.route(), ...change }), { code: 'wrong_conversation' })
  for (const bad of [undefined, null, {}, { ...f.route(), role: null }])
    assert.throws(() => f.conversation.prepare(bad), { code: 'bad_input' })
  assert.throws(() => createThreadConversation({ ...f.identity, thread: '' }), { code: 'bad_input' })
  assert.throws(() => handed(f.conversation.prepare(f.route())).consumer({ ...f.pages[0], thread: other }), { code: 'wrong_conversation' })
})

test('a page that contradicts what is held is refused whole', async () => {
  const f = fixture()
  const request = await f.post(f.mine, 'Check this.', { kind: 'request' })
  await f.quietly(() => f.engine.as(f.theirs.binding).read(f.thread))
  await f.open().start()
  const reply = await f.post(f.theirs, 'Checked.', { reply_to: request })
  const before = f.conversation.snapshot()
  const probe = createThreadConversation(f.identity) // reads the genuine second page
  await f.open(probe.prepare(f.route())).start()
  const [one] = f.pages[0].messages, two = f.pages.at(-1).messages[0]
  assert.equal(two.message, reply)
  const { consumer } = handed(f.conversation.prepare(f.route()))
  const id = 'ms_' + 'Z'.repeat(26)
  for (const messages of [
    [{ ...one, seq: 2 }], [{ ...one, from: 'peer' }], [{ ...one, body: 'Changed.' }], [{ ...one, fromEpoch: 9 }],
    [{ ...one, deliveredBinding: f.mine.binding }],                       // held, and different
    [{ ...one, message: id }],                                            // another message in a held place
    [two, { ...two, message: id }], [two, one],                           // out of order
    [two, { ...two, seq: 3 }],                                            // one message in two places
    [{ ...two, answers: null }], [{ ...two, replyTo: null }], [{ ...two, from: 'me' }], // the link disagrees
  ]) {
    assert.throws(() => consumer({ thread: f.thread, through: messages.at(-1).seq, messages }), contradiction)
    assert.deepEqual(f.conversation.snapshot(), before)
  }
  assert.throws(() => consumer({ thread: f.thread, through: 9, messages: [two] }), contradiction)
  assert.deepEqual(f.conversation.snapshot(), before)
  consumer({ thread: f.thread, through: 2, messages: [two] })
  assert.deepEqual(f.brief().map(row => row[3]), [[reply], []])
})

test('a message below the cursor that was never held is refused', async () => {
  const f = fixture()
  await f.post(f.mine, 'One.')
  await f.post(f.theirs, 'Two.')
  await f.open().start()
  const fresh = createThreadConversation(f.identity)
  const { consumer } = handed(fresh.prepare(f.route()))
  consumer(f.pages[1])
  assert.throws(() => consumer(f.pages[0]), contradiction)
  assert.equal(fresh.snapshot().messages.length, 1)
})

test('it offers no way to act, and hands out nothing that can be changed', async () => {
  const f = fixture()
  await f.post(f.mine, 'Check this.')
  await f.open().start()
  assert.deepEqual(Object.keys(f.conversation), ['prepare', 'snapshot'])
  const given = f.conversation.prepare(f.route())
  assert.deepEqual(Object.keys(given), ['route', 'displayed', 'after', 'open'])
  const s = f.conversation.snapshot()
  for (const x of [f.conversation, given, given.route, given.route.role, given.displayed, given.displayed[0],
    s, s.role, s.messages, s.messages[0], s.messages[0].refs, s.messages[0].replies]) assert.ok(Object.isFrozen(x))
})
