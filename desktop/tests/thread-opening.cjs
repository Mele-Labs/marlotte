'use strict'
// Explicit thread opening over the fake threads.* Engine, a scripted
// SessionThreads that stands for the native one, and an in-memory store that
// stands for main's durable one.
const test = require('node:test')
const assert = require('node:assert/strict')
const { createThreadOpenings, ThreadOpeningError } = require('../thread-opening.cjs')
const { createThreadRoutes } = require('../thread-route.cjs')
const { fakeThreadEngine } = require('./fakes/thread-engine.cjs')

const SCOPE = { ship: 'marlotte', voyage: 'crew-messaging' }
const settled = () => new Promise(resolve => setImmediate(resolve))
const flush = async (n = 8) => { for (let i = 0; i < n; i++) await settled() }

function world() {
  const engine = fakeThreadEngine()
  const me = engine.role('navigator')
  const peer = engine.role('bosun')
  const cook = engine.role('cook')
  engine.bind(peer)
  const names = { bosun: peer, cook }
  const pair = (held, over = {}) => ({ ...SCOPE, role: { name: 'navigator', id: me }, peer: { name: 'bosun', id: peer }, ...held, ...over })
  return { engine, me, peer, cook, names, pair, bind: () => engine.bind(me) }
}

// main's durable store, in memory. A gated step waits for release().
function keeper() {
  const kept = new Map() // key -> { intent (as JSON), outcome }
  const log = []
  const gate = new Set()
  const waiting = []
  const fail = new Set()
  const step = async (name, work) => {
    log.push(name)
    if (gate.has(name)) await new Promise(resolve => waiting.push({ name, resolve }))
    if (fail.has(name)) throw Error(`${name} failed`)
    return work()
  }
  const store = {
    record: intent => step('record', () => {
      if (kept.has(intent.key)) return false
      kept.set(intent.key, { intent: JSON.stringify(intent), outcome: null })
      return true
    }),
    pending: () => step('pending', () => [...kept.values()].filter(x => x.outcome === null).map(x => JSON.parse(x.intent))),
    settle: (key, outcome) => step('settle', () => {
      const x = kept.get(key)
      assert.ok(x && x.outcome === null, 'settles only a pending intent')
      x.outcome = JSON.parse(JSON.stringify(outcome))
    }),
  }
  const release = name => {
    const i = waiting.findIndex(x => x.name === name)
    assert.ok(i >= 0, `nothing waiting on ${name}`)
    gate.delete(name)
    waiting.splice(i, 1)[0].resolve()
  }
  return { store, kept, log, gate, fail, release, waiting, outcome: key => kept.get(key)?.outcome, intent: key => JSON.parse(kept.get(key).intent) }
}

// The trusted native SessionThreads for one binding. openThread sends
// threads.open with the key and resolves to the whole reply as JSON, as
// native does; a lost reply is the plain native failure. conversation()
// hands back an endpoint whose identity is built as native builds it.
// holder() is the pin native would report: by default the holder the handle sends as.
// pin.to changes what it reports; pin.calls counts the reads.
function host(w, held, { alterOpen = x => x, alter = x => x } = {}) {
  const transport = w.engine.transportFor(held.binding)
  const log = []
  const pin = { to: () => JSON.stringify({ ship: SCOPE.ship, role: 'navigator', binding: held.binding, epoch: held.epoch }), calls: 0 }
  const gate = new Set()
  const waiting = []
  const run = async (name, work) => {
    log.push(name)
    if (gate.has(name)) await new Promise(resolve => waiting.push({ name, resolve }))
    return work()
  }
  const threads = {
    openThread: (voyage, peerName, subject, key) => run('openThread', async () => {
      let reply
      try {
        reply = await transport({ op: 'threads.open', v: 1, input: { scope: { ship: SCOPE.ship, voyage }, subject, with: [{ ship: SCOPE.ship, role: peerName }] }, idempotency_key: key })
      } catch { throw Error('Thread unavailable') }
      return alterOpen(JSON.stringify(reply))
    }),
    conversation: (voyage, peerName, thread) => run('conversation', () => {
      const ident = { ship: SCOPE.ship, voyage, thread, role: { name: 'navigator', id: w.me }, peer: w.names[peerName], binding: held.binding, epoch: held.epoch }
      return { identity() { log.push('identity'); return alter(JSON.stringify(ident)) } }
    }),
    holder: () => { pin.calls++; return pin.to() },
  }
  const release = name => {
    const i = waiting.findIndex(x => x.name === name)
    assert.ok(i >= 0, `nothing waiting on ${name}`)
    gate.delete(name)
    waiting.splice(i, 1)[0].resolve()
  }
  return { threads, log, gate, waiting, release, pin }
}

