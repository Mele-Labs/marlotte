'use strict'
// node --test desktop/tests/going.cjs. The presses that let the crew start, on record from the press itself.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs'), { join } = require('node:path')
const { conversation: talk } = require('./fixtures/quiz-journal.cjs')
const { world, V } = require('./fixtures/quiz-world.cjs')

test('Approve pressed here lets the crew start; one an earlier build took doesn’t, though it is recorded by this one', async () => {
  const presses = require('../presses.cjs')
  for (const early of [false, true]) {
    const w = await world({ asked: false }), file = join(w.state, 'presses-v1.jsonl'); talk(w.app.host)
    const may = () => presses.parse(fs.readFileSync(file, 'utf8')).goes(w.given().at(-1))
    w.plan(V, ['Send it']); await w.app.idle()
    w.app.host.act({ action: 'change', question: w.quiz().approval.open, words: 'Use email.' }, V); await w.app.idle()
    assert.deepEqual(may(), [])
    w.plan(V, ['Email it']); await w.app.idle()
    if (early) w.mode('down')
    w.app.host.act({ action: 'approve', question: w.quiz().approval.open }, V); await w.app.idle()
    // As the earlier build left it: the press and its proof, and nothing of the crew.
    if (early) { fs.writeFileSync(file, fs.readFileSync(file, 'utf8').split('\n').filter(l => !l.startsWith('["go"')).join('\n')); w.mode('') }
    await w.restart(); talk(w.app.host); await w.app.resume(); await w.app.idle()
    assert.deepEqual([w.given().at(-1).body.resolution, may().map(g => [g.step, Date.now() - Date.parse(g.at) < 60_000])], ['Approve', early ? [] : [[null, true]]])
    assert.equal(presses.read(w.state)(w.given().at(-1)), true)
  }
})
test('how many presses let a step go on, in all and by a time', () => {
  const presses = require('../presses.cjs'), at = n => `2026-12-24T10:0${n}:00.000Z`, book = presses.parse([1, 2, 3].map(n => JSON.stringify(['go', 'k' + n % 2, null, at(n)]) + '\n').join(''))
  assert.deepEqual([undefined, at(0), at(2), at(9)].map(book.latest), [3, 0, 2, 3])
})
