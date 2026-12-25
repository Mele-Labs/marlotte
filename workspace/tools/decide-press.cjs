// Development only. Answering and judging in a Voyage, pressed in headless Chromium against a staged
// renderer. The preload and the module that keeps unsent words on this Mac are the real ones; the
// journal and its host are fakes. Not the packaged Electron build.
//
//   node workspace/tools/decide-press.cjs <staged src> [render folder]
//
// Stage as crew-press.cjs says. Prints one line per check and exits 1 if any fails.
const fs = require('node:fs'), path = require('node:path'), os = require('node:os'), { ended } = require('./ending.cjs')
const home = os.homedir()
const pw = require(process.env.PW_MODULE || home + '/.npm/_npx/9833c18b2d85bc59/node_modules/playwright')
const EXE = home + '/Library/Caches/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-mac-arm64/chrome-headless-shell'
const ORIGIN = 'https://development.test/'
const [src, shots] = process.argv.slice(2)
if (!src || !fs.existsSync(path.join(src, 'page.js'))) { console.error('usage: decide-press.cjs <staged src> [render folder]'); process.exit(64) }
if (shots) fs.mkdirSync(shots, { recursive: true })
const preload = fs.readFileSync(path.join(src, 'preload.cjs'), 'utf8')

const at = '2026-12-16T21:30:00Z', by = { level: 'recorded', by: 'first-mate', agent: true, at }
const handback = (entry, outcome) => ({ entry, outcome, claims: [], commits: [], refs: [], ...by })
const step = (id, assignment, back) => ({ id, title: 'Step ' + id, status: 'running', ...by,
  assignment: { entry: assignment, step: id, holder: { role: 'engineer', provider: 'claude' }, ...by, handback: back, checks: [] } })
const ask = (entry, question) => ({ ...by, entry, seq: Number(entry.slice(3)), question, options: ['Keep it', 'Split it'], waiting: 'owner' })
const view = (steps, decisions = [], sitting = {}) => ({ state: 'ready', read: at, voyage: { slug: 'harbor', title: 'Harbor', status: 'open', recorded: at },
  revision: 1, steps, decisions, decided: [], omitted: 0, partial: false, sitting, voyages: [{ slug: 'harbor', title: 'Harbor', status: 'open', recorded: at }] })

const results = []
const check = (name, ok, seen) => { results.push(ok); console.log((ok ? 'PASS ' : 'FAIL ') + name + (ok ? '' : ' | ' + JSON.stringify(seen))) }
const part = async (name, fn) => { try { await fn() } catch (error) { check(name + ': could not go on', false, error.message.split('\n')[0]) } }
const folders = []
const folder = () => { const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'decide-press-')); fs.chmodSync(dir, 0o700); folders.push(dir); return dir }

