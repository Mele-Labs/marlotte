'use strict'
// Run by scripts/check-pages-native: MODULE ADDON FLEETD OLDER. Trusted main's own Pages module,
// over the real native host, to a disposable Engine that starts older than Pages and is upgraded.
const test = require('node:test'), assert = require('node:assert/strict')
const fs = require('node:fs'), http = require('node:http'), path = require('node:path')
const { spawn, spawnSync } = require('node:child_process')
const { randomUUID } = require('node:crypto')
// `reopen` is this file's own child: the app started again. The environment never selects it.
const [module_, addon, fleetd, older, mode] = process.argv.slice(2)
const base = mode === 'reopen' ? process.env.STRUCTURE_SMOKE_BASE : fs.mkdtempSync('/private/tmp/d21-crew-')
const at = (...names) => path.join(base, ...names)

const lib = { exports: {} }
let crew
/** One window's host. Each has its own folder of drafts unless it is the same Mac started again. */
function host(folder = 'host') {
  if (!crew) { process.dlopen(lib, addon); crew = lib.exports.takeDesktop() }
  return require(path.resolve(module_)).pages({ native: crew, ship: 'fixture', hostDir: at(folder),
    submit: write => write(), check() {}, stopped: () => false })
}
const write = (title, ...texts) => ({ id: randomUUID(), page: null, base: 0, title,
  parts: texts.map((text, i) => ({ key: 'draft:' + (i + 1), id: null, text })) })
const from = (version, ...texts) => ({ id: randomUUID(), page: version.page, base: version.revision, title: version.title,
  parts: texts.map((text, i) => ({ key: version.paragraphs[i]?.id ?? 'draft:' + i, id: version.paragraphs[i]?.id ?? null, text })) })
const texts = version => version.paragraphs.map(p => p.text)
// Every Page's text at the revision listed, as Search asks for it.
const searched = async app => Promise.all((await app.list()).pages.map(async p => texts((await app.page(null, p.page, p.revision)).version)))

if (mode === 'reopen') {
  (async () => {
    const app = host(), list = await app.list(), found = await searched(app)
    const { version } = await app.page(null, list.pages.find(p => p.title === 'Rota').page)
    const edited = await app.save(null, from(version, ...texts(version), 'Written after the restart'))
    console.log(JSON.stringify({ list, found, edited }))
  })()
  return
}

for (const name of ['engine', 'fixture', 'project', 'host', 'other']) fs.mkdirSync(at(name), { mode: 0o700 })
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
async function start(binary = fleetd) {
  engine = spawn(binary, { env: { HOME: base, MARLOTTE_FLEET_HOME: at('engine') }, stdio: 'ignore' })
  for (let i = 0; i < 250; i++) {
    try { await ask('{}', { 'content-type': 'application/json', 'content-length': 2 }); return }
    catch { await new Promise(r => setTimeout(r, 20)) }
  }
  throw Error('the disposable Engine did not answer')
}
function crash() {
  const gone = new Promise(resolve => engine.once('exit', resolve))
  engine.kill('SIGKILL')
  return gone
}

// The enrolled home's socket. It forwards each call, and can kill the Engine around a save.
const saves = []
let kill
async function listen() {
  relay = http.createServer(async (req, res) => {
    try {
      const parts = []
      for await (const part of req) parts.push(part)
      const body = Buffer.concat(parts), save = JSON.parse(body).op === 'pages.save', when = save && kill
      if (save) { saves.push(JSON.parse(body)); kill = undefined }
      if (when === 'before') { await crash(); return res.destroy() }
      const reply = await ask(body, req.headers)
      if (when === 'after') { assert.ok(JSON.parse(reply.body).ok); await crash(); return res.destroy() }
      res.writeHead(reply.status, { 'content-type': 'application/json', 'content-length': reply.body.length })
      res.end(reply.body)
    } catch { res.destroy() }
  })
  await new Promise((resolve, reject) => relay.on('error', reject).listen(at('fixture', 'fleet.sock'), resolve))
}

