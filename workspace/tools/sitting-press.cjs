// Development only. The journal's Accept and Send back, pressed in headless Chromium
// against a staged renderer with its bridges stubbed. Not the packaged Electron build:
// the press, focus and styles are Chromium's, the bridge and the host are fakes.
//
//   B=$(mktemp -d /private/tmp/d21-press-XXXX) && printf '#!/bin/sh\nexit 2\n' > $B/cli && chmod 700 $B $B/cli && mkdir -m 700 $B/home
//   node desktop/package.mjs $B stage test journal $B/cli $B/home
//   node workspace/tools/sitting-press.cjs $B/stage/src
//
// Prints one line per check and exits 1 if any fails.
const fs = require('node:fs'), path = require('node:path')
const home = require('node:os').homedir()
const pw = require(process.env.PW_MODULE || home + '/.npm/_npx/9833c18b2d85bc59/node_modules/playwright')
const EXE = home + '/Library/Caches/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-mac-arm64/chrome-headless-shell'
const ORIGIN = 'https://development.test/'
const src = process.argv[2]
if (!src || !fs.existsSync(path.join(src, 'page.js'))) { console.error('usage: sitting-press.cjs <staged src>'); process.exit(64) }

const at = '2026-12-16T21:30:00Z', by = { level: 'recorded', by: 'first-mate', agent: true, at }
const said = 'The tests for a refused send-back are missing.'
const handback = { entry: 've_4', outcome: 'Sitting built.', claims: [], commits: [], refs: [], ...by, by: 'desktop-implementer' }
const step = a => ({ id: 'd2', title: 'Decide in the desktop', status: 'running', ...by,
  assignment: { entry: 've_3', step: 'd2', holder: { role: 'desktop-implementer', provider: 'claude' }, ...by, handback, checks: [], ...a } })
const view = (a = {}, sitting = {}) => ({ state: 'ready', read: at, voyage: { slug: 'build-marlotte', title: 'Build Marlotte', status: 'open', recorded: at },
  revision: 1, steps: [step(a)], decisions: [], decided: [], omitted: 0, partial: false, sitting,
  voyages: [{ slug: 'build-marlotte', title: 'Build Marlotte', status: 'open', recorded: at }] })
const offered = view()
const after = {
  return: view({ handback: { ...handback, returned: { reason: said, level: 'recorded', by: 'owner', agent: false, at } } },
    { ve_3: { state: 'recorded', kind: 'return', said, handback: 've_4' } }),
  accept: view({ accepted: { acceptedBy: 'owner', judgment: said, level: 'recorded', by: 'owner', agent: false, at } },
    { ve_3: { state: 'recorded', kind: 'acceptance', said, handback: 've_4' } }),
}

const results = []
const check = (name, ok, seen) => { results.push(ok); console.log((ok ? 'PASS ' : 'FAIL ') + name + (ok ? '' : ' — ' + JSON.stringify(seen))) }
// A step that can't go on fails as one check, and the next starts afresh.
const part = async (name, fn) => { try { await fn() } catch (error) { check(name + ': could not go on', false, error.message.split('\n')[0]) } }

// The Sitting's list with one decision in each row state.
const ask = (entry, question) => ({ ...by, entry, seq: Number(entry.slice(3)), question, options: ['Yes', 'No'], waiting: 'owner' })
const asked = (state) => ({ state, kind: 'decision', said: 'Yes' })
const listed = { ...view({}, { ve_8: asked('sending'), ve_9: asked('held'), ve_10: asked('refused') }),
  decisions: [ask('ve_7', 'Keep the rail?'), ask('ve_8', 'Publish?'), ask('ve_9', 'Rename?'), ask('ve_10', 'Split?')] }

// Questions about a plan, and one of the plan that replaced it.
const plan = (entry, revision, current = true) => ({ entry, revision, current })
const first = { ...ask('ve_7', 'Approve this plan?'), options: ['Approve', 'Ask for changes'], plan: plan('ve_2', 1) }
const other = { ...ask('ve_9', 'Keep the rail?'), plan: plan('ve_8', 2) }
const deciding = (decisions, sitting = {}, decided = []) => ({ ...view({}, sitting), decisions, decided })
const mine = p => ({ ve_7: { kind: 'decision', said: 'Approve', question: first.question, decision: first, ...p } })
const outrun = { ...first, plan: { ...plan('ve_2', 1, false), changed: at } }

