// Development only. The moment in which a button that changes something takes no press: it looks unready for as long, it starts
// when the button is new or has moved, and never when it is drawn anew where it stood. One that only tries again has none.
// Pressed in headless Chromium against a staged renderer, with a fake host.
//
//   MARLOTTE_DIALOGUE_STAGE=<staged src> node workspace/tools/settles-press.cjs
//
// Stage as crew-press.cjs says. Prints one line per check and exits 1 if any fails.
const { open, showing, v, pw, EXE } = require('./mission-press.cjs')
const { ended } = require('./ending.cjs')
const { named } = require('../../desktop/step-needs.cjs')
let all = 0, failed = 0
const check = (name, ok, seen) => { all++; if (!ok) failed++; console.log((ok ? 'PASS ' : 'FAIL ') + name + (ok ? '' : ' | ' + JSON.stringify(seen))) }
const by = { level: 'recorded', by: 'first-mate', agent: true, at: '2026-12-16T21:30:00Z' }
const asks = apart => named({ role: 'first-mate', of: 'engineer', kind: 'apart', voyage: 'harbor', step: 's1', title: 'Sounding 1', press: 'bring', on: 've_9', apart: { bring: 've_9', leave: 've_9', ...apart } })
// `above` is how many results wait for him too, each with a row over it.
const journal = (apart, above, title = 'Sounding 2') => showing([v('harbor', 'Harbor map', 'ship', { started: true })], 'harbor', { asking: [asks(apart)], decisions: [],
  steps: [{ id: 's2', title, status: 'waiting', ...by }, ...Array.from({ length: above }, (_, i) => ({ id: 'r' + i, title: 'Result ' + i, status: 'running', ...by, assignment: { entry: 've_a' + i, step: 'r' + i, holder: { role: 'engineer', provider: 'claude' }, ...by, checks: [],
    handback: { ...by, entry: 've_h' + i, seq: i + 1, outcome: 'It’s done.', claims: [], commits: [], refs: [] } } }))] })
// How each button a selector finds looked in every frame since, and whether any was drawn anew.
const watch = (page, selector) => page.evaluate(selector => { const w = window.watched = { unready: 0, frames: 0, anew: false, first: document.querySelector(selector), ys: [] }
  const see = () => { const b = [...document.querySelectorAll(selector)].find(b => b.getClientRects().length); if (window.watched !== w) return; if (b) { w.frames++; if (b.ariaDisabled === 'true') w.unready++; if (w.first && b !== w.first) w.anew = true; const y = Math.round(b.getBoundingClientRect().y); if (w.ys.at(-1) !== y) w.ys.push(y) } requestAnimationFrame(see) }; see() }, selector)
const looked = page => page.evaluate(() => { const { unready, frames, anew, ys } = window.watched; return { unready, frames, anew, ys } })
const middle = async b => { const r = await b.boundingBox(); return [r.x + r.width / 2, r.y + r.height / 2] }

;(async () => {
  const browser = await pw.chromium.launch({ executablePath: EXE, headless: true })
  const BRING = '[data-needs] [data-quiz-press=bring]'
  const visit = async apart => {
    const { page, context } = await open(browser, { journal: journal(apart, 0) })
    await page.evaluate(() => { window.moved = []; window.offlineVoyage.quiz = async r => { window.moved.push(r.action); return true } })
    await page.locator('nav [role=treeitem]', { hasText: 'Harbor map' }).click()
    const b = page.locator(BRING + ' >> visible=true'); await b.waitFor()
    return { page, context, b, moved: () => page.evaluate(() => window.moved.join()), change: (...to) => page.evaluate(next => window.__press.change(next), journal(apart, ...to)) }
  }
  try {
    {
      const { page, context, b, moved, change } = await visit({ why: 'rewritten' })
      check('Put it in is what it says', await b.innerText() === 'Put it in', await b.innerText())
      await page.waitForTimeout(900); await watch(page, BRING)
      await change(0, 'Sounding 2, again'); await page.waitForTimeout(900)
      const still = await looked(page); check('With something else changed on the page, Put it in stays ready', still.frames > 5 && !still.unready && still.ys.length === 1, still)
      await change(1); await page.locator('[data-needs]', { hasText: 'Result 0' }).locator('visible=true').first().waitFor(); await page.mouse.click(...await middle(b))
      check('Pushed down by a result, it takes no press and looks unready', await moved() === '' && await b.getAttribute('aria-disabled') === 'true' && await b.evaluate(b => getComputedStyle(b).opacity) === '0.5', [await moved(), await b.evaluate(b => b.outerHTML)])
      await page.waitForTimeout(700); check('and is ready a moment later', await b.getAttribute('aria-disabled') === null)
      await page.mouse.click(...await middle(b)); await page.waitForTimeout(200); check('and puts it in with one press', await moved() === 'bring', await moved())
      await context.close()
    }
    {
      const { page, context, b, moved, change } = await visit({ why: 'dirty' })
      await watch(page, BRING); await change(1); await page.locator('[data-needs]', { hasText: 'Result 0' }).locator('visible=true').first().waitFor()
      await page.mouse.click(...await middle(b)); await page.waitForTimeout(100)
      const s = await looked(page); check('Try again takes a press the moment it has moved, and never looks unready', await b.innerText() === 'Try again' && await moved() === 'bring' && !s.unready, [await moved(), s])
      await context.close()
    }
    // The one rule, for each button it is for.
    const { page, context } = await open(browser, { journal: journal({ why: 'dirty' }, 0) })
    for (const [name, mark] of Object.entries({ Accept: 'data-sitting-action="accept"', 'Allow once': 'data-own-act="allow"', Approve: 'data-approve-yes', Start: 'data-quiz-press="start"', 'Put it in': 'data-quiz-press="bring"', 'Leave it out': 'data-quiz-press="leave"' })) {
      const drawn = top => page.evaluate(([html, top]) => { document.querySelector('#here')?.remove(); const d = document.createElement('div'); d.id = 'here'; d.style.cssText = `position:fixed;z-index:9999;left:300px;top:${top}px`; d.innerHTML = html; document.body.append(d) }, [`<div data-approve-foot><button type="button" ${mark}>${name}</button></div>`, top])
      const unready = () => page.evaluate(() => document.querySelector('#here button').ariaDisabled === 'true')
      await drawn(200); const fresh = [await unready()]; await page.waitForTimeout(750); fresh.push(await unready())
      await watch(page, '#here button'); for (let i = 0; i < 5; i++) { await drawn(200); await page.waitForTimeout(60) }
      const again = await looked(page); await drawn(260); await page.waitForTimeout(60); const moved = await unready()
      check(`${name} is unready when new and when moved, and not when drawn anew in its place`, JSON.stringify(fresh) === '[true,false]' && again.anew && !again.unready && moved, { fresh, again, moved })
    }
    await context.close()
  } catch (error) { check('could not go on', false, error.message.split('\n').slice(0, 3).join(' ')) } finally { await browser.close() }
  ended(all, failed)
})()
