'use strict'
// Who may say where a step stands, through the real tools as a session calls them. Only First mate, or the owner in the
// app, writes the plan or lets a held step go on, and another crew member marks, holds and reports only
// its own. Only the Engine's command is a stand-in: it keeps a journal and answers as the role that asks.
const test = require('node:test'), assert = require('node:assert/strict')
const fs = require('node:fs'), os = require('node:os'), path = require('node:path')
const { Worker } = require('node:worker_threads')
const { world } = require('./fixtures/handing-over.cjs')
const hold = require('../plan-hold.cjs'), approval = require('../plan-approval.cjs'), presses = require('../presses.cjs')

const WHY = 'The owner changed a decision, so this may not be needed.'
const step = (id, more) => ({ id, title: 'Step ' + id, outcome: `You see ${id}.`, role: 'engineer', status: 'running', ...more })
const said = s => ({ id: s.id, title: s.title, outcome: s.outcome, role: s.role })
// Later entries: a plan as `by` wrote it again, and a step given out.
const wrote = (by, ...steps) => [by, 'plan', { steps }], gave = (by, id, role) => [by, 'assignment', { step: id, holder: { role } }]
// Calls one tool on a plan of these steps, which the owner approved, so that nothing is refused for want of that. `by` wrote the plan, `given` says who has a step, by its id, and `then` is what was recorded after it. `ready` is a whole journal in
// their place.
async function calls(t, me, steps, tool, input, { by = 'first-mate', given = {}, then = [], why = WHY, ready } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'who-holds-')), cli = path.join(dir, 'marlotte'), file = path.join(dir, 'journal')
  const entry = (seq, kind, body, more) => ({ id: 'e' + seq, seq, kind, level: 'recorded', recorded_at: '2026-12-24T00:00:00Z', caller: `agent:${by}@demo`, body, refs: [], ...more })
  const refs = hold.carry([], steps, Object.fromEntries(steps.filter(s => s.status === 'held').map(s => [s.id, why])))
  const { question, choices } = approval.QUESTION, plan = { refs: [{ kind: 'url', id: 'e2' }] }
  const yes = entry(4, 'decision', { question, status: 'resolved', resolution: approval.APPROVE }, { ...plan, supersedes: 'e3', key: 'k4', caller: 'person:owner' })
  fs.writeFileSync(presses.fileIn(dir), presses.proof(ready?.find(x => x.mine) ?? yes) + '\n', { mode: 0o600 })
  const all = ready ?? [entry(1, 'voyage', { title: 'Tides', goal: 'Try', status: 'open' }), entry(2, 'plan', { revision: 1, steps }, { refs }),
    entry(3, 'decision', { question, options: choices.map(c => c.choice), status: 'requested', waiting_on: 'owner' }, { ...plan, caller: 'agent:first-mate@demo' }), yes]
  for (const [caller, kind, body] of [...Object.entries(given).map(([id, role]) => gave('first-mate', id, role)), ...then]) {
    const was = kind === 'plan' && all.findLast(x => x.kind === 'plan')
    all.push(entry(all.length + 1, kind, was ? { revision: was.body.revision + 1, ...body } : body, { caller: `agent:${caller}@demo`, ...(was ? { supersedes: was.id } : {}) }))
  }
  fs.writeFileSync(file, JSON.stringify(all))
  fs.writeFileSync(cli, `#!${process.execPath}
const fs = require('node:fs'), a = process.argv.slice(2), op = a[2], input = JSON.parse(a[a.indexOf('--input') + 1]), file = ${JSON.stringify(file)}
const all = JSON.parse(fs.readFileSync(file, 'utf8')), caller = { kind: 'agent', binding: 'cb_1', id: '${me}@demo' }
const say = (ok, more) => { console.log(JSON.stringify({ ok, receipt: { op, caller }, ...more })); process.exit(ok ? 0 : 1) }
if (op === 'voyage.entries') say(true, { result: { entries: all, next_after: null } })
if (op === 'threads.list') say(true, { result: {} })
if (op !== 'voyage.record') say(false, { error: { code: 'not_found', message: 'No.' } })
const seq = all.length + 1
all.push({ refs: [], ...input, id: 'e' + seq, seq, recorded_at: '2026-12-24T00:00:00Z', caller: 'agent:' + caller.id })
fs.writeFileSync(file, JSON.stringify(all))
say(true, { result: { id: 'e' + seq } })
`, { mode: 0o700 })
  const worker = new Worker(require.resolve('../tools-server.cjs'), { workerData: { cli, home: dir, binding: 'cb_1', presses: dir }, env: {} })
  t.after(async () => { await worker.terminate(); fs.rmSync(dir, { recursive: true, force: true }) })
  const reply = await new Promise((go, fail) => {
    worker.on('error', fail)
    // The app answers at once that nothing was pressed.
    worker.on('message', m => m.n === 1 ? go(m.reply) : m.ask && worker.postMessage({ said: m.ask, ok: true, result: {} }))
    worker.postMessage({ n: 1, message: tool === 'initialize' ? { jsonrpc: '2.0', id: 1, method: tool } : { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: tool, arguments: tool === 'voyage_create' ? input : { voyage: 'tides', ...input } } } })
  })
  if (tool === 'initialize') return reply.result.instructions
  const now = JSON.parse(fs.readFileSync(file, 'utf8')), plans = now.filter(x => x.kind === 'plan')
  return { failed: !!reply.result.isError, text: reply.result.content[0].text, added: now.length - all.length, last: now.at(-1), now: Object.fromEntries(plans.at(-1).body.steps.map(s => [s.id, s.status])) }
}
const goes = (got, now) => { assert.equal(got.failed, false, got.text); assert.deepEqual(got.now, now) }
const refused = (got, words) => { assert.equal(got.failed, true, 'it went through: ' + got.text); assert.match(got.text, words); assert.equal(got.added, 0, 'nothing is recorded') }
const HOLDS = /on hold, and only First mate lets it go on/

