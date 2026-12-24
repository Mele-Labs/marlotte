// Development only. The place the owner goes to last stands: a link or a row still opening when they go somewhere
// else does not open on top of it. Headless Chromium against a staged renderer, the bridge a fake.
//
//   MARLOTTE_DIALOGUE_STAGE=<staged src> node workspace/tools/latest-press.cjs
//
// Prints one line per check and exits 1 if any fails.
const { open, showing, v, pw, EXE } = require('./mission-press.cjs')
const results = [], check = (what, ok, saw) => { results.push(!!ok); console.log((ok ? 'PASS ' : 'FAIL ') + what + (ok ? '' : ' — ' + JSON.stringify(saw))) }
const ROW = 'nav [role=treeitem][data-slug=posters]', LINK = '[data-in-app]'

// `last`: they go nowhere else, so it opens.
async function press(browser, way, slug, selector, last) {
  const { page, context } = await open(browser, { journal: showing([v('reminders', 'Remind students'), v('posters', 'Print the posters')], 'reminders') })
  try {
    page.setDefaultTimeout(4000)
    await page.locator(ROW).waitFor()
    await page.evaluate(slug => {
      document.querySelector('main').insertAdjacentHTML('beforeend', `<button type="button" data-in-app="marlotte:voyage/${slug}">Voyage</button>`)
      // Each look at the Engine waits until it is let go.
      const port = window.offlineVoyage, look = port.observe
      window.held = []
      port.observe = async () => { await new Promise(go => window.held.push(go)); return look() }
    }, slug)
    // The link stands in for one in a message, so it is pressed where it is, shown or not.
    await page.locator(selector).evaluate(el => el.click())
    if (!last) await page.locator('nav [data-place=conversations], nav [data-place=home]').first().click()
    await page.waitForFunction(() => window.held.length)
    await page.evaluate(async () => { for (let i = 0; i < 10; i++) { for (const go of window.held.splice(0)) go(); await new Promise(r => setTimeout(r, 20)) } })
    const at = await page.evaluate(() => ({ voyage: !document.querySelector('.journey').hidden, header: document.querySelector('header').innerText }))
    if (last) check(way + ' opens when nothing was pressed after it', at.voyage && at.header.includes(slug === 'posters' ? 'posters' : 'students'), at)
    else check(way + ' still opening leaves the owner where they went since', !at.voyage, at)
  } catch (e) { check(way + ': could not go on', false, e.message.split('\n')[0]) }
  await context.close()
}

;(async () => {
  const browser = await pw.chromium.launch({ executablePath: EXE, headless: true, args: ['--disable-background-networking'] })
  try {
    for (const last of [false, true]) {
      await press(browser, 'a link to the Voyage shown', 'reminders', LINK, last)
      await press(browser, 'a link to another Voyage', 'posters', LINK, last)
      await press(browser, 'another Voyage’s row', 'posters', ROW, last)
    }
  } finally { await browser.close() }
  console.log(`${results.filter(Boolean).length}/${results.length} passed`)
  if (results.some(r => !r)) process.exitCode = 1
})()
