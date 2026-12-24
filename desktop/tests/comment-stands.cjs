'use strict'
// Portable. Node only. Where a comment stands once the blocks of its Page were split, joined or moved.
const test = require('node:test'), assert = require('node:assert/strict')
require('node:module').registerHooks({ resolve: (id, context, next) => next(context.parentURL?.endsWith('.ts') && id.startsWith('.') ? id + '.ts' : id, context) })
const { standsNow } = require('../../workspace/browser/stands.ts')

test('a comment follows its words into the block they are in now', () => {
  const lines = x => Object.entries(x).map(([id, text]) => ({ id: id.replace(/^new.*/, ''), text }))
  const then = lines({ a: 'Tide tables', b: 'Buoys are out north', c: 'Rope', d: 'Lamps', e: 'Rope' })
  const on = (blocks, quote, now, was = then) => { const all = lines(now), { at, state } = standsNow({ blocks, quote }, all, was ?? undefined); return [at.map(i => all[i].text).join('|'), state] }
  // Joined, by itself, after more was joined, and in a block of several.
  assert.deepEqual(on(['c'], 'Rope', { a: 'Tide tables', b: 'Buoys are out northRope', d: 'Lamps', e: 'Rope' }), ['Buoys are out northRope', 'same'])
  assert.deepEqual(on(['c'], 'Rope', { a: 'Tide tablesBuoys are out northRope', d: 'Lamps', e: 'Rope' }), ['Tide tablesBuoys are out northRope', 'same'])
  assert.deepEqual(on(['c', 'd'], 'Rope Lamps', { a: 'Tide tables', b: 'Buoys are out northRope', d: 'Lamps', e: 'Rope' }), ['Buoys are out northRope|Lamps', 'same'])
  assert.deepEqual(on(['c'], 'Rope', { b: 'Buoys are out northRope', a: 'Tide tables', d: 'Lamps', e: 'Rope' }), ['Buoys are out northRope', 'same'], 'with the one above moved')
  // Split before its words, in them, and again further down.
  assert.deepEqual(on(['b'], 'out north', { a: 'Tide tables', b: 'Buoys are ', new: 'out north', c: 'Rope', d: 'Lamps', e: 'Rope' }), ['out north', 'same'])
  assert.deepEqual(on(['b'], 'out north', { a: 'Tide tables', b: 'Buoys', new: ' are', new2: 'out ', new3: 'north', c: 'Rope', d: 'Lamps', e: 'Rope' })[1], 'same')
  // Joined and then written in.
  assert.deepEqual(on(['b'], 'Buoys are out north', { a: 'Tide tablesBuoys are all out north', c: 'Rope', d: 'Lamps', e: 'Rope' }), ['Tide tablesBuoys are all out north', 'changed'])
  // Gone: the same words in another block that was always there, or in the one above it, are not his.
  assert.deepEqual(on(['c'], 'Rope', { a: 'Tide tables', b: 'Buoys are out north', d: 'Lamps', e: 'Rope' }), ['', 'gone'])
  assert.deepEqual(on(['e'], 'Rope', { a: 'Tide tables', b: 'Buoys are out north', c: 'Rope', d: 'Lamps and Oil' }), ['', 'gone'])
  // Changed where they are, though the same ones stand elsewhere.
  assert.deepEqual(on(['c'], 'Rope', { a: 'Tide tables', b: 'Buoys are out north', c: 'Cord', d: 'Lamps', e: 'Rope' }), ['Cord', 'changed'])
  // Cut and put back lower down.
  assert.deepEqual(on(['b'], 'Buoys are out north', { a: 'Tide tables', c: 'Rope', d: 'Lamps', e: 'Rope', new: 'Buoys are out north' }), ['Buoys are out north', 'same'])
  // Moved, and then joined to the end of another block, or before its words.
  assert.deepEqual(on(['b'], 'out north', { a: 'Tide tables', c: 'RopeBuoys are out north', d: 'Lamps', e: 'Rope' }), ['RopeBuoys are out north', 'same'])
  assert.deepEqual(on(['b'], 'out north', { a: 'Tide tables', c: 'Rope', d: 'Buoys are out northLamps', e: 'Rope' }), ['Buoys are out northLamps', 'same'])
  assert.deepEqual(on(['c'], 'Rope', { a: 'Tide tables', b: 'Buoys are out north', d: 'Lamps', e: 'RopeRope' }), ['RopeRope', 'same'])
  // Not known yet how the Page was: one place is found, two can't be told apart.
  assert.deepEqual(on(['x'], 'Lamps', { a: 'Tide tablesLamps' }, null), ['Tide tablesLamps', 'same'])
  assert.deepEqual(standsNow({ blocks: ['x'], quote: 'Rope' }, then), { at: [], state: 'changed' })
})
test('of the same words in more than one place, a comment stays on the ones it was left on', () => {
  const lines = x => Object.entries(x).map(([id, text]) => ({ id: id.replace(/^new.*/, ''), text }))
  const then = lines({ a: 'the rope and the lamps' })
  const on = (nth, now, was = then) => { const all = lines(now), { at, state, from } = standsNow({ blocks: ['a'], quote: 'the', nth }, all, was); return [at.map(i => all[i].text).join('|'), state, from] }
  for (const was of [then, undefined]) {
    assert.deepEqual(on([1, 2], { a: 'the rope and the lamps' }, was), ['the rope and the lamps', 'same', 0])
    assert.deepEqual(on([2, 2], { a: 'the rope and the lamps' }, was), ['the rope and the lamps', 'same', 10])
  }
  // One more before it, and the other one gone.
  assert.deepEqual(on([2, 2], { a: 'over the rope and the lamps' }), ['over the rope and the lamps', 'same', 14])
  assert.deepEqual(on([2, 2], { a: 'the the rope and the lamps' }), ['the the rope and the lamps', 'same', 13])
  assert.deepEqual(on([2, 2], { a: 'rope and the lamps' }), ['rope and the lamps', 'same', 7])
  // Taken out itself, the other one isn't it.
  assert.deepEqual(on([1, 2], { a: 'rope and the lamps' }).slice(0, 2), ['rope and the lamps', 'changed'])
  // Split between them, each goes with its own half.
  assert.deepEqual(on([2, 2], { a: 'the rope ', new: 'and the lamps' }), ['and the lamps', 'same', 3])
  assert.deepEqual(on([1, 2], { a: 'the rope ', new: 'and the lamps' }), ['the rope ', 'same', 0])
})
