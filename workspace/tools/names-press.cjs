// Development only. The marks and edges a person reads rows by: a name that is cut off shows whole, nothing
// that opens a place looks like it folds, and a heading, its button and its rows share their edges. Pressed in
// headless Chromium against a staged renderer with the real pages-main.cjs, a fake Engine and invented records.
//
//   MARLOTTE_DIALOGUE_STAGE=<staged src> node workspace/tools/names-press.cjs [render folder]
//
// Stage as crew-press.cjs says. Prints one line per check and exits 1 if any fails.
const path = require('node:path'), fs = require('node:fs'), os = require('node:os'), { ended } = require('./ending.cjs')
const { open, showing, v, crewRole, pw, EXE } = require('./mission-press.cjs')
const { pagesEngine } = require('../../desktop/tests/fakes/pages-engine.cjs')
const { pages: pagesHost } = require('../../desktop/pages-main.cjs')
const shots = process.argv[2]
if (shots) fs.mkdirSync(shots, { recursive: true })
let failed = 0, ran = 0
const check = (name, ok, seen) => { ran++; if (!ok) failed++; console.log((ok ? 'PASS ' : 'FAIL ') + name + (ok ? '' : ' | ' + JSON.stringify(seen))) }
const long = 'Build something really cool that a crew would be proud to sail', page2 = 'How we decide what goes into a release and what waits for the one after it, with the reasons we gave each time'
const goal = 'A goal long enough that the line it stands on beside its Mission has no room for the whole of it, whatever the width of the window'
const far = more => ({ started: true, missionTitle: 'Far shore', missionGoal: goal, ...more })
const list = [v('harbor', long, undefined, { started: true }), v('tiles', 'Store tiles that keep their place when the network is lost at sea', 'mission:far', far()), v('flags', 'Signal flags', 'mission:far', far())]
const own = more => ({ own: true, assignment: 'vacant', holding: undefined, ...more })
const crew = { state: 'ready', login: 'shared', roles: [crewRole('first-mate', 'First mate', 'idle', own({ assignment: { harness: 'Claude Code', label: 'Marlotte on this Mac' } })), crewRole('engineer', 'Engineer', 'idle', own())] }
const dirs = []