// One run of the app. Opened again on the same folder, it is the app started again.
async function open(browser, journal, { dir = folder(), width = 1180, height = 820, theme = 'midnight', refuse } = {}) {
  const context = await browser.newContext({ viewport: { width, height }, colorScheme: theme === 'midnight' ? 'dark' : 'light' })
  await context.route('**/*', r => {
    const name = r.request().url().slice(ORIGIN.length) || 'index.html'
    const type = { 'index.html': 'text/html', 'page.js': 'text/javascript', 'theme.css': 'text/css' }[name]
    if (!r.request().url().startsWith(ORIGIN) || !type) return r.abort()
    r.fulfill({ status: 200, contentType: type + '; charset=utf-8', body: fs.readFileSync(path.join(src, name)) })
  })
  const s = { context, dir, journal, sent: [], errors: [], failing: false }
  const file = path.join(src, 'voyage-drafts.cjs')
  const drafts = fs.existsSync(file) ? require(file).open(dir) : undefined
  const channels = {
    'operator-read': () => ({ journal: s.journal }),
    'sitting-act': r => { s.sent.push(r); return refuse ?? true },
    'journal-evidence': ticket => s.evidence?.(ticket) ?? null,
    'voyage-drafts-read': () => drafts?.read(),
    'voyage-drafts-keep': kept => s.failing ? false : drafts?.keep(kept),
  }
  await context.exposeFunction('ipcHost', (channel, ...args) => channels[channel] ? channels[channel](...args) : null)
  await context.addInitScript(({ preload }) => {
    const on = {}, sub = k => fn => { (on[k] ??= []).push(fn); return () => {} }
    const blank = { text: '', start: 0, end: 0 }, profile = { schema: 1, revision: 0, application: {}, device: {} }
    const draft = { schema: 1, revision: 0, place: 'home', home: blank, conversations: blank }
    let api
    new Function('require', 'process', preload)(() => ({
      contextBridge: { exposeInMainWorld: (name, value) => { if (name === 'offlineVoyage') api = value } },
      ipcRenderer: { invoke: (...args) => window.ipcHost(...args), send() {}, on: (name, fn) => { (on[name] ??= []).push(fn) }, removeListener() {} },
    }), { argv: ['--operator-view', '--journal-view', '--journal-only'] })
    window.offlineVoyage = api
    window.__changed = () => on['voyage-changed']?.forEach(f => f()); window.__resume = () => on.menu.forEach(f => f('resume'))
    window.development = {
      read: async () => ({ profile }), commit: async () => ({ profile }), subscribe: sub('changed'),
      draft: async () => ({ profile: draft }), displayed: async () => {}, save: async () => ({ profile: draft }),
      follow: sub('saved'), menu: sub('menu'),
      history: async () => ({ history: '', ship: { id: 'ship', name: 'Harbor', destinations: ['home', 'conversations'], history: '' } }),
      readTurn: async () => undefined, submit: async () => false, interrupt: async () => {}, observe: sub('turn-changed'), ready: () => {},
    }
  }, { preload })
  const page = s.page = await context.newPage()
  require('./patient.cjs')(page)
  page.setDefaultTimeout(4000)
  page.on('pageerror', error => s.errors.push(error.message))
  await page.goto(ORIGIN + 'index.html')
  await page.evaluate(t => { document.documentElement.dataset.theme = t }, theme)
  await page.locator('#home-continue').click()
  await page.waitForSelector('[data-journal=ready] >> visible=true')
  s.push = async next => { s.journal = next; await page.evaluate(() => window.__changed()); await page.waitForTimeout(120) }
  s.tab = async name => { await page.locator(`[data-voyage-views] [data-view=${name}]`).click(); await page.waitForSelector(name === 'overview' ? '[data-journal=ready]:not([data-view]) >> visible=true' : `section[data-view=${name}]`) }
  s.step = async id => { await s.tab('plan'); await page.locator(`button[data-open-step=${id}] >> visible=true`).click(); await page.waitForSelector('[data-view=step] [data-accept]') }
  s.words = sel => page.locator(sel).inputValue()
  s.close = async () => { check('no error on the page', !s.errors.length, s.errors); await context.close() }
  return s
}
const reason = '[data-accept] textarea', answer = '[data-answer] textarea', record = '[data-sitting-action=answer]'
const complaint = 'Ask a second pilot.'

