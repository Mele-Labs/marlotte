'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
require('node:module').registerHooks({ resolve: (id, context, next) =>
  next(context.parentURL?.endsWith('.ts') && id.startsWith('.') ? id + '.ts' : id, context) })

test('how a Ship’s sections are shown is kept with the other preferences, and nothing else is taken for it', async () => {
  const { change, fresh, parse, arrangements } = await import('../../workspace/model/preferences.ts')
  const save = value => change(fresh(), 0, { scope: 'device', id: 'sections', value })
  const good = { demo: { home: { order: ['focus', 'needs'], parts: { pages: { hide: true, size: 120, space: 'tight' } } } }, other: { voyage: { parts: {} } } }
  const kept = save(JSON.stringify(good))
  assert.equal(kept.problem, undefined)
  assert.deepEqual(arrangements(parse(JSON.parse(JSON.stringify(kept.profile))).device.sections), good)
  assert.deepEqual(arrangements(''), {})
  // Settings has no row for it, and it belongs to this Mac.
  assert.equal(change(fresh(), 0, { scope: 'application', id: 'sections', value: '' }).problem, 'invalid')
  const part = look => ({ demo: { home: { parts: { pages: look } } } })
  for (const bad of ['{', '[]', 'null', 7, ' '.repeat(20_000), part({ size: 85 }), part({ size: 160 }), part({ size: 105 }), part({ hide: false }), part({ space: 'wide' }), part({ css: 'x' }),
    { demo: { home: {} } }, { demo: { home: { parts: {}, order: ['a', 'a'] } } }, { demo: { home: { parts: {}, order: ['{}'] } } }, { 'a b': {} }, { demo: { 'x}y': { parts: {} } } }])
    assert.equal(save(typeof bad === 'object' ? JSON.stringify(bad) : bad).problem, 'invalid', JSON.stringify(bad).slice(0, 60))
})
