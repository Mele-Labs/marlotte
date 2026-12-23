// Development only. A Ship just opened, with nothing in it: Home, the Ship menu, the rail,
// Conversations and Settings, pressed in headless Chromium against a staged renderer.
// The preload and the host's Pages module are the real ones; the Engine under them is a fake.
// Not the packaged Electron build.
//
//   MARLOTTE_DIALOGUE_STAGE=<staged src> node workspace/tools/first-open-press.cjs
//
// Stage as crew-press.cjs says. Prints one line per check and exits 1 if any fails.
const path = require('node:path'), fs = require('node:fs'), os = require('node:os')
const { open, showing, crew, v, pw, EXE } = require('./mission-press.cjs')
const { pagesEngine } = require('../../desktop/tests/fakes/pages-engine.cjs')
const { pages: host } = require('../../desktop/pages-main.cjs')
let failed = 0
const check = (name, ok, seen) => { if (!ok) failed++; console.log((ok ? 'PASS ' : 'FAIL ') + name + (ok ? '' : ' | ' + JSON.stringify(seen))) }
const none = { state: 'none', roles: [] }, empty = { state: 'empty' }

;(async () => {
  const browser = await pw.chromium.launch({ executablePath: EXE, headless: true }), dirs = []
  const visit = async ({ engine = pagesEngine('demo', 9), journal = empty, crew: view = none, width = 1440, theme = 'midnight' } = {}) => {
    const hostDir = fs.mkdtempSync(path.join(os.tmpdir(), 'first-open-')); fs.chmodSync(hostDir, 0o700); dirs.push(hostDir)
    const h = host({ native: engine.native, ship: 'demo', hostDir, submit: write => write(), check() {}, stopped: () => false })
    const names = { list: h.list, read: h.page, draft: h.draft, keep: h.keep, discard: h.discard, 'use-saved': h.useSaved, save: h.save }
    const { page, context } = await open(browser, { width, height: width < 700 ? 844 : 800, theme, journal, crew: view,
      records: { state: 'ready', read: '2026-12-20T09:00:00Z', voyages: [] }, pages: (name, ...args) => names[name]({}, ...args.map(x => x ?? undefined)) })
    const home = page.locator('.private'), section = page.locator('[data-home-pages]'), menu = page.locator('#destinations')
    const s = { page, engine, home, section, menu, close: () => context.close(),
      rail: async sel => { if (width < 1024) await page.locator('[data-rail-toggle]').click(); await page.locator('nav ' + sel).click() },
      rows: () => section.locator('li').allInnerTexts().then(a => a.map(x => x.replace(/\s+/g, ' ').trim())),
      menuRows: () => menu.locator('button:not([hidden]) > span').allInnerTexts(),
      shown: sel => page.locator(sel).isVisible(),
      focused: () => page.evaluate(() => document.activeElement?.getAttribute('aria-label') || document.activeElement?.textContent),
      count: n => page.waitForFunction(n => document.querySelectorAll('[data-home-pages] li').length === n, n).then(() => true, () => false),
      sound: async name => { const f = await page.evaluate(() => ({ over: document.documentElement.scrollWidth - innerWidth, errors: window.__press.errors,
        small: [...document.querySelectorAll('[data-home-pages] button')].filter(b => b.getClientRects().length && b.getBoundingClientRect().height < (innerWidth < 768 ? 44 : 28)).map(b => b.innerText) }))
      check(name + ' fits, with full-size targets and no error', f.over <= 0 && !f.errors.length && !f.small.length, f) } }
    return s
  }
  const part = async (name, fn) => { try { await fn() } catch (error) { check(name + ': could not go on', false, error.message.split('\n').slice(0, 3).join(' ')) } }
  try {
    for (const width of [1440, 390]) for (const theme of ['midnight', 'fieldnotes']) await part(`empty ${width} ${theme}`, async () => {
      const at = `${width} ${theme}: `, s = await visit({ width, theme }), make = s.section.locator('[data-new-page]')
      await make.waitFor()
      check(at + 'New Page is the one main action on Home', await s.home.locator('button.primary:visible').allInnerTexts().then(x => x.join()) === 'New Page')
      const said = await s.home.innerText()
      check(at + 'Home names no Voyage, no crew and nothing waiting', !/Voyage|crew|First mate|needs you/i.test(said), said)
      await s.sound(at + 'Home')
      await make.click()
      check(at + 'it opens a Page at its title', await s.page.waitForFunction(() => document.activeElement?.getAttribute('aria-label') === 'Page title').then(() => true, () => false), await s.focused())
      // Never saved: only this Mac has it, and Home still leads back to it.
      await s.page.keyboard.type('Kitchen')
      await s.rail('[data-place=home]')
      check(at + 'a draft is listed on Home', await s.count(1) && /^Kitchen Draft on this Mac$/.test((await s.rows())[0]), await s.rows())
      await s.sound(at + 'Home with a Page')
      await s.section.locator('li button').click()
      check(at + 'and opens from there', await s.page.waitForFunction(() => document.querySelector('[aria-label="Page title"]')?.value === 'Kitchen').then(() => true, () => false))
      await s.close()
    })
    await part('recent', async () => {
      const s = await visit()
      for (let i = 1; i <= 7; i++) s.engine.write('Page ' + i, 'Text')
      await s.page.evaluate(() => window.dispatchEvent(new Event('focus')))
      check('Home lists the five latest Pages', await s.count(5) && (await s.rows()).map(x => x.slice(0, 6)).join() === 'Page 7,Page 6,Page 5,Page 4,Page 3', await s.rows())
      await s.section.locator('li button').first().click()
      check('a saved Page opens', await s.page.waitForFunction(() => document.querySelector('[aria-label="Page title"]')?.value === 'Page 7').then(() => true, () => false))
      await s.close()
    })
    await part('no Engine', async () => {
      const engine = pagesEngine(); engine.off = true
      const s = await visit({ engine })
      await s.section.locator('[data-new-page]').waitFor()
      check('without the Engine, Home says saved Pages can’t be shown', await s.page.waitForFunction(() => /Saved Pages can’t be shown/.test(document.querySelector('[data-home-pages] [role=status]')?.textContent)).then(() => true, () => false))
      await s.close()
    })
    await part('conversations', async () => {
      const s = await visit()
      await s.page.waitForSelector('nav [data-crew-rail-empty]:not([hidden])')
      await s.rail('[data-place=conversations]')
      check('no crew: no message box', !(await s.shown('.page textarea')) && !(await s.shown('.page [data-do=send-turn]')))
      const said = await s.page.locator('.page').innerText()
      check('and it says why', /This build has no crew to talk to\./.test(said) && !/Disconnected|Offline|Direct messages/.test(said), said)
      check('focus lands on the title', await s.focused() === 'Conversations', await s.focused())
      check('Org chart is not offered', !(await s.shown('nav [data-crew-chart]')))
      await s.page.evaluate(c => window.__press.setCrew(c), crew)
      check('a crew brings the message box back', await s.page.locator('.page textarea').waitFor().then(() => true, () => false))
      await s.close()
    })
    await part('kept words', async () => {
      const s = await visit({ crew })
      await s.rail('[data-place=conversations]')
      await s.page.locator('.page textarea').fill('Ask about <b>tides</b>')
      await s.page.evaluate(c => window.__press.setCrew(c), none)
      check('words already in the box stay readable without a crew', await s.page.waitForFunction(() => document.querySelector('[data-kept-draft]')?.textContent === 'Ask about <b>tides</b>').then(() => true, () => false))
      check('and focus is not lost', await s.focused() === 'Conversations', await s.focused())
      await s.close()
    })
    await part('menu', async () => {
      const s = await visit()
      await s.section.waitFor()
      const press = async name => { await s.page.locator('header .ship').click(); await s.menu.locator('button', { hasText: name }).click() }
      await s.page.locator('header .ship').click()
      check('the Ship menu matches the rail, with no empty Voyage', (await s.menuRows()).join() === 'Home,Search,Pages,Conversations,Settings', await s.menuRows())
      check('the arrow keys reach Search', await (async () => { await s.page.keyboard.press('ArrowDown'); return s.focused() })() === 'Search', await s.focused())
      await s.page.keyboard.press('Escape')
      await press('Pages')
      check('Pages opens', await s.page.locator('section.pages h1').innerText() === 'Pages' && !(await s.menu.isVisible()))
      await s.page.locator('header .ship').click()
      check('and is marked as the current place', await s.menu.locator('[aria-current=page]').innerText() === 'Pages')
      await s.page.keyboard.press('Escape')
      await press('Search')
      check('Search opens', await s.shown('dialog[open] input'))
      await s.page.keyboard.press('Escape')
      await s.page.locator('header [data-do=settings]').click()
      const said = await s.page.locator('dialog.prefs').innerText()
      check('Settings shows no example', !/example|retention/i.test(said), said)
      await s.page.locator('dialog.prefs [data-filter]').fill('retention')
      check('nor does its filter', !/example/i.test(await s.page.locator('dialog.prefs').innerText()))
      await s.close()
    })
    await part('voyages', async () => {
      const journal = showing([v('harbor', 'Harbor charts', 'ship', { started: true })], 'harbor')
      const s = await visit({ journal, crew })
      check('with a Voyage and no Page, Home has no Pages', !(await s.shown('[data-home-pages]')))
      s.engine.write('Log', 'Fog')
      await s.page.evaluate(() => window.dispatchEvent(new Event('focus')))
      check('its Pages are listed', await s.count(1))
      check('after the briefing, with no second main action', await s.page.evaluate(() => {
        const [brief, own] = ['[data-home-brief]', '[data-home-pages]'].map(x => document.querySelector(x))
        return !!(brief.compareDocumentPosition(own) & 4) && own.getBoundingClientRect().top >= brief.getBoundingClientRect().bottom && !own.querySelector('.primary:not([hidden])')
      }))
      await s.page.locator('header .ship').click()
      check('the Ship menu offers the Voyage', (await s.menuRows()).includes('Voyage'), await s.menuRows())
      await s.close()
    })
  } finally { await browser.close(); for (const d of dirs) fs.rmSync(d, { recursive: true, force: true }) }
  console.log(failed ? failed + ' failed' : 'all passed')
  process.exitCode = failed ? 1 : 0
})()
