'use strict'
// The installed app from end to end, with a real Engine and crew bridge, in throwaway folders and with no window:
// a first open, an update, going back, an update that does not start, and a kill.
//
//     scripts/heavy node desktop/tests/fixtures/installed-build.cjs <folder>     makes three builds, signed with a
//                                                                                throwaway certificate
//     INSTALLED_BUILDS=<folder> node --test desktop/tests/installed.cjs
//
// Without the builds nothing here runs, and it says so. It touches no installed app and no data of a person's.
const assert = require('node:assert/strict')
const fs = require('node:fs'), net = require('node:net'), path = require('node:path')
const { test } = require('node:test')
const { spawn, spawnSync, execFileSync } = require('node:child_process')
const { randomUUID } = require('node:crypto')
const { DatabaseSync } = require('node:sqlite')
const builds = process.env.INSTALLED_BUILDS
if (!builds) return test('installed: NOT RUN', { skip: 'needs INSTALLED_BUILDS' })

const { name, own, builds: made } = JSON.parse(fs.readFileSync(path.join(builds, 'builds.json')))
const base = '/private/tmp/d21-crew-' + name, folder = '/private/tmp/d21-apps-' + name, app = path.join(folder, 'Marlotte.app')
assert.equal(own, path.join(folder, 'claude'), 'these builds name another Claude Code than the stand-in')
const store = path.join(base, 'fixture/fleet.sqlite')
const wait = ms => new Promise(go => setTimeout(go, ms))
const until = async (what, holds, seconds = 60) => { for (const end = Date.now() + seconds * 1000; Date.now() < end;) { try { const found = await holds(); if (found) return found } catch { /* not yet */ } await wait(100) } throw Error('never: ' + what) }
const processes = () => spawnSync('/bin/ps', ['-axo', 'pid=,command='], { encoding: 'utf8' }).stdout.split('\n').map(line => /^\s*(\d+) (.*)$/.exec(line)).filter(Boolean).map(([, pid, command]) => ({ pid: Number(pid), command }))
const ours = () => processes().filter(p => p.command.startsWith(folder + '/'))
const engines = () => ours().filter(p => p.command.includes('marlotte-fleetd'))
function sweep() { for (const { pid } of ours()) try { process.kill(pid, 'SIGKILL') } catch { /* gone */ } }
const pages = () => { const db = new DatabaseSync(store, { readOnly: true }); try { return db.prepare(`SELECT DISTINCT json_extract(content, '$.title') AS title FROM page_version`).all().map(row => row.title).sort() } finally { db.close() } }
const everything = (table = 'page_version', column = 'content') => { const db = new DatabaseSync(store, { readOnly: true }); try { return db.prepare(`SELECT ${column} AS x FROM ${table}`).all().map(row => row.x).join('\n') } finally { db.close() } }
const log = () => { try { return fs.readFileSync(path.join(base, 'log'), 'utf8') } catch { return '' } }

