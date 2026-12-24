'use strict'
// Synthetic records only. No Engine, file outside the checkout, or network.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const { join } = require('node:path')
const { open, records } = require('../ship-search.cjs')
const { detail, history } = require('../past-voyages.cjs')
require('node:module').registerHooks({ resolve: (id, context, next) =>
  next(context.parentURL?.endsWith('.ts') && id.startsWith('.') ? id + '.ts' : id, context) })
const ui = require('../../workspace/components/ship-search.ts')
const palette = require('../../workspace/components/palette.ts')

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
  assert.deepEqual([got[4].seq, got[4].by, got[3].seq], [4, 5, 5])
  assert.deepEqual(got[2].evidence, ['PR #12', 'bay.png'])
})

test('a decision that says more is found by its first line, with each part on a line of its own', () => {
  const say = body => { const [{ title, lines }] = records(detail('x', answer('x', 'X', book('x', 'X').slice(0, 5).map(e => e.id === 've_5' ? { ...e, body } : e)))); return { title, lines } }
  const asked = { question: 'Who gets one?\nIt decides the setting.', options: ['Everyone\nThey can turn it off.', 'Only who ask'], recommendation: 'Everyone\nMost forget.' }
  assert.deepEqual(say({ ...asked, status: 'resolved', resolution: 'Everyone\nNot in August' }), { title: 'Who gets one?',
    lines: ['It decides the setting.', 'Chose: Everyone', 'Note: Not in August', 'Recommended: Everyone', 'Most forget.', 'Options: Everyone · Only who ask', 'Everyone: They can turn it off.'] })
  assert.equal(say({ ...asked, status: 'resolved', resolution: '\nBy post' }).lines[1], 'Own words: By post')
  // As the app records it: the options are on the question it replaced.
  assert.equal(say({ question: 'Metres?', status: 'resolved', resolution: 'Yes\nto the tenth' }).lines.join('; '), 'Chose: Yes; Note: to the tenth')
  assert.equal(say({ question: 'Metres?', status: 'resolved', resolution: 'Yes, metres' }).lines.join('; '), 'Own words: Yes, metres')
})
test('ids, hashes, folders and secrets never reach the page', () => {
  const text = JSON.stringify(records(detail('bay', answer('bay', 'Chart the bay'))))
  for (const hidden of ['ve_', SHA, HASH, '/Users', 'someone', 'ghp_', '~/']) assert.equal(text.includes(hidden), false, hidden)
  assert.ok(text.includes('notes.md'))
  // A title is record text too: a question, a step and the Voyage's own.
  const all = book('bay', 'Chart'), secret = `Move ve_abcdef12 ${SHA} to ~/logs/x.md with token=ghp_${'x'.repeat(36)}`
  all[1].body.steps[0].title = all[3].body.question = all[4].body.question = secret
  const titles = records(detail('bay', answer('bay', 'Chart', all))).map(r => r.title).join('\n')
  for (const hidden of ['ve_', SHA, 'ghp_', '~/']) assert.equal(titles.includes(hidden), false, hidden)
  assert.ok(titles.includes('Move a record … to x.md'))
})

test('a Voyage’s title is cleaned, also when nothing else of it could be read', async () => {
  const raw = `Rotate token=ghp_${'x'.repeat(36)} in /Users/someone/app`
  const s = ship({ bay: answer('bay', raw), lost: Error('no'), odd: Error('no') })
  s.rows[1].title = raw; s.rows[2].title = null
  const got = await s.read()
  assert.deepEqual(got.map(v => v.title), ['Rotate token=[hidden] in ~/app', 'Rotate token=[hidden] in ~/app', 'Untitled Voyage'])
  assert.equal(/ghp_|someone/.test(JSON.stringify(got)), false)
})

test('a past Voyage’s history keeps its whole text, its commits and its exit codes', () => {
  const all = book('bay', 'Chart the bay'), said = `Serve /v1/voyages, not /v2/voyages. Built from ve_abcdef12 at ${SHA}, in ~/charts/bay.md.`
  all[5].body.outcome = all[7].body.judgment = all[7].body.residual[0] = said
  all[5].refs.push({ kind: 'commit', id: SHA })
  const { rows, judgments } = history(detail('bay', answer('bay', 'Chart the bay', all)))
  assert.deepEqual(judgments, [{ title: 'Work accepted · Sound the bay', text: said, remaining: [said] }])
  assert.equal(judgments[0].title, rows[7].title)
  assert.deepEqual(rows[5].lines, [said])
  assert.deepEqual(rows[5].evidence, ['PR #12', 'bay.png', 'Commit aaaaaaaa'])
  assert.deepEqual([rows[6].lines, rows[6].facts], [['npm test'], ['Exit code 1', 'Candidate ' + SHA]])
  assert.equal(/ghp_|someone/.test(JSON.stringify(history(detail('bay', answer('bay', 'x'))))), false)
})

