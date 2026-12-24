'use strict'
// node --test desktop/tests/shell.cjs. The shell and the Voyage overview, as markup:
// the Needs you band in its three states, where ⌘⇧D lands, the top row's path and
// the rail's tree and keys; the Sitting, a step and the Review. The live DOM behaviour
// is probed in the hidden renders.
const { test, after } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const { execFileSync } = require('node:child_process')
const { tmpdir } = require('node:os')
const { join } = require('node:path')

const base = fs.realpathSync(fs.mkdtempSync(join(tmpdir(), 'shell-')))
after(() => fs.rmSync(base, { recursive: true, force: true }))
execFileSync('tsc', ['--strict', '--target', 'es2022', '--module', 'commonjs', '--skipLibCheck', '--outDir', base,
  'workspace/components/journal.ts', 'workspace/components/rail.ts', 'workspace/components/desktop.ts', 'workspace/model/preferences.ts'],
  { cwd: join(__dirname, '../..'), stdio: 'inherit' })
const { journalHTML, needsYouFocus, railVoyage, journalWaiting, oldestFirst, recordLabel, needsYouShortcut,
  sittingHTML, sittingCount, sittingName, sittingListed, sittingChosen, sittingFocus, sittingNext, sittingOutcome, railSitting,
  stepHTML, reviewHTML } = require(join(base, 'components/journal.js'))
const { icon } = require(join(base, 'design/ui.js'))
const { railMove, railWidth, railKey, railStep, railCut, railTip, trail } = require(join(base, 'components/rail.js'))
const prefs = require(join(base, 'model/preferences.js'))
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
// A step whose assignment has a handback waiting on the owner, recorded at `seq`.
const handback = (id, title, hseq, extra = {}) => ({ level: 'recorded', at, id, title, status: 'in_progress',
  assignment: { level: 'recorded', at, entry: 'as-' + id, step: id, holder: { role: 'desktop-implementer' }, checks: [],
    handback: { level: 'recorded', at, entry: 'hb-' + id, seq: hseq, outcome: 'Done.', claims: [], commits: [], refs: [] }, ...extra } })

// One row in Needs you: its diamond, its question, and Open, described by the question.
const needRow = (entry, attr) => new RegExp(`<li data-need="${entry}"><span data-diamond>[\\s\\S]*?<p id="need-${entry}">[\\s\\S]*?<button type="button" id="open-${entry}" ${attr}="${entry}"[^>]*aria-describedby="need-${entry}">Open</button>`)

test('the overview: the title as h1 with no label over it, that focus can land on, then Needs you, the plan, the handoff and Decided in that order', () => {
  const ruling = { level: 'recorded', by: 'first-mate', at, question: 'Q?', resolution: 'A.' }
  const handoff = { from: 'first-mate', at, next: 'Build it.', inFlight: [], questions: [] }
  const html = journalHTML(view({ sitting: {}, decisions: [decision('d1', 'A?')], decided: [ruling], handoff,
    steps: [{ level: 'recorded', at, id: 's1', title: 'Build', status: 'running' }] }))
  assert.match(html, /<\/div>\s*<h1 id="journal-title" tabindex="-1">Desktop restyle<\/h1>/)
  // The markup runs in the stacked order; at 1200 pt and up the plan takes the right column.
  const order = ['<div data-columns>', 'data-waiting', '<div data-plan-column>', 'data-handoff', 'data-decided']
  order.reduce((last, s) => { const i = html.indexOf(s); assert.ok(i > last, s); return i }, -1)
  assert.match(html, /<h2 id="journal-plan">Plan<\/h2>\s*<p class="journey-note" data-plan-count>1 step · Revision 1<\/p>/)
  // No Underway list and no Outcomes so far: the Engine records neither yet.
  assert.doesNotMatch(html, /Underway|Outcomes so far|data-briefing/)
  // Every page's h1 takes focus after Open.
  assert.match(journalHTML(null), /<h1[^>]*tabindex="-1"/)
})

test('one decision: one row under Needs you, its count neutral, the keycap beside it, Open primary', () => {
  const b = band(journalHTML(view({ sitting: {}, decisions: [{ ...decision('d1', 'Ship it?'), recommendation: 'Yes' }] })))
  assert.match(b, /data-needs-you="one"/)
  assert.match(b, /<h2 id="journal-waiting"><span>Needs you<\/span><span data-count>1<\/span><kbd data-keycap aria-hidden="true">⌘⇧D<\/kbd><\/h2>/)
  assert.match(b, needRow('d1', 'data-open-sitting'))
  assert.match(b, /id="open-d1" data-open-sitting="d1" class="primary" aria-keyshortcuts="Meta\+Shift\+D"/)
  assert.match(b, /<p class="journey-note">Recommended: Yes<\/p>/)
  // The decision is answered in the Sitting, not inline here.
  assert.doesNotMatch(b, /<article data-decision|data-answer|Nothing needs you/)
})

test('several: one row each, oldest first; only the first Open is primary', () => {
  const [d1, d2, d3] = [decision('d1', 'First?'), decision('d2', 'Second?'), decision('d3', 'Third?')]
  const b = band(journalHTML(view({ sitting: {}, decisions: [d3, d1, d2] })))
  assert.match(b, /data-needs-you="several"/)
  assert.match(b, /<span data-count>3<\/span>/)
  assert.equal(b.match(/<li data-need=/g).length, 3)
  assert.equal(b.match(/data-diamond/g).length, 3, 'a diamond on each row, none on the heading')
  for (const d of ['d1', 'd2', 'd3']) assert.match(b, needRow(d, 'data-open-sitting'))
  assert.ok(b.indexOf('First?') < b.indexOf('Second?') && b.indexOf('Second?') < b.indexOf('Third?'))
  assert.equal(b.match(/class="primary"/g).length, 1)
  assert.match(b, /id="open-d1"[^>]*class="primary"/)
})

test('nothing waits: the calm line alone, focusable, with no glyph, heading, count or keycap', () => {
  for (const decisions of [[], [decision('d9', 'Theirs?', [], 'architecture-principal')]]) {
    const b = band(journalHTML(view({ decisions })))
    assert.match(b, /data-needs-you="none"/)
    assert.match(b, /<p id="journal-waiting" data-nothing tabindex="-1" aria-keyshortcuts="Meta\+Shift\+D">Nothing needs you in this Voyage\.<\/p>/)
    assert.doesNotMatch(b, /<h2|<svg|kbd|data-count|data-diamond|data-need=/)
  }
  // Someone else's decision stays out of Needs you, under Other open decisions in the plan column.
  const html = journalHTML(view({ decisions: [decision('d9', 'Theirs?', [], 'architecture-principal')] }))
  assert.match(html, /Other open decisions<\/h2><article data-decision="d9">/)
  assert.ok(html.indexOf('data-plan-column') < html.indexOf('Other open decisions'))
})

