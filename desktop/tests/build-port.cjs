// Disposable real writer probes. Never use an existing profile.
'use strict'
if (!process.argv[2]) return require('node:test')('build-port', { skip: 'not run: needs an Engine program as its argument' })
const assert = require('node:assert/strict')
const { createHash } = require('node:crypto')
const fs = require('node:fs')
const { join } = require('node:path')
const { open } = require('../build.cjs')
const engine = fs.realpathSync(process.argv[2])
const digest = createHash('sha256').update(fs.readFileSync(engine)).digest('hex')
const base = fs.mkdtempSync('/private/tmp/d21-build-port-')
async function connect(pin = digest, at = base) {
  const handlers = {}
  const { close } = await open(
    { base: at, buildPlan: { engine, digest: pin } },
    (name, fn) => (handlers[name] = fn),
    () => {},
  )
  return {
    close,
    read: () => handlers['voyage-read'](),
    act: (...args) => handlers['voyage-action'](null, ...args),
  }
}
async function test() {
  console.log('Disposable run', base)
  let port = await connect('wrong')
  assert.equal(port.read(), null)
  assert.deepEqual(fs.readdirSync(base), [])
  await port.close()
  port = await connect()
  assert.equal(port.read().head, 0)
  assert.equal(port.read().name, 'Build Marlotte')
  const goal = port.read().goal
  assert.equal(goal, 'Plan and verify development work inside Marlotte')
  for (const args of [
    ['approve', 0],
    ['start', 1],
    ['grant', 0],
    ['start', 0, 'other'],
  ])
    assert(!(await port.act(...args)))
  assert.deepEqual(await Promise.all([port.act('start', 0), port.act('start', 0)]), [true, false])
  assert.equal(port.read().head, 1)
  assert(!(await port.act('approve', 0)))
  assert(!(await port.act('grant', 1)))
  const proposal = port.read().build.steps
  const pending = port.act('approve', 1)
  const closing = port.close()
  await pending
  await closing
  port = await connect()
  assert.equal(port.read().head, 2)
  assert.equal(port.read().goal, goal)
  assert.deepEqual(port.read().build.steps, proposal)
  assert(!(await port.act('approve', 1)))
  await port.close()
  console.log(
    'PASS pin, stale, unsupported, duplicate, quit during approval and receipt reconciliation',
  )
  const session = join(base, 'build-session')
  const intent = join(session, 'approve')
  fs.renameSync(intent, join(session, 'aside'))
  port = await connect()
  assert.equal(port.read(), null)
  await assert.rejects(port.close)
  fs.renameSync(session, join(base, 'kept'))
  port = await connect()
  assert.equal(port.read(), null)
  assert(!fs.existsSync(session))
  await port.close()
  console.log('PASS missing intent and missing store stay held')
  await interrupted()
}
// Write the intent exactly as the port saves it before transmission.
function saveIntent(at, op, id) {
  const { scope } = JSON.parse(fs.readFileSync(join(at, 'build-enrollment'), 'utf8'))
  const intent = { op, scope, id, head: 1, plan: 1 }
  fs.writeFileSync(join(at, 'build-session', op), JSON.stringify(intent), { flag: 'wx', mode: 0o600 })
  return intent
}
// Send an intent straight to the Engine, as if the app quit after commit and before the reply.
function commitWithoutReply(at, intent) {
  const { scope } = JSON.parse(fs.readFileSync(join(at, 'build-enrollment'), 'utf8'))
  const dir = join(at, 'build-session')
  const out = require('node:child_process').execFileSync(engine, ['open', join(dir, 'store'), scope], {
    cwd: dir, env: { HOME: dir, TMPDIR: dir, PATH: '/usr/bin:/bin' },
    input: JSON.stringify(intent) + '\n',
  })
  const reply = JSON.parse(out.toString().trim().split('\n').at(-1))
  assert(reply.ok === true && reply.replayed === false && reply.state.head === 2)
  return reply.state.receipts[1]
}
async function started(name) {
  const at = fs.mkdtempSync('/private/tmp/d21-build-port-' + name + '-')
  const port = await connect(digest, at)
  assert(await port.act('start', 0))
  await port.close()
  return at
}
async function interrupted() {
  // Before send: the decision is saved, the Engine never saw it.
  let at = await started('before')
  const id = 'b'.repeat(32)
  saveIntent(at, 'approve', id)
  for (let i = 0; i < 2; i++) {
    const port = await connect(digest, at)
    assert.equal(port.read().head, 1)
    assert.deepEqual(port.read().build.unmatched, { op: 'approve', id })
    assert.equal(port.read().build.approved, false)
    assert(!(await port.act('approve', 1)), 'a new decision must not replace the saved one')
    await port.close()
  }
  let port = await connect(digest, at)
  assert(!(await port.act('reconcile', 0)))
  assert(await port.act('reconcile', 1))
  assert.equal(port.read().head, 2)
  assert.equal(port.read().build.unmatched, undefined)
  assert(!(await port.act('reconcile', 2)))
  await port.close()
  for (let i = 0; i < 2; i++) {
    port = await connect(digest, at)
    // A reopen re-validates receipt 2 against the saved intent ID, or holds.
    assert.equal(port.read().head, 2)
    assert.equal(port.read().build.approved, true)
    assert.equal(port.read().build.unmatched, undefined)
    await port.close()
  }
  console.log('PASS interrupted before send: reopened twice, recorded once with the saved ID')

  // After commit: the Engine recorded the decision, the reply never arrived.
  at = await started('after')
  const intent = saveIntent(at, 'approve', 'c'.repeat(32))
  assert.deepEqual(commitWithoutReply(at, intent), { op: 'approve', id: intent.id, head: 2 })
  for (let i = 0; i < 2; i++) {
    port = await connect(digest, at)
    assert.equal(port.read().head, 2)
    assert.equal(port.read().build.approved, true)
    assert.equal(port.read().build.unmatched, undefined)
    assert(!(await port.act('reconcile', 2)))
    assert(!(await port.act('approve', 2)))
    await port.close()
  }
  console.log('PASS interrupted after commit: reopened twice, recorded decision has the saved ID')

  // Conflict: the saved decision reuses an ID the Engine holds for something else.
  at = await started('conflict')
  const { scope } = JSON.parse(fs.readFileSync(join(at, 'build-enrollment'), 'utf8'))
  const startId = JSON.parse(fs.readFileSync(join(at, 'build-session', 'start'), 'utf8')).id
  assert.equal(JSON.parse(fs.readFileSync(join(at, 'build-session', 'start'), 'utf8')).scope, scope)
  saveIntent(at, 'approve', startId)
  port = await connect(digest, at)
  assert.deepEqual(port.read().build.unmatched, { op: 'approve', id: startId })
  assert(!(await port.act('reconcile', 1)))
  assert.equal(port.read(), null)
  await port.close().catch(() => {})
  for (let i = 0; i < 2; i++) {
    port = await connect(digest, at)
    assert.equal(port.read().head, 1)
    assert.deepEqual(port.read().build.hold, { op: 'approve', id: startId })
    assert.equal(port.read().build.unmatched, undefined)
    for (const args of [['reconcile', 1], ['approve', 1], ['start', 1]]) assert(!(await port.act(...args)))
    await port.close()
  }
  assert(fs.existsSync(join(at, 'build-session', 'approve')), 'both records are kept')
  console.log('PASS conflicting saved decision holds across reopens with both records kept')

  // A saved decision that does not match the record exactly is never offered.
  for (const [name, change] of [['shape', { head: 0 }], ['ahead', { op: 'import' }]]) {
    at = await started(name)
    const { scope: own } = JSON.parse(fs.readFileSync(join(at, 'build-enrollment'), 'utf8'))
    const bad = { op: 'approve', scope: own, id: 'd'.repeat(32), head: 1, plan: 1, ...change }
    fs.writeFileSync(join(at, 'build-session', bad.op), JSON.stringify(bad), { flag: 'wx', mode: 0o600 })
    port = await connect(digest, at)
    assert.equal(port.read(), null)
    assert(!(await port.act('reconcile', 1)))
    await port.close().catch(() => {})
  }
  console.log('PASS mismatched or out-of-order saved decisions stay held')
}
test().catch((e) => {
  console.error(e)
  process.exit(1)
})
