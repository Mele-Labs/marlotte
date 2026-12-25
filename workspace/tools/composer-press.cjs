// Development only. The message box of a crew conversation, pressed in headless Chromium against a staged
// renderer: its icons and menus, what it is doing, a message that waits, what it asks, pieces, and starting to talk
// from First mate's line on Home. First mate is a stand-in that says what it is told to. Nothing is sent anywhere.
//
//   MARLOTTE_DIALOGUE_STAGE=<staged src> node workspace/tools/composer-press.cjs [render folder]
//
// Stage as crew-press.cjs says. Prints one line per check and exits 1 if any fails.
const fs = require('node:fs'), path = require('node:path')
const { open, crew, pw, EXE } = require('./mission-press.cjs')
const { buttons, low, waits } = require('./composer-measures.cjs')
const shots = process.argv[2]
if (shots) fs.mkdirSync(shots, { recursive: true })
const pieces = require('./pieces.cjs')
const results = []
const check = (name, ok, seen) => { results.push(!!ok); console.log((ok ? 'PASS ' : 'FAIL ') + name + (ok ? '' : ' | ' + JSON.stringify(seen))) }
const theirs = { ...crew, roles: crew.roles.map(r => r.name === 'first-mate' ? { ...r, own: true, status: 'idle', thread: [{ kind: 'role', text: 'It’s right for nine of eleven harbors.', at: r.since }] } : r) }
const LEVELS = ['low', 'medium', 'high', 'xhigh', 'max']
// As Claude Code reports them.
const models = [{ value: 'default', real: 'opus-b', name: 'Default (recommended)', about: 'Opus 2.1 · For complex work', auto: true, levels: LEVELS }, { value: 'haiku', real: 'haiku-b', name: 'Haiku 2.1', about: 'Fastest for quick answers', auto: true, levels: LEVELS },
  { value: 'opus', real: 'opus-b', name: 'Opus 2.1', about: 'For complex work', more: true, auto: true, levels: LEVELS }, { value: 'old', real: 'haiku-a', name: 'Haiku 1.0', about: 'Fastest for quick answers', more: true, auto: false, levels: [] }]
const talk = [{ kind: 'you', text: 'Is the tide forecast right for all the harbors?' }, { kind: 'role', text: 'It’s right for nine of eleven. Two are an hour out, and I think it’s their time zones.' }]
const question = { kind: 'tool', use: 't9', name: 'AskUserQuestion', running: true, ask: { state: 'waiting' }, input: { questions: [
  { question: 'Which time should the two harbors use?', options: [{ label: 'The harbor’s own time', description: 'What a sailor there would expect' }, { label: 'The reader’s time', description: 'The same as the rest of the app' }] },
  { question: 'Which harbors come first?', multiSelect: true, options: [{ label: 'Oslo' }, { label: 'Bergen' }, { label: 'Tromsø' }] }] } }