function opener(w, { held = w.bind(), k = keeper(), openings = createThreadOpenings({ store: k.store }), h = host(w, held), pair = w.pair(held) } = {}) {
  const s = openings.session({ threads: h.threads, pair })
  return { held, k, openings, h, s }
}

const opens = w => w.engine.calls.filter(x => x.op === 'threads.open')
const others = w => w.engine.calls.filter(x => x.op !== 'threads.open')
const code = c => e => e instanceof ThreadOpeningError && e.code === c
const rejects = (p, c, detail = {}) => assert.rejects(p, e => {
  assert.ok(e instanceof ThreadOpeningError, `${e}`)
  assert.equal(e.code, c, e.message)
  for (const [k, v] of Object.entries(detail)) assert.deepEqual(e[k], v, k)
  return true
})

test('it keeps the intent, opens once, settles, then confirms the thread and pair before returning the route', async () => {
  const w = world()
  const o = opener(w)
  const route = await o.s.open({ subject: 'Handover', key: 'open-1' })
  const thread = opens(w).length && route.thread
  assert.deepEqual(route, { ...SCOPE, thread, role: { name: 'navigator', id: w.me }, peer: w.peer, binding: o.held.binding, epoch: o.held.epoch })
  assert.ok(Object.isFrozen(route) && Object.isFrozen(route.role))
  assert.deepEqual(o.k.log, ['record', 'settle'])
  assert.deepEqual(o.h.log, ['openThread', 'conversation', 'identity'])
  assert.deepEqual(o.k.intent('open-1'), { key: 'open-1', ...w.pair(o.held), subject: 'Handover' })
  assert.deepEqual(o.k.outcome('open-1'), { thread })
  assert.deepEqual(opens(w).map(c => [c.binding, c.idempotency_key, c.input.subject, c.input.scope, c.input.with]),
    [[o.held.binding, 'open-1', 'Handover', SCOPE, [{ ship: 'marlotte', role: 'bosun' }]]])
  assert.deepEqual(others(w), [], 'no reads, posts or marks')
  assert.deepEqual(o.s.status(), { state: 'open', ended: null, inFlight: [] })
  // The route is the identity a conversation takes.
  createThreadRoutes().open({ route, session: { call() {}, subscribe() {} }, consumer() {} })
})

test('nothing is sent until the intent is durable, and nothing at all when it cannot be kept', async () => {
  const w = world()
  const o = opener(w)
  o.k.gate.add('record')
  const p = o.s.open({ subject: 'Handover', key: 'k1' })
  await flush()
  assert.deepEqual(o.h.log, [])
  o.k.release('record')
  await p
  assert.equal(opens(w).length, 1)

  o.k.fail.add('record')
  await rejects(o.s.open({ subject: 'Second', key: 'k2' }), 'store', { key: 'k2' })
  o.k.fail.delete('record')
  await rejects(o.s.open({ subject: 'Handover', key: 'k1' }), 'key_used', { key: 'k1' })
  assert.equal(opens(w).length, 1)
  assert.equal(o.h.log.filter(x => x === 'openThread').length, 1)
})

test('a reply dropped after the commit stays pending, is never retried by itself, and an explicit retry replays the same thread', async () => {
  const w = world()
  const o = opener(w)
  w.engine.loseReplies(1)
  await rejects(o.s.open({ subject: 'Handover', key: 'lost' }), 'unknown', { key: 'lost' })
  const first = opens(w)
  assert.equal(first.length, 1)
  assert.equal(o.k.outcome('lost'), null)
  const kept = await o.s.pending()
  assert.deepEqual(kept, [{ key: 'lost', ...w.pair(o.held), subject: 'Handover' }])
  assert.ok(Object.isFrozen(kept) && Object.isFrozen(kept[0]))
  await flush()
  assert.equal(opens(w).length, 1, 'no automatic retry')
  assert.deepEqual(o.h.log, ['openThread'], 'no lookup without a receipt')

  const route = await o.s.retry('lost')
  const again = opens(w)
  assert.equal(again.length, 2)
  assert.deepEqual(again[1].input, first[0].input)
  assert.equal(again[1].idempotency_key, 'lost')
  assert.deepEqual(o.k.outcome('lost'), { thread: route.thread })
  assert.deepEqual(await o.s.pending(), [])
  // The Engine replayed its first answer: one new thread, not two.
  const created = route.thread
  const fresh = await o.s.open({ subject: 'Handover', key: 'next' })
  assert.notEqual(fresh.thread, created)
})

