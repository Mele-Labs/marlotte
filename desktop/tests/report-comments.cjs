'use strict'
// Portable. Node only. A comment on a Page: what goes with it, and how it comes back.
const assert = require('node:assert/strict')
const fs = require('node:fs'), os = require('node:os'), path = require('node:path')
const test = require('node:test')
const { randomUUID } = require('node:crypto')
const { reports, history } = require('../reports.cjs')
const { reportStore } = require('../report-store.cjs')
const { reportsEngine } = require('./fakes/reports-engine.cjs')

test('a comment on a Page goes with its paragraphs and the revision, and comes back with them', async t => {
  const engine = reportsEngine(), root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'report-comments-')))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const store = reportStore({ native: engine.native, ship: 'demo', hostDir: root, check() {}, submit: write => write(), stopped: () => false })
  const host = reports({ store, build: { version: '1', channel: 'test', commit: 'abc' }, log: history(), engineHome: root, capture: async () => Buffer.from('picture') })
  const on = { kind: 'page', key: 'page:pg_1', name: 'Harbor notes', quote: 'Rope Lamp oil', was: '', part: 'Rope Lamp oil', path: '', screen: 'Pages', marks: [], width: 1440, height: 900, theme: 'midnight', voyage: null }
  assert.equal((await host.note({}, randomUUID(), 'Enough?', { ...on, blocks: ['pa_1', 'pa_2'], revision: '7' })).state, 'saved')
  assert.deepEqual(engine.reports[0].attached.filter(r => ['paragraph', 'revision'].includes(r.kind)), [{ kind: 'paragraph', id: 'pa_1' }, { kind: 'paragraph', id: 'pa_2' }, { kind: 'revision', id: '7' }])
  const [row] = (await host.list()).reports
  assert.deepEqual([row.blocks, row.quote], [['pa_1', 'pa_2'], 'Rope Lamp oil'])
  // Which of the same words it is on, where they stand more than once.
  assert.equal((await host.note({}, randomUUID(), 'Which?', { ...on, quote: 'the', blocks: ['pa_1'], revision: '7', nth: [2, 3] })).state, 'saved')
  assert.deepEqual(engine.reports[1].attached.find(r => r.kind === 'quote'), { kind: 'quote', id: 'the', title: '2 of 3' })
  assert.deepEqual((await host.list()).reports.map(r => r.nth).filter(Boolean), [[2, 3]])
  for (const bad of [{ nth: [3, 2] }, { nth: [0, 2] }, { nth: '2 of 3' }, { nth: [1] }, { blocks: 'pa_1' }, { blocks: Array(301).fill('pa_1') }, { blocks: ['a b'] }, { blocks: [{}] }, { revision: 'x' }]) assert.deepEqual(await host.note({}, randomUUID(), 'Bad', { ...on, ...bad }), { state: 'failed' }, JSON.stringify(bad).slice(0, 60))
})
