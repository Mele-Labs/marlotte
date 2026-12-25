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
  // Every press opens what was pressed, however busy the Mac: ten seconds without it is a press lost, or a page that hangs.
  const opens = async (title, name) => { const from = Date.now(); return await page.waitForSelector(`${title}:text-is("${name}") >> visible=true`, { timeout: 10_000 }).then(() => Date.now() - from, () => undefined) }
  // How soon is judged only below three quarters of the Mac's processors. Above that the times are its other work: they are printed, and pass nothing.
  const soon = (name, times) => {
    const [load] = os.loadavg(), most = os.cpus().length * .75, said = `${times.join(', ')} ms at a load of ${load.toFixed(1)}`
    if (load >= most) return console.log(`NOTE ${name} within 400 ms: not judged at a load of ${most} or more. ${said}`)
    check(`${name} within 400 ms`, times.every(ms => ms <= 400), said)
  }
  await page.waitForSelector('[data-open-step=s2] >> visible=true')
  const { voyage, steps: [, second, third] } = await page.evaluate(() => window.__press.journal), steps = [], voyages = []
  for (let i = 0; i < 20; i++) {
    await press('[data-open-step=s2]')
    const ms = await opens('[data-view=step] #step-title', second.title)
    if (ms !== undefined) steps.push(ms)
    await page.evaluate(() => document.querySelector('header [data-crumb]')?.click()); await page.waitForSelector('[data-open-step=s2] >> visible=true')
  }
  check('every press on a step lands while 200 Voyages load', steps.length === 20, steps)
  soon('and opens it', steps)
  await page.locator('[data-open-step=s3]').first().focus()
  await page.keyboard.down('Space'); await page.waitForTimeout(120); await page.keyboard.up('Space')
  check('and one with the keyboard', await opens('[data-view=step] #step-title', third.title) !== undefined)
  await goHome(page)
  for (let i = 0; i < 10; i++) {
    await press('#home-continue')
    const ms = await opens('[data-journal=ready]:not([data-view]) #journal-title', voyage.title)
    if (ms !== undefined) voyages.push(ms)
    await goHome(page)
  }
  check('and on a Voyage on Home', voyages.length === 10, voyages)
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
// What opening with 200 Voyages takes is counted in times the whole page is restyled, so a busy Mac changes nothing. It
// is styled as it is drawn, and Home once more when its arrangement has been read and it is shown. Without the pictures,
// which are nearly all of it, that second one took about 40 ms.
exports.opening = async ({ launch, openFull, journal, v, check }) => {
  const browser = await launch(), many = Array.from({ length: 200 }, (_, i) => v('load-' + i, 'Loading Voyage ' + i, 'ship', { started: true }))
  try {
    await browser.startTracing(undefined, { categories: ['devtools.timeline'] })
    const { page } = await openFull({ journal: journal(many) }, browser)
    await page.waitForTimeout(500)
    const styled = JSON.parse(await browser.stopTracing()).traceEvents.filter(x => x.name === 'UpdateLayoutTree' && x.args.elementCount).map(x => x.args.elementCount)
    // The page is what isn't a card's picture. Counted against the largest of them instead, two that fall together hide a third.
    const [all, without] = await page.evaluate(() => { const n = x => document.querySelectorAll(x).length; return [n('*'), n('*') - n('[data-voyage-row] .life *')] })
    const most = Math.max(...styled), whole = styled.filter(n => n >= without)
    check('opening with 200 Voyages restyles the whole page twice at most', styled.length > 0 && whole.length <= 2, [whole, without])
    check('and not the pictures far from the window', most < all, [most, all])
    // A card is never in the window without its picture, read just after each frame of a scroll.
    const seen = await page.evaluate(async () => {
      const main = document.querySelector('main'), box = main.getBoundingClientRect(), pictures = [...main.querySelectorAll('[data-voyage-row] [data-life]')], high = main.scrollHeight
      let shown = 0, bare = 0, jumped = 0
      for (let i = 0; i < 40; i++) {
        main.scrollTop += 200
        await new Promise(done => requestAnimationFrame(() => { const c = new MessageChannel(); c.port1.onmessage = done; c.port2.postMessage(0) }))
        if (main.scrollHeight !== high) jumped++
        for (const x of pictures) {
          const r = x.getBoundingClientRect()
          if (r.bottom <= box.top || r.top >= box.bottom) continue
          shown++; if (!x.firstElementChild?.checkVisibility({ contentVisibilityAuto: true })) bare++
        }
      }
      return { shown, bare, jumped }
    })
    check('scrolling shows no card without its picture, and the page keeps its height', seen.shown > 40 && !seen.bare && !seen.jumped, seen)
  } finally { await browser.close() }
}
if (require.main === module) { console.error('This is a part of mission-press.cjs, which runs it.'); process.exit(1) }
