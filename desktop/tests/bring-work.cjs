'use strict'
// scripts/bring-work, on made-up homes in throwaway folders, with the app's own Engine, stopped dead at each of its steps.
//
//     INSTALLED_BUILDS=<folder> node --test desktop/tests/bring-work.cjs     with the builds of installed-build.cjs
//     BRING_ENGINE=<marlotte-fleetd> node --test desktop/tests/bring-work.cjs
//
// Without either nothing here runs, and it says so.
const assert = require('node:assert/strict')
const fs = require('node:fs'), path = require('node:path'), os = require('node:os')
const { test } = require('node:test')
const { spawn, spawnSync, execFileSync } = require('node:child_process')
const { createHash } = require('node:crypto')
const { DatabaseSync } = require('node:sqlite')
const { keeper } = require('../keeper.cjs')
const { bringer } = require('../bring-work.cjs')

const builds = process.env.INSTALLED_BUILDS
const engine = process.env.BRING_ENGINE ?? (builds && path.join(builds, JSON.parse(fs.readFileSync(path.join(builds, 'builds.json'))).builds[0].tag, 'Marlotte.app/Contents/MacOS/marlotte-fleetd'))
if (!engine) return test('bring-work: NOT RUN', { skip: 'needs INSTALLED_BUILDS or BRING_ENGINE' })

const name = 'bring' + process.pid, dir = `/private/tmp/d21-${name}`, trial = `/private/tmp/d21-crew-${name}-live`, app = path.join(dir, 'Marlotte.app'), moved = path.join(dir, 'Marlotte Trial', name, 'moved')
const HOSTS = 'fixture.crew-hosts/marlotte', PAGE = '11111111-2222-4333-8444-555555555555', PICTURE = Buffer.from('a picture')
const put = (at, files) => { for (const [file, bytes] of Object.entries(files)) { fs.mkdirSync(path.dirname(path.join(at, file)), { recursive: true, mode: 0o700 }); fs.writeFileSync(path.join(at, file), bytes, { mode: 0o600 }) } }
const sql = (at, ...lines) => { const db = new DatabaseSync(path.join(at, 'fixture/fleet.sqlite')); try { for (const line of lines) db.exec(line) } finally { db.close() } }
/** An Engine's home that has run once, as a first open leaves it. */
async function ran(at) {
  fs.mkdirSync(path.join(at, 'fixture'), { recursive: true, mode: 0o700 })
  const child = spawn(engine, [], { env: { HOME: at, PATH: '/usr/bin:/bin', MARLOTTE_FLEET_HOME: path.join(at, 'fixture') }, stdio: 'ignore' }), over = new Promise(go => child.once('exit', go))
  for (let i = 0; i < 300 && !fs.existsSync(path.join(at, 'fixture/fleet.sock')); i++) await new Promise(go => setTimeout(go, 100))
  child.kill('SIGTERM')
  await over
}
const run = (base, args = [], env = {}) => spawnSync(process.execPath, [path.join(__dirname, '../../scripts/bring-work'), '--into', base, '--app', app, '--name', name, ...args], { encoding: 'utf8', env: { PATH: '/usr/bin:/bin', HOME: dir, ...env } })
const well = ran => { assert.equal(ran.status, 0, ran.stdout + ran.stderr); return ran.stdout }
const spec = base => ({ base, home: 'fixture', profile: 'Profile', ship: 'marlotte', copies: path.join(base, 'Copies') })
/** All that is a person's in the installed one: the store, and each file beside it with who can open it. */
function state(base) {
  const keep = keeper(spec(base)), store = path.join(base, 'fixture/fleet.sqlite'), pending = path.join(base, HOSTS, 'sitting-abc123/pending.json')
  const files = { ...keep.words(base), ...keep.attached(store, [base]) }
  for (const file of Object.keys(files)) assert.equal(fs.statSync(path.join(base, file)).mode & 0o7077, 0, file)
  return { store: keep.recorded(store), pending: fs.existsSync(pending) ? fs.readFileSync(pending, 'utf8') : undefined, files: Object.fromEntries(Object.entries(files).sort().map(([file, bytes]) => [file, bytes.toString()])) }
}
const every = at => fs.readdirSync(at, { recursive: true, withFileTypes: true }).filter(entry => entry.isFile()).map(entry => { const file = path.join(entry.parentPath, entry.name), st = fs.statSync(file); return [file, st.mtimeMs, st.ino, createHash('sha256').update(fs.readFileSync(file)).digest('hex')] }).sort()
let count = 0
/** A fresh installed one, as the first open leaves it. */
function fresh() {
  const base = `${dir}-into-${++count}`
  execFileSync('/bin/cp', ['-Rcp', path.join(dir, 'template'), base])
  return base
}

