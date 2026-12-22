'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const { join } = require('node:path')
const { tmpdir } = require('node:os')
const { fakeThreadEngine } = require('./fakes/thread-engine.cjs')
const { review } = require('../crew-review.cjs')

function fixture(t) {
  const hostDir = fs.mkdtempSync(join(tmpdir(), 'review-'))
  t.after(() => fs.rmSync(hostDir, { recursive: true, force: true }))
  const engine = fakeThreadEngine()
  const scope = { ship: engine.ship, voyage: 'work' }
  const [a,b] = ['first-mate','engineer'].map(name => {
    const id = engine.role(name)
    return { name, id, ...engine.bind(id), ready: () => true }
  })
  const f = { a, b, engine, hostDir, calls: [], dialogs: [], response: 1 }
  a.request = async (thread, valid) => {
    assert.equal(thread, f.thread)
    assert.ok(valid())
    assert.equal(fs.readdirSync(hostDir).length, 1)
    f.calls.push('send')
    return !f.lost
  }
  const config = {
    ...scope, hostDir, busy: () => f.busy, check() {}, reserve() {},
    host: { view: () => ({ state: 'ready', roles: f.roles ?? [] }), reviewRole(name) {
      if (name === f.missing) throw Error('unavailable')
      return name === a.name ? a : b
    } },
    show: async (win, options) => {
      assert.equal(options.defaultId, 0)
      assert.equal(options.cancelId, 0)
      assert.match(options.detail, /Ship marlotte · Voyage work/)
      f.dialogs.push(options)
      f.calls.push(options.buttons[1] ?? 'OK')
      f.onShow?.()
      return { response: f.response }
    },
    opening: () => ({
      open: async () => {
        f.calls.push('open')
        f.onOpen?.()
        f.thread = engine.open(scope, [a.id,b.id])
        return { thread: f.thread }
      }, stop() {},
    }),
    arm: async () => ({ current: () => true, stop() {} }),
    threads: () => ({ conversation: async () => {
      const call = async (op, input) => JSON.stringify(await engine.transportFor(a.binding)({ op, v: 1, input }))
      return {
        identity: () => JSON.stringify({ ...scope, thread: f.thread, role: { name: a.name, id: a.id },
          binding: a.binding, epoch: a.epoch, peer: b.id }),
        listing: async () => { const list = await call('threads.list', { scope }); f.afterList?.(); return list },
        readPage: async () => { f.read = true; const page = await call('threads.read', { thread: f.thread }); f.afterRead?.(); return page },
      }
    } }),
  }
  f.run = () => review({ ...config, offline: f.offline })({}, () => true, new AbortController().signal)
  return f
}

test('cancel and replacement at confirmation never create a thread', async t => {
  const f = fixture(t)
  f.response = 0
  assert.equal(await f.run(), 'dismissed')
  f.response = 1
  f.onShow = () => { f.b.ready = () => false }
  await f.run()
  assert.deepEqual(f.calls, ['Request review','Request review','OK'])
  assert.equal(f.dialogs.at(-1).message, 'Review request not sent')
})

test('restart after uncertain send never resends and only clears a verified reply', async t => {
  const f = fixture(t)
  f.lost = true
  assert.equal(await f.run(), 'uncertain')
  f.busy = true
  assert.equal(await f.run(), 'uncertain')
  const request = await f.engine.as(f.a.binding).post(f.thread, 'diff', { kind: 'request' })
  assert.equal(await f.run(), 'pending')
  await f.engine.as(f.b.binding).read(f.thread)
  await f.engine.as(f.b.binding).post(f.thread, 'review', { reply_to: request.result.message })
  f.response = 0
  assert.equal(await f.run(), 'dismissed')
  assert.equal(fs.readdirSync(f.hostDir).length, 1)
  f.response = 1
  assert.equal(await f.run(), 'dismissed')
  assert.equal(fs.readdirSync(f.hostDir).length, 0)
  assert.deepEqual(f.calls, ['Request review','open','send','Clear reminder','Clear reminder'])
})

test('a different Engineer cannot complete the earlier review', async t => {
  const f = fixture(t)
  assert.equal(await f.run(), 'requested')
  const request = await f.engine.as(f.a.binding).post(f.thread, 'diff', { kind: 'request' })
  const other = f.engine.as(f.engine.bind(f.b.id).binding)
  await other.read(f.thread)
  await other.post(f.thread, 'new session', { reply_to: request.result.message })
  f.busy = true
  assert.equal(await f.run(), 'uncertain')
  assert.deepEqual(f.calls, ['Request review','open','send'])
})

test('an empty interrupted review can be archived explicitly without dispatching', async t => {
  const f = fixture(t)
  f.lost = true
  assert.equal(await f.run(), 'uncertain')
  f.response = 0
  assert.equal(await f.run(), 'dismissed')
  assert.doesNotMatch(fs.readdirSync(f.hostDir)[0], /unresolved/)
  f.response = 1
  assert.equal(await f.run(), 'dismissed')
  assert.match(fs.readdirSync(f.hostDir)[0], /unresolved/)
  assert.deepEqual(f.calls, ['Request review','open','send','Archive unresolved request','Archive unresolved request'])
})

