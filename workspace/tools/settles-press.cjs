// Development only. The moment in which a button that changes something takes no press: it looks unready for as long, it starts
// when the button is new, has moved or asks another thing, and never when it is drawn anew where it stood or moved by what he
// writes in its own form. One that only tries again has none.
// Pressed in headless Chromium against a staged renderer, with a fake host.
//
//   MARLOTTE_DIALOGUE_STAGE=<staged src> node workspace/tools/settles-press.cjs
//
// Stage as crew-press.cjs says. Prints one line per check and exits 1 if any fails.
const { open, showing, v, crewRole, pw, EXE } = require('./mission-press.cjs')
const { ended } = require('./ending.cjs')
const { named } = require('../../desktop/step-needs.cjs')
// Each button the rule names, as it is written there: one added to it is pressed here too.
const RULE = /^const ANSWERS = '(.*)'$/m.exec(require('node:fs').readFileSync(require('node:path').join(__dirname, '../browser/settles.ts'), 'utf8'))[1]
const MARKS = [...RULE.replace(/:not\([^)]*\)/g, '').matchAll(/\[(data-[a-z-]+)(?:=([a-z]+))?\]/g)].map(([, name, value]) => ({ name, value }))
let all = 0, failed = 0
const check = (name, ok, seen) => { all++; if (!ok) failed++; console.log((ok ? 'PASS ' : 'FAIL ') + name + (ok ? '' : ' | ' + JSON.stringify(seen))) }
const by = { level: 'recorded', by: 'first-mate', agent: true, at: '2026-12-16T21:30:00Z' }
const asks = apart => named({ role: 'first-mate', of: 'engineer', kind: 'apart', voyage: 'harbor', step: 's1', title: 'Sounding 1', press: 'bring', on: 've_9', apart: { bring: 've_9', leave: 've_9', ...apart } })
const journal = (apart, title = 'Sounding 2', more = {}) => showing([v('harbor', 'Harbor map', 'ship', { started: true })], 'harbor', { asking: apart ? [asks(apart)] : [], decisions: [], steps: [{ id: 's2', title, status: 'waiting', ...by }], ...more })
// Something that comes in above what `selector` finds.
const push = (page, selector) => page.evaluate(selector => { const d = document.createElement('div'); d.style.height = '60px'; [...document.querySelectorAll(selector)].find(x => x.getClientRects().length).before(d) }, selector)
// How each button a selector finds looked in every frame since, and whether any was drawn anew.
const watch = (page, selector) => page.evaluate(selector => { const w = window.watched = { unready: 0, frames: 0, anew: false, first: document.querySelector(selector), ys: [] }
  const see = () => { const b = [...document.querySelectorAll(selector)].find(b => b.getClientRects().length); if (window.watched !== w) return; if (b) { w.frames++; if (b.ariaDisabled === 'true') w.unready++; if (w.first && b !== w.first) w.anew = true; const y = Math.round(b.getBoundingClientRect().y); if (w.ys.at(-1) !== y) w.ys.push(y) } requestAnimationFrame(see) }; see() }, selector)
const looked = page => page.evaluate(() => { const { unready, frames, anew, ys } = window.watched; return { unready, frames, anew, ys } })
const middle = async b => { const r = await b.boundingBox(); return [r.x + r.width / 2, r.y + r.height / 2] }

// The one rule, for each button in it: every press in 900 ms either lands or finds the button looking unready, when it is new and
// when it has moved.
async function rule(browser) {
  const { page, context } = await open(browser, { journal: journal() })
  for (const { name, value } of MARKS) {
    const mark = name + (value ? `="${value}"` : ''), foot = name.endsWith('-foot')
    const drawn = top => page.evaluate(([mark, foot, top]) => { document.querySelector('#here')?.remove(); const d = document.createElement('div'); d.id = 'here'; d.style.cssText = `position:fixed;z-index:9999;left:300px;top:${top}px`
      d.innerHTML = `<div ${foot ? mark : ''}><button type="button" ${foot ? '' : mark}>Press</button></div>`; d.onclick = e => { e.stopPropagation(); window.took = true }; document.body.append(d) }, [mark, foot, top])
    const press = async () => { const all = [], b = page.locator('#here button')
      await page.evaluate(() => { window.since = performance.now(); window.onmouseup = () => { window.took = false; window.was = [Math.round(performance.now() - window.since), document.querySelector('#here button').ariaDisabled === 'true'] } })
      for (let n = 0; n < 9; n++) { await page.mouse.click(...await middle(b)); all.push(await page.evaluate(() => [...window.was, window.took])); await page.waitForTimeout(90) }
      return all }
    // Within one frame of the move nothing of it is on screen yet, and one more may lie between the end and how that looks.
    const agree = all => all[1][1] && all.at(-1)[2] && all.every(([at, unready, took]) => took !== unready || (took ? at >= 580 && at < 700 : at < 34))
    await drawn(200); const fresh = await press()
    await watch(page, '#here button'); for (let i = 0; i < 5; i++) { await drawn(200); await page.waitForTimeout(60) }
    const again = await looked(page); await drawn(260); const moved = await press()
    check(`[${mark}] looks unready for as long as it takes no press, new and moved, and never when drawn anew in its place`, agree(fresh) && again.anew && !again.unready && agree(moved), { fresh, again, moved })
  }
  await context.close()
}