test('retry uses only the kept key and intent: never a subject match, never a key that is not pending', async () => {
  const w = world()
  const o = opener(w)
  w.engine.loseReplies(1)
  await rejects(o.s.open({ subject: 'Handover', key: 'a' }), 'unknown')
  // The same subject under a new key is a new intent, a new thread.
  const b = await o.s.open({ subject: 'Handover', key: 'b' })
  await rejects(o.s.retry('Handover'), 'not_pending', { key: 'Handover' })
  await rejects(o.s.retry('b'), 'not_pending')
  await rejects(o.s.open({ subject: 'Other subject', key: 'a' }), 'key_used')
  const a = await o.s.retry('a')
  assert.notEqual(a.thread, b.thread)
  assert.deepEqual(opens(w).map(c => [c.idempotency_key, c.input.subject]), [['a', 'Handover'], ['b', 'Handover'], ['a', 'Handover']])
  await rejects(o.s.retry('has space'), 'bad_input')
})

test('the input is copied in the caller\'s turn: changes during the store write or the send are never sent', async () => {
  const w = world()
  const o = opener(w)
  const x = { subject: 'First', key: 'one' }
  o.k.gate.add('record')
  const p = o.s.open(x)
  x.subject = 'Changed'; x.key = 'two'
  await flush()
  x.subject = 'Changed again'
  o.k.release('record')
  const route = await p
  assert.deepEqual(opens(w).map(c => [c.idempotency_key, c.input.subject]), [['one', 'First']])
  assert.equal(o.k.intent('one').subject, 'First')
  assert.equal(o.k.kept.has('two'), false)

  const reads = { subject: 0, key: 0 }
  const y = { get subject() { reads.subject++; return 'Counted' }, get key() { reads.key++; return 'counted' } }
  await o.s.open(y)
  assert.deepEqual(reads, { subject: 1, key: 1 })
  assert.ok(route.thread)
  await rejects(o.s.open({ get subject() { throw Error('nope') }, key: 'k' }), 'bad_input')
})

test('one key is in flight once, in this session, another session and a retry', async () => {
  const w = world()
  const held = w.bind()
  const k = keeper()
  const openings = createThreadOpenings({ store: k.store })
  const h = host(w, held)
  const a = openings.session({ threads: h.threads, pair: w.pair(held) })
  const b = openings.session({ threads: h.threads, pair: w.pair(held) })
  h.gate.add('openThread')
  const first = a.open({ subject: 'Handover', key: 'same' })
  await flush()
  assert.deepEqual(a.status().inFlight, ['same'])
  await rejects(a.open({ subject: 'Handover', key: 'same' }), 'busy', { key: 'same' })
  await rejects(b.open({ subject: 'Handover', key: 'same' }), 'busy')
  await rejects(b.retry('same'), 'busy')
  h.release('openThread')
  await first
  assert.equal(opens(w).length, 1)
  assert.deepEqual(k.log, ['record', 'settle'])
})

test('a holder whose binding ended is refused, ends, and keeps the refusal; another binding never retries its keys', async () => {
  const w = world()
  const k = keeper()
  const openings = createThreadOpenings({ store: k.store })
  const old = opener(w, { k, openings })
  w.engine.loseReplies(1)
  await rejects(old.s.open({ subject: 'Handover', key: 'kept' }), 'unknown')
  const next = w.bind() // the role is bound again: the old binding has ended
  await rejects(old.s.open({ subject: 'Later', key: 'late' }), 'stale_holder', { key: 'late', engine: 'forbidden', reason: 'binding_ended' })
  assert.equal(old.s.status().ended, 'stale_holder')
  assert.deepEqual(k.outcome('late'), { refused: 'forbidden', reason: 'binding_ended' })
  await rejects(old.s.open({ subject: 'More', key: 'more' }), 'ended', { reason: 'stale_holder' })

  const fresh = opener(w, { held: next, k, openings })
  const before = opens(w).length
  await rejects(fresh.s.retry('kept'), 'stale_holder', { key: 'kept' })
  assert.equal(opens(w).length, before, 'nothing sent')
  assert.equal(k.outcome('kept'), null, 'it stays pending')
  assert.equal(fresh.s.status().state, 'open')
})

test('a lost commit followed by a refused retry stays unknown and pending: binding_ended says nothing of the first send', async () => {
  const w = world()
  const o = opener(w)
  w.engine.loseReplies(1)
  await rejects(o.s.open({ subject: 'Handover', key: 'lost' }), 'unknown', { key: 'lost' })
  w.bind() // the old binding ends after its open committed
  await rejects(o.s.retry('lost'), 'unknown', { key: 'lost', engine: 'forbidden', reason: 'binding_ended' })
  assert.equal(o.k.outcome('lost'), null, 'never settled as refused')
  assert.deepEqual(o.k.log.filter(x => x === 'settle'), [])
  assert.equal(o.s.status().ended, 'stale_holder')
  assert.deepEqual(o.h.log, ['openThread', 'openThread'], 'no lookup')
})

