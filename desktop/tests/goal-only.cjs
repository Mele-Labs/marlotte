'use strict'
// node --test desktop/tests/goal-only.cjs. A Voyage that is only written down as work to come (desktop/attention.cjs), wherever it is named.
const { test, after } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const { execFileSync } = require('node:child_process')
const { tmpdir } = require('node:os')
const { join } = require('node:path')
const { today } = require('../attention.cjs')

const out = fs.realpathSync(fs.mkdtempSync(join(tmpdir(), 'goal-only-')))
after(() => fs.rmSync(out, { recursive: true, force: true }))
execFileSync('tsc', ['--strict', '--target', 'es2022', '--module', 'commonjs', '--skipLibCheck', '--outDir', out, 'workspace/components/journal.ts'], { cwd: join(__dirname, '../..'), stdio: 'inherit' })
const page = require(join(out, 'components/journal.js')), { attention } = require(join(out, 'application/attention.js'))
const at = '2026-12-16T21:30:00Z'
const view = more => ({ state: 'ready', read: at, revision: 1, partial: false, omitted: 0, sitting: {}, steps: [], decisions: [], decided: [], ...more })
const from = (v, own) => today({ journal: () => v, own })()

test('a Voyage that only has a goal waits for nobody, and says that it isn’t planned yet', () => {
  const row = (slug, more) => ({ slug, title: slug[0].toUpperCase() + slug.slice(1), status: 'open', recorded: at, started: false, ...more }), all = ['maps', 'tides', 'buoys'].map(x => row(x, { planned: false, waiting: 0 }))
  const own = { stopped: () => ({ reading: false, all: [] }), planless: () => undefined, settled: () => undefined }, v = view({ voyage: row('maps'), steps: [], voyages: [...all, row('piers', { planned: true }), row('locks', { planned: false, waiting: 1, questions: [{ entry: 've_1', question: 'Which lock?', at }] })] }), list = from(v, own)
  assert.deepEqual(list.needs.map(n => n.voyage), ['locks'], 'only the one with a question')
  attention.take({ ...list, gone: {}, settings: {}, mac: 'on' })
  try {
    assert.deepEqual(v.voyages.map(r => page.voyageStands(v, r).word), ['Not planned yet', 'Not planned yet', 'Not planned yet', 'Not started', 'Needs you'])
    assert.match(page.homeHTML(v), /Needs you<\/span><span data-count>1</)
    assert.doesNotMatch(page.railVoyage(all[1], false, v), /needs? you|Not started/i); assert.match(page.railVoyage(all[1], false, v), /Not planned yet/)
    assert.match(page.journalHTML(v), /There’s no plan yet\.[\s\S]*Plan it with First mate/); assert.doesNotMatch(page.journalHTML(v), /\d needs? you/)
  } finally { attention.take(undefined) }
})
