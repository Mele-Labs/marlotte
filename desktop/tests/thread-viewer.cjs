'use strict'
// node --test desktop/tests/thread-viewer.cjs. One conversation opened,
// reconnected and closed over the in-memory fake Engine.
const test = require('node:test')
const assert = require('node:assert/strict')
const { createThreadViewer } = require('../thread-viewer.cjs')
const { nativeThreadSession } = require('../native-thread-session.cjs')
const { fakeThreadEngine } = require('./fakes/thread-engine.cjs')
const settle = async () => { for (let i = 0; i < 40; i++) await new Promise(done => setImmediate(done)) }

function fixture(hooks = {}) {
  const engine = fakeThreadEngine()
  const me = engine.role('first-mate'), peer = engine.role('engineer')
  const scope = { ship: engine.ship, voyage: 'work' }
  const thread = engine.open(scope, [me, peer])
  const f = { engine, me, peer, thread, views: [], mine: engine.bind(me), theirs: engine.bind(peer) }
  f.viewer = createThreadViewer({ changed: v => { f.views.push(v); hooks.changed?.(v) } })
  f.replaceMe = () => { f.mine = engine.bind(me) }
  f.post = async (holder, body, options) => {
    const n = engine.calls.length
    const { result } = await engine.as(holder.binding).post(thread, body, options)
    engine.calls.splice(n)
    return result.message
  }
  f.route = () => ({ ...scope, thread, role: { id: me, name: 'first-mate' }, peer, ...f.mine })
  // One fake native session. It keeps its callbacks after they are closed, as
  // a late native event would.
  f.session = (over = {}) => {
    const transport = engine.transportFor(f.mine.binding)
    const s = { feeds: [], closed: 0, hold: null, broken: false,
      async call(request) {
        assert.equal(this, s)
        if (s.hold) await s.hold
        if (s.broken) throw Error('down')
        return transport(request)
      },
      async subscribe(r, callbacks, signal) {
        assert.equal(this, s)
        s.feeds.push({ ...callbacks, signal })
        return { thread: r.thread, binding: r.binding, epoch: r.epoch, close() { s.closed++ } }
      }, ...over }
    return s
  }
  f.given = session => ({ route: f.route(), session })
  f.bodies = () => f.viewer.view().snapshot.messages.map(m => m.body)
  f.at = () => { const { state, reason } = f.viewer.view(); return [state, reason] }
  f.reads = () => engine.calls.filter(c => c.op === 'threads.read').map(c => c.input.after ?? 0)
  return f
}
const CLOSED = { state: 'closed', reason: null, snapshot: null }
const late = (s, thread, seq) => { for (const feed of s.feeds) { feed.hint({ thread, seq }); feed.disconnected('binding_ended') } }

test('nothing is read until open, then main sees each new snapshot', async () => {
  const f = fixture(), s = f.session()
  const request = await f.post(f.mine, 'Check this.', { kind: 'request' })
  await settle()
  assert.deepEqual([f.viewer.view(), f.engine.calls.length, s.feeds.length], [CLOSED, 0, 0])
  const first = f.viewer.open(f.given(s))
  assert.deepEqual([first.state, first.snapshot.messages], ['opening', []])
  await settle()
  assert.deepEqual(f.views.map(v => [v.state, v.snapshot.cursor]), [['opening', 1], ['live', 1]])
  const reply = await f.post(f.theirs, 'Checked.', { reply_to: request })
  s.feeds[0].hint({ thread: f.thread, seq: 2 })
  await settle()
  assert.deepEqual(f.views.at(-1).snapshot.messages.map(m => [m.body, m.replies]), [['Check this.', [reply]], ['Checked.', []]])
  assert.equal(f.views.length, 3)
  assert.equal(f.views[1].snapshot.messages.length, 1)
  assert.deepEqual([...new Set(f.engine.calls.map(c => c.op))].sort(), ['threads.list', 'threads.read'])
  assert.equal(f.engine.state(f.thread, reply, f.me).read_at, undefined)
})

test('a disconnect is seen, keeps the messages, and reads nothing until main reconnects', async () => {
  const f = fixture(), s = f.session()
  await f.post(f.mine, 'One.')
  f.viewer.open(f.given(s))
  await settle()
  s.feeds[0].disconnected('closed')
  assert.deepEqual([f.views.at(-1).state, f.views.at(-1).reason], ['disconnected', null])
  await f.post(f.theirs, 'Two.')
  s.feeds[0].hint({ thread: f.thread, seq: 2 })
  await settle()
  assert.deepEqual([f.bodies(), f.reads(), s.feeds.length], [['One.'], [0], 1])
  assert.equal(f.viewer.reconnect(f.given(s)).state, 'opening')
  await settle()
  assert.deepEqual([f.at(), f.bodies(), f.reads()], [['live', null], ['One.', 'Two.'], [0, 1]])
})