test('any refusal of a retry leaves the intent pending, while the first send\'s refusal is kept', async () => {
  const w = world()
  const held = w.bind()
  const o = opener(w, { held, pair: w.pair(held, { peer: { name: 'ghost', id: `cr_${'3'.repeat(26)}` } }) })
  w.engine.loseReplies(1)
  await rejects(o.s.open({ subject: 'Handover', key: 'r' }), 'unknown', { key: 'r' })
  await rejects(o.s.retry('r'), 'unknown', { key: 'r', engine: 'bad_input' })
  assert.equal(o.k.outcome('r'), null)
  assert.equal(o.s.status().state, 'open')
  assert.equal((await o.s.pending()).length, 1)
})

test('a handle pinned to another holder is refused before anything is kept or sent', async () => {
  const w = world()
  const k = keeper()
  const openings = createThreadOpenings({ store: k.store })
  const old = opener(w, { k, openings })
  w.engine.loseReplies(1)
  await rejects(old.s.open({ subject: 'Handover', key: 'p' }), 'unknown')
  const next = w.bind()
  // A replacement handle, pinned to the new binding, handed in with the old pair.
  const replacement = host(w, next)
  assert.throws(() => openings.session({ threads: replacement.threads, pair: w.pair(old.held) }), code('wrong_holder'))
  assert.deepEqual(replacement.log, [])
  assert.equal(opens(w).length, 1, 'no second thread')
  assert.equal(k.outcome('p'), null)

  const base = { ship: SCOPE.ship, role: 'navigator', binding: next.binding, epoch: next.epoch }
  const bad = [() => { throw Error('gone') }, () => 7, () => 'not json', () => JSON.stringify(null), () => JSON.stringify([base]),
    () => JSON.stringify({ ...base, extra: 1 }), () => { const { epoch, ...r } = base; return JSON.stringify(r) },
    () => JSON.stringify({ ...base, ship: 'other' }), () => JSON.stringify({ ...base, role: 'bosun' }),
    () => JSON.stringify({ ...base, role: { name: 'navigator', id: w.me } }), () => JSON.stringify({ ...base, epoch: next.epoch + 1 }),
    () => JSON.stringify({ ...base, epoch: String(next.epoch) }), () => JSON.stringify({ ...base, binding: old.held.binding })]
  for (const to of bad) {
    const h = host(w, next)
    h.pin.to = to
    assert.throws(() => openings.session({ threads: h.threads, pair: w.pair(next) }), code('wrong_holder'), String(to))
    assert.deepEqual(h.log, [])
  }
  const { holder, ...noHolder } = host(w, next).threads
  assert.throws(() => openings.session({ threads: noHolder, pair: w.pair(next) }), code('bad_input'))
  assert.equal(opens(w).length, 1)
})

test('the pin is read again in the same turn as every send; a changed pin sends nothing and ends the session', async () => {
  const w = world()
  const o = opener(w)
  await o.s.open({ subject: 'First', key: 'a' })
  assert.equal(o.h.pin.calls, 3, 'at start, before reservation and before the send')
  const sent = opens(w).length
  const moved = () => JSON.stringify({ ship: SCOPE.ship, role: 'navigator', binding: `bd_${'M'.repeat(26)}`, epoch: o.held.epoch + 1 })

  o.k.gate.add('record')
  const p = o.s.open({ subject: 'Second', key: 'b' })
  await new Promise(r => setImmediate(r))
  o.h.pin.to = moved
  o.k.release('record')
  await rejects(p, 'wrong_holder', { key: 'b' })
  assert.equal(opens(w).length, sent, 'nothing sent')
  assert.deepEqual(o.h.log.filter(x => x === 'openThread'), ['openThread'])
  assert.equal(o.k.outcome('b'), null, 'kept and never sent: still pending')
  assert.equal(o.s.status().ended, 'wrong_holder')

  // A retry checks it too.
  const w2 = world()
  const r = opener(w2)
  w2.engine.loseReplies(1)
  await rejects(r.s.open({ subject: 'Handover', key: 'c' }), 'unknown')
  r.k.gate.add('pending')
  const q = r.s.retry('c')
  await new Promise(res => setImmediate(res))
  r.h.pin.to = moved
  r.k.release('pending')
  await rejects(q, 'wrong_holder', { key: 'c' })
  assert.equal(opens(w2).length, 1)
  assert.equal(r.k.outcome('c'), null)
})

test('a binding the Engine does not know leaves the opening unknown and ends the session', async () => {
  const w = world()
  const ghost = { binding: `bd_${'Z'.repeat(26)}`, epoch: 9 }
  const o = opener(w, { held: ghost })
  await rejects(o.s.open({ subject: 'Handover', key: 'g' }), 'unknown', { key: 'g' })
  assert.equal(o.k.outcome('g'), null)
  assert.equal(o.s.status().ended, 'stale_holder')
})

