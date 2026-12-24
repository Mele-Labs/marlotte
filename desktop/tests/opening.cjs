'use strict'
// What the installed app shows while it opens, and when it can't: with the real main.cjs in a real Electron, an Engine that
// does as each test says, no window on screen and a home of its own.
//
//     D3_INPUTS=<the packaging inputs> node --test desktop/tests/opening.cjs
const assert = require('node:assert/strict')
const fs = require('node:fs'), path = require('node:path')
const { test } = require('node:test')
const { spawn, spawnSync } = require('node:child_process')
const { opening, words, box, page, WAITS } = require('../opening.cjs')
const setup = require('../setup.cjs')

test('it says in one sentence why it can’t open, and keeps paths and logs behind the fold', () => {
  const slow = words(Object.assign(Error('It doesn’t answer. Its log, /a/fleet.log, says:\nnothing'), { slow: true }), '/a/log')
  assert.equal(slow.title, 'Marlotte took too long to open')
  assert.match(slow.text, /still on this Mac/)
  assert.doesNotMatch(slow.title + slow.text, /\/a\/|broken|wrong|couldn’t/)
  assert.match(slow.more, /\/a\/fleet\.log[^]*\/a\/log/)
  // The crew check says only that it was no yes. It may never have been answered.
  assert.match(words(Error('Crew Engine unavailable')).text, /^Something stopped it/)
  const raw = words(Error('ENOENT: no such file /a/b'))
  assert.doesNotMatch(raw.title + raw.text, /ENOENT|\/a/)
  assert.equal(words(Object.assign(Error('Quit it. /a'), { plain: 'Quit it.' })).text, 'Quit it.')
  // The whole message has the focus, for a screen reader, and only a button shows it.
  assert.ok(page('midnight').indexOf('main:focus-visible{outline:0}') > page('midnight').indexOf('}:focus-visible{outline:2px'))
  for (const line of Object.values(WAITS)) assert.ok(line.length < 70 && line.endsWith('.'))
})

test('after an update it says what the next start does, for the button and for Quit', () => {
  for (const [goes, button, then] of [['back', 'Go back to the earlier version', 'goes back to the earlier version'], ['return', 'Use the newer version', 'changes to the newer version']]) {
    const said = words(Object.assign(Error('A folder is gone'), { detail: '/a\nPut it back.' }), '/a/log', goes), plain = box(Error('ENOENT'), 'ENOENT', goes)
    assert.equal(said.again, button)
    assert.ok(said.text.includes('If you quit, Marlotte still ' + then))
    assert.doesNotMatch(said.title + said.text, /[Tt]ry again|\/a/)
    assert.match(said.more, /A folder is gone[^]*Put it back[^]*\/a\/log/)
    assert.deepEqual([plain.message, plain.again], [said.title, said.again])
    assert.match(plain.detail, /If you quit[^]*ENOENT/)
  }
  assert.deepEqual(box(Error('ENOENT'), 'ENOENT'), { message: 'Marlotte couldn’t open', detail: 'ENOENT', again: 'Try again' })
})

test('Quit in the failure window is seen at once, and what was started ends in order: the crew, then the Engine', async () => {
  const { EventEmitter } = require('node:events'), Module = require('node:module'), load = Module._load, order = []
  class BrowserWindow extends EventEmitter {
    webContents = Object.assign(new EventEmitter(), { setWindowOpenHandler() {}, executeJavaScript: async code => { if (code.startsWith('(function finish')) order.push('finishing'); return code.startsWith('(function ask') ? 'quit' : undefined } })
    loadURL = async () => {}; isVisible = () => true; isDestroyed = () => false; setTitle() {} setWindowButtonVisibility() {} destroy() {}
  }
  const app = Object.assign(new EventEmitter(), { name: 'Marlotte', isActive: () => true })
  Module._load = (name, ...rest) => name === 'electron' ? { app, BrowserWindow, Menu: { setApplicationMenu() {}, buildFromTemplate() {} } } : load(name, ...rest)
  try {
    const small = opening({ silent: false, root: '/nowhere', leave: async () => { order.push('Engine') } })
    small.waits('crew', async () => { await new Promise(setImmediate); order.push('crew') })
    assert.equal(await small.failed(Error('no')), false)
  } finally { Module._load = load }
  assert.deepEqual(order, ['finishing', 'crew', 'Engine'])
})

