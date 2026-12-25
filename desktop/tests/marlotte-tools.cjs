'use strict'
// Run by scripts/check-tools: ELECTRON FLEETD BASE [SHOTS].
// Marlotte's tools, called as a First mate session calls them, against a real Engine, with what
// each did seen in the real desktop's hidden window.
const test = require('node:test'), assert = require('node:assert/strict')
const fs = require('node:fs'), path = require('node:path')
const { spawn } = require('node:child_process')
const { png } = require('./fakes/report-notes.cjs')
// A Mission's name outlives a new brief. By its id it is the same Mission, and written anew it has that name everywhere.
async function missionNames(fm, voyage, shows) {
  await fm.use('voyage_brief', { voyage, brief: 'Fewer students forget their class.' }); await shows('Studio Calendar')
  const make = (title, mission) => fm.use('voyage_create', { title, brief: 'x', mission }), all = [await make('Chimes', 'STUDIO calendar'), await make('Bells', 'studio-calendar')]
  await shows('STUDIO calendar')
  for (const v of all) await fm.use('voyage_brief', { voyage: v.voyage, status: 'archived' })
  await shows('STUDIO calendar')
}

if (!process.argv[2]) return test('Marlotte’s tools', { skip: 'not run: needs the desktop and Engine that scripts/check-tools builds' })
const [electron, fleetd, base, shots] = process.argv.slice(2)
// A file it leaves that the keeper doesn't know is in no copy, and the next install stops at it.
require('./fixtures/known.cjs').leftIn(base)
const home = path.join(base, 'fixture'), stage = path.join(base, 'talk/src')
const env = { HOME: base, PATH: '/usr/bin:/bin', MARLOTTE_FLEET_HOME: home }
const wait = ms => new Promise(go => setTimeout(go, ms))
// What answers for the owner takes no press in the first moment it is there (workspace/browser/settles.ts).
const ANSWERS = /data-(quiz-(answer|skip)|approve-(yes|send|change)|sitting-action|own-act=(allow|always|answers|deny))/
const gone = child => child.exitCode !== null || child.signalCode !== null ? undefined : new Promise(go => child.once('exit', go))
let engine, app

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
  // Until the app takes a press on it: the same button, ready, in view and in the same place for that moment.
  const still = selector => until(`(() => { const b = ${seen(selector)}; b?.scrollIntoView({ block: 'nearest' }); const r = b?.getBoundingClientRect(), is = b && b.ariaDisabled !== 'true' && [b.outerHTML, Math.round(r.x), Math.round(r.y)].join()
    const w = window.__still ??= {}; if (is !== w.is || !is) Object.assign(w, { is, since: performance.now() }); return is && performance.now() - w.since > 650 })()`, selector + ' to be ready')
  return { run, evaluate, until,
    async click(selector) { await until(seen(selector), selector); if (ANSWERS.test(selector)) await still(selector); await run('click', selector) },
    says: (words, ms) => until(`document.querySelector('main').innerText.includes(${JSON.stringify(words)})`, JSON.stringify(words), ms),
    shot: async name => { if (shots) await run('shot', path.join(shots, name + '.png')) } }
}
// In the app itself, as the app answers Claude Code there.
function session(me, binding) {
  let last = 0
  const send = (...messages) => me.run('tools', [binding, ...messages.map(m => ({ jsonrpc: '2.0', ...m }))])
  const rpc = async (method, params) => (await send({ id: ++last, method, params }))[0]
  const call = async (name, input) => { const { result } = await rpc('tools/call', { name, arguments: input }); return { failed: !!result.isError, text: result.content[0].text } }
  return { rpc,
    async together(...calls) { for (const { result } of await send(...calls.map(([name, input]) => ({ id: ++last, method: 'tools/call', params: { name, arguments: input } })))) assert.ok(!result.isError, result.content[0].text) },
    notify: method => send({ method }),
    async use(name, input) { const r = await call(name, input); assert.equal(r.failed, false, name + ': ' + r.text); return JSON.parse(r.text) },
    async refused(name, input, words) { const r = await call(name, input); assert.equal(r.failed, true, name + ' went through: ' + r.text); assert.match(r.text, words) } }
}
async function owner(op, input, v = 1) {
  const data = JSON.stringify({ op, v, input, idempotency_key: require('node:crypto').randomUUID() })
  const reply = await new Promise((resolve, reject) => require('node:http').request({ socketPath: path.join(home, 'fleet.sock'), path: '/v1/call', method: 'POST',
    headers: { 'content-type': 'application/json', 'content-length': Buffer.byteLength(data), 'marlotte-owner': fs.readFileSync(path.join(home, 'private', 'owner.token'), 'utf8').trim() } }, async res => {
    const parts = []; for await (const part of res) parts.push(part); resolve(JSON.parse(Buffer.concat(parts)))
  }).on('error', reject).end(data))
  assert.ok(reply.ok, JSON.stringify(reply.error))
  return reply.result
}

