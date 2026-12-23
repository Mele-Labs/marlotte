'use strict'
// node --test desktop/tests/quiz.cjs. The quiz's records, over a stand-in CLI that keeps entries by
// idempotency key as the Engine does. The questions here are made up; the product never makes one up.
const { test, after } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs'), vm = require('node:vm')
const { tmpdir } = require('node:os')
const { join } = require('node:path')
const { open, check } = require('../quiz.cjs')
const { quiz, journal } = require('./fixtures/quiz-journal.cjs')

const base = fs.realpathSync(fs.mkdtempSync(join(tmpdir(), 'quiz-')))
after(() => fs.rmSync(base, { recursive: true, force: true }))
const V = 'reminders'
let n = 0
function world() {
  const dir = join(base, String(n++))
  fs.mkdirSync(dir)
  const j = journal(dir), start = () => open(j.binding, { read: j.read, changed() {} })
  const host = start(), id = host.offer(V, quiz, 'reply-1')
  const answer = (h, question, picks, words = '') => { h.act({ action: 'answer', quiz: id, question, picks, words }, V); return h.idle() }
  return { ...j, start, host, id, answer, skip: (h, question) => h.act({ action: 'skip', quiz: id, question }, V) }
}
const states = h => h.view(V).answers.map(a => a && (a.skipped ? 'skipped' : a.state))

