// Development only. The place the owner goes to last is the one that opens, however slowly the Engine answers.
// Headless Chromium against a staged renderer, the bridge a fake that chooses as journal.cjs does.
//
//   MARLOTTE_DIALOGUE_STAGE=<staged src> node workspace/tools/latest-press.cjs [new folder for pictures]
//
// Prints one line per check and exits 1 if any fails.
const fs = require('node:fs'), path = require('node:path')
const { open, showing, crewRole, v, pw, EXE } = require('./mission-press.cjs')
const shots = process.argv[2]
const results = [], check = (what, ok, saw) => { results.push(!!ok); console.log((ok ? 'PASS ' : 'FAIL ') + what + (ok ? '' : ' — ' + JSON.stringify(saw))) }
const listed = [v('reminders', 'Remind students', 'mission:studio'), v('posters', 'Print the posters'), v('invoices', 'Send the invoices'), v('timetable', 'Fix the timetable')]
const row = slug => `nav [role=treeitem][data-slug=${slug}]`, LINK = '[data-in-app]'

// `held` is the call that waits until it is let go: 'choose' or 'observe'.
async function held(what, theme = 'fieldnotes') {
  const s = await open(browser, { theme, own: true, layouts: () => ({ show: 'hidden' }), journal: showing(listed, 'reminders'),
    crew: { state: 'ready', login: 'shared', roles: [crewRole('first-mate', 'First mate', 'idle', { running: true, own: true })] } })
  await s.page.locator(row('posters')).waitFor()
  await s.page.evaluate(what => {
    const port = window.offlineVoyage, p = window.__press, { observe } = port, gates = []
    const gate = name => what === name ? new Promise(go => gates.push(go)) : undefined
    let last = 0
    // As journal.cjs: a later choice overtakes an earlier one, which then says it didn't open.
    port.choose = async slug => {
      const mine = ++last
      p.chosen.push(slug); await gate('choose')
      const { title, status, recorded } = p.journal.voyages.find(x => x.slug === slug)
      if (mine === last) p.journal = { ...p.journal, voyage: { slug, title, status, recorded } }
      return p.journal.voyage.slug === slug
    }
    port.observe = async () => { await gate('observe'); return observe() }
    window.letGo = async () => { for (let i = 0; i < 12; i++) { for (const go of gates.splice(0)) go(); await new Promise(r => setTimeout(r, 20)) } }
  }, what)
  return { ...s, press: selector => s.page.locator(selector).evaluate(el => { el.focus(); el.click() }), letGo: () => s.page.evaluate(() => window.letGo()),
    at: () => s.page.evaluate(() => ({ voyage: !document.querySelector('.journey').hidden, header: document.querySelector('header').innerText.replace(/\s+/g, ' '), opening: document.querySelectorAll('[data-opening]').length })) }
}
async function part(what, run) { try { await run() } catch (e) { check(what + ': could not go on', false, e.message.split('\n')[0]) } }
let browser

async function elsewhere(call) {
  for (const [way, slug, selector] of [['a link to the Voyage shown', 'reminders', LINK], ['a link to another Voyage', 'posters', LINK], ['another Voyage’s row', 'posters', row('posters')]])
    for (const last of [false, true]) await part(way, async () => {
      const s = await held(call)
      // The link stands in for one in a message, so it is pressed where it is, shown or not.
      await s.page.evaluate(slug => document.querySelector('main').insertAdjacentHTML('beforeend', `<button type="button" data-in-app="marlotte:voyage/${slug}">Voyage</button>`), slug)
      await s.press(selector)
      if (!last) await s.press('nav [data-place=home]')
      await s.letGo()
      const at = await s.at()
      if (last) check(`${call} held: ${way} opens when nothing was pressed after it`, at.voyage && at.header.includes(listed.find(x => x.slug === slug).title) && !at.opening, at)
      else check(`${call} held: ${way} still opening leaves the owner where they went since`, !at.voyage && !at.opening, at)
      await s.context.close()
    })
}

async function another(call) {
  for (const from of ['Home', 'a Voyage', 'a Mission']) for (const slugs of [['posters', 'invoices'], ['posters', 'invoices', 'timetable'], ['posters', 'invoices', 'posters']]) await part(`from ${from}`, async () => {
    const s = await held(call), last = listed.find(x => x.slug === slugs.at(-1)).title
    if (from !== 'Home') { await s.press(from === 'a Voyage' ? 'nav [data-journey-row]' : 'nav [data-rail-mission=studio]'); await s.letGo() }
    for (const slug of slugs) await s.press(row(slug))
    await s.letGo()
    const at = await s.at()
    check(`${call} held, from ${from}: of ${slugs.join(', ')} the last pressed opens`, at.voyage && at.header.includes(last) && !at.opening, at)
    await s.context.close()
  })
}

// What is said or answered while another Voyage opens belongs to the one it was pressed in.
async function between(call) {
  await part('between', async () => {
    const s = await held(call)
    await s.press('nav [data-journey-row]'); await s.letGo()
    const box = s.page.locator('[data-own-box] textarea >> visible=true')
    if (!await box.count()) await s.press('[data-beside]')
    await box.fill('About this one')
    await s.press(row('posters')); await s.press(row('invoices'))
    await box.press('Enter')
    await s.letGo()
    const sent = await s.page.evaluate(() => window.__press.own.filter(x => x.action === 'send').map(x => [x.text, x.about?.id]))
    check(`${call} held: a message sent while another opens names the Voyage it was written in`, JSON.stringify(sent) === '[["About this one","reminders"]]', sent)
    await s.context.close()
  })
  await part('an answer between', async () => {
    const s = await held(call)
    await s.press('nav [data-journey-row]'); await s.letGo()
    await s.press('[role=tablist] [data-view=sitting], [data-voyage-views] [data-view=sitting]')
    await s.press('#answer-ve_7-0')
    await s.press(row('posters'))
    await s.press('[data-sitting-action=answer][data-sitting=ve_7]')
    await s.letGo()
    const sent = await s.page.evaluate(() => window.__press.sent.map(x => x.target))
    check(`${call} held: an answer pressed while another opens names the question it stood under`, sent.join() === 've_7', sent)
    await s.context.close()
  })
}

async function slow(theme) {
  const s = await held('choose', theme), shown = () => s.page.locator(row('posters')).evaluate(el => +getComputedStyle(el, '::after').opacity)
  await s.press(row('posters'))
  const soon = await shown()
  await s.page.waitForTimeout(800)
  check(`${theme}: a row still opening shows it, and only once that takes a while`, soon === 0 && await shown() === 1 && (await s.at()).opening === 1, soon)
  if (shots) await s.page.screenshot({ path: path.join(shots, 'opening-' + theme + '.png') })
  await s.press(row('invoices'))
  check(`${theme}: the row pressed after it takes that over`, await s.page.locator('[data-opening]').evaluateAll(a => a.map(x => x.dataset.slug).join()) === 'invoices')
  await s.letGo()
  await s.context.close()
}

;(async () => {
  if (shots) fs.mkdirSync(shots)
  browser = await pw.chromium.launch({ executablePath: EXE, headless: true, args: ['--disable-background-networking'] })
  try {
    for (const call of ['choose', 'observe']) { await elsewhere(call); await another(call); await between(call) }
    for (const theme of ['fieldnotes', 'midnight']) await part('slow', () => slow(theme))
  } finally { await browser.close() }
  console.log(`${results.filter(Boolean).length}/${results.length} passed`)
  if (results.some(r => !r)) process.exitCode = 1
})()