test('Search shortens a file’s path only where the text still says the same', () => {
  const shown = text => { const all = book('bay', 'Bay'); all[5].body.outcome = text; return records(detail('bay', answer('bay', 'Bay', all)))[2].lines[0] }
  for (const same of ['Serve /v1/voyages, not /v2/voyages.', 'Serve /v1/voyages.json', 'Clear ~/Library, not ~/Documents', 'Keep ~/a/x.md, not ~/b/x.md.', 'Rename ~/a/x.md to x.md'])
    assert.equal(shown(same), same)
  assert.equal(shown('See ~/charts/bay.md, then /private/tmp/run/out.log.'), 'See bay.md, then out.log.')
})

test('work sent back is titled as changes requested', () => {
  const all = book('bay', 'Bay')
  all.push({ ...all[7], id: 've_9', seq: 9, kind: 'return', body: { assignment: 've_3', handback: 've_6', reason: 'Tides are missing' } })
  const [row] = records(detail('bay', answer('bay', 'Bay', all)))
  assert.deepEqual([row.type, row.title, row.lines], ['result', 'Changes requested · Sound the bay', ['Tides are missing']])
})

test('one failing and one malformed Voyage are named, and the rest still answer', async () => {
  const bad = answer('odd', 'Odd'); bad.pages[0].entries[3] = { nonsense: true }
  const got = await ship({ bay: answer('bay', 'Chart the bay'), lost: Error('no'), odd: bad }).read()
  assert.deepEqual(got.map(v => [v.slug, v.state, v.records.length]), [['bay', 'whole', 8], ['lost', 'unreadable', 0], ['odd', 'unreadable', 0]])
})

test('a record cut short by the limit says so, and is read again only when it changes', async () => {
  const cut = answer('bay', 'Chart the bay', undefined, { entries: 20, through: 20 }); cut.pages[0].next_after = 8
  const s = ship({ bay: cut }), [v] = await s.read()
  assert.deepEqual([v.state, v.held, v.expected, v.records.length], ['partial', 8, 20, 8])
  assert.deepEqual((await s.read())[0], v)
  assert.deepEqual(s.asked, ['bay'])
  s.rows[0].through = 21
  await s.read()
  assert.deepEqual(s.asked, ['bay', 'bay'])
})

