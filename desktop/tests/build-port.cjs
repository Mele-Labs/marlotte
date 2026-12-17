// Disposable real writer probes. Never use an existing profile.
'use strict'
const assert = require('node:assert/strict')
const { createHash } = require('node:crypto')
const fs = require('node:fs')
const { join } = require('node:path')
const { open } = require('../build.cjs')
const engine = fs.realpathSync(process.argv[2])
const digest = createHash('sha256').update(fs.readFileSync(engine)).digest('hex')
const base = fs.mkdtempSync('/private/tmp/d21-build-port-')
async function connect(pin = digest) {
  const handlers = {}
  const { close } = await open(
    { base, buildPlan: { engine, digest: pin } },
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
}
test().catch((e) => {
  console.error(e)
  process.exit(1)
})
