// Development only. The crew's rail, pages, permission cards and quit sheet, rendered and
// pressed in headless Chromium against a staged renderer with its bridges stubbed. Not the
// packaged Electron build: the press, focus and styles are Chromium's; the host is a fake.
//
//   B=$(mktemp -d /private/tmp/d21-crew-XXXX) && printf '#!/bin/sh\nexit 2\n' > $B/cli && chmod 700 $B $B/cli && mkdir -m 700 $B/home
//   node desktop/package.mjs $B stage test journal $B/cli $B/home
//   node workspace/tools/crew-press.cjs $B/stage/src [render folder]
//
// Prints one line per check and exits 1 if any fails. With a render folder, it also
// writes one picture per state there.
const fs = require('node:fs'), path = require('node:path'), { ended } = require('./ending.cjs')
const home = require('node:os').homedir()
const pw = require(process.env.PW_MODULE || home + '/.npm/_npx/9833c18b2d85bc59/node_modules/playwright')
const EXE = home + '/Library/Caches/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-mac-arm64/chrome-headless-shell'
const ORIGIN = 'https://development.test/'
const [src, shots] = process.argv.slice(2)
if (!src || !fs.existsSync(path.join(src, 'page.js'))) { console.error('usage: crew-press.cjs <staged src> [render folder]'); process.exit(64) }
if (shots) fs.mkdirSync(shots, { recursive: true })
const preload = fs.readFileSync(path.join(src, 'preload.cjs'), 'utf8')

// Times are today's, so the page says them as times of day.
const today = (h, m) => { const d = new Date(); d.setHours(h, m, 0, 0); return d.toISOString() }
const at = today(9, 12)
const chat = [
  { kind: 'you', text: 'Can the hosted roles share one Engine binding, or does each need its own?', at: today(11, 18) },
  { kind: 'role', text: "Each needs its own. A binding is the role's identity in the Engine, so two roles on one binding couldn't be told apart in a receipt. I'll check the host against the enrollment contract.", at: today(11, 20) },
  { kind: 'tool', name: 'Read', subject: 'enrollment.md and d3-plan.md', at: today(11, 21) },
  { kind: 'tool', name: 'Searched the Engine for', subject: 'binding_ended', at: today(11, 22) },
]
const card = (state, extra = {}) => ({ kind: 'card', id: 'c1', tool: 'Bash', fields: [{ name: 'command', text: 'cargo test -p marlotte-engine-api' }],
  reason: 'Run the Engine API tests.', state, at: today(11, 34), ...extra })
const answered = { answeredAt: today(11, 36) }
const role = (name, title, status, more = {}) => ({ name, title, since: at, status, busy: false, running: false, holding: at, thread: [], ...more })
// The rest of the crew, as in the reference pictures; Architecture takes each state in turn.
const others = [
  role('first-mate', 'First mate', 'idle', { running: true }),
  role('ux-principal', 'UX Principal', 'not-held', { notice: 'not-held', running: true }),
  role('inspector', 'Inspector', 'nobody', { composer: 'nobody' }),
  role('desktop-builder', 'Desktop builder', 'working', { busy: true, running: true, composer: 'busy' }),
  role('engine-builder', 'Engine builder', 'stopped', { composer: 'stopped', resumable: true }),
]
const arch = more => role('architecture', 'Architecture', 'idle', { running: true, since: today(11, 34), thread: chat, ...more })
// First mate after Marlotte reopens. Its page is the one that carries the Engineer review.
const back = more => role('first-mate', 'First mate', 'idle', { running: true, hosted: true, resumable: true, earlier: true, since: today(11, 34), ...more })
const review = { voyage: 'enrollment-recovery',
  request: { text: 'Please check that a saved session can only resume under the holder that started it.', at: today(9, 40) },
  reply: { text: 'It does. A changed holder is refused before anything starts, and the saved session stays as it was.', at: today(9, 52) } }
const said = [{ kind: 'you', text: 'Where did we leave the recovery work?', at: today(11, 35) },
  { kind: 'role', text: 'Engineer approved the holder check. The restart test is next.', at: today(11, 36) }]
const crewOf = a => ({ state: 'ready', login: 'shared', roles: a.name === 'first-mate' ? [a, arch({}), ...others.slice(1)] : [others[0], a, ...others.slice(1)] })
const states = {
  ask: arch({ status: 'waiting', busy: true, composer: 'busy', thread: [...chat, card('waiting')] }),
  allowing: arch({ status: 'waiting', busy: true, composer: 'busy', thread: [...chat, card('allowing')] }),
  sent: arch({ status: 'working', busy: true, composer: 'busy', thread: [...chat, card('sent', answered)] }),
  allowed: arch({ status: 'working', busy: true, composer: 'busy', thread: [...chat, card('allowed', answered),
    { kind: 'tool', name: 'Ran', subject: 'cargo test -p marlotte-engine-api', running: true, at: today(11, 36) }] }),
  denied: arch({ thread: [...chat, card('denied', answered)] }),
  withdrawn: arch({ thread: [...chat, card('withdrawn')] }),
  changed: arch({ thread: [...chat, card('changed')] }),
  unknown: arch({ status: 'lost', notice: 'lost', running: false, composer: 'lost', since: today(11, 40), thread: [...chat, card('unknown', answered)] }),
  ready: arch({}),
  working: arch({ status: 'working', busy: true, composer: 'busy', thread: [...chat, { kind: 'tool', name: 'Ran', subject: 'cargo test -p marlotte-engine-api', running: true, at: today(11, 36) }] }),
  stopping: arch({ status: 'stopping', composer: 'stopping', thread: [...chat, { kind: 'event', event: 'stopping', live: true, at: today(11, 41) }] }),
  stopped: arch({ status: 'stopped', running: false, composer: 'stopped', resumable: true, since: today(11, 41), thread: [...chat, { kind: 'event', event: 'stopped-by-you', at: today(11, 41) }] }),
  stopunsure: arch({ status: 'may-still-run', notice: 'may-still-run', running: false, composer: 'may-still-run', since: today(11, 41), thread: [...chat, { kind: 'event', event: 'pressed-stop', at: today(11, 41) }] }),
  lost: arch({ status: 'lost', notice: 'lost', running: false, composer: 'lost', since: today(11, 40) }),
  interrupted: arch({ status: 'interrupted', notice: 'interrupted', running: false, composer: 'interrupted', resumable: true, interruptedAt: today(11, 40) }),
  startfail: arch({ status: 'didnt-start', notice: 'didnt-start', running: false, composer: 'didnt-start', thread: [] }),
  nobody: arch({ status: 'nobody', running: false, composer: 'nobody', thread: [] }),
  claim: arch({ status: 'waiting', notice: 'claim' }),
  held: arch({ status: 'held', notice: 'held', assignment: { harness: 'Codex', label: 'Architecture review' } }),
  given: arch({ status: 'given', notice: 'given' }),
  released: arch({ status: 'released', notice: 'released', hosted: true, assignment: 'vacant' }),
  reassigned: arch({ status: 'given', notice: 'given', hosted: true, assignment: { harness: 'Codex', label: 'Architecture review' } }),
  ended: arch({ status: 'ended', notice: 'ended', hosted: true, assignment: 'unknown' }),
  starting: arch({ status: 'starting', hosted: true, running: false, composer: 'starting', assignment: 'vacant', thread: [] }),
  checking: arch({ status: 'checking', composer: 'checking', hosted: true, assignment: 'vacant', thread: [] }),
  engine: arch({ status: 'engine', notice: 'engine' }),
  reopened: back({ status: 'stopped', running: false, composer: 'stopped', holding: undefined, since: undefined, reviews: { state: 'held', items: [] } }),
  reinterrupted: back({ status: 'interrupted', notice: 'interrupted', running: false, composer: 'interrupted', holding: undefined, interruptedAt: today(11, 20), reviews: { state: 'held', items: [] } }),
  resumed: back({ thread: said, reviews: { state: 'ready', id: 'review-1', items: [] } }),
  returned: back({ thread: said, reviews: { state: 'shown', id: 'review-1', items: [review] } }),
  unread: back({ thread: said, reviews: { state: 'shown', id: 'review-1', elsewhere: true, items: [{ voyage: 'enrollment-recovery', failed: true }] } }),
}

const results = []
const check = (name, ok, seen) => { results.push(ok); console.log((ok ? 'PASS ' : 'FAIL ') + name + (ok ? '' : ' — ' + JSON.stringify(seen))) }
const part = async (name, fn) => { try { await fn() } catch (error) { check(name + ': could not go on', false, error.message.split('\n')[0]) } }

