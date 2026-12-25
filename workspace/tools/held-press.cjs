// Development only. News that comes in while a button is held: every place that draws by itself waits for the press, so the
// press lands on what it began on. Pressed in headless Chromium against a staged renderer. places-press.cjs has the
// sidebar's Pages and the list of Pages; long-list-press.cjs has Voyages as they load.
//
//   MARLOTTE_DIALOGUE_STAGE=<staged src> node workspace/tools/held-press.cjs [part]
//
// Stage as crew-press.cjs says. Prints one line per check and exits 1 if any fails.
const fs = require('node:fs'), path = require('node:path'), os = require('node:os'), { chosen, ended } = require('./ending.cjs')
require('node:module').registerHooks({ resolve: (id, context, next) => next(context.parentURL?.endsWith('.ts') && id.startsWith('.') ? id + '.ts' : id, context) })
const { open, showing, v, crewRole, pw, EXE, stays } = require('./mission-press.cjs')
const { pagesEngine } = require('../../desktop/tests/fakes/pages-engine.cjs'), { pages: pagesHost } = require('../../desktop/pages-main.cjs')
const { reportsEngine } = require('../../desktop/tests/fakes/reports-engine.cjs'), { reports, history } = require('../../desktop/reports.cjs'), { reportStore } = require('../../desktop/report-store.cjs')
const { deck } = require('../../desktop/deck.cjs'), below = require('../../desktop/tests/fixtures/deck.cjs'), { joinDraft } = require('../model/page-join.ts')
let failed = 0, ran = 0
const check = (name, ok, seen) => { ran++; if (!ok) failed++; console.log((ok ? 'PASS ' : 'FAIL ') + name + (ok ? '' : ' | ' + JSON.stringify(seen))) }
const by = { level: 'recorded', by: 'first-mate', agent: true, at: '2026-12-23T17:20:00Z' }
const asks = n => ({ ...by, entry: 've_1' + n, seq: 10 + n, question: 'Which chart comes ' + n + '?', options: ['The harbor', 'The coast'], recommendation: 'The harbor', waiting: 'owner' })
const answered = n => ({ ...by, by: 'owner', agent: false, entry: 've_2' + n, seq: 20 + n, question: 'How long is tile ' + n + ' kept?', resolution: 'Thirty days.' })
const steps = [{ id: 'wake', title: 'Keep the tiles', status: 'running', ...by }, { id: 'review', title: 'Say how old a chart is', status: 'queued', ...by }]
const journal = (more = {}) => showing([v('build', 'Harbor charts', 'ship', { started: true })], 'build', { steps, decisions: [asks(1), asks(2)], decided: [answered(1), answered(2)], ...more })
const crew = (...more) => ({ state: 'ready', login: 'shared', roles: [{ ...crewRole('first-mate', 'First mate', 'idle'), own: true }, ...more] })
const B = (id, kind, order, shows = {}) => ({ id, kind, shows, column: 0, order, width: 12, height: 0 })