test('not ready: no Needs you at all, and ⌘⇧D lands on the status line that says why', () => {
  for (const state of ['empty', 'unreachable', 'unavailable', 'outdated']) {
    assert.doesNotMatch(journalHTML({ state }), /data-waiting|Needs you/)
    assert.equal(needsYouFocus({ state }), 'journal-status')
    assert.match(journalHTML({ state }), /<p id="journal-status" tabindex="-1" role="status">/)
  }
  assert.equal(needsYouFocus(null), 'journal-status')
  assert.match(journalHTML(null), /id="journal-status" tabindex="-1" role="status">Reading the journal…</)
})

test('⌘⇧D on the overview: the first Open, or the calm line when nothing waits', () => {
  const sitting = {}
  assert.equal(needsYouFocus(view({ sitting, decisions: [decision('d1', 'A?'), decision('d2', 'B?')] })), 'open-d1')
  // An answered decision is passed over; a refused one is open again.
  const recorded = { state: 'recorded', kind: 'decision', said: 'Yes' }
  assert.equal(needsYouFocus(view({ sitting: { d1: recorded }, decisions: [decision('d1', 'A?'), decision('d2', 'B?', [])] })), 'open-d2')
  assert.equal(needsYouFocus(view({ sitting: { d1: { ...recorded, state: 'refused' } }, decisions: [decision('d1', 'A?')] })), 'open-d1')
  assert.equal(needsYouFocus(view({ sitting: { d1: recorded }, decisions: [decision('d1', 'A?')] })), 'journal-waiting')
  // Read only, the Open still goes to the Sitting, where the question can be read.
  assert.equal(needsYouFocus(view({ decisions: [decision('d1', 'A?')] })), 'open-d1')
  assert.equal(needsYouFocus(view()), 'journal-waiting')
  // The target exists in the markup the overview draws.
  for (const v of [view({ sitting, decisions: [decision('d1', 'A?')] }), view({ decisions: [decision('d1', 'A?')] }), view({ sitting, steps: [handback('s1', 'Build', 5)] }), view()])
    assert.match(journalHTML(v), new RegExp('id="' + needsYouFocus(v) + '"'))
})

test('⌘⇧D: the Sitting on the first open decision from anywhere, the first Open on the overview, a line when no Voyage was ever opened', () => {
  const sitting = {}
  // From anywhere but the overview: the Sitting, the oldest open decision chosen, its first option focused.
  assert.deepEqual(needsYouShortcut(view({ sitting, decisions: [decision('d1', 'A?'), decision('d2', 'B?')] })), { open: 'sitting', chosen: 'd1', focus: 'answer-d1-0' })
  assert.deepEqual(needsYouShortcut(view({ sitting, decisions: [decision('d1', 'A?', [])] })), { open: 'sitting', chosen: 'd1', focus: 'answer-d1-text' })
  // On the overview: its first Open.
  assert.deepEqual(needsYouShortcut(view({ sitting, decisions: [decision('d1', 'A?')] }), true), { open: 'overview', focus: 'open-d1' })
  // Nothing waiting: the overview on its calm line. A handback alone is judged in its step, from Needs you.
  assert.deepEqual(needsYouShortcut(view({ sitting })), { open: 'overview', focus: 'journal-waiting' })
  assert.deepEqual(needsYouShortcut(view({ sitting, steps: [handback('s1', 'Build', 5)] })), { open: 'overview', focus: 'open-as-s1' })
  // An answer in flight isn't open: nothing else waits, so the overview.
  assert.deepEqual(needsYouShortcut(view({ sitting: { d1: { state: 'sending', kind: 'decision', said: 'Yes' } }, decisions: [decision('d1', 'A?')] })), { open: 'overview', focus: 'journal-waiting' })
  // Read only: the Sitting, on the question.
  assert.deepEqual(needsYouShortcut(view({ decisions: [decision('d1', 'A?')] })), { open: 'sitting', chosen: 'd1', focus: 'q-d1' })
  // The Engine away: the host keeps the Voyage last opened, marked lost, and ⌘⇧D still opens its Sitting.
  assert.deepEqual(needsYouShortcut(view({ sitting, lost: 'unreachable', decisions: [decision('d2', 'B?', [])] })), { open: 'sitting', chosen: 'd2', focus: 'answer-d2-text' })
  // No Voyage ever opened: say so, go nowhere, move no focus.
  assert.deepEqual(needsYouShortcut({ state: 'empty', voyages: [] }), { say: 'Nothing needs you' })
  // Away with nothing known to wait, the overview doesn't say nothing does: focus goes to its title.
  for (const v of [view({ sitting, lost: 'unreachable' }), view({ sitting, partial: true })]) {
    assert.deepEqual(needsYouShortcut(v), { open: 'overview', focus: 'journal-title' })
    assert.doesNotMatch(journalHTML(v), /Nothing needs you/)
  }
  // Not read yet, or the read failed: nothing is known, so the overview's status line, which says what is true.
  for (const v of [null, { state: 'unreachable' }, { state: 'unavailable' }, { state: 'outdated' }]) {
    assert.deepEqual(needsYouShortcut(v), { open: 'overview', focus: 'journal-status' })
    assert.doesNotMatch(journalHTML(v), /Nothing needs you/)
  }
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
  // Needs you and ⌘⇧D follow it: the oldest row first and focused, not the array's first.
  const v = view({ sitting: {}, decisions: [c, a, b] })
  const html = band(journalHTML(v))
  assert.ok(html.indexOf('data-need="a"') < html.indexOf('data-need="b"') && html.indexOf('data-need="b"') < html.indexOf('data-need="c"'))
  assert.equal(needsYouFocus(v), 'open-a')
})