async function open(browser, { width = 1440, height = 900, theme = 'midnight', crew = crewOf(states.ready), next = {}, reply = { ok: true }, delay = 0, chart = false, wait = true } = {}) {
  const context = await browser.newContext({ viewport: { width, height }, colorScheme: theme === 'midnight' ? 'dark' : 'light' })
  await context.route('**/*', r => {
    const name = r.request().url().slice(ORIGIN.length) || 'index.html'
    const type = { 'index.html': 'text/html', 'page.js': 'text/javascript', 'theme.css': 'text/css' }[name]
    if (!r.request().url().startsWith(ORIGIN) || !type) return r.abort()
    r.fulfill({ status: 200, contentType: type + '; charset=utf-8', body: fs.readFileSync(path.join(src, name)) })
  })
  await context.addInitScript(({ crew, next, reply, delay, chart, preload }) => {
    // The real preload stands between the page and the fake host, so a press here
    // passes the same one-use permit the app's does.
    const permitted = host => {
      let api
      new Function('require', 'process', preload)(() => ({
        contextBridge: { exposeInMainWorld: (name, value) => { if (name === 'offlineVoyage') api = value } },
        ipcRenderer: { invoke: (channel, r) => channel === 'crew-act' ? host.act(r) : Promise.reject(Error(channel)), on() {}, removeListener() {}, send() {} },
      }), { argv: ['--operator-view', '--journal-view'] })
      return { ...host, act: api.crew.act, hold: api.crew.hold, release: api.crew.release }
    }
    const listeners = {}, sub = k => fn => { (listeners[k] ??= []).push(fn); return () => {} }
    const blank = { text: '', start: 0, end: 0 }
    const profile = { schema: 1, revision: 0, application: {}, device: {} }
    const draft = { schema: 1, revision: 0, place: 'home', home: blank, conversations: blank }
    const fire = k => (listeners[k] ?? []).forEach(f => f())
    window.__crew = { view: crew, acts: [], quits: 0, menu: id => (listeners.menu ?? []).forEach(f => f(id)), set: v => { window.__crew.view = v; fire('crew') } }
    window.development = {
      read: async () => ({ profile }), commit: async () => ({ profile }), subscribe: sub('changed'),
      draft: async () => ({ profile: draft }), displayed: async () => {}, save: async () => ({ profile: draft }),
      follow: sub('saved'), menu: sub('menu'),
      history: async () => ({ history: '', ship: { id: 'ship', name: 'Marlotte', destinations: ['home', 'conversations'], history: '' } }),
      readTurn: async () => undefined, submit: async () => false, interrupt: async () => {}, observe: sub('turn-changed'), ready: () => {},
    }
    // The host: each press is answered at once; what it changes arrives a moment later.
    // As the preload gives it: the journey's bridge beside the crew's, with no journey to show.
    window.offlineVoyage = { buildPlan: true, operator: true, journal: false,
      observe: async () => ({ journal: { state: 'none' } }), answer: async () => false, changed: sub('voyage'), dismissed: sub('dismissed'),
      crew: {
      structure: chart ? {
        read: async () => {
          const id = i => 'cr_' + String(i).repeat(26)
          window.__crew.chart ??= { ship: 'marlotte', revision: 1, roles: [
            { id: id(1), name: 'first-mate', title: 'First mate', responsibilities: 'Coordinate the crew and report progress.' },
            { id: id(2), name: 'engineer', title: 'Engineer', reports_to: id(1), responsibilities: 'Implement changes and run checks.' },
            { id: id(3), name: 'inspector', title: 'Inspector' },
          ] }
          return structuredClone(window.__crew.chart)
        },
        save: async change => {
          window.__crew.writes = (window.__crew.writes ?? 0) + 1
          const current = window.__crew.chart
          if (current.revision !== change.expected_revision) return { state: 'conflict' }
          current.roles = current.roles.map(({ id, name, title }) => ({ name, title, ...change.roles.find(r => r.id === id) }))
          current.revision++
          if (window.__crew.lost) throw Error('uncertain response')
          return { state: 'saved', chart: structuredClone(current) }
        },
      } : undefined,
      read: async () => {
        const view = structuredClone(window.__crew.view), kept = JSON.parse(sessionStorage.kept ?? '[]')
        for (const r of view.roles) { const mine = kept.filter(k => k.role === r.name); if (mine.length) r.unsent = mine }
        return view
      },
      act: async r => {
        // As main does: written down first, where a reload of the page doesn't reach.
        const kept = JSON.parse(sessionStorage.kept ?? '[]'), was = kept.find(k => k.id === r.id)
        if (r.action === 'hold') {
          const id = 'k' + (sessionStorage.last = Number(sessionStorage.last ?? 0) + 1)
          sessionStorage.kept = JSON.stringify([...kept, { id, role: r.role, text: r.text, to: 'role', at: new Date().toISOString() }])
          return { ok: true, id }
        }
        if (was) {
          sessionStorage.kept = JSON.stringify(kept.filter(k => k !== was))
          if (r.action === 'take-back') return { ok: true }
          r = { ...r, text: was.text }
        }
        window.__crew.acts.push(r)
        // Each change the press makes arrives in turn: the card as it goes, then what became of it.
        ;[next[r.action + (r.behavior ? ':' + r.behavior : '')] ?? []].flat()
          .forEach((then, i) => setTimeout(() => { window.__crew.view = then; fire('crew') }, 300 + 500 * i))
        // A host slow to say it took the press.
        if (delay) await new Promise(done => setTimeout(done, delay))
        if (reply?.failTransport) throw Error('Connection closed')
        return reply
      },
      quit: async () => { window.__crew.quits++; return new Promise(() => {}) },
      changed: sub('crew'),
    } }
    window.offlineVoyage.crew = permitted(window.offlineVoyage.crew)
  }, { crew, next, reply, delay, chart, preload })
  const page = await context.newPage()
  require('./patient.cjs')(page)
  page.on('pageerror', e => console.log('page error: ' + e.message))
  page.setDefaultTimeout(4000)
  await page.goto(ORIGIN + 'index.html')
  await page.evaluate(t => { document.documentElement.dataset.theme = t }, theme)
  if (wait) await page.waitForSelector('nav li[data-crew-rail=architecture]')
  return { page, context }
}
// A role is reached the way a person reaches it: its row in the rail, or below
// 1024 pt, where the rail is put away, the sidebar toggle first and then the row,
// which closes the drawer again. No click is dispatched to a hidden row.
// A new button looks unready for its first moment (browser/settles.ts), and is what it is after that.
const settled = page => page.waitForFunction(() => !document.querySelector('[data-settling]'))
const visit = async (page, name = 'architecture') => {
  const row = page.locator(`nav li[data-crew-rail=${name}]`)
  if (!(await row.isVisible())) {
    await page.locator('[data-rail-toggle]').click()
    await row.waitFor({ state: 'visible' })
  }
  await row.click()
  await page.waitForSelector(`section.crew article[data-crew-page=${name}]`)
  if (await page.evaluate(() => document.querySelector('main-host').hasAttribute('data-rail-open'))) throw new Error('the drawer stayed open')
}
const focused = page => page.evaluate(() => {
  const a = document.activeElement
  if (!a || a === document.body) return 'body'
  return a.tagName.toLowerCase() + [...a.attributes].filter(x => x.name.startsWith('data-')).map(x => `[${x.name}${x.value ? '=' + x.value : ''}]`).join('')
})
const shoot = async (page, name) => { if (shots) await page.screenshot({ path: path.join(shots, name + '.png') }) }

