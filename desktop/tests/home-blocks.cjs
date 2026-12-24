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

test('Home that can’t be read is as it was made, and not as the Customize before it left it', async () => {
  const { onThisMac } = await import('../../workspace/blocks/here.ts'), { homeUsual } = await import('../../workspace/blocks/home.ts')
  const old = JSON.stringify({ demo: { home: { order: ['pages'], parts: { missions: { hide: true } } } }, other: { home: { order: ['pages'], parts: {} } } })
  let file = '', gone = true
  const again = () => onThisMac({ read: async () => file, unread: async () => gone, save: async x => { file = x; gone = false; return true }, changed() {} }, { read: async () => old }, homeUsual, () => {})
  const laid = async (port, ship) => (await port.list(ship)).layouts[0].layout
  const port = again(); assert.deepEqual([await laid(port, 'demo'), port.hidden('demo'), port.unread()], [null, [], true])
  assert.equal((await port.set({ voyage: 'demo', base: 0, layout: null })).state, 'saved')
  // The other Ship's was in the file that couldn't be read too. It stays so once that has been set aside.
  assert.equal(await laid(port, 'other'), null); assert.equal(await laid(again(), 'other'), null)
  file = ''; assert.notEqual(await laid(again(), 'other'), null)
})

test('a save that fails leaves a file that can’t be read where it is, to be told of again', async t => {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'full-')))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const model = await import('../../workspace/model/preferences.ts'), records = path.join(root, 'records'), file = path.join(records, 'blocks')
  desktop(root, model).close(); fs.writeFileSync(file, '{', { mode: 0o600 })
  const open = fn => { const port = desktop(root, model); try { return fn(port) } finally { port.close() } }, sync = fs.fsyncSync
  open(port => { fs.fsyncSync = () => { throw Object.assign(Error('full'), { code: 'ENOSPC' }) }; try { assert.equal(port.blocks.save(text()), false) } finally { fs.fsyncSync = sync } })
  assert.equal(fs.readFileSync(file, 'utf8'), '{')
  open(port => { assert.equal(port.blocks.unread(), true); assert.equal(port.blocks.save(text()), true); assert.equal(port.blocks.unread(), false) })
  open(port => assert.deepEqual([port.blocks.read(), port.blocks.unread()], [text(), false]))
  assert.equal(fs.readdirSync(records).filter(n => n.startsWith('blocks-unread-')).length, 1)
})

test('where a block taken off a Voyage stood is kept in a file of its own, and losing it loses nothing else', async t => {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'away-')))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const model = await import('../../workspace/model/preferences.ts'), { placesHere } = await import('../../workspace/blocks/here.ts'), { usual } = await import('../../workspace/blocks/kinds.ts'), { toLayout } = await import('../../workspace/blocks/arrangement.ts')
  const port = desktop(root, model), kept = { read: async () => port.away.read(), save: async x => port.away.save(x), changed() {} }, settle = () => new Promise(setImmediate)
  const one = placesHere(kept, () => 'demo'); one.left('tides', 'plan', usual); await settle()
  const two = placesHere(kept, () => 'demo'); await settle()
  assert.deepEqual(two.was('tides', 'plan'), usual)
  assert.deepEqual([two.was('tides', 'crew'), two.was('other', 'plan'), port.blocks.read(), port.sidebar.read()], [undefined, undefined, '', ''])
  const good = port.away.read()
  for (const bad of ['{', '[]', 7, 'x'.repeat(600_000), JSON.stringify({ demo: { tides: { plan: 1 } } }), good.replace('"v":1', '"v":2')]) assert.equal(port.away.save(bad), false, String(bad).slice(0, 80))
  assert.equal(port.away.read(), good)
  // The Voyages arranged longest ago make room, and the newest is always there.
  const big = { v: 1, blocks: Array.from({ length: 32 }, (_, n) => ({ id: 'b' + n, kind: 'page', shows: { page: 'p'.repeat(200) }, column: 0, order: n, width: 12, height: 0 })) }
  let all = JSON.parse(good); for (let n = 0; n < 90; n++) all = model.awayWith(all, 'demo', 'v' + n, 'plan', big)
  assert.equal(model.awayFrom(JSON.stringify(all)), true)
  assert.deepEqual([!!all.demo.tides, !!all.demo.v0, !!all.demo.v89], [false, false, true])
  // Room is made for what the file itself takes, so what a hundred Voyages hid can still be saved.
  assert.equal(port.away.save(JSON.stringify(all)), true)
  all = {}; for (let n = 0; n < 200; n++) { all = model.awayWith(all, n % 2 ? 'demo' : 'other', 'v' + n, 'plan', toLayout(usual)); assert.equal(port.away.save(JSON.stringify(all)), true, String(n)) }
  assert.deepEqual([!!all.demo.v199, !!all.other.v198], [true, true])
  port.close()
  fs.writeFileSync(path.join(root, 'records', 'away'), '{')
  const after = desktop(root, model); assert.equal(after.away.read(), ''); after.close()
})

