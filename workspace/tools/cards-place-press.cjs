// Development only. Part of cards-press.cjs, which runs it: a conversation fills its place, however it is come to, with its head in
// view and the message box at the foot of the window. Only what was said in it scrolls.
const fs = require('node:fs'), os = require('node:os'), path = require('node:path')
const { pagesEngine } = require('../../desktop/tests/fakes/pages-engine.cjs'), { pages: pagesHost } = require('../../desktop/pages-main.cjs')
const at = page => page.evaluate(() => {
  const own = [...document.querySelectorAll('[data-own]')].find(x => ['whole', 'beside'].includes(x.dataset.view) && x.getClientRects().length), r = x => { const { top, bottom } = own.querySelector(x).getBoundingClientRect(); return [top, bottom].map(Math.round) }
  // Whatever stands around it, scrolled or taller than it shows.
  const around = []; for (let x = own; x; x = x.parentElement) if (x.scrollTop) around.push([x.tagName, x.scrollTop])
  return own && { view: own.dataset.view, head: r('[data-own-head]'), box: r('[data-own-box]'), top: Math.round(document.querySelector('main').getBoundingClientRect().top), foot: innerHeight, around }
})
const fills = p => !!p && p.head[0] >= p.top - 1 && p.head[1] <= p.box[0] && Math.abs(p.foot - p.box[1]) <= 24 && !p.around.length
exports.places = async ({ part, start, check, quiz, NEW, HERE, src }, browser) => {
  for (const width of [390, 1180, 1440]) await part(`its place ${width}`, async () => {
    const s = await start(browser, { width }), { page } = s, here = async what => { await page.waitForTimeout(400); const p = await at(page); check(`its place ${width}: ${what}`, fills(p), p) }
    const voyage = async () => { await s.go('home'); await page.locator('[data-home-work] [data-home-continue], [data-home-work] [data-slug=reminders]').first().click(); await page.waitForSelector('[data-now] >> visible=true') }
    const wheel = async by => { await page.mouse.move(width * .6, 200); await page.mouse.wheel(0, by); await page.waitForTimeout(300) }
    try {
      await page.setViewportSize({ width, height: 800 })
      s.add({ kind: 'you', text: 'I want nobody to forget a class.' }); for (let n = 0; n < 8; n++) s.add({ kind: 'role', text: 'A line that First mate wrote. '.repeat(20) })
      // A quiz still open, with more said after it.
      s.j.ask(NEW); s.did('quiz_ask', { voyage: NEW, questions: quiz }, { voyage: NEW, asked: [] }); for (let n = 0; n < 4; n++) s.add({ kind: 'role', text: 'A line that First mate wrote. '.repeat(20) }); await s.show()
      await s.talk(); await here('opened with a question in it')
      await wheel(-6000); await here('scrolled up'); await wheel(6000); await here('and down again')
      await page.locator('[data-own-quiz] input').first().focus(); await here('with the keyboard on its question')
      for (let n = 0; n < 12; n++) await page.keyboard.press('Tab'); await here('and on, key by key')
      await s.go('home'); await wheel(3000); await s.talk(); await here('back from Home, scrolled down')
      await page.setViewportSize({ width, height: 420 }); await voyage(); await wheel(3000)
      // In a wide window the conversation stands beside the Voyage, and the button isn't there.
      await (width < 1440 ? page.locator('[data-quiz-ask] >> visible=true').click() : s.talk()); await page.waitForSelector('[data-own-thread] >> visible=true')
      await page.setViewportSize({ width, height: 800 }); await here('from a Voyage that was scrolled down')
      await voyage(); await page.evaluate(() => window.__menu('search')); await page.waitForSelector('[data-palette][open]'); await page.keyboard.type('First mate'); await page.waitForTimeout(400); await page.keyboard.press('Enter')
      await page.waitForSelector('[data-own-thread] >> visible=true'); await here('from ⌘K')
      s.add({ kind: 'role', text: `[The Voyage](marlotte:voyage/${HERE})` }); await s.show(); await page.locator(`[data-own-thread] [data-in-app="marlotte:voyage/${HERE}"]`).last().click(); await page.waitForSelector('[data-journal] >> visible=true')
      await wheel(3000); await s.talk(); await here('back from a link in it')
      s.turns(); await s.go('home'); await page.locator('[data-home-needs] [data-quiz-open], [data-home-needs] button').first().click(); await page.waitForSelector('#quiz-title'); await wheel(3000)
      if (width === 1440) await here('beside what Needs you opened')
      await s.talk(); await here('after Needs you')
      if (width === 1440) { await voyage(); await page.waitForSelector('[data-own][data-view=beside]'); await here('beside a Voyage'); await page.locator('[data-side=talk]').click(); await here('and in place of it') }
    } finally { await s.close() }
  })
  // What is hidden in it here is put in by hand: this window has no quiz.
  for (const width of [1180, 1440]) await part(`beside a Page ${width}`, async () => {
    process.env.MARLOTTE_DIALOGUE_STAGE = src
    const { open, showing, v, crewRole } = require('./mission-press.cjs'), dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'place-press-'))); fs.chmodSync(dir, 0o700)
    const engine = pagesEngine('demo', 9, true), id = engine.write('Offline', ...Array.from({ length: 40 }, (_, n) => 'Line ' + n)), h = pagesHost({ native: engine.native, ship: 'demo', hostDir: dir, submit: w => w(), check() {}, stopped: () => false })
    const names = { list: h.list, latest: h.latest, read: h.page, draft: h.draft, keep: h.keep, discard: h.discard, 'use-saved': h.useSaved, save: h.save }
    const said = Array.from({ length: 12 }, (_, n) => ({ id: 'r' + n, at: '2026-12-16T21:30:00Z', rev: 1, kind: 'role', text: 'A line that First mate wrote. '.repeat(20) }))
    const { page, context } = await open(browser, { width, height: 800, own: said, crew: { state: 'ready', login: 'shared', roles: [{ ...crewRole('first-mate', 'First mate', 'idle', { running: true }), own: true }] },
      journal: showing([v('one', 'An example Voyage', 'ship', { started: true })], 'one', { steps: [] }), pages: (name, ...a) => names[name]({}, ...a.map(x => x ?? undefined)) })
    try {
      await page.locator('[data-ship-pages] >> visible=true').first().click(); await page.locator(`section.pages [data-page="${id}"]`).first().click(); await page.waitForTimeout(700)
      if (!await page.locator('[data-own][data-view=beside] >> visible=true').count()) await page.keyboard.press('Meta+j')
      await page.locator('[data-own-thread] >> visible=true').evaluate(x => { const label = document.createElement('span'); label.className = 'visually-hidden'; label.textContent = 'Choose one'; x.append(label) })
      await page.mouse.move(width - 100, 300); await page.mouse.wheel(0, -4000); await page.waitForTimeout(400); const p = await at(page); check(`beside a Page ${width}: in its place`, p?.view === 'beside' && fills(p), p)
      await page.locator('[data-own-thread] >> visible=true').evaluate(x => x.lastElementChild.scrollIntoView()); await page.waitForTimeout(300); const q = await at(page); check(`beside a Page ${width}: and still, with that label brought into view`, fills(q), q)
      if (width === 1440) check(`beside a Page ${width}: the sidebar holds its hidden line too`, await page.evaluate(() => { const nav = document.querySelector('nav'), line = nav.querySelector('p[role=status]'); return !!line && nav.contains(line.offsetParent) }))
    } finally { await context.close(); fs.rmSync(dir, { recursive: true, force: true }) }
  })
}
