// Development only. The Voyage's overview as blocks, pressed in headless Chromium against a staged
// renderer. Pages come from the real host over a fake Engine; the arrangements' Engine is a stand-in.
//
//   MARLOTTE_DIALOGUE_STAGE=<staged src> node workspace/tools/blocks-press.cjs
//
// Stage as crew-press.cjs says. Prints one line per check and exits 1 if any fails.
const fs = require('node:fs'), path = require('node:path'), os = require('node:os')
require('node:module').registerHooks({ resolve: (id, context, next) => next(context.parentURL?.endsWith('.ts') && id.startsWith('.') ? id + '.ts' : id, context) })
const { open, v, crewRole, pw, EXE } = require('./mission-press.cjs'), { pagesEngine } = require('../../desktop/tests/fakes/pages-engine.cjs')
const { pages: host } = require('../../desktop/pages-main.cjs'), { joinDraft } = require('../model/page-join.ts')
let failed = 0
const check = (name, ok, seen) => { if (!ok) failed++; console.log((ok ? 'PASS ' : 'FAIL ') + name + (ok ? '' : ' | ' + JSON.stringify(seen))) }
const at = '2026-12-23T17:20:00Z', by = { level: 'recorded', by: 'first-mate', agent: true, at }, harbor = v('harbor', 'Harbor charts', 'ship', { started: true })
const journal = { state: 'ready', read: at, voyages: [harbor], voyage: { slug: 'harbor', title: harbor.title, status: 'open', recorded: at, goal: 'Charts work with no signal.' }, revision: 4, omitted: 0, partial: false, sitting: {},
  steps: [{ id: 's1', title: 'Keep the tiles', status: 'running', ...by }, { id: 's2', title: 'Say how old a chart is', status: 'queued', ...by }],
  decisions: [{ ...by, entry: 've_7', seq: 7, question: 'Download on its own?', options: ['Yes', 'No'], recommendation: 'Yes', waiting: 'owner' }],
  decided: [{ ...by, by: 'owner', agent: false, entry: 've_2', seq: 2, question: 'How long are tiles kept?', resolution: 'Thirty days.' }] }
