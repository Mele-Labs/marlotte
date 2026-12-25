'use strict'
// Run by scripts/check-tools: CLI FLEETD BASE [OLDER].
// The lines under a plan's steps, written by First mate's own tools into a real Engine: that it takes them, that a
// change to one is put to the owner again, and that a plan with lines still takes a hold. OLDER is the desktop folder of
// an app from before the lines, whose tools then change the same plan.
const test = require('node:test'), assert = require('node:assert/strict')
const fs = require('node:fs'), { join } = require('node:path')
const { spawn, execFileSync } = require('node:child_process'), { createHash, randomUUID } = require('node:crypto')
if (!process.argv[2]) return test('plan lines against the Engine', { skip: 'not run: needs the Engine that scripts/check-tools builds' })
const [cli, fleetd, base, older] = process.argv.slice(2)
const home = join(base, 'lines'), host = join(base, 'lines-host'), env = { HOME: base, PATH: '/usr/bin:/bin', MARLOTTE_FLEET_HOME: home }
const wait = ms => new Promise(go => setTimeout(go, ms))
const lines = require('../plan-lines.cjs')
const LATE = { step: 's2', what: 'It fails halfway', then: 'Those already sent stay sent.' }, NO = { step: 's1', what: 'Send “it” by post / fax', then: 'Email only for now: 100 % é 日本.' }
const SLOW = { ...LATE, what: 'It is slow' }
const STEPS = [{ id: 's1', title: 'Write it', outcome: 'You can read it.', role: 'first-mate' }, { id: 's2', title: 'Send it', outcome: 'It arrives.', role: 'first-mate', needs: ['s1'] }]
const run = (...args) => JSON.parse(execFileSync(cli, ['--json', ...args], { env, encoding: 'utf8', maxBuffer: 16e6 })).result
const journal = voyage => run('call', 'voyage.entries', '--op-version', '2', '--input', JSON.stringify({ voyage, limit: 500 })).entries
const plan = voyage => journal(voyage).filter(x => x.kind === 'plan').at(-1)
const kept = voyage => lines.all(plan(voyage)).map(l => [l.list, l.step, l.what, l.then]), as = (list, l) => [list, l.step, l.what, l.then]
let engine
const stops = [], sessions = []

async function owner(op, input) {
  const data = JSON.stringify({ op, v: 1, input, idempotency_key: randomUUID() })
  const reply = await new Promise((resolve, reject) => require('node:http').request({ socketPath: join(home, 'fleet.sock'), path: '/v1/call', method: 'POST',
    headers: { 'content-type': 'application/json', 'content-length': Buffer.byteLength(data), 'marlotte-owner': fs.readFileSync(join(home, 'private', 'owner.token'), 'utf8').trim() } }, async res => {
    const parts = []; for await (const part of res) parts.push(part); resolve(JSON.parse(Buffer.concat(parts)))
  }).on('error', reject).end(data))
  assert.ok(reply.ok, JSON.stringify(reply.error))
}
async function session(tools, at, claim) {
  const own = tools.session(at, join(home, 'bindings', claim + '.token')); sessions.push(own)
  let last = 0
  const rpc = (method, params) => own.answer({ jsonrpc: '2.0', id: ++last, method, params })
  const call = async (name, input) => { const { result, error } = await rpc('tools/call', { name, arguments: input }); return error ? { failed: true, text: error.message } : { failed: !!result.isError, text: result.content[0].text } }
  await rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '1' } })
  return { rpc,
    async use(name, input) { const r = await call(name, input); assert.equal(r.failed, false, name + ': ' + r.text); return JSON.parse(r.text) },
    async refused(name, input, said) { const r = await call(name, input); assert.equal(r.failed, true, name + ' went through: ' + r.text); assert.match(r.text, said) } }
}
// The owner's side: the quiz over the journal, and their own press on the plan in front of them.
function app() {
  const binding = { cli, cliHash: createHash('sha256').update(fs.readFileSync(cli)).digest('hex'), home, state: host }, shown = new Map()
  const look = voyage => { const all = journal(voyage), p = plan(voyage); shown.set(voyage, { all, view: { state: 'ready', voyage: { slug: voyage, title: voyage, status: 'open', through: all.length }, steps: p?.body.steps ?? [], revision: p?.body.revision, earlier: [], decisions: [], decided: [] } }) }
  const sitting = require('../sitting.cjs').open(binding, { read: async voyage => ({ all: journal(voyage), partial: false }), changed() {} })
  const quiz = require('../quiz.cjs').open({ sitting, now: v => shown.get(v), voyages: () => [...shown.keys()], changed() {} })
  require('./fixtures/quiz-journal.cjs').conversation(quiz)
  const approval = voyage => { look(voyage); return quiz.view(voyage)?.approval }
  // Accept on the newest result of a step, as its page has it.
  async function accept(voyage, step, more) {
    look(voyage); const { all, view } = shown.get(voyage), work = all.findLast(x => x.kind === 'assignment' && x.body.step === step), back = all.findLast(x => x.kind === 'handback' && x.body.assignment === work.id)
    sitting.act({ action: 'accept', target: work.id, judgment: 'Accepted.', handback: back.id }, { ...view, steps: view.steps.map(s => s.id === step ? { ...s, assignment: { entry: work.id, handback: { entry: back.id }, ...more } } : s) }); await sitting.idle(); look(voyage); return sitting.view(shown.get(voyage).view)[work.id]?.state
  }
  return { approval, accept, async approve(voyage) { const { open } = approval(voyage); assert.ok(open); quiz.act({ action: 'approve', question: open }, voyage); await sitting.idle(); look(voyage); quiz.follow(); await wait(5); assert.equal(approval(voyage).open, undefined) } }
}

