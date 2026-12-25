'use strict'
// node --test desktop/tests/sitting-left.cjs. Presses that a quit doesn't wait for (closing.cjs): the first is being sent to an
// Engine that says nothing, and others stand behind it. The next start looks the first up and sends the others, each once.
const { test, after } = require('node:test'), assert = require('node:assert/strict')
const fs = require('node:fs'), { join } = require('node:path'), { createHash } = require('node:crypto')
const sitting = require('../sitting.cjs'), journal = require('../journal.cjs'), { QUESTION } = require('../plan-approval.cjs')

const base = fs.realpathSync(fs.mkdtempSync('/private/tmp/d21-left-')), V = 'build', cli = join(base, 'marlotte'), at = '2026-12-16T21:30:00Z'
after(() => fs.rmSync(base, { recursive: true, force: true }))
// Here a record can also hang, until the test is done with it.
fs.writeFileSync(cli, require('./fixtures/sitting-engine.cjs').replace("const data = ", "if (mode === 'hang' && op === 'voyage.record') { fs.writeFileSync(join(home, 'hangs'), ''); while (fs.existsSync(home) && !fs.existsSync(join(home, 'go'))) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 10); process.exit(1) }\nconst data = "), { mode: 0o700 })

let count = 0
function setup(t) {
  const dir = join(base, 'case' + ++count), home = join(dir, 'engine'), state = join(dir, 'sitting'), file = join(home, 'fixture.json')
  fs.mkdirSync(home, { recursive: true, mode: 0o700 }); fs.mkdirSync(state, { mode: 0o700 })
  t.after(() => fs.writeFileSync(join(home, 'go'), ''))
  const row = (seq, kind, body, more) => ({ id: 've_' + seq, seq, voyage: V, kind, body, level: 'recorded', trust: 'asserted', caller: 'agent:first-mate', occurred_at: at, recorded_at: at, key: 'k' + seq, ...more })
  const asks = (seq, question, more) => row(seq, 'decision', { question, status: 'requested', waiting_on: 'owner' }, more), steps = ['a', 'b'].map(id => ({ id, title: 'Step ' + id, status: 'running' }))
  const given = (seq, step) => [row(seq, 'assignment', { step, holder: { role: 'engineer', provider: 'claude' } }), row(seq + 1, 'handback', { assignment: 've_' + seq, outcome: 'Done.', commits: [], claims: [] })]
  const all = [row(1, 'voyage', { title: 'Build', status: 'open', scope: 'ship' }), row(2, 'plan', { revision: 1, steps }), ...given(3, 'a'), ...given(5, 'b'), asks(7, 'Which name?'), asks(8, 'Which day?'), asks(9, QUESTION.question, { refs: [{ kind: 'url', id: 've_2' }] })]
  const voyage = { voyage: V, scope: 'ship', title: 'Build', status: 'open', level: 'recorded', entries: all.length, through: 9, last_recorded_at: at }
  fs.writeFileSync(file, JSON.stringify({ voyages: [voyage], recorded: [], entries: { [V]: all }, briefs: { [V]: { voyage, plan: { entry: 've_2', revision: 1, steps },
    assignments: [3, 5].map((n, i) => ({ entry: 've_' + n, step: 'ab'[i], holder: { role: 'engineer', provider: 'claude' }, level: 'recorded', last_kind: 'handback', last_recorded_at: at })),
    decisions: [7, 8, 9].map(n => ({ entry: 've_' + n, question: all[n - 1].body.question, waiting_on: 'owner' })), handbacks: [4, 6].map(n => ({ entry: 've_' + n, assignment: 've_' + (n - 1), outcome: 'Done.' })), omitted: { steps: 0, assignments: 0, decisions: 0, handbacks: 0 } } } }))
  const binding = { cli, cliHash: createHash('sha256').update(fs.readFileSync(cli)).digest('hex'), home, state, timeout: 60_000 }, data = () => JSON.parse(fs.readFileSync(file, 'utf8'))
  const view = { state: 'ready', voyage: { slug: V, through: 9 }, decisions: [7, 8, 9].map(n => ({ entry: 've_' + n, question: all[n - 1].body.question, options: [], waiting: 'owner' })), steps: [['a', 3], ['b', 5]].map(([id, n]) => ({ id, title: 'Step ' + id, assignment: { entry: 've_' + n, handback: { entry: 've_' + (n + 1) } } })) }
  return { binding, view, data, mode: m => fs.writeFileSync(join(home, 'mode'), m),
    change(how) { const d = data(); how(d.entries[V]); fs.writeFileSync(file, JSON.stringify(d)) },
    open: () => sitting.open(binding, { read: async () => ({ all: data().entries[V], partial: false }), changed() {} }),
    disk: () => Object.fromEntries(JSON.parse(fs.readFileSync(join(state, 'pending.json'), 'utf8')).actions.map(a => [a.target, a.state])),
    records: () => fs.readFileSync(join(home, 'calls.log'), 'utf8').trim().split('\n').map(JSON.parse).filter(c => c.op === 'voyage.record').map(c => c.input.supersedes ?? c.input.body.assignment),
    async hangs() { for (let n = 0; !fs.existsSync(join(home, 'hangs')); n++) { assert.ok(n < 400, 'the first to be sent'); await new Promise(go => setTimeout(go, 25)) } } }
}
const PRESSES = [{ action: 'answer', target: 've_7', answer: 'Marlotte' }, { action: 'answer', target: 've_8', answer: 'Friday' }, { action: 'accept', target: 've_3', judgment: 'Good.', handback: 've_4' }, { action: 'return', target: 've_5', reason: 'Tests are missing.', handback: 've_6' }]
const APPROVE = { action: 'answer', target: 've_9', answer: 'Approve', plan: 've_2' }
/** All pressed, the first hanging, and then the quit. What it left on disk is what a start after it finds. */
async function quit(s, presses) {
  s.mode('hang')
  const one = s.open()
  for (const press of presses) one.act(press, s.view)
  await s.hangs()
  one.leave()
  s.mode('')
}
const states = (s, two) => Object.fromEntries(Object.entries(two.view(s.view)).map(([k, v]) => [k, v.reason ? [v.state, v.reason] : v.state]))