;(async () => {
  const browser = await pw.chromium.launch({ executablePath: EXE, headless: true, args: ['--disable-background-networking'] })
  try {
    // A draft belongs to one result. Sent back, then handed back again.
    await part('after a send back', async () => {
      const first = handback('ve_4', 'First try.'), s = await open(browser, view([step('d1', 've_3', first)]))
      await s.step('d1')
      await s.page.locator('[data-return-open]').click()
      await s.page.locator(reason).fill(complaint)
      await s.page.locator('[data-sitting-action=return]').click()
      const said = { ve_3: { state: 'recorded', kind: 'return', said: complaint, handback: 've_4' } }
      await s.push(view([step('d1', 've_3', { ...first, returned: { ...by, by: 'owner', agent: false, reason: complaint } })], [], said))
      await s.push(view([step('d1', 've_3', handback('ve_5', 'Second try.'))], [], said))
      check('the next result has an empty reason box', await s.words(reason) === '', await s.words(reason))
      await s.page.locator('[data-sitting-action=accept]').click()
      await s.page.waitForTimeout(80)
      check('Accept records it in one press, with none of the words written before', JSON.stringify(s.sent.slice(1)) === JSON.stringify([{ action: 'accept', target: 've_3', judgment: 'Accepted.', handback: 've_5' }]), s.sent)
      await s.close()
    })
    // A newer result arrives while a reason is being written.
    await part('a newer result while writing', async () => {
      const s = await open(browser, view([step('d1', 've_3', handback('ve_4', 'First try.'))]))
      await s.step('d1')
      await s.page.locator('[data-return-open]').click()
      await s.page.locator(reason).fill(complaint)
      await s.push(view([step('d1', 've_3', handback('ve_5', 'Second try.'))]))
      const card = await s.page.locator('[data-accept]').innerText()
      check('its box is empty', await s.words(reason) === '', await s.words(reason))
      check('and the words written about the earlier one are still there to read', card.includes(complaint) && card.includes('earlier result'), card)
      if (shots) await s.page.screenshot({ path: path.join(shots, 'newer-result.png') })
      await s.close()
    })
    // The step is given out again while a reason is being written, so its result is history.
    for (const theme of ['midnight', 'fieldnotes']) await part('given out again while writing, ' + theme, async () => {
      const name = theme + ': ', given = (entry, seq, back) => ({ ...step('d1', entry, back).assignment, seq }), dir = folder()
      const old = { ...given('ve_3', 3, { ...handback('ve_4', 'First try.'), seq: 4 }), replaced: { at } }
      const again = (back, sitting) => ({ ...view([{ ...step('d1', 've_6'), assignment: given('ve_6', 6, back) }], [], sitting), earlier: [{ step: 'd1', assignment: old }] })
      const s = await open(browser, view([step('d1', 've_3', handback('ve_4', 'First try.'))]), { dir, theme, width: theme === 'midnight' ? 1180 : 390 })
      await s.step('d1')
      await s.page.locator('[data-return-open]').click()
      await s.page.locator(reason).fill(complaint)
      const words = s.page.locator('[data-past-result] + [data-earlier-words]'), kept = async when => check(name + 'the words are shown once, right under the result they were about, ' + when,
        await words.count() === 1 && await s.page.locator('[data-earlier-words]').count() === 1 && await words.innerText() === `You wrote this and didn’t send it: “${complaint}”`, await s.page.locator('[data-view=step]').innerText())
      await s.push(again()); await kept('while the new work is under way')
      await s.push(again({ ...handback('ve_7', 'Second try.'), seq: 7 })); await kept('once there is a newer result')
      check(name + 'the newer result’s box is empty', await s.words(reason) === '', await s.words(reason))
      if (shots) await s.page.screenshot({ path: path.join(shots, `given-out-again-${theme}.png`), fullPage: true })
      await s.page.locator('[data-return-open]').click()
      await s.page.locator('[data-sitting-action=return]').click()
      check(name + 'Send back with nothing written about it sends nothing', !s.sent.length, s.sent)
      await s.page.locator(reason).fill('Shorter')
      await s.page.locator('[data-sitting-action=return]').click()
      check(name + 'and then only what was written about it', JSON.stringify(s.sent) === JSON.stringify([{ action: 'return', target: 've_6', reason: 'Shorter', handback: 've_7' }]), s.sent)
      await s.push(again({ ...handback('ve_7', 'Second try.'), seq: 7, returned: { ...by, by: 'owner', agent: false, reason: 'Shorter' } }, { ve_6: { state: 'recorded', kind: 'return', said: 'Shorter', handback: 've_7' } }))
      await kept('after the newer one was sent back')
      await s.close()
      const later = await open(browser, s.journal, { dir, theme, width: theme === 'midnight' ? 1180 : 390 })
      await later.page.locator('button[data-open-step=d1] >> visible=true').click()
      check(name + 'and when the app is opened again', (await later.page.locator('[data-earlier-words]').innerText()).includes(complaint), await later.page.locator('main').innerText())
      await later.close()
    })
    // The app closed after Send back and before its page saw it recorded. Then the step was given out again.
    for (const [own, reason] of [[true, complaint], [true, 'Something else.'], [false, complaint]]) await part('sent as the app closed', async () => {
      const dir = folder(), outside = own ? {} : { outside: true }
      require(path.join(src, 'voyage-drafts.cjs')).open(dir).keep({ fields: { 'accept-ve_3-ve_4-text': complaint } })
      const v = view([step('d1', 've_6', { ...handback('ve_7', 'Second try.'), seq: 7 })])
      v.earlier = [{ step: 'd1', assignment: { ...step('d1', 've_3', { ...handback('ve_4', 'First try.'), seq: 4, returned: { ...by, by: own ? 'owner' : 'someone', agent: false, reason, ...outside } }).assignment, seq: 3, replaced: { at } } }]
      const s = await open(browser, v, { dir })
      await s.step('d1')
      const gone = own && reason === complaint, kept = await s.page.locator('[data-earlier-words]').count()
      check(gone ? 'words the Engine has as his send-back aren’t called unsent' : own ? 'other words about that result still are' : 'nor do another program’s same words take his away', kept === (gone ? 0 : 1), await s.page.locator('[data-view=step]').innerText())
      await s.close()
    })
    // However many came before, the newest result and its Accept are in view when the page opens.
    for (const [width, height, theme] of [[1440, 900, 'midnight'], [1280, 800, 'fieldnotes'], [390, 844, 'fieldnotes']]) await part('many earlier results ' + width, async () => {
      const name = width + ': ', sent = n => ({ ...handback('ve_4' + n, `Try number ${n}.`), seq: 40 + n, returned: { ...by, by: 'owner', agent: false, reason: `Not yet, ${n}.` } })
      const at5 = n => ({ step: 'd1', assignment: { ...step('d1', 've_2' + n, sent(n)).assignment, seq: 20 + n, replaced: { at } } })
      const past = [1, 2, 3, 4, 5].map(at5), v = view([step('d1', 've_60', { ...handback('ve_61', 'The sixth.'), seq: 61 })])
      v.earlier = past; v.steps[0].assignment.seq = 60
      // First mate has what was pressed on the last one, which says nothing about the new one.
      past[4].assignment.handback.returned = undefined
      v.sitting = { ve_25: { state: 'recorded', kind: 'acceptance', said: 'Accepted.', handback: 've_45', told: { key: 've_25:ve_70', kind: 'acceptance', name: 'Step d1', how: 'sent' } } }
      const dir = folder()
      if (fs.existsSync(path.join(src, 'voyage-drafts.cjs'))) require(path.join(src, 'voyage-drafts.cjs')).open(dir).keep({ fields: { 'accept-ve_22-ve_42-text': complaint } })
      const s = await open(browser, v, { dir, width, height, theme })
      await s.step('d1')
      const box = await s.page.locator('[data-sitting-action=accept]').boundingBox(), top = await s.page.locator('main').evaluate(m => m.scrollTop)
      check(name + 'Accept is in view', top === 0 && box.y + box.height <= height, [top, box])
      const page = () => s.page.locator('[data-view=step]').innerText()
      check(name + 'one row holds the older four, and the last is on show', /4 earlier results\s+With words you didn’t send[^]*Previous result[^]*Try number 5\.[^]*The sixth\./.test(await page()) && !(await page()).includes('Not yet, 1.'), await page())
      check(name + 'what First mate has is said of the result it is about', (await page()).includes('Your answer about the previous result: '), await page())
      if (shots) await s.page.screenshot({ path: path.join(shots, `many-${width}.png`) })
      await s.page.locator('[data-earlier-results] > summary').click()
      await s.page.waitForTimeout(400)
      check(name + 'opened, it lists them oldest first with what was said, and the words not sent', /First result[^]*number 1\.[^]*Not yet, 1\.[^]*number 2\.[^]*didn’t send it: “Ask a second pilot\.”[^]*number 3\.[^]*number 4\.[^]*Previous result/.test(await page()), await page())
      if (shots) await s.page.screenshot({ path: path.join(shots, `many-open-${width}.png`) })
      await s.push({ ...v, read: '2026-12-16T21:31:00Z' })
      check(name + 'and it stays open when the page is drawn again', await s.page.locator('[data-earlier-results]').evaluate(d => d.open))
      await s.close()
    })
    // Two results of one piece of work: a press on the newer one takes only its own words.
    await part('words about an earlier result outlast a press on the newer one', async () => {
      const both = (extra, sitting) => { const v = view([step('d1', 've_3', { ...handback('ve_5', 'Second try.'), seq: 5, ...extra })], [], sitting); v.steps[0].assignment.before = [{ ...handback('ve_4', 'First try.'), seq: 4 }]; return v }
      const s = await open(browser, view([step('d1', 've_3', handback('ve_4', 'First try.'))]))
      await s.step('d1')
      await s.page.locator('[data-return-open]').click()
      await s.page.locator(reason).fill(complaint)
      await s.push(both())
      const shown = () => s.page.locator('[data-past-result] + [data-earlier-words]').allInnerTexts()
      check('they are under the earlier result', (await shown()).join().includes(complaint), await shown())
      await s.page.locator('[data-sitting-action=accept]').click()
      const v = both({}, { ve_3: { state: 'recorded', kind: 'acceptance', said: 'Accepted.', handback: 've_5' } })
      v.steps[0].assignment.accepted = { ...by, acceptedBy: 'owner', own: true, judgment: 'Accepted.' }
      await s.push(v)
      check('and still there once the newer one is accepted', (await shown()).join().includes(complaint), await shown())
      await s.close()
    })
    for (const own of [true, false]) await part('⌘↵ in Questions', async () => {
      const name = '⌘↵ from ' + (own ? 'the words' : 'an option')
      const s = await open(browser, view([], [ask('ve_7', 'One chart or two?')]))
      await s.tab('questions')
      if (own) await s.page.locator(answer).fill('Two, by tide'); else await s.page.locator('#answer-ve_7-0').check()
      await s.page.keyboard.press('Meta+Enter')
      await s.page.waitForTimeout(120)
      check(name + ' records the answer once', JSON.stringify(s.sent) === JSON.stringify([{ action: 'answer', target: 've_7', answer: own ? 'Two, by tide' : '', pick: own ? null : 0 }]), s.sent)
      check(name + ' reports no failure', !(await s.page.locator('[data-sitting-card]').innerText()).includes('Not recorded'))
      await s.close()
    })
    await part('⌘↵ without him', async () => {
      const s = await open(browser, view([], [ask('ve_7', 'One chart or two?')]))
      await s.tab('questions')
      await s.page.locator(answer).fill('Two')
      await s.page.evaluate(() => document.querySelector('[data-answer] textarea').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', metaKey: true, bubbles: true })))
      await s.page.waitForTimeout(120)
      check('⌘↵ from a script records nothing', !s.sent.length, s.sent)
      await s.close()
    })
    // One box and two opposite outcomes: only a press of one of them says which.
    await part('⌘↵ on a result', async () => {
      const s = await open(browser, view([step('d1', 've_3', handback('ve_4', 'First try.'))]))
      await s.step('d1')
      await s.page.locator('[data-return-open]').click()
      await s.page.locator(reason).fill(complaint)
      await s.page.keyboard.press('Meta+Enter')
      await s.page.waitForTimeout(120)
      check('⌘↵ in the reason accepts nothing and says no failure', !s.sent.length && !(await s.page.locator('[data-accept]').innerText()).includes('Not recorded'), s.sent)
      await s.page.locator('[data-return-close]').click()
      await s.page.locator('[data-sitting-action=accept]').focus()
      await s.page.keyboard.press('Enter')
      await s.page.waitForTimeout(120)
      check('Return on Accept accepts', s.sent.length === 1 && s.sent[0].action === 'accept', s.sent)
      await s.close()
    })
    for (const [width, theme] of [[1180, 'midnight'], [390, 'fieldnotes']]) await part('an option and words ' + width, async () => {
      const s = await open(browser, view([], [ask('ve_7', 'One chart or two?')]), { width, theme })
      await s.tab('questions')
      const option = s.page.locator('#answer-ve_7-0'), said = () => s.page.locator('[data-both]').innerText()
      const shot = async name => { if (shots) await s.page.screenshot({ path: path.join(shots, name + '-' + width + '.png') }) }
      const together = 'Your words are added as a note.'
      await option.check()
      check(width + ' an option alone says nothing more', await said() === '')
      await s.page.locator(answer).pressSequentially('but by tide')
      check(width + ' a note keeps the option, and says the words are added', await option.isChecked() && (await said()).startsWith(together), await said())
      await s.push({ ...s.journal, read: '2026-12-16T21:31:00Z' })
      check(width + ' also after a refresh', await option.isChecked() && await s.words(answer) === 'but by tide' && (await said()).startsWith(together), await said())
      await s.page.locator('#answer-ve_7-1').check(); await option.check()
      check(width + ' choosing again keeps the note', await s.words(answer) === 'but by tide')
      await shot('both')
      const fits = await s.page.evaluate(() => ({ over: document.documentElement.scrollWidth - innerWidth, high: document.querySelector('[data-both] button').getBoundingClientRect().height }))
      check(width + ' it fits, with a full-size target', fits.over <= 0 && fits.high >= (width < 768 ? 44 : 24), fits)
      await s.page.locator('[data-words-only]').click()
      check(width + ' the option can be left out', !await option.isChecked() && await s.words(answer) === 'but by tide' && await said() === '' &&
        await s.page.evaluate(() => document.activeElement.matches('[data-answer] textarea')), await said())
      await option.check()
      await s.page.locator(record).click()
      await s.page.waitForTimeout(80)
      check(width + ' both are sent, the option apart from the words', s.sent[0]?.answer === 'but by tide' && s.sent[0].pick === 0, s.sent)
      const d = s.journal.decisions[0], mine = state => view([], [d], { ve_7: { state, kind: 'decision', said: 'Keep it\nbut by tide', question: d.question, decision: d, reason: state === 'refused' ? 'conflict' : undefined } })
      await s.push(mine('recorded'))
      const card = await s.page.locator('[data-sitting-card]').innerText()
      check(width + ' the card shows the option chosen and the words', await s.page.locator('[data-sitting-card] input:checked').inputValue() === 'Keep it' && card.includes('“but by tide”'), card)
      await shot('both-recorded')
      await s.push(view([], [], {}))
      await s.push({ ...view([]), decided: [{ ...by, by: 'owner', agent: false, question: d.question, resolution: 'Keep it\nbut by tide', asked: 've_7' }] })
      await s.tab('overview')
      check(width + ' and so does the Voyage', /^Keep it\n[^]*\nbut by tide\n/.test(await s.page.locator('[data-ruling]').innerText()), await s.page.locator('[data-ruling]').innerText())
      await s.close()
    })
    // Quit and opened again.
    await part('opened again', async () => {
      const journal = view([step('d1', 've_3', handback('ve_4', 'First try.')), step('d2', 've_13', handback('ve_14', 'Other.'))], [ask('ve_7', 'One chart or two?'), ask('ve_8', 'Keep the light?')])
      let s = await open(browser, journal)
      await s.step('d1'); await s.page.locator('[data-return-open]').click(); await s.page.locator(reason).pressSequentially(complaint)
      await s.tab('questions')
      await s.page.locator('#answer-ve_7-text').pressSequentially('Two, by tide')
      await s.page.locator('#answer-ve_8-1').check()
      const dir = s.dir
      // As a quit does, right after the last key.
      check('a quit waits for the last word', await s.page.evaluate(() => window.prepareClose()))
      await s.close()
      s = await open(browser, journal, { dir })
      await s.step('d1')
      check('the reason is still there', await s.words(reason) === complaint, await s.words(reason))
      await s.tab('questions')
      check('the answer is still there', await s.words('#answer-ve_7-text') === 'Two, by tide', await s.words('#answer-ve_7-text'))
      check('the choice is still there', await s.page.locator('#answer-ve_8-1').isChecked())
      // Recorded, its draft goes, also from this Mac.
      await s.page.locator('[data-sitting=ve_7]').click()
      await s.push(view(journal.steps, [ask('ve_8', 'Keep the light?')], { ve_7: { state: 'recorded', kind: 'decision', said: 'Two, by tide', question: 'One chart or two?', decision: ask('ve_7', 'One chart or two?') } }))
      await s.page.waitForTimeout(80)
      const kept = fs.readdirSync(dir, { recursive: true }).filter(f => f.endsWith('.json')).map(f => fs.readFileSync(path.join(dir, f), 'utf8')).join()
      check('a recorded answer is no longer kept as a draft, and the rest are', !kept.includes('Two, by tide') && kept.includes(complaint), kept)
      await s.close()
    })
    // A name in the evidence opens what it names, or it doesn't look as if it would.
    for (const width of [1180, 390]) await part('evidence ' + width, async () => {
      const commit = 'c0ffee1c0ffee1c0ffee1c0ffee1c0ffee1c0ffe', opens = { ['commit ' + commit]: 'commit ' + commit, 'branch work/tide': 'branch work/tide', 'file /ship/run.log': 'file /ship/run.log' }
      const row = step('d1', 've_3', { ...handback('ve_4', 'Moved the buoy.'), commits: [commit, 'dead'], refs: [{ kind: 'file', id: '/ship/run.log', label: 'run.log' }, { kind: 'file', id: '/away/x.log' }] })
      Object.assign(row.assignment, { branch: 'work/tide', opens })
      const s = await open(browser, view([row]), { width, theme: width < 768 ? 'daylight' : 'midnight' })
      const long = 'x'.repeat(300)
      s.asked = []
      s.evidence = ticket => { s.asked.push(ticket); return ticket.startsWith('file') ? { title: 'run.log', text: '<b>ok 1</b>\n' + long }
        : ticket.startsWith('commit') ? { title: 'Move the buoy', sha: commit, at, message: 'Move the buoy\n\nBy the tide.', cut: false, files: [{ path: 'chart.txt', added: 1, deleted: 1, lines: ['@@ -1 +1 @@', '-a', '+' + long] }] } : null }
      await s.step('d1')
      const name = t => s.page.locator(`[data-named] [data-open-evidence="${t}"]`), sheet = s.page.locator('dialog[data-evidence-view]')
      check(width + ' the commit, the branch and the files are one press away', !await name('commit ' + commit).isVisible() && await s.page.locator('details[data-named]').count() === 1)
      await s.page.locator('details[data-named] > summary').click()
      check(width + ' only what opens is a button', await s.page.locator('[data-named] [data-open-evidence]').count() === 3, await s.page.locator('[data-named]').innerHTML())
      const fits = async what => { const r = await s.page.evaluate(() => { const d = document.querySelector('dialog[data-evidence-view]'); return [document.documentElement.scrollWidth - innerWidth, d.scrollWidth - d.clientWidth] }); check(width + ' ' + what + ' fits', r.every(n => n <= 0), r) }
      await name('commit ' + commit).click(); await sheet.waitFor()
      const shown = await sheet.innerText()
      check(width + ' a commit shows what it changed', ['Move the buoy', 'c0ffee1', 'By the tide.', 'chart.txt', '1 changed file', '-a'].every(x => shown.includes(x)), shown)
      await fits('a commit')
      if (shots) await s.page.screenshot({ path: path.join(shots, 'commit-' + width + '.png') })
      await s.push({ ...s.journal, read: '2026-12-16T21:32:00Z' })
      check(width + ' it stays through a refresh', await sheet.isVisible())
      await s.page.keyboard.press('Escape'); await s.page.waitForTimeout(50)
      check(width + ' Escape goes back to the name pressed', !await sheet.count() && await s.page.evaluate(() => document.activeElement.dataset.openEvidence) === 'commit ' + commit)
      await name('file /ship/run.log').click(); await sheet.waitFor()
      check(width + ' a file shows its text, not its markup', (await sheet.locator('pre').innerText()).startsWith('<b>ok 1</b>'))
      await fits('a file')
      if (shots) await s.page.screenshot({ path: path.join(shots, 'file-' + width + '.png') })
      await sheet.getByRole('button', { name: 'Close' }).click()
      await name('branch work/tide').click(); await sheet.waitFor()
      check(width + ' what can’t be read says so', (await sheet.innerText()).includes('It can’t be read.'))
      await s.page.keyboard.press('Escape')
      check(width + ' each press asked once', s.asked.length === 3, s.asked)
      await s.page.evaluate(() => document.querySelector('[data-open-evidence]').click()); await s.page.waitForTimeout(80)
      check(width + ' a script opens nothing', s.asked.length === 3, s.asked)
      if (shots) { await s.page.keyboard.press('Escape'); await s.page.locator('[data-named]').screenshot({ path: path.join(shots, 'evidence-' + width + '.png') }) }
      await s.close()
    })
    await part('words that can’t be kept', async () => {
      const s = await open(browser, view([], [ask('ve_7', 'One chart or two?')]))
      await s.tab('questions')
      s.failing = true
      await s.page.locator(answer).pressSequentially('Two')
      await s.page.waitForTimeout(120)
      const told = await s.page.locator('[data-shortcut-said]').innerText()
      check('it says they will be lost', /couldn’t save/i.test(told), told)
      check('and a quit asks first', await s.page.evaluate(async () => await window.prepareClose() === false && window.unkept()))
      s.failing = false; await s.page.evaluate(() => window.__resume()); check('and closes the next time, once they can be kept', await s.page.evaluate(async () => { const said = await window.prepareClose() && !window.unkept(); window.__resume(); return said }))
      await s.page.locator(answer).pressSequentially('!')
      await s.page.waitForTimeout(120)
      check('until they can be', await s.page.evaluate(() => window.prepareClose()))
      await s.close()
    })
  } finally {
    await browser.close()
    for (const dir of folders) fs.rmSync(dir, { recursive: true, force: true })
  }
  const failed = results.filter(ok => !ok).length
  ended(results.length, failed)
})()
