'use strict'
// What the update row and its popover say, from the updater's own state.
const test = require('node:test'), assert = require('node:assert/strict')
const fs = require('node:fs'), { join } = require('node:path'), { execFileSync } = require('node:child_process')
const out = fs.mkdtempSync(join(require('node:os').tmpdir(), 'updates-'))
test.after(() => fs.rmSync(out, { recursive: true, force: true }))
execFileSync('tsc', ['--strict', '--target', 'es2022', '--module', 'commonjs', '--skipLibCheck', '--outDir', out, 'workspace/browser/updates.ts'], { cwd: join(__dirname, '../..'), stdio: 'inherit' })
const { strip, leftBehind, waitingFor } = require(join(out, 'browser/updates.js'))
const calm = { state: 'idle', build: { tag: 'local-1', label: 'Build 1' }, offer: null, problem: null, progress: null, held: null, finished: null, previous: null, leaving: null, recovery: null, aside: null, kept: [], builds: [], history: [] }
const words = more => strip({ ...calm, ...more }).words

test('the row says an update worked only once the new build has started', () => {
  const offer = { tag: 'local-2', label: 'Build 2', builtAt: '', changes: [] }
  assert.equal(words({ offer }), 'Build 2 ready')
  assert.deepEqual(['downloading', 'preparing', 'waiting', 'closing'].map(state => words({ offer, state })), ['Getting Build 2', 'Checking Build 2', 'Waiting to restart', 'Restarting'])
  assert.equal(words({ finished: { label: 'Build 2' } }), 'Updated to Build 2')
})
test('trouble comes before an offer, and data set aside is named once the notice is put away', () => {
  const offer = { tag: 'local-3', label: 'Build 3', builtAt: '', changes: [] }, recovery = { message: 'Build 2 didn’t start', label: 'Build 1' }
  assert.equal(words({ offer, recovery, aside: 'k' }), 'Back on Build 1')
  assert.equal(words({ offer, problem: 'No room' }), 'Update problem')
  assert.equal(words({ aside: 'k' }), 'Data set aside')
})
test('what is left behind is every count that isn’t zero, and says when it can’t count it all', () => {
  const none = { pages: 0, voyages: 0, messages: 0, reports: 0, decisions: 0, rules: 0, more: false }
  assert.deepEqual(leftBehind(none), [])
  assert.deepEqual(leftBehind({ ...none, pages: 1, reports: 2, decisions: 1, rules: 3 }), ['1 Page', '2 notes or reports', '1 decision', '3 rules'])
  assert.deepEqual(leftBehind({ ...none, more: true }), ['Changes that Marlotte can’t count'])
})
test('who is still working is named', () => {
  assert.deepEqual(waitingFor({ crew: ['a', 'b'], words: true }, x => x.toUpperCase()), ['A and B are still working. Marlotte restarts when they finish.', 'Some of your words aren’t saved yet.'])
  assert.deepEqual(waitingFor(null, x => x), [])
})