for (const version of [1, 2]) test('unconfirmed v' + version + ' stays recoverable or can be archived without clearing', async t => {
  const f = fixture(t)
  assert.equal(await f.run(), 'requested')
  const file = join(f.hostDir, fs.readdirSync(f.hostDir)[0])
  const row = JSON.parse(fs.readFileSync(file))
  assert.equal(row.mode, 'direct')
  row.version = version
  if (version === 1) delete row.mode
  else row.mode = 'broker'
  fs.writeFileSync(file, JSON.stringify(row))
  const request = await f.engine.as(f.a.binding).post(f.thread, 'diff', { kind: 'request' })
  await f.engine.as(f.b.binding).read(f.thread)
  await f.engine.as(f.b.binding).post(f.thread, 'review', { reply_to: request.result.message })
  f.response = 0
  await f.run()
  assert.equal(f.calls.at(-1), 'Archive unresolved request')
  assert.match(f.dialogs.at(-1).detail, /hides this reminder and any later reply/)
  f.busy = true
  await f.run()
  assert.equal(f.dialogs.at(-1).message, 'Review confirmation is still pending')
  assert.deepEqual(f.dialogs.at(-1).buttons, ['OK'])
  f.busy = false
  assert.deepEqual(JSON.parse(fs.readFileSync(file)), row)
  f.response = 1
  await f.run()
  const [archived] = fs.readdirSync(f.hostDir)
  assert.match(archived, /unresolved/)
  assert.deepEqual(JSON.parse(fs.readFileSync(join(f.hostDir, archived))), row)
  assert.ok(!f.calls.includes('Clear reminder'))
})

for (const [status, action] of [[null,'Add Engineer'], ['nobody','Start'], ['working','idle'],
  ['waiting','pending request'], ['stopped','Resume']]) {
  test('review shows the next step for Engineer before consent / ' + status, async t => {
    const f = fixture(t)
    f.missing = f.b.name
    f.roles = status ? [{ name: f.b.name, status, resumable: true }] : []
    assert.equal(await f.run(), 'dismissed')
    assert.deepEqual(f.calls, ['OK'])
    assert.ok(f.dialogs[0].detail.includes(action))
    assert.ok(f.dialogs[0].detail.includes('Engineer'))
    assert.equal(f.thread, undefined)
  })
}

test('readiness loss while opening never implies a request went out', async t => {
  const f = fixture(t)
  f.onOpen = () => { f.a.ready = () => false }
  assert.equal(await f.run(), 'unsent')
  assert.deepEqual(f.calls, ['Request review','open'])
  assert.deepEqual(fs.readdirSync(f.hostDir), [])
})

for (const phase of ['afterList', 'afterRead', 'onShow']) {
  test('same-thread reminder replaced at ' + phase + ' cannot expose or discard a review', async t => {
    const f = fixture(t)
    assert.equal(await f.run(), 'requested')
    const request = await f.engine.as(f.a.binding).post(f.thread, 'diff', { kind: 'request' })
    await f.engine.as(f.b.binding).read(f.thread)
    await f.engine.as(f.b.binding).post(f.thread, 'findings', { reply_to: request.result.message })
    const file = join(f.hostDir, fs.readdirSync(f.hostDir)[0])
    const replacement = JSON.parse(fs.readFileSync(file))
    replacement.recipient.epoch++
    f[phase] = () => fs.writeFileSync(file, JSON.stringify(replacement))
    await f.run()
    assert.deepEqual(JSON.parse(fs.readFileSync(file)), replacement)
    if (phase === 'afterList') assert.ok(!f.read)
    if (phase !== 'onShow') assert.ok(!f.calls.includes('Clear reminder'))
    assert.ok(!f.calls.includes('Archive unresolved request'))
    assert.equal(f.calls.filter(x => x === 'send').length, 1)
  })
}

test('archive confirmation cannot hide a replacement reminder for the same thread', async t => {
  const f = fixture(t)
  assert.equal(await f.run(), 'requested')
  const file = join(f.hostDir, fs.readdirSync(f.hostDir)[0])
  const next = JSON.parse(fs.readFileSync(file))
  next.sender.epoch++
  f.onShow = () => fs.writeFileSync(file, JSON.stringify(next))
  assert.equal(await f.run(), 'dismissed')
  assert.equal(f.calls.at(-1), 'Archive unresolved request')
  assert.deepEqual(JSON.parse(fs.readFileSync(file)), next)
})

test('a replaced reminder blocks a queued request before dispatch', async t => {
  const f = fixture(t)
  let permitted
  f.a.request = async (_, valid) => {
    const file = join(f.hostDir, fs.readdirSync(f.hostDir)[0])
    const next = JSON.parse(fs.readFileSync(file))
    next.recipient.epoch++
    fs.writeFileSync(file, JSON.stringify(next))
    permitted = valid()
    return permitted
  }
  assert.equal(await f.run(), 'uncertain')
  assert.equal(permitted, false)
})

test('the review sheet distinguishes offline test delivery from subscription use', async t => {
  for (const offline of [undefined, { mode: 'turns' }]) {
    const f = fixture(t)
    f.response = 0
    f.offline = offline
    await f.run()
    assert.equal(f.dialogs[0].detail.includes('subscription'), !offline)
    assert.equal(f.dialogs[0].detail.includes('offline test'), !!offline)
  }
})
