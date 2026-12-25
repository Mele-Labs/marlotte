'use strict'
// scripts/try-marlotte, with a home folder made here, a name of its own and hidden windows:
//
//     TRY_PACKAGING=<folder> node desktop/tests/try-marlotte.cjs
//
// The folder is `packaging` in the kept folder of any earlier prepare (`~/Marlotte Trial/<name>`). It is
// copied and never changed. Without one, set D3_INPUTS to the seed that scripts/d3-c2/README.md makes.
// With neither, nothing here runs, and it says so. scripts/check-trial runs all of it in groups, side by side. It also needs `cargo` and `tsc` on PATH.
// It builds the Engine and the crew bridge, and needs macOS. The full disk is a small image of its own.
// The alert itself is not shown here: a hidden run writes its words to the log.
const test = require('node:test'), assert = require('node:assert/strict'), turn = require('./fixtures/groups.cjs')
const fs = require('node:fs'), os = require('node:os'), path = require('node:path')
const { spawn, spawnSync, execFileSync } = require('node:child_process')
const { DatabaseSync } = require('node:sqlite')
const { TRY_PACKAGING, D3_INPUTS } = process.env
if (!TRY_PACKAGING && !D3_INPUTS) {
  console.error('\nNOT RUN: every test of scripts/try-marlotte. Set TRY_PACKAGING or D3_INPUTS. The top of this file says to what.\n')
  return test('try-marlotte: NOT RUN', { skip: 'not run: needs TRY_PACKAGING or D3_INPUTS' })
}

const name = 'trytest' + String(process.pid).padStart(6, '0'), root = path.join(__dirname, '../..') // always as long, so no other run's name begins with it
let script = path.join(root, 'scripts/try-marlotte')
// Everything is under /private/tmp. The script puts it there itself when HOME is not the owner's, so
// nothing here is ever beside theirs, in ~/.marlotte-trial.
const user = os.userInfo().homedir, trials = '/private/tmp'
const before = path.join(trials, 'd21-crew-' + name), base = before + '-live'
const HOME = fs.mkdtempSync('/private/tmp/try-test-'), kept = path.join(HOME, 'Marlotte Trial', name), copies = path.join(kept, 'copies')
const env = { CARGO_HOME: path.join(user, '.cargo'), RUSTUP_HOME: path.join(user, '.rustup'), ...process.env, HOME }
const store = path.join(base, 'fixture/fleet.sqlite'), drafts = path.join(base, 'fixture.crew-hosts/marlotte/page-drafts-v1'), ready = path.join(base, 'ready')
const wait = ms => new Promise(go => setTimeout(go, ms))
// What answers for the owner takes no press in the first moment it is there (workspace/browser/settles.ts), nor once it is scrolled, nor until the answer before it is saved. So it is pressed once it stood still.
const ANSWERS = /data-(quiz-(answer|skip)|approve-(yes|send|change)|sitting-action|own-act=(allow|always|answers|deny))/
const names = dir => fs.existsSync(dir) ? fs.readdirSync(dir).sort() : [], good = () => names(copies).filter(copy => !copy.startsWith('.'))
const last = {} // What was asked for last, told when a test's time is up.
const until = async (what, holds, tries = 400) => { last.until = what; for (let i = 0; i < tries; i++) { if (await holds()) return; await wait(50) } throw Error('never: ' + what) }
const children = new Set()
function start(...args) {
  const child = spawn(process.execPath, [script, ...args, '--name', name, '--hidden'], { env, stdio: ['pipe', 'pipe', 'pipe'] })
  children.add(child)
  child.out = child.err = ''
  child.stderr.on('data', part => { child.err += part })
  child.stdout.on('data', part => { child.out += part })
  child.ended = new Promise(go => child.once('close', code => { children.delete(child); go(code) }))
  return child
}
async function run(...args) { last.run = args.join(' '); const child = start(...args); return { code: await child.ended, said: child.out + child.err } }
async function does(...args) { const { code, said } = await run(...args); assert.equal(code, 0, said); return said }

// The app, driven a step at a time as a person would.
async function open() {
  const child = start('open'), asked = new Map()
  let up, count = 0
  const ready = new Promise((go, stop) => { up = go; child.ended.then(code => stop(Error(`it closed, ${code} ${child.out}${child.err}`))) })
  ready.catch(() => {})
  require('node:readline').createInterface({ input: child.stdout }).on('line', line => {
    if (line[0] !== '@') return
    const { id, ready, result, error } = JSON.parse(line.slice(1))
    if (ready) return up()
    error ? asked.get(id).reject(Error(error)) : asked.get(id).resolve(result)
  })
  await ready
  const step = (step, value) => new Promise((resolve, reject) => {
    last.step = [step, value]; asked.set(++count, { resolve, reject }); child.ended.then(() => reject(Error('the app closed')))
    child.stdin.write(JSON.stringify({ id: count, step, value }) + '\n')
  })
  const evaluate = text => step('evaluate', text)
  const shown = selector => `document.querySelector(${JSON.stringify(selector)})?.getClientRects().length`
  const pane = 'section.pages:not([hidden]) '
  const me = {
    child, evaluate, step,
    until: text => until(text, () => evaluate(`Boolean(${text})`)),
    status: () => evaluate(`document.querySelector('${pane}[role=status]').textContent`),
    async click(selector) { await me.until(shown(selector)); if (ANSWERS.test(selector)) for (let was, n = 0; n < 7;) { const is = await evaluate(`(() => { const b = document.querySelector(${JSON.stringify(selector)}); b?.scrollIntoView({ block: 'nearest' }); const r = b?.getBoundingClientRect(); return b && b.ariaDisabled !== 'true' ? [b.outerHTML, Math.round(r.x), Math.round(r.y)].join() : '' })()`); n = is && is === was ? n + 1 : 0; was = is; await wait(100) } await step('click', selector) },
    kept: () => me.until(`document.querySelector('${pane}[data-page-editor]')?.dataset.draft === 'kept'`),
    async told(text) { try { await me.until(`document.querySelector('${pane}[role=status]')?.textContent.includes(${JSON.stringify(text)})`) } catch (error) { throw Error(`not told ${text} but ${await me.status()}\n${error.message}`) } },
    async list() {
      await me.click('[data-ship-pages]'); await me.until(shown(pane))
      if (await evaluate(`Boolean(${shown(pane + '[data-back]')})`)) await me.click(pane + '[data-back]')
      await me.until(shown(pane + '[data-new-page]'))
      await me.until(`!/Reading/.test(document.querySelector('${pane}[role=status]')?.textContent ?? 'Reading')`)
    },
    rows: async () => { await me.list(); return evaluate(`document.querySelector('${pane}').innerText`) },
    type: text => step('type', text),
    async write(title, text) {
      await me.list(); await me.click(pane + '[data-new-page]')
      await me.until(`document.activeElement?.getAttribute('aria-label') === 'Page title'`)
      await me.type(title)
      await evaluate(`document.querySelector('[data-page-text]').focus(); getSelection().selectAllChildren(document.querySelector('[data-words]')); getSelection().collapseToEnd()`)
      await me.type(text); await me.kept()
    },
    async save() { await step('key', ['s', 'meta']); await me.told('Saved') },
    async quit() { last.run = 'quit'; step('quit').catch(() => {}); const code = await child.ended; if (code) console.error(`it closed with ${code}\n${child.out}${child.err}`); return code },
    // Its Engine and window are left behind, as when the process is killed.
    async kill() { child.kill('SIGKILL'); await until('killed', () => child.exitCode !== null || child.signalCode !== null) },
  }
  return require('./fixtures/explain.cjs')(me)
}
const revisions = file => { const db = new DatabaseSync(file, { readOnly: true }); try { return db.prepare(`SELECT json_extract(content, '$.title') AS title FROM page_version`).all().map(row => row.title) } finally { db.close() } }
const changes = at => execFileSync('/usr/bin/find', [at, '-exec', '/usr/bin/stat', '-f', '%N %m %c %z', '{}', '+'], { encoding: 'utf8', maxBuffer: 1 << 28 })
let image
const eject = () => { if (image) spawnSync('/usr/bin/hdiutil', ['detach', '-force', copies]); image = undefined }
function sweep() {
  for (const child of children) child.kill('SIGKILL')
  for (const line of spawnSync('/bin/ps', ['-axo', 'pid=,command='], { encoding: 'utf8' }).stdout.split('\n')) {
    const [, pid, command] = /^\s*(\d+) (.*)$/.exec(line) ?? []
    if ([base, before].some(at => command?.startsWith(at + '/'))) try { process.kill(pid, 'SIGKILL') } catch { /* gone */ }
  }
}
// This test's folders: the live one and any set aside.
const others = (wanted = entry => entry !== path.basename(base)) => {
  for (const entry of names(trials)) if (entry.startsWith('d21-crew-' + name) && wanted(entry)) fs.rmSync(path.join(trials, entry), { recursive: true, force: true })
}
process.on('exit', () => {
  sweep(); eject()
  others(entry => entry)
  for (const at of [before, HOME]) fs.rmSync(at, { recursive: true, force: true })
})
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => process.exit(1))

const intruders = () => names(path.join(user, '.marlotte-trial')).filter(entry => entry.includes(name))
require('./fixtures/known.cjs').last(() => assert.deepEqual(intruders(), []))
test.before(async () => {
  fs.mkdirSync(kept, { recursive: true, mode: 0o700 })
  if (TRY_PACKAGING) execFileSync('/bin/cp', ['-Rc', TRY_PACKAGING, path.join(kept, 'packaging')])
  await does('prepare')
})
// Each starts from nothing written.
test.beforeEach(async () => {
  if (!good().length && !aside().length && !fs.existsSync(store)) return // a full disk's copies go with it, and its store stays
  await does('stop')
  for (const at of [base, before, copies]) fs.rmSync(at, { recursive: true, force: true })
  others()
  await does('prepare')
})
test.afterEach(async () => { sweep(); await wait(500); eject() })
// Whether a build of ours is still queued for the lock that scripts/heavy keeps for every worktree on
// this Mac. Once it has its turn, scripts/heavy becomes scripts/assemble-desktop.
const queued = () => {
  const ours = spawnSync('/bin/ps', ['-axo', 'command='], { encoding: 'utf8' }).stdout.split('\n').filter(line => [base, before].some(at => line.includes(`scripts/assemble-desktop build ${at} `)))
  return ours.some(line => line.includes('scripts/heavy ')) && !ours.some(line => /^\S*sh (\S*\/)?scripts\/assemble-desktop /.test(line))
}
// Five minutes for each, not counting that queue: how long it is depends on the other worktrees.
const LIMIT = 300_000
const it = (what, body) => turn() && test(what, async t => {
  let used = 0, waited = 0, at = Date.now(), clock
  const late = new Promise((_, stop) => {
    clock = setInterval(() => {
      const now = Date.now()
      if (queued()) waited += now - at; else used += now - at
      at = now
      if (used > LIMIT) stop(Error(`it took over ${LIMIT / 1000} s, besides ${Math.round(waited / 1000)} s queued for scripts/heavy. Last: ${JSON.stringify(last)}\n${[...children].map(c => c.out.slice(-1500) + c.err).join('\n')}`))
    }, 1000)
  })
  try { await Promise.race([body(), late]) } finally {
    clearInterval(clock)
    if (waited) t.diagnostic(`${what}: ${Math.round(waited / 1000)} s queued for scripts/heavy, ${Math.round((used + Date.now() - at) / 1000)} s of its own`)
  }
})

// The Engine called as the owner and the crew call it, and what a store holds.
const home = path.join(base, 'fixture'), key = require('node:crypto').randomUUID
const owner = async (op, input) => {
  const reply = await new Promise((resolve, reject) => require('node:http').request({ socketPath: path.join(home, 'fleet.sock'), path: '/v1/call', method: 'POST',
    headers: { 'content-type': 'application/json', 'marlotte-owner': fs.readFileSync(path.join(home, 'private/owner.token'), 'utf8').trim() } }, async res => {
    const parts = []; for await (const part of res) parts.push(part); resolve(JSON.parse(Buffer.concat(parts)))
  }).on('error', reject).end(JSON.stringify({ op, v: 1, input, idempotency_key: key() })))
  assert.ok(reply.ok, JSON.stringify(reply.error))
  return reply.result
}
const record = (caller, input) => JSON.parse(execFileSync(path.join(base, 'marlotte'), ['--json', '--caller', caller, 'call', 'voyage.record', '--op-version', '2', '--idempotency-key', key(), '--input', JSON.stringify({ voyage: 'reminders', level: 'recorded', ...input })],
  { env: { HOME: base, PATH: '/usr/bin:/bin', MARLOTTE_FLEET_HOME: home }, encoding: 'utf8' })).result
const held = (at, sql) => { const db = new DatabaseSync(at, { readOnly: true }); try { return db.prepare(sql).all().map(row => row.x) } finally { db.close() } }
const MESSAGES = 'SELECT body AS x FROM crew_message', ENTRIES = 'SELECT body AS x FROM voyage_entries'
const inCopy = (sql, words) => until('a copy with ' + words, () => held(path.join(copies, good().at(-1), 'fleet.sqlite'), sql).some(x => x.includes(words)))
const scope = { ship: 'marlotte' }, sha = bytes => require('node:crypto').createHash('sha256').update(bytes).digest('hex')
// Folders set aside beside the live one.
const aside = () => names(trials).filter(entry => entry.startsWith(path.basename(base) + '-'))

