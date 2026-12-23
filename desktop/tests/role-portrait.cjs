'use strict'
// node --test desktop/tests/role-portrait.cjs. Every role has a portrait: the pack's own, or one drawn from its id.
const { test } = require('node:test')
const assert = require('node:assert/strict')
require('node:module').registerHooks({ resolve: (id, context, next) =>
  next(context.parentURL?.endsWith('.ts') && id.startsWith('.') ? id + '.ts' : id, context) })
const { roleArt, roleFace, seatCrew } = require('../../workspace/design/ui.ts')
const { roleTraits, seating, alike } = require('../../workspace/design/scenery/role.ts')

global.art = { 'art/first-mate.neutral.png': 'data:image/png;base64,AA' }
const USED = ['architecture', 'inspector', 'engine-builder', 'desktop-builder', 'ux-principal', 'architecture-principal', 'desktop-implementer', 'engine-implementer']

const MADE = Array.from({ length: 400 }, (_, i) => ['tide', 'sail', 'chart', 'lamp', 'rope'][i % 5] + '-' + ['keeper', 'maker', 'reader', 'mender'][i % 4] + '-' + i)

// First, while nobody has been drawn.
test('a portrait drawn before its Ship is known gives way to a role that is seated', () => {
  const [a, b] = MADE.flatMap(x => MADE.filter(y => x < y && alike(roleTraits(x), roleTraits(y))).map(y => [x, y]))[0]
  const [first, second] = [roleArt(a), roleArt(b)]
  assert.equal(seatCrew(['first-mate', b]), true)
  assert.notEqual(roleArt(b), second)
  assert.notEqual(roleArt(a), first)
  assert.equal(seatCrew(['first-mate', b]), false)
})

test('a role is drawn the same every time, and the roles in use differ in animal and colour', () => {
  for (const role of USED) assert.equal(roleArt(role), roleArt(role))
  for (const trait of ['species', 'colour']) assert.equal(new Set(USED.map(r => roleTraits(r)[trait])).size, USED.length)
  // These are faces people know. A change here is a change to them.
  assert.deepEqual(USED.map(r => roleTraits(r).species), ['walrus', 'ram', 'deer', 'mouse', 'puffin', 'cat', 'redpanda', 'frog'])
})

test('three hundred other roles are drawn whole, and none in First mate\'s cap', () => {
  const all = Array.from({ length: 300 }, (_, i) => 'role-' + i)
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

test('a role id is never markup', () => {
  assert.doesNotMatch(roleFace('"><script>', ''), /<script/)
})

// Every role id the docs, the Engine's tests and the presses use, but for the pack's own.
const KNOWN = [...USED, 'architecture-reviewer', 'builder', 'design', 'design-principal', 'designer', 'desktop', 'engine', 'example-role', 'pilot-engineer',
  'reader', 'review', 'reviewer', 'second-role', 'tok-engineer', 'token-engineer', 'ux', 'ux-reviewer']
/** Ships of 2 to 12 out of these roles, the same ones each run. */
function* ships(ids, count) {
  let n = 7
  const next = below => (n = (n * 48271) % 2147483647) % below
  for (let i = 0; i < count; i++) {
    const left = [...ids]
    yield Array.from({ length: 2 + i % 11 }, () => left.splice(next(left.length), 1)[0])
  }
}
const lookalikes = faces => faces.reduce((n, a, i) => n + faces.slice(i + 1).filter(b => alike(a, b)).length, 0)

test('no two roles of a Ship of up to twelve look alike', t => {
  for (const [name, ids] of [['known', KNOWN], ['made up', MADE], ['both', [...KNOWN, ...MADE]]]) {
    let alone = 0, seated = 0, pairs = 0
    for (const ship of ships(ids, 2200)) {
      alone += lookalikes(ship.map(r => roleTraits(r))); seated += lookalikes([...seating(ship).values()]); pairs += ship.length * (ship.length - 1) / 2
    }
    t.diagnostic(`${name}: ${seated} of ${pairs} pairs look alike; ${alone} would from their ids alone`)
    assert.equal(seated, 0)
  }
})

test('a newcomer changes no face', () => {
  for (const ship of ships(MADE, 300)) assert.deepEqual([...seating(ship)].slice(0, -1), [...seating(ship.slice(0, -1))])
})
