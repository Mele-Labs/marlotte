// Development only. Starting a Voyage: its Page beside First mate, from New Voyage to an approved plan, pressed and
// typed in headless Chromium against a staged renderer. The Voyages, the quiz, the answers and the approval are the
// real desktop/quiz.cjs and sitting.cjs over a stand-in CLI, behind the real preload. First mate's lines are written here.
//
//   node workspace/tools/voyage-press.cjs <staged src> [folder for pictures]
//
// Stage as quiz-press.cjs says. Prints one line per check and exits 1 if any fails.
const fs = require('node:fs'), path = require('node:path'), os = require('node:os')
const home = os.homedir()
const pw = require(process.env.PW_MODULE || home + '/.npm/_npx/9833c18b2d85bc59/node_modules/playwright')
const EXE = home + '/Library/Caches/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-mac-arm64/chrome-headless-shell'
const { quiz, journal, conversation } = require('../../desktop/tests/fixtures/quiz-journal.cjs')
const { pagesEngine } = require('../../desktop/tests/fakes/pages-engine.cjs'), { pages: pagesHost } = require('../../desktop/pages-main.cjs')
const ORIGIN = 'https://development.test/', [src, shots] = process.argv.slice(2)
if (!src || !fs.existsSync(path.join(src, 'page.js'))) { console.error('usage: voyage-press.cjs <staged src> [folder]'); process.exit(64) }
if (shots) fs.mkdirSync(shots, { recursive: true })
const results = [], check = (name, ok, seen) => { results.push(!!ok); console.log((ok ? 'PASS ' : 'FAIL ') + name + (ok ? '' : ' | ' + JSON.stringify(seen))) }
const at = '2026-12-23T15:00:00Z', HERE = 'reminders', NEW = 'build-something-really-cool', COOL = 'Build something really cool'

