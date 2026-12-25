'use strict'
// node --test desktop/tests/sent-back-plan.cjs. What the plan says to the owner of a step they sent back, once First mate rewords it.
const { test } = require('node:test'), assert = require('node:assert/strict')
const { conversation: talk } = require('./fixtures/quiz-journal.cjs'), { world, V } = require('./fixtures/quiz-world.cjs')

test('a step he sent back and that is reworded waits for his word on its new words, and isn’t said to have started without it', async () => {
  const w = await world({ asked: false }), a = () => w.quiz().approval
  const add = (kind, body) => { const n = w.entries().length + 1, x = { id: 've_' + n, seq: n, key: 'made-' + n, voyage: V, kind, level: 'recorded', caller: 'agent:first-mate@marlotte', body }; w.put([...w.entries(), x]); return x.id }
  const stands = status => w.put(w.entries().map((x, i, all) => x === all.findLast(y => y.kind === 'plan') ? { ...x, body: { ...x.body, steps: x.body.steps.map((s, n) => n ? s : { ...s, status }) } } : x))
  talk(w.app.host); w.plan(V, ['Send it', 'Write it']); await w.app.idle(); w.app.host.act({ action: 'approve', question: a().open }, V); await w.app.idle(); await w.app.idle()
  const id = w.entries().findLast(x => x.kind === 'plan').body.steps[0].id
  stands('running'); const work = add('assignment', { step: id, holder: { role: 'engineer' } }), back = add('handback', { assignment: work, outcome: 'Sent.' })
  // Reported only, one that is reworded and goes on did start before they approved these words.
  w.plan(V, ['Send it twice', 'Write it'], { ask: false }); stands('running'); await w.app.idle()
  assert.deepEqual([a().revised, a().begun, a().redone], [true, ['Send it twice'], undefined])
  // Waiting, its result is still there: it is done again. The other, which was never started, isn't named.
  w.plan(V, ['Send it twice', 'Write it well'], { ask: false }); await w.app.idle(); assert.deepEqual([a().begun, a().redone, a().again], [undefined, undefined, ['Send it twice']])
  add('return', { assignment: work, handback: back, reason: 'Twice.' })
  for (const status of ['running', 'waiting']) { stands(status); await w.app.idle(); assert.deepEqual([a().revised, !!a().open, a().begun, a().redone], [true, true, undefined, true], status) }
})
