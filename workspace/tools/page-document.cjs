// Node 24. No browser, Engine, external packages, or data files.
const assert = require('node:assert/strict')
const { test } = require('node:test')
require('node:module').registerHooks({
  resolve(id, ctx, next) {
    return next(ctx.parentURL?.endsWith('.ts') && id.startsWith('.') ? id + '.ts' : id, ctx)
  },
})
const {
  newPage,
  editPage,
  insertBlock,
  moveBlock,
  removeBlock,
  changeBlock,
  renamePage,
  pageSave,
  pageConflict,
  pageLink,
  resolveLink,
  readBlock,
  numeral,
  ordinals,
  settleLists,
  settlePage,
} = require('../model/page.ts')
const { MARKS, readRich, readText, rich, stretches, writeText } = require('../model/page-text.ts')
const version = {
  ship: 'atlas',
  page: 'pg_1',
  revision: 5,
  title: 'First',
  paragraphs: [
    { id: 'para_a', text: '## Begin' },
    { id: 'para_b', text: '- [X] Done' },
  ],
}
const original = editPage(version)
const edited = changeBlock(original, 'para_a', 'heading', 'My edit')
const current = {
  ...version,
  title: 'Revised',
  revision: 6,
  paragraphs: [version.paragraphs[1], { id: 'para_a', text: 'Their edit' }],
}
const receipt = {
  id: 'rc_1',
  page: 'pg_1',
  revision: 6,
  conflict: { base: version, current, proposed: pageSave(edited).change },
}

test('creation and edit use PageSave, retaining literal prefixes and newlines', () => {
  const cases = [
    ['paragraph', '## Literal'],
    ['heading', 'Why'],
    ['quote', 'Line\nTwo'],
    ['to-do', 'Finish', true],
    ['to-do', 'Open'],
    ['paragraph', '- [X] literal'],
    ['paragraph', '\\slash'],
    ['paragraph', '> literal'],
    ['paragraph', ''],
    ['bullet', 'Milk'],
    ['bullet', ''],
    ['bullet', '[ ] literal'],
    ['bullet', '\\[x] literal'],
    ['bullet', '- nested mark'],
    ['paragraph', '- literal'],
    ['paragraph', '\\- literal'],
    ['to-do', '- Finish'],
    ['bullet', '[x]'],
  ]
  const doc = cases.reduce((d, args, i) => insertBlock(d, i, ...args), newPage('atlas', 'First'))
  const save = pageSave(doc)
  assert.equal(save.change.kind, 'create')
  assert.deepEqual(save.change.paragraphs.slice(1, 5), [
    '## Why',
    '> Line\nTwo',
    '- [x] Finish',
    '- [ ] Open',
  ])
  const v = { ...version, paragraphs: save.change.paragraphs.map((text, i) => ({ id: 'para_' + i, text })) }
  const reopened = editPage(v)
  assert.deepEqual(
    reopened.blocks.map((b) => [b.kind, b.text, b.done]),
    cases.map(([k, t, d = false]) => [k, t, d]),
  )
  assert.deepEqual(pageSave(reopened).change.paragraphs, v.paragraphs)
})

test('a list item is `- ` and its text, a to-do still wins, and untouched source is kept', () => {
  const doc = insertBlock(insertBlock(newPage('atlas', 'List'), 0, 'bullet', 'Milk'), 1, 'paragraph', '- not a list')
  assert.deepEqual(pageSave(doc).change.paragraphs, ['- Milk', '\\- not a list'])
  const source = ['- Milk', '- [ ] Eggs', '- [x] Tea', '- [X] Tea', '-Milk', '- [y] odd', '- \\server', '- \\[ ] box', '* star', '\\- kept', '\\-kept', '-  two']
  const read = editPage({ ...version, paragraphs: source.map((text, i) => ({ id: 'para_' + i, text })) })
  assert.deepEqual(read.blocks.map((b) => b.kind + ':' + b.text), ['bullet:Milk', 'to-do:Eggs', 'to-do:Tea', 'to-do:Tea', 'paragraph:-Milk',
    'bullet:[y] odd', 'bullet:\\server', 'bullet:[ ] box', 'paragraph:* star', 'paragraph:- kept', 'paragraph:\\-kept', 'bullet: two'])
  assert.deepEqual(pageSave(read).change.paragraphs.map((p) => p.text), source)
  // Every reader takes the text apart the same way.
  assert.deepEqual(source.map(readBlock).map((b) => b.text), read.blocks.map((b) => b.text))
})

