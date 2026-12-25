// Development only. A Voyage's tabs and its Sitting, pressed in headless Chromium against a staged renderer whose
// bridges are stubs and whose records are invented. Not the packaged Electron build.
//
//   MARLOTTE_DIALOGUE_STAGE=<staged src> node workspace/tools/tabs-press.cjs [part]
//
// Stage as crew-press.cjs says. Prints one line per check and exits 1 if any fails. With [part], only the parts so named.
const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), { chosen, ended } = require('./ending.cjs')
const { open, v, crewRole, until, pw, EXE } = require('./mission-press.cjs'), { pagesEngine } = require('../../desktop/tests/fakes/pages-engine.cjs'), { pages: pagesHost } = require('../../desktop/pages-main.cjs')
const only = process.argv[2]
const at = '2026-12-23T17:20:00Z', by = { level: 'recorded', by: 'first-mate', agent: true, at }, his = { ...by, by: 'owner', agent: false }
const crew = { state: 'ready', roles: [{ ...crewRole('first-mate', 'First mate'), own: true, status: 'idle' }] }
const ran = (command, exit) => ({ command, exit, ...by, ranBy: 'engineer', candidate: 'a1b2c3d', independent: false, refs: [] })
const given = (n, more = {}) => ({ entry: 'as-s' + n, seq: 10 + n, holder: { role: 'engineer', agent: true }, ...by, checks: [], ...more })
const back = (n, outcome) => ({ entry: 'hb' + n, seq: 20 + n, ...by, outcome, refs: [], commits: ['a1b2c3d'], claims: [] })
const report = 'Charts open from the kept tiles in 0.4 seconds with the network off.'
const steps = [
  { id: 's1', title: 'Keep the tiles you have looked at', outcome: 'Tiles stay on this Mac for thirty days.', status: 'done', accepted: true, ...by, assignment: given(1, { handback: back(1, 'Tiles are kept for thirty days.'), checks: [ran('cargo test -p charts', 0)], accepted: { ...his, acceptedBy: 'owner', own: true, judgment: 'It does what I asked.' } }) },
  { id: 's2', title: 'Open a chart with no signal', outcome: 'A chart looked at before opens within a second with no signal.', status: 'running', ...by, assignment: given(2, { handback: back(2, report), checks: [ran('cargo test -p charts', 0)] }) },
  { id: 's3', title: 'Say how old a chart is', status: 'running', ...by, assignment: given(3) },
  { id: 's4', title: 'Fetch the next harbor ahead of time', status: 'queued', ...by },
]
const ask = (n, question, options, more) => ({ ...by, entry: 've_' + n, seq: n, question, options, waiting: 'owner', ...more })
const harbor = ask(7, 'Should the next harbor download on its own?', ['Yes, on Wi-Fi only', 'No, ask me first'], { recommendation: 'Yes, on Wi-Fi only' })
const old = ask(8, 'How old may a chart be?', ['A month', 'A year'])
const settled = ['Thirty days.', 'The ones already looked at.', 'Only the open one.', 'Yes.'].map((resolution, i) => ({ ...his, entry: 've_' + (5 - i), seq: 5 - i, question: 'Settled question ' + (i + 1), resolution }))
const base = { state: 'ready', read: at, voyages: [v('harbor', 'Charts with no signal', 'ship', { started: true })], voyage: { slug: 'harbor', title: 'Charts with no signal', status: 'open', recorded: at, goal: 'Charts work with no signal.' },
  revision: 4, omitted: 0, partial: false, sitting: {}, steps, decisions: [harbor, old], decided: settled }
const quiz = { id: 'qz', told: 'no', covers: ['ve_20', 've_21'], answers: [null, null], questions: [
  { entry: 've_20', question: 'Which charts come first?', choices: [{ choice: 'The nearest', recommended: true }, { choice: 'The newest', recommended: false }] },
  { entry: 've_21', question: 'Who tests it?', choices: [{ choice: 'Me', recommended: false }, { choice: 'The crew', recommended: true }] }] }
const plan = { covers: ['ve_30'], asked: true, open: 've_30', first: { n: 1, title: 'Keep the tiles you have looked at', role: 'engineer' } }
const unstarted = steps.map(({ assignment, ...s }) => ({ ...s, status: 'queued' }))
const said = [{ kind: 'you', text: 'Can the charts still open in the marina?' }, { kind: 'role', text: 'Yes, if we keep the tiles you have looked at.' }]

const results = [], check = (name, ok, seen) => { results.push(!!ok); console.log((ok ? 'PASS ' : 'FAIL ') + name + (ok ? '' : ' | ' + JSON.stringify(seen))) }
const parts = []
const part = (name, fn) => parts.push([name, fn])

