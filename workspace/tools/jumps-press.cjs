// Development only. The ways through a long conversation: back to the owner's own messages, and on to the end. Headless
// Chromium against a staged renderer.
//
//   MARLOTTE_DIALOGUE_STAGE=<staged src> node workspace/tools/jumps-press.cjs [new folder for pictures and a clip]
//
// Prints one line per check and exits 1 if any fails.
const fs = require('node:fs'), path = require('node:path')
const { open, showing, crewRole, v, pw, EXE } = require('./mission-press.cjs'), { ended } = require('./ending.cjs'), shots = process.argv[2]
const results = [], check = (what, ok, saw) => { results.push(!!ok); console.log((ok ? 'PASS ' : 'FAIL ') + what + (ok ? '' : ' | ' + JSON.stringify(saw))) }
const ASKED = ['Which classes get a reminder first?', 'What if somebody books late?', 'Can they turn it off?', 'When does it go out?', 'Who sees that one was sent?', 'What is left to do?']
const more = 'The weekly classes come first, because their lists are complete. A reminder goes out the evening before, and once only. '
const turn = (text, n) => [{ kind: 'you', text }, { kind: 'role', text: `Short answer: yes, number ${n + 1}.\n\n${more.repeat(3)}\n\n${more.repeat(4)}` }, { kind: 'role', text: more.repeat(3 + n % 2) }]
const said = ASKED.flatMap(turn)

async function talk(browser, { width = 1200, theme = 'fieldnotes', reduce, own = said } = {}) {
  const s = await open(browser, { width, height: width < 500 ? 844 : 860, theme, own, layouts: () => ({ show: 'hidden' }), journal: showing([v('reminders', 'Remind students', 'mission:studio')], 'reminders'),
    crew: { state: 'ready', login: 'shared', roles: [crewRole('first-mate', 'First mate', 'idle', { running: true, own: true })] } }), { page } = s
  await page.emulateMedia({ reducedMotion: reduce ? 'reduce' : 'no-preference' })
  await page.evaluate(() => document.querySelector('[data-place=conversations], [data-link=conversations]').click())
  await page.locator('[data-own-open=first-mate]').click()
  await page.locator('[data-own-item=you]').first().waitFor(); await page.waitForTimeout(500)
  const back = page.locator('[data-own-back]'), below = page.locator('[data-own-below] button:not([data-own-back])'), scroller = page.locator('[data-own-scroll]')
  const box = await scroller.boundingBox(); await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  return { ...s, back, below, scroller, top: () => scroller.evaluate(x => x.scrollTop), left: () => scroller.evaluate(x => x.scrollHeight - x.clientHeight - x.scrollTop),
    wheel: async (by, times = 1) => { for (let i = 0; i < times; i++) { await page.mouse.wheel(0, by); await page.waitForTimeout(40) } await page.waitForTimeout(250) },
    // Which of their messages stands at the top of what can be read, and how far from it.
    lands: () => page.evaluate(() => { const top = document.querySelector('[data-own-scroll]').getBoundingClientRect().top + document.querySelector('[data-own-head]').offsetHeight + 16
      const all = [...document.querySelectorAll('[data-own-item=you]')].map((x, n) => ({ n, by: Math.round(x.getBoundingClientRect().top - top) })); return all.sort((a, b) => Math.abs(a.by) - Math.abs(b.by))[0] }),
    adds: (...lines) => page.evaluate(lines => { const m = window.__press.mate; for (const x of lines) { const id = 'n' + (m.order.length + 1); m.rev++; m.items.push({ id, at: new Date().toISOString(), rev: m.rev, ...x }); m.order.push(id) } window.__heard?.own?.forEach(f => f(null)); window.__press.tell('own') }, lines),
    shot: async name => { if (shots) await page.screenshot({ path: path.join(shots, name + '.png') }) } }
}
const part = async (what, run) => { try { await run() } catch (e) { check(what + ': could not go on', false, e.message.split('\n').slice(0, 3)) } }

