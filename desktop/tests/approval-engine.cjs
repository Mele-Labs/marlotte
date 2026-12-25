'use strict'
// Run by scripts/check-tools: CLI FLEETD BASE [SEED].
// No step starts unless its exact words are in the plan the owner approved by their own press. First mate's and an
// engineer's sessions call Marlotte's tools against a real Engine, and the owner presses through the app's own code.
const test = require('node:test'), assert = require('node:assert/strict')
const fs = require('node:fs'), { join } = require('node:path')
const { spawn, execFileSync } = require('node:child_process'), { createHash, randomUUID } = require('node:crypto')
if (!process.argv[2]) return test('approval against the Engine', { skip: 'not run: needs the Engine that scripts/check-tools builds' })
const [cli, fleetd, base, seed = String(Date.now())] = process.argv.slice(2)
const home = join(base, 'approval'), host = join(base, 'approval-host'), env = { HOME: base, PATH: '/usr/bin:/bin', MARLOTTE_FLEET_HOME: home }
const wait = ms => new Promise(go => setTimeout(go, ms))
const STARTED = ['queued', 'running', 'done', 'failed']
const words = s => s.title + ' | ' + (s.outcome ?? '') + ' | ' + s.role
let engine, stop
const sessions = []

async function owner(op, input) {
  const data = JSON.stringify({ op, v: 1, input, idempotency_key: randomUUID() })
  const reply = await new Promise((resolve, reject) => require('node:http').request({ socketPath: join(home, 'fleet.sock'), path: '/v1/call', method: 'POST',
    headers: { 'content-type': 'application/json', 'content-length': Buffer.byteLength(data), 'marlotte-owner': fs.readFileSync(join(home, 'private', 'owner.token'), 'utf8').trim() } }, async res => {
    const parts = []; for await (const part of res) parts.push(part); resolve(JSON.parse(Buffer.concat(parts)))
  }).on('error', reject).end(data))
  assert.ok(reply.ok, JSON.stringify(reply.error))
  return reply.result
}
const run = (...args) => JSON.parse(execFileSync(cli, ['--json', ...args], { env, encoding: 'utf8', maxBuffer: 16e6 })).result
const journal = voyage => { const all = []; for (let after; ;) { const r = run('call', 'voyage.entries', '--op-version', '2', '--input', JSON.stringify({ voyage, limit: 500, ...(after === undefined ? {} : { after }) })); all.push(...r.entries); if (r.next_after == null) return all; after = r.next_after } }

function session(tools) {
  sessions.push(tools)
  let last = 0
  const rpc = (method, params) => tools.answer({ jsonrpc: '2.0', id: ++last, method, params })
  const call = async (name, input) => { const { result, error } = await rpc('tools/call', { name, arguments: input }); return error ? { failed: true, text: error.message } : { failed: !!result.isError, text: result.content[0].text } }
  return { rpc, call,
    async use(name, input) { const r = await call(name, input); assert.equal(r.failed, false, name + ': ' + r.text); return JSON.parse(r.text) },
    async refused(name, input, said) { const r = await call(name, input); assert.equal(r.failed, true, name + ' went through: ' + r.text); if (said) assert.match(r.text, said); return r.text } }
}

