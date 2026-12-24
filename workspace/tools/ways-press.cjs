// Development only. Every control that leads to a Voyage other than the one on show opens it, through the real preload,
// which lets one be chosen only from a press of a button that names it. Headless Chromium against a staged renderer.
//
//   MARLOTTE_DIALOGUE_STAGE=<staged src> node workspace/tools/ways-press.cjs [new folder for pictures]
//
// Prints one line per check and exits 1 if any fails.
const fs = require('node:fs'), os = require('node:os'), path = require('node:path')
const { open, showing, crewRole, v, pw, EXE } = require('./mission-press.cjs')
const { pagesEngine } = require('../../desktop/tests/fakes/pages-engine.cjs'), { pages: pagesHost } = require('../../desktop/pages-main.cjs')
const { deck } = require('../../desktop/deck.cjs'), below = require('../../desktop/tests/fixtures/deck.cjs')
const shots = process.argv[2], results = []
const check = (what, ok, saw) => { results.push(!!ok); console.log((ok ? 'PASS ' : 'FAIL ') + what + (ok ? '' : ' — ' + JSON.stringify(saw))) }
const listed = [v('reminders', 'Remind students', 'mission:studio'), v('posters', 'Print the posters', 'mission:studio'), v('leaflets', 'Fold the leaflets', 'mission:studio', { status: 'done' })]
const note = (key, kind, name, screen) => ({ type: 'note', id: 'n1', number: 1, words: 'Look at this again', at: new Date().toISOString(), refused: false, page: false, answers: [], kind, key, name, quote: '', was: '', part: '', path: '', screen })
let browser

async function visit({ theme = 'fieldnotes', width = 1440, reports = [], places = false } = {}) {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'ways-press-'))), engine = pagesEngine('demo', 9, places)
  const host = pagesHost({ native: engine.native, ship: 'demo', hostDir: root, submit: w => w(), check() {}, stopped: () => false })
  engine.write('What the posters say', 'Large letters, few words.')
  const names = { list: host.list, latest: host.latest, read: host.page, draft: host.draft, keep: host.keep, discard: host.discard, 'use-saved': host.useSaved, save: host.save, arrange: host.arrange, place: host.place }
  // What is recorded of one Voyage there is also what is recorded of the leaflets.
  const recorded = { ...below.engine, entries: async slug => { const said = await below.engine.entries(slug === 'leaflets' ? 'build' : slug); return { ...said, entries: said.entries.map(x => ({ ...x, voyage: slug })) } } }
  const under = deck({ engine: recorded, ...below.session(root), log: { read: () => [] }, app: { build: 'abc', profile: 'test', pid: 7, runtime: '45', engineHome: null, folder: '/example' } })
  const said = { list: { state: 'ok', resolves: false, unreadable: 0, moved: {}, reports } }
  // The app asks for the plans a Page explains through its port, which is there before the page is.
  const planned = { newContext: async o => { const c = await browser.newContext(o), add = c.addInitScript.bind(c); c.addInitScript = async (...a) => { await add(...a); await add(() => { window.offlineVoyage.planOf = async () => ['posters'] }) }; return c } }
  const s = await open(planned, { theme, width, journal: showing(listed, 'reminders'), crew: { state: 'ready', login: 'shared', roles: [crewRole('first-mate', 'First mate', 'idle', { running: true })] },
    pages: (n, ...a) => names[n]({}, ...a.map(x => x ?? undefined)),
    feedback: async (n, ...a) => n.startsWith('deck-') ? under[n.slice(5)]({}, ...a.map(x => x ?? undefined)) : said[n] ?? {} })
  const press = selector => s.page.locator(selector + ' >> visible=true').first().click()
  return { ...s, press, item: name => s.page.locator('[data-module-menu]').getByRole('menuitem', { name: new RegExp('^' + name + '($|,)') }).click(),
    shoot: name => shots && s.page.screenshot({ path: path.join(shots, name + '.png') }),
    async opened(what, slug) {
      await s.page.waitForTimeout(400)
      const at = await s.page.evaluate(() => ({ chosen: window.__press.chosen, voyage: !document.querySelector('.journey').hidden, header: document.querySelector('header').innerText.replace(/\s+/g, ' '), errors: window.__press.errors }))
      check(what, at.chosen.at(-1) === slug && at.voyage && at.header.includes(listed.find(x => x.slug === slug).title) && !at.errors.length, at)
    },
    async close() { await s.context.close(); fs.rmSync(root, { recursive: true, force: true }) } }
}
async function part(what, how, run) {
  if (process.env.WAYS_ONLY && !new RegExp(process.env.WAYS_ONLY).test(what)) return
  const s = await visit(how)
  try { await run(s) } catch (e) { check(what + ': could not go on', false, e.message.split('\n')[0]); await s.shoot('failed-' + results.length) }
  await s.close()
}
const openPage = async s => { await s.press('nav [data-rail-page] >> text=What the posters say'); await s.page.locator('[data-plan-of] button').waitFor() }
const right = (s, selector) => s.page.locator(selector + ' >> visible=true').first().click({ button: 'right' })

