'use strict'
// A file in the app's folder that desktop/keeper.cjs doesn't list may be the owner's: each copy has it, or says why not.
const assert = require('node:assert/strict')
const { test } = require('node:test'), { last } = require('./fixtures/known.cjs'), { spawnSync, fork } = require('node:child_process')
const fs = require('node:fs'), path = require('node:path'), { DatabaseSync } = require('node:sqlite')
const { keeper } = require('../keeper.cjs'), { bringer } = require('../bring-work.cjs'), { extras, putBack } = require('../keeper-others.cjs')
const HOSTS = 'fixture.crew-hosts/marlotte', KEY = 'stand-in-for-the-owners-key-0123'

// Every stand-in for the Engine ends with its test, also one that failed.
last(async () => {
  const left = () => spawnSync('/bin/ps', ['-axo', 'pid=,command='], { encoding: 'utf8' }).stdout.split('\n').filter(line => stood.some(engine => line.includes(engine)))
  for (let n = 0; n < 40 && left().length; n++) await new Promise(go => setTimeout(go, 50))
  const found = left()
  for (const line of found) try { process.kill(Number.parseInt(line), 'SIGKILL') } catch { /* it ended */ }
  assert.deepEqual(found, [])
})
const stood = []

function place(t, more) {
  const top = fs.realpathSync(fs.mkdtempSync('/private/tmp/d21-others-')), base = path.join(top, 'base')
  t.after(() => { spawnSync('/bin/chmod', ['-R', 'u+rwX', top]); fs.rmSync(top, { recursive: true, force: true }) })
  const put = (file, text) => { fs.mkdirSync(path.dirname(path.join(base, file)), { recursive: true, mode: 0o700 }); fs.writeFileSync(path.join(base, file), text) }
  put('fixture/private/owner.token', KEY + '\n')
  new DatabaseSync(path.join(base, 'fixture/fleet.sqlite')).close()
  const keep = keeper({ base, home: 'fixture', profile: 'test', ship: 'marlotte', copies: path.join(top, 'Copies'), ...more })
  return { top, base, put, keep, has: copy => Object.keys(keep.listed(copy)).map(file => path.relative(HOSTS, file)).sort() }
}

test('a file that nothing here knows is in the copy as it is, and named in its record', t => {
  const { put, keep, has } = place(t), odd = Buffer.from([0, 255, 10, 13])
  put(HOSTS + '/presses-v1.jsonl', '["told"]\n'); put(HOSTS + '/new-v1/deep/one.bin', odd); put('test/records/what', 'mine')
  const copy = keep.copyNow([])
  assert.deepEqual(has(copy), ['../../test/records/what', 'new-v1/deep/one.bin', 'presses-v1.jsonl'])
  assert.deepEqual(Object.keys(keep.record(copy).files), [HOSTS + '/new-v1/deep/one.bin', 'test/records/what'])
  assert.deepEqual(keep.record(copy).left, {})
  assert.ok(keep.listed(copy)[HOSTS + '/new-v1/deep/one.bin'].equals(odd))
  assert.ok(keep.good(copy))
  assert.equal(keep.copyNow([]), copy, 'nothing changed, so no other copy')
  put(HOSTS + '/new-v1/deep/one.bin', 'newer')
  assert.notEqual(keep.copyNow([]), copy)
})

test('no link is followed, nothing outside is read, no key is copied, and each is named with why', t => {
  const { top, base, put, keep, has } = place(t), at = file => path.join(base, HOSTS, file)
  put(HOSTS + '/fine.txt', 'fine'); put(HOSTS + '/crew.token', 'x'); put(HOSTS + '/notes.txt', `it is ${KEY}, in the middle`); put(HOSTS + '/shut.txt', 'shut')
  fs.mkdirSync(path.join(top, 'outside')); fs.writeFileSync(path.join(top, 'outside/his.txt'), 'elsewhere')
  fs.symlinkSync(path.join(top, 'outside'), at('folder')); fs.symlinkSync(path.join(top, 'outside/his.txt'), at('file')); fs.symlinkSync('nowhere', at('gone'))
  fs.chmodSync(at('shut.txt'), 0)
  const copy = keep.copyNow([]), { left } = keep.record(copy), why = name => left[path.join(HOSTS, name)]
  assert.deepEqual(has(copy), ['fine.txt'])
  for (const name of ['folder', 'file', 'gone']) assert.match(why(name), /link/, name)
  for (const name of ['crew.token', 'notes.txt']) assert.match(why(name), /holds a key/, name)
  assert.match(why('shut.txt'), /can’t be read: EACCES/)
  for (const file of fs.readdirSync(path.join(top, 'Copies'), { recursive: true, withFileTypes: true })) if (file.isFile()) assert.ok(!/elsewhere|stand-in-for/.test(fs.readFileSync(path.join(file.parentPath, file.name), 'latin1')), file.name)
})

