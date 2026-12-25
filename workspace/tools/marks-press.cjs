// Development only. The crew write `code` in almost everything. A Voyage whose every word has some, pressed in headless
// Chromium against a staged renderer whose bridges are stubs and whose records are invented. Not the packaged Electron build.
//
//   MARLOTTE_DIALOGUE_STAGE=<staged src> node workspace/tools/marks-press.cjs [render folder]
//
// Stage as crew-press.cjs says. Prints one line per check and exits 1 if any fails.
const fs = require('node:fs'), path = require('node:path'), { ended } = require('./ending.cjs')
const { open, v, crewRole, until, pw, EXE } = require('./mission-press.cjs')
const shots = process.argv[2]
if (shots) fs.mkdirSync(shots, { recursive: true })
const at = '2026-12-23T17:20:00Z', by = { level: 'recorded', by: 'first-mate', agent: true, at }
const crew = { state: 'ready', roles: [{ ...crewRole('first-mate', 'First mate'), own: true, status: 'idle' }] }
const LONG = 'Added a `next` command that prints the next high tide for one harbor. It reads `tides.json`, finds the harbor by name whatever its capitals, and takes the first high tide after now.\n\nAn unknown harbor prints `Unknown harbor: <harbor>` and exits with 1, so a script can tell. The times stay in the harbor’s own zone, as `tides list` has them, and nothing was changed before.\n\nThe help names it too, after `tides list` and before `tides help`.'
const title = 'Add `tides next <harbor>` to the command', steps = [
  { id: 's1', title, outcome: '`tides next Rockport` prints one line, and `npm test` passes.', role: 'engineer', status: 'done', ...by,
    assignment: { entry: 'as1', seq: 11, step: 's1', holder: { role: 'engineer', agent: true }, ...by, checks: [],
      handback: { entry: 'hb1', seq: 21, ...by, by: 'engineer', outcome: LONG, refs: [], commits: [], claims: ['`npm test` passes, 14 tests', '`tides next Rockport` prints one line', '`tides next <harbor>` with a name that isn’t there exits with 1', 'The file `tides.json` is as it was'] } } },
  { id: 's2', title: 'Write `tides next` into the README', outcome: 'The README says what `tides next` prints.', role: 'engineer', status: 'waiting', ...by, needs: ['s1'] }]
const goal = 'See the next high tide for one harbor with `tides next <harbor>`.'
const ask = { ...by, entry: 've_7', seq: 7, question: 'What should `tides next` print for a harbor it doesn’t know?', options: ['`Unknown harbor: <harbor>`\nThe same words `tides list` has', 'Nothing'], recommendation: '`Unknown harbor: <harbor>`\nIt matches `tides list`', waiting: 'owner' }
const ruled = { ...by, by: 'owner', agent: false, entry: 've_5', seq: 5, question: 'Which file has the times?', resolution: '`tides.json`' }
const listed = v('tides', 'Next high tide', 'ship', { started: true })
const base = { state: 'ready', read: at, voyages: [listed], voyage: { slug: 'tides', title: 'Next high tide', status: 'open', recorded: at, goal }, revision: 4, omitted: 0, partial: false, sitting: {}, steps, decisions: [ask], decided: [ruled],
  handoff: { ...by, from: 'first-mate', next: 'Accept the `next` command, then the README.', inFlight: ['`tides.json` is being read'], questions: [] } }
const unstarted = steps.map(({ assignment, ...s }) => ({ ...s, status: 'waiting' }))
const planned = { ...base, steps: unstarted, decisions: [], handoff: undefined, quiz: { approval: { covers: ['ve_30'], asked: true, open: 've_30', first: { n: 1, title, role: 'engineer' } } } }
const quiz = { ...base, steps: [], decisions: [], decided: [], handoff: undefined, quiz: { id: 'qz', told: 'no', covers: ['q1', 'q2'], answers: [{ pick: 0, words: '', state: 'recorded' }, null], questions: [
  { entry: 'q1', question: 'Where should `next` live?', choices: [{ choice: 'In `tides.js`', recommended: true }, { choice: 'On its own', recommended: false }] },
  { entry: 'q2', question: 'How is it called?', why: 'People already type `tides list`.', reason: 'It reads like `tides list`.', choices: [{ choice: '`tides next Rockport`', about: 'As `tides list` is', recommended: true }, { choice: '`tides --next`', recommended: false }] }] } }

const results = [], check = (name, ok, seen) => { results.push(!!ok); console.log((ok ? 'PASS ' : 'FAIL ') + name + (ok ? '' : ' | ' + JSON.stringify(seen))) }
// Every backtick that can be seen, or heard, or read in a tip, outside a field.
const left = page => page.evaluate(() => [...document.body.querySelectorAll('*')].flatMap(x => [
  ...(x.matches('script, style, textarea') ? [] : [...x.childNodes].filter(n => n.nodeType === 3).map(n => n.data)), x.getAttribute('aria-label'), x.getAttribute('title')]).filter(t => t?.includes('`')).concat(document.title.includes('`') ? document.title : [], document.querySelector('harbor') ? 'an element' : []))