function talk(at) {
  const socket = net.connect(at), asked = new Map()
  let last = 0, rest = ''
  socket.setEncoding('utf8').on('data', text => {
    const lines = (rest + text).split('\n'); rest = lines.pop()
    for (const line of lines) { const { id, result, error } = JSON.parse(line); error ? asked.get(id).reject(Error(error)) : asked.get(id).resolve(result) }
  })
  const over = () => { for (const { reject } of asked.values()) reject(Error('the app closed')) }
  socket.on('error', over).on('close', over)
  return (step, value) => new Promise((resolve, reject) => { asked.set(++last, { resolve, reject }); socket.write(JSON.stringify({ id: last, step, value }) + '\n') })
}
/** The app that is open now, once its window is up, however it was opened. */
async function current(not) {
  const found = await until('open ' + log().split('\n').slice(-8).join('\n'), async () => {
    for (const file of fs.readdirSync(folder).filter(file => /^driver\d+$/.test(file))) {
      const pid = Number(file.slice(6))
      if (pid === not || !processes().some(p => p.pid === pid)) continue
      const step = talk(path.join(folder, file)), state = await step('state')
      return { step, ...state }
    }
  }, 120)
  const evaluate = text => found.step('evaluate', text)
  const me = {
    ...found, evaluate,
    until: (text, seconds) => until(text, () => evaluate(`Boolean(${text})`), seconds),
    async click(selector) { await me.until(`document.querySelector(${JSON.stringify(selector)})?.getClientRects().length`); await found.step('click', selector) },
    view: () => evaluate('window.development.updates.read()'),
    act: (verb, argument) => evaluate(`window.development.updates.act(${JSON.stringify(verb)}, ${JSON.stringify(argument)})`),
    async quit() { await found.step('quit').catch(() => {}); await me.closed() },
    closed: () => until('closed ' + log().slice(-1500), () => !processes().some(p => p.pid === found.pid), 180),
  }
  return me
}
function launch() {
  const child = spawn(path.join(app, 'Contents/MacOS/Marlotte'), [], { cwd: '/', stdio: 'ignore', detached: true, env: { HOME: process.env.HOME, PATH: '/usr/bin:/bin' } })
  child.unref()
  return child
}
const start = () => { launch(); return current() }
const pane = 'section.pages:not([hidden]) '
async function write(me, title, text, save) {
  await me.click('[data-ship-pages]')
  if (await me.evaluate(`Boolean(document.querySelector('${pane}[data-back]')?.getClientRects().length)`)) await me.click(pane + '[data-back]')
  await me.click(pane + '[data-new-page]')
  await me.until(`document.activeElement?.getAttribute('aria-label') === 'Page title'`)
  await me.step('type', title)
  await me.evaluate(`document.querySelector('[data-page-text]').focus(); getSelection().selectAllChildren(document.querySelector('[data-words]')); getSelection().collapseToEnd()`)
  await me.step('type', text)
  await me.until(`document.querySelector('${pane}[data-page-editor]')?.dataset.draft === 'kept'`)
  if (save) { await me.step('key', ['s', 'meta']); await until('saved', () => pages().includes(title)) }
}
const offer = build => {
  const from = path.join(builds, build.tag)
  const ran = spawnSync(path.join(from, 'Marlotte.app/Contents/MacOS/marlotte-update'), ['offer', '--data', base, '--from', from], { encoding: 'utf8' })
  assert.equal(ran.status, 0, ran.stdout + ran.stderr)
}
const [first, second, broken] = made
const trial = base + 'trial-live'
function clean() { sweep(); for (const dir of [base, trial]) fs.rmSync(dir, { recursive: true, force: true }); fs.rmSync(folder, { recursive: true, force: true }) }

test.before(() => {
  clean()
  fs.mkdirSync(folder)
  fs.writeFileSync(own, `#!/bin/sh\nexport HOME="${path.join(folder, 'home')}"\nexec "${process.execPath}" "${path.join(__dirname, 'fakes/own-claude.cjs')}" "$@"\n`, { mode: 0o700 })
  for (const dir of ['home', 'work']) fs.mkdirSync(path.join(folder, dir))
  execFileSync('/usr/bin/ditto', ['-x', '-k', path.join(builds, first.tag, `Marlotte-${first.tag}.zip`), folder])
})
test.after(() => { process.env.INSTALLED_KEEP ? sweep() : clean() })

const crew = path.join(base, 'fixture.crew-hosts/marlotte')
let sitting
// First mate, through the box as a person uses it. The app sends nothing that wasn't pressed.
const box = '[data-own=first-mate] textarea', homeBox = '[data-home-ask] textarea'
const seen = selector => `document.querySelector('${selector}')?.getClientRects().length`
const talking = me => ({
  page: () => me.evaluate(`window.offlineVoyage.crew.own.page('first-mate')`),
  async type(at, words) { await me.until(seen(at)); await me.evaluate(`document.querySelector('${at}').focus()`); await me.step('type', words) },
  async say(at, words) {
    await talking(me).type(at, words)
    await me.step('key', ['Return'])
    await until('an answer to ' + words, async () => { return (await talking(me).page()).items.some(i => i.kind === 'role' && i.text.includes(words)) })
  },
})
const record = (caller, input) => JSON.parse(execFileSync(path.join(app, 'Contents/MacOS/marlotte-cli'), ['--json', '--caller', caller, 'call', 'voyage.record', '--op-version', '2', '--idempotency-key', randomUUID(), '--input', JSON.stringify({ voyage: 'reminders', level: 'recorded', ...input })],
  { env: { HOME: base, PATH: '/usr/bin:/bin', MARLOTTE_FLEET_HOME: path.join(base, 'fixture') }, encoding: 'utf8' })).result