test('answered: Needs you only while something is open; answers stay below, quiet, until recorded', () => {
  const recorded = { state: 'recorded', kind: 'decision', said: 'Yes' }
  const [d1, d2, d3] = [decision('d1', 'A?'), decision('d2', 'B?'), decision('d3', 'C?')]
  // The only decision answered: the calm line, the answer listed below it, and the rail and Home agree.
  for (const state of ['recorded', 'held', 'sending', 'unknown', 'unchecked', 'stale']) {
    const v = view({ sitting: { d1: { ...recorded, state } }, decisions: [d1] })
    const b = band(journalHTML(v))
    assert.match(b, /data-needs-you="none"/, state)
    assert.match(b, /Nothing needs you in this Voyage\.<\/p>\s*<ul data-settled><li>A\?/, state)
    assert.doesNotMatch(b, /<h2|data-diamond|kbd|data-need=/, state)
    assert.equal(journalWaiting(v), '', state)
    assert.equal(needsYouFocus(v), 'journal-waiting', state)
  }
  // Refused is open again: Needs you, a row, and counted.
  const refused = view({ sitting: { d1: { ...recorded, state: 'refused' } }, decisions: [d1] })
  assert.match(band(journalHTML(refused)), /data-needs-you="one"[\s\S]*Needs you[\s\S]*data-need="d1"/)
  assert.match(journalWaiting(refused), /^1 question waits/)
  // Several, the oldest answered: the open ones are rows, the answered one is quiet below them.
  const v = view({ sitting: { d1: recorded }, decisions: [d3, d2, d1] })
  const b = band(journalHTML(v))
  assert.match(b, /data-needs-you="several"[\s\S]*<span data-count>2<\/span>/)
  const rows = b.indexOf('data-need="d2"'), quiet = b.indexOf('<ul data-settled><li>A?')
  assert.ok(rows > 0 && rows < b.indexOf('data-need="d3"') && b.indexOf('data-need="d3"') < quiet)
  assert.doesNotMatch(b, /data-need="d1"/)
  assert.match(journalWaiting(v), /^2 questions wait/)
})

test('handbacks: open ones need you beside the decisions, oldest first, and open in their step; a pressed one stays below until recorded', () => {
  const d = decision('d1', 'A?') // seq above every handback here, so newer than both
  const [s1, s2] = [handback('s1', 'Build the rail', 10), handback('s2', 'Lay out the overview', 5)]
  const v = view({ sitting: {}, decisions: [d], steps: [s1, s2] })
  const b = band(journalHTML(v))
  assert.match(b, /data-needs-you="several"[\s\S]*<span data-count>3<\/span>/)
  // Oldest first across both kinds: step 2's handback, step 1's, then the decision.
  assert.match(b, needRow('as-s2', 'data-open-handback'))
  assert.match(b, /<p id="need-as-s2">Review step 2, Lay out the overview<\/p>/)
  assert.ok(b.indexOf('data-need="as-s2"') < b.indexOf('data-need="as-s1"') && b.indexOf('data-need="as-s1"') < b.indexOf('data-need="d1"'))
  assert.equal(needsYouFocus(v), 'open-as-s2', '⌘⇧D on the overview goes to the first Open')
  // From elsewhere ⌘⇧D still opens the Sitting on the oldest decision.
  assert.deepEqual(needsYouShortcut(v), { open: 'sitting', chosen: 'd1', focus: 'answer-d1-0' })
  assert.equal(journalWaiting(v), '1 question and 2 reviews wait on you in Desktop restyle')
  // Pressed and not yet recorded: below, quiet, with how it stands; nothing open shows the calm line.
  const held = { kind: 'acceptance', state: 'held', handback: 'hb-s2', said: 'Meets the brief.' }
  const p = view({ sitting: { 'as-s2': held }, steps: [s2] })
  const q = band(journalHTML(p))
  assert.match(q, /data-needs-you="none"[\s\S]*<ul data-settled><li>Review step 1, Lay out the overview <span>· Not recorded yet<\/span><\/li><\/ul>/)
  assert.equal(journalWaiting(p), '')
  assert.equal(needsYouFocus(p), 'journal-waiting')
  // Refused is open again.
  assert.match(band(journalHTML(view({ sitting: { 'as-s2': { ...held, state: 'refused' } }, steps: [s2] }))), /data-needs-you="one"[\s\S]*id="open-as-s2"/)
  // Recorded, or accepted: it no longer waits and isn't listed.
  for (const over of [{ sitting: { 'as-s2': { ...held, state: 'recorded' } }, steps: [s2] },
    { sitting: {}, steps: [handback('s2', 'Lay out the overview', 5, { accepted: { level: 'recorded', at, acceptedBy: 'owner', judgment: 'Good.' } })] }]) {
    const b2 = band(journalHTML(view(over)))
    assert.match(b2, /data-needs-you="none"/)
    assert.doesNotMatch(b2, /Review step/)
  }
  // Read only: listed and open, with Open to its step.
  const ro = view({ steps: [s2] })
  assert.match(band(journalHTML(ro)), needRow('as-s2', 'data-open-handback'))
  assert.equal(needsYouFocus(ro), 'open-as-s2')
})

test('plan glyphs: one per row from the v28 set; a waiting handback takes the diamond and "Needs you" in attention', () => {
  const step = (status, extra = {}) => ({ level: 'recorded', at, id: 's-' + status, title: 'T', status, ...extra })
  const phase = html => html.match(/<span class="phase"[\s\S]*?<\/span><\/span>/)[0]
  const glyphs = { waiting: 'ring', queued: 'ring', held: 'held', failed: 'refused' }
  for (const [status, name] of Object.entries(glyphs))
    assert.ok(phase(journalHTML(view({ steps: [step(status)] }))).includes(icon(name)), status)
  // One in hand is a lantern.
  assert.match(phase(journalHTML(view({ steps: [step('running')] }))), /<span data-lamp=/)
  // Done with no passing independent check is only reported: the dashed ring with its check.
  const reported = phase(journalHTML(view({ steps: [step('done')] })))
  assert.ok(reported.includes(icon('reported')))
  assert.match(reported, /<span>Reported done<\/span>/)
  assert.notEqual(icon('reported'), icon('done'))
  // A finished step whose handback waits on the owner: the diamond and "Needs you", the plan's only attention.
  const html = journalHTML(view({ sitting: {}, steps: [handback('s1', 'Build', 5)] }))
  const plan = html.slice(html.indexOf('data-plan-column'))
  assert.match(plan, /<span class="phase" data-tone="attention"><span data-diamond>[\s\S]*?<\/span><span>Needs you<\/span><\/span>/)
  assert.equal(plan.match(/data-tone="attention"/g).length, 1)
  // Accepted, it no longer needs the owner.
  const accepted = journalHTML(view({ sitting: {}, steps: [handback('s1', 'Build', 5, { accepted: { level: 'recorded', at, acceptedBy: 'owner', judgment: 'Good.' } })] }))
  assert.doesNotMatch(accepted.slice(accepted.indexOf('data-plan-column')), /data-tone="attention"/)
})

