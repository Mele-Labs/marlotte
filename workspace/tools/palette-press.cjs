// Development only. ⌘K, the sidebar, Home and the Page rows, pressed in headless Chromium against a
// staged renderer with a fake host and invented records. Not the packaged Electron build.
//
//   MARLOTTE_DIALOGUE_STAGE=<staged src> node workspace/tools/palette-press.cjs [render folder]
//
// Stage as crew-press.cjs says. Prints one line per check and exits 1 if any fails.
const path = require('node:path'), fs = require('node:fs'), os = require('node:os'), { ended } = require('./ending.cjs')
const { open, showing, v, crewRole, pw, EXE } = require('./mission-press.cjs')
const { pagesEngine } = require('../../desktop/tests/fakes/pages-engine.cjs')
const { pages: pagesHost } = require('../../desktop/pages-main.cjs')
const shots = process.argv[2]
if (shots) fs.mkdirSync(shots, { recursive: true })
let failed = 0, ran = 0
const check = (name, ok, seen) => { ran++; if (!ok) failed++; console.log((ok ? 'PASS ' : 'FAIL ') + name + (ok ? '' : ' | ' + JSON.stringify(seen))) }

const ago = hours => new Date(Date.now() - hours * 3600e3).toISOString()
const r = (seq, type, title, lines, more = {}) => ({ seq, type, title, recorded: ago(40 - seq), replaced: false, lines, evidence: [], ...more })
const harbor = { slug: 'harbor', title: 'Harbor charts', status: 'done', state: 'whole', records: [
  r(7, 'result', 'Work returned · Store tiles', ['Every tile shows the day it was saved.']),
  r(5, 'decision', 'How long are tiles kept?', ['Answer: Thirty days <img src=x onerror="window.__hit=1">, then ask.'])] }
const flags = { slug: 'flags', title: 'Signal flags', status: 'open', state: 'whole', records: [r(6, 'plan', 'Choose the palette', ['Four colors that stay apart'])] }
const night = { slug: 'night', title: 'Night watch', status: 'open', state: 'unreadable', records: [] }
const list = [v('harbor', 'Harbor charts', 'mission:sea', { started: true, missionTitle: 'Sea room', recorded: ago(5) }), v('flags', 'Signal flags', 'ship', { started: true, recorded: ago(2) })]
const team = { state: 'ready', login: 'shared', roles: [crewRole('first-mate', 'First mate', 'idle', { running: true }), crewRole('engine-builder', 'Engine builder', 'working', { busy: true, running: true, composer: 'busy' })] }
const nobody = { state: 'none', roles: [] }
const dirs = []
// The owner's own session with First mate, faked: what it says back waits for `__reply`.
const ownSession = () => {
  const heard = [], at = new Date().toISOString(), pg = { rev: 1, name: 'first-mate', title: 'First mate', state: 'idle', since: at, stopping: false, sample: false, project: '/Users/me/harbor', name_of_project: 'harbor', folder: '/Users/me/harbor', copy: true, session: true,
    mode: 'default', modes: ['default'], model: 'default', models: [{ value: 'default', name: 'Default' }], commands: [], items: [] }
  const put = (i, state) => {
    pg.items.push({ at, rev: ++pg.rev, ...i }); pg.state = state
    const mate = window.__press.crew.roles.find(x => x.name === 'first-mate')
    Object.assign(mate, { thread: pg.items.map(({ kind, text }) => ({ kind, text, at })), status: state, busy: state !== 'idle' })
    window.__press.setCrew({ ...window.__press.crew }); heard.forEach(f => f())
  }
  window.__reply = text => put({ id: 'r', kind: 'role', text }, 'idle')
  window.__put = items => items.forEach(i => put(i, 'idle'))
  // As main has it: one taken back is no longer unread, and one put back is.
  const turn = (id, back) => {
    const i = pg.items.find(i => i.id === id)
    if (back) { delete i.unanswered; delete i.undo; i.unsent = true } else { delete i.unsent; delete i.unsure; i.unanswered = 'removed'; i.undo = true }
    i.rev = ++pg.rev; heard.forEach(f => f())
  }
  // Sent again it is on its way, then given. One the Engine didn't have comes back as a line of its own.
  const go = id => {
    const i = pg.items.find(i => i.id === id), step = f => { f(); i.rev = ++pg.rev; heard.forEach(f => f()) }
    window.__again = (window.__again ?? 0) + 1
    if (i.unanswered) return step(() => { i.unanswered = 'asked' })
    step(() => { i.sending = true })
    setTimeout(() => step(() => { for (const k of ['sending', 'unsent', 'unsure', 'refused']) delete i[k]; if (i.stuck) { delete i.stuck; i.id += '-kept' } }), 60)
  }
  window.offlineVoyage.crew = { ...window.offlineVoyage.crew, own: { draft: { read: async () => ({ text: '', pictures: [] }), keep: async () => true, picture: async () => false }, files: async () => [], changed: f => { heard.push(f); return () => {} },
    page: async (_, since = 0) => structuredClone({ ...pg, order: pg.items.map(i => i.id), items: pg.items.filter(i => i.rev > since) }),
    act: async a => { if (a.action === 'send') put({ id: 'y', kind: 'you', text: a.text }, 'working'); if (['drop', 'undo'].includes(a.action)) turn(a.id, a.action === 'undo'); if (['again', 'repeat'].includes(a.action)) go(a.id); return { ok: true } } } }
}