test('a later holder\'s receipt replaces earlier sessions of the role; an earlier epoch cannot open a session after it', async () => {
  const w = world()
  const k = keeper()
  const openings = createThreadOpenings({ store: k.store })
  const first = opener(w, { k, openings })
  const second = opener(w, { k, openings })
  assert.equal(first.s.status().state, 'open', 'naming a later holder displaces nothing')
  await second.s.open({ subject: 'Handover', key: 'by-second' })
  assert.equal(first.s.status().ended, 'replaced')
  assert.equal(await first.s.closed, 'replaced')
  await rejects(first.s.open({ subject: 'x', key: 'y' }), 'ended', { reason: 'replaced' })
  assert.throws(() => openings.session({ threads: first.h.threads, pair: w.pair(first.held) }), code('stale_holder'))
})

test('a replacement between the receipt and the check keeps the thread but returns no route', async () => {
  for (const [field, value] of [['epoch', 7], ['binding', `bd_${'Y'.repeat(26)}`]]) {
    const w = world()
    const held = w.bind()
    const h = host(w, held, { alter: t => JSON.stringify({ ...JSON.parse(t), [field]: value }) })
    const o = opener(w, { held, h })
    const err = await o.s.open({ subject: 'Handover', key: 'r' }).catch(e => e)
    assert.ok(code('mismatch')(err), field)
    assert.match(err.thread, /^th_/)
    assert.deepEqual(o.k.outcome('r'), { thread: err.thread })
  }
})

test('every identity difference is a mismatch', async () => {
  const cases = [
    t => ({ ...t, ship: 'other' }), t => ({ ...t, voyage: 'other' }), t => ({ ...t, thread: `th_${'1'.repeat(26)}` }),
    t => ({ ...t, role: { ...t.role, name: 'cook' } }), t => ({ ...t, role: { ...t.role, id: `cr_${'1'.repeat(26)}` } }),
    t => ({ ...t, peer: `cr_${'2'.repeat(26)}` }), t => ({ ...t, extra: 1 }), t => { const { epoch, ...r } = t; return r },
    t => ({ ...t, role: { ...t.role, more: 1 } }),
  ]
  for (const [i, change] of cases.entries()) {
    const w = world()
    const held = w.bind()
    const o = opener(w, { held, h: host(w, held, { alter: t => JSON.stringify(change(JSON.parse(t))) }) })
    await rejects(o.s.open({ subject: 'Handover', key: `m${i}` }), 'mismatch')
  }
  for (const [i, alter] of [() => 'not json', () => { throw Error('native') }, () => undefined].entries()) {
    const w = world()
    const held = w.bind()
    const o = opener(w, { held, h: host(w, held, { alter }) })
    await rejects(o.s.open({ subject: 'Handover', key: `n${i}` }), 'mismatch')
  }
})

test('a lookup that fails after the open is unavailable, with the thread kept', async () => {
  const w = world()
  const held = w.bind()
  const h = host(w, held)
  h.threads.conversation = async () => { throw Error('Thread unavailable') }
  const o = opener(w, { held, h })
  const err = await o.s.open({ subject: 'Handover', key: 'u' }).catch(e => e)
  assert.ok(code('unavailable')(err))
  assert.deepEqual(o.k.outcome('u'), { thread: err.thread })
})

test('a receipt that does not prove the open leaves it pending', async () => {
  const tamper = [
    r => 'not json', () => undefined, () => 42,
    r => JSON.stringify({ ...JSON.parse(r), receipt: { ...JSON.parse(r).receipt, op: 'threads.post' } }),
    r => JSON.stringify({ ...JSON.parse(r), receipt: { ...JSON.parse(r).receipt, v: 2 } }),
    r => JSON.stringify({ ...JSON.parse(r), receipt: { ...JSON.parse(r).receipt, outcome: 'refused' } }),
    r => JSON.stringify({ ...JSON.parse(r), receipt: { ...JSON.parse(r).receipt, id: '' } }),
    r => JSON.stringify({ ...JSON.parse(r), receipt: { ...JSON.parse(r).receipt, caller: { ...JSON.parse(r).receipt.caller, id: 'cook@marlotte' } } }),
    r => JSON.stringify({ ...JSON.parse(r), receipt: { ...JSON.parse(r).receipt, caller: { ...JSON.parse(r).receipt.caller, key_sha256: '0'.repeat(64) } } }),
    r => JSON.stringify({ ...JSON.parse(r), result: { thread: 'th_bad' } }),
    r => JSON.stringify({ ...JSON.parse(r), result: undefined }),
  ]
  for (const [i, alterOpen] of tamper.entries()) {
    const w = world()
    const held = w.bind()
    const o = opener(w, { held, h: host(w, held, { alterOpen }) })
    await rejects(o.s.open({ subject: 'Handover', key: `t${i}` }), 'unknown', { key: `t${i}` })
    assert.equal(o.k.outcome(`t${i}`), null, `case ${i}`)
    assert.deepEqual(o.h.log, ['openThread'], `case ${i}`)
    assert.equal(o.s.status().state, 'open', `case ${i}`)
  }
  // A success receipt naming another holder of the role ends the session too.
  const w = world()
  const held = w.bind()
  const alterOpen = r => JSON.stringify({ ...JSON.parse(r), receipt: { ...JSON.parse(r).receipt, caller: { ...JSON.parse(r).receipt.caller, epoch: 99 } } })
  const o = opener(w, { held, h: host(w, held, { alterOpen }) })
  await rejects(o.s.open({ subject: 'Handover', key: 'h' }), 'unknown')
  assert.equal(o.k.outcome('h'), null)
  assert.equal(o.s.status().ended, 'stale_holder')
})

