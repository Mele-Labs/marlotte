'use strict'
// scripts/heavy node --test desktop/tests/waits.cjs
// What the owner is told while they wait for First mate (workspace/components/waits.ts): only what its session reported.
const { test, after } = require('node:test')
const assert = require('node:assert/strict')
const { execFileSync } = require('node:child_process')
const fs = require('node:fs')
const path = require('node:path')
const out = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'waits-test-'))
after(() => fs.rmSync(out, { recursive: true, force: true }))
execFileSync('tsc', ['--strict', '--target', 'es2022', '--module', 'commonjs', '--skipLibCheck', '--outDir', out,
  'workspace/components/waits.ts', 'workspace/components/new-voyage.ts'], { cwd: path.resolve(__dirname, '../..'), stdio: 'inherit' })
const { owedTo, pressOf, shortOf, steadyClock, workOn, workTitle, workHTML, workLineHTML, clock, quietWords } = require(path.join(out, 'components/waits.js'))
const { goalNeeds, goalsStand, goalTitle, newVoyageSays } = require(path.join(out, 'components/new-voyage.js'))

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

test('it counts from the owner’s press, ticks what worked, and says what failed', () => {
  const w = workOn(page(), [you('a', 1),
    tool('t1', 2, 'Read', { input: { file_path: '/x/one.ts' }, output: 'ok' }),
    tool('t2', 3, 'Read', { input: { file_path: '/x/two.ts' }, output: 'no', error: true }),
    tool('t3', 4, 'Read', { input: { file_path: '/x/three.ts' }, running: true })], mine)
  // Sent at 1, begun on at 5: one clock over both.
  assert.equal(w.from, at(1))
  assert.equal(workOn(page({ state: 'idle', on: undefined }), [you('a', 1, { sending: true })], mine).from, at(1))
  assert.equal(workOn(page(), [you('a', 1)], 'any').from, at(5))
  assert.deepEqual(w.did.map(d => [d.subject, !!d.failed]), [['/x/one.ts', false], ['/x/two.ts', true]])
  assert.equal(w.count, 3)
  assert.match(w.doing, /three\.ts/)
})

test('what it does now comes first, the count last, and the line for now is never taken away', () => {
  const four = more => [you('a', 1), ...[1, 2, 3, 4].map(k => tool('t' + k, 1 + k, 'Read', { input: { file_path: `/x/${k}.ts` }, ...(k === 4 ? more : {}) }))]
  const on = workHTML(workOn(page(), four({ running: true, output: undefined }), 'any'), 'reply', Date.parse(at(90))), between = workHTML(workOn(page(), four({}), 'any'), 'reply', Date.parse(at(90)))
  for (const html of [on, between]) assert.deepEqual([...html.matchAll(/data-work-(doing|did|count)/g)].map(m => m[1]), ['doing', 'did', 'count'])
  assert.match(on, /4\.ts/); assert.match(between, /<button type="button" data-work-all-of>4 actions/)
})

test('one that First mate only set down waits for no plan, and one it was asked for still does', () => {
  const made = (more = {}) => tool('t', 2, 'mcp__marlotte__voyage_create', { input: { title: 'Mine' }, card: { voyage: 'mine' }, output: 'ok', ...more }), idle = { state: 'idle', on: undefined, ended: { on: ['a'], how: 'done', at: at(9), began: at(2) } }
  const loose = you('a', 1, { about: undefined }), short = (items, more = idle) => shortOf(workOn(page(more), items, mine), false)
  for (const more of [idle, { ...idle, ended: undefined }]) {
    assert.equal(short([loose, made()], more), '')
    assert.equal(short([loose, made(), tool('b', 3, 'mcp__marlotte__voyage_brief', { input: { voyage: 'mine' }, output: 'ok' })], more), '')
    // Its own words, a Voyage they started, and a plan that was tried for.
    for (const items of [[you('a', 1), made()], [you('a', 1, { about: { kind: 'New Voyage', id: 'ship', name: 'Untitled' } }), made()], [loose, made(), tool('p', 3, 'mcp__marlotte__voyage_plan', { input: { voyage: 'mine' }, output: 'no', error: true })]])
      assert.equal(short(items, more), 'First mate finished without a plan')
  }
})

