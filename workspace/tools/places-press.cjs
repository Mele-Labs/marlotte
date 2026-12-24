// Development only. Where Pages belong: moved by menu, by keyboard and by dragging, archived and
// brought back, and made in a Voyage or a Mission. Pressed in headless Chromium against a staged
// renderer with the real pages-main.cjs, a fake Engine and invented records.
//
//   MARLOTTE_DIALOGUE_STAGE=<staged src> node workspace/tools/places-press.cjs [render folder]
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
const list = [v('harbor', 'Harbor charts', 'mission:sea', { started: true, missionTitle: 'Sea room' }), v('tiles', 'Store tiles', 'mission:far', { started: true, missionTitle: 'Far shore' }), v('flags', 'Signal flags', 'ship', { started: true })]
const crew = { state: 'ready', login: 'shared', roles: [crewRole('first-mate', 'First mate', 'idle', { running: true })] }
const dirs = []

// Pages that others save while the button is down come in above the row it is on. They wait for the press, or it would be lost.
async function underPress({ page, engine, id, all }) {
  const row = title => page.locator('nav [data-rail-page]', { hasText: title }), opened = sel => page.locator(sel).waitFor().then(() => true, () => false)
  const held = async (sel, title) => {
    const at = await page.locator(sel).boundingBox()
    await page.mouse.move(at.x + 80, at.y + at.height / 2); await page.mouse.down()
    engine.write(title, 'Words'); await page.evaluate(() => window.dispatchEvent(new Event('focus'))); await page.waitForTimeout(300)
    // A pressed button sinks by a pixel. A row in above it would be 30 or more.
    const still = Math.abs((await page.locator(sel).boundingBox()).y - at.y) < 8 && !await row(title).count()
    await page.mouse.up(); await row(title).waitFor()
    return still
  }
  await page.locator('nav [data-place=home]').click()
  check('Pages that arrive under a press wait for it', await held('nav [data-ship-pages]', 'Tide tables'))
  check('and the press opens All Pages', await opened('.pages h1'))
  await page.locator('.pages [data-page-list] > li', { hasText: 'Tide tables' }).waitFor(); await page.waitForTimeout(300)
  check('so do Pages that arrive under a press on the list', await held(`.pages [data-page-list] button[data-page="${id.Pricing}"]`, 'Buoy list'))
  check('and that press opens its Page', await opened('.pages [aria-label="Page title"]'))
  await all()
}

