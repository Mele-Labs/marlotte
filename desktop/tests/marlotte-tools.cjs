'use strict'
// Run by scripts/check-tools: ELECTRON FLEETD BASE [SHOTS].
// Marlotte's tools, called as a First mate session calls them, against a real Engine, with what
// each did seen in the real desktop's hidden window.
const test = require('node:test'), assert = require('node:assert/strict')
const fs = require('node:fs'), path = require('node:path')
const { spawn } = require('node:child_process')
if (!process.argv[2]) return test('Marlotte’s tools', { skip: 'not run: needs the desktop and Engine that scripts/check-tools builds' })
const [electron, fleetd, base, shots] = process.argv.slice(2)
const home = path.join(base, 'fixture'), stage = path.join(base, 'talk/src')
const env = { HOME: base, PATH: '/usr/bin:/bin', MARLOTTE_FLEET_HOME: home }
const wait = ms => new Promise(go => setTimeout(go, ms))
const gone = child => child.exitCode !== null || child.signalCode !== null ? undefined : new Promise(go => child.once('exit', go))
let engine, app, server

async function open() {
  const child = app = spawn(electron, [stage], { env: { HOME: base, PATH: '/usr/bin:/bin' }, stdio: ['pipe', 'pipe', 'pipe'] })
  const asked = new Map()
  let last = 0, said = ''
  child.stderr.on('data', part => { said = (said + part).slice(-3000) })
  await new Promise((resolve, reject) => {
    child.once('exit', code => { reject(Error('the app closed, ' + code + ' ' + said)); for (const a of asked.values()) a.reject(Error('the app closed ' + said)) })
    require('node:readline').createInterface({ input: child.stdout }).on('line', line => {
      if (line[0] !== '@') return
      const { id, ready, result, error } = JSON.parse(line.slice(1))
      if (ready) return resolve()
      error ? asked.get(id).reject(Error(error)) : asked.get(id).resolve(result)
    })
  })
  const run = (step, value) => new Promise((resolve, reject) => { asked.set(++last, { resolve, reject }); child.stdin.write(JSON.stringify({ id: last, step, value }) + '\n') })
  const evaluate = text => run('evaluate', text)
  const until = async (text, what = text, ms = 15_000) => {
    for (const end = Date.now() + ms; Date.now() < end; await wait(50)) if (await evaluate(`Promise.resolve(${text}).then(Boolean)`)) return
    if (shots) await run('shot', path.join(shots, 'failed.png'))
    throw Error('waited for ' + what + ' | ' + await evaluate('document.querySelector("main").innerText.slice(0, 1500)'))
  }
  const seen = selector => `[...document.querySelectorAll(${JSON.stringify(selector)})].find(e => e.getClientRects().length && !e.disabled)`
  return { run, evaluate, until,
    async click(selector) { await until(seen(selector), selector); await run('click', selector) },
    says: (words, ms) => until(`document.querySelector('main').innerText.includes(${JSON.stringify(words)})`, JSON.stringify(words), ms),
    shot: async name => { if (shots) await run('shot', path.join(shots, name + '.png')) } }
}
// As Claude Code starts and speaks to a server from its --mcp-config entry.
function session(entry) {
  const child = server = spawn(entry.command, entry.args, { env: { HOME: base, PATH: '/usr/bin:/bin', ...entry.env }, stdio: ['pipe', 'pipe', 'inherit'] })
  const asked = new Map()
  let last = 0
  require('node:readline').createInterface({ input: child.stdout }).on('line', line => { const m = JSON.parse(line); asked.get(m.id)?.(m) })
  const rpc = (method, params) => new Promise(go => { asked.set(++last, go); child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: last, method, params }) + '\n') })
  const call = async (name, input) => { const { result } = await rpc('tools/call', { name, arguments: input }); return { failed: !!result.isError, text: result.content[0].text } }
  return { child, rpc, notify: method => child.stdin.write(JSON.stringify({ jsonrpc: '2.0', method }) + '\n'),
    async use(name, input) { const r = await call(name, input); assert.equal(r.failed, false, name + ': ' + r.text); return JSON.parse(r.text) },
    async refused(name, input, words) { const r = await call(name, input); assert.equal(r.failed, true, name + ' went through: ' + r.text); assert.match(r.text, words) } }
}
async function owner(op, input) {
  const data = JSON.stringify({ op, v: 1, input, idempotency_key: require('node:crypto').randomUUID() })
  const reply = await new Promise((resolve, reject) => require('node:http').request({ socketPath: path.join(home, 'fleet.sock'), path: '/v1/call', method: 'POST',
    headers: { 'content-type': 'application/json', 'content-length': Buffer.byteLength(data), 'marlotte-owner': fs.readFileSync(path.join(home, 'private', 'owner.token'), 'utf8').trim() } }, async res => {
    const parts = []; for await (const part of res) parts.push(part); resolve(JSON.parse(Buffer.concat(parts)))
  }).on('error', reject).end(data))
  assert.ok(reply.ok, JSON.stringify(reply.error))
}

