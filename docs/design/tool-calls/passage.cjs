// Presses the passage in index.html in headless Chromium. check.cjs has everything it shares with the log.
//   node docs/design/tool-calls/passage.cjs
const os = require('node:os'), path = require('node:path'), home = os.homedir()
const pw = require(process.env.PW_MODULE || home + '/.npm/_npx/9833c18b2d85bc59/node_modules/playwright')
const EXE = home + '/Library/Caches/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-mac-arm64/chrome-headless-shell'
const results = [], errors = [], check = (name, ok, seen) => { results.push(!!ok); console.log((ok ? 'PASS ' : 'FAIL ') + name + (ok ? '' : ' | ' + JSON.stringify(seen))) }
;(async () => {
  const browser = await pw.chromium.launch({ executablePath: EXE })
  const open = async (hash, width = 1440, height = 900) => { const p = await browser.newPage({ viewport: { width, height } }); p.on('pageerror', e => errors.push(e.stack)); await p.goto('file://' + path.join(__dirname, 'index.html') + '#look=passage&' + hash); await p.waitForTimeout(300); return p }
  const parts = [
    async () => {
      const p = await open('go=5&speed=20')
      await p.evaluate(() => { window.h = new Set(); window.lamps = 0; new MutationObserver(() => { const c = document.querySelector('[data-look]'); if (!c || c.getAnimations().length || c.hasAttribute('data-done')) return; h.add(c.offsetHeight); lamps = Math.max(lamps, c.querySelectorAll('[data-lamp]:not([data-light] *)').length) }).observe(document.querySelector('.thread'), { subtree: true, childList: true, attributes: true }) })
      await p.waitForFunction(() => turn.asking, null, { timeout: 45000 })
      await p.waitForTimeout(500); const s = await p.evaluate(() => [[...h], lamps, [...document.querySelectorAll('[data-here], [data-crews] button')].filter(x => !x.hidden && x.getBoundingClientRect().right > document.querySelector('[data-look]').getBoundingClientRect().right + 1).length, document.querySelectorAll('[data-spot]').length, turn.all?.().length, document.querySelector('[data-here]').innerText])
      check('one height all the way to the question', s[0].length === 1, s); check('one lantern', s[1] === 1, s); check('nothing runs off the chart', s[2] === 0, s); check('the lantern says it waits', /Waiting on you/.test(s[5]), s)
      await p.click('[data-act=allow]'); await p.waitForFunction(() => !turn.live, null, { timeout: 45000 }); await p.waitForTimeout(1500)
      const e = await p.evaluate(() => { const b = document.querySelector('[data-course]').getBoundingClientRect(), m = [...document.querySelectorAll('[data-spot]')].map(x => x.getBoundingClientRect()); return [m.length, Math.min(...m.map(r => r.left)) - b.left, b.right - Math.max(...m.map(r => r.right)), b.height, document.querySelector('[data-here]').hidden, document.querySelectorAll('[data-role]').length] })
      check('at the end the whole passage is in sight, and the lantern is put away', e[0] > 150 && e[1] >= 0 && e[2] >= 0 && e[3] < 100 && e[4] && e[5] === 1, e); await p.close()
    },
    async () => {
      const p = await open('go=lookout&speed=0'); await p.click('[data-crews] button:nth-child(2)'); await p.waitForTimeout(500); check('pressing the Lookout opens their work', /Same order, same number of tries/.test(await p.innerText('[data-found]')))
      await p.close(); const q = await open('go=end&speed=0'), at = await q.evaluate(() => { const c = turn.calls.find(c => c.kind === 'run' && turn.state(c) === 'fail'), r = document.querySelector('[data-course]').getBoundingClientRect(), s = card.trail.spots.get(c.id); return [r.left + s.x, r.top + s.y, c.of] })
      await q.mouse.move(at[0], at[1]); await q.waitForTimeout(100); const named = await q.innerText('[data-sum]'); await q.mouse.click(at[0], at[1]); await q.waitForTimeout(500); check('pointing at a mark names it, and a press opens it', named.includes(at[2]) && (await q.innerText('[data-found]')).includes(at[2]), [at, named])
      await q.focus('[data-course]'); await q.keyboard.press('Home'); await q.keyboard.press('ArrowRight'); check('the arrows go along the course', /^Read/.test(await q.getAttribute('[data-course]', 'aria-valuetext')) && await q.$$eval('[data-spot][data-at]', x => x.length) === 1); await q.close()
    },
    async () => {
      const p = await open('go=150&speed=4'); const b = await p.locator('[data-course]').boundingBox(); await p.mouse.move(b.x + 200, b.y + 60); await p.waitForTimeout(500); const cam = () => p.evaluate(() => document.querySelector('[data-cam]').style.transform), a = await cam(); await p.waitForTimeout(3000); check('the chart holds still under the pointer', a === await cam()); await p.mouse.move(5, 5); await p.waitForTimeout(400); check('and goes on when it leaves', a !== await cam()); await p.close()
      const q = await open('go=430&speed=20&reduce=on'); await q.evaluate(() => { turn.allowed = true }); await q.waitForFunction(() => !turn.live, null, { timeout: 45000 }); await q.waitForTimeout(100); check('with motion reduced the end is there at once', await q.evaluate(() => card.trail.z === 1 && document.getAnimations().length === 0)); await q.close()
      for (const path of ['lights', 'ribbon', 'stars']) { const r = await open('go=170&speed=20&path=' + path); await r.evaluate(() => { turn.allowed = true }); await r.waitForFunction(() => !turn.live, null, { timeout: 45000 }); await r.waitForTimeout(1300); check(`${path} plays to the end`, await r.evaluate(() => card.trail.z === 1 && !document.querySelector('[data-course]').innerHTML.includes('NaN')) && !errors.length, errors.slice(0, 1)); await r.close() }
      for (const [w, text] of [[390, 1], [390, 1.5], [768, 1.5]]) for (const at of ['lookout', 'ask', 'stopped', 'lost', 'quiet']) { const r = await open(`go=${at}&speed=0&text=${text}`, w, 844); check(`fits at ${w}, ${text}, ${at}`, await r.evaluate(() => document.querySelector('.scroll').scrollWidth <= document.querySelector('.scroll').clientWidth)); await r.close() }
    },
  ]
  await Promise.all(parts.map(go => go()))
  const p = await open('go=170&speed=1'), cdp = await p.context().newCDPSession(p); await cdp.send('Performance.enable'); const busy = async () => Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(m => [m.name, m.value])).TaskDuration, b0 = await busy(); await p.waitForTimeout(8000); console.log(`page work while it runs: ${((await busy() - b0) / 8 * 100).toFixed(1)}% of one core`)
  check('no errors', !errors.length, errors.slice(0, 2)); await browser.close(); console.log(`${results.filter(Boolean).length} of ${results.length}`); process.exit(results.every(Boolean) ? 0 : 1)
})().catch(e => { console.error(e); process.exit(1) })
