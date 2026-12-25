// Development only. A picture in a result of the crew's, opened large on its Voyage, drawn on and sent to whoever made it.
// Pressed in headless Chromium against a staged renderer. Nothing is sent anywhere.
//
//   MARLOTTE_DIALOGUE_STAGE=<staged src> node workspace/tools/picture-results-press.cjs [folder for pictures]
//
// Stage as crew-press.cjs says. Prints one line per check and exits 1 if any fails.
const { ended } = require('./ending.cjs')
const { open, showing, pw, EXE } = require('./mission-press.cjs'), kit = require('./picture-marks-kit.cjs')
const results = []
const check = (what, ok, saw) => { results.push(!!ok); console.log((ok ? 'PASS ' : 'FAIL ') + what + (ok ? '' : ' | ' + JSON.stringify(saw))) }
const by = { level: 'agent', by: 'builder', agent: true, at: '2026-12-20T10:00:00Z' }
const handed = (id, title, role) => ({ id, title, status: 'running', ...by, assignment: { entry: 've_' + id, step: id, holder: { role }, ...by, checks: [],
  handback: { ...by, entry: 've_h' + id, outcome: 'Home shows what waits first.', claims: [], commits: [], refs: [], media: [{ ticket: 'shot-' + id, name: 'home-390.png', kind: 'image', state: 'ready' }, { ticket: 'gone-' + id, name: 'gone.png', kind: 'image', state: 'ready' }] } } })
