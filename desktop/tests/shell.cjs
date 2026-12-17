'use strict'
// node --test desktop/tests/shell.cjs. The shell and the Voyage overview, as markup:
// the Needs you band in its three states, where ⌘⇧D lands, the top row's path and
// the rail's tree and keys. The live DOM behaviour is probed in the hidden renders.
const { test, after } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const { execFileSync } = require('node:child_process')
const { tmpdir } = require('node:os')
const { join } = require('node:path')

const base = fs.realpathSync(fs.mkdtempSync(join(tmpdir(), 'shell-')))
after(() => fs.rmSync(base, { recursive: true, force: true }))
execFileSync('tsc', ['--strict', '--target', 'es2022', '--module', 'commonjs', '--skipLibCheck', '--outDir', base,
  'workspace/components/journal.ts', 'workspace/components/rail.ts', 'workspace/components/desktop.ts'],
  { cwd: join(__dirname, '../..'), stdio: 'inherit' })
const { journalHTML, needsYouFocus, railVoyage, journalWaiting, oldestFirst, recordLabel, needsYouShortcut } = require(join(base, 'components/journal.js'))
const { icon } = require(join(base, 'design/ui.js'))
const { railMove, trail } = require(join(base, 'components/rail.js'))
const { frame } = require(join(base, 'components/desktop.js'))

const at = '2026-12-16T21:30:00Z'
// Each decision made here is newer than the last: its journal seq counts up.
let seq = 100
const decision = (entry, question, options = ['Yes', 'No'], waiting = 'owner') =>
  ({ level: 'recorded', by: 'first-mate', at, seq: ++seq, entry, question, options, waiting })
const view = (over = {}) => ({
  state: 'ready', read: at, voyage: { slug: 'v', title: 'Desktop restyle', status: 'open', recorded: at },
  revision: 1, steps: [], decisions: [], decided: [], omitted: 0, partial: false, ...over,
})
const band = html => html.match(/<section data-waiting[\s\S]*?<\/section>/)[0]

test('one decision: the band holds it inline under Needs you, with its keycap', () => {
  const html = journalHTML(view({ decisions: [decision('d1', 'Ship it?')] }))
  const b = band(html)
  assert.match(b, /data-needs-you="one"/)
  assert.match(b, /<h2 id="journal-waiting" tabindex="-1" aria-keyshortcuts="Meta\+Shift\+D">.*<span>Needs you<\/span><kbd data-keycap aria-hidden="true">⌘⇧D<\/kbd><\/h2>/)
  assert.match(b, /<article data-decision="d1">/)
  assert.doesNotMatch(b, /data-needs-row|Nothing needs you/)
  // The band comes before the plan.
  assert.ok(html.indexOf('data-waiting') < html.indexOf('data-plan'))
})

test('several: the oldest inline, the others one line each that opens to the same card', () => {
  const html = journalHTML(view({ decisions: [decision('d1', 'First?'), decision('d2', 'Second?'), decision('d3', 'Third?')] }))
  const b = band(html)
  assert.match(b, /data-needs-you="several"/)
  const first = b.indexOf('<article data-decision="d1">'), rows = b.indexOf('data-needs-rows')
  assert.ok(first > 0 && first < rows, 'the first decision is inline, above the rows')
  assert.equal(b.match(/<details data-evidence="needs-d[23]" data-needs-row>/g).length, 2)
  // A row is a plain disclosure: its question in ink, no diamond of its own.
  assert.match(b, /<summary>Second\?<\/summary><article data-decision="d2">/)
  assert.equal(b.match(/data-diamond/g).length, 1, 'one diamond, on the heading')
  assert.ok(b.indexOf('Second?') < b.indexOf('Third?'))
  assert.doesNotMatch(b, /data-evidence="needs-d1"/)
})

test('nothing waits: one quiet line, no box, no heading and no keycap', () => {
  for (const decisions of [[], [decision('d9', 'Theirs?', [], 'architecture-principal')]]) {
    const b = band(journalHTML(view({ decisions })))
    assert.match(b, /data-needs-you="none"/)
    assert.match(b, /<p id="journal-waiting" data-nothing tabindex="-1" aria-keyshortcuts="Meta\+Shift\+D">.*<span>Nothing needs you<\/span><\/p>/s)
    assert.doesNotMatch(b, /<h2|kbd|data-decision|Needs you</)
  }
  // Someone else's decision stays out of the band, under Other open decisions.
  assert.match(journalHTML(view({ decisions: [decision('d9', 'Theirs?', [], 'architecture-principal')] })), /Other open decisions<\/h2><article data-decision="d9">/)
})

