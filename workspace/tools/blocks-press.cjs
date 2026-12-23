// Development only. The Voyage's overview as blocks, pressed in headless Chromium against a staged
// renderer. Pages come from the real host over a fake Engine; the arrangements' Engine is a stand-in.
//
//   MARLOTTE_DIALOGUE_STAGE=<staged src> node workspace/tools/blocks-press.cjs [part]
//
// Stage as crew-press.cjs says. The parts need nothing of each other, so they run side by side.
// Prints one line per check and exits 1 if any fails. A name runs only the parts that hold it.
const fs = require('node:fs'), path = require('node:path'), os = require('node:os')
require('node:module').registerHooks({ resolve: (id, context, next) => next(context.parentURL?.endsWith('.ts') && id.startsWith('.') ? id + '.ts' : id, context) })
const { open, v, crewRole, pw, EXE } = require('./mission-press.cjs'), { pagesEngine } = require('../../desktop/tests/fakes/pages-engine.cjs')
const { pages: host } = require('../../desktop/pages-main.cjs'), { joinDraft } = require('../model/page-join.ts')
const at = '2026-12-23T17:20:00Z', by = { level: 'recorded', by: 'first-mate', agent: true, at }, harbor = v('harbor', 'Harbor charts', 'ship', { started: true })
const journal = { state: 'ready', read: at, voyages: [harbor, v('tides', 'Tide alerts', 'ship', { started: true })], voyage: { slug: 'harbor', title: harbor.title, status: 'open', recorded: at, goal: 'Charts work with no signal.' }, revision: 4, omitted: 0, partial: false, sitting: {},
  steps: [{ id: 's1', title: 'Keep the tiles', status: 'running', ...by }, { id: 's2', title: 'Say how old a chart is', status: 'queued', ...by }],
  decisions: [{ ...by, entry: 've_7', seq: 7, question: 'Download on its own?', options: ['Yes', 'No'], recommendation: 'Yes', waiting: 'owner' }],
  decided: [{ ...by, by: 'owner', agent: false, entry: 've_2', seq: 2, question: 'How long are tiles kept?', resolution: 'Thirty days.' }] }
const crew = { state: 'ready', roles: [{ ...crewRole('first-mate', 'First mate'), own: true, status: 'idle' }] }
// The Engine's side of `layouts.*`: one number per Voyage, and a stale one is refused.
function keeping(saved = []) {
  const e = { saved, sets: [], off: false }
  e.host = async (what, x) => {
    if (what === 'set') e.sets.push(x)
    if (e.off) return { state: 'unavailable' }
    if (what === 'list') return { state: 'ok', layouts: saved.filter(s => !s.voyage || s.voyage === x) }
    const had = saved.findIndex(s => s.voyage === x.voyage), base = saved[had]?.number ?? 0
    if (base !== x.base) return { state: 'conflict', saved: saved[had] }
    const next = { voyage: x.voyage, number: base + 1, layout: x.layout }
    saved.splice(had < 0 ? saved.length : had, 1, next)
    return { state: 'saved', saved: next }
  }
  return e
}
const B = (id, kind, column, order, width, height = 0, shows = {}) => ({ id, kind, shows, column, order, width, height })

