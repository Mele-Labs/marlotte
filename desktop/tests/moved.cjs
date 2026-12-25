'use strict'
// What one change reaches: a long conversation has a card for every Voyage in it, and one answer is about one of them.
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), { join } = require('node:path')
const { between, shown } = require('../moved.cjs')
const { worlds, quiz, conversation } = require('./fixtures/quiz-journal.cjs')
const { TOOL } = require('../quiz.cjs')
const V = 'reminders', OTHER = 'a-day-off'
const base = fs.mkdtempSync('/private/tmp/d21-moved-')
test.after(() => fs.rmSync(base, { recursive: true, force: true }))
const world = worlds(base, V)

test('one answer works out no other Voyage’s card, and the page is given only its own again', async () => {
  const w = await world()
  w.ask(OTHER)
  w.app = w.start(world.TITLED, () => {}, [{ slug: OTHER, title: 'A day off', status: 'open' }]); await w.app.idle()
  const { host } = w.app, out = [], again = [], worked = []
  const lines = shown(() => ({ card: i => { worked.push(i.input?.voyage); return host.card(i) }, given: i => host.given(i) }), i => again.push(i.id))
  // As own-session.cjs joins them.
  let talk
  talk = conversation({ connect: c => host.connect({ ...c, changed: only => lines.changed(talk?.thread ?? [], only) }) })
  for (const voyage of [V, OTHER]) talk.thread.push({ id: voyage, kind: 'tool', at: '2020-01-01T00:00:00Z', name: TOOL, input: { voyage, questions: quiz } })
  for (const i of talk.thread) out.push(lines.given(i).card.quiz.answers)
  assert.deepEqual(out, [[null, null, null], [null, null, null]])
  worked.length = 0
  host.act({ action: 'answer', question: host.view(V).questions[0].entry, pick: 0, words: '' }, V)
  assert.deepEqual([[...new Set(worked)], again], [[V], [V]])
  await w.app.idle(); host.moved([V])
  assert.deepEqual([[...new Set(worked)], [...new Set(again)]], [[V], [V]])
  assert.equal(lines.given(talk.thread[0]).card.quiz.answers[0].state, 'recorded')
  // Nothing else to say, nothing drawn again, whatever may have changed.
  again.length = 0
  host.moved()
  assert.deepEqual(again, [])
  // A Voyage that left the list says so, though nothing was read of it.
  await w.app.list([world.TITLED]); host.moved([V])
  assert.deepEqual([again, lines.given(talk.thread[1]).card.state], [[OTHER], 'gone'])
})
test('a line read between two changes is given again after the second', () => {
  let card = 1
  const again = [], i = { kind: 'you', about: { id: V } }, lines = shown(() => ({ card: () => card, given() {} }), () => again.push(card))
  lines.given(i)
  card = 2; lines.given(i)
  card = 1; lines.changed([i])
  assert.deepEqual(again, [1])
  lines.changed([i])
  assert.deepEqual(again, [1])
})
test('a look at the journal says which Voyages it found otherwise', () => {
  const view = (slug, more) => ({ state: 'ready', read: Math.random(), voyages: [Math.random()], voyage: { slug }, ...more }), rows = (...n) => n.map((through, i) => ({ slug: 'v' + i, through }))
  assert.deepEqual(between(view('v0'), view('v0'), rows(1, 1, 1), rows(1, 1, 1)), [])
  assert.deepEqual(between(view('v0'), view('v0'), rows(1, 1, 1), rows(1, 2, 1)), ['v1'])
  assert.deepEqual(between(view('v0'), view('v0'), rows(1, 1), rows(1, 1, 1)), ['v2'])
  assert.deepEqual(between(view('v0'), view('v0'), rows(1, 1, 1), rows(1, 1)), ['v2'])
  assert.deepEqual(between(view('v0'), view('v0', { steps: [1] }), rows(1), rows(1)), ['v0', 'v0'])
  assert.deepEqual(between(view('v0'), view('v1'), rows(1, 1), rows(1, 1)), ['v0', 'v1'])
  for (const [a, b] of [[null, view('v0')], [view('v0'), { state: 'empty' }], [view('v0'), view('v0', { lost: 'unreachable' })]]) assert.equal(between(a, b, [], []), undefined)
})
