// Development only. The quiz, answered with real keys and presses in headless Chromium against a
// staged renderer. The host is the real desktop/quiz.cjs and sitting.cjs over a stand-in CLI; the preload is a stub.
//
//   B=$(mktemp -d /private/tmp/d21-press-XXXX) && printf '#!/bin/sh\nexit 2\n' > $B/cli && chmod 700 $B $B/cli && mkdir -m 700 $B/home
//   node desktop/package.mjs $B stage test journal $B/cli $B/home
//   node workspace/tools/quiz-press.cjs $B/stage/src [folder for pictures]
//
// Prints one line per check and exits 1 if any fails.
const fs = require('node:fs'), path = require('node:path'), os = require('node:os'), { ended } = require('./ending.cjs')
const home = os.homedir()
const pw = require(process.env.PW_MODULE || home + '/.npm/_npx/9833c18b2d85bc59/node_modules/playwright')
const EXE = home + '/Library/Caches/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-mac-arm64/chrome-headless-shell'
const { quiz, journal, conversation } = require('../../desktop/tests/fixtures/quiz-journal.cjs')
const ORIGIN = 'https://development.test/', [src, shots] = process.argv.slice(2)
if (!src || !fs.existsSync(path.join(src, 'page.js'))) { console.error('usage: quiz-press.cjs <staged src> [folder]'); process.exit(64) }
const results = [], check = (name, ok, seen) => { results.push(!!ok); console.log((ok ? 'PASS ' : 'FAIL ') + name + (ok ? '' : ' — ' + JSON.stringify(seen))) }
const at = '2026-12-23T15:00:00Z', V = 'reminders'

async function start(browser, { width = 1440, theme = 'fieldnotes', offered = quiz, left } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'quiz-press-')), j = journal(dir)
  let page
  if (offered) j.ask(V, offered)
  // Two recorded by a build that kept no proof, and the last held by it.
  if (left) {
    const [one, two, three] = j.entries(), said = ['Everyone with a class', 'On the lock screen']
    j.put([...j.entries(), ...[one, two].map((x, i) => ({ id: 've_old' + i, seq: 4 + i, key: 'desktop-old' + i, voyage: V, kind: 'decision', caller: 'person:owner', supersedes: x.id, body: { question: x.body.question, status: 'resolved', resolution: said[i], source: 'owner in the desktop' } }))])
    fs.writeFileSync(path.join(j.state, 'pending.json'), JSON.stringify({ version: 1, actions: [{ key: 'desktop-left', target: three.id, state: 'refused', reason: 'interrupted', tried: true, at, input: { voyage: V, kind: 'decision', level: 'recorded', supersedes: three.id, body: { question: three.body.question, status: 'resolved', resolution: left, source: 'owner in the desktop' } } }] }), { mode: 0o600 })
  }
  const app = j.start({ slug: V, title: 'Remind students before class', goal: 'Students get a reminder the day before class.', recorded: at }, () => void page?.evaluate(() => window.__changed?.()).catch(() => {})), { host } = app
  // First mate's conversation, as the crew host keeps it.
  const thread = [], converse = () => { const t = conversation(host); t.thread = thread; return t }
  const context = await browser.newContext({ viewport: { width, height: width < 500 ? 844 : 900 }, colorScheme: theme === 'midnight' ? 'dark' : 'light' })
  await context.route('**/*', r => {
    const name = r.request().url().slice(ORIGIN.length) || 'index.html'
    const type = { 'index.html': 'text/html', 'page.js': 'text/javascript', 'theme.css': 'text/css' }[name]
    if (!type) return r.abort()
    r.fulfill({ status: 200, contentType: type + '; charset=utf-8', body: fs.readFileSync(path.join(src, name)) })
  })
  let lost = false
  await context.exposeFunction('__observe', () => ({ journal: { ...app.view(), read: at, omitted: 0, partial: false, ...(lost ? { lost: 'unreachable' } : {}),
    voyages: [{ slug: V, title: 'Remind students before class', status: 'open', recorded: at }] } }))
  await context.exposeFunction('__quiz', async r => {
    if (r.action === 'ask') return host.startQuiz(V)
    if (r.action === 'tell') return host.send(V)
    try { host.act(r, V); await app.idle(); return true } catch { return false }
  })
  // The real preload, so a press goes out only as the app's would.
  await context.addInitScript(({ preload }) => {
    const on = {}, sub = () => () => () => {}, blank = { text: '', start: 0, end: 0 }
    const profile = { schema: 1, revision: 0, application: {}, device: {} }, draft = { schema: 1, revision: 0, place: 'home', home: blank, conversations: blank }
    window.development = { read: async () => ({ profile }), commit: async () => ({ profile }), subscribe: sub(), draft: async () => ({ profile: draft }), displayed: async () => {}, save: async () => ({ profile: draft }),
      follow: sub(), menu: sub(), history: async () => ({ history: '', ship: { id: 'ship', name: 'Studio Bookings', destinations: ['home', 'conversations'], history: '' } }),
      readTurn: async () => undefined, submit: async () => false, interrupt: async () => {}, observe: sub(), ready: () => {} }
    new Function('require', 'process', preload)(() => ({
      contextBridge: { exposeInMainWorld: (name, value) => { if (name === 'offlineVoyage') window.offlineVoyage = value } },
      ipcRenderer: { invoke: async (channel, ...args) => channel === 'operator-read' ? window.__observe() : channel === 'quiz-act' ? window.__quiz(...args) : channel === 'voyage-drafts-keep' ? true : channel === 'voyage-drafts-read' ? { fields: {} } : null, send() {}, on: (name, fn) => { (on[name] ??= []).push(fn) }, removeListener() {} },
    }), { argv: ['--operator-view', '--journal-view', '--journal-only'] })
    window.__changed = () => on['voyage-changed']?.forEach(f => f())
  }, { preload: fs.readFileSync(path.join(src, 'preload.cjs'), 'utf8') })
  page = await context.newPage()
  require('./patient.cjs')(page)
  page.setDefaultTimeout(4000)
  const errors = []
  page.on('pageerror', e => errors.push(String(e)))
  await page.goto(ORIGIN + 'index.html')
  await page.evaluate(t => { document.documentElement.dataset.theme = t }, theme)
  await page.locator('#home-continue').click()
  await page.waitForSelector('[data-journal=ready] >> visible=true')
  return { page, app, j, errors, thread, converse, away: async on => { lost = on; j.mode(on ? 'down' : ''); await page.evaluate(() => window.__changed()) },
    shot: name => shots && page.waitForTimeout(150).then(() => page.screenshot({ path: path.join(shots, name + '.png') })),
    close: async () => { await context.close(); await app.idle(); fs.rmSync(dir, { recursive: true, force: true }) } }
}
const heading = page => page.locator('#quiz-title').textContent()
const tab = (page, name) => page.locator(`[data-voyage-views] [data-view=${name}]`).click()
// What the Voyage's head says waits on him, opened and closed again.
const waiting = async page => { const away = !await page.locator('#voyage-waiting').isVisible(); if (away) await tab(page, 'questions'); await page.locator('#voyage-waiting').click(); const all = await page.locator('[data-module-menu] button').allInnerTexts(); await page.keyboard.press('Escape'); if (away) await tab(page, 'overview'); return all }
const focusId = page => page.evaluate(() => document.activeElement?.id)
const fits = page => page.evaluate(() => document.scrollingElement.scrollWidth <= innerWidth && [...document.querySelectorAll('[data-quiz] *:not(.life, .life *)')].every(x => x.getBoundingClientRect().right <= innerWidth + 1))