;(async () => {
  const browser = await pw.chromium.launch({ executablePath: EXE, headless: true })
  const visit = async ({ width = 1440, theme = 'midnight', work = true, crew = work ? team : nobody, records = { state: 'ready', read: ago(0), voyages: work ? [harbor, flags] : [] }, write, own } = {}) => {
    const engine = pagesEngine('demo', 9), hostDir = fs.mkdtempSync(path.join(os.tmpdir(), 'palette-press-'))
    fs.chmodSync(hostDir, 0o700); dirs.push(hostDir)
    const host = pagesHost({ native: engine.native, ship: 'demo', hostDir, submit: w => w(), check() {}, stopped: () => false })
    if (work) { engine.clock = new Date().setHours(-12, 0, 0, 0); engine.write('Pricing', 'Free for one lantern.'); engine.write('Reading list', 'Celestial navigation') }
    write?.(host)
    const names = { list: host.list, read: host.page, draft: host.draft, keep: host.keep, discard: host.discard, 'use-saved': host.useSaved, save: host.save }
    const { page, context } = await open(own ? { newContext: async o => { const c = await browser.newContext(o), add = c.addInitScript.bind(c); c.addInitScript = async (...a) => { await add(...a); await add(ownSession) }; return c } } : browser, { width, height: width < 700 ? 844 : 900, theme, journal: work ? showing(list, 'flags') : { state: 'empty' }, crew, records,
      pages: (n, ...a) => names[n]({}, ...a.map(x => x ?? undefined)) })
    // The app's own rule (inspection-preload.cjs): a Voyage opens only inside a trusted press of its button.
    await page.evaluate(() => {
      let pressed
      window.addEventListener('click', ev => {
        const b = ev.isTrusted && ev.target.closest?.('button[data-voyage-row]:enabled')
        pressed = b ? b.dataset.slug : undefined
        setTimeout(() => { pressed = undefined }, 0)
      }, true)
      const choose = window.offlineVoyage.choose
      window.offlineVoyage.choose = slug => { if (pressed !== slug) { window.__press.errors.push('refused ' + slug); return Promise.resolve(false) } pressed = undefined; return choose(slug) }
    })
    const list_ = page.locator('#palette-list')
    return { page, list: list_, engine, close: () => context.close(), field: page.locator('#palette-field'),
      palette: async (query = '') => { await page.evaluate(() => window.__press.menu('search')); await page.waitForFunction(() => document.querySelector('[data-palette][open]')); if (query) await page.keyboard.type(query); await page.waitForTimeout(250) },
      titles: () => list_.locator('[role=option] strong').allInnerTexts(), on: () => page.evaluate(() => document.querySelector('#palette-list [aria-selected=true] strong')?.textContent),
      closed: () => page.waitForFunction(() => !document.querySelector('[data-palette][open]')), errors: () => page.evaluate(() => [window.__press.errors, window.__hit]), chosen: () => page.evaluate(() => window.__press.chosen.join()),
      shoot: name => shots && page.screenshot({ path: path.join(shots, name + '.png') }) }
  }
  const draft = host => host.keep({}, { id: '11111111-1111-4111-8111-111111111111', page: null, base: 0, title: 'Night ideas', parts: [{ key: 'a', id: null, text: 'Paint the lighthouse' }] })
  try {
    for (const width of [1440, 390]) {
      const s = await visit({ width, write: draft }), at = width + ' '
      await s.palette()
      check(at + '⌘K opens the palette on its field, not Settings', await s.page.evaluate(() => document.activeElement.id) === 'palette-field' && !await s.page.locator('.prefs[open]').count())
      const first = await s.titles()
      check(at + 'recent things come before anything is typed, then what can be done', first.includes('Pricing') && first.includes('Signal flags') && first.indexOf('New Voyage') > first.indexOf('Pricing') && first.includes('Start a conversation'), first)
      check(at + 'no row ends in an ellipsis', !first.some(t => /…|\.\.\.$/.test(t)), first)
      await s.shoot('palette-' + width)
      await s.page.keyboard.type('lighthouse'); await s.page.waitForTimeout(250)
      check(at + 'a draft is found by the words inside it', (await s.titles()).join() === 'Night ideas' && (await s.list.locator('mark').allInnerTexts()).includes('lighthouse'), await s.titles())
      await s.field.fill('thirty'); await s.page.waitForTimeout(100)
      check(at + 'record text is only text', await s.list.locator('img').count() === 0 && !(await s.errors())[1])
      await s.field.fill('barnacle'); await s.page.waitForTimeout(100)
      check(at + 'nothing found says so and offers a Page of that name', (await s.titles()).join() === 'New Page “barnacle”' && (await s.page.locator('[data-palette][open] [data-told]').innerText()).includes('Nothing matches'), await s.titles())
      check(at + 'nothing runs off the side', await s.page.evaluate(() => { const d = document.querySelector('[data-palette][open]'); return d.scrollWidth <= d.clientWidth && document.documentElement.scrollWidth <= innerWidth }))
      await s.page.keyboard.press('Escape'); await s.closed()
      check(at + 'no page errors', !(await s.errors())[0].length, await s.errors())
      await s.close()
    }
    let s = await visit({ write: draft })
    await s.palette('sig')
    check('a Voyage is found by its name', await s.on() === 'Signal flags', await s.on())
    await s.page.keyboard.press('Escape'); await s.palette('harbor')
    await s.page.keyboard.press('Enter'); await s.closed(); await s.page.waitForTimeout(200)
    check('Return opens a Voyage through the app’s own press rule', await s.chosen() === 'harbor' && !(await s.errors())[0].length, [await s.chosen(), await s.errors()])
    await s.palette('pri'); await s.page.keyboard.press('ArrowDown'); await s.page.keyboard.press('ArrowUp'); await s.page.keyboard.press('Enter'); await s.closed(); await s.page.waitForTimeout(300)
    const words = s.page.locator('.pages [contenteditable]').last()
    check('Return opens a Page', await words.isVisible() && (await s.page.locator('.pages').innerText()).includes('lantern'))
    // While writing: the caret goes back where it was.
    await words.click(); await s.page.keyboard.press('Home'); for (let i = 0; i < 4; i++) await s.page.keyboard.press('ArrowRight')
    const caret = () => s.page.evaluate(() => { const g = getSelection(); return [document.activeElement.isContentEditable, g.anchorNode?.textContent, g.anchorOffset].join() })
    const was = await caret(); await s.palette('x'); await s.page.keyboard.press('Escape'); await s.closed(); await s.page.waitForTimeout(50)
    check('Escape gives the caret back while writing', was.startsWith('true') && await caret() === was, [was, await caret()])
    await s.page.evaluate(() => { const was = window.development.commit; window.development.commit = (n, edit) => { window.__edit = edit; return was(n, edit) } })
    await s.palette('light theme'); await s.page.keyboard.press('Enter'); await s.closed()
    check('a command runs', await s.page.evaluate(() => window.__edit?.id + ' ' + window.__edit?.value) === 'theme fieldnotes', await s.page.evaluate(() => window.__edit))
    await s.close()

    s = await visit({ records: { state: 'ready', read: ago(0), voyages: [harbor, night] } }); await s.palette('tile')
    check('a Voyage that couldn’t be read is named', (await s.page.locator('[data-palette][open] [data-told]').innerText()).includes('“Night watch”'))
    await s.close()

    // Home and the sidebar.
    s = await visit({ write: draft })
    const order = await s.page.evaluate(() => [...document.querySelectorAll('[data-home-ask], [data-home-work], [data-home-pages]')].map(x => Object.keys(x.dataset)[0]).join())
    check('Home shows the work, then Pages, with First mate’s box at the foot', order === 'homeWork,homePages,homeAsk', order)
    const home = await s.page.locator('[data-home-work]').innerText()
    check('Home shows each Mission and Voyage, and New Voyage beside them', ['Sea room', 'Harbor charts', 'Signal flags', 'New Voyage'].every(t => home.includes(t)), home)
    await s.page.locator('[data-home-work] [data-slug=harbor]').click(); await s.page.waitForTimeout(200)
    check('a Voyage opens from Home', await s.chosen() === 'harbor')
    const rail = s.page.locator('#rail')
    const listed = await rail.innerText()
    check('the sidebar lists Missions, crew and Pages, and each group that adds something has its +', ['Sea room', 'First mate', 'Engine builder', 'Pricing', 'Night ideas', 'All Pages'].every(t => listed.includes(t)) && await rail.locator('[data-rail-add] >> visible=true').count() === 3 && !await rail.locator('[data-rail-label]', { hasText: 'Missions' }).locator('[data-rail-add]').count(), listed)
    check('the window itself never scrolls', await s.page.evaluate(() => { const h = document.querySelector('main-host'); return h.scrollHeight <= h.clientHeight }))
    await rail.locator('[data-rail-page]', { hasText: 'Pricing' }).click(); await s.page.waitForTimeout(300)
    check('a Page opens from the sidebar', (await s.page.locator('.pages').innerText()).includes('lantern'))
    await rail.locator('[data-ship-pages]').click()
    const row = s.page.locator('.pages [data-page-list] li', { hasText: 'Pricing' })
    check('a Page row says when it was edited in plain words, never that it was saved', /Edited yesterday/.test(await row.innerText()) && !/Saved/.test(await s.page.locator('.pages [data-page-list]').innerText()), await row.innerText())
    await row.hover(); await row.locator('[data-page-actions]').click()
    const menu = await s.page.locator('[data-module-menu][open] button').allInnerTexts()
    check('its menu opens and renames it, with nothing it can’t do', menu.join() === 'Open,Rename,Pin to sidebar', menu)
    await s.close()
    s = await visit({ work: false })
    const empty = await s.page.locator('.home-brief').innerText()
    check('an empty Ship with no First mate says what is missing and offers no dead control', !await s.page.locator('[data-new-voyage], [data-home-ask] textarea').count() && /First mate/.test(empty) && await s.page.locator('#home-new-page').isVisible(), empty)
    await s.palette()
    check('and so does its palette', !(await s.titles()).some(t => /Voyage|conversation|needs you/.test(t)), await s.titles())
    await s.close()
    s = await visit({ work: false, crew: { ...team, roles: team.roles.slice(0, 1) } })
    check('an empty Ship leads with First mate’s box and New Voyage', await s.page.locator('[data-home-ask] textarea').isVisible() && await s.page.locator('[data-new-voyage]').isVisible())
    await s.page.locator('[data-new-voyage]').click()
    check('New Voyage puts the owner in front of First mate', await s.page.evaluate(() => document.activeElement.tagName) === 'TEXTAREA')
    await s.page.keyboard.press('Enter'); await s.page.waitForTimeout(100)
    check('and Return sends nothing until the owner says what it is', await s.page.evaluate(() => document.activeElement.value) === 'New Voyage: ' && await s.page.locator('[data-home-ask] [data-crew-action=send]').isDisabled())
    await s.page.keyboard.type('tide tables')
    check('then it can be sent', await s.page.locator('[data-home-ask] [data-crew-action=send]').isEnabled())
    await s.close()
    // One message box: sending from Home leaves it where it is and opens the conversation around it.
    for (const width of [1440, 390]) {
      const roles = structuredClone(team.roles); Object.assign(roles[0], { own: true, thread: [] })
      s = await visit({ width, own: true, crew: { ...team, roles } })
      const at = width + ' ', box = s.page.locator('[data-own-box] >> visible=true'), place = async () => { const b = await box.boundingBox(); return [b.x, b.y + b.height, b.width].map(Math.round).join() }
      await box.locator('textarea').fill('Make tides work offline')
      const was = await place()
      await box.locator('textarea').press('Enter'); await s.page.locator('.crew [data-own-thread]', { hasText: 'Make tides work offline' }).waitFor()
      check(at + 'sending opens the conversation and the message box doesn’t move', await place() === was && await s.page.locator('.home-brief').isHidden(), [was, await place()])
      check(at + 'and the keyboard stays in it', await s.page.evaluate(() => document.activeElement.matches('[data-own-box] textarea')))
      await s.page.evaluate(() => window.__reply('Three steps get us there.')); await s.page.locator('.crew [data-own-thread]', { hasText: 'Three steps' }).waitFor()
      await s.shoot('conversation-' + width)
      await s.page.keyboard.press('Escape'); await s.page.locator('[data-home-hero]').waitFor()
      check(at + 'Escape goes back to Home, with First mate’s last words and the box in the same place', (await s.page.locator('[data-home-said]').innerText()).includes('Three steps get us there.') && await place() === was, await place())
      await s.page.locator('#home-crew-first-mate').click()
      check(at + 'and those words open the conversation again, there', await s.page.locator('[data-home-talk] [data-own-thread]').isVisible())
      check(at + 'no page errors', !(await s.errors())[0].length, await s.errors())
      await s.close()
      // Three that a failed sign-in left unread: one line about it, one bordered button, and the keyboard stays on the message.
      for (const words of ['', 'half a thought']) {
        s = await visit({ width, own: true, crew: { ...team, roles } })
        const talk = s.page.locator('.crew [data-own-thread]'), said = async () => (await talk.innerText()).split('\n').filter(Boolean), on = () => s.page.evaluate(() => { const b = document.activeElement; return (b.closest('[data-own-item]')?.dataset.id ?? '') + ' ' + (b.dataset.ownAct ?? b.tagName) })
        await s.page.locator('[data-own-box] >> visible=true').locator('textarea').fill('Hello'); await s.page.keyboard.press('Enter'); await talk.waitFor()
        await s.page.evaluate(() => { window.__reply('Hello.'); window.__put(['One', 'Two', 'Three'].flatMap(text => [{ id: text, kind: 'you', text, unsent: true, refused: true }, { id: 'e' + text, kind: 'event', event: 'signed-out', text: 'your claude.ai login expired' }])) })
        await talk.locator('[data-id=Three]').waitFor()
        await s.page.locator('.crew [data-own-box] textarea').fill(words)
        const label = at + (words ? 'with words in the box, ' : ''), signed = () => said().then(all => all.filter(x => /couldn’t sign in/.test(x)))
        check(label + 'one line says how to sign in, and one button is bordered', (await signed()).length === 1 && await talk.locator('[data-own-stuck] button').evaluateAll(all => all.filter(b => getComputedStyle(b).borderTopColor !== 'rgba(0, 0, 0, 0)').map(b => b.textContent).join()) === 'Send all 3 again', await said())
        await s.shoot('unread-' + width + (words && '-words'))
        await talk.locator('[data-id=Two] [data-own-act=drop]').focus()
        const steps = []
        for (let n = 0; n < 3; n++) { await s.page.keyboard.press('Enter'); await s.page.waitForTimeout(150); steps.push(await on()) }
        check(label + 'Return on Remove goes to Undo, and back', steps.join() === 'Two undo,Two drop,Two undo', steps)
        await s.page.evaluate(() => window.__put([{ id: 'n', kind: 'note', text: 'x' }])); await talk.locator('[data-id=n]').waitFor()
        check(label + 'and stays there when something else is said', await on() === 'Two undo', await on())
        for (const id of ['One', 'Three']) await talk.locator(`[data-id=${id}] [data-own-act=drop]`).click()
        await s.page.waitForTimeout(150)
        check(label + 'with all removed it still says what to run', /Run claude auth login in Terminal\.$/.test((await signed()).join()), await said())
        await s.shoot('removed-' + width + (words && '-words'))
        await s.close()
      }
      // Sent again or asked again from the keyboard: with words half written it stays on the message, where Return sends nothing.
      for (const words of ['', 'half a thought']) for (const [what, act, more] of [['unread', 'again', { unsent: true }], ['can’t tell', 'again', { unsure: true }], ['not sent', 'again', { stuck: 'not-sent' }], ['no answer', 'repeat', { unanswered: 'no' }]]) {
        s = await visit({ width, own: true, crew: { ...team, roles } })
        const talk = s.page.locator('.crew [data-own-thread]'), box = s.page.locator('.crew [data-own-box] textarea')
        await s.page.locator('[data-own-box] >> visible=true').locator('textarea').fill('Hello'); await s.page.keyboard.press('Enter'); await talk.waitFor()
        await s.page.evaluate(more => { window.__reply('Hello.'); window.__put([{ id: 'One', kind: 'you', text: 'One', ...more }]) }, more)
        await box.fill(words)
        await talk.locator(`[data-id=One] [data-own-act=${act}]`).focus()
        await s.page.keyboard.press('Enter'); await s.page.waitForTimeout(250)
        const on = await s.page.evaluate(() => { const b = document.activeElement; return b.matches('[data-own-box] textarea') ? 'the box' : b.dataset.id ?? b.tagName })
        const label = `${at}${what}, ${words ? 'with words in the box' : 'with the box empty'}: `
        check(label + 'the keyboard is ' + (words ? 'on the message' : 'in the box'), on === (words ? 'One' + (more.stuck ? '-kept' : '') : 'the box'), on)
        await s.page.keyboard.press('Enter'); await s.page.waitForTimeout(100)
        check(label + 'a second Return sends nothing', await s.page.evaluate(() => window.__again) === 1 && await box.inputValue() === words && await talk.locator('[data-own-item=you]').count() === 2, await talk.innerText())
        await s.close()
      }
    }
  } catch (error) { check('could not go on', false, error.message.split('\n').slice(0, 3).join(' ')) } finally { await browser.close(); dirs.forEach(d => fs.rmSync(d, { recursive: true })) }
  ended(ran, failed)
})()
