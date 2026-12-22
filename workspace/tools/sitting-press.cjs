// Development only. The journal's Accept and Send back, pressed in headless Chromium
// against a staged renderer with its bridges stubbed. Not the packaged Electron build:
// the press, focus and styles are Chromium's, the bridge and the host are fakes.
//
//   B=$(mktemp -d /private/tmp/sitting-press-XXXX) && printf '#!/bin/sh\nexit 2\n' > $B/cli && chmod 700 $B $B/cli && mkdir -m 700 $B/home
//   node desktop/package.mjs $B/stage stage test journal $B/cli $B/home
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

async function open(browser, { width = 1180, theme = 'fieldnotes', next, journal = offered } = {}) {
  const context = await browser.newContext({ viewport: { width, height: 820 }, colorScheme: theme === 'midnight' ? 'dark' : 'light' })
  await context.route('**/*', r => {
    const name = r.request().url().slice(ORIGIN.length) || 'index.html'
    const type = { 'index.html': 'text/html', 'page.js': 'text/javascript', 'theme.css': 'text/css' }[name]
    if (!r.request().url().startsWith(ORIGIN) || !type) return r.abort()
    r.fulfill({ status: 200, contentType: type + '; charset=utf-8', body: fs.readFileSync(path.join(src, name)) })
  })
  await context.addInitScript(({ journal, next }) => {
    const listeners = {}, sub = k => fn => { (listeners[k] ??= []).push(fn); return () => {} }
    const blank = { text: '', start: 0, end: 0 }
    const profile = { schema: 1, revision: 0, application: {}, device: {} }
    const draft = { schema: 1, revision: 0, place: 'home', home: blank, conversations: blank }
    window.__press = { journal, sent: [] }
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
        setTimeout(() => { window.__press.journal = next[r.action]; listeners['voyage-changed']?.forEach(f => f()) }, 800)
        return true },
      changed: sub('voyage-changed') }
  }, { journal, next: next ?? after })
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
    // A decision waiting with nothing pressed takes the decision diamond, in the attention
    // colour, as the rail and Needs you do; the pressed states keep their own glyphs.
    for (const theme of ['fieldnotes', 'midnight']) await part(`${theme} Sitting list glyphs`, async () => {
      const { page, context } = await open(browser, { theme, journal: listed })
      await page.locator('nav li[data-view=sitting]').click()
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
  } finally { await browser.close() }
  console.log(`${results.filter(Boolean).length}/${results.length} passed`)
  if (results.some(r => !r)) process.exitCode = 1
})()