it('0. what was recorded in a Voyage, and a question still open in it, are there after a new build', async () => {
  let app = await open()
  record('person:owner', { kind: 'voyage', body: { title: 'Reminders', scope: 'ship', status: 'open' } })
  record('agent:first-mate', { kind: 'decision', body: { question: 'Who should get a reminder?', options: ['Everyone', 'Only people who ask'], status: 'requested', waiting_on: 'owner' } })
  await app.until(`document.querySelector('#home-continue')`)
  await app.quit()
  await does('stop'); await does('prepare')
  app = await open()
  await app.click('#home-continue')
  await app.click('#open-quiz')
  await app.until(`document.querySelector('#quiz-title')?.textContent === 'Who should get a reminder?'`)
  assert.ok(held(store, ENTRIES).some(body => body.includes('Who should get a reminder?')))
  await app.quit()
})
it('0. each message, Voyage record and answer is in a copy while the window is open, and is there after a lost folder', async () => {
  const me = await open(); await me.list()
  await owner('crew.register', { scope, role: 'first-mate', title: 'First mate' })
  const { thread } = await owner('threads.open', { with: [{ ship: 'marlotte', role: 'first-mate' }], subject: 'Conversation with First mate', scope })
  await owner('threads.post', { thread, kind: 'message', body: 'Only said here' })
  await inCopy(MESSAGES, 'Only said here')
  record('person:owner', { kind: 'voyage', body: { title: 'Reminders', scope: 'ship', status: 'open' } })
  await inCopy(ENTRIES, 'Reminders')
  const asked = record('agent:first-mate', { kind: 'decision', body: { question: 'Who?', options: ['Everyone', 'Nobody'], status: 'requested', waiting_on: 'owner' } })
  await inCopy(ENTRIES, 'Who?')
  record('person:owner', { kind: 'decision', supersedes: asked.entry ?? asked.id, body: { question: 'Who?', resolution: 'Everyone\nNot in August', status: 'resolved' } })
  await inCopy(ENTRIES, 'Not in August')
  // The app goes on reading, and that alone makes no copy.
  await wait(3000)
  const still = good()
  await wait(7000)
  assert.deepEqual(good(), still)
  assert.equal(await me.quit(), 0)
  await does('stop')
  fs.rmSync(base, { recursive: true, force: true })
  const again = await open()
  assert.deepEqual([held(store, MESSAGES), held(store, ENTRIES).length], [['Only said here'], 3])
  // Quit as soon as it is open.
  assert.equal(await again.quit(), 0, again.child.err)
})
async function talk(words) {
  const me = await open(); await me.list()
  await owner('crew.register', { scope, role: 'first-mate', title: 'First mate' })
  const { thread } = await owner('threads.open', { with: [{ ship: 'marlotte', role: 'first-mate' }], subject: 'Conversation with First mate', scope })
  await owner('threads.post', { thread, kind: 'message', body: words })
  record('person:owner', { kind: 'voyage', body: { title: 'Reminders', scope: 'ship', status: 'open' } })
  assert.equal(await me.quit(), 0)
}
// With the script as it was before copies counted what is said, and only its folder changed.
async function asBefore(use) {
  const now = script, text = execFileSync('git', ['show', '3f991de1:scripts/try-marlotte'], { cwd: root, encoding: 'utf8' })
  const changed = text.replace(/__dirname/g, JSON.stringify(path.join(root, 'scripts'))).replace("'../desktop/archive-check.cjs'", JSON.stringify(path.join(root, 'desktop/archive-check.cjs')))
    .replace(/^const trials = .*$/m, `const trials = ${JSON.stringify(trials)}`).replace(/^const base = .*$/m, `const base = ${JSON.stringify(base)}`).replace('[trials, base]', '[base]').replace('i < 200 && !(await answers())', 'i < 2000 && !(await answers())') // it gave an Engine 10 seconds, which a busy Mac can take
  assert.ok(!changed.includes('.marlotte-trial\'') && changed.includes('i < 2000'))
  script = path.join(HOME, 'before'); fs.writeFileSync(script, changed)
  try { await use() } finally { script = now }
}
// What the owner has now: a home and copies from the script as it was before copies counted what is said.
// Its newest copy then holds none of that, and `prepare` alone would have put that copy in its place.
it('0. what was said after the last copy, in a home of the script before this one, is there after a new build', async () => {
  let early
  await asBefore(async () => {
    const me = await open(); await me.write('A', 'One'); await me.save(); assert.equal(await me.quit(), 0)
    early = good().at(-1)
    await talk('Said after the copy')
  })
  for (const copy of good()) {
    assert.equal(JSON.parse(fs.readFileSync(path.join(copies, copy, 'manifest.json'))).recorded, undefined)
    assert.deepEqual([held(path.join(copies, copy, 'fleet.sqlite'), MESSAGES), held(path.join(copies, copy, 'fleet.sqlite'), ENTRIES)], [[], []])
  }
  await does('prepare')
  const whole = () => { assert.deepEqual([revisions(store), held(store, MESSAGES), held(store, ENTRIES).length], [['A'], ['Said after the copy'], 1]) }
  whole()
  assert.equal(aside().length, 1)
  const me = await open(); await me.list(); assert.equal(await me.quit(), 0); whole()
  // Going back to one of those copies works, and what was there stays in copies.
  await does('restore', early)
  assert.deepEqual([revisions(store), held(store, MESSAGES)], [['A'], []])
  assert.ok(good().some(copy => held(path.join(copies, copy, 'fleet.sqlite'), MESSAGES).length))
  // And beside it, until the live folder has all of it again.
  await does('prepare')
  assert.ok(aside().some(entry => held(path.join(trials, entry, 'fixture/fleet.sqlite'), MESSAGES).length))
})
it('0. a prepare of the script before this one, killed midway, loses nothing said after the last copy', async () => {
  await asBefore(async () => {
    const me = await open(); await me.write('A', 'One'); await me.save(); assert.equal(await me.quit(), 0)
    await talk('Only said here')
    const preparing = start('prepare'), inode = fs.statSync(base).ino
    await until('the store is laid', () => fs.statSync(base, { throwIfNoEntry: false })?.ino !== inode && fs.existsSync(store), 2000)
    preparing.kill('SIGKILL'); await preparing.ended
    assert.ok(!fs.existsSync(ready))
  })
  await does('prepare')
  assert.deepEqual([revisions(store), held(store, MESSAGES), held(store, ENTRIES).length], [['A'], ['Only said here'], 1])
})
it('0. each folder a prepare replaces is kept, and it says where', async () => {
  await talk('Said before')
  const inodes = () => aside().map(entry => fs.statSync(path.join(trials, entry)).ino), was = []
  for (let i = 0; i < 3; i++) {
    was.push(fs.statSync(base).ino)
    const said = await does('prepare')
    assert.deepEqual(inodes(), was)
    for (const entry of aside()) assert.ok(said.split('kept until you delete them')[1].includes(path.join(trials, entry)), said)
  }
  assert.deepEqual(aside().map(entry => held(path.join(trials, entry, 'fixture/fleet.sqlite'), MESSAGES)), Array(3).fill(['Said before']))
  // And so are the copies from an earlier Engine, however many come after.
  const early = good()[0], at = path.join(copies, early), db = new DatabaseSync(path.join(at, 'fleet.sqlite'))
  db.exec('PRAGMA user_version = 9'); db.close()
  const listing = JSON.parse(fs.readFileSync(path.join(at, 'manifest.json'))); listing.files['fleet.sqlite'] = sha(fs.readFileSync(path.join(at, 'fleet.sqlite')))
  fs.writeFileSync(path.join(at, 'manifest.json'), JSON.stringify(listing))
  assert.ok(good().includes(early))
  const day = early.slice(12), later = good().at(-1)
  for (let i = 0; i < 40; i++) fs.cpSync(path.join(copies, later), path.join(copies, `copy-${String(100 + i).padStart(6, '0')}-${day}`), { recursive: true })
  const me = await open(); await me.write('After', 'One'); await me.save(); assert.equal(await me.quit(), 0)
  assert.ok(good().includes(early)); assert.ok(good().length <= 33, good().join())
})
it('0. an earlier Marlotte put back by hand is not opened as the newest', async () => {
  const me = await open(); await me.write('Later', 'One'); await me.save(); assert.equal(await me.quit(), 0)
  const db = new DatabaseSync(store); db.exec('PRAGMA user_version = 9'); db.close()
  const now = () => [fs.statSync(base).ino, sha(fs.readFileSync(store)), good(), aside()], was = now(), { code, said } = await run('open')
  assert.notEqual(code, 0); assert.match(said, /earlier Marlotte.*Nothing was changed.*made with.*prepare/s)
  assert.deepEqual(now(), was)
})
it('0. a folder with the files the owner’s has does not stop a new build', async () => {
  const me = await open(); await me.write('A', 'One')
  const draft = fs.readFileSync(path.join(drafts, names(drafts).find(file => /^[0-9a-f-]{36}\.json$/.test(file))))
  assert.equal(await me.quit(), 0)
  const crew = path.join(base, 'fixture.crew-hosts/marlotte'), id = n => `0b0a7f0e-1111-4222-8333-44445555666${n}`
  const files = from => names(from).flatMap(name => fs.statSync(path.join(from, name)).isDirectory() ? files(path.join(from, name)).map(file => name + '/' + file) : [name])
  fs.rmSync(drafts, { recursive: true }); fs.mkdirSync(drafts, { mode: 0o700 })
  for (const n of [1, 2, 3]) fs.writeFileSync(path.join(drafts, id(n) + '.json'), draft, { mode: 0o600 })
  const sitting = names(crew).find(name => name.startsWith('sitting-'))
  fs.writeFileSync(path.join(crew, sitting, 'pending.json'), '{"version":1,"actions":[]}')
  // What the owner's folder had on 23 Dec 2026, and nothing more.
  const wanted = [/^desktop-roots-v2$/, /^page-drafts-v1\/[0-9a-f-]{36}\.json$/, /^sitting-[A-Za-z0-9]{6}\/pending\.json$/]
  for (const file of files(crew)) if (!wanted.some(name => name.test(file))) fs.rmSync(path.join(crew, file))
  for (const dir of ['claim-attempts-v1-marlotte', 'thread-posts-v1-marlotte']) assert.ok(fs.existsSync(path.join(crew, dir)), dir)
  const records = path.join(base, 'test/records'), three = dir => ['current', 'previous', 'receipt'].map(file => dir + '/' + file)
  fs.writeFileSync(path.join(records, 'conversation-id'), id(4), { mode: 0o600 })
  for (const file of [...three('draft'), ...three('preferences')]) if (!fs.existsSync(path.join(records, file))) fs.copyFileSync(path.join(records, path.dirname(file), 'current'), path.join(records, file))
  assert.deepEqual(files(records).sort(), ['conversation-id', ...three('draft'), ...three('preferences')].sort())
  assert.equal(files(crew).length, 5, files(crew).join())
  assert.match(await does('prepare'), /Ready, with .* 3 drafts/)
  assert.deepEqual(names(drafts), [1, 2, 3].map(n => id(n) + '.json'))
})
it('0. back returns to the app that the last prepare replaced, and back again', async () => {
  assert.match((await run('back')).said, /nothing to go back to/)
  let me = await open(); await me.write('Early', 'One'); await me.save(); assert.equal(await me.quit(), 0)
  const first = fs.statSync(base).ino
  await does('prepare')
  me = await open(); await me.write('Late', 'Two'); await me.save()
  assert.match((await run('back')).said, /Marlotte is open/)
  assert.equal(await me.quit(), 0)
  const second = fs.statSync(base).ino, kept = () => aside().map(entry => fs.statSync(path.join(trials, entry)).ino)
  for (const [now, other, there, gone] of [[first, second, 'Early', 'Late'], [second, first, 'Late', undefined], [first, second, 'Early', 'Late']]) {
    assert.match(await does('back'), /Went back to the Marlotte used before.*kept at/s)
    assert.equal(fs.statSync(base).ino, now); assert.deepEqual(kept(), [other])
    me = await open(); assert.doesNotMatch(me.child.out, /Putting/)
    const rows = await me.rows(); assert.match(rows, new RegExp(there)); if (gone) assert.doesNotMatch(rows, new RegExp(gone))
    assert.equal(await me.quit(), 0); assert.equal(fs.statSync(base).ino, now)
  }
  // Stopped between the moves, the next command puts back what was there.
  fs.renameSync(base, base + '-old-' + Date.now())
  me = await open(); assert.match(await me.rows(), /Early/); assert.equal(await me.quit(), 0); assert.equal(fs.statSync(base).ino, first)
  // A damaged one is not gone back to.
  const folder = path.join(trials, aside()[0]); fs.writeFileSync(path.join(folder, 'fixture/fleet.sqlite'), 'not a store'.repeat(1000))
  const { code, said } = await run('back')
  assert.notEqual(code, 0); assert.match(said, /damaged. Nothing was changed/); assert.equal(fs.statSync(base).ino, first)
})
it('0. a store put back to an earlier time is noticed when only what is said, or only a Voyage, is missing', async () => {
  const early = path.join(HOME, 'quiet.sqlite')
  const say = { crew_message: () => talk('Said later'), voyage_entries: async () => {
    const me = await open(); await me.list()
    record('person:owner', { kind: 'voyage', body: { title: 'Later', scope: 'ship', status: 'open' } }); assert.equal(await me.quit(), 0)
  } }
  for (const [table, more] of Object.entries(say).reverse()) {
    let me = await open(); await me.list(); assert.equal(await me.quit(), 0)
    fs.copyFileSync(store, early)
    await more()
    const all = held(store, `SELECT body AS x FROM ${table}`)
    assert.ok(all.length > held(early, `SELECT body AS x FROM ${table}`).length)
    fs.copyFileSync(early, store)
    me = await open(); assert.match(me.child.out, /older than the last copy/, table)
    await me.list(); assert.equal(await me.quit(), 0)
    assert.deepEqual(held(store, `SELECT body AS x FROM ${table}`), all)
  }
})
it('0. pictures sent with notes are in every copy, take room once, and are there after a new build', async () => {
  const file = path.join(HOME, 'pictures.dmg')
  await does('prepare')
  execFileSync('/usr/bin/hdiutil', ['create', '-quiet', '-size', '400m', '-fs', 'APFS', '-volname', name, file], { timeout: 60_000 })
  execFileSync('/usr/bin/hdiutil', ['attach', '-quiet', '-nobrowse', '-owners', 'on', '-mountpoint', copies, file])
  image = file
  let me = await open(); await me.list()
  const pictures = Array.from({ length: 5 }, () => Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), require('node:crypto').randomBytes(2_000_000)]))
  for (const [i, bytes] of pictures.entries()) await owner('reports.create', { note: 'Note ' + i, screenshot: { media_type: 'image/png', data: bytes.toString('base64') } })
  const seen = at => names(path.join(at, 'fixture/reports')).map(n => sha(fs.readFileSync(path.join(at, 'fixture/reports', n, 'screenshot.png')))).sort()
  // One that the Engine is halfway through writing: there is a file, and no record of it.
  const half = path.join(base, 'fixture/reports/6/screenshot.png')
  fs.mkdirSync(path.dirname(half)); fs.writeFileSync(half, pictures[0].subarray(0, 700_000))
  const wanted = pictures.map(sha).sort(), full = () => good().filter(copy => seen(path.join(copies, copy)).length === 5)
  await until('the pictures are in a copy', () => full().length)
  assert.ok(good().every(copy => !fs.existsSync(path.join(copies, copy, 'fixture/reports/6'))))
  for (let i = 0; full().length < 10; i++) {
    const had = good().length
    record('person:owner', { kind: 'voyage', body: { title: 'Reminders ' + i, scope: 'ship', status: 'open' } })
    await until('one more copy', () => good().length > had)
  }
  assert.equal(await me.quit(), 0)
  assert.doesNotMatch(me.child.err, /No copy was made/)
  // Beside the stores themselves, ten copies take the room of the pictures once and not ten times.
  execFileSync('/bin/sync')
  const { blocks, bfree, bsize } = fs.statfsSync(copies), stores = good().reduce((sum, copy) => sum + fs.statSync(path.join(copies, copy, 'fleet.sqlite')).size, 0)
  assert.ok((blocks - bfree) * bsize - stores < 25_000_000, `${blocks - bfree} blocks of ${bsize}, and ${stores} in stores`)
  // Every copy has each picture that its store has a record of, whole, and no other.
  for (const copy of good()) {
    const recorded = held(path.join(copies, copy, 'fleet.sqlite'), `SELECT path AS x FROM attachments WHERE kind = 'screenshot'`)
    const at = path.join(copies, copy, 'fixture/reports'), there = names(at).flatMap(n => names(path.join(at, n)).map(file => `reports/${n}/${file}`))
    assert.deepEqual(there.sort(), recorded.sort(), copy)
    for (const n of names(at)) assert.ok(pictures[n - 1].equals(fs.readFileSync(path.join(at, n, 'screenshot.png'))), copy)
  }
  await does('prepare')
  assert.deepEqual(seen(base), wanted); assert.ok(!fs.existsSync(half))
  // One whose picture is not what was copied is a damaged copy.
  const last = path.join(copies, good().at(-1))
  fs.appendFileSync(path.join(last, 'fixture/reports/1/screenshot.png'), 'x')
  assert.match(await does('copies'), /damaged/)
  fs.rmSync(base, { recursive: true })
  me = await open(); await me.list(); assert.equal(await me.quit(), 0)
  assert.deepEqual(seen(base), wanted)
  // One that is gone or cut short is named.
  const lame = path.join(base, 'fixture/reports/2/screenshot.png'), whole = fs.readFileSync(lame)
  fs.truncateSync(lame, 1000)
  me = await open(); await until('it is named', () => /Not in this copy:\n\s+fixture\/reports\/2\/screenshot\.png, which is missing or is not the size/.test(me.child.err)); await me.list(); assert.equal(await me.quit(), 0)
  fs.writeFileSync(lame, whole)
  await does('stop'); eject()
})
it('0. what the app keeps beside the store comes through a new build, going back and the copies, byte for byte', async () => {
  const crew = path.join(base, 'fixture.crew-hosts/marlotte'), hex = c => c.repeat(64), id = '0b0a7f0e-1111-4222-8333-444455556666'
  const files = { ...Object.fromEntries(['choices', 'sections', 'blocks', 'away', 'sidebar', 'attention', 'beside'].flatMap(file => [file, file + '-unread-1798153669681']).map(file => ['../../test/records/' + file, 'his ' + file])), 'presses-v1.jsonl': '["desktop-1","sha"]\n["desktop-cut', 'merges-v1.jsonl': '["on","voyage","main"]\n', 'first-mate.own.json': 'a conversation', 'first-mate-messages.own.json': 'what became of its messages', 'engineer-messages.own.json': 'and of these', ['page-drafts-v1/' + id + '.place.json']: '{"ship":"marlotte"}', ['page-permits-v1/' + id + '.json']: '["x"]',
    [`thread-posts-v1-marlotte/${hex('a')}-${hex('b')}.json`]: 'a post', ['claim-attempts-v1-marlotte/rq_' + '0'.repeat(26)]: '' }
  await does('prepare')
  const keep = more => { for (const [file, text] of Object.entries(files)) { fs.mkdirSync(path.dirname(path.join(crew, file)), { recursive: true, mode: 0o700 }); fs.writeFileSync(path.join(crew, file), text && text + more, { mode: 0o600 }) } }
  const same = (at, more) => { for (const [file, text] of Object.entries(files)) assert.equal(fs.readFileSync(path.join(at, 'fixture.crew-hosts/marlotte', file), 'utf8'), text && text + more, file) }
  // The store has to be there before anything is copied.
  const me = await open(); await me.list(); assert.equal(await me.quit(), 0)
  keep('one'); await does('stop')
  const early = good().at(-1)
  same(path.join(copies, early), 'one')
  keep('two'); await does('prepare')
  same(base, 'two'); same(path.join(copies, good().at(-1)), 'two')
  await does('restore', early)
  same(base, 'one')
  assert.ok(aside().map(entry => path.join(trials, entry, 'fixture.crew-hosts/marlotte/presses-v1.jsonl')).some(file => fs.existsSync(file) && fs.readFileSync(file, 'utf8').endsWith('two')))
})
it('0. a file that nothing here knows stops a new build before anything is changed, and copies go on without it', async () => {
  const me = await open(); await me.write('A', 'One'); await me.save()
  // What the app itself makes is all known.
  assert.doesNotMatch(me.child.err, /doesn’t know/)
  const strange = path.join(base, 'fixture.crew-hosts/marlotte/made-up-v1/words.json')
  fs.mkdirSync(path.dirname(strange)); fs.writeFileSync(strange, 'Something of his')
  await until('it is in the log', () => /Not in this copy:\n.*made-up-v1\/words\.json, which scripts.try-marlotte doesn’t know/.test(me.child.err))
  const had = good().length
  await me.write('B', 'Two'); await me.save()
  await until('a copy', () => good().length > had && revisions(path.join(copies, good().at(-1), 'fleet.sqlite')).length === 2)
  assert.equal(await me.quit(), 0)
  assert.equal(me.child.err.split('Not in this copy').length, 2)
  const was = changes(base), all = good()
  for (const command of [['prepare'], ['restore', all[0]]]) {
    const { code, said } = await run(...command)
    assert.notEqual(code, 0); assert.ok(said.includes(strange), said); assert.match(said, /Nothing was changed/)
    assert.equal(changes(base), was); assert.deepEqual([good(), aside()], [all, []])
  }
  const again = await open(); assert.match(await again.rows(), /\bB\b/); assert.equal(await again.quit(), 0)
  // An app that has to be made again is, and the folder with the file stays.
  fs.rmSync(path.join(base, 'hidden'), { recursive: true })
  const mended = await open(); assert.match(await mended.rows(), /\bB\b/); assert.equal(await mended.quit(), 0)
  await does('prepare'); await does('prepare')
  assert.ok(aside().some(entry => fs.existsSync(path.join(trials, entry, 'fixture.crew-hosts/marlotte/made-up-v1/words.json'))))
})
for (const [when, seen] of [['at once', false], ['once it has come back as not recorded', true]]) it(`0. an answer cut off by a kill is there to send again in a new build made ${when}`, async () => {
  const words = 'Only those who asked'
  let me = await open(); await me.list()
  record('person:owner', { kind: 'voyage', body: { title: 'Reminders', scope: 'ship', status: 'open' } })
  // A choice from First mate would be a quiz.
  const asked = record('agent:engineer', { kind: 'decision', body: { question: 'Who?', options: ['Everyone', 'Nobody'], status: 'requested', waiting_on: 'owner' } })
  const id = asked.entry ?? asked.id, box = `form[data-answer="${id}"] textarea`, press = `button[data-sitting="${id}"][data-sitting-action="answer"]`
  const crew = path.join(base, 'fixture.crew-hosts/marlotte')
  const actions = () => names(crew).filter(name => name.startsWith('sitting-')).flatMap(name => JSON.parse(fs.readFileSync(path.join(crew, name, 'pending.json'))).actions)
  const show = async () => { await me.click('nav [data-place=home]'); await me.click(`[data-home-needs] [data-notice="${id}"]`); await me.click(box) }
  await show(); await me.type(words)
  // Its Engine doesn't answer, so the answer is on its way when everything is killed.
  const engine = spawnSync('/bin/ps', ['-axo', 'pid=,command='], { encoding: 'utf8' }).stdout.split('\n').map(line => /^\s*(\d+) (.*)$/.exec(line)).find(found => found?.[2].startsWith(path.join(base, 'marlotte-fleetd')))[1]
  process.kill(Number(engine), 'SIGSTOP')
  await me.click(press); await until('it is on its way', () => actions().some(a => a.state === 'sending'))
  sweep(); await wait(500)
  const back = async () => { me = await open(); await show(); await me.until(`/Not recorded/.test(document.querySelector('form[data-answer="${id}"] [data-sitting-state=refused]')?.textContent)`) }
  if (seen) { await back(); assert.equal(await me.quit(), 0); assert.deepEqual(actions().map(a => a.state), ['refused']) }
  await does('prepare')
  await back()
  assert.equal(await me.evaluate(`document.querySelector(${JSON.stringify(box)}).value`), words)
  await me.click(press); await until('it is recorded', () => held(store, ENTRIES).some(body => body.includes(words) && body.includes('resolved')))
  assert.equal(await me.quit(), 0)
})
it('0. an answer that has not reached the Engine comes through a new build and going back, and is then recorded', async () => {
  let me = await open(); await me.list()
  record('person:owner', { kind: 'voyage', body: { title: 'Reminders', scope: 'ship', status: 'open' } })
  const asked = record('agent:first-mate', { kind: 'decision', body: { question: 'Who?', options: ['Everyone', 'Nobody'], status: 'requested', waiting_on: 'owner' } })
  assert.equal(await me.quit(), 0); await does('stop')
  const crew = path.join(base, 'fixture.crew-hosts/marlotte'), file = path.join(crew, names(crew).find(name => name.startsWith('sitting-')), 'pending.json')
  // As the app leaves it when the Engine is away.
  const input = { voyage: 'reminders', kind: 'decision', level: 'recorded', supersedes: asked.entry ?? asked.id, body: { question: 'Who?', resolution: 'Everyone', status: 'resolved', source: 'owner in the desktop' } }
  const leave = state => fs.writeFileSync(file, JSON.stringify({ version: 1, actions: [{ key: 'desktop-' + key(), target: input.supersedes, input, state, at: new Date().toISOString() }] }))
  leave('held')
  await does('stop')
  const at = () => { const here = names(crew).filter(name => name.startsWith('sitting-')); assert.equal(here.length, 1); return path.join(crew, here[0], 'pending.json') }
  const sound = fs.readFileSync(file), early = good().at(-1)
  for (const command of [['prepare'], ['restore', early]]) {
    const before = at(); await does(...command)
    assert[command[0] === 'prepare' ? 'notEqual' : 'equal'](at(), before); assert.deepEqual(fs.readFileSync(at()), sound)
  }
  const file2 = at(), all = good(), kept = aside()
  // One that can't be read is named, and moving it is enough.
  const away = path.join(HOME, 'pending.json')
  for (const bytes of ['', '{"version":1,', '{"version":1}']) {
    fs.writeFileSync(file2, bytes)
    const { code, said } = await run('prepare')
    assert.notEqual(code, 0); assert.ok(said.includes(`mv '${file2}' `), said); assert.match(said, /can’t be read.*Nothing was changed/s)
    assert.equal(fs.readFileSync(file2, 'utf8'), bytes); assert.deepEqual([good(), aside()], [all, kept])
  }
  fs.renameSync(file2, away)
  me = await open(); await me.list(); assert.equal(await me.quit(), 0)
  fs.writeFileSync(file2, sound)
  me = await open()
  await until('it is recorded', () => JSON.parse(fs.readFileSync(file2)).actions.every(a => a.state === 'recorded'))
  assert.ok(held(store, ENTRIES).some(body => body.includes('Everyone') && body.includes('resolved')))
  await me.list(); assert.equal(await me.quit(), 0)
  await does('prepare')
})
it('0. a damaged or older store is refused beside copies of the script before this one, and kept', async () => {
  let me = await open(); await me.write('Early', 'One'); await me.save(); assert.equal(await me.quit(), 0)
  const early = path.join(HOME, 'before.sqlite')
  fs.copyFileSync(store, early)
  me = await open(); await me.write('Late', 'Two'); await me.save(); assert.equal(await me.quit(), 0)
  const forget = () => { for (const copy of good()) { const at = path.join(copies, copy, 'manifest.json'), { recorded, ...rest } = JSON.parse(fs.readFileSync(at)); fs.writeFileSync(at, JSON.stringify(rest)) } }
  forget(); fs.copyFileSync(early, store)
  assert.match(await does('prepare'), /The folder it replaces is kept/)
  assert.deepEqual(revisions(store).sort(), ['Early', 'Late']); assert.equal(aside().length, 1)
  forget(); fs.writeFileSync(store, 'not a store'.repeat(1000))
  assert.match(await does('prepare'), /The folder it replaces is kept/)
  assert.deepEqual(revisions(store).sort(), ['Early', 'Late'])
  assert.ok(aside().some(entry => fs.readFileSync(path.join(trials, entry, 'fixture/fleet.sqlite'), 'latin1').startsWith('not a store')))
})
it('0. an upgrade that loses or changes anything is undone, and the folder one replaces is kept', async () => {
  await talk('Said')
  const me = await open(); await me.write('A', 'One'); await me.save()
  record('person:owner', { kind: 'voyage', body: { title: 'Reminders', scope: 'ship', status: 'open' } })
  assert.equal(await me.quit(), 0); await does('stop')
  const engine = path.join(kept, 'parts/marlotte-fleetd'), real = fs.readFileSync(engine), inode = fs.statSync(base).ino, had = held(store, ENTRIES)
  const upgrades = sql => fs.writeFileSync(engine, `#!/bin/sh\n[ "$1" = upgrade ] && exec /usr/bin/sqlite3 "$3/fleet.sqlite" "${sql}"\nexit 1\n`)
  const free = 'DROP TRIGGER voyage_entries_never_change; DROP TRIGGER voyage_entries_never_go;'
  try {
    for (const [sql, table] of [[`DROP TRIGGER crew_message_never_changes; UPDATE crew_message SET body = 'Other'`, 'a message (crew_message)'], [free + 'DELETE FROM voyage_entries', 'voyage_entries'], [free + `UPDATE voyage_entries SET body = '{}'`, 'voyage_entries'],
      ['DELETE FROM receipts', 'receipts'], ['DROP TABLE settings', 'settings'], ['ALTER TABLE receipts DROP COLUMN rule', 'receipts']]) {
      upgrades(sql)
      const { code, said } = await run('prepare')
      assert.notEqual(code, 0, sql); assert.match(said, /The upgrade lost or changed a/, sql); assert.ok(said.includes(table), said)
      assert.equal(fs.statSync(base).ino, inode); assert.deepEqual(held(store, ENTRIES), had); assert.deepEqual(aside(), [])
    }
    upgrades('PRAGMA user_version = 99; CREATE TABLE later (x)')
    assert.match(await does('prepare'), /The folder it replaces is kept at/)
    assert.equal(aside().length, 1); assert.match(aside()[0], /-kept-\d+$/)
    assert.equal(fs.statSync(path.join(trials, aside()[0])).ino, inode)
    assert.deepEqual(held(store, ENTRIES), had)
  } finally { fs.writeFileSync(engine, real) }
})
it('1. one command at a time, and a refused one says what is running and what to do', async () => {
  const preparing = start('prepare')
  await wait(400)
  const early = await run('open')
  assert.notEqual(early.code, 0); assert.match(early.said, /is being built.*Wait for it to finish/)
  assert.equal(await preparing.ended, 0, preparing.err)

  const both = [start('open'), start('open')]
  const first = await Promise.race(both.map(child => child.ended.then(() => child)))
  assert.match(first.err, /already opening|is open/)
  const other = both.find(child => child !== first)
  await until('the other opened', () => other.out.includes('"ready":true'))
  other.stdin.write(JSON.stringify({ id: 1, step: 'quit' }) + '\n')
  assert.equal(await other.ended, 0, other.err)

  const me = await open(), inode = fs.statSync(base).ino
  await me.write('Watch', 'First words'); await me.save()
  for (const args of [['prepare'], ['open'], ['restore', good()[0]]]) {
    const { code, said } = await run(...args)
    assert.notEqual(code, 0); assert.match(said, /Marlotte is open\. Quit it first, or run: .*stop/)
  }
  assert.equal(fs.statSync(base).ino, inode)
  await me.type(' and the last ones'); await me.save()
  assert.equal(await me.quit(), 0)
  assert.equal(revisions(store).length, 2)
})

