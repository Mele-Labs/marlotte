'use strict'
// node --test desktop/tests/plan-lines.cjs
// The lines under a plan's steps: how they are kept, what is refused, and that the owner's approval covers them. The
// tools themselves are called against a real Engine in plan-lines-engine.cjs.
const test = require('node:test'), assert = require('node:assert/strict')
const fs = require('node:fs'), { join } = require('node:path'), { tmpdir } = require('node:os')
const lines = require('../plan-lines.cjs'), hold = require('../plan-hold.cjs')
const { approves, still } = require('../plan-approval.cjs'), { planned } = require('../planned.cjs')
const { worlds, conversation } = require('./fixtures/quiz-journal.cjs')

const V = 'reminders', LATE = { step: 's2', what: 'It fails halfway', then: 'Those already sent stay sent.' }, NO = { step: 's1', what: 'Send it by post', then: 'Email only for now.' }
const step = (id, more) => ({ id, title: 'Step ' + id, outcome: id + ' is there.', role: 'engineer', status: 'waiting', ...more })
const plan = (steps, given, refs = []) => ({ refs: lines.carry(refs, steps, given), body: { steps } })
const steps = [step('s1'), step('s2')]

test('a line is kept with its step, and comes back in any language with its quotes and slashes', () => {
  const odd = { step: 's/1', what: 'It says “50 % / é”\n and  more', then: '日本語 🙂' }, p = plan([step('s/1'), step('s2')], { wrong: [odd, LATE], wont: [{ ...NO, step: 's/1' }] })
  for (const r of p.refs) { assert.match(r.id, /^marlotte:[!-~]+$/); assert.equal(r.kind, 'url') }
  assert.deepEqual(lines.stepsOf(p).map(s => s.lines), [[{ list: 'wrong', what: 'It says “50 % / é” and more', then: '日本語 🙂' }, { list: 'wont', what: NO.what, then: NO.then }], [{ list: 'wrong', what: LATE.what, then: LATE.then }]])
  assert.deepEqual(lines.stepsOf({ body: { steps } }), steps, 'a plan without any is as it was')
  for (const id of ['marlotte:wrong/s1/%', 'marlotte:wrong/s1', 'marlotte:other/s1/a', 've_1']) assert.equal(lines.read({ kind: 'url', id }), undefined)
})

test('a list left out stays, one given takes its place, and a line whose step is gone is never shown', () => {
  const page = { kind: 'url', id: 'marlotte:page/pg_1' }, p = plan(steps, { wrong: [LATE], wont: [NO] }, [page])
  assert.deepEqual(lines.carry(p.refs, steps), p.refs)
  assert.deepEqual(lines.all({ refs: lines.carry(p.refs, steps, { wont: [] }) }).map(l => l.what), [LATE.what])
  // An older app carries every ref it doesn't know, also of a step it dropped.
  const older = { refs: hold.carry(p.refs, [steps[0]]), body: { steps: [steps[0]] } }
  assert.equal(older.refs.length, 3)
  assert.deepEqual(lines.stepsOf(older).flatMap(s => s.lines.map(l => l.what)), [NO.what])
  assert.deepEqual(lines.hidden(older).lines_without_a_step, [{ list: 'wrong', ...LATE }]); assert.deepEqual(lines.hidden(p), {})
  // First mate's next plan leaves it behind and says so. Anyone else's keeps it.
  const next = { refs: lines.carry(older.refs, [steps[0]]), body: older.body }
  assert.deepEqual([next.refs.length, lines.left(older, next).lines_dropped], [2, [{ list: 'wrong', ...LATE }]])
  assert.equal(lines.carry(older.refs, false).length, 3)
  // A list that is given is the whole list. What it leaves out is named, and what it says anew or of another step isn't.
  const slow = { ...LATE, what: 'It is slow' }, gone = given => (lines.left(p, plan(steps, given, p.refs)).lines_dropped ?? []).map(l => [l.list, l.step, l.what])
  assert.deepEqual(gone({ wrong: [slow] }), [['wrong', 's2', LATE.what]]); assert.deepEqual(gone({ wrong: [slow, { ...LATE, then: 'Other.' }] }), [])
  assert.deepEqual(gone({ wrong: [{ ...LATE, step: 's1' }] }), []); assert.deepEqual(gone({ own: { s2: { wrong: [slow] } } }), [['wrong', 's2', LATE.what]])
  assert.deepEqual(lines.left(undefined, p), {}); assert.match(lines.input.wrong.description, /the whole list, for every step/)
})