test('the crew’s folder being a link itself, nothing in it is read', t => {
  const { top, base, keep, has } = place(t)
  fs.mkdirSync(path.join(top, 'outside')); fs.writeFileSync(path.join(top, 'outside/his.txt'), 'elsewhere')
  fs.mkdirSync(path.join(base, 'fixture.crew-hosts')); fs.symlinkSync(path.join(top, 'outside'), path.join(base, HOSTS))
  assert.deepEqual(has(keep.copyNow([])), [])
})

test('the owner is told of one that can’t be copied, once, and the rest is copied', async t => {
  const { top, base, put, keep, has } = place(t), told = [], said = []
  const engine = path.join(top, 'engine')
  stood.push(engine)
  fs.writeFileSync(engine, `#!${process.execPath}\nprocess.on('SIGTERM', () => process.exit(0)); setInterval(() => { if (process.ppid === 1) process.exit() }, 50); require('node:fs').rmSync(${JSON.stringify(path.join(base, 'fixture/fleet.sock'))}, { force: true }); require('node:http').createServer((q, s) => s.end('{}')).listen(${JSON.stringify(path.join(base, 'fixture/fleet.sock'))})\n`, { mode: 0o700 })
  put(HOSTS + '/fine.txt', 'fine'); put(HOSTS + '/api-key', 'mine'); put(HOSTS + '/shut.txt', 'shut'); fs.chmodSync(path.join(base, HOSTS, 'shut.txt'), 0)
  const up = await keep.supervise({ engine, env: {}, every: 50, say: line => said.push(line), tell: (...a) => told.push(a), gone() {}, by: 'this' })
  up.start()
  await new Promise(go => setTimeout(go, 300))
  assert.equal(await up.stop(), true)
  assert.equal(told.length, 1)
  assert.match(told[0].join(' '), /couldn’t back up a file .*Everything else is backed up.*api-key, which .*named like one.*shut\.txt, which can’t be read/s)
  assert.equal(said.filter(line => /In this copy as they are.*fine\.txt/s.test(line)).length, 1)
  assert.deepEqual(has(keep.newest()), ['fine.txt'])
  const again = await keep.supervise({ engine, env: {}, every: 50, say() {}, tell: (...a) => told.push(a), gone() {}, by: 'this' })
  again.start()
  assert.equal(await again.stop(), true)
  assert.equal(told.length, 1, 'nor again after a restart')
})

test('a trial’s copies go on without them', t => {
  const { put, keep, has } = place(t, { all: false })
  put(HOSTS + '/new.txt', 'new')
  assert.deepEqual(has(keep.copyNow([])), [])
})

const back = ({ top, base, keep }, copy) => putBack({ base, files: keep.listed(copy), aside: path.join(top, 'aside'), strange: keep.strange, write: keep.write })
const name = file => path.join(HOSTS, file), read = file => fs.readFileSync(file, 'utf8')

test('put back, one goes to its place, and beside a newer one both stay', t => {
  const at = place(t), { top, base, put, keep } = at
  for (const file of ['lost.txt', 'same.txt', 'newer.txt', 'presses-v1.jsonl']) put(name(file), 'old')
  const copy = keep.copyNow([])
  fs.rmSync(path.join(base, name('lost.txt'))); put(name('newer.txt'), 'newer'); put(name('presses-v1.jsonl'), 'newer')
  assert.deepEqual(back(at, copy), { both: [name('newer.txt')], stuck: [] })
  assert.deepEqual(['lost.txt', 'same.txt', 'newer.txt', 'presses-v1.jsonl'].map(file => read(path.join(base, name(file)))), ['old', 'old', 'newer', 'newer'])
  assert.equal(read(path.join(top, 'aside', name('newer.txt'))), 'old')
})

test('one that can’t be read, or whose folder is a file or a link now, doesn’t stop the rest', t => {
  const at = place(t), { top, base, put, keep } = at
  for (const file of ['shut.txt', 'folder/one.txt', 'link/two.txt', 'lost.txt', 'own-drafts-v1/drafts.json']) put(name(file), 'old')
  const copy = keep.copyNow([])
  put(name('shut.txt'), 'newer'); fs.chmodSync(path.join(base, name('shut.txt')), 0)
  for (const file of ['folder', 'link', 'lost.txt', 'own-drafts-v1']) fs.rmSync(path.join(base, name(file)), { recursive: true })
  put(name('folder'), 'a file now'); put(name('own-drafts-v1'), 'and this')
  fs.mkdirSync(path.join(top, 'outside')); fs.symlinkSync(path.join(top, 'outside'), path.join(base, name('link')))
  const { both, stuck } = back(at, copy)
  assert.deepEqual(both.sort(), ['folder/one.txt', 'link/two.txt', 'own-drafts-v1/drafts.json', 'shut.txt'].map(name))
  assert.deepEqual([stuck, fs.readdirSync(path.join(top, 'outside'))], [[], []])
  assert.deepEqual([path.join(top, 'aside', name('folder/one.txt')), path.join(base, name('lost.txt')), path.join(base, name('folder'))].map(read), ['old', 'old', 'a file now'])
})

