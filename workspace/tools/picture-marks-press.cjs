// Development only. A picture in a conversation or in the message box, opened large, drawn on and sent back. Pressed in
// headless Chromium against a staged renderer. First mate is a stand-in that says nothing, and nothing is sent anywhere.
//
//   MARLOTTE_DIALOGUE_STAGE=<staged src> node workspace/tools/picture-marks-press.cjs [folder for pictures]
//
// Stage as crew-press.cjs says. Prints one line per check and exits 1 if any fails.
const fs = require('node:fs'), path = require('node:path'), { ended } = require('./ending.cjs')
const { open, crew, pw, EXE } = require('./mission-press.cjs')
const shots = process.argv[2], results = []
if (shots) fs.mkdirSync(shots, { recursive: true })
const check = (what, ok, saw) => { results.push(!!ok); console.log((ok ? 'PASS ' : 'FAIL ') + what + (ok ? '' : ' | ' + JSON.stringify(saw))) }
const theirs = { ...crew, roles: crew.roles.map(r => r.name === 'first-mate' ? { ...r, own: true, status: 'idle', thread: [{ kind: 'role', text: 'Here it is.', at: r.since }] } : r) }
const standIn = () => {
  const p = window.__press, own = window.offlineVoyage.crew.own, m = p.mate
  p.files = []
  own.draft.picture = async src => { if (p.unkept) return false; p.files.push(src); return String(p.files.length).padStart(64, '0') }
  own.act = async r => {
    if (r.action !== 'send') return { ok: true }
    p.own.push(r)
    const id = 'n' + (m.items.length + 1)
    m.items.push({ id, at: new Date().toISOString(), rev: ++m.rev, kind: 'you', text: r.text, pictures: r.pictures.map(x => x.name), images: r.pictures.map(x => p.files[+x.file - 1]) })
    m.order.push(id); m.rev++; p.tell('own')
    return { ok: true, id }
  }
}
;(async () => {
  const browser = await pw.chromium.launch({ executablePath: EXE, headless: true, args: ['--disable-background-networking'] })
  // A screen of the app itself, as someone would send one.
  const first = await open(browser, { width: 390, height: 844, theme: 'fieldnotes', crew: theirs })
  await first.page.locator('#home-crew-first-mate').waitFor()
  const screen = 'data:image/png;base64,' + (await first.page.screenshot()).toString('base64')
  await first.context.close()

  async function start({ width, theme, own }) {
    const { page, context } = await open(browser, { width, height: width < 500 ? 844 : 900, theme, crew: theirs, own: own ?? [{ kind: 'you', text: 'Here is Home on my phone.', images: [screen], pictures: ['Home.png'] }, { kind: 'role', text: 'I see it. What should change?' }] })
    await page.evaluate(standIn)
    await page.locator('#home-crew-first-mate').click(); await page.locator('[data-home-whole]').click()
    await page.waitForFunction(() => document.activeElement?.closest('section.crew [data-own-box]'))
    const at = `${width} ${theme}`, layer = page.locator('[data-mark-picture]'), canvas = layer.locator('canvas'), line = layer.locator('textarea'), box = page.locator('[data-own=first-mate] [data-own-box]')
    return { page, context, at, layer, canvas, line, box, thumbs: box.locator('[data-own-piece=picture]'), said: page.locator('[data-own=first-mate] [data-own-item=you] [data-own-picture-open]'),
      act: what => layer.locator(`[data-mark-act=${what}]`), rest: (ms = 350) => page.waitForTimeout(ms), sent: () => page.evaluate(() => window.__press.own.filter(r => r.action === 'send')),
      shot: name => shots && page.screenshot({ path: path.join(shots, `${width}-${theme}-${name}.png`) }),
      // A ring by hand, from its middle and its size, as parts of the picture.
      async ring(x, y, rx, ry) {
        const b = await canvas.boundingBox()
        for (let n = 0; n <= 34; n++) { const a = -2 + n / 32 * 6.5, wob = 1 + .04 * Math.sin(n * 1.7); await page.mouse.move(b.x + b.width * (x + rx * wob * Math.cos(a)), b.y + b.height * (y + ry * wob * Math.sin(a))); if (!n) await page.mouse.down() }
        await page.mouse.up()
      } }
  }
  // How much of a picture is the pen's own color.
  const pink = (page, src) => page.evaluate(async src => { const i = new Image(); i.src = src; await i.decode(); const c = document.createElement('canvas'); c.width = i.naturalWidth; c.height = i.naturalHeight; const x = c.getContext('2d'); x.drawImage(i, 0, 0); const d = x.getImageData(0, 0, c.width, c.height).data; let n = 0; for (let k = 0; k < d.length; k += 4) if (d[k] > 240 && Math.abs(d[k + 1] - 46) < 14 && Math.abs(d[k + 2] - 116) < 14) n++; return [n, c.width, c.height] }, src)

  for (const [width, theme] of [[390, 'midnight'], [390, 'fieldnotes'], [1440, 'midnight'], [1440, 'fieldnotes']]) try {
    const s = await start({ width, theme })
    await s.shot('1-conversation')
    await s.said.click(); await s.canvas.waitFor(); await s.rest()
    await s.shot('2-open')
    const seen = await s.canvas.boundingBox(), view = s.page.viewportSize()
    check(`it opens large and whole, ${s.at}`, seen.x >= 0 && seen.y >= 44 && seen.x + seen.width <= width && seen.y + seen.height < view.height - 60 && seen.height > view.height * .6, seen)
    check(`only opened, nothing is added to the message, ${s.at}`, await s.thumbs.count() === 0)
    await s.canvas.click(); await s.rest()
    check(`a tap marks nothing, ${s.at}`, await s.act('undo').isHidden() && await s.thumbs.count() === 0)
    await s.ring(.22, .475, .19, .032); await s.rest()
    check(`the first line shows Undo and Clear, ${s.at}`, await s.act('undo').isVisible() && await s.act('clear').isVisible())
    check(`it is in the message as soon as it is drawn, ${s.at}`, await s.thumbs.count() === 1 && await s.page.evaluate(() => window.__press.drafted.pictures?.length === 1), await s.page.evaluate(() => window.__press.drafted))
    check(`where the mark is, is said, ${s.at}`, /^Home\.png, marked left$/.test(await s.canvas.getAttribute('aria-label')) && await s.layer.locator('[data-mark-count]').innerText() === '1 mark', await s.canvas.getAttribute('aria-label'))
    await s.line.fill('Leave this out when nothing is waiting.'); await s.rest()
    await s.shot('3-marked')
    await s.ring(.7, .7, .1, .05); await s.act('undo').click(); await s.act('clear').click(); await s.rest()
    check(`Clear takes them all off, and the picture out of the message, ${s.at}`, await s.thumbs.count() === 0 && await s.act('clear').isDisabled())
    await s.act('undo').click(); await s.rest()
    check(`Undo brings back what Clear took, ${s.at}`, await s.thumbs.count() === 1 && await s.layer.locator('[data-mark-count]').innerText() === '1 mark')
    await s.page.keyboard.press('Escape'); await s.rest()
    check(`Escape closes only the picture, with marks and words kept in the message, ${s.at}`, await s.layer.count() === 0 && await s.thumbs.count() === 1 && await s.box.locator('textarea[data-crew-composer]').inputValue() === 'Leave this out when nothing is waiting.')
    await s.shot('4-kept')
    await s.thumbs.locator('[data-own-picture-open]').click(); await s.canvas.waitFor(); await s.rest()
    check(`opened again, its marks can still be undone, ${s.at}`, await s.act('undo').isVisible() && await s.line.inputValue() === 'Leave this out when nothing is waiting.')
    await s.layer.locator('[type=submit]').click(); await s.rest(500)
    const [one, ...more] = await s.sent(), file = one && await s.page.evaluate(n => window.__press.files[n - 1], +one.pictures[0].file)
    check(`it goes once, with the words, ${s.at}`, one && !more.length && one.text === 'Leave this out when nothing is waiting.' && one.pictures.length === 1 && await s.layer.count() === 0 && await s.thumbs.count() === 0, [one, more])
    const drawn = file && await pink(s.page, file), plain = await pink(s.page, screen)
    check(`what goes has the marks and the picture's own size, and the one it came from has none, ${s.at}`, drawn?.[0] > 300 && drawn[1] === 390 && drawn[2] === 844 && plain[0] === 0 && await s.said.first().locator('img').getAttribute('src') === screen, [drawn, plain])
    await s.shot('5-sent')
    check(`nothing went wrong, ${s.at}`, !(await s.page.evaluate(() => window.__press.errors)).length, await s.page.evaluate(() => window.__press.errors))
    await s.context.close()
  } catch (e) { check(`could not go on at ${width} ${theme}`, false, e.message.split('\n').slice(0, 3)) }
  // ---- By finger, too large, and not kept ----
  try {
    const s = await start({ width: 390, theme: 'midnight' }), cdp = await s.context.newCDPSession(s.page)
    await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 2 })
    await s.said.click(); await s.canvas.waitFor(); await s.rest()
    const b = await s.canvas.boundingBox(), to = (type, ...all) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: all.map(([x, y], id) => ({ x: b.x + b.width * x, y: b.y + b.height * y, id })) })
    await to('touchStart', [.2, .2]); for (let n = 1; n < 12; n++) await to('touchMove', [.2 + n / 20, .2 + n / 40]); await to('touchEnd'); await s.rest()
    check('a finger draws one line, and moves nothing', await s.layer.locator('[data-mark-count]').innerText() === '1 mark' && (await s.canvas.boundingBox()).y === b.y)
    await to('touchStart', [.2, .6]); await to('touchStart', [.2, .6], [.8, .8]); for (let n = 1; n < 8; n++) await to('touchMove', [.2 + n / 20, .6], [.8 - n / 20, .8]); await to('touchEnd'); await s.rest()
    check('a second finger draws nothing', await s.layer.locator('[data-mark-count]').innerText() === '2 marks', await s.layer.locator('[data-mark-count]').innerText())
    await s.page.evaluate(() => { window.__press.unkept = true }); await s.ring(.5, .5, .2, .05); await s.rest()
    check('one that can’t be kept says so', /can’t be kept on this Mac/.test(await s.layer.locator('[data-mark-says]').innerText()))
    await s.shot('6-unkept')
    await s.layer.locator('[type=submit]').click(); await s.rest(500)
    check('and it can still be sent, with its marks', (await s.sent())[0]?.pictures[0].src?.startsWith('data:image/png'), (await s.sent()).length)
    await s.context.close()
    const blank = await browser.newPage(), noise = await blank.evaluate(() => { const c = document.createElement('canvas'); c.width = 3000; c.height = 2000; const x = c.getContext('2d'), d = x.createImageData(3000, 2000); for (let k = 0; k < d.data.length; k++) d.data[k] = k % 4 === 3 ? 255 : Math.random() * 256; x.putImageData(d, 0, 0); return c.toDataURL('image/jpeg', .8) })
    await blank.close()
    const l = await start({ width: 390, theme: 'midnight', own: [{ kind: 'you', text: 'Large.', images: [noise], pictures: ['Large.jpg'] }] })
    await l.said.click(); await l.canvas.waitFor(); await l.rest(); await l.ring(.5, .5, .3, .2)
    await l.thumbs.waitFor({ timeout: 20000 })
    const file = await l.page.evaluate(() => window.__press.files.at(-1)), [on, w, h] = await pink(l.page, file)
    check('one that is too large with its marks is made smaller, and keeps its shape', file.length <= 5_000_000 && w < 3000 && on > 100 && Math.abs(w / h - 1.5) < .01, [noise.length, file.length, on, w, h])
    await l.context.close()
  } catch (e) { check('could not go on by finger', false, e.message.split('\n').slice(0, 3)) }
  await browser.close()
  ended(results.length, results.filter(ok => !ok).length)
})()