test.before(async () => {
  fs.mkdirSync(path.join(app, 'Contents/MacOS'), { recursive: true })
  fs.copyFileSync(engine, path.join(app, 'Contents/MacOS/marlotte-fleetd'), fs.constants.COPYFILE_FICLONE)
  const template = path.join(dir, 'template')
  fs.mkdirSync(template, { mode: 0o700 })
  await ran(template)
  put(template, { 'setup.json': '{"done":true}', 'crew.json': '{"sitting":"sitting-abc123"}', lock: '', [HOSTS + '/desktop-roots-v2']: 'which folders these are', [HOSTS + '/own-project.json']: '{"project":"/here"}', 'Profile/records/preferences/theme': 'light' })
  for (const at of ['sitting-abc123', 'claim-attempts-v1-marlotte', 'thread-posts-v1-marlotte']) fs.mkdirSync(path.join(template, HOSTS, at), { mode: 0o700 })
  await ran(trial)
  fs.mkdirSync(path.dirname(moved), { recursive: true })
  put(trial, {
    ready: '', [`fixture/reports/1/picture.png`]: PICTURE, [HOSTS + '/desktop-roots-v2']: 'other folders', [HOSTS + '/own-project.json']: '{"project":"/the/project"}',
    [HOSTS + '/first-mate.own.json']: '{"version":1,"session":"a-session","folder":"/the/project/.claude/worktrees/x"}', [`${HOSTS}/page-drafts-v1/${PAGE}.json`]: '{"text":"not saved yet"}',
    [HOSTS + '/own-drafts-v1/drafts.json']: '{"first-mate":"not sent yet"}', [HOSTS + '/sitting-xyz789/pending.json']: '{"actions":[{"state":"waiting","input":"an answer"}]}',
    'test/records/sections': 'open', 'test/records/preferences/theme': 'dark',
  })
  sql(trial, `INSERT INTO page_version VALUES ('marlotte','${PAGE}',1,'{"title":"Plan","links":["marlotte:page/other"]}','person:owner',1)`,
    `INSERT INTO page_version VALUES ('marlotte','other',1,'{"title":"Other"}','person:owner',2)`,
    `INSERT INTO reports (number, created_at, note, attached) VALUES (1, 1, 'A note', 'picture')`, `INSERT INTO attachments (report, kind, media_type, bytes, path) VALUES (1,'picture','image/png',${PICTURE.length},'reports/1/picture.png')`,
    `INSERT INTO voyage_entries (id, voyage, kind, level, trust, caller_kind, caller_id, occurred_at, recorded_at, refs, body, key, call) VALUES ('en_1','reminders','goal','recorded','owner','person','owner',1,1,'[]','{}','k','c')`)
})
test.after(() => { for (const at of fs.readdirSync('/private/tmp')) if (at === `d21-${name}` || at.startsWith(`d21-${name}-into-`) || at === `d21-crew-${name}-live`) fs.rmSync(path.join('/private/tmp', at), { recursive: true, force: true }) })

/** What is in the installed one once everything came. */
function came(base) {
  const now = state(base), there = file => now.files[HOSTS + '/' + file]
  const db = new DatabaseSync(path.join(base, 'fixture/fleet.sqlite'), { readOnly: true })
  try {
    assert.deepEqual(db.prepare('SELECT page FROM page_version ORDER BY page').all().map(row => row.page), [PAGE, 'other'])
    assert.equal(db.prepare('SELECT voyage FROM voyage_entries').get().voyage, 'reminders')
  } finally { db.close() }
  assert.equal(now.files['fixture/reports/1/picture.png'], PICTURE.toString())
  assert.match(there('own-project.json'), /the\/project/)
  assert.match(there('first-mate.own.json'), /a-session/)
  assert.match(there(`page-drafts-v1/${PAGE}.json`), /not saved yet/)
  assert.match(there('own-drafts-v1/drafts.json'), /not sent yet/)
  assert.match(now.pending, /an answer/)
  assert.equal(now.files['Profile/records/preferences/theme'], 'dark')
  assert.equal(now.files['Profile/records/sections'], 'open')
  assert.equal(fs.readFileSync(path.join(base, HOSTS, 'desktop-roots-v2'), 'utf8'), 'which folders these are')
  assert.ok(!fs.existsSync(path.join(base, 'bringing')) && !fs.existsSync(path.join(base, 'fixture/private')))
  return now
}

