// Development only. Every way to something that needs the owner brings them to it, with the focus there: from Home,
// the toolbar's list, the sidebar and a Mac notification, by key and by pointer, in the Voyage on show and in another.
// Pressed in headless Chromium against a staged renderer. The preload is the real one; the host is a fake, and a Mac
// notification is the message main sends for a press on one, never a real one.
//
//   MARLOTTE_DIALOGUE_STAGE=<staged src> node workspace/tools/needs-press.cjs
//
// Stage as crew-press.cjs says. Prints one line per check and exits 1 if any fails.
const { open, showing, v, pw, EXE } = require('./mission-press.cjs')
const { ended } = require('./ending.cjs')
const { named, stepNeeds } = require('../../desktop/step-needs.cjs'), names = { harbor: 'Harbor map', tides: 'Tide tables' }
let all = 0, failed = 0
const check = (name, ok, seen) => { all++; if (!ok) failed++; console.log((ok ? 'PASS ' : 'FAIL ') + name + (ok ? '' : ' | ' + JSON.stringify(seen))) }
const by = { level: 'recorded', by: 'first-mate', agent: true, at: '2026-12-16T21:30:00Z' }
const voyages = [v('harbor', 'Harbor map', 'ship', { started: true }), v('tides', 'Tide tables', 'ship', { started: true })]
const question = (entry, seq) => ({ ...by, entry, seq, question: `Keep chart ${seq}?`, options: ['Yes', 'No'], waiting: 'owner' })
const result = n => ({ id: 's' + n, title: 'Sounding ' + n, status: 'running', ...by, assignment: { entry: 've_a' + n, step: 's' + n, holder: { role: 'engineer', provider: 'claude' }, ...by, checks: [],
  handback: { ...by, entry: 've_h' + n, seq: n, outcome: `Sounding ${n} is done.`, claims: [], commits: [], refs: [] } } })
const questions = n => Array.from({ length: n }, (_, i) => question('ve_' + (i + 7), i + 7))
const listed = needs => ({ known: true, on: true, needs, gone: {}, voyages: voyages.map(x => ({ slug: x.slug, name: x.title })), unchecked: [], settings: { stuck: true, review: false, badge: true, quiet: [] }, mac: 'unasked' })
const need = (voyage, id, key, title, more = {}) => ({ id, key, title, kind: 'question', voyage, name: voyage === 'tides' ? 'Tide tables' : 'Harbor map', stuck: [], ...more })
const asked = (voyage, n) => questions(n).map(d => need(voyage, d.entry, `decision:${voyage}:${d.entry}`, d.question))
const unread = n => [need('tides', 'waiting:tides', 'waiting:tides', n === 1 ? 'Keep chart 7?' : n + ' decisions', n > 1 ? { count: n } : {})]
const review = (voyage, n, read) => need(voyage, `result:${voyage}:${n}`, read ? `handback:${voyage}:ve_a${n}` : 'voyage:' + voyage, `Review step ${n}, Sounding ${n}`, { kind: 'review' })

// Each way to the one with this id.
const ways = {
  'Home, by pointer': (page, id) => page.locator(`[id="home-open-${id}"]`).click(),
  'Home, by key': async (page, id) => { await page.locator(`[id="home-open-${id}"]`).focus(); await page.keyboard.press('Enter') },
  'the list, by pointer': async (page, id) => { await page.locator('[data-notices]').click(); await page.locator(`[data-notices-panel] [data-notice="${id}"]`).click() },
  'the list, by key': async (page, id) => { await page.keyboard.press('Meta+Shift+N'); await page.locator(`[data-notices-panel] [data-notice="${id}"]`).focus(); await page.keyboard.press('Enter') },
  'a Mac notification': (page, id) => page.evaluate(id => { const n = window.__press.list.needs.find(n => n.id === id); window.__heard['attention-open'].forEach(f => f(null, n)) }, id),
}
const seen = page => page.evaluate(() => ({ at: document.activeElement?.id || document.activeElement?.tagName, says: document.activeElement?.innerText?.slice(0, 60), voyage: [...document.querySelectorAll('#journal-title')].find(x => x.getClientRects().length)?.innerText,
  chosen: window.__press.chosen, errors: window.__press.errors }))