// What he writes moves the buttons under it, and that is his own doing. What comes in from elsewhere isn't.
async function writing(browser) {
  const questions = ['Which chart?', 'Which harbor?', 'Which coast?'].map((question, i) => ({ entry: 've_2' + i, question, choices: [{ choice: 'This one' }, { choice: 'That one' }] }))
  const { page, context } = await open(browser, { journal: journal(null, 'Sounding 2', { quiz: { id: 'q1', questions, answers: [null, null, null] } }) })
  await page.evaluate(() => { window.sent = []; window.offlineVoyage.quiz = r => { window.sent.push(r.words); return new Promise(() => {}) } })
  await page.locator('nav [role=treeitem]', { hasText: 'Harbor map' }).click()
  await page.locator('[data-voyage-views] [data-view=questions] >> visible=true').click()
  const GO = '[data-quiz-answer]', field = page.locator('[data-quiz-form] textarea >> visible=true'), go = page.locator(GO + ' >> visible=true')
  await field.waitFor(); await field.click(); await page.waitForTimeout(900)
  const tall = async () => (await field.boundingBox()).height, grow = async () => { const was = await tall(); for (let n = 0; n < 60 && await tall() === was; n++) await page.keyboard.type('chart ') }
  await watch(page, GO); await grow(); await page.waitForTimeout(700)
  let s = await looked(page); check('A line he adds moves the button, which stays ready', s.ys.length > 1 && !s.unready, s)
  await page.locator('label[data-quiz-choice] >> visible=true').first().click(); await page.waitForTimeout(700)
  s = await looked(page); check('So does a line that says his words go with a choice', !s.unready && /added as a note/.test(await page.locator('[data-quiz-form] [data-both] >> visible=true').innerText()), s)
  await field.focus(); await page.evaluate(() => { window.grown = false; const f = document.activeElement, was = f.offsetHeight; f.addEventListener('input', () => { if (f.offsetHeight > was) window.grown = true }) })
  // Pushed in the very moment that he writes a line.
  await page.evaluate(() => window.addEventListener('input', () => setTimeout(() => { const d = document.createElement('div'); d.style.height = '60px'; [...document.querySelectorAll('[data-quiz]')].find(x => x.getClientRects().length).before(d) }), { once: true }))
  await page.keyboard.press('Shift+Enter'); await page.waitForTimeout(40); const unready = await go.getAttribute('aria-disabled'); await page.mouse.click(...await middle(go))
  check('Pushed by something else as he writes, it takes no press and looks unready', unready === 'true' && await page.evaluate(() => window.grown && !window.sent.length), [unready, await page.evaluate(() => [window.grown, window.sent])])
  await page.waitForTimeout(700); await grow(); await page.mouse.click(...await middle(go)); await page.waitForTimeout(60)
  check('Pressed as soon as the box has grown, it goes', await page.evaluate(() => window.sent.length) === 1, await page.evaluate(() => window.sent))
  await context.close()
}

// An answer to First mate that didn't go: the buttons stand where they did, and what they ask may be another thing.
async function refused(browser) {
  const ask = { id: 'n1', at: by.at, rev: 1, kind: 'tool', use: 't8', name: 'Bash', running: true, input: { command: 'npm test', description: 'Run the tests' }, ask: { state: 'waiting', always: 'Always allow npm test' } }
  const mate = { ...crewRole('first-mate', 'First mate', 'idle', { running: true }), own: true }
  const { page, context } = await open(browser, { journal: journal(), crew: { state: 'ready', login: 'shared', roles: [mate] }, own: [ask] })
  await page.evaluate(() => { window.offlineVoyage.crew.own.act = async r => { if (r.action === 'answer') { window.__press.own.push(r); return { refused: 'state' } } return { ok: true } } })
  await page.locator('#home-crew-first-mate').click(); await page.locator('[data-home-whole]').click()
  const box = page.locator('[data-own=first-mate] [data-own-box] >> visible=true'), words = box.locator('[data-own-words]'), asked = () => page.evaluate(() => window.__press.own.length)
  await box.locator('[data-own-act=allow]').waitFor(); await page.waitForTimeout(900)
  // The line that says why comes in above once, and moves them. After that they stand still.
  await box.locator('[data-own-act=allow]').click(); await page.waitForTimeout(900)
  for (const act of ['allow', 'always', 'deny', 'instead']) {
    if (act === 'instead') await words.fill('Only the two harbors')
    const b = box.locator(`[data-own-act=${act}]`), had = await asked(), at = await middle(b)
    await page.mouse.click(...at); await page.waitForFunction(n => window.__press.own.length === n, had + 1); await page.waitForTimeout(40)
    const seen = [await b.getAttribute('aria-disabled'), await b.getAttribute('data-settling'), await middle(b)]
    if (act === 'instead') { await words.focus(); await page.keyboard.press('Enter') } else await page.mouse.click(...at)
    await page.waitForTimeout(60)
    check(`Refused, ${act} stands where it did, looks unready and takes no second answer`, seen[0] === 'true' && seen[1] === '' && String(seen[2]) === String(at) && await asked() === had + 1 && (act !== 'instead' || await words.inputValue() === 'Only the two harbors'), [seen, at, await asked() - had])
    await page.waitForTimeout(700)
    check(`and is ready a moment later, ${act}`, await b.getAttribute('aria-disabled') === null && await b.getAttribute('data-settling') === null && await b.isEnabled())
  }
  const had = await asked(); await words.focus(); await page.keyboard.press('Enter'); await page.waitForTimeout(60)
  check('A Return after it sends the words once', await asked() === had + 1 && await page.evaluate(() => window.__press.own.at(-1).message) === 'Only the two harbors', await asked() - had)
  await context.close()
}