test('one cut off while it is put back leaves nothing half in its place, and the next time it goes in', t => {
  const at = place(t), { base, put, keep } = at, one = path.join(base, name('own-drafts-v1/drafts.json'))
  put(name('own-drafts-v1/drafts.json'), 'the whole draft')
  const copy = keep.copyNow([])
  fs.rmSync(one)
  const { both } = back({ ...at, keep: { ...keep, write(file, bytes) { keep.write(file, bytes.subarray(0, 4)); throw Error('cut off') } } }, copy)
  assert.ok(!fs.existsSync(one) && !both.length)
  assert.deepEqual(back(at, copy), { both: [], stuck: [] })
  assert.equal(read(one), 'the whole draft')
})

test('a folder that can’t be opened and a path too long are named, and the copy is whole', t => {
  const { base, put, keep, has } = place(t)
  put(name('fine.txt'), 'fine'); put(name('shut/one.txt'), 'x'); fs.chmodSync(path.join(base, name('shut')), 0)
  let long = name('long')
  while (path.join(base, long).length < 900) long = path.join(long, 'd'.repeat(50))
  long = path.join(long, 'w'.repeat(975 - path.join(base, long).length))
  put(long, 'mine')
  const copy = keep.copyNow([]), { left } = keep.record(copy)
  assert.ok(keep.good(copy))
  assert.deepEqual(has(copy).slice(0, 1), ['fine.txt'])
  assert.match(left[name('shut')], /can’t be read: EACCES/)
  assert.ok(keep.listed(copy)[long] || /can’t be written: ENAMETOOLONG/.test(left[long]))
  assert.equal(keep.copyNow([]), copy, 'the same again makes no other copy')
})

test('with no room for one, the copy is whole and says so, and it goes in once there is', t => {
  const { top, keep } = place(t), copy = keep.copyNow([]), files = { 'a/one.txt': Buffer.from('one'), 'big.bin': Buffer.from('big') }
  let full = true
  const write = (file, bytes) => { if (full && /big|record/.test(file)) throw Object.assign(Error('no'), { code: 'ENOSPC' }); keep.write(file, bytes) }
  const more = extras({ copies: path.join(top, 'Copies'), write, sync: keep.sync })
  more.add(copy, files, {})
  assert.ok(keep.good(copy))
  assert.deepEqual(more.record(copy), { files: {}, left: { 'a/one.txt': 'the disk had no room for', 'big.bin': 'the disk had no room for' } })
  assert.ok(!more.has(copy, files, {}), 'it is tried again')
  full = false
  more.add(copy, files, {})
  assert.ok(more.has(copy, files, {}))
  assert.deepEqual(Object.keys(more.listed(copy)), Object.keys(files))
  assert.deepEqual(fs.readdirSync(path.join(top, 'Copies')), [copy])
})

test('one file over 5 MB, and all of them over 50, are named and not copied', t => {
  const { put, keep, has } = place(t)
  put(name('huge.bin'), Buffer.alloc(5 * 2 ** 20 + 1))
  for (let i = 10; i < 21; i++) put(name(`much-${i}.bin`), Buffer.alloc(5 * 2 ** 20, i))
  const copy = keep.copyNow([]), { left } = keep.record(copy)
  assert.equal(has(copy).length, 10)
  assert.match(left[name('huge.bin')], /larger than 5 MB/)
  assert.match(left[name('much-20.bin')], /50 MB/)
})

test('one that is new goes into the last copy, and one that changed or went makes another', t => {
  const { base, put, keep, has } = place(t)
  put(name('one.txt'), 'one')
  const first = keep.copyNow([])
  put(name('two.txt'), 'two')
  assert.equal(keep.copyNow([]), first)
  assert.deepEqual(has(first), ['one.txt', 'two.txt'])
  fs.rmSync(path.join(base, name('one.txt')))
  const second = keep.copyNow([])
  assert.deepEqual([has(first), has(second)], [['one.txt', 'two.txt'], ['two.txt']])
})

test('a copy stays good when a later build knows one of its files, and only names of keys are taken for keys', t => {
  const { put, keep, has } = place(t)
  for (const file of ['api-key', 'new/answers.key', 'notes_token', 'owner.token.bak', '.env', '.env.local', 'token.json', 'new-v1/pending', 'monkey.txt', 'keyboard']) put(name(file), 'words')
  const copy = keep.copyNow([])
  assert.deepEqual(has(copy), ['keyboard', 'monkey.txt', 'new-v1/pending'])
  assert.equal(Object.keys(keep.record(copy).left).length, 7)
  // As a build would leave it that didn't know this kind yet.
  put(name('presses-v1.jsonl'), 'told')
  const at = keep.inCopy(copy, 'others'), record = JSON.parse(read(path.join(at, 'record.json')))
  keep.write(path.join(at, 'files', name('presses-v1.jsonl')), 'told')
  record.files[name('presses-v1.jsonl')] = keep.sha('told')
  fs.writeFileSync(path.join(at, 'record.json'), JSON.stringify(record))
  assert.ok(keep.good(copy))
  assert.equal(has(copy).length, 4)
})