test('a verified refusal is kept as the outcome and is not pending', async () => {
  const w = world()
  const held = w.bind()
  const o = opener(w, { held, pair: w.pair(held, { peer: { name: 'ghost', id: `cr_${'3'.repeat(26)}` } }) })
  await rejects(o.s.open({ subject: 'Handover', key: 'no' }), 'refused', { key: 'no', engine: 'bad_input' })
  assert.deepEqual(o.k.outcome('no'), { refused: 'bad_input' })
  assert.deepEqual(await o.s.pending(), [])
  assert.deepEqual(o.h.log, ['openThread'])
})

test('a known outcome that cannot be kept is not acknowledged, and a retry replays it', async () => {
  const w = world()
  const o = opener(w)
  o.k.fail.add('settle')
  const err = await o.s.open({ subject: 'Handover', key: 's' }).catch(e => e)
  assert.ok(code('not_recorded')(err))
  assert.match(err.thread, /^th_/)
  assert.deepEqual(o.h.log, ['openThread'], 'no route without a kept outcome')
  o.k.fail.delete('settle')
  const route = await o.s.retry('s')
  assert.equal(route.thread, err.thread)
})

test('a kept intent for another pair is never retried from this one', async () => {
  const w = world()
  const k = keeper()
  const openings = createThreadOpenings({ store: k.store })
  const bosun = opener(w, { k, openings })
  w.engine.loseReplies(1)
  await rejects(bosun.s.open({ subject: 'Handover', key: 'p' }), 'unknown')
  const cook = opener(w, { held: bosun.held, k, openings, pair: w.pair(bosun.held, { peer: { name: 'cook', id: w.cook } }) })
  await rejects(cook.s.retry('p'), 'wrong_pair', { key: 'p' })
  assert.equal(opens(w).length, 1)
  assert.equal(k.outcome('p'), null)
})

test('stop inside the lookup returns no route and reads no identity', async () => {
  const w = world()
  const held = w.bind()
  const h = host(w, held)
  // A Stop that lands as the lookup settles: native conversation() is async, but this one
  // resolves at once, so the check after it is what keeps the identity unread.
  let s
  h.threads.conversation = () => { h.log.push('conversation'); s.stop(); return { identity() { h.log.push('identity'); return '{}' } } }
  const o = opener(w, { held, h })
  s = o.s
  await rejects(o.s.open({ subject: 'Handover', key: 'k' }), 'ended', { reason: 'stopped', key: 'k' })
  await flush()
  assert.deepEqual(o.h.log, ['openThread', 'conversation'])
  assert.match(o.k.outcome('k').thread, /^th_/)
})

test('stop during the store write sends nothing', async () => {
  const w = world()
  const o = opener(w)
  o.k.gate.add('record')
  const p = o.s.open({ subject: 'Handover', key: 'k' })
  await flush()
  assert.deepEqual(o.s.stop(), { state: 'ended', ended: 'stopped', inFlight: ['k'] })
  await rejects(p, 'ended', { reason: 'stopped', key: 'k' })
  o.k.release('record')
  await flush()
  assert.deepEqual(o.h.log, [])
  assert.equal(await o.s.closed, 'stopped')
})

test('stop during the send rejects at once; the late reply is still verified and kept, and nothing is looked up', async () => {
  const w = world()
  const o = opener(w)
  o.h.gate.add('openThread')
  const p = o.s.open({ subject: 'Handover', key: 'k' })
  await flush()
  o.s.stop()
  await rejects(p, 'ended', { reason: 'stopped', key: 'k' })
  assert.equal(o.k.outcome('k'), null)
  o.h.release('openThread')
  await flush()
  assert.match(o.k.outcome('k').thread, /^th_/)
  assert.deepEqual(o.h.log, ['openThread'])
  assert.deepEqual(o.s.status().inFlight, [])
})

