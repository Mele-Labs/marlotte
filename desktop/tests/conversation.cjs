'use strict'
// Run by scripts/check-conversation: ELECTRON FLEETD BASE ENROLLMENT [SHOTS].
// The owner works with First mate in the real desktop: picks a project, sees each tool call, answers
// what it asks, writes while it works, stops it, and finds it all again after a restart.
const test = require('node:test'), assert = require('node:assert/strict')
const fs = require('node:fs'), path = require('node:path')
const { spawn, execFileSync } = require('node:child_process')
const { quiz } = require('./fixtures/quiz-journal.cjs')
const { write } = require('../decision-text.cjs')
if (!process.argv[2]) return test('conversation', { skip: 'not run: needs the desktop and Engine that scripts/check-conversation builds' })
const [electron, fleetd, base, enrollment, shots] = process.argv.slice(2)
const home = path.join(base, 'fixture')
const env = { HOME: base, PATH: '/usr/bin:/bin', MARLOTTE_FLEET_HOME: home }
const wait = ms => new Promise(go => setTimeout(go, ms))
const gone = child => child.exitCode !== null || child.signalCode !== null ? undefined : new Promise(go => child.once('exit', go))
let engine, app
const start = async () => { engine = spawn(fleetd, { env, stdio: 'ignore' }); await wait(1500) }
async function owner(op, input) {
  const data = JSON.stringify({ op, v: 1, input, idempotency_key: require('node:crypto').randomUUID() })
  const reply = await new Promise((resolve, reject) => require('node:http').request({ socketPath: path.join(home, 'fleet.sock'), path: '/v1/call', method: 'POST',
    headers: { 'content-type': 'application/json', 'content-length': Buffer.byteLength(data), 'marlotte-owner': fs.readFileSync(path.join(home, 'private/owner.token'), 'utf8').trim() } }, async res => {
    const parts = []; for await (const part of res) parts.push(part); resolve(JSON.parse(Buffer.concat(parts)))
  }).on('error', reject).end(data))
  assert.equal(reply.ok, true, JSON.stringify(reply))
  return reply.result
}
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
    for (let i = 0; i < 300; i++) { if (await evaluate(`Promise.resolve(${text}).then(Boolean)`)) return; await wait(50) }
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
    async quit() {
      asked.set(++last, { resolve() {}, reject() {} })
      child.stdin.write(JSON.stringify({ id: last, step: 'quit' }) + '\n')
      await gone(child)
    },
  }
  return me
}
test('conversation', { timeout: 240_000 }, async t => {
  t.after(async () => { for (const p of [app, engine]) if (p && gone(p)) { p.kill('SIGKILL'); await gone(p) } })
  await start()
  let me = await open('own')
  const page = () => me.evaluate(`window.offlineVoyage.crew.own.page('first-mate')`)
  const box = '[data-own=first-mate] textarea'
  const say = async words => { await me.write(box, words); await me.run('key', ['Return']) }
  const idle = async () => { for (let i = 0; i < 300; i++) { const p = await page(); if (p.state === 'idle' && !p.items.some(i => i.queued)) return p; await wait(30) } assert.fail('still working') }
  const buttons = () => me.evaluate(`[...document.querySelectorAll('[data-own-bar] > button')].filter(b => b.getClientRects().length).map(b => b.dataset.ownAct).join()`)
  await me.run('size', [1280, 900])

  // Conversations offers the crew, and picking the project is the only question.
  await me.evaluate(`document.querySelector('[data-link=conversations], [data-place=conversations]').click()`)
  await me.shot('0-list')
  await me.click('[data-own-open=first-mate]')
  await me.says('Which project should First mate work in?')
  await me.shot('1-first')
  await me.run('folder', path.join(base, 'work'))
  await me.click('[data-own-notice] [data-own-act=project]')
  // One question, the first time in a Ship. Cancel leaves nothing behind.
  await me.says('First mate hasn’t started')
  await me.shot('1b-not-started')
  assert.equal((await owner('crew.roles', { scope: { ship: 'marlotte' } })).roles.length, 0)
  await me.run('answer', 1)
  await me.click('[data-own-act=retry]')
  await me.until(`document.querySelector('[data-own=first-mate]').dataset.state === 'idle'`, 'ready')
  await say('Hello')
  await me.says('You said Hello')
  assert.deepEqual(await me.run('questions'), Array(2).fill('Start First mate in marlotte?'))
  await me.run('answer', 0)
  const [role] = (await owner('crew.roles', { scope: { ship: 'marlotte' } })).roles
  assert.deepEqual([role.name, role.holder.harness], ['first-mate', 'Claude Code'])
  // Both sides are Engine messages, each under its own name.
  const said = async () => {
    const list = await owner('threads.list', { scope: { ship: 'marlotte' } })
    assert.equal(list.threads.length, 1)
    return (await owner('threads.read', { thread: list.threads[0].thread })).messages.map(m => [m.from === 'owner', m.body])
  }
  await wait(300)
  assert.deepEqual(await said(), [[true, 'Hello'], [false, 'You said **Hello**']])
  // Marlotte's own tools come with the role.
  await say('look at the Voyages')
  await me.says('Those are the Voyages.')
  assert.equal((await idle()).items.find(i => i.name === 'mcp__marlotte__voyages').error, undefined)

  // A change waits, shows itself, and goes ahead when allowed.
  await say('change notes')
  await me.until(`document.querySelector('[data-waiting] [data-add]')`, 'the change')
  await me.shot('2-asks')
  await me.click('[data-own-act=allow]')
  await me.says('That is all.')
  const { folder } = await idle()
  assert.match(fs.readFileSync(path.join(folder, 'notes.txt'), 'utf8'), /TWO/)
  assert.match(fs.readFileSync(path.join(base, 'work/notes.txt'), 'utf8'), /two/)
  // Each line opens on what it did.
  await me.click('[data-own-item=tool] summary:has(small)')
  await me.until(`document.querySelector('details[open] [data-own-diff] [data-add]')`, 'the change, opened')
  await say('make a file')
  await me.click('[data-own-act=always]')
  await idle()
  // A helper's question stands in the open, and folds under the helper once it's answered.
  await say('send a helper')
  await me.click('[data-own-thread] > [data-own-item=ask] [data-own-act=allow]')
  await me.says('The helper is done.')
  await me.click('[data-own-thread] > li:nth-last-child(2) summary')
  await me.until(`document.querySelectorAll('[data-own-inner] > li').length === 2`, 'what the helper did')
  await me.shot('9-helper')
  await say('list the work')
  await me.says('1 of 3 done')
  await say('ask me')
  await me.until(`document.querySelector('[data-own-question]')`, 'the question')
  await me.shot('3-question')
  await me.click('[data-own-question] label:first-of-type')
  await me.click('[data-own-act=answers]')
  await me.says('"Who gets a reminder?"="Everyone"')

  // / and @ offer what there is, and Return takes the one shown.
  await me.write(box, '/con')
  await me.until(`document.querySelector('[data-own-offers] li')?.innerText.includes('/context')`, 'the commands')
  await me.shot('4-commands')
  await me.run('key', ['Return'])
  assert.equal(await me.evaluate(`document.querySelector('${box}').value`), '/context ')
  await me.evaluate(`document.querySelector('${box}').value = ''`)
  await me.write(box, 'Look at @not')
  await me.until(`document.querySelector('[data-own-offers] li')?.innerText === '@notes.txt'`, 'the files')
  await me.run('key', ['Return'])
  assert.equal(await me.evaluate(`document.querySelector('${box}').value`), 'Look at @notes.txt ')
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

  // One button: Stop, until there are words to send. What waits is last, below the reply being written.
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
  await say('take your time')
  await me.until(`document.querySelector('[data-own-thread] [aria-busy=true]')`, 'writing')
  assert.equal(await buttons(), 'stop')
  await say('Hello again')
  await me.says('First mate reads this next')
  assert.deepEqual(await me.evaluate(`[...document.querySelectorAll('[data-own-thread] > li')].slice(-2).map(e => e.dataset.ownItem)`), ['role', 'you'])
  await me.shot('5-waiting')
  // Scrolled away, the page stays where it is while the reply comes.
  await me.evaluate(`document.querySelector('[data-own-scroll]').scrollTop = 0`)
  await wait(300)
  assert.equal(await me.evaluate(`document.querySelector('[data-own-scroll]').scrollTop`), 0)
  await me.click('[data-own-act=stop]')
  await me.says('You said Hello again')
  await idle()
  // Where it works, its mode and its model are menus under the box, for the pointer and the keyboard.
  const picks = what => me.evaluate(`document.querySelector('[data-own-pick=${what}]').innerText.trim()`)
  assert.deepEqual([await picks('project'), await picks('mode')], ['work', 'Manual'])
  await me.click('[data-own-pick=project]')
  await me.until(`document.querySelector('[data-own] [role=menu] [aria-checked=true]')?.innerText.startsWith('Work in a separate copy')`, 'where it works')
  await me.shot('5a-place')
  await me.run('key', ['Escape'])
  assert.equal(await me.evaluate(`document.activeElement.dataset.ownPick`), 'project')
  await me.click('[data-own-pick=mode]')
  await me.shot('5a-mode')
  await me.run('key', ['Down'])
  await me.run('key', ['Return'])
  await me.until(`document.querySelector('[data-own-pick=mode]').innerText.trim() === 'Accept edits' && !document.querySelector('[data-own] [role=menu]')`, 'the mode chosen')
  assert.equal((await page()).mode, 'acceptEdits')
  await me.run('size', [390, 800])
  await me.write(box, 'x')
  await me.shot('5a-narrow')
  assert.deepEqual(await me.evaluate(`[...document.querySelectorAll('[data-own-picks] button')].filter(b => b.scrollWidth > b.clientWidth || b.querySelector('span').scrollWidth > b.querySelector('span').clientWidth).length`), 0)
  await me.evaluate(`document.querySelector('${box}').value = ''`)
  await me.run('size', [1280, 900])

  // The app opened again has all of it, and First mate remembers.
  // Unless the Engine has the words, they aren't sent, and they stay in the box.
  engine.kill('SIGKILL')
  await gone(engine)
  await say('Are you there?')
  await me.says('Not sent')
  assert.equal(await me.evaluate(`document.querySelector('${box}').value`), 'Are you there?')
  await me.shot('5b-engine')
  await start()
  await me.run('key', ['Return'])
  await me.says('You said Are you there?')
  await idle()
  await wait(300)
  assert.equal((await said()).filter(([, body]) => body === 'Are you there?').length, 1)

  await me.until(`window.offlineVoyage.crew.own.page('first-mate').then(p => !p.items.some(i => i.unrecorded))`, 'all of it kept')
  const lines = p => p.order.map(id => p.items.find(i => i.id === id)).map(i => [i.kind, i.text ?? i.name, i.output, i.unrecorded])
  const before = lines(await page())
  await me.quit()
  me = await open('own')
  await me.until(`window.offlineVoyage.crew.own.page('first-mate').then(p => !p.reading)`, 'what was said')
  assert.deepEqual(lines(await page()), before)
  // Written on Home, it opens the conversation.
  await me.evaluate(`document.querySelector('[data-place=home]').click()`)
  await me.until(`document.querySelector('[data-home-ask] textarea')?.getClientRects().length`, 'the box on Home')
  await me.shot('6-home')
  await me.write('[data-home-ask] textarea', 'what have I said?')
  await me.run('key', ['Return'])
  await me.until(`document.querySelector('[data-own=first-mate]')?.getClientRects().length`, 'the conversation')
  await me.says('ask me')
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
  const voyage = async () => { await me.evaluate(`document.querySelector('[data-place=home]').click()`); await me.click('[data-journey-row]'); await me.click('li.nav[data-view=overview]'); await me.says('Nobody forgets a class.') }
  await voyage()
  await me.click('[data-quiz-ask]')
  await me.says('Three things would change the plan.')
  await me.says('3 questions for you')
  await me.shot('10-quiz-asked')
  // The same for a Voyage and a decision that waits.
  const [ask] = asked(), linkTo = to => me.click(`[data-own-item=role] [data-in-app="marlotte:${to}"]`), back = async () => {
    await me.evaluate(`document.querySelector('[data-link=conversations], [data-place=conversations]').click()`); await me.click('[data-own-open=first-mate]') }
  await say(`[Voyage](marlotte:voyage/${V}) [Question](marlotte:decision/${V}/${ask.id})`); await idle()
  await linkTo('voyage/' + V); await me.says('First mate has 3 questions'); await back()
  await linkTo(`decision/${V}/${ask.id}`); await me.until(`document.querySelector('#quiz-title')?.getClientRects().length`, 'the question, in its quiz'); await back()
  assert.deepEqual(asked().map(x => [x.caller, x.body.question, x.body.options, x.body.waiting_on]), quiz.map(q => ['agent:first-mate@marlotte', write(q).question, write(q).options, 'owner']))
  assert.equal(waiting(), 3)
  await me.click('[data-own=first-mate] [data-quiz-open]')
  const heading = words => me.until(`document.querySelector('#quiz-title')?.textContent === ${JSON.stringify(words)}`, words)
  await heading(quiz[0].question)
  await me.click('[data-quiz-choice]')
  await me.write('[data-quiz-form] textarea', 'Not in August')
  await me.shot('11-quiz')
  await me.click('[data-quiz-answer]')
  await heading(quiz[1].question)
  // What is typed is a draft on this Mac, never an answer, and it is still there after a restart.
  await me.write('[data-quiz-form] textarea', 'By post')
  await wait(1200)
  await me.quit()
  assert.equal(given().length, 1)
  me = await open('own')
  await voyage()
  await me.click('#open-quiz')
  await heading(quiz[1].question)
  await me.until(`document.querySelector('[data-quiz-form] textarea').value === 'By post'`, 'the words typed before')
  await me.click('[data-quiz-answer]')
  await heading(quiz[2].question)
  await me.click('[data-quiz-skip]')
  await heading('Your answers')
  await me.says('Skipped, still open')
  // Read back by anyone else: both answers replace their questions, and the skipped one still waits.
  const [first, second, ...more] = given(), questions = asked()
  assert.deepEqual([more.length, first.caller, first.supersedes, first.body.resolution, second.supersedes, second.body.resolution],
    [0, 'person:owner', questions[0].id, quiz[0].choices[0].choice + '\nNot in August', questions[1].id, '\nBy post'])
  assert.equal(waiting(), 1)
  if (shots) fs.writeFileSync(path.join(shots, 'journal.json'), JSON.stringify({ waiting: waiting(), entries: journal() }, null, 1))
  // First mate is told, in the owner's own message.
  await me.says('First mate has them')
  await me.shot('12-quiz-answers')
  await me.click('[data-quiz-talk]')
  await me.says('My answers for')
  await me.says('Skipped. You recommended')
  // It reads them back with quiz_answers: the choice and the note apart, his own words, and the one still open.
  await me.says('Everyone with a class, and you added: Not in August')
  await me.says('In your words: By post')
  await me.says('Still open: ' + quiz[2].question)
  await idle()
  await me.shot('13-quiz-told')
  // On the Voyage, what was chosen is told from what was written.
  await voyage()
  await me.says('Chose Everyone with a class')
  await me.says('Note Not in August')
  await me.says('Own words By post')
  await me.evaluate(`document.querySelector('[data-decided]').scrollIntoView({ block: 'center' })`)
  await me.shot('14-decided')
  // A link to a Mission opens it, and one to a decision outside the quiz opens it where it is answered.
  const record = (caller, key, input) => marlotte('--caller', caller, 'call', 'voyage.record', '--op-version', '2', '--idempotency-key', key, '--input', JSON.stringify({ voyage: 'posters', level: 'recorded', ...input }))
  record('person:owner', 'voyage-2', { kind: 'voyage', body: { title: 'Print the posters', scope: 'mission:studio', status: 'open' } })
  record('agent:engineer', 'posters-1', { kind: 'decision', body: { question: 'Which paper should the posters use?', options: ['Matte', 'Gloss'], status: 'requested', waiting_on: 'owner' } })
  const poster = marlotte('--caller', 'app:observer', 'call', 'voyage.entries', '--op-version', '2', '--input', JSON.stringify({ voyage: 'posters' })).entries.find(x => x.kind === 'decision')
  await back()
  await say(`[Mission](marlotte:mission/studio) [Paper](marlotte:decision/posters/${poster.id}) [Answered](marlotte:decision/${V}/${second.id})`); await idle()
  // Recorded by another program, so the app has it at its next read.
  await me.until(`document.body.innerText.includes('Print the posters')`, 'the Mission in the sidebar')
  await linkTo('mission/studio')
  await me.until(`!document.querySelector('[data-own=first-mate]')?.getClientRects().length && document.querySelector('main').innerText.includes('Print the posters')`, 'the Mission')
  await me.shot('15-mission')
  await back()
  await linkTo('decision/posters/' + poster.id)
  await me.until(`document.querySelector('.journey[data-view=sitting]')?.getClientRects().length && document.querySelector('main').innerText.includes('Which paper should the posters use?')`, 'the decision, in the Sitting')
  await me.shot('16-decision')
  await back()

  // Its program ends while the Engine is away, so nobody records it. With the Engine back, the next words go.
  engine.kill('SIGKILL')
  await gone(engine)
  for (const pid of execFileSync('/usr/bin/pgrep', ['-f', path.join(base, 'own-claude')], { encoding: 'utf8' }).trim().split('\n')) try { process.kill(+pid, 'SIGTERM') } catch { /* gone */ }
  await me.until(`document.querySelector('[data-own=first-mate]').dataset.state === 'off'`, 'its program ended')
  await start()
  await say('Are you back?')
  await me.says('You said Are you back?')
  await idle()

  // Its program gone: the cause, and the way on.
  await say('crash')
  await me.says('Claude Code stopped')
  await me.says('Something broke inside.')
  await me.run('size', [700, 800])
  await me.shot('8-stopped')
  await me.quit()

  // Without the packager's setting there is no such session.
  me = await open('off')
  assert.equal(await me.evaluate(`window.offlineVoyage.crew.own === undefined`), true)
  await me.quit()
})
