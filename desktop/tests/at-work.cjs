'use strict'
// scripts/heavy node --test desktop/tests/at-work.cjs
// What the owner is told while they wait for First mate (workspace/components/at-work.ts): only what its session reported.
const { test, after } = require('node:test')
const assert = require('node:assert/strict')
const { execFileSync } = require('node:child_process')
const fs = require('node:fs')
const path = require('node:path')
const out = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'at-work-test-'))
after(() => fs.rmSync(out, { recursive: true, force: true }))
execFileSync('tsc', ['--strict', '--target', 'es2022', '--module', 'commonjs', '--skipLibCheck', '--outDir', out,
  'workspace/components/at-work.ts', 'workspace/components/new-voyage.ts'], { cwd: path.resolve(__dirname, '../..'), stdio: 'inherit' })
const { workOn, workTitle, workHTML, workLineHTML, clock, quietWords } = require(path.join(out, 'components/at-work.js'))
const { goalTitle } = require(path.join(out, 'components/new-voyage.js'))

const T = Date.parse('2026-12-20T10:00:00Z'), at = s => new Date(T + s * 1000).toISOString()
const page = more => ({ state: 'working', since: at(0), began: at(5), heard: at(8), on: ['a'], ...more })
const you = (id, s, more) => ({ kind: 'you', id, at: at(s), text: 'Words', about: { kind: 'Voyage', id: 'mine', name: 'Mine' }, ...more })
const tool = (id, s, name, more) => ({ kind: 'tool', id, at: at(s), name, input: {}, ...more })
const mine = { voyage: 'mine' }

test('a wait is only for the Voyage the message, or what was done about it, is about', () => {
  assert.equal(workOn(page(), [you('a', 1)], mine).now, 'on')
  assert.equal(workOn(page(), [you('a', 1)], { voyage: 'other' }), undefined)
  const loose = you('a', 1, { about: undefined })
  assert.equal(workOn(page(), [loose], mine), undefined)
  assert.equal(workOn(page(), [loose, tool('t', 2, 'mcp__marlotte__voyage_read', { input: { voyage: 'mine' }, output: 'ok' })], mine).now, 'on')
  assert.equal(workOn(undefined, [], mine), undefined)
})

test('it counts from when the turn began, and ticks only what worked', () => {
  const w = workOn(page(), [you('a', 1),
    tool('t1', 2, 'Read', { input: { file_path: '/x/one.ts' }, output: 'ok' }),
    tool('t2', 3, 'Read', { input: { file_path: '/x/two.ts' }, output: 'no', error: true }),
    tool('t3', 4, 'Read', { input: { file_path: '/x/three.ts' }, running: true })], mine)
  assert.equal(w.from, at(5))
  assert.equal(w.did.length, 1)
  assert.match(w.did[0], /one\.ts/)
  assert.match(w.doing, /three\.ts/)
})

test('a message it has not begun on is not called work on it', () => {
  const next = workOn(page({ on: ['a'] }), [you('a', 1, { about: undefined }), you('b', 9, { queued: true })], mine)
  assert.equal(workTitle(next, 'plan'), 'First mate reads this next')
  const sending = workOn(page({ state: 'idle', on: undefined }), [you('b', 9, { sending: true })], mine)
  assert.equal(workTitle(sending, 'plan'), 'Sending it to First mate')
  for (const w of [next, sending]) assert(!/still running|data-work-stop/.test(workHTML(w, 'plan', T + 9e6)))
})

test('each ending is said as it was, and offers no Stop', () => {
  const over = how => workOn(page({ state: 'idle', on: undefined, ended: { how, at: at(65), began: at(5), on: ['a'] } }), [you('a', 1)], mine)
  for (const [how, title] of [['cut', 'You stopped First mate'], ['failed', 'First mate couldn’t finish'], ['closed', 'First mate stopped before it was done'], ['done', 'First mate finished without a plan']]) {
    const html = workHTML(over(how), 'plan', T + 9e6)
    assert(html.includes(title), html)
    assert(html.includes('after 1:00'), html)
    assert(!/still running|data-work-stop|You can leave/.test(html), html)
  }
  // Said again since, it is no longer how things stand.
  assert.equal(workOn(page({ state: 'idle', on: undefined, ended: { how: 'cut', at: at(65), began: at(5), on: ['a'] } }), [you('a', 1), you('b', 70)], mine), undefined)
})

test('asking is not working', () => {
  const html = workHTML(workOn(page({ state: 'waiting' }), [you('a', 1)], mine), 'plan', T + 9e6)
  assert(html.includes('First mate is waiting for you'))
  assert(!/still running|data-work-stop|You can leave/.test(html), html)
})

test('silence is said after a minute, and not before', () => {
  assert.equal(quietWords(at(0), T + 59_999), '')
  assert.equal(quietWords(at(0), T + 60_000), 'Nothing new for a minute. It’s still running.')
  assert.equal(quietWords(at(0), T + 185_000), 'Nothing new for 3 minutes. It’s still running.')
  assert.equal(quietWords(undefined, T), '')
})

test('the clock', () => assert.deepEqual([-5, 7_000, 760_000, 3_725_000].map(clock), ['0:00', '0:07', '12:40', '1:02:05']))

test('what it reports is text, never markup', () => {
  const w = workOn(page({ making: { tool: 'mcp__marlotte__voyage_plan', steps: ['<img src=x>'] } }), [you('a', 1), tool('t', 2, 'Bash', { input: { description: '<b>x</b>' }, output: 'ok' })], mine)
  assert(!/<img|<b>/.test(workHTML(w, 'plan', T) + workLineHTML(w, 'plan', '<i>', T)))
})

test('a goal makes a short name', () => {
  assert.equal(goalTitle('Fix the login. Then the rest.'), 'Fix the login')
  assert.equal(goalTitle('# Goal\nmore'), 'Goal')
  const long = goalTitle('word '.repeat(40))
  assert(long.length <= 80 && !/\s$/.test(long) && long.endsWith('word'))
})
