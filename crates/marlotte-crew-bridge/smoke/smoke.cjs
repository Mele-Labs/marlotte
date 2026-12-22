'use strict'
// Run by scripts/check-structure-native: MODULE ADDON FLEETD. Trusted main's own module, over
// the real native host, to a disposable Engine. The window and the sheet are stand-ins.
const test = require('node:test'), assert = require('node:assert/strict')
const fs = require('node:fs'), http = require('node:http'), path = require('node:path')
const { spawn } = require('node:child_process')
// `reopen` is this file's own child. The environment never selects it.
const [module_, addon, fleetd, mode] = process.argv.slice(2)

function native() {
  const lib = { exports: {} }
  process.dlopen(lib, addon)
  return lib.exports
}
if (mode === 'reopen') {
  native().takeDesktop().readStructure().then(chart => console.log(JSON.stringify(chart)))
  return
}

const base = fs.mkdtempSync('/private/tmp/d21-crew-')
const at = (...names) => path.join(base, ...names)
for (const name of ['engine', 'fixture', 'project']) fs.mkdirSync(at(name), { mode: 0o700 })
const upstream = at('engine', 'fleet.sock')
let engine, relay
process.on('exit', () => {
  engine?.kill('SIGKILL')
  fs.rmSync(base, { recursive: true, force: true, maxRetries: 5 })
})
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => process.exit(1))

function ask(body, headers) {
  return new Promise((resolve, reject) => {
    const req = http.request({ socketPath: upstream, path: '/v1/call', method: 'POST', headers }, res => {
      const parts = []
      res.on('data', part => parts.push(part)).on('error', reject)
      res.on('end', () => resolve({ status: res.statusCode, body: Buffer.concat(parts) }))
    })
    req.on('error', reject).end(body)
  })
}
/** Another owner client, beside the app. */
async function call(op, input, key) {
  const token = fs.readFileSync(at('engine', 'private', 'owner.token'), 'utf8').trim()
  const body = JSON.stringify({ op, v: 1, input: { scope: { ship: 'fixture' }, ...input }, idempotency_key: key })
  const reply = JSON.parse((await ask(body, { 'content-type': 'application/json',
    'content-length': Buffer.byteLength(body), 'marlotte-owner': token })).body)
  assert.ok(reply.ok, op + ' ' + reply.error?.code)
  return reply.result
}
const register = async name => (await call('crew.register', { role: name, title: name }, 'register-' + name)).role
const kept = () => call('crew.structure', {})

async function start() {
  engine = spawn(fleetd, { env: { HOME: base, MARLOTTE_FLEET_HOME: at('engine') }, stdio: 'ignore' })
  for (let i = 0; i < 250; i++) {
    try { await kept(); return } catch { await new Promise(r => setTimeout(r, 20)) }
  }
  throw Error('the disposable Engine did not answer')
}
function crash() {
  const gone = new Promise(resolve => engine.once('exit', resolve))
  engine.kill('SIGKILL')
  return gone
}

// The enrolled home's socket. It forwards each call, and can lose a change or its reply.
const saves = []
let lose
async function listen() {
  relay = http.createServer(async (req, res) => {
    try {
      const parts = []
      for await (const part of req) parts.push(part)
      const body = Buffer.concat(parts), save = JSON.parse(body).op === 'crew.set_structure'
      const lost = save && lose
      if (save) { saves.push(JSON.parse(body)); lose = undefined }
      if (lost === 'request') return res.destroy()
      const reply = await ask(body, req.headers)
      if (lost === 'reply') { assert.ok(JSON.parse(reply.body).ok); return res.destroy() }
      res.writeHead(reply.status, { 'content-type': 'application/json', 'content-length': reply.body.length })
      res.end(reply.body)
    } catch { res.destroy() }
  })
  await new Promise((resolve, reject) => relay.on('error', reject).listen(at('fixture', 'fleet.sock'), resolve))
}