test('an answer is one resolved decision with its question, and a skip records nothing', async () => {
  const w = world()
  await w.answer(w.host, 0, [0])
  await w.answer(w.host, 1, [], 'Email. Then the lock screen... later')
  w.skip(w.host, 2)
  const [a, b, ...rest] = w.entries()
  assert.equal(rest.length, 0)
  assert.deepEqual([a.kind, a.caller, a.body.question, a.body.resolution, a.body.status, a.body.recommendation],
    ['decision', 'person:owner', 'Who should get a reminder?', 'Everyone with a class', 'resolved', 'Everyone with a class'])
  assert.equal(b.body.resolution, 'Email. Then the lock screen... later', 'the owner’s words are kept as written')
  assert.deepEqual(states(w.host), ['recorded', 'recorded', 'skipped'])
  const { done, answers } = w.host.answers(V)
  assert.deepEqual([done, answers[2]], [true, { question: 'Which classes should send one?', skipped: true }])
})
test('several picks and added words are one answer', async () => {
  const w = world()
  await w.answer(w.host, 2, [1, 0], 'Not in August')
  assert.equal(w.entries()[0].body.resolution, 'Weekly classes; Workshops. Not in August')
})
test('a changed answer supersedes the first, and the same answer again records nothing', async () => {
  const w = world()
  await w.answer(w.host, 0, [0]); await w.answer(w.host, 0, [0]); await w.answer(w.host, 0, [1])
  const [first, second, ...rest] = w.entries()
  assert.deepEqual([rest.length, second.supersedes, second.body.resolution], [0, first.id, 'Only people who ask'])
})
test('a skipped question can be answered later, and an answered one can’t be skipped', async () => {
  const w = world()
  w.skip(w.host, 0)
  await w.answer(w.host, 0, [1])
  w.skip(w.host, 0)
  assert.deepEqual([w.entries().length, states(w.host)[0]], [1, 'recorded'])
})
test('a quiz left halfway is there after a restart, and the same reply read again adds nothing', async () => {
  const w = world()
  await w.answer(w.host, 0, [0]); w.skip(w.host, 1)
  const again = w.start()
  assert.equal(again.offer(V, quiz, 'reply-1'), w.id)
  assert.deepEqual(states(again), ['recorded', 'skipped', null])
  await again.resume()
  assert.equal(w.entries().length, 1)
})
test('a reply lost after the record lands is found by its key, before and after a restart', async () => {
  for (const restart of [false, true]) {
    const w = world()
    w.mode('lost'); await w.answer(w.host, 0, [0])
    assert.deepEqual([w.entries().length, states(w.host)[0]], [1, 'waiting'])
    w.mode('')
    const h = restart ? w.start() : w.host
    await h.resume(); await h.resume()
    assert.deepEqual([w.entries().length, states(h)[0]], [1, 'recorded'])
  }
})
test('changed while the first outcome is unknown, the first settles before the change goes', async () => {
  const w = world()
  w.mode('lost'); await w.answer(w.host, 0, [0]); await w.answer(w.host, 0, [1])
  w.mode(''); await w.host.resume()
  const [first, second, ...rest] = w.entries()
  assert.deepEqual([rest.length, second.supersedes, second.body.resolution], [0, first.id, 'Only people who ask'])
})
test('with the Engine away an answer is kept, over a restart, and recorded once it is back', async () => {
  const w = world()
  w.mode('down'); await w.answer(w.host, 0, [0])
  const h = w.start()
  await h.resume()
  assert.deepEqual([w.entries().length, states(h)[0]], [0, 'waiting'])
  w.mode(''); await h.resume()
  assert.deepEqual([w.entries().length, states(h)[0]], [1, 'recorded'])
})
test('a copy of the app that lost its own file finds the answers in the journal', async () => {
  const w = world()
  await w.answer(w.host, 0, [0]); await w.answer(w.host, 1, [], 'By post')
  fs.rmSync(join(w.binding.state, 'quiz.json'))
  const h = w.start()
  h.offer(V, quiz, 'reply-1')
  await w.answer(h, 0, [1])
  assert.deepEqual(states(h), ['recorded', 'recorded', null])
  assert.deepEqual([w.entries().length, w.entries()[2].supersedes, h.view(V).answers[1].words], [3, w.entries()[0].id, 'By post'])
})
test('an answer replaced somewhere else says so', async () => {
  const w = world()
  await w.answer(w.host, 0, [0])
  const all = w.entries()
  fs.writeFileSync(join(w.binding.home, 'entries.json'), JSON.stringify([...all, { ...all[0], id: 've_other', key: 'other', supersedes: all[0].id }]))
  await w.answer(w.host, 0, [1])
  assert.deepEqual([w.entries().length, w.host.view(V).answers[0].state, w.host.view(V).answers[0].reason], [2, 'refused', 'already_superseded'])
})
test('an answer that can’t be written down isn’t taken', () => {
  const w = world()
  fs.chmodSync(w.binding.state, 0o500)
  try { assert.throws(() => w.host.act({ action: 'answer', quiz: w.id, question: 0, picks: [0], words: '' }, V), require('../sitting.cjs').Unsaved) } finally { fs.chmodSync(w.binding.state, 0o700) }
  assert.deepEqual([states(w.host)[0], w.entries().length], [null, 0])
})
test('a press the quiz doesn’t offer is refused', () => {
  const w = world(), act = r => () => w.host.act({ action: 'answer', quiz: w.id, question: 0, picks: [], words: '', ...r }, V)
  for (const r of [{}, { picks: [9] }, { picks: [0, 1] }, { picks: [0], words: 'both' }, { picks: ['0'] }, { question: 3, picks: [0] }, { quiz: 'other', picks: [0] }, { words: '\ud800' }, { action: 'approve', picks: [0] }]) assert.throws(act(r), JSON.stringify(r))
  assert.throws(act({ words: 'é'.repeat(1001) }), require('../sitting.cjs').TooLong)
  assert.throws(act({ words: '\u0001'.repeat(1000) + 'x' }), require('../sitting.cjs').TooLong, 'too long once written as JSON')
  assert.equal(w.entries().length, 0)
})
test('First mate’s words are bounded, one line, and without hidden characters', () => {
  const one = q => ({ questions: [{ question: 'Q?', choices: [{ choice: 'A' }, { choice: 'B' }], ...q }] })
  const [q] = check(one({ question: 'Pay\u202e\u0007 now\n\nplease?\u200b', why: 'w'.repeat(900), extra: '<b>' }))
  assert.equal(q.question, 'Pay now please?')
  assert.ok(Buffer.byteLength(q.why) <= 400 && q.why.endsWith('…'))
  assert.equal(q.extra, undefined)
  for (const bad of [undefined, null, 'x', {}, { questions: [] }, { questions: Array(6).fill(quiz.questions[0]) }, { questions: [null] }, one({ question: '\u200b' }), one({ question: 'q'.repeat(301) }),
    one({ choices: [{ choice: 'A' }] }), one({ choices: Array.from({ length: 7 }, (_, i) => ({ choice: 'c' + i })) }), one({ choices: [{ choice: 'A' }, { choice: ' a\u200b' }] }),
    one({ choices: [{ choice: 'A' }, null] }), one({ choices: [{ choice: 'A' }, { choice: 'b'.repeat(161) }] })]) assert.equal(check(bad), undefined, JSON.stringify(bad)?.slice(0, 80))
  assert.ok(!check(one({ choices: [{ choice: 'A', recommended: true }, { choice: 'B', recommended: true }] }))[0].choices.some(c => c.recommended), 'two recommendations are none')
})
test('nothing offers a quiz until First mate can be asked for one', async () => {
  const w = world(), other = 'elsewhere', asked = []
  assert.equal(w.host.view(other), undefined)
  assert.equal(await w.host.startQuiz(other), false)
  w.host.connect(async (...x) => { asked.push(x) })
  assert.deepEqual(w.host.view(other), { ask: true })
  assert.equal(await w.host.startQuiz(other), true)
  assert.equal(asked[0][0], other)
  assert.ok(check(JSON.parse(/\{"questions".*\}\]\}/.exec(asked[0][1])[0])), 'the shape First mate is told to write is one that is read')
})
test('a quiz request leaves the page only on a real press, once', async () => {
  const on = { click: [], keydown: [] }, sent = [], timers = [], out = {}
  vm.runInNewContext(['preload.cjs', 'inspection-preload.cjs'].map(f => fs.readFileSync(join(__dirname, '..', f), 'utf8')).join('\n'), {
    require: () => ({ contextBridge: { exposeInMainWorld: (k, v) => { out[k] = v } }, ipcRenderer: { invoke: (...x) => { sent.push(x); return Promise.resolve(true) }, on() {}, removeListener() {} } }),
    process: { argv: ['--operator-view', '--journal-view', '--journal-only'] }, window: { addEventListener: (t, f) => on[t]?.push(f) }, document: {}, setTimeout: f => timers.push(f), performance, Promise, Error })
  const fire = (type, e, hit) => on[type].forEach(f => f({ target: { closest: s => s === hit ? { dataset: {} } : null }, ...e }))
  const button = 'button[data-quiz-press]:enabled', ask = () => out.offlineVoyage.quiz({ action: 'skip' })
  assert.equal(await ask(), false)
  fire('click', { isTrusted: false }, button); assert.equal(await ask(), false)
  fire('click', { isTrusted: true }, button); assert.equal(await ask(), true); assert.equal(await ask(), false)
  fire('keydown', { isTrusted: true, key: 'Enter', metaKey: true }, '[data-quiz]')
  // The page's own click(), made from that key, doesn't take the permit away.
  fire('click', { isTrusted: false }, button); assert.equal(await ask(), true)
  fire('click', { isTrusted: true }, button); timers.splice(0).forEach(f => f()); assert.equal(await ask(), false)
  assert.equal(sent.length, 2)
})