test('a first open sets up its own folder, and what is written is there the next time', async () => {
  const me = await start()
  assert.equal(me.build, first.tag)
  assert.equal(me.name, 'Marlotte')
  assert.ok(!me.visible && !me.focused)
  assert.equal(me.data, path.join(base, 'Profile'))
  assert.deepEqual(me.asked, [])
  await write(me, 'Kept words', 'Written in the first build.', true)
  await me.quit()
  assert.deepEqual(engines(), [], 'its Engine has ended')
  assert.deepEqual(pages(), ['Kept words'])
  assert.ok(fs.readdirSync(path.join(base, 'Copies')).some(copy => copy.startsWith('copy-')))
  sitting = JSON.parse(fs.readFileSync(path.join(base, 'crew.json'))).sitting
  assert.ok(sitting)
})

test('a second one, from here or from a copy, leaves the first alone', async () => {
  const me = await start()
  const code = await new Promise(go => launch().on('exit', go))
  assert.equal(code, 0)
  const copy = path.join(folder, 'Copy of Marlotte.app')
  execFileSync('/usr/bin/ditto', [app, copy])
  const other = spawn(path.join(copy, 'Contents/MacOS/Marlotte'), [], { stdio: 'ignore', env: { HOME: process.env.HOME, PATH: '/usr/bin:/bin' } })
  assert.equal(await new Promise(go => other.on('exit', go)), 0)
  assert.equal(engines().length, 1)
  assert.equal((await me.step('state')).pid, me.pid)
  await me.quit()
  fs.rmSync(copy, { recursive: true })
})

test('killed, it opens again with its data, and the Engine that was left behind is replaced', async () => {
  const me = await start(), [{ pid }] = engines()
  process.kill(me.pid, 'SIGKILL')
  await me.closed()
  const next = await start()
  assert.ok(!engines().some(engine => engine.pid === pid))
  assert.equal(engines().length, 1)
  await next.quit()
  assert.deepEqual(pages(), ['Kept words'])
})

test('an update that is offered is installed with one press, and keeps everything', async () => {
  const me = await start()
  assert.equal((await me.act('check')).offer, null)
  offer(second)
  const view = await me.act('check')
  assert.equal(view.offer.tag, second.tag)
  assert.equal(view.build.tag, first.tag)
  await write(me, 'Half written', 'Not saved yet.', false)
  // A conversation with First mate, who asks for no project, and the next message half written.
  await me.step('answer', 1)
  await me.evaluate(`document.querySelector('[data-link=conversations], [data-place=conversations]').click()`)
  await me.click('[data-own-open=first-mate]')
  await talking(me).say(box, 'Before the update')
  // An update waits for crew that is working. After it, First mate also has the answer below to read, so nothing waits for that.
  await until('First mate is done', async () => (await talking(me).page()).state === 'idle')
  await talking(me).type(box, 'Ask Ana ab')
  // An answer that didn't reach the Engine, as the app leaves it when the Engine is away.
  record('person:owner', { kind: 'voyage', body: { title: 'Reminders', scope: 'ship', status: 'open' } })
  const asked = record('agent:first-mate', { kind: 'decision', body: { question: 'Who?', options: ['Everyone', 'Nobody'], status: 'requested', waiting_on: 'owner' } })
  const target = asked.entry ?? asked.id, input = { voyage: 'reminders', kind: 'decision', level: 'recorded', supersedes: target, body: { question: 'Who?', resolution: 'Everyone', status: 'resolved', source: 'owner in the desktop' } }
  const pending = path.join(crew, sitting, 'pending.json')
  fs.writeFileSync(pending, JSON.stringify({ version: 1, actions: [{ key: 'desktop-' + randomUUID(), target, input, state: 'held', at: new Date().toISOString() }] }))
  void me.act('update', second.tag).catch(() => {})
  await me.closed()
  const next = await current(me.pid)
  assert.equal(next.build, second.tag)
  assert.equal(next.app, app)
  await until('confirmed', () => !fs.existsSync(path.join(base, 'Updates/launch-pending.json')))
  assert.deepEqual(pages(), ['Half written', 'Kept words'], 'the page that was open was saved as the app closed')
  assert.ok(everything().includes('Not saved yet.'))
  await next.evaluate(`document.querySelector('[data-place=home]').click()`)
  await next.until(`document.querySelector('${homeBox}')?.value === 'Ask Ana ab'`)
  await until('the answer is recorded', () => JSON.parse(fs.readFileSync(pending)).actions.every(a => a.state === 'recorded') && everything('voyage_entries', 'body').includes('Everyone'))
  await talking(next).say(homeBox, 'out her class')
  assert.ok((await talking(next).page()).items.some(i => i.kind === 'role' && i.text.includes('Before the update')), 'and the conversation goes on from where it was')
  assert.equal(JSON.parse(fs.readFileSync(path.join(base, 'crew.json'))).sitting, sitting)
  const after = await next.view()
  assert.equal(after.previous.tag, first.tag)
  assert.equal(after.finished.label, 'Build 2')
  assert.equal(after.offer, null)
  await write(next, 'Later words', 'Written in the second build.', true)
  await next.quit()
})