async function look(browser, width, theme) {
  const at = `${width} ${theme}`, s = await talk(browser, { width, theme }), { page, back, below } = s
  check(`${at}: at the end there is nothing to press`, await back.isHidden() && await below.isHidden())
  await s.shot(`${width}-${theme}-1-end`)
  await s.wheel(-60)
  const size = await s.scroller.evaluate(x => x.clientHeight), words = await page.evaluate(() => [...document.querySelectorAll('[data-own-item=role]')].at(-1).getBoundingClientRect().top)
  await s.wheel(-120, 3)
  const now = await page.evaluate(() => [...document.querySelectorAll('[data-own-item=role]')].at(-1).getBoundingClientRect().top)
  check(`${at}: scrolled up, both are there, and the words moved only as far as they were scrolled`, await back.isVisible() && size === await s.scroller.evaluate(x => x.clientHeight) && await below.innerText() === 'Latest' && Math.abs(now - words - 360) <= 2, [now - words, await below.allInnerTexts()])
  await s.shot(`${width}-${theme}-2-up`)
  const over = await page.evaluate(() => { const r = x => document.querySelector(x).getBoundingClientRect(), b = r('[data-own-back]'), l = r('[data-own-below] button'), h = r('[data-own-head]'), s = r('[data-own-scroll]'), box = r('[data-own-frame]')
    return { top: b.top >= h.top && b.bottom <= h.bottom, foot: (() => { const row = document.querySelector('[data-own-below]'), w = row.getBoundingClientRect(), t = r('[data-own-thread]'); return l.bottom <= box.top && w.left <= t.left && w.right >= t.right && Math.abs(w.bottom - s.bottom) <= 1 && getComputedStyle(row).backgroundColor === getComputedStyle(document.querySelector('[data-own-head]')).backgroundColor })(), sizes: [b.width, b.height, l.width, l.height].map(Math.round), wide: document.documentElement.scrollWidth <= innerWidth } })
  check(`${at}: neither lies on the words or the message box`, over.top && over.foot && over.wide, over)
  if (width < 768) check(`${at}: each is a finger’s size`, over.sizes.every(x => x >= 44), over.sizes)
  const fill = () => back.evaluate(x => getComputedStyle(x).backgroundColor), clear = await fill(), b = await back.boundingBox()
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await page.mouse.down(); await page.waitForTimeout(200); const down = await fill()
  await page.mouse.up(); await page.waitForTimeout(600); const after = await fill()
  check(`${at}: it is filled only while it is held down`, down !== clear && after === clear, [clear, down, after])
  const says = await back.innerText(), tip = () => back.evaluate(x => { const a = getComputedStyle(x, '::after'), r = x.getBoundingClientRect(); return { shown: a.visibility, words: x.dataset.tip, top: Math.round(r.height + parseFloat(a.top) - r.height), left: r.right - parseFloat(a.width) } })
  await page.mouse.move(b.x - 200, b.y + 200); await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await page.waitForTimeout(500); const label = await tip()
  if (width > 768) await s.shot(`${width}-${theme}-4-hover`)
  check(`${at}: it says where it goes, and pointed at, its keys under it`, says === (width < 768 ? 'Previous' : 'Your previous message') && label.shown === 'visible' && label.words === '⌥⌘↑' && label.top > b.height && await back.getAttribute('aria-label') === 'Your previous message', [says, label])
  await s.wheel(120, 5); const seen = []
  for (let i = 0; i < 9 && await back.isVisible(); i++) { await back.click(); await page.waitForTimeout(550); const l = await s.lands(); seen.push(l); if (i === 0) await s.shot(`${width}-${theme}-3-previous`) }
  check(`${at}: each press goes one message further back, to its start, until the first`, seen.length >= 4 && seen.at(-1).n === 0 && seen.every((x, i) => (!i || x.n === seen[i - 1].n - 1) && (x.n === 0 || Math.abs(x.by) <= 2)), seen)
  await below.click(); await page.waitForTimeout(600)
  check(`${at}: and one press goes back to the end, where both are gone`, await s.left() <= 1 && await back.isHidden() && await below.isHidden(), await s.left())
  await s.context.close()
}

