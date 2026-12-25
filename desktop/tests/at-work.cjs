'use strict'
// node --test desktop/tests/at-work.cjs. A light moves only while the app sees the session of whoever holds
// the step in a turn. The record alone never moves it, and where the app can't see, it says so in words.
const { test, beforeEach } = require('node:test')
const assert = require('node:assert/strict')
require('node:module').registerHooks({ resolve: (id, context, next) =>
  next(context.parentURL?.endsWith('.ts') && id.startsWith('.') ? id + '.ts' : id, context) })
const { asRead, doing } = require('../../workspace/components/at-work.ts')
const { crewRailRow } = require('../../workspace/components/crew-conversation.ts')
const { lastRead, voyageMark, railVoyage, railWork, journalHTML, homeHTML, voyageStands } = require('../../workspace/components/journal.ts')

const at = '2026-12-01T09:00:00Z'
const role = (name, status, more = {}) => ({ name, title: name, since: at, status, running: ['starting', 'idle', 'working', 'waiting', 'stopping'].includes(status), thread: [], ...more })
const crew = (...roles) => ({ state: 'ready', roles })
const step = (id, holder, status = 'running') => ({ id, title: 'Step ' + id, status, level: 'recorded', at,
  assignment: { entry: 'a' + id, step: id, level: 'recorded', at, holder, checks: [] } })
const other = (slug, ...inHand) => ({ slug, title: slug, status: 'open', started: true, recorded: at, ...(inHand.length ? { inHand } : {}) })
const read = (steps, voyages = [], more = {}) => ({ state: 'ready', read: at, voyage: { slug: 's', title: 'T', status: 'open', recorded: at },
  voyages: [{ slug: 's', title: 'T', status: 'open', started: true, recorded: at }, ...voyages], decisions: [], decided: [], earlier: [], steps, notes: [], omitted: 0, ...more })
const ENGINEER = { role: 'engineer' }, open = { slug: 's', status: 'open', started: true }
const lamp = (v, r = open) => voyageMark(r, false, v).match(/data-lamp="(\w+)"/)?.[1]
const moves = html => /data-lamp="(go|review)"|data-act="work"/.test(html)
const show = (roles, v) => { asRead.crew = roles; lastRead.view = v; return v }
beforeEach(() => { asRead.crew = lastRead.view = undefined })

// Every status the app gives a session that isn't in a turn, however it left one: it crashed, was stopped, or
// the app was closed or restarted under it.
const RESTING = [['idle'], ['starting'], ['stopping'], ['stopped'], ['didnt-start', { notice: 'didnt-start' }], ['lost', { notice: 'lost' }], ['interrupted', { notice: 'interrupted', interruptedAt: at }]]
const UNSEEN = [['may-still-run', { notice: 'may-still-run' }], ['nobody'], ['held', { notice: 'held' }], ['given', { notice: 'given' }],
  ['released', { notice: 'released' }], ['ended', { notice: 'ended' }], ['checking'], ['engine', { notice: 'engine' }], ['working', { notice: 'engine' }], ['working', { unavailable: true }], ['waiting', { notice: 'engine' }], ['waiting', { messagingOnly: true }],
  ['working', { messagingOnly: true }], ['stopped', { assignment: { harness: 'Codex', label: 'Another Mac' } }], ['stopped', { assignment: 'unknown' }]]

test('only a session in a turn is at work', () => {
  show(crew(role('engineer', 'working')))
  assert.equal(doing(ENGINEER), 'work')
  assert.equal(doing({ role: 'engineer', provider: 'claude' }), 'work')
  for (const [status, more] of RESTING) { show(crew(role('engineer', status, more))); assert.equal(doing(ENGINEER), 'rest', status) }
  for (const [status, more] of UNSEEN) { show(crew(role('engineer', status, more))); assert.equal(doing(ENGINEER), 'unknown', status + JSON.stringify(more)) }
  // Nobody of that name here, two of them, or a step given to someone else by name or program.
  for (const roles of [undefined, crew(), crew(role('lookout', 'working')), crew(role('engineer', 'working'), role('engineer', 'working'))]) { show(roles); assert.equal(doing(ENGINEER), 'unknown') }
  show(crew(role('engineer', 'working')))
  for (const h of [{ role: 'engineer', alias: 'engineer-2' }, { role: 'engineer', provider: 'codex' }]) assert.equal(doing(h), 'unknown')
})

