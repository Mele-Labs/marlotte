// node --test workspace/tools/page-join.cjs
const test = require('node:test'), assert = require('node:assert/strict')
require('node:module').registerHooks({
  resolve(id, ctx, next) {
    return next(ctx.parentURL?.endsWith('.ts') && id.startsWith('.') ? id + '.ts' : id, ctx)
  },
})
const { joinPage } = require('../model/page-join.ts'), page = require('../model/page.ts')
const version = (revision, title, ...parts) => ({ ship: 's', page: 'pg', revision, title, paragraphs: parts.map(([id, text]) => ({ id, text })) })
const opened = v => page.restorePage('s', v.title, v.paragraphs.map(p => ({ key: p.id, ...p })))
const texts = doc => page.pageParts(doc).map(p => p.text)
const base = version(1, 'Rota', ['a', 'Ana'], ['b', 'Ben'], ['c', 'Cal'], ['d', 'Dee'])
const edit = (doc, id, text) => page.changeBlock(doc, id, 'paragraph', text)
const join = (mine, theirs, from = base) => { const said = joinPage(from, mine, theirs); return said && { texts: texts(said.doc).join(), changed: said.changed.join(), title: said.doc.title } }
const seen = (list, changed = '', title = 'Rota') => ({ texts: list, changed, title })