// Where a revert leaves nothing to put in, First mate is the third, and only where there is a conversation with it.
async function reverted(visit, step) {
  for (const width of [1440, 390]) {
    const { ask, needs } = step('harbor', { press: 'there', on: 've_9', apart: { why: 'reverted', there: 've_9', leave: 've_9', discuss: 'Is it there?' } }), one = result(1), { page, context } = await visit({ needs, harbor: { asking: [ask], steps: [{ ...one, status: 'done', accepted: true, assignment: { ...one.assignment, accepted: { ...by, acceptedBy: 'owner', own: true, judgment: 'Accepted.' } } }] } })
    await page.setViewportSize({ width, height: 900 })
    const li = page.locator('[data-home-needs] li'), of = async () => (await li.locator('button:visible').allInnerTexts()).join()
    check(`After a revert, without First mate there is no Discuss, at ${width}`, await of() === 'It’s there,Leave it out', await of())
    await page.evaluate(() => document.querySelector('.development').setAttribute('data-mate-talk', ''))
    check(`and with it there is, at ${width}`, await of() === 'It’s there,Discuss with First mate,Leave it out' && await li.evaluate(x => x.scrollWidth <= x.clientWidth + 1), await of())
    await page.waitForFunction(() => !document.querySelector('[data-settling]'))
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/reverted-${width}.png` })
    const drawn = at => page.locator(at).evaluate(li => { const box = x => x.getBoundingClientRect(), all = [...li.querySelectorAll('button')].filter(b => b.getClientRects().length && !b.closest('[data-talk-actions]')), under = Math.max(...[...li.querySelectorAll('p:not([data-leave-out])')].map(p => box(p).bottom))
      return { filled: li.querySelectorAll('.primary').length, off: all.filter(b => b.disabled).length, tall: Math.min(...all.map(b => box(b).height)), even: new Set(all.map(b => box(b).height)).size === 1, under: all.every(b => box(b).top >= under), n: all.length, level: (d => { const line = document.createRange(); line.selectNodeContents(li.querySelector('p')); const { top, height } = line.getClientRects()[0], b = box(d.querySelector('svg') ?? d); return Math.abs(b.top + b.height / 2 - top - height / 2) })(li.querySelector('[data-diamond]')) } })
    const well = x => x.n === 3 && !x.filled && !x.off && x.level <= 2 && x.even && x.under && (width > 390 || x.tall >= 44), home = await drawn('[data-home-needs] li')
    check(`None of the three is the filled one, each can be pressed, all are under the words and equally high, and the diamond is level with the first line, at ${width}`, well(home), home)
    await page.locator('nav [role=treeitem]', { hasText: 'Harbor map' }).evaluate(x => x.click())
    await page.waitForSelector('[data-needs] li button >> visible=true'); await page.waitForFunction(() => !document.querySelector('[data-settling]'))
    const counts = await page.evaluate(() => [['nav', /(\d+) needs? you/], ['main', /Needs you\s+(\d+)/]].map(([x, how]) => how.exec(document.querySelector(x).innerText)?.[1] ?? 'none')); check(`and the sidebar and the Voyage say the same number, at ${width}`, new Set(counts).size === 1 && counts[0] !== 'none', counts)
    const inIt = await drawn('[data-needs] li:has([data-leave-out])')
    check(`and so in the Voyage, at ${width}`, well(inIt), inIt)
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/reverted-voyage-${width}.png` })
    if (process.env.SHOTS) { await page.evaluate(async () => { document.documentElement.dataset.theme = 'midnight'; document.body.offsetWidth; await Promise.allSettled(document.getAnimations().filter(a => a instanceof CSSTransition).map(a => a.finished)) }); await page.screenshot({ path: `${process.env.SHOTS}/reverted-voyage-${width}-midnight.png` }) }
    const order = await page.evaluate(() => { const all = [...document.querySelectorAll('[data-needs] [data-leave-out] button')].filter(b => b.getClientRects().length); return all.every(b => b.tabIndex === 0) && all.map(b => b.innerText).join() })
    check(`Tab reaches them in the order they stand in, at ${width}`, order === 'It’s there,Discuss with First mate,Leave it out', order)
    await context.close()
  }
}