async function open(browser, { width = 1180, theme = 'fieldnotes', next, journal = offered, reply = true } = {}) {
  const context = await browser.newContext({ viewport: { width, height: 820 }, colorScheme: theme === 'midnight' ? 'dark' : 'light' })
  await context.route('**/*', r => {
    const name = r.request().url().slice(ORIGIN.length) || 'index.html'
    const type = { 'index.html': 'text/html', 'page.js': 'text/javascript', 'theme.css': 'text/css' }[name]
    if (!r.request().url().startsWith(ORIGIN) || !type) return r.abort()
    r.fulfill({ status: 200, contentType: type + '; charset=utf-8', body: fs.readFileSync(path.join(src, name)) })
  })
  await context.addInitScript(({ journal, next, reply }) => {
    const listeners = {}, sub = k => fn => { (listeners[k] ??= []).push(fn); return () => {} }
    const blank = { text: '', start: 0, end: 0 }
    const profile = { schema: 1, revision: 0, application: {}, device: {} }
    const draft = { schema: 1, revision: 0, place: 'home', home: blank, conversations: blank }
    window.__press = { journal, sent: [], reply, fire: () => listeners['voyage-changed']?.forEach(f => f()) }
    window.development = {
      read: async () => ({ profile }), commit: async () => ({ profile }), subscribe: sub('changed'),
      draft: async () => ({ profile: draft }), displayed: async () => {}, save: async () => ({ profile: draft }),
      follow: sub('saved'), menu: sub('menu'),
      history: async () => ({ history: '', ship: { id: 'ship', name: 'Marlotte', destinations: ['home', 'conversations'], history: '' } }),
      readTurn: async () => undefined, submit: async () => false, interrupt: async () => {}, observe: sub('turn-changed'), ready: () => {},
    }
    // The host's answer: accepted at once, then the journal changes a moment later, as it does.
    window.offlineVoyage = { buildPlan: true, operator: true, journal: true,
      observe: async () => ({ journal: window.__press.journal }),
      answer: async r => { window.__press.sent.push(r)
        if (window.__press.reply === 'throw') throw new Error('no')
        if (window.__press.reply !== true) return window.__press.reply
        setTimeout(() => { window.__press.journal = next[r.action]; listeners['voyage-changed']?.forEach(f => f()) }, 800)
        return true },
      changed: sub('voyage-changed') }
  }, { journal, next: next ?? after, reply })
  const page = await context.newPage()
  page.setDefaultTimeout(4000)
  await page.goto(ORIGIN + 'index.html')
  await page.evaluate(t => { document.documentElement.dataset.theme = t }, theme)
  await page.locator('#home-continue').click()
  await page.waitForSelector('[data-journal=ready] >> visible=true')
  return { page, context }
}

// The handback is judged in its step, which the plan row opens.
const openStep = async page => {
  await page.locator('button[data-open-step=d2] >> visible=true').click()
  await page.waitForSelector('[data-view=step] section[data-evidence=ve_3]')
}
const focused = page => page.evaluate(() => {
  const a = document.activeElement
  if (!a || a === document.body) return 'body'
  return a.tagName.toLowerCase() + [...a.attributes].filter(x => x.name.startsWith('data-')).map(x => `[${x.name}${x.value ? '=' + x.value : ''}]`).join('')
})
const styles = (page, sel) => page.locator(sel).evaluate(b => {
  const c = getComputedStyle(b), probe = document.createElement('span')
  b.closest('[data-journal]').append(probe)
  probe.style.color = 'var(--muted)'; probe.style.borderColor = 'var(--divider)'
  const p = getComputedStyle(probe), out = { color: c.color, border: c.borderTopColor, background: c.backgroundColor, cursor: c.cursor, muted: p.color, divider: p.borderTopColor }
  probe.remove()
  return out
})