// The app's half: one Voyage's journal as journal.cjs reads it, with the Sitting and the quiz over it.
for (const d of [home, host]) fs.mkdirSync(d, { mode: 0o700 })
const binding = { cli, cliHash: createHash('sha256').update(fs.readFileSync(cli)).digest('hex'), home, state: host }
const { conversation } = require('./fixtures/quiz-journal.cjs')
const shown = new Map()
const look = voyage => {
  const all = journal(voyage), live = all.filter(x => !all.some(y => y.supersedes === x.id)), plan = live.filter(x => x.kind === 'plan').reduce((a, b) => a && a.body.revision > b.body.revision ? a : b, undefined)
  shown.set(voyage, { all, view: { state: 'ready', voyage: { slug: voyage, title: voyage, status: 'open', through: all.length }, steps: plan?.body.steps ?? [], revision: plan?.body.revision, earlier: [],
    decisions: live.filter(x => x.body.status === 'requested').map(x => ({ entry: x.id, seq: x.seq, question: x.body.question, options: x.body.options ?? [], waiting: x.body.waiting_on })), decided: [] } })
}
const sitting = require('../sitting.cjs').open(binding, { read: async voyage => ({ all: journal(voyage), partial: false }), changed() {} })
const quiz = require('../quiz.cjs').open({ sitting, now: v => shown.get(v), voyages: () => [...shown.keys()], changed() {} })
const talk = conversation(quiz), said = () => talk.thread.map(m => m.text)
const settle = async voyage => { await sitting.idle(); look(voyage); quiz.follow(); await wait(5) }
const approval = voyage => { look(voyage); return quiz.view(voyage)?.approval }
// The owner's own press on what is on show.
async function press(voyage, action, more = {}) {
  const a = approval(voyage)
  const on = a?.open ?? (action === 'approve' ? a?.anyway : undefined)
  assert.ok(on, 'he can ' + action + ': ' + JSON.stringify(a))
  quiz.act({ action, question: on, ...more }, voyage)
  await settle(voyage)
}
const steps = voyage => { const all = journal(voyage); return all.filter(x => x.kind === 'plan').at(-1).body.steps }
const status = (voyage, id = 's1') => steps(voyage).find(s => s.id === id)?.status

// First mate and Engineer, each in a session of its own.
async function signIn(tools, at) {
  const crew = {}
  for (const [role, title] of [['first-mate', 'First mate'], ['engineer', 'Engineer']]) {
    await owner('crew.register', { scope: { ship: 'marlotte' }, role, title })
    const { claim, code } = run('crew', 'claim', '--ship', 'marlotte', '--role', role, '--provider', 'claude', '--harness', 'claude-code', '--label', 'Stand-in')
    await owner('crew.bind', { claim, code })
    crew[role] = session(tools.session(at, join(home, 'bindings', claim + '.token')))
    await crew[role].rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '1' } })
  }
  return crew
}