test('the open Voyage and its steps follow the session, and say in words why a light is still', () => {
  // Long enough to have the summary that names who has what, where entries were left out.
  const steps = [step('a', ENGINEER), ...['b', 'c', 'd', 'e', 'f', 'g'].map(id => ({ id, title: id, status: 'waiting', level: 'recorded', at }))]
  const drawn = roles => { const v = show(roles, read(steps)); return { lamp: lamp(v), word: voyageStands(v, v.voyages[0]).word, all: journalHTML(v) + homeHTML(v, undefined, false) + railVoyage({ ...open, title: 'T' }, false, v) + railWork(v) } }
  const on = drawn(crew(role('engineer', 'working')))
  assert.deepEqual([on.lamp, on.word], ['go', 'Working'])
  const summary = roles => journalHTML(show(roles, read(steps, [], { omitted: 1, reconciled: true })))
  assert.match(summary(crew(role('engineer', 'working'))), /is working on/)
  assert.match(summary(crew(role('engineer', 'stopped'))), /was assigned <strong>Step a<\/strong> · Not working/)
  for (const [cases, word] of [[RESTING, 'Not working'], [UNSEEN, 'Activity unknown']]) for (const [status, more] of cases) {
    const off = drawn(crew(role('engineer', status, more)))
    assert.deepEqual([off.lamp, off.word], ['lit', word], status)
    assert(!moves(off.all), status)
    assert.match(railWork(show(crew(role('engineer', status, more)), read(steps))), new RegExp('>' + word + ' · 0/7 accepted<'))
    assert.match(journalHTML(read(steps)), new RegExp('data-assignment>[^\\n]*' + word), 'The step says it too')
  }
})

test('a Voyage in a list follows the session as well', () => {
  const at = (roles, ...hands) => { const v = show(roles, read([], [other('o', ...hands)])), r = v.voyages[1]; return [lamp(v, r), voyageStands(v, r).word, /, ([^<]*)<\/span>$/.exec(railVoyage(r))[1]] }
  const LOOKOUT = { role: 'lookout' }
  assert.deepEqual(at(crew(role('engineer', 'working')), ENGINEER), ['go', 'Working', 'Working'])
  assert.deepEqual(at(crew(role('lookout', 'working')), LOOKOUT), ['review', 'In review', 'In review'])
  assert.deepEqual(at(crew(role('lookout', 'working'), role('engineer', 'stopped')), LOOKOUT, ENGINEER), ['review', 'In review', 'In review'])
  // The Lookout is working and the Engineer may be: someone is, and not only a review.
  assert.deepEqual(at(crew(role('lookout', 'working')), LOOKOUT, ENGINEER), ['go', 'Working', 'Working'])
  assert.deepEqual(at(crew(role('engineer', 'interrupted', { notice: 'interrupted' })), ENGINEER), ['lit', 'Not working', 'Not working'])
  assert.deepEqual(at(crew(role('engineer', 'idle')), ENGINEER, LOOKOUT), ['lit', 'Activity unknown', 'Activity unknown'])
  assert.deepEqual(at(undefined, ENGINEER), ['lit', 'Activity unknown', 'Activity unknown'])
  // No step in hand, which is all the record says.
  assert.deepEqual(at(crew(role('engineer', 'working'))), ['lit', 'Running', 'Running'])
})