test('not ready: no band at all, and ⌘⇧D lands on the status line that says why', () => {
  for (const state of ['empty', 'unreachable', 'unavailable', 'outdated']) {
    assert.doesNotMatch(journalHTML({ state }), /data-waiting|Needs you/)
    assert.equal(needsYouFocus({ state }), 'journal-status')
    assert.match(journalHTML({ state }), /<p id="journal-status" tabindex="-1" role="status">/)
  }
  assert.equal(needsYouFocus(null), 'journal-status')
  assert.match(journalHTML(null), /id="journal-status" tabindex="-1" role="status">Reading the journal…</)
})

test('⌘⇧D: the first open decision’s first option, or its words when it has none', () => {
  const sitting = {}
  assert.equal(needsYouFocus(view({ sitting, decisions: [decision('d1', 'A?'), decision('d2', 'B?')] })), 'answer-d1-0')
  assert.equal(needsYouFocus(view({ sitting, decisions: [decision('d1', 'A?', [])] })), 'answer-d1-text')
  // An answered decision is passed over; a refused one is open again.
  const recorded = { state: 'recorded', kind: 'decision', said: 'Yes' }
  assert.equal(needsYouFocus(view({ sitting: { d1: recorded }, decisions: [decision('d1', 'A?'), decision('d2', 'B?', [])] })), 'answer-d2-text')
  assert.equal(needsYouFocus(view({ sitting: { d1: { ...recorded, state: 'refused' } }, decisions: [decision('d1', 'A?')] })), 'answer-d1-0')
  // Every one answered: the quiet line. Read only: the first question. Nothing: the quiet line.
  assert.equal(needsYouFocus(view({ sitting: { d1: recorded }, decisions: [decision('d1', 'A?')] })), 'journal-waiting')
  assert.equal(needsYouFocus(view({ decisions: [decision('d1', 'A?')] })), 'q-d1')
  assert.equal(needsYouFocus(view()), 'journal-waiting')
  // The target exists in the markup the overview draws.
  for (const v of [view({ sitting, decisions: [decision('d1', 'A?')] }), view({ sitting, decisions: [decision('d1', 'A?', [])] }), view({ decisions: [decision('d1', 'A?')] }), view()])
    assert.match(journalHTML(v), new RegExp('id="' + needsYouFocus(v) + '"'))
})

test('⌘⇧D from anywhere, until the Sitting is built: the open Voyage\'s overview, or a line when none was ever opened', () => {
  const sitting = {}
  // The open Voyage, from any view: its overview, on the band's target.
  assert.deepEqual(needsYouShortcut(view({ sitting, decisions: [decision('d1', 'A?')] })), { open: true, focus: 'answer-d1-0' })
  assert.deepEqual(needsYouShortcut(view({ sitting })), { open: true, focus: 'journal-waiting' })
  // The Engine away: the host keeps the Voyage last opened, marked lost, and ⌘⇧D still opens it on its band.
  assert.deepEqual(needsYouShortcut(view({ sitting, lost: 'unreachable', decisions: [decision('d2', 'B?', [])] })), { open: true, focus: 'answer-d2-text' })
  // No Voyage ever opened: say so, go nowhere, move no focus.
  assert.deepEqual(needsYouShortcut({ state: 'empty', voyages: [] }), { say: 'Nothing needs you' })
  // Not read yet, or the read failed: nothing is known, so the overview's status line, which says what is true.
  // It never claims "Nothing needs you" there.
  for (const v of [null, { state: 'unreachable' }, { state: 'unavailable' }, { state: 'outdated' }]) {
    assert.deepEqual(needsYouShortcut(v), { open: true, focus: 'journal-status' })
    assert.doesNotMatch(journalHTML(v), /Nothing needs you/)
  }
})

test('Record answer carries ⌘↵ as its shortcut', () => {
  const html = journalHTML(view({ sitting: {}, decisions: [decision('d1', 'A?')] }))
  assert.match(html, /aria-keyshortcuts="Meta\+Enter">Record answer <kbd data-keycap aria-hidden="true">⌘↵<\/kbd><\/button>/)
  assert.ok(html.includes('>' + recordLabel + '</button>'))
})

