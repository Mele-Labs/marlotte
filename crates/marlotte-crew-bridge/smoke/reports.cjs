'use strict'
// Run by scripts/check-reports-native: MODULE ADDON FLEETD MARLOTTE. Trusted main's own report store, over
// the real native host, to a disposable Engine, and First mate reading
// and answering with the command line and its own binding.
const test = require('node:test'), assert = require('node:assert/strict')
const fs = require('node:fs'), http = require('node:http'), path = require('node:path')
const { spawn, spawnSync } = require('node:child_process')
const { randomBytes, randomUUID } = require('node:crypto')
const [module_, addon, fleetd, marlotte] = process.argv.slice(2)
const base = fs.mkdtempSync('/private/tmp/d21-crew-'), at = (...names) => path.join(base, ...names)
for (const name of ['engine', 'fixture', 'project', 'host']) fs.mkdirSync(at(name), { mode: 0o700 })
let engine, relay, lose = false
process.on('exit', () => { engine?.kill('SIGKILL'); fs.rmSync(base, { recursive: true, force: true, maxRetries: 5 }) })
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => process.exit(1))

function send(body, headers) {
  return new Promise((resolve, reject) => {
    const req = http.request({ socketPath: at('engine/fleet.sock'), path: '/v1/call', method: 'POST', headers }, res => {
      const parts = []
      res.on('data', part => parts.push(part)).on('error', reject)
      res.on('end', () => resolve({ status: res.statusCode, body: Buffer.concat(parts) }))
    })
    req.on('error', reject).end(body)
  })
}
async function call(op, input, key, as) {
  const body = JSON.stringify({ op, v: 1, input, idempotency_key: key })
  return JSON.parse((await send(body, { 'content-type': 'application/json', 'content-length': Buffer.byteLength(body), ...as })).body)
}
async function start() {
  engine = spawn(fleetd, { env: { HOME: base, MARLOTTE_FLEET_HOME: at('engine') }, stdio: 'ignore' })
  for (let i = 0; i < 250; i++) {
    try { await send('{}', { 'content-type': 'application/json', 'content-length': 2 }); return } catch { await new Promise(r => setTimeout(r, 20)) }
  }
  throw Error('the disposable Engine did not answer')
}
function crash() {
  const gone = new Promise(resolve => engine.once('exit', resolve))
  engine.kill('SIGKILL')
  return gone
}

