// Development only. The place the owner goes to last is the one that opens, however slowly the Engine answers.
// Headless Chromium against a staged renderer and the real preload, before a host that chooses as journal.cjs does.
//
//   MARLOTTE_DIALOGUE_STAGE=<staged src> node workspace/tools/latest-press.cjs [new folder for pictures]
//
// Prints one line per check and exits 1 if any fails.
const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), { ended } = require('./ending.cjs')
const { open, showing, crewRole, v, pw, EXE } = require('./mission-press.cjs')
const { pagesEngine } = require('../../desktop/tests/fakes/pages-engine.cjs'), { pages: pagesHost } = require('../../desktop/pages-main.cjs')
const shots = process.argv[2]
const results = [], check = (what, ok, saw) => { results.push(!!ok); console.log((ok ? 'PASS ' : 'FAIL ') + what + (ok ? '' : ' — ' + JSON.stringify(saw))) }
const listed = [v('reminders', 'Remind students', 'mission:studio'), v('posters', 'Print the posters'), v('invoices', 'Send the invoices'), v('timetable', 'Fix the timetable')]
const row = slug => `nav [role=treeitem][data-slug=${slug}]`, LINK = '[data-own-item=role] [data-in-app]'

// `held` is the call that waits until it is let go: 'choose' or 'observe'.
async function held(what, { theme = 'fieldnotes', said = 'Hello.', own = [{ kind: 'role', text: said }], more } = {}) {
  const s = await open(browser, { theme, own, layouts: () => ({ show: 'hidden' }), journal: showing(listed, 'reminders'),
    crew: { state: 'ready', login: 'shared', roles: [crewRole('first-mate', 'First mate', 'idle', { running: true, own: true })] }, ...more })
  await s.page.locator(row('posters')).waitFor()
  await s.page.evaluate(what => {
    const port = window.offlineVoyage, p = window.__press, { observe } = port, gates = []
    const gate = name => what === name ? new Promise(go => gates.push(go)) : undefined
    let last = 0
    // As journal.cjs: a later choice overtakes an earlier one, which then says it didn't open.
    p.choose = async slug => {
      const mine = ++last
      p.chosen.push(slug); await gate('choose')
      const { title, status, recorded } = p.journal.voyages.find(x => x.slug === slug)
      if (mine === last) p.journal = { ...p.journal, voyage: { slug, title, status, recorded } }
      return p.journal.voyage.slug === slug
    }
    let handed = p.journal.voyage // the one the page was last given
    p.stays = 0; p.stay = async () => { last++; p.stays++; p.journal = { ...p.journal, voyage: handed }; return true }
    port.observe = async () => { await gate('observe'); handed = p.journal.voyage; return observe() }
    window.letGo = async () => { for (let i = 0; i < 12; i++) { for (const go of gates.splice(0)) go(); await new Promise(r => setTimeout(r, 20)) } }
  }, what)
  return { ...s, press: selector => s.page.locator(selector + ' >> visible=true').first().click(), letGo: () => s.page.evaluate(() => window.letGo()),
    at: () => s.page.evaluate(() => ({ voyage: !document.querySelector('.journey').hidden, header: document.querySelector('header').innerText.replace(/\s+/g, ' '), opening: document.querySelectorAll('[data-opening]').length })) }
}
async function part(what, run) { try { await run() } catch (e) { check(what + ': could not go on', false, e.message.split('\n')[0]) } }
let browser

async function elsewhere(call) {
  for (const [way, slug, selector] of [['a link to the Voyage shown', 'reminders', LINK], ['a link to another Voyage', 'posters', LINK], ['another Voyage’s row', 'posters', row('posters')]])
    for (const last of [false, true]) await part(way, async () => {
      const s = await held(call, { said: `See [this one](marlotte:voyage/${slug}).` })
      if (selector === LINK) { await s.press('nav [data-crew-rail=first-mate]') }
      await s.press(selector)
      if (!last) await s.press('nav [data-place=home]')
      await s.letGo()
      const at = await s.at()
      if (last) check(`${call} held: ${way} opens when nothing was pressed after it`, at.voyage && at.header.includes(listed.find(x => x.slug === slug).title) && !at.opening, at)
      else check(`${call} held: ${way} still opening leaves the owner where they went since`, !at.voyage && !at.opening, at)
      await s.context.close()
    })
}

