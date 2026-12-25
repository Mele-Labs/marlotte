'use strict'
// node --test desktop/tests/mission-names.cjs. A Mission's name as it was given (desktop/mission-names.cjs).
const { test } = require('node:test'), assert = require('node:assert/strict')
const { write, read, open } = require('../mission-names.cjs'), past = require('../past-voyages.cjs')

const WORK = 'Run our work from Marlotte', ID = 'run-our-work-from-marlotte'
const row = (slug, more) => ({ slug, scope: 'mission:' + ID, status: 'open', through: 1, ...more }), day = n => `2026-12-${String(n).padStart(2, '0')}T09:00:00Z`
const entry = (n, refs, more) => ({ id: 've_' + n, seq: n, kind: 'voyage', recorded_at: day(n), refs, ...more })
const named = (n, name, more) => entry(n, write(name, ID).refs, more)
const names = (recheck = 0) => open({ mark: v => v.status + v.through, recheck })
const titles = list => list.map(v => v.missionTitle)

test('a name comes back as it was given', () => {
  for (const name of [WORK, 'Größe & 50% / done?', '海 🚢', 'marlotte:page/x']) assert.equal(read(write(name, ID).refs[0]), name)
  assert.equal(read(write('  Two\n lines ', ID).refs[0]), 'Two lines')
  assert.doesNotThrow(() => write('a\ud800', ID))
  // `voyages` names a Mission by its id, and one too long for a ref isn't cut.
  assert.deepEqual([write(ID, ID), write('x'.repeat(1100), ID)], [{}, {}])
  for (const ref of [undefined, { kind: 'file', id: 'marlotte:mission-name/A' }, { kind: 'url', id: 'marlotte:mission-name/%zz' }, { kind: 'url', id: 'marlotte:page/pg_1' }]) assert.equal(read(ref), undefined)
})

test('it is on every Voyage of its Mission, and outlives each entry that comes after', () => {
  const m = names(), list = [row('a'), row('b'), row('c', { scope: 'mission:other' }), row('d', { scope: 'ship' })]
  assert.deepEqual(titles(m.on(list, 'b', [])), [undefined, undefined, undefined, undefined])
  // Reworded, planned and put on hold since, with no refs or others.
  m.read(list[0], [named(1, WORK), entry(2, undefined, { supersedes: 've_1' }), { ...named(3, 'A plan’s own', {}), kind: 'plan' }, entry(4, [{ kind: 'url', id: 'marlotte:page/pg_1' }], { supersedes: 've_2' })])
  assert.deepEqual(titles(m.on(list, 'b', [entry(5)])), [WORK, WORK, undefined, undefined])
  // One that can't be read now says what it said before.
  m.read(list[0]); assert.equal(m.on(list, 'b', undefined)[0].missionTitle, WORK)
})

test('of two spellings the newest is the name for all, whichever Voyage has it and whatever else is recorded', () => {
  const m = names(), list = [row('a'), row('b')]
  m.read(list[0], [named(3, WORK)]); m.read(list[1], [named(1, 'Run Our Work From Marlotte'), entry(9, undefined, { supersedes: 've_1' })])
  assert.deepEqual(titles(m.on(list)), [WORK, WORK]); assert.deepEqual(titles(m.on(list.toReversed())), [WORK, WORK])
  // Another name is only another ref.
  m.read(list[1], [named(1, 'Run Our Work From Marlotte'), named(10, 'Our work')])
  assert.deepEqual(titles(m.on(list)), ['Our work', 'Our work'])
})

test('of two names given in the same second the later is the name, in whatever order the Voyages are listed', () => {
  const m = names(), list = [row('b'), row('a')], at = { recorded_at: day(1) }
  m.read(list[1], [named(1, 'Studio Calendar', at)]); m.read(list[0], [named(2, 'STUDIO calendar', at)])
  for (const l of [list, list.toReversed()]) assert.deepEqual(titles(m.on(l)), ['STUDIO calendar', 'STUDIO calendar'])
})

test('a finished Voyage still gives the name, and is read once for each change', () => {
  const m = names(60_000), open_ = row('a'), done = row('b', { status: 'done' }), list = [open_, done, row('c', { status: 'done', scope: 'ship' })]
  assert.equal(m.due(list, 'a'), done); assert.equal(m.due(list, 'b'), undefined, 'the one shown is read anyway')
  m.read(done, [named(1, WORK)])
  assert.equal(m.due(list, 'a'), undefined); assert.equal(m.on(list)[0].missionTitle, WORK)
  const later = { ...done, through: 2 }
  assert.equal(m.due([open_, later], 'a'), later)
  m.read(later); assert.equal(m.due([open_, later], 'a'), undefined, 'one that couldn’t be read is left alone for a while')
  assert.equal(m.on([open_, later])[0].missionTitle, WORK)
})