// Refusals record nothing.
async function refuses(fm, entries, voyage) {
  const count = (await entries(voyage)).length
  await fm.refused('voyage_step', { voyage, step: 's9', state: 'done' }, /no step s9/)
  await fm.refused('voyage_step', { voyage, step: 's1', state: 'finished' }, /must be one of/)
  await fm.refused('voyage_plan', { voyage, steps: [{ id: 's8', title: 'A', outcome: 'B', needs: ['s7'] }] }, /No step has the id s7/)
  await fm.refused('voyage_brief', { voyage, brief: 'x'.repeat(5000) }, /4096/)
  await fm.refused('voyage_read', { voyage: 'nowhere' }, /nowhere/)
  await fm.refused('quiz_ask', { voyage, questions: [{ question: 'Same?', choices: [{ choice: 'Yes', about: 'One' }, { choice: ' yes', about: 'Two' }] }] }, /both “yes”/)
  await fm.refused('quiz_ask', { voyage, questions: [{ question: 'Which?', recommended: 'C', choices: [{ choice: 'A' }, { choice: 'B' }] }] }, /isn’t one of its choices/)
  // Bytes, not letters: 400 of these are 1200.
  await fm.refused('quiz_ask', { voyage, questions: [{ question: 'Fits?', choices: [{ choice: 'A' }, { choice: 'B' }] }, { question: 'Long?', choices: [{ choice: 'A', about: '\u20ac'.repeat(400) }, { choice: 'B' }] }] }, /“A” of “Long\?” is 1202 bytes.*at most 1024/)
  assert.equal((await fm.rpc('tools/call', { name: 'nothing', arguments: {} })).error.code, -32602)
  assert.equal((await entries(voyage)).length, count)
}