test('a message it has not begun on is not called work on it', () => {
  const next = workOn(page({ on: ['a'] }), [you('a', 1, { about: undefined }), you('b', 9, { queued: true })], mine)
  assert.equal(workTitle(next, 'plan'), 'First mate reads this next')
  const sending = workOn(page({ state: 'idle', on: undefined }), [you('b', 9, { sending: true })], mine)
  assert.equal(workTitle(sending, 'plan'), 'Sending your message to First mate')
  assert.equal(workTitle({ ...sending, answers: true }, 'plan'), 'Sending your answers to First mate')
  assert.equal(workTitle(sending, 'goal'), 'Sending your goal to First mate')
  assert.equal(workTitle(sending, 'begin'), 'Telling First mate you approved')
  // Pressed Ask again, it isn't his message that is new, also when it held his answers.
  const again = workOn(page({ state: 'idle', on: undefined }), [you('b', 9, { sending: true, repeats: 'a', answers: 'qz' })], mine)
  assert.equal(workTitle(again, 'plan'), 'Asking First mate again')
  // Its lantern is lit from the press on: nothing stands empty beside the words.
  assert(!/data-flight/.test(workHTML(sending, 'plan', T + 9e6)))
  for (const w of [next, sending]) assert(!/still running|data-work-stop/.test(workHTML(w, 'plan', T + 9e6)))
})

test('each ending is said as it was, and offers no Stop', () => {
  const over = how => workOn(page({ state: 'idle', on: undefined, ended: { how, at: at(65), began: at(5), on: ['a'] } }), [you('a', 1)], mine)
  for (const [how, title] of [['cut', 'You stopped First mate'], ['failed', 'First mate couldn’t finish'], ['closed', 'First mate stopped before it was done'], ['done', 'First mate finished without a plan']]) {
    const html = workHTML(over(how), 'plan', T + 9e6)
    assert(html.includes(title), html)
    assert(html.includes('after 1:04'), html)
    assert(!/still running|data-work-stop|You can leave/.test(html), html)
  }
  // Said again since, it is no longer how things stand.
  assert.equal(workOn(page({ state: 'idle', on: undefined, ended: { how: 'cut', at: at(65), began: at(5), on: ['a'] } }), [you('a', 1), you('b', 70)], mine), undefined)
})

test('asked again, it is work on what it was about the first time', () => {
  // The goal its Voyage was started for: the message names no Voyage, what it made does.
  const first = you('a', 1, { about: { kind: 'New Voyage', id: 'ship', name: 'Untitled' }, unanswered: 'asked' }), made = tool('t', 2, 'mcp__marlotte__voyage_create', { card: { voyage: 'mine', title: 'Mine', state: 'open' } })
  const more = { about: first.about, repeats: 'a' }, ended = { ended: { how: 'failed', at: at(65), began: at(5), on: ['a'] } }
  assert.equal(workTitle(workOn(page({ state: 'idle', on: undefined, ...ended }), [first, made, you('b', 70, { ...more, sending: true })], mine), 'plan'), 'Asking First mate again')
  assert.equal(workOn(page({ on: ['b'], ...ended }), [first, made, you('b', 70, more)], mine).now, 'on')
  assert.equal(workOn(page({ on: ['b'], ...ended }), [first, made, you('b', 70, more)], { voyage: 'other' }), undefined)
})

