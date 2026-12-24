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
const RESTING = [['idle'], ['waiting'], ['starting'], ['stopping'], ['stopped'], ['didnt-start', { notice: 'didnt-start' }], ['lost', { notice: 'lost' }], ['interrupted', { notice: 'interrupted', interruptedAt: at }]]
const UNSEEN = [['may-still-run', { notice: 'may-still-run' }], ['nobody'], ['held', { notice: 'held' }], ['given', { notice: 'given' }],
  ['released', { notice: 'released' }], ['ended', { notice: 'ended' }], ['checking'], ['engine', { notice: 'engine' }], ['working', { notice: 'engine' }], ['working', { unavailable: true }],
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
    assert.match(railWork(show(crew(role('engineer', status, more)), read(steps))), new RegExp('>' + word + ' · 0/7 verified<'))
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
  assert.equal(voyageStands(v, v.voyages[1]).word, 'Activity unknown')
  // Someone else's Engineer, in another program, is not this session.
  v = show(working, read([step('a', ENGINEER)], [other('o', { role: 'engineer', provider: 'codex' })]))
  assert.deepEqual([lamp(v), lamp(v, v.voyages[1])], ['go', 'lit'])
  // Two steps of one Voyage: the Voyage is being worked on, and which step isn't known.
  v = show(working, read([step('a', ENGINEER), step('b', ENGINEER)]))
  assert.equal(lamp(v), 'go')
  assert.doesNotMatch(journalHTML(v), /data-step="[ab]"(?:(?!<\/article>)[^])*data-lamp="go"/)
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
