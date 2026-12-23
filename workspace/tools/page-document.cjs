// Node 24. No browser, Engine, external packages, or data files.
const assert = require('node:assert/strict')
const { test } = require('node:test')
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
} = require('../model/page.ts')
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