;(async () => {
  if (shots) fs.mkdirSync(shots, { recursive: true })
  browser = await pw.chromium.launch({ executablePath: EXE, headless: true, args: ['--disable-background-networking'] })
  try {
    for (const theme of ['fieldnotes', 'midnight']) for (const width of [1440, 390]) await part('page', { theme, width }, async s => {
      if (width < 1024) await s.press('[data-rail-toggle]')
      await openPage(s); await s.shoot(`page-${width}-${theme}`)
      const bar = await s.page.locator('[data-plan-of] button').evaluate(b => ({ high: b.getBoundingClientRect().height, page: innerWidth, over: document.documentElement.scrollWidth - innerWidth, line: getComputedStyle(b).borderBlockStartWidth }))
      check(`${width} ${theme}: on a Page, the way to a plan is still one quiet line`, bar.high <= 44 && bar.line === '0px' && bar.over <= 0, bar)
      const { overlap, cut } = await s.page.evaluate(() => { const b = document.querySelector('[data-plan-of] button'), a = b.getBoundingClientRect(), words = document.createRange(); return { cut: b.scrollWidth - b.clientWidth, overlap: [...document.querySelectorAll('.pages :is([role=status], [data-back], [aria-label="Page title"])')].filter(x => x.checkVisibility() && x.textContent.trim() || x.value).map(x => { words.selectNodeContents(x); const r = x.value ? x.getBoundingClientRect() : words.getBoundingClientRect(); return [x.textContent || x.value, r.left < a.right && a.left < r.right && r.top < a.bottom - 12 && a.top + 12 < r.bottom] }).filter(x => x[1]) } })
      check(`${width} ${theme}: it covers nothing, and is all there`, !overlap.length && cut <= 0, { overlap, cut })
      await s.press('[data-plan-of] button'); await s.opened(`${width} ${theme}: a Page’s way to the plan it explains opens that Voyage`, 'posters')
    })
    await part('about it', {}, async s => {
      await openPage(s); await right(s, '[data-plan-of] button'); await s.item('Below Deck'); await s.page.waitForTimeout(400)
      const about = await s.page.locator('[data-deck] h2').innerText(); check('what is asked or noted there is about the Page, not the Voyage it leads to', about === 'What the posters say', about)
    })
    await part('page by keyboard', {}, async s => { await openPage(s); await s.page.locator('[data-plan-of] button').focus(); await s.page.keyboard.press('Enter'); await s.opened('and with Return', 'posters') })
    await part('back from a Page', { places: true }, async s => {
      await s.press('nav [data-slug=posters]'); await s.opened('a row opens its Voyage', 'posters')
      await s.press('[data-place-pages] [data-new-page]'); await s.page.locator('[data-pages-bar] [data-back]').waitFor()
      await s.press('[data-pages-bar] [data-back]'); await s.opened('Back from a Page made in a Voyage opens that Voyage', 'posters')
    })
    await part('right-click', {}, async s => { await right(s, 'nav [data-slug=posters]'); await s.item('Open'); await s.opened('Open in a Voyage’s menu opens it', 'posters') })
    await part('right-click by keyboard', {}, async s => {
      await right(s, 'nav [data-slug=posters]'); await s.page.keyboard.press('ArrowDown'); await s.page.keyboard.press('Enter'); await s.opened('and with Return', 'posters')
    })
    for (const [what, ...on] of [['a step', 'step:posters:one', 'step', 'Draw it', 'Plan'], ['a tab', 'screen:plan:posters', 'screen', 'Plan', 'Plan'], ['a part of a tab', 'part:screen:plan:posters:view', 'part', 'Steps', 'Plan']])
      await part('note on ' + what, { reports: [note(...on)] }, async s => {
        await s.page.evaluate(() => window.__press.menu('do:feedback')); await s.press('[data-report-list] summary'); await s.press('[data-note-go]')
        await s.opened(`a note’s way to ${what} of another Voyage opens it`, 'posters')
      })
    await part('Below Deck', {}, async s => {
      await s.press('#rail-mission-studio [data-rail-fold]'); await right(s, '#rail-mission-studio > [data-row]'); await s.item('Below Deck'); await s.press('[data-deck-go="voyage:leaflets"]')
      await s.opened('in Below Deck, a finished Voyage of a Mission opens', 'leaflets')
    })
    for (const way of ['back', 'show']) await part('Below Deck ' + way, {}, async s => {
      await s.press('#rail-mission-studio [data-rail-fold]'); await right(s, '#rail-mission-studio > [data-row]'); await s.item('Below Deck'); await s.press('[data-deck-act=keep]'); await s.press('[data-deck-go="voyage:leaflets"]'); await s.page.waitForTimeout(400)
      if (way === 'back') await s.press('[data-deck-go]:not([data-deck-go^="voyage:"])')
      await s.page.waitForTimeout(400); await s.press('nav [data-slug=reminders]'); await s.opened(`${way}: he goes to another Voyage`, 'reminders'); await s.press('#rail-mission-studio [data-rail-fold]')
      await s.press(`[data-deck-act=${way}]`); await s.opened(way === 'back' ? 'Back in Below Deck opens the Voyage it goes back to' : 'Show it in Below Deck opens the Voyage it is about', 'leaflets')
    })
  } finally { await browser.close() }
  console.log(`${results.filter(Boolean).length}/${results.length} passed`)
  if (results.some(r => !r)) process.exitCode = 1
})()