async function another(call) {
  for (const from of ['Home', 'a Voyage', 'a Mission']) for (const slugs of [['posters', 'invoices'], ['posters', 'invoices', 'timetable'], ['posters', 'invoices', 'posters']]) await part(`from ${from}`, async () => {
    const s = await held(call), last = listed.find(x => x.slug === slugs.at(-1)).title
    if (from !== 'Home') { await s.press(from === 'a Voyage' ? 'nav [data-journey-row]' : 'nav [data-rail-mission=studio]'); await s.letGo() }
    for (const slug of slugs) await s.press(row(slug))
    await s.letGo()
    const at = await s.at()
    check(`${call} held, from ${from}: of ${slugs.join(', ')} the last pressed opens`, at.voyage && at.header.includes(last) && !at.opening, at)
    await s.context.close()
  })
}

// What is said or answered while another Voyage opens belongs to the one it was pressed in.
async function between(call) {
  await part('between', async () => {
    const s = await held(call)
    await s.press('nav [data-journey-row]'); await s.letGo()
    const box = s.page.locator('[data-own-box] textarea >> visible=true')
    if (!await box.count()) await s.press('[data-beside]')
    await box.fill('About this one')
    await s.press(row('posters')); await s.press(row('invoices'))
    await box.press('Enter')
    await s.letGo()
    const sent = await s.page.evaluate(() => window.__press.own.filter(x => x.action === 'send').map(x => [x.text, x.about?.id]))
    check(`${call} held: a message sent while another opens names the Voyage it was written in`, JSON.stringify(sent) === '[["About this one","reminders"]]', sent)
    await s.context.close()
  })
  await part('an answer between', async () => {
    const s = await held(call)
    await s.press('nav [data-journey-row]'); await s.letGo()
    await s.press('[data-voyage-views] [data-view=questions]')
    await s.press('#answer-ve_7-0')
    await s.press(row('posters'))
    await s.press('[data-sitting-action=answer][data-sitting=ve_7]')
    await s.letGo()
    const sent = await s.page.evaluate(() => window.__press.sent.map(x => x.target))
    check(`${call} held: an answer pressed while another opens names the question it stood under`, sent.join() === 've_7', sent)
    await s.context.close()
  })
}

// A press inside the Voyage on show, while another opens, keeps it.
async function stays(call) {
  await part('stays', async () => {
    const s = await held(call)
    const told = () => s.page.evaluate(() => window.__press.stays)
    // Going into the Voyage tells the host to keep it, before anything else is pressed.
    await s.press('nav [data-journey-row]'); await s.letGo(); const before = await told()
    await s.press(row('posters')); await s.press('[data-voyage-views] [data-view=questions]')
    await s.letGo()
    const at = await s.at(), now = [await s.page.evaluate(() => window.__press.journal.voyage.slug), before, await told() - before], tab = await s.page.evaluate(() => document.querySelector('[data-voyage-views] [aria-current]')?.dataset.view)
    check(`${call} held: a tab of the Voyage on show, pressed while another opens, keeps that Voyage`, at.voyage && !at.opening && at.header.includes('Remind students') && now.join() === 'reminders,1,1', [at, now])
    check(`${call} held: and the tab pressed is the one that stays`, tab === 'questions', tab)
    await s.context.close()
  })
}

