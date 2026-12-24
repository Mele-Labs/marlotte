// Development only. Comments on a Page, pressed in headless Chromium against a staged renderer. They go
// through the real host to a stand-in for the Engine, as notes do.
//
//   MARLOTTE_DIALOGUE_STAGE=<staged src> node workspace/tools/comments-press.cjs [render folder]
const assert = require('node:assert/strict')
const fs = require('node:fs'), os = require('node:os'), path = require('node:path')
const { open, showing, v, pw, EXE } = require('./mission-press.cjs')
const { reports, history } = require('../../desktop/reports.cjs')
const { reportStore } = require('../../desktop/report-store.cjs')
const { deck } = require('../../desktop/deck.cjs'), below = require('../../desktop/tests/fixtures/deck.cjs')
const { reportsEngine } = require('../../desktop/tests/fakes/reports-engine.cjs')
const { pagesEngine } = require('../../desktop/tests/fakes/pages-engine.cjs')
const { pages: pagesHost } = require('../../desktop/pages-main.cjs')
require('node:module').registerHooks({ resolve: (id, context, next) => next(context.parentURL?.endsWith('.ts') && id.startsWith('.') ? id + '.ts' : id, context) })
const { joinDraft } = require('../model/page-join.ts')
const shots = process.argv[2], parts = JSON.parse(fs.readFileSync(path.join(process.env.MARLOTTE_DIALOGUE_STAGE, 'parts.json')))
if (shots) fs.mkdirSync(shots, { recursive: true })
const LINES = ['## Before opening', 'Buoys are out along the north wall, and the pilots have the new chart.', '- Rope', '- Lamp oil', '- [ ] Count the lamps', 'Tide tables next.']