;(async () => {
  const browser = await pw.chromium.launch({ executablePath: EXE, headless: true, args: ['--disable-background-networking'] })
  try {
    // Needs you names the handback, and its Open opens the step on the page's h1.
    await part('Needs you', async () => {
      const { page, context } = await open(browser)
      const named = page.locator('[data-waiting] button[data-open-handback]')
      const said = await named.evaluate(b => document.getElementById(b.getAttribute('aria-describedby')).textContent)
      check('Needs you names the handback', (await named.count()) === 1 && said === 'Review step 1, Decide in the desktop',
        await page.locator('[data-waiting]').textContent())
      await named.focus()
      await page.keyboard.press('Enter')
      check('its Open opens the step and moves focus to its h1',
        await page.evaluate(() => document.activeElement === document.querySelector('[data-view=step] h1#step-title')), await focused(page))
      await context.close()
    })
    // The calm line keeps its room beside a running step (v28).
    await part('calm while a step runs', async () => {
      const { page, context } = await open(browser, { journal: view({ handback: undefined }) })
      const calm = page.locator('[data-waiting] [data-nothing] >> visible=true'), box = await calm.boundingBox()
      check('the calm line shows in full while a step runs', await page.locator('[data-current-work]').count() > 0 && box?.width > 150 &&
        await calm.evaluate(x => getComputedStyle(x).clipPath) === 'none', box)
      await context.close()
    })
    // A decision waiting with nothing pressed takes the decision diamond, in the attention
    // colour, as the rail and Needs you do; the pressed states keep their own glyphs.
    for (const theme of ['fieldnotes', 'midnight']) await part(`${theme} Sitting list glyphs`, async () => {
      const { page, context } = await open(browser, { theme, journal: listed })
      await page.locator('[data-voyage-views] [data-view=sitting]').click()
      await page.waitForSelector('[data-sitting-list]')
      const rows = await page.locator('[data-sitting-list] button').evaluateAll(bs => bs.map(b => {
        const svg = b.querySelector('svg'), probe = document.createElement('span')
        b.append(probe); probe.style.color = 'var(--attention)'
        const out = { state: b.dataset.rowState, diamond: !!svg.closest('[data-diamond]'), color: getComputedStyle(svg).color, attention: getComputedStyle(probe).color }
        probe.remove()
        return out
      }))
      const states = rows.map(r => r.state).join(' ')
      const waiting = rows.find(r => r.state === 'waiting')
      check(`${theme}: the list has a row in each state`, states === 'waiting recording held refused', states)
      check(`${theme}: waiting shows the diamond in the attention colour`, waiting?.diamond && waiting.color === waiting.attention, waiting)
      check(`${theme}: only the waiting row shows the diamond`, rows.filter(r => r.diamond).length === 1, rows)
      await context.close()
    })
    for (const width of [380, 1180]) await part(`Buttons at ${width}`, async () => {
      const { page, context } = await open(browser, { width })
      await openStep(page)
      const tops = () => page.locator('[data-accept] button[data-sitting]').evaluateAll(bs => bs.map(b => Math.round(b.getBoundingClientRect().top)))
      const before = await tops()
      check(`Accept and Send back share one row at ${width}`, before.length === 2 && before[0] === before[1], before)
      const back = page.locator('[data-accept] button[data-sitting-action=return]')
      const box = await back.boundingBox()
      await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
      const moved = await tops()
      check(`the empty-reason line moves no button at ${width}`, JSON.stringify(moved) === JSON.stringify(before) &&
        await page.evaluate(() => !!document.querySelector('[data-sitting-actions] + [data-invalid]')), { before, moved })
      await context.close()
    })
    for (const theme of ['fieldnotes', 'midnight'])
      for (const action of ['return', 'accept']) await part(`${theme} ${action}`, async () => {
        const { page, context } = await open(browser, { theme })
        await openStep(page)
        await page.locator('[data-accept] textarea').fill(said)
        const pressed = `[data-accept] button[data-sitting-action=${action}]`
        const other = `[data-accept] button[data-sitting-action=${action === 'return' ? 'accept' : 'return'}]`
        await page.locator(pressed).focus()
        await page.keyboard.press('Space')
        const label = await page.locator(pressed).textContent()
        const p = await styles(page, pressed), o = await styles(page, other)
        await page.locator(other).hover()
        const hovered = await styles(page, other)
        const readOnly = await page.locator('[data-accept] textarea').evaluate(t => t.readOnly)
        check(`${theme} ${action}: the other button is disabled and looks it`, await page.locator(other).isDisabled() &&
          o.color === o.muted && o.border === o.divider && o.cursor === 'default', o)
        check(`${theme} ${action}: hovering it shows no fill`, hovered.background === 'rgba(0, 0, 0, 0)', hovered.background)
        check(`${theme} ${action}: the pressed one says what it's doing at full ink`, label === (action === 'return' ? 'Sending back…' : 'Accepting…') && p.color !== p.muted, { label, p })
        check(`${theme} ${action}: the words can't change in flight`, readOnly, readOnly)
        check(`${theme} ${action}: focus stays on the pressed button`, (await focused(page)).includes(`data-sitting-action=${action}`), await focused(page))
        await page.locator(pressed).press('Space', { timeout: 500 })
        await page.waitForSelector('[data-accept] [data-sitting-state=recorded]')
        await page.waitForTimeout(50)
        const sent = await page.evaluate(() => window.__press.sent.length)
        check(`${theme} ${action}: pressed again in flight, nothing more is sent`, sent === 1, sent)
        check(`${theme} ${action}: after the redraw, focus is on what became of the press`, (await focused(page)) === 'p[data-sitting-state=recorded]', await focused(page))
        await context.close()
      })

    // A press the host couldn't write down, or refused, stays where it is and says so.
    const push = (page, journal) => page.evaluate(j => { if (j) window.__press.journal = j; window.__press.fire() }, journal)
    const sent = page => page.evaluate(() => window.__press.sent.length)
    const sitting = async page => { await page.locator('[data-voyage-views] [data-view=sitting]').click(); await page.waitForSelector('[data-sitting-card]') }
    const card = page => page.locator('[data-sitting-card]').getAttribute('data-decision')
    const told = page => page.evaluate(() => { const a = document.activeElement; return a?.matches('[data-sitting-state]') && a.getClientRects().length ? a.textContent : 'focus: ' + (a?.id || a?.tagName) })
    const why = { 'not-saved': 'Not recorded. This Mac couldn’t save your answer. Try again.', false: 'Not recorded. Try again.', throw: 'Not recorded. Try again.' }
    const text = '#answer-ve_7-text', record = '[data-sitting-action=answer]'
    for (const reply of ['not-saved', false, 'throw']) for (const count of [1, 2]) for (const own of [true, false]) {
      const name = `${reply}, ${count} open, ${own ? 'own words' : 'an option'}`
      await part(name, async () => {
        const { page, context } = await open(browser, { journal: deciding([first, other].slice(0, count)), reply, next: { answer: deciding([other].slice(0, count - 1), mine({ state: 'recorded' })) } })
        await sitting(page)
        if (own) await page.locator(text).fill(said); else await page.locator('#answer-ve_7-0').check()
        const kept = async () => own ? await page.locator(text).inputValue() === said : await page.locator('#answer-ve_7-0').isChecked()
        const label = await page.locator(record).innerHTML()
        await page.locator(record).focus()
        await page.keyboard.press('Space')
        await page.waitForTimeout(80)
        check(`${name}: stays on the question, focus on why`, await card(page) === 've_7' && await told(page) === why[reply], [await card(page), await told(page)])
        check(`${name}: the answer is kept and can be pressed again`, await kept() && await page.locator(record).innerHTML() === label &&
          !await page.locator(record).getAttribute('aria-disabled') && await page.locator(text).isEditable())
        await push(page); await page.waitForTimeout(80)
        check(`${name}: and after the journal is read again`, await card(page) === 've_7' && await told(page) === why[reply] && await kept(), await told(page))
        if (own) await page.locator(text).fill(said + ' Twice.'); else await page.locator('#answer-ve_7-1').check()
        check(`${name}: gone once the answer changes`, await page.locator('[data-sitting-card] [data-sitting-state]').count() === 0)
        await page.evaluate(() => { window.__press.reply = true })
        await page.locator(record).click()
        await page.waitForTimeout(1000)
        check(`${name}: pressed again, it goes`, await sent(page) === 2 && (count === 1 ? await page.locator('[data-view=sitting] >> text=/Recorded|Nothing needs you/').count() > 0 : await card(page) === 've_9'), await sent(page))
        await context.close()
      })
    }
    for (const reply of ['not-saved', 'throw']) for (const action of ['accept', 'return']) await part(`${reply} ${action}`, async () => {
      const { page, context } = await open(browser, { reply })
      await openStep(page)
      await page.locator('[data-accept] textarea').fill(said)
      const button = page.locator(`[data-accept] button[data-sitting-action=${action}]`), label = await button.innerHTML()
      await button.focus()
      await page.keyboard.press('Space')
      await page.waitForTimeout(80)
      check(`${reply} ${action}: focus on why`, await told(page) === why[reply], await told(page))
      check(`${reply} ${action}: the words are kept and both buttons work`, await page.locator('[data-accept] textarea').inputValue() === said &&
        await button.innerHTML() === label && await page.locator('[data-accept] button[data-sitting]:enabled:not([aria-disabled=true])').count() === 2)
      await push(page); await page.waitForTimeout(80)
      check(`${reply} ${action}: and after the journal is read again`, await told(page) === why[reply], await told(page))
      await context.close()
    })
    // Only a recorded answer moves on by itself.
    const gone = { state: 'stale', reason: 'plan_replaced', at }
    for (const [name, now, later, words] of [
      ['a new plan, its question at once', deciding([outrun, other], mine(gone)), undefined, /^Not recorded\. The plan changed .*before your answer was recorded\.$/],
      ['a new plan, its question later', deciding([first, other], mine(gone)), deciding([outrun, other, { ...other, entry: 've_11', seq: 11 }], mine(gone)), /^Not recorded\. The plan changed .*before your answer was recorded\.$/],
      ['a plan that can’t be found', deciding([{ ...first, plan: { entry: 've_2', missing: true, current: false } }, other], mine({ ...gone, reason: 'plan_missing' })), undefined, /^Not recorded\. Its plan can’t be found/],
      ['the connection lost', deciding([first, other], mine({ state: 'held' })), undefined, /^Not recorded yet\. It will be sent/],
    ]) await part(name, async () => {
      const { page, context } = await open(browser, { journal: deciding([first, other]), next: { answer: now } })
      await sitting(page)
      await page.locator('#answer-ve_7-0').check()
      await page.locator(record).focus()
      await page.keyboard.press('Space')
      await page.waitForTimeout(1000)
      if (later) { await push(page, later); await page.waitForTimeout(80) }
      check(`${name}: stays on the card, focus on why`, await card(page) === 've_7' && words.test(await told(page)), [await card(page), await told(page)])
      await context.close()
    })
    await part('recorded, with another open', async () => {
      const { page, context } = await open(browser, { journal: deciding([first, other]), next: { answer: deciding([other], mine({ state: 'recorded' })) } })
      await sitting(page)
      await page.locator('#answer-ve_7-0').check()
      await page.locator(record).click()
      await page.waitForTimeout(1000)
      check('recorded, with another open: moves on to it', await card(page) === 've_9' && await page.evaluate(() => document.activeElement?.id) === 'answer-ve_9-0', await card(page))
      await context.close()
    })
    await part('an earlier answer recorded', async () => {
      const ruled = { ...by, entry: 've_12', by: 'owner', question: first.question, resolution: 'Ask for changes', asked: 've_7' }
      const { page, context } = await open(browser, { journal: deciding([], mine({ ...gone, reason: 'earlier_recorded' }), [ruled]) })
      await page.locator('[data-settled] button >> visible=true').click()
      await page.waitForSelector('[data-sitting-card]')
      const html = await page.locator('[data-sitting-card]').innerText()
      check('an earlier answer recorded: its line opens the card with both answers', await card(page) === 've_7' && html.includes('“Ask for changes”') && html.includes('“Approve”'), html)
      await context.close()
    })
    // Refused, then outrun by a plan: quoted, not in a box, and back in the form if the plan returns.
    await part('refused, then a new plan', async () => {
      const no = p => deciding([p], mine({ state: 'refused', reason: 'conflict', said }))
      const { page, context } = await open(browser, { journal: deciding([first]), next: { answer: no(first) } })
      await sitting(page)
      await page.locator(text).fill(said)
      await page.locator(record).click()
      await page.waitForSelector('text=The Engine refused it')
      await push(page, no(outrun)); await page.waitForSelector('text=no longer applies')
      check('refused, then a new plan: the words are a quote, once, with no box',
        await page.locator('[data-sitting-card] [data-said]').innerText() === `“${said}”` && !await page.locator(text).isVisible() &&
        await page.locator('[data-sitting-card] [data-said]').evaluate(x => getComputedStyle(x).userSelect !== 'none'))
      await push(page, no(first)); await page.waitForSelector(record)
      check('refused, then a new plan: back in the field if the plan returns', await page.locator(text).inputValue() === said, await page.locator(text).inputValue())
      await context.close()
    })
    // The owner has gone on to another question when the outcome comes: only said, with its question.
    const third = { ...ask('ve_11', 'Split the rail?') }, all = [first, other, third]
    const live = page => page.locator('[data-shortcut-said]').textContent()
    const answerFirst = async page => { await page.locator('#answer-ve_7-0').check(); await page.locator(record).click() }
    const choose = async (page, entry) => {
      const row = page.locator(`[data-choose=${entry}]`)
      if (!await row.isVisible()) await page.locator('#sitting-fold').click()
      await row.click(); await page.waitForSelector(`[data-sitting-card][data-decision=${entry}]`)
    }
    const kept = page => page.evaluate(() => { const a = document.activeElement
      return { card: document.querySelector('[data-sitting-card]')?.dataset.decision, focus: a?.id, words: a?.value, ticked: document.querySelectorAll('[data-sitting-card] input:checked:enabled').length } })
    for (const width of [1440, 390]) for (const at of ['ve_9', 've_11']) for (const [name, now, words] of [
      ['recorded', deciding([other, third], mine({ state: 'recorded' })), 'Approve this plan? Recorded.'],
      ['refused', deciding(all, mine({ state: 'refused', reason: 'conflict' })), 'Approve this plan? Not recorded. The Engine refused it. Try again if you still mean it.'],
      ['a new plan', deciding([outrun, other, third], mine(gone)), /^Approve this plan\? Not recorded\. The plan changed /],
    ]) await part(`${width} ${name}, writing in ${at}`, async () => {
      const { page, context } = await open(browser, { width, journal: deciding(all), next: { answer: now } })
      // A narrow window hides the rail, so the question's own Open is the way in.
      await page.locator('[data-open-sitting=ve_7] >> visible=true').first().click()
      await answerFirst(page)
      await choose(page, at)
      await page.locator(`#answer-${at}-text`).focus()
      await page.keyboard.type('Keep')
      await page.waitForTimeout(1000)
      const heard = await live(page)
      await page.keyboard.type(' it')
      const k = await kept(page)
      check(`${width} ${name}, writing in ${at}: the card, focus and words stay, and no option is ticked`,
        k.card === at && k.focus === `answer-${at}-text` && k.words === 'Keep it' && k.ticked === 0, k)
      check(`${width} ${name}, writing in ${at}: said, with its question`, words instanceof RegExp ? words.test(heard) : heard === words, heard)
      await context.close()
    })
    for (const reply of ['not-saved', 'throw']) await part(`${reply}, on another question`, async () => {
      const { page, context } = await open(browser, { journal: deciding(all) })
      await page.evaluate(r => { window.offlineVoyage.answer = () => new Promise((ok, no) => setTimeout(() => r === 'throw' ? no(new Error('no')) : ok(r), 600)) }, reply)
      await sitting(page)
      await answerFirst(page)
      await choose(page, 've_9')
      await page.locator('#answer-ve_9-text').focus()
      await page.keyboard.type('Keep')
      await page.waitForTimeout(800)
      const heard = await live(page)
      await page.keyboard.type(' it')
      const k = await kept(page)
      check(`${reply}, on another question: nothing moves`, k.card === 've_9' && k.words === 'Keep it' && k.ticked === 0, k)
      check(`${reply}, on another question: said, with its question`, heard === 'Approve this plan? ' + why[reply], heard)
      await context.close()
    })
    await part('two in flight', async () => {
      const { page, context } = await open(browser, { journal: deciding(all) })
      await page.evaluate(() => { window.offlineVoyage.answer = async () => true })
      await sitting(page)
      await answerFirst(page)
      await choose(page, 've_9')
      await page.locator('#answer-ve_9-0').check(); await page.locator(record).click()
      const nine = { ...mine({}).ve_7, question: other.question, decision: other, said: 'Yes' }
      await push(page, deciding([other, third], { ...mine({ state: 'recorded' }), ve_9: { ...nine, state: 'sending' } }))
      await page.waitForTimeout(80)
      check('two in flight: the first is said and the second stays', await card(page) === 've_9' && await live(page) === 'Approve this plan? Recorded.', [await card(page), await live(page)])
      await push(page, deciding([third], { ...mine({ state: 'recorded' }), ve_9: { ...nine, state: 'recorded' } }))
      await page.waitForTimeout(80)
      check('two in flight: the second moves on when it is recorded', await card(page) === 've_11' && await live(page) === 'Recorded.', [await card(page), await live(page)])
      await context.close()
    })
    // Clarify under the answered question: words to the crew aren't interrupted either.
    await part('recorded, writing to the crew', async () => {
      const { page, context } = await open(browser, { journal: deciding(all), next: { answer: deciding([other, third], mine({ state: 'recorded' })) } })
      await sitting(page)
      await answerFirst(page)
      const clarify = page.locator('[data-sitting-card] button >> text=Clarify')
      if (await clarify.count()) {
        await clarify.click()
        await page.locator('[data-sitting-card] [data-talk-field]').first().focus()
        await page.keyboard.type('Keep')
        await page.waitForTimeout(1000)
        await page.keyboard.type(' it')
        const k = await kept(page)
        check('recorded, writing to the crew: nothing is ticked and the card stays', k.card === 've_7' && k.ticked === 0, k)
        check('recorded, writing to the crew: the words go on in the note', k.focus === 'talk-field-clarify-decision-ve_7' && k.words.startsWith('Keep it'), k)
        check('recorded, writing to the crew: said, with its question', await live(page) === 'Approve this plan? Recorded.', await live(page))
      }
      await context.close()
    })
    // A note begun before the press is the owner's, whatever becomes of the answer.
    const note = '#talk-field-clarify-decision-ve_7'
    const answered = p => deciding([other, third], mine(p)), flying = p => deciding(all, mine(p))
    const noted = async page => {
      await sitting(page)
      await page.locator('[data-sitting-card] [data-talk=clarify]').click()
      await page.locator(note).fill('Keep')
      await page.locator('#answer-ve_7-0').check()
      await page.locator(record).click()
    }
    const reads = page => page.locator(note).inputValue({ timeout: 300 }).catch(() => 'no note')
    for (const [name, states] of [
      ['recorded', [flying({ state: 'sending' }), answered({ state: 'recorded' })]],
      ['unknown, then recorded', [flying({ state: 'unknown' }), answered({ state: 'recorded' })]],
      ['held', [flying({ state: 'held' })]],
      ['answered elsewhere', [flying({ state: 'sending' }), answered({ state: 'stale' })]],
    ]) await part(`a note, ${name}`, async () => {
      const { page, context } = await open(browser, { journal: deciding(all) })
      await page.evaluate(() => { window.offlineVoyage.answer = async () => true })
      await noted(page)
      let words = 'Keep'
      for (const [i, state] of states.entries()) {
        await push(page, state); await page.waitForTimeout(80)
        check(`a note, ${name}: still there at step ${i + 1}`, await card(page) === 've_7' && await reads(page) === words, [await card(page), await reads(page)])
        await page.locator(note).evaluate(x => { x.focus(); x.setSelectionRange(x.value.length, x.value.length) })
        await page.keyboard.type(' it'); words += ' it'
        check(`a note, ${name}: can be written in at step ${i + 1}`, await reads(page) === words, await reads(page))
      }
      const shown = await page.locator('[data-sitting-card] [data-talk-card]').innerText()
      check(`a note, ${name}: nothing says it changed, waits or can be dismissed`, !/Changed since|Still waiting|Dismiss/.test(shown), shown)
      await page.locator('[data-sitting-card] [data-talk=close]').click()
      await page.locator('[data-sitting-card] [data-talk=clarify]').click()
      check(`a note, ${name}: closed, it opens again with its words`, await reads(page) === words, await reads(page))
      await context.close()
    })
    await part('a note left behind', async () => {
      const { page, context } = await open(browser, { journal: deciding(all), next: { answer: answered({ state: 'recorded' }) } })
      await noted(page)
      await page.waitForTimeout(1000)
      check('a note left behind: focus was on the card, so it moves on', await card(page) === 've_9', await card(page))
      await page.locator('[data-voyage-views] [data-view=overview]').click()
      await page.locator('[data-settled] [data-open-sitting=ve_7] >> visible=true').click()
      check('a note left behind: the answered card still has it', await reads(page) === 'Keep', await reads(page))
      await context.close()
    })
    await part('answered, with no note', async () => {
      const { page, context } = await open(browser, { journal: deciding([first]), next: { answer: deciding([], mine({ state: 'recorded' })) } })
      await sitting(page)
      await answerFirst(page)
      await page.waitForTimeout(1000)
      check('answered, with no note: the card has no discussion', await card(page) === 've_7' && await page.locator('[data-sitting-card] [data-talk-card]').count() === 0)
      await context.close()
    })
    // It moves on only from the answered card. Anywhere else, focus stays and the outcome is said.
    for (const [where, go] of [
      ['its row in the list', page => page.locator('[data-choose=ve_7]').focus()],
      ['the rail', page => page.locator('[data-voyage-views] [data-view=sitting]').focus()],
      ['nothing', page => page.evaluate(() => document.activeElement.blur())],
    ]) for (const [name, now, words] of [
      ['recorded', answered({ state: 'recorded' }), 'Approve this plan? Recorded.'],
      ['refused', flying({ state: 'refused', reason: 'conflict' }), 'Approve this plan? Not recorded. The Engine refused it. Try again if you still mean it.'],
    ]) await part(`${name}, focus on ${where}`, async () => {
      const { page, context } = await open(browser, { journal: deciding(all), next: { answer: now } })
      await sitting(page)
      await answerFirst(page)
      await go(page)
      await page.waitForTimeout(1000)
      const on = await page.evaluate(() => document.activeElement.closest('[data-sitting-card]') ? document.activeElement.id : document.activeElement.dataset.choose ?? 'elsewhere')
      // Its row stays focused while it is listed; once it is gone, the question itself is.
      const want = where !== 'its row in the list' ? 'elsewhere' : name === 'recorded' ? 'q-ve_7' : 've_7'
      check(`${name}, focus on ${where}: the card and focus stay`, await card(page) === 've_7' && on === want, [await card(page), on, await focused(page)])
      check(`${name}, focus on ${where}: said, with its question`, await live(page) === words, await live(page))
      await context.close()
    })
    // What is said fits a narrow window, and a failure stays up long enough to read.
    for (const width of [1440, 390]) for (const [name, now] of [['recorded', answered({ state: 'recorded' })], ['refused', flying({ state: 'refused', reason: 'conflict' })]]) await part(`${width} ${name}, how long it is said`, async () => {
      const { page, context } = await open(browser, { width, journal: deciding(all), next: { answer: now } })
      await page.locator('[data-open-sitting=ve_7] >> visible=true').first().click()
      await answerFirst(page)
      await choose(page, 've_9')
      await page.waitForTimeout(1000)
      const box = await page.locator('[data-shortcut-said]').evaluate(x => { const b = x.getBoundingClientRect(), c = getComputedStyle(x)
        return { left: b.left, right: innerWidth - b.right, width: b.width, lines: Math.round((b.height - parseFloat(c.paddingTop) - parseFloat(c.paddingBottom)) / parseFloat(c.lineHeight)) } })
      if (width === 390) check(`${width} ${name}: said across the window less its margins, in three lines or fewer`,
        box.left === 16 && box.right === 16 && box.lines <= 3, box)
      await page.waitForTimeout(4000)
      check(`${width} ${name}: ${name === 'refused' ? 'still said' : 'gone'} after four seconds`, !!await live(page) === (name === 'refused'), await live(page))
      if (name === 'refused') { await page.waitForTimeout(6000); check(`${width} ${name}: gone after ten`, await live(page) === '', await live(page)) }
      await context.close()
    })
    // A success goes beside a failure still up, and neither goes early.
    await part('a failure, then a success', async () => {
      const { page, context } = await open(browser, { journal: deciding(all) })
      await page.evaluate(() => { window.offlineVoyage.answer = async () => true })
      await sitting(page)
      await answerFirst(page)
      await choose(page, 've_9')
      await page.locator('#answer-ve_9-0').check(); await page.locator(record).click()
      await choose(page, 've_11')
      const nine = { ...mine({}).ve_7, question: other.question, decision: other, said: 'Yes' }
      const no = mine({ state: 'refused', reason: 'conflict' }), failed = 'Approve this plan? Not recorded. The Engine refused it. Try again if you still mean it.'
      await push(page, deciding(all, { ...no, ve_9: { ...nine, state: 'sending' } }))
      await page.waitForTimeout(300)
      await push(page, deciding([first, third], { ...no, ve_9: { ...nine, state: 'recorded' } }))
      await page.waitForTimeout(80)
      check('a failure, then a success: both are said', await live(page) === failed + ' Keep the rail? Recorded.', await live(page))
      await page.waitForTimeout(8500)
      check('a failure, then a success: the failure is still up near ten seconds', (await live(page)).startsWith(failed), await live(page))
      await page.waitForTimeout(1500)
      check('a failure, then a success: then both go', await live(page) === '', await live(page))
      await context.close()
    })
    // Not recorded, and its question has left the list: the card can't take another answer, so it doesn't ask for one.
    for (const width of [1440, 390]) for (const theme of ['fieldnotes', 'midnight']) for (const reason of ['conflict', 'interrupted', 'too_large']) await part(`${theme} ${width} ${reason}, left the list`, async () => {
      const { page, context } = await open(browser, { width, theme, journal: deciding([other], mine({ state: 'refused', reason })) })
      await page.locator('[data-settled] [data-open-sitting=ve_7] >> visible=true').click()
      const name = `${theme} ${width} ${reason}, left the list`, words = await page.locator('[data-sitting-card]').innerText()
      check(`${name}: says so, and asks for nothing`, words.includes('This question isn’t in the current list, so you can’t answer it here.') && !/try again|Marlotte records/i.test(words), words)
      await page.locator('[data-sitting-card] button >> text=Open Voyage').click()
      await page.waitForTimeout(80)
      check(`${name}: Open Voyage opens the overview`, await page.locator('#journal-title >> visible=true').count() === 1 && await page.locator('section[data-view=sitting]').count() === 0, await focused(page))
      await context.close()
    })
    // ⌘⇧D opens the Sitting read only and while the Engine is away, not just when it can be answered.
    for (const [name, more] of [['read only', { sitting: undefined }], ['the connection lost', { lost: 'unreachable' }]]) await part(`⌘⇧D, ${name}`, async () => {
      const { page, context } = await open(browser, { journal: { ...deciding(all), ...more } })
      await page.locator('nav [data-place=home]').click()
      await page.keyboard.press('Meta+Shift+D')
      await page.waitForTimeout(150)
      check(`⌘⇧D, ${name}: the oldest question, focused`, await card(page).catch(() => null) === 've_7' &&
        await page.evaluate(() => !!document.activeElement.closest('[data-sitting-card]')), await focused(page))
      await context.close()
    })
    for (const action of ['accept', 'return']) await part(`${action}, then writing in the Sitting`, async () => {
      const both = v => ({ ...v, decisions: [first, other] })
      const { page, context } = await open(browser, { journal: both(offered), next: { [action]: both(after[action]) } })
      await openStep(page)
      await page.locator('[data-accept] textarea').fill(said)
      await page.locator(`[data-accept] button[data-sitting-action=${action}]`).click()
      await sitting(page)
      await page.locator(text).focus()
      await page.keyboard.type('Keep')
      await page.waitForTimeout(1000)
      await page.keyboard.type(' it')
      const k = await kept(page)
      check(`${action}, then writing in the Sitting: nothing moves`, k.card === 've_7' && k.focus === 'answer-ve_7-text' && k.words === 'Keep it' && k.ticked === 0, k)
      await context.close()
    })
    // The settled line under Needs you reads as a link, and a finger can hit it.
    for (const width of [1440, 390]) for (const theme of ['fieldnotes', 'midnight']) await part(`${theme} ${width} settled line`, async () => {
      const { page, context } = await open(browser, { width, theme, journal: deciding([], mine({ ...gone, reason: 'earlier_recorded' })) })
      const line = page.locator('[data-settled] button >> visible=true')
      check(`${theme} ${width}: the settled line is underlined at rest`, (await line.evaluate(b => getComputedStyle(b).textDecorationLine)) === 'underline')
      if (width === 390) {
        const row = await page.locator('[data-settled] > li >> visible=true').boundingBox()
        check(`${theme} ${width}: its row is a 44 px target`, row.height >= 44, row)
        await page.mouse.click(row.x + row.width - 3, row.y + row.height - 3)
        await page.waitForTimeout(80)
        check(`${theme} ${width}: pressing the row's corner opens it`, await card(page).catch(() => null) === 've_7')
      }
      await context.close()
    })
  } finally { await browser.close() }
  console.log(`${results.filter(Boolean).length}/${results.length} passed`)
  if (results.some(r => !r)) process.exitCode = 1
})()