test('the clock of one wait never goes back', () => {
  const count = steadyClock(), on = s => ({ now: 'on', from: at(s), did: [] })
  assert.equal(count('mine plan', on(1)).from, at(1))
  // The Engine has the press by a time of its own.
  assert.equal(count('mine plan', on(3)).from, at(1))
  assert.equal(count('mine changes', on(9)).from, at(9))
  count('mine changes', undefined)
  assert.equal(count('mine changes', on(20)).from, at(20))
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

// The goals of a conversation, found from nothing but what it has, as after the app was closed.
const goal = (id, s, more) => you(id, s, { text: 'Goal ' + id, about: { kind: 'New Voyage', id: 'ship', name: 'Untitled' }, ...more })
const made = (id, s, slug, more) => tool(id, s, 'mcp__marlotte__voyage_create', { card: { voyage: slug, title: slug, state: 'open' }, ...more })
const goals = (all, { had = [], kept = {}, now = { state: 'idle', on: undefined } } = {}) => {
  const on = v => workOn(page(now), all, { goal: v.presses })
  goalsStand(had, all, id => kept[id], on)
  return had.map(v => ({ v, says: newVoyageSays(v, on(v)), needs: goalNeeds(v, on(v)) }))
}
test('a goal says how its own message stands', () => {
  const says = more => goals([goal('a', 1, more)])[0]
  assert.match(says({ stuck: 'not-sent' }).says, /wasn’t sent/)
  assert.match(says({ stuck: 'not-sent' }).needs, /wasn’t sent/)
  assert.match(says({ unsent: true }).says, /wasn’t sent/)
  assert.match(says({ unsure: true }).says, /can’t tell/)
  assert.match(says({ unanswered: 'no' }).needs, /stopped before/)
  assert.match(says({ unanswered: 'stopped' }).needs, /You stopped/)
  assert.equal(says({ queued: true }).needs, '')
  for (const more of [{ stuck: 'not-sent' }, { unsent: true }, { unsure: true }, { sending: true }, { queued: true }]) assert.doesNotMatch((goals([goal('a', 1, more)])[0] ?? { says: '' }).says, /^First mate has your goal/)
  assert.match(goals([goal('a', 1, { last: 'a' })], { now: { on: ['a'] } })[0].says, /First mate has your goal/)
})
test('one taken back is gone, and is there again when it is brought back', () => {
  const had = []
  goals([goal('a', 1, { stuck: 'not-sent' })], { had })
  goals([], { had }); assert.equal(had[0].gone, true)
  goals([goal('a', 1)], { had }); assert.equal(had[0].gone, undefined)
  goals([goal('a', 1, { unanswered: 'removed' })], { had }); assert.equal(had[0].gone, true)
  assert.equal(goalNeeds(had[0]), '')
})
test('two goals in one turn: the Voyage goes to neither until something says whose it is', () => {
  const two = [goal('a', 1), goal('b', 2)], one = made('t', 3, 'cool', { turn: ['a', 'b'] })
  let [a, b] = goals([...two, one])
  assert.deepEqual([a.v.slug, b.v.slug], [undefined, undefined])
  for (const x of [a, b]) { assert.match(x.says, /First mate started “cool”/); assert.notEqual(x.needs, '') }
  // By the name he gave it, and then the other is the other's
  ;[a, b] = goals([goal('a', 1), goal('b', 2, { about: { kind: 'New Voyage', id: 'ship', name: 'Cool' } }), one])
  assert.deepEqual([a.v.slug, b.v.slug, a.v.maybe], [undefined, 'cool', undefined])
  // One each: neither is left waiting, and neither is guessed
  ;[a, b] = goals([...two, one, made('u', 4, 'other', { turn: ['a', 'b'] })])
  assert.deepEqual([a.v.slug, b.v.slug, a.needs, b.needs], [undefined, undefined, '', ''])
  // Told apart by the turn it was made in
  ;[a, b] = goals([...two, made('t', 3, 'cool', { turn: ['b'] })])
  assert.deepEqual([a.v.slug, b.v.slug], [undefined, 'cool'])
})
test('told more in the conversation, an answered goal has the Voyage. One that was cut off isn’t given it', () => {
  const more = you('m', 5, { about: undefined }), t = made('t', 6, 'cool', { turn: ['m'] })
  assert.equal(goals([goal('a', 1), more, t])[0].v.slug, 'cool')
  const [cut] = goals([goal('a', 1, { unanswered: 'no' }), more, t])
  assert.equal(cut.v.slug, undefined)
  assert.match(cut.needs, /Is that for this goal/)
  assert.equal(goals([goal('a', 1), you('m', 5), t])[0].v.slug, undefined, 'said on another Voyage’s page')
})
test('opened again, one goal after another each has its own, and what was settled stays so', () => {
  const all = [goal('a', 1), made('t', 2, 'one'), goal('b', 3), made('u', 4, 'two')]
  assert.deepEqual(goals(all).map(x => x.v.slug), ['one', 'two'])
  const said = [goal('a', 1), goal('b', 2)]
  assert.equal(goals(said, { kept: { b: { of: 'a' } } }).length, 1)
  assert.equal(goals(said, { kept: { a: { off: true } } }).length, 1)
  assert.deepEqual(goals(said, { kept: { a: { is: 'one' }, b: { is: '' } } }).map(x => x.needs), ['', ''])
})

test('a goal taken off the list can still be the one a Voyage is for: it asks, and never gives it to another', () => {
  const said = [goal('a', 1), goal('b', 2)], off = { kept: { a: { off: true } } }
  // Opened again, nothing says which turn it was made in.
  const [b, more] = goals([...said, made('t', 3, 'cool')], off)
  assert.deepEqual([b.v.ids, b.v.slug, more], [['b'], undefined, undefined])
  assert.match(b.says, /can’t tell whether that’s for this goal/)
  // Made in its turn, it is the removed one's, and the other goes on waiting for its own.
  const [own] = goals([...said, made('t', 3, 'cool', { turn: ['a'] })], off)
  assert.deepEqual([own.v.slug, own.v.maybe], [undefined, undefined])
  assert.equal(goals([...said, made('t', 3, 'cool', { turn: ['b'] })], off)[0].v.slug, 'cool')
  // What was said more for the removed one goes with it.
  assert.deepEqual(goals([...said, goal('c', 3)], { kept: { a: { off: true }, c: { of: 'a' } } }).map(x => x.v.ids), [['b']])
})

test('a goal is worked on by the press that said it, asked again or not', () => {
  const all = [you('a', 1, { about: undefined, press: 'p', unanswered: 'asked' }), you('b', 9, { about: undefined, press: 'q', repeats: 'a' })]
  assert.equal(pressOf(all, all[1]), 'p')
  assert.equal(workOn(page({ on: ['b'] }), all, { goal: ['p'] }).now, 'on')
  assert.equal(workOn(page({ on: ['b'] }), all, { goal: ['q'] }), undefined)
})

test('what First mate still owes before a plan is approved', () => {
  const plan = tool('t', 5, 'mcp__marlotte__voyage_plan', { card: { voyage: 'mine' }, output: 'ok' }), idle = page({ state: 'idle', on: undefined })
  const owed = (more, p = idle) => owedTo(p, [you('a', 1), plan, ...more], 'mine')
  assert.equal(owed([]), undefined)
  // Queued, or tagged as something else, it counts all the same.
  assert.deepEqual(owed([you('b', 9, { queued: true })], page()), { waits: 'b' })
  assert.deepEqual(owed([you('b', 9, { queued: true, about: { kind: 'New Voyage' } })], page()), { waits: 'b' })
  assert.deepEqual(owed([you('b', 9)], page({ on: ['b'] })), { waits: 'b', on: true })
  assert.equal(owed([you('b', 9)]), undefined)
  // Both that were stopped, in the order they were said.
  assert.deepEqual(owed([you('b', 9, { unanswered: 'stopped' }), you('c', 10, { unanswered: 'stopped' })]), { send: ['b', 'c'], undone: true })
  assert.deepEqual(owed([you('b', 9, { unanswered: 'stopped' }), you('c', 10, { later: 'held' })]), { send: ['b', 'c'] })
  // Answered since, the talk has moved on.
  assert.equal(owed([you('b', 9, { unanswered: 'stopped' }), you('c', 10)]), undefined)
  assert.equal(owedTo(idle, [you('a', 1, { unanswered: 'stopped' }), plan], 'mine'), undefined)
})

test('what went wrong at the provider is said in plain words', () => {
  const failed = text => workHTML(workOn(page({ state: 'idle', on: undefined, ended: { how: 'failed', at: at(65), began: at(5), on: ['a'] } }), [you('a', 1), { kind: 'event', id: 'e', at: at(65), event: 'failed', text }], mine), 'plan', T)
  for (const [text, says] of [['API Error: 529 {"type":"error","error":{"type":"overloaded_error"}}', 'Claude is busy'], ['API Error: 500 {"type":"error"}', 'problem of its own'], ['API Error: Connection error.', 'connection to Claude was lost']]) {
    const [shown, behind] = failed(text).split('<details')
    assert(shown.includes(says) && !/[{}]|API Error/.test(shown), shown)
    assert(behind.includes('API Error'), behind)
  }
})

test('how it ended is still said after reopening, or once it went on to something else', () => {
  const idle = page({ state: 'idle', on: undefined }), of = more => workOn(idle, [you('a', 1, more)], mine)
  assert.equal(of({ unanswered: 'stopped' }).how, 'cut')
  assert.equal(of({ unanswered: 'no' }).how, 'closed')
  assert.equal(of({}).how, 'done')
  // It is sent to the conversation only for words that are there, and a turn that ended at once has no time to say.
  const says = (items, more) => workHTML(workOn(page({ state: 'idle', on: undefined, ...more }), [you('a', 1), ...items], mine), 'changes', T + 9e6), at1 = s => ({ ended: { how: 'done', at: at(s), began: at(1), on: ['a'] } })
  const role = text => ({ kind: 'role', id: 'r', at: at(1), text })
  for (const more of [{}, at1(65)]) {
    assert.match(says([role('Nothing to change.')], more), /What it said is in the conversation\. The plan is as it was\./)
    for (const items of [[], [role(' ')]]) { const html = says(items, more); assert(!/What it said/.test(html) && html.includes('The plan is as it was.'), html) }
  }
  assert(says([], at1(65)).includes('after 1:04')); assert(!/after/.test(says([], at1(1.4))))
  const other = you('b', 70, { about: { kind: 'Voyage', id: 'other', name: 'Other' } })
  assert.equal(workOn(page({ on: ['b'] }), [you('a', 1, { unanswered: 'no' }), other], mine).how, 'closed')
  assert.deepEqual([shortOf(of({ unanswered: 'no' }), false), shortOf(of({}), false), shortOf(of({}), true), shortOf(of({ unanswered: 'stopped' }), true)],
    ['First mate stopped before the plan was done', 'First mate finished without a plan', '', ''])
})