test('close ends everything in the same turn, even with a read under way', async () => {
  const f = fixture(), s = f.session()
  await f.post(f.mine, 'One.')
  f.viewer.open(f.given(s))
  await settle()
  await f.post(f.theirs, 'Two.')
  let release
  s.hold = new Promise(done => { release = done })
  s.feeds[0].hint({ thread: f.thread, seq: 2 })
  await settle()
  const n = f.views.length
  assert.deepEqual(f.viewer.close(), CLOSED)
  assert.deepEqual([s.closed, s.feeds[0].signal.aborted], [1, true])
  release()
  await settle()
  const calls = f.engine.calls.length
  await f.post(f.theirs, 'Three.')
  late(s, f.thread, 3)
  await settle()
  assert.deepEqual([f.viewer.view(), f.views.length, f.engine.calls.length, s.feeds.length], [CLOSED, n, calls, 1])
  assert.deepEqual(f.viewer.close(), CLOSED)
  assert.throws(() => f.viewer.reconnect(f.given(s)), { code: 'closed' })
  // Opened again, it starts empty and reads the thread once.
  assert.deepEqual(f.viewer.open(f.given(f.session())).snapshot.messages, [])
  await settle()
  assert.deepEqual(f.bodies(), ['One.', 'Two.', 'Three.'])
})

test('close while the subscription or the attach is pending reads nothing', async () => {
  const f = fixture()
  await f.post(f.theirs, 'One.')
  let give, closed = 0
  const slow = f.session({ subscribe: r => new Promise(done => { give = () => done({ ...r, close() { closed++ } }) }) })
  f.viewer.open(f.given(slow))
  await settle()
  f.viewer.close()
  give()
  await settle()
  assert.deepEqual([closed, f.engine.calls.length], [1, 0])
  let release
  const s = f.session()
  s.hold = new Promise(done => { release = done })
  f.viewer.open(f.given(s))
  await settle()
  f.viewer.close()
  release()
  await settle()
  assert.deepEqual([f.engine.calls.map(c => c.op), f.views], [['threads.list'], []])
})

test('a replaced session is closed and heard no more, whatever it still says', async () => {
  const f = fixture(), old = f.session(), next = f.session()
  await f.post(f.mine, 'One.')
  f.viewer.open(f.given(old))
  await settle()
  await f.post(f.theirs, 'Two.')
  let release
  old.hold = new Promise(done => { release = done })
  old.feeds[0].hint({ thread: f.thread, seq: 2 }) // a read that ends after the replacement
  await settle()
  f.viewer.reconnect(f.given(next))
  assert.equal(old.closed, 1)
  await settle()
  const n = f.views.length
  assert.deepEqual([f.at(), f.bodies()], [['live', null], ['One.', 'Two.']])
  release()
  late(old, f.thread, 9)
  await settle()
  assert.deepEqual([f.at(), f.bodies(), f.views.length, old.feeds.length], [['live', null], ['One.', 'Two.'], n, 1])
  await f.post(f.theirs, 'Three.')
  next.feeds[0].hint({ thread: f.thread, seq: 3 })
  await settle()
  assert.deepEqual(f.bodies(), ['One.', 'Two.', 'Three.'])
})

test('a lost holder is named, and the later holder continues the same conversation', async () => {
  for (const how of ['reply', 'disconnect']) {
    const f = fixture(), s = f.session()
    await f.post(f.mine, 'One.')
    f.viewer.open(f.given(s))
    await settle()
    f.replaceMe()
    await f.post(f.theirs, 'Two.')
    if (how === 'reply') s.feeds[0].hint({ thread: f.thread, seq: 2 })
    else s.feeds[0].disconnected('binding_ended')
    await settle()
    assert.deepEqual([f.at(), f.views.at(-1).state, f.bodies()], [['disconnected', 'stale_holder'], 'disconnected', ['One.']])
    f.viewer.reconnect(f.given(f.session()))
    await settle()
    assert.deepEqual([f.at(), f.bodies()], [['live', null], ['One.', 'Two.']])
  }
})

test('a failed subscription, read or first catch-up is reported, and recovers', async () => {
  const f = fixture()
  await f.post(f.mine, 'One.')
  f.viewer.open(f.given(f.session({ subscribe: async () => { throw Error('no') } })))
  await settle()
  assert.deepEqual([f.at(), f.views.length], [['disconnected', 'subscribe_failed'], 1])
  const s = f.session()
  s.broken = true
  f.viewer.reconnect(f.given(s))
  await settle()
  const [state, reason] = f.at()
  assert.equal(state, 'live')
  assert.ok(reason)
  s.broken = false
  s.feeds[0].hint({ thread: f.thread })
  await settle()
  assert.deepEqual([f.at(), f.bodies()], [['live', null], ['One.']])
  await f.post(f.theirs, 'Two.')
  s.broken = true
  s.feeds[0].hint({ thread: f.thread, seq: 2 })
  await settle()
  assert.deepEqual([f.at(), f.views.at(-1).reason, f.bodies()], [['live', reason], reason, ['One.']])
})