it('1. the lock goes with a holder that is killed, and what it left running is closed first', async () => {
  const me = await open()
  await me.write('Watch', 'Kept only as a draft')
  await me.kill()
  const again = await open()
  assert.match(await again.rows(), /Watch/)
  assert.equal(await again.quit(), 0)
  const preparing = start('prepare')
  await until('it holds the lock', () => fs.existsSync(path.join(kept, 'lock')) && fs.readFileSync(path.join(kept, 'lock'), 'utf8').startsWith('prepare'))
  preparing.kill('SIGKILL'); await preparing.ended
  await does('prepare')
})

it('1. the process that open leaves behind holds the lock until the window closes', async () => {
  // Without --hidden. In place of the app is a program that shows nothing.
  const app = path.join(base, 'real/Marlotte Development.app'), main = path.join(app, 'Contents/MacOS/Marlotte Development')
  fs.rmSync(main)
  fs.writeFileSync(main, '#!/bin/bash\nexec -a "$0 --type=renderer" /bin/sleep 1000\n', { mode: 0o755 })
  execFileSync('/usr/bin/codesign', ['--force', '--sign', '-', app], { stdio: 'ignore' })
  const plain = (...args) => { const done = spawnSync(process.execPath, [script, ...args, '--name', name], { env, encoding: 'utf8' }); return { code: done.status, said: done.stdout + done.stderr } }
  for (const end of ['stop', 'kill']) {
    const opened = plain('open')
    assert.equal(opened.code, 0, opened.said); assert.match(opened.said, /Marlotte is open/)
    assert.match(plain('open').said, /Marlotte is open\. Quit it first/)
    assert.match(plain('prepare').said, /Marlotte is open\. Quit it first/)
    if (end === 'kill') process.kill(Number(fs.readFileSync(path.join(kept, 'lock'), 'utf8').split(' ')[1]), 'SIGKILL')
    const stopped = plain('stop')
    assert.equal(stopped.code, 0, stopped.said); assert.match(stopped.said, /Stopped\. The last copy/)
    assert.ok(!spawnSync('/bin/ps', ['-axo', 'command='], { encoding: 'utf8' }).stdout.includes(base + '/'))
  }
  assert.notEqual(plain('keep').code, 0)
})