test('a file of a copy that is gone from it is told apart from one that is damaged there', t => {
  const { put, keep, top } = place(t)
  for (const file of ['fine', 'hurt', 'lost']) put(name(file + '.txt'), file)
  const copy = keep.copyNow([]), at = file => path.join(top, 'Copies', copy, 'others/files', name(file))
  fs.writeFileSync(at('hurt.txt'), 'other'); fs.rmSync(at('lost.txt'))
  assert.deepEqual(keep.damaged(copy), { hurt: [name('hurt.txt')], lost: [name('lost.txt')] })
})

/** One start of the installed app's keeper, with a stand-in for the Engine: what the owner is told once the window is there. They
 *  close all of it, unless not `closes`. With `kill` it is killed right before that many of its writes, and gives nothing. */
async function opened({ top, base }, { kill = -1, closes = true, says = () => {}, shown: seen = () => {}, ended = () => {} } = {}) {
  const engine = path.join(top, 'engine'), port = path.join(top, 'port.cjs'), sock = JSON.stringify(path.join(base, 'fixture/fleet.sock'))
  stood.push(engine)
  fs.writeFileSync(engine, `#!${process.execPath}\nif (process.argv[2] === 'upgrade') process.exit(0); process.on('SIGTERM', () => process.exit(0)); if (process.ppid === 1) process.exit(); require('node:fs').writeFileSync(${JSON.stringify(path.join(top, 'pid'))}, String(process.pid)); setInterval(() => { if (process.ppid === 1) process.exit() }, 50); require('node:fs').rmSync(${sock}, { force: true }); require('node:http').createServer((q, s) => s.end('{}')).listen(${sock})\n`, { mode: 0o700 })
  fs.writeFileSync(port, `const { EventEmitter } = require('node:events'), fs = require('node:fs'); process.parentPort = Object.assign(new EventEmitter(), { postMessage: message => process.send(message) }); process.on('message', data => process.parentPort.emit('message', { data }))
    let left = Number(process.env.KILL); if (left >= 0) for (const name of ['writeFileSync', 'renameSync', 'rmSync', 'rmdirSync', 'mkdirSync']) { const real = fs[name]; fs[name] = (...all) => { if (!left--) process.kill(process.pid, 'SIGKILL'); return real(...all) } }`)
  const child = fork(path.join(__dirname, '../keeper-main.cjs'), { execArgv: ['-r', port], env: { ...process.env, KILL: String(kill) } }), gone = new Promise(go => child.on('exit', () => go()))
  child.on('message', m => { if (m.say) says(m.say) })
  const ask = (id, op, input) => Promise.race([gone, new Promise((go, stop) => { child.on('message', m => { if (m.id === id) m.error === undefined ? go(m.result) : stop(Error(m.error)) }); child.send({ id, op, input }) })])
  try {
    const shown = await ask(1, 'open', { base, home: 'fixture', profile: 'test', ship: 'marlotte', copies: path.join(base, 'Copies'), engine, update: '/usr/bin/true', aside: [], every: 60_000 })
    if (!shown) return
    await seen()
    if (closes) for (const [n, one] of shown.notes.entries()) await ask(3 + n, 'closed', one.id)
    if (!child.connected) return
    ended(await ask(2, 'stop'))
    return shown.notes
  } finally {
    child.kill()
    await gone
    // As the next start does with its own Engine, which it finds by its name.
    try { process.kill(Number(read(path.join(top, 'pid'))), 'SIGKILL') } catch { /* it ended */ }
    fs.rmSync(path.join(top, 'pid'), { force: true })
  }
}

test('the record of the last Engine goes before the next one starts, so one that can’t be written down is never taken for none', async t => {
  const at = place(t), record = path.join(at.base, 'Updates/engine.json')
  at.put('Updates/engine.json', '{"pid":1}')
  // The updater here writes nothing down.
  await opened(at, { shown: () => assert.ok(!fs.existsSync(record)) })
})

test('at a quit the copy says nothing of the Engine, so whether that still answered is said too', async t => {
  const at = place(t), said = [], ended = it => said.push(it)
  await opened(at, { ended })
  await opened(at, { ended, async shown() {
    // It is gone, and won't start again.
    const pid = Number(read(path.join(at.top, 'pid')))
    fs.writeFileSync(path.join(at.top, 'engine'), '#!/bin/sh\nexit 1\n')
    process.kill(pid, 'SIGKILL')
    await new Promise(go => setTimeout(go, 1500))
  } })
  assert.deepEqual(said, [{ whole: true, answered: true }, { whole: true, answered: false }])
})

