'use strict'
// Run by scripts/check-conversation: ELECTRON FLEETD BASE ENROLLMENT [SHOTS].
// The owner talks with First mate in the real desktop: one sheet, a streamed reply, a message sent
// while it works, a stop, a restart, and what the conversation can't reach.
const test = require('node:test'), assert = require('node:assert/strict')
const fs = require('node:fs'), path = require('node:path')
const { spawn } = require('node:child_process')
if (!process.argv[2]) return test('conversation', { skip: 'not run: needs the desktop and Engine that scripts/check-conversation builds' })
const [electron, fleetd, base, enrollment, shots] = process.argv.slice(2)
const home = path.join(base, 'fixture')
const env = { HOME: base, PATH: '/usr/bin:/bin', MARLOTTE_FLEET_HOME: home }
const wait = ms => new Promise(go => setTimeout(go, ms))
const gone = child => child.exitCode !== null || child.signalCode !== null ? undefined : new Promise(go => child.once('exit', go))
let engine, app
async function open(stage) {
  const child = spawn(electron, [path.join(base, stage, 'src')], { env: { HOME: base, PATH: '/usr/bin:/bin' }, stdio: ['pipe', 'pipe', 'pipe'] })
  const asked = new Map()
  let ready, last = 0, said = ''
  child.stderr.on('data', part => { said = (said + part).slice(-3000) })
  const loaded = new Promise((resolve, reject) => { ready = resolve; child.once('exit', code => reject(Error('the app closed, ' + code + ' ' + said))) })
  loaded.catch(() => {})
  require('node:readline').createInterface({ input: child.stdout }).on('line', line => {
    if (line[0] !== '@') return
    const { id, ready: up, result, error } = JSON.parse(line.slice(1))
    if (up) return ready()
    error ? asked.get(id).reject(Error(error)) : asked.get(id).resolve(result)
  })
  child.setMaxListeners(0)
  app = child
  await loaded
  const run = (step, value) => new Promise((resolve, reject) => {
    asked.set(++last, { resolve, reject })
    child.once('exit', () => reject(Error('the app closed ' + said)))
    child.stdin.write(JSON.stringify({ id: last, step, value }) + '\n')
  })
  const evaluate = text => run('evaluate', text)
  const until = async (text, what = text) => {
    for (let i = 0; i < 300; i++) { if (await evaluate(`Boolean(${text})`)) return; await wait(50) }
    if (shots) await run('shot', path.join(shots, 'failed.png'))
    throw Error('waited for ' + what + ' | ' + await evaluate('document.querySelector("main").innerText.slice(0, 1500)') + ' | ' + JSON.stringify(await run('questions')))
  }
  const seen = selector => `[...document.querySelectorAll(${JSON.stringify(selector)})].find(e => e.getClientRects().length && !e.disabled)`
  const me = {
    run, evaluate, until,
    async click(selector) { await until(seen(selector), selector); await run('click', selector) },
    says: words => until(`document.querySelector('main').innerText.includes(${JSON.stringify(words)})`, JSON.stringify(words)),
    async write(selector, words) { await until(seen(selector), selector); await evaluate(`document.querySelector(${JSON.stringify(selector)}).focus()`); await run('type', words) },
    shot: async name => { if (shots) await run('shot', path.join(shots, name + '.png')) },
    async quit(working) {
      asked.set(++last, { resolve() {}, reject() {} })
      child.stdin.write(JSON.stringify({ id: last, step: 'quit' }) + '\n')
      if (working) await me.click('[data-crew-action=quit]').catch(() => {})
      await gone(child)
    },
  }
  return me
}
test('conversation', { timeout: 240_000 }, async t => {
  t.after(async () => { for (const p of [app, engine]) if (p && gone(p)) { p.kill('SIGKILL'); await gone(p) } })
  engine = spawn(fleetd, { env, stdio: 'ignore' })
  await wait(1500)
  fs.writeFileSync(path.join(base, 'private words.txt'), 'His own')
  let me = await open('talk')
  const crew = (name = 'first-mate') => me.evaluate(`window.offlineVoyage.crew.read().then(v => v.roles.find(r => r.name === '${name}'))`)
  const box = 'section.crew:not([hidden]) textarea[data-crew-composer], [data-crew-page] textarea[data-crew-composer]'
  const say = async words => { await me.write(box, words); await me.run('key', ['Return']) }
  const thread = async () => (await crew()).thread.map(i => [i.kind, i.text ?? i.event])
  const visit = name => me.evaluate(`document.querySelector('[data-crew-rail="${name}"]').click()`)
  await me.run('size', [1280, 900])
  // Nobody has added First mate, and it is there to write to.
  await until(async () => (await crew())?.assignment === 'vacant')
  await visit('first-mate')
  await me.says('can only talk for now. It can’t see your project')

  // The sheet refused: nothing runs, nothing was sent, and the words are still there.
  await say('Hello')
  await me.says('Not sent.')
  assert.equal((await crew()).running, false)
  assert.equal(await me.evaluate(`document.querySelector('[data-crew-page] textarea').value`), 'Hello')
  assert.deepEqual(await thread(), [])

  // Allowed: that one sheet is all there is, and the reply is written as it comes.
  await me.run('answer', 'last')
  await me.run('key', ['Return'])
  await me.until(`document.querySelector('[data-crew-body][aria-busy=true]')`, 'a reply being written')
  await me.until(`document.querySelector('[data-crew-body] table') && document.querySelector('[data-crew-body] ol') && document.querySelector('[data-crew-body] pre') && !document.querySelector('[aria-busy=true]')`, 'the whole reply')
  assert.deepEqual(await me.run('questions'), ['Let this session hold First mate?', 'Let this session hold First mate?'])
  await me.shot('1-reply')

  // Written while it works, a message waits in sight and goes next.
  await say('take your time')
  await me.until(`document.querySelector('[data-crew-body][aria-busy=true]')`, 'working')
  // One button: Stop, until there are words to send.
  const buttons = () => me.evaluate(`[...document.querySelectorAll('[data-crew-page] [data-crew-box] button')].filter(b => b.getClientRects().length).map(b => b.dataset.crewAction).join()`)
  assert.equal(await buttons(), 'stop')
  await say('what have I said?')
  await me.says('Sends when First mate finishes')
  // It waits below the reply still being written.
  assert.deepEqual((await crew()).thread.slice(-2).map(i => [i.kind, !!i.writing, !!i.queued]), [['role', true, false], ['you', false, true]])
  await me.shot('2-waiting')
  // Stop ends that reply, not the conversation.
  await me.click('[data-crew-stop]')
  await me.says('You stopped this reply')
  await me.until(`[...[...document.querySelectorAll('[data-crew-body]')].at(-1).querySelectorAll('li')].map(x => x.textContent).join() === 'Hello,take your time'`, 'what it remembers')
  assert.equal((await crew()).running, true)
  // Two replies stopped one after the other: the second press is the second reply's.
  await say('take your time')
  await say('take your time again')
  await me.says('Sends when First mate finishes')
  await me.click('[data-crew-stop]')
  await until(async () => (await crew()).thread.at(-1).writing)
  await me.click('[data-crew-stop]')
  await until(async () => (await crew()).status === 'idle')
  assert.equal((await crew()).running, true)

  // What the program itself can reach, tried from inside it.
  await say('reach')
  await me.says('project EPERM, write EPERM, copy EPERM, owner EPERM, home EPERM, Engine EPERM')
  // No login, said as what it is.
  await say('signed out')
  await me.says('Claude isn’t signed in on this Mac')
  assert.ok(!(await thread()).some(([, words]) => /login/.test(words)))
  const before = await thread()

  // Closed and opened again: the whole conversation, and First mate still knows it, with no sheet.
  await until(async () => (await crew()).status === 'idle')
  await me.quit()
  me = await open('talk')
  await until(async () => (await crew())?.assignment !== 'unknown')
  assert.deepEqual((await thread()).slice(0, before.length), before)
  await visit('first-mate')
  await me.says('You stopped this reply')
  await say('what have I said?')
  await me.until(`[...document.querySelectorAll('[data-crew-body] li')].some(x => x.textContent === 'reach')`, 'what it still remembers')
  await me.shot('3-again')
  assert.deepEqual(await me.run('questions'), [])
  assert.ok(!(await thread()).some(([, words]) => /^recalled/.test(words)))
  // The box grows with the words. Scrolled away, the page stays where it is while a reply comes.
  const tall = () => me.evaluate(`document.querySelector('[data-crew-page] textarea').offsetHeight`), low = await tall()
  await me.write(box, 'line one')
  await me.run('key', ['Return', 'shift'])
  await me.run('type', 'line two')
  assert.equal(await me.evaluate(`document.querySelector('[data-crew-page] textarea').value`), 'line one\nline two')
  assert.ok(await tall() > low)
  const foot = () => me.evaluate(`(m => m.scrollHeight - m.clientHeight - m.scrollTop)(document.querySelector('main'))`)
  assert.ok(await foot() < 4)
  await me.run('key', ['Return'])
  await until(async () => (await crew()).status === 'idle')
  await wait(200)
  assert.ok(await foot() < 4)
  await say('take your time')
  await me.until(`document.querySelector('[data-crew-body][aria-busy=true]')`, 'working')
  await me.evaluate(`document.querySelector('main').scrollTop = 0`)
  await wait(400)
  assert.equal(await me.evaluate(`document.querySelector('main').scrollTop`), 0)
  await me.click('[data-crew-stop]')

  // Closed while a message waits: it never went, and says so.
  await until(async () => (await crew()).status === 'idle')
  await say('take your time')
  await me.until(`document.querySelector('[data-crew-body][aria-busy=true]')`, 'working')
  await say('too late')
  await me.says('Sends when First mate finishes')
  await me.quit(true)
  me = await open('talk')
  await until(async () => (await crew())?.assignment !== 'unknown')
  const late = (await crew()).thread.find(i => i.text === 'too late')
  assert.equal(late?.unsent, true)
  assert.equal(late.queued, undefined)
  await me.quit()

  // Not switched on, nothing can be written to anyone.
  me = await open('off')
  await until(async () => (await crew())?.assignment)
  assert.equal((await crew()).talk, undefined)
  await visit('first-mate')
  await me.until(`document.querySelector('[data-crew-page] textarea').disabled`)
  await me.quit()
})
// As scripts/try-marlotte prepare leaves it: a new base holding the same store, so the Engine still has
// the last session as First mate and the app has no record of it.
test('after a rebuild', { timeout: 120_000 }, async t => {
  t.after(async () => { for (const p of [app, engine]) if (p && gone(p)) { p.kill('SIGKILL'); await gone(p) } })
  engine.kill()
  await gone(engine)
  const store = path.join(home, 'fleet.sqlite'), kept = path.join(base, 'kept.sqlite')
  const talk = path.join(base, 'fixture.crew-hosts/marlotte/first-mate.conversation.json'), was = fs.readFileSync(talk)
  new (require('node:sqlite').DatabaseSync)(store).prepare('VACUUM INTO ?').run(kept)
  fs.renameSync(path.join(base, 'launch'), path.join(base, 'launched'))
  for (const name of ['fixture', 'project', 'fixture.crew-hosts', 'fixture.crew-worktrees']) fs.rmSync(path.join(base, name), { recursive: true, force: true })
  require('node:child_process').execFileSync(path.join(__dirname, '../../scripts/assemble-desktop'), ['lay', base, enrollment], { env: { ...process.env, HOME: base } })
  fs.rmSync(path.join(base, 'launch'), { recursive: true })
  fs.renameSync(path.join(base, 'launched'), path.join(base, 'launch'))
  fs.renameSync(kept, store)
  fs.writeFileSync(talk, was, { mode: 0o600 })
  const root = path.join(__dirname, '../..'), slot = path.join(base, 'again/src')
  require('node:child_process').execFileSync(process.execPath, [path.join(root, 'desktop/package.mjs'), base, 'again', 'test', 'journal', path.join(path.dirname(fleetd), 'marlotte'), home, path.join(base, 'project')],
    { env: { ...process.env, CREW_TALK: 'sample', CREW_CLAUDE: path.join(base, 'launch/claude'), CREW_SHIP: 'marlotte' }, stdio: ['ignore', 'ignore', 'inherit'] })
  fs.copyFileSync(path.join(root, 'desktop/tests/fixtures/pages-desktop-main.cjs'), path.join(slot, 'build-test.cjs'))
  const pkg = path.join(slot, 'package.json')
  fs.writeFileSync(pkg, JSON.stringify({ ...JSON.parse(fs.readFileSync(pkg)), main: 'build-test.cjs', silent: true }))
  engine = spawn(fleetd, { env, stdio: 'ignore' })
  await wait(1500)
  const me = await open('again')
  const crew = () => me.evaluate(`window.offlineVoyage.crew.read().then(v => v.roles.find(r => r.name === 'first-mate'))`)
  await until(async () => !['unknown', undefined].includes((await crew())?.assignment))
  await me.evaluate(`document.querySelector('[data-crew-rail="first-mate"]').click()`)
  await me.run('answer', 'last')
  // Every message is there, and a new session is told them.
  const before = JSON.parse(was).thread
  assert.ok(before.length > 10)
  assert.deepEqual((await crew()).thread, before)
  await me.write('[data-crew-page] textarea[data-crew-composer]', 'what have I said?')
  await me.run('key', ['Return'])
  await me.says('New session. First mate was given the conversation above.')
  await until(async () => (await crew()).status === 'idle' && (await crew()).thread.at(-1).kind === 'role')
  const told = (await crew()).thread.at(-1).text
  for (const words of ['Hello', 'take your time', 'reach']) assert.match(told, new RegExp('^- ' + words + '$', 'm'))
  assert.doesNotMatch(told, /too late/) // it never went
  await me.shot('4-rebuilt')
  assert.deepEqual(await me.run('questions'), ['Let this session hold First mate?'])
  await until(async () => (await crew()).status === 'idle')
  await me.quit()
})
async function until(fact) {
  for (let i = 0; i < 300; i++) { if (await fact()) return; await wait(100) }
  throw Error('waited for ' + fact)
}
