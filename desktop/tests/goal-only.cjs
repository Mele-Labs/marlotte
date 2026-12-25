'use strict'
// node --test desktop/tests/goal-only.cjs. A Voyage that is only written down as work to come (desktop/attention.cjs), wherever it is named,
// and which of them wait for a plan: the list in main (desktop/own-stopped.cjs) and the page (waits.ts) have to say the same.
const { test, after } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const { execFileSync } = require('node:child_process')
const { tmpdir } = require('node:os')
const { join } = require('node:path')
const { today } = require('../attention.cjs')

const out = fs.realpathSync(fs.mkdtempSync(join(tmpdir(), 'goal-only-')))
after(() => fs.rmSync(out, { recursive: true, force: true }))
execFileSync('tsc', ['--strict', '--target', 'es2022', '--module', 'commonjs', '--skipLibCheck', '--outDir', out, 'workspace/components/journal.ts', 'workspace/components/waits.ts'], { cwd: join(__dirname, '../..'), stdio: 'inherit' })
const page = require(join(out, 'components/journal.js')), { attention } = require(join(out, 'application/attention.js'))
const at = '2026-12-16T21:30:00Z'
const view = more => ({ state: 'ready', read: at, revision: 1, partial: false, omitted: 0, sitting: {}, steps: [], decisions: [], decided: [], ...more })
const from = (v, own) => today({ journal: () => v, own })()

test('a Voyage that only has a goal waits for nobody, and says that it isn’t planned yet', () => {
  const row = (slug, more) => ({ slug, title: slug[0].toUpperCase() + slug.slice(1), status: 'open', recorded: at, started: false, ...more }), all = ['maps', 'tides', 'buoys'].map(x => row(x, { planned: false, waiting: 0 }))
  const own = { stopped: () => ({ reading: false, all: [] }), planless: () => undefined, settled: () => undefined }, v = view({ voyage: row('maps'), steps: [], voyages: [...all, row('piers', { planned: true }), row('locks', { planned: false, waiting: 1, questions: [{ entry: 've_1', question: 'Which lock?', at }] })] }), list = from(v, own)
  assert.deepEqual(list.needs.map(n => n.voyage), ['locks'], 'only the one with a question')
  attention.take({ ...list, gone: {}, settings: {}, mac: 'on' })
  try {
    assert.deepEqual(v.voyages.map(r => page.voyageStands(v, r).word), ['Not planned yet', 'Not planned yet', 'Not planned yet', 'Not started', 'Needs you'])
    assert.match(page.homeHTML(v), /Needs you<\/span><span data-count>1</)
    assert.doesNotMatch(page.railVoyage(all[1], false, v), /needs? you|Not started/i); assert.match(page.railVoyage(all[1], false, v), /Not planned yet/)
    assert.match(page.journalHTML(v), /There’s no plan yet\.[\s\S]*Plan it with First mate/); assert.doesNotMatch(page.journalHTML(v), /\d needs? you|Not planned yet/, 'said once')
  } finally { attention.take(undefined) }
})