test('what can’t be recorded is refused, with what to do', () => {
  const no = (given, asked) => lines.refuses(steps, lines.carry([], steps, given), given, asked) ?? ''
  assert.equal(no({}), ''); assert.equal(no({ wrong: [LATE], wont: [NO] }), '')
  assert.match(no({ wrong: [{ ...LATE, step: 's9' }] }), /names s9, which isn’t a step of this plan\. Its steps: s1, s2/)
  assert.match(no({ wrong: [{ ...LATE, then: 'é'.repeat(200) }] }), /too long for one line/)
  const it = (ended, step) => ({ what: 'It is interrupted', ended, ...(step ? { step } : {}) })
  assert.match(no({ situations: [it('step', 's9')] }), /ended in s9, which isn’t a step/)
  assert.match(no({ situations: [it('step')] }), /doesn’t say which step/); assert.match(no({ situations: [it('find_out')] }), /doesn’t say which step/)
  assert.match(no({ situations: [it('question')] }), /you asked none/); assert.equal(no({ situations: [it('question')] }, true), '')
  assert.match(no({ situations: [it('wont')] }), /no line there says so/)
  assert.match(no({ situations: [it('wont', 's2')], wont: [NO] }), /no line there says so/)
  assert.equal(no({ situations: [it('step', 's1'), it('find_out', 's2'), it('wont')], wont: [NO] }), '')
  assert.deepEqual([lines.input.wrong.maxItems, lines.input.wont.maxItems], [3, 3])
  assert.ok(lines.input.situations.items.required.includes('ended'))
})

test('lines come back with their steps, and are refused only where they say two things', () => {
  const p = plan(steps, { wrong: [LATE], wont: [NO] }), read = lines.stepsOf(p).map(lines.told), take = (steps_, lists = {}, was = p) => {
    const given = lines.given(was, steps, steps_, lists), refs = lines.carry(was.refs, steps, given)
    return { refs, no: lines.refuses(steps, refs, given), what: lines.all({ refs }).map(l => [l.list, l.step, l.what]) }
  }
  assert.deepEqual([take(read).refs, take(read).no], [p.refs, undefined], 'copied back, nothing changes, not even the order')
  assert.deepEqual(take([{ id: 's1' }, { id: 's2' }]).refs, p.refs, 'left out, they stay')
  assert.equal(lines.stale(p, read), undefined); assert.equal(lines.stale(undefined, [{ title: 'New', status: 'waiting' }]), undefined)
  assert.match(lines.stale(p, [read[0], { ...read[1], status: 'running' }]), /“Step s2” as running\. Use voyage_step/)
  const other = { what: 'It is late', then: 'You are told.' }
  assert.deepEqual(take([read[0], { ...read[1], wrong: [other] }]).what, [['wont', 's1', NO.what], ['wrong', 's2', other.what]])
  assert.deepEqual(take([{ ...read[0], wont: [] }, read[1]]).what, [['wrong', 's2', LATE.what]])
  // Beside a whole list: the same words are one thing said twice, and other words are refused.
  assert.equal(take(read, { wrong: [LATE], wont: [NO] }).no, undefined)
  assert.match(take(read, { wrong: [{ ...LATE, then: 'Nothing is kept.' }] }).no, /“Step s2” has other lines under wrong.*one of the two\. Nothing was recorded/)
  assert.match(take(read, { wont: [] }).no, /“Step s1” has other lines under wont/)
  assert.deepEqual(take([read[0], { id: 's2' }], { wrong: [{ ...LATE, what: 'Other' }] }).no, undefined)
  assert.match(take([{ ...read[0], wrong: [1, 2, 3].map(n => ({ ...other, what: 'No ' + n })) }, read[1]]).no, /more than 3 lines under wrong/)
  assert.match(take([read[0], { ...read[1], wrong: [{ ...other, then: 'é'.repeat(200) }] }]).no, /too long for one line/)
})

