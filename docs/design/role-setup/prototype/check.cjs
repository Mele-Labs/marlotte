// Presses a copy of the prototype, somewhere else and on its own, and says what holds. PLAYWRIGHT= and
// CHROMIUM= name a Playwright and a headless Chromium. FIREFOX= names a Firefox to open the copy in as well,
// hidden and with a new profile.
const { chromium } = require(process.env.PLAYWRIGHT || 'playwright'), assert = require('node:assert/strict'), path = require('node:path'), fs = require('node:fs'), os = require('node:os')
;(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM, headless: true }), page = await browser.newPage({ viewport: { width: 1440, height: 800 } }), errors = []
  page.on('pageerror', e => errors.push(e.message))
  const wait = ms => page.waitForTimeout(ms), $ = s => page.locator(s), rail = async n => { await $('nav [role=tree]').getByText(n, { exact: true }).first().click(); await wait(500) }
  const strip = async n => { await $(`[data-strip=${n}]`).click(); await wait(250) }, asks = () => page.evaluate(() => window.offlineVoyage.roles.asks().map(a => [a.on, a.role, a.state, a.triggers.length].join(' ')))
  const open = async () => { await page.goto(pathToFileURL(copy).href); await wait(1200) }
  let n = 0
  const away = fs.mkdtempSync(path.join(os.tmpdir(), 'a copy ')), copy = path.join(away, 'role.html')
  fs.copyFileSync(path.join(__dirname, 'index.html'), copy)
  const { pathToFileURL } = require('node:url'), at390 = () => page.setViewportSize({ width: 390, height: 800 }), at1440 = () => page.setViewportSize({ width: 1440, height: 800 })
  const focus = () => page.evaluate(() => { const a = document.activeElement, row = a.closest('[data-ask][data-state], [data-role-need], [data-trigger], [data-role-look]'); return [a.dataset.askDoes ?? a.dataset.does ?? a.outerHTML.slice(0, 200), row ? row.dataset.ask ?? row.dataset.roleNeed ?? row.dataset.trigger ?? 'look' : ''].join(' ') })
  const press = async l => { await l.focus(); await page.keyboard.press('Enter'); await wait(200) }
  const holds = (what, ok) => { assert.ok(ok, what); n++ }
  await open()

  // Who is asked, on what
  assert.deepEqual(await asks(), ['s1 inspector reviewing 1', 's1 ux-principal reviewing 1', 's2 inspector queued 2', '#218 inspector queued 1']); n++
  await rail('Harbor charts')
  const row = (on, who) => page.locator(`[data-ask][data-state]:has(button:text("${who}"))`).nth(on)
  // 6: a line says who, how it stands and whether it holds
  assert.equal((await $('[data-step] >> nth=0 >> [data-ask][data-state]').allInnerTexts()).map(t => t.replace(/\s+/g, ' ').trim()).join(' | '), 'Inspector is reviewing 2 files The step waits for this | UX Principal is reviewing 1 file Doesn’t hold the step'); n++
  holds('each running review is one line', await page.evaluate(() => [...document.querySelectorAll('[data-ask][data-state]')].every(x => x.getBoundingClientRect().height <= 40)))
  holds('no links in the plan’s reviews', !(await $('[data-journal]').innerText()).match(/Open the review|Why /))
  await strip('changes')
  holds('changed work is read on, not started again', (await $('[data-ask]').first().innerText()).includes('1 file that changed since it began'))

  // 2: every held review has a way on, and the finding says who has it
  const skip = async () => { await press($('[data-ask-does=more]').first()); await page.getByRole('menuitemradio', { name: 'Go on without it' }).press('Enter'); await wait(200) }
  for (const to of ['changes', 'found', 'stuck']) {
    await open(); await rail('Harbor charts'); await strip(to)
    if (to === 'found') holds('a finding names who has it', (await $('[data-state=found]').innerText()).includes('Engineer is fixing both.'))
    const was = (await asks())[0]
    await skip()
    holds('he can go on without it: ' + to, (await asks())[0] === 's1 inspector skipped 1' && (await $('[data-ask=' + (await focus()).split(' ')[1] + ']').innerText()).includes('Skipped'))
    assert.match(await focus(), /^undo ask/); n++
    await press($('[data-ask][data-state] [data-ask-does=undo]').first())
    holds('and undo it: ' + to, (await asks())[0].split(' ')[2] === (to === 'changes' ? 'queued' : was.split(' ')[2]))
    assert.match(await focus(), /^talk ask/); n++
  }
  await open(); await rail('Harbor charts')
  await press($('[data-step] >> nth=1 >> [data-ask-does=more]')); await page.getByRole('menuitemradio', { name: 'Go on without it' }).press('Enter'); await wait(200)
  holds('a queued review too', (await asks())[2] === 's2 inspector skipped 2')
  holds('a review that only reports has no menu, for it holds nothing', await $('[data-ask][data-state]:has-text("Doesn’t hold") [data-ask-does=more]').count() === 0)

  // 1: one that can't start needs him, once for the cause
  await open(); await rail('Harbor charts')
  holds('nothing needs him at first', (await $('[data-journal]').innerText()).includes('Nothing needs you in this Voyage.'))
  await strip('stuck')
  const cause = 'Inspector can’t start: Claude Code is signed out. 2 steps and #218 wait.', said = async s => (await $(s).innerText()).split(cause).length - 1
  holds('one that can’t start holds all it was asked for', (await asks()).filter(a => a.includes('inspector stuck')).length === 3)
  holds('the Voyage says it once', await said('[data-journal]') === 1 && !(await $('[data-journal]').innerText()).includes('Nothing needs you') && (await $('[data-plan]').innerText()).split('signed out').length === 1)
  holds('the sidebar says it', (await $('nav [aria-current] ').innerText(), await $('nav [role=tree]').evaluate(t => /Harbor charts, .*Needs you/.test(t.textContent))))
  await rail('Home')
  holds('Home says it once, with both answers', await said('[data-home-needs]') === 1 && await $('[data-home-needs] button').allInnerTexts().then(t => t.join() === 'Try again,Go on without it'))
  await press($('[data-home-needs] [data-ask-does=without]'))
  holds('one answer goes for all that wait', (await asks()).filter(a => a.includes('inspector skipped')).length === 3 && await $('[data-home-needs]').count() === 0)
  assert.match(await focus(), /^undo ask/); n++
  await press($('[data-role-gone-on]:visible [data-ask-does=undo]'))
  assert.match(await focus(), /^again ask/); n++
  await press($('[data-home-needs] [data-ask-does=again]'))
  holds('Try again on Home leaves him on the Voyage it was for', await page.evaluate(() => document.activeElement.id) === 'home-continue')
  await strip('stuck')
  await rail('Harbor charts')
  await press($('[data-needs] [data-ask-does=again]'))
  assert.match(await focus(), /^talk ask/); n++
  assert.deepEqual((await asks()).map(a => a.split(' ')[2]), ['reviewing', 'reviewing', 'queued', 'queued']); n++
  await strip('found')
  holds('the next review starts when one ends', (await asks())[2].includes('reviewing'))
  await $('[data-step] >> nth=1 >> [data-ask-does=talk]').click(); await wait(500)
  const why = await $('[data-role-asked]').nth(1).innerText()
  holds('the review says whose work it is, and that it covers two', why.includes('UX Principal did this work, so Inspector reads it.') && why.includes('One review covers both triggers.') && why.includes('Open UX Principal’s trigger'))

  // A new crew member, a trigger, and work that sets it off
  await rail('New crew member')
  await $('[data-role-starts] button').nth(3).click(); await wait(600)
  holds('a start fills the name', await $('[aria-label="Page title"]').inputValue() === 'Screen tester')
  const runs = () => $('[data-trigger] [data-does=runs]').first().innerText()
  holds('a new trigger says what it would have done', (await runs()).includes('Would have run 4 times last week'))
  await $('[data-does=files]').click(); await $('[data-area="desktop/"]').click(); await wait(100)
  holds('the count follows the files', (await $('[data-role-panel] [role=status]').innerText()).startsWith('10 files match now') && (await runs()).includes('3 times'))
  await $('[data-area="desktop/"]').click(); await page.keyboard.press('Escape')
  await press($('[data-does=turn]'))
  assert.match(await focus(), /^on crew-/); n++
  await press($('[data-does=on]:not([data-trait])')); await page.getByRole('menuitemradio', { name: 'Turn off' }).press('Enter'); await wait(100)
  holds('On opens Turn off', /^turn crew-/.test(await focus())); await press($('[data-does=turn]'))
  await $('[data-does=more]').click(); await page.getByRole('menuitemradio', { name: 'Remove' }).click(); await $('[data-does=restore]').click()
  holds('Undo brings a removed trigger back', await $('[data-trigger]').count() === 1)
  const before = await $('[data-part=face]').getAttribute('src')
  await $('[data-does=on][data-trait=species]').click()
  const after = await $('[data-part=face]').getAttribute('src')
  holds('the portrait in the sidebar is the one he made', before !== after && await $('[data-crew-rail^=crew-] img').getAttribute('src') === after)
  await press($('[data-does=undo]'))
  assert.equal(await focus(), 'reroll look'); n++
  holds('Undo brings the look back', await $('[data-part=face]').getAttribute('src') === before)
  await strip('finish')
  holds('a finished step asks the new crew member', (await asks()).some(a => /^s3 crew-\d+ reviewing 1$/.test(a)))
  const count = (await asks()).length
  await strip('found'); await strip('clear')
  holds('a review sets nothing off', (await asks()).length === count)

  // 7: only reviews that ran are in the past tense
  await rail('Inspector'); await $('[data-role-open]').click(); await wait(600)
  const cost = () => $('[data-role-cost]').innerText()
  holds('what ran is last week’s', (await cost()).startsWith('7 reviews last week.'))
  await $('[data-does=add]').click(); await $('[data-does=turn]').click()
  holds('what didn’t is what it would come to', (await cost()).startsWith('Would come to about ') && !(await cost()).includes('last week'))
  await open()

  // 5 and 9: handles beside the brief, and dots he can see
  await rail('Inspector'); await $('[data-role-open]').click(); await wait(600)
  for (const words of ['Find what', 'What happens', 'Try it']) { await $(`[data-page-text] >> text=${words}`).first().hover(); await wait(200); holds('handles keep off the look: ' + words, await page.evaluate(() => { const g = document.querySelector('[data-block-gutter]').getBoundingClientRect(); return g.width > 0 && g.left >= document.querySelector('[data-role-look]').getBoundingClientRect().right })) }
  holds('dots of 9 and letters of 12', await page.evaluate(() => document.querySelector('[data-hit]').getBoundingClientRect().width === 9 && getComputedStyle(document.querySelector('[data-role-week] em')).fontSize === '12px'))
  await page.mouse.move(1435, 795); await rail('Harbor charts')

  // Pointing at things replaces nothing and moves nothing
  await rail('Inspector'); await $('[data-role-open]').click(); await wait(600)
  await page.evaluate(() => { window.stirred = 0; new MutationObserver(l => { stirred += l.length }).observe(document.querySelector('[data-role]'), { subtree: true, childList: true, attributes: true }) })
  const boxes = () => page.evaluate(() => JSON.stringify([...document.querySelectorAll('[data-role] :is(button, [role=button])')].map(b => { const r = b.getBoundingClientRect(); return [r.x, r.y, r.width, r.height] })))
  const at = await boxes()
  for (const b of await $('[data-role] :is(button, [role=button]):visible').all()) { const r = await b.boundingBox(); if (r && r.y > 90 && r.y < 790) { await page.mouse.move(r.x + r.width / 2, r.y + r.height / 2); assert.equal(await boxes(), at) } }
  holds('nothing moves or is redrawn under the pointer', await page.evaluate(() => window.stirred) === 0)

  // 3 and 8: narrow
  await at390(); await wait(300)
  await page.evaluate(() => document.querySelector('[data-does=may]').scrollIntoView({ block: 'end' })); await page.evaluate(() => { for (let x = document.querySelector('[data-role]'); x; x = x.parentElement) x.scrollTop = 0 })
  const top = s => $(s).first().evaluate(x => [x.getBoundingClientRect().top, x.getBoundingClientRect().bottom])
  holds('portrait, name and brief share the first screen', (await top('[data-role-stage]'))[1] < 400 && (await top('[aria-label="Page title"]'))[1] < 400 && (await top('[data-page-text] > *'))[1] < 700)
  await $('[data-does=may]').click()
  holds('every choice is inside the window', await page.evaluate(() => [...document.querySelectorAll('[data-role-may] button')].every(b => { const r = b.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && b.scrollWidth <= b.clientWidth })))
  await page.keyboard.press('Escape')
  await at1440(); await rail('Harbor charts'); await strip('stuck'); await at390(); await wait(300)
  holds('no answer breaks inside itself', await page.evaluate(() => [...document.querySelectorAll('[data-needs] [data-ask-does]')].every(b => { const r = document.createRange(); r.selectNodeContents(b); return r.getClientRects().length === 1 && b.getBoundingClientRect().right <= innerWidth })))
  await at1440(); await rail('Inspector'); await $('[data-role-open]').click(); await wait(600)

  // Words and width
  for (const w of [1440, 900]) { await page.setViewportSize({ width: w, height: 800 }); await wait(200); holds('no sideways scroll at ' + w, await page.evaluate(() => { const p = document.querySelector('.pages'); return p.scrollWidth <= p.clientWidth + 1 })) }
  holds('no trailing dots', !(await page.evaluate(() => [...document.querySelectorAll('button')].some(b => /(…|\.\.\.)$/.test(b.textContent.trim())))))
  holds('no browser triangles of ours', await $('[data-role] details, [data-role] select').count() === 0)
  assert.deepEqual(errors, []); n++
  if (process.env.FIREFOX) {
    const { spawn } = require('node:child_process'), profile = path.join(away, 'profile'); fs.mkdirSync(profile)
    const fox = spawn(process.env.FIREFOX, ['--headless', '--no-remote', '--profile', profile, '--remote-debugging-port', '0', '--window-size', '1440,900', pathToFileURL(copy).href])
    try {
      const url = await new Promise((ok, no) => { let all = ''; fox.stderr.on('data', d => { all += d; const m = /WebDriver BiDi listening on (ws:\S+)/.exec(all); if (m) ok(m[1]) }); setTimeout(() => no(Error('Firefox did not start: ' + all)), 40e3) })
      const ws = new WebSocket(url + '/session'), waiting = new Map(), wrong = []; let id = 0
      await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = no })
      ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id) { waiting.get(d.id)(d) } else if (d.method === 'log.entryAdded' && d.params.level === 'error') wrong.push(d.params.text) }
      const send = async (method, params) => { const d = await new Promise(ok => { waiting.set(++id, ok); ws.send(JSON.stringify({ id, method, params })) }); if (d.type === 'error') throw Error(d.error + ' ' + d.message); return d.result }
      await send('session.new', { capabilities: {} }); await send('session.subscribe', { events: ['log.entryAdded'] })
      const context = (await send('browsingContext.getTree', {})).contexts.find(c => c.url.startsWith('file:')).context
      await send('browsingContext.setViewport', { context, viewport: { width: 1440, height: 800 } })
      await wait(2500)
      const run = async f => { const r = await send('script.evaluate', { target: { context }, awaitPromise: true, expression: `(${f})()` }); if (r.type === 'exception') throw Error(r.exceptionDetails.text); return r.result.value }
      const shot = async name => process.env.SHOTS && fs.writeFileSync(path.join(process.env.SHOTS, name + '.png'), Buffer.from((await send('browsingContext.captureScreenshot', { context })).data, 'base64'))
      holds('Firefox: the role page opens from the copy', await run(async () => { const wait = ms => new Promise(r => setTimeout(r, ms)); document.querySelector('[data-crew-rail=inspector]').click(); await wait(600); document.querySelector('[data-role-open]').click(); await wait(800); const face = document.querySelector('[data-part=face]'); return face.naturalWidth > 0 && document.querySelectorAll('[data-role] [data-trigger]').length === 2 && document.querySelector('[aria-label="Page title"]').value === 'Inspector' }))
      await shot('firefox-role')
      holds('Firefox: a word of the sentence opens and changes it', await run(async () => { const wait = ms => new Promise(r => setTimeout(r, ms)); document.querySelector('[data-does=files]').click(); await wait(100); document.querySelector('[data-area="docs/"]').click(); await wait(100); const ok = document.querySelector('[data-does=files]').textContent.endsWith('and 1 more'); document.querySelector('[data-role-panel]').dispatchEvent(new Event('cancel', { cancelable: true })); return ok }))
      holds('Firefox: Needs you, and going on without it', await run(async () => { const wait = ms => new Promise(r => setTimeout(r, ms)); [...document.querySelectorAll('nav [role=treeitem]')].find(x => x.textContent.includes('Harbor charts')).click(); await wait(700); document.querySelector('[data-strip=stuck]').click(); await wait(400); const need = document.querySelector('[data-needs]').textContent.includes('Inspector can’t start: Claude Code is signed out.'); document.querySelector('[data-needs] [data-ask-does=without]').click(); await wait(300); return need && offlineVoyage.roles.asks().filter(a => a.state === 'skipped').length === 3 }))
      await shot('firefox-voyage')
      assert.deepEqual(wrong, []); n++
      ws.close()
    } finally { const ended = new Promise(r => fox.on('exit', r)); fox.kill(); await ended }
  }
  fs.rmSync(away, { recursive: true, force: true })
  console.log(n + ' checks hold' + (process.env.FIREFOX ? ', Firefox included' : ''))
  await browser.close()
})().catch(e => { console.error(e); process.exit(1) })