test('those behind the first are held and go at the next start, once each, and the first is looked up', async t => {
  const s = setup(t)
  await quit(s, PRESSES)
  assert.deepEqual(s.disk(), { ve_7: 'sending', ve_8: 'held', ve_3: 'held', ve_5: 'held' })
  assert.deepEqual(s.records(), ['ve_7'])
  const two = s.open()
  assert.deepEqual(states(s, two), { ve_7: 'unknown', ve_8: 'held', ve_3: 'held', ve_5: 'held' })
  for (let n = 0; n < 3; n++) { await two.resume(s.view); await two.idle() }
  assert.deepEqual(s.records(), ['ve_7', 've_8', 've_3', 've_5'], 'the first is never sent again by itself')
  assert.deepEqual(s.data().recorded.map(r => r.supersedes ?? r.kind), ['ve_8', 'acceptance', 'return'])
  assert.deepEqual(states(s, two), { ve_7: ['refused', 'interrupted'], ve_8: 'recorded', ve_3: 'recorded', ve_5: 'recorded' })
})

test('a held one is checked against what they saw: another plan, or a newer result, and it isn’t sent', async t => {
  for (const changed of [false, true]) {
    const s = setup(t)
    await quit(s, [PRESSES[0], APPROVE, PRESSES[2]])
    if (changed) s.change(all => all.push({ ...all[1], id: 've_10', seq: 10, key: 'k10', body: { revision: 2, steps: [{ id: 'a', title: 'Something else', status: 'running' }] } }, { ...all[3], id: 've_11', seq: 11, key: 'k11' }))
    assert.equal(JSON.parse(fs.readFileSync(join(s.binding.state, 'pending.json'), 'utf8')).actions.find(a => a.target === 've_9').input.refs[0].id, 've_2')
    const two = s.open()
    await two.resume(s.view); await two.idle()
    assert.deepEqual(s.records(), changed ? ['ve_7'] : ['ve_7', 've_9', 've_3'])
    const { ve_9: plan, ve_3: result } = states(s, two)
    assert.deepEqual([plan, result], changed ? [['stale', 'plan_replaced'], 'stale'] : ['recorded', 'recorded'])
  }
})

test('one that was still being checked is held too, and isn’t sent after that', async t => {
  const s = setup(t)
  let go
  const one = sitting.open(s.binding, { read: () => new Promise(done => { go = () => done({ all: s.data().entries[V], partial: false }) }), changed() {} })
  one.act(PRESSES[1], s.view)
  await new Promise(setImmediate)
  one.leave()
  go()
  await one.idle()
  assert.deepEqual([s.disk(), fs.existsSync(join(s.binding.home, 'calls.log'))], [{ ve_8: 'held' }, false])
})

test('the journal does this when it closes without waiting, and one that was cut off before is still only looked up', async t => {
  const s = setup(t), start = async () => {
    const handlers = {}, port = await journal.open({ buildPlan: { journal: s.binding } }, (name, fn) => { handlers[name] = fn }, () => {}, { poll: 3600e3 })
    return { port, act: press => handlers['sitting-act'](null, press) }
  }
  s.mode('hang')
  const one = await start()
  for (const press of PRESSES.slice(0, 2)) await one.act(press)
  await s.hangs()
  await one.port.close(false)
  assert.deepEqual(s.disk(), { ve_7: 'sending', ve_8: 'held' })
  s.mode('down')
  const two = await start()
  await two.port.close(false)
  assert.deepEqual(s.disk(), { ve_7: 'sending', ve_8: 'held' }, 'not held for having been cut off')
})
