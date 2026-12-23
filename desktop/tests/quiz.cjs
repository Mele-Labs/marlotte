'use strict'
// node --test desktop/tests/quiz.cjs. The quiz over a stand-in CLI that keeps entries by idempotency
// key as the Engine does. The questions here are made up; the product never makes one up.
const { test, after } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs'), vm = require('node:vm')
const { tmpdir } = require('node:os')
const { join } = require('node:path')
const { TOOL } = require('../quiz.cjs')
const { TooLong } = require('../sitting.cjs')
const { quiz, journal } = require('./fixtures/quiz-journal.cjs')

const base = fs.realpathSync(fs.mkdtempSync(join(tmpdir(), 'quiz-')))
after(() => fs.rmSync(base, { recursive: true, force: true }))
const V = 'reminders', TITLED = { slug: V, title: 'Reminders', goal: 'Nobody forgets a class.' }
let n = 0
async function world({ asked = true } = {}) {
  const dir = join(base, String(n++))
  fs.mkdirSync(dir)
  const j = journal(dir)
  if (asked) j.ask(V)
  const w = { ...j, app: j.start(TITLED) }
  // The app closed and opened again: what it held in memory is gone.
  w.restart = async () => { w.app = j.start(TITLED); await w.app.idle() }
  w.quiz = () => w.app.host.view(V)
  w.press = (i, r) => w.app.host.act({ question: w.quiz().questions[i].entry, ...r }, V)
  w.answer = async (i, pick, words = '') => { w.press(i, { action: 'answer', ...(pick === undefined ? {} : { pick }), words }); await w.app.idle() }
  w.skip = i => w.press(i, { action: 'skip' })
  w.states = () => w.quiz().answers.map(a => a && (a.skipped ? 'skipped' : a.state))
  w.given = () => w.entries().filter(x => x.body.status === 'resolved')
  return w
}

