'use strict'
// Synthetic records only. No Engine, file outside the checkout, or network.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const { join } = require('node:path')
const { open, records } = require('../ship-search.cjs')
const { detail } = require('../past-voyages.cjs')
require('node:module').registerHooks({ resolve: (id, context, next) =>
  next(context.parentURL?.endsWith('.ts') && id.startsWith('.') ? id + '.ts' : id, context) })
const ui = require('../../workspace/components/ship-search.ts')

const T = n => `2026-01-01T00:00:${String(n).padStart(2, '0')}Z`, SHA = 'a'.repeat(40), HASH = 'b'.repeat(64)
const row = (voyage, title, o = {}) => ({ voyage, slug: voyage, scope: 'ship', title, status: 'open', level: 'recorded', entries: 1, through: 1, last_recorded_at: T(1), started: true, waiting: 0, ...o })
const book = (slug, title) => [
  ['voyage', { title, goal: 'A usable chart', status: 'open', scope: 'ship' }],
  ['plan', { revision: 1, steps: [{ id: 's1', title: 'Sound the bay', outcome: 'Depths at low tide', status: 'running' }] }],
  ['assignment', { step: 's1', holder: { role: 'engine-builder', provider: 'claude' }, worktree: '/Users/someone/tree', baseline: SHA }],
  ['decision', { question: 'Metres?', options: ['Yes', 'No'], status: 'requested', waiting_on: 'owner' }],
  ['decision', { question: 'Metres?', status: 'resolved', resolution: 'Yes, metres', source: 'chat' }, { supersedes: 've_4' }],
  ['handback', { assignment: 've_3', outcome: `Notes in /Users/someone/tree/notes.md, from ve_abcdef12 at ${SHA}. token=ghp_${'x'.repeat(36)}`, commits: [SHA] },
    { refs: [{ kind: 'pr', id: '#12' }, { kind: 'file', id: '/Users/someone/charts/bay.png', sha256: HASH }] }],
  ['verification', { assignment: 've_3', candidate: SHA, command: 'npm test', exit_code: 1, run_by: 'mate', independent: true }, { refs: [{ kind: 'file', id: '~/logs/check.log', sha256: HASH }] }],
  ['acceptance', { assignment: 've_3', accepted_by: 'mate', judgment: 'Good', residual: ['Tides'] }],
].map(([kind, body, more], i) => ({ id: 've_' + (i + 1), seq: i + 1, voyage: slug, kind, body, level: 'recorded', trust: 'asserted', caller: 'agent:mate', occurred_at: T(i + 1), recorded_at: T(i + 1), key: 'k' + (i + 1), ...more }))
const answer = (slug, title, all = book(slug, title), over = {}) => ({
  brief: { voyage: row(slug, title, { entries: all.length, through: all.at(-1).seq, last_recorded_at: all.at(-1).recorded_at, ...over }), plan: { entry: 've_2', revision: 1, steps: [] }, assignments: [], decisions: [], handbacks: [], omitted: {} },
  pages: [{ entries: all }] })
const ship = (answers, more = {}) => {
  const asked = [], rows = Object.keys(answers).map(slug => row(slug, 'Listed ' + slug))
  return { asked, rows, read: open({ list: async () => rows, mark: r => r.through, offline: error => error.offline === true,
    read: async slug => { asked.push(slug); const a = answers[slug]; if (a instanceof Error) throw a; return typeof a === 'function' ? a() : a }, ...more }) }
}

test('every kind of record gets a plain title and type, newest first', () => {
  const got = records(detail('bay', answer('bay', 'Chart the bay')))
  assert.deepEqual(got.map(r => [r.type, r.title, r.replaced]), [
    ['acceptance', 'Work accepted · Sound the bay', false], ['evidence', 'Check failed · Sound the bay', false], ['result', 'Work returned · Sound the bay', false],
    ['decision', 'Metres?', false], ['decision', 'Metres?', true], ['assignment', 'Sound the bay', false], ['plan', 'Plan, revision 1', false], ['voyage', 'Voyage opened', false]])
  assert.deepEqual(got[2].evidence, ['PR #12', 'bay.png'])
})

test('ids, hashes, folders and secrets never reach the page', () => {
  const text = JSON.stringify(records(detail('bay', answer('bay', 'Chart the bay'))))
  for (const hidden of ['ve_', SHA, HASH, '/Users', 'someone', 'ghp_', '~/']) assert.equal(text.includes(hidden), false, hidden)
  assert.ok(text.includes('notes.md'))
})

test('one failing and one malformed Voyage are named, and the rest still answer', async () => {
  const bad = answer('odd', 'Odd'); bad.pages[0].entries[3] = { nonsense: true }
  const got = await ship({ bay: answer('bay', 'Chart the bay'), lost: Error('no'), odd: bad }).read()
  assert.deepEqual(got.map(v => [v.slug, v.state, v.records.length]), [['bay', 'whole', 8], ['lost', 'unreadable', 0], ['odd', 'unreadable', 0]])
})

