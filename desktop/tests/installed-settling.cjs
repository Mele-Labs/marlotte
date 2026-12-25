'use strict'
// What the installed app does while an update is put back, with a stand-in for marlotte-update that answers from a file: how
// long it waits, and that it opens itself again once. desktop/tests/installed.cjs has the real ones.
const assert = require('node:assert/strict')
const fs = require('node:fs'), path = require('node:path'), processes = require('node:child_process')
const { createHash } = require('node:crypto')
const { test } = require('node:test')
const { EventEmitter } = require('node:events')

const opened = []
const real = processes.execFileSync
processes.execFileSync = (file, ...rest) => file === '/usr/bin/open' ? void opened.push(rest[0]) : real(file, ...rest)
const setup = require('../setup.cjs')
let installed = require('../installed.cjs')

/** An app and its folder, set up already. `says` are the updater's answers in turn, and the last one stays. */
function place(t) {
  const dir = fs.realpathSync(fs.mkdtempSync('/private/tmp/d21-settling-')), app = path.join(dir, 'Marlotte.app'), base = path.join(dir, 'base'), bin = path.join(app, 'Contents/MacOS')
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  for (const at of [bin, path.join(app, 'Contents/Resources/launch'), path.join(dir, 'data')]) fs.mkdirSync(at, { recursive: true })
  for (const at of ['', 'Fleet', 'Fleet.crew-hosts/marlotte', 'Fleet.crew-worktrees/marlotte']) fs.mkdirSync(path.join(base, at), { recursive: true, mode: 0o700 })
  fs.writeFileSync(path.join(base, 'setup.json'), '{"done":true}', { mode: 0o600 })
  const pins = {}
  for (const [name, file] of [['engine', bin + '/marlotte-fleetd'], ['cli', bin + '/marlotte-cli'], ['enrolment', bin + '/desktop-enrollment'], ['launcher', app + '/Contents/Resources/launch/claude']]) {
    fs.writeFileSync(file, '#!/bin/sh\nexit 0\n', { mode: 0o700 })
    pins[name] = createHash('sha256').update(fs.readFileSync(file)).digest('hex')
  }
  fs.writeFileSync(bin + '/marlotte-update', `#!/bin/sh
echo "$1" >> '${dir}/asked'
if [ "$1" = launch ]; then echo "{\\"launch\\":\\"$(cat '${dir}/launch' 2>/dev/null || echo normal)\\"}"; exit; fi
if [ "$1" = confirm ] && [ -e '${dir}/fails' ]; then rm '${dir}/fails'; echo '{"error":"busy"}'; exit 1; fi
if [ "$1" = status ] || [ "$1" = confirm ]; then echo '{"kept":[]}'; exit; fi
echo "{\\"ahead\\":\\"$(head -1 '${dir}/says')\\"}"
[ "$(wc -l < '${dir}/says')" -lt 2 ] || { sed 1d '${dir}/says' > '${dir}/part'; mv '${dir}/part' '${dir}/says'; }
`, { mode: 0o700 })
  process.resourcesPath = path.join(app, 'Contents/Resources')
  opened.length = 0
  const pkg = { installed: { base, home: 'Fleet', profile: 'Profile', ship: 'marlotte', repo: dir, pins } }
  return {
    dir, base, pkg,
    asked: () => fs.readFileSync(path.join(dir, 'asked'), 'utf8').trim().split('\n'),
    start: (...says) => { fs.writeFileSync(path.join(dir, 'says'), says.join('\n') + '\n'); const plan = installed.begin(pkg, { where: { appData: path.join(dir, 'data') }, paths() {}, lock() {} }); t.after(plan.cleanup); return plan },
    launches: () => fs.readFileSync(path.join(dir, 'asked'), 'utf8').split('\n').filter(line => line === 'launch').length,
  }
}

test('another updater that never ends is waited for up to a limit, then said, and nothing is opened or put back', async t => {
  const at = place(t), plan = at.start('busy')
  assert.equal(plan.action, 'back')
  await assert.rejects(plan.settle(600), error => /still finishing/.test(error.message) && /still on this Mac/.test(error.detail) && !error.unsettled)
  assert.deepEqual([opened.length, at.launches()], [0, 0])
})
test('one that ends in time is waited for, and the app opens again', async t => {
  const at = place(t), plan = at.start('busy', 'busy', 'clear')
  await plan.settle(20_000)
  assert.deepEqual([opened.length, at.launches()], [1, 0])
})
test('the build put back takes its data back too before the app opens again, once', async t => {
  const at = place(t), plan = at.start('return', 'return', 'clear')
  await plan.settle()
  assert.deepEqual([opened.length, at.launches()], [1, 2])
})
test('what is never settled opens the app again once, and then is said', async t => {
  const at = place(t)
  await at.start('back').settle()
  assert.equal(opened.length, 1)
  await assert.rejects(at.start('back').settle(), error => /couldn’t finish/.test(error.message) && !error.unsettled)
  assert.equal(opened.length, 1)
  // A person who opens it again has it try once more.
  await at.start('back').settle()
  assert.equal(opened.length, 2)
})
test('once it opens, the next time counts anew', async t => {
  const at = place(t)
  await at.start('back').settle()
  const plan = at.start('clear')
  assert.equal(plan.action, 'open', plan.error?.stack)
  assert.ok(!fs.existsSync(path.join(at.base, 'reopened')))
})