;(async () => {
  const browser = await pw.chromium.launch({ executablePath: EXE, headless: true, args: ['--disable-background-networking'] })
  try {
    for (const width of [1440, 390]) for (const theme of ['fieldnotes', 'midnight']) {
      const name = `${width} ${theme}`, file = `${width}-${theme}`, s = await start(browser, { width, theme }), { page } = s, given = () => s.j.entries().filter(x => x.body.status === 'resolved')
      try {
        s.talk = s.converse()
        await page.evaluate(() => document.querySelector('[data-place=home]').click())
        const need = page.locator('[data-home-needs]')
        check(`${name}: Home has one row for the quiz, with its first question`, await need.locator('li').count() === 1 && /First mate has 3 questions[\s\S]*Who should get a reminder/.test(await need.textContent()) && await need.locator('[data-count]').textContent() === '1', await need.textContent())
        await s.shot(file + '-0-home')
        await need.locator('[data-quiz-open]').click()
        check(`${name}: and it opens the quiz there`, await heading(page) === 'Who should get a reminder?')
        check(`${name}: with one main button`, await page.locator('[data-journal=ready] button.primary >> visible=true').count() === 1)
        await tab(page, 'overview')
        await s.shot(file + '-0-voyage')
        check(`${name}: the Voyage doesn’t say nothing needs you`, !/Nothing needs you/.test(await page.locator('[data-view=overview], [data-journal=ready]').first().textContent()))
        // One thing that waits, on Questions, whatever the number of its questions.
        const mark = await page.locator('[data-voyage-views] [data-waits]').evaluateAll(all => all.map(x => x.closest('[data-view]').dataset.view + ' ' + x.textContent))
        check(`${name}: it waits once, on Questions`, mark.join() === 'questions 1 needs you' && !await page.locator('#voyage-waiting').isVisible() && await page.locator('.journey [data-waiting] [data-count]').first().innerText() === '1', mark)
        const said = await waiting(page)
        check(`${name}: and the head names it`, said.join() === 'Go through them,First mate has 3 questions', said)
        await page.locator('.journey [data-needs] #open-quiz').click()
        check(`${name}: the quiz opens on its first question, with focus there`, await heading(page) === 'Who should get a reminder?' && await focusId(page) === 'quiz-title', await focusId(page))
        check(`${name}: nothing is chosen until the owner chooses`, await page.locator('[data-quiz-form] input:checked').count() === 0)
        await page.mouse.move(0, 0)
        await s.shot(file + '-1-question')
        await page.keyboard.press('Meta+Enter')
        check(`${name}: nothing chosen says so and moves nowhere`, /Choose one/.test(await page.locator('#quiz-said').textContent()) && await heading(page) === 'Who should get a reminder?')
        // By keys: down from the question into its choices, then ⌘↵.
        await page.locator('#quiz-title').focus()
        await page.keyboard.press('ArrowDown'); await page.keyboard.press('Space')
        await s.shot(file + '-1b-keys')
        const ring = () => page.locator('[data-quiz-choice]:has(:checked)').evaluate(x => getComputedStyle(x).outlineStyle)
        check(`${name}: the keyboard’s place has a ring`, await ring() === 'solid', await ring())
        await page.locator('[data-quiz-choice]').first().click()
        check(`${name}: a pointer’s choice has none`, await ring() === 'none', await ring())
        check(`${name}: nothing runs past the edge`, await fits(page))
        await page.keyboard.press('Meta+Enter')
        await page.waitForFunction(() => document.querySelector('#quiz-title')?.textContent === 'How should it arrive?')
        check(`${name}: ⌘↵ goes to the next question and focuses it`, await focusId(page) === 'quiz-title', await focusId(page))
        // Typed before they look, it goes in this question's box and answers nothing.
        await page.keyboard.press('Space'); await page.keyboard.type('Quietly, please')
        check(`${name}: typed on the question, words go in its box`, await page.locator('[data-quiz-form] textarea').inputValue() === 'Quietly, please' && await page.evaluate(() => document.activeElement.tagName) === 'TEXTAREA' && await page.locator('[data-quiz-form] input:checked').count() === 0 && await heading(page) === 'How should it arrive?')
        await page.locator('[data-quiz-form] textarea').fill('')
        // A choice and words with it, by pointer and typing.
        await page.locator('[data-quiz-choice]').nth(2).click()
        await page.locator('[data-quiz-form] textarea').click()
        await page.keyboard.type('Once a day at most')
        check(`${name}: a choice and words are both kept`, await page.locator('[data-quiz-form] input:checked').count() === 1 && /Your words are added as a note/.test(await page.locator('[data-quiz-form] [data-both]').textContent()))
        await s.shot(file + '-2-words')
        await page.locator('[data-words-only]').click()
        check(`${name}: or only the words`, await page.locator('[data-quiz-form] input:checked').count() === 0 && await page.locator('[data-quiz-form] textarea').inputValue() === 'Once a day at most')
        await page.locator('[data-quiz-choice]').nth(2).click()
        await page.locator('[data-quiz-back]').click()
        check(`${name}: Back shows the earlier answer still chosen`, await heading(page) === 'Who should get a reminder?' && await page.locator('[data-quiz-form] input').first().isChecked())
        await page.keyboard.press('Meta+Enter')
        await page.waitForFunction(() => document.querySelector('#quiz-title')?.textContent === 'How should it arrive?')
        check(`${name}: words typed before Back are still there`, await page.locator('[data-quiz-form] textarea').inputValue() === 'Once a day at most' && await page.locator('[data-quiz-form] input').nth(2).isChecked(), await page.locator('[data-quiz-form] textarea').inputValue())
        await page.locator('[data-quiz-answer]').click()
        await page.waitForFunction(() => document.querySelector('#quiz-title')?.textContent.startsWith('Which'))
        await s.shot(file + '-3-several')
        await page.locator('[data-quiz-skip]').click()
        await page.waitForFunction(() => document.querySelector('#quiz-title')?.textContent === 'Your answers')
        await s.app.idle(); await page.waitForTimeout(400)
        check(`${name}: two answers are recorded once and the skip isn’t`, given().length === 2 && given()[1].body.resolution === 'By email\nOnce a day at most', s.j.entries())
        check(`${name}: the summary says where they are`, /Your 2 decisions are recorded in Remind.*First mate has them/.test(await page.locator('[data-quiz-note]').textContent()) && await fits(page))
        await s.shot(file + '-4-summary')
        check(`${name}: First mate is sent the answers once, the skip among them`, s.thread.length === 1 && /Everyone with a class[\s\S]*By email[^\n]*\nOnce a day at most[\s\S]*Skipped\. You recommended: Weekly classes/.test(s.thread[0].text), s.thread)
        await page.locator('[data-quiz-go="0"]').click()
        await page.locator('[data-quiz-choice]').nth(1).click()
        await page.locator('[data-quiz-cancel]').click()
        await page.locator('[data-quiz-go="0"]').click()
        check(`${name}: Cancel leaves the answer as it was`, await page.locator('[data-quiz-form] input').first().isChecked())
        await s.away(true)
        await page.locator('[data-quiz-choice]').nth(1).click()
        await page.locator('[data-quiz-answer]').click()
        await page.waitForFunction(() => document.querySelector('[data-quiz-state=waiting]'))
        check(`${name}: away from the Engine it says the change isn’t recorded yet`, given().length === 2)
        await s.shot(file + '-5-away')
        await s.away(false)
        await s.app.resume(); await page.waitForTimeout(400) // what is on its way in is drawn again once it is there
        const [first, , changed] = given()
        check(`${name}: back again, the change supersedes the first answer`, given().length === 3 && changed.supersedes === first.id && changed.body.resolution === 'Only people who ask for one' && await page.locator('[data-quiz-state]').count() === 0, s.j.entries())
        await page.waitForFunction(() => /First mate has them/.test(document.querySelector('[data-quiz-note]')?.textContent))
        check(`${name}: a change goes to First mate by itself, alone, with the old answer`, s.thread.length === 2 && /changed an answer[\s\S]*Before: Everyone with a class\nNow: Only people who ask for one$/.test(s.thread[1].text), s.thread)
        const skipped = page.locator('[data-quiz-group]')
        check(`${name}: one he skipped is still open there`, /Skipped, still open[^]*Which classes[^]*Answer/.test(await skipped.textContent()), await skipped.textContent())
        await tab(page, 'overview')
        const left = await waiting(page)
        check(`${name}: and the Voyage says that one is left, once`, left.join() === 'Go through them,1 question left from First mate' && await page.locator('[data-need]').evaluateAll(a => a.map(x => x.dataset.need).join()) === 'quiz', left)
        const under = (a, b) => page.evaluate(([a, b]) => { const [x, y] = [a, b].map(q => document.querySelector(q)?.getBoundingClientRect()); return !!x && !!y && y.top >= x.bottom - 1 }, [a, b])
        check(`${name}: Decided puts what a question says more under it`, await under('[data-ruling]:has([data-about]) strong', '[data-ruling] [data-about]'))
        await s.shot(file + '-6-open')
        // From written words to a choice: only the choice, unless he keeps the words.
        await page.locator('[data-ruling] [data-open-quiz="1"]').click()
        await page.locator('[data-quiz-choice]').nth(0).click()
        await page.locator('[data-words-only]').click()
        await page.locator('[data-quiz-answer]').click()
        await page.locator('[data-quiz-go="1"]').click()
        await page.locator('[data-quiz-choice]').nth(0).click()
        const words = page.locator('[data-quiz-form] textarea')
        check(`${name}: a choice over an answer in words takes their place and says so`, await words.inputValue() === '' && /left out/.test(await page.locator('[data-both]').textContent()))
        await s.shot(file + '-7-left-out')
        await page.locator('[data-words-back]').click()
        check(`${name}: with the words there to put back`, await words.inputValue() === 'Once a day at most' && /added as a note/.test(await page.locator('[data-both]').textContent()))
        await page.locator('[data-quiz-choice]').nth(1).click()
        check(`${name}: and kept through another choice`, await words.inputValue() === 'Once a day at most')
        await page.locator('[data-words-only]').click()
        await page.locator('[data-quiz-choice]').nth(0).click()
        await page.evaluate(() => window.__changed()); await page.waitForTimeout(100)
        check(`${name}: a refresh keeps the words out and the offer there`, await words.inputValue() === '' && await page.locator('[data-words-back]').isVisible())
        // The plan was made with that answer, and he approved it.
        const put = (kind, body, more) => { const all = s.j.entries(), n = all.length + 1; s.j.put([...all, { id: 've_' + n, seq: n, key: 'k' + n, voyage: V, kind, level: 'recorded', caller: 'agent:first-mate@marlotte', body, ...more }]); return 've_' + n }
        // The plan says how its own approval stands, so Decided holds the three answers and one more.
        put('decision', { question: 'Who writes the words?', status: 'resolved', resolution: 'First mate' }, { caller: 'person:owner' })
        const plan = put('plan', { revision: 1, steps: [{ id: 's1', title: 'Send it', status: 'waiting' }] })
        put('decision', { question: 'Approve this plan?', options: ['Approve', 'Ask for changes'], status: 'requested', waiting_on: 'owner' }, { refs: [{ kind: 'url', id: plan }] })
        await s.app.idle(); s.app.host.act({ action: 'approve', question: plan }, V); await s.app.idle(); await s.app.idle(); await page.evaluate(() => window.__changed()); await page.waitForTimeout(100)
        check(`${name}: beside Save it says the plan was approved with the old answer`, /You approved the plan with your old answer\. First mate will check which steps a change affects\./.test(await page.locator('[data-quiz-plan]').textContent()) && await fits(page))
        await s.shot(file + '-8-plan')
        await page.locator('[data-quiz-answer]').click()
        await page.waitForFunction(() => /hasn’t changed the plan since/.test(document.querySelector('[data-quiz-note]')?.textContent))
        check(`${name}: what is recorded is what the screen showed`, given().at(-1).body.resolution === 'On the lock screen', given().at(-1).body)
        check(`${name}: and First mate is asked to hold only what it affects`, /I approved the plan with the old answer\..*Put only those on hold/.test(s.thread.at(-1).text), s.thread.at(-1))
        // One that can't go stays with him, on Home and the Voyage.
        s.talk.takes = false
        await page.locator('[data-quiz-go="2"]').click()
        await page.locator('[data-quiz-choice]').first().click(); await page.locator('[data-quiz-answer]').click()
        await page.waitForFunction(() => /doesn’t have your new answer yet/.test(document.querySelector('[data-quiz-note]')?.textContent))
        check(`${name}: an answer that didn’t go isn’t called settled`, await heading(page) === 'Your answers')
        await page.locator('[data-quiz-foot] [data-quiz-plan-first]').click()
        check(`${name}: Read the plan opens Plan`, await page.locator('section[data-view=plan]').count() === 1)
        const unsent = await waiting(page)
        check(`${name}: the Voyage says so`, unsent.includes('First mate doesn’t have all your answers'), unsent)
        await tab(page, 'questions')
        check(`${name}: with Send in Questions`, await page.locator('[data-quiz] [data-quiz-tell]').isVisible())
        await s.shot(file + '-9-unsent')
        await page.evaluate(() => document.querySelector('[data-place=home]').click())
        check(`${name}: and so does Home`, /First mate doesn’t have all your answers/.test(await page.locator('[data-home-needs]').textContent()), await page.locator('[data-home-needs]').textContent().catch(() => ''))
        await page.locator('[data-home-needs] [data-quiz-open]').click()
        s.talk.takes = true
        await page.locator('[data-quiz-tell]').click()
        await page.waitForFunction(() => /First mate has them/.test(document.querySelector('[data-quiz-note]')?.textContent))
        await tab(page, 'overview')
        check(`${name}: finished, its answers are only under Decided, each with Change`, await page.locator('[data-quiz]').count() === 0 && await page.locator('[data-ruling] [data-open-quiz]').count() === 3)
        check(`${name}: older decisions are under Marlotte’s own fold`, await page.locator('[data-decided] details[data-fold]').count() === 1 && await page.locator('[data-decided] summary').evaluate(x => getComputedStyle(x).listStyleType) === 'none')
        await page.locator('[data-decided] summary').click(); await page.waitForTimeout(300)
        await page.locator('[data-decided]').scrollIntoViewIfNeeded()
        await s.shot(file + '-10-decided')
        check(`${name}: no errors`, !s.errors.length, s.errors)
      } catch (error) { check(name + ': could not go on', false, error.message.split('\n').slice(0, 9)) }
      await s.close()
    }
    // The plan's approval: in the plan, and in Home's one row.
    for (const width of [1440, 390]) for (const theme of ['fieldnotes', 'midnight']) {
      const name = `${width} ${theme}: plan`, file = `${width}-${theme}-plan`, s = await start(browser, { width, theme, offered: null }), { page } = s
      const redraw = async () => { await s.app.idle(); await page.evaluate(() => window.__changed()); await page.waitForTimeout(200) }
      const box = page.locator('[data-approve]'), given = () => s.j.entries().filter(x => x.body.status === 'resolved')
      const home = () => page.evaluate(() => document.querySelector('[data-place=home]').click())
      try {
        s.talk = s.converse()
        s.j.plan(V, [{ title: 'Send it to the lock screen', outcome: 'It shows on a phone.', role: 'engineer' }, 'Write the message']); await redraw()
        await home()
        const need = page.locator('[data-home-needs]')
        check(`${name}: Home has one row for it`, await need.locator('li').count() === 1 && /A plan to approve/.test(await need.textContent()), await need.textContent())
        await s.shot(file + '-0-home')
        await need.locator('[data-quiz-open]').click()
        await box.waitFor()
        await page.waitForTimeout(300)
        check(`${name}: it opens on the question, with focus there`, await focusId(page) === 'approve-title', await focusId(page))
        check(`${name}: and all of it is in view`, await box.evaluate(x => { const r = x.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight }), await box.evaluate(x => x.getBoundingClientRect().toJSON()))
        check(`${name}: with one main button, and no second card for it`, await page.locator('[data-journal=ready] button.primary >> visible=true').count() === 1 && (await page.locator('main').innerText()).split('Approve this plan?').length === 2, await page.locator('main').innerText())
        check(`${name}: it says what starts and who does it`, /Approve this plan\?\s*2 steps\. Engineer starts step 1, “Send it to the lock screen”, when you approve\./.test(await box.textContent()), await box.textContent())
        await s.shot(file + '-1-approve')
        // It changes while they read.
        s.j.plan(V, ['Send it by email', 'Write the message'], { over: true }); await redraw()
        check(`${name}: a plan that changed can’t be approved until they have seen what changed`, await page.locator('[data-approve-yes]').count() === 0 && /This plan changed since you last looked/.test(await box.textContent()), await box.textContent())
        await s.shot(file + '-2-changed')
        await page.locator('[data-approve-see]').click()
        check(`${name}: then it shows that, and asks`, /What changed:\s*Changed Send it by email\s*Was: Send it to the lock screen[^]*Approve this plan\?\s*2 steps\. Step 1, “Send it by email”, starts when you approve\./.test(await box.textContent()) && await page.locator('[data-approve-yes]').isVisible() && await focusId(page) === 'approve-title', await box.textContent())
        await s.shot(file + '-3-what-changed')
        await page.locator('[data-approve-change]').click()
        await page.locator('[data-approve-send]').click()
        check(`${name}: asking for changes needs words`, /Say what should change/.test(await box.textContent()) && !given().length)
        await page.keyboard.type('Use both.')
        await redraw()
        check(`${name}: words being written outlast a redraw`, await page.locator('[data-approve-form] textarea').inputValue() === 'Use both.')
        await s.shot(file + '-4-ask-for-changes')
        await page.keyboard.press('Meta+Enter')
        await page.waitForFunction(() => /You asked for changes[^]*First mate has it/.test(document.querySelector('[data-approve]')?.textContent))
        check(`${name}: they go to First mate as written, once`, s.talk.thread.length === 1 && s.talk.thread[0].text.endsWith('\n\nUse both.') && given()[0]?.body.resolution === 'Ask for changes\nUse both.', s.talk.thread)
        await s.shot(file + '-5-asked')
        s.j.plan(V, ['Send it by email', 'Write the message in both languages']); await redraw()
        // A press meant for what stood there before.
        const early = await page.locator('[data-approve-yes]').boundingBox(), spot = [early.x + early.width / 2, early.y + early.height / 2]
        const landed = await page.evaluate(([x, y]) => !!document.elementFromPoint(x, y)?.closest('[data-approve-yes]'), spot)
        await page.mouse.click(...spot); await page.waitForTimeout(150)
        check(`${name}: a press as Approve arrives on the Voyage’s own page approves nothing`, landed && given().length === 1, [landed, given().length])
        await page.locator('[data-approve-yes]').click()
        await box.waitFor({ state: 'detached' })
        check(`${name}: approved, the focus stays in the Voyage`, await page.evaluate(() => document.activeElement !== document.body && !!document.activeElement.querySelector('[data-view=plan]')), await page.evaluate(() => document.activeElement.outerHTML.slice(0, 80)))
        await tab(page, 'overview')
        await page.waitForFunction(() => /You approved this plan/.test(document.querySelector('[data-decided]')?.textContent))
        const page_ = async () => (await page.locator('main').innerText())
        check(`${name}: approved, once, First mate has it, and only Decided says so`, given().length === 2 && s.talk.thread.length === 2 && await box.count() === 0 && (await page_()).split(/approved this plan/i).length === 2 && !/Approve this plan\?|Recorded/.test(await page_()), await page_())
        await s.shot(file + '-6-approved')
        // The engineer rewrites a step he approved, and asks nothing.
        s.j.plan(V, ['Delete everything', 'Write the message in both languages'], { ask: false }); await redraw(); await tab(page, 'plan')
        check(`${name}: a rewrite after that isn’t called approved, shows both wordings, and says that it hasn’t started`, /You approved an earlier version\. This is what’s different:\s*Changed Delete everything\s*Was: Send it by email\s*None of this has started\.\s*Approve these changes\?/.test(await box.textContent()) && !/You approved this plan/.test(await box.textContent()) && await page.locator('[data-approve-yes]').isVisible() && await page.locator('[data-approve-change]').isVisible(), await box.textContent())
        check(`${name}: and nothing beside it says that nothing is needed`, !/Nothing needs you|· Recorded|approved this plan/.test(await page_()), await page_())
        await s.shot(file + '-7-rewritten')
        await page.locator('[data-approve-yes]').click()
        await box.waitFor({ state: 'detached' })
        await home()
        check(`${name}: and Home is quiet`, !await page.locator('[data-home-needs] li >> visible=true').count())
        check(`${name}: nothing runs past the edge`, await page.evaluate(() => document.scrollingElement.scrollWidth <= innerWidth))
        check(`${name}: no errors`, !s.errors.length, s.errors)
      } catch (error) { check(name + ': could not go on', false, error.message.split('\n').slice(0, 9)); await s.shot(file + '-failed') }
      await s.close()
    }
    // What comes after the quiz: the plan being made, then there to read, with what he skipped still said to be open.
    for (const width of [1440, 390]) for (const theme of ['fieldnotes', 'midnight']) {
      const name = `${width} ${theme}: after`, file = `${width}-${theme}-after`, s = await start(browser, { width, theme }), { page } = s
      const redraw = async () => { await s.app.idle(); await page.evaluate(() => window.__changed()); await page.waitForTimeout(200) }
      const next = page.locator('[data-quiz-next]'), foot = page.locator('[data-quiz-foot] .primary')
      try {
        s.talk = s.converse()
        await tab(page, 'questions')
        for (const at of ['1 of 3', '2 of 3']) {
          await page.locator('[data-quiz-count]', { hasText: at }).waitFor()
          await page.locator('[data-quiz-choice]').first().click(); await page.locator('[data-quiz-answer]').click()
        }
        await page.locator('[data-quiz-count]', { hasText: '3 of 3' }).waitFor()
        s.talk.working = true
        await page.locator('[data-quiz-skip]').click(); await redraw()
        check(`${name}: it says that First mate has his answers in hand`, await next.textContent() === 'First mate is reading your answers now.', await next.textContent())
        const making = { kind: 'tool', name: 'mcp__marlotte__voyage_plan', input: { voyage: V }, running: true }
        s.talk.thread.push(making); await redraw()
        check(`${name}: and that a plan is coming once it writes one`, await next.textContent() === 'First mate is writing your plan now.', await next.textContent())
        making.running = false; making.error = true
        await s.shot(file + '-1-coming')
        s.talk.working = false; await redraw()
        check(`${name}: and only then`, await next.textContent() === 'There’s no plan yet.', await next.textContent())
        s.j.plan(V, [{ title: 'Show it on the lock screen', outcome: 'It shows on a phone.', role: 'engineer' }, { title: 'Write the message', outcome: 'You can read it.', role: 'first-mate' }]); await redraw()
        check(`${name}: the plan opens in its own tab when it arrives`, await page.locator('[data-voyage-views] [data-view=plan][aria-current=page]').count() === 1 && await page.locator('[data-approve-yes]').isVisible())
        await tab(page, 'questions')
        check(`${name}: and from his answers it is one press away`, await next.textContent() === 'Your plan is ready.' && await foot.textContent() === 'Read the plan' && await foot.count() === 1, await next.textContent())
        await s.shot(file + '-2-ready')
        await foot.click(); await page.locator('[data-approve]').waitFor(); await page.waitForTimeout(300)
        const box = await page.locator('[data-approve]').textContent()
        check(`${name}: it opens on the question, which names what he skipped`, /You skipped “Which classes should send one first\?” First mate recommended “Weekly classes”\./.test(box) && await focusId(page) === 'approve-title', box)
        const rows = () => page.locator('[data-plan] article[data-step]').allTextContents()
        check(`${name}: each step says what he gets and who does it`, /Engineer\s*It shows on a phone\./.test((await rows())[0]) && /First mate\s*You can read it\./.test((await rows())[1]), await rows())
        await s.shot(file + '-3-plan')
        await page.locator('[data-approve-change]').click(); await page.keyboard.type('Why the lock screen?'); await page.locator('[data-approve-send]').click()
        await page.waitForFunction(() => /First mate has it/.test(document.querySelector('[data-approve]')?.textContent))
        check(`${name}: after a question about the plan it can still be approved as it is`, await page.locator('[data-approve-yes]').textContent() === 'Approve as it is' && !await page.locator('[data-approve] .primary').count(), await page.locator('[data-approve]').textContent())
        await s.shot(file + '-3b-anyway')
        await page.locator('[data-approve-yes]').click(); await page.locator('[data-approve]').waitFor({ state: 'detached' })
        check(`${name}: and still says what he gets and who does it once approved`, /Engineer\s*It shows on a phone\./.test((await rows())[0]) && /First mate\s*You can read it\./.test((await rows())[1]) && !(await rows()).some(r => /Reported by|(It shows on a phone)[^]*\1/.test(r)), await rows())
        await tab(page, 'overview')
        await page.locator('[data-decided]').scrollIntoViewIfNeeded()
        check(`${name}: Decided has his approval and both answers, with none folded`, await page.locator('[data-decided] [data-ruling]').count() === 3 && !await page.locator('[data-decided] details').count())
        await s.shot(file + '-4-approved')
        const rail = await page.evaluate(() => [...document.querySelectorAll('nav')].map(x => x.textContent).join(' '))
        check(`${name}: the question he skipped asks nothing of him any more`, !await page.locator('[data-voyage-views] [data-view=quiz]:visible').count() && /Remind|class/i.test(rail) && !/Needs you|Quiz|Plan to approve/.test(rail), rail)
        check(`${name}: no errors`, !s.errors.length, s.errors)
      } catch (error) { check(name + ': could not go on', false, error.message.split('\n').slice(0, 9)); await s.shot(file + '-failed') }
      await s.close()
    }
    // An answer another build kept, and one with no proof of the press.
    for (const width of [1440, 390]) for (const theme of ['fieldnotes', 'midnight']) {
      const name = `${width} ${theme}: unsent`, file = `${width}-${theme}-unsent`, s = await start(browser, { width, theme, left: 'Weekly classes\nNot in August' }), { page } = s
      try {
        s.talk = s.converse(); await s.app.idle(); await page.evaluate(() => window.__changed()); await page.waitForTimeout(200)
        await tab(page, 'questions')
        const line = page.locator('[data-quiz]'), given = () => s.j.entries().filter(x => x.body.status === 'resolved').length
        check(`${name}: it says which, with Send, and nothing went`, /Marlotte kept what you said\.[^]*Which classes should send one first\?Weekly classes\s*Not in AugustNot sent/.test(await line.textContent()) && given() === 2, await line.textContent())
        await s.shot(file + '-1-voyage')
        await page.evaluate(() => document.querySelector('[data-place=home]').click())
        check(`${name}: Home has one row`, await page.locator('[data-home-needs] li').count() === 1); await s.shot(file + '-2-home')
        await page.locator('[data-home-needs] [data-quiz-open]').click()
        await page.locator('[data-quiz-tell]').waitFor(); await s.shot(file + '-3-quiz')
        await page.locator('[data-quiz-tell]').click()
        await page.waitForFunction(() => !/Not sent/.test(document.querySelector('[data-quiz]')?.textContent ?? 'Not sent') && /can’t tell/.test(document.querySelector('[data-quiz-note]')?.textContent))
        check(`${name}: Send records it once`, given() === 3 && s.j.entries().at(-1).body.resolution === 'Weekly classes\nNot in August')
        // Those from before the proof was kept: told so in Questions, and nowhere else.
        await tab(page, 'overview'); await tab(page, 'questions')
        check(`${name}: what it can’t tell waits on nobody`, /Marlotte can’t tell if First mate got them/.test(await line.textContent()) && !await page.locator('#voyage-waiting').count(), await line.textContent())
        await s.shot(file + '-4-cannot-tell')
        await page.evaluate(() => document.querySelector('[data-place=home]').click())
        check(`${name}: Home says nothing of it`, !await page.locator('[data-home-needs] li >> visible=true').count())
        check(`${name}: no errors`, !s.errors.length, s.errors)
      } catch (error) { check(name + ': could not go on', false, error.message.split('\n').slice(0, 9)); await s.shot(file + '-failed') }
      await s.close()
    }
    const none = await start(browser, { offered: null })
    check('with no conversation nothing offers a quiz', await none.page.locator('[data-quiz-line]').count() === 0)
    none.converse()
    await none.page.locator('[data-quiz-ask]').click()
    await none.page.waitForTimeout(200)
    check('with one, a press asks First mate once', none.thread.length === 1 && none.thread[0].about.id === V && /^Quiz me on/.test(none.thread[0].text), none.thread)
    await none.close()
    const hostile = '<img src=x onerror="window.__owned=1">'
    const bad = await start(browser, { width: 390, offered: [{ question: hostile, why: hostile, reason: hostile, choices: [{ choice: hostile + 'a'.repeat(100), about: hostile }, { choice: '"><script>window.__owned=1</script>' }], recommended: '"><script>window.__owned=1</script>' }] })
    await tab(bad.page, 'questions')
    check('markup in First mate’s words is only words', await heading(bad.page) === hostile && await bad.page.locator('[data-quiz] :is(img[src=x], script)').count() === 0 && !await bad.page.evaluate(() => window.__owned) && await fits(bad.page))
    await bad.close()
  } finally { await browser.close() }
  ended(results.length, results.filter(ok => !ok).length)
})()
