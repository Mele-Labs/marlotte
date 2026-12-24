'use strict'
// Portable. Node only. What the owner picked in a Page to ask about, as the Page changes under it.
const test = require('node:test'), assert = require('node:assert/strict')
require('node:module').registerHooks({ resolve: (id, context, next) => next(context.parentURL?.endsWith('.ts') && id.startsWith('.') ? id + '.ts' : id, context) })
const { follow } = require('../../workspace/browser/passage.ts')

const page = blocks => ({ blocks: Object.entries(blocks).map(([key, text]) => ({ key, text })) })
// What he is asking about once the Page reads `now`: `from` and `to` are places in the first and the last block.
function left(old, keys, now, from, to) {
  const doc = page(now), c = follow({ keys, words: from !== undefined, start: from ?? 0, end: to ?? 0 }, page(old), doc)
  return doc.blocks.filter(b => c.keys.includes(b.key)).map(b => c.words ? b.text.slice(b.key === c.keys[0] ? c.start : 0, b.key === c.keys.at(-1) ? c.end : undefined) : b.text).join('|')
}

test('two changes at once never add words he didn’t pick', () => {
  const line = 'Call Ana, then Ben, then Cal', at = [5, 18] // “Ana, then Ben”
  assert.equal(left({ a: line }, ['a'], { a: 'Call Ann, then Ben, then Cat' }, ...at), 'An', 'one in it and one after it')
  assert.equal(left({ a: line }, ['a'], { a: 'Tell Ann, then Ben, then Cal' }, ...at), ', then Ben', 'one before it and one in it')
  assert.equal(left({ a: line }, ['a'], { a: 'Tell Ana, then Bob, then Cal' }, ...at), '', 'one before it and one at its end')
  assert.equal(left({ a: line }, ['a'], { a: 'Call Ana, and Ben, then Cal' }, ...at), 'Ana, and Ben', 'one in it')
  // A block he didn't pick is joined to his, and written in.
  const all = { a: 'Rope', b: 'Lamps', c: 'Oil' }
  assert.equal(left(all, ['a'], { a: 'RopeLamps!', c: 'Oil' }), 'Rope')
  assert.equal(left(all, ['b'], { a: 'Rope!Lamps', c: 'Oil' }), '')
  assert.equal(left(all, ['a', 'b'], { a: 'Rope', b: 'Lamps and Oil' }), 'Rope|Lamps')
  assert.equal(left(all, ['a', 'b'], { a: 'Rope!Lamps', c: 'Oil' }, 1, 2), '')
  // One change alone is followed as it was.
  assert.equal(left(all, ['a', 'b'], { a: 'RopeLamps', c: 'Oil' }, 1, 2), 'opeLa')
  assert.equal(left(all, ['a', 'b'], { a: 'Rope', c: 'Oil' }), 'Rope')
})

test('a block joined and written in at once never brings its words along', () => {
  let seed = 7
  const dice = n => (seed = (seed * 48271) % 2147483647) % n, word = letters => Array.from({ length: 1 + dice(6) }, () => letters[dice(letters.length)]).join('')
  // One edit: some of it cut, and something typed there.
  const edit = s => { const at = dice(s.length + 1), to = Math.min(s.length, at + dice(3)); return s.slice(0, at) + ['', '!', '!!'][dice(3)] + s.slice(to) }
  for (let i = 0; i < 100_000; i++) {
    const old = { o: word('xy'), a: word('ab'), b: word('cd'), c: word('ef') }, how = dice(4)
    const a = how === 1 ? old.a : edit(old.a), b = how === 0 ? old.b : edit(old.b)
    const now = { o: old.o, a: a + b, c: old.c }, whole = dice(2), from = dice(old.a.length), to = from + 1 + dice(old.a.length - from)
    const got = whole ? left(old, ['a'], now) : left(old, ['a'], now, from, to)
    assert.doesNotMatch(got, /[c-f]/, JSON.stringify({ old, now, whole, from, to, got }))
  }
  assert.equal(left({ a: 'Rope', b: 'Lamps' }, ['a'], { a: 'Rape' + 'Lamps' }), 'Rape')
})