const lay = blocks => ({ v: 1, blocks })
const parts = {
  async 'no Engine for it'({ visit, check }) {
    const s = await visit({ engine: null })
    check('without an Engine that keeps arrangements, nothing offers to arrange', await s.page.locator('[data-board-handle] >> visible=true').count() === 0 && !await s.page.locator('[data-board-add]').isVisible())
    await s.close()
  },
  async 'by pointer'({ visit, check }) {
    const s = await visit(), usual = await s.order(), add = s.page.locator('[data-board-add]')
    check('it starts as the design', usual.startsWith('needs-you,plan') && usual.endsWith('|crew'), usual)
    await s.page.mouse.move(2, 790)
    check('Add a block shows with nothing under the pointer, clear of the goal', await add.evaluate(el => { const a = el.getBoundingClientRect(), g = document.querySelector('.voyage-goal'), r = document.createRange(); r.selectNodeContents(g); const b = r.getBoundingClientRect(); return getComputedStyle(el.parentElement).opacity === '1' && a.width > 0 && (b.right <= a.left || b.bottom <= a.top) }))
    const c = await s.block('crew').boundingBox(), to = [c.x + 60, c.y + c.height - 4]
    await s.drag('plan', ...to, false)
    check('a drag shows the block itself and one line', await s.page.locator('[data-board-lift]').count() === 1 && await s.page.locator('[data-board-line]').isVisible())
    await s.page.keyboard.press('Escape'); await s.page.mouse.up(); await s.rest()
    check('Escape puts it back and saves nothing', await s.order() === usual && !s.engine.sets.length && !await s.page.locator('[data-board-lift]').count(), [await s.order(), s.engine.sets.length])
    await s.drag('plan', ...to)
    check('it lands where the line was', (await s.order()).endsWith('|crew,plan'), await s.order())
    check('one drag is one save', s.engine.sets.length === 1, s.engine.sets.length)
    check('the handle keeps the keyboard', await s.grip('plan').evaluate(el => el === document.activeElement))
    check('what was done is said in the bar, over nothing', await s.clear(), await s.toast().boundingBox())
    await s.page.keyboard.press('Meta+z'); await s.rest()
    check('undo takes it back, and the Engine holds the default', await s.order() === usual && s.engine.saved.at(-1).layout === null, [await s.order(), s.engine.saved])
    await s.page.keyboard.press('Meta+Shift+z'); await s.rest(); check('and does it again', (await s.order()).endsWith('|crew,plan'))
    await s.drag('plan', c.x - 300, c.y + 20); await s.page.mouse.move(700, 700); await s.page.waitForTimeout(5600)
    check('and the line leaves by itself', !await s.toast().count())
    await s.close()
  },
  async 'by keyboard'({ visit, check }) {
    const s = await visit(), usual = await s.order(), press = async (...keys) => { for (const k of keys) await s.page.keyboard.press(k) }
    await s.grip('plan').focus(); await press('Space', 'ArrowRight', 'ArrowDown')
    const heard = await s.said(); await press('Enter'); await s.rest()
    check('the keyboard moves it and says where', /column, position|row of its own/.test(heard) && await s.order() !== usual, [heard, await s.order()])
    await press('Meta+z'); await s.rest()
    await s.grip('plan').focus(); await press('Space', 'ArrowRight', 'Escape'); await s.rest()
    check('and Escape cancels', await s.order() === usual, await s.order())
    const height = () => s.block('plan').locator('[data-board-body]').evaluate(el => el.style.height)
    await s.grip('plan').focus(); await press(...Array(4).fill('Alt+ArrowDown')); await s.rest()
    const grown = await height(); await press('Meta+z'); await s.rest(); check('a run of size keys is one undo', grown && !await height(), grown)
    await s.grip('needs-you').focus(); await press('Delete'); await s.rest(); await press('Enter'); await s.page.locator('[data-module-menu]').waitFor()
    check('Needs you can’t be removed, by key or by menu', await s.order() === usual && !await s.page.locator('[data-module-menu] button', { hasText: 'Remove' }).count(), await s.order())
    await press('Escape'); await s.grip('plan').focus(); await press('Delete'); await s.rest()
    check('any other block can, and focus goes to one that is left', !(await s.order()).includes('plan') && await s.page.evaluate(() => !!document.activeElement?.closest('[data-board-block]')), await s.order())
    await s.toast().locator('button', { hasText: 'Undo' }).click(); await s.rest(); check('and Undo brings it back', await s.order() === usual, await s.order())
    await s.close()
  },
  async 'a Page'({ visit, check }) {
    const s = await visit(), text = () => s.block('page').innerText()
    await s.add('Part of a Page'); await s.page.locator('[data-choose-part] [data-page]', { hasText: 'Offline' }).click()
    await s.page.locator('[data-at="0"]').click(); await s.page.locator('[data-at="1"]').click(); await s.page.locator('[data-choose-part] [data-add]').click(); await s.rest()
    check('a Page’s block shows the part he chose', /First line\s+Second line/.test(await text()) && !(await text()).includes('Third'), await text())
    const kept = JSON.stringify(s.engine.saved); check('only the paragraphs’ ids are kept, never their words', kept.includes(s.page1) && !kept.includes('First line'))
    await s.block('page').locator('[data-paragraph]').nth(1).click()
    const caret = await s.page.waitForFunction(() => { const n = getSelection()?.anchorNode; return (n?.nodeType === 3 ? n.parentElement : n)?.closest('[data-words]')?.textContent }, null, { timeout: 3000 }).then(h => h.jsonValue(), () => '')
    check('pressing a paragraph opens the Page at it', caret === 'Second line', caret)
    await s.page.keyboard.press('End'); await s.page.keyboard.type(' changed'); await s.page.keyboard.press('Meta+s'); await s.page.waitForTimeout(1500)
    await s.page.locator('#rail [data-row]', { hasText: 'Harbor charts' }).first().click(); await s.page.waitForSelector('[data-board] >> visible=true'); await s.page.waitForTimeout(400)
    check('and what he changes there shows in the block', (await text()).includes('Second line changed'), await text())
    await s.close()
  },
  async 'the conversation'({ visit, check }) {
    const s = await visit(), usual = await s.order()
    await s.add('First mate conversation'); await s.page.waitForTimeout(500)
    check('there is one conversation in the window', await s.page.locator('[data-own-box]').count() === 1)
    const box = s.page.locator('[data-kind=conversation] textarea'); await box.fill('Half a thought'); await box.evaluate(el => { el.dataset.mark = '1'; el.setSelectionRange(4, 4) })
    const held = () => s.page.evaluate(() => { const a = document.activeElement; return a?.dataset.mark === '1' && a.value === 'Half a thought' && a.selectionStart === 4 })
    await s.page.evaluate(() => { const p = window.__press; p.change({ ...p.journal, revision: 99 }) }); await s.page.waitForTimeout(300)
    check('a redraw leaves the words, the caret and the box itself', await held())
    await s.page.evaluate(() => window.__press.setCrew({ state: 'unreachable', roles: [] })); await s.page.waitForTimeout(300); check('and so does losing the Engine', await held())
    await s.page.evaluate(() => window.__press.setCrew({ state: 'none', roles: [] })); await s.page.waitForTimeout(300); check('without First mate it says so', (await s.block('conversation').innerText()).includes('isn’t running in this Ship yet'))
    await s.page.evaluate(c => window.__press.setCrew(c), crew); await s.page.waitForTimeout(400); check('and the same words are there when they are back', await box.inputValue() === 'Half a thought')
    await s.add('Return to the default'); await s.rest(); check('the default comes back in one step', await s.order() === usual, await s.order())
    await s.close()
  },
  async 'the conversation can’t be shown'({ visit, check }) {
    for (const [state, words] of [['loading', 'Looking for First mate'], ['unreachable', 'The Engine isn’t answering']]) {
      const s = await visit({ crew: { state, roles: [] }, engine: keeping([{ voyage: 'harbor', number: 1, layout: lay([B('n', 'needs-you', 0, 0, 7), B('c', 'conversation', 1, 0, 5, 440)]) }]) })
      check(`a conversation says when it is ${state}`, (await s.block('conversation').innerText()).includes(words), await s.block('conversation').innerText()); await s.close()
    }
  },
  async 'two windows'({ visit, check }) {
    const s = await visit()
    s.engine.saved.push({ voyage: 'harbor', number: 4, layout: lay([B('a', 'plan', 0, 0, 12), B('b', 'needs-you', 0, 1, 12)]) })
    await s.grip('plan').focus(); await s.page.keyboard.press('Delete'); await s.page.waitForTimeout(350)
    check('a stale change is said, and stays on screen', (await s.toast().innerText()).includes('somewhere else') && !(await s.order()).includes('plan') && s.engine.saved[0].number === 4)
    await s.toast().locator('button', { hasText: 'Use theirs' }).click(); await s.rest(); check('theirs can be taken', await s.order() === 'plan,needs-you', await s.order())
    check('and the keyboard isn’t left nowhere', await s.page.evaluate(() => document.activeElement !== document.body)); await s.page.keyboard.press('Meta+z'); await s.rest()
    check('and undone', !(await s.order()).includes('plan'), await s.order())
    s.engine.off = true; await s.grip('needs-you').focus(); await s.page.keyboard.press('Alt+ArrowDown'); await s.page.waitForTimeout(300)
    check('an Engine that isn’t answering is said', (await s.toast().innerText()).includes('isn’t saved'))
    s.engine.off = false; await s.toast().locator('button', { hasText: 'Try again' }).click(); await s.page.waitForTimeout(300)
    check('and trying again saves it', !await s.toast().count() && s.engine.saved[0].layout.blocks.some(b => b.height), s.engine.saved)
    await s.close()
  },
  async 'the Ship’s default'({ visit, check }) {
    const s = await visit(), ship = () => s.engine.saved.find(x => !x.voyage), usual = await s.order(), go = async name => { await s.page.locator('nav button, nav a', { hasText: name }).first().click(); await s.page.waitForTimeout(700) }
    await s.grip('plan').focus(); await s.page.keyboard.press('Delete'); await s.rest(); const his = await s.order()
    await s.add('Make this the Ship’s default'); await s.page.waitForTimeout(300)
    check('his arrangement becomes the Ship’s, and is said', !ship().layout.blocks.some(b => b.kind === 'plan') && (await s.toast().innerText()).includes('now start like this'), ship())
    await go('Tide alerts'); check('a Voyage he hasn’t arranged shows it', await s.order() === his, await s.order())
    await s.add('Use Marlotte’s arrangement'); await s.rest(); check('and Marlotte’s own is still there to use', (await s.order()).includes('plan') && s.engine.saved.find(x => x.voyage === 'tides').layout, await s.order())
    await go('Harbor charts'); check('one he arranged keeps its own', await s.order() === his, await s.order())
    ship().number = 9; ship().layout = lay([B('q', 'needs-you', 0, 0, 12), B('r', 'decided', 0, 1, 12)])
    await s.grip('needs-you').focus(); await s.page.keyboard.press('Alt+ArrowDown'); await s.rest(); await s.add('Make this the Ship’s default'); await s.page.waitForTimeout(300)
    check('a default changed elsewhere is never written over silently', (await s.toast().innerText()).includes('somewhere else') && ship().number === 9, [await s.toast().innerText(), ship()])
    await s.toast().locator('button', { hasText: 'Use mine' }).click(); await s.page.waitForTimeout(300); check('his goes over it when he says so', ship().number === 10 && !ship().layout.blocks.some(b => b.id === 'r'), ship())
    await s.toast().locator('button', { hasText: 'Undo' }).click(); await s.page.waitForTimeout(300); check('and Undo is there', ship().number === 11, ship())
    s.engine.off = true; await s.grip('needs-you').focus(); await s.add('Make this the Ship’s default').catch(() => {}); await s.page.waitForTimeout(300)
    check('one that can’t be saved is said', (await s.toast().innerText()).includes('The Ship’s default isn’t saved'), await s.toast().innerText())
    s.engine.off = false; await s.toast().locator('button', { hasText: 'Try again' }).click(); await s.page.waitForTimeout(300); check('and trying again saves it', ship().number === 12, ship())
    await s.close()
  },
  async 'what a block says with nothing to show'({ visit, check }) {
    const s = await visit({ journal: { ...journal, decided: [], decisions: [], handoff: undefined }, engine: keeping([{ number: 1, layout: lay([B('z', 'tides', 0, 0, 12), B('g', 'page', 0, 1, 12, 0, { page: 'pg_01J00000000000000000000000', paragraphs: ['para_01J00000000000000000000000'] })]) }]) })
    const words = await s.page.locator('[data-board]').innerText()
    check('the Ship’s arrangement is used, with Needs you put back', (await s.order()).startsWith('needs-you') && (await s.order()).includes('tides'), await s.order())
    check('a kind this version lacks and a Page that is gone say so', words.includes('can’t show this block') && words.includes('This Page is gone.'), words)
    check('and Needs you, with nothing waiting', words.includes('Nothing needs you in this Voyage.'), words)
    await s.add('Decided'); await s.rest(); await s.add('Crew update'); await s.rest()
    const now = await s.page.locator('[data-board]').innerText()
    check('a block he adds shows even with nothing in it', now.includes('Nothing decided yet.') && now.includes('No update from the crew yet.'), now)
    await s.page.evaluate(d => { const p = window.__press; p.change({ ...p.journal, revision: 50, decided: d }) }, journal.decided); await s.page.waitForTimeout(400)
    const later = await s.block('decided').innerText(); check('and fills when there is something', later.includes('Thirty days.') && !later.includes('Nothing decided'), later)
    await s.close()
  },
  async 'a hidden block, asked for'({ visit, check }) {
    const s = await visit({ journal: { ...journal, decided: [] } })
    check('the design’s own empty blocks take no room', !(await s.order()).includes('decided'), await s.order())
    await s.add('Decided'); await s.rest(); check('one of them can be asked for, and there is one', await s.block('decided').count() === 1 && (await s.order()).includes('decided'), await s.order())
    await s.close()
  },
  async 'a Page’s troubles'({ visit, check }) {
    const shows = p => keeping([{ voyage: 'harbor', number: 1, layout: lay([B('n', 'needs-you', 0, 0, 7), B('g', 'page', 1, 0, 5, 0, p)]) }])
    for (const [name, trouble, words] of [['is loading', { state: 'slow' }, 'Reading this Page'], ['isn’t his to open', { state: 'refused', code: 'forbidden' }, 'You can’t open this Page.'], ['can’t be reached', { state: 'unavailable' }, 'The Engine isn’t answering']]) {
      let now = trouble
      const s = await visit({ engine: 'later', read: async real => now?.state === 'slow' ? new Promise(() => {}) : now ?? real(), shows })
      const said = await s.block('page').innerText(); check(`a Page that ${name} says so, under its own name`, said.includes(words) && said.includes('Offline'), said)
      if (trouble.state === 'unavailable') { now = undefined; await s.block('page').getByRole('button', { name: 'Try again' }).click(); await s.rest(); check('and Try again reads it, all of it', (await s.block('page').innerText()).includes('Third line'), await s.block('page').innerText()) }
      await s.close()
    }
    const s = await visit({ engine: 'later', words: ['', ''], shows }); check('an empty Page says so', (await s.block('page').innerText()).includes('Nothing is written here yet.'), await s.block('page').innerText()); await s.close()
  },
  async 'a narrower window'({ visit, check }) {
    for (const [width, height] of [[1100, 800], [390, 844]]) {
      const s = await visit({ width, height }), at = ' at ' + width, usual = await s.order(), over = () => s.page.evaluate(() => document.documentElement.scrollWidth)
      check('one column in the design’s order' + at, usual.startsWith('needs-you,crew,plan') && !usual.includes('|') && await over() === width, usual)
      check('no width to change' + at, await s.page.locator('[data-board-split] >> visible=true').count() === 0)
      const g = await s.grip('plan').boundingBox(); check('the handle is in the window' + at, g.x >= 0 && g.x + g.width <= width, g)
      const c = await s.block('needs-you').boundingBox(); await s.drag('plan', g.x + 5, c.y + 30); check('a drag reorders' + at, (await s.order()).startsWith('plan,needs-you,crew'), await s.order())
      check('what was done covers nothing' + at, await s.clear(), await s.toast().boundingBox())
      await s.grip('plan').focus(); for (const k of ['Space', 'ArrowDown', 'ArrowRight', 'Space']) await s.page.keyboard.press(k); await s.rest(); check('so do the keys' + at, (await s.order()).startsWith('needs-you,plan,crew'), await s.order())
      await s.grip('crew').focus(); await s.page.keyboard.press('Delete'); await s.rest(); check('a block can go' + at, !(await s.order()).includes('crew'), await s.order())
      await s.add('First mate conversation'); await s.page.waitForTimeout(500); check('and one can come, at the end' + at, (await s.order()).endsWith('conversation') && await over() === width, await s.order())
      const order = await s.order(); await s.page.setViewportSize({ width: 1440, height: 800 }); await s.rest()
      check('the wide page still has its two columns' + at, (await s.order()).includes('|') || (await s.order()).startsWith('needs-you,plan'), await s.order())
      await s.page.setViewportSize({ width, height }); await s.rest(); check('and his order is there on the way back' + at, await s.order() === order, [order, await s.order()])
      await s.close()
    }
  },
}
const only = process.argv[2]
;(async () => {
  const browser = await pw.chromium.launch({ executablePath: EXE, headless: true }), dirs = []
  let failed = 0
  const run = async ([name, part]) => {
    const lines = [], check = (what, ok, seen) => { if (!ok) failed++; lines.push((ok ? 'PASS ' : 'FAIL ') + what + (ok ? '' : ' | ' + JSON.stringify(seen))) }
    const visit = async ({ engine = keeping(), width = 1440, height = 800, journal: j = journal, crew: c = crew, read, words = ['First line', 'Second line', 'Third line'], shows } = {}) => {
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'blocks-press-')), pages = pagesEngine(), sender = {}
      fs.chmodSync(dir, 0o700); dirs.push(dir)
      const page1 = pages.write('Offline', ...words)
      if (engine === 'later') engine = shows({ page: page1 })
      const h = host({ native: pages.native, ship: 'demo', hostDir: dir, submit: write => write(), check() {}, stopped: () => false, join: joinDraft })
      const names = { list: h.list, latest: h.latest, read: read ? (...a) => read(() => h.page(...a)) : h.page, draft: h.draft, keep: h.keep, discard: h.discard, 'use-saved': h.useSaved, save: h.save, link: () => true }
      const { page, context } = await open(browser, { width, height, journal: j, crew: c, own: true, layouts: engine?.host, pages: (n, ...a) => names[n](sender, ...a.map(x => x ?? undefined)) })
      await page.locator('#home-continue, [data-home-voyage]').first().click()
      await page.waitForSelector('[data-board] >> visible=true'); await page.waitForTimeout(400)
      const s = { page, engine, page1, block: kind => page.locator(`[data-board] [data-board-block][data-kind=${kind}]`), grip: kind => s.block(kind).locator('[data-board-handle]'),
        order: () => page.evaluate(() => [...document.querySelectorAll('[data-board-row]')].map(r => [...r.children].map(c => [...c.querySelectorAll('[data-board-block]:not([data-unseen])')].map(b => b.dataset.kind).join()).filter(Boolean).join('|')).join('/')),
        rest: () => page.waitForTimeout(300), toast: () => page.locator('[data-board-toast]'), said: () => page.locator('[data-board-said]').textContent(),
        // Whether the line stands clear of the page and of what is in the bar.
        clear: () => page.evaluate(() => { const el = document.querySelector('[data-board-toast]'), t = el.getBoundingClientRect(), m = document.querySelector('main').getBoundingClientRect(), hit = r => r.width && r.height && r.left < t.right - 1 && r.right > t.left + 1 && r.top < t.bottom - 1 && r.bottom > t.top + 1
          return t.width > 40 && t.right <= innerWidth && t.bottom <= innerHeight && !hit(m) && ![...document.querySelectorAll('header > *')].some(x => x !== el && hit(x.getBoundingClientRect())) }),
        drag: async (kind, x, y, up = true) => { const g = await s.grip(kind).boundingBox(), from = [g.x + g.width / 2, g.y + g.height / 2]; await page.mouse.move(...from); await page.mouse.down(); await page.mouse.move(from[0] + 3, from[1] + 6); await page.mouse.move(x, y, { steps: 6 }); await page.waitForTimeout(60); if (up) { await page.mouse.up(); await s.rest() } },
        add: async name => { await page.locator('[data-board-add]').click(); await page.locator('[data-module-menu] button', { hasText: name }).click() },
        close: async () => { const errors = await page.evaluate(() => window.__press.errors); check('no errors in the window', !errors.length, errors); await context.close() } }
      return s
    }
    await part({ visit, check }).catch(e => check('it went to its end', false, String(e).slice(0, 400)))
    console.log(`${name}\n  ${lines.join('\n  ')}`)
  }
  await Promise.all(Object.entries(parts).filter(([name]) => !only || name.includes(only)).map(run))
  await browser.close(); for (const d of dirs) fs.rmSync(d, { recursive: true, force: true })
  console.log(failed ? failed + ' failed' : 'all passed'); process.exit(failed ? 1 : 0)
})().catch(e => { console.error(e); process.exit(1) })