const crew = { state: 'ready', roles: [{ ...crewRole('first-mate', 'First mate'), own: true, status: 'idle' }] }
// The Engine's side of `layouts.*`: one number per Voyage, and a stale one is refused.
function keeping(saved = []) {
  const e = { saved, sets: [], off: false }
  e.host = (what, x) => {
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

;(async () => {
  const browser = await pw.chromium.launch({ executablePath: EXE, headless: true }), dirs = []
  const visit = async ({ engine = keeping(), width = 1440, height = 800 } = {}) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'blocks-press-')), pages = pagesEngine(), sender = {}
    fs.chmodSync(dir, 0o700); dirs.push(dir)
    const page1 = pages.write('Offline', 'First line', 'Second line', 'Third line')
    const h = host({ native: pages.native, ship: 'demo', hostDir: dir, submit: write => write(), check() {}, stopped: () => false, join: joinDraft })
    const names = { list: h.list, latest: h.latest, read: h.page, draft: h.draft, keep: h.keep, discard: h.discard, 'use-saved': h.useSaved, save: h.save, link: () => true }
    const { page, context } = await open(browser, { width, height, journal, crew, own: true, layouts: engine?.host, pages: (n, ...a) => names[n](sender, ...a.map(x => x ?? undefined)) })
    await page.locator('#home-continue, [data-home-voyage]').first().click()
    await page.waitForSelector('[data-board] >> visible=true'); await page.waitForTimeout(350)
    const s = { page, context, engine, pages, page1, block: kind => page.locator(`[data-board] [data-board-block][data-kind=${kind}]`), grip: kind => s.block(kind).locator('[data-board-handle]'),
      order: () => page.evaluate(() => [...document.querySelectorAll('[data-board-row]')].map(r => [...r.children].map(c => [...c.querySelectorAll('[data-board-block]:not([data-unseen])')].map(b => b.dataset.kind).join()).filter(Boolean).join('|')).join('/')),
      rest: () => page.waitForTimeout(260),
      toast: () => page.locator('[data-board-toast]'),
      look: async () => { await page.evaluate(() => window.dispatchEvent(new Event('focus'))); await page.waitForTimeout(300) },
      close: async () => { const errors = await page.evaluate(() => window.__press.errors); check('no errors in the window', !errors.length, errors); await context.close() } }
    return s
  }
  const lay = blocks => ({ v: 1, blocks })
  try {
    let s = await visit({ engine: null })
    check('without an Engine that keeps arrangements, nothing offers to arrange', await s.page.locator('[data-board-handle] >> visible=true').count() === 0 && !await s.page.locator('[data-board-add]').isVisible())
    await s.close()

    s = await visit()
    const usual = await s.order()
    check('it starts as the design', usual.startsWith('needs-you,plan') && usual.endsWith('|crew'), usual)
    // By pointer.
    const drag = async (kind, x, y, up = true) => { const g = await s.grip(kind).boundingBox(); await s.page.mouse.move(g.x + 10, g.y + 10); await s.page.mouse.down(); await s.page.mouse.move(g.x + 16, g.y + 16); await s.page.mouse.move(x, y, { steps: 6 }); await s.page.waitForTimeout(50); if (up) { await s.page.mouse.up(); await s.rest() } }
    const crewAt = await s.block('crew').boundingBox()
    await drag('plan', crewAt.x + 60, crewAt.y + crewAt.height - 4, false)
    check('a drag shows the block itself and one line', await s.page.locator('[data-board-lift]').count() === 1 && await s.page.locator('[data-board-line]').isVisible())
    await s.page.keyboard.press('Escape'); await s.page.mouse.up(); await s.rest()
    check('Escape puts it back and saves nothing', await s.order() === usual && !s.engine.sets.length && !await s.page.locator('[data-board-lift]').count(), [await s.order(), s.engine.sets.length])
    await drag('plan', crewAt.x + 60, crewAt.y + crewAt.height - 4)
    check('it lands where the line was', (await s.order()).endsWith('|crew,plan'), await s.order())
    check('one drag is one save', s.engine.sets.length === 1, s.engine.sets.length)
    check('the handle keeps the keyboard', await s.grip('plan').evaluate(el => el === document.activeElement))
    await s.page.keyboard.press('Meta+z'); await s.rest()
    check('undo takes it back, and the Engine holds the default', await s.order() === usual && s.engine.saved.at(-1).layout === null, [await s.order(), s.engine.saved])
    await s.page.keyboard.press('Meta+Shift+z'); await s.rest(); check('and does it again', (await s.order()).endsWith('|crew,plan'))
    await s.toast().waitFor({ state: 'detached' }).catch(() => {}); await s.page.keyboard.press('Meta+z'); await s.rest()
    // By keyboard.
    await s.grip('plan').focus(); for (const k of ['Space', 'ArrowRight', 'ArrowDown']) await s.page.keyboard.press(k)
    const heard = await s.page.locator('[data-board-said]').textContent(); await s.page.keyboard.press('Enter'); await s.rest()
    check('the keyboard moves it and says where', /column, position|row of its own/.test(heard) && await s.order() !== usual, [heard, await s.order()])
    await s.page.keyboard.press('Meta+z'); await s.rest()
    await s.grip('plan').focus(); await s.page.keyboard.press('Space'); await s.page.keyboard.press('ArrowRight'); await s.page.keyboard.press('Escape'); await s.rest()
    check('and Escape cancels', await s.order() === usual, await s.order())
    let sets = s.engine.sets.length; await s.grip('plan').focus(); for (let i = 0; i < 4; i++) await s.page.keyboard.press('Alt+ArrowDown'); await s.rest()
    const grown = await s.block('plan').locator('[data-board-body]').evaluate(el => el.style.height); await s.page.keyboard.press('Meta+z'); await s.rest()
    check('a run of size keys is one undo', grown && !await s.block('plan').locator('[data-board-body]').evaluate(el => el.style.height), [grown, s.engine.sets.length - sets])
    // Needs you stays.
    await s.grip('needs-you').focus(); await s.page.keyboard.press('Delete'); await s.rest()
    await s.page.keyboard.press('Enter'); await s.page.locator('[data-module-menu]').waitFor()
    check('Needs you can’t be removed, by key or by menu', await s.order() === usual && !await s.page.locator('[data-module-menu] button', { hasText: 'Remove' }).count(), await s.order())
    await s.page.keyboard.press('Escape')
    await s.grip('plan').focus(); await s.page.keyboard.press('Delete'); await s.rest()
    check('any other block can, and focus goes to one that is left', !(await s.order()).includes('plan') && await s.page.evaluate(() => !!document.activeElement?.closest('[data-board-block]')), await s.order())
    await s.toast().locator('button', { hasText: 'Undo' }).click(); await s.rest(); check('and Undo brings it back', await s.order() === usual, await s.order())
    // A Page.
    const add = async name => { await s.page.mouse.move(700, 500); await s.page.locator('[data-board-add]').click(); await s.page.locator('[data-module-menu] button', { hasText: name }).click() }
    await add('Part of a Page'); await s.page.locator('[data-choose-part] [data-page]').first().click()
    await s.page.locator('[data-at="0"]').click(); await s.page.locator('[data-at="1"]').click(); await s.page.locator('[data-choose-part] [data-add]').click(); await s.rest()
    const text = () => s.block('page').innerText()
    check('a Page’s block shows the part he chose', /First line\s+Second line/.test(await text()) && !(await text()).includes('Third'), await text())
    const kept = JSON.stringify(s.engine.saved); check('only the paragraphs’ ids are kept, never their words', kept.includes(s.page1) && !kept.includes('First line'))
    await s.block('page').locator('[data-paragraph]').nth(1).click(); 
    const caret = await s.page.waitForFunction(() => { const n = getSelection()?.anchorNode; return (n?.nodeType === 3 ? n.parentElement : n)?.closest('[data-words]')?.textContent }, null, { timeout: 3000 }).then(h => h.jsonValue(), () => '')
    check('pressing a paragraph opens the Page at it', caret === 'Second line', caret)
    await s.page.keyboard.press('End'); await s.page.keyboard.type(' changed'); await s.page.keyboard.press('Meta+s'); await s.page.waitForTimeout(1500)
    await s.page.locator('#rail [data-row]', { hasText: 'Harbor charts' }).first().click(); await s.page.waitForSelector('[data-board] >> visible=true', { timeout: 4000 }).catch(() => {}); await s.page.waitForTimeout(400)
    check('and what he changes there shows in the block', (await text().catch(() => '')).includes('Second line changed'), await text().catch(() => 'not on screen'))
    // The conversation.
    await add('First mate conversation'); await s.page.waitForTimeout(500)
    check('there is one conversation in the window', await s.page.locator('[data-own-box]').count() === 1)
    const box = s.page.locator('[data-kind=conversation] textarea'); await box.fill('Half a thought'); await box.evaluate(el => { el.dataset.mark = '1'; el.setSelectionRange(4, 4) })
    await s.page.evaluate(() => { const p = window.__press; p.change({ ...p.journal, revision: 99 }) }); await s.page.waitForTimeout(300)
    check('a redraw leaves the words, the caret and the box itself', await s.page.evaluate(() => { const a = document.activeElement; return a?.dataset.mark === '1' && a.value === 'Half a thought' && a.selectionStart === 4 }))
    await add('Return to the default'); await s.rest(); check('the default comes back in one step', await s.order() === usual, await s.order())
    await s.close()

    // Two windows.
    s = await visit()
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

    // What the Engine holds isn't always whole.
    s = await visit({ engine: keeping([{ number: 1, layout: lay([B('z', 'tides', 0, 0, 12), B('g', 'page', 0, 1, 12, 0, { page: 'pg_01J00000000000000000000000', paragraphs: ['para_01J00000000000000000000000'] })]) }]) })
    const words = await s.page.locator('[data-board]').innerText()
    check('the Ship’s arrangement is used, with Needs you put back', (await s.order()).startsWith('needs-you') && (await s.order()).includes('tides'), await s.order())
    check('a kind this version lacks and a Page that is gone say so', words.includes('can’t show this block') && words.includes('This Page is gone.'), words)
    await s.close()

    s = await visit({ width: 390, height: 844 })
    check('a phone’s width has one column, the design’s order and nothing to drag', (await s.order()).startsWith('needs-you,crew,plan') && await s.page.locator('[data-board-handle] >> visible=true').count() === 0 && await s.page.evaluate(() => document.documentElement.scrollWidth) === 390, await s.order())
    await s.close()
  } finally { await browser.close(); for (const d of dirs) fs.rmSync(d, { recursive: true, force: true }) }
  console.log(failed ? failed + ' failed' : 'all passed'); process.exit(failed ? 1 : 0)
})().catch(e => { console.error(e); process.exit(1) })