test('Marlotte’s own window comes up in front, or below the rest when the person is in another app', () => {
  const { EventEmitter } = require('node:events'), Module = require('node:module'), load = Module._load
  const app = Object.assign(new EventEmitter(), { name: 'Marlotte' })
  Module._load = (name, ...rest) => name === 'electron' ? { app, Menu: { setApplicationMenu() {}, buildFromTemplate() {} } } : load(name, ...rest)
  try {
    const put = (front, now) => {
      const did = [], win = { isDestroyed: () => false, show: () => did.push('show'), showInactive: () => did.push('showInactive'), setAlwaysOnTop: (...how) => did.push(how.join()) }
      app.isActive = () => front
      const small = opening({ silent: false, now, root: '/nowhere', leave: async () => {} })
      small.show(win); small.up()
      return did
    }
    assert.deepEqual(put(true), ['show'])
    assert.deepEqual(put(false, true), ['show'], 'opened by Try again')
    const did = put(false)
    assert.deepEqual(did, ['true,normal,-1', 'showInactive'])
    app.emit('did-become-active')
    assert.equal(did.at(-1), 'false')
  } finally { Module._load = load }
})

test('the crew check asks again only while the Engine says nothing, and a no is never asked into a yes', async () => {
  const { answered } = require('../crew-startup.cjs')
  const asked = async (says, patience = 60_000, scope = () => {}) => { let n = 0; const error = await answered(async () => { const now = says[Math.min(n++, says.length - 1)]; if (now === 'no') throw Error('no'); return now }, scope, patience, 5).catch(error => error); return [n, error] }
  assert.deepEqual(await asked([false, false, true]), [3, undefined])
  for (const no of ['no', undefined, 1, 'true']) {
    const [n, error] = await asked([false, no, true])
    assert.deepEqual([n, error.slow], [2, false], String(no))
  }
  const [n, error] = await asked([false], 40)
  assert.ok(n > 1)
  assert.equal(error.slow, true)
  let scopes = 0
  assert.equal((await asked([false, true], 60_000, () => { if (++scopes === 3) throw Error('moved') }))[1].message, 'moved')
})

test('a folder check that takes too long is said to be slow, not wrong, and a first one leaves nothing', t => {
  const dir = fs.realpathSync(fs.mkdtempSync('/private/tmp/d21-slow-')), tool = path.join(dir, 'tool'), base = path.join(dir, 'base')
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  fs.mkdirSync(path.join(dir, 'repo'))
  const SLEEPS = '#!/bin/sh\nexec sleep 30\n'
  fs.writeFileSync(tool, SLEEPS, { mode: 0o700 })
  const spec = { base, home: 'Fleet', profile: 'Profile', ship: 'marlotte', repo: path.join(dir, 'repo') }, lock = setup.take(spec)
  const slow = error => /too long/.test(error.message) && /still on this Mac/.test(error.detail)
  assert.throws(() => setup.prepare(spec, tool, lock, undefined, 300), slow)
  assert.ok(!fs.existsSync(path.join(base, 'Fleet')))
  // Halfway through its own folders.
  fs.writeFileSync(tool, `#!/bin/sh\n[ $1 = --enroll ] || exit 0\numask 077; mkdir ${base}/Fleet.crew-hosts ${base}/Fleet.crew-hosts/marlotte ${base}/Fleet.crew-hosts/marlotte/claim-attempts-v1-marlotte\nprintf part > ${base}/Fleet.crew-hosts/marlotte/desktop-roots-v2\nexec sleep 30\n`)
  assert.throws(() => setup.prepare(spec, tool, lock, undefined, 1500), slow)
  assert.deepEqual(fs.readdirSync(base).filter(name => name.startsWith('Fleet')), [])
  fs.writeFileSync(tool, SLEEPS)
  for (const at of ['Fleet', 'Fleet.crew-hosts/marlotte', 'Fleet.crew-worktrees/marlotte']) fs.mkdirSync(path.join(base, at), { recursive: true, mode: 0o700 })
  fs.writeFileSync(path.join(base, 'setup.json'), '{"done":true}', { mode: 0o600 })
  assert.throws(() => setup.prepare(spec, tool, lock, undefined, 300), slow)
  assert.ok(fs.existsSync(path.join(base, 'Fleet')))
  fs.closeSync(lock)
})

