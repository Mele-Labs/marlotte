// Development only. Comments on a Page, pressed in headless Chromium against a staged renderer. They go
// through the real host to a stand-in for the Engine, as notes do.
//
//   MARLOTTE_DIALOGUE_STAGE=<staged src> node workspace/tools/comments-press.cjs [render folder]
const assert = require('node:assert/strict')
const fs = require('node:fs'), os = require('node:os'), path = require('node:path')
const { open, showing, v, pw, EXE } = require('./mission-press.cjs')
const { ended } = require('./ending.cjs')
const { reports, history } = require('../../desktop/reports.cjs')
const { reportStore } = require('../../desktop/report-store.cjs')
const { deck } = require('../../desktop/deck.cjs'), below = require('../../desktop/tests/fixtures/deck.cjs')
const { reportsEngine } = require('../../desktop/tests/fakes/reports-engine.cjs')
const { pagesEngine } = require('../../desktop/tests/fakes/pages-engine.cjs')
const { pages: pagesHost } = require('../../desktop/pages-main.cjs')
require('node:module').registerHooks({ resolve: (id, context, next) => next(context.parentURL?.endsWith('.ts') && id.startsWith('.') ? id + '.ts' : id, context) })
const { joinDraft } = require('../model/page-join.ts')
let ran = 0, failed = 0
const shots = process.argv[2], parts = JSON.parse(fs.readFileSync(path.join(process.env.MARLOTTE_DIALOGUE_STAGE, 'parts.json')))
if (shots) fs.mkdirSync(shots, { recursive: true })
const LINES = ['## Before opening', 'Buoys are out along the north wall, and the pilots have the new chart.', '- Rope', '- Lamp oil', '- [ ] Count the lamps', 'Tide tables next.']

