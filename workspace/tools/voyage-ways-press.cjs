// Development only. The ways starting a Voyage can go: a goal that isn't sent, is taken back, is cut off or can't be told
// from another, and a wait that is left and come back to. Pressed as voyage-press.cjs does, over the same stand-ins.
//
//   node workspace/tools/voyage-ways-press.cjs <staged src> [folder for pictures]
//
// Prints one line per check and exits 1 if any fails.
const { pw, EXE, X, NEW, COOL, HERE, quiz, steps, start, text, lit, blends, check, results } = require('./voyage-press.cjs')
const drawing = name => new RegExp(`^  ${name}: '(.*)',$`, 'm').exec(require('node:fs').readFileSync(require('node:path').join(__dirname, '../design/ui.ts'), 'utf8'))[1]

// Home holds still while it is looked at: held on a Mission, then First mate begins on a Voyage of another.
async function held(browser) {
  const s = await start(browser), { page } = s, at = 'held on Home: ', of = (v, scope) => Object.assign(v, { scope: 'mission:' + scope })
  try {
    await s.show(); await s.list([of(s.here, 'sea'), of(s.third, 'tide'), of(s.there, 'wind')]); await s.go('home'); await page.waitForTimeout(500)
    const order = () => page.locator('[data-home-work] [id^=home-mission-]').evaluateAll(all => all.map(x => x.id.slice(13)).join(' ')), was = await order(), tide = page.locator('#home-mission-tide'), box = await tide.boundingBox()
    await tide.evaluate(x => { window.__held = x }); await page.mouse.move(box.x + 20, box.y + box.height / 2); await page.mouse.down(); const down = await tide.boundingBox(), words = () => page.locator('[data-home-work], nav [role=tree]').allInnerTexts().then(x => x.join()), said = await words()
    s.add({ kind: 'you', text: 'Plan it', about: { kind: 'Voyage', id: NEW, name: COOL } }); await s.mate('working'); await s.show(); await page.waitForTimeout(500)
    check(at + 'nothing is drawn again under the press', await order() === was && await words() === said && await page.evaluate(() => window.__held.isConnected) && (await tide.boundingBox()).y === down.y, [was, await order(), said, await words()])
    await page.mouse.up(); await page.waitForTimeout(500)
    check(at + 'and it lands on what was pressed', await page.locator('[data-journal=mission]').isVisible() && await page.locator('[data-journal=mission]').innerText().then(x => /Light the harbour/.test(x)), await page.locator('main').innerText())
    await s.go('home'); await page.waitForTimeout(500)
    check(at + 'opened again, the Mission First mate is on comes first', await order() === 'wind sea tide', await order())
    await s.mate('idle'); await s.show(); await page.waitForTimeout(300)
    check(at + 'and it stays first while Home is open', await order() === 'wind sea tide', await order())
    check(at + 'nothing failed', !s.errors.length, s.errors)
  } finally { await s.close() }
}

