// Development only. Home to a Mission, to a Voyage and back, pressed in headless Chromium
// against a staged renderer with its bridges stubbed and invented records. Not the packaged
// Electron build: the press, focus and styles are Chromium's; the host is a fake.
//
//   node workspace/tools/mission-press.cjs <staged src> [render folder]
//
// Stage as crew-press.cjs says. Prints one line per check and exits 1 if any fails.
const fs = require('node:fs'), path = require('node:path'), { ended } = require('./ending.cjs')
const { longList, opening } = require('./long-list-press.cjs')
const home = require('node:os').homedir()
const pw = require(process.env.PW_MODULE || home + '/.npm/_npx/9833c18b2d85bc59/node_modules/playwright')
const EXE = home + '/Library/Caches/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-mac-arm64/chrome-headless-shell'
const ORIGIN = 'https://development.test/'
const [src, shots] = require.main === module ? process.argv.slice(2) : [process.env.MARLOTTE_DIALOGUE_STAGE]
if (!src || !fs.existsSync(path.join(src, 'page.js'))) { console.error('usage: mission-press.cjs <staged src> [render folder]'); process.exit(64) }
if (shots) fs.mkdirSync(shots, { recursive: true })
const preload = fs.readFileSync(path.join(src, 'preload.cjs'), 'utf8')

const at = '2026-12-16T21:30:00Z', by = { level: 'recorded', by: 'first-mate', agent: true, at }
const hostile = '"><img src=x onerror="window.__hit=1">'
const v = (slug, title, scope, more = {}) => ({ slug, title, status: 'open', recorded: at, ...(scope ? { scope } : {}), ...more })
const mixed = [
  v('alpha-one', 'First example Voyage', 'mission:example-alpha', { started: true }),
  v('ship-one', 'Example Voyage in the Ship', 'ship', { started: true }),
  v('alpha-two', 'Second example Voyage', 'mission:example-alpha', { started: false }),
  v('beta-one', 'Example Voyage on hold', 'mission:example-beta', { status: 'held' }),
  v('odd', hostile, 'later:kind'), v('bare', 'Example Voyage with no scope'),
  v('ship-two', 'Another example Voyage in the Ship', 'ship', { status: 'done' }),
]
const ask = { ...by, entry: 've_7', seq: 7, question: 'Keep the example?', options: ['Yes', 'No'], waiting: 'owner' }
const handback = { entry: 've_4', outcome: 'Example built.', claims: [], commits: ['a'.repeat(40)], refs: [], ...by }
const step = { id: 'd2', title: 'Example step', status: 'running', ...by, assignment: { entry: 've_3', step: 'd2', holder: { role: 'example-role', provider: 'claude' }, ...by, handback, checks: [] } }
const showing = (voyages, slug, more = {}) => { const { scope, started, ...voyage } = voyages.find(x => x.slug === slug)
  return { state: 'ready', read: at, voyage, revision: 1, steps: [step], decisions: [ask], decided: [], omitted: 0, partial: false, sitting: {}, voyages, ...more } }

const crewRole = (name, title, status, more = {}) => ({ name, title, since: at, status, busy: false, running: false, holding: at, thread: [], ...more })
// The crew with First mate as the owner's own session, who can be asked something.
const asked = () => ({ own: true, layouts: noTalk, crew: { state: 'ready', login: 'shared', roles: [crewRole('first-mate', 'First mate', 'idle', { running: true, own: true })] } })
const crew = { state: 'ready', login: 'shared', roles: [crewRole('first-mate', 'First mate', 'idle', { running: true }),
  crewRole('architecture', 'Architecture', 'working', { busy: true, running: true, composer: 'busy' }),
  crewRole('inspector', 'Inspector', 'nobody', { composer: 'nobody' }), crewRole('engine-builder', 'Engine builder', 'stopped', { composer: 'stopped' })] }
const goal = 'An example goal, long enough to show how a real one wraps when the Voyage has a sentence or two to say.'
const handoff = { ...by, from: 'first-mate', next: 'Review the example, then record the answer.', inFlight: [], questions: [] }
const going = { id: 'd3', title: 'Second example step', status: 'running', ...by, assignment: { entry: 've_8', step: 'd3', holder: { role: 'example-role', provider: 'claude' }, ...by, checks: [] } }
const rich = showing(mixed, 'alpha-one', { handoff, steps: [step, going] })
rich.voyage.goal = goal

const results = []
const check = (name, ok, seen) => { results.push(ok); console.log((ok ? 'PASS ' : 'FAIL ') + name + (ok ? '' : ' | ' + JSON.stringify(seen))) }
// Each scenario owns a separate browser context. Bound concurrency and
// keep screenshot generation serial for stable capture and lower memory.
const scenarios = []
const part = (name, fn) => scenarios.push(async () => { try { await fn() } catch (error) { check(name + ': could not go on', false, error.message.split('\n')[0]) } })

// A Ship that keeps no conversation on its Voyages: there, a Voyage has the way to ask First mate instead.
const noTalk = async what => what === 'list' ? { state: 'ok', layouts: [{ number: 1, layout: { v: 1, blocks: [['needs-you', 0, 0, 7], ['plan', 0, 1, 7], ['crew', 1, 0, 5]].map(([kind, column, order, width], i) => ({ id: 'q' + i, kind, shows: {}, column, order, width, height: 0 })) } }] } : { state: 'unavailable' }
// A stand-in for the updater. Each press waits until the check answers it.
const updater = view => {
  const heard = []
  const u = window.__press.updates = { view, acts: [], waits: [], say: view => { u.view = { ...u.view, ...view }; heard.forEach(f => f(structuredClone(u.view))) },
    answer: view => { u.say(view); u.waits.shift().yes(structuredClone(u.view)) }, refuse: (words, view) => { u.say(view); u.waits.shift().no(Error(words)) } }
  window.development.updates = { read: async () => structuredClone(u.view), watch: fn => { heard.push(fn); return () => {} }, act: (...a) => { u.acts.push(a); return new Promise((yes, no) => u.waits.push({ yes, no })) } }
}
async function open(browser, { width = 1440, height = 900, theme = 'fieldnotes', journal = showing(mixed, 'alpha-one'), refuse = false, crew: view = crew, sendDraft, readDialogue, statusOnly = false, records, pages, layouts, feedback, sections, blocks, side, away, kept, own = false, unread, late, unsent, updates, prepare, naming, ship = 'ship', listed } = {}) {
  const context = await browser.newContext({ viewport: { width, height }, colorScheme: theme === 'midnight' ? 'dark' : 'light' })
  await context.route('**/*', r => {
    const name = r.request().url().slice(ORIGIN.length) || 'index.html'
    const type = { 'index.html': 'text/html', 'page.js': 'text/javascript', 'theme.css': 'text/css' }[name]
    if (!r.request().url().startsWith(ORIGIN) || !type) return r.abort()
    r.fulfill({ status: 200, contentType: type + '; charset=utf-8', body: fs.readFileSync(path.join(src, name)) })
  })
  if (readDialogue) await context.exposeFunction('readDialogueView', readDialogue)
  if (pages) await context.exposeFunction('pagesHost', pages)
  if (layouts) await context.exposeFunction('layoutsHost', layouts)
  if (naming) await context.exposeFunction('namingHost', naming)
  if (feedback) await context.exposeFunction('feedbackHost', feedback)
  // What is in First mate's box, kept where every window can read it.
  await context.exposeFunction('actedHost', all => all.map(require('./acted.cjs'))); if (unsent) await context.exposeFunction('unsentHost', (what, now) => what === 'read' ? { pictures: [], ...unsent.now } : (unsent.now = now, true))
  if (sendDraft) await context.exposeFunction('sendDialogueDraft', sendDraft)
  await context.addInitScript(({ journal, refuse, view, theme, preload, dialogue, statusOnly, records, pages, layouts, feedback, sections, blocks, side, away, kept, own, unread, late, ship, listed }) => {
    // The real preload stands between the page and the fake host, so a press here
    // passes the same one-use permit the app's does.
    const permitted = host => {
      let api
      new Function('require', 'process', preload)(() => ({
        contextBridge: { exposeInMainWorld: (name, value) => { if (name === 'offlineVoyage') api = value } },
        ipcRenderer: { invoke: (channel, r, ...more) => channel === 'crew-read' ? window.readDialogueView() : channel === 'journal-recheck' ? Promise.resolve(window.repeatTicket = r) : channel === 'journal-choose' ? p.choose(r) : channel === 'journal-stay' ? p.stay() : channel === 'sitting-act' ? p.answer(r) : channel === 'own-act' ? p.act(r) : channel === 'attention-read' ? Promise.resolve(structuredClone(p.list)) : /^attention-/.test(channel) ? Promise.resolve(true) : channel === 'crew-act' ? host.act(r) : pages && /^pages?-/.test(channel) ? window.pagesHost(channel.replace(/^pages?-/, ''), r, ...more) : Promise.reject(Error(channel)), on: (name, fn) => { (window.__heard[name] ??= []).push(fn) }, removeListener() {}, send() {} },
      }), { argv: ['--operator-view', '--journal-view', '--own-sessions', ...(listed ? ['--attention'] : []), ...(pages ? ['--pages'] : [])] })
      if (listed) { p.list = listed; window.offlineVoyage.attention = api.attention }
      if (pages) window.offlineVoyage.pages = api.pages
      Object.assign(window.offlineVoyage, { recheck: api.recheck, choose: api.choose, answer: api.answer, stay: api.stay })
      p.guard = own => { p.act = own.act; own.act = api.crew.own.act; own.hold = api.crew.own.hold }
      return { ...host, act: api.crew.act, hold: api.crew.hold, release: api.crew.release, ...(window.readDialogueView ? { read: api.crew.read } : {}) }
    }
    window.__heard = {}
    const listeners = {}, sub = k => fn => { (listeners[k] ??= []).push(fn); return () => {} }
    const blank = { text: '', start: 0, end: 0 }
    let profile = { schema: 1, revision: 0, application: { theme }, device: {} }
    let draft = { schema: 1, revision: 0, place: 'home', home: { text: 'An example private note.', start: 0, end: 0 }, conversations: blank }
    const p = window.__press = { journal, chosen: [], sent: [], errors: [], crew: view, acts: [], tell: name => listeners[name]?.forEach(f => f()), menu: id => { window.__heard.menu?.forEach(f => f(null, id)); listeners.menu?.forEach(f => f(id)) }, setArt: on => { profile = { ...profile, revision: profile.revision + 1, application: { theme, art: on } }; listeners.changed?.forEach(f => f(structuredClone(profile))) }, setCrew: next => { p.crew = next; listeners.crew?.forEach(f => f()) }, change: next => { p.journal = next; listeners['voyage-changed']?.forEach(f => f()) } }
    window.addEventListener('error', e => p.errors.push(e.message))
    window.addEventListener('unhandledrejection', e => p.errors.push(String(e.reason)))
    window.development = {
      read: async () => ({ profile }), commit: async () => ({ profile: structuredClone(profile) }), subscribe: sub('changed'),
      sections: { read: async () => sections ?? '' },
      blocks: { unread: async () => !!unread && !p.kept, read: async () => p.kept ?? blocks ?? '', save: async text => { if (p.unkept) return false; p.kept = text; return true }, changed: sub('blocks-changed') },
      sidebar: { unread: async () => !!unread && !p.side, read: async () => { if (late) await new Promise(f => { p.arrive = f }); return p.side ?? side ?? '' }, save: async text => { if (p.unkept) return false; p.side = text; return true }, changed: sub('sidebar-changed') },
      beside: { read: async () => p.beside, save: async width => { p.beside = width; return true }, changed: sub('beside-changed') },
      away: { read: async () => p.away ?? away ?? '', save: async text => { if (p.unkept) return false; p.away = text; return true }, changed: sub('away-changed') },
      draft: async () => ({ profile: draft }), displayed: async () => {}, save: async () => ({ profile: draft }),
      follow: sub('saved'), menu: sub('menu'),
      history: async () => ({ history: '', ship: { id: ship, name: 'Example Ship', destinations: ['home', 'conversations'], history: '' } }),
      readTurn: async () => undefined, submit: async () => false, interrupt: async () => {}, observe: sub('turn-changed'), ready: () => {},
    }
    // Reports, notes and Below Deck, as the preload names them.
    // Notes and reports pass the preload's own check of a press.
    if (feedback) new Function('require', 'process', preload)(() => ({
      contextBridge: { exposeInMainWorld: (name, value) => { if (name === 'development') window.development.reports = { ...value.reports, changed: sub('reports-changed') } } },
      ipcRenderer: { invoke: (channel, ...args) => window.feedbackHost(channel.replace('report-', ''), ...args), on() {}, removeListener() {}, send() {} },
    }), { argv: ['--reports'] })
    if (feedback) window.development.deck = new Proxy({}, { get: (_, name) => (...args) => window.feedbackHost('deck-' + name, ...args) })
    // What the preload lets through reaches these, which stand in for journal.cjs.
    p.stay = async () => true
    p.answer = async r => { p.sent.push(r); return true }
    p.choose = async slug => { p.chosen.push(slug); if (refuse) return false
      const x = p.journal.voyages.find(x => x.slug === slug)
      p.journal = { ...p.journal, voyage: { slug, title: x.title, status: x.status, recorded: x.recorded } }; return true }
    window.offlineVoyage = { buildPlan: true, operator: true, journal: true,
      observe: async () => ({ journal: p.journal }), changed: sub('voyage-changed'), dismissed: sub('dismissed'),
      ...(view ? { crew: { read: async () => { if (p.failRead) throw Error('crew read failed'); return structuredClone(p.crew) }, act: async r => { p.acts.push(r); if (dialogue) return window.sendDialogueDraft(r); if (p.changedRecipient) return {refused:'recipient_changed'}; if (p.refused) return {refused:p.refused}; if (p.defer) await new Promise(resolve => { window.finishSend = resolve }); return { ok: true } }, quit: async () => {}, changed: sub('crew') } } : {}) }
    // First mate as the owner's own session, which keeps what it was asked to do.
    if (own) { p.own = []
      window.offlineVoyage.crew.own = { files: async () => [], changed: sub('own'), draft: { read: async () => ({ text: '', pictures: [] }), keep: async () => true, picture: async () => false }, act: async r => { if (r.action !== 'open') p.own.push(r); await p.wait; return { ok: true } },
        page: async (name, since) => ({ rev: 1, name, title: 'First mate', state: 'idle', since: '', stopping: false, sample: false, copy: false, session: true, folder: '/work', project: '/work', name_of_project: 'work', modes: ['default'], mode: 'default', model: '', models: [], commands: [], order: [], items: [] }) } }
    if (records) { p.records = records; window.offlineVoyage.records = async () => { p.reads = (p.reads || 0) + 1; if (p.hold) await p.hold; return structuredClone(p.records) } }
    if (window.namingHost) window.offlineVoyage.naming = page => window.namingHost(page)
    if (statusOnly) window.offlineVoyage.roster = async () => { p.checks=(p.checks||0)+1; return null }
    const passed = permitted(window.offlineVoyage.crew ?? {})
    if (view) window.offlineVoyage.crew = passed
    if (layouts) window.offlineVoyage.layouts = { list: voyage => window.layoutsHost('list', voyage), set: change => window.layoutsHost('set', change) }
    // First mate's own session, idle, with one reply already in it, or the lines given.
    if (own) {
      p.own = []
      const now = new Date().toISOString(), items = (Array.isArray(own) ? own : [{ kind: 'role', text: 'Ready when you are.' }]).map((x, n) => ({ id: 'i' + (n + 1), at: now, rev: 1, ...x }))
      window.offlineVoyage.crew.own = { draft: { read: async () => window.unsentHost?.('read') ?? { text: '', pictures: [] }, keep: async (_, draft) => { p.drafted = draft; return window.unsentHost?.('keep', draft) ?? true }, picture: async () => false }, changed: sub('own'), files: async () => [], act: async r => { if (r.action !== 'open') p.own.push(r); await p.wait; return { ok: true } },
        page: async () => { const now = structuredClone(p.mate); return { ...now, ...(p.commands ? { commands: p.commands } : {}), items: await window.actedHost(now.items) } } }
      p.mate = { rev: 1, name: 'first-mate', title: 'First mate', state: 'idle', since: now, stopping: false, sample: false, project: own.project === null ? null : '/example/harbor', name_of_project: 'harbor', folder: '/example/harbor', works: '/example/harbor',
          copy: true, session: true, mode: 'default', modes: ['default'], model: 'default', models: [{ value: 'default', name: 'Example' }], commands: [], order: items.map(x => x.id), items }
      p.guard(window.offlineVoyage.crew.own)
      // What was said, from now on.
      p.say = said => { Object.assign(p.mate, { rev: p.mate.rev + 1, order: said.map(x => x.id), items: said }); p.tell('own') }
    }
  }, { journal, refuse, view, theme, preload, dialogue: !!sendDraft, statusOnly, records, pages: !!pages, layouts: !!layouts, feedback: !!feedback, sections, blocks, side, away, kept, own, unread, late, ship, listed })
  if (updates) await context.addInitScript(updater, updates); await prepare?.(context)
  const page = await context.newPage()
  require('./patient.cjs')(page)
  page.setDefaultTimeout(4000)
  // 200 Voyages took 3.4 s to open on a busy Mac. How long opening takes isn't what these checks say.
  await page.goto(ORIGIN + 'index.html', { timeout: 20000 })
  await page.evaluate(t => { document.documentElement.dataset.theme = t }, theme)
  await page.waitForFunction(() => document.querySelector('[data-home-brief]')?.childElementCount || document.querySelector('[data-home-pages]:not([hidden])'))
  return { page, context }
}
const shoot = async (page, name) => { if (shots) await page.screenshot({ path: path.join(shots, name + '.png') }) }
const focus = page => page.evaluate(() => document.activeElement?.id || document.activeElement?.dataset?.slug || document.activeElement?.tagName)
const until = (page, id) => page.waitForFunction(id => document.activeElement?.id === id, id)
const texts = (page, sel) => page.locator(sel + ' >> visible=true').evaluateAll(a => a.map(x => x.innerText.replace(/\s+/g, ' ').trim()))
const change = (page, next) => page.evaluate(n => window.__press.change(n), next)
const pressed = page => page.evaluate(() => window.__press)
const dismiss = async (page, key) => { const more = page.locator('#talk-more-' + key), now = await more.getAttribute('data-talk') === 'dismiss'; await more.click(); if (!now) await page.locator('[data-module-menu]').getByRole('menuitem', { name: 'Dismiss' }).click() }
const mission = id => `#rail-mission-${id} > [data-row]`
const atHome = page => page.waitForSelector('[data-home-brief] >> visible=true')
const goHome = async page => {
  const home = page.locator('[data-place=home] >> visible=true')
  if (!await home.count()) await page.locator('[data-rail-toggle]').click() // folded away on a phone
  await home.click(); await atHome(page)
}
const folded = (page, id) => page.locator('#rail-mission-' + id).getAttribute('aria-expanded')
// Needs you with its actions or a panel open: nothing wider than the window, and below 768 every
// action, Close and choice at least the 44 point target.
const fitsTalk = async (page, name) => {
  const seen = await page.evaluate(() => ({ over: document.documentElement.scrollWidth - innerWidth,
    wide: [...document.querySelectorAll('[data-needs] *')].filter(x => x.getClientRects().length && x.getBoundingClientRect().right > innerWidth + 1).map(x => x.id || x.tagName),
    small: innerWidth >= 768 ? [] : [...document.querySelectorAll('[data-talk-actions] button')]
      .filter(x => x.getClientRects().length && x.getBoundingClientRect().height < 44).map(x => x.id || x.dataset.talk) }))
  check(`${name}: fits, with full-size targets`, seen.over <= 0 && !seen.wide.length && !seen.small.length, seen)
}