test('First mate holds a step and lets it go on, whoever has it', async t => {
  goes(await calls(t, 'first-mate', [step('a')], 'voyage_step', { step: 'a', state: 'held', why: WHY }, { given: { a: 'engineer' } }), { a: 'held' })
  goes(await calls(t, 'first-mate', [step('a', { status: 'held' })], 'voyage_step', { step: 'a', state: 'waiting' }), { a: 'waiting' })
})

test('another crew member holds its own step to ask First mate, and no one else’s', async t => {
  goes(await calls(t, 'engineer', [step('a')], 'voyage_step', { step: 'a', state: 'held', why: WHY }), { a: 'held' })
  refused(await calls(t, 'engineer', [step('a')], 'voyage_step', { step: 'a', state: 'held' }), /Say why it is on hold/)
  refused(await calls(t, 'engineer', [step('a', { role: 'first-mate' })], 'voyage_step', { step: 'a', state: 'held', why: WHY }), /is with first-mate,/)
  // Once held it is First mate's to let go on, whoever held it.
  refused(await calls(t, 'engineer', [step('a')], 'voyage_step', { step: 'a', state: 'running' }, { then: [wrote('engineer', step('a', { status: 'held' }))] }), HOLDS)
})

test('no other crew member starts, ends or rewrites the reason for what First mate held', async t => {
  const held = [step('a', { status: 'held' })], given = { a: 'engineer' }
  for (const state of ['running', 'queued', 'waiting', 'done', 'failed']) refused(await calls(t, 'engineer', held, 'voyage_step', { step: 'a', state }, { given }), HOLDS)
  for (const why of [WHY, 'Something else.']) {
    const got = await calls(t, 'engineer', held, 'voyage_step', { step: 'a', state: 'held', why }, { given })
    refused(got, /“Step a” is already on hold: “/); assert.ok(got.text.includes(WHY), got.text)
  }
})

test('the reason reaches First mate as a question, and the step goes back once it is let go on', async t => {
  const w = world(), WHICH = 'Which phone should it reach?'
  w.all.tides.unshift({ id: 'e0', seq: 0, voyage: 'tides', kind: 'voyage', caller: 'agent:first-mate@marlotte', body: { title: 'Tides', goal: 'Try', status: 'open' } })
  const says = async (me, input) => {
    const got = await calls(t, me, [], 'voyage_step', { step: 's1', ...input }, { ready: w.all.tides })
    assert.equal(got.failed, false, got.text)
    w.all.tides = [...w.all.tides, got.last]
  }
  w.approve(); await w.go()
  assert.deepEqual(w.told('engineer'), ['To do: Send the reminder'])
  await says('engineer', { state: 'running' })
  await says('engineer', { state: 'held', why: WHICH })
  w.crew.engineer.state = 'idle'; await w.go()
  assert.deepEqual(w.told('first-mate'), ['Engineer put “Send the reminder” on hold'])
  assert.ok(w.crew['first-mate'].thread[0].text.includes(WHICH))
  await says('first-mate', { state: 'waiting' }); await w.go()
  assert.deepEqual(w.told('engineer'), ['To do: Send the reminder', 'To do: Send the reminder'])
})

test('and only First mate writes the plan, so nobody else changes whose a step is, what it asks, or whether it is there', async t => {
  const a = step('a', { status: 'held' }), b = step('b', { role: 'reviewer' }), PLAN = /Only First mate writes the plan/
  const ways = [[said(a), said(b)], [{ ...said(a), state: 'waiting' }, said(b)], [said(b)], [said(a)], [said(a), { ...said(b), role: 'engineer' }], [said(a), { ...said(b), title: 'Other words' }]]
  for (const steps of ways) refused(await calls(t, 'engineer', [a, b], 'voyage_plan', { steps }), PLAN)
  refused(await calls(t, 'engineer', [a, b], 'voyage_create', { title: 'More', brief: 'More of it.', steps: [said(b)] }), PLAN)
  // First mate may, and what had started waits for the owner's approval of who does it now.
  goes(await calls(t, 'first-mate', [a, b], 'voyage_plan', { steps: [{ ...said(a), why: WHY }, { ...said(b), role: 'engineer' }] }), { a: 'held', b: 'waiting' })
})