test('stop during the lookup returns no route; stop later refuses every call without touching the store', async () => {
  const w = world()
  const o = opener(w)
  o.h.gate.add('conversation')
  const p = o.s.open({ subject: 'Handover', key: 'k' })
  await flush()
  o.s.stop()
  const err = await p.catch(e => e)
  assert.ok(code('ended')(err))
  assert.match(err.thread, /^th_/)
  o.h.release('conversation')
  await flush()
  assert.deepEqual(o.h.log, ['openThread', 'conversation'], 'its identity is never read')
  const log = o.k.log.length
  await rejects(o.s.open({ subject: 'x', key: 'y' }), 'ended')
  await rejects(o.s.retry('k'), 'ended')
  await rejects(o.s.pending(), 'ended')
  assert.equal(o.k.log.length, log)
})

test('native and store failures never reach an error\'s text', async () => {
  const w = world()
  const held = w.bind()
  const h = host(w, held)
  h.threads.openThread = async () => { throw Error('secret native text') }
  const o = opener(w, { held, h })
  const err = await o.s.open({ subject: 'Handover', key: 'k' }).catch(e => e)
  assert.ok(code('unknown')(err))
  assert.doesNotMatch(`${err.message} ${JSON.stringify(err)}`, /secret/)
  assert.deepEqual(Object.keys(err), ['name', 'code', 'key'])
})

test('bad inputs are refused before anything is kept or sent', async () => {
  const w = world()
  const held = w.bind()
  const k = keeper()
  const openings = createThreadOpenings({ store: k.store })
  const h = host(w, held)
  const s = openings.session({ threads: h.threads, pair: w.pair(held) })
  for (const subject of ['', '   ', 'a'.repeat(201), 'two\nlines', 'tab\tin', 7, undefined])
    await rejects(s.open({ subject, key: 'k' }), 'bad_input')
  for (const key of ['', 'has space', 'é', 'x'.repeat(129), 1, undefined])
    await rejects(s.open({ subject: 'Handover', key }), 'bad_input')
  await rejects(s.open(null), 'bad_input')
  await s.open({ subject: '🙂'.repeat(200), key: 'wide' })
  assert.deepEqual(k.log, ['record', 'settle'])

  assert.throws(() => createThreadOpenings({}), code('bad_input'))
  assert.throws(() => createThreadOpenings({ store: { record() {}, pending() {} } }), code('bad_input'))
  assert.throws(() => openings.session({ threads: { openThread() {} }, pair: w.pair(held) }), code('bad_input'))
  for (const over of [{ ship: 'Bad' }, { voyage: '' }, { epoch: 0 }, { epoch: 1.5 }, { binding: 'bd_x' },
    { role: { name: 'navigator', id: 'x' } }, { peer: { name: 'navigator', id: w.peer } }, { peer: { name: 'bosun', id: w.me } }, { peer: null }])
    assert.throws(() => openings.session({ threads: h.threads, pair: w.pair(held, over) }), code('bad_input'), JSON.stringify(over))
  assert.throws(() => openings.session({ threads: h.threads, pair: w.pair(held, { binding: `bd_${'Q'.repeat(26)}` }) }), code('bad_input'), 'one epoch names one binding')
})

test('pending() returns only this pair and holder\'s intents, and refuses a malformed one of its own', async () => {
  const w = world()
  const o = opener(w)
  w.engine.loseReplies(1)
  await rejects(o.s.open({ subject: 'Handover', key: 'p' }), 'unknown')
  const ours = { key: 'p', ...w.pair(o.held), subject: 'Handover' }
  const put = (key, intent) => o.k.kept.set(key, { intent: JSON.stringify({ ...intent, key }), outcome: null })
  // Other pairs and holders, and entries that name no scope at all, are never returned or read.
  put('peer', { ...ours, peer: { name: 'cook', id: w.names.cook } })
  put('voyage', { ...ours, voyage: 'vg_other' })
  put('ship', { ...ours, ship: 'other-ship' })
  put('role', { ...ours, role: { name: 'bosun', id: w.peer } })
  put('binding', { ...ours, binding: `bd_${'Z'.repeat(26)}` })
  put('epoch', { ...ours, epoch: ours.epoch + 1 })
  put('foreign', { subject: 'x' })
  o.k.kept.set('junk', { intent: '7', outcome: null })
  assert.deepEqual(await o.s.pending(), [ours])
  // One that names this scope must be well-formed.
  put('broken', { ...ours, subject: 'two\nlines' })
  await rejects(o.s.pending(), 'store')
  await rejects(o.s.retry('broken'), 'store')
  o.k.kept.delete('broken')
  put('extra', { ...ours, extra: 1 })
  await rejects(o.s.pending(), 'store')
  o.k.kept.delete('extra')
  put('renamed', { ...ours, peer: { name: 'cook', id: ours.peer.id } })
  await rejects(o.s.pending(), 'store')
  o.k.kept.delete('renamed')
  assert.deepEqual(await o.s.pending(), [ours])
  assert.equal(opens(w).length, 1)
})

