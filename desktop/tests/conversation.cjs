'use strict'
// Run by scripts/check-conversation: ELECTRON FLEETD BASE ENROLLMENT [SHOTS].
// The owner works with First mate in the real desktop: picks a project, sees each tool call, answers
// what it asks, writes while it works, stops it, and finds it all again after a restart.
const test = require('node:test'), assert = require('node:assert/strict')
const fs = require('node:fs'), path = require('node:path')
const { spawn, execFileSync } = require('node:child_process')
const { quiz } = require('./fixtures/quiz-journal.cjs')
const { write } = require('../decision-text.cjs')
const commands = require('./fixtures/conversation-commands.cjs')
if (!process.argv[2]) return test('conversation', { skip: 'not run: needs the desktop and Engine that scripts/check-conversation builds' })
const [electron, fleetd, base, enrollment, shots] = process.argv.slice(2)
const home = path.join(base, 'fixture')
const env = { HOME: base, PATH: '/usr/bin:/bin', MARLOTTE_FLEET_HOME: home }
const wait = ms => new Promise(go => setTimeout(go, ms))
// What answers for the owner takes no press in the first moment it is there (workspace/browser/settles.ts).
const ANSWERS = /data-(quiz-|approve-|sitting-action|crew-action=answer|own-act=(allow|always|answers|deny|run))/
const gone = child => child.exitCode !== null || child.signalCode !== null ? undefined : new Promise(go => child.once('exit', go))
let engine, app
// Up once it answers, however busy the Mac is.
const start = async () => {
  engine = spawn(fleetd, { env, stdio: 'ignore' })
  for (let i = 0; ; i++) {
    await wait(250)
    if (await owner('catalogue.list', {}).then(() => true, () => false)) return
    assert.ok(i < 120, 'the Engine never answered')
  }
}
async function owner(op, input) {
  const data = JSON.stringify({ op, v: 1, input, idempotency_key: require('node:crypto').randomUUID() })
  const reply = await new Promise((resolve, reject) => require('node:http').request({ socketPath: path.join(home, 'fleet.sock'), path: '/v1/call', method: 'POST',
    headers: { 'content-type': 'application/json', 'content-length': Buffer.byteLength(data), 'marlotte-owner': fs.readFileSync(path.join(home, 'private/owner.token'), 'utf8').trim() } }, async res => {
    const parts = []; for await (const part of res) parts.push(part); resolve(JSON.parse(Buffer.concat(parts)))
  }).on('error', reject).end(data))
  assert.equal(reply.ok, true, JSON.stringify(reply))
  return reply.result
}
async function open(stage, asItOpens) {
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
    // Electron says only that a script failed, so this says which.
    asked.set(++last, { resolve, reject: error => reject(Error(`${error.message} | ${step} ${JSON.stringify(value)}`)) })
    child.once('exit', () => reject(Error('the app closed ' + said)))
    child.stdin.write(JSON.stringify({ id: last, step, value }) + '\n')
  })
  const evaluate = text => run('evaluate', text)
  const until = async (text, what = text) => {
    for (let i = 0; i < 300; i++) { if (await evaluate(`Promise.resolve(${text}).then(Boolean)`)) return; await wait(50) }
    if (shots) await run('shot', path.join(shots, 'failed.png'))
    throw Error('waited for ' + what + ' | ' + await evaluate('document.querySelector("main").innerText.slice(0, 1500)') + ' | ' + JSON.stringify(await run('questions')))
  }
  const seen = selector => `[...document.querySelectorAll(${JSON.stringify(selector)})].find(e => e.getClientRects().length && !e.disabled)`
  // As long as the app takes no press on it: the same button, in view and in the same place, for that moment.
  // Counted from a frame that showed it: a window that is out of sight can go a second without one.
  const still = selector => evaluate(`new Promise(done => { let was, since = performance.now(), n = 0; const look = () => {
    const b = document.querySelector(${JSON.stringify(selector)}); b?.scrollIntoView({ block: 'nearest' }); const r = b?.getBoundingClientRect(), now = b && [b.outerHTML, Math.round(r.x), Math.round(r.y)].join()
    if (now !== was) { was = now; since = performance.now() }
    if (b && performance.now() - since > 700 || ++n > 200) done(1); else requestAnimationFrame(() => setTimeout(look, 50)) }; requestAnimationFrame(look) })`)
  const me = {
    run, evaluate, until, still,
    async click(selector) { await until(seen(selector), selector); if (ANSWERS.test(selector)) await still(selector); await run('click', selector) },
    // A request takes no press until it has been on screen for a moment.
    async answer(action) { const button = `[data-own-ask] [data-own-act=${action}]`; await me.click(button) },
    says: words => until(`document.querySelector('main').innerText.includes(${JSON.stringify(words)})`, JSON.stringify(words)),
    async write(selector, words) { await until(seen(selector), selector); await evaluate(`document.querySelector(${JSON.stringify(selector)}).focus()`); await run('type', words) },
    // The conversation fills its place at every picture: its head in view, and the box at the foot of the window.
    async placed(name) {
      const at = await evaluate(`(() => { const own = [...document.querySelectorAll('[data-own]')].find(x => ['whole', 'beside'].includes(x.dataset.view) && x.getClientRects().length); if (!own) return
        const r = x => { const { top, bottom } = own.querySelector(x).getBoundingClientRect(); return [top, bottom].map(Math.round) }, main = document.querySelector('main').getBoundingClientRect()
        return { view: own.dataset.view, head: r('[data-own-head]'), box: r('[data-own-box]'), top: Math.round(main.top), foot: innerHeight } })()`)
      if (at) assert.ok(at.head[0] >= at.top - 1 && at.head[1] <= at.box[0] && Math.abs(at.foot - at.box[1]) <= 24, `${name}: the conversation isn't in its place | ${JSON.stringify(at)}`)
    },
    shot: async name => { await me.placed(name); if (shots) await run('shot', path.join(shots, name + '.png')) },
    async quit() {
      asked.set(++last, { resolve() {}, reject() {} })
      child.stdin.write(JSON.stringify({ id: last, step: 'quit' }) + '\n')
      await gone(child)
    },
  }
  // The window can say it is loaded a moment before the app has drawn anything.
  await until(`document.querySelector('[data-place=home]')`, 'the app to be drawn')
  // Its steps are written for this size, except where they look at the window as it opens.
  if (!asItOpens) await run('size', [1180, 800])
  return me
}
test('conversation', { timeout: process.env.EVERY_KILL ? 900_000 : 480_000 }, async t => {
  t.after(async () => { for (const p of [app, engine]) if (p && gone(p)) { p.kill('SIGKILL'); await gone(p) } })
  await start()
  let me = await open('own')
  // The sessions this app started, and nobody else's.
  const sessions = () => {
    const its = execFileSync('/bin/ps', ['-A', '-o', 'pid=,ppid=,command='], { encoding: 'utf8', maxBuffer: 1e8 }).split('\n').map(l => l.trim().split(/\s+/)).filter(([, parent, ...command]) => Number(parent) === app.pid && command.includes('stream-json'))
    assert.ok(its.length)
    return its.map(([pid]) => Number(pid))
  }
  const page = () => me.evaluate(`window.offlineVoyage.crew.own.page('first-mate')`)
  const box = '[data-own=first-mate] textarea[data-crew-composer]'
  const emptied = () => me.until(`!document.querySelector('${box}').value`, 'the box to empty')
  const say = async words => { await me.write(box, words); await me.run('key', ['Return']); await emptied() }
  const idle = async () => { for (let i = 0; i < 300; i++) { const p = await page(); if (p.state === 'idle' && !p.items.some(i => i.queued || i.sending)) return p; await wait(30) } assert.fail('still working') }
  const buttons = () => me.evaluate(`[...document.querySelectorAll('[data-own-bar] > button')].filter(b => b.getClientRects().length).map(b => b.dataset.ownAct).join()`)
  await me.run('size', [1280, 900])

  // This Ship has no folder yet, so it is asked for where he writes. Nothing else is asked.
  await me.evaluate(`document.querySelector('[data-link=conversations], [data-place=conversations]').click()`)
  await me.shot('0-list')
  await me.click('[data-own-open=first-mate]')
  await me.says('Which folder is this Ship’s work in?')
  await me.write(box, 'Hello')
  await me.run('key', ['Return'])
  await me.says('Choose this Ship’s folder first.')
  await me.shot('1-first')
  await me.run('folder', path.join(base, 'work'))
  await me.click('[data-own-folder] [data-own-act=project]')
  await me.until(`window.offlineVoyage.crew.own.page('first-mate').then(p => p.name_of_project === 'work')`, 'the folder')
  await me.until(`!document.querySelector('[data-own-folder] button')`, 'the question to go')
  // Its mode comes from his settings, so none is claimed before Claude Code says it.
  assert.equal(await me.evaluate(`document.querySelector('[data-own-pick=mode]').ariaLabel`), 'As Claude Code is set')
  // A script's Send, just after he pressed something else, gives nobody a role.
  await me.evaluate(`window.offlineVoyage.crew.own.act({ role: 'first-mate', action: 'send', text: 'From a script' })`)
  await me.says('First mate hasn’t started')
  await me.shot('1b-not-started')
  assert.equal((await owner('crew.roles', { scope: { ship: 'marlotte' } })).roles.length, 0)
  await me.click('[data-own-act=drop]')
  await me.click(box)
  await me.run('key', ['Return'])
  await me.says('You said Hello')
  await emptied()
  assert.deepEqual(await me.run('questions'), [])
  const [role] = (await owner('crew.roles', { scope: { ship: 'marlotte' } })).roles
  assert.deepEqual([role.name, role.holder.harness], ['first-mate', 'Claude Code'])
  // Both sides are Engine messages, each under its own name.
  const said = async () => {
    const list = await owner('threads.list', { scope: { ship: 'marlotte' } })
    assert.equal(list.threads.length, 1)
    return (await owner('threads.read', { thread: list.threads[0].thread, limit: 200 })).messages.map(m => [m.from === 'owner', m.body])
  }
  // The reply is on this Mac's disk before the Engine has it, so it can take a moment.
  for (let n = 0; n < 100 && (await said()).length < 2; n++) await wait(100)
  assert.deepEqual(await said(), [[true, 'Hello'], [false, 'You said **Hello**']])
  // Marlotte's own tools come with the role.
  await say('look at the Voyages')
  await me.says('Those are the Voyages.')
  assert.equal((await idle()).items.find(i => i.name === 'mcp__marlotte__voyages').error, undefined)
  await me.says('Looked at the Voyages')

  const { code, state } = commands.spots(me), walk = { me, say, idle, page, box, sessions, act: more => me.evaluate(`window.offlineVoyage.crew.own.act(${JSON.stringify({ role: 'first-mate', ...more })})`) }
  await commands.plays(walk)
  await commands.answers(walk)
  await commands.withdrawn(walk)

  // A change waits, shows itself, and goes ahead when allowed.
  await say('change notes')
  await me.until(`document.querySelector('[data-own-ask] [data-add]')`, 'the change')
  await me.shot('2-asks')
  await me.answer('allow')
  await me.says('That is all.')
  const { folder } = await idle()
  assert.match(fs.readFileSync(path.join(folder, 'notes.txt'), 'utf8'), /TWO/)
  assert.match(fs.readFileSync(path.join(base, 'work/notes.txt'), 'utf8'), /two/)
  // Each line opens on what it did.
  await me.click('[data-own-item=tool] summary:has(small)')
  await me.until(`document.querySelector('details[open] [data-own-diff] [data-add]')`, 'the change, opened')
  assert.ok(!(await me.evaluate(`document.querySelector('main').innerText`)).includes('@@'))
  await say('make a file')
  await me.answer('always')
  await idle()
  // A helper's question stands in the open, and folds under the helper once it's answered.
  await say('send a helper')
  // Allowed from the keyboard, pressed twice, with something half written: that stays where it is.
  const allow = '[data-own-ask] [data-own-act=allow]', typed = '[data-crew-composer=first-mate]'
  await me.until(`document.querySelector('${allow}')`, 'the helper’s question')
  await me.evaluate(`{ const x = document.querySelector('${typed}'); x.value = 'Not finished'; x.dispatchEvent(new Event('input', { bubbles: true })) }`)
  await new Promise(go => setTimeout(go, 700))
  await me.evaluate(`document.querySelector('${allow}').focus()`)
  await me.run('key', ['Return'])
  await new Promise(go => setTimeout(go, 200))
  await me.run('key', ['Return'])
  await me.says('The helper is done.')
  assert.equal(await me.evaluate(`document.querySelector('${typed}').value`), 'Not finished')
  await me.evaluate(`{ const x = document.querySelector('${typed}'); x.value = ''; x.dispatchEvent(new Event('input', { bubbles: true })) }`)
  await me.click('[data-own-thread] > li:nth-last-child(2) summary')
  await me.until(`document.querySelectorAll('[data-own-inner] > li').length === 2`, 'what the helper did')
  await me.says('A helper finished:')
  await me.shot('9-helper')
  await say('list the work')
  await me.says('1 of 3 done')
  await say('ask me')
  await me.until(`document.querySelector('[data-own-ask] [data-own-choice]')`, 'the question')
  await me.shot('3-question')
  await me.click('[data-own-choice]')
  await me.answer('answers')
  await me.says('"Who gets a reminder?"="Everyone"')

  // / and @ offer what there is, and Return takes the one shown.
  await me.write(box, '/con')
  await me.until(`document.querySelector('[data-own-offers] li')?.innerText.includes('/context')`, 'the commands')
  await me.shot('4-commands')
  await me.run('key', ['Return'])
  assert.equal(await me.evaluate(`document.querySelector('${box}').value`), '/context ')
  await me.evaluate(`document.querySelector('${box}').value = ''`)
  await me.write(box, 'Look at @not')
  await me.until(`document.querySelector('[data-own-offers] li')?.innerText.includes('notes.txt')`, 'the files')
  await me.run('key', ['Return'])
  assert.equal(await me.evaluate(`document.querySelector('${box}').value`), 'Look at notes.txt ')
  assert.equal(await me.evaluate(`document.querySelector('[data-own-piece]').innerText.trim()`), 'notes.txt')
  await me.click('[data-own-piece-drop]')
  await me.evaluate(`document.querySelector('${box}').value = ''`)

  // Return sends, Shift-Return adds a line, and the box grows.
  const tall = () => me.evaluate(`document.querySelector('${box}').offsetHeight`), low = await tall()
  await me.write(box, 'line one')
  await me.run('key', ['Return', 'shift'])
  await me.run('type', 'line two')
  assert.equal(await me.evaluate(`document.querySelector('${box}').value`), 'line one\nline two')
  assert.ok(await tall() > low)
  await me.run('key', ['Return'])
  await idle()

  // A link to something in Marlotte opens it when pressed, and only then. What was being typed is still there after.
  const { page: linkedPage } = await owner('pages.save', { ship: 'marlotte', change: { kind: 'create', title: 'Reminder wording', paragraphs: ['Your class is tomorrow.'] } })
  await say(`Read [the wording](marlotte:page/${linkedPage}) and [the old plan](marlotte:voyage/gone)`)
  await idle()
  await me.write(box, 'Half a thought')
  await me.shot('4b-link')
  await me.click('[data-own-item=role] [data-in-app^="marlotte:page/"]')
  await me.until(`document.querySelector('main').innerText.includes('Your class is tomorrow.') || [...document.querySelectorAll('main [data-page-text], main textarea, main [data-words]')].some(x => (x.value ?? x.innerText).includes('Your class is tomorrow.'))`, 'the Page')
  await me.shot('4c-linked')
  await me.evaluate(`[...document.querySelectorAll('button')].find(b => b.getClientRects().length && b.textContent.includes('Back to conversation')).click()`)
  await me.until(`document.querySelector('${box}')?.getClientRects().length`, 'the conversation again')
  assert.equal(await me.evaluate(`document.querySelector('${box}').value`), 'Half a thought')
  await me.click('[data-own-item=role] [data-in-app="marlotte:voyage/gone"]')
  await me.until(`document.body.innerText.includes('That isn’t in Marlotte any more.')`, 'that it is gone')
  await me.shot('4d-gone')
  await me.evaluate(`document.querySelector('${box}').value = ''`)
  // Long enough to still be coming when he has scrolled all the way up.
  await say('take your time over it')
  await me.until(`document.querySelector('[data-own-thread] [aria-busy=true]')`, 'writing')
  // Stop is on the line that says what it is doing. What waits to be read is last, below the reply being written.
  await me.until(`document.querySelector('[data-own-now] [data-own-act=stop]')?.getClientRects().length`, 'Stop')
  assert.equal(await buttons(), '')
  await say('Hello again')
  await me.says('First mate reads this next')
  assert.deepEqual(await me.evaluate(`[...document.querySelectorAll('[data-own-thread] > li')].slice(-2).map(e => e.dataset.ownItem)`), ['role', 'you'])
  await me.shot('5-waiting')
  // Scrolled away, the page stays where it is while the reply comes.
  await me.run('top', '[data-own-scroll]')
  await me.until(`document.querySelector('[data-own-scroll]').scrollTop === 0`, 'the top')
  await wait(300)
  assert.equal(await me.evaluate(`document.querySelector('[data-own-scroll]').scrollTop`), 0)
  await me.click('[data-own-act=stop]')
  await me.says('You said Hello again')
  await idle()
  // One that waits until it's done goes by itself, once, after the turn it waited for.
  await say('take your time')
  await me.until(`document.querySelector('[data-own-thread] [aria-busy=true]')`, 'writing')
  await me.write(box, 'And then this')
  assert.equal(await buttons(), 'later,send')
  await me.run('key', ['Return', 'alt'])
  await me.until(`document.querySelector('[data-own-later] li')?.innerText.includes('And then this')`, 'what waits')
  await me.shot('5-later')
  await me.says('You said And then this')
  await idle()
  assert.equal((await said()).filter(([, body]) => body === 'And then this').length, 1)
  // Its mode and its model are menus under the box, for the pointer and the keyboard.
  const mode = () => me.evaluate(`document.querySelector('[data-own-pick=mode]').ariaLabel`)
  const manual = await mode()
  await me.click('[data-own-pick=mode]')
  await me.shot('5a-mode')
  await me.run('key', ['Down'])
  await me.run('key', ['Return'])
  await me.until(`document.querySelector('[data-own-pick=mode]').ariaLabel !== '${manual}' && !document.querySelector('[data-own] [role=menu]')`, 'the mode chosen')
  assert.equal((await page()).mode, 'acceptEdits')
  await me.run('size', [390, 800])
  await me.write(box, 'x')
  await me.shot('5a-narrow')
  assert.deepEqual(await me.evaluate(`[...document.querySelectorAll('[data-own-picks] button')].filter(b => { const r = b.getBoundingClientRect(); return [...b.children].some(x => { const c = x.getBoundingClientRect(); return c.left < r.left || c.right > r.right || x.tagName === 'SPAN' && x.scrollWidth > x.clientWidth }) }).map(b => b.ariaLabel)`), []) // its tip isn't part of it
  await me.evaluate(`document.querySelector('${box}').value = ''`)
  await me.run('size', [1280, 900])

  // The app opened again has all of it, and First mate remembers.
  // Unless the Engine has the words, they aren't sent, and the conversation says so.
  engine.kill('SIGKILL')
  await gone(engine)
  await say('Are you there?')
  await me.says('Not sent')
  await me.shot('5b-engine')
  await start()
  await me.click('[data-own-act=again]')
  await me.says('You said Are you there?')
  await idle()
  await wait(300)
  assert.equal((await said()).filter(([, body]) => body === 'Are you there?').length, 1)

  await me.until(`window.offlineVoyage.crew.own.page('first-mate').then(p => !p.items.some(i => i.unrecorded))`, 'all of it kept')
  const paste = async (colour = '#d97757') => {
    await me.evaluate(`{ const c = document.createElement('canvas'), x = c.getContext('2d'); x.fillStyle = '${colour}'; x.fillRect(0, 0, 300, 150); new Promise(go => c.toBlob(go)).then(b => { const d = new DataTransfer(); d.items.add(new File([b], 'sketch.png', { type: 'image/png' })); document.querySelector('${box}').dispatchEvent(new ClipboardEvent('paste', { clipboardData: d, bubbles: true, cancelable: true })) }) }`)
    await me.until(`document.querySelector('[data-own-picture-drop]')`, 'the picture')
  }
  // Words not sent are there when it opens again.
  await me.write(box, 'And one more thing')
  await paste()
  await wait(300)
  // One is still running as the app closes.
  await me.click(code(1) + ' [data-own-act=run]')
  await state(1, 'running')
  await me.until(`document.querySelector('${code(1)} [data-own-out]').innerText === 'start'`, 'its first line')
  const lines = p => p.order.map(id => p.items.find(i => i.id === id)).map(i => [i.kind, i.text ?? i.name ?? i.command, i.output?.replace('^C', ''), i.unrecorded])
  const before = lines(await page())
  await commands.quits(me, before.findLast(([kind]) => kind === 'run')[1])
  me = await open('own')
  await me.until(`window.offlineVoyage.crew.own.page('first-mate').then(p => !p.reading)`, 'what was said')
  assert.deepEqual(lines(await page()), before)
  assert.equal((await page()).items.findLast(i => i.kind === 'run').closed, true)
  await me.evaluate(`document.querySelector('[data-place=home]').click()`)
  await me.until(`document.querySelector('[data-home-ask] textarea')?.value === 'And one more thing'`, 'the unsent words')
  await me.evaluate(`{ const f = document.querySelector('[data-home-ask] textarea'); f.value = ''; f.dispatchEvent(new Event('input', { bubbles: true })) }`)
  assert.equal(await me.evaluate(`document.querySelector('[data-home-ask] [data-own-picture-drop]').getAttribute('aria-label')`), 'Remove sketch.png')
  await me.shot('6a-draft')
  await me.click('[data-home-ask] [data-own-picture-drop]')
  // Written on Home, it opens the conversation there.
  await me.evaluate(`document.querySelector('[data-place=home]').click()`)
  await me.until(`document.querySelector('[data-home-ask] textarea')?.getClientRects().length`, 'the box on Home')
  await me.shot('6-home')
  await me.write('[data-home-ask] textarea', 'what have I said?')
  await me.run('key', ['Return'])
  await me.until(`document.querySelector('[data-own=first-mate]')?.getClientRects().length`, 'the conversation')
  await me.says('what have I said?')
  const told = (await idle()).items.at(-1).text
  for (const words of ['Hello', 'change notes', 'ask me']) assert.match(told, new RegExp('^- ' + words + '$', 'm'))
  await me.shot('7-again')
  assert.deepEqual(await me.run('questions'), []) // the role is still its own

  // A quiz on a Voyage. First mate asks with its own tool under its own role, the owner answers, and all of it is the Engine's.
  const { cli } = JSON.parse(fs.readFileSync(path.join(base, 'own/src/package.json'), 'utf8')).buildPlan.journal, V = 'reminders'
  const marlotte = (...args) => JSON.parse(execFileSync(cli, ['--json', ...args], { env, encoding: 'utf8' })).result
  const journal = () => marlotte('--caller', 'app:observer', 'call', 'voyage.entries', '--op-version', '2', '--input', JSON.stringify({ voyage: V })).entries
  const waiting = () => marlotte('--caller', 'app:observer', 'call', 'voyage.list', '--op-version', '1', '--input', '{}').voyages[0].waiting
  const asked = () => journal().filter(x => x.body.status === 'requested'), given = () => journal().filter(x => x.kind === 'decision' && x.body.status === 'resolved')
  marlotte('--caller', 'person:owner', 'call', 'voyage.record', '--op-version', '2', '--idempotency-key', 'voyage-1', '--input',
    JSON.stringify({ voyage: V, kind: 'voyage', level: 'recorded', body: { title: 'Remind students before class', goal: 'Nobody forgets a class.', scope: 'ship', status: 'open' } }))
  fs.writeFileSync(path.join(base, 'quiz.json'), JSON.stringify(quiz))
  // The tabs show once there is more than the Overview.
  const voyage = async () => { await me.evaluate(`document.querySelector('[data-place=home]').click()`); await me.click(await me.evaluate(`document.querySelector('[role=treeitem][data-slug=${V}]')?.getClientRects().length ? '[role=treeitem][data-slug=${V}]' : '[data-journey-row]'`)); await me.until(`document.querySelector('#journal-title')?.getClientRects().length`, 'the Voyage'); if (await me.evaluate(`!!document.querySelector('[data-voyage-views] [data-view=overview]')?.getClientRects().length`)) await me.click('[data-voyage-views] [data-view=overview]'); await me.says('Nobody forgets a class.') }
  // It can be asked for right after a restart, before First mate has been talked to.
  await me.quit()
  me = await open('own')
  await voyage()
  await me.click('[data-quiz-ask]')
  await me.says('Three things would change the plan.')
  await me.says('1 of 3')
  await me.shot('10-quiz-asked')
  // The same for a Voyage and a decision that waits.
  const [ask] = asked(), linkTo = to => me.click(`[data-own-item=role] [data-in-app="marlotte:${to}"]`), back = async () => {
    await me.until(`document.querySelector('[data-own-open=first-mate]')?.getClientRects().length || (document.querySelector('[data-link=conversations], [data-place=conversations]')?.click(), false)`, 'the conversations'); await me.click('[data-own-open=first-mate]') }
  await say(`[Voyage](marlotte:voyage/${V}) [Question](marlotte:decision/${V}/${ask.id})`); await idle()
  await linkTo('voyage/' + V); await me.says('First mate has 3 questions'); await back()
  await linkTo(`decision/${V}/${ask.id}`); await me.until(`document.querySelector('#quiz-title')?.getClientRects().length`, 'the question, in its quiz'); await back()
  assert.deepEqual(asked().map(x => [x.caller, x.body.question, x.body.options, x.body.waiting_on]), quiz.map(q => ['agent:first-mate@marlotte', write(q).question, write(q).options, 'owner']))
  assert.equal(waiting(), 3)
  // The Voyage's page keeps the same question, out of sight, once a link has been there and back.
  const here = '[data-own=first-mate] '
  // The first is answered right where it was asked, and the rest on the Voyage.
  const heading = words => me.until(`[...document.querySelectorAll('[id$=quiz-title]')].some(x => x.getClientRects().length && x.textContent === ${JSON.stringify(words)})`, words)
  await heading(quiz[0].question)
  await me.click(here + '[data-quiz-choice]')
  await me.write(here + '[data-quiz-form] textarea', 'Not in August')
  await me.shot('11-quiz')
  await me.click(here + '[data-quiz-answer]')
  await heading(quiz[1].question)
  // What is typed is a draft on this Mac, never an answer, and it is still there after a restart.
  await me.write(here + '[data-quiz-form] textarea', 'By post')
  await wait(1200)
  await me.quit()
  assert.equal(given().length, 1)
  me = await open('own')
  await voyage()
  await me.click('#open-quiz')
  await heading(quiz[1].question)
  await me.until(`document.querySelector('.journey [data-quiz-form] textarea').value === 'By post'`, 'the words typed before')
  await me.click('.journey [data-quiz-answer]')
  await heading(quiz[2].question)
  await me.click('.journey [data-quiz-skip]')
  await heading('Your answers')
  await me.says('Skipped, still open')
  // The page goes on to the next question while the Engine takes the last answer.
  for (let n = 0; given().length < 2; n++) { assert.ok(n < 100, 'the second answer recorded'); await wait(100) }
  // Read back by anyone else: both answers replace their questions, and the skipped one still waits.
  const [first, second, ...more] = given(), questions = asked()
  assert.deepEqual([more.length, first.caller, first.supersedes, first.body.resolution, second.supersedes, second.body.resolution],
    [0, 'person:owner', questions[0].id, quiz[0].choices[0].choice + '\nNot in August', questions[1].id, '\nBy post'])
  assert.equal(waiting(), 1)
  if (shots) fs.writeFileSync(path.join(shots, 'journal.json'), JSON.stringify({ waiting: waiting(), entries: journal() }, null, 1))
  // First mate is told, in the owner's own message.
  await me.says('First mate has them')
  await me.shot('12-quiz-answers')
  await me.click('.journey [data-quiz-talk]')
  // His answers are in the quiz's own card, once, and First mate is told them in his message.
  const hears = words => me.until(`window.offlineVoyage.crew.own.page('first-mate').then(p => p.items.findLast(i => i.kind === 'you')?.text.includes(${JSON.stringify(words)}))`, 'First mate to be told: ' + words)
  await me.says('You answered 2 questions, 1 skipped')
  await hears('My answers for')
  await hears('Skipped. You recommended')
  // It reads them back with quiz_answers: the choice and the note apart, his own words, and the one still open.
  await me.says('Everyone with a class, and you added: Not in August')
  await me.says('In your words: By post')
  await me.says('Still open: ' + quiz[2].question)
  await idle()
  await me.shot('13-quiz-told')
  // A change goes by itself.
  await voyage()
  await me.click('[data-voyage-views] [data-view=questions]')
  await heading('Your answers')
  await me.click('.journey [data-quiz-go="1"]')
  await heading(quiz[1].question)
  await me.evaluate(`document.querySelector('.journey [data-quiz-form] textarea').select()`)
  await me.write('.journey [data-quiz-form] textarea', 'By phone')
  await me.click('.journey [data-quiz-answer]')
  await me.says('First mate has them')
  await me.click('.journey [data-quiz-talk]')
  await me.says('You answered')
  await hears('Before: By post')
  await idle()
  // A plan is made with that answer, then the owner changes it: only the step it affects is held, and says why. Approving
  // one is First mate's to ask for, and is walked in planning.cjs.
  const put = (caller, key, input) => marlotte('--caller', caller, 'call', 'voyage.record', '--op-version', '2', '--idempotency-key', key, '--input', JSON.stringify({ voyage: V, level: 'recorded', ...input }))
  const last = kind => journal().filter(x => x.kind === kind).at(-1)
  put('agent:engineer', 'plan-1', { kind: 'plan', body: { revision: 1, steps: [{ id: 's1', title: 'Send it By phone', needs: [], status: 'waiting' }, { id: 's2', title: 'Write the message', needs: [], status: 'waiting' }] } })
  await voyage()
  await me.says('Send it By phone')
  await me.click('[data-voyage-views] [data-view=questions]')
  await me.click('.journey [data-quiz-go="1"]')
  await heading(quiz[1].question)
  await me.click('.journey [data-quiz-choice]')
  await me.says('Your earlier words are left out.')
  await me.says('The plan was made with your old answer.')
  await me.evaluate(`document.querySelector('.journey [data-quiz-plan]').scrollIntoView({ block: 'end' })`)
  await me.shot('13b-plan-made')
  await me.click('.journey [data-quiz-answer]')
  await me.until(`document.querySelector('.journey [data-quiz-talk]')?.getClientRects().length`, 'it to go')
  assert.equal(given().at(-1).body.resolution, quiz[1].choices[0].choice)
  // The line is drawn again as First mate gets to it, and takes no press for a moment after.
  await me.says('Your plan is ready. On hold: Send it By phone.')
  await idle()
  await me.click('.journey [data-quiz-talk]')
  await me.says('On hold: Send it By phone. The rest carry on.')
  await idle()
  assert.deepEqual(last('plan').body.steps.map(s => s.status), ['held', 'waiting'])
  await voyage()
  await me.says('You changed your answer from “By phone”, so this may not be needed.')
  await wait(600)
  await me.evaluate(`[...document.querySelectorAll('[data-hold-why]')].find(x => x.getClientRects().length).scrollIntoView({ block: 'center' })`)
  await me.shot('13c-step-on-hold')
  // On the Voyage, what was chosen is told from what was written.
  await voyage()
  await me.says('Chose Everyone with a class')
  await me.says('Note Not in August')
  await me.says('Chose ' + quiz[1].choices[0].choice)
  await me.evaluate(`document.querySelector('[data-decided]').scrollIntoView({ block: 'center' })`)
  await me.shot('14-decided')
  // A link to a Mission opens it, and one to a decision outside the quiz opens it where it is answered.
  const record = (caller, key, input) => marlotte('--caller', caller, 'call', 'voyage.record', '--op-version', '2', '--idempotency-key', key, '--input', JSON.stringify({ voyage: 'posters', level: 'recorded', ...input }))
  record('person:owner', 'voyage-2', { kind: 'voyage', body: { title: 'Print the posters', scope: 'mission:studio', status: 'open' } })
  record('agent:engineer', 'posters-1', { kind: 'decision', body: { question: 'Which paper should the posters use?', options: ['Matte', 'Gloss'], status: 'requested', waiting_on: 'owner' } })
  const poster = marlotte('--caller', 'app:observer', 'call', 'voyage.entries', '--op-version', '2', '--input', JSON.stringify({ voyage: 'posters' })).entries.find(x => x.kind === 'decision')
  await back()
  await say(`[Mission](marlotte:mission/studio) [Paper](marlotte:decision/posters/${poster.id}) [Answered](marlotte:decision/${V}/${second.id})`); await idle()
  // Recorded by another program just now, so the app reads the Engine again before it opens. Every look it takes for
  // a while is overtaken by another, and the press still ends at the Mission.
  await me.run('race', 1500)
  await linkTo('mission/studio')
  await me.until(`!document.querySelector('[data-own=first-mate]')?.getClientRects().length && document.querySelector('main').innerText.includes('Print the posters')`, 'the Mission')
  assert.ok(await me.run('raced') > 3)
  await me.shot('15-mission')
  await back()
  await linkTo('decision/posters/' + poster.id)
  await me.until(`document.querySelector('.journey[data-view=questions]')?.getClientRects().length && document.querySelector('main').innerText.includes('Which paper should the posters use?')`, 'the decision, in Questions')
  await me.shot('16-decision')
  // An ordinary decision is answered there, and First mate hears it in the owner's own words.
  await me.click('form[data-answer] label')
  await me.click('button[data-sitting-action=answer]')
  await back()
  // His side of the conversation as the Engine has it, word for word.
  const heard = async words => {
    let last
    for (let i = 0; i < 200; i++, await wait(50)) {
      last = (await said()).findLast(([yours, body]) => yours && !body.startsWith('wait for me'))[1].replace(/\n\n\[(?:Open|Carries): [^]*$/, '')
      if (last === words) return
    }
    assert.equal(last, words)
  }
  const inThisApp = async () => (await me.evaluate(`document.querySelector('main').innerText`)).includes('First mate has it')
  await heard('I answered a question.\n\nVoyage: Print the posters\nQuestion: Which paper should the posters use?\n\nMy answer:\nMatte')
  await idle()

  // In both themes, at the size he uses.
  const both = async name => {
    if (!shots) return
    await me.run('size', [1440, 900])
    for (const value of ['fieldnotes', 'midnight']) {
      await me.evaluate(`development.read().then(r => development.commit(r.profile.revision, { scope: 'application', id: 'theme', value: '${value}' })).then(() => 1)`)
      await me.until(`document.documentElement.dataset.theme === '${value}'`, value)
      // A Page fades in only once a hidden window's picture is taken, so the second one is kept.
      await me.shot(name + '-' + value); await wait(400)
      await me.shot(name + '-' + value)
    }
    await me.run('size', [1280, 900])
  }

  // From a goal to a result the owner accepted. Every record is the Engine's and every file is really written.
  const N = 'count-the-notes', mineSaid = async words => (await page()).items.filter(i => i.kind === 'you' && i.text.includes(words)).length
  const notes = () => marlotte('--caller', 'app:observer', 'call', 'voyage.entries', '--op-version', '2', '--input', JSON.stringify({ voyage: N })).entries
  const counted = () => fs.readFileSync(path.join(folder, 'count.txt'), 'utf8')
  const journey = words => me.until(`document.querySelector('.journey')?.getClientRects().length && document.querySelector('main').innerText.includes(${JSON.stringify(words)})`, words)
  const overview = async () => {
    const row = `[...document.querySelectorAll('[role=treeitem][data-slug="${N}"], [data-journey-row]')].find(x => x.getClientRects().length && x.innerText.includes('Count the notes'))`
    await me.until(row, 'the Voyage in the sidebar')
    await me.evaluate(row + '.click()')
    await me.click('[data-voyage-views] [data-view=overview]')
  }
  // The same page at the two narrower sizes, whose first screen matters most.
  const narrow = async name => { for (const [w, h] of [[1024, 768], [390, 844]]) { await me.run('size', [w, h]); await wait(300); await me.shot(`${name}-${w}`) } await me.run('size', [1280, 900]) }
  const result = async words => { // what First mate reported, on the step
    await overview()
    await me.click('[data-needs] [data-open-handback]')
    await journey(words)
  }
  await say('My goal: I want to know how many notes I have.')
  await me.says('Here is the plan.')
  await idle()
  await me.click('[data-own-pick=mode]')
  await me.run('key', ['Up'])
  await me.run('key', ['Return'])
  await me.until(`document.querySelector('[data-own-pick=mode]').ariaLabel.startsWith('Asks before changes')`, 'asking before each change')
  const home = () => me.evaluate(`[...document.querySelectorAll('[role=treeitem], nav button')].find(x => x.innerText.trim() === 'Home').click()`)
  await linkTo('voyage/' + N)
  await journey('Count them')
  await me.shot('17-goal-plan'); await narrow('17-goal-plan')
  // The plan's step comes before its Page, which is listed by name.
  assert.ok(await me.evaluate(`document.querySelector('.journey [data-step=s1]').compareDocumentPosition(document.querySelector('.journey [data-place-pages]')) & Node.DOCUMENT_POSITION_FOLLOWING`))
  await me.evaluate(`[...document.querySelectorAll('[data-place-pages] button')].find(b => b.innerText.includes('How I’d count them')).click()`)
  await me.until(`document.querySelector('.pages [aria-label="Page title"]')?.value === 'How I’d count them'`, 'the Page behind the plan')
  await me.click('.pages [data-back]')
  await me.click('#open-quiz')
  await heading('Shall I start?')
  await me.click('[data-quiz-choice]')
  await me.click('[data-quiz-answer]')
  await me.says('First mate has them')
  await heard('My answers for “Count the notes”:\n\nQuestion: Shall I start?\nMy answer: Start')
  await idle()
  // An answer to a question is no yes to the plan.
  assert.deepEqual([fs.existsSync(path.join(folder, 'count.txt')), notes().findLast(x => x.kind === 'plan').body.steps[0].status], [false, 'waiting'])
  await overview()
  await me.click('[data-approve-yes]')
  // It stops to ask before it writes a file, and the Voyage, its step, the sidebar and Home all say so.
  await overview()
  await me.until(`document.querySelector('[data-needs] [data-open-asker=first-mate]') && [...document.querySelectorAll('article[data-step=s1]')].some(x => x.innerText.includes('Waiting on you'))`, 'the Voyage and its step need him')
  assert.match(await me.evaluate(`[...document.querySelectorAll('[role=treeitem]')].find(x => x.innerText.includes('Count the notes')).innerText`), /1 needs you/)
  await both('17a-asks'); await narrow('17a-asks')
  // The conversation as a block on the page, which is there once he adds it and closes the one beside it.
  await me.click('[data-beside] [data-own-act=leave]')
  await me.click('[data-journal] [data-board-add]')
  const block = `[...document.querySelectorAll('[data-module-menu] button')].find(b => b.innerText.trim() === 'First mate conversation')`
  await me.until(block, 'the conversation among the blocks'); await me.evaluate(block + '.click()')
  await me.until(`document.querySelector('[data-kind=conversation] [data-own-keeps]')?.getClientRects().length`, 'the conversation on the page')
  await me.until(`(() => { const r = x => document.querySelector('[data-kind=conversation] ' + x).getBoundingClientRect(), scroll = r('[data-own-scroll]'), head = r('[data-own-head]'); return head.top >= scroll.top - 1 && head.bottom <= scroll.bottom + 1 })()`, 'its name is whole above what it asks')
  await me.until(`(() => { const n = document.querySelector('[data-kind=conversation] [data-own-keeps]'); return n.scrollHeight <= n.clientHeight + 1 })()`, 'all of what he would allow is in view')
  // Nothing of the conversation shows in between, at any width and in both themes.
  const between = []
  for (const theme of ['fieldnotes', 'midnight']) {
    await me.evaluate(`development.read().then(r => development.commit(r.profile.revision, { scope: 'application', id: 'theme', value: '${theme}' })).then(() => 1)`)
    await me.until(`document.documentElement.dataset.theme === '${theme}'`, theme)
    for (const width of [390, 480, 600, 768, 900, 1024, 1280]) {
      await me.run('size', [width, 900])
      await me.until(`innerWidth === ${width}`, width + ' wide')
      // With room for one side, the title bar says which is on show, and the block gives the conversation up to it.
      const one = await me.evaluate(`document.querySelector('main').parentElement.clientWidth < 950`)
      await me.until(`document.querySelector('[data-beside-switch] [data-side=both]').hidden === ${one}`, 'the title bar to know the width')
      if (one) {
        await me.until(`!document.querySelector('[data-kind=conversation] [data-own]')`, `${theme} ${width}: the block to give the conversation up`)
        assert.ok(await me.evaluate(`document.querySelector('[data-beside-switch] [data-side=talk]').checkVisibility()`), `${theme} ${width}: First mate is one press away`)
        continue
      }
      // A window out of sight draws about once a second.
      let seen
      for (let i = 0; i < 20; i++) {
        await wait(300)
        seen = await me.evaluate(`(() => { const all = x => document.querySelector('[data-kind=conversation] ' + x), missing = ['[data-own-head]', '[data-own-frame]', '[data-own-thread]', '[data-own]', '[data-board-body]'].filter(x => !all(x)); if (missing.length) return { missing, blocks: [...document.querySelectorAll('[data-kind]')].map(x => x.dataset.kind).join(), head: document.querySelector('header')?.innerText, main: document.querySelector('main').innerText.slice(0, 300) }
        all('[data-own-head]').scrollIntoView({ block: 'center' })
        const head = all('[data-own-head]').getBoundingClientRect(), box = all('[data-own-frame]').getBoundingClientRect(), found = []
        for (let y = head.bottom + .5; y < box.top; y++) for (const part of [.1, .5, .9]) found.push(document.elementFromPoint(head.left + head.width * part, y))
        return { looked: found.length, shows: found.filter(x => !x || all('[data-own-thread]').contains(x)).length, gap: Math.round(box.top - head.bottom), sizes: all('[data-own]').getAttribute('style') + ' | ' + all('[data-board-body]').getAttribute('style'), behind: getComputedStyle(all('[data-own-head]'), '::after').backgroundColor === getComputedStyle(all('[data-own-head]')).backgroundColor } })()`)
        if (seen.looked && !seen.shows && seen.behind) break
      }
      if (!seen.looked || seen.shows || !seen.behind) { between.push([theme, width, seen]); await me.shot(`between-${theme}-${width}`) }
    }
  }
  assert.deepEqual(between, [], 'nothing shows between the name and the box')
  await me.run('size', [1280, 900])
  await me.evaluate(`document.querySelector('[data-kind=conversation] [data-board-handle]').focus()`); await me.run('key', ['Delete'])
  await me.until(`!document.querySelector('[data-journal] [data-kind=conversation]')`, 'the block to go')
  await home()
  await me.until(`/First mate asks to write count[.]txt\\s+First mate can’t go on · Count the notes/.test(document.querySelector('[data-home-needs]')?.innerText ?? '')`, 'Home')
  assert.doesNotMatch(await me.evaluate(`document.querySelector('[data-home-work]').innerText`), /Count the notes\s+Not started/)
  await narrow('17b-home')
  await me.click('[data-home-needs] [data-notice]:not([data-slug])')
  await me.click('[data-own-act=always]')
  await me.says('It’s ready for you to look at.')
  await idle()
  await heard('I approve the plan for “Count the notes”.')
  const plain = counted()
  assert.match(plain, /^\d+$/)
  // While First mate is busy his press waits, and nothing says it has it.
  const busy = async () => { await back(); await say('wait for me'); await me.until(`document.querySelector('[data-own=first-mate] [data-own-ask] [data-own-act=allow]')`, 'First mate waiting') }
  const free = async () => { await back(); await me.click('[data-own-act=allow]') }
  await busy()
  // What First mate asks waits on Home too, and its button goes to the conversation.
  await home()
  await me.says('First mate asks: Wait for you')
  await me.shot('17b-home-asks')
  await me.click('[data-home-needs] [data-notice]:not([data-slug])')
  await me.until(`document.querySelector('[data-own=first-mate] [data-own-act=allow]')?.getClientRects().length`, 'the conversation')
  // From the conversation one press opens the result, and nothing there is Marlotte's own shorthand.
  await me.until(`document.querySelector('[data-own-item=result]')?.innerText.includes('count.txt now says')`, 'the result, in the conversation')
  assert.doesNotMatch(await me.evaluate(`document.querySelector('[data-own-item=result]').innerText`), /count-the-notes|s1|[{}]/)
  await both('17c-card')
  await me.click('[data-own-item=result] button')
  await me.until(`document.querySelector('.journey [data-view=step], .journey[data-view=step]')?.getClientRects().length`, 'the step')
  await journey(`count.txt now says “${plain}”.`)
  // Settings keeps its place on a phone, on the Voyage and on its steps.
  const settings = async () => { await me.run('size', [390, 844]); await wait(200); const at = await me.evaluate(`(() => { const all = [...document.querySelectorAll('header button')].filter(b => b.getClientRects().length); return Math.round(Math.max(...all.map(b => b.getBoundingClientRect().right))) })()`); await me.run('size', [1280, 900]); return at }
  const onStep = await settings()
  await narrow('18-first-result')
  await overview()
  assert.equal(onStep, await settings())
  await result(`count.txt now says “${plain}”.`)
  // What it changed is there to see, as it was when it was reported, and opens on the lines. Nothing asks for words yet.
  const files = () => me.evaluate(`[...document.querySelectorAll('section[data-evidence] > [data-work] [data-change-file] summary')].map(s => s.innerText.replace(/\\s+/g, ' ').trim())`)
  assert.ok((await files()).includes('count.txt +1 −0'), JSON.stringify(await files()))
  await me.says('What First mate checked')
  assert.equal(await me.evaluate(`document.querySelector('[data-accept] textarea').getClientRects().length`), 0)
  await both('18-first-result')
  await me.click('[data-change-file][data-evidence$="-count.txt"] > summary')
  await me.until(`document.querySelector('[data-change-file][open] [data-line=add]')?.getClientRects().length`, 'the lines')
  await wait(400)
  // A hidden window moves only once a picture is taken.
  await me.shot('18b-opened'); await wait(400)
  await me.shot('18b-opened')
  await me.click('[data-return-open]')
  await me.until(`document.activeElement === document.querySelector('[data-accept] textarea')`, 'the box for what should change')
  await me.shot('18c-send-back')
  await me.write('[data-accept] textarea', 'Say it in a sentence')
  await me.click('button[data-sitting-action=return]')
  await me.says('First mate gets it when it’s free.')
  assert.equal(await inThisApp(), false)
  assert.equal(counted(), plain)
  await both('19-sent-back')
  await free()
  await me.until(`window.offlineVoyage.crew.own.page('first-mate').then(p => p.state === 'idle' && p.items.filter(i => i.text === 'It’s ready for you to look at.').length === 2)`, 'the second result')
  await heard('I sent back a result.\n\nVoyage: Count the notes\nStep: Count them\n\nWhat should change:\nSay it in a sentence')
  assert.equal(counted(), `There are ${plain} notes.`)
  // The app closes before the second result is judged. Nothing already said is said again.
  await me.quit()
  me = await open('own')
  await busy()
  await result(`count.txt now says “There are ${plain} notes.”.`)
  // Under the first result and his words, with only what changed since.
  assert.deepEqual(await files(), ['count.txt +1 −1'])
  assert.match(await me.evaluate(`document.querySelector('[data-view=step]').innerText`), new RegExp(`First result[^]*says “${plain}”[^]*You sent it back[^]*Say it in a sentence[^]*new result[^]*There are ${plain} notes`))
  await both('20-second-result')
  await me.click('button[data-sitting-action=accept]')
  await me.says('First mate gets it when it’s free.')
  await me.says('Accepted by you')
  assert.equal(await inThisApp(), false)
  await free()
  await me.says('Then that’s done.')
  await idle()
  await heard('I accepted a result.\n\nVoyage: Count the notes\nStep: Count them')
  await overview()
  await me.until(`/^Accepted\\s+count.txt now says[^]*Accepted by you/.test(document.querySelector('[data-accepted-work]')?.innerText ?? '')`, 'the accepted result on the Voyage')
  assert.equal(await me.evaluate(`/Running|In progress|Not started/.test(document.querySelector('.journey').innerText)`), false)
  await both('21a-voyage'); await narrow('21a-voyage')
  // What he accepted says so on the tabs too, and the plan counts it.
  for (const [tab, count] of [['results', ''], ['plan', '1 of 1 accepted']]) {
    await me.click(`[data-voyage-views] [data-view=${tab}]`)
    await me.until(`/Accepted by you/.test(document.querySelector('.journey [data-step=s1]')?.innerText ?? '') && document.querySelector('.journey').innerText.replace(/\\s+/g, ' ').includes('${count}')`, 'what he accepted, in ' + tab)
    await both('21b-' + tab); await narrow('21b-' + tab)
  }
  await me.click('[data-open-step=s1]')
  await me.says('First mate has it.')
  await both('21-accepted')
  await back()
  await idle()
  await me.shot('22-told')
  for (const words of ['I sent back a result.', 'I accepted a result.', 'My answers for “Count the notes”', 'I approve the plan for “Count the notes”', 'I answered a question.']) assert.equal(await mineSaid(words), 1, words)
  const made = notes(), of = kind => made.filter(x => x.kind === kind)
  assert.deepEqual([of('handback').length, of('return').map(x => [x.caller, x.body.reason]), of('acceptance').map(x => [x.caller, x.body.judgment])],
    [2, [['person:owner', 'Say it in a sentence']], [['person:owner', 'Accepted.']]])
  assert.equal(of('return')[0].body.handback, of('handback')[0].id)
  assert.equal(of('plan').at(-1).body.steps[0].status, 'done')
  assert.match(of('plan').at(-1).refs[0].id, /^marlotte:page\//)
  // Reported again after he accepted it, it is his to judge again, and nothing says he accepted the new words.
  const newer = `There are ${plain} notes, and one is empty.`
  marlotte('--caller', 'agent:engineer', 'call', 'voyage.record', '--op-version', '2', '--idempotency-key', 'newer-1', '--input',
    JSON.stringify({ voyage: N, kind: 'handback', level: 'recorded', body: { assignment: of('assignment')[0].id, outcome: newer } }))
  await overview()
  await me.until(`/Changed after you accepted it/.test(document.querySelector('[data-needs]')?.innerText ?? '') && !document.querySelector('[data-accepted-work]')`, 'the Voyage no longer accepted')
  assert.equal(await me.evaluate(`[...document.querySelectorAll('[data-rail-work]')].some(x => x.innerText === 'Accepted')`), false)
  await both('22a-changed'); await narrow('22a-changed')
  await result(newer)
  await me.says('Accepted work can’t be sent back. To have it changed, tell First mate.')
  await both('22b-changed-step'); await narrow('22b-changed-step')
  await me.click('button[data-sitting-action=accept]')
  await me.until(`document.querySelector('[data-stands]')?.innerText.startsWith('Accepted by you')`, 'the new result accepted')
  await overview()
  await me.until(`document.querySelector('[data-accepted-work]')?.innerText.includes('one is empty')`, 'the Voyage accepted again')
  // Then the step is reworded: both wordings are shown, and it is his to accept again.
  const entry = (caller, key, input) => marlotte('--caller', caller, 'call', 'voyage.record', '--op-version', '2', '--idempotency-key', key, '--input', JSON.stringify({ voyage: N, level: 'recorded', ...input }))
  await me.click('[data-voyage-views] [data-view=plan]')
  // Once its row stands still, and until the step itself is open: the row says Accepted by you too.
  await me.still('[data-open-step=s1]'); await me.click('[data-open-step=s1]')
  await me.until(`document.querySelector('#step-title')?.innerText.includes('Count them') && document.querySelector('.journey').innerText.includes('Accepted by you')`, 'the step they accepted, open')
  const planned = of('plan').at(-1), reworded = { ...planned.body, revision: planned.body.revision + 1, steps: planned.body.steps.map(s => ({ ...s, title: 'Count every note' })) }
  entry('agent:first-mate', 'reworded-1', { kind: 'plan', supersedes: planned.id, body: reworded })
  await me.until(`/Changed after you accepted it[^]*When you accepted it\\s+Count them[^]*Now\\s+Count every note/.test(document.querySelector('.journey')?.innerText ?? '') && document.querySelector('[data-sitting-action=accept]')`, 'the old words, the new and Accept')
  await both('22c-reworded'); await narrow('22c-reworded')
  await me.click('[data-sitting-action=accept]')
  await me.says('Accepted by you')
  // A crew member's word that he accepted something is only their word.
  const work = entry('agent:first-mate', 'claim-1', { kind: 'assignment', body: { step: 's1', holder: { role: 'engineer' } } })
  entry('agent:engineer', 'claim-2', { kind: 'handback', body: { assignment: work.id, outcome: 'It counts drafts too.' } })
  entry('agent:engineer', 'claim-3', { kind: 'acceptance', body: { assignment: work.id, accepted_by: 'owner', judgment: 'Fine.' } })
  await me.says('Engineer says you accepted this, but you haven’t here.')
  await both('22d-claimed'); await narrow('22d-claimed')
  await me.until(`document.querySelector('.journey [data-sitting-action=accept]')`, 'Accept kept')
  // Below it stands the earlier work, which he did accept.
  assert.doesNotMatch(await me.evaluate(`document.querySelector('.journey [data-evidence]').innerText + document.querySelector('.journey > [data-stands]').innerText`), /Accepted by you/)
  await back()
  await idle()

  // Its program ends while the Engine is away, so nobody records it. With the Engine back, the next words go.
  engine.kill('SIGKILL')
  await gone(engine)
  sessions().forEach(pid => process.kill(pid))
  await me.until(`document.querySelector('[data-own=first-mate]').dataset.state === 'off'`, 'its program ended')
  await start()
  await say('Are you back?')
  await me.says('You said Are you back?')
  await idle()

  const roomy = async () => { const was = await me.evaluate('innerWidth'); if (was !== 1280) { console.log('# opened ' + was + ' wide'); await me.run('size', [1280, 900]) } }
  const reopen = async () => {
    me = await open('own')
    // The width this walk is written for, whatever the window opens at.
    await roomy()
    // The page answers presses a moment after it is drawn.
    await me.until(`document.querySelector('[data-own-open=first-mate]')?.getClientRects().length || (document.querySelector('[data-link=conversations], [data-place=conversations]')?.click(), false)`, 'the conversations')
    await me.click('[data-own-open=first-mate]')
  }
  const landed = async words => { for (let n = 0; !(await said()).some(([owner, body]) => !owner && body.startsWith('You said') && body.includes(words)); n++) { assert.ok(n < 150, `the Engine to have the reply to “${words}”`); await wait(100) } }
  // The owner releases the role while the app is open. The next reply isn't recorded, and says so.
  const mate = async () => (await owner('crew.roles', { scope: { ship: 'marlotte' } })).roles.find(r => r.name === 'first-mate').holder?.binding
  // The reply given while the Engine was starting is recorded first, or it is the one that finds the role gone.
  await landed('Are you back?')
  const released = await mate()
  await owner('crew.release', { binding: released, reason: 'test' })
  await say('Is this recorded?')
  await me.says('Not recorded yet')
  await me.says('role was given up here')
  await idle()
  await me.shot('8a-released')
  await me.quit()
  await reopen()
  // An answer that can't go says why, on the Voyage and on Home. Send tries again, and says it did.
  const question = (key, question) => {
    record('agent:engineer', key, { kind: 'decision', body: { question, options: ['Yes', 'No'], status: 'requested', waiting_on: 'owner' } })
    return marlotte('--caller', 'app:observer', 'call', 'voyage.entries', '--op-version', '2', '--input', JSON.stringify({ voyage: 'posters' })).entries.findLast(x => x.kind === 'decision')
  }
  const posters = async () => {
    const row = `[...document.querySelectorAll('[role=treeitem][data-slug=posters], [data-journey-row]')].find(x => x.getClientRects().length && x.innerText.includes('Print the posters'))`
    await me.until(row, 'the posters in the sidebar'); await me.evaluate(row + '.click()'); await me.click('[data-voyage-views] [data-view=overview]')
  }
  question('posters-2', 'Should they fold?')
  await posters()
  await me.click('[data-needs] [data-open-sitting]')
  await me.click('form[data-answer] label')
  await me.click('button[data-sitting-action=answer]')
  await posters()
  const late = words => me.until(`document.querySelector('[data-untold]')?.innerText.includes(${JSON.stringify(words)})`, words)
  await late('You answered “Should they fold?”')
  await late('It wasn’t sent to First mate. First mate hasn’t started.')
  await both('23-not-sent'); await narrow('23-not-sent')
  await home()
  // It is the fourth thing there, and three are shown.
  await me.click('[data-home-needs] [data-needs-all]')
  await me.until(`/You answered “Should they fold[?]”[^]*Not sent to First mate · Print the posters/.test(document.querySelector('[data-home-needs]')?.innerText ?? '')`, 'Home')
  await me.shot('23a-home'); await wait(400); await me.shot('23a-home')
  await me.click('[data-home-needs] [id^="home-open-unsent"]')
  // A crew member puts something in its place. Both are shown, and he takes his back.
  const answered = marlotte('--caller', 'app:observer', 'call', 'voyage.entries', '--op-version', '2', '--input', JSON.stringify({ voyage: 'posters' })).entries.findLast(x => x.kind === 'decision')
  record('agent:engineer', 'posters-3', { kind: 'decision', supersedes: answered.id, body: { question: 'Should they fold in three?', options: ['Yes', 'No'], status: 'requested', waiting_on: 'owner' } })
  await late('Engineer has replaced it since: “Should they fold in three?”')
  await both('24-replaced'); await narrow('24-replaced')
  await me.click('[data-untold] [data-quiz-press=ruling-back]')
  await me.until(`!document.querySelector('[data-untold]')`, 'it was taken back')
  assert.ok(!(await said()).some(([, body]) => body.includes('Should they fold?')))
  // One that still stands goes with their Send, which starts First mate.
  await posters()
  await me.click('[data-needs] [data-open-sitting]')
  await me.click('form[data-answer] label')
  await me.click('button[data-sitting-action=answer]')
  await posters()
  await late('You answered “Should they fold in three?”')
  await me.evaluate(`document.querySelector('[data-untold] [data-quiz-press=ruling]').focus()`)
  await me.click('[data-untold] [data-quiz-press=ruling]')
  // One he pressed Send on stays, to say what came of it, with nothing left to press.
  await late('First mate has it.')
  assert.ok(await me.evaluate(`!document.querySelector('[data-untold] button')`))
  for (let n = 0; !(await said()).some(([, body]) => body.includes('Should they fold in three?')); n++) { assert.ok(n < 100, 'First mate was given it'); await wait(100) }
  await back()
  await idle()
  // What wasn't recorded is, now that it holds the role again.
  await say('And now?')
  await me.says('You said And now?')
  await idle()
  await me.until(`window.offlineVoyage.crew.own.page('first-mate').then(p => !p.trouble && !p.items.some(i => i.unrecorded))`, 'all of it kept')
  assert.ok((await said()).some(([, body]) => body === 'You said **Is this recorded?**'))
  assert.notEqual(await mate(), released)

  const [saved] = fs.globSync('**/own-drafts-v1/drafts.json', { cwd: base, exclude: n => ['Electron.app', 'worktrees', 'node_modules'].includes(n) }).map(f => path.join(base, f))

  // A box that can't be written down holds the quit, and says so. Once it can be, the quit's own try keeps it.
  const records = path.dirname(saved), asks = await me.run('questions')
  fs.chmodSync(records, 0o500)
  try {
    await me.write(box, 'Not on this Mac yet')
    await me.says('Marlotte can’t keep these words on this Mac.')
    await me.run('answer', 0)
    me.quit().catch(() => {})
    for (let n = 0; (await me.run('questions')).length === asks.length; n++) { assert.ok(n < 100, 'the quit to ask'); await wait(100) }
    assert.equal((await me.run('questions')).at(-1), 'Quit without your latest words?')
    assert.equal(await me.evaluate(`document.querySelector('${box}').value`), 'Not on this Mac yet')
  } finally { fs.chmodSync(records, 0o700) }
  await me.quit()
  assert.equal(JSON.parse(fs.readFileSync(saved))['first-mate'].text, 'Not on this Mac yet')
  await reopen()
  await me.until(`document.querySelector('${box}').value === 'Not on this Mac yet'`, 'the words to be back in the box')
  // Only a picture can't be kept: the words are safe, and the question is about the picture.
  const shotsKept = path.join(records, '..', 'own-pictures-v1'), others = (await me.run('questions')).length
  fs.chmodSync(shotsKept, 0o500)
  try {
    // Not one this Mac has already.
    await paste('#2f6f8f')
    await me.says('This one can’t be kept. Send it before you quit.')
    await me.run('answer', 0)
    me.quit().catch(() => {})
    for (let n = 0; (await me.run('questions')).length === others; n++) { assert.ok(n < 100, 'the quit to ask'); await wait(100) }
    assert.equal((await me.run('questions')).at(-1), 'Quit without your picture?')
  } finally { fs.chmodSync(shotsKept, 0o700) }
  // Sent, there is nothing left to ask about.
  await me.evaluate(`document.querySelector('${box}').focus()`)
  await me.run('key', ['Return'])
  await emptied()
  await idle()

  // The app dies with words on their way to an Engine that isn't answering. They are there once, whichever had them.
  // Nothing of the last turn is still on its way, or each call would hold the line for ten seconds.
  await landed('And now?')
  engine.kill('SIGSTOP')
  await say('Keep this one')
  // A look at the Engine already on its way can hold the line for ten seconds first.
  for (let n = 0; !JSON.parse(fs.readFileSync(saved))['first-mate'].sent?.some(o => o.text === 'Keep this one' && o.asked); n++) { assert.ok(n < 800, fs.readFileSync(saved, 'utf8')); await wait(20) }
  app.kill('SIGKILL')
  await gone(app)
  engine.kill('SIGCONT')
  await reopen()
  await me.says('Keep this one')
  await say('And this')
  await me.until(`window.offlineVoyage.crew.own.page('first-mate').then(p => p.state === 'idle' && p.items.some(i => i.text === 'And this' && !i.queued) && !p.items.some(i => i.unsent || i.stuck || i.queued))`, 'both to have gone')
  assert.equal((await said()).filter(([, body]) => body === 'Keep this one').length, 1)
  assert.equal((await page()).items.filter(i => i.kind === 'you' && i.text === 'Keep this one' && !i.unsent && !i.stuck).length, 1)
  // It dies before the Engine is asked: they are shown as not sent, and one press sends them.
  app.kill('SIGKILL')
  await gone(app)
  fs.writeFileSync(saved, JSON.stringify({ at: 1, 'first-mate': { text: '', sent: [{ id: require('node:crypto').randomUUID(), text: 'Remind them on Monday', at: new Date().toISOString() }] } }))
  await reopen()
  await me.says('Not sent.')
  await me.shot('8b-not-sent')
  await me.click('[data-own-act=again]')
  await me.says('You said Remind them on Monday')
  await idle()
  assert.equal((await said()).filter(([, body]) => body === 'Remind them on Monday').length, 1)
  // Killed at any moment after Return, the words are in the box or in the conversation, never both and never neither.
  // The same for a Return pressed as soon as the picture shows: it shows once the box's record names it, and the words with it.
  const kills = [...(process.env.EVERY_KILL ? Array.from({ length: 26 }, (_, n) => n * 2) : [4, 12, 24]).map(ms => ({ ms, words: `Killed after ${ms}.`, pictured: ms % 4 === 0 })),
    ...[0, 5, 20, 60, 200].map(ms => ({ ms, words: `Killed at once, after ${ms}.`, pictured: true, once: true }))], found = []
  for (const { ms, words, pictured, once } of kills) {
    await me.write(box, words)
    if (pictured) await paste()
    // In the box means kept, however busy this Mac is.
    for (let n = 0; !once; n++) { const b = JSON.parse(fs.readFileSync(saved, 'utf8'))['first-mate']; if (b?.text === words && (b.pictures?.length ?? 0) === (pictured ? 1 : 0)) break; assert.ok(n < 200, 'the box to be kept: ' + JSON.stringify(b)); await wait(30) }
    me.run('key', ['Return']).catch(() => {})
    await wait(ms)
    app.kill('SIGKILL')
    await gone(app)
    await reopen()
    await me.until(`window.offlineVoyage.crew.own.page('first-mate').then(p => !p.reading && p.state === 'idle')`, 'what was said')
    const inBox = await me.evaluate(`document.querySelector('${box}').value`), [line, ...more] = (await page()).items.filter(i => i.text === words)
    assert.deepEqual([inBox === words, !!line, more.length], line ? [false, true, 0] : [true, false, 0], ms + ' ms: ' + inBox)
    assert.equal(await me.evaluate(`document.querySelectorAll('[data-own-picture-drop]').length`), pictured && !line ? 1 : 0)
    // Handed over and never confirmed, it says so and can be sent again. It is never passed off as sent.
    const owes = line && (line.stuck || line.unsent || line.unsure)
    if (pictured && owes) assert.deepEqual([line.images?.length, line.missing], [1, undefined])
    // Claude Code had it, and was killed before it answered.
    if (line && !owes) assert.equal(line.unanswered === 'no', !(await page()).items.some(i => i.kind === 'role' && i.text.includes(words)), ms + ' ms: ' + JSON.stringify({ ...line, images: line.images?.length }))
    found.push(`${once ? 'at once ' : ''}${ms}: ${line ? line.stuck ?? (line.unsent ? 'unsent' : line.unsure ? 'unsure' : 'sent') : 'box'}`)
    if (!line) { await me.evaluate(`document.querySelector('${box}').focus()`); await me.run('key', ['Return']); await emptied() }
    if (owes) await me.click('[data-own-act=again]')
    if (owes || !line) await me.until(`window.offlineVoyage.crew.own.page('first-mate').then(p => p.items.some(i => i.kind === 'role' && i.text.includes(${JSON.stringify(words)}${pictured ? " + '** with '" : ''})))`, 'its answer')
    await idle()
  }
  console.log('killed after Return,', found.join(', '))
  await say('And that is all')
  await me.until(`window.offlineVoyage.crew.own.page('first-mate').then(p => p.items.some(i => i.kind === 'role' && i.text.includes('And that is all**')))`, 'the last answer')
  await idle()
  const all = await said(), shownNow = (await page()).items
  for (const { ms, words } of kills) {
    assert.equal(all.filter(([yours, body]) => yours && body.startsWith(words)).length, 1, 'in the Engine once, ' + ms)
    assert.deepEqual(shownNow.filter(i => i.text === words).map(i => [i.stuck, i.unsent]), [[undefined, undefined]], 'shown once, ' + ms)
  }

  // Beside a Voyage the same conversation stands by itself where there is room. ⌘J puts it away and back, and it knows what is open.
  const beside = '[data-beside] ' + box, jay = () => me.run('key', ['j', 'meta'])
  const about = () => me.evaluate(`document.querySelector('[data-beside]:not([hidden]) [data-own-about]')?.innerText.trim() ?? null`)
  const closed = () => me.until(`document.querySelector('[data-beside]').hidden`, 'the conversation put away')
  await voyage()
  const stands = () => me.until(`document.querySelector('[data-beside]')?.hidden === false`, 'the conversation beside it')
  await stands()
  await jay()
  await closed()
  await jay()
  await me.until(`document.activeElement === document.querySelector('${beside}')`, 'the box beside the Voyage')
  assert.match(await about(), /Remind students before class/)
  await me.shot('10-beside-voyage')
  await me.write(beside, 'Hello from here')
  await me.run('key', ['Return'])
  await me.until(`document.querySelector('[data-beside]').innerText.includes('Hello from here**')`, 'the answer beside it')
  assert.deepEqual((await idle()).items.findLast(i => i.kind === 'you').about, { kind: 'Voyage', id: 'reminders', name: 'Remind students before class' })
  await both('10-beside-voyage')
  // Still open, so still what the next words are about, until the tag is removed.
  assert.match(await about(), /Remind students/)
  await me.click('[data-beside] [data-own-act=about]')
  assert.equal(await about(), '')
  await me.write(beside, 'And this is about nothing')
  await me.run('key', ['Return'])
  await me.until(`document.querySelector('[data-beside]').innerText.includes('You said And this is about nothing')`, 'the answer')
  assert.equal((await idle()).items.findLast(i => i.kind === 'you').about, undefined)
  // Its edge widens it, and the width is kept.
  const width = () => me.evaluate(`Math.round(document.querySelector('[data-beside]').getBoundingClientRect().width)`), was = await width()
  await me.evaluate(`document.querySelector('[data-beside-edge]').focus()`)
  for (let i = 0; i < 4; i++) await me.run('key', ['Left'])
  await me.until(`Math.round(document.querySelector('[data-beside]').getBoundingClientRect().width) === ${was + 32}`, 'wider by all four presses')
  await wait(600)
  const wide = await width()
  await me.evaluate(`document.querySelector('${beside}').focus()`)
  await me.run('key', ['Escape'])
  await closed()
  // It follows to a Page, which brings its own tag.
  await jay()
  await me.click('[data-ship-pages]')
  await closed()
  await me.click('section.pages [data-new-page]')
  await me.until(`document.activeElement?.getAttribute('aria-label') === 'Page title'`, 'a new Page')
  // It is a Page to talk about before it has a title or a save, and Send saves it first.
  await me.until(`document.querySelector('[data-beside]:not([hidden]) [data-own-about]')?.innerText.includes('New Page')`, 'the new Page as its tag')
  await me.shot('11a-new-page')
  await wait(300) // a hidden window starts the Page's fade with its first picture
  await me.shot('11a-new-page')
  await me.write(beside, 'add a line to this Page')
  await me.run('key', ['Return'])
  await me.until(`document.querySelector('section.pages').innerText.includes('Ten minutes before is enough.')`, 'the line First mate added to the new Page')
  const now = (await idle()).items
  assert.deepEqual(now.findLast(i => i.kind === 'you').about, { kind: 'Page', name: 'New Page', id: now.findLast(i => i.name === 'mcp__marlotte__page_save').input.page })
  assert.equal(await me.evaluate(`document.querySelector('[aria-label="Page title"]').value`), 'New Page')
  await me.click('[data-ship-pages]')
  await me.click('section.pages [data-new-page]')
  await me.until(`document.activeElement?.getAttribute('aria-label') === 'Page title' && !document.activeElement.value`, 'another new Page')
  await me.run('type', 'Reminder wording')
  await me.until(`document.querySelector('[data-beside]:not([hidden]) [data-own-about]')?.innerText.includes('Reminder wording')`, 'the Page as its tag')
  assert.equal(await me.evaluate(`document.activeElement.getAttribute('aria-label')`), 'Page title')
  // What First mate saves shows in the open Page at once, not when the window next looks (a minute).
  await me.write(beside, 'add a line to this Page')
  await me.run('key', ['Return'])
  await me.until(`document.querySelector('section.pages').innerText.includes('Ten minutes before is enough.')`, 'its answer')
  const saving = (await idle()).items.findLast(i => i.name === 'mcp__marlotte__page_save')
  assert.equal(saving.error, undefined, saving.output)
  await me.until(`document.querySelector('section.pages').innerText.includes('Ten minutes before is enough.')`, 'the line First mate added')
  await both('11-beside-page')
  await me.run('size', [700, 800])
  await me.shot('12-beside-narrow')
  await me.run('size', [1280, 900])
  await jay()
  await closed()
  // The conversation's own page takes it whole again, with no tag of its own.
  await me.evaluate(`document.querySelector('[data-link=conversations], [data-place=conversations]').click()`)
  await me.click('[data-own-open=first-mate]')
  await me.until(`document.querySelector('main [data-own=first-mate]')?.dataset.view === 'whole'`, 'the conversation')
  assert.equal(await me.evaluate(`document.querySelector('main [data-own-about]').innerText`), '')
  // The app dies under it. The role is not left held, and the width is the one chosen.
  app.kill('SIGKILL')
  await gone(app)
  me = await open('own', true)
  await voyage()
  await stands()
  // In the window as it opens, the sidebar, the Voyage and First mate are side by side.
  const [has, nav, middle, side] = await me.evaluate(`[[innerWidth, innerHeight, screen.availWidth, screen.availHeight], ...['nav', 'main', '[data-beside]'].map(s => { const r = document.querySelector(s).getBoundingClientRect(); return [r.left, r.right, r.height].map(Math.round) })]`)
  console.log('# opens at', JSON.stringify({ has, nav, middle, side }))
  assert.deepEqual(has.slice(0, 2), [Math.min(1400, has[2]), Math.min(880, has[3])])
  if (has[0] === 1400) assert.ok(nav[0] >= 0 && nav[1] - nav[0] > 150 && nav[1] <= middle[0] + 1 && middle[1] - middle[0] >= 460 && middle[1] <= side[0] + 1 && side[1] <= has[0] && Math.min(nav[2], middle[2], side[2]) > 400, 'side by side ' + JSON.stringify([nav, middle, side]))
  await me.shot('12b-opens')
  await roomy()
  assert.equal(await width(), wide)
  await me.write(beside, 'Hello after that')
  await me.run('key', ['Return'])
  await me.until(`document.querySelector('[data-beside]').innerText.includes('Hello after that**')`, 'an answer after the app died')
  await idle()
  await jay()
  await closed()
  await me.evaluate(`document.querySelector('[data-link=conversations], [data-place=conversations]').click()`)
  await me.click('[data-own-open=first-mate]')

  // Signed out of Claude Code, Marlotte says so once and in its own words, and the message goes again.
  const signedOut = path.join(base, 'signed-out'), account = path.join(base, 'own-account')
  const talk = async () => {
    await me.evaluate(`document.querySelector('[data-link=conversations], [data-place=conversations]').click()`)
    await me.until(`document.querySelector('[data-own-open=first-mate]')`, 'the list')
  }
  await me.quit()
  fs.writeFileSync(signedOut, '')
  me = await open('own')
  await talk(); await me.click('[data-own-open=first-mate]')
  await say('Is the clock right?')
  await me.says('Claude Code couldn’t sign in: your claude.ai login expired. Run claude auth login in Terminal, then send this again.')
  assert.equal(await me.evaluate(`document.querySelector('main').innerText.includes('Add funds')`), false)
  await both('13-signed-out')
  await talk()
  await me.until(`document.querySelector('[data-own-open=first-mate]').innerText.includes('Claude Code couldn’t sign in')`, 'the short words')
  await both('13-signed-out-list')
  await me.click('[data-own-open=first-mate]')
  fs.rmSync(signedOut)
  await me.evaluate(`document.querySelector('[data-own-act=again]').focus()`)
  await me.run('key', ['Return'])
  await me.says('You said Is the clock right?')
  await idle()
  // The keyboard is in the message box, and the line asks for nothing more.
  assert.equal(await me.evaluate(`document.activeElement.dataset.crewComposer`), 'first-mate')
  assert.equal(await me.evaluate(`document.querySelector('main').innerText.includes('send this again')`), false)
  // With no subscription to use it hasn’t started, and says what it would have used.
  await me.quit()
  fs.writeFileSync(account, '{"tokenSource":"none","apiKeySource":"apiKeyHelper"}')
  me = await open('own')
  await talk(); await me.click('[data-own-open=first-mate]')
  await me.says('Claude Code isn’t using your subscription')
  await both('14-no-plan')
  fs.rmSync(account)
  await me.click('[data-own-act=retry]')
  await me.until(`document.querySelector('[data-own=first-mate]').dataset.state === 'idle'`, 'ready')

  // A new conversation starts from the menu, and what was said stays above it.
  await me.click('[data-own-act=more]')
  await me.click('[data-module-menu] button')
  await me.until(`document.querySelector('[data-own-thread] > li:last-child')?.innerText.includes('New conversation')`, 'a new conversation')
  assert.equal(await me.evaluate(`document.querySelector('[data-own-thread]').innerText.includes('Hello')`), true)

  // Its program gone: the cause, and the way on.
  await say('crash')
  await me.says('Claude Code stopped')
  await me.says('Something broke inside.')
  await me.run('size', [700, 800])
  await me.shot('8-stopped')
  // Its message says so, and goes again as another one, once.
  await me.says('No answer.')
  const crashes = () => me.evaluate(`window.offlineVoyage.crew.own.page('first-mate').then(p => p.items.filter(i => i.kind === 'you' && i.text === 'crash').map(i => i.unanswered))`)
  assert.deepEqual(await crashes(), ['no'])
  await me.evaluate(`[...document.querySelectorAll('[data-own-act=repeat]')].at(-1).dataset.newest = ''`)
  await me.click('[data-own-act=repeat][data-newest]')
  await me.says('Asked again.')
  await me.until(`window.offlineVoyage.crew.own.page('first-mate').then(p => p.items.filter(i => i.kind === 'you' && i.text === 'crash').at(-1).unanswered === 'no')`, 'the second to end too')
  assert.deepEqual(await crashes(), ['asked', 'no'])
  await me.shot('8c-no-answer')
  // A new Page that can't be saved can't be read, so nothing about it is sent and the words stay.
  engine.kill('SIGKILL')
  await gone(engine)
  await me.run('size', [1280, 900])
  await me.click('[data-ship-pages]')
  await me.click('section.pages [data-new-page]')
  await jay()
  await me.write(beside, 'Read this one')
  await me.run('key', ['Return'])
  await me.until(`document.querySelector('[data-beside]').innerText.includes('Not sent: this Page couldn’t be saved')`, 'why it was not sent')
  assert.deepEqual(await me.evaluate(`window.offlineVoyage.crew.own.page('first-mate').then(p => [document.querySelector('${beside}').value, p.items.some(i => i.text === 'Read this one')])`), ['Read this one', false])
  await me.shot('13-page-not-saved')
  await wait(300) // a hidden window starts the Page's fade with its first picture
  await me.shot('13-page-not-saved')
  await start()
  await me.quit()

  // A link to another Voyage opens it, by the owner's own press only.
  me = await open('own')
  await require('./linked-voyages.cjs')(me, { [V]: 'Remind students before class', posters: 'Print the posters' })
  await me.quit()

  // Without the packager's setting there is no such session.
  me = await open('off')
  assert.equal(await me.evaluate(`window.offlineVoyage.crew.own === undefined`), true)
  await me.quit()
})
