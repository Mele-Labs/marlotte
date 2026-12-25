'use strict'
// node --test desktop/tests/plain-marks.cjs. The crew write `code` in almost everything. Where a page can draw it, it is
// code, escaped first; where only plain text can go, the marks go; and a backtick with no partner stays as it was written.
const { test } = require('node:test'), assert = require('node:assert/strict')
require('node:module').registerHooks({ resolve: (id, context, next) =>
  next(context.parentURL?.endsWith('.ts') && id.startsWith('.') ? id + '.ts' : id, context) })
const { homeHTML, journalHTML, journalTitle, journalWaiting, railVoyage, voyageRow, questionsHTML, resultsHTML, sittingHTML, stepHTML, voyageWide, waitingIn } = require('../../workspace/components/journal.ts')
const { unmarked, worded } = require('../../workspace/design/ui.ts'), { approvalHTML } = require('../../workspace/components/plan-approval.ts')
const { ownCardHTML } = require('../../workspace/components/own-cards.ts'), { quizHTML } = require('../../workspace/components/quiz.ts')
const { words } = require('../attention.cjs'), marks = require('../marks.cjs')

const at = '2026-12-16T21:30:00Z', by = { level: 'recorded', by: 'first-mate', at }
const say = name => `${name} \`tides next <harbor>\` now`, drawn = name => `${name} <code data-coded>tides next &lt;harbor&gt;</code> now`
const plain = name => `${name} tides next &lt;harbor&gt; now`
const back = (more = {}) => ({ entry: 'h1', outcome: `${say('Result')}\n\n${say('Bullet')}`, claims: [say('Claim')], commits: [], refs: [], ...by, by: 'engineer', ...more })
const work = (more = {}) => ({ entry: 'as1', step: 's1', holder: { role: 'engineer', provider: 'claude' }, ...by, handback: back(), checks: [], ...more })
const step = (id, more = {}) => ({ id, title: say('Title ' + id), outcome: say('Outcome ' + id), role: 'engineer', status: 'waiting', ...by, ...more })
const listed = { slug: 'tides', title: say('Tides'), status: 'open', recorded: at }
const view = (more = {}) => ({ state: 'ready', read: at, revision: 1, omitted: 0, partial: false, sitting: {}, decisions: [], decided: [], voyages: [listed],
  voyage: { ...listed, goal: say('Goal') }, steps: [step('s1', { status: 'done', assignment: work() }), step('s2', { status: 'held', hold: say('Hold'), requires: ['s1'] })], ...more })