// A session with one lost opening kept, so pending() has a subject to give back.
async function withPending(w, o = opener(w)) {
  w.engine.loseReplies(1)
  await rejects(o.s.open({ subject: 'Secret handover', key: 'p' }), 'unknown')
  return o
}
const leaksNothing = err => {
  assert.ok(err instanceof ThreadOpeningError, `rejected, not ${JSON.stringify(err)}`)
  assert.ok(!('subject' in err) && !/Secret/.test(err.message), 'no subject leaves')
  return err
}

test('stop during a delayed pending read rejects at once and gives back no subject', async () => {
  const w = world()
  const o = await withPending(w)
  o.k.gate.add('pending')
  const p = o.s.pending()
  await flush()
  o.s.stop()
  leaksNothing(await p.catch(e => e))
  await rejects(p, 'ended', { reason: 'stopped' })
  o.k.release('pending')
  await flush()
  assert.equal(o.k.outcome('p'), null)
})

test('a stop that lands as the read comes back still gives back no subject', async () => {
  const w = world()
  const k = keeper()
  let s
  const list = () => [k.intent('p')]
  // The read resolves, and Stop runs in that same turn, before pending() resumes.
  const store = { ...k.store, pending: () => { const read = Promise.resolve(list()); read.then(() => s.stop()); return read } }
  const openings = createThreadOpenings({ store })
  const o = opener(w, { k, openings })
  s = o.s
  w.engine.loseReplies(1)
  await rejects(o.s.open({ subject: 'Secret handover', key: 'p' }), 'unknown')
  const err = leaksNothing(await o.s.pending().catch(e => e))
  assert.equal(err.code, 'ended')
  assert.equal(o.s.status().ended, 'stopped')
})

test('a replacement during a delayed pending read ends the read with no subject', async () => {
  const w = world()
  const k = keeper()
  const openings = createThreadOpenings({ store: k.store })
  const old = await withPending(w, opener(w, { k, openings }))
  k.gate.add('pending')
  const p = old.s.pending()
  await flush()
  const next = opener(w, { held: w.bind(), k, openings })
  await next.s.open({ subject: 'Fresh', key: 'n' }) // its receipt proves the later holder
  leaksNothing(await p.catch(e => e))
  await rejects(p, 'ended', { reason: 'replaced' })
  k.release('pending')
})

test('a native pin lost before or during a pending read gives back no subject and ends the session', async () => {
  const moved = held => () => JSON.stringify({ ship: SCOPE.ship, role: 'navigator', binding: `bd_${'M'.repeat(26)}`, epoch: held.epoch + 1 })
  const gone = () => () => { throw Error('handle released') }
  for (const lose of [moved, gone]) {
    const w = world()
    const o = await withPending(w)
    o.k.gate.add('pending')
    const p = o.s.pending()
    await flush()
    o.h.pin.to = lose(o.held)
    o.k.release('pending')
    leaksNothing(await p.catch(e => e))
    await rejects(p, 'wrong_holder')
    assert.equal(o.s.status().ended, 'wrong_holder')

    const w2 = world()
    const b = await withPending(w2)
    const reads = b.k.log.filter(x => x === 'pending').length
    b.h.pin.to = lose(b.held)
    await rejects(b.s.pending(), 'wrong_holder')
    assert.equal(b.k.log.filter(x => x === 'pending').length, reads, 'the store is not read')
    assert.equal(b.s.status().ended, 'wrong_holder')
  }
})

test('the API is frozen and exact', () => {
  const w = world()
  const o = opener(w)
  assert.deepEqual(Object.keys(o.openings), ['session'])
  assert.deepEqual(Object.keys(o.s), ['open', 'retry', 'pending', 'stop', 'status', 'closed'])
  assert.ok(Object.isFrozen(o.s) && Object.isFrozen(o.openings))
})

test('same-turn Stop or holder loss before reservation keeps no subject', async () => {
  for (const stop of [true,false]) {
    const o = opener(world())
    const request = o.s.open({ key:'late', subject:'Private' })
    if (stop) o.s.stop()
    else o.h.pin.to = () => '{}'
    await rejects(request, 'ended')
    assert.equal(o.s.status().ended, stop ? 'stopped' : 'wrong_holder')
    assert.equal(o.k.kept.size,0)
    assert.equal(o.h.log.length,0)
  }
})