test('Marlotte’s tools', { timeout: 240_000 }, async t => {
  t.after(async () => { for (const p of [app, engine]) if (p && gone(p)) { p.kill('SIGKILL'); await gone(p) } })
  engine = spawn(fleetd, { env, stdio: 'ignore' })
  for (let n = 0; !fs.existsSync(path.join(home, 'private', 'owner.token')); n++) { assert.ok(n < 300 && engine.exitCode === null, 'the Engine did not start: ' + engine.exitCode); await wait(100) }
  await wait(500)
  for (const [role, title] of [['first-mate', 'First mate'], ['engineer', 'Engineer']]) await owner('crew.register', { scope: { ship: 'marlotte' }, role, title })
  const me = await open()
  await me.run('size', [1280, 900])

  const { journal } = JSON.parse(fs.readFileSync(path.join(stage, 'package.json'))).buildPlan
  // First mate holds its role as a terminal session does.
  const marlotte = (...args) => JSON.parse(require('node:child_process').execFileSync(journal.cli, ['--json', ...args], { env, encoding: 'utf8' })).result
  const { claim, code } = marlotte('crew', 'claim', '--ship', 'marlotte', '--role', 'first-mate', '--provider', 'claude', '--harness', 'claude-code', '--label', 'Stand-in')
  await owner('crew.bind', { claim, code })
  const token = claim + '.token'
  const fm = session(me, path.join(home, 'bindings', token))
  const hello = await fm.rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '1' } })
  assert.equal(hello.result.protocolVersion, '2025-06-18')
  await fm.notify('notifications/initialized')
  assert.deepEqual((await fm.rpc('ping')).result, {})
  assert.equal((await fm.rpc('resources/list')).error.code, -32601)
  const offered = (await fm.rpc('tools/list')).result.tools, names = offered.map(x => x.name), takes = name => Object.keys(offered.find(x => x.name === name).inputSchema.properties)
  // Places and note states are offered only by an Engine that has them.
  const places = names.includes('page_move')
  assert.equal(places, marlotte('call', 'catalogue.list', '--input', '{}').operations.some(o => o.name === 'pages.arrange'))
  assert.deepEqual([takes('pages'), takes('page_make'), takes('reports'), takes('report_reply')], places
    ? [['place', 'archived'], ['title', 'paragraphs', 'place'], ['before', 'resolved'], ['report', 'reply', 'resolve']] : [[], ['title', 'paragraphs'], ['before'], ['report', 'reply']])
  assert.deepEqual(names.filter(n => n !== 'page_move'), ['voyages', 'voyage_read', 'voyage_create', 'voyage_brief', 'voyage_plan', 'voyage_step', 'voyage_report', 'work_ready', 'voyage_handoff', 'quiz_ask', 'quiz_answers',
    'pages', 'page_read', 'page_make', 'page_save', 'playbook', 'reports', 'report_read', 'report_reply'])

  // A Voyage with its brief and plan shows at once, without a restart or a press.
  assert.deepEqual(await fm.use('voyages', {}), { missions: {}, voyages_without_a_mission: [] })
  const { voyage } = await fm.use('voyage_create', { title: 'Remind students before class', brief: 'Fewer students forget their class.', mission: 'Studio Calendar',
    steps: [{ title: 'Choose how reminders arrive', outcome: 'One way is chosen.', role: 'first-mate' }, { title: 'Send the first one', outcome: 'One reminder arrives.', role: 'engineer', needs: ['s1'] }] })
  assert.equal(voyage, 'remind-students-before-class')
  await me.until(`[...document.querySelectorAll('nav li')].some(li => /studio-calendar|Remind students/.test(li.textContent))`, 'the Voyage in the rail', 2000)
  const mission = name => me.until(`[...document.querySelectorAll('nav li')].some(li => li.textContent.includes(${JSON.stringify(name)}))`, `the Mission as “${name}”`, 5000)
  await mission('Studio Calendar')
  await me.evaluate(`document.querySelector('[data-journey-row]').click()`)
  await me.says('Choose how reminders arrive')
  await me.shot('1-voyage')
  // The same title again is another Voyage, never a change to the first.
  const twin = await fm.use('voyage_create', { title: 'Remind students before class', brief: 'Another.' })
  assert.notEqual(twin.voyage, voyage)
  assert.equal((await fm.use('voyage_read', { voyage })).brief, 'Fewer students forget their class.')
  await fm.use('voyage_brief', { voyage: twin.voyage, status: 'archived' })
  assert.deepEqual(Object.keys((await fm.use('voyages', {})).missions), ['studio-calendar'])
  await missionNames(fm, voyage, mission)

  const show = async () => { await me.evaluate(`document.querySelector('[data-voyage-row][data-slug="${voyage}"]')?.scrollIntoView()`)
    if (!await me.evaluate(`document.querySelector('main').innerText.includes('Choose how reminders arrive')`)) await me.click(`button[data-voyage-row][data-slug="${voyage}"]`) }
  await show()
  await fm.use('voyage_brief', { voyage, brief: 'Students get a reminder the day before class.' })
  await me.says('Students get a reminder the day before class.', 2000)
  // The plan it was made with waits for the owner's word, once, however often it is recorded, and nothing starts before that.
  const approvals = async () => (await entries(voyage)).filter(x => x.kind === 'decision' && x.body.question.split('\n')[0] === 'Approve this plan?')
  const openApproval = async () => { const all = await approvals(), open = all.filter(x => x.body.status === 'requested' && !all.some(y => y.supersedes === x.id)); assert.ok(open.length < 2, 'one question'); return open[0] }
  const recorded = () => me.until(`(t => t.includes('You approved this plan.') && !t.includes('Not recorded yet'))(document.querySelector('main').innerText)`, 'the approval recorded')
  await me.click('[data-voyage-views] [data-view=plan]'); await me.says('Approve this plan?')
  await fm.refused('voyage_step', { voyage, step: 's1', state: 'running' }, /hasn’t approved/)
  await fm.refused('voyage_plan', { voyage, steps: [{ id: 's1', title: 'Choose how reminders arrive', outcome: 'One way is chosen.', status: 'running' }] }, /Use voyage_step|status/)
  const asked = await openApproval()
  await fm.use('voyage_step', { voyage, step: 's2', state: 'held', why: 'It waits for the first.' })
  assert.equal((await openApproval()).id, asked.id, 'a step that only waits asks nothing new')
  // Only the owner's press approves it. A go-ahead First mate says they gave is no way in.
  await fm.refused('voyage_step', { voyage, step: 's1', state: 'running', go_ahead: 'Just start with the first one.' }, /./)
  await me.click('[data-approve-yes]')
  await recorded()
  assert.equal(await openApproval(), undefined)
  await fm.use('voyage_step', { voyage, step: 's1', state: 'running' })
  const planned = await fm.use('voyage_plan', { voyage, steps: [{ id: 's1', title: 'Choose how reminders arrive', outcome: 'One way is chosen.', role: 'first-mate' }, { id: 's3', title: 'Write the message', outcome: 'You can read it.', role: 'first-mate' }] })
  assert.deepEqual(planned.steps.map(s => [s.id, s.status]), [['s1', 'running'], ['s3', 'waiting']])
  assert.match(planned.approval, /asked to approve/)
  await me.says('Write the message', 2000)
  // Only what is new waits. The step already approved carries on, and its question comes once.
  await me.says('Approve these changes?'); await me.says('None of this has started.')
  await fm.refused('voyage_step', { voyage, step: 's3', state: 'running' }, /hasn’t approved/)
  await fm.use('voyage_step', { voyage, step: 's1', state: 'running' })
  const asks = async () => (await approvals()).filter(x => x.body.status === 'requested' && !x.supersedes).length, was = await asks()
  await me.until(`document.querySelector('[data-approve-yes]')?.getClientRects().length`, 'Approve')
  await me.shot('1b-approve-changes')
  await me.click('[data-approve-yes]')
  await recorded()
  assert.equal((await approvals()).at(-1).caller, 'person:owner'); await me.click('[data-voyage-views] [data-view=overview]')
  // The same plan again asks nothing.
  await fm.use('voyage_plan', { voyage, steps: planned.steps.map(({ status: _, ...x }) => x) })
  assert.deepEqual([await asks(), await openApproval()], [was, undefined])

  // The quiz: asked by First mate as decisions that wait on the owner, answered by the owner's own presses, read back by First mate.
  await fm.refused('quiz_answers', { voyage }, /asked nothing/)
  const questions = [{ question: 'Who should get a reminder?', why: 'It sets how many are sent.', recommended: 'Everyone with a class', reason: 'Nobody has to remember to ask.', choices: [{ choice: 'Everyone with a class' }, { choice: 'Only people who ask' }] },
    { question: 'How should it arrive?', choices: [{ choice: 'On the lock screen' }, { choice: 'By email' }] },
    { question: 'When should it go out?', choices: [{ choice: 'The day before', about: 'Most have time to change plans.' }, { choice: 'An hour before', about: 'Harder to forget.' }] }]
  assert.deepEqual((await fm.use('quiz_ask', { voyage, questions })).asked, questions.map(q => q.question))
  assert.deepEqual(await fm.use('quiz_ask', { voyage, questions }), { voyage, asked: [], already_waiting: 3 })
  assert.equal((await fm.use('quiz_answers', { voyage })).done, false)
  // Read as it is, each field starts with what it names.
  const [who, , when] = (await entries(voyage)).filter(x => x.kind === 'decision' && x.body.status === 'requested' && !x.refs?.length)
  assert.deepEqual([who.body.question, who.body.recommendation, when.body.options], ['Who should get a reminder?\nIt sets how many are sent.',
    'Everyone with a class\nNobody has to remember to ask.', ['The day before\nMost have time to change plans.', 'An hour before\nHarder to forget.']])
  assert.deepEqual((await fm.use('voyage_read', { voyage })).open_questions.map(q => q.question), questions.map(q => q.question))
  await me.says('Who should get a reminder?', 2000)
  await me.shot('2-asked')
  // By the owner's own presses, in the quiz: two answered and the third skipped, which records nothing.
  assert.equal(await me.evaluate(`document.querySelectorAll('[data-needs] [data-open-sitting]').length`), 0, 'they are one thing to do, not three')
  await me.click('[data-voyage-views] [data-view=questions]')
  const heading = words => me.until(`document.querySelector('#quiz-title')?.textContent === ${JSON.stringify(words)}`, words)
  for (const [i, { question }] of questions.slice(0, 2).entries()) {
    const id = (await entries(voyage)).find(x => x.body.question?.split('\n')[0] === question).id
    await heading(question)
    await me.click('[data-quiz-choice]')
    if (!i) await me.shot('3-quiz')
    await me.click('[data-quiz-answer]')
    for (const end = Date.now() + 10_000; !(await entries(voyage)).some(x => x.supersedes === id);) { assert.ok(Date.now() < end, 'answer recorded: ' + question); await wait(100) }
  }
  await heading(questions[2].question)
  await me.click('[data-quiz-skip]')
  await heading('Your answers')
  assert.ok(!(await entries(voyage)).some(x => x.supersedes === when.id))
  // Then the third after all, with the owner's own words beside the choice.
  await me.click('[data-quiz-group] button')
  await heading(questions[2].question)
  await me.click('[data-quiz-choice]:nth-of-type(2)')
  // On a busy Mac the press lands late, and takes the keyboard back from the box.
  await me.until(`document.querySelectorAll('[data-quiz-choice] input')[1].checked`, 'the choice to be chosen')
  await me.evaluate(`document.querySelector('[data-quiz-form] textarea').focus()`)
  await me.run('type', 'Not at night')
  assert.equal(await me.evaluate(`document.querySelector('[data-quiz-form] textarea').value`), 'Not at night')
  await me.click('[data-quiz-answer]')
  for (const end = Date.now() + 10_000; !(await entries(voyage)).some(x => x.supersedes === when.id);) { assert.ok(Date.now() < end, 'the skipped one answered'); await wait(100) }
  const answers = await fm.use('quiz_answers', { voyage })
  assert.equal(answers.done, true)
  assert.deepEqual(answers.answers.map(a => [a.choice, a.words, a.by]), [['Everyone with a class', undefined, 'person:owner'], ['On the lock screen', undefined, 'person:owner'], ['An hour before', 'Not at night', 'person:owner']])
  assert.deepEqual((await fm.use('voyage_read', { voyage })).decided.filter(d => d.question !== 'Approve this plan?').map(d => d.choice), answers.answers.map(a => a.choice))
  await me.shot('4-answered')

  // A result goes to the owner; a step someone else holds is not First mate's to report.
  await fm.use('voyage_report', { voyage, step: 's1', result: 'Reminders arrive on the lock screen.', checked: ['Both answers agree.'] })
  await fm.use('voyage_handoff', { voyage, next: 'Write the message.' })
  await fm.use('voyage_handoff', { voyage, next: 'Write the message, then send one.' })
  await fm.use('voyage_step', { voyage, step: 's1', state: 'done' })
  await me.evaluate(`document.querySelector('[data-voyage-views] [data-view=plan]').click()`)
  // The note is closed until it is asked for, and named after who wrote it.
  assert.deepEqual(await me.evaluate(`[document.querySelector('[data-handoff]').innerText.trim(), document.querySelector('[data-handoff] details').open]`), ['First mate’s note to the crew', false])
  await me.click('[data-handoff] summary'); await me.says('Write the message, then send one.')
  await me.shot('5-reported')
  const end = await fm.use('voyage_read', { voyage })
  assert.deepEqual(end.work, [{ step: 's1', with: 'first-mate', result: 'Reminders arrive on the lock screen.', accepted: false }])

  await refuses(fm, entries, voyage)
  const all = await entries(voyage)
  // Every act of a tool is First mate's, and only the owner's own answers are the owner's.
  assert.deepEqual(new Set(all.filter(x => x.kind !== 'decision').map(x => x.caller)), new Set(['agent:first-mate@marlotte']))
  assert.deepEqual(new Set(all.filter(x => x.kind === 'decision').map(x => x.body.status + ' ' + x.caller)), new Set(['requested agent:first-mate@marlotte', 'resolved person:owner']))

  // One recorded under the owner's name, with no press in the app, isn't theirs.
  await owner('voyage.record', { voyage, kind: 'acceptance', level: 'recorded', body: { assignment: all.find(x => x.kind === 'assignment').id, accepted_by: 'owner', judgment: 'Accepted.' } }, 2)
  const result = async () => { const { accepted, said_to_be_accepted_by: by, step_reworded_since_accepted: reworded } = (await fm.use('voyage_read', { voyage })).work[0]; return [accepted, by, reworded] }
  assert.deepEqual(await result(), [false, 'someone, under the owner’s name', undefined])
  // Nor is a crew member's word that the owner accepted it anything but that crew member's.
  marlotte('--caller', 'agent:engineer', 'call', 'voyage.record', '--op-version', '2', '--idempotency-key', 'claim-1', '--input',
    JSON.stringify({ voyage, kind: 'acceptance', level: 'recorded', body: { assignment: all.find(x => x.kind === 'assignment').id, accepted_by: 'owner', judgment: 'Fine.' } }))
  const claimed = (await fm.use('voyage_read', { voyage })).work[0]
  assert.deepEqual([claimed.accepted, claimed.said_to_be_accepted_by], [false, 'agent:engineer'])
  // Only the press is.
  await me.click('[data-open-step=s1]')
  await me.click('button[data-sitting-action=accept]')
  await me.until(`document.querySelector('[data-stands]')?.innerText.startsWith('Accepted by you')`, 'the owner’s own accept')
  assert.deepEqual(await result(), [true, undefined, undefined])
  // The step given other words is other work, which waits for the owner and isn't accepted, until they are put back.
  const steps = (await fm.use('voyage_read', { voyage })).plan.steps, titled = (title, more) => ({ voyage, steps: steps.map(({ status: state, ...s }) => ({ ...s, state, ...(s.id === 's1' ? { title, ...more } : {}) })) })
  await fm.refused('voyage_plan', titled('Choose how every reminder arrives'), /hasn’t approved “Choose how every reminder arrives” as it is worded now/)
  assert.deepEqual(await result(), [true, undefined, undefined])
  await fm.use('voyage_plan', titled('Choose how every reminder arrives', { state: 'waiting' }))
  assert.deepEqual(await result(), [false, undefined, true])
  // Put back, the words are the ones the owner approved, so it can be marked done without asking again.
  await fm.use('voyage_plan', titled(steps.find(s => s.id === 's1').title, { state: 'waiting' }))
  await fm.use('voyage_step', { voyage, step: 's1', state: 'done' })
  assert.deepEqual(await result(), [true, undefined, undefined])
  // Reported again after it was accepted, the step has newer work, and only that counts.
  await fm.use('voyage_report', { voyage, step: 's1', result: 'Reminders arrive on the lock screen, an hour before.' })
  assert.deepEqual((await fm.use('voyage_read', { voyage })).work.map(w => [w.given_out_again_since, w.accepted]), [[true, false], [undefined, false]])
  await me.evaluate(`document.querySelector('[data-voyage-views] [data-view=overview]').click()`)

  // Pages: First mate's own, the owner's edit in between, and neither lost.
  assert.deepEqual(await fm.use('pages', {}), { pages: [] })
  const { page } = await fm.use('page_make', { title: 'Reminder wording', paragraphs: ['## Draft', 'Your class is tomorrow.'] })
  const first = await fm.use('page_read', { page })
  assert.deepEqual([first.saved_by, first.revision, first.paragraphs.map(p => p.text)], ['agent:first-mate@marlotte', 1, ['## Draft', 'Your class is tomorrow.']])
  const theirs = first.paragraphs.map((p, i) => i ? { ...p, text: 'See you tomorrow.' } : p)
  await owner('pages.save', { ship: 'marlotte', change: { kind: 'edit', page, base: 1, title: 'Wording', paragraphs: theirs } })
  const stale = await fm.use('page_save', { page, revision: 1, paragraphs: [...first.paragraphs, { text: '- Bring a mat' }] })
  assert.deepEqual([stale.saved, stale.now.revision, stale.now.saved_by, stale.now.title, stale.now.paragraphs[1].text], [false, 2, 'person:owner', 'Wording', 'See you tomorrow.'])
  assert.equal((await fm.use('pages', {})).pages[0].revision, 2)
  assert.deepEqual(await fm.use('page_save', { page, revision: 2, paragraphs: [...stale.now.paragraphs, { text: '- Bring a mat' }] }), { page, saved: true, revision: 3 })
  const merged = await fm.use('page_read', { page })
  assert.deepEqual([merged.title, merged.saved_by, merged.paragraphs.map(p => p.text)], ['Wording', 'agent:first-mate@marlotte', ['## Draft', 'See you tomorrow.', '- Bring a mat']])
  assert.equal((await fm.use('page_read', { page, revision: 1 })).title, 'Reminder wording')
  await fm.refused('page_read', { page: 'pg_nowhere' }, /./)

  // The plan and its Page lead to each other, by the plan's own record, whatever the plan becomes.
  await fm.refused('voyage_plan', { voyage }, /steps, page or both/)
  await fm.refused('voyage_plan', { voyage, page: 'pg_nowhere' }, /./)
  const before = (await fm.use('voyage_read', { voyage })).plan
  assert.equal(before.page, undefined)
  const linked = await fm.use('voyage_plan', { voyage, page })
  assert.deepEqual([linked.page, linked.steps], [page, before.steps])
  await fm.use('voyage_step', { voyage, step: 's3', state: 'running' })
  await fm.use('voyage_plan', { voyage, steps: [...before.steps.map(({ status: _, ...s }) => s), { title: 'Tell the teachers', outcome: 'Each has a note.', role: 'first-mate' }] })
  assert.equal((await fm.use('voyage_read', { voyage })).plan.page, page)
  assert.deepEqual((await entries(voyage)).findLast(x => x.kind === 'plan').refs, [{ kind: 'url', id: 'marlotte:page/' + page }])
  await me.click('[data-voyage-views] [data-view=plan]'); await me.until(`document.querySelector('.journey [data-in-app="marlotte:page/${page}"]')`, 'the plan’s link')
  await me.shot('6-plan-with-page')
  // The new step waits, and the rest of the plan goes on.
  await fm.refused('voyage_step', { voyage, step: 's4', state: 'running' }, /hasn’t approved/)
  await me.click(`.journey [data-in-app="marlotte:page/${page}"]`)
  await me.until(`document.querySelector('.pages [aria-label="Page title"]')?.value === 'Wording'`, 'the plan’s Page')
  await wait(300)
  assert.equal(await me.evaluate(`document.querySelector('.pages [data-back]').innerText.trim()`), 'Remind students before class')
  assert.equal(await me.evaluate(`document.querySelectorAll('.pages [data-plan-of] button').length`), 0) // the way back is already that
  await me.click('.pages [data-back]')
  await me.says('Choose how reminders arrive')
  // From the list, the Page names the Voyage.
  await me.click('[data-ship-pages]')
  await me.click(`.pages [data-page="${page}"]`)
  await me.until(`document.querySelector('.pages [data-plan-of] button')?.innerText === 'Plan for Remind students before class'`, 'the way to its Voyage')
  await wait(300)
  await me.shot('7-page-of-plan')
  // Another Page takes its place while it is open, and the way to the Voyage goes with it.
  const { page: other } = await fm.use('page_make', { title: 'A second plan', paragraphs: ['Later.'] })
  await fm.use('voyage_plan', { voyage, page: other })
  await me.until(`!document.querySelector('.pages [data-plan-of] button')`, 'the old Page to let go')
  await fm.use('voyage_plan', { voyage, page })
  await me.click('.pages [data-plan-of] button')
  await me.says('Choose how reminders arrive')
  await fm.refused('page_save', { page, revision: '3', paragraphs: [] }, /revision must be integer/)

  // Reports: this Ship's and those that name none, answered in one thread the app reads.
  const about = id => [{ kind: 'note', id: 'n' }, { kind: 'screen', id: 'Home' }, { kind: 'ship', id }]
  await owner('reports.create', { note: 'The rail is too wide.\nOn my small screen.', attached: about('marlotte'), screenshot: { media_type: 'image/png', data: png(40, 30).toString('base64') }, wire_events: '{"event":"THE-APP-LOG"}\n' })
  await owner('reports.create', { note: 'Another Ship’s', attached: about('elsewhere') })
  await owner('reports.create', { note: 'From a terminal' })
  const listed = await fm.use('reports', {})
  assert.deepEqual(listed.reports.map(x => [x.report, x.first_line, x.from]), [[3, 'From a terminal', 'person:owner'], [1, 'The rail is too wide.', 'person:owner']])
  const one = await fm.use('report_read', { report: 1 })
  assert.deepEqual([one.note, one.replied, one.files], ['The rail is too wide.\nOn my small screen.', [], [{ kind: 'screenshot', shown: 'It comes after this.' }, { kind: 'wire_events', text: '{"event":"THE-APP-LOG"}\n' }]])
  assert.ok(!JSON.stringify(one).includes(home))
  const { content } = (await fm.rpc('tools/call', { name: 'report_read', arguments: { report: 1 } })).result
  assert.deepEqual(content.slice(1).map(c => [c.type, c.mimeType, Buffer.from(c.data, 'base64').subarray(1, 4).toString()]), [['image', 'image/png', 'PNG']])
  await fm.refused('report_read', { report: 2 }, /./)
  await fm.refused('report_reply', { report: 2, reply: 'Mine?' }, /./)
  await fm.use('report_reply', { report: 1, reply: 'Seen. Looking now.' })
  await fm.use('report_reply', { report: 3, reply: 'Which terminal?' })
  await fm.use('report_reply', { report: 1, reply: 'It is narrower in the next build.' })
  assert.deepEqual((await fm.use('report_read', { report: 1 })).replied.map(x => x.reply), ['Seen. Looking now.', 'It is narrower in the next build.'])
  const { threads } = await owner('threads.list', { scope: { ship: 'marlotte' } }), ours = threads.filter(t => t.subject === 'Notes and issues')
  assert.equal(ours.length, 1)
  assert.deepEqual((await owner('threads.read', { thread: ours[0].thread })).messages.map(m => [m.from === 'owner', m.body]),
    [[false, 'Report 1: Seen. Looking now.'], [false, 'Report 3: Which terminal?'], [false, 'Report 1: It is narrower in the next build.']])

  if (places) {
    const at = async page => { const { arrangement: a } = await fm.use('page_read', { page }); return [a.place.kind, a.place.id, a.archived] }
    const { page: plan, arrangement } = await fm.use('page_make', { title: 'Plan in full', paragraphs: ['One'], place: { kind: 'voyage', id: voyage } })
    assert.deepEqual([arrangement.place, arrangement.by], [{ kind: 'voyage', id: voyage }, 'agent:first-mate@marlotte'])
    assert.deepEqual((await fm.use('pages', { place: { kind: 'voyage', id: voyage } })).pages.map(p => p.title), ['Plan in full'])
    const lost = await fm.use('page_make', { title: 'Astray', paragraphs: [], place: { kind: 'voyage', id: 'nowhere' } })
    assert.match(lost.not_placed, /was made and belongs to the Ship/)
    assert.deepEqual(await at(lost.page), ['ship', undefined, false])
    await fm.use('page_move', { page: plan, place: { kind: 'mission', id: 'studio-calendar' } })
    await fm.use('page_move', { page: plan, archive: true })
    assert.deepEqual(await at(plan), ['mission', 'studio-calendar', true])
    assert.equal((await fm.use('pages', {})).pages.some(p => p.page === plan), false)
    assert.deepEqual((await fm.use('pages', { archived: 'only' })).pages.map(p => p.page), [plan])
    await fm.use('page_move', { page: plan, archive: false })
    assert.deepEqual(await at(plan), ['mission', 'studio-calendar', false])
    await fm.refused('page_move', { page: plan }, /either place or archive/)
    await fm.refused('page_move', { page: plan, place: { kind: 'ship' }, archive: true }, /either place or archive/)
    await fm.refused('page_move', { page: plan, place: { kind: 'voyage' } }, /which voyage/)

    // Open notes first. Replying alone leaves a note open.
    assert.deepEqual((await fm.use('reports', {})).reports.map(x => [x.report, x.state]), [[3, 'open'], [1, 'open']])
    assert.equal((await fm.use('report_reply', { report: 3, reply: 'Done.', resolve: true })).state, 'resolved')
    assert.deepEqual((await fm.use('reports', {})).reports.map(x => [x.report, x.state]), [[1, 'open'], [3, 'resolved']])
    assert.deepEqual((await fm.use('reports', { resolved: true })).reports.map(x => x.report), [3])
    const done = await fm.use('report_read', { report: 3 })
    assert.deepEqual([done.state, done.state_by, done.replied.at(-1).reply], ['resolved', 'agent:first-mate@marlotte', 'Done.'])
    await fm.refused('report_reply', { report: 2, reply: 'Mine?', resolve: true }, /./)
  } else await fm.refused('page_move', { page, archive: true }, /can’t do that yet/)

  // Two changes at once: neither is lost.
  await fm.together(['voyage_step', { voyage, step: 's3', state: 'running' }], ['voyage_brief', { voyage, title: 'Class reminders' }])
  const both = await fm.use('voyage_read', { voyage })
  assert.deepEqual([both.title, both.plan.steps[1].status], ['Class reminders', 'running'])

  assert.equal((await fm.use('quiz_answers', { voyage })).done, true)
  await fm.refused('voyage_step', { voyage, step: 's1', state: 'held' }, /why it is on hold/)
  await fm.refused('voyage_report', { voyage, step: 's1', result: 'It works. '.repeat(70) }, /two or three short sentences/)
  await fm.use('voyage_step', { voyage, step: 's1', state: 'held', why: 'Reminders go by email / now: “100%” sure' })
  const holds = async () => (await fm.use('voyage_read', { voyage })).plan.steps.map(s => s.why)
  assert.deepEqual((await holds()).filter(Boolean), ['Reminders go by email / now: “100%” sure'])
  // Another step's change keeps the reason, and it goes when the step does.
  await fm.use('voyage_step', { voyage, step: 's3', state: 'done' })
  assert.equal((await holds()).filter(Boolean).length, 1)
  await fm.use('voyage_step', { voyage, step: 's1', state: 'running' })
  assert.equal((await holds()).filter(Boolean).length, 0)
  assert.equal((await entries(voyage)).at(-1).caller, 'agent:first-mate@marlotte')

  // Marlotte gives a crew member's step to them, so First mate can't mark it started. What nobody gave out can't be reported
  // as a step's result, and whoever tries is told so in words, never by the name of a right.
  const { voyage: tides } = await fm.use('voyage_create', { title: 'Tide reminders', brief: 'You never miss the tide.', steps: [{ title: 'Send the reminder', outcome: 'It arrives.', role: 'engineer' }] })
  await fm.refused('voyage_step', { voyage: tides, step: 's1', state: 'queued' }, /Marlotte gives “Send the reminder” to engineer by itself/)
  const seat = marlotte('crew', 'claim', '--ship', 'marlotte', '--role', 'engineer', '--provider', 'claude', '--harness', 'claude-code', '--label', 'Stand-in')
  await owner('crew.bind', { claim: seat.claim, code: seat.code })
  const engineer = session(me, path.join(home, 'bindings', seat.claim + '.token')), had = (await entries(voyage)).length
  await engineer.refused('voyage_report', { voyage, step: 's3', result: 'It reads well.' }, /^(?!.*(assignments|manage|capabilit|Never))Nobody gave you “Write the message”.*First mate/s)
  assert.equal((await entries(voyage)).length, had)
  // Not accepted, so there is nothing to bring into the project.
  await fm.refused('work_ready', { voyage: tides, step: 's1' }, /hasn’t (read that step|accepted this result)/)
  function entries(voyage) {
    const said = require('node:child_process').execFileSync(journal.cli, ['--json', '--caller', 'app:observer', 'call', 'voyage.entries', '--op-version', '2', '--input', JSON.stringify({ voyage })], { env, encoding: 'utf8' })
    return JSON.parse(said).result.entries
  }
})