test('one session holding work in several places moves none it can’t be placed in', () => {
  const working = crew(role('engineer', 'working'))
  let v = show(working, read([step('a', ENGINEER)], [other('o', ENGINEER)]))
  assert.deepEqual([lamp(v), lamp(v, v.voyages[1])], ['lit', 'lit'])
  // What is known is that they're working, which their own row says too.
  assert.deepEqual(v.voyages.map(r => voyageStands(v, r).word), ['Engineer is working', 'Engineer is working'])
  assert.match(railVoyage(v.voyages[1]), /<small data-rail-work aria-hidden="true">Engineer is working</)
  assert.match(railWork(v), />Engineer is working</)
  assert.match(journalHTML(v), /data-assignment>[^\n]* · Working</)
  assert.doesNotMatch(journalHTML(v) + homeHTML(v), /Activity unknown/)
  // Unless the session says which it is on.
  const on = (at, status = 'working') => show(crew(role('engineer', status, { on: at })), v)
  on({ voyage: 'o', step: 'x' })
  assert.deepEqual(v.voyages.map(r => [lamp(v, r), voyageStands(v, r).word]), [['lit', 'Not working'], ['go', 'Working']], 'and so not on the other')
  on({ voyage: 's', step: 'a' })
  assert.deepEqual(v.voyages.map(r => lamp(v, r)), ['go', 'lit'])
  assert.match(journalHTML(v), /data-step="a"(?:(?!<\/article>)[^])*data-lamp="go"/)
  on({ voyage: 's' })
  assert.match(journalHTML(v), /data-step="a"(?:(?!<\/article>)[^])*data-lamp="go"/, 'the only step they have there')
  on({ voyage: 's', step: 'gone' })
  assert.doesNotMatch(journalHTML(v), /data-step="a"(?:(?!<\/article>)[^])*data-lamp="go"/)
  // Someone else's Engineer, in another program, is not this session.
  v = show(working, read([step('a', ENGINEER)], [other('o', { role: 'engineer', provider: 'codex' })]))
  assert.deepEqual([lamp(v), lamp(v, v.voyages[1])], ['go', 'lit'])
  // Two steps of one Voyage: the Voyage is being worked on, and which step isn't known.
  v = show(working, read([step('a', ENGINEER), step('b', ENGINEER)]))
  assert.equal(lamp(v), 'go')
  assert.match(railWork(v), />Engineer · 0\/2 accepted</)
  assert.doesNotMatch(journalHTML(v), /data-step="[ab]"(?:(?!<\/article>)[^])*data-lamp="go"/)
})

test('whoever stopped to ask the owner calls from their Voyage and its step', () => {
  const at = (status, steps, others = [], more = {}) => { const v = show(crew(role('engineer', status, more), role('lookout', 'working')), read(steps, others)); return v }
  let v = at('waiting', [step('a', ENGINEER)])
  assert.deepEqual([lamp(v), voyageStands(v, v.voyages[0])].map(x => x.word ?? x), ['wait', 'Waiting on you'])
  assert.equal(voyageStands(v, v.voyages[0]).calls, true)
  assert.match(journalHTML(v), /data-step="a"(?:(?!<\/article>)[^])*class="phase" data-tone="attention"><span data-lamp="wait"[^>]*><\/span><span>Waiting on you</)
  assert.match(homeHTML(v), /data-voyage-state data-asks><span data-lamp="wait"[^>]*><\/span><span>Waiting on you</)
  assert.match(railWork(v), />Waiting on you · 0\/1 accepted</)
  // Said over whoever else is at work there, and gone once it is answered.
  assert.equal(lamp(at('waiting', [step('a', ENGINEER), step('b', { role: 'lookout' })])), 'wait')
  assert.equal(lamp(at('working', [step('a', ENGINEER)])), 'go')
  // In the list as well.
  v = at('waiting', [], [other('o', ENGINEER)])
  assert.match(railVoyage(v.voyages[1]), /data-lamp="wait"[^]*<small data-rail-work aria-hidden="true">Waiting on you<[^]*, Waiting on you<\/span>$/)
  // With work in two Voyages, which of them stopped isn't known until the session says.
  v = at('waiting', [step('a', ENGINEER)], [other('o', ENGINEER)])
  assert.deepEqual(v.voyages.map(r => [lamp(v, r), voyageStands(v, r).word, voyageStands(v, r).calls]), Array(2).fill(['lit', 'Engineer is waiting on you', false]))
  v = at('waiting', [step('a', ENGINEER)], [other('o', ENGINEER)], { on: { voyage: 'o' } })
  assert.deepEqual(v.voyages.map(r => [lamp(v, r), voyageStands(v, r).word]), [['lit', 'Not working'], ['wait', 'Waiting on you']])
  // One question waits in one Voyage, and its page has it on the step's own card, with the way to answer, and no second time under Now.
  assert.match(journalHTML(at('waiting', [step('a', ENGINEER)], [], {})), /data-meta class="journey-note"><span>Read only/)
  const page = at('waiting', [step('a', ENGINEER)]); page.sitting = {}; page.asking = [{ role: 'engineer', kind: 'question', voyage: page.voyage.slug }]
  const html = journalHTML(page)
  assert.match(html, /<ul data-needs><li data-need="engineer" data-need-card>(?:(?!<\/li>)[^])*Engineer can’t go on until you answer(?:(?!<\/li>)[^])*data-open-asker="engineer"[^>]*>Answer</)
  assert.equal(html.split('data-now-card ').length, 2)
})

