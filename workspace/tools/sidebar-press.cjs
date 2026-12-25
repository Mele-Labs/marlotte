// Development only. The sidebar arranged where it stands, pressed in headless Chromium against a staged renderer.
// Pages come from the real host over a fake Engine; what this Mac keeps is a stand-in.
//
//   MARLOTTE_DIALOGUE_STAGE=<staged src> node workspace/tools/sidebar-press.cjs [part] [render folder]
//
// Stage as crew-press.cjs says. Prints one line per check and exits 1 if any fails.
const fs = require('node:fs'), path = require('node:path'), os = require('node:os'), { chosen, ended } = require('./ending.cjs')
require('node:module').registerHooks({ resolve: (id, context, next) => next(context.parentURL?.endsWith('.ts') && id.startsWith('.') ? id + '.ts' : id, context) })
const { open, showing, v, crewRole, pw, EXE } = require('./mission-press.cjs'), { pagesEngine } = require('../../desktop/tests/fakes/pages-engine.cjs')
const { pages: host } = require('../../desktop/pages-main.cjs'), { joinDraft } = require('../model/page-join.ts'), { railed } = require('../model/preferences.ts')
const [only = '', shots] = process.argv.slice(2)
if (shots) fs.mkdirSync(shots, { recursive: true })
const arranged = more => JSON.stringify({ ship: { order: ['pinned', 'missions', 'voyages', 'other', 'crew', 'pages'], hidden: [], counts: {}, pins: [], ...more } })
const usual = 'missions,voyages,other,crew,pages'
const parts = {
  async 'at rest'({ visit, check, shoot }) {
    const s = await visit()
    check('its sections stand as they always did', await s.order() === usual, await s.order()); check('nothing to arrange shows', !await s.lit('voyages'))
    await s.head('voyages').hover(); check('pointing at a heading shows its handle, and only that one', await s.lit('voyages') && !await s.lit('pages')); await shoot(s, 'handle')
    const a = await s.grip('voyages').boundingBox(), b = await s.head('voyages').locator('span').first().boundingBox(), nav = await s.page.locator('nav').boundingBox(), plus = await s.head('voyages').locator('[data-rail-add]').boundingBox()
    check('20 wide, left of the words, inside the sidebar', Math.round(a.width) === 20 && a.x + a.width <= b.x + 1 && a.x >= nav.x, [a, b]); check('and + is where it was', plus.x > b.x + b.width && plus.x + plus.width > nav.x + nav.width - 30, plus)
    await s.page.locator('nav [data-rail-page]').first().hover(); check('pointing at a row shows its section’s handle', await s.lit('pages') && !await s.lit('voyages'))
    await s.head('voyages').locator('[data-rail-add]').focus(); const stops = await s.page.evaluate(() => [...document.querySelectorAll('nav [data-rail-grip]')].filter(x => x.tabIndex === 0).length); check('one handle is in the tab order', stops === 1, stops)
    await s.close()
  },
  async 'by pointer'({ visit, check, shoot }) {
    const s = await visit(), box = await s.head('missions').boundingBox()
    await s.drag('pages', box.y - 4, false); check('a line shows where it goes', await s.page.locator('nav [data-rail-line]').isVisible()); await shoot(s, 'moving'); await s.page.mouse.up(); await s.rest()
    check('it goes there', await s.order() === 'pages,missions,voyages,other,crew', await s.order()); check('and is said, with a way back', (await s.toast().innerText()).includes('Moved “Pages”')); await shoot(s, 'moved')
    check('nothing is left of the drag', !await s.page.locator('nav [data-rail-lift], nav [data-held]').count() && !await s.page.locator('nav [data-rail-line]').isVisible())
    check('what is kept is whole', railed(await s.kept()) && JSON.parse(await s.kept()).ship.order[1] === 'pages', await s.kept())
    const again = await visit({ side: await s.kept() }); check('opened again it is as he left it', await again.order() === await s.order(), await again.order()); await again.close()
    await s.page.keyboard.press('Meta+z'); await s.rest(); check('⌘Z puts it back', await s.order() === usual, await s.order()); await s.page.keyboard.press('Meta+Shift+z'); await s.rest(); check('and does it again', (await s.order()).startsWith('pages'))
    await s.drag('crew', 5, false); await s.page.keyboard.press('Escape'); await s.page.mouse.up(); await s.rest(); check('Escape leaves it', await s.order() === 'pages,missions,voyages,other,crew', await s.order())
    await s.grip('voyages').click(); check('a press that doesn’t move opens its menu', await s.menu().count() === 1); await shoot(s, 'menu')
    await s.close()
  },
  async 'by keyboard'({ visit, check }) {
    const s = await visit(); await s.grip('missions').focus(); await s.page.keyboard.press('ArrowDown'); check('arrows go between the handles', await s.on() === 'voyages', await s.on())
    await s.page.keyboard.press('Space'); await s.page.keyboard.press('ArrowDown'); await s.page.keyboard.press('ArrowDown'); check('picked up, a line shows', await s.page.locator('nav [data-rail-line]').isVisible()); check('its place is said', (await s.said()) === '4 of 5', await s.said())
    await s.page.keyboard.press('Space'); await s.rest(); check('and it goes there, with the keyboard on it', await s.order() === 'missions,other,crew,voyages,pages' && await s.on() === 'voyages', [await s.order(), await s.on()])
    await s.page.keyboard.press('Space'); await s.page.keyboard.press('ArrowUp'); await s.page.keyboard.press('Escape'); await s.rest(); check('Escape leaves it', await s.order() === 'missions,other,crew,voyages,pages')
    await s.page.keyboard.press('Alt+ArrowUp'); await s.rest(); check('Option-Up shows one row fewer', await s.rows('voyages') === 1, await s.rows('voyages')); await s.page.keyboard.press('Alt+ArrowUp'); check('one is the least', await s.said() === 'One is the least', await s.said())
    await s.page.keyboard.press('Alt+ArrowDown'); await s.rest(); check('Option-Down one more', await s.rows('voyages') === 2)
    await s.page.keyboard.press('Delete'); await s.rest(); check('Delete hides it, and the keyboard isn’t left nowhere', !(await s.order()).includes('voyages') && await s.on() === 'missions', [await s.order(), await s.on()])
    await s.page.keyboard.press('Meta+z'); await s.rest(); check('and it comes back', (await s.order()).includes('voyages'))
    await s.page.locator('nav [data-place=home]').focus(); for (let i = 0; i < 3; i++) await s.page.keyboard.press('ArrowDown'); check('the rows are still one list for the arrows', await s.page.evaluate(() => document.activeElement.matches('nav [role=treeitem]')))
    await s.close()
  },
  async 'how many show'({ visit, check, shoot }) {
    const s = await visit({ pages: 12 }); check('Pages starts with eight', await s.rows('pages') === 8, await s.rows('pages'))
    await s.choose('pages', 'How many show', '3'); check('three is three, and All Pages is still there', await s.rows('pages') === 3 && await s.page.locator('nav [data-ship-pages]').isVisible(), await s.rows('pages')); await s.choose('pages', 'How many show', 'All'); check('all is all', await s.rows('pages') === 12, await s.rows('pages'))
    await s.choose('voyages', 'How many show'); await shoot(s, 'how-many'); await s.page.keyboard.press('Escape')
    const t = await visit({ side: s.side({ counts: { voyages: 1 } }) }); const more = t.page.locator('nav [data-rail-more]:visible')
    check('the rest are a press away', await t.rows('voyages') === 1 && await more.innerText() === 'Show 1 more', [await t.rows('voyages'), await more.allInnerTexts()]); await shoot(t, 'more')
    await more.click(); await t.rest(); check('which shows them', await t.rows('voyages') === 2 && await more.innerText() === 'Show fewer'); await more.focus(); await t.page.keyboard.press('Enter'); await t.rest(); check('and by keyboard puts them away', await t.rows('voyages') === 1)
    await t.page.locator('nav [data-rail-past] button[data-voyage-row]').first().evaluate(x => { window.__slug = x.dataset.slug }); await more.click(); const slug = await t.page.evaluate(() => window.__slug); await t.page.locator(`nav [data-slug="${slug}"]`).click(); await t.page.waitForTimeout(500); await t.page.locator('nav [data-rail-more]:visible').click().catch(() => {}); await t.rest()
    check('what is open always shows', await t.page.locator('nav [data-journey-row]').isVisible()); await t.close()
    const u = await visit({ pages: 12 }), size = () => u.page.locator('nav [data-rail-size][data-rail-on] > span'); await u.head('pages').hover(); const at = await size().boundingBox(), row = (await u.page.locator('nav [data-rail-page]').first().boundingBox()).height + 1
    await u.page.mouse.move(at.x + at.width / 2, at.y + 5); await u.page.mouse.down(); await u.page.mouse.move(at.x + at.width / 2, at.y + 5 - row * 3, { steps: 8 }); await u.rest(); check('the lower edge takes whole rows', await u.rows('pages') === 5, await u.rows('pages')); await shoot(u, 'edge'); await u.page.mouse.up(); await u.rest()
    check('and keeps it, with a way back', JSON.parse(await u.kept()).ship.counts.pages === 5 && (await u.toast().innerText()).includes('Sized “Pages”')); await u.page.keyboard.press('Meta+z'); await u.rest(); check('undone', await u.rows('pages') === 8, await u.rows('pages'))
    await u.close(); await s.close()
  },
  async 'before it is read'({ visit, check }) {
    const kept = arranged({ hidden: ['pages'] }), s = await visit({ side: kept, late: true })
    await s.grip('voyages').focus(); await s.page.keyboard.press('Delete'); await s.rest(); check('a key pressed before his arrangement is read saves nothing over it', await s.kept() === undefined, await s.kept())
    await s.page.evaluate(() => window.__press.arrive()); await s.rest(); check('and his arrangement is there once it is', await s.order() === 'missions,voyages,other,crew', await s.order())
    await s.grip('voyages').focus(); await s.page.keyboard.press('Delete'); await s.rest(); check('where the key then works, and keeps what was hidden before', JSON.parse(await s.kept()).ship.hidden.join() === 'pages,voyages', await s.kept()); await s.close()
  },
  async 'hidden'({ visit, check, shoot }) {
    const s = await visit(); await s.choose('pages', 'Hide'); check('it goes', await s.order() === 'missions,voyages,other,crew', await s.order()); check('and says so', (await s.toast().innerText()).includes('Hid “Pages”'))
    await s.choose('missions', 'Hide'); await shoot(s, 'waits'); check('a Mission that needs him still shows, alone', (await s.order()).includes('missions') && await s.rows('missions') === 1, [await s.order(), await s.rows('missions')])
    check('and he is told which stays, and why', /Hid “Missions”\. .+ stays while it needs you\./.test(await s.toast().innerText()) && !(await s.toast().innerText()).includes('What needs you'), await s.toast().innerText())
    await s.grip('crew').click(); check('any heading’s menu brings one back', await s.menu().getByRole('menuitem', { name: 'Show Pages' }).count() === 1 && await s.menu().getByRole('menuitem', { name: 'Show Missions' }).count() === 1); await shoot(s, 'back')
    await s.menu().getByRole('menuitem', { name: 'Show Pages' }).click(); await s.rest(); check('where it was', (await s.order()).endsWith('crew,pages'), await s.order())
    await s.choose('crew', 'Put the sidebar back'); check('and all of it goes back', await s.order() === usual && await s.rows('missions') === 2, await s.order())
    await s.head('crew').click({ button: 'right' }); check('a right-click names hiding', await s.menu().getByRole('menuitem', { name: /^Move, size or hide “/ }).count() === 1, await s.menu().innerText()); await s.page.keyboard.press('Escape')
    for (const width of [1440, 390]) {
      const h = await visit({ width }); if (width < 768) { await h.page.locator('[data-rail-toggle]').click(); await h.rest() } await h.head('crew').click({ button: 'right' }); await h.menu().getByRole('menuitem', { name: 'Customize sidebar' }).click(); await h.rest(); const hint = h.menu().locator('button[data-wrap]:disabled'), paint = () => hint.evaluate(el => getComputedStyle(el).backgroundColor), rest = await hint.count() && await paint()
      if (await hint.count()) { const b = await hint.boundingBox(); await h.page.mouse.move(b.x + 20, b.y + 10); await h.rest(); check('the hint doesn’t light up under the pointer at ' + width, await paint() === rest && /, 0\)$/.test(rest), [rest, await paint()]) }
      await h.close()
    }
    const t = await visit({ side: s.side({ hidden: ['voyages', 'other', 'crew', 'pages', 'missions'] }) }); check('Home and Search are always there', await t.page.locator('nav [data-place=home]').isVisible()); await t.close()
    await s.close()
  },
  async 'pinned'({ visit, check, shoot }) {
    const s = await visit(); const page = s.page.locator('nav [data-rail-page]:not([data-pin])').first(); await page.click({ button: 'right' }); await shoot(s, 'pin-page'); await s.menu().getByRole('menuitem', { name: 'Pin to sidebar' }).click(); await s.rest()
    check('a Page is pinned from its menu', await s.pins() === 'Harbor notes' && await s.order() === 'pinned,' + usual, [await s.pins(), await s.order()]); check('and keeps its own place', await page.isVisible())
    await s.page.locator('nav button[data-voyage-row]:visible').first().click({ button: 'right' }); await shoot(s, 'pin-voyage'); await s.page.locator('[data-module-menu]').getByRole('menuitem', { name: 'Pin to sidebar' }).click(); await s.rest(); const two = await s.pins(); check('a Voyage from its own', two.split('|').length === 2, two); await shoot(s, 'pinned')
    await s.page.locator('nav [data-pin] [data-voyage-row]').click(); await s.page.waitForTimeout(600); check('it opens the Voyage, and one row lights up, in its usual place', await s.page.locator('nav [data-here]').count() === 0 && await s.page.locator('nav [aria-current]:visible').count() === 1 && await s.page.locator('.journey[data-journal]').isVisible())
    await s.page.locator('nav [data-pin^=page]').click(); await s.page.waitForTimeout(600); check('and the Page', await s.page.locator('main > .pages').isVisible() && await s.page.locator('nav [data-here]').count() === 0 && await s.page.locator('nav [data-rail-page][aria-current]:visible').count() === 1)
    await s.choose('pages', 'Hide'); check('with its section hidden, the pin lights up instead', await s.page.locator('nav [data-pin^=page][data-here]').count() === 1); await s.page.keyboard.press('Meta+z'); await s.rest()
    await s.page.locator('nav [data-pin^=page]').focus(); await s.page.keyboard.press('Alt+ArrowDown'); await s.rest(); check('Option-Down moves it, and stays on it', await s.pins() === two.split('|').reverse().join('|') && await s.page.evaluate(() => document.activeElement.dataset.pin?.startsWith('page:')), await s.pins())
    const again = await visit({ side: await s.kept() }); check('kept on this Mac', railed(await s.kept()) && (await again.pins()).split('|').length >= 1, await again.pins()); await again.close()
    await s.page.locator('nav [data-pin^=page]').click({ button: 'right' }); await s.menu().getByRole('menuitem', { name: 'Unpin' }).click(); await s.rest(); check('Unpin takes it away', (await s.pins()).split('|').length === 1 && await page.isVisible(), await s.pins()); await s.page.keyboard.press('Meta+z'); await s.rest(); check('and ⌘Z brings it back', (await s.pins()).split('|').length === 2, await s.pins())
    await s.close()
  },
  async 'dragged to Pinned'({ visit, check, shoot }) {
    const s = await visit()
    const carry = async (from, to, y = .5, up = true) => { const a = await from.boundingBox(); await s.page.mouse.move(a.x + 60, a.y + a.height / 2); await s.page.mouse.down(); await s.page.mouse.move(a.x + 66, a.y + a.height / 2 + 6, { steps: 3 }); await s.page.waitForTimeout(250); const b = await to.boundingBox(); await s.page.mouse.move(b.x + 70, b.y + b.height * y, { steps: 6 }); await s.page.waitForTimeout(150); if (up) { await s.page.mouse.up(); await s.rest() } }
    await carry(s.page.locator('nav [data-rail-page]').nth(1), s.page.locator('nav [data-rail-none]', { hasText: 'Drop here to pin' }), .5, false); await shoot(s, 'drop'); await s.page.mouse.up(); await s.rest(); check('a Page dropped on Pinned is pinned', await s.pins() === 'Tide tables', await s.pins())
    check('and isn’t filed anywhere else', await s.page.locator('nav [data-filed]').count() === 0 && !await s.page.locator('[data-page-told]').isVisible())
    await carry(s.page.locator('nav button[data-voyage-row]:visible').first(), s.page.locator('nav [data-pin]').first(), .1); check('a Voyage goes where the line was', (await s.pins()).split('|').length === 2 && (await s.pins()).endsWith('Tide tables'), await s.pins())
    await carry(s.page.locator('nav [data-rail-mission] > [data-row]').first(), s.page.locator('nav [data-pin]').last(), .9); check('and a Mission', (await s.pins()).split('|').length === 3, await s.pins())
    const was = await s.pins(); await carry(s.page.locator('nav [data-pin]').last(), s.page.locator('nav [data-pin]').first(), .1); check('pins move among themselves', await s.pins() !== was && (await s.pins()).split('|')[0] === was.split('|')[2], [was, await s.pins()]); await shoot(s, 'three')
    await carry(s.page.locator('nav [data-rail-page]:not([data-pin])').first(), s.page.locator('nav [data-rail-mission] > [data-row]').first()); check('a Page can still be filed in a Mission', await s.page.locator('nav [data-filed^=mission]').count() === 1 && (await s.pins()).split('|').length === 3)
    await s.close()
  },
  async 'narrow'({ visit, check, shoot }) {
    const s = await visit({ width: 390, height: 844 }); await s.page.locator('[data-rail-toggle]').click(); await s.rest(); await shoot(s, 'narrow')
    const sizes = await s.page.evaluate(() => [...document.querySelectorAll('nav [data-rail-grip]')].filter(x => x.checkVisibility()).map(x => { const r = x.getBoundingClientRect(), add = x.parentElement.querySelector('[data-rail-add]')?.getBoundingClientRect(); return { w: r.width, h: r.height, before: !add?.width || r.right <= add.left + 1 } }))
    check('the handles are there, 44 wide, just before +', sizes.length >= 4 && sizes.every(x => x.w >= 44 && x.h >= 44 && x.before), sizes)
    await s.grip('pages').click(); await s.menu().getByRole('menuitem', { name: 'Move', exact: true }).click(); await s.menu().getByRole('menuitem', { name: 'Up', exact: true }).click(); await s.rest(); check('and the menu moves it', (await s.order()).endsWith('pages,crew'), await s.order())
    check('no wider than the window', await s.page.evaluate(() => document.documentElement.scrollWidth) === 390)
    await s.close()
  },
  async 'beside the page'({ visit, check }) {
    const s = await visit(); await s.page.locator('.home-brief [data-kind=pages] [data-board-handle]').focus(); await s.page.keyboard.press('Delete'); await s.rest(); await s.choose('pages', 'Hide')
    check('one note at a time says what was done', await s.toast().count() === 1); const home = () => s.page.locator('.home-brief [data-kind=pages]').isVisible()
    await s.page.keyboard.press('Meta+z'); await s.rest(); check('⌘Z takes back the sidebar’s, which was last', (await s.order()).endsWith('pages') && !await home(), await s.order()); await s.page.locator('.home-brief [data-kind=missions] [data-board-handle]').focus(); await s.page.keyboard.press('Meta+z'); await s.rest(); check('and then Home’s', await home())
    await s.page.locator('nav [data-rail-label]:visible').first().click({ button: 'right' }); check('a right-click on a heading says what can be done', await s.page.locator('[data-module-menu]').getByRole('menuitem', { name: 'Customize sidebar' }).count() === 1); await s.page.keyboard.press('Escape')
    await s.page.locator('nav [data-ship-find]').click(); await s.page.keyboard.type('customize sidebar'); await s.rest(); await s.page.keyboard.press('Enter'); await s.rest(); check('and Search has it', await s.menu().getByRole('menuitem', { name: 'Put the sidebar back' }).count() === 1)
    await s.close()
  },
  async 'what stays in sight'({ visit, check, shoot }) {
    const list = [['one', 'First of the list'], ['two', 'Second of the list'], ['paper', 'Paper to look at', { finished: [{ n: 2, title: 'Choose the paper', by: 'engineer' }] }], ['busy', 'Crew are here', { inHand: [{ role: 'engineer' }] }], ['asked', 'A question waits', { waiting: 1, oldest: { question: 'Which size?' } }], ['last', 'Last of the list', { unread: 'failed' }]]
    const journal = showing([v('here', 'Example Voyage', 'mission:example-alpha', { started: true }), ...list.map(([slug, title, more]) => v(slug, title, 'ship', { started: true, ...more }))], 'here')
    const names = s => s.page.evaluate(() => [...document.querySelectorAll('nav [data-voyage-row]')].filter(x => x.checkVisibility()).map(x => x.dataset.slug).join())
    const s = await visit({ journal, crew: [crewRole('engineer', 'Engineer', 'working', { running: true, busy: true, on: { voyage: 'busy' } })], side: arranged({ counts: { voyages: 1 } }) }), more = s.page.locator('nav [data-rail-more]:visible')
    check('shortened to one: finished work, crew at work and a question stay in sight', await names(s) === 'one,paper,busy,asked', await names(s)); check('and the rest are counted', await more.innerText() === 'Show 2 more', await more.allInnerTexts()); await shoot(s, 'stays')
    await s.page.locator('[data-needs-all]').click(); await s.rest()
    check('finished work says it waits on him, there and on Home', (await s.page.locator('nav [data-slug=paper]').innerText()).includes('Waiting on you') && await s.page.locator('[data-home-needs]').getByText('Review step 2, Choose the paper').isVisible())
    check('what couldn’t be checked is said under Needs you', await s.page.locator('[data-home-needs] > [data-home-unread]').innerText() === 'Marlotte couldn’t check “Last of the list” for finished work.' && await s.page.locator('[data-home-unread]').count() === 1)
    check('no amber diamond stands beside a count of what is verified', await s.page.evaluate(() => [...document.querySelectorAll('nav :is([data-diamond], [data-lamp=wait])')].every(x => !/verified/.test(x.closest('[data-row], button, li').innerText))))
    await s.choose('voyages', 'Hide'); check('hidden, what needs him still shows', await names(s) === 'paper,asked' && (await s.order()).includes('voyages'), await names(s)); await shoot(s, 'stays-hidden')
    await s.close()
  },
  async 'one order for every Undo'({ visit, check }) {
    const s = await visit(), at = async () => [await s.order(), await s.page.evaluate(() => [...document.querySelectorAll('.home-brief [data-board-block]')].filter(b => b.checkVisibility()).map(b => b.dataset.kind).join())].join(' / ')
    const press = async key => { await s.page.keyboard.press(key); await s.rest(); return at() }, steps = [await at()]
    await s.choose('pages', 'Hide'); steps.push(await at())
    await s.page.locator('.home-brief [data-kind=missions] [data-board-handle]').focus(); await s.page.keyboard.press('Delete'); await s.rest(); steps.push(await at())
    await s.choose('crew', 'Hide'); steps.push(await at()); check('three changes, in both places', new Set(steps).size === 4, steps)
    const back = [await press('Meta+z'), await press('Meta+z'), await press('Meta+z')]; check('⌘Z takes them back last first, wherever each was', back.join('|') === [steps[2], steps[1], steps[0]].join('|'), [steps, back])
    const again = [await press('Shift+Meta+z'), await press('Shift+Meta+z'), await press('Shift+Meta+z')]; check('⇧⌘Z does them again in the order they were made', again.join('|') === steps.slice(1).join('|'), [steps, again])
    await press('Meta+z'); await press('Meta+z'); await s.choose('voyages', 'Hide'); const now = await at(); check('after a new change there is nothing to do again, in either', await press('Shift+Meta+z') === now, now); await s.close()
  },
  async 'pinning from a button'({ visit, check, shoot }) {
    for (const width of [1440, 390]) {
      const s = await visit({ width }), on = width + ': ', pins = () => s.page.evaluate(() => [...document.querySelectorAll('nav [data-pin]')].map(x => x.dataset.pin).join())
      if (width < 768) { await s.page.locator('[data-rail-toggle]').click(); await s.rest() }
      for (const [kind, key, host] of [['Voyage', 'voyage:ship-one', 'li:not([data-pin]):has(> [data-slug=ship-one])'], ['Mission', 'mission:example-alpha', '[data-rail-mission=example-alpha]']]) {
        const door = s.page.locator(`nav ${host} > [data-rail-do]`), lit = () => door.evaluate(x => getComputedStyle(x).opacity === '1')
        if (width > 768) { check(on + `a ${kind}’s button is quiet until he points`, !await lit()); await door.locator('xpath=..').hover({ position: { x: 40, y: 12 } }); await s.rest() }
        const b = await door.boundingBox(); check(on + `a ${kind} has a button he can see`, await lit() && (width > 768 || b.width >= 44 && b.height >= 44), b)
        await door.click(); await s.page.locator('[data-module-menu] button', { hasText: 'Pin to sidebar' }).click(); await s.rest(); check(on + 'which pins it', (await pins()).includes(key), await pins())
      }
      await shoot(s, 'pinned-' + width)
      const pinned = s.page.locator('nav [data-pin="voyage:ship-one"]'); if (width > 768) await pinned.hover()
      await pinned.locator('[data-rail-do]').click(); await s.page.locator('[data-module-menu] button', { hasText: 'Unpin' }).click(); await s.rest(); check(on + 'and the pin’s own takes it away', await pins() === 'mission:example-alpha', await pins()); await s.close()
    }
    const k = await visit(); await k.page.locator('nav [data-slug=ship-one]').focus(); await k.page.keyboard.press('Tab'); check('Tab goes from a row to its button', await k.page.evaluate(() => document.activeElement.matches('[data-rail-do]') && document.activeElement.parentElement.querySelector('[data-slug]').dataset.slug === 'ship-one'))
    await k.page.keyboard.press('ArrowLeft'); check('Left goes back to the row', await k.page.evaluate(() => document.activeElement.dataset.slug === 'ship-one')); await k.page.keyboard.press('Tab'); await k.page.keyboard.press('Enter'); await k.rest()
    check('Return opens the menu with its first item chosen, and not the Voyage', await k.menu().count() === 1 && await k.page.evaluate(() => !!document.activeElement.closest('[data-module-menu]')) && await k.page.locator('.journey:visible').count() === 0)
    await k.page.keyboard.press('Escape'); check('Escape goes back to the button', await k.page.evaluate(() => document.activeElement.matches('[data-rail-do]'))); await k.close()
  },
  async 'one Escape at 390'({ visit, check }) {
    const s = await visit({ width: 390 }), open = () => s.page.locator('.development[data-rail-open]').count(), only = async (what, rail) => { check(what + ' opens its menu', await s.menu().count() === 1); await s.page.keyboard.press('Escape'); await s.rest(); check(what + ': one Escape closes the menu and nothing else', await s.menu().count() === 0 && await open() === rail, [await s.menu().count(), await open()]) }
    await s.page.locator('.home-brief [data-kind=missions] [data-board-handle]').click(); await only('a block on Home', 0)
    await s.page.locator('[data-rail-toggle]').click(); await s.rest()
    await s.page.locator('nav [data-slug=ship-one]').first().click({ button: 'right' }); await only('a Voyage in the sidebar', 1)
    await s.grip('voyages').click(); await only('a heading', 1)
    await s.page.locator('nav [data-rail-do]:visible').first().click(); await only('a row’s button', 1)
    await s.page.keyboard.press('Escape'); await s.rest(); check('and the next closes the sidebar', await open() === 0)
    await s.close()
  },
  async 'nothing left to point at'({ visit, check, shoot }) {
    for (const width of [1440, 390]) {
      const s = await visit({ width, side: arranged({ hidden: ['missions', 'other', 'crew', 'pages'] }), journal: showing([v('here', 'Example Voyage', 'ship', { started: true })], 'here', { decisions: [], steps: [] }) }), row = s.page.locator('nav [data-rail-all]')
      if (width < 768) { await s.page.locator('[data-rail-toggle]').click(); await s.rest() }
      check(width + ': it isn’t there while a heading is', await row.isHidden()); await s.grip('voyages').focus(); await s.page.keyboard.press('Delete'); await s.rest()
      check(width + ': with every section hidden, one row says how to bring them back, and has the keyboard', await s.order() === '' && await row.isVisible() && await row.evaluate(x => x === document.activeElement), await s.order()); await shoot(s, 'none-' + width)
      await s.page.keyboard.press('Enter'); await s.page.locator('[data-module-menu] button', { hasText: 'Show Voyages' }).click(); await s.rest(); check(width + ': and it does', await s.order() === 'voyages' && await row.isHidden(), await s.order()); await s.close()
    }
  },
  async 'not kept'({ visit, check }) {
    const s = await visit(); await s.page.evaluate(() => { window.__press.unkept = true }); await s.choose('pages', 'Hide'); check('it says it couldn’t be kept', (await s.toast().allInnerTexts()).join().includes('couldn’t be kept')); check('and a quit would name the sidebar', String(await s.page.evaluate(() => window.unkept())) === 'the sidebar'); await s.page.evaluate(() => { window.__press.unkept = false }); await s.toast().getByRole('button', { name: 'Try again' }).click(); await s.rest(); check('and Try again keeps it', JSON.parse(await s.kept()).ship.hidden.join() === 'pages'); const quit = () => s.page.evaluate(async () => { const said = [await window.prepareClose(), String(window.unkept())].join(); window.__press.menu('resume'); return said }); await s.page.evaluate(() => { window.__press.unkept = true }); await s.choose('missions', 'Hide'); await s.rest(); const first = await quit(); await s.page.evaluate(() => { window.__press.unkept = false }); const second = await quit(); check('a quit asks about it, and once it can be kept the next one keeps it and closes', first === 'false,the sidebar' && second === 'true,false' && JSON.parse(await s.kept()).ship.hidden.length === 2, [first, second, await s.kept()])
    const other = await visit({ side: JSON.stringify({ other: { order: ['pinned', 'pages', 'missions', 'voyages', 'other', 'crew'], hidden: [], counts: {}, pins: [] } }) }); check('another Ship’s is not this one’s', await other.order() === usual, await other.order()); await other.close()
    await s.close()
  },
}
;(async () => {
  const browser = await pw.chromium.launch({ executablePath: EXE, headless: true }), dirs = []
  let failed = 0, ran = 0
  for (const theme of ['midnight', 'fieldnotes']) for (const [name, part] of chosen(Object.entries(parts), only)) {
    const lines = [], check = (what, ok, seen) => { ran++; if (!ok) failed++; lines.push((ok ? 'PASS ' : 'FAIL ') + what + (ok ? '' : ' | ' + JSON.stringify(seen))) }
    const visit = async ({ width = 1440, height = 1000, side, late, journal, crew, pages = 3 } = {}) => {
      const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'sidebar-press-'))), engine = pagesEngine('demo', 9, true), sender = {}
      dirs.push(dir)
      for (let i = pages; i > 3; i--) engine.write('Chart ' + i, 'First line')
      for (const title of ['Offline charts', 'Tide tables', 'Harbor notes']) engine.write(title, 'First line', 'Second line')
      const h = host({ native: engine.native, ship: 'demo', hostDir: dir, submit: write => write(), check() {}, stopped: () => false, join: joinDraft })
      const names = { list: h.list, latest: h.latest, read: h.page, draft: h.draft, keep: h.keep, discard: h.discard, 'use-saved': h.useSaved, save: h.save, arrange: h.arrange, link: () => true }
      const { page, context } = await open(browser, { width, height, theme, side, late, ...(journal && { journal }), own: true, crew: { state: 'ready', roles: [{ ...crewRole('first-mate', 'First mate'), own: true, status: 'idle' }, ...(crew ?? [])] }, pages: (n, ...a) => names[n](sender, ...a.map(x => x ?? undefined)) })
      const s = { page, head: id => page.locator('nav [data-rail-label]', { has: page.locator('#rail-' + id) }), grip: id => s.head(id).locator('[data-rail-grip]'),
        order: () => page.evaluate(() => [...document.querySelectorAll('nav [data-rail-label]')].filter(x => x.checkVisibility() && !x.matches('[data-rail-lift]')).map(x => x.firstElementChild.id.slice(5)).join()),
        rows: id => page.evaluate(id => { let n = 0; for (let x = document.getElementById('rail-' + id).parentElement.nextElementSibling; x && !x.matches('[data-rail-label]'); x = x.nextElementSibling) if (x.checkVisibility() && !x.matches('[data-ship-pages], [data-rail-more], [data-rail-size], [data-rail-line]')) n++; return n }, id),
        pins: () => page.evaluate(() => [...document.querySelectorAll('nav [data-pin]')].map(x => (x.querySelector('[data-title]') ?? [...x.querySelectorAll('span')].find(y => !y.matches('[data-diamond], [data-glyph-slot]')))?.textContent).join('|')),
        on: () => page.evaluate(() => document.activeElement.closest('[data-rail-label]')?.firstElementChild.id.slice(5)), said: () => page.locator('nav > [role=status]').textContent(),
        kept: () => page.evaluate(() => window.__press.side), rest: () => page.waitForTimeout(350), toast: () => page.locator('[data-board-toast]'), menu: () => page.locator('[data-module-menu]'), lit: id => s.grip(id).evaluate(el => getComputedStyle(el).opacity === '1'),
        side: arranged,
        choose: async (id, ...names) => { await s.grip(id).focus(); await page.keyboard.press('Enter'); for (const name of names) { await s.menu().locator('button', { hasText: new RegExp('^\\s*' + name + '\\s*$') }).click(); await page.waitForTimeout(100) } await s.rest() },
        drag: async (id, y, up = true) => { await s.head(id).hover(); const g = await s.grip(id).boundingBox(); await page.mouse.move(g.x + 10, g.y + 12); await page.mouse.down(); await page.mouse.move(g.x + 12, g.y + 18, { steps: 3 }); await page.mouse.move(g.x + 12, y, { steps: 10 }); await page.waitForTimeout(150); if (up) { await page.mouse.up(); await s.rest() } },
        close: async () => { const errors = await page.evaluate(() => window.__press.errors); check('no errors in the window', !errors.length, errors); await context.close() } }
      await page.locator('nav [data-rail-page]').first().waitFor({ state: 'attached' }).catch(() => {}); await page.waitForTimeout(400)
      return s
    }
    const shoot = async (s, what) => { if (shots) await s.page.waitForTimeout(350), await s.page.screenshot({ path: path.join(shots, `${theme}-side-${what}.png`) }) }
    await part({ visit, check, shoot }).catch(e => check('it went to its end', false, String(e).slice(0, 500)))
    console.log(`${name}, ${theme}\n  ${lines.join('\n  ')}`)
  }
  await browser.close(); for (const d of dirs) fs.rmSync(d, { recursive: true, force: true })
  ended(ran, failed)
})().catch(e => { console.error(e); process.exit(1) })