// A link in the conversation: where it goes, and what may press it.
async function links(theme) {
  const talk = async said => { const s = await held('', { theme, own: said }); await s.press('nav [data-crew-rail=first-mate]'); return { ...s, chosen: () => s.page.evaluate(() => window.__press.chosen.join()) } }
  await part(`${theme} links`, async () => {
    const s = await talk([{ kind: 'role', text: 'See [Send the invoices](marlotte:voyage/posters), [that one](marlotte:voyage/elsewhere) and [the question](marlotte:decision/invoices/ve_7).' }]), link = s.page.locator(LINK)
    const tip = s.page.locator('[data-name-tip]:popover-open')
    await link.first().hover(); await tip.waitFor()
    check(`${theme}: pointing at a link shows the Voyage it really goes to`, await tip.innerText() === 'Print the posters', await tip.innerText())
    if (shots) await s.page.screenshot({ path: path.join(shots, 'link-' + theme + '.png') })
    // The conversation moves or is drawn again before the tip is there, as when First mate has just finished.
    for (const [what, happens] of [['moves', el => { const list = document.createElement('div'); list.style.cssText = 'height:9px;overflow:auto'; list.innerHTML = '<p style="height:99px">'; el.parentElement.append(list); list.scrollTop = 9; setTimeout(() => list.remove(), 60) }],
      ['is drawn again', el => el.replaceWith(el.cloneNode(true))]]) {
      await s.page.mouse.move(5, 5); await tip.waitFor({ state: 'hidden' })
      await link.first().hover(); await s.page.waitForTimeout(80); await link.first().evaluate(happens)
      const there = await tip.waitFor({ timeout: 1500 }).then(() => tip.innerText(), () => 'nothing')
      check(`${theme}: it still does when the conversation ${what} just then`, there === 'Print the posters', there)
    }
    await s.page.mouse.move(5, 5); await tip.waitFor({ state: 'hidden' })
    await s.page.locator('[data-own-box] textarea').focus()
    for (let i = 0; i < 30 && !await link.last().evaluate(el => el === document.activeElement); i++) await s.page.keyboard.press('Shift+Tab')
    await tip.waitFor()
    check(`${theme}: so does reaching one with the keyboard, for a screen reader too`, await tip.innerText() === 'Send the invoices' && await link.last().evaluate(el => el.ariaDescription) === 'Send the invoices')
    await link.first().evaluate(el => el.click()); await s.page.waitForTimeout(300)
    check(`${theme}: a press by a script opens nothing`, await s.chosen() === '')
    await link.nth(1).click(); await s.page.getByText('That isn’t in Marlotte any more.').first().waitFor()
    check(`${theme}: a link to a Voyage that isn’t in this Ship says so and opens nothing`, await s.chosen() === '')
    await link.last().focus(); await s.page.keyboard.press('Enter'); await s.page.waitForFunction(() => window.__press.journal.voyage.slug === 'invoices')
    check(`${theme}: Return on a link opens it, once`, await s.chosen() === 'invoices', await s.chosen())
    await s.context.close()
  })
  await part(`${theme} tool links`, async () => {
    const s = await talk([{ kind: 'tool', name: 'Agent', input: { prompt: 'Look' }, output: 'Read [this](marlotte:voyage/posters).' }])
    await s.page.locator('[data-own-item=tool] summary').first().click(); await s.page.getByText('Read this.').waitFor()
    check(`${theme}: what an agent gave back holds no link to a Voyage`, await s.page.locator('[data-own-item=tool] [data-in-app]').count() === 0)
    // One put there all the same opens nothing.
    await s.page.evaluate(() => document.querySelector('[data-own-item=tool] details > div').insertAdjacentHTML('beforeend', '<button type="button" data-in-app="marlotte:voyage/posters">Put here</button>'))
    await s.page.getByText('Put here').click(); await s.page.waitForTimeout(300)
    check(`${theme}: nor does one put into it open anything`, await s.chosen() === '')
    await s.context.close()
  })
}

