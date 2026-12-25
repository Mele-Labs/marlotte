// Development only. The two lists under a plan's steps, on the Plan tab and on First mate's card, pressed in headless
// Chromium against a staged renderer. The plan, the approval and what changed are the real desktop/quiz.cjs and
// sitting.cjs over a stand-in CLI.
//
//   node workspace/tools/plan-lines-press.cjs <staged src> [folder for pictures]
//
// Stage as quiz-press.cjs says. Prints one line per check and exits 1 if any fails.
const fs = require('node:fs'), path = require('node:path')
process.env.MARLOTTE_DIALOGUE_STAGE = process.argv[2]
const { pw, EXE, NEW, HERE, start } = require('./voyage-press.cjs'), { open, v, crewRole, until } = require('./mission-press.cjs')
const results = [], check = (name, ok, seen) => { results.push(!!ok); console.log((ok ? 'PASS ' : 'FAIL ') + name + (ok ? '' : ' | ' + JSON.stringify(seen))) }
const words = l => l.evaluate(x => x.innerText.replace(/\s+/g, ' ').trim())

const step = (title, outcome, needs) => ({ title, outcome, role: 'engineer', ...(needs ? { needs } : {}) }), line = (step, what, then) => ({ step, what, then })
const LAB = { title: 'Design lab for new components', steps: [
  step('The lab and its catalogue', 'You open Design Lab from the sidebar, find any of the app’s real components by family or search, and see its states in Midnight or Fieldnotes at Mac, narrow and phone widths, without your own appearance changing.'),
  step('Design a new component', 'Engineer first checks that Marlotte can keep takes, and asks you before changing how it stores things. Then you press New component, describe it, and the crew’s takes open in the lab, one at a time or side by side, where you can leave notes and ask for another round. Earlier rounds stay.', ['s1']),
  step('Build the one you pick', 'Build this on a take starts a Voyage with its own plan to approve, made from the take and your notes. Its result shows the component beside the take. It joins the catalogue the next time Marlotte updates.', ['s2'])],
lines: { wrong: [line('s2', 'A take fails, or Marlotte closes while takes are being made', 'Finished takes stay. You can start the others again.')], wont: [line('s1', 'Show Design Lab to other people', 'Only your own Marlotte has it for now.')] } }
const DELETE = { title: 'Delete a Page for good', steps: [
  step('Find every copy', 'You get a short list of each place a Page’s words are kept, and which of them can be cleared.'),
  step('Delete a Page for good', 'Marlotte asks you before it changes how it stores Pages, and makes a copy of your data first. Then, on an archived Page, you press Delete for good, see which copies will stay, that one included, and confirm. Every other copy is then gone.', ['s1']),
  step('Nothing brings it back by accident', 'Links say the Page was deleted, and an unsent draft of it can’t quietly become a new Page.', ['s2'])],
lines: { wrong: [line('s2', 'Marlotte closes while a Page is being deleted', 'The Page stays hidden, and deleting finishes when you open Marlotte again.')], wont: [
  line('s2', 'Bring back a deleted Page', 'Deleting is permanent. Only archived Pages can be deleted.'), line('s2', 'Take back what the crew already read', 'It went to the agent’s service. Change any password that was in it.'), line('s2', 'Open your data in an older Marlotte', 'Older versions can’t read it after this change.')] } }
const PLAIN = { title: 'Say the number of steps once', steps: [step('Say the number of steps once', 'A plan that waits for you says how many steps it has beside Approve only.')] }
// The same plan with one line other than it was.
const LATER = { ...LAB, lines: { ...LAB.lines, wrong: [{ ...LAB.lines.wrong[0], then: 'Finished takes stay. The others are lost, and you ask for a new round.' }] } }
const LISTS = /If something goes wrong A take fails, or Marlotte closes while takes are being made Finished takes stay\. You can start the others again\. What this won’t do Show Design Lab to other people Only your own Marlotte has it for now\./

