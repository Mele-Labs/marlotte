'use strict'
// node --test desktop/tests/still-stands.cjs. The one rule for whether a step's newest result still stands: while the step
// says what it said when that result came in, and nobody was told to do it again. Each row is a Voyage whose plan First mate
// changes with its own tools, over a stand-in for the Engine's command, while the crew are handed its steps. So the tool,
// the handover, Accept and the plan's box each answer the same row.
const { test } = require('node:test'), assert = require('node:assert/strict')
const fs = require('node:fs'), { tmpdir } = require('node:os'), { join } = require('node:path'), { Worker } = require('node:worker_threads')
const acceptance = require('../acceptance.cjs'), presses = require('../presses.cjs'), { QUESTION } = require('../plan-approval.cjs')
const { world, MATE, ENGINEER, ONE, TWO, OWNER } = require('./fixtures/handing-over.cjs')

const NEXT = { ...TWO, needs: ['s1'] }, mine = { pressed: x => !!x.mine }
const LINE = then => [{ step: 's1', what: 'It fails', then }]
// What a step is changed to, one part at a time: the change, and what puts it back.
const CHANGES = { title: [{ title: 'Post it' }], outcome: [{ outcome: 'It is sent.' }], line: [{}, 'It is lost.'] }

function voyage(t, one) {
  const dir = fs.mkdtempSync(join(tmpdir(), 'still-stands-')), file = join(dir, 'journal'), cli = join(dir, 'marlotte'), w = world({ steps: [one, NEXT] })
  fs.writeFileSync(cli, `#!${process.execPath}
const fs = require('node:fs'), a = process.argv.slice(2), op = a[2], input = JSON.parse(a[a.indexOf('--input') + 1]), file = ${JSON.stringify(file)}
const all = JSON.parse(fs.readFileSync(file, 'utf8')), caller = { kind: 'agent', binding: 'cb_1', id: 'first-mate@marlotte' }
const say = (ok, more) => { console.log(JSON.stringify({ ok, receipt: { op, caller }, ...more })); process.exit(ok ? 0 : 1) }
if (op === 'voyage.entries') say(true, { result: { entries: all, next_after: null } })
if (op === 'threads.list') say(true, { result: {} })
if (op !== 'voyage.record') say(false, { error: { code: 'not_found', message: 'No.' } })
const seq = all.at(-1).seq + 1, id = 'tool-' + seq
fs.writeFileSync(file, JSON.stringify([...all, { refs: [], ...input, id, seq, recorded_at: new Date().toISOString(), caller: 'agent:' + caller.id }]))
say(true, { result: { id } })
`, { mode: 0o700 })
  const worker = new Worker(require.resolve('../tools-server.cjs'), { workerData: { cli, home: dir, binding: 'cb_1', presses: dir }, env: {} }), waits = new Map()
  worker.on('message', m => m.ask ? worker.postMessage({ said: m.ask, ok: true, result: {} }) : waits.get(m.n)?.(m.reply))
  t.after(async () => { await worker.terminate(); fs.rmSync(dir, { recursive: true, force: true }) })
  let n = 0
  // One of First mate's tools, on the journal as it is. What it records is the journal's from then on.
  w.use = async (name, input) => {
    const about = { id: 'about', seq: 0, voyage: 'tides', kind: 'voyage', caller: MATE, recorded_at: '2026-12-24T00:00:00Z', body: { title: 'Tides', goal: 'Try', status: 'open' } }
    fs.writeFileSync(file, JSON.stringify([about, ...w.all.tides])); fs.writeFileSync(presses.fileIn(dir), w.all.tides.filter(x => x.mine).map(x => presses.proof(x) + '\n').join(''), { mode: 0o600 })
    const at = ++n, reply = await new Promise(go => { waits.set(at, go); worker.postMessage({ n: at, message: { jsonrpc: '2.0', id: at, method: 'tools/call', params: { name, arguments: { voyage: 'tides', ...input } } } }) })
    assert.ok(!reply.result.isError, name + ': ' + reply.result.content[0].text)
    const now = JSON.parse(fs.readFileSync(file, 'utf8')).slice(1); w.all.tides = [...w.all.tides, ...now.slice(w.all.tides.length)]
    return JSON.parse(reply.result.content[0].text)
  }
  const words = ({ id, title, outcome, role, needs }) => ({ id, title, outcome, role, ...(needs ? { needs } : {}) })
  return Object.assign(w, {
    // The plan with its first step as `one` changed, or put back.
    to: (more = {}, then = 'It is kept.') => w.use('voyage_plan', { steps: [words({ ...one, ...more }), words(NEXT)], wrong: LINE(then) }),
    drop: () => w.use('voyage_plan', { steps: [{ ...words(NEXT), needs: [] }], wrong: [] }),
    state: (state, why) => w.use('voyage_step', { step: 's1', state, ...(why ? { why } : {}) }),
    async yes() { w.approve(); await w.go(); await w.go() },
    no() { const asked = w.all.tides.findLast(x => x.kind === 'decision' && x.body.status === 'requested'); w.put('tides', OWNER, 'decision', { question: QUESTION.question, status: 'resolved', resolution: 'Ask for changes\nNo.' }, { supersedes: asked.id, refs: asked.refs, mine: true, key: 'press-no' + ++n }) },
    // First mate's own result.
    async own() { await w.state('running'); await w.use('voyage_report', { step: 's1', result: 'It arrived.' }) },
    // What each of them says of the first step now: the plan, Accept, how often it was given out, and whether the next goes.
    async stands() {
      await w.go(); await w.go()
      const work = acceptance.open(w.all.tides, mine), s = work.plan.body.steps.find(s => s.id === 's1'), box = acceptance.unapproved(w.all.tides, work.plan.body.steps, mine)
      const accept = work.step(s) ? 'accepted' : work.waiting().some(x => x.title === s.title) ? 'waits' : work.redo(s) ?? 'none'
      if (accept === 'accepted') assert.ok(![...box.early, ...box.again].includes(s.title), 'and the plan’s box doesn’t say otherwise')
      const told = w.told('engineer')
      return [s.status, accept, told.filter(x => x === `To do: ${s.title}` || /^To do: (Send the reminder|Post it)$/.test(x)).length, told.includes('To do: Add snooze')]
    },
  })
}
const OWN = { ...ONE, role: 'first-mate' }, reported = async w => { w.does(); await w.go() }, taken = async w => { await reported(w); w.accept() }
const there = c => async w => { await w.to(...c); assert.ok(!['accepted', 'waits'].includes((await w.stands())[1]), 'changed, it is nobody’s to accept'); await w.to() }
const PAST = status => w => w.plan(w.planOf('tides').body.steps.map(s => s.id === 's1' ? { ...s, title: 'Post it', status } : s), MATE, 'tides', w.planOf('tides').refs)