const STOPPED = 'Marlotte has stopped saving. Copy your text before you quit.'
for (const [what, remove] of [['the store', () => { for (const end of ['', '-wal', '-shm']) fs.rmSync(store + end, { force: true }) }], ['the whole folder', () => fs.renameSync(base, base + '-moved')]])
  it(`2. ${what} deleted under the window: it stays open with the words, says so, and only the owner can quit it`, async () => {
    const me = await open()
    await me.write('Watch', 'Saved words'); await me.save()
    await until('a copy', () => good().some(copy => revisions(path.join(copies, copy, 'fleet.sqlite')).length === 1), 1400)
    await me.type(' and newer ones'); await me.save()
    remove()
    await me.told(STOPPED)
    assert.match(me.child.err, /Marlotte has stopped saving/)
    await me.type(' typed after')
    await wait(1500)
    assert.equal(await me.status(), STOPPED)
    for (let i = 0; i < 2; i++) {
      const { code, said } = await run('stop')
      assert.notEqual(code, 0); assert.match(said, /still open\. It may have words it can’t save\. Copy them out, then quit its window\./)
    }
    assert.equal(await me.evaluate(`document.querySelector('[data-words]').textContent`), 'Saved words and newer ones typed after')
    assert.deepEqual(await me.step('questions'), [])
    assert.doesNotMatch(await me.evaluate(`document.querySelector('section.pages').innerText`), /\bSave\b|Discard draft/)
    await me.list(); await me.told(STOPPED)
    await me.step('quit')
    await until('asked', async () => (await me.step('questions')).length === 1)
    assert.equal(await me.status(), STOPPED)
    // It says why in the log, and not to him.
    assert.match(me.child.err, /(moved or deleted|The store is gone)[^]*Marlotte has stopped saving Everything up to \d.* is safe\. The window stays open/)
    await me.step('answer', 1)
    assert.notEqual(await me.quit(), 0)
    const again = await open()
    assert.match(again.child.out, /Putting (it|Marlotte) back/)
    assert.match(await again.rows(), /Watch/)
    assert.equal(await again.quit(), 0)
  })

it('2. words that cannot be kept survive every stop', async () => {
  const me = await open()
  await me.write('Watch', 'Saved words'); await me.save()
  fs.chmodSync(drafts, 0o500)
  await me.type(' and newer ones'); await me.told('Not saved, and Marlotte couldn’t keep a draft')
  for (let i = 0; i < 2; i++) assert.match((await run('stop')).said, /words it can’t save/)
  fs.chmodSync(drafts, 0o700)
  await does('stop')
  // Once they can be kept, the stop saves them, and leaves no draft.
  const db = new DatabaseSync(store, { readOnly: true })
  try { assert.match(db.prepare('SELECT content FROM page_version').all().at(-1).content, /Saved words and newer ones/) } finally { db.close() }
  assert.deepEqual(names(drafts), [])
})

it('2. a quit asks when the words in the composer cannot be kept', async () => {
  const me = await open()
  await me.list()
  const folder = path.join(base, 'test/records/draft')
  fs.chmodSync(folder, 0o500)
  try {
    await me.evaluate(`(() => { const t = document.querySelector('.private textarea'); t.value = 'Ask Ana'; t.dispatchEvent(new Event('input')) })()`)
    await wait(1500)
    assert.equal(await me.evaluate('window.unkept()'), true)
    await me.step('quit')
    await until('asked', async () => (await me.step('questions')).length === 1)
    assert.equal(me.child.exitCode, null)
    await me.step('answer', 1)
    assert.equal(await me.quit(), 0)
  } finally { fs.chmodSync(folder, 0o700) }
})

it('2. a full disk: he is told once, writing goes on, nothing partial stays, and copies start again', async () => {
  const file = path.join(HOME, 'small.dmg')
  execFileSync('/usr/bin/hdiutil', ['create', '-quiet', '-size', '24m', '-fs', 'HFS+', '-volname', name, file])
  execFileSync('/usr/bin/hdiutil', ['attach', '-quiet', '-nobrowse', '-owners', 'on', '-mountpoint', copies, file])
  image = file
  const old = path.join(copies, '.partial-6f0d5a7e-0000-4000-8000-000000000000'), theirs = path.join(copies, '.partial-mine')
  fs.mkdirSync(old); fs.mkdirSync(theirs)
  const me = await open()
  assert.ok(!fs.existsSync(old) && fs.existsSync(theirs))
  await until('a first copy', () => good().some(copy => /T/.test(copy)), 1400)
  const filler = path.join(copies, 'filler'), fd = fs.openSync(filler, 'w'), count = () => good().filter(copy => /T/.test(copy)).length
  for (const size of [1 << 20, 4096]) try { for (;;) fs.writeSync(fd, Buffer.alloc(size, 1)) } catch (error) { assert.equal(error.code, 'ENOSPC') }
  fs.closeSync(fd)
  const had = count()
  await me.write('Watch', 'Written on a full disk'); await me.save()
  await until('told', () => /can’t back up your writing Last backup: \d.*Marlotte keeps trying\. Your disk is full, so new words may not save\. Make room now\./.test(me.child.err), 1400)
  await wait(5000)
  assert.equal(me.child.err.split('can’t back up your writing').length, 2)
  assert.equal(count(), had)
  assert.deepEqual(names(copies).filter(entry => entry.startsWith('.partial')), ['.partial-mine'])
  fs.rmSync(filler)
  await until('a copy again', () => count() > had, 1400)
  assert.equal(await me.quit(), 0)
  eject()
})

it('3. a store put back to an earlier time is not taken for the newest', async () => {
  let me = await open()
  await me.write('Early', 'One'); await me.save(); assert.equal(await me.quit(), 0)
  const early = path.join(HOME, 'early.sqlite')
  fs.copyFileSync(store, early)
  me = await open(); await me.write('Late', 'Two'); await me.save(); await me.write('Unsaved', 'Three'); assert.equal(await me.quit(), 0)
  fs.copyFileSync(early, store)
  me = await open()
  assert.match(me.child.out, /older than the last copy/)
  const rows = await me.rows()
  for (const title of ['Early', 'Late', 'Unsaved']) assert.match(rows, new RegExp(title))
  assert.equal(await me.quit(), 0)
  assert.equal(aside().length, 1)
})

