'use strict'
// scripts/try-marlotte, with a home folder made here, a name of its own and hidden windows:
//
//     TRY_PACKAGING=<folder> node desktop/tests/try-marlotte.cjs
//
// The folder is `packaging` from an earlier prepare, copied and never changed. D3_INPUTS does as well.
// It builds the Engine and the crew bridge, and needs macOS. The full disk is a small image of its own.
// The alert itself is not shown here: a hidden run writes its words to the log.
const test = require('node:test'), assert = require('node:assert/strict')
const fs = require('node:fs'), os = require('node:os'), path = require('node:path')
const { spawn, spawnSync, execFileSync } = require('node:child_process')
const { DatabaseSync } = require('node:sqlite')
const { TRY_PACKAGING, D3_INPUTS } = process.env
if (!TRY_PACKAGING && !D3_INPUTS) return test('try-marlotte', { skip: 'not run: needs TRY_PACKAGING or D3_INPUTS' })

const name = 'trytest' + process.pid, script = path.join(__dirname, '../../scripts/try-marlotte')
const user = os.userInfo().homedir, trials = path.join(user, '.marlotte-trial')
const base = path.join(trials, 'd21-crew-' + name), before = '/private/tmp/d21-crew-' + name
const HOME = fs.mkdtempSync('/private/tmp/try-test-'), kept = path.join(HOME, 'Marlotte Trial', name), copies = path.join(kept, 'copies')
const env = { CARGO_HOME: path.join(user, '.cargo'), RUSTUP_HOME: path.join(user, '.rustup'), ...process.env, HOME }
const store = path.join(base, 'fixture/fleet.sqlite'), drafts = path.join(base, 'fixture.crew-hosts/marlotte/page-drafts-v1'), ready = path.join(base, 'ready')
const wait = ms => new Promise(go => setTimeout(go, ms))
const names = dir => fs.existsSync(dir) ? fs.readdirSync(dir).sort() : []
const good = () => names(copies).filter(copy => !copy.startsWith('.'))
const until = async (what, holds, tries = 400) => { for (let i = 0; i < tries; i++) { if (await holds()) return; await wait(50) } throw Error('never: ' + what) }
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
async function run(...args) { const child = start(...args); return { code: await child.ended, said: child.out + child.err } }
async function does(...args) { const { code, said } = await run(...args); assert.equal(code, 0, said); return said }

// The app, driven a step at a time as a person would.
async function open() {
  const child = start('open'), asked = new Map()
  let up, last = 0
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
    asked.set(++last, { resolve, reject }); child.ended.then(() => reject(Error('the app closed')))
    child.stdin.write(JSON.stringify({ id: last, step, value }) + '\n')
  })
  const evaluate = text => step('evaluate', text)
  const shown = selector => `document.querySelector(${JSON.stringify(selector)})?.getClientRects().length`
  const pane = 'section.pages:not([hidden]) '
  const me = {
    child, evaluate,
    until: text => until(text, () => evaluate(`Boolean(${text})`)),
    status: () => evaluate(`document.querySelector('${pane}[role=status]').textContent`),
    async click(selector) { await me.until(shown(selector)); await step('click', selector) },
    async told(text) { try { await me.until(`document.querySelector('${pane}[role=status]')?.textContent.includes(${JSON.stringify(text)})`) } catch { throw Error(`not told ${text} but ${await me.status()}`) } },
    async list() {
      await me.click('[data-ship-pages]'); await me.until(shown(pane))
      if (await evaluate(`Boolean(${shown(pane + '[data-back]')})`)) await me.click(pane + '[data-back]')
      await me.until(shown('[data-new-page]'))
      await me.until(`!/Reading/.test(document.querySelector('${pane}[role=status]')?.textContent ?? 'Reading')`)
    },
    rows: async () => { await me.list(); return evaluate(`document.querySelector('${pane}').innerText`) },
    type: text => step('type', text),
    async write(title, text) {
      await me.list(); await me.click('[data-new-page]')
      await me.until(`document.activeElement?.getAttribute('aria-label') === 'Page title'`)
      await me.type(title)
      await evaluate(`document.querySelector('[data-page-text]').focus(); getSelection().selectAllChildren(document.querySelector('[data-words]')); getSelection().collapseToEnd()`)
      await me.type(text); await me.told('Draft on this Mac')
    },
    async save() { await step('key', ['s', 'meta']); await me.told('Saved') },
    async quit() { step('quit').catch(() => {}); return child.ended },
    // Its Engine and window are left behind, as when the process is killed.
    async kill() { child.kill('SIGKILL'); await until('killed', () => child.exitCode !== null || child.signalCode !== null) },
  }
  return me
}
const revisions = file => { const db = new DatabaseSync(file, { readOnly: true }); try { return db.prepare(`SELECT json_extract(content, '$.title') AS title FROM page_version`).all().map(row => row.title) } finally { db.close() } }
const tree = at => execFileSync('/usr/bin/find', [at, '-type', 'f', '-exec', '/usr/bin/shasum', '{}', '+'], { encoding: 'utf8', maxBuffer: 1 << 28 }).split('\n').sort().join('\n')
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
  try { fs.rmdirSync(trials) } catch { /* others are using it */ }
})
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => process.exit(1))

