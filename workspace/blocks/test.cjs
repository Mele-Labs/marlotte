// The rules of an arrangement and of keeping one: node --test workspace/blocks/test.cjs
const { test } = require('node:test'), assert = require('node:assert/strict')
require('node:module').registerHooks({ resolve: (id, c, next) => next(c.parentURL?.endsWith('.ts') && id.startsWith('.') ? id + '.ts' : id, c) })
const a = require('./arrangement.ts'), { keeper } = require('./keep.ts')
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

const port = (replies, sent = []) => ({ sent, list: async () => ({ state: 'ok', layouts: [{ number: 2, layout: { v: 1, blocks: [] } }, { voyage: 'v', number: 5, layout: null }] }), set: async c => (sent.push(c), replies.shift()(c)) })
const saved = number => () => ({ state: 'saved', saved: { voyage: 'v', number, layout: null } }), L = n => ({ v: 1, blocks: [n] })
const later = () => new Promise(r => setTimeout(r, 5))
test('changes made while one is being saved go as one, from the number the Engine gave', async () => {
  const p = port([saved(6), saved(7)]), told = [], k = keeper(p, 'v', s => told.push(s))
  await k.read(); k.save(L(1)); k.save(L(2)); k.save(L(3)); await later()
  assert.deepEqual(p.sent.map(s => [s.base, s.layout.blocks[0]]), [[5, 1], [6, 3]])
  assert.deepEqual(told, ['kept']); assert.ok(k.settled())
})
test('another window’s change is never written over, and his is offered again', async () => {
  const p = port([() => ({ state: 'conflict', saved: { voyage: 'v', number: 9, layout: L(8) } }), saved(10)]), told = [], k = keeper(p, 'v', s => told.push(s))
  await k.read(); k.save(L(1)); await later()
  assert.deepEqual(told, ['conflict']); assert.ok(!k.settled())
  k.save(L(2)); await later(); assert.equal(p.sent.length, 1, 'nothing goes until he answers')
  k.mine(); await later()
  assert.deepEqual([p.sent[1].base, p.sent[1].layout], [9, L(2)]); assert.equal(told.at(-1), 'kept')
})
test('taking the other arrangement sends nothing, and the next change starts from it', async () => {
  const p = port([() => ({ state: 'conflict', saved: { voyage: 'v', number: 9, layout: L(8) } }), saved(10)]), k = keeper(p, 'v', () => {})
  await k.read(); k.save(L(1)); await later()
  assert.deepEqual(k.others(), L(8)); assert.equal(p.sent.length, 1)
  k.save(L(3)); await later(); assert.equal(p.sent[1].base, 9)
})
test('closing waits for what is on its way, and says when something isn’t saved', async () => {
  const p = port([saved(6), saved(7), () => ({ state: 'unavailable' })]), k = keeper(p, 'v', () => {})
  await k.read(); k.save(L(1)); k.save(L(2))
  assert.equal(await k.close(), true); assert.equal(p.sent.length, 2)
  k.save(L(3)); assert.equal(await k.close(), false); assert.ok(!k.settled())
})
test('an Engine that isn’t answering leaves the change unsaved and says so', async () => {
  const p = port([() => { throw Error('gone') }, saved(6)]), told = [], k = keeper(p, 'v', s => told.push(s))
  await k.read(); k.save(L(1)); await later(); assert.deepEqual(told, ['unsaved'])
  k.mine(); await later(); assert.deepEqual(p.sent[1], { voyage: 'v', base: 5, layout: L(1) }); assert.equal(told.at(-1), 'kept')
})

// Replies held back, to come when and in what order a test says.
function gated() {
  const lists = [], sets = [], hold = to => x => new Promise(go => to.push({ x, go }))
  return { lists, sets, list: hold(lists), set: hold(sets) }
}
const row = (voyage, number, layout = null) => ({ ...(voyage ? { voyage } : {}), number, layout }), listed = (...layouts) => ({ state: 'ok', layouts })
test('a read that began before his change never replaces it, whichever answer comes first', async () => {
  const p = gated(), told = [], k = keeper(p, 'v', s => told.push(s))
  const first = k.read(); p.lists[0].go(listed(row('v', 5, L(0)))); assert.deepEqual((await first).own, { layout: L(0) })
  const late = k.read(), later1 = k.read(); k.save(L(1)); p.sets[0].go({ state: 'saved', saved: row('v', 6, L(1)) }); await later()
  p.lists[1].go(listed(row('v', 5, L(0)))); assert.equal((await late).own, undefined)
  k.save(L(2)); assert.equal(p.sets[1].x.base, 6, 'the next change starts from his own, so there is no false conflict')
  p.lists[2].go(listed(row('v', 5, L(0)))); assert.equal((await later1).own, undefined, 'nor while one is on its way')
  p.sets[1].go({ state: 'saved', saved: row('v', 7, L(2)) }); await later(); assert.deepEqual(told, ['kept', 'kept'])
})
test('a read asked while his change was on its way isn’t believed after it, and reads in the wrong order leave the newest', async () => {
  const p = gated(), k = keeper(p, 'v', () => {})
  k.save(L(1)); const during = k.read(); p.sets[0].go({ state: 'saved', saved: row('v', 1, L(1)) }); await later()
  p.lists[0].go(listed()); assert.equal((await during).own, undefined)
  const a1 = k.read(), a2 = k.read(); p.lists[2].go(listed(row('v', 9, L(9)))); assert.deepEqual((await a2).own, { layout: L(9) })
  p.lists[1].go(listed(row('v', 8, L(8)))); assert.equal((await a1).own, undefined); k.save(L(3)); assert.equal(p.sets[1].x.base, 9)
})
test('what couldn’t be shown yet isn’t taken as known', async () => {
  const p = gated(), k = keeper(p, 'v', () => {}); let ready = false
  const r = k.read(undefined, () => ready); p.lists[0].go(listed(row('v', 9, L(9)))); assert.equal(await r, undefined)
  k.save(L(1)); assert.equal(p.sets[0].x.base, 0, 'so his change meets the other as a conflict, never over it')
})
test('the Ship’s default is read by the same rule', async () => {
  const p = gated(), s = keeper(p, undefined, () => {}), k = keeper(p, 'v', () => {})
  const late = k.read(s); s.save(L(1)); assert.ok(!('voyage' in JSON.parse(JSON.stringify(p.sets[0].x)))); p.sets[0].go({ state: 'saved', saved: row('', 1, L(1)) }); await later()
  p.lists[0].go(listed(row('', 0))); const got = await late; assert.equal(got.ship, undefined); assert.deepEqual(got.own, { layout: null })
  s.save(L(2)); assert.equal(p.sets[1].x.base, 1)
})
test('an arrangement from a newer version is never written over', async () => {
  const p = gated(), k = keeper(p, 'v', () => {}), v2 = { v: 2, blocks: [] }
  const r = k.read(); p.lists[0].go(listed(row('v', 3, v2))); await r; assert.ok(k.newer())
  k.save(L(1)); k.mine(); await later(); assert.equal(p.sets.length, 0); assert.ok(k.settled())
  const again = k.read(); p.lists[1].go(listed(row('v', 4, { v: 1, blocks: [] }))); await again; assert.ok(!k.newer()); k.save(L(2)); assert.equal(p.sets[0].x.base, 4)
  p.sets[0].go({ state: 'conflict', saved: row('v', 5, v2) }); await later(); k.mine(); await later(); assert.equal(p.sets.length, 1)
  assert.deepEqual(k.others(), v2); k.save(L(3)); assert.equal(p.sets.length, 1)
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