it('3. a command killed while it lays the folder down loses no draft', async () => {
  let me = await open()
  await me.write('Page', 'One'); await me.save(); await me.write('Unsaved', 'Two'); assert.equal(await me.quit(), 0)
  // By hand, at the worst moment: the store is down and the drafts are not.
  fs.rmSync(drafts, { recursive: true }); fs.rmSync(ready)
  me = await open(); assert.match(await me.rows(), /Unsaved/); assert.equal(await me.quit(), 0)
  // And for real.
  const preparing = start('prepare')
  const inode = fs.statSync(base).ino
  await until('the store is laid', () => fs.statSync(base, { throwIfNoEntry: false })?.ino !== inode && fs.existsSync(store), 2000)
  preparing.kill('SIGKILL'); await preparing.ended
  assert.ok(!fs.existsSync(ready))
  me = await open(); assert.match(await me.rows(), /Unsaved/); assert.equal(await me.quit(), 0)
  assert.deepEqual(aside(), [])
})

it('4. a clock set back does not lengthen names or change which copy is newest', async () => {
  let me = await open(); await me.write('A', 'One'); await me.save(); assert.equal(await me.quit(), 0)
  const last = good().at(-1)
  fs.renameSync(path.join(copies, last), path.join(copies, last.replace(/\d{4}-/.exec(last.replace(/^copy-\d+-/, ''))[0], '2099-')))
  for (const title of ['B', 'C', 'D']) { me = await open(); await me.write(title, title); await me.save(); assert.equal(await me.quit(), 0) }
  assert.ok(good().every(copy => copy.length === last.length), good().join(' '))
  assert.deepEqual(revisions(path.join(copies, good().at(-1), 'fleet.sqlite')).sort(), ['A', 'B', 'C', 'D'])
})

it('5. an upgrade that adds a column does not stop prepare', async () => {
  const me = await open(); await me.write('A', 'One'); await me.save(); assert.equal(await me.quit(), 0)
  const engine = path.join(kept, 'parts/marlotte-fleetd'), real = fs.readFileSync(engine)
  fs.writeFileSync(engine, `#!/bin/sh\n[ "$1" = upgrade ] && exec /usr/bin/sqlite3 "$3/fleet.sqlite" "ALTER TABLE page_version ADD COLUMN extra TEXT"\nexit 1\n`)
  try { await does('prepare') } finally { fs.writeFileSync(engine, real) }
  assert.deepEqual(revisions(store), ['A'])
})

it('damaged copies do not stop a good store from opening', async () => {
  let me = await open(); await me.write('A', 'One'); await me.save(); assert.equal(await me.quit(), 0)
  for (const copy of good()) fs.appendFileSync(path.join(copies, copy, 'fleet.sqlite'), 'x')
  me = await open(); assert.match(await me.rows(), /\bA\b/); assert.equal(await me.quit(), 0)
  assert.match(await does('copies'), /1 saved versions, 0 drafts/)
})

it('where First mate works outlives a prepare, a lost folder and a restore', async () => {
  // Written here as the app keeps it. What was said is in the store, with the Pages.
  const file = path.join(base, 'fixture.crew-hosts/marlotte/own-project.json')
  const keep = project => fs.writeFileSync(file, JSON.stringify({ project }), { mode: 0o600 })
  const shows = async () => {
    const me = await open(), out = await me.evaluate(`window.offlineVoyage.crew.own.page('first-mate').then(p => p.project ?? null)`)
    assert.equal(await me.quit(), 0)
    return out
  }
  // This Ship is this repository, so it starts in the main checkout.
  assert.equal(await shows(), path.dirname(execFileSync('git', ['rev-parse', '--path-format=absolute', '--git-common-dir'], { cwd: root, encoding: 'utf8' }).trim()))
  keep('/tmp/one')
  assert.equal(await shows(), '/tmp/one')
  const early = good().at(-1)
  keep('/tmp/two')
  await does('prepare')
  assert.equal(await shows(), '/tmp/two')
  fs.rmSync(base, { recursive: true })
  assert.equal(await shows(), '/tmp/two')
  await does('restore', early)
  assert.equal(await shows(), '/tmp/one')
})

// Zeroes one packed file where it lies, as an archive cut short reads.
const zero = (archive, file) => {
  const bytes = fs.readFileSync(archive), { offset, size } = JSON.parse(bytes.toString('utf8', 16, 16 + bytes.readUInt32LE(12))).files[file]
  const from = 8 + bytes.readUInt32LE(4) + Number(offset)
  fs.writeFileSync(archive, bytes.fill(0, from, from + size))
}
it('a damaged app is never handed over by packaging, nor opened', async () => {
  let me = await open(); await me.write('A', 'One'); await me.save(); assert.equal(await me.quit(), 0)
  const app = path.join(base, 'hidden/Marlotte Development.app'), archive = path.join(app, 'Contents/Resources/app.asar')
  zero(archive, 'journal.cjs')
  execFileSync('/usr/bin/codesign', ['--force', '--sign', '-', app], { stdio: 'ignore' })
  assert.equal(spawnSync('/usr/bin/codesign', ['--verify', '--deep', '--strict', app]).status, 0, 'its signature holds, so only its files can tell')
  me = await open()
  assert.match(me.child.out, /The Marlotte app in .* is damaged: journal\.cjs is not what was packed\. Making it again: 1 saved versions, 0 drafts\./)
  assert.match(await me.rows(), /\bA\b/); assert.equal(await me.quit(), 0)
  // The packing tool, in this test's own copy, damages what it has just written.
  const tool = require.resolve('@electron/asar', { paths: [path.join(kept, 'packaging/tools')] }), text = fs.readFileSync(tool, 'utf8')
  fs.writeFileSync(tool, text + `
const pack = exports.createPackage
exports.createPackage = async (from, to) => { const out = await pack(from, to); await require('node:stream/promises').finished(out); (${zero})(to, 'journal.cjs'); return out }
`.replace('=> {', '=> { const fs = require("node:fs");'))
  try {
    zero(archive, 'journal.cjs')
    const { code, said } = await run('open')
    assert.notEqual(code, 0); assert.match(said, /The packaged app is damaged: journal\.cjs is not what was packed/)
  } finally { fs.writeFileSync(tool, text) }
  me = await open(); assert.match(await me.rows(), /\bA\b/); assert.equal(await me.quit(), 0)
})

it('an app that was never made, or that can’t be read, is not called damaged, and no draft or saved version is lost', async () => {
  // The app saves a Page as it closes, so the draft that is not saved is put there by hand.
  let me = await open(); await me.write('A', 'One')
  const draft = fs.readFileSync(path.join(drafts, names(drafts).find(file => /^[0-9a-f-]{36}\.json$/.test(file))), 'utf8').replace('One', 'Not saved')
  await me.save(); assert.equal(await me.quit(), 0)
  assert.match(draft, /Not saved/); assert.deepEqual(names(drafts), [])
  const file = '0b0a7f0e-1111-4222-8333-444455556661.json'; fs.writeFileSync(path.join(drafts, file), draft, { mode: 0o600 })
  const archive = path.join(base, 'hidden/Marlotte Development.app/Contents/Resources/app.asar')
  const whole = at => { assert.deepEqual(revisions(path.join(at, 'fixture/fleet.sqlite')), ['A']); assert.equal(fs.readFileSync(path.join(at, 'fixture.crew-hosts/marlotte/page-drafts-v1', file), 'utf8'), draft) }
  // Prepared without --hidden, then opened with it: its own app was never made.
  const made = spawnSync(process.execPath, [script, 'prepare', '--name', name], { env, encoding: 'utf8' })
  assert.equal(made.status, 0, made.stdout + made.stderr); assert.ok(!fs.existsSync(archive)); whole(base)
  const first = fs.statSync(base).ino, set = () => aside().find(entry => fs.statSync(path.join(trials, entry)).ino === first)
  me = await open()
  assert.match(me.child.out, /There is no app for --hidden in .*\. Making it: 1 saved versions, 1 drafts\./); assert.doesNotMatch(me.child.out, /damaged|can’t be/)
  assert.equal((await me.rows()).match(/\bA\b/g).length, 2); assert.equal(await me.quit(), 0)
  whole(base); whole(path.join(trials, set()))
  // There, but it can't be read: it is left alone, by every command that would use it.
  const { ino } = fs.statSync(base), beside = aside()
  fs.chmodSync(archive, 0)
  for (const args of [['open'], ['restore', good().at(-1)], ['back']]) {
    const { code, said } = await run(...args)
    assert.notEqual(code, 0); assert.match(said, /can’t be checked: EACCES.*nothing was changed.*prepare --name/s)
    assert.equal(fs.statSync(base).ino, ino); assert.deepEqual(aside(), beside)
  }
  // A new app is the way out of that. With a file that nothing here knows it is refused, in words that are so.
  const strange = path.join(base, 'fixture.crew-hosts/marlotte/what.json'); fs.writeFileSync(strange, '{}')
  const refused = await run('prepare')
  assert.notEqual(refused.code, 0); assert.match(refused.said, /doesn’t know.*Nothing was changed\. Its app can’t be checked, so it doesn’t open now: EACCES.*what\.json/s); assert.doesNotMatch(refused.said, /still opens/)
  assert.equal(fs.statSync(base).ino, ino); assert.deepEqual(aside(), beside); fs.rmSync(strange)
  await does('prepare')
  const earlier = path.join(trials, aside().find(entry => fs.statSync(path.join(trials, entry)).ino === ino)), { ino: anew } = fs.statSync(base)
  whole(base); whole(earlier)
  // The one it replaced can't be gone back to while its app can't be read. It is named, and stays the one to go back to.
  const back = await run('back')
  assert.notEqual(back.code, 0); assert.ok(back.said.includes(`The folder is ${earlier}.`), back.said); assert.match(back.said, /earlier folder can’t be checked: EACCES.*app\.asar/s); assert.doesNotMatch(back.said, /prepare/)
  assert.equal(fs.statSync(base).ino, anew)
  fs.chmodSync(path.join(earlier, path.relative(base, archive)), 0o644)
  await does('back'); assert.equal(fs.statSync(base).ino, ino); whole(base)
  me = await open(); assert.doesNotMatch(me.child.out, /Making|Putting/); assert.equal(await me.quit(), 0); assert.equal(fs.statSync(base).ino, ino)
  // The app is there without its archive, beside a file that nothing here knows.
  fs.rmSync(archive); fs.writeFileSync(path.join(base, 'fixture.crew-hosts/marlotte/what.json'), '{}')
  me = await open()
  assert.match(me.child.out, /is damaged: its archive is not there\. Making it again: 1 saved versions, 1 drafts\./); assert.match(me.child.out, /Only in the folder it replaces.*what\.json/s)
  assert.equal(await me.quit(), 0); whole(base)
  const last = path.join(trials, aside().find(entry => fs.statSync(path.join(trials, entry)).ino === ino)); whole(last); assert.ok(fs.existsSync(path.join(last, 'fixture.crew-hosts/marlotte/what.json')))
})
it('restore puts an earlier copy back, and what was there stays in copies', async () => {
  let me = await open(); await me.write('A', 'One'); await me.save(); assert.equal(await me.quit(), 0)
  const early = good().at(-1)
  me = await open(); await me.write('B', 'Two'); await me.save(); assert.equal(await me.quit(), 0)
  await does('restore', early)
  assert.deepEqual(revisions(store), ['A'])
  me = await open(); assert.doesNotMatch(await me.rows(), /\bB\b/); assert.equal(await me.quit(), 0)
  assert.ok(good().some(copy => revisions(path.join(copies, copy, 'fleet.sqlite')).length === 2))
})