async function handedBack({ fm, me, voyage, write }) {
  const v = await voyage(), back = async () => (await fm.use('voyage_read', { voyage: v })).plan.steps
  await write(v, { wrong: [LATE], wont: [NO] }); await me.approve(v)
  await fm.use('voyage_step', { voyage: v, step: 's1', state: 'running' }); await fm.use('voyage_step', { voyage: v, step: 's2', state: 'held', why: 'It waits for a key.' })
  const refs = plan(v).refs, same = await fm.use('voyage_plan', { voyage: v, steps: await back() })
  assert.deepEqual([same.approval, same.stopped, plan(v).refs, plan(v).body.steps.map(s => s.status)], [undefined, undefined, refs, ['running', 'held']])
  const turned = await fm.use('voyage_plan', { voyage: v, wrong: [SLOW, LATE] }); assert.match(turned.approval, /asked to approve/); await me.approve(v)
  assert.equal((await fm.use('voyage_plan', { voyage: v, wrong: [LATE, SLOW] })).approval, undefined, 'another order asks nothing')
  await fm.use('voyage_plan', { voyage: v, wrong: [LATE] }); await me.approve(v)
  const [one, two] = await back(), said = await fm.use('voyage_plan', { voyage: v, steps: [one, { ...two, wrong: [{ what: LATE.what, then: 'Nothing is kept.' }] }] })
  assert.match(said.approval, /asked to approve/); assert.deepEqual(kept(v), [as('wont', NO), as('wrong', { ...LATE, then: 'Nothing is kept.' })])
  const count = journal(v).length
  await fm.refused('voyage_plan', { voyage: v, steps: await back(), wrong: [LATE] }, /has other lines under wrong.*Nothing was recorded/)
  assert.equal(journal(v).length, count)
  // Work under way whose title changes stops, as it does without its status.
  const [a, b] = await back(), stopped = await fm.use('voyage_plan', { voyage: v, steps: [{ ...a, title: 'Write it anew' }, b] })
  assert.deepEqual([stopped.stopped, plan(v).body.steps.map(s => s.status), kept(v).length], [['Write it anew'], ['waiting', 'held'], 2])
}