test('edits of different blocks are joined', () => {
  assert.deepEqual(join(edit(opened(base), 'a', 'Ana!'), version(2, 'Rota', ['a', 'Ana'], ['b', 'Ben'], ['c', 'Cal?'], ['d', 'Dee'])), seen('Ana!,Ben,Cal?,Dee', 'c'))
  assert.deepEqual(join(page.renamePage(opened(base), 'Mine'), version(2, 'Rota', ['a', 'Ana'], ['b', 'Ben'], ['c', 'Cal'], ['d', 'Dee'], ['e', 'Eve'])), seen('Ana,Ben,Cal,Dee,Eve', 'e', 'Mine'))
})
test('edits of the same block, or of the title, are refused', () => {
  const theirs = version(2, 'Theirs', ['a', 'Ana?'], ['b', 'Ben'], ['c', 'Cal'], ['d', 'Dee'])
  assert.equal(join(edit(opened(base), 'a', 'Ana!'), theirs), undefined)
  assert.equal(join(page.renamePage(opened(base), 'Mine'), theirs), undefined)
  assert.deepEqual(join(edit(opened(base), 'a', 'Ana?'), theirs), seen('Ana?,Ben,Cal,Dee', '', 'Theirs'), 'unless both wrote the same')
})
test('a block taken out goes only if the other left it as it was', () => {
  const without = version(2, 'Rota', ['a', 'Ana'], ['c', 'Cal'], ['d', 'Dee'])
  assert.deepEqual(join(edit(opened(base), 'a', 'Ana!'), without), seen('Ana!,Cal,Dee'))
  assert.equal(join(edit(opened(base), 'b', 'Ben!'), without), undefined)
  assert.deepEqual(join(page.removeBlock(opened(base), 'c'), without), seen('Ana,Dee'))
  assert.equal(join(page.removeBlock(opened(base), 'b'), version(2, 'Rota', ['a', 'Ana'], ['b', 'Ben?'], ['c', 'Cal'], ['d', 'Dee'])), undefined)
})
test('a block one of them moved is moved, with what the other wrote in it', () => {
  const theirs = version(2, 'Rota', ['d', 'Dee'], ['a', 'Ana'], ['b', 'Ben'], ['c', 'Cal'])
  assert.deepEqual(join(edit(opened(base), 'd', 'Dee!'), theirs), seen('Dee!,Ana,Ben,Cal', 'd'))
  const mine = page.moveBlock(opened(base), 'a', 3)
  assert.deepEqual(join(mine, version(2, 'Rota', ['a', 'Ana?'], ['b', 'Ben'], ['c', 'Cal'], ['d', 'Dee'], ['e', 'Eve'])), seen('Ben,Cal,Dee,Eve,Ana?', 'e,a'))
  assert.equal(join(mine, theirs), undefined, 'but not if both moved some')
  assert.deepEqual(join(page.moveBlock(opened(base), 'd', 0), theirs), seen('Dee,Ana,Ben,Cal'), 'unless to the same places')
})
test('where both wrote in one place, a block he split stays whole', () => {
  const split = page.insertBlock(edit(opened(base), 'b', 'Be'), 2, 'paragraph', 'n')
  assert.deepEqual(join(split, version(2, 'Rota', ['a', 'Ana'], ['b', 'Ben'], ['x', 'New'], ['c', 'Cal'], ['d', 'Dee'])), seen('Ana,Be,n,New,Cal,Dee', 'x'))
})
test('the empty block of an empty Page is not his', () => {
  const none = version(1, 'Rota'), mine = page.insertBlock(opened(none), 0, 'paragraph')
  assert.deepEqual(join(mine, version(2, 'Rota', ['x', 'New']), none), seen('New', 'x'))
  assert.deepEqual(join(edit(mine, 'draft:1', 'Mine'), version(2, 'Rota', ['x', 'New']), none), seen('Mine,New', 'x'))
})
test('any two edits are joined whole or refused', () => {
  let seed = Number(process.env.JOIN_SEED ?? 1), joined = 0
  const n = most => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return Math.floor(seed / 65536) % most }
  let word = 0
  for (let round = 0; round < 20000; round++) {
    const from = version(1, 'T', ...Array.from({ length: n(7) }, (_, i) => ['p' + i, n(4) ? 'was' + i : '']))
    const act = doc => {
      const wrote = new Set()
      for (let k = n(5); k > 0; k--) {
        const len = doc.blocks.length, i = len && n(len), what = n(5)
        if (what === 0 || !len) { doc = page.insertBlock(doc, n(len + 1), 'paragraph', 'w' + ++word) }
        else if (what < 3) doc = page.changeBlock(doc, doc.blocks[i].key, 'paragraph', 'w' + ++word)
        else if (what === 3) doc = page.removeBlock(doc, doc.blocks[i].key)
        else doc = page.moveBlock(doc, doc.blocks[i].key, n(len))
      }
      for (const text of texts(doc)) if (text[0] === 'w' && !text.startsWith('was')) wrote.add(text)
      return { doc, wrote }
    }
    const mine = act(opened(from)), its = act(opened(from))
    const theirs = version(2, 'T', ...page.pageParts(its.doc).map((p, i) => [p.id ?? 'n' + round + '-' + i, p.text]))
    const said = joinPage(from, mine.doc, theirs)
    if (!said) continue
    joined++
    const got = texts(said.doc), where = JSON.stringify({ from: from.paragraphs, mine: texts(mine.doc), theirs: theirs.paragraphs, got })
    for (const text of [...mine.wrote, ...its.wrote]) assert.equal(got.filter(x => x === text).length, 1, text + ' ' + where)
    // What neither touched is there once, and what either took out is gone.
    const has = (all, id) => all.some(p => p.id === id)
    for (const p of from.paragraphs) {
      const mineHas = has(page.pageParts(mine.doc), p.id), itsHas = has(theirs.paragraphs, p.id)
      assert.equal(said.doc.blocks.filter(b => b.id === p.id).length, mineHas && itsHas ? 1 : 0, p.id + where)
    }
    // His blocks keep their names, and every name is used once.
    const keys = said.doc.blocks.map(b => b.key), ids = said.doc.blocks.flatMap(b => b.id ?? [])
    assert.equal(new Set(keys).size, keys.length, where)
    assert.equal(new Set(ids).size, ids.length, where)
    assert.ok(ids.every(id => has(theirs.paragraphs, id)), where)
    for (const b of said.doc.blocks) { const his = mine.doc.blocks.find(x => x.id !== null && x.id === b.id); if (his) assert.equal(b.key, his.key, where) }
    // Joining changes nothing more the second time.
    const again = joinPage(theirs, said.doc, { ...theirs, revision: 3 })
    assert.deepEqual(texts(again.doc), got, where)
    // With nothing of his own, he has theirs.
    assert.deepEqual(texts(joinPage(from, opened(from), theirs).doc), theirs.paragraphs.map(p => p.text), where)
  }
  assert.ok(joined > 4000, String(joined))
})