test('oldest first by journal seq, whatever order the decisions arrive in', () => {
  const [a, b, c] = [decision('a', 'A?'), decision('b', 'B?'), decision('c', 'C?')]
  for (const list of [[c, a, b], [b, c, a], [a, b, c], [c, b, a]])
    assert.deepEqual(oldestFirst(list).map(d => d.entry), ['a', 'b', 'c'])
  // Seq wins over time. One the read didn't reach has no seq and comes after every one with a seq,
  // which keep their own order; among those without, time, else the brief's order reversed.
  assert.deepEqual(oldestFirst([{ entry: 'x', seq: 2, at: '2026-01-01T00:00:00Z' }, { entry: 'y', seq: 1, at: '2026-12-01T00:00:00Z' }]).map(d => d.entry), ['y', 'x'])
  assert.deepEqual(oldestFirst([{ entry: 'x', at: '2026-01-01T00:00:00Z' }, { entry: 'y', seq: 1, at: '2026-12-01T00:00:00Z' }]).map(d => d.entry), ['y', 'x'])
  const at = '2026-12-01T00:00:00Z'
  assert.deepEqual(oldestFirst([{ entry: 'd-unread' }, { entry: 'hb-step1', seq: 5, at }, { entry: 'hb-step2', seq: 10, at }]).map(d => d.entry), ['hb-step1', 'hb-step2', 'd-unread'])
  assert.deepEqual(oldestFirst([{ entry: 'u1', at: '2026-12-02T00:00:00Z' }, { entry: 'hb', seq: 10 }, { entry: 'u0', at: '2026-12-01T00:00:00Z' }]).map(d => d.entry), ['hb', 'u0', 'u1'])
  assert.deepEqual(oldestFirst([{ entry: 'newest' }, { entry: 'middle' }, { entry: 'oldest' }]).map(d => d.entry), ['oldest', 'middle', 'newest'])
  // The band and ⌘⇧D follow it: the oldest is inline and focused, not the array's first.
  const v = view({ sitting: {}, decisions: [c, a, b] })
  const html = band(journalHTML(v))
  assert.ok(html.indexOf('<article data-decision="a">') < html.indexOf('data-needs-rows'))
  assert.ok(html.indexOf('needs-b') < html.indexOf('needs-c'))
  assert.equal(needsYouFocus(v), 'answer-a-0')
})

test('answered: Needs you only while something is open; answers stay below, quiet', () => {
  const recorded = { state: 'recorded', kind: 'decision', said: 'Yes' }
  const [d1, d2, d3] = [decision('d1', 'A?'), decision('d2', 'B?'), decision('d3', 'C?')]
  // The only decision recorded: the quiet line, its answer still shown, and the rail and Home agree.
  for (const state of ['recorded', 'held', 'sending', 'unknown', 'unchecked', 'stale']) {
    const v = view({ sitting: { d1: { ...recorded, state } }, decisions: [d1] })
    const b = band(journalHTML(v))
    assert.match(b, /data-needs-you="none"/, state)
    assert.match(b, /Nothing needs you<\/span><\/p>\s*<div data-settled><article data-decision="d1">/, state)
    assert.doesNotMatch(b, /<h2|data-diamond|kbd|data-asserted/, state)
    assert.equal(journalWaiting(v), '', state)
    assert.equal(needsYouFocus(v), 'journal-waiting', state)
  }
  // Refused is open again: Needs you, inline, and counted.
  const refused = view({ sitting: { d1: { ...recorded, state: 'refused' } }, decisions: [d1] })
  assert.match(band(journalHTML(refused)), /data-needs-you="one"[\s\S]*Needs you[\s\S]*<article data-decision="d1">/)
  assert.match(journalWaiting(refused), /^1 question waits/)
  // Several, the oldest recorded: the next open one goes inline, the last is a row, the answered one is quiet below.
  const v = view({ sitting: { d1: recorded }, decisions: [d3, d2, d1] })
  const b = band(journalHTML(v))
  assert.match(b, /data-needs-you="several"/)
  const inline = b.indexOf('<article data-decision="d2">'), rows = b.indexOf('data-needs-rows'), quiet = b.indexOf('<div data-settled><article data-decision="d1">')
  assert.ok(inline > 0 && inline < rows && rows < quiet, 'open inline, then open rows, then the answered one')
  assert.doesNotMatch(b, /needs-d1|needs-d2/)
  assert.match(journalWaiting(v), /^2 questions wait/)
  // An answer whose decision left the open list is quiet too, and nothing else is open.
  const gone = view({ sitting: { d9: { ...recorded, question: 'Gone?' } }, decisions: [] })
  assert.match(band(journalHTML(gone)), /data-needs-you="none"[\s\S]*<div data-settled><article data-decision="d9"><div><strong>Gone\?/)
})