const inputs = process.env.D3_INPUTS
if (!inputs) return test('opening, in the app: NOT RUN', { skip: 'needs D3_INPUTS' })
// It writes down each start and end, and does what `how` beside the test's folder says.
const ENGINE = `#!${process.execPath}
const fs = require('node:fs'), http = require('node:http'), path = require('node:path'), home = process.env.MARLOTTE_FLEET_HOME, base = path.dirname(home)
const note = what => fs.appendFileSync(base + '.engines', what + ' ' + process.pid + '\\n'), end = () => { note('end'); process.exit(0) }
if (process.argv[2] === 'upgrade') process.exit(0)
note('start'); process.on('SIGTERM', end)
const how = fs.readFileSync(base + '.how', 'utf8'), serve = () => { fs.rmSync(home + '/fleet.sock', { force: true }); http.createServer((q, s) => s.end('{}')).listen(home + '/fleet.sock') }
setInterval(() => {}, 1000)
if (how !== 'never') setTimeout(serve, Number(how))
`
// As the real one after an update, when `.update` beside the test's folder says so: this start is the only one the new build has.
const UPDATE = `f=$3.update
case $1 in
ahead) if [ -e "$f.started" ]; then echo "{\\"ahead\\":\\"$(cat "$f")\\"}"; else echo '{"ahead":"clear"}'; fi ;;
launch) if [ -e "$f" ]; then : > "$f.started"; echo '{"launch":"pending"}'; else echo '{"launch":"normal"}'; fi ;;
*) echo '{"kept":[]}' ;;
esac`
const at = require('./fixtures/installed-stage.cjs').staged('opening', inputs, { 'marlotte-fleetd': ENGINE, 'desktop-enrollment': '[ ! -e "$0.no" ]', 'marlotte-update': UPDATE }, { patience: 5000 })
const { base, work, electron, stage } = at
test.after(() => { at.clean(); for (const end of ['.engines', '.how', '.update', '.update.started']) fs.rmSync(base + end, { force: true }) })
let n = 0
function open(how, { args = [], ...env } = {}) {
  const home = path.join(work, 'home' + ++n), said = path.join(work, 'said' + n)
  fs.mkdirSync(path.join(home, 'Library/Application Support'), { recursive: true, mode: 0o700 })
  if (n === 1) {
    for (const dir of ['', 'fixture', 'fixture.crew-hosts/marlotte', 'fixture.crew-worktrees/marlotte', 'project']) fs.mkdirSync(path.join(base, dir), { recursive: true, mode: 0o700 })
    fs.writeFileSync(path.join(base, 'setup.json'), '{"done":true}', { mode: 0o600 })
  }
  fs.writeFileSync(base + '.how', how)
  fs.rmSync(base + '.engines', { force: true })
  const child = spawn(electron, [stage, ...args], { cwd: '/', stdio: 'ignore', env: { HOME: home, CFFIXED_USER_HOME: home, TMPDIR: work, PATH: '/usr/bin:/bin', SAID: said, ...env } })
  return new Promise((go, stop) => {
    const late = setTimeout(() => { child.kill('SIGKILL'); stop(Error('it never ended: ' + fs.readFileSync(said, 'utf8'))) }, 60_000)
    child.on('exit', code => { clearTimeout(late); go({ code, lines: fs.readFileSync(said, 'utf8').trim().split('\n').map(JSON.parse) }) })
  })
}
const engines = () => { try { return fs.readFileSync(base + '.engines', 'utf8').trim().split('\n').map(line => line.split(' ')) } catch { return [] } }
const running = () => spawnSync('/bin/ps', ['-axo', 'command='], { encoding: 'utf8' }).stdout.split('\n').filter(line => line.includes(at.contents + '/MacOS/marlotte-fleetd'))
/** Every Engine that started has ended, and never two at once. */
function whole() {
  let up = 0
  for (const [what] of engines()) { up += what === 'start' ? 1 : -1; assert.ok(up <= 1, 'two Engines at once') }
  assert.equal(up, 0)
  assert.deepEqual(running(), [])
}