async function comments(browser, width, theme) {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'comments-press-'))), drafts = fs.mkdtempSync(path.join(root, 'drafts-'))
  const engine = pagesEngine(), crew = reportsEngine(), id = engine.write('Harbor notes', ...LINES), saved = () => engine.pages.get(id).at(-1).version
  crew.keeps.age = 30
  let h
  const store = reportStore({ native: crew.native, ship: 'demo', hostDir: root, check() {}, submit: write => write(), stopped: () => false, standing: x => h.standing(x) })
  const host = reports({ store, build: { version: '1', channel: 'test', commit: 'abc' }, parts, log: history(), engineHome: root, capture: () => page.screenshot({ type: 'jpeg' }) })
  h = pagesHost({ native: engine.native, ship: 'demo', hostDir: drafts, submit: write => write(), check() {}, stopped: () => false, join: joinDraft, placed: (draft, page) => store.placed(draft, page) })
  const under = deck({ engine: below.engine, ...below.session(root, 'engineer'), log: history(), app: { build: 'abc', profile: 'test', pid: 7, runtime: '45', engineHome: null, folder: '/example' } })
  const calls = { list: h.list, latest: h.latest, read: h.page, draft: h.draft, keep: h.keep, discard: h.discard, 'use-saved': h.useSaved, save: h.save }
  const { page, context } = await open(browser, { width, height: 844, theme, own: true, statusOnly: true, crew: { state: 'ready', roles: [{ name: 'first-mate', title: 'First mate', status: 'idle', own: true, running: true, thread: [] }] },
    journal: showing([v('build', 'Deliver messages', 'ship')], 'build', { steps: [], decisions: [], sitting: undefined }),
    pages: (name, ...args) => calls[name]({}, ...args.map(x => x ?? undefined)), feedback: (name, ...args) => name.startsWith('deck-') ? under[name.slice(5)]({}, ...args.map(x => x ?? undefined)) : host[name]({}, ...args) })
  const log = name => console.log('PASS', width, name), keys = page.keyboard, shoot = name => shots && page.screenshot({ path: path.join(shots, `${width}-${theme}-${name}.png`) })
  const block = page.locator('section.pages [data-words]'), bar = page.locator('[data-format-bar]'), field = page.locator('[data-note-mode] textarea'), pop = page.locator('[data-note-pop]'), marks = page.locator('[data-note-marks] button:visible'), panel = page.locator('dialog[data-panel]')
  const until = async ok => { for (let i = 0; i < 100 && !await ok(); i++) await page.waitForTimeout(30); assert.ok(await ok()) }
  const refs = (n, kind) => crew.reports[n].attached.filter(x => x.kind === kind).map(x => x.id), ids = (...at) => saved().paragraphs.slice(...at).map(p => p.id)
  const say = async words => { await field.waitFor(); await keys.type(words); const n = crew.reports.length; await keys.press('Enter'); await until(() => crew.reports.length === n + 1); await field.waitFor({ state: 'detached' }) }
  const shift = async (i, j) => { await block.nth(i).click({ position: { x: 8, y: 8 } }); await block.nth(j).click({ position: { x: 8, y: 8 }, modifiers: ['Shift'] }) }
  const changed = async () => { await store.hear(); await page.evaluate(() => window.__press.tell('reports-changed')) }
  const list = async () => { await page.evaluate(() => window.__press.menu('do:feedback')); await panel.locator('[data-report-list]').first().waitFor() }
  try {
    await page.evaluate(() => document.querySelector('[data-ship-pages]').click())
    await page.locator('section.pages [data-page^=pg_]').first().click(); await block.nth(5).waitFor()

    await shift(2, 4)
    assert.deepEqual((await bar.locator('button').allInnerTexts()).slice(0, 3), ['Discuss', 'Comment', 'Turn into'])
    await bar.getByRole('button', { name: 'Comment' }).click(); await field.waitFor()
    assert.equal(await field.getAttribute('aria-label'), 'Comment on Rope Lamp oil Count the lamps')
    await shoot('1-writing'); await say('Do we have enough of these?')
    assert.deepEqual(refs(0, 'paragraph'), ids(2, 5)); assert.deepEqual(refs(0, 'revision'), ['1']); assert.deepEqual(refs(0, 'quote'), ['Rope Lamp oil Count the lamps'])
    await until(async () => await marks.count() === 1); assert.equal(await marks.getAttribute('aria-label'), 'Comment on Rope Lamp oil Count the lamps')
    const [mark, text] = [await marks.boundingBox(), await block.nth(2).evaluate(x => { const r = document.createRange(); r.selectNodeContents(x); const b = r.getBoundingClientRect(); return [b.top, b.right] })]
    assert.ok(mark.x > text[1] && Math.abs(mark.y - text[0]) < 12 && mark.x + mark.width <= width, 'beside its first line, off its words')
    await shoot('2-beside')
    assert.equal(await page.evaluate(() => document.activeElement.matches('[data-page-text]')), true)
    log('A comment on several blocks goes with their ids and the revision, and stands beside them')

    await block.nth(1).click({ position: { x: 30, y: 8 } }); await keys.press('Home'); for (let i = 0; i < 5; i++) await keys.press('Shift+ArrowRight')
    await bar.getByRole('button', { name: 'Comment' }).waitFor()
    { const tops = await bar.locator('button:visible').evaluateAll(all => all.map(b => Math.round(b.getBoundingClientRect().top))); assert.equal(new Set(tops).size, 1, 'the small bar is one row') }
    await shoot('3-words'); await keys.press('Shift+Meta+m'); await say('Which ones?')
    assert.deepEqual([refs(1, 'quote'), refs(1, 'paragraph')], [['Buoys'], ids(1, 2)])
    // A block written a moment ago is saved first, so it has an id to go by.
    await block.nth(5).click(); await keys.press('End'); await keys.press('Enter'); await keys.type('Ask the pilots.'); await keys.press('Escape')
    await page.locator('[data-block-grip]').click(); await page.getByRole('menuitem', { name: 'Comment' }).waitFor()
    const names = await page.locator('dialog[data-module-menu] [role=menuitem] > span').allInnerTexts()
    assert.deepEqual(names, ['Discuss with First mate', 'Comment', ...(width < 700 ? ['Add below'] : []), 'Turn into', 'Duplicate', 'Move up', 'Move down', 'Delete', 'Below Deck', 'Report an issue'])
    await shoot('4-menu'); await page.getByRole('menuitem', { name: 'Comment' }).click(); await say('Today, please.')
    assert.deepEqual(refs(2, 'paragraph'), ids(6, 7)); assert.ok(refs(2, 'paragraph')[0] && Number(refs(2, 'revision')[0]) > 1)
    await block.nth(6).click(); await keys.press('Escape'); await page.locator('[data-block-grip]').click(); await page.getByRole('menuitem', { name: /^Below Deck/ }).click()
    await page.locator('[data-deck]').getByText('Ask the pilots.').first().waitFor(); await shoot('4-below-deck'); await keys.press('Escape'); await page.locator('[data-deck]').waitFor({ state: 'hidden' })
    log('Words go by a key, and a new block from its handle once it is saved')

    // He answers with another comment on the same blocks, and all of it reads down as one conversation.
    crew.answer(1, 'Enough rope. The lamp oil runs out in March.'); await changed()
    await until(async () => await page.locator('[data-note-marks] button[data-answered]').count() === 1)
    await marks.and(page.locator('[data-answered]')).click(); await pop.waitFor()
    await pop.getByRole('button', { name: 'Comment', exact: true }).click(); await say('Then order more.')
    assert.deepEqual(refs(3, 'paragraph'), ids(2, 5))
    await until(async () => await marks.count() === 3); await marks.filter({ hasText: '2' }).click(); await pop.waitFor()
    const said = (await pop.innerText()).replace(/\s+/g, ' ')
    assert.match(said, /Do we have enough of these\?.*Enough rope\..*Then order more\./); await shoot('5-conversation')
    await pop.getByRole('button', { name: 'Resolve' }).first().click(); await pop.getByText('Resolved · Kept for 30 days').waitFor(); await pop.getByRole('button', { name: 'Reopen' }).waitFor(); await shoot('6-resolved'); await keys.press('Escape')
    await until(async () => await marks.filter({ hasText: '2' }).count() === 0)
    log('What is said on the same blocks is one conversation, and can be resolved and reopened')

    // The words change, and the comment stays on its block. The block goes, and it says so.
    await block.nth(1).click({ position: { x: 30, y: 8 } }); await keys.press('Home'); for (let i = 0; i < 5; i++) await keys.press('Shift+ArrowRight'); await keys.type('Lamps')
    assert.equal(await marks.count(), 3); await list()
    const row = words => panel.locator('li', { has: page.locator('summary', { hasText: words }) })
    await row('Which ones?').locator('summary').click(); await row('Which ones?').getByText('The words have changed. They were “Buoys”').waitFor()
    assert.ok((await panel.locator('[data-report-list] > li > details > summary').allInnerTexts()).every(x => /Comment \d/.test(x))); await shoot('7-list')
    await keys.press('Escape')
    await block.nth(1).click(); await keys.press('Escape'); await keys.press('Backspace'); await until(async () => await marks.count() === 2)
    await list(); await row('Which ones?').locator('summary').click(); await row('Which ones?').getByText('Those words are gone. They were “Buoys”').waitFor()
    assert.ok(await row('Which ones?').locator('[data-note-go]').isDisabled()); await shoot('8-gone')
    log('A comment stays with its block as the words change, and says so when they are gone')
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0)
  } catch (error) { if (shots) await shoot('failed'); throw error } finally { await context.close(); fs.rmSync(root, { recursive: true, force: true }) }
}
;(async () => {
  const browser = await pw.chromium.launch({ executablePath: EXE, args: ['--disable-background-networking'] })
  const all = shots ? [[1440, 'midnight'], [1440, 'fieldnotes'], [390, 'midnight'], [390, 'fieldnotes']] : [[1440, 'midnight'], [390, 'fieldnotes']]
  try { for (const [width, theme] of all) await comments(browser, width, theme) } finally { await browser.close() }
})().catch(e => { console.error(e); process.exitCode = 1 })