test('a crew member marks its own step: given to it, for its role, or begun by it', async t => {
  for (const role of ['engineer', 'Engineer']) goes(await calls(t, 'engineer', [step('a', { role })], 'voyage_step', { step: 'a', state: 'done' }), { a: 'done' })
  goes(await calls(t, 'engineer', [step('a', { role: 'reviewer' })], 'voyage_step', { step: 'a', state: 'done' }, { given: { a: 'engineer' } }), { a: 'done' })
  goes(await calls(t, 'engineer', [step('a', { role: undefined })], 'voyage_step', { step: 'a', state: 'done' }, { by: 'engineer' }), { a: 'done' })
  goes(await calls(t, 'engineer', [step('a', { role: undefined, status: 'waiting' })], 'voyage_step', { step: 'a', state: 'running' }), { a: 'running' })
  goes(await calls(t, 'engineer', [step('a')], 'voyage_report', { step: 'a', result: 'Done.' }), { a: 'running' })
})

test('and never another one’s, whether it marks or reports it', async t => {
  const other = /is with reviewer, (who marks|who reports|so it can’t go on the Voyage)/
  refused(await calls(t, 'engineer', [step('a', { role: 'reviewer' })], 'voyage_step', { step: 'a', state: 'done' }), other)
  refused(await calls(t, 'engineer', [step('a')], 'voyage_step', { step: 'a', state: 'done' }, { given: { a: 'reviewer' } }), other)
  refused(await calls(t, 'engineer', [step('a', { role: undefined })], 'voyage_step', { step: 'a', state: 'done' }, { by: 'reviewer' }), other)
  refused(await calls(t, 'engineer', [step('a', { role: 'reviewer' })], 'voyage_report', { step: 'a', result: 'Done.' }), other)
  refused(await calls(t, 'engineer', [step('a', { role: undefined })], 'voyage_report', { step: 'a', result: 'Done.' }, { by: 'reviewer' }), other)
  // Nor did an earlier report of its own make it so.
  refused(await calls(t, 'engineer', [step('a', { role: 'reviewer' })], 'voyage_step', { step: 'a', state: 'done' }, { then: [gave('engineer', 'a', 'engineer')] }), other)
})

const DONE = { step: 'a', state: 'done' }, none = step('a', { role: undefined })
test('a step First mate gives to someone else is theirs, whoever had it before', async t => {
  const given = { a: 'engineer' }, then = [wrote('first-mate', step('a', { role: 'reviewer' }))]
  goes(await calls(t, 'reviewer', [step('a')], 'voyage_step', DONE, { given, then }), { a: 'done' })
  goes(await calls(t, 'reviewer', [step('a')], 'voyage_report', { step: 'a', result: 'Done.' }, { given, then }), { a: 'running' })
  for (const [tool, input] of [['voyage_step', DONE], ['voyage_report', { step: 'a', result: 'Done.' }]]) refused(await calls(t, 'engineer', [step('a')], tool, input, { given, then }), /is with reviewer,/)
  // Written again with the same role, the plan takes nothing back that was given out.
  goes(await calls(t, 'reviewer', [step('a')], 'voyage_step', DONE, { given: { a: 'reviewer' }, then: [wrote('first-mate', step('a'))] }), { a: 'done' })
})

test('a result First mate records for someone leaves the step with them', async t => {
  goes(await calls(t, 'engineer', [step('a')], 'voyage_step', DONE, { given: { a: 'first-mate' } }), { a: 'done' })
})

test('what First mate holds and lets go on, or sets going for someone, they can finish', async t => {
  const then = [wrote('first-mate', { ...none, status: 'held' }), wrote('first-mate', none)]
  goes(await calls(t, 'engineer', [none], 'voyage_step', DONE, { by: 'engineer', then }), { a: 'done' })
  refused(await calls(t, 'reviewer', [none], 'voyage_step', DONE, { by: 'engineer', then }), /is with engineer,/)
  goes(await calls(t, 'engineer', [none], 'voyage_step', DONE), { a: 'done' })
})

test('a step First mate takes over is First mate’s to report, though the result before it still waits', async t => {
  const report = { step: 'a', result: 'Done.' }, had = [gave('engineer', 'a', 'engineer')], then = [...had, wrote('first-mate', step('a', { role: 'first-mate' }))]
  goes(await calls(t, 'first-mate', [step('a')], 'voyage_report', report, { then }), { a: 'running' })
  refused(await calls(t, 'engineer', [step('a')], 'voyage_report', report, { then }), /is with first-mate,/)
  // While it is still the engineer's, First mate leaves the result that waits alone.
  refused(await calls(t, 'first-mate', [step('a')], 'voyage_report', report, { then: had }), /is with engineer,/)
})

test('only First mate is told to write the plan', async t => {
  const says = me => calls(t, me, [step('a')], 'initialize')
  assert.match(await says('first-mate'), /ask a quiz only if the answers would change the plan, write the plan,/)
  const others = await says('engineer')
  assert.doesNotMatch(others, /quiz|write the plan/)
  assert.match(others, /First mate writes the plan/)
})