// A Page opens after its text is read. Meanwhile the owner goes elsewhere and starts to write there, or presses another Page.
async function pages() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'latest-press-')); fs.chmodSync(dir, 0o700)
  const engine = pagesEngine('demo', 9), host = pagesHost({ native: engine.native, ship: 'demo', hostDir: dir, submit: w => w(), check() {}, stopped: () => false })
  const [tides, lamps] = [engine.write('Tide notes', 'Low water at six.'), engine.write('Lamp notes', 'Oil on Fridays.')]
  const names = { list: host.list, latest: host.latest, read: host.page, draft: host.draft, keep: host.keep, discard: host.discard, 'use-saved': host.useSaved, save: host.save, arrange: host.arrange, place: host.place }
  const need = { id: 'n1', key: 'page:' + lamps, title: 'Read the lamp notes', kind: 'question', name: 'Lamp notes', stuck: [] }
  const start = async (page = tides, mode = '') => {
    let gates
    const s = await held(mode, { said: `See [the lamps](marlotte:page/${lamps}).`, more: { pages: async (n, ...a) => { if (gates && ['list', 'read', 'draft'].includes(n)) await new Promise(go => gates.push(go)); return names[n]({}, ...a.map(x => x ?? undefined)) },
      journal: { ...showing(listed, 'reminders'), page }, listed: { known: true, on: true, needs: [need], gone: {}, voyages: [], unchecked: [], settings: { stuck: true, review: false, badge: true, quiet: [] }, mac: 'unasked' } } })
    await s.page.locator('nav [data-ship-pages]').waitFor({ state: 'attached' }); await s.page.waitForTimeout(300)
    return { ...s, voyageGo: s.letGo, hold: () => { gates = [] }, letGo: async () => { for (let i = 0; i < 12; i++) { for (const go of gates.splice(0)) go(); await s.page.waitForTimeout(20) }; gates = undefined; await s.page.waitForTimeout(200) },
      seen: () => s.page.evaluate(() => { const p = document.querySelector('section.pages'), on = document.activeElement; return { page: !p.hidden && !p.dataset.under ? p.querySelector('[aria-label="Page title"]')?.value ?? 'the list' : '', voyage: !document.querySelector('.journey').hidden && [...document.querySelectorAll('#journal-title')].find(x => x.checkVisibility())?.innerText, home: !document.querySelector('.private').hidden, wrote: on.value ?? '', at: on.tagName } }) }
  }
  const talk = s => s.press('nav [data-crew-rail=first-mate]')
  const from = {
    'a link in the conversation': async s => { await talk(s); await s.page.locator(LINK).waitFor(); s.hold(); await s.press(LINK) },
    'All Pages': async s => { await s.press('nav [data-ship-pages]'); const row = `section.pages [data-page="${lamps}"]`; await s.page.locator(row).first().waitFor(); s.hold(); await s.press(row) },
    '⌘K': async s => { await s.page.evaluate(() => window.__press.menu('search')); await s.page.locator('[data-palette][open]').waitFor(); await s.page.keyboard.type('Lamp notes'); await s.page.locator('#palette-list [role=option]', { hasText: 'Lamp notes' }).first().waitFor(); s.hold(); await s.page.keyboard.press('Enter') },
    'a notification': async s => { s.hold(); await s.page.evaluate(() => window.__heard['attention-open'].forEach(f => f(null, window.__press.list.needs[0]))) },
    'the Voyage that has it underneath': async s => { await s.press('nav [data-journey-row]'); await s.page.locator('[data-voyage-views] [data-view=plan]').click(); await s.page.locator('.pages[data-under] [data-page-text]').waitFor(); s.hold(); await s.page.evaluate(id => { const b = document.createElement('button'); b.type = 'button'; b.dataset.inApp = 'marlotte:page/' + id; document.querySelector('.journey').append(b); b.click(); b.remove() }, lamps) },
  }
  const words = 'Half a sen', to = {
    Home: async s => { await s.press('nav [data-place=home]'); return x => x.home },
    'the conversation': async s => { await talk(s); return x => !x.home && !x.voyage },
    'another Voyage': async s => { await s.press(row('posters')); await s.page.waitForFunction(() => [...document.querySelectorAll('#journal-title')].some(x => x.checkVisibility() && x.innerText === 'Print the posters')); return x => x.voyage === 'Print the posters' },
  }
  try {
    for (const [way, press] of Object.entries(from)) {
      await part(way, async () => {
        const s = await start(); await press(s); await s.letGo()
        const at = await s.seen(); check(`a Page from ${way} opens when nothing was pressed after it`, at.page === 'Lamp notes', at); await s.context.close()
      })
      for (const [place, go] of Object.entries(to)) await part(`${way}, then ${place}`, async () => {
        const s = await start(); await press(s)
        const there = await go(s), box = s.page.locator('[data-own-box] textarea >> visible=true')
        if (!await box.count()) await s.press('[data-beside]')
        await box.click(); await s.page.keyboard.type(words)
        await s.letGo()
        const at = await s.seen()
        check(`a Page from ${way}, left for ${place} before it opens, stays away, and the words begun there keep the keyboard`, !at.page && there(at) && at.at === 'TEXTAREA' && at.wrote === words, at); await s.context.close()
      })
    }
    await part('two Pages', async () => {
      const s = await start(), open = id => `section.pages [data-page="${id}"]`
      await s.press('nav [data-ship-pages]'); await s.page.locator(open(lamps)).first().waitFor(); s.hold()
      await s.press(open(lamps)); await s.press(open(tides)); await s.letGo()
      const at = await s.seen(); check('of two Pages the last pressed opens', at.page === 'Tide notes', at); await s.context.close()
    })
    const late = async (mode = 'choose') => { const s = await start(tides, mode)
      return { ...s, link: id => s.page.evaluate(id => { const b = document.createElement('button'); b.type = 'button'; b.dataset.inApp = 'marlotte:page/' + id; document.querySelector('main').append(b); b.click(); b.remove() }, id) } }
    for (const first of ['Voyage', 'Page']) await part(`a Voyage, then a Page, the ${first} first`, async () => {
      const s = await late(); await s.press(row('posters')); s.hold(); await s.link(lamps); await s.page.waitForTimeout(100)
      for (const go of first === 'Voyage' ? [s.voyageGo, s.letGo] : [s.letGo, s.voyageGo]) { await go(); await s.page.waitForTimeout(300) }
      const at = await s.seen(); check(`a Voyage then a Page pressed, the ${first} answering first: the Page is there`, at.page === 'Lamp notes' && !at.voyage, at); await s.context.close()
    })
    await part('a Page, then a Voyage', async () => {
      const s = await late(); s.hold(); await s.link(lamps); await s.press(row('posters')); await s.letGo(); await s.voyageGo(); await s.page.waitForTimeout(300)
      const at = await s.seen(); check('a Page then a Voyage pressed, the Page answering first: the Voyage is there', !at.page && at.voyage === 'Print the posters', at); await s.context.close()
    })
    await part('two Pages while Home saves', async () => {
      const s = await late('')
      await s.page.evaluate(() => { const d = window.development, save = d.save; d.save = async (...a) => { await new Promise(go => { window.__saved = go }); return save(...a) } })
      await s.press('nav [data-place=home]'); await s.page.waitForFunction(() => window.__saved)
      await s.link(tides); await s.page.waitForTimeout(250); s.hold(); await s.link(lamps); await s.page.waitForTimeout(100)
      await s.page.evaluate(() => window.__saved()); await s.page.waitForTimeout(200)
      const mid = await s.seen(); await s.letGo()
      const at = await s.seen(); check('of two Pages pressed while Home saves, the last opens, and the first moves nothing', at.page === 'Lamp notes' && !mid.page && mid.home, [mid, at]); await s.context.close()
    })
    // Home, pressed while a save is under way, waits for it. What he presses in that wait is where he is going.
    for (const [then, go, there] of [['a Page', s => s.link(lamps), at => at.page === 'Lamp notes'], ['the conversation', talk, at => !at.home && !at.page && !at.voyage],
      ['a Voyage', s => s.press(row('posters')), at => at.voyage === 'Print the posters'], ['a Page, then Home again', async s => { await s.link(lamps); await s.press('nav [data-place=home]') }, at => at.home && !at.page]])
      await part(`Home during a save, then ${then}`, async () => {
        const s = await late('')
        await s.page.evaluate(() => { const d = window.development, save = d.save; d.save = async (...a) => { if (!window.__let) await new Promise(go => { window.__saved = () => { window.__let = true; go() } }); return save(...a) } })
        await s.press('nav [data-place=home]'); await s.page.waitForFunction(() => window.__saved)
        await s.link(tides); await s.page.waitForTimeout(100); await s.press('nav [data-place=home]'); await go(s); await s.page.waitForTimeout(250)
        await s.page.evaluate(() => window.__saved()); await s.page.waitForTimeout(600)
        const at = await s.seen(); check(`Home pressed while a save is under way, then ${then}: that is what opens`, there(at), at); await s.context.close()
      })
    await part('words, then a Page that never opens', async () => {
      const s = await late(''), body = () => s.page.locator('[data-page-text] >> visible=true').first()
      await s.link(tides); await body().click(); await s.page.keyboard.press('End'); await s.page.keyboard.type(' Typed here.'); s.hold(); await s.link(lamps); await s.page.keyboard.type(' And more.')
      await s.press('nav [data-place=home]'); await s.letGo(); await s.page.waitForTimeout(2000)
      const at = await s.seen(); await s.link(tides); await s.page.waitForTimeout(500); const back = await s.seen(), text = await body().innerText()
      check('words typed before and while a Page opens that he left are kept, under their own title', at.home && !at.page && back.page === 'Tide notes' && text.includes('Typed here. And more.'), [at, back, text]); await s.context.close()
    })
  } finally { fs.rmSync(dir, { recursive: true, force: true }) }
}

