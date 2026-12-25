'use strict'
// node --test desktop/tests/voyage-close.cjs. The owner closes a Voyage and opens it again: what is recorded, when nothing
// is, and what the page says. acceptance.cjs does the same over a real Engine.
const { test, after } = require('node:test'), assert = require('node:assert/strict')
const fs = require('node:fs'), { join } = require('node:path'), { execFileSync } = require('node:child_process')
const { open, shown, shutOrOpen } = require('../voyage-close.cjs'), { Offline, Refusal } = require('../sitting.cjs')
const out = fs.mkdtempSync(join(require('node:os').tmpdir(), 'voyage-close-'))
after(() => fs.rmSync(out, { recursive: true, force: true }))
execFileSync('tsc', ['--strict', '--target', 'es2022', '--module', 'commonjs', '--skipLibCheck', '--outDir', out, 'workspace/components/closing.ts'], { cwd: join(__dirname, '../..'), stdio: 'inherit' })
const { closingHTML, closingFailed } = require(join(out, 'components/closing.js'))
const words = html => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
const OWNER = 'person:owner', MATE = 'agent:first-mate'

// A Voyage of one accepted step, and an Engine that takes an entry once for each key and one successor for each entry.
function voyage() {
  const all = [], keys = new Map(), pressed = new Set()
  const e = (kind, body, more) => { const x = { id: 've_' + (all.length + 1), seq: all.length + 1, kind, caller: MATE, recorded_at: '2026-12-25T10:00:00Z', body, ...more }; all.push(x); return x }
  const steps = [{ id: 's', title: 'Count', status: 'done' }]
  const about = e('voyage', { title: 'Count the notes', goal: 'A number', scope: 'mission:boat', status: 'open' }, { refs: [{ kind: 'url', id: 'marlotte:mission-name/The%20boat' }] })
  e('plan', { revision: 1, steps })
  const work = e('assignment', { step: 's', holder: { role: 'engineer' } }); e('handback', { assignment: work.id, outcome: '3' })
  const w = { all, e, about, steps, sent: [], told: [], how: [], partial: false, pressed,
    accept() { const x = e('acceptance', { assignment: work.id, accepted_by: 'owner', judgment: 'Accepted.' }, { caller: OWNER, key: 'a' }); pressed.add(x.key) },
    async record(input, key) {
      w.sent.push(key)
      const how = w.how.shift()
      if (how === 'offline') throw new Offline()
      const put = () => {
        if (keys.has(key)) return keys.get(key)
        if (all.some(x => x.supersedes === input.supersedes)) throw new Refusal('already_superseded', '')
        const { id } = e(input.kind, input.body, { caller: OWNER, key, supersedes: input.supersedes })
        keys.set(key, { id }); return { id }
      }
      if (how === 'lost') { put(); throw Error('no answer') }
      if (how === 'unheard') throw Error('no answer')
      return put()
    } }
  const host = open({ read: async () => { if (w.gone) throw Error('gone'); return { all: [...all], partial: w.partial } }, book: { pressed: x => pressed.has(x.key), saw: () => [] },
    prove: a => pressed.add(a.key), record: (input, key) => { assert.ok(w.told.some(x => x[0] === key), 'written down first'); return w.record(input, key) }, shut: (key, voyage, action) => { if (w.told.some(x => x[0] === key)) return () => {}; w.told.push([key, voyage, action]); return () => w.told.splice(w.told.findIndex(x => x[0] === key), 1) } })
  w.press = (action, question = String(all.at(-1).seq)) => host.act({ action, voyage: 'count', question })
  return w
}
const ready = () => { const w = voyage(); w.accept(); return w }

test('it closes and opens again with everything as it was', async () => {
  const w = ready(), before = JSON.stringify(w.all)
  assert.equal(await w.press('close'), true)
  assert.deepEqual([w.all.at(-1).body, w.all.at(-1).supersedes], [{ title: 'Count the notes', goal: 'A number', status: 'done' }, w.about.id])
  assert.equal(JSON.stringify(w.all.slice(0, -1)), before)
  assert.equal(await w.press('reopen'), true)
  assert.equal(w.all.at(-1).body.status, 'open')
  assert.equal(await w.press('close'), true, 'and it can be closed once more')
  assert.equal(new Set(w.sent).size, 3)
})

test('a name given since is kept', async () => {
  const w = ready()
  w.e('voyage', { title: 'Count all the notes', goal: 'A sum', status: 'held' }, { supersedes: w.about.id })
  assert.equal(await w.press('close'), true)
  assert.deepEqual(w.all.at(-1).body, { title: 'Count all the notes', goal: 'A sum', status: 'done' })
})