test('what a session says it is on decides, whatever else it holds', () => {
  // The Carpenter holds one step, in one Voyage, and says they are on something else.
  const CARPENTER = { role: 'carpenter' }, still = /data-lamp="(go|review|wait)"/
  for (const status of ['working', 'waiting']) {
    const on = at => crew(role('carpenter', status, { on: at }))
    let v = show(on({ voyage: 'elsewhere' }), read([], [other('o', CARPENTER)]))
    assert.deepEqual([lamp(v, v.voyages[1]), voyageStands(v, v.voyages[1]).word, voyageStands(v, v.voyages[1]).calls], ['lit', 'Not working', false], status)
    // Their only step, while they are on another Voyage, and on another step of this one.
    for (const at of [{ voyage: 'elsewhere', step: 'x' }, { voyage: 's', step: 'x' }]) {
      v = show(on(at), read([step('a', CARPENTER)]))
      const row = /<article[^>]*data-step="a"[^]*?<\/article>/.exec(journalHTML(v))[0]
      assert.doesNotMatch(row, still, status + JSON.stringify(at))
      assert.match(row, /data-assignment>[^\n]* · Not working</)
    }
    // Two steps here, and only the Voyage said: it is one of them, and which isn't known.
    v = show(on({ voyage: 's' }), read([step('a', CARPENTER), step('b', CARPENTER)]))
    assert.equal(lamp(v), status === 'working' ? 'go' : 'wait')
    assert.doesNotMatch(journalHTML(v), /Not working/)
    // Saying nothing, they are on the only one they hold.
    v = show(on({}), read([step('a', CARPENTER)]))
    assert.equal(lamp(v), status === 'working' ? 'go' : 'wait')
  }
})

test('the number at work is the number of steps whose light moves', () => {
  const LOOKOUT = { role: 'lookout' }, steps = [step('a', ENGINEER), step('b', LOOKOUT), step('c', { role: 'bosun' })]
  const said = (...roles) => /data-rail-work>([^<]*) · /.exec(railWork(show(crew(...roles), read(steps))))[1]
  assert.equal(said(role('engineer', 'working'), role('lookout', 'working'), role('bosun', 'stopped')), '2 active')
  assert.equal(said(role('engineer', 'stopped'), role('lookout', 'working'), role('bosun', 'stopped')), 'Lookout')
  assert.equal(said(role('engineer', 'stopped'), role('lookout', 'idle'), role('bosun', 'stopped')), 'Not working')
})

test('a record that can’t be read now moves nothing, whatever the session does', () => {
  for (const old of [{ lost: 'unreachable' }, { partial: true }]) {
    const v = show(crew(role('engineer', 'working')), read([step('a', ENGINEER)], [], old))
    assert.equal(lamp(v), 'lit')
    assert(!moves(journalHTML(v)))
  }
  const v = show(crew(role('engineer', 'working')), read([], [other('o', ENGINEER)], { lost: 'unreachable' }))
  assert.deepEqual([lamp(v, v.voyages[1]), voyageStands(v, v.voyages[1]).word], ['lit', 'Activity unknown'])
  assert.match(railVoyage(v.voyages[1]), /data-lamp="lit".*, Activity unknown/s)
})

