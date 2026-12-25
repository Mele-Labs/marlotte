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
const { bringer, hold } = require('../bring-work.cjs')

const builds = process.env.INSTALLED_BUILDS
const engine = process.env.BRING_ENGINE ?? (builds && path.join(builds, JSON.parse(fs.readFileSync(path.join(builds, 'builds.json'))).builds[0].tag, 'Marlotte.app/Contents/MacOS/marlotte-fleetd'))
if (!engine) return test('bring-work: NOT RUN', { skip: 'needs INSTALLED_BUILDS or BRING_ENGINE' })

const name = 'bring' + process.pid, dir = `/private/tmp/d21-${name}`, trial = `/private/tmp/d21-crew-${name}-live`, app = path.join(dir, 'Marlotte.app'), moved = path.join(dir, 'Marlotte Trial', name, 'moved')
const ASAR = path.join(trial, 'real/Marlotte Development.app/Contents/Resources/app.asar')
// What a trial's app was packed from. In a test its folder is not the one that a real trial has, which this names.
const PACKED = path.join(trial, 'real/src/package.json'), packed = home => JSON.stringify({ buildPlan: { journal: { home } } }), HOME = path.join(dir, '.marlotte-trial/d21-crew-' + name, 'fixture')
// Every one that desktop/profile.cjs keeps apart, and each as it is set aside (keeper-records.cjs holds the list).
const SETTINGS = ['choices', 'sections', 'blocks', 'away', 'sidebar', 'attention', 'beside'].flatMap(file => [file, file + '-unread-1798153669681'])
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
  put(template, { 'setup.json': '{"done":true}', 'crew.json': '{"sitting":"sitting-abc123"}', lock: '', [HOSTS + '/desktop-roots-v2']: 'which folders these are', [HOSTS + '/own-project.json']: '{"project":"/here"}', [HOSTS + '/presses-v1.jsonl']: '["told"]\n', [HOSTS + '/own-drafts-v1/drafts.json']: '{"first-mate":{"text":"","since":"2026-12-24T10:00:00.000Z"},"at":1}', 'Profile/records/preferences/theme': 'light' })
  for (const at of ['sitting-abc123', 'claim-attempts-v1-marlotte', 'thread-posts-v1-marlotte']) fs.mkdirSync(path.join(template, HOSTS, at), { mode: 0o700 })
  await ran(trial)
  fs.mkdirSync(path.dirname(moved), { recursive: true })
  put(trial, {
    'real/Marlotte Development.app/Contents/Resources/app.asar': 'a build with trial-moved.cjs', 'real/src/package.json': packed(HOME), [HOSTS + '/presses-v1.jsonl']: '["told"]\n["key","proof"]\n', [HOSTS + '/merges-v1.jsonl']: '["on","voyage","main"]\n',
    ready: '', [`fixture/reports/1/picture.png`]: PICTURE, [HOSTS + '/desktop-roots-v2']: 'other folders', [HOSTS + '/own-project.json']: '{"project":"/the/project"}',
    [HOSTS + '/first-mate.own.json']: '{"version":1,"session":"a-session","folder":"/the/project/.claude/worktrees/x"}', [`${HOSTS}/page-drafts-v1/${PAGE}.json`]: '{"text":"not saved yet"}',
    [HOSTS + '/own-drafts-v1/drafts.json']: '{"first-mate":"not sent yet"}', [HOSTS + '/sitting-xyz789/pending.json']: '{"actions":[{"state":"waiting","input":"an answer"}]}',
    ...Object.fromEntries(SETTINGS.map(file => ['test/records/' + file, 'his ' + file])), 'test/records/preferences/theme': 'dark',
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
  for (const file of SETTINGS) assert.equal(now.files['Profile/records/' + file], 'his ' + file)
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
  refused(paged, /already has something of yours\.\n.*a Page/)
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

const refuses = (base, says, args = []) => {
  const before = state(base), told = fs.existsSync(moved), out = run(base, args)
  assert.equal(out.status, 1, out.stdout)
  assert.match(out.stderr, says)
  assert.deepEqual(state(base), before)
  assert.ok(!fs.existsSync(path.join(base, 'bringing')))
  assert.equal(fs.existsSync(moved), told)
}
const lock = path.join(path.dirname(moved), 'lock'), { O_RDWR, O_CREAT } = fs.constants
const held = async (at, during) => {
  const child = spawn(engine, [], { env: { HOME: at, PATH: '/usr/bin:/bin', MARLOTTE_FLEET_HOME: path.join(at, 'fixture') }, stdio: 'ignore' }), over = new Promise(go => child.once('exit', go))
  for (let i = 0; i < 300 && !fs.existsSync(path.join(at, 'fixture/fleet.sock')); i++) await new Promise(go => setTimeout(go, 100))
  try { during() } finally { child.kill('SIGTERM'); await over }
}
const locked = (file, during) => { const fd = hold(file, O_RDWR | O_CREAT); assert.ok(fd); try { during() } finally { fs.closeSync(fd) } }
// Both ends of a copy: SQL that adds a Page to a made-up trial and takes it out, as its own triggers won't.
const TRIGGER = `CREATE TRIGGER page_version_never_goes BEFORE DELETE ON page_version BEGIN SELECT RAISE(ABORT, 'Page revisions are append-only.'); END`
const without = page => sql(trial, 'DROP TRIGGER page_version_never_goes', `DELETE FROM page_version WHERE page = '${page}'`, TRIGGER)
const page = (at, name) => sql(at, `INSERT INTO page_version VALUES ('marlotte','${name}',1,'{"title":"${name}"}','person:owner',9)`)

test('while either one is open, or only its lock is held, nothing is changed in either direction, and it says which one to quit', async () => {
  const base = fresh()
  const both = args => async () => {
    await held(trial, () => refuses(base, /Quit the trial Marlotte/, args))
    locked(lock, () => refuses(base, /Quit the trial Marlotte/, args))
    await held(base, () => refuses(base, /Quit the installed Marlotte/, args))
    locked(path.join(base, 'lock'), () => refuses(base, /Quit the installed Marlotte/, args))
  }
  fs.rmSync(moved, { force: true })
  await both([])()
  well(run(base))
  await both(['--back'])()
  well(run(base, ['--back']))
  await both(['--back'])()
  // `try-marlotte stop` ends whatever has the number that is noted there for an open window.
  assert.match(fs.readFileSync(lock, 'utf8'), /^bring \d+$/)
})

test('only what the app writes by itself as it opens is not the owner’s: a press is, and a line of a kind nobody here knows', () => {
  for (const line of ['["key","proof"]', '["go","a","b"]', '["something-new"]', 'not a line']) {
    const base = fresh()
    fs.appendFileSync(path.join(base, HOSTS, 'presses-v1.jsonl'), line + '\n')
    refuses(base, /answers you gave/)
  }
})

test('a trial that can’t say that the work has moved is to be updated first', t => {
  const base = fresh(), was = fs.readFileSync(ASAR)
  t.after(() => fs.writeFileSync(ASAR, was))
  fs.writeFileSync(ASAR, 'an older build')
  refuses(base, /Update the trial first[^]*scripts\/try-marlotte prepare --name bring/)
  fs.writeFileSync(ASAR, was)
  well(run(base))
  well(run(base, ['--back']))
  fs.writeFileSync(ASAR, 'an older build')
  refuses(base, /Update the trial first/, ['--back'])
})

test('a trial whose app would look for the mark elsewhere, or can’t say where, is refused before anything moves, in both directions', t => {
  const base = fresh(), elsewhere = path.join(dir, '.marlotte-trial/d21-crew-other/fixture')
  fs.rmSync(moved, { force: true })
  t.after(() => { fs.rmSync(PACKED, { recursive: true, force: true }); fs.writeFileSync(PACKED, packed(HOME)) })
  const all = args => {
    for (const [now, says] of [
      [() => fs.writeFileSync(PACKED, packed(elsewhere)), /Its app looks for that in .*Marlotte Trial\/other\/moved, and it would be written in .*\/moved\.\nNothing was changed/],
      [() => fs.writeFileSync(PACKED, packed(path.join(trial, 'fixture'))), /looks for that nowhere, as it was made for .*-live\/fixture/],
      [() => fs.writeFileSync(PACKED, '{"buildPlan":{}}'), /package\.json can’t be read: it doesn’t name the folder/],
      [() => fs.writeFileSync(PACKED, '{"buildPlan"'), /package\.json can’t be read: .*JSON/],
      [() => fs.chmodSync(PACKED, 0), /package\.json can’t be read: EACCES/],
      [() => fs.rmSync(PACKED), /package\.json can’t be read: ENOENT[^]*scripts\/try-marlotte prepare --name bring/],
    ]) { now(); refuses(base, says, args) }
    fs.writeFileSync(PACKED, packed(HOME))
  }
  all([])
  // The one that matches is told, in the file that its app looks for.
  well(run(base))
  assert.equal(require('../trial-moved.cjs')(HOME), true)
  well(run(base, ['--back']))
  all(['--back'])
  well(run(base, ['--back']))
  well(run(base, ['--back']))
})

test('cut off before the trial was told, nothing has changed, whatever is written in the trial after that', () => {
  const base = fresh(), before = state(base), at = spec(base)
  fs.rmSync(moved, { force: true })
  assert.equal(run(base, [], { BRING_STOP: '4' }).signal, 'SIGKILL')
  assert.match(fs.readFileSync(path.join(base, 'bringing'), 'utf8'), /"copy"/)
  assert.ok(!fs.existsSync(moved))
  assert.equal(bringer(at, keeper(at)).finish(), false)
  assert.deepEqual(state(base), before)
  assert.ok(!fs.existsSync(moved))
})

test('cut off once the trial was told, the next open waits for the trial to be closed, says so, and then goes on', () => {
  for (const stop of ['5', '6', '9']) {
    const base = fresh(), at = spec(base)
    fs.rmSync(moved, { force: true })
    assert.equal(run(base, [], { BRING_STOP: stop }).signal, 'SIGKILL')
    assert.ok(fs.existsSync(moved))
    // Half of a copy that the kill left is taken away meanwhile.
    const all = () => every(base).filter(([file]) => !file.endsWith('/lock') && !file.includes('/.partial-')), cut = all()
    locked(lock, () => {
      assert.throws(() => bringer(at, keeper(at)).finish(), /Quit the trial Marlotte, then open this one again/)
      assert.match(run(base).stderr, /Quit the trial Marlotte/)
    })
    assert.deepEqual(all(), cut)
    assert.equal(bringer(at, keeper(at)).finish(), true)
    came(base)
    assert.ok(fs.existsSync(moved))
  }
})

test('cut off, and something is here by then that is in no copy: it doesn’t go on, and says where the work is', () => {
  for (const back of [false, true]) {
    const base = fresh(), at = spec(base), told = []
    fs.rmSync(moved, { force: true })
    if (back) well(run(base))
    assert.equal(run(base, back ? ['--back'] : [], { BRING_STOP: back ? '4' : '5' }).signal, 'SIGKILL')
    fs.writeFileSync(path.join(base, HOSTS, 'late.txt'), 'late', { mode: 0o600 })
    assert.equal(bringer(at, keeper(at)).finish(one => told.push(one)), false)
    assert.deepEqual(told.map(one => one.title), [back ? 'Your work is still in this Marlotte' : 'Your work is still in the trial Marlotte'])
    assert.match(told[0].message, /Files: late\.txt$/)
    // By the command it says the same, and doesn't go on to move it again at once.
    const other = fresh(), args = back ? ['--back'] : []
    fs.rmSync(moved, { force: true })
    if (back) well(run(other))
    run(other, args, { BRING_STOP: back ? '4' : '5' })
    fs.writeFileSync(path.join(other, HOSTS, 'late.txt'), 'late', { mode: 0o600 })
    const was = state(other), out = run(other, args)
    assert.deepEqual([out.status, out.stdout, state(other)], [1, '', was])
    assert.ok(out.stderr.startsWith(told[0].title + '\n'))
    // The trial can be used again only if it has the work.
    assert.equal(fs.existsSync(moved), back)
    fs.rmSync(moved, { force: true })
  }
})

test('what was written since on the side that would be left out is named, with where it is and the way to it', t => {
  const base = fresh()
  fs.rmSync(moved, { force: true })
  well(run(base))
  page(base, 'new-here')
  sql(base, `INSERT INTO reports (created_at, note) VALUES (2, 'New')`,
    `INSERT INTO voyage_entries (id, voyage, kind, level, trust, caller_kind, caller_id, occurred_at, recorded_at, refs, body, key, call) VALUES ('en_2','reminders','goal','recorded','owner','person','owner',2,2,'[]','{}','k2','c2')`)
  const wrote = state(base)
  well(run(base, ['--back']))
  refuses(base, /before you went back\.\nThat was (?=[^.]*a Page)(?=[^.]*a note)(?=[^.]*a Voyage)[^.]*\. It is kept in .*copy-\d+.*\n.*scripts\/bring-work --back\n.*--anyway/)
  // As it says.
  well(run(base, ['--back']))
  assert.deepEqual(state(base), wrote)
  well(run(base, ['--back']))
  page(trial, 'new-there')
  t.after(() => without('new-there'))
  refuses(base, /in the trial since you went back[^]*a Page[^]*scripts\/bring-work\n[^]*--back --anyway/, ['--back'])
  assert.match(well(run(base, ['--back', '--anyway'])), /\nLeft out: a Page, you wrote in the trial since you went back to it\. It is still in the trial, in .*-live\.\n$/)
  assert.deepEqual(state(base), wrote)
  well(run(base, ['--back']))
  assert.match(well(run(base, ['--anyway'])), /\nLeft out: (?=.*a Page)(?=.*a note)(?=.*a Voyage).* you wrote in this Marlotte before you went back\. It is in .*copy-\d+.*\n$/)
  const db = new DatabaseSync(path.join(base, 'fixture/fleet.sqlite'), { readOnly: true })
  try { assert.deepEqual(db.prepare('SELECT page FROM page_version ORDER BY page').all().map(row => row.page), [PAGE, 'new-there', 'other']) } finally { db.close() }
})

test('a file that nobody here knows comes back too, and one that can’t be copied stops it before anything is emptied', () => {
  const base = fresh(), odd = path.join(base, HOSTS, 'new-v1/words.bin')
  well(run(base))
  fs.mkdirSync(path.dirname(odd)); fs.writeFileSync(odd, 'nobody knows', { mode: 0o600 })
  fs.chmodSync(odd, 0)
  const was = every(path.join(base, HOSTS, 'own-drafts-v1')), stopped = run(base, ['--back'])
  assert.notEqual(stopped.status, 0)
  assert.match(stopped.stderr + stopped.stdout, /can’t be copied[^]*nothing was changed[^]*words\.bin/)
  assert.deepEqual(every(path.join(base, HOSTS, 'own-drafts-v1')), was)
  fs.chmodSync(odd, 0o600)
  well(run(base, ['--back']))
  assert.ok(!fs.existsSync(odd))
  well(run(base, ['--back']))
  assert.equal(fs.readFileSync(odd, 'utf8'), 'nobody knows')
})

test('what is in no copy as it is about to be emptied stops it, with nothing changed', () => {
  const picture = 'fixture/reports/9/picture.png', cases = {
    'fixture/new-by-a-later-engine/words.txt': () => {}, [HOSTS + '/new-v1/late.txt']: () => {},
    [picture]: base => sql(base, `INSERT INTO reports (number, created_at, note, attached) VALUES (9, 1, 'A note', 'picture')`, `INSERT INTO attachments (report, kind, media_type, bytes, path) VALUES (9,'picture','image/png',99,'reports/9/picture.png')`),
  }
  const theirs = at => keeper({ ...spec(at), profile: 'test', copies: path.join(at, 'none') }), names = { home: 'fixture', profile: 'test' }
  for (const [file, more] of Object.entries(cases)) for (const at of ['held', 'copied', 'agreed']) {
    const base = fresh()
    well(run(base))
    more(base)
    const keep = keeper(spec(base)), copies = keep.all()
    let was
    const work = bringer(spec(base), keep, step => { if (step === at) { put(base, { [file]: 'only here' }); was = state(base) } })
    assert.throws(() => work.back({ theirs, names, upgrade() {} }), error => /in no copy/.test(error.message) && error.detail.includes(file), file + ' ' + at)
    assert.deepEqual(state(base), was)
    assert.ok(!fs.existsSync(path.join(base, 'bringing')))
    assert.deepEqual(keep.all().slice(0, copies.length), copies)
    assert.equal(work.halfway(), false)
  }
})

// As desktop/tests/installed.cjs has the real app leave it: the same box with another time, in another order.
test('a Marlotte that was only opened after bringing and going back says nothing of words, and one letter more does', () => {
  const base = fresh(), file = path.join(base, HOSTS, 'own-drafts-v1/drafts.json'), its = path.join(trial, HOSTS, 'own-drafts-v1/drafts.json'), was = fs.readFileSync(its)
  const mate = { text: 'Half a sentence', since: '2026-12-25T06:29:22.087Z', sent: [], carried: [{ key: 've_1:ve_2', press: PAGE, message: PAGE }] }, put = (to, at, box) => fs.writeFileSync(to, JSON.stringify({ at, 'first-mate': box }), { mode: 0o600 })
  put(its, 1, mate)
  try {
    fs.rmSync(moved, { force: true })
    well(run(base))
    put(file, 2, Object.fromEntries(Object.entries(mate).reverse()))
    fs.writeFileSync(path.join(base, HOSTS, 'sitting-abc123/pending.json'), '{"version":1,"actions":[]}', { mode: 0o600 })
    well(run(base, ['--back']))
    well(run(base))
    put(file, 3, { ...mate, text: 'Half a sentence.' })
    well(run(base, ['--back']))
    refuses(base, /before you went back\.\nThat was words that aren’t sent or saved yet \(own-drafts-v1\)/)
  } finally { fs.writeFileSync(its, was) }
})

test('answers that were sent are not called unsent, and one in any other state is', () => {
  for (const states of [['recorded', 'stale'], ['recorded', 'waiting'], ['stale', 'a state from later'], ['recorded', undefined]]) {
    const base = fresh()
    fs.rmSync(moved, { force: true })
    well(run(base))
    fs.writeFileSync(path.join(base, HOSTS, 'sitting-abc123/pending.json'), JSON.stringify({ actions: states.map(state => ({ state, input: 'an answer' })) }), { mode: 0o600 })
    well(run(base, ['--back']))
    if (states[1] === 'stale') well(run(base))
    else refuses(base, /before you went back\.\nThat was words that aren’t sent or saved yet \(sitting-abc123\)/)
  }
})

test('with the copy of what was brought gone, it can’t tell what was written since, so it says so and stops, in both directions', () => {
  const base = fresh(), copies = path.join(base, 'Copies')
  fs.rmSync(moved, { force: true })
  well(run(base))
  const [brought] = fs.readdirSync(copies).filter(copy => fs.existsSync(path.join(copies, copy, 'brought')))
  well(run(base, ['--back']))
  fs.rmSync(path.join(copies, brought), { recursive: true })
  refuses(base, /can’t tell whether you wrote something in the trial since[^]*copy-[^]*it stays in the trial, in .*-live\.\n/, ['--back'])
  refuses(base, /can’t tell whether you wrote something in it before you went back[^]*it is in .*copy-[^]*--back --anyway\n/)
  assert.match(well(run(base, ['--back', '--anyway'])), /\nLeft out: anything you wrote in the trial/)
  came(base)
})

test('the trial’s app looks for the mark itself, whatever opened it, and no other Marlotte does', () => {
  const looks = require('../trial-moved.cjs'), home = path.join(dir, '.marlotte-trial/d21-crew-looks/fixture'), mark = path.join(dir, 'Marlotte Trial/looks/moved')
  assert.equal(process.env.MARLOTTE_MOVED, undefined)
  assert.equal(looks(home), false)
  assert.equal(looks.at(home), mark)
  put(path.dirname(mark), { moved: '' })
  assert.equal(looks(home), true)
  for (const other of ['.marlotte-trial/d21-crew-other/fixture', 'Library/Application Support/Marlotte Desktop/Fleet', 'd21-crew-looks/fixture']) assert.equal(looks(path.join(dir, other)), false)
  // The runtime asks it, by the Engine's home, and it is in every packed app.
  assert.match(fs.readFileSync(path.join(__dirname, '../crew-runtime.cjs'), 'utf8'), /moved: require\('\.\/trial-moved\.cjs'\)\(journal\.home\)/)
})

test('a full disk says so, and that nothing was changed only when that is so', () => {
  const base = fresh(), before = state(base), copies = fs.readdirSync(path.join(base, 'fixture'))
  fs.rmSync(moved, { force: true })
  for (const full of ['0', '2', '4']) {
    const out = run(base, [], { BRING_FULL: full })
    assert.equal(out.status, 1)
    assert.equal(out.stderr.trim(), 'There isn’t enough space on this Mac.\nNothing was changed.')
    assert.deepEqual(state(base), before)
    assert.ok(!fs.existsSync(moved) && !fs.existsSync(path.join(base, 'bringing')))
  }
  assert.ok(copies.length)
  assert.match(run(base, [], { BRING_FULL: '9' }).stderr, /isn’t enough space on this Mac\.\nIt was cut off halfway, and nothing is lost/)
  well(run(base))
  came(base)
})

test('a draft that is a link to a file that isn’t there is named', t => {
  const base = fresh(), draft = path.join(trial, HOSTS, 'page-drafts-v1/99999999-2222-4333-8444-555555555555.json')
  t.after(() => fs.rmSync(draft))
  fs.symlinkSync('/nowhere/at/all', draft)
  refuses(base, /link to a file that isn’t there[^]*99999999-2222/)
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
    // The trial never looks usable once anything here has changed, or it could be written in and not come along.
    if (!back && JSON.stringify(fs.existsSync(path.join(base, 'fixture/fleet.sqlite')) ? state(base) : 0) !== JSON.stringify(before)) assert.ok(fs.existsSync(moved))
    // As the app does as it opens, or by the command again.
    const at = spec(base)
    const byCommand = n % 2 && bringer(at, keeper(at)).halfway()
    if (byCommand) assert.match(well(run(base, back ? ['--back'] : [])), /was cut off, and is done now/)
    const ended = byCommand || bringer(at, keeper(at)).finish(), now = state(base)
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
