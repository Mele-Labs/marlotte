// Development only. What First mate makes and asks, as cards in the conversation, pressed and typed in headless
// Chromium against a staged renderer. The Voyages, the quiz and the answers are the real desktop/quiz.cjs and
// sitting.cjs over a stand-in CLI, behind the real preload. First mate's lines are written here.
//
//   node workspace/tools/cards-press.cjs <staged src> [folder for pictures]     CARDS_ONLY=<pattern> runs some of it
//
// Stage as quiz-press.cjs says. Prints one line per check and exits 1 if any fails.
const fs = require('node:fs'), path = require('node:path'), os = require('node:os')
const home = os.homedir()
const pw = require(process.env.PW_MODULE || home + '/.npm/_npx/9833c18b2d85bc59/node_modules/playwright')
const EXE = home + '/Library/Caches/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-mac-arm64/chrome-headless-shell'
const { quiz, journal, conversation, Moved } = require('../../desktop/tests/fixtures/quiz-journal.cjs')
const ORIGIN = 'https://development.test/', [src, shots] = process.argv.slice(2)
if (!src || !fs.existsSync(path.join(src, 'page.js'))) { console.error('usage: cards-press.cjs <staged src> [folder]'); process.exit(64) }
if (shots) fs.mkdirSync(shots, { recursive: true })
const results = [], check = (name, ok, seen) => { results.push(!!ok); console.log((ok ? 'PASS ' : 'FAIL ') + name + (ok ? '' : ' | ' + JSON.stringify(seen))) }
const at = '2026-12-23T15:00:00Z', HERE = 'reminders', NEW = 'build-something-really-cool', COOL = 'Build something really cool'

async function start(browser, { width = 1440, theme = 'fieldnotes', kept = {} } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cards-press-')), j = journal(dir)
  let page, lost = false, rev = 1, n = 0
  const told = () => void page?.evaluate(() => { window.__changed?.(); window.__own?.() }).catch(() => {})
  const here = { slug: HERE, title: 'Remind students before class', recorded: at }, there = { slug: NEW, title: COOL, goal: 'Nobody forgets a class.', recorded: at }
  let listed = [here, there]
  const app = j.start(here, () => { rev++; told() }, [there]), { host } = app
  const t = conversation(host), lines = t.thread
  const context = await browser.newContext({ viewport: { width, height: width < 500 ? 844 : 900 }, colorScheme: theme === 'midnight' ? 'dark' : 'light' })
  await context.route('**/*', r => {
    const name = r.request().url().slice(ORIGIN.length) || 'index.html'
    const type = { 'index.html': 'text/html', 'page.js': 'text/javascript', 'theme.css': 'text/css' }[name]
    if (!type) return r.abort()
    r.fulfill({ status: 200, contentType: type + '; charset=utf-8', body: fs.readFileSync(path.join(src, name)) })
  })
  let slow = 0, refused = false
  const calls = []
  await context.exposeFunction('__host', async (channel, r) => {
    if (channel !== 'operator-read') calls.push([channel, r])
    if (channel === 'operator-read') return { journal: { ...app.view(), read: at, omitted: 0, partial: false, ...(lost ? { lost: 'unreachable' } : {}), voyages: listed.map(v => { const { has, waiting, ...quiz } = v === here ? {} : host.brief(v.slug) ?? {}; return { status: 'open', started: false, ...v, ...(waiting === undefined ? {} : { waiting: 1, quiz }) } }) } }
    if (channel === 'journal-choose') return true
    if (channel === 'voyage-drafts-read') return { fields: { ...kept } }
    if (channel === 'voyage-drafts-keep') { kept = r.fields; return true }
    if (channel !== 'quiz-act') return null
    // As journal.cjs takes it.
    if (!host.answers(r.voyage)) return false
    if (r.action === 'tell') return host.send(r.voyage)
    if (r.action === 'ask') return host.startQuiz(r.voyage)
    if (r.action === 'plan') return host.startPlan(r.voyage)
    if (refused) { await new Promise(go => setTimeout(go, slow)); return false }
    try { host.act(r, r.voyage); await app.idle(); rev++; if (slow) await new Promise(go => setTimeout(go, slow)); return true } catch (error) { return error instanceof Moved ? 'changed' : false }
  })
  await context.exposeFunction('__page', () => (lines.forEach(x => { x.id ??= 'i' + ++n }), { rev, name: 'first-mate', title: 'First mate', state: t.working ? 'working' : 'idle', since: at, stopping: false, sample: false, project: '/example/harbor', name_of_project: 'harbor', folder: '/example/harbor',
    copy: true, session: true, mode: 'default', modes: ['default'], model: 'default', models: [{ value: 'default', name: 'Example' }], commands: [], order: lines.map(x => x.id),
    items: lines.map(i => { const card = host.card(i), answers = host.given(i); return { ...i, rev, ...(answers ? { answers } : {}), ...(card ? { card: { ...card, ...(lost ? { lost: true } : {}) } } : {}) } }) }))
  await context.addInitScript(({ preload }) => {
    const on = {}, sub = () => () => () => {}, blank = { text: '', start: 0, end: 0 }
    const profile = { schema: 1, revision: 0, application: {}, device: {} }, draft = { schema: 1, revision: 0, place: 'home', home: blank, conversations: blank }
    window.development = { read: async () => ({ profile }), commit: async () => ({ profile }), subscribe: sub(), draft: async () => ({ profile: draft }), displayed: async () => {}, save: async () => ({ profile: draft }),
      follow: sub(), menu: sub(), history: async () => ({ history: '', ship: { id: 'ship', name: 'Studio Bookings', destinations: ['home', 'conversations'], history: '' } }),
      readTurn: async () => undefined, submit: async () => false, interrupt: async () => {}, observe: sub(), ready: () => {} }
    new Function('require', 'process', preload)(() => ({
      contextBridge: { exposeInMainWorld: (name, value) => { if (name === 'offlineVoyage') window.offlineVoyage = value } },
      ipcRenderer: { invoke: (channel, ...args) => window.__host(channel, ...args), send() {}, on: (name, fn) => { (on[name] ??= []).push(fn) }, removeListener() {} },
    }), { argv: ['--operator-view', '--journal-view', '--journal-only'] })
    const crew = { state: 'ready', login: 'shared', roles: [{ name: 'first-mate', title: 'First mate', since: '', status: 'idle', busy: false, running: true, holding: '', thread: [], own: true }] }
    let own
    window.offlineVoyage.crew = { read: async () => crew, act: async () => ({ ok: true }), hold: async () => false, release() {}, quit: async () => {}, cancelCheck: async () => {}, changed: () => () => {},
      own: { page: () => window.__page(), files: async () => [], act: async (...r) => { (window.__acts ??= []).push(r); return { ok: true } }, changed: fn => { own = fn; return () => {} }, draft: { read: async () => ({ text: '', pictures: [] }), keep: async () => true, picture: async () => false } } }
    window.__changed = () => on['voyage-changed']?.forEach(f => f())
    window.__own = () => own?.()
  }, { preload: fs.readFileSync(path.join(src, 'preload.cjs'), 'utf8') })
  page = await context.newPage()
  require('./patient.cjs')(page)
  page.setDefaultTimeout(5000)
  const errors = []
  page.on('pageerror', e => errors.push(String(e)))
  await page.goto(ORIGIN + 'index.html')
  await page.evaluate(t => { document.documentElement.dataset.theme = t }, theme)
  const add = x => { const i = { id: 'i' + ++n, at: new Date().toISOString(), ...x }; lines.push(i); rev++; return i }
  return { kept: () => kept, slow: ms => { slow = ms }, refuse: on => { refused = on }, page, app, j, t, errors, calls, lines, add, here, there,
    did: (name, input, output, more) => add({ kind: 'tool', use: 'u' + (n + 1), name: name.startsWith('=') ? name.slice(1) : 'mcp__marlotte__' + name, input, output: typeof output === 'string' ? output : JSON.stringify(output), ...more }),
    show: async () => { await app.idle(); rev++; told(); await page.waitForTimeout(250) },
    away: async on => { lost = on; j.mode(on ? 'down' : ''); rev++; told(); await page.waitForTimeout(250) },
    list: async all => { listed = all; await app.list(all); rev++; told(); await page.waitForTimeout(250) },
    go: place => page.evaluate(p => document.querySelector(`[data-place=${p}], [data-link=${p}]`).click(), place),
    talk: async () => { await page.evaluate(() => document.querySelector('[data-place=conversations], [data-link=conversations]').click()); const o = page.locator('[data-own-open=first-mate] >> visible=true'); if (await o.count()) await o.click(); await page.waitForSelector('[data-own-thread] >> visible=true') },
    shot: name => shots && page.mouse.move(0, 0).then(() => page.waitForTimeout(200)).then(() => page.screenshot({ path: path.join(shots, name + '.png') })),
    close: async () => { await context.close(); await app.idle(); fs.rmSync(dir, { recursive: true, force: true }) } }
}
// The Voyage's own tabs.
const tab = (page, name) => page.locator(`[data-voyage-views] [data-view=${name}] >> visible=true`).click()
const text = l => l.evaluate(x => x.innerText.replace(/\s+/g, ' ').trim())
const title = (page, words) => page.waitForFunction(w => [...document.querySelectorAll('[data-own-quiz] [id$=quiz-title]')].at(-1)?.textContent === w, words)
const fits = page => page.evaluate(() => document.scrollingElement.scrollWidth <= innerWidth && [...document.querySelectorAll('[data-own-thread] *')].filter(x => !x.closest('svg, [data-life], .sr-only') && x.checkVisibility()).every(x => x.getBoundingClientRect().right <= innerWidth + 1))
// Marlotte's own fields and JSON never reach the conversation.
const raw = page => page.evaluate(() => /\{"|"\}|mcp__|voyage_|quiz_|ToolSearch/.exec(document.querySelector('[data-own-thread]').innerText)?.[0])
const steps = [{ title: 'Draw three versions', outcome: 'You can compare three drawings side by side.', role: 'design' }, { title: 'Build the one you pick', outcome: 'You can open it and press everything in it.', role: 'engineer' }, { title: 'Try it with two students', outcome: 'You can read what they said.' }]