// Each row: what happens to a step that was approved and given out, then the state it has, what Accept says, how often it was
// given out, and whether the step that needs it has gone.
const ROWS = [
  ...Object.entries(CHANGES).flatMap(([part, c]) => [
    [`a result that waits, its ${part} changed and put back`, [reported, there(c)], ['running', 'waits', 1, false]],
    [`one they accepted, its ${part} changed and put back`, [taken, w => w.state('done'), there(c)], ['done', 'accepted', 1, true]],
  ]),
  ['accepted while the plan still said it was under way', [taken, there(CHANGES.title)], ['running', 'accepted', 1, true]],
  ['two changes in a row, and then put back', [taken, w => w.to({ title: 'Post it' }), w => w.to({ outcome: 'It is sent.' }), w => w.to()], ['running', 'accepted', 1, true]],
  ['changed twice, and not put back', [taken, w => w.to({ title: 'Post it' }), w => w.to({ outcome: 'It is sent.' })], ['waiting', 'plan', 1, false]],
  ['put back once, changed again', [taken, w => w.to({ title: 'Post it' }), w => w.to(), w => w.to({ title: 'Post it' })], ['waiting', 'plan', 1, false]],
  ['one that failed', [reported, w => w.mark('s1', 'failed'), there(CHANGES.outcome)], ['failed', 'waits', 1, false]],
  ['one that failed after they accepted it', [taken, w => w.mark('s1', 'failed'), there(CHANGES.outcome)], ['failed', 'none', 1, false]],
  ['one on hold', [reported, w => w.state('held', 'It waits for a key.'), w => w.use('voyage_plan', { steps: [{ ...ONE, title: 'Post it', state: 'held', why: 'It waits.' }, NEXT] }), w => w.use('voyage_plan', { steps: [{ ...ONE, state: 'held', why: 'It waits.' }, NEXT] })], ['held', 'waits', 1, false]],
  ['one on hold and let go on', [reported, w => w.state('held', 'It waits for a key.'), w => w.state('waiting')], ['waiting', 'none', 2, false]],
  ['let go on, and then changed and put back', [taken, w => w.state('held', 'It waits for a key.'), w => w.state('waiting'), there(CHANGES.outcome)], ['waiting', 'none', 2, false]],
  ['a result on a step that never was under way', [w => w.report(), w => { w.crew.engineer.state = 'idle' }, there(CHANGES.title)], ['waiting', 'waits', 1, false]],
  ['the same, accepted', [w => w.report(), w => { w.crew.engineer.state = 'idle' }, w => w.accept(), there(CHANGES.title)], ['waiting', 'accepted', 1, true]],
  ['sent back, then changed and put back', [reported, w => w.back('Shorter'), w => w.to({ title: 'Post it' }), w => w.to()], ['waiting', 'none', 2, false]],
  ['set waiting on purpose', [taken, w => w.state('done'), w => w.state('waiting')], ['waiting', 'none', 2, false]],
  ['set waiting on purpose, then changed and put back', [taken, w => w.state('done'), w => w.state('waiting'), w => w.to({ title: 'Post it' }), w => w.to()], ['waiting', 'none', 2, false]],
  ['a change they refused, put back', [taken, w => w.to({ title: 'Post it' }), w => w.no(), w => w.to()], ['running', 'accepted', 1, false], ['running', 'accepted', 1, true]],
  ['dropped and added again', [taken, w => w.drop(), w => w.to()], ['waiting', 'accepted', 1, true]],
  ['dropped with their yes, and added again', [taken, w => w.drop(), w => { w.crew.engineer.state = 'working' }, w => w.approve(), w => w.to()], ['waiting', 'plan', 1, false], ['waiting', 'accepted', 1, true]],
  // Recorded past voyage_plan, which would have set it waiting: the result is still the owner's to judge, for the new words.
  ['reworded by a plan that leaves it done', [taken, w => w.state('done'), PAST('done')], ['done', 'waits', 1, false]],
  ['reworded while it is done, and accepted for that', [taken, w => w.state('done'), PAST('done'), w => w.accept()], ['done', 'accepted', 1, true]],
  ['reworded while it is done, accepted for that, and put back', [taken, w => w.state('done'), PAST('done'), w => w.accept(), w => w.to()], ['done', 'waits', 1, false]],
  ['reworded while it is under way', [reported, PAST('running')], ['running', 'waits', 1, false]],
  // Being told to do it again ends when it is marked done, with nothing newer reported.
  ['begun again and marked done', [reported, w => w.state('done'), w => w.mark('s1', 'running'), w => w.mark('s1', 'done')], ['done', 'waits', 1, false]],
  ['accepted, begun again and marked done', [taken, w => w.state('done'), w => w.mark('s1', 'running'), w => w.mark('s1', 'done')], ['done', 'accepted', 1, true]],
  ['begun again, marked done, and begun once more', [taken, w => w.state('done'), w => w.mark('s1', 'running'), w => w.mark('s1', 'done'), w => w.mark('s1', 'running')], ['running', 'again', 1, false]],
  // They said no to that result, so nothing but a new one ends that, and whoever marks it done is told.
  ['sent back, and marked done with nothing new', [reported, w => w.back('Shorter'), async w => assert.match((await w.state('done')).needs_report, /was sent back.*voyage_report/)], ['done', 'none', 1, false]],
  // They approved the change, so putting it back is theirs to approve, and then the old result stands.
  ['a change they approved that nobody had begun, put back', [taken, w => w.to({ title: 'Post it' }), w => w.approve(), w => w.to()], ['waiting', 'plan', 1, false], ['waiting', 'accepted', 1, true]],
  ['the same of a result that waits', [reported, w => w.to({ title: 'Post it' }), w => w.approve(), w => w.to()], ['waiting', 'plan', 1, false], ['waiting', 'waits', 1, false]],
  ['a change they approved that was given out, put back', [taken, w => w.to({ outcome: 'It is sent.' }), w => w.yes(), w => w.to()], ['waiting', 'none', 2, false], ['waiting', 'none', 3, false]],
  ['by mail, then by text, then by mail', [taken, w => w.to({ outcome: 'By text.' }), w => w.yes(), taken, w => w.to()], ['waiting', 'plan', 2, false], ['waiting', 'none', 3, false]],
  ['First mate’s own, being done again', [w => w.own(), w => w.accept(), w => w.state('done'), w => w.state('running'), there(CHANGES.title)], ['running', 'again', 0, false], undefined, OWN],
  ['First mate’s own, begun again for new words they approved', [w => w.own(), w => w.state('done'), w => w.to({ title: 'Post it' }), w => w.approve(), w => w.state('running')], ['running', 'now', 0, false], undefined, OWN],
  ['the same, and done with nothing reported', [w => w.own(), w => w.accept(), w => w.state('done'), w => w.to({ title: 'Post it' }), w => w.approve(), w => w.state('running'), w => w.state('done')], ['done', 'waits', 0, false], undefined, OWN],
  ['First mate’s own, reported', [w => w.own(), there(CHANGES.outcome)], ['running', 'waits', 0, false], undefined, OWN],
  ['First mate’s own, under way with nothing reported', [w => w.state('running'), w => w.to({ title: 'Post it' }), w => w.to()], ['running', 'none', 0, false], undefined, OWN],
]
for (const [name, does, now, after, one = ONE] of ROWS) test(name, async t => {
  const w = voyage(t, one); await w.to(); await w.yes()
  for (const act of does) await act(w)
  assert.deepEqual(await w.stands(), now)
  if (after) { await w.yes(); assert.deepEqual(await w.stands(), after, 'once they approve it') }
})
// Two steps that say the same. What happens to one is nothing to the other, whichever comes first.
for (const first of [true, false]) test(`the Accept on one of two steps that say the same stands when the ${first ? 'first' : 'second'} changes`, async () => {
  const s = { title: 'Post it', outcome: 'It arrives.', role: 'first-mate' }, a = { ...s, id: 's1' }, b = { ...s, id: 's2' }, w = world({ steps: [a, b] }), [kept, other] = first ? [b, a] : [a, b]
  w.approve()
  for (const { id } of [a, b]) { const work = w.put('tides', MATE, 'assignment', { step: id, holder: { role: 'first-mate' } }); w.mark(id, 'running', MATE); w.put('tides', MATE, 'handback', { assignment: work.id, outcome: 'It arrived.' }); w.accept(id) }
  const lines = [{ kind: 'url', id: `marlotte:wrong/${other.id}/${encodeURIComponent('It fails\nIt is lost.')}` }]
  w.plan([a, b].map(s => ({ ...s, status: s === kept ? 'running' : 'waiting' })), MATE, 'tides', lines)
  const work = acceptance.open(w.all.tides, mine), of = ({ id }) => work.plan.body.steps.find(s => s.id === id)
  assert.deepEqual([work.step(of(kept)), work.step(of(other)), work.settled(work.deciding(kept.id).id, acceptance.asks(kept)), work.settled(work.deciding(other.id).id, acceptance.asks(other))], [true, false, true, false])
})
