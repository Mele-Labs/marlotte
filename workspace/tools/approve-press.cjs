// Development only. What is approved is in sight wherever it can be approved: how many steps the plan has and its first
// one, or what changed. Pressed as voyage-press.cjs does, over the same stand-ins, with two other things waiting.
//
//   node workspace/tools/approve-press.cjs <staged src> [folder for pictures]
//
// Prints one line per check and exits 1 if any fails.
const { pw, EXE, NEW, steps, start, text, check, results } = require('./voyage-press.cjs')
const plan = (n, last) => Array.from({ length: n }, (_, i) => ({ ...steps[i % 3], title: i === n - 1 && last || `${steps[i % 3].title} ${i + 1}` }))

// Every press on screen that approves, and what is on screen of what it approves. Text is seen where nothing covers it.
const presses = page => page.evaluate(() => {
  const seen = x => {
    if (!x?.checkVisibility()) return false
    const range = document.createRange(); range.selectNodeContents(x)
    return [...range.getClientRects()].some(r => { const at = document.elementFromPoint(r.x + Math.min(r.width / 2, 40), r.y + r.height / 2); return !!at && (x.contains(at) || at.contains(x) && at.closest('[data-approve], [data-own-plan], [data-plan]')) })
  }
  return [...document.querySelectorAll('[data-approve-yes], [data-own-act=allow]')].filter(b => b.checkVisibility() && seen(b)).map(b => {
    const its = b.closest('[data-own-plan]') ?? b.closest('[data-approve]'), first = its.querySelectorAll('[data-approve-first], [data-own-brief] > p small, ol > li:first-child > span')
    return { says: its.innerText.replace(/\s+/g, ' '), gist: [...first].filter(seen).map(x => x.innerText).join(' '), changes: [...its.querySelectorAll('[data-approve-changes] li')].filter(x => seen(x.querySelector('strong') ?? x)).length }
  })
})
const row = page => page.evaluate(() => { const x = document.querySelector('.journey [data-plan] [data-step] h3, .journey [data-plan] article h3, .journey [data-plan] [data-step], .journey [data-plan] article'), r = x?.getBoundingClientRect(), dock = document.querySelector('[data-plan-dock]')?.getBoundingClientRect(); return r && dock ? [Math.round(r.top), Math.round(r.top + 20), Math.round(dock.top), innerHeight, Math.round([...document.querySelectorAll('.journey [data-plan] > article, .journey [data-plan] > [data-step]')].at(-1).getBoundingClientRect().bottom - dock.top)] : null })

// How much taller the box is than what it holds, and whether the way to the plan is said while the plan is on screen.
const empty = page => page.evaluate(() => { const x = document.querySelector('[data-plan-dock]'), was = x.style.minHeight, tall = x.offsetHeight; x.style.minHeight = ''; const own = x.offsetHeight; x.style.minHeight = was; return tall - own })
const pill = page => page.evaluate(() => { const at = document.querySelector('[data-plan-here]'), box = document.querySelector('main').getBoundingClientRect(); return [!!at?.checkVisibility(), [...document.querySelectorAll('.journey [data-plan] > [data-step], .journey [data-approve]')].some(x => { const r = x.getBoundingClientRect(); return r.height > 0 && Math.min(r.bottom, box.bottom, innerHeight) - Math.max(r.top, box.top) >= 24 })] })