// A step whose assignment has a handback waiting on the owner, recorded at `seq`.
const handback = (id, title, hseq, extra = {}) => ({ level: 'recorded', at, id, title, status: 'in_progress',
  assignment: { level: 'recorded', at, entry: 'as-' + id, step: id, holder: { role: 'desktop-implementer' }, checks: [],
    handback: { level: 'recorded', at, entry: 'hb-' + id, seq: hseq, outcome: 'Done.', claims: [], commits: [], refs: [] }, ...extra } })

test('handbacks: open ones need you beside the decisions, oldest first; a pressed one stays below until recorded', () => {
  const d = decision('d1', 'A?') // seq above every handback here, so newer than both
  const [s1, s2] = [handback('s1', 'Build the rail', 10), handback('s2', 'Lay out the overview', 5)]
  // Open: the older handback goes inline, as a line naming its step with a button to it there.
  const v = view({ sitting: {}, decisions: [d], steps: [s1, s2] })
  const b = band(journalHTML(v))
  assert.match(b, /data-needs-you="several"/)
  const inline = b.indexOf('<p data-waiting-handback>' + icon('chev') + '<button type="button" id="open-as-s2" data-open-handback="as-s2">Handback for step 2, Lay out the overview</button></p>')
  const rows = b.indexOf('data-needs-rows')
  assert.ok(inline > 0 && inline < rows, 'the oldest, a handback, is inline')
  // A handback's row is its line, not a disclosure of the same words.
  assert.ok(b.indexOf('id="open-as-s1"') > rows && b.indexOf('id="open-as-s1"') < b.indexOf('needs-d1'))
  assert.doesNotMatch(b, /needs-as-/)
  assert.equal(needsYouFocus(v), 'open-as-s2')
  assert.equal(journalWaiting(v), '1 question and 2 handbacks wait on you in Desktop restyle')
  // Pressed and not yet recorded: below, quiet, with how it stands; nothing open says "Nothing needs you".
  const held = { kind: 'acceptance', state: 'held', handback: 'hb-s2', said: 'Meets the brief.' }
  const p = view({ sitting: { 'as-s2': held }, steps: [s2] })
  const q = band(journalHTML(p))
  assert.match(q, /data-needs-you="none"[\s\S]*<div data-settled><p data-waiting-handback><svg[^>]*>.*?<\/svg><button[^>]*>Handback for step 1, Lay out the overview<\/button><span>· Not recorded yet<\/span><\/p>/)
  assert.doesNotMatch(q, /<h2|data-asserted/)
  assert.equal(journalWaiting(p), '')
  assert.equal(needsYouFocus(p), 'journal-waiting')
  // Refused is open again.
  const r = view({ sitting: { 'as-s2': { ...held, state: 'refused' } }, steps: [s2] })
  assert.match(band(journalHTML(r)), /data-needs-you="one"[\s\S]*id="open-as-s2"/)
  // Recorded, accepted or sent back: it no longer waits and isn't listed.
  for (const over of [{ sitting: { 'as-s2': { ...held, state: 'recorded' } }, steps: [s2] },
    { sitting: {}, steps: [handback('s2', 'Lay out the overview', 5, { accepted: { level: 'recorded', at, acceptedBy: 'owner', judgment: 'Good.' } })] }]) {
    const b2 = band(journalHTML(view(over)))
    assert.match(b2, /data-needs-you="none"/)
    assert.doesNotMatch(b2, /data-waiting-handback/)
  }
  // Read only: listed and open, named with no button, and ⌘⇧D goes to the heading.
  const ro = view({ steps: [s2] })
  assert.match(band(journalHTML(ro)), /data-needs-you="one"[\s\S]*<p data-waiting-handback><svg[^>]*>.*?<\/svg>Handback for step 1, Lay out the overview<\/p>/)
  assert.equal(needsYouFocus(ro), 'journal-waiting')
})