test('an Engine that never answers: a window after 2 seconds, then why, and Try again starts one new Engine', async () => {
  const { code, lines } = await open('never', { PRESS: 'again' }), shown = lines.find(line => line.shown), why = lines.find(line => line.message)
  assert.ok(shown.at >= 2000, 'not at once: ' + shown.at)
  assert.ok(shown.at < why.at)
  assert.equal(why.message, 'Marlotte took too long to open')
  assert.doesNotMatch(why.text, /\//)
  assert.match(why.more, /fleet\.log/)
  assert.ok(why.more.includes(base + '/log'))
  assert.equal(lines.at(-1).relaunch, '--again')
  assert.equal(code, 1)
  assert.equal(engines().filter(([what]) => what === 'start').length, 1)
  whole()
  // What it opened again as: nothing is in its way, and it says so without a wait.
  const next = await open('never', { args: ['--again'] })
  assert.ok(next.lines.find(line => line.shown).at < shown.at)
  assert.equal(next.lines.find(line => line.message).message, why.message)
  assert.equal(next.lines.find(line => line.relaunch), undefined, 'Quit opens nothing')
  whole()
})

test('a slow Engine is waited for, and what stops it after that is not called slow', async () => {
  const { lines } = await open('3000'), why = lines.find(line => line.message)
  assert.ok(lines.find(line => line.shown).at < 3000 + 2000)
  // This folder has no crew record, which is as far as a stand-in goes.
  assert.equal(why.message, 'Marlotte couldn’t open')
  assert.equal(lines.find(line => line.box), undefined, 'one window says it, and no box about a window that isn’t there')
  whole()
})

test('when opening fails after the crew has started, the crew ends before its Engine', async () => {
  const { lines } = await open('0', { CREW: base + '.engines' }), closed = lines.filter(line => line.crew)
  assert.equal(lines.find(line => line.message)?.message, 'Marlotte couldn’t open')
  assert.equal(closed.length, 1)
  assert.match(closed[0].crew, /^start \d+\n$/, 'the Engine was still there')
  whole()
})

test('it never comes up over another app: it waits until Marlotte is in front', async () => {
  const { lines } = await open('never', { FRONT: 'no' }), order = lines.map(line => Object.keys(line)[1])
  assert.ok(order.indexOf('front') > 0 && order.indexOf('front') < order.indexOf('shown'), order.join())
})

for (const [when, ms] of [['before the window', 1200], ['while the Engine starts', 3000]]) test('quit ' + when + ', it ends, and leaves no Engine', async () => {
  const { code, lines } = await open('never', { PRESS: 'wait-' + ms })
  assert.equal(code, 0)
  assert.equal(lines.find(line => line.message), undefined, 'a quit is no failure')
  whole()
})

test('an update that doesn’t open says that it goes back, in its window and in the plain box', async t => {
  const update = base + '.update', no = path.join(at.contents, 'MacOS/desktop-enrollment.no')
  const once = async (goes, how, more) => { fs.writeFileSync(update, goes); fs.rmSync(update + '.started', { force: true }); return (await open(how, more)).lines }
  t.after(() => { for (const file of [update, update + '.started', no]) fs.rmSync(file, { force: true }) })
  for (const [goes, button] of [['back', 'Go back to the earlier version'], ['return', 'Use the newer version']]) {
    const lines = await once(goes, 'never', { PRESS: 'again' }), why = lines.find(line => line.message)
    assert.equal(why.again, button)
    assert.match(why.text, /work is safe[^]*If you quit, Marlotte still/)
    assert.match(why.more, /doesn’t answer/)
    assert.equal(lines.at(-1).relaunch, '--again', 'the next start is what goes back')
    whole()
  }
  fs.writeFileSync(no, '')
  const boxed = (await once('back', 'never')).find(line => line.box)
  assert.deepEqual(boxed.buttons, ['Quit', 'Go back to the earlier version'])
  assert.match(boxed.detail, /isn’t the one it set up/)
})