;(async () => {
  const browser = await pw.chromium.launch({ executablePath: EXE, headless: true })
  const BRING = '[data-needs] [data-quiz-press=bring]'
  const visit = async apart => {
    const { page, context } = await open(browser, { journal: journal(apart) })
    await page.evaluate(() => { window.moved = []; window.offlineVoyage.quiz = async r => { window.moved.push(r.action); return true } })
    await page.locator('nav [role=treeitem]', { hasText: 'Harbor map' }).click()
    const b = page.locator(BRING + ' >> visible=true'); await b.waitFor()
    return { page, context, b, moved: () => page.evaluate(() => window.moved.join()), change: title => page.evaluate(next => window.__press.change(next), journal(apart, title)) }
  }
  try {
    {
      const { page, context, b, moved, change } = await visit({ why: 'rewritten' })
      check('Put it in is what it says', await b.innerText() === 'Put it in', await b.innerText())
      await page.waitForTimeout(900); await watch(page, BRING)
      await change('Sounding 2, again'); await page.waitForTimeout(900)
      const still = await looked(page); check('With something else changed on the page, Put it in stays ready', still.frames > 5 && !still.unready && still.ys.length === 1, still)
      await push(page, '[data-needs]'); await page.mouse.click(...await middle(b))
      check('Pushed down, it takes no press and looks unready', await moved() === '' && await b.getAttribute('aria-disabled') === 'true' && await b.evaluate(b => getComputedStyle(b).opacity) === '0.5', [await moved(), await b.evaluate(b => b.outerHTML)])
      await page.waitForTimeout(700); check('and is ready a moment later', await b.getAttribute('aria-disabled') === null)
      await page.mouse.click(...await middle(b)); await page.waitForTimeout(200); check('and puts it in with one press', await moved() === 'bring', await moved())
      await context.close()
    }
    {
      const { page, context, b, moved, change } = await visit({ why: 'dirty' })
      await watch(page, BRING); await push(page, '[data-needs]')
      await page.mouse.click(...await middle(b)); await page.waitForTimeout(100)
      const s = await looked(page); check('Try again takes a press the moment it has moved, and never looks unready', await b.innerText() === 'Try again' && await moved() === 'bring' && !s.unready && s.ys.length > 1, [await moved(), s])
      await context.close()
    }
    // Three answers side by side in the plan, each doing something else to his project: a thumb must hit the one it means.
    for (const width of [390, 1440]) {
      const hand = { role: 'engineer', state: 'apart', why: 'rewritten', branch: 'main', there: 've_9', bring: 've_9', leave: 've_9' }
      const { page, context } = await open(browser, { width, height: 844, journal: journal(null, 'Sounding 2', { steps: [{ id: 's1', title: 'Sounding 1', role: 'engineer', status: 'done', placed: false, hand, ...by }, { id: 's2', title: 'Sounding 2', status: 'waiting', ...by }] }) })
      if (width === 390) await page.locator('[data-rail-toggle]').click()
      await page.locator('nav [role=treeitem]', { hasText: 'Harbor map' }).click(); await page.locator('[data-voyage-views] [data-view=plan]').click()
      const row = page.locator('[data-moves] button >> visible=true'); await row.first().waitFor(); await page.waitForTimeout(400)
      const at = await row.evaluateAll(all => all.map(b => { const r = b.getBoundingClientRect(); return [b.innerText, r.left, r.right, r.height] }))
      check(`${width}: the plan’s three answers are ${width === 390 ? 'tall enough for a thumb and ' : ''}clear of each other`, at.length === 3 && at.every(([, , , h]) => h >= (width === 390 ? 44 : 28)) && at.every((b, i) => !i || b[1] - at[i - 1][2] >= 8), at)
      if (process.argv[2]) await page.screenshot({ path: `${process.argv[2]}/${width}-three-answers.png` })
      await context.close()
    }
    await rule(browser)
    await writing(browser)
    await refused(browser)
  } catch (error) { check('could not go on', false, error.message.split('\n').slice(0, 3).join(' ')) } finally { await browser.close() }
  ended(all, failed)
})()
