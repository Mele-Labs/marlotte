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
const { journalHTML, needsYouFocus, railVoyage, journalWaiting } = require(join(base, 'components/journal.js'))
const { railMove, trail } = require(join(base, 'components/rail.js'))
const { frame } = require(join(base, 'components/desktop.js'))

const at = '2026-12-16T21:30:00Z'
const decision = (entry, question, options = ['Yes', 'No'], waiting = 'owner') =>
  ({ level: 'recorded', by: 'first-mate', at, entry, question, options, waiting })
const view = (over = {}) => ({
  state: 'ready', read: at, voyage: { slug: 'v', title: 'Desktop restyle', status: 'open', recorded: at },
  revision: 1, steps: [], decisions: [], decided: [], omitted: 0, partial: false, ...over,
})
const band = html => html.match(/<section data-waiting[\s\S]*?<\/section>/)[0]

test('one decision: the band holds it inline under Needs you, with its keycap', () => {
  const html = journalHTML(view({ decisions: [decision('d1', 'Ship it?')] }))
  const b = band(html)
  assert.match(b, /data-needs-you="one"/)
  assert.match(b, /<h2 id="journal-waiting" tabindex="-1">.*Needs you<kbd data-keycap aria-hidden="true">⌘⇧D<\/kbd><\/h2>/)
  assert.match(b, /<article data-decision="d1">/)
  assert.doesNotMatch(b, /data-needs-row|Nothing needs you/)
  // The band comes before the plan.
  assert.ok(html.indexOf('data-waiting') < html.indexOf('data-plan'))
})

test('several: the first inline in journal order, the others one line each that opens to the same card', () => {
  const html = journalHTML(view({ decisions: [decision('d1', 'First?'), decision('d2', 'Second?'), decision('d3', 'Third?')] }))
  const b = band(html)
  assert.match(b, /data-needs-you="several"/)
  const first = b.indexOf('<article data-decision="d1">'), rows = b.indexOf('data-needs-rows')
  assert.ok(first > 0 && first < rows, 'the first decision is inline, above the rows')
  assert.equal(b.match(/<details data-evidence="needs-d[23]" data-needs-row>/g).length, 2)
  assert.match(b, /<summary><span data-diamond>.*<\/span><span>Second\?<\/span><\/summary><article data-decision="d2">/s)
  assert.ok(b.indexOf('Second?') < b.indexOf('Third?'))
  assert.doesNotMatch(b, /data-evidence="needs-d1"/)
})

test('nothing waits: one quiet line, no box, no heading and no keycap', () => {
  for (const decisions of [[], [decision('d9', 'Theirs?', [], 'architecture-principal')]]) {
    const b = band(journalHTML(view({ decisions })))
    assert.match(b, /data-needs-you="none"/)
    assert.match(b, /<p id="journal-waiting" data-nothing tabindex="-1">.*<span>Nothing needs you<\/span><\/p>/s)
    assert.doesNotMatch(b, /<h2|kbd|data-decision|Needs you</)
  }
  // Someone else's decision stays out of the band, under Other open decisions.
  assert.match(journalHTML(view({ decisions: [decision('d9', 'Theirs?', [], 'architecture-principal')] })), /Other open decisions<\/h2><article data-decision="d9">/)
})

test('not ready: no band at all, and ⌘⇧D has nowhere to go', () => {
  for (const state of ['empty', 'unreachable', 'unavailable']) {
    assert.doesNotMatch(journalHTML({ state }), /data-waiting|Needs you/)
    assert.equal(needsYouFocus({ state }), null)
  }
  assert.equal(needsYouFocus(null), null)
})

test('⌘⇧D: the first open decision’s first option, or its words when it has none', () => {
  const sitting = {}
  assert.equal(needsYouFocus(view({ sitting, decisions: [decision('d1', 'A?'), decision('d2', 'B?')] })), 'answer-d1-0')
  assert.equal(needsYouFocus(view({ sitting, decisions: [decision('d1', 'A?', [])] })), 'answer-d1-text')
  // An answered decision is passed over; a refused one is open again.
  const recorded = { state: 'recorded', kind: 'decision', said: 'Yes' }
  assert.equal(needsYouFocus(view({ sitting: { d1: recorded }, decisions: [decision('d1', 'A?'), decision('d2', 'B?', [])] })), 'answer-d2-text')
  assert.equal(needsYouFocus(view({ sitting: { d1: { ...recorded, state: 'refused' } }, decisions: [decision('d1', 'A?')] })), 'answer-d1-0')
  // Every one answered: the band's heading. Read only: the first question. Nothing: the quiet line.
  assert.equal(needsYouFocus(view({ sitting: { d1: recorded }, decisions: [decision('d1', 'A?')] })), 'journal-waiting')
  assert.equal(needsYouFocus(view({ decisions: [decision('d1', 'A?')] })), 'q-d1')
  assert.equal(needsYouFocus(view()), 'journal-waiting')
  // The target exists in the markup the overview draws.
  for (const v of [view({ sitting, decisions: [decision('d1', 'A?')] }), view({ sitting, decisions: [decision('d1', 'A?', [])] }), view({ decisions: [decision('d1', 'A?')] }), view()])
    assert.match(journalHTML(v), new RegExp('id="' + needsYouFocus(v) + '"'))
})

test('Record answer carries ⌘↵ as its shortcut', () => {
  const html = journalHTML(view({ sitting: {}, decisions: [decision('d1', 'A?')] }))
  assert.match(html, /aria-keyshortcuts="Meta\+Enter">Record answer <kbd data-keycap aria-hidden="true">⌘↵<\/kbd><\/button>/)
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
  assert.match(h, /<button data-rail-toggle aria-label="Sidebar" aria-expanded="false" aria-controls="rail" aria-keyshortcuts="Meta\+Backslash">/)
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
  const { icon } = require(join(base, 'design/ui.js'))
  assert.ok(railVoyage({ title: 'T', status: '' }).startsWith(icon('voyage')))
  assert.ok(railVoyage({ title: 'T', status: 'open' }).startsWith(icon('dot')))
  assert.match(railVoyage({ title: '<b>', status: 'open' }), /<span>&lt;b&gt;<\/span>/)
  assert.doesNotMatch(railVoyage({ title: 'T', status: 'open' }), /Waits on you|data-diamond/)
  assert.match(railVoyage({ title: 'T', status: 'held' }, true), /data-diamond.*class="visually-hidden">, On hold, Waits on you</s)
  // The open Voyage waits only when its own journal says a question waits on the owner.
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