async function sized(browser, width, height, theme) {
  const at = `${width} by ${height}${theme ? ' ' + theme : ''}, `, one = width < 768
  for (const n of [1, 12]) {
    const s = await start(browser, { width, theme }), { page } = s, j = s.j, of = at + `${n} step${n > 1 ? 's' : ''}: `, name = `${width}-${height}-${n}${theme ? '-' + theme : ''}`
    const side = async x => { if (one) { await page.locator(`[data-side=${x}]`).click(); await page.waitForTimeout(200) } }
    const open = async () => { await page.locator('[data-home-needs] [data-quiz-open]').click(); await page.waitForTimeout(500); if (!await page.locator('[data-beside]:not([hidden])').count()) { await page.locator('[data-beside-toggle] >> visible=true').first().click(); await page.waitForTimeout(400) } }
    const tab = view => page.locator(`[data-voyage-views] [data-view=${view}]`).click().then(() => page.waitForTimeout(250))
    const gist = new RegExp(`${n} step.*“`), whole = all => all.length > 0 && all.every(x => gist.test(x.gist) && x.gist.includes(plan(n)[0].title))
    await page.setViewportSize({ width, height }); await s.list([s.here, s.there])
    const pg = s.store.write('What we are making', 'A lamp that knows the tide.'); await s.paged()
    for (const q of ['Which harbour is first?', 'Who looks after the lamp?']) { const all = j.entries(), k = all.length + 1; j.put([...all, { id: 've_' + k, seq: k, key: 'tool-' + k, voyage: NEW, kind: 'decision', level: 'recorded', caller: 'agent:first-mate@marlotte', body: { question: q, options: ['One', 'Two'], status: 'requested', waiting_on: 'owner' } }]) }
    const put = (list, over) => { j.plan(NEW, list, { page: pg, over }); s.did('voyage_plan', { voyage: NEW, steps: list }, { voyage: NEW, revision: 1, steps: list }) }
    s.add({ kind: 'you', text: 'Plan it', about: { kind: 'Voyage', id: NEW, name: 'Build something really cool' } }); await s.mate('working'); put(plan(n)); await s.mate('idle'); await s.show()
    await s.go('home'); await page.waitForTimeout(300)
    check(of + 'Home has the way to the plan, and no Approve', !(await presses(page)).length && /plan to approve/i.test(await text(page.locator('main'))), await text(page.locator('main')))
    await open(); await side('page'); await tab('overview')
    check(of + 'Overview has two other things waiting, and the way to the plan', /Needs you 2 .*The plan 1 step, “.*” Open .*Which harbour|Needs you 2 .*The plan 12 steps, starting with “.*” Open .*Which harbour is first/.test(await text(page.locator('.journey').first())), await text(page.locator('.journey').first()))
    const lies = async () => { const [all, r] = [(await presses(page)).filter(x => !/^Plan for/.test(x.says)), await row(page)]; return [all, r, !all.length || whole(all) && !!r && (n > 1 || r[0] >= 0 && r[1] <= r[2])] }
    const over = await lies(); check(of + 'an Approve on screen there has its step on screen', over[2] && (!over[0].length || over[1][0] >= 0 && over[1][1] <= over[1][2]), over)
    await s.shot(name + '-overview')
    await page.locator('.journey [data-approve-yes]').scrollIntoViewIfNeeded(); await page.waitForTimeout(200)
    const down = await lies(); check(of + 'and gone to, it lies under the steps and says what it is of', down[0].length === 1 && down[2] && down[1][4] <= 0, down)
    await s.shot(name + '-overview-approve')
    await tab('plan'); const left = await empty(page); check(of + 'opening Plan from there leaves no empty space in the box', left === 0, left)
    await s.shot(name + '-plan-after-overview'); await page.locator('main').evaluate(x => { x.scrollTop = 0 }); await page.waitForTimeout(200)
    const top = (await presses(page)).filter(x => !/^Plan for/.test(x.says)), first = await row(page)
    check(of + 'on the Plan tab the first step is on screen, and any Approve there says what it is of', !!first && first[0] >= 0 && first[1] <= Math.min(first[2], first[3]) && (!top.length || whole(top)), [top, first])
    const link = await page.locator('.journey [data-plan-page] button').boundingBox(), foot = await page.locator('.journey [data-approve-yes]').boundingBox()
    check(of + 'and “Read the plan’s Page” above it, in sight', !!link && link.y > 0 && link.y + link.height <= Math.min(foot.y, height) && /Read the plan’s Page/.test(await text(page.locator('.journey [data-plan-page]'))), [link, foot])
    await s.shot(name + '-plan')
    // Read down from the top, and what is in sight of the last step before the first moment Approve can be pressed.
    const read = await page.evaluate(async () => {
      const main = document.querySelector('main'), inside = (r, all) => r.height > 0 && r.top >= main.getBoundingClientRect().top && (all ? r.bottom : r.top) <= Math.min(main.getBoundingClientRect().bottom, innerHeight)
      const last = [...document.querySelectorAll('.journey [data-plan] > [data-step]')].at(-1), yes = document.querySelector('.journey [data-approve-yes]')
      for (let seen = false, y = 0, was = -1; main.scrollTop !== was; y += 40) {
        was = y ? main.scrollTop : -1; main.scrollTop = y; await new Promise(go => requestAnimationFrame(go))
        seen ||= inside(last.getBoundingClientRect(), true)
        if (inside(yes.getBoundingClientRect())) return [seen, Math.round(last.getBoundingClientRect().bottom), Math.round(yes.getBoundingClientRect().top)]
      }
      return 'never'
    })
    check(of + 'the last step has been in sight before Approve is', read[0] === true && read[1] <= read[2], read)
    await page.locator('.journey [data-plan] > [data-step]').last().scrollIntoViewIfNeeded(); await page.locator('.journey [data-approve-yes]').scrollIntoViewIfNeeded(); await page.waitForTimeout(200)
    const end = await presses(page); check(of + 'and so it does at the last step', whole(end), end)
    // In the conversation, beside another tab of the Voyage, and by itself.
    await tab('overview'); await side('talk'); s.add({ kind: 'you', text: 'Thanks, looks good' }); await s.mate('working'); s.add({ kind: 'role', text: 'Press Approve and step 1 starts.' }); await s.mate('idle'); await s.show()
    const to = async () => { await page.locator('[data-beside] [data-approve-yes]').last().scrollIntoViewIfNeeded(); await page.waitForTimeout(200); return (await presses(page)).filter(x => /^Plan for/.test(x.says)) }
    const said = await to(); check(of + 'so does the one under First mate’s answer', whole(said), said.length ? said : await text(page.locator('[data-beside]')))
    const under = await page.locator('[data-beside] [data-approve-yes]').last().evaluate(x => { const its = [...x.closest('[data-own-plan]').querySelectorAll('ol > li')]; return [its.length, Math.round(x.getBoundingClientRect().top - (its.at(-1)?.getBoundingClientRect().bottom ?? Infinity))] })
    check(of + 'and it comes after every step', under[0] === n && under[1] >= 0, under)
    await s.shot(name + '-answer')
    // What he hasn't sent is asked about first, and it is still said what is approved.
    await page.locator('[data-beside] textarea[data-crew-composer]').fill('And add a sound'); await side('page'); await tab('plan'); await page.locator('.journey [data-approve-yes]').click(); await page.waitForTimeout(250)
    const without = (await presses(page)).filter(x => /Approve without it/.test(x.says)); check(of + '“Approve without it” says it as well', whole(without), without)
    await s.shot(name + '-without'); await side('talk'); await page.locator('[data-beside] textarea[data-crew-composer]').fill(''); await side('page')
    // A plan that changed.
    put(plan(n, 'Light it at dusk'), true); await s.show(); await page.waitForTimeout(300)
    check(of + 'a plan that changed can’t be approved before what changed is shown', !(await page.locator('.journey [data-approve-yes]').count()), await text(page.locator('.journey [data-approve]')))
    const here = await pill(page); check(of + 'nothing says that the plan is here over the plan itself', !(here[0] && here[1]), here)
    await page.locator('.journey [data-approve-see]').click(); await page.waitForTimeout(300)
    const changed = (await presses(page)).filter(x => !/^Plan for/.test(x.says)); check(of + 'what changed is in sight with its Approve', changed.length === 1 && changed[0].changes > 0 && /Light it at dusk/.test(changed[0].says), changed)
    await s.shot(name + '-changed')
    await page.locator('.journey [data-approve-yes]').click(); await page.waitForTimeout(500)
    put([...plan(n, 'Light it at dusk'), { ...steps[0], title: 'Ring a bell' }]); await s.show(); await page.waitForTimeout(300)
    if (await page.locator('.journey [data-approve-see]').count()) { await page.locator('.journey [data-approve-see]').click(); await page.waitForTimeout(300) }
    const again = (await presses(page)).filter(x => !/^Plan for/.test(x.says)); check(of + '“Approve these changes?” shows them', again.length === 1 && again[0].changes > 0 && /Approve these changes\?/.test(again[0].says) && /New Ring a bell/.test(again[0].says), again)
    const over2 = await pill(page); check(of + 'nor over what changed', !(over2[0] && over2[1]), over2)
    await s.shot(name + '-changes')
    await tab('questions'); put([...plan(n, 'Light it at dusk'), { ...steps[0], title: 'Ring two bells' }]); await s.show(); await page.waitForTimeout(300)
    const away = await pill(page); check(of + 'from another tab the way to it is said', away[0] && !away[1], away)
    await tab('overview'); const back = await pill(page); check(of + 'and not on Overview, where the plan is', !back[0], back)
    await page.locator('.journey [data-approve]').scrollIntoViewIfNeeded(); await tab('plan'); if (await page.locator('.journey [data-approve-see]').count()) { await page.locator('.journey [data-approve-see]').click(); await page.waitForTimeout(300) }
    const spare = await empty(page); check(of + 'nor is any room left in the box', spare === 0, spare)
    await tab('overview'); await side('talk'); s.add({ kind: 'you', text: 'Fine by me' }); await s.mate('working'); s.add({ kind: 'role', text: 'Then press Approve.' }); await s.mate('idle'); await s.show()
    const card = await to(); check(of + 'and so does First mate’s card', card.length > 0 && card.every(x => x.changes > 0 && /Ring two bells/.test(x.says)), card.length ? card : await text(page.locator('[data-beside]')))
    await s.shot(name + '-changes-answer')
    // Come while he answers on Questions, and approved beside it, the way to it goes.
    await side('page'); await tab('questions'); put([...plan(n, 'Light it at dusk'), { ...steps[0], title: 'Ring three bells' }]); await s.show(); await page.waitForTimeout(300)
    const came = await pill(page); check(of + 'on Questions, a plan that arrives is said to be here', came[0], came)
    await side('talk'); s.add({ kind: 'you', text: 'Good' }); await s.mate('working'); s.add({ kind: 'role', text: 'Press Approve once more.' }); await s.mate('idle'); await s.show()
    const see = page.locator('[data-beside] [data-approve-see]').last(); if (await see.count()) { await see.click(); await page.waitForTimeout(700) }
    const last = await to(); await page.locator('[data-beside] [data-approve-yes]').last().click(); await page.waitForTimeout(700); await s.show(); await side('page'); await page.waitForTimeout(300)
    const gone = await pill(page); check(of + 'and once he has approved it, no longer', last.length > 0 && !gone[0] && await page.locator('.journey[data-view=questions]').count() === 1 && !(await page.locator('[data-approve-yes] >> visible=true').count()), [last.length, gone, await text(page.locator('.journey').first())])
    check(of + 'nothing failed, and nothing is wider than the window', !s.errors.length && await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), s.errors)
    await s.close()
  }
}

