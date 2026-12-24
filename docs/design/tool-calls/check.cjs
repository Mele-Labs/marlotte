// Presses every control of index.html in headless Chromium and says what happened. Nothing is shown on screen.
//   node docs/design/tool-calls/check.cjs [folder for pictures]
const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), home = os.homedir()
const pw = require(process.env.PW_MODULE || home + '/.npm/_npx/9833c18b2d85bc59/node_modules/playwright')
const EXE = home + '/Library/Caches/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-mac-arm64/chrome-headless-shell'
const shots = process.argv[2], results = []
const LOOK = 'log'
const check = (name, ok, seen) => { results.push(!!ok); console.log((ok ? 'PASS ' : 'FAIL ') + name + (ok ? '' : ' | ' + JSON.stringify(seen))) }
if (shots) fs.mkdirSync(shots, { recursive: true })
;(async () => {
  const browser = await pw.chromium.launch({ executablePath: EXE }), errors = []
  const open = async (hash, width = 1440, height = 900) => {
    const p = await browser.newPage({ viewport: { width, height } })
    p.on('pageerror', e => errors.push(e.stack)); p.on('request', r => { if (!/^(file|data):/.test(r.url())) errors.push('asked for ' + r.url()) })
    await p.goto('file://' + path.join(__dirname, 'index.html') + `#look=${LOOK}&` + hash); await p.waitForTimeout(250)
    p.shot = n => shots && p.screenshot({ path: path.join(shots, n + '.png') }); return p
  }
  const text = (p, s) => p.locator(s).first().innerText(), pick = (p, k, v) => p.click(`[data-pick=${k}] [data-v="${v}"]`)

  // Each part has pages of its own, so three go at once.
  const parts = [
  async () => { let p, seen
    p = await open('go=4&speed=20')
    await p.evaluate(() => { window.__h = new Set(); window.__one = 0; new MutationObserver(() => { const c = document.querySelector('[data-card]:not([data-few], [data-done])'); if (c && !c.getAnimations().length) { __h.add(c.offsetHeight); __one = Math.max(__one, document.querySelectorAll('[data-thread] [data-lamp], .thread [data-lamp]').length) } }).observe(document.querySelector('.thread'), { subtree: true, childList: true, characterData: true }) })
    await p.waitForFunction(() => turn.asking, null, { timeout: 60000 })
    seen = await p.evaluate(() => [[...__h], __one, document.querySelector('[data-trail]').scrollWidth <= document.querySelector('[data-trail]').clientWidth])
    check('the card keeps one height from its first call to the question', seen[0].length === 1, seen); check('one lantern moves, however many calls run', seen[1] === 1, seen); check('every mark fits the trail', seen[2])
    const t0 = await p.evaluate(() => turn.t); await p.waitForTimeout(600)
    check('time stands still while it waits on you', t0 === await p.evaluate(() => turn.t) && /Waiting on you/.test(await text(p, '[data-now] header')))
    check('the whole command is there to be read', (await text(p, '[data-ask] pre')).endsWith('--chart 12'))
    await p.shot('ask'); await p.click('[data-act=allow]'); await p.waitForTimeout(600)
    check('Allow once runs it', await p.evaluate(() => turn.t > 200 && !turn.asking && !document.querySelector('[data-ask]')))
    await p.hover('[data-now]'); await p.waitForFunction(() => !turn.live, null, { timeout: 60000 }); await p.waitForTimeout(500)
    seen = () => p.evaluate(() => [document.querySelector('[data-now]').hidden, document.querySelector('[data-role]')?.getBoundingClientRect().top, document.querySelector('[data-light] [data-lamp]').dataset.lamp, document.getAnimations().filter(a => a.effect.getTiming().iterations === Infinity).length, document.querySelector('[data-sum]').innerText])
    const held = await seen(); await p.mouse.move(5, 5); await p.waitForTimeout(700); const left = await seen()
    check('over, under the pointer: it says so, puts the lantern out and stays', !held[0] && held[2] === 'done' && held[3] === 0 && /^Worked for \d+:\d\d · 130 actions$/.test(held[4]), held); check('the answer doesn’t move when the pointer leaves', held[1] === left[1] && held[1] > 0, [held, left])
    await p.close()
  },
  async () => { let p, seen
    p = await open('go=ask'); await p.click('[data-act=deny]'); await pick(p, 'speed', '20'); await p.waitForFunction(() => !turn.live, null, { timeout: 40000 }); await p.waitForTimeout(600)
    seen = await p.innerText('.thread'); check('Deny is told, and the answer owns up to it', /Not allowed/.test(seen) && /because you said no/.test(seen) && !/41 ms/.test(seen), seen); await p.close()
  },
  async () => { let p, seen
    p = await open('go=96'); await p.click('[data-act=stop]'); await p.waitForTimeout(500); await p.mouse.move(5, 5); await p.waitForTimeout(400)
    check('Stop says so, with what was cut off', /^Stopped after/.test(await text(p, '[data-sum]')) && !(await p.$('[data-act=stop]')), await text(p, '[data-sum]')); await p.close()
  },
  async () => { let p, seen
    p = await open('go=lost&speed=0'); seen = await p.innerText('.thread'); check('after a restart it says what isn’t known', /Can’t tell if it finished/.test(seen) && /haven’t run anything again/.test(seen), seen); await p.shot('lost'); await p.close()
  },
  async () => { let p, seen
    p = await open('go=quiet&speed=0'); await p.click('[data-sum]'); await p.waitForTimeout(300); check('with no words between actions it says Working, and groups by kind', await text(p, '[data-now] strong') === 'Working' && /^Ran \d+/.test(await p.innerText('[data-list]'))); await p.shot('quiet'); await p.close()
  },
  async () => { let p, seen
    // The end of a turn, while something above it is read.
    p = await open('go=430&speed=4', 1440, 500); await p.evaluate(() => { turn.allowed = true }); await p.click('[data-sum]'); await p.waitForTimeout(300); await p.click('[data-group]:nth-child(7) [data-row]'); await p.waitForTimeout(300); await pick(p, 'speed', '20')
    const place = () => p.evaluate(() => document.querySelector('[data-group]:nth-child(7)').getBoundingClientRect().top), p0 = await place(); await p.waitForFunction(() => !turn.live, null, { timeout: 40000 }); await p.waitForTimeout(700)
    check('what is being read doesn’t move when the turn ends', p0 === await place(), [p0, await place()])
    seen = await p.evaluate(async () => { const s = document.querySelector('.scroll'), a = document.querySelector('[data-role]'); s.scrollTop = s.scrollHeight; await new Promise(r => setTimeout(r, 300)); return [document.querySelector('[data-now]').hidden, a.getBoundingClientRect().bottom <= s.getBoundingClientRect().bottom] }); check('out of sight it closes, and the answer stays in view', seen[1], seen)
    await p.close()
  },
  async () => { let p, seen
    p = await open('go=300&speed=4'); await p.fill('[data-composer] textarea', 'Also check the'); await p.waitForFunction(() => turn.asking); await p.waitForTimeout(200)
    check('a question keeps what he was writing, and the keyboard’s place', /What you were writing is kept/.test(await text(p, '[data-ask]')) && await p.evaluate(() => document.activeElement.tagName) === 'TEXTAREA'); await p.fill('[data-ask] textarea', 'Use the iPad'); await p.click('[data-act=instead]'); await p.waitForTimeout(300)
    check('and gives it back', await p.inputValue('[data-composer] textarea') === 'Also check the' && await p.evaluate(() => document.activeElement === document.querySelector('[data-composer] textarea'))); await p.close()
  },
  async () => { let p, seen
    p = await open('go=lookout&speed=0'); await p.click('[data-beside] li:nth-child(2) button'); await p.waitForTimeout(400); check('the Lookout’s line opens their place in the list', /Same order, same number of tries/.test(await p.innerText('[data-found]')))
    await p.click('[data-act=stop]'); await p.waitForTimeout(300); await p.click('[data-sum]'); await p.waitForTimeout(500); seen = await p.innerText('[data-after]'); check('Stop names what it cut off, first', /^Engineer was on[^]*Cut off[^]*Run every chart test\s+Cut off/.test(seen), seen); await p.close()
  },
  async () => { let p, seen
    // Only the conversation scrolls, so the question's buttons are always there to press.
    for (const [w, h, more] of [[1440, 600, ''], [1000, 900, '&text=1.5'], [1440, 900, '']]) {
      p = await open('go=ask&speed=0' + more, w, h); await p.click('[data-sum]'); await p.waitForTimeout(300); for (const b of (await p.$$('[data-group] > [data-row]')).slice(0, 2)) await b.evaluate(x => x.click()); await p.waitForTimeout(300)
      seen = await p.evaluate(() => { const s = document.querySelector('.scroll'); return [document.documentElement.scrollHeight <= innerHeight, document.querySelector('[data-act=allow]').getBoundingClientRect().bottom <= innerHeight, s.scrollHeight > s.clientHeight] })
      check(`Allow once is in the window at ${w} by ${h}${more}`, seen.every(Boolean), seen); await p.close()
    }
  },
  async () => { let p, seen
    const place = () => p.evaluate(() => document.querySelector('[data-group]:nth-child(7)').getBoundingClientRect().top)
    // Reading at the very end of an open list as the answer comes.
    p = await open('go=430&speed=4'); await p.evaluate(() => { turn.allowed = true }); await p.click('[data-sum]'); await p.waitForTimeout(300); await p.click('[data-group]:nth-child(7) [data-row]'); await p.waitForTimeout(300); await pick(p, 'speed', '20'); await p.waitForFunction(() => turn.t > 545)
    await p.evaluate(() => { const s = document.querySelector('.scroll'); s.scrollTop = s.scrollHeight }); await p.waitForTimeout(50); const e0 = await place(); await p.waitForFunction(() => !turn.live && document.querySelector('[data-role]'), null, { timeout: 40000 }); await p.waitForTimeout(700)
    check('the answer doesn’t push away what is read at the end of the list', e0 === await place(), [e0, await place()]); await p.close()
  },
  async () => { let p, seen
    // Large letters on a phone.
    for (const at of ['ask', 'lookout', 'test']) { p = await open(`go=${at}&speed=0&text=1.5`, 390, 844); seen = await p.evaluate(() => { const h = document.querySelector('[data-now] strong'), log = document.querySelector('[data-log]').getBoundingClientRect(); return [h.scrollHeight - h.clientHeight, [...document.querySelectorAll('[data-log] > li')].map(x => x.getBoundingClientRect()).filter(b => b.bottom > log.top + 1 && b.top < log.top - 1).length] }); check(`the heading reads whole on a phone at 150%, ${at}`, seen[0] <= 1 && !seen[1], seen); await p.shot('phone-big-' + at); await p.close() }
  },
  async () => { let p, seen
    // How well a mark stands out from what it is on.
    for (const theme of ['midnight', 'fieldnotes']) {
      p = await open(`go=ask&speed=0&theme=${theme}`)
      seen = await p.evaluate(() => { const c = document.createElement('canvas').getContext('2d', { willReadFrequently: true }), px = col => { c.fillStyle = col; c.fillRect(0, 0, 1, 1); return [...c.getImageData(0, 0, 1, 1).data].slice(0, 3) }, lum = col => { const [r, g, b] = px(col).map(v => (v /= 255) <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); return .2126 * r + .7152 * g + .0722 * b }
        const on = lum(getComputedStyle(document.querySelector('[data-card]')).backgroundColor), ratio = col => { const l = lum(col); return +((Math.max(l, on) + .05) / (Math.min(l, on) + .05)).toFixed(2) }, css = (s, k) => getComputedStyle(document.querySelector(s))[k]
        return { done: ratio(css('[data-call][data-is=ok]', 'backgroundColor')), running: ratio(css('[data-call][data-is=run]', 'outlineColor')), waiting: ratio(css('[data-call][data-is=wait]', 'outlineColor')) } })
      check(`marks stand out in ${theme}`, Object.values(seen).every(x => x >= 3), seen); await p.close()
    }
  },
  async () => { let p, seen
    p = await open('go=0&speed=1'); seen = await p.evaluate(() => new Promise(done => { const all = [], t = performance.now(), go = () => { const c = document.querySelector('[data-card]'); all.push(c?.offsetHeight ?? 0); performance.now() - t < 9000 ? requestAnimationFrame(go) : done(all) }; go() }))
    check('it grows into the card, in steps', Math.max(...seen.map((h, i) => i && seen[i - 1] ? Math.abs(h - seen[i - 1]) : 0)) < 120, [...new Set(seen)]); await p.close()
  },
  async () => { let p, seen
    // Reading while it works.
    p = await open('go=150&speed=4'); await p.click('[data-sum]'); await p.waitForTimeout(300); await p.click('[data-group] [data-row]'); await p.waitForTimeout(400)
    const top = () => p.evaluate(() => document.querySelector('[data-group] [data-item]').getBoundingClientRect().top), was = await top(), n = await p.evaluate(() => turn.begun().length); await p.waitForTimeout(6000)
    seen = [was, await top(), n, await p.evaluate(() => turn.begun().length)]; check('what is being read stays put while more calls arrive', seen[0] === seen[1] && seen[3] > n, seen)
    await p.close()
  },
  async () => { let p, seen
    p = await open('go=96&speed=20'); await p.hover('[data-trail] > :nth-child(4)'); await p.waitForTimeout(100)
    seen = [await text(p, '[data-sum]'), await p.evaluate(() => document.querySelectorAll('[data-call]').length)]; await p.waitForTimeout(1500)
    check('pointing at a mark names it, and holds the trail still', /^Read/.test(seen[0]) && seen[1] === await p.evaluate(() => document.querySelectorAll('[data-call]').length) && seen[0] === await text(p, '[data-sum]'), seen)
    await p.close()
  },
  async () => { let p, seen
    p = await open('go=end&speed=0')
    await p.focus('[data-trail]'); await p.keyboard.press('Home'); await p.keyboard.press('ArrowRight')
    seen = await p.getAttribute('[data-trail]', 'aria-valuetext'); await p.keyboard.press('Enter'); await p.waitForTimeout(400)
    check('the arrows go along the trail, and Return opens that call', /^Read/.test(seen) && await p.evaluate(() => document.activeElement.getAttribute('aria-expanded') === 'true' && !!document.activeElement.closest('[data-found]')), seen)
    await p.click('[data-sum]'); await p.waitForTimeout(350); check('the count closes it again', await p.evaluate(() => document.querySelector('[data-list]').hidden))
    await p.evaluate(() => card.go(turn.calls.find(c => c.asks))); await p.click('[data-do=whole]')
    check('all the output opens in place, at its end', await p.evaluate(() => { const x = document.querySelector('[data-long]'); return x.textContent.split('\n').length === 3415 && x.scrollTop > 1000 })); await p.shot('output')
    await p.evaluate(() => card.go(turn.calls.find(c => c.who)))
    // Every fold there is, opened and closed, crew inside crew included.
    let folds = 0; for (;;) { const b = await p.$('[data-list] [data-do=fold][aria-expanded=false]'); if (!b) break; await b.evaluate(x => { const go = Element.prototype.animate; Element.prototype.animate = function (f, o) { return go.call(this, f, { ...o, duration: 0 }) }; x.click(); Element.prototype.animate = go }); folds++; if (folds > 600) break }
    check(`all ${folds} folds open`, folds > 150 && folds < 600, folds); seen = await p.innerText('.thread')
    check('the Lookout’s work is there, inside the Engineer’s', /Nothing was lost in 212 cases/.test(seen)); check('no words are cut with dots', !/…|undefined|NaN/.test(seen), seen.match(/.{20}(…|undefined|NaN).{0,20}/))
    for (const b of (await p.$$('[data-group] > [data-row]')).slice(0, 3)) await b.evaluate(x => x.click()); await p.waitForTimeout(400)
    await pick(p, 'by', 'kind'); seen = await p.innerText('[data-list]'); check('the groups can go by kind', /^Ran 17 commands\s+1 failed, then worked|^Ran 17 commands/.test(seen) && /Changed \d+ files/.test(seen), seen.slice(0, 80)); await pick(p, 'by', 'said')
    await pick(p, 'theme', 'fieldnotes'); check('both themes', await p.evaluate(() => document.documentElement.dataset.theme === 'fieldnotes'))
    for (const at of ['4', '96', 'lookout', 'test', 'ask', 'quiet', 'end', 'stopped', 'lost']) await pick(p, 'go', at)
    await pick(p, 'go', 'end'); await p.click('[data-after] [data-key=files]'); await p.waitForTimeout(300); check('the changed files open', await p.$$eval('[data-after] [data-body] [data-item]', x => x.length) > 20)
    await p.close()
  },
  async () => { let p, seen
    p = await open('go=lookout&speed=4&reduce=on'); await p.waitForTimeout(1200)
    check('with motion reduced nothing moves, and it says the same', await p.evaluate(() => document.getAnimations().length) === 0 && /Lookout/.test(await p.innerText('.thread')), await p.evaluate(() => document.getAnimations().length))
    await pick(p, 'reduce', 'off'); await pick(p, 'show', 'one'); await p.waitForTimeout(1500); check('one short call is one line while it runs', await p.$('[data-few] [data-lamp=run]')); await p.waitForTimeout(3500); check('and one line after', /212 charts/.test(await p.innerText('.thread')) && !(await p.$('[data-trail]')))
    await p.click('[data-few] [data-row]'); await p.waitForTimeout(300); check('which opens', /sqlite3/.test(await p.innerText('.thread')))
    await pick(p, 'show', 'kinds'); check('every kind and state', await p.$$eval('[data-sheet] [data-item]', x => x.length) === 22); for (const b of await p.$$('[data-sheet] [data-do=fold]')) await b.click(); await p.waitForTimeout(400); check('each opens', !/undefined|NaN/.test(await p.innerText('.thread')))
    await p.close()
  },
  async () => { let p, seen
    for (const [w, theme] of [[1440, 'fieldnotes'], [768, 'midnight'], [390, 'fieldnotes'], [390, 'midnight']]) for (const at of ['lookout', 'ask', 'end']) {
      p = await open(`go=${at}&speed=0&theme=${theme}`, w, w < 500 ? 844 : 900); if (at === 'end') { await p.click('[data-sum]'); await p.waitForTimeout(300) }
      check(`fits at ${w}, ${theme}, ${at}`, await p.evaluate(() => { const m = document.querySelector('.scroll'); return m.scrollWidth <= m.clientWidth && [...document.querySelectorAll('.thread *')].every(x => x.getBoundingClientRect().right <= innerWidth + 1 || x.closest('pre, [data-words]')) })); await p.shot(`${at}-${theme}-${w}`); await p.close()
    }
  },
  async () => { let p, seen
    for (const w of [1440, 768, 390]) for (const at of ['lookout', 'end']) {
      p = await open(`go=${at}&speed=0&text=1.5`, w); if (at === 'end') { await p.click('[data-sum]'); await p.waitForTimeout(300) }
      seen = await p.evaluate(() => [...document.querySelectorAll('[data-group] [data-words], [data-stage] button')].filter(x => x.offsetWidth < 150 || x.scrollHeight > x.clientHeight + 1).map(x => [x.innerText, x.offsetWidth, x.scrollHeight, x.clientHeight])); check(`text at 150% fits at ${w}, ${at}`, !seen.length, seen); await p.shot(`big-${at}-${w}`); await p.close()
    }
  },
  ]
  await Promise.all([0, 1, 2].map(async () => { for (let go; (go = parts.shift());) await go() }))

  // Alone, so the reading is the page's own.
  let p = await open('go=170&speed=1'); const cdp = await p.context().newCDPSession(p); await cdp.send('Performance.enable')
  const busy = async () => Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(m => [m.name, m.value])).TaskDuration, b0 = await busy(); await p.waitForTimeout(8000)
  console.log(`page work while a turn of 130 runs: ${((await busy() - b0) / 8 * 100).toFixed(1)}% of one core`); await p.close()
  check('no errors, and nothing asked of the network', !errors.length, errors); await browser.close()
  console.log(`${results.filter(Boolean).length} of ${results.length}`); process.exit(results.every(Boolean) ? 0 : 1)
})().catch(e => { console.error(e); process.exit(1) })
