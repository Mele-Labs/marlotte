'use strict'
// node --test desktop/tests/put-back.cjs. A step the owner accepted that First mate changes and then puts back.
const { test } = require('node:test'), assert = require('node:assert/strict')
const { carry } = require('../plan-lines.cjs'), acceptance = require('../acceptance.cjs')
const { world, MATE, ENGINEER, ONE } = require('./fixtures/handing-over.cjs')

// `next` as First mate's own tool records it, in one entry.
const write = (w, steps, refs) => { const book = { pressed: x => !!x.mine }, now = steps.map(s => ({ status: 'waiting', ...s })), back = acceptance.restored(w.all.tides, { refs, body: { steps: now } }, book); w.plan(now.map(s => back.find(b => b.id === s.id) ?? s), MATE, 'tides', refs); return back.map(s => s.id) }
test('an accepted step whose words are changed and then put back is accepted again, and never given out twice', async () => {
  const lines = then => carry([], false, { wrong: [{ step: 's1', what: 'It fails', then }] }), A = [ONE, 'Nothing is lost.']
  const gave = w => w.told('engineer').filter(x => x.startsWith('To do')).length, state = w => { const s = w.planOf('tides').body.steps[0]; return [s.status, acceptance.open(w.all.tides, { pressed: x => !!x.mine }).step(s)] }
  for (const [step, then] of [[ONE, 'It is lost.'], [{ ...ONE, title: 'Post the reminder' }, A[1]], [{ ...ONE, outcome: 'It is sent.' }, A[1]]]) {
    const w = world(); w.plan([ONE], MATE, 'tides', lines(A[1])); w.approve(); await w.go()
    w.does(); w.plan([{ ...ONE, status: 'done' }], ENGINEER, 'tides', lines(A[1])); w.accept(); await w.go(); assert.deepEqual([gave(w), state(w)], [1, ['done', true]])
    // Changed: it waits, and nobody is given it. Put back: done at once, so there is nothing to give, approved or not.
    assert.deepEqual(write(w, [step], lines(then)), []); await w.go(); await w.go(); assert.deepEqual([gave(w), state(w)], [1, ['waiting', false]])
    assert.deepEqual(write(w, [ONE], lines(A[1])), ['s1']); assert.deepEqual(state(w), ['done', true]); await w.go(); await w.go(); assert.equal(gave(w), 1)
    assert.deepEqual(acceptance.unapproved(w.all.tides, w.planOf('tides').body.steps, { pressed: x => !!x.mine }), { redone: [], early: [], again: [] })
    w.approve(); await w.go(); await w.go(); assert.deepEqual([gave(w), state(w)], [1, ['done', true]])
    // Also when the owner had approved the change, and it was under way. Other words again are other work.
    write(w, [step], lines(then)); w.approve(); await w.go(); await w.go(); assert.equal(gave(w), 2); w.crew.engineer.state = 'idle'
    if (step.outcome !== ONE.outcome) { assert.deepEqual(write(w, [ONE], lines(A[1])), ['s1']); await w.go(); assert.deepEqual([gave(w), state(w)], [2, ['done', true]]) }
    assert.deepEqual(write(w, [step], lines('Something else.')), [])
  }
  // Set waiting with its words as they were, it is to be done again.
  const w = world(); w.approve(); await w.go(); w.does(); w.mark('s1', 'done'); w.accept(); await w.go(); w.mark('s1', 'waiting', MATE)
  assert.deepEqual(write(w, [ONE]), []); assert.deepEqual(write(w, [{ ...ONE, title: 'Post it' }]), []); assert.deepEqual(write(w, [ONE]), [])
  // One the owner never accepted waits for them as before.
  const other = world(); other.approve(); await other.go(); other.does(); write(other, [{ ...ONE, title: 'Post it' }]); assert.deepEqual(write(other, [ONE]), [])
})