test('numbers and levels: read as written, saved as they were, and settled after an edit', () => {
  const source = ['1. One', '\t- In', '  - [x] Two spaces', '\t\t3. Deep', '\\1. text', '\\\t- text', '2026. A year', '  indented', '\t'.repeat(12) + '- far']
  const read = editPage({ ...version, paragraphs: source.map((text, i) => ({ id: 'para_' + i, text })) })
  assert.deepEqual(read.blocks.map((b) => [b.kind, b.level, b.text].join()), ['number,0,One', 'bullet,1,In', 'to-do,1,Two spaces', 'number,2,Deep',
    'paragraph,0,1. text', 'paragraph,0,\t- text', 'paragraph,0,2026. A year', 'paragraph,0,  indented', 'bullet,8,far'])
  assert.deepEqual(pageSave(read).change.paragraphs.map((p) => p.text), source)
  const written = read.blocks.map((b) => changeBlock(read, b.key, b.kind, b.text).blocks.find((x) => x.key === b.key))
  assert.deepEqual(pageSave({ ...read, blocks: written }).change.paragraphs.map((p) => readBlock(p.text)).map((b) => [b.kind, b.level, b.number, b.done, b.text]),
    read.blocks.map((b) => [b.kind, b.level, b.number, b.done, b.text]))
  const list = (...rows) => editPage({ ...version, paragraphs: rows.map((text, i) => ({ id: 'para_' + i, text })) }), texts = (doc) => pageSave(doc).change.paragraphs.map((p) => p.text)
  assert.deepEqual(ordinals(list('3. a', '\t- b', '1. c', '- d', '1. e', 'f', '1. g').blocks), [3, undefined, 4, undefined, 1, undefined, 1])
  assert.deepEqual([1, 26, 27, 703].map((n) => numeral(n, 1)).concat([4, 9, 14].map((n) => numeral(n, 2)), numeral(12, 3)), ['a', 'z', 'aa', 'aaa', 'iv', 'ix', 'xiv', '12'])
  // What was under an item that went moves out with it, and a list that lost its first starts at 1.
  const tree = list('1. a', '\t1. b', '\t\t- c', '\t2. d', '2. e')
  assert.deepEqual(texts(settleLists(removeBlock(tree, 'para_0'), tree)), ['1. b', '\t- c', '2. d', '2. e'])
  const odd = list('- a', '\t\t\t- b', 'c')
  assert.equal(settleLists(changeBlock(odd, 'para_2', 'paragraph', 'd'), odd).blocks[1], odd.blocks[1])
})

test('styles: Markdown reads back as it was written, and no word is ever lost', () => {
  const seen = (source) => stretches(readRich(source)).map((x) => (x.kinds.length ? x.kinds.join('+') + (x.href ? '>' + x.href : '') + ':' : '') + x.text).join('|')
  for (const [source, want] of [['a **b** *c* ~~d~~ `e`', 'a |bold:b| |italic:c| |strike:d| |code:e'], ['***a* b**', 'bold+italic:a|bold: b'], ['[a **b**](https://x.y/z_(q)) c', 'link>https://x.y/z_(q):a |link+bold>https://x.y/z_(q):b| c'],
    ['2 * 3 * 4', '2 * 3 * 4'], ['5*3*2', '5*3*2'], ['a_b_c', 'a_b_c'], ['\\*a\\*', '*a*'], ['C:\\dir \\[x\\]', 'C:\\dir \\[x\\]'], ['[a](javascript:x)', '[a](javascript:x)'], ['``a`b``', 'code:a`b'], ['** a **', '** a **']]) assert.equal(seen(source), want, source)
  let r = 7
  const below = (n) => { r = (r + 0x6d2b79f5) | 0; let t = Math.imul(r ^ (r >>> 15), 1 | r); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return Math.floor((((t ^ (t >>> 14)) >>> 0) / 4294967296) * n) }
  const bits = ['a', '```', '---', '# ', 'b ', ' ', '*', '**', '~~', '`', '``', '[', ']', '(', '\\', '\n', '[a](https://x.y)', '- ', '1. ', '3', 'é']
  for (let i = 0; i < 20000; i++) {
    const text = Array.from({ length: 1 + below(9) }, () => bits[below(bits.length)]).join('')
    const marks = Array.from({ length: below(4) }, () => { const from = below(text.length), kind = MARKS[below(5)]; return { kind, from, to: from + 1 + below(text.length - from), ...(kind === 'link' ? { href: 'https://x.y/' + below(2) } : {}) } })
    const made = rich(text, marks), kind = ['paragraph', 'bullet', 'number', 'to-do', 'quote', 'heading', 'heading-1', 'heading-3'][below(8)], block = { ...made, kind, done: false, level: 0, number: 1 }
    assert.equal(made.text, text)
    assert.deepEqual(readText(writeText(block)), block)
  }
})

