// Development only. Part of cards-press.cjs, which runs it: scrolling to a button that answers, and pressing it at once. What
// he scrolls himself takes his press; what news moved under him doesn't (browser/settles.ts).
const HEIGHT = 420, gaps = [0, 200, 500]
// One notch of a wheel glides on after it. A trackpad sends many small steps, which fade out.
const ways = { wheel: async (page, by) => { for (let left = Math.abs(by); left > 0; left -= 120) { await page.mouse.wheel(0, Math.sign(by) * Math.min(120, left)); await page.waitForTimeout(40) } },
  trackpad: async (page, by) => { for (let left = Math.abs(by), go = 40; left > 0; left -= go, go = Math.max(4, Math.min(go * .9, left))) { await page.mouse.wheel(0, Math.sign(by) * Math.min(go, left)); await page.waitForTimeout(16) } } }
// Scrolls `b` well into view by hand, however far that is, and presses where it is then.
const reach = async (page, b, way) => {
  const box = await b.boundingBox(), by = box.y + box.height / 2 - HEIGHT * .55, scroller = await b.evaluateHandle(x => { for (let p = x.parentElement; p; p = p.parentElement) if (p.scrollHeight > p.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(p).overflowY)) return p; return document.scrollingElement })
  const was = await scroller.evaluate(x => x.scrollTop); await ways[way](page, by)
  return { by, went: await scroller.evaluate(x => x.scrollTop) - was }
}
const press = async (page, b, gap) => { await page.waitForTimeout(gap); const r = await b.boundingBox(); await page.mouse.click(r.x + r.width / 2, r.y + r.height / 2); await page.waitForTimeout(400) }
// A moment later it takes a press, however busy this Mac is.
const later = async (page, b, done) => {
  await page.waitForTimeout(700); await b.and(page.locator(':not([data-settling])')).waitFor(); await press(page, b, 0)
  for (let i = 0; i < 20 && !await done(); i++) await page.waitForTimeout(100)
  return done()
}
const asked = async ({ NEW, quiz }, s) => { await s.page.setViewportSize({ width: s.page.viewportSize().width, height: HEIGHT }); await s.talk(); s.j.ask(NEW); s.did('quiz_ask', { voyage: NEW, questions: quiz }, { voyage: NEW, asked: [] }); await s.show(); await s.page.waitForTimeout(900) }
async function against(tools, browser) {
  const { part, start, check, steps, HERE } = tools
  // The other way round. What comes in while they scroll moves the button, or brings it.
  for (const width of [390, 1440]) for (const way of Object.keys(ways)) {
    const at = `${way} ${width}`, given = s => s.j.entries().filter(x => x.body.status === 'resolved').length
    for (const [what, step] of [['a line comes in above it', 60], ['a line grows above it, a little at a time', 4]]) await part(`scrolling as ${what}, ${at}`, async () => {
      const s = await start(browser, { width }), { page } = s, yes = page.locator('[data-own-plan] [data-approve-yes]')
      // Less than counts as moving, each time.
      const comes = () => page.evaluate(step => { const d = document.createElement('div'); let n = 0; d.style.flex = 'none'; document.querySelector('[data-own-plan]').closest('[data-own-thread] > *').before(d); const grow = () => { d.style.height = (n += step) + 'px'; if (n < 60) requestAnimationFrame(grow) }; grow() }, step)
      try {
        await page.setViewportSize({ width, height: 700 }); await s.talk(); s.j.plan(HERE, steps); s.did('voyage_plan', { voyage: HERE, steps }, { voyage: HERE, revision: 1 }); for (let n = 0; n < 6; n++) s.add({ kind: 'role', text: 'A line that First mate wrote. '.repeat(12) }); await s.show(); await page.waitForTimeout(900)
        const plan = page.locator('[data-own-plan]'), scroller = page.locator('[data-own-scroll]'), top = () => scroller.evaluate(x => x.scrollTop), y = async () => (await yes.boundingBox()).y
        // Its row has come off the foot of the conversation, where it would stay whatever came in above it.
        const foot = at => plan.evaluate((x, at) => { const s = x.closest('[data-own-scroll]'); s.scrollTop += x.getBoundingClientRect().bottom - s.getBoundingClientRect().bottom + at }, at)
        await foot(30); await page.waitForTimeout(900); await page.mouse.move(width / 2, 350); const was = await y() + await top()
        const going = ways[way](page, 90); await comes(); await going; await page.waitForTimeout(60); const by = await y() + await top() - was; await press(page, yes, 0)
        check(`scrolling as ${what}, ${at}: a press then approves nothing`, by > 20 && given(s) === 0, [by, given(s)])
        check(`scrolling as ${what}, ${at}: and a moment later it does`, await later(page, yes, () => given(s) === 1))
      } finally { await s.close() }
    })
    await part(`scrolling as First mate writes on, ${at}`, async () => {
      // At the end of the conversation it follows what is written, which takes the button with it.
      const s = await start(browser, { width }), { page } = s, next = page.locator('[data-own-quiz] [data-quiz-answer]')
      try {
        await asked(tools, s); await page.locator('[data-own-quiz] input').first().check(); await page.locator('[data-own-quiz] input').first().evaluate(x => x.blur()); const size = page.viewportSize(); await page.mouse.move(size.width / 2, HEIGHT / 2); await ways[way](page, 900); await page.waitForTimeout(900)
        await ways[way](page, -40); const back = ways[way](page, 80), was = (await next.boundingBox()).y; await back
        s.add({ kind: 'role', text: 'One more line.\n\nAnd another.' }); await page.evaluate(() => window.__own()); await page.mouse.wheel(0, 10); await page.waitForFunction(was => Math.abs(document.querySelector('[data-own-quiz] [data-quiz-answer]').getBoundingClientRect().y - was) > 20, was)
        await press(page, next, 0); check(`scrolling as First mate writes on, ${at}: a press then answers nothing`, given(s) === 0, given(s))
      } finally { await s.close() }
    })
    await part(`scrolling as Approve arrives, ${at}`, async () => {
      const s = await start(browser, { width }), { page } = s, yes = page.locator('[data-own-plan] [data-approve-yes]')
      try {
        await page.setViewportSize({ width, height: HEIGHT }); await s.talk(); for (let n = 0; n < 8; n++) s.add({ kind: 'role', text: 'A line that First mate wrote. '.repeat(12) }); await s.show(); await page.waitForTimeout(900)
        const size = page.viewportSize(); await page.mouse.move(size.width / 2, HEIGHT / 2)
        s.j.plan(HERE, steps); s.did('voyage_plan', { voyage: HERE, steps }, { voyage: HERE, revision: 1 }); await s.app.refresh()
        let go = true; const going = (async () => { while (go) { await page.mouse.wheel(0, 40); await page.waitForTimeout(16) } })()
        await page.evaluate(() => { window.__changed(); window.__own() }); await yes.waitFor(); go = false; await going
        await yes.evaluate(x => { const r = x.getBoundingClientRect(); if (r.bottom > innerHeight - 90 || r.top < 60) x.scrollIntoView({ block: 'center' }) }); await press(page, yes, 0)
        check(`scrolling as Approve arrives, ${at}: a press then approves nothing`, given(s) === 0, given(s))
        check(`scrolling as Approve arrives, ${at}: and a moment later it does`, await later(page, yes, () => given(s) === 1))
      } finally { await s.close() }
    })
  }
}
// First mate finishes just after a turn of the wheel. The line that said it was at work goes, so the browser itself scrolls back, and
// everything comes down. It moves nothing by Allow, Deny and Accept, on Home and the Voyage's own page: there a line of the page goes.
const line = (b, above) => b.evaluate((x, above) => {
  const d = document.createElement('div'); d.id = 'goes'; d.style.cssText = 'flex:none;height:60px'
  if (above) x.closest('[data-own-act]').parentElement.before(d); else document.querySelector('main').append(d)
}, above)
const BUTTONS = { Next: '[data-own-quiz] [data-quiz-answer]', Skip: '[data-own-quiz] [data-quiz-skip]', Approve: '[data-own-plan] [data-approve-yes]' }
async function finishing(tools, browser) {
  const { part, start, check, text, steps, quiz, NEW, HERE, src } = tools
  for (const width of [390, 1440]) for (const after of [0, 100, 200]) for (const by of [40, -4]) for (const [what, sel] of Object.entries(BUTTONS)) {
    const name = `First mate finishes ${after} ms after a scroll of ${by}, ${what} ${width}`
    await part(name, async () => {
      const s = await start(browser, { width }), { page } = s, b = page.locator(`${sel} >> visible=true`).first(), y = async () => (await b.boundingBox()).y
      const done = async () => what === 'Skip' ? await text(page.locator('[data-own-quiz] [id$=quiz-title]')) !== quiz[0].question : s.j.entries().some(x => x.body.status === 'resolved')
      try {
        await page.setViewportSize({ width, height: 600 }); await s.talk(); s.t.working = true
        if (what === 'Approve') { s.j.plan(HERE, steps); s.did('voyage_plan', { voyage: HERE, steps }, { voyage: HERE, revision: 1 }) } else { s.j.ask(NEW); s.did('quiz_ask', { voyage: NEW, questions: quiz }, { voyage: NEW, asked: [] }) }
        await s.show(); await b.waitFor(); await page.waitForTimeout(900)
        if (what === 'Next') { await page.locator('[data-own-quiz] input').first().check(); await page.locator('[data-own-quiz] input').first().evaluate(x => x.blur()) }
        await page.mouse.move(width / 2, 300); await page.mouse.wheel(0, 3000); await page.waitForTimeout(900)
        const was = await y(); await page.mouse.wheel(0, by); await page.waitForTimeout(after); s.t.working = false; await s.show(); await page.waitForTimeout(40)
        const now = await y(); await press(page, b, 0)
        check(`${name}: a press then does nothing`, Math.abs(now - was) > 20 && !await done(), [was, now])
        check(`${name}: and a moment later it does`, await later(page, b, done))
      } finally { await s.close() }
    })
  }
  for (const width of [390, 1440]) for (const after of [0, 100, 200]) for (const by of [40, -4]) for (const what of ['accept', 'allow', 'deny']) {
    const name = `a line goes ${after} ms after a scroll of ${by}, ${what} ${width}`
    await part(name, async () => {
      const { page, context, b } = what === 'accept' ? await results(src, browser, width) : await asking(src, browser, width, what), y = async () => (await b.boundingBox()).y
      const sent = () => page.evaluate(what => what === 'accept' ? window.__press.sent.length : window.answers.filter(x => x === what).length, what)
      try {
        // Home goes on under the request, so the line goes from just above it. On the Voyage's page it goes from the end.
        await line(b, what !== 'accept'); await page.mouse.move(width / 2, HEIGHT / 2); await page.mouse.wheel(0, what === 'accept' ? 6000 : await y() - (width < 500 ? 250 : 200)); await page.waitForTimeout(900)
        const was = await y(); await page.mouse.wheel(0, by); await page.waitForTimeout(after); await page.evaluate(() => document.querySelector('#goes').remove()); await page.waitForTimeout(40)
        const now = await y(), open = await b.evaluate(x => { const r = x.getBoundingClientRect(); return x.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)) }); await press(page, b, 0)
        check(`${name}: a press then does nothing`, open && Math.abs(now - was) > 20 && await sent() === 0, [open, was, now, await sent()])
        check(`${name}: and a moment later it does`, await later(page, b, async () => await sent() === 1))
      } finally { await context.close() }
    })
  }
}
// They scroll nearly to the end, and the conversation goes the rest of the way itself, with nothing on it changed.
async function onward(tools, browser) {
  const { part, start, check, steps, HERE } = tools, given = s => s.j.entries().filter(x => x.body.status === 'resolved').length
  for (const width of [390, 1440]) for (const after of [40, 120]) await part(`scrolled nearly to the end ${width}, ${after} ms`, async () => {
    const s = await start(browser, { width }), { page } = s, yes = page.locator('[data-own-plan] [data-approve-yes]'), name = `scrolled nearly to the end ${width}, ${after} ms`, y = async () => (await yes.boundingBox()).y
    try {
      await page.setViewportSize({ width, height: 600 }); await s.talk(); for (let n = 0; n < 6; n++) s.add({ kind: 'role', text: 'A line that First mate wrote. '.repeat(12) }); s.j.plan(HERE, steps); s.did('voyage_plan', { voyage: HERE, steps }, { voyage: HERE, revision: 1 }); await s.show(); await page.waitForTimeout(1200)
      await page.mouse.move(width / 2, 300); await page.mouse.wheel(0, 3000); await page.waitForTimeout(900); const end = await y(); await page.mouse.wheel(0, -60); await page.waitForTimeout(900)
      const was = await y(); await page.mouse.wheel(0, 40); await page.waitForTimeout(after); await s.show(); await page.waitForTimeout(40); const now = await y(); await press(page, yes, 0)
      check(`${name}: a press then approves nothing`, was - now > 48 && Math.abs(now - end) < 2 && given(s) === 0, [end, was, now, given(s)])
      check(`${name}: and a moment later it does`, await later(page, yes, () => given(s) === 1))
    } finally { await s.close() }
  })
}
// A step's results on the Voyage's own page, at the top of it.
async function results(src, browser, width) {
  process.env.MARLOTTE_DIALOGUE_STAGE = src
  const { open, showing, v, until } = require('./mission-press.cjs'), by = { level: 'recorded', by: 'first-mate', agent: true, at: '2026-12-16T21:30:00Z' }
  const handback = { entry: 've_4', outcome: 'It is built. '.repeat(60), claims: [], commits: ['a'.repeat(40)], refs: [], ...by }
  const step = { id: 'd2', title: 'Example step', status: 'running', ...by, assignment: { entry: 've_3', step: 'd2', holder: { role: 'example-role', provider: 'example-provider' }, ...by, handback, checks: [] } }
  const { page, context } = await open(browser, { width, height: 900, journal: showing([v('one', 'An example Voyage', 'ship', { started: true })], 'one', { steps: [step] }) })
  await page.evaluate(() => document.querySelector('#home-continue, [data-home-voyage], nav [data-journey-row]').click()); await until(page, 'journal-title')
  await page.evaluate(() => (document.querySelector('[data-open-step=d2]') ?? document.querySelector('[data-view=results]')).click()); await page.waitForTimeout(600)
  const yes = page.locator('[data-sitting-action=accept] >> visible=true').first(); await page.setViewportSize({ width, height: HEIGHT }); await page.evaluate(() => { document.querySelector('main').scrollTop = 0 }); await page.waitForTimeout(900)
  return { page, context, b: yes }
}
// First mate's request on Home, where it is part of the page, at the top of it.
async function asking(src, browser, width, act) {
  process.env.MARLOTTE_DIALOGUE_STAGE = src
  const { open, showing, v } = require('./mission-press.cjs')
  const ask = { id: 'n1', at: '2026-12-16T21:30:00Z', rev: 1, kind: 'tool', use: 't8', name: 'Bash', running: true, input: { command: 'npm test', description: 'Run the tests' }, ask: { state: 'waiting', always: 'Always allow npm test' } }
  const { page, context } = await open(browser, { width, height: 900, own: [ask], journal: showing([v('one', 'An example Voyage', 'ship', { started: true })], 'one', { steps: [] }), crew: { state: 'ready', login: 'shared', roles: [{ name: 'first-mate', title: 'First mate', since: '', status: 'idle', busy: false, running: true, own: true, holding: '', thread: [] }] } })
  await page.evaluate(() => { window.answers = []; window.offlineVoyage.crew.own.act = async r => { if (r.action === 'answer') window.answers.push(r.behavior); return { ok: true } }; document.querySelector('#home-crew-first-mate').click() }); await page.setViewportSize({ width, height: HEIGHT }); await page.waitForTimeout(900)
  const b = page.locator(`[data-own-act=${act}] >> visible=true`).first(); await page.evaluate(() => { document.querySelector('main').scrollTop = 0 }); await page.waitForTimeout(900); await page.mouse.move(width / 2, HEIGHT / 2)
  return { page, context, b }
}
async function reached(tools, browser) {
  const { part, start, check, text, steps, quiz, HERE, src } = tools
  for (const width of [390, 1440]) for (const way of Object.keys(ways)) for (const gap of gaps) {
    const at = `${way} ${width}, ${gap} ms after`
    await part(`scrolled to Next, ${at}`, async () => {
      const s = await start(browser, { width }), { page } = s, box = page.locator('[data-own-quiz]'), given = () => s.j.entries().filter(x => x.body.status === 'resolved').length
      try {
        // The buttons wait at the foot of the conversation, and go up with the question once its end is reached.
        await asked(tools, s); await page.setViewportSize({ width, height: 600 }); for (let n = 0; n < 6; n++) s.add({ kind: 'role', text: 'A line that First mate wrote. '.repeat(12) }); await s.show()
        const past = async b => {
          await box.locator('[id$=quiz-title]').evaluate(x => x.scrollIntoView({ block: 'center' })); await page.waitForTimeout(900); const was = (await b.boundingBox()).y; await page.mouse.move(width / 2, 300); await ways[way](page, 260)
          const up = was - (await b.boundingBox()).y; await press(page, b, gap); return up
        }
        const first = box.locator('input').first(); await first.focus(); await page.keyboard.press('Space')
        const up = await past(box.locator('[data-quiz-answer]')); check(`scrolled to Next, ${at}: one press answers`, given() === 1 && up > 20, [given(), up])
        const on = await past(box.locator('[data-quiz-skip]')); check(`scrolled to Skip, ${at}: one press skips`, on > 20 && await text(box.locator('[id$=quiz-title]')) === quiz[2].question, [on, await text(box)])
      } finally { await s.close() }
    })
    await part(`scrolled to Approve, ${at}`, async () => {
      const s = await start(browser, { width }), { page } = s, yes = page.locator('[data-own-plan] [data-approve-yes]'), given = () => s.j.entries().filter(x => x.body.status === 'resolved').length
      try {
        await page.setViewportSize({ width, height: HEIGHT }); await s.talk(); s.j.plan(HERE, steps); s.did('voyage_plan', { voyage: HERE, steps }, { voyage: HERE, revision: 1 }); await s.show(); await page.waitForTimeout(900)
        await page.locator('[data-own-plan]').evaluate(x => x.scrollIntoView({ block: 'start' })); await page.waitForTimeout(900)
        const size = page.viewportSize(); await page.mouse.move(size.width / 2 + 60, HEIGHT / 2)
        const far = await reach(page, yes, way); await press(page, yes, gap)
        check(`scrolled to Approve, ${at}: one press approves`, given() === 1 && far.went > 20, [given(), far])
      } finally { await s.close() }
    })
    await part(`scrolled to Accept, ${at}`, async () => {
      const { page, context, b: yes } = await results(src, browser, width)
      try {
        await page.mouse.move(width / 2, HEIGHT / 2)
        const far = await reach(page, yes, way); await press(page, yes, gap)
        const sent = await page.evaluate(() => window.__press.sent.length)
        check(`scrolled to Accept, ${at}: one press accepts`, sent === 1 && far.went > 20, [sent, far])
      } finally { await context.close() }
    })
    for (const act of ['allow', 'deny']) await part(`scrolled to ${act}, ${at}`, async () => {
      const { page, context, b } = await asking(src, browser, width, act)
      try {
        const far = await reach(page, b, way); await press(page, b, gap)
        const said = await page.evaluate(() => window.answers.join())
        check(`scrolled to ${act}, ${at}: one press answers`, said === act && far.went > 20, [said, far])
      } finally { await context.close() }
    })
    // On the Voyage's own page the buttons wait at the foot of the window until their place is reached, and then go up with it.
    await part(`scrolled past Next on the page, ${at}`, async () => {
      const s = await start(browser, { width }), { page } = s, box = page.locator('[data-quiz]:not([data-own-quiz] *)'), next = box.locator('[data-quiz-answer]'), given = () => s.j.entries().filter(x => x.body.status === 'resolved').length
      try {
        s.j.ask(HERE); await s.show(); await s.go('home'); await page.locator(`[data-home-needs] [data-quiz-open="${HERE}"]`).first().click(); await page.waitForSelector('#quiz-title'); await page.setViewportSize({ width, height: HEIGHT }); await page.waitForTimeout(900)
        await box.locator('input').first().focus(); await page.keyboard.press('Space'); await box.locator('#quiz-title').evaluate(x => x.scrollIntoView({ block: 'start' })); await page.waitForTimeout(900)
        await page.mouse.move(width / 2 - 100, HEIGHT / 2); const was = (await next.boundingBox()).y; await ways[way](page, 320); const now = (await next.boundingBox()).y; await press(page, next, gap)
        check(`scrolled past Next on the page, ${at}: one press answers`, was - now > 20 && was - now < 300 && given() === 1, [was, now, given()])
      } finally { await s.close() }
    })
  }
}
exports.scrolling = async (tools, browser) => { await against(tools, browser); await finishing(tools, browser); await onward(tools, browser); await reached(tools, browser) }