test('a reading that raced a write, or disagrees with itself, is never whole and never kept', async () => {
  const raced = answer('bay', 'Bay', undefined, { entries: 7, through: 7 })
  const torn = answer('cape', 'Cape'); torn.brief.voyage.status = 'done'
  const odds = answer('dune', 'Dune'); odds.brief.plan.revision = 2
  // Cut short by the limit too, but written to after the brief was read.
  const both = answer('east', 'East', undefined, { entries: 7, through: 7 }); both.pages[0].next_after = 8
  const s = ship({ bay: raced, cape: torn, dune: odds, east: both }), got = await s.read()
  assert.deepEqual(got.map(v => v.state), ['changing', 'changing', 'conflicting', 'partial'])
  await s.read()
  assert.equal(s.asked.length, 8)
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

test('a replaced record comes last, and gives way when the one that replaced it is found too', () => {
  const list = [r(1, 'decision', 'Tide?', ['old'], { replaced: true, by: 2 }), r(2, 'decision', 'Tide?', ['new'], { replaced: true, by: 3 }), r(3, 'decision', 'Current?', ['final']), r(4, 'plan', 'Other', ['tide'])]
  assert.deepEqual(found(list, 'tide'), [4, 2, 1])
  const all = ui.rows([{ slug: 'a', title: 'x', status: 'open', state: 'whole', records: list }])
  const show = query => ui.listed(ui.search(all, query)).map(x => x.seq)
  assert.deepEqual(show('tide'), [4, 2])
  assert.deepEqual(show('old'), [1])
})

test('a replaced record stays when the one that replaced it matches less', () => {
  const list = [r(1, 'plan', 'Plan, revision 1', ['Dredge the harbor'], { replaced: true, by: 2 }), r(2, 'plan', 'Plan, revision 2', ['Paint buoys'])]
  const all = ui.rows([{ slug: 'a', title: 'Harbor charts', status: 'open', state: 'whole', records: list }])
  const show = query => ui.listed(ui.search(all, query)).map(x => x.seq)
  assert.deepEqual(show('harbor'), [2, 1])
  assert.deepEqual(show('harbor charts'), [2, 1])
  assert.deepEqual(show('charts'), [2])
})

test('an accent matches however it was typed, and the mark takes the whole letter', () => {
  const one = 'Café plan', two = 'Café plan'.normalize('NFD')
  for (const text of [one, two]) for (const query of [one, two]) {
    assert.deepEqual(found([r(1, 'plan', text)], query), [1])
    assert.equal(ui.marked(text, ui.words(query)), `<mark>${text.slice(0, -5)}</mark> <mark>plan</mark>`)
  }
  assert.equal(ui.marked(two, ['cafe']), `<mark>${two.slice(0, -5)}</mark> plan`)
})

test('a handoff keeps its type', () => {
  const all = book('bay', 'Bay')
  all.push({ ...all[7], id: 've_9', seq: 9, kind: 'handoff', body: { from: 'mate', in_flight: ['Sounding'], next: 'Go on', questions: [] } })
  assert.deepEqual(records(detail('bay', answer('bay', 'Bay', all)))[0].type, 'handoff')
})

test('a match is marked in its passage, and record text stays text', () => {
  const long = 'word '.repeat(100) + 'the lantern <img src=x> burns ' + 'word '.repeat(100)
  const html = palette.groupsHTML([{ name: 'In the text', items: [{ id: 't', title: 'x', icon: 'voyage', run() {}, record: { ...r(1, 'result', 'x', ['first', long]), slug: 'a', voyage: '<b>', status: 'open' } }] }], 'lantern')
  assert.ok(html.includes('<mark>lantern</mark> &lt;img') && html.includes('&lt;b&gt;') && !html.includes('<img'))
  assert.ok(ui.passage(r(1, 'x', 'x', [long]), ['lantern']).length < 260)
  for (const [s, term, want] of [['ﬁne', 'f', '<mark>ﬁ</mark>ne'], ['ﬁne', 'i', '<mark>ﬁ</mark>ne'], ['aaa', 'a', '<mark>a</mark><mark>a</mark><mark>a</mark>'], ['İx', 'x', 'İ<mark>x</mark>']])
    assert.equal(ui.marked(s, [term]), want)
  assert.equal(ui.marked('<b> & <i>', ['<i>']), '&lt;b&gt; &amp; <mark>&lt;i&gt;</mark>')
  assert.equal(ui.marked('x <b>', ['x']), '<mark>x</mark> &lt;b&gt;')
  const opened = ui.foundHTML({ ...r(1, 'result', '<b>t', ['<b>l'], { evidence: ['<b>e'] }), slug: 'a', voyage: 'v', status: 'open' }, true)
  assert.ok(!opened.includes('<b>') && ['t', 'l', 'e'].every(x => opened.includes('&lt;b&gt;' + x)))
  // Two lines show, so a match far along is brought near the start.
  assert.ok(ui.passage(r(1, 'x', 'x', ['word '.repeat(30) + 'lantern']), ['lantern']).indexOf('lantern') < 60)
})

test('what could not be read is said', () => {
  const v = (title, state, more) => ({ slug: 'a', title, status: 'open', state, records: [], ...more })
  assert.deepEqual(ui.gaps([v('One', 'whole')]), [])
  assert.match(ui.gaps([v('One', 'unreadable'), v('Two', 'partial', { held: 5000, expected: 6000 })]).join(' '), /“One”.*Only 5,000 of 6,000 records were read from “Two”/)
  assert.match(ui.gaps([v('One', 'changing'), v('Two', 'conflicting')]).join(' '), /“One” changed while being read.*“Two” disagree/)
  assert.match(ui.gaps([], 'unreachable', T(1)).join(' '), /isn’t answering.*These records were read/)
})

test('Pages join the results under their own type, with their markup as text', () => {
  const page = 'pg_1', mark = '<img src=x>', saved = { page, title: 'Rota ' + mark, revision: 2, saved_at: T(3), paragraphs: ['## Week', '- [x] Post it', mark] }
  const all = [...ui.rows([]), ui.pageRow(saved, saved.paragraphs)]
  assert.deepEqual(ui.search(all, 'post week').map(r => [r.slug, r.type]), [[page, 'page']])
  assert.deepEqual(all[0].lines, ['Week', 'Post it', mark])
  const html = palette.groupsHTML([{ name: 'In the text', items: [{ id: 'p', title: all[0].title, icon: 'page', record: all[0], run() {} }] }], 'post')
  assert.ok(html.includes('<mark>Post</mark> it') && !html.includes('<img') && !html.includes('data-voyage-row'))
  assert.deepEqual([undefined, { state: 'ok', unread: 0, rows: [] }].map(ui.pageGaps), [[], []])
  assert.match(ui.pageGaps({ state: 'ok', unread: 1, rows: [] })[0], /One Page couldn’t be read/)
  assert.match(ui.pageGaps({ state: 'unavailable' })[0], /Pages couldn’t be read/)
  assert.match(ui.pageGaps({ state: 'unsupported' })[0], /^This Engine needs an update before it can save or show Pages, so they aren’t in these results\.$/)
})

test('the palette puts the closest names first, lists recent things before anything is typed, and keeps text as text', () => {
  const item = (id, title, more = {}) => ({ id, title, icon: 'page', run() {}, ...more })
  const all = [item('a', 'Tide of harbors', { at: 9 }), item('b', 'Harbor plan', { at: 1 }), item('c', 'Tides', { also: 'Harbor app', at: 5 }), item('d', 'New Voyage', { command: true }), item('e', '<b>', { at: 2 })]
  const shown = (query, recent = () => 0, texts = []) => palette.groups(all, texts, query, recent).map(g => [g.name, g.items.map(i => i.id)])
  assert.deepEqual(shown(''), [['Recent', ['a', 'c', 'e', 'b']], ['Commands', ['d']]])
  assert.deepEqual(shown('', id => id === 'b' ? 1 : 0)[0][1][0], 'b')
  assert.deepEqual(shown('harbor'), [['Go to', ['b', 'a', 'c']]])
  assert.deepEqual(shown('new v'), [['Commands', ['d']]])
  assert.deepEqual(shown('zz', undefined, [item('t', 'zz')]), [['In the text', ['t']]])
  const html = palette.groupsHTML(palette.groups([...all, item('v', 'Tiles', { voyage: 'tiles"' })], [], '', () => 1), '')
  assert.ok(html.includes('&lt;b&gt;') && !html.includes('<b>') && !html.includes('…'))
  assert.match(html, /data-voyage-row data-slug="tiles&quot;"/)
})

test('the quick fold and the one that keeps places agree', () => {
  for (const s of ['', 'Plain text', 'Crème BRÛLÉE', 'e\u0301 E\u0301', 'ΟΔΟΣ Σ ΣΑΣ', 'İstanbul ﬁn ½ Å ß', '한글 かんじ が', '👨‍👩‍👧 ⛵', 'a\nB\tC', '\u0327\u0301x'])
    assert.equal(ui.fold(s), ui.folded(s).text, s)
})

test('a view the app did not open is refused before any record is read', async () => {
  const main = fs.readFileSync(join(__dirname, '..', 'main.cjs'), 'utf8')
  const gate = main.slice(main.indexOf('  const trusted = (e)'), main.indexOf('  const broadcast ='))
  assert.ok(gate.includes('ipcMain.handle'))
  const channels = {}, frame = { url: 'app://page' }, sender = { mainFrame: frame }, url = 'app://page'
  const handle = new Function('ipcMain', 'views', 'url', 'log', gate + '; return handle')({ handle: (k, f) => { channels[k] = f } }, new Set([sender]), url, { traced: (_, run) => run() })
  let reads = 0
  // The journal registers its reading through this same gate.
  assert.match(fs.readFileSync(join(__dirname, '..', 'journal.cjs'), 'utf8'), /\n {2}handle\('journal-records'/)
  handle('journal-records', () => ++reads)
  for (const e of [{ sender: {}, senderFrame: frame }, { sender, senderFrame: { url } }, { sender, senderFrame: undefined }])
    assert.throws(() => channels['journal-records'](e))
  assert.equal(reads, 0)
  assert.equal(channels['journal-records']({ sender, senderFrame: frame }), 1)
})