// A Page with its blocks, the comments on it, and what he does there.
async function opened(browser, width, theme) {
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
  const log = name => { ran++; console.log('PASS', width, name) }, keys = page.keyboard, shoot = name => shots && page.screenshot({ path: path.join(shots, `${width}-${theme}-${name}.png`) })
  const block = page.locator('section.pages [data-words]'), bar = page.locator('[data-format-bar]'), box = page.locator('[data-comment-box]'), field = box.locator('textarea'), marks = page.locator('[data-comment-marks] button:visible'), panel = page.locator('dialog[data-panel]')
  const until = async (ok, why = '') => { for (let i = 0; i < 100 && !await ok(); i++) await page.waitForTimeout(30); assert.ok(await ok(), why || String(ok)) }
  const refs = (n, kind) => crew.reports[n].attached.filter(x => x.kind === kind).map(x => x.id), ids = (...at) => saved().paragraphs.slice(...at).map(p => p.id)
  const say = async (words, at = field) => { await at.click(); await keys.type(words); const n = crew.reports.length; await keys.press('Enter'); await until(() => crew.reports.length === n + 1); await box.getByText(words, { exact: true }).waitFor() }
  const shift = async (i, j) => { await block.nth(i).click({ position: { x: 8, y: 8 } }); await block.nth(j).click({ position: { x: 8, y: 8 }, modifiers: ['Shift'] }) }
  // The `n`th place these words stand in one line, picked as he would.
  const pick = async (line, words, n = 1) => {
    await block.nth(line).click({ position: { x: 30, y: 8 } }); await keys.press('Home')
    let at = -1; const text = await block.nth(line).textContent(); while (n--) at = text.indexOf(words, at + 1)
    // Home goes to the start of what is drawn on one row, so the start of the block is one more key away.
    await keys.press('Meta+ArrowUp').catch(() => {}); await caretAt(line, 0)
    for (let i = 0; i < at; i++) await keys.press('ArrowRight')
    for (let i = 0; i < words.length; i++) await keys.press('Shift+ArrowRight')
  }
  const caretAt = async (line, at) => { await block.nth(line).click({ position: { x: 8, y: 8 } }); await block.nth(line).evaluate((el, at) => { const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT); let t = walk.nextNode(); while (t && at > t.length) { at -= t.length; t = walk.nextNode() } getSelection().collapse(t ?? el, t ? at : 0) }, at) }
  const tinted = () => page.evaluate(() => [...CSS.highlights.get('commented')].map(r => r.toString()))
  const rings = () => page.locator('[data-comment-rings] > *').count()
  // The line a mark stands beside, by its words.
  const standing = () => page.evaluate(() => { const lines = [...document.querySelectorAll('section.pages [data-page-block]')]; return [...document.querySelectorAll('[data-comment-marks] button:not([hidden])')].map(b => { const y = b.getBoundingClientRect(); return lines.find(l => { const r = l.getBoundingClientRect(); return r.top - 4 <= y.top + y.height / 2 && r.bottom + 4 >= y.top + y.height / 2 })?.querySelector('[data-words]').textContent }) })
  const changed = async () => { await store.hear(); await page.evaluate(() => window.__press.tell('reports-changed')) }
  const list = async () => { await page.evaluate(() => window.__press.menu('do:feedback')); await panel.locator('[data-report-list]').first().waitFor() }
  const shut = async () => { await keys.press('Escape'); await box.waitFor({ state: 'detached' }) }
  // While one is open, what it is on can be read.
  const clear = async n => {
    const [b, l, main] = [await box.boundingBox(), await block.nth(n).boundingBox(), await page.locator('main').first().boundingBox()]
    assert.ok(l.y >= main.y - 1 && (l.y + l.height <= b.y + 1 || l.y >= b.y + b.height - 1), 'its words are covered: ' + JSON.stringify([b, l]))
    if (width < 700) assert.ok(b.x === 0 && Math.abs(b.width - width) < 1 && b.y >= 844 / 2 - 1 && Math.abs(b.y + b.height - 844) < 2, 'at the foot, half the window at most: ' + JSON.stringify(b))
  }
  return { width, page, context, root, engine, crew, id, saved, log, keys, shoot, block, bar, box, field, marks, panel, until, refs, ids, say, shift, pick, caretAt, tinted, rings, standing, changed, list, shut, clear }
}
async function writing({ width, page, id, saved, log, keys, shoot, block, bar, box, field, marks, until, refs, ids, say, shift, pick, tinted, rings, standing, shut, clear }) {
  await page.evaluate(() => document.querySelector('[data-ship-pages]').click())
  await page.locator('section.pages [data-page^=pg_]').first().click(); await block.nth(5).waitFor()

  await shift(2, 4)
  assert.deepEqual((await bar.locator('button').allInnerTexts()).slice(0, 3), ['Discuss', 'Comment', 'Turn into'])
  await bar.getByRole('button', { name: 'Comment' }).click(); await field.waitFor()
  assert.equal(await box.locator('h3').innerText(), '3 blocks, from Rope')
  assert.equal(await page.evaluate(() => document.activeElement.matches('[data-comment-box] textarea')), true)
  assert.equal(await page.locator('[data-note-start]').getAttribute('aria-pressed'), 'false', 'Leave notes has nothing to do with it')
  assert.match(await box.innerText(), /First mate reads it with your next message/); assert.equal(await box.getByRole('button', { name: 'Ask First mate now' }).count(), 0)
  assert.deepEqual([await rings(), await tinted()], [0, ['Rope', 'Lamp oil', 'Count the lamps']])
  await shoot('1-writing'); await say('Do we have enough of these?'); await clear(4); await shoot('2-sent')
  assert.deepEqual(refs(0, 'paragraph'), ids(2, 5)); assert.deepEqual(refs(0, 'revision'), ['1']); assert.deepEqual(refs(0, 'quote'), ['Rope Lamp oil Count the lamps'])
  await shut()
  assert.equal(await page.locator('section.pages [data-page-block][data-held]').count(), 3, 'the blocks are still picked')
  assert.equal(await page.evaluate(() => document.activeElement.matches('[data-page-text]')), true)
  await until(async () => await marks.count() === 1); assert.equal(await marks.getAttribute('aria-label'), 'Comment on 3 blocks, from Rope')
  const [mark, text] = [await marks.boundingBox(), await block.nth(2).evaluate(x => { const r = document.createRange(); r.selectNodeContents(x); const b = r.getBoundingClientRect(); return [b.top, b.right] })]
  assert.ok(mark.x > text[1] && Math.abs(mark.y - text[0]) < 12 && mark.x + mark.width <= width, 'beside its first line, off its words')
  log('A comment on several blocks goes with their ids and the revision, stays open with what he sent, and leaves them picked')

  await keys.press('Escape'); assert.equal(await page.locator('section.pages [data-page-block][data-held]').count(), 0)
  await pick(1, 'Buoys'); await bar.getByRole('button', { name: 'Comment' }).waitFor()
  { const tops = await bar.locator('button:visible').evaluateAll(all => all.map(b => Math.round(b.getBoundingClientRect().top))); assert.equal(new Set(tops).size, 1, 'the small bar is one row') }
  await keys.press('Shift+Meta+m'); await field.waitFor()
  assert.deepEqual([await tinted(), await rings()], [['Buoys'], 0]); await clear(1); await shoot('3-words')
  await say('Which ones?'); await shut()
  assert.deepEqual([refs(1, 'quote'), refs(1, 'paragraph')], [['Buoys'], ids(1, 2)])
  await pick(1, 'the', 2); await keys.press('Shift+Meta+m'); await field.waitFor()
  assert.deepEqual(await tinted(), ['the']); assert.equal(await page.evaluate(() => [...CSS.highlights.get('commented')][0].startOffset), 40)
  await say('Which pilots?'); await shut()
  await until(async () => (await standing()).length === 2)
  await marks.filter({ hasText: '2' }).click(); await box.waitFor()
  assert.deepEqual(await box.locator('h3').allInnerTexts(), ['Buoys', 'the']); assert.deepEqual([await field.count(), await box.getByRole('button', { name: 'Resolve' }).count()], [2, 2])
  assert.doesNotMatch(await box.innerText(), /\bnotes?\b/i); assert.deepEqual(await tinted(), ['Buoys', 'the']); await clear(1); await shoot('4-two')
  await say('The red ones.', field.nth(0)); assert.deepEqual([refs(3, 'quote'), refs(3, 'paragraph')], [['Buoys'], ids(1, 2)])
  assert.deepEqual(await box.locator('section').nth(0).locator('article > p').allInnerTexts(), ['Which ones?', 'The red ones.']); await shut()
  log('Two on the same line stay apart, each with its own words, answer and Resolve, and only the words he picked are tinted')

  // A block written a moment ago is saved first, so it has an id to go by.
  await block.nth(5).click(); await keys.press('End'); await keys.press('Enter'); await keys.type('Ask the pilots.'); await keys.press('Escape')
  await page.locator('[data-block-grip]').click(); await page.getByRole('menuitem', { name: 'Comment' }).waitFor()
  const names = await page.locator('dialog[data-module-menu] [role=menuitem] > span').allInnerTexts()
  assert.deepEqual(names, ['Discuss with First mate', 'Comment', ...(width < 700 ? ['Add below'] : []), 'Turn into', 'Duplicate', 'Move up', 'Move down', 'Delete', 'Below Deck', 'Report an issue'])
  await shoot('5-menu'); await page.getByRole('menuitem', { name: 'Comment' }).click(); await field.waitFor(); await say('Today, please.'); await shut()
  assert.deepEqual(refs(4, 'paragraph'), ids(6, 7)); assert.ok(refs(4, 'paragraph')[0] && Number(refs(4, 'revision')[0]) > 1)
  log('A new block is saved before its comment goes')
}
async function settling({ page, crew, id, log, keys, shoot, box, field, marks, until, ids, say, changed, shut, clear, pick }) {
  // One conversation: four remarks, an answer from the crew, and one press to settle all of it.
  crew.answer(1, 'Enough rope. The lamp oil runs out in March.'); await changed()
  await until(async () => await page.locator('[data-comment-marks] button[data-answered]').count() === 1)
  await marks.and(page.locator('[data-answered]')).click(); await box.waitFor()
  for (const x of ['Then order more.', 'Ten cans.', 'By Friday.']) await say(x)
  assert.match((await box.innerText()).replace(/\s+/g, ' '), /Do we have enough of these\?.*Enough rope\..*Then order more\..*Ten cans\..*By Friday\./)
  { const [f, b] = [await field.boundingBox(), await box.boundingBox()]; assert.ok(f.y > b.y && f.y + f.height <= b.y + b.height + 1, 'the answer field stays in sight') }
  await clear(4); await shoot('6-conversation')
  // A long one: the newest is above the field once sent and when opened again, and the heading with Resolve stays.
  const insight = async words => {
    const [b, f, h, end, last] = [await box.boundingBox(), await box.locator('form').boundingBox(), await box.locator('h3').boundingBox(), await box.getByRole('button', { name: 'Resolve' }).boundingBox(), await box.getByText(words, { exact: true }).boundingBox()]
    assert.ok(h.y >= b.y && end.y >= b.y - 1 && last.y >= h.y + h.height && last.y + last.height <= f.y && f.y + f.height <= b.y + b.height + 1, 'the newest is hidden: ' + JSON.stringify([b, h, end, last, f]))
    const ask = await box.getByRole('button', { name: 'Ask First mate now' }).boundingBox(); assert.ok(ask.y + ask.height <= f.y + 1, 'and who reads it: ' + JSON.stringify([ask, f]))
  }
  const long = n => `Remark ${n}. ` + 'The north store has some, and the rest comes with the boat from Oban. '.repeat(3).trim()
  for (const n of [5, 6, 7]) { await say(long(n)); await until(async () => await box.getByRole('button', { name: 'Ask First mate now' }).count() === 1); await insight(long(n)) }
  await clear(4); await shoot('6b-long'); await shut(); await marks.and(page.locator('[data-answered]')).click(); await box.waitFor(); await insight(long(7)); await clear(4)
  await box.getByRole('button', { name: 'Resolve' }).focus(); await keys.press('Enter'); await box.getByText('Resolved · Kept for 30 days').waitFor(); await until(async () => await box.getByRole('button', { name: 'Reopen' }).evaluate(b => b === document.activeElement))
  assert.equal([...crew.states.values()].filter(x => x.state === 'resolved').length, 7); await shoot('7-resolved')
  await keys.press('Enter'); await box.getByRole('button', { name: 'Resolve' }).waitFor(); await keys.press('Enter'); await box.getByRole('button', { name: 'Reopen' }).waitFor(); await shut()
  assert.equal(await page.evaluate(() => document.activeElement.matches('[data-page-text]')), true, 'the keyboard is back in the text')
  await until(async () => await marks.count() === 2)
  log('A long conversation shows its newest, and is settled in one press, and the keyboard keeps its place')

  // It says who reads it, and asks First mate only from his own press.
  await marks.last().click(); await box.waitFor(); await box.getByRole('button', { name: 'Ask First mate now' }).click(); await box.getByText('Sent to First mate').waitFor()
  const [asked] = await page.evaluate(() => window.__press.own.filter(r => r.action === 'send'))
  assert.deepEqual([asked.text, asked.comment, asked.apart, asked.about.kind, asked.about.id, asked.about.passage.text, asked.about.passage.blocks], ['Today, please.', crew.reports[4].attached[0].id, true, 'Page', id, 'Ask the pilots.', ids(6, 7)])
  await shoot('8-asked'); await page.evaluate(id => { window.__press.mate.read = [id]; window.__press.tell('own') }, asked.comment); await box.getByText('First mate has it').waitFor(); await shut()
  log('Ask First mate now sends that comment with its words, and it says when First mate has it')

  // What he only began to write is marked as soon as the box closes, and is there when it is opened. With no words left, it is gone.
  await until(async () => await marks.count() === 2)
  await pick(5, 'Tide'); await keys.press('Shift+Meta+m'); await field.waitFor(); await keys.type('Which on'); await shut()
  await page.waitForTimeout(100); assert.equal(await marks.count(), 3, 'a half-written comment has its mark')
  await shoot('8b-begun'); await marks.nth(1).click(); await field.waitFor(); assert.equal(await field.inputValue(), 'Which on')
  await field.click(); await keys.press('Meta+a'); await keys.press('Backspace'); await shut(); await page.waitForTimeout(100); assert.equal(await marks.count(), 2, 'and none once its words are gone')
  log('A half-written comment is marked when its box closes, and its words are still in it')
}
async function moving({ saved, page, engine, crew, id, log, keys, shoot, block, box, marks, panel, until, pick, caretAt, tinted, standing, changed, list, shut }) {
  // The blocks change under it, by real keys.
  const where = async (...want) => { let got; await until(async () => { got = await standing(); return JSON.stringify(got) === JSON.stringify(want) }).catch(() => assert.deepEqual(got, want)) }
  const first = 'Buoys are out along the north wall, and the pilots have the new chart.'
  await where(first, 'Ask the pilots.')
  await block.nth(6).click(); await caretAt(6, 0); await keys.press('Backspace'); await where(first, 'Tide tables next.Ask the pilots.')
  await marks.last().click(); await box.waitFor(); assert.deepEqual(await tinted(), ['Ask the pilots.']); assert.doesNotMatch(await box.innerText(), /gone|changed/); await shoot('9-joined'); await shut()
  await block.nth(5).click(); await keys.press('Meta+z'); await where(first, 'Ask the pilots.')
  // Return before the second of two: each goes with its own words.
  await caretAt(1, 36); await keys.press('Enter'); await where('Buoys are out along the north wall, ', 'and the pilots have the new chart.', 'Ask the pilots.')
  await marks.nth(1).click(); await box.waitFor(); assert.deepEqual([await box.locator('h3').allInnerTexts(), await tinted()], [['the'], ['the']]); await shut()
  // Nothing changes as the Page is read again.
  await page.evaluate(() => window.__heard['pages-changed'].forEach(f => f({}))); await where('Buoys are out along the north wall, ', 'and the pilots have the new chart.', 'Ask the pilots.')
  // A crew member's change comes in the same moment as his own Backspace.
  await block.nth(2).click(); await keys.press('Meta+s')
  await until(() => saved().paragraphs.map(p => p.text).includes('Tide tables next.') && saved().paragraphs.length === 8, 'the split is saved')
  await caretAt(2, 0); await keys.press('Backspace'); engine.mate(id, ({ paragraphs }) => ({ paragraphs: paragraphs.map(p => p.text === 'Tide tables next.' ? { ...p, text: 'Tide tables come next.' } : p) })); await page.evaluate(() => window.__heard['pages-changed'].forEach(f => f({})))
  await until(async () => (await block.allTextContents()).includes('Tide tables come next.'), 'the crew member’s words came in'); await where(first, 'Ask the pilots.')
  log('A comment follows its words as blocks are joined and split, undone, and changed by the crew in the same moment')

  // The words change, and the comment stays on its block. The block goes, and it says so.
  await pick(1, 'Buoys'); await keys.type('Lamps'); await list()
  const row = words => panel.locator('li', { has: page.locator('summary', { hasText: words }) })
  await row('Which ones?').locator('summary').click(); await row('Which ones?').getByText('The words have changed. They were “Buoys”').waitFor()
  assert.ok((await panel.locator('[data-report-list] > li > details > summary').allInnerTexts()).every(x => /Comment \d/.test(x))); await shoot('10-list')
  await keys.press('Escape')
  await block.nth(1).click(); await keys.press('Escape'); await keys.press('Backspace'); await where('Ask the pilots.')
  await list(); await row('Which ones?').locator('summary').click(); await row('Which ones?').getByText('Those words are gone. They were “Buoys”').waitFor()
  assert.ok(await row('Which ones?').locator('[data-note-go]').isDisabled()); await shoot('11-gone')
  log('A comment stays with its block as the words change, and says so when they are gone')
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0)
}
async function comments(browser, width, theme) {
  const w = await opened(browser, width, theme)
  try { await writing(w); await settling(w); await moving(w) } catch (error) { await w.shoot('failed-' + width); throw error } finally { await w.context.close(); fs.rmSync(w.root, { recursive: true, force: true }) }
}
;(async () => {
  const browser = await pw.chromium.launch({ executablePath: EXE, args: ['--disable-background-networking'] })
  const all = shots ? [[1440, 'midnight'], [1440, 'fieldnotes'], [390, 'midnight'], [390, 'fieldnotes']] : [[1440, 'midnight'], [390, 'fieldnotes']]
  try { for (const [width, theme] of all) await comments(browser, width, theme).catch(e => { ran++; failed++; console.error('FAIL', width, theme, e) }) } finally { await browser.close() }
  ended(ran, failed)
})().catch(e => { console.error(e); process.exit(1) })