test('one press goes back, and later words stay', async () => {
  const me = await start()
  assert.equal(me.build, second.tag)
  const view = await me.act('count')
  assert.equal(view.leaving.state, null, 'both builds have the same Engine, so nothing is left behind')
  void me.act('back', null).catch(() => {})
  await me.closed()
  const next = await current(me.pid)
  assert.equal(next.build, first.tag)
  assert.deepEqual(pages(), ['Half written', 'Kept words', 'Later words'])
  await next.quit()
})

// As when the Mac is restarted during an update, or a build hangs and is closed by force once nothing watches it any more.
const SAID = 'The update didn’t go through. Putting the earlier version back. Your work is safe.\n'
test('a build that hangs is put back at its next start, which says so, can’t be quit halfway, and opens the good one', async () => {
  const hangs = path.join(folder, 'hangs'), said = path.join(folder, 'said-while-back'), marker = path.join(base, 'Updates/launch-pending.json')
  fs.writeFileSync(hangs, '')
  offer(broken)
  const me = await start()
  assert.equal(me.build, first.tag, 'what the test before this went back to, though it was quit at once')
  await me.act('check')
  void me.act('update', broken.tag).catch(() => {})
  await me.closed()
  await until('opened once', () => JSON.parse(fs.readFileSync(marker)).launches === 1)
  for (const { pid } of processes().filter(p => p.command === '/bin/sh ' + path.join(base, 'Updates/watchdog.sh'))) process.kill(pid, 'SIGKILL')
  sweep()
  await until('it ended', () => !ours().length)
  assert.ok(fs.existsSync(marker), 'nobody put it back yet')
  const next = await start()
  assert.equal(next.build, first.tag)
  assert.equal(fs.readFileSync(said, 'utf8'), SAID)
  assert.deepEqual(next.asked, [])
  const view = await next.view()
  assert.equal(view.recovery.message, "Build 3 didn't start")
  assert.deepEqual(pages(), ['Half written', 'Kept words', 'Later words'])
  await next.act('dismiss')
  await next.quit()
  const again = await start()
  assert.equal(again.build, first.tag)
  assert.equal((await again.view()).recovery, null)
  await again.quit()
  assert.equal(fs.readFileSync(said, 'utf8'), SAID, 'and not said again')
  // The next test has the same build, as if it was new.
  fs.rmSync(hangs)
  const state = path.join(base, 'Updates/state.json')
  fs.writeFileSync(state, JSON.stringify({ ...JSON.parse(fs.readFileSync(state)), skipped: [] }))
})

test('a build that does not start is put back by itself, and says so', async () => {
  offer(broken)
  const me = await start()
  await me.act('check')
  void me.act('update', broken.tag).catch(() => {})
  await me.closed()
  const next = await current(me.pid)
  assert.equal(next.build, first.tag)
  const view = await next.view()
  assert.match(view.recovery.message, /Build 3|did not|didn.t/)
  assert.equal(view.offer?.tag === broken.tag, false, 'it is not offered again')
  assert.deepEqual(pages(), ['Half written', 'Kept words', 'Later words'])
  assert.equal((await next.act('dismiss')).recovery, null)
  await next.quit()
  assert.deepEqual(engines(), [])
})

test('damaged data is put back from the last copy, and the owner is told', async () => {
  const had = pages()
  fs.rmSync(store + '-wal', { force: true }); fs.writeFileSync(store, 'no store at all')
  const me = await start()
  assert.deepEqual(pages(), had)
  assert.match(log(), /Marlotte put your data back from its last copy The copy is from today at .* Anything you wrote after that isn’t in it\.\n\nYou can go on working\.\n\nThe data Marlotte had was damaged\. It’s kept, not deleted\./)
  await me.quit()
})