test('the sidebar is kept in a file of its own, and only as something it can draw', async t => {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'sidebar-')))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const model = await import('../../workspace/model/preferences.ts'), { usualRail, moved } = model
  const side = (more = {}) => JSON.stringify({ demo: { ...usualRail, ...more } }), good = side({ hidden: ['pages'], counts: { voyages: 3 }, pins: ['page:pg_1', 'voyage:tides'] })
  const open = fn => { const port = desktop(root, model); try { return fn(port) } finally { port.close() } }
  open(port => { assert.equal(port.sidebar.read(), ''); assert.equal(port.sidebar.save(good), true) })
  open(port => {
    for (const bad of ['{', '[]', 7, side({ more: 1 }), side({ hidden: ['pinned'] }), side({ hidden: ['Home page'] }), side({ counts: { pages: -1 } }), side({ pins: ['page:a', 'page:a'] }), side({ pins: ['role:first-mate'] }), side({ pins: Array.from({ length: 65 }, (_, i) => 'page:' + i) })])
      assert.equal(port.sidebar.save(bad), false, String(bad).slice(0, 120))
    assert.equal(port.sidebar.read(), good); assert.equal(port.blocks.read(), ''); assert.deepEqual([port.sidebar.unread(), port.blocks.unread()], [false, false])
  })
  // A section from a later version keeps its place, and one the file doesn't name goes to the end.
  const later = side({ order: ['pinned', 'reefs', 'pages', 'missions', 'voyages', 'other'], hidden: ['reefs'], counts: { reefs: 3 } })
  open(port => assert.equal(port.sidebar.save(later), true))
  open(port => assert.deepEqual(model.sidebars(port.sidebar.read()).demo, { order: ['pinned', 'reefs', 'pages', 'missions', 'voyages', 'other', 'crew'], hidden: ['reefs'], counts: { reefs: 3 }, pins: [] }))
  // Damaged, it says so until something is kept, and the damaged one is set aside whole.
  const file = path.join(root, 'records', 'sidebar'); fs.writeFileSync(file, '{')
  open(port => { assert.deepEqual([port.sidebar.read(), port.sidebar.unread(), port.blocks.unread()], ['', true, false]); assert.equal(port.sidebar.save(good), true); assert.equal(port.sidebar.unread(), false) })
  assert.deepEqual(fs.readdirSync(path.dirname(file)).filter(f => f.startsWith('sidebar-unread')).map(f => fs.readFileSync(path.join(path.dirname(file), f), 'utf8')), ['{'])
  const { order } = usualRail
  assert.deepEqual(moved(order, 'pages', 'missions', 'crew'), ['pinned', 'pages', 'missions', 'voyages', 'other', 'crew'])
  assert.deepEqual(moved(order, 'missions', undefined, 'crew'), ['pinned', 'voyages', 'other', 'crew', 'missions', 'pages'])
})