/** The keeper's stand-in. `answers` has what it says to each thing it is asked, or nothing for one it isn't done with. */
function keeper(answers) {
  const it = new EventEmitter()
  it.kill = () => setImmediate(() => it.emit('exit', 0))
  it.postMessage = ({ id, op }) => { if (op in answers) setImmediate(() => it.emit('message', { id, result: answers[op] })) }
  return it
}
const ENDED = { whole: true, answered: true }
test('an update whose window was up stays, however soon it is quit, and one that never got there, doesn’t work or lost its last copy doesn’t', async t => {
  t.mock.method(setup, 'project', () => {})
  t.mock.method(setup, 'crew', () => ({ state: {} }))
  for (const [what, answers, up, confirms] of [
    ['quit before the first copy was made', { open: {}, stop: ENDED }, {}, 1],
    ['quit after it', { open: {}, start: null, answers: true, stop: ENDED }, {}, 1],
    ['quit before the window', { open: {}, stop: ENDED }, undefined, 0],
    ['no whole last copy', { open: {}, stop: { ...ENDED, whole: false } }, {}, 0],
    ['an Engine that was gone by then', { open: {}, stop: { ...ENDED, answered: false } }, {}, 0],
    ['a page that didn’t answer the quit', { open: {}, stop: ENDED }, { closed: false }, 0],
    ['nobody to say whether it did', { open: {}, stop: ENDED }, { closed: undefined }, 0],
    ['a page that crashed', { open: {}, stop: ENDED }, { gone: 'crashed' }, 0],
    ['a page that ended as its window was closed', { open: {}, stop: ENDED }, { gone: 'clean-exit' }, 1],
    // The first copy is there, and none of these works yet. The quit is asked again.
    ['an Engine that is gone after the first copy', { open: {}, start: null, answers: false, stop: { ...ENDED, answered: false } }, {}, 0],
    ['a page that hangs after the first copy', { open: {}, start: null, answers: true, stop: ENDED }, { page: false, closed: false }, 0],
    ['a page that crashed before the first copy', { open: {}, start: null, answers: true, stop: ENDED }, { gone: 'oom' }, 0],
    ['a busy Mac, and all is well by the quit', { open: {}, start: null, answers: false, stop: ENDED }, {}, 1],
  ]) {
    const at = place(t)
    fs.writeFileSync(path.join(at.dir, 'launch'), 'pending')
    // One app is one process, so each has its own.
    delete require.cache[require.resolve('../installed.cjs')]
    installed = require('../installed.cjs')
    assert.equal(at.start('clear').action, 'open', what)
    const mine = await installed.open(at.pkg, { fork: () => keeper(answers), say() {}, tell() {}, gone() {}, doing() {} })
    if (up) {
      const { page = true, gone } = up
      if (gone) mine.broke(gone)
      void mine.up(async () => page).catch(() => {})
      if ('start' in answers) await new Promise(go => setTimeout(go, 200))
    }
    await mine.stop(up && 'closed' in up ? up.closed : true)
    assert.equal(at.asked().filter(line => line === 'confirm').length, confirms, what)
  }
})
test('a build that only answers later is confirmed then, once', async t => {
  t.mock.method(setup, 'project', () => {})
  t.mock.method(setup, 'crew', () => ({ state: {} }))
  const at = place(t), answers = { open: {}, start: null, answers: false, stop: ENDED }
  fs.writeFileSync(path.join(at.dir, 'launch'), 'pending')
  delete require.cache[require.resolve('../installed.cjs')]
  installed = require('../installed.cjs')
  at.start('clear')
  const mine = await installed.open(at.pkg, { fork: () => keeper(answers), say() {}, tell() {}, gone() {}, doing() {} }), confirmed = () => at.asked().filter(line => line === 'confirm').length
  const up = mine.up(async () => true)
  await new Promise(go => setTimeout(go, 200))
  assert.equal(confirmed(), 0)
  answers.answers = true
  await up
  assert.equal(confirmed(), 1)
  await mine.stop(true)
  assert.equal(confirmed(), 1)
})
test('a confirm that fails once is tried again, while it is open and at the quit', { timeout: 30_000 }, async t => {
  t.mock.method(setup, 'project', () => {})
  t.mock.method(setup, 'crew', () => ({ state: {} }))
  for (const [what, more, open] of [['while it is open', { start: null, answers: true }, true], ['at the quit', {}, false]]) {
    const at = place(t), said = []
    fs.writeFileSync(path.join(at.dir, 'launch'), 'pending'); fs.writeFileSync(path.join(at.dir, 'fails'), '')
    delete require.cache[require.resolve('../installed.cjs')]
    installed = require('../installed.cjs')
    at.start('clear')
    const mine = await installed.open(at.pkg, { fork: () => keeper({ open: {}, stop: ENDED, ...more }), say: line => said.push(line), tell() {}, gone() {}, doing() {} }), confirms = () => at.asked().filter(line => line === 'confirm').length
    const up = mine.up(async () => true)
    // At the quit the first copy isn't made yet, and never is.
    if (open) { await up; assert.equal(confirms(), 2, what) } else up.catch(() => {})
    await mine.stop(true)
    assert.deepEqual([confirms(), fs.existsSync(path.join(at.dir, 'fails'))], [2, false], what)
    assert.equal(said.filter(line => /was not confirmed: /.test(line)).length, 0, 'it was, in the end')
  }
})
