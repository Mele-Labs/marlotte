// The rules of an arrangement and of keeping one: node --test workspace/blocks/test.cjs
const { test } = require('node:test'), assert = require('node:assert/strict')
require('node:module').registerHooks({ resolve: (id, c, next) => next(c.parentURL?.endsWith('.ts') && id.startsWith('.') ? id + '.ts' : id, c) })
const a = require('./arrangement.ts'), { arranging } = require('./state.ts')
const wide = { talk: 5 }, least = kind => wide[kind] ?? 3
const b = (id, kind = 'x') => ({ id, kind, shows: {}, height: 0, place: 0 }), col = (width, ...blocks) => ({ width, blocks })
const start = [[col(0, b('n'), b('p'), b('u')), col(0, b('c'))]]
const ids = x => x.map(row => row.map(c => c.blocks.map(y => y.id).join('')).join('|')).join(' / ')
const sums = x => x.every(row => row.length === 1 || a.widths(row).reduce((s, w) => s + w, 0) === 12)

test('an arrangement comes back from the Engine as it went', () => {
  let x = a.put(start, { ...b('g', 'page'), shows: { page: 'pg_1', paragraphs: ['a', 'b'] }, height: 280 }, { in: 'row', row: 1 }, least)
  x = a.put(x, b('t', 'talk'), { in: 'side', row: 1, column: 1 }, least)
  const l = a.toLayout(x)
  assert.deepEqual(a.fromLayout(JSON.parse(JSON.stringify(l))), x)
  for (const y of l.blocks) for (const k of ['column', 'order', 'width', 'height']) assert.ok(Number.isInteger(y[k]) && y[k] >= 0 && y[k] <= 9999)
  assert.deepEqual(Object.keys(l.blocks[0]).sort(), ['column', 'height', 'id', 'kind', 'order', 'shows', 'width'])
})
test('every place a block can go keeps every block once and every row whole', () => {
  const x = a.put(start, b('t', 'talk'), { in: 'row', row: 1 }, least)
  for (const { id, kind } of a.all(x)) {
    const rest = a.remove(x, id), spots = []
    rest.forEach((row, r) => { spots.push({ in: 'row', row: r }); row.forEach((c, n) => { for (let i = 0; i <= c.blocks.length; i++) spots.push({ in: 'column', row: r, column: n, at: i }) }); if (a.roomBeside(row, kind, least)) spots.push({ in: 'side', row: r, column: 0 }, { in: 'side', row: r, column: row.length }) })
    spots.push({ in: 'row', row: rest.length })
    for (const s of spots) {
      const y = a.move(x, id, s, least)
      assert.deepEqual(a.all(y).map(z => z.id).sort(), ['c', 'n', 'p', 't', 'u'], JSON.stringify([id, s]))
      assert.ok(sums(y), JSON.stringify([id, s, y.map(a.widths)]))
      assert.deepEqual(a.home(y, id), s)
    }
  }
})
test('a block put back where it was changes nothing', () => {
  for (const { id } of a.all(start)) assert.equal(a.move(start, id, a.home(start, id), least), start)
})
test('the arrows go in reading order and stop at the ends', () => {
  const rest = a.remove(start, 'p'), go = (s, k) => a.step(rest, 'x', s, k, least, () => false)
  assert.deepEqual(go({ in: 'column', row: 0, column: 0, at: 1 }, 'right'), { in: 'column', row: 0, column: 1, at: 1 })
  assert.deepEqual(go({ in: 'column', row: 0, column: 1, at: 1 }, 'right'), { in: 'side', row: 0, column: 2 })
  assert.deepEqual(go({ in: 'side', row: 0, column: 2 }, 'right'), { in: 'side', row: 0, column: 2 })
  assert.deepEqual(go({ in: 'column', row: 0, column: 0, at: 2 }, 'down'), { in: 'row', row: 1 })
  assert.deepEqual(go({ in: 'row', row: 1 }, 'down'), { in: 'row', row: 1 })
  assert.deepEqual(a.step(rest, 'x', { in: 'column', row: 0, column: 0, at: 0 }, 'down', least, id => id === 'n'), { in: 'column', row: 0, column: 0, at: 2 })
})
test('the arrows reach every place the pointer can', () => {
  const x = a.put(start, b('t', 'talk'), { in: 'row', row: 1 }, least), rest = a.remove(x, 'p'), key = s => JSON.stringify(s)
  const want = rest.flatMap((row, r) => [{ in: 'row', row: r }, { in: 'side', row: r, column: 0 }, { in: 'side', row: r, column: row.length }, ...row.flatMap((c, n) => Array.from({ length: c.blocks.length + 1 }, (_, at) => ({ in: 'column', row: r, column: n, at })))]).concat({ in: 'row', row: rest.length })
  const got = new Set([key(a.home(x, 'p'))]), todo = [a.home(x, 'p')]
  while (todo.length) { const s = todo.pop(); for (const k of ['up', 'down', 'left', 'right']) { const n = a.step(rest, 'x', s, k, least, () => false); if (!got.has(key(n))) { got.add(key(n)); todo.push(n) } } }
  assert.deepEqual([...got].sort(), want.map(key).sort())
})
test('a column goes no narrower than its blocks need, and the last block of one closes it', () => {
  const x = a.put(start, b('t', 'talk'), { in: 'column', row: 0, column: 1, at: 1 }, least)
  assert.deepEqual(a.widths(x[0]), [7, 5])
  assert.equal(a.widen(x, 0, 0, 12, least), x)
  assert.deepEqual(a.widths(a.widen(x, 0, 0, 1, least)[0]), [3, 9])
  assert.equal(ids(a.remove(start, 'c')), 'npu')
  assert.ok(!a.roomBeside([col(4, b('1')), col(4, b('2')), col(4, b('3'))], 'x', least))
})
test('a row with no room to give takes nothing wider, by either way in, and never sticks', () => {
  const wide = { a: 5, b: 4, t: 5 }, need = k => wide[k] ?? 3, row = [col(5, b('1', 'a')), col(4, b('2', 'b')), col(3, b('3'))], x = [row, [col(0, b('t', 't'))]], rest = a.remove(x, 't')
  assert.deepEqual([0, 1, 2].map(n => a.roomIn(row, n, 't', need)), [true, false, false])
  assert.deepEqual(a.step(rest, 't', { in: 'column', row: 0, column: 0, at: 1 }, 'right', need, () => false), { in: 'column', row: 0, column: 0, at: 1 })
  assert.deepEqual(a.widths(a.put(rest, b('t', 't'), { in: 'column', row: 0, column: 2, at: 1 }, need)[0]), [5, 4, 3], 'and one written elsewhere is left as it is')
  assert.deepEqual(a.settled([[col(4, b('1', 'a')), col(4, b('2')), col(4, b('3'))]], need, () => 80).map(a.widths), [[5, 3, 4]])
  const full = [[col(4, b('1', 'b')), col(4, b('2', 'b')), col(4, b('3', 'b'))]]
  assert.deepEqual(a.step(full, 't', { in: 'row', row: 1 }, 'up', need, () => false), { in: 'row', row: 0 }); assert.deepEqual(a.step(full, 't', { in: 'row', row: 0 }, 'down', need, () => false), { in: 'row', row: 1 })
})
test('with room for one column the default reads as it does today', () => {
  assert.equal(ids(a.stacked(start)), 'ncpu')
})