test('after data is put back the owner is told what isn’t there, and not of what still is, also the second time', async t => {
  const at = place(t), { base, put } = at, keep = keeper({ base, home: 'fixture', profile: 'test', ship: 'marlotte', copies: path.join(base, 'Copies') })
  // This one is too large for a copy.
  put(name('big.bin'), Buffer.alloc(6 << 20, 1)); put(name('two.txt'), 'older')
  put(name('fine.txt'), 'fine'); put(name('hurt.txt'), 'hurt'); put(name('whole.txt'), 'whole'); put(name('shut.txt'), 'shut'); put(name('gone.key'), 'mine'); fs.chmodSync(path.join(base, name('shut.txt')), 0)
  const copy = keep.copyNow([]), damage = () => fs.writeFileSync(path.join(base, 'fixture/fleet.sqlite'), 'no store')
  for (const file of ['hurt.txt', 'whole.txt']) fs.writeFileSync(path.join(base, 'Copies', copy, 'others/files', name(file)), 'other')
  put(name('two.txt'), 'newer')
  for (const file of ['fine.txt', 'hurt.txt', 'gone.key', 'big.bin']) fs.rmSync(path.join(base, name(file)))
  damage()
  const [first, ...more] = await opened(at)
  assert.deepEqual(more, [])
  assert.match(first.title, /put your data back/)
  const aside = path.join(base, 'Set aside', fs.readdirSync(path.join(base, 'Set aside'))[0])
  const paragraphs = first.message.split('\n\n')
  assert.match(paragraphs.shift(), /^The copy is from today at \d+:\d\d\s[AP]M\. Anything you wrote after that isn’t in it\.$/)
  assert.deepEqual(paragraphs, ['You can go on working, but 2 files aren’t back. Ask First mate to look at this. You may also need to add a password or key again.',
    'The data Marlotte had was damaged. It’s kept, not deleted.',
    'Not in the copy: big.bin\nDamaged, also in the copy: hurt.txt\nMay hold a password or key, so never copied: gone.key\nLeft as it was, because it may be newer: two.txt',
    `Set aside in: ${aside}\nThe copy: ${path.join(base, 'Copies', copy)}`])
  assert.deepEqual([first.folder, first.calm], [aside, true])
  assert.deepEqual([read(path.join(base, name('fine.txt'))), read(path.join(base, name('two.txt'))), read(path.join(aside, name('two.txt')))], ['fine', 'newer', 'older'])
  // What it names is there however many copies come after it on the same day.
  for (let n = 0; n < 40; n++) { put(name('n.txt'), 'v' + n); keep.copyNow([]) }
  assert.ok(keep.all().length < 35 && fs.existsSync(path.join(base, 'Copies', copy, 'others/files', name('hurt.txt'))))
  damage()
  const [second] = await opened(at)
  assert.doesNotMatch(second.message, /shut|fine|hurt|whole|gone|big|two/)
  assert.deepEqual(await opened(at), [])
})

test('a move that was cut off and can’t go on says that nothing was moved, and why, at the next start', async t => {
  const at = place(t), other = place(t), { base, put } = at, names = { home: 'fixture', profile: 'test' }, spec = { base, ...names, ship: 'marlotte', copies: path.join(base, 'Copies') }
  put('crew.json', '{"sitting":"sitting-abc123"}')
  const cut = bringer(spec, keeper(spec), step => { if (step === 'agreed') throw Error('killed') })
  assert.throws(() => cut.bring({ from: other.base, theirs: other.keep, names, upgrade() {} }), /killed/)
  put(name('late.txt'), 'written since')
  const [told, ...more] = await opened(at)
  assert.deepEqual(more, [])
  // This one came from a folder that is no trial, so where the work is isn't said.
  assert.equal(told.title, 'Your work was not moved')
  assert.match(told.message, /^It is where it was\. Nothing was lost or changed\. Moving it would have deleted something in this Marlotte that has no copy yet\.\n\n[^]*\n\nFiles: late\.txt$/)
  assert.equal(read(path.join(base, name('late.txt'))), 'written since')
  assert.deepEqual(await opened(at), [])
})

test('one that is damaged in the copy as a cut-off move goes on is named', async t => {
  const at = place(t), other = place(t), { base, put } = at, names = { home: 'fixture', profile: 'test' }, spec = { base, ...names, ship: 'marlotte', copies: path.join(base, 'Copies') }, keep = keeper(spec)
  put('crew.json', '{"sitting":"sitting-abc123"}')
  const theirs = () => other.keep, from = { theirs, names, upgrade() {} }
  bringer(spec, keep).bring({ from: other.base, ...from, theirs: other.keep })
  put(name('one.txt'), 'one')
  bringer(spec, keep).back(from)
  assert.throws(() => bringer(spec, keep, step => { if (step === 'going') throw Error('killed') }).back(from), /killed/)
  const copy = path.join(base, 'Copies', keep.all().at(-1)), bringing = path.join(base, 'bringing'), mark = path.join(copy, 'named')
  fs.writeFileSync(path.join(copy, 'others/files', name('one.txt')), 'other')
  // Killed at the last moment, it is told at the next start. It is never done with that copy unmarked.
  assert.throws(() => bringer(spec, keep, step => { if (step === 'said') throw Error('killed') }).finish(), /killed/)
  assert.deepEqual([fs.existsSync(bringing), fs.existsSync(mark)], [true, false])
  const [told] = await opened(at)
  assert.equal(told.message, `Everything else was moved. Ask First mate to look at this.\n\nDamaged or can’t be read, so not moved: one.txt\n\nThe copy: ${copy}`)
  assert.equal(told.folder, copy)
  assert.ok(fs.existsSync(mark), 'no later copy takes its place')
})

