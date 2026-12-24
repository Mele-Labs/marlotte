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
const ORIGIN = 'https://development.test/', [src, shots] = process.argv.slice(2)
if (!src || !fs.existsSync(path.join(src, 'page.js'))) { console.error('usage: voyage-press.cjs <staged src> [folder]'); process.exit(64) }
if (shots) fs.mkdirSync(shots, { recursive: true })
const results = [], check = (name, ok, seen) => { results.push(!!ok); console.log((ok ? 'PASS ' : 'FAIL ') + name + (ok ? '' : ' | ' + JSON.stringify(seen))) }
const at = '2026-12-23T15:00:00Z', HERE = 'reminders', NEW = 'build-something-really-cool', COOL = 'Build something really cool'

async function start(browser, { width = 1440, theme = 'fieldnotes', reduced } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'voyage-press-')), j = journal(dir)
  let page, lost = false, rev = 1, n = 0
  const told = () => void page?.evaluate(() => { window.__changed?.(); window.__own?.() }).catch(() => {})
  const here = { slug: HERE, title: 'Remind students before class', recorded: at }, there = { slug: NEW, title: COOL, recorded: at }
  let listed = [here], on = here
  const redraw = () => { rev++; told() }, lines = []
  // One reader for each Voyage that can be on screen, over the same journal.
  const apps = new Map([[here, j.start(here, redraw, [there])], [there, j.start(there, redraw, [here])]])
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
      if (!to || channel === 'journal-follow-new' && !host.made(r)) return false
      await turn(to)
      return true
    }
    if (channel === 'voyage-drafts-read') return { fields: {} }
    if (channel === 'voyage-drafts-keep') return true
    if (channel !== 'quiz-act') return null
    // As journal.cjs takes it.
    if (!host.answers(r.voyage)) return false
    if (r.action === 'tell') return host.send(r.voyage)
    try { host.act(r, r.voyage); await app.idle(); rev++; return true } catch { return false }
  })
  await context.exposeFunction('__page', () => (lines.forEach(x => { x.id ??= 'i' + ++n }), { rev, name: 'first-mate', title: 'First mate', state: t.waiting ? 'waiting' : t.working ? 'working' : 'idle', since: at, stopping: false, ...run, sample: false, project: '/example/harbor', name_of_project: 'harbor', folder: '/example/harbor',
    copy: true, session: true, mode: 'default', modes: ['default'], model: 'default', models: [{ value: 'default', name: 'Example' }], commands: [], order: lines.map(x => x.id),
    items: lines.map(i => { const card = host.card(i); return { ...i, rev, ...(i.kind === 'you' && !i.heard && !run.on?.includes(i.id) ? { queued: true } : {}), ...(card ? { card: { ...card, ...(lost ? { lost: true } : {}) } } : {}) } }) }))
  // Send, as own-session.cjs answers it: the message is in the conversation at once.
  await context.exposeFunction('__act', r => { calls.push(['own', r]); if (r.action === 'stop') { setTimeout(() => mate('idle', 'cut'), 0) } if (r.action === 'send') { lines.push({ id: 'i' + ++n, at: new Date().toISOString(), kind: 'you', text: r.text, ...(r.about ? { about: r.about } : {}) }); rev++; setTimeout(told, 0) } return { ok: true } })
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
    const crew = window.__crew = { state: 'ready', login: 'shared', roles: [{ name: 'first-mate', title: 'First mate', since: '', status: 'idle', busy: false, running: true, holding: '', thread: [], own: true }] }
    const own = []
    window.offlineVoyage.crew = { read: async () => crew, act: async () => ({ ok: true }), hold: async () => false, release() {}, quit: async () => {}, cancelCheck: async () => {}, changed: fn => { window.__crewed = fn; return () => {} },
      own: { page: () => window.__page(), files: async () => [], act: r => window.__act(r), changed: fn => { own.push(fn); return () => {} }, draft: { read: async () => ({ text: '', pictures: [] }), keep: async () => true, picture: async () => false } } }
    window.__changed = () => on['voyage-changed']?.forEach(f => f())
    window.__own = () => own.forEach(f => f())
  }, { preload: fs.readFileSync(path.join(src, 'preload.cjs'), 'utf8') })
  page = await context.newPage()
  page.setDefaultTimeout(5000)
  const errors = []
  page.on('pageerror', e => errors.push(String(e)))
  await page.goto(ORIGIN + 'index.html')
  await page.evaluate(t => { document.documentElement.dataset.theme = t }, theme)
  const add = x => { const i = { id: 'i' + ++n, at: new Date().toISOString(), ...x }; lines.push(i); rev++; return i }
  const mate = async (status, how = 'done', more = {}) => {
    const now = new Date().toISOString(), had = run.on ?? []
    if (status === 'working') Object.assign(run, t.working ? {} : { began: now, on: lines.filter(i => i.kind === 'you' && !i.heard).map(i => i.id) }, { heard: now, making: undefined }, more)
    else if (t.working) { if (how === 'failed') add({ kind: 'event', event: 'failed', text: more.text }); run.ended = { on: had, how, at: now, began: run.began }; for (const i of lines) if (had.includes(i.id)) i.heard = true; for (const k of ['began', 'heard', 'on', 'making']) delete run[k] }
    t.working = status === 'working'; rev++; await page.evaluate(s => { window.__crew.roles[0].status = s; window.__crewed() }, status); told(); await page.waitForTimeout(150) }
  return { page, j, errors, mate, run, on: () => on.slug, idle: () => app.idle(), calls, lines, add, here, there,
    did: (name, input, output, more) => add({ kind: 'tool', use: 'u' + (n + 1), name: name.startsWith('=') ? name.slice(1) : 'mcp__marlotte__' + name, input, output: typeof output === 'string' ? output : JSON.stringify(output), ...more }),
    show: async () => { await app.idle(); rev++; told(); await page.waitForTimeout(250) },
    away: async on => { lost = on; j.mode(on ? 'down' : ''); rev++; told(); await page.waitForTimeout(250) },
    list: async all => { listed = all; await app.list(all); rev++; told(); await page.waitForTimeout(250) },
    go: place => page.evaluate(p => document.querySelector(`[data-place=${p}], [data-link=${p}]`).click(), place),
    talk: async () => { await page.evaluate(() => document.querySelector('[data-place=conversations], [data-link=conversations]').click()); const o = page.locator('[data-own-open=first-mate] >> visible=true'); if (await o.count()) await o.click(); await page.waitForSelector('[data-own-thread] >> visible=true') },
    shot: name => shots && page.mouse.move(0, 0).then(() => page.waitForTimeout(200)).then(() => page.screenshot({ path: path.join(shots, name + '.png') })),
    close: async () => { await context.close(); for (const a of apps.values()) await a.idle(); fs.rmSync(dir, { recursive: true, force: true }) } }
}
const text = l => l.evaluate(x => x.innerText.replace(/\s+/g, ' ').trim())
const steps = [{ title: 'Draw three versions', outcome: 'You can compare three drawings side by side.', role: 'design' }, { title: 'Build the one you pick', outcome: 'You can open it and press everything in it.', role: 'engineer' }, { title: 'Try it with two students', outcome: 'You can read what they said.' }]