// Most of what follows is about one block of the overview, so it is pressed on a page that has them all, as he could arrange
// it. The usual overview, and where the rest is read, are in tabs-press.cjs.
const full = async what => what === 'list' ? { state: 'ok', layouts: [{ number: 1, layout: { v: 1, blocks: [['needs-you', 0, 0, 7, 0], ['plan', 0, 1, 7, 0], ['decided', 0, 2, 7, 0], ['conversation', 1, 0, 105, 440], ['crew', 1, 1, 105, 0], ['pages', 1, 2, 105, 0]].map(([kind, column, order, width, height], i) => ({ id: ['decided', 'pages'].includes(kind) ? kind : 'f' + i, kind, shows: {}, column, order, width, height })) } }] } : { state: 'unavailable' }
// Looks at every turn of the page, from now on, whether the keyboard, the words and the caret are where they are now. Drawn
// again, a field is another element: `drawn` waits for that, as the one there before has nothing to say any more,
// and then for six more looks, as a quick redraw can be over before the second one.
const stays = async page => {
  const was = await page.evaluateHandle(() => document.activeElement)
  await page.evaluate(() => {
    const now = () => { const a = document.activeElement; return [a.id, a.value, a.selectionStart, a.selectionEnd].join('|') }, w = window.__stays = { was: now(), strayed: [], turns: 0, on: true }, { port1, port2 } = new MessageChannel()
    port1.onmessage = () => { if (!w.on) return; w.turns++; if (now() !== w.was) w.strayed.push(now()); port2.postMessage(0) }; port2.postMessage(0)
  })
  return { drawn: async () => { await page.waitForFunction(el => !el.isConnected, was); const from = await page.evaluate(() => window.__stays.turns); await page.waitForFunction(n => window.__stays.turns > n + 5, from) }, end: () => page.evaluate(() => { const w = window.__stays; w.on = false; return { ok: w.turns > 5 && !w.strayed.length, was: w.was, turns: w.turns, strayed: w.strayed.slice(0, 3) } }) }
}
// Typing in the step while the selection changes: the field keeps focus, its words and its caret.
async function typesOn(page, { at, review, refresh, readThenInspect }) {
  await readThenInspect()
  await page.locator('[data-view=step] [data-return-open]').first().click()
  const reason = page.locator('[data-view=step] textarea[data-draft]').first()
  await reason.click(); await page.keyboard.type('Still reading'); await reason.evaluate(f => f.setSelectionRange(5,5))
  const typing = await stays(page)
  await refresh({ crewReview: { ...review, selection: 'replacement' } }, () => document.querySelector('[data-view=step]'))
  await typing.drawn(); const there = await typing.end()
  check(`and never leaves it, or the caret, on the way ${at}`, there.ok, there)
  check(`a discard in the step leaves the field being typed in focused ${at}`, await reason.evaluate(f => document.activeElement === f && f.value === 'Still reading' && f.selectionStart === 5 && f.selectionEnd === 5), await focus(page))
  await refresh({}, () => document.querySelector('[data-view=step]'))
}
module.exports = { open, showing, crew, v, crewRole, mission, until, pw, EXE, stays }
if (require.main === module) (async () => {
  const openFull = (browser, o) => open(browser, { layouts: full, ...o })
  const browser = await pw.chromium.launch({ executablePath: EXE, headless: true, args: ['--disable-background-networking'] })
  try {
    for (const width of [360,390,1440]) part('Question width '+width,async()=>{
      const decision={...ask,question:'What should happen if the same question was answered on two devices?',options:['Keep the latest answer','Ask me to choose'],recommendation:'Ask me to choose'}
      const journal=showing([v('review','Resume a quiz','mission:learning',{started:true})],'review',{decisions:[decision],steps:[]})
      const {page,context}=await openFull(browser,{width,height:844,journal,theme:'midnight'})
      await page.locator('#home-open-ve_7').click()
      const card=page.locator('[data-sitting-card]')
      await card.waitFor()
      const field=card.locator('textarea')
      const wide=await card.evaluate(el=>[el.clientWidth,el.closest('[data-journal]').clientWidth])
      check('a question uses the pane width, up to the page’s own, at '+width,wide[0]>=wide[1]-34 && wide[0]<=920,wide)
      if(width<480){
        check('the recommendation fits '+width,await card.locator('[data-recommended]').evaluate(el=>el.getBoundingClientRect().height<32))
        await field.fill('Keep both versions for review')
        await page.setViewportSize({width,height:410})
        await page.waitForFunction(()=>document.querySelector('[data-sitting-action=answer]').getBoundingClientRect().bottom<=innerHeight)
        check('keyboard leaves draft and answer action visible '+width,await field.evaluate(el=>el.getBoundingClientRect().top>0 && document.activeElement===el && el.value==='Keep both versions for review'))
        await page.setViewportSize({width,height:844})
        await change(page,{...journal,revision:2,decisions:[decision,{...ask,entry:'ve_8',seq:8}]})
        await page.locator('[data-decision=ve_8]').waitFor()
        check('another question joins it, and its draft stays at '+width,await card.count()===2 && (await page.locator('[data-decision=ve_7] textarea').inputValue())==='Keep both versions for review')
      }
      await context.close()
    })
    part('Rail', async () => {
      const { page, context } = await openFull(browser)
      const rows = await page.locator('nav [data-rail-mission], nav [role=treeitem][data-slug], #rail-voyages, #rail-other').evaluateAll(a => a.map(b => b.dataset.railMission ? 'mission:' + b.dataset.railMission : b.dataset.slug ?? b.id))
      check('the rail lists Missions with their Voyages, then the Ship\'s, then the rest', rows.join() === 'mission:example-alpha,alpha-two,mission:example-beta,beta-one,rail-voyages,ship-one,ship-two,rail-other,odd,bare', rows)
      const all = await page.evaluate(() => [...document.querySelectorAll('nav [role=tree] li')].map(x => x.dataset.slug).filter(Boolean))
      check('no Voyage is listed twice', new Set(all).size === all.length && !all.includes('alpha-one'), all)
      check('the shown Voyage sits open in its own Mission; the other Mission is folded', (await page.locator('#rail-mission-example-alpha [data-journey-row]').isVisible()) && (await folded(page, 'example-beta')) === 'false' && !(await page.locator('#rail-voyage-beta-one').isVisible()))
      await page.locator('#rail-mission-example-beta [data-rail-fold]').click()
      check('the chevron unfolds a Mission in place', (await page.locator('#rail-voyage-beta-one').isVisible()) && await page.locator('[data-home-brief]').isVisible())
      await change(page, { ...rich, read: '2026-12-16T21:31:00Z' }); await page.waitForTimeout(150)
      check('a refresh leaves an unfolded Mission unfolded', (await folded(page, 'example-beta')) === 'true')
      await page.locator('#rail-mission-example-beta [data-rail-fold]').click()
      check('the chevron folds it again', !(await page.locator('#rail-voyage-beta-one').isVisible()))
      check('a hostile title is text', (await page.locator('nav img[src=x], main img[src=x]').count()) === 0 && !(await page.evaluate(() => window.__hit)))
      check('the tree has one tab stop', (await page.locator('nav [role=tree] [role=treeitem][tabindex="0"]').count()) === 1)
      await page.locator('#rail-voyage-odd').click()
      await page.waitForSelector('[data-journal=ready] >> visible=true')
      check('leaving a Voyage keeps a qualified reminder of its request', (await page.locator('#rail-voyage-alpha-one [data-rail-work]').innerText()).includes('when last viewed'))
      check('a Voyage with an unreadable scope opens, with no way to a Mission', (await pressed(page)).chosen.join() === 'odd' && (await page.locator('#voyage-mission').count()) === 0, (await pressed(page)).chosen)
      await context.close()
    })
    part('Rail across Missions', async () => {
      const { page, context } = await openFull(browser)
      await page.locator('#rail-mission-example-beta [data-rail-fold]').click()
      check('Voyage rows use the native button required by the desktop preload', await page.locator('button[data-voyage-row]#rail-voyage-beta-one').count() === 1)
      await page.locator('#rail-voyage-beta-one').focus()
      await page.keyboard.press('Enter'); await until(page, 'journal-title')
      check('a Voyage in the rail is chosen once, and opens under its Mission', (await pressed(page)).chosen.join() === 'beta-one' && await page.locator('#rail-mission-example-beta [data-journey-row]').isVisible() && await page.locator('[data-voyage-views] [data-view=overview][aria-current=page]').isVisible(), (await pressed(page)).chosen)
      check('one row is marked current', (await page.locator('nav [aria-current]').count()) === 1)
      check('the Voyage left behind keeps its row in its Mission', (await page.locator('#rail-mission-example-alpha #rail-voyage-alpha-one').count()) === 1)
      await context.close()
    })
    part('Briefing', async () => {
      const { page, context } = await openFull(browser, { journal: rich })
      const text = (await page.locator('.home-brief').innerText()).replace(/\s+/g, ' ')
      check('Home names the Ship and says what is recorded', ['Example Ship', 'Needs you 2', 'Keep the example?', 'First mate', 'First example Voyage', 'Second example Voyage'].every(x => text.includes(x)), text)
      check('the briefing says the active step once and places its holder on it', text.split('Second example step').length === 2 && !text.includes(goal) && /Example role · .*Second example step/.test(await page.locator('#home-continue [data-home-report]').innerText()))
      const railSays = await page.locator('[data-journey-row] [data-rail-work]').innerText()
      check('the rail says what waits for him', railSays === 'Waiting on you', railSays)
      check('Home leaves the completed Voyage in the archive only', (await page.locator('.home-brief [data-slug=ship-two]').count()) === 0 && (await page.locator('[data-past-library] [data-slug=ship-two]').count()) === 1 && (await page.locator('.home-columns').count()) === 0)
      check('one primary action in the briefing', (await page.locator('[data-home-brief] .primary').count()) === 1)
      await page.locator('#home-open-ve_7').click()
      await page.waitForSelector('[data-view=questions] [data-answer] >> visible=true'); check('a decision opens in Questions', true)
      await goHome(page); await page.locator('.home-brief [data-open-handback]').click()
      await page.waitForSelector('[data-view=step] >> visible=true'); check('a handback opens its step', true)
      await goHome(page); await page.locator('#home-continue').click(); await until(page, 'journal-title')
      check('the shown Voyage opens to the work without choosing it again', (await pressed(page)).chosen.length === 0)
      await goHome(page); await page.locator('#home-mission-example-alpha').click(); await until(page, 'mission-title')
      check('the briefing names the Mission and opens it', true)
      await context.close()
    })
    part('Past Voyages in navigation', async () => {
      const list = [...mixed, v('retired', hostile, 'mission:old', { status: 'archived' })]
      const { page, context } = await openFull(browser, { width: 390, height: 840, theme: 'midnight', journal: showing(list, 'alpha-one') })
      const past = page.locator('[data-past-library]')
      check('archive stays off Home', !await past.isVisible())
      await page.locator('[data-rail-toggle]').click()
      await page.locator('[data-ship-tools] button').filter({hasText:'Past Voyages'}).click()
      check('archive opens from navigation', await past.locator('h2').isVisible() && !(await past.locator('summary').count()))
      const rows = past.locator('button')
      await rows.first().waitFor()
      check('past includes completed and archived, omits held and active', (await rows.count()) === 2 && (await rows.last().innerText()).includes('Archived'))
      check('historical titles are plain text', (await past.locator('img').count()) === 0)
      const search = past.locator('input')
      await search.fill('old')
      check('past filters by Mission', await rows.count() === 1 && (await rows.first().getAttribute('data-slug')) === 'retired')
      await search.fill('another')
      await change(page, showing(list, 'alpha-one', { lost: true }))
      await rows.first().waitFor({ state: 'detached' })
      check('connection loss removes stale choices', (await past.innerText()).includes('Reconnect'))
      await change(page, showing(list, 'alpha-one'))
      await rows.first().waitFor()
      check('search survives reconnect', await search.inputValue() === 'another' && await rows.count() === 1)
      await rows.first().focus()
      check('past title has the main text column on a phone', await rows.first().evaluate(button =>
        button.querySelector('strong').getBoundingClientRect().width > button.clientWidth / 2))
      await shoot(page, 'past-home')
      await page.keyboard.press('Enter')
      await until(page, 'journal-title')
      check('opening the closed Voyage selects it once without sending', (await pressed(page)).chosen.join() === 'ship-two' && !(await pressed(page)).sent.length)
      await context.close()
    })
    part('First mate on Home', async () => {
      const { page, context } = await openFull(browser, { journal: rich })
      const field = page.locator('[data-home-ask] textarea'), fields = () => page.locator('textarea[data-crew-composer=first-mate]').count()
      const states = await texts(page, '.home-brief [data-home-role]')
      check('Home shows First mate, and the sidebar the whole crew', JSON.stringify(states) === JSON.stringify(['First mate Available']) && await page.locator('nav [data-crew-rail]').count() === 3, states)
      const over='🛳'.repeat(16384)+'x'
      await field.fill(over)
      await field.press('Enter')
      check('Home keeps a message over the crew limit without dispatch',await field.inputValue()===over &&
        await page.locator('[data-home-ask] [data-crew-action=send]').isDisabled() && !(await pressed(page)).acts.length)
      await page.locator('#home-crew-first-mate').click()
      const full=page.locator('[data-crew-page=first-mate] textarea')
      await full.waitFor()
      await full.press('Enter')
      check('conversation restores the full draft and explains the limit',await full.inputValue()===over &&
        (await page.locator('[data-crew-page=first-mate] [data-crew-said]').innerText()).includes('32,768') && !(await pressed(page)).acts.length)
      await full.fill(over.slice(0,-1))
      check('correcting the draft enables Send at the exact boundary',await page.locator('[data-crew-page=first-mate] [data-crew-action=send]').isEnabled() && !await full.getAttribute('aria-invalid'))
      await goHome(page)
      await field.fill('Half a message')
      await page.evaluate(() => { const p = window.__press; p.setCrew({ ...p.crew, roles: p.crew.roles.map(r => r.name === 'architecture' ? { ...r, status: 'idle', busy: false } : r) }) })
      await page.waitForFunction(() => ![...document.querySelectorAll('nav [data-crew-rail]')].some(x => x.innerText.includes('Working')))
      check('a crew change keeps the words and focus', (await field.inputValue()) === 'Half a message' && (await focus(page)) === 'crew-say-first-mate', await focus(page))
      await page.locator('#home-crew-first-mate').click()
      await page.waitForSelector('[data-crew-page=first-mate] >> visible=true')
      check('the conversation has the only composer, with the same words', (await fields()) === 1 && (await page.locator('textarea[data-crew-composer=first-mate]').inputValue()) === 'Half a message', await fields())
      await goHome(page)
      check('back on Home there is again one composer, with the words', (await fields()) === 1 && (await field.inputValue()) === 'Half a message', await fields())
      await field.focus(); await page.keyboard.press('Shift+Enter')
      check('Shift-Return sends nothing', (await pressed(page)).acts.length === 0)
      await page.keyboard.press('Enter'); await page.waitForFunction(() => window.__press.acts.length === 1)
      const acts = (await pressed(page)).acts
      check('Return sends to First mate once', acts.length === 1 && acts[0].action === 'send' && acts[0].role === 'first-mate', acts)
      // Sending from Home opens the conversation, with the keyboard still in its box.
      const talking = async () => { await page.waitForFunction(() => document.activeElement === document.querySelector('[data-crew-page=first-mate] textarea') && document.activeElement.value === ''); await goHome(page) }
      await talking(); check('sending opens the conversation, ready for the next words', true)
      await field.fill('Again'); await page.locator('[data-home-ask] [data-crew-action=send]').click()
      await page.waitForFunction(() => window.__press.acts.length === 2); check('the button sends too', true)
      const button = page.locator('[data-home-ask] [data-crew-action=send]')
      await talking()
      await page.evaluate(() => { const p = window.__press; p.setCrew({ ...p.crew, roles: p.crew.roles.map(r => r.name === 'first-mate' ? { ...r, local: true, generation: 1 } : r) }) })
      await page.waitForFunction(() => document.querySelector('[data-home-ask] textarea').placeholder.includes('local session'))
      check('Home’s field, label and target name the local session together', JSON.stringify(await field.evaluate(el => [el.labels[0].textContent, el.dataset.crewTarget])) === JSON.stringify(['Message local session', 'local:1']))
      await field.fill('For this session')
      const sentTo = async () => (await pressed(page)).acts
      // The field says one recipient and the page asks for the other: neither way out sends.
      for (const [way, go] of [['Return', () => field.press('Enter')], ['Send', () => button.click()]]) {
        await field.evaluate(el => {
          el.dataset.crewTarget = el.dataset.crewTarget === 'role' ? 'local:1' : 'role'
          el.form.querySelector('[data-crew-said]').textContent = ''
        })
        await go()
        await page.waitForFunction(() => document.querySelector('[data-crew-page=first-mate] [data-crew-said]')?.textContent === 'Not sent. Try again.')
        await goHome(page)
        check(`${way} is refused when the field shows another recipient`, (await sentTo()).length === 2 && (await field.inputValue()) === 'For this session', await sentTo())
      }
      await button.click()
      await page.waitForFunction(() => window.__press.acts.length === 3)
      check('Home sends to the local session it names', JSON.stringify((await sentTo())[2]) === JSON.stringify({ action: 'send', role: 'first-mate', text: 'For this session', local: true, generation: 1 }), await sentTo())
      // Another local session in its place is another recipient: one press says so.
      await talking()
      await field.fill('For the first one')
      await page.evaluate(() => { const p = window.__press; p.setCrew({ ...p.crew, roles: p.crew.roles.map(r => r.name === 'first-mate' ? { ...r, local: true, generation: 2 } : r) }) })
      await page.waitForFunction(() => document.querySelector('[data-home-ask] textarea').dataset.crewTarget === 'local:2')
      await button.click()
      const replaced = await page.locator('[data-home-ask] [data-crew-said]').innerText()
      check('Home keeps a draft from the session that replaced its own', (await sentTo()).length === 3 && (await field.inputValue()) === 'For the first one' && replaced.includes('earlier local session'), replaced)
      const off = { ...crew, roles: [crewRole('first-mate', 'First mate', 'stopped', { composer: 'stopped' })] }
      await page.evaluate(v => window.__press.setCrew(v), off)
      await page.waitForFunction(() => 'crewShut' in document.querySelector('[data-home-ask] textarea').dataset)
      check('with First mate stopped, nothing can be sent and the conversation is still a press away', (await page.locator('[data-home-ask] button').isDisabled()) && await page.locator('#home-crew-first-mate').isEnabled())
      await page.evaluate(() => window.__press.setCrew({ state: 'unreachable', roles: [] }))
      await page.waitForFunction(() => !document.querySelector('[data-home-ask] textarea'))
      check('an unreachable crew says so, with no composer', (await page.locator('[data-home-mate]').innerText()).includes('not reached'), await page.locator('[data-home-mate]').innerText())
      check('nothing failed', (await pressed(page)).errors.length === 0, (await pressed(page)).errors)
      await context.close()
    })
    // A Send press speaks only for the field in its own form. A same-role decoy elsewhere on the page
    // never lends its words or loses them; a form with no field, or two, sends nothing.
    for (const width of [390, 1440]) part('Send binds to its own form ' + width, async () => {
      const at_ = `at ${width}: `
      const { page, context } = await openFull(browser, { journal: rich, width, height: width < 500 ? 844 : 900 })
      const acts = async () => (await pressed(page)).acts
      const settle = () => page.waitForTimeout(150)
      // A form for First mate, with or without its own field, placed where the page says.
      const decoy = (where, field, text = '') => page.evaluate(([where, field, text]) => {
        const form = document.createElement('form')
        form.dataset.crewCompose = ''
        form.dataset.decoy = ''
        if (field) { const t = document.createElement('textarea'); t.id = 'decoy-say'; t.dataset.crewComposer = 'first-mate'; t.dataset.crewTarget = 'role'; t.value = text; form.append(t) }
        const b = document.createElement('button'); b.type = 'button'; b.dataset.crewAction = 'send'; b.dataset.crewRole = 'first-mate'; b.textContent = 'Send'
        form.append(b)
        const at = where === 'home' ? document.querySelector('[data-home-ask]') : document.querySelector('[data-crew-page=first-mate]').parentElement
        if (where === 'home') at.after(form); else if (where === 'page-first') at.prepend(form); else at.append(form)
      }, [where, field, text])
      const clear = () => page.evaluate(() => { for (const x of document.querySelectorAll('[data-decoy], [data-extra]')) x.remove() })
      const field = page.locator('[data-home-ask] textarea:not([data-extra])')

      // Home: a Send with no field of its own sends nothing, and Home's draft stays.
      await field.fill('Home draft')
      await decoy('home', false)
      await page.locator('[data-decoy] [data-crew-action=send]').click(); await settle()
      check(at_ + 'Home: a Send with no field of its own is refused', !(await acts()).length && (await field.inputValue()) === 'Home draft', await acts())
      await clear()
      // Home: two fields in one form is ambiguous.
      await page.evaluate(() => { const t = document.createElement('textarea'); t.dataset.crewComposer = 'first-mate'; t.dataset.extra = ''; t.value = 'Second field'
        document.querySelector('[data-home-ask] form[data-crew-compose]').append(t) })
      await page.locator('[data-home-ask] [data-crew-action=send]').click(); await settle()
      check(at_ + 'Home: a form with two fields is refused, both kept', !(await acts()).length && (await field.inputValue()) === 'Home draft' &&
        (await page.locator('[data-extra]').inputValue()) === 'Second field', await acts())
      await clear()
      // Home: a full same-role decoy beside it keeps its words while Home's own go.
      await decoy('home', true, 'Decoy words')
      await page.locator('[data-home-ask] [data-crew-action=send]').click()
      await page.waitForFunction(() => window.__press.acts.length === 1)
      check(at_ + 'Home: Send carries its own field\'s words, to First mate', JSON.stringify((await acts())[0]) === JSON.stringify({ action: 'send', role: 'first-mate', text: 'Home draft' }), await acts())
      await page.waitForFunction(() => document.querySelector('[data-crew-page=first-mate] textarea')?.value === ''); await goHome(page)
      check(at_ + 'Home: the decoy\'s unrelated draft is kept', (await page.locator('#decoy-say').inputValue()) === 'Decoy words')
      await page.locator('[data-decoy] [data-crew-action=send]').click(); await settle()
      check(at_ + 'Home: the decoy\'s own Send, outside Home\'s composer, sends nothing', (await acts()).length === 1 && (await page.locator('#decoy-say').inputValue()) === 'Decoy words', await acts())
      await clear()

      // The role page: the same checks against its composer.
      await page.locator('#home-crew-first-mate').click()
      const real = page.locator('[data-crew-page=first-mate] textarea[data-crew-composer=first-mate]:not([data-extra])')
      await real.waitFor()
      await real.fill('Page draft')
      await decoy('page', false)
      await page.locator('[data-decoy] [data-crew-action=send]').click(); await settle()
      check(at_ + 'role page: a Send with no field of its own is refused', (await acts()).length === 1 && (await real.inputValue()) === 'Page draft', await acts())
      await clear()
      await page.evaluate(() => { const t = document.createElement('textarea'); t.dataset.crewComposer = 'first-mate'; t.dataset.extra = ''; t.value = 'Second field'
        document.querySelector('[data-crew-page=first-mate] form[data-crew-compose]').append(t) })
      await page.locator('[data-crew-page=first-mate] form[data-crew-compose]:not([data-decoy]) [data-crew-action=send]').click(); await settle()
      check(at_ + 'role page: a form with two fields is refused, both kept', (await acts()).length === 1 && (await real.inputValue()) === 'Page draft' &&
        (await page.locator('[data-extra]').inputValue()) === 'Second field', await acts())
      await clear()
      // A same-role decoy ahead of the page's composer: its words never go out under the page's press.
      await decoy('page-first', true, 'Decoy words')
      await page.locator('[data-crew-page=first-mate] [data-crew-action=send]').click(); await settle()
      const after = await acts()
      check(at_ + 'role page: a decoy ahead never lends its words', after.length === 2 && after.every(a => a.text !== 'Decoy words') && after.slice(1).every(a => a.text === 'Page draft'), after)
      check(at_ + 'role page: the draft stays unless its own words went', after.length > 1 || (await real.inputValue()) === 'Page draft', await real.inputValue())
      await clear()
      check(at_ + 'no page errors', !(await pressed(page)).errors.length, (await pressed(page)).errors)
      await context.close()
    })
    part('Portraits or initials', async () => {
      const talk = { ...crew, roles: crew.roles.map(r => r.name === 'first-mate' || r.name === 'architecture' ? { ...r, thread: [{ kind: 'role', text: 'An example reply.', at }] } : r) }
      const led = { ...going, assignment: { ...going.assignment, holder: { role: 'first-mate', provider: 'anthropic' } } }
      const journal = showing(mixed, 'alpha-one', { handoff, steps: [step, led] }); journal.voyage.goal = goal
      for (const [width, theme] of [[1440, 'midnight'], [1440, 'fieldnotes'], [390, 'midnight']]) {
        const { page, context } = await openFull(browser, { width, height: 900, theme, journal, crew: talk })
        // Each place's visible marks: `art` for an image that loaded, the crew's own mark, or the letters of someone who chose initials.
        const marks = sel => page.locator(sel).evaluateAll(all => all.flatMap(x => [...x.querySelectorAll('img, [data-monogram]')]).filter(x => x.getClientRects().length)
          .map(x => x.tagName === 'IMG' ? x.naturalWidth && !x.alt ? 'art' : 'broken' : x.innerText.trim() || 'mark').join(' '))
        const set = async on => { await page.evaluate(v => window.__press.setArt(v), on); await page.waitForFunction(v => document.documentElement.dataset.art === v, on ? 'portraits' : 'initials') }
        const is = async (name, sel, want) => { const seen = await marks(sel); check(`${name}, ${width} ${theme}`, seen === want, seen) }
        const field = page.locator('[data-home-ask] textarea')
        await is('portraits by default: Home shows First mate once', '[data-home-hero]', 'art')
        await is('portraits: a step First mate holds', '[data-home-report]', 'art')
        if (width > 390) await is('portraits: the rail', 'nav [data-crew-rail]', 'art art art')
        await field.fill('Half a message')
        await set(false)
        check(`changing it keeps the words and focus, ${width} ${theme}`, (await field.inputValue()) === 'Half a message' && (await focus(page)) === 'crew-say-first-mate', await focus(page))
        await is('initials: Home', '[data-home-hero]', 'FM')
        await is('initials: a step First mate holds', '[data-home-report]', 'FM')
        if (width > 390) await is('initials: the rail', 'nav [data-crew-rail]', 'FM AR EB')
        await shoot(page, `art-initials-home-${width}-${theme}`)
        await page.locator('#home-crew-first-mate').click(); await page.waitForSelector('[data-crew-page=first-mate] >> visible=true')
        await is('initials: the conversation', '[data-crew-page=first-mate]', 'FM FM')
        await shoot(page, `art-initials-talk-${width}-${theme}`)
        if (width > 390) check(`the open role's monogram keeps its disc, ${width} ${theme}`, await page.evaluate(() => { const li = document.querySelector('nav [data-crew-rail][aria-current]'); return getComputedStyle(li).backgroundColor !== getComputedStyle(li.querySelector('.crew-face')).backgroundColor }))
        await set(true)
        await is('portraits: the conversation', '[data-crew-page=first-mate]', 'art art')
        await shoot(page, `art-portraits-talk-${width}-${theme}`)
        if (width < 1024) { await page.locator('[data-rail-toggle]').click(); await page.waitForTimeout(250); await shoot(page, `art-portraits-rail-${width}-${theme}`) }
        await goHome(page)
        const back = await page.evaluate(() => [document.querySelector('main').scrollTop, document.activeElement.matches('[data-home-heading]')])
        check(`Home from a conversation opens at its title, ${width} ${theme}`, back[0] === 0 && back[1], back)
        check(`the theme holds, ${width} ${theme}`, await page.evaluate(t => document.documentElement.dataset.theme === t, theme))
        await shoot(page, `art-portraits-home-${width}-${theme}`)
        if (width < 1024) await page.locator('[data-rail-toggle]').click()
        await page.locator('nav [data-crew-rail]').nth(1).click(); await page.waitForSelector('[data-crew-page=architecture] >> visible=true')
        await is('portraits: a role the pack has none for is drawn', '[data-crew-page=architecture]', 'art art')
        check(`nothing failed, ${width} ${theme}`, (await pressed(page)).errors.length === 0, (await pressed(page)).errors)
        await context.close()
      }
      // These two would look alike by their ids alone. The one registered second gives way, wherever it shows.
      const two = { ...crew, roles: [crewRole('example-role', 'Example role', 'idle', { seat: 1 }), crew.roles[0], crewRole('pilot-engineer', 'Pilot engineer', 'idle', { seat: 0 })] }
      const { page, context } = await openFull(browser, { journal: showing(mixed, 'alpha-one', { handoff, steps: [step, going] }), crew: two })
      const drawn = await page.evaluate(() => [...document.querySelectorAll('img[data-drawn]')].map(x => [x.dataset.drawn, x.src.length + x.src.slice(-900)]))
      const of = role => [...new Set(drawn.filter(([r]) => r === role).map(([, src]) => src))]
      check('a role looks the same in the rail and in a step, and no two roles share a look', drawn.filter(([r]) => r === 'example-role').length > 1 && of('example-role').length === 1 && of('pilot-engineer').length === 1 && of('example-role')[0] !== of('pilot-engineer')[0], drawn.map(([r]) => r))
      await context.close()
    })
    part('Requirement and evidence', async () => {
      const proof = { ...by, ranBy: 'example-role', candidate: 'a'.repeat(40), exit: 0, independent: false,
        command: 'node --test recovery.cjs', refs: [{ kind: 'file', id: 'run.log', hash: 'matches' }] }
      const journal = { ...rich, steps: [{ ...step, status: 'done', outcome: 'No repeat after a restart',
        assignment: { ...step.assignment, checks: [proof] } }, going] }
      const { page, context } = await openFull(browser, { journal })
      await page.locator(mission('example-alpha')).click()
      await until(page, 'mission-title')
      await page.locator('#group-voyage-alpha-one').click()
      await until(page, 'journal-title')
      await page.locator('[data-plan] [data-open-step=d2]').click()
      await until(page, 'step-title')
      const text = await page.locator('[data-view=step][data-journal]').innerText()
      check('a self-check cannot close the required outcome', ['No repeat after a restart', 'waiting for you', 'No separate check is recorded.'].every(x => text.includes(x)) && !text.includes('Verified by'), text)
      await change(page, { ...journal, revision: 3 })
      await page.waitForSelector('[data-checks] [data-hash=matches]')
      check('the recorded check stays readable, without submitting an answer', (await page.locator('[data-checks]').innerText()).includes('run.log') && !(await pressed(page)).sent.length)
      // The plan then changes what the step must deliver, and retires another.
      const pass = { ...proof, ranBy: 'reviewer', by: 'reviewer', independent: true }
      const changed = { ...step.assignment, changed: true, checks: [pass] }
      const retired = { ...going.assignment, entry: 've_9', checks: [pass] }
      await change(page, { ...journal, revision: 4, steps: [{ ...journal.steps[0], outcome: 'No repeat after a crash', assignment: changed }],
        earlier: [{ title: 'Retired example step', retired: true, assignment: retired }] })
      const now = await page.locator('[data-view=step][data-journal]').innerText()
      check('a check from before the outcome changed cannot close the new one', now.includes('This step changed after the work was assigned.') && !now.includes('Verified by'), now)
      await page.locator('[data-voyage-views] [data-view=results]').click()
      await page.waitForSelector('[data-review=ve_9]')
      for (const theme of ['midnight', 'fieldnotes']) {
        await page.evaluate(t => { document.documentElement.dataset.theme = t }, theme)
        await shoot(page, `results-earlier-${theme}`)
      }
      const old = page.locator('[data-review=ve_9]')
      check('a retired step keeps its evidence in Results and opens nothing', (await old.innerText()).includes('Not in the current plan') && await old.locator('[data-open-step]').count() === 0)
      // Evidence the record can't tie to the step now, and a pass outweighed by other work's failure.
      for (const [name, extra, line] of [['unknown', { unknown: true }, 'Its evidence may be out of date'],
        ['other-failure', { failed: { level: 'recorded', by: 'reviewer', agent: true, at: proof.at, ranBy: 'reviewer', other: true } }, 'Another assignment failed verification']]) {
        await page.locator('[data-voyage-views] [data-view=overview]').click()
        await change(page, { ...journal, revision: 5, steps: [{ ...journal.steps[0], assignment: { ...step.assignment, ...extra, checks: [pass] } }] })
        await page.locator('[data-plan] [data-open-step=d2]').click()
        await until(page, 'step-title')
        const shown = await page.locator('[data-view=step][data-journal]').innerText()
        check(`${name}: the step says so, keeps its checks and claims no verification`, shown.includes(line) && shown.includes('recovery.cjs') && !shown.includes('Verified by'), shown)
        for (const theme of ['midnight', 'fieldnotes']) {
          await page.evaluate(t => { document.documentElement.dataset.theme = t }, theme)
          await shoot(page, `step-${name}-${theme}`)
        }
      }
      // The step is assigned again while the first assignment's handback, checked, still waits.
      const again = { ...going.assignment, entry: 've_10', step: 'd2', holder: { role: 'second-role', provider: 'claude' } }
      await change(page, { ...journal, revision: 6, steps: [{ ...journal.steps[0], assignment: again }],
        earlier: [{ title: 'Example step', step: 'd2', retired: false, assignment: { ...step.assignment, checks: [pass], replaced: { at: step.assignment.at } } }] })
      const past = page.locator('#evidence-ve_3')
      check('an earlier handback waits on nobody', await page.locator('[data-open-handback=ve_3]').count() === 0)
      await past.locator('summary').first().click()
      await past.getByText('Verified by').click()
      const older = await past.innerText(), whole = await page.locator('[data-view=step][data-journal]').innerText()
      check('it opens on its own check', older.includes('Verified by Reviewer') && !older.includes('Second role'))
      check('the newer assignment leads the step, unverified', whole.includes('Second role') && !whole.replace(older, '').includes('Verified by'), whole)
      for (const width of [1280, 390]) for (const theme of ['midnight', 'fieldnotes']) {
        await page.setViewportSize({ width, height: 900 })
        await page.evaluate(t => { document.documentElement.dataset.theme = t }, theme)
        await shoot(page, `step-prior-${width}-${theme}`)
      }
      await page.setViewportSize({ width: 1280, height: 900 })
      check('it says what came after it, with nothing to press', whole.includes('The step was given out again after this') && await page.locator('[data-view=step] :is([data-sitting-action], [data-return-open])').count() === 0, whole)
      await context.close()
    })
    for (const width of [360, 1440]) part('Local review ' + width, async () => {
      const task = { ...going, title: 'Raise the daily limit from 8 to 10 questions', assignment: { ...going.assignment, holder: { role: 'engineer' } } }
      const localChange = { voyage: 'daily-quiz', revision: 1, step: task.id, entry: task.assignment.entry,
        ticket:'fixture',runs:['passed'],relative: 'quiz.cjs', oldText: 'module.exports = {\n  dailyQuestions: 8\n}\n',
        newText: 'module.exports = {\n  dailyQuestions: 10\n}\n', copy: 'saved', check: 'passed' }
      const journal = showing([v('daily-quiz','Daily quiz','mission:learning',{started:true})], 'daily-quiz',
        {steps:[task],decisions:[],localChange})
      const mate = crewRole('first-mate','First mate','idle',{running:true,offline:true,conversation:1,
        assignment:{harness:'Claude Code',label:'Ship'},thread:[{kind:'role',text:'The copy passes syntax. We still need to try a quiz and count the questions.'}]})
      const {page,context} = await openFull(browser,{width,height:844,journal,theme:'midnight',crew:{state:'ready',roles:[mate]}})
      if (width < 1024) await page.locator('[data-rail-toggle]').click()
      await page.locator(mission('learning')).click()
      await page.locator('#group-voyage-daily-quiz').click()
      await until(page,'journal-title')
      check('Voyage reports syntax only '+width, await page.locator('[data-local-change]').innerText() === 'Private copy · Syntax passed · Behavior untested')
      await shoot(page,'local-overview-'+width)
      await page.locator('[data-current-work] [data-open-step]').click()
      await until(page,'step-title')
      const review = page.locator('[data-pilot-review]')
      await review.waitFor()
      check('private comparison fits '+width, await review.evaluate(el=>el.scrollWidth<=el.clientWidth && el.getBoundingClientRect().right<=innerWidth))
      check('comparison never offers a decision '+width, !(await review.locator('button,form,input,a').count()))
      await shoot(page,'local-step-'+width)
      await page.evaluate(()=>window.offlineVoyage.recheck('fixture'))
      check('no replay without a press '+width,await page.evaluate(()=>!window.repeatTicket))
      await page.locator('[data-recheck]').click()
      check('press sends only the ticket once '+width,await page.evaluate(async ()=>window.repeatTicket==='fixture' && !await window.offlineVoyage.recheck('fixture')))
      await change(page,{...journal,localChange:{...localChange,ticket:'next',runs:['passed','failed'],check:'failed',replay:'done'}})
      await page.locator('[data-inconsistent]').getByText('quiz.cjs · Passed in run 1, failed in run 2').waitFor()
      await page.locator('[data-repeat-syntax] summary').click()
      check('both results remain visible '+width,(await page.locator('[data-repeat-syntax] ol > li').allInnerTexts()).join() === 'Passed,Failed')
      await change(page,{...journal,localChange:{...localChange,copy:'proposed',check:'not-run'}})
      await page.getByText('Choose Crew → Review proposed change… to decide.').waitFor()
      check('proposal is separate from saving and checking '+width,
        (await review.innerText()).includes('Not made yet') && !(await review.innerText()).includes('Passed'))
      await change(page,journal)
      await review.getByText('Passed',{exact:true}).waitFor()
      await change(page,{...journal,revision:2})
      await review.waitFor({state:'detached'})
      check('revision hides private comparison '+width, !(await review.count()))
      await context.close()
    })
    // An expired local replay ran nothing. Its saved results stay as history with no rerun, and only the
    // two fixed offline samples name the Crew menu's Reopen that takes them back: one file or three.
    // Any other file set, and any stale read, names no action.
    for (const width of [390, 1440]) part('Expired replay recovery ' + width, async () => {
      const at_ = `at ${width}: `
      const before = 'module.exports = function visible(change, step) {\n  return change.step === step.id\n}\n'
      const after = "module.exports = function visible(change, step) {\n  if (!change || !step || !step.assignment) return false\n  if (step.status !== 'running') return false\n" +
        "  return change.step === step.id &&\n    change.revision === step.revision &&\n    change.voyage === step.voyage &&\n    change.entry === step.assignment.entry\n}\n"
      const file = (relative, oldText, newText, check = 'passed') => ({ relative, oldText, newText, copy: 'saved', check })
      const three = [file('policy.cjs', before, after),
        file('review-key.cjs', 'module.exports = change => change.step\n', 'module.exports = ({voyage, revision, step, entry}) =>\n  JSON.stringify([voyage, revision, step, entry])\n'),
        file('status.cjs', "module.exports = 'Ready'\n", "const visible = require('./policy.cjs')\nmodule.exports = (change, step) =>\n  visible(change, step) ? 'Review change' : 'Assignment changed'\n")]
      // The fixture is the shipped sample, where the desktop source is beside this tool.
      const shipped = path.join(__dirname, '..', '..', 'desktop', 'pilot-example.cjs')
      if (fs.existsSync(shipped)) check(at_ + 'the 3-file fixture is the shipped visibility sample', require(shipped).matches(three))
      const task = { ...going, id: 'r2', title: 'Review the sample visibility rule', assignment: { ...going.assignment, entry: 've_21', step: 'r2', holder: { role: 'engineer' } } }
      const where = { voyage: 'alpha-one', revision: 1, step: 'r2', entry: 've_21', replay: 'expired' }
      const single = { ...file('review-policy.cjs', before, after), ...where, runs: ['passed'] }
      const group = { ...three[0], files: three, ...where, runs: ['passed', 'passed'], fileRuns: [['passed', 'passed', 'passed'], ['passed', 'passed', 'passed']] }
      const {reopenSample} = require('../../desktop/pilot-menu.cjs')
      const marked = c => ({ ...c, reopenSample: c.copy === 'saved' ? reopenSample(c.files ?? c) : undefined })
      const plain = showing(mixed, 'alpha-one', { decisions: [], steps: [task] })
      const { page, context } = await openFull(browser, { width, height: width < 500 ? 844 : 900, theme: width < 500 ? 'midnight' : 'fieldnotes', journal: { ...plain, localChange: marked(single) } })
      if (width < 1024) await page.locator('[data-rail-toggle]').click()
      await page.locator('#rail-mission-example-alpha [data-journey-row]').click(); await until(page, 'journal-title')
      check(at_ + 'the Voyage keeps its short status line', (await texts(page, '[data-current-work] [data-local-change]')).join() === 'Private copy needs review')
      await page.locator('[data-current-work] [data-open-step=r2]').click(); await until(page, 'step-title')
      const line = async () => (await texts(page, '[data-repeat-syntax] > [role=status]')).join()
      const lost = 'Can’t confirm the saved inputs. Saved results stay as history.'
      let read = 0
      const show = async (localChange, said) => {
        await change(page, { ...plain, localChange: marked(localChange), read: '2026-12-16T21:3' + (++read % 10) + ':00Z' })
        await page.waitForFunction(said => [...document.querySelectorAll('[data-repeat-syntax] > [role=status]')].some(x => x.textContent === said), said)
      }
      const inert = async name => {
        const box = page.locator('[data-repeat-syntax]')
        const fit = await box.evaluate(el => el.scrollWidth <= el.clientWidth && el.getBoundingClientRect().right <= innerWidth)
        check(at_ + name + ' keeps its history, offers no rerun and fits', await box.locator('summary').count() === 1 && await box.locator('ol > li').count() > 0 &&
          await page.locator('[data-recheck], [data-pilot-review]').count() === 0 && !(await page.evaluate(() => window.repeatTicket)) && fit)
      }

      await show(single, lost + ' To check again, choose Crew → Reopen private copy…')
      check(at_ + 'the single-file sample names Reopen private copy', (await line()) === lost + ' To check again, choose Crew → Reopen private copy…', await line())
      await inert('the single-file sample')
      await shoot(page, `expired-single-${width}`)

      await show(group, lost + ' To check again, choose Crew → Reopen visibility sample (3 files)…')
      check(at_ + 'the 3-file sample names Reopen visibility sample (3 files)', (await line()) === lost + ' To check again, choose Crew → Reopen visibility sample (3 files)…', await line())
      await inert('the 3-file sample')
      await shoot(page, `expired-visibility-${width}`)

      // Anything that is not exactly a sample names no action.
      const swap = (i, f) => three.map((x, j) => j === i ? f(x) : x)
      for (const [name, next] of [
        ['another single file', { ...single, relative: 'quiz.cjs' }],
        ['the single sample with other text', { ...single, newText: after.replace('running', 'done') }],
        ['the single sample under a 3-file name', { ...single, relative: 'policy.cjs' }],
        ['two of the three files', { ...group, files: three.slice(0, 2), fileRuns: [['passed', 'passed'], ['passed', 'passed']] }],
        ['the three files in another order', { ...group, files: [three[1], three[0], three[2]] }],
        ['the three files with a changed status line', { ...group, files: swap(2, f => ({ ...f, newText: f.newText.replace('Assignment changed', 'Assignment moved') })) }],
        ['the three files with a changed import', { ...group, files: swap(2, f => ({ ...f, newText: f.newText.replace('./policy.cjs', './policY.cjs') })) }],
        ['an unsaved copy', { ...group, copy: 'proposed', files: three.map(f => ({ ...f, copy: 'proposed' })) }],
      ]) {
        if (next.copy === 'proposed') {
          await change(page, { ...plain, localChange: next, read: '2026-12-16T21:4' + (++read % 10) + ':00Z' })
          await page.locator('[data-repeat-syntax]').waitFor({ state: 'detached' })
          check(at_ + name + ' names no action', !(await texts(page, 'main')).join(' ').includes('Reopen'))
          continue
        }
        await show(next, lost)
        check(at_ + name + ' names no action', (await line()) === lost && !(await texts(page, 'main')).join(' ').includes('Reopen'), await line())
      }

      // A stale read shows no replay and no recovery, for either sample.
      for (const [name, sample, action] of [['single', single, 'Reopen private copy…'], ['3-file', group, 'Reopen visibility sample (3 files)…']]) {
        const matched = lost + ' To check again, choose Crew → ' + action
        await show(sample, matched)
        for (const [why, next] of [['a newer revision', { revision: 2 }], ['another assignment', { localChange: { ...marked(sample), entry: 've_99' } }], ['a partial read', { partial: true }]]) {
          await change(page, { ...plain, localChange: marked(sample), ...next, read: '2026-12-16T21:5' + (++read % 10) + ':00Z' })
          await page.locator('[data-repeat-syntax]').waitFor({ state: 'detached' })
          check(at_ + `the ${name} sample after ${why} names no action`, !(await texts(page, 'main')).join(' ').includes('Reopen'))
          await show(sample, matched)
          check(at_ + `the ${name} sample matched again names its Reopen`, (await line()) === matched, await line())
        }
      }
      check(at_ + 'no page errors', !(await pressed(page)).errors.length, (await pressed(page)).errors)
      await context.close()
    })
    part('Phone conversation follows the work', async () => {
      const steps = ['Hide the old diff after reassignment', 'Stop pending checks when ownership changes'].map((title,i) => {
        const id = i ? 'stop' : 'compare'
        return { ...going, title, id, messageKey:id, assignment:{ ...going.assignment, entry:'ve_'+(91+i), step:id, holder:{role:'engineer'} } }
      })
      const journal = showing([v('crew-conversations', 'Crew conversations', 'mission:development', { started:true })],
        'crew-conversations', { steps, decisions:[], workKey:'overview' })
      const exchange = (workKey, question, answer) => {
        const topic = {workKey, conversation:1}
        return [{kind:'you',text:question,topic},{kind:'role',text:answer,topic}]
      }
      const mate = crewRole('first-mate', 'First mate', 'idle', {running:true, conversation:1, offline:true,
        assignment:{harness:'Offline test',label:'Ship'},thread:[
          {kind:'role',text:'Different session',topic:{workKey:'compare',conversation:99}},
          ...exchange('overview','What’s left?','Engineer is checking both fixes. Neither has been reviewed yet.'),
          ...exchange('compare','What happens to an open diff?','It disappears when the assignment changes.'),
          ...exchange('stop','Can queued tests still start?','The queue stops before the next suite.')
        ]})
      const {page,context} = await openFull(browser, {journal, width:390,height:844,theme:'midnight',crew:{state:'ready',roles:[mate]}})
      await page.locator('[data-rail-toggle]').click()
      await page.locator(mission('development')).click()
      await page.locator('#group-voyage-crew-conversations').click()
      await until(page,'journal-title')
      const chat = page.locator('[data-voyage-contact]')
      const messages = chat.locator('[data-exchange] p')
      await chat.locator('textarea').waitFor()
      check('overview shows only the whole Voyage exchange', await messages.count()===2 && (await messages.first().innerText()).includes('What’s left?'))
      const hint = page.locator('[data-current-work] [data-step-chat=compare]')
      check('step shows only the selected session’s message count',await hint.innerText()==='First mate · 2 messages')
      check('step messages stay private until opened',!(await page.locator('[data-journal]').innerText()).includes('open diff'))
      await shoot(page,'scoped-overview')
      await page.locator('[data-current-work] [data-open-step=compare]').click()
      await page.locator('[data-view=step] [data-voyage-chat]').waitFor()
      check('step excludes overview and sibling messages',await messages.count()===2 && (await messages.first().innerText()).includes('open diff'))
      await shoot(page,'scoped-step')
      await chat.locator('textarea').fill('Which files changed?')
      await chat.locator('textarea').press('Enter')
      const sent = (await pressed(page)).acts
      check('follow-up targets this step',sent.length===1 && sent[0].workKey==='compare')
      await context.close()
    })

    part('Messaging role history', async () => {
      const journal=showing([v('crew-conversations','Crew conversations','mission:development',{started:true})],
        'crew-conversations',{workKey:'overview',steps:[{...going,title:'Recover replies after a restart',
          assignment:{...going.assignment,holder:{role:'engineer',provider:'claude'}}}],decisions:[]})
      const recent = [
        'What did the restart test show?',
        'The reply arrived once. The reconnect check still needs review.',
        'Who’s reviewing it?',
        'Inspector found a timeout issue. Engineer is checking the fix.'
      ]
      const message = i => ({kind:i%2===0?'role':'you',delivery:i%2===0?undefined:i===27?'delivered':'replied',text:recent[i-25] ?? 'Review '+i+' · Confirm the assignment before reopening the saved change.',
        topic:{workKey:'overview',conversation:1}})
      const mate=crewRole('first-mate','First mate','idle',{running:false,conversation:1,offline:true,messagingOnly:true,
        assignment:{harness:'Fixture',label:'Test'},messageScope:{voyage:'crew-conversations',workKey:'overview'},thread:[{...message(99),topic:{workKey:'other',conversation:1}},
          ...Array.from({length:28},(_,i)=>message(i))]})
      const {page,context}=await openFull(browser,{journal,width:390,height:844,theme:'midnight',crew:{state:'ready',roles:[mate]}})
      await page.locator('[data-rail-toggle]').click()
      await page.locator(mission('development')).click()
      await page.locator('#group-voyage-crew-conversations').click()
      await until(page,'journal-title')
      const chat=page.locator('[data-voyage-contact]')
      const log=chat.locator('[data-exchange]')
      const lines=log.locator('p')
      const field=chat.locator('textarea')
      await field.waitFor()
      check('role history visible before typing',await chat.getByText(/Anyone who takes over/).isVisible() &&
        await field.getAttribute('aria-describedby')==='voyage-role-history' && await lines.count()===6)
      await field.fill('How long should we wait?')
      const send=chat.getByRole('button',{name:'Send to First mate'})
      await send.hover()
      check('inline Send keeps its tap area without a filled shape',await send.evaluate(el=>{
        const box=el.getBoundingClientRect(), style=getComputedStyle(el)
        return el.textContent==='Send' && box.width>=44 && box.height>=44 &&
          style.backgroundColor==='rgba(0, 0, 0, 0)' && style.borderWidth==='0px'
      }))
      await page.mouse.move(0,0)
      await log.getByText('Delivered',{exact:true}).waitFor()
      check('phone receipts stay within the thread',await log.evaluate(el=>el.scrollWidth<=el.clientWidth))
      await shoot(page,'role-recent')
      await chat.getByRole('button',{name:'Show 20 earlier messages'}).click()
      await chat.getByRole('button',{name:'Show 2 earlier messages'}).click()
      check('earlier messages stay scoped',await lines.count()===28 && (await lines.first().innerText()).includes('Review 0 ·'))
      await log.evaluate(el=>{el.scrollTop=0})
      mate.thread.at(-1).delivery = 'replied'
      mate.thread.push(message(28))
      await page.evaluate(role=>window.__press.setCrew({state:'ready',roles:[role]}),mate)
      await log.getByText(/Inspector found/).waitFor()
      check('linked answer updates its receipt',await log.locator('[data-delivery=replied]').count()===14)
      check('incoming answer preserves reading position',await log.evaluate(el=>el.scrollTop===0))
      const other = crewRole('engineer','Engineer','idle',{running:true,conversation:2,assignment:{harness:'Fixture',label:'Test'}})
      await log.evaluate(el=>{el.scrollTop=75})
      await page.evaluate(roles=>window.__press.setCrew({state:'ready',roles}),[mate,other])
      await chat.locator('option').filter({hasText:'Engineer'}).waitFor({state:'attached'})
      check('another role joining preserves history and position',await lines.count()===29 && await log.evaluate(el=>el.scrollTop===75))
      await chat.getByRole('button',{name:'Jump to latest'}).click()
      check('latest message and unsent draft',await log.evaluate(el=>el.scrollHeight-el.clientHeight-el.scrollTop<4) &&
        await field.inputValue()==='How long should we wait?' && !(await pressed(page)).acts.length)
      await shoot(page,'role-history')
      await context.close()
    })
    for (const width of [390, 1440]) part('Message corrections ' + width, async () => {
      const journal=showing([v('crew-conversations','Crew conversations','mission:development',{started:true})],
        'crew-conversations',{workKey:'overview',steps:[{...going,title:'Retry dropped crew messages',
          assignment:{...going.assignment,holder:{role:'engineer',provider:'claude'}}}],decisions:[]})
      const topic={workKey:'overview',conversation:1}
      // Positions below are 1-based in the whole thread, including the other work's line.
      const said=[
        {kind:'role',text:'The export finished.',corrected:true,topic:{workKey:'export',conversation:1}},
        {kind:'you',text:'Use an 8 second timeout\nfor the retry.',corrected:true,delivery:'replied',topic},
        {kind:'role',text:'Got it. I’ll pass that to Engineer.',topic},
        {kind:'you',text:'Use a 30 second timeout for the retry. 8 seconds is too short on hotel Wi-Fi.',correctionOf:2,delivery:'replied',topic},
        {kind:'role',text:'Inspector approved the retry fix. Engineer can merge it.',corrected:true,previousSession:true,topic},
        {kind:'you',text:'Thanks. Anything else blocking?',delivery:'replied',topic},
        {kind:'role',text:'Only the release note.',previousSession:true,topic},
        {kind:'you',text:'Who’s writing it?',delivery:'read',topic},
        {kind:'role',text:'Engineer is drafting it now.',topic},
        {kind:'role',text:'Inspector hasn’t reviewed the retry fix yet. Don’t merge it.',correctionOf:5,topic},
        {kind:'role',text:'Two export files were skipped.',correctionOf:1,topic},
      ]
      const mate=crewRole('first-mate','First mate','idle',{running:false,conversation:1,offline:true,messagingOnly:true,
        assignment:{harness:'Fixture',label:'Test'},messageScope:{voyage:'crew-conversations',workKey:'overview'},thread:structuredClone(said)})
      const {page,context}=await openFull(browser,{journal,width,height:width<1024?844:900,theme:'midnight',crew:{state:'ready',roles:[mate]}})
      if (width < 1024) await page.locator('[data-rail-toggle]').click()
      await page.locator(mission('development')).click()
      await page.locator('#group-voyage-crew-conversations').click()
      await until(page,'journal-title')
      const chat=page.locator('[data-voyage-contact]'), log=chat.locator('[data-exchange]'), lines=log.locator('p')
      const line=text=>lines.filter({hasText:text})
      await chat.locator('textarea').waitFor()
      check('corrections '+width+': six recent lines',await lines.count()===6)
      const fix=line('Don’t merge it.')
      check('corrections '+width+': a replacement quotes the earlier session’s exact words above the loaded messages',
        await fix.getAttribute('data-correction')==='' &&
        await fix.locator('[data-original]').textContent()===said[4].text &&
        await fix.locator('[data-correction-label]').textContent()==='Correction · Replaces this earlier message from First mate · Earlier session:' &&
        await line('Inspector approved').count()===1)
      check('corrections '+width+': read in order, old then new',await fix.evaluate(p=>{
        const t=p.textContent
        return t.indexOf('Correction ·')<t.indexOf('Inspector approved')&&t.indexOf('Inspector approved')<t.indexOf('Now: ')&&t.endsWith('Now: '+'Inspector hasn’t reviewed the retry fix yet. Don’t merge it.')
      }))
      const stray=line('Two export files')
      check('corrections '+width+': another work’s message is never linked',await stray.getAttribute('data-correction')==='unlinked' &&
        !(await stray.locator('[data-original]').count()) && (await stray.innerText()).includes('Marlotte can’t show which message it replaces') &&
        !(await stray.innerText()).includes('The export finished'))
      check('corrections '+width+': receipts only where main gave them',await log.locator('[data-delivery]').count()===2)
      check('corrections '+width+': fits the thread',await log.evaluate(el=>el.scrollWidth<=el.clientWidth))
      await shoot(page,'corrections-recent-'+width)
      await chat.getByRole('button',{name:'Show 4 earlier messages'}).click()
      await line('8 second timeout').first().waitFor()
      // The replacement quotes the same words, so pick the original by its mark.
      const timeout=log.locator('p[data-corrected]').filter({hasText:'Use an 8 second'})
      check('corrections '+width+': the original stays exact and says it was corrected',await timeout.count()===1 &&
        await timeout.getAttribute('data-correction')===null &&
        await timeout.evaluate((p,text)=>[...p.childNodes].some(n=>n.nodeType===3&&n.data===text),said[1].text) &&
        await timeout.locator('[data-correction-note]').textContent()==='Corrected below')
      const thirty=line('30 second timeout')
      check('corrections '+width+': the owner’s replacement quotes the original exactly',
        await thirty.getAttribute('data-correction')==='' && await thirty.locator('[data-original]').textContent()===said[1].text &&
        await thirty.locator('[data-correction-label]').textContent()==='Correction · Replaces this earlier message:')
      const approved=log.locator('p[data-corrected]').filter({hasText:'Inspector approved'})
      check('corrections '+width+': the earlier session’s original keeps its author',
        await approved.getAttribute('data-corrected')==='' && (await approved.locator('b').textContent())==='First mate · Earlier session' &&
        await approved.locator('[data-correction-note]').textContent()==='Corrected below')
      check('corrections '+width+': no other line claims a correction',await log.locator('[data-corrected]').count()===2 &&
        await log.locator('[data-correction]').count()===3 && await log.locator('[data-delivery]').count()===4)
      await shoot(page,'corrections-all-'+width)
      // A replacement session: everything the role said so far is now earlier work.
      const next=structuredClone(said)
      for (const m of next) if (m.kind==='role') m.previousSession=true
      next.push({kind:'role',text:'I’ve taken over First mate. The retry fix still needs review.',topic})
      await page.evaluate(role=>window.__press.setCrew({state:'ready',roles:[role]}),{...mate,thread:next})
      await line('I’ve taken over').waitFor()
      const kept=line('Don’t merge it.')
      check('corrections '+width+': history survives a replacement session',
        await kept.locator('[data-original]').textContent()===said[4].text &&
        await kept.locator('[data-correction-label]').textContent()==='Correction · Replaces this earlier message:' &&
        (await kept.locator('b').textContent())==='First mate · Earlier session' &&
        await approved.locator('[data-correction-note]').textContent()==='Corrected below' &&
        await line('30 second timeout').locator('[data-original]').textContent()===said[1].text)
      check('corrections '+width+': nothing sent',!(await pressed(page)).acts.length)
      await shoot(page,'corrections-replaced-'+width)
      await context.close()
    })
    for (const width of [390, 1440]) part('Receipts across succession ' + width, async () => {
      const journal=showing([v('crew-conversations','Crew conversations','mission:development',{started:true})],
        'crew-conversations',{workKey:'overview',steps:[{...going,title:'Retry dropped crew messages',
          assignment:{...going.assignment,holder:{role:'engineer',provider:'claude'}}}],decisions:[]})
      const topic={workKey:'overview',conversation:1}
      // Stray session fields on a row must never reach the page.
      const secret='bd_01FIXTUREEARLIERHOLDER', session='session-earlier-fixture'
      const said=[
        {kind:'you',text:'Can you check the retry fix?',delivery:'previousReply',topic},
        {kind:'role',text:'The retry fix looks right.',previousSession:true,topic},
        {kind:'you',text:'Please also check the export.',delivery:'previousDelivery',deliveredBinding:secret,deliveredSession:session,topic},
        {kind:'you',text:'Is the export done?',delivery:'roleRead',readBy:secret,topic},
        {kind:'role',text:'I’ve taken over First mate. Checking the export now.',topic},
        {kind:'you',text:'Thanks, what did you find?',delivery:'replied',topic},
        {kind:'role',text:'Two export files were skipped.',topic},
        {kind:'you',text:'Which ones?',delivery:'read',topic},
        {kind:'you',text:'Send me the list.',delivery:'delivered',topic},
        {kind:'you',text:'And the retry log.',delivery:'sent',topic},
        {kind:'you',text:'Ping.',delivery:'toString',topic},
      ]
      const mate=crewRole('first-mate','First mate','idle',{running:false,conversation:1,offline:true,messagingOnly:true,
        assignment:{harness:'Fixture',label:'Test'},messageScope:{voyage:'crew-conversations',workKey:'overview'},thread:structuredClone(said)})
      const {page,context}=await openFull(browser,{journal,width,height:width<1024?844:900,theme:'midnight',crew:{state:'ready',roles:[mate]}})
      if (width < 1024) await page.locator('[data-rail-toggle]').click()
      await page.locator(mission('development')).click()
      await page.locator('#group-voyage-crew-conversations').click()
      await until(page,'journal-title')
      const chat=page.locator('[data-voyage-contact]'), log=chat.locator('[data-exchange]'), lines=log.locator('p')
      const line=text=>lines.filter({hasText:text})
      const receipts=()=>log.locator('[data-delivery]').evaluateAll(all=>all.map(r=>r.dataset.delivery+':'+r.textContent))
      await chat.locator('textarea').waitFor()
      await chat.getByRole('button',{name:'Show 5 earlier messages'}).click()
      await line('Can you check the retry fix?').waitFor()
      check('receipts '+width+': each value has its own words, in order',JSON.stringify(await receipts())===JSON.stringify([
        'previousReply:Earlier reply','previousDelivery:Delivered to earlier session','roleRead:Marked read by the role',
        'replied:Replied','read:Marked read','delivered:Delivered','sent:Sent']))
      check('receipts '+width+': the earlier reply stays apart from the current one',
        (await line('The retry fix looks right.').locator('b').textContent())==='First mate · Earlier session' &&
        await line('Two export files').locator('b').getAttribute('class')==='visually-hidden')
      check('receipts '+width+': an unknown value shows no receipt',
        await log.locator('[data-outgoing]').filter({hasText:'Ping.'}).count()===0 && await line('Ping.').count()===1)
      check('receipts '+width+': no session identifier on the page',await page.evaluate(([a,b])=>{
        const html=document.documentElement.outerHTML
        return !html.includes(a) && !html.includes(b) && !html.includes('FIXTURE')
      },[secret,session]))
      check('receipts '+width+': fit the thread',await log.evaluate(el=>el.scrollWidth<=el.clientWidth &&
        [...el.querySelectorAll('[data-delivery]')].every(r=>{
          const box=r.getBoundingClientRect(), edge=el.getBoundingClientRect()
          return box.left>=edge.left-1 && box.right<=edge.right+1
        })))
      await shoot(page,'receipts-succession-'+width)
      // A later read moves only the receipts main changed.
      const next=structuredClone(said)
      next[2].delivery='previousReply'
      next.splice(3,0,{kind:'role',text:'The export is still running.',previousSession:true,topic})
      next[10].delivery='roleRead'
      await page.evaluate(role=>window.__press.setCrew({state:'ready',roles:[role]}),{...mate,thread:next})
      await line('The export is still running.').waitFor()
      check('receipts '+width+': an update keeps the other statuses',JSON.stringify(await receipts())===JSON.stringify([
        'previousReply:Earlier reply','previousReply:Earlier reply','roleRead:Marked read by the role',
        'replied:Replied','read:Marked read','delivered:Delivered','roleRead:Marked read by the role']))
      check('receipts '+width+': the composer is left as it was',await chat.locator('textarea').isEnabled() &&
        await chat.locator('textarea').inputValue()==='')
      check('receipts '+width+': nothing sent',!(await pressed(page)).acts.length && !(await pressed(page)).sent?.length)
      await context.close()
    })
    // A messaging-only inbox pinned by main to one Voyage and work. Another Voyage with the
    // same work key, a revised work key or a moved scope shows none of it and sends nothing;
    // ordinary Ship chat is still offered there, and going back restores the chat and draft.
    for (const width of [390, 1440]) part('Voyage inbox scope ' + width, async () => {
      const at_='voyage inbox scope '+width+': '
      const steps=['Recover replies after a restart','Keep the outbox after a crash'].map((title,i)=>{
        const id=i?'outbox':'restart'
        return {...going,title,id,messageKey:id,assignment:{...going.assignment,entry:'ve_'+(81+i),step:id,holder:{role:'engineer'}}}
      })
      const voyages=[v('crew-conversations','Crew conversations','mission:development',{started:true}),
        v('crew-followup','Crew follow-up','mission:development',{started:true})]
      const journal=showing(voyages,'crew-conversations',{workKey:'overview',steps,decisions:[]})
      const topic={workKey:'overview',conversation:1}
      // The recovered draft names the revised work, so only a chat ignoring the scope would take it up.
      const mate=crewRole('first-mate','First mate','idle',{running:false,conversation:1,offline:true,messagingOnly:true,
        assignment:{harness:'Fixture',label:'Test'},messageScope:{voyage:'crew-conversations',workKey:'overview'},
        recoveredDraft:{voyage:'crew-conversations',workKey:'review-b',conversation:1,text:'Recovered after the revision'},
        thread:[{kind:'you',text:'Is the restart fix in?',delivery:'replied',topic},{kind:'role',text:'Inbox reply for this Voyage.',topic},
          {kind:'role',text:'Step note for the restart.',topic:{workKey:'restart',conversation:1}}]})
      const engineer=crewRole('engineer','Engineer','idle',{running:true,conversation:2,assignment:{harness:'Fixture',label:'Builder'}})
      const {page,context}=await openFull(browser,{journal,width,height:width<1024?844:900,theme:width<1024?'midnight':'fieldnotes',crew:{state:'ready',roles:[mate,engineer]}})
      const chat=page.locator('.journey [data-voyage-contact]'), field=chat.locator('textarea[data-crew-composer=first-mate]')
      const acts=async()=>(await pressed(page)).acts
      const sends=n=>page.waitForFunction(n=>window.__press.acts.length===n,n)
      const roles=list=>page.evaluate(roles=>window.__press.setCrew({state:'ready',roles}),list)
      const words=['Is the restart fix in?','Inbox reply for this Voyage.','Recovered after the revision','Anyone who takes over','Kept for this Voyage']
      const shown=()=>page.evaluate(()=>{
        const c=document.querySelector('.journey [data-voyage-contact]'), root=c?.closest('[data-journal]')
        return {rooted:!!root,slug:c?.dataset.voyageContact,work:c?.dataset.workKey,text:root?.textContent??'',
          values:[...(root?.querySelectorAll('textarea')??[])].map(t=>t.value),
          mate:document.querySelectorAll('textarea[data-crew-composer=first-mate]').length,
          hints:[...(root?.querySelectorAll('[data-step-chat]')??[])].map(h=>h.textContent).filter(Boolean),
          options:[...(c?.querySelectorAll('option')??[])].map(o=>o.textContent),
          send:c?.querySelectorAll('[data-crew-action=send]').length??0}
      })
      const here=s=>s.rooted && s.slug==='crew-conversations' && s.work==='overview' && s.mate===1 &&
        s.text.includes('Is the restart fix in?') && s.text.includes('Inbox reply for this Voyage.') &&
        s.hints.length>0 && s.hints.every(h=>h==='First mate · 1 message') && !s.text.includes('Recovered after the revision') &&
        !s.values.some(x=>x.includes('Recovered after the revision'))
      const away=s=>s.rooted && s.mate===0 && !s.hints.length && !s.options.includes('First mate') &&
        !words.some(w=>s.text.includes(w) || s.values.some(x=>x.includes(w)))
      const toVoyage=async slug=>{
        const row=page.locator('#group-voyage-'+slug)
        if (width<1024 && !(await row.isVisible()) && !(await page.locator(mission('development')).isVisible())) await page.locator('[data-rail-toggle]').click()
        if (!(await row.isVisible())) await page.locator(mission('development')).click()
        await row.click()
        await page.waitForFunction(s=>document.querySelector('.journey [data-voyage-contact]')?.dataset.voyageContact===s,slug)
      }
      await toVoyage('crew-conversations')
      await field.waitFor()
      let seen=await shown()
      check(at_+'in its own Voyage and work: history, step hints and an empty field',here(seen) && await field.inputValue()==='',seen)
      await field.fill('Kept for this Voyage')
      // Live refresh: main revises the work while the chat is open.
      await change(page,{...journal,revision:2,workKey:'review-b'})
      await page.waitForFunction(()=>{ const c=document.querySelector('.journey [data-voyage-contact]'); return c?.dataset.workKey==='review-b' && !!c.querySelector('option') })
      await page.waitForTimeout(100)
      seen=await shown()
      check(at_+'after a work revision: no history, hint, draft, recovered draft or field for the inbox',away(seen) && seen.send===0,seen)
      check(at_+'after a work revision: ordinary Ship chat is still offered, without the inbox',seen.options.join('|')==='Choose crew…|Engineer',seen)
      check(at_+'after a work revision: nothing sent',(await acts()).length===0)
      await shoot(page,'voyage-inbox-revised-'+width)
      await change(page,{...journal,revision:3})
      await field.waitFor()
      seen=await shown()
      check(at_+'matching work again restores history, hints and the unsent draft',here(seen) && await field.inputValue()==='Kept for this Voyage',seen)
      await field.press('Enter')
      await sends(1)
      const sent=(await acts())[0]
      check(at_+'Return sends once, to this work and conversation',sent.action==='send' && sent.role==='first-mate' &&
        sent.workKey==='overview' && sent.conversation===1 && sent.text==='Kept for this Voyage',sent)
      await page.waitForFunction(()=>document.querySelector('.journey [data-voyage-contact] textarea[data-crew-composer=first-mate]')?.value==='')
      // Live refresh: main moves the inbox to other work while it is open.
      await roles([{...mate,messageScope:{voyage:'crew-conversations',workKey:'review-b'}},engineer])
      await field.waitFor({state:'detached'})
      await page.waitForTimeout(100)
      seen=await shown()
      check(at_+'a scope moved to other work takes the inbox down and sends nothing',away(seen) && seen.send===0 && (await acts()).length===1,seen)
      await roles([mate,engineer])
      await field.waitFor()
      seen=await shown()
      check(at_+'the scope back on this work restores the inbox',here(seen) && await field.inputValue()==='',seen)
      await field.fill('Kept for this Voyage')
      await toVoyage('crew-followup')
      await page.waitForFunction(()=>!!document.querySelector('.journey [data-voyage-contact] option'))
      await page.waitForTimeout(100)
      seen=await shown()
      check(at_+'another Voyage with the same work key: no inbox history, hint, draft or field',seen.slug==='crew-followup' && seen.work==='overview' &&
        away(seen) && seen.send===0,seen)
      check(at_+'another Voyage: ordinary Ship chat stays, without the inbox',seen.options.join('|')==='Choose crew…|Engineer',seen)
      await shoot(page,'voyage-inbox-elsewhere-'+width)
      await chat.locator('select').selectOption({label:'Engineer'})
      await chat.locator('textarea[data-crew-composer=engineer]').waitFor()
      check(at_+'another Voyage: Engineer can be chosen and written to there',await chat.locator('textarea[data-crew-composer=engineer]').inputValue()==='' &&
        await chat.locator('[data-crew-action=send]').count()===1 && (await shown()).mate===0 && (await acts()).length===1)
      await toVoyage('crew-conversations')
      await field.waitFor()
      seen=await shown()
      check(at_+'back in its Voyage, the inbox and its unsent draft return',here(seen) && await field.inputValue()==='Kept for this Voyage' &&
        (await acts()).length===1 && (await pressed(page)).chosen.join()==='crew-followup,crew-conversations',seen)
      // The owner's unsent words for this scope leave the page, collapsed or not, while the inbox is
      // elsewhere or unscoped, and come back only with the original scope and conversation.
      const elsewhere={...mate,messageScope:{voyage:'crew-conversations',workKey:'review-b'}}
      const unscoped={...mate}
      delete unscoped.messageScope
      const box=sel=>page.evaluate(sel=>{
        const d=document.querySelector('.journey [data-voyage-contact] '+sel)
        return d ? {hidden:d.hidden,text:d.querySelector('p').textContent} : null
      },sel)
      for (const [name,row] of [['moved to other work',elsewhere],['without a scope',unscoped]]) {
        await roles([row,engineer])
        await field.waitFor({state:'detached'})
        await page.waitForTimeout(100)
        seen=await shown()
        const saved=await box('[data-detached-draft]')
        check(at_+'inbox '+name+': the unsent draft is off the page, collapsed or not',away(seen) && seen.send===0 &&
          (!saved || (saved.hidden && saved.text==='')) && (await acts()).length===1,{seen,saved})
        await roles([mate,engineer])
        await field.waitFor()
        check(at_+'inbox '+name+', then back: the draft returns with its scope',here(await shown()) && await field.inputValue()==='Kept for this Voyage')
      }
      // A replacement in this scope still shows the owner's words outside any field; moved away, it does not.
      const next={...mate,conversation:3,thread:[]}
      await roles([next,engineer])
      await field.waitFor({state:'detached'})
      await chat.locator('[data-detached-draft]').waitFor()
      let saved=await box('[data-detached-draft]')
      check(at_+'a replacement in this scope keeps the unsent draft readable outside any field',!!saved && !saved.hidden &&
        saved.text==='Kept for this Voyage' && (await shown()).mate===0 && (await acts()).length===1,saved)
      await roles([{...next,messageScope:{voyage:'crew-conversations',workKey:'review-b'}},engineer])
      await page.waitForFunction(()=>document.querySelector('.journey [data-voyage-contact] [data-detached-draft] p')?.textContent==='')
      saved=await box('[data-detached-draft]')
      seen=await shown()
      check(at_+'that replacement moved to other work takes the draft text off the page',saved.hidden && away(seen),{saved,seen})
      // A lost connection in this scope keeps the draft for its return.
      await roles([mate,engineer])
      await field.waitFor()
      await page.evaluate(()=>window.__press.setCrew({state:'unreachable',roles:[]}))
      await chat.locator('[data-connection-lost]').filter({hasText:'Your draft is still in this window'}).waitFor()
      await roles([mate,engineer])
      await field.waitFor()
      check(at_+'after a lost connection in this scope, the draft returns',await field.inputValue()==='Kept for this Voyage' && (await acts()).length===1)
      // Work and scope revised together: the inbox is offered for the new work, but no draft
      // written under the earlier scope is offered there, not even read-only, and the reverse.
      const mateText=()=>page.evaluate(()=>document.querySelector('.journey [data-voyage-contact] textarea[data-crew-composer=first-mate]')?.value)
      await change(page,{...journal,revision:4,workKey:'review-b'})
      await roles([elsewhere,engineer])
      await page.waitForFunction(()=>document.querySelector('.journey [data-voyage-contact] textarea[data-crew-composer=first-mate]')?.value==='Recovered after the revision')
      saved=await box('[data-previous-draft]')
      seen=await shown()
      check(at_+'revised scope: its own recovered draft only, nothing from the earlier scope',await mateText()==='Recovered after the revision' &&
        !!saved && saved.hidden && saved.text==='' && !seen.text.includes('Kept for this Voyage') && !seen.values.some(x=>x.includes('Kept for this Voyage')),{saved,seen})
      await change(page,{...journal,revision:5})
      await roles([mate,engineer])
      await page.waitForFunction(()=>document.querySelector('.journey [data-voyage-contact] textarea[data-crew-composer=first-mate]')?.value==='Kept for this Voyage')
      saved=await box('[data-previous-draft]')
      seen=await shown()
      check(at_+'original scope again: its draft only, nothing from the revised scope',here(seen) && !!saved && saved.hidden && saved.text==='' &&
        (await acts()).length===1,{saved,seen})
      // An ordinary session reusing the inbox's role name, conversation and work key never inherits
      // its draft, nor the inbox the ordinary one's: not in a field, nor the earlier or detached boxes.
      const ordinary=crewRole('first-mate','First mate','idle',{running:true,conversation:1,assignment:{harness:'Fixture',label:'Ship'}})
      const lacks=(s,w)=>!s.text.includes(w) && !s.values.some(x=>x.includes(w))
      await roles([ordinary,engineer])
      await page.waitForFunction(()=>/Ship chat/.test(document.querySelector('.journey [data-voyage-contact] [data-availability]')?.textContent ?? ''))
      saved=await box('[data-previous-draft]')
      seen=await shown()
      check(at_+'inbox to ordinary: the ordinary field starts empty, with no inbox draft anywhere',await mateText()==='' &&
        !!saved && saved.hidden && saved.text==='' && lacks(seen,'Kept for this Voyage'),{saved,seen})
      await field.fill('Ordinary words')
      await roles([mate,engineer])
      await page.waitForFunction(()=>document.querySelector('.journey [data-voyage-contact] textarea[data-crew-composer=first-mate]')?.value==='Kept for this Voyage')
      saved=await box('[data-previous-draft]')
      seen=await shown()
      check(at_+'ordinary to inbox: only the inbox draft returns, with no ordinary draft anywhere',here(seen) &&
        !!saved && saved.hidden && saved.text==='' && lacks(seen,'Ordinary words'),{saved,seen})
      await roles([{...ordinary,status:'stopped'},engineer])
      await field.waitFor({state:'detached'})
      await chat.locator('[data-detached-draft]').waitFor()
      saved=await box('[data-detached-draft]')
      seen=await shown()
      check(at_+'held for an ordinary session: the detached box shows only the ordinary draft',saved.text==='Ordinary words' && !saved.hidden &&
        lacks(seen,'Kept for this Voyage'),{saved,seen})
      await roles([{...mate,status:'stopped'},engineer])
      await page.waitForFunction(()=>document.querySelector('.journey [data-voyage-contact] [data-detached-draft] p')?.textContent==='Kept for this Voyage')
      saved=await box('[data-detached-draft]')
      seen=await shown()
      check(at_+'held for this scope’s inbox: the detached box shows only the inbox draft',!saved.hidden && lacks(seen,'Ordinary words'),{saved,seen})
      await roles([mate,engineer])
      await page.waitForFunction(()=>document.querySelector('.journey [data-voyage-contact] textarea[data-crew-composer=first-mate]')?.value==='Kept for this Voyage')
      await roles([ordinary,engineer])
      await page.waitForFunction(()=>document.querySelector('.journey [data-voyage-contact] textarea[data-crew-composer=first-mate]')?.value==='Ordinary words')
      check(at_+'each mode keeps its own draft across both transitions, and nothing was sent',lacks(await shown(),'Kept for this Voyage') &&
        (await acts()).length===1)
      await roles([mate,engineer])
      await page.waitForFunction(()=>document.querySelector('.journey [data-voyage-contact] textarea[data-crew-composer=first-mate]')?.value==='Kept for this Voyage')
      check(at_+'fits',await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
      check(at_+'no page errors',!(await pressed(page)).errors.length,(await pressed(page)).errors)
      await context.close()
    })
    part('Home scoped inbox chat 1440', async () => {
      const journal=showing([v('crew-conversations','Crew conversations','mission:development',{started:true})],
        'crew-conversations',{workKey:'overview',steps:[{...going,title:'Recover replies after a restart'}],decisions:[]})
      const topic={workKey:'overview',conversation:1}
      const mate=crewRole('first-mate','First mate','idle',{running:false,conversation:1,offline:true,messagingOnly:true,
        assignment:{harness:'Fixture',label:'Test'},messageScope:{voyage:'crew-conversations',workKey:'overview'},
        thread:[{kind:'role',text:'Ready for questions about this Voyage.',topic}]})
      const engineer=crewRole('engineer','Engineer','idle',{running:true,conversation:2,assignment:{harness:'Fixture',label:'Builder'}})
      const {page,context}=await openFull(browser,{journal,theme:'midnight',crew:{state:'ready',roles:[mate,engineer]}})
      const ask=page.locator('[data-home-ask]'), chat=ask.locator('[data-voyage-contact]'), field=chat.locator('textarea')
      const fields=()=>page.locator('textarea[data-crew-composer]').count()
      const acts=async()=>(await pressed(page)).acts
      const sends=n=>page.waitForFunction(n=>window.__press.acts.length===n,n)
      const toVoyage=async()=>{
        if (!(await page.locator('#group-voyage-crew-conversations').isVisible())) await page.locator(mission('development')).click()
        await page.locator('#group-voyage-crew-conversations').click()
        await until(page,'journal-title')
      }
      await field.waitFor()
      check('home inbox: First mate reads as a test inbox, never available or active',
        (await page.locator('#home-crew-first-mate').innerText()).includes('Test inbox') &&
        !/available|working|running|stopp|repl/i.test(await page.locator('#home-crew-first-mate').innerText()))
      check('home inbox: one scoped field, no unscoped form, First mate only',await fields()===1 &&
        await ask.locator(':scope > form').count()===0 && await chat.locator('select,option').count()===0 &&
        await field.getAttribute('placeholder')==='Message First mate' && await field.isEnabled())
      await shoot(page,'home-scoped-inbox')
      await field.fill('Draft from Home')
      await toVoyage()
      const voyageChat=page.locator('.journey [data-voyage-contact]')
      await voyageChat.locator('textarea').waitFor()
      check('home inbox: the draft follows to the Voyage, with no hidden copy left on Home',
        await voyageChat.locator('textarea').inputValue()==='Draft from Home' && await fields()===1 &&
        await ask.locator('textarea').count()===0)
      await voyageChat.locator('select').selectOption({label:'Engineer'})
      await voyageChat.locator('textarea[data-crew-composer=engineer]').waitFor()
      await goHome(page)
      await field.waitFor()
      check('home inbox: Engineer picked in the Voyage never becomes Home’s recipient',
        await chat.locator('select,option').count()===0 && await field.getAttribute('data-crew-composer')==='first-mate' &&
        await field.inputValue()==='Draft from Home' && await fields()===1)
      await field.press('Enter')
      await sends(1)
      let sent=await acts()
      check('home inbox: Return sends once, scoped to this Voyage’s work and conversation',sent.length===1 &&
        sent[0].action==='send' && sent[0].role==='first-mate' && sent[0].workKey==='overview' && sent[0].conversation===1 &&
        sent[0].text==='Draft from Home',sent)
      await page.waitForFunction(()=>document.querySelector('[data-home-ask] textarea')?.value==='')
      await field.fill('Second from Home')
      await chat.getByRole('button',{name:'Send to First mate'}).click()
      await sends(2)
      await page.waitForTimeout(100)
      sent=await acts()
      check('home inbox: Send presses once, never through the unscoped path',sent.length===2 && sent[1].workKey==='overview' &&
        sent[1].conversation===1 && sent[1].text==='Second from Home',sent)
      // A result that comes back after the owner moved on lands without reviving Home's field.
      await page.evaluate(()=>{ window.__press.defer=true })
      await page.waitForFunction(()=>document.querySelector('[data-home-ask] textarea')?.value==='')
      await field.fill('Late reply check')
      await field.press('Enter')
      await sends(3)
      await toVoyage()
      await page.evaluate(()=>{ window.finishSend(); window.__press.defer=false })
      await page.waitForTimeout(100)
      check('home inbox: a late result while away leaves no field in Home',await ask.locator('textarea').count()===0 && await fields()===1)
      await goHome(page)
      await field.waitFor()
      check('home inbox: back on Home, the confirmed message is gone from the field',await field.inputValue()==='' &&
        !(await field.evaluate(el=>el.readOnly)) && (await acts()).length===3)
      // Stale work: the selected Voyage now names other work than the role's scope.
      await field.fill('Keep me')
      await change(page,{...journal,revision:2,workKey:'review-b'})
      await ask.locator('[data-home-inbox-route]').waitFor()
      check('home inbox: stale work key offers no field and sends nothing',await ask.locator('textarea').count()===0 &&
        await fields()===0 && (await acts()).length===3)
      await change(page,{...journal,revision:3})
      await field.waitFor()
      check('home inbox: matching work again restores the unsent draft',await field.inputValue()==='Keep me' && await fields()===1)
      await page.evaluate(r=>window.__press.setCrew({state:'ready',roles:[r]}),{...mate,messageScope:{voyage:'another-voyage',workKey:'overview'}})
      await ask.locator('[data-home-inbox-route]').waitFor()
      check('home inbox: a scope for another Voyage offers no field',await fields()===0 && (await acts()).length===3)
      await page.evaluate(r=>window.__press.setCrew({state:'ready',roles:[r]}),mate)
      await field.waitFor()
      await page.evaluate(()=>{ window.__press.refused='work' })
      await field.press('Enter')
      await sends(4)
      await chat.locator('[data-crew-said]').filter({hasText:'Work changed or unavailable'}).waitFor()
      check('home inbox: a host refusal for stale work keeps the draft',await field.inputValue()==='Keep me')
      await page.evaluate(()=>{ window.__press.refused=undefined })
      // The standalone page reads the thread and points back to the scoped chat.
      await page.locator('#home-crew-first-mate').click()
      const rolePage=page.locator('[data-crew-page=first-mate]')
      await rolePage.locator('[data-crew-inbox-route]').waitFor()
      check('home inbox: role page keeps the thread readable without a send form or stop',
        (await rolePage.innerText()).includes('Ready for questions about this Voyage.') && await fields()===0 &&
        await rolePage.locator('form,[data-crew-stop]').count()===0 && (await rolePage.innerText()).includes('Test inbox'))
      await shoot(page,'inbox-role-page')
      await goHome(page)
      await field.waitFor()
      check('home inbox: back on Home, the draft is still there',await field.inputValue()==='Keep me' && await fields()===1 &&
        (await acts()).length===4)
      check('home inbox: no page errors',!(await pressed(page)).errors.length,(await pressed(page)).errors)
      await context.close()
    })

    // Home's scoped chat: one pinned recipient already pictured and named above it, so the chat
    // names only the work. A replaced First mate is never written to silently or through a dead
    // picker, and a failed read leaves the draft in view and the inbox page saying it is unverified.
    for (const width of [390,1440]) part('Home scoped inbox safeguards '+width, async () => {
      const listed=v('crew-conversations','crew-conversations-2','mission:development',{started:true,displayTitle:'Crew chats'})
      const journal=showing([listed],'crew-conversations',{workKey:'overview',steps:[{...going,title:'Recover replies after a restart'}],decisions:[]})
      const mate=crewRole('first-mate','First mate','idle',{running:false,conversation:1,offline:true,messagingOnly:true,
        assignment:{harness:'Fixture',label:'Test'},messageScope:{voyage:'crew-conversations',workKey:'overview'},
        thread:[{kind:'role',text:'Ready for questions about this Voyage.',topic:{workKey:'overview',conversation:1}}]})
      const {page,context}=await openFull(browser,{journal,width,height:width<500?844:900,theme:width<500?'midnight':'fieldnotes',crew:{state:'ready',roles:[mate]}})
      const at_='home inbox guard '+width+': '
      const ask=page.locator('[data-home-ask]'), chat=ask.locator('[data-voyage-contact]'), field=chat.locator('textarea')
      const saved=chat.locator('[data-detached-draft]'), fresh=chat.locator('[data-home-new-mate]')
      const acts=async()=>(await pressed(page)).acts
      const sends=n=>page.waitForFunction(n=>window.__press.acts.length===n,n)
      await field.waitFor()
      check(at_+'the chat header names the selected Voyage, by its owner-friendly name',(await chat.locator('header [data-chat-work]').innerText()).replace(/\s+/g,' ').trim()==='About Crew chats' &&
        (await chat.locator('[data-voyage-chat]').getAttribute('aria-label'))==='Messages about Crew chats')
      check(at_+'no picker, portrait or inbox label repeated in the chat',await chat.locator('select,option,[data-recipient-art],img,.face').count()===0 &&
        (await chat.locator('[data-availability]').textContent())==='' && (await page.locator('[data-home-hero]').innerText()).split('Test inbox').length===2)
      check(at_+'the role history note stays readable',await page.evaluate(()=>{
        const note=document.querySelector('[data-home-ask] #voyage-role-history'), box=note?.getBoundingClientRect(), style=note&&getComputedStyle(note)
        return !!note && note.textContent==='Anyone who takes over this role can read this chat.' && box.width>0 && box.height>0 && box.right<=innerWidth &&
          parseFloat(style.fontSize)>=12 && style.color===getComputedStyle(document.querySelector('[data-home-ask] [data-chat-work]')).color &&
          document.querySelector('[data-home-ask] textarea').getAttribute('aria-describedby')==='voyage-role-history'
      }))
      check(at_+'fits',await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth &&
        ![...document.querySelectorAll('[data-home-ask] *')].some(x=>x.getClientRects().length && x.getBoundingClientRect().right>innerWidth+1)))
      await shoot(page,'home-inbox-guard-'+width)
      // First mate is replaced while a message awaits delivery.
      await page.evaluate(()=>{ window.__press.defer=true })
      await field.fill('Awaiting delivery')
      await field.press('Enter')
      await sends(1)
      const next={...mate,conversation:3,holding:'2026-12-16T22:00:00Z',thread:[]}
      await page.evaluate(r=>window.__press.setCrew({state:'ready',roles:[r]}),next)
      await saved.waitFor()
      check(at_+'a replaced First mate takes nothing while the message awaits delivery',await chat.locator('textarea,select').count()===0 &&
        (await chat.locator('[role=status]').allInnerTexts()).join()==='Conversation unavailable.' &&
        (await saved.locator('summary').innerText())==='Waiting for confirmation · View text' && (await saved.locator('p').textContent())==='Awaiting delivery' &&
        await fresh.isHidden() && (await acts()).length===1)
      await page.evaluate(()=>{ window.finishSend(); window.__press.defer=false })
      await fresh.waitFor()
      check(at_+'once settled, the new First mate is offered by name and not chosen for you',(await fresh.innerText())==='New message to First mate' &&
        await chat.locator('textarea,select').count()===0 && await saved.isHidden() && (await acts()).length===1)
      await fresh.click()
      await field.waitFor()
      check(at_+'pressing it opens an empty chat to the new session and resends nothing',await field.inputValue()==='' &&
        (await field.getAttribute('data-conversation'))==='3' && await chat.locator('select,[data-home-new-mate]').count()===0 && (await acts()).length===1)
      await field.fill('To the new session')
      await field.press('Enter')
      await sends(2)
      const sent=(await acts())[1]
      check(at_+'the next message goes to the new session only',sent.role==='first-mate' && sent.conversation===3 && sent.workKey==='overview' && sent.text==='To the new session',sent)
      // A failed read: the draft stays in view, nothing can be sent, and the inbox says it is unverified.
      await page.waitForFunction(()=>document.querySelector('[data-home-ask] textarea')?.value==='')
      await field.fill('Kept through a failed read')
      await page.evaluate(()=>{ const p=window.__press; p.failRead=true; p.setCrew(p.crew) })
      await saved.waitFor()
      check(at_+'after a failed read the draft stays in view and nothing can be sent',await chat.locator('textarea,select').count()===0 &&
        (await saved.locator('summary').innerText())==='Unsent draft · View text' && (await saved.locator('p').textContent())==='Kept through a failed read' &&
        await fresh.isHidden() && (await acts()).length===2)
      await page.locator('#home-crew-first-mate').click()
      const rolePage=page.locator('[data-crew-page=first-mate]'), warning=rolePage.locator('[data-crew-notice=engine]')
      await warning.waitFor()
      check(at_+'the idle inbox reads as unverified after a failed read',(await warning.innerText()).includes('Inbox unverified'))
      await page.evaluate(()=>{ const p=window.__press; p.failRead=false; p.setCrew(p.crew) })
      await warning.waitFor({state:'detached'})
      if (width < 1024) await page.locator("[data-rail-toggle]").click()
      await goHome(page)
      await field.waitFor()
      check(at_+'a good read again restores the draft to the same session',await field.inputValue()==='Kept through a failed read' &&
        (await field.getAttribute('data-conversation'))==='3' && (await acts()).length===2)
      check(at_+'no page errors',!(await pressed(page)).errors.length,(await pressed(page)).errors)
      await context.close()
    })

    // Held work by name, with what the plan records: the prerequisites it lists, by title, the
    // outcome where recorded and who reported the plan. Never a reason, live activity or a call to act.
    for (const width of [390, 1440]) part('Hold explanations ' + width, async () => {
      const at_ = `at ${width}: `
      const st = (id, title, status, more = {}) => ({ id, title, status, ...by, ...more })
      const outcome = 'A charted channel the pilot can follow.'
      const short = showing(mixed, 'alpha-one', { decisions: [], steps: [st('s1', 'Survey the harbor', 'done'), st('s2', hostile, 'waiting'),
        st('s3', 'Chart the channel', 'held', { outcome, requires: ['s1', 's2'] }), st('s4', 'Mark the shoals', 'held', { requires: ['s9'] })] })
      const long = showing(mixed, 'alpha-one', { decisions: [], steps: [st('l1', 'Survey the harbor', 'done'), st('l2', 'Sound the bay', 'done'),
        st('l3', 'Chart the channel', 'held', { outcome, role: 'engineer', requires: ['l1', 'l2'] }), st('l4', 'Draft the notice', 'waiting'),
        st('l5', 'Mark the shoals', 'held', { requires: ['l5'] }), st('l6', 'Lay the buoys', 'held', { requires: ['l1', 'l1'] }),
        st('l7', 'Light the beacon', 'held', { requires: ['l1', 'lx'] }), st('l8', 'Publish the chart', 'waiting')] })
      const { page, context } = await openFull(browser, { width, height: width < 500 ? 844 : 900, theme: width < 500 ? 'midnight' : 'fieldnotes', journal: short })
      const toOverview = async () => {
        if (width < 1024) await page.locator('[data-rail-toggle]').click()
        await page.locator('#rail-mission-example-alpha [data-journey-row]').click(); await until(page, 'journal-title')
      }
      const one = async sel => (await texts(page, sel)).join(' | ')
      const reasonless = async name => {
        const said = (await texts(page, 'section.journey[data-journal]')).join(' ')
        // A phone's plan tally under Plan counts held steps with the others; no other place may.
        const tally = await texts(page, '[data-plan] > [data-plan-status] > li')
        const rest = tally.reduce((left, item) => left.replace(item, ''), said)
        check(at_ + name + ' claims no cause, activity or need to act', !/\b(blocked|because|caused|unblock|held by|paused by|waiting on|must)\b/i.test(said) && !/\d+ on hold/i.test(rest), said)
      }
      const fits = name => page.evaluate(() => ({ over: document.documentElement.scrollWidth - innerWidth,
        wide: [...document.querySelectorAll('[data-hold] *, [data-held-list] *')].filter(x => x.getClientRects().length && x.getBoundingClientRect().right > innerWidth + 1).map(x => x.tagName),
        small: innerWidth >= 768 ? [] : [...document.querySelectorAll('[data-held-list] button')].filter(x => x.getClientRects().length && x.getBoundingClientRect().height < 44).map(x => x.dataset.openStep) }))
        .then(seen => check(at_ + name + ' fits, with full-size targets', seen.over <= 0 && !seen.wide.length && !seen.small.length, seen))

      // A short plan says it on the held rows themselves, once.
      await toOverview()
      check(at_ + 'a short plan names its held work in the plan rows, with no second list or toggle',
        await page.locator('[data-held-list], [data-holds], [data-plan-summary], [data-plan-column] details').count() === 0 &&
        await page.locator('[data-journal] [data-open-step=s3]').count() === 1 && await page.locator('[data-journal] [data-open-step=s4]').count() === 1)
      check(at_ + 'the held row shows the outcome and the prerequisites by title',
        (await one('[data-step=s3] [data-hold-outcome]')) === outcome &&
        (await one('[data-step=s3] [data-hold-requires]')) === 'Prerequisites in the plan: Survey the harbor, ' + hostile, await one('[data-step=s3] [data-hold]'))
      check(at_ + 'the author and date are the plan report', (await one('[data-step=s3] [data-hold-source]')).startsWith('Plan report by First mate · '), await one('[data-step=s3] [data-hold-source]'))
      check(at_ + 'an unknown prerequisite names none and implies no reason', await page.locator('[data-step=s4] [data-hold]').count() === 0)
      check(at_ + 'a hostile prerequisite title is text', await page.locator('main img[src=x]').count() === 0 && !(await page.evaluate(() => window.__hit)))
      await reasonless('the short plan'); await fits('the short plan'); await shoot(page, `holds-short-${width}`)
      await page.locator('[data-plan] [data-open-step=s3]').click(); await until(page, 'step-title')
      check(at_ + 'the held step page lists its prerequisites and the plan report once, its outcome as Required outcome',
        (await one('[data-step-hold] [data-hold-requires]')) === 'Prerequisites in the plan: Survey the harbor, ' + hostile &&
        (await one('[data-step-hold] [data-hold-source]')).startsWith('Plan report by First mate · ') &&
        await page.locator('[data-step-hold] [data-hold-outcome]').count() === 0 && (await one('[data-requirement]')).includes(outcome), await one('[data-step-hold]'))
      await reasonless('the held step'); await fits('the held step'); await shoot(page, `holds-step-${width}`)
      await toOverview()
      await page.locator('[data-plan] [data-open-step=s4]').click(); await until(page, 'step-title')
      check(at_ + 'a held step with an unknown prerequisite says only On hold', await page.locator('[data-step-hold]').count() === 0 &&
        (await page.locator('[data-view=step] [data-meta]').innerText()).includes('On hold'))

      // A long plan lists its held work where it was a toggle, and the plan rows don't repeat it.
      await toOverview()
      await change(page, long); await page.locator('[data-held-list]').waitFor()
      check(at_ + 'a long plan lists every held step by name, directly, with no toggle', (await texts(page, '[data-held-list] [data-open-step] strong')).join() === 'Chart the channel,Mark the shoals,Lay the buoys,Light the beacon' &&
        // The heading says On hold once (ledger status-glyphs); a row adds only its role.
        await one('#journal-held') === 'On hold' && (await texts(page, '[data-held-list] [data-open-step] small')).join() === 'Engineer' &&
        await page.locator('[data-journal=ready] [data-plan-summary] details, [data-journal=ready] [data-plan-summary] summary').count() === 0, await texts(page, '[data-held-list] [data-open-step]'))
      check(at_ + 'the listed held step shows its outcome, prerequisites and plan report',
        (await one('[data-held-step]:has([data-open-step=l3]) [data-hold-outcome]')) === outcome &&
        (await one('[data-held-step]:has([data-open-step=l3]) [data-hold-requires]')) === 'Prerequisites in the plan: Survey the harbor, Sound the bay' &&
        (await one('[data-held-step]:has([data-open-step=l3]) [data-hold-source]')).startsWith('Plan report by First mate · '))
      check(at_ + 'self, repeated and missing prerequisites name none', await page.locator('[data-held-list] :is([data-hold-requires], [data-hold-source])').count() === 2 &&
        await page.locator('[data-held-step]:not(:has([data-open-step=l3])) :is([data-hold-requires], [data-hold-source])').count() === 0)
      // Home, kept behind this page, names held work too (docs/development.md, Above Deck contract checks), in the ledger's words (status-glyphs).
      const homeHeld = await page.locator('[data-home-waits] [data-wait=held] button small').evaluateAll(all => all.map(x => x.textContent))
      check(at_ + 'Home says On hold for each held step, with its role when recorded', homeHeld.join() === 'Engineer · On hold,On hold,On hold', homeHeld)
      check(at_ + 'Home names the same prerequisites and no others', await page.locator('[data-home-waits] :is([data-hold-requires], [data-hold-source])').count() === 2 &&
        await page.locator('[data-home-waits] li:not(:has([data-route-step=l3])) :is([data-hold-requires], [data-hold-source])').count() === 0)
      check(at_ + (width < 768 ? 'the phone breakdown replaces the crew tally' : 'the desktop keeps the crew tally'),
        await page.locator('[data-plan-summary] [data-home-tally] >> visible=true').count() === (width < 768 ? 0 : 1))
      check(at_ + 'the plan rows don\'t repeat the listed holds', await page.locator('[data-plan] [data-hold]').count() === 0)
      await reasonless('the long plan'); await fits('the long plan'); await shoot(page, `holds-long-${width}`)
      await page.locator('[data-held-list] [data-open-step=l3]').click(); await until(page, 'step-title')
      check(at_ + 'a listed held step opens its step', (await page.locator('#step-title').innerText()) === 'Chart the channel' && await page.locator('[data-step-hold] [data-hold-requires]').count() === 1)

      // Lost and partial reads name no prerequisite anywhere.
      await change(page, { ...long, lost: 'unreachable' }); await page.waitForFunction(() => !document.querySelector('[data-step-hold]'))
      check(at_ + 'a lost read leaves the held step with no prerequisites', await page.locator('[data-hold-requires], [data-hold-source]').count() === 0)
      await toOverview()
      check(at_ + 'a lost read still names held work, with no prerequisites', await page.locator('[data-held-step]').count() === 4 && await page.locator('[data-hold-requires], [data-hold-source]').count() === 0)
      await change(page, { ...long, partial: true, read: '2026-12-16T21:32:00Z' })
      await page.waitForFunction(() => [...document.querySelectorAll('section.journey[data-journal] [data-meta]')].some(x => x.textContent.includes('Latest entries not read')))
      check(at_ + 'a partial read names held work, with no prerequisites', await page.locator('[data-held-step]').count() === 4 && await page.locator('[data-hold-requires], [data-hold-source]').count() === 0)

      // The curated note stays as it was.
      const holdNote = 'An example note about these steps.'
      await change(page, { ...long, holdNote }); await page.locator('[data-holds]').waitFor()
      check(at_ + 'the curated hold note is unchanged', (await one('[data-holds] h2')) === 'Waiting for review' && (await one('[data-holds] p')) === holdNote &&
        await page.locator('[data-holds] [data-open-step]').count() === 4 && await page.locator('[data-held-list], [data-hold]').count() === 0)
      if (shots) { await change(page, long); if (width < 1024) await page.locator('[data-rail-toggle]').click(); await goHome(page); await page.locator('[data-home-waits]').scrollIntoViewIfNeeded(); await shoot(page, `holds-home-${width}`) }
      check(at_ + 'no page errors', !(await pressed(page)).errors.length, (await pressed(page)).errors)
      await context.close()
    })

    // A long plan on a phone: its standing in the rows' own words directly under Plan, then compact rows
    // in plan order, each with its number, its whole title and one glyph with short words, lined up down
    // the plan. Routine source and verification lines stay on the step's page; problems stay on the row.
    for (const width of [360, 390, 430, 1440]) part('Mobile plan status ' + width, async () => {
      const at_ = `at ${width}: `, phone = width < 768
      const sha = 'a'.repeat(40)
      const st = (id, title, status, more = {}) => ({ id, title, status, ...by, ...more })
      const as = (id, more = {}) => ({ entry: 've_' + id, step: id, holder: { role: 'example-role', provider: 'claude' }, ...by, checks: [], ...more })
      const pass = { ...by, by: 'inspector', ranBy: 'inspector', candidate: sha, command: 'npm test', exit: 0, independent: true, refs: [] }
      const kept = { ...by, acceptedBy: 'owner', own: true, judgment: 'Looks right.' }
      const wraps = 'Chart the channel with a title long enough to wrap across several lines on a phone'
      const steps = [
        st('m1', 'Survey the harbor', 'done', { accepted: true, assignment: as('m1', { handback, checks: [pass], accepted: kept }) }),
        st('m2', 'Sound the bay', 'done'),
        st('m3', wraps, 'running', { assignment: as('m3', { handback }) }),
        st('m4', 'Mark the shoals', 'running', { assignment: as('m4') }),
        st('m5', 'Lay the buoys', 'failed', { assignment: as('m5', { failed: { ...by, ranBy: 'inspector', other: false } }) }),
        st('m6', 'Light the beacon', 'done', { assignment: as('m6', { handback, checks: [{ ...pass, exit: 1 }], accepted: kept }) }),
        st('m7', 'Draft the notice', 'done', { assignment: as('m7', { handback, checks: [pass], accepted: kept, unknown: true }) }),
        st('m8', 'Publish the chart', 'held'),
        st('m9', 'Ring the bell', 'queued'),
        st('m10', hostile, 'waiting'),
        st('m11', 'Log the soundings', 'waiting'),
      ]
      const plan = showing(mixed, 'alpha-one', { decisions: [], steps })
      const { page, context } = await openFull(browser, { width, height: phone ? 844 : 900, theme: phone ? 'midnight' : 'fieldnotes', journal: plan })
      const toOverview = async () => {
        if (width < 1024) await page.locator('[data-rail-toggle]').click()
        await page.locator('#rail-mission-example-alpha [data-journey-row]').click(); await until(page, 'journal-title')
      }
      const tally = () => texts(page, '[data-plan] > [data-plan-status] > li')
      const shows = sel => page.locator(sel + ' >> visible=true').count()
      // Every row measured where it sits: its number, its state's words and glyph, the title's lines,
      // what a tap on its state or its middle opens, and anything wider than the screen.
      const rows = () => page.evaluate(() => [...document.querySelectorAll('[data-plan] article[data-step]')].map(row => {
        row.scrollIntoView({ block: 'center' })
        const button = row.querySelector('button[data-open-step]'), phase = row.querySelector('.phase')
        const glyphs = [...phase.querySelectorAll('svg')].filter(x => x.getClientRects().length)
        const box = row.getBoundingClientRect(), state = phase.getBoundingClientRect(), title = button.getBoundingClientRect()
        const hit = (x, y) => document.elementFromPoint(x, y)?.closest('button[data-open-step]') === button
        return { id: row.dataset.step, number: row.querySelector('.step-number').textContent.trim(), words: phase.innerText.replace(/\s+/g, ' ').trim(),
          glyphs: glyphs.length, glyphX: glyphs[0] ? Math.round((r => r.left + r.width / 2)(glyphs[0].getBoundingClientRect())) : -1, top: Math.abs(state.top - title.top),
          lines: Math.round(title.height / parseFloat(getComputedStyle(button).lineHeight)), title: button.textContent.replace(/^Step \d+, /, '').replace(/\s+/g, ' ').trim(),
          clipped: button.scrollWidth > button.clientWidth + 1 || getComputedStyle(button).textOverflow === 'ellipsis',
          height: box.height, taps: hit(state.left + state.width / 2, state.top + state.height / 2) && hit(box.left + box.width / 2, box.top + box.height / 2) && hit(title.left + 2, title.top + title.height / 2),
          wide: box.right > innerWidth + 1 || state.right > innerWidth + 1 }
      }))
      const fits = () => page.evaluate(() => ({ over: document.documentElement.scrollWidth - innerWidth,
        wide: [...document.querySelectorAll('[data-plan] *')].filter(x => x.getClientRects().length && x.getBoundingClientRect().right > innerWidth + 1).map(x => x.tagName) }))
      const order = steps.map(s => s.id).join()
      const words = ['Done', 'Reported done', 'Waiting on you', 'In progress', 'Failed', 'Reported done', 'Reported done', 'On hold', 'Queued', 'Not started', 'Not started']

      await toOverview()
      const search = page.locator('#plan-search'), filter = page.locator('#plan-filter')
      const matches = () => page.locator('[data-plan] article[data-step]:visible').evaluateAll(rows => rows.map(r=>r.dataset.step))
      await filter.selectOption({label:'On hold'})
      check(at_+'filter keeps the held step and its number', (await matches()).join()==='m8')
      await search.fill('shoals')
      check(at_+'search combines with the status', !(await matches()).length && await page.locator('[data-plan-result]').innerText()==='No matching steps')
      await filter.selectOption({label:'In progress'})
      check(at_+'search keeps the active step', (await matches()).join()==='m4')
      const moving = () => page.locator('[data-step=m4] .phase [data-lamp]').evaluate(el=>el.getAnimations({subtree:true}).length)
      await page.emulateMedia({reducedMotion:'no-preference'})
      await page.locator('[data-step=m4]').scrollIntoViewIfNeeded()
      await page.waitForTimeout(200)
      // The record gives the step to someone. Only their session says whether they are at it.
      const session = status => page.evaluate(role => { const p = window.__press; p.setCrew({ ...p.crew, roles: [...p.crew.roles.filter(r => r.name !== role.name), role] }) }, crewRole('example-role', 'Example role', status, { running: status === 'working', busy: status === 'working' }))
      const holds = page.locator('[data-step=m4] [data-assignment]')
      check(at_+'a step whose holder can’t be seen stands still and says so', await moving()===0 && (await holds.innerText()).includes('Activity unknown'))
      await session('working'); await page.waitForTimeout(200)
      check(at_+'current plan activity has motion',await moving()>0 && !/unknown|Not working/.test(await holds.innerText()))
      await session('stopped'); await page.waitForTimeout(200)
      check(at_+'it stops with the session, in the same row', await moving()===0 && (await holds.innerText()).includes('Not working') && await filter.inputValue()==='In progress')
      await session('working'); await page.waitForTimeout(200)
      await page.emulateMedia({reducedMotion:'reduce'})
      await page.waitForTimeout(100)
      check(at_+'reduced motion leaves a static state',await moving()===0)
      await page.locator('[data-plan] [data-open-step=m4]').click()
      await until(page,'step-title')
      await page.locator('header [data-crumb]').click()
      await search.waitFor()
      check(at_+'return keeps query and status',await search.inputValue()==='shoals' && await filter.inputValue()==='In progress' && (await matches()).join()==='m4')
      await page.locator('[data-plan-clear]').click()
      check(at_+'clearing brings the whole plan back',(await matches()).length===steps.length)
      const seen = await rows()
      check(at_ + 'the plan keeps its order and step numbers', seen.map(r => r.id).join() === order && seen.map(r => r.number).join() === steps.map((s, i) => i + 1).join(), seen.map(r => r.id + ':' + r.number))
      check(at_ + 'each row shows one glyph and its short words, with Waiting on you only for the waiting handback', seen.every(r => r.glyphs === 1) && seen.map(r => r.words).join() === words.join(), seen.map(r => r.words + '/' + r.glyphs))
      check(at_ + 'titles are whole, wrapping where they need to', seen.every(r => !r.clipped) && seen.map(r => r.title).join() === steps.map(s => s.title).join() &&
        (!phone || seen.find(r => r.id === 'm3').lines >= 2), seen.map(r => r.title + '/' + r.lines + (r.clipped ? '/clipped' : '')))
      check(at_ + 'a hostile title stays text', await page.locator('main img[src=x]').count() === 0 && !(await page.evaluate(() => window.__hit)))
      check(at_ + 'the steps stay named for assistive technology', await page.getByRole('button', { name: 'Step 3, ' + wraps }).count() === 1 &&
        await page.locator('[data-plan] > [data-plan-status]').getAttribute('aria-label') === 'Plan status')
      const fit = await fits()
      check(at_ + 'the plan fits the screen', fit.over <= 0 && !fit.wide.length && seen.every(r => !r.wide), fit)
      if (phone) {
        const expected = ['1 of 11 accepted', '1 needs you', '1 failed', '1 failed verification', '1 may be out of date', '1 in progress', '1 queued', '1 step on hold', '3 reported done', '2 not started']
        check(at_ + 'a status breakdown sits directly under Plan, in the rows\' own words', await shows('#journal-plan + [data-plan-status]') === 1 && (await tally()).join() === expected.join(), await tally())
        check(at_ + 'the breakdown is said once: no second count line, bar, toggle, chip or percentage',
          await shows('[data-plan] [data-progress-label], [data-plan] [data-progress-track], [data-plan-summary] [data-home-tally]') === 0 &&
          await page.locator('[data-plan] :is(details, summary, [role=switch], input:not([type=search]))').count() === 0 && !(await texts(page, '[data-plan]')).join(' ').includes('%') &&
          await page.evaluate(() => [...document.querySelectorAll('[data-plan-status] > li')].every(li => { const s = getComputedStyle(li)
            return s.borderTopStyle === 'none' && s.backgroundColor === 'rgba(0, 0, 0, 0)' })))
        for (const i of [2,3,4,7]) {
          const jump = page.locator('[data-plan-jump="' + steps[i].id + '"]')
          await jump.click()
          check(at_ + 'jump to ' + words[i] + ' stays in the plan and focuses its row',
            await page.evaluate(id => document.activeElement?.dataset.openStep === id &&
              !!document.activeElement.closest('article[data-step]'),steps[i].id))
        }
        check(at_ + 'the state glyphs line up down the plan, beside each title', new Set(seen.map(r => r.glyphX)).size === 1 && seen.every(r => r.top <= 4), seen.map(r => r.glyphX + '/' + r.top))
        check(at_ + 'every row opens its step from its state, its middle or its title, at full size', seen.every(r => r.taps && r.height >= 44), seen.filter(r => !r.taps || r.height < 44).map(r => r.id + '/' + r.height))
        const lines = await texts(page, '[data-plan] [data-verification]')
        check(at_ + 'routine source and verification lines leave the rows; problems stay', await shows('[data-plan] [data-source]') === 0 &&
          await page.locator('[data-plan] [data-verification]:not([data-problem])').count() === 1 && await shows('[data-plan] [data-verification]:not([data-problem])') === 0 &&
          lines.length === 3 && lines[0].startsWith('Verification failed') && lines[1].startsWith('Verification failed') && lines[2].startsWith('Evidence may be out of date') &&
          await shows('[data-plan] [data-holder]') === 6, lines)
        check(at_ + 'a failed check reads as a failure on its row', await page.evaluate(() => getComputedStyle(document.querySelector('[data-step=m6] [data-verification]')).color ===
          getComputedStyle(document.querySelector('[data-step=m5] .phase')).color))
      } else {
        check(at_ + 'the desktop keeps its rows and summary, with no phone breakdown', await page.locator('[data-plan] > [data-plan-status]').count() === 1 && await shows('[data-plan-status]') === 0 &&
          await shows('[data-plan] [data-progress-label]') === 1 && (await texts(page, '[data-plan] [data-verification]')).length === 4 &&
          await page.evaluate(() => { const r = document.querySelector('[data-step=m1]'), p = r.querySelector('.phase').getBoundingClientRect(), b = r.querySelector('[data-open-step]').getBoundingClientRect()
            return p.left > b.right && Math.abs(p.top - b.top) <= 4 }))
      }
      await shoot(page, `mobile-plan-${width}`)

      // The step keeps what the row leaves out.
      await page.locator('[data-plan] [data-open-step=m1]').evaluate(b => b.click()); await until(page, 'step-title')
      check(at_ + 'the step page says who verified it', (await texts(page, '[data-view=step] [data-stands]')).join().includes('Verified by'), await texts(page, '[data-view=step] [data-stands]'))
      await toOverview()

      // With First mate's review note in place of the summary, the breakdown stays under Plan and names held work as the note does.
      const holdNote = 'An example note about these steps.'
      await change(page, { ...plan, holdNote, steps: steps.map(s => s.id === 'm4' ? st('m4', 'Mark the shoals', 'waiting') : s), read: '2026-12-16T21:31:00Z' })
      await page.locator('[data-holds]').waitFor()
      if (phone) {
        await page.waitForFunction(() => [...document.querySelectorAll('[data-plan-status] > li')].some(li => li.innerText.includes('waiting for review')))
        const expected = ['1 of 11 accepted', '1 needs you', '1 failed', '1 failed verification', '1 may be out of date', '1 queued', '1 waiting for review', '3 reported done', '3 not started']
        check(at_ + 'under a review note the breakdown stays directly under Plan', await shows('[data-holds]') === 1 && await shows('#journal-plan + [data-plan-status]') === 1 &&
          (await tally()).join() === expected.join(), await tally())
        check(at_ + 'held work under review never reads as a wait', (await texts(page, '[data-step=m8] .phase')).join() === 'On hold' && (await texts(page, '[data-holds] h2')).join() === 'Waiting for review')
        const again = await fits()
        check(at_ + 'the plan under a review note fits the screen', again.over <= 0 && !again.wide.length, again)
        await shoot(page, `mobile-plan-holds-${width}`)
      } else check(at_ + 'the desktop keeps the review note with no phone breakdown', await shows('[data-holds]') === 1 && await shows('[data-plan-status]') === 0)

      // A read that is not complete says so before its counts, as Home does (ux-contracts PAUSE bars "Last known").
      await change(page, { ...plan, partial: true, read: '2026-12-16T21:32:00Z' })
      await page.waitForFunction(() => [...document.querySelectorAll('section.journey[data-journal] [data-meta]')].some(x => x.textContent.includes('Latest entries not read')))
      if (phone) check(at_ + 'a partial read says Update incomplete before its counts', (await tally())[0] === 'Update incomplete · 1 of 11 accepted' && (await tally()).includes('1 step on hold') &&
        await shows('[data-plan-summary] [data-home-tally]') === 0, await tally())
      else check(at_ + 'a partial read says so in the desktop summary, with no counts', (await texts(page, '[data-plan-summary] [data-home-note]')).join() === 'Activity update incomplete.' &&
        await shows('[data-plan-summary] [data-home-tally]') === 0 && await shows('[data-plan-status]') === 0, await texts(page, '[data-plan-summary]'))
      check(at_ + 'no page errors', !(await pressed(page)).errors.length, (await pressed(page)).errors)
      await context.close()
    })

    // A long plan with nothing in hand and nothing waiting leads with First mate's plan note, then the
    // selected discussion, then held work and the plan. Anything less trustworthy keeps the usual Overview.
    for (const width of [390, 1440]) part('Voyage briefing ' + width, async () => {
      const at_ = `at ${width}: `
      const st = (id, title, status, more = {}) => ({ id, title, status, ...by, ...more })
      const planNote = 'An example note on where the plan stands, short enough to read at a glance.'
      // Read only, as the phone adapter shows it: no Sitting.
      const base = showing(mixed, 'alpha-one', { decisions: [], sitting: undefined, steps: [st('b1', 'Survey the harbor', 'done'), st('b2', 'Sound the bay', 'done'),
        st('b3', 'Chart the channel', 'held', { requires: ['b1', 'b2'] }), st('b4', 'Draft the notice', 'waiting'), st('b5', 'Mark the shoals', 'waiting'),
        st('b6', 'Lay the buoys', 'waiting'), st('b7', 'Light the beacon', 'waiting'), st('b8', 'Publish the chart', 'waiting')],
        crewReview: { voyage: 'alpha-one', connected: true, title: 'Example discussion', question: 'An example request?', replies: [{ text: 'An example reply.', original: true }],
          history: [{ question: 'An earlier example request?', replies: [{ text: 'An earlier reply.', original: true }] }] } })
      const brief = { ...base, voyage: { ...base.voyage, goal, planNote } }
      const { page, context } = await openFull(browser, { width, height: width < 500 ? 844 : 900, theme: width < 500 ? 'midnight' : 'fieldnotes', journal: brief })
      const toOverview = async () => {
        if (width < 1024) await page.locator('[data-rail-toggle]').click()
        await page.locator('#rail-mission-example-alpha [data-journey-row]').click(); await until(page, 'journal-title')
      }
      const before = (a, b) => page.evaluate(([a, b]) => { const x = document.querySelector(a), y = document.querySelector(b)
        return !!x && !!y && !!(x.compareDocumentPosition(y) & Node.DOCUMENT_POSITION_FOLLOWING) }, [a, b])
      const journalText = async () => (await texts(page, 'section.journey[data-journal]')).join(' ')

      await toOverview()
      check(at_ + 'the plan note leads the Overview, in place of the goal', (await texts(page, '[data-voyage-views] + [data-plan-note]')).join() === planNote &&
        await page.locator('section.journey[data-briefing] > .voyage-goal').count() === 0)
      check(at_ + 'the goal stays with the full Plan', (await texts(page, '[data-plan] [data-plan-goal]')).join() === goal)
      const link = page.locator('[data-read-thread][data-selected-discussion]')
      const said = (await link.innerText()).replace(/\s+/g, ' ').trim()
      check(at_ + 'the selected discussion is named, attributed and never called latest or active', said === 'Selected discussion Example discussion First mate and Engineer', said)
      // Two columns read the left one down and then the right. One column has the conversation above the plan, and the crew after it.
      check(at_ + 'the plan comes first, then the selected discussion before held work', await before('[data-selected-discussion]', '[data-held-list]') &&
        await before('[data-plan] [data-step]', '[data-selected-discussion]') && (width >= 1200 || await before('[data-kind=conversation]', '[data-plan]')) &&
        await page.locator('[data-plan] [data-step]').count() === 8)
      // The block for it says so where he put it, and nothing else does.
      check(at_ + 'one Nothing needs you, and no extra toggle or card', await page.locator('section.journey[data-journal] [data-needs-you]').count() === 0 && (await journalText()).split('Nothing needs you').length === 2 &&
        await page.locator('[data-columns] > details, [data-briefing] [data-plan-summary] details, [data-columns] > [data-review-thread]').count() === 0)
      check(at_ + 'Read only stays visible, understated', (await texts(page, 'section.journey[data-briefing] > [data-meta]')).join().includes('Read only') && await page.evaluate(() =>
        parseFloat(getComputedStyle(document.querySelector('[data-briefing] > [data-meta]')).fontSize) < parseFloat(getComputedStyle(document.querySelector('[data-plan-note]')).fontSize)))
      const fit = await page.evaluate(() => ({ over: document.documentElement.scrollWidth - innerWidth, link: document.querySelector('[data-selected-discussion]').getBoundingClientRect().height }))
      check(at_ + 'the briefing fits, with a full-size link', fit.over <= 0 && fit.link >= 44, fit)
      await shoot(page, `voyage-briefing-${width}`)
      await link.click()
      const reader = page.locator('dialog[data-thread-reader]')
      await page.waitForFunction(() => document.querySelector('dialog[data-thread-reader]')?.open)
      check(at_ + 'the link opens the accessible reader with the whole discussion', (await reader.getAttribute('aria-label')) === 'Crew exchanges' &&
        (await reader.innerText()).includes('An example request?') && (await reader.innerText()).includes('Earlier requests'))
      await reader.locator('[data-close-thread]').click()
      await page.waitForFunction(() => !document.querySelector('dialog[data-thread-reader]')?.open)
      check(at_ + 'Back to Voyage closes the reader', true)

      // Without a note: the usual Overview, with the selected discussion moved ahead of held work.
      await change(page, { ...brief, voyage: { ...brief.voyage, planNote: undefined }, read: '2026-12-16T21:31:00Z' })
      await page.waitForFunction(() => !document.querySelector('[data-briefing]'))
      check(at_ + 'without a note the goal leads, the link keeps its words and comes before held work',
        (await texts(page, 'section.journey > .voyage-goal')).join() === goal && (await link.count()) === 0 &&
        (await page.locator('[data-read-thread]').innerText()).trim() === 'Read 2 crew exchanges' && await before('[data-read-thread]', '[data-held-list]') &&
        (await journalText()).includes('Nothing needs you'))
      await change(page, brief); await page.locator('[data-briefing]').waitFor()
      // A real request, a step in hand or a partial read: no briefing.
      for (const [name, next] of [['a request', { decisions: [ask] }], ['a step in progress', { steps: brief.steps.map(s => s.id === 'b4' ? { ...s, status: 'running' } : s) }],
        ['a partial read', { partial: true }]]) {
        await change(page, { ...brief, ...next, read: '2026-12-16T21:32:00Z' }); await page.waitForFunction(() => !document.querySelector('[data-briefing]'))
        check(at_ + `${name} keeps the usual Overview`, await page.locator('[data-plan-note], [data-selected-discussion]').count() === 0 &&
          (await texts(page, 'section.journey > .voyage-goal')).join() === goal)
        await change(page, brief); await page.locator('[data-briefing]').waitFor()
      }
      // Needs you is only for what the owner can act on here (ux-contracts REQUEST): read only, the request is listed under Home's heading (ledger voyage-overview-briefing).
      const request = page.locator('section.journey[data-journal] li[data-need=ve_7]')
      await change(page, { ...brief, decisions: [ask], read: '2026-12-16T21:33:00Z' }); await request.waitFor()
      check(at_ + 'read only, a real request is listed, never as Needs you', (await request.innerText()).includes(ask.question) && (await request.innerText()).includes('Decision requested') &&
        (await texts(page, '#journal-waiting > span:first-child')).join() === 'Pending work' && !(await journalText()).includes('Needs you'), await journalText())
      await shoot(page, `voyage-read-only-${width}`)
      await change(page, { ...brief, decisions: [ask], partial: true, read: '2026-12-16T21:33:30Z' })
      await page.waitForFunction(() => document.querySelector('section.journey[data-journal] > [data-meta]').textContent.includes('Latest entries not read'))
      check(at_ + 'an incomplete read lists it as a previous update', (await texts(page, '#journal-waiting > span:first-child')).join() === 'Previous updates' && await request.isVisible(), await texts(page, '#journal-waiting'))
      await change(page, { ...brief, decisions: [ask], sitting: {}, read: '2026-12-16T21:34:00Z' })
      await page.waitForFunction(() => !document.querySelector('section.journey[data-journal] > [data-meta]').textContent.includes('Read only'))
      check(at_ + 'a real request the owner can answer is listed under Needs you', (await texts(page, '#journal-waiting')).join().includes('Needs you') && await request.isVisible(), await texts(page, '#journal-waiting'))
      check(at_ + 'no page errors', !(await pressed(page)).errors.length, (await pressed(page)).errors)
      await context.close()
    })

    // A trustworthy pending proposal on its active step is linked straight from the Voyage to its
    // diff, with the file count and the project unchanged. No approval here; stale ones disappear.
    for (const width of [390, 1440]) part('Proposed change review ' + width, async () => {
      const at_ = `at ${width}: `
      const st = (id, title, status, more = {}) => ({ id, title, status, ...by, ...more })
      const task = st('p2', 'Keep the review with the right assignment', 'running', { assignment: { entry: 've_12', step: 'p2', holder: { role: 'engineer', provider: 'claude' }, ...by, checks: [] } })
      const file = (relative, oldText, newText) => ({ relative, oldText, newText, copy: 'proposed', check: 'not-run' })
      const files = [
        file("policy.cjs", "module.exports = function visible(change, step) {\n  return change.step === step.id\n}\n", "module.exports = function visible(change, step) {\n  if (!change || !step || !step.assignment) return false\n  if (step.status !== 'running') return false\n  return change.step === step.id &&\n    change.revision === step.revision &&\n    change.voyage === step.voyage &&\n    change.entry === step.assignment.entry\n}\n"),
        file("review-key.cjs", "module.exports = change => change.step\n", "module.exports = ({voyage, revision, step, entry}) =>\n  JSON.stringify([voyage, revision, step, entry])\n"),
        file("status.cjs", "module.exports = 'Ready'\n", "const visible = require('./policy.cjs')\nmodule.exports = (change, step) =>\n  visible(change, step) ? 'Review change' : 'Assignment changed'\n")
      ]
      const localChange = { ...files[0], files, voyage: 'alpha-one', revision: 1, step: 'p2', entry: 've_12' }
      const plain = showing(mixed.map(row=>row.slug==='alpha-one'?{...row,title:'Review crew changes',missionTitle:'Work inside Marlotte'}:row), 'alpha-one', { decisions: [], steps: [st('p1', 'Trace how the app selects a proposal', 'done'), task, st('p3', 'Check reassignment and recovery', 'waiting')] })
      const journal = { ...plain, localChange }
      const { page, context } = await openFull(browser, { width, height: width < 500 ? 844 : 900, theme: width < 500 ? 'midnight' : 'fieldnotes', journal })
      const homeText = async () => (await texts(page, '[data-home-brief]')).join(' ')
      const homeWith = await homeText()
      await change(page, { ...plain, read: '2026-12-16T21:31:00Z' }); await page.waitForTimeout(100)
      // A proposal waits on the owner, and with nothing waiting Home says nothing about it.
      check(at_ + 'a proposal changes nothing else on Home', homeWith === await homeText() && !homeWith.includes('Nothing needs you'), [homeWith, await homeText()])
      await change(page, journal)
      if (width < 1024) await page.locator('[data-rail-toggle]').click()
      await page.locator('#rail-mission-example-alpha [data-journey-row]').click(); await until(page, 'journal-title')
      const link = page.locator('[data-current-work] [data-review-changes][data-open-step=p2]')
      await link.waitFor()
      check(at_ + 'the link names the review and the three files', (await link.innerText()).replace(/\s+/g, ' ').trim() === 'Review changes · 3 proposed files')
      check(at_ + 'the project is said to be unchanged', (await texts(page, '[data-proposal-review] [data-project-unchanged]')).join() === 'Your project is unchanged.')
      const journalText = async () => (await texts(page, 'section.journey[data-journal]')).join(' ')
      check(at_ + 'one Nothing needs you, and no duplicate status', (await journalText()).split('Nothing needs you').length === 2 &&
        await page.locator('section.journey [data-needs-you]').count() === 0 && !(await journalText()).includes('Ready to review') &&
        await page.locator('[data-review-changes]').count() === 1)
      check(at_ + 'no approval in the Voyage', await page.locator('[data-proposal-review] form, [data-proposal-review] [data-sitting-action], [data-proposal-review] textarea').count() === 0 &&
        !/approve|accept/i.test(await page.locator('[data-proposal-review]').innerText()))
      const fit = await page.evaluate(() => ({ over: document.documentElement.scrollWidth - innerWidth, link: document.querySelector('[data-review-changes]').getBoundingClientRect().height }))
      check(at_ + 'it fits, with a full-size link', fit.over <= 0 && fit.link >= 44, fit)
      await shoot(page, `proposed-change-${width}`)
      await link.click(); await until(page, 'step-title')
      check(at_ + 'the link opens the step with all three diffs', (await page.locator('#step-title').innerText()).trim() === task.title &&
        (await texts(page, '[data-file-set] > h2')).join() === '3 proposed changes' && await page.locator('[data-file-set] > [data-pilot-review] table:visible').count() === 3)
      check(at_ + 'the step says the project is unchanged and where to decide', (await texts(page, '[data-project-unchanged]')).join() === 'Your project is unchanged.' &&
        (await journalText()).includes('Choose Crew → Review proposed change… to decide.'))
      await shoot(page, `proposed-change-step-${width}`)

      // Back on the overview, a real request stays first and Needs you keeps its guidance.
      if (width < 1024) await page.locator('[data-rail-toggle]').click()
      await page.locator('#rail-mission-example-alpha [data-journey-row]').click(); await until(page, 'journal-title')
      await change(page, { ...journal, decisions: [ask], read: '2026-12-16T21:32:00Z' }); await page.locator('li[data-need=ve_7]').waitFor()
      check(at_ + 'a real request is still listed with the link', (await texts(page, '#journal-waiting')).join().includes('Needs you') && await link.count() === 1)
      // Stale or untrusted: no link, and the usual overview returns.
      for (const [name, next] of [['a newer revision', { revision: 2 }], ['another assignment', { localChange: { ...localChange, entry: 've_99' } }],
        ['a step no longer running', { steps: plain.steps.map(s => s.id === 'p2' ? { ...s, status: 'done' } : s) }], ['a partial read', { partial: true }],
        ['a saved copy', { localChange: { ...localChange, copy: 'saved' } }], ['an expired replay', { localChange: { ...localChange, replay: 'expired' } }]]) {
        await change(page, { ...journal, ...next, read: '2026-12-16T21:33:00Z' }); await page.locator('[data-review-changes]').waitFor({ state: 'detached' })
        check(at_ + `${name} shows no review link`, await page.locator('[data-review-changes], [data-proposal-review]').count() === 0)
        await change(page, journal); await link.waitFor()
      }
      check(at_ + 'no page errors', !(await pressed(page)).errors.length, (await pressed(page)).errors)
      await context.close()
    })

    // Once the proposal is a saved private copy with checks, the Voyage links straight to the results.
    // Opening them runs nothing; a rerun is its own press. Stale reads and other assignments show nothing.
    for (const width of [390, 1440]) part('Saved copy checks ' + width, async () => {
      const at_ = `at ${width}: `
      const st = (id, title, status, more = {}) => ({ id, title, status, ...by, ...more })
      const task = st('c2', 'Raise the daily limit from 8 to 10 questions', 'running', { assignment: { entry: 've_14', step: 'c2', holder: { role: 'engineer', provider: 'claude' }, ...by, checks: [] } })
      const file = (relative, oldText, newText, check) => ({ relative, oldText, newText, copy: 'saved', check })
      const files = [file('quiz/config.cjs', 'module.exports = {\n  dailyQuestions: 8\n}\n', 'module.exports = {\n  dailyQuestions: 10\n}\n', 'passed'),
        file('quiz/round.cjs', 'const left = limit - asked\n', 'const left = Math.max(0, limit - asked\n', 'failed'),
        file('quiz/README.md', 'Eight questions a day.\n', 'Ten questions a day.\n', 'passed')]
      const localChange = { ...files[1], files, voyage: 'alpha-one', revision: 1, step: 'c2', entry: 've_14', ticket: 'checks-fixture',
        runs: ['passed', 'failed'], fileRuns: [['passed', 'passed', 'passed'], ['passed', 'failed', 'passed']] }
      const plain = showing(mixed, 'alpha-one', { decisions: [], steps: [st('c1', 'Find where the limit is set', 'done'), task, st('c3', 'Try a full quiz', 'waiting')] })
      const journal = { ...plain, localChange }
      const { page, context } = await openFull(browser, { width, height: width < 500 ? 844 : 900, theme: width < 500 ? 'midnight' : 'fieldnotes', journal })
      const homeText = async () => (await texts(page, '[data-home-brief]')).join(' ')
      const homeWith = await homeText()
      await change(page, { ...plain, read: '2026-12-16T21:31:00Z' }); await page.waitForTimeout(100)
      check(at_ + 'Home is unchanged by saved checks', homeWith === await homeText(), [homeWith, await homeText()])
      await change(page, journal)
      const toOverview = async () => {
        if (width < 1024) await page.locator('[data-rail-toggle]').click()
        await page.locator('#rail-mission-example-alpha [data-journey-row]').click(); await until(page, 'journal-title')
      }
      await toOverview()
      const link = page.locator('[data-current-work] [data-view-checks][data-open-step=c2]')
      await link.waitFor()
      check(at_ + 'the status line keeps its words', (await texts(page, '[data-current-work] [data-local-change][data-inconsistent]')).join() === 'Inconsistent results · Latest · Syntax failed')
      const said = (await link.innerText()).replace(/\s+/g, ' ').trim()
      check(at_ + 'one specific link names the files and runs', said === 'View checks · 3 files · 2 runs' && await page.locator('[data-view-checks]').count() === 1, said)
      check(at_ + 'the link never suggests running or landing anything', !/run checks|again|land|merge|apply|approve/i.test(said))
      check(at_ + 'no extra toggle and no proposal link', await page.locator('[data-current-work] details, [data-checks-review] details, [data-review-changes]').count() === 0)
      const fit = await page.evaluate(() => ({ over: document.documentElement.scrollWidth - innerWidth, link: document.querySelector('[data-view-checks]').getBoundingClientRect().height }))
      check(at_ + 'it fits, with a full-size link', fit.over <= 0 && fit.link >= 44, fit)
      await shoot(page, `saved-checks-${width}`)

      await link.click(); await until(page, 'step-title')
      check(at_ + 'opening the results starts no recheck', await page.evaluate(() => !window.repeatTicket) && !(await pressed(page)).acts.length)
      check(at_ + 'what was tested, run by run, with the failure and mixed result in context', JSON.stringify(await texts(page, '[data-check-summary] li[data-file-check]')) === JSON.stringify([
        'quiz/config.cjs · Syntax · Passed → Passed', 'quiz/round.cjs · Syntax · Passed → Failed · Mixed results', 'quiz/README.md · Syntax · Passed → Passed']) &&
        await page.locator('[data-check-summary] [data-file-check=failed][data-mixed]').count() === 1, await texts(page, '[data-check-summary] li'))
      check(at_ + 'the summary says viewing runs nothing', (await texts(page, '[data-check-summary] > p')).join() === 'Saved results from 2 runs on a private copy of 3 files. Viewing them runs nothing.')
      check(at_ + 'native replay, inconsistency and history stay', await page.locator('[data-repeat-syntax] [data-inconsistent]').count() === 1 &&
        await page.locator('[data-repeat-syntax] details').count() === 1 && (await texts(page, '[data-file-set] > h2')).join() === '3 files · Local copy')
      const step = await page.evaluate(() => ({ over: document.documentElement.scrollWidth - innerWidth }))
      check(at_ + 'the results fit', step.over <= 0, step)
      await shoot(page, `saved-checks-step-${width}`)
      const rerun = page.locator('[data-repeat-syntax] [data-recheck=checks-fixture]')
      check(at_ + 'the rerun is a separate, explicit press', (await rerun.innerText()).trim() === 'Run syntax check again…' && await page.evaluate(() => !window.repeatTicket))
      await rerun.click()
      check(at_ + 'pressing it sends only its ticket', await page.evaluate(() => window.repeatTicket === 'checks-fixture'))

      // No false green: a file never checked says so.
      await change(page, { ...journal, localChange: { ...localChange, runs: ['passed'], fileRuns: [['passed', 'not-run', 'passed']], files: files.map((f, i) => i === 1 ? { ...f, check: 'not-run' } : f) }, read: '2026-12-16T21:32:00Z' })
      await page.locator('[data-check-summary] li[data-file-check=not-run]').waitFor()
      check(at_ + 'an unchecked file is never shown as passed', (await texts(page, '[data-check-summary] li[data-file-check=not-run]')).join() === 'quiz/round.cjs · Syntax · Not run')
      // A changed assignment discloses nothing on the step.
      await change(page, { ...journal, localChange: { ...localChange, entry: 've_99' }, read: '2026-12-16T21:33:00Z' })
      await page.locator('[data-check-summary]').waitFor({ state: 'detached' })
      check(at_ + 'another assignment hides the results', await page.locator('[data-check-summary], [data-repeat-syntax], [data-file-set]').count() === 0)
      await change(page, journal); await page.locator('[data-check-summary]').waitFor()

      // Stale, untrusted or still a proposal: no View checks on the overview.
      await toOverview(); await link.waitFor()
      for (const [name, next] of [['a newer revision', { revision: 2 }], ['another assignment', { localChange: { ...localChange, entry: 've_99' } }],
        ['a step no longer running', { steps: plain.steps.map(s => s.id === 'c2' ? { ...s, status: 'done' } : s) }], ['a partial read', { partial: true }],
        ['an expired replay', { localChange: { ...localChange, replay: 'expired' } }], ['a single file', { localChange: { ...localChange, files: files.slice(0, 1), fileRuns: [['passed'], ['passed']] } }],
        ['an unreviewed proposal', { localChange: { ...localChange, copy: 'proposed', check: 'not-run', files: files.map(f => ({ ...f, copy: 'proposed', check: 'not-run' })) } }]]) {
        await change(page, { ...journal, ...next, read: '2026-12-16T21:34:00Z' }); await page.locator('[data-view-checks]').waitFor({ state: 'detached' })
        check(at_ + `${name} shows no View checks`, await page.locator('[data-view-checks], [data-checks-review]').count() === 0)
        if (name === 'an unreviewed proposal') check(at_ + 'the proposal keeps its own link', await page.locator('[data-review-changes]').count() === 1)
        await change(page, journal); await link.waitFor()
      }
      check(at_ + 'no page errors', !(await pressed(page)).errors.length, (await pressed(page)).errors)
      await context.close()
    })

    // Replies the host marks proposal:true are the Engineer's proposal for discussion: named as such,
    // the session told apart, escaped, with no control and nothing read as approved.
    for (const width of [390, 1440]) part('Engineer proposal replies ' + width, async () => {
      const at_ = `at ${width}: `
      const proposal = 'When the quiz reopens, keep every fully saved answer and pick up at the first unanswered question, saying how many carried over. ' +
        'If the quiz changed or the saved answers can’t be confirmed, say so and let the player start fresh or continue with only the answers that still match.'
      const ordinary = 'Saved answers are written once per question, so a half-written answer never counts.'
      const crewReview = { voyage: 'alpha-one', connected: true, subject: 'First mate and Engineer', title: 'Quiz resume',
        question: 'Propose in two plain sentences how a quiz should resume after an interruption when some answers are already saved.',
        replies: [{ text: proposal, original: true, proposal: true }, { text: ordinary, original: true }, { text: 'A different session suggests ' + hostile, original: false, proposal: true }],
        history: [{ title: 'Earlier request', question: 'Where are answers saved?', replies: [{ text: 'With the quiz, one per question.', original: true }] }] }
      const journal = showing(mixed, 'alpha-one', { decisions: [], steps: [going], crewReview })
      const { page, context } = await openFull(browser, { width, height: width < 500 ? 844 : 900, theme: width < 500 ? 'midnight' : 'fieldnotes', journal })
      if (width < 1024) await page.locator('[data-rail-toggle]').click()
      await page.locator('#rail-mission-example-alpha [data-journey-row]').click(); await until(page, 'journal-title')
      const thread = page.locator('[data-review-thread]')
      await thread.waitFor()
      const titles = await texts(page, '[data-review-thread] > [data-review-line] > div > strong, [data-review-thread] > [role=group] > [data-review-line] > div > strong')
      check(at_ + 'authorship and session are clear', JSON.stringify(titles) === JSON.stringify(['First mate', 'Engineer proposal', 'Engineer', 'Engineer proposal · Different session']), titles)
      check(at_ + 'each proposal says it is for discussion, the ordinary reply says nothing extra',
        JSON.stringify(await texts(page, '[data-review-proposal] [data-proposal-note]')) === JSON.stringify(['For discussion. Nothing is approved or changed.', 'For discussion. Nothing is approved or changed.']) &&
        await page.locator('[data-review-line]:not([data-review-proposal]) [data-proposal-note]').count() === 0)
      check(at_ + 'the proposal reads word for word', (await texts(page, '[data-review-proposal] p')).join('|') === proposal + '|A different session suggests ' + hostile)
      // Role avatars are the only images: each a face directly in its line, never in a reply body.
      const inert = await page.evaluate(() => {
        const t = document.querySelector('[data-review-thread]'), lines = t.querySelectorAll('[data-review-line]')
        const imgs = [...t.querySelectorAll('img')]
        return { hit: !!window.__hit,
          strayImages: imgs.filter(i => !(i.matches('img.face[data-face][alt=""]') && i.parentElement.matches('[data-review-line]') && i === i.parentElement.firstElementChild)).length,
          tooMany: imgs.length > lines.length,
          bodyElements: [...t.querySelectorAll('[data-review-line] p')].reduce((n, p) => n + p.childElementCount, 0),
          unexpected: [...t.querySelectorAll('[data-review-line] > div *')].filter(x => !x.matches('strong, small[data-proposal-note], p, details, summary')).map(x => x.tagName),
          handlers: [...t.querySelectorAll('*')].flatMap(x => [...x.attributes].filter(a => /^on/i.test(a.name)).map(a => x.tagName + '[' + a.name + ']')) } })
      check(at_ + 'hostile text stays inert: only expected avatars, nothing injected in reply bodies, no handlers',
        !inert.hit && !inert.strayImages && !inert.tooMany && !inert.bodyElements && !inert.unexpected.length && !inert.handlers.length, inert)
      check(at_ + 'no control on any reply', await thread.locator('button, a, form, input, textarea, select, [data-sitting-action], [data-recheck], [data-open-step]').count() === 0)
      check(at_ + 'no proposal text kept in any attribute', await page.evaluate(() => ![...document.querySelectorAll('[data-review-thread] *')].some(el =>
        [...el.attributes].some(a => a.value.includes('quiz reopens') || a.value.includes('onerror')))))
      await thread.locator('[data-review-proposal] p').first().click()
      check(at_ + 'reading a proposal sends nothing', !(await pressed(page)).acts.length && !(await pressed(page)).sent.length && !(await pressed(page)).chosen.length)
      const fit = await page.evaluate(() => ({ over: document.documentElement.scrollWidth - innerWidth,
        wide: [...document.querySelectorAll('[data-review-thread] *')].filter(x => x.getClientRects().length && x.getBoundingClientRect().right > innerWidth + 1).length }))
      check(at_ + 'it fits', fit.over <= 0 && !fit.wide, fit)
      await thread.scrollIntoViewIfNeeded(); await shoot(page, `engineer-proposal-${width}`)
      // Only proposal:true marks a proposal; absent or another value is an ordinary reply.
      await change(page, { ...journal, crewReview: { ...crewReview, replies: [{ text: proposal, original: true }, { text: ordinary, original: false, proposal: 'true' }] }, read: '2026-12-16T21:31:00Z' })
      await page.locator('[data-review-proposal]').first().waitFor({ state: 'detached' })
      check(at_ + 'without the flag, replies are ordinary', JSON.stringify(await texts(page, '[data-review-thread] > [role=group] > [data-review-line] > div > strong')) === JSON.stringify(['Engineer', 'Engineer · Different session']) &&
        await page.locator('[data-proposal-note]').count() === 0)
      check(at_ + 'no page errors', !(await pressed(page)).errors.length, (await pressed(page)).errors)
      await context.close()
    })

    // A proposal arriving on the same selected conversation: the owner keeps their place, what they
    // opened and their focus, and sees the new reply. Another selection starts as drawn.
    for (const width of [390, 1440]) part('Proposal arrives in place ' + width, async () => {
      const at_ = `at ${width}: `
      const long = n => Array.from({ length: 18 }, (_, i) => `${n}.${i + 1} Saved answers stay with the quiz, one per question, written once.`).join('\n')
      const earlier = n => ({ title: `Earlier request ${n}`, question: `Earlier question ${n} about the quiz.`, replies: [{ text: long(n), original: true }] })
      const question = 'Propose how a quiz should resume after an interruption when some answers are already saved. ' + 'Keep the saved answers exactly as recorded. '.repeat(5)
      const crewReview = { voyage: 'alpha-one', connected: true, selection: 'sel-quiz', subject: 'First mate and Engineer', title: 'Quiz resume', question,
        replies: [{ text: 'Looking at how answers are saved first.', original: true }], history: [earlier(1), earlier(2), earlier(3)] }
      const arrived = { ...crewReview, replies: [...crewReview.replies, { text: 'Resume at the first unanswered question and say how many answers carried over.', original: true, proposal: true }] }
      const journal = showing(mixed, 'alpha-one', { decisions: [], workKey: 'quiz-work', crewReview })
      const { page, context } = await openFull(browser, { width, height: width < 500 ? 844 : 900, theme: width < 500 ? 'midnight' : 'fieldnotes', journal })
      if (width < 1024) await page.locator('[data-rail-toggle]').click()
      await page.locator('#rail-mission-example-alpha [data-journey-row]').click(); await until(page, 'journal-title')
      const thread = page.locator('[data-review-thread]')
      await thread.waitFor()
      const history = n => thread.locator('details[data-review-history] > summary').nth(n)
      const opened = () => thread.locator('details').evaluateAll(a => a.map(d => d.open).join())
      const focused = () => page.evaluate(() => [...document.querySelectorAll('[data-review-thread] summary')].indexOf(document.activeElement))
      const place = () => history(1).evaluate(s => Math.round(s.getBoundingClientRect().top - document.querySelector('main').getBoundingClientRect().top))
      // Reading the second earlier request, opened, with focus on it, held a little below the top.
      await history(1).click()
      await history(1).evaluate(s => { const m = document.querySelector('main'); m.scrollTop += s.getBoundingClientRect().top - m.getBoundingClientRect().top - 96; s.focus({ preventScroll: true }) })
      const before = { open: await opened(), focus: await focused(), at: await place() }
      check(at_ + 'reading the second earlier request, opened and focused', before.focus >= 0 && before.open.split(',').filter(x => x === 'true').length === 1, before)

      await change(page, { ...journal, crewReview: arrived, read: '2026-12-16T21:31:00Z' })
      await page.locator('[data-review-thread] [data-review-proposal]').waitFor()
      const after = { open: await opened(), focus: await focused(), at: await place() }
      check(at_ + 'the proposal shows as the newest reply', (await texts(page, '[data-review-thread] > [role=group] > [data-review-line] > div > strong')).join('|') === 'Engineer|Engineer proposal')
      check(at_ + 'what was open stays open', after.open === before.open, [before, after])
      check(at_ + 'focus stays on the same summary', after.focus === before.focus, [before, after])
      check(at_ + 'the place being read holds on screen', Math.abs(after.at - before.at) <= 2, [before, after])
      check(at_ + 'nothing was sent', !(await pressed(page)).acts.length && !(await pressed(page)).sent.length)
      await shoot(page, `proposal-in-place-${width}`)

      // Another selection with the same words starts as drawn.
      await change(page, { ...journal, crewReview: { ...arrived, selection: 'sel-other' }, read: '2026-12-16T21:32:00Z' })
      await page.waitForFunction(() => [...document.querySelectorAll('[data-review-thread] details')].every(d => !d.open))
      check(at_ + 'another selection keeps nothing', (await opened()).split(',').every(x => x === 'false') && (await focused()) === -1)
      check(at_ + 'no page errors', !(await pressed(page)).errors.length, (await pressed(page)).errors)
      await context.close()
    })

    part('Live session hold', async () => {
      const journal=showing([v('crew-conversations','Crew conversations','mission:development',{started:true})],
        'crew-conversations',{workKey:'private',steps:[{...going,title:'Review the proposed changes',assignment:{...going.assignment,holder:{role:'engineer'}}}],decisions:[]})
      const mate=crewRole('first-mate','First mate','nobody',{assignment:'vacant',holding:undefined,providerBlocked:true,hosted:true,composer:'nobody'})
      const {page,context}=await openFull(browser,{journal,width:390,height:844,theme:'midnight',crew:{state:'ready',roles:[mate]}})
      await page.locator('[data-rail-toggle]').click()
      await page.locator(mission('development')).click()
      await page.locator('#group-voyage-crew-conversations').click()
      const chat=page.locator('[data-voyage-contact]')
      const status=chat.locator('[data-chat-hold]')
      await status.waitFor()
      check('vacant role and provider hold are distinct', (await status.innerText()).includes('Registered · No session assigned') &&
        (await status.innerText()).includes('extra charges') && !(await chat.locator('button,textarea').count()))
      await shoot(page,'registered-hold')
      const update=roles=>page.evaluate(roles=>window.__press.setCrew({state:'ready',roles}),roles)
      const held={...mate,status:'held',notice:'held',assignment:{harness:'Private',label:'Private account'}}
      await update([held])
      await status.getByText(/Role assigned/).waitFor()
      check('an assigned role is recognized without leaking labels',!(await status.innerText()).includes('Private account'))
      await update([{...held,resumeBlocked:true,notice:'may-still-run'}])
      await status.getByText(/may still be running/).waitFor()
      await update([mate,held])
      await status.waitFor({state:'detached'})
      check('ambiguous roles cannot produce a hold for a named recipient',!(await chat.locator('button,textarea').count()) && !(await pressed(page)).acts.length)
      await context.close()
    })

    part('Voyage conversations', async () => {
      const mate = crewRole('first-mate', 'First mate', 'idle', { running: true, conversation: 1, assignment: { harness: 'Claude Code', label: 'Ship' } })
      const engineer = crewRole('engineer', 'Engineer', 'idle', { running: true, conversation: 2, assignment: { harness: 'Claude Code', label: 'Builder' } })
      const journal = showing([v('crew-conversations', 'Crew conversations', 'mission:development', { started: true })], 'crew-conversations', {
        steps: [{ ...going, title: 'Keep drafts separate when switching crew', assignment: { ...going.assignment, holder: { role: 'engineer' } } }],
        decisions: [], handoff: { ...handoff, next: 'Check that a replacement cannot receive the previous session’s drafts.' },
      })
      journal.workKey = 'review-a'
      journal.voyage.goal = 'Ask for a briefing or open a conversation with a crew member.'
      const { page, context } = await openFull(browser, { journal, theme: 'midnight', crew: { state: 'ready', roles: [{ ...mate, status: 'working', composer: 'busy' }, engineer] } })
      await page.locator(mission('development')).click()
      await page.locator('#group-voyage-crew-conversations').click()
      await until(page, 'journal-title')
      const chat = page.locator('[data-voyage-contact]')
      const inline = chat.locator('textarea')
      const pick = chat.locator('select')
      const field = page.locator('section.crew textarea[data-crew-composer=first-mate]')
      await inline.waitFor()
      const topic={workKey:'review-a',conversation:1}
      mate.thread=[
        {kind:'you',text:'Can I resume the session?',topic},
        {kind:'role',text:'The last check passed. Reopening is still untested.',topic},
        {kind:'role',text:'Other work',topic:{...topic,workKey:'unrelated'}},
        {kind:'role',text:'Previous session',topic:{...topic,conversation:0}},
        {kind:'role',text:'Ship only'}
      ]
      await page.evaluate(v => window.__press.setCrew(v), { state: 'ready', roles: [mate, engineer] })
      await chat.getByText(/Available/).waitFor()
      const exchange=chat.locator('[data-exchange]')
      check('only replies for this work and recipient appear inline',
        (await exchange.locator('p').allTextContents()).join('|')==='YouCan I resume the session?|First mateThe last check passed. Reopening is still untested.')
      check('a busy recipient becomes writable when idle', await inline.isEditable())
      check('First mate is ready inline without a suggested message', await inline.inputValue() === '' && await inline.getAttribute('data-crew-composer') === 'first-mate')
      // One byte over, in words: the browser takes seconds to lay out a single word this long.
      const oversized='word '.repeat(6553)+'word'
      await inline.fill(oversized)
      await inline.press('Enter')
      check('Voyage refuses oversized text before dispatch',await inline.inputValue()===oversized &&
        await chat.locator('[data-crew-action=send]').isDisabled() && await inline.getAttribute('aria-invalid')==='true' && !(await pressed(page)).acts.length)
      await pick.selectOption({label:'Engineer'})
      check('size warning stays with the intended recipient',await inline.inputValue()==='' && !(await chat.locator('[data-crew-said]').innerText()))
      await pick.selectOption({label:'First mate'})
      check('returning restores the full unsent text and warning',await inline.inputValue()===oversized &&
        (await chat.locator('[data-crew-said]').innerText()).includes('32,768'))
      await inline.fill('Keep this')
      await inline.dispatchEvent('keydown', { key: 'Enter', repeat: true })
      await inline.press('Shift+Enter')
      check('held Return and newlines do not send', !(await pressed(page)).acts.length)
      await inline.fill('Keep this')
      await pick.selectOption({label:'Engineer'})
      check('switching recipients clears the previous exchange',await exchange.locator('p').count()===0)
      check('separate Engineer draft', await inline.inputValue() === '')
      await inline.fill('Review this')
      await inline.press('Enter')
      const sent = (await pressed(page)).acts
      check('only Engineer receives the typed text', sent.length === 1 && sent[0].role === 'engineer' && sent[0].conversation === 2 && sent[0].workKey === 'review-a' && sent[0].text === 'Review this')
      await page.evaluate(() => { window.__press.acts.length = 0 })
      await pick.selectOption({label:'First mate'})
      check('First mate draft survives switching', await inline.inputValue() === 'Keep this')
      await page.locator('[data-crew-rail=first-mate]').click()
      check('Ship chat does not inherit the Voyage draft', await field.inputValue() === '' && await inline.count() === 0)
      await page.evaluate(() => { window.__press.defer = true })
      await field.fill('Ship only')
      await field.press('Enter')
      await page.waitForFunction(() => !!window.finishSend)
      await page.locator('nav [data-journey-row]').click()
      check('draft survives the round trip', await inline.inputValue() === 'Keep this')
      await inline.fill('New draft')
      await page.evaluate(() => { window.finishSend(); window.__press.defer = false; window.__press.acts.length = 0 })
      check('late Ship confirmation leaves Voyage draft alone', await inline.inputValue() === 'New draft')

      await page.locator('[data-current-work] [data-open-step=d3]').click()
      await page.locator('[data-view=step] [data-voyage-chat]').waitFor()
      check('one-step review keeps the draft with the work', await inline.inputValue() === 'New draft')
      await inline.fill('Can you check that the saved session still opens?')
      await page.evaluate(() => {
        const p = window.__press
        const next = structuredClone(p.journal)
        next.workKey = 'review-b'
        next.steps[0].assignment.entry = 've_90'
        p.change(next)
      })
      await chat.locator('[data-previous-draft] summary').click()
      check('new work does not inherit the previous messages',await exchange.locator('p').count()===0)
      check('same crew, new assignment keeps the old draft read-only', await inline.inputValue() === '' &&
        (await chat.locator('[data-previous-draft] p').innerText()) === 'Can you check that the saved session still opens?')
      await inline.press('Enter')
      check('Return cannot send the previous draft', !(await pressed(page)).acts.length)
      await page.setViewportSize({width:390,height:844})
      await shoot(page,'work-changed')
      await page.setViewportSize({width:1280,height:900})
      await page.locator('[data-voyage-views] [data-view=overview]').click()
      await inline.waitFor()
      await inline.fill('New draft')
      await page.evaluate(v => window.__press.setCrew(v), { state: 'ready', roles: [{ ...mate, conversation: 3 }] })
      await chat.getByText('Conversation unavailable', {exact:false}).waitFor()
      check('a replacement cannot inherit a Voyage draft', await inline.count() === 0)
      const saved = chat.locator('[data-detached-draft]')
      await saved.locator('summary').click()
      await shoot(page,'previous-recipient')
      check('owner can read the unsent draft outside any composer', await saved.locator('p').innerText()==='New draft' &&
        await saved.locator('textarea,button,form').count()===0)
      await pick.selectOption({index:1})
      await inline.waitFor()
      check('choosing the new First mate starts empty',await inline.inputValue()==='' &&
        await saved.count()===0 && !(await pressed(page)).acts.length)
      await page.evaluate(v => window.__press.setCrew(v), {state:'ready',roles:[mate]})
      await chat.getByText('Conversation unavailable', {exact:false}).waitFor()
      check('empty replacement conversation claims no saved draft',await saved.isHidden())
      await pick.selectOption({index:1})
      check('only explicitly returning to the original session restores its draft',await inline.inputValue()==='New draft')
      await page.evaluate(v => window.__press.setCrew(v), { state: 'ready', roles: [mate, mate, { ...engineer, holding: undefined }] })
      await pick.waitFor({state:'detached'})
      check('ambiguous or unbound contacts are not offered, and navigation sent nothing', !(await pressed(page)).acts.length)
      const vacant = crewRole('first-mate', 'First mate', 'nobody', { assignment: 'vacant', holding: undefined, composer: 'nobody' })
      const setup = page.locator('[data-setup-mate]')
      await page.evaluate(v => window.__press.setCrew(v), { state:'ready',roles:[{...vacant,providerBlocked:true}] })
      check('a provider hold offers no setup or send and preserves the old draft warning',
        await setup.count()===0 && await inline.count()===0 && (await chat.innerText()).includes('Conversation unavailable'))
      await page.evaluate(v => window.__press.setCrew(v), { state: 'ready', roles: [vacant, vacant] })
      check('two vacant First mates cannot be selected by title', await setup.count() === 0)
      await page.evaluate(v => window.__press.setCrew(v), { state: 'ready', roles: [vacant, engineer] })
      await setup.click()
      await field.waitFor()
      check('setup opens the vacant role without starting crew or filling a draft', await page.locator('section.crew [data-crew-action=send]').isDisabled() && await field.inputValue() === '' && !(await pressed(page)).acts.length)
      await page.locator('[data-crew-return]').click()
      await setup.click()
      await page.evaluate(v => window.__press.setCrew(v), { state: 'ready', roles: [mate] })
      await page.getByText('Conversation unavailable').waitFor()
      check('a new holder cannot inherit a setup visit', await field.count() === 0)
      await page.locator('[data-crew-return]').click()
      await inline.waitFor()
      check('return offers the verified First mate instead of setup', await setup.count() === 0 && !(await pressed(page)).acts.length)
      await page.evaluate(() => { window.__press.changedRecipient = true })
      await inline.fill('Keep this with the previous session')
      await inline.press('Enter')
      await chat.getByText(/Message not sent. The assignment changed/).waitFor()
      await page.evaluate(() => window.__press.setCrew({state:'unreachable',roles:[]}))
      await chat.locator('[data-connection-lost]').waitFor()
      check('disconnect preserves a confirmed refusal',await chat.locator('[data-connection-lost]').innerText()==='Message not sent. The assignment changed.')
      await context.close()
    })
    part('Activity and usage', async () => {
      const role = crewRole('example-role', 'Example role', 'working', { running: true, busy: true,
        usage: { input: 1240, output: 0, contextUsed: 48000, contextLimit: 200000 } })
      role.assignment = { harness: 'Claude Code', label: 'Current' }
      const crewView = { state: 'ready', roles: [role] }
      const { page, context } = await openFull(browser, { journal: rich, crew: crewView })
      page.setDefaultTimeout(3000)
      await page.locator(mission('example-alpha')).click()
      await page.locator('#group-voyage-alpha-one').click()
      await until(page, 'journal-title')
      const info = page.locator('[data-session-readout] [data-turn-usage]')
      const refresh = async (fields, state = 'ready') => {
        await page.evaluate(v => window.__press.setCrew(v), { state, roles: [{ ...role, ...fields }] })
      }
      const motion = () => page.evaluate(() => { const el = document.querySelector('[data-session-readout] [data-lamp] [data-loop]'); return !!el?.getAnimations().length })
      await page.emulateMedia({ reducedMotion: 'no-preference' })
      await page.waitForSelector('[data-session-readout] [data-lamp] [data-loop]')
      check('context and turn counts are separate and keep zero', (await info.innerText()).includes('1,240 in · 0 out') &&
        await info.locator('meter').getAttribute('value') === '48000')
      check('only a working session moves its signal, never the ship', await motion() &&
        await page.locator('.journey [data-life=voyage]').evaluate(el => [...el.querySelectorAll('.life-picture > div')].every(piece => !piece.getAnimations().length)), await motion())
      const signalLine = page.locator('[data-role-session] strong')
      const read = {kind:'tool',name:'Read',running:true,subject:'private-path'}
      await refresh({thread:[read,{kind:'tool',name:'Bash',running:false}]})
      check('active tool named without leaking arguments or showing finished tools', (await signalLine.innerText()).endsWith('Reading a file') && !(await signalLine.innerText()).includes('private-path'))
      await refresh({thread:[read,{kind:'tool',name:'Bash',running:true}]})
      check('simultaneous work is counted without guessing progress', (await signalLine.innerText()).endsWith('2 tools active'))
      await refresh({thread:[{kind:'tool',name:'Grep',running:true}]})
      await shoot(page,'crew-activity')
      await page.emulateMedia({ reducedMotion: 'reduce' })
      await page.waitForTimeout(100)
      check('system reduced motion stops activity', !await motion())
      await page.emulateMedia({ reducedMotion: 'no-preference' })
      await page.evaluate(() => document.querySelector('main-host').dataset.reduce = 'on')
      await page.waitForTimeout(100)
      check('in-app reduced motion stops activity', !await motion())
      await page.evaluate(() => document.querySelector('main-host').dataset.reduce = 'system')
      await refresh({ status: 'waiting', usage: { input: 99, contextUsed: 100, contextLimit: 10 } })
      check('a waiting role stops, invalid context is never inferred', !await motion() &&
        await info.locator('meter').count() === 0 && (await info.innerText()).includes('Context unavailable'))
      await refresh({ usage: { input: -1, output: 1.2, cacheRead: 30, cacheWrite: 10 } })
      check('invalid tokens dropped, cache counts retained', (await info.innerText()).includes('30 cache read · 10 cache write') && !(await info.innerText()).includes('-1'))
      await refresh({}, 'unreachable')
      check('lost contact clears usage and motion', await info.count() === 0 && !await motion())
      await refresh({ name: 'unrelated' })
      check('another role never supplies data', await info.count() === 0 && !await motion())
      await refresh({})
      await change(page, { ...rich, steps: [...rich.steps, { ...going, id: 'another', title: 'Another task' }] })
      await page.waitForSelector('[data-current-work] button[data-open-step=another]')
      check('two tasks share one session readout', await info.count() === 1 && await page.locator('[data-current-work]').count() === 2)
      const as = (alias, id) => ({ ...going, id, assignment: { ...going.assignment, step: id, entry: 've_' + id,
        holder: { role: 'example-role', alias, provider: 'claude' } } })
      await change(page, { ...rich, steps: [as('north', '21'), as('south', '22')] })
      await page.waitForSelector('[data-current-work] button[data-open-step="22"]')
      const holders = await page.locator('[data-current-work] [data-assignment]').allInnerTexts()
      check('same-role assignments preserve both aliases and isolate Ship usage', holders[0].includes('North') &&
        holders[1].includes('South') && await page.locator('[data-progress-view] [data-turn-usage]').count() === 0 &&
        await page.locator('[data-session-readout] h2').innerText() === 'Role sessions across Voyages', holders)
      await shoot(page, 'two-assignments')
      await refresh({ holding: undefined })
      check('unverified replacement does not contribute session data', await info.count() === 0 && !await motion())
      await refresh({ usage: undefined, status: 'starting', since: '2026-12-22T03:00:00Z' })
      check('a replacement session starts without old usage or activity', await info.count() === 0 && !await motion())
      await change(page, { ...rich, lost: true })
      check('stale plan removes active work', !(await page.locator('[data-current-work]').count()))
      await context.close()
    })
    part('Route artwork', async () => {
      const { page, context } = await openFull(browser, { journal: rich })
      await page.locator(mission('example-alpha')).click()
      await until(page, 'mission-title')
      await page.locator('#group-voyage-alpha-one').click()
      await until(page, 'journal-title')
      check('one scene in the Voyage, with names of its own', await page.locator('.journey [data-life=voyage]:visible').count() === 1 &&
        await page.evaluate(() => [...document.querySelectorAll('[data-life=voyage] [id]')].every(node => document.getElementById(node.id) === node)))
      const live = page.locator('[data-current-work] button').first()
      const name = await live.innerText()
      await live.focus()
      await page.keyboard.press('Enter')
      await until(page, 'step-title')
      check('active work opens the correct step by keyboard', name.includes(await page.locator('#step-title').innerText()))
      await goHome(page)
      await change(page, showing(mixed, 'alpha-one', { steps: [] }))
      await page.waitForSelector('[data-plan-track]', {state: 'detached'})
      check('open-ended work has no ship or track', !(await page.locator('[data-plan-track]').count()))
      await context.close()
    })
    part('Across the Ship', async () => {
      const other = mixed.map(v => v.slug === 'beta-one' ? { ...v, waiting: 2 } : v)
      const { page, context } = await openFull(browser, { journal: { ...rich, voyages: other } })
      const count = page.locator('#rail-mission-example-beta [data-decision-count]')
      check('a folded Mission and Home show decisions in an unvisited Voyage', (await count.innerText()).startsWith('2') && await page.locator('#need-voyage-beta-one').isVisible())
      await change(page, { ...rich, voyages: other, lost: 'unreachable' })
      // Nothing can be answered over a lost connection, so the request is a previous update, not Needs you (ux-contracts REQUEST).
      const earlier = page.locator('[data-home-brief] [data-home-waits]')
      await earlier.waitFor()
      check('a stale list retains the request as a previous update, without a fresh badge or Needs you', (await count.count()) === 0 && await earlier.locator('h2').innerText() === 'Previous updates' &&
        await earlier.locator('[data-slug=beta-one]').isVisible() && !(await page.locator('[data-home-needs]').count()), await earlier.innerText())
      await change(page, { ...rich, voyages: other.map(v => ({ ...v, waiting: 0 })) })
      await page.waitForSelector('#need-voyage-beta-one', { state: 'detached' })
      check('a confirmed zero clears the cross-Voyage request', (await count.count()) === 0)
      await change(page, { ...rich, voyages: other })
      const button = page.locator('#need-voyage-beta-one')
      await button.focus()
      const long = 'Should the example Engine keep both records when two example crew members write the same step at once, or keep the first and tell the second that it changed? ' + 'x'.repeat(90)
      await change(page, { ...rich, voyages: other.map(v => v.slug === 'beta-one' ? { ...v, oldest: { question: long, recommendation: 'Keep both. ' + hostile } } : v) })
      await page.waitForSelector('#need-ask-beta-one')
      const said = await page.locator('[aria-labelledby=home-needs]').innerText()
      check('the oldest question and count show once, advice stays inside the Sitting', said.includes('2 decisions') && said.includes('Oldest: ' + long) && !said.includes('Recommended:') && !(await page.evaluate(() => window.__hit)), said)
      check('focus stays on Open when the question arrives', await page.evaluate(() => document.activeElement?.id) === 'need-voyage-beta-one')
      check('nothing in the row overflows', await page.locator('[aria-labelledby=home-needs] li').evaluateAll(rows => rows.every(li => li.scrollWidth <= li.clientWidth)))
      if (shots) for (const width of [1440, 700]) { await page.setViewportSize({ width, height: 900 }); await page.locator('#need-voyage-beta-one').scrollIntoViewIfNeeded(); await page.screenshot({ path: path.join(shots, 'other-ask-' + width + '.png') }) }
      await page.setViewportSize({ width: 1440, height: 900 })
      // Opening it brings both its questions. It is on hold, where a result doesn't wait on him.
      await page.evaluate(d => { const p = window.__press, choose = p.choose; p.choose = async slug => { const ok = await choose(slug); p.journal = { ...p.journal, decisions: [...p.journal.decisions, d] }; return ok } }, { ...ask, entry: 've_9', seq: 9, question: 'Keep the second example?' })
      await button.focus()
      await page.keyboard.press('Enter')
      await until(page, 'sitting-title')
      const crumbs = await page.locator('header :is([data-crumb-mission], [data-crumb], .current) >> visible=true').allInnerTexts()
      check('the Sitting keeps the Voyage’s title on the page and in the path, with no outline on its own', crumbs.at(-1) === await page.locator('#journal-title').innerText() && await page.locator('#sitting-title').innerText() === 'Sitting, 1 of 2'
        && await page.locator('#sitting-title').evaluate(x => getComputedStyle(x).outlineStyle) === 'none', crumbs)
      check('the other decision opens the correct Sitting without sending', (await pressed(page)).sent.length === 0 && (await pressed(page)).chosen.join() === 'beta-one')
      await context.close()
    })
    part('Sparse', async () => {
      for (const [name, journal, says] of [['nothing asked', showing(mixed, 'alpha-one', { decisions: [], steps: [] }), 'First example Voyage'],
        ['a lost connection', showing(mixed, 'alpha-one', { lost: 'unreachable' }), 'Connection lost'], ['no Voyage', { state: 'empty' }, '']]) {
        const { page, context } = await openFull(browser, { journal, crew: null })
        const text = await page.locator('[data-home-brief]').innerText()
        check(`${name} is said plainly`, says ? text.includes(says) : text.trim().length > 0, text)
        check(`${name}: no empty heading or dead control`, await page.evaluate(() => ![...document.querySelectorAll('.home-brief h2, .home-brief button')].some(x => x.getClientRects().length && (!(x.innerText.trim() || x.ariaLabel) || x.disabled))))
        await context.close()
      }
    })
    part('Pointer', async () => {
      const { page, context } = await openFull(browser)
      await page.locator(mission('example-alpha')).click()
      await until(page, 'mission-title')
      check('its row is the one marked current', (await page.locator('nav [aria-current]').evaluateAll(a => a.map(x => x.id))).join() === 'rail-mission-example-alpha')
      check('the Mission page lists only its Voyages', (await page.locator('[data-journal=mission] [data-slug]').evaluateAll(a => a.map(x => x.dataset.slug))).join() === 'alpha-one,alpha-two')
      check('opening a Mission chooses no Voyage', (await pressed(page)).chosen.length === 0)
      await page.locator('#group-voyage-alpha-two').click()
      await until(page, 'journal-title')
      check('another Voyage is chosen by its own slug, once', (await pressed(page)).chosen.join() === 'alpha-two', (await pressed(page)).chosen)
      await page.locator('#voyage-mission').click()
      await until(page, 'group-voyage-alpha-two')
      check('back lands on the Voyage\'s row in its Mission', true)
      await page.locator('#group-voyage-alpha-two').click()
      await until(page, 'journal-title')
      check('the Voyage already shown opens without being chosen again', (await pressed(page)).chosen.length === 1, (await pressed(page)).chosen)
      await page.locator('#voyage-mission').click(); await until(page, 'group-voyage-alpha-two')
      await goHome(page)
      await atHome(page); await page.locator('#home-mission-example-alpha').waitFor()
      const notes = await page.locator('.home-brief > details textarea').first().inputValue()
      check('the private note is untouched', notes === 'An example private note.', notes)
      const p = await pressed(page)
      check('nothing was sent and nothing failed', p.sent.length === 0 && p.errors.length === 0, p.errors)
      await context.close()
    })
    part('Phone navigation', async () => {
      for (const width of [320, 360, 390, 430]) {
        const { page, context } = await openFull(browser, { width, height: 844 })
        await page.locator('[data-rail-toggle]').click()
        const nav = page.locator('nav:visible').first()
        const box = await nav.boundingBox()
        check('phone rail leaves one dismiss target at '+width, box.width >= width - 48 && box.width <= width - 44, box)
        const fits = await nav.evaluate(n => n.scrollWidth <= n.clientWidth &&
          [...n.querySelectorAll('[data-row] span:not([data-lamp], [data-lamp] *), [data-voyage-row] span:not([data-lamp], [data-lamp] *)')].every(el =>
            el.classList.contains('visually-hidden') || el.scrollWidth <= el.clientWidth + 1))
        check('phone rail names fit at '+width, fits)
        await page.keyboard.press('Escape')
        check('Escape closes the phone rail at '+width, !(await nav.count()))
        await context.close()
      }
    })
    part('Keyboard', async () => {
      const { page, context } = await openFull(browser, { width: 390, height: 844 })
      await page.locator('[data-rail-toggle]').click()
      await page.locator('#rail-mission-example-beta').focus()
      await page.keyboard.press('ArrowRight')
      check('Right unfolds a Mission', (await folded(page, 'example-beta')) === 'true')
      await page.keyboard.press('ArrowDown')
      check('Down reaches its Voyage', (await focus(page)) === 'rail-voyage-beta-one', await focus(page))
      await page.keyboard.press('ArrowLeft'); await page.keyboard.press('ArrowLeft')
      check('Left returns to the Mission, then folds it', (await focus(page)) === 'rail-mission-example-beta' && (await folded(page, 'example-beta')) === 'false', await focus(page))
      await page.locator('#rail-mission-example-alpha').focus()
      await page.keyboard.press('Enter'); await until(page, 'mission-title')
      check('opening a Mission closes the narrow rail', !(await page.evaluate(() => !!document.querySelector('[data-rail-open]'))))
      await page.keyboard.press('Tab'); await page.keyboard.press('Tab')
      const reached = [await focus(page)]; await page.keyboard.press('Tab'); reached.push(await focus(page))
      check('Tab from the heading reaches the Voyages', reached.join() === 'group-voyage-alpha-one,group-voyage-alpha-two', reached)
      await page.keyboard.press('Space'); await until(page, 'journal-title')
      await page.keyboard.press('Shift+Tab')
      check('Shift+Tab from the Voyage\'s heading reaches the way back', (await focus(page)) === 'voyage-mission', await focus(page))
      await page.keyboard.press('Enter'); await until(page, 'group-voyage-alpha-two')
      await page.locator('[data-rail-toggle]').click(); await page.locator('[data-place=home]').focus()
      await page.keyboard.press('Enter'); await atHome(page); await page.locator('#home-mission-example-alpha').waitFor()
      check('Home, Mission, Voyage and back work by keyboard at 390', true)
      await context.close()
    })
    part('Refresh', async () => {
      const { page, context } = await openFull(browser)
      const later = mixed.map(x => x.slug === 'alpha-two' ? { ...x, title: 'Second, renamed' } : x)
      await page.locator('#rail-mission-example-beta').focus()
      await change(page, showing([...later, v('beta-two', 'New one', 'mission:example-beta')], 'alpha-one'))
      await page.waitForFunction(() => document.querySelector('#rail-voyage-beta-two'))
      check('a refresh keeps focus on the Mission\'s row', (await focus(page)) === 'rail-mission-example-beta', await focus(page))
      await page.locator(mission('example-alpha')).click(); await until(page, 'mission-title')
      await page.locator('#group-voyage-alpha-two').focus()
      await change(page, showing(mixed, 'alpha-one'))
      await page.waitForFunction(() => document.querySelector('#group-voyage-alpha-two').innerText.includes('Second example'))
      check('a refresh keeps the Mission page and focus', (await focus(page)) === 'group-voyage-alpha-two', await focus(page))
      await change(page, showing(mixed, 'alpha-one', { lost: 'unreachable' }))
      await page.waitForSelector('[data-journal=mission] [role=status]')
      check('a lost connection is said, and the Voyages stay', (await page.locator('[data-journal=mission] [data-slug]').count()) === 2)
      await change(page, showing(mixed.filter(x => !x.scope?.endsWith('alpha')), 'ship-one'))
      await page.waitForFunction(() => document.querySelector('[data-journal=mission]').innerText.includes('No Voyages recorded in this Mission.'))
      await goHome(page)
      check('a Mission no longer listed says so, and Home is one press away', (await page.locator('#rail-mission-example-alpha').count()) === 0)
      await context.close()
    })
    part('Review and answers', async () => {
      const { page, context } = await openFull(browser)
      await page.locator(mission('example-alpha')).click(); await until(page, 'mission-title')
      await page.locator('#group-voyage-alpha-one').click(); await until(page, 'journal-title')
      const row = page.locator('[data-open-handback], [data-open-step] >> visible=true').first()
      await row.click()
      await page.waitForSelector('[data-view=step] >> visible=true')
      check('a handback still opens in its step', (await page.locator('#voyage-mission').count()) === 0)
      const above = page.locator('header [data-crumb-mission]'), named = await above.innerText()
      await above.click(); await until(page, 'mission-title')
      check('the Mission stays in a step’s path, and opens from there', named === await page.locator('#mission-title').innerText(), named)
      // A half-written answer outlives a trip to the Mission and to Home.
      await page.locator('[data-place=home] >> visible=true').click(); await atHome(page)
      const questions = page.locator('[data-voyage-views] [data-view=questions] >> visible=true')
      const voyage = page.locator('nav [data-journey-row]')
      await voyage.click(); await questions.click(); await page.waitForSelector('[data-view=questions] [data-answer] >> visible=true')
      const field = page.locator('[data-answer] :is(textarea, input[type=text]) >> visible=true').first()
      await field.fill('Half an answer')
      await page.locator('[data-place=home] >> visible=true').click(); await atHome(page)
      await page.locator(mission('example-alpha')).click(); await until(page, 'mission-title')
      await goHome(page)
      await voyage.click(); await questions.click(); await field.waitFor()
      check('a half-written answer is kept, and nothing is sent', (await field.inputValue()) === 'Half an answer' && (await pressed(page)).sent.length === 0, await field.inputValue())
      await context.close()
    })
    part('Refused', async () => {
      const { page, context } = await openFull(browser, { refuse: true })
      await page.locator(mission('example-alpha')).click(); await until(page, 'mission-title')
      await page.locator('#group-voyage-alpha-two').click()
      await page.waitForFunction(() => window.__press.chosen.length === 1 && !document.querySelector('#group-voyage-alpha-two').disabled)
      await page.waitForTimeout(100)
      check('a Voyage that won\'t open leaves the Mission page working', (await page.locator('[data-journal=mission]').isVisible()) && (await focus(page)) === 'group-voyage-alpha-two', await focus(page))
      await context.close()
    })
    part('A result that waits in another Voyage', async () => {
      const list = [v('alpha-one', 'First example Voyage', 'mission:example-alpha', { started: true }), v('alpha-two', 'Second example Voyage', 'mission:example-alpha', { started: true }),
        v('ship-one', 'Example Voyage in the Ship', 'ship', { started: true, finished: [{ n: 2, title: 'Choose the paper', by: 'engineer' }] }),
        v('ship-two', 'Another example Voyage in the Ship', 'ship', { started: true, changed: [{ n: 1, title: 'Print it' }] }),
        v('beta-one', 'Folded example Voyage', 'mission:example-beta', { started: true, finished: [{ n: 1, title: 'Fold it', by: 'engineer' }] })]
      const { page, context } = await open(browser, { journal: showing(list, 'alpha-one', { decisions: [], steps: [going] }) })
      for (const slug of ['ship-one', 'ship-two', 'alpha-two']) {
        const row = await page.locator('nav #rail-voyage-' + slug).innerHTML(), card = await page.locator(`main [data-voyage-row][data-slug=${slug}]:not([id^=open-])`).first().evaluate(el => (el.closest('li,article') ?? el).innerText), waits = slug !== 'alpha-two'
        check('the sidebar and the card agree about ' + slug, row.includes('Waiting on you') === waits && row.includes('data-lamp="wait"') === waits && card.includes('Waiting on you') === waits, [row, card])
      }
      const folded = async id => (await page.locator(`${mission(id)} [data-rail-end]`).innerHTML()).includes('data-rail-waits')
      check('and a Mission says it for a Voyage inside', await folded('example-beta') && !await folded('example-alpha'))
      await context.close()
    })
    part('Three results and four', async () => {
      const results = n => showing([v('here', 'Example Voyage', 'ship', { started: true }), ...Array.from({ length: n }, (_, i) => v('r' + i, 'Result ' + i, 'ship', { started: true, finished: [{ n: 1, title: 'Print it', by: 'engineer' }] }))], 'here', { decisions: [], steps: [] })
      for (const [n, height, shown] of [[3, 900, 3], [4, 900, 3], [3, 760, 2]]) {
        const { page, context } = await open(browser, { height, journal: results(n) }), more = page.locator('[data-needs-all]'), rows = page.locator('[data-home-needs] li:visible')
        const seen = [await rows.count(), await more.isVisible()]
        check(`${n} results in a window ${height} high: the rest are offered only when some are hidden`, seen[0] === shown && seen[1] === shown < n, seen)
        if (seen[1]) { await more.click(); check('and then all of them show', await rows.count() === n && !await more.isVisible()) }
        await context.close()
      }
    })
    part('No Missions', async () => {
      const { page, context } = await openFull(browser, { journal: showing(mixed.filter(x => x.scope === 'ship'), 'ship-one') })
      const heads = await texts(page, 'nav [data-rail-label]')
      check('a Ship with no Missions has no Missions group', heads.includes('Voyages') && !heads.some(h => /Mission|Other/.test(h)), heads)
      await context.close()
    })
    part('Layout', async () => {
      const long = [...mixed, v('long', 'W'.repeat(120), 'mission:' + 'w'.repeat(64))]
      for (const [width, theme] of [[1440, 'fieldnotes'], [1440, 'midnight'], [1024, 'fieldnotes'], [1024, 'midnight'], [390, 'fieldnotes'], [390, 'midnight'], [360, 'fieldnotes']]) {
        const { page, context } = await openFull(browser, { width, height: width < 500 ? 844 : 900, theme, journal: width === 360 ? showing(long, 'alpha-one') : rich })
        const id = width === 360 ? 'w'.repeat(64) : 'example-alpha', slug = width === 360 ? 'long' : 'alpha-one'
        const fits = async name => {
          const seen = await page.evaluate(() => ({ over: document.documentElement.scrollWidth - innerWidth,
            bar: [...document.querySelectorAll('header > button')].filter(x => x.getClientRects().length && (x.getBoundingClientRect().width < 28 || x.getBoundingClientRect().right > innerWidth)).length,
            wide: [...document.querySelectorAll('main *')].filter(x => !x.closest('.life') && !x.parentElement.closest('[data-voyage-views]') && x.getClientRects().length && x.getBoundingClientRect().right > innerWidth + 1).length,
            small: innerWidth >= 768 ? [] : [...document.querySelectorAll('[data-voyage-row],[data-back],.home-brief button,.home-brief summary,nav [role=treeitem] > [data-row],nav [role=treeitem]:not([aria-expanded])')].filter(x => x.getClientRects().length && x.getBoundingClientRect().height < 44).map(x => x.id || x.dataset.slug) }))
          check(`${name} fits at ${width}, ${theme}`, seen.over <= 0 && !seen.wide && !seen.bar && !seen.small.length, seen)
          await shoot(page, `${name}-${width}-${theme}`)
        }
        await fits('home')
        await page.evaluate(() => { document.querySelector('main').scrollTo(0, 1e5); scrollTo(0, 1e5) }); await shoot(page, `home-end-${width}-${theme}`)
        if (width < 1024) { await page.locator('[data-rail-toggle]').click(); await page.waitForTimeout(250); await fits('rail') }
        await page.locator(mission(id)).click(); await until(page, 'mission-title'); await fits('mission')
        await page.locator('#group-voyage-' + slug).click(); await until(page, 'journal-title'); await fits('voyage')
        await context.close()
      }
    })
    // Mission detail: the outcome, what each Voyage contributes, and one way into the work,
    // only from what main lists. Nothing reported means nothing said.
    for (const width of [390, 1440]) part('Mission detail ' + width, async () => {
      const named = { missionTitle: 'Harbour orientation', missionGoal: 'New crew can find any berth without asking.' }
      const crew = [
        v('map-routes', 'Map the routes', 'mission:orientation', { started: true, ...named, activity: { running: 1, done: 2, total: 5, held: 0, current: 'Draw the north quay' } }),
        v('sign-berths', 'Sign the berths', 'mission:orientation', { started: true, waiting: 2, ...named, activity: { running: 0, done: 1, total: 4, held: 1 } }),
        v('brief-crew', 'Brief the crew', 'mission:orientation', { started: false, missionTitle: named.missionTitle }),
        v('old-map', 'Retire the old map', 'mission:orientation', { status: 'done', activity: { running: 0, done: 3, total: 3, held: 0 } }),
        v('elsewhere', 'Elsewhere in the Ship', 'ship', { started: true, activity: { running: 4, done: 0, total: 9, held: 0, current: 'Not this Mission' } }),
      ]
      const journal = showing(crew, 'elsewhere')
      const { page, context } = await openFull(browser, { width, height: width < 500 ? 844 : 900, theme: width < 500 ? 'midnight' : 'fieldnotes', journal })
      if (width < 1024) await page.locator('[data-rail-toggle]').click()
      await page.locator(mission('orientation')).click(); await until(page, 'mission-title')
      const at = 'mission ' + width + ': ', pane = page.locator('[data-journal=mission]')
      const text = sel => pane.locator(sel).evaluate(x => x.textContent.replace(/\s+/g, ' ').trim())
      check(at + 'the Mission is named, never by its ID', await text('h1') === 'Harbour orientation' && !await page.locator('[data-journal=mission] [data-eyebrow]').count())
      check(at + 'what it is for is said once', await text('[data-mission-goal]') === named.missionGoal && (await pane.innerText()).split('New crew can find').length === 2)
      check(at + 'its place is the Ship, then its name', await page.locator('header .current').evaluate(x => x.textContent.trim()) === 'Harbour orientation' && await page.locator('header [data-crumb]').isHidden())
      check(at + 'one row in the sidebar is marked, the Mission', JSON.stringify(await page.locator('nav [aria-current]').evaluateAll(x => x.map(y => y.id))) === '["rail-mission-orientation"]',
        await page.locator('nav [aria-current]').evaluateAll(x => x.map(y => y.id)))
      check(at + 'it opens on its own place', await pane.locator('> [data-life=mission] svg').count() > 3)
      const row = slug => pane.locator('#group-voyage-' + slug), said = slug => row(slug).evaluate(x => [...x.querySelectorAll('strong,[data-voyage-state],[data-home-report]')].map(y => y.textContent.replace(/\s+/g, ' ').trim()))
      const cards = JSON.stringify([await said('map-routes'), await said('sign-berths'), await said('brief-crew'), await said('old-map')])
      check(at + 'each Voyage says how it stands and only what its report holds', cards === JSON.stringify([['Map the routes', 'Activity unknown', '1 running · 2 of 5 steps reported done'],
        ['Sign the berths', 'Waiting on you', '1 of 4 steps reported done'], ['Brief the crew', 'Not started'], ['Retire the old map', 'Done', '3 of 3 steps reported done']]), cards)
      check(at + 'another Mission\'s work never shows here', !(await pane.innerText()).includes('Not this Mission') && !(await pane.innerText()).includes('4 running'))
      await page.keyboard.press('Tab')
      const first = await focus(page); await page.keyboard.press('Tab')
      check(at + 'New Voyage, then the Voyages', first === 'mission-new-voyage' && (await focus(page)) === 'group-voyage-map-routes', [first, await focus(page)])
      check(at + 'fits, with full-size rows', await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth &&
        ![...document.querySelectorAll('[data-journal=mission] *')].some(x => !x.closest('.life') && x.getClientRects().length && x.getBoundingClientRect().right > innerWidth + 1) &&
        (innerWidth >= 768 || [...document.querySelectorAll('[data-journal=mission] [data-voyage-row]')].every(x => x.getBoundingClientRect().height >= 44))))
      await shoot(page, 'mission-detail-' + width)
      // Disagreement or a malformed report is left unsaid.
      const odd = crew.map(x => x.slug === 'map-routes' ? { ...x, missionGoal: 'Another outcome.', activity: { running: 2, done: 5, total: 5, held: 0 } } : x)
      await change(page, showing(odd, 'elsewhere'))
      await page.waitForFunction(() => !document.querySelector('[data-mission-goal]'))
      check(at + 'conflicting outcomes show neither', !(await pane.innerText()).includes('Another outcome') && await text('h1') === 'Harbour orientation')
      check(at + 'an impossible count is left unsaid', JSON.stringify(await said('map-routes')) === '["Map the routes","Running"]', await said('map-routes'))
      // Without any report the page is the plain list.
      const plain = crew.map(({ missionTitle, missionGoal, activity, waiting, ...x }) => x)
      await change(page, showing(plain, 'elsewhere'))
      await page.waitForFunction(() => document.querySelector('#mission-title')?.textContent === 'Orientation')
      check(at + 'no reports, no claims', !(await pane.locator('[data-home-report], [data-mission-goal]').count()))
      await change(page, journal)
      await pane.locator('[data-mission-goal]').waitFor()
      await row('sign-berths').click(); await until(page, 'journal-title')
      const p = await pressed(page)
      check(at + 'the way in opens that Voyage, and nothing is sent', p.chosen.join() === 'sign-berths' && !p.sent.length && !p.errors.length, p)
      await context.close()
    })
    // Mission-first Home: the selected Mission heads Home with its outcome, its open Voyages are
    // plain rows straight into each, reports are never called verified, other Missions are a
    // step away, and Needs you stays. Untitled or disputed Missions keep the Voyage briefing.
    for (const width of [390, 1440]) part('Mission-first Home ' + width, async () => {
      const named = { missionTitle: 'Harbour orientation', missionGoal: 'New crew can find any berth without asking.' }
      const crew = [
        v('map-routes', 'map-routes-v2', 'mission:orientation', { started: true, displayTitle: 'Map the routes', ...named, activity: { running: 1, done: 2, total: 5, held: 0, at: '2026-11-02T09:00:00Z' } }),
        v('sign-berths', hostile, 'mission:orientation', { started: true, waiting: 2, ...named, activity: { running: 0, done: 1, total: 4, held: 1 } }),
        v('brief-crew', 'Brief the crew', 'mission:orientation', { started: false, displayTitle: '  ', missionTitle: named.missionTitle }),
        v('old-map', 'Retire the old map', 'mission:orientation', { status: 'done', ...named }),
        v('tidy', 'Tidy the quay', 'mission:upkeep', { started: true, missionTitle: 'Quay upkeep', missionGoal: 'Keep the quay clear.' }),
        v('loose', 'Untitled work', 'mission:loose-ends', { started: true }),
        v('elsewhere', 'Elsewhere in the Ship', 'ship', { started: true }),
      ]
      const journal = showing(crew, 'map-routes', { crewSample: { at, tasks: ['Unrelated crew task'], busy: true } })
      const { page, context } = await openFull(browser, { width, height: width < 500 ? 844 : 900, theme: width < 500 ? 'midnight' : 'fieldnotes', journal })
      const at_ = 'mission-first Home ' + width + ': ', brief = page.locator('[data-home-brief]')
      const work = brief.locator('[data-home-work]')
      await work.waitFor()
      const rows = () => work.locator('li button').evaluateAll(a => a.map(b => [b.id || b.dataset.slug, b.querySelector('strong').textContent,
        b.querySelector('[data-voyage-state]').textContent.trim(), b.querySelector('[data-home-report]')?.textContent.trim() ?? '']))
      const all = (await brief.innerText()).replace(/\s+/g, ' ')
      check(at_ + 'every Mission is listed by name, with its own outcome once', (await work.locator('h3 button').evaluateAll(a => a.map(b => b.dataset.mission + ':' + b.querySelector('span').textContent))).join() ===
        'orientation:Harbour orientation,upkeep:Quay upkeep,loose-ends:Loose ends' && all.split('New crew can find').length === 2 && all.split('Keep the quay clear').length === 2, all)
      const seen = await rows()
      check(at_ + 'each open Voyage has a card, by owner-friendly name, and finished ones step aside', seen.map(r => r[1]).join('|') === ['Map the routes', hostile, 'Brief the crew', 'Tidy the quay', 'Untitled work', 'Elsewhere in the Ship'].join('|'), seen)
      check(at_ + 'an older running report carries its date', /^1 running as of .+ · 2 of 5 steps reported done$/.test(seen[0]?.[3]), seen[0])
      check(at_ + 'each says where it stands and only what its report holds', seen[1]?.[2] === 'Waiting on you' && seen[1]?.[3] === '1 of 4 steps reported done' && seen[2]?.[2] === 'Not started' && seen[2]?.[3] === '', seen)
      check(at_ + 'reports are never called verified', !/verified/i.test(all))
      check(at_ + 'the harbor stays, without the unrelated crew update or its time', await page.locator('[data-life=harbor] svg').count() > 1 && !/note to the crew|Unrelated crew task|Checked/.test(all))
      check(at_ + 'no raw IDs or record titles where a name exists', !/mission:|map-routes|loose-ends/.test(all))
      check(at_ + 'Needs you stays', await brief.locator('#home-needs').count() === 1 && await brief.locator('#home-open-ve_7').count() === 1 && await brief.locator('#need-voyage-sign-berths').count() === 1)
      check(at_ + 'hostile names are only text', !(await page.evaluate(() => window.__hit)) && !(await brief.locator('img:not([data-face])').count()))
      check(at_ + 'fits, with full-size targets', await page.evaluate(() => { const b = document.querySelector('[data-home-brief]')
        return document.documentElement.scrollWidth <= innerWidth && ![...b.querySelectorAll('*')].some(x => !x.closest('.life') && x.getClientRects().length && x.getBoundingClientRect().right > innerWidth + 1) &&
          (innerWidth >= 768 || [...b.querySelectorAll('button')].filter(x => x.getClientRects().length).every(x => x.getBoundingClientRect().height >= 44)) }))
      await shoot(page, 'mission-first-home-' + width)
      await work.locator('[data-slug=sign-berths]').click(); await until(page, 'journal-title')
      if (width < 1024) await page.locator('[data-rail-toggle]').click()
      await goHome(page); await brief.locator('#home-continue').waitFor()
      check(at_ + 'a card opens its Voyage', (await pressed(page)).chosen.join() === 'sign-berths' && (await rows()).find(r => r[0] === 'home-continue')?.[1] === hostile)
      await brief.locator('#home-continue').click(); await until(page, 'journal-title')
      check(at_ + 'the shown one opens without choosing again', (await pressed(page)).chosen.join() === 'sign-berths')
      if (width < 1024) await page.locator('[data-rail-toggle]').click()
      await goHome(page); await brief.locator('#home-mission-upkeep').click(); await until(page, 'mission-title')
      if (width < 1024) await page.locator('[data-rail-toggle]').click()
      await goHome(page); await brief.locator('#home-mission-upkeep').waitFor()
      check(at_ + 'a Mission opens, and Home is a press away', true)
      // A Mission outcome its Voyages disagree on is left unsaid.
      await change(page, showing(crew.map(x => x.slug === 'sign-berths' ? { ...x, missionGoal: 'Another outcome.' } : x), 'sign-berths'))
      await page.waitForFunction(() => !document.querySelector('[data-home-brief]').innerText.includes('New crew can find'))
      check(at_ + 'a disputed outcome shows neither', !(await brief.innerText()).includes('Another outcome'))
      const p = await pressed(page)
      check(at_ + 'nothing is sent and no page errors', !p.sent.length && !p.acts.length && !p.errors.length, p)
      await context.close()
    })
    // Explain, Discuss, Clarify and Dismiss on Needs you (docs/crew/inline-discussion.md): Explain opens
    // in place; Discuss and Clarify open First mate about the item and send nothing; Dismiss keeps the count.
    const conversation = page => page.evaluate(() => { const box = document.querySelector(':is(section.crew, [data-beside]):not([hidden]) [data-own-box]'), field = box?.querySelector('textarea')
      return { about: box?.querySelector('[data-about]')?.innerText.replace(/\s+/g, ' ').trim(), text: field?.value, ready: !!field && document.activeElement === field && field.selectionStart === field.value.length,
        over: document.documentElement.scrollWidth - innerWidth, own: window.__press.own.filter(r => r.action === 'send') } })
    const toVoyage = async (page, width) => {
      if (width < 1024) await page.locator('[data-rail-toggle]').click()
      await page.locator(mission('example-alpha')).click(); await until(page, 'mission-title')
      await page.locator('#group-voyage-alpha-one').click(); await until(page, 'journal-title')
    }
    const talking = page => page.waitForFunction(() => document.activeElement?.closest(':is(section.crew, [data-beside]) [data-own-box]'))
    for (const width of [360, 390, 1440]) part('Inline discussion ' + width, async () => {
      const theme = width === 390 ? 'midnight' : 'fieldnotes'
      const { page, context } = await openFull(browser, { width, height: width < 500 ? 844 : 900, theme, ...asked() })
      const at = `at ${width}`
      const quiet = async () => { const p = await pressed(page); return !p.sent.length && !p.acts.length }
      const D = 'decision-ve_7', H = 'handback-ve_3'
      await toVoyage(page, width)
      const names = sel => page.locator(sel).evaluateAll(a => a.map(b => b.textContent.trim()).join())
      check(`a decision offers Discuss and More, and a result Discuss and Not now ${at}`, (await names(`li[data-need=ve_7] [data-talk-actions] button`)) === 'Discuss,'
        && (await names(`li[data-need=ve_3] [data-now-words] button`)) === 'Discuss,Not now')
      check(`each action names its item ${at}`, (await page.locator(`#talk-discuss-${D}`).getAttribute('aria-describedby')) === 'need-ve_7')

      // Keyboard only: Open, then Discuss and More, in order.
      await page.locator('#open-ve_7').focus()
      const order = []
      for (let i = 0; i < 2; i++) { await page.keyboard.press('Tab'); order.push(await focus(page)) }
      check(`Tab goes Open, Discuss, More ${at}`, order.join() === ['discuss', 'more'].map(p => `talk-${p}-${D}`).join(), order)

      await fitsTalk(page, `the actions ${at}`)
      await dismiss(page, D); await until(page, `talk-reopen-${D}`)
      const row = page.locator('li[data-need=ve_7]')
      check(`Dismiss collapses the row but keeps it, its Open and the count ${at}`, (await row.getAttribute('data-dismissed')) !== null
        && (await page.locator('#journal-waiting [data-count]').innerText()) === '2' && await page.locator('#open-ve_7').isVisible()
        && (await row.innerText()).includes('Still needs you') && await quiet())
      check(`the primary Open moves to the next row ${at}`, (await page.locator('[data-needs] .primary').count()) === 1 && (await page.locator('#open-ve_3').getAttribute('class')) === 'primary')
      await page.keyboard.press('Enter'); await until(page, `talk-more-${D}`)
      check(`Reopen undoes it, back to More ${at}`, (await row.getAttribute('data-dismissed')) === null && (await page.locator('#open-ve_7').getAttribute('class')) === 'primary')

      // A new revision of a dismissed ask comes back.
      await dismiss(page, D); await until(page, `talk-reopen-${D}`)
      await change(page, showing(mixed, 'alpha-one', { revision: 2, decisions: [{ ...ask, question: 'Keep the renamed example?' }] }))
      await page.waitForFunction(() => document.querySelector('li[data-need=ve_7]') && !document.querySelector('li[data-need=ve_7][data-dismissed]'))
      check(`a changed ask returns from Dismiss and says so ${at}`, (await row.innerText()).includes('Changed since you dismissed it.'), await row.innerText())

      await shoot(page, `inline-discussion-${width}-${theme}`)

      // Discuss: the item, and room for his own words. The item is the one shown now.
      await page.locator(`#talk-discuss-${D}`).click(); await talking(page)
      let said = await conversation(page)
      check(`Discuss opens First mate about the item, ready to write ${at}`, said.about === 'Decision Keep the renamed example?' && said.text === '' && said.ready && said.over <= 0, said)
      check(`and nothing was sent ${at}`, !said.own.length && await quiet(), said)
      await page.keyboard.type('Why now?')
      await shoot(page, `discuss-${width}-${theme}`)
      await page.keyboard.press('Enter'); await page.waitForFunction(() => window.__press.own.some(r => r.action === 'send'))
      said = await conversation(page)
      check(`his Return sends the words with the item ${at}`, said.own.length === 1 && said.own[0].about?.kind === 'Decision' && said.own[0].about.id === 've_7 in Voyage alpha-one' && said.own[0].text === 'Why now?', said.own)
      await toVoyage(page, width)
      await page.locator(`#talk-discuss-${H}`).click(); await talking(page)
      said = await conversation(page)
      check(`Discuss on a handback names the result ${at}`, said.about === 'Result Example built.', said)

      await toVoyage(page, width)
      await change(page, showing(mixed, 'alpha-one', { revision: 3, decisions: [{ ...ask, question: hostile, options: [hostile], recommendation: hostile }] }))
      await page.waitForFunction(h => document.querySelector('#need-ve_7')?.textContent === h, hostile)
      await page.locator(`#talk-discuss-${D}`).click(); await talking(page)
      check(`recorded words are text everywhere ${at}`, !(await page.locator('main img[src=x]').count()) && !(await page.evaluate(() => window.__hit)))
      check(`no page errors ${at}`, !(await pressed(page)).errors.length, (await pressed(page)).errors)
      await context.close()
    })
    // What First mate did stands close together above the answer, and a table's columns fit their words.
    for (const [width, theme] of [[1440, 'midnight'], [1440, 'fieldnotes'], [390, 'midnight'], [390, 'fieldnotes']]) part(`Steps and a table ${width} ${theme}`, async () => {
      const tool = (name, input, output) => ({ kind: 'tool', use: name, name, input, output }), at = `at ${width}, ${theme}`
      const rows = ['| # | Step | Who | Done when |', '| --- | --- | --- | --- |', '| 1 | Agree when tide reminders go out | First mate | You approve the times and they are on the Page |', '| 2 | Put the agreed times in Harbor | Engineer | README.md lists the agreed times |']
      const theirs = { ...crew, roles: crew.roles.map(r => r.name === 'first-mate' ? { ...r, own: true, status: 'idle' } : r) }
      const { page, context } = await openFull(browser, { width, height: width < 500 ? 844 : 900, theme, crew: theirs, own: [
        tool('Read', { file_path: '/example/harbor/README.md' }, 'Harbor'), tool('Bash', { command: 'npm test' }, 'ok 12'), tool('Grep', { pattern: '8:30' }, 'README.md'), tool('Glob', { pattern: '*.md' }, 'README.md'), { kind: 'role', text: rows.join('\n') }] })
      if (width < 1024) await page.locator('[data-rail-toggle]').click()
      await page.locator('nav').getByText('First mate', { exact: true }).last().click()
      // More than two are one line until it is opened.
      const all = page.locator('[data-did-done] [data-work-count] >> visible=true'); await all.waitFor()
      check(`four steps are one line above the answer ${at}`, /^4\sactions$/.test((await all.innerText()).trim()) && !await page.locator('[data-own-item=tool]').count(), await all.innerText())
      await all.click(); const steps = page.locator('[data-own-item=tool] summary >> visible=true'); await steps.first().waitFor()
      const boxes = await steps.evaluateAll(a => a.map(x => { const r = x.getBoundingClientRect(); return [r.top, r.height] })), least = width < 768 ? 44 : 24
      check(`four steps are all shown, close together, each a full target ${at}`, boxes.length === 4 && boxes.every(([, h]) => h >= least) && boxes.slice(1).every(([top], i) => top - boxes[i][0] >= boxes[i][1] && top - boxes[i][0] <= least + 4), boxes)
      await steps.nth(1).click()
      check(`a step still opens to what it did ${at}`, (await page.locator('[data-own-item=tool]').nth(1).innerText()).includes('ok 12'))
      const cols = await page.locator('.markdown-table th').evaluateAll(a => a.map(x => Math.round(x.getBoundingClientRect().width)))
      check(`a column of numbers is only as wide as they need ${at}`, cols[0] < 40 && cols[1] >= 100 && cols[3] >= 100, cols)
      check(`a word or two stays on one line ${at}`, await page.locator('.markdown-table td:nth-child(3)').first().evaluate(x => { const r = document.createRange(); r.selectNodeContents(x); return new Set([...r.getClientRects()].map(b => Math.round(b.top))).size }) === 1)
      check(`nothing is wider than the window ${at}`, await page.evaluate(() => document.documentElement.scrollWidth - innerWidth) <= 0)
      await context.close()
    })
    // With First mate in a session of its own, a question or a Voyage is discussed there, named beside the message.
    for (const width of [390, 1440]) part('Discuss with First mate ' + width, async () => {
      const at = `at ${width}`, theirs = { ...crew, roles: crew.roles.map(r => r.name === 'first-mate' ? { ...r, own: true, status: 'idle' } : r) }
      const { page, context } = await openFull(browser, { width, height: width < 500 ? 844 : 900, crew: theirs, own: true })
      const about = () => page.locator('[data-own=first-mate] [data-about] >> visible=true').innerText().then(x => x.replace(/\s+/g, ' ').trim())
      const sent = async words => { await page.locator('[data-own=first-mate] textarea').fill(words); await page.keyboard.press('Enter')
        await page.waitForFunction(w => window.__press.own.some(r => r.action === 'send' && r.text === w), words); return (await pressed(page)).own.find(r => r.text === words).about }
      const toVoyage = async () => { await goHome(page); await page.locator('#home-continue').click(); await until(page, 'journal-title') }
      const edges = sel => page.locator(sel + ' >> visible=true').first().evaluate(x => { const r = x.getBoundingClientRect(); return [r.left, r.right].map(Math.round).join() })
      const lines = [await edges('.home-brief'), await edges('[data-own-box]')]
      await page.locator('#home-mission-example-alpha').click(); await until(page, 'mission-title'); lines.push(await edges('[data-journal=mission]'))
      await toVoyage()
      // First mate stands beside a Voyage where there is room for both.
      const voyage = await edges('.journey[data-journal=ready]')
      if (width < 500) lines.push(voyage)
      else { const side = (await edges('[data-beside]')).split(',').map(Number); check(`a Voyage ends where First mate begins ${at}`, +voyage.split(',')[1] <= side[0] && side[1] === width, [voyage, side]) }
      check(`Home, the message box and a Mission share their edges, and a Voyage alone does too ${at}`, new Set(lines).size === 1, lines)
      const line = await page.locator('[data-need=ve_7]').evaluate(x => { const mid = y => { const r = x.querySelector(y).getBoundingClientRect(); return r.y + r.height / 2 }; return ['p', '#open-ve_7', '[data-talk=discuss]', '[data-talk=more]'].map(mid) })
      check(`the question and what can be done with it are ${width < 500 ? 'together' : 'one row'} ${at}`, Math.max(...line.slice(0, width < 500 ? 2 : 4)) - Math.min(...line.slice(0, width < 500 ? 2 : 4)) < 2, line)
      await page.locator('#talk-discuss-decision-ve_7').click()
      await page.waitForSelector('[data-own=first-mate] [data-about] >> visible=true')
      check(`Discuss opens First mate with the question beside the message ${at}`, (await about()).startsWith('Decision ' + ask.question), await about())
      const a = await sent('Which would you pick?')
      check(`the message carries the decision ${at}`, a?.kind === 'Decision' && a.id === 've_7 in Voyage alpha-one', a)
      await goHome(page); await page.locator('#home-mission-example-alpha').click(); await until(page, 'mission-title')
      await page.locator('[data-journal=mission] [data-voyage-ask] button').click()
      await page.waitForSelector('[data-own=first-mate] [data-about] >> visible=true')
      const m = await sent('What is next here?')
      check(`a Mission's way to ask carries the Mission ${at}`, m?.kind === 'Mission' && m.id === 'example-alpha', m)
      await goHome(page); await page.locator('#home-mission-example-alpha').click(); await until(page, 'mission-title')
      await page.locator('#mission-new-voyage').click()
      const goal = page.locator('[data-own=first-mate] textarea >> visible=true'); await goal.waitFor()
      check(`New Voyage starts one in that Mission ${at}`, await goal.inputValue() === 'New Voyage in Example alpha: ', await goal.inputValue())
      await goal.fill('')
      await toVoyage()
      await page.waitForSelector('[data-own=first-mate] [data-about] >> visible=true')
      const v = await sent('What is left?')
      check(`a Voyage's own box is on its page, and carries the Voyage ${at}`, v?.kind === 'Voyage' && v.id === 'alpha-one', v)
      if (width < 500) { await page.locator('[data-own-act=more]').click(); await page.locator('[data-module-menu]').getByRole('menuitem', { name: 'New conversation', exact: true }).click() }
      else await page.locator('[data-beside] [data-own-act=new]').click()
      check(`New conversation is in the menu, or above the one beside the page ${at}`, (await pressed(page)).own.some(r => r.action === 'new'), (await pressed(page)).own)
      check(`no page errors ${at}`, !(await pressed(page)).errors.length, (await pressed(page)).errors)
      await context.close()
    })
    // Beside a page a message is about that page, and only what was there when Send was pressed goes.
    part('What a message is about, beside a page', async () => {
      const voyages = [v('harbor', 'Harbor charts', 'ship', { started: true }), v('tides', 'Tide alerts', 'ship', { started: true })], read = '2026-12-16T21:30:00Z'
      const journal = { state: 'ready', read, voyages, voyage: { slug: 'harbor', title: 'Harbor charts', status: 'open', recorded: read, goal: 'Charts.' }, revision: 4, omitted: 0, partial: false, sitting: {}, steps: [], decisions: [], decided: [] }
      const theirs = { ...crew, roles: crew.roles.map(r => r.name === 'first-mate' ? { ...r, own: true, status: 'idle' } : r) }
      const { page, context } = await openFull(browser, { width: 1440, height: 900, journal, crew: theirs, own: true, layouts: noTalk })
      const side = page.locator('[data-beside]'), field = side.locator('textarea'), rest = () => page.waitForTimeout(300)
      const about = async () => (await side.locator('[data-own-about]').innerText()).replace(/\s+/g, ' ').trim()
      const go = async name => { await page.locator('nav button, nav a', { hasText: name }).first().click(); await page.locator('#journal-title', { hasText: name }).waitFor(); await rest() }
      const sends = async () => (await pressed(page)).own.filter(a => a.action === 'send').map(a => a.text + '|' + a.about?.id)
      await go('Tide alerts'); await side.waitFor(); await field.click(); await rest()
      await go('Harbor charts'); await side.waitFor()
      check('it is about the Voyage he is on, after he asked about another', await about() === 'Voyage Harbor charts', await about())
      await go('Tide alerts')
      check('and so with the panel open', await about() === 'Voyage Tide alerts', await about())
      // Main answers a Send only when told to.
      await page.evaluate(() => { const own = window.offlineVoyage.crew.own, act = own.act, held = []; window.__answer = () => held.shift()?.(); own.act = async r => { if (r.action === 'send') { const go = new Promise(f => held.push(f)); const out = await act(r); await go; return out } return act(r) } })
      const answer = async () => { await page.evaluate(() => window.__answer()); await rest() }
      await go('Harbor charts'); await field.fill('First'); await field.press('Enter'); await field.press('Enter')
      await go('Tide alerts'); await field.pressSequentially(' half a th'); await answer(); await answer()
      check('pressed twice, with more typed after, only the first words go', (await sends()).join() === 'First|harbor' && (await field.inputValue()).trim() === 'half a th', [await sends(), await field.inputValue()])
      await go('Harbor charts'); await field.fill('One'); await field.press('Enter'); await field.pressSequentially(' two'); await field.press('Enter')
      await go('Tide alerts'); await field.pressSequentially(' three'); await field.press('Enter'); await field.pressSequentially(' four'); await answer(); await answer(); await answer()
      check('each press sends its own words, about where it was pressed', (await sends()).slice(1).join() === 'One|harbor, two|harbor, three|tides' && await field.inputValue() === ' four', [await sends(), await field.inputValue()])
      await field.fill('Five'); await field.press('Enter'); await field.pressSequentially(' six'); await field.press('Enter'); for (let i = 0; i < 3; i++) await field.press('Backspace'); await field.pressSequentially('sev'); await answer(); await answer()
      check('and words changed since they were pressed wait for him', (await sends()).slice(4).join() === 'Five|tides' && await field.inputValue() === ' sev', [await sends(), await field.inputValue()])
      // Words that only begin like the ones sent are new ones, however they came.
      for (const [how, write] of [['typed', async () => { await field.press('Meta+a'); await field.pressSequentially('Yesterday broke') }], ['put at once', async () => { await field.press('Meta+a'); await page.keyboard.insertText('Yesterday broke') }]]) {
        const before = (await sends()).length
        await field.fill('Yes'); await field.press('Enter'); await write(); await answer()
        check(`words ${how} over the ones sent stay whole`, (await sends()).slice(before).join() === 'Yes|tides' && await field.inputValue() === 'Yesterday broke', [(await sends()).slice(before), await field.inputValue()])
        await field.fill('Yes'); await field.press('Enter'); await write(); await field.press('Enter'); await answer(); await answer()
        check(`and go whole when he presses Send again, ${how}`, (await sends()).slice(before + 1).join() === 'Yes|tides,Yesterday broke|tides' && await field.inputValue() === '', [(await sends()).slice(before + 1), await field.inputValue()])
      }
      check('no page errors', !(await pressed(page)).errors.length, (await pressed(page)).errors)
      await context.close()
    })
    // A Ship with no folder is asked for one above the message box, never by Send.
    for (const width of [390, 1440]) part('A Ship with no folder yet ' + width, async () => {
      const at = `at ${width}`, theirs = { ...crew, roles: crew.roles.map(r => r.name === 'first-mate' ? { ...r, own: true, status: 'idle' } : r) }
      const { page, context } = await openFull(browser, { width, height: 900, crew: theirs, own: { project: null } }), field = page.locator('[data-own=first-mate] textarea >> visible=true')
      const did = async () => (await pressed(page)).own.filter(a => ['project', 'send'].includes(a.action)).map(a => a.text ?? a.action).join()
      await field.waitFor()
      check(`Home asks for it beside the message box ${at}`, /Which folder is this Ship’s work in\?/.test(await page.locator('[data-own-folder]').innerText()))
      await field.fill('Hello'); await field.press('Enter'); await page.waitForTimeout(200)
      check(`Return sends nothing, opens nothing and says why ${at}`, await did() === '' && await field.inputValue() === 'Hello' && (await page.locator('[data-own-feedback]').innerText()) === 'Choose this Ship’s folder first.' && await page.locator('[data-own-act=send]').isDisabled(), await did())
      await page.locator('[data-own-folder] button').click()
      check(`its button asks for the folder ${at}`, await did() === 'project', await did())
      check(`nothing is wider than the window ${at}`, await page.evaluate(() => document.documentElement.scrollWidth - innerWidth) <= 0)
      check(`no page errors ${at}`, !(await pressed(page)).errors.length, (await pressed(page)).errors)
      await context.close()
    })
    // With nobody to ask, whatever would ask isn't there.
    for (const width of [390, 1440]) part('Inline discussion, no conversation ' + width, async () => {
      const { page, context } = await openFull(browser, { width, height: width < 500 ? 844 : 900 })
      const at = `at ${width}`, D = 'decision-ve_7'
      await toVoyage(page, width)
      check(`only More is offered, with Dismiss in it ${at}`, await page.locator('li[data-need=ve_7] [data-talk-actions] button').evaluateAll(a => a.filter(b => b.checkVisibility()).map(b => b.dataset.talk).join()) === 'more')
      await dismiss(page, D); await until(page, `talk-reopen-${D}`)
      await change(page, showing(mixed, 'alpha-one', { revision: 2, steps: [], decisions: [] }))
      await page.waitForFunction(() => !document.querySelector('[data-talk-actions]'))
      check(`nor does a Voyage with no plan ${at}`, !(await texts(page, '[data-ask-plan]')).length)
      await context.close()
    })
    for (const width of [390, 1440]) part('Asking for a plan ' + width, async () => {
      const { page, context } = await openFull(browser, { width, height: width < 500 ? 844 : 900, journal: showing(mixed, 'alpha-one', { steps: [], decisions: [] }), ...asked() })
      const at = `at ${width}`, ask = page.locator('[data-ask-plan] >> visible=true')
      await toVoyage(page, width)
      check(`a Voyage with no plan offers to ask for one ${at}`, await ask.count() === 1 && (await ask.boundingBox()).height >= (width < 768 ? 44 : 24), await ask.count())
      check(`it has an edge, whether or not it leads ${at}`, await ask.evaluate(b => { const edge = () => parseFloat(getComputedStyle(b).borderTopWidth) > 0 || getComputedStyle(b).backgroundColor !== 'rgba(0, 0, 0, 0)', led = edge(); b.classList.remove('primary'); const quiet = parseFloat(getComputedStyle(b).borderTopWidth) > 0; b.classList.add('primary'); return led && quiet }))
      await shoot(page, `ask-plan-${width}`)
      check(`and has no tabs while there is only the Overview ${at}`, await page.locator('[data-voyage-views] button >> visible=true').count() === 0 && await page.locator('#journal-title').isVisible(), await texts(page, '[data-voyage-views] button'))
      await ask.click(); await talking(page)
      const said = await conversation(page)
      check(`it opens First mate about the Voyage with the request written, not sent ${at}`, said.about?.startsWith('Voyage ') && said.text === 'Please propose a plan for this Voyage.' && said.ready && !said.own.length, said)
      await toVoyage(page, width)
      await change(page, showing(mixed, 'alpha-one', { revision: 2, decisions: [] }))
      await page.waitForFunction(() => document.querySelector('[data-journal] article[data-step]'))
      check(`with a plan it isn't offered ${at}`, await ask.count() === 0)
      check(`no page errors ${at}`, !(await pressed(page)).errors.length, (await pressed(page)).errors)
      await context.close()
    })
    // A handback's revision includes its verification and whose assignment it is.
    for (const width of [390, 1440]) part('Inline discussion handbacks ' + width, async () => {
      const { page, context } = await openFull(browser, { width, height: width < 500 ? 844 : 900, ...asked() })
      const at = `at ${width}`, H = 'handback-ve_3'
      const row = page.locator('li[data-need=ve_3]')
      const fail = { ...by, by: 'engineer', ranBy: 'inspector', candidate: 'a'.repeat(40), command: 'npm test', exit: 1, independent: true, refs: [] }
      const failed = { ...step.assignment, checks: [fail] }
      const back = () => page.waitForFunction(() => document.querySelector('li[data-need=ve_3]') && !document.querySelector('li[data-need=ve_3][data-dismissed]'))
      await toVoyage(page, width)
      // Dismiss, then a newly failed independent check: the handback returns.
      await dismiss(page, H); await until(page, `talk-reopen-${H}`)
      await change(page, showing(mixed, 'alpha-one', { revision: 2, steps: [{ ...step, assignment: failed }] }))
      await back()
      check(`a newly failed check returns a dismissed handback ${at}`, (await row.innerText()).includes('Changed since you dismissed it.'), await row.innerText())
      // Dismiss, then the step is assigned again: the earlier handback is history, so it leaves the list.
      await dismiss(page, H); await until(page, `talk-reopen-${H}`)
      const again = { ...going.assignment, entry: 've_10', step: 'd2', holder: { role: 'second-role', provider: 'claude' } }
      await change(page, showing(mixed, 'alpha-one', { revision: 3, steps: [{ ...step, assignment: again }],
        earlier: [{ title: 'Example step', step: 'd2', retired: false, assignment: { ...failed, replaced: {} } }] }))
      await row.waitFor({ state: 'detached' })
      check(`a reassignment takes a dismissed handback off the list ${at}`, await page.locator('[data-open-handback=ve_3]').count() === 0)
      check(`handback cases send nothing and raise no errors ${at}`, !(await pressed(page)).sent.length && !(await pressed(page)).acts.length && !(await pressed(page)).errors.length, await pressed(page))
      await context.close()
    })
    // Discuss and Dismiss on the decision in the Sitting, after the answer and outside it, with one
    // dismissal shared with the Overview; leaving to discuss keeps the answer begun.
    for (const width of [390, 1440]) part('Question discussion ' + width, async () => {
      const theme = width === 390 ? 'midnight' : 'fieldnotes'
      const { page, context } = await openFull(browser, { width, height: width < 500 ? 844 : 900, theme, ...asked() })
      const at = `at ${width}`, D = 'decision-ve_7'
      const card = page.locator('[data-sitting-card]'), talk = card.locator('[data-talk-card]'), form = card.locator('form[data-answer]')
      const quiet = async () => { const p = await pressed(page); return !p.sent.length && !p.acts.length }
      const begun = async () => await page.locator('#answer-ve_7-1').isChecked() && (await page.locator('#answer-ve_7-text').inputValue()) === 'Answer in progress'
      const fits = name => page.evaluate(() => ({ over: document.documentElement.scrollWidth - innerWidth,
        wide: [...document.querySelectorAll('[data-sitting-card] *')].filter(x => x.getClientRects().length && x.getBoundingClientRect().right > innerWidth + 1).map(x => x.id || x.tagName),
        small: [...document.querySelectorAll('[data-sitting-card] [data-talk-card] button')]
          .filter(x => x.getClientRects().length && x.getBoundingClientRect().height < 44).map(x => x.id || x.dataset.talk) }))
        .then(seen => check(`${name}: fits, with full-size targets`, seen.over <= 0 && !seen.wide.length && !seen.small.length, seen))
      await toVoyage(page, width)
      await page.locator('#open-ve_7').click()
      await card.waitFor()
      check(`a question’s card offers Discuss and More, naming its question ${at}`,
        (await talk.locator('[data-talk-actions] button').evaluateAll(a => a.map(b => b.textContent.trim()).join())) === 'Discuss,'
        && (await page.locator(`#talk-discuss-${D}`).getAttribute('aria-describedby')) === 'q-ve_7')
      check(`Discuss follows Record answer, on its line where there is room, and records nothing ${at}`, await page.evaluate(() => {
        const f = document.querySelector('[data-sitting-card] form[data-answer] [data-sitting-action=answer]'), t = document.querySelector('[data-sitting-card] [data-talk-card]')
        if (!f || !t) return false
        const a = f.getBoundingClientRect(), b = t.getBoundingClientRect()
        return !!(f.compareDocumentPosition(t) & Node.DOCUMENT_POSITION_FOLLOWING)
          && (innerWidth < 768 ? b.top >= a.bottom - 1 : b.left >= a.right && Math.abs(a.top + a.bottom - b.top - b.bottom) < 4) && !t.querySelector('[data-sitting-action], [data-draft]')
      }))
      await fits(`Question discussion ${at}`)

      await page.locator('label:has(#answer-ve_7-1)').click()
      await page.locator('#answer-ve_7-text').fill('Answer in progress')
      check(`a note keeps the option ${at}`, await begun())
      await dismiss(page, D); await until(page, `talk-reopen-${D}`)
      check(`Dismiss on the card keeps the decision, its answer and a way back ${at}`, (await talk.getAttribute('data-dismissed')) !== null
        && (await talk.innerText()).includes('Dismissed for now. Still needs you.') && await form.isVisible() && await page.locator('[data-sitting-action=answer]').isVisible()
        && await begun() && (await card.locator('h2').innerText()).includes('Keep the example?') && await quiet())
      await page.locator(`#talk-reopen-${D}`).click(); await until(page, `talk-more-${D}`)
      await page.locator(`#talk-discuss-${D}`).click(); await talking(page)
      const said = await conversation(page)
      check(`Discuss opens First mate about the question ${at}`, said.about === 'Decision Keep the example?' && said.ready && !said.own.length && await quiet(), said)
      await toVoyage(page, width)
      await page.locator('#open-ve_7').click(); await card.waitFor()
      check(`and the answer in progress is there on the way back ${at}`, await begun())
      await shoot(page, `sitting-discussion-${width}-${theme}`)

      // Answered: no discussion actions remain on a decision that no longer waits.
      await page.locator('[data-sitting-action=answer]').click()
      await page.waitForFunction(() => window.__press.sent.length === 1)
      check(`only the answer action records the answer ${at}`, (await pressed(page)).sent.length === 1)
      await change(page, showing(mixed, 'alpha-one', { revision: 2, decisions: [] }))
      await page.waitForFunction(() => !document.querySelector('[data-sitting-card] [data-talk-card]'))
      check(`no actions once the decision isn't waiting ${at}`, !(await page.locator(`#talk-discuss-${D}`).count()))
      check(`no page errors in the Sitting ${at}`, !(await pressed(page)).errors.length && !(await pressed(page)).acts.length, await pressed(page))
      await context.close()
    })
    // A real long crew exchange read through Voyage refreshes: what the owner opened, focused and
    // was reading stays with exactly that snapshot, and with nothing else.
    for (const width of [390, 1440]) part('Crew review reading ' + width, async () => {
      const at = `at ${width}`, hash = 'f'.repeat(40)
      const request = 'Check the restart replay for quartz-ledger. ' + 'Keep both sessions, their receipts and the earlier answers exactly as recorded. '.repeat(5)
      const reply = Array.from({ length: 60 }, (_, i) => `${i + 1}. npm --prefix workspace run press -- --only "Message corrections" /srv/example/marlotte/workspace/tools/mission-press.cjs@${hash}`).join('\n')
      const earlier = n => ({ title: `Earlier request ${n}`, question: `Earlier question ${n} about quartz-ledger.`, replies: [{ text: `Earlier answer ${n}.`, original: true }] })
      const review = { voyage: 'alpha-one', connected: true, subject: 'First mate and Engineer', title: 'Restart replay', question: request, replies: [{ text: reply, original: true }], history: [earlier(1), earlier(2)] }
      const changed = { ...review, replies: [...review.replies, { text: 'Replay checked after the restart.', original: false }] }
      const base = showing(mixed, 'alpha-one', { workKey: 'review-a', crewReview: review })
      const { page, context } = await openFull(browser, { width, height: width < 500 ? 844 : 900, journal: base, theme: width < 500 ? 'midnight' : 'fieldnotes' })
      const thread = page.locator('[data-review-thread]')
      const summary = n => thread.locator('summary').nth(n)
      const opened = () => thread.locator('details').evaluateAll(a => a.map(d => d.open).join())
      const focusedSummary = () => page.evaluate(() => [...document.querySelectorAll('[data-review-thread] summary')].indexOf(document.activeElement))
      const line = thread.locator('[data-review-line] p').filter({ hasText: '60. npm' })
      const place = () => line.evaluate(p => Math.round(p.getBoundingClientRect().top - document.querySelector('main').getBoundingClientRect().top))
      const refresh = async (journal, wait) => { await change(page, journal); await page.waitForFunction(wait) }
      // Opens the assignment and the first earlier request, and focuses that request's summary.
      const readSome = async () => { await summary(0).click(); await summary(1).click(); await summary(1).evaluate(s => s.focus({ preventScroll: true })) }
      const fresh = name => opened().then(async o => check(`${name}: starts as drawn, nothing carried and no focus moved into it ${at}`, o === 'false,false,false' && (await focusedSummary()) === -1, [o, await focusedSummary()]))
      const leaks = () => page.evaluate(words => [...document.querySelectorAll('*')].flatMap(el => [...el.attributes]
        .filter(a => words.some(w => a.value.includes(w))).map(a => el.tagName + '[' + a.name + ']')), ['quartz-ledger', hash.slice(0, 12), 'Keep both sessions', 'Earlier answer', 'Replay checked'])
      if (width < 1024) await page.locator('[data-rail-toggle]').click()
      await page.locator(mission('example-alpha')).click(); await until(page, 'mission-title')
      await page.locator('#group-voyage-alpha-one').click(); await until(page, 'journal-title')
      await thread.waitFor()
      check(`the snapshot opens with its assignment folded and earlier requests closed ${at}`, (await opened()) === 'false,false,false', await opened())

      // Everything open: the long technical reply wraps in its column and every disclosure is a full target.
      await summary(0).click(); await summary(2).click()
      check(`the assignment and an earlier request open ${at}`, (await opened()) === 'true,false,true', await opened())
      const layout = await page.evaluate(() => { const t = document.querySelector('[data-review-thread]'), r = t.getBoundingClientRect()
        return { over: document.documentElement.scrollWidth - innerWidth,
          wide: [...t.querySelectorAll('*')].filter(x => x.getClientRects().length && x.getBoundingClientRect().right > r.right + 1).map(x => x.tagName),
          small: [...t.querySelectorAll('summary')].filter(x => x.getBoundingClientRect().height < 44).map(x => x.textContent.trim()),
          clipped: [...t.querySelectorAll('[data-review-line] p')].filter(p => p.getClientRects().length && p.scrollWidth > p.clientWidth + 1).length } })
      check(`a long technical message wraps, nothing overflows, disclosures are 44 tall ${at}`, layout.over <= 0 && !layout.wide.length && !layout.small.length && !layout.clipped, layout)
      check(`no message text is kept in any attribute ${at}`, !(await leaks()).length, await leaks())

      // Reading a third of the way into the long reply, with focus on the second earlier request.
      await line.evaluate(p => { const m = document.querySelector('main'), r = p.getBoundingClientRect(); m.scrollTop += r.top - m.getBoundingClientRect().top + r.height / 3 })
      await summary(2).evaluate(s => s.focus({ preventScroll: true }))
      const before = await place()
      check(`reading inside the long reply ${at}`, before < 0, before)

      // Unrelated refreshes: a new decision above it, and the receipt moving on.
      await refresh({ ...base, revision: 2, read: '2026-12-16T21:32:00Z', crewReview: { ...review, receipt: 'read' },
        decisions: [ask, { ...ask, entry: 've_9', seq: 9, question: 'Also keep the second example?' }] }, () => document.querySelector('li[data-need=ve_9]'))
      check(`an unrelated refresh keeps the open assignment and earlier request ${at}`, (await opened()) === 'true,false,true', await opened())
      check(`it keeps keyboard focus on the same earlier request ${at}`, (await focusedSummary()) === 2, await focusedSummary())
      const after = await place()
      check(`it keeps the reading place in the long reply ${at}`, Math.abs(after - before) <= 2, [before, after])
      await page.keyboard.press('Enter')
      check(`the kept focus still works the disclosure from the keyboard ${at}`, (await opened()) === 'true,false,false', await opened())
      await page.keyboard.press('Enter')
      await shoot(page, `crew-review-reading-${width}`)

      // A changed exchange, other work, lost access and another Voyage each start as drawn.
      await refresh({ ...base, revision: 3, crewReview: changed }, () => document.querySelector('[data-review-thread]')?.textContent.includes('Replay checked after the restart.'))
      await fresh('a new reply')
      await readSome()
      await refresh({ ...base, revision: 4, workKey: 'review-b', crewReview: changed }, () => document.querySelector('[data-voyage-contact]')?.dataset.workKey === 'review-b')
      await fresh('another work key')
      await readSome()
      await refresh({ ...base, revision: 5, workKey: 'review-b', crewReview: changed, lost: 'unreachable' }, () => !document.querySelector('[data-review-thread]'))
      await refresh({ ...base, revision: 6, workKey: 'review-b', crewReview: changed }, () => document.querySelector('[data-review-thread]'))
      await fresh('access lost and back')
      await readSome()
      await refresh(showing(mixed, 'alpha-two', { revision: 7, workKey: 'review-b', crewReview: { ...changed, voyage: 'alpha-two' } }),
        () => document.querySelector('#journal-title')?.textContent === 'Second example Voyage' && document.querySelector('[data-review-thread]'))
      await fresh('another Voyage')
      const pinned = { ...review, selection: 'original' }
      await refresh({ ...base, revision: 8, crewReview: pinned }, () => document.querySelector('#journal-title')?.textContent !== 'Second example Voyage' && document.querySelector('[data-review-thread]'))
      await readSome()
      await summary(1).evaluate(el => el.scrollIntoView({block:'start'}))
      const rowTop = () => summary(1).evaluate(el => el.getBoundingClientRect().top)
      const origin = await rowTop()
      await refresh({ ...base, revision: 9, crewReview: { ...changed, selection: 'original' } }, () => document.querySelector('[data-review-thread]')?.textContent.includes('Replay checked after the restart.'))
      check(`an appended reply keeps the earlier request open, focused and in place ${at}`, (await opened()) === 'true,true,false' && (await focusedSummary()) === 1 && Math.abs(await rowTop()-origin) <= 2, [origin, await rowTop(), await focusedSummary(), await opened()])
      await refresh({ ...base, revision: 10, crewReview: { ...changed, selection: 'replacement' }, decisions: [ask,{ ...ask, entry:'ve_10', seq:10, question:'New selection?' }] }, () => document.querySelector('li[data-need=ve_10]'))
      await fresh('identical words under a replacement selection')
      const waiting = { ...review, selection: 'pending', replies: [] }
      await refresh({ ...base, revision: 11, crewReview: waiting }, () => document.querySelectorAll('[data-review-thread] summary').length === 2)
      await summary(0).click()
      await summary(0).evaluate(el => el.focus({preventScroll:true}))
      await refresh({ ...base, revision: 12, crewReview: { ...waiting, replies: review.replies } }, () => document.querySelectorAll('[data-review-thread] summary').length === 3)
      check(`first reply leaves focus on the open earlier request ${at}`, (await opened()) === 'false,true,false' && (await focusedSummary()) === 1, [await opened(), await focusedSummary()])
      check(`still no message text in attributes, no sends and no errors ${at}`, !(await leaks()).length && !(await pressed(page)).sent.length
        && !(await pressed(page)).acts.length && !(await pressed(page)).errors.length, [await leaks(), await pressed(page)])
      await context.close()
    })
    part('Read-only plan return', async () => {
      const steps = Array.from({length:28}, (_, i) => ({...by,id:'p'+i,title:'Verify delivery '+(i+1),status:'waiting'}))
      const journal = showing(mixed,'alpha-one',{steps,decisions:[]})
      const {page,context} = await openFull(browser,{width:390,height:844,theme:'midnight',journal})
      await page.locator('[data-rail-toggle]').click()
      await page.locator(mission('example-alpha')).click(); await until(page,'mission-title')
      await page.locator('#group-voyage-alpha-one').click(); await until(page,'journal-title')
      const row = page.locator('[data-plan] [data-open-step=p16]')
      const inspect = async () => {
        await row.evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}))
        const y = (await row.boundingBox()).y
        await row.click(); await until(page,'step-title')
        return y
      }
      const back = async () => {
        await page.locator('header [data-crumb]').click(); await row.waitFor()
      }
      const y = await inspect()
      await back()
      check('Plan Back restores the same row and focus', Math.abs((await row.boundingBox()).y-y)<2 &&
        await row.evaluate(el=>el===document.activeElement))
      for (const over of [{ revision:2 },{ voyage:{ ...journal.voyage,slug:'alpha-two' }, revision:2 }]) {
        await inspect()
        const title = over.voyage ? 'Other Voyage' : 'Revised step'
        await change(page,{...journal,...over,steps:steps.map((s,i)=>i===16?{...s,title}:s)})
        await page.waitForFunction(t=>document.querySelector('#step-title')?.textContent===t,title)
        await back()
        // The same Voyage goes back to its row. Another one has none to go back to.
        if (over.voyage) check(title+' starts at the Overview heading',await focus(page)==='journal-title' &&
          await page.evaluate(()=>document.querySelector('main').scrollTop===0))
        else check(title+' goes back to its row, on screen',await row.evaluate(el=>{const r=el.getBoundingClientRect();return el===document.activeElement&&r.top>=0&&r.bottom<=innerHeight}))
      }
      await context.close()
    })

    // Overview → step → Back: a verified selection comes back as it was read and opened. In
    // memory only; another selection, work, Voyage or lost access while in the step forgets it,
    // and nothing here takes focus from a field being typed in.
    for (const width of [390, 1440]) part('Crew review return ' + width, async () => {
      const at = `at ${width}`, hash = 'e'.repeat(40)
      const request = 'Inspect the replay step for quartz-ledger. ' + 'Keep both sessions, their receipts and the earlier answers exactly as recorded. '.repeat(5)
      const reply = Array.from({ length: 60 }, (_, i) => `${i + 1}. npm --prefix workspace run press -- --only "Crew review" /srv/example/marlotte/workspace/browser/development.ts@${hash}`).join('\n')
      const earlier = n => ({ title: `Earlier request ${n}`, question: `Earlier question ${n}.`, replies: [{ text: `Earlier answer ${n}.`, original: true }] })
      const review = { voyage: 'alpha-one', connected: true, selection: 'original', subject: 'First mate and Engineer', title: 'Replay step', question: request, replies: [{ text: reply, original: true }], history: [earlier(1), earlier(2)] }
      const base = showing(mixed, 'alpha-one', { workKey: 'review-a', crewReview: review })
      const { page, context } = await openFull(browser, { width, height: width < 500 ? 844 : 900, journal: base, theme: width < 500 ? 'midnight' : 'fieldnotes' })
      let n = 1
      const thread = page.locator('[data-review-thread]'), summary = i => thread.locator('summary').nth(i)
      const opened = () => thread.locator('details').evaluateAll(a => a.map(d => d.open).join())
      const line = thread.locator('[data-review-line] p').filter({ hasText: '60. npm' })
      const place = () => line.evaluate(p => Math.round(p.getBoundingClientRect().top - document.querySelector('main').getBoundingClientRect().top))
      const top = () => page.evaluate(() => document.querySelector('main').scrollTop)
      const refresh = async (more, wait) => { await change(page, { ...base, revision: ++n, ...more }); await page.waitForFunction(wait) }
      const inStep = () => page.waitForFunction(() => document.querySelector('[data-view=step]') && document.querySelector('[data-review-thread]') === null)
      // Read a third of the way into the long reply with the assignment and the second earlier request open,
      // then open the step from the plan without scrolling, as Tab and Return would.
      const readThenInspect = async () => {
        if (await summary(0).evaluate(s => !s.parentElement.open)) await summary(0).click()
        if (await summary(2).evaluate(s => !s.parentElement.open)) await summary(2).click()
        await line.evaluate(p => { const m = document.querySelector('main'), r = p.getBoundingClientRect(); m.scrollTop += r.top - m.getBoundingClientRect().top + r.height / 3 })
        const was = await place()
        await page.locator('[data-plan] [data-open-step=d2]').evaluate(b => { b.focus({ preventScroll: true }); b.click() })
        await until(page, 'step-title')
        return was
      }
      const back = async () => { await page.locator('header [data-crumb]').click(); await thread.waitFor() }
      const forgotten = async name => {
        await back()
        const seen = { opened: await opened(), top: await top(), focus: await focus(page) }
        check(`${name}: Back opens the Overview as drawn, on the step’s row ${at}`, seen.opened === 'false,false,false' && await page.evaluate(() => document.activeElement.matches('[data-plan] [data-open-step=d2]')), seen)
      }
      if (width < 1024) await page.locator('[data-rail-toggle]').click()
      await page.locator(mission('example-alpha')).click(); await until(page, 'mission-title')
      await page.locator('#group-voyage-alpha-one').click(); await until(page, 'journal-title')
      await thread.waitFor()

      // Back returns to the same reading place, disclosures and opener, through unrelated refreshes in the step.
      const before = await readThenInspect()
      check(`reading inside the long reply before the step ${at}`, before < 0, before)
      check(`Back is offered on the step as a full target ${at}`, await page.locator('header [data-crumb]').isVisible()
        && (width >= 768 || (await page.locator('header [data-crumb]').evaluate(b => b.getBoundingClientRect().height)) >= 44))
      await refresh({ read: '2026-12-16T21:41:00Z', crewReview: { ...review, receipt: 'read', replies: [...review.replies, { text: 'Replay inspected.', original: false }] } },
        () => document.querySelector('[data-view=step]'))
      await refresh({ decisions: [ask, { ...ask, entry: 've_9', seq: 9, question: 'Also keep the second example?' }], crewReview: { ...review, replies: [...review.replies, { text: 'Replay inspected.', original: false }] } },
        () => document.querySelector('[data-view=step]'))
      await back()
      const after = await place()
      check(`Back reopens the assignment and the earlier request ${at}`, (await opened()) === 'true,false,true', await opened())
      check(`Back returns to the same place in the long reply ${at}`, Math.abs(after - before) <= 2, [before, after])
      check(`focus returns to the plan row that opened the step ${at}`, await page.evaluate(() => document.activeElement?.matches('[data-plan] [data-open-step=d2]')), await focus(page))
      await shoot(page, `crew-review-return-${width}`)

      // Remembered once: the Overview's own link starts as drawn.
      await readThenInspect()
      if (width < 1024) await page.locator('[data-rail-toggle]').click()
      await page.locator('#rail-mission-example-alpha [data-journey-row]').click(); await thread.waitFor()
      check(`the Overview link isn't Back, nothing reopened ${at}`, (await opened()) === 'false,false,false', await opened())

      // Changed while in the step, even when changed back before Back: forgotten each time.
      await readThenInspect()
      await refresh({ crewReview: { ...review, selection: 'replacement' } }, () => document.querySelector('[data-view=step]'))
      await refresh({}, () => document.querySelector('[data-view=step]'))
      await forgotten('another selection')
      await readThenInspect()
      await refresh({ workKey: 'review-b' }, () => document.querySelector('[data-voyage-contact]')?.dataset.workKey === 'review-b')
      await refresh({}, () => document.querySelector('[data-voyage-contact]')?.dataset.workKey === 'review-a')
      await forgotten('another work key')
      await readThenInspect()
      await refresh({ lost: 'unreachable' }, () => document.querySelector('[data-view=step]'))
      await refresh({}, () => document.querySelector('[data-view=step]'))
      await forgotten('access lost and back')
      await readThenInspect()
      await change(page, showing(mixed, 'alpha-two', { revision: ++n, workKey: 'review-a', crewReview: { ...review, voyage: 'alpha-two' } }))
      await page.waitForFunction(() => document.querySelector('[data-view=step]') && document.querySelector('header [data-crumb]')?.textContent === 'Second example Voyage')
      await refresh({}, () => document.querySelector('header [data-crumb]')?.textContent === 'First example Voyage')
      await forgotten('another Voyage')
      await readThenInspect()
      await refresh({ crewReview: { ...review, connected: false } }, () => document.querySelector('[data-view=step]'))
      await refresh({}, () => document.querySelector('[data-view=step]'))
      await forgotten('disconnected and back')

      // Not a verified selection: nothing is remembered.
      const { selection: _, ...unverified } = review
      await refresh({ crewReview: unverified }, () => document.querySelector('[data-review-thread]'))
      await readThenInspect()
      await forgotten('an unselected snapshot')
      await refresh({}, () => document.querySelector('[data-review-thread]'))

      await typesOn(page, { at, review, refresh, readThenInspect })

      // Back with a field elsewhere being typed in: the reading place returns and focus stays in the field.
      await page.locator('header [data-crumb]').click(); await thread.waitFor()
      const kept = await readThenInspect()
      await page.evaluate(() => { const f = document.createElement('input'); f.id = 'press-probe'; f.setAttribute('aria-label', 'Probe'); document.body.append(f); f.focus() })
      await page.evaluate(() => document.querySelector('header [data-crumb]').click()); await thread.waitFor()
      check(`Back never takes focus from a field being typed in ${at}`, (await focus(page)) === 'press-probe', await focus(page))
      check(`and still returns to the reading place and disclosures ${at}`, Math.abs((await place()) - kept) <= 2 && (await opened()) === 'true,false,true', [kept, await place(), await opened()])
      check(`Back sends nothing and raises no errors ${at}`, !(await pressed(page)).sent.length && !(await pressed(page)).acts.length && !(await pressed(page)).errors.length, await pressed(page))
      await context.close()
    })
    // The lights change without the page being drawn again, and nothing is replaced under a press.
    const E = { role: 'engineer', provider: 'claude' }
    const inHand = (id, title) => ({ id, title, status: 'running', ...by, assignment: { entry: 've_' + id, step: id, holder: E, ...by, checks: [] } })
    const engineer = (status, more = {}) => ({ state: 'ready', login: 'shared', roles: [crewRole('engineer', 'Engineer', status, { running: status === 'working', busy: status === 'working', ...more })] })
    const plan = [inHand('s1', 'Mend the sail'), ...['Coil the rope', 'Oil the winch', 'Paint the hull', 'Stow the oars', 'Trim the lamp', 'Tar the seams'].map((title, i) => ({ id: 's' + (i + 2), title, status: 'waiting', ...by }))]
    part('Lights under focus', async () => {
      const { page, context } = await openFull(browser, { theme: 'midnight', crew: engineer('working'), journal: showing(mixed, 'alpha-one', { decisions: [], steps: plan, omitted: 1, reconciled: true }) })
      await page.evaluate(() => window.__press.setArt(true))
      await page.locator('#rail-mission-example-alpha [data-journey-row]').click(); await until(page, 'journal-title')
      const summary = page.locator('[data-home-underway] button').first()
      // Pressed somewhere on the page first, which leaves nothing to put right.
      await page.locator('#plan-filter').click(); await page.keyboard.press('Escape')
      await page.evaluate(() => document.querySelector('[data-plan] [data-open-step=s5]').dispatchEvent(new Event('click')))
      await summary.focus()
      await page.evaluate(() => { document.activeElement.dataset.probe = 'same' })
      const now = () => page.evaluate(() => ({ focus: document.activeElement?.dataset.probe, summary: document.querySelector('[data-home-underway]').innerText.replace(/\s+/g, ' '),
        step: document.querySelector('[data-step=s1] [data-assignment]').innerText, act: document.querySelectorAll('main [data-act=work]:not([data-home-portrait])').length,
        moving: [...document.querySelectorAll('[data-home-underway], [data-step=s1], #rail-mission-example-alpha [data-journey-row]')].reduce((n, el) => n + el.getAnimations({ subtree: true }).length, 0) }))
      const before = await now()
      check('the summary says who is working, and moves', before.summary.includes('is working on') && before.act > 0 && before.moving > 0, before)
      await page.evaluate(c => window.__press.setCrew(c), engineer('lost', { notice: 'lost' })); await page.waitForTimeout(250)
      const after = await now()
      check('a crash rests the light in the summary holding focus, and says so', !after.summary.includes('is working on') && after.summary.includes('Not working') && !after.act && !after.moving && after.step.includes('Not working'), after)
      check('and the button keeps focus, the same button', after.focus === 'same', after)
      await page.evaluate(c => window.__press.setCrew(c), engineer('working')); await page.waitForTimeout(250)
      const back = await now()
      // A button left disabled by a press that came to nothing is only put right by drawing the page again.
      await page.evaluate(() => { const b = document.querySelector('[data-open-step=s4]'); b.addEventListener('click', e => { e.stopPropagation(); b.disabled = true }) })
      const listed = role => page.evaluate(role => { const p = window.__press; p.change({ ...p.journal, voyages: p.journal.voyages.map(v => v.slug === 'ship-one' ? { ...v, inHand: [{ role }] } : v) }) }, role)
      await page.locator('[data-plan] [data-open-step=s4]').click(); await listed('lookout'); await page.waitForTimeout(150)
      check('news after a press that left its button disabled draws the whole page', await page.locator('[data-plan] [data-open-step=s4]').isEnabled())
      await summary.focus(); await page.evaluate(() => { document.activeElement.dataset.probe = 'same' })
      await listed('surveyor'); await page.waitForTimeout(150)
      check('and the next of another Voyage leaves it alone', await page.evaluate(() => document.activeElement?.dataset.probe) === 'same')
      check('it moves again with the session, focus where it was', back.summary.includes('is working on') && back.act > 0 && back.moving > 0 && back.focus === 'same', back)
      await page.evaluate(() => { const p = window.__press; p.failRead = true; p.setCrew(p.crew) }); await page.waitForTimeout(250)
      const blind = await now()
      check('a crew the page can’t read rests every light and says Activity unknown', blind.summary.includes('Activity unknown') && blind.step.includes('Activity unknown') && !blind.act && !blind.moving && blind.focus === 'same', blind)
      const row = page.locator('[data-crew-rail=engineer]')
      check('and on the crew member’s own row', (await row.innerText()).includes('Activity unknown') && !(await row.evaluate(el => el.getAnimations({ subtree: true }).length)), await row.innerText())
      check('no errors', !(await pressed(page)).errors.length, (await pressed(page)).errors)
      await context.close()
    })
    // No page moves a light's button to another step without a full redraw today, so this calls relight itself.
    part('A focused button given another step', async () => {
      const { page, context } = await open(browser)
      const code = require('node:module').stripTypeScriptTypes(fs.readFileSync(path.join(__dirname, '../browser/patch.ts'), 'utf8')).replace(/^export /gm, '')
      const seen = await page.evaluate(code => {
        const relight = new Function(code + '\nreturn relight')()
        const line = (step, more, words) => `<p data-home-underway><button data-open-step="${step}" ${more}><b>${words}</b></button></p>`
        const was = line('s1', 'title="First"', 'One'), now = line('s2', 'aria-label="Second"', 'Two')
        const el = document.body.appendChild(document.createElement('div')); el.innerHTML = was
        const b = el.querySelector('button'); b.dataset.added = 'by a script'; b.focus()
        const done = relight(el, was, now)
        return [done, b === document.activeElement && b.isConnected, b.dataset.openStep, b.title, b.getAttribute('aria-label'), b.textContent, b.dataset.added]
      }, code)
      check('it opens the step it names, keeps focus and what a script added', JSON.stringify(seen) === JSON.stringify([true, true, 's2', '', 'Second', 'Two', 'by a script']), seen)
      await context.close()
    })
    const long = { openFull: (more, b = browser) => openFull(b, { crew: engineer('working'), ...more }), journal: more => showing([mixed[0], ...more], 'alpha-one', { decisions: [], steps: plan }), v, check, until, goHome, pressed }
    part('Opening with a long list', () => opening({ ...long, launch: () => pw.chromium.launch({ executablePath: EXE, headless: true }) }))
    part('Pressing while a long list loads', () => longList(long))
    async function worker() {
      while (scenarios.length) await scenarios.shift()()
    }
    await Promise.all(shots ? [worker()] : [worker(), worker()])
  } finally { await browser.close() }
  ended(results.length, results.filter(ok => !ok).length)
})()