// The plan's own Voyage, on its Plan tab.
async function opened(s, plan) {
  s.there.title = plan.title; s.there.goal = ''; await s.show(); await s.list([s.here, s.there])
  const page = s.store.write('Why this plan', 'Why.'); await s.paged()
  s.j.plan(NEW, plan.steps, { page, lines: plan.lines }); await s.show(); await s.go('home'); await s.page.waitForTimeout(300)
  await s.page.locator('[data-home-needs] [data-quiz-open]').first().click(); await s.page.waitForTimeout(600)
  await s.page.locator('[data-voyage-views] [data-view=plan]').click(); await s.page.waitForTimeout(400)
}
// First mate's card of a plan. Beside it is its own Voyage, or another.
async function carded(s, plan, own) {
  const { page } = s
  s.here.title = plan.title; s.here.goal = ''; s.there.title = 'Remind students before class'; await s.show(); await s.list([s.here, s.there])
  const it = s.store.write('Why this plan', 'Why.'); await s.paged()
  s.j.plan(HERE, plan.steps, { page: it, lines: plan.lines })
  s.add({ kind: 'you', text: 'Plan it, then show me.', about: { kind: 'Voyage', id: HERE, name: plan.title } }); await s.mate('working')
  s.did('voyage_plan', { voyage: HERE, steps: plan.steps }, { voyage: HERE, revision: 1, steps: plan.steps }); await s.mate('idle'); await s.show()
  if (page.viewportSize().width < 500) await s.talk()
  else { await s.go('home'); await page.waitForTimeout(300); await page.locator('nav').getByText(own ? plan.title : 'Remind students', { exact: false }).first().click() }
  await page.waitForTimeout(2300)
}
const fits = (page, sel) => page.locator(sel).last().evaluate(x => [...x.querySelectorAll('*')].every(y => y.getBoundingClientRect().right <= x.getBoundingClientRect().right + 1))
const press = async (s, l) => { await l.click(); await s.page.waitForTimeout(400); await s.idle(); await s.show(); await s.page.waitForTimeout(400) }

async function planTab(scene, at, theme) {
  const PLAN = '.journey [data-plan]'
  await scene('plan', async ({ s, page }) => {
    await opened(s, LAB); const said = await words(page.locator(PLAN))
    check(at + 'both lists are under the steps, and Approve under them', LISTS.test(said) && said.indexOf('What this won’t do') < said.lastIndexOf('Approve') && said.indexOf('Build the one you pick') < said.indexOf('If something goes wrong'), said)
    check(at + 'no line names a step, and each list is named for a screen reader', !/\bs[123]\b/.test(said) && await page.getByRole('region', { name: 'What this won’t do' }).count() === 1, said)
    check(at + 'and all of it fits', await fits(page, PLAN)); await s.shot(`plan-${at.slice(0, -2)}-${theme}`)
    await page.locator('[data-plan-lines]').last().scrollIntoViewIfNeeded(); await s.shot(`plan-lines-${at.slice(0, -2)}-${theme}`)
    // Approved, and then one line changes. Nothing else in the plan does.
    await page.waitForTimeout(1200); await press(s, page.locator('.journey [data-approve-yes]'))
    check(at + 'approved, the lists stay where they were', LISTS.test(await words(page.locator(PLAN))) && !await page.locator('.journey [data-approve-yes]').count(), await words(page.locator(PLAN)))
    await s.shot(`plan-approved-${at.slice(0, -2)}-${theme}`)
    s.j.plan(NEW, LATER.steps, { lines: LATER.lines }); await s.show(); await page.waitForTimeout(500)
    const see = page.locator('.journey [data-approve-see]'); if (await see.count()) await press(s, see)
    const rows = await page.locator('.journey [data-approve-changes] > li').evaluateAll(all => all.map(x => x.innerText.replace(/\s+/g, ' ')))
    check(at + 'one changed line is all that changed, with its list and what it was', rows.length === 1 && /^Changed in “If something goes wrong” ?A take fails.*The others are lost.*Was: Finished takes stay\. You can start the others again\.$/.test(rows[0]), rows)
    check(at + 'and it is to approve again', await page.locator('.journey [data-approve-yes]').count() === 1); await s.shot(`plan-changed-${at.slice(0, -2)}-${theme}`)
  })
  await scene('longest', async ({ s, page }) => {
    await opened(s, DELETE); check(at + 'three lines are drawn, and fit', await page.locator('#plan-wont + ul > li').count() === 3 && await fits(page, PLAN))
    await s.shot(`delete-${at.slice(0, -2)}-${theme}`); await page.setViewportSize({ ...page.viewportSize(), height: 1500 }); await page.waitForTimeout(1200); await s.shot(`delete-whole-${at.slice(0, -2)}-${theme}`)
  })
  await scene('none', async ({ s, page }) => {
    await opened(s, PLAIN); check(at + 'a plan with nothing to say has no list', !await page.locator('[data-plan-lines]').count() && await page.locator('.journey [data-approve-yes]').count() === 1)
    await s.shot(`none-${at.slice(0, -2)}-${theme}`)
  })
}
async function card(scene, at, theme) {
  const wide = at.startsWith('1200'), name = wide ? 'beside-340' : '390', C = '[data-own-plan]', of = page => page.locator(C + ' >> visible=true').last()
  await scene('card', async ({ s, page }) => {
    await carded(s, LAB); const said = await words(of(page)), width = await of(page).evaluate(x => x.closest('[data-beside]')?.offsetWidth)
    check(at + 'the whole card has the steps, both lists, the Page and Approve, in that order', LISTS.test(said) && /Build the one you pick.*If something goes wrong.*What this won’t do.*Read the plan’s Page.*Approve/.test(said), said)
    check(at + 'and it fits', await fits(page, C) && (!wide || width === 340), width); await s.shot(`card-${name}-${theme}`)
    await press(s, of(page).locator('[data-approve-yes]')); const fold = of(page).locator('[data-own-fold]')
    check(at + 'approved, it is a line with the lists inside its fold', await fold.count() === 1 && !LISTS.test(await words(of(page))), await words(of(page))); await s.shot(`card-approved-${name}-${theme}`)
    await fold.locator('summary').click(); await page.waitForTimeout(300)
    check(at + 'and they are there when it is opened', LISTS.test(await words(of(page))), await words(of(page))); await s.shot(`card-approved-open-${name}-${theme}`)
    s.j.plan(HERE, LATER.steps, { lines: LATER.lines }); await s.show(); await page.waitForTimeout(500)
    const see = of(page).locator('[data-approve-see]'); if (await see.count()) await press(s, see)
    const rows = await of(page).locator('[data-approve-changes] > li').evaluateAll(all => all.map(x => x.innerText.replace(/\s+/g, ' ')))
    check(at + 'on the card too, only the changed line is said to have changed', rows.length === 1 && /^Changed in “If something goes wrong”/.test(rows[0]), rows)
    await of(page).locator('[data-approve]').scrollIntoViewIfNeeded(); await page.waitForTimeout(600); await s.shot(`card-changed-${name}-${theme}`)
  }, { height: 1360 })
  if (wide) await scene('card, its Voyage open', async ({ s, page }) => {
    await carded(s, LAB, true); const said = await words(of(page))
    check(at + 'with its Voyage open beside it, the card is one line with the way to the plan', /Read the plan$/.test(said) && !/If something goes wrong/.test(said) && !await of(page).locator('[data-approve-yes]').count(), said)
    await s.shot(`card-own-voyage-${theme}`)
  })
}

