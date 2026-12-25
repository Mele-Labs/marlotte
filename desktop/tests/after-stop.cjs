'use strict'
// node --test desktop/tests/after-stop.cjs. What waits for First mate once the owner has stopped it.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { conversation: talk } = require('./fixtures/quiz-journal.cjs')
const { world } = require('./fixtures/quiz-world.cjs')

test('after a Stop the answers to a quiz wait and say so, and go once it is over', async () => {
  const w = await world(), t = talk(w.app.host); t.stopped = { after: 0 }
  await w.answer(0, 0); await w.answer(1, 1); await w.answer(2, 0)
  assert.deepEqual([t.tries, w.quiz().unsent], [0, true])
  t.stopped = undefined; w.app.host.follow(); await w.app.idle()
  assert.deepEqual([t.tries, w.quiz().unsent], [1, undefined])
})