test.before(async () => {
  fs.mkdirSync(kept, { recursive: true, mode: 0o700 })
  if (TRY_PACKAGING) execFileSync('/bin/cp', ['-Rc', TRY_PACKAGING, path.join(kept, 'packaging')])
  await does('prepare')
})
// Each starts from nothing written.
test.beforeEach(async () => {
  if (!good().length) return
  await does('stop')
  for (const at of [base, before, copies, path.join(kept, 'closed'), path.join(kept, 'checked')]) fs.rmSync(at, { recursive: true, force: true })
  others()
  await does('prepare')
})
test.afterEach(async () => { sweep(); await wait(500); eject() })
const it = (what, body) => test(what, { timeout: 300_000 }, body)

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
  // Asked to quit before its page is up, the app does not.
  await wait(2000)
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

it('2. a store deleted under the window: no more is taken as saved, he is told, and the rest comes back', async () => {
  const me = await open()
  await me.write('Watch', 'Saved words'); await me.save()
  await until('a copy', () => good().some(copy => revisions(path.join(copies, copy, 'fleet.sqlite')).length === 1), 1400)
  for (const end of ['', '-wal', '-shm']) fs.rmSync(store + end, { force: true })
  await until('told', () => me.child.err.includes('Marlotte has stopped saving'), 1400)
  assert.notEqual(await me.child.ended, 0)
  const again = await open()
  assert.match(again.child.out, /is gone\. Putting it back/)
  assert.match(await again.rows(), /Watch/)
  assert.equal(await again.quit(), 0)
})

it('2. the whole folder deleted under the window: the window does not claim to have saved', async () => {
  const me = await open()
  await me.write('Watch', 'Saved words'); await me.save()
  await until('a copy', () => good().some(copy => revisions(path.join(copies, copy, 'fleet.sqlite')).length === 1), 1400)
  // Typed as it goes, so these words are nowhere but in the window.
  fs.renameSync(base, base + '-old-moved'); await me.type(' and more')
  await until('told', () => me.child.err.includes('Marlotte has stopped saving'), 1400)
  await wait(1500)
  assert.match(await me.status(), /^Not saved, .*Copy your text before you quit/)
  // Its words are only in the window, so it stays until he says to stop.
  assert.equal(me.child.exitCode, null)
  const stopped = await run('stop')
  console.log('# stop says: ' + stopped.code + ' ' + stopped.said.trim())
  sweep(); await wait(500)
  const again = await open()
  assert.match(await again.rows(), /Watch/)
  assert.equal(await again.quit(), 0)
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
  await until('told', () => /can’t copy your writing.*The disk is full/.test(me.child.err), 1400)
  await wait(5000)
  assert.equal(me.child.err.split('can’t copy your writing').length, 2)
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
  fs.copyFileSync(early, store); fs.rmSync(path.join(kept, 'closed'), { force: true })
  me = await open()
  assert.match(me.child.out, /older than the last copy/)
  const rows = await me.rows()
  for (const title of ['Early', 'Late', 'Unsaved']) assert.match(rows, new RegExp(title))
  assert.equal(await me.quit(), 0)
  assert.equal(names(trials).filter(entry => entry.startsWith('d21-crew-' + name + '-kept-')).length, 1)
})

