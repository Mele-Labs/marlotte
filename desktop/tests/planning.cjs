'use strict'
// Run by WALK=planning scripts/check-conversation: ELECTRON FLEETD BASE ENROLLMENT [SHOTS].
// From a goal to an approved plan in the real desktop, with a restart in the middle of each part. Every record is
// made by the owner's own presses or by First mate's own tools. Nothing here writes to the Engine any other way.
const test = require('node:test'), assert = require('node:assert/strict')
const fs = require('node:fs'), path = require('node:path')
const { execFileSync } = require('node:child_process')
const { quiz } = require('./fixtures/quiz-journal.cjs')
if (!process.argv[2]) return test('planning', { skip: 'not run: needs the desktop and Engine that WALK=planning scripts/check-conversation builds' })
const [electron, fleetd, base, enrollment, shots] = process.argv.slice(2)
const home = path.join(base, 'fixture')
const env = { HOME: base, PATH: '/usr/bin:/bin', MARLOTTE_FLEET_HOME: home }
const { wait, start, open, stop } = require('./fixtures/desktop-walk.cjs')({ electron, fleetd, base, shots, env, home })
const V = 'remind-students-before-class'
const first = [{ title: 'Show it on the lock screen', outcome: 'A reminder shows on a phone.', role: 'first-mate' }, { title: 'Write the message', outcome: 'You can read the words.', role: 'first-mate' }]
const next = [{ id: 's1', title: 'Show it on the lock screen', outcome: 'A reminder shows on a phone.', role: 'first-mate' }, { id: 's2', title: 'Write the message in both languages', outcome: 'You can read the words.', role: 'first-mate' }]
test('planning', { timeout: 240_000 }, async t => {
  t.after(stop)
  fs.writeFileSync(path.join(base, 'quiz.json'), JSON.stringify(quiz))
  fs.writeFileSync(path.join(base, 'plan.json'), JSON.stringify({ first, next }))
  await start()
  let me = await open('own')
  const { cli } = JSON.parse(fs.readFileSync(path.join(base, 'own/src/package.json'), 'utf8')).buildPlan.journal
  // Read only, as the app's own observer.
  const journal = () => JSON.parse(execFileSync(cli, ['--json', '--caller', 'app:observer', 'call', 'voyage.entries', '--op-version', '2', '--input', JSON.stringify({ voyage: V })], { env, encoding: 'utf8' })).result.entries
  const last = kind => journal().filter(x => x.kind === kind).at(-1), statuses = () => last('plan').body.steps.map(s => s.status)
  const page = () => me.evaluate(`window.offlineVoyage.crew.own.page('first-mate')`)
  const idle = async () => { for (let i = 0; i < 400; i++) { const p = await page(); if (p.state === 'idle' && !p.items.some(i => i.queued || i.sending)) return p; await wait(30) } assert.fail('still working') }
  const both = async name => {
    if (!shots) return
    for (const value of ['fieldnotes', 'midnight']) {
      await me.evaluate(`development.read().then(r => development.commit(r.profile.revision, { scope: 'application', id: 'theme', value: '${value}' })).then(() => 1)`)
      await me.until(`document.documentElement.dataset.theme === '${value}'`, value)
      await wait(200)
      await me.shot(name + '-' + value)
    }
  }
  const again = async () => { await me.quit(); me = await open('own'); await me.run('size', [1280, 900]) }
  const home = async () => { await me.evaluate(`document.querySelector('nav [data-place=home]').click()`); await me.until(`document.querySelector('[data-home-ask]')?.getClientRects().length`, 'Home') }
  const voyage = async () => { await home(); await me.click(await me.evaluate(`document.querySelector('[role=treeitem][data-slug="${V}"]')?.getClientRects().length ? '[role=treeitem][data-slug="${V}"]' : '[data-journey-row]'`)); await me.click('[data-voyage-views] [data-view=overview]'); await me.until(`document.querySelector('#journal-title')?.getClientRects().length`, 'the Voyage') }
  const mate = async () => { await me.evaluate(`document.querySelector('[data-link=conversations], [data-place=conversations]').click()`); await me.click('[data-own-open=first-mate]') }
  const said = words => me.until(`window.offlineVoyage.crew.own.page('first-mate').then(p => p.items.some(i => i.text?.includes(${JSON.stringify(words)})))`, 'First mate: ' + words)
  const say = async words => { const box = '[data-own=first-mate] textarea'; await me.write(box, words); await me.run('key', ['Return']); await me.until(`!document.querySelector('${box}').value`, 'it to go') }
  const heading = words => me.until(`document.querySelector('#quiz-title')?.textContent === ${JSON.stringify(words)}`, words)
  const see = selector => me.evaluate(`[...document.querySelectorAll(${JSON.stringify(selector)})].find(x => x.getClientRects().length)?.scrollIntoView({ block: 'center' })`)
  const needs = async rows => { await home(); await me.until(`[...document.querySelectorAll('[data-home-needs] li')].filter(x => x.getClientRects().length).map(x => x.querySelector('p').textContent).join() === ${JSON.stringify(rows.join())}`, 'Home: ' + rows) }
  await me.run('size', [1280, 900])
  await me.run('folder', path.join(base, 'work'))
  // The Ship's folder, once. His own Send starts First mate, and nothing is asked.
  await me.click('[data-own-folder] [data-own-act=project]')
  await me.until(`document.querySelector('[data-own-pick=project]')?.innerText.trim() === 'work'`, 'the folder')

  // A goal, from the sidebar. First mate starts the Voyage and asks.
  await me.shot('0-home')
  await me.click('[data-rail-add=voyage]')
  await me.until(`document.activeElement?.value?.startsWith('New Voyage: ')`, 'the box')
  await me.shot('1-new-voyage')
  await me.run('type', 'Nobody forgets a class.')
  await me.run('key', ['Return'])
  await me.says('3 questions for you')
  await idle()
  await both('2-asked')
  await again()
  await needs(['First mate has 3 questions'])
  await both('3-home-quiz')
  await me.click('[data-home-needs] [data-quiz-open]')
  await heading(quiz[0].question)
  await both('4-quiz')
  await me.click('[data-quiz-choice]'); await me.click('[data-quiz-answer]')
  await heading(quiz[1].question)
  await again()
  await needs(['2 questions left from First mate'])
  await me.click('[data-home-needs] [data-quiz-open]')
  await heading(quiz[1].question)
  await me.click('[data-quiz-choice]'); await me.click('[data-quiz-answer]')
  await heading(quiz[2].question)
  await me.click('[data-quiz-choice]'); await me.click('[data-quiz-answer]')
  await heading('That’s settled')
  await both('5-settled')
  // Staying there, he sees the plan arrive.
  await me.says('Your plan is ready.'); await me.shot('5b-plan-ready')
  await said('The plan has two steps.'); await idle()
  assert.equal(journal().filter(x => x.kind === 'decision' && x.body.status === 'resolved' && x.caller === 'person:owner').length, 3)

  // The plan waits for his word, in the plan and in Home's one row.
  await me.shot('6-after-quiz')
  await again()
  await needs(['A plan to approve'])
  await both('7-home-plan')
  await me.click('[data-home-needs] [data-quiz-open]')
  await me.says('Approve this plan?')
  assert.ok(!await me.evaluate(`document.querySelector('[data-voyage-views] [data-view=sitting]')?.getClientRects().length`), 'it is asked nowhere else')
  await wait(400)
  await both('8-plan')
  await me.click('[data-in-app^="marlotte:page/"]')
  await me.until(`document.querySelector('section.pages')?.innerText.includes('Reminders go to the lock screen because it is free.')`, 'its Page')
  await both('9-plan-page')
  // Nothing starts before that.
  await mate()
  await say('start step'); await said('It has to wait for your approval.'); await idle()
  assert.deepEqual(statuses(), ['waiting', 'waiting'])

  // What to change, in his words. The plan changes and asks again, saying what changed.
  await voyage()
  await me.click('[data-approve-change]')
  await me.write('[data-approve-form] textarea', 'Write it in both languages.')
  await me.shot('10-ask-for-changes')
  await me.click('[data-approve-send]')
  await said('I changed the plan as you asked.'); await idle()
  await me.says('Write the message in both languages')
  await again(); await voyage()
  await me.says('Approve this plan?')
  await see('[data-approve]')
  await both('11-changed')

  // He changes an answer first. Only the step it affects waits, and says why, and the one question is still there.
  await me.click('[data-ruling] [data-open-quiz="1"]')
  await heading(quiz[1].question)
  await me.click('[data-quiz-choice]:nth-of-type(2)')
  await me.shot('12-change-answer')
  await me.click('[data-quiz-answer]')
  await idle()
  await said('On hold: Show it on the lock screen. The rest carry on.')
  await idle()
  await me.shot('13-after-change')
  await again(); await needs(['A plan to approve'])
  await me.click('[data-home-needs] [data-quiz-open]')
  await wait(400)
  await both('14-on-hold')
  assert.deepEqual(statuses(), ['held', 'waiting'])
  await me.says('You changed your answer from “On the lock screen”, so this may not be needed.')
  await see('[data-approve]')
  await me.click('[data-approve-yes]')
  await said('Started: '); await idle()
  await me.says('You approved this plan.')
  await me.until(`!document.querySelector('[data-approve]')`, 'one line for it')
  await both('15-approved')
  assert.deepEqual(statuses(), ['held', 'running'], 'the step it doesn’t affect carries on')
  assert.equal(journal().filter(x => x.body.resolution === 'Approve').length, 1)
  await again(); await needs([])
  assert.deepEqual(statuses(), ['held', 'running'])
  await voyage()
  await both('16-voyage')
  await mate(); await both('17-conversation')
})