// Approve is only where every step of the plan it approves is: never in the conversation's short card, never under a plan
// the search hides part of. "Changed" is since they last had Approve in front of them, whatever has been opened since.
async function whole(browser) {
  const s = await start(browser, { width: 1440 }), { page } = s, j = s.j, twelve = plan(12), more = [...twelve, { ...steps[0], title: 'Delete the old records' }], beside = page.locator('[data-beside]'), card = page.locator('[data-own-plan] >> visible=true').last(), box = page.locator('textarea[data-crew-composer] >> visible=true').first()
  const put = async (list, over) => { j.plan(NEW, list, { over }); s.did('voyage_plan', { voyage: NEW, steps: list }, { voyage: NEW, revision: 1, steps: list }); await s.show(); await page.waitForTimeout(300) }
  const complete = (says, list) => list.every(x => says.includes(x.title))
  await s.list([s.here, s.there]); s.add({ kind: 'you', text: 'Plan it', about: { kind: 'Voyage', id: NEW, name: 'Build something really cool' } }); await s.mate('working'); await put(twelve); await s.mate('idle'); await s.show()
  // In the conversation, with the Voyage not open: the whole plan, then his words not sent.
  await s.talk(); await s.show(); await page.waitForTimeout(400); await card.locator('[data-approve-yes]').scrollIntoViewIfNeeded(); await page.waitForTimeout(700)
  await box.fill('And add a sound'); await card.locator('[data-approve-yes]').click(); await page.waitForTimeout(300)
  const first = await text(card); check('whole: with words not sent, Approve without it stands under every step', /Approve without it/.test(first) && complete(first, twelve), first)
  await put(more, true); await page.waitForTimeout(300)
  const second = await text(card); check('whole: another plan comes, and the card says that it changed and has no Approve', /This plan changed/.test(second) && !await card.locator('[data-approve-yes]').count(), second)
  // The Voyage opens beside it for the first time since, on Overview, with its Approve far below.
  await page.locator('nav [data-journey-row], nav [role=treeitem]', { hasText: 'Build something really cool' }).first().click(); await page.waitForTimeout(700)
  if (!await beside.isVisible()) { await page.keyboard.press('Meta+j'); await page.waitForTimeout(500) }
  const short = async when => { const says = await text(card), buttons = await card.getByRole('button').allInnerTexts(); check(`whole: ${when}, the short card says the plan changed, and only leads to it`, /This plan changed/.test(says) && buttons.join() === 'Read the plan' && !await beside.locator('[data-approve-yes]').count(), [says, buttons]) }
  await short('the Voyage opened beside'); await s.shot('whole-short')
  await box.fill(''); s.add({ kind: 'you', text: 'Thanks' }); await s.mate('working'); s.add({ kind: 'role', text: 'It has one more step.' }); await s.mate('idle'); await s.show(); await page.waitForTimeout(300)
  await short('after he has written again')
  await card.getByRole('button').click(); await page.waitForTimeout(500)
  const at = page.locator('.journey [data-approve]'), dock = page.locator('.journey [data-plan-dock]')
  check('whole: that opens the plan, which says that it changed too', await page.locator('[data-voyage-views] [data-view=plan][aria-current=page]').count() === 1 && /changed/.test(await text(at)) && !await page.locator('.journey [data-approve-yes]').count(), await text(at))
  await at.locator('[data-approve-see]').click(); await page.waitForTimeout(700)
  check('whole: with what changed read there, it can be approved there', /Delete the old records/.test(await text(at)) && await at.locator('[data-approve-yes]').isVisible(), await text(at))
  const now = await text(card); check('whole: and in the conversation, under every step', !await card.locator('[data-approve-yes]').count() || complete(now, more), now)
  // A search hides steps, and Approve with them.
  const search = page.locator('.journey #plan-search'); await search.fill('Draw three'); await page.waitForTimeout(200)
  const hidden = await page.locator('.journey [data-plan] > article[data-step]').evaluateAll(all => all.filter(x => !x.checkVisibility()).length), says = await text(dock)
  check('whole: a search that hides steps takes Approve away, and says how many are hidden', hidden > 1 && !await page.locator('.journey [data-approve-yes]').isVisible() && says.startsWith(`${hidden} steps are hidden by your search.`), [hidden, says])
  await dock.scrollIntoViewIfNeeded(); await s.shot('whole-search')
  await s.show(); await page.waitForTimeout(300); check('whole: also when the page is drawn again', !await page.locator('.journey [data-approve-yes]').isVisible(), await text(dock))
  await dock.getByRole('button', { name: 'Show every step' }).click(); await page.waitForTimeout(200)
  check('whole: Show every step brings all of them back, and Approve', await search.inputValue() === '' && await page.locator('.journey [data-approve-yes]').isVisible() && !/hidden/.test(await text(dock)) && await page.locator('.journey [data-plan] > article[data-step]').evaluateAll(all => all.every(x => x.checkVisibility())), await text(dock))
  // The end of the long plan on a phone, whole and searched.
  await page.setViewportSize({ width: 390, height: 844 }); await page.waitForTimeout(400); const side = page.locator('[data-beside-switch] [data-side=page]'); if (await side.isVisible()) await side.click()
  const yes = page.locator('.journey [data-approve-yes]'), wide = () => page.evaluate(() => document.documentElement.scrollWidth); await yes.scrollIntoViewIfNeeded(); await page.waitForTimeout(700); await s.shot('whole-end-390')
  check('whole: at 390 Approve is there, after the last step', await yes.isVisible() && await wide() === 390, await wide())
  await search.fill('Draw three'); await page.waitForTimeout(200); const back = dock.getByRole('button', { name: 'Show every step' }); await back.scrollIntoViewIfNeeded(); await s.shot('whole-search-390')
  check('whole: and searched, the way back is big enough to press', (await back.boundingBox()).height >= 44 && !await yes.isVisible() && await wide() === 390, await back.boundingBox())
  check('whole: no errors', !s.errors.length, s.errors); await s.close()
}

;(async () => {
  const browser = await pw.chromium.launch({ executablePath: EXE, headless: true })
  try { if (!process.argv.includes('sizes')) await whole(browser).catch(e => check('whole: could not go on', false, e.message.slice(0, 300))); if (process.argv.includes('whole')) return; for (const [w, h, theme] of [[1440, 900], [1440, 600], [1024, 768], [390, 664], [390, 844], [1440, 900, 'midnight']]) await sized(browser, w, h, theme) } finally { await browser.close(); if (process.argv.includes('whole')) require('./ending.cjs').ended(results.length, results.filter(ok => !ok).length) }
  require('./ending.cjs').ended(results.length, results.filter(ok => !ok).length)
})()
