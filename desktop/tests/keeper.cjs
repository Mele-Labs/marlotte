'use strict'
const assert = require('node:assert/strict')
const { test } = require('node:test')
const { keeper } = require('../keeper.cjs')
const { moved } = keeper({ base: '/none', home: 'fixture', profile: 'test', ship: 'marlotte', copies: '/none/Copies' })

test('a store that somebody went back to is not an older one that came from nowhere', () => {
  const copy = 'copy-000012-2026-12-24T02-03-04-500Z'
  assert.equal(moved(copy, []), false)
  assert.equal(moved(copy, ['20261224T020304.499Z-build-61']), false, 'set aside before that copy, which has what came after')
  assert.equal(moved(copy, ['20261224T020304.501Z-build-61']), true)
  assert.equal(moved(copy, ['20261201T000000.000Z-local-7-abcdef0', '20261225T000000.000Z-local-9-abcdef0']), true, 'a number in its label is not part of its time')
  assert.equal(moved(undefined, ['20261224T020304.501Z-build-61']), false)
})

const fs = require('node:fs'), path = require('node:path')
const { DatabaseSync } = require('node:sqlite')
// An Engine that does what `how` says: a program, as the real one is.
function engine(t, how) {
  const base = fs.realpathSync(fs.mkdtempSync('/private/tmp/d21-keep-')), home = path.join(base, 'fixture'), file = path.join(base, 'engine')
  t.after(() => fs.rmSync(base, { recursive: true, force: true }))
  fs.mkdirSync(home)
  fs.writeFileSync(file, `#!${process.execPath}\nconst fs = require('node:fs'), http = require('node:http'); process.on('SIGTERM', () => process.exit(0))\nconst serve = () => http.createServer((q, s) => s.end('{}')).listen(${JSON.stringify(path.join(home, 'fleet.sock'))})\nfs.appendFileSync(${JSON.stringify(base + '/ran')}, 'x')\n${how}`, { mode: 0o700 })
  const said = [], keep = keeper({ base, home: 'fixture', profile: 'test', ship: 'marlotte', copies: path.join(base, 'Copies') })
  return { base, home, said, keep, ran: () => fs.readFileSync(base + '/ran', 'utf8').length, start: more => keep.supervise({ engine: file, env: {}, say: line => said.push(line), tell() {}, gone() {}, by: 'this', ...more }) }
}

test('an Engine that is slow to start is waited for, and one that crashed once is started again', async t => {
  const slow = engine(t, 'setTimeout(serve, 1500)')
  const up = await slow.start()
  assert.ok(await slow.keep.answers())
  await up.halt()
  const crash = engine(t, `fs.existsSync(__filename + '.once') ? serve() : (fs.writeFileSync(__filename + '.once', ''), process.exit(1))`)
  await (await crash.start()).halt()
  assert.equal(crash.ran(), 2)
})

test('one that refuses its store is not started again, and what it said is passed on', async t => {
  const at = engine(t, `console.error('this store is from a newer Marlotte'); process.exitCode = 0`)
  await assert.rejects(at.start(), /stopped as it started[^]*newer Marlotte/)
  assert.equal(at.ran(), 1)
})

test('one that never answers is stopped, but not while it changes the store', async t => {
  const at = engine(t, `setInterval(() => {}, 1000)`)
  const db = new DatabaseSync(path.join(at.home, 'fleet.sqlite'))
  db.exec('CREATE TABLE a (b)')
  db.exec('BEGIN IMMEDIATE')
  assert.ok(at.keep.writing())
  let over = false
  const starting = at.start({ patience: 300 }).finally(() => { over = true })
  starting.catch(() => {})
  await new Promise(go => setTimeout(go, 1500))
  assert.equal(over, false)
  db.exec('ROLLBACK')
  await assert.rejects(starting, /doesn’t answer/)
  db.close()
})

test('a quit while the Engine changes the store waits for that, and then stops it at once', async t => {
  // It holds a write for 4 seconds, and only then puts it in.
  const at = engine(t, `const { DatabaseSync } = require('node:sqlite'), db = new DatabaseSync(process.env.STORE); process.prependListener('SIGTERM', () => fs.writeFileSync(process.env.STORE + '.told', String(Date.now())))
db.exec('BEGIN IMMEDIATE; CREATE TABLE a (b); INSERT INTO a VALUES (1)'); setTimeout(() => { db.exec('COMMIT'); fs.writeFileSync(process.env.STORE + '.kept', String(Date.now())) }, 4000); setInterval(() => {}, 1000)`)
  const store = path.join(at.home, 'fleet.sqlite'), when = end => Number(fs.readFileSync(store + end, 'utf8'))
  let quit = false
  setTimeout(() => { quit = true }, 800)
  await assert.rejects(at.start({ env: { STORE: store }, quits: () => quit }))
  assert.ok(when('.told') >= when('.kept'), 'told to stop before its write was in')
  assert.ok(when('.told') - when('.kept') < 2000)
  const db = new DatabaseSync(store)
  assert.equal(db.prepare('SELECT b FROM a').get().b, 1)
  db.close()
})