const parts = {
  // `news` lands while the button is down. A pressed button sinks by a pixel, and a line come in above moves it by far more.
  async 'Needs you, Decisions, the plan and Home'({ visit }) {
    const change = (s, more) => s.page.evaluate(more => { const p = window.__press; p.change({ ...p.journal, revision: (p.journal.revision ?? 0) + 1, ...more }) }, more)
    const all = () => [B('n', 'needs-you', 0), B('d', 'decided', 1), B('p', 'plan', 2)], block = kind => `[data-journal] [data-board-block][data-kind=${kind}] `
    for (const [name, sel, mark, more] of [
      ['Home', '[data-home-brief] [data-kind=missions] button', 'A new Voyage', { voyages: [v('new', 'A new Voyage', 'ship', { started: true }), v('build', 'Harbor charts', 'ship', { started: true })] }],
      ['Needs you', block('needs-you') + 'li button', 'Which chart comes 3?', { decisions: [asks(0), asks(3), asks(1), asks(2)] }],
      ['Decisions', block('decided') + 'article[data-ruling]', 'How long is tile 5', { decided: [answered(5), answered(4), answered(1), answered(2)] }],
      ['the plan', block('plan') + '[data-open-step=review]', 'A step put first', { steps: [{ id: 's0', title: 'A step put first', status: 'done', ...by }, ...steps] }],
    ]) {
      const s = await visit({ blocks: all })
      if (name !== 'Home') await s.voyage()
      await s.held(name, sel, mark, () => change(s, more)); await s.close()
    }
  },
  // Only they leave a step they opened. The last news drops another step, so the plan is a new one all round.
  async 'a step they opened'({ visit }) {
    const change = (s, more) => s.page.evaluate(more => { const p = window.__press; p.change({ ...p.journal, revision: (p.journal.revision ?? 0) + 1, ...more }) }, more)
    const mine = steps.find(x => x.id === 'review'), rest = steps.filter(x => x.id !== 'review'), title = s => s.page.locator('#step-title >> visible=true').innerText().catch(() => ''), row = '[data-journal] [data-open-step=review] >> visible=true'
    const news = [['a new question', { decisions: [asks(3), asks(1), asks(2)] }], ['an answer that was saved', { decisions: [asks(1)], decided: [answered(2), answered(1)] }], ['its state', { steps: [...rest, { ...mine, status: 'held' }] }], ['a step before it', { steps: [{ id: 's0', title: 'A step put first', status: 'done', ...by }, ...steps] }],
      ['new words for it', { steps: [...rest, { ...mine, title: 'Read every chart again' }] }], ['another step dropped', { steps: [{ ...mine, title: 'Read every chart again' }] }]]
    const s = await visit(); await s.voyage(); await s.page.locator('[data-voyage-views] [data-view=plan]').click(); await s.page.locator(row).first().click(); await s.page.waitForTimeout(300)
    check('a step they opened is open', (await title(s)).includes(mine.title), await title(s))
    for (const [what, more] of news) { await change(s, more); await s.page.waitForTimeout(400); const now = await title(s); check(`a step they opened stays open through ${what}`, now.includes(more.steps?.find(x => x.id === 'review')?.title ?? (what === 'another step dropped' ? '' : mine.title)), now) }
    await s.close()
    // Pressed as its tab opens, with news at each moment around it.
    for (const when of [0, 5, 20, 60]) {
      const s = await visit(); await s.voyage(); await s.page.locator('[data-voyage-views] [data-view=plan]').click(); await s.page.locator(row).first().waitFor()
      await s.page.evaluate(([when, more]) => setTimeout(() => { const p = window.__press; p.change({ ...p.journal, revision: 9, ...more }) }, when), [when, { steps: [...rest, { ...mine, title: 'Read every chart again' }] }])
      await s.page.locator(row).first().click(); await s.page.waitForTimeout(500)
      check(`a step pressed with news ${when} ms away opens, and stays open`, (await title(s)).includes('Read every chart again'), await title(s)); await s.close()
    }
  },
  // The one list has Home drawn again too, for as little as a line that says how long ago.
  async 'the one list'({ visit }) {
    const need = (n, at) => ({ id: 'n' + n, key: 'decision:build:ve_1' + n, title: 'Which chart comes ' + n + '?', kind: 'question', voyage: 'build', name: 'Harbor charts', stuck: [], at })
    const listed = needs => ({ known: true, on: true, needs, gone: {}, voyages: [{ slug: 'build', name: 'Harbor charts' }], unchecked: [], settings: { stuck: true, review: false, badge: true, quiet: [] }, mac: 'unasked' })
    const tell = (s, list) => s.page.evaluate(list => { window.__press.list = list; window.__heard['attention-changed'].forEach(f => f()) }, list)
    for (const [name, mark, news] of [
      ['a new row on Home', 'Which chart comes 9?', (s, at) => tell(s, listed([need(9, at), need(1, at), need(2, at)]))],
      ['a minute gone by on Home', '1 minute ago', async (s, at) => { await s.page.evaluate(() => { const D = Date; window.Date = class extends D { constructor(...a) { super(...a.length ? a : [Date.now()]) } static now() { return D.now() + 61_000 } } }); await tell(s, listed([need(1, at), need(2, at)])) }],
    ]) {
      const at = Date.now(), s = await visit({ listed: listed([need(1, at), need(2, at)]) })
      await s.held(name, '[id="home-open-n2"]', mark, () => news(s, at)); await s.close()
    }
  },
  // What a press does comes after the click itself: the choice under a label, a section that opens. News waits for that too.
  async 'a choice in the quiz'({ visit }) {
    const ask = n => ({ entry: 've_q' + n, question: 'Which coast is charted ' + n + '?', choices: [{ choice: 'The north', recommended: true }, { choice: 'The south', recommended: false }] })
    const quiz = (...ns) => ({ quiz: { id: 'quiz', questions: ns.map(ask), answers: ns.map(() => null) } })
    for (const [how, more] of [['with one more question', quiz(1, 2, 3)], ['with its question reworded', { quiz: { ...quiz(1, 2).quiz, questions: [{ ...ask(1), why: 'One more line of why' }, ask(2)] } }]]) {
      const s = await visit({ journal: journal(quiz(1, 2)) }), choice = s.page.locator('[data-quiz] input[type=radio] >> visible=true')
      await s.voyage(); await s.page.locator('[data-voyage-views] [data-view=questions]').click(); await choice.first().check(); await s.page.waitForTimeout(700)
      await s.held('a choice in the quiz, ' + how, '[data-quiz-name] >> nth=1', how.includes('one more') ? '1 of 3' : 'One more line of why', () => s.page.evaluate(more => { const p = window.__press; p.change({ ...p.journal, revision: 1, ...more }) }, more), { does: () => choice.nth(1).isChecked() })
      await s.close()
    }
    // The news comes after the button is up, and before its click.
    const s = await visit({ journal: journal(quiz(1, 2)) }), choice = s.page.locator('[data-quiz] input[type=radio] >> visible=true')
    await s.voyage(); await s.page.locator('[data-voyage-views] [data-view=questions]').click(); await choice.first().check(); await s.page.waitForTimeout(700)
    await s.page.evaluate(more => { window.__order = []; window.addEventListener('pointerup', () => { window.__order.push('news'); const p = window.__press; p.change({ ...p.journal, revision: 1, ...more }) }, { capture: true, once: true }); window.addEventListener('click', () => window.__order.push('click'), { capture: true, once: true }) }, quiz(1, 2, 3))
    await s.page.locator('[data-quiz-name] >> nth=1').click(); await s.page.waitForTimeout(400)
    const order = await s.page.evaluate(() => window.__order.join())
    check('a choice in the quiz, with news between the release and the click: it is made', order === 'news,click' && await choice.nth(1).isChecked(), order)
    check('a choice in the quiz, with news between the release and the click: and the news is there', (await s.page.locator('[data-quiz-count] >> visible=true').innerText()).includes('1 of 3'))
    await s.close()
  },
  // Drawn again, a field is another element. The keyboard, the words and the caret are put back before anything else can run.
  async 'the keyboard while they write'({ visit }) {
    const ask = n => ({ entry: 've_q' + n, question: 'Which coast is charted ' + n + '?', choices: [{ choice: 'The north', recommended: true }, { choice: 'The south', recommended: false }] })
    const quiz = (...ns) => ({ quiz: { id: 'quiz', questions: ns.map(ask), answers: ns.map(() => null) } }), said = [{ id: 'i1', at: by.at, rev: 1, kind: 'role', text: 'Ready.' }]
    const tab = async s => { await s.voyage(); await s.page.locator('[data-voyage-views] [data-view=questions]').click(); await s.page.waitForTimeout(400) }
    for (const [name, more, there, sel, mark, news] of [
      ['an answer to a decision', {}, tab, 'textarea[id="answer-ve_11-text"]', 'Which chart comes 3?', { decisions: [asks(3), asks(1), asks(2)] }],
      ['their own words in the quiz', { journal: journal(quiz(1, 2)) }, tab, '[data-quiz] textarea', '1 of 3', quiz(1, 2, 3)],
      ['the message box', { own: said, crew: { state: 'ready', login: 'shared', roles: [{ ...crewRole('first-mate', 'First mate', 'idle', { running: true }), own: true }] } }, async s => { await s.page.evaluate(() => document.querySelector('[data-place=conversations], [data-link=conversations]').click()); const row = s.page.locator('[data-own-open=first-mate] >> visible=true'); if (await row.count()) await row.click(); await s.page.locator('[data-own-thread] >> visible=true').waitFor() }, '[data-own-box] textarea', 'And one more.', [...said, { id: 'i2', at: by.at, rev: 2, kind: 'role', text: 'And one more.' }]],
    ]) for (const when of ['as they press in it', 'between the release and the click', 'straight after the click']) {
      const s = await visit(more), { page } = s, field = page.locator(sel).locator('visible=true').first()
      await there(s); await field.click(); await page.keyboard.type('Still writing'); await page.waitForTimeout(500)
      await page.evaluate(news => { const p = window.__press; window.__news = () => Array.isArray(news) ? p.say(news) : p.change({ ...p.journal, revision: 1, ...news }) }, news)
      const r = await field.boundingBox(); await page.mouse.move(r.x + 40, r.y + r.height / 2)
      if (when.startsWith('between')) await page.evaluate(() => window.addEventListener('pointerup', () => window.__news(), { capture: true, once: true }))
      await page.mouse.down(); const looks = await stays(page)
      if (when.startsWith('as')) { await page.evaluate(() => window.__news()); await page.waitForTimeout(150) }
      await page.mouse.up(); if (when.startsWith('straight')) await page.evaluate(() => window.__news())
      const came = await page.waitForFunction(mark => document.body.innerText.includes(mark), mark, { timeout: 3000 }).then(() => true, () => false); await page.waitForTimeout(100)
      const seen = await looks.end()
      check(`${name}, with news ${when}: the keyboard, the words and the caret stay`, came && seen.ok && /\|Still writing\|/.test(seen.was), [came, seen]); await s.close()
    }
  },
  async 'a button held for good'({ visit }) {
    const s = await visit(), on = await s.page.locator('[data-home-brief] [data-kind=missions] button').first().boundingBox()
    await s.page.mouse.move(on.x + 20, on.y + on.height / 2); await s.page.mouse.down()
    const change = title => s.page.evaluate(voyages => { const p = window.__press; p.change({ ...p.journal, voyages }) }, [v('new', title, 'ship', { started: true }), v('build', 'Harbor charts', 'ship', { started: true })])
    const there = (words, timeout) => s.page.waitForFunction(words => document.body.innerText.includes(words), words, { timeout }).then(() => true, () => false)
    await change('A new Voyage')
    check('a button held for good: news waits at first', !await there('A new Voyage', 1000))
    check('a button held for good: then it is drawn', await there('A new Voyage', 11000))
    await change('Another name')
    check('a button held for good: and so is what comes after', await there('Another name', 2000))
    await s.page.mouse.up(); await s.close()
  },
  async 'the crew'({ visit }) {
    const s = await visit({ crew: crew(crewRole('engineer', 'Engineer', 'idle')) })
    await s.held('the crew in the sidebar', '[data-crew-rail=engineer]', 'Architect', () => s.page.evaluate(c => window.__press.setCrew(c), crew(crewRole('architect', 'Architect', 'idle'), crewRole('designer', 'Designer', 'idle'), crewRole('engineer', 'Engineer', 'idle'))))
    await s.close()
  },
  async 'Copy on a command'({ visit }) {
    const s = await visit({ own: [{ id: 'c1', at: by.at, rev: 1, kind: 'role', text: 'Run this.\n\n```sh\ngit status\n```', commands: ['git status'] }] }), copy = s.page.locator('[data-own-act=copy]').locator('visible=true').first()
    await s.page.evaluate(() => document.querySelector('[data-place=conversations], [data-link=conversations]').click())
    const row = s.page.locator('[data-own-open=first-mate] >> visible=true'); if (await row.count()) await row.click()
    await copy.click()
    const drawn = () => copy.evaluate(b => b.innerHTML), check1 = await drawn(), box = await copy.boundingBox()
    await s.page.evaluate(() => { window.__copies = 0; document.addEventListener('copy', () => window.__copies++, true) })
    // Down before its icon comes back, and up after.
    await s.page.waitForTimeout(1200)
    await s.page.mouse.move(box.x + box.width / 2, box.y + box.height / 2); await s.page.mouse.down(); await s.page.waitForTimeout(600)
    check('Copy: its icon waits for a press', await drawn() === check1)
    await s.page.mouse.up(); await s.page.waitForTimeout(60)
    check('Copy: the second press copies too', await s.page.evaluate(() => window.__copies) === 1)
    await s.page.waitForTimeout(1700)
    check('Copy: and its own icon comes back', await drawn() !== check1)
    await s.close()
  },
  async 'an open conversation'({ visit }) {
    const line = (n, text = 'A line that First mate wrote. '.repeat(12)) => ({ id: 'i' + n, rev: n + 1, at: by.at, kind: 'role', text })
    const said = [...Array.from({ length: 8 }, (_, n) => line(n + 1)), { id: 'i9', rev: 10, at: by.at, kind: 'tool', use: 'u9', name: 'Bash', input: { command: 'ls charts', description: 'List the charts' }, output: 'harbor.svg' }, line(10, 'There is one.')]
    const s = await visit({ own: said })
    await s.page.evaluate(() => document.querySelector('[data-place=conversations], [data-link=conversations]').click())
    const row = s.page.locator('[data-own-open=first-mate] >> visible=true'); if (await row.count()) await row.click()
    await s.page.locator('[data-own-thread] >> visible=true').waitFor(); await s.page.waitForTimeout(400)
    await s.held('an open conversation', '[data-own-thread] summary', 'And one more', () => s.page.evaluate(said => window.__press.say(said), [...said, line(11), line(12, 'And one more.')]))
    const sum = '[data-own-thread] details > summary', opened = () => s.page.locator(sum).locator('visible=true').first().evaluate(x => x.parentElement.open)
    await s.held('a tool call in it that changes', sum, 'And two more', () => s.page.evaluate(said => window.__press.say(said), [...said.map(i => i.id === 'i9' ? { ...i, rev: 20, output: 'harbor.svg\ncoast.svg' } : i), line(11), line(12, 'And one more.'), line(13, 'And two more.')]), { does: opened })
    await s.close()
  },
  async 'a Page among blocks'({ visit }) {
    // The press begins while the Page is being read.
    const s = await visit({ slow: 300, blocks: page => [B('p', 'page', 0, { page }), B('n', 'needs-you', 1)] })
    await s.voyage()
    await s.held('a Page among blocks', '[data-board-block][data-kind=page] [data-paragraph] >> nth=1', 'A line put first', () => { s.pages.edit(s.page1, 'Offline', 'A line put first', 'First line', 'Second line'); return s.page.evaluate(() => window.dispatchEvent(new Event('focus'))) }, { soon: 150 })
    await s.close()
  },
  async 'Below Deck'({ visit }) {
    // It looks once a second, and the press begins before what it reads has come.
    const s = await visit({ statusOnly: true, crew: null, own: false, slow: 900, blocks: () => [B('p', 'plan', 0)] })
    await s.voyage(); await s.page.getByText('Keep the tiles').locator('visible=true').first().click({ button: 'right' }); await s.page.getByRole('menuitem', { name: /Below Deck/ }).click()
    await s.page.locator('[data-deck] [data-deck-act=raw]').waitFor(); await s.page.waitForTimeout(600)
    await s.held('Below Deck', '[data-deck] [data-deck-act=raw]', 'cargo test tides', () => {
      const was = s.entries.find(e => e.kind === 'verification'); s.entries.push({ ...was, id: was.id.replace(/60$/, '80'), seq: 60, body: { ...was.body, command: 'cargo test tides' } })
      return s.page.evaluate(() => { const p = window.__press; p.change({ ...p.journal, voyage: { ...p.journal.voyage, recorded: '2026-12-23T18:00:00Z' } }) }) }, { soon: 850, wait: 1300 })
    await s.close()
  },
  async 'Notes and reports'({ visit }) {
    const s = await visit()
    for (const note of ['The first', 'The second', 'The third']) await s.crew.native.createReport(JSON.stringify({ note, part: { kind: 'issue' } }), note)
    await s.store.hear(); await s.page.evaluate(() => { window.__press.tell('reports-changed'); window.__press.menu('do:feedback') })
    await s.page.locator('dialog[data-panel] li summary').first().waitFor(); await s.page.waitForTimeout(300)
    await s.held('Notes and reports', 'dialog[data-panel] li summary >> nth=1', 'One more', async () => { await s.crew.native.createReport(JSON.stringify({ note: 'One more', part: { kind: 'issue' } }), 'more'); s.crew.answer(3, 'Done, and it says so now.'); await s.store.hear(); await s.page.evaluate(() => window.__press.tell('reports-changed')) })
    await s.close()
  },
  async 'comments on a Page'({ visit }) {
    const s = await visit(), [line] = s.pages.pages.get(s.page1).at(-1).version.paragraphs
    const comment = async note => { await s.crew.native.createReport(JSON.stringify({ note, attached: [{ kind: 'note', id: require('node:crypto').randomUUID() }, { kind: 'screen', id: 'Pages' }, { kind: 'page', id: 'page:' + s.page1, title: 'Offline' }, { kind: 'ship', id: 'demo' }, { kind: 'quote', id: 'First line' }, { kind: 'paragraph', id: line.id }, { kind: 'revision', id: '1' }] }), note); await s.store.hear(); await s.page.evaluate(() => window.__press.tell('reports-changed')) }
    await comment('Which line?'); await s.page.locator('[data-ship-pages]').first().click(); await s.page.locator('section.pages [data-page^=pg_]').first().click()
    await s.page.locator('[data-comment-marks] button').click(); await s.page.locator('[data-comment-box]').waitFor(); await s.page.waitForTimeout(300)
    await s.held('comments on a Page', '[data-comment-mate] button', 'And the one after', () => comment('And the one after?'))
    await s.close()
  },
}