// The wait itself: left and come back to, cut off, answered on the page, and the plan it ends in.
async function waiting(scene, at, one) {
  await scene('left and come back to', async ({ s, page, fresh, create, side, here }) => {
    const ago = ms => new Date(Date.now() - ms).toISOString(), card = page.locator('.journey [data-work]'), said = async () => await card.count() ? text(card) : 'no card: ' + await here()
    // Neither way of coming back has First mate report anything.
    const back = async reload => { if (reload) await page.reload(); else await s.go('home'); await page.waitForTimeout(500); await page.locator('nav [data-journey-row], nav [role=treeitem]', { hasText: COOL }).first().evaluate(x => (x.closest('button') ?? x.querySelector('button') ?? x).click()); await page.waitForTimeout(400); if (one) await side('page').catch(() => {}) }
    await fresh('Build something really cool. Now.'); await s.mate('working'); await create()
    await s.mate('working', '', { began: ago(372000), heard: ago(190000) }); await page.waitForTimeout(1100)
    for (const reload of [false, true]) {
      await back(reload); const now = await said()
      check(at + `minutes into a silent wait, ${reload ? 'the app opened again' : 'back from Home'}, the card is there with its clock and Stop`, /working on/.test(now) && /6:\d\d/.test(now) && await card.locator('[data-work-stop]').count() === 1, now)
    }
    await s.away(true); check(at + 'with the connection lost it still counts, and nothing offers to plan it again', /6:\d\d/.test(await said()) && !/Plan it with First mate/.test(await here()), await here()); await s.away(false)
    await s.mate('idle', 'failed', { text: 'API Error: 529 overloaded' })
    for (const reload of [false, true]) {
      await back(reload); const now = await said()
      check(at + `after a failure, ${reload ? 'the app opened again' : 'back from Home'}, it says so with Ask again`, /couldn’t finish/.test(now) && await card.locator('[data-work-again]').count() === 1, now)
      await s.shot(at.slice(0, -2) + '-failed-' + (reload ? 'reload' : 'home'))
    }
    // By the keyboard
    await card.locator('[data-work-again]').focus(); await page.keyboard.press('Enter'); await page.waitForTimeout(250)
    check(at + 'asked again, it says that, with its lantern lit', /^Asking First mate again/.test(await said()) && await card.locator('[data-lamp]').evaluate(x => !x.querySelector('[data-flight]') && x.offsetWidth > 0), await said())
    await s.mate('working'); check(at + 'and the keyboard is on Stop', await page.evaluate(() => document.activeElement.matches('.journey [data-work-stop]')), await page.evaluate(() => document.activeElement.outerHTML.slice(0, 120)))
    await page.keyboard.press('Enter'); await page.waitForTimeout(400)
    check(at + 'and, stopped, on Ask again', await page.evaluate(() => document.activeElement.matches('.journey [data-work-again]')), await page.evaluate(() => document.activeElement.outerHTML.slice(0, 120)))
    // Opened again on a narrow window, the conversation is put away.
    const away = page.locator('[data-beside-toggle] >> visible=true'); if (one && await away.count()) { await away.click(); await page.waitForTimeout(300) } else await side('talk')
    check(at + 'which the conversation calls the same', !/Send again/.test(await page.locator('[data-own-thread]').first().textContent()) && /Ask again/.test(await page.locator('[data-own-thread]').first().textContent()))
  })
  await scene('answered on the page', async ({ s, page, fresh, create, side, here }) => {
    const card = page.locator('.journey [data-work]')
    await fresh('Build something really cool. Now.'); await s.mate('working'); await create()
    s.j.ask(NEW); s.did('quiz_ask', { voyage: NEW, questions: quiz }, { voyage: NEW, asked: quiz.map(q => q.question) }); await s.mate('idle'); await s.show(); await side('page')
    await page.locator('.journey [data-needs] #open-quiz').click(); await page.waitForTimeout(300)
    for (let i = 0; i < 3; i++) { await page.locator('.journey [data-quiz-choice]').first().click(); await page.locator('.journey [data-quiz-answer]').click(); await page.waitForTimeout(350) }
    check(at + 'the last answer given in Questions, the same card is there, counting', await lit(page) === 'questions' && await card.count() === 1 && /Sending your answers to First mate/.test(await text(card)) && await card.locator('[data-work-time]').isVisible(), await here())
    const sent = await here(); check(at + 'nothing says First mate has them yet, and each answer is there once', !/First mate has them/.test(sent) && quiz.every(q => sent.split(q.question).length === 2), sent)
    await s.mate('working'); const now = await here()
    check(at + 'with its lantern, Stop and that he can leave', await card.locator('[data-lamp]').count() === 1 && await card.locator('[data-work-stop]').isVisible() && /You can leave/.test(now) && !/reading your answers now/.test(now), now)
    check(at + 'and the card is on screen', await card.evaluate(x => { const r = x.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight }))
    check(at + 'and no main button beside it', !await page.locator('.journey [data-quiz] .primary >> visible=true').count(), now)
    await s.shot(at.slice(0, -2) + '-questions-wait')
    s.j.plan(NEW, steps); s.did('voyage_plan', { voyage: NEW, steps }, { voyage: NEW, revision: 1, steps }); await s.mate('idle'); await s.show(); await page.waitForTimeout(300)
    check(at + 'and the plan opens in its tab when it comes', await lit(page) === 'plan' && await page.locator('.journey [data-approve-yes]').isVisible(), [await lit(page), await here()])
    await s.shot(at.slice(0, -2) + '-plan-came')
    // Beside the Voyage it would only lead to what is there, so the conversation has it once it is alone.
    const alone = page.locator('[data-side=talk]'); if (await alone.isVisible()) { await alone.click(); await page.waitForTimeout(300) } else await side('talk')
    const way = await blends(page, '[data-beside] [data-own-quiz] [data-quiz-foot]'); check(at + '“Read the plan” in the conversation lies on the card’s own colour', way[0], way)
  })
  await scene('stopped before First mate has begun', async ({ s, page, fresh, side, here }) => {
    s.run.state = 'starting'; await fresh('Build something really cool. Now.'); const card = page.locator('.journey [data-work]'), stop = card.locator('[data-work-stop]')
    check(at + 'while First mate starts, its card has Stop', /^Starting First mate/.test(await text(card)) && await stop.isVisible(), await here())
    await s.shot(at.slice(0, -2) + '-starting'); await stop.click(); await page.waitForTimeout(200)
    check(at + 'which stops it', s.calls.filter(c => c[0] === 'own' && c[1].action === 'stop').length === 1, s.calls.slice(-3))
  })
  await scene('a long plan nobody has approved', async ({ s, page, fresh, create, side, here }) => {
    await fresh('Build something really cool. Now.'); await s.mate('working'); await create(); await side('page')
    check(at + 'on the plan already, nothing offers a quiz', await page.locator('.journey [data-work]').count() === 1 && !await page.locator('.journey [data-quiz-line] >> visible=true').count(), await here())
    s.j.plan(NEW, Array.from({ length: 7 }, (_, i) => ({ ...steps[i % 3], title: 'Step ' + (i + 1) }))); await s.mate('idle'); await s.show(); await page.waitForTimeout(300); await side('page')
    const tab = await text(page.locator('[data-voyage-views] [data-view=plan]')), all = await here()
    check(at + 'it says 7 steps, and counts none as accepted or not started', /7 steps/.test(all) && !/0 of 7|not started/i.test(all + tab), [tab, all])
  })
  await scene('what a step waits for', async ({ s, page, fresh, create, side, here }) => {
    await fresh('Build something really cool. Now.'); await s.mate('working'); await create()
    s.j.plan(NEW, steps.map((x, n) => n === 2 ? { ...x, needs: ['s1', 's2'] } : x)); await s.mate('idle'); await s.show(); await side('page')
    check(at + 'a step says what it waits for', /After steps 1 and 2/.test(await here()), await here())
    await s.shot(at.slice(0, -2) + '-step-waits')
    s.j.plan(NEW, steps, { over: true }); await s.show(); const foot = page.locator('.journey [data-approve]')
    check(at + 'a plan where only that changed can’t be approved unseen', await page.locator('.journey [data-approve-yes]').count() === 0 && /This plan changed/.test(await text(foot)), await text(foot))
    await foot.locator('[data-approve-see]').click(); await page.waitForTimeout(200)
    check(at + 'and what changed is named', /No longer waits for “Draw three versions”/.test(await text(foot)) && !/The order of the steps/.test(await text(foot)), await text(foot))
    await s.shot(at.slice(0, -2) + '-step-freed')
  })
}
// With the one list of what needs the owner (desktop/attention.cjs), it alone counts, and nothing is said twice.
async function counted(scene, at) {
  const need = (id, key, title, more) => ({ id, key, title, kind: 'question', stuck: [], ...more })
  const list = { known: true, on: true, needs: [], gone: {}, voyages: [], unchecked: [], settings: { stuck: true, review: false, badge: true, quiet: [] }, mac: 'unasked' }
  await scene('with the one list', async ({ s, page, fresh, home, create }) => {
    const says = async needs => { list.needs = needs; await page.evaluate(() => window.__listed()); await page.waitForTimeout(250) }
    await fresh('Build something really cool. Now.'); await s.mate('working'); await s.mate('idle')
    const quiet = await home(); check(at + 'a goal that ended without a Voyage is on Home, and isn’t counted', /No Voyage yet.*First mate finished without starting a Voyage/.test(quiet) && !/Needs you/.test(quiet), quiet)
    await s.shot(at.slice(0, -2) + '-home-goal-listed')
    await says([need('ve_1', 'decision:' + HERE + ':ve_1', 'Which day?', { voyage: HERE, name: 'Remind students before class' })])
    const both = await home(); check(at + 'under what needs him, where something does', /Needs you 1 .*Which day\?.*No Voyage yet.*without starting a Voyage/.test(both), both)
    const id = s.lines.find(i => i.kind === 'you').id
    await says([need('stopped:' + id, 'role:first-mate', 'First mate stopped before answering you', { kind: 'stopped', stuck: ['First mate'], inConversation: true })])
    const once = await home(); check(at + 'and only once when the list has it', /stopped before answering you/.test(once) && !/without starting a Voyage/.test(once), once)
    await says([]); s.add({ kind: 'you', text: 'Go on', press: 'later' }); await s.mate('working'); await create()
    s.j.plan(NEW, steps); await s.mate('idle'); await s.show(); await says([need('plan:' + NEW, 'voyage:' + NEW, 'Approve First mate’s plan', { voyage: NEW, name: COOL })])
    await s.mate('working'); const row = (await page.locator('nav [role=treeitem]', { hasText: COOL }).allTextContents()).join(' | ')
    check(at + 'the sidebar keeps the list’s count while First mate is at work', /1 needs you/.test(row) && !/on it|Being planned|No Voyage yet/.test(row), row)
  }, { list })
  await scene('asked for changes and got the same plan, with the one list', async ({ s, page, fresh, home, create, side }) => {
    const says = async needs => { list.needs = needs; await page.evaluate(() => window.__listed()); await page.waitForTimeout(250) }
    await says([]); await fresh('Build something really cool. Now.'); await s.mate('working'); await create(); s.j.plan(NEW, steps); await s.mate('idle'); await s.show(); await side('page')
    await page.locator('[data-voyage-views] [data-view=plan]').click(); await page.waitForTimeout(900)
    await page.locator('.journey [data-approve-change]').click(); await page.locator('.journey [data-approve-form] textarea').fill('Use email.'); await page.waitForTimeout(700); await page.locator('.journey [data-approve-send]').click(); await page.waitForTimeout(400)
    await s.mate('working'); await s.mate('idle'); await s.show()
    await says([need('unchanged:' + NEW + ':m1', 'voyage:' + NEW, 'First mate finished without changing the plan', { kind: 'stopped', voyage: NEW, name: COOL })])
    const quiet = await home(); check(at + 'the same plan after changes were asked for: Home has it under what needs him', /Needs you 1 .*First mate finished without changing the plan/.test(quiet), quiet)
    await page.locator('[data-home-needs] button', { hasText: 'Open' }).first().click(); await page.waitForTimeout(600)
    const card = page.locator('.journey [data-work=over]')
    check(at + 'and Open goes to First mate’s card, with the way on', await card.count() === 1 && /finished without changing the plan/.test(await text(card)) && await card.getByRole('button', { name: 'Message First mate' }).isVisible() && await page.evaluate(() => !!document.activeElement?.closest('[data-work=over]')), [await card.count() && await text(card), await page.evaluate(() => document.activeElement?.outerHTML.slice(0, 160))])
    const all = await text(page.locator('.journey').first()); check(at + 'and nothing on the page says it is still changing it', !/is changing the plan/.test(all), all)
    await s.shot(at.slice(0, -2) + '-unchanged')
    if (at !== '390: ') return
    // The title bar at its fullest: the switch, what waits on First mate, the count, and on a step the way back.
    const bar = () => page.evaluate(() => [...document.querySelectorAll('header button, header [data-beside-switch]')].filter(b => b.checkVisibility()).map(b => { const r = b.getBoundingClientRect(); return [b.getAttribute('aria-label') || b.textContent.trim(), Math.round(r.left), Math.round(Math.max(r.right, ...[...b.querySelectorAll('svg, .mark')].filter(x => x.checkVisibility()).map(x => x.getBoundingClientRect().right))), b.parentElement.matches('header')] }))
    // The three that need a host this press has none of, as they stand there (browser/module-actions.ts).
    await page.evaluate(all => { for (const [name, svg] of all) { const b = document.createElement('button'); b.setAttribute(name, ''); b.ariaLabel = name; b.innerHTML = document.querySelector('header [data-do=settings]').innerHTML; b.querySelector('svg').innerHTML = svg; document.querySelector('[data-beside-toggle]').before(b) }
      const b = document.createElement('button'), word = document.createElement('span'); word.textContent = ' replies'; b.dataset.noteReplies = ''; b.ariaLabel = '12 replies'; b.innerHTML = document.querySelector('[data-note-start]').innerHTML; b.append('12', word); document.querySelector('[data-note-start]').before(b) }, [['data-note-start', drawing('note')], ['data-deck-start', drawing('layers')]])
    // Something waits on First mate all along, whenever the window looks again.
    await page.evaluate(() => { const talk = document.querySelector('[data-side=talk]'), waits = () => { if (!talk.hasAttribute('data-waits')) talk.setAttribute('data-waits', '') }; new MutationObserver(waits).observe(talk, { attributes: true }); waits() })
    for (const where of ['the Overview', 'a step']) {
      if (where === 'a step') { await page.locator('.journey [data-open-step]').first().click(); await page.waitForTimeout(400) }
      for (const width of [560, 390, 360]) {
        await page.setViewportSize({ width, height: 844 }); await page.waitForTimeout(250)
        const all = await bar(), top = all.filter(b => b[3]).sort((a, b) => a[1] - b[1])
        check(`${width}: on ${where} every button in the title bar is inside the window, and none lies over another`, top.length > 3 && all.every(b => b[1] >= 0 && b[2] <= width) && top.every((b, i) => !i || b[1] >= top[i - 1][2]), all)
        check(`${width}: on ${where} something waits on First mate, and the replies are there, by the note's sign and their number on a phone, 44 each way`, all.some(b => b[0] === '12 replies') && await page.locator('header [data-side=talk][data-waits]').isVisible() && await page.locator('header [data-note-replies]').evaluate((b, phone) => { const r = b.getBoundingClientRect(); return b.innerText.replace(/\s+/g, ' ') === (phone ? '12' : '12 replies') && b.querySelector('svg').checkVisibility() === phone && (!phone || r.width >= 44 && r.height >= 44) }, width < 544), all)
        for (const theme of ['midnight', 'fieldnotes']) { await page.evaluate(t => { document.documentElement.dataset.theme = t }, theme); await s.shot(`${width}-bar-${where.at(-1)}-${theme}`) }
      }
      await page.setViewportSize({ width: 390, height: 844 })
    }
  }, { list })
  await scene('left without a plan, with the one list', async ({ s, page, fresh, home, create, side }) => {
    const says = async needs => { list.needs = needs; await page.evaluate(() => window.__listed()); await page.waitForTimeout(250) }
    await says([]); await fresh('Build something really cool. Now.'); await s.mate('working'); await create(); await s.mate('idle'); await s.show()
    await says([need('planless:' + NEW + ':m1', 'voyage:' + NEW, 'First mate finished without a plan', { kind: 'stopped', voyage: NEW, name: COOL })])
    await side('page')
    const here = await text(page.locator('.journey').first()), row = (await page.locator('nav [role=treeitem]', { hasText: COOL }).allTextContents()).join(' | ')
    check(at + 'left without a plan: its page counts it, once, on First mate’s own card', (await text(page.locator('#voyage-waiting'))) === '1 needs you' && here.split('First mate finished without a plan').length === 2 && !/Nothing needs you/.test(here) && await page.locator('.journey [data-work=over] button').count() === 1, here)
    check(at + 'and so does the sidebar', /1 needs you/.test(row), row)
    await s.shot(at.slice(0, -2) + '-left')
    const onCard = () => page.evaluate(() => { const x = document.activeElement?.closest('[data-work=over]'), r = x?.getBoundingClientRect(); return !!r && r.top >= 0 && r.bottom <= innerHeight })
    await page.locator('#voyage-waiting').click(); await page.locator('[role=menuitem]', { hasText: 'without a plan' }).click(); await page.waitForTimeout(400)
    check(at + 'what waits leads to the card', await onCard(), await page.evaluate(() => document.activeElement?.outerHTML.slice(0, 160)))
    const quiet = await home(); check(at + 'Home has it under what needs him', /Needs you 1 .*First mate finished without a plan/.test(quiet), quiet)
    await s.shot(at.slice(0, -2) + '-home-left')
    await page.locator('[data-home-needs] button', { hasText: 'Open' }).first().click(); await page.waitForTimeout(600)
    check(at + 'and Open goes to the card', await onCard(), await page.evaluate(() => document.activeElement?.outerHTML.slice(0, 160)))
  }, { list })
}