// A step whose result they accepted, and which then says something else: on its page, and on the card that asks them again.
async function accepted(browser, width, theme) {
  const at = '2026-12-25T07:20:00Z', by = { level: 'recorded', by: 'first-mate', agent: true, at }, [, two] = DELETE.steps, w = `${width} ${theme}, accepted and changed: `, flat = async l => (await l.innerText()).replace(/\s+/g, ' ').trim()
  const list = (list, of) => of.map(({ what, then }) => ({ list, what, then })), wont = list('wont', DELETE.lines.wont), was = [...list('wrong', DELETE.lines.wrong), ...wont], now = [{ ...was[0], then: 'The Page comes back whole, and you delete it again.' }, ...wont]
  for (const [name, step] of [['line', {}], ['title', { title: 'Delete a Page for ever' }]]) {
    const row = { ...by, id: 's1', role: 'engineer', status: 'waiting', title: two.title, outcome: two.outcome, ...step, lines: now, assignment: { redo: 'plan', entry: 'as1', seq: 11, step: 's1', holder: { role: 'engineer', agent: true }, ...by, checks: [],
      handback: { entry: 'hb1', seq: 21, ...by, by: 'engineer', outcome: 'You can delete an archived Page for good, and see which copies stay.', refs: [], commits: [], claims: ['Deleted a Page and searched for its words'] },
      acceptedBefore: { ...by, by: 'owner', agent: false, own: true, judgment: 'Accepted.', acceptedBy: 'owner', asked: { title: two.title, outcome: two.outcome, lines: was } } } }
    const { page, context } = await open(browser, { width, height: 1100, theme, crew: { state: 'ready', roles: [{ ...crewRole('first-mate', 'First mate'), own: true, status: 'idle' }] }, own: [{ kind: 'you', text: 'Hello' }],
      journal: { state: 'ready', read: at, voyages: [v('delete', DELETE.title, 'ship', { started: true })], voyage: { slug: 'delete', title: DELETE.title, status: 'open', recorded: at, goal: '' }, revision: 4, omitted: 0, partial: false, sitting: {}, steps: [row], decisions: [], decided: [],
        quiz: { approval: { covers: ['ve_p'], asked: true, open: 've_p', revised: true, again: [step.title ?? two.title], from: [{ id: 's1', role: 'engineer', title: two.title, outcome: two.outcome, lines: was }], first: { n: 1, title: step.title ?? two.title, role: 'engineer' } } } } })
    const shot = async what => { if (process.argv[3]) { fs.mkdirSync(process.argv[3], { recursive: true }); await page.mouse.move(0, 0); await page.waitForTimeout(300); await page.screenshot({ path: path.join(process.argv[3], `${what}-${width}-${theme}.png`) }) } }
    const ROW = 'Changed in “If something goes wrong” Marlotte closes while a Page is being deleted The Page comes back whole, and you delete it again. Was: The Page stays hidden, and deleting finishes when you open Marlotte again.'
    if (width < 1024) await page.locator('[data-rail-toggle]').click()
    await page.locator('nav [data-journey-row]').click(); await until(page, 'journal-title'); await page.locator('[data-voyage-views] [data-view=results]').click()
    const card = page.locator('[data-result]'); await card.waitFor({ timeout: 5000 }); const said = await flat(card)
    const AGAIN = 'Once you approve the plan, this will be done again.', offers = () => page.locator('.journey[data-journal]').getByRole('button', { name: /^(Accept|Send back)$/ }).count()
    check(w + `${name}: the card names the changed line, says the step is done again, and offers no Accept`, said.split(ROW).length === 2 && said.endsWith(AGAIN) && !await offers(), said); if (name === 'line') await shot('results-changed')
    await card.locator('[data-proof]').click(); const box = page.locator('[data-reworded]'); await box.waitFor({ timeout: 5000 }); const both = await flat(box)
    check(w + `${name}: its page has ${name === 'line' ? 'the changed line alone' : 'both titles, and the line below'}`, both === (name === 'line' ? ROW : `When you accepted it ${two.title} Now ${step.title} ${ROW}`), both)
    const all = await flat(page.locator('.journey[data-journal]')); check(w + `${name}: its page says so once, and offers no Accept either`, all.split(AGAIN).length === 2 && !await offers(), all)
    check(w + `${name}: and it fits`, await fits(page, '[data-reworded]') && await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); await shot(name === 'line' ? 'step-changed' : 'step-retitled')
    await page.locator('[data-step-back]').click(); await page.locator('[data-voyage-views] [data-view=overview]').click(); await page.waitForTimeout(300); const over = await flat(page.locator('.journey[data-journal]'))
    check(w + `${name}: the plan is the one thing that waits for them`, await page.locator('[data-need]').count() === 1 && /Needs you 1 (⌘⇧D )?First mate changed the plan You approved an earlier version\. Read the plan/.test(over) && !/finished this|Look at it/.test(over), over); if (name === 'line') await shot('overview-changed'); await context.close()
  }
}

if (require.main === module) (async () => {
  const browser = await pw.chromium.launch({ executablePath: EXE, headless: true })
  try {
    for (const width of [1200, 390]) for (const theme of ['midnight', 'fieldnotes']) {
      const at = `${width}: `; await accepted(browser, width, theme)
      const scene = async (name, run, { height } = {}) => {
        const s = await start(browser, { width, theme }), { page } = s
        if (height) await page.setViewportSize({ width, height })
        await page.evaluate(() => localStorage.setItem('beside', '340')); await page.reload(); await page.evaluate(t => { document.documentElement.dataset.theme = t }, theme)
        await run({ s, page })
        check(`${at}${name}: nothing failed, and nothing is wider than the window`, !s.errors.length && await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), s.errors)
        await s.close()
      }
      await planTab(scene, at, theme); await card(scene, at, theme)
    }
  } finally { await browser.close() }
  require('./ending.cjs').ended(results.length, results.filter(ok => !ok).length)
})()