test('a plan keeps room for a hold, and one that was longer before can stay but not grow', () => {
  const wide = n => plan([step('s1', { outcome: 'x'.repeat(n) })]), fits = wide(2700), full = wide(3200)
  assert.equal(lines.crowded(V, fits), undefined)
  assert.match(lines.crowded(V, full), /^This plan is \d+ bytes too long/)
  assert.equal(lines.crowded(V, full, full), undefined); assert.match(lines.crowded(V, wide(3201), full), /too long/)
  // Neither how its steps stand nor what is on hold counts, as marking a step must never be refused for this.
  const held = [{ ...full.body.steps[0], status: 'held' }]
  assert.equal(lines.crowded(V, { refs: hold.carry([], held, { s1: 'Waits.' }), body: { steps: held } }, full), undefined)
})

test('a question put off has to be where the owner sees it, in the same words', () => {
  const p = plan([step('s1', { outcome: 'Engineer first settles who can open the lab, then you open it.' })], { wont: [{ ...NO, what: 'Send texts' }] })
  assert.equal(lines.unseen([], p, []), undefined)
  assert.equal(lines.unseen(['Who can open the lab?', 'send  TEXTS'], p, []), undefined)
  assert.equal(lines.unseen(['When does it end?'], p, ['When does it end?']), undefined)
  assert.equal(lines.unseen(['Who can open the lab?', 'When does it end?'], p, ['Something else?']), 'When does it end?')
  assert.equal(lines.unseen(['Who can open the la'], p, []), 'Who can open the la', 'a part of a word is not the same words')
})

const world = t => { const base = fs.realpathSync(fs.mkdtempSync(join(tmpdir(), 'plan-lines-'))); t.after(() => fs.rmSync(base, { recursive: true, force: true })); return worlds(base, V)({ asked: false }) }
// A plan recorded with these lines, as voyage_plan leaves it. `quiet` asks nobody, as another program's would.
async function write(w, titles, given, quiet) {
  w.plan(V, titles, { ask: !quiet, over: true, lines: given }); await w.app.idle(); await w.app.idle()
}
const press = async (w, action) => { w.app.host.act({ action, question: w.quiz().approval.open }, V); await w.app.idle(); await w.app.idle() }

test('one changed line needs the owner’s approval again, for its own step only', async t => {
  const w = await world(t), LINES = { wrong: [LATE], wont: [NO] }, titles = ['Write it', 'Send it']; conversation(w.app.host)
  await write(w, titles, LINES); await press(w, 'approve')
  const ok = () => { const all = w.entries(), now = all.findLast(x => x.kind === 'plan'), yes = approves(all, w.app.sitting.pressed); return now.body.steps.map(s => yes(s)) }
  assert.deepEqual([ok(), w.quiz().approval.open], [[true, true], undefined])
  await write(w, titles, LINES, true)
  assert.deepEqual([ok(), w.quiz().approval.open], [[true, true], undefined], 'the same lines again are the same plan')
  const SLOW = { ...LATE, what: 'It is slow' }
  await write(w, titles, { ...LINES, wrong: [LATE, SLOW] }, true); await press(w, 'approve')
  await write(w, titles, { ...LINES, wrong: [SLOW, LATE] }, true)
  assert.deepEqual([ok(), w.quiz().approval.open], [[true, true], undefined], 'nor are they another in another order')
  await write(w, titles, LINES, true); await press(w, 'approve')
  for (const given of [{ ...LINES, wrong: [{ ...LATE, then: 'Nothing is kept.' }] }, { wont: [NO] }, { ...LINES, wrong: [LATE, { ...LATE, what: 'It is slow' }] }]) {
    await write(w, titles, given, true)
    assert.deepEqual(ok(), [true, false]); assert.ok(w.quiz().approval.open)
    const p = planned(w.entries(), w.app.sitting.pressed)
    assert.deepEqual([p.steps.map(s => s.ok), p.steps[1].from.id], [[true, false], w.entries().findLast(x => x.kind === 'plan').id], 'and it is given out again from there')
    // What they had, for What changed.
    assert.deepEqual(w.quiz().approval.from[1].lines, [{ list: 'wrong', what: LATE.what, then: LATE.then }])
    await write(w, titles, LINES, true)
  }
})

