'use strict'
// node --test desktop/tests/handover-words.cjs. What a plan row and Home say of whoever does a step (handover.cjs).
const { test, after } = require('node:test'), assert = require('node:assert/strict')
const fs = require('node:fs'), { tmpdir } = require('node:os'), { join } = require('node:path'), { execFileSync } = require('node:child_process')
const out = fs.mkdtempSync(join(tmpdir(), 'handover-words-'))
after(() => fs.rmSync(out, { recursive: true, force: true }))
execFileSync('tsc', ['--strict', '--target', 'es2022', '--module', 'commonjs', '--skipLibCheck', '--outDir', out, 'workspace/components/journal.ts', 'workspace/components/own-cards.ts', 'workspace/components/own-said.ts', 'workspace/application/attention.ts'], { cwd: join(__dirname, '../..'), stdio: 'inherit' })
const { named, KINDS } = require('../step-needs.cjs'), { today } = require('../attention.cjs'), { attention } = require(join(out, 'application/attention.js'))
const page = require(join(out, 'components/journal.js')), { ownCardHTML } = require(join(out, 'components/own-cards.js'))
// As the app draws them: what waits is read from the one list, which is made of the same journal.
const drawn = draw => (v, ...more) => { attention.take({ gone: {}, unchecked: [], settings: {}, ...today({ journal: () => v })() }); try { return draw(v, ...more) } finally { attention.take(undefined) } }
const journalHTML = drawn(page.journalHTML), homeHTML = drawn(page.homeHTML)
const plain = html => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')
const view = (step, asking = []) => ({ state: 'ready', voyage: { slug: 'v', title: 'Tides', status: 'open', through: 3 }, steps: [{ id: 's1', title: 'Send it', outcome: 'It arrives.', role: 'engineer', status: 'waiting', entry: 'p', caller: 'agent:first-mate', ...step }, { id: 's2', title: 'Other', outcome: 'Y', status: 'waiting', entry: 'p', caller: 'agent:first-mate' }],
  revision: 1, earlier: [], decided: [], decisions: [], resolved: [], records: [], conflicts: [], voyages: [{ slug: 'v', title: 'Tides', status: 'open', started: true }], asking })
const NOW = /<section data-now[ =][\s\S]*?<\/section>/
const row = hand => plain(journalHTML(view({ status: hand.status ?? 'waiting', hand: { role: 'engineer', ...hand } })).match(/<article[^>]*data-step="s1"[\s\S]*?<\/article>/)[0])