test('nothing is recorded while something is left, or came since, or can’t be read', async () => {
  const cases = {
    'not accepted': [voyage(), 'changed'],
    'a question waits': [ready(), 'asks', w => w.e('decision', { question: 'Which?', status: 'requested', waiting_on: 'owner' })],
    'cut short': [ready(), 'unread', w => { w.partial = true }], 'not read': [ready(), 'unread', w => { w.gone = true }],
  }
  for (const [name, [w, says, first]] of Object.entries(cases)) {
    first?.(w)
    assert.equal(await w.press('close'), says, name)
    assert.deepEqual(w.sent, [], name)
  }
  const w = ready(), seen = String(w.all.at(-1).seq)
  w.e('decision', { question: 'A follow-up', status: 'resolved', resolution: 'Later' })
  assert.equal(await w.press('close', seen), 'changed', 'they hadn’t seen it')
  assert.equal(await w.press('close'), true)
})

test('a press nobody heard of is never recorded twice', async () => {
  const away = ready(); away.how = ['offline']
  assert.equal(await away.press('close'), 'offline')
  assert.equal(await away.press('close'), true)
  const lost = ready(); lost.how = ['lost', 'offline']
  const seen = String(lost.all.at(-1).seq)
  assert.equal(await lost.press('close'), 'unknown')
  assert.equal(await lost.press('close', seen), true)
  const slow = ready(); slow.how = ['unheard', 'unheard']
  assert.equal(await slow.press('close'), 'unknown')
  assert.equal(await slow.press('close'), true)
  for (const w of [away, lost, slow]) assert.deepEqual([w.all.filter(x => x.body.status === 'done' && x.kind === 'voyage').length, new Set(w.sent).size], [1, 1])
  const twice = ready(), at = String(twice.all.at(-1).seq)
  assert.deepEqual(await Promise.all([twice.press('close', at), twice.press('close', at)]), [true, true])
  assert.equal(twice.sent.length, 1)
})

test('another program’s change in between wins, and the page looks again', async () => {
  const w = ready(), { record } = w
  const host = open({ read: async () => ({ all: [...w.all], partial: false }), book: { pressed: x => w.pressed.has(x.key), saw: () => [] }, prove() {},
    record: async (...a) => { w.e('voyage', { title: 'Renamed', status: 'open' }, { supersedes: w.about.id }); return record(...a) } })
  assert.equal(await host.act({ action: 'close', voyage: 'count', question: String(w.all.at(-1).seq) }), 'changed')
  assert.equal(w.all.at(-1).body.title, 'Renamed')
})

test('only these two, on a Voyage and a place in its journal', () => {
  const host = open({})
  for (const r of [{ action: 'archive', voyage: 'count', question: '1' }, { action: 'close', voyage: '../x', question: '1' }, { action: 'close', voyage: 'count', question: 'x' }]) assert.throws(() => host.act(r))
  assert.deepEqual(['close', 'reopen', 'leave', 'constructor'].map(host.takes), [true, true, false, false])
})

test('who closed it stays the one who did, whoever renames it after', async () => {
  const w = ready(), by = x => ({ by: x.caller })
  assert.deepEqual(shown(w.all, by), {})
  await w.press('close')
  w.e('voyage', { title: 'Renamed', status: 'done' }, { supersedes: w.all.at(-1).id })
  assert.deepEqual(shown(w.all, by), { closed: { by: OWNER } })
  w.e('voyage', { title: 'Renamed', status: 'archived' }, { supersedes: w.all.at(-1).id })
  assert.deepEqual(shown(w.all, by), { closed: { by: OWNER } }, 'archived by First mate later')
  await w.press('reopen')
  assert.deepEqual(shown(w.all, by), {})
  w.e('decision', { question: 'Which?', status: 'requested', waiting_on: 'owner' })
  assert.deepEqual(shown(w.all, by), { asksOwner: true })
})

