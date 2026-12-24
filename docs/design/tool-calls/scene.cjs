// Presses the ship in index.html in headless Chromium. check.cjs has everything it shares with the log.
//   node docs/design/tool-calls/scene.cjs
const os = require('node:os'), path = require('node:path'), home = os.homedir()
const pw = require(process.env.PW_MODULE || home + '/.npm/_npx/9833c18b2d85bc59/node_modules/playwright')
const EXE = home + '/Library/Caches/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-mac-arm64/chrome-headless-shell'
const results = [], errors = [], check = (name, ok, seen) => { results.push(!!ok); console.log((ok ? 'PASS ' : 'FAIL ') + name + (ok ? '' : ' | ' + JSON.stringify(seen))) }
;(async () => {
  const browser = await pw.chromium.launch({ executablePath: EXE })
  const open = async (hash, width = 1440, height = 900) => { const p = await browser.newPage({ viewport: { width, height } }); p.on('pageerror', e => errors.push(e.stack)); await p.goto('file://' + path.join(__dirname, 'index.html') + '#look=sail&' + hash); await p.waitForTimeout(300); return p }
  await Promise.all([
    async () => {
      const p = await open('go=5&speed=20')
      await p.evaluate(() => { window.h = new Set(); window.lamps = 0; new MutationObserver(() => { const c = document.querySelector('[data-look]'); if (!c || c.getAnimations({ subtree: true }).some(a => a.effect.getKeyframes().some(k => k.height)) || c.hasAttribute('data-done')) return; h.add(c.offsetHeight); lamps = Math.max(lamps, c.querySelectorAll('[data-scene] [data-lamp]').length) }).observe(document.querySelector('.thread'), { subtree: true, childList: true, attributes: true }) })
      await p.waitForFunction(() => turn.asking, null, { timeout: 45000 }); await p.waitForTimeout(1300); const s = await p.evaluate(() => [[...h], lamps, document.querySelector('[data-card]').innerText])
      check('two heights and no more: with crew out, and without', s[0].length === 2 && Math.max(...s[0]) < 150, s); check('one lantern', s[1] === 1, s); check('it says it waits', /Waiting on you/.test(s[2]), s)
      const still = () => p.evaluate(() => [document.querySelector('[data-goes]').getBoundingClientRect().left, document.querySelector('[data-ship]').getAnimations().length]), a = await still(); await p.waitForTimeout(800); check('while it waits the sea is still', String(a) === String(await still()) && a[1] === 0, a)
      await p.click('[data-act=allow]'); await p.waitForFunction(() => !turn.live, null, { timeout: 45000 }); await p.waitForTimeout(700); check('done, the scene is put away and the answer is there', await p.evaluate(() => document.querySelector('[data-now]').hidden && !!document.querySelector('[data-role]'))); await p.close()
    },
    async () => {
      const p = await open('go=lookout&speed=0'); await p.click('[data-hand]:nth-child(2)'); await p.waitForTimeout(500); check('pressing the Lookout opens their work', /Same order, same number of tries/.test(await p.innerText('[data-found]'))); await p.close()
      const q = await open('go=test&speed=0'); await q.click('[data-text] [data-say]'); await q.waitForTimeout(500); check('pressing what it is doing opens it', /Run every chart test/.test(await q.innerText('[data-found]'))); await q.close()
      const r = await open('go=lookout&speed=4&reduce=on'); await r.waitForTimeout(2500); check('with motion reduced nothing moves', await r.evaluate(() => document.getAnimations().length === 0)); await r.close()
    },
    async () => {
      const seen = new Set(); for (const whose of ['offline', 'tides', 'space', 'forest', 'ship']) for (const theme of ['midnight', 'fieldnotes']) { const p = await open(`go=96&speed=0&whose=${whose}&theme=${theme}`); seen.add(await p.evaluate(() => document.querySelector('[data-picture]').innerHTML.replace(/ml-voyage-\d+/g, ''))); await p.close() } check('five ships in two themes are ten pictures', seen.size === 10, seen.size)
      const p = await open('go=nine&speed=0'), n = await p.evaluate(() => [document.querySelectorAll('[data-hand]:not([hidden])').length, document.querySelector('[data-more]')?.textContent]); check('nine crew are all counted', n[0] + parseInt(n[1]) === 9, n)
      await p.click('[data-more]'); await p.waitForTimeout(400); check('and the rest are one press away', await p.evaluate(() => !document.querySelector('[data-list]').hidden)); await p.close()
    },
    async () => {
      const p = await open('go=lookout&speed=0&says=less'), s = await p.evaluate(() => [document.querySelector('[data-say]').innerText, document.querySelector('[data-crew]').innerText, document.querySelectorAll('[data-crew] img').length]); check('with no words of its own, a command is shown as it is', /^npx vitest run/.test(s[0]), s); check('a helper with no name is a helper, and Marlotte’s crew keep theirs', /Engineer/.test(s[1]) && /Helper/.test(s[1]) && s[2] === 1, s); await p.close()
      const q = await open('go=end&speed=0&says=less'), t = await q.evaluate(() => document.querySelector('[data-card]').innerText); check('changes to several files at once are all counted', /Changed 24 files/.test(t), t); await q.click('[data-sum]'); await q.waitForTimeout(400); for (const b of await q.$$('[data-group] > [data-row]')) await b.click(); await q.waitForTimeout(400); check('and nothing on it is empty', !/undefined|NaN/.test(await q.innerText('[data-card]'))); await q.close()
    },
    async () => { for (const [w, text] of [[1440, 1.5], [768, 1], [390, 1], [390, 1.5]]) for (const at of ['lookout', 'five', 'nine', 'ask', 'stopped']) { const r = await open(`go=${at}&speed=0&text=${text}`, w, 844), s = await r.evaluate(() => { const c = document.querySelector('[data-scene]')?.closest('[data-card]').getBoundingClientRect(); return [document.querySelector('.scroll').scrollWidth <= document.querySelector('.scroll').clientWidth, ...(c?.height ? [...document.querySelectorAll('[data-hand]:not([hidden]), [data-more], [data-told], [data-text] > *, [data-sum]')].map(x => x.getBoundingClientRect()).filter(b => b.height).map(b => b.right <= c.right + 1 && b.bottom <= c.bottom + 1 && b.width > 20) : [])] }); check(`fits at ${w}, ${text}, ${at}`, s.every(Boolean), s); await r.close() } },
  ].map(go => go()))
  const p = await open('go=170&speed=1'), cdp = await p.context().newCDPSession(p); await cdp.send('Performance.enable'); const busy = async () => Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(m => [m.name, m.value])).TaskDuration, b0 = await busy(); await p.waitForTimeout(6000); console.log(`page work while it runs: ${((await busy() - b0) / 6 * 100).toFixed(1)}% of one core`)
  check('no errors', !errors.length, errors.slice(0, 2)); await browser.close(); console.log(`${results.filter(Boolean).length} of ${results.length}`); process.exit(results.every(Boolean) ? 0 : 1)
})().catch(e => { console.error(e); process.exit(1) })