async function slow(theme) {
  const s = await held('choose', { theme }), shown = () => s.page.locator(row('posters')).evaluate(el => +getComputedStyle(el, '::after').opacity)
  await s.press(row('posters'))
  const soon = await shown()
  await s.page.waitForTimeout(800)
  check(`${theme}: a row still opening shows it, and only once that takes a while`, soon === 0 && await shown() === 1 && (await s.at()).opening === 1, soon)
  if (shots) await s.page.screenshot({ path: path.join(shots, 'opening-' + theme + '.png') })
  await s.press(row('invoices'))
  check(`${theme}: the row pressed after it takes that over`, await s.page.locator('[data-opening]').evaluateAll(a => a.map(x => x.dataset.slug).join()) === 'invoices')
  await s.letGo()
  await s.context.close()
}

;(async () => {
  if (shots) fs.mkdirSync(shots)
  browser = await pw.chromium.launch({ executablePath: EXE, headless: true, args: ['--disable-background-networking'] })
  try {
    if (process.env.ONLY === 'pages') return await part('Pages', pages)
    for (const call of ['choose', 'observe']) { await elsewhere(call); await another(call); await between(call); await stays(call) }
    await part('Pages', pages)
    for (const theme of ['fieldnotes', 'midnight']) { await part('slow', () => slow(theme)); await links(theme) }
  } finally { await browser.close() }
  ended(results.length, results.filter(ok => !ok).length)
})()