test('data that is gone is put back too, and an update and going back work after it', async () => {
  const had = pages()
  for (const end of ['-wal', '-shm', '']) fs.rmSync(store + end, { force: true })
  const me = await start()
  assert.deepEqual(pages(), had)
  assert.match(log(), /\n\nMarlotte couldn’t find its data\./)
  const state = path.join(base, 'Updates/state.json')
  fs.writeFileSync(state, JSON.stringify({ ...JSON.parse(fs.readFileSync(state)), skipped: [] }))
  assert.equal((await me.act('check')).builds.some(build => build.tag === second.tag), true)
  void me.act('update', second.tag).catch(() => {})
  await me.closed()
  const next = await current(me.pid)
  assert.equal(next.build, second.tag)
  assert.deepEqual(pages(), had)
  await until('confirmed', () => !fs.existsSync(path.join(base, 'Updates/launch-pending.json')))
  await next.quit()
  // As after any update: an earlier build is kept, and the data is damaged.
  fs.rmSync(store + '-wal', { force: true }); fs.writeFileSync(store, 'no store at all')
  const again = await start()
  assert.equal(again.build, second.tag)
  assert.deepEqual(pages(), had)
  assert.equal((await again.act('count')).leaving.state, null)
  void again.act('back', null).catch(() => {})
  await again.closed()
  const last = await current(again.pid)
  assert.equal(last.build, first.tag)
  assert.deepEqual(pages(), had)
  await last.quit()
})

test('the work of another Marlotte comes into a new one that has only been opened, its conversation goes on, and one command undoes it', async () => {
  // The other one is this one until now, under the names that scripts/try-marlotte uses. The project stays where it is.
  const { project } = JSON.parse(fs.readFileSync(path.join(crew, 'own-project.json')))
  fs.renameSync(base, trial)
  fs.renameSync(path.join(trial, 'Profile'), path.join(trial, 'test'))
  fs.writeFileSync(path.join(trial, 'ready'), '')
  // What a trial's build of this code has: the same crew-runtime.cjs, as it was packed.
  const packed = path.join(trial, 'real/Marlotte Development.app/Contents/Resources')
  fs.mkdirSync(packed, { recursive: true })
  fs.copyFileSync(path.join(app, 'Contents/Resources/app.asar'), path.join(packed, 'app.asar'))
  // And what it was packed from, naming the folder that a real trial of this name has.
  fs.mkdirSync(path.join(trial, 'real/src'))
  fs.writeFileSync(path.join(trial, 'real/src/package.json'), JSON.stringify({ buildPlan: { journal: { home: path.join(folder, '.marlotte-trial/d21-crew-' + name + 'trial', 'fixture') } } }))
  const opened = await start()
  await opened.quit()
  assert.deepEqual(pages(), [])
  fs.rmSync(path.join(project, '.git'), { recursive: true })
  execFileSync('/bin/cp', ['-Rp', path.join(trial, path.relative(base, project)) + '/.', project])
  const run = args => spawnSync(process.execPath, [path.join(__dirname, '../../scripts/bring-work'), '--into', base, '--app', app, '--name', name + 'trial', ...args], { encoding: 'utf8', env: { HOME: folder, PATH: '/usr/bin:/bin' } })
  const bring = (...args) => { const ran = run(args); assert.equal(ran.status, 0, ran.stdout + ran.stderr) }
  fs.mkdirSync(path.join(folder, 'Marlotte Trial', name + 'trial'), { recursive: true })
  bring()
  assert.ok(fs.existsSync(path.join(folder, 'Marlotte Trial', name + 'trial', 'moved')))
  // Only opened, it has nothing that a second time would leave out.
  await (await start()).quit()
  bring('--back')
  bring()
  const me = await start()
  assert.deepEqual(me.asked, [])
  assert.deepEqual(pages(), ['Half written', 'Kept words', 'Later words'])
  await me.step('answer', 1)
  await me.evaluate(`document.querySelector('[data-place=home]').click()`)
  await until('the conversation', async () => (await talking(me).page()).items.some(i => i.text?.includes('Before the update')))
  assert.equal((await talking(me).page()).session, true)
  await talking(me).say(homeBox, 'After it came')
  assert.ok((await talking(me).page()).items.some(i => i.text?.includes('Before the update')))
  await me.quit()
  bring('--back')
  assert.deepEqual(pages(), [])
  const empty = await start()
  await empty.quit()
  const again = run([])
  assert.equal(again.status, 1)
  assert.match(again.stderr, /before you went back\.\nThat was a message to your crew/)
  bring('--back')
  assert.deepEqual(pages(), ['Half written', 'Kept words', 'Later words'])
})