async function rest(browser) {
  await part('writing on', async () => {
    const s = await talk(browser), { page, back, below } = s
    await s.wheel(-120, 3); await back.click(); await page.waitForTimeout(500)
    const was = await s.lands(); await s.adds({ kind: 'role', text: more.repeat(6) }); await page.waitForTimeout(300)
    const now = await s.lands()
    check('what comes meanwhile moves nothing, and the one button says it is new', now.n === was.n && now.by === was.by && await below.isVisible() && await below.innerText() === 'New below', [was, now, await below.allInnerTexts()])
    await s.shot('new-below')
    await below.click(); await page.waitForTimeout(60); await s.adds({ kind: 'role', text: more.repeat(6) }); await page.waitForTimeout(700)
    check('more that comes on the way to the end is reached too', await s.left() <= 1, await s.left())
    await s.context.close()
  })
  await part('stopped', async () => {
    const s = await talk(browser), { page, back } = s
    await s.wheel(-120, 3); await back.click(); await page.waitForTimeout(30); await page.mouse.wheel(0, 10); await page.waitForTimeout(80)
    const was = await s.top(); await page.waitForTimeout(400)
    check('their own scrolling ends the slide', Math.abs(await s.top() - was) <= 1, [was, await s.top()])
    await s.context.close()
  })
  await part('reduced motion', async () => {
    const s = await talk(browser, { reduce: true }), { page, back } = s
    await s.wheel(-120, 3)
    const tops = await page.evaluate(async () => { const x = document.querySelector('[data-own-scroll]'), all = []; document.querySelector('[data-own-back]').click(); for (let i = 0; i < 12; i++) { all.push(x.scrollTop); await new Promise(requestAnimationFrame) } return all })
    check('with less motion it is there at once', new Set(tops).size === 1 && Math.abs((await s.lands()).by) <= 2, tops)
    await s.context.close()
  })
  await part('keys', async () => {
    const s = await talk(browser), { page, back, below } = s, on = () => page.evaluate(() => { const x = document.activeElement; return x.dataset.ownBack !== undefined ? 'back' : x.dataset.ownItem ?? x.tagName })
    await page.locator('[data-own-box] textarea').focus(); await page.keyboard.type('Half a sentence')
    await page.keyboard.press('Alt+Meta+ArrowUp'); await page.waitForTimeout(500)
    const one = await s.lands()
    check('⌥⌘↑ goes back from the message box, which keeps the keyboard and its words', Math.abs(one.by) <= 2 && await on() === 'TEXTAREA' && await page.locator('[data-own-box] textarea').inputValue() === 'Half a sentence', [one, await on()])
    check('and what it went to is said', /^Your message: /.test(await page.locator('[data-own] > p.visually-hidden').innerText()))
    // From the button after it, as Shift Tab comes to it.
    await page.locator('[data-own-head] [data-own-act=more]').evaluate(x => x.focus({ preventScroll: true })); const at = await s.top(); await page.keyboard.press('Shift+Tab'); await page.waitForTimeout(200)
    check('coming to it with the keyboard moves nothing', await on() === 'back' && Math.abs(await s.top() - at) <= 1, [await on(), at, await s.top()])
    await page.keyboard.press('Enter'); await page.waitForTimeout(500)
    check('Return goes one further, and the keyboard stays on it', (await s.lands()).n === one.n - 1 && await on() === 'back', [await s.lands(), await on()])
    for (let i = 0; i < 8 && await back.isVisible(); i++) { await page.keyboard.press('Enter'); await page.waitForTimeout(450) }
    check('at the first of them the keyboard is on that message', await on() === 'you', await on())
    await page.keyboard.press('Alt+Meta+ArrowDown'); await page.waitForTimeout(600)
    check('⌥⌘↓ goes to the end, with the keyboard in the message box', await s.left() <= 1 && await on() === 'TEXTAREA' && await below.isHidden(), [await s.left(), await on()])
    check('both have names a screen reader says', await back.getAttribute('aria-label') === 'Your previous message')
    await s.context.close()
  })
  // Beside a Voyage, and opened on Home under First mate's line, which has no strip of its own.
  for (const [where, width, go] of [['beside', 1200, async p => { await p.locator('nav [data-journey-row]').first().click(); await p.waitForTimeout(400); if (!await p.locator('[data-beside]:not([hidden]) [data-own-thread]').count()) await p.keyboard.press('Meta+j') }],
    ['beside', 390, async p => { await p.evaluate(() => document.querySelector('nav [data-journey-row]').click()); await p.waitForTimeout(400); if (!await p.locator('[data-beside]:not([hidden]) [data-own-thread]').count()) await p.keyboard.press('Meta+j') }],
    ['Home', 1200, async p => { await p.locator('nav [data-place=home]').click(); await p.locator('[data-home-mate] > button[aria-expanded]').first().click() }]]) await part(`${where} ${width}`, async () => {
    const s = await talk(browser, { width }), { page, back, below } = s
    await go(page); await page.waitForTimeout(700)
    const b = await s.scroller.boundingBox(); await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await s.wheel(-120, 4)
    await s.shot(`${where}-${width}`); const says = await back.innerText()
    if (width > 768) { await back.hover(); await page.waitForTimeout(500); await s.shot(`${where}-${width}-hover`) }
    const strip = await back.evaluate(x => !!x.closest('[data-own-head]')), wide = await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)
    await back.click(); await page.waitForTimeout(550)
    const top = await page.evaluate(() => { const s = document.querySelector('[data-own-scroll]').getBoundingClientRect().top + document.querySelector('[data-own-head]').offsetHeight + 16; return Math.min(...[...document.querySelectorAll('[data-own-item=you]')].map(x => Math.abs(x.getBoundingClientRect().top - s))) })
    await below.click(); await page.waitForTimeout(600)
    check(`${where} ${width}: both ways are there and work`, strip === (where !== 'Home') && wide && says === (where === 'Home' ? 'Your previous message' : 'Previous') && top <= 2 && await s.left() <= 1, [strip, wide, top, await s.left(), says])
    await s.context.close()
  })
}

