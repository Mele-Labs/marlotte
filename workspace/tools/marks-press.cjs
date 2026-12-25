// Development only. The crew write `code` in almost everything. A Voyage whose every word has some, pressed in headless
// Chromium against a staged renderer whose bridges are stubs and whose records are invented. Not the packaged Electron build.
// With it, what real words did to the page: a goal for a name, a long command, and news in another Voyage.
//
//   node workspace/tools/marks-press.cjs <staged src> [folder for pictures]
//
// Stage as crew-press.cjs says. Prints one line per check and exits 1 if any fails.
const fs = require('node:fs'), path = require('node:path'), { ended } = require('./ending.cjs')
process.env.MARLOTTE_DIALOGUE_STAGE = process.argv[2]
const { open, v, crewRole, until, pw, EXE } = require('./mission-press.cjs'), { start: start2 } = require('./voyage-press.cjs'), { OURS } = require('../../desktop/quiz.cjs')
const shots = process.argv[3]
if (shots) fs.mkdirSync(shots, { recursive: true })
const at = '2026-12-23T17:20:00Z', by = { level: 'recorded', by: 'first-mate', agent: true, at }
const crew = { state: 'ready', roles: [{ ...crewRole('first-mate', 'First mate'), own: true, status: 'idle' }] }
const LONG = 'Added a `next` command that prints the next high tide for one harbor. It reads `tides.json`, finds the harbor by name whatever its capitals, and takes the first high tide after now.\n\nAn unknown harbor prints `Unknown harbor: <harbor>` and exits with 1, so a script can tell. The times stay in the harbor’s own zone, as `tides list` has them, and nothing was changed before.\n\nThe help names it too, after `tides list` and before `tides help`.'
const title = 'Add `tides next <harbor>` to the command', steps = [
  { id: 's1', title, outcome: '`tides next Rockport` prints one line, and `npm test` passes.', role: 'engineer', status: 'done', ...by,
    assignment: { entry: 'as1', seq: 11, step: 's1', holder: { role: 'engineer', agent: true }, ...by, checks: [],
      handback: { entry: 'hb1', seq: 21, ...by, by: 'engineer', outcome: LONG, refs: [], commits: [], claims: ['`npm test` passes, 14 tests', '`tides next Rockport` prints one line', '`tides next <harbor>` with a name that isn’t there exits with 1', 'The file `tides.json` is as it was'] } } },
  { id: 's2', title: 'Write `tides next` into the README', outcome: 'The README says what `tides next` prints.', role: 'engineer', status: 'waiting', ...by, needs: ['s1'] }]