test('another identity or a bad session is refused and leaves the open conversation as it was', async () => {
  const f = fixture(), s = f.session()
  await f.post(f.mine, 'One.')
  assert.throws(() => createThreadViewer(), { code: 'bad_input' })
  for (const bad of [undefined, {}, { route: f.route() }, { route: f.route(), session: { call() {} } }, { route: { ...f.route(), binding: 'x' }, session: s }])
    assert.throws(() => f.viewer.open(bad), { code: 'bad_input' })
  assert.deepEqual([f.viewer.view(), s.feeds.length], [CLOSED, 0])
  f.viewer.open(f.given(s))
  await settle()
  const n = f.views.length, before = f.viewer.view()
  assert.throws(() => f.viewer.open(f.given(f.session())), { code: 'already_open' })
  const other = f.session()
  const thread = f.engine.open({ ship: f.engine.ship, voyage: 'work' }, [f.me, f.peer])
  for (const change of [{ thread }, { ship: 'other' }, { voyage: 'other' }, { peer: 'owner' }, { role: { id: f.peer, name: 'engineer' } }])
    assert.throws(() => f.viewer.reconnect({ route: { ...f.route(), ...change }, session: other }), { code: 'wrong_conversation' })
  assert.throws(() => f.viewer.reconnect({ route: f.route() }), { code: 'bad_input' })
  await f.post(f.theirs, 'Two.')
  assert.deepEqual([f.viewer.view(), other.feeds.length, s.closed, f.views.length], [before, 0, 0, n])
  s.feeds[0].hint({ thread: f.thread, seq: 2 })
  await settle()
  assert.deepEqual(f.bodies(), ['One.', 'Two.'])
})

test('an observer may throw or close from inside a change', async () => {
  const f = fixture({ changed: () => { throw Error('observer') } })
  await f.post(f.mine, 'One.')
  f.viewer.open(f.given(f.session()))
  await settle()
  assert.deepEqual([f.at(), f.bodies()], [['live', null], ['One.']])
  const g = fixture({ changed: () => g.viewer.close() }), s = g.session()
  await g.post(g.mine, 'One.')
  g.viewer.open(g.given(s))
  await settle()
  assert.deepEqual([g.viewer.view(), g.views.length, s.closed], [CLOSED, 1, 1])
})

test('native code that closes the viewer while its session is replaced leaves it closed', async () => {
  const f = fixture(), next = f.session()
  const s = f.session({ async subscribe(r, callbacks, signal) {
    signal.addEventListener('abort', () => f.viewer.close())
    return { ...r, close() {} }
  } })
  f.viewer.open(f.given(s))
  await settle()
  assert.deepEqual(f.viewer.reconnect(f.given(next)), CLOSED)
  await settle()
  assert.deepEqual([f.viewer.view(), next.feeds.length], [CLOSED, 0])
})

test('it works over the native session wrapper, which one conversation may use again', async () => {
  const f = fixture()
  await f.post(f.mine, 'One.')
  const transport = f.engine.transportFor(f.mine.binding), streams = []
  const { binding, epoch } = f.mine, thread = f.thread
  const endpoint = {
    listing: async () => JSON.stringify(await transport({ op: 'threads.list', v: 1, input: { scope: { ship: f.engine.ship, voyage: 'work' } } })),
    readPage: async (after, limit) => JSON.stringify(await transport({ op: 'threads.read', v: 1, input: { thread, after: Number(after), limit } })),
    begin: () => ({ cancel() {}, async open() {
      const stream = { closed: false, identity: () => JSON.stringify({ thread, binding, epoch }), close() { stream.closed = true },
        next: () => new Promise((give, fail) => Object.assign(stream, { give, fail })) }
      streams.push(stream)
      return stream
    } }),
  }
  const session = nativeThreadSession(endpoint)
  f.viewer.open(f.given(session))
  await settle()
  assert.deepEqual([f.at(), f.bodies()], [['live', null], ['One.']])
  await f.post(f.theirs, 'Two.')
  streams[0].fail(Error('stream lost'))
  await settle()
  assert.deepEqual(f.at(), ['disconnected', null])
  f.viewer.reconnect(f.given(session)) // after a loss
  await settle()
  f.viewer.reconnect(f.given(session)) // and while live
  await settle()
  assert.deepEqual([f.at(), f.bodies(), streams.map(x => x.closed)], [['live', null], ['One.', 'Two.'], [true, true, false]])
  f.viewer.close()
  assert.equal(streams[2].closed, true)
})
