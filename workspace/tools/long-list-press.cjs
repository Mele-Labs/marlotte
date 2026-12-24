// Development only. A part of mission-press.cjs, which runs it: what he presses while 200 Voyages load.
const os = require('node:os')
exports.longList = async ({ openFull, journal, v, check, until, goHome, pressed }) => {
  const many = Array.from({ length: 200 }, (_, i) => v('load-' + i, 'Loading Voyage ' + i, 'ship', { started: true }))
  const { page, context } = await openFull({ journal: journal(many) })
  await page.locator('#rail-mission-example-alpha [data-journey-row]').click(); await until(page, 'journal-title')
  // Each Voyage in turn says who has a step of it, then no one, 35 ms apart.
  await page.evaluate(() => { let i = 0
    window.__load = setInterval(() => { const p = window.__press, n = i++, at = 1 + n % 200
      p.change({ ...p.journal, voyages: p.journal.voyages.map((v, j) => j === at ? { ...v, inHand: Math.floor(n / 200) % 2 ? undefined : [{ role: 'crew-' + n }] } : v) }) }, 35) })
  const press = async (sel, hold = 70) => { const [x, y] = await page.evaluate(sel => { const r = document.querySelector(sel).getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] }, sel); await page.mouse.move(x, y); await page.mouse.down(); await page.waitForTimeout(hold); await page.mouse.up() }
  // Whether a press opens it, however late, and how long that takes after the release.
  const opens = async sel => { const from = Date.now(); return await page.waitForSelector(sel + ' >> visible=true', { timeout: 8000 }).then(() => true, () => false) && Date.now() - from }
  // How late is the app's only while the Mac has a processor to spare. Busier than that it is said, and not judged.
  const soon = (name, times) => {
    const [load] = os.loadavg(), late = times.toSorted((a, b) => a - b)[times.length >> 1], said = `${late} ms, the middle of ${times.length}, at a load of ${load.toFixed(0)}`
    if (load > os.cpus().length) return console.log(`NOTE ${name}: not judged, ${said}`)
    check(`${name} within 400 ms`, late <= 400, said)
  }
  await page.waitForSelector('[data-open-step=s2] >> visible=true')
  const steps = [], voyages = []
  let landed = 0
  for (let i = 0; i < 20; i++) {
    await press('[data-open-step=s2]')
    const opened = await opens('[data-view=step]')
    if (opened !== false) { landed++; steps.push(opened); await page.evaluate(() => document.querySelector('header [data-crumb]').click()); await page.waitForSelector('[data-open-step=s2] >> visible=true') }
  }
  check('every press on a step lands while 200 Voyages load', landed === 20, landed)
  soon('and opens it', steps)
  await page.locator('[data-open-step=s3]').first().focus()
  await page.keyboard.down('Space'); await page.waitForTimeout(120); await page.keyboard.up('Space')
  check('and one with the keyboard', await opens('[data-view=step]') !== false)
  await goHome(page)
  let homes = 0
  for (let i = 0; i < 10; i++) {
    await press('#home-continue')
    const opened = await opens('[data-journal=ready]')
    if (opened !== false) { homes++; voyages.push(opened); await goHome(page) }
  }
  check('and on a Voyage on Home', homes === 10, homes)
  soon('and opens that', voyages)
  await page.evaluate(() => { document.querySelector('#home-continue').dataset.probe = 'same' }); await page.waitForTimeout(400)
  check('and what stands on Home stays the same while others start work', await page.evaluate(() => document.querySelector('#home-continue').dataset.probe === 'same'))
  const told = () => page.evaluate(() => { const li = [...document.querySelectorAll('[data-voyage-row]')]; return li.filter(x => x.innerText.includes('Activity unknown')).length })
  await page.mouse.move(700, 700); await page.mouse.down(); await page.waitForTimeout(100)
  const held = await told(); await page.waitForTimeout(400)
  const still = await told(); await page.mouse.up(); await page.waitForTimeout(300)
  check('a held press waits for the news, and has it on release', held === still && await told() !== still, [held, still, await told()])
  check('no errors', !(await pressed(page)).errors.length, (await pressed(page)).errors)
  await context.close()
}