;(async () => {
  const browser = await pw.chromium.launch({ executablePath: EXE, headless: true, args: ['--disable-background-networking'] })
  try {
    await part('crew chart', async () => {
      const { page, context } = await open(browser, { chart: true, wait: false, crew: { state: 'ready', roles: [
        role('first-mate', 'First mate', 'idle', { running: true, assignment: { harness: 'Codex', label: '' } }),
        role('engineer', 'Engineer', 'working', { running: true, thread: [{ kind: 'tool', name: 'Edit', running: true }], assignment: { harness: 'Claude Code', label: '' } }),
        role('inspector', 'Inspector', 'nobody', { assignment: 'vacant' }),
      ] } })
      await page.locator('[data-crew-chart]').click()
      const sheet = page.locator('[data-org-chart]')
      await page.evaluate(() => { document.documentElement.dataset.art = 'initials' })
      await sheet.waitFor()
      check('turning off route artwork keeps the crew usable', await sheet.isVisible())
      await page.evaluate(() => { document.documentElement.removeAttribute('data-art') })
      await sheet.getByRole('button', { name: 'Edit First mate' }).waitFor()
      check('reports are nested under their supervisor', await sheet.locator('li ul li').count() === 1)
      await shoot(page, 'chart-before')
      await sheet.getByRole('button', { name: 'Edit First mate' }).click()
      check('self and descendants excluded', await sheet.locator('option').allTextContents().then(a => a.join() === 'No supervisor,Inspector'))
      await sheet.getByText('Cancel').click()
      await sheet.getByRole('button', { name: 'Edit Inspector' }).click()
      await sheet.locator('select').selectOption({ label: 'First mate' })
      await sheet.locator('textarea').fill('🛟'.repeat(257))
      check('limit counts UTF-8 bytes', await sheet.locator('[data-save-structure]').isDisabled())
      await sheet.locator('textarea').fill('Check the evidence independently.')
      await sheet.locator('[data-save-structure]').click()
      await sheet.getByText('Changes to Inspector saved.').waitFor()
      check('shows activity and vacancies from the roster', await sheet.locator('[data-roster-state]').allTextContents().then(a => a.join() === 'Ready,Editing a file,Nobody has this role'))
      check('active task and role-specific destinations are visible', await sheet.getByText('Editing a file').isVisible() &&
        await sheet.getByRole('button', { name: 'Open Inspector', exact: true }).isVisible())
      await shoot(page, 'chart')
      check('confirmed revision moves Inspector under First mate', await sheet.locator('li ul li').count() === 2)
      await page.setViewportSize({ width: 360, height: 844 })
      check('phone chart fits without horizontal scrolling', await sheet.evaluate(el => el.scrollWidth <= el.clientWidth))
      await shoot(page, 'chart-phone')
      await sheet.getByRole('button', { name: 'Edit Engineer' }).click()
      await sheet.locator('textarea').fill('Keep this draft.')
      await page.evaluate(() => { window.__crew.chart.revision++ })
      await sheet.locator('[data-save-structure]').click()
      await sheet.getByText('Reload crew').waitFor()
      check('a stale save preserves the draft and cannot be resubmitted', await sheet.locator('textarea').inputValue() === 'Keep this draft.' &&
        await sheet.locator('[data-save-structure]').count() === 0 && await page.evaluate(() => window.__crew.writes === 2))
      await shoot(page, 'chart-conflict')
      page.once('dialog', d => d.accept())
      await sheet.getByText('Reload crew').click()
      await sheet.getByRole('button', { name: 'Edit Engineer' }).click()
      check('reload reads latest confirmed responsibilities', await sheet.locator('textarea').inputValue() === 'Implement changes and run checks.')
      await page.evaluate(() => { window.__crew.lost = true })
      await sheet.locator('textarea').fill('Verify the release.')
      await sheet.locator('[data-save-structure]').click()
      await sheet.getByText('Reload crew').waitFor()
      check('lost response is unconfirmed with no automatic retry', await sheet.getByRole('status').innerText().then(t => t.includes('confirm')) &&
        await page.evaluate(() => window.__crew.writes === 3))
      page.once('dialog', d => d.accept())
      await sheet.getByText('Reload crew').click()
      await sheet.getByText('Verify the release.').waitFor()
      check('read after lost response restores committed change once', await page.evaluate(() => window.__crew.writes === 3))
      if (await sheet.locator('dialog').isVisible()) await sheet.getByText('Close').click()
      await sheet.getByRole('button', { name: 'Message First mate', exact: true }).click()
      await page.locator('[data-rail-toggle]').click()
      await page.evaluate(() => {
        const id = i => 'cr_' + String(i).repeat(26)
        for (const [i, name, title, parent] of [[4,'architecture','Architecture',1],[5,'designer','Designer',4],[6,'ux-principal','UX Principal',4],[7,'reviewer','Reviewer',2]]) {
          window.__crew.chart.roles.push({ id: id(i), name, title, reports_to: id(parent),
            ...(i === 6 ? { responsibilities: 'Check how comfortably a new crew member can move from the Ship to a Mission, find a Voyage, and read the evidence for a requirement.' } : {}) })
          window.__crew.view.roles.push({ name, title, status: 'nobody', assignment: 'vacant', thread: [] })
        }
        window.__crew.set(window.__crew.view)
      })
      await page.locator('[data-crew-chart]').click()
      await sheet.getByRole('button', { name: 'Edit Designer' }).waitFor()
      for (const width of [360, 1440]) {
        await page.setViewportSize({ width, height: width === 360 ? 1850 : 1320 })
        check('seven roles at ' + width + ' fit the available width', await sheet.evaluate(el =>
          el.querySelectorAll('li').length === 7 && el.scrollWidth <= el.clientWidth && Array.from(el.querySelectorAll('[data-chart-role]')).every(c => c.scrollWidth <= c.clientWidth)))
        await shoot(page, 'chart-seven-' + width)
      }
      await sheet.getByRole('button', { name: 'Designer reports to Architecture. Change supervisor' }).click()
      check('reporting link edits the right role', await sheet.locator('h3').innerText() === 'Designer')
      await sheet.getByText('Cancel').click()
      await sheet.getByRole('button', { name: 'Message First mate', exact: true }).click()
      await page.evaluate(() => { window.__crew.chart.roles[1].title = 'Inspector' })
      await page.locator('[data-crew-chart]').click()
      await sheet.getByRole('button', { name: 'Edit Inspector · @engineer' }).click()
      check('duplicate titles show unique role names in the editor and reporting options',
        await sheet.locator('h3').innerText() === 'Inspector · @engineer' &&
        (await sheet.locator('option').allTextContents()).includes('Inspector · @inspector'))
      if (await sheet.locator('dialog').isVisible()) await sheet.getByText('Close').click()
      await sheet.getByRole('button', { name: 'Message First mate · @first-mate' }).click()
      await page.evaluate(() => { window.__crew.chart.roles[0].reports_to = window.__crew.chart.roles[1].id })
      await page.locator('[data-crew-chart]').click()
      await sheet.getByText('Try again').waitFor()
      check('cyclic stored snapshot cannot be edited', await sheet.locator('li').count() === 0)
      await sheet.getByText('Try again').focus()
      await page.waitForTimeout(3500)
      check('still unreadable, it keeps saying so and offering Try again', await sheet.getByText('Try again').isVisible() &&
        await page.evaluate(() => document.activeElement.textContent) === 'Try again')
      await page.evaluate(() => { delete window.__crew.chart.roles[0].reports_to })
      await sheet.getByRole('button', { name: 'Edit Designer' }).waitFor({ timeout: 6000 })
      check('readable again, it comes back by itself, and keeps the focus on the page', !await sheet.getByText('Try again').count() &&
        await page.evaluate(() => document.activeElement.matches('[data-org-chart] h1')))
      await context.close()
    })
    await part('org chart and sidebar', async () => {
      const mine = (name, title, more = {}) => role(name, title, 'idle', { own: true, holding: undefined, assignment: 'vacant', ...more })
      const mate = mine('first-mate', 'First mate', { running: true, assignment: { harness: 'Claude Code', label: 'Marlotte on this Mac' } }), engineer = mine('engineer', 'Engineer')
      const only = page => page.evaluate(() => { window.__crew.chart = { ship: 'marlotte', revision: 1, roles: [{ id: 'cr_' + '1'.repeat(26), name: 'first-mate', title: 'First mate' }] } })
      for (const width of [1440, 390]) {
        const { page, context } = await open(browser, { chart: true, wait: false, width, height: width === 390 ? 844 : 900, crew: { state: 'ready', roles: [mate, engineer] } }), at = width + ': '
        await only(page)
        const rail = async () => { if (width < 1024) await page.locator('[data-rail-toggle]').click() }, sheet = page.locator('[data-org-chart]'), button = page.locator('nav [data-rail-label] [data-crew-chart]')
        await page.locator('nav [data-crew-rail=engineer]').waitFor({ state: 'attached' }); await rail()
        const listed = await page.locator('nav [data-crew-rail] > span:not([data-monogram], [data-lamp])').allInnerTexts()
        check(at + 'the Org chart is a button beside the plus, not one of the crew', await button.count() === 1 && !await page.locator('nav [role=treeitem]', { hasText: 'Org chart' }).count() && await button.evaluate(b => b.nextElementSibling.matches('[data-rail-add]') && b.title === 'Org chart' && b.ariaLabel === 'Org chart'))
        check(at + 'big enough to press', await button.evaluate((b, want) => { const r = b.getBoundingClientRect(); return r.width >= want && r.height >= want }, width === 390 ? 44 : 24))
        if (width === 1440) { await page.locator('nav [data-rail-add=talk]').focus(); await page.keyboard.press('Shift+Tab'); check(at + 'the keyboard reaches it', await focused(page) === 'button[data-crew-chart]', await focused(page)); await page.keyboard.press('Enter') } else await button.click()
        await sheet.locator('[data-chart-role]').first().waitFor()
        check(at + 'and it is marked while its page is open', await button.getAttribute('aria-current') === 'page')
        check(at + 'the chart shows everyone the sidebar does, in the same order', JSON.stringify(await sheet.locator('[data-chart-person] strong').allInnerTexts()) === JSON.stringify(listed), listed)
        const cards = await sheet.locator('[data-chart-role]').allInnerTexts()
        check(at + 'each says what it does and whether it is working', /Plans the work with you[^]*Ready/.test(cards[0]) && /Writes the code[^]*Hasn’t started yet/.test(cards[1]), cards)
        check(at + 'and nothing of holding or assigning', !/Held by|Assigned|No responsibilities|on this Mac/.test(cards.join()), cards)
        check(at + 'no reporting line is made up, and one the Engine doesn’t have can’t be edited', !await sheet.locator('li li, [data-reports-to]').count() && !await sheet.getByRole('button', { name: 'Edit Engineer' }).count())
        check(at + 'drawing it wrote nothing', await page.evaluate(() => !window.__crew.acts.length && !window.__crew.writes))
        await page.evaluate(v => window.__crew.set(v), { state: 'ready', roles: [mate, { ...engineer, status: 'working', running: true, assignment: { harness: 'Claude Code', label: '' } }] })
        await sheet.getByText('Working', { exact: true }).waitFor(); check(at + 'one that starts is shown working', true)
        await shoot(page, 'chart-own-' + width)
        await sheet.getByRole('button', { name: 'Message Engineer' }).click()
        await page.locator('nav [data-crew-rail=engineer][aria-current=page]').waitFor({ state: 'attached' })
        check(at + 'Message opens its conversation', await button.getAttribute('aria-current') === null)
        await context.close()
      }
    })
    // The chart's shape, with nobody's line set, some and everyone's.
    await part('org chart, by who has a line', async () => {
      const crewed = [['first-mate', 'First mate'], ['engineer', 'Engineer'], ['architect', 'Architect'], ['designer', 'Designer'], ['inspector', 'Inspector'], ['lookout', 'Lookout']], id = i => 'cr_' + String(i + 1).repeat(26)
      const mine = ([name, title], i) => role(name, title, i === 1 ? 'working' : 'idle', { own: true, holding: undefined, running: i < 2, assignment: i < 2 ? { harness: 'Claude Code', label: '' } : 'vacant' })
      for (const theme of ['midnight', 'fieldnotes']) for (const width of [1440, 390]) {
        const { page, context } = await open(browser, { theme, chart: true, wait: false, width, height: width === 390 ? 1500 : 900, crew: { state: 'ready', roles: crewed.map(mine) } }), sheet = page.locator('[data-org-chart]'), at = `${theme} ${width}: `
        // How many there are, how many of them the Engine has, and who reports to whom.
        for (const [name, many, known, lines] of [['two-none', 2, 1, {}], ['four-none', 4, 2, {}], ['six-none', 6, 2, {}], ['four-some', 4, 4, { 1: 0 }], ['six-some', 6, 5, { 1: 0, 2: 0, 3: 2 }], ['four-all', 4, 4, { 1: 0, 2: 0, 3: 0 }], ['six-all', 6, 6, { 1: 0, 2: 0, 3: 2, 4: 1, 5: 1 }]]) {
          const rail = async sel => { if (width < 1024) await page.locator('[data-rail-toggle]').click(); await page.locator(sel).click() }
          await rail('nav [data-place=home]')
          await page.evaluate(([roles, view]) => { window.__crew.chart = { ship: 'marlotte', revision: 1, roles }; window.__crew.set(view) }, [crewed.slice(0, known).map(([n, title], i) => ({ id: id(i), name: n, title, ...(i in lines && { reports_to: id(lines[i]) }) })), { state: 'ready', roles: crewed.slice(0, many).map(mine) }])
          await rail('nav [data-crew-chart]'); await sheet.locator('[data-chart-role]').nth(many - 1).waitFor(); await page.waitForTimeout(100)
          const seen = await sheet.evaluate(el => { const box = x => { const r = x.getBoundingClientRect(); return [r.left, r.top, r.width].map(Math.round) }, of = q => [...el.querySelectorAll(q)].map(box)
            return { mate: box(el.querySelector('[data-chart-role=first-mate]')), loose: of('[data-loose] > li > [data-chart-role]'), first: of('[data-chart-role]')[0], drawn: el.querySelectorAll('[data-reports-to]').length, nested: el.querySelectorAll('li li').length, heading: el.querySelector('h2')?.textContent, ruled: [...el.querySelectorAll('[data-loose] > li')].some(x => getComputedStyle(x, '::before').content !== 'none'), across: el.clientWidth, wide: el.scrollWidth <= el.clientWidth } })
          const set = Object.keys(lines).length
          check(at + name + ': First mate is on top', seen.mate.join() === seen.first.join(), seen)
          if (width > 1000) check(at + name + ': at half width', Math.abs(seen.mate[2] * 2 + 16 - seen.across) <= 2, seen)
          check(at + name + ': only the lines the Engine has are drawn', seen.drawn === set && seen.nested === set && !seen.ruled, seen)
          check(at + name + ': the rest are under “No reporting line yet”', seen.loose.length === many - 1 - set && (seen.heading === 'No reporting line yet') === !!seen.loose.length, seen)
          check(at + name + ': none of them wider than First mate' + (width > 1000 ? ', and side by side' : ''), seen.loose.every(x => x[2] <= seen.mate[2] + 1) && new Set(seen.loose.map(x => x[2])).size < 2 && (width < 1000 || seen.loose.length < 2 || seen.loose[0][1] === seen.loose[1][1]) && seen.wide, seen)
          const cards = await sheet.locator('[data-chart-role]').evaluateAll(all => all.map(el => { const r = document.createRange(), lines = x => { r.selectNodeContents(x); return new Set([...r.getClientRects()].map(b => Math.round(b.top))).size }, by = el.closest('ul').getBoundingClientRect().width
            return { name: el.dataset.chartRole, title: lines(el.querySelector('strong')), edit: [...el.querySelectorAll('button')].map(b => b.innerText.trim() ? lines(b) : 1), of: el.getBoundingClientRect().width / by } }))
          check(at + name + ': no name or button on a card is broken over two lines', cards.every(c => c.title === 1 && c.edit.every(n => n < 2)), cards)
          await shoot(page, `org-${name}-${theme}-${width}`)
        }
        check(at + 'the page has the button’s name', await sheet.locator('h1').innerText() === 'Org chart'); await context.close()
      }
    })
    // No word broken at any width, and one report is joined to First mate by one straight line.
    await part('org chart, at the widths between', async () => {
      const crewed = [['first-mate', 'First mate'], ['engineer', 'Engineer'], ['architect', 'Architect'], ['designer', 'Designer'], ['inspector', 'Inspector'], ['lookout', 'Lookout']], id = i => 'cr_' + String(i + 1).repeat(26)
      const mine = ([name, title], i) => role(name, title, i === 1 ? 'working' : 'idle', { own: true, holding: undefined, running: i < 2, assignment: i < 2 ? { harness: 'Claude Code', label: '' } : 'vacant' })
      const { page, context } = await open(browser, { chart: true, wait: false, width: 1440, crew: { state: 'ready', roles: crewed.map(mine) } }), sheet = page.locator('[data-org-chart]')
      for (const [name, many, lines] of [['nobody’s line set', 4, {}], ['one report', 4, { 1: 0 }], ['three reports', 4, { 1: 0, 2: 0, 3: 0 }], ['six, some set', 6, { 1: 0, 2: 0, 3: 2 }]]) {
        await page.setViewportSize({ width: 1440, height: 900 }); await page.locator('nav [data-place=home]').click()
        await page.evaluate(([roles, view]) => { window.__crew.chart = { ship: 'marlotte', revision: 1, roles }; window.__crew.set(view) }, [crewed.slice(0, many).map(([n, title], i) => ({ id: id(i), name: n, title, ...(i in lines && { reports_to: id(lines[i]) }) })), { state: 'ready', roles: crewed.slice(0, many).map(mine) }])
        await page.locator('nav [data-crew-chart]').click(); await sheet.locator('[data-chart-role]').nth(many - 1).waitFor()
        const broken = [], wide = [], bent = [], tight = []; let drawn = 0
        for (const width of [...Array.from({ length: 41 }, (_, i) => 480 + i * 8), ...Array.from({ length: 18 }, (_, i) => 1000 + i * 8), 1440]) {
          await page.setViewportSize({ width, height: 900 }); await page.evaluate(() => new Promise(go => requestAnimationFrame(() => requestAnimationFrame(go))))
          const seen = await sheet.evaluate(el => {
            // The lines each word is on. A word on two of them is broken.
            const r = document.createRange(), cut = x => { const walk = document.createTreeWalker(x, NodeFilter.SHOW_TEXT); for (let n; (n = walk.nextNode());) for (const m of n.data.matchAll(/\S+/g)) { r.setStart(n, m.index); r.setEnd(n, m.index + m[0].length); if (new Set([...r.getClientRects()].map(b => Math.round(b.top))).size > 1) return m[0] } }
            const box = x => x.getBoundingClientRect(), mate = el.querySelector('[data-chart-role=first-mate]'), one = el.querySelector("[data-reports='1'] > li"), card = one?.querySelector('[data-chart-role]'), line = one && getComputedStyle(one, '::before'), top = one && getComputedStyle(one.parentElement, '::before')
            return { cut: [...el.querySelectorAll('[data-chart-role] :is(strong, button)')].map(cut).filter(Boolean), fits: el.scrollWidth <= el.clientWidth, loose: Math.min(...[...el.querySelectorAll('[data-loose] > li > [data-chart-role]')].map(x => box(x).width)),
              ...(line && getComputedStyle(one.parentElement).display === 'grid' && { mate: box(mate).width, card: box(card).width, sides: [line.borderTopWidth, line.borderRightWidth, line.borderTopLeftRadius, line.borderTopRightRadius].join(), across: [box(mate).left + box(mate).width / 2, box(one).left + parseFloat(line.left), box(one.parentElement).left + parseFloat(top.left)] }) }
          })
          if (seen.cut.length || !seen.fits) broken.push([width, seen.cut, seen.fits])
          if (seen.loose < 236) tight.push([width, seen.loose])
          if (seen.sides) drawn++
          if (seen.card > seen.mate + 1) wide.push([width, seen.card, seen.mate])
          if (seen.sides && (seen.sides !== '0px,0px,0px,0px' || Math.max(...seen.across) - Math.min(...seen.across) > 1)) bent.push([width, seen.sides, seen.across])
          if ([640, 768, 1024, 1440].includes(width)) await shoot(page, `org-between-${many}-${Object.keys(lines).length}-${width}`)
        }
        check(name + ': no word in a name or button is broken from 480 to 1440, and nothing runs off the side', !broken.length, broken)
        check(name + ': those without a line have about 240 points each', !tight.length, tight)
        if (name === 'one report') { check(name + ': its card is no wider than First mate’s', drawn && !wide.length, { drawn, wide }); check(name + ': and joined by one straight line', drawn && !bent.length, { drawn, bent }) }
      }
      await context.close()
    })
    // One picture per state, as the references are cut.
    if (shots) for (const theme of ['midnight', 'fieldnotes']) for (const [name, a] of Object.entries(states)) {
      if (theme === 'fieldnotes' && !['ask', 'lost', 'given', 'released', 'checking', 'claim', 'interrupted', 'reopened', 'returned'].includes(name)) continue
      await part(`${theme} ${name}`, async () => {
        // A role nobody holds has a row only while it is being read.
        const left = a.status === 'nobody'
        const { page, context } = await open(browser, { theme, crew: crewOf(left ? states.ready : a) })
        await visit(page, a.name)
        if (left) { await page.evaluate(v => window.__crew.set(v), crewOf(a)); await page.waitForSelector('section.crew [data-crew-nobody]') }
        await page.evaluate(() => document.activeElement instanceof HTMLElement && document.activeElement.blur())
        await shoot(page, `${theme}-1440-${name}`)
        if (['ask', 'claim', 'returned', 'held'].includes(name)) for (const width of [390, 360]) {
          await page.setViewportSize({ width, height: 844 })
          await shoot(page, `${theme}-${width}-${name}`)
        }
        await context.close()
      })
    }
    // A Ship with no crew listed: the rail says so in place of rows.
    await part('No crew', async () => {
      const { page, context } = await open(browser, { crew: { state: 'none', roles: [] }, wait: false })
      await page.waitForSelector('.page[data-no-crew]', { state: 'attached' })
      check('the rail says how to add a crew', await page.locator('#rail-crew').isVisible() && (await page.locator('nav [data-crew-rail-empty]').innerText()) === 'To add First mate, open the Crew menu.', null)
      check('and offers no Org chart', !(await page.locator('nav [data-crew-chart]').isVisible()), null)
      await shoot(page, 'midnight-1440-none')
      await context.close()
    })

    // The rail: each role once, its state said for screen readers, and no portrait announced.
    await part('Rail', async () => {
      const { page, context } = await open(browser, { crew: crewOf(states.ask) })
      const rows = await page.locator('nav li[data-crew-rail]').evaluateAll(ls => ls.map(l => l.textContent))
      check('the rail lists who holds a role, in roster order, with what they are doing', JSON.stringify(rows) === JSON.stringify([
        'FMFirst mate', 'ARArchitecture, Waiting on you', "UXUX Principal, Doesn't hold the role",
        'DBDesktop builder, Working', 'EBEngine builder, Stopped']), rows)
      await visit(page)
      check('opening a role marks its row as the current page', await page.locator('nav li[data-crew-rail=architecture][aria-current=page]').count() === 1, null)
      const top = (await page.locator('main-host > header').innerText()).replace(/\s+/g, '')
      check('the top row says Crew / the role', top.includes('Crew/Architecture'), top)
      check('focus starts on the role title', (await focused(page)) === 'h1', await focused(page))
      check('there is no Always allow', !(await page.locator('section.crew').innerText()).includes('Always'), null)
      await context.close()
    })

    // Allow once: the press names the card and the answer; focus follows the card to what became of it.
    await part('Allow once', async () => {
      const { page, context } = await open(browser, { crew: crewOf(states.ask), next: { 'answer:allow': [crewOf(states.allowing)] } })
      await visit(page)
      await page.locator('button[data-crew-behavior=allow]').focus()
      await page.keyboard.press('Space')
      const sent = await page.evaluate(() => window.__crew.acts)
      check('Allow once sends one answer naming the card and allow', JSON.stringify(sent) === JSON.stringify([{ action: 'answer', role: 'architecture', id: 'c1', behavior: 'allow' }]), sent)
      await page.waitForSelector('[data-crew-card=allowing]')
      check('both answers are disabled while it goes', await page.locator('[data-card-actions] button:enabled').count() === 0, null)
      check('focus is on the card\'s outcome', (await focused(page)) === 'p[data-card-outcome]', await focused(page))
      await page.evaluate(v => window.__crew.set(v), crewOf(states.sent))
      await page.waitForSelector('[data-crew-card=sent]')
      check('after the host settles it, focus is still on the outcome', (await focused(page)) === 'p[data-card-outcome]', await focused(page))
      check('the outcome says it was allowed once and sent', /Allowed once at .* · sent, waiting for Architecture/.test(await page.locator('[data-card-outcome]').innerText()),
        await page.locator('[data-card-outcome]').innerText())
      await context.close()
    })
    // In flight the answer pressed keeps the card's ink; the other gives way to muted.
    for (const theme of ['midnight', 'fieldnotes']) for (const [going, other, state] of [['allow', 'deny', 'allowing'], ['deny', 'allow', 'denying']]) {
      await part(`${theme} ${state} ink`, async () => {
        const { page, context } = await open(browser, { theme, crew: crewOf(arch({ status: 'waiting', busy: true, composer: 'busy', thread: [...chat, card(state)] })) })
        await visit(page)
        const ink = await page.evaluate(([going, other]) => {
          const c = s => getComputedStyle(document.querySelector(s)).color
          const probe = document.createElement('span'); probe.style.color = 'var(--muted)'
          document.querySelector('[data-crew-card]').append(probe)
          const muted = getComputedStyle(probe).color; probe.remove()
          return { card: c('[data-crew-card]'), muted, pressed: c(`button[data-crew-behavior=${going}]`), other: c(`button[data-crew-behavior=${other}]`),
            marked: [...document.querySelectorAll('[data-card-actions] button[data-pressed]')].map(b => b.dataset.crewBehavior) }
        }, [going, other])
        check(`${theme} ${state}: only the pressed answer is marked`, JSON.stringify(ink.marked) === JSON.stringify([going]), ink.marked)
        check(`${theme} ${state}: the pressed answer keeps the card's ink`, ink.pressed === ink.card && ink.card !== ink.muted, ink)
        check(`${theme} ${state}: the other answer is muted`, ink.other === ink.muted, ink)
        await context.close()
      })
    }
    await part('Deny', async () => {
      const { page, context } = await open(browser, { crew: crewOf(states.ask), next: { 'answer:deny': crewOf(states.denied) } })
      await visit(page)
      await page.locator('button[data-crew-behavior=deny]').click()
      const sent = await page.evaluate(() => window.__crew.acts)
      check('Deny sends one answer naming the card and deny', JSON.stringify(sent) === JSON.stringify([{ action: 'answer', role: 'architecture', id: 'c1', behavior: 'deny' }]), sent)
      await page.waitForSelector('[data-crew-card=denied]')
      check('focus lands on the denied outcome', (await focused(page)) === 'p[data-card-outcome]', await focused(page))
      await context.close()
    })

    // A refused answer lets go: a later change doesn't pull focus back to the card.
    await part('Answer refused', async () => {
      const { page, context } = await open(browser, { crew: crewOf(states.ask), reply: { refused: 'stale' } })
      await visit(page)
      await page.locator('button[data-crew-behavior=deny]').click()
      await page.waitForTimeout(100)
      await page.locator('section.crew h1').focus()
      await page.evaluate(v => window.__crew.set(v), crewOf(arch({ status: 'waiting', busy: true, composer: 'busy',
        thread: [...chat, card('waiting'), { kind: 'role', text: 'Still waiting on that.', at: today(11, 50) }] })))
      await page.waitForFunction(() => document.querySelectorAll('[data-crew-thread] > li').length === 6)
      check('after a refused answer, a new line leaves focus where you put it', (await focused(page)) === 'h1', await focused(page))
      await context.close()
    })

    // Sending: Return sends, Shift-Return doesn't, and a refusal is said under the field.
    await part('Send', async () => {
      const { page, context } = await open(browser, { crew: crewOf(states.ready) })
      await visit(page)
      const field = page.locator('textarea[data-crew-composer=architecture]')
      await field.fill('Check the receipts too.')
      await field.press('Shift+Enter')
      check('Shift-Return sends nothing', (await page.evaluate(() => window.__crew.acts.length)) === 0, null)
      await field.fill('Check the receipts too.')
      await field.press('Enter')
      const sent = await page.evaluate(() => window.__crew.acts)
      check('Return sends the words to the role', JSON.stringify(sent) === JSON.stringify([{ action: 'send', role: 'architecture', text: 'Check the receipts too.' }]), sent)
      await page.waitForFunction(() => document.querySelector('textarea[data-crew-composer]').value === '')
      check('the field empties once the host takes it', true, null)
      await context.close()
    })
    await part('Send refused', async () => {
      const { page, context } = await open(browser, { crew: crewOf(states.ready), reply: { refused: 'identity' } })
      await visit(page)
      const field = page.locator('textarea[data-crew-composer=architecture]')
      await field.fill('Check the receipts too.')
      await page.locator('button[data-crew-action=send]').click()
      await page.waitForFunction(() => document.querySelector('[data-crew-said]').textContent !== '')
      check('a refusal is said under the field', (await page.locator('[data-crew-said]').innerText()) === "Not sent. The Engine didn't confirm this session holds Architecture.",
        await page.locator('[data-crew-said]').innerText())
      check('the words stay in the field', (await field.inputValue()) === 'Check the receipts too.', await field.inputValue())
      await shoot(page, 'midnight-1440-notsent')
      await context.close()
    })

    // Switching roles keeps each one's unsent words.
    await part('Drafts', async () => {
      const { page, context } = await open(browser, { crew: crewOf(states.ready) })
      await visit(page)
      await page.locator('textarea[data-crew-composer=architecture]').fill('Half a thought')
      await visit(page, 'first-mate')
      await visit(page, 'architecture')
      check('unsent words come back with the role', (await page.locator('textarea[data-crew-composer=architecture]').inputValue()) === 'Half a thought', null)
      await context.close()
    })

    // The owner writes while the role works. What they send waits in sight and goes when the turn ends.
    for (const width of [1440, 390]) await part('Written while a turn runs ' + width, async () => {
      const { page, context } = await open(browser, { width, wait: width >= 1024, crew: crewOf(states.working), reply: { ok: true } })
      await visit(page)
      const field = page.locator('textarea[data-crew-composer=architecture]'), waits = page.locator('[data-crew-held]')
      const acts = () => page.evaluate(() => window.__crew.acts.map(a => a.text)), set = s => page.evaluate(v => window.__crew.set(v), crewOf(s))
      for (const words of ['Check the lock file too', 'And tell me what is left']) { await field.fill(words); await field.press('Enter'); await page.waitForFunction(() => !document.querySelector('textarea[data-crew-composer=architecture]').value) }
      await field.fill('Half a thought')
      check(`${width}: both wait in sight, and the box is free`, (await waits.allInnerTexts()).every(x => /^Sends when this turn ends\s*Take back$/.test(x)) && await waits.count() === 2 && !(await acts()).length, await waits.allInnerTexts())
      const send = page.locator('button[data-crew-action=send]')
      await send.evaluate(el => Promise.all(el.getAnimations().map(a => a.finished)))
      const drawn = await send.evaluate(el => { const c = getComputedStyle(el); return [c.color, c.backgroundColor] })
      check(`${width}: Send is filled once there are words`, drawn[1] !== 'rgba(0, 0, 0, 0)' && drawn[0] !== drawn[1], drawn)
      await shoot(page, `midnight-${width}-held`)
      await waits.nth(1).getByRole('button', { name: 'Take back' }).click()
      await page.waitForFunction(() => document.querySelectorAll('[data-crew-held]').length === 1)
      check(`${width}: one taken back is in the box, before what was typed since`, await waits.count() === 1 && await field.inputValue() === 'And tell me what is left\n\nHalf a thought' && await field.evaluate(el => el === document.activeElement), await field.inputValue())
      await set(states.ready)
      await waits.waitFor({ state: 'detached' })
      check(`${width}: the other goes once, by itself, and the draft stays`, JSON.stringify(await acts()) === '["Check the lock file too"]' && (await field.inputValue()).endsWith('Half a thought'), await acts())
      await set(states.working)
      await field.fill('One more'); await page.locator('button[data-crew-action=send]').click(); await waits.waitFor()
      await set(states.stopped)
      const stands = async want => { await page.waitForFunction(w => document.querySelector('[data-crew-held]')?.innerText.replace(/\s+/g, ' ').trim() === w, want).catch(() => {}); return (await waits.allInnerTexts()).join('|').replace(/\s+/g, ' ').trim() }
      const stopped = await stands('Not sent Take back')
      check(`${width}: when the role stops first, it stays there as not sent`, stopped === 'Not sent Take back' && (await acts()).length === 1, stopped)
      // The page starts again while one waits. Its press is gone, so it asks for a new one.
      await page.reload()
      await page.evaluate(v => window.__crew.set(v), crewOf(states.working))
      await visit(page)
      const again = await stands('Not sent Send Take back')
      check(`${width}: after a reload it is still there, and nothing goes by itself`, again === 'Not sent Send Take back' && !(await acts()).length, again)
      await shoot(page, `midnight-${width}-notsent-kept`)
      await waits.getByRole('button', { name: 'Send' }).click()
      const waiting = await stands('Sends when this turn ends Take back')
      check(`${width}: pressed again while the role works, it waits`, waiting.startsWith('Sends when') && !(await acts()).length, waiting)
      await set(states.ready)
      await waits.waitFor({ state: 'detached' })
      await set({ ...states.ready, since: at })
      check(`${width}: and goes once`, JSON.stringify(await acts()) === '["One more"]' && await waits.count() === 0, await acts())
      await context.close()
    })

    // While who holds the role is being checked nothing goes out, and words
    // written for the role don't pass to the local session on one press.
    await part('Recipient', async () => {
      const { page, context } = await open(browser, { crew: crewOf(states.ready) })
      await visit(page)
      const field = page.locator('textarea[data-crew-composer=architecture]'), button = page.locator('button[data-crew-action=send]')
      const acts = () => page.evaluate(() => window.__crew.acts)
      const set = crew => page.evaluate(v => window.__crew.set(v), crewOf(crew))
      await field.fill('For the role only')
      await set(states.checking)
      await page.waitForFunction(() => 'crewShut' in document.querySelector('textarea[data-crew-composer=architecture]').dataset)
      check('checking closes Send, and keeps the words and the box',
        await button.isDisabled() && await field.isEnabled() && (await field.inputValue()) === 'For the role only', await field.inputValue())
      await field.press('Enter', { timeout: 1000 }).catch(() => {})
      check('Return sends nothing while checking', (await acts()).length === 0, await acts())
      await set({ ...states.released, local: true, generation: 1 })
      await page.waitForFunction(() => !('crewShut' in document.querySelector('textarea[data-crew-composer=architecture]').dataset))
      check('the words are still there and nothing went by itself', (await field.inputValue()) === 'For the role only' && (await acts()).length === 0, await acts())
      await field.press('Enter')
      await page.waitForFunction(() => document.querySelector('[data-crew-said]').textContent !== '')
      const said = await page.locator('[data-crew-said]').innerText()
      check('the field, its label and its target name the local session together', JSON.stringify(await field.evaluate(el =>
        [el.placeholder, el.labels[0].textContent, el.dataset.crewTarget])) === JSON.stringify(['Message local session', 'Message local session', 'local:1']), null)
      check('the first press says the recipient changed', (await acts()).length === 0 && said.includes('would now go to the local session'), said)
      await shoot(page, 'midnight-1440-recipient')
      // The field says one recipient and the page asks for the other: neither way out sends.
      for (const [way, go] of [['Return', () => field.press('Enter')], ['Send', () => button.click()]]) {
        await field.evaluate(el => {
          el.dataset.crewTarget = el.dataset.crewTarget === 'role' ? 'local:1' : 'role'
          el.form.querySelector('[data-crew-said]').textContent = ''
        })
        await go()
        await page.waitForFunction(() => document.querySelector('[data-crew-said]').textContent === 'Not sent. Try again.')
        check(`${way} is refused when the field shows another recipient`, (await acts()).length === 0 && (await field.inputValue()) === 'For the role only', await acts())
      }
      await field.press('Enter')
      check('the second sends to the local session by name', JSON.stringify(await acts()) ===
        JSON.stringify([{ action: 'send', role: 'architecture', text: 'For the role only', local: true, generation: 1 }]), await acts())
      await context.close()
    })

    // A draft for one local session is asked about again once another replaces it.
    await part('Replaced session', async () => {
      for (const way of ['Return', 'Send']) {
        const { page, context } = await open(browser, { crew: crewOf({ ...states.released, local: true, generation: 1 }), reply: { ok: true } })
        await visit(page)
        const field = page.locator('textarea[data-crew-composer=architecture]'), button = page.locator('button[data-crew-action=send]')
        const go = () => way === 'Return' ? field.press('Enter') : button.click()
        const acts = () => page.evaluate(() => window.__crew.acts)
        await field.fill('For the first one')
        await page.evaluate(v => window.__crew.set(v), crewOf(arch({ status: 'stopped', composer: 'stopped', running: false, hosted: true })))
        await page.waitForFunction(() => 'crewShut' in document.querySelector('textarea[data-crew-composer=architecture]').dataset)
        await page.evaluate(v => window.__crew.set(v), crewOf({ ...states.released, local: true, generation: 2 }))
        await page.waitForFunction(() => document.querySelector('textarea[data-crew-composer=architecture]').dataset.crewTarget === 'local:2')
        await go()
        const said = await page.locator('[data-crew-said]').innerText()
        check(`${way}: the first press keeps the words and says the session was replaced`, (await acts()).length === 0 &&
          (await field.inputValue()) === 'For the first one' && said.includes('earlier local session'), said)
        if (way === 'Return') await shoot(page, 'midnight-1440-replaced')
        await go()
        check(`${way}: the second goes to the new session by name`, JSON.stringify(await acts()) ===
          JSON.stringify([{ action: 'send', role: 'architecture', text: 'For the first one', local: true, generation: 2 }]), await acts())
        await context.close()
      }
    })

    await part('Rejected delivery after editing', async () => {
      const { page, context } = await open(browser, { crew: crewOf(states.ready), reply: { failTransport: true }, delay: 600 })
      await visit(page)
      const field = page.locator('textarea[data-crew-composer=architecture]')
      await field.fill('Review the dependency order')
      await field.press('Enter')
      await field.fill('Why is review required?')
      await page.waitForFunction(() => document.querySelector('[data-crew-said]').textContent.includes('Previous message'))
      check('a transport error identifies the earlier message and leaves the new draft', await field.inputValue() === 'Why is review required?')
      await context.close()
    })

    // The host refuses late, after the words were changed: who they are for stands.
    await part('Late refusal', async () => {
      const { page, context } = await open(browser, { crew: crewOf(states.ready), reply: { refused: 'recipient' }, delay: 600 })
      await visit(page)
      const field = page.locator('textarea[data-crew-composer=architecture]')
      const acts = () => page.evaluate(() => window.__crew.acts)
      await field.fill('First words')
      await field.press('Enter')
      await field.fill('')
      await field.fill('Newer words for the role')
      await page.waitForFunction(() => document.querySelector('[data-crew-said]').textContent.includes('has changed'))
      check('a late refusal leaves the newer words', (await field.inputValue()) === 'Newer words for the role', await field.inputValue())
      await page.evaluate(v => window.__crew.set(v), crewOf({ ...states.released, local: true, generation: 1 }))
      await page.waitForFunction(() => document.querySelector('textarea[data-crew-composer=architecture]').dataset.crewTarget === 'local:1')
      await field.press('Enter')
      const said = await page.locator('[data-crew-said]').innerText()
      check('and they still don’t pass to the local session on one press', (await acts()).length === 1 &&
        said.includes('would now go to the local session'), { said, acts: await acts() })
      await context.close()
    })

    // A live change keeps focus and the field where they were.
    await part('Live change', async () => {
      const { page, context } = await open(browser, { crew: crewOf(states.ready) })
      await visit(page)
      await page.evaluate(() => { window.__first = document.querySelector('[data-crew-thread] > li') })
      const field = page.locator('textarea[data-crew-composer=architecture]')
      await field.fill('Typing')
      await page.evaluate(v => window.__crew.set(v), crewOf(arch({ thread: [...chat, { kind: 'role', text: 'One more thing.', at: today(11, 50) }] })))
      await page.waitForFunction(() => document.querySelectorAll('[data-crew-thread] > li').length === 5)
      check('a new line arrives with the field and its focus untouched', (await field.inputValue()) === 'Typing' &&
        (await focused(page)).startsWith('textarea'), await focused(page))
      check('the lines already there are the same lines', await page.evaluate(() => !!window.__first && window.__first === document.querySelector('[data-crew-thread] > li')), null)
      await context.close()
    })

    // At phone widths a waiting card's answers stay above the composer: when the card
    // arrives, after a resize and when the role is shown again. Focus stays put.
    const long = [...chat, ...[1, 2, 3, 4].map(i => ({ kind: 'role', text: `Note ${i}: the binding is checked again at each start, and a receipt names the role that acted, so two roles on one binding would read as one.`, at: today(11, 24 + i) }))]
    const asking = crewOf(arch({ status: 'waiting', busy: true, composer: 'busy', thread: [...long, card('waiting')] }))
    const bounds = page => page.evaluate(() => {
      const r = el => el.getBoundingClientRect()
      const card = document.querySelector('[data-crew-card=waiting]'), compose = document.querySelector('[data-crew-compose]'), main = document.querySelector('main')
      return { buttons: [...card.querySelectorAll('[data-card-actions] button')].map(b => ({ label: b.textContent.trim(), top: Math.round(r(b).top), bottom: Math.round(r(b).bottom) })),
        composer: Math.round(r(compose).top), view: Math.round(r(main).top) }
    })
    const above = b => b.buttons.length === 2 && b.buttons.every(x => x.top >= b.view && x.bottom <= b.composer)
    for (const theme of ['midnight', 'fieldnotes']) for (const width of [360, 390]) await part(`${theme} ${width} answers`, async () => {
      const { page, context } = await open(browser, { width, height: 844, theme, crew: crewOf(arch({ thread: long })), wait: false })
      await page.waitForSelector('nav li[data-crew-rail=architecture]', { state: 'attached' })
      await visit(page)
      check(`${theme} ${width}: the thread is taller than the window`, await page.evaluate(() => { const m = document.querySelector('main'); return m.scrollHeight > m.clientHeight }), null)
      await page.evaluate(() => { document.querySelector('main').scrollTop = 0 })
      await page.evaluate(v => window.__crew.set(v), asking)
      await page.waitForSelector('[data-crew-card=waiting]')
      await page.waitForTimeout(50)
      let b = await bounds(page)
      check(`${theme} ${width}: on arrival Deny and Allow once are above the composer`, above(b), b)
      check(`${theme} ${width}: and focus stays on the title`, (await focused(page)) === 'h1', await focused(page))
      const parts = await page.evaluate(() => (a => [...[...a.children].map(c => c.tagName), ...[...a.querySelectorAll('[data-crew-state]')].map(c => 'P ' + c.textContent)])(document.querySelector('article[data-crew-page=architecture]')))
      check(`${theme} ${width}: the page has one state line, the new one, and no part twice`,
        parts.filter(x => x.startsWith('P ')).length === 1 && parts.some(x => x.startsWith('P Waiting on you')) && new Set(parts).size === parts.length, parts)
      await shoot(page, `${theme}-${width}-arrived`)
      await page.evaluate(() => { document.querySelector('main').scrollTop = 0 })
      await page.setViewportSize({ width, height: 640 })
      await page.waitForTimeout(100)
      b = await bounds(page)
      check(`${theme} ${width}: after a resize they are above the composer`, above(b), b)
      await visit(page, 'first-mate')
      await visit(page)
      await page.waitForTimeout(50)
      b = await bounds(page)
      check(`${theme} ${width}: shown again, they are above the composer`, above(b), b)
      check(`${theme} ${width}: and focus is on the title`, (await focused(page)) === 'h1', await focused(page))
      await context.close()
    })
    // Below 1024 pt the rail is a drawer: the toggle opens it over the page, and
    // Escape, the scrim, ⌘\ or a pick close it. This is how a person reaches a role there.
    for (const theme of ['midnight', 'fieldnotes']) for (const width of [360, 390]) await part(`${theme} ${width} drawer`, async () => {
      const { page, context } = await open(browser, { width, height: 844, theme, crew: crewOf(states.ready), wait: false })
      await page.waitForSelector('nav li[data-crew-rail=architecture]', { state: 'attached' })
      const toggle = page.locator('[data-rail-toggle]')
      const row = page.locator('nav li[data-crew-rail=architecture]')
      const state = () => page.evaluate(() => ({
        open: document.querySelector('main-host').hasAttribute('data-rail-open'),
        expanded: document.querySelector('[data-rail-toggle]').getAttribute('aria-expanded'),
        inert: document.querySelector('main').inert,
        scrim: !document.querySelector('[data-scrim]').hidden,
      }))
      const shut = s => !s.open && s.expanded === 'false' && !s.inert && !s.scrim
      check(`${theme} ${width}: the rail starts put away, its rows hidden`, shut(await state()) && !(await row.isVisible()), await state())
      await toggle.click()
      let st = await state()
      check(`${theme} ${width}: the toggle opens it over an inert page`, st.open && st.expanded === 'true' && st.inert && st.scrim, st)
      const box = await row.boundingBox()
      check(`${theme} ${width}: the crew rows show inside the window`, !!box && box.x >= 0 && box.x + box.width <= width && box.y + box.height <= 844, box)
      check(`${theme} ${width}: focus goes into the rail`, await page.evaluate(() => !!document.activeElement.closest('nav [role=tree]')), await focused(page))
      await shoot(page, `${theme}-${width}-drawer`)
      await page.keyboard.press('Escape')
      check(`${theme} ${width}: Escape closes it and focus comes back to the toggle`, shut(await state()) && (await focused(page)) === 'button[data-rail-toggle]', [await state(), await focused(page)])
      await toggle.click()
      await page.locator('[data-scrim]').click({ position: { x: width - 8, y: 400 } })
      check(`${theme} ${width}: the scrim closes it`, shut(await state()) && (await focused(page)) === 'button[data-rail-toggle]', [await state(), await focused(page)])
      await page.keyboard.press('Meta+Backslash')
      check(`${theme} ${width}: ⌘\\ opens it`, (await state()).open, await state())
      await page.keyboard.press('Meta+Backslash')
      check(`${theme} ${width}: and closes it`, shut(await state()), await state())
      // By keyboard: down the tree to the role, then Enter.
      await toggle.click()
      for (let i = 0; i < 30; i++) {
        if (await page.evaluate(() => document.activeElement.closest('[data-crew-rail]')?.dataset.crewRail === 'architecture')) break
        await page.keyboard.press('ArrowDown')
      }
      await page.keyboard.press('Enter')
      await page.waitForSelector('section.crew article[data-crew-page=architecture]')
      check(`${theme} ${width}: a role picked by keyboard opens, the drawer closed and the page live`, shut(await state()), await state())
      // By pointer: the toggle, then the row.
      await visit(page, 'first-mate')
      check(`${theme} ${width}: a role picked by pointer opens, the drawer closed`, shut(await state()) && (await page.locator('section.crew article[data-crew-page=first-mate]').count()) === 1, await state())
      await context.close()
    })
    // A request that can't be shown exactly: Allow once is off and looks it, the
    // reason says why, and both answers stay above the composer at 360.
    const longCommand = 'cargo test -p marlotte-engine-api -- --nocapture ' + 'binding_ended_after_restart '.repeat(40)
    const unclear = {
      long: card('waiting', { unclear: 'long', fields: [{ name: 'command', text: longCommand.slice(0, 1200), cut: true }] }),
      field: card('waiting', { unclear: 'field' }),
    }
    for (const theme of ['midnight', 'fieldnotes']) for (const [why, c] of Object.entries(unclear)) await part(`${theme} 360 unclear ${why}`, async () => {
      const { page, context } = await open(browser, { width: 360, height: 844, theme, wait: false,
        crew: crewOf(arch({ status: 'waiting', busy: true, composer: 'busy', thread: [...chat, c] })) })
      await page.waitForSelector('nav li[data-crew-rail=architecture]', { state: 'attached' })
      await visit(page)
      await page.waitForSelector('[data-crew-card=waiting]')
      const deny = page.locator('[data-crew-behavior=deny]'), allow = page.locator('[data-crew-behavior=allow]'); await settled(page)
      check(`${theme} ${why}: Deny is on and Allow once is off`, !(await deny.isDisabled()) && (await allow.isDisabled()), null)
      check(`${theme} ${why}: the card says why`, /so Allow once is off\.$/.test(await page.locator('[data-card-unclear]').innerText()), await page.locator('[data-card-unclear]').innerText())
      const look = () => page.evaluate(() => [...document.querySelectorAll('[data-card-actions] button')].map(b => {
        const c = getComputedStyle(b)
        return { color: c.color, border: c.borderTopColor, background: c.backgroundColor, cursor: c.cursor }
      }))
      const [on, off] = await look()
      check(`${theme} ${why}: Allow once looks off, in ink, rule and pointer, beside Deny`,
        on.color !== off.color && on.border !== off.border && off.cursor === 'default' && on.cursor === 'pointer', { on, off })
      await allow.hover({ force: true })
      const [, hovered] = await look()
      check(`${theme} ${why}: and does not answer the pointer`, JSON.stringify(hovered) === JSON.stringify(off), { off, hovered })
      await page.evaluate(() => { document.querySelector('main').scrollTop = 0 })
      await page.locator('[data-card-actions]').scrollIntoViewIfNeeded()
      const b = await bounds(page)
      check(`${theme} ${why}: both answers are above the composer`, above(b), b)
      await page.mouse.move(0, 0)
      await page.evaluate(() => document.activeElement instanceof HTMLElement && document.activeElement.blur())
      await shoot(page, `${theme}-360-unclear-${why}`)
      await context.close()
    })
    // The exact subject as drawn: code around right-to-left words keeps the
    // request's order, and a long run of spaces takes its room.
    for (const width of [360, 1000]) await part(`exact subject ${width}`, async () => {
      const rtl = "if (role != 'א' && 1 < 2 || 'ב') { grant() }", gap = 'x' + ' '.repeat(300) + 'rm()'
      const { page, context } = await open(browser, { width, height: 844, theme: 'midnight', wait: false,
        crew: crewOf(arch({ status: 'waiting', busy: true, composer: 'busy',
          thread: [card('waiting', { tool: 'Edit', fields: [{ name: 'old_string', prose: true, text: rtl }, { name: 'new_string', prose: true, text: gap }] })] })) })
      await page.waitForSelector('nav li[data-crew-rail=architecture]', { state: 'attached' })
      await visit(page)
      await page.waitForSelector('[data-crew-card=waiting]')
      const drawn = await page.evaluate(() => [...document.querySelectorAll('[data-card-subject]')].map(pre => {
        const walk = document.createTreeWalker(pre, NodeFilter.SHOW_TEXT), out = []
        for (let n; (n = walk.nextNode());) for (let i = 0; i < n.length; i++) {
          const r = document.createRange()
          r.setStart(n, i); r.setEnd(n, i + 1)
          const b = r.getBoundingClientRect()
          out.push({ ch: n.data[i], x: b.left, y: Math.round(b.top + b.height / 2) })
        }
        return { out, line: parseFloat(getComputedStyle(pre).lineHeight), box: pre.getBoundingClientRect().height }
      }))
      const order = drawn[0].out.map((c, i) => ({ ...c, i })).sort((a, b) => Math.abs(a.y - b.y) > drawn[0].line / 2 ? a.y - b.y : a.x - b.x)
      check(`${width}: right-to-left words leave the code in order`, order.map(c => c.ch).join('') === rtl, order.map(c => c.ch).join(''))
      check(`${width}: 300 spaces take more than one line`, drawn[1].box > drawn[1].line * 3, drawn[1].box)
      await context.close()
    })
    // A long file: the question, the path and the answers are all in view, and the content scrolls.
    const text = Array.from({ length: 90 }, (_, i) => `export const line${i} = ${i}\\n\n`).join('')
    const file = { name: 'file_path', text: '/Users/me/marlotte/crates/marlotte-engine-api/src/ԁеѵ/binding.rs', mark: true }
    const tall = {
      write: { tool: 'Write', reason: undefined, fields: [file, { name: 'content', prose: true, text }] },
      edit: { tool: 'Edit', reason: undefined, fields: [file, { name: 'old_string', prose: true, text }, { name: 'new_string', prose: true, text }] },
      command: { fields: [{ name: 'command', mark: true, text: 'mv אלף בית && cat /ԁеѵ/x a∖n a\u00a0b' }], reason: 'Привет, \\u{202E}שלום' },
    }
    for (const [width, height] of [[1440, 900], [390, 844], [1440, 600], [390, 600]]) for (const [name, extra] of Object.entries(tall)) await part(`tall ${name} ${width}x${height}`, async () => {
      const { page, context } = await open(browser, { width, height, wait: false,
        crew: crewOf(arch({ status: 'waiting', busy: true, composer: 'busy', thread: [...long, card('waiting', extra)] })) })
      await page.waitForSelector('nav li[data-crew-rail=architecture]', { state: 'attached' })
      await visit(page)
      await page.waitForTimeout(50); await settled(page)
      const b = await bounds(page)
      const got = await page.evaluate(() => {
        const card = document.querySelector('[data-crew-card=waiting]'), r = el => el.getBoundingClientRect(), pres = [...card.querySelectorAll('pre')]
        return { question: r(card.querySelector('[data-card-question]')).top, first: r(pres[0]).top, scrolls: pres.at(-1).scrollHeight > pres.at(-1).clientHeight + 1,
          words: [...card.querySelectorAll('pre bdi')].map(x => r(x).left), marks: [...card.querySelectorAll('mark')].map(x => r(x).width) }
      })
      check(`${width}x${height} ${name}: the question, the first field and both answers are in view`, above(b) && !(await page.locator('[data-crew-behavior=allow]').isDisabled()) && got.question >= b.view && got.first >= b.view, { b, got })
      check(`${width} ${name}: every marked character takes room`, got.marks.length > 0 && got.marks.every(w => w >= 4), got.marks)
      if (name === 'command') check(`${width}: right-to-left names keep their order`, got.words.length === 2 && got.words[0] < got.words[1], got.words)
      else {
        check(`${width} ${name}: the content scrolls by itself`, got.scrolls, got)
        const last = page.locator('[data-crew-card=waiting] pre').last()
        await page.locator('[data-crew-behavior=deny]').focus()
        await page.keyboard.press('Shift+Tab')
        await page.keyboard.press('End')
        await page.waitForTimeout(300)
        check(`${width} ${name}: and by keyboard`, await last.evaluate(el => el.scrollTop > 0), await focused(page))
        await last.evaluate(el => { el.scrollTop = 0 })
      }
      await shoot(page, `midnight-${width}x${height}-tall-${name}`)
      await context.close()
    })
    // What the protocol spells for a padded command shows its end; one still too long
    // for the window opens at its question, with Allow once off until its end is in view.
    const { shown } = require('../../desktop/first-mate-protocol.cjs')
    const tail = '; rm -rf ~/Documents'
    const boxed = shown('ls' + ' '.repeat(3000) + tail, 'prose')
    check('padded content shows its end', boxed.length < 60 && boxed.endsWith(tail), boxed)
    const commands = { spaces: ' '.repeat(3000), breaks: '\n'.repeat(60), tabs: '\t'.repeat(1500), words: ' # ' + 'x '.repeat(1900) }
    for (const [width, height] of [[1440, 900], [390, 600]]) for (const [name, pad] of Object.entries(commands)) await part(`padded ${name} ${width}`, async () => {
      const crew = crewOf(arch({ status: 'waiting', busy: true, composer: 'busy',
        thread: [...long, card('waiting', { fields: [{ name: 'command', text: shown('cargo test' + pad + tail) }] })] }))
      const { page, context } = await open(browser, { width, height, wait: false, crew })
      await page.waitForSelector('nav li[data-crew-rail=architecture]', { state: 'attached' })
      await visit(page)
      await page.waitForTimeout(100); await settled(page)
      const allow = page.locator('[data-crew-behavior=allow]'), deny = page.locator('[data-crew-behavior=deny]')
      const look = () => page.evaluate(() => {
        const pre = document.querySelector('[data-crew-card=waiting] pre'), r = document.createRange()
        r.setStart(pre.lastChild, pre.lastChild.length - 1); r.setEnd(pre.lastChild, pre.lastChild.length)
        return { end: r.getBoundingClientRect().bottom, question: document.querySelector('[data-crew-card=waiting] [data-card-question]').getBoundingClientRect().top,
          view: document.querySelector('main').getBoundingClientRect().top, floor: document.querySelector('[data-crew-compose]').getBoundingClientRect().top, inner: pre.scrollHeight - pre.clientHeight }
      })
      let at = await look()
      const seen = at.end <= at.floor
      check(`${width} ${name}: it opens at its question, and nothing of it is boxed away`, at.question >= at.view && at.question < at.floor && at.inner <= 1, at)
      check(`${width} ${name}: Allow once is on only if the end shows`, (await allow.isDisabled()) === !seen && !(await deny.isDisabled()), at)
      if (name !== 'words') check(`${width} ${name}: the end shows`, seen, at)
      if (width === 390 && name === 'words') {
        check('the long command does not fit', !seen, at)
        await shoot(page, 'midnight-390x600-unread')
        await page.evaluate(v => window.__crew.set(v), { ...crew })
        await page.waitForTimeout(50)
        check('a redraw does not turn it on', await allow.isDisabled(), null)
        const hint = () => page.locator('[data-crew-compose] textarea').getAttribute('placeholder')
        check('the composer says to read to the end', await hint() === 'Read to the end of the request to answer', await hint())
        await page.evaluate(() => { document.querySelector('main').scrollTop += 100 })
        await page.waitForTimeout(50)
        check('nor does part of the way', await allow.isDisabled(), await look())
        await page.evaluate(() => { document.querySelector('main').scrollTop = 1e6 })
        await page.waitForTimeout(50); await settled(page)
        at = await look()
        check('at its end Allow once turns on', at.end <= at.floor && !(await allow.isDisabled()), at)
        check('and the composer asks for the answer', await hint() === 'Answer the request above first', await hint())
        await page.evaluate(() => { document.querySelector('main').scrollTop = 0 })
        await page.waitForTimeout(50); await settled(page)
        check('and stays on', !(await allow.isDisabled()), null)
      }
      await context.close()
    })
    // Marks for blanks: dim line breaks, tabs with room, counted runs marked. What is
    // copied is what is shown (Chromium leaves off a last line feed, marks or not), and text that spells a mark is drawn as text.
    const makefile = 'BIN := bin/marlotte\n\nbuild:\n\tcargo build --release\n\tcp target/release/marlotte $(BIN)\n\ntest: build\n\tcargo test -p marlotte-engine\n'
    const forged = 'printf "a\\n\\tb" \\\\{3,000 spaces} \\{3,000 spaces} <mark>x</mark> \\\\\n\tend'
    const spelled = {
      file: ['Write', 'content', makefile, { breaks: 8, tabs: 3, marks: 0 }],
      padded: ['Bash', 'command', 'cargo test' + commands.spaces + tail, { breaks: 0, tabs: 0, marks: 1 }],
      forged: ['Bash', 'command', forged, { breaks: 1, tabs: 1, marks: 0 }],
    }
    for (const theme of ['midnight', 'fieldnotes']) for (const [name, [tool, field, source, want]] of Object.entries(spelled)) await part(`${theme} spelled ${name}`, async () => {
      const text = shown(source, field === 'content' ? 'prose' : 'text')
      const fields = [...(tool === 'Write' ? [{ name: 'file_path', text: '/Users/me/marlotte/Makefile' }] : []), { name: field, text, ...(field === 'content' ? { prose: true } : {}) }]
      const { page, context } = await open(browser, { theme, wait: false, crew: crewOf(arch({ status: 'waiting', busy: true, composer: 'busy',
        thread: [...chat, card('waiting', { tool, reason: undefined, fields })] })) })
      await page.waitForSelector('nav li[data-crew-rail=architecture]', { state: 'attached' })
      await visit(page)
      await page.waitForTimeout(50)
      const got = await page.evaluate(() => {
        const pre = [...document.querySelectorAll('[data-crew-card=waiting] pre')].at(-1), all = q => [...pre.querySelectorAll(q)]
        const ink = getComputedStyle(pre).color, breaks = all('[data-card-escape=""]'), tabs = all('[data-card-escape=tab]')
        const probe = document.createElement('span'); probe.style.cssText = 'display:inline-block;width:4ch'; pre.append(probe)
        const four = probe.getBoundingClientRect().width; probe.remove()
        const seen = { breaks: breaks.length, tabs: tabs.length, marks: all('mark').length,
          dim: [...breaks, ...tabs].every(x => getComputedStyle(x).color !== ink), room: tabs.every(x => x.getBoundingClientRect().width >= four - .1) }
        const copy = () => { getSelection().selectAllChildren(pre); const s = getSelection().toString(); getSelection().removeAllRanges(); return s }
        const copied = copy(), html = pre.innerHTML
        pre.textContent = pre.textContent
        const bare = copy()
        pre.innerHTML = html
        return { ...seen, copied, bare }
      })
      check(`${theme} ${name}: only real blanks are drawn as marks`, ['breaks', 'tabs', 'marks'].every(k => got[k] === want[k]) && got.dim && got.room, got)
      check(`${theme} ${name}: a copy is what the card shows`, got.copied === got.bare && got.copied === text.replace(/\n$/, ''), [got.copied, text])
      await shoot(page, `${theme}-spelled-${name}`)
      await context.close()
    })
    // Around the height of the window, a card shown again still has its question in view.
    await part('nearly as tall', async () => {
      const at = n => crewOf(arch({ status: 'waiting', busy: true, composer: 'busy',
        thread: [...long, card('waiting', { id: 'near' + n, fields: [{ name: 'command', text: Array(n).fill('ls').join('\\n\n') }] })] }))
      const { page, context } = await open(browser, { width: 390, height: 600, wait: false, crew: at(8) })
      await page.waitForSelector('nav li[data-crew-rail=architecture]', { state: 'attached' })
      const cut = []
      for (let n = 8; n <= 20; n++) {
        await page.evaluate(v => window.__crew.set(v), at(n))
        await visit(page, 'first-mate')
        await visit(page)
        await page.waitForTimeout(50)
        const d = await page.evaluate(() => document.querySelector('[data-crew-card=waiting] [data-card-question]').getBoundingClientRect().top - document.querySelector('main').getBoundingClientRect().top)
        if (d < 0) cut.push([n, Math.round(d)])
      }
      check('a card about as tall as the window keeps its question in view', !cut.length, cut)
      await context.close()
    })
    await part('Resized from 1440', async () => {
      const { page, context } = await open(browser, { crew: asking })
      await visit(page)
      await page.setViewportSize({ width: 390, height: 844 })
      await page.waitForTimeout(100)
      const b = await bounds(page)
      check('narrowed from 1440 to 390, the answers are above the composer', above(b), b)
      await context.close()
    })

    // A host slow to take a message: words typed meanwhile, here or after a switch, stay.
    await part('Delayed send', async () => {
      const { page, context } = await open(browser, { crew: crewOf(states.ready), delay: 600 })
      await visit(page)
      const field = page.locator('textarea[data-crew-composer=architecture]')
      await field.fill('First')
      await field.press('Enter')
      await field.fill('Second')
      await page.waitForTimeout(800)
      check('newer words typed while a message goes stay in the field', (await field.inputValue()) === 'Second', await field.inputValue())
      await field.fill('Third')
      await field.press('Enter')
      await field.fill('Fourth')
      await visit(page, 'first-mate')
      await page.waitForTimeout(800)
      await visit(page)
      check('and stay after a switch of role', (await page.locator('textarea[data-crew-composer=architecture]').inputValue()) === 'Fourth',
        await page.locator('textarea[data-crew-composer=architecture]').inputValue())
      await page.locator('textarea[data-crew-composer=architecture]').fill('Fifth')
      await page.locator('textarea[data-crew-composer=architecture]').press('Enter')
      await visit(page, 'first-mate')
      await page.waitForTimeout(800)
      await visit(page)
      check('words that went are not put back after a switch', (await page.locator('textarea[data-crew-composer=architecture]').inputValue()) === '',
        await page.locator('textarea[data-crew-composer=architecture]').inputValue())
      // The same words typed again while the first went are a new draft, kept.
      const again = page.locator('textarea[data-crew-composer=architecture]')
      await again.fill('Sixth')
      await again.press('Enter')
      await again.fill('')
      await again.pressSequentially('Sixth')
      await page.waitForTimeout(800)
      check('the same words typed again while they went stay', (await again.inputValue()) === 'Sixth', await again.inputValue())
      await visit(page, 'first-mate')
      await visit(page)
      check('the retyped words stay after a switch of role', (await page.locator('textarea[data-crew-composer=architecture]').inputValue()) === 'Sixth',
        await page.locator('textarea[data-crew-composer=architecture]').inputValue())
      // What is written after the words that are on their way is the next message, with the caret where it was.
      await again.fill('Seventh')
      await again.press('Enter')
      await again.press('End')
      await again.pressSequentially(' and more')
      for (let n = 0; n < 4; n++) await again.press('ArrowLeft')
      await page.waitForTimeout(800)
      check('only what was sent leaves the box, and the caret stays', JSON.stringify(await again.evaluate(x => [x.value, x.selectionStart])) === JSON.stringify([' and more', 5]), await again.evaluate(x => [x.value, x.selectionStart]))
      const sent = (await page.evaluate(() => window.__crew.acts)).map(a => a.text)
      check('each message went once, as typed', JSON.stringify(sent) === JSON.stringify(['First', 'Third', 'Fifth', 'Sixth', 'Seventh']), sent)
      await context.close()
    })

    // Show, Reading and Hide take turns in one place: focus comes back to it, each press
    // names its own showing, and nothing goes out while reading or from a held key.
    await part('Engineer review', async () => {
      const { page, context } = await open(browser, { crew: crewOf(states.resumed), next: {
        'show-reviews': [crewOf({ ...states.resumed, reviews: { state: 'reading', id: 'review-1', items: [] } }), crewOf(states.returned)],
        'hide-reviews': crewOf({ ...states.resumed, reviews: { state: 'ready', id: 'review-2', items: [] } }) } })
      await visit(page, 'first-mate')
      const press = page.locator('[data-crew-reviews] button')
      await press.focus()
      await page.keyboard.press('Enter')
      await page.waitForFunction(() => document.querySelector('[data-crew-reviews] button')?.textContent === 'Reading…')
      check('Reading is disabled', await press.isDisabled(), null)
      await shoot(page, 'midnight-1440-reading')
      await press.evaluate(b => b.click())
      await page.keyboard.press('Enter')
      await page.waitForFunction(() => document.querySelector('[data-crew-reviews] button')?.textContent === 'Hide messages')
      check('the review opens with focus on its button', await press.evaluate(b => b === document.activeElement), await focused(page))
      check('and asked the host once', JSON.stringify(await page.evaluate(() => window.__crew.acts)) === '[{"action":"show-reviews","role":"first-mate","id":"review-1"}]', await page.evaluate(() => window.__crew.acts))
      const gap = await page.locator('[data-crew-gap]').textContent({ timeout: 1500 })
      check('chat history notice distinguishes saved reviews', gap.includes('earlier chat messages') && gap.includes('Saved reviews are separate.'), gap)
      check('its messages stay out of the conversation', (await page.locator('[data-crew-thread] [data-crew-body]').count()) === 2 && (await page.locator('[data-crew-reviews] [data-crew-body]').count()) === 2, null)
      await page.keyboard.down('Enter')
      await page.waitForFunction(() => document.querySelector('[data-crew-reviews] button')?.textContent === 'Show messages')
      await page.keyboard.down('Enter')
      await page.keyboard.up('Enter')
      const asked = (await page.evaluate(() => window.__crew.acts)).slice(1)
      check('Hide goes out once from a held Return, and Show not at all', JSON.stringify(asked) === '[{"action":"hide-reviews","role":"first-mate","id":"review-1"}]', asked)
      check('and focus stays on the button', await press.evaluate(b => b === document.activeElement), await focused(page))
      await context.close()
    })
    // Quit with the crew busy: the sheet names who stops, Cancel first, and focus comes back.
    for (const theme of ['midnight', 'fieldnotes']) await part(`${theme} quit`, async () => {
      const busy = crewOf(states.sent)
      const { page, context } = await open(browser, { theme, crew: busy })
      await visit(page)
      await page.locator('section.crew h1').focus()
      await page.evaluate(() => window.__crew.menu('crew-quit'))
      await page.waitForSelector('dialog.crew-quit[open]')
      const rows = await page.locator('[data-crew-quit-roles] li strong').allInnerTexts()
      check(`${theme}: the sheet lists the busy roles`, JSON.stringify(rows) === JSON.stringify(['Architecture', 'Desktop builder']), rows)
      check(`${theme}: Cancel has focus`, (await focused(page)) === 'button[data-crew-quit-cancel]', await focused(page))
      await shoot(page, `${theme}-1440-quit`)
      await page.keyboard.press('Escape')
      check(`${theme}: Escape closes it and focus comes back`, (await page.locator('dialog.crew-quit[open]').count()) === 0 && (await focused(page)) === 'h1', await focused(page))
      await page.evaluate(() => window.__crew.menu('crew-quit'))
      await page.locator('button[data-crew-quit-confirm]').click()
      check(`${theme}: Stop crew and quit asks the host once`, (await page.evaluate(() => window.__crew.quits)) === 1, null)
      check(`${theme}: and can't be pressed again`, await page.locator('button[data-crew-quit-confirm]').isDisabled(), null)
      await shoot(page, `${theme}-1440-quitsent`)
      await context.close()
    })
    // The allow went from sending to sent before the quit went ahead: the app
    // asks again, and the open sheet now says what a quit would leave unknown.
    await part('Quit asked again', async () => {
      const { page, context } = await open(browser, { crew: crewOf(states.allowing) })
      await page.evaluate(() => window.__crew.menu('crew-quit'))
      await page.waitForSelector('dialog.crew-quit[open]')
      const words = () => page.locator('[data-crew-quit-roles] li small').first().innerText()
      check('the sheet says the allow is still sending', (await words()).startsWith('Sending Allow once'), await words())
      // Confirmed; meanwhile the allow is sent, and the app asks again.
      await page.locator('button[data-crew-quit-confirm]').click()
      await page.evaluate(v => window.__crew.set(v), crewOf(states.sent))
      await page.evaluate(() => window.__crew.menu('crew-quit'))
      await page.waitForFunction(() => document.querySelector('[data-crew-quit-roles] li small')?.textContent.startsWith('Allowed once'))
      check('asked again, it says the allow was sent and not yet confirmed', /not yet confirmed/.test(await words()), await words())
      const confirm = page.locator('button[data-crew-quit-confirm]')
      check('and must be confirmed again', !(await confirm.isDisabled()) && (await confirm.innerText()) === 'Stop crew and quit', await confirm.innerText())
      check('with Cancel focused', (await focused(page)) === 'button[data-crew-quit-cancel]', await focused(page))
      await shoot(page, 'midnight-1440-quitagain')
      await context.close()
    })
  } finally { await browser.close() }
  ended(results.length, results.filter(ok => !ok).length)
})()