async function presses(browser) {
  await part('the strip at the foot', async () => {
    const s = await talk(browser), { page, below } = s
    await s.wheel(-120, 4); const b = await below.boundingBox()
    // Nothing new is drawn while a press is down, but the page can still move, and the words with it.
    await s.adds({ kind: 'role', text: more.repeat(12) }); await page.waitForTimeout(300); const first = await below.innerText()
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await page.mouse.down(); await s.scroller.evaluate(x => { x.scrollTop = x.scrollHeight - x.clientHeight - 150 }); await page.waitForTimeout(300)
    const then = await below.innerText(), left = await s.left(); await page.mouse.up(); await page.waitForTimeout(600)
    check('a press begun on one thing it says ends on the same button when that changes meanwhile', first === 'New below' && then === 'Latest' && left > 100 && await s.left() <= 1, [first, then, left, await s.left()])
    await s.context.close()
  })
  for (const where of ['the conversation', 'Home']) await part('under the strip, ' + where, async () => {
    const s = await talk(browser, { own: [...said, { kind: 'you', text: 'How do I check it?' }, { kind: 'role', commands: ['npm test'], text: 'Run this:\n\n```sh\nnpm test\n```\n\n' + `${more.repeat(4)}\n\n`.repeat(4) }] }), { page, below } = s
    if (where === 'Home') { await page.locator('nav [data-place=home]').click(); await page.locator('[data-home-mate] > button[aria-expanded]').first().click(); await page.waitForTimeout(700) }
    const box = await s.scroller.boundingBox(); await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2); await s.wheel(-120, 3)
    const row = await page.locator('[data-own-below]').boundingBox(), middle = row.y + row.height / 2
    for (const act of ['run', 'copy']) {
      const button = page.locator(`[data-own-scroll] [data-own-act=${act}]`).last(), at = async () => { const r = await button.boundingBox(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 } }
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2); await s.wheel((await at()).y - middle)
      await page.evaluate(() => { window.__on = []; document.addEventListener('click', e => window.__on.push(e.target.closest('button')?.outerHTML.slice(0, 60) ?? 'none'), true) })
      const under = await at(), was = await s.top(); await page.waitForTimeout(700); await page.mouse.click(under.x, under.y); await page.waitForTimeout(500)
      const on = await page.evaluate(() => window.__on)
      check(`${where}: a press beside the button goes nowhere, nor to ${act}, which is hidden under it`, Math.abs(under.y - middle) <= 2 && await below.isVisible() && await s.top() === was && on.length > 0 && on.every(x => x === 'none'), [under, middle, was, await s.top(), on])
    }
    const around = () => s.scroller.evaluate(x => { let sum = 0; while ((x = x.parentElement)) sum += x.scrollTop; return sum })
    const was = await s.top(), still = await around(); await page.mouse.move(row.x + 40, middle); await s.wheel(-90); const wheeled = await s.top()
    const cdp = await s.context.newCDPSession(page), touch = (type, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: y === undefined ? [] : [{ x: row.x + 40, y }] })
    await touch('touchStart', middle); for (let i = 1; i <= 6; i++) { await touch('touchMove', middle + i * 15); await page.waitForTimeout(20) } await touch('touchEnd'); await page.waitForTimeout(200)
    const dragged = await s.top(); check(`${where}: a wheel and a finger on the strip scroll the conversation, and not the page around it`, await around() === still && was - wheeled === 90 && Math.abs(wheeled - dragged - 90) <= 20, [was, wheeled, dragged, still, await around()])
    await s.context.close()
  })
  await part('one quick press too many', async () => {
    const s = await talk(browser), { page, back } = s; await s.wheel(-120, 4)
    const b = await back.boundingBox(); let n = 0
    for (; n < 12; n++) { await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2); await page.waitForTimeout(80) }
    await page.waitForTimeout(600); const l = await s.lands()
    check('quick presses past the first message still end at it, and then the arrow goes', l.n === 0 && (Math.abs(l.by) <= 2 || await s.top() <= 1) && await back.isHidden(), [l, await s.top(), await back.isHidden()])
    await s.context.close()
  })
  for (const apart of [60, 120, 200]) await part(`two quick presses, ${apart} ms`, async () => {
    const s = await talk(browser), { page, back } = s; await s.wheel(-120, 4)
    await back.click(); await page.waitForTimeout(500); const one = (await s.lands()).n, b = await back.boundingBox(), press = () => page.mouse.click(b.x + b.width / 2, b.y + b.height / 2)
    await press(); await page.waitForTimeout(apart); await press(); await page.waitForTimeout(600)
    const two = await s.lands(); check(`two presses ${apart} ms apart go two messages back`, two.n === one - 2 && Math.abs(two.by) <= 2, [one, two])
    await page.keyboard.press('Alt+Meta+ArrowDown'); await page.waitForTimeout(600)
    await page.keyboard.press('Alt+Meta+ArrowUp'); await page.waitForTimeout(500); const from = (await s.lands()).n
    await page.keyboard.press('Alt+Meta+ArrowUp'); await page.waitForTimeout(apart); await page.keyboard.press('Alt+Meta+ArrowUp'); await page.waitForTimeout(600)
    check(`and so do the keys, ${apart} ms apart`, (await s.lands()).n === from - 2, [from, await s.lands()])
    await s.context.close()
  })
  await part('the first message, on Home', async () => {
    const s = await talk(browser), { page, back, below } = s
    await page.locator('nav [data-place=home]').click(); await page.locator('[data-home-mate] > button[aria-expanded]').first().click(); await page.waitForTimeout(700)
    const b = await s.scroller.boundingBox(); await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await s.wheel(-120, 4)
    const at = await back.boundingBox(), latest = (await below.boundingBox()).x, press = () => page.mouse.click(at.x + at.width / 2, at.y + at.height / 2)
    let n = 0; for (; n < 9 && await back.isVisible(); n++) { await press(); await page.waitForTimeout(500) }
    const empty = await page.evaluate(([x, y]) => document.elementFromPoint(x, y).matches('[data-own-below]'), [at.x + at.width / 2, at.y + at.height / 2])
    await press(); await page.waitForTimeout(500)
    check('on Home the arrow goes at the first message, nothing takes its place, and one press more does nothing', n > 3 && n < 9 && empty && await back.isHidden() && (await below.boundingBox()).x === latest && await s.top() <= 1, [n, latest, (await below.boundingBox()).x, await s.top()])
    await s.context.close()
  })
  await part('pressed, then on to the end', async () => {
    const s = await talk(browser), { page, back } = s
    await s.wheel(-120, 3); await back.click(); await page.waitForTimeout(500); const b = await s.scroller.boundingBox(); await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await s.wheel(300, 10)
    check('pressed, then scrolled to the end, the keyboard goes to no old message', await s.left() <= 1 && await page.evaluate(() => !document.activeElement.closest('[data-own-item]')), await page.evaluate(() => document.activeElement.outerHTML.slice(0, 90)))
    await s.context.close()
  })
  await part('a plan in the agent’s own form', async () => {
    const s = await talk(browser), { page, below } = s
    await s.wheel(-300, 6); await s.adds({ kind: 'role', text: 'Here is how I would do it.' }, { kind: 'tool', use: 'plan', name: 'ExitPlanMode', running: true, input: { plan: '1. Count the notes' }, ask: { state: 'waiting', request: 'r1' } }); await page.waitForTimeout(400)
    const says = await below.innerText(); await below.click(); await page.waitForTimeout(500)
    check('a plan in the agent’s own form below is what the button says, and where it goes', says === 'Your plan is ready' && await page.locator('[data-own-thread] section[data-waiting]').evaluate(x => { const r = x.getBoundingClientRect(); return r.top >= 0 && r.top < innerHeight - 200 }) && await below.isHidden(), says)
    await s.context.close()
  })
  await part('the strip drawn again', async () => {
    const s = await talk(browser), { page, back } = s
    await s.wheel(-120, 3); await back.focus(); const was = await s.top()
    await page.evaluate(() => { const m = window.__press.mate; m.rev++; m.state = 'working'; window.__press.tell('own') }); await page.locator('[data-own][data-state=working]').waitFor(); await page.waitForTimeout(300)
    check('drawn again as First mate starts, the arrow is still there with the keyboard on it', await back.isVisible() && await back.evaluate(x => x === document.activeElement) && await s.top() === was, [await back.isVisible(), was, await s.top()])
    await s.context.close()
  })
}