/** Runs `begin` afresh, killed right before each of its writes in turn until none is left to kill at, and `then` after each. */
async function everywhere(t, begin, then) {
  let kill = 0
  for (;; kill++) {
    const at = place(t), more = begin(at), shown = await opened(at, { kill })
    await then(at, more, shown)
    if (shown) return kill
    assert.ok(kill < 400)
  }
}

test('killed at any write while data is put back, or as its alert is closed, the owner hears of it once it is open', { timeout: 900_000 }, async t => {
  let after = 0
  const kills = await everywhere(t, ({ base, put }) => {
    const keep = keeper({ base, home: 'fixture', profile: 'test', ship: 'marlotte', copies: path.join(base, 'Copies') })
    put(name('hurt.txt'), 'hurt'); put(name('fine.txt'), 'fine'); put(name('two.txt'), 'older')
    const copy = path.join(base, 'Copies', keep.copyNow([]))
    fs.writeFileSync(path.join(copy, 'others/files', name('hurt.txt')), 'other'); put(name('two.txt'), 'newer')
    for (const file of ['hurt.txt', 'fine.txt']) fs.rmSync(path.join(base, name(file)))
    put('fixture/fleet.sqlite', 'no store')
    return copy
  }, async (at, copy, shown) => {
    const { base } = at, told = shown ?? await opened(at)
    // Closed already, and killed after that.
    if (!told.length) { after++; return }
    assert.equal(told.length, 1)
    const [one] = told, aside = path.join(base, 'Set aside', fs.readdirSync(path.join(base, 'Set aside')).join())
    assert.equal(one.message.split('\n\n').slice(1).join('\n\n'), 'You can go on working, but 1 file isn’t back. Ask First mate to look at this.\n\nThe data Marlotte had was damaged. It’s kept, not deleted.\n\n'
      + `Damaged, also in the copy: hurt.txt\nLeft as it was, because it may be newer: two.txt\n\nSet aside in: ${aside}\nThe copy: ${copy}`)
    assert.deepEqual([read(path.join(aside, 'fleet.sqlite')), read(path.join(aside, name('two.txt'))), read(path.join(base, name('fine.txt'))), fs.existsSync(path.join(copy, 'named'))], ['no store', 'older', 'fine', true])
    assert.deepEqual(await opened(at), [], 'closed, it is not told again')
  })
  assert.ok(kills > 20 && after < kills / 2, `${kills} kills, ${after} after it was closed`)
})

test('killed at any write while a cut-off move ends, the owner hears how it ended', { timeout: 900_000 }, async t => {
  for (const late of [false, true]) {
    let after = 0
    const kills = await everywhere(t, at => {
      const other = place(t), { base, put } = at, names = { home: 'fixture', profile: 'test' }, spec = { base, ...names, ship: 'marlotte', copies: path.join(base, 'Copies') }, keep = keeper(spec), from = { names, upgrade() {} }
      put('crew.json', '{"sitting":"sitting-abc123"}')
      bringer(spec, keep).bring({ from: other.base, ...from, theirs: other.keep })
      put(name('one.txt'), 'one')
      bringer(spec, keep).back({ ...from, theirs: () => other.keep })
      assert.throws(() => bringer(spec, keep, step => { if (step === (late ? 'agreed' : 'going')) throw Error('killed') }).back({ ...from, theirs: () => other.keep }), /killed/)
      const copy = path.join(base, 'Copies', keep.all().at(-1))
      if (late) put(name('late.txt'), 'late'); else fs.writeFileSync(path.join(copy, 'others/files', name('one.txt')), 'other')
      return copy
    }, async (at, copy, shown) => {
      const told = shown ?? await opened(at)
      if (!told.length) { after++; return }
      assert.equal(told.length, 1)
      if (late) { assert.match(told[0].message, /Nothing was lost or changed\.[^]*Files: late\.txt$/); assert.equal(read(path.join(at.base, name('late.txt'))), 'late') }
      else { assert.match(told[0].message, /^Everything else was moved\.[^]*not moved: one\.txt/); assert.ok(fs.existsSync(path.join(copy, 'named'))) }
      assert.deepEqual(await opened(at), [])
    })
    assert.ok(kills > 10 && after < kills / 2, `${kills} kills, ${after} after it was closed`)
  }
})

