'use strict'
// How Home's blocks stand on each Ship, in a file of its own beside what Customize kept before.
const test = require('node:test'), assert = require('node:assert/strict')
const fs = require('node:fs'), os = require('node:os'), path = require('node:path')
const { desktop } = require('../profile.cjs')
require('node:module').registerHooks({ resolve: (id, context, next) =>
  next(context.parentURL?.endsWith('.ts') && id.startsWith('.') ? id + '.ts' : id, context) })
const block = (more = {}) => ({ id: 'pages', kind: 'pages', shows: {}, column: 0, order: 0, width: 0, height: 0, ...more })
const text = (more = {}, blocks = [block()]) => JSON.stringify({ demo: { home: { number: 1, layout: { v: 1, blocks }, away: {}, ...more } } })

test('what he arranged is there again, and what Customize kept is left as it was', async t => {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'home-blocks-')))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const model = await import('../../workspace/model/preferences.ts'), old = JSON.stringify({ demo: { home: { order: ['pages'], parts: {} } } })
  const open = fn => { const port = desktop(root, model); try { return fn(port) } finally { port.close() } }
  open(port => { port.sections.save(old); assert.equal(port.blocks.read(), ''); assert.equal(port.blocks.save(text()), true) })
  open(port => {
    assert.equal(port.blocks.read(), text())
    assert.equal(port.sections.read(), old)
    for (const bad of ['{', '[]', 7, 'x'.repeat(600_000), text({ number: -1 }), text({ more: 1 }), text({ away: { pages: 1 } }), text({ layout: { v: 2, blocks: [] } }), text({}, [block({ height: 1e6 })]), text({}, [block({ words: 'x' })]), text({}, Array(33).fill(block()))])
      assert.equal(port.blocks.save(bad), false, String(bad).slice(0, 80))
    assert.equal(port.blocks.read(), text())
  })
})

test('two windows never write over each other, and a hidden block is known until it is back', async () => {
  const { onThisMac } = await import('../../workspace/blocks/here.ts'), { homeUsual } = await import('../../workspace/blocks/home.ts')
  const { remove, restore, toLayout } = await import('../../workspace/blocks/arrangement.ts')
  let file = '', tell
  const port = onThisMac({ read: async () => file, save: async x => { file = x; return true }, changed: run => { tell = run } }, undefined, homeUsual, () => {})
  const less = remove(homeUsual, 'missions')
  assert.equal((await port.set({ voyage: 'demo', base: 0, layout: toLayout(less) })).state, 'saved')
  assert.deepEqual(restore(less, port.was('demo', 'missions'), 'missions', () => 3), homeUsual)
  assert.equal((await port.set({ voyage: 'demo', base: 0, layout: null })).state, 'conflict')
  tell(JSON.stringify({ demo: { home: { number: 5, layout: null, away: {} } } }))
  assert.equal((await port.list('demo')).layouts[0].number, 5)
  assert.equal(port.was('demo', 'missions'), undefined)
  assert.equal((await port.list('')).state, 'unavailable')
})

test('the sidebar is kept in a file of its own, and only as something it can draw', async t => {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'sidebar-')))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const model = await import('../../workspace/model/preferences.ts'), { usualRail, moved } = model
  const side = (more = {}) => JSON.stringify({ demo: { ...usualRail, ...more } }), good = side({ hidden: ['pages'], counts: { voyages: 3 }, pins: ['page:pg_1', 'voyage:tides'] })
  const open = fn => { const port = desktop(root, model); try { return fn(port) } finally { port.close() } }
  open(port => { assert.equal(port.sidebar.read(), ''); assert.equal(port.sidebar.save(good), true) })
  open(port => {
    for (const bad of ['{', '[]', 7, side({ more: 1 }), side({ order: ['pages'] }), side({ hidden: ['pinned'] }), side({ hidden: ['home'] }), side({ counts: { pages: -1 } }), side({ pins: ['page:a', 'page:a'] }), side({ pins: ['role:first-mate'] }), side({ pins: Array.from({ length: 65 }, (_, i) => 'page:' + i) })])
      assert.equal(port.sidebar.save(bad), false, String(bad).slice(0, 120))
    assert.equal(port.sidebar.read(), good); assert.equal(port.blocks.read(), '')
  })
  const { order } = usualRail
  assert.deepEqual(moved(order, 'pages', 'missions', 'crew'), ['pinned', 'pages', 'missions', 'voyages', 'other', 'crew'])
  assert.deepEqual(moved(order, 'missions', undefined, 'crew'), ['pinned', 'voyages', 'other', 'crew', 'missions', 'pages'])
})
