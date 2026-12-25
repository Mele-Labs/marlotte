// Development only. A Ship just opened, with nothing in it: Home, the Ship menu, the rail,
// Conversations and Settings, pressed in headless Chromium against a staged renderer.
// The preload and the host's Pages module are the real ones; the Engine under them is a fake.
// Not the packaged Electron build.
//
//   MARLOTTE_DIALOGUE_STAGE=<staged src> node workspace/tools/first-open-press.cjs
//
// Stage as crew-press.cjs says. Prints one line per check and exits 1 if any fails.
const path = require('node:path'), fs = require('node:fs'), os = require('node:os'), { ended } = require('./ending.cjs')
const { open, showing, crew, v, pw, EXE } = require('./mission-press.cjs')
const { pagesEngine } = require('../../desktop/tests/fakes/pages-engine.cjs')
const { pages: host } = require('../../desktop/pages-main.cjs')
let failed = 0, ran = 0
const check = (name, ok, seen) => { ran++; if (!ok) failed++; console.log((ok ? 'PASS ' : 'FAIL ') + name + (ok ? '' : ' | ' + JSON.stringify(seen))) }
const none = { state: 'none', roles: [] }, empty = { state: 'empty' }

// The same browser, opening on a saved profile: every word renamed to @its id@, or a text size.
const words = [...fs.readFileSync(path.join(__dirname, '../model/words.ts'), 'utf8').split('} as const')[0].matchAll(/^  (\w+):/gm)].map(m => m[1])
const settled = (browser, renamed, scale) => ({ newContext: async options => {
  const context = await browser.newContext(options), add = context.addInitScript.bind(context)
  const profile = { schema: 1, revision: 0, application: renamed ? Object.fromEntries(words.map(x => ['word.' + x, `@${x}@`])) : {},
    device: { ...renamed ? { reduce: 'on' } : {}, ...scale ? { scale } : {} } }
  context.addInitScript = async (...args) => {
    await add(...args)
    await add(profile => { if (window.development) Object.assign(window.development, {
      read: async () => ({ profile }),
      commit: async (_, { scope, id, value }) => ({ profile: profile = { ...profile, revision: profile.revision + 1, [scope]: { ...profile[scope], [id]: value } } }),
    }) }, profile)
  }
  return context
} })