test('a result says which files an earlier one has just the same, by the step he knows it by', () => {
  const by = { entry: 'p', caller: 'agent:first-mate', at: '2026-12-16T21:30:00Z' }, file = { path: 'b.txt', kind: 'added', added: 1, deleted: 0, lines: ['+b'] }
  const shown = as => page.stepHTML(view({ assignment: { ...by, step: 's1', holder: { role: 'engineer' }, checks: [], handback: { ...by, entry: 'h', seq: 2, outcome: 'Done.', claims: [], commits: [], refs: [], work: { files: [file], ...(as ? { as } : {}) } } } }), 's1')
  assert.match(plain(shown([{ title: 'Pick a <sound>', files: ['b.txt'] }])), /b\.txt is the same in “Pick a &lt;sound&gt;”, which you haven’t accepted\./)
  assert.match(plain(shown([{ title: 'Pick a sound', files: ['b.txt', 'c.txt'] }])), /b\.txt, c\.txt are the same in/)
  assert.match(plain(shown([{ title: 'Pick a sound', files: [] }])), /A few lines are also in “Pick a sound”, which you haven’t accepted\. That doesn’t hold this one back\./)
  const few = (...titles) => plain(shown([{ title: 'Pick a tune', files: ['b.txt'] }, ...titles.map(title => ({ title, files: [] }))]))
  assert.match(few('X', 'Y'), /b\.txt is the same in “Pick a tune”, which you haven’t accepted\. A few lines are also in “X” and “Y”, which you haven’t accepted\. That doesn’t hold this one back\./)
  assert.match(few('X', 'Y', 'Z'), /A few lines are also in “X”, “Y” and “Z”, which you haven’t accepted\. That doesn’t hold this one back\./)
  assert.match(few(undefined), /A few lines are also in work you haven’t accepted\. That doesn’t hold this one back\./)
  assert.match(few(undefined, 'X'), /A few lines are also in “X” and other work, which you haven’t accepted\. That doesn’t hold this one back\./)
  assert.equal(few('X', 'Y', 'Z').match(/A few lines/g).length, 1)
  assert.doesNotMatch(shown(), /data-work-as/)
})
test('a result that no files were kept for says what Accept does, on its step and its card, and claims no more than is known', () => {
  const by = { entry: 'p', caller: 'agent:first-mate', at: '2026-12-16T21:30:00Z' }, unkept = '~/tides/.claude/worktrees/engineer-0a1b2c3d<b>'
  const of = (work, more, back) => view({ assignment: { ...by, step: 's1', holder: { role: 'engineer' }, checks: [], handback: { ...by, entry: 'h', seq: 2, outcome: 'Done.', claims: [], commits: [], refs: [], work, ...back }, ...more } })
  const step = v => page.stepHTML(v, 's1'), card = v => drawn(page.resultsHTML)(v)
  const MAY = 'If it changed any, they are in the project itself already, or may be in <code>~/tides/.claude/worktrees/engineer-0a1b2c3d&lt;b&gt;</code>.'
  for (const draw of [step, card]) {
    const html = draw(of({ unkept })), at = html.indexOf('<p data-work-unkept>Marlotte has no files for this result, so accepting it puts none into the project.</p>')
    assert.ok(at > 0 && html.includes(`<p class="journey-note">${MAY} Ask First mate if you’re unsure.</p>`), html); assert.equal(html.split('data-work-unkept').length, 2)
    const press = html.indexOf('data-sitting-action'); assert.ok(press < 0 || at < press)
    for (const work of [undefined, { files: [] }, { missing: true }]) assert.doesNotMatch(draw(of(work)), /data-work-unkept/)
  }
  const yes = step(of({ unkept }, { accepted: { ...by, by: 'owner', acceptedBy: 'owner', own: true, judgment: 'Accepted.' } }))
  assert.match(yes, /<p data-work-unkept>Marlotte had no files for this result, so it put none into the project\.<\/p>/); assert.ok(yes.includes(MAY + '</p>')); assert.doesNotMatch(yes, /accepting it|Ask First mate/)
  assert.doesNotMatch(step(of({ unkept }, {}, { returned: { ...by, by: 'owner', own: true, reason: 'Again.' } })), /accepting it|it put none/)
  for (const [work, says] of [[{ files: [] }, 'No files changed.'], [{ missing: true }, 'can’t be read on this Mac now']]) assert.ok(step(of(work)).includes(says))
})
test('a result he sent back stays on Results with his words, and its step never says that it wasn’t started', () => {
  const by = { entry: 'p', caller: 'agent:first-mate', at: '2026-12-16T21:30:00Z' }, returned = { ...by, by: 'owner', agent: false, own: true, reason: 'Say it <b>twice</b>.' }
  const sent = (more, a) => view({ assignment: { ...by, step: 's1', holder: { role: 'engineer' }, checks: [], handback: { ...by, entry: 'h', seq: 2, outcome: 'It is said.', claims: [], commits: [], refs: [], returned }, ...a }, ...more })
  const v = sent({ status: 'queued', hand: { role: 'engineer', state: 'giving' } }), html = drawn(page.resultsHTML)(v)
  assert.match(plain(html), /Send it .*Asked for It arrives\. What came of it It is said\..*Say it &lt;b&gt;twice&lt;\/b&gt;\. The next result will show here\./)
  assert.doesNotMatch(html, /data-sitting-action|data-return-open|data-proof="bad"/); assert.equal(plain(html).match(/[Ss]ent (it )?back/g).length, 1)
  assert.match(html, /data-proof data-open-step="s1"[^>]*>(?:(?!<\/button>)[\s\S])*No checks recorded<\/span>/)
  // A check of it that failed is still marked.
  assert.match(drawn(page.resultsHTML)(sent({ status: 'queued' }, { failed: { ...by, ranBy: 'engineer', other: false } })), /data-proof="bad"/)
  assert.ok(page.tabsIn(v).some(t => t.tab === 'results'))
  assert.match(plain(journalHTML(v)), /Starting/)
  const paused = plain(journalHTML(sent({ status: 'waiting' })).match(/<article[^>]*data-step="s1"[\s\S]*?<\/article>/)[0])
  assert.equal(paused.match(/Sent back/g).length, 1); assert.match(journalHTML(sent({ status: 'waiting' })), /data-tone="quiet"[^>]*>(?:(?!<\/article>)[\s\S])*Sent back/); assert.doesNotMatch(paused, /Not started|In progress/)
  // Nor is the Voyage said to be running, on its card and in the sidebar, whether it is the one read whole or not.
  const listed = { slug: 'v', title: 'Tides', status: 'open', recorded: by.at, started: true, activity: { running: 1, done: 0, total: 2, held: 0 }, back: 1 }
  for (const read of [v, sent({ status: 'running' }), { ...v, voyage: { ...v.voyage, slug: 'other' } }]) {
    const card = plain(page.voyageCard(read, listed, true, '')) + plain(page.railVoyage(listed, false, read))
    assert.match(card, /Sent back.*Tides.*Sent back/); assert.doesNotMatch(card, /[Rr]unning|Activity unknown/)
  }
  // With another step running it still says that one does.
  assert.match(plain(page.voyageCard({ ...v, voyage: { ...v.voyage, slug: 'other' } }, { ...listed, activity: { ...listed.activity, running: 2 } }, true, '')), /Sent back 1 running/)
  // Reworded since, it waits for his word on the new words, and did start with it.
  const from = [{ id: 's1', title: 'Send it', outcome: 'It arrives soon.' }, { id: 's2', title: 'Other', outcome: 'Y' }], asked = more => plain(journalHTML({ ...sent({ status: 'waiting' }), sitting: {}, quiz: { approval: { covers: [], open: 'p', revised: true, from, ...more } } }))
  assert.match(asked({}), /None of this has started\./); assert.match(asked({ redone: true }), /Approve these changes\?/); assert.doesNotMatch(asked({ redone: true }), /None of this has started|Already started/)
  // One that was started or accepted before is done again, which they are told before they approve it.
  assert.match(asked({ again: ['Send it'] }), /Once you approve, “Send it” will be done again\./); assert.doesNotMatch(asked({ again: ['Send it'] }), /None of this has started/)
  // Sent back by another program, its row has Start.
  assert.match(page.planHTML ? page.planHTML(sent({ status: 'waiting', hand: { role: 'engineer', state: 'still', start: 'v ve_1 s1' } })) : journalHTML(sent({ status: 'waiting', hand: { role: 'engineer', state: 'still', start: 'v ve_1 s1' } })), /Nobody is working on this\.[\s\S]*data-quiz-press="start"/)
  // Under way again, it is theirs and no longer without anyone.
  assert.doesNotMatch(plain(homeHTML(sent({ status: 'running', hand: { role: 'engineer', state: 'working' } }))), /no current assignment/)
  // With a new result it is that one which waits, and once accepted only that is listed.
  assert.doesNotMatch(plain(drawn(page.resultsHTML)(sent({ status: 'running', accepted: true }, { accepted: { ...by, acceptedBy: 'owner', own: true, judgment: 'Accepted.' } }))), /The next result will show here/)
})
test('a step that stands still says why and needs the owner, and one that goes on doesn’t', () => {
  for (const [hand, words, needs] of [
    [{ state: 'giving' }, /Starting/, false],
    [{ state: 'ready', start: 'v ve_1 s1' }, /Engineer It arrives\. Start The steps after it start when it’s their turn\. .*Ready to start/, false],
    [{ state: 'working', status: 'running' }, /In progress/, false],
    [{ state: 'queued', status: 'queued' }, /Engineer gets this when it finishes what it’s doing\. .*Queued/, false],
    [{ state: 'queued', status: 'queued', after: 'Pick a sound' }, /Engineer does “Pick a sound” first\. .*Queued/, false],
    [{ state: 'queued', status: 'queued', after: 'Add snooze', in: 'Tide reminders', at: 'tides', stuck: true }, /Waiting for “Add snooze” in Tide reminders, which needs you\. .*Open/, false],
    [{ state: 'stopped', said: 'You’ve hit your limit.' }, /Engineer stopped before it finished\. You’ve hit your limit\./, true],
    [{ state: 'stopped', cut: true }, /You stopped Engineer before it finished\./, true],
    [{ state: 'halted', start: 'v ve_1 s1' }, /You stopped Engineer\. .*Carry on/, true],
    [{ state: 'back', start: 'v ve_1 s1' }, /You took this back from Engineer\. .*Start/, false],
    [{ state: 'not-sent', why: 'no-claude' }, /Engineer hasn’t started\. Claude Code isn’t installed on this Mac\./, true],
    [{ state: 'no-start', why: 'engine' }, /Engineer couldn’t be started\. Marlotte’s Engine didn’t take it\./, true],
    [{ state: 'nobody' }, /Nobody has started this\./, true],
    [{ state: 'unheard' }, /First mate hasn’t heard about this\./, true],
    [{ state: 'bare', bare: true, status: 'done' }, /Engineer marked this done without reporting a result\./, false],
    [{ state: 'unsure' }, /can’t tell whether Engineer has this/, true],
    [{ state: 'cannot' }, /can’t start Engineer/, true],
    [{ state: 'no-mate' }, /once First mate has started/, true],
    [{ state: 'working', status: 'running', behind: true }, /Engineer started without your uncommitted changes\./, false],
    [{ state: 'accepted', status: 'done', placed: true, branch: 'main' }, /The work is in the project, on main\./, false],
    [{ state: 'apart', status: 'done', placed: false, bring: 've_1' }, /The work isn’t in the project yet\. Put it in/, true],
    [{ state: 'apart', status: 'done', placed: false, bring: 've_1', why: 'dirty' }, /changes that aren’t committed\. Commit them first\. Try again/, true],
    [{ state: 'apart', status: 'done', placed: false, bring: 've_1', why: 'way', on: 'a.txt' }, /Your own a\.txt is in its way/, true],
    [{ state: 'apart', status: 'done', placed: false, bring: 've_1', why: 'branch', on: 'spike', to: 'main' }, /The project is on spike, and this goes into main\. Switch back first\./, true],
    [{ state: 'apart', status: 'done', placed: false, bring: 've_1', why: 'refused', on: 'Lint failed\nmore' }, /own checks stopped it: Lint failed/, true],
    [{ state: 'apart', status: 'done', placed: false, why: 'under', of: ['“Old”'] }, /also bring in “Old”, which you haven’t accepted\. Ask First mate/, true],
    [{ state: 'apart', status: 'done', placed: false, why: 'kept', of: ['“Old”'], leave: 've_1' }, /also bring in “Old”, which you’ve kept out of the project\..*Leave it out/, true],
    [{ state: 'apart', status: 'done', placed: false, bring: 've_1', why: 'lost', to: 'main', on: 'spike' }, /main, the branch it was meant for, is gone\. The project is on spike now\. Put it in spike/, true],
    [{ state: 'apart', status: 'done', placed: false, bring: 've_1', why: 'half', on: 'ENOSPC: no space left' }, /The disk is full, so some of its files are there and some aren’t\. Once there’s room, Marlotte takes out the ones that went in, then tries again\. Try again/, true],
    [{ state: 'apart', status: 'done', placed: false, bring: 've_1', leave: 've_1', why: 'unsure' }, /The work isn’t in the project\. Marlotte was stopped while putting it there, and Git no longer has the history that says whether it got in\. Put it in ?Leave it out/, true],
    [{ state: 'apart', status: 'done', placed: false, bring: 've_1', why: 'busy', on: '.git/index.lock' }, /If nothing is, delete \.git\/index\.lock\. Try again/, true],
    [{ state: 'apart', status: 'done', placed: false, bring: 've_1', why: 'copied' }, /then delete \.git\/marlotte-merge, and \.git\/index\.lock if it’s there\./, true],
    [{ state: 'under', status: 'done', placed: false, why: 'half', of: ['“Old”'] }, /This waits for “Old”, which is only partly in the project\./, false],
    [{ state: 'apart', status: 'done', placed: false, why: 'attributes', on: '.gitattributes', branch: 'main', command: 'git merge --no-ff 0123456789ab', leave: 've_1' }, /changes \.gitattributes, .* yours to merge\. On main, run this in the project: git merge --no-ff 0123456789ab Copy Leave it out/, true],
    [{ state: 'apart', status: 'done', placed: false, why: 'gone', leave: 've_1' }, /can’t find the accepted work any more/, true],
    [{ state: 'apart', status: 'done', placed: false, there: 've_1', bring: 've_1', leave: 've_1', why: 'rewritten', branch: 'main' }, /Marlotte can’t tell whether the work is still there\. Marlotte can’t find the merge that brought this in on main\. It’s there ?Put it in ?Leave it out/, true],
    [{ state: 'there', status: 'done', placed: false, bring: 've_1' }, /You said the work is in the project\. Put it in/, false],
    [{ state: 'apart', status: 'done', placed: false, there: 've_1', leave: 've_1', why: 'reverted', branch: 'main', discuss: 'Is it there?' }, /Marlotte can’t tell whether the work is still there\. The merge that brought this in was reverted\. It’s there ?Discuss with First mate ?Leave it out/, true],
    [{ state: 'taken', status: 'done', placed: false, branch: 'main', bring: 've_1' }, /taken out since\. Put it in/, false],
    [{ state: 'taken', status: 'done', placed: false, branch: 'main', discuss: 'Can you bring it back?' }, /taken out since\. Discuss with First mate/, false],
    [{ state: 'left', status: 'done', placed: false, bring: 've_1' }, /You said to leave this out\. Put it in/, false],
    [{ state: 'taken', status: 'done', placed: false, branch: 'main' }, /The work was in main, and has been taken out since\./, false],
    [{ state: 'accepted', status: 'done', placed: true, branch: 'main', also: ['“Send the reminder”'] }, /on main\. Merging it also brought in “Send the reminder”\./, false],
    [{ state: 'accepted', status: 'done', placed: true, branch: 'main', skipped: '.husky/post-merge' }, /on main\. Git’s post-merge hook wasn’t run: \.husky\/post-merge/, false],
    [{ state: 'clash', why: 'back', status: 'done', placed: false }, /Something this step removed is back in the project\. First mate corrects that, and you accept the correction before it goes in\./, true],
    [{ state: 'clash', why: 'missing', status: 'done', placed: false }, /Some of this step’s changes are missing from the project\. First mate corrects that, and you accept the correction before it goes in\./, true],
    [{ state: 'clash', status: 'done', placed: false }, /The work clashes with what’s in the project\. First mate settles that, and you see it before it goes in\./, true],
    [{ state: 'coming', status: 'done', placed: false }, /Marlotte is putting the work into the project\./, false],
    [{ state: 'under', status: 'done', placed: false, of: ['“Old”'] }, /once you’ve accepted “Old” too\./, false],
  ]) {
    const said = row(hand)
    // Who has it comes first, then what it is for, as in every row of a plan.
    assert.match(said, /Send it E Engineer It arrives\. /)
    assert.match(said, words); assert.equal(/Waiting on you/.test(said), needs, said)
    if (needs) assert.doesNotMatch(said, /Queued|In progress|Not started/)
  }
})
test('Home and the Voyage name the step and open whoever has it, with nothing of theirs drawn as markup', () => {
  const v = view({ hand: { role: 'engineer', state: 'stopped' } }, [{ role: 'engineer', of: 'engineer', kind: 'stopped', voyage: 'v', step: 's1', title: 'Send <b>it</b>' }].map(named))
  // On the Voyage the step's own card names it, so the line under it doesn't.
  assert.match(plain(journalHTML(v)), /Pending work 1 E Send it It arrives\. Engineer stopped before it finished\. See what happened/)
  assert.match(homeHTML(v), /Engineer stopped before finishing “Send &lt;b&gt;it&lt;\/b&gt;”/)
  for (const html of [journalHTML(v), homeHTML(v)]) {
    assert.doesNotMatch(html, /<b>it/)
    assert.match(html, /data-open-asker="engineer"|data-notice="still:v:s1-stopped"/)
  }
  // One button in the plan and one under Now, which are never on screen together, bound to the approval it is of.
  const ready = journalHTML(view({ hand: { role: 'engineer', state: 'ready', start: 've_1 s1' } })), now = NOW.exec(ready)[0]
  for (const part of [now, ready.replace(now, '')]) assert.equal(part.match(/data-quiz-press="start" data-quiz-on="ve_1 s1"/g).length, 1)
  // First mate is who the owner asks when a role can't be started.
  assert.match(journalHTML(view({ hand: { role: 'reviewer', state: 'cannot' } }, [{ role: 'first-mate', of: 'reviewer', kind: 'cannot', voyage: 'v', step: 's1', title: 'Send it' }].map(named))), /data-open-asker="first-mate"/)
})
test('each thing that stands still is named under Needs you with the one press that moves it', () => {
  const ask = (kind, more) => ({ role: 'first-mate', of: 'engineer', kind, voyage: 'v', step: 's1', title: 'Send it', ...more }), seen = new Set()
  for (const [a, words, button] of [
    [ask('no-start', { role: 'engineer', press: 'retry', on: 'k' }), /Engineer couldn’t be started on “Send it”/, /data-quiz-press="retry" data-quiz-on="k"[^>]*>Try again</],
    [ask('ready', { role: 'engineer', press: 'start', on: 'v e s1' }), /Start “Send it”/, /data-quiz-press="start" data-quiz-on="v e s1"[^>]*>Start</],
    [ask('halted', { role: 'engineer', press: 'start', on: 'v e s1' }), /You stopped Engineer before “Send it”/, /data-quiz-press="start"[^>]*>Carry on</],
    [ask('stopped', { role: 'engineer' }), /Engineer stopped before finishing “Send it”/, /data-open-asker="engineer"[^>]*>See what happened</],
    [ask('not-sent', { role: 'engineer' }), /Engineer hasn’t started “Send it”/, /data-open-asker="engineer"/],
    [ask('unsure', { role: 'engineer' }), /Marlotte can’t tell whether Engineer has “Send it”/, /data-open-asker="engineer"/],
    [ask('no-mate'), /Start First mate, so Engineer can begin “Send it”/, /data-open-asker="first-mate"/],
    [ask('still'), /Nobody is working on “Send it”/, /data-open-asker="first-mate"/],
    [ask('nobody'), /Nobody has started “Send it”/, /data-open-asker="first-mate"[^>]*>Open</],
    [ask('unheard'), /First mate hasn’t heard that “Send it” is on hold/, /data-open-asker="first-mate"/],
    [ask('unheard', { bare: true }), /First mate hasn’t heard that “Send it” has no result/, /data-open-asker="first-mate"/],
    [ask('apart', { press: 'bring', on: 've_1', apart: { why: 'dirty' } }), /“Send it” isn’t in the project yet ?The project has changes that aren’t committed/, /data-quiz-press="bring" data-quiz-on="ve_1"[^>]*>Try again</],
    [ask('apart', { press: 'bring', on: 've_1', apart: {} }), /“Send it” isn’t in the project yet/, /data-quiz-press="bring"[^>]*>Put it in</],
    [ask('apart', { apart: { why: 'filter', on: 'a.bin', branch: 'main', command: 'git merge --no-ff 0123456789ab', leave: 've_1' } }), /Merging a\.bin would run a program from your project, so Marlotte leaves it to you\. On main, run this in the project: ?git merge --no-ff 0123456789ab/, /data-copy-command="git merge --no-ff 0123456789ab"[^>]*>Copy</],
    [ask('apart', { press: 'there', on: 've_1', apart: { why: 'rewritten', there: 've_1', bring: 've_1', leave: 've_1', branch: 'main' } }), /find the merge that brought this in on main\. ?(?:Tides )?It’s there ?Put it in ?Leave it out/, /data-quiz-press="there" data-quiz-on="ve_1"[^>]*>It’s there</],
    [ask('apart', { press: 'bring', on: 'half', apart: { why: 'half', bring: 'half' } }), /Once it can, Marlotte takes out the ones that went in\. ?/, /data-quiz-press="bring" data-quiz-on="half"[^>]*>Try again</],
    [ask('apart', { press: 'bring', on: 've_1', apart: { why: 'dropped', bring: 've_1', leave: 've_1' } }), /the plan has dropped its step since\. ?(?:Tides )?Leave it out/, /data-quiz-press="leave" data-quiz-on="ve_1"[^>]*>Leave it out</],
    [ask('apart', { press: 'bring', on: 've_1', apart: { why: 'half', bring: 've_1' } }), /“Send it” is only partly in the project/, /data-quiz-press="bring"[^>]*>Try again</],
    [ask('clash', { why: 'back' }), /Something “Send it” removed is back in the project, and First mate hasn’t corrected it/, /data-open-asker="first-mate"/],
    [ask('clash', { why: 'missing' }), /Some changes from “Send it” are missing from the project, and First mate hasn’t corrected that/, /data-open-asker="first-mate"/],
    [ask('clash'), /“Send it” clashes with the project, and First mate hasn’t settled it/, /data-open-asker="first-mate"/],
    [ask('cannot'), /Marlotte can’t start Engineer for “Send it”/, /data-open-asker="first-mate"/],
  ]) for (const html of [homeHTML(view({}, [named(a)])), journalHTML(view({}, [named(a)]))]) {
    seen.add(a.kind)
    assert.match(plain(html), words)
    // One with no press of its own opens whose conversation it is, by the list's own way on Home.
    assert.match(html.replace(`data-notice="still:v:s1-${a.kind}"`, `data-open-asker="${a.role}"`), button)
    assert.match(html, /<span data-count>1<\/span>/)
  }
  assert.deepEqual([...seen].sort(), [...KINDS].sort(), 'every kind there is')
})
test('a merge left halfway in that no step can be found for is said on Home, with one press to try again', () => {
  const html = homeHTML(view({}, [{ role: 'first-mate', of: 'first-mate', kind: 'apart', press: 'bring', on: 'half', apart: { why: 'half', bring: 'half' } }].map(named)))
  assert.match(plain(html), /A merge is only partly in the project/); assert.match(html, /data-quiz-press="bring" data-quiz-on="half"[^>]*>Try again</)
})
test('what a result was made without is said where it is accepted, and First mate only once it was told', () => {
  const said = lacks => plain(journalHTML(view({ lacks, status: 'done' })))
  assert.match(said({ of: ['Pick a sound'], told: true }), /made without your accepted work on “Pick a sound”\. First mate has been told\./)
  assert.doesNotMatch(said({ of: ['Pick a sound'], told: false }), /has been told/)
  assert.match(said({ lost: true, told: true }), /Part of this result went missing when the project’s newest work was merged in\. First mate has been told\. Wait for its answer before you accept this\./); assert.doesNotMatch(said({ lost: true, told: true }), /made without/)
  assert.match(said({ of: [], lost: true, told: false }), /made without the newest work in the project\. Part of this result went missing when the project’s newest work was merged in\. Wait for First mate before you accept this\./)
  // Only said, as the crew may have meant it.
  assert.match(said({ aside: true, told: true }), /Some lines were set aside before a merge and aren’t in this result\. First mate has been told\./); assert.doesNotMatch(said({ aside: true, told: true }), /Wait|missing|made without/)
  assert.match(said({ away: ['src/helper.js'], told: true }), /src\/helper\.js was set aside before a merge and isn’t in this result under that name\. First mate has been told\./); assert.doesNotMatch(said({ away: ['src/helper.js'], told: true }), /lines|Wait|missing/)
  assert.match(said({ away: ['a.js', 'b.js', 'c.js'], told: true }), /a\.js and 2 other files were set aside before a merge and aren’t in this result under those names\./)
  assert.match(said({ unsure: true, told: false }), /Whether a merge left anything out of this couldn’t be checked\./)
})
test('a result leads with its first paragraph, and the rest stands as separate parts', () => {
  const { stepHTML } = require(join(out, 'components/journal.js')), v = view({ status: 'done' })
  v.steps[0].assignment = { entry: 'a', step: 's1', holder: { role: 'engineer' }, checks: [], caller: 'agent:first-mate', handback: { entry: 'h', outcome: 'It arrives.\n\nNo sound <yet>.\n\nTry it on a phone.', claims: [], commits: [], refs: [] } }
  assert.match(stepHTML(v, 's1'), /<p data-outcome>It arrives\.<\/p><ul data-outcome-more><li>No sound &lt;yet&gt;\.<\/li><li>Try it on a phone\.<\/li><\/ul>/)
})
test('the conversation’s plan card has Approve only under every step of that plan', () => {
  const titles = ['Read the tides', 'Show them', 'Delete the old records'], steps = titles.map((title, i) => ({ id: 's' + i, title, role: 'engineer', status: 'waiting' }))
  const card = (on, plan) => ownCardHTML({ kind: 'tool', id: 't', name: 'mcp__marlotte__voyage_plan', input: {}, card: { voyage: 'v', title: 'Tides', state: 'open', plan: { steps, approval: { covers: [], asked: true, open: 'p2' } } } }, ['plan'], { at: 'x', quiz: {}, plan, on })
  // Its words not sent, as after a first press of Approve, with the Voyage beside or not, and after they answered in words.
  for (const on of [undefined, 'beside', 'said']) for (const plan of [{}, { unsaid: 'typed' }, { seen: steps.slice(0, 2) }, { unsaid: 'typed', seen: steps.slice(0, 2) }, { changing: true }]) {
    const html = card(on, plan), at = html.search(/data-approve-yes|data-quiz-press="approve"/), named = JSON.stringify([on, plan])
    assert.equal(at > 0, !plan.seen && !plan.changing && (on !== 'beside' || !!plan.unsaid), named)
    if (at > 0) for (const t of titles) assert.ok(html.indexOf(t) > 0 && html.indexOf(t) < at, named + ' ' + t)
  }
})
test('the line for a plan names its Voyage, not the Page it links', () => {
  const { pageNamed } = require(join(out, 'components/own-cards.js')), names = new Map([['pg_1', 'Why this plan']]), i = name => ({ kind: 'tool', id: 't', name: 'mcp__marlotte__' + name, input: { page: 'pg_1' } })
  assert.deepEqual(['voyage_plan', 'voyage_brief', 'quiz_ask', 'page_read', 'page_save'].map(name => pageNamed(i(name), names)), [undefined, undefined, undefined, 'Why this plan', 'Why this plan'])
})
test('Now and the folded plan say who is on a step, only while their session says so', () => {
  const step = { id: 's1', title: 'Send it', outcome: 'It arrives.', role: 'engineer', status: 'queued' }
  const folded = (hand, lost) => plain(ownCardHTML({ kind: 'tool', id: 't', name: 'mcp__marlotte__voyage_plan', input: {}, card: { voyage: 'v', title: 'Tides', state: 'open', ...(lost ? { lost } : {}),
    plan: { steps: [{ ...step, hand }], approval: { covers: [], told: 'sent', answer: { choice: 'Approve', state: 'recorded' } } } } }, ['plan'], { at: 'x' }))
  const top = (hand, lost) => plain(NOW.exec(journalHTML({ ...view({ hand, status: hand?.state === 'working' ? 'running' : 'queued' }), ...(lost ? { lost: true } : {}) }))[0])
  for (const [state, words, now] of [['giving', 'Engineer is starting “Send it”', /^ Now E Send it It arrives\. Engineer is starting Next Other Y $/], ['working', 'Engineer is working on “Send it”', /^ Now E Send it It arrives\. Engineer is working Next Other Y $/]]) {
    const hand = { role: 'engineer', state }
    assert.match(top(hand), now)
    assert.ok(folded(hand).includes(words), folded(hand))
    assert.doesNotMatch(top(hand, true), /Send it|Engineer/)
    assert.match(folded(hand, true), /Approved · 1 step/)
  }
  for (const hand of [undefined, ...['queued', 'stopped', 'not-sent', 'unsure', 'halted', 'accepted'].map(state => ({ role: 'engineer', state }))]) {
    assert.doesNotMatch(top(hand), /Engineer (Starting|In progress)/)
    assert.match(folded(hand), /Approved · 1 step/)
  }
})
test('accepted work of a step the plan dropped has a place on the Voyage, with its press', () => {
  const html = journalHTML({ ...view({}), dropped: [{ id: 's9', title: 'Pick <b>sounds</b>', hand: { role: 'engineer', state: 'left', bring: 've_9' } }] })
  assert.match(plain(html), /No longer in the plan Pick &lt;b&gt;sounds&lt;\/b&gt; You said to leave this out\. Put it in/)
  assert.match(html, /data-quiz-press="bring" data-quiz-on="ve_9"/)
})

test('what Discuss puts in the box replaces the app’s own start of a Voyage, and never his words', () => {
  const { boxWith } = require(join(out, 'components/own-said.js'))
  for (const [was, now] of [['', 'Back?'], ['New Voyage: ', 'Back?'], ['New Voyage in Harbor: ', 'Back?'], ['New Voyage: tides', 'Back?\nNew Voyage: tides'], ['Mine', 'Back?\nMine'], ['Back? Mine', 'Back? Mine']]) assert.equal(boxWith('Back?', was), now, was)
})