test('trusted main through native to a disposable Engine', { timeout: 60_000 }, async t => {
  await start()
  await listen()
  const mate = await register('first-mate'), engineer = await register('engineer')
  Object.assign(process.env, { STRUCTURE_SMOKE_BASE: base, STRUCTURE_SMOKE_OPEN: 'enroll' })
  const lib = native(), crew = lib.takeDesktop()
  assert.throws(() => lib.takeDesktop(), /^Error: Crew service unavailable$/)
  assert.throws(() => new lib.NativeCrew())

  const sender = { isDestroyed: () => false }, win = { webContents: sender }
  let sheet, submitting
  const main = require(path.resolve(module_)).structure({
    native: crew, ship: 'fixture', stopped: () => false, check() {}, parent: () => win,
    run: (w, work) => work(w, () => true, new AbortController().signal),
    display: async () => { await sheet?.(); return { response: 1 } },
    submit: async write => { await submitting?.(); return write() },
  })
  const read = () => main.read(sender)
  const role = (chart, id) => chart.roles.find(r => r.id === id)
  const edit = async (words, revision) => {
    saves.length = 0
    try {
      return await main.save(sender, { revision, role: engineer, parent: mate, words })
    } finally { sheet = submitting = undefined }
  }

  await t.test('a save reaches the Engine once and reads back', async () => {
    assert.equal((await read()).revision, 0)
    const saved = await edit('Build it.', 0)
    assert.equal(saved.state, 'saved')
    assert.equal(saves.length, 1)
    assert.equal(saved.chart.revision, 1)
    assert.deepEqual(role(saved.chart, engineer), { id: engineer, name: 'engineer', title: 'engineer',
      reports_to: mate, responsibilities: 'Build it.' })
    assert.deepEqual(await read(), saved.chart)
    assert.deepEqual(await kept(), saved.chart)
  })

  await t.test('a role registered while the sheet is open sends nothing', async () => {
    const { revision } = await read()
    sheet = () => register('designer')
    assert.deepEqual(await edit('Lost to a new role.', revision), { state: 'conflict' })
    assert.equal(saves.length, 0)
    assert.equal(role(await read(), engineer).responsibilities, 'Build it.')
  })

  await t.test('a role registered after the last check is refused by the Engine', async () => {
    const { revision } = await read()
    submitting = () => register('reviewer')
    assert.deepEqual(await edit('Lost to a later role.', revision), { state: 'conflict' })
    assert.equal(saves.length, 1)
    const now = await read()
    assert.equal(now.revision, revision)
    assert.equal(role(now, engineer).responsibilities, 'Build it.')
  })

  await t.test('a stale revision is refused and the other change stands', async () => {
    const chart = await read()
    const roles = chart.roles.map(({ id }) => id === engineer ? { id, responsibilities: 'Set elsewhere.' } : { id })
    submitting = () => call('crew.set_structure', { expected_revision: chart.revision, roles }, 'elsewhere')
    assert.deepEqual(await edit('Too late.', chart.revision), { state: 'conflict' })
    assert.equal(saves.length, 1)
    const now = await read()
    assert.equal(now.revision, chart.revision + 1)
    assert.equal(role(now, engineer).responsibilities, 'Set elsewhere.')
  })

  await t.test('a lost reply is unknown, is not sent again, and a fresh read shows the save', async () => {
    const { revision } = await read()
    lose = 'reply'
    assert.deepEqual(await edit('Saved unseen.', revision), { state: 'unknown' })
    assert.equal(saves.length, 1)
    const now = await read()
    assert.equal(now.revision, revision + 1)
    assert.equal(role(now, engineer).responsibilities, 'Saved unseen.')
  })

  await t.test('a lost request is unknown too, and a fresh read shows nothing was saved', async () => {
    const before = await read()
    lose = 'request'
    assert.deepEqual(await edit('Never arrived.', before.revision), { state: 'unknown' })
    assert.equal(saves.length, 1)
    // Main has dropped its snapshot, so it saves nothing more until it reads again.
    assert.deepEqual(await edit('Without reading.', before.revision), { state: 'conflict' })
    assert.equal(saves.length, 0)
    assert.deepEqual(await read(), before)
    assert.equal((await edit('Asked again.', before.revision)).state, 'saved')
  })

  await t.test('the chart outlives the Engine and the app process', async () => {
    const before = await read()
    assert.equal(role(before, engineer).responsibilities, 'Asked again.')
    await crash()
    assert.equal(await read(), null)
    await start()
    assert.deepEqual(await read(), before)
    // Asynchronous, so this process can still relay the other one's call.
    const child = spawn(process.execPath, [__filename, module_, addon, fleetd, 'reopen'],
      { env: { STRUCTURE_SMOKE_BASE: base, STRUCTURE_SMOKE_OPEN: 'reopen' }, stdio: ['ignore', 'pipe', 'inherit'] })
    let out = ''
    child.stdout.on('data', part => { out += part })
    assert.equal(await new Promise(resolve => child.on('close', resolve)), 0)
    assert.deepEqual(JSON.parse(out), before)
  })

  await crash()
  relay.closeAllConnections()
  relay.close()
})