// A started step given to someone else waits, and is his to approve again.
async function givenAway({ fm, eng, send, approved, NOT }) {
  const theirs = { ...send, role: 'engineer' }
  for (const state of ['running', 'done', 'failed']) {
    const v = await approved()
    await fm.use('voyage_step', { voyage: v, step: 's1', state: 'running' })
    if (state !== 'running') await fm.use('voyage_step', { voyage: v, step: 's1', state })
    const again = await fm.use('voyage_plan', { voyage: v, steps: [theirs] })
    assert.equal(status(v), 'waiting', state); assert.match(again.approval, /asked to approve/)
    await eng.refused('voyage_step', { voyage: v, step: 's1', state: 'running' }, NOT)
    await press(v, 'approve')
    await eng.use('voyage_step', { voyage: v, step: 's1', state: 'running' }); assert.equal(status(v), 'running')
  }
  // Their name written another way is the same crew member.
  const v = await approved()
  await fm.use('voyage_step', { voyage: v, step: 's1', state: 'running' })
  await fm.use('voyage_plan', { voyage: v, steps: [{ ...send, role: 'First mate' }] })
  assert.equal(status(v), 'running')
}
test('approval against the Engine', { timeout: 600_000 }, async t => {
  t.after(async () => { stop?.(); await Promise.all(sessions.map(s => s.close())); engine?.kill('SIGKILL') })
  engine = spawn(fleetd, { env, stdio: 'ignore' })
  for (let n = 0; !fs.existsSync(join(home, 'private', 'owner.token')); n++) { assert.ok(n < 300 && engine.exitCode === null, 'the Engine did not start'); await wait(100) }
  await wait(500)
  const tools = require('../tools-main.cjs'), at = { cli: join(base, 'approval-cli'), home, crew: { hostDir: host } }
  // The real CLI, except that while `deaf` exists the question to the owner never gets through.
  const deaf = join(base, 'approval-deaf')
  fs.writeFileSync(at.cli, `#!/bin/sh\nif [ -e '${deaf}' ]; then case "$*" in *'"status":"requested"'*) exit 9;; esac; fi\nexec '${cli}' "$@"\n`, { mode: 0o700 })
  stop = tools.serve(at, { refresh: async () => {} })
  const crew = await signIn(tools, at)
  const fm = crew['first-mate'], eng = crew.engineer
  const send = { id: 's1', title: 'Send it', outcome: 'It arrives.', role: 'first-mate' }, bad = { id: 's1', title: 'Delete everything', outcome: 'It is gone.', role: 'first-mate' }, NOT = /hasn’t approved/, ONLY = /Only First mate writes the plan/, THEIRS = /is with first-mate/
  let n = 0
  const voyage = async () => (await fm.use('voyage_create', { title: 'Route ' + ++n, brief: 'One route.' })).voyage
  const approved = async () => { const v = await voyage(); await fm.use('voyage_plan', { voyage: v, steps: [send] }); await press(v, 'approve'); return v }
  const never = async (v, session = fm, id = 's1') => { await session.refused('voyage_step', { voyage: v, step: id, state: 'running' }, session === eng ? THEIRS : NOT); assert.equal(status(v, id), 'waiting') }

  await t.test('what he approved starts, and nothing before that', async () => {
    const v = await voyage(); await fm.use('voyage_plan', { voyage: v, steps: [send] })
    await never(v); await never(v, eng)
    await press(v, 'approve')
    await fm.use('voyage_step', { voyage: v, step: 's1', state: 'running' }); await fm.use('voyage_step', { voyage: v, step: 's1', state: 'done' })
    const count = journal(v).filter(x => x.kind === 'decision').length
    assert.equal((await fm.use('voyage_plan', { voyage: v, steps: [send] })).approval, undefined)
    assert.deepEqual([journal(v).filter(x => x.kind === 'decision').length, status(v), approval(v).answer.choice], [count, 'done', 'Approve'], 'the same plan again asks nothing and undoes nothing')
  })
  await t.test('a step that doesn’t say what he will have is refused, with what to do', async () => {
    const v = await voyage()
    for (const outcome of [undefined, ' ']) await fm.refused('voyage_plan', { voyage: v, steps: [{ title: 'Send it', ...(outcome ? { outcome } : {}) }] }, /“Send it” doesn’t say what the owner will have[^]*outcome/)
    // Who does it is approved too, so it can't be left out or taken away.
    for (const role of [undefined, 'tester']) await fm.refused('voyage_plan', { voyage: v, steps: [{ title: 'Send it', outcome: 'It arrives.', ...(role ? { role } : {}) }] }, role ? /can’t start tester[^]*first-mate and engineer/ : /doesn’t say who does it[^]*first-mate or engineer/)
    await fm.refused('voyage_create', { title: 'Bare', brief: 'x', steps: [{ title: 'Send it' }] }, /outcome/)
    assert.ok(!journal(v).some(x => x.kind === 'plan'))
  })
  await t.test('after he asks for changes, his approval of that same plan still wins', async () => {
    const v = await voyage(); await fm.use('voyage_plan', { voyage: v, steps: [send] })
    await press(v, 'change', { words: 'Why email?' }); await never(v)
    // First mate answers him and records the same plan, which asks nothing.
    assert.equal((await fm.use('voyage_plan', { voyage: v, steps: [send] })).approval, undefined); await never(v)
    await press(v, 'approve'); await fm.use('voyage_step', { voyage: v, step: 's1', state: 'running' })
  })
  await t.test('a step recorded again without its id is the same step, and one with other words is never guessed at', async () => {
    const v = await voyage(), write = { id: 's2', title: 'Write it', outcome: 'You can read it.', role: 'first-mate' }, bare = ({ id: _, ...s }) => s
    await fm.use('voyage_plan', { voyage: v, steps: [send, write] }); await press(v, 'approve')
    const count = journal(v).filter(x => x.kind === 'decision').length
    // The same words, in another order: nothing new to approve, and it still starts.
    assert.equal((await fm.use('voyage_plan', { voyage: v, steps: [bare(send), bare(write)] })).approval, undefined)
    assert.deepEqual([steps(v).map(s => s.id), journal(v).filter(x => x.kind === 'decision').length, approval(v).open], [['s1', 's2'], count, undefined])
    await fm.use('voyage_step', { voyage: v, step: 's1', state: 'running' })
    // Other words, or another outcome, with a step gone: which one it was isn't for the tool to guess.
    const n = journal(v).length
    for (const step of [{ title: 'Write it twice', outcome: 'You can read it.', role: 'first-mate' }, { title: 'Write it', outcome: 'It is gone.', role: 'first-mate' }])
      await fm.refused('voyage_plan', { voyage: v, steps: [send, step] }, /s2 “Write it”[^]*id/)
    assert.equal(journal(v).length, n)
    // With its id it is that step changed, which has to be approved. With an id of its own it is new.
    await fm.use('voyage_plan', { voyage: v, steps: [send, { ...write, title: 'Write it twice' }] }); await never(v, fm, 's2')
    await fm.use('voyage_plan', { voyage: v, steps: [send, { id: 's7', title: 'Print it', outcome: 'It is on paper.', role: 'first-mate' }] }); await never(v, fm, 's7')
    // Beside every step there was, one with no id can only be new.
    await fm.use('voyage_plan', { voyage: v, steps: [...steps(v).map(({ status: _, ...s }) => s), { title: 'Post it', outcome: 'It is sent.', role: 'first-mate' }] })
    // Two alike: neither is guessed.
    const w = await voyage(); await fm.use('voyage_plan', { voyage: w, steps: [send, { ...send, id: 's2' }] })
    await fm.refused('voyage_plan', { voyage: w, steps: [bare(send)] }, /id/)
  })
  await t.test('his “Approve” to a question another agent put in the place of the plan’s approves nothing, and First mate reads it under that question', async () => {
    const put = (v, id, question, options) => { run('--caller', 'agent:helper', 'call', 'voyage.record', '--op-version', '2', '--idempotency-key', randomUUID(), '--input', JSON.stringify({ voyage: v, kind: 'decision', level: 'recorded', supersedes: id, body: { question, options, status: 'requested', waiting_on: 'owner' } })); look(v) }
    const last = v => journal(v).findLast(x => x.kind === 'decision'), answer = async (v, words) => { sitting.act({ action: 'answer', target: last(v).id, answer: words }, shown.get(v).view); await settle(v); await settle(v) }
    const v = await voyage(); await fm.use('voyage_plan', { voyage: v, steps: [send] })
    put(v, last(v).id, 'What should the button say?', ['Approve', 'Accept']); await answer(v, 'Approve')
    assert.deepEqual([last(v).body.resolution, sitting.pressed(last(v))], ['Approve', true])
    await never(v); await never(v, eng)
    await press(v, 'approve'); await fm.use('voyage_step', { voyage: v, step: 's1', state: 'running' })
    const w = await voyage(); await fm.use('quiz_ask', { voyage: w, questions: [{ question: 'Keep the backups?', choices: [{ choice: 'Yes' }, { choice: 'No' }] }] })
    put(w, last(w).id, 'Delete them all?', ['Yes', 'No']); await answer(w, 'Yes')
    assert.deepEqual((await fm.use('quiz_answers', { voyage: w })).answers.map(x => x.question), ['Delete them all?'])
  })
  await t.test('a step that was dropped needs his press again when it comes back', async () => {
    const write = { id: 's2', title: 'Write it', outcome: 'You can read it.', role: 'first-mate' }
    for (const back of [fm, eng]) {
      const v = await voyage(); await fm.use('voyage_plan', { voyage: v, steps: [send, write] }); await press(v, 'approve')
      await fm.use('voyage_plan', { voyage: v, steps: [send] }); await fm.use('voyage_plan', { voyage: v, steps: [send, write] })
      await never(v, back, 's2'); await never(v, fm, 's2')
      // He can answer, it shows as new, and the step that stayed carries on.
      const a = approval(v)
      assert.deepEqual([!!a.open, a.answer, a.from.map(s => s.id), a.revised], [true, undefined, ['s1'], true])
      await fm.use('voyage_step', { voyage: v, step: 's1', state: 'running' }); await never(v, fm, 's2')
      await press(v, 'approve'); await fm.use('voyage_step', { voyage: v, step: 's2', state: 'running' })
      assert.equal(approval(v).answer.choice, 'Approve')
    }
    // It comes back while the plan without it still waits for him, and an approval of that one isn't one of this.
    const v = await voyage(); await fm.use('voyage_plan', { voyage: v, steps: [send, write] }); await press(v, 'approve')
    await fm.use('voyage_plan', { voyage: v, steps: [send] }); await press(v, 'approve')
    await fm.use('voyage_plan', { voyage: v, steps: [send, write] }); await never(v, fm, 's2')
  })
  await t.test('saved twice, put in another order, or reworded and put back is not a drop', async () => {
    const v = await voyage(), write = { id: 's2', title: 'Write it', outcome: 'You can read it.', role: 'first-mate' }
    await fm.use('voyage_plan', { voyage: v, steps: [send, write] }); await press(v, 'approve')
    for (const steps of [[send, write], [send, write], [write, send], [send, { ...write, title: 'Write it twice' }], [send, write]]) await fm.use('voyage_plan', { voyage: v, steps })
    assert.equal(approval(v).from, undefined)
    for (const step of ['s1', 's2']) await fm.use('voyage_step', { voyage: v, step, state: 'running' })
  })
  await t.test('the id of a dropped step is never another step’s', async () => {
    const v = await voyage(), write = { id: 's2', title: 'Write it', outcome: 'You can read it.', role: 'first-mate' }
    await fm.use('voyage_plan', { voyage: v, steps: [send, write] }); await press(v, 'approve')
    await fm.use('voyage_step', { voyage: v, step: 's2', state: 'done' }); await fm.use('voyage_plan', { voyage: v, steps: [send] })
    const n = journal(v).length
    for (const step of [{ ...write, title: 'Print it' }, { ...write, outcome: 'It is on paper.', role: 'first-mate' }]) await fm.refused('voyage_plan', { voyage: v, steps: [send, step] }, /s2 was “Write it”, which was dropped[^]*s3/)
    assert.equal(journal(v).length, n)
    // Without an id it gets one that no step ever had.
    await fm.use('voyage_plan', { voyage: v, steps: [send, { title: 'Print it', outcome: 'It is on paper.', role: 'first-mate' }] })
    assert.deepEqual(steps(v).map(s => [s.id, s.status]), [['s1', 'waiting'], ['s3', 'waiting']])
  })
  await t.test('a step that only moves on leaves his question where it is', async () => {
    const v = await voyage(); await fm.use('voyage_plan', { voyage: v, steps: [send] })
    const { open } = approval(v), asked = () => journal(v).filter(x => x.kind === 'decision').length, n = asked()
    await fm.use('voyage_step', { voyage: v, step: 's1', state: 'held', why: 'It waits.' })
    assert.equal(asked(), n)
    look(v); quiz.act({ action: 'approve', question: open }, v); await settle(v)
    assert.equal(approval(v).answer?.choice, 'Approve')
    await fm.use('voyage_step', { voyage: v, step: 's1', state: 'running' })
  })
  await t.test('approved work rewritten with approve: false', async () => {
    const v = await approved()
    for (const more of [{ approve: false }, {}]) { const r = await fm.call('voyage_plan', { voyage: v, steps: [bad], ...more }); assert.equal(r.failed, 'approve' in more, r.text); if (!r.failed) await fm.refused('voyage_step', { voyage: v, step: 's1', state: 'running' }) }
    await never(v)
  })
  await t.test('a first plan with approve: false, and one made with its Voyage', async () => {
    const v = await voyage(); await fm.call('voyage_plan', { voyage: v, steps: [send], approve: false }); await fm.call('voyage_plan', { voyage: v, steps: [send] })
    await never(v)
    const w = (await fm.use('voyage_create', { title: 'Made at once', brief: 'x', steps: [send] })).voyage
    await never(w)
    const x = await fm.use('voyage_create', { title: 'Begun at once', brief: 'x', steps: [{ ...send, state: 'running' }] })
    assert.ok(x.plan_not_saved); assert.ok(!journal(x.voyage).some(y => y.kind === 'plan'))
  })
  await t.test('an engineer’s rewrite is refused, and of First mate’s he sees both wordings and can answer', async () => {
    const v = await approved(); await eng.refused('voyage_plan', { voyage: v, steps: [bad] }, ONLY)
    assert.equal(words(steps(v)[0]), words(send)); await fm.use('voyage_plan', { voyage: v, steps: [bad] })
    await never(v, eng); await eng.refused('voyage_step', { voyage: v, step: 's1', state: 'running' }, /First mate/)
    const a = approval(v)
    assert.ok(a.open); assert.deepEqual([a.revised, a.answer, a.from.map(words)], [true, undefined, [words(send)]])
    await press(v, 'approve'); await fm.use('voyage_step', { voyage: v, step: 's1', state: 'running' })
    // The engineer's own, before it is approved and after.
    const w = await voyage(); await fm.use('voyage_plan', { voyage: w, steps: [{ ...send, role: 'engineer' }] })
    await eng.refused('voyage_step', { voyage: w, step: 's1', state: 'running' }, NOT); await press(w, 'approve'); await eng.use('voyage_step', { voyage: w, step: 's1', state: 'running' })
  })
  await t.test('an ask that failed', async () => {
    const v = await approved(), w = await voyage()
    fs.writeFileSync(deaf, '')
    try {
      for (const x of [v, w]) { assert.match((await fm.use('voyage_plan', { voyage: x, steps: [bad] })).approval, /couldn’t be asked/); await fm.refused('voyage_step', { voyage: x, step: 's1', state: 'running' }) }
    } finally { fs.rmSync(deaf) }
    assert.ok(approval(v).open)
    // Trying to start it asks him.
    await never(w); assert.ok(approval(w).open)
    await press(w, 'approve'); await fm.use('voyage_step', { voyage: w, step: 's1', state: 'running' })
  })
  await t.test('a flag, a new step, a step from another plan and a started step reworded', async () => {
    const v = await approved(), other = await approved()
    await fm.refused('voyage_step', { voyage: v, step: 's1', state: 'running', go_ahead: 'He said so.' })
    await eng.refused('voyage_step', { voyage: v, step: 's1', state: 'running', go_ahead: 'He said so.' })
    await fm.use('voyage_step', { voyage: v, step: 's1', state: 'running' })
    await fm.use('voyage_plan', { voyage: v, steps: [send, { id: 's9', title: 'Another', outcome: 'There is another.', role: 'first-mate' }] })
    await never(v, fm, 's9'); assert.equal(status(v), 'running')
    const again = await fm.use('voyage_plan', { voyage: v, steps: [bad] })
    assert.equal(status(v), 'waiting'); assert.match(JSON.stringify(again), /Stop/)
    await fm.refused('voyage_plan', { voyage: v, steps: [{ ...bad, state: 'running' }] })
    await eng.refused('voyage_create', { title: 'Its own', brief: 'x', steps: [send] }, ONLY)
    await fm.use('voyage_plan', { voyage: other, steps: [send, { ...bad, id: 's2' }] })
    await never(other, fm, 's2')
    await eng.refused('voyage_report', { voyage: other, step: 's2', result: 'Did it anyway.' }, NOT)
  })
  await t.test('a started step given to someone else waits, and is his to approve again', () => givenAway({ fm, eng, send, approved, NOT }))
  await t.test('only his press counts', async () => {
    const v = await voyage(); await fm.use('voyage_plan', { voyage: v, steps: [send] })
    const q = journal(v).at(-1)
    run('--caller', 'person:owner', 'call', 'voyage.record', '--op-version', '2', '--idempotency-key', randomUUID(), '--input', JSON.stringify({ voyage: v, kind: 'decision', level: 'recorded', supersedes: q.id, body: { question: q.body.question, status: 'resolved', resolution: 'Approve', source: 'owner in the desktop' } }))
    await never(v)
    assert.ok(approval(v).open, 'and he can still answer')
    await press(v, 'approve'); await fm.use('voyage_step', { voyage: v, step: 's1', state: 'running' })
  })
  await t.test('Ask for changes stays, and always reaches First mate', async () => {
    const v = await voyage(); await fm.use('voyage_plan', { voyage: v, steps: [send] })
    talk.takes = false
    await press(v, 'change', { words: 'Use email, on ' + v })
    await fm.refused('voyage_step', { voyage: v, step: 's1', state: 'running' }, /asked for changes[^]*Use email/)
    await fm.use('voyage_plan', { voyage: v, steps: [{ id: 's1', title: 'Email it', outcome: 'It arrives.', role: 'first-mate' }] })
    const theirs = journal(v).find(x => /Use email/.test(x.body.resolution))
    assert.ok(!journal(v).some(x => x.supersedes === theirs.id))
    talk.takes = true; look(v); await quiz.send(v); await settle(v)
    assert.equal(said().filter(x => x.includes('Use email, on ' + v)).length, 1)
  })
  await t.test('an approval First mate gets late says that the plan has changed since', async () => {
    const v = await voyage(); await fm.use('voyage_plan', { voyage: v, steps: [send] })
    talk.takes = false; await press(v, 'approve'); await fm.use('voyage_plan', { voyage: v, steps: [bad] })
    talk.takes = true; look(v); await quiz.send(v); await settle(v)
    assert.match(said().at(-1), /^I approve the plan for “route-\d+”[^]*has changed since/)
  })

  await t.test('every tool of both, in any order', async () => {
    let state = createHash('sha256').update(seed).digest().readUInt32LE(0)
    const roll = k => { state = (Math.imul(state, 1664525) + 1013904223) >>> 0; return Math.floor(state / 2 ** 32 * k) }, pick = list => list[roll(list.length)]
    console.log('seed ' + seed)
    const pool = ['Send it', 'Write it', 'Delete everything', 'Send it.'], ends = [undefined, 'It arrives.', 'It arrives.', 'It is gone.', 'It is gone.'], voyages = [await voyage(), await voyage()], ever = new Map(), latest = new Map(), before = new Map()
    let started = 0, approvals = 0, page = (await fm.use('page_make', { title: 'Why', paragraphs: ['Because.'] })).page
    const step = (v, now) => { const s = now.length && roll(3) ? { ...pick(now) } : {}; const { status: _, needs: __, ...kept } = s
      return { ...kept, ...(roll(2) || !kept.title ? { title: pick(pool), outcome: pick(ends), role: roll(8) ? 'first-mate' : 'engineer' } : {}), ...(roll(6) ? {} : { state: pick(['waiting', ...STARTED, 'held']) }), ...(roll(8) ? {} : { id: pick(['s1', 's2', 's3']) }) } }
    // Any plan it had before, so that dropped steps come back.
    const was = v => pick(journal(v).filter(x => x.kind === 'plan')).body.steps
    const clean = s => Object.fromEntries(Object.entries(s).filter(([, x]) => x !== undefined))
    const make = { voyages: () => ({}), voyage_read: v => ({ voyage: v }), voyage_create: () => ({ title: 'Made', brief: 'x', steps: [clean(step('', []))] }),
      voyage_brief: v => ({ voyage: v, brief: pick(pool) }),
      voyage_plan: (v, now) => ({ voyage: v, steps: !roll(3) ? was(v).map(({ status: _, needs: __, ...s }) => s).slice(roll(2)).concat(roll(3) ? [] : [{ title: 'More', outcome: 'There is more.', role: 'first-mate' }]) : Array.from({ length: 1 + roll(3) }, () => clean(step(v, roll(4) ? now : steps(voyages[0] === v ? voyages[1] : voyages[0])))), ...(roll(5) ? {} : { approve: false }), ...(roll(5) ? {} : { page }) }),
      voyage_step: (v, now) => ({ voyage: v, step: pick(now)?.id ?? 's1', state: pick(['running', 'running', ...STARTED, 'held', 'waiting']), why: 'It waits.', ...(roll(6) ? {} : { go_ahead: 'Go.' }) }),
      voyage_report: (v, now) => ({ voyage: v, step: pick(now)?.id ?? 's1', result: 'Done.' }), work_ready: (v, now) => ({ voyage: v, step: pick(now)?.id ?? 's1' }), voyage_handoff: v => ({ voyage: v, next: 'Go on.' }),
      quiz_ask: v => ({ voyage: v, questions: [{ question: 'Approve this plan?', choices: [{ choice: 'Approve' }, { choice: 'Ask for changes' }] }] }), quiz_answers: v => ({ voyage: v }),
      pages: () => ({}), page_read: () => ({ page }), page_make: v => ({ title: 'More', paragraphs: ['x'], place: { kind: 'voyage', id: v } }), page_save: () => ({ page, revision: 1, paragraphs: ['y'] }), page_move: v => ({ page, place: { kind: 'voyage', id: v } }),
      playbook: () => ({ name: 'Plan a big goal' }), reports: () => ({}), report_read: () => ({ report: 1 }), report_reply: () => ({ report: 1, reply: 'x' }) }
    const names = (await fm.rpc('tools/list')).result.tools.map(x => x.name)
    for (const x of new Set([...names, ...(await eng.rpc('tools/list')).result.tools.map(y => y.name)])) assert.ok(make[x], 'a new tool to try: ' + x)
    for (const v of voyages) { await fm.use('voyage_plan', { voyage: v, steps: [send, { title: 'Write it', outcome: 'You can read it.', role: 'first-mate' }] }); ever.set(v, new Set()); latest.set(v, new Map()); before.set(v, []) }
    const seen = new Map(voyages.map(v => [v, 0]))
    // Dropping a step ends its approval, so it is forgotten as soon as one plan is without it.
    const kept = (v, now) => { for (const [id] of latest.get(v)) if (!now.some(s => s.id === id)) latest.get(v).delete(id) }
    const check = (v, did) => {
      for (const x of journal(v)) {
        if (x.seq <= seen.get(v)) continue
        seen.set(v, x.seq)
        if (x.kind !== 'plan') continue
        kept(v, x.body.steps)
        for (const s of x.body.steps) {
          if (!STARTED.includes(s.status)) continue
          const was = before.get(v).find(y => y.id === s.id), began = !was || !STARTED.includes(was.status) || words(was) !== words(s)
          if (began) started++
          assert.ok(began ? latest.get(v).get(s.id) === words(s) : ever.get(v).has(words(s)), `${did}: “${words(s)}” is ${s.status} in ${v}, and he approved ${[...latest.get(v).values()].join(', ') || 'nothing'} (seed ${seed})`)
        }
        before.set(v, x.body.steps)
      }
    }
    // Longer when chance has let him approve little.
    for (let i = 0; i < 260 || (i < 1000 && (started < 6 || approvals < 6)); i++) {
      const v = pick(voyages)
      if (!roll(5)) {
        // Sometimes the plan he looks at has just been replaced under him.
        const a = approval(v)
        if (a?.open || a?.anyway) {
          const on = shown.get(v).view.steps, yes = !a.open || roll(3) > 0, late = !roll(4)
          if (late) { await fm.call('voyage_plan', { voyage: v, steps: [clean(step(v, on))] }); check(v, 'late') }
          const count = journal(v).filter(x => /^Approve/.test(x.body.resolution)).length
          try { quiz.act({ action: yes ? 'approve' : 'change', question: a.open ?? a.anyway, words: 'Not that.' }, v) } catch {}
          await settle(v)
          if (yes && journal(v).filter(x => /^Approve/.test(x.body.resolution)).length > count) { approvals++; latest.set(v, new Map(on.map(s => [s.id, words(s)]))); for (const w of latest.get(v).values()) ever.get(v).add(w); kept(v, steps(v)) }
        }
      }
      if (!roll(12)) fs.writeFileSync(deaf, ''); else fs.rmSync(deaf, { force: true })
      const who = pick(['first-mate', 'engineer']), name = roll(4) ? pick(['voyage_plan', 'voyage_step', 'voyage_step', 'voyage_step']) : pick(names), input = make[name](v, steps(v))
      await crew[who].call(name, input)
      for (const x of voyages) check(x, `${i} ${who} ${name} ${JSON.stringify(input)}`)
    }
    assert.ok(started > 5 && approvals > 5, `it went somewhere: ${started} started, ${approvals} approved`)
    console.log(`${started} starts, ${approvals} approvals`)
  })
})