test('Marlotte’s tools', { timeout: 240_000 }, async t => {
  t.after(async () => { for (const p of [server, app, engine]) if (p && gone(p)) { p.kill('SIGKILL'); await gone(p) } })
  engine = spawn(fleetd, { env, stdio: 'ignore' })
  await wait(1500)
  for (const [role, title] of [['first-mate', 'First mate'], ['engineer', 'Engineer']]) await owner('crew.register', { scope: { ship: 'marlotte' }, role, title })
  const me = await open()
  await me.run('size', [1280, 900])

  // First mate's own session holds the role: the owner's first message starts it, as in the app.
  await me.until(`document.querySelector('[data-crew-rail="first-mate"]')`)
  await me.evaluate(`document.querySelector('[data-crew-rail="first-mate"]').click()`)
  await me.run('answer', 'last')
  const box = '[data-crew-page] textarea[data-crew-composer]'
  await me.until(`document.querySelector(${JSON.stringify(box)}) && !document.querySelector(${JSON.stringify(box)}).disabled`)
  await me.evaluate(`document.querySelector(${JSON.stringify(box)}).focus()`)
  await me.run('type', 'Hello')
  await me.run('key', ['Return'])
  await me.until(`document.querySelector('[data-crew-body] table') && !document.querySelector('[aria-busy=true]')`, 'First mate’s session')
  const [token, ...others] = fs.readdirSync(path.join(home, 'bindings')).filter(n => n.endsWith('.token'))
  assert.equal(others.length, 0)

  const { journal } = JSON.parse(fs.readFileSync(path.join(stage, 'package.json'))).buildPlan
  const { config } = require(path.join(stage, 'tools-main.cjs'))
  const entry = config(journal, path.join(home, 'bindings', token)).mcpServers.marlotte
  // The app writes this entry, so the program it names is the app's own.
  entry.command = electron
  if (shots) fs.writeFileSync(path.join(shots, 'mcp.json'), JSON.stringify({ mcpServers: { marlotte: entry } }))
  assert.doesNotMatch(JSON.stringify(entry), new RegExp(fs.readFileSync(path.join(home, 'bindings', token), 'utf8').trim()))
  const fm = session(entry)
  const hello = await fm.rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '1' } })
  assert.equal(hello.result.protocolVersion, '2025-06-18')
  fm.notify('notifications/initialized')
  assert.deepEqual((await fm.rpc('ping')).result, {})
  assert.equal((await fm.rpc('resources/list')).error.code, -32601)
  const names = (await fm.rpc('tools/list')).result.tools.map(x => x.name)
  assert.deepEqual(names, ['voyages', 'voyage_read', 'voyage_create', 'voyage_brief', 'voyage_plan', 'voyage_step', 'voyage_report', 'voyage_handoff', 'quiz_ask', 'quiz_answers'])

  // A Voyage with its brief and plan shows at once, without a restart or a press.
  assert.deepEqual(await fm.use('voyages', {}), { missions: {}, voyages_without_a_mission: [] })
  const { voyage } = await fm.use('voyage_create', { title: 'Remind students before class', brief: 'Fewer students forget their class.', mission: 'Studio calendar',
    steps: [{ title: 'Choose how reminders arrive', outcome: 'One way is chosen.' }, { title: 'Send the first one', role: 'engineer', needs: ['s1'] }] })
  assert.equal(voyage, 'remind-students-before-class')
  await me.until(`[...document.querySelectorAll('nav li')].some(li => /studio-calendar|Remind students/.test(li.textContent))`, 'the Voyage in the rail', 2000)
  await me.evaluate(`document.querySelector('[data-journey-row]').click()`)
  await me.says('Choose how reminders arrive')
  await me.shot('1-voyage')
  // The same title again is another Voyage, never a change to the first.
  const twin = await fm.use('voyage_create', { title: 'Remind students before class', brief: 'Another.' })
  assert.notEqual(twin.voyage, voyage)
  assert.equal((await fm.use('voyage_read', { voyage })).brief, 'Fewer students forget their class.')
  await fm.use('voyage_brief', { voyage: twin.voyage, status: 'archived' })
  assert.deepEqual(Object.keys((await fm.use('voyages', {})).missions), ['studio-calendar'])

  const show = async () => { await me.evaluate(`document.querySelector('[data-voyage-row][data-slug="${voyage}"]')?.scrollIntoView()`)
    if (!await me.evaluate(`document.querySelector('main').innerText.includes('Choose how reminders arrive')`)) await me.click(`button[data-voyage-row][data-slug="${voyage}"]`) }
  await show()
  await fm.use('voyage_brief', { voyage, brief: 'Students get a reminder the day before class.' })
  await me.says('Students get a reminder the day before class.', 2000)
  await fm.use('voyage_step', { voyage, step: 's1', state: 'running' })
  const planned = await fm.use('voyage_plan', { voyage, steps: [{ id: 's1', title: 'Choose how reminders arrive', outcome: 'One way is chosen.' }, { title: 'Write the message' }] })
  assert.deepEqual(planned.steps.map(s => [s.id, s.status]), [['s1', 'running'], ['s3', 'waiting']])
  assert.equal(planned.revision, 3)
  await me.says('Write the message', 2000)

  // The quiz: asked by First mate, answered by the owner's own presses, read back by First mate.
  await fm.refused('quiz_answers', { voyage }, /no quiz/)
  const questions = [{ question: 'Who should get a reminder?', why: 'It decides the settings page.', reason: 'Most people forget.', choices: [{ choice: 'Everyone with a class', recommended: true }, { choice: 'Only people who ask' }] },
    { question: 'How should it arrive?', choices: [{ choice: 'On the lock screen' }, { choice: 'By email' }] }]
  const asked = await fm.use('quiz_ask', { voyage, questions })
  assert.equal((await fm.use('quiz_ask', { voyage, questions })).quiz, asked.quiz)
  assert.equal((await fm.use('quiz_answers', { voyage })).done, false)
  const opener = await me.evaluate(`(() => { const e = [...document.querySelectorAll('main button')].find(b => /quiz/i.test(b.textContent + Object.keys(b.dataset).join()) && b.getClientRects().length); if (e) e.id = 'test-quiz'; return e?.outerHTML ?? null })()`)
  assert.ok(opener, 'the quiz is offered on the Voyage')
  await me.shot('2-asked')
  await me.click('#test-quiz')
  await me.says('Who should get a reminder?')
  await me.shot('3-quiz')
  for (const question of questions) {
    await me.says(question.question)
    await me.evaluate(`[...document.querySelectorAll('[data-quiz] label, [data-quiz-form] label')].find(l => l.textContent.includes(${JSON.stringify(question.choices[0].choice)})).click()`)
    await me.click('button[data-quiz-press]:not([data-quiz-skip])')
  }
  // First mate hears the answers as the owner's next message, and can read them again.
  await me.until(`window.offlineVoyage.crew.read().then(v => v.roles.find(r => r.name === 'first-mate').thread.some(i => i.kind === 'you' && i.text.includes('Everyone with a class')))`, 'the answers in the conversation')
  const answers = await fm.use('quiz_answers', { voyage })
  assert.equal(answers.done, true)
  assert.deepEqual(answers.answers.map(a => a.answer), ['Everyone with a class', 'On the lock screen'])
  await me.shot('4-answered')
  let after
  for (let i = 0; i < 40; i++) { after = await fm.use('voyage_read', { voyage }); if (after.decided.length === 2) break; await wait(250) }
  assert.deepEqual(after.decided.map(d => d.by), ['person:owner', 'person:owner'])

  // A result goes to the owner; a step someone else holds is not First mate's to report.
  await fm.use('voyage_report', { voyage, step: 's1', result: 'Reminders arrive on the lock screen.', checked: ['Both answers agree.'] })
  await fm.use('voyage_handoff', { voyage, next: 'Write the message.' })
  await fm.use('voyage_handoff', { voyage, next: 'Write the message, then send one.' })
  await fm.use('voyage_step', { voyage, step: 's1', state: 'done' })
  await me.evaluate(`document.querySelector('li[data-view=overview]').click()`)
  await me.says('Write the message, then send one.')
  await me.shot('5-reported')
  const end = await fm.use('voyage_read', { voyage })
  assert.deepEqual(end.work, [{ step: 's1', with: 'first-mate', result: 'Reminders arrive on the lock screen.', accepted: false }])

  // Refusals record nothing.
  const count = (await entries(voyage)).length
  await fm.refused('voyage_step', { voyage, step: 's9', state: 'done' }, /no step s9/)
  await fm.refused('voyage_step', { voyage, step: 's1', state: 'finished' }, /must be one of/)
  await fm.refused('voyage_plan', { voyage, steps: [{ title: 'A', needs: ['s7'] }] }, /No step has the id s7/)
  await fm.refused('voyage_brief', { voyage, brief: 'x'.repeat(5000) }, /4096/)
  await fm.refused('voyage_read', { voyage: 'nowhere' }, /nowhere/)
  await fm.refused('quiz_ask', { voyage, questions: [{ question: 'Same?', choices: [{ choice: 'Yes' }, { choice: 'yes' }] }] }, /can’t be shown/)
  assert.equal((await fm.rpc('tools/call', { name: 'pages', arguments: {} })).error.code, -32602)
  const all = await entries(voyage)
  assert.equal(all.length, count)
  // Every act of a tool is First mate's, and only the owner's own answers are the owner's.
  assert.deepEqual(new Set(all.filter(x => x.kind !== 'decision').map(x => x.caller)), new Set(['agent:first-mate@marlotte']))
  assert.deepEqual(new Set(all.filter(x => x.kind === 'decision').map(x => x.caller)), new Set(['person:owner']))

  // What First mate may do with Pages today, asked of the Engine itself.
  for (const [op, input] of [['pages.list', { ship: 'marlotte' }], ['pages.save', { ship: 'marlotte', change: { kind: 'create', title: 'Notes', paragraphs: ['One'] } }]]) {
    const said = require('node:child_process').spawnSync(journal.cli, ['--json', 'call', op, '--op-version', '1', '--binding', path.join(home, 'bindings', token), '--idempotency-key', 'pages-1', '--input', JSON.stringify(input)], { env, encoding: 'utf8' })
    assert.equal(JSON.parse(said.stdout).error.code, 'forbidden', op)
  }

  // Two changes at once: neither is lost.
  await Promise.all([fm.use('voyage_step', { voyage, step: 's3', state: 'running' }), fm.use('voyage_brief', { voyage, title: 'Class reminders' })])
  const both = await fm.use('voyage_read', { voyage })
  assert.deepEqual([both.title, both.plan.steps[1].status], ['Class reminders', 'running'])

  // With the app closed, Voyages still work and the quiz says why it can't.
  await me.until(`window.offlineVoyage.crew.read().then(v => v.roles.find(r => r.name === 'first-mate').status === 'idle')`)
  me.run('quit').catch(() => {})
  await gone(app)
  await fm.refused('quiz_answers', { voyage }, /has to be open/)
  // The session's role ended with it, and a tool never becomes someone else.
  await fm.refused('voyage_step', { voyage, step: 's1', state: 'held' }, /./)
  assert.equal(server.exitCode, null)
  server.stdin.end()
  await gone(server)
  assert.equal(server.exitCode, 0)
  function entries(voyage) {
    const said = require('node:child_process').execFileSync(journal.cli, ['--json', '--caller', 'app:observer', 'call', 'voyage.entries', '--op-version', '2', '--input', JSON.stringify({ voyage })], { env, encoding: 'utf8' })
    return JSON.parse(said).result.entries
  }
})
