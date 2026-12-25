'use strict'
// What the update row and its popover say, from the updater's own state.
const test = require('node:test'), assert = require('node:assert/strict')
const fs = require('node:fs'), { join } = require('node:path'), { execFileSync } = require('node:child_process')
const out = fs.mkdtempSync(join(require('node:os').tmpdir(), 'updates-'))
test.after(() => fs.rmSync(out, { recursive: true, force: true }))
execFileSync('tsc', ['--strict', '--target', 'es2022', '--module', 'commonjs', '--skipLibCheck', '--outDir', out, 'workspace/browser/updates.ts'], { cwd: join(__dirname, '../..'), stdio: 'inherit' })
const { strip, leftBehind, waitingFor, problemSays } = require(join(out, 'browser/updates.js'))
const calm = { state: 'idle', build: { tag: 'local-1', label: 'Build 1' }, offer: null, problem: null, progress: null, held: null, finished: null, previous: null, leaving: null, recovery: null, aside: null, kept: [], builds: [], history: [] }
const words = more => strip({ ...calm, ...more }).words

test('the row says an update worked only once the new build has started', () => {
  const offer = { tag: 'local-2', label: 'Build 2', builtAt: '', changes: [] }
  assert.equal(words({ offer }), 'Build 2 ready')
  assert.deepEqual(['downloading', 'preparing', 'waiting', 'closing'].map(state => words({ offer, state })), ['Getting Build 2', 'Checking Build 2', 'Waiting to restart', 'Restarting'])
  assert.equal(words({ finished: { label: 'Build 2' } }), 'Updated to Build 2')
})
test('trouble comes before an offer, and data set aside is named once the notice is put away', () => {
  const offer = { tag: 'local-3', label: 'Build 3', builtAt: '', changes: [] }, recovery = { kind: 'didNotStart', failed: 'Build 2', label: 'Build 1' }, kept = [{ name: 'k', at: '', back: true }]
  assert.equal(words({ offer, recovery, aside: 'k' }), 'Back on Build 1')
  assert.equal(words({ offer, problem: { kind: 'noRoom' } }), 'Update problem')
  assert.equal(words({ aside: 'k', kept, offer }), 'Data set aside')
  // Nothing to press for it on this build.
  assert.equal(words({ aside: 'k', kept: [{ ...kept[0], back: false }], offer }), 'Build 3 ready')
  assert.equal(words({ state: 'waiting', waitingFor: 'count' }), 'Waiting for your crew')
})
test('what is left behind is every count that isn’t zero, and says when it can’t count it all', () => {
  const none = { pages: 0, voyages: 0, messages: 0, reports: 0, decisions: 0, rules: 0, more: false }
  assert.deepEqual(leftBehind(none), [])
  assert.deepEqual(leftBehind({ ...none, pages: 1, reports: 2, decisions: 1, rules: 3 }), ['1 Page', '2 notes or reports', '1 decision', '3 rules'])
  assert.deepEqual(leftBehind({ ...none, more: true }), ['Changes that Marlotte can’t count'])
})
test('who is still working is named', () => {
  assert.deepEqual(waitingFor({ crew: ['a', 'b'], words: true }, x => x.toUpperCase()), ['A and B are still working.', 'Some of your changes aren’t saved yet.', 'Marlotte restarts when both are done.'])
  assert.deepEqual(waitingFor({ crew: [], words: true }, x => x), ['Some of your changes aren’t saved yet. Marlotte restarts when they are.'])
  assert.deepEqual(waitingFor({ crew: ['a'], words: false }, x => x), ['a is still working. Marlotte restarts when they finish.'])
  assert.deepEqual(waitingFor(null, x => x), [])
  assert.deepEqual(waitingFor({ crew: [], words: false, silent: true }, x => x), ['Marlotte’s window isn’t answering. Marlotte restarts when it does.'])
  const one = [{ role: 'first-mate', id: 'run-1', command: 'npm test' }]
  assert.deepEqual(waitingFor({ crew: [], runs: one, words: false }, x => x), ['A command you ran is still going. Marlotte restarts when it finishes.'])
  assert.deepEqual(waitingFor({ crew: ['a'], runs: [...one, ...one], words: true }, x => x), ['a is still working.', '2 commands you ran are still going.', 'Some of your changes aren’t saved yet.', 'Marlotte restarts when all of that is done.'])
  assert.deepEqual(waitingFor({ crew: [], runs: one, words: false }, x => x, true), ['A command you ran is still going. When it finishes, you’ll see what would be set aside.'])
  assert.equal(strip({ ...calm, state: 'waiting', waitingFor: 'count', held: { crew: [], runs: one, words: false } }).words, 'Waiting for your command')
  const merges = { crew: [], merging: true, words: false }
  assert.deepEqual(waitingFor(merges, x => x), ['Accepted work is going into your project. Marlotte restarts when it finishes.'])
  assert.deepEqual(waitingFor({ ...merges, runs: one }, x => x), ['A command you ran is still going. Accepted work is going into your project. Marlotte restarts when they finish.'])
  assert.equal(strip({ ...calm, state: 'waiting', waitingFor: 'count', held: merges }).words, 'Waiting for accepted work')
})
test('every failure has a plain sentence, and the updater’s own text is never in it', () => {
  const details = 'sha256 mismatch at /Users/x/updates: 512000000 bytes (https://example.invalid)', on = { build: calm.build, offer: { label: 'Build 2' } }
  const kinds = ['offline', 'interrupted', 'noRoom', 'damaged', 'notMarlotte', 'noEarlier', 'writtenSince', 'underWay', 'engineBusy', 'engineStopped', 'dataGone', 'unknown', 'new to this window']
  const said = kinds.map(kind => problemSays({ kind, details, needed: 512e6, free: 120e6 }, on))
  for (const [i, s] of said.entries()) assert.match(s, /^[A-Z][^/:_]*[.]$/, kinds[i])
  assert.equal(new Set(said).size, kinds.length - 1, 'one general sentence, for what isn’t known')
  assert.match(said[2], /Free up about 400 MB/); assert.match(said.at(-1), /^That didn’t work[.] You’re still on Build 1[.]$/)
  // Said only where the updater holds to it.
  assert.deepEqual(kinds.filter((_, i) => /nothing was changed/i.test(said[i])), ['engineBusy', 'engineStopped', 'dataGone'])
  assert.doesNotMatch(problemSays({ kind: 'noRoom' }, on), /NaN|undefined/)
})
