// Development only. A part of picture-marks-press.cjs, which runs it: what the owner does while a picture's marks are still
// being put on it. That step is held here until it is let go, so each order is the same however busy the Mac is. `most` is how many are held: with one, what is
// made after it is done before it. `breaks` makes each of them throw until it is mended.
const hold = (page, most = Infinity) => page.evaluate(most => { const was = HTMLCanvasElement.prototype.toBlob, held = []; let on = true, left = most ?? Infinity; HTMLCanvasElement.prototype.toBlob = function (...how) { on && left-- > 0 ? held.push(() => was.apply(this, how)) : was.apply(this, how) }; window.__made = () => { on = false; for (const go of held.splice(0)) go() } }, most === Infinity ? null : most)
const breaks = page => page.evaluate(() => { const at = HTMLCanvasElement.prototype, was = at.toBlob; at.toBlob = () => { throw Error('No memory') }; window.__mend = () => { at.toBlob = was } })
// When its marks can't be made, that is said, they stay to be tried again, and nothing is stuck.
async function broken(part, check, name, inBox) {
  await part(`${name}, marks that can’t be made`, { inBox }, async ({ s, box, says, open, went, left }) => {
    const why = 'Your marks couldn’t be added. Press Send in the picture to try again.', line = () => s.layer.locator('[data-mark-says]').innerText()
    await breaks(s.page); await open(); await left(); await s.line.fill('Look.')
    check(`${name}: when its marks can’t be added it says so`, await line() === why, await line())
    await s.layer.locator('[type=submit]').click(); await s.rest()
    check(`${name}: Send then sends nothing, and can be pressed again`, !(await s.sent()).length && await s.layer.count() === 1 && await s.layer.locator('[type=submit]').isEnabled() && await line() === why, await line())
    await s.page.keyboard.press('Escape'); await s.rest()
    check(`${name}: put away, the box says so`, await says() === why, await says())
    await open()
    check(`${name}: and the marks are still on it`, await s.act('undo').isVisible() && /marked left$/.test(await s.canvas.getAttribute('aria-label')))
    await s.page.evaluate(() => { window.__mend(); window.__made() }); await s.layer.locator('[type=submit]').click(); await s.rest(900); const all = await went()
    check(`${name}: sent again, it goes with them`, all.length === 1 && all[0].text === 'Look.' && all[0].names.length === 1 && all[0].pinks[0] > 100 && !await s.layer.count(), all)
  })
  await part(`${name}, Back and Enter with marks that can’t be made`, { inBox }, async ({ s, box, says, open, went, left }) => {
    await s.page.evaluate(() => { const at = HTMLCanvasElement.prototype, was = FileReader.prototype.readAsDataURL; FileReader.prototype.readAsDataURL = function () { window.__fail = () => { FileReader.prototype.readAsDataURL = was; this.onerror(new ProgressEvent('error')) } }; at.toBlob = go => go(new Blob(['x'])) })
    await open(); await left(); await s.page.keyboard.press('Escape'); await box.fill('This.'); await box.press('Enter'); await s.rest(150)
    check(`${name}: Enter waits for the marks`, await says() === 'Adding your marks first', await says())
    await s.page.evaluate(() => window.__fail()); await s.rest()
    check(`${name}: a failed read ends the wait, and nothing goes without them unsaid`, !(await s.sent()).length && await says() === 'Not sent: your marks couldn’t be added to a picture. Your words are still here.' && await box.inputValue() === 'This.', await says())
    await box.press('Enter'); await s.rest(500); const all = await went()
    check(`${name}: and Send works after that`, all.length === 1 && all[0].text === 'This.' && await box.inputValue() === '', [all, await says()])
  })
}
exports.orders = async ({ start, check, pink, screen }) => {
  const png = Buffer.from(screen.split(',')[1], 'base64')
  const part = async (name, { inBox = false, most, ...o }, run) => {
    try {
      const s = await start({ width: 390, theme: 'midnight', ...o }), box = s.box.locator('textarea[data-crew-composer]'), says = () => s.box.locator('[data-own-feedback]').innerText()
      if (inBox) { await s.box.locator('input[type=file]').setInputFiles([{ name: 'Mine.png', mimeType: 'image/png', buffer: png }]); await s.thumbs.waitFor() }
      await hold(s.page, most)
      const open = async () => { await (inBox ? s.thumbs.locator('[data-own-picture-open]') : s.said).click(); await s.canvas.waitFor(); await s.rest() }
      // What went, with how much of the pen's color is in each of its pictures.
      const went = async () => { const all = await s.sent(); return Promise.all(all.map(async r => ({ text: r.text, about: r.about, names: r.pictures.map(p => p.name), pinks: await Promise.all(r.pictures.map(async p => (await pink(s.page, p.src ?? await s.page.evaluate(n => window.__press.files[n - 1], +p.file)))[0])) }))) }
      await run({ s, box, says, open, went, left: () => s.ring(.2, .5, .12, .03), right: () => s.ring(.8, .5, .12, .03), made: async () => { await s.page.evaluate(() => window.__made()); await s.rest(900) } })
      await s.context.close()
    } catch (e) { check(`${name}: could not go on`, false, e.message.split('\n').slice(0, 3)) }
  }
  for (const inBox of [true, false]) {
    const name = inBox ? 'one in the box' : 'one in the conversation'
    await part(`${name}, Back, type and Enter`, { inBox }, async ({ s, box, says, open, went, left, made }) => {
      await open(); await left(); await s.page.keyboard.press('Escape'); await box.fill('This.'); await box.press('Enter'); await s.rest(150)
      check(`${name}: Enter while its marks are being added waits, and says so`, !(await s.sent()).length && await says() === 'Adding your marks first', await says())
      await made(); const all = await went()
      check(`${name}: then it goes once, with the marks`, all.length === 1 && all[0].text === 'This.' && all[0].names.length === 1 && /, marked left$/.test(all[0].names[0]) && all[0].pinks[0] > 100 && !await s.thumbs.count() && await box.inputValue() === '' && await says() === '', [all, await says()])
    })
    await part(`${name}, Send and Escape`, { inBox }, async ({ s, box, open, went, left, made }) => {
      await open(); await left(); await s.line.fill('Look.'); await s.layer.locator('[type=submit]').click()
      await s.page.keyboard.press('Escape'); await s.page.keyboard.press('Escape'); await s.act('back').click(); await s.rest(100)
      check(`${name}: Escape and Back right after Send wait for the marks`, await s.layer.count() === 1 && !(await s.sent()).length)
      // By the keyboard too, and once the page was drawn again: Send still has the keyboard, says that it is sending, and stays.
      await s.layer.locator('[type=submit]').focus(); await s.rest(400)
      const now = await s.layer.evaluate(x => ({ focus: document.activeElement?.type, name: document.activeElement?.ariaLabel, says: x.querySelector('[data-mark-says]').textContent }))
      check(`${name}: while it waits, Send keeps the keyboard and says so`, now.focus === 'submit' && now.name === 'Sending' && now.says === 'Adding your marks first', now)
      for (let n = 0; n < 4; n++) { await s.page.keyboard.press('Escape'); await s.rest(60) }
      await s.page.keyboard.press('Enter'); await s.rest(100)
      check(`${name}: and no number of Escapes closes it`, await s.layer.count() === 1 && !(await s.sent()).length)
      await made(); const all = await went()
      check(`${name}: and the words go with the marked picture, once`, await s.layer.count() === 0 && all.length === 1 && all[0].text === 'Look.' && all[0].pinks.length === 1 && all[0].pinks[0] > 100 && await box.inputValue() === '', all)
    })
    await part(`${name}, opened again`, { inBox }, async ({ s, box, open, went, left, right, made }) => {
      await open(); await left(); await s.page.keyboard.press('Escape'); await open()
      check(`${name}: opened again while its marks are being added, they are there`, await s.act('undo').isVisible() && /marked left$/.test(await s.canvas.getAttribute('aria-label')))
      await right(); await s.page.keyboard.press('Escape'); await made()
      const label = await s.thumbs.locator('[data-own-picture-open]').getAttribute('aria-label')
      check(`${name}: the newest marks stay, in one picture`, await s.thumbs.count() === 1 && /, marked left, right$/.test(label), [await s.thumbs.count(), label])
      await box.press('Enter'); await s.rest(500); const all = await went()
      check(`${name}: and they are what goes`, all.length === 1 && all[0].names.length === 1 && /, marked left, right$/.test(all[0].names[0]) && all[0].pinks[0] > 200, all)
    })
    // The first marks take longer than the second, which were drawn after it was opened again.
    await part(`${name}, slow the first time`, { inBox, most: 1 }, async ({ s, box, open, went, left, right, made }) => {
      await open(); await left(); await s.page.keyboard.press('Escape'); await s.rest(150)
      await open(); await right(); await s.page.keyboard.press('Escape'); await s.rest(900); await made()
      const labels = await s.thumbs.locator('[data-own-picture-open]').evaluateAll(all => all.map(x => x.getAttribute('aria-label')))
      check(`${name}: marks that are done late never take the place of newer ones`, labels.length === 1 && /, marked left, right$/.test(labels[0]), labels)
      await box.press('Enter'); await s.rest(500); const all = await went()
      check(`${name}: and the newer ones go`, all.length === 1 && all[0].names.length === 1 && /, marked left, right$/.test(all[0].names[0]) && all[0].pinks[0] > 200, all)
    })
    await broken(part, check, name, inBox)
  }
  await part('taken out while its file is written', { inBox: true }, async ({ s, box, says, open, went, left, made }) => {
    await s.page.evaluate(() => { const d = window.offlineVoyage.crew.own.draft, was = d.picture; d.picture = async src => { await new Promise(go => { window.__write = go }); return was(src) } })
    await open(); await left(); await s.page.keyboard.press('Escape'); await made(); await box.fill('Only words.'); await box.press('Enter'); await s.rest(150)
    check('while its marked file is being written, Enter waits', !(await s.sent()).length && await says() === 'Adding your marks first', await says())
    await s.thumbs.locator('[data-own-picture-drop]').click(); await s.page.evaluate(() => window.__write()); await s.rest(500); const all = await went()
    check('taken out meanwhile, the words go by themselves and nothing is said', all.length === 1 && all[0].text === 'Only words.' && !all[0].names.length && await says() === '', [all, await says()])
  })
  await part('taken out', { inBox: true }, async ({ s, open, left, made }) => {
    await open(); await left(); await s.page.keyboard.press('Escape'); await s.thumbs.locator('[data-own-picture-drop]').click(); await made()
    check('taken out of the box while its marks are being added, it stays out', !await s.thumbs.count())
  })
  await part('closing', {}, async ({ s, open, left, made }) => {
    await open(); await left(); await s.page.keyboard.press('Escape')
    const quit = s.page.evaluate(() => window.prepareClose()); await s.rest(200); await made(); await quit
    check('the app doesn’t close before the marks are in the message', await s.page.evaluate(() => window.__press.drafted.pictures?.map(p => p.name).join()) === 'Home.png, marked left', await s.page.evaluate(() => window.__press.drafted))
  })
  await part('a message on its way', {}, async ({ s, box, open, went, left, made }) => {
    await s.page.evaluate(() => { const own = window.offlineVoyage.crew.own, act = own.act; own.act = async r => { if (r.action === 'send') await new Promise(go => { window.__go = go }); return act(r) } })
    await box.fill('Earlier words'); await box.press('Enter'); await s.rest(150); await open()
    check('while a message is on its way, the line starts empty', await s.line.inputValue() === '', await s.line.inputValue())
    await left(); await s.line.fill('And this.'); await s.layer.locator('[type=submit]').click(); await made()
    await s.page.evaluate(() => window.__go()); await s.rest(500); await s.page.evaluate(() => window.__go()); await s.rest(500)
    const all = await went()
    check('each goes once, and the picture with its own words', String(all.map(r => r.text)) === 'Earlier words,And this.' && all[0].names.length === 0 && all[1].pinks[0] > 100 && await box.inputValue() === '', all)
  })
  await part('a lost picture', { own: [{ kind: 'you', text: 'Two.', images: [screen], pictures: ['Lost.png, marked left', 'Kept.png'], missing: ['Lost.png, marked left'] }] }, async ({ s, open }) => {
    await open()
    check('beside a lost picture, the one that is there has its own name', await s.canvas.getAttribute('aria-label') === 'Kept.png', await s.canvas.getAttribute('aria-label'))
  })
  await part('a name of any kind', { own: [{ kind: 'you', text: 'One.', images: [screen], pictures: ['a, marked as done'] }] }, async ({ s, open, left }) => {
    await open(); await left()
    check('what a file is named is never taken for marks', await s.canvas.getAttribute('aria-label') === 'a, marked as done, marked left', await s.canvas.getAttribute('aria-label'))
  })
  await part('a double click', {}, async ({ s }) => {
    await s.said.dblclick(); await s.canvas.first().waitFor(); await s.rest()
    const n = await s.layer.count(); await s.page.keyboard.press('Escape'); await s.rest()
    check('a double click opens it once', n === 1 && await s.layer.count() === 0, n)
    await s.said.click(); await s.canvas.waitFor(); check('and it opens again after that', await s.layer.count() === 1)
  })
}
