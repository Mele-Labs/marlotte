// Development only. Search across Voyages, pressed in headless Chromium against a staged
// renderer with a fake host and invented records. Not the packaged Electron build.
//
//   MARLOTTE_DIALOGUE_STAGE=<staged src> node workspace/tools/search-press.cjs [render folder]
//
// Stage as crew-press.cjs says. Prints one line per check and exits 1 if any fails.
const path = require('node:path'), fs = require('node:fs')
const { open, showing, v, pw, EXE } = require('./mission-press.cjs')
const shots = process.argv[2]
if (shots) fs.mkdirSync(shots, { recursive: true })
let failed = 0
const check = (name, ok, seen) => { if (!ok) failed++; console.log((ok ? 'PASS ' : 'FAIL ') + name + (ok ? '' : ' | ' + JSON.stringify(seen))) }

const at = n => new Date(Date.UTC(2026, 11, 1 + n, 15)).toISOString()
const r = (seq, type, title, lines, more = {}) => ({ seq, type, title, recorded: at(seq), replaced: false, lines, evidence: [], ...more })
const harbor = { slug: 'harbor', title: 'Harbor charts', status: 'done', state: 'whole', records: [
  r(8, 'acceptance', 'Work accepted · Store chart tiles', ['Tiles open without a connection.', 'Left open: The narrow rail']),
  r(7, 'result', 'Work returned · Store chart tiles', ['Every tile shows the day it was saved.'], { evidence: ['tiles.png', 'PR #12'] }),
  r(5, 'decision', 'How long should offline tiles be kept?', ['Answer: Thirty days, then ask.', 'Options: Thirty days · For good']),
  r(4, 'decision', 'How long should offline tiles be kept?', ['No answer in this record'], { replaced: true, by: 5 })] }
const flags = { slug: 'flags', title: 'Signal flags', status: 'open', state: 'whole', records: [
  r(6, 'evidence', 'Check passed · Choose the flag palette', ['npm test'], { evidence: ['palette.log'] }),
  r(3, 'assignment', 'Choose the flag palette', ['Assigned to engine builder']),
  r(2, 'plan', 'Plan, revision 1', ['Choose the flag palette: Four colors that stay apart']),
  r(1, 'handoff', 'Handoff <img src=x onerror="window.__hit=1"> to the yard', ['Pick up the <img src=x onerror="window.__hit=1"> palette'])] }
const lost = { slug: 'night', title: 'Night watch log', status: 'open', state: 'unreadable', records: [] }
const ready = (...voyages) => ({ state: 'ready', read: at(9), voyages })
const list = [v('harbor', 'Harbor charts', 'ship', { status: 'done' }), v('flags', 'Signal flags', 'ship', { started: true }), v('night', 'Night watch log', 'ship', { started: true })]
const long = Array.from({ length: 40 }, (_, i) => r(i + 1, 'decision', i === 4 ? harbor.records[2].title : 'Question ' + (i + 1), ['Some words here']))
// Record 6 is missing from the history, so it is shown by itself.
const past = { reconciled: true, rows: long.filter(x => x.seq !== 6).map(x => ({ ...x, facts: [] })), judgments: [] }
const journal = (more = {}) => showing(list, 'flags', more)

