// Development only. Home as blocks, pressed in headless Chromium against a staged renderer. Pages come from the real
// host over a fake Engine; what this Mac keeps is a stand-in.
//
//   MARLOTTE_DIALOGUE_STAGE=<staged src> node workspace/tools/home-press.cjs [part] [render folder]
//
// Stage as crew-press.cjs says. Prints one line per check and exits 1 if any fails.
const fs = require('node:fs'), path = require('node:path'), os = require('node:os'), { chosen, ended } = require('./ending.cjs')
require('node:module').registerHooks({ resolve: (id, context, next) => next(context.parentURL?.endsWith('.ts') && id.startsWith('.') ? id + '.ts' : id, context) })
const { open, crewRole, pw, EXE } = require('./mission-press.cjs'), { pagesEngine } = require('../../desktop/tests/fakes/pages-engine.cjs')
const { pages: host } = require('../../desktop/pages-main.cjs'), { joinDraft } = require('../model/page-join.ts'), { blocked } = require('../model/preferences.ts')
const [only = '', shots] = process.argv.slice(2)
if (shots) fs.mkdirSync(shots, { recursive: true })
const usual = 'needs/missions/pages'
const parts = {
  async 'whole rows'({ visit, check, shoot }) {
    for (const width of [1440, 390]) {
      const s = await visit({ width, height: 1100 }), at = ' at ' + width, list = s.block('missions'), more = list.locator('[data-board-more]'), grip = list.locator('[data-board-handle]')
      const seen = () => list.evaluate(el => { const b = el.querySelector('[data-board-body]').getBoundingClientRect(), all = [...el.querySelectorAll('li')], on = x => getComputedStyle(x).visibility === 'visible', shown = all.filter(on)
        return { all: all.length, shown: shown.length, cut: [...shown, ...[...el.querySelectorAll('h3')].filter(on)].filter(x => x.getBoundingClientRect().bottom > b.bottom + 1).length } })
      const first = await seen(); check('all of it shows to begin with' + at, first.all === first.shown && first.all > 3 && !await more.count(), first)
      await grip.focus(); await s.page.keyboard.press('Alt+ArrowUp'); await s.rest(); const less = await seen(), told = await more.innerText()
      check('one row fewer ends at a whole row, and says how many more' + at, less.shown < first.shown && !less.cut && told === `${less.all - less.shown} more`, [less, told])
      check('the keyboard stays on it' + at, await grip.evaluate(el => el === document.activeElement)); await more.scrollIntoViewIfNeeded(); await shoot(s, 'rows-' + width)
      check('nothing past the end can be reached' + at, await list.evaluate(el => { const past = [...el.querySelectorAll('[data-past] button')]; return past.length > 0 && past.every(b => { b.focus(); return document.activeElement !== b }) }))
      await s.page.evaluate(() => { const p = window.__press; p.change({ ...p.journal, revision: 90 }) }); await s.page.waitForTimeout(400); const read = await seen(); check('it holds through a read' + at, read.shown === less.shown && !read.cut, read)
      const kept = await s.kept(), again = await visit({ width, height: 1100, blocks: kept }); check('and when it is opened again' + at, blocked(kept) && await again.block('missions').locator('[data-board-more]').innerText() === told); await again.close()
      check('and the last of them doesn’t fade' + at, await list.locator('[data-board-body]').evaluate(el => getComputedStyle(el).maskImage) === 'none')
      await s.page.evaluate(() => { document.querySelector('[data-home-brief] [data-board]').hidden = true }); await s.page.waitForTimeout(100); await s.page.evaluate(() => { document.querySelector('[data-home-brief] [data-board]').hidden = false }); await s.page.waitForTimeout(150)
      const back = await seen(); check('out of sight and back, it is as it was' + at, back.shown === less.shown && !back.cut && await more.innerText() === told, back)
      await grip.focus(); for (let i = 0; i < 9; i++) await s.page.keyboard.press('Alt+ArrowUp'); await s.rest(); const one = await seen(); check('one row is the least' + at, one.shown >= 1 && one.shown < less.shown && !one.cut, one)
      await more.click(); await s.rest(); const all = await seen(); check('pressing it shows them all' + at, all.shown === first.shown && !await more.count() && await grip.evaluate(el => el === document.activeElement), all)
      await s.page.keyboard.press('Meta+z'); await s.rest(); check('which can be undone' + at, (await seen()).shown === one.shown, await seen())
      if (width > 1000) {
        await more.click(); await s.rest(); await list.evaluate(el => el.scrollIntoView({ block: 'end' })); await s.page.waitForTimeout(150); const e = await list.locator('[data-board-edge]').boundingBox()
        await s.page.mouse.move(e.x + e.width / 2, e.y + 4); await s.page.mouse.down(); await s.page.mouse.move(e.x + e.width / 2, e.y - 60, { steps: 6 }); await s.page.waitForTimeout(60); const mid = await seen(); await s.page.mouse.up(); await s.rest()
        const end = await seen(); check('its edge goes by whole rows too', mid.shown < mid.all && !mid.cut && end.shown === mid.shown, [mid, end])
        const menu = name => s.page.locator('[data-module-menu]').getByRole('menuitem', { name, exact: true }).click()
        await grip.focus(); await s.page.keyboard.press('Enter'); await menu('Size'); await menu('All rows'); await s.rest(); check('and its menu brings them all back', (await seen()).shown === first.shown, await seen())
      }
      await s.close()
    }
  },
  // First mate's box is docked over the foot of Home. The page can always go far enough to clear it, and the keyboard
  // never lands on something under it, with the box as it is or tall with a long message.
  async 'the box and the end of the page'({ visit, check, shoot }) {
    for (const [width, height] of [[1440, 900], [1440, 600], [360, 420]]) for (const tall of [false, true]) {
      const s = await visit({ width, height }), at = ` at ${width} by ${height}` + (tall ? ', with a long message' : ''), field = s.page.locator('[data-home-ask] textarea')
      if (tall) { await field.fill('A line of it\n'.repeat(8)); await s.rest() }
      // How far each control in the page is under the box, or above the window, when the keyboard is on it.
      const on = () => s.page.evaluate(() => { const x = document.activeElement, main = document.querySelector('main'), box = document.querySelector('[data-home-ask] > :not([hidden])').getBoundingClientRect(), r = x.getBoundingClientRect(), here = x.closest('.home-brief') && !x.closest('[data-home-ask]')
        return { here: !!here, asks: !!x.closest('[data-home-ask]'), under: Math.round(r.bottom - box.top), over: Math.round(main.getBoundingClientRect().top - r.top), tall: r.height, what: (x.getAttribute('aria-label') || x.innerText || x.tagName).slice(0, 40), top: Math.round(main.scrollTop) } })
      const room = await s.page.evaluate(() => { const main = document.querySelector('main'), box = document.querySelector('[data-home-ask] > :not([hidden])').getBoundingClientRect(); return main.getBoundingClientRect().height - box.height })
      await s.page.evaluate(() => { document.querySelector('main').scrollTop = 0; const all = [...document.querySelectorAll('.home-brief :is(button, a, input, [tabindex="0"])')].filter(x => x.checkVisibility() && !x.closest('[data-home-ask]')); all[0].focus() })
      const met = [await on()]
      for (let i = 0; i < 80; i++) { await s.page.keyboard.press('Tab'); const x = await on(); if (!x.here) break; met.push(x) }
      const hidden = met.filter(x => x.under > 0 && x.tall < room)
      check('no control the keyboard reaches is under the box' + at, met.length > 5 && !hidden.length, hidden); await shoot(s, `foot-${width}-${height}${tall ? '-tall' : ''}`)
      const last = met.at(-1), into = await on(); check('from the last one it goes into the box, and the page stays' + at, into.asks && Math.abs(into.top - last.top) <= 1, [last, into])
      if (into.asks) { await field.focus(); await s.page.keyboard.type('Now'); const typed = await on(); check('and writing there moves nothing' + at, Math.abs(typed.top - last.top) <= 1, [last.top, typed.top]) }
      for (let i = 0; i < 80 && (await on()).what !== last.what; i++) await s.page.keyboard.press('Shift+Tab')
      const back = await on(); check('nor on the way back' + at, back.what === last.what && back.under <= 0, back)
      const end = await s.page.evaluate(() => { const main = document.querySelector('main'); main.scrollTop = main.scrollHeight; const rows = [...document.querySelectorAll('.home-brief [data-board-block], .home-brief [data-board-add]')].filter(x => x.checkVisibility()).map(x => x.getBoundingClientRect().bottom); return Math.round(Math.max(...rows) - document.querySelector('[data-home-ask] > :not([hidden])').getBoundingClientRect().top) })
      check('the end of the page scrolls clear of the box' + at, end <= 0, end)
      await s.close()
    }
  },
  // What the design review of 24 Dec asked for.
  async 'side by side, and what it says'({ visit, check, shoot }) {
    // Under 75em the page is one column, so 1240 is about the slimmest with two.
    for (const width of [1440, 1240, 1100]) {
      const s = await visit({ width, height: 2200 }), at = ' at ' + width, look = () => s.page.evaluate(() => { const li = [...document.querySelectorAll('.home-brief [data-home-work] li')].map(x => x.getBoundingClientRect()); return { boat: Math.round(Math.max(...li.map(b => b.width))), across: new Set(li.map(b => Math.round(b.left))).size, home: document.querySelector('.home-brief').offsetHeight } })
      const edge = await s.page.evaluate(() => { const p = document.querySelector('[data-home-portrait]').getBoundingClientRect(), h = document.querySelector('#home-work').getBoundingClientRect(); return [p.left + p.width * .164, h.left] })
      check('First mate stands on the edge the headings start at' + at, Math.abs(edge[0] - edge[1]) <= 1, edge)
      const was = await look(), m = await s.block('missions').boundingBox(); await s.drag('pages', m.x + m.width - 20, m.y + 60); await s.rest()
      check('nothing empty offers an edge' + at, await s.page.evaluate(() => [...document.querySelectorAll('.home-brief [data-board-split]')].every(x => !x.getClientRects().length || x.parentElement.querySelector('[data-board-block]:not([data-unseen])'))))
      const now = await look(); check('beside each other, two boats across, none larger, and Home no longer' + at, await s.order() === (width > 1200 ? 'needs/missions|pages' : 'needs,pages,missions') && now.across >= 2 && now.boat <= was.boat + 1 && now.home <= was.home, [await s.order(), was, now]); await shoot(s, 'side-' + width); await s.close()
    }
    {
      const s = await visit({ height: 900 }), scroller = () => s.page.evaluate(() => document.querySelector('[data-home-brief]').closest('main').scrollTop), shown = (sel, kind) => s.block(kind).locator(sel).evaluate(el => getComputedStyle(el, '::after').opacity === '1')
      await s.grip('missions').focus(); await s.page.keyboard.press('Alt+ArrowUp'); await s.rest(); const b = await s.block('missions').boundingBox(); await s.page.mouse.move(b.x + 200, Math.max(b.y + 80, 200)); await s.page.mouse.wheel(0, 3000); await s.page.waitForTimeout(400)
      check('one long scroll over a shortened list reaches the end', await s.page.evaluate(() => { const m = document.querySelector('[data-home-brief]').closest('main'); return m.scrollHeight - m.clientHeight - m.scrollTop < 2 }), await scroller()); await s.close()
      const t = await visit({ height: 1500 }), c = await t.block('missions').boundingBox(), edge = () => t.block('missions').locator('[data-board-edge]').evaluate(el => getComputedStyle(el, '::after').opacity)
      await t.page.mouse.move(c.x + 300, c.y + c.height / 2); await t.page.waitForTimeout(60); check('in the middle of a block, its handle alone', await t.lit('missions') && await edge() === '0', await edge())
      await t.page.mouse.move(c.x + 300, c.y + c.height - 20); await t.page.waitForTimeout(60); check('and near its foot, the edge too', await edge() === '1', await edge())
      const e = await t.block('missions').locator('[data-board-edge]').boundingBox(); await t.page.mouse.move(e.x + e.width / 2, e.y + 4); await t.page.mouse.down(); await t.page.mouse.move(e.x + e.width / 2, e.y - 100, { steps: 5 }); await t.page.mouse.up(); await t.rest()
      check('a new size offers Undo', (await t.toast().innerText()).includes('Sized “Missions”') && await t.toast().locator('button', { hasText: 'Undo' }).count() === 1, await t.toast().allInnerTexts())
      check('Needs you has no height to set', !await t.block('needs').locator('[data-board-edge]').count()); await t.grip('needs').focus(); await t.page.keyboard.press('Delete'); check('Delete on it says what its menu does', (await t.toast().innerText()).includes('Needs you stays while something needs you'), await t.toast().allInnerTexts())
      await t.close()
    }
    for (const width of [1440, 1100, 390]) {
      const s = await visit({ width, height: 900 }), hint = width > 768 ? 'Point at a block to move, size or hide it.' : 'Use the dots on a block to move, size or hide it.'
      await s.page.locator(s.board + '[data-board-add]').click(); check('Add a block says how to arrange Home at ' + width, await s.page.locator('[data-module-menu] button', { hasText: hint }).isDisabled()); await shoot(s, 'hint-' + width)
      check('and fits at ' + width, await s.page.locator('[data-module-menu]').evaluate(el => { const b = el.getBoundingClientRect(); return b.left >= 0 && b.right <= innerWidth && el.scrollWidth <= el.clientWidth })); await s.close()
    }
  },
  async 'by pointer'({ visit, check, shoot }) {
    const s = await visit({ height: 1500 })
    check('it starts as Home always was', await s.order() === usual, await s.order())
    await s.page.mouse.move(700, 20)
    check('at rest nothing but Add a block shows', !await s.lit('missions') && await s.page.locator(s.board + '[data-board-add]').isVisible())
    const m = await s.block('missions').boundingBox(); await s.page.mouse.move(m.x + 200, m.y + 60)
    check('pointing at a block shows its handle, level with its heading', await s.lit('missions') && await s.block('missions').evaluate(el => { const a = el.querySelector('[data-board-handle]').getBoundingClientRect(), b = el.querySelector('h2').getBoundingClientRect(); return Math.abs(a.top + a.bottom - b.top - b.bottom) < 6 }))
    await shoot(s, 'pointed')
    const to = await s.block('missions').boundingBox()
    await s.drag('pages', to.x + 200, to.y + 2, false); await shoot(s, 'dragging'); await s.page.mouse.up(); await s.rest()
    check('a drag puts Pages above the Missions', await s.order() === 'needs/pages/missions', await s.order())
    check('and says so, clear of the message box', await s.page.evaluate(() => { const t = document.querySelector('[data-board-toast]').getBoundingClientRect(), a = document.querySelector('[data-home-ask]').getBoundingClientRect(); return t.width > 40 && t.bottom <= a.top + 24 }))
    await shoot(s, 'moved')
    await s.page.keyboard.press('Meta+z'); await s.rest(); check('undo takes it back', await s.order() === usual, await s.order())
    await s.drag('pages', m.x + m.width - 20, (await s.block('missions').boundingBox()).y + 60); check('dropped at its right, it stands beside', await s.order() === 'needs/missions|pages', await s.order())
    const wide = () => s.block('missions').evaluate(el => el.offsetWidth), was = await wide(), split = await s.block('missions').locator('xpath=..').locator('[data-board-split]').boundingBox()
    const y = Math.max(split.y + 20, 150); await s.page.mouse.move(split.x + 4, y); await s.page.mouse.down(); await s.page.mouse.move(split.x + 200, y, { steps: 6 }); await s.page.mouse.up(); await s.rest()
    check('its edge makes it wider, as far as Pages can be narrower', await wide() > was + 60 && await s.block('pages').evaluate(el => el.offsetWidth) >= 200, [was, await wide()]); await shoot(s, 'beside')
    const edge = await s.block('missions').locator('[data-board-edge]'); await s.block('missions').evaluate(el => el.scrollIntoView({ block: 'end' })); await s.page.waitForTimeout(100)
    const e = await edge.boundingBox(), tall = () => s.block('missions').evaluate(el => el.offsetHeight), h = await tall()
    await s.page.mouse.move(e.x + e.width / 2, e.y + 4); await s.page.mouse.down(); await s.page.mouse.move(e.x + e.width / 2, e.y - 150, { steps: 6 }); await s.page.mouse.up(); await s.rest()
    check('and its lower edge shorter', await tall() < h - 80, [h, await tall()])
    check('what is kept is valid', blocked(await s.kept()), await s.kept())
    const again = await visit({ height: 1500, blocks: await s.kept() }); check('opened again it is as he left it', await again.order() === 'needs/missions|pages' && await again.block('missions').evaluate(el => el.offsetHeight) === await tall(), await again.order())
    await again.close(); await s.close()
  },
  async 'hiding'({ visit, check, shoot }) {
    const s = await visit()
    await s.choose('missions', 'Hide')
    check('Hide takes it away, and focus goes to one that is left', await s.order() === 'needs/pages' && await s.page.evaluate(() => !!document.activeElement?.closest('[data-board-block]')), await s.order())
    check('and offers Undo', /Hid “Missions/.test(await s.toast().innerText()), await s.toast().innerText())
    const next = await visit({ blocks: await s.kept() }); await next.page.locator(next.board + '[data-board-add]').click(); await shoot(next, 'add')
    const list = await next.page.locator('[data-module-menu] button').allInnerTexts()
    check('Add a block lists it, and only what Home can show', list.join() === 'Missions,One Page,Put Home back,Point at a block to move, size or hide it.', list)
    await next.page.getByRole('menuitem', { name: 'Missions', exact: true }).click(); await next.rest()
    check('it goes back where it was, after a restart too', await next.order() === usual, await next.order())
    await next.choose('needs', undefined); const words = await next.page.locator('[data-module-menu] button').allInnerTexts(); await shoot(next, 'menu')
    check('Needs you can’t be hidden', words.includes('Stays while something needs you') && !words.includes('Hide'), words)
    await next.page.keyboard.press('Escape'); await next.grip('needs').focus(); await next.page.keyboard.press('Delete'); await next.rest(); check('nor by a key', await next.order() === usual)
    await next.choose('pages', 'Hide'); await next.choose('missions', 'Hide'); await next.page.locator(next.board + '[data-board-add]').click(); await next.page.getByRole('menuitem', { name: 'Put Home back' }).click(); await next.rest()
    check('Put Home back brings all of it', await next.order() === usual, await next.order())
    await next.close(); await s.close()
  },
  async 'a full Home'({ visit, check, shoot }) {
    for (const [height, by] of [[1100, 'button'], [1100, 'keys'], [700, 'button'], [1100, 'right-click'], [844, 'narrow']]) {
      const s = await visit({ height, width: by === 'narrow' ? 390 : 1440 }), at = ` (${by}, ${height})`, add = s.page.locator(s.board + '[data-board-add]')
      if (by === 'right-click') { await s.page.locator('.home-brief [data-home-work] h2').click({ button: 'right' }); await s.page.locator('[data-module-menu] button', { hasText: 'Add a block' }).click() }
      else if (by === 'keys') { await add.focus(); await s.page.keyboard.press('Enter') } else await add.click()
      await s.page.locator('[data-module-menu] button', { hasText: /^\s*One Page$/ }).click(); await s.page.locator('[data-choose-part] [data-page]').first().click()
      await s.page.locator('[data-at="0"]').click(); await s.page.locator('[data-choose-part] [data-add]').click(); await s.page.waitForTimeout(700)
      const seen = await s.block('page').evaluate(el => { const b = el.getBoundingClientRect(), a = document.querySelector('[data-home-ask]').getBoundingClientRect(), m = document.querySelector('main').getBoundingClientRect(); return { top: b.top, bottom: b.bottom, low: a.top, high: m.top, on: el.contains(document.activeElement) } })
      check('an added block is in view, clear of the message box' + at, seen.top >= seen.high && seen.bottom <= seen.low + 1, seen)
      check('with the keyboard on it' + at, seen.on, seen)
      if (by !== 'narrow') check('where he was looking' + at, (await s.order()).split(/[/,]/).indexOf('page') < 3, await s.order())
      await shoot(s, 'added-' + by + '-' + height); await s.close()
    }
  },
  async 'by keyboard'({ visit, check }) {
    const s = await visit(), press = async (...keys) => { for (const k of keys) await s.page.keyboard.press(k) }
    await s.grip('pages').focus(); await press('Space', 'ArrowUp', 'Escape'); await s.rest(); check('Escape cancels', await s.order() === usual, await s.order())
    await s.grip('pages').focus(); await press('Enter'); await s.page.locator('[data-module-menu] button', { hasText: 'Move' }).press('Enter'); await s.page.locator('[data-module-menu]').getByRole('menuitem', { name: 'Up', exact: true }).press('Enter'); await s.rest()
    check('Move, Up passes the block above', await s.order() === 'needs/pages/missions' && await s.grip('pages').evaluate(el => el === document.activeElement), await s.order())
    await s.choose('needs', 'Move'); check('the first can’t go further up', await s.page.locator('[data-module-menu]').getByRole('menuitem', { name: 'Up', exact: true }).isDisabled()); await press('Escape')
    await s.choose('missions', 'Size'); await s.page.getByRole('menuitem', { name: 'Narrower' }).press('Enter'); await s.rest(); check('Size makes it narrower', await s.block('missions').evaluate(el => el.parentElement.offsetWidth < el.closest('[data-board-row]').offsetWidth - 40))
    await s.close()
  },
  async 'what he had chosen'({ visit, check }) {
    const old = home => JSON.stringify({ ship: { home } })
    for (const [name, home, want] of [
      ['order', { order: ['pages', 'needs', 'missions'], parts: {} }, 'pages/needs/missions'],
      ['a hidden part', { parts: { missions: { hide: true } } }, 'needs/pages'],
      ['both, with sizes', { order: ['pages', 'needs', 'missions'], parts: { missions: { hide: true }, pages: { size: 120, space: 'roomy' }, needs: { hide: true } } }, 'pages/needs'],
      ['only sizes', { parts: { pages: { size: 120 } } }, usual]]) {
      const s = await visit({ sections: old(home) }); check(`${name} holds from the Customize before`, await s.order() === want, await s.order())
      check('and nothing is written until he changes something', await s.kept() === undefined, await s.kept())
      if (name === 'both, with sizes') {
        await s.page.locator(s.board + '[data-board-add]').click(); await s.page.getByRole('menuitem', { name: 'Missions', exact: true }).click(); await s.rest(); check('one hidden then comes back in its place', await s.order() === 'pages/needs/missions', await s.order())
        await s.page.locator(s.board + '[data-board-add]').click(); await s.page.getByRole('menuitem', { name: 'Put Home back' }).click(); await s.rest()
        const t = await visit({ sections: old(home), blocks: await s.kept() }); check('Put Home back is for good', await t.order() === usual, await t.order()); await t.close()
      }
      await s.close()
    }
    const other = await visit({ sections: JSON.stringify({ other: { home: { parts: { pages: { hide: true } } } } }) }); check('another Ship’s is not this one’s', await other.order() === usual, await other.order()); await other.close()
  },
  async 'what he is writing'({ visit, check }) {
    const s = await visit(), box = s.page.locator('[data-home-ask] [data-own-field], [data-home-ask] textarea, [data-home-ask] [contenteditable]').first()
    await box.click(); await s.page.keyboard.type('Half a thought'); const text = () => box.evaluate(el => el.value ?? el.textContent)
    await s.choose('pages', 'Move'); await s.page.locator('[data-module-menu]').getByRole('menuitem', { name: 'Up', exact: true }).click(); await s.rest(); await s.choose('missions', 'Size'); await s.page.locator('[data-module-menu]').getByRole('menuitem', { name: 'Fewer rows' }).click(); await s.rest()
    check('a move and a resize keep his words', (await text()).includes('Half a thought'), await text())
    await box.click(); await s.page.evaluate(() => { const j = structuredClone(window.__press.journal); j.voyage.title += ' again'; window.__press.change(j) }); await s.rest()
    check('and a redraw leaves the caret there', await box.evaluate(el => el === document.activeElement || el.contains(document.activeElement)))
    const order = await s.order(); check('and Home as he arranged it', order !== usual, order)
    const page = s.page.locator('[data-home-pages] button[data-page]').first(), id = await page.getAttribute('data-page'); await page.focus()
    await s.choose('needs', undefined); await s.page.keyboard.press('Escape'); await page.focus()
    await s.page.evaluate(() => { const j = structuredClone(window.__press.journal); j.voyage.title += ' more'; window.__press.change(j) }); await s.rest()
    check('focus on a Page’s row stays through a redraw', await s.page.evaluate(() => document.activeElement?.dataset.page) === id)
    await s.close()
  },
  async 'when it can’t be kept'({ visit, check }) {
    const s = await visit(); await s.page.evaluate(() => { window.__press.unkept = true }); await s.choose('pages', 'Hide'); await s.rest()
    check('it says so, and keeps what he did on screen', /couldn’t be saved on this Mac/.test(await s.toast().innerText()) && await s.order() === 'needs/missions', [await s.toast().innerText(), await s.order()])
    check('and the window says it is unsaved', await s.page.evaluate(() => window.unkept()) + '' === 'Home')
    await s.page.evaluate(() => { window.__press.unkept = false }); await s.toast().getByRole('button', { name: 'Try again' }).click(); await s.rest(); check('Try again keeps it', !await s.toast().count() && blocked(await s.kept()) && !await s.page.evaluate(() => window.unkept()))
    const quit = () => s.page.evaluate(async () => { const said = [await window.prepareClose(), String(window.unkept())].join(); window.__press.menu('resume'); return said }); await s.page.evaluate(() => { window.__press.unkept = true }); await s.choose('missions', 'Hide'); await s.rest(); const first = await quit(); await s.page.evaluate(() => { window.__press.unkept = false }); const second = await quit()
    check('a quit asks, and once it can be kept the next one keeps it and closes', first === 'false,Home' && second === 'true,false', [first, second]); await s.close()
  },
  async 'a file that can’t be read'({ visit, check, shoot }) {
    const s = await visit({ unread: true }), home = s.page.getByText('Marlotte couldn’t read how you arranged Home, so it is as it was made.'), rail = s.page.getByText('Marlotte couldn’t read how you arranged the sidebar, so it is as it was made.')
    check('Home and the sidebar each say so in a line', await home.isVisible() && await rail.isVisible() && await s.order() === usual, await s.order()); await shoot(s, 'unread')
    await s.choose('pages', 'Hide'); check('Home’s goes once it is arranged again, and the sidebar’s stays', !await home.isVisible() && await rail.isVisible())
    await s.page.locator('nav [data-rail-grip]:visible').first().focus(); await s.page.keyboard.press('Delete'); await s.rest(); check('and then the sidebar’s', !await rail.count()); await s.close()
  },
  async 'a narrow window'({ visit, check, shoot }) {
    const s = await visit({ width: 390, height: 844 })
    check('handles are always there', await s.lit('needs') && await s.lit('missions')); await shoot(s, 'narrow')
    const touch = await s.page.evaluate(() => [...document.querySelectorAll('.home-brief [data-board-block]:not([data-unseen])')].flatMap(b => { const h = b.querySelector('[data-board-handle]').getBoundingClientRect(); return [...(h.width >= 44 && h.height >= 44 ? [] : [[b.dataset.kind, h.width, h.height]]), ...[...b.querySelectorAll('button:not([data-board-handle])')].map(x => [x.innerText, x.getBoundingClientRect()]).filter(([, r]) => r.width && r.right > h.left + 1 && r.bottom > h.top + 1 && r.top < h.bottom - 1).map(([t, r]) => [t, r.right - h.left, r.bottom - h.top, h.bottom - r.top])] }))
    check('clear of what is on the heading’s line, and big enough', !touch.length, touch)
    await s.choose('pages', 'Move'); await s.page.locator('[data-module-menu]').getByRole('menuitem', { name: 'Up', exact: true }).click(); await s.rest(); check('Move works from the menu', await s.order() === 'needs,pages,missions', await s.order())
    check('no wider than the window', await s.page.evaluate(() => document.documentElement.scrollWidth) === 390)
    await s.close()
  },
  async 'beside a Voyage'({ visit, check }) {
    const s = await visit({ layouts: async what => what === 'list' ? { state: 'ok', layouts: [] } : { state: 'unavailable' } })
    await s.choose('pages', 'Hide'); await s.page.locator('#home-continue').first().click(); await s.page.waitForSelector('[data-journal] [data-board]'); await s.rest()
    check('Undo on a Voyage leaves Home alone', !await s.toast().count(), await s.toast().count()); await s.page.keyboard.press('Meta+z'); await s.rest()
    await s.page.locator('[data-place=home]').first().click(); await s.rest(); check('and Home is as he left it', await s.order() === 'needs/missions', await s.order())
    await s.page.keyboard.press('Meta+z'); await s.rest(); check('where Undo is its own', await s.order() === usual, await s.order())
    await s.close()
  },
}
;(async () => {
  const browser = await pw.chromium.launch({ executablePath: EXE, headless: true }), dirs = []
  let failed = 0, ran = 0
  for (const theme of ['midnight', 'fieldnotes']) for (const [name, part] of chosen(Object.entries(parts), only)) {
    const lines = [], check = (what, ok, seen) => { ran++; if (!ok) failed++; lines.push((ok ? 'PASS ' : 'FAIL ') + what + (ok ? '' : ' | ' + JSON.stringify(seen))) }
    const visit = async ({ width = 1440, height = 900, sections, blocks, layouts, unread } = {}) => {
      const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'home-press-'))), engine = pagesEngine(), sender = {}
      dirs.push(dir)
      for (const title of ['Offline charts', 'Tide tables', 'Harbor notes']) engine.write(title, 'First line', 'Second line')
      const h = host({ native: engine.native, ship: 'demo', hostDir: dir, submit: write => write(), check() {}, stopped: () => false, join: joinDraft })
      const names = { list: h.list, latest: h.latest, read: h.page, draft: h.draft, keep: h.keep, discard: h.discard, 'use-saved': h.useSaved, save: h.save, link: () => true }
      const { page, context } = await open(browser, { width, height, theme, sections, blocks, layouts, unread, own: true, crew: { state: 'ready', roles: [{ ...crewRole('first-mate', 'First mate'), own: true, status: 'idle' }] }, pages: (n, ...a) => names[n](sender, ...a.map(x => x ?? undefined)) })
      const board = '.home-brief ', s = { page, board, block: kind => page.locator(`${board}[data-board-block][data-kind=${kind}]`), grip: kind => s.block(kind).locator('[data-board-handle]'),
        order: () => page.evaluate(() => [...document.querySelectorAll('.home-brief [data-board-row]')].map(r => [...r.children].map(c => [...c.querySelectorAll('[data-board-block]:not([data-unseen])')].map(b => b.dataset.kind).join()).filter(Boolean).join('|')).filter(Boolean).join('/')),
        kept: () => page.evaluate(() => window.__press.kept), rest: () => page.waitForTimeout(350), toast: () => page.locator('[data-board-toast]'),
        lit: kind => s.grip(kind).evaluate(el => getComputedStyle(el).opacity === '1'),
        choose: async (kind, name) => { await s.grip(kind).focus(); await page.keyboard.press('Enter'); await page.locator('[data-module-menu]').waitFor(); if (name) { await page.locator('[data-module-menu]').getByRole('menuitem', { name, exact: true }).click(); await s.rest() } },
        drag: async (kind, x, y, up = true) => { await s.block(kind).hover({ position: { x: 40, y: 40 } }); const g = await s.grip(kind).boundingBox(), from = [g.x + g.width / 2, g.y + g.height / 2]; await page.mouse.move(...from); await page.mouse.down(); await page.mouse.move(from[0] + 3, from[1] + 6); await page.mouse.move(x, y, { steps: 6 }); await page.waitForTimeout(80); if (up) { await page.mouse.up(); await s.rest() } },
        close: async () => { const errors = await page.evaluate(() => window.__press.errors); check('no errors in the window', !errors.length, errors); await context.close() } }
      await s.block('pages').waitFor({ state: 'attached' }).catch(() => {}); await page.waitForTimeout(400)
      return s
    }
    const shoot = async (s, what) => { if (shots) await s.page.waitForTimeout(350), await s.page.screenshot({ path: path.join(shots, `${theme}-${what}.png`) }) }
    await part({ visit, check, shoot }).catch(e => check('it went to its end', false, String(e).slice(0, 500)))
    console.log(`${name}, ${theme}\n  ${lines.join('\n  ')}`)
  }
  await browser.close(); for (const d of dirs) fs.rmSync(d, { recursive: true, force: true })
  ended(ran, failed)
})().catch(e => { console.error(e); process.exit(1) })