test('a plan row’s holder: its own portrait or its monogram, never another role’s face', () => {
  const step = { level: 'recorded', by: 'first-mate', at, id: 's1', title: 'Build it', status: 'running',
    assignment: { level: 'recorded', by: 'first-mate', at, entry: 'a1', step: 's1', holder: { role: 'desktop-implementer', provider: 'openai' }, checks: [] } }
  const html = journalHTML(view({ steps: [step] }))
  assert.match(html, /<div data-holder><span class="face" data-face data-monogram aria-hidden="true">DI<\/span><p data-assignment>/)
  assert.doesNotMatch(html, /<img/)
  global.art = { 'art/surveyor.neutral.png': 'data:image/png;base64,AA' }
  try {
    const own = journalHTML(view({ steps: [{ ...step, assignment: { ...step.assignment, holder: { role: 'surveyor' } } }] }))
    assert.match(own, /<img class="face" data-face alt="" src="data:image\/png;base64,AA">/)
    assert.match(journalHTML(view({ steps: [step] })), /<div data-holder><img class="face" data-face data-drawn="desktop-implementer" alt="" src="data:image\/svg\+xml,[^"]+"><span class="face" data-face data-monogram/)
  } finally { delete global.art }
})

test('path: Ship / Voyage / view in the journal, Ship / place in the other modes', () => {
  assert.deepEqual(trail('journal', 'Desktop restyle'), { crumb: 'Desktop restyle', current: 'Overview' })
  assert.deepEqual(trail('journal', 'Desktop restyle', 'Sitting'), { crumb: 'Desktop restyle', current: 'Sitting' })
  assert.deepEqual(trail('journal', 'Desktop restyle', 'Review'), { crumb: 'Desktop restyle', current: 'Review' })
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

test('rail Voyage rows: the Engine’s status in the app’s words, a glyph only for what it records, and Needs you only when said', () => {
  const words = (s, started) => (railVoyage({ title: 'T', status: s, started }).match(/class="visually-hidden">, ([^<]*)</) ?? [])[1]
  assert.equal(words('held'), 'On hold')
  assert.equal(words('done'), 'Done')
  assert.equal(words('archived'), 'Archived')
  assert.equal(words('mystery'), 'Unknown')
  assert.equal(words('open', true), 'Running')
  assert.equal(words('open', false), 'Not started')
  // Until voyage.list says whether it started, an open Voyage claims neither, and says only its title.
  assert.equal(words('open'), undefined)
  assert.equal(railVoyage({ title: 'T', status: 'open' }, true).match(/class="visually-hidden">, ([^<]*)</)[1], 'Needs you')
  for (const s of ['held', 'done', 'archived', 'mystery', 'open']) for (const started of [undefined, true, false])
    assert.doesNotMatch(words(s, started) ?? '', /In motion|In progress|Waiting on you/)
  // Every row has its glyph in the same slot, ahead of the title, so the titles align.
  const glyphs = { archived: 'archive', mystery: 'voyage' }, lamp = (html, state) => assert.match(html, new RegExp(`^<span data-lamp="${state}"[^>]*></span><span>T</span>`))
  for (const status of ['held', 'done']) lamp(railVoyage({ title: 'T', status }), status)
  for (const [status, name] of Object.entries(glyphs))
    assert.ok(railVoyage({ title: 'T', status }).startsWith(icon(name) + '<span>T</span>'), status)
  const open = started => railVoyage({ title: 'T', status: 'open', started })
  lamp(open(true), 'lit')
  lamp(open(false), 'off')
  // No record of starting: no running mark, an empty slot that keeps the title in line.
  assert.ok(open(undefined).startsWith('<span data-glyph-slot aria-hidden="true"></span><span>T</span>'))
  assert.doesNotMatch(open(undefined), /<svg/)
  // Not started only describes an open Voyage; a closed one keeps its own glyph.
  lamp(railVoyage({ title: 'T', status: 'done', started: false }), 'done')
  // The title is whole in the markup; the rail's tip shows it when cut off, so no native title too.
  const long = 'A'.repeat(90)
  assert.match(railVoyage({ title: long, status: 'open' }), new RegExp(`<span>${long}</span>`))
  assert.doesNotMatch(railVoyage({ title: long, status: 'open' }), /title=/)
  assert.match(railVoyage({ title: '<b>', status: 'open' }), /<span>&lt;b&gt;<\/span>/)
  // Needs you: the call light takes the slot, and the words say so.
  assert.doesNotMatch(railVoyage({ title: 'T', status: 'open' }), /Needs you|data-lamp="wait"/)
  assert.match(railVoyage({ title: 'T', status: 'held' }, true), /^<span data-lamp="wait".*class="visually-hidden">, On hold, Needs you</s)
  // The open Voyage needs the owner only when its own journal says something waits: a question or a handback.
  assert.equal(journalWaiting(view({ sitting: {} })), '')
  assert.notEqual(journalWaiting(view({ sitting: {}, decisions: [decision('d1', 'A?')] })), '')
  // Read only, the owner can't answer it here, so the rail doesn't say it needs them.
  assert.equal(journalWaiting(view({ decisions: [decision('d1', 'A?')] })), '')
})

test('rail width: dragged or stepped, always within 200 to 320, and saved for this device only', () => {
  const b = prefs.rail
  assert.deepEqual([b.min, b.max], [200, 320])
  assert.equal(railWidth(260, 30, b), 290)
  assert.equal(railWidth(260, -30.4, b), 230)
  assert.equal(railWidth(260, 500, b), 320)
  assert.equal(railWidth(260, -500, b), 200)
  assert.equal(railKey(260, 'ArrowRight', b), 260 + railStep)
  assert.equal(railKey(260, 'ArrowLeft', b), 260 - railStep)
  assert.equal(railKey(318, 'ArrowRight', b), 320)
  assert.equal(railKey(203, 'ArrowLeft', b), 200)
  assert.equal(railKey(260, 'Home', b), 200)
  assert.equal(railKey(260, 'End', b), 320)
  assert.equal(railKey(260, 'ArrowUp', b), null)
  assert.equal(railKey(260, 'Enter', b), null)
  // The width is a device preference: saved per profile, never for the application.
  const p0 = prefs.fresh()
  const saved = prefs.change(p0, p0.revision, { id: 'rail', scope: 'device', value: 287 })
  assert.equal(saved.problem, undefined)
  assert.equal(saved.profile.device.rail, 287)
  assert.equal(prefs.parse(JSON.parse(JSON.stringify(saved.profile))).device.rail, 287)
  for (const value of [199, 321, 250.5, '260'])
    assert.ok(prefs.change(p0, p0.revision, { id: 'rail', scope: 'device', value }).problem, String(value))
  assert.ok(prefs.change(p0, p0.revision, { id: 'rail', scope: 'application', value: 260 }).problem)
  // Remembered, not set in Settings: no Settings group lists it.
  assert.equal(prefs.catalog.rail.section, 'layout')
})

test('rail titles: a cut-off label is shown whole; one that fits needs nothing', () => {
  const span = (text, cut, extra = {}) => ({ textContent: text, scrollWidth: cut ? 300 : 100, clientWidth: 100, ...extra })
  const row = (spans, expanded = false) => {
    const line = { querySelectorAll: () => spans }
    return {
      matches: sel => expanded && sel.includes('aria-expanded'),
      querySelector: () => line,
      querySelectorAll: sel => (assert.match(sel, /:not\(\.visually-hidden\):not\(\[data-diamond\]\)/), spans),
    }
  }
  assert.equal(railCut(row([span('Short', false)])), undefined)
  assert.equal(railCut(row([span('A long Voyage title that the rail cuts off', true)]))?.textContent, 'A long Voyage title that the rail cuts off')
  // The open Voyage's row is its [data-row] line, above its views.
  assert.equal(railCut(row([span('Open and long', true)], true))?.textContent, 'Open and long')
})

test('rail tip: over its own row with the text on the title, and always inside the window', () => {
  const view = { top: 45, right: 1440, bottom: 900 }
  const tip = { left: 0, top: 0, width: 420, height: 30, padLeft: 9, padTop: 5 }
  // The text lands on the title's own x and top, so the tip covers only its row.
  assert.deepEqual(railTip({ left: 91, top: 300 }, tip, view), { left: 82, top: 295 })
  // The last row near the bottom: moved up just enough to stay whole.
  const low = railTip({ left: 91, top: 890 }, tip, view)
  assert.equal(low.top + tip.height, view.bottom - 4)
  // A wrapped tip taller than the space below the rail's top is held at the rail's top.
  assert.equal(railTip({ left: 91, top: 60 }, { ...tip, height: 2000 }, view).top, view.top)
  // At the right edge it moves left, never off the left edge.
  assert.equal(railTip({ left: 91, top: 300 }, { ...tip, width: 760 }, { ...view, right: 768 }).left, 4)
  assert.equal(railTip({ left: 500, top: 300 }, tip, { ...view, right: 768 }).left, 768 - 4 - 420)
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

// The Sitting: its rail item, its list and card, and how each answer stands.
const pressed = (state, said = 'Yes', extra = {}) => ({ state, kind: 'decision', said, ...extra })
const list = html => html.match(/<ol id="sitting-list"[\s\S]*?<\/ol>/)[0]

test('Sitting rail item: counts open decisions only, drops on press, counts a refusal again', () => {
  const [d1, d2] = [decision('d1', 'A?'), decision('d2', 'B?')]
  const two = view({ sitting: {}, decisions: [d1, d2], steps: [handback('s1', 'Build', 5)] })
  // A handback waits too, but the Sitting counts decisions only.
  assert.equal(sittingCount(two), 2)
  assert.equal(sittingName(two), 'Sitting, 2 open decisions')
  assert.equal(railSitting(two), icon('sitting') + '<span>Sitting</span><span data-count aria-hidden="true">2</span>')
  // Record answer pressed: the count drops at once, while the press is in flight.
  for (const state of ['sending', 'unknown']) {
    const v = view({ sitting: { d1: pressed(state) }, decisions: [d1, d2] })
    assert.equal(sittingCount(v), 1, state)
    assert.equal(sittingName(v), 'Sitting, 1 open decision', state)
  }
  const flying = view({ sitting: { d1: pressed('sending') }, decisions: [d1] })
  assert.equal(sittingCount(flying), 0)
  assert.equal(railSitting(flying), icon('sitting') + '<span>Sitting</span>', 'no count drawn at zero')
  assert.equal(sittingName(flying), 'Sitting, recording your answer')
  assert.ok(sittingListed(flying), 'listed while an answer is in flight')
  // Refused: open and counted again.
  const refused = view({ sitting: { d1: pressed('refused', 'Yes', { reason: 'closed' }) }, decisions: [d1] })
  assert.equal(sittingCount(refused), 1)
  assert.equal(sittingName(refused), 'Sitting, 1 open decision')
  // Recorded, or answered elsewhere: not listed, not counted.
  for (const state of ['recorded', 'stale']) {
    const v = view({ sitting: { d1: pressed(state) }, decisions: [d1] })
    assert.equal(sittingCount(v), 0, state)
    assert.equal(sittingListed(v), false, state)
    assert.equal(sittingName(v), 'Sitting, nothing needs you', state)
  }
  // Nothing at all, or no Voyage read: not listed.
  assert.equal(sittingListed(view({ sitting: {} })), false)
  assert.equal(sittingListed(null), false)
  assert.equal(sittingCount({ state: 'unreachable' }), 0)
  // A decision waiting on someone else is not the owner's.
  assert.equal(sittingCount(view({ sitting: {}, decisions: [decision('d3', 'C?', ['Yes'], 'first-mate')] })), 0)
})

test('Sitting list: oldest first, one tab stop, the chosen row current, each state named', () => {
  const [d1, d2, d3, d4] = [decision('d1', 'A?'), decision('d2', 'B?'), decision('d3', 'C?'), decision('d4', 'D?')]
  const v = view({ sitting: { d2: pressed('sending'), d3: pressed('held'), d4: pressed('refused') }, decisions: [d4, d3, d2, d1] })
  const html = sittingHTML(v, 'd3')
  const l = list(html)
  assert.match(html, /<section class="journey" data-journal="ready" data-view="sitting"[^>]*aria-labelledby="sitting-title">/)
  assert.match(html, /<h1 id="sitting-title" tabindex="-1">[^<]+<span class="visually-hidden">, Sitting<\/span><\/h1>/)
  assert.match(l, /aria-label="Open decisions"/)
  assert.deepEqual([...l.matchAll(/data-choose="(\w+)" data-row-state="(\w+)"/g)].map(m => m[1] + ':' + m[2]),
    ['d1:waiting', 'd2:recording', 'd3:held', 'd4:refused'])
  assert.equal(l.match(/tabindex="0"/g).length, 1)
  assert.equal(l.match(/aria-current="true"/g).length, 1)
  assert.match(l, /data-choose="d3" data-row-state="held" tabindex="0" aria-current="true">/)
  // The glyph's meaning is in words, for whoever doesn't see it; waiting has none to say.
  assert.match(l, /B\?<\/span><span class="visually-hidden">, Recording<\/span>/)
  assert.match(l, /C\?<\/span><span class="visually-hidden">, Not recorded yet<\/span>/)
  assert.match(l, /D\?<\/span><span class="visually-hidden">, Not recorded<\/span>/)
  assert.doesNotMatch(l, /A\?<\/span><span class="visually-hidden">/)
  // Waiting takes the decision diamond, as the rail and Needs you do; never the ring, which
  // means "not started". The pressed states keep their own glyphs.
  const glyphOf = id => l.match(new RegExp(`data-choose="${id}"[^>]*>(.*?)<span>`, 's'))[1]
  assert.equal(glyphOf('d1'), '<span data-diamond>' + icon('diamond') + '</span>')
  assert.equal(glyphOf('d2'), icon('pending'))
  assert.equal(glyphOf('d3'), icon('pause'))
  assert.equal(glyphOf('d4'), icon('refused'))
  assert.ok(!l.includes(icon('ring')), 'no ring in the list')
  // The card is the chosen one's; the fold row names it and the count.
  // The fold row names the count, not the question the card's heading already asks.
  assert.match(html, /<div data-sitting-columns="2"><div data-sitting-side><button type="button" id="sitting-fold" data-sitting-fold aria-expanded="false" aria-controls="sitting-list"><svg[^>]*>.*?<\/svg><span>2 open decisions<\/span><\/button>/s)
  assert.match(sittingHTML(view({ sitting: {}, decisions: [d1] })), /<span>1 open decision<\/span><\/button>/)
  assert.match(sittingHTML(view({ sitting: {}, decisions: [] })), /Nothing needs you/)
  // While a plan waits it never says so, whoever changed the plan and whether or not it was asked about.
  const plan = sittingHTML(view({ sitting: {}, decisions: [], quiz: { approval: { covers: [], open: 'p2' } } }))
  assert.match(plan, /data-quiz-plan-first>A plan to approve<\/button>/); assert.doesNotMatch(plan, /Nothing needs you/)
  assert.match(sittingHTML(view({ sitting: { d1: pressed('sending') }, decisions: [d1] })), /<span>Recording your answer<\/span><\/button>/)
  assert.match(html, /<div data-sitting-main><article data-decision="d3" data-sitting-card aria-labelledby="q-d3">\s*<h2 id="q-d3" tabindex="-1">C\?<\/h2>/)
  assert.match(sittingHTML(v, 'd3', true), /<ol id="sitting-list" data-sitting-list aria-label="Open decisions" data-unfolded>/)
  // A choice that isn't listed falls back to the first row.
  assert.equal(sittingChosen(v, 'nope'), 'd1')
  assert.equal(sittingChosen(v), 'd1')
  assert.match(list(sittingHTML(v, 'nope')), /data-choose="d1" data-row-state="waiting" tabindex="0" aria-current="true">/)
  // Nothing in Not in it yet: no "Question 1 of 3", no Review and submit, no Discuss.
  assert.doesNotMatch(html, /Question \d+ of|Review and submit|Discuss/)
})

test('Sitting card: full-width options and Record answer with its keycap; read only shows no form', () => {
  const d = { ...decision('d1', 'Ship it?', ['Yes', 'No']), recommendation: 'Ship it after review' }
  const html = sittingHTML(view({ sitting: {}, decisions: [d] }))
  assert.match(html, /<form data-answer="d1" aria-labelledby="q-d1">/)
  assert.match(html, /<label><input type="radio" name="answer-d1" id="answer-d1-0" value="Yes" data-draft> <span>Yes<\/span><\/label>/)
  assert.match(html, /aria-keyshortcuts="Meta\+Enter">Record answer <kbd data-keycap aria-hidden="true">⌘↵<\/kbd><\/button>/)
  assert.match(html, /<p data-recommendation>Recommended: Ship it after review<\/p>/)
  assert.match(html, /data-asserted/)
  // Read only: the question and its options, no form, and it says so.
  const ro = sittingHTML(view({ decisions: [d] }))
  assert.match(ro, /<p data-meta class="journey-note">Read only<\/p>/)
  assert.doesNotMatch(ro, /<form|<textarea|data-asserted/)
  assert.match(ro, /<ul><li>Yes<\/li><li>No<\/li><\/ul>/)
  assert.equal(sittingFocus(view({ decisions: [d] }), 'd1'), 'q-d1')
})

test('refused: the card opens again with the option sent still chosen, and says why', () => {
  const d = decision('d1', 'Ship it?', ['Yes', 'No'])
  const v = view({ sitting: { d1: pressed('refused', 'No', { reason: 'closed' }) }, decisions: [d] })
  const html = sittingHTML(v)
  assert.match(list(html), /data-choose="d1" data-row-state="refused"/)
  assert.match(html, /<form data-answer="d1"/)
  assert.match(html, /id="answer-d1-1" value="No" data-draft checked> <span>No/)
  assert.doesNotMatch(html, /id="answer-d1-0" value="Yes" data-draft checked/)
  assert.match(html, /data-sitting-state="refused"[^>]*>.*Not recorded\.<\/strong> The Engine refused it/)
  // Focus stays on the refused decision: it is still the next open one.
  assert.equal(sittingNext(v), 'd1')
  assert.equal(sittingFocus(v, 'd1'), 'answer-d1-0')
})

test('offline hold: the answer is held, not counted, listed as not recorded yet, and nothing to submit', () => {
  const d = decision('d1', 'Ship it?', ['Yes', 'No'])
  for (const p of [pressed('held'), pressed('unchecked')]) {
    const v = view({ lost: 'unreachable', sitting: { d1: p }, decisions: [d] })
    assert.equal(sittingCount(v), 0, p.state)
    assert.ok(sittingListed(v), p.state)
    // Unchecked, it may not be sent by itself, so the name doesn't promise that.
    assert.equal(sittingName(v), p.state === 'held' ? 'Sitting, your answer is sent when the connection is back' : 'Sitting, your answer isn’t recorded yet', p.state)
    const html = sittingHTML(v)
    assert.match(html, /<p data-lost role="status"><strong>Connection lost\.<\/strong>/)
    assert.match(list(html), /data-row-state="held"/)
    // The held card: the chosen option kept, the form closed, no second send.
    assert.match(html, /<fieldset aria-labelledby="q-d1" disabled>.*value="Yes" checked> <span>Yes/s)
    assert.doesNotMatch(html, /<form|data-sitting-action|Review and submit/)
    assert.equal(sittingNext(v), undefined)
    assert.equal(sittingFocus(v, 'd1'), 'sitting-nothing')
  }
  assert.match(sittingHTML(view({ sitting: { d1: pressed('held') }, decisions: [d] })), /Not recorded yet\.<\/strong> It will be sent when the connection is back/)
  // Refused: the outcome sits just above Record answer, beside the press it answers.
  assert.match(sittingHTML(view({ sitting: { d1: pressed('refused', 'Yes', { reason: 'not_found' }) }, decisions: [d] })),
    /<\/fieldset>\s*<label for="answer-d1-text">[\s\S]*<\/textarea>\s*<p data-both role="status"><\/p>\s*<p data-sitting-state="refused"[^>]*><strong>Not recorded\.<\/strong>[^<]*<\/p>\s*<button type="button" data-sitting="d1" data-sitting-action="answer"/)
  // Unchecked for good: listed as not recorded, and can't be sent again.
  const final = view({ sitting: { d1: pressed('unchecked', 'Yes', { final: true }) }, decisions: [d] })
  assert.match(list(sittingHTML(final)), /data-row-state="refused"/)
  assert.equal(sittingCount(final), 0)
  assert.doesNotMatch(sittingHTML(final), /<form/)
})

test('focus after recording: the next open decision, or "Nothing needs you" beside the last answer', () => {
  const [d1, d2, d3] = [decision('d1', 'A?'), decision('d2', 'B?', []), decision('d3', 'C?')]
  // d1 recorded: the next open is d2, longest waiting first, on its words since it has no options.
  const next = view({ sitting: { d1: pressed('recorded') }, decisions: [d1, d2, d3] })
  assert.equal(sittingNext(next), 'd2')
  assert.equal(sittingFocus(next, sittingNext(next)), 'answer-d2-text')
  assert.equal(sittingOutcome(next, 'd1'), '<p data-sitting-state="recorded" role="status" tabindex="-1"><strong>Recorded.</strong></p>\n    ')
  // The answered card stays in view while it was chosen: what became of it.
  assert.equal(sittingChosen(next, 'd1'), 'd1')
  assert.match(sittingHTML(next, 'd1'), /<article data-decision="d1" data-sitting-card[\s\S]*data-sitting-state="recorded"/)
  // A press in flight is skipped too: it isn't open.
  const flying = view({ sitting: { d1: pressed('sending'), d2: pressed('recorded') }, decisions: [d1, d2, d3] })
  assert.equal(sittingNext(flying), 'd3')
  assert.equal(sittingFocus(flying, 'd3'), 'answer-d3-0')
  // The last one recorded: nothing is open, so "Nothing needs you".
  const done = view({ sitting: { d1: pressed('recorded') }, decisions: [d1] })
  assert.equal(sittingNext(done), undefined)
  assert.equal(sittingFocus(done, sittingNext(done)), 'sitting-nothing')
  // A decision gone from the list after recording keeps its card with the outcome.
  const gone = view({ sitting: { d1: pressed('recorded', 'Yes', { question: 'A?' }) }, decisions: [] })
  assert.match(sittingHTML(gone, 'd1'), /<article data-decision="d1" data-sitting-card><h2>A\?<\/h2><p data-sitting-state="recorded"/)
})

test('empty: "Nothing needs you", focusable, with no glyph, no list and no count', () => {
  const html = sittingHTML(view({ sitting: {} }))
  // The calm line takes no status glyph (design ledger v28, status glyphs). The Lookout keeps it company.
  assert.match(html, /<div data-sitting-columns="1"><div data-sitting-side><div class="life" data-life="place" data-of="calm" aria-hidden="true"><\/div><p id="sitting-nothing" data-nothing tabindex="-1"><span>Nothing needs you<\/span><\/p><\/div><\/div>/)
  assert.doesNotMatch(html, /sitting-list|data-sitting-fold|data-count|data-sitting-main/)
  // A handback alone waits: no open decisions, but not "Nothing needs you". It is judged
  // in its step, so the Sitting links there and offers no form of its own.
  const alone = view({ sitting: {}, steps: [handback('s1', 'Build', 5)] })
  const hb = sittingHTML(alone)
  assert.match(hb, /<p id="sitting-nothing" data-nothing tabindex="-1"><span>No open decisions<\/span><\/p><p data-waiting-handback><svg[^>]*>.*?<\/svg><button type="button" id="open-as-s1" data-open-handback="as-s1">Review step 1, Build<\/button><\/p>/)
  assert.doesNotMatch(hb, /Nothing needs you|data-accept/)
  assert.equal(sittingName(alone), 'Sitting, no open decisions')
  // The last decision answered with a handback still waiting reads the same.
  const last = view({ sitting: { d1: pressed('recorded') }, decisions: [decision('d1', 'A?')], steps: [handback('s2', 'Build', 5)] })
  assert.match(sittingHTML(last, 'd1'), /No open decisions[\s\S]*Review step 1, Build[\s\S]*data-sitting-state="recorded"/)
  assert.equal(sittingName(last), 'Sitting, no open decisions')
  // Pressed for and not yet recorded, the handback no longer waits on the owner.
  const accepted = view({ sitting: { 'as-s1': { kind: 'acceptance', state: 'held', handback: 'hb-s1', said: 'Fine.' } }, steps: [handback('s1', 'Build', 5)] })
  assert.match(sittingHTML(accepted), /Nothing needs you/)
  assert.equal(sittingName(accepted), 'Sitting, nothing needs you')
  // Not ready: the overview's own status markup, nothing invented.
  assert.match(sittingHTML(null), /Reading the journal/)
})

test('plan rows open their step; the step holds the evidence, the handback and Accept', () => {
  const s = handback('s1', 'Build the rail', 5)
  const v = view({ sitting: {}, steps: [s] })
  const html = journalHTML(v)
  assert.match(html, /<button type="button" data-open-step="s1"><span class="visually-hidden">Step 1, <\/span>Build the rail<\/button>/)
  const plan = html.slice(html.indexOf('data-plan-column'))
  assert.doesNotMatch(plan, /data-evidence|data-accept|data-sitting-action/)
  const step = stepHTML(v, 's1')
  assert.match(step, /<section class="journey" data-journal="ready" data-view="step"[^>]*>\s*<h1 id="step-title" tabindex="-1">Build the rail<\/h1>/)
  // The evidence is the page's content: shown, never folded behind a disclosure.
  assert.doesNotMatch(step, /<details data-evidence/)
  assert.match(step, /<section data-evidence="as-s1" aria-labelledby="evidence-as-s1"><h2 id="evidence-as-s1" tabindex="-1">What the crew reported<\/h2>[\s\S]*Done\.[\s\S]*<div data-accept="as-s1">[\s\S]*data-sitting-action="accept">Accept<\/button>[\s\S]*data-sitting-action="return">Send back<\/button>/)
  assert.match(step, /Step 1/)
  // A step with no assignment says there is nothing to show; an unknown step is the overview.
  const bare = stepHTML(view({ sitting: {}, steps: [{ level: 'recorded', at, id: 's2', title: 'Plan', status: 'pending' }] }), 's2')
  assert.match(bare, /<p class="journey-note" data-no-evidence>No evidence recorded yet\.<\/p>/)
  assert.doesNotMatch(bare, /data-accept/)
  assert.equal(stepHTML(v, 'missing'), journalHTML(v))
  // Read only: the evidence, no Accept.
  const readonly = stepHTML(view({ steps: [s] }), 's1')
  assert.match(readonly, /data-acceptance>Awaiting acceptance/)
  assert.doesNotMatch(readonly, /data-accept(?:=|\s|>)|data-sitting-action|<form/)
})

test('Review: each step with evidence, its receipts, a button to the step; Accept stays in the step', () => {
  const s1 = handback('s1', 'Build the rail', 5)
  const s2 = { level: 'recorded', at, id: 's2', title: 'Not started', status: 'pending' }
  const html = reviewHTML(view({ sitting: {}, steps: [s1, s2] }))
  assert.match(html, /<section class="journey" data-journal="ready" data-view="review"[^>]*aria-labelledby="review-title">/)
  assert.equal(html.match(/<article data-review=/g).length, 1, 'only steps with something recorded')
  assert.match(html, /<article data-review="as-s1">[\s\S]*<h2><button type="button" data-open-step="s1"><span class="visually-hidden">Step 1, <\/span>Build the rail<\/button><\/h2>/)
  assert.match(html, /<div data-receipts><h3>What the crew reported<\/h3>[\s\S]*Done\./)
  assert.doesNotMatch(html, /data-accept|data-sitting-action|Not started/)
  // The window's title-bar rule styles every <header> in the app, so the card's head is a div.
  assert.doesNotMatch(html, /<header/)
  // Accepted: who accepted is said once, in the verification line; the receipts give the reason.
  const ok = handback('s3', 'Shell', 6, { accepted: { level: 'recorded', at, acceptedBy: 'owner', judgment: 'Matches the note.' } })
  for (const page of [reviewHTML(view({ sitting: {}, steps: [ok] })), stepHTML(view({ sitting: {}, steps: [ok] }), 's3')]) {
    assert.equal(page.match(/Accepted by you/g).length, 1)
    assert.match(page, /<h3>Your reason<\/h3>\s*<p data-outcome>Matches the note\.<\/p>/)
  }
  const theirs = handback('s4', 'Shell', 7, { accepted: { level: 'recorded', at, acceptedBy: 'ux-principal', judgment: 'Fine.' } })
  assert.match(reviewHTML(view({ sitting: {}, steps: [theirs] })), /<h3>Reason<\/h3>\s*<p data-outcome>Fine\.<\/p>/)
  const empty = reviewHTML(view({ sitting: {}, steps: [s2] }))
  assert.match(empty, /No evidence recorded yet\./)
  assert.doesNotMatch(empty, /data-reviews/)
})

test('historical evidence is inert text and stale judgments are hidden', () => {
  const past = {
    judgments: [{title:'Assignment accepted',text:'Reviewed this assignment',remaining:['Restart pending']}],
    rows:[{ seq:41, type:'decision', recorded:at, title:'Metres?', replaced:true, lines:['<img src=x>'], facts:['Exit code <1>'], evidence:['example PR #3'] }],
  }
  const voyage = { ...view().voyage, status:'done' }
  const html = journalHTML(view({ voyage, past }))
  assert.match(html, /Reviewed this assignment/)
  assert.match(html, /Restart pending/)
  assert.match(html, /Replaced/)
  assert.match(html, /example PR #3/)
  assert.doesNotMatch(html, /<img src=x>/)
  assert.match(html, /&lt;img/)
  assert.match(html, /<small>Decision · /)
  assert.match(html, /Exit code &lt;1&gt;/)
  for (const patch of [{partial:true},{lost:true},{past:null}]) {
    const stale = journalHTML(view({voyage,past,...patch}))
    assert.doesNotMatch(stale, /Reviewed this assignment|Restart pending|example PR #3/)
    assert.match(stale,/Full history unavailable/)
  }
})

test('a Voyage shows a linked crew answer, separate from approval and scoped to its own work', () => {
  const crewReview={voyage:'v',connected:true,question:'Check <original>',replies:[]}
  assert.match(journalHTML(view({crewReview})), /Awaiting reply/)
  crewReview.replies.push({text:'Verified <script>',original:false})
  const html=journalHTML(view({crewReview}))
  assert.match(html,/1 reply/)
  assert.doesNotMatch(html,/Answered|Accepted/)
  assert.match(html,/Engineer · Different session/)
  assert.match(html,/Verified &lt;script&gt;/)
  assert.match(html,/Check &lt;original&gt;/)
  for (const over of [{lost:'unreachable'}, {partial:true}, {omitted:1}, {voyage:{slug:'other',status:'open',title:'Other',recorded:at}}])
    assert.doesNotMatch(journalHTML(view({crewReview,...over})),/data-review-thread/)
  assert.match(journalHTML(view({crewReview:{...crewReview,connected:false}})),/Disconnected · Last update/)
})

test('review labels are escaped and the original words remain available', () => {
  const crewReview={voyage:'v',connected:true,title:'Current <script>',question:'Original',replies:[],
    history:[{title:'Earlier <img>',question:'Previous',replies:[{text:'Older response',original:true}]}]}
  const html=journalHTML(view({crewReview}))
  assert.match(html,/Snapshot · Awaiting reply/)
  assert.match(html,/Current &lt;script&gt;.*Original.*<details data-review-history><summary>Earlier &lt;img&gt;<\/summary>.*Previous.*Older response/s)
})