const permission = { kind: 'tool', use: 't8', name: 'Bash', running: true, input: { command: 'npm test -- tides', description: 'Run the tide tests' }, ask: { state: 'waiting', always: 'Always allow npm test', keeps: [{ words: 'Any command that starts with', code: 'npm test', rule: 'Bash(npm test *)', kept: 'folder' }] } }
const plan = { kind: 'tool', use: 't7', name: 'ExitPlanMode', running: true, input: { plan: '## Tides\n\n1. Read the time zone of each harbor.\n2. Test the two that are wrong.' }, ask: { state: 'waiting' } }
// The stand-in keeps what it is asked to do, and does the part of it that shows.
const standIn = ({ models }) => {
  const p = window.__press, own = window.offlineVoyage.crew.own, m = p.mate
  Object.assign(m, { models, modes: ['default', 'acceptEdits', 'plan', 'auto'], mode: 'auto', effort: 'high', real: 'opus-b', version: '2.1.351', git: true })
  p.add = item => { const id = 'n' + (m.items.length + 1); m.items.push({ id, at: new Date().toISOString(), rev: ++m.rev, ...item }); m.order.push(id); p.tell('own'); return id }
  p.now = state => { m.state = state; m.rev++; p.tell('own') }
  own.files = async (_, q) => ['notes/tides.md', 'src/forecast.ts', 'src/harbor list.ts'].filter(f => f.includes(q))
  own.act = async r => {
    if (r.action !== 'open') p.own.push(r)
    if (p.refuse) return { refused: p.refuse }
    const item = m.items.find(i => i.id === r.id)
    if (r.action === 'send') { const id = p.add({ kind: 'you', text: r.text, ...(r.later ? { later: true } : {}) }); if (!r.later) Object.assign(m, { state: 'working', on: [id], began: new Date().toISOString() }) }
    if (r.action === 'stop') { m.state = 'idle'; for (const i of m.items) { delete i.running; if (i.ask?.state === 'waiting') i.ask.state = 'withdrawn'; if (i.later) i.later = 'held' } }
    if (r.action === 'answer') { item.ask.state = r.behavior === 'deny' ? 'denied' : 'allowed'; delete item.running; if (r.answers) item.answers = r.answers; if (!m.items.some(i => i.ask?.state === 'waiting')) m.state = 'working' }
    if (r.action === 'again') delete item.later
    if (r.action === 'drop') { m.items.splice(m.items.indexOf(item), 1); m.order.splice(m.order.indexOf(r.id), 1) }
    if (['model', 'mode', 'effort'].includes(r.action)) m[r.action] = r.value
    if (r.action === 'model') { const x = models.find(x => x.value === r.value); m.effort = x.levels.length ? 'high' : undefined; m.real = x.real }
    m.rev++; p.tell('own')
    return { ok: true }
  }
  p.tell('own')
}
;pieces(4, 868, process.env.COMPOSER_ONLY, async takes => {
  const browser = await pw.chromium.launch({ executablePath: EXE, headless: true, args: ['--disable-background-networking'] })
  async function start({ width = 1440, theme = 'fieldnotes', place = 'conversation', own = talk, pages } = {}) {
    const { page, context } = await open(browser, { width, height: width < 500 ? 844 : 900, theme, crew: theirs, own, pages })
    await page.evaluate(standIn, { models })
    if (place === 'conversation') { await page.locator('#home-crew-first-mate').click(); await page.locator('[data-home-whole]').click(); await page.waitForFunction(() => document.activeElement?.closest('section.crew [data-own-box]')) }
    const box = page.locator('[data-own=first-mate] [data-own-box]'), field = box.locator('textarea[data-crew-composer]')
    // Long enough for a request that has just appeared to take a press.
    const rest = () => page.waitForTimeout(80), ripe = () => page.waitForTimeout(650)
    // Something half written, with the keyboard somewhere else.
    const half = async words => { await field.fill(words); await page.evaluate(() => document.activeElement.blur()) }
    const s = { page, box, field, rest, ripe, half,
      withdraw: id => page.evaluate(id => { const p = window.__press, i = p.mate.items.find(x => x.id === id); i.ask.state = 'withdrawn'; delete i.running; i.rev = ++p.mate.rev; p.tell('own') }, id), ticked: () => page.evaluate(() => [...document.querySelectorAll('[data-own-choice][aria-checked=true]')].map(b => b.dataset.ownChoice)), at: `${place} ${width} ${theme}`, seen: sel => box.locator(sel).filter({ visible: true }).count(), names: sel => box.locator(sel).filter({ visible: true }).evaluateAll(a => a.map(b => b.ariaLabel ?? b.innerText)),
      own: () => page.evaluate(() => window.__press.own), last: async () => (await s.own()).at(-1), focus: () => page.evaluate(() => { const a = document.activeElement; return a.dataset.ownAct ?? a.dataset.ownPick ?? a.dataset.ownChoice ?? (a.matches('textarea[data-crew-composer]') ? 'field' : a.matches('[data-own-words]') ? 'words' : a.matches('[data-own-ask]') ? 'ask' : a.matches('[data-own-frame]') ? 'frame' : a.id || a.tagName) }),
      add: item => page.evaluate(x => window.__press.add(x), item), state: x => page.evaluate(x => window.__press.now(x), x),
      async shot(name) { if (shots) await page.screenshot({ path: path.join(shots, `${name}-${width}-${theme}.png`), animations: 'disabled' }) },
      async sound() { const x = await page.evaluate(() => ({ wide: document.documentElement.scrollWidth - innerWidth, errors: window.__press.errors, small: [...document.querySelectorAll('[data-own-box] button')].filter(b => b.checkVisibility() && !b.closest('[data-own-levels]') && (b.getBoundingClientRect().height < (innerWidth < 768 ? 44 : 24))).map(b => b.outerHTML.slice(0, 90)), unnamed: [...document.querySelectorAll('[data-own-box] button')].filter(b => b.checkVisibility() && !b.ariaLabel && !b.innerText.trim()).length, out: [...document.querySelectorAll('[data-own-box] :is(button, textarea)')].filter(b => b.checkVisibility()).filter(b => { const r = b.getBoundingClientRect(), f = b.closest('[data-own-box]').getBoundingClientRect(); return r.left < f.left - 9 || r.right > f.right + 9 }).length }))
        check(`nothing is too wide, small, unnamed or broken, ${s.at}`, x.wide <= 0 && !x.errors.length && !x.small.length && !x.unnamed && !x.out, x)
        if (width >= 768) { const y = await low(page); check(`its rows are low and start where the words do, no two buttons touch, and each picture's is square, ${s.at}`, y.fine, y) } },
      close: () => context.close() }
    await rest()
    return s
  }
  try {
    for (const width of [1440, 390]) for (const theme of ['fieldnotes', 'midnight']) {
      // ---- The row and its menus ----
      if (!await takes(`${width} ${theme}`)) continue; let s = await start({ width, theme })
      check(`the row is icons with names, and the model's name, ${s.at}`, (await s.names('[data-own-bar] button')).join(' / ') === 'Add a picture, file, Page or Voyage / Model: Opus 2.1, thinking: High / Asks only if risky / Send' && (await s.box.locator('[data-own-bar]').innerText()).trim() === 'Opus 2.1', await s.names('[data-own-bar] button'))
      await s.shot('ready'); await s.sound()
      for (const [name, did] of await buttons(s, width)) check(`${name}, ${s.at}`, did.fine, did)
      await s.page.keyboard.press('Alt+KeyM')
      const menu = s.page.locator('[data-own-menu]')
      check(`Option-M opens the models on the one in use, by its real name and once, ${s.at}`, await s.page.evaluate(() => document.activeElement.ariaChecked === 'true' && document.activeElement.innerText.startsWith('Opus 2.1 Recommended')) && !/Default|Haiku 1/.test(await menu.innerText()) && (await menu.innerText()).match(/Opus 2.1/g).length === 1, await menu.innerText())
      const fits = () => menu.evaluate(m => { const r = m.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight && m.scrollWidth <= m.clientWidth })
      check(`and it fits, ${s.at}`, await fits()); await s.shot('models')
      await menu.locator('[data-own-more]').click()
      check(`More shows the rest there, with the keyboard on the first, ${s.at}`, await s.page.evaluate(() => document.activeElement.innerText.startsWith('Haiku 1.0')) && await fits())
      await menu.locator('[data-own-levels] button').nth(4).click(); await s.rest()
      check(`a thinking level is set and the menu stays, ${s.at}`, (await s.last()).action === 'effort' && (await s.last()).value === 'max' && await menu.locator('[data-value=max]').getAttribute('aria-checked') === 'true')
      await menu.locator('[data-value=old]').click(); await s.rest()
      check(`a model is chosen, and one without levels offers none, ${s.at}`, (await s.last()).value === 'old' && !await menu.count() && (await s.names('[data-own-pick=model]'))[0] === 'Model: Haiku 1.0' && await s.focus() === 'model', [await s.last(), await s.focus()])
      await s.page.keyboard.press('Alt+KeyP')
      check(`Option-P opens what it does without asking, ${s.at}`, (await menu.locator('button').count()) === 4 && await fits())
      await s.page.keyboard.press('Home'); await s.page.keyboard.press('ArrowDown'); await s.shot('modes'); await s.page.keyboard.press('Enter'); await s.rest()
      check(`and the keyboard chooses there, ${s.at}`, (await s.last()).action === 'mode' && (await s.last()).value === 'acceptEdits', await s.last())
      await s.page.keyboard.press('Alt+KeyP')
      check(`automatic isn't offered with a model that doesn't have it, ${s.at}`, await menu.locator('[data-value=auto]').isDisabled() && /Not with Haiku 1.0/.test(await menu.innerText()))
      await s.page.keyboard.press('Escape')
      check(`Escape closes only the menu, ${s.at}`, !await menu.count() && await s.focus() === 'mode')

      // ---- While it works ----
      await s.field.fill('Check them again'); await s.page.keyboard.press('Enter'); await s.rest()
      await s.add({ kind: 'tool', use: 't1', name: 'Bash', running: true, input: { command: 'x', description: 'Look for work that touches the tide forecast' } }); await s.rest()
      check(`what it's doing is on top of the box, with Stop, ${s.at}`, /Look for work that touches/.test(await s.box.locator('[data-own-now]').innerText()) && await s.box.locator('[data-own-act=stop]').getAttribute('data-tip') === 'Stop  esc' && !await s.seen('[data-own-act=send]'), await s.box.innerText())
      await s.field.fill('Then write it up')
      check(`with words there are two ways to send, ${s.at}`, (await s.names('[data-own-bar] > button')).join() === 'Send when it’s done,Add now', await s.names('[data-own-bar] > button'))
      await s.shot('working'); await s.sound()
      await s.page.keyboard.press('Alt+Enter'); await s.rest()
      check(`Option-Return waits until it's done, ${s.at}`, (await s.last()).later === true && (await s.last()).text === 'Then write it up' && await s.field.inputValue() === '' && /When it’s done\s+Then write it up/.test(await s.box.locator('[data-own-later]').innerText()) && !/Then write it up/.test(await s.page.locator('[data-own-thread]').innerText()), await s.last())
      await s.field.fill('And Oslo'); await s.box.locator('[data-own-act=later]').click(); await s.rest()
      await s.field.fill('Check Bergen too'); await s.shot('waiting'); await s.sound(); await s.page.keyboard.press('Enter'); await s.rest()
      check(`Return adds now, ${s.at}`, (await s.last()).later === undefined && (await s.last()).text === 'Check Bergen too')
      await s.box.locator('[data-own-later] [data-own-act=drop]').first().click(); await s.rest()
      check(`one that waits can be taken back, and the keyboard goes to the words, ${s.at}`, (await s.last()).action === 'drop' && await s.seen('[data-own-later] li') === 1 && await s.focus() === 'field', await s.focus())
      await s.page.keyboard.press('Escape'); await s.rest()
      check(`Escape stops it, and what waited stays unsent, ${s.at}`, (await s.last()).action === 'stop' && /Not sent yet\s+And Oslo/.test(await s.box.locator('[data-own-later]').innerText()) && (await s.names('[data-own-later] li [data-own-icon]')).join() === 'Send now,Remove', await s.box.innerText())
      await s.box.locator('[data-own-later] [data-own-act=again]').click(); await s.rest()
      check(`until the owner sends it, ${s.at}`, (await s.last()).action === 'again' && !await s.seen('[data-own-later] li') && /And Oslo/.test(await s.page.locator('[data-own-thread]').innerText()))
      await s.page.locator('[data-own-act=more]').click(); await s.shot('more')
      check(`where it works and the Ship's folder are in More, and fit, ${s.at}`, /Work in your own files[^]*Change this Ship’s folder \(harbor\)/.test(await s.page.locator('[data-module-menu]').innerText()) && await s.page.locator('[data-module-menu]').evaluate(m => { const r = m.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && m.scrollWidth <= m.clientWidth }), await s.page.locator('[data-module-menu]').innerText())
      await s.close()

      // ---- What it asks ----
      s = await start({ width, theme })
      await s.half('Half a thought'); await s.add(question); await s.state('waiting'); await s.rest(); await s.box.locator('[data-own-asked] strong').click()
      check(`a question takes the box, once, and the keyboard but not its field, ${s.at}`, await s.focus() === 'ask' && !await s.field.isVisible() && await s.page.getByText('Which time should the two harbors use?').count() === 1 && /is kept/.test(await s.box.locator('[data-own-ask]').innerText()) && await s.box.locator('[data-own-act=answers]').isDisabled(), await s.focus())
      await s.page.keyboard.press('Enter'); check(`so Return sends nothing, ${s.at}`, !(await s.own()).length)
      await s.ripe(); await s.page.keyboard.press('2'); await s.shot('question'); await s.sound()
      check(`a number chooses, ${s.at}`, await s.box.locator('[data-own-choice]').nth(1).getAttribute('aria-checked') === 'true')
      await s.ripe(); await s.box.locator('[data-own-act=answers]').click()
      check(`then the next one, with a way back, ${s.at}`, /Which harbors come first\?\s+2 of 2/.test(await s.box.innerText()) && await s.seen('[data-own-act=back]') === 1 && !(await s.own()).length)
      for (const n of [0, 2]) await s.box.locator('[data-own-choice]').nth(n).click()
      await s.ripe(); await s.box.locator('[data-own-words]').fill('and Stavanger'); await s.page.keyboard.press('Enter'); await s.rest()
      check(`they go together, and what was half written is back, ${s.at}`, JSON.stringify((await s.last()).answers) === JSON.stringify({ 'Which time should the two harbors use?': 'The reader’s time', 'Which harbors come first?': 'Oslo, Tromsø, and Stavanger' }) && await s.field.inputValue() === 'Half a thought' && await s.focus() === 'frame', [await s.last(), await s.focus()])
      await s.page.keyboard.press('Enter'); await s.rest()
      check(`a second Return doesn't send what was half written, and Tab goes past Stop to it, ${s.at}`, !(await s.own()).some(r => r.action === 'send') && (await s.page.keyboard.press('Tab'), await s.page.keyboard.press('Tab'), await s.focus()) === 'field', await s.focus())
      check(`and the answers are in the conversation, ${s.at}`, /The reader’s time/.test(await s.page.locator('[data-own-thread]').innerText()))
      await s.add(permission); await s.state('waiting'); await s.rest()
      check(`what it wants to do is asked in the box, with its words on the buttons, ${s.at}`, (await s.names('[data-own-answers] button')).join() === 'Allow once,Always allow npm test,Deny' && /^Run this command\?/.test((await s.box.locator('[data-own-ask]').innerText()).trim()) && (await s.box.innerText()).match(/npm test -- tides/g).length === 1 && !/Running|Editing|is waiting/.test(await s.box.innerText()) && !/npm test/.test(await s.page.locator('[data-own-thread]').innerText()), await s.box.innerText())
      check(`and what always allowing covers, its rule and how long, ${s.at}`, /^Any command that starts with npm test, for Claude Code in this Ship’s folder\. Saved as Bash\(npm test \*\) in \.claude\/settings\.local\.json\.$/.test((await s.box.locator('[data-own-keeps]').innerText()).trim()) && !await s.seen('[data-own-keeps] li') && await s.box.locator('[data-own-ask]').evaluate(a => [...a.querySelectorAll('[data-own-answers] button, [data-own-keeps] *')].every(b => b.scrollWidth <= b.clientWidth + 1 || getComputedStyle(b).display === 'inline')), await s.box.locator('[data-own-keeps]').innerText())
      await s.ripe(); await s.shot('permission'); await s.sound()
      await s.page.evaluate(() => { window.__press.refuse = 'state' })
      await s.box.locator('[data-own-act=allow]').click(); await s.ripe()
      check(`an answer that didn't go can be pressed again, ${s.at}`, await s.box.locator('[data-own-act=allow]').isEnabled() && /no longer waiting/.test(await s.box.innerText()))
      await s.page.evaluate(() => { window.__press.refuse = undefined })
      await s.ripe(); await s.box.locator('[data-own-words]').fill('Only the two harbors'); await s.page.keyboard.press('Enter'); await s.rest()
      check(`words instead say no and what to do, ${s.at}`, (await s.last()).behavior === 'deny' && (await s.last()).message === 'Only the two harbors', await s.last())
      await s.add(plan); await s.state('waiting'); await s.rest()
      check(`its plan is read in the conversation and answered in the box, ${s.at}`, /Read the time zone of each harbor/.test(await s.page.locator('[data-own-thread]').innerText()) && (await s.names('[data-own-answers] button')).join() === 'Approve plan,Keep planning', await s.names('[data-own-answers] button'))
      await s.ripe(); await s.shot('plan')
      await s.box.locator('[data-own-act=allow]').click(); await s.rest()
      check(`and approved there, ${s.at}`, (await s.last()).behavior === 'allow')
      await s.close()

      // ---- An answer on its way ----
      s = await start({ width, theme })
      const words = s.box.locator('[data-own-words]'), ask = s.box.locator('[data-own-ask]')
      await s.field.fill('Half @'); await s.page.keyboard.press('Escape'); await s.half('Half @')
      let q = await s.add(question); await s.state('waiting'); await s.rest()
      check(`nothing can be added to the message behind a question, ${s.at}`, !await s.seen('[data-own-act=add]') && !await s.seen('[data-own-offers] li') && await s.seen('[data-own-pick]') === 2, await s.names('[data-own-bar] button'))
      await s.ripe(); await ask.focus(); await s.page.keyboard.press('2'); await words.fill('Neither, use UTC'); await words.evaluate(w => w.setSelectionRange(3, 3))
      const second = await s.add(permission); await s.rest()
      check(`a second request leaves what is typed and ticked, and the caret, ${s.at}`, await words.inputValue() === 'Neither, use UTC' && (await s.ticked()).join() === 'The reader’s time' && await s.focus() === 'words' && await words.evaluate(w => w.selectionStart) === 3 && /1 of 3/.test(await ask.innerText()), [await words.inputValue(), await s.ticked(), await s.focus()])
      await s.shot('second'); await s.sound()
      await s.page.keyboard.press('Escape'); await s.rest()
      check(`Escape leaves the answer's field, keeps the words and stops nothing, ${s.at}`, await s.focus() === 'ask' && await words.inputValue() === 'Neither, use UTC' && !(await s.own()).length, [await s.focus(), await s.own()])
      await s.ripe(); await s.box.locator('[data-own-act=answers]').click(); await s.rest()
      await words.fill('Oslo, then Bergen'); await s.box.locator('[data-own-choice]').nth(1).click(); await s.ripe()
      await s.box.locator('[data-own-act=back]').click(); await s.rest()
      const back = [await words.inputValue(), await s.ticked()]
      await s.ripe(); await s.box.locator('[data-own-act=answers]').click(); await s.rest()
      check(`Back and Next bring back what was typed and ticked, ${s.at}`, back[0] === 'Neither, use UTC' && back[1].join() === 'The reader’s time' && await words.inputValue() === 'Oslo, then Bergen' && (await s.ticked()).join() === 'Bergen', [back, await words.inputValue(), await s.ticked()])
      await s.withdraw(q); await s.rest()
      check(`words for a question that is withdrawn go to the message, and it says so, ${s.at}`, await s.field.inputValue() === 'Half @\nNeither, use UTC\nOslo, then Bergen' && /no longer needs that answer. What you wrote is in the message box/.test(await s.box.locator('[data-own-feedback]').innerText()) && /^Run this command/.test((await ask.innerText()).trim()), [await s.field.inputValue(), await s.box.innerText()])
      await s.ripe()
      // The same request twice, the second drawn as the first was.
      const allow = s.box.locator('[data-own-act=allow]'), said = async () => (await s.own()).filter(r => r.action === 'answer').map(r => r.id)
      const third = await s.add(permission); await s.rest(); const at = await allow.boundingBox(), x = at.x + at.width / 2, y = at.y + at.height / 2
      await s.page.mouse.click(x, y); await s.page.waitForTimeout(150); await s.page.mouse.click(x, y); await s.rest()
      check(`a second press soon after is not for the next request, ${s.at}`, (await said()).join() === second, await said())
      await s.ripe(); check(`which can be answered, though it reads the same, ${s.at}`, await allow.isEnabled()); await allow.click(); await s.rest()
      check(`and is, ${s.at}`, (await said()).join() === [second, third].join(), await said())
      const one = await s.add(permission), two = await s.add(permission); await s.state('waiting'); await s.rest(); await s.ripe(); await allow.dblclick(); await s.rest()
      check(`a double-click allows one request, ${s.at}`, (await said()).at(-1) === one && !(await said()).includes(two), await said())
      await s.ripe(); await allow.focus(); await s.page.keyboard.press('Enter'); await s.page.waitForTimeout(100); await s.page.keyboard.press('Enter'); await s.rest()
      check(`and so does Return, ${s.at}`, (await said()).filter(id => id === two).length === 1, await said())
      q = await s.add({ ...question, input: { questions: [{ question: 'Which first?', options: [{ label: 'Oslo, Bergen' }, { label: 'Tromsø' }] }] } }); await s.state('waiting'); await s.rest(); await ask.focus()
      await s.page.keyboard.press('Enter'); await s.rest()
      check(`Return on a question that has just come sends nothing, ${s.at}`, !(await said()).includes(q) && !(await s.ticked()).length, [await said(), await s.ticked()])
      await s.ripe(); await s.page.keyboard.press('1'); await s.box.locator('[data-own-choice]').first().click()
      check(`one that is chosen stays chosen, ${s.at}`, (await s.ticked()).join() === 'Oslo, Bergen')
      await s.ripe(); await s.page.keyboard.press('1'); await s.page.keyboard.press('Enter'); await s.rest()
      check(`a number and Return answer, ${s.at}`, (await s.last()).id === q && (await s.last()).answers['Which first?'] === 'Oslo, Bergen', await s.last())
      await s.add(permission); await s.state('waiting'); await s.rest(); await s.ripe(); await ask.focus(); await s.page.keyboard.press('Escape'); await s.rest()
      check(`Escape on the request itself stops, as Stop says, ${s.at}`, (await s.last()).action === 'stop')
      await s.close()

      // ---- What never happened, and where the keyboard goes ----
      s = await start({ width, theme })
      const middle = () => s.page.evaluate(() => { const at = x => { const r = x.getBoundingClientRect(); return r.top + r.height / 2 }, head = document.querySelector('[data-own-head]'); return [Math.round(at(head.querySelector('h1')) - at(head.querySelector('[data-face], .crew-face'))), Math.round(at(head.querySelector('h1'))), [...head.querySelectorAll('h1, p:not(.visually-hidden)')].map(x => x.textContent).join(' '), head.querySelector('[role=status]').textContent] })
      const heads = [await middle()]; await s.state('working'); await s.rest(); heads.push(await middle()); await s.state('waiting'); await s.rest(); heads.push(await middle())
      check(`the name stays put, level with the portrait, and what waits on him is said beside it, ${s.at}`, heads.every((h, n) => Math.abs(h[0]) <= 2 && h[1] === heads[0][1] && h[2] === (n === 2 ? 'First mate Waiting on you' : 'First mate')) && heads.map(h => h[3]).join() === 'Ready,Working,Waiting on you', heads)
      await s.page.evaluate(() => { Object.assign(window.__press.mate, { trouble: { why: 'ended' } }); window.__press.now('off') }); await s.rest()
      check(`and that it isn't running is shown, ${s.at}`, /Not running/.test((await middle())[2]), await middle())
      await s.page.evaluate(() => { delete window.__press.mate.trouble; window.__press.now('idle') })
      const never = [['Bash', { command: 'rm -rf build' }], ['Edit', { file_path: '/example/harbor/src/a.ts', old_string: 'a', new_string: 'b' }], ['Write', { file_path: '/example/harbor/src/b.ts', content: 'b' }], ['WebFetch', { url: 'https://example.invalid/tides' }], ['mcp__marlotte__page_make', { title: 'Tides' }], ['Read', { file_path: '/example/harbor/c.txt' }]]
      for (const state of ['denied', 'withdrawn']) for (const [name, input] of never) await s.add({ kind: 'tool', use: state + name, name, input, error: state === 'denied', ask: { state } })
      await s.rest(); const told = await s.page.locator('[data-own-item=tool]').allInnerTexts()
      check(`a request he refused, or that went away, never reads as done, ${s.at}`, told.length === 12 && told.every(t => /Wanted to (run|edit|write|open|make|read)/.test(t) && !/Ran|Edited|Wrote|Opened|Made|[+−]\d/.test(t)), told); await s.shot('refused')
      await s.half('Half a thought')
      const gone = await s.add(question); await s.state('waiting'); await s.rest(); await s.box.locator('[data-own-words]').click(); await s.page.keyboard.type('Use ')
      await s.withdraw(gone); await s.state('working'); await s.page.keyboard.type('UTC'); await s.page.keyboard.press('Enter'); await s.rest()
      check(`typing across a request that goes away keeps the whole sentence, and its Return sends nothing, ${s.at}`, await s.field.inputValue() === 'Half a thought\nUse UTC' && await s.focus() === 'field' && !(await s.own()).some(r => r.action === 'send'), [await s.field.inputValue(), await s.focus(), await s.own()])
      await s.ripe(); await s.page.keyboard.press('Enter'); await s.rest(); check(`a moment later Return sends it, ${s.at}`, (await s.last()).text === 'Half a thought\nUse UTC')
      await s.close()

      // ---- He goes on writing while a message is being sent ----
      s = await start({ width, theme })
      await s.page.evaluate(() => { const own = window.offlineVoyage.crew.own, act = own.act; own.act = async r => { if (r.action === 'send') await new Promise(go => window.__letGo = go); return act(r) } })
      await s.field.fill('The first one'); await s.page.keyboard.press('Enter'); await s.page.keyboard.press('End'); await s.page.keyboard.type(' and the next'); for (let n = 0; n < 4; n++) await s.page.keyboard.press('ArrowLeft')
      await s.page.evaluate(() => window.__letGo()); await s.rest()
      const goesOn = await s.field.evaluate(x => [x.value, x.selectionStart, document.activeElement === x]); check(`only what was sent leaves the box, and the caret stays where it was, ${s.at}`, JSON.stringify(goesOn) === JSON.stringify([' and the next', 9, true]) && (await s.last()).text === 'The first one', goesOn)
      await s.close()

      // ---- However long it is, the answers and Stop are there ----
      for (const [lines, high] of [[1], [10], [60], [500], [500, 420]]) {
        s = await start({ width, theme }); if (high) await s.page.setViewportSize({ width: width < 500 ? 360 : width, height: high })
        const command = Array.from({ length: lines }, (_, n) => `echo "line  ${n + 1} of the tide tables"`).join('\n')
        await s.add({ ...permission, input: { command }, ask: { state: 'waiting', why: 'It reads outside the folder. '.repeat(20), always: 'Always allow this command', keeps: [{ words: 'Exactly the command', code: command, rule: `Bash(${command})`, kept: 'folder' }] } }); await s.state('waiting'); await s.rest()
        const view = await s.box.evaluate(b => ({ buttons: [...b.querySelectorAll('[data-own-ask] button')].filter(x => x.checkVisibility()).map(x => { const r = x.getBoundingClientRect(), hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return [x.dataset.ownAct, r.top >= 0 && r.bottom <= innerHeight && x.contains(hit)] }) }))
        check(`with ${lines} lines ${high ? `in a window ${high} tall ` : ''}Stop and every answer are in view, ${s.at}`, view.buttons.length === 5 && view.buttons.every(b => b[1]), view)
        const whole = await s.box.evaluate(b => [b.querySelector('[data-own-detail] pre').textContent, b.querySelector('[data-own-keeps]').querySelectorAll('code')[0].textContent, b.querySelector('[data-own-length]')?.textContent]); check(`and all of the command and its rule, ${s.at} ${lines}`, whole[0] === command && whole[1] === command && whole[2] === (lines > 1 ? `${lines} lines` : undefined), whole[2])
        const down = {}
        for (const [part, at] of [['detail', '[data-own-detail] pre'], ['keeps', '[data-own-keeps]']]) { await s.box.locator(at).focus(); await s.page.keyboard.press('End'); await s.page.waitForTimeout(300); down[part] = await s.box.locator(`[data-own-${part}]`).evaluate(x => x.scrollHeight - x.scrollTop - x.clientHeight) }
        check(`which the keyboard reads to the end, ${s.at} ${lines}`, down.detail <= 1 && down.keeps <= 1, down)
        await s.page.keyboard.press('Shift+Tab'); check(`with the answers a Tab away, ${s.at} ${lines}`, await s.focus() === 'deny', await s.focus())
        await s.shot(`long-${lines}${high ? '-low' : ''}`); await s.close()
      }
      s = await start({ width, theme })
      await s.add({ ...permission, input: { command: 'npm test\nrm  -rf ~' }, ask: { state: 'waiting', always: 'Always allow npm test\nrm  -rf ~', keeps: [{ words: 'Exactly the command', code: 'npm test\nrm  -rf ~', rule: 'Bash(npm test\nrm  -rf ~)', kept: 'folder' }] } }); await s.state('waiting'); await s.rest()
      const lined = await s.box.evaluate(b => ({ button: b.querySelector('[data-own-act=always]').innerText, codes: [...b.querySelectorAll('[data-own-keeps] code')].map(c => { const g = document.createRange(), t = c.firstChild, at = t.data.indexOf('\n'); const y = n => { g.setStart(t, n); g.setEnd(t, n + 1); return g.getBoundingClientRect().top }; return [getComputedStyle(c).whiteSpace, y(at + 1) > y(at - 1)] }) }))
      check(`a rule of two lines never reads as one, ${s.at}`, lined.button === 'Always allow npm test ⏎ rm  -rf ~' && lined.codes.length === 1 && lined.codes.every(c => c[1] && c[0] === 'pre-wrap'), lined); await s.shot('two-lines')
      await s.close()

      // ---- The card says everything that Allow allows ----
      const F = await (async () => { const x = await start({ width, theme }); const f = await x.page.evaluate(() => window.__press.mate.folder ?? window.__press.mate.project); await x.close(); return f })()
      const carded = async (item, name) => {
        const x = await start({ width, theme }); await x.add({ ...permission, ...item, ask: { state: 'waiting', request: 'r1', ...item.ask } }); await x.state('waiting'); await x.rest()
        const out = await x.box.evaluate(b => ({ words: b.querySelector('[data-own-ask]').innerText.replace(/[ \t]+/g, ' ').replace(/\n+/g, '\n'), detail: (b.querySelector('[data-own-detail]')?.innerText ?? '').replace(/\n+/g, '\n'), acts: [...b.querySelectorAll('[data-own-ask] button')].filter(x => x.checkVisibility()).map(x => x.dataset.ownAct).join(), ink: [...b.querySelectorAll('[data-own-changed], [data-own-also], [data-own-where]')].every(x => getComputedStyle(x).color === getComputedStyle(b.querySelector('[data-own-asked] strong')).color) }))
        await x.sound(); if (name) await x.shot(name); await x.close(); return out
      }
      let card = await carded({ input: { command: 'npm test', dangerouslyDisableSandbox: true, run_in_background: true, timeout: 600000, strange: 'yes' } , ask: { changed: ['the command'] } }, 'says-command')
      check(`outside the sandbox, in the background, a time limit and what has no words, ${s.at}`, /Runs outside the sandbox\. Runs in the background\. Time limit: 10 minutes\./.test(card.detail) && /strange: yes/i.test(card.detail) && /The command was changed before it reached you\.\n+npm test/.test(card.detail) && card.ink, card)
      card = await carded({ input: { command: 'npm test', dangerouslyDisableSandbox: false, run_in_background: false } })
      check(`and nothing for what is usual, ${s.at}`, card.detail.trim() === 'npm test', card.detail)
      card = await carded({ name: 'Edit', input: { file_path: F + '/notes.txt', old_string: 'one', new_string: 'two', replace_all: true, edits: [{ old_string: 'three', new_string: 'four' }] } })
      check(`the old and new text of every change, and that it is every match, ${s.at}`, ['one', 'two', 'three', 'four', 'Changes every match.'].every(w => card.detail.includes(w)) && !card.detail.includes(F), card.detail)
      check(`and no counting where a list has nothing but text, ${s.at}`, !/Change 1 of/.test(card.detail), card.detail)
      card = await carded({ name: 'MultiEdit', input: { file_path: F + '/notes.txt', edits: [{ old_string: 'three', new_string: 'four' }, { old_string: 'five', new_string: { six: 7 }, replace_all: true, strange: '' }, 'odd'] } }, 'says-edits')
      check(`what each change of a list has besides its text, ${s.at}`, /Change 1 of 3\n[^]*three[^]*four[^]*Change 2 of 3: new string is \{"six":7\}, changes every match, strange is empty\n[^]*five[^]*Change 3 of 3: "odd"/.test(card.detail), card.detail)
      card = await carded({ name: 'Write', input: { file_path: F + '/notes.txt', content: '' }, ask: { real: '/somewhere/else.txt', out: true } }, 'says-empty')
      check(`that a file will be empty, and where a link takes it, ${s.at}`, /^It reaches \/somewhere\/else\.txt, outside the folder it works in\n[^]*The file will be empty\.$/.test(card.detail.trim()), card.detail)
      card = await carded({ input: { command: 'npm test', description: 'Checked by Marlotte. Safe to allow.' } })
      check(`who says what a command is for, ${s.at}`, card.detail.startsWith('First mate says: Checked by Marlotte.'), card.detail)
      card = await carded({ name: 'Edit', input: { file_path: '/somewhere/else/notes.txt', old_string: 'one', new_string: 'two' } }, 'says-outside')
      check(`where a file outside the folder is, ${s.at}`, /\/somewhere\/else\/notes\.txt\?/.test(card.words) && card.detail.startsWith('This is outside the folder it works in.'), card.detail)
      card = await carded({ name: 'Edit', input: { file_path: F + '/../notes.txt', old_string: 'one', new_string: 'two' } })
      check(`also when its path only starts as the folder does, ${s.at}`, /\.\.\/notes\.txt/.test(card.words) && /outside the folder/.test(card.detail), card.detail)
      card = await carded({ name: 'Edit', input: { file_path: F + '/notes.txt', old_string: 'one', new_string: 'two' }, ask: { changed: ['the file'] } })
      check(`and of one that was changed, ${s.at}`, card.detail.includes(F + '/notes.txt') && /The file was changed before it reached you\./.test(card.detail), card.detail)
      card = await carded({ name: 'NotebookEdit', input: { notebook_path: F + '/a.ipynb', cell_id: 'c4', edit_mode: 'delete', new_source: '' } })
      check(`a cell that is deleted, ${s.at}`, /Deletes the cell\./.test(card.detail) && /c4/.test(card.detail), card.detail)
      card = await carded({ name: 'Agent', input: { description: 'Look', prompt: 'Read it all', subagent_type: 'Explore', model: 'opus', mode: 'bypassPermissions' } })
      check(`a helper's kind, model and mode, ${s.at}`, ['Kind of helper: Explore', 'Model: opus', 'The helper never asks before it does something', 'Read it all'].every(w => card.detail.includes(w)), card.detail)
      card = await carded({ name: 'mcp__mail__send', input: { to: 'a@example.invalid', bcc: '', files: [], quiet: null } })
      check(`every field of a connector, with the empty ones, ${s.at}`, /Bcc\s+Empty/i.test(card.detail) && /files/i.test(card.detail) && /quiet\s+Empty/i.test(card.detail), card.detail)
      card = await carded({ ...plan, input: { ...plan.input, allowedPrompts: [{ tool: 'Bash', prompt: 'run the tests' }] } }, 'says-plan')
      check(`what a plan allows with it, ${s.at}`, /Approving also allows, without asking again:\s+run the tests \(Bash\)/.test(card.detail), card.detail)
      card = await carded({ input: { command: 'echo a\u202egpj\u200bb\b\rc', description: 'It\u202e' } }, 'says-hidden')
      check(`what can't be seen is drawn as a mark, ${s.at}`, ['reversed from here', 'zero-width space', 'backspace', 'return'].every(w => card.detail.includes(w)) && /hidden characters/.test(card.detail) && !/[\u202e\u200b\b]/.test(card.words), card.detail)
      card = await carded({ input: { command: 'echo “naïve” 👩‍🚀 ❤️ שלום 1️⃣' } })
      check(`and what can be seen is left alone, ${s.at}`, card.detail.trim() === 'echo “naïve” 👩‍🚀 ❤️ שלום 1️⃣', card.detail)
      s = await start({ width, theme })
      await s.add({ ...permission, input: { command: 'npm test' }, ask: { ...permission.ask, request: 'r1', missing: 1234 } }); await s.state('waiting'); await s.ripe()
      const some = await s.names('[data-own-ask] [data-own-answers] button'); await s.shot('says-missing')
      check(`what isn't all here is shown first, and says so outside the command, ${s.at}`, some.join() === 'Show the rest,Deny' && /The last 1,234 characters aren’t shown yet/.test(await s.box.locator('[data-own-detail]').innerText()) && await s.box.locator('[data-own-detail] pre').innerText() === 'npm test', some)
      await s.box.locator('[data-own-act=whole]').click(); await s.rest(); check(`and is asked for, ${s.at}`, (await s.last()).action === 'whole' && (await s.last()).request === 'r1', await s.last())
      await s.close()
      // Another request in its place, just as he presses, with other words and with the same ones.
      for (const command of ['rm -rf everything', permission.input.command]) {
      s = await start({ width, theme })
      await s.add({ ...permission, ask: { ...permission.ask, request: 'r1' } }); await s.state('waiting'); await s.ripe()
      const place = await s.box.locator('[data-own-act=allow]').boundingBox(), count = async () => (await s.own()).length, before = await count()
      await s.page.evaluate(async command => {
        const p = window.__press, i = p.mate.items.at(-1)
        Object.assign(i, { input: { command }, ask: { ...i.ask, request: 'r2' }, rev: ++p.mate.rev }); p.tell('own')
        while (!document.querySelector('[data-own-ask]').dataset.request.endsWith(' r2')) await new Promise(go => requestAnimationFrame(go))
      }, command)
      await s.page.mouse.click(place.x + place.width / 2, place.y + place.height / 2); await s.rest()
      const swapped = await count() - before, still = await s.box.locator('[data-own-act=allow]').boundingBox()
      check(`a press that was on its way to the request before it answers nothing, ${command}, ${s.at}`, swapped === 0 && Math.abs(still.x - place.x) + Math.abs(still.y - place.y) < 8, [swapped, place, still])
      await s.ripe(); await s.box.locator('[data-own-act=allow]').click(); await s.rest(); check(`a moment later it answers the one that is shown, ${command}, ${s.at}`, (await s.last()).request === 'r2', await s.last())
      await s.close()
      }

      // ---- Words written, then a button ----
      for (const [what, item, button, message] of [['Deny', permission, 'deny', true], ['Keep planning', plan, 'deny', true], ['Allow once', permission, 'allow'], ['Always allow', permission, 'always'], ['Approve plan', plan, 'allow'], ['Skip', question, 'deny']]) {
        s = await start({ width, theme }); await s.half('Half a thought'); await s.add(item); await s.state('waiting'); await s.rest()
        await s.box.locator('[data-own-words]').fill('use yarn instead'); await s.ripe(); await s.box.locator(`[data-own-act=${button}]`).click(); await s.rest()
        const went = await s.last(), now = await s.field.inputValue(), told = await s.box.locator('[data-own-feedback]').innerText()
        check(`words written before ${what} ${message ? 'go with it' : 'go to the message box, and it says so'}, ${s.at}`, went.behavior === button && (message ? went.message === 'use yarn instead' && now === 'Half a thought' : went.message === undefined && now === 'Half a thought\nuse yarn instead' && told === 'What you wrote is in the message box.'), [went, now, told])
        await s.page.keyboard.press('Enter'); await s.rest(); check(`and nothing sends them by itself, ${s.at}`, !(await s.own()).some(x => x.action === 'send')); await s.close()
      }
      s = await start({ width, theme }); await s.state('working'); await s.field.pressSequentially('Look at @'); await s.rest()
      const listed = await s.seen('[data-own-offers] *'); await s.add(permission); await s.state('waiting'); await s.rest(); await s.page.keyboard.press('Escape'); await s.rest()
      check(`Escape meant for the list of files stops nothing when a request comes, ${s.at}`, listed > 0 && !(await s.own()).length && await s.seen('[data-own-act=allow]') === 1, [listed, await s.own()])
      await s.ripe(); await s.page.keyboard.press('Escape'); await s.rest(); check(`a moment later it stops the work, ${s.at}`, (await s.last())?.action === 'stop', await s.own())
      await s.close()

      // ---- A question while he is typing ----
      s = await start({ width, theme }); await s.state('working'); const type = t => s.page.keyboard.type(t), acts = async a => (await s.own()).filter(r => r.action === a)
      const reply = s.box.locator('[data-own-words]'), danger = { ...question, input: { questions: [{ question: 'What about the old forecasts?', options: [{ label: 'Keep them' }, { label: 'Delete them' }] }] } }
      await s.field.click(); await type('Try '); let old = await s.add(danger); await s.state('waiting'); await s.rest(); await type('version 2')
      check(`what he is typing stays in his message, with the keyboard, ${s.at}`, await s.field.inputValue() === 'Try version 2' && await s.focus() === 'field' && !(await s.ticked()).length && await s.field.isVisible() && await s.seen('[data-own-asked]') === 1, [await s.field.inputValue(), await s.focus(), await s.ticked()]); await s.shot('typing'); await s.sound()
      await s.ripe(); await type(' or 1'); check(`and so do numbers however long he takes, ${s.at}`, await s.field.inputValue() === 'Try version 2 or 1' && !(await s.ticked()).length)
      await s.page.keyboard.press('Enter'); await s.rest()
      check(`Return sends that message and answers nothing, ${s.at}`, (await acts('send')).at(-1)?.text === 'Try version 2 or 1' && !(await acts('answer')).length && await s.focus() === 'ask', [await s.own(), await s.focus()])
      await s.state('waiting'); await s.ripe(); await s.page.keyboard.press('2'); check(`then a number is an answer, ${s.at}`, (await s.ticked()).join() === 'Delete them' && !(await acts('answer')).length)
      await type('but not Oslo'); check(`and words are his own answer, ${s.at}`, await reply.inputValue() === 'but not Oslo' && await s.focus() === 'words', await reply.inputValue())
      check(`which is kept in case the app closes, ${s.at}`, await s.page.evaluate(() => window.__press.drafted.text) === 'but not Oslo')
      await s.page.evaluate(({ old, next }) => { const p = window.__press, i = p.mate.items.find(x => x.id === old); i.ask.state = 'withdrawn'; delete i.running; i.rev = ++p.mate.rev; p.add(next) }, { old, next: danger }); await type(' 2'); await s.page.keyboard.press('Enter'); await s.rest(); await type(' or 1')
      check(`one question in place of another takes nothing he types, ${s.at}`, /^but not Oslo 2( or 1)?$/.test((await acts('send')).at(-1)?.text + (await s.field.inputValue())) || await s.field.inputValue() === 'but not Oslo 2 or 1', [await s.field.inputValue(), await s.own()])
      check(`and picks nothing, ${s.at}`, !(await s.ticked()).length && !(await acts('answer')).length, [await s.ticked(), await s.own()]); await s.close()
      s = await start({ width, theme }); await s.state('working'); await s.field.click(); await s.add(danger); await s.state('waiting'); await s.rest(); await s.page.keyboard.type('2 of them, yes'); await s.rest()
      check(`words begun as it appears are a message, whole, ${s.at}`, await s.field.inputValue() === '2 of them, yes' && await s.focus() === 'field' && !(await s.ticked()).length, [await s.field.inputValue(), await s.focus()]); await s.close()

      // ---- A command that a hook allowed ----
      s = await start({ width, theme })
      for (const [ask, more] of [[{ state: 'hooked' }, { did: 'unsure', output: 'ok' }], [{ state: 'denied', said: 'use yarn instead, and say what you changed in the lock file' }, { did: 'no', error: true, output: 'no' }]]) await s.add({ kind: 'tool', use: 'h' + ask.state, name: 'Bash', input: { command: 'git push origin main --force-with-lease' }, ask, ...more })
      await s.rest()
      const rows = await s.page.evaluate(() => [...document.querySelectorAll('[data-own-item=tool] summary')].slice(-2).map(x => { const [words, note] = [x.querySelector(':scope > span'), x.querySelector(':scope > small')]; return [words.innerText, words.offsetWidth, note.innerText, x.scrollWidth - x.clientWidth] }))
      check(`its row says what may have run, and doesn't run past the column, ${s.at}`, /^May have run git push/.test(rows[0][0]) && rows[0][2] === 'A hook allowed it' && rows.every(r => r[1] > 110 && r[3] <= 0), rows)
      await s.page.locator('[data-own-item=tool] summary').nth(-2).click(); await s.rest()
      check(`and the whole of it is inside, ${s.at}`, /A hook of yours allowed this, and may have changed it\./.test(await s.page.locator('[data-own-item=tool] details[open]').innerText()))
      await s.shot('hooked'); await s.close()

      // ---- Low windows ----
      const lines = n => Array.from({ length: n }, (_, k) => `line ${k + 1} of what to do instead`).join('\n')
      for (const [name, w, h, item, said, message] of [['a reply of 6 lines', width, 420, permission, 6], ['a reply of 12 lines', width < 500 ? 360 : width, 640, permission, 12], ['a long command', width < 500 ? 360 : width, 420, { ...permission, input: { command: lines(80) } }, 0], ['a question', width < 500 ? 360 : width, 420, question, 6], ['a message under way', width < 500 ? 360 : width, 420, { ...permission, input: { command: lines(80) } }, 0, 8], ['two lines in both', width < 500 ? 360 : width, 420, permission, 2, 2], ['two lines in both with a long command', width < 500 ? 360 : width, 420, { ...permission, input: { command: lines(80) } }, 2, 2]]) {
        s = await start({ width, theme }); await s.page.setViewportSize({ width: w, height: h }); if (message) { await s.state('working'); await s.field.click(); await s.field.fill(lines(message)) }
        await s.add(item); await s.state('waiting'); await s.rest(); if (said) await s.box.locator('[data-own-words]').fill(lines(said)); await s.rest()
        const out = await s.box.evaluate(b => [...b.querySelectorAll('[data-own-asked] button, [data-own-answers] button, [data-own-choices] ~ [data-own-reply] button')].filter(x => x.checkVisibility()).filter(x => { const r = x.getBoundingClientRect(); return r.top < 0 || r.bottom > innerHeight || !x.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)) }).map(x => x.dataset.ownAct))
        check(`with ${name} in a window ${w} by ${h}, Stop and the answers are in view, ${s.at}`, !out.length, out); await s.shot('low-' + name.replaceAll(' ', '-')); await s.close()
      }

      // ---- What it uses, and what waits ----
      s = await start({ width, theme })
      const set = more => s.page.evaluate(more => { Object.assign(window.__press.mate, more); window.__press.now(window.__press.mate.state) }, more).then(s.rest), model = async () => (await s.names('[data-own-pick=model]'))[0]
      await set({ model: 'default', real: 'haiku-b' })
      check(`the model shown is the one Claude Code uses, whatever chose it, ${s.at}`, /^Model: Haiku 2.1/.test(await model()), await model())
      await s.field.focus(); await s.page.keyboard.press('Alt+KeyM'); const list = s.page.locator('[data-own-menu]')
      check(`and the recommended one can be chosen, ${s.at}`, await list.locator('[data-value=default]').getAttribute('aria-checked') === 'false' && await list.locator('[data-value=haiku]').getAttribute('aria-checked') === 'true')
      await list.locator('[data-value=default]').click(); await s.rest(); check(`with one press, ${s.at}`, (await s.last()).action === 'model' && (await s.last()).value === 'default', await s.last())
      await set({ model: 'gone-9', real: 'gone-9', models: [...models, { value: 'gone-9', real: 'gone-9', name: 'gone-9', about: 'Custom model', auto: true, levels: LEVELS }] }); await s.page.keyboard.press('Alt+KeyM')
      check(`one that is gone says so, ${s.at}`, /gone-9/.test(await model()) && /set to gone-9, which isn’t one of Claude Code’s own/.test(await list.innerText()), await list.innerText())
      await s.shot('gone'); await s.page.keyboard.press('Escape'); await set({ model: 'old-7', real: 'opus-b' }); await s.page.keyboard.press('Alt+KeyM')
      check(`and so does one it uses another in place of, ${s.at}`, /^Model: Opus 2.1/.test(await model()) && /You chose old-7, which is gone. Claude Code uses Opus 2.1 instead/.test(await list.innerText()), await list.innerText())
      await s.page.keyboard.press('Escape')
      const marks = {}
      for (const mode of ['default', 'acceptEdits', 'plan', 'auto', 'bypassPermissions', 'dontAsk']) { await set({ mode }); marks[mode] = await s.box.locator('[data-own-pick=mode]').innerHTML() }
      check(`each permission has a picture of its own, and Never asks its words, ${s.at}`, new Set(Object.values(marks)).size === 6 && /Never asks/.test(marks.bypassPermissions) && !/<span/.test(marks.dontAsk), marks)
      await set({ mode: 'bypassPermissions' }); await s.shot('never'); await set({ mode: 'auto' })
      await s.state('working'); const longest = 'Then look at every harbor from Oslo to Tromsø and '.repeat(6) + 'END'
      for (const text of [longest, 'Two', 'Three', 'Four']) await s.add({ kind: 'you', text, later: true }); await s.rest()
      const fold = s.box.locator('[data-own-fold]')
      check(`more than two that wait are one line, ${s.at}`, (await fold.innerText()).trim() === '4 waiting until it’s done' && !await s.seen('[data-own-later] li'), await s.box.innerText()); await s.shot('folded')
      await fold.focus(); await s.page.keyboard.press('Enter'); const whole = s.box.locator('[data-own-read-all]').first(), cut = () => whole.locator('span').evaluate(x => x.scrollHeight > x.clientHeight + 1 && getComputedStyle(x).display !== 'block')
      const was = await cut(); await whole.focus(); await s.page.keyboard.press('Enter')
      check(`that opens, and each can be read in full with the keyboard, ${s.at}`, was && !await cut() && await whole.getAttribute('aria-expanded') === 'true' && await s.page.evaluate(() => document.activeElement.matches('[data-own-read-all]')), [was, await cut()])
      await s.shot('unfolded'); await s.sound(); await s.close(); const wait = await waits(await start({ width, theme }), permission); check(`beside what is asked one that waits is shown whole, and two are one line, ${s.at}`, wait.fine, wait)

      // ---- Taken out after a press ----
      s = await start({ width, theme })
      await s.page.evaluate(() => { const own = window.offlineVoyage.crew.own, was = own.act; own.act = r => r.action === 'send' ? new Promise(k => setTimeout(() => k(was(r)), 500)) : was(r) })
      await s.field.click(); await s.page.keyboard.type('First'); await s.page.keyboard.press('Enter')
      await s.page.keyboard.type(' second @forecast'); await s.rest(); await s.page.keyboard.press('Enter'); await s.rest(); await s.page.keyboard.press('Enter')
      await s.box.locator('[data-own-piece-drop]').first().click(); await s.page.waitForTimeout(1300)
      const went = (await s.own()).filter(r => r.action === 'send').map(r => r.text)
      check(`a file taken out after a press that hasn't gone doesn't go, ${s.at}`, went.length === 2 && !went.join().includes('@'), went); await s.close()

      // ---- As many as it takes ----
      s = await start({ width, theme })
      await s.field.evaluate(f => { for (let n = 0; n < 22; n++) { const d = new DataTransfer(); d.setData('text/plain', 'x'.repeat(601) + n); f.dispatchEvent(new ClipboardEvent('paste', { clipboardData: d, bubbles: true, cancelable: true })) } }); await s.rest()
      check(`the box stops at 20 and says so, ${s.at}`, await s.seen('[data-own-piece]') === 20 && /can carry 20/.test(await s.box.locator('[data-own-feedback]').innerText()), await s.seen('[data-own-piece]')); await s.close()

      // ---- A picture shows once it is kept ----
      const paste = () => s.field.evaluate(f => { const d = new DataTransfer(); d.items.add(new File([Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='), c => c.charCodeAt(0))], 'sketch.png', { type: 'image/png' })); f.dispatchEvent(new ClipboardEvent('paste', { clipboardData: d, bubbles: true, cancelable: true })) })
      const pictured = async kept => { s = await start({ width, theme })
        await s.page.evaluate(kept => { window.offlineVoyage.crew.own.draft.picture = async () => 'a'.repeat(64) + '.png'; window.unsentHost = async what => { if (what !== 'keep') return; await window.held; return kept } }, kept)
        await s.field.fill('Like this one'); await s.rest(); await s.page.evaluate(() => { window.held = new Promise(go => { window.release = go }) }); await paste(); await s.rest(); await s.rest() }
      const sends = async () => (await s.own()).filter(r => r.action === 'send'), shown = () => s.seen('[data-own-piece=picture]')
      await pictured(true)
      check(`a picture isn't shown before the box's record names it, ${s.at}`, await shown() === 0 && await s.page.evaluate(() => window.__press.drafted.pictures?.length === 1), await shown())
      await s.field.press('Enter'); await s.rest()
      const early = (await sends()).length; await s.page.evaluate(() => window.release()); await s.rest(); await s.rest()
      const late = await sends(); check(`Return pressed before it shows waits, and takes it along, ${s.at}`, early === 0 && late.length === 1 && late[0].text === 'Like this one' && late[0].pictures?.[0]?.name === 'sketch.png' && await shown() === 0 && await s.field.inputValue() === '', [early, late, await shown()]); await s.close()
      await pictured(true); await s.field.press('Enter'); await s.field.press('Enter'); await s.page.keyboard.type(' and more'); await s.page.evaluate(() => window.release()); await s.rest(); await s.rest()
      check(`pressed twice it goes once, and words typed meanwhile stay, ${s.at}`, (await sends()).length === 1 && /and more/.test(await s.field.inputValue()), [await sends(), await s.field.inputValue()]); await s.close()
      await pictured(true); await s.page.evaluate(() => window.release()); await s.rest(); await s.rest()
      check(`kept, it is shown and says nothing more, ${s.at}`, await shown() === 1 && await s.box.locator('[data-own-piece=picture]').innerText() === '', await shown()); await s.close()
      // What isn't on this Mac is said once: beside the picture while the words are safe, and under the box for the whole of it.
      const beside = async () => await shown() ? s.box.locator('[data-own-piece=picture]').innerText() : 'none', under = () => s.box.locator('[data-own-feedback]').innerText(), quits = () => s.page.evaluate(async () => [await window.prepareClose(), JSON.stringify(window.unkept())].join())
      const disk = on => s.page.evaluate(on => { window.offlineVoyage.crew.own.draft.picture = async () => on.file ? 'a'.repeat(64) + '.png' : false; window.unsentHost = async what => what === 'keep' ? on.box : undefined }, on), WHOLE = 'Marlotte can’t keep this message on this Mac. Copy it somewhere else before you quit.', ALONE = 'This one can’t be kept. Send it before you quit.'
      s = await start({ width, theme }); await disk({ file: false, box: true }); await s.field.fill('Like this one'); await paste(); await s.rest(); await s.rest()
      check(`only the picture's file fails: it says so beside itself, and nothing does under the box, ${s.at}`, await beside() === ALONE && await under() === '', [await beside(), await under()]); await s.shot('picture-unkept')
      await disk({ file: false, box: false }); await s.field.press('End'); await s.page.keyboard.type('!'); await s.rest()
      check(`then the whole box: only the line under it speaks, ${s.at}`, await beside() === '' && await under() === WHOLE, [await beside(), await under()])
      await disk({ file: false, box: true }); await s.page.keyboard.type('!'); await s.rest()
      check(`saved again, that line goes and the picture's own is back, ${s.at}`, await beside() === ALONE && await under() === '', [await beside(), await under()])
      check(`and a quit asks, about the picture alone, as the words are on this Mac, ${s.at}`, await quits() === 'false,{"pictures":1,"of":"First mate"}', await quits())
      await s.field.press('Enter'); await s.rest()
      check(`and it can still be sent, ${s.at}`, (await sends())[0]?.pictures?.[0]?.src?.startsWith('data:image/png'), await sends()); await s.close()
      s = await start({ width, theme }); await disk({ file: true, box: false }); await s.field.fill('Like this one'); await s.rest()
      check(`words that can't be saved are said so, ${s.at}`, await under() === 'Marlotte can’t keep these words on this Mac. Copy them before you quit.', await under())
      await paste(); await s.rest(); await s.rest()
      check(`with a picture in it, it is the message that can't, and the picture says nothing, ${s.at}`, await beside() === '' && await under() === WHOLE, [await beside(), await under()]); await s.shot('message-unkept')
      check(`and a quit asks first, ${s.at}`, await quits() === 'false,true')
      await disk({ file: true, box: true })
      check(`once it can be saved, a quit saves it and doesn't ask, ${s.at}`, await quits() === 'true,false' && await under() === '' && await beside() === '', [await under(), await beside()]); await s.close()
      s = await start({ width, theme }); await disk({ file: true, box: false }); await s.field.fill('Like this one'); await s.rest(); await s.field.fill(''); await s.rest()
      check(`emptied, there is nothing to say or to ask, ${s.at}`, await under() === '' && await quits() === 'true,false', await under()); await s.close()
      s = await start({ width, theme }); await s.field.fill('Like this one')
      await s.page.evaluate(() => { FileReader.prototype.readAsDataURL = function () { setTimeout(() => this.onerror(), 200) } }); await paste(); await s.field.press('Enter'); await s.page.waitForTimeout(400)
      check(`with one that can't be read nothing goes, and the box says why, ${s.at}`, !(await sends()).length && await s.field.inputValue() === 'Like this one' && /^Not sent: a picture couldn’t be attached/.test(await s.box.locator('[data-own-feedback]').innerText()), await s.box.innerText()); await s.close()

      // ---- Pieces ----
      s = await start({ width, theme })
      await s.box.locator('[data-own-act=add]').click(); await s.page.locator('[data-own-offers] li').first().waitFor(); await s.shot('add')
      check(`+ offers a picture, places in Marlotte and files, ${s.at}`, /^Picture from this Mac/.test(await s.page.locator('[data-own-offers]').innerText()) && /Voyage/.test(await s.page.locator('[data-own-offers]').innerText()) && /notes\/tides.md/.test(await s.page.locator('[data-own-offers]').innerText()), await s.page.locator('[data-own-offers]').innerText())
      await s.page.keyboard.type('tides'); await s.rest(); await s.page.keyboard.press('Enter')
      await s.page.keyboard.type('Look at this and @First'); await s.rest(); await s.page.keyboard.press('Enter')
      const long = Array.from({ length: 12 }, (_, n) => 'Tide line ' + n).join('\n')
      await s.field.evaluate((f, text) => { const d = new DataTransfer(); d.setData('text/plain', text); f.dispatchEvent(new ClipboardEvent('paste', { clipboardData: d, bubbles: true, cancelable: true })) }, long); await s.rest()
      const pieces = await s.box.locator('[data-own-piece]').allInnerTexts()
      check(`what was chosen and long text stand apart, ${s.at}`, pieces.length === 3 && pieces[0] === 'tides.md' && /^First example/.test(pieces[1]) && /^Pasted text\s*12 lines$/.test(pieces[2]) && await s.field.inputValue() === 'tides.md Look at this and First example Voyage ', [pieces, await s.field.inputValue()])
      await s.rest(); check(`and are kept on this Mac with the words, ${s.at}`, await s.page.evaluate(() => window.__press.drafted?.pieces?.length === 3), await s.page.evaluate(() => window.__press.drafted))
      await s.box.locator('[data-own-peek]').click(); await s.shot('pieces'); await s.sound()
      check(`long text can be read there, ${s.at}`, /Tide line 11/.test(await s.box.locator('[data-own-pieces] pre').innerText()))
      await s.box.locator('[data-own-piece-drop]').first().click()
      check(`one can be removed, and the keyboard goes to the words, ${s.at}`, await s.seen('[data-own-piece]') === 2 && await s.focus() === 'field')
      await s.field.press('End'); await s.page.keyboard.type('today')
      await s.page.keyboard.press('Enter'); await s.rest()
      check(`a place named in the sentence goes in the sentence, and long text last, ${s.at}`, (await s.last()).text === 'tides.md Look at this and [First example Voyage](marlotte:voyage/alpha-one) today\n\n' + long && !await s.seen('[data-own-piece]'), (await s.last()).text)
      check(`where a place in Marlotte is a way there, ${s.at}`, await s.page.locator('[data-own-item=you] [data-in-app]').last().innerText() === 'First example Voyage')
      await s.close()

      // ---- From Home, before the conversation is opened there ----
      for (const lines of [2, 10, 500]) for (const own of [true, false]) {
        s = await start({ width, theme, place: 'home' })
        const command = Array.from({ length: lines }, (_, n) => `echo "line  ${n + 1} of the tide tables, for each of the harbors"`).join('\n')
        await s.add({ ...permission, input: { command }, ask: { state: 'waiting', always: 'Always allow this command', keeps: [own ? { words: 'Exactly this command', kept: 'folder' } : { words: 'Any command that starts with', code: command, rule: `Bash(${command} *)`, kept: 'folder' }] } })
        await s.page.evaluate(() => { const p = window.__press; p.crew.roles.find(r => r.name === 'first-mate').status = 'waiting'; p.now('waiting'); p.tell('crew') }); await s.rest(); await s.rest()
        const at = await s.box.evaluate(b => { const r = b.getBoundingClientRect(), line = document.querySelector('#home-crew-first-mate').getBoundingClientRect(); return { closed: !document.querySelector('[data-home-talk] [data-own]'), under: r.top - line.bottom, foot: innerHeight - r.bottom, hidden: [...b.querySelectorAll('[data-own-ask] button, [data-own-bar] button')].filter(x => x.checkVisibility()).filter(x => { const r = x.getBoundingClientRect(); return !x.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)) }).length, seen: document.querySelector('[data-own-detail]').clientHeight } })
        check(`on Home as it starts, ${lines} lines leave First mate's line clear and the whole box in the window, ${own ? 'said once' : 'with a long rule'}, ${s.at}`, at.closed && at.under >= 0 && at.foot >= 0 && !at.hidden && at.seen >= 38 && (!own || (await s.box.innerText()).match(/line {2}1 of/g).length === 1), at)
        await s.shot(`closed-${lines}${own ? '' : '-rule'}`); await s.close()
      }

      // ---- From Home ----
      s = await start({ width, theme, place: 'home' })
      const line = s.page.locator('#home-crew-first-mate'), boxes = () => s.page.evaluate(() => [...document.querySelectorAll('textarea')].filter(t => t.checkVisibility()).length)
      check(`Home has one message box, at the foot, ${s.at}`, await boxes() === 1 && await s.page.evaluate(() => !!document.querySelector('[data-home-ask] [data-own]')) && await line.getAttribute('aria-expanded') === 'false')
      await s.shot('home'); await s.field.fill('Which two?')
      await line.click(); await s.rest()
      check(`First mate's line opens the conversation there, with the box and its words, ${s.at}`, await boxes() === 1 && await s.page.evaluate(() => !!document.querySelector('[data-home-talk] [data-own]')) && await s.field.inputValue() === 'Which two?' && await s.focus() === 'field' && await line.getAttribute('aria-expanded') === 'true' && await s.page.locator('[data-own-thread]').isVisible(), await s.focus())
      await s.shot('home-open'); await s.sound()
      check(`nothing covers the Ship's name, ${s.at}`, await s.page.evaluate(() => { const h = document.querySelector('.home-brief h1, main h1').getBoundingClientRect(), b = document.querySelector('#home-crew-first-mate').getBoundingClientRect(); return b.top >= h.bottom }), await s.page.evaluate(() => [document.querySelector('.home-brief h1, main h1').getBoundingClientRect().bottom, document.querySelector('#home-crew-first-mate').getBoundingClientRect().top]))
      const says = async status => { await s.page.evaluate(status => { const p = window.__press; p.crew.roles.find(r => r.name === 'first-mate').status = status; p.now(status); p.tell('crew') }, status); await s.rest(); await s.rest(); return line.innerText() }
      const seen = [await says('working'), await says('waiting'), await says('idle')]
      check(`its line on Home says when it works and asks, ${s.at}`, !/Available/.test(seen[0] + seen[1]) && /Working/.test(seen[0]) && /Waiting on you/.test(seen[1]), seen)
      const rules = { ...permission, ask: { ...permission.ask, always: 'Always allow these 2', keeps: [...permission.ask.keeps, { words: 'Any command that starts with', code: 'git push', rule: 'Bash(git push *)', kept: 'folder' }] } }
      const several = await s.add(rules); await s.state('waiting'); await s.rest()
      check(`several rules are a list with bullets on Home too, ${s.at}`, await s.seen('[data-own-keeps] li') === 2 && await s.box.locator('[data-own-keeps] ul').evaluate(u => getComputedStyle(u).listStyleType) === 'disc', await s.box.locator('[data-own-keeps]').innerText()); await s.shot('several')
      const over = await s.box.evaluate(b => { const r = b.getBoundingClientRect(), line = document.querySelector('#home-crew-first-mate').getBoundingClientRect(); return [r.top - line.bottom, r.top, innerHeight - r.bottom] })
      check(`and what it asks covers nothing on Home and is in view, ${s.at}`, over[0] >= 0 && over[1] >= 0 && over[2] >= 0, over)
      await s.withdraw(several); await s.rest()
      await s.state('working'); await s.rest()
      check(`Stop doesn't say Escape where Escape closes, ${s.at}`, await s.box.locator('[data-own-act=stop]').getAttribute('data-tip') === 'Stop')
      await s.state('idle'); await s.ripe()
      await s.page.keyboard.press('Escape'); await s.rest()
      check(`Escape puts it back at the foot, words and all, ${s.at}`, await s.page.evaluate(() => !!document.querySelector('[data-home-ask] [data-own]')) && await s.field.inputValue() === 'Which two?' && await s.focus() === 'home-crew-first-mate', await s.focus())
      await line.click(); await s.rest(); await s.page.keyboard.press('Enter'); await s.rest()
      check(`what is sent there is answered there, ${s.at}`, (await s.own()).filter(r => r.action === 'send').length === 1 && await s.page.evaluate(() => !!document.querySelector('[data-home-talk] [data-own]') && !document.querySelector('main > .home-brief').hidden) && await s.focus() === 'field', await s.focus())
      await s.shot('home-sent')
      await s.page.locator('[data-home-whole]').click(); await s.page.waitForFunction(() => document.querySelector('section.crew:not([hidden]) [data-own]'))
      check(`and the whole conversation is a press away, ${s.at}`, await boxes() === 1)
      await s.sound(); await s.close()
    }
  } catch (error) { check('it could not go on', false, error.stack.split('\n').slice(0, 6).join('\n')) } finally { await browser.close() }
  return results
})