test('a crew that can’t be read is at work on nothing the page can say', () => {
  for (const state of ['loading', 'none', 'unreachable', 'unavailable']) {
    const roles = { state, roles: [role('engineer', 'working')] }
    const v = show(roles, read([step('a', ENGINEER)], [other('o', { role: 'engineer', provider: 'codex' })]))
    assert.equal(doing(ENGINEER), 'unknown', state)
    assert.deepEqual([lamp(v), voyageStands(v, v.voyages[0]).word], ['lit', 'Activity unknown'], state)
    assert(!moves(journalHTML(v)), state)
  }
})

test('a crew member’s own row follows their session, wherever their steps are', () => {
  const at = r => { const v = show(crew(r), read([step('a', ENGINEER)], [other('o', ENGINEER)])); return [lamp(v), crewRailRow(r)] }
  const [voyage, row] = at({ title: 'Engineer', thread: [], ...role('engineer', 'working') })
  assert.equal(voyage, 'lit')
  assert.match(row, /data-lamp="think"[^]*Working/)
  // The page couldn't read the crew, so it no longer knows.
  const [, unread] = at({ title: 'Engineer', thread: [], ...role('engineer', 'unread') })
  assert.doesNotMatch(unread, /data-lamp=/)
  assert.match(unread, /Activity unknown/)
})

test('a step that is to be done again says so in Now and Next, and asks the owner for nothing', () => {
  const again = (status, redo) => { const s = step('a', ENGINEER, status); s.outcome = 'It rings.'; Object.assign(s.assignment, { redo, handback: { entry: 'h', level: 'recorded', at, outcome: 'Done once.', refs: [], commits: [], claims: [] } }); return s }
  for (const [status, redo, words] of [['queued', 'now', 'This will be done again, as the step changed.'], ['queued', 'again', 'This is to be done again.'], ['held', 'plan', 'Once you approve the plan, this will be done again.']]) {
    const html = journalHTML(read([again(status, redo)], [], { sitting: {} }))
    assert.ok(html.includes(words), redo)
    assert.doesNotMatch(html, /finished this|Look at it|data-need=/, redo)
  }
})

test('a step’s card says what its holder does only where that is this step', () => {
  const thread = [{ kind: 'tool', name: 'Bash', running: true }], now = html => html.match(/<section data-now[^]*?<div data-session-readout>/)[0]
  // Two steps are theirs, and their session hasn't said which it is on.
  let html = now(journalHTML(show(crew(role('engineer', 'working', { thread })), read([step('a', ENGINEER), step('b', ENGINEER)], [other('o', ENGINEER)]))))
  assert.equal(html.match(/Engineer is working, and hasn’t said on which step/g).length, 2)
  assert.doesNotMatch(html, /running a command|data-doing|<time>|data-lamp="(?!lit)/)
  html = now(journalHTML(show(crew(role('engineer', 'working', { thread, on: { voyage: 's', step: 'a' } })), read([step('a', ENGINEER), step('b', ENGINEER)]))))
  assert.equal(html.match(/data-doing="engineer"/g).length, 1); assert.match(html, /Engineer is running a command/)
})

test('Now has its cards when the page was sent less than the journal holds, as long as it adds up', () => {
  const steps = [step('a', ENGINEER), step('b', ENGINEER, 'failed'), { id: 'c', title: 'Step c', status: 'waiting', level: 'recorded', at }], cards = more => { show(crew(role('engineer', 'working', { on: { voyage: 's', step: 'a' } })), undefined); return journalHTML(read(steps, [], more)).split('<div data-now-card').length - 1 }
  assert.deepEqual([cards({}), cards({ omitted: 4, reconciled: true }), cards({ omitted: 4 })], [2, 2, 0])
})

test('a question is on the one step it can be about, and not on one whose result waits', () => {
  const done = step('b', ENGINEER); done.assignment.handback = { entry: 'h', level: 'recorded', at, outcome: 'Done.', refs: [], commits: [], claims: [] }
  show(crew(role('engineer', 'waiting', { on: { voyage: 's' } })), undefined)
  const html = journalHTML(read([step('a', ENGINEER), done], [], { sitting: {}, asking: [{ role: 'engineer', kind: 'question', voyage: 's' }] }))
  assert.equal(html.match(/Engineer can’t go on until you answer/g).length, 1); assert.equal(html.split('<div data-now-card').length - 1, 2)
})