// The Voyage, open. `reply` is what the app's answer comes back with, and `slow` how long that takes.
async function voyage(browser, { width = 1440, theme = 'fieldnotes', journal = base, height = width < 500 ? 844 : 900, ...more } = {}) {
  const { page, context } = await open(browser, { width, height, theme, journal, crew, own: said, layouts: async what => what === 'list' ? { state: 'ok', layouts: [] } : { state: 'unavailable' }, ...more })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.evaluate(() => { const p = window.__press; p.reply = true; p.asks = []
    window.offlineVoyage.answer = async r => { p.sent.push(r); if (p.slow) await new Promise(f => setTimeout(f, p.slow)); return p.reply }
    window.offlineVoyage.quiz = async r => { p.asks.push(r); return true } })
  if (width < 1024) await page.locator('[data-rail-toggle]').click()
  await page.locator('nav [data-journey-row]').click()
  await until(page, 'journal-title')
  const s = { page, tab: async name => { await page.locator(`[data-voyage-views] [data-view=${name}]`).click(); await page.waitForFunction(n => document.querySelector('[data-voyage-views] [aria-current]')?.dataset.view === n, name) },
    tabs: () => page.locator('[data-voyage-views] button >> visible=true').evaluateAll(all => all.map(b => b.innerText.replace(/\s+/g, ' ').trim())),
    lit: () => page.evaluate(() => document.querySelector('[data-voyage-views] [aria-current]')?.dataset.view ?? ''),
    focus: () => page.evaluate(() => document.activeElement?.id || document.activeElement?.dataset?.view || document.activeElement?.tagName),
    text: sel => page.locator(sel).innerText().then(t => t.replace(/\s+/g, ' ').trim()),
    change: next => page.evaluate(n => window.__press.change(n), next), press: (k, x) => page.evaluate(([k, x]) => { window.__press[k] = x }, [k, x]),
    sent: () => page.evaluate(() => window.__press.sent), asks: () => page.evaluate(() => window.__press.asks), errors: () => page.evaluate(() => window.__press.errors),
    // Where the list itself is on the page the head doesn't count it, so this goes by another tab.
    head: async () => { if (!await page.locator('#voyage-waiting').isVisible()) await s.tab('plan') },
    waiting: async name => { await s.head(); await page.locator('#voyage-waiting').click(); await page.locator('[data-module-menu] button', { hasText: name }).click() },
    heading: () => page.locator('#sitting-title').innerText(), close: () => context.close() }
  return s
}
const seen = (page, sel) => page.locator(sel).evaluate(el => { const r = el.getBoundingClientRect(), m = document.querySelector('main').getBoundingClientRect(); return r.top >= document.querySelector('[data-voyage-views]').getBoundingClientRect().bottom && r.bottom < m.bottom })