async function odds(browser) {
  await part('320', async () => {
    const s = await talk(browser, { width: 320 }), { page, back } = s
    const h = () => page.locator('[data-own-head]').evaluate(x => x.offsetHeight), was = await h(); await s.wheel(-120, 3); await s.shot('320')
    check('at 320 it says what there is room for, and the strip stays as tall', ['Previous', ''].includes(await back.innerText()) && await h() === was && await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), [await back.innerText(), was, await h()])
    await s.context.close()
  })
  await part('older lines', async () => {
    const s = await talk(browser, { own: said.slice(9) }), { page, back } = s
    await s.wheel(-300, 20); const gone = await back.isHidden(), was = await page.evaluate(() => document.querySelector('[data-own-item=you]').getBoundingClientRect().top)
    await page.evaluate(older => { const m = window.__press.mate; m.rev++; const all = older.map((x, n) => ({ id: 'o' + n, at: '2026-12-01T00:00:00Z', rev: m.rev, ...x })); m.items.unshift(...all); m.order.unshift(...all.map(x => x.id)); window.__press.tell('own') }, said.slice(0, 9))
    await page.locator('[data-own-item=you]').nth(5).waitFor({ state: 'attached' }); await page.waitForTimeout(200)
    const now = await page.evaluate(() => document.querySelectorAll('[data-own-item=you]')[3].getBoundingClientRect().top)
    check('older lines read in later move nothing, and there is one to go back to again', gone && Math.abs(now - was) <= 1 && await back.isVisible(), [gone, was, now])
    await back.click(); await page.waitForTimeout(500); check('which it does', (await s.lands()).n === 2, await s.lands())
    await s.context.close()
  })
}
// Slowly, as somebody would.
async function clip(browser, width) {
  const s = await talk(browser, { width }), { page, back, below } = s, dir = path.join(shots, 'frames-' + width); fs.mkdirSync(dir)
  let on = true, n = 0; const times = []
  const film = (async () => { while (on) { times.push(Date.now()); await page.screenshot({ path: path.join(dir, String(n++).padStart(4, '0') + '.jpg'), type: 'jpeg', quality: 88 }) } times.push(Date.now()) })()
  await page.waitForTimeout(900); for (let i = 0; i < 14; i++) { await page.mouse.wheel(0, -45); await page.waitForTimeout(50) } await page.waitForTimeout(900)
  for (let i = 0; i < 3; i++) { await back.hover(); await page.waitForTimeout(150); await back.click(); await page.waitForTimeout(1300) }
  await s.adds({ kind: 'role', text: 'One more thing. ' + more }); await page.waitForTimeout(1300)
  await below.click(); await page.waitForTimeout(1500); on = false; await film
  fs.writeFileSync(path.join(dir, 'list.txt'), times.slice(0, -1).map((t, i) => `file '${String(i).padStart(4, '0')}.jpg'\nduration ${(times[i + 1] - t) / 1000}`).join('\n'))
  await s.context.close()
}

;(async () => {
  if (shots) fs.mkdirSync(shots)
  const browser = await pw.chromium.launch({ executablePath: EXE, headless: true, args: ['--disable-background-networking'] })
  try {
    for (const width of [390, 1200]) for (const theme of ['fieldnotes', 'midnight']) await part(`${width} ${theme}`, () => look(browser, width, theme))
    await rest(browser); await presses(browser); await odds(browser)
    if (shots) for (const width of [390, 1200]) await part('clip', () => clip(browser, width))
  } finally { await browser.close() }
  ended(results.length, results.filter(ok => !ok).length)
})()
