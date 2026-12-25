'use strict'
// Run by WALK=planning scripts/check-conversation: ELECTRON FLEETD BASE ENROLLMENT [SHOTS].
// From a goal to an approved plan in the real desktop, with a restart in the middle of each part. Every record is
// made by the owner's own presses or by First mate's own tools. Nothing here writes to the Engine any other way.
const test = require('node:test'), assert = require('node:assert/strict')
const fs = require('node:fs'), path = require('node:path')
const { execFileSync } = require('node:child_process')
const { quiz } = require('./fixtures/quiz-journal.cjs')
if (!process.argv[2]) return test('planning', { skip: 'not run: needs the desktop and Engine that WALK=planning scripts/check-conversation builds' })
// From the Voyage's Overview, by the button on the plan that waits there.
const toPlan = async (me, voyage) => {
  await voyage()
  await me.click('[data-needs] #open-plan')
  await me.until(`document.querySelector('.journey[data-view=plan]')?.getClientRects().length`, 'the plan')
}
// Nothing is left to say in the plan, and the overview has it among what he decided.
const decided = async (me, voyage) => {
  await voyage()
  await me.says('You approved this plan.')
  await me.until(`!document.querySelector('[data-approve]')`, 'one line for it')
}
const [electron, fleetd, base, enrollment, shots] = process.argv.slice(2)
const home = path.join(base, 'fixture')
const env = { HOME: base, PATH: '/usr/bin:/bin', MARLOTTE_FLEET_HOME: home }
const { wait, start, open, stop } = require('./fixtures/desktop-walk.cjs')({ electron, fleetd, base, shots, env, home })
const V = 'remind-students-before-class'
const first = [{ title: 'Show it on the lock screen', outcome: 'A reminder shows on a phone.', role: 'first-mate' }, { title: 'Write the message', outcome: 'You can read the words.', role: 'first-mate' }]
const next = [{ id: 's1', title: 'Show it on the lock screen', outcome: 'A reminder shows on a phone.', role: 'first-mate' }, { id: 's2', title: 'Write the message in both languages', outcome: 'You can read the words.', role: 'first-mate' }]
let walked = false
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
  // The tabs show once there is more than the Overview.
  const voyage = async () => { await home(); await me.click(await me.evaluate(`document.querySelector('[role=treeitem][data-slug="${V}"]')?.getClientRects().length ? '[role=treeitem][data-slug="${V}"]' : '[data-journey-row]'`)); await me.until(`document.querySelector('#journal-title')?.getClientRects().length`, 'the Voyage'); if (await me.evaluate(`!!document.querySelector('[data-voyage-views] [data-view=overview]')?.getClientRects().length`)) await me.click('[data-voyage-views] [data-view=overview]'); await me.until(`document.querySelector('#journal-title')?.getClientRects().length`, 'the Voyage') }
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
  await me.until(`window.offlineVoyage.crew.own.page('first-mate').then(p => p.name_of_project === 'work')`, 'the folder')
  await me.until(`!document.querySelector('[data-own-folder] button')`, 'the question to go')
  // From then on its folder is in the conversation's menu, where it can be changed.
  await mate()
  await me.click('[data-own=first-mate] [data-own-act=more]')
  await me.until(`[...document.querySelectorAll('[role=menuitem]')].some(x => x.checkVisibility() && x.textContent.includes('Change this Ship’s folder (work)'))`, 'the folder in the menu')
  await me.run('key', ['Escape'])
  await home()

  // A goal, from the sidebar. First mate starts the Voyage and asks.
  await me.shot('0-home')
  await me.click('[data-rail-add=voyage]')
  await me.until(`document.activeElement?.matches('textarea[data-crew-composer]') && document.activeElement.closest('form').innerText.includes('New Voyage')`, 'the box')
  await me.shot('1-new-voyage')
  await me.run('type', 'Nobody forgets a class.')
  await me.run('key', ['Return'])
  // Its page says what waits, and one press opens the questions.
  await me.says('First mate has 3 questions')
  await me.shot('1b-asks')
  await me.click('[data-needs] #open-quiz')
  await me.says('1 of 3')
  await idle()
  await both('2-asked')
  await again()
  await needs([quiz[0].question])
  await both('3-home-quiz')
  await me.click('[data-home-needs] [data-notice]')
  await heading(quiz[0].question)
  await both('4-quiz')
  await me.click('[data-quiz-choice]'); await me.click('[data-quiz-answer]')
  await heading(quiz[1].question)
  await again()
  await needs([quiz[1].question])
  await me.click('[data-home-needs] [data-notice]')
  await heading(quiz[1].question)
  await me.click('[data-quiz-choice]'); await me.click('[data-quiz-answer]')
  await heading(quiz[2].question)
  const hold = path.join(base, 'plan.hold'); fs.writeFileSync(hold, ''); await me.click('[data-quiz-choice]'); await me.click('[data-quiz-answer]')
  await heading('That’s settled')
  await both('5-settled'); fs.rmSync(hold)
  // Staying there, he is taken to the plan when it comes.
  await me.says('Approve this plan?'); await me.shot('5b-plan-ready')
  await said('The plan has two steps.'); await idle()
  assert.equal(journal().filter(x => x.kind === 'decision' && x.body.status === 'resolved' && x.caller === 'person:owner').length, 3)

  // The plan waits for his word, in the plan and in Home's one row.
  await me.shot('6-after-quiz')
  await again()
  await needs(['Approve First mate’s plan'])
  await both('7-home-plan')
  await me.click('[data-home-needs] [data-notice]')
  await me.says('Approve this plan?')
  assert.equal(await me.evaluate(`[...document.querySelectorAll('[data-approve]')].filter(x => x.getClientRects().length).length`), 1, 'it is asked nowhere else')
  await wait(400)
  await both('8-plan')
  await me.click('[data-in-app^="marlotte:page/"]')
  await me.until(`document.querySelector('section.pages:not([hidden], [data-under])')?.innerText.includes('Reminders go to the lock screen because it is free.')`, 'its Page')
  await both('9-plan-page')
  // Nothing starts before that.
  await mate()
  await say('start step'); await said('It has to wait for your approval.'); await idle()
  assert.deepEqual(statuses(), ['waiting', 'waiting'])

  // What to change, in his words. The plan changes and asks again, saying what changed.
  await toPlan(me, voyage)
  await me.click('[data-approve-change]')
  await me.write('[data-approve-form] textarea', 'Write it in both languages.')
  await me.shot('10-ask-for-changes')
  await me.click('[data-approve-send]')
  await said('I changed the plan as you asked.'); await idle()
  await toPlan(me, voyage); await me.says('Write the message in both languages')
  await again(); await toPlan(me, voyage)
  await me.says('Approve this plan?')
  await see('[data-approve]')
  await both('11-changed')

  // He changes an answer first. Only the step it affects waits, and says why, and the one question is still there.
  await voyage(); await me.click('[data-ruling] [data-open-quiz="1"]')
  await heading(quiz[1].question)
  await me.click('[data-quiz-choice]:nth-of-type(2)')
  await me.shot('12-change-answer')
  await me.click('[data-quiz-answer]')
  await idle()
  await said('On hold: Show it on the lock screen. The rest carry on.')
  await idle()
  await me.shot('13-after-change')
  await again(); await needs(['Approve First mate’s plan'])
  await me.click('[data-home-needs] [data-notice]')
  await wait(400)
  await both('14-on-hold')
  assert.deepEqual(statuses(), ['held', 'waiting'])
  await me.says('You changed your answer from “On the lock screen”, so this may not be needed.')
  await see('[data-approve]')
  await me.click('[data-approve-yes]')
  await said('Started: '); await idle()
  await decided(me, voyage)
  await both('15-approved')
  assert.deepEqual(statuses(), ['held', 'running'], 'the step it doesn’t affect carries on')
  assert.equal(journal().filter(x => x.body.resolution === 'Approve').length, 1)
  await again(); await needs([])
  assert.deepEqual(statuses(), ['held', 'running'])
  await voyage()
  await both('16-voyage')
  await mate(); await both('17-conversation'); walked = true
})
// The same, all in the conversation, with nobody scrolling: each question and then the plan are in view when they come.
// A button that answers takes no press in the first moment it is there (browser/settles.ts), so each is waited for.
test('planning in the conversation', { timeout: 400_000 * (process.env.PLANNING_TIMES ?? 1) }, async t => {
  assert.ok(walked, 'not walked: the first walk stopped halfway, and its Voyage still waits for an answer here')
  t.after(stop)
  fs.writeFileSync(path.join(base, 'quiz.json'), JSON.stringify(quiz))
  fs.writeFileSync(path.join(base, 'plan.json'), JSON.stringify({ first, next }))
  await start()
  let me = await open('own')
  await me.run('folder', path.join(base, 'work'))
  await me.run('answer', 1)
  const mate = async size => { await me.run('size', size); await me.evaluate(`document.querySelector('[data-link=conversations], [data-place=conversations]').click()`); await me.click('[data-own-open=first-mate]') }
  const idle = () => me.until(`window.offlineVoyage.crew.own.page('first-mate').then(p => p.state === 'idle' && !p.items.some(i => i.queued || i.sending || i.running))`, 'its turn to end')
  const last = selector => `[...document.querySelectorAll('[data-own-thread] ${selector}')].findLast(x => x.checkVisibility())`
  const heading = words => me.until(`${last('[id$=quiz-title]')}?.textContent === ${JSON.stringify(words)}`, words)
  const given = () => me.evaluate(`[...document.querySelectorAll('[data-own-item=you], [data-own-quiz]')].filter(x => x.checkVisibility()).map(x => /You (?:answered|skipped) \\w+ questions?(?:, \\d+ skipped| and skipped \\d+)?/.exec(x.textContent)?.[0]).filter(Boolean).join(' | ')`)
  // Where something is, between First mate's name and the message box.
  const place = selector => me.evaluate(`(() => { const x = ${last('[data-own-plan]')}?.querySelector(${JSON.stringify(selector)}), s = document.querySelector('[data-own-scroll]'); if (!x) return; const r = x.getBoundingClientRect(); return [Math.round(r.top - s.querySelector('[data-own-head]').getBoundingClientRect().bottom), Math.round(s.getBoundingClientRect().bottom - r.bottom)] })()`)
  const inView = at => !!at && at.every(n => n >= -1)
  // Every way is walked before any of them fails.
  const approved = [], missed = [], check = (what, ok, ...seen) => ok || missed.push([what, ...seen])
  for (let n = 0; n < Number(process.env.PLANNING_TIMES ?? 1); n++) for (const size of [[1440, 900], [390, 844]]) for (const keys of [false, true]) {
    const name = `${size[0]}${keys ? ' by keys' : ''}`, skips = keys
    await mate(size)
    await me.write('[data-own=first-mate] textarea', 'New Voyage: Nobody forgets a class.'); await me.run('key', ['Return'])
    await heading(quiz[0].question)
    await wait(700)
    for (const i of [0, 1, 2]) {
      // Only the one that waits has a question open.
      const on = '[data-own-thread] [data-own-quiz] [data-question]', focus = x => me.evaluate(`document.querySelector('${on} ${x}').focus()`)
      // Next and Skip take no press until the last answer is saved and read back, and look it.
      const ready = x => me.until(`document.querySelector('${on} ${x}:not([aria-disabled])')`, x + ' to take a press')
      const press = async x => { await wait(700); await ready(x); if (!keys) return me.click(`${on} ${x}`); await focus(x); await me.run('key', ['Space']) }
      const before = i ? 0 : await me.evaluate(`window.offlineVoyage.crew.own.page('first-mate').then(p => p.rev)`)
      if (i === 2 && skips) await press('[data-quiz-skip]')
      else if (keys) { await focus('[data-quiz-choice] input'); await me.run('key', ['Space']); await wait(700); await ready('[data-quiz-answer]'); await me.run('key', ['Return', 'meta']) }
      else { await me.click(on + ' [data-quiz-choice]'); await press('[data-quiz-answer]') }
      if (i < 2) await heading(quiz[i + 1].question)
      if (i) continue
      // One answer gives the page that Voyage's cards again, and no other's.
      await ready('[data-quiz-answer]')
      const again = await me.evaluate(`window.offlineVoyage.crew.own.page('first-mate', ${before}).then(p => [...new Set(p.items.flatMap(i => i.card?.voyage ?? []))])`)
      check(name + ': only its own cards are given again', again.length === 1, again)
    }
    await me.until(`${last('[data-own-plan] [data-approve-yes]')} && [...document.querySelectorAll('[data-own-plan] [data-approve-yes]')].length`, 'the plan')
    await idle(); await wait(1000)
    const [title, step] = [await place('strong'), await place('ol li')]
    await me.shot(`talk-${n}-${size[0]}${keys ? '-keys' : ''}`)
    if (process.env.PLANNING_TIMES) console.log(name, 'title', title, 'step', step, 'below', await me.evaluate(`document.querySelector('[data-own-below]').checkVisibility()`))
    check(name + ': the plan’s heading and first step are in view', inView(title) && inView(step), n, title, step)
    check(name + ': nothing is said to be below', !await me.evaluate(`document.querySelector('[data-own-below]').checkVisibility()`))
    // Its turn is over, and so is what the quiz said of it.
    const box = await me.evaluate(`${last('[data-own-quiz]')}.innerText.replace(/\\s+/g, ' ').trim()`)
    check(name + ': its turn over, the quiz folds', (skips ? /^You answered 2 questions, 1 skipped/ : /^You answered 3 questions/).test(box) && !/changing the plan|writing your plan/.test(box), box)
    const said = await given()
    check(name + ': what was answered is counted', said.split(' | ').at(-1) === (skips ? 'You answered 2 questions, 1 skipped' : 'You answered 3 questions'), said)
    const plan = await me.evaluate(`${last('[data-own-plan]')}.innerText`)
    if (skips) check(name + ': the plan names what was skipped', /You skipped “Which classes should send one first\?” First mate recommended “Weekly classes”\./.test(plan), plan)
    const mine = await me.evaluate(`window.offlineVoyage.crew.own.page('first-mate').then(p => { const i = p.items.findLast(i => i.card?.plan); return { id: i.id, voyage: i.card.voyage, plan: i.card.plan.approval?.open } })`)
    assert.ok(mine.plan && !approved.includes(mine.voyage), name + ': its own plan waits for Approve ' + JSON.stringify(mine))
    approved.push(mine.voyage); await me.click(`[data-own-thread] [data-id="${mine.id}"] [data-approve-yes][data-quiz-on="${mine.plan}"]`); await wait(300)
    // Closed before First mate has the approval, the app rightly says after it opens that it hasn't.
    await me.until(`window.offlineVoyage.crew.own.page('first-mate').then(p => { const a = p.items.find(i => i.id === '${mine.id}').card.plan.approval; return a.answer?.choice === 'Approve' && a.told === 'sent' }) && !document.querySelector('[data-id="${mine.id}"] [data-approve]')`, 'First mate to have the approval of ' + mine.voyage); await idle()
    // A question they skipped asks for nothing once the plan made without it is approved.
    await me.quit(); me = await open('own'); await mate(size); await idle()
    const later = await given()
    check(name + ': the same count after a restart', later === said, later)
    await me.evaluate(`document.querySelector('nav [data-place=home]').click()`); await wait(500)
    const needs = await me.evaluate(`[...document.querySelectorAll('[data-home-needs] li')].filter(x => x.checkVisibility()).map(x => x.innerText)`)
    check(name + ': nothing needs them once it is approved', !needs.length, needs)
  }
  assert.deepEqual(missed, [])
})