// Used through the script itself, with only its folder changed, so this is a home really laid there.
async function atOldPath(use) {
  const at = path.join(HOME, 'at-old-path') /* not in the checkout, which then counts as changed */, text = fs.readFileSync(script, 'utf8').replace(/__dirname/g, JSON.stringify(path.join(root, 'scripts'))).replace(/'(\.\.\/desktop\/[^']+)'/g, (_, file) => JSON.stringify(path.join(root, 'scripts', file)))
  fs.writeFileSync(script = at, text.replace(/^const base = .*$/m, `const base = ${JSON.stringify(before)}`))
  const programs = require('./fixtures/programs.cjs')(path.join(kept, 'parts'), HOME)
  try { programs('old', 'new'); await does('prepare'); const me = await open(); await use(me); assert.equal(await me.quit(), 0) } finally { script = path.join(root, 'scripts/try-marlotte'); fs.rmSync(at); programs('new', 'old') }
}
const afresh = () => { for (const at of [base, copies]) fs.rmSync(at, { recursive: true, force: true }) }
// Another Engine's store: two Voyages, one in a Mission, with something said there too. What it was made in
// is removed, and what is here then has the same places in its record as theirs.
const entries = at => { const db = new DatabaseSync(at, { readOnly: true }); try { return db.prepare('SELECT * FROM voyage_entries ORDER BY seq').all().map(row => ({ ...row })) } finally { db.close() } }
const bare = list => list.map(({ seq, ...row }) => row)
const change = (at, sql) => { const db = new DatabaseSync(at); db.exec('DROP TRIGGER IF EXISTS voyage_entries_never_change; ' + sql); db.close() }
// Kept at a path with a space in it.
const from = path.join(HOME, 'Voyages of theirs/crew.sqlite'), other = path.join(HOME, 'other.sqlite')
async function theirs() {
  if (fs.existsSync(from)) return
  const me = await open(); await me.list()
  record('person:owner', { voyage: 'tides', kind: 'voyage', body: { title: 'Tides', scope: 'mission:coast', status: 'open' } })
  const asked = record('agent:first-mate', { voyage: 'tides', kind: 'decision', refs: [{ kind: 'commit', id: '0123abc' }], body: { question: 'Which bay?', options: ['North', 'South'], status: 'requested', waiting_on: 'owner' } })
  record('person:owner', { voyage: 'winds', kind: 'voyage', body: { title: 'Winds', scope: 'ship', status: 'open' } })
  record('person:owner', { voyage: 'tides', kind: 'decision', supersedes: asked.id, body: { question: 'Which bay?', resolution: 'North', status: 'resolved' } })
  await owner('crew.register', { scope, role: 'first-mate', title: 'First mate' })
  await owner('threads.open', { with: [{ ship: 'marlotte', role: 'first-mate' }], subject: 'Not to be brought', scope })
  assert.equal(await me.quit(), 0)
  fs.mkdirSync(path.dirname(from)); fs.copyFileSync(store, from)
  await does('stop'); for (const at of [base, copies]) fs.rmSync(at, { recursive: true, force: true })
  await does('prepare')
}
// What is here: a saved Page, a draft and a Voyage.
async function ours() {
  await theirs()
  const me = await open()
  await me.write('Mine', 'My words'); await me.save(); await me.write('Not sent', 'Draft words')
  record('person:owner', { voyage: 'reminders', kind: 'voyage', body: { title: 'Reminders', scope: 'mission:home', status: 'open' } })
  return me
}
const undo = said => /restore (copy-\S+)/.exec(said)?.[1]

it('bring adds the Voyages of another store beside what is here, once', async () => {
  const rest = 'SELECT (SELECT count(*) FROM events) || (SELECT count(*) FROM receipts) || (SELECT count(*) FROM crew_message) AS x'
  let me = await ours()
  let no = await run('bring', from)
  assert.equal(no.code, 1); assert.match(no.said, /Marlotte is open/)
  // Its Engine alone, left behind, is not ended for this.
  await me.kill(); no = await run('bring', from)
  assert.equal(no.code, 1); assert.match(no.said, /Marlotte is open/)
  await does('stop')
  const words = () => names(drafts).map(file => fs.readFileSync(path.join(drafts, file), 'utf8'))
  const mine = entries(store), others = held(store, rest), draft = words()
  no = await run('bring', path.join(HOME, 'nothing')); assert.equal(no.code, 1); assert.match(no.said, /There is no store/)
  // The same Voyage with something else in it stops it before anything is written.
  fs.copyFileSync(from, other); change(other, `UPDATE voyage_entries SET voyage = 'reminders' WHERE voyage = 'winds'`)
  no = await run('bring', other)
  assert.equal(no.code, 1); assert.match(no.said, /The Voyage reminders is here already, and is not the same/); assert.deepEqual(entries(store), mine)
  assert.match(await does('bring', from), /Added 2 Voyages and 1 Mission, 4 entries in all\..*all that was here is as it was/s)
  assert.deepEqual(entries(store).slice(0, mine.length), mine)
  assert.deepEqual(bare(entries(store).slice(mine.length)), bare(entries(from)))
  assert.deepEqual([held(store, rest), revisions(store), words()], [others, ['Mine'], draft])
  const whole = entries(store)
  assert.match(await does('bring', from), /Nothing was added/); assert.deepEqual(entries(store), whole)
  fs.copyFileSync(from, other); change(other, `UPDATE voyage_entries SET body = replace(body, 'North', 'South') WHERE id = '${entries(from).at(-1).id}'`)
  no = await run('bring', other)
  assert.equal(no.code, 1); assert.match(no.said, /The Voyage tides is here already, and is not the same/); assert.deepEqual(entries(store), whole)
  // The Engine reads them, goes on from them, and a second run after that still adds nothing.
  me = await open()
  record('person:owner', { voyage: 'tides', kind: 'voyage', body: { title: 'Tides, done', status: 'done' } })
  assert.equal(await me.quit(), 0)
  assert.match(await does('bring', from), /Nothing was added/)
  // As it is pasted into a terminal, and then the line that it prints.
  const paste = line => execFileSync('/bin/zsh', ['-fc', line + ' --hidden'], { env, encoding: 'utf8' })
  const undone = await does('copies'), first = undone.split('\n').find(line => /from before Voyages/.test(line)).split(' ')[0]
  await does('restore', first); assert.deepEqual(entries(store), mine)
  const said = paste(`'${script}' bring '${from}' --name ${name}`)
  assert.match(said, /Added 2 Voyages/); assert.deepEqual(entries(store).slice(0, mine.length), mine)
  assert.match(paste(/^To undo it: (.*)$/m.exec(said)[1]), /Put back/); assert.deepEqual(entries(store), mine)
})
it('bring: the copy from before it stays, however many are made after it, and a second run names it again', async () => {
  assert.equal(await (await ours()).quit(), 0)
  const mine = entries(store), before = undo(await does('bring', from)), many = 40
  assert.deepEqual(entries(path.join(copies, before, 'fleet.sqlite')), mine)
  const me = await open(); record('person:owner', { voyage: 'reminders', kind: 'voyage', body: { title: 'More', status: 'open' } }); assert.equal(await me.quit(), 0)
  const last = good().at(-1), later = n => `copy-${String(Number(last.slice(5, 11)) + n).padStart(6, '0')}${last.slice(11)}`
  for (let i = 1; i < many; i++) fs.cpSync(path.join(copies, last), path.join(copies, later(i)), { recursive: true })
  const again = await open(); record('person:owner', { voyage: 'reminders', kind: 'voyage', body: { title: 'And more', status: 'open' } }); assert.equal(await again.quit(), 0)
  assert.ok(!good().includes(last), 'copies are still cleared away')
  assert.ok(good().includes(before), 'the copy from before is there')
  const said = await does('bring', from)
  assert.match(said, /Nothing was added/); assert.equal(undo(said), before)
  assert.match(await does('copies'), new RegExp(before + '.*from before Voyages were added'))
  // Another store that adds nothing has no copy to name.
  fs.copyFileSync(from, other); change(other, `DROP TRIGGER voyage_entries_never_go; DELETE FROM voyage_entries WHERE voyage = 'winds'`)
  assert.equal(undo(await does('bring', other)), undefined)
})
it('bring: an entry that the Engine can’t read stops it, and nothing is left behind', async () => {
  assert.equal(await (await ours()).quit(), 0)
  const mine = entries(store)
  for (const wrong of [`body = '{'`, `body = '{"title":7}'`, `refs = 'x'`]) {
    fs.copyFileSync(from, other); change(other, `UPDATE voyage_entries SET ${wrong} WHERE voyage = 'winds'`)
    const { code, said } = await run('bring', other)
    assert.deepEqual(entries(store), mine, wrong)
    assert.equal(code, 1); assert.match(said, /can’t read the Voyage winds[^]*No Voyage was added/)
  }
  // Nor does a copy stay for one that added nothing.
  assert.doesNotMatch(await does('copies'), /from before/)
  assert.ok(!fs.existsSync(path.join(base, 'bring')))
})
it('going back to a copy needs no build when the app here can read it', async () => {
  assert.equal(await (await ours()).quit(), 0)
  const mine = entries(store), draft = names(drafts), app = path.join(base, 'hidden/src/page.js'), made = fs.readFileSync(app)
  const before = undo(await does('bring', from))
  // The code here is no longer what the app was built from.
  const code = path.join(kept, 'parts/source'), source = fs.readFileSync(code)
  fs.writeFileSync(code, 'other code')
  const said = await does('restore', before)
  assert.doesNotMatch(said, /Building/); assert.match(said, /Put back/)
  assert.deepEqual([entries(store), names(drafts)], [mine, draft]); assert.deepEqual(fs.readFileSync(app), made)
  const me = await open(); assert.match(await me.rows(), /Mine/); assert.equal(await me.quit(), 0)
  assert.match(await does('bring', from), /Added 2 Voyages/)
  fs.writeFileSync(code, source)
})
// What goes wrong in the script itself, one at a time.
const faults = path.join(HOME, 'faults.cjs')
async function failing(what, ...args) {
  fs.writeFileSync(faults, `const fs = require('node:fs'), path = require('node:path'), { DatabaseSync: Db } = require('node:sqlite'), store = ${JSON.stringify(store)}, base = ${JSON.stringify(base)}
if (process.argv[1] === ${JSON.stringify(script)}) {
  const { rmSync, openSync, statfsSync } = fs, { exec, close } = Db.prototype, full = () => Object.assign(Error('ENOSPC: no space left on device'), { code: 'ENOSPC' }), once = () => { if (${what === 'full once'}) gone = false; throw full() }
  let gone = false, added = false, changed = false
  if (${what === 'killed early'}) fs.rmSync = (at, ...rest) => { if (at === path.join(base, 'ready')) process.kill(process.pid, 'SIGKILL'); rmSync(at, ...rest) }
  if (${what === 'killed late'}) fs.rmSync = (at, ...rest) => { if (at === path.join(base, 'filling')) process.kill(process.pid, 'SIGKILL'); rmSync(at, ...rest) }
  if (${/^(killed|full|full once)$/.test(what)}) fs.rmSync = (at, ...rest) => { rmSync(at, ...rest); if (at === store) { if (${what === 'killed'}) process.kill(process.pid, 'SIGKILL'); gone = true } }
  let short = ${what === 'store once'}
  fs.openSync = (at, how, ...rest) => { if (short && at === store && how === 'wx') { short = false; throw full() } if (gone && String(at).startsWith(base) && how !== 'r') once(); return openSync(at, how, ...rest) }
  const { writeFileSync, copyFileSync } = fs
  fs.writeFileSync = (at, ...rest) => { if (gone && String(at).startsWith(base)) once(); return writeFileSync(at, ...rest) }
  if (${what === 'no room'}) fs.statfsSync = at => ({ ...statfsSync(at), bsize: 4096, bavail: 10 })
  Db.prototype.exec = function (sql) { const out = exec.call(this, sql); if (sql === 'COMMIT' && this.location() === store) added = true; return out }
  Db.prototype.close = function () {
    const at = this.location(); close.call(this)
    if (${what === 'changed'} && at === fs.realpathSync(${JSON.stringify(other)}) && !changed) { changed = true; const db = new Db(at); db.exec("DROP TRIGGER voyage_entries_never_change; UPDATE voyage_entries SET body = replace(body, 'Winds', 'Gales')"); close.call(db) }
    if (${what === 'not closed'} && added && at === store) { added = false; throw Error('made up: it did not close') }
  }
}`)
  env.NODE_OPTIONS = '--require ' + faults
  try { return await run(...args) } finally { delete env.NODE_OPTIONS }
}
it('bring says what is so when the store changes under it, or does not close', async () => {
  assert.equal(await (await ours()).quit(), 0)
  const mine = entries(store)
  fs.copyFileSync(from, other)
  let { code, said } = await failing('changed', 'bring', other)
  assert.equal(code, 1); assert.match(said, /changed while it was read[^]*No Voyage was added/); assert.deepEqual(entries(store), mine)
  assert.doesNotMatch(await does('copies'), /from before/);
  ({ code, said } = await failing('not closed', 'bring', from))
  assert.equal(code, 1); assert.match(said, /made up: it did not close\nThe Voyages were added. To undo it:/); assert.doesNotMatch(said, /No Voyage/)
  assert.equal(entries(store).length, mine.length + entries(from).length)
  await does('restore', undo(said)); assert.deepEqual(entries(store), mine)
})
// Voyages added, and then a Page written and an answer that came back as not recorded, which no copy has.
async function since() {
  assert.equal(await (await ours()).quit(), 0)
  const mine = entries(store), before = undo(await does('bring', from))
  const me = await open(); await me.write('After', 'Later words'); await me.save(); assert.equal(await me.quit(), 0)
  const crew = 'fixture.crew-hosts/marlotte', at = path.join(crew, names(path.join(base, crew)).find(name => name.startsWith('sitting-')), 'pending.json')
  const answer = JSON.stringify({ version: 1, actions: [{ key: 'desktop-' + key(), target: 've_1', state: 'refused', reason: 'interrupted', at: new Date().toISOString(),
    input: { voyage: 'reminders', kind: 'decision', level: 'recorded', supersedes: 've_1', body: { question: 'Who?', resolution: 'Those who asked', status: 'resolved', source: 'owner in the desktop' } } }] })
  fs.writeFileSync(path.join(base, at), answer)
  const whole = entries(store), was = () => [entries(store), revisions(store), fs.readFileSync(path.join(base, at), 'utf8')], full = was()
  const held = folder => { assert.deepEqual([entries(path.join(folder, 'fixture/fleet.sqlite')), revisions(path.join(folder, 'fixture/fleet.sqlite')), fs.readFileSync(path.join(folder, at), 'utf8')], full) }
  return { mine, before, whole, was, full, held }
}
it('going back on a full disk changes nothing, or says where everything is', async () => {
  const { before, whole, was, full, held } = await since(), folder = said => /kept until you delete it: (\S+)/.exec(said)[1]
  let { code, said } = await failing('no room', 'restore', before)
  assert.equal(code, 1); assert.match(said, /too full to go back. Nothing was changed. Make \d+ MB of room/); assert.deepEqual(was(), full); assert.deepEqual(aside(), []);
  // The disk fills once it is emptied.
  ({ code, said } = await failing('full', 'restore', before))
  assert.equal(code, 1); assert.match(said, /disk is full. Make room[^]*isn’t whole now[^]*open/); assert.doesNotMatch(said, /ENOSPC/); held(folder(said))
  assert.ok(said.includes(`try-marlotte open --name ${name}`)); assert.ok(said.includes(`${undo(said)} --name ${name}`))
  const me = await open(); assert.match(me.child.out, new RegExp('had been cut off.*' + folder(said))); assert.match(await me.rows(), /After/); assert.equal(await me.quit(), 0)
  assert.deepEqual(entries(store), whole)
})
it('going back after one write that failed leaves all as it was, with what no copy has', async () => {
  const { before, was, full } = await since(), crew = path.join(base, 'fixture.crew-hosts/marlotte'), session = path.join(crew, 'first-mate.session.json')
  // No copy has a session's file, or a key.
  fs.writeFileSync(session, 'a session', { mode: 0o600 })
  const all = () => ['fixture', 'test', 'fixture.crew-hosts/marlotte'].flatMap(dir => fs.readdirSync(path.join(base, dir), { recursive: true, withFileTypes: true })
    .filter(entry => entry.isFile()).map(entry => path.join(entry.parentPath, entry.name))).sort().map(file => [file, sha(fs.readFileSync(file))])
  const those = all(), folders = fs.readdirSync(crew).filter(entry => entry.startsWith('sitting-')).map(entry => fs.statSync(path.join(crew, entry)).ino)
  const { code, said } = await failing('full once', 'restore', before)
  assert.equal(code, 1); assert.match(said, /disk is full[^]*Marlotte is as it was before/); assert.deepEqual(all(), those); assert.deepEqual(was(), full)
  assert.deepEqual(fs.readdirSync(crew).filter(entry => entry.startsWith('sitting-')).map(entry => fs.statSync(path.join(crew, entry)).ino), folders)
  assert.ok(those.some(([file]) => file.includes('/private/'))); assert.ok(!fs.existsSync(path.join(base, 'filling')))
  const me = await open(); assert.doesNotMatch(me.child.out, /cut off|went back|Putting/); assert.match(await me.rows(), /After/); assert.equal(await me.quit(), 0)
})
it('answers from an earlier build go where the app looks, when going back failed first, and none is written over', async () => {
  const crew = path.join(base, 'fixture.crew-hosts/marlotte'), folders = () => names(crew).filter(name => name.startsWith('sitting-'))
  const pending = name => path.join(crew, name, 'pending.json'), all = () => folders().filter(name => fs.existsSync(pending(name))).map(name => fs.readFileSync(pending(name), 'utf8')).sort()
  const answer = words => JSON.stringify({ version: 1, actions: [{ key: 'desktop-' + key(), target: 've_' + words, state: 'refused', at: new Date().toISOString(),
    input: { voyage: 'reminders', kind: 'decision', level: 'recorded', supersedes: 've_' + words, body: { question: 'Who?', resolution: words, status: 'resolved', source: 'owner in the desktop' } } }] })
  assert.equal(await (await ours()).quit(), 0)
  const [first] = folders(), one = answer('one'), two = answer('two')
  fs.writeFileSync(pending(first), one); await does('stop')
  const with1 = good().at(-1)
  await does('prepare')
  const [mine] = folders(); assert.notEqual(mine, first); assert.deepEqual(all(), [one])
  // Only the write of the store fails, once the answer is back in the folder it came from.
  const { code, said } = await failing('store once', 'restore', with1)
  assert.equal(code, 1); assert.match(said, /Marlotte is as it was before/); assert.deepEqual(folders(), [mine]); assert.deepEqual(all(), [one])
  await does('restore', with1); assert.deepEqual(folders(), [mine]); assert.equal(fs.readFileSync(pending(mine), 'utf8'), one)
  // A copy with answers from two folders.
  fs.mkdirSync(path.join(crew, 'sitting-AAAAAA'), { mode: 0o700 }); fs.writeFileSync(pending('sitting-AAAAAA'), two, { mode: 0o600 }); await does('stop')
  const with2 = good().at(-1)
  await does('restore', with2); assert.deepEqual(all(), [one, two].sort())
  await does('prepare'); assert.deepEqual(all(), [one, two].sort())
  const me = await open(); await me.list(); assert.equal(await me.quit(), 0)
  for (const words of ['one', 'two']) assert.ok(all().some(text => text.includes('ve_' + words)))
})
it('going back that is killed before anything changed, or once all had, is told, and nothing is mixed', async () => {
  const { mine, before, was, full } = await since()
  const early = await failing('killed early', 'restore', before), at = /kept until you delete it: (\S+)/.exec(early.said)[1]
  assert.deepEqual(was(), full)
  let said = await does('stop'); assert.match(said, /cut off before anything was changed/); assert.ok(said.includes(at)); assert.doesNotMatch(said, /older/)
  assert.deepEqual(was(), full); assert.ok(!fs.existsSync(path.join(base, 'filling')))
  let me = await open(); assert.doesNotMatch(me.child.out, /cut off|older|Putting/); assert.match(await me.rows(), /After/); assert.equal(await me.quit(), 0)
  await failing('killed late', 'restore', before)
  said = await does('stop'); assert.match(said, /went back to an earlier copy/); assert.deepEqual(entries(store), mine)
  assert.doesNotMatch(await does('prepare'), /cut off/); assert.deepEqual(entries(store), mine)
})
it('going back that is killed goes on at the next open, says where what was there is, and can be undone', async () => {
  const { mine, before, whole, held } = await since()
  // Killed once it is emptied.
  await failing('killed', 'restore', before); assert.ok(!fs.existsSync(store))
  const last = path.join(trials, aside().filter(entry => fs.existsSync(path.join(trials, entry, 'copied'))).at(-1))
  held(last)
  let me = await open(); assert.ok(me.child.out.includes(last)); assert.doesNotMatch(await me.rows(), /After/); assert.equal(await me.quit(), 0)
  assert.deepEqual(entries(store), mine)
  // It can return to what was there.
  const returns = names(copies).find(copy => fs.existsSync(path.join(copies, copy, 'before-restore')) && fs.readFileSync(path.join(copies, copy, 'before-restore'), 'utf8') === last)
  await does('restore', returns); assert.deepEqual(entries(store), whole); assert.ok(revisions(store).includes('After'))
  assert.equal(aside().length, 2)
  // What a killed command was making goes at the next one.
  fs.mkdirSync(path.join(base, 'bring')); fs.mkdirSync(base + '-part-1')
  me = await open(); await me.list(); assert.equal(await me.quit(), 0)
  assert.ok(!fs.existsSync(path.join(base, 'bring'))); assert.ok(!fs.existsSync(base + '-part-1'))
})
it('a home at the first version’s path is left alone: passed over when empty, refused when it holds words', async () => {
  const refuses = async () => {
    afresh()
    const was = changes(before)
    for (const command of ['open', 'prepare']) {
      const { code, said } = await run(command)
      assert.notEqual(code, 0); assert.match(said, /An earlier Marlotte left writing here.*Nothing was changed.*\/d21-crew-.*To start fresh, move/s)
    }
    assert.ok(!fs.existsSync(base)); assert.equal(changes(before), was)
  }
  await atOldPath(me => me.list())
  // Its copies had only a time for a name. One of nothing is passed over, and any other is not.
  fs.rmSync(base, { recursive: true, force: true })
  for (const copy of good()) fs.renameSync(path.join(copies, copy), path.join(copies, copy.replace(/^copy-\d+-/, '')))
  const dated = path.join(copies, good()[0], 'manifest.json'), none = fs.readFileSync(dated, 'utf8')
  for (const other of [none.replace('"drafts":0', '"drafts":1'), none.replace('"revisions":0', '"revisions":1'), '']) {
    fs.writeFileSync(dated, other)
    const { code, said } = await run('open')
    assert.notEqual(code, 0); assert.ok(said.includes(path.dirname(dated)), said); assert.ok(!said.includes(before))
  }
  fs.writeFileSync(dated, none)
  const empty = changes(before)
  const me = await open()
  await me.write('New', 'Here'); await me.save(); assert.equal(await me.quit(), 0)
  assert.equal(changes(before), empty)

  afresh()
  await atOldPath(me => me.write('Unsaved', 'Only a draft'))
  await refuses()
  fs.rmSync(before, { recursive: true })
  await atOldPath(async me => { await me.write('Saved', 'A Page'); await me.save() })
  await refuses()
  fs.writeFileSync(path.join(before, 'fixture/fleet.sqlite'), 'not a store')
  await refuses()
  fs.rmSync(before, { recursive: true })
  await does('prepare')
})