it('3. a command killed while it lays the folder down loses no draft', async () => {
  let me = await open()
  await me.write('Page', 'One'); await me.save(); await me.write('Unsaved', 'Two'); assert.equal(await me.quit(), 0)
  // By hand, at the worst moment: the store is down and the drafts are not.
  fs.rmSync(drafts, { recursive: true }); for (const file of [ready, path.join(kept, 'closed')]) fs.rmSync(file, { force: true })
  me = await open(); assert.match(await me.rows(), /Unsaved/); assert.equal(await me.quit(), 0)
  // And for real.
  const preparing = start('prepare')
  const inode = fs.statSync(base).ino
  await until('the store is laid', () => fs.statSync(base, { throwIfNoEntry: false })?.ino !== inode && fs.existsSync(store), 2000)
  preparing.kill('SIGKILL'); await preparing.ended
  assert.ok(!fs.existsSync(ready))
  me = await open(); assert.match(await me.rows(), /Unsaved/); assert.equal(await me.quit(), 0)
  assert.deepEqual(names(trials).filter(entry => entry.startsWith('d21-crew-' + name + '-')), [])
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

it('restore puts an earlier copy back, and what was there stays in copies', async () => {
  let me = await open(); await me.write('A', 'One'); await me.save(); assert.equal(await me.quit(), 0)
  const early = good().at(-1)
  me = await open(); await me.write('B', 'Two'); await me.save(); assert.equal(await me.quit(), 0)
  await does('restore', early)
  assert.deepEqual(revisions(store), ['A'])
  me = await open(); assert.doesNotMatch(await me.rows(), /\bB\b/); assert.equal(await me.quit(), 0)
  assert.ok(good().some(copy => revisions(path.join(copies, copy, 'fleet.sqlite')).length === 2))
})

it('the first version’s folder in /private/tmp is moved once, with everything, and left as it was', async () => {
  let me = await open(); await me.write('A', 'One'); await me.save(); assert.equal(await me.quit(), 0)
  const early = good().at(-1)
  me = await open(); await me.write('B', 'Two'); await me.save(); await me.write('Unsaved', 'Three'); assert.equal(await me.quit(), 0)
  // As that version left it after being killed: one copy, behind what is in the folder, and no `ready`.
  execFileSync('/bin/cp', ['-Rc', base, before]); fs.rmSync(path.join(before, 'ready')); fs.rmSync(base, { recursive: true })
  for (const copy of good()) if (copy !== early) fs.rmSync(path.join(copies, copy), { recursive: true })
  fs.renameSync(path.join(copies, early), path.join(copies, early.replace(/^copy-\d+-/, '')))
  const was = tree(before)
  me = await open()
  assert.match(me.child.out, /Moving Marlotte out of a folder that macOS clears/)
  const rows = await me.rows()
  for (const title of ['A', 'B', 'Unsaved']) assert.match(rows, new RegExp(title))
  await me.write('C', 'Four'); await me.save(); assert.equal(await me.quit(), 0)
  assert.equal(tree(before), was)
  // It is never read again, even if the new folder goes.
  fs.rmSync(base, { recursive: true })
  me = await open(); assert.match(await me.rows(), /\bC\b/); assert.equal(await me.quit(), 0)
})