// Every one is there as code, and no backtick is left anywhere, in a name for a screen reader or in the text.
const all = (html, names, also = []) => {
  for (const name of names) assert.ok(html.includes(drawn(name)), `${name} in ${html}`)
  for (const text of also) assert.ok(html.includes(text), `${text} in ${html}`)
  assert.doesNotMatch(html, /`|<harbor>/)
}

test('a pair is code, escaped first, and nothing else of Markdown is read', () => {
  assert.equal(worded('Say `<b>` and `x`'), 'Say <code data-coded>&lt;b&gt;</code> and <code data-coded>x</code>')
  assert.equal(worded('**Bold** _not_ [here](https://x.test) # no'), '**Bold** _not_ [here](https://x.test) # no')
  for (const as of ['Run `tides', 'Run `tides\nnext` now', 'Two `` ticks']) { assert.equal(worded(as), as); assert.equal(unmarked(as), as); assert.equal(marks.unmarked(as), as) }
  for (const one of [unmarked, marks.unmarked]) assert.equal(one(say('Run')), 'Run tides next <harbor> now')
})
test('the goal, the plan, the result and what the crew say are drawn as code on every page of a Voyage', () => {
  const handoff = { from: 'first-mate', at, next: say('Next'), inFlight: [say('Flight')], questions: [say('Asks')] }
  assert.match(journalHTML(view({ handoff: { ...handoff, from: 'engineer' } })), /<details data-fold data-evidence="handoff"><summary><span>Engineer’s note to the crew<\/span>/, 'closed, under the name of who wrote it')
  all(journalHTML(view({ handoff })), ['Goal', 'Title s1', 'Outcome s1', 'Title s2', 'Outcome s2', 'Hold', 'Next', 'Flight', 'Asks'])
  all(resultsHTML(view()), ['Title s1', 'Outcome s1', 'Result', 'Bullet'], [`the work for ${plain('Title s1')}`])
  all(stepHTML(view(), 's1'), ['Title s1', 'Outcome s1', 'Result', 'Bullet', 'Claim'], ['What Engineer checked', `the work for ${plain('Title s1')}`])
  all(sittingHTML(view(), { key: 'result:as1', at: 1, of: 1, later: 0, sending: 0 }), ['Title s1', 'Outcome s1', 'Result'])
  all(homeHTML(view()), ['Title s1'])
  const accepted = work({ accepted: { ...by, by: 'owner', own: true, judgment: 'Accepted.', acceptedBy: 'owner' } })
  all(journalHTML(view({ steps: [step('s1', { status: 'done', accepted: true, assignment: accepted })] })), ['Result'])
  all(voyageWide(view(), listed, true), ['Goal'])
})
test('a Voyage’s name is drawn without its marks, wherever it stands', () => {
  const name = plain('Tides'), other = { ...listed, slug: 'warn', title: say('Warnings'), started: true, waiting: 1, oldest: { entry: 'd9', question: say('Which') } }
  const v = view({ voyages: [listed, other] }), home = homeHTML(v)
  for (const html of [journalHTML(v), home, railVoyage(listed), voyageRow(listed), journalWaiting(v)]) all(html, [], [name])
  all(home, ['Which'], [plain('Warnings')])
  assert.equal(journalTitle(v), 'Tides tides next <harbor> now', 'the title bar'); assert.equal(v.voyage.title, say('Tides'), 'as it is stored')
})
test('in the conversation: a result, a message from Marlotte, and the step their answer is about', () => {
  const { ownItemHTML } = require('../../workspace/components/own-session.ts'), page = { name: 'first-mate', title: 'First mate', state: 'idle', items: [], models: [], commands: [] }
  const draw = i => ownItemHTML({ id: 'i1', at: 1, ...i }, page, false)
  all(draw({ kind: 'tool', name: 'mcp__marlotte__voyage_report', input: { voyage: 'tides', step: 's1', result: say('Result') }, output: 'ok' }), ['Result'])
  all(draw({ kind: 'you', from: 'Marlotte', text: `“${say('Title')}” clashes with other work\n\nVoyage: Tides` }), ['Title'])
  const text = what => `I sent back a result.\n\nVoyage: ${say('Tides')}\nStep: ${say('Title')}\n\nWhat should change:\n${what}`
  all(draw({ kind: 'you', text: text('Shorter') }), ['Tides', 'Title']); all(draw({ kind: 'you', text: text('Shorter'), parts: [{ text: text('Shorter') }] }), ['Title'])
  // Their own words stay as they typed them, even ones that look like Marlotte's.
  assert.ok(draw({ kind: 'you', text: text('Step: `x`') }).endsWith('Step: `x`</div></li>')); assert.ok(draw({ kind: 'you', text: 'Step: `x`' }).includes('Step: `x`'))
})
test('what stands above the checks isn’t said again on their button', () => {
  const card = (more, sitting = {}) => resultsHTML(view({ sitting, steps: [step('s1', { status: 'done', assignment: work(more) })] })).match(/<article data-result[^]*?<\/article>/)[0]
  const button = html => html.match(/<button type="button" data-proof[^]*?<\/button>/)[0].replace(/<svg[^]*?<\/svg>/g, '').replace(/<[^>]*>/g, '')
  const his = { ...by, by: 'owner', agent: false }, accepted = card({ acceptedBefore: { ...his, own: true, judgment: 'Accepted.', acceptedBy: 'owner' } }), sent = card({ before: [back({ entry: 'h0', returned: { ...his, reason: 'Shorter' } })] })
  for (const [html, what] of [[accepted, 'you accepted it'], [sent, 'you sent it back']]) {
    assert.equal(html.split('Changed after ' + what).length, 2, what); assert.equal(button(html), 'Engineer reported 1 check · No separate check is recorded')
  }
})
test('one backtick alone is shown as it was written', () => {
  const v = view({ voyage: { ...listed, goal: 'Run `tides <harbor>' }, steps: [step('s1', { title: 'Fix `tides', outcome: 'One ` more', status: 'done', assignment: work({ handback: back({ outcome: 'Ran `it', claims: ['Saw `it'] }) }) })] })
  for (const [html, as] of [[journalHTML(v), ['Run `tides &lt;harbor&gt;', 'Fix `tides', 'One ` more']], [resultsHTML(v), ['Fix `tides', 'One ` more', 'Ran `it']], [stepHTML(v, 's1'), ['Saw `it']]])
    for (const text of as) assert.ok(html.includes(text), text)
})
test('a plan to approve, what changed in it and its card in the conversation', () => {
  const steps = [step('s1'), step('s2')], a = { covers: [], open: 'p1', first: { n: 1, title: say('Title s1'), role: 'engineer' } }
  all(approvalHTML(a, steps, 'tides'), ['Title s1'], ['Approve this plan?'])
  all(approvalHTML({ ...a, revised: true, begun: [say('Begun')], undecided: [say('Open')], skipped: [{ question: say('Skipped'), recommended: say('Best') }],
    from: [step('s1', { title: say('Old'), outcome: say('Before') })] }, steps, 'tides'), ['Title s1', 'Old', 'Before', 'Outcome s1', 'Title s2', 'Begun', 'Open', 'Skipped', 'Best'])
  const card = { voyage: 'tides', title: say('Tides'), state: 'open', plan: { steps, approval: a } }
  all(ownCardHTML({ id: 'c1', kind: 'tool', name: 'mcp__marlotte__voyage_plan', at: 1, input: {}, card }, ['plan'], { at: '', quiz: {} }), ['Title s1', 'Outcome s1', 'Title s2', 'Outcome s2'])
})
test('a question, its choices, why, what is recommended and the answers so far', () => {
  const ask = (n, more) => ({ entry: 'q' + n, question: say('Question ' + n), why: say('Why ' + n), reason: say('Reason ' + n), choices: [{ choice: say('Choice ' + n), about: say('About ' + n), recommended: true }], ...more })
  const quiz = { id: 'z', questions: [ask(1), ask(2)], answers: [{ pick: 0, words: say('Mine'), state: 'recorded' }, null] }, of = { slug: 'tides', title: say('Tides') }
  all(quizHTML(quiz, {}, of), ['Question 1', 'Choice 1', 'Mine', 'Question 2', 'Why 2', 'Reason 2', 'Choice 2', 'About 2'], [`Change: ${plain('Question 1')}`])
  all(quizHTML({ ...quiz, answers: [quiz.answers[0], { skipped: true }] }, {}, of), ['Question 1', 'Mine', 'Question 2', 'Choice 2'])
  // What they typed is theirs, and is there to be changed as they typed it.
  assert.ok(quizHTML(quiz, { at: 0, from: 1 }, of).includes('>Mine `tides next &lt;harbor&gt;` now</textarea>'))
  const asked = { ...by, entry: 'd1', seq: 1, question: say('Ask') + '\n' + say('More'), options: [say('Yes') + '\n' + say('Means'), 'No'], recommendation: say('Yes') + '\n' + say('Because'), waiting: 'owner' }
  const html = questionsHTML(view({ decisions: [asked] }), ['d1'])
  for (const name of ['Ask', 'More', 'Yes', 'Means', 'Because']) assert.ok(html.includes(drawn(name)), name)
  // The answer that is sent is the option as it was asked.
  assert.ok(html.includes('value="Yes `tides next &lt;harbor&gt;` now"'))
  const ruled = { ...by, entry: 'd2', seq: 2, question: say('Ruled'), resolution: say('Yes'), answer: { choice: say('Yes'), words: say('Note') } }
  all(journalHTML(view({ decided: [ruled] })), ['Ruled', 'Yes', 'Note'])
})
test('checks the crew member reported are said to be theirs alone, and never look passed', () => {
  const button = a => resultsHTML(view({ steps: [step('s1', { status: 'done', assignment: work(a) })] })).match(/<button type="button" data-proof[^]*?<\/button>/)[0]
  const text = html => html.replace(/<svg[^]*?<\/svg>/g, '').replace(/<[^>]*>/g, ''), glyph = html => html.match(/<svg[^]*?<\/svg>/)[0]
  const run = { command: 'npm test', exit: 0, candidate: 'c'.repeat(40), ranBy: 'inspector', independent: true, refs: [], ...by }
  const claims = button({ handback: back({ claims: ['a', 'b', 'c', 'd'] }) }), one = button({}), none = button({ handback: back({ claims: [] }) })
  assert.equal(text(claims), 'Engineer reported 4 checks · No separate check is recorded'); assert.equal(text(one), 'Engineer reported 1 check · No separate check is recorded')
  assert.equal(text(none), 'No checks recorded')
  for (const html of [claims, one, none]) assert.doesNotMatch(html, /data-proof="|passed/)
  const passed = button({ handback: back({ commits: ['c'.repeat(40)] }), checks: [run] })
  assert.match(text(passed), /^1 check passed/); assert.match(passed, /data-proof="good"/); assert.doesNotMatch(passed, /reported 1|Nobody else/)
  assert.equal(glyph(claims), glyph(none)); assert.notEqual(glyph(claims), glyph(passed))
})
test('a Mac notice has the words and not the marks, and a waiting row keeps its name as it is stored', () => {
  const need = { id: 'q1', key: 'q1', title: say('Which'), kind: 'question', name: 'Tides', stuck: [], voyage: 'tides' }
  assert.equal(words([need], false, 1).title, 'Which tides next <harbor> now')
  assert.ok(waitingIn(view()).some(w => w.name === say('Title s1')))
})
test('a result cut short in a waiting row ends in an ellipsis, never in a full stop and one', () => {
  const outcome = 'x'.repeat(155) + ' end. And then much more was said.', v = view({ steps: [step('s1', { status: 'done', assignment: work({ handback: back({ outcome }) }) }), step('s2')] })
  assert.match(journalHTML(v), /<p data-step-outcome>x+ end…<\/p>/); assert.doesNotMatch(journalHTML(v), /\.…/)
})

test('a goal written where a name goes is drawn cut at a word, and kept whole', () => {
  const { shortName } = require('../../workspace/design/ui.ts'), title = 'Add a week view: tides week <harbor> prints seven days worked out from today, with each tide 50 minutes later'
  assert.equal(shortName(title), 'Add a week view: tides week <harbor> prints seven days worked out from today…')
  assert.equal(shortName('x'.repeat(80)), 'x'.repeat(80))
  assert.equal(shortName('x'.repeat(90)), 'x'.repeat(80) + '…')
  assert.equal(shortName('Takes the first high tide', '…', 22), 'Takes the first high…')
  const html = journalHTML(view({ voyages: [{ ...listed, title }], voyage: { ...listed, title } })), head = /<h1 id="journal-title"[^>]*>[^<]*<\/h1>/.exec(html)[0]
  assert.match(head, /title="[^"]*50 minutes later">Add a week view: .* from today…</)
})

test('a command’s row has the whole command in one piece', () => {
  const { commandHTML } = require('../../workspace/components/actions.ts')
  assert.equal(commandHTML('git log --oneline -4 $B; git worktree remove --force "$d" 2>&1 | tail -4'), '<code data-cmd>git log --oneline -4 $B; git worktree remove --force &quot;$d&quot;</code>')
})

test('the host is told to keep a Voyage as the owner goes into it, once, and again if it couldn’t', async () => {
  const { goings } = require('../../workspace/browser/going.ts'), settle = () => new Promise(setImmediate)
  let told = 0, can = true
  const going = goings(() => { told++; return can }), at = async (out, on) => { going.to(out, on); await settle(); return told }
  assert.deepEqual([await at(false, 'a'), await at(false, 'a'), await at(true, ''), await at(false, 'a')], [1, 1, 1, 1])
  // One pressed is kept by the press. Pressed and not opened, the one on show is told again.
  going.voyage('b', [])(true)
  assert.equal(await at(false, 'b'), 1)
  going.voyage('a', [])(false)
  assert.equal(await at(false, 'b'), 2)
  can = false
  assert.deepEqual([await at(false, 'c'), await at(false, 'c')], [3, 4])
  // Starting a new one is in none.
  assert.equal(await at(false, ''), 4)
  // Pressed inside the one on show while another opens: that is told, the other never opens, and it is still the one kept.
  can = true; await at(false, 'c'); const opens = going.voyage('d', [])
  assert.equal(await at(false, 'c'), 6); assert.equal(opens(true), false); assert.equal(await at(false, 'c'), 6)
})