// What goes wrong on purpose: `stuck` is a message that isn't sent, `shut` a new Voyage that can't be opened.
const X = {}
async function start(browser, { width = 1440, theme = 'fieldnotes', reduced } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'voyage-press-')), j = journal(dir)
  delete X.kept
  let page, lost = false, rev = 1, n = 0
  const told = () => void page?.evaluate(() => { window.__changed?.(); window.__own?.() }).catch(() => {})
  const here = { slug: HERE, title: 'Remind students before class', recorded: at }, there = { slug: NEW, title: COOL, recorded: at }, third = { slug: 'light-the-harbour', title: 'Light the harbour', recorded: at }, scoped = { slug: 'in-a-mission', title: 'Paint the hull', recorded: at, scope: 'mission:boat', missionTitle: 'The boat' }
  let listed = [here], on = here
  const redraw = () => { rev++; told() }, lines = []
  // One reader for each Voyage that can be on screen, over the same journal.
  const apps = new Map([[here, j.start(here, redraw, [there])], [there, j.start(there, redraw, [here])], [third, j.start(third, redraw, [here])], [scoped, j.start(scoped, redraw, [here])]])
  let app, host, t
  const turn = async v => { const was = t; on = v; app = apps.get(v); host = app.host; t = conversation(host); t.thread = lines; Object.assign(t, { working: was?.working }); await app.list(listed) }
  await turn(here)
  const context = await browser.newContext({ viewport: { width, height: width < 500 ? 844 : 900 }, colorScheme: theme === 'midnight' ? 'dark' : 'light', ...(reduced ? { reducedMotion: 'reduce' } : {}) })
  await context.route('**/*', r => {
    const name = r.request().url().slice(ORIGIN.length) || 'index.html'
    const type = { 'index.html': 'text/html', 'page.js': 'text/javascript', 'theme.css': 'text/css' }[name]
    if (!type) return r.abort()
    r.fulfill({ status: 200, contentType: type + '; charset=utf-8', body: fs.readFileSync(path.join(src, name)) })
  })
  // Its turn, in the fields own-session.cjs reports (desktop/tests/own-session.cjs holds those to the stream).
  const run = {}, calls = []
  await context.exposeFunction('__host', async (channel, r) => {
    if (channel !== 'operator-read') calls.push([channel, r])
    if (channel === 'operator-read') return { journal: { ...app.view(), read: at, omitted: 0, partial: false, ...(lost ? { lost: 'unreachable' } : {}), voyages: listed.map(v => { const { has, waiting, ...quiz } = v === on ? {} : host.brief(v.slug) ?? {}; return { status: 'open', started: false, ...v, ...(waiting === undefined ? {} : { waiting: 1, quiz }) } }) } }
    if (channel === 'journal-choose' || channel === 'journal-follow-new') {
      const to = listed.find(v => v.slug === r)
      if (!to || channel === 'journal-follow-new' && (X.shut || !host.made(r))) return false
      await turn(to)
      return true
    }
    if (channel === 'voyage-drafts-read') return X.kept ?? { fields: {} }
    if (channel === 'voyage-drafts-keep') { X.kept = r; return true }
    if (channel !== 'quiz-act') return null
    // As journal.cjs takes it.
    if (!host.answers(r.voyage)) return false
    if (r.action === 'tell') return host.send(r.voyage)
    try { host.act(r, r.voyage); await app.idle(); rev++; return true } catch { return false }
  })
  await context.exposeFunction('__page', () => (lines.forEach(x => { x.id ??= 'i' + ++n }), { rev, name: 'first-mate', title: 'First mate', state: t.waiting ? 'waiting' : t.working ? 'working' : 'idle', since: at, stopping: false, ...run, sample: false, project: '/example/harbor', name_of_project: 'harbor', folder: '/example/harbor',
    copy: true, session: true, mode: 'default', modes: ['default'], model: 'default', models: [{ value: 'default', name: 'Example' }], commands: [], order: lines.map(x => x.id),
    items: lines.map(i => { const card = host.card(i), answers = host.given?.(i); return { ...i, rev, ...(answers ? { answers } : {}), ...(i.kind === 'you' && !i.heard && !i.stuck && !run.on?.includes(i.id) ? { queued: true } : {}), ...(card ? { card: { ...card, ...(lost ? { lost: true } : {}) } } : {}) } }) }))
  // Send, as own-session.cjs answers it: the message is in the conversation at once.
  await context.exposeFunction('__act', r => {
    calls.push(['own', r])
    if (r.action === 'stop') setTimeout(() => mate('idle', 'cut'), 0)
    const again = r.action === 'repeat' && lines.find(i => i.id === r.id)
    if (again) again.unanswered = 'asked'
    if (r.action === 'again') { const i = lines.find(i => i.id === r.id); delete i.stuck; delete i.why; rev++; setTimeout(told, 0) }
    if (r.action !== 'send' && !again) return { ok: true }
    const id = 'i' + ++n
    lines.push({ id, press: id, at: new Date().toISOString(), kind: 'you', ...(X.stuck ? { stuck: X.stuck, why: 'start' } : {}), text: again ? again.text : r.text, ...(again ? { repeats: again.id, about: again.about } : r.about ? { about: r.about } : {}) }); rev++
    setTimeout(told, 0)
    return { ok: true, id }
  })
  // The real Pages host over an Engine that holds where a Page belongs.
  const kept = fs.mkdtempSync(path.join(os.tmpdir(), 'voyage-pages-')), store = pagesEngine('ship', 9, true)
  fs.chmodSync(kept, 0o700)
  const ph = pagesHost({ native: store.native, ship: 'ship', hostDir: kept, submit: w => w(), check() {}, stopped: () => false })
  const paged = { list: ph.list, latest: ph.latest, read: ph.page, draft: ph.draft, keep: ph.keep, discard: ph.discard, 'use-saved': ph.useSaved, save: ph.save, arrange: ph.arrange, place: ph.place }
  await context.exposeFunction('__pages', (name, ...a) => paged[name]({}, ...a.map(x => x ?? undefined)))
  await context.addInitScript(({ preload }) => {
    const on = {}, sub = () => () => () => {}, blank = { text: '', start: 0, end: 0 }
    const profile = { schema: 1, revision: 0, application: {}, device: {} }, draft = { schema: 1, revision: 0, place: 'home', home: blank, conversations: blank }
    window.development = { read: async () => ({ profile }), commit: async () => ({ profile }), subscribe: sub(), draft: async () => ({ profile: draft }), displayed: async () => {}, save: async () => ({ profile: draft }),
      follow: sub(), menu: sub(), history: async () => ({ history: '', ship: { id: 'ship', name: 'Studio Bookings', destinations: ['home', 'conversations'], history: '' } }),
      readTurn: async () => undefined, submit: async () => false, interrupt: async () => {}, observe: sub(), ready: () => {},
      beside: { read: async () => Number(localStorage.getItem('beside')) || undefined, save: async w => { localStorage.setItem('beside', w); return true }, changed: () => () => {} } }
    new Function('require', 'process', preload)(() => ({
      contextBridge: { exposeInMainWorld: (name, value) => { if (name === 'offlineVoyage') window.offlineVoyage = value } },
      ipcRenderer: { invoke: (channel, ...args) => window.__host(channel, ...args), send() {}, on: (name, fn) => { (on[name] ??= []).push(fn) }, removeListener() {} },
    }), { argv: ['--operator-view', '--journal-view', '--journal-only'] })
    new Function('require', 'process', preload)(() => ({
      contextBridge: { exposeInMainWorld: (name, value) => { if (name === 'offlineVoyage') window.offlineVoyage.pages = value.pages } },
      ipcRenderer: { invoke: (channel, ...args) => /^pages-/.test(channel) ? window.__pages(channel.slice(6), ...args) : Promise.reject(Error(channel)), send() {}, on: (name, fn) => { (on[name] ??= []).push(fn) }, removeListener() {} },
    }), { argv: ['--operator-view', '--journal-view', '--pages'] })
    window.__paged = () => on['pages-changed']?.forEach(f => f())
    const crew = window.__crew = { state: 'ready', login: 'shared', roles: [{ name: 'first-mate', title: 'First mate', since: '', status: 'idle', busy: false, running: true, holding: '', thread: [], own: true }] }
    const own = []
    window.offlineVoyage.crew = { read: async () => crew, act: async () => ({ ok: true }), hold: async () => false, release() {}, quit: async () => {}, cancelCheck: async () => {}, changed: fn => { window.__crewed = fn; return () => {} },
      own: { page: () => window.__page(), files: async () => [], act: r => window.__act(r), changed: fn => { own.push(fn); return () => {} }, draft: { read: async () => ({ text: '', pictures: [] }), keep: async () => true, picture: async () => false } } }
    window.__changed = () => on['voyage-changed']?.forEach(f => f())
    window.__own = () => own.forEach(f => f())
  }, { preload: fs.readFileSync(path.join(src, 'preload.cjs'), 'utf8') })
  page = await context.newPage()
  require('./patient.cjs')(page)
  page.setDefaultTimeout(5000)
  const errors = []
  page.on('pageerror', e => errors.push(String(e)))
  await page.goto(ORIGIN + 'index.html')
  await page.evaluate(t => { document.documentElement.dataset.theme = t }, theme)
  const add = x => { const i = { id: 'i' + ++n, at: new Date().toISOString(), ...x }; lines.push(i); rev++; return i }
  const mate = async (status, how = 'done', more = {}) => {
    const now = new Date().toISOString(), had = run.on ?? []
    if (status === 'working') Object.assign(run, t.working ? {} : { began: now, on: lines.filter(i => i.kind === 'you' && !i.heard).map(i => i.id) }, { heard: now, making: undefined }, more)
    else if (t.working) { if (how === 'failed') add({ kind: 'event', event: 'failed', text: more.text }); run.ended = { on: had, how, at: now, began: run.began }; for (const i of lines) if (had.includes(i.id)) { i.heard = true; if (how !== 'done') i.unanswered = how === 'cut' ? 'stopped' : 'no' }; for (const k of ['began', 'heard', 'on', 'making']) delete run[k] }
    // Longer ago is said of his press too.
    if (more.began) for (const i of lines) if (run.on.includes(i.id)) i.at = more.began
    t.working = status === 'working'; rev++; await page.evaluate(s => { window.__crew.roles[0].status = s; window.__crewed() }, status); told(); await page.waitForTimeout(150) }
  return { page, j, store, paged: () => page.evaluate(() => window.__paged()).then(() => page.waitForTimeout(250)), errors, mate, run, on: () => on.slug, idle: () => app.idle(), calls, lines, add, here, there, third, scoped,
    did: (name, input, output, more) => add({ kind: 'tool', use: 'u' + (n + 1), name: name.startsWith('=') ? name.slice(1) : 'mcp__marlotte__' + name, input, output: typeof output === 'string' ? output : JSON.stringify(output), ...(name === 'voyage_create' ? { turn: run.on ?? [] } : {}), ...more }),
    show: async () => { await app.idle(); rev++; told(); await page.waitForTimeout(250) },
    away: async on => { lost = on; j.mode(on ? 'down' : ''); rev++; told(); await page.waitForTimeout(250) },
    list: async all => { listed = all; await app.list(all); rev++; told(); await page.waitForTimeout(250) },
    go: place => page.evaluate(p => document.querySelector(`[data-place=${p}], [data-link=${p}]`).click(), place),
    talk: async () => { await page.evaluate(() => document.querySelector('[data-place=conversations], [data-link=conversations]').click()); const o = page.locator('[data-own-open=first-mate] >> visible=true'); if (await o.count()) await o.click(); await page.waitForSelector('[data-own-thread] >> visible=true') },
    shot: name => shots && page.mouse.move(0, 0).then(() => page.waitForTimeout(200)).then(() => page.screenshot({ path: path.join(shots, name + '.png') })),
    close: async () => { await context.close(); for (const a of apps.values()) await a.idle(); fs.rmSync(dir, { recursive: true, force: true }); fs.rmSync(kept, { recursive: true, force: true }) } }
}
const text = l => l.evaluate(x => x.innerText.replace(/\s+/g, ' ').trim())
const lit = page => page.evaluate(() => document.querySelector('[data-voyage-views] [aria-current=page]')?.dataset.view)
const steps = [{ title: 'Draw three versions', outcome: 'You can compare three drawings side by side.', role: 'design' }, { title: 'Build the one you pick', outcome: 'You can open it and press everything in it.', role: 'engineer' }, { title: 'Try it with two students', outcome: 'You can read what they said.' }]

