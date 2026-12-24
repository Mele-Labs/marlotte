'use strict'
// Which presses can send a note, a comment or a report, and resolve one: the preload every window runs.
const test = require('node:test'), assert = require('node:assert/strict')
const vm = require('node:vm'), source = require('../preload-source.cjs').inspectionPreload()

test('a note or a report is sent only by his own press, once, with the words its box held then', async () => {
  const heard = { click: [], keydown: [] }, sent = [], exposed = {}
  let now = 0, note, report
  const box = { contains: x => x === note || x === box }, away = { closest: () => null }
  vm.runInNewContext(source, {
    require: () => ({ contextBridge: { exposeInMainWorld: (name, api) => { exposed[name] = api } }, ipcRenderer: { invoke: async (...args) => { sent.push(args); return { state: 'saved' } }, on() {}, removeListener() {} } }),
    process: { argv: ['electron', '.', '--reports'] }, window: { addEventListener: (type, fn) => heard[type]?.push(fn) },
    document: { querySelector: sel => sel === '[data-note-mode] textarea' ? note ?? null : null, querySelectorAll: () => [] },
    CSS: { escape: s => s }, setTimeout() {}, performance: { now: () => now }, Error, Promise, Number,
  })
  const api = exposed.development.reports, fire = (type, event) => heard[type].forEach(fn => fn({ type, isTrusted: true, key: 'Enter', target: away, ...event }))
  const send = (words = 'Why?', id = 'n1') => api.note(id, words, {}).then(said => said.state)
  note = { value: 'Why?', dataset: { noteWords: 'n1' }, parentElement: box, closest: () => null }
  assert.equal(await send(), 'failed', 'no press')
  for (const other of [{ isTrusted: false }, { key: 'a' }, { shiftKey: true }, { isComposing: true }, { repeat: true }]) {
    fire('keydown', { target: note, ...other })
    assert.equal(await send(), 'failed', JSON.stringify(other))
  }
  fire('click', { target: box })
  assert.equal(await send(), 'failed', 'a press in the box')
  for (const [words, id] of [['Other', 'n1'], ['Why?', 'n2']]) {
    fire('keydown', { target: note })
    assert.equal(await send(words, id), 'failed')
  }
  fire('keydown', { target: note })
  now = 2001
  assert.equal(await send(), 'failed', 'too late')
  fire('keydown', { target: note })
  assert.deepEqual([await send(), await send()], ['saved', 'failed'], 'once')
  fire('click', {})
  assert.equal(await send(), 'saved', 'a press elsewhere sends what he wrote')

  note = undefined
  const field = { value: 'It jumps', dataset: { reportWords: 'r1' } }, panel = { querySelector: () => field }
  const within = button => ({ closest: sel => sel.startsWith('dialog') ? panel : button && sel.startsWith('button') && !sel.includes('data-in-app') ? { dataset: {} } : null })
  const save = () => api.save({ id: 'r1', words: 'It jumps', without: [] }).then(said => said.state)
  field.closest = within(false).closest
  fire('keydown', { target: field })
  assert.equal(await save(), 'failed', 'Return alone is a new line in a report')
  fire('click', { target: within(false) })
  assert.equal(await save(), 'failed', 'a press elsewhere in the panel')
  fire('keydown', { target: field, metaKey: true })
  assert.equal(await save(), 'saved')
  fire('click', { target: within(true) })
  assert.deepEqual([await save(), await save()], ['saved', 'failed'])
  assert.deepEqual(sent.map(x => x[0]), ['report-note', 'report-note', 'report-save', 'report-save'])
  // Resolve and Reopen, each from its own button's press.
  const resolve = (n, to) => api.resolve(n, to).then(said => said.state), end = { closest: sel => sel.includes('report-resolve') ? { dataset: { reportResolve: '3:true' } } : null }
  assert.equal(await resolve(3, true), 'failed')
  fire('click', { target: end, isTrusted: false })
  assert.equal(await resolve(3, true), 'failed')
  for (const [n, to] of [[4, true], [3, false]]) { fire('click', { target: end }); assert.equal(await resolve(n, to), 'failed') }
  fire('click', { target: end })
  assert.deepEqual([await resolve(3, true), await resolve(3, true)], ['saved', 'failed'])
  assert.deepEqual(sent.splice(4), [['report-resolve', 3, true]])
  // A whole conversation in one press, each of its comments once and no other.
  const whole = { closest: sel => sel.includes('report-resolve') ? { dataset: { reportResolve: '5,6:true' } } : null }
  fire('click', { target: whole })
  assert.deepEqual(await Promise.all([resolve(5, true), resolve(6, true), resolve(5, true)]), ['saved', 'saved', 'failed'])
  fire('click', { target: whole })
  assert.deepEqual([await resolve(7, true), await resolve(5, true)], ['failed', 'failed'], 'one it doesn’t name ends the press')
  assert.deepEqual(sent.splice(4), [['report-resolve', 5, true], ['report-resolve', 6, true]])
  // A comment on a Page: Return in its field, or the button in it.
  const answer = { value: 'Which?', dataset: { noteWords: 'c1' } }, form = { querySelector: () => answer }
  const inForm = button => ({ closest: sel => sel.startsWith('[data-comment-box]') ? form : button && sel.startsWith('button[data-comment-send]') ? {} : null })
  answer.closest = inForm(false).closest
  fire('keydown', { target: answer, shiftKey: true })
  assert.equal(await send('Which?', 'c1'), 'failed')
  fire('click', { target: inForm(false) })
  assert.equal(await send('Which?', 'c1'), 'failed', 'a press elsewhere in the box')
  for (const go of [() => fire('keydown', { target: answer }), () => fire('click', { target: inForm(true) })]) {
    go()
    assert.equal(await send('Other', 'c1'), 'failed')
    go()
    assert.deepEqual([await send('Which?', 'c1'), await send('Which?', 'c1')], ['saved', 'failed'])
  }
  assert.deepEqual(sent.splice(4).map(x => x[0]), ['report-note', 'report-note'])
  // Unsent words are only kept here, so they need none.
  await api.keep({})
  await api.drafts()
  assert.deepEqual(sent.slice(4).map(x => x[0]), ['report-keep', 'report-drafts'])
})