test('Pages through trusted main and native to a disposable Engine', { timeout: 90_000 }, async t => {
  t.after(() => { engine?.kill('SIGKILL'); relay?.closeAllConnections(); relay?.close() })
  await start(older)
  await listen()
  Object.assign(process.env, { STRUCTURE_SMOKE_BASE: base, STRUCTURE_SMOKE_OPEN: 'enroll' })
  const app = host(), early = write('Rota', 'Ana has the first watch')

  await t.test('an Engine without Pages saves nothing and keeps the draft', async () => {
    assert.equal((await app.list()).state, 'unsupported')
    const said = await app.save(null, early)
    assert.equal(said.state, 'unsupported')
    assert.equal(said.pending, false)
    assert.deepEqual((await app.list()).drafts.map(d => d.title), ['Rota'])
  })

  await t.test('the draft is saved once the same Engine home is upgraded', async () => {
    await crash()
    const upgraded = spawnSync(fleetd, ['upgrade', '--home', at('engine')], { env: { HOME: base }, encoding: 'utf8' })
    assert.equal(upgraded.status, 0, upgraded.stderr)
    await start()
    assert.deepEqual((await app.list()).pages, [], 'a draft is never sent by itself')
    const saved = await app.save(null, app.draft(null, early.id).draft)
    assert.equal(saved.state, 'saved')
    assert.equal(saved.version.revision, 1)
    assert.deepEqual((await app.list()).drafts, [])
  })

  await t.test('after both restart, the Page is listed, found and edited', async () => {
    await crash()
    assert.equal((await app.list()).state, 'unavailable')
    await start()
    // Asynchronous, so this process can still relay the other one's calls.
    const child = spawn(process.execPath, [__filename, module_, addon, fleetd, older, 'reopen'],
      { env: { STRUCTURE_SMOKE_BASE: base, STRUCTURE_SMOKE_OPEN: 'reopen' }, stdio: ['ignore', 'pipe', 'inherit'] })
    let out = ''
    child.stdout.on('data', part => { out += part })
    assert.equal(await new Promise(resolve => child.on('close', resolve)), 0)
    const { list, found, edited } = JSON.parse(out)
    assert.deepEqual(list.pages.map(p => [p.title, p.revision]), [['Rota', 1]])
    assert.ok(Date.parse(list.pages[0].saved_at))
    assert.deepEqual(found, [['Ana has the first watch']])
    assert.equal(edited.state, 'saved')
    assert.equal(edited.version.revision, 2)
    assert.deepEqual(await searched(app), [['Ana has the first watch', 'Written after the restart']])
  })

  await t.test('two windows meet: nothing is saved over, and neither text is lost', async () => {
    const other = host('other'), { page } = (await app.list()).pages[0]
    const { version, by } = await app.page(null, page)
    assert.equal(by, 'person:owner')
    assert.deepEqual((await app.latest()).pages.map(p => p.by), (await app.list()).pages.map(() => 'person:owner'))
    assert.equal((await other.save(null, from(version, 'Theirs'))).state, 'saved')
    const draft = from(version, 'Mine'), met = await app.save(null, draft)
    assert.equal(met.state, 'conflict')
    assert.deepEqual(texts(met.current), ['Theirs'])
    assert.deepEqual(texts((await app.page(null, page)).version), ['Theirs'])
    const chosen = await app.save(null, draft, true)
    assert.equal(chosen.state, 'saved')
    assert.deepEqual(texts((await app.page(null, page)).version), ['Mine'])
    const [left] = (await app.list()).drafts
    assert.deepEqual(app.draft(null, left.id).draft.parts.map(p => p.text), ['Theirs'])
  })

  for (const when of ['before', 'after']) await t.test(`the Engine dies ${when} it commits: asked again with one key, saved once`, async () => {
    const draft = write('Died ' + when, 'Once')
    saves.length = 0
    kill = when
    const lost = await app.save(null, draft)
    assert.deepEqual([lost.state, lost.pending], ['unknown', true])
    assert.equal((await app.save(null, draft)).pending, true, 'still unconfirmed while the Engine is away')
    await start()
    // The host started again, from the draft it kept.
    const back = host()
    assert.equal(back.draft(null, draft.id).pending, true)
    const saved = await back.save(null, back.draft(null, draft.id).draft)
    assert.equal(saved.state, 'saved')
    assert.equal(saved.version.revision, 1)
    assert.ok(saves.length > 1)
    assert.equal(new Set(saves.map(s => s.idempotency_key + JSON.stringify(s.input))).size, 1)
    assert.equal((await app.list()).pages.filter(p => p.title === draft.title).length, 1)
  })

  await t.test('markup and other scripts come back as they were written', async () => {
    const words = ['<img src=x onerror=alert(1)>', '## Été 🌊', '']
    const { version } = await app.save(null, write('<b>Title</b>', ...words))
    assert.equal(version.title, '<b>Title</b>')
    assert.deepEqual(texts(version), words)
  })
})
