// Which paragraphs a Page's block shows: node --test workspace/blocks/page/test.cjs
const { test } = require('node:test'), assert = require('node:assert/strict')
require('node:module').registerHooks({ resolve: (id, c, next) => next(c.parentURL?.endsWith('.ts') && id.startsWith('.') ? id + '.ts' : id, c) })
const { shown } = require('./block.ts'), { ends } = require('./choose.ts')
const page = (...ids) => ({ paragraphs: ids.map(id => ({ id, text: id })) }), got = (v, ids) => shown(v, ids).map(p => p.id).join('')

test('it shows its part, and what is written into the middle of it', () => {
  assert.equal(got(page('a', 'b', 'c', 'd'), ['b', 'c']), 'bc')
  assert.equal(got(page('a', 'b', 'new', 'c', 'd'), ['b', 'c']), 'bnewc')
})
test('it keeps what is left when an end is taken out, and nothing when all of it is', () => {
  assert.equal(got(page('a', 'c', 'd'), ['b', 'c', 'd']), 'cd')
  assert.equal(got(page('a'), ['b', 'c']), '')
})
test('the whole Page is all of it, whatever is written later', () => {
  assert.equal(got(page('a', 'b', 'new'), []), 'abnew')
})
test('a long part is held by its ends and still shows whole', () => {
  const ids = Array.from({ length: 200 }, (_, i) => 'p' + i), kept = ends(ids)
  assert.equal(kept.length, 16)
  assert.equal(shown(page(...ids), kept).length, 200)
})
