// Node 24. From the repository root, offline, disposable store only.
// RUSTFLAGS='--cfg crew_messaging' scripts/heavy cargo test --locked --offline -j 2 -p marlotte-engine --lib engine::pages::tests::editor::roundtrip -- --ignored --exact --nocapture
// This fixture exchanges a single call at a time with the Rust test over inherited pipes.
const assert = require('node:assert/strict')
const { createInterface } = require('node:readline')
require('node:module').registerHooks({
  resolve(id, ctx, next) {
    return next(ctx.parentURL?.endsWith('.ts') && id.startsWith('.') ? id + '.ts' : id, ctx)
  },
})
const {
  newPage,
  insertBlock,
  renamePage,
  changeBlock,
  loadPage,
  savePage,
  pageSave,
} = require('../application/page-editor.ts')
const { moveBlock, pageLink, resolveLink } = require('../model/page.ts')
const lines = createInterface({ input: process.stdin })
const stream = lines[Symbol.asyncIterator]()
async function ask(line) {
  process.stdout.write(line + '\n')
  const { done, value } = await stream.next()
  assert(!done)
  return JSON.parse(value)
}
const ship = 'ship'
const receipts = new Map()
async function request(action, body, key = '') {
  const reply = await ask(JSON.stringify([action, body, key]))
  assert.equal(reply.receipt.op, action === 'save' ? 'pages.save' : 'pages.read')
  assert.equal(reply.receipt.v, 1)
  if (action === 'reader') {
    assert.equal(reply.ok, false)
    assert.equal(reply.error.code, 'not_found')
    assert.equal(reply.result, undefined)
    return
  }
  assert.equal(reply.ok, true, JSON.stringify(reply.error))
  if (action === 'save') {
    assert.ok(reply.receipt.id)
    assert.equal(reply.receipt.id, reply.result.id)
    if (receipts.has(key)) assert.deepEqual(reply.result, receipts.get(key))
    else receipts.set(key, reply.result)
  }
  return reply.result
}
const adapter = {
  ship,
  read: (input) => request('read', input),
  save: (input, key) => request('save', input, key),
}
async function commit(page, key) {
  await savePage(page, adapter, key, () => {})
  assert.equal(page.pending, undefined, page.outcome)
  assert(receipts.has(key))
}
async function run() {
  const a = insertBlock(newPage(ship, 'Plan'), 0, 'heading', 'Start')
  const doc = insertBlock(a, 1, 'to-do', 'Review', true)
  const draft = { id: 'temporary', doc, source: '' }
  await commit(draft, 'create')
  const first = draft.doc.base
  assert.equal(first.revision, 1)
  assert.equal(first.page, draft.id)
  const page = first.page
  const [heading, task] = first.paragraphs
  assert.notEqual(heading.id, task.id)
  const link = pageLink(first, heading.id)
  const pinned = pageLink(first, heading.id, true)
  await request('reader', { ship, page, revision: 1 })
  assert.equal(await ask('restart'), true)
  await adapter.save(pageSave(doc), 'create')
  const alice = await loadPage(adapter, ship, page)
  const bob = await loadPage(adapter, ship, page)
  assert.deepEqual(alice.doc.base, first)
  assert.deepEqual(bob.doc.base, first)
  alice.doc = renamePage(
    moveBlock(changeBlock(alice.doc, heading.id, 'heading', 'Edited'), heading.id, 1),
    'Moved',
  )
  bob.doc = changeBlock(bob.doc, heading.id, 'quote', 'Other change')
  await commit(alice, 'first-edit')
  const second = alice.doc.base
  assert.equal(second.revision, 2)
  assert.deepEqual(second.paragraphs, [task, { id: heading.id, text: '## Edited' }])
  assert.equal(resolveLink(link, second).paragraph.text, '## Edited')
  assert.equal(resolveLink(pinned, second), undefined)
  await commit(bob, 'conflict')
  assert.equal(bob.conflict.receipt, receipts.get('conflict').id)
  assert.deepEqual(bob.conflict.current.base, second)
  assert.deepEqual(bob.conflict.base.base, first)
  assert.equal(bob.conflict.mine.blocks[0].text, 'Other change')
  assert.deepEqual(await adapter.read({ ship, page }), second)
  const restored = await adapter.save(
    { ship, change: { kind: 'restore', page, base: 2, revision: 1 } },
    'restore',
  )
  assert.equal(restored.revision, 3)
  assert.deepEqual((await loadPage(adapter, ship, page)).doc.base, { ...first, revision: 3 })
  assert.deepEqual(await adapter.read({ ship, page, revision: 2 }), second)
  assert.deepEqual(resolveLink(pinned, await adapter.read({ ship, page, revision: 1 })).paragraph, heading)
  await request('reader', { ship, page, revision: 3 })
  assert.equal(new Set([...receipts.values()].map((r) => r.id)).size, 4)
  process.stdout.write('done\n')
}
const timeout = setTimeout(() => process.exit(1), 15000)
run()
  .catch((e) => {
    console.error(e)
    process.exitCode = 1
  })
  .finally(() => {
    clearTimeout(timeout)
    lines.close()
  })