const codes = (page, sel) => page.locator(sel + ' code[data-coded] >> visible=true').allInnerTexts()
// Code is in the line of its words, never a piece of its own, tiny, or past the page's edge.
const sits = page => page.evaluate(() => [...document.querySelectorAll('code[data-coded]')].filter(x => x.checkVisibility() && !x.closest('[data-said]')).every(x => {
  const c = getComputedStyle(x), p = getComputedStyle(x.parentElement), r = x.getBoundingClientRect(); return !/flex|grid/.test(p.display) && parseFloat(c.fontSize) >= 11 && parseFloat(c.fontSize) <= parseFloat(p.fontSize) && r.right <= innerWidth + 1 && /mono|menlo/i.test(c.fontFamily) }))

;(async () => {
  const browser = await pw.chromium.launch({ executablePath: EXE, headless: true })
  try {
    for (const width of [1440, 390]) for (const theme of ['fieldnotes', 'midnight']) {
      const w = `${theme} ${width}: `, shot = async (page, name) => { await page.mouse.move(0, 0); await page.waitForTimeout(250); if (shots) await page.screenshot({ path: path.join(shots, `${name}-${width}-${theme}.png`) }) }
      const start = async journal => { const { page, context } = await open(browser, { width, height: width < 500 ? 844 : 900, theme, journal, crew, own: [{ kind: 'you', text: 'Show me the next tide.' }], layouts: async what => what === 'list' ? { state: 'ok', layouts: [] } : { state: 'unavailable' } }); await page.emulateMedia({ reducedMotion: 'reduce' }); return { page, context } }
      const inside = async page => { if (width < 1024) await page.locator('[data-rail-toggle]').click(); await page.locator('nav [data-journey-row]').click(); await until(page, 'journal-title') }
      const tab = async (page, name) => { await page.locator(`[data-voyage-views] [data-view=${name}]`).click(); await page.waitForFunction(n => document.querySelector('[data-voyage-views] [aria-current]')?.dataset.view === n, name) }
      const plain = async (page, name) => { const has = await left(page); check(w + name + ' prints no backtick, in its text or its names', !has.length, has); check(w + name + ' has its code in line, as large as it can be read', await sits(page)) }
      try {
        const { page, context } = await start(base)
        await plain(page, 'Home'); await shot(page, 'home')
        await inside(page)
        check(w + 'the goal is drawn with its code, escaped', (await codes(page, '.voyage-goal')).join() === 'tides next <harbor>', await codes(page, '.voyage-goal'))
        await plain(page, 'the Overview'); await shot(page, 'overview')
        await page.locator('#voyage-waiting').click()
        await plain(page, 'the menu of what waits'); await page.keyboard.press('Escape')
        await tab(page, 'results')
        const card = page.locator('[data-result]'), says = card.locator('[data-said] summary > span').first()
        check(w + 'the result’s button says the checks are the Engineer’s own, with no tick', (await card.locator('[data-proof]').innerText()).replace(/\s+/g, ' ').trim() === 'Engineer reported 4 checks · Nobody else has checked' && await card.locator('[data-proof]').getAttribute('data-proof') === '', await card.locator('[data-proof]').innerText())
        const cut = await says.evaluate(x => { const c = getComputedStyle(x), l = parseFloat(c.lineHeight); return { clamp: c.webkitLineClamp, over: c.textOverflow, lines: x.getBoundingClientRect().height / l, more: x.scrollHeight > x.clientHeight } })
        check(w + 'a long result is cut at four whole lines, with no ellipsis of its own', cut.clamp === 'none' && cut.over === 'clip' && Math.abs(cut.lines - 4) < .05 && cut.more, cut)
        await plain(page, 'Results'); await card.scrollIntoViewIfNeeded(); await shot(page, 'result')
        await card.locator('[data-proof]').click(); await until(page, 'step-title')
        if (width > 500) check(w + 'the title bar has the step’s name without the marks', await page.locator('nav, header').evaluateAll(all => all.some(x => x.innerText.includes('Add tides next <harbor> to the command'))))
        check(w + 'what the Engineer checked is drawn with its code', (await codes(page, '[data-view=step]')).includes('npm test'), await codes(page, '[data-view=step]'))
        await plain(page, 'the step'); await shot(page, 'step')
        await context.close()
        const p = await start(planned); await inside(p.page); await tab(p.page, 'plan')
        check(w + 'Approve this plan? names the step with its code', (await codes(p.page, '[data-approve]')).join() === 'tides next <harbor>', await codes(p.page, '[data-approve]'))
        await plain(p.page, 'the plan'); await shot(p.page, 'plan'); await p.context.close()
        const q = await start(quiz); await inside(q.page); await tab(q.page, 'questions')
        const words = await codes(q.page, '[data-quiz]')
        check(w + 'a question has its code in why, the choices, the reason and So far', ['tides next Rockport', 'tides --next', 'tides list', 'tides.js', 'next'].every(x => words.includes(x)), words)
        await plain(q.page, 'Questions'); await shot(q.page, 'quiz'); await q.context.close()
      } catch (error) { check(w + 'could not go on', false, error.message.split('\n')[0]) }
    }
  } finally { await browser.close() }
  ended(results.length, results.filter(ok => !ok).length)
})()
