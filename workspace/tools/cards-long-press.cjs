// Development only. A part of cards-press.cjs, which runs it: First mate at work as long as it really is.
const spoken = async ({ part, start, check, text, fits, HERE }, browser) => {
  // A turn as long as real ones are: 150 actions in 12 minutes, with commands of 700 characters. It is told in the same
  // few lines from the third to the last, then in one that opens to everything.
  for (const [width, theme] of [[1440, 'fieldnotes'], [1440, 'midnight'], [390, 'fieldnotes'], [390, 'midnight']]) await part(`long turn ${width} ${theme}`, async () => {
    const name = `long turn ${width} ${theme}`, s = await start(browser, { width, theme }), { page } = s, scroller = page.locator('[data-own-scroll]'), work = page.locator('[data-own-item=work]')
    const LONG = "node tools/measure.cjs --tiles --every 'one of these' " + '--check a/long/path/to/one/of/the/files.json '.repeat(15), T = Date.now() - 12 * 60000, height = () => work.evaluate(x => x.getBoundingClientRect().height)
    const files = Array.from({ length: 41 }, (_, i) => `/example/harbor/tiles/part-${i + 1}.ts`), call = (i, more) => {
      const at = new Date(T + 4000 + i * 4700).toISOString(), to = { at, ...more }, k = i % 10
      if (i === 60 || i === 90) return s.did('=Bash', { command: LONG, description: 'Measure how long the tiles take to draw' }, 'Too slow: 41 ms', { ...to, error: i === 60 })
      if (i === 75) return s.did('=Bash', { command: LONG + 'last' }, 'z'.repeat(18000), { ...to, error: true })
      if (i === 100) return s.did('=Agent', { description: 'Look for other tiles', prompt: 'Look' }, 'Found none.', to)
      if (k < 4) return s.did('=Read', { file_path: files[(i * 3) % 41] }, 'text', to)
      if (k < 6) return s.did('=Grep', { pattern: 'tile|paint' }, 'found', to)
      if (k === 6) return s.did('=Edit', { file_path: files[i % 6], old_string: 'a', new_string: 'b' }, 'ok', to)
      if (k === 7) return s.did('=Bash', { command: 'npm test' }, 'ok', to)
      return s.did('=Bash', { command: LONG + i, ...(k === 8 ? { description: 'Check how the tiles are kept between two openings of the same Ship' } : {}) }, 'ok', to) }
    const single = l => l.evaluateAll(all => all.length > 0 && all.every(x => { const c = getComputedStyle(x); return x.getBoundingClientRect().height < 2 * (parseFloat(c.lineHeight) || 1.5 * parseFloat(c.fontSize)) }))
    const heights = [], asked = { kind: 'you', id: 'long-you', text: 'Make the tiles open quickly', at: new Date(T).toISOString(), about: { kind: 'Voyage', id: HERE, name: 'Remind students before class' } }
    try {
      s.add(asked); s.t.working = true; Object.assign(s.run, { on: ['long-you'], began: asked.at, heard: new Date().toISOString() }); await s.talk()
      for (let i = 0; i < 150; i++) {
        call(i, i === 149 ? { running: true, output: undefined } : {})
        if ([2, 3, 20, 61, 101, 149].includes(i)) { await s.show(); heights.push(await height()) }
      }
      check(`${name}: at work it is as tall at 3 actions as at 150`, heights.length === 6 && heights.every(h => Math.abs(h - heights[0]) < 1), heights)
      check(`${name}: what it does now, the last three, and how many`, await work.locator('[data-work-did] li').count() === 3 && /150 actions$/.test(await text(work)) && await work.locator('[data-live-now]').innerText() !== '', await text(work))
      check(`${name}: what it does now is in words`, /^(Running a command|Running the tests|Reading|Check)/.test(await work.locator('[data-live-now]').innerText()) && !/--/.test(await work.locator('[data-live-now]').innerText()), await work.locator('[data-live-now]').innerText())
      check(`${name}: each is one line`, await single(work.locator('[data-live-now], [data-work-did] li')))
      check(`${name}: and nothing else of it is in the conversation`, await page.locator('[data-own-thread] > li').count() === 2, await page.locator('[data-own-thread] > li').count())
      check(`${name}: with its end in view`, await scroller.evaluate(x => x.scrollHeight - x.clientHeight - x.scrollTop) < 2)
      check(`${name}: over the box it isn’t said again`, !(await text(page.locator('[data-own-now]'))).includes(await work.locator('[data-live-now]').innerText()), await text(page.locator('[data-own-now]')))
      check(`${name}: nothing runs past the edge`, await fits(page))
      await s.shot(`long-${width}-${theme}-1-working`)
      const last = s.lines.at(-1); delete last.running; last.output = 'ok'
      s.add({ kind: 'role', text: 'The tiles open in under a second now. One measure still fails.', at: new Date(T + 12 * 60000 + 4000).toISOString(), ends: true })
      s.t.working = false; for (const k of ['on', 'began', 'heard']) delete s.run[k]; await s.show()
      const all = work.locator('[data-work-all]')
      check(`${name}: done, it is one line`, /^Worked for 12:04 · 150 actions$/.test(await text(all)), await text(all))
      check(`${name}: with what still fails and what changed beside it, and not what was put right`, await work.locator('[data-work-failed] > li').count() === 1 && /Changed 3 files, 15 times/.test(await text(work)) && !/Measure how long/.test(await text(work)), await text(work))
      await s.shot(`long-${width}-${theme}-3-done`)
      await all.locator('summary').focus(); await page.keyboard.press('Enter')
      const lines = await work.locator('[data-work-groups] > li').evaluateAll(l => l.map(x => x.innerText.trim()))
      check(`${name}: by the keyboard it opens to its groups`, lines.length === 5 && /^Read \d+ files, \d+ times$/.test(lines[0]) && /^Ran \d+ commands, 2 failed$/.test(lines[2]) && await page.evaluate(() => !!document.activeElement.closest('[data-work-all]')), lines)
      const runs = work.locator('[data-id$="/run"]'); await runs.locator('summary').first().click()
      const list = runs.locator('[data-work-list]')
      check(`${name}: a group opens to its own list, which scrolls by itself`, await list.evaluate(x => x.scrollHeight > x.clientHeight + 50 && x.clientHeight < 420))
      const failed = list.locator(`:scope > ol > li:has-text("measure.cjs")`).filter({ hasText: /Failed/ }).last()
      await list.evaluate(x => { x.scrollTop = 20 }); const down = await list.evaluate(x => x.scrollTop); await failed.locator('summary').first().click()
      check(`${name}: one of them opens, and the list stays where it was`, down > 0 && Math.abs(await list.evaluate(x => x.scrollTop) - down) < 2 && (await list.innerText()).includes('Show all 18,000 characters'), [down, await list.evaluate(x => x.scrollTop)])
      check(`${name}: all of the command is there`, (await failed.locator('pre').first().innerText()).length > 650)
      await failed.locator('[data-own-long] summary').click(); check(`${name}: and all it printed, one press further`, await failed.locator('[data-own-long] pre').isVisible() && await failed.locator('details[open]').count() >= 1)
      await failed.locator('[data-own-long] summary').click()
      check(`${name}: nothing runs past the edge when it is open`, await fits(page), await page.evaluate(() => [...document.querySelectorAll('[data-own-thread] *')].filter(x => x.checkVisibility() && x.getBoundingClientRect().right > innerWidth + 1).slice(0, 3).map(x => x.outerHTML.slice(0, 160))))
      await list.evaluate(x => { x.scrollTop = 0 }); await work.evaluate(x => x.scrollIntoView({ block: 'start' })); await s.shot(`long-${width}-${theme}-4-opened`)
      check(`${name}: no errors`, !s.errors.length, s.errors)
    } finally { await s.close() }
  })
}
const opened = async ({ part, start, check }, browser) => {
  // Opened while it works, it is his to read: nothing that comes moves it.
  for (const width of [1440, 390]) await part(`long turn opened ${width}`, async () => {
    const name = `long turn opened ${width}`, s = await start(browser, { width }), { page } = s, scroller = page.locator('[data-own-scroll]'), work = page.locator('[data-own-item=work]')
    const top = l => l.evaluate(x => x.getBoundingClientRect().top), step = (i, more) => s.did('=Bash', { command: `python3 - <<'PY'\nimport tiles\ntiles.measure(${i})\nPY` }, 'ok', more), atEnd = () => scroller.evaluate(x => x.scrollHeight - x.clientHeight - x.scrollTop < 2)
    try {
      for (let i = 0; i < 12; i++) s.add({ kind: 'role', text: 'Said before. '.repeat(20), at: new Date(Date.now() - 9e5).toISOString() })
      s.add({ kind: 'you', id: 'open-you', text: 'Go on', at: new Date(Date.now() - 6e5).toISOString() }); s.t.working = true; Object.assign(s.run, { on: ['open-you'], began: new Date(Date.now() - 6e5).toISOString(), heard: new Date().toISOString() }); await s.talk()
      for (let i = 0; i < 40; i++) step(i); await s.show()
      check(`${name}: it follows its end`, await atEnd())
      check(`${name}: scripts are told apart in words`, (await work.locator('[data-work-did] li').allInnerTexts()).every((x, i) => x.trim().replace(/\s+/g, ' ') === `Python script: measure(${37 + i})`), await work.locator('[data-work-did] li').allInnerTexts())
      const all = work.locator('[data-work-all] > summary'); await all.click()
      const was = await top(all); step(40); await s.show(); step(41); await s.show()
      check(`${name}: opened, the next action moves nothing`, Math.abs(await top(all) - was) < 1, [was, await top(all)])
      const run = work.locator('[data-id$="/run"]'); await run.locator('summary').first().click()
      const list = run.locator('[data-work-list]'), reading = () => list.evaluate(x => { const t = x.getBoundingClientRect().top, at = [...x.querySelectorAll(':scope > ol > li')].find(l => l.getBoundingClientRect().top >= t); return [at.dataset.id, at.getBoundingClientRect().top] }), same = async ([id, y]) => { const now = await page.locator(`[data-work-list] li[data-id="${id}"]`).evaluate(x => x.getBoundingClientRect().top); return Math.abs(now - y) < 1.5 || [y, now] }
      check(`${name}: what it opened is in view`, await list.evaluate(x => { const r = x.getBoundingClientRect(), v = document.querySelector('[data-own-scroll]').getBoundingClientRect(); return r.bottom <= v.bottom + 1 || r.top < v.top + 140 }), await top(list))
      const first = await reading(); step(42); await s.show(); check(`${name}: with its list open too`, await same(first) === true, await same(first))
      await list.evaluate(x => { x.scrollTop = 200 }); const line = await reading(); step(43, { error: true, output: 'No' }); await s.show()
      check(`${name}: a new failure joins the top, and the line being read stays`, await same(line) === true && /^1 failed/.test(await list.innerText()) && await list.locator('[data-work-bad] > li').count() === 1, [await same(line), (await list.innerText()).slice(0, 80)])
      step(43); step(44, { error: true, output: 'No' }); await s.show()
      check(`${name}: and so does the next, while the one that worked later says so`, await same(line) === true && /Worked later/.test(await list.locator('[data-work-bad] > li').first().innerText()) && /Failed/.test(await list.locator('[data-work-bad] > li').nth(1).innerText()), [await same(line), await list.locator('[data-work-bad]').innerText()])
      const ids = await list.locator('ol > li[data-id]').evaluateAll(l => l.map(x => x.dataset.id)); check(`${name}: none is there twice`, new Set(ids).size === ids.length && ids.length === 46, ids.length)
      await list.evaluate(x => { x.scrollTop = 0 }); await s.shot(`long-${width}-opened-working`)
      await all.click(); step(46); await s.show()
      check(`${name}: closed at its end, it follows again`, await atEnd())
      await all.focus(); await page.keyboard.press('Enter'); const key = await top(all); step(47); await s.show()
      check(`${name}: by the keyboard too, which stays on it`, Math.abs(await top(all) - key) < 1 && await all.evaluate(x => x === document.activeElement), [key, await top(all)])
      check(`${name}: no errors`, !s.errors.length, s.errors)
    } finally { await s.close() }
  })
}
const onVoyage = async ({ part, start, check, text, fits, HERE }, browser) => {
  // On the Voyage it is for, a card says what it does, on the page and over the message box, and the line of all of it
  // among what was said doesn't say it again. The card's count opens all of it in the conversation.
  for (const [width, theme] of [[1440, 'fieldnotes'], [1440, 'midnight'], [390, 'fieldnotes'], [390, 'midnight']]) await part(`long turn on its Voyage ${width} ${theme}`, async () => {
    const name = `long turn on its Voyage ${width} ${theme}`, s = await start(browser, { width, theme }), { page } = s, card = page.locator('[data-work-at] [data-work]'), work = page.locator('[data-own-item=work]')
    const from = new Date(Date.now() - 7e5).toISOString(), step = (i, more) => s.did('=Read', { file_path: `/example/harbor/tiles/part-${i}.ts` }, 'text', more), tall = l => l.evaluate(x => x.getBoundingClientRect().height), top = l => l.evaluate(x => x.getBoundingClientRect().top)
    try {
      s.add({ kind: 'you', id: 'on-you', text: 'Plan it', at: from, about: { kind: 'Voyage', id: HERE, name: 'Remind students before class' } }); s.t.working = true; Object.assign(s.run, { on: ['on-you'], began: from, heard: new Date().toISOString() }); await s.show()
      await s.go('home'); await page.locator('[data-home-work] [data-home-continue], [data-home-work] [data-slug=reminders], [data-place=voyage]').first().click(); await card.waitFor()
      for (let i = 0; i < 30; i++) step(i, i === 12 ? { error: true } : i === 29 ? { running: true, output: undefined } : {}); await s.show()
      check(`${name}: the card says now, then the last three, then how many`, /Reading \S+part-29\.ts Read \S+part-26\.ts Read \S+part-27\.ts Read \S+part-28\.ts 30 actions$/.test(await text(card)), await text(card))
      const twice = page.locator('[data-own-item=work] :is([data-live-now], [data-work-did]) >> visible=true')
      check(`${name}: and nothing in sight says it again`, await twice.count() === 0)
      const was = await tall(card); delete s.lines.at(-1).running; s.lines.at(-1).output = 'ok'; await s.show()
      check(`${name}: with nothing going on just now, neither is a line shorter`, await tall(card) === was && await card.locator('[data-work-doing]').count() === 1, [was, await tall(card)])
      await s.shot(`long-voyage-${width}-${theme}`)
      await card.locator('[data-work-all-of]').focus(); await page.keyboard.press('Enter'); const all = work.locator('[data-work-all] > summary'); await work.locator('[data-work-groups] > li').first().waitFor()
      check(`${name}: the count opens all of it, in sight and with the keyboard on it`, await work.locator('[data-work-groups] > li').count() === 1 && await all.evaluate(x => { const r = x.getBoundingClientRect(); return x === document.activeElement && r.top > 0 && r.bottom < innerHeight }), await text(work))
      // The page settles for the block's new height a frame later (workspace/blocks/board.ts).
      await page.waitForTimeout(100); const at = await top(all); step(30); await s.show()
      check(`${name}: and there it stays`, Math.abs(await top(all) - at) < 1, [at, await top(all)])
      const said = async () => [await twice.count(), await page.locator('[data-work] [data-work-doing] >> visible=true').count()]
      check(`${name}: a card in sight says it, and the line of all of it doesn’t`, `${await said()}` === (width === 390 ? '0,1' : '0,2'), await said())
      await s.shot(`long-voyage-${width}-${theme}-opened`)
      if (width === 1440) { await page.setViewportSize({ width: 800, height: 900 }); await page.waitForTimeout(400); check(`${name}: made narrow, the same`, `${await said()}` === '0,1', await said()) }
      check(`${name}: nothing runs past the edge, and no errors`, await fits(page) && !s.errors.length, s.errors)
    } finally { await s.close() }
  })
}
const many = async ({ part, start, check }, browser) => {
  await part('long turn 300', async () => {
    const s = await start(browser), { page } = s, work = page.locator('[data-own-item=work]')
    try {
      s.add({ kind: 'you', id: 'many', text: 'All of it' }); for (let i = 0; i < 300; i++) s.did('=Bash', { command: `step ${i} ` + 'y'.repeat(700) }, 'o'.repeat(4000))
      s.add({ kind: 'role', text: 'Done.', ends: true }); await s.talk(); await s.show()
      const took = await page.evaluate(async () => { const from = performance.now(); document.querySelector('[data-own-item=work] summary').click(); document.querySelector('[data-id$="/run"] summary').click(); document.body.offsetHeight; const drawn = performance.now() - from; await new Promise(go => requestAnimationFrame(() => setTimeout(go))); return [drawn, performance.now() - from] })
      check('long turn 300: opening all 300 is quick', took[0] < 150 && await work.locator('[data-work-list] > ol > li').count() === 300, took)
      console.log('     drawn in ms, on screen in ms:', took.map(Math.round).join(', '))
    } finally { await s.close() }
  })
}
exports.long = async (on, browser) => { for (const run of [spoken, opened, onVoyage, many]) await run(on, browser) }