;(async () => {
  const browser = await pw.chromium.launch({ executablePath: EXE, headless: true }), dirs = []
  const visit = async ({ engine = pagesEngine('demo', 9), journal = empty, crew: view = none, width = 1440, theme = 'midnight', renamed, scale } = {}) => {
    const hostDir = fs.mkdtempSync(path.join(os.tmpdir(), 'first-open-')); fs.chmodSync(hostDir, 0o700); dirs.push(hostDir)
    const h = host({ native: engine.native, ship: 'demo', hostDir, submit: write => write(), check() {}, stopped: () => false })
    const names = { list: h.list, latest: h.latest, read: h.page, draft: h.draft, keep: h.keep, discard: h.discard, 'use-saved': h.useSaved, save: h.save }
    const { page, context } = await open(renamed || scale ? settled(browser, renamed, scale) : browser, { width, height: width < 700 ? 844 : 800, theme, journal, crew: view,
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
  // Its row is there only while it holds unsent words, so it is brought out here.
  const conversations = async s => { await s.page.evaluate(() => { document.querySelector('nav [data-place=conversations]').hidden = false }); await s.rail('[data-place=conversations]') }
  const part = async (name, fn) => { try { await fn() } catch (error) { check(name + ': could not go on', false, error.message.split('\n').slice(0, 3).join(' ')) } }
  try {
    for (const width of [1440, 390]) for (const theme of ['midnight', 'fieldnotes']) await part(`empty ${width} ${theme}`, async () => {
      const at = `${width} ${theme}: `, s = await visit({ width, theme }), make = s.section.locator('[data-new-page]')
      await make.waitFor()
      check(at + 'New Page is the one thing to press on Home', await s.home.locator('button:visible').allInnerTexts().then(x => x.join()) === 'New Page')
      const said = await s.home.innerText()
      check(at + 'Home says what starts a Voyage, and claims nothing is waiting', /New Voyages start with First mate\. Add one from the Crew menu\./.test(said) && !/needs you/i.test(said), said)
      await s.sound(at + 'Home')
      await make.click()
      check(at + 'it opens a Page at its title', await s.page.waitForFunction(() => document.activeElement?.getAttribute('aria-label') === 'Page title').then(() => true, () => false), await s.focused())
      // Without a title only this Mac has it, and Home still leads back to it.
      await s.page.locator('[data-page-text]').click(); await s.page.keyboard.type('Oil is low')
      await s.rail('[data-place=home]')
      check(at + 'a draft is listed on Home', await s.count(1) && /^Untitled Draft Edited just now$/.test((await s.rows())[0]), await s.rows())
      const draft = await s.section.locator('li button:first-child').getAttribute('data-draft')
      await s.section.locator('li button:first-child').click()
      check(at + 'and opens from there', await s.page.waitForFunction(() => document.querySelector('[data-page-text]')?.textContent === 'Oil is low').then(() => true, () => false))
      await s.page.locator('[aria-label="Page title"]').click(); await s.page.keyboard.type('Kitchen')
      await s.rail('[data-place=home]')
      check(at + 'with a title it is saved on leaving, and Home drops the mark', await s.page.waitForFunction(() => /Kitchen\s*Edited/.test(document.querySelector('[data-home-pages] li')?.textContent)).then(() => true, () => false), await s.rows())
      await s.sound(at + 'Home with a Page')
      // Home can still show the draft for a moment after it was saved.
      await s.section.locator('li button:first-child').evaluate((b, id) => { delete b.dataset.page; b.dataset.draft = id }, draft); await s.section.locator('li button:first-child').click()
      check(at + 'a row for the draft it was opens the Page', await s.page.waitForFunction(() => document.querySelector('[aria-label="Page title"]')?.value === 'Kitchen').then(() => true, () => false))
      await s.close()
    })
    await part('recent', async () => {
      const s = await visit()
      for (let i = 1; i <= 7; i++) s.engine.write('Page ' + i, 'Text')
      await s.page.evaluate(() => window.dispatchEvent(new Event('focus')))
      check('Home lists the four latest Pages', await s.count(4) && (await s.rows()).map(x => x.slice(0, 6)).join() === 'Page 7,Page 6,Page 5,Page 4', await s.rows())
      await s.section.locator('li button:first-child').first().click()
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
      await s.page.waitForSelector('.page[data-no-crew]', { state: 'attached' })
      check('no crew: the rail says how to add one, under its heading', await s.shown('#rail-crew') && await s.page.locator('nav [data-crew-rail-empty]').innerText() === 'To add First mate, open the Crew menu.')
      check('a place with nothing in it is not offered', !(await s.shown('nav [data-place=conversations]')))
      await conversations(s)
      check('no crew: no message box', !(await s.shown('.page textarea')) && !(await s.shown('.page [data-do=send-turn]')))
      const said = await s.page.locator('.page').innerText()
      check('and it says why', /There’s no crew to talk to yet\./.test(said) && !/Disconnected|Offline|Direct messages/.test(said), said)
      check('focus lands on the title', await s.focused() === 'Conversations', await s.focused())
      check('Org chart is not offered', !(await s.shown('nav [data-crew-chart]')))
      await s.page.evaluate(c => window.__press.setCrew(c), crew)
      check('a crew takes that line’s place', await s.page.locator('nav [data-crew-rail-empty]').waitFor({ state: 'hidden', timeout: 10_000 }).then(() => s.shown('#rail-crew'), () => false))
      check('a crew brings the message box back', await s.page.locator('.page textarea').waitFor().then(() => true, () => false))
      await s.close()
    })
    await part('kept words', async () => {
      const s = await visit({ crew })
      await conversations(s)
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
      check('the Ship menu matches the rail, with no empty Voyage', (await s.menuRows()).join() === 'Home,Search,All Pages,Settings', await s.menuRows())
      check('the arrow keys reach Search', await (async () => { await s.page.keyboard.press('ArrowDown'); return (await s.focused()).startsWith('Search') })(), await s.focused())
      await s.page.keyboard.press('Escape')
      await press('Pages')
      check('Pages opens', await s.page.locator('section.pages h1').innerText() === 'Pages' && !(await s.menu.isVisible()))
      await s.page.locator('header .ship').click()
      check('and is marked as the current place', await s.menu.locator('[aria-current=page]').innerText() === 'All Pages')
      await s.page.keyboard.press('Escape')
      await press('Search')
      check('Search opens', await s.shown('dialog[open] input'))
      await s.page.keyboard.press('Escape')
      await s.page.locator('header [data-do=settings]').click()
      const said = await s.page.locator('dialog.prefs').innerText()
      check('Settings shows no example', !/example|retention/i.test(said), said)
      await s.page.locator('dialog.prefs [data-filter]').fill('retention')
      check('nor does its filter', !/example/i.test(await s.page.locator('dialog.prefs').innerText()))
      const sections = () => s.page.locator('dialog.prefs [data-section]').allInnerTexts().then(a => a.join())
      check('no crew: Settings has no Conversations', await sections() === 'Appearance,Motion,Shortcuts,What I’ve changed', await sections())
      await s.page.locator('dialog.prefs [data-filter]').fill('send with')
      check('nor does its filter find one', await s.page.locator('dialog.prefs [data-row]').count() === 0)
      await s.page.locator('dialog.prefs [data-filter]').fill('')
      await s.page.evaluate(c => window.__press.setCrew(c), crew)
      check('a crew brings them back', await s.page.locator('dialog.prefs [data-section=behavior]').waitFor().then(() => true, () => false))
      await s.page.locator('dialog.prefs [data-section=behavior]').click()
      await s.page.evaluate(c => window.__press.setCrew(c), none)
      check('losing the crew on that page returns to Appearance', await s.page.waitForFunction(() => document.querySelector('dialog.prefs [data-section=appearance]')?.getAttribute('aria-current') === 'true' && document.querySelector('dialog.prefs [data-title]')?.textContent === 'Appearance').then(() => true, () => false))
      check('and focus stays in Settings', await s.page.evaluate(() => !!document.activeElement?.closest('dialog.prefs')))
      await s.close()
    })
    // Renaming reached three labels, so it is left out: not offered, not on a key, and no name given
    // before is shown in one place and not in the next.
    await part('no renaming', async () => {
      const s = await visit({ crew, renamed: true }), prefs = s.page.locator('dialog.prefs')
      await s.section.waitFor()
      await s.page.locator('nav [data-place=home]').focus(); await s.page.keyboard.press('F2')
      check('F2 opens nothing', !await prefs.isVisible())
      await s.page.locator('header [data-do=settings]').click()
      check('Settings has no Names', await prefs.locator('[data-section=labels], [data-cfg=pick]').count() === 0)
      await prefs.locator('[data-filter]').fill('label')
      check('nor does its filter find one', await prefs.locator('[data-row]').count() === 0)
      await prefs.locator('[data-filter]').fill('reply arrival')
      check('nor a movement nothing here makes', await prefs.locator('[data-row]').count() === 0)
      await s.page.keyboard.press('Escape')
      check('a name given before isn’t half shown', !/@\w+@/.test(await s.page.evaluate(() => document.body.innerHTML)), await s.page.evaluate(() => document.body.innerHTML.match(/.{40}@\w+@.{20}/)?.[0]))
      await s.close()
    })
    await part('motion', async () => {
      const s = await visit({ scale: 100 }), b = s.page.locator('header [data-do=settings]')
      await s.section.waitFor()
      const held = async () => { const r = await b.boundingBox(); await s.page.mouse.move(r.x + r.width / 2, r.y + r.height / 2); await s.page.mouse.down()
        const v = await b.evaluate(el => getComputedStyle(el).translate); await s.page.mouse.move(700, 790); await s.page.mouse.up(); return v }
      const set = async (id, i) => { await b.click(); await s.page.locator('dialog.prefs [data-section=motion]').click()
        const el = s.page.locator(`dialog.prefs [data-control=${id}]`); await (await el.getAttribute('role') === 'switch' ? el.click() : el.selectOption({ index: i })); await s.page.waitForTimeout(80); await s.page.keyboard.press('Escape') }
      check('a pressed button gives', await held() === '0px 1px', await held())
      await set('press', 1)
      check('not with Pressing a button off', await held() === 'none', await held())
      await set('press', 0); await set('reduce', 1)
      check('nor with Reduce motion on', await held() === 'none', await held())
      await s.close()
    })
    await part('text size from the View menu', async () => {
      const s = await visit({ scale: 100 }), size = sel => s.page.evaluate(x => parseFloat(getComputedStyle(document.querySelector(x)).fontSize), sel)
      await s.section.waitFor()
      const before = await size('.home-brief h1')
      await s.page.locator('header [data-do=settings]').click()
      await s.page.locator('dialog.prefs [data-section=motion]').click()
      await s.page.evaluate(() => window.__press.menu('larger')); await s.page.waitForTimeout(120)
      check('Larger works with Settings open', await s.page.evaluate(() => Number(getComputedStyle(document.querySelector('.development')).getPropertyValue('--scale'))) > 1)
      check('and leaves him where he was', await s.page.evaluate(() => document.activeElement?.dataset.section) === 'motion', await s.page.evaluate(() => document.activeElement?.outerHTML.slice(0, 90)))
      check('the Ship’s name grows too', await size('.home-brief h1') > before, [before, await size('.home-brief h1')])
      await s.close()
    })
    await part('text size', async () => {
      const sizes = async scale => {
        const s = await visit({ crew, scale })
        s.engine.write('Log', 'Fog'); await s.page.evaluate(() => window.dispatchEvent(new Event('focus'))); await s.count(1)
        const out = await s.page.evaluate(() => ['#rail-crew', '[data-home-pages] h2'].map(x => { const c = getComputedStyle(document.querySelector(x)); return c.fontSize + '/' + c.lineHeight }).join())
        await s.sound('text at ' + scale + '%'); await s.close(); return out
      }
      const [small, plain, large] = [await sizes(90), await sizes(100), await sizes(150)]
      check('the sidebar’s headings are 12px at 100%', plain.startsWith('12px/16px,'), plain)
      check('and headings grow with the text', large.startsWith('18px/24px,') && parseFloat(large.split(',')[1]) === 1.5 * parseFloat(plain.split(',')[1]), [plain, large])
      check('and never go below 12px', small.split(',').every(x => parseFloat(x) >= 12), small)
    })
    await part('voyages', async () => {
      const journal = showing([v('harbor', 'Harbor charts', 'ship', { started: true })], 'harbor')
      const s = await visit({ journal, crew })
      check('with a Voyage and no Page, Home offers a new one', await s.shown('[data-home-pages] [data-new-page]'))
      s.engine.write('Log', 'Fog')
      await s.page.evaluate(() => window.dispatchEvent(new Event('focus')))
      check('its Pages are listed', await s.count(1))
      check('after the work, with no second main action', await s.page.evaluate(() => {
        const [brief, own] = ['[data-home-brief]', '[data-home-pages]'].map(x => document.querySelector(x))
        return !!(brief.compareDocumentPosition(own) & 4) && !own.querySelector('.primary:not([hidden])')
      }))
      await s.page.locator('header .ship').click()
      check('the Ship menu offers the Voyage', (await s.menuRows()).includes('Voyage'), await s.menuRows())
      await s.page.keyboard.press('Escape')
      await s.close()
      const alone = await visit({ journal })
      await alone.page.waitForSelector('.page[data-no-crew]', { state: 'attached' })
      const said = await alone.home.innerText()
      check('with a Voyage and no crew, Home doesn’t say so again', !/No crew|No First mate/.test(said), said)
      await alone.close()
    })
  } finally { await browser.close(); for (const d of dirs) fs.rmSync(d, { recursive: true, force: true }) }
  ended(ran, failed)
})()
