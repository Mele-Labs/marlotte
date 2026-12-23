'use strict'
// node --test desktop/tests/role-portrait.cjs. Every role has a portrait: the pack's own, or one drawn from its id.
const { test } = require('node:test')
const assert = require('node:assert/strict')
require('node:module').registerHooks({ resolve: (id, context, next) =>
  next(context.parentURL?.endsWith('.ts') && id.startsWith('.') ? id + '.ts' : id, context) })
const { roleArt, roleFace } = require('../../workspace/design/ui.ts')
const { roleTraits } = require('../../workspace/design/scenery/role.ts')

global.art = { 'art/first-mate.neutral.png': 'data:image/png;base64,AA' }
const USED = ['architecture', 'inspector', 'engine-builder', 'desktop-builder', 'ux-principal', 'architecture-principal', 'desktop-implementer', 'engine-implementer']

test('a role is drawn the same every time, and the roles in use differ in animal and colour', () => {
  for (const role of USED) assert.equal(roleArt(role), roleArt(role))
  for (const trait of ['species', 'colour']) assert.equal(new Set(USED.map(r => roleTraits(r)[trait])).size, USED.length)
  // These are faces people know. A change here is a change to them.
  assert.deepEqual(USED.map(r => roleTraits(r).species), ['walrus', 'ram', 'deer', 'mouse', 'puffin', 'cat', 'redpanda', 'frog'])
})

test('three hundred other roles are three hundred portraits, whole, and none in First mate\'s cap', () => {
  const all = Array.from({ length: 300 }, (_, i) => 'role-' + i)
  assert.equal(new Set(all.map(roleArt)).size, 300)
  for (const role of all) {
    assert(!['none', 'peaked'].includes(roleTraits(role).headwear))
    assert.doesNotMatch(decodeURIComponent(roleArt(role)), /undefined|NaN/)
  }
})

test('a named role keeps its own portrait, and is never drawn another', () => {
  assert.equal(roleArt('first-mate'), 'data:image/png;base64,AA')
  assert.match(roleArt('architecture'), /^data:image\/svg/)
  const pack = global.art
  delete global.art
  try { for (const role of ['first-mate', 'architecture']) assert.equal(roleFace(role, 'FM'), 'FM') } finally { global.art = pack }
})

test('a role id is only ever a seed, never markup', () => {
  assert.doesNotMatch(roleFace('"><script>', ''), /script/)
})