const LONGNAME = 'Add a week view: tides week <harbor> prints seven days worked out from today, with each tide 50 minutes later per day, plus a --json option for every command, a README covering all commands with real output, and thorough tests for each command so that nothing breaks later'
const COMMANDS = ['git log --oneline -4 $B; git diff --stat main...$B; d=$(mktemp -d) && git worktree add $d $B && npm test --prefix $d; git worktree remove --force "$d"', 'node bin/tides.js week Rockport --json && node bin/tides.js next Camden && node bin/tides.js Rockport --json']
const goal = 'See the next high tide for one harbor with `tides next <harbor>`.'
const ask = { ...by, entry: 've_7', seq: 7, question: 'What should `tides next` print for a harbor it doesn’t know?', options: ['`Unknown harbor: <harbor>`\nThe same words `tides list` has', 'Nothing'], recommendation: '`Unknown harbor: <harbor>`\nIt matches `tides list`', waiting: 'owner' }
const ruled = { ...by, by: 'owner', agent: false, entry: 've_5', seq: 5, question: 'Which file has the times?', resolution: '`tides.json`' }
const listed = v('tides', 'Next high `tide`', 'ship', { started: true })
const base = { state: 'ready', read: at, voyages: [listed], voyage: { slug: 'tides', title: 'Next high `tide`', status: 'open', recorded: at, goal }, revision: 4, omitted: 0, partial: false, sitting: {}, steps, decisions: [ask], decided: [ruled],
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

// The host shows whichever Voyage has the newest record until it is told which to keep, as journal.cjs does.
const news = async browser => {
  const other = v('warn', 'Tide warnings', 'ship', { started: true }), two = { ...base, voyages: [listed, other] }
  const ways = { 'its row in the sidebar': 'nav [data-journey-row]', 'its card on Home': '[data-home-continue]', 'a result on Home': '[data-home-needs] li:has-text("Review step") button', 'a question on Home': '[data-home-needs] li:has-text("What should") button' }
  for (const [name, way] of Object.entries(ways)) for (const kept of [true, false]) {
    const w = `news elsewhere, in by ${name}${kept ? '' : ', with a first try that fails'}: `
    try {
      const { page, context } = await open(browser, { journal: two, crew, own: [{ kind: 'you', text: 'Hello' }] })
      await page.evaluate(([warn, kept]) => { const p = window.__press; let wanted, tries = 0
        window.offlineVoyage.stay = async () => { if (!kept && !tries++) return false; wanted = p.journal.voyage.slug; p.stays = (p.stays ?? 0) + 1; return true }
        p.news = () => { if (!wanted) p.journal = { ...p.journal, voyage: { slug: warn.slug, title: warn.title, status: 'open', recorded: warn.recorded } }; p.tell('voyage-changed') } }, [other, kept])
      await page.locator(way).first().click(); await until(page, 'journal-title').catch(() => {}); await page.waitForTimeout(150)
      const on = () => page.locator('[data-voyage-head] h1').textContent()
      if (!kept) await page.locator('[data-voyage-views] [data-view=plan]').click()
      const was = await on(); await page.waitForTimeout(150); await page.evaluate(() => window.__press.news()); await page.waitForTimeout(400)
      check(w + 'the page stays', was === 'Next high tide' && await on() === was, [was, await on()])
      for (const t of ['results', 'overview']) await page.locator(`[data-voyage-views] [data-view=${t}]`).click()
      check(w + 'and Marlotte is told once, not at every tab', await page.evaluate(() => window.__press.stays) === 1, await page.evaluate(() => window.__press.stays)); await context.close()
    } catch (error) { check(w + 'could not go on', false, error.message.split('\n')[0]) }
  }
}
// A result he sent back, with checks of the Engineer's own or none, says so once and waits for the next.
const sent = async browser => {
  for (const width of [1440, 390]) for (const theme of ['fieldnotes', 'midnight']) for (const claims of [true, false]) {
    const w = `${theme} ${width}, sent back with ${claims ? 'checks reported' : 'none'}: `, was = steps[0].assignment
    const returned = { ...by, by: 'owner', agent: false, reason: 'Say which harbors there are.' }, journal = { ...base, steps: [{ ...steps[0], status: 'running', assignment: { ...was, handback: { ...was.handback, claims: claims ? was.handback.claims : [], returned } } }, steps[1]] }
    const { page, context } = await open(browser, { width, height: width < 500 ? 844 : 900, theme, journal, crew, own: [{ kind: 'you', text: 'Hello' }] })
    try {
      if (width < 1024) await page.locator('[data-rail-toggle]').click()
      await page.locator('nav [data-journey-row]').click(); await until(page, 'journal-title'); await page.locator('[data-voyage-views] [data-view=results]').click()
      const card = page.locator('[data-result]'), proof = card.locator('[data-proof]'); await card.waitFor({ timeout: 5000 })
      const all = (await card.innerText()).replace(/\s+/g, ' ').trim(), says = (await proof.innerText()).replace(/\s+/g, ' ').trim()
      check(w + 'the button says what was checked and no more', says === (claims ? 'Engineer reported 4 checks' : 'No checks recorded'), says)
      check(w + 'with a plain ring and no red', await proof.getAttribute('data-proof') === '' && await proof.locator('svg').first().evaluate(x => !!x.querySelector('circle') && x.querySelectorAll('path').length === 0), await proof.innerHTML())
      check(w + 'his words are there once, with when', /You sent it back · [^“]*\d/.test(all) && all.split(returned.reason).length === 2 && all.split('sent it back').length === 2, all)
      check(w + 'and it ends on what comes next', all.endsWith('The next result will show here.'), all)
      check(w + 'with nothing left to press for it', !await card.locator('[data-sitting-action]').count())
      if (shots) { await card.scrollIntoViewIfNeeded(); await page.screenshot({ path: path.join(shots, `sent-${claims ? 'checks' : 'none'}-${width}-${theme}.png`) }) }
    } catch (error) { check(w + 'could not go on', false, error.message.split('\n')[0]) }
    await context.close()
  }
}
// Beside a result that changed after he accepted it: what was reported, what Marlotte wrote, and what he answered.
const talked = async browser => {
  const step = 'Add `tides next <harbor>` with tests', result = '`tides next` and `tides warn` now live side by side. `node tides.js next Rockport` prints the next tide and how long until it, and `node tides.js Rockport` prints the full day as before.'
  const own = [{ kind: 'you', text: `I accepted a result.\n\nVoyage: Next high \`tide\`\nStep: ${step}` }, { kind: 'you', from: 'Marlotte', text: `“${step}” clashes with “Warn of high water”\n\nVoyage: Next high \`tide\`` },
    { kind: 'tool', use: 'r1', name: OURS + 'voyage_report', input: { voyage: 'tides', step: 's1', result }, output: 'ok' }]
  const his = { ...by, by: 'owner', agent: false }, was = steps[0].assignment
  for (const width of [1440, 390]) for (const theme of ['fieldnotes', 'midnight']) for (const after of ['accepted it', 'sent it back']) {
    const w = `${theme} ${width}, changed after he ${after}: `, more = after === 'accepted it' ? { acceptedBefore: { ...his, own: true, judgment: 'Accepted.', acceptedBy: 'owner' } } : { before: [{ ...was.handback, entry: 'hb0', returned: { ...his, reason: 'Shorter.' } }] }
    const { page, context } = await open(browser, { width, height: width < 500 ? 844 : 900, theme, crew, own, journal: { ...base, steps: [{ ...steps[0], assignment: { ...was, ...more } }, steps[1]] } })
    const picture = async name => { if (shots) { await page.mouse.move(0, 0); await page.waitForTimeout(250); await page.screenshot({ path: path.join(shots, `${name}-${width}-${theme}.png`) }) } }
    try {
      if (width < 1024) await page.locator('[data-rail-toggle]').click()
      await page.locator('nav [data-journey-row]').click(); await until(page, 'journal-title'); await page.locator('[data-voyage-views] [data-view=results]').click()
      const card = page.locator('[data-result]'), flat = async x => (await x.innerText()).replace(/\s+/g, ' ').trim(); await card.waitFor({ timeout: 5000 })
      check(w + 'that is said once, above', (await flat(card)).split('Changed after you ' + after).length === 2 && await flat(card.locator('[data-proof]')) === 'Engineer reported 4 checks · No separate check is recorded', await flat(card)); await picture(after === 'accepted it' ? 'changed' : 'changed-back')
      if (after !== 'accepted it') continue
      if (width < 1024) await page.locator('[data-beside-toggle]').click()
      const told = page.locator('[data-beside] [data-result-card]'); await told.scrollIntoViewIfNeeded(); const has = await left(page), drawn = await page.locator('[data-beside] code[data-coded]').allInnerTexts()
      check(w + 'the conversation prints no backtick', !has.length, has); check(w + 'the step is code in both messages', drawn.filter(x => x === 'tides next <harbor>').length === 2, drawn); check(w + 'code is in line', await sits(page))
      const [text, button, whole] = await Promise.all(['> div', '> button', ''].map(x => (x ? told.locator(x) : told).evaluate(n => { const r = n.getBoundingClientRect(), c = getComputedStyle(n); return { left: r.left, top: r.top, bottom: r.bottom, width: r.width, inner: n.clientWidth - parseFloat(c.paddingLeft) - parseFloat(c.paddingRight) } })))
      check(w + 'the button is under the text, which has the whole width', button.top >= text.bottom && Math.abs(text.width - whole.inner) < 2 && Math.abs(button.left - text.left) < 2, { text, button, whole }); await picture('talked')
    } catch (error) { check(w + 'could not go on', false, error.message.split('\n')[0]) } finally { await context.close() }
  }
}
// A goal written where the name goes.
const named = async browser => {
  for (const [width, theme] of [[1440, 'midnight'], [390, 'fieldnotes']]) for (const by of width > 500 ? ['Return', 'the message box', 'words already there'] : ['Return', 'the message box']) {
    const w = `${theme} ${width}, a goal in the title, on by ${by}: `
    try {
      const s = await start2(browser, { width, theme }), { page } = s, side = async n => { if (width < 950) { await page.locator(`[data-side=${n}]`).click(); await page.waitForTimeout(200) } }
      const box = page.locator('[data-beside] textarea[data-crew-composer]'), title = page.locator('[data-new-title]')
      await s.show(); await page.evaluate(() => document.querySelector('[data-new-voyage]').click()); await page.waitForTimeout(400)
      if (by === 'words already there') await box.fill('And it must be quick.')
      await side('page'); await title.click(); await title.fill(LONGNAME)
      check(w + 'the title takes all of it', await title.inputValue() === LONGNAME)
      if (by === 'Return') await title.press('Enter'); else { await side('talk'); await box.click(); if (width < 950) await page.keyboard.type('!') }
      await page.waitForTimeout(200); const said = await box.inputValue()
      check(w + 'every word is in the message', said.includes(LONGNAME) && (by !== 'words already there' || said.includes('And it must be quick.')), said)
      if (shots && by === 'Return') { await page.mouse.move(0, 0); await page.screenshot({ path: path.join(shots, `new-${width}-${theme}.png`) }) }
      await side('page'); const called = await title.inputValue(); check(w + 'and the title is a short one', called && called.length <= 80 && LONGNAME.startsWith(called), called)
      await side('talk'); await box.click(); await box.press('Enter'); await page.waitForTimeout(200); const sent = s.calls.filter(c => c[1]?.action === 'send').at(-1)?.[1]
      check(w + 'and First mate gets it all, with no name to keep', sent?.text?.includes(LONGNAME) && (sent.beside ?? sent.about)?.name === 'Untitled', sent); await s.close()
    } catch (error) { check(w + 'could not go on', false, error.message.split('\n')[0]) }
  }
}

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
        await tab(page, 'results'); await page.locator('#voyage-waiting').click()
        await plain(page, 'the menu of what waits'); await page.keyboard.press('Escape')
        await tab(page, 'results')
        const card = page.locator('[data-result]'), says = card.locator('[data-said] summary > span').first()
        check(w + 'the result’s button says the checks are the Engineer’s own, with no tick', (await card.locator('[data-proof]').innerText()).replace(/\s+/g, ' ').trim() === 'Engineer reported 4 checks · No separate check is recorded' && await card.locator('[data-proof]').getAttribute('data-proof') === '', await card.locator('[data-proof]').innerText())
        const cut = await says.evaluate(x => { const c = getComputedStyle(x), l = parseFloat(c.lineHeight); return { clamp: c.webkitLineClamp, over: c.textOverflow, lines: x.getBoundingClientRect().height / l, more: x.scrollHeight > x.clientHeight } })
        check(w + 'a long result is cut at four whole lines, with no ellipsis of its own', cut.clamp === 'none' && cut.over === 'clip' && Math.abs(cut.lines - 4) < .05 && cut.more, cut)
        await plain(page, 'Results'); await card.scrollIntoViewIfNeeded(); await shot(page, 'result')
        await card.locator('[data-proof]').click(); await until(page, 'step-title')
        if (width > 500) check(w + 'the title bar has the step’s name without the marks', await page.locator('nav, header').evaluateAll(all => all.some(x => x.innerText.includes('Add tides next <harbor> to the command'))))
        check(w + 'what the Engineer checked is drawn with its code', (await codes(page, '[data-view=step]')).includes('npm test'), await codes(page, '[data-view=step]'))
        await plain(page, 'the step'); await shot(page, 'step')
        await context.close()
        const n = await start({ ...planned, handoff: base.handoff }); await inside(n.page); await tab(n.page, 'plan')
        const note = n.page.locator('[data-handoff]'), told = 'Accept the next command'
        check(w + 'a note to the crew is one closed line on the Plan, in its writer’s name', (await note.innerText()).trim() === 'First mate’s note to the crew', await note.innerText()); await note.scrollIntoViewIfNeeded(); await shot(n.page, 'note')
        await note.locator('summary').click(); check(w + 'and opens whole', (await note.innerText()).includes(told) && /tides\.json is being read/.test(await note.innerText()), await note.innerText())
        await plain(n.page, 'the open note'); await shot(n.page, 'note-open'); await n.page.evaluate(() => window.__press.tell('voyage-changed')); await n.page.waitForTimeout(200)
        check(w + 'and stays open as the page is read again', (await note.innerText()).includes(told)); await n.context.close()
        const p = await start(planned); await inside(p.page); await tab(p.page, 'plan')
        check(w + 'Approve this plan? names the step with its code', (await codes(p.page, '[data-approve]')).join() === 'tides next <harbor>', await codes(p.page, '[data-approve]'))
        await plain(p.page, 'the plan'); await shot(p.page, 'plan'); await p.context.close()
        const q = await start(quiz); await inside(q.page); await tab(q.page, 'questions')
        const words = await codes(q.page, '[data-quiz]')
        check(w + 'a question has its code in why, the choices, the reason and So far', ['tides next Rockport', 'tides --next', 'tides list', 'tides.js', 'next'].every(x => words.includes(x)), words)
        await plain(q.page, 'Questions'); await shot(q.page, 'quiz'); await q.context.close()
        const c = await start(planned); await inside(c.page); await tab(c.page, 'plan'); await c.page.locator('[data-approve-change]').click()
        const look = x => { const s = getComputedStyle(x), r = x.getBoundingClientRect(); return [s.borderTopWidth, s.borderTopStyle, s.borderTopColor, s.backgroundColor, s.borderRadius, s.paddingLeft, r.height] }
        const asks = await c.page.locator('[data-approve-form] textarea').evaluate(look); await shot(c.page, 'change'); await c.context.close()
        const b = await start(base); await inside(b.page); await tab(b.page, 'results'); await b.page.locator('[data-return-open]').first().click()
        const sends = await b.page.locator('[data-send-back] textarea').first().evaluate(look); await b.context.close()
        check(w + 'What should change? is the same box on a plan as on a result', asks[1] === 'solid' && parseFloat(asks[0]) >= 1 && JSON.stringify(asks) === JSON.stringify(sends), [asks, sends])
        const l = await start({ ...base, voyage: { ...base.voyage, title: LONGNAME }, voyages: [{ ...listed, title: LONGNAME }] }), brief = LONGNAME.slice(0, 40)
        const tall = await l.page.locator('[data-home-work] li > button strong').evaluate(x => x.getBoundingClientRect().height / parseFloat(getComputedStyle(x).lineHeight)); check(w + 'on its card it takes two lines at most', tall < 2.1, tall)
        const names = await l.page.locator('main').innerText(); await l.page.locator('[data-home-work]').scrollIntoViewIfNeeded(); await shot(l.page, 'home-long')
        check(w + 'a goal kept as a name is short on Home, wherever it is', names.split(brief).length > 2 && !names.includes(LONGNAME.slice(0, 90)), names)
        await inside(l.page); const head = await l.page.locator('#journal-title').evaluate(x => ({ text: x.textContent, whole: x.title, lines: x.getBoundingClientRect().height / parseFloat(getComputedStyle(x).lineHeight) }))
        check(w + 'and over its page, with all of it a hover away', head.text.length <= 81 && head.text.endsWith('…') && head.whole === LONGNAME && head.lines < 3.1, head); await shot(l.page, 'long')
        await l.context.close()
        const lines = [{ kind: 'you', text: 'Show me the next tide.' }, ...COMMANDS.map((command, n) => ({ kind: 'tool', use: 'c' + n, name: 'Bash', input: { command }, output: 'ok' }))]
        const r = await open(browser, { width, height: width < 500 ? 844 : 900, theme, journal: base, crew, own: lines }); await inside(r.page)
        if (width < 1024) await r.page.locator('[data-beside-toggle]').click()
        const rows = r.page.locator('[data-beside] [data-did-mark]:visible'); await rows.first().waitFor({ timeout: 5000 }).catch(() => {})
        const cut2 = await rows.evaluateAll(all => all.map(m => { const words = m.parentElement.querySelector('[data-did-words]'), code = words.querySelector('code'), g = m.querySelector('svg').getBoundingClientRect(); return { icon: [m.getBoundingClientRect().width, g.width, g.height], says: words.textContent, parts: code?.children.length, over: code?.scrollWidth > code?.clientWidth && words.scrollWidth <= words.clientWidth, end: code && getComputedStyle(code).textOverflow } }))
        check(w + 'a long command is cut once, at its end, and its icon keeps its size', cut2.length >= COMMANDS.length && cut2.every(x => x.icon.every(n => n >= 14) && x.icon[1] === x.icon[2]) && COMMANDS.every(c => cut2.some(x => x.says === c && x.parts === 0 && x.over && x.end === 'ellipsis')), cut2); await shot(r.page, 'commands'); await r.context.close()
      } catch (error) { check(w + 'could not go on', false, error.message.split('\n')[0]) }
    }
    await news(browser); await named(browser); await sent(browser); await talked(browser)
  } finally { await browser.close() }
  ended(results.length, results.filter(ok => !ok).length)
})()