test('code, dividers and heading sizes read as they are stored', () => {
  const seen = (text) => { const { kind, text: words, info = '' } = readBlock(text); return [kind, info, words].join('|') }
  for (const [source, want] of [['# a', 'heading-1||a'], ['## a', 'heading||a'], ['### a', 'heading-3||a'], ['#### a', 'paragraph||#### a'], ['---', 'divider||'], ['--- a', 'paragraph||--- a'],
    ['```\n```', 'code||'], ['```js\n**a**\n\n\tb\n```', 'code|js|**a**\n\n\tb'], ['````\n```\na\n```\n````', 'code||```\na\n```'], ['```\na', 'paragraph||```\na'], ['```\na\n```\nb\n```', 'paragraph||\na\n\nb\n```'], ['\\---', 'paragraph||---'], ['\\# a', 'paragraph||# a']]) assert.equal(seen(source), want)
  let r = 5
  const below = (n) => (r = (r * 1103515245 + 12345) & 0x7fffffff) % n, bits = ['a', '`', '```', '````', '\n', '\t', ' ', '\\', '**', '---']
  for (let i = 0; i < 20000; i++) {
    const text = Array.from({ length: below(9) }, () => bits[(below(9999) >> 3) % bits.length]).join('')
    const code = { kind: 'code', text, marks: [], done: false, level: 0, number: 1, ...(i % 2 ? { info: 'js' } : {}) }
    if (text !== '') assert.deepEqual(readText(writeText(code)), code)
    const plain = { kind: 'paragraph', text, marks: [], done: false, level: 0, number: 1 }
    assert.deepEqual(readText(writeText(plain)), plain)
  }
  // Made into code, words lose their styles. A divider has none to lose.
  const page = editPage({ ...version, paragraphs: [{ id: 'para_a', text: '**a** b' }] })
  assert.equal(pageSave(changeBlock(page, 'para_a', 'code', page.blocks[0])).change.paragraphs[0].text, '```\na b\n```')
})

test('text brought back after a save asks for a new paragraph where its own is gone', () => {
  const ids = new Map([['para_a', 'para_a']])
  assert.deepEqual(settlePage(original, ids).blocks.map((b) => b.id), ['para_a', 'para_b'])
  assert.deepEqual(settlePage(original, ids, true).blocks.map((b) => b.id), ['para_a', null])
})

test('move and rename keep the base IDs, fresh blocks request new IDs', () => {
  const moved = moveBlock(renamePage(edited, 'Next'), 'para_b', 0)
  const extended = insertBlock(moved, 1, 'quote', 'Hello')
  assert.deepEqual(pageSave(extended), {
    ship: 'atlas',
    change: {
      kind: 'edit',
      page: 'pg_1',
      base: 5,
      title: 'Next',
      paragraphs: [
        { id: 'para_b', text: '- [X] Done' },
        { id: null, text: '> Hello' },
        { id: 'para_a', text: '## My edit' },
      ],
    },
  })
  assert.deepEqual(pageSave(removeBlock(extended, extended.blocks[1].key)), pageSave(moved))
  assert.equal(
    pageSave(changeBlock(moved, 'para_b', 'to-do', 'Pending', false)).change.paragraphs[0].text,
    '- [ ] Pending',
  )
  assert.deepEqual(pageSave(original).change.paragraphs, version.paragraphs)
})

test('links follow moved paragraphs across renames, reviewed revision stays pinned', () => {
  const live = pageLink(version, 'para_a')
  const pinned = pageLink(version, 'para_a', true)
  assert.equal(resolveLink(live, current).paragraph.text, 'Their edit')
  assert.equal(resolveLink(pageLink(version), current).version.title, 'Revised')
  assert.equal(resolveLink(pinned, current), undefined)
  assert.equal(resolveLink(pinned, version).paragraph.text, '## Begin')
  for (const change of [{ paragraphs: [version.paragraphs[1]] }, { ship: 'other' }, { page: 'pg_2' }])
    assert.equal(resolveLink(live, { ...current, ...change }), undefined)
  assert.throws(() => pageLink(version, 'draft:2'))
})

test('a conflict preserves all three texts and never rebases or discards a later edit', () => {
  const later = changeBlock(edited, 'para_a', 'paragraph', 'Still typing')
  const c = pageConflict(edited, receipt)
  assert.deepEqual(
    [c.base.blocks[0].text, c.current.blocks[1].text, c.mine.blocks[0].text, later.blocks[0].text],
    ['Begin', 'Their edit', 'My edit', 'Still typing'],
  )
  assert.equal(pageSave(c.mine).change.base, 5)
  assert.throws(() => pageConflict(later, receipt))
  for (const patch of [
    { revision: 4 },
    { page: 'other' },
    { conflict: undefined },
    { conflict: { ...receipt.conflict, current: { ...current, ship: 'other' } } },
    { conflict: { ...receipt.conflict, base: { ...version, paragraphs: [] } } },
  ])
    assert.throws(() => pageConflict(edited, { ...receipt, ...patch }))
})

test('invalid versions, foreign IDs, repeated IDs and malformed edits fail closed', () => {
  const first = version.paragraphs[0]
  for (const patch of [
    { revision: Number.MAX_SAFE_INTEGER + 1 },
    { revision: 0 },
    { paragraphs: [first, first] },
  ])
    assert.throws(() => editPage({ ...version, ...patch }))
  for (const patch of [
    { title: ' ' },
    { ship: 'other' },
    { blocks: [original.blocks[0], original.blocks[0]] },
    { blocks: [{ ...original.blocks[0], id: 'foreign' }] },
  ])
    assert.throws(() => pageSave({ ...edited, ...patch }))
  assert.throws(() => pageSave(changeBlock(edited, 'para_a', 'paragraph', 'bad\0text')))
  assert.throws(() => moveBlock(edited, 'missing', 0))
  assert.throws(() => insertBlock(edited, -1, 'quote'))
})