for (const width of [1440, 390]) part('Tabs ' + width, async browser => {
  const s = await voyage(browser, { width, theme: width === 390 ? 'midnight' : 'fieldnotes' }), { page } = s, w = width + ': '
  check(w + 'each part with something in it has a tab, marked with what waits', (await s.tabs()).join() === 'Overview,Plan 1 of 4 accepted,Questions 2 need you,Results 1 needs you', await s.tabs())
  check(w + 'the Overview is lit, and is Needs you, Now, Next, then Decided', await s.lit() === 'overview' && (await page.locator('[data-journal] h2 >> visible=true').allInnerTexts()).map(t => t.split('\n')[0]).join() === 'Needs you,Now,Next,Decided', await page.locator('[data-journal] h2 >> visible=true').allInnerTexts())
  check(w + 'Decided has the latest three', await page.locator('[data-kind=decided] article:visible, [data-kind=decided] li:visible').count() === 3, await page.locator('[data-kind=decided]').innerText())
  check(w + 'a running step shows no amount', !/%|\bminutes?\b/.test(await s.text('[data-kind=now]')))
  await s.tab('plan')
  const bar = await page.locator('[data-plan] [data-segment]').evaluateAll(all => all.map(x => x.dataset.segment)), looks = await page.locator('[data-plan] [data-segment]').evaluateAll(all => all.map(x => { const c = getComputedStyle(x); return c.backgroundColor + c.boxShadow }))
  if (width > 500) check(w + 'the plan leads with how many are accepted, and its bar tells accepted, waiting and running apart', /^1 of 4 accepted/.test(await s.text('[data-plan] [data-progress-label]')) && bar.join() === 'accepted,review,running,queued' && new Set(looks).size === 4, [await s.text('[data-plan]'), bar, looks])
  check(w + 'no row says who reported it or that it awaits verification', !/reported by|Awaiting verification/i.test(await s.text('[data-plan]')), await s.text('[data-plan]'))
  await s.tab('overview')
  check(w + 'on the Overview only the list and the tabs count what waits', !await page.locator('#voyage-waiting').isVisible() && await s.text('[data-kind=needs-you] [data-count]') === '3', await s.text('[data-kind=needs-you]'))
  await s.tab('plan'); await page.locator('#voyage-waiting').click()
  const menu = await page.locator('[data-module-menu] button').allInnerTexts()
  check(w + '“3 need you” first offers to go through them, then names each', await s.text('#voyage-waiting') === '3 need you' && menu.join() === 'Go through them,' + [harbor.question, old.question, steps[1].title].join(), menu)
  await page.keyboard.press('Escape')
  await s.waiting(steps[1].title)
  check(w + 'a name opens that one in its own tab, on screen', await s.lit() === 'results' && await s.focus() === 'result-as-s2' && await seen(page, '#result-as-s2'), await s.focus())
  const card = await s.text('[data-result]')
  check(w + 'a result says what was asked for, what the crew says and how it was checked, before Accept', [steps[1].outcome, report, '1 check passed'].every(x => card.includes(x)) && card.indexOf('1 check passed') < card.indexOf('Accept'), card)
  // A long page: the scene goes, and the tabs stay.
  await s.change({ ...base, revision: 5, steps: [...steps, ...Array.from({ length: 30 }, (_, i) => ({ id: 'x' + i, title: 'Later step ' + (i + 1), status: 'queued', ...by }))] })
  await s.tab('plan')
  await page.evaluate(() => { document.querySelector('main').scrollTop = 900 })
  const row = await page.evaluate(() => { const m = document.querySelector('main').getBoundingClientRect(), t = document.querySelector('[data-voyage-views]').getBoundingClientRect(), h = document.querySelector('#journal-title').getBoundingClientRect(); return [Math.round(t.top - m.top), h.bottom < m.top] })
  check(w + 'scrolled, the scene and the name are gone and the tabs are at the top', row[0] === 0 && row[1], row)
  await s.tab('questions')
  check(w + 'another tab starts right under them', await page.evaluate(() => { const t = document.querySelector('[data-voyage-views]').getBoundingClientRect(), c = document.querySelector('[data-sitting-card]').getBoundingClientRect(); return c.top >= t.bottom && c.top - t.bottom < 60 }))
  check(w + 'nothing on the page is wider than the window', await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  check(w + 'no page errors', !(await s.errors()).length, await s.errors())
  await s.close()
})

part('Plan', async browser => {
  const long = [...unstarted, ...Array.from({ length: 40 }, (_, i) => ({ id: 'x' + i, title: 'Later step ' + (i + 1), status: 'queued', ...by }))]
  const journal = { ...base, steps: long, decisions: [], quiz: { approval: plan } }
  const s = await voyage(browser, { journal }), { page } = s
  check('A plan to approve is marked on Plan, and Overview leads to it', (await s.tabs()).includes('Plan 1 needs you') && /The plan is ready 44 steps, starting with/.test((await s.text('[data-needs]')).replace(/\s+/g, ' ')), [await s.tabs(), await s.text('[data-needs]')])
  check('and says so there once: no second line under Now, and none of its steps', !/wrote a plan/.test(await s.text('.journey[data-journal]')) && !await page.locator('.journey article[data-step] >> visible=true').count())
  await page.locator('[data-needs] button', { hasText: 'Read the plan' }).click()
  await page.locator('[data-approve]').waitFor()
  // It comes after the last step, so all of them have been in sight.
  const inView = () => page.evaluate(() => { const r = document.querySelector('[data-approve-yes]').getBoundingClientRect(), last = [...document.querySelectorAll('[data-plan] [data-step]')].at(-1).getBoundingClientRect(); return [r.top >= 0 && r.bottom <= innerHeight, last.height > 0 && last.top >= 0 && last.bottom <= r.top, Math.round(last.bottom), Math.round(r.top), Math.round(r.bottom), innerHeight] })
  const first = await inView(); check('The first screen of a plan of 44 steps has no Approve', !first[0], first)
  await page.evaluate(() => { document.querySelector('main').scrollTop = 900 }); const read = await inView()
  check('nor has it further down, before the last step', !read[0], read)
  await page.evaluate(() => { document.querySelector('main').scrollTop = 1e6 }); const end = await inView()
  check('and at the end it stands under the last step, both in sight', end[0] && end[1], end)
  await page.evaluate(() => { document.querySelector('main').scrollTop = 0 })
  await page.locator('[data-approve-change]').click()
  check('Ask for changes puts focus on the line, keeps every step to read, and takes Approve away', await page.evaluate(() => document.activeElement.matches('[data-approve-form] textarea')) && await page.locator('[data-plan] [data-step]').count() === 44 && !await page.locator('[data-approve-yes]').count())
  const names = await page.locator('[data-approve-foot] button').allInnerTexts()
  check('its button says Send, never Save', /^Send/.test(names[0]) && !names.some(x => /save/i.test(x)), names)
  await page.keyboard.type('Leave out the last one')
  await s.tab('overview'); await s.tab('plan')
  check('half-written changes are there after another tab', await page.locator('[data-approve-form] textarea').inputValue() === 'Leave out the last one')
  await page.locator('[data-approve-send]').click()
  await page.waitForFunction(() => window.__press.asks.length)
  check('it sends the words once', JSON.stringify(await s.asks()) === JSON.stringify([{ action: 'change', voyage: 'harbor', question: 've_30', words: 'Leave out the last one' }]), await s.asks())
  await s.change({ ...journal, revision: 5, quiz: { working: 'plan', approval: { ...plan, open: undefined, asked: undefined, told: 'sent', answer: { words: 'Leave out the last one', state: 'recorded' } } } })
  await s.tab('overview')
  check('Overview then says First mate is changing the plan, not that there is none', /First mate is changing the plan\./.test(await s.text('[data-now]')) && !/No plan yet/.test(await s.text('[data-now]')), await s.text('[data-now]'))
  await s.close()
})

part('Quiz', async browser => {
  const s = await voyage(browser, { journal: { ...base, quiz } }), { page } = s
  check('A quiz waits once, with the questions', (await s.tabs()).includes('Questions 3 need you'), await s.tabs())
  await s.tab('questions')
  const order = await page.evaluate(() => [...document.querySelectorAll('[data-quiz], [data-sitting-card]')].map(x => x.dataset.quiz ?? x.dataset.decision))
  check('it stands above them, as one thing', order.join() === 'qz,ve_7,ve_8', order)
  await page.locator('#quiz-title').focus()
  await page.keyboard.press('Tab')
  const one = await page.evaluate(() => document.activeElement.type)
  await page.keyboard.press('ArrowDown'); const second = await page.evaluate(() => document.activeElement.id)
  await page.keyboard.press('Tab')
  check('its choices are one Tab stop, with the arrow keys between them', one === 'radio' && second === 'answer-ve_20-1' && await page.evaluate(() => document.activeElement.type) === 'textarea', [one, second, await s.focus()])
  await page.keyboard.type('Half a note')
  await s.tab('results'); await s.tab('questions')
  check('a choice and a half-written note are there after another tab', await page.locator('#answer-ve_20-1').isChecked() && await page.locator('#answer-ve_20-text').inputValue() === 'Half a note')
  await s.close()
})

for (const width of [1440, 390]) part('Sitting ' + width, async browser => {
  const s = await voyage(browser, { width, theme: width === 390 ? 'midnight' : 'fieldnotes' }), { page } = s, w = `Sitting ${width}: `
  await s.tab('questions')
  await page.locator('#answer-ve_8-text').fill('Half a thought')
  await s.waiting('Go through them')
  await until(page, 'sitting-title')
  check(w + 'one thing at a time, counted, with no tab lit and focus on its heading', await s.heading() === 'Sitting, 1 of 3' && !await s.lit() && await page.locator('[data-sitting-card], [data-result]').count() === 1 && await page.locator('[data-decision=ve_7]').isVisible(), [await s.heading(), await s.lit()])
  check(w + 'the Voyage’s name stays above it', await s.text('#journal-title') === 'Charts with no signal')
  await page.locator('[data-sit=later]').click()
  check(w + 'Later goes on to the next, where the half-written words are', await s.heading() === 'Sitting, 2 of 3' && await page.locator('#answer-ve_8-text').inputValue() === 'Half a thought', await s.heading())
  // The Engine takes its time.
  await s.press('slow', 1500)
  await page.locator('#answer-ve_8-0').check()
  await page.locator('[data-sitting-action=answer]').click()
  await page.locator('[data-result]').waitFor({ timeout: 1000 })
  check(w + 'an answer still being recorded doesn’t hold it up', await s.heading() === 'Sitting, 3 of 3' && await s.focus() === 'sitting-title', [await s.heading(), await s.focus()])
  check(w + 'and still counts as waiting', await s.text('#voyage-waiting') === '3 need you', await s.text('#voyage-waiting'))
  // A step opened from here goes back here. Accepted there, the Sitting goes on.
  await page.locator('[data-result] [data-proof]').click()
  await until(page, 'step-title')
  check(w + 'a result’s checks open its step, with the way back to the Sitting', /Sitting/.test(await s.text('[data-step-back]')) && !await s.lit(), await s.text('[data-step-back]'))
  await page.keyboard.press('Escape')
  await page.locator('[data-result]').waitFor()
  check(w + 'Escape goes back to the same place in it', await s.heading() === 'Sitting, 3 of 3', await s.heading())
  await page.locator('[data-result] [data-proof]').click()
  await until(page, 'step-title')
  await page.locator('[data-view=step] [data-sitting-action=accept]').click()
  await until(page, 'sitting-title')
  check(w + 'accepting in the step goes on, with focus on the Sitting’s heading', await s.heading() === '1 left for later', await s.heading())
  await page.waitForFunction(() => window.__press.sent.length === 2)
  // One wasn’t recorded: it comes back before the Sitting ends. The other was.
  const sitting = { ve_8: { state: 'refused', kind: 'decision', said: 'A month\nHalf a thought', question: old.question, decision: old } }
  const accepted = steps.map(x => x.id !== 's2' ? x : { ...x, status: 'done', accepted: true, assignment: { ...x.assignment, accepted: { ...his, acceptedBy: 'owner', own: true, judgment: 'Accepted.' } } })
  await page.waitForTimeout(1600)
  await s.change({ ...base, revision: 5, steps: accepted, sitting })
  await page.locator('[data-decision=ve_8]').waitFor()
  const again = await page.locator('[data-decision=ve_8]').evaluate(el => [el.querySelector('[data-sitting-state]')?.dataset.sittingState, el.querySelector('input:checked')?.value, el.querySelector('textarea').value])
  check(w + 'a refused answer comes back, saying so, with the choice and the words as sent', again.join('|') === 'refused|A month|Half a thought', again)
  check(w + 'still inside the Sitting', /^Sitting, /.test(await s.heading()), await s.heading())
  await page.keyboard.press('Escape')
  await page.waitForFunction(() => !document.querySelector('#sitting-title'))
  check(w + 'Escape closes it, back on the tab it was opened from', await s.lit() === 'questions', await s.lit())
  check(w + 'what was sent went once each', (await s.sent()).map(r => r.action + ' ' + r.target).join() === 'answer ve_8,accept as-s2', await s.sent())
  check(w + 'no page errors', !(await s.errors()).length, await s.errors())
  await s.close()
})

part('Nothing left', async browser => {
  const s = await voyage(browser, { journal: { ...base, steps: unstarted, decisions: [harbor] } }), { page } = s
  await s.waiting('Go through them'); await until(page, 'sitting-title')
  await page.locator('#answer-ve_7-1').check(); await page.locator('[data-sitting-action=answer]').click()
  await page.waitForFunction(() => !/^Sitting/.test(document.querySelector('#sitting-title').textContent))
  check('The last answer on its way is said, and nothing more is asked', await s.heading() === 'Your last answers aren’t recorded yet', await s.heading())
  await s.change({ ...base, revision: 5, steps: unstarted, decisions: [], decided: [{ ...his, entry: 've_9', seq: 9, question: harbor.question, resolution: 'No, ask me first' }, ...settled], sitting: { ve_7: { state: 'recorded', kind: 'decision', said: 'No, ask me first', question: harbor.question, decision: harbor } } })
  await page.waitForFunction(() => document.querySelector('#sitting-title').textContent === 'Nothing waits for you')
  check('once it is recorded, nothing waits', !await page.locator('#voyage-waiting').count())
  await page.locator('[data-sit=close]').click()
  const on = await s.lit(); await s.tab('overview')
  check('and it ends on the Voyage, where he was', on === 'plan' && /No, ask me first/.test(await s.text('[data-kind=decided]')), on)
  await s.close()
})

part('Answered in its tab', async browser => {
  const s = await voyage(browser, { journal: { ...base, steps: unstarted, decisions: [harbor] } }), { page } = s
  await s.tab('questions')
  await page.locator('#answer-ve_7-0').check(); await page.locator('[data-sitting-action=answer]').click()
  await page.waitForFunction(() => window.__press.sent.length)
  await s.change({ ...base, revision: 5, steps: unstarted, decisions: [], decided: [], sitting: { ve_7: { state: 'recorded', kind: 'decision', said: 'Yes, on Wi-Fi only', question: harbor.question, decision: harbor } } })
  await page.locator('[data-decision=ve_7] [data-sitting-state=recorded]').waitFor()
  check('A question answered in Questions stays there, saying it is recorded', await s.lit() === 'questions')
  await s.tab('overview')
  check('until he leaves the tab', !(await s.tabs()).some(t => /^Questions/.test(t)), await s.tabs())
  await s.close()
})

part('Steps', async browser => {
  const s = await voyage(browser), { page } = s
  for (const [tab, from] of [['overview', '[data-kind=now]'], ['plan', '[data-plan]'], ['results', '[data-accepted]']]) {
    await s.tab(tab)
    const id = tab === 'results' ? 's1' : 's3', name = page.locator(`${from} [data-open-step=${id}]`).first()
    await name.click(); await until(page, 'step-title')
    const label = await s.text('[data-step-back]')
    if (tab === 'plan') await page.keyboard.press('Escape'); else await page.locator('[data-step-back]').click()
    await page.waitForFunction(() => !document.querySelector('#step-title'))
    check(`A step opened from ${tab} says where Back goes, and goes there, on its name`, label.toLowerCase() === tab && await s.lit() === tab && await page.evaluate(id => document.activeElement?.dataset.openStep === id, id), [label, await s.lit(), await s.focus()])
  }
  await s.close()
})

part('A failed check and a long report', async browser => {
  const long = Array.from({ length: 40 }, (_, i) => `Line ${i + 1} of what the engineer found in the marina.`).join('\n')
  const journal = { ...base, steps: steps.map(x => x.id !== 's2' ? x : { ...x, outcome: undefined, assignment: { ...x.assignment, handback: back(2, long), checks: [ran('cargo test -p charts', 0), ran('scripts/offline', 1)] } }) }
  for (const width of [1440, 390]) {
    const s = await voyage(browser, { width, journal }), { page } = s, w = `Results ${width}: `
    await s.tab('results')
    const card = page.locator('[data-result]')
    check(w + 'a failed check is said and drawn as one before Accept', await card.locator('[data-proof=bad]').count() === 1 && /1 of 2 checks failed/.test(await card.innerText()), await card.innerText())
    check(w + 'a plan that asked for nothing in particular says so', /The plan doesn’t say/.test(await card.innerText()))
    const height = await card.evaluate(el => el.offsetHeight)
    check(w + 'a long report is folded, so Accept is near', height < 900 && await card.locator('details[data-said]').count() === 1, height)
    await card.locator('summary').click()
    check(w + 'and opens whole', /Line 40 of/.test(await card.innerText()))
    check(w + 'nothing is wider than the window', await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    await s.close()
  }
})

part('Pages', async browser => {
  const engine = pagesEngine('demo', 9, true), hostDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tabs-press-'))
  fs.chmodSync(hostDir, 0o700)
  const h = pagesHost({ native: engine.native, ship: 'demo', hostDir, submit: w => w(), check() {}, stopped: () => false }), names = { list: h.list, latest: h.latest, read: h.page, draft: h.draft, keep: h.keep, discard: h.discard, 'use-saved': h.useSaved, save: h.save, arrange: h.arrange, place: h.place }
  engine.write('Tile store notes', 'Where the tiles live.')
  try {
    const s = await voyage(browser, { records: { state: 'ready', read: at, voyages: [] }, pages: (n, ...a) => names[n]({}, ...a.map(x => x ?? undefined)) }), { page } = s
    check('With no Page in the Voyage there is no Pages tab, and a Page can be started from Overview', !(await s.tabs()).some(t => /^Pages/.test(t)) && await page.locator('[data-journal] [data-kind=pages] [data-new-page]').isVisible(), await s.tabs())
    await page.locator('[data-journal] [data-kind=pages] [data-new-page]').click()
    await page.locator('.pages [aria-label="Page title"]').fill('Marina checklist')
    for (let i = 0; i < 100 && ![...engine.pages.values()].some(x => x.at(-1).version.title === 'Marina checklist'); i++) await page.waitForTimeout(50)
    await page.locator('nav [data-journey-row]').first().click(); await until(page, 'journal-title')
    await page.waitForFunction(() => document.querySelector('[data-voyage-views] [data-view=pages]'))
    check('A Page in it brings the tab, with how many', (await s.tabs()).includes('Pages 1'), await s.tabs())
    await s.tab('pages')
    check('which lists them', /Marina checklist/.test(await s.text('[data-journal]')), await s.text('[data-journal]'))
    await page.locator('[data-journal] [data-page-list] button', { hasText: 'Marina checklist' }).click()
    await page.locator('.pages [aria-label="Page title"]').waitFor()
    check('and opens one', await page.locator('.pages [aria-label="Page title"]').evaluate(el => el.value ?? el.textContent) === 'Marina checklist')
    await s.close()
  } finally { fs.rmSync(hostDir, { recursive: true }) }
})

part('A short window', async browser => {
  const s = await voyage(browser, { width: 1280, height: 520 }), { page } = s
  await s.tab('results'); await page.evaluate(() => { document.querySelector('main').scrollTop = 400 })
  const y = await page.evaluate(() => Math.round(document.querySelector('[data-voyage-views]').getBoundingClientRect().top - document.querySelector('main').getBoundingClientRect().top))
  check('In a short window the tabs still stay at the top', y === 0, y)
  await s.close()
})

part('Beside First mate', async browser => {
  for (const [width, beside] of [[1440, true], [1280, true], [1024, false], [768, false]]) {
    const s = await voyage(browser, { width }), { page } = s, w = `Beside ${width}: `
    const seen = await page.evaluate(() => { const t = document.querySelector('[data-voyage-views]'), b = document.querySelector('[data-beside]:not([hidden])'); return { cut: t.scrollWidth - t.clientWidth, beside: b ? b.offsetWidth : 0, main: document.querySelector('main').clientWidth } })
    check(w + (beside ? 'First mate stands beside it, at least 340 wide, and no tab is cut off' : 'one at a time'), beside ? seen.beside >= 340 && seen.main >= 460 && seen.cut <= 0 : !seen.beside && seen.cut <= 0, seen)
    await s.close()
  }
  const s = await voyage(browser), { page } = s
  const words = page.locator('[data-beside] [data-own-box] :is(textarea, [contenteditable=true])').first()
  await words.click(); await page.keyboard.type('Half a message')
  await page.evaluate(() => { const talk = document.querySelector('[data-beside]').firstElementChild; window.__kept = [talk, ...talk.querySelectorAll('*')] })
  for (const t of ['plan', 'questions', 'results']) await s.tab(t)
  await s.waiting('Go through them'); await until(page, 'sitting-title'); await page.keyboard.press('Escape')
  const same = await page.evaluate(() => window.__kept.filter(el => !el.isConnected).length)
  check('Going through the tabs and a Sitting never draws the conversation again', same === 0, same)
  // The line between them, by pointer and by key, and kept.
  const line = page.getByRole('separator', { name: 'Conversation width' }), wide = () => page.locator('[data-beside]').evaluate(el => Math.round(el.getBoundingClientRect().width)), kept = () => page.evaluate(() => window.__press.beside)
  const drag = async by => { const r = await line.boundingBox(), y = r.y + r.height / 2; await page.mouse.move(r.x + r.width / 2, y); await page.mouse.down(); await page.mouse.move(r.x + r.width / 2 + by, y, { steps: 6 }); await page.mouse.up(); await page.waitForTimeout(150) }
  const from = await wide(); await drag(-60)
  check('The line between the work and First mate drags', await wide() === from + 60 && await kept() === from + 60, [from, await wide(), await kept()])
  await drag(-2000); const most = await wide(); await drag(2000); const least = await wide()
  check('and stops with room for both', most > least && least === +await line.getAttribute('aria-valuemin') && most === +await line.getAttribute('aria-valuemax'), [least, most])
  await line.focus(); await page.keyboard.press('ArrowLeft'); await page.waitForTimeout(150); const one = await wide()
  await page.keyboard.press('ArrowRight'); await page.waitForTimeout(150); const back1 = await wide()
  await page.keyboard.press('End'); await page.waitForTimeout(150); const ends = [await wide()]; await page.keyboard.press('Home'); await page.waitForTimeout(150); ends.push(await wide())
  check('the arrow keys size it, and Home and End take it to its ends', one > least && back1 === least && Math.max(...ends) === most && Math.min(...ends) === least, [one, back1, ends])
  await drag(-40); const mine = await wide(); await s.tab('plan'); await page.locator('nav [data-place=home], nav [data-rail-home]').first().click(); await page.waitForTimeout(200); await page.locator('nav [data-journey-row]').click(); await until(page, 'journal-title')
  check('and it is as it was left on coming back', await wide() === mine && await kept() === mine, [mine, await wide()])
  check('and what was being written in it is still there', await words.evaluate(el => (el.value ?? el.textContent)) === 'Half a message')
  await s.close()
})

part('What isn’t in a Sitting', async browser => {
  const told = { key: 'as-s1:ve_60', kind: 'acceptance', target: 'as-s1', name: steps[0].title, how: 'no' }
  const journal = { ...base, steps: unstarted, decisions: [harbor], asking: [{ role: 'first-mate', kind: 'permission', voyage: 'harbor' }], told: [told] }
  const s = await voyage(browser, { journal }), { page } = s, menu = () => page.locator('[data-module-menu] button').allInnerTexts()
  await s.head(); await page.locator('#voyage-waiting').click()
  const names = await menu()
  check('A crew member’s question and an answer First mate may not have count as waiting, and are named', await s.text('#voyage-waiting') === '3 need you' && names.join('|').startsWith(`Go through them|First mate needs your permission|${harbor.question}|`) && /First mate may not have it/.test(names[3]) && names.length === 4, names)
  await page.keyboard.press('Escape')
  await s.waiting('may not have it')
  check('its name opens the Overview on that answer, with its Send', await s.lit() === 'overview' && await s.focus() === 'told-' + told.key && await page.locator('[data-untold] [data-tell]').isVisible(), await s.focus())
  await s.waiting('needs your permission')
  await page.waitForTimeout(400)
  check('and the crew member’s name opens its conversation', await page.locator('main [data-own-box]').isVisible() && !await page.locator('#journal-title:visible').count())
  await s.close()
})

// The head's count, its menu and the list under Needs you are one list.
for (const width of [1440, 390]) part('Needs you is what the head counts ' + width, async browser => {
  const told = { key: 'as-s1:ve_60', kind: 'acceptance', target: 'as-s1', name: steps[0].title, how: 'no' }
  const cases = { 'the quiz alone': { ...base, steps: unstarted, decisions: [], quiz }, 'the quiz and the rest': { ...base, quiz }, 'one answered and not recorded yet': { ...base, sitting: { ve_7: { state: 'held', kind: 'decision', said: 'No, ask me first', question: harbor.question, decision: harbor } } }, 'a plan to approve': { ...base, steps: unstarted, decisions: [], quiz: { approval: plan } },
    'the crew, a question and an answer not given': { ...base, steps: unstarted, decisions: [harbor], asking: [{ role: 'first-mate', kind: 'permission', voyage: 'harbor' }], told: [told] } }
  for (const [name, journal] of Object.entries(cases)) {
    const s = await voyage(browser, { width, journal, theme: width === 390 ? 'midnight' : 'fieldnotes' }), { page } = s, w = `${width}, ${name}: `
    const count = +await s.text('[data-kind=needs-you] [data-count]'), rows = await page.locator('[data-needs] > li >> visible=true').count(), leads = await page.locator('[data-needs] .primary >> visible=true').count(), said = await s.text('[data-needs]')
    await s.head(); const head = parseInt(await s.text('#voyage-waiting'))
    await page.locator('#voyage-waiting').click(); const menu = (await page.locator('[data-module-menu] button').allInnerTexts()).filter(x => x !== 'Go through them').length; await page.keyboard.press('Escape')
    check(w + 'the head, its menu and the list say the same', head > 0 && head === count && head === rows && head === menu, [head, count, rows, menu])
    check(w + 'one thing leads', leads === 1, said)
    await s.tab('overview')
    check(w + 'nothing is wider than the window', await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    if (journal.quiz === quiz) {
      const first = page.locator('[data-needs] > li').first()
      check(w + 'the quiz is first, in Home’s words', /First mate has 2 questions/.test(await first.innerText()) && (await first.innerText()).includes(quiz.questions[0].question), await first.innerText())
      await first.locator('button').click(); await page.waitForTimeout(300)
      check(w + 'and it opens in Questions', await s.lit() === 'questions' && await s.focus() === 'quiz-title', [await s.lit(), await s.focus()])
    }
    check(w + 'no page errors', !(await s.errors()).length, await s.errors()); await s.close()
  }
})

part('The sidebar counts what the plan counts', async browser => {
  const s = await voyage(browser, { journal: { ...base, decisions: [], steps: [steps[0], ...unstarted.slice(1, 2), ...steps.slice(2)] } }), nav = await s.text('nav')
  check('With nothing waiting, the sidebar, the tab and the plan all count what is accepted', /1\/4 accepted/.test(nav) && (await s.tabs()).includes('Plan 1 of 4 accepted'), [nav, await s.tabs()])
  await s.close()
})

part('Needs you stays', async browser => {
  const s = await voyage(browser), { page } = s, block = page.locator('[data-journal] [data-board-block][data-kind=needs-you]'), grip = block.locator('[data-board-handle]')
  await grip.focus(); await page.keyboard.press('Enter'); await page.locator('[data-module-menu]').waitFor()
  const rows = await page.locator('[data-module-menu] button').allInnerTexts()
  check('Needs you has no Remove, and its menu says it stays', !rows.some(x => /Remove|Hide/.test(x)) && rows.some(x => x.includes('Always stays on the page')), rows)
  await page.keyboard.press('Escape'); await grip.focus(); await page.keyboard.press('Delete'); await page.waitForTimeout(300)
  check('and Delete leaves it there', await block.count() === 1)
  await s.change({ ...base, revision: 5, steps: unstarted, decisions: [] }); await page.waitForTimeout(300)
  check('With nothing waiting it takes no room, and the head counts nothing', await block.evaluate(el => el.offsetHeight) === 0 && !await page.locator('#voyage-waiting:visible').count(), await s.text('[data-journal]'))
  await s.close()
  // Arranged without it, before it had to stay.
  const kept = [{ number: 1, layout: { v: 1, blocks: [{ id: 'd', kind: 'decided', shows: {}, column: 0, order: 0, width: 12, height: 0 }] } }]
  const t = await voyage(browser, { layouts: async what => what === 'list' ? { state: 'ok', layouts: kept } : { state: 'unavailable' } })
  check('An arrangement that left it out shows it again', await t.page.locator('[data-journal] [data-board-block][data-kind=needs-you]').isVisible(), await t.text('[data-journal]'))
  await t.close()
})

part('A long name and two questions', async browser => {
  const long = { ...base, voyage: { ...base.voyage, title: 'Keep every chart you have looked at so it opens with no signal at sea' } }
  const w = await voyage(browser, { journal: long, height: 900 })
  await w.tab('questions')
  const cards = await w.page.locator('[data-sitting-card]').evaluateAll(all => all.map(c => c.getBoundingClientRect()).map(r => [r.top, r.bottom]))
  check('Two two-choice questions fit whole under the tabs at 1440 by 900', cards.length === 2 && cards[1][1] <= 900, cards)
  const words = w.page.locator('#answer-ve_7-text'), tall = () => words.evaluate(x => x.offsetHeight), one = await tall()
  await words.fill('One\nTwo\nThree')
  check('the box for his own words starts at one line and grows', one < 50 && await tall() > one + 20, [one, await tall()])
  const line = await w.page.locator('[data-decision=ve_7]').evaluate(c => ['[data-sitting-action=answer]', '[data-talk=discuss]'].map(s => c.querySelector(s).getBoundingClientRect()).map(r => (r.top + r.bottom) / 2))
  check('Discuss stands on the same line as Record answer', Math.abs(line[0] - line[1]) < 2, line)
  await w.close()
  // A name of up to 80 characters stands whole on the Overview. A longer one is a goal in a name's place, and is cut to three lines.
  const n = await voyage(browser, { width: 390, theme: 'midnight', journal: long }), tallest = await n.page.locator('#journal-title').evaluate(h => [h.textContent, h.scrollHeight <= h.clientHeight + 1, Math.round(h.offsetHeight / parseFloat(getComputedStyle(h).lineHeight))])
  check('At 390 the Overview has the whole of a long name', tallest[0] === long.voyage.title && tallest[1] && tallest[2] > 2, tallest); await n.close()
  const longer = { ...long, voyage: { ...long.voyage, title: long.voyage.title + ', and say which of them are out of date' } }
  const s = await voyage(browser, { width: 390, theme: 'midnight', journal: longer }), { page } = s, lines = () => page.locator('#journal-title').evaluate(h => Math.round(h.offsetHeight / parseFloat(getComputedStyle(h).lineHeight)))
  check('and three lines of a name that is longer still, with all of it a hover away', await lines() === 3 && await page.locator('#journal-title').getAttribute('title') === longer.voyage.title, await lines())
  await s.tab('results')
  check('and the other tabs two lines of it', await lines() === 2, await lines())
  const who = 'Engineer’s result, passed on by First mate', card = await s.text('[data-result]')
  await page.locator('[data-result] [data-proof]').click(); await until(page, 'step-title')
  const step = await s.text('[data-view=step]')
  check('The card and the step name the same people for a result, once', [card, step].every(t => t.split(who).length === 2 && !/First mate says|handed it back/.test(t)), [card, step])
  check('and no exit code or commit shows before a check is opened', !/Exit\s\d|a1b2c3d/.test(card + step), step)
  const box = await page.locator('[data-sitting-action=accept]').boundingBox()
  check('With the long name, Accept is whole on a step’s first screen', box.y + box.height <= 844, box)
  await page.locator('[data-ran] summary').first().click()
  check('Opened, a check says who ran it, its exit code and its commit', /Engineer \(not\sindependent\) · Exit\s0 · at a1b2c3d/.test(await s.text('[data-ran]')), await s.text('[data-ran]'))
  await s.close()
})

part('Add, with no goal', async browser => {
  const { goal: _, ...voyageOnly } = base.voyage
  for (const journal of [base, { ...base, voyage: voyageOnly }]) {
    const s = await voyage(browser, { journal }), add = s.page.locator('[data-journal] [data-board-add]'), place = await seen(s.page, '[data-journal] [data-board-add]')
    await add.click()
    check(`Add stands below the tabs, and opens, ${journal.voyage.goal ? 'beside a goal' : 'with no goal'}`, place && await s.page.locator('[data-module-menu]').isVisible())
    await s.close()
  }
})

part('Read only and empty', async browser => {
  const { sitting: _, ...only } = base
  let s = await voyage(browser, { journal: only }), { page } = s
  await s.head(); await page.locator('#voyage-waiting').click()
  const menu = await page.locator('[data-module-menu] button').allInnerTexts()
  check('Where answers can’t be recorded there is no Sitting, and each thing still opens', menu[0] === harbor.question && menu.length === 3, menu)
  await page.keyboard.press('Escape'); await s.tab('results')
  check('and nothing offers to Accept', !await page.locator('[data-sitting-action]').count() && /Read only/.test(await s.text('[data-journal]')))
  await s.close()
  s = await voyage(browser, { journal: { ...base, steps: [], decisions: [], decided: [], revision: undefined } }); page = s.page
  check('A new Voyage shows no empty tabs, and says there is no plan yet', !(await s.tabs()).length && /There’s no plan yet\./.test(await s.text('[data-now]')) && !await page.locator('#voyage-waiting').count(), await s.tabs())
  await s.close()
})

;(async () => {
  const browser = await pw.chromium.launch({ executablePath: EXE, headless: true, args: ['--disable-background-networking'] })
  try { for (const [name, fn] of chosen(parts, only)) try { await fn(browser) } catch (error) { check(name + ': could not go on', false, error.message.split('\n').slice(0, 4).join(' ')) } } finally { await browser.close() }
  ended(results.length, results.filter(ok => !ok).length)
})()
