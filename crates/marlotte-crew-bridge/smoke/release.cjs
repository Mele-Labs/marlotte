'use strict'
// Run by scripts/check-release-native: ADDON FLEETD. The addon's reviewHolder and releaseHolder,
// from plain Node to a disposable Engine.
const test = require('node:test'), assert = require('node:assert/strict')
const fs = require('node:fs'), http = require('node:http'), net = require('node:net'), path = require('node:path')
const { createHash } = require('node:crypto'), { spawn } = require('node:child_process')
const [addon, fleetd] = process.argv.slice(2)

const base = fs.mkdtempSync('/private/tmp/d21-crew-')
const at = (...names) => path.join(base, ...names)
for (const name of ['engine', 'fixture', 'project']) fs.mkdirSync(at(name), { mode: 0o700 })
const socketPath = at('engine', 'fleet.sock')
let engine
process.on('exit', () => {
  engine?.kill('SIGKILL')
  fs.rmSync(base, { recursive: true, force: true, maxRetries: 5 })
})
// A living child keeps Node from exiting, whether the test passed or failed.
test.after(async () => {
  if (!engine?.pid || engine.exitCode !== null || engine.signalCode !== null) return
  const gone = new Promise(resolve => engine.once('exit', resolve))
  engine.kill('SIGKILL')
  await gone
})
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => process.exit(1))

/** Another client beside the app: the owner, or a session by its token. */
function call(op, input, key, session) {
  const identity = session ? { 'marlotte-binding': session }
    : { 'marlotte-owner': fs.readFileSync(at('engine', 'private', 'owner.token'), 'utf8').trim() }
  const body = JSON.stringify({ op, v: 1, input, idempotency_key: key })
  return new Promise((resolve, reject) => {
    const headers = { 'content-type': 'application/json', 'content-length': Buffer.byteLength(body), ...identity }
    http.request({ socketPath, path: '/v1/call', method: 'POST', headers }, async res => {
      try {
        const parts = []
        for await (const part of res) parts.push(part)
        resolve(JSON.parse(Buffer.concat(parts)))
      } catch (error) { reject(error) }
    }).on('error', reject).end(body)
  })
}
async function owner(op, input, key) {
  const reply = await call(op, input, key)
  assert.ok(reply.ok, op + ' ' + reply.error?.code)
  return reply.result
}
const scope = { ship: 'fixture' }
const register = async role => (await owner('crew.register', { scope, role, title: role }, 'register-' + role)).role
async function appoint(role, session) {
  const { claim, code } = await owner('crew.claim', { scope, role, provider: 'synthetic', harness: 'test',
    label: session, token_sha256: createHash('sha256').update(session).digest('hex') }, 'claim-' + session)
  return (await owner('crew.bind', { claim, code }, 'bind-' + session)).binding
}
const access = async session => (await call('crew.roles', {}, undefined, session)).ok

test('trusted main reviews and releases one holder', { timeout: 60_000 }, async () => {
  engine = spawn(fleetd, { env: { HOME: base, MARLOTTE_FLEET_HOME: at('engine') }, stdio: 'ignore' })
  for (let i = 0; ; i++) {
    try { await owner('crew.roles', {}); break } catch (error) { if (i > 250) throw error }
    await new Promise(r => setTimeout(r, 20))
  }
  // The enrolled home's socket.
  const relay = net.createServer(from => {
    const to = net.connect(socketPath)
    from.on('error', () => to.destroy()).pipe(to)
    to.on('error', () => from.destroy()).pipe(from)
  }).unref()
  await new Promise(resolve => relay.listen(at('fixture', 'fleet.sock'), resolve))

  const engineer = await register('engineer')
  await register('first-mate')
  const bindings = [await appoint('engineer', 'session-one'), await appoint('first-mate', 'session-mate')]
  Object.assign(process.env, { STRUCTURE_SMOKE_BASE: base, STRUCTURE_SMOKE_OPEN: 'enroll' })
  const lib = { exports: {} }
  process.dlopen(lib, addon)
  const crew = lib.exports.takeDesktop()
  const stale = /^Error: Review the role again before releasing its holder\.$/

  // A replacement between the review and the confirmation keeps its access.
  const first = await crew.reviewHolder(engineer)
  const { since } = first.holder
  assert.match(first.ticket, /^[0-9a-f]{64}$/)
  assert.deepEqual(first, { role: engineer, name: 'engineer', title: 'engineer', ticket: first.ticket,
    holder: { provider: 'synthetic', harness: 'test', label: 'session-one', since } })
  bindings.push(await appoint('engineer', 'session-two'))
  assert.deepEqual(await crew.releaseHolder(first.ticket), { state: 'changed' })
  assert.ok(await access('session-two'))
  await assert.rejects(crew.releaseHolder(first.ticket), stale)

  const second = await crew.reviewHolder(engineer)
  assert.equal(second.holder.label, 'session-two')
  const released = await crew.releaseHolder(second.ticket)
  assert.deepEqual(released, { state: 'released', ended_at: released.ended_at })
  assert.equal(await access('session-two'), false)
  assert.ok(await access('session-mate'))
  await assert.rejects(crew.releaseHolder(second.ticket), stale)
  const vacant = await crew.reviewHolder(engineer)
  assert.deepEqual(vacant, { role: engineer, name: 'engineer', title: 'engineer' })
  await assert.rejects(crew.reviewHolder('cr_none'), /^Error: This Ship has no such role\.$/)

  const token = fs.readFileSync(at('engine', 'private', 'owner.token'), 'utf8').trim()
  const given = JSON.stringify([first, second, released, vacant])
  for (const secret of [token, ...bindings]) assert.ok(!given.includes(secret))
})