test('an Engine that doesn’t end when it is told to is ended, what it had saved is in the last copy, and the next one starts', async t => {
  // It has saved one row, and is in the middle of another.
  const at = engine(t, `process.removeAllListeners('SIGTERM'); process.on('SIGTERM', () => {})
const lock = fs.openSync(process.env.STORE + '.ran', 'a'); fs.writeSync(lock, process.pid + '\\n')
const { DatabaseSync } = require('node:sqlite'), db = new DatabaseSync(process.env.STORE); db.exec("PRAGMA journal_mode = WAL; PRAGMA synchronous = FULL; CREATE TABLE IF NOT EXISTS a (b); INSERT INTO a VALUES ('saved')")
db.exec("BEGIN IMMEDIATE; INSERT INTO a VALUES ('half')"); fs.rmSync(${JSON.stringify(path.join('HOME', 'fleet.sock'))}.replace('HOME', require('node:path').dirname(process.env.STORE)), { force: true }); serve()`)
  const store = path.join(at.home, 'fleet.sqlite'), saved = file => { const db = new DatabaseSync(file); try { return db.prepare('SELECT b FROM a').all().map(row => row.b) } finally { db.close() } }
  const up = await at.start({ env: { STORE: store }, within: 400 }), pid = Number(fs.readFileSync(store + '.ran', 'utf8'))
  assert.equal(await up.stop(), true)
  assert.throws(() => process.kill(pid, 0), /ESRCH/)
  assert.deepEqual(at.said.filter(line => /ended/.test(line)), [`The Engine, process ${pid}, didn’t stop within 0.4 seconds, so it was ended.`])
  assert.deepEqual([saved(store), saved(at.keep.inCopy(at.keep.newest()))], [['saved'], ['saved']])
  await (await at.start({ env: { STORE: store }, within: 400 })).stop()
  assert.deepEqual(saved(store), ['saved', 'saved'])
})

// By name, as a new kind of file is easily left out: then no copy has it, and the next build refuses to open beside it.
test('each kind of file the app names with a version, or right in the crew’s folder, is known here', () => {
  const at = path.join(__dirname, '..'), known = fs.readFileSync(path.join(at, 'keeper.cjs'), 'utf8').replaceAll('\\', '').replace('(?:presses|merges)-v1', 'presses-v1.jsonl merges-v1')
  // A way of building, names inside a digest or a key, and what only a pilot build makes.
  const elsewhere = ['auto-v1', 'followup-v1', 'role-v1', 'review-withdrawal-v1.json', 'owner-role-v1-', 'owner-open-v1-', 'owner-message-v1-']
  const files = [at, ...['', 'claude', 'codex'].map(more => path.join(at, 'agents', more))].flatMap(dir => fs.readdirSync(dir).map(file => path.join(dir, file))).filter(file => file.endsWith('.cjs') && path.basename(file) !== 'keeper.cjs')
  // One made from parts, as `'claim-attempts-v1-' + ship`, is known by its first.
  const read = text => [/['`/]([a-z-]+-v\d+(?:\.jsonl?|-(?=['`$]))?)['`/$]/g, /join\(\s*hostDir\s*,\s*['"`]([^'"`$]+)/g].flatMap(names => [...text.matchAll(names)].map(([, name]) => name))
  assert.deepEqual(read("join(hostDir, 'folders.json'); path.join(hostDir,`drafts-v2`, 'one')"), ['drafts-v2', 'folders.json', 'drafts-v2'])
  const named = files.flatMap(file => read(fs.readFileSync(file, 'utf8')))
  assert.ok(named.includes('sitting-'))
  assert.ok(named.includes('presses-v1.jsonl'))
  assert.deepEqual([...new Set(named)].filter(name => !elsewhere.includes(name) && !known.includes(name)), [])
})

test('a file that couldn’t be read and was set aside is kept too', () => {
  const { strange } = keeper({ base: '/none', home: 'fixture', profile: 'test', ship: 'marlotte', copies: '/none/Copies' }), crew = 'fixture.crew-hosts/marlotte/'
  for (const file of ['first-mate-messages.own.json', 'first-mate-messages.own.unread-1798153669681.json', 'own-drafts-v1/drafts-unread-1798153669681.json']) assert.ok(!strange(crew + file), file)
  assert.ok(strange(crew + 'first-mate-messages.own.other.json'))
})