test('a press is written down for First mate before it is sent, and taken back when it surely did nothing', async () => {
  const w = ready(); w.how = ['lost', 'offline']
  assert.equal(await w.press('close'), 'unknown')
  assert.deepEqual(w.told, [[w.all.at(-1).key, 'count', 'close']], 'nobody heard, and it stands')
  assert.equal(await w.press('close'), true)
  assert.equal(w.told.length, 1)
  const away = ready(); away.how = ['offline']
  assert.deepEqual([await away.press('close'), away.told], ['offline', []])
  assert.deepEqual([await away.press('close'), away.told.length], [true, 1])
  // Unheard before, and not reached now: the first may still have been.
  const slow = ready(); slow.how = ['unheard', 'unheard', 'offline']
  assert.deepEqual([await slow.press('close'), await slow.press('close'), slow.told.length], ['unknown', 'offline', 1])
  const theirs = ready(); theirs.e('voyage', { title: 'Count the notes', status: 'done' }, { supersedes: theirs.about.id })
  assert.deepEqual([await theirs.press('close'), theirs.told], [true, []], 'First mate closed it')
})
test('it is told only while it holds, and to a First mate who was there', () => {
  const at = '2026-12-25T10:00:00Z', told = (action, status, since = at) => shutOrOpen([{ key: 'k', voyage: 'count', action, at }], () => ({ title: 'Count', status }), since).length
  assert.deepEqual(['open', 'held', 'done', 'archived'].map(s => [told('close', s), told('reopen', s)]), [[0, 1], [0, 0], [1, 0], [1, 0]])
  assert.deepEqual(['2026-12-25T09:00:00Z', '2026-12-25T10:00:01Z', undefined].map(since => shutOrOpen([{ key: 'k', voyage: 'count', action: 'close', at }], () => ({ title: 'Count', status: 'done' }), since).length), [1, 0, 0])
})

const v = more => ({ voyage: { status: 'open', through: 9 }, steps: [{ title: 'Count', accepted: true }], ...more })
test('the page names what stays open before the press', () => {
  assert.equal(closingHTML(v()), '<button type="button" class="primary" data-quiz-press="close" data-quiz-on="9">Close the Voyage</button>')
  assert.equal(words(closingHTML(v({ steps: [{ title: 'Count', accepted: true, hand: { state: 'coming' } }],
    followUps: [{ what: 'Sort <them>', state: 'open' }, { what: 'Old', state: 'dropped' }, { what: 'Loses notes', state: 'open', urgent: true }] }))),
  'Still open after you close it: Follow-up: Sort &lt;them&gt; Follow-up: Loses notes This one can’t wait. “Count” still goes into the project. Close the Voyage')
  assert.equal(closingHTML(v({ steps: [{ title: 'Count' }] })), '')
  assert.equal(closingHTML(v({ steps: [] })), '')
  assert.equal(closingHTML(v({ voyage: { status: 'open' } })), '')
  assert.equal(closingHTML(v({ asksOwner: true })), '', 'a question or a plan waits for them')
})
test('a closed one says who closed it, and opens again', () => {
  const closed = (c, more) => words(closingHTML(v({ voyage: { status: 'done', through: 9 }, closed: c, ...more })))
  assert.equal(closed({ level: 'recorded', by: 'owner' }), 'You closed this Voyage Open it again')
  assert.equal(closed({ level: 'recorded', by: 'first-mate', agent: true }), 'First mate closed this Voyage Open it again')
  assert.equal(closed({ level: 'recorded', by: 'someone', outside: true }), 'This Voyage was closed under your name, not here Open it again')
  assert.equal(words(closingHTML(v({ voyage: { status: 'archived', through: 9 }, closed: { level: 'recorded', by: 'owner' } }))), 'You closed this Voyage Open it again')
  assert.equal(closed(undefined), 'This Voyage is closed Open it again')
  assert.match(closed({ level: 'recorded', by: 'owner', at: '2026-01-02T10:00:00Z' }), /^You closed this Voyage · Jan 2, /)
  assert.match(closed({ level: 'recorded', by: 'owner' }, { steps: [{ title: 'Count' }] }), /Once it’s open, the crew can go on with what you approved\./)
})
test('a press that did nothing says what is known', () => {
  assert.match(closingFailed('close', 'unknown'), /didn’t hear whether the Voyage was closed\. Press again/)
  assert.equal(closingFailed('close', 'asks'), 'A question here still waits for you.')
  assert.equal(closingFailed('reopen', false), 'The Voyage wasn’t opened again. Try again.')
})
test('the line for First mate stays over a restart, one for each Voyage, and is no press', () => {
  const presses = require('../presses.cjs'), kept = [], keep = line => { book.add(line); kept.push(line) }, book = presses.parse(''), { shut } = presses.lets(book, keep)
  shut('a', 'count', 'close'); shut('a', 'count', 'close')(); const undo = shut('b', 'count', 'reopen')
  assert.equal(kept.length, 2, 'one for each press, and one written before is not taken back')
  const again = () => presses.parse(kept.map(x => JSON.stringify(x)).join('\n')), said = () => again().shuts().map(({ at, ...x }) => { assert.ok(Date.parse(at)); return x })
  assert.deepEqual([said(), again().lines.size], [[{ key: 'b', voyage: 'count', action: 'reopen' }], 0])
  undo()
  assert.deepEqual(said(), [{ key: 'a', voyage: 'count', action: 'close' }], 'and what was before it stands again')
})
