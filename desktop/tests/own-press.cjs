'use strict'
// node --test desktop/tests/own-press.cjs. Every place that says what the owner did, with an answer under their name that
// was no press of theirs (`people` in acceptance.cjs), and with a crew member's. Neither is ever said to be theirs.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { join } = require('node:path')
const { execFileSync } = require('node:child_process')
const { quiz, conversation: talk } = require('./fixtures/quiz-journal.cjs')
const { world, base, V } = require('./fixtures/quiz-world.cjs')
const { people } = require('../acceptance.cjs')
const { today } = require('../attention.cjs')

const out = join(base, 'drawn')
execFileSync('tsc', ['--strict', '--target', 'es2022', '--module', 'commonjs', '--skipLibCheck', '--outDir', out, 'workspace/components/journal.ts', 'workspace/components/own-cards.ts'], { cwd: join(__dirname, '../..'), stdio: 'inherit' })
const page = require(join(out, 'components/journal.js')), { quizHTML } = require(join(out, 'components/quiz.js')), { cardParts, ownCardHTML } = require(join(out, 'components/own-cards.js'))
const read = html => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')
const THEIRS = /\b(You (approved|asked|answered|accepted|sent|changed|chose|decided|skipped)|Your (answer|decision)|Accepted by you)\b/, at = '2026-12-24T18:00:00Z'

// The places, by name, from a world's own records.
function places(w, t) {
  const view = w.app.view(), pressed = w.app.sitting.pressed, who = people(pressed), by = x => ({ level: 'recorded', by: who.by(x), agent: x.caller.startsWith('agent:'), at, ...(who.outside(x) ? { outside: true } : {}) })
  const last = w.entries().findLast(x => x.body.status === 'resolved'), v = { ...view, read: at, revision: 1, partial: false, omitted: 0, sitting: {},
    decided: view.decided.map(d => ({ ...d, ...by(w.entries().find(x => x.id === d.entry)) })) }
  const work = more => ({ entry: 'w', step: 's1', holder: { role: 'engineer' }, level: 'recorded', by: 'first-mate', agent: true, at, checks: [], handback: { entry: 'h', outcome: 'Done.', claims: [], commits: [], refs: [], level: 'recorded', by: 'engineer', agent: true, at, ...more?.handback }, ...more?.a })
  const step = a => ({ ...v, steps: [{ id: 's1', title: 'Send it', status: 'done', level: 'recorded', by: 'first-mate', agent: true, at, assignment: a }] })
  const took = { acceptedBy: who.by(last), judgment: 'Fine.', ...(who.own(last) ? { own: true } : {}), ...by(last) }
  const cards = t.thread.map((i, k) => { const card = w.app.host.card(i); return { ...i, id: i.id ?? 'm' + k, ...(card ? { card } : {}) } }), parts = cardParts(cards)
  const list = more => today({ journal: () => ({ ...v, voyages: [{ slug: V, title: 'Reminders', status: 'open' }], ...more }) })().needs.map(n => n.title + ' ' + (n.more ?? '')).join(' ')
  return {
    'the Overview': page.journalHTML(v), 'the Plan tab': page.planHTML(v), 'Questions': page.questionsHTML(v, [], view.quiz?.questions ? quizHTML(view.quiz, {}, { slug: V, title: 'Reminders' }) : ''),
    'a Voyage that is over': page.journalHTML({ ...v, quiz: undefined, voyage: { ...v.voyage, status: 'done' } }), 'the conversation’s cards': cards.filter(i => parts.has(i.id)).map(i => ownCardHTML(i, parts.get(i.id), { at: i.id, quiz: {} })).join(''),
    'an accepted result': page.stepHTML(step(work({ a: { accepted: took } })), 's1'), 'one accepted before': page.stepHTML(step(work({ a: { acceptedBefore: took } })), 's1'),
    'a result sent back': page.stepHTML(step(work({ handback: { returned: { reason: 'Again.', ...by(last) } } })), 's1'),
    'Needs you': who.own(last) || who.outside(last) ? list({ unsent: [{ key: 'k', voyage: V, kind: 'decision', name: 'Who?', ...(who.outside(last) ? { outside: true } : {}) }] }) : '',
  }
}
const call = (name, input, more) => ({ id: name, kind: 'tool', at: '2020-01-01T00:00:00Z', name: 'mcp__marlotte__' + name, input, output: '{}', ...more })
const settle = (w, id, caller, body, more) => { const n = w.entries().length + 1; w.put([...w.entries(), { id: 've_' + n, seq: n, key: 'other-' + n, voyage: V, kind: 'decision', caller, supersedes: id, recorded_at: at, ...more, body: { question: 'Q', status: 'resolved', ...body } }]) }

test('no place says the owner did what they didn’t press, and each says who did', async () => {
  for (const [caller, names] of [['person:owner', /under your name, not pressed here/i], ['agent:engineer@marlotte', /Engineer/]]) {
    const w = await world(), t = talk(w.app.host)
    t.thread.push(call('quiz_ask', { voyage: V, questions: quiz }))
    for (const id of ['ve_1', 've_2', 've_3']) settle(w, id, caller, { resolution: 'Alder' })
    await w.app.idle()
    const check = (what, named) => {
      const all = places(w, t)
      for (const [name, html] of Object.entries(all)) assert.doesNotMatch(read(html), THEIRS, `${name}, ${what}, ${caller}`)
      for (const name of named) assert.match(read(all[name]), names, `${name}, ${what}, ${caller}`)
    }
    check('a quiz', ['the Overview', 'Questions', 'a Voyage that is over', 'the conversation’s cards'])
    // Settled in an earlier quiz, only its card has it.
    w.ask(V, [{ question: 'What should it say?', choices: [{ choice: 'The time' }, { choice: 'The place' }] }]); await w.app.idle()
    check('an earlier quiz', ['the conversation’s cards'])
    if (caller !== 'person:owner') continue
    const asked = w.plan(V, ['Send it']); t.thread.push(call('voyage_plan', { voyage: V })); await w.app.idle()
    settle(w, asked, caller, { question: 'Approve this plan?', resolution: 'Ask for changes\nUse email' }, { refs: [] }); await w.app.idle()
    check('changes to a plan', ['the Overview', 'the Plan tab', 'the conversation’s cards'])
  }
})
test('what they did press is said to be theirs in the same places', async () => {
  const w = await world(), t = talk(w.app.host)
  t.thread.push(call('quiz_ask', { voyage: V, questions: quiz }), call('voyage_plan', { voyage: V }))
  for (const i of [0, 1, 2]) await w.answer(i, 0)
  w.plan(V, ['Send it']); await w.app.idle()
  w.app.host.act({ action: 'change', question: w.quiz().approval.open, words: 'Use email' }, V); await w.app.idle(); await w.app.idle()
  for (const [name, html] of Object.entries(places(w, t))) if (!['Questions', 'the Overview'].includes(name)) assert.match(read(html), /\bYou\b|by you/i, name)
})