it('5. what a killed command was running ends with it', async () => {
  fs.rmSync(path.join(kept, 'parts'), { recursive: true, force: true })
  const running = () => spawnSync('/bin/ps', ['-axo', 'command='], { encoding: 'utf8' }).stdout.split('\n').filter(line => line.includes(`build ${base} marlotte`))
  for (const signal of ['SIGKILL', 'SIGTERM']) {
    const preparing = start('prepare')
    await until('it builds', () => running().length, 600)
    preparing.kill(signal)
    await until('the build ended', () => !running().length, 100)
    await preparing.ended
  }
  await does('prepare')
})

it('an app that closes itself while opening says why', async () => {
  await does('prepare')
  const claude = path.join(base, 'launch/claude')
  fs.chmodSync(claude, 0o777)
  try {
    const { code, said } = await run('open')
    assert.equal(code, 1, said)
    assert.match(said, /Marlotte did not open: Error: Crew package unavailable\n +at /)
  } finally { fs.chmodSync(claude, 0o700) }
})

// `first` runs in place of the Engine, which follows it as itself.
async function insteadOf(first, body) {
  const engine = path.join(base, 'marlotte-fleetd'), real = engine + '-real'
  fs.renameSync(engine, real); fs.writeFileSync(engine, `#!/bin/sh\n${first}\nexec '${real}'\n`, { mode: 0o700 })
  try { await body() } finally { delete env.TRY_PATIENCE; sweep(); fs.renameSync(real, engine) }
}
it('5. an Engine that takes 30 seconds to start is waited for, and he is told', () => insteadOf('/bin/sleep 30', async () => {
  const began = Date.now(), me = await open()
  assert.ok(Date.now() - began > 30_000); assert.match(me.child.err, /Marlotte is still starting/)
  assert.doesNotMatch(me.child.err, /Starting it again/)
  await me.write('Slow', 'One'); await me.save(); assert.equal(await me.quit(), 0); assert.deepEqual(revisions(store), ['Slow'])
}))
it('5. an Engine that stops as it starts is given up at once, with what its log says', async () => {
  for (const [code, times] of [[0, 1], [7, 3]]) await insteadOf(`echo 'made up: no room' >&2; exit ${code}`, async () => {
    const began = Date.now(), { code: ended, said } = await run('open')
    assert.equal(ended, 1); assert.ok(Date.now() - began < 60_000)
    assert.match(said, /Engine stopped as it started.*fleet\.log/); assert.equal(said.match(/made up: no room/g).length, times)
    assert.doesNotMatch(said, /still starting/)
  })
  const me = await open(); await me.list(); assert.equal(await me.quit(), 0)
})
it('5. an Engine that never answers is stopped in the end, but not while it changes the store', async () => {
  let me = await open(); await me.write('Mine', 'One'); await me.save(); assert.equal(await me.quit(), 0)
  await insteadOf(`echo 'made up: waiting' >&2; exec /bin/sleep 1000`, async () => {
    env.TRY_PATIENCE = '4000'
    const { code, said } = await run('open')
    assert.equal(code, 1); assert.match(said, /running but doesn’t answer, so it was stopped[^]*made up: waiting/)
  })
  // It holds the store for longer than it is waited for, then goes on.
  const busy = `(echo 'BEGIN IMMEDIATE;'; /bin/sleep 14; echo 'COMMIT;') | /usr/bin/sqlite3 '${store}'`
  await insteadOf(busy, async () => {
    env.TRY_PATIENCE = '10000'
    me = await open(); assert.doesNotMatch(me.child.err, /stopped/); assert.match(await me.rows(), /Mine/); assert.equal(await me.quit(), 0)
  })
  assert.deepEqual(revisions(store), ['Mine'])
})
it('5. an upgrade that a killed command left running is not stopped by the next one', async () => {
  // It shows as `marlotte-fleetd upgrade` among the running programs.
  const upgrade = spawn('/bin/sleep', ['12'], { argv0: path.join(base, 'marlotte-fleetd') + ' upgrade' }), ended = new Promise(go => upgrade.once('exit', (code, signal) => go([code, signal])))
  await does('stop')
  assert.deepEqual(await ended, [0, null])
})
// The command as the owner gives it, with a stand-in for the app, so that nothing is shown.
async function plainly(app, body) {
  const at = path.join(base, 'real/Marlotte Development.app'), file = path.join(at, 'Contents/MacOS/Marlotte Development')
  fs.writeFileSync(file, `#!/bin/bash\n${app}\n`, { mode: 0o755 })
  execFileSync('/usr/bin/codesign', ['--force', '--sign', '-', at], { stdio: 'pipe' })
  const command = async (...args) => {
    const child = spawn(process.execPath, [script, ...args, '--name', name], { env, stdio: ['ignore', 'pipe', 'pipe'] })
    let said = ''
    for (const stream of [child.stdout, child.stderr]) stream.on('data', part => { said += part })
    return { code: await new Promise(go => child.once('close', go)), said }
  }
  // Without its packaging, no real app can be made in place of the stand-in. It is stopped before its folder goes,
  // as the alert about that would be shown.
  fs.renameSync(path.join(kept, 'packaging'), path.join(kept, 'away'))
  try { await body(command) } finally {
    delete env.TRY_PATIENCE
    fs.renameSync(path.join(kept, 'away'), path.join(kept, 'packaging'))
    await command('stop')
  }
}
it('5. open says Marlotte is open only once its window is there', async () => {
  await plainly(`exec -a "$0" /bin/sleep 1000`, async command => {
    env.TRY_PATIENCE = '20000'
    const { code, said } = await command('open')
    assert.equal(code, 1, said); assert.match(said, /still starting[^]*its window has not come up[^]*stop/); assert.doesNotMatch(said, /Marlotte is open/)
    assert.match((await command('stop')).said, /Stopped/)
  })
  // The Engine, and then the window, take their time.
  await plainly(`/bin/sleep 8; exec -a "$0 --type=renderer" /bin/sleep 1000`, command => insteadOf('/bin/sleep 8', async () => {
    const began = Date.now(), { code, said } = await command('open')
    assert.equal(code, 0, said); assert.ok(Date.now() - began > 16_000); assert.match(said, /still starting[^]*Marlotte is open/)
    await command('stop')
  }))
  // One that ends while it starts says why.
  await plainly(`echo 'made up: no window' >&2; exit 3`, async command => {
    const { code, said } = await command('open')
    assert.equal(code, 1); assert.match(said, /did not open[^]*made up: no window/)
  })
})
it('5. a folder that others can write to is refused', async () => {
  for (const at of [base]) {
    fs.chmodSync(at, 0o777)
    try { const { code, said } = await run('open'); assert.notEqual(code, 0); assert.match(said, /Others can write to/) } finally { fs.chmodSync(at, 0o700) }
  }
})