test('a record cut short says how much was read, and is asked for again', async () => {
  const cut = answer('bay', 'Chart the bay', undefined, { entries: 20, through: 20 }); cut.pages[0].next_after = 8
  const s = ship({ bay: cut }), [v] = await s.read()
  assert.deepEqual([v.state, v.held, v.expected, v.records.length], ['partial', 8, 20, 8])
  await s.read()
  assert.deepEqual(s.asked, ['bay', 'bay'])
})

test('a whole reading is kept until its Voyage changes, and an absent Engine is its own answer', async () => {
  const s = ship({ bay: answer('bay', 'Chart the bay') })
  await s.read(); await s.read()
  assert.equal(s.asked.length, 1)
  s.rows[0].through = 9
  await s.read()
  assert.equal(s.asked.length, 2)
  await assert.rejects(ship({ bay: Object.assign(Error('gone'), { offline: true }) }).read(), /gone/)
})

const r = (seq, type, title, lines = [], more = {}) => ({ seq, type, title, recorded: T(seq), replaced: false, lines, evidence: [], ...more })
const found = (list, query) => ui.search(ui.rows([{ slug: 'a', title: 'Harbor charts', status: 'open', state: 'whole', records: list }]), query).map(x => x.seq)

test('search needs every word, folds case, and ranks titles, then text, then the Voyage', () => {
  const list = [r(1, 'plan', 'Tide tables'), r(2, 'result', 'Other', ['The TIDE is low']), r(3, 'decision', 'Else'), r(4, 'plan', 'Tide clock')]
  assert.deepEqual(found(list, 'tide'), [4, 1, 2])
  assert.deepEqual(found(list, 'low tide'), [2])
  assert.deepEqual(found(list, 'harbor'), [4, 3, 2, 1])
  assert.deepEqual(found(list, '.*'), [])
  assert.equal(found(list, '  ').length, 4)
})

test('filters keep their type, and Evidence takes any record that names some', () => {
  assert.equal(ui.isOf(r(1, 'result', 'x', [], { evidence: ['a.png'] }), 'evidence'), true)
  assert.equal(ui.isOf(r(1, 'result', 'x'), 'evidence'), false)
  assert.equal(ui.isOf(r(1, 'decision', 'x'), 'plan'), false)
})

test('a match is marked in its passage, and record text stays text', () => {
  const long = 'word '.repeat(100) + 'the lantern <img src=x> burns ' + 'word '.repeat(100)
  const html = ui.resultHTML({ ...r(1, 'result', 'x', ['first', long]), slug: 'a', voyage: '<b>', status: 'open' }, ['lantern'])
  assert.ok(html.includes('<mark>lantern</mark> &lt;img') && html.includes('&lt;b&gt;') && !html.includes('<img'))
  assert.ok(ui.passage(r(1, 'x', 'x', [long]), ['lantern']).length < 260)
  for (const [s, term, want] of [['ﬁne', 'f', '<mark>ﬁ</mark>ne'], ['ﬁne', 'i', '<mark>ﬁ</mark>ne'], ['aaa', 'a', '<mark>a</mark><mark>a</mark><mark>a</mark>'], ['İx', 'x', 'İ<mark>x</mark>']])
    assert.equal(ui.marked(s, [term]), want)
})

test('what could not be read is said, and a count never claims more', () => {
  const v = (title, state, more) => ({ slug: 'a', title, status: 'open', state, records: [], ...more })
  assert.deepEqual(ui.gaps([v('One', 'whole')]), [])
  assert.match(ui.gaps([v('One', 'unreadable'), v('Two', 'partial', { held: 5000, expected: 6000 })]).join(' '), /“One”.*Only 5,000 of 6,000 records were read from “Two”/)
  assert.match(ui.countText(0, 5, 'x', 'all', false), /in what could be read/)
  assert.equal(ui.countText(0, 0, '', 'all', true), 'Nothing is recorded in this Ship yet.')
  assert.equal(ui.countText(0, 0, '', 'all', false), 'No records to search.')
})

test('a view the app did not open is refused before any record is read', async () => {
  const main = fs.readFileSync(join(__dirname, '..', 'main.cjs'), 'utf8')
  const gate = main.slice(main.indexOf('  const trusted = (e)'), main.indexOf('  const broadcast ='))
  assert.ok(gate.includes('ipcMain.handle'))
  const channels = {}, frame = { url: 'app://page' }, sender = { mainFrame: frame }, url = 'app://page'
  const handle = new Function('ipcMain', 'views', 'url', gate + '; return handle')({ handle: (k, f) => { channels[k] = f } }, new Set([sender]), url)
  let reads = 0
  // The journal registers its reading through this same gate.
  assert.match(fs.readFileSync(join(__dirname, '..', 'journal.cjs'), 'utf8'), /\n {2}handle\('journal-records'/)
  handle('journal-records', () => ++reads)
  for (const e of [{ sender: {}, senderFrame: frame }, { sender, senderFrame: { url } }, { sender, senderFrame: undefined }])
    assert.throws(() => channels['journal-records'](e))
  assert.equal(reads, 0)
  assert.equal(channels['journal-records']({ sender, senderFrame: frame }), 1)
})