test('an alert comes back until it was closed, and one that can’t be read doesn’t stop the opening', async t => {
  const at = place(t), { base, put } = at, keep = keeper({ base, home: 'fixture', profile: 'test', ship: 'marlotte', copies: path.join(base, 'Copies') })
  const copy = path.join(base, 'Copies', keep.copyNow([]))
  put('fixture/fleet.sqlite', 'no store')
  const [first] = await opened(at, { closes: false }), file = path.join(base, 'To tell', fs.readdirSync(path.join(base, 'To tell')).join()), aside = path.join(base, 'Set aside', fs.readdirSync(path.join(base, 'Set aside')).join())
  assert.deepEqual(await opened(at, { closes: false }), [first])
  // A day later its time is said as it is by then.
  const value = JSON.parse(read(file)), long = new Date(2025, 0, 2, 9, 30)
  fs.writeFileSync(file, JSON.stringify({ one: { ...value.one, facts: { ...value.one.facts, at: long } } }))
  assert.match((await opened(at, { closes: false }))[0].message, /^The copy is from January 2, 2025 at 9:30\sAM\. /)
  for (const bad of ['', '{"one":', '{}', 'null']) {
    const log = []
    fs.writeFileSync(file, bad)
    const [told, ...more] = await opened(at, { closes: false, says: line => log.push(line) })
    assert.deepEqual([more, told.title, told.message], [[], 'Marlotte put your data back from a copy', `Marlotte can’t read its note about what happened. Ask First mate to look at this before you go on.\n\nSet aside in: ${aside}\nThe copy: ${copy}`])
    assert.ok(log.some(line => line.startsWith(`What the owner has to hear can’t be read in ${file}: `)))
  }
  assert.equal((await opened(at)).length, 1)
  assert.deepEqual([await opened(at), fs.readdirSync(path.join(base, 'To tell'))], [[], []])
  // Nothing at all can be read or kept there.
  fs.rmdirSync(path.join(base, 'To tell')); put('To tell', 'a file'); put('fixture/fleet.sqlite', 'no store')
  assert.deepEqual((await opened(at)).map(one => one.title), ['Marlotte put your data back from its last copy'])
  const log = []
  assert.deepEqual(await opened(at, { says: line => log.push(line) }), [], 'nothing went wrong this time')
  assert.match(log.join('\n'), /What the owner has to hear can’t be read in .*To tell: ENOTDIR/)
})

// A store and one copy of it, with a note from an earlier start, as it was when that start ended.
function noted(t, note, { inPlace = true, setAside = [], gone = '' } = {}) {
  const at = place(t), { base } = at, store = path.join(base, 'fixture/fleet.sqlite'), aside = path.join(base, 'Set aside/2026-12-01T10-00-00-000Z')
  const copy = keeper({ base, home: 'fixture', profile: 'test', ship: 'marlotte', copies: path.join(base, 'Copies') }).copyNow([])
  at.put(`To tell/back-${path.basename(aside)}-${gone}${copy}.json`, typeof note === 'string' ? note : JSON.stringify(note))
  for (const end of setAside) at.put(`Set aside/${path.basename(aside)}/fleet.sqlite${end}`, 'what was there')
  const { ino } = fs.statSync(store)
  if (!inPlace) fs.rmSync(store)
  return { at, base, store, aside, copy, same: () => fs.statSync(store).ino === ino }
}

test('a note that was left behind never has whole data replaced, whatever it says', async t => {
  for (const note of [{ going: 'is damaged' }, { going: 'is gone' }, { going: 'a word of another version' }]) {
    const { at, base, same } = noted(t, note)
    assert.deepEqual([await opened(at), same(), fs.existsSync(path.join(base, 'Set aside')), fs.readdirSync(path.join(base, 'To tell'))], [[], true, false, []], JSON.stringify(note))
  }
  // One that can't be read may be of data that was put back, so it is told, and nothing is done.
  const { at, base, same } = noted(t, '{')
  assert.deepEqual([(await opened(at)).map(one => one.title), same(), fs.existsSync(path.join(base, 'Set aside'))], [['Marlotte put your data back from a copy'], true, false])
  // Nor when only a -wal without its store was set aside, as the file's name says that the store was gone.
  const wal = noted(t, '{', { setAside: ['-wal'], gone: 'gone-' })
  assert.deepEqual([(await opened(wal.at)).map(one => one.title), wal.same(), fs.readdirSync(wal.aside)], [['Marlotte put your data back from a copy'], true, ['fleet.sqlite-wal']])
  // Something else is wrong by now, and that is what they hear.
  const other = noted(t, { going: 'is damaged' }, { inPlace: false }), [told, ...more] = await opened(other.at)
  assert.deepEqual([more, told.message.split('\n\n').slice(2)], [[], ['Marlotte couldn’t find its data.']])
})

test('data that was gone says so in the name of its note, so that it holds when the rest can’t be read', async t => {
  const { at, base, store } = noted(t, '{}'), dir = path.join(base, 'To tell')
  fs.rmSync(dir, { recursive: true }); fs.renameSync(store, store + '-wal')
  await opened(at, { closes: false })
  const [id, ...more] = fs.readdirSync(dir)
  assert.deepEqual([more, /^back-[\dTZ-]+-gone-copy-.*\.json$/.test(id)], [[], true])
  const { ino } = fs.statSync(store)
  fs.writeFileSync(path.join(dir, id), '{')
  assert.equal((await opened(at)).length, 1)
  assert.equal(fs.statSync(store).ino, ino)
})