;(async () => {
  const browser = await pw.chromium.launch({ executablePath: EXE, headless: true })
  const visit = async ({ width = 1440, theme = 'midnight' } = {}) => {
    const engine = pagesEngine('demo', 9, true), hostDir = fs.mkdtempSync(path.join(os.tmpdir(), 'names-press-'))
    fs.chmodSync(hostDir, 0o700); dirs.push(hostDir)
    const host = pagesHost({ native: engine.native, ship: 'demo', hostDir, submit: w => w(), check() {}, stopped: () => false })
    for (const t of ['Reading list', page2]) engine.write(t, 'Words')
    const names = { list: host.list, latest: host.latest, read: host.page, draft: host.draft, keep: host.keep, discard: host.discard, 'use-saved': host.useSaved, save: host.save, arrange: host.arrange, place: host.place }
    const { page, context } = await open(browser, { width, height: width < 700 ? 844 : 900, theme, journal: showing(list, 'harbor'), crew, own: true, records: { state: 'ready', read: new Date().toISOString(), voyages: [] },
      pages: (n, ...a) => names[n]({}, ...a.map(x => x ?? undefined)) })
    page.setDefaultTimeout(6000)
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.locator('nav [data-ship-pages]').waitFor({ state: 'attached' }); await page.waitForTimeout(300)
    const tip = page.locator('[data-name-tip]')
    const s = { page, close: () => context.close(), errors: () => page.evaluate(() => window.__press.errors),
      rail: async on => { if (width < 1024 && on !== await page.evaluate(() => document.querySelector('main-host').hasAttribute('data-rail-open'))) await page.locator('[data-rail-toggle]').click() },
      away: async () => { await page.mouse.move(width - 3, 40); await page.waitForTimeout(60) },
      tip: async () => await tip.isVisible() ? tip.innerText() : '',
      point: async at => { await s.away(); await at.hover(); await page.waitForTimeout(350); return s.tip() },
      // Lines of text beside or under the tip that it covers in part, from top to bottom.
      cut: () => page.evaluate(() => { const t = document.querySelector('[data-name-tip]'), b = t.getBoundingClientRect(), out = [], w = document.createTreeWalker(document.querySelector('nav'), NodeFilter.SHOW_TEXT)
        for (let n; (n = w.nextNode());) if (n.data.trim() && n.parentElement.checkVisibility()) { const r = document.createRange(); r.selectNodeContents(n); for (const l of r.getClientRects()) if (l.left < b.right && l.right > b.left && l.top < b.bottom - 1 && l.bottom > b.top + 1 && (l.top < b.top - 3 || l.bottom > b.bottom + 3)) out.push(n.data.trim()) }
        return out }),
      shoot: name => shots && page.screenshot({ path: path.join(shots, name + '.png') }) }
    return s
  }
  try {
    for (const theme of ['midnight', 'fieldnotes']) {
      const s = await visit({ theme }), { page } = s, at = theme + ': '
      const row = name => page.locator('nav [role=treeitem]', { hasText: name }).last()
      const status = await row('Build something').evaluate(x => x.querySelector('small')?.innerText ?? '')
      check(at + 'the open Voyage’s cut-off name shows whole when pointed at', await s.point(row('Build something')) === long + (status ? '\n' + status : ''), [await s.tip(), status])
      check(at + 'and cuts through no line under it', !(await s.cut()).length, await s.cut())
      const fits = await page.evaluate(() => { const b = document.querySelector('[data-name-tip]').getBoundingClientRect(); return b.left >= 0 && b.right <= innerWidth && b.height > 10 })
      check(at + 'inside the window', fits); await s.shoot('voyage-' + theme)
      await s.away(); check(at + 'and goes when the pointer does', await s.tip() === '')
      check(at + 'a Page’s does too', await s.point(row('How we decide')) === page2, await s.tip())
      check(at + 'nor through the rows below a name of several lines', !(await s.cut()).length, await s.cut())
      check(at + 'one that fits shows nothing', await s.point(row('Reading list')) === '', await s.tip())
      await row('First mate').hover(); await page.waitForTimeout(100); check(at + 'nor does moving on to it from one that is cut', await s.tip() === '')
      // Keyboard.
      await s.away(); await page.locator('nav [data-place=home]').focus()
      for (let i = 0; i < 12 && !(await page.evaluate(() => document.activeElement.textContent)).includes('Build something'); i++) await page.keyboard.press('ArrowDown')
      check(at + 'the arrow keys show it at once', (await s.tip()).split('\n')[0] === long, await s.tip())
      await page.keyboard.press('Escape'); check(at + 'and Escape puts it away', await s.tip() === '')
      // A Mission's goal, on Home.
      check(at + 'a goal cut off on Home shows whole', await s.point(page.locator('[data-home-goal]').first()) === goal, await s.tip())
      check(at + 'and there is only the one tip', await page.locator('[data-home-goal][title], header [data-crumb][title], header .current[title]').count() === 0)
      // Over Search, which is a dialog.
      await s.away(); await page.locator('nav [data-ship-find]').click(); await page.locator('dialog[open] input').waitFor(); await page.setViewportSize({ width: 700, height: 900 })
      await page.keyboard.type('goes into a release'); await page.locator('dialog[open] [role=option]', { hasText: 'How we decide' }).first().waitFor(); await page.waitForTimeout(200)
      const cutOff = await page.evaluate(() => { const o = [...document.querySelectorAll('dialog[open] [role=option] strong')].find(x => x.textContent.startsWith('How we')); return o.scrollWidth > o.clientWidth })
      const over = await s.point(page.locator('dialog[open] [role=option]', { hasText: 'How we decide' }).first())
      check(at + 'and in Search, over its window', cutOff && over === page2 && await page.evaluate(() => document.querySelector('[data-name-tip]').matches(':popover-open')), [cutOff, over])
      await s.shoot('search-' + theme); check(at + 'no errors', !(await s.errors()).length, await s.errors()); await s.close()
    }
    for (const width of [1440, 390]) {
      const s = await visit({ width }), { page } = s, at = width + ': '
      // What opens a place has no side chevron. A chevron that is there folds.
      const side = () => page.evaluate(() => [...document.querySelectorAll('button, a, [role=treeitem]')].filter(b => b.getClientRects().length && !b.closest('summary, details')
        && [...b.querySelectorAll('path')].some(p => p.getAttribute('d') === 'm6 4 4 4-4 4')).map(b => b.textContent.trim().slice(0, 40)))
      const seen = {}
      seen.home = await side(); await s.rail(true); seen.sidebar = await side()
      const fold = page.locator('nav [data-rail-mission] [data-rail-fold]')
      const points = () => fold.evaluate(f => { const m = f.querySelector('svg'); return [m.querySelector('path').getAttribute('d'), getComputedStyle(m).rotate] })
      const shut = await points(); await fold.click(); const wide = await points()
      check(at + 'a Mission’s chevron points down while it is folded and up while it is open', shut[0] === 'm4 6 4 4 4-4' && shut[1] === 'none' && wide[1] === '180deg', [shut, wide])
      check(at + 'and only folds', await page.locator('[data-home-brief]').isVisible() && await page.locator('nav [data-slug=tiles]').isVisible())
      await page.locator('nav [data-rail-mission] > [data-row] > span').first().click(); await page.locator('[data-journal=mission]').waitFor(); seen.mission = await side()
      await s.rail(true); await page.locator('nav [data-journey-row]').click(); await page.locator('[data-journal=ready]').waitFor(); seen.voyage = await side()
      await s.rail(true); await page.locator('nav [data-ship-pages]').click(); await page.locator('.pages h1').waitFor(); seen.pages = await side()
      check(at + 'nothing that opens a place has a side chevron', !Object.values(seen).flat().length, seen)
      // Edges, on every list with a heading. The date's end, or on a phone the last dot of the row's own button.
      const edges = sel => page.evaluate(([sel, narrow]) => {
        const box = document.querySelector(sel), ends = (el, side) => { const r = document.createRange(); r.selectNodeContents(el); return Math.round(r.getBoundingClientRect()[side]) }
        const head = box.querySelector('h1, h2'), add = box.querySelector('[data-new-page]'), row = box.querySelector('[data-page-list] li')
        const glyph = row.querySelector('svg path').getBoundingClientRect(), dots = [...row.querySelectorAll('[data-page-actions] circle')].at(-1).getBoundingClientRect()
        return { left: ends(head, 'left'), row: Math.round(glyph.left), add: ends(add, 'right'), end: narrow ? Math.round(dots.right) : ends(row.querySelector('[data-edited]'), 'right') }
      }, [sel, width < 700])
      const even = x => Math.abs(x.left - x.row) <= 1 && Math.abs(x.add - x.end) <= 1
      const all = await edges('.pages:not([hidden])'); check(at + 'All Pages: the heading, New Page and the rows share their edges', even(all), all)
      await s.rail(true); await page.locator('nav [data-place=home]').click(); await page.locator('[data-home-pages] [data-page-list]').waitFor()
      // On a phone a block's handle has the end of its heading's line, and what adds is just before it.
      const grip = kind => page.evaluate(kind => { const g = document.querySelector(`[data-kind=${kind}] > [data-board-handle]`); return { from: g.getBoundingClientRect().left, dots: Math.round([...g.querySelectorAll('circle')].at(-1).getBoundingClientRect().right) } }, kind)
      const mine = await edges('[data-home-pages]'), dots = await grip('pages'); check(at + 'Home: so do Pages', width > 700 ? even(mine) : Math.abs(mine.left - mine.row) <= 1 && mine.add <= dots.from && dots.dots <= mine.end, [mine, dots])
      const work = await page.evaluate(() => { const w = document.querySelector('[data-home-work]'), x = (el, s) => Math.round(el.getBoundingClientRect()[s]), t = el => { const r = document.createRange(); r.selectNodeContents(el); return r.getBoundingClientRect() }
        return { head: Math.round(t(w.querySelector('h2')).left), folder: x(w.querySelector('h3 svg path'), 'left'), cards: [...new Set([...w.querySelectorAll('ul')].map(u => x(u.querySelector('li'), 'left')))], add: Math.round(t(w.querySelector('[data-home-head] button')).right), wide: x(w, 'right') } })
      check(at + 'and Missions and Voyages', Math.abs(work.head - work.folder) <= 2 && work.cards.every(c => c === work.head) && (width > 700 ? Math.abs(work.add - work.wide) <= 1 : work.add <= (await grip('missions')).from), work)
      if (width > 700) {
        const li = page.locator('[data-home-pages] [data-page-list] li').first(); await li.scrollIntoViewIfNeeded(); await li.hover(); await page.waitForTimeout(150)
        const gap = await li.evaluate(x => { const d = document.createRange(); d.selectNodeContents(x.querySelector('[data-edited]')); return [d.getBoundingClientRect().right, x.querySelector('[data-page-actions]').getBoundingClientRect().left, x.querySelector('strong').getBoundingClientRect().right, d.getBoundingClientRect().left] })
        check(at + 'pointed at, the date makes room for the row’s button and covers nothing', gap[0] <= gap[1] && gap[2] <= gap[3], gap)
        await s.shoot('row')
      }
      check(at + 'nothing runs past the window', await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
      // Settings says nothing of a profile.
      await page.locator('header [data-do=settings]').click(); await page.locator('dialog.prefs[open]').waitFor()
      check(at + 'Settings says nothing of a profile', !/Profile/.test(await page.locator('dialog.prefs').innerText()))
      check(at + 'no errors', !(await s.errors()).length, await s.errors()); await s.close()
    }
    // The org chart, from the keyboard and from the Ship's menu.
    const s = await visit(), { page } = s
    await page.context().addInitScript(() => { window.offlineVoyage.crew.structure = { read: async () => ({ ship: 'demo', revision: 1, roles: [] }), save: async () => ({ state: 'cancelled' }) } })
    await page.reload(); await page.locator('nav [data-crew-chart]').waitFor(); await page.waitForTimeout(300)
    await page.locator('nav [data-ship-find]').click(); await page.keyboard.type('org ch'); await page.locator('dialog[open] [role=option]', { hasText: 'Org chart' }).waitFor(); await page.waitForTimeout(200); await page.keyboard.press('Enter')
    await page.locator('[data-org-chart] [data-chart-role=engineer]').waitFor(); check('Search opens the Org chart, and it needs nobody in the Engine yet', await page.locator('[data-org-chart] [data-chart-role]').count() === 2)
    await page.locator('nav [data-place=home]').click(); await page.locator('header .ship').click(); await page.locator('#destinations').getByText('Org chart').click()
    check('so does the Ship’s menu, by name', await page.locator('[data-org-chart]').isVisible()); await s.close()
  } catch (error) { ran++; failed++; console.log('FAIL could not go on: ' + error.stack.split('\n').slice(0, 4).join(' ')) }
  await browser.close()
  for (const d of dirs) fs.rmSync(d, { recursive: true, force: true })
  ended(ran, failed)
})()