test('an order given in one column is kept beside the wide page, and changes nothing there', () => {
  const x = a.reorder(start, ['p', 'c', 'n', 'u'])
  assert.equal(ids(a.stacked(x)), 'pcnu'); assert.equal(ids(x), ids(start))
  const back = a.fromLayout(JSON.parse(JSON.stringify(a.toLayout(x)))); assert.deepEqual(back, x)
  assert.ok(a.toLayout(x).blocks.every(y => y.order <= 9999))
  assert.deepEqual(a.reorder(x, ['n', 'c', 'p', 'u']), start, 'the usual order is no order of his')
  // A block moved on the wide page follows what now stands above it. The rest stay where he put them.
  assert.equal(ids(a.stacked(a.move(x, 'u', { in: 'column', row: 0, column: 1, at: 1 }, least))), 'pucn')
  assert.equal(ids(a.stacked(a.remove(x, 'c'))), 'pnu')
  assert.deepEqual(a.stacked([]), [])
})

// Replies held back, to come when and in what order a test says. Every order at once is orders-test.cjs.
const row = (voyage, number, layout = null) => ({ ...(voyage ? { voyage } : {}), number, layout }), listed = (...layouts) => ({ state: 'ok', layouts }), later = () => new Promise(r => setTimeout(r, 1))
const tall = (x, id, height) => a.tall(x, id, height), L = x => a.toLayout(x), height = (of, id) => a.find(of.now(), id)?.height
async function opened(...layouts) {
  const lists = [], sets = [], told = [], hold = to => x => new Promise(go => to.push({ x, go: async y => { go(y); await later() } }))
  const of = arranging({ list: hold(lists), set: hold(sets) }, { usual: start, least, shortest: () => 80, stays: ['must'] }, what => told.push(what ?? of.standing()))
  of.open('v'); await lists[0].go(listed(...layouts))
  return { of, lists, sets, told, saves: (n, number) => sets[n].go({ state: 'saved', saved: row('v', number) }), reads: async (...to) => { void of.look(); await lists.at(-1).go(listed(...to)) } }
}
test('changes made while one is being saved go as one, from the number the Engine gave', async () => {
  const { of, sets, saves } = await opened(row('v', 5, L(start)))
  for (const h of [100, 200, 300]) of.change(tall(of.now(), 'p', h))
  assert.equal(sets.length, 1); await saves(0, 6)
  assert.deepEqual(sets.map(s => [s.x.voyage, s.x.base, s.x.layout.blocks.find(y => y.id === 'p').height]), [['v', 5, 100], ['v', 6, 300]])
  const closed = of.close(); await saves(1, 7); assert.ok(await closed); assert.ok(of.settled())
})
test('two versions wait for his answer: his goes over the one he was told of, or theirs is shown', async () => {
  for (const mine of [true, false]) {
    const { of, sets } = await opened(row('v', 5, L(start))), theirs = L(tall(of.now(), 'c', 400))
    of.change(tall(of.now(), 'p', 100)); await sets[0].go({ state: 'conflict', saved: row('v', 9, theirs) })
    assert.equal(of.standing(), 'conflict'); of.change(tall(of.now(), 'p', 200)); assert.equal(sets.length, 1, 'nothing goes until he answers')
    of[mine ? 'mine' : 'others']('voyage'); assert.equal(of.standing(), 'kept')
    if (mine) assert.deepEqual([sets[1].x.base, sets[1].x.layout.blocks.find(y => y.id === 'p').height], [9, 200])
    else { assert.equal(sets.length, 1); assert.deepEqual([height(of, 'p'), height(of, 'c')], [0, 400]); of.undo(); assert.deepEqual([height(of, 'p'), height(of, 'c')], [200, 0], 'and choosing theirs can be taken back'); assert.equal(sets[1].x.base, 9) }
  }
})
test('an Engine that isn’t answering leaves the change unsaved, and closing says so', async () => {
  const { of, sets, saves } = await opened()
  of.change(tall(of.now(), 'p', 100)); await sets[0].go({ state: 'unavailable' })
  assert.equal(of.standing(), 'unsaved'); assert.equal(await of.close(), false); of.mine('voyage'); assert.equal(sets[1].x.base, 0); await saves(1, 1); assert.equal(await of.close(), true)
})
test('what the Engine wasn’t there for goes again when it answers, and is never taken for another’s', async () => {
  const { of, lists, sets, saves } = await opened()
  of.change(tall(of.now(), 'p', 100)); await sets[0].go({ state: 'unavailable' }); assert.ok(of.waits())
  void of.look(); await lists.at(-1).go({ state: 'unavailable' }); assert.equal(sets.length, 1, 'not while it still isn’t answering')
  // The first did arrive, and only its answer was lost.
  void of.look(); await lists.at(-1).go(listed(row('v', 1, sets[0].x.layout))); assert.deepEqual([sets.length, sets[1].x.base], [2, 0])
  await sets[1].go({ state: 'conflict', saved: row('v', 1, sets[0].x.layout) }); assert.deepEqual([of.standing(), of.waits(), of.settled()], ['kept', false, true])
  of.change(tall(of.now(), 'p', 200)); assert.equal(sets[2].x.base, 1); await saves(2, 2)
  of.change(tall(of.now(), 'p', 300)); await sets[3].go({ state: 'refused' }); void of.look(); assert.equal(sets.length, 4, 'one it refused waits for him')
})
test('Undo takes back his own change and leaves what someone else did since', async () => {
  const { of, sets, saves, reads } = await opened(row('v', 5, L(start)))
  of.change(tall(of.now(), 'p', 100)); await saves(0, 6)
  await reads(row('v', 7, L(tall(of.now(), 'c', 400))))
  assert.deepEqual(of.undo(), { state: 'done' }); assert.deepEqual([height(of, 'p'), height(of, 'c')], [0, 400]); assert.equal(sets[1].x.base, 7)
  assert.deepEqual(of.redo(), { state: 'done' }); assert.deepEqual([height(of, 'p'), height(of, 'c')], [100, 400])
})
test('and says so when it was the same block, and saves nothing', async () => {
  for (const after of [x => tall(x, 'p', 400), x => a.remove(x, 'p')]) {
    const { of, sets, saves, reads } = await opened(row('v', 5, L(start)))
    of.change(tall(of.now(), 'p', 100)); await saves(0, 6); await reads(row('v', 7, L(after(of.now()))))
    const now = of.now(), said = of.undo(); assert.equal(said.state, 'theirs'); assert.ok(said.ids.includes('p')); assert.equal(of.now(), now); assert.equal(sets.length, 1)
  }
})
test('the Ship’s default is taken back only while it is still his', async () => {
  for (const someone of [false, true]) {
    const { of, sets, saves, reads } = await opened(), before = of.start()
    of.change(tall(of.now(), 'p', 100)); await saves(0, 1); assert.ok(of.makeDefault(of.now())); assert.ok(!sets[1].x.voyage)
    assert.deepEqual(of.start(), before, 'not until the Engine has it'); await sets[1].go({ state: 'saved', saved: row('', 1) }); assert.equal(a.find(of.start(), 'p').height, 100)
    if (someone) await reads(row('', 2, L(tall(start, 'c', 400))), row('v', 1, L(of.now())))
    assert.equal(of.undoDefault(), !someone); assert.equal(sets.length, someone ? 2 : 3)
  }
})
test('what he must always see is there, and only taking one away is kept while that makes one too many', async () => {
  const full = { v: 1, blocks: Array.from({ length: 32 }, (_, i) => ({ id: 'z' + i, kind: 'x', shows: {}, column: i * 10, order: 0, width: 0, height: 0 })) }
  const { of, sets } = await opened(row('v', 5, full))
  assert.equal(a.all(of.now()).length, 33); assert.equal(of.change(tall(of.now(), 'z1', 100)), false); assert.equal(sets.length, 0); assert.equal(of.makeDefault(of.now()), false)
  assert.ok(of.change(a.remove(of.now(), 'z1'))); assert.equal(sets[0].x.layout.blocks.length, 32); assert.ok(sets[0].x.layout.blocks.some(y => y.kind === 'must'))
})
test('an arrangement from a newer version is never written over', async () => {
  const v2 = { v: 2, blocks: [] }, { of, sets, reads } = await opened(row('v', 3, v2))
  assert.ok(of.newer() && !of.can()); of.change(tall(of.now(), 'p', 100)); assert.equal(sets.length, 0)
  await reads(row('v', 4, L(start))); assert.ok(of.can()); of.change(tall(of.now(), 'p', 100)); await sets[0].go({ state: 'conflict', saved: row('v', 5, v2) })
  of.mine('voyage'); assert.equal(sets.length, 1); assert.ok(of.newer()); of.others('voyage'); assert.ok(!of.can())
})
test('while he moves something, nothing moves under him', async () => {
  const { of, lists, reads } = await opened(row('v', 5, L(start))), now = of.now()
  void of.look(); of.hold(); await lists[1].go(listed(row('v', 6, L(tall(start, 'c', 400))))); assert.equal(of.now(), now)
  of.release(); await lists[2].go(listed(row('v', 6, L(tall(start, 'c', 400))))); assert.equal(height(of, 'c'), 400)
})
const saved = (number, voyage) => ({ state: 'saved', saved: row(voyage, number) })
const full = a.put(start, b('m', 'must'), { in: 'row', row: 1 }, least)
test('his arrangement that comes to match the default stays his, whatever the default becomes', async () => {
  const { of, sets, saves, reads } = await opened(row('', 1, L(full)), row('v', 5, L(full)))
  of.change(tall(of.now(), 'p', 100)); await saves(0, 6); of.makeDefault(of.now()); await sets[1].go(saved(2))
  of.change(tall(of.now(), 'p', 200)); await saves(2, 7); assert.deepEqual(of.undo(), { state: 'done' })
  assert.deepEqual(of.now(), of.start()); assert.ok(of.own()); assert.deepEqual(sets[3].x.layout, L(of.now())); await saves(3, 8)
  const his = of.now(); await reads(row('', 3, L(tall(full, 'c', 400))), row('v', 8, L(his)))
  assert.deepEqual(of.now(), his); assert.equal(a.find(of.start(), 'c').height, 400); assert.deepEqual(of.redo(), { state: 'done' }); assert.deepEqual([height(of, 'p'), height(of, 'c')], [200, 0])
})
test('only choosing the default follows it, even when they are alike, and Undo gives his own back whole', async () => {
  const { of, sets, saves, reads } = await opened(row('', 1, L(full)), row('v', 5, L(full)))
  assert.ok(of.own()); of.toDefault(); assert.ok(!of.own()); assert.equal(sets[0].x.layout, null); await saves(0, 6)
  await reads(row('', 2, L(tall(full, 'c', 400))), row('v', 6)); assert.equal(height(of, 'c'), 400, 'it follows')
  assert.deepEqual(of.undo(), { state: 'done' }); assert.ok(of.own()); assert.deepEqual(of.now(), full); await saves(1, 7)
  assert.deepEqual(of.redo(), { state: 'done' }); assert.ok(!of.own()); assert.equal(height(of, 'c'), 400); assert.equal(sets[2].x.layout, null)
})
test('Undo in a Voyage that followed the default follows it again, whatever it is now', async () => {
  const { of, sets, saves, reads } = await opened(row('', 1, L(full)))
  of.change(tall(of.now(), 'p', 100)); await saves(0, 1); await reads(row('', 2, L(tall(full, 'c', 400))), row('v', 1, L(of.now())))
  assert.deepEqual(of.undo(), { state: 'done' }); assert.ok(!of.own()); assert.equal(sets[1].x.layout, null); assert.deepEqual([height(of, 'p'), height(of, 'c')], [0, 400]); await saves(1, 2)
  await reads(row('', 3, L(tall(full, 'c', 500))), row('v', 2)); assert.equal(height(of, 'c'), 500, 'it follows')
  assert.deepEqual(of.redo(), { state: 'done' }); assert.ok(of.own()); assert.deepEqual([height(of, 'p'), height(of, 'c')], [100, 0])
})
test('Undo in a Voyage with its own arrangement gives that back, even when it is like the default', async () => {
  const { of, sets, saves, reads } = await opened(row('', 1, L(full)), row('v', 5, L(full)))
  of.change(tall(of.now(), 'p', 100)); await saves(0, 6); assert.deepEqual(of.undo(), { state: 'done' })
  assert.ok(of.own()); assert.deepEqual(sets[1].x.layout, L(full)); await saves(1, 7)
  await reads(row('', 2, L(tall(full, 'c', 400))), row('v', 7, L(full))); assert.deepEqual(of.now(), full)
})
test('Undo in a Voyage that followed the default leaves what someone else arranged there since', async () => {
  const { of, saves, reads } = await opened(row('', 1, L(full)))
  of.change(tall(of.now(), 'p', 100)); await saves(0, 1); await reads(row('', 1, L(full)), row('v', 2, L(tall(of.now(), 'c', 400))))
  assert.deepEqual(of.undo(), { state: 'done' }); assert.ok(of.own()); assert.deepEqual([height(of, 'p'), height(of, 'c')], [0, 400])
})
test('choosing the default is not taken back over a block someone else added to it and then arranged here', async () => {
  const { of, saves, reads } = await opened(row('', 1, L(full)), row('v', 5, L(a.put(full, b('b1', 'talk'), { in: 'row', row: 2 }, least))))
  of.toDefault(); await saves(0, 6); const theirs = a.put(full, b('b1', 'page'), { in: 'row', row: 0 }, least)
  await reads(row('', 2, L(theirs)), row('v', 6)); await reads(row('', 2, L(theirs)), row('v', 7, L(tall(theirs, 'c', 400))))
  assert.equal(of.undo().state, 'theirs'); assert.equal(a.find(of.now(), 'b1').kind, 'page')
})
test('what someone else did before a change of his is not in the way of doing that change again', async () => {
  const { of, saves, reads } = await opened(row('', 1, L(full)), row('v', 5, L(tall(full, 'p', 80))))
  of.toDefault(); await saves(0, 6); const first = tall(full, 'c', 400)
  await reads(row('', 2, L(first)), row('v', 6)); of.change(tall(of.now(), 'c', 480)); await saves(1, 7)
  await reads(row('', 2, L(first)), row('v', 8, L(tall(of.now(), 'n', 200)))); assert.equal(of.undo().state, 'done'); await saves(2, 9)
  await reads(row('', 2, L(first)), row('v', 10, L(tall(of.now(), 'n', 240)))); assert.equal(of.redo().state, 'done'); assert.deepEqual([height(of, 'c'), height(of, 'n')], [480, 240])
})
test('a default that changed while he had left it is not undone by taking back what came before', async () => {
  const { of, saves, reads } = await opened(row('', 1, L(full)), row('v', 5, L(a.put(full, b('b1', 'talk'), { in: 'row', row: 2 }, least))))
  of.toDefault(); await saves(0, 6); of.change(tall(of.now(), 'p', 100)); await saves(1, 7)
  const theirs = a.put(full, b('b1', 'page'), { in: 'row', row: 0 }, least); await reads(row('', 2, L(theirs)), row('v', 7, L(tall(full, 'p', 100))))
  assert.equal(of.undo().state, 'done'); await saves(2, 8); assert.deepEqual(of.now(), of.start())
  await reads(row('', 2, L(theirs)), row('v', 9, L(tall(theirs, 'c', 400))))
  assert.equal(of.undo().state, 'theirs'); assert.equal(a.find(of.now(), 'b1').kind, 'page')
})
test('Undo and doing it again leave a Voyage following when someone else has already put it back on the default', async () => {
  const { of, saves, reads } = await opened(row('', 1, L(full)))
  of.change(tall(of.now(), 'p', 100)); await saves(0, 1); const theirs = tall(full, 'c', 400)
  await reads(row('', 2, L(theirs)), row('v', 2)); assert.ok(!of.own())
  assert.deepEqual(of.undo(), { state: 'done' }); assert.ok(!of.own()); assert.deepEqual(of.redo(), { state: 'done' }); assert.ok(!of.own()); assert.equal(height(of, 'c'), 400)
})
test('what he gave up for the default comes back after he has made another the default, whatever changed in it elsewhere', async () => {
  const his = tall(full, 'c', 480), { of, saves, reads, sets } = await opened(row('', 1, L(full)), row('v', 5, L(his)))
  of.toDefault(); await saves(0, 6); await reads(row('', 2, L(tall(full, 'c', 400))), row('v', 6))
  of.change(tall(of.now(), 'p', 100)); await saves(1, 7); of.makeDefault(of.now()); await sets[2].go(saved(3))
  assert.deepEqual(of.undo(), { state: 'done' }); assert.deepEqual([height(of, 'p'), height(of, 'c')], [0, 400])
  assert.deepEqual(of.undo(), { state: 'done' }); assert.ok(of.own()); assert.deepEqual(of.now(), his)
})
test('a height that is only the most it takes is kept as that, and Undo gives it back', () => {
  const now = [[col(7, { ...b('p', 'plan'), height: 300, most: true }, b('n'))]], kept = a.toLayout(now); assert.deepEqual(kept.blocks.map(x => [x.width, x.height]), [[107, 300], [7, 0]]); assert.deepEqual(a.fromLayout(kept), now)
  const set = a.tall(now, 'p', 300); assert.ok(!('most' in a.find(set, 'p'))); assert.deepEqual([...a.changes(now, set)], ['p height'])
  const back = a.reverse(a.showing(set, 'n', { x: '1' }), now, set, least); assert.equal(a.find(back, 'p').most, true); assert.deepEqual(a.find(back, 'n').shows, { x: '1' })
})
test('an Undo that would hold more than the Engine keeps says that, and blames nobody', async () => {
  const many = { v: 1, blocks: Array.from({ length: 32 }, (_, i) => ({ id: 'z' + i, kind: 'page', shows: {}, column: i * 10, order: 0, width: 0, height: 0 })) }
  const { of, sets, saves } = await opened(row('', 1, L(full)), row('v', 5, many)); assert.equal(a.all(of.now()).length, 33)
  of.toDefault(); await saves(0, 6); assert.deepEqual(of.undo(), { state: 'full' }); assert.ok(!of.own()); assert.equal(sets.length, 1)
})
test('Undo of what he has since made the default gives back what was there, not the new default', async () => {
  const { of, saves, sets } = await opened(row('', 1, L(full)))
  of.change(tall(of.now(), 'p', 100)); await saves(0, 1); of.makeDefault(of.now()); await sets[1].go(saved(2))
  assert.deepEqual(of.undo(), { state: 'done' }); assert.ok(of.own()); assert.equal(height(of, 'p'), 0)
})
test('a Ship’s default like Marlotte’s own is still the Ship’s, and undoing the first leaves none', async () => {
  const { of, sets } = await opened(row('v', 5, L(tall(start, 'p', 100))))
  of.change(start); await sets[0].go(saved(6, 'v')); of.makeDefault(of.now()); assert.deepEqual(sets[1].x.layout, L(start)); await sets[1].go(saved(1))
  assert.ok(of.undoDefault()); assert.equal(sets[2].x.layout, null)
})
test('a new default that is confirmed while he holds a block waits until he puts it down', async () => {
  const { of, sets, saves } = await opened()
  of.change(tall(of.now(), 'p', 100)); await saves(0, 1); of.makeDefault(of.now()); of.toDefault(); of.hold(); const held = of.now()
  await saves(2, 2); await sets[1].go(saved(1)); assert.equal(height(of, 'p'), 0); assert.equal(of.now(), held)
  assert.equal(of.undo(), undefined, 'nor is anything undone'); of.release(); assert.equal(height(of, 'p'), 100)
})
test('no block is read smaller than it can be made, whoever wrote it', () => {
  const need = k => ({ a: 5 })[k] ?? 3, short = k => ({ a: 120 })[k] ?? 80, at1 = (id, kind, column, width, height) => ({ id, kind, shows: {}, column, order: 0, width, height }), read = (...blocks) => a.settled(a.fromLayout({ v: 1, blocks }), need, short)
  const one = read(at1('1', 'a', 0, 1, 1), at1('2', 'x', 1, 11, 79), at1('3', 'x', 10, 1, 0))
  assert.deepEqual(one.map(a.widths), [[5, 7], [3]]); assert.deepEqual(a.all(one).map(x => x.height), [120, 80, 0])
  for (const x of [read(...[0, 1, 2].map(n => at1('b' + n, 'a', n, 1, 1))), read(...[0, 1, 2, 3, 4].map(n => at1('b' + n, 'x', n, 2, 9999))), read(at1('1', 'a', 0, 9999, 1), at1('2', 'a', 1, 0, 1)), read(at1('1', 'a', 0, 9999, 1))]) {
    assert.ok(sums(x), JSON.stringify(x.map(a.widths)))
    for (const r of x) { assert.ok(r.length <= 3); r.forEach((c, i) => assert.ok(a.widths(r)[i] >= Math.max(...c.blocks.map(y => need(y.kind))) && a.widths(r)[i] <= 12)) }
  }
})