;(async () => {
  const browser = await pw.chromium.launch({ executablePath: EXE, headless: true }), dirs = []
  const visit = async ({ blocks, slow, ...more } = {}) => {
    const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'held-press-'))), pages = pagesEngine('demo', 9, true), page1 = pages.write('Offline', 'First line', 'Second line'), told = reportsEngine()
    fs.chmodSync(dir, 0o700); dirs.push(dir)
    let h, page
    const guard = { submit: write => write(), check() {}, stopped: () => false }
    const store = reportStore({ native: told.native, ship: 'demo', hostDir: dir, ...guard, standing: id => h.standing(id) })
    h = pagesHost({ native: pages.native, ship: 'demo', hostDir: dir, ...guard, join: joinDraft, placed: (draft, page) => store.placed(draft, page) })
    const names = { list: h.list, latest: h.latest, read: async (...a) => { const said = await h.page(...a); if (slow) await new Promise(go => setTimeout(go, slow)); return said }, draft: h.draft, keep: h.keep, discard: h.discard, 'use-saved': h.useSaved, save: h.save, link: () => true }
    const app = { build: 'abc', profile: 'test', pid: 7, runtime: '45', engineHome: null, folder: '/example' }
    const entries = [...below.entries], under = deck({ engine: { ...below.engine, entries: async voyage => { if (slow) await new Promise(go => setTimeout(go, slow)); return { state: 'ok', entries: voyage === 'build' ? entries : [], partial: false } } }, ...below.session(dir, 'engineer'), log: history(), app })
    const said = reports({ store, build: { version: '1', channel: 'test', commit: 'abc' }, parts: JSON.parse(fs.readFileSync(path.join(process.env.MARLOTTE_DIALOGUE_STAGE, 'parts.json'))), log: history(), engineHome: dir, capture: () => page.screenshot({ type: 'jpeg' }) })
    const args = all => all.map(x => x ?? undefined)
    const seen = await open(browser, { journal: journal(), crew: crew(), own: true, theme: 'midnight', pages: (name, ...a) => names[name]({}, ...args(a)),
      feedback: (name, ...a) => name.startsWith('deck-') ? under[name.slice(5)]({}, ...args(a)) : said[name]({}, ...args(a)),
      ...(blocks ? { layouts: async what => what === 'list' ? { state: 'ok', layouts: [{ number: 1, layout: { v: 1, blocks: blocks(page1) } }] } : { state: 'unavailable' } } : {}), ...more })
    page = seen.page; page.setDefaultTimeout(6000)
    await page.waitForTimeout(400)
    return { page, pages, page1, crew: told, store, entries,
      home: () => page.locator('nav [data-place=home]').click(),
      voyage: async () => { await page.locator('#home-continue, [data-home-voyage], nav [data-journey-row]').first().click(); await page.waitForSelector('[data-journal] [data-board] >> visible=true'); await page.waitForTimeout(500) },
      // `mark` is in the news, so a pass never means that there was none. The press itself opens nothing here, but where
      // `does` says whether it did what it is for.
      held: async (name, sel, mark, news, { wait = 400, soon, does } = {}) => {
        const on = page.locator(sel).locator('visible=true').first(); await on.scrollIntoViewIfNeeded()
        const el = await on.elementHandle(), at = await el.boundingBox()
        if (!does) await el.evaluate(el => { window.__landed = false; window.addEventListener('click', e => { window.__landed = el.contains(e.target); e.stopImmediatePropagation(); e.preventDefault() }, { capture: true, once: true }) })
        await page.mouse.move(at.x + Math.min(20, at.width / 2), at.y + at.height / 2)
        const before = await page.evaluate(() => document.body.innerText)
        if (soon) { await news(); await page.waitForTimeout(soon); await page.mouse.down() } else { await page.mouse.down(); await news() }
        await page.waitForTimeout(wait)
        const now = await el.boundingBox(), still = await page.evaluate(() => document.body.innerText)
        await page.mouse.up(); await page.waitForTimeout(60)
        const landed = does ? await does() : await page.evaluate(() => window.__landed)
        check(name + ': news waits for a press', !!now && Math.abs(now.y - at.y) < 8 && still === before, { at, now })
        check(name + ': the press lands', landed)
        check(name + ': and the news is there after it', await page.waitForFunction(mark => document.body.innerText.includes(mark), mark, { timeout: 3000 }).then(() => true, () => false))
      },
      close: async () => { const { errors } = await page.evaluate(() => window.__press); check('no errors', !errors.length, errors); await seen.context.close() } }
  }
  for (const [name, part] of chosen(Object.entries(parts), process.argv[2])) try { await part({ visit }) } catch (error) { check(name + ' could not go on', false, error.message.split('\n').slice(0, 4).join(' ')) }
  await browser.close(); dirs.forEach(d => fs.rmSync(d, { recursive: true, force: true }))
  ended(ran, failed)
})()