const { workOn, shortOf } = require(join(out, 'components/waits.js')), stoppedOf = require('../own-stopped.cjs')
const SAYS = { done: 'First mate finished without a plan', cut: 'You stopped First mate before the plan was done', closed: 'First mate stopped before the plan was done' }
const time = n => new Date(Date.parse(at) + n * 1000).toISOString()
// One conversation, as main keeps it and as the page is given it. Everything in it has ended.
function both(items, how = 'done') {
  const thread = items.map((i, n) => ({ id: 'i' + n, at: time(n), ...i })), tools = thread.map(i => i.kind === 'tool' ? { ...i, ...(i.made ? { card: { voyage: i.made } } : {}) } : i)
  const you = thread.filter(i => i.kind === 'you'), last = you.at(-1), book = new Map(you.filter(i => i.repeats).map(i => [i.id, { repeats: i.repeats }]))
  const main = stoppedOf({ known: () => [{ name: 'first-mate', title: 'First mate', whole: true, waiting: new Map(), book, thread }], working: () => false, carried: () => [], workingOn: () => ({}), on: () => [], command: () => false, changed() {} })
  const idle = { state: 'idle', since: at, ended: { on: [last.id], how, at: time(99), began: last.at } }
  return slug => {
    const now = shortOf(workOn(idle, tools, { voyage: slug }), false), later = shortOf(workOn({ ...idle, ended: undefined }, tools, { voyage: slug }), false), listed = main.planless(slug)?.title ?? ''
    assert.equal(now, listed, `${slug}: the page and the list`); assert.equal(later, listed, `${slug}: and once the app was closed`)
    return listed
  }
}
const said = (text, more) => ({ kind: 'you', text, ...more }), reply = { kind: 'role', text: 'What time of day?' }
const call = (name, input, more) => ({ kind: 'tool', name: 'mcp__marlotte__' + name, input, output: '{}', ...more })
const create = (slug, more) => call('voyage_create', { title: slug, brief: 'Why', ...more }, { output: JSON.stringify({ voyage: slug }), made: slug })

test('one Voyage started from the chat waits for its plan, however First mate ended', () => {
  assert.equal(both([said('Remind my students'), create('one'), reply])('one'), SAYS.done, 'it ended with a question')
  assert.equal(both([said('Remind my students', { unanswered: 'stopped' }), create('one')], 'cut')('one'), SAYS.cut)
  const died = both([said('Remind my students', { unanswered: 'no' }), create('one'), said('What is a Ship?'), reply])
  assert.equal(died('one'), SAYS.closed, 'and a later answer about something else changes nothing')
  assert.equal(both([said('Remind my students', { id: 'a', unanswered: 'asked' }), create('one'), said('Remind my students', { repeats: 'a' }), reply])('one'), SAYS.done, 'asked again')
})

test('many started in one go are a list, and nobody waits for a plan of theirs', () => {
  const all = Array.from({ length: 24 }, (_, n) => 'v' + n), quiet = more => { const how = both([said('Set down our work'), ...all.map(x => create(x)), ...more, reply]); assert.deepEqual(all.filter(how), []) }
  quiet([])
  // What only words or reads one says nothing of a plan.
  quiet([call('voyage_brief', { voyage: 'v3', brief: 'Why' }), call('voyage_read', { voyage: 'v3' }), call('quiz_answers', { voyage: 'v3' }), call('work_ready', { voyage: 'v3', step: 's1' }), call('pages', { place: { kind: 'voyage', id: 'v3' } })])
  assert.equal(both([said('Set down our work'), create('one'), reply, said('How do the others stand?'), call('voyage_read', { voyage: 'other' }), reply])('other'), '')
})

test('in a list, one with steps, a Page or a plan that was tried still waits for its plan', () => {
  const how = both([said('Set down our work'), create('plain'), create('steps', { steps: [{ title: 'Do it' }] }), create('paged'), call('page_make', { title: 'The plan', paragraphs: ['a'], place: { kind: 'voyage', id: 'paged' } }),
    create('tried'), call('voyage_plan', { voyage: 'tried', steps: [] }, { error: true }), create('elsewhere'), call('page_make', { title: 'Why', paragraphs: ['a'], place: { kind: 'mission', id: 'elsewhere' } }), reply])
  assert.deepEqual(['plain', 'steps', 'paged', 'tried', 'elsewhere'].map(how), ['', SAYS.done, SAYS.done, SAYS.done, ''])
  const asked = both([said('Set down our work'), create('a'), create('b'), reply, said('Plan it', { about: { kind: 'Voyage', id: 'a', name: 'A' } }), reply])
  assert.deepEqual([asked('a'), asked('b')], [SAYS.done, ''])
})

test('a goal from the New Voyage page waits for its plan', () => {
  const about = { kind: 'New Voyage', id: 'ship', name: 'Untitled' }
  assert.equal(both([said('My goal', { about }), create('one'), reply])('one'), SAYS.done)
})