// A result whose step has changed since, accepted from a page drawn before that.
async function tooLate({ fm, me, voyage, write }) {
  const v = await voyage(); await write(v, { wrong: [LATE] }); await me.approve(v)
  for (const [step, state] of [['s1', 'done'], ['s2', 'running']]) await fm.use('voyage_step', { voyage: v, step, state })
  await fm.use('voyage_report', { voyage: v, step: 's2', result: 'It arrived.' }); await fm.use('voyage_plan', { voyage: v, wrong: [] })
  const all = journal(v).length; assert.equal(await me.accept(v, 's2'), 'stale'); assert.equal(journal(v).length, all)
}
async function putBack({ fm, me, voyage, write }) {
  const v = await voyage(); await write(v, { wrong: [LATE] }); await me.approve(v)
  await fm.use('voyage_step', { voyage: v, step: 's1', state: 'done' }); await fm.use('voyage_step', { voyage: v, step: 's2', state: 'running' }); await fm.use('voyage_report', { voyage: v, step: 's2', result: 'It arrived.' }); await me.accept(v, 's2'); await fm.use('voyage_step', { voyage: v, step: 's2', state: 'done' })
  const read = () => require('../acceptance.cjs').open(journal(v), require('../presses.cjs').book(host)).step(plan(v).body.steps[1]), was = plan(v).body.steps; assert.equal(read(), true)
  const changed = await fm.use('voyage_plan', { voyage: v, wrong: [{ ...LATE, then: 'Nothing is kept.' }] }); assert.deepEqual([changed.accepted_before, plan(v).body.steps[1].status, read()], [['Send it'], 'waiting', false])
  // Its result isn't theirs to accept then.
  await assert.rejects(me.accept(v, 's2', { redo: 'plan' }), { message: 'again' })
  const count = journal(v).filter(x => x.kind === 'plan').length, put = await fm.use('voyage_plan', { voyage: v, wrong: [LATE] })
  assert.deepEqual([put.accepted_again, put.stopped, plan(v).body.steps, read(), journal(v).filter(x => x.kind === 'plan').length], [['Send it'], undefined, was, true, count + 1])
  // Again, with the steps given too, and nobody says that it started without them.
  await fm.use('voyage_plan', { voyage: v, wrong: [{ ...LATE, then: 'Nothing is kept.' }] }); assert.deepEqual((await fm.use('voyage_plan', { voyage: v, steps: STEPS, wrong: [LATE] })).accepted_again, ['Send it']); assert.equal(me.approval(v).begun, undefined)
}

// An accepted step, and one whose result waits, given to someone else and then back.
async function renamed({ fm, me, voyage, write }) {
  const open = v => require('../acceptance.cjs').open(journal(v), require('../presses.cjs').book(host)), now = v => plan(v).body.steps[1], theirs = [STEPS[0], { ...STEPS[1], role: 'engineer' }]
  const reported = async () => { const v = await voyage(); await write(v); await me.approve(v); for (const [step, state] of [['s1', 'done'], ['s2', 'running']]) await fm.use('voyage_step', { voyage: v, step, state }); await fm.use('voyage_report', { voyage: v, step: 's2', result: 'It arrived.' }); return v }
  const a = await reported(); await me.accept(a, 's2'); await fm.use('voyage_step', { voyage: a, step: 's2', state: 'done' }); assert.equal(open(a).step(now(a)), true)
  await write(a, { steps: theirs }); assert.deepEqual([now(a).status, open(a).step(now(a))], ['waiting', false])
  assert.deepEqual([(await write(a)).accepted_again, now(a).status, open(a).step(now(a))], [['Send it'], 'done', true])
  const b = await reported(); await write(b, { steps: theirs }); assert.deepEqual([now(b).status, open(b).waiting()], ['waiting', []])
  assert.deepEqual([(await write(b)).result_waits, open(b).waiting().map(w => w.title)], [['Send it'], ['Send it']])
  // Started in the same call, it is refused, and nobody is told that the owner is asked.
  const c = await voyage(); await write(c); await me.approve(c); await fm.use('voyage_step', { voyage: c, step: 's1', state: 'running' }); const count = journal(c).length
  await fm.refused('voyage_plan', { voyage: c, steps: [{ ...STEPS[0], role: 'engineer', state: 'running' }, STEPS[1]] }, /Record it with voyage_plan first, as a step that waits/)
  assert.deepEqual([journal(c).length, me.approval(c).open], [count, undefined])
}
// A plan from before steps named anybody: naming someone on a step they accepted keeps that.
async function firstNamed({ fm, me, voyage, write }) {
  const v = await voyage(); await write(v); const { id, body } = plan(v)
  run('--caller', 'agent:first-mate', 'call', 'voyage.record', '--op-version', '2', '--idempotency-key', randomUUID(), '--input', JSON.stringify({ voyage: v, kind: 'plan', level: 'recorded', supersedes: id, body: { ...body, revision: body.revision + 1, steps: body.steps.map(({ role, ...s }) => s) } }))
  assert.equal(plan(v).body.steps[1].role, undefined); await me.approve(v)
  for (const [step, state] of [['s1', 'done'], ['s2', 'running']]) await fm.use('voyage_step', { voyage: v, step, state })
  await fm.use('voyage_report', { voyage: v, step: 's2', result: 'It arrived.' }); await me.accept(v, 's2'); await fm.use('voyage_step', { voyage: v, step: 's2', state: 'done' })
  await write(v, { steps: [STEPS[0], { ...STEPS[1], role: 'engineer' }] })
  const s = plan(v).body.steps[1]; assert.deepEqual([s.role, s.status, require('../acceptance.cjs').open(journal(v), require('../presses.cjs').book(host)).step(s)], ['engineer', 'done', true])
}