;(async () => {
  const browser = await pw.chromium.launch({ executablePath: EXE, headless: true, args: ['--disable-background-networking'] })
  try {
    // A goal that wasn't sent, was taken back, was cut off, or can't be told from another
    for (const width of [1440, 390]) {
      const at = `${width}: `, one = width < 950
      const scene = async (name, run, more) => {
        for (const k in X) delete X[k]
        const s = await start(browser, { width, ...more }), { page } = s, box = page.locator('[data-beside] textarea[data-crew-composer]')
        const side = async n => { if (one) { await page.locator(`[data-side=${n}]`).click(); await page.waitForTimeout(200) } }
        const fresh = async words => { await page.evaluate(() => document.querySelector('[data-new-voyage]').click()); await page.waitForTimeout(400); await side('talk'); await box.fill(words); await box.press('Enter'); await page.waitForTimeout(250); await side('page') }
        const here = () => text(page.locator('.journey').first()), home = async () => { await s.go('home'); await page.waitForTimeout(300); return text(page.locator('main')) }
        const rows = () => page.locator('[data-rail-goal]').evaluateAll(all => all.map(x => x.textContent)), again = async () => { await page.reload(); await page.waitForTimeout(700); await s.show() }
        const create = async more => { await s.list([s.here, s.there]); s.did('voyage_create', { title: COOL, brief: 'x' }, { voyage: NEW, title: COOL }, more); await s.show(); await page.waitForTimeout(300) }
        await s.show(); await run({ s, page, fresh, here, home, rows, again, create, side })
        check(`${at}${name}: nothing failed, and nothing is wider than the window`, !s.errors.length && await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), s.errors)
        await s.close()
      }
      await scene('not sent', async ({ s, page, fresh, here, home, rows, again }) => {
        X.stuck = 'not-sent'; await fresh('Build something really cool. Now.')
        check(at + 'a goal that wasn’t sent says so, and never that First mate has it', /wasn’t sent/.test(await here()) && !/has your goal/.test(await here()) && await page.locator('[data-goal-send]').count() === 1, await here())
        await s.shot(at.slice(0, -2) + '-goal-not-sent')
        check(at + 'Home has it under Needs you', /Needs you.*Your goal wasn’t sent/.test(await home()), await home())
        await again(); const seen = await home()
        check(at + 'and still after the app was closed, with its row', /Your goal wasn’t sent/.test(seen) && /Not sent/.test((await rows()).join()), [seen, await rows()])
        await s.shot(at.slice(0, -2) + '-goal-home')
        await page.locator('[data-open-goal]').click(); await page.waitForTimeout(300)
        X.stuck = ''; await page.locator('[data-goal-send]').click(); await page.waitForTimeout(300)
        check(at + 'Send again sends it', s.calls.some(c => c[1]?.action === 'again') && !/wasn’t sent/.test(await here()) && await page.locator('.journey [data-work]').count() === 1, await here())
      })
      await scene('taken back', async ({ s, page, fresh, here, rows }) => {
        X.stuck = 'not-sent'; await fresh('Build something really cool. Now.'); const line = s.lines.pop(); await s.show()
        check(at + 'taken back, the page is at its start', /Say what you want/.test(await here()) && !(await rows()).length && !await page.locator('[data-new-title]').evaluate(x => x.readOnly), [await here(), await rows()])
        s.lines.push(line); await s.show(); check(at + 'and it is there again when it is brought back', /wasn’t sent/.test(await here()) && (await rows()).length === 1, [await here(), await rows()])
      })
      await scene('can’t be opened', async ({ s, page, fresh, here, create }) => {
        await fresh('Build something really cool. Now.'); await s.mate('working'); X.shut = true; await create()
        check(at + 'a Voyage that can’t be opened yet is named, and nothing says there is none', /First mate started “Build something really cool”/.test(await here()) && !/no Voyage yet/.test(await here()), await here())
        X.shut = false; await s.show(); await page.waitForTimeout(300)
        check(at + 'and opens by itself at the next read', s.on() === NEW && await page.locator('#journal-title').isVisible(), s.on())
      })
      await scene('two in one turn', async ({ s, page, fresh, here, rows, create, again, home }) => {
        await fresh('What is the weather like?'); await fresh('Build something really cool. Now.'); await s.mate('working'); await create(); await s.mate('idle'); await s.show()
        check(at + 'a Voyage that may be for either of two goals is named and opened only by a press', /First mate started “Build something really cool”.*can’t tell/.test(await here()) && s.on() === HERE, [await here(), s.on()])
        await s.shot(at.slice(0, -2) + '-goal-either')
        const last = page.locator('[data-rail-goal]').first(); await last.evaluate(x => x.click()); await page.waitForTimeout(300)
        check(at + 'on both pages', (await rows()).length === 2 && await page.locator('[data-goal-open]').count() === 1, [await rows(), await here()])
        await page.locator('[data-goal-off]').click(); await page.waitForTimeout(300)
        check(at + 'one can be taken off the list', (await rows()).length === 1, await rows())
        await again(); check(at + 'and stays off after the app was closed', (await rows()).length <= 1 && !/weather/.test((await rows()).join() + await home()), [await rows(), await home()])
      })
      await scene('cut off', async ({ s, page, fresh, rows, again, home, create }) => {
        await fresh('Build something really cool. Now.'); await s.mate('working'); await s.go('home'); await s.mate('idle', 'failed', { text: 'API Error: 529 overloaded' })
        check(at + 'one that failed is on Home', /First mate couldn’t finish your goal/.test(await home()), await home())
        s.lines.find(i => i.kind === 'you').unanswered = ''; delete s.run.ended; await again()
        check(at + 'one it answered without a Voyage too', /First mate finished without starting a Voyage/.test(await home()), await home())
        s.add({ kind: 'you', text: 'A tide clock', press: 'later' }); await s.mate('working'); await create(); await s.mate('idle'); await s.show()
        check(at + 'told more in the conversation, no “No Voyage yet” is left once it has one', !(await rows()).length && !/without starting a Voyage/.test(await home()), [await rows(), await home()])
      })
      await waiting(scene, at, one)
      await counted(scene, at)
    }
    await held(browser)
  } finally { await browser.close() }
  require('./ending.cjs').ended(results.length, results.filter(ok => !ok).length)
})()