;(async () => {
  const browser = await pw.chromium.launch({ executablePath: EXE, headless: true, args: ['--disable-background-networking'] })
  try {
    for (const [width, theme, reduced] of [[1440, 'midnight'], [1100, 'fieldnotes'], [390, 'fieldnotes', true]]) {
      const at = `${width} ${theme}: `, one = width < 950, s = await start(browser, { width, theme, reduced }), { page } = s
      const box = page.locator('[data-beside] textarea[data-crew-composer]'), title = page.locator('[data-new-title]')
      const side = async n => { if (one) { await page.locator(`[data-side=${n}]`).click(); await page.waitForTimeout(200) } }
      const work = page.locator('.journey [data-work]'), line = page.locator('[data-beside] [data-own-work], [data-beside] [data-own-now]')
      const until = f => page.waitForFunction(f, null, { timeout: 5000 }).then(() => true, () => false)
      const wide = () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)
      const say = async words => { await side('talk'); await box.fill(words); await box.press('Enter'); await page.waitForTimeout(100) }
      await s.show()
      await page.evaluate(() => document.querySelector('[data-new-voyage]').click())
      await page.waitForTimeout(400)
      check(at + 'New Voyage opens beside First mate, ready to write in', await box.isVisible() && await box.evaluate(x => x === document.activeElement), await page.evaluate(() => document.activeElement.outerHTML.slice(0, 120)))
      if (!one) {
        const talk = await page.locator('[data-beside]').boundingBox(), main = await page.locator('main').boundingBox()
        check(at + 'First mate is on the right, and both sides have room', talk.x > main.x && talk.width >= 340 && main.width >= 460, [talk, main])
        const edge = page.locator('[data-beside-edge]'), w = () => page.locator('[data-beside]').evaluate(x => x.getBoundingClientRect().width)
        await edge.focus(); const was = await w(); await page.keyboard.press('ArrowLeft'); const more = await w()
        check(at + 'the line moves by the keyboard', more > was, [was, more])
        await page.keyboard.press('ArrowRight'); await box.focus()
        await page.locator('[data-side=page]').click(); check(at + 'the Voyage can fill the window', await page.locator('[data-beside]').isHidden() && await title.isVisible())
        await page.locator('[data-side=talk]').click(); check(at + 'and so can First mate', await box.isVisible() && await page.locator('main').isHidden())
        await page.locator('[data-side=both]').click(); await box.focus()
      }
      await page.keyboard.type('Build something really cool. I am not sure what.')
      if (!one) check(at + 'the title follows the goal', await title.inputValue() === COOL, await title.inputValue())
      await page.keyboard.press('Enter'); await page.waitForTimeout(150)
      check(at + 'what is on its way is named', /Sending your goal to First mate/.test(await text(page.locator('[data-beside]'))), await text(page.locator('[data-beside]')))
      await side('page')
      check(at + 'the goal sent, the Voyage’s page says so at once', await until(() => /First mate/.test(document.querySelector('.journey [data-work]')?.innerText ?? '')), await page.locator('.journey').first().innerText())
      await s.mate('working'); s.did('=Read', { file_path: '/example/harbor/docs/plan.md' }, '', { running: true }); await s.mate('working')
      check(at + 'and what First mate is reading, from its own tool', await until(() => /docs\/plan\.md|plan\.md/.test(document.querySelector('.journey [data-work-doing]')?.textContent ?? '')), await text(work))
      s.lines.at(-1).running = undefined
      await s.list([s.here, s.there]); s.did('voyage_create', { title: COOL, brief: 'Something nobody has seen.' }, { voyage: NEW, title: COOL }); await s.show(); await page.waitForTimeout(400)
      check(at + 'once recorded, the Voyage takes its place', s.on() === NEW && await page.locator('#journal-title').innerText() === COOL, s.on())
      check(at + 'and with nothing in it yet it shows no tabs', !await page.locator('[data-voyage-views] button >> visible=true').count(), await page.locator('[data-voyage-views]').innerText().catch(() => ''))
      s.j.ask(NEW); s.did('quiz_ask', { voyage: NEW, questions: quiz }, { voyage: NEW, asked: quiz.map(q => q.question) }); await s.mate('idle'); await s.show()
      if (one) check(at + 'the switch says First mate waits', await until(() => document.querySelector('[data-side=talk]')?.hasAttribute('data-waits') || !!document.querySelector('.journey [data-quiz-line]')))
      await side('talk')
      const asked = page.locator('[data-own-quiz]').last()
      const askedInView = () => asked.locator('[data-quiz-choice]').first().evaluate(x => { const r = x.getBoundingClientRect(), at = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return !!at && (x === at || x.contains(at) || !!at.closest('label')?.contains(x) || !!x.closest('li, label, fieldset')?.contains(at)) })
      // Its closing words come after the questions.
      for (let i = 0; i < 4; i++) { s.lines.push({ id: 'close' + i, at: new Date().toISOString(), kind: 'role', text: 'I have three questions before I plan this. Answer them above, and I will write the plan from what you say. '.repeat(4) }); await s.show() }
      check(at + 'what First mate says after its questions leaves them in view', await askedInView(), await text(page.locator('[data-beside]')))
      await page.locator('[data-beside] [data-own-scroll]').evaluate(x => { x.scrollTop = 0; x.dispatchEvent(new Event('scroll')) }); await page.waitForTimeout(200)
      if (!one) {
        await page.locator('.journey [data-unplanned] [data-open-quiz]').click(); await page.waitForTimeout(300)
        check(at + 'and the page’s “Answer 3 questions” opens them in their own tab, with First mate still beside', await lit(page) === 'questions' && await page.locator('.journey [data-quiz] [data-quiz-answer]').isVisible() && await box.isVisible() && await page.evaluate(() => document.activeElement.id === 'quiz-title'), [await lit(page), await page.evaluate(() => document.activeElement.outerHTML.slice(0, 120))])
        await page.locator('[data-voyage-views] [data-view=overview]').click(); await page.waitForTimeout(200)
      }
      await asked.scrollIntoViewIfNeeded()
      for (let i = 0; i < 4; i++) s.lines.pop()
      await s.show()
      if (shots) await s.shot(width + '-asked')
      await page.setViewportSize({ width, height: 667 }); await page.waitForTimeout(150)
      const seen = await page.evaluate(() => { const q = [...document.querySelectorAll('[data-own-quiz]')].at(-1), top = q.closest('[data-own-scroll]').getBoundingClientRect(), r = x => q.querySelector(x).getBoundingClientRect(); return [r('h2, h3').top - top.top, top.bottom - r('[data-quiz-answer]').bottom] })
      check(at + 'in a short window the question and its buttons are both in view', seen.every(n => n >= 0), seen)
      await page.setViewportSize({ width, height: one ? 844 : 900 })
      check(at + 'one row of the sidebar says where he is', await page.locator('nav [role=treeitem][aria-current=page]').count() === 1, await page.locator('nav [role=treeitem][aria-current=page]').allInnerTexts())
      for (let i = 0; i < 3; i++) { await asked.locator('[data-quiz-choice]').first().click(); await asked.locator('[data-quiz-answer]').click(); await page.waitForTimeout(i < 2 ? 350 : 200) }
      const talk = await text(page.locator('[data-beside]')), inView = l => l.evaluate(x => { const r = x.getBoundingClientRect(), at = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return !!at && (x.contains(at) || at.contains(x)) }).catch(() => false)
      check(at + 'in a fifth of a second the conversation says First mate is getting the answers', /Sending your answers to First mate/.test(talk) && await inView(page.locator('[data-beside] [data-own-work] strong')), talk)
      check(at + 'it claims no missing plan, repeats no answer, and isn’t “Ready”', !/no plan yet|My answers for|Ready/.test(talk) && /You answered 3 questions/.test(talk), talk)
      const fold = page.locator('[data-own-quiz] details').last()
      check(at + 'the whole quiz is one press away', !await fold.evaluate(x => x.open) && (await fold.locator('summary').click(), await fold.evaluate(x => x.open)) && await fold.locator('li').count() === 3, await text(fold))
      await fold.locator('summary').click(); await page.waitForTimeout(150)

      // The wait after the last answer
      check(at + 'the last answer shows at once in the conversation', await until(() => /First mate|Sending/.test(document.querySelector('[data-beside] [data-own-now]')?.innerText ?? '') || /Sending|reads this next/.test(document.querySelector('[data-beside]').innerText)), await text(page.locator('[data-beside]')))
      await side('page')
      check(at + 'and on the Voyage, where the steps will be', await work.isVisible() && /Sending your answers to First mate/.test(await text(work)), await work.count() && await text(work))
      // One clock for the whole wait, and Stop beside it as a button
      const seconds = async () => (await page.locator('.journey [data-work-time]').textContent()).split(':').reduce((a, b) => a * 60 + Number(b), 0)
      await until(() => document.querySelector('.journey [data-work-time]').textContent.split(':').reduce((a, b) => a * 60 + Number(b), 0) >= 2); const waited = await seconds()
      await side('talk'); await s.mate('working')
      const stopRow = where => page.locator(where + ' [data-work]').evaluate(x => { const r = q => x.querySelector(q).getBoundingClientRect(), t = r('[data-work-time]'), b = r('[data-work-stop]'), c = getComputedStyle(x.querySelector('[data-work-stop]')); return { apart: Math.abs((t.top + t.bottom) / 2 - (b.top + b.bottom) / 2), line: parseFloat(c.borderTopWidth) > 0 && c.borderTopColor !== 'rgba(0, 0, 0, 0)' } })
      const fine = r => r.apart <= 2 && r.line
      const inTalk = await stopRow('[data-beside]'); check(at + 'Stop is a button on the clock’s row, in the conversation', fine(inTalk), inTalk)
      await side('page'); const onPage = await stopRow('.journey'); check(at + 'and on the Voyage', fine(onPage), onPage)
      check(at + 'the clock doesn’t go back when First mate begins', waited >= 2 && await seconds() >= waited, [waited, await seconds()])
      check(at + 'both cards have a lantern lit', await page.locator('[data-beside] [data-own-work] [data-lamp]').count() === 1 && await work.locator('[data-lamp]').count() === 1)
      // A minute with nothing new is said while the card's end stays in view
      await side('talk'); await s.mate('working', '', { heard: new Date(Date.now() - 57500).toISOString() })
      const quietly = await until(() => /Nothing new for a minute/.test(document.querySelector('[data-beside] [data-own-work] [data-work-quiet]')?.textContent ?? '')); await page.waitForTimeout(150)
      const end = await page.locator('[data-beside] [data-own-work] [data-work]').evaluate(x => { let p = x.parentElement; while (p.scrollHeight <= p.clientHeight + 1 && p.parentElement) p = p.parentElement; return Math.round(p.getBoundingClientRect().bottom - x.getBoundingClientRect().bottom) })
      check(at + 'after a quiet minute the whole card is still in view', quietly && end >= 0, [quietly, end])
      await s.mate('working')
      check(at + 'the conversation says First mate is on the plan', /the plan/.test((await line.allInnerTexts()).join(' ')) && await page.locator('[data-beside] [data-own-work] img, [data-beside] [data-own-work] [data-monogram]').count() > 0, await line.allInnerTexts())
      check(at + 'and stands at its end', await page.locator('[data-own-thread]').evaluate(x => { while (x && x.scrollHeight <= x.clientHeight + 1) x = x.parentElement; return !x || x.scrollTop + x.clientHeight >= x.scrollHeight - 30 }))
      await side('page')
      const ago = ms => new Date(Date.now() - ms).toISOString()
      await s.mate('working', '', { began: ago(372000), heard: ago(190000) }); await page.waitForTimeout(1200)
      check(at + 'minutes in, it says how long, how long it has been quiet, and that he can leave', /6:1\d/.test(await text(work)) && /Nothing new for 3 minutes\. It’s still running\./.test(await text(work)) && /You can leave/.test(await text(work)), await text(work))
      check(at + 'and claims no share or time left', !/%|remaining|of \d steps/.test(await text(work)))
      if (reduced) check(at + 'with reduced motion nothing moves', await page.evaluate(() => document.getAnimations().filter(a => a.playState === 'running').length === 0))
      if (width === 1440) {
        await s.go('home'); await page.waitForTimeout(300)
        check(at + 'Home says it is being planned, and so does the sidebar', await page.locator('main [data-now]', { hasText: 'Being planned' }).count() === 1 && (await page.locator('main').innerText()).match(/Being planned/g).length === 1 && await page.locator('nav [data-now]', { hasText: 'Being planned' }).count() === 1, await page.locator('main').innerText())
        await page.locator('nav [data-journey-row]').click(); await page.waitForTimeout(400)
      }
      const own = page.locator('.pages[data-under] [data-page-text]')
      await own.click(); await page.keyboard.type('Only for the winter')
      await s.mate('working', '', { heard: ago(0) }); await s.show(); await page.keyboard.type('.')
      check(at + 'he can write on it meanwhile, and the caret stays', (await own.innerText()).trim() === 'Only for the winter.', await own.innerText())
      await page.evaluate(() => document.activeElement.blur())
      for (let i = 0; i < 100 && ![...s.store.pages.keys()].some(p => s.store.where(p).number); i++) await page.waitForTimeout(100)
      const kept = [...s.store.pages.keys()].map(p => [s.store.pages.get(p).at(-1).version.title, s.store.where(p).place])
      check(at + 'it is kept as a Page of the Voyage, by itself', kept.length === 1 && kept[0][0] === COOL && kept[0][1].id === NEW, kept)
      await s.mate('working', '', { making: { tool: 'mcp__marlotte__voyage_plan', steps: ['Draw three versions'] } })
      check(at + 'a step shows once it is written', await until(() => document.querySelectorAll('.journey [data-work-steps] li').length === 1), await text(work))

      // How it can end
      for (const [how, words, more] of [['cut', 'You stopped First mate'], ['closed', 'First mate stopped before it was done'], ['failed', 'First mate couldn’t finish', { text: 'The service was overloaded.' }], ['done', 'First mate finished without a plan']]) {
        await s.mate('idle', how, more)
        const said = await text(work)
        check(at + `${how}: says so, stops the clock and has a next press`, said.includes(words) && said.includes('no plan yet') && !await page.locator('.journey [data-work-time], .journey [data-work-stop]').count() && await page.locator('.journey [data-work] button').count() === 1 && await wide(), said)
        await say('Go on with the plan.'); await s.mate('working'); await side('page')
      }
      await page.locator('main').evaluate(x => { x.scrollTop = 0 })
      const waitWide = await work.evaluate(x => x.getBoundingClientRect().width)
      const pg = s.store.write('What we are making', 'A lamp that knows the tide.'); s.did('page_make', { title: 'What we are making' }, { page: pg }); await s.paged()
      s.j.plan(NEW, steps, { page: pg }); s.did('voyage_plan', { voyage: NEW, steps }, { voyage: NEW, revision: 1, steps }); s.add({ kind: 'role', text: 'I assumed it is for one person.' }); await s.mate('idle'); await s.show(); await page.waitForTimeout(500)
      check(at + 'the plan opens in its own tab', await lit(page) === 'plan' && await page.locator('[data-voyage-views] [data-view=plan]').isVisible(), [await lit(page), await page.locator('main').evaluate(x => x.scrollTop), await page.evaluate(() => document.activeElement.outerHTML.slice(0, 120))])
      check(at + 'the plan is there with one Approve in view', await page.locator('.journey [data-approve-yes]').count() === 1 && await page.locator('[data-approve-yes] >> visible=true').count() === 1 && !await work.count(), await page.locator('[data-approve-yes]').count())
      const planWide = () => page.locator('.journey [data-plan]').first().evaluate(x => x.getBoundingClientRect().width)
      check(at + 'with a Page in the Ship and one in the Voyage, the plan is as wide as the wait was', Math.abs(await planWide() - waitWide) <= 1, [waitWide, await planWide()])
      s.store.move(s.store.write('A second Page', 'Also here.'), { kind: 'move', place: { kind: 'voyage', id: NEW } }); await s.paged(); await page.waitForTimeout(300)
      check(at + 'and with a Page listed on it', Math.abs(await planWide() - waitWide) <= 1, [waitWide, await planWide(), await page.locator('.journey [data-kind=pages]').innerText()])
      if (width === 1440) { await page.setViewportSize({ width: 1900, height: 900 }); await page.waitForTimeout(300); const all = await page.locator('.journey [data-board]').evaluate(x => x.getBoundingClientRect().width); check(at + 'also in a wider window', Math.abs(await planWide() - all) <= 1, [all, await planWide()]); await page.setViewportSize({ width, height: 900 }); await page.waitForTimeout(300) }
      check(at + 'no line says where the conversation is', !/Open beside this Voyage/.test(await page.locator('.journey').first().innerText()))
      await s.mate('working')
      const names = [await page.locator('.journey').first().innerText(), await page.locator('nav [data-journey-row]').first().textContent(), await page.locator('#voyage-waiting').innerText()]
      check(at + 'it is a plan to approve everywhere, while First mate finishes its reply', /Approve this plan/.test(names[0]) && /Plan to approve/.test(names[1]) && names[2].trim() === '1 waiting' && !names.some(x => /Being planned|Not started|Waiting on you/.test(x)), names)
      await s.mate('idle')
      check(at + 'his own words are kept under it', (await own.innerText()).includes('Only for the winter.') && await page.locator('p[data-plan-page] >> visible=true').count() === 1)

      // With more steps, or First mate still finishing its reply, nothing covers the plan and Approve stays in view
      for (const n of [3, 6, 12]) {
        if (n > 3) { const steps_ = Array.from({ length: n }, (_, i) => ({ ...steps[i % 3], title: `${steps[i % 3].title} ${i + 1}` })); s.j.plan(NEW, steps_, { page: pg }); s.did('voyage_plan', { voyage: NEW, steps: steps_ }, { voyage: NEW, revision: 2, steps: steps_ }); await s.show(); await page.waitForTimeout(700) }
        await s.mate('working'); await page.locator('main').evaluate(x => { x.scrollTop = 0 }); await page.waitForTimeout(200)
        const again = page.locator('.journey [data-approve] button').first(), rows = await page.evaluate(() => { const dock = document.querySelector('[data-plan-dock]').getBoundingClientRect(), main = document.querySelector('main').getBoundingClientRect(); return [Math.round(main.bottom - dock.bottom), document.querySelectorAll('.journey [data-work]').length] })
        check(at + `${n} steps: Approve is in view at the top of the page, and no strip lies over them`, await inView(again) && rows[0] >= 0 && rows[1] === 0, rows)
        await s.mate('idle')
      }
      if (await page.locator('.journey [data-approve-see]').count()) { await page.locator('.journey [data-approve-see]').click(); await page.waitForTimeout(700) }
      check(at + 'before Approve no step says “Not started”', !/Not started/.test(await text(page.locator('.journey [data-plan]'))), await text(page.locator('.journey [data-plan]')))

      // What First mate hasn't read, or was stopped at, comes before Approve
      const ask = page.locator('.journey [data-approve]'), pressed = () => s.calls.filter(c => c[1]?.action === 'approve').length
      const other = s.add({ kind: 'you', text: 'What does it cost?' }); await s.mate('working')
      for (const about of [undefined, { kind: 'New Voyage', id: 'ship', name: 'New Voyage' }]) {
        const i = s.add({ kind: 'you', text: 'Leave out step two, please', ...(about ? { about } : {}) }); await s.show()
        await side('page'); await page.locator('.journey [data-approve-yes]').click(); await page.waitForTimeout(150)
        check(at + `Approve asks about a message First mate hasn’t begun on${about ? ', whatever it is about' : ''}`, /First mate hasn’t read your last message yet\./.test(await text(ask)) && !pressed(), await text(ask))
        await page.locator('.journey [data-approve-first-send]').click(); await side('page')
        s.lines.splice(s.lines.indexOf(i), 1); await s.show()
      }
      await s.mate('idle')
      s.add({ kind: 'you', text: 'Make it blue' }); s.add({ kind: 'you', text: 'And louder' }); await s.mate('working'); await s.mate('idle', 'cut')
      await page.locator('.journey [data-approve-yes]').first().click(); await page.waitForTimeout(150)
      check(at + 'stopped before two changes were done, Approve asks about both', /isn’t done/.test(await text(ask)) && /Send both/.test(await text(ask)) && !pressed(), await text(ask))
      await page.locator('.journey [data-approve-first-send]').click(); await page.waitForTimeout(300)
      const repeats = s.calls.filter(c => c[1]?.action === 'repeat').map(c => s.lines.find(i => i.id === c[1].id)?.text)
      check(at + 'and sends both, in the order they were said', JSON.stringify(repeats) === JSON.stringify(['Make it blue', 'And louder']), repeats)
      await side('talk'); check(at + 'each says it was stopped', (await page.locator('[data-beside]').innerText()).includes('Asked again.')); await side('page')
      await s.mate('working'); await s.mate('idle'); other.heard = true

      // A question or a thank you leaves the plan alone, and brings Approve under the answer
      await say('Thanks, looks good'); await s.mate('working'); s.add({ kind: 'role', text: 'Press Approve and step 1 starts.' }); await s.mate('idle'); await s.show()
      check(at + 'after a yes in words, Approve is under the answer', await page.locator('[data-own-thread] > li, [data-own-thread] li[data-own-item]').last().locator('[data-approve-yes]').count() === 1)
      await box.fill('And add a sound'); await side('page')
      const yes = page.locator('.journey [data-approve-yes]')
      await yes.click(); await page.waitForTimeout(150)
      check(at + 'Approve asks about words that weren’t sent', /hasn’t been sent/.test(await text(page.locator('.journey [data-approve]'))) && !s.calls.some(c => c[1]?.action === 'approve'), await text(page.locator('.journey [data-approve]')))
      await page.locator('.journey [data-approve-first-send]').click(); await page.waitForTimeout(150)
      check(at + 'and sends them first', s.lines.some(i => i.kind === 'you' && i.text === 'And add a sound') && !s.calls.some(c => c[1]?.action === 'approve'))
      await s.mate('working'); await side('page')
      check(at + 'while the plan is changed it stays on the page', await page.locator('.journey [data-plan] h3, .journey [data-plan] [data-step], .journey [data-plan] li').count() >= 3 || /Draw three versions/.test(await page.locator('.journey').first().innerText()))
      await s.mate('idle', 'done')
      const place = () => page.evaluate(() => { const r = s => document.querySelector(s)?.getBoundingClientRect(); return [r('#journal-title').top, r('#journal-plan').top, r('.journey [data-plan] article, .journey [data-plan] [data-step]')?.top ?? 0, document.querySelector('[data-beside]')?.getBoundingClientRect().width].map(n => Math.round(n)) })
      await yes.scrollIntoViewIfNeeded(); const before = await place()
      await yes.click(); await page.waitForTimeout(500)
      check(at + 'approving is one press and moves nothing', s.calls.some(c => c[1]?.action === 'approve') && JSON.stringify(await place()) === JSON.stringify(before), [before, await place()])
      check(at + 'and says what happens next', /Telling First mate you approved|starting the work/.test(await text(work)), await work.count() && await text(work))
      await s.mate('working')
      check(at + 'then that First mate is starting the work', /First mate is starting the work/.test(await text(work)), await work.count() && await text(work))
      check(at + 'nothing is wider than the window, and nothing failed', await wide() && !s.errors.length, s.errors)
      await s.close()
    }
    for (const width of [1440, 390]) {
      const at = `${width}: `, one = width < 950, s = await start(browser, { width }), { page } = s, main = page.locator('main')
      const box = page.locator('[data-beside] textarea[data-crew-composer]'), side = async n => { if (one) { await page.locator(`[data-side=${n}]`).click(); await page.waitForTimeout(200) } }
      const fresh = async (words, from = '[data-new-voyage]') => { await page.evaluate(q => document.querySelector(q).click(), from); await page.waitForTimeout(400); await side('talk'); await box.click(); await page.keyboard.type(words); await page.keyboard.press('Enter'); await page.waitForTimeout(150) }
      const rail = async () => { if (one && !await page.locator('nav').isVisible()) { await page.locator('[data-rail-toggle], [aria-label="Show sidebar"], [aria-label="Sidebar"]').first().click(); await page.waitForTimeout(250) } }
      await s.show()
      // Two goals, one after the other: each opens its own Voyage
      await fresh('Build something really cool.'); await s.mate('working'); const first = s.run.on
      await side('page'); check(at + 'a goal sent keeps its name, and says how to change it', await page.locator('[data-new-title]').evaluate(x => x.readOnly) && await page.locator('[data-new-title]').inputValue() === COOL, await page.locator('[data-new-title]').inputValue())
      await page.evaluate(() => document.querySelector('[data-place=home], [data-link=home]').click()); await page.waitForTimeout(300)
      const goal = page.locator('[data-rail-goal]'); check(at + 'from Home the goal is one press away, being planned', await goal.count() === 1 && /Being planned/.test(await goal.innerText().then(t => t || goal.textContent())), await goal.count() && await goal.textContent())
      await goal.evaluate(x => x.click()); await page.waitForTimeout(300)
      check(at + 'and it opens as he left it', await page.locator('[data-starting]').count() === 1 && /working on your goal/.test(await page.locator('.journey').first().textContent()), await page.locator('main').innerText())
      await fresh('Light the harbour.')
      await s.list([s.here, s.there]); s.did('voyage_create', { title: COOL, brief: 'x' }, { voyage: NEW, title: COOL }, { turn: first }); await s.show(); await page.waitForTimeout(400)
      check(at + 'the first goal’s Voyage doesn’t open in the second one’s place', s.on() === HERE && await page.locator('[data-starting]').count() === 1, s.on())
      await s.mate('idle'); await s.mate('working')
      await s.list([s.here, s.there, s.third]); s.did('voyage_create', { title: 'Light the harbour', brief: 'x' }, { voyage: 'light-the-harbour', title: 'Light the harbour' }); await s.show(); await page.waitForTimeout(500)
      check(at + 'the second goal opens its own', s.on() === 'light-the-harbour' && !await goal.count(), [s.on(), await goal.count()])
      // It fails, and he is elsewhere
      await s.mate('idle', 'failed', { text: 'API Error: 529 {"type":"error","error":{"type":"overloaded_error"}}' })
      await side('page'); const page_ = await page.locator('.journey').first().innerText()
      check(at + 'the page says in plain words why it failed', /Claude is busy\./.test(page_) && !/[{}]/.test(page_), page_)
      await side('talk'); check(at + 'so does the conversation', await page.locator('[data-own-item=event]').last().evaluate(x => /Claude is busy/.test(x.textContent) && !x.querySelector('details').open), await page.locator('[data-own-item=event]').last().innerText().catch(e => String(e)))
      await page.evaluate(() => document.querySelector('[data-place=home], [data-link=home]').click()); await page.waitForTimeout(400)
      const needs = page.locator('[data-home-needs]')
      check(at + 'Home has it under Needs you, with a way in', /First mate couldn’t finish the plan/.test(await needs.innerText().catch(() => '')) && await needs.locator('button', { hasText: 'Open' }).count() >= 1, await main.innerText())
      check(at + 'and the sidebar marks it', await page.locator('nav [role=treeitem]', { hasText: 'Light the harbour' }).first().evaluate(x => /Waiting on you/.test(x.textContent)), await page.locator('nav').textContent())
      // From a Mission
      await s.list([s.here, s.there, s.third, s.scoped]); await s.show()
      await page.evaluate(() => document.querySelector('nav [data-rail-mission] [data-row], nav [data-rail-mission]').click()); await page.waitForTimeout(400)
      if (await page.locator('#mission-new-voyage').count()) {
        await fresh('Paint the mast.', '#mission-new-voyage')
        const sent = s.calls.filter(c => c[1]?.action === 'send').at(-1)?.[1]
        check(at + 'New Voyage from a Mission passes the Mission on in the message', sent?.about?.kind === 'New Voyage' && sent.about.id === 'boat', sent)
      } else check(at + 'New Voyage from a Mission passes the Mission on in the message', false, await main.innerText())
      check(at + 'nothing failed', !s.errors.length, s.errors)
      await s.close()

      // One press of Ask First mate on a Voyage
      const v = await start(browser, { width }); await v.show()
      await v.page.locator('nav [data-journey-row]').evaluate(x => x.click()); await v.page.waitForTimeout(400)
      const ask = v.page.locator(':is([data-voyage-ask] button, [data-beside-toggle]) >> visible=true').first(), had = await ask.count(); if (had) await ask.click(); await v.page.waitForTimeout(300)
      check(at + 'Ask First mate on a Voyage opens the conversation about it, ready to write in', had && await v.page.evaluate(() => document.activeElement.matches('textarea[data-crew-composer]') && /Remind students/.test(document.activeElement.closest('form').innerText)), [had, await v.page.locator('main').innerText()])
      await v.close()

      // The plan arrives while he writes under it
      const w = await start(browser, { width }); await w.list([w.here, w.there]); await w.show()
      const talkOnce = w.add({ kind: 'you', text: 'Plan it', about: { kind: 'Voyage', id: HERE, name: 'Remind students before class' } }); await w.mate('working'); void talkOnce
      await w.page.locator('nav [data-journey-row]').evaluate(x => x.click()); await w.page.waitForTimeout(400)
      const own = w.page.locator('.pages[data-under] [data-page-text]')
      if (await own.count()) {
        await own.click(); await w.page.keyboard.type('Ask the students first'); const top = () => w.page.evaluate(() => Math.round(document.activeElement.getBoundingClientRect().top)), was = await top()
        w.j.plan(HERE, Array.from({ length: 8 }, (_, i) => ({ ...steps[i % 3], title: 'Step ' + (i + 1) })), {}); await w.show(); await w.page.waitForTimeout(700)
        check(at + 'a plan that arrives leaves the line he writes where it was', Math.abs(await top() - was) <= 2, [was, await top()])
        const here = w.page.locator('[data-plan-here] button >> visible=true'), told = await here.count(); check(at + 'and says so, with a press that goes to it', told === 1)
        if (told) {
          await w.mate('idle'); await w.page.locator('.journey [data-approve-yes] >> visible=true').first().click(); await w.page.waitForTimeout(500)
          check(at + 'and goes once he has answered the plan', w.calls.some(c => c[1]?.action === 'approve') && !await here.count(), [await here.count(), w.calls.slice(-3), await w.page.locator('.journey [data-approve]').first().innerText().catch(() => '')])
          w.j.plan(HERE, Array.from({ length: 9 }, (_, i) => ({ ...steps[i % 3], title: 'Step ' + (i + 1) })), {}); await own.scrollIntoViewIfNeeded(); await w.show(); await w.page.waitForTimeout(700)
        }
        if (await here.count()) { await here.click(); await w.page.waitForTimeout(500); check(at + 'which goes to the plan', await w.page.locator('#journal-plan').evaluate(x => { const r = x.getBoundingClientRect(); return r.top >= 0 && r.top < 400 }) && !await here.count()) }
      } else check(at + 'a plan that arrives leaves the line he writes where it was', false, await w.page.locator('main').innerText())
      check(at + 'nothing failed there', !w.errors.length, w.errors)
      await w.close()
    }
    // A goal that wasn't sent, was taken back, was cut off, or can't be told from another
    for (const width of [1440, 390]) {
      const at = `${width}: `, one = width < 950
      const scene = async (name, run) => {
        for (const k in X) delete X[k]
        const s = await start(browser, { width }), { page } = s, box = page.locator('[data-beside] textarea[data-crew-composer]')
        const side = async n => { if (one) { await page.locator(`[data-side=${n}]`).click(); await page.waitForTimeout(200) } }
        const fresh = async words => { await page.evaluate(() => document.querySelector('[data-new-voyage]').click()); await page.waitForTimeout(400); await side('talk'); await box.fill(words); await box.press('Enter'); await page.waitForTimeout(250); await side('page') }
        const here = () => text(page.locator('.journey').first()), home = async () => { await s.go('home'); await page.waitForTimeout(300); return text(page.locator('main')) }
        const rows = () => page.locator('[data-rail-goal]').evaluateAll(all => all.map(x => x.textContent)), again = async () => { await page.reload(); await page.waitForTimeout(700); await s.show() }
        const create = async more => { await s.list([s.here, s.there]); s.did('voyage_create', { title: COOL, brief: 'x' }, { voyage: NEW, title: COOL }, more); await s.show(); await page.waitForTimeout(300) }
        await s.show(); await run({ s, page, fresh, here, home, rows, again, create, side })
        check(`${at}${name}: nothing failed, and nothing is wider than the window`, !s.errors.length && await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), s.errors)
        await s.close()
      }
      await scene('not sent', async ({ s, page, fresh, here, home, rows, again }) => {
        X.stuck = 'not-sent'; await fresh('Build something really cool. Now.')
        check(at + 'a goal that wasn’t sent says so, and never that First mate has it', /wasn’t sent/.test(await here()) && !/has your goal/.test(await here()) && await page.locator('[data-goal-send]').count() === 1, await here())
        await s.shot(at.slice(0, -2) + '-goal-not-sent')
        check(at + 'Home has it under Needs you', /Needs you.*Your goal wasn’t sent/.test(await home()), await home())
        await again(); const seen = await home()
        check(at + 'and still after the app was closed, with its row', /Your goal wasn’t sent/.test(seen) && /Not sent/.test((await rows()).join()), [seen, await rows()])
        await s.shot(at.slice(0, -2) + '-goal-home')
        await page.locator('[data-open-goal]').click(); await page.waitForTimeout(300)
        X.stuck = ''; await page.locator('[data-goal-send]').click(); await page.waitForTimeout(300)
        check(at + 'Send again sends it', s.calls.some(c => c[1]?.action === 'again') && !/wasn’t sent/.test(await here()) && await page.locator('.journey [data-work]').count() === 1, await here())
      })
      await scene('taken back', async ({ s, page, fresh, here, rows }) => {
        X.stuck = 'not-sent'; await fresh('Build something really cool. Now.'); const line = s.lines.pop(); await s.show()
        check(at + 'taken back, the page is at its start', /Say what you want/.test(await here()) && !(await rows()).length && !await page.locator('[data-new-title]').evaluate(x => x.readOnly), [await here(), await rows()])
        s.lines.push(line); await s.show(); check(at + 'and it is there again when it is brought back', /wasn’t sent/.test(await here()) && (await rows()).length === 1, [await here(), await rows()])
      })
      await scene('can’t be opened', async ({ s, page, fresh, here, create }) => {
        await fresh('Build something really cool. Now.'); await s.mate('working'); X.shut = true; await create()
        check(at + 'a Voyage that can’t be opened yet is named, and nothing says there is none', /First mate started “Build something really cool”/.test(await here()) && !/no Voyage yet/.test(await here()), await here())
        X.shut = false; await s.show(); await page.waitForTimeout(300)
        check(at + 'and opens by itself at the next read', s.on() === NEW && await page.locator('#journal-title').isVisible(), s.on())
      })
      await scene('two in one turn', async ({ s, page, fresh, here, rows, create, again, home }) => {
        await fresh('What is the weather like?'); await fresh('Build something really cool. Now.'); await s.mate('working'); await create(); await s.mate('idle'); await s.show()
        check(at + 'a Voyage that may be for either of two goals is named and opened only by a press', /First mate started “Build something really cool”.*can’t tell/.test(await here()) && s.on() === HERE, [await here(), s.on()])
        await s.shot(at.slice(0, -2) + '-goal-either')
        const last = page.locator('[data-rail-goal]').first(); await last.evaluate(x => x.click()); await page.waitForTimeout(300)
        check(at + 'on both pages', (await rows()).length === 2 && await page.locator('[data-goal-open]').count() === 1, [await rows(), await here()])
        await page.locator('[data-goal-off]').click(); await page.waitForTimeout(300)
        check(at + 'one can be taken off the list', (await rows()).length === 1, await rows())
        await again(); check(at + 'and stays off after the app was closed', (await rows()).length <= 1 && !/weather/.test((await rows()).join() + await home()), [await rows(), await home()])
      })
      await scene('cut off', async ({ s, page, fresh, rows, again, home, create }) => {
        await fresh('Build something really cool. Now.'); await s.mate('working'); await s.go('home'); await s.mate('idle', 'failed', { text: 'API Error: 529 overloaded' })
        check(at + 'one that failed is on Home', /First mate couldn’t finish your goal/.test(await home()), await home())
        s.lines.find(i => i.kind === 'you').unanswered = ''; delete s.run.ended; await again()
        check(at + 'one it answered without a Voyage too', /First mate finished without starting a Voyage/.test(await home()), await home())
        s.add({ kind: 'you', text: 'A tide clock', press: 'later' }); await s.mate('working'); await create(); await s.mate('idle'); await s.show()
        check(at + 'told more in the conversation, no “No Voyage yet” is left once it has one', !(await rows()).length && !/without starting a Voyage/.test(await home()), [await rows(), await home()])
      })
      await scene('left and come back to', async ({ s, page, fresh, create, side, here }) => {
        const ago = ms => new Date(Date.now() - ms).toISOString(), card = page.locator('.journey [data-work]'), said = async () => await card.count() ? text(card) : 'no card: ' + await here()
        // Neither way of coming back has First mate report anything.
        const back = async reload => { if (reload) await page.reload(); else await s.go('home'); await page.waitForTimeout(500); await page.locator('nav [data-journey-row], nav [role=treeitem]', { hasText: COOL }).first().evaluate(x => (x.closest('button') ?? x.querySelector('button') ?? x).click()); await page.waitForTimeout(400); if (one) await side('page').catch(() => {}) }
        await fresh('Build something really cool. Now.'); await s.mate('working'); await create()
        await s.mate('working', '', { began: ago(372000), heard: ago(190000) }); await page.waitForTimeout(1100)
        for (const reload of [false, true]) {
          await back(reload); const now = await said()
          check(at + `minutes into a silent wait, ${reload ? 'the app opened again' : 'back from Home'}, the card is there with its clock and Stop`, /working on/.test(now) && /6:\d\d/.test(now) && await card.locator('[data-work-stop]').count() === 1, now)
        }
        await s.away(true); check(at + 'with the connection lost it still counts, and nothing offers to plan it again', /6:\d\d/.test(await said()) && !/Plan it with First mate/.test(await here()), await here()); await s.away(false)
        await s.mate('idle', 'failed', { text: 'API Error: 529 overloaded' })
        for (const reload of [false, true]) {
          await back(reload); const now = await said()
          check(at + `after a failure, ${reload ? 'the app opened again' : 'back from Home'}, it says so with Ask again`, /couldn’t finish/.test(now) && await card.locator('[data-work-again]').count() === 1, now)
          await s.shot(at.slice(0, -2) + '-failed-' + (reload ? 'reload' : 'home'))
        }
        // By the keyboard
        await card.locator('[data-work-again]').focus(); await page.keyboard.press('Enter'); await page.waitForTimeout(250)
        check(at + 'asked again, it says that, with its lantern lit', /^Asking First mate again/.test(await said()) && await card.locator('[data-lamp]').evaluate(x => !x.querySelector('[data-flight]') && x.offsetWidth > 0), await said())
        await s.mate('working'); check(at + 'and the keyboard is on Stop', await page.evaluate(() => document.activeElement.matches('.journey [data-work-stop]')), await page.evaluate(() => document.activeElement.outerHTML.slice(0, 120)))
        await page.keyboard.press('Enter'); await page.waitForTimeout(400)
        check(at + 'and, stopped, on Ask again', await page.evaluate(() => document.activeElement.matches('.journey [data-work-again]')), await page.evaluate(() => document.activeElement.outerHTML.slice(0, 120)))
        check(at + 'which the conversation calls the same', !/Send again/.test(await page.locator('[data-own-thread]').first().textContent()) && /Ask again/.test(await page.locator('[data-own-thread]').first().textContent()))
      })
      await scene('answered on the page', async ({ s, page, fresh, create, side, here }) => {
        const card = page.locator('.journey [data-work]')
        await fresh('Build something really cool. Now.'); await s.mate('working'); await create()
        s.j.ask(NEW); s.did('quiz_ask', { voyage: NEW, questions: quiz }, { voyage: NEW, asked: quiz.map(q => q.question) }); await s.mate('idle'); await s.show(); await side('page')
        await page.locator('.journey [data-open-quiz]').click(); await page.waitForTimeout(300)
        for (let i = 0; i < 3; i++) { await page.locator('.journey [data-quiz-choice]').first().click(); await page.locator('.journey [data-quiz-answer]').click(); await page.waitForTimeout(350) }
        check(at + 'the last answer given in Questions, the same card is there, counting', await lit(page) === 'questions' && await card.count() === 1 && /Sending your answers to First mate/.test(await text(card)) && await card.locator('[data-work-time]').isVisible(), await here())
        await s.mate('working'); const now = await here()
        check(at + 'with its lantern, Stop and that he can leave', await card.locator('[data-lamp]').count() === 1 && await card.locator('[data-work-stop]').isVisible() && /You can leave/.test(now) && !/reading your answers now/.test(now), now)
        check(at + 'and no main button beside it', !await page.locator('.journey [data-quiz] .primary >> visible=true').count(), now)
        await s.shot(at.slice(0, -2) + '-questions-wait')
        s.j.plan(NEW, steps); s.did('voyage_plan', { voyage: NEW, steps }, { voyage: NEW, revision: 1, steps }); await s.mate('idle'); await s.show(); await page.waitForTimeout(300)
        check(at + 'and the plan opens in its tab when it comes', await lit(page) === 'plan' && await page.locator('.journey [data-approve-yes]').isVisible(), [await lit(page), await here()])
        await s.shot(at.slice(0, -2) + '-plan-came')
      })
      await scene('what a step waits for', async ({ s, page, fresh, create, side, here }) => {
        await fresh('Build something really cool. Now.'); await s.mate('working'); await create()
        s.j.plan(NEW, steps.map((x, n) => n === 2 ? { ...x, needs: ['s1', 's2'] } : x)); await s.mate('idle'); await s.show(); await side('page')
        check(at + 'a step says what it waits for', /After steps 1 and 2/.test(await here()), await here())
        await s.shot(at.slice(0, -2) + '-step-waits')
        s.j.plan(NEW, steps, { over: true }); await s.show(); const foot = page.locator('.journey [data-approve]')
        check(at + 'a plan where only that changed can’t be approved unseen', await page.locator('.journey [data-approve-yes]').count() === 0 && /This plan changed/.test(await text(foot)), await text(foot))
        await foot.locator('[data-approve-see]').click(); await page.waitForTimeout(200)
        check(at + 'and what changed is named', /No longer waits for “Draw three versions”/.test(await text(foot)) && !/The order of the steps/.test(await text(foot)), await text(foot))
        await s.shot(at.slice(0, -2) + '-step-freed')
      })
    }
  } finally { await browser.close() }
  const failed = results.filter(ok => !ok).length
  console.log(`${results.length - failed} passed, ${failed} failed`)
  process.exit(failed ? 1 : 0)
})()
