'use strict'
// node --test desktop/tests/rulings.cjs. What the owner decides outside the quiz, taken to First mate, over the
// quiz tests' stand-in CLI that keeps entries by idempotency key as the Engine does.
const { test, after } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs'), { tmpdir } = require('node:os'), { join } = require('node:path'), { createHash } = require('node:crypto')
const { journal, quiz } = require('./fixtures/quiz-journal.cjs')
const base = fs.realpathSync(fs.mkdtempSync(join(tmpdir(), 'rulings-')))
after(() => fs.rmSync(base, { recursive: true, force: true }))
const V = 'reminders', MATE = 'agent:first-mate@marlotte', PAST = '2026-12-01T00:00:00Z'
let n = 0

// First mate reported step one and asked an ordinary decision about its plan. `talk` is its conversation:
// `kept` and `since` are its record on disk, so they outlive a restart.
function world({ since = PAST } = {}) {
  const dir = join(base, String(n++))
  fs.mkdirSync(dir)
  const j = journal(dir), w = { ...j, kept: {}, since, thread: [], takes: true, known: true, how: 'sent' }
  const put = (id, kind, body, more) => j.put([...j.entries(), { id, seq: j.entries().length + 1, key: 'k-' + id, voyage: V, kind, level: 'recorded', caller: MATE, body, ...more }])
  w.record = put
  put('ve_plan', 'plan', { revision: 1, steps: [{ id: 's1', title: 'Choose how reminders arrive', status: 'done' }] })
  put('ve_work', 'assignment', { step: 's1', holder: { role: 'engineer' } })
  put('ve_back', 'handback', { assignment: 've_work', outcome: 'They arrive by email.' })
  put('ve_ask', 'decision', { question: 'Go ahead?\nIt starts the work.', status: 'requested', waiting_on: 'owner', options: ['Yes\nToday', 'Not yet'] }, { refs: [{ kind: 'url', id: 've_plan' }] })
  // The stand-in keeps no time, and the Engine does.
  const all = () => j.entries().map(x => ({ recorded_at: new Date().toISOString(), ...x }))
  w.start = (shown = V) => {
    const binding = { cli: join(dir, 'fake'), cliHash: createHash('sha256').update(fs.readFileSync(join(dir, 'fake'))).digest('hex'), home: join(dir, 'engine'), state: j.state }
    w.view = () => ({ state: 'ready', voyage: { slug: V, title: 'Reminders', status: 'open', through: j.entries().length }, earlier: [],
      steps: [{ assignment: { entry: 've_work', handback: { entry: all().findLast(x => x.kind === 'handback').id } } }],
      decisions: [{ entry: 've_ask', question: 'Go ahead?', options: ['Yes\nToday', 'Not yet'], waiting: 'owner' }] })
    w.sitting = require('../sitting.cjs').open(binding, { read: async () => ({ all: all(), partial: false }), changed: () => {} })
    w.rulings = require('../rulings.cjs').open({ now: () => shown === V ? { slug: V, title: 'Reminders', all: all() } : { slug: shown, title: 'Other', all: [] }, read: async () => all(), changed() {} })
    w.rulings.connect({ since: () => w.since, load() {}, delivered: () => w.known ? { ...w.kept } : undefined,
      again: key => { w.again = key; w.kept[key] = 'sent'; return true },
      write: async (text, about, keys) => { if (w.takes) { w.thread.push(text); w.about = about; for (const k of keys) w.kept[k] = w.how } return w.takes } })
    // A poll that reached the Engine.
    w.poll = async () => { await w.sitting.resume(w.view()); await w.sitting.idle(); w.rulings.follow(); await new Promise(go => setImmediate(go)) }
  }
  w.start()
  w.press = async (action, words, target = action === 'answer' ? 've_ask' : 've_work') => {
    w.sitting.act({ action, target, [{ answer: 'answer', accept: 'judgment', return: 'reason' }[action]]: words }, w.view())
    await w.sitting.idle(); w.rulings.follow(); await new Promise(go => setImmediate(go))
  }
  w.told = () => w.rulings.beside(w.sitting.view(w.view())).told.map(t => [t.kind, t.how])
  return w
}
const CASES = [
  ['accept', 'Good', 'acceptance', 'I accepted the result of “Choose how reminders arrive” in “Reminders”.\n\nGood'],
  ['return', 'Use the lock screen', 'return', 'I sent back the result of “Choose how reminders arrive” in “Reminders”. What should change:\n\nUse the lock screen'],
  ['answer', 'Yes\nBut not on Sunday', 'decision', 'My answer in “Reminders”:\n\nGo ahead?\nYes\nBut not on Sunday'],
]
for (const [action, words, kind, text] of CASES) {
  test(`${action}: First mate gets it once, by its key, and not again after polls or a restart`, async () => {
    const w = world()
    await w.press(action, words)
    assert.deepEqual([w.thread, w.told()], [[text], [[kind, 'sent']]])
    const mine = w.entries().at(-1)
    assert.deepEqual(Object.keys(w.kept), [{ accept: 've_work', return: 've_back', answer: 've_ask' }[action] + ':' + mine.id])
    assert.deepEqual(w.about, { kind: 'Voyage', id: V, name: 'Reminders' })
    await w.poll(); w.start(); await w.poll(); await w.poll()
    assert.equal(w.thread.length, 1)
  })
  test(`${action}: made with the Engine away, it goes once it is recorded, over a restart`, async () => {
    const w = world()
    w.mode('down'); await w.press(action, words); await w.poll()
    assert.deepEqual([w.thread, w.told()], [[], []], 'not before the Engine has it')
    w.start(); await w.poll()
    assert.equal(w.thread.length, 0)
    w.mode(''); await w.poll(); await w.poll()
    assert.deepEqual(w.thread, [text])
  })
  test(`${action}: recorded with the reply lost and the app closed, it still goes, once`, async () => {
    const w = world()
    w.mode('lost'); await w.press(action, words)
    w.mode(''); w.thread.length = 0; w.kept = {}; w.start(); await w.poll(); await w.poll()
    assert.deepEqual(w.thread, [text])
  })
}
test('only what the owner’s own caller recorded goes as theirs', async () => {
  for (const [kind, body] of [['acceptance', { assignment: 've_work', accepted_by: 'owner', judgment: 'Fine' }], ['return', { assignment: 've_work', handback: 've_back', reason: 'No' }],
    ['decision', { question: 'Go ahead?', status: 'resolved', resolution: 'Yes', source: 'owner in the desktop' }]]) {
    const w = world()
    w.record('ve_x', kind, body, kind === 'decision' ? { supersedes: 've_ask' } : {})
    await w.poll()
    assert.deepEqual([w.thread, w.told()], [[], []], kind)
  }
})
test('a question in the quiz on show is the quiz’s to deliver', async () => {
  const w = world()
  w.ask(V, [quiz[0]])
  const asked = w.entries().at(-1)
  w.record('ve_a', 'decision', { question: 'Q', status: 'resolved', resolution: 'Everyone with a class' }, { caller: 'person:owner', supersedes: asked.id })
  await w.poll()
  assert.deepEqual(w.thread, [])
  // Another quiz took its place before the answers went, so nobody else would take this one.
  w.ask(V, [quiz[1]]); await w.poll()
  assert.equal(w.thread.length, 1)
  assert.match(w.thread[0], /Who should get a reminder\?\nEveryone with a class$/)
})
test('nothing goes by itself, or is offered, from before the record began', async () => {
  const w = world()
  await w.press('return', 'Again')
  // The record was lost, and began again.
  w.kept = {}; w.since = new Date(Date.now() + 5000).toISOString(); w.start(); await w.poll()
  assert.deepEqual([w.thread.length, w.told()], [1, []])
  w.since = undefined; await w.poll()
  assert.deepEqual([w.thread.length, w.told()], [1, [['return', 'unknown']]], 'no record at all: nobody knows')
})
test('until the conversation has been read it is unknown, with nothing to send', async () => {
  const w = world()
  w.known = false; await w.press('return', 'Again')
  const { key } = w.rulings.beside({}).told[0]
  assert.deepEqual([w.told(), w.thread, await w.rulings.send(key)], [[['return', 'unknown']], [], false])
  w.known = true; w.rulings.look()
  assert.equal(w.thread.length, 1)
})
test('one that didn’t go waits for the owner’s press: the same press again, or a new one when they took it back', async () => {
  const w = world()
  w.takes = false; await w.press('return', 'Again'); await w.poll()
  assert.deepEqual([w.told(), w.thread], [[['return', 'no']], []])
  const { key } = w.rulings.beside({}).told[0]
  w.takes = true
  assert.equal(await w.rulings.send(key), true)
  assert.equal(await w.rulings.send(key), false, 'it has it')
  for (const how of ['not-sent', 'unsure']) {
    w.kept[key] = how; w.again = undefined; w.start(); await w.poll()
    assert.equal(w.thread.length, 1, how + ' never goes by itself')
    assert.deepEqual([await w.rulings.send(key), w.again, w.thread.length], [true, key, 1])
  }
  w.kept[key] = 'dropped'; w.start(); await w.poll()
  assert.equal(w.thread.length, 1)
  assert.equal(await w.rulings.send(key), true)
  assert.equal(w.thread.length, 2)
  assert.equal(await w.rulings.send('ve_no:ve_such'), false)
})
test('a second result sent back is another message, and one decided in a Voyage not on show goes too', async () => {
  const w = world()
  await w.press('return', 'Again')
  w.record('ve_back2', 'handback', { assignment: 've_work', outcome: 'On the lock screen.' })
  await w.press('accept', 'Good')
  assert.deepEqual(w.told(), [['return', 'sent'], ['acceptance', 'sent']])
  assert.equal(w.thread.length, 2)
  const x = world()
  x.start('elsewhere')
  x.record('ve_r', 'return', { assignment: 've_work', handback: 've_back', reason: 'Again' }, { caller: 'person:owner' })
  const rows = [{ slug: V, title: 'Reminders', status: 'open', through: 5 }]
  await x.rulings.sweep(rows); await x.rulings.sweep(rows)
  assert.equal(x.thread.length, 1)
  await x.rulings.sweep([{ ...rows[0], status: 'archived' }])
  assert.equal(x.thread.length, 1)
})