test('a plan from before this is approved, shown and compared as it was', async t => {
  const w = await world(t); conversation(w.app.host); w.plan(V, ['Write it', 'Send it']); await w.app.idle(); await press(w, 'approve')
  const all = w.entries(), now = all.findLast(x => x.kind === 'plan')
  assert.equal(still(all, now, { body: now.body }), true); assert.ok(now.body.steps.every(approves(all, w.app.sitting.pressed)))
  assert.deepEqual(lines.stepsOf(now), now.body.steps)
  // Lines that are new to it are for the owner to approve.
  assert.equal(still(all, now, plan(now.body.steps, { wont: [NO] })), false)
})

test('what changed names each line and its list, and the order only where that changed', () => {
  const out = fs.mkdtempSync(join(tmpdir(), 'plan-lines-page-'))
  try {
    require('node:child_process').execFileSync('tsc', ['--strict', '--target', 'es2022', '--module', 'commonjs', '--skipLibCheck', '--rootDir', 'workspace', '--outDir', out, 'workspace/components/plan-approval.ts'], { cwd: join(__dirname, '../..'), stdio: 'inherit' })
    const { approvalHTML, samePlan } = require(join(out, 'components/plan-approval.js')), { planLinesHTML, cardLinesHTML } = require(join(out, 'components/plan-lines.js'))
    const of = given => lines.stepsOf(plan(steps, given)), base = of({ wrong: [LATE], wont: [NO] })
    const rows = (from, to) => [.../<ul data-approve-changes>(.*?)<\/ul>/s.exec(approvalHTML({ covers: [], open: 've_1', revised: true, from }, to, V))[1].matchAll(/<li>(.*?)<\/li>/gs)].map(m => m[1].replace(/<small>/g, ' | ').replace(/<[^>]+>/g, ''))
    const next = given => { const to = of(given); assert.equal(samePlan(base, to), false); return rows(base, to) }
    assert.deepEqual(next({ wrong: [{ ...LATE, then: 'Nothing is kept.' }], wont: [NO] }), ['Changed in “If something goes wrong” It fails halfway | Nothing is kept. | Was: Those already sent stay sent.'])
    assert.deepEqual(next({ wrong: [LATE], wont: [NO, { step: 's2', what: 'Send texts', then: 'They cost money.' }] }), ['New in “What this won’t do” Send texts | They cost money.'])
    assert.deepEqual(next({ wrong: [LATE] }), ['Dropped in “What this won’t do” Send it by post | Email only for now.'])
    assert.deepEqual(next({ wrong: [{ ...LATE, step: 's1' }], wont: [NO] }), ['Which step a line belongs to'])
    // Another line above it, or one that takes its place, is never said to have been it.
    const SLEEPS = { step: 's2', what: 'The Mac sleeps', then: 'It goes on later.' }, NEW = 'New in “If something goes wrong” The Mac sleeps | It goes on later.', CHANGED = 'Changed in “If something goes wrong” It fails halfway | Nothing is kept. | Was: Those already sent stay sent.'
    assert.deepEqual(next({ wrong: [SLEEPS, { ...LATE, then: 'Nothing is kept.' }], wont: [NO] }), [NEW, CHANGED])
    assert.deepEqual(next({ wrong: [SLEEPS], wont: [NO] }), [NEW, 'Dropped in “If something goes wrong” It fails halfway | Those already sent stay sent.'])
    // The same thing on two steps: each is compared with its own.
    const both = (a, b) => of({ wrong: [{ ...LATE, step: 's1', then: a }, { ...LATE, then: b }] })
    assert.deepEqual(rows(both('One.', 'Two.'), both('Three.', 'Two.')), ['Changed in “If something goes wrong” It fails halfway | Three. | Was: One.'])
    assert.deepEqual(rows(both('One.', 'Two.'), both('Three.', 'Four.')), ['Changed in “If something goes wrong” It fails halfway | Three. | Was: One.', 'Changed in “If something goes wrong” It fails halfway | Four. | Was: Two.'])
    const two = of({ wrong: [LATE, { ...LATE, what: 'It is slow' }] }), turned = two.map(s => ({ ...s, ...(s.lines ? { lines: [...s.lines].reverse() } : {}) }))
    assert.equal(samePlan(two, turned), true); assert.equal(lines.moved(two[1], turned[1]), false); assert.equal(lines.moved(two[1], base[1]), true)
    assert.deepEqual(rows(base, [...base].reverse()), ['The order of the steps'])
    assert.equal(rows(base, lines.stepsOf(plan([steps[0], { ...steps[1], outcome: 'Other.' }], { wrong: [LATE], wont: [NO] }))).length, 1, 'only the step')
    // On a step they accepted, only what changed: its lines alone, or its two wordings and then its lines.
    const { rewordedHTML, relinedHTML } = require(join(out, 'components/plan-lines.js')), pair = lines.stepsOf(plan(steps, { wrong: [LATE, { ...LATE, what: 'It is slow' }] }))[1], swapped = { ...pair, lines: [...pair.lines].reverse() }
    const [, once] = of({ wrong: [LATE] }), [, then] = of({ wrong: [{ ...LATE, then: 'Nothing is kept.' }] }), plain = html => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim(), ROW = 'Changed in “If something goes wrong” It fails halfway Nothing is kept. Was: Those already sent stay sent.'
    assert.equal(plain(rewordedHTML(once, then)), ROW); assert.equal(plain(relinedHTML(once, then)), ROW); assert.equal(rewordedHTML(pair, swapped), ''); assert.equal(relinedHTML(undefined, then), '')
    assert.equal(plain(rewordedHTML({ ...once, title: 'Post it' }, then)), `When you accepted it Post it Now Step s2 ${ROW}`)
    assert.equal(plain(rewordedHTML({ title: 'Post it' }, steps[1])), 'When you accepted it Post it Now Step s2 s2 is there.', 'one kept without its lines says nothing of them')
    // Drawn as they are, in step order, with no step named. A plan without any gains nothing.
    const evil = lines.stepsOf(plan(steps, { wrong: [{ ...LATE, what: '<img src=x>' }] }))
    for (const draw of [planLinesHTML, cardLinesHTML]) {
      assert.equal(draw(steps), ''); assert.ok(!draw(evil).includes('<img')); assert.ok(!draw(base).includes('s2'))
      assert.ok(draw(base).indexOf('If something goes wrong') < draw(base).indexOf('What this won’t do')); assert.ok(!draw(evil).includes('What this won’t do'))
    }
  } finally { fs.rmSync(out, { recursive: true, force: true }) }
})

test('whoever takes the step is told its lines, and the history has them in words', () => {
  const [, two] = lines.stepsOf(plan(steps, { wrong: [LATE] }))
  assert.deepEqual(lines.told(two), { ...steps[1], wrong: [{ what: LATE.what, then: LATE.then }] })
  assert.deepEqual(lines.told(steps[0]), steps[0])
  assert.deepEqual(lines.said(two.lines), ['If something goes wrong: It fails halfway. Those already sent stay sent.'])
})
