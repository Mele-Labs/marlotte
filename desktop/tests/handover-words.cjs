'use strict'
// node --test desktop/tests/handover-words.cjs. What a plan row and Home say of whoever does a step (handover.cjs).
const { test, after } = require('node:test'), assert = require('node:assert/strict')
const fs = require('node:fs'), { tmpdir } = require('node:os'), { join } = require('node:path'), { execFileSync } = require('node:child_process')
const out = fs.mkdtempSync(join(tmpdir(), 'handover-words-'))
after(() => fs.rmSync(out, { recursive: true, force: true }))
execFileSync('tsc', ['--strict', '--target', 'es2022', '--module', 'commonjs', '--skipLibCheck', '--outDir', out, 'workspace/components/journal.ts'], { cwd: join(__dirname, '../..'), stdio: 'inherit' })
const { journalHTML, homeHTML } = require(join(out, 'components/journal.js'))
const plain = html => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')
const view = (step, asking = []) => ({ state: 'ready', voyage: { slug: 'v', title: 'Tides', status: 'open', through: 3 }, steps: [{ id: 's1', title: 'Send it', outcome: 'It arrives.', role: 'engineer', status: 'waiting', entry: 'p', caller: 'agent:first-mate', ...step }, { id: 's2', title: 'Other', outcome: 'Y', status: 'waiting', entry: 'p', caller: 'agent:first-mate' }],
  revision: 1, earlier: [], decided: [], decisions: [], resolved: [], records: [], conflicts: [], voyages: [{ slug: 'v', title: 'Tides', status: 'open', started: true }], asking })
const row = hand => plain(journalHTML(view({ status: hand.status ?? 'waiting', hand: { role: 'engineer', ...hand } })).match(/<article[^>]*data-step="s1"[\s\S]*?<\/article>/)[0])

test('a step that stands still says why and needs the owner, and one that goes on doesn’t', () => {
  for (const [hand, words, needs] of [
    [{ state: 'giving' }, /Starting/, false],
    [{ state: 'ready', start: 've_1 s1' }, /Engineer Start Ready to start/, false],
    [{ state: 'working', status: 'running' }, /In progress/, false],
    [{ state: 'queued', status: 'queued', after: 'Pick a sound' }, /Engineer does “Pick a sound” first\. .*Queued/, false],
    [{ state: 'stopped', why: 'You’ve hit your limit.' }, /Engineer stopped before it finished\. You’ve hit your limit\./, true],
    [{ state: 'stopped', cut: true }, /You stopped Engineer before it finished\./, true],
    [{ state: 'not-sent' }, /Engineer hasn’t started\./, true],
    [{ state: 'unsure' }, /can’t tell whether Engineer has this/, true],
    [{ state: 'cannot' }, /can’t start Engineer/, true],
    [{ state: 'no-mate' }, /once First mate has started/, true],
    [{ state: 'working', status: 'running', behind: true }, /copy doesn’t have the changes that weren’t committed/, false],
  ]) {
    const said = row(hand)
    assert.match(said, words); assert.equal(/Needs you/.test(said), needs, said)
    if (needs) assert.doesNotMatch(said, /Queued|In progress|Not started/)
  }
})
test('Home and the Voyage name the step and open whoever has it, with nothing of theirs drawn as markup', () => {
  const v = view({ hand: { role: 'engineer', state: 'stopped' } }, [{ role: 'engineer', of: 'engineer', kind: 'stopped', voyage: 'v', step: 's1', title: 'Send <b>it</b>' }])
  for (const html of [journalHTML(v), homeHTML(v)]) {
    assert.match(html, /Engineer stopped before finishing “Send &lt;b&gt;it&lt;\/b&gt;”/)
    assert.match(html, /data-open-asker="engineer"/)
  }
  // One button, bound to the approval it is of.
  assert.equal(journalHTML(view({ hand: { role: 'engineer', state: 'ready', start: 've_1 s1' } })).match(/data-quiz-press="start" data-quiz-on="ve_1 s1"/g).length, 1)
  // First mate is who the owner asks when a role can't be started.
  assert.match(journalHTML(view({ hand: { role: 'reviewer', state: 'cannot' } }, [{ role: 'first-mate', of: 'reviewer', kind: 'cannot', voyage: 'v', step: 's1', title: 'Send it' }])), /data-open-asker="first-mate"/)
})
