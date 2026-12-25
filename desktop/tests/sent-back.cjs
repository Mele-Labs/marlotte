'use strict'
// node --test desktop/tests/sent-back.cjs. A result the owner sends back goes to its crew member again. The step still says
// running from before, as a real Engineer leaves it when it reports.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { world, MATE, ENGINEER, ONE, TWO } = require('./fixtures/handing-over.cjs')

const last = w => w.crew.engineer.thread.findLast(i => i.keys)?.text
const AGAIN = ['To do: Send the reminder', 'To do: Send the reminder']
// Reported by Engineer, and nothing sent back yet.
async function reported(steps) { const w = world(steps && { steps }); w.approve(); await w.go(); w.does(); await w.go(); return w }

test('sent back after a real Engineer’s report, the step goes to them once, with the owner’s words', async () => {
  const w = await reported()
  assert.equal(w.planOf('tides').body.steps[0].status, 'running')
  w.back('Make it louder.')
  // Until it has gone, nobody is said to have stopped, and the row doesn’t say that it runs.
  assert.deepEqual([w.state(), w.asks()], [['queued', 'giving'], []])
  await w.go(); await w.go(); w.start(); await w.go()
  assert.deepEqual([w.told('engineer'), w.state(), w.asks(), w.assigned.length], [AGAIN, ['running', 'working'], [], 1])
  assert.match(last(w), /The owner sent this back to you\.[\s\S]*Make it louder\./)
  // Setting it running again records nothing, as it is. Reported and sent back once more, it goes once more.
  w.does(); await w.go()
  assert.deepEqual([w.state(), w.told('engineer').length, w.told('first-mate').length], [['running', undefined], 2, 2])
  w.back('Louder still.'); await w.go(); await w.go()
  assert.equal(w.told('engineer').length, 3)
  assert.match(last(w), /Louder still\./); assert.doesNotMatch(last(w), /Make it louder/)
})
test('sent back while they are on another step, it waits for that one, and goes when it is reported', async () => {
  const w = await reported([ONE, TWO])
  assert.equal(w.told('engineer').at(-1), 'To do: Add snooze')
  w.mark('s2', 'running'); w.back('Make it louder.'); await w.go()
  assert.deepEqual([w.state('s1'), w.hand('s1').hand.after, w.told('engineer').length, w.asks()], [['queued', 'queued'], 'Add snooze', 2, []])
  w.does('s2'); await w.go()
  assert.deepEqual([w.told('engineer').length, w.told('engineer').at(-1), w.state('s1')], [3, 'To do: Send the reminder', ['running', 'working']])
})
test('sent back, and the app gone before it went: opened again, it goes once', async () => {
  const w = await reported(), { write } = w.crew.engineer.api
  w.crew.engineer.known = false; w.back('Make it louder.'); w.start(); await w.go()
  assert.deepEqual([w.told('engineer').length, w.state(), w.asks()], [1, ['queued', 'giving'], []])
  // Known again, and killed between the send-back and the message.
  w.crew.engineer.known = true; w.crew.engineer.api.write = async () => { throw Error('the app stopped') }; await w.go()
  w.crew.engineer.api.write = write; w.start(); await w.go(); w.start(); await w.go()
  assert.deepEqual([w.told('engineer'), w.assigned.length], [AGAIN, 1])
})
test('whatever First mate records after the send-back, the step goes once and has the owner’s words', async () => {
  const same = w => w.planOf('tides').body.steps
  const after = {
    'a note': w => w.put('tides', MATE, 'handoff', { from: 'first-mate', next: 'Only the volume.' }),
    'the plan again as it is': w => w.plan(same(w)),
    'the step waiting': w => w.mark('s1', 'waiting', MATE),
    'another step': w => w.plan([...same(w), TWO]),
  }
  for (const [name, does] of Object.entries(after)) for (const first of [true, false]) {
    const w = await reported()
    w.back('Make it louder.'); if (first) does(w); await w.go(); if (!first) does(w); await w.go(); await w.go()
    assert.deepEqual([w.told('engineer'), w.state()], [AGAIN, ['running', 'working']], name)
    assert.match(last(w), /Make it louder\./, name)
    if (first && name === 'a note') assert.match(last(w), /Only the volume\./)
  }
  // Reworded, it is for the owner to approve again.
  const w = await reported()
  w.back('Make it louder.'); w.plan([{ ...ONE, outcome: 'It arrives, loudly.' }]); await w.go()
  assert.deepEqual([w.told('engineer').length, w.asks()], [1, []])
})
test('one they put on hold after the send-back is given with the answer and still with the owner’s words', async () => {
  const w = await reported()
  w.back('Make it louder.'); await w.go()
  w.mark('s1', 'held', ENGINEER, 'tides', 'How loud?'); w.crew.engineer.state = 'idle'; await w.go()
  assert.equal(w.told('first-mate').at(-1), 'Engineer put “Send the reminder” on hold')
  w.put('tides', MATE, 'handoff', { from: 'first-mate', next: 'Twice as loud.' }); w.mark('s1', 'waiting', MATE); await w.go()
  assert.equal(w.told('engineer').length, 3)
  assert.match(last(w), /Make it louder\.[\s\S]*Twice as loud\./)
})
test('a result that First mate made, sent back, goes to whoever has the step, once, as a real order leaves it', async () => {
  for (const status of ['running', 'done']) {
    const w = await reported(); w.crew['first-mate'].state = 'idle'
    const work = w.put('tides', MATE, 'assignment', { step: 's1', holder: { role: 'first-mate' } }); w.put('tides', MATE, 'handback', { assignment: work.id, outcome: 'Settled.' })
    if (status === 'done') w.mark('s1', 'done', MATE)
    w.back('Make it louder.'); await w.go(); await w.go(); w.start(); await w.go(); await w.wait(31_000)
    assert.deepEqual([w.told('engineer'), w.assigned.length, w.state(), w.asks()], [AGAIN, 2, ['running', 'working'], []], status)
    assert.match(last(w), /The owner sent this back to you\.[\s\S]*Make it louder\./)
    w.report(); w.crew.engineer.state = 'idle'; await w.go()
    assert.deepEqual([w.told('engineer').length, w.asks()], [2, []], status)
  }
})
test('sent back by another program, it is First mate’s at first, and then the owner can start it', async () => {
  const w = await reported()
  w.back('Make it louder.'); w.all.tides = w.all.tides.map(({ mine, ...x }) => x.kind === 'return' ? x : { ...x, ...(mine ? { mine } : {}) }); await w.go()
  assert.deepEqual([w.told('engineer').length, w.asks()], [1, []])
  await w.wait(31_000)
  assert.deepEqual([w.told('engineer').length, w.asks().map(a => [a[0], a[3]])], [1, [['still', 'start']]])
  assert.equal(w.h.start(w.hand().hand.start), true); await w.go(); await w.go(); w.start(); await w.go()
  assert.deepEqual([w.told('engineer'), w.state(), w.asks()], [AGAIN, ['running', 'working'], []])
  assert.match(last(w), /Your last result for it was sent back, but not by the owner\./); assert.doesNotMatch(last(w), /The owner sent this back/)
  // Its next result waits for the owner like any other.
  w.does(); await w.go()
  assert.deepEqual([w.state(), w.told('engineer').length, w.asks()], [['running', undefined], 2, []])
})
test('sent back while the owner wants the plan changed, it waits and doesn’t say that it runs', async () => {
  const w = await reported()
  const asked = w.all.tides.findLast(x => x.kind === 'decision'), said = w.put('tides', 'person:owner', 'decision', { ...asked.body, resolution: 'Ask for changes\nLater.' }, { supersedes: asked.id, refs: asked.refs, mine: true, key: 'press-changes' })
  assert.ok(said); w.back('Make it louder.'); await w.go()
  assert.deepEqual([w.told('engineer').length, w.state(), w.asks()], [1, ['waiting', undefined], []])
  w.approve(); await w.go()
  assert.deepEqual([w.told('engineer'), w.state()], [AGAIN, ['running', 'working']])
})
test('sent back after his Stop, it waits for Carry on, and is never said to have been stopped partway', async () => {
  const w = await reported()
  w.crew.engineer.stopped = { after: w.presses }; w.back('Make it louder.'); await w.go()
  assert.deepEqual([w.told('engineer').length, w.state(), w.asks().map(a => [a[0], a[3]])], [1, ['waiting', 'halted'], [['halted', 'start']]])
  assert.equal(w.h.start(w.hand().hand.start), true); await w.go()
  assert.deepEqual([w.told('engineer'), w.state()], [AGAIN, ['running', 'working']])
})
test('asked something else after the send-back, they are on the step only if they began it again', async () => {
  const w = await reported(), { thread } = w.crew.engineer
  w.back('Make it louder.'); await w.go()
  const at = thread.length
  thread.push({ kind: 'you', id: 'x', text: 'What is this?' })
  assert.deepEqual(w.state(), ['waiting', 'stopped'])
  thread.splice(at, 0, { kind: 'tool', name: 'mcp__marlotte__voyage_step', input: { voyage: 'tides', step: 's1', state: 'running' } })
  assert.deepEqual(w.state(), ['running', 'working'])
})
test('First mate’s own step, sent back, isn’t said to be running or stopped', async () => {
  const w = world({ steps: [{ ...ONE, role: 'first-mate' }] })
  w.approve(); w.mark('s1', 'running', MATE)
  const assignment = w.put('tides', MATE, 'assignment', { step: 's1', holder: { role: 'first-mate' } }).id; w.put('tides', MATE, 'handback', { assignment, outcome: 'It arrived.' })
  w.back('Make it louder.')
  assert.equal(w.hand().status, 'waiting')
  await w.wait(31_000)
  assert.deepEqual(w.asks().map(a => a[0]), ['nobody'])
})
test('whatever keeps a step he sent back from going, the owner has a way to move it on', async () => {
  // Without a press it opens their conversation, where the message it stopped on can be sent again.
  const kept = {
    'its session doesn’t start': [w => { w.crew.engineer.api.write = async () => { throw Error('no') } }, 'not-sent', undefined],
    'its conversation can’t be read': [w => { w.crew.engineer.known = false }, 'no-start', 'retry'],
    'he stopped them': [w => { w.crew.engineer.stopped = { after: w.presses } }, 'halted', 'start'],
  }
  for (const [name, [does, kind, press]] of Object.entries(kept)) {
    const w = await reported()
    does(w); w.back('Make it louder.'); await w.go(); await w.wait(31_000); await w.wait(31_000)
    assert.deepEqual(w.asks(), [[kind, 'engineer', 'Send the reminder', press]], name)
  }
})
test('a Voyage that isn’t open says who redoes a step he sent back, as it does open, and Sent back until they are on it', async () => {
  // What its row says from the journal alone: sent back, whoever has it.
  const ROW = { slug: 'tides', activity: { running: 1, done: 0, total: 2, held: 0 }, back: 1 }
  const w = await reported([ONE, TWO]), row = (more, shown) => { const { back, inHand } = w.h.redone({ ...ROW, ...more }, shown); return [back, inHand] }
  w.mark('s2', 'running'); w.back('Make it louder.'); await w.go()
  // They are on the other step, and this one waits for them.
  assert.deepEqual([w.state('s1'), row({ inHand: [{ role: 'engineer' }] })], [['queued', 'queued'], [1, [{ role: 'engineer' }]]])
  w.does('s2'); await w.go()
  assert.deepEqual([w.state('s1'), row()], [['running', 'working'], [undefined, [{ role: 'engineer' }]]])
  // Another one sent back stays said, and the one read whole says itself who has its steps.
  assert.deepEqual(row({ back: 2 }), [1, [{ role: 'engineer' }]]); assert.deepEqual(row({}, 'tides'), [undefined, undefined])
  // Their turn ended and nothing came of it, or it can’t be read: what stays true is that it was sent back.
  w.crew.engineer.state = 'idle'; w.crew.engineer.thread.push({ kind: 'event', event: 'failed', text: 'No.' }); await w.go()
  assert.deepEqual([w.state('s1')[1], row()], ['stopped', [1, undefined]])
  w.crew.engineer.known = false; await w.go()
  assert.deepEqual(row(), [1, undefined])
  assert.deepEqual(w.h.redone({ slug: 'other', back: 1 }), { slug: 'other', back: 1 })
})
test('set waiting by First mate and begun again, or sent back by another program and started by the owner, it says so too', async () => {
  const w = await reported(), row = back => { const { back: left, inHand } = w.h.redone({ slug: 'tides', ...(back ? { back } : {}) }); return [left, inHand] }
  w.back('Make it louder.'); w.mark('s1', 'waiting', MATE); await w.go(); await w.go()
  assert.deepEqual([w.state(), row()], [['running', 'working'], [undefined, [{ role: 'engineer' }]]])
  const o = await reported()
  o.back('Make it louder.'); o.all.tides = o.all.tides.map(({ mine, ...x }) => x.kind === 'return' ? x : { ...x, ...(mine ? { mine } : {}) }); await o.go(); await o.wait(31_000)
  assert.equal(o.h.redone({ slug: 'tides', back: 1 }).back, 1)
  assert.equal(o.h.start(o.hand().hand.start), true); await o.go(); await o.go()
  assert.deepEqual(o.h.redone({ slug: 'tides', back: 1 }), { slug: 'tides', inHand: [{ role: 'engineer' }] })
})
test('two sent back, and one given out again by First mate: the other is still said to be sent back', async () => {
  const acceptance = require('../acceptance.cjs')
  // Set waiting for its crew member to begin again, or given to them anew.
  for (const again of [w => { w.mark('s1', 'waiting', MATE) }, w => { w.put('tides', MATE, 'assignment', { step: 's1', holder: { role: 'engineer' } }) }]) {
    const w = await reported([ONE, TWO])
    w.mark('s2', 'running'); w.does('s2'); await w.go()
    for (const x of w.all.tides.filter(x => x.kind === 'handback')) w.put('tides', 'person:owner', 'return', { handback: x.id, assignment: x.body.assignment, reason: 'Make it louder.' }, { mine: true })
    // The list's own count, from the journal, and the row as the page has it.
    const count = () => acceptance.returned(acceptance.open(w.all.tides, { pressed: x => !!x.mine })), row = () => w.h.redone({ slug: 'tides', ...(count() ? { back: count() } : {}) }).back
    assert.equal(count(), 2)
    again(w); await w.go(); await w.go(); w.mark('s1', 'running'); await w.go()
    assert.deepEqual([count(), w.state('s1'), w.state('s2')[0], row()], [1, ['running', 'working'], 'queued', 1])
  }
})
test('the list the page is given has it', () => {
  assert.match(require('node:fs').readFileSync(require.resolve('../journal.cjs'), 'utf8'), /missions\.on\(rulings\.listed\(view\.voyages\)[^\n]*handover\.redone\(r, view\.voyage\.slug\)/)
})