test('notes and reports through trusted main and native to a disposable Engine', { timeout: 60_000 }, async t => {
  t.after(() => { engine?.kill('SIGKILL'); relay?.closeAllConnections(); relay?.close() })
  await start()
  // The enrolled home's socket. It can drop the Engine's answer to one report.
  relay = http.createServer(async (req, res) => {
    try {
      const parts = []
      for await (const part of req) parts.push(part)
      const body = Buffer.concat(parts), reply = await send(body, req.headers)
      if (lose && JSON.parse(body).op === 'reports.create') { lose = false; assert.ok(JSON.parse(reply.body).ok); return res.destroy() }
      res.writeHead(reply.status, { 'content-type': 'application/json', 'content-length': reply.body.length })
      res.end(reply.body)
    } catch { res.destroy() }
  })
  await new Promise((resolve, reject) => relay.on('error', reject).listen(at('fixture/fleet.sock'), resolve))
  Object.assign(process.env, { STRUCTURE_SMOKE_BASE: base, STRUCTURE_SMOKE_OPEN: 'enroll' })
  const lib = { exports: {} }
  process.dlopen(lib, addon)
  const crew = lib.exports.takeDesktop()
  const open = () => require(path.resolve(module_)).reportStore({ native: crew, ship: 'fixture', hostDir: at('host'), submit: write => write(), check() {}, stopped: () => false })
  const notes = open(), picture = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), randomBytes(2000)])
  const write = (note, key = randomUUID()) => [key, { note, build: { version: '1', channel: 'test', commit: 'a'.repeat(40) }, part: { id: 'button', file: 'workspace/components/journal.ts', line: 9 },
    voyage: { id: 'one', title: 'Deliver messages' }, screenshot: { media_type: 'image/jpeg', data: picture.toString('base64') }, wire_events: '{"ok":true}\n',
    attached: [{ kind: 'note', id: key }, { kind: 'screen', id: 'Home' }, { kind: 'ship', id: 'fixture' }] }]

  await t.test('a note is saved with its picture and read back, and its path stays in main', async () => {
    const [key, input] = write('Why is this held?')
    assert.deepEqual(await notes.create(key, input), { state: 'saved', number: 1 })
    const { state, waiting, reports: [one] } = await notes.list()
    assert.deepEqual([state, waiting, one.note, one.part, one.voyage, one.attached[0]], ['ok', [], input.note, input.part, input.voyage, input.attached[0]])
    assert.ok(picture.equals(await notes.picture(1)))
    assert.deepEqual(one.attachments.map(a => [a.kind, 'path' in a]), [['screenshot', false], ['wire_events', false]])
  })

  await t.test('one whose answer is lost, and one written with no Engine, are each saved once', async () => {
    lose = true
    assert.equal((await notes.create(...write('Lost'))).state, 'waiting')
    await crash()
    assert.equal((await notes.create(...write('Away'))).state, 'waiting')
    await start()
    // The app started again, from what it kept.
    const again = open()
    await again.flush()
    const { waiting, reports } = await again.list()
    assert.deepEqual([waiting, reports.map(r => [r.report, r.note])], [[], [[3, 'Away'], [2, 'Lost'], [1, 'Why is this held?']]])
  })

  await t.test('how long answered notes are kept is read and changed, and what the Engine refuses changes nothing', async () => {
    assert.deepEqual(await notes.keeping(), { state: 'ok', age: 90, room: 2 * 1024 ** 3 })
    assert.deepEqual([await notes.hold('age', 30), await notes.hold('room', 1024 ** 3), await notes.hold('age', 40000)], [{ state: 'ok' }, { state: 'ok' }, { state: 'refused' }])
    assert.deepEqual(await notes.keeping(), { state: 'ok', age: 30, room: 1024 ** 3 })
  })

  await t.test('First mate lists and shows a note with its own binding, and its answer appears on the note', async () => {
    const owner = { 'marlotte-owner': fs.readFileSync(at('engine/private/owner.token'), 'utf8').trim() }
    const ok = async (...args) => { const reply = await call(...args); assert.ok(reply.ok, JSON.stringify(reply.error)); return reply.result }
    const env = { HOME: base, PATH: '/usr/bin:/bin', MARLOTTE_FLEET_HOME: at('engine') }
    const run = (...args) => { const { status, stdout, stderr } = spawnSync(marlotte, ['--json', ...args], { env, encoding: 'utf8' }); return { status, stderr, reply: stdout && JSON.parse(stdout) } }
    // A role as a session holds one: claimed from the command line, and bound by the owner.
    async function hold(name, title) {
      await ok('crew.register', { scope: { ship: 'fixture' }, role: name, title }, 'register-' + name, owner)
      const claimed = run('crew', 'claim', '--ship', 'fixture', '--role', name, '--provider', 'synthetic', '--harness', 'test', '--label', 'Test')
      assert.equal(claimed.status, 0, claimed.stderr)
      const { claim, code } = claimed.reply.result
      await ok('crew.bind', { claim, code }, 'bind-' + name, owner)
      return at('engine/bindings', claim + '.token')
    }
    const mate = await hold('first-mate', 'First mate')
    const as = (...args) => { const { status, stderr, reply } = run(...args, '--binding', mate); assert.equal(status, 0, stderr + JSON.stringify(reply)); assert.match(reply.receipt.caller.binding, /^bd_/); return reply.result }
    const other = randomUUID()
    await ok('reports.create', { note: 'Another Ship’s', attached: [{ kind: 'note', id: other }, { kind: 'screen', id: 'Home' }, { kind: 'ship', id: 'other' }], screenshot: { media_type: 'image/jpeg', data: picture.toString('base64') } }, other, owner)
    assert.deepEqual(as('call', 'reports.list', '--input', '{}').reports.map(r => [r.report, r.summary]), [[3, 'Away'], [2, 'Lost'], [1, 'Why is this held?']])
    // The app's owner can read every Ship's, so the native host itself refuses this one.
    assert.deepEqual(await crew.showReport(4), { state: 'refused', code: 'not_found' })
    await assert.rejects(crew.reportPicture(4))
    assert.ok((await crew.listReports()).list.reports.every(r => r.summary === null))
    assert.deepEqual((await notes.list()).reports.map(r => r.report), [3, 2, 1])
    const shown = as('call', 'reports.show', '--input', '{"report":1}')
    assert.deepEqual([shown.note, shown.part.line, shown.attached.at(-1)], ['Why is this held?', 9, { kind: 'ship', id: 'fixture' }])
    // It is given where the picture is, and can open it.
    assert.ok(picture.equals(fs.readFileSync(shown.attachments.find(a => a.kind === 'screenshot').path)))

    await notes.hear()
    const { thread } = as('threads', 'open', '--ship', 'fixture', '--with', 'owner', '--subject', 'Notes and reports')
    as('threads', 'post', thread, '--body', 'Report 1: Fixed in build abc.')
    assert.equal(await notes.hear(), true)
    assert.deepEqual((await notes.list()).reports.map(r => [r.report, r.answers.map(a => [a.text, a.from])]), [[3, []], [2, []], [1, [['Fixed in build abc.', 'First mate']]]])
    // First mate resolves it, and the owner opens it again.
    const now = async n => { const got = await notes.list(); return [got.resolves, got.reports.find(r => r.report === n).resolved] }
    assert.deepEqual(await now(1), [true, null])
    as('call', 'reports.resolve', '--input', '{"report":1,"resolved":true}', '--idempotency-key', randomUUID())
    assert.match((await now(1))[1].by, /^agent:first-mate/)
    assert.deepEqual(await notes.resolve(1, false), { state: 'ok', resolved: false })
    assert.deepEqual(await now(1), [true, null])
    assert.deepEqual(await notes.resolve(4, true), { state: 'refused' }, 'another Ship’s')
    // Any other role is still refused.
    const reviewer = await hold('reviewer', 'Reviewer')
    assert.match(JSON.stringify(run('call', 'reports.list', '--input', '{}', '--binding', reviewer).reply), /"forbidden"/)
  })
})