async function besides(start, journal, screen) {
  // ---- Put away in the message, and what became of that there ----
  try {
    const s = await start({ width: 1440, theme: 'midnight' }), back = async () => { await s.page.locator('text="Home on the phone" >> visible=true').first().click(); await s.step('s1'); await s.rest() }
    await s.step('s1'); await s.shown('s1').locator('[data-picture-open]').click(); await s.canvas.waitFor(); await s.rest(); await s.ring(.5, .4, .3, .06); await s.page.keyboard.press('Escape'); await s.rest()
    const thumb = s.page.locator('[data-own=builder] [data-own-box] [data-own-piece=picture]')
    await s.went('s1').locator('button').click(); await thumb.waitFor(); await back()
    check('come back to, it still says that it isn’t sent', /^Not sent yet/.test(await s.went('s1').innerText()))
    await s.went('s1').locator('button').click(); await thumb.waitFor(); await thumb.locator('[data-own-picture-drop]').click(); await s.rest(); await back()
    check('taken out of the message, that isn’t said any more', !await s.went('s1').count())
    await s.context.close()
  } catch (e) { check('could not go on with one put away', false, e.message.split('\n').slice(0, 3)) }
  try {
    const s = await start({ width: 1440, theme: 'midnight' })
    await s.step('s2'); await s.page.locator('[data-own=first-mate] [data-about] >> visible=true').first().waitFor()
    await s.shown('s2').locator('[data-picture-open]').click(); await s.canvas.waitFor(); await s.rest(); await s.ring(.5, .4, .3, .06); await s.layer.locator('[type=submit]').click(); await s.rest(500)
    const all = await s.sent()
    check('a picture of a result goes as about that result, whatever the message box was about', all.length === 1 && all[0].about?.kind === 'Result' && all[0].about.id.endsWith('in Voyage alpha-one'), all)
    await s.context.close()
  } catch (e) { check('could not go on with First mate beside', false, e.message.split('\n').slice(0, 3)) }
  // ---- Among the evidence of the Voyage ----
  for (const theme of ['midnight', 'fieldnotes']) try {
    const s = await start({ width: 390, theme, journal: { ...journal, visuals: [{ ticket: 'v1', title: 'Home on the phone', seq: 3, journal: 7, kind: 'image' }, { ticket: 'v2', title: 'Gone', seq: 2, journal: 6, kind: 'image' }] } }), shot = n => s.page.locator(`[data-visual=v${n}] >> visible=true`)
    await s.page.evaluate(src => { window.offlineVoyage.visual = async ticket => ticket === 'v1' ? src : null }, screen)
    await s.page.locator('[data-voyage-views] [data-view=results]').click(); await shot(1).waitFor()
    await shot(1).click(); await s.canvas.waitFor(); await s.rest()
    check(`a Screenshot among the evidence opens the same way, and goes to First mate, ${s.at}`, await s.line.getAttribute('placeholder') === 'Tell First mate about it' && !await s.page.locator('dialog[data-player][open]').count())
    await s.page.keyboard.press('Escape'); await s.rest()
    check(`closed, the keyboard is on its button again, ${s.at}`, await s.page.evaluate(() => document.activeElement.dataset.visual) === 'v1')
    await shot(1).click(); await s.canvas.waitFor(); await s.rest(); await s.ring(.5, .4, .3, .06); await s.line.fill('Lower.'); await s.layer.locator('[type=submit]').click(); await s.rest(500)
    const all = await s.sent()
    check(`it goes once, and is said by its button, ${s.at}`, all.length === 1 && all[0].role === 'first-mate' && /^Home on the phone\.png, marked /.test(all[0].pictures[0].name) && all[0].about?.id === 'alpha-one' && /^Sent to First mate/.test(await s.page.locator('[data-recording] [data-picture-went] >> visible=true').innerText()), all)
    await s.shot('r6-evidence')
    await shot(2).click(); await s.rest()
    check(`one that can’t be read says so where it did, ${s.at}`, /Evidence unavailable/.test(await s.page.locator('dialog[data-player][open]').innerText()) && !await s.layer.count())
    await s.context.close()
  } catch (e) { check(`could not go on among the evidence, ${theme}`, false, e.message.split('\n').slice(0, 3)) }
}
;(async () => {
  const browser = await pw.chromium.launch({ executablePath: EXE, headless: true, args: ['--disable-background-networking'] })
  const first = await open(browser, { width: 390, height: 844, theme: 'midnight', crew: kit.theirs })
  await first.page.locator('#home-crew-first-mate').waitFor()
  const screen = 'data:image/png;base64,' + (await first.page.screenshot()).toString('base64')
  await first.context.close()
  const listed = [{ slug: 'alpha-one', title: 'Home on the phone', status: 'active', recorded: true }]
  const journal = { ...showing(listed, 'alpha-one'), decisions: [], steps: [handed('s1', 'Put what waits first', 'builder'), handed('s2', 'Draw the empty Home', 'illustrator')] }

  async function start(o) {
    const s = await kit.start(browser, { own: true, journal, ...o, async first(page) {
      await page.evaluate(src => { window.offlineVoyage.picture = async ticket => ticket.startsWith('shot-') ? { src } : null }, screen)
      await page.locator('#home-continue').click()
    } })
    s.step = async id => { await s.page.locator('[data-voyage-views] [data-view=plan]').click(); await s.page.locator(`button[data-open-step=${id}] >> visible=true`).first().click(); await s.page.locator(`[data-result-picture=shot-${id}] img >> visible=true`).waitFor() }
    s.went = id => s.page.locator('figure', { has: s.page.locator(`[data-result-picture=shot-${id}]`) }).locator('[data-picture-went] >> visible=true')
    s.shown = id => s.page.locator(`[data-result-picture=shot-${id}] >> visible=true`)
    return s
  }
  for (const [width, theme] of [[390, 'midnight'], [390, 'fieldnotes'], [1440, 'midnight'], [1440, 'fieldnotes']]) try {
    const s = await start({ width, theme })
    await s.step('s1'); await s.rest()
    await s.shown('s1').scrollIntoViewIfNeeded(); await s.shot('r1-result')
    check(`one that can’t be read opens nothing, ${s.at}`, await s.page.locator('[data-result-picture=gone-s1] >> visible=true').innerText() === 'This picture can’t be shown now.')
    await s.shown('s1').locator('[data-picture-open]').focus(); await s.page.keyboard.press('Enter'); await s.canvas.waitFor(); await s.rest()
    check(`it opens, and says who gets it, ${s.at}`, await s.line.getAttribute('placeholder') === 'Tell Builder about it' && await s.layer.locator('[type=submit]').isDisabled(), await s.line.getAttribute('placeholder'))
    await s.page.keyboard.press('Escape'); await s.rest()
    check(`closed, nothing is sent, and the keyboard is on the picture again, ${s.at}`, !(await s.sent()).length && await s.page.evaluate(() => document.activeElement.matches('[data-picture-open]')))
    await s.shown('s1').locator('[data-picture-open]').click(); await s.canvas.waitFor(); await s.rest()
    await s.ring(.5, .4, .3, .06); await s.line.fill('More room above this.'); await s.rest(); await s.shot('r2-marked')
    await s.page.keyboard.press('Escape'); await s.rest()
    check(`closed without sending, it says where the marks are, ${s.at}`, /^Not sent yet\. It’s in your message to Builder\.\s+Open the conversation$/.test((await s.went('s1').innerText()).trim()) && !(await s.sent()).length, await s.went('s1').innerText())
    await s.shot('r2-not-sent')
    await s.shown('s1').locator('[data-picture-open]').click(); await s.canvas.waitFor(); await s.rest(); await s.act('undo').click(); await s.rest(); await s.line.fill(''); await s.page.keyboard.press('Escape'); await s.rest()
    check(`with the marks taken off again, that isn’t said any more, ${s.at}`, !await s.went('s1').count())
    await s.shown('s1').locator('[data-picture-open]').click(); await s.canvas.waitFor(); await s.rest(); await s.ring(.5, .4, .3, .06); await s.line.fill('More room above this.'); await s.rest()
    await s.layer.locator('[type=submit]').click(); await s.rest(500)
    const all = await s.sent(), one = all[0], drawn = one && await kit.pink(s.page, await s.page.evaluate(n => window.__press.files[n - 1], +one.pictures[0].file))
    check(`it goes once, to who made it, with the marks and which result it is of, ${s.at}`, all.length === 1 && one.role === 'builder' && one.text === 'More room above this.' && /^home-390\.png, marked /.test(one.pictures[0].name) && drawn[0] > 300 && one.about?.kind === 'Result' && one.about.id === 've_hs1 in Voyage alpha-one', all)
    check(`and it is said under the picture, on the page they were on, ${s.at}`, /^Sent to Builder\.\s+Open the conversation$/.test((await s.went('s1').innerText()).trim()) && await s.page.evaluate(() => document.activeElement.matches('[data-picture-open]')), await s.shown('s1').innerText())
    const top = () => s.page.evaluate(() => document.querySelector('main').scrollTop), was = await top()
    await s.page.evaluate(() => { const p = window.__press; p.journal = { ...p.journal, revision: 2, voyage: { ...p.journal.voyage, goal: 'Another goal.' } }; p.tell('voyage-changed') }); await s.rest(500)
    check(`news on the page leaves the page, the keyboard and that line where they are, ${s.at}`, /^Sent to Builder/.test(await s.went('s1').innerText()) && Math.abs(await top() - was) < 2 && await s.page.evaluate(() => document.activeElement.matches('[data-picture-open]')), [was, await top(), await s.page.evaluate(() => document.activeElement.outerHTML.slice(0, 90))])
    check(`the result’s own picture is as it was, ${s.at}`, await s.shown('s1').locator('img').getAttribute('src') === screen)
    await s.shot('r3-sent')
    await s.went('s1').locator('button').click(); await s.page.locator('[data-own=builder] [data-own-item=you] img >> visible=true').waitFor(); await s.rest()
    await s.shot('r4-conversation')
    const has = await s.page.locator('[data-own=builder] [data-own-item=you]').innerText()
    check(`the conversation has it, and names the result it is about, ${s.at}`, /More room above this/.test(has) && has.includes(one.about.name) && one.about.name.length > 3, has)
    check(`nothing went wrong, ${s.at}`, !(await s.page.evaluate(() => window.__press.errors)).length, await s.page.evaluate(() => window.__press.errors))
    await s.context.close()
  } catch (e) { check(`could not go on at ${width} ${theme}`, false, e.message.split('\n').slice(0, 3)) }
  try {
    const s = await start({ width: 390, theme: 'midnight' })
    await s.step('s2'); await s.shown('s2').locator('[data-picture-open]').click(); await s.canvas.waitFor(); await s.rest()
    check('of one nobody can write to, it goes to First mate', await s.line.getAttribute('placeholder') === 'Tell First mate about it')
    await s.line.fill('Darker.'); await s.layer.locator('[type=submit]').click(); await s.rest(500)
    check('sent to First mate too, the page they were on stays', (await s.sent()).length === 1 && /^Sent to First mate/.test(await s.went('s2').innerText()))
    await s.shown('s2').locator('[data-picture-open]').click(); await s.canvas.waitFor(); await s.rest()
    await s.page.evaluate(() => { window.__press.refuse = true })
    await s.ring(.5, .4, .3, .06); await s.line.fill('Brighter.'); await s.layer.locator('[type=submit]').click(); await s.rest(500)
    check('one that didn’t go says so, and is still in the message', /^It didn’t go\. It’s back in your message to First mate\./.test((await s.went('s2').innerText()).trim()), await s.shown('s2').innerText())
    await s.shot('r5-not-sent')
    await s.page.evaluate(() => { window.__press.refuse = false })
    await s.went('s2').locator('button').click(); await s.thumbs.waitFor(); await s.rest()
    check('with its words', await s.thumbs.count() === 1 && await s.box.locator('textarea[data-crew-composer]').inputValue() === 'Brighter.')
    await s.context.close()
  } catch (e) { check('could not go on with First mate', false, e.message.split('\n').slice(0, 3)) }
  await besides(start, journal, screen)
  await browser.close()
  ended(results.length, results.filter(ok => !ok).length)
})()
