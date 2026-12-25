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
      const now = work.locator('[data-ship-text] > button'), count = work.locator('[data-ship-foot] > [data-work-count]')
      check(`${name}: at work it is as tall at 3 actions as at 150`, heights.length === 6 && heights.every(h => Math.abs(h - heights[0]) < 1), heights)
      check(`${name}: and stays small`, heights[0] < (width === 390 ? 125 : 100), heights[0])
      check(`${name}: what it does now, since when, how many and what failed`, /^Working 12:0\d Running measure\.cjs … 149 Running, \d+ s 150 actions 1 failed$/.test(await text(work)), await text(work))
      check(`${name}: the name of it is one line`, await single(now.locator(':scope > span')))
      check(`${name}: beside the ship, on its water`, await work.locator('[data-ship-picture] svg').evaluate(x => { const r = x.getBoundingClientRect(); return r.width > 60 && r.height > 60 && !!x.querySelector('[data-goes]') }))
      check(`${name}: and nothing else of it is in the conversation`, await page.locator('[data-own-thread] > li').count() === 2, await page.locator('[data-own-thread] > li').count())
      check(`${name}: with its end in view`, await scroller.evaluate(x => x.scrollHeight - x.clientHeight - x.scrollTop) < 2)
      check(`${name}: over the box neither it nor the time is said again`, !/measure|12:0/.test(await text(page.locator('[data-own-now]'))), await text(page.locator('[data-own-now]')))
      check(`${name}: nothing runs past the edge`, await fits(page))
      await s.shot(`long-${width}-${theme}-1-working`)
      const last = s.lines.at(-1); delete last.running; last.output = 'ok'; last.ended = new Date(T + 12 * 60000).toISOString()
      s.add({ kind: 'role', text: 'The tiles open in under a second now. One measure still fails.', at: new Date(T + 12 * 60000 + 4000).toISOString(), ends: true })
      s.t.working = false; for (const k of ['on', 'began', 'heard']) delete s.run[k]; await s.show()
      check(`${name}: done, it is one line, with what still fails beside it and not what was put right`, /^150 actions, 12:04\. Changed 3 files 1 failed$/.test(await text(work)), await text(work))
      check(`${name}: above the answer`, await page.locator('[data-own-thread] > li').evaluateAll(l => l.map(x => x.dataset.ownItem).join()) === 'you,work,role', await page.locator('[data-own-thread] > li').evaluateAll(l => l.map(x => x.dataset.ownItem).join()))
      await s.shot(`long-${width}-${theme}-3-done`)
      await count.focus(); await page.keyboard.press('Enter')
      const groups = work.locator('[data-work-groups] > li'), lines = await groups.evaluateAll(l => l.map(x => x.innerText.trim()))
      check(`${name}: by the keyboard it opens to its parts, in order, the newest open`, lines.length > 5 && await groups.last().locator(':scope > details[open]').count() === 1 && await count.evaluate(x => x === document.activeElement && x.getAttribute('aria-expanded') === 'true'), lines)
      check(`${name}: with what changed`, /^Changed 3 files/.test(await text(work.locator('[data-own-files]'))), await text(work.locator('[data-own-files]')))
      await work.locator('[data-work-bad]').click(); await page.waitForTimeout(500)
      const failed = work.locator('[data-found]')
      check(`${name}: what failed is a press away, opened and in sight`, await failed.count() === 1 && /Didn’t work/.test(await text(failed.locator('summary').first())) && await failed.evaluate(x => { const r = x.querySelector('summary').getBoundingClientRect(); return x.querySelector('details').open && r.top > 0 && r.bottom < innerHeight && x.contains(document.activeElement) }), await failed.count() && (await text(failed)).slice(0, 200))
      check(`${name}: all of the command is there`, (await failed.locator('pre').first().innerText()).length > 650)
      await failed.locator('[data-own-long] summary').scrollIntoViewIfNeeded(); const down = await scroller.evaluate(x => x.scrollTop); await failed.locator('[data-own-long] summary').click()
      check(`${name}: and all it printed, one press further, moving nothing`, await failed.locator('[data-own-long] pre').isVisible() && Math.abs(await scroller.evaluate(x => x.scrollTop) - down) < 2)
      await failed.locator('[data-own-long] summary').click()
      check(`${name}: nothing runs past the edge when it is open`, await fits(page), await page.evaluate(() => [...document.querySelectorAll('[data-own-thread] *')].filter(x => x.checkVisibility() && x.getBoundingClientRect().right > innerWidth + 1).slice(0, 3).map(x => x.outerHTML.slice(0, 160))))
      await s.shot(`long-${width}-${theme}-4-failed`)
      await count.click(); check(`${name}: and closes`, await work.locator('[data-work-all]').count() === 0)
      check(`${name}: no errors`, !s.errors.length, s.errors)
    } finally { await s.close() }
  })
}
const chained = async ({ part, start, check, text, fits }, browser) => {
  // Messages and work by turns: a short one heads the work after it, any other stays a message, and each part that is
  // over is one line under it. Five helpers are one row. What an agent gives with no name of a tool is drawn the same.
  for (const [width, theme] of [[1440, 'fieldnotes'], [1440, 'midnight'], [390, 'fieldnotes'], [390, 'midnight']]) await part(`long turn in parts ${width} ${theme}`, async () => {
    const name = `long turn in parts ${width} ${theme}`, s = await start(browser, { width, theme }), { page } = s, card = page.locator('[data-own-item=work][data-on]'), parts = page.locator('[data-did-part]')
    const from = Date.now() - 4e5, at = t => new Date(from + t * 1000).toISOString(), role = (words, t, more) => s.add({ kind: 'role', text: words, at: at(t), ...more })
    // An action and no name of a tool.
    const does = (action, t, more = {}) => s.add({ kind: 'tool', use: 'c' + s.lines.length, name: '', input: {}, action, output: 'ok', at: at(t), ended: at(t + 3), ...more })
    const command = 'cd /example/harbor && npx vitest run --config packages/charts/vitest.config.ts --reporter dot 2>&1 | tail -40'
    try {
      s.add({ kind: 'you', id: 'in-parts', text: 'Make the charts load with no signal', at: at(0) }); s.t.working = true; Object.assign(s.run, { on: ['in-parts'], began: at(0), heard: at(395) }); await s.talk()
      role('I’ll look at how charts load.', 2)
      for (let i = 0; i < 6; i++) does(i % 3 ? { kind: 'read', paths: [`/example/harbor/src/chart-${i}.ts`, `/example/harbor/src/tile-${i}.ts`] } : { kind: 'search', words: 'tile' }, 4 + i * 4)
      await s.show()
      check(`${name}: a short message heads the work after it, and isn’t said twice`, (await text(page.locator('[data-own-thread]'))).split('I’ll look at how charts load.').length === 2 && /^I’ll look/.test(await text(card)), await text(page.locator('[data-own-thread]')))
      role('Nothing is kept after the app closes, so every chart is fetched again. I’m going to store tiles on the phone and read those first.', 40)
      does({ kind: 'edit', files: [1, 2, 3].map(i => ({ path: `/example/harbor/src/store-${i}.ts`, change: 'update', diff: '+a\n-b' })) }, 45); does({ kind: 'edit', files: [{ path: '/example/harbor/src/new.ts', change: 'add', diff: '+a' }] }, 50)
      does({ kind: 'run', command }, 60, { error: true, output: '2 failed' }); does({ kind: 'web' }, 70); does({ kind: 'run', command: 'rm -rf tiles', declined: true }, 75, { output: '' })
      role('Two tests fail, so I’m fixing those.', 90); does({ kind: 'edit', files: [{ path: '/example/harbor/src/new.ts', change: 'update', diff: '+a' }] }, 95)
      const run = does({ kind: 'run', command }, 380, { running: true, output: undefined }); delete run.ended; await s.show()
      check(`${name}: each part that is over is one line, with what went wrong in it`, await parts.count() === 2 && /^I’ll look at how charts load\. Read 8 files, searched twice/.test(await text(parts.first())) && /^Changed 4 files, ran 1 command 1 failed 1 not allowed/.test(await text(parts.nth(1))), await parts.allInnerTexts())
      check(`${name}: the longer message stays whole`, /read those first\./.test(await text(page.locator('[data-own-item=role]'))) && await page.locator('[data-own-item=role]').count() === 1)
      check(`${name}: a command that is too long is cut once, at its end`, await card.locator('[data-ship-text] button > span').evaluate(x => { const c = x.querySelector('code'); return c?.textContent === 'npx vitest run --config packages/charts/vitest.config.ts --reporter dot' && !c.children.length && getComputedStyle(x).textOverflow === 'ellipsis' && x.getBoundingClientRect().right <= x.closest('[data-ship-text]').getBoundingClientRect().right }), await text(card))
      await s.shot(`parts-${width}-${theme}-1-working`)
      const sizes = () => card.evaluate(x => { const mid = y => { const r = y.getBoundingClientRect(); return r.top + r.height / 2 }, at = [x.querySelector('[data-ship-head]'), x.querySelector('[data-ship-text] button > span'), x.querySelector('[data-work-count]')].map(mid); return [x.getBoundingClientRect().height, at[1] - at[0], at[2] - at[1]].map(n => Math.round(n * 10) / 10) })
      const coded = await sizes(); run.action.about = 'Check the charts'; await s.show(); const words = await sizes(); delete run.action.about; await s.show()
      check(`${name}: it is laid out the same with a command as with words`, coded.every((n, i) => Math.abs(n - words[i]) < 1), [coded, words])
      const helpers = ['Read the queue code', 'Look for other tiles', 'Check the downloads page', 'Find slow tests', 'Read the docs'].map((asked, i) => { const h = does({ kind: 'helper', asked }, 200 + i * 9, { running: true, output: undefined }); delete h.ended; return h })
      const alone = await card.evaluate(x => x.getBoundingClientRect().height)
      does({ kind: 'read', paths: ['/example/harbor/a.ts'] }, 392, { parent: helpers[0].use }); await s.show()
      const crew = card.locator('[data-ship-crew]')
      check(`${name}: five helpers are one row, none left out`, await crew.evaluate(x => x.getBoundingClientRect().height) < 60 && await crew.locator('[data-ship-hand]').count() + Number(/(\d+) more/.exec(await text(crew))?.[1] ?? 0) === 5 && await card.evaluate(x => x.getBoundingClientRect().height) - alone < 60, await text(crew))
      check(`${name}: what tells how many more is a full target`, await crew.locator('[data-ship-more]').evaluateAll(all => all.every(x => x.getBoundingClientRect().height >= 24)))
      const was = await text(crew); await page.waitForTimeout(1200); check(`${name}: and it is drawn the same a second later`, (await text(crew)).replace(/\d+ (s|min)/g, '') === was.replace(/\d+ (s|min)/g, ''), [was, await text(crew)])
      check(`${name}: nothing runs past the edge`, await fits(page)); await s.shot(`parts-${width}-${theme}-2-helpers`)
      does({ kind: 'run', command: 'false' }, 393, { parent: helpers[4].use, error: true, output: 'No' }); await s.show()
      check(`${name}: one with a failure comes first and says so`, /^Read the docs Failed, /.test(await text(crew)), await text(crew))
      await crew.locator('[data-ship-hand]').first().click(); await page.waitForTimeout(500)
      check(`${name}: and a press goes to it`, await page.locator('[data-found]').evaluate(x => { const r = x.getBoundingClientRect(); return x.contains(document.activeElement) && r.top > 0 && r.top < innerHeight }))
      await card.locator('[data-work-count]').click()
      run.running = false; run.output = 'ok'; run.ended = at(396); for (const h of helpers) { delete h.running; h.output = 'ok'; h.ended = at(396) }
      role('Charts open with no signal now.', 398, { ends: true }); s.t.working = false; for (const k of ['on', 'began', 'heard']) delete s.run[k]; await page.mouse.move(0, 0); await page.evaluate(() => document.activeElement?.blur()); await s.show()
      const done = page.locator('[data-did-done]')
      check(`${name}: done, one line for all of it, and what was put right isn’t red`, /^18 actions, and 2 by helpers, 6:38\. Changed 4 files\. 1 not allowed$/.test(await text(done)) && /1 failed, then worked/.test(await text(parts.nth(1))), [await text(done), await parts.allInnerTexts()])
      await done.locator('[data-work-count]').click(); check(`${name}: opened, nothing runs past the edge`, await fits(page), await page.evaluate(() => [...document.querySelectorAll('[data-own-thread] *')].filter(x => !x.closest('svg, [data-life], .sr-only') && x.checkVisibility() && x.getBoundingClientRect().right > innerWidth + 1).slice(0, 3).map(x => x.outerHTML.slice(0, 200)))); await s.shot(`parts-${width}-${theme}-3-done`)
      await parts.nth(1).locator('summary').first().click()
      check(`${name}: a part opens to what was done, in words for any agent`, await parts.nth(1).locator('[data-did-words]').allInnerTexts().then(l => ['Edited 3 files', 'Wrote src/new.ts', 'Opened a web page', 'Wanted to: rm -rf tiles'].every(w => l.some(x => x.trim() === w))), await parts.nth(1).locator('[data-did-words]').allInnerTexts())
      check(`${name}: no errors`, !s.errors.length, s.errors)
    } finally { await s.close() }
  })
}
const keyed = async ({ part, start, check, text }, browser) => {
  // Return on what waits goes to the question and answers nothing, and the keyboard is never dropped by something that ends.
  await part('long turn by keyboard', async () => {
    const name = 'long turn by keyboard', s = await start(browser, { width: 1440 }), { page } = s, card = page.locator('[data-own-item=work][data-on]'), at = t => new Date(Date.now() - 4e5 + t * 1000).toISOString()
    const does = (action, t, more = {}) => s.add({ kind: 'tool', use: 'k' + s.lines.length, name: '', input: {}, action, output: 'ok', at: at(t), ended: at(t + 3), ...more }), on = { running: true, output: undefined, ended: undefined }
    const held = () => page.evaluate(() => !!document.activeElement.closest('[data-own-item=work][data-on]')), sent = () => page.evaluate(() => window.__acts.length)
    try {
      await page.evaluate(() => { window.__acts = []; document.addEventListener('click', e => { const b = e.target.closest?.('[data-own-ask] button, [data-own-act=stop]'); if (b) { window.__acts.push(b.outerHTML.slice(0, 80)); e.stopImmediatePropagation() } }, true) })
      s.add({ kind: 'you', id: 'keys', text: 'Go on', at: at(0) }); s.t.working = true; Object.assign(s.run, { on: ['keys'], began: at(0), heard: at(395) }); await s.talk()
      for (let i = 0; i < 3; i++) does({ kind: 'read', paths: [`/example/harbor/${i}.ts`] }, 5 + i * 5)
      const run = does({ kind: 'run', command: 'npm test' }, 30, on); await s.show()
      check(`${name}: its clock isn’t read aloud each second`, await card.getAttribute('aria-live') === 'off')
      await card.locator('[data-ship-text] > button').focus(); Object.assign(run, { running: false, error: true, output: 'No', ended: at(40) }); s.add({ kind: 'role', text: 'A longer message that stays a message, as it has more than sixty characters.', at: at(41) }); await s.show()
      check(`${name}: a message that comes leaves the keyboard on the card`, await held())
      check(`${name}: a failure is said once, apart from the card`, await page.locator('[role=status]').evaluateAll(l => l.some(x => x.textContent === '1 failed')))
      await card.locator('[data-work-bad]').focus(); does({ kind: 'run', command: 'npm test' }, 50); await s.show()
      check(`${name}: and so does a failure put right`, await held() && !await card.locator('[data-work-bad]').count(), await text(card))
      const helper = does({ kind: 'helper', asked: 'Read the docs' }, 60, on); await s.show(); await card.locator('[data-ship-hand]').focus(); Object.assign(helper, { running: false, output: 'ok', ended: at(70) }); await s.show()
      check(`${name}: and so does a helper that finishes`, await held())
      for (const parent of [undefined, does({ kind: 'helper', asked: 'Find slow tests' }, 80, on).use]) {
        const asks = s.add({ kind: 'tool', use: 'q' + s.lines.length, name: 'Bash', input: { command: 'rm -rf tiles' }, at: at(90), running: true, ask: { state: 'waiting', request: 'q' + s.lines.length }, ...(parent ? { parent } : {}) }); s.run.state = 'waiting'; await s.show()
        const whose = parent ? 'a helper’s question' : 'First mate’s question', before = await sent()
        check(`${name}: ${whose} is on the card’s own line`, /Waiting on you/.test(await text(card.locator('[data-ship-text]'))), await text(card))
        await card.locator('[data-ship-text] > button').focus(); await page.keyboard.press('Enter'); await page.waitForTimeout(300)
        const on = await page.evaluate(() => document.activeElement.matches('[data-own-ask], [data-own-item]')); await page.keyboard.press('Enter'); await page.waitForTimeout(200)
        check(`${name}: Return goes to ${whose}, and again does nothing`, on && await sent() === before, [on, await page.evaluate(() => document.activeElement.outerHTML.slice(0, 120))])
        delete asks.running; asks.ask.state = 'withdrawn'; s.run.state = 'working'; await s.show()
      }
      check(`${name}: no errors`, !s.errors.length, s.errors)
    } finally { await s.close() }
  })
}
const opened = async ({ part, start, check, text }, browser) => {
  // Opened while it works, it is his to read: nothing that comes moves it.
  for (const width of [1440, 390]) await part(`long turn opened ${width}`, async () => {
    const name = `long turn opened ${width}`, s = await start(browser, { width }), { page } = s, scroller = page.locator('[data-own-scroll]'), work = page.locator('[data-own-item=work]')
    const top = l => l.evaluate(x => x.getBoundingClientRect().top), step = (i, more) => s.did('=Bash', { command: `python3 - <<'PY'\nimport tiles\ntiles.measure(${i})\nPY` }, 'ok', more), atEnd = () => scroller.evaluate(x => x.scrollHeight - x.clientHeight - x.scrollTop < 2)
    try {
      for (let i = 0; i < 12; i++) s.add({ kind: 'role', text: 'Said before. '.repeat(20), at: new Date(Date.now() - 9e5).toISOString() })
      s.add({ kind: 'you', id: 'open-you', text: 'Go on', at: new Date(Date.now() - 6e5).toISOString() }); s.t.working = true; Object.assign(s.run, { on: ['open-you'], began: new Date(Date.now() - 6e5).toISOString(), heard: new Date().toISOString() }); await s.talk()
      for (let i = 0; i < 40; i++) step(i); await s.show()
      check(`${name}: it follows its end`, await atEnd())
      check(`${name}: scripts are told apart in words`, /Python script: measure\(39\)/.test(await text(work)), await text(work))
      const count = work.locator('[data-work-count]'), groups = work.locator('[data-work-groups] > li')
      await count.click(); await s.show()
      check(`${name}: opened, it stays with the newest until they move it`, await atEnd() && await groups.last().locator('[data-work-list] > li').count() > 0)
      step(40); await s.show(); check(`${name}: and goes with what comes`, await atEnd())
      await scroller.evaluate(x => { x.scrollTop -= 260 }); await page.waitForTimeout(150)
      const reading = () => work.evaluate(x => { const v = document.querySelector('[data-own-scroll]').getBoundingClientRect(), at = [...x.querySelectorAll('[data-work-list] > li')].find(l => l.getBoundingClientRect().top >= v.top + 60); return [at.dataset.id, at.getBoundingClientRect().top] }), same = async ([id, y]) => { const now = await page.locator(`[data-work-list] > li[data-id="${id}"]`).evaluate(x => x.getBoundingClientRect().top); return Math.abs(now - y) < 1.5 || [y, now] }
      const line = await reading(); step(41); await s.show(); step(42); await s.show()
      check(`${name}: moved, the line being read stays`, await same(line) === true, await same(line))
      step(43, { error: true, output: 'No' }); await s.show()
      check(`${name}: when one fails too, which the count says`, await same(line) === true && await text(work.locator('[data-work-bad]')) === '1 failed', await same(line))
      step(43); step(44, { error: true, output: 'No' }); await s.show()
      check(`${name}: and when the same one works later`, await same(line) === true && await text(work.locator('[data-work-bad]')) === '1 failed' && /Failed, then worked/.test(await text(work)), await same(line))
      for (let n; (n = await groups.evaluateAll(l => l.findIndex(x => !x.firstElementChild.open))) >= 0;) await groups.nth(n).locator('summary').first().click()
      const ids = await work.locator('[data-work-groups] [data-id*="/i"]').evaluateAll(l => l.map(x => x.dataset.id.split('/').at(-1))); check(`${name}: with all of it open every action is there once`, new Set(ids).size === ids.length && ids.length === 46, ids.length)
      await s.shot(`long-${width}-opened-working`)
      await count.click(); step(46); await s.show()
      check(`${name}: closed at its end, it follows again`, await atEnd())
      await count.focus(); await page.keyboard.press('Enter'); step(47); await s.show()
      check(`${name}: by the keyboard too, which stays on it`, await count.evaluate(x => x === document.activeElement && x.getAttribute('aria-expanded') === 'true'))
      const was = await top(count); s.add({ kind: 'role', text: 'All of it is measured. '.repeat(30), ends: true }); s.t.working = false; for (const k of ['on', 'began', 'heard']) delete s.run[k]; await s.show()
      check(`${name}: and its end doesn’t push a list that is open`, Math.abs(await top(work) - was) < 200 && await work.locator('[data-work-all]').count() === 1, [was, await top(work)])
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
      const twice = page.locator('[data-own-item=work] [data-ship-scene] >> visible=true')
      check(`${name}: and nothing in sight says it again`, await twice.count() === 0)
      const was = await tall(card); delete s.lines.at(-1).running; s.lines.at(-1).output = 'ok'; await s.show()
      check(`${name}: with nothing going on just now, neither is a line shorter`, await tall(card) === was && await card.locator('[data-work-doing]').count() === 1, [was, await tall(card)])
      await s.shot(`long-voyage-${width}-${theme}`)
      await card.locator('[data-work-all-of]').focus(); await page.keyboard.press('Enter'); const all = work.locator('[data-ship-foot] > [data-work-count]'); await work.locator('[data-work-groups] > li').first().waitFor()
      check(`${name}: the count opens all of it, in sight and with the keyboard on it`, await work.locator('[data-work-groups] > li').count() > 0 && await all.evaluate(x => { const r = x.getBoundingClientRect(); return x === document.activeElement && r.top > 0 && r.bottom < innerHeight }), await text(work))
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
      // Each press by itself, the slowest of them counting.
      const took = await page.evaluate(async () => {
        const out = [], press = async x => { const from = performance.now(); x.click(); document.body.offsetHeight; const drawn = performance.now() - from; await new Promise(go => requestAnimationFrame(() => setTimeout(go))); out.push([drawn, performance.now() - from]) }
        await press(document.querySelector('[data-own-item=work] [data-work-count]'))
        for (let x; (x = document.querySelector('[data-did-group] > details:not([open]) > summary'));) await press(x)
        return [0, 1].map(k => Math.max(...out.map(o => o[k])))
      })
      check('long turn 300: opening all 300 is quick at every press', took[0] < 150 && await work.locator('[data-work-list] > li').count() === 300, [took, await work.locator('[data-work-list] > li').count()])
      console.log('     the slowest, drawn in ms, on screen in ms:', took.map(Math.round).join(', '))
    } finally { await s.close() }
  })
}
exports.long = async (on, browser) => { for (const run of [spoken, chained, keyed, opened, onVoyage, many]) await run(on, browser) }