async function misread({ fm, voyage }) {
  const v = await voyage(), ask = (...choices) => ({ voyage: v, questions: [{ question: 'Who may open it?', choices }] })
  await fm.refused('quiz_ask', ask({ choice: 'You' }, { choice: 'The crew' }, { choice: 'All of the above' }), /own words, or ask each part.*Nothing was asked/)
  await fm.refused('quiz_ask', ask({ choice: 'You' }, { choice: 'The crew', about: 'x'.repeat(90) }), /says far more than the others.*Nothing was asked/)
  assert.ok(!journal(v).some(x => x.kind === 'decision')); await fm.use('quiz_ask', ask({ choice: 'You' }, { choice: 'You and the crew' }))
}

test('plan lines against the Engine', { timeout: 300_000 }, async t => {
  t.after(async () => { for (const stop of stops) stop(); await Promise.all(sessions.map(s => s.close())); engine?.kill('SIGKILL') })
  for (const d of [home, host]) fs.mkdirSync(d, { mode: 0o700 })
  engine = spawn(fleetd, { env, stdio: 'ignore' })
  for (let n = 0; !fs.existsSync(join(home, 'private', 'owner.token')); n++) { assert.ok(n < 300 && engine.exitCode === null, 'the Engine did not start'); await wait(100) }
  await wait(500)
  const tools = require('../tools-main.cjs'), at = { cli, home, crew: { hostDir: host } }, claims = {}
  stops.push(tools.serve(at, { refresh: async () => {} }))
  for (const [role, title] of [['first-mate', 'First mate'], ['engineer', 'Engineer']]) {
    await owner('crew.register', { scope: { ship: 'marlotte' }, role, title })
    const { claim, code } = run('crew', 'claim', '--ship', 'marlotte', '--role', role, '--provider', 'claude', '--harness', 'claude-code', '--label', 'Stand-in')
    await owner('crew.bind', { claim, code }); claims[role] = claim
  }
  const fm = await session(tools, at, claims['first-mate']), eng = await session(tools, at, claims.engineer), me = app()
  let n = 0
  const voyage = async () => (await fm.use('voyage_create', { title: 'Route ' + ++n, brief: 'One route.' })).voyage
  const write = (v, more) => fm.use('voyage_plan', { voyage: v, steps: STEPS, ...more })

  await t.test('the Engine keeps the lines, and the crew read them with their step', async () => {
    const v = await voyage(); await write(v, { wrong: [LATE], wont: [NO], situations: [{ what: 'It fails', ended: 'step', step: 's2' }, { what: 'Post', ended: 'wont' }] })
    assert.deepEqual(kept(v), [as('wrong', LATE), as('wont', NO)])
    const { plan: p } = await eng.use('voyage_read', { voyage: v })
    assert.deepEqual(p.steps.map(s => [s.wrong, s.wont]), [[undefined, [{ what: NO.what, then: NO.then }]], [[{ what: LATE.what, then: LATE.then }], undefined]])
  })
  await t.test('whoever the Engine refuses a Page is told whom to ask, and First mate opens it', async () => {
    const { page } = await fm.use('page_make', { title: 'Why', paragraphs: ['So.'] }); await fm.use('page_read', { page })
    for (const [tool, input] of [['pages', {}], ['page_read', { page }], ['page_read', { page, revision: 1 }], ['page_save', { page, revision: 1, title: 'Mine', paragraphs: [{ text: 'x' }] }]]) await eng.refused(tool, input, /Only First mate can open.*put the step on hold with voyage_step/)
    await fm.refused('page_read', { page: 'pg_nowhere' }, /unavailable/); assert.match((await eng.use('playbook', { name: 'plan a big goal' })).text, /Keep the lines under the steps few/)
  })
  await t.test('a plan with nothing to say is the same call as before, and keeps nothing more', async () => {
    const v = await voyage(); await write(v)
    assert.equal(plan(v).refs?.length ?? 0, 0); assert.ok(!JSON.stringify((await eng.use('voyage_read', { voyage: v })).plan).includes('lines'))
  })
  await t.test('what isn’t settled is refused, and nothing is recorded', async () => {
    const v = await voyage(), count = journal(v).length, no = (more, said) => fm.refused('voyage_plan', { voyage: v, steps: STEPS, ...more }, said)
    await no({ situations: [{ what: 'It fails' }] }, /needs ended/)
    await no({ situations: [{ what: 'It fails', ended: 'step', step: 's9' }] }, /isn’t a step of this plan/)
    await no({ situations: [{ what: 'It fails', ended: 'question' }] }, /you asked none/)
    await no({ wrong: [{ ...LATE, step: 's9' }] }, /isn’t a step of this plan/)
    await no({ wont: [1, 2, 3, 4].map(i => ({ ...NO, what: 'No ' + i })) }, /must hold 0 to 3/)
    await no({ steps: [{ ...STEPS[0], outcome: 'x'.repeat(3200) }] }, /bytes too long/)
    assert.equal(journal(v).length, count)
  })
  await t.test('one changed line is put to the owner again, and only its step waits', async () => {
    const v = await voyage(); await write(v, { wrong: [LATE], wont: [NO] }); await me.approve(v)
    await fm.use('voyage_step', { voyage: v, step: 's1', state: 'running' })
    // Marking a step, and the same plan again with the lists left out, ask nothing.
    assert.equal((await write(v)).approval, undefined); assert.deepEqual(kept(v), [as('wrong', LATE), as('wont', NO)])
    const said = await fm.use('voyage_plan', { voyage: v, wrong: [{ ...LATE, then: 'Nothing is kept.' }] })
    assert.match(said.approval, /asked to approve/); assert.equal(said.stopped, undefined)
    assert.deepEqual(plan(v).body.steps.map(s => s.status), ['running', 'waiting'])
    assert.ok(me.approval(v).open); assert.equal(me.approval(v).from[1].lines[0].then, LATE.then)
    await fm.use('voyage_step', { voyage: v, step: 's1', state: 'done' })
    await fm.refused('voyage_step', { voyage: v, step: 's2', state: 'running' }, /hasn’t approved/)
    await me.approve(v); await fm.use('voyage_step', { voyage: v, step: 's2', state: 'running' })
    // Of a step that had started, it stops the work.
    const stopped = await fm.use('voyage_plan', { voyage: v, wrong: [] })
    assert.deepEqual([stopped.stopped, plan(v).body.steps[1].status, kept(v)], [['Send it'], 'waiting', [as('wont', NO)]])
  })
  await t.test('an accepted step that is changed and put back is done again in that same entry', () => putBack({ fm, me, voyage, write }))
  await t.test('a step given to someone else and back keeps the owner’s yes, or its result', () => renamed({ fm, me, voyage, write }))
  await t.test('naming someone on a step accepted without a name keeps the yes', () => firstNamed({ fm, me, voyage, write }))
  await t.test('an accept of a result whose step changed first records nothing', () => tooLate({ fm, me, voyage, write }))
  await t.test('the steps voyage_read gives can be handed back, with one line or one title changed', () => handedBack({ fm, me, voyage, write }))
  await t.test('a line goes with its step or its list, and First mate is told', async () => {
    const v = await voyage(); await write(v, { wrong: [LATE], wont: [NO] })
    const said = await write(v, { steps: [STEPS[0]] })
    assert.deepEqual([said.lines_dropped.map(l => l.what), kept(v)], [[LATE.what], [as('wont', NO)]])
    const other = await fm.use('voyage_plan', { voyage: v, wont: [{ ...NO, what: 'Texts' }] }); assert.deepEqual(other.lines_dropped, [{ list: 'wont', ...NO }])
    // As it was given, a line can go back into its own list and no other.
    await fm.refused('voyage_plan', { voyage: v, wrong: other.lines_dropped }, /list/); await fm.use('voyage_plan', { voyage: v, wont: other.lines_dropped }); assert.deepEqual(kept(v), [as('wont', NO)])
  })
  await t.test('a plan as long as voyage_plan takes can still be put on hold with the longest reason', async () => {
    const v = await voyage()
    let long = 3000
    for (; ; long -= 20) { try { await write(v, { steps: [{ ...STEPS[0], outcome: 'x'.repeat(long) }, STEPS[1]], wrong: [LATE], wont: [NO] }); break } catch (error) { assert.match(error.message, /bytes too long/) } }
    await fm.use('voyage_step', { voyage: v, step: 's2', state: 'held', why: 'y'.repeat(800) })
    assert.deepEqual([plan(v).body.steps[1].status, kept(v).length], ['held', 2])
  })
  await t.test('a question put off is refused while the plan waits, until the owner is shown it', async () => {
    const v = await voyage(), note = { voyage: v, next: 'Wait for the answer.', questions: ['Who may open it?'] }
    await write(v); await fm.refused('voyage_handoff', note, /The owner isn’t shown “Who may open it\?”/)
    await eng.use('voyage_handoff', note)
    await fm.use('quiz_ask', { voyage: v, questions: [{ question: 'Who may open it?', choices: [{ choice: 'Only you' }, { choice: 'The crew too' }] }] })
    await fm.use('voyage_handoff', note)
  })
  await t.test('a quiz whose choices could be misread is refused, and nothing is asked', () => misread({ fm, voyage }))
  await t.test('an app from before this keeps the lines, and one left without its step is hidden', { skip: !older && 'no older app was given' }, async () => {
    const then = require(join(older, 'tools-main.cjs')); stops.push(then.serve(at, { refresh: async () => {} }))
    const was = await session(then, at, claims['first-mate']), v = await voyage(); await write(v, { wrong: [LATE], wont: [NO] })
    await was.use('voyage_step', { voyage: v, step: 's1', state: 'held', why: 'It waits.' }); assert.equal(kept(v).length, 2)
    await was.use('voyage_plan', { voyage: v, steps: [{ ...STEPS[0], state: 'waiting' }] }); assert.equal(kept(v).length, 2)
    const { plan: p } = await fm.use('voyage_read', { voyage: v })
    assert.deepEqual([p.lines_without_a_step.map(l => l.what), p.steps[0].wont[0].what, 'wrong' in p.steps[0]], [[LATE.what], NO.what, false])
    assert.deepEqual((await fm.use('voyage_plan', { voyage: v, steps: [STEPS[0]] })).lines_dropped.map(l => l.what), [LATE.what]); assert.equal(kept(v).length, 1)
  })
})