test('briefing beside the plan when there is one; the plan alone otherwise', () => {
  const ruling = { level: 'recorded', by: 'first-mate', at, question: 'Q?', resolution: 'A.' }
  const two = journalHTML(view({ decided: [ruling] }))
  assert.match(two, /<div data-columns="2">\s*<div data-briefing><section data-decided/)
  assert.ok(two.indexOf('data-briefing') < two.indexOf('data-plan-column'))
  const one = journalHTML(view())
  assert.match(one, /<div data-columns="1">\s*<div data-plan-column>/)
  assert.doesNotMatch(one, /data-briefing/)
})

test('a plan row’s holder: a monogram when the role has no portrait, never another role’s face', () => {
  const step = { level: 'recorded', by: 'first-mate', at, id: 's1', title: 'Build it', status: 'running',
    assignment: { level: 'recorded', by: 'first-mate', at, entry: 'a1', step: 's1', holder: { role: 'desktop-implementer', provider: 'openai' }, checks: [] } }
  const html = journalHTML(view({ steps: [step] }))
  assert.match(html, /<div data-holder><span class="face" data-face data-monogram aria-hidden="true">DI<\/span><p data-assignment>/)
  assert.doesNotMatch(html, /<img/)
  global.art = { 'art/surveyor.neutral.png': 'data:image/png;base64,AA' }
  try {
    const own = journalHTML(view({ steps: [{ ...step, assignment: { ...step.assignment, holder: { role: 'surveyor' } } }] }))
    assert.match(own, /<img class="face" data-face alt="" src="data:image\/png;base64,AA">/)
    assert.doesNotMatch(journalHTML(view({ steps: [step] })), /<img/)
  } finally { delete global.art }
})

test('path: Ship / Voyage / Overview in the journal, Ship / place in the other modes', () => {
  assert.deepEqual(trail('journal', 'Desktop restyle'), { crumb: 'Desktop restyle', current: 'Overview' })
  assert.deepEqual(trail('operator', 'x'), { current: 'Voyage' })
  assert.deepEqual(trail('buildPlan', 'x'), { current: 'Build Marlotte' })
  assert.deepEqual(trail('labels', 'x'), { current: 'Page labels' })
  for (const mode of ['operator', 'buildPlan', 'labels']) assert.doesNotMatch(trail(mode, 'x').current, /\/|Home/)
})

// A root with just what frame touches: a header, a nav and the return row.
function fakeRoot() {
  const el = () => ({ innerHTML: '', id: '', attrs: {}, setAttribute(k, v) { this.attrs[k] = v }, insertAdjacentHTML(where, html) { this.innerHTML = where === 'afterbegin' ? html + this.innerHTML : this.innerHTML + html } })
  const parts = { header: el(), nav: el(), '[data-return]': el() }
  return { parts, querySelector: s => parts[s] }
}
// frame draws the emblem from the page's art; here there is none to draw.
const framed = (root, name) => {
  global.art = {}
  try { frame(root, name) } finally { delete global.art }
}

test('top row: toggle, Ship switcher, a hidden Voyage crumb, then the current place as the page', () => {
  const { parts, ...root } = fakeRoot()
  framed(root, 'Marlotte <Ship>')
  const h = parts.header.innerHTML
  const order = ['data-rail-toggle', 'class="ship"', 'data-crumb hidden', 'class="current" aria-current="page"', 'data-do="settings"']
  order.reduce((last, s) => { const i = h.indexOf(s); assert.ok(i > last, s); return i }, -1)
  assert.match(h, /<button data-rail-toggle aria-label="Sidebar" title="Show sidebar \(⌘\\\)" aria-expanded="false" aria-controls="rail" aria-keyshortcuts="Meta\+Backslash">/)
  // The Ship menu keeps its items, as buttons.
  assert.match(h, /<div role="menu" id="destinations" hidden>\s*<h3>Marlotte &lt;Ship&gt;<\/h3><button class="nav" role="menuitem" data-link="home">.*<button class="nav" role="menuitem" data-link="conversations">.*data-link="settings"/s)
  assert.doesNotMatch(h + parts.nav.innerHTML, /\bJob\b|\bFleet\b|⌘K/)
})

test('rail: a tree of treeitems with one tab stop', () => {
  const { parts, ...root } = fakeRoot()
  framed(root, 'Marlotte')
  assert.equal(parts.nav.id, 'rail')
  assert.equal(parts.nav.attrs['aria-label'], 'Marlotte')
  const n = parts.nav.innerHTML
  assert.match(n, /^<ul role="tree" aria-label="Marlotte"><li class="nav" role="treeitem" tabindex="0" data-place="home">.*<span data-word="home"><\/span><\/li><li class="nav" role="treeitem" tabindex="-1" data-place="conversations">.*<\/li><\/ul>$/s)
  assert.equal(n.match(/tabindex="0"/g).length, 1)
  assert.doesNotMatch(n, /<button/)
})