;(async () => {
  const only = process.env.CARDS_ONLY && new RegExp(process.env.CARDS_ONLY)
  const browser = await pw.chromium.launch({ executablePath: EXE, headless: true, args: ['--disable-background-networking'] })
  const part = async (name, fn) => { if (only && !only.test(name)) return; try { await fn() } catch (error) { check(name + ': could not go on', false, error.message.split('\n').slice(0, 3)) } }
  try {
    for (const width of [1440, 390]) for (const theme of ['fieldnotes', 'midnight']) await part(`${width} ${theme}`, async () => {
      const name = `${width} ${theme}`, file = `${width}-${theme}`, s = await start(browser, { width, theme }), { page } = s
      try {
        s.add({ kind: 'you', text: 'I want to build something really cool.' })
        s.did('=ToolSearch', { query: 'select:mcp__marlotte__voyages' }, 'found')
        s.did('voyages', {}, { missions: {}, voyages_without_a_mission: [] })
        s.did('=Bash', { command: 'git log -3', description: 'Read the three latest decision commits' }, 'abc')
        s.did('voyage_create', { title: COOL, brief: 'Something nobody has seen.' }, { voyage: NEW, title: COOL })
        await s.talk(); await s.show()
        const thread = page.locator('[data-own-thread]'), card = page.locator('[data-own-card] [data-ship-focus]')
        check(`${name}: the Voyage is Home’s card, with its scene and name`, await card.count() === 1 && /Build something really cool/.test(await text(card)) && await card.locator('svg').count() > 0, await text(thread))
        check(`${name}: housekeeping isn’t shown, and a command is its description`, !/ToolSearch|Tool search|\bRan\b/.test(await text(thread)) && /Read the three latest decision commits/.test(await text(thread)), await text(thread))
        check(`${name}: a line of Marlotte’s own has nothing to open`, await page.locator('[data-own-item=tool] details').count() === 1, await page.locator('[data-own-item=tool] details').count())
        // Asked on a Voyage that isn't the one on screen.
        s.j.ask(NEW)
        s.did('quiz_ask', { voyage: NEW, questions: quiz }, { voyage: NEW, asked: quiz.map(q => q.question) })
        s.add({ kind: 'role', text: 'I have three questions before I plan it.' })
        await s.show()
        await title(page, quiz[0].question)
        const box = page.locator('[data-own-quiz]')
        check(`${name}: the first question is there to answer, with what First mate recommends and why`, /Who should get a reminder\?[\s\S]*Everyone with a class Recommended[\s\S]*Why First mate recommends this/.test(await text(box)), await text(box))
        check(`${name}: nothing of it is raw`, !await raw(page), await raw(page))
        check(`${name}: nothing runs past the edge`, await fits(page))
        await s.shot(file + '-1-asked')
        // By the keyboard alone.
        await box.locator('input').first().focus()
        await page.keyboard.press('Space')
        await s.shot(file + '-2-chosen')
        await page.keyboard.press('Meta+Enter')
        await title(page, quiz[1].question)
        const given = () => s.j.entries().filter(x => x.body.status === 'resolved')
        check(`${name}: ⌘↵ records the choice on that Voyage, as the Voyage’s own page does`, given().length === 1 && given()[0].voyage === NEW && given()[0].caller === 'person:owner' && given()[0].body.resolution === 'Everyone with a class', given())
        check(`${name}: and the keyboard is on the next question`, await page.evaluate(() => /quiz-title$/.test(document.activeElement.id)), await page.evaluate(() => document.activeElement.outerHTML.slice(0, 100)))
        check(`${name}: what was answered folds to a line with Change`, /Who should get a reminder\? Everyone with a class Change/.test(await text(box)), await text(box))
        // A pointer, with words.
        await box.locator('[data-quiz-choice]').nth(1).click()
        await box.locator('textarea').fill('Once a day at most')
        // First mate says more meanwhile. Nothing half written goes.
        s.add({ kind: 'role', text: 'Take your time.' }); await s.show()
        check(`${name}: what is half written stays while First mate writes`, await box.locator('textarea').inputValue() === 'Once a day at most' && await box.locator('input').nth(1).isChecked())
        check(`${name}: and so does the keyboard`, await page.evaluate(() => !!document.activeElement?.closest('[data-own-quiz]') && document.activeElement.tagName === 'TEXTAREA'))
        await box.locator('[data-quiz-answer]').click()
        await title(page, quiz[2].question)
        await box.locator('[data-quiz-skip]').click()
        await title(page, 'Your answers')
        await s.show()
        check(`${name}: answered, it shows what was chosen`, /Everyone with a class[\s\S]*Once a day at most[\s\S]*Skipped/.test(await text(box)), await text(box))
        check(`${name}: a choice and the words beside it are on their own lines`, await box.locator('[data-quiz-said]').evaluateAll(a => a.some(x => /\nOnce a day at most/.test(x.innerText))))
        await s.shot(file + '-3-answered')
        // A script's press is no press.
        const before = given().length
        await box.locator('[data-quiz-go="0"]').click(); await title(page, quiz[0].question)
        await page.evaluate(() => { const b = document.querySelector('[data-own-quiz]'); b.querySelectorAll('input')[1].click(); b.querySelector('[data-quiz-answer]').click() })
        await page.waitForTimeout(300)
        check(`${name}: only a press of theirs records anything`, given().length === before, given())
        await box.locator('[data-quiz-cancel]').click()
        check(`${name}: Cancel goes back to what stands`, /Your answers/.test(await text(box)), await text(box))

        // The plan, with its Page, on the same Voyage.
        s.did('page_make', { title: 'How we make it', paragraphs: ['One.'] }, { page: 'pg_1', revision: 1, title: 'How we make it' })
        s.j.plan(NEW, steps)
        s.j.put(s.j.entries().map(x => x.kind === 'plan' ? { ...x, refs: [{ kind: 'url', id: 'marlotte:page/pg_1' }] } : x))
        s.did('voyage_plan', { voyage: NEW, steps, page: 'pg_1' }, { voyage: NEW, revision: 1, steps: [], page: 'pg_1' })
        await s.show()
        const plan = page.locator('[data-own-plan]')
        check(`${name}: the plan has its steps, who does each and what it comes to`, /Draw three versions[\s\S]*Design[\s\S]*You can compare[\s\S]*Build the one you pick[\s\S]*Engineer/.test(await text(plan)), await text(plan))
        check(`${name}: its Page opens from it, and has a card of its own`, await plan.locator('[data-in-app="marlotte:page/pg_1"]').count() === 1 && await page.locator('[data-own-page]').count() === 1, await text(thread))
        await plan.scrollIntoViewIfNeeded()
        await s.shot(file + '-4-plan')
        check(`${name}: nothing of the plan is raw or past the edge`, !await raw(page) && await fits(page), await raw(page))
        await plan.locator('[data-approve-change]').click()
        await plan.locator('textarea').fill('Two students isn’t enough.')
        await s.shot(file + '-5-change')
        await plan.locator('[data-approve-cancel]').click()
        await plan.locator('[data-approve-yes]').click()
        await page.waitForSelector('[data-own-fold]'); await s.show()
        const ok = given().at(-1)
        check(`${name}: Approve is recorded on that Voyage, about that plan`, ok.body.resolution === 'Approve' && ok.voyage === NEW && ok.refs?.length === 1, ok)
        check(`${name}: approved, it folds to a line`, /Approved/.test(await text(plan)) && !await plan.locator('ol').isVisible(), await text(plan))
        await plan.locator('summary').click()
        await s.show()
        check(`${name}: which opens to the steps, and stays open while the conversation moves`, await plan.locator('ol').isVisible())
        await s.shot(file + '-6-approved')
        // Each thing has one card.
        s.did('voyage_brief', { voyage: NEW, brief: 'More.' }, { voyage: NEW, title: COOL }); await s.show()
        check(`${name}: a Voyage changed later has its card there, and a line where it started`, await card.count() === 1 && /Started the Voyage Build something really cool/.test(await text(thread)), await text(thread))
        // When First mate finishes, its lantern shows the tick here, for whoever is looking at the conversation.
        const lantern = page.locator('[data-own-head] [data-lamp] >> visible=true'), drawnBig = x => x.evaluate(x => { const r = x.getBoundingClientRect(); return r.width >= 12 && r.height >= 12 && !!document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)?.closest('[data-own-head]') })
        s.t.working = true; await s.show()
        check(`${name}: while First mate works, the lantern beside the name can be seen, once`, await lantern.count() === 1 && await drawnBig(lantern), await lantern.count())
        s.add({ kind: 'role', text: 'That is the plan as it stands.' }); s.t.working = false; await s.show()
        const tick = lantern.locator('[data-finished]')
        check(`${name}: and its finished tick, when it is done`, await tick.count() === 1 && await drawnBig(tick), await lantern.evaluateAll(all => all.map(x => x.outerHTML.slice(0, 200))))
        await s.shot(file + '-8-finished')
        await tick.waitFor({ state: 'detached' })
        // Under First mate's name, lines fade and aren't cut.
        await page.evaluate(() => { let x = document.querySelector('[data-own-thread]'); while (x && !(x.scrollHeight > x.clientHeight + 40 && /auto|scroll/.test(getComputedStyle(x).overflowY))) x = x.parentElement; (x ?? document.scrollingElement).scrollTop = 220 })
        check(`${name}: lines fade under First mate’s name`, await page.locator('[data-own-head] >> visible=true').first().evaluate(x => { const a = getComputedStyle(x, '::after'); return /gradient/.test(a.backgroundImage) && parseFloat(a.height) >= 12 }))
        await s.shot(file + '-7-scrolled')
        await card.scrollIntoViewIfNeeded()
        await card.locator('button').click(); await page.waitForTimeout(200)
        check(`${name}: one press opens the Voyage`, s.calls.some(([c, x]) => c === 'journal-choose' && x === NEW), s.calls.map(c => c[0]))
        check(`${name}: no errors`, !s.errors.length, s.errors)
      } finally { await s.close() }
    })

    await part('two places', async () => {
      const s = await start(browser), { page } = s, box = page.locator('[data-own-quiz]')
      try {
        s.j.ask(HERE)
        s.did('quiz_ask', { voyage: HERE, questions: quiz }, { voyage: HERE, asked: [] })
        await s.talk(); await s.show()
        await box.locator('[data-quiz-choice]').first().click()
        await box.locator('[data-quiz-answer]').click()
        await title(page, quiz[1].question)
        await box.locator('textarea').fill('By post')
        await s.go('home')
        await page.locator('[data-home-needs] [data-quiz-open], [data-home-needs] button').first().click()
        await page.waitForSelector('#quiz-title')
        const there = page.locator('[data-quiz]:not([data-own-quiz] *)')
        check('two places: the Voyage’s own quiz goes on from what was answered in the conversation', await page.locator('#quiz-title').textContent() === quiz[1].question, await page.locator('#quiz-title').textContent())
        check('two places: with the words typed there', await there.locator('textarea').inputValue() === 'By post', await there.locator('textarea').inputValue())
        await there.locator('textarea').fill('By carrier pigeon')
        await there.locator('[data-quiz-answer]').click()
        await page.waitForFunction(w => document.querySelector('#quiz-title').textContent === w, quiz[2].question)
        await s.talk(); await s.show()
        check('two places: and what is answered on the Voyage is answered in the conversation', await box.locator('[id$=quiz-title]').textContent() === quiz[2].question && /By carrier pigeon/.test(await text(box)), await text(box))
        check('two places: no id is there twice', await page.evaluate(() => { const ids = [...document.querySelectorAll('[id]')].map(x => x.id); return !ids.some((x, i) => ids.indexOf(x) !== i) }))
      } finally { await s.close() }
    })

    // A question, why it matters, a choice and what it means are four things, wherever they are.
    for (const [width, theme] of [[1440, 'midnight'], [390, 'fieldnotes']]) await part(`apart ${width}`, async () => {
      const s = await start(browser, { width, theme }), { page } = s
      try {
        s.j.ask(HERE); s.j.ask(NEW)
        // One with nothing to choose between is an ordinary question.
        const [first] = s.j.entries()
        s.j.put([...s.j.entries(), { ...first, id: 've_free', seq: 91, key: 'free', body: { question: 'What would make it feel cool to you?\nIt tells the crew what to spend effort on.', status: 'requested', waiting_on: 'owner' } }])
        const parts = [...quiz.flatMap(q => [[q.question, q.why], ...q.choices.map(c => [c.choice, c.about]), [q.recommended, q.reason]]), ['What would make it feel cool to you?', 'It tells the crew what to spend effort on.']].filter(([, b]) => b)
        const together = () => page.evaluate(parts => { const all = [...document.querySelectorAll('body *')].filter(x => x.checkVisibility() && [...x.childNodes].some(n => n.nodeType === 3 && n.data.trim())).map(x => [...x.childNodes].filter(n => n.nodeType === 3).map(n => n.data).join(' ').replace(/\s+/g, ' '))
          return all.filter(t => parts.some(([a, b]) => t.includes(a) && t.includes(b))) }, parts)
        const seen = async (where, shot) => { await s.show(); check(`apart ${width}: ${where}`, !(await together()).length, await together()); await s.shot(`apart-${width}-${shot}`) }
        await seen('Home', 'home')
        await page.locator('[data-home-work] [data-home-continue], [data-home-work] [data-slug=reminders], [data-place=voyage]').first().click()
        await page.waitForSelector('[data-journal] #journal-title')
        await seen('the Voyage', 'voyage')
        check(`apart ${width}: with no plan, it says First mate has questions first, one press away`, /First mate has questions for you before it plans\. Answer 3 questions/.test(await text(page.locator('[data-now]'))), await text(page.locator('[data-now]')))
        await tab(page, 'questions')
        await seen('its Questions', 'questions')
        await page.locator('#voyage-waiting').click(); await page.locator('[data-module-menu] button', { hasText: 'Go through them' }).click()
        for (const n of [1, 2]) { await seen(`the Sitting, ${n} of 2`, 'sitting-' + n); if (n < 2) await page.locator('[data-sit=later]').click() }
        await page.locator('[data-sit=close]').click()
        await tab(page, 'overview')
        await page.locator('[data-now] [data-open-quiz]').click()
        await page.waitForSelector('#quiz-title')
        await seen('the quiz', 'quiz')
        check(`apart ${width}: no errors`, !s.errors.length, s.errors)
      } finally { await s.close() }
    })

    // A Voyage with no plan says what is happening about one, from what First mate is really doing.
    for (const width of [1440, 390]) await part(`no plan ${width}`, async () => {
      const s = await start(browser, { width }), { page } = s, plan = page.locator('[data-now]')
      try {
        await s.show()
        await page.locator('[data-home-work] [data-home-continue], [data-home-work] [data-slug=reminders], [data-place=voyage]').first().click()
        await page.waitForSelector('[data-now]')
        check(`no plan ${width}: it offers to plan with First mate`, /There’s no plan yet\. Plan it with First mate/.test(await text(plan)) && await plan.locator('[data-ask-plan]').count() === 1, await text(plan))
        await s.shot(`no-plan-${width}-1-none`)
        const said = s.add({ kind: 'you', text: 'Please propose a plan for this Voyage.', about: { kind: 'Voyage', id: HERE, name: 'Remind students before class' } })
        s.t.working = true; s.app.host.look?.(); await s.show()
        check(`no plan ${width}: at work on it, it says so and offers nothing twice`, /First mate is working on this Voyage now/.test(await text(plan)) && !await plan.locator('button').count(), await text(plan))
        const call = s.did('voyage_plan', { voyage: HERE, steps }, '', { running: true }); await s.show()
        check(`no plan ${width}: writing it, it says that`, /First mate is writing the plan now\./.test(await text(plan)), await text(plan))
        await s.shot(`no-plan-${width}-2-writing`)
        await s.away(true)
        check(`no plan ${width}: with the Engine away it claims nothing is going on`, !/now\./.test(await text(plan)), await text(plan))
        await s.away(false)
        // It stopped without one.
        call.running = false; call.error = true; s.t.working = false; await s.show()
        check(`no plan ${width}: stopped with none, it is offered again`, await plan.locator('[data-ask-plan]').count() === 1, await text(plan))
        s.j.plan(HERE, steps); await s.show()
        check(`no plan ${width}: with one, none of it is left`, /First mate wrote a plan\. It waits for you\. Read the plan/.test(await text(plan)) && !/no plan yet/.test(await text(plan)), await text(plan))
        await plan.locator('[data-voyage-tab=plan]').click(); check(`no plan ${width}: and it is one press away`, /Draw three versions/.test(await text(page.locator('[data-plan]'))))
        check(`no plan ${width}: no errors`, !s.errors.length && !!said, s.errors)
      } finally { await s.close() }
    })

    // From a goal to an approved plan with nobody scrolling: what is asked is in view when it arrives, and stays there.
    for (const width of [1440, 390]) for (const keys of [false, true]) await part(`goal to plan ${width}${keys ? ' keys' : ''}`, async () => {
      const name = `goal to plan ${width}${keys ? ' by keys' : ''}`, file = `goal-${width}${keys ? '-keys' : ''}`, s = await start(browser, { width, theme: keys ? 'midnight' : 'fieldnotes' }), { page } = s
      const thread = page.locator('[data-own-thread]'), box = page.locator('[data-own-quiz]'), plan = page.locator('[data-own-plan]'), below = page.locator('[data-own-below] button'), scroller = page.locator('[data-own-scroll]')
      const LONG = 'First mate says a good deal here, in two or three lines, so that what came before it has to give way to it in a narrow window. '.repeat(3)
      // Where it is, between First mate's name and the message box.
      const inView = at => at.evaluate(x => { const s = x.closest('[data-own-scroll]'), r = x.getBoundingClientRect(), top = s.querySelector('[data-own-head]').getBoundingClientRect().bottom, foot = s.getBoundingClientRect().bottom; return r.top >= top - 1 && r.bottom <= foot + 1 })
      const press = async at => { const b = await at.boundingBox(); await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2) }
      const top = () => scroller.evaluate(x => x.scrollTop)
      try {
        await s.talk()
        s.add({ kind: 'you', text: 'I want nobody to forget a class.' })
        for (let i = 0; i < 5; i++) s.add({ kind: 'role', text: LONG })
        s.did('voyage_create', { title: COOL, brief: 'x' }, { voyage: NEW, title: COOL }); await s.show()
        const wide = page.locator('[data-own-card] [data-ship-focus]'), card = await wide.boundingBox(), col = await thread.boundingBox()
        check(`${name}: the Voyage’s card is as wide as the conversation, with its goal`, card.width >= col.width - 2 && /Nobody forgets a class\./.test(await text(wide)), [card, col, await text(wide)])
        if (width > 1000) check(`${name}: and its name is on one line`, await wide.locator('h2').evaluate(x => x.getBoundingClientRect().height < 2 * parseFloat(getComputedStyle(x).lineHeight)))
        await s.shot(file + '-1-voyage')
        s.j.ask(NEW); s.did('quiz_ask', { voyage: NEW, questions: quiz }, { voyage: NEW, asked: [] }); await s.show()
        const heading = box.locator('[id$=quiz-title]')
        check(`${name}: the question is in view when it arrives`, await inView(heading), await top())
        s.add({ kind: 'role', text: LONG }); await s.show()
        check(`${name}: and nothing said after it pushes it away`, await inView(heading), await top())
        await s.shot(file + '-2-question')
        for (let i = 0; i < 3; i++) {
          if (keys) { await box.locator('input').first().focus(); await page.keyboard.press('Space'); await page.keyboard.press('Meta+Enter') }
          else { await press(box.locator('[data-quiz-choice]').first()); await box.locator('[data-quiz-answer]').click() }
          if (i < 2) { await title(page, quiz[i + 1].question); await page.waitForTimeout(100); check(`${name}: question ${i + 2} is in view`, await inView(heading), await top()) }
        }
        await title(page, 'That’s settled').catch(() => {})
        s.t.working = true; s.app.host.look(); await s.show()
        const you = page.locator('[data-own-item=you]').last()
        check(`${name}: what was answered is one line in the conversation`, /You answered 3 questions$/.test(await text(you)), await text(you))
        check(`${name}: each answer is there once`, (await text(thread)).split('Everyone with a class').length === 2, await text(thread))
        await s.shot(file + '-3-answered')
        s.j.plan(NEW, steps); s.did('voyage_plan', { voyage: NEW, steps }, { voyage: NEW, revision: 1 }); await s.show()
        const both = async () => await inView(plan.locator('strong').first()) && await inView(plan.locator('ol li').first())
        check(`${name}: the plan’s heading and first step are in view when it arrives`, await both(), await top())
        s.add({ kind: 'role', text: LONG }); s.add({ kind: 'role', text: LONG }); await s.show()
        check(`${name}: and stay there`, await both(), await top())
        check(`${name}: with nothing over it`, !await below.isVisible())
        await s.shot(file + '-4-plan')
        check(`${name}: the quiz folds to a line, with the way to the plan`, /^3 answers Read the plan$/.test(await text(box)), await text(box))
        await box.locator('summary').click(); check(`${name}: which opens to the answers, with Change`, await box.locator('[data-quiz-go]').count() === 3 && await box.locator('ul').isVisible(), await text(box))
        await box.locator('[data-to-plan]').click()
        check(`${name}: Read the plan goes to the plan here`, await both() && !s.calls.some(([c]) => c === 'journal-choose'), s.calls.map(c => c[0]))
        await plan.locator('[data-approve-yes]').focus(); await page.keyboard.press('Enter'); await page.waitForSelector('[data-own-plan] [data-own-fold]'); await s.show()
        check(`${name}: approved, no green button is left`, !await thread.locator('button.primary').count() && !await box.locator('[data-to-plan]').count(), await text(thread))
        await s.list([s.here, { ...s.there, started: true }]); await s.show()
        check(`${name}: under way, the card says Running`, /Running/.test(await text(wide)), await text(wide))
        check(`${name}: nothing runs past the edge`, await fits(page))
        await s.shot(file + '-5-approved')
        check(`${name}: no errors`, !s.errors.length, s.errors)
      } finally { await s.close() }
    })

    // What arrives while they read further up, or write, waits below and says so.
    for (const width of [1440, 390]) await part(`below ${width}`, async () => {
      const s = await start(browser, { width }), { page } = s, box = page.locator('[data-own-quiz]'), plan = page.locator('[data-own-plan]'), below = page.locator('[data-own-below] button'), scroller = page.locator('[data-own-scroll]')
      const top = () => scroller.evaluate(x => x.scrollTop)
      try {
        for (let i = 0; i < 14; i++) s.add({ kind: 'role', text: 'A line of some length that First mate wrote. '.repeat(6) })
        await s.talk(); await s.show()
        const b = await scroller.boundingBox(); await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await page.mouse.wheel(0, -600); await page.waitForTimeout(200)
        const was = await top()
        s.j.ask(HERE); s.did('quiz_ask', { voyage: HERE, questions: quiz }, { voyage: HERE, asked: [] }); await s.show()
        check(`below ${width}: reading further up, nothing moves, and it says there are questions`, Math.abs(await top() - was) < 2 && /First mate has questions/.test(await text(below)), [was, await top()])
        check(`below ${width}: nor does that cover any of it`, await below.evaluate(x => x.getBoundingClientRect().top >= document.querySelector('[data-own-scroll]').getBoundingClientRect().bottom))
        await s.shot(`below-${width}-1`)
        await below.click()
        check(`below ${width}: pressed, the question is there with the keyboard on it`, await page.evaluate(() => /quiz-title$/.test(document.activeElement.id)) && !await below.isVisible(), await page.evaluate(() => document.activeElement.outerHTML.slice(0, 120)))
        await box.locator('textarea').fill('Half a thought'); await box.locator('textarea').focus()
        const at = await top()
        s.j.plan(NEW, steps); s.did('voyage_plan', { voyage: NEW, steps }, { voyage: NEW, revision: 1 }); await s.show()
        check(`below ${width}: writing an answer, a plan that arrives doesn’t move it, and is said to be there`, Math.abs(await top() - at) < 2 && /Your plan is ready/.test(await text(below)) && await page.evaluate(() => document.activeElement.tagName) === 'TEXTAREA', [at, await top()])
        await s.shot(`below-${width}-2`)
        await below.click()
        check(`below ${width}: pressed, the plan is there`, await plan.locator('strong').first().evaluate(x => { const r = x.getBoundingClientRect(); return r.top > 0 && r.bottom < x.closest('[data-own-scroll]').getBoundingClientRect().bottom }))
        check(`below ${width}: no errors`, !s.errors.length, s.errors)
      } finally { await s.close() }
    })

    // Up is up, however they go there and however fast First mate writes: with no wheel or key, as assistive technology
    // does it, or by the scroll bar.
    for (const every of [100, 250]) for (const how of ['set', 'bar']) await part(`scroll up ${how} ${every}`, async () => {
      const bars = how === 'bar' && await pw.chromium.launch({ executablePath: EXE, headless: true, args: ['--disable-background-networking'], ignoreDefaultArgs: ['--hide-scrollbars'] })
      const s = await start(bars || browser), { page } = s, name = `scroll up, ${how}, text every ${every} ms`, scroller = page.locator('[data-own-scroll]')
      const at = () => scroller.evaluate(x => ({ top: x.scrollTop, end: x.scrollHeight - x.clientHeight })), LINE = 'A line of some length that First mate wrote. '
      let timer
      try {
        for (let i = 0; i < 14; i++) s.add({ kind: 'role', text: LINE.repeat(6) })
        const last = s.add({ kind: 'role', text: LINE, writing: true }); s.t.working = true
        await s.talk(); await s.show()
        timer = setInterval(() => { last.text += LINE; void page.evaluate(() => window.__own()).catch(() => {}) }, every)
        await page.waitForTimeout(1200)
        const before = await at(); check(`${name}: it follows what is written`, before.top > 0 && before.end - before.top < 60, before)
        if (how === 'set') await scroller.evaluate(x => { x.scrollTop -= 300 })
        else {
          // The thumb is at the foot of the bar. It is always there to press, as a Mac can be set to show it.
          await page.evaluate(() => { for (const rule of ['::-webkit-scrollbar { width: 14px }', '::-webkit-scrollbar-thumb { background: gray }']) document.styleSheets[0].insertRule('[data-own-scroll]' + rule) }); await page.waitForTimeout(300)
          const b = await scroller.evaluate(x => { const r = x.getBoundingClientRect(); return { x: r.right - (x.offsetWidth - x.clientWidth) / 2, y: r.bottom, wide: x.offsetWidth - x.clientWidth } })
          check(`${name}: there is a bar to drag`, b.wide > 4, b)
          await page.mouse.move(b.x, b.y - 30); await page.mouse.down(); for (let y = 40; y <= 100; y += 10) { await page.mouse.move(b.x, b.y - y); await page.waitForTimeout(80) }
          await page.mouse.up(); await page.waitForTimeout(300)
        }
        const from = await at(); await page.waitForTimeout(1200); const to = await at()
        check(`${name}: it stays where they went, while more is written`, from.top < before.top - 50 && Math.abs(to.top - from.top) < 2 && to.end > from.end, [before, from, to])
        await scroller.evaluate(x => { x.scrollTop = x.scrollHeight }); await page.waitForTimeout(1000)
        const back = await at(); check(`${name}: back at the end, it follows again`, back.end > to.end && back.end - back.top < 60, [to, back])
        // What gets shorter leaves the page at its end, and that is not them.
        clearInterval(timer); last.text = LINE; await page.evaluate(() => window.__own()); await page.waitForTimeout(300)
        last.text = LINE.repeat(40); await page.evaluate(() => window.__own()); await page.waitForTimeout(300)
        const grown = await at(); check(`${name}: text that got shorter doesn’t stop that`, grown.end - grown.top < 2, grown)
        // Nor does having been elsewhere while more was written.
        await s.go('home'); await page.waitForTimeout(200); last.text = LINE.repeat(60); await page.evaluate(() => window.__own()); await s.talk(); await page.waitForTimeout(300)
        const returned = await at(); check(`${name}: nor does being elsewhere`, returned.end - returned.top < 2, returned)
        check(`${name}: no errors`, !s.errors.length, s.errors)
      } finally { clearInterval(timer); await s.close(); if (bars) await bars.close() }
    })
    // What they type before they see the next question goes in its box, and answers nothing.
    for (const width of [1440, 390]) await part(`type on ${width}`, async () => {
      const s = await start(browser, { width }), { page } = s, name = `type on ${width}`, box = page.locator('[data-own-quiz]'), given = () => s.j.entries().filter(x => x.body.status === 'resolved').length
      try {
        await s.talk(); s.j.ask(NEW); s.did('quiz_ask', { voyage: NEW, questions: quiz }, { voyage: NEW, asked: [] }); await s.show()
        await box.locator('input').first().check(); await page.keyboard.press('Meta+Enter'); await title(page, quiz[1].question)
        await page.waitForFunction(() => /quiz-title$/.test(document.activeElement.id))
        await page.keyboard.press('Space'); await page.keyboard.press('Enter')
        check(`${name}: Space and Return on the question do nothing`, await page.evaluate(() => /quiz-title$/.test(document.activeElement.id)) && given() === 1 && await box.locator('textarea').inputValue() === '', given())
        const SAID = 'Only on days with a class, please, 1 a day'
        await page.keyboard.type(SAID)
        check(`${name}: every letter is in the next question’s box, with the keyboard`, await box.locator('textarea').inputValue() === SAID && await page.evaluate(() => document.activeElement.tagName) === 'TEXTAREA', await box.locator('textarea').inputValue())
        check(`${name}: nothing is chosen or sent by it`, given() === 1 && !await box.locator('input:checked').count(), given())
        await s.shot(`type-on-${width}`)
        // With no wait at all, while the answer is still being saved: some of it is left under the question it was typed on.
        s.slow(400); await page.keyboard.press('Meta+Enter')
        const MORE = 'And tell the front desk about it as well'; await page.keyboard.type(MORE, { delay: 25 }); await title(page, quiz[2].question); await page.waitForTimeout(400)
        const next = await box.locator('textarea').inputValue(), all = await text(page.locator('[data-own-thread]'))
        const cut = Array.from(MORE, (_, i) => i).concat(MORE.length).find(i => next === MORE.slice(i) && (i === 0 || all.includes(MORE.slice(0, i).trim())))
        check(`${name}: typed straight on, no letter is lost`, cut !== undefined && given() === 2, [cut, next, all.slice(-500), Object.values(s.kept())])
        await s.shot(`type-on-${width}-saving`)
        // Not saved, it stays on its question, with what was typed.
        await box.locator('textarea').fill(''); await box.locator('input').first().focus(); await page.keyboard.press('Space'); s.refuse(true)
        await page.keyboard.press('Meta+Enter'); await page.keyboard.type('On second thoughts', { delay: 10 }); await page.waitForTimeout(700)
        check(`${name}: not saved, what was typed is in the box and it says so`, await box.locator('textarea').inputValue() === 'On second thoughts' && /Not saved/.test(await text(box)) && given() === 2, [await box.locator('textarea').inputValue(), await text(box)])
        // After the last one there is no question for it, so it waits in the message box, unsent.
        s.refuse(false); await box.locator('textarea').fill(''); await box.locator('input').first().focus()
        const LAST = 'Also, thank you for asking', message = page.locator('[data-own-box] textarea')
        await page.keyboard.press('Meta+Enter'); await page.keyboard.type(LAST, { delay: 25 }); await page.waitForTimeout(600)
        check(`${name}: typed after the last question, it is in the message box, and not sent`, await message.inputValue() === LAST && given() === 3 && !s.lines.some(x => x.text?.includes(LAST)), [await message.inputValue(), given(), await page.evaluate(() => document.activeElement.outerHTML.slice(0, 200))])
        await page.keyboard.type(' again'); check(`${name}: and they can write on there`, await message.inputValue() === LAST + ' again', await message.inputValue())
        await s.shot(`type-on-${width}-last`)
        check(`${name}: no errors`, !s.errors.length, s.errors)
      } finally { await s.close() }
    })
    // Words under Ask for changes that never went, when another plan comes.
    for (const [width, theme] of [[1440, 'fieldnotes'], [390, 'midnight']]) await part(`not sent ${width}`, async () => {
      const s = await start(browser, { width, theme }), { page } = s, name = `not sent ${width}`, ask = page.locator('[data-own-plan] [data-approve]').last(), WORDS = 'Do the students first'
      try {
        await s.talk(); s.j.plan(HERE, steps); s.did('voyage_plan', { voyage: HERE, steps }, { voyage: HERE, revision: 1 }); await s.show()
        await ask.locator('[data-approve-change]').click(); await ask.locator('textarea').fill(WORDS); await page.waitForTimeout(100)
        check(`${name}: while they are in the box, they are said once`, !(await text(ask)).includes('Not sent yet'), await text(ask))
        await ask.locator('[data-approve-cancel]').click()
        check(`${name}: shut away, they are there as not sent`, (await text(ask)).includes('Not sent yet: ' + WORDS), await text(ask))
        const again = [...steps, { title: 'Show it' }]
        s.j.plan(HERE, again, { over: true }); s.did('voyage_plan', { voyage: HERE, steps: again }, { voyage: HERE, revision: 2 }); await s.show()
        check(`${name}: so does the new plan, before anything is opened`, (await text(ask)).includes('Not sent yet: ' + WORDS), await text(ask))
        await s.shot(`not-sent-${width}-1`)
        if (await ask.locator('[data-approve-see]').count()) await ask.locator('[data-approve-see]').click()
        check(`${name}: what changed is one line, with no number`, await ask.locator('[data-approve-changes] li').evaluateAll(l => l.length === 1 && l.every(x => x.getBoundingClientRect().height < 2 * parseFloat(getComputedStyle(x).lineHeight) && getComputedStyle(x, '::before').content === 'none')), await text(ask))
        check(`${name}: and once what changed is open`, (await text(ask)).includes('Not sent yet: ' + WORDS), await text(ask))
        await s.shot(`not-sent-${width}-2`)
        await ask.locator('[data-approve-change]').click(); await ask.locator('[data-approve-send]').click(); await s.show()
        check(`${name}: sent, they aren’t said to be waiting`, !(await text(ask)).includes('Not sent yet') && s.j.entries().filter(x => x.body.resolution?.includes(WORDS)).length === 1, await text(ask))
        check(`${name}: no errors`, !s.errors.length, s.errors)
      } finally { await s.close() }
    })
    // One press asks for a plan. While one is written nothing else is offered.
    for (const width of [1440, 390]) await part(`ask for a plan ${width}`, async () => {
      const s = await start(browser, { width }), { page } = s, plan = page.locator('[data-now]')
      const open = async () => { await s.go('home'); await page.locator('[data-home-work] [data-home-continue], [data-home-work] [data-slug=reminders]').first().click(); await page.waitForSelector('[data-now]') }
      try {
        await s.show(); await open()
        await plan.locator('[data-ask-plan]').click(); s.t.working = true; await s.show(); await page.waitForSelector('[data-own-item=you] >> visible=true')
        check(`ask for a plan ${width}: one press sends it, once`, s.lines.filter(x => x.kind === 'you').length === 1 && /Please propose a plan/.test(await text(page.locator('[data-own-item=you]'))) && await page.locator('[data-own-box] textarea').inputValue() === '', s.lines)
        await open()
        check(`ask for a plan ${width}: while it is at it, no quiz and no second plan are offered`, !await page.locator('[data-quiz-ask], [data-ask-plan]').count(), await text(plan))
        await s.shot(`ask-plan-${width}`)
        check(`ask for a plan ${width}: no errors`, !s.errors.length, s.errors)
      } finally { await s.close() }
    })

    // Three tabs, whole words, in a narrow window.
    for (const theme of ['fieldnotes', 'midnight']) await part(`views 390 ${theme}`, async () => {
      const s = await start(browser, { width: 390, theme }), { page } = s
      try {
        s.j.ask(HERE)
        const [first] = s.j.entries()
        s.j.put([...s.j.entries(), { ...first, id: 've_free', seq: 91, key: 'free', body: { question: 'What would make it cool?', status: 'requested', waiting_on: 'owner' } }]); s.j.plan(HERE, steps); await s.show()
        await page.locator('[data-home-work] [data-home-continue], [data-home-work] [data-slug=reminders]').first().click()
        const views = page.locator('[data-voyage-views] button:not([hidden])'); await views.first().waitFor()
        const seen = await views.evaluateAll(a => a.map(b => [b.innerText.trim(), b.querySelector('span').getClientRects().length, b.scrollWidth <= b.clientWidth, b.getBoundingClientRect().right]))
        check(`views 390 ${theme}: all three are whole and in the window`, seen.length === 3 && seen.every(([, lines, fits, right]) => lines === 1 && fits && right <= 390), seen)
        await s.shot(`views-390-${theme}`)
      } finally { await s.close() }
    })

    // With no card for the Voyage, as when First mate plans one that is there already, a first plan is new and not changed.
    for (const n of [0, 1, 3]) await part(`first plan ${n}`, async () => {
      const s = await start(browser), { page } = s, box = page.locator('[data-own-quiz]'), ask = page.locator('[data-own-plan] [data-approve]')
      try {
        await s.talk()
        if (n) { s.j.ask(NEW, quiz.slice(0, n)); s.did('quiz_ask', { voyage: NEW, questions: quiz.slice(0, n) }, { voyage: NEW, asked: [] }) }
        else s.add({ kind: 'role', text: 'Here it is.' })
        await s.show()
        for (let i = 0; i < n; i++) { await box.locator('[data-quiz-choice]').first().click(); await box.locator('[data-quiz-answer]').click(); await s.show() }
        s.j.plan(NEW, steps); await s.show()
        s.did('voyage_plan', { voyage: NEW, steps }, { voyage: NEW, revision: 1 }); await s.show()
        check(`first plan, ${n} questions and no Voyage card: it asks to approve, and nothing is said to have changed`, /^Approve this plan\?/.test(await text(ask)) && await ask.locator('[data-approve-yes]').count() === 1, await text(ask))
      } finally { await s.close() }
    })
    // Never on show, a plan was never seen.
    await part('unseen plan', async () => {
      const s = await start(browser), { page } = s, ask = page.locator('[data-own-plan] [data-approve]')
      try {
        s.j.plan(NEW, steps); s.did('voyage_plan', { voyage: NEW, steps }, { voyage: NEW, revision: 1 }); await s.show()
        const again = [...steps, { title: 'Show it' }]
        s.j.plan(NEW, again, { over: true }); s.did('voyage_plan', { voyage: NEW, steps: again }, { voyage: NEW, revision: 2 }); await s.show()
        await s.talk(); await s.show()
        check('unseen plan: one that changed while another place was open isn’t said to have changed', /^Approve this plan\?/.test(await text(ask.last())), await text(ask.last()))
      } finally { await s.close() }
    })
    // Asked while the Engine is away, and the plan replaced before it was back.
    for (const how of ['down', 'silent']) await part(`changes unheard ${how}`, async () => {
      const s = await start(browser), { page } = s, ask = page.locator('[data-own-plan] [data-approve]').last(), WORDS = 'Do the students first', name = `changes unheard, ${how}`
      try {
        await s.talk(); s.j.plan(HERE, steps); s.did('voyage_plan', { voyage: HERE, steps }, { voyage: HERE, revision: 1 }); await s.show()
        await ask.locator('[data-approve-change]').click(); await ask.locator('textarea').fill(WORDS); await page.waitForTimeout(100)
        s.j.mode(how); await ask.locator('[data-approve-send]').click(); await page.waitForTimeout(300); await s.show()
        check(`${name}: sent and not recorded, the words are kept`, Object.values(s.kept()).includes(WORDS), s.kept())
        const again = [...steps, { title: 'Show it' }]
        s.j.mode(''); s.j.plan(HERE, again, { over: true }); s.did('voyage_plan', { voyage: HERE, steps: again }, { voyage: HERE, revision: 2 }); await s.show(); await s.app.resume(); await s.show()
        check(`${name}: with the plan replaced, it says their words weren’t recorded, and not that nothing was approved`, /changed before your words were recorded/.test(await text(ask)) && !/nothing was approved/i.test(await text(ask)), await text(ask))
        await s.shot(`changes-unheard-${how}`)
        if (await ask.locator('[data-approve-see]').count()) await ask.locator('[data-approve-see]').click()
        await ask.locator('[data-approve-change]').click()
        check(`${name}: and they are in the box to send`, await ask.locator('textarea').inputValue() === WORDS, await ask.locator('textarea').inputValue())
        await ask.locator('[data-approve-send]').click(); await s.show()
        check(`${name}: sent again, they are recorded once and kept no more`, s.j.entries().filter(x => x.body.resolution?.includes(WORDS)).length === 1 && !Object.values(s.kept()).includes(WORDS), s.kept())
        check(`${name}: no errors`, !s.errors.length, s.errors)
      } finally { await s.close() }
    })
    // A press that lands on what only just arrived, or moved there, answers nothing.
    for (const width of [1440, 390]) await part(`too soon ${width}`, async () => {
      const s = await start(browser, { width }), { page } = s, name = `too soon ${width}`, yes = page.locator('[data-own-plan] [data-approve-yes]'), given = () => s.j.entries().filter(x => x.body.status === 'resolved').length
      const at = async l => { const b = await l.boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2] }
      const arrives = () => page.waitForFunction(() => { const b = document.querySelector('[data-own-plan] [data-approve-yes]'); return b && b.getBoundingClientRect().bottom < innerHeight })
      try {
        await s.talk(); s.did('voyage_create', { title: COOL, brief: 'x' }, { voyage: NEW, title: COOL }); await s.show()
        s.j.plan(NEW, steps.slice(0, 2)); await s.app.refresh(); s.did('voyage_plan', { voyage: NEW, steps }, { voyage: NEW, revision: 1 })
        await page.evaluate(() => window.__own()); await arrives()
        const [x, y] = await at(yes), on = () => page.evaluate(([x, y]) => !!document.elementFromPoint(x, y)?.closest('[data-approve-yes]'), [x, y]), landed = await on()
        await page.mouse.click(x, y); await page.waitForTimeout(300)
        check(`${name}: a press as Approve arrives approves nothing`, landed && given() === 0, [landed, given()])
        // What is above it grows, so it moves under a pointer that was elsewhere.
        await yes.evaluate(x => x.scrollIntoView({ block: 'center' })); await page.waitForTimeout(700)
        await page.evaluate(() => { const x = document.createElement('div'); x.style.height = '60px'; document.querySelector('[data-own-plan]').prepend(x) }); await page.waitForTimeout(60)
        await page.mouse.click(...await at(yes)); await page.waitForTimeout(300)
        check(`${name}: nor a press just after it moved`, given() === 0, given())
        await yes.evaluate(x => x.scrollIntoView({ block: 'center' })); await page.waitForTimeout(700)
        await page.mouse.click(...await at(yes)); await page.waitForTimeout(400)
        check(`${name}: once it has stood still, one press approves`, given() === 1, given())
      } finally { await s.close() }
    })
    // Replaced by a newer one while it is on screen, which hasn't heard yet.
    for (const [what, width] of [['question', 1440], ['plan', 1440], ['question', 390], ['plan', 390]]) await part(`replaced ${what} ${width}`, async () => {
      const s = await start(browser, { width }), { page } = s, name = `replaced ${what} ${width}`, given = () => s.j.entries().filter(x => x.body.status === 'resolved').length
      try {
        await s.talk()
        if (what === 'plan') { s.j.plan(HERE, steps); s.did('voyage_plan', { voyage: HERE, steps }, { voyage: HERE, revision: 1 }) }
        else { s.j.ask(NEW); s.did('quiz_ask', { voyage: NEW, questions: quiz }, { voyage: NEW, asked: [] }) }
        await s.show()
        await page.evaluate(() => { window.__changed = window.__own = () => {} })
        if (what === 'plan') { s.j.plan(HERE, [{ title: 'Delete it' }], { over: true }); await s.app.refresh(); await page.locator('[data-own-plan] [data-approve-yes]').click() }
        else {
          const x = s.j.entries().find(x => x.voyage === NEW && x.body.question?.startsWith(quiz[0].question))
          s.j.put([...s.j.entries(), { ...x, id: 've_again', seq: 90, key: 'again', supersedes: x.id }]); await s.app.refresh()
          await page.locator('[data-own-quiz] input').first().check(); await page.locator('[data-own-quiz] [data-quiz-answer]').click()
        }
        await page.waitForTimeout(400)
        const card = await text(page.locator(what === 'plan' ? '[data-own-plan]' : '[data-own-quiz]').last())
        check(`${name}: the press records nothing, and says so`, given() === 0 && (what === 'plan' ? card.includes('The plan changed first, so nothing was approved.') && !card.includes('Look again') : card.includes(`First mate took back this question: “${quiz[0].question}”`) && card.includes(quiz[0].choices[0].choice)), [given(), card])
        if (what === 'question') check(`${name}: why, and his words, are in view`, await page.locator('[data-own-quiz] [data-kept-words]').evaluate(k => [...k.children].every(x => { const r = x.getBoundingClientRect(); return [r.top + 1, r.bottom - 1].every(y => k.contains(document.elementFromPoint(r.left + 4, y))) })))
        if (what === 'question') check(`${name}: and Next is in view for the one after it`, await page.locator('[data-own-quiz] [data-quiz-answer]').evaluate(b => { const r = b.getBoundingClientRect(); return document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2) === b }))
        await s.shot(`replaced-${what}-${width}`)
        check(`${name}: no errors`, !s.errors.length, s.errors)
      } finally { await s.close() }
    })
    // The second click of a double-click falls on whatever took the place of the button.
    for (const gap of [60, 250, 450]) await part(`double skip ${gap}`, async () => {
      const s = await start(browser), { page } = s, box = page.locator('[data-own-quiz]')
      try {
        await s.talk(); s.j.ask(NEW); s.did('quiz_ask', { voyage: NEW, questions: quiz }, { voyage: NEW, asked: [] }); await s.show(); await page.waitForTimeout(700)
        const b = await box.locator('[data-quiz-skip]').boundingBox(), xy = [b.x + b.width / 2, b.y + b.height / 2]
        await page.mouse.click(...xy); await page.waitForTimeout(gap); await page.mouse.click(...xy); await page.waitForTimeout(400)
        check(`double skip, ${gap} ms: one question is skipped, and it stays on the next`, await box.locator('[id$=quiz-title]').textContent() === quiz[1].question && (await text(box)).split('Skipped').length === 2, await text(box))
      } finally { await s.close() }
    })
    // Written on while the answer was being saved.
    // The same for what should change in a plan. The save is held open while they write on.
    for (const width of [1440, 390]) await part(`changes while saving ${width}`, async () => {
      const s = await start(browser, { width }), { page } = s, name = `changes while saving ${width}`, ask = page.locator('[data-own-plan] [data-approve]').last(), box = ask.locator('textarea'), SENT = 'Do the students first'
      // How far the caret is from the end. A space before the first word may go.
      const caret = () => box.evaluate(x => [x.value.trimStart(), x.value.length - x.selectionStart, document.activeElement === x])
      try {
        await s.talk(); s.j.plan(HERE, steps); s.did('voyage_plan', { voyage: HERE, steps }, { voyage: HERE, revision: 1 }); await s.show()
        await ask.locator('[data-approve-change]').click(); await box.fill(SENT); s.slow(900)
        await page.keyboard.press('Meta+Enter'); await page.waitForTimeout(150); await page.keyboard.type(' and then'); await page.keyboard.press('ArrowLeft')
        await page.waitForTimeout(1500); await s.show()
        check(`${name}: only what was sent leaves the box, and the caret stays put`, JSON.stringify(await caret()) === JSON.stringify(['and then', 1, true]), await caret())
        check(`${name}: what was sent is recorded, without the rest`, s.j.entries().filter(x => x.body.resolution).map(x => x.body.resolution).join('|') === 'Ask for changes\n' + SENT, s.j.entries().filter(x => x.body.resolution))
        await page.keyboard.press('Meta+ArrowRight'); await page.keyboard.type(' the teachers')
        check(`${name}: and they can write on`, (await caret())[0] === 'and then the teachers' && Object.values(s.kept()).some(x => String(x).trim() === 'and then the teachers'), [await caret(), s.kept()])
        await s.shot(`changes-while-saving-${width}`)
        s.slow(0); s.j.plan(HERE, [...steps, { title: 'Show it' }], { over: true }); await s.app.refresh(); await s.show()
        if (await ask.locator('[data-approve-see]').count()) await ask.locator('[data-approve-see]').click()
        await ask.locator('[data-approve-send]').click(); await page.waitForTimeout(300); await s.show()
        check(`${name}: with the next plan it goes`, s.j.entries().filter(x => x.body.resolution).length === 2 && !Object.values(s.kept()).some(x => /teachers|students/.test(x)), [s.kept(), await text(ask)])
        check(`${name}: no errors`, !s.errors.length, s.errors)
      } finally { await s.close() }
    })
    // What they type straight after an answer is never lost, and no key sends it that meant something else a moment before.
    for (const width of [1440, 390]) for (const at of ['conversation', 'page']) await part(`write on ${at} ${width}`, async () => {
      const own = at === 'conversation', slug = own ? NEW : HERE, name = `write on, ${own ? 'in the conversation' : 'on the Voyage’s own page'} ${width}`
      // Up to the question numbered `n`, with the keyboard on a choice and a slow save.
      const upTo = async n => {
        const s = await start(browser, { width }), { page } = s, box = page.locator(own ? '[data-own-quiz]' : '[data-quiz]:not([data-own-quiz] *)')
        s.j.ask(slug); s.did('quiz_ask', { voyage: slug, questions: quiz }, { voyage: slug, asked: [] })
        if (own) { await s.talk(); await s.show() }
        else { await s.show(); await s.go('home'); await page.locator('[data-home-needs] [data-quiz-open], [data-home-needs] button').first().click(); await page.waitForSelector('#quiz-title') }
        const said = w => page.waitForFunction(([own, w]) => [...document.querySelectorAll(own ? '[data-own-quiz] [id$=quiz-title]' : '#quiz-title')].at(-1)?.textContent === w, [own, w])
        for (let i = 0; i < n; i++) { await box.locator('input').first().focus(); await page.keyboard.press('Space'); await page.waitForTimeout(700); await page.keyboard.press('Meta+Enter'); await said(quiz[i + 1].question) }
        await box.locator('input').first().focus(); await page.keyboard.press('Space'); await page.waitForTimeout(700); s.slow(900)
        const cdp = await page.context().newCDPSession(page)
        return { ...s, box, said, message: page.locator('textarea[data-crew-composer] >> visible=true'), given: () => s.j.entries().filter(x => x.body.status === 'resolved').length, sends: () => page.evaluate(() => (window.__acts ?? []).filter(r => /"action":"send"/.test(JSON.stringify(r))).length),
          // ´ and then e, as a keyboard with a dead key gives them.
          accent: async slowly => {
            await cdp.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'Dead', code: 'KeyE', windowsVirtualKeyCode: 229 })
            await cdp.send('Input.imeSetComposition', { text: '´', selectionStart: 1, selectionEnd: 1 })
            await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Dead', code: 'KeyE', windowsVirtualKeyCode: 69 })
            if (slowly) await page.waitForTimeout(slowly)
            await cdp.send('Input.insertText', { text: 'é' })
          } }
      }
      const value = l => l.count().then(n => n ? l.first().inputValue() : null), LONG = 'Only on days with a class, and never on a Sunday'
      const using = async (n, run) => { const s = await upTo(n); try { await run(s, s.page); check(`${name}: no errors`, !s.errors.length, s.errors) } finally { await s.close() } }
      await using(0, async (s, page) => {
        await page.keyboard.press('Meta+Enter'); await page.keyboard.type(LONG, { delay: 45 }); await page.waitForTimeout(300)
        check(`${name}: between two questions, every letter is in the next one’s box`, await value(s.box.locator('textarea')) === LONG && s.given() === 1, [await value(s.box.locator('textarea')), s.given()])
      })
      await using(0, async (s, page) => {
        await page.keyboard.press('Meta+Enter'); await page.keyboard.type('two ', { delay: 25 }); await s.accent(); await page.keyboard.type('s', { delay: 25 }); await s.said(quiz[1].question); await page.waitForTimeout(200)
        check(`${name}: a letter with an accent is there too`, await value(s.box.locator('textarea')) === 'two és', await value(s.box.locator('textarea')))
      })
      await using(0, async (s, page) => {
        await page.keyboard.press('Meta+Enter'); await page.keyboard.type('two ', { delay: 25 }); await s.accent(1300); await page.waitForTimeout(200); await page.keyboard.type('s')
        check(`${name}: also when the next question comes between the accent and its letter`, await value(s.box.locator('textarea')) === 'two és', await value(s.box.locator('textarea')))
      })
      await using(2, async (s, page) => {
        await page.keyboard.press('Meta+Enter'); await page.keyboard.type('Only once a day', { delay: 90 }); await page.keyboard.press('Enter'); await page.keyboard.type('and never on Sunday', { delay: 40 }); await page.waitForTimeout(200)
        check(`${name}: after the last one, two lines are in the message box, and not sent`, await value(s.message) === 'Only once a day\nand never on Sunday' && !await s.sends() && s.given() === 3, [await value(s.message), await s.sends(), s.given()])
        check(`${name}: where they can be seen, with the keyboard`, await s.message.evaluate(x => { const r = x.getBoundingClientRect(); return document.activeElement === x && document.elementFromPoint(r.left + 8, r.top + r.height / 2) === x }))
        await s.shot(`write-on-${at}-${width}`)
        await page.waitForTimeout(1300); await page.keyboard.press('Enter'); await page.waitForTimeout(100)
        check(`${name}: and once they stopped, Return sends them, whole`, await s.sends() === 1 && /Only once a day\\nand never on Sunday/.test(await page.evaluate(() => JSON.stringify(window.__acts))), await page.evaluate(() => window.__acts))
      })
      await using(2, async (s, page) => {
        await page.keyboard.press('Meta+Enter'); await page.keyboard.type('Once', { delay: 25 }); await page.keyboard.press('Enter'); await page.keyboard.type('a day', { delay: 25 }); await page.waitForTimeout(1200)
        check(`${name}: a Return while it is saved is a new line`, await value(s.message) === 'Once\na day' && !await s.sends(), [await value(s.message), await s.sends()])
      })
      await using(2, async (s, page) => {
        s.add({ kind: 'tool', use: 'may', name: 'Bash', running: true, input: { command: 'npm test -- tides', description: 'Run the tide tests' }, ask: { state: 'waiting', request: 'r1' } }); s.t.waits = true; await s.show()
        await s.box.locator('input').first().focus()
        await page.keyboard.press('Meta+Enter'); await page.keyboard.type('Only once a day', { delay: 25 }); await page.waitForTimeout(1200)
        check(`${name}: while First mate asks permission, they are in the message box, in sight`, await value(s.message) === 'Only once a day' && !await s.sends() && s.given() === 3, [await value(s.message), await s.sends(), s.given()])
        check(`${name}: and nothing was allowed by it`, !/allow|answer/.test(await page.evaluate(() => JSON.stringify(window.__acts ?? []))), await page.evaluate(() => window.__acts))
        await s.shot(`write-on-${at}-${width}-asked`)
      })
    })
    await part('typed while saving', async () => {
      const s = await start(browser), { page } = s, box = page.locator('[data-own-quiz]')
      try {
        await s.talk(); s.j.ask(NEW); s.did('quiz_ask', { voyage: NEW, questions: quiz }, { voyage: NEW, asked: [] }); await s.show()
        await box.locator('textarea').fill('Students'); s.slow(600); await box.locator('[data-quiz-answer]').click(); await page.waitForTimeout(100)
        await box.locator('textarea').fill('Students and their parents'); await page.waitForTimeout(900); s.slow(0); await s.show()
        check('typed while saving: what was sent is recorded', s.j.entries().at(-1).body.resolution.trim() === 'Students', s.j.entries().at(-1).body)
        check('typed while saving: what was added is kept, and shown', Object.values(s.kept()).includes('Students and their parents') && /Students and their parents/.test(await text(box)), [s.kept(), await text(box)])
      } finally { await s.close() }
    })
    // Taken back and asked again, with an answer half written.
    for (const later of [false, true]) await part(`asked again ${later}`, async () => {
      const s = await start(browser), { page } = s, box = page.locator('[data-own-quiz]'), kept = page.locator('[data-own-thread] [data-kept-words]'), HALF = 'Ask the teachers first', name = `asked again${later ? ' later' : ' at once'}`
      const asks = () => { s.j.ask(NEW, [quiz[0]]); s.did('quiz_ask', { voyage: NEW, questions: [quiz[0]] }, { voyage: NEW, asked: [] }); return s.show() }
      try {
        await s.talk(); await asks(); await box.locator('textarea').fill(HALF); await s.show()
        const [q] = s.j.entries()
        s.j.put([...s.j.entries(), { ...q, id: 've_back', seq: 2, key: 'back', supersedes: q.id, body: { ...q.body, status: 'withdrawn', waiting_on: undefined } }]); await s.show()
        if (later) await page.waitForTimeout(1100)
        await asks()
        check(`${name}: the words are there once, with why`, await kept.count() === 1 && (await text(kept)).includes(HALF) && /took back/.test(await text(kept)), await kept.allInnerTexts())
        check(`${name}: above the question that waits, whose answer is empty`, await box.last().locator('textarea').inputValue() === '' && await page.evaluate(() => { const k = document.querySelector('[data-own-thread] [data-kept-words]'), q = [...document.querySelectorAll('[data-own-quiz] [id$=quiz-title]')].at(-1); return !!(k.compareDocumentPosition(q) & 4) }))
        await s.shot(`asked-again-${later ? 'later' : 'at-once'}`)
      } finally { await s.close() }
    })

    // A plan that changes under a card says so on whichever card is there now.
    await part('changed plan', async () => {
      const s = await start(browser), { page } = s, plan = page.locator('[data-own-plan]')
      try {
        s.j.plan(NEW, steps)
        s.did('voyage_plan', { voyage: NEW, steps }, { voyage: NEW, revision: 1 })
        await s.talk(); await s.show()
        const again = [{ ...steps[0], title: 'Draw ten versions' }, ...steps.slice(1)]
        const call = s.did('voyage_plan', { voyage: NEW, steps: again }, '', { running: true })
        s.j.plan(NEW, again, { over: true }); await s.show()
        check('changed plan: the card says it changed', /This plan changed since you last looked/.test(await text(plan)) && !await plan.locator('[data-approve-yes]').count(), await text(plan))
        Object.assign(call, { running: false, output: '{"voyage":"x"}' }); await s.show()
        check('changed plan: so does the card that takes its place, with no Approve', await plan.count() === 1 && /This plan changed since you last looked/.test(await text(plan)) && !await plan.locator('[data-approve-yes]').count(), await text(plan))
        await plan.locator('[data-approve-see]').click()
        check('changed plan: which shows what changed', /What changed:\s*Changed Draw ten versions\s*Was: Draw three versions/.test(await text(plan)) && await plan.locator('[data-approve-yes]').count() === 1, await text(plan))
        s.did('voyage_plan', { voyage: NEW, steps: again }, { voyage: NEW, revision: 2 }); await s.show()
        check('changed plan: and that stays through another card', /What changed:\s*Changed Draw ten versions/.test(await text(plan)), await text(plan))
        check('changed plan: no errors', !s.errors.length, s.errors)
      } finally { await s.close() }
    })

    // Words begun on an answer are kept until an answer is recorded, whatever becomes of the question.
    await part('half written', async () => {
      const s = await start(browser), { page } = s, box = page.locator('[data-own-quiz]'), HALF = 'Only those who missed one before'
      const saved = () => Object.values(s.kept()).includes(HALF)
      try {
        s.j.ask(NEW)
        s.did('quiz_ask', { voyage: NEW, questions: quiz }, { voyage: NEW, asked: [] })
        await s.talk(); await s.show()
        await box.locator('textarea').fill(HALF); await s.show()
        check('half written: it is on disk', saved(), s.kept())
        await s.list([s.here, { ...s.there, status: 'done' }]); await s.show()
        check('half written: the Voyage closed, it still is', saved(), s.kept())
        check('half written: and it is there to read, with why', /You hadn’t sent this/.test(await text(box)) && (await text(box)).includes(HALF), await text(box))
        await s.shot('half-closed')
        await s.list([s.here, s.there]); await s.show()
        check('half written: open again, it is back in the answer', await box.locator('textarea').inputValue() === HALF, await box.locator('textarea').inputValue())
        const [one] = s.j.entries()
        s.j.put([...s.j.entries(), { id: 've_back', seq: 90, key: 'back', voyage: NEW, kind: 'decision', caller: 'agent:first-mate@marlotte', supersedes: one.id, body: { ...one.body, status: 'withdrawn', waiting_on: undefined } }])
        await s.show()
        check('half written: the question taken back, it is kept and there to read', saved() && /took back[^]*You hadn’t sent this/.test(await text(box)) && (await text(box)).includes(HALF), [s.kept(), await text(box)])
        check('half written: and never in the next question’s answer', await box.locator('textarea').inputValue() === '', await box.locator('textarea').inputValue())
        await s.shot('half-taken-back')
        await box.locator('[data-kept-remove]').click(); await s.show()
        check('half written: Remove takes it off this Mac', !saved() && !(await text(box)).includes(HALF), [s.kept(), await text(box)])
        // An answer recorded is done with its words.
        await box.locator('textarea').fill('By post'); await box.locator('[data-quiz-answer]').click(); await title(page, quiz[2].question); await s.show()
        check('half written: one that was sent isn’t kept', !Object.values(s.kept()).includes('By post') && !/hadn’t sent/.test(await text(box)), [s.kept(), await text(box)])
        check('half written: no errors', !s.errors.length, s.errors)
      } finally { await s.close() }
    })

    // The same on the Voyage's own page.
    for (const width of [1440, 390]) await part(`half written, page ${width}`, async () => {
      const s = await start(browser, { width }), { page } = s, own = page.locator('[data-journal]')
      try {
        s.j.ask(HERE); await s.show()
        await page.locator('[data-home-needs] [data-quiz-open]').first().click()
        await page.waitForSelector('#quiz-title')
        await own.locator('textarea').fill('Only on Mondays')
        const [one] = s.j.entries()
        s.j.put([...s.j.entries(), { ...one, id: 've_other', seq: 90, key: 'other', caller: 'agent:first-mate@marlotte', supersedes: one.id, body: { ...one.body, status: 'withdrawn', waiting_on: undefined } }])
        await s.show()
        check(`half written, page ${width}: taken back, the words are there with why`, /took back this question[^]*hadn’t sent this:[^]*Only on Mondays/.test(await text(own)) && Object.values(s.kept()).includes('Only on Mondays'), await text(own))
        const line = await own.locator('[data-kept-words]').first().evaluate(k => { const q = k.querySelector('blockquote').getBoundingClientRect(), b = k.querySelector('button').getBoundingClientRect(); return b.left >= q.right && b.top < q.bottom && q.top < b.bottom })
        check(`half written, page ${width}: Remove ends the line with his words`, line)
        const [words, asks] = await Promise.all(['[data-kept-words]', '#quiz-title'].map(x => own.locator(x).boundingBox()))
        check(`half written, page ${width}: above the next question, and in view with it`, words.y + words.height <= asks.y && asks.y + asks.height <= (width < 500 ? 844 : 900), [words, asks])
        check(`half written, page ${width}: and so is Next`, await own.locator('[data-quiz-foot] .primary').evaluate(b => { const r = b.getBoundingClientRect(); return document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2) === b }))
        await s.shot(`half-page-${width}`)
        await own.locator('[data-kept-remove]').click()
        check(`half written, page ${width}: Remove takes them away`, !/Only on Mondays/.test(await text(own)) && !Object.values(s.kept()).includes('Only on Mondays'), await text(own))
        check(`half written, page ${width}: no errors`, !s.errors.length, s.errors)
      } finally { await s.close() }
    })

    // What was said about one plan is never in the box for the next, in either place.
    for (const from of ['card', 'page']) await part(`changes from the ${from}`, async () => {
      const s = await start(browser), { page } = s, WORDS = 'Use both.', asked = () => s.j.entries().filter(x => x.body.status === 'resolved' && /Ask for changes/.test(x.body.resolution))
      const card = page.locator('[data-own-plan]'), own = page.locator('[data-journal] [data-plan] [data-approve]')
      const toPage = async () => { await s.go('home'); await page.locator('[data-home-needs] [data-quiz-open], [data-home-work] [data-home-continue]').first().click(); await own.first().waitFor() }
      try {
        s.j.plan(HERE, steps)
        s.did('voyage_plan', { voyage: HERE, steps }, { voyage: HERE, revision: 1 })
        await s.talk(); await s.show()
        await card.locator('[data-approve-change]').click()
        await card.locator('textarea').fill(WORDS); await s.show()
        await toPage()
        if (from === 'page') {
          await own.locator('[data-approve-change]').click()
          check('changes: what was written in the card is on the page', await own.locator('textarea').inputValue() === WORDS)
          await own.locator('[data-approve-send]').click()
        } else { await s.talk(); await card.locator('[data-approve-send]').click() }
        await s.show()
        check(`changes from the ${from}: recorded once, and off the disk`, asked().length === 1 && !Object.values(s.kept()).includes(WORDS), [asked().length, s.kept()])
        s.j.plan(HERE, [{ ...steps[0], title: 'Draw both' }, steps[1]]); s.did('voyage_plan', { voyage: HERE, steps }, { voyage: HERE, revision: 2 }); await s.show()
        await toPage()
        if (await own.locator('[data-approve-see]').count()) await own.locator('[data-approve-see]').click()
        await own.locator('[data-approve-change]').click()
        check(`changes from the ${from}: the next plan’s box on the page is empty`, await own.locator('textarea').inputValue() === '', await own.locator('textarea').inputValue())
        await own.locator('[data-approve-cancel]').click()
        await s.talk(); await s.show()
        if (await card.locator('[data-approve-see]').count()) await card.locator('[data-approve-see]').click()
        check(`changes from the ${from}: the card asks about the next plan, with no form left open`, !await card.locator('textarea').count(), await text(card))
        await card.locator('[data-approve-change]').click()
        check(`changes from the ${from}: and its box is empty too`, await card.locator('textarea').inputValue() === '', await card.locator('textarea').inputValue())
        await card.locator('[data-approve-send]').click(); await s.show()
        check(`changes from the ${from}: nothing is recorded again`, asked().length === 1, asked().length)
        check(`changes from the ${from}: no errors`, !s.errors.length, s.errors)
      } finally { await s.close() }
    })
    // The app closed after they were recorded and before the box was emptied.
    await part('changes, then closed', async () => {
      const s = await start(browser, { kept: { ['approve-words-' + HERE]: 'Use both.', ['approve-sent-' + HERE]: '0' } }), { page } = s, card = page.locator('[data-own-plan]')
      try {
        s.j.plan(HERE, steps)
        const ask = s.j.entries().at(-1)
        s.j.put([...s.j.entries(), { ...ask, id: 've_said', seq: 90, key: 'said', caller: 'person:owner', supersedes: ask.id, body: { ...ask.body, status: 'resolved', waiting_on: undefined, resolution: 'Ask for changes\nUse both.' } }])
        s.did('voyage_plan', { voyage: HERE, steps }, { voyage: HERE, revision: 1 })
        await s.talk(); await s.show()
        check('changes, then closed: what was recorded isn’t kept', !Object.values(s.kept()).includes('Use both.'), [s.kept(), await text(card)])
      } finally { await s.close() }
    })

    await part('true states', async () => {
      const s = await start(browser), { page } = s, box = page.locator('[data-own-quiz]'), thread = page.locator('[data-own-thread]')
      try {
        s.did('voyage_create', { title: COOL, brief: 'x' }, { voyage: NEW, title: COOL })
        s.j.ask(NEW)
        s.did('quiz_ask', { voyage: NEW, questions: quiz }, { voyage: NEW, asked: [] })
        await s.talk(); await s.show()
        // Taken back by First mate.
        const [one] = s.j.entries()
        s.j.put([...s.j.entries(), { id: 've_back', seq: 90, key: 'back', voyage: NEW, kind: 'decision', caller: 'agent:first-mate@marlotte', supersedes: one.id, body: { ...one.body, status: 'withdrawn', waiting_on: undefined } }])
        await s.show()
        check('withdrawn: it says First mate took the question back, and asks the next', /took back[\s\S]*Who should get a reminder\?/.test(await text(box)) && await box.locator('[id$=quiz-title]').textContent() === quiz[1].question, await text(box))
        await s.shot('state-withdrawn')
        await s.away(true)
        check('Engine away: it says what is shown is the last known', /Last known/.test(await text(thread)), await text(thread))
        await box.locator('[data-quiz-choice]').first().click()
        await box.locator('[data-quiz-answer]').click()
        await title(page, quiz[2].question)
        check('Engine away: an answer is said to be not recorded yet', /Not recorded yet/.test(await text(box)) && !s.j.entries().some(x => x.body.status === 'resolved'), await text(box))
        await s.shot('state-away')
        await s.away(false); await s.app.resume(); await s.show()
        check('Engine back: it is recorded once', s.j.entries().filter(x => x.body.status === 'resolved').length === 1 && !/Not recorded yet/.test(await text(box)), await text(box))
        await s.list([s.here, { ...s.there, status: 'done' }])
        check('closed: nothing can be answered or changed', !await box.locator('input, textarea, [data-quiz-go]').count(), await text(box))
        await s.shot('state-closed')
        await s.list([s.here])
        check('gone: it says once that the Voyage isn’t there, and nothing can be pressed', (await text(thread)).split('isn’t in this Ship any more').length === 2 && !await thread.locator('button').count(), await text(thread))
        await s.shot('state-gone')
        // What went wrong, and what another tool said.
        s.did('voyage_plan', { voyage: HERE, steps }, 'This Voyage isn’t open. Nothing was recorded.', { error: true })
        s.did('=mcp__tracker__create_issue', { team_name: 'Studio', labels: ['one', 'two'], draft: false }, { issue: { id: 'S-1', web_url: 'https://example.com/1' }, ok: true })
        await s.show()
        for (const x of await thread.locator('summary').all()) await x.click()
        const said = await text(thread)
        check('a failure says why in a sentence', /This Voyage isn’t open/.test(said) && !/Draw three versions/.test(said), said)
        check('another tool’s own words are set as a list, never JSON', /Team name Studio Labels one two Draft No/.test(said) && /Web url https:\/\/example\.com\/1 Ok Yes/.test(said) && !/[{}]/.test(said), said)
        await s.shot('state-other')
        check('true states: no errors', !s.errors.length, s.errors)
      } finally { await s.close() }
    })
  } finally { await browser.close() }
  console.log(`${results.filter(Boolean).length} of ${results.length} passed`)
  process.exit(results.every(Boolean) ? 0 : 1)
})()