;(async () => {
  const browser = await pw.chromium.launch({ executablePath: EXE, headless: true })
  const visit = async ({ width = 1440, places = true, theme = 'midnight' } = {}) => {
    const engine = pagesEngine('demo', 9, places), hostDir = fs.mkdtempSync(path.join(os.tmpdir(), 'places-press-'))
    fs.chmodSync(hostDir, 0o700); dirs.push(hostDir)
    const host = pagesHost({ native: engine.native, ship: 'demo', hostDir, submit: w => w(), check() {}, stopped: () => false })
    const id = {}
    for (const t of ['Pricing', 'Reading list', 'Interview notes']) id[t] = engine.write(t, 'Words in ' + t)
    const names = { list: host.list, latest: host.latest, read: host.page, draft: host.draft, keep: host.keep, discard: host.discard, 'use-saved': host.useSaved, save: host.save, arrange: host.arrange, place: host.place }
    const { page, context } = await open(browser, { width, height: width < 700 ? 844 : 900, theme, journal: showing(list, 'flags', { steps: [], decisions: [] }), crew, records: { state: 'ready', read: new Date().toISOString(), voyages: [] },
      pages: (n, ...a) => names[n]({}, ...a.map(x => x ?? undefined)) })
    page.setDefaultTimeout(6000)
    await page.locator('nav [data-ship-pages]').waitFor({ state: 'attached' }); await page.waitForTimeout(300)
    const s = { page, engine, id, host, told: page.locator('[data-page-told]'), own: page.locator('[data-place-pages]'),
      rail: async sel => { if (width < 1024) await page.locator('[data-rail-toggle]').click(); return page.locator('nav ' + sel) },
      // Its number in the Engine, once it is saved there and has its place.
      saved: async t => { for (let i = 0; i < 100; i++) { const at = [...engine.pages].find(([, x]) => x.at(-1).version.title === t)?.[0]; if (at && engine.where(at).number) return at; await page.waitForTimeout(100) } },
      at: t => { const w = engine.where(id[t]); return (w.archived ? 'archived ' : '') + w.place.kind + (w.place.id ? ' ' + w.place.id : '') },
      focus: () => page.evaluate(() => document.activeElement.textContent.trim()), errors: () => page.evaluate(() => window.__press.errors),
      says: async words => { await page.locator('[data-page-told]', { hasText: words }).waitFor(); return true },
      all: async () => { await (await s.rail('[data-ship-pages]')).click(); await page.locator('.pages h1').waitFor() },
      menu: async t => { await page.locator('.pages [data-page-list] > li', { hasText: t }).locator('[data-page-actions]').click() },
      pick: name => page.locator('[data-module-menu]').getByRole('menuitem', { name: new RegExp('^' + name + '($|,)') }).click(),
      drag: async (t, target, wait = 0) => {
        const from = await page.locator('nav [data-rail-page]', { hasText: t }).boundingBox(), y = from.y + from.height / 2
        await page.mouse.move(from.x + 40, y); await page.mouse.down(); await page.mouse.move(from.x + 50, y - 6, { steps: 4 })
        for (const sel of [target].flat()) { const to = await page.locator(sel).boundingBox(); await page.mouse.move(to.x + 60, to.y + Math.min(12, to.height / 2), { steps: 6 }); await page.waitForTimeout(80); await page.mouse.move(to.x + 62, to.y + Math.min(13, to.height / 2)); await page.waitForTimeout(wait || 80) }
      },
      shoot: name => shots && page.screenshot({ path: path.join(shots, name + '.png') }), close: () => context.close() }
    return s
  }
  try {
    for (const width of [1440, 390]) {
      // Among Search's results a Page has the menu its row has, and moves and archives from there.
      {
        const s = await visit({ width }), at = width + ' in Search, ', box = s.page.locator('dialog[data-module-menu]')
        const rows = () => box.locator('[role=menuitem]').allInnerTexts(), closed = () => s.page.locator('#palette-field').waitFor({ state: 'hidden' }).then(() => true, () => false)
        const found = async t => { await s.page.evaluate(() => window.__press.menu('search')); await s.page.locator('#palette-field').fill(t); await s.page.waitForTimeout(250); await s.page.locator('#palette-list [role=option]', { hasText: t }).first().click({ button: 'right' }); await box.waitFor() }
        await (await s.rail('[data-rail-page]:has-text("Pricing")')).click({ button: 'right' }); await box.waitFor()
        const own = await rows(); await s.page.keyboard.press('Escape'); if (width < 1024) await s.page.keyboard.press('Escape')
        await found('Pricing')
        check(at + 'a Page has the menu of its row in the sidebar', /Move to.*Archive/s.test(own.join()) && JSON.stringify(await rows()) === JSON.stringify(own), [own, await rows()])
        if (shots) await s.shoot(width + '-search-page')
        await s.pick('Move to'); await s.page.keyboard.type('harb'); await s.page.waitForTimeout(100); await s.page.keyboard.press('Enter'); await s.says('Moved to Harbor charts')
        check(at + 'Move to moves it, with Search closed', s.at('Pricing') === 'voyage harbor' && await closed(), s.at('Pricing'))
        await found('Reading list'); await s.pick('Archive'); await s.says('Archived')
        check(at + 'Archive archives it, with Search closed', s.at('Reading list').startsWith('archived') && await closed(), s.at('Reading list'))
        check(at + 'no errors', !(await s.errors()).length, await s.errors()); await s.close()
      }
      const s = await visit({ width }), at = width + ' '
      // Move to, by keyboard alone once the menu is open.
      await s.all(); await s.menu('Pricing')
      check(at + 'a Page’s menu can move and archive it', /Move to\s*\S.*\s*Archive/.test(await s.page.locator('[data-module-menu]').innerText()), await s.page.locator('[data-module-menu]').innerText())
      await s.pick('Move to')
      const options = () => s.page.locator('[data-sub-menu] [role=menuitemradio] > span').allInnerTexts()
      check(at + 'Move to lists the Ship, each Mission with its Voyages, then the rest', JSON.stringify((await options()).slice(1)) === JSON.stringify(['Sea room', 'Harbor charts', 'Far shore', 'Store tiles', 'Signal flags']), await options())
      await s.page.keyboard.type('harb'); await s.page.waitForTimeout(100)
      check(at + 'and finds one by name', (await options()).join() === 'Harbor charts', await options())
      await s.page.keyboard.press('Enter'); await s.says('Moved to Harbor charts')
      check(at + 'Return moves it', s.at('Pricing') === 'voyage harbor', s.at('Pricing'))
      check(at + 'All Pages says where it is', (await s.page.locator('.pages [data-page-list]').first().innerText()).includes('Harbor charts · Edited'))
      check(at + 'the sidebar lists it under that Voyage, one step in', await s.page.evaluate(() => { const li = document.querySelector('nav [data-filed="voyage harbor"]'), up = li?.previousElementSibling; return li?.textContent.includes('Pricing') && li.getAttribute('aria-level') === '3' && !!up?.querySelector('[data-slug=harbor]') }))
      if (width < 700) check(at + 'what was done is said below the page, never over it', await s.page.evaluate(() => document.querySelector('main').getBoundingClientRect().bottom <= document.querySelector('[data-page-told]').getBoundingClientRect().top + 1))
      await s.shoot('moved-' + width)
      await s.told.getByRole('button', { name: 'Undo' }).click(); await s.says('Undone')
      check(at + 'Undo puts it back', s.at('Pricing') === 'ship', s.at('Pricing'))
      // Archive, and the list to restore from.
      await s.menu('Reading list'); await s.pick('Archive'); await s.says('Archived')
      check(at + 'Archive takes it off the list and the sidebar', s.at('Reading list') === 'archived ship' && !(await s.page.locator('.pages > [data-page-list], nav').allInnerTexts()).join().includes('Reading list'))
      check(at + 'and leaves the keyboard on Undo', await s.focus() === 'Undo', await s.focus())
      await s.page.keyboard.press('Enter'); await s.says('Undone')
      check(at + 'Return on it brings the Page back', s.at('Reading list') === 'ship', s.at('Reading list'))
      await s.menu('Reading list'); await s.pick('Archive'); await s.says('Archived')
      await s.page.locator('[data-archived] summary').focus(); await s.page.keyboard.press('Enter')
      await s.page.locator('[data-archived] li > button').first().click()
      await s.page.locator('[data-page-away]', { hasText: 'Archived' }).waitFor()
      check(at + 'an archived Page still opens, and says it is archived', (await s.page.locator('.pages').innerText()).includes('Words in Reading list'))
      await s.shoot('archived-open-' + width)
      await s.page.locator('[data-page-away] [data-restore]').click(); await s.says('Restored')
      check(at + 'and restores from there', s.at('Reading list') === 'ship' && !await s.page.locator('[data-page-away] button').count(), s.at('Reading list'))
      await s.all(); await s.menu('Reading list'); await s.pick('Archive'); await s.says('Archived')
      await s.page.locator('[data-archived] summary').click(); await s.shoot('archived-list-' + width)
      await s.page.locator('[data-archived] [data-restore]').click(); await s.says('Restored')
      check(at + 'Restore in the Archived list brings it back, and the list goes when it is empty', s.at('Reading list') === 'ship' && await s.page.locator('[data-archived]').isHidden())
      // A Voyage's own Pages, and one made there.
      await (await s.rail('[data-slug=flags], nav [data-journey-row]')).first().click(); const under = s.page.locator('.pages[data-under] [data-page-text]'); await under.waitFor()
      check(at + 'a Voyage with no Pages offers its own text to write in, and nothing else', await s.own.isHidden())
      await under.click(); await s.page.keyboard.type('Red for off'); await s.page.locator('#journal-title').click(); const first = await s.saved(await s.page.locator('#journal-title').innerText())
      check(at + 'which is a Page of that Voyage once it is written', first && s.engine.where(first).place.id === 'flags', first && s.engine.where(first))
      await s.own.locator('[data-new-page]').waitFor(); check(at + 'and then offers another', await s.own.locator('li').count() === 0)
      await s.own.locator('[data-new-page]').click(); await s.page.locator('.pages [aria-label="Page title"]').fill('Flag colors'); const made = await s.saved('Flag colors')
      check(at + 'New Page there makes it in that Voyage', made && s.engine.where(made).place.id === 'flags', made && s.engine.where(made))
      await s.page.locator('.pages [data-back]').click(); await s.own.locator('li', { hasText: 'Flag colors' }).waitFor()
      check(at + 'its way back is to the Voyage, which lists it and keeps its own text', await s.page.locator('.journey[data-journal]').isVisible() && (await under.innerText()).includes('Red for off'), await under.innerText())
      await s.page.waitForTimeout(400); await s.shoot('voyage-' + width)
      check(at + 'nothing runs off the side', await s.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
      // A Mission's own.
      await (await s.rail('[data-rail-mission=sea] > [data-row]')).first().click(); await s.page.locator('[data-journal=mission] [data-place-pages] [data-new-page]').click()
      await s.page.locator('.pages [aria-label="Page title"]').fill('Sea notes'); const sea = await s.saved('Sea notes')
      check(at + 'New Page in a Mission makes it in that Mission', sea && s.engine.where(sea).place.id === 'sea', sea && s.engine.where(sea))
      check(at + 'no page errors', !(await s.errors()).length, await s.errors())
      await s.close()
    }
    let s = await visit()
    await s.drag('Pricing', 'nav [data-rail-mission=sea] > [data-row]')
    check('the place a Page would land is the one marked', await s.page.locator('nav [data-drop]').count() === 1 && await s.page.locator('nav [data-drop]').getAttribute('data-rail-mission') === 'sea')
    await s.shoot('drag'); await s.page.mouse.up(); await s.says('Moved to Sea room')
    check('dropped on a Mission it belongs there, and the marks go', s.at('Pricing') === 'mission sea' && !await s.page.locator('[data-drop], [data-page-held]').count(), s.at('Pricing'))
    await s.page.locator('nav [data-filed="mission sea"]', { hasText: 'Pricing' }).click(); await s.page.locator('.pages [aria-label="Page title"]').waitFor(); await s.page.waitForTimeout(200)
    check('its row in the Mission opens it, and is marked', await s.page.locator('nav [data-filed="mission sea"][aria-current=page]').count() === 1 && await s.page.locator('nav [role=treeitem][aria-current=page]').count() === 1)
    await s.drag('Pricing', 'nav [data-ship-pages]'); await s.page.mouse.up(); await s.says('Moved to')
    check('dragged from there it goes back to the Ship', s.at('Pricing') === 'ship' && !await s.page.locator('nav [data-filed]').count(), s.at('Pricing'))
    await s.drag('Reading list', ['nav [data-rail-mission=far] > [data-row]'], 900)
    check('a folded Mission opens under a held Page', await s.page.locator('nav [data-rail-mission=far]').getAttribute('aria-expanded') === 'true')
    const inner = await s.page.locator('nav [data-slug=tiles]').boundingBox(); await s.page.mouse.move(inner.x + 60, inner.y + 10, { steps: 5 }); await s.page.waitForTimeout(100); await s.page.mouse.move(inner.x + 62, inner.y + 11); await s.page.waitForTimeout(80); await s.page.mouse.up(); await s.says('Moved to Store tiles')
    check('and takes it into a Voyage', s.at('Reading list') === 'voyage tiles', s.at('Reading list'))
    await s.drag('Interview notes', 'nav [data-place=home]'); await s.page.mouse.up(); await s.page.waitForTimeout(200)
    check('dropped where it can’t go, nothing changes', s.at('Interview notes') === 'ship' && !await s.page.locator('[data-drop], [data-page-held]').count())
    // Moved by First mate since the list was read.
    await s.all(); await s.menu('Interview notes'); s.engine.move(s.id['Interview notes'], { kind: 'move', place: { kind: 'voyage', id: 'flags' } })
    await s.pick('Archive'); await s.says('had just been moved to Signal flags')
    check('a move made meanwhile stands, and is said', s.at('Interview notes') === 'voyage flags', s.at('Interview notes'))
    await underPress(s); s.engine.native.arrangePage = async () => ({ state: 'unavailable' }); await s.menu('Interview notes'); await s.pick('Archive'); await s.says('isn’t answering')
    check('an Engine that isn’t there is said, with nothing to undo', await s.told.getByRole('button').count() === 0 && s.at('Interview notes') === 'voyage flags')
    await s.close()
    s = await visit({ places: false }); await s.all(); await s.menu('Pricing')
    check('an Engine without places offers no move or archive', !/Move|Archive/.test(await s.page.locator('[data-module-menu]').innerText()))
    await s.page.keyboard.press('Escape')
    check('no Archived list and nothing on the page to drag', await s.page.locator('[data-archived]').isHidden() && !await s.page.locator('main [draggable=true]').count())
    // A sidebar Page can still be dragged there, to pin it, but never filed.
    const asked = []; const was = s.engine.native.arrangePage; s.engine.native.arrangePage = async (...a) => { asked.push(a); return was?.(...a) }
    const from = await s.page.locator('nav [data-rail-page]').first().boundingBox(), to = await s.page.locator('nav [data-journey-row], nav [data-slug=flags]').first().boundingBox()
    await s.page.mouse.move(from.x + 40, from.y + 10); await s.page.mouse.down(); await s.page.mouse.move(from.x + 44, from.y + 16, { steps: 3 }); await s.page.mouse.move(to.x + 40, to.y + 10, { steps: 6 }); await s.page.waitForTimeout(150)
    const marked = await s.page.locator('nav [data-drop]').count(); await s.page.mouse.up(); await s.page.waitForTimeout(250); check('a Page dropped on a Voyage stays where it is', !marked && !asked.length && !await s.page.locator('nav [data-filed]').count(), [marked, asked])
    await s.page.locator('nav [data-journey-row], nav [data-slug=flags]').first().click(); await s.page.locator('.journey h1').waitFor(); await s.page.waitForTimeout(200)
    check('and no Pages on a Voyage', await s.own.isHidden())
    await s.close()
  } catch (error) { check('could not go on', false, error.message.split('\n').slice(0, 4).join(' ')) } finally { await browser.close(); dirs.forEach(d => fs.rmSync(d, { recursive: true })) }
  ended(ran, failed)
})()