test('the quiz is First mate’s requested decisions, in the order it asked', async () => {
  const w = await world()
  assert.deepEqual(w.quiz().questions.map(q => q.question), quiz.map(q => q.question))
  assert.deepEqual(w.quiz().questions[0], { entry: 've_1', question: 'Who should get a reminder?', why: 'This decides whether students need a setting.',
    choices: [{ choice: 'Everyone with a class', about: 'They can turn it off.', recommended: true }, { choice: 'Only people who ask for one', about: 'They find it in Settings.', recommended: false }],
    recommended: 'Everyone with a class', reason: 'Most people who miss a class forgot it.' })
  assert.deepEqual(w.states(), [null, null, null])
})
test('only a choice First mate put to the owner by itself is a quiz question', async () => {
  const w = await world({ asked: false })
  w.ask(V, [quiz[0]])
  const [q] = w.entries()
  for (const [i, x] of [{ caller: 'agent:engineer' }, { caller: 'agent:first-mate-2' }, { refs: [{ kind: 'request', id: 've_plan' }] }, { body: { ...q.body, waiting_on: 'engineer' } }, { body: { ...q.body, options: [] } }, { kind: 'handoff' }].entries())
    { w.put([{ ...q, ...x, id: 've_x' + i }]); await w.app.idle(); assert.equal(w.quiz(), undefined, JSON.stringify(x)) }
})
test('an answer supersedes its question, the option first and added words after it; a skip records nothing', async () => {
  const w = await world()
  await w.answer(0, 0, 'Not in August')
  await w.answer(1, undefined, 'Email. Then the lock screen... later')
  w.skip(2)
  const [a, b, ...rest] = w.given()
  assert.equal(rest.length, 0)
  assert.deepEqual([a.caller, a.supersedes, a.body.source, a.body.resolution], ['person:owner', 've_1', 'owner in the desktop', 'Everyone with a class\nNot in August'])
  assert.equal(b.body.resolution, '\nEmail. Then the lock screen... later', 'with no choice made the first line is empty, and the owner’s words are kept as written')
  assert.deepEqual(w.states(), ['recorded', 'recorded', 'skipped'])
  assert.deepEqual(w.quiz().answers[0], { pick: 0, choice: 'Everyone with a class', words: 'Not in August', state: 'recorded' })
  assert.deepEqual(w.app.view().decisions.map(d => d.entry), ['ve_3'], 'the skipped one still waits on the owner')
})
test('nothing is kept outside the Engine: a restart draws the same quiz, and offers the skipped question again', async () => {
  const w = await world()
  await w.answer(0, 1); w.skip(1)
  fs.rmSync(w.state, { recursive: true }); fs.mkdirSync(w.state, { mode: 0o700 })
  await w.restart()
  assert.deepEqual(w.states(), ['recorded', null, null])
  await w.answer(1, 2)
  assert.deepEqual(w.states(), ['recorded', 'recorded', null])
})
test('a changed answer supersedes the first, and the same answer again records nothing', async () => {
  const w = await world()
  await w.answer(0, 0); await w.answer(0, 0); await w.answer(0, 1)
  const [first, second, ...rest] = w.given()
  assert.deepEqual([rest.length, second.supersedes, second.body.resolution, w.quiz().answers[0].pick], [0, first.id, 'Only people who ask for one', 1])
})
test('a skipped question can be answered later, and an answered one can’t be skipped', async () => {
  const w = await world()
  w.skip(0)
  await w.answer(0, 1)
  assert.throws(() => w.skip(0))
  assert.deepEqual([w.given().length, w.states()[0]], [1, 'recorded'])
})
test('an answer given in the Sitting, or by anyone else, is the quiz’s answer too', async () => {
  const w = await world()
  w.app.sitting.act({ action: 'answer', target: 've_2', answer: 'By email\nOnce a day' }, w.app.view()); await w.app.idle()
  assert.deepEqual(w.quiz().answers[1], { pick: 2, choice: 'By email', words: 'Once a day', state: 'recorded' })
  w.put([...w.entries(), { id: 've_other', seq: 9, key: 'other', kind: 'decision', caller: 'agent:engineer', supersedes: 've_1', body: { question: 'Q', status: 'resolved', resolution: 'Settled in the terminal' } }])
  await w.app.idle()
  assert.equal(w.quiz().answers[0].words, 'Settled in the terminal')
  await w.answer(0, 0)
  assert.deepEqual([w.given().length, w.states()[0]], [2, 'refused'], 'and someone else’s answer isn’t replaced')
})
test('a reply lost after the record lands is found by its key, before and after a restart', async () => {
  for (const restart of [false, true]) {
    const w = await world()
    w.mode('lost'); await w.answer(0, 0)
    assert.equal(w.given().length, 1)
    w.mode('')
    if (restart) await w.restart()
    await w.app.resume(); await w.app.resume()
    assert.deepEqual([w.given().length, w.states()[0]], [1, 'recorded'])
  }
})
test('with the Engine away an answer is kept, over a restart, and recorded once it is back', async () => {
  const w = await world()
  w.mode('down'); await w.answer(0, 0)
  assert.throws(() => w.press(0, { action: 'answer', pick: 1, words: '' }), 'one at a time')
  await w.restart()
  assert.deepEqual([w.given().length, w.states()[0]], [0, 'waiting'])
  w.mode(''); await w.app.resume()
  assert.deepEqual([w.given().length, w.states()[0]], [1, 'recorded'])
})
test('a press the quiz doesn’t offer is refused', async () => {
  const w = await world(), act = r => () => w.press(0, { action: 'answer', words: '', ...r })
  for (const r of [{}, { pick: 9 }, { pick: '0' }, { pick: -1 }, { question: 've_9', pick: 0 }, { words: '\ud800' }, { action: 'approve', pick: 0 }]) assert.throws(act(r), JSON.stringify(r))
  assert.throws(act({ words: 'é'.repeat(1001) }), TooLong)
  assert.throws(act({ words: '\u0001'.repeat(1000) + 'x' }), TooLong, 'too long once written as JSON')
  assert.equal(w.given().length, 0)
})
test('a newer quiz takes the place of a finished one, and keeps any question still open', async () => {
  const w = await world(), one = [{ question: 'When should it go out?', choices: [{ choice: 'The day before' }, { choice: 'An hour before' }] }]
  await w.answer(0, 0); await w.answer(1, 0)
  w.ask(V, one); await w.app.idle()
  assert.deepEqual(w.quiz().questions.map(q => q.question), ['Which classes should send one first?', 'When should it go out?'])
  await w.answer(0, 0); await w.answer(0, 0)
  assert.deepEqual(w.quiz().questions.map(q => q.question), ['When should it go out?'])
})
// First mate's conversation as own-session.cjs keeps it.
function talk(h, { takes = true, asks = true } = {}) {
  const t = { thread: [], takes, asks, waits: false }
  h.connect({ thread: () => t.thread, changed() {}, asks: () => t.asks,
    write: async (text, about) => { if (t.takes) t.thread.push({ id: 'y' + t.thread.length, kind: 'you', text, about, ...(t.waits ? { queued: true } : {}) }); return t.takes } })
  return t
}
test('a quiz is offered only once First mate has the tool to ask one, and asking is the owner’s own message', async () => {
  const w = await world({ asked: false }), { host } = w.app
  assert.equal(await host.startQuiz(V), false)
  const t = talk(host, { asks: false })
  assert.equal(w.quiz(), undefined)
  assert.equal(await host.startQuiz(V), false)
  t.asks = true
  assert.deepEqual(w.quiz(), { ask: true })
  assert.equal(await host.startQuiz('elsewhere'), false, 'only the Voyage on show')
  assert.equal(await host.startQuiz(V), true)
  assert.deepEqual([t.thread[0].about, /“Reminders”.*Nobody forgets/.test(t.thread[0].text)], [{ kind: 'Voyage', id: V, name: 'Reminders' }, true])
})
test('First mate’s call to its tool is the way into the quiz, once the Engine took it', async () => {
  const w = await world(), i = { id: 't', kind: 'tool', name: TOOL, input: { voyage: V, questions: quiz } }, card = x => w.app.host.card({ ...i, ...x })
  await w.answer(0, 0); w.skip(1)
  assert.deepEqual(card(), { voyage: V, title: 'Reminders', questions: 3, given: 1 })
  assert.deepEqual(card({ input: { voyage: 'elsewhere', questions: quiz } }), { voyage: 'elsewhere', questions: 3 })
  for (const x of [{ running: true }, { error: true }, { name: 'Bash' }, { kind: 'role' }, { input: {} }]) assert.equal(card(x), undefined)
})
test('First mate gets the finished answers once, and a change only when the owner sends it', async () => {
  const w = await world(), t = talk(w.app.host), told = () => w.quiz().told
  await w.answer(0, 0)
  assert.deepEqual([t.thread.length, told()], [0, undefined], 'not before the end')
  await w.answer(1, undefined, 'By post'); w.skip(2); await w.app.idle()
  assert.equal(t.thread.length, 1)
  assert.equal(t.thread[0].text, 'My answers for “Reminders”:\n\nWho should get a reminder?\nEveryone with a class\n\nHow should it arrive?\nBy post\n\nWhich classes should send one first?\nSkipped. You recommended: Weekly classes')
  assert.equal(told(), 'sent')
  await w.answer(0, 1, 'For now')
  assert.deepEqual([t.thread.length, told()], [1, 'changed'])
  t.waits = true
  assert.equal(await w.app.host.send(V), true)
  assert.deepEqual([t.thread[1].text, told()], ['I changed an answer for “Reminders”:\n\nWho should get a reminder?\nOnly people who ask for one\nFor now', 'waiting'])
  await w.answer(2, 0)
  assert.equal(told(), 'changed')
  await w.restart(); w.app.host.connect({ thread: () => t.thread, changed() {}, asks: () => true, write: () => assert.fail('sent again') })
  await w.app.resume()
  assert.equal(told(), 'changed', 'the conversation remembers across a restart')
})
test('answers First mate couldn’t be given are said to be so, and wait for the record', async () => {
  const w = await world(), t = talk(w.app.host, { takes: false })
  w.skip(0); w.skip(1); w.mode('down'); await w.answer(2, 0)
  t.takes = true
  assert.deepEqual([w.quiz().told, t.thread.length], ['no', 0])
  w.mode(''); await w.app.resume()
  assert.equal(t.thread.length, 1, 'recorded, so it went')
  t.thread[0].unsent = true
  assert.equal(w.quiz().told, 'no', 'one that never left is not told')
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
