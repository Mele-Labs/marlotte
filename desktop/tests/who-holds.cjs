'use strict'
// Who may say where a step stands, through the real tools as a session calls them. Only First mate, or the owner in the
// app, puts a step on hold or lets it go on, and another crew member marks only its own. Only the Engine's command is a
// stand-in: it keeps a journal and answers as the role that asks.
const test = require('node:test'), assert = require('node:assert/strict')
const fs = require('node:fs'), os = require('node:os'), path = require('node:path')
const { Worker } = require('node:worker_threads')
const hold = require('../plan-hold.cjs'), approval = require('../plan-approval.cjs'), presses = require('../presses.cjs')

const WHY = 'The owner changed a decision, so this may not be needed.'
const step = (id, more) => ({ id, title: 'Step ' + id, outcome: `You see ${id}.`, role: 'engineer', status: 'running', ...more })
const said = s => ({ id: s.id, title: s.title, outcome: s.outcome, role: s.role })
// Calls one tool on a plan of these steps, which the owner approved, so that nothing is refused for want of that. `by` wrote the plan, and `given` says who has a step, by its id.
async function calls(t, me, steps, tool, input, { by = 'first-mate', given = {}, why = WHY } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'who-holds-')), cli = path.join(dir, 'marlotte'), file = path.join(dir, 'journal')
  const entry = (seq, kind, body, more) => ({ id: 'e' + seq, seq, kind, level: 'recorded', recorded_at: '2026-12-24T00:00:00Z', caller: `agent:${by}@demo`, body, refs: [], ...more })
  const refs = hold.carry([], steps, Object.fromEntries(steps.filter(s => s.status === 'held').map(s => [s.id, why])))
  const { question, choices } = approval.QUESTION, plan = { refs: [{ kind: 'url', id: 'e2' }] }
  const yes = entry(4, 'decision', { question, status: 'resolved', resolution: approval.APPROVE }, { ...plan, supersedes: 'e3', key: 'k4', caller: 'person:owner' })
  fs.writeFileSync(presses.fileIn(dir), presses.proof(yes) + '\n', { mode: 0o600 })
  fs.writeFileSync(file, JSON.stringify([entry(1, 'voyage', { title: 'Tides', goal: 'Try', status: 'open' }), entry(2, 'plan', { revision: 1, steps }, { refs }),
    entry(3, 'decision', { question, options: choices.map(c => c.choice), status: 'requested', waiting_on: 'owner' }, { ...plan, caller: 'agent:first-mate@demo' }), yes,
    ...Object.entries(given).map(([id, role], n) => entry(5 + n, 'assignment', { step: id, holder: { role } }, { caller: 'agent:first-mate@demo' }))]))
  fs.writeFileSync(cli, `#!${process.execPath}
const fs = require('node:fs'), a = process.argv.slice(2), op = a[2], input = JSON.parse(a[a.indexOf('--input') + 1]), file = ${JSON.stringify(file)}
const all = JSON.parse(fs.readFileSync(file, 'utf8')), caller = { kind: 'agent', binding: 'cb_1', id: '${me}@demo' }
const say = (ok, more) => { console.log(JSON.stringify({ ok, receipt: { op, caller }, ...more })); process.exit(ok ? 0 : 1) }
if (op === 'voyage.entries') say(true, { result: { entries: all, next_after: null } })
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
    worker.postMessage({ n: 1, message: { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: tool, arguments: { voyage: 'tides', ...input } } } })
  })
  const plans = JSON.parse(fs.readFileSync(file, 'utf8')).filter(x => x.kind === 'plan')
  return { failed: !!reply.result.isError, text: reply.result.content[0].text, plans: plans.length, now: Object.fromEntries(plans.at(-1).body.steps.map(s => [s.id, s.status])) }
}
const goes = (got, now) => { assert.equal(got.failed, false, got.text); assert.deepEqual(got.now, now) }
const refused = (got, words) => { assert.equal(got.failed, true, 'it went through: ' + got.text); assert.match(got.text, words); assert.equal(got.plans, 1, 'nothing is recorded') }
const HOLDS = /Only First mate puts a step on hold or lets it go on/

test('First mate holds a step and lets it go on, whoever has it', async t => {
  goes(await calls(t, 'first-mate', [step('a')], 'voyage_step', { step: 'a', state: 'held', why: WHY }, { given: { a: 'engineer' } }), { a: 'held' })
  goes(await calls(t, 'first-mate', [step('a', { status: 'held' })], 'voyage_step', { step: 'a', state: 'running' }), { a: 'running' })
})

test('no other crew member holds a step, not even its own', async t => {
  for (const s of [step('a'), step('a', { role: 'first-mate' })]) refused(await calls(t, 'engineer', [s], 'voyage_step', { step: 'a', state: 'held', why: WHY }), HOLDS)
})

test('no other crew member starts, ends or rewrites the reason for what First mate held', async t => {
  const held = [step('a', { status: 'held' })], given = { a: 'engineer' }
  for (const state of ['running', 'queued', 'waiting', 'done', 'failed']) refused(await calls(t, 'engineer', held, 'voyage_step', { step: 'a', state }, { given }), HOLDS)
  refused(await calls(t, 'engineer', held, 'voyage_step', { step: 'a', state: 'held', why: 'Something else.' }, { given }), HOLDS)
})

test('nor by writing the plan again: holding, letting go, or leaving the held step out', async t => {
  const a = step('a', { status: 'held' }), b = step('b', { status: 'waiting' })
  refused(await calls(t, 'engineer', [a, b], 'voyage_plan', { steps: [{ ...said(a), state: 'waiting' }, said(b)] }), HOLDS)
  refused(await calls(t, 'engineer', [a, b], 'voyage_plan', { steps: [said(a), { ...said(b), state: 'held' }] }), HOLDS)
  refused(await calls(t, 'engineer', [a, b], 'voyage_plan', { steps: [said(b)] }), HOLDS)
  // Other changes to the plan leave the hold as it is.
  goes(await calls(t, 'engineer', [a, b], 'voyage_plan', { steps: [said(a), { ...said(b), outcome: 'You see more of b.' }] }), { a: 'held', b: 'waiting' })
})

test('a crew member marks its own step: given to it, for its role, or begun by it', async t => {
  for (const role of ['engineer', 'Engineer']) goes(await calls(t, 'engineer', [step('a', { role })], 'voyage_step', { step: 'a', state: 'done' }), { a: 'done' })
  goes(await calls(t, 'engineer', [step('a', { role: 'reviewer' })], 'voyage_step', { step: 'a', state: 'done' }, { given: { a: 'engineer' } }), { a: 'done' })
  goes(await calls(t, 'engineer', [step('a', { role: undefined })], 'voyage_step', { step: 'a', state: 'done' }, { by: 'engineer' }), { a: 'done' })
  goes(await calls(t, 'engineer', [step('a', { role: undefined, status: 'waiting' })], 'voyage_plan', { steps: [{ id: 'a', title: 'Step a', outcome: 'You see a.' }] }), { a: 'waiting' })
})

test('and never another one’s, by either tool', async t => {
  const other = /is with (reviewer|first-mate), who marks where it stands/
  refused(await calls(t, 'engineer', [step('a', { role: 'reviewer' })], 'voyage_step', { step: 'a', state: 'done' }), other)
  refused(await calls(t, 'engineer', [step('a')], 'voyage_step', { step: 'a', state: 'done' }, { given: { a: 'reviewer' } }), other)
  refused(await calls(t, 'engineer', [step('a', { role: undefined })], 'voyage_step', { step: 'a', state: 'done' }), other)
  const b = step('b', { role: 'reviewer' })
  refused(await calls(t, 'engineer', [step('a'), b], 'voyage_plan', { steps: [said(step('a')), { ...said(b), state: 'waiting' }] }), other)
})