test('all of it comes, the trial keeps every byte and is told, and going back and forth is one command', () => {
  const base = fresh(), before = state(base), was = every(trial), folders = [HOSTS, 'fixture', HOSTS + '/sitting-abc123'].map(at => fs.statSync(path.join(base, at)).ino)
  well(run(base))
  const brought = came(base)
  assert.deepEqual(every(trial), was)
  assert.ok(fs.existsSync(moved))
  assert.deepEqual([HOSTS, 'fixture', HOSTS + '/sitting-abc123'].map(at => fs.statSync(path.join(base, at)).ino), folders)
  well(run(base, ['--back']))
  assert.deepEqual(state(base), before)
  assert.ok(!fs.existsSync(moved))
  well(run(base, ['--back']))
  assert.deepEqual(state(base), brought)
  assert.ok(fs.existsSync(moved))
  // What the app writes after that is kept by going back too.
  sql(base, `INSERT INTO page_version VALUES ('marlotte','later',1,'{"title":"Later"}','person:owner',3)`)
  const later = state(base)
  well(run(base, ['--back']))
  assert.deepEqual(state(base), before)
  well(run(base, ['--back']))
  assert.deepEqual(state(base), later)
})

test('a new Engine starts on what came, and nothing is lost', async () => {
  const base = fresh()
  well(run(base))
  await ran(base)
  const keep = keeper(spec(base))
  assert.equal(keep.trouble(path.join(base, 'fixture/fleet.sqlite'), keep.newest()), undefined)
})

test('it changes nothing when something of the owner’s is there, or something is wrong with the other one', t => {
  const refused = (base, says, args) => { const before = state(base), out = run(base, args); assert.equal(out.status, 1, out.stdout); assert.match(out.stderr, says); assert.deepEqual(state(base), before); assert.ok(!fs.existsSync(path.join(base, 'bringing'))) }
  const paged = fresh(), typed = fresh(), talked = fresh(), damaged = fresh()
  sql(paged, `INSERT INTO page_version VALUES ('marlotte','mine',1,'{}','person:owner',1)`)
  refused(paged, /already has something of yours\n.*a Page/)
  put(typed, { [HOSTS + '/own-drafts-v1/drafts.json']: '{"first-mate":"half a sentence"}' })
  refused(typed, /aren’t sent or saved yet/)
  put(talked, { [HOSTS + '/first-mate.own.json']: '{"session":"s"}' })
  refused(talked, /a conversation/)
  refused(fresh(), /nothing to undo/, ['--back'])
  const odd = path.join(trial, HOSTS, 'something-new.json'), picture = path.join(trial, 'fixture/reports/1/picture.png')
  t.after(() => { fs.rmSync(odd, { force: true }); fs.writeFileSync(picture, PICTURE) })
  fs.writeFileSync(odd, '')
  refused(damaged, /something-new/)
  fs.rmSync(odd)
  fs.rmSync(picture)
  refused(damaged, /picture\.png/)
  fs.writeFileSync(picture, PICTURE)
  const unset = fresh()
  fs.rmSync(path.join(unset, 'setup.json'))
  refused(unset, /Open the installed Marlotte once/)
})

test('while either one is open, it changes nothing', async () => {
  const base = fresh()
  for (const at of [trial, base]) {
    const child = spawn(engine, [], { env: { HOME: at, PATH: '/usr/bin:/bin', MARLOTTE_FLEET_HOME: path.join(at, 'fixture') }, stdio: 'ignore' }), over = new Promise(go => child.once('exit', go))
    for (let i = 0; i < 300 && !fs.existsSync(path.join(at, 'fixture/fleet.sock')); i++) await new Promise(go => setTimeout(go, 100))
    const out = run(base)
    child.kill('SIGTERM')
    await over
    assert.equal(out.status, 1)
    assert.match(out.stderr, at === trial ? /Quit the other Marlotte/ : /Quit the installed Marlotte/)
  }
})

for (const back of [false, true]) test(`killed at any step of ${back ? 'going back' : 'bringing'}, it is all there or as it was, once the app opens or it is run again`, t => {
  let n = 0, whole = 0
  for (; ; n++) {
    const base = fresh()
    fs.rmSync(moved, { force: true })
    if (back) well(run(base))
    const before = state(base), told = fs.existsSync(moved), out = run(base, back ? ['--back'] : [], { BRING_STOP: String(n) })
    if (out.status === 0) break
    assert.equal(out.signal, 'SIGKILL', out.stderr)
    // As the app does as it opens.
    const at = spec(base)
    const ended = bringer(at, keeper(at)).finish(), now = state(base)
    assert.ok(!fs.existsSync(path.join(base, 'bringing')))
    if (ended) { whole++; back ? assert.notDeepEqual(now, before) : came(base); assert.equal(fs.existsSync(moved), !told) }
    // Either nothing had begun, or all of it was in place already.
    else if (back ? JSON.stringify(now) === JSON.stringify(before) : now.store === before.store) { assert.deepEqual(now, before); assert.equal(fs.existsSync(moved), told); well(run(base, back ? ['--back'] : [])); assert.notDeepEqual(state(base), before); if (!back) came(base) }
    else assert.equal(fs.existsSync(moved), !told)
    fs.rmSync(base, { recursive: true })
  }
  t.diagnostic(`${n} steps, ${whole} ended by the next open`)
  assert.ok(n > 15 && whole > 10)
})