;(async () => {
  const browser = await pw.chromium.launch({ executablePath: EXE, headless: true })
  const visit = async (records, { width = 1440, theme = 'midnight', more } = {}) => {
    const { page, context } = await open(browser, { width, height: width < 700 ? 844 : 800, theme, journal: journal(more), records })
    const el = page.locator('[data-ship-search]')
    const start = async () => {
      if (width < 1024) await page.locator('[data-rail-toggle]').click()
      await page.locator('[data-ship-find]').click()
    }
    return { page, el, start, close: () => context.close(), count: () => el.locator('[data-count]').innerText(), rows: () => el.locator('li').count(),
      input: el.locator('input'), shoot: name => shots && page.screenshot({ path: path.join(shots, name + '.png') }),
      set: next => page.evaluate(n => { window.__press.records = n }, next), errors: () => page.evaluate(() => [window.__press.errors, window.__hit]) }
  }
  const settled = (page, text) => page.waitForFunction(t => document.querySelector('[data-ship-search] [data-count]').textContent.includes(t), text)
  try {
    for (const width of [1440, 390]) {
      const s = await visit(ready(harbor, flags), { width })
      await s.start(); await settled(s.page, '7 records found')
      check(width + ' opens on its labelled field', await s.page.evaluate(() => document.activeElement.getAttribute('aria-label')) === 'Search every Voyage')
      check(width + ' newest first', (await s.el.locator('li strong').first().innerText()).startsWith('Work accepted'))
      await s.shoot('populated-' + width)
      await s.input.fill('tiles kept')
      check(width + ' every word must match', await s.rows() === 1 && await s.count() === '1 record found.', await s.count())
      check(width + ' the later record says it replaces an earlier one', (await s.el.locator('li').innerText()).includes('Replaces an earlier one') && !(await s.el.innerText()).includes('No answer in this record'))
      check(width + ' a plain count is spoken, not shown twice', await s.el.locator('[data-count]').evaluate(x => x.getBoundingClientRect().width <= 1))
      check(width + ' the match is marked', await s.el.locator('li').first().locator('mark').count() === 2)
      await s.shoot('match-' + width)
      check(width + ' nothing runs off the side', await s.page.evaluate(() => { const d = document.querySelector('dialog[open]'); return d.scrollWidth <= d.clientWidth && document.documentElement.scrollWidth <= innerWidth }))
      await s.input.fill('barnacle')
      check(width + ' no match says so', (await s.count()) === 'No records match “barnacle”. Pages aren’t included yet.', await s.count())
      await s.shoot('no-match-' + width)
      await s.input.fill('')
      await s.page.keyboard.press('Tab'); await s.page.keyboard.press('Tab'); await s.page.keyboard.press('Space')
      check(width + ' a filter works from the keyboard', await s.count() === '1 decision found.' && await s.el.locator('[data-filter=decision]').getAttribute('aria-pressed') === 'true', await s.count())
      await s.el.locator('[data-filter=evidence]').click()
      check(width + ' Evidence takes records that name some', await s.rows() === 2)
      await s.el.locator('[data-filter=handoff]').click()
      check(width + ' Handoffs have a filter', await s.rows() === 1 && (await s.el.locator('li').innerText()).includes('to the yard'))
      await s.input.fill('img yard')
      check(width + ' a match inside markup marks text', await s.el.locator('mark').allInnerTexts().then(a => a.includes('img') && a.includes('yard')))
      check(width + ' record text is only text', await s.el.locator('img').count() === 0 && !(await s.errors())[1])
      const x = await s.page.locator('dialog[open] > button').boundingBox()
      await s.page.mouse.click(x.x + x.width / 2, x.y + x.height / 2)
      check(width + ' Close can be clicked', await s.page.locator('dialog[open]').count() === 0)
      check(width + ' no page errors', !(await s.errors())[0].length, await s.errors())
      await s.close()
    }

    for (const width of [1440, 1100, 1024, 768, 390]) {
      const s = await visit(ready(harbor, flags), { width, more: { past } })
      // The rail's and Home's own counts sit where they do without Search's rules.
      check(width + ' other counts keep their place', await s.page.evaluate(() => [...document.querySelectorAll('[data-count],[data-gaps]')]
        .filter(x => !x.closest('[data-ship-search]')).map(x => getComputedStyle(x).marginBottom)).then(a => a.length > 0 && a.every(x => x === '0px')))
      await s.start(); await settled(s.page, 'records'); await s.el.locator('[data-found-key="harbor#5"]').click()
      await s.page.waitForFunction(() => document.activeElement.id === 'past-entry-5')
      const top = () => s.page.evaluate(() => [document.querySelector('header').getBoundingClientRect().top, document.scrollingElement.scrollTop, document.querySelector('main-host').scrollTop])
      check(width + ' opening a record leaves the top bar in place', (await top()).every(n => n === 0), await top())
      await s.page.evaluate(() => { document.querySelector('main').scrollTop += 400 })
      const bar = await s.page.evaluate(() => { const b = document.querySelector('[data-found-bar]'), r = b.getBoundingClientRect(), m = document.querySelector('main').getBoundingClientRect(), j = document.querySelector('[data-journal]').getBoundingClientRect()
        const c = getComputedStyle(b).backgroundColor
        return { top: r.top - m.top, covers: r.left <= j.left && r.right >= j.right, solid: c !== 'transparent' && !/^rgba/.test(c), seen: document.elementFromPoint(j.left + j.width / 2, m.top + 3) === b } })
      check(width + ' the way back is a solid bar at the page’s top', bar.top === 0 && bar.covers && bar.solid && bar.seen, bar)
      await s.shoot('back-bar-' + width)
      await s.close()
    }

    let s = await visit(ready(harbor, flags), { more: { past } })
    await s.start(); await settled(s.page, 'records'); await s.input.fill('kept')
    await s.page.keyboard.press('ArrowDown')
    const ring = await s.page.evaluate(() => { const b = document.activeElement, c = getComputedStyle(b); return [b.dataset.foundKey, c.outlineStyle, parseFloat(c.outlineOffset) <= -parseFloat(c.outlineWidth)] })
    check('Down reaches the first result, its ring inside it', ring.join() === 'harbor#5,solid,true', ring)
    await s.shoot('keyboard')
    await s.page.keyboard.press('ArrowUp')
    check('Up returns to the field', await s.page.evaluate(() => document.activeElement.id) === 'ship-search')
    await s.page.keyboard.press('Enter')
    await s.page.waitForFunction(() => document.activeElement.id === 'past-entry-5')
    check('a history row says what kind of record it is', /^Decision · /.test(await s.page.locator('#past-entry-5 small').first().innerText()))
    check('a past Voyage opens at the record', await s.page.locator('#past-entry-5').isVisible() && (await s.page.evaluate(() => window.__press.chosen)).join() === 'harbor')
    await s.shoot('opened-past')
    await s.page.locator('#found-back').click()
    await s.page.waitForFunction(() => document.activeElement.dataset.foundKey === 'harbor#5')
    check('Back returns to the same result and words', await s.input.inputValue() === 'kept')
    await s.input.fill('palette'); await s.el.locator('li button').first().click()
    await s.page.waitForFunction(() => document.activeElement.id === 'found-title')
    check('an open Voyage shows the record itself', (await s.page.locator('[data-found]').innerText()).includes('Choose the flag palette'))
    const gap = await s.page.evaluate(() => document.querySelector('[data-found-bar]').getBoundingClientRect().top - document.querySelector('main').getBoundingClientRect().top)
    check('the way back starts at the page’s top too', gap === 0, gap)
    await s.shoot('opened-open')
    await s.page.locator('[data-place=home] >> visible=true').click()
    await s.page.locator('#rail-voyage-harbor').click(); await s.page.locator('[data-journal]').waitFor()
    check('leaving the Voyage ends the way back', await s.page.locator('#found-back').count() === 0)
    await s.page.evaluate(() => { window.__press.hold = new Promise(done => { window.__release = done }) })
    await s.start()
    check('opening again starts over, and says it is reading', await s.input.inputValue() === '' && (await s.count()).startsWith('Reading') && !/\d/.test(await s.el.locator('[data-filters]').innerText()), await s.count())
    // A read from before the reader came back can't end the wait.
    await s.page.keyboard.press('Escape'); await s.el.waitFor({ state: 'hidden' }); await s.start()
    await s.page.evaluate(() => { const first = window.__release; window.__press.hold = new Promise(done => { window.__release = done }); first() })
    await s.page.waitForTimeout(100)
    check('an answer asked for earlier doesn’t end the wait', (await s.count()).startsWith('Reading'), await s.count())
    await s.page.evaluate(() => { window.__press.hold = undefined; window.__release() }); await settled(s.page, '7 records')
    check('then the new answer lands', true)
    await s.close()

    s = await visit(ready(harbor, { ...flags, state: 'partial', held: 5000, expected: 6120 }, lost))
    await s.start(); await settled(s.page, '7 records found. Some couldn’t be read.')
    const said = await s.el.locator('[data-gaps]').innerText()
    check('a failed and a short Voyage are named beside the rest', said.includes('“Night watch log”') && said.includes('5,000 of 6,120') && await s.rows() === 7, said)
    await s.input.fill('tile'); await s.shoot('partial-failure')
    await s.set(ready(harbor, flags)); await s.el.locator('[data-gaps] button').click(); await settled(s.page, '3 records found.')
    check('trying again clears it and keeps the reader’s place', await s.el.locator('[data-gaps]').isHidden() && await s.page.evaluate(() => document.activeElement.id) === 'ship-search', await s.page.evaluate(() => [document.activeElement.outerHTML.slice(0, 80), document.querySelector('[data-ship-search] [data-gaps]').innerText]))
    await s.set({ state: 'unreachable' }); await s.page.evaluate(() => window.__press.change(window.__press.journal))
    await s.el.locator('[data-gaps]').waitFor()
    check('a lost Engine keeps the earlier records and says when they were read', await s.count() === '3 records found. Some may be out of date.' && await s.rows() === 3 && /isn’t answering\. These records were read/.test(await s.el.locator('[data-gaps]').innerText()), [await s.count(), await s.rows()])
    await s.close()

    for (const [state, words] of [['unreachable', 'isn’t answering'], ['outdated', 'older than Search'], ['unavailable', 'couldn’t read']]) {
      s = await visit({ state }); await s.start(); await s.el.locator('[data-gaps]').waitFor()
      check(state + ' is said, with no count', (await s.el.locator('[data-gaps]').innerText()).includes(words) && await s.count() === '')
      check(state + (state === 'outdated' ? ' offers no retry, which can’t help' : ' offers another try'), await s.el.locator('[data-gaps] button').isVisible() === (state !== 'outdated'))
      if (state === 'unreachable') await s.shoot('unreachable')
      await s.close()
    }
    for (const [state, words] of [['changing', 'changed while being read'], ['conflicting', 'disagree']]) {
      s = await visit(ready(harbor, { ...flags, state })); await s.start(); await settled(s.page, 'Some may be out of date.')
      check(state + ' is said beside the results', (await s.el.locator('[data-gaps]').innerText()).includes(words) && await s.rows() === 7)
      await s.close()
    }
    // Enough records to scroll, and a refresh while one is being read.
    const many = { ...harbor, records: long.slice().reverse() }
    s = await visit(ready(many)); await s.start(); await settled(s.page, '40 records')
    await s.el.locator('[data-found-key="harbor#10"]').focus()
    const place = () => s.page.evaluate(() => [document.activeElement.dataset.foundKey, document.querySelector('[data-found-list]').scrollTop])
    const was = await place()
    await s.set(ready({ ...many, records: many.records.map(x => ({ ...x, lines: ['Other words'] })) })); await s.page.evaluate(() => window.__press.change(window.__press.journal))
    await s.page.waitForFunction(() => document.querySelector('[data-found-list]').innerText.includes('Other words'))
    check('a refresh keeps the scroll and the focused result', was[1] > 0 && (await place()).join() === was.join(), [was, await place()])
    await s.close()
    // The list stays where it is while it is read again, and starts at its top from the rail.
    const kinds = ['decision', 'plan', 'assignment', 'result', 'acceptance', 'handoff']
    const mixed = ready({ ...many, records: Array.from({ length: 125 }, (_, i) => r(i + 1, kinds[i % 6], 'Leg ' + (i + 1), ['Go on'], { evidence: ['a.png'] })) })
    s = await visit(mixed, { theme: 'fieldnotes' }); await s.start(); await settled(s.page, '125 records')
    const lined = () => s.el.locator('[data-filter]').evaluateAll(a => new Set(a.map(x => x.getBoundingClientRect().top)).size)
    check('the filters fit one line in the light theme', await lined() === 1, await lined()); await s.shoot('filters-125-light'); await s.close()
    s = await visit(mixed)
    // Where the list rests, once the sheet has finished arriving.
    const spot = () => s.page.evaluate(async () => { const b = document.querySelector('[data-found-list]'); await Promise.all(b.closest('dialog').getAnimations().map(a => a.finished)); return [b.getBoundingClientRect().top, b.scrollTop] })
    await s.start(); await settled(s.page, '125 records'); const first = await spot()
    check('the filters fit one line with 125 records', await lined() === 1, await lined())
    check('a filter stays easy to press', await s.el.locator('[data-filter]').evaluateAll(a => a.every(x => x.offsetHeight >= 32 && x.offsetWidth >= 32)))
    await s.shoot('filters-125')
    await s.page.evaluate(() => { document.querySelector('[data-found-list]').scrollTop = 900 })
    await s.page.keyboard.press('Escape'); await s.el.waitFor({ state: 'hidden' })
    await s.page.evaluate(() => { window.__press.hold = new Promise(done => { window.__release = done }) })
    await s.start()
    check('the rail opens Search at the top, and reading doesn’t move the list', (await s.count()).startsWith('Reading') && (await spot()).join() === first.join(), [first, await spot()])
    await s.page.evaluate(() => { window.__press.hold = undefined; window.__release() }); await settled(s.page, '125 records')
    check('nor does the answer', (await spot()).join() === first.join(), [first, await spot()])
    await s.close()
    s = await visit(ready()); await s.start(); await settled(s.page, 'Nothing is recorded')
    check('an empty Ship says so', true); await s.close()

    // The first answer is held back while the records change behind it.
    s = await visit(ready(flags))
    await s.page.evaluate(() => { window.__press.hold = new Promise(done => { window.__release = done }) })
    await s.start()
    check('a slow read says it is reading', (await s.count()).startsWith('Reading'))
    await s.page.evaluate(() => { for (let i = 0; i < 3; i++) window.__press.change(window.__press.journal) })
    check('only one read runs at a time', await s.page.evaluate(() => window.__press.reads) === 1)
    await s.set(ready(harbor, flags))
    await s.page.evaluate(() => { window.__press.hold = undefined; window.__release() })
    await settled(s.page, '7 records'); await s.page.waitForTimeout(100)
    check('the newest answer stands, after one more read', await s.page.evaluate(() => window.__press.reads) === 2 && await s.rows() === 7)
    await s.close()
  } catch (error) { check('could not go on', false, error.message.split('\n')[0]) } finally { await browser.close() }
  process.exit(failed ? 1 : 0)
})()