test('rail Voyage rows: the Engine’s status in the app’s words, and waiting only when said', () => {
  const words = s => (railVoyage({ title: 'T', status: s }).match(/class="visually-hidden">, ([^<]*)</) ?? [])[1]
  assert.equal(words('open'), undefined)
  assert.equal(words('held'), 'On hold')
  assert.equal(words('done'), 'Done')
  assert.equal(words('archived'), 'Archived')
  assert.equal(words('mystery'), 'Unknown')
  // An unknown status claims none: not the open dot, the plain Voyage mark.
  assert.ok(railVoyage({ title: 'T', status: '' }).startsWith(icon('voyage')))
  // Open has no word, so no glyph either; the slot stays, so the title lines up.
  assert.ok(railVoyage({ title: 'T', status: 'open' }).startsWith('<span data-glyph-slot></span><span title="T">T</span>'))
  assert.doesNotMatch(railVoyage({ title: 'T', status: 'open' }), /<svg/)
  // A long title is cut to fit; the whole of it is in the label's title.
  const long = 'A'.repeat(90)
  assert.match(railVoyage({ title: long, status: 'open' }), new RegExp(`<span title="${long}">${long}</span>`))
  assert.match(railVoyage({ title: '<b>', status: 'open' }), /<span title="&lt;b&gt;">&lt;b&gt;<\/span>/)
  assert.doesNotMatch(railVoyage({ title: 'T', status: 'open' }), /Waits on you|data-diamond/)
  assert.match(railVoyage({ title: 'T', status: 'held' }, true), /data-diamond.*class="visually-hidden">, On hold, Waits on you</s)
  // The open Voyage waits only when its own journal says something waits on the owner: a question or a handback.
  assert.equal(journalWaiting(view()), '')
  assert.notEqual(journalWaiting(view({ decisions: [decision('d1', 'A?')] })), '')
})

test('rail keys: up, down, ends, expand and collapse, open', () => {
  // Home, Conversations, the open Voyage (expanded) and its Overview, then another Voyage.
  const rows = [{ parent: -1 }, { parent: -1 }, { parent: -1, expanded: true }, { parent: 2 }, { parent: -1 }]
  assert.deepEqual(railMove(rows, 0, 'ArrowDown'), { focus: 1 })
  assert.deepEqual(railMove(rows, 4, 'ArrowDown'), {})
  assert.deepEqual(railMove(rows, 0, 'ArrowUp'), {})
  assert.deepEqual(railMove(rows, 3, 'ArrowUp'), { focus: 2 })
  assert.deepEqual(railMove(rows, 3, 'Home'), { focus: 0 })
  assert.deepEqual(railMove(rows, 0, 'End'), { focus: 4 })
  assert.deepEqual(railMove(rows, 2, 'ArrowRight'), { focus: 3 })
  assert.deepEqual(railMove(rows, 2, 'ArrowLeft'), { collapse: 2 })
  assert.deepEqual(railMove(rows, 3, 'ArrowLeft'), { focus: 2 })
  assert.deepEqual(railMove(rows, 0, 'ArrowLeft'), {})
  assert.deepEqual(railMove(rows, 0, 'ArrowRight'), {})
  assert.deepEqual(railMove(rows, 1, 'Enter'), { activate: 1 })
  assert.deepEqual(railMove(rows, 1, ' '), { activate: 1 })
  // Collapsed: Right expands, and the child is no longer a row.
  const shut = [{ parent: -1 }, { parent: -1, expanded: false }, { parent: -1 }]
  assert.deepEqual(railMove(shut, 1, 'ArrowRight'), { expand: 1 })
  assert.deepEqual(railMove(shut, 1, 'ArrowDown'), { focus: 2 })
  // Keys the tree doesn't own, and rows it doesn't have.
  assert.equal(railMove(rows, 0, 'a'), null)
  assert.equal(railMove(rows, 0, 'Tab'), null)
  assert.equal(railMove(rows, -1, 'ArrowDown'), null)
  assert.equal(railMove([], 0, 'ArrowDown'), null)
})