// The sealed app as it is given to the owner, its fuses as they ship, with a stand-in for Claude Code.
it('First mate reads and answers a note, lists Voyages and writes a Page in the packaged app', async () => {
  const stand = path.join(HOME, 'claude'), work = path.join(HOME, 'work')
  fs.writeFileSync(stand, `#!${process.execPath}\nrequire(${JSON.stringify(path.join(root, 'desktop/tests/fakes/own-claude.cjs'))})\n`, { mode: 0o700 })
  fs.mkdirSync(work, { recursive: true })
  env.TRY_OWN = stand
  try { await does('prepare') } finally { delete env.TRY_OWN }
  const agent = env.SSH_AUTH_SOCK
  env.SSH_AUTH_SOCK = '/private/tmp/not-an-agent'
  let me
  try { me = await open() } finally { if (agent) env.SSH_AUTH_SOCK = agent; else delete env.SSH_AUTH_SOCK }
  await me.list()
  await owner('reports.create', { note: 'The clock is wrong' })
  record('person:owner', { kind: 'voyage', body: { title: 'Reminders', scope: 'ship', status: 'open' } })
  const act = more => me.evaluate(`window.offlineVoyage.crew.own.act(${JSON.stringify({ role: 'first-mate', ...more })})`), page = () => me.evaluate(`window.offlineVoyage.crew.own.page('first-mate')`)
  // Written and sent by hand, as only that gives First mate its role.
  const greet = async words => {
    await me.evaluate(`document.querySelector('[data-link=conversations], [data-place=conversations]').click()`)
    await me.click('[data-own-open=first-mate]'); await me.click('[data-own=first-mate] textarea')
    await me.step('type', words); await me.step('key', ['Return'])
  }
  // The Ship's folder is the main checkout, until he chooses another.
  assert.equal((await page()).project, path.dirname(execFileSync('/usr/bin/git', ['-C', root, 'rev-parse', '--path-format=absolute', '--git-common-dir'], { encoding: 'utf8' }).trim()))
  await me.step('folder', work)
  await act({ action: 'project' })
  assert.equal((await page()).project, work)
  await greet('Hello')
  await until('First mate', async () => (await page()).state === 'idle' && (await page()).items.some(i => i.kind === 'role'))
  let done = 1
  // What a tool gave, once it has been let.
  const use = async (words, asks) => {
    await act({ action: 'send', text: words })
    await until('its reply to ' + words, async () => {
      const p = await page(), waits = p.items.find(i => i.ask?.state === 'waiting')
      if (waits) { assert.ok(asks, words); asks = false; await me.click('[data-own=first-mate] [data-own-act=allow]') }
      return p.state === 'idle' && !p.items.some(i => i.queued || i.sending) && p.items.filter(i => i.kind === 'role').length > done
    })
    done++
    assert.ok(!asks, words + ' did not ask')
    const p = await page()
    assert.ok(!p.items.some(i => i.event === 'no-tools'))
    return p.items.findLast(i => i.kind === 'role').text
  }
  assert.match(await use('use reports'), /The clock is wrong/)
  assert.match(await use('use report_read {"report":1}'), /The clock is wrong/)
  assert.match(await use('use report_reply {"report":1,"reply":"Fixed. It says the right time."}', true), /"replied":true/)
  assert.ok(held(store, `SELECT body AS x FROM crew_message WHERE body LIKE 'Report 1:%'`)[0].endsWith('It says the right time.'))
  assert.match(await use('use voyages'), /Reminders/)
  assert.match(await use('use page_make {"title":"From First mate","paragraphs":["Hello"]}', true), /"page":/)
  assert.ok(revisions(store).includes('From First mate'))
  // What a terminal would give it, though this script gives the app only HOME and PATH.
  const given = JSON.parse(await use('show your environment')), { username, shell } = os.userInfo()
  assert.deepEqual([given.USER, given.LOGNAME, given.SHELL], [username, username, shell])
  assert.equal(given.SSH_AUTH_SOCK, '/private/tmp/not-an-agent')
  assert.deepEqual(await me.step('questions'), [])
  assert.equal(await me.quit(), 0)
  // The app it ran in is replaced, so nobody holds the role: his next message takes it again, however old the store.
  for (const early of [false, true]) {
    if (early) { schema9(store); for (const entry of names(copies)) fs.rmSync(path.join(copies, entry), { recursive: true, force: true }) }
    env.TRY_OWN = stand
    try { await does('prepare') } finally { delete env.TRY_OWN }
    me = await open(); await me.list()
    assert.equal((await page()).project, work)
    await until('its words', async () => !(await page()).reading)
    await greet('Hello, early ' + early)
    await until('its reply, and the end of its turn, as a quit asks before that', async () => { const p = await page(); return p.state === 'idle' && p.items.findLast(i => i.kind === 'role')?.text === `You said **Hello, early ${early}**` })
    assert.deepEqual(await me.step('questions'), [])
    assert.equal(await me.quit(), 0)
    // Opened again as it is, it asks nothing.
    me = await open(); await me.list()
    await act({ action: 'open' })
    await until('First mate', async () => (await page()).state === 'idle')
    assert.deepEqual(await me.step('questions'), [])
    assert.equal(await me.quit(), 0)
  }
  // What desktop/bring-work.cjs reads to know where the app that the owner opens looks for the mark.
  assert.equal(JSON.parse(fs.readFileSync(path.join(base, 'real/src/package.json'))).buildPlan.journal.home, path.join(base, 'fixture'))
  // Its work moved to the installed Marlotte. Whatever opens it, First mate doesn't start, and says why, and all of it is there.
  const mark = path.join(HOME, 'Marlotte Trial/shape/moved'), shape = path.join(base, 'shape'), reads = () => me.evaluate(`document.querySelector('[data-own=first-mate] [data-own-notice]')?.innerText ?? ''`)
  fs.mkdirSync(path.dirname(mark), { recursive: true })
  fs.writeFileSync(shape, path.join(HOME, '.marlotte-trial/d21-crew-shape/fixture'))
  for (const moved of [true, false]) {
    if (moved) fs.writeFileSync(mark, ''); else fs.rmSync(mark)
    me = await open(); await me.list()
    await until('its words', async () => !(await page()).reading)
    const were = (await page()).items.filter(i => i.kind === 'role').length
    await greet('Hello, moved ' + moved)
    if (moved) {
      await until('why', async () => (await reads()).includes('Your work has moved to the new Marlotte app'))
      assert.equal((await page()).state, 'off')
      assert.equal((await page()).items.filter(i => i.kind === 'role').length, were)
      assert.ok((await page()).items.some(i => i.text === 'You said **Hello, early true**'))
      assert.ok((await me.rows()).includes('From First mate'))
    } else await until('its reply', async () => { const p = await page(); return p.state === 'idle' && p.items.some(i => i.kind === 'role' && i.text.includes('Hello, moved false')) })
    assert.equal(await me.quit(), 0)
  }
  fs.rmSync(shape)
  await does('prepare')
})
// The same, from a goal to a plan he approves: the quiz, the plan and its approval all go by the tools in the app.
it('First mate asks, plans, and starts only what was approved, in the packaged app', async () => {
  const stand = path.join(HOME, 'claude'), work = path.join(HOME, 'work'), { quiz } = require('./fixtures/quiz-journal.cjs')
  fs.writeFileSync(stand, `#!${process.execPath}\nrequire(${JSON.stringify(path.join(root, 'desktop/tests/fakes/own-claude.cjs'))})\n`, { mode: 0o700 })
  fs.mkdirSync(work, { recursive: true })
  env.TRY_OWN = stand
  try { await does('prepare') } finally { delete env.TRY_OWN }
  fs.writeFileSync(path.join(base, 'quiz.json'), JSON.stringify(quiz))
  fs.writeFileSync(path.join(base, 'plan.json'), JSON.stringify({ first: [{ title: 'Write the message', outcome: 'You can read the words.', role: 'first-mate' }, { title: 'Send it', outcome: 'It arrives.', role: 'first-mate' }], next: [] }))
  const me = await open(); await me.list()
  await me.step('size', [1280, 900])
  const page = () => me.evaluate(`window.offlineVoyage.crew.own.page('first-mate')`), act = async more => assert.equal((await me.evaluate(`window.offlineVoyage.crew.own.act(${JSON.stringify({ role: 'first-mate', ...more })})`)).ok, true)
  const said = words => until(words, async () => { const p = await page(); return p.state === 'idle' && !p.items.some(i => i.queued || i.sending) && p.items.some(i => i.kind === 'role' && i.text.includes(words)) }).catch(async error => { throw Error(error.message + ' | ' + JSON.stringify((await page()).items).slice(-1500)) })
  const heading = words => me.until(`document.querySelector('#quiz-title')?.textContent === ${JSON.stringify(words)}`)
  const states = () => JSON.parse(execFileSync(path.join(base, 'marlotte'), ['--json', '--caller', 'app:observer', 'call', 'voyage.entries', '--op-version', '2', '--input', '{"voyage":"remind-students-before-class"}'],
    { env: { HOME: base, PATH: '/usr/bin:/bin', MARLOTTE_FLEET_HOME: home }, encoding: 'utf8' })).result.entries.filter(x => x.kind === 'plan').at(-1).body.steps.map(s => s.status)
  await me.step('folder', work)
  await act({ action: 'project' })
  // Written and sent by hand, as only that gives First mate its role.
  await me.evaluate(`document.querySelector('[data-link=conversations], [data-place=conversations]').click()`)
  await me.click('[data-own-open=first-mate]'); await me.click('[data-own=first-mate] textarea')
  await me.step('type', 'New Voyage: Nobody forgets a class.'); await me.step('key', ['Return'])
  await said('Three things would change the plan.')
  await me.evaluate(`document.querySelector('nav [data-place=home]').click()`)
  await me.click('[data-home-needs] [data-notice^="quiz:"]')
  for (const { question } of quiz) { await heading(question); await me.click('[data-quiz-choice]'); await me.click('[data-quiz-answer]') }
  await said('The plan has two steps.') // the stand-in’s own words
  await act({ action: 'send', text: 'start step' })
  await said('It has to wait for your approval.')
  assert.deepEqual(states(), ['waiting', 'waiting'])
  await me.evaluate(`document.querySelector('nav [data-place=home]').click()`)
  await me.click('[data-home-needs] [data-notice^="plan:"]')
  await me.click('[data-approve-yes]')
  await said('Started: Write the message')
  assert.deepEqual(states(), ['running', 'waiting'])
  assert.ok(!(await page()).items.some(i => i.event === 'no-tools'))
  assert.equal(await me.quit(), 0)
  await does('prepare')
})
// The store as the Engine of schema 9 left it: what 10 and 11 added is taken out again.
function schema9(file) {
  const db = new DatabaseSync(file)
  try {
    db.exec('PRAGMA foreign_keys = OFF; PRAGMA writable_schema = OFF')
    for (const table of ['assignment_ship', 'decision_draft', 'page_arrangement', 'report_state', 'rule_answer', 'rule_plan', 'rule_work', 'ship_decision', 'ship_look', 'ship_rule', 'voyage_layout']) db.exec('DROP TABLE ' + table)
    db.exec('DELETE FROM schema_migrations WHERE id > 9')
    db.exec('PRAGMA user_version = 9')
  } finally { db.close() }
}
