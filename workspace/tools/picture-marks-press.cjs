// Development only. A picture in a conversation or in the message box, opened large, drawn on and sent back. Pressed in
// headless Chromium against a staged renderer. First mate is a stand-in that says nothing, and nothing is sent anywhere.
//
//   MARLOTTE_DIALOGUE_STAGE=<staged src> node workspace/tools/picture-marks-press.cjs [folder for pictures]
//
// A crew member's picture is in picture-results-press.cjs.
//
// Stage as crew-press.cjs says. Prints one line per check and exits 1 if any fails.
const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), { ended } = require('./ending.cjs')
const { open, pw, EXE } = require('./mission-press.cjs'), kit = require('./picture-marks-kit.cjs'), { pink, fingers } = kit
const results = []
const check = (what, ok, saw) => { results.push(!!ok); console.log((ok ? 'PASS ' : 'FAIL ') + what + (ok ? '' : ' | ' + JSON.stringify(saw))) }
// ---- By finger, too large, and not kept ----
async function byFinger(browser, start) {
  try {
    const s = await start({ width: 390, theme: 'midnight' }), marks = () => s.layer.locator('[data-mark-count]').innerText()
    await s.said.click(); await s.canvas.waitFor(); await s.rest()
    const b = await s.canvas.boundingBox(), to = await fingers(s), size = async () => { const { width, height } = await s.canvas.boundingBox(); return [Math.round(width), Math.round(height)] }
    check('with nothing drawn and nothing written there is nothing to send', await s.layer.locator('[type=submit]').isDisabled())
    await s.line.fill('Look'); check('words make it ready', await s.layer.locator('[type=submit]').isEnabled())
    await s.line.fill(''); check('and without them it isn’t', await s.layer.locator('[type=submit]').isDisabled())
    await to('touchStart', [.2, .2]); for (let n = 1; n < 12; n++) await to('touchMove', [.2 + n / 20, .2 + n / 40]); await to('touchEnd'); await s.rest()
    check('a finger draws one line, and moves nothing', await marks() === '1 mark' && (await s.canvas.boundingBox()).y === b.y)
    // The first finger is down well before the other, and has moved.
    await to('touchStart', [.4, .4]); for (let n = 1; n < 4; n++) await to('touchMove', [.4 - n / 40, .4])
    await to('touchStart', [.33, .4], [.6, .6]); for (let n = 1; n < 10; n++) await to('touchMove', [.33 - n / 40, .4 - n / 40], [.6 + n / 40, .6 + n / 40])
    const said = await s.layer.locator('[data-mark-hint]').textContent(), near = await s.canvas.evaluate(c => c.hasAttribute('data-mark-close'))
    await to('touchEnd', [.1, .2]); for (let n = 1; n < 6; n++) await to('touchMove', [.1 + n / 20, .3]); await to('touchEnd'); await s.rest()
    check('a pinch brings it closer and leaves no mark, nor does the finger that is lifted last', near && await marks() === '1 mark' && await s.act('undo').isVisible(), [near, await marks()])
    check('by finger it says how to move', said === 'Draw with one finger, move with two', said)
    await s.shot('7-close')
    await to('touchStart', [.3, .5]); for (let n = 1; n < 12; n++) await to('touchMove', [.3 + n / 30, .5]); await to('touchEnd'); await s.rest()
    check('one finger draws while it is close', await marks() === '2 marks')
    const wide = await pink(s.page, await s.page.evaluate(() => window.__press.files.at(-1)))
    check('and the mark is in the whole picture, at its own size', wide[0] > 300 && wide[1] === 390 && wide[2] === 844, wide)
    for (let n = 0; n < 2; n++) { await to('touchStart', [.5, .5]); await to('touchEnd') }; await s.rest()
    check('two taps show all of it again, and mark nothing', await marks() === '2 marks' && !await s.canvas.evaluate(c => c.hasAttribute('data-mark-close')) && String(await size()) === String([Math.round(b.width), Math.round(b.height)]))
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
}
// ---- On a trackpad, about nothing drawn, while First mate asks, and with the message full ----
async function besides(start, screen) {
  try {
    const s = await start({ width: 1440, theme: 'midnight' }), close = () => s.canvas.evaluate(c => c.hasAttribute('data-mark-close'))
    await s.said.click(); await s.canvas.waitFor(); await s.rest()
    const b = await s.canvas.boundingBox(), wheel = (deltaX, deltaY, ctrlKey) => s.canvas.evaluate((c, [deltaX, deltaY, ctrlKey]) => { const r = c.getBoundingClientRect(); return c.dispatchEvent(new WheelEvent('wheel', { deltaX, deltaY, ctrlKey, clientX: r.x + r.width / 4, clientY: r.y + r.height / 4, bubbles: true, cancelable: true })) }, [deltaX, deltaY, ctrlKey])
    const kept = await wheel(0, 30, false); for (let n = 0; n < 8; n++) await wheel(0, -12, true); await s.rest(60)
    check('the trackpad’s pinch brings it closer, and the app itself stays as it is', !kept && await close() && (await s.canvas.boundingBox()).width > b.width * 1.5 && await s.page.evaluate(() => visualViewport.scale) === 1)
    await wheel(60, 60, false); await s.ring(.5, .5, .1, .1); await s.rest()
    check('it is drawn on there', await s.layer.locator('[data-mark-count]').innerText() === '1 mark')
    await s.canvas.dblclick(); await s.rest()
    check('two clicks show all of it again', !await close() && await s.layer.locator('[data-mark-count]').innerText() === '1 mark')
    await s.act('undo').click(); await s.line.fill('Is this the old one?'); await s.line.press('Enter'); await s.rest(500)
    const [one] = await s.sent()
    check('words about a picture with nothing drawn on it take the picture along, as it came', one?.text === 'Is this the old one?' && one.pictures.length === 1 && one.pictures[0].name === 'Home.png' && await s.page.evaluate(n => window.__press.files[n - 1], +one.pictures[0].file) === screen, one)
    await s.context.close()

    const a = await start({ width: 390, theme: 'midnight', own: [{ kind: 'you', text: 'Here.', images: [screen], pictures: ['Home.png'] }] })
    await a.page.evaluate(() => { const p = window.__press, m = p.mate; m.items.push({ id: 'ask', at: new Date().toISOString(), rev: ++m.rev, kind: 'tool', use: 't9', name: 'AskUserQuestion', running: true, ask: { state: 'waiting', request: 'r1' }, input: { questions: [{ question: 'Which one?', header: 'Which', options: [{ label: 'This' }, { label: 'That' }] }] } }); m.order.push('ask'); m.state = 'waiting'; m.rev++; p.tell('own') })
    await a.box.locator('[data-own-ask] :text("Which one?")').first().waitFor(); await a.rest()
    await a.said.click(); await a.canvas.waitFor(); await a.rest(); await a.ring(.5, .5, .2, .1); await a.rest()
    await a.shot('8-asked')
    await a.layer.locator('[type=submit]').click(); await a.rest(500)
    const acts = await a.page.evaluate(() => window.__press.own.map(r => r.action).filter(x => x !== 'open'))
    check('while First mate asks something it goes as a message, and answers nothing', String(acts) === 'send' && (await a.sent())[0].pictures.length === 1 && await a.box.locator('[data-own-ask] :text("Which one?")').first().isVisible(), acts)
    await a.shot('9-asked-sent')
    await a.context.close()

    const f = await start({ width: 390, theme: 'midnight' }), png = Buffer.from(screen.split(',')[1], 'base64')
    await f.box.locator('input[type=file]').setInputFiles([0, 1].map(n => ({ name: `${n}.png`, mimeType: 'image/png', buffer: png }))); await f.thumbs.nth(1).waitFor(); await f.said.click(); await f.canvas.waitFor(); await f.rest()
    check('what else goes with it is said', await f.layer.locator('[data-mark-others]').innerText() === '2 other pictures go with it')
    await f.line.focus(); await f.rest(); await f.shot('12-others')
    const ring = s => f.page.evaluate(s => getComputedStyle(document.querySelector(s)).borderTopColor, s), here = await ring('[data-mark-line]')
    await f.page.keyboard.press('Escape'); await f.rest(); await f.box.locator('textarea[data-crew-composer]').focus()
    check('the line has the message box’s own ring', here === await ring('[data-own=first-mate] [data-own-frame]'), here)
    await f.box.locator('input[type=file]').setInputFiles(Array.from({ length: 18 }, (_, n) => ({ name: `${n}.png`, mimeType: 'image/png', buffer: png }))); await f.thumbs.nth(19).waitFor()
    await f.said.click(); await f.canvas.waitFor(); await f.rest(); await f.ring(.5, .5, .2, .1); await f.rest()
    check('with 20 things in the message it says why this one isn’t in it', /can carry 20/.test(await f.layer.locator('[data-mark-says]').innerText()) && await f.thumbs.count() === 20)
    await f.shot('10-full')
    await f.line.fill('This.'); await f.line.press('Enter'); await f.rest()
    check('and Send is dimmed, so it isn’t sent without the marks', await f.layer.locator('[type=submit]').isDisabled() && await f.layer.count() === 1 && !(await f.sent()).length)
    await f.context.close()
  } catch (e) { check('could not go on beside the drawing', false, e.message.split('\n').slice(0, 3)) }
}
// ---- Pictures of other shapes: the pen on the screen, how each opens, and the keyboard ----
// How thick the line across the middle of what is in sight is, in points of the screen.
const thick = s => s.canvas.evaluate(c => { const d = c.getContext('2d').getImageData(Math.round(c.width / 2), 0, 1, c.height).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i] > 235 && d[i + 1] < 90 && d[i + 2] > 80 && d[i + 2] < 160) n++; return n / devicePixelRatio })
const shape = (page, w, h, words) => page.evaluate(([w, h, words]) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'); x.fillStyle = '#f4f4f0'; x.fillRect(0, 0, w, h); x.fillStyle = '#222'; x.font = '16px sans-serif'; if (h < 100) x.fillText('Save', 40, 26); else for (let y = 30, n = 1; y < h; y += 44) x.fillText(words + ' ' + n++, 24, y); return c.toDataURL('image/png') }, [w, h, words])
async function shapes(browser, start) {
  const blank = await browser.newPage(), tall = await shape(blank, 390, 6000, 'The weekly classes come first, part'), small = await shape(blank, 120, 40), wide = await shape(blank, 2400, 500, 'A long line of what the whole table says, from one side of it to the other, row')
  await blank.close()
  for (const [width, theme] of [[390, 'midnight'], [1440, 'fieldnotes']]) for (const [name, src] of [['tall', tall], ['small', small], ['wide', wide]]) try {
    const s = await start({ width, theme, own: [{ kind: 'you', text: 'Look.', images: [src], pictures: [name + '.png'] }] }), at = `${name}, ${s.at}`, close = () => s.canvas.evaluate(c => c.hasAttribute('data-mark-close')), hint = () => s.layer.locator('[data-mark-hint]').innerText()
    const across = async (y = .5) => { const b = await s.canvas.boundingBox(); await s.page.mouse.move(b.x + b.width * .3, b.y + b.height * y); await s.page.mouse.down(); for (let n = 1; n < 9; n++) await s.page.mouse.move(b.x + b.width * (.3 + n * .05), b.y + b.height * y); await s.page.mouse.up(); await s.rest(150) }
    await s.said.locator('[data-mark-pencil]').waitFor(); await s.rest()
    const mark = await s.said.locator('[data-mark-pencil]').boundingBox(), pic = await s.said.boundingBox()
    check(`the picture has a pencil in its corner, ${at}`, mark.width === 24 && mark.x >= pic.x && mark.x + mark.width <= pic.x + pic.width && mark.y + mark.height <= pic.y + pic.height && mark.y >= pic.y, [mark, pic])
    await s.shot(`11-${name}-talk`); await s.said.click(); await s.canvas.waitFor(); await s.rest()
    if (name === 'tall') {
      const b = await s.canvas.boundingBox()
      check(`it opens at its full width, ${at}`, b.width >= Math.min(width - 30, 390), b)
      check(`and says how to see more, ${at}`, await hint() === 'Draw on the picture. Scroll to see more', await hint())
      const top = () => s.canvas.evaluate(c => c.getContext('2d').getImageData(0, 0, c.width, Math.min(400, c.height)).data.reduce((n, x, i) => (n * 31 + x + i) % 1000003, 7)), first = await top()
      await s.page.keyboard.press('ArrowDown'); await s.rest(60); const second = await top(); await s.page.keyboard.press('ArrowUp'); await s.page.keyboard.press('ArrowUp'); await s.rest(60)
      check(`from the top, and the arrow keys move along it, ${at}`, first !== second && await top() === first)
      await s.shot('11-tall-open')
    } else check(`all of it is in sight, ${at}`, !await close() && await hint() === 'Draw on the picture', await hint())
    await across(); const one = await thick(s)
    for (let n = 0; n < 4; n++) await s.page.keyboard.press('+')
    await s.rest(100); await s.act('clear').click(); await s.rest(); await across()
    const two = await thick(s)
    check(`the pen is as thick on the screen however close it is, ${at}`, one >= 3 && one <= 5.5 && two >= 3 && two <= 5.5 && await close(), [one, two])
    await s.shot(`11-${name}-close`)
    await s.layer.focus(); await s.page.keyboard.press('0'); await s.rest(150)
    check(`0 shows all of it, with the mark in sight, ${at}`, !await close() && await s.canvas.evaluate(c => { const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; for (let i = 0; i < d.length; i += 4) if (d[i] > 225 && d[i + 1] < 150 && d[i + 2] > 80) return true; return false }))
    await s.shot(`11-${name}-whole`)
    const sent = await s.page.evaluate(async src => { const i = new Image(); i.src = src; await i.decode(); const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const x = c.getContext('2d'); x.drawImage(i, 0, 0); const d = x.getImageData(0, 0, c.width, c.height).data, rows = new Set(); for (let k = 0; k < d.length; k += 4) if (d[k] > 235 && d[k + 1] < 90 && d[k + 2] > 80 && d[k + 2] < 160) rows.add(Math.floor(k / 4 / c.width)); return rows.size }, await s.page.evaluate(() => window.__press.files.at(-1)))
    check(`in what is sent it is never a hair, nor thick enough to hide a line of words, ${at}`, sent >= 2 && sent <= 12, sent)
    await s.context.close()
  } catch (e) { check(`could not go on with ${name} at ${width}`, false, e.message.split('\n').slice(0, 3)) }
}
// ---- Closed with marks, and opened again: the app's own record of the box, on disk ----
async function reopened(start) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'picture-marks-')); fs.chmodSync(dir, 0o700)
  try {
    const again = async () => {
      const box = require('../../desktop/own-box.cjs')(dir), r = { name: 'first-mate' }
      const s = await start({ width: 390, theme: 'midnight', prepare: async context => {
        await context.exposeFunction('boxHost', async (what, now) => {
          if (what === 'picture') return box.picture(now)
          if (what === 'read') { const { text, pictures = [] } = box.box(r); return { text, pictures: pictures.map(p => ({ ...p, src: box.shots.read(p.file) })) } }
          const words = box.written(now.text, now.pictures ?? [], now.about, now.pieces); return box.hold(r, words, b => ({ ...box.beyond(b), ...words }))
        })
        await context.addInitScript(() => { const d = window.offlineVoyage.crew.own.draft; d.read = () => window.boxHost('read'); d.keep = (_, now) => window.boxHost('keep', now); d.picture = src => window.boxHost('picture', src) })
      } })
      await s.page.evaluate(() => { window.offlineVoyage.crew.own.draft.picture = src => window.boxHost('picture', src) })
      return s
    }
    const s = await again()
    await s.said.click(); await s.canvas.waitFor(); await s.rest(); await s.ring(.22, .475, .19, .032); await s.line.fill('Leave this out.'); await s.rest(900)
    const drawn = await s.thumbs.locator('img').getAttribute('src')
    // As it is, with the picture still open.
    await s.context.close()
    const t = await again()
    await t.thumbs.waitFor(); await t.rest()
    check('closed with a picture open and opened again, the marks and the words are in the message', await t.thumbs.locator('img').getAttribute('src') === drawn && await t.box.locator('textarea[data-crew-composer]').inputValue() === 'Leave this out.')
    await t.thumbs.locator('[data-own-picture-open]').click(); await t.canvas.waitFor(); await t.rest()
    check('it opens with its marks, and is ready to send', /marked left/.test(await t.canvas.getAttribute('aria-label')) && await t.layer.locator('[type=submit]').isEnabled(), await t.canvas.getAttribute('aria-label'))
    await t.ring(.7, .8, .1, .05); await t.rest(); await t.layer.locator('[type=submit]').click(); await t.rest(500)
    const [one] = await t.sent()
    check('and more can be drawn on it', one?.pictures.length === 1 && /, marked left, bottom right$/.test(one.pictures[0].name), one)
    await t.context.close()
  } catch (e) { check('could not go on after closing', false, e.message.split('\n').slice(0, 3)) }
  fs.rmSync(dir, { recursive: true, force: true })
}
;(async () => {
  const browser = await pw.chromium.launch({ executablePath: EXE, headless: true, args: ['--disable-background-networking'] })
  // A screen of the app itself, as someone would send one.
  const first = await open(browser, { width: 390, height: 844, theme: 'fieldnotes', crew: kit.theirs })
  await first.page.locator('#home-crew-first-mate').waitFor()
  const screen = 'data:image/png;base64,' + (await first.page.screenshot()).toString('base64')
  await first.context.close()
  const start = o => kit.start(browser, { ...o, own: o.own ?? [{ kind: 'you', text: 'Here is Home on my phone.', images: [screen], pictures: ['Home.png'] }, { kind: 'role', text: 'I see it. What should change?' }] })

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
  await byFinger(browser, start)
  await besides(start, screen)
  await reopened(start)
  await shapes(browser, start)
  await require('./picture-order-press.cjs').orders({ start, check, pink, screen })
  await browser.close()
  ended(results.length, results.filter(ok => !ok).length)
})()