test('putting back that had begun to move the store goes on, and says why as far as that is known', async t => {
  const damaged = 'The data Marlotte had was damaged. It’s kept, not deleted.', unsure = 'Marlotte couldn’t use the data it had. It’s kept, not deleted.'
  for (const [note, how, why] of [[{ going: 'is damaged' }, { setAside: ['-wal'] }, damaged], [{ going: 'is damaged' }, { setAside: ['-wal', ''], inPlace: false }, damaged],
    [{ going: 'a word of another version' }, { setAside: [''], inPlace: false }, unsure], ['{', { setAside: [''], inPlace: false }, unsure]]) {
    const { at, base, store, aside, same } = noted(t, note, how), [told, ...more] = await opened(at), what = JSON.stringify([note, how])
    assert.deepEqual([more, told.message.split('\n\n').slice(1)], [[], ['You can go on working.', why, 'Set aside in: ' + aside]], what)
    assert.deepEqual([fs.readdirSync(path.join(base, 'Set aside')), fs.existsSync(path.join(aside, 'fleet.sqlite')), fs.existsSync(store) && !same()], [[path.basename(aside)], true, true], what)
    assert.deepEqual(await opened(at), [], what)
  }
})

test('an alert that comes back says only what is still so', async t => {
  const at = place(t), { base, put } = at, keep = keeper({ base, home: 'fixture', profile: 'test', ship: 'marlotte', copies: path.join(base, 'Copies') })
  put(name('one.txt'), 'one')
  const copy = keep.copyNow([])
  fs.writeFileSync(path.join(base, 'Copies', copy, 'others/files', name('one.txt')), 'other'); fs.rmSync(path.join(base, name('one.txt'))); put('fixture/fleet.sqlite', 'no store')
  const [first] = await opened(at, { closes: false })
  assert.match(first.message, /It’s kept, not deleted\.[^]*Damaged, also in the copy: one\.txt[^]*Set aside in: [^]*The copy: /)
  for (const folder of ['Set aside', 'Copies']) fs.rmSync(path.join(base, folder), { recursive: true })
  const [told] = await opened(at)
  assert.deepEqual([told.message.split('\n\n').slice(1), told.folder], [['You can go on working, but 1 file isn’t back, and Marlotte no longer has it. If you need it, ask First mate to help you find it.', 'The data Marlotte had was damaged.', 'Marlotte no longer has: one.txt'], undefined])
})

test('a file that the app itself reads and that can’t go back to its place: First mate looks first', async t => {
  const at = place(t), { base, put } = at, keep = keeper({ base, home: 'fixture', profile: 'test', ship: 'marlotte', copies: path.join(base, 'Copies') }), own = name('presses-v1.jsonl')
  put(own, '["told"]\n')
  keep.copyNow([])
  fs.rmSync(path.join(base, own)); put('elsewhere', ''); fs.symlinkSync(path.join(base, 'elsewhere'), path.join(base, own))
  put('fixture/fleet.sqlite', 'no store')
  assert.equal((await opened(at))[0].message.split('\n\n')[1], 'Ask First mate to look at this before you go on.')
})

test('a copy that can’t be marked, or an alert that can’t be kept, stops nothing: the log says it, and no copy is promised', async t => {
  const at = place(t), other = place(t), { base, put } = at, names = { home: 'fixture', profile: 'test' }, spec = { base, ...names, ship: 'marlotte', copies: path.join(base, 'Copies') }, keep = keeper(spec), from = { theirs: () => other.keep, names, upgrade() {} }
  const loose = /\nMarlotte couldn’t protect this copy, so it may be deleted later\.$/, start = async () => { const log = [], told = await opened(at, { says: line => log.push(line) }); return { log: log.join('\n'), told } }
  const spoil = copy => { fs.writeFileSync(path.join(base, 'Copies', copy, 'others/files', name('one.txt')), 'other'); fs.chmodSync(path.join(base, 'Copies', copy), 0o500) }
  put('crew.json', '{"sitting":"sitting-abc123"}'); put(name('one.txt'), 'one')
  put('To tell', 'no folder')
  spoil(keep.copyNow([]))
  fs.rmSync(path.join(base, name('one.txt'))); put('fixture/fleet.sqlite', 'no store')
  const back = await start()
  assert.equal(back.told.at(-1).title, 'Marlotte put your data back from its last copy')
  assert.match(back.told.at(-1).message, loose)
  assert.match(back.log, /couldn’t be marked, so later ones may take its place: EACCES/)
  assert.match(back.log, /What the owner has to hear wasn’t kept: /)
  assert.deepEqual((await start()).told, [])
  // The same as a move goes on.
  fs.rmSync(path.join(base, 'To tell'))
  bringer(spec, keep).bring({ from: other.base, ...from, theirs: other.keep }); put(name('one.txt'), 'one'); bringer(spec, keep).back(from)
  assert.throws(() => bringer(spec, keep, step => { if (step === 'going') throw Error('killed') }).back(from), /killed/)
  spoil(keep.all().at(-1))
  const moved = await start()
  assert.deepEqual([moved.told.length, fs.existsSync(path.join(base, 'bringing'))], [1, false])
  assert.match(moved.told[0].message, loose)
  assert.deepEqual((await start()).told, [])
})