;(async () => {
  const browser = await pw.chromium.launch({ executablePath: EXE, headless: true })
  // `harbor` is the Voyage on show. Opening the other one brings what it holds.
  const visit = async ({ needs, harbor = {}, tides = {}, refuse }) => {
    const journals = Object.fromEntries([['harbor', harbor], ['tides', tides]].map(([slug, more]) => [slug, showing(voyages, slug, { decisions: [], steps: [], ...more })]))
    const s = await open(browser, { journal: journals.harbor, listed: listed(needs), refuse })
    await s.page.evaluate(({ journals, refuse }) => { const p = window.__press
      p.choose = async slug => { p.chosen.push(slug); if (p.hold) await p.hold; if (refuse) return false; p.journal = journals[slug]; return true } }, { journals, refuse })
    await s.page.waitForSelector('[data-home-needs] li button >> visible=true')
    return s
  }
  const lands = async (name, setup, id, to, voyage) => { for (const [way, press] of Object.entries(ways)) {
    const { page, context } = await visit(setup)
    try {
      await press(page, id)
      await page.waitForFunction(to => document.activeElement?.id === to, to).catch(() => {})
      const s = await seen(page)
      check(`${name}, from ${way}`, s.at === to && s.voyage === voyage && !s.errors.length, s)
    } catch (error) { check(`${name}, from ${way}: could not go on`, false, error.message.split('\n')[0]) }
    await context.close()
  } }
  try {
    for (const n of [1, 2]) {
      const last = 've_' + (n + 6), many = n === 1 ? 'The one question' : 'The second of two questions'
      await lands(many + ' in the Voyage on show', { needs: asked('harbor', n), harbor: { decisions: questions(n) } }, last, 'q-' + last, 'Harbor map')
      await lands(many + ' in another Voyage', { needs: asked('tides', n), tides: { decisions: questions(n) } }, last, 'q-' + last, 'Tide tables')
      await lands(n === 1 ? 'One question not read yet opens itself' : 'Two questions not read yet open the Sitting', { needs: unread(n), tides: { decisions: questions(n) } }, 'waiting:tides', n === 1 ? 'q-ve_7' : 'sitting-title', 'Tide tables')
    }
    await lands('The second of two results in the Voyage on show', { needs: [review('harbor', 1, true), review('harbor', 2, true)], harbor: { steps: [result(1), result(2)] } }, 'result:harbor:2', 'step-title', 'Harbor map')
    await lands('The second of two results in another Voyage', { needs: [review('tides', 1), review('tides', 2)], tides: { steps: [result(1), result(2)] } }, 'result:tides:2', 'result-ve_a2', 'Tide tables')

    // A step that stands still: its own button on the Overview, or the conversation of whoever has it. On Home the button is on the row itself.
    const step = (voyage, more) => { const ask = named({ role: 'engineer', of: 'engineer', kind: 'apart', voyage, step: 's1', title: 'Sounding 1', press: 'bring', on: 've_9', apart: { why: 'dirty', bring: 've_9', leave: 've_9' }, ...more }); return { ask, needs: stepNeeds([ask], [], () => names[voyage]) } }
    for (const voyage of ['harbor', 'tides']) {
      const { ask, needs } = step(voyage), { page, context } = await visit({ needs, [voyage]: { asking: [ask], steps: [result(1)] } }), row = page.locator('[data-home-needs] li')
      check(`Accepted work in ${names[voyage]} that isn’t in the project has both its buttons on Home`, (await row.locator('button').allInnerTexts()).sort().join() === 'Leave it out,Try again', await row.innerText())
      await context.close()
      for (const way of Object.keys(ways).filter(w => !w.startsWith('Home'))) {
        const { page, context } = await visit({ needs, [voyage]: { asking: [ask], steps: [result(1)] } })
        await ways[way](page, needs[0].id)
        await page.waitForFunction(() => document.activeElement?.id === 'open-s1-apart').catch(() => {})
        const s = await seen(page)
        check(`Try again in ${names[voyage]}, from ${way}`, s.at === 'open-s1-apart' && s.says === 'Try again' && s.voyage === names[voyage] && !s.errors.length, s)
        await context.close()
      }
    }

    // Three answers, when Git can't tell: the usual one is the row's own, and the other two stand apart from each other under it.
    {
      const { ask, needs } = step('harbor', { press: 'there', apart: { why: 'rewritten', there: 've_9', bring: 've_9', leave: 've_9' } }), { page, context } = await visit({ needs, harbor: { asking: [ask], steps: [result(1)] } })
      const answers = async list => { const row = page.locator(list + ' li', { hasText: 'can’t tell whether' }), of = await row.locator('button').allInnerTexts(), at = await row.locator('[data-leave-out] button').evaluateAll(all => all.map(b => { const r = b.getBoundingClientRect(); return [r.left, r.right, r.top, r.height] })); return { of, apart: at.length === 3 && at.every(x => x[2] === at[0][2] && x[3] === at[0][3]) ? [1, 2].map(n => Math.round(at[n][0] - at[n - 1][1])).join() : at } }
      const right = s => s.of.join() === 'It’s there,Put it in,Leave it out' && s.apart === '8,8'
      const home = await answers('[data-home-needs]'); check('What Git can’t tell has its three answers on Home, clear of each other', right(home), home)
      await Object.entries(ways).find(([w]) => !w.startsWith('Home'))[1](page, needs[0].id); await page.waitForFunction(() => document.activeElement?.id === 'open-s1-apart').catch(() => {})
      const voyage = await answers('[data-needs]:visible'); check('and in its Voyage', right(voyage), voyage)
      await context.close()
    }
    await reverted(visit, step)

    // The sidebar opens a Voyage. What needs him there is one press on, in its list.
    for (const n of [1, 2]) for (const [slug, name] of [['harbor', 'Harbor map'], ['tides', 'Tide tables']]) {
      const { page, context } = await visit({ needs: asked(slug, n), [slug]: { decisions: questions(n) } })
      const row = page.locator('nav [role=treeitem]', { hasText: name })
      check(`The sidebar’s row for ${name} says ${n} there`, (await row.innerText()).includes(n === 1 ? '1 needs you' : '2 need you'), await row.innerText())
      await row.focus(); await page.keyboard.press('Enter')
      await page.waitForFunction(() => document.activeElement?.id === 'journal-title').catch(() => {})
      const opened = await seen(page)
      check('and its page counts them once, over the list', !await page.locator('#voyage-waiting').isVisible() && await page.locator('[data-kind=needs-you] [data-count], .journey [data-waiting] [data-count]').first().innerText() === String(n))
      await page.locator(`.journey #open-ve_${n + 6}`).focus(); await page.keyboard.press('Enter')
      await page.waitForFunction(to => document.activeElement?.id === to, 'q-ve_' + (n + 6)).catch(() => {})
      const s = await seen(page)
      check('and it opens the Voyage, whose list brings him to the question', opened.at === 'journal-title' && opened.voyage === name && s.at === 'q-ve_' + (n + 6), [opened, s])
      await context.close()
    }

    // A Voyage that doesn't open leaves him where he was, never in the other Voyage's Questions.
    for (const way of ['Home, by key', 'the list, by pointer', 'a Mac notification']) {
      const { page, context } = await visit({ needs: asked('tides', 1), harbor: { decisions: questions(1) }, refuse: true })
      await ways[way](page, 've_7'); await page.waitForTimeout(600)
      check(`One that can’t open shows no other Voyage’s question, from ${way}`, !(await page.locator('#q-ve_7:visible').count()) && (await page.evaluate(() => window.__press.chosen.join())) === 'tides', await seen(page))
      await context.close()
    }
    // He goes elsewhere while it opens, and stays there.
    const { page, context } = await visit({ needs: asked('tides', 1), tides: { decisions: questions(1) } })
    await page.evaluate(() => { window.__press.hold = new Promise(f => { window.__press.release = f }) })
    await ways['a Mac notification'](page, 've_7')
    await page.locator('nav [data-ship-pages], nav [data-place=home]').first().click()
    await page.evaluate(() => window.__press.release()); await page.waitForTimeout(600)
    check('Going elsewhere while it opens isn’t undone', !(await page.locator('#q-ve_7:visible').count()), await seen(page))
    await context.close()
  } catch (error) { check('could not go on', false, error.message.split('\n').slice(0, 3).join(' ')) } finally { await browser.close() }
  ended(all, failed)
})()
