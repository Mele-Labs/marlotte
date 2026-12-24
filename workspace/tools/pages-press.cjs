// Development only. The owner's Pages, pressed in headless Chromium against a staged renderer.
// The preload and the host's Pages module are the real ones; the Engine under them is a fake.
// Not the packaged Electron build.
//
//   MARLOTTE_DIALOGUE_STAGE=<staged src> node workspace/tools/pages-press.cjs [render folder]
//
// Stage as crew-press.cjs says. Prints one line per check and exits 1 if any fails.
// PAGES_ONLY, a pattern, runs only the parts it names.
//
// The parts run four at a time, each group in a process with a browser and a temporary folder of
// its own. Those in ALONE time the typing itself, so they run after the rest with nothing beside
// them. The other limits in seconds are many times what they take.
const path = require('node:path'), fs = require('node:fs'), os = require('node:os')
const pageText = require('../model/page-text.ts')
const { open, showing, v, crewRole, pw, EXE } = require('./mission-press.cjs')
const { pagesEngine } = require('../../desktop/tests/fakes/pages-engine.cjs')
require('node:module').registerHooks({ resolve: (id, context, next) => next(context.parentURL?.endsWith('.ts') && id.startsWith('.') ? id + '.ts' : id, context) })
const { pages: host } = require('../../desktop/pages-main.cjs'), { joinDraft } = require('../model/page-join.ts')
const shots = process.argv[2]
if (shots) fs.mkdirSync(shots, { recursive: true })
const GROUPS = 4, ALONE = ['typing', 'one text, only what changed']
const group = process.env.PAGES_GROUP
if (!group) return void lead()
// What a part says is printed together, once it has ended.
let said = [], failed = 0
console.log = (...words) => { said.push(words.join(' ')) }
const check = (name, ok, seen) => { if (!ok) failed++; console.log((ok ? 'PASS ' : 'FAIL ') + name + (ok ? '' : ' | ' + JSON.stringify(seen))) }
const tell = (about) => new Promise(go => process.send(about, go))
process.on('disconnect', () => process.exit(1))
const voyages = [v('harbor', 'Harbor charts', 'ship', { started: true })]
const markup = '<img src=x onerror="window.__hit=1">'
const harbor = { slug: 'harbor', title: 'Harbor charts', status: 'open', state: 'whole', records: [
  { seq: 1, type: 'decision', title: 'How long are tiles kept?', recorded: '2026-12-10T10:00:00Z', replaced: false, lines: ['Answer: Thirty days.'], evidence: [] }] }

;(async () => {
  const browser = await pw.chromium.launch({ executablePath: EXE, headless: true })
  const dirs = []
  const folder = () => { const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pages-press-')); fs.chmodSync(dir, 0o700); dirs.push(dir); return dir }
  // One window: its own host over a shared or separate Engine and folder of drafts.
  const visit = async ({ engine = pagesEngine(), hostDir = folder(), width = 1440, theme = 'midnight', mate = false } = {}) => {
    const h = host({ native: engine.native, ship: 'demo', hostDir, submit: write => write(), check() {}, stopped: () => false, join: joinDraft })
    const names = { list: h.list, latest: h.latest, read: h.page, draft: h.draft, keep: h.keep, discard: h.discard, 'use-saved': h.useSaved, save: h.save, link: (_, address) => { went.push(address); return went.opens } }
    const went = Object.assign([], { opens: true }), sender = {}, keeps = { count: 0, after: undefined }
    names.keep = (...args) => { const said = h.keep(...args), sent = args[1]; if (said.state === 'kept') keeps.after?.(sent); return said }
    const { page, context } = await open(browser, { width, height: width < 700 ? 844 : 800, theme, journal: showing(voyages, 'harbor'), ...(mate ? { own: true, crew: { state: 'ready', login: 'shared', roles: [crewRole('first-mate', 'First mate', 'idle', { running: true, own: true })] } } : {}),
      records: { state: 'ready', read: '2026-12-20T09:00:00Z', voyages: [harbor] }, pages: (name, ...args) => names[name](sender, ...args.map(x => x ?? undefined)) })
    await context.grantPermissions(['clipboard-read', 'clipboard-write'])
    const pane = page.locator('section.pages')
    const rail = async sel => { if (width < 1024) await page.locator('[data-rail-toggle]').click(); await page.locator(sel).click() }
    const s = { page, pane, engine, hostDir, host: h, keeps, went, rail, close: () => context.close(),
      list: async () => { await rail('[data-ship-pages]'); await s.idle() },
      idle: () => page.waitForFunction(() => { const p = document.querySelector('section.pages:not([hidden]) [role=status]'); return p && !/Reading|Saving/.test(p.textContent) }),
      told: text => page.waitForFunction(t => document.querySelector('section.pages [role=status]')?.textContent.includes(t), text).then(() => true, async () => { console.log('  said: ' + await pane.locator('[role=status]').innerText().catch(() => '')); return false }),
      // Every word is on this Mac, and he is told of it only when it can't be saved.
      kept: () => page.waitForFunction(() => document.querySelector('[data-page-editor]')?.dataset.draft === 'kept' && /^($|Add a title to save\.|Draft on this Mac|First mate changed this Page$)/.test(document.querySelector('section.pages [role=status]').textContent)).then(() => true, async () => { console.log('  said: ' + await pane.locator('[role=status]').innerText().catch(() => '')); return false }),
      rows: () => pane.locator('[data-page-list] li').allInnerTexts().then(a => a.map(x => x.replace(/\s+/g, ' ').trim())),
      title: pane.locator('[aria-label="Page title"]'), block: pane.locator('[data-words]'), press: pane.locator('[data-page-save]'), save: () => page.keyboard.press('Meta+s'),
      // Each block's kind, tick and text, as the owner sees them.
      kinds: () => pane.locator('[data-page-block]').evaluateAll(a => a.map(x => '›'.repeat(+x.dataset.level) + x.dataset.blockKind + (x.querySelector('input')?.checked ? '✓' : '') + ':' + x.querySelector('[data-words]').textContent).join('|')),
      // Where the selection starts and ends: 'Bullet 2,4,4', 'Bullet 2,4>Quote 5,1' over several blocks, or in the title.
      at: () => page.evaluate(() => {
        const field = document.activeElement
        if (field.ariaLabel === 'Page title') return [field.ariaLabel, field.selectionStart, field.selectionEnd].join()
        const chosen = getSelection(), all = [...document.querySelectorAll('[data-words]')]
        if (!field.matches('[data-page-text]')) return field.tagName
        const spot = (node, offset) => {
          const words = (node.nodeType === 1 ? node : node.parentElement).closest('[data-words]')
          if (!words) return [node.nodeName, offset]
          const range = document.createRange(); range.setStart(words, 0); range.setEnd(node, offset)
          return [words.parentElement.dataset.blockKind + ' ' + (all.indexOf(words) + 1), range.toString().length]
        }
        const from = spot(chosen.anchorNode, chosen.anchorOffset), to = spot(chosen.focusNode, chosen.focusOffset)
        return from[0] === to[0] ? [...from, to[1]].join() : from.join() + '>' + to.join()
      }),
      // Real input only. Three clicks take a block; short text is typed over it and long text pasted.
      write: async (i, text) => {
        const block = s.block.nth(i)
        await block.click({ clickCount: 3 })
        if (!text) return page.keyboard.press('Backspace')
        if (text.length > 500) return s.paste(text)
        await page.keyboard.type(text)
      },
      // Selects from one place to another in a block that is one line long.
      pick: async (i, from, to = from) => {
        await s.block.nth(i).click(); await page.keyboard.press('Meta+ArrowLeft')
        for (let n = 0; n < from; n++) await page.keyboard.press('ArrowRight')
        for (let n = from; n < to; n++) await page.keyboard.press('Shift+ArrowRight')
      },
      // The headless browser's own clipboard, never this Mac's.
      paste: async text => { await page.evaluate(x => navigator.clipboard.writeText(x), text); await page.keyboard.press('Meta+v') },
      shoot: name => shots && page.screenshot({ path: path.join(shots, name + '.png') }),
      errors: () => page.evaluate(() => [window.__press.errors, window.__hit ?? null]),
      fits: () => page.evaluate(() => ({ over: document.documentElement.scrollWidth - innerWidth,
        wide: [...document.querySelectorAll('section.pages *')].filter(x => x.getClientRects().length && x.getBoundingClientRect().right > innerWidth + 1).map(x => x.tagName),
        // 44 reads as 43.99997 where a button stands between two pixels.
        small: [...document.querySelectorAll('section.pages button')].filter(x => x.getClientRects().length && x.getBoundingClientRect().height + .001 < (innerWidth < 768 ? 44 : 28)).map(x => x.innerText) })) }
    return s
  }
  const only = process.env.PAGES_ONLY && RegExp(process.env.PAGES_ONLY)
  // Every group goes through the same list. A part is run by the group that is given its number.
  let mine = -1, number = -1
  const next = async () => { const given = new Promise(go => process.once('message', go)); await tell({ ready: true }); mine = await given }
  const part = async (name, fn) => {
    if ((only && !only.test(name)) || ALONE.includes(name) !== (group === 'alone')) return
    if (++number === 0) await next()
    if (number !== mine) return
    await tell({ began: name })
    await run(name, fn)
    await tell({ ended: name, said, failed })
    said = []
    failed = 0
    await next()
  }
  const run = async (name, fn) => { try { await fn() } catch (error) { check(name + ': could not go on', false, error.message.split('\n').slice(0, 3).join(' ')) } }
  const sound = async (name, s) => { const f = await s.fits(); check(name + ' fits, with full-size targets', f.over <= 0 && !f.wide.length && !f.small.length, f)
    const e = await s.errors(); check(name + ' raises no error', !e[0].length && !e[1], e) }
  try {
    for (const width of [1440, 390]) await part('write ' + width, async () => {
      const s = await visit({ width })
      await s.list()
      check(width + ' an empty list says so', await s.told('No Pages yet.'))
      check(width + ' the list takes focus', await s.page.evaluate(() => document.activeElement.textContent) === 'Pages')
      await s.pane.locator('[data-new-page]').click()
      check(width + ' a new Page starts on its title', await s.title.evaluate(x => x === document.activeElement))
      await s.page.keyboard.press('Meta+s')
      check(width + ' an untitled Page asks for a title', await s.told('Add a title to save.') && !s.engine.calls.some(c => c[0] === 'save'))
      await s.title.fill('Harbor notes')
      await s.block.first().click(); await s.page.keyboard.type('Buoys are out.'); await s.page.keyboard.press('Enter'); await s.page.keyboard.type('Tide tables next.')
      check(width + ' text not sent is a draft on this Mac', await s.kept() && !s.engine.pages.size)
      await s.page.keyboard.press('Meta+s')
      check(width + ' the shortcut saves', await s.told('Saved') && s.engine.pages.size === 1)
      check(width + ' two blocks are saved', [...s.engine.pages.values()][0].at(-1).version.paragraphs.map(p => p.text).join('|') === 'Buoys are out.|Tide tables next.')
      await sound(width + ' editor', s)
      await s.page.keyboard.type(' Ask the harbor.'); check(width + ' and there is no Save to press', await s.kept() && await s.press.isHidden()); await s.save()
      check(width + ' an edit saves over it', await s.told('Saved') && [...s.engine.pages.values()][0].length === 2)
      await s.pane.locator('[data-back]').click(); await s.idle()
      await s.page.waitForSelector('.pages [data-page-list] [data-page]')
      check(width + ' the list shows the title and when', /^Harbor notes Edited /.test((await s.rows())[0]), await s.rows())
      await sound(width + ' list', s)
      check(width + ' saving left no draft behind', fs.readdirSync(path.join(s.hostDir, 'page-drafts-v1')).length === 0)
      await s.close()
    })

    await part('typing', async () => {
      const s = await visit(), kept = [], folder = path.join(s.hostDir, 'page-drafts-v1')
      s.engine.write('Log', '')
      s.keeps.after = sent => kept.push({ at: Date.now(), text: sent.parts[0].text })
      await s.list(); await s.pane.locator('[data-page]').click(); await s.told('Saved')
      await s.page.evaluate(() => {
        const said = document.querySelector('section.pages [role=status]'), field = document.querySelector('section.pages [data-words]')
        window.__said = []
        new MutationObserver(() => window.__said.push({ at: Date.now(), said: said.textContent, text: field.textContent })).observe(said, { childList: true })
        window.__kept = []; const editor = said.closest('[data-page-editor]')
        new MutationObserver(() => { if (editor.dataset.draft === 'kept') window.__kept.push({ at: Date.now(), text: field.textContent }) }).observe(editor, { attributeFilter: ['data-draft'] })
      })
      await s.block.first().click()
      const times = []
      const type = async (ms, over = () => false) => { for (const from = Date.now(); Date.now() - from < ms && !over();) { times.push(Date.now()); await s.page.keyboard.type(String.fromCharCode(97 + times.length % 26)); await new Promise(go => setTimeout(go, 40)) } }
      await type(3500)
      const said = await s.page.evaluate(() => window.__said)
      check('steady typing is kept as it goes', kept.length >= 3 && kept.every((k, i) => !i || k.text.startsWith(kept[i - 1].text)), kept.length)
      check('and the status holds still meanwhile', said.length === 1 && said[0].said === '', said.map(x => x.said))
      check('at rest it is a draft on this Mac', await s.kept() && kept.at(-1).text.length === times.length)
      await type(2200)
      const claims = await s.page.evaluate(() => window.__kept)
      check('it says so only of the text on disk', claims.length >= 1 && claims.every(c => kept.findLast(k => k.at <= c.at)?.text === c.text), claims)
      // It crashes as he types, with half a second of letters not on disk yet.
      const cdp = await s.page.context().newCDPSession(s.page), crashed = s.page.waitForEvent('crash').catch(() => {})
      let gone
      type(10000, () => gone).catch(() => {})
      for (const from = Date.now(); Date.now() - from < 9000 && !(times.at(-1) - times[kept.at(-1).text.length] >= 500);) await new Promise(go => setTimeout(go, 5))
      gone = Date.now()
      cdp.send('Page.crash').catch(() => {})
      await crashed
      const disk = JSON.parse(fs.readFileSync(path.join(folder, fs.readdirSync(folder)[0]), 'utf8')).draft.parts[0].text.length
      check('a crash loses no more than the last second', times.length > disk && gone - times[disk] <= 1200, { typed: times.length, disk, lost: gone - times[disk] })
      await s.close()
      const next = await visit({ engine: s.engine })
      await next.list(); await next.pane.locator('[data-page]').click(); await next.told('Saved')
      next.keeps.after = () => next.keeps.count++
      await next.write(0, 'left at once'); await next.page.keyboard.press('Escape'); await next.page.keyboard.press('Tab')
      await next.page.waitForTimeout(200)
      check('leaving the text keeps it at once', next.keeps.count === 1, next.keeps.count)
      await next.close()
    })

    await part('reach', async () => {
      const s = await visit()
      s.engine.write('Log', 'Fog', 'Lifting')
      const saves = () => s.engine.pages.values().next().value.length
      await s.list(); await s.pane.locator('[data-page]').click(); await s.told('Saved')
      const last = s.block.last(), under = await last.boundingBox()
      await s.page.mouse.click(under.x + 40, under.y + under.height + 220)
      check('a click under the text puts the caret at its end', await s.at() === 'Paragraph 2,7,7', await s.at())
      await s.page.keyboard.type(' slowly')
      const beside = await s.pane.locator('[data-page-editor]').boundingBox()
      await s.page.mouse.click(beside.x + beside.width + 20, under.y)
      await s.page.keyboard.press('Meta+s')
      check('⌘S saves after a click on blank space', await s.told('Saved') && saves() === 2, saves())
      await s.page.keyboard.type('!')
      await s.page.locator('[data-ship-pages]').focus()
      await s.page.keyboard.press('Meta+s')
      check('one ⌘S saves from the rail', await s.told('Saved') && saves() === 3, saves())
      await s.write(0, 'Fog bank')
      // Caps Lock: a capital with no Shift.
      const caps = await s.page.context().newCDPSession(s.page), S = { key: 'S', code: 'KeyS', windowsVirtualKeyCode: 83, modifiers: 4 }
      await caps.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', ...S }); await caps.send('Input.dispatchKeyEvent', { type: 'keyUp', ...S })
      await s.told('Saved')
      check('and once from the text, with Caps Lock on', saves() === 4, saves())
      await s.write(0, 'Fog bank north')
      await s.page.evaluate(() => { const d = document.createElement('dialog'); d.id = 'over'; document.querySelector('main').append(d); d.showModal() })
      await s.page.keyboard.press('Meta+s'); await s.page.waitForTimeout(300)
      check('never behind a dialog', saves() === 4, saves())
      await s.page.evaluate(() => document.querySelector('#over').remove())
      await s.close()
    })

    await part('undo', async () => {
      const s = await visit(), { page, engine } = s, keys = page.keyboard
      const doc = () => s.pane.evaluate(p => [p.querySelector('[aria-label="Page title"]').value, ...[...p.querySelectorAll('[data-page-block]')].map(x => x.dataset.blockKind + ':' + x.querySelector('[data-words]').textContent)].join('|'))
      const caret = async () => { const [where, from, to] = (await s.at()).split(','); return where + ' ' + from + (from === to ? '' : ' to ' + to) }
      const is = async (name, text, at) => { const seen = [await doc(), await caret()]; check(name, seen[0] === text && (!at || seen[1] === at), seen) }
      const rota = engine.write('Rota', 'Ana first', 'Ben second')
      await s.list(); await s.pane.locator('[data-page]').click(); await s.told('Saved')
      await s.block.first().click(); await keys.press('End'); await keys.type(' watch')
      for (let i = 0; i < 5; i++) await keys.press('ArrowLeft')
      await keys.press('Enter')
      await is('a split makes two blocks', 'Rota|Paragraph:Ana first |Paragraph:watch|Paragraph:Ben second', 'Paragraph 2 0')
      await keys.press('Meta+z')
      await is('undo rejoins a split, with the caret back', 'Rota|Paragraph:Ana first watch|Paragraph:Ben second', 'Paragraph 1 10')
      await keys.press('Meta+z')
      await is('then takes back the typing, and never the title', 'Rota|Paragraph:Ana first|Paragraph:Ben second', 'Paragraph 1 9')
      check('undone to the saved text is Saved', await s.told('Saved') && await s.press.isHidden())
      await keys.press('Meta+z')
      await is('nothing more to undo changes nothing', 'Rota|Paragraph:Ana first|Paragraph:Ben second')
      await keys.press('Shift+Meta+z'); await keys.press('Shift+Meta+z')
      await is('redo brings both back', 'Rota|Paragraph:Ana first |Paragraph:watch|Paragraph:Ben second', 'Paragraph 2 0')
      await keys.press('Backspace')
      await is('a join puts the caret where they met', 'Rota|Paragraph:Ana first watch|Paragraph:Ben second', 'Paragraph 1 10')
      await keys.press('Meta+z')
      await is('undo parts them again', 'Rota|Paragraph:Ana first |Paragraph:watch|Paragraph:Ben second', 'Paragraph 2 0')
      await s.pick(2, 0); await keys.type('> ')
      await page.evaluate(() => window.__press.menu('undo'))
      await is('Edit › Undo takes back a type', 'Rota|Paragraph:Ana first |Paragraph:watch|Paragraph:> Ben second', 'Paragraph 3 2')
      await page.evaluate(() => window.__press.menu('redo'))
      await is('and Edit › Redo makes it again', 'Rota|Paragraph:Ana first |Paragraph:watch|Quote:Ben second')
      const cdp = await page.context().newCDPSession(page), native = name => cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', commands: [name] })
      await s.title.click(); await keys.press('End'); await keys.type('!'); await native('undo')
      await is('a native undo is the Page’s own', 'Rota|Paragraph:Ana first |Paragraph:watch|Quote:Ben second', 'Page title 4')
      await keys.press('Shift+Meta+z')
      await is('a title is undone too', 'Rota!|Paragraph:Ana first |Paragraph:watch|Quote:Ben second', 'Page title 5')
      await s.block.nth(1).click(); await keys.press('End')
      for (const text of ['か', 'かん', '缶']) await cdp.send('Input.imeSetComposition', { text, selectionStart: text.length, selectionEnd: text.length })
      await cdp.send('Input.insertText', { text: '缶' })
      await is('an input method writes', 'Rota!|Paragraph:Ana first |Paragraph:watch缶|Quote:Ben second')
      await keys.press('Meta+z')
      await is('and one undo takes back all it composed', 'Rota!|Paragraph:Ana first |Paragraph:watch|Quote:Ben second', 'Paragraph 2 5')
      await keys.press('Meta+s'); await s.told('Saved'); await s.pane.locator('[data-page-save]').waitFor({ state: 'hidden' })
      await keys.press('Meta+z')
      check('undo past a save makes a draft', await s.kept() && engine.pages.get(rota).length === 2)
      // The mark, its two letters and the split: a step each.
      for (let i = 0; i < 3; i++) await keys.press('Meta+z')
      await is('back to the text before that save', 'Rota|Paragraph:Ana first watch|Paragraph:Ben second')
      await keys.press('Meta+s'); await s.told('Saved'); await s.pane.locator('[data-page-save]').waitFor({ state: 'hidden' })
      check('which saves as the next revision', engine.pages.get(rota).at(-1).version.paragraphs.map(p => p.text).join('|') === 'Ana first watch|Ben second' && engine.pages.get(rota).length === 3)
      for (let i = 0; i < 4; i++) await keys.press('Shift+Meta+z')
      await keys.press('Meta+s'); await s.told('Saved'); await s.pane.locator('[data-page-save]').waitFor({ state: 'hidden' })
      check('and redo past it saves too', engine.pages.get(rota).at(-1).version.paragraphs.map(p => p.text).join('|') === 'Ana first |watch|> Ben second', engine.pages.get(rota).at(-1).version)
      await s.write(1, 'Rota only')
      await s.pane.locator('[data-back]').click(); await s.idle(); await s.pane.locator('[data-new-page]').click()
      await keys.press('Meta+z')
      await is('undo never crosses into another Page', '|Paragraph:')
      await sound('undo', s)
      await s.close()
    })

    await part('lists', async () => {
      const s = await visit(), keys = s.page.keyboard
      const is = async (name, text) => { const seen = await s.kinds(); check(name, seen === text, seen) }
      await s.list(); await s.pane.locator('[data-new-page]').click(); await s.title.fill('Stores'); await s.block.first().click()
      for (const [typed, kind] of [['# ', 'Heading-1'], ['- ', 'Bullet'], ['[] ', 'To-do'], ['> ', 'Quote']]) {
        await keys.type(typed)
        await is(`“${typed}” starts a ${kind}`, kind + ':')
        await keys.press('Meta+z')
        await is('one undo gives back what was typed', 'Paragraph:' + typed)
        await keys.press('Meta+a'); await keys.press('Backspace')
      }
      await keys.type('- Rope'); await keys.press('Enter'); await keys.type('Lamp oil'); await keys.press('Enter')
      await is('Enter continues a list', 'Bullet:Rope|Bullet:Lamp oil|Bullet:')
      await keys.press('Enter')
      await is('and on an empty item ends it', 'Bullet:Rope|Bullet:Lamp oil|Paragraph:')
      await keys.type('[] Count them'); await keys.press('Enter'); await keys.press('Enter'); await keys.type('a - b')
      await is('to-dos do the same, and a dash inside a line is only a dash', 'Bullet:Rope|Bullet:Lamp oil|To-do:Count them|Paragraph:a - b')
      await keys.press('Enter'); await keys.type('- '); await keys.press('Meta+z'); await keys.type('kept')
      await keys.press('Meta+s'); await s.told('Saved'); await s.pane.locator('[data-page-save]').waitFor({ state: 'hidden' })
      const texts = [...s.engine.pages.values()][0].at(-1).version.paragraphs.map(p => p.text)
      check('it is saved as plain text', texts.join('|') === '- Rope|- Lamp oil|- [ ] Count them|a - b|\\- kept', texts)
      await s.pane.locator('[data-back]').click(); await s.pane.locator('[data-page]').first().waitFor(); await s.pane.locator('[data-page]').click(); await s.told('Saved')
      await is('and reads back as it was', 'Bullet:Rope|Bullet:Lamp oil|To-do:Count them|Paragraph:a - b|Paragraph:- kept')
      await s.rail('[data-ship-find]'); await s.page.locator('#palette-field').fill('lamp')
      await s.page.waitForFunction(() => document.querySelector('#palette-list [data-passage]'))
      check('Search shows an item without its mark', !(await s.page.locator('#palette-list [data-passage]').first().innerText()).includes('- '), await s.page.locator('#palette-list [data-passage]').first().innerText())
      await s.close()
    })

    await part('marks', async () => {
      const s = await visit(), { page } = s, blocks = async () => (await s.kinds()).replaceAll('✓', '')
      const is = async (name, want) => check(name, await blocks() === want, await blocks())
      s.engine.write('Marks', '## Rope', 'Plain', '- Oil', '- [x] Count', '> Said', '- ')
      await s.list(); await s.pane.locator('[data-page]').click(); await s.told('Saved')
      const whole = await blocks()
      await s.pick(0, 0); await page.keyboard.press('Backspace')
      await is('Backspace takes the first block’s mark off', whole.replace('Heading:Rope', 'Paragraph:Rope'))
      await page.keyboard.press('Backspace')
      await is('and then has nothing to join', whole.replace('Heading:Rope', 'Paragraph:Rope'))
      await page.keyboard.press('Meta+z')
      await is('one undo puts it back', whole)
      for (const i of [5, 4, 3, 2]) {
        const kinds = (await blocks()).split('|'), text = kinds[i].split(':')[1]
        await s.pick(i, 0); await page.keyboard.press('Backspace')
        await is(kinds[i] + ' turns into a paragraph', [...kinds.slice(0, i), 'Paragraph:' + text, ...kinds.slice(i + 1)].join('|'))
        await page.keyboard.press('Backspace')
        await is(kinds[i] + ' then joins the block above', [...kinds.slice(0, i - 1), kinds[i - 1] + text, ...kinds.slice(i + 1)].join('|'))
        await page.keyboard.press('Meta+z'); await page.keyboard.press('Meta+z')
        await is(kinds[i] + ' comes back in two undos', kinds.join('|'))
      }
      await sound('marks', s); await s.close()
    })

    await part('undo after leaving', async () => {
      const s = await visit(), keys = s.page.keyboard, { engine } = s
      const page = engine.write('Rota', 'Ana'), texts = async () => (await s.block.allTextContents()).join('|')
      const is = async (name, want) => { const seen = await texts(); check(name, seen === want, seen) }
      const leave = async () => { await s.pane.locator('[data-back]').click(); await s.idle(); await s.page.waitForSelector('.pages [data-page-list] li') }
      const open = async sel => { await s.pane.locator(sel).first().click(); await s.block.first().waitFor() }
      const saved = async () => { await keys.press('Meta+s'); await s.told('Saved'); await s.press.waitFor({ state: 'hidden' }) }
      await s.list(); await open('[data-page]')
      await s.block.first().click(); await keys.press('End'); await keys.press('Enter'); await keys.type('Ben')
      // A Voyage's block shows paragraphs to press. A Page's own are to write in.
      await s.block.last().hover(); const looks = await s.block.last().evaluate(x => { const c = getComputedStyle(x.closest('[data-page-block]')); return [c.backgroundColor, c.cursor, c.marginLeft].join() })
      check('pointing at a line in a Page lights nothing up', looks === 'rgba(0, 0, 0, 0),text,0px', looks); await saved()
      await leave(); await open('[data-page]')
      await s.told('Saved'); await is('a saved Page opens as it was', 'Ana|Ben')
      await keys.press('Meta+z'); await is('⌘Z works after coming back to it', 'Ana|')
      await keys.press('Meta+z'); await is('as far as it went before', 'Ana')
      await s.kept(); engine.off = true; await leave(); await open('[data-draft]'); engine.off = false
      await is('a draft opens as it was', 'Ana')
      await keys.press('Shift+Meta+z'); await keys.press('Shift+Meta+z'); await is('redo works after coming back to a draft', 'Ana|Ben')
      check('and back at the saved text it is Saved', await s.told('Saved'))
      await leave(); check('with no draft left', await s.pane.locator('[data-draft]').count() === 0, await s.rows())
      await s.page.locator('[data-ship-find]').click(); await s.page.locator('#palette-field').fill('Ben'); await s.page.waitForSelector('#palette-list [data-passage]')
      await s.page.locator('#palette-list [role=option]').first().click(); await s.block.first().waitFor()
      await keys.press('Meta+z'); await is('it works when a Page is opened from Search', 'Ana|')
      await keys.press('Shift+Meta+z'); await saved(); await keys.press('Meta+z'); await saved()
      check('and saves to the same paragraphs', engine.pages.get(page).at(-1).version.paragraphs[0].id === engine.pages.get(page)[0].version.paragraphs[0].id)
      await s.list(); await s.page.waitForSelector('.pages [data-page-list] li'); engine.edit(page, 'Rota', 'Ana', 'Cal'); await open('[data-page]')
      await is('a Page saved elsewhere opens with that text', 'Ana|Cal')
      await keys.press('Meta+z'); await is('and its old undo is gone', 'Ana|Cal')
      await s.write(0, 'Dee'); engine.off = true; await s.save(); await s.told('Your draft is safe'); engine.off = false
      await s.pane.getByRole('button', { name: 'Discard draft' }).click(); await s.pane.getByRole('button', { name: 'Discard', exact: true }).click(); await s.told('Saved')
      await keys.press('Meta+z'); await is('a discarded draft doesn’t come back', 'Ana|Cal')
      await leave(); await s.pane.locator('[data-new-page]').click(); await s.title.fill('Fresh'); await s.write(0, 'One'); await s.kept()
      engine.off = true; await leave(); await open('[data-draft]'); engine.off = false; await keys.press('Meta+z'); await is('a draft never saved keeps its undo too', '')
      await leave(); await s.pane.locator('[data-new-page]').click(); await s.block.first().waitFor(); await keys.press('Meta+z'); await is('and a new Page has none', '')
      // 160 changes of 0.12 MB each are 20 MB, so only the last of two such Pages is held.
      const big = engine.write('Big', 'b'), huge = engine.write('Huge', 'h')
      await s.list()
      for (const name of ['Big', 'Huge']) {
        await s.pane.locator('[data-page]', { hasText: name }).click(); await s.block.first().waitFor()
        await s.block.first().click()
        for (let i = 0; i < 160; i++) { await keys.press('Meta+a'); await s.paste(name + i + 'harbor log '.repeat(5681)) }
        await keys.press('Meta+a'); await s.paste(name)
        await saved(); await leave()
      }
      const start = async name => { await s.pane.locator('[data-page]', { hasText: name }).click(); await s.block.first().waitFor(); await keys.press('Meta+z'); return (await s.block.first().textContent()).length }
      check('the Page left last keeps its undo', await start('Huge') > 1000)
      await keys.press('Shift+Meta+z'); await s.told('Saved'); await leave()
      check('and the oldest gives way to the cap', await start('Big') === 3 && engine.pages.has(big) && engine.pages.has(huge))
      // One history over the cap on its own: 500 changes to a block of 40 KB.
      const many = async () => { await s.block.first().click(); for (let i = 1; i <= 500; i++) { await keys.press('Meta+a'); await s.paste(i + ' ' + 'harbor log '.repeat(3636)) } }
      await keys.press('Shift+Meta+z'); await s.told('Saved'); await leave(); engine.write('Alone', 'first'); await s.list()
      const alone = async () => { await s.pane.locator('[data-page]', { hasText: 'Alone' }).click(); await s.block.first().waitFor() }
      await alone()
      await many()
      await saved(); await leave(); await alone()
      const nth = async () => (await s.block.first().textContent()).split(' ')[0]
      await keys.press('Meta+z'); check('a history over the cap keeps its newest steps', await nth() === '499', await nth())
      for (let i = 0; i < 500; i++) await keys.press('Meta+z')
      const edge = Number(await nth()); check('and only its oldest are gone', edge > 1 && edge < 150, edge)
      await keys.press('Shift+Meta+z'); check('redo goes on from the oldest one kept', await nth() === String(edge + 1), await nth())
      for (let i = 0; i < 500; i++) await keys.press('Shift+Meta+z')
      check('to the newest', await nth() === '500', await nth())
      // Left halfway, the steps nearest that place are kept, on both sides of it.
      engine.write('Both', 'first'); await s.told('Saved'); await leave(); await s.list()
      const both = async () => { await s.pane.locator('[data-page]', { hasText: 'Both' }).click(); await s.block.first().waitFor() }
      await both()
      await many()
      for (let i = 0; i < 250; i++) await keys.press('Meta+z')
      await saved(); await leave(); await both(); check('a history left halfway comes back there', await nth() === '250', await nth())
      await keys.press('Shift+Meta+z'); check('and redoes the next step', await nth() === '251', await nth())
      for (let i = 0; i < 500; i++) await keys.press('Shift+Meta+z')
      const far = Number(await nth()); check('up to the newest one kept', far > 400 && far < 500, far)
      await keys.press('Meta+z'); await keys.press('Shift+Meta+z'); check('and back over that edge', await nth() === String(far), await nth())
      await sound('undo after leaving', s); await s.close()
    })

    await part('paste', async () => {
      const s = await visit(), keys = s.page.keyboard
      const { kinds, at } = s
      const is = async (name, want) => { const seen = await kinds(); check(name, seen === want, seen.slice(0, 400)) }
      const paste = async (i, from, to, text) => { await s.pick(i, from, to); await s.paste(text) }
      const page = s.engine.write('Stores', '- Rope', '- [x] Oil', 'Low water', '## Tides')
      await s.list(); await s.pane.locator('[data-page]').click(); await s.told('Saved')
      const whole = await kinds(), undone = async name => { await keys.press('Meta+z'); await is(name + ' is undone in one step', whole) }
      await paste(0, 4, 4, '\nLamp\r\n\r\nFlag\rBell\n')
      await is('lines pasted in a list are items, whatever ends them, without the blank ones', 'Bullet:Rope|Bullet:Lamp|Bullet:Flag|Bullet:Bell' + whole.slice('Bullet:Rope'.length))
      check('with the caret after them', await at() === 'Bullet 4,4,4', await at())
      if (shots) await s.shoot('pasted-list-1440')
      await undone('a paste in a list')
      check('with the caret back', await at() === 'Bullet 1,4,4', await at())
      await keys.press('Shift+Meta+z'); await is('and redone', 'Bullet:Rope|Bullet:Lamp|Bullet:Flag|Bullet:Bell' + whole.slice('Bullet:Rope'.length)); await keys.press('Meta+z')
      await paste(1, 0, 3, 'Tar\nPitch')
      await is('a to-do continues, not done', 'Bullet:Rope|To-do:Tar|To-do:Pitch|Paragraph:Low water|Heading:Tides'); await undone('a paste over a whole to-do')
      await paste(2, 4, 9, 'tar\n- One\n  - Two\nThree\n[] Four\n- [x] Five\n# Six\nSeven\n## Eight\n> Nine\n-ten')
      await is('marks at the start of a line convert, and a paste replaces the selection', 'Bullet:Rope|To-do✓:Oil|Paragraph:Low tar|Bullet:One|›Bullet:Two|Paragraph:Three|To-do:Four|To-do✓:Five|Heading-1:Six|Paragraph:Seven|Heading:Eight|Quote:Nine|Paragraph:-ten|Heading:Tides')
      await undone('a marked paste')
      await paste(2, 3, 4, '- One\nTwo')
      await is('a marked first line after other text is its own block, and the rest of the text follows the last', 'Bullet:Rope|To-do✓:Oil|Paragraph:Low|Bullet:One|Paragraph:Twowater|Heading:Tides')
      check('with the caret between them', await at() === 'Paragraph 5,3,3', await at()); await undone('a paste inside a line')
      await paste(2, 0, 9, '> Said'); await is('one marked line over a whole block converts it', 'Bullet:Rope|To-do✓:Oil|Quote:Said|Heading:Tides'); await undone('one marked line')
      await paste(2, 3, 3, '- a'); await is('one line inside another is only text', 'Bullet:Rope|To-do✓:Oil|Paragraph:Low- a water|Heading:Tides'); await undone('one line')
      await paste(2, 3, 9, '\\- kept\n  indented'); await is('nothing else about a line changes', 'Bullet:Rope|To-do✓:Oil|Paragraph:Low\\- kept|Paragraph:  indented|Heading:Tides'); await undone('it')
      const rest = '|Paragraph:Low water|Heading:Tides'
      for (const [name, i, from, to, text, want] of [
        ['a sentence after a pasted list is a paragraph', 2, 0, 9, '- Tide gauge\n\nWe agreed to sail on Friday.\nAna has the key.', 'Bullet:Rope|To-do✓:Oil|Bullet:Tide gauge|Paragraph:We agreed to sail on Friday.|Paragraph:Ana has the key.|Heading:Tides'],
        ['and after a pasted to-do', 2, 0, 9, '- [ ] Call Ana\nShe has the key.', 'Bullet:Rope|To-do✓:Oil|To-do:Call Ana|Paragraph:She has the key.|Heading:Tides'],
        ['and after a pasted heading, even over a list item', 0, 0, 4, '## Plan\nSail at six', 'Heading:Plan|Paragraph:Sail at six|To-do✓:Oil' + rest],
        ['and before a pasted list', 0, 0, 4, 'Bring\n- Lamp', 'Paragraph:Bring|Bullet:Lamp|To-do✓:Oil' + rest],
        ['three plain lines in a list are three items', 0, 0, 4, 'Lamp\nFlag\nBell', 'Bullet:Lamp|Bullet:Flag|Bullet:Bell|To-do✓:Oil' + rest],
        ['lines pasted before a done to-do leave its tick on its own text', 1, 0, 0, 'a\nb', 'Bullet:Rope|To-do:a|To-do✓:bOil' + rest],
        ['and with a mark', 1, 0, 0, '- a\nb', 'Bullet:Rope|Bullet:a|To-do✓:bOil' + rest],
        ['and after it', 1, 3, 3, 'a\nb', 'Bullet:Rope|To-do✓:Oila|To-do:b' + rest],
        ['and inside it', 1, 1, 1, 'a\nm\nb', 'Bullet:Rope|To-do✓:Oa|To-do:m|To-do✓:bil' + rest],
        ['and over its start', 1, 0, 1, 'a\nb', 'Bullet:Rope|To-do:a|To-do✓:bil' + rest],
        ['and over its end', 1, 1, 3, 'a\nb', 'Bullet:Rope|To-do✓:Oa|To-do:b' + rest],
      ]) { await paste(i, from, to, text); await is(name, want); await undone(name) }
      const ids = () => s.engine.pages.get(page).at(-1).version.paragraphs.map(p => p.id), was = ids()
      await paste(1, 0, 0, 'a\nb'); await keys.press('Meta+s'); await s.told('Saved'); await s.press.waitFor({ state: 'hidden' })
      check('text pasted before keeps its own paragraph', ids()[0] === was[0] && ids()[2] === was[1] && !was.includes(ids()[1]), [was, ids()])
      await keys.press('Meta+z'); await is('and comes back whole', whole)
      const few = 'x\n'.repeat(253)
      await paste(2, 0, 9, few + 'y')
      check('one block over the limit pastes nothing and says so', await s.told('Nothing was pasted. This Page would be too long to save. Paste less, or split it into two Pages.') && await kinds() === whole)
      check('and leaves the selection', await at() === 'Paragraph 3,0,9', await at())
      await s.shoot('paste-refused-1440'); await sound('a refused paste', s)
      await paste(2, 0, 9, few)
      check('one fewer fits', await s.block.count() === 256 && !(await s.pane.locator('[role=status]').innerText()).includes('Nothing was pasted'), await s.block.count())
      await keys.press('Meta+s'); check('and the Engine takes it', await s.told('Saved') && await s.page.waitForFunction(() => document.querySelector('section.pages [role=status]').textContent === 'Saved').then(() => true) && s.engine.pages.get(page).at(-1).version.paragraphs.length === 256)
      await keys.press('Meta+z'); await is('all of it goes in one undo', whole)
      await paste(2, 9, 9, ('é'.repeat(400) + '\n').repeat(100))
      check('too much text is refused by its size, not its letters', await s.told('Nothing was pasted.') && await kinds() === whole)
      await keys.type('!'); check('the next edit clears that', await s.kept() && !(await s.pane.locator('[role=status]').innerText()).includes('pasted'))


      // The real tick box, then the next act straight away: nothing is drawn again between them.
      s.engine.write('Ticks', '- [ ] Oil', '- [x] Tar', '## Tides'); await s.list(); await s.pane.locator('[data-page]', { hasText: 'Ticks' }).click(); await s.block.first().waitFor()
      const boxes = s.pane.locator('[data-page-block] input[type=checkbox]'), start = await kinds()
      for (const [did, n, word] of [['ticked', 0, 'Oil'], ['unticked', 1, 'Tar']]) {
        const own = did === 'ticked' ? '✓' : '', page = rows => 'Oil' === word ? rows + '|To-do✓:Tar|Heading:Tides' : 'To-do:Oil|' + rows + '|Heading:Tides'
        const [a, b, c] = word, line = (text, tick = '') => 'To-do' + tick + ':' + text
        const enter = async (from, to) => { await s.pick(n, from, to); await keys.press('Enter') }
        for (const [where, act, want, caret] of [
          ['a paste at the start', () => paste(n, 0, 0, 'x\ny'), [line('x'), line('y' + word, own)], [1, 1]],
          ['a paste in the middle', () => paste(n, 1, 1, 'x\ny'), [line(a + 'x', own), line('y' + b + c, own)], [1, 1]],
          ['a paste at the end', () => paste(n, 3, 3, 'x\ny'), [line(word + 'x', own), line('y')], [1, 1]],
          ['a paste over its middle', () => paste(n, 1, 2, 'x\ny'), [line(a + 'x', own), line('y' + c, own)], [1, 1]],
          ['a paste over all of it', () => paste(n, 0, 3, 'x\ny'), [line('x'), line('y')], [1, 1]],
          ['Enter at the start', () => enter(0, 0), [line(''), line(word, own)], [1, 0]],
          ['Enter over its start', () => enter(0, 1), [line(''), line(b + c, own)], [1, 0]],
          ['Enter in the middle', () => enter(1, 1), [line(a, own), line(b + c)], [1, 0]],
          ['Enter at the end', () => enter(3, 3), [line(word, own), line('')], [1, 0]],
        ]) {
          const name = `a to-do just ${did}, then ${where}`
          await boxes.nth(n).click(); await act(); await is(name, page(want.join('|')))
          const spot = `To-do ${n + 1 + caret[0]},${caret[1]},${caret[1]}`; check(name + ', with the caret', await at() === spot, [spot, await at()])
          await keys.press('Meta+z'); await is(name + ': one undo leaves the tick', page(line(word, own)))
          await keys.press('Shift+Meta+z'); await is(name + ': one redo', page(want.join('|')))
          await keys.press('Meta+z'); await keys.press('Meta+z'); await is(name + ': and the tick is its own step', start)
        }
      }
      const key = i => s.pane.locator('[data-page-block]').nth(i).getAttribute('data-page-block'), was2 = await key(1), was3 = await key(2)
      await s.pick(1, 0, 0); await keys.press('Enter')
      check('Enter at the start of a to-do keeps its identity with its text', await key(2) === was2); await keys.press('Meta+z')
      await s.pick(2, 0, 0); await keys.press('Enter')
      await is('Enter at the start of a heading puts an empty paragraph above it', 'To-do:Oil|To-do✓:Tar|Paragraph:|Heading:Tides'); check('and it keeps its identity', await key(3) === was3)
      await keys.press('Meta+z'); await is('in one step', start)

      const again = async (name, was, want) => {
        await is(name, want); await keys.press('Meta+z'); await is(name + ': one undo', was)
        await keys.press('Shift+Meta+z'); await is(name + ': one redo', want); await keys.press('Meta+z')
      }
      await s.pick(1, 0, 3); await keys.press('Enter')
      await again('Enter over a whole done to-do leaves no tick', start, 'To-do:Oil|To-do:|To-do:|Heading:Tides')
      s.engine.write('Types', '## Tides', '> Said', '- [x] Oil', 'Low'); await s.list(); await s.pane.locator('[data-page]', { hasText: 'Types' }).click(); await s.block.first().waitFor()
      const types = ['Heading:Tides', 'Quote:Said', 'To-do✓:Oil', 'Paragraph:Low'], had = types.join('|')
      for (const [name, n, from, to, text, want] of [
        ['lines before a heading leave it a heading', 0, 0, 0, 'a\nb', 'Paragraph:a|Heading:bTides'],
        ['and before a quote', 1, 0, 0, 'a\nb', 'Paragraph:a|Quote:bSaid'],
        ['and over its start', 1, 0, 2, 'a\nb', 'Paragraph:a|Quote:bid'],
        ['and after a marked line', 0, 0, 0, '- a\nb', 'Bullet:a|Heading:bTides'],
        ['a marked last line before a heading is its own block', 0, 0, 0, 'a\n- b', 'Paragraph:a|Bullet:b|Heading:Tides'],
        ['and before a quote, alone', 1, 0, 0, '- a', 'Bullet:a|Quote:Said'],
        ['and before a done to-do', 2, 0, 0, '- [ ] a\n- [ ] b', 'To-do:a|To-do:b|To-do✓:Oil'],
        ['lines inside a heading leave both halves headings', 0, 2, 2, 'a\nb', 'Heading:Tia|Heading:bdes'],
        ['lines after a heading are text', 0, 5, 5, 'a\nb', 'Heading:Tidesa|Paragraph:b'],
        ['lines over a whole heading start with one', 0, 0, 5, 'a\nb', 'Heading:a|Paragraph:b'],
      ]) { await paste(n, from, to, text); await again(name, had, types.with(n, want).join('|')) }
      await s.close()
    })

    // A stored paragraph as the owner sees it, in the words of kinds().
    const reads = text => { const code = /^(`{3,})[^`\n]*\n(?:([^]*)\n)?\1$/.exec(text); if (code) return 'Code:' + (code[2] ?? ''); if (text === '---') return 'Divider:'
      const [mark = '', space = '', tick, number] = /^(?:#{1,3} |> |([\t ]*)(?:- (?:\[([ xX])\] )?|(\d{1,3})\. ))/.exec(text) ?? [], words = text.slice(mark.length)
      const kind = tick ? 'To-do' : number ? 'Number' : { '': 'Paragraph', '# ': 'Heading-1', '## ': 'Heading', '### ': 'Heading-3', '> ': 'Quote' }[mark] ?? 'Bullet', deep = '›'.repeat(space.replace(/[^\t]/g, '').length + (space.replace(/[^ ]/g, '').length >> 1))
      return deep + kind + (/x/i.test(tick) ? '✓' : '') + ':' + pageText.readRich(words.startsWith('\\') && (kind === 'Paragraph' ? /^\\(\\|---$|```|#{1,3} |> |[\t ]*(- |\d{1,3}\. ))/ : kind === 'Bullet' ? /^\\(\\|\[[ xX]\] )/ : /^$/).test(words) ? words.slice(1) : words).text }
    // What is styled in it, and in what is on screen, stretch by stretch.
    const SIGN = { A: 'link', STRONG: 'bold', EM: 'italic', S: 'strike', CODE: 'code' }, styledAs = text => pageText.stretches(pageText.readText(text)).filter(x => x.kinds.length).map(x => x.kinds.join('+') + (x.href ? '>' + x.href : '') + ':' + x.text).join(' ')
    const styles = s => s.pane.locator('[data-words]').evaluateAll((all, SIGN) => all.map(words => { const out = [], walk = (node, on, href) => node.childNodes.forEach(x => { if (x.nodeType !== 3) return walk(x, SIGN[x.nodeName] ? [...on, SIGN[x.nodeName]] : on, x.dataset?.href ?? href); const key = on.join('+') + (href ? '>' + href : ''); if (out.at(-1)?.[0] === key) out.at(-1)[1] += x.data; else out.push([key, x.data]) }); walk(words, [], ''); return out.filter(x => x[0]).map(x => x.join(':')).join(' ') }).join('|'), SIGN)
    // One text over many blocks: selecting, and what acts on it.
    const NOTES = ['## Before opening', 'Buoys are out along the north wall.', '- Rope', '- Lamp oil', '- [ ] Count the lamps', '- [x] Book the pilot', '> Fog lifts by nine.', 'Tide tables next.']
    const SHOWN = ['Heading:Before opening', 'Paragraph:Buoys are out along the north wall.', 'Bullet:Rope', 'Bullet:Lamp oil', 'To-do:Count the lamps', 'To-do✓:Book the pilot', 'Quote:Fog lifts by nine.', 'Paragraph:Tide tables next.']
    const noted = async (at = {}) => {
      const s = await visit(at), { page } = s, { mouse, keyboard } = page
      s.at0 = s.engine.write('Harbor notes', ...NOTES); s.stored = () => s.engine.pages.get(s.at0).at(-1).version.paragraphs
      s.is = async (name, want, at) => { const seen = [await s.kinds(), await s.at()]; check(name, seen[0] === [want].flat().join('|') && (!at || seen[1] === at), seen) }
      // Drags from one letter to another, as a hand would.
      const spot = (i, at) => s.block.nth(i).evaluate((x, at) => { const r = document.createRange(), walk = document.createTreeWalker(x, 4); let t; while ((t = walk.nextNode()) && at >= t.length && walk.nextNode()) { walk.previousNode(); at -= t.length } r.setStart(t ?? x.lastChild, at); const b = r.getBoundingClientRect(); return [b.left + .5, b.top + b.height / 2] }, at)
      s.drag = async (i, from, j, to) => { await s.block.nth(i).scrollIntoViewIfNeeded(); await mouse.move(...await spot(i, from)); await mouse.down(); await mouse.move(...await spot(j, to), { steps: 6 }); await mouse.up() }
      s.click = async (i, at, options) => mouse.click(...await spot(i, at), options)
      s.undo = async () => keyboard.press('Meta+z'); s.redo = async () => keyboard.press('Shift+Meta+z')
      await s.list(); await s.pane.locator('[data-page]').click(); await s.told('Saved')
      return s
    }
    for (const width of [1440, 390]) await part('one text ' + width, async () => {
      const s = await noted({ width }), { page, is } = s, keys = page.keyboard, n = name => `${width}: ${name}`
      check(n('no type to choose and no block to add'), await s.pane.locator('select').count() === 0 && !/Add block/i.test(await s.pane.innerText()) && await s.pane.locator('[data-page-text] button').count() === 0)
      const over = async () => { await s.drag(1, 5, 4, 5); check(n('a drag selects across blocks'), await s.at() === 'Paragraph 2,5>To-do 5,5', await s.at()) }
      const joined = (...rows) => [SHOWN[0], ...rows, ...SHOWN.slice(5)]
      const back = async name => { await s.undo(); await is(n(name + ': one undo gives back the text and the selection'), SHOWN, 'Paragraph 2,5>To-do 5,5') }
      await over()
      if (width === 1440) await s.shoot('selected-across')
      for (const [name, act, want, at] of [
        ['a letter takes its place', () => keys.type('x'), ['Paragraph:Buoysx the lamps'], 'Paragraph 2,6,6'],
        ['Backspace removes it', () => keys.press('Backspace'), ['Paragraph:Buoys the lamps'], 'Paragraph 2,5,5'],
        ['Delete removes it', () => keys.press('Delete'), ['Paragraph:Buoys the lamps'], 'Paragraph 2,5,5'],
        ['Enter leaves both ends their own block', () => keys.press('Enter'), ['Paragraph:Buoys', 'To-do: the lamps'], 'To-do 3,0,0'],
        ['Shift+Enter leaves a line', () => keys.press('Shift+Enter'), ['Paragraph:Buoys\n the lamps'], 'Paragraph 2,6,6'],
        ['a paste takes its place', () => s.paste('one\ntwo'), ['Paragraph:Buoysone', 'Paragraph:two the lamps'], 'Paragraph 3,3,3'],
      ]) { await act(); await is(n(name), joined(...want), at); await back(name); await s.redo(); await is(n(name + ': one redo'), joined(...want), at); await s.undo() }
      await keys.press('Meta+x'); await is(n('Cut takes it'), joined('Paragraph:Buoys the lamps'), 'Paragraph 2,5,5')
      await keys.press('Meta+v'); await is(n('Paste puts back the same blocks, types and ticks'), SHOWN, 'To-do 5,5,5')
      await s.undo(); await s.undo(); await is(n('and both are undone'), SHOWN, 'Paragraph 2,5>To-do 5,5')
      await s.drag(5, 4, 2, 2); check(n('a drag upward too'), await s.at() === 'To-do 6,4>Bullet 3,2', await s.at())
      await keys.press('Meta+c'); await is(n('Copy changes nothing'), SHOWN, 'To-do 6,4>Bullet 3,2')
      check(n('and another app gets plain text'), await page.evaluate(() => navigator.clipboard.readText()) === 'pe\n- Lamp oil\n- [ ] Count the lamps\n- [x] Book', await page.evaluate(() => navigator.clipboard.readText()))
      await s.click(7, 17); await keys.press('Enter'); await keys.press('Meta+v')
      await is(n('and here the blocks come back'), [...SHOWN, 'Paragraph:pe', 'Bullet:Lamp oil', 'To-do:Count the lamps', 'To-do✓:Book'], 'To-do 12,4,4')
      await s.undo(); await s.undo()
      await keys.press('Meta+a'); check(n('⌘A takes the whole text'), await s.at() === 'Heading 1,0>Paragraph 8,17', await s.at())
      await keys.press('Backspace'); await is(n('and Backspace all of it'), 'Paragraph:', 'Paragraph 1,0,0'); await s.undo(); await is(n('which one undo brings back'), SHOWN, 'Heading 1,0>Paragraph 8,17')
      await keys.press('Meta+c'); await keys.press('Backspace'); await keys.press('Meta+v'); await is(n('and so does a paste of it'), SHOWN); await s.undo(); await s.undo()
      await sound(n('one text'), s); await s.close()
    })

    for (const theme of ['midnight', 'fieldnotes']) for (const width of [1440, 390]) await part('stopped saving', async () => {
      const s = await visit({ width, theme }), n = name => `${width} ${theme}: ${name}`, told = 'Marlotte has stopped saving. Copy your text before you quit.'
      s.engine.write('Watch rota', 'Ana has the first watch.')
      await s.list(); await s.pane.locator('[data-page]').click(); await s.told('Saved')
      await s.write(0, 'Ben has the first watch.'); await s.kept()
      const warns = () => s.pane.locator('[role=status]').evaluate(x => { const p = document.createElement('p'); p.style.color = 'var(--attention)'; x.after(p); const want = getComputedStyle(p).color; p.remove(); return getComputedStyle(x).color === want })
      await s.page.evaluate(() => window.__press.menu('lost'))
      check(n('a Page says saving has stopped, as a warning'), await s.told(told) && await warns())
      check(n('with no Save and no Discard draft'), !await s.press.isVisible() && !await s.pane.getByText('Discard draft').isVisible())
      const calls = s.engine.calls.length; await s.page.keyboard.press('Meta+s')
      check(n('and the shortcut sends nothing'), s.engine.calls.length === calls)
      await s.shoot(`stopped-page-${width}-${theme}`); await sound(n('the Page'), s)
      await s.pane.locator('[data-back]').click(); await s.pane.locator('[data-page-list]').waitFor()
      check(n('the list says it too, as a warning'), await s.told(told) && await warns())
      await s.shoot(`stopped-list-${width}-${theme}`); await sound(n('the list'), s)
      check(n('and a quit has to ask'), await s.page.evaluate(() => window.unkept()) === true)
      await s.close()
    })

    await part('one text, by keys', async () => {
      const s = await noted(), { page, is } = s, keys = page.keyboard, press = async (key, times = 1) => { for (let i = 0; i < times; i++) await keys.press(key) }
      const at = async (name, want) => check(name, await s.at() === want, await s.at())
      await s.click(2, 2); await keys.down('Shift'); await s.click(2, 4); await keys.up('Shift')
      await at('Shift+click in a block selects words to there', 'Bullet 3,2,4')
      await s.click(2, 2); await press('Shift+ArrowRight', 3); await at('Shift+Right goes into the next block', 'Bullet 3,2>Bullet 4,0')
      await press('Shift+ArrowLeft', 4); await at('and Shift+Left back', 'Bullet 3,2,1')
      await s.click(1, 3); await press('Shift+ArrowDown', 3); check('Shift+Down goes on over blocks', /^Paragraph 2,3>To-do 5,/.test(await s.at()), await s.at())
      await press('Shift+ArrowUp', 4); check('and Shift+Up back past the start', /^Paragraph 2,3>Heading 1,/.test(await s.at()), await s.at())
      const x = () => page.evaluate(() => getSelection().getRangeAt(0).getBoundingClientRect().left)
      await s.click(7, 12); const from = await x()
      await press('ArrowUp', 6); check('Up keeps the column', (await s.at()).startsWith('Paragraph 2,') && Math.abs(await x() - from) < 8, [await s.at(), from, await x()])
      await press('ArrowDown', 6); await at('and Down comes back to it, over shorter lines', 'Paragraph 8,12,12')
      await s.click(3, 4); await press('Shift+Enter'); await is('Shift+Enter makes a line inside the block', SHOWN.with(3, 'Bullet:Lamp\n oil'), 'Bullet 4,5,5')
      await press('Backspace'); await is('and Backspace takes it away', SHOWN, 'Bullet 4,4,4')
      await s.click(7, 17); await press('Shift+Enter'); await keys.type('More.'); await is('one at the end can be written on', SHOWN.with(7, 'Paragraph:Tide tables next.\nMore.'), 'Paragraph 8,23,23')
      await press('Meta+s'); await s.told('Saved'); check('and is saved as a line', s.stored().at(-1).text === 'Tide tables next.\nMore.', s.stored().at(-1))
      await s.click(4, 0); await press('Delete'); await is('Delete takes the next letter', SHOWN.with(4, 'To-do:ount the lamps').with(7, 'Paragraph:Tide tables next.\nMore.')); await s.undo()
      await s.click(2, 4); await press('Delete'); check('and at the end joins the next block', (await s.kinds()).includes('Bullet:RopeLamp oil|To-do:Count'), await s.kinds()); await s.undo()
      await s.click(7, 11); await press('Alt+Backspace'); check('a word goes in one press', (await s.kinds()).endsWith('Paragraph:Tide  next.\nMore.'), await s.kinds()); await s.undo()
      await press('Meta+Backspace'); check('and so does a line to its start', (await s.kinds()).endsWith('Paragraph: next.\nMore.'), await s.kinds()); await s.undo()
      // The Edit menu: Undo and Redo are the app's; the rest are the browser's own commands.
      const cdp = await page.context().newCDPSession(page), menu = async name => { await cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', commands: [name] }); await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp' }) }
      const whole = await s.kinds(); await s.drag(2, 2, 6, 3)
      await menu('copy'); await menu('cut'); check('Edit › Cut takes a selection over blocks', (await s.kinds()).includes('Bullet:Ro lifts by nine.'), await s.kinds())
      await menu('paste'); await is('Edit › Paste puts it back', whole, 'Quote 7,3,3')
      await page.evaluate(() => { window.__press.menu('undo'); window.__press.menu('undo') }); await is('Edit › Undo takes back both, with the selection', whole, 'Bullet 3,2>Quote 7,3')
      await page.evaluate(() => window.__press.menu('redo')); check('Edit › Redo makes one again', (await s.kinds()).includes('Bullet:Ro lifts'), await s.kinds()); await s.undo()
      await menu('selectAll'); await at('Edit › Select All takes the text', 'Heading 1,0>Paragraph 8,23')
      await s.close()
    })

    await part('one text, ticks', async () => {
      const s = await noted(), { page, is } = s, keys = page.keyboard, box = i => s.pane.locator('[data-page-block] input').nth(i)
      const both = [...SHOWN.slice(0, 4), 'To-do✓:Count the lamps', ...SHOWN.slice(5)], none = [...SHOWN.slice(0, 5), 'To-do:Book the pilot', ...SHOWN.slice(6)]
      await s.click(1, 3); await box(0).click(); await is('a click ticks, and the caret stays where it was', both, 'Paragraph 2,3,3'); await s.undo(); await is('one undo unticks', SHOWN, 'Paragraph 2,3,3')
      await s.click(4, 4); await keys.press('Meta+Enter'); await is('⌘Return ticks the to-do with the caret', both, 'To-do 5,4,4'); await keys.press('Meta+Enter'); await is('and unticks it', SHOWN, 'To-do 5,4,4')
      await s.drag(3, 1, 6, 2); await keys.press('Meta+Enter'); await is('over several, all are done', both, 'Bullet 4,1>Quote 7,2'); await keys.press('Meta+Enter'); check('and then none', (await s.kinds()) === none.join('|'), await s.kinds())
      await s.click(1, 3); await keys.press('Meta+Enter'); check('elsewhere it does nothing', (await s.kinds()) === none.join('|'), await s.kinds())
      await s.close()
    })

    await part('one text, kept', async () => {
      // Stored in ways the app itself never writes. What the owner doesn't touch stays as it is.
      const odd = ['Watch', '[] Oil', '-  Two spaces', '\\- kept', '- [X] Big mark', '  led by spaces', 'one\ntwo', '']
      const s = await visit(), { engine, page } = s, keys = page.keyboard, at = engine.write('Odd', ...odd), now = () => engine.pages.get(at).at(-1).version.paragraphs, save = async () => { await keys.press('Meta+s'); await s.told('Saved'); await s.press.waitFor({ state: 'hidden' }) }
      const was = now()
      await s.list(); await s.pane.locator('[data-page]').click(); await s.told('Saved')
      await s.block.first().click(); await keys.press('End'); await keys.type(' bill'); await save()
      check('blocks nobody touched keep their stored text exactly', JSON.stringify(now()) === JSON.stringify(was.with(0, { ...was[0], text: 'Watch bill' })), now())
      await keys.press('Enter'); await keys.type('Second'); await save()
      check('a split keeps the id with its text', now()[0].id === was[0].id && now()[2].id === was[1].id && !was.some(p => p.id === now()[1].id), now())
      const split = now(); await keys.press('Home'); await keys.press('Backspace'); await save()
      check('a join keeps the first', now()[0].id === was[0].id && now()[1].id === was[1].id && now()[0].text === 'Watch billSecond', now())
      await s.pane.locator('[role=status]').innerText(); await keys.press('Meta+z'); await save()
      check('undo past that save has the text again, and every other id', now().length === split.length && now().every((p, i) => p.text === split[i].text && (i === 1 || p.id === split[i].id)), [split, now()])
      // A save that settles while the owner goes on.
      const during = async act => { let go; engine.during = () => new Promise(x => { go = x }); await keys.press('Meta+s'); await page.waitForTimeout(60); await act(() => { engine.during = undefined; go() }) }
      await s.block.nth(1).click(); await keys.press('End'); await keys.type('A')
      await during(async settle => { await keys.press('Enter'); await keys.type('new wo'); settle(); await keys.type('rds', { delay: 40 }); await page.waitForTimeout(200); await keys.type(' here') })
      check('a save that settles mid-word moves neither text nor caret', await s.at() === 'Paragraph 3,14,14' && await s.block.nth(2).textContent() === 'new words here', [await s.at(), await s.kinds()])
      const first = now().map(p => p.id); await save()
      check('and what it saved keeps its ids', first.every(id => now().some(p => p.id === id)) && now().length === first.length + 1 && now()[2].text === 'new words here', [first, now()])
      await s.block.nth(1).click(); await keys.press('End'); await keys.type('!')
      await during(async settle => {
        const cdp = await page.context().newCDPSession(page), compose = text => cdp.send('Input.imeSetComposition', { text, selectionStart: text.length, selectionEnd: text.length })
        await compose('し'); await compose('しお'); settle(); await page.waitForTimeout(250); await compose('しおり'); await cdp.send('Input.insertText', { text: '潮' })
      })
      check('nor one that settles while an input method composes', (await s.block.nth(1).textContent()).endsWith('!潮') && (await s.at()).startsWith('Paragraph 2,'), [await s.at(), await s.kinds()])
      await save(); check('which is saved too', now()[1].text.endsWith('!潮'), now()[1])
      const e = await s.errors(); check('one text, kept: no error', !e[0].length && !e[1], e); await s.close()
    })

    await part('one text, past its edges', async () => {
      // Every kind of block, last reached with more below it, and let go beside the column.
      const s = await visit(), { page } = s, { mouse, keyboard: keys } = page, rows = ['- milk', '- bread', '- eggs', 'Done', '- [ ] tick', 'Then', '> said', 'para', '- next', 'After']
      s.engine.write('Edges', ...rows); await s.list(); await s.pane.locator('[data-page]').click(); await s.told('Saved')
      const whole = await s.kinds(), first = await s.block.first().boundingBox(), box = i => s.block.nth(i).boundingBox(), middle = b => b.y + b.height / 2
      for (const [i, kind] of [[2, 'Bullet'], [4, 'To-do'], [6, 'Quote'], [7, 'Paragraph']]) for (const by of [2, 12, 60, 200]) {
        const b = await box(i), y = middle(b), text = await s.block.nth(i).textContent()
        await mouse.move(first.x + 1, middle(first)); await mouse.down(); await mouse.move(b.x + 20, y, { steps: 4 }); await mouse.move(b.x + b.width + by, y, { steps: 4 }); await mouse.up()
        const seen = await s.at(); await keys.press('Backspace'); const left = await s.kinds()
        check(`a drag to a ${kind.toLowerCase()} and ${by} px past the edge takes all of it`, seen === `Bullet 1,0>${kind} ${i + 1},${text.length}` && left === ['Bullet:', ...whole.split('|').slice(i + 1)].join('|'), [seen, left])
        await keys.press('Meta+z'); await s.block.nth(9).waitFor()
      }
      const third = await box(2), eighth = await box(7), last = await box(9), text = await s.pane.locator('[data-page-text]').boundingBox(), right = third.x + third.width
      const held = () => s.block.evaluateAll(a => a.flatMap((x, i) => x.parentElement.dataset.held ? [i + 1] : []).join())
      const from = async (name, x, y, want) => { await mouse.move(x, y); await mouse.down(); await mouse.move(eighth.x + 60, middle(eighth), { steps: 6 }); await mouse.up(); check(`a drag that starts ${name} selects whole blocks`, await held() === want, await held()) }
      const reach = async (name, x, y, want) => { await s.block.nth(4).click(); await keys.press('Home'); await keys.down('Shift'); await mouse.click(x, y); await keys.up('Shift'); check(`and Shift+click ${name} takes the blocks to there`, await held() === want, await held()) }
      await from('in the left margin', third.x - 100, middle(third), '3,4,5,6,7,8'); await reach('in the left margin', third.x - 100, middle(third), '3,4,5')
      await from('in the right margin', right + 100, middle(third), '3,4,5,6,7,8'); await reach('in the right margin', right + 100, middle(eighth), '5,6,7,8')
      await from('below the last line', last.x + 60, last.y + 150, '8,9,10'); await reach('below the last line', last.x + 60, last.y + 150, '5,6,7,8,9,10')
      for (const [name, x, y, want] of [['left margin', third.x - 100, middle(third), 'Bullet 3,0,0'], ['right margin', right + 100, middle(third), 'Bullet 3,4,4'], ['space below', last.x + 1, last.y + 150, 'Paragraph 10,5,5']]) {
        await s.block.nth(5).click(); await mouse.click(x, y); check(`a click in the ${name} puts the caret on that line`, await s.at() === want, await s.at())
        await mouse.click(x, y, { clickCount: 3 }); check('and three clicks take only its block', new RegExp('^' + want.split(',')[0] + ',0,[45]$').test(await s.at()), await s.at())
      }
      check('and nothing scrolls sideways', await page.evaluate(() => { const m = document.querySelector('main'); return m.scrollWidth <= m.clientWidth }))
      await s.close()
    })

    await part('one text, and its title', async () => {
      const s = await noted(), { page, is } = s, keys = page.keyboard, title = s.pane.getByLabel('Page title')
      const inTitle = () => title.evaluate(x => document.activeElement === x && [x.selectionStart, x.selectionEnd].join()), end = 'Harbor notes'.length
      for (const key of ['ArrowDown', 'ArrowRight']) {
        await title.click(); await keys.press('End'); await keys.press(key); check(`${key} at the end of the title goes to the text`, await s.at() === 'Heading 1,0,0', await s.at())
      }
      await keys.press('ArrowLeft'); check('ArrowLeft at its start goes to the end of the title', await inTitle() === `${end},${end}`, await inTitle())
      await keys.press('ArrowLeft'); await keys.press('ArrowRight'); check('ArrowRight inside the title stays in it', await inTitle() === `${end},${end}`, await inTitle())
      await keys.press('ArrowRight'); await keys.press('ArrowUp'); check('ArrowUp goes to the title', /^\d+,\d+$/.test(await inTitle()), await inTitle())
      await keys.press('ArrowDown'); await keys.press('ArrowRight'); await keys.press('ArrowLeft'); check('ArrowLeft after a letter stays in the text', await s.at() === 'Heading 1,0,0', await s.at())
      await keys.press('Shift+ArrowLeft'); check('and so does a selection', await s.at() === 'Heading 1,0,0', await s.at())
      await title.click(); await keys.press('End'); await keys.press('Shift+ArrowRight'); check('in the title too', await inTitle() === `${end},${end}`, await inTitle())
      await is('and nothing is changed', SHOWN); await s.close()
    })

    await part('one text, marks', async () => {
      const s = await visit(), { page } = s, keys = page.keyboard, is = async (name, want) => check(name, await s.kinds() === want, await s.kinds())
      s.engine.write('Marks', ''); await s.list(); await s.pane.locator('[data-page]').click(); await s.told('Saved'); await s.block.first().click()
      for (const [mark, kind] of [['# ', 'Heading-1'], ['## ', 'Heading'], ['### ', 'Heading-3'], ['- ', 'Bullet'], ['* ', 'Bullet'], ['> ', 'Quote'], ['[] ', 'To-do'], ['[ ] ', 'To-do'], ['[x] ', 'To-do✓'], ['- [ ] ', 'To-do'], ['* [ ] ', 'To-do'], ['- [x] ', 'To-do✓'], ['#### ', '']]) {
        await keys.type(mark + 'Oil'); await is(kind ? `“${mark}” typed makes a ${kind.toLowerCase()}` : 'four marks have no block of their own, and stay text', kind ? `${kind}:Oil` : `Paragraph:${mark}Oil`)
        await keys.press('Meta+a'); await keys.press('Backspace'); await keys.press('Backspace'); await is('two Backspaces leave plain text', 'Paragraph:')
        await s.paste(mark + 'Oil'); await is(`and “${mark}” pasted does the same`, kind ? `${kind}:Oil` : `Paragraph:${mark}Oil`)
        await keys.press('Meta+a'); await keys.press('Backspace'); await keys.press('Backspace')
      }
      await keys.type('- '); await keys.type('[ ] '); await is('a bullet becomes a to-do', 'To-do:'); await keys.press('Meta+z'); await is('one undo gives back what was typed', 'Bullet:[ ] ')
      await keys.press('Meta+a'); await keys.press('Backspace'); await keys.press('Backspace'); await keys.type('Oil [ ] lamp * rope ## end'); await is('and a mark inside a line is only text', 'Paragraph:Oil [ ] lamp * rope ## end')
      await s.close()
    })

    await part('one text, undo by words', async () => {
      const s = await noted(), { page } = s, keys = page.keyboard, title = s.pane.getByLabel('Page title'), last = () => s.block.last().textContent()
      await s.click(7, 17); await keys.press('Enter'); const words = 'One sentence typed without a pause. Then another.'
      await keys.type(words); const seen = []; while (await last()) { await s.undo(); seen.push(await last()); if (seen.length > 20) break }
      check('each undo takes back a word typed', seen.join('|') === 'One sentence typed without a pause. Then |One sentence typed without a pause. |One sentence typed without a |One sentence typed without |One sentence typed |One sentence |One |', seen)
      for (let i = 0; i < seen.length; i++) await s.redo(); check('and redo puts them back', await last() === words, await last())
      await title.click(); await keys.press('End'); await keys.type(' for May'); await s.undo(); check('in the title too', await title.inputValue() === 'Harbor notes for ', await title.inputValue())
      await s.close()
    })

    for (const [width, height] of [[1440, 900], [390, 844]]) await part('one text, in view ' + width, async () => {
      const s = await visit({ width }), { page, engine } = s, keys = page.keyboard, n = name => `${width}: ${name}`
      engine.write('Long log', ...Array.from({ length: 200 }, (_, i) => `Line ${i} of the harbor log.`))
      await s.list(); await s.pane.locator('[data-page]').click(); await s.told('Saved')
      // The notice is in view, whole, over no words the owner is writing, and the caret and focus are where they were.
      const view = () => page.evaluate(() => { const m = document.querySelector('main').getBoundingClientRect(), r = document.querySelector('.pages [role=status]').getBoundingClientRect(), bar = document.querySelector('[data-pages-bar]').getBoundingClientRect(), g = getSelection().getRangeAt(0), c = [...g.getClientRects()].at(-1) ?? g.startContainer.getBoundingClientRect()
        return { shown: r.height > 0 && r.top >= m.top && r.bottom <= m.bottom, clear: c.top >= bar.bottom && c.bottom <= m.bottom, text: document.activeElement.matches('[data-page-text]'), top: c.top, bar: bar.bottom - m.top, seen: document.elementFromPoint(r.left + 4, r.top + r.height / 2)?.closest('[role=status]') !== null } })
      const good = async (name, text, at) => { check(n(name), await s.told(text), await s.pane.locator('[role=status]').innerText()); await page.waitForTimeout(80); const v = await view(); check(n(name + ', in view, with the writing beside it'), v.shown && v.seen && v.clear && v.text && await s.at() === at, [v, await s.at()]) }
      const REFUSED = 'Nothing was pasted. This Page would be too long to save.'
      await s.block.nth(150).scrollIntoViewIfNeeded(); await s.block.nth(150).click(); await keys.press('Meta+ArrowRight')
      const end = await s.at(); await s.paste(Array.from({ length: 100 }, (_, i) => 'More ' + i).join('\n')); await good('a refused paste says so', REFUSED, end); await s.shoot(`notice-${width}`)
      await keys.type('!'); check(n('and goes with the next edit'), await s.kept()); await keys.press('Backspace')
      // With the line at the very top of the view, it comes down just far enough.
      await page.evaluate(() => { const m = document.querySelector('main'), l = document.querySelectorAll('[data-words]')[150]; m.scrollTop += l.getBoundingClientRect().top - m.getBoundingClientRect().top - 2 }); await page.waitForTimeout(50)
      await s.paste(Array.from({ length: 100 }, (_, i) => 'More ' + i).join('\n')); await good('a refused paste at the top of the view', REFUSED, end)
      for (let i = 0; i < 25; i++) await keys.press('ArrowUp'); const v = await view(); check(n('and the caret never goes under it'), v.clear, v)
      await s.block.nth(199).scrollIntoViewIfNeeded(); await s.block.nth(199).click(); await keys.press('Meta+ArrowRight'); await s.paste('\n' + Array.from({ length: 56 }, (_, i) => 'More ' + i).join('\n'))
      check(n('256 blocks are fine'), await s.block.count() === 256 && !(await s.pane.locator('[data-long]').count()), await s.block.count())
      const LONG = 'This Page is too long to save. Shorten it or split it in two.'
      await keys.press('Enter'); await keys.type('one more'); await good('one block more says so at once', LONG, 'Paragraph 257,8,8'); await s.shoot(`too-long-${width}`)
      check(n('and the draft is kept'), await s.told('This Page is too long to save. Shorten it or split it in two. Your draft is safe on this Mac.'), await s.pane.locator('[role=status]').innerText())
      await keys.press('Meta+s'); await good('a refused save says so', 'Not saved. This Page is too long. Shorten it or split it in two.', 'Paragraph 257,8,8'); await s.shoot(`refused-${width}`)
      for (let i = 0; i < 9; i++) await keys.press('Backspace'); check(n('and short enough again, it goes'), await s.block.count() === 256 && await s.kept(), await s.pane.locator('[role=status]').innerText())
      await keys.press('Meta+s'); check(n('and it saves'), await s.told('Saved'))
      // One long line counts as much as many.
      await s.paste('harbor log '.repeat(5000)); await good('a long line pasted is refused too', REFUSED, 'Paragraph 256,7,7')
      await s.close()
    })

    await part('one text, input methods', async () => {
      const s = await noted(), { page, is } = s, keys = page.keyboard, cdp = await page.context().newCDPSession(page)
      const compose = (text, replacementStart, replacementEnd) => cdp.send('Input.imeSetComposition', { text, selectionStart: text.length, selectionEnd: text.length, replacementStart, replacementEnd }), commit = text => cdp.send('Input.insertText', { text })
      const long = async (...texts) => { for (const text of texts) await compose(text) }
      await s.click(2, 4); await commit(' and the long line'); await is('text put in whole, as dictation does', SHOWN.with(2, 'Bullet:Rope and the long line'), 'Bullet 3,22,22'); await s.undo()
      await s.click(1, 5); await long('k', 'か', 'かん'); await commit('缶'); await is('Japanese in the middle of a line', SHOWN.with(1, 'Paragraph:Buoys缶 are out along the north wall.'), 'Paragraph 2,6,6')
      await s.undo(); await is('is one undo', SHOWN, 'Paragraph 2,5,5')
      await long('´'); await commit('é'); await is('a dead key gives one letter', SHOWN.with(1, 'Paragraph:Buoysé are out along the north wall.')); await s.undo()
      await long('か'); await long(''); await is('one given up leaves nothing', SHOWN, 'Paragraph 2,5,5')
      await s.drag(1, 5, 4, 5); await long('か', 'かん'); await commit('缶'); await is('over a selection of several blocks', [SHOWN[0], 'Paragraph:Buoys缶 the lamps', ...SHOWN.slice(5)], 'Paragraph 2,6,6')
      await s.undo(); await is('is one undo too', SHOWN, 'Paragraph 2,5>To-do 5,5')
      await s.click(7, 17); await keys.press('Enter'); await long('に', 'にほん'); await commit('日本'); await is('in an empty block', [...SHOWN, 'Paragraph:日本'], 'Paragraph 9,2,2')
      // No key or mouse here makes these two, so the events are made up: a correction from the spelling menu, and text dropped from another app.
      const made = (inputType, i, from, to, text) => page.evaluate(([inputType, i, from, to, text]) => {
        const node = document.querySelectorAll('[data-words]')[i].firstChild, dataTransfer = new DataTransfer(); dataTransfer.setData('text/plain', text)
        return document.querySelector('[data-page-text]').dispatchEvent(new InputEvent('beforeinput', { inputType, dataTransfer, bubbles: true, cancelable: true, targetRanges: [new StaticRange({ startContainer: node, startOffset: from, endContainer: node, endOffset: to })] }))
      }, [inputType, i, from, to, text])
      const whole = (await s.kinds()).split('|'); await made('insertReplacementText', 6, 0, 3, 'Mist'); await is('a correction replaces the words it names', whole.with(6, 'Quote:Mist lifts by nine.'), 'Quote 7,4,4'); await s.undo(); check('in one undo', await s.kinds() === whole.join('|'), await s.kinds())
      await made('insertFromDrop', 2, 4, 4, ' and chain\n- Tar'); check('dropped lines become blocks where they land', (await s.kinds()).includes('|Bullet:Rope and chain|Bullet:Tar|Bullet:Lamp oil|'), await s.kinds()); await s.undo()
      // Last, as a press made here does not end the composing as a real one does.
      await s.click(8, 2); await long('ご'); await s.click(2, 1); check('and leaving part way keeps what was written', (await s.kinds()).endsWith('|Paragraph:日本ご') && await s.at() === 'Bullet 3,1,1', [await s.kinds(), await s.at()])
      await sound('input methods', s); await s.close()
    })

    await part('one text, only what changed', async () => {
      const s = await visit(), { engine, page } = s, keys = page.keyboard
      engine.write('Long log', ...Array.from({ length: 255 }, (_, i) => i % 5 ? `Line ${i} of the harbor log.` : '- Item ' + i))
      await s.list(); await s.pane.locator('[data-page]').click(); await s.told('Saved'); await s.block.nth(127).click(); await keys.press('End')
      await page.evaluate(() => { const seen = window.__drawn = new Set(); new MutationObserver(all => { for (const m of all) { const el = m.target.nodeType === 1 ? m.target : m.target.parentElement; if (el) seen.add(el.closest('[data-page-block]')?.dataset.pageBlock ?? 'text') } }).observe(document.querySelector('[data-page-text]'), { subtree: true, childList: true, characterData: true, attributes: true })
        const waits = window.__waits = []; addEventListener('keydown', () => { const from = performance.now(), { port1, port2 } = new MessageChannel(); port1.onmessage = () => waits.push(performance.now() - from); requestAnimationFrame(() => port2.postMessage(0)) }, true) })
      const drawn = () => page.evaluate(() => { const all = [...window.__drawn]; window.__drawn.clear(); return all }), key = await s.pane.locator('[data-page-block]').nth(127).getAttribute('data-page-block')
      for (let i = 0; i < 40; i++) { await keys.press('abcd e'[i % 6] === ' ' ? 'Space' : 'abcd e'[i % 6]); await page.waitForTimeout(15) }
      const touched = await drawn(); check('typing in 255 blocks draws one of them', touched.join() === key, touched)
      const waits = (await page.evaluate(() => window.__waits)).sort((a, b) => a - b); console.log(`  key to next frame, 255 blocks: median ${waits[20].toFixed(1)} ms, p95 ${waits[37].toFixed(1)} ms, most ${waits[39].toFixed(1)} ms`)
      await keys.press('Enter'); const split = await drawn(); check('a split at the end adds one and draws no other', split.filter(x => x !== 'text' && x !== key).length <= 1, split)
      await keys.press('Meta+z'); const undone = await drawn(); check('and its undo too', undone.length <= 2, undone)
      await s.close()
    })

    await part('one text, as text', async () => {
      const s = await noted(), { page, is } = s
      await s.click(7, 17); await page.evaluate(async html => { await navigator.clipboard.write([new ClipboardItem({ 'text/plain': new Blob([' ' + html], { type: 'text/plain' }), 'text/html': new Blob([html + '<span>bold</span>'], { type: 'text/html' }) })]) }, markup)
      await page.keyboard.press('Meta+v'); await is('pasted markup is only its plain text', SHOWN.with(7, 'Paragraph:Tide tables next. ' + markup))
      await page.evaluate(html => navigator.clipboard.write([new ClipboardItem({ 'text/plain': new Blob(['bold'], { type: 'text/plain' }), 'text/html': new Blob([html + '<b onclick="window.__hit=1">bold</b>'], { type: 'text/html' }) })]), markup); await page.keyboard.press('Meta+v'); await is('and rich text gives its words and their style', SHOWN.with(7, 'Paragraph:Tide tables next. ' + markup + 'bold')); await s.undo()
      check('and makes no element', await s.pane.locator('[data-page-text] :is(img,b)').count() === 0)
      // What a screen reader is given.
      const { nodes } = await (await page.context().newCDPSession(page)).send('Accessibility.getFullAXTree'), by = new Map(nodes.map(n => [n.nodeId, n])), said = n => n.role?.value, prop = (n, name) => n.properties?.find(p => p.name === name)?.value.value
      const fields = nodes.filter(n => said(n) === 'textbox' && n.name?.value === 'Page text'), inside = [], walk = n => { inside.push(n); for (const id of n.childIds ?? []) if (by.has(id)) walk(by.get(id)) }
      if (fields[0]) walk(fields[0])
      const has = (role, name) => inside.filter(n => said(n) === role && (name === undefined || n.name?.value === name))
      check('a screen reader has one named field of many lines', fields.length === 1 && prop(fields[0], 'multiline') === true && prop(fields[0], 'editable') === 'richtext' && nodes.filter(n => said(n) === 'textbox' && prop(n, 'multiline')).length === 1, fields.map(n => [n.name, n.properties]))
      check('with its heading, list, items and quote', has('heading', 'Before opening').length === 1 && prop(has('heading')[0], 'level') === 2 && has('list').length === 1 && has('listitem').length === 4 && has('blockquote').length === 1, inside.map(n => [said(n), n.name?.value]))
      check('and each to-do by its words and whether it is done', prop(has('checkbox', 'Count the lamps')[0] ?? {}, 'checked') === 'false' && prop(has('checkbox', 'Book the pilot')[0] ?? {}, 'checked') === 'true', has('checkbox').map(n => [n.name?.value, n.properties]))
      await sound('as text', s); await s.close()
    })

    await part('navigation', async () => {
      const engine = pagesEngine(), page = engine.write('Watch bill', 'First watch'), s = await visit({ engine })
      await s.list(); await s.pane.locator('[data-page]').click(); await s.told('Saved')
      await s.block.first().click(); await s.page.keyboard.press('End'); await s.page.keyboard.type(' is Ana')
      await s.page.locator('[data-place=home] >> visible=true').click()
      check('Home puts Pages away', await s.pane.isHidden() && await s.page.locator('[data-home-brief]').isVisible())
      await s.list(); await s.pane.locator('[data-page]').first().waitFor()
      check('and saves what he wrote', /^Watch bill Edited /.test((await s.rows()).join()) && s.engine.pages.get(page).length === 2 && s.engine.pages.get(page)[1].version.paragraphs[0].text === 'First watch is Ana', await s.rows())
      await s.pane.locator('[data-page]').click(); await s.told('Saved')
      check('the text is still there', await s.block.first().textContent() === 'First watch is Ana')
      await s.close()
    })

    // The drafts here, as a build that recorded no permits left them: they wait for his press.
    const unpermitted = dir => { fs.rmSync(path.join(dir, 'page-permits-v1'), { recursive: true, force: true }); return dir }
    for (const width of [1440, 1024, 390]) await part('discard ' + width, async () => {
      // A draft from before the app was last opened, which may be discarded or saved.
      const before = async (engine, hostDir, make) => { const s = await visit({ engine, hostDir, width }); await s.list(); await make(s); await s.kept(); await s.close(); unpermitted(hostDir); const next = await visit({ engine, hostDir, width }); await next.list(); await next.pane.locator('[data-draft]').click(); await next.kept(); return next }
      const engine = pagesEngine(), hostDir = folder()
      let s = await before(engine, hostDir, async s => { await s.pane.locator('[data-new-page]').click(); await s.title.fill('Only copy') }), { page, pane } = s, drop = pane.getByRole('button', { name: 'Discard draft' })
      const asked = async name => check(`${width} ${name}`, await pane.locator('[data-ask]').isVisible() && await s.title.inputValue() === 'Only copy' && fs.readdirSync(path.join(s.hostDir, 'page-drafts-v1')).length === 1)
      const { x, y, width: w, height: h } = await drop.boundingBox()
      for (const [across, down] of [[.5, .5], [.02, .5], [.98, .5], [.5, .05], [.5, .95]]) {
        await page.mouse.dblclick(x + w * across, y + h * down, { delay: 20 }); await page.waitForTimeout(120)
        await asked(`a double click at ${across}, ${down} of Discard draft only asks`)
        await page.mouse.click(x + w * across, y + h * down); await page.waitForTimeout(120)
        await asked('and a later click there changes nothing')
        await pane.getByRole('button', { name: 'Keep draft' }).click()
        check(`${width} and Keep draft keeps it`, await drop.isVisible() && await pane.locator('[data-ask]').count() === 0 && await s.title.inputValue() === 'Only copy')
      }
      for (const key of ['Enter', 'Space']) {
        await drop.focus()
        for (let i = 0; i < 6; i++) await page.keyboard.down(key)
        await page.keyboard.up(key); await page.waitForTimeout(120)
        await asked(`a held ${key} only asks`)
        check(`and ${key} pressed again keeps the draft`, await page.keyboard.press(key).then(() => drop.isVisible()) && await s.title.inputValue() === 'Only copy')
      }
      for (let i = 0; i < 6; i++) await page.mouse.click(x + w / 2, y + h / 2)
      await page.waitForTimeout(120); await asked('six quick clicks only ask')
      const [q, stay, out] = await pane.locator('[data-ask] > :not(:has(button)), [data-ask] button').evaluateAll(a => a.map(x => { const r = x.getBoundingClientRect(); return [x.textContent, r.left, r.right, r.top, r.bottom] }))
      check(width + ' the question and its answers are on one line, in order', q[0] === 'Discard this draft?' && stay[0] === 'Keep draft' && out[0] === 'Discard' && q[2] <= stay[1] && stay[2] <= out[1] && stay[3] === out[3] && q[3] >= stay[3] && q[4] <= stay[4], [q, stay, out])
      check(width + ' and clear of the press that asked', (stay[3] >= y + h || stay[4] <= y) && await page.evaluate(() => document.activeElement.textContent) === 'Keep draft', [y + h, stay])
      await s.shoot('discard-' + width); await sound(width + ' the question', s)
      await page.keyboard.press('Meta+s'); await s.told('Saved')
      check(width + ' a save takes the question away', await pane.locator('[data-ask]').count() === 0 && await drop.isHidden() && await page.evaluate(() => document.activeElement !== document.body))
      await s.close(); s = await before(engine, hostDir, async s => { await s.pane.locator('[data-page]').click(); await s.title.fill('Only copy, changed') }); ({ page, pane } = s); drop = pane.getByRole('button', { name: 'Discard draft' })
      await drop.click(); await s.kept(); await s.shoot('discard-saved-' + width); await sound(width + ' the longer question', s); await pane.getByRole('button', { name: 'Discard', exact: true }).click(); await s.told('Saved')
      check(width + ' Discard still discards', await s.title.inputValue() === 'Only copy')
      await s.close()
    })

    await part('quit', async () => {
      const s = await visit(), quit = s => s.page.evaluate(() => window.prepareClose())
      await s.list(); await s.pane.locator('[data-new-page]').click()
      await s.title.fill('Night orders'); await s.write(0, 'Written just before quitting')
      check('a quit saves the last words first', await quit(s) === true && [...s.engine.pages.values()][0]?.at(-1).version.paragraphs[0].text === 'Written just before quitting' && !fs.readdirSync(path.join(s.hostDir, 'page-drafts-v1')).length)
      await s.close()
      // Mid-save: an Engine that takes the save and never answers does not hold up the quit.
      const slow = await visit({ engine: s.engine, hostDir: s.hostDir }), started = Date.now()
      await slow.list(); await slow.pane.locator('[data-page]').click(); await slow.told('Saved')
      let answer; s.engine.during = () => new Promise(go => { answer = go })
      await slow.write(0, 'First words'); await slow.save(); await slow.told('Saving…'); await slow.page.keyboard.type(', and then more')
      check('a quit mid-save waits only so long', await quit(slow) === true && Date.now() - started < 8000, Date.now() - started)
      await slow.close(); s.engine.during = undefined; answer(); await new Promise(go => setTimeout(go, 100))
      check('the save it made lands once', [...s.engine.pages.values()][0].map(x => x.version.paragraphs[0].text).join('|') === 'Written just before quitting|First words')
      const again = await visit({ engine: s.engine, hostDir: s.hostDir })
      await again.page.waitForTimeout(2500); await again.list(); await again.pane.locator('[data-page]').click(); await again.told('Saved')
      check('the next start has every word', await again.block.first().textContent() === 'First words, and then more' && await again.pane.locator('button[data-draft]').count() === 0, await again.block.first().textContent())
      check('and has saved them once, without him', s.engine.pages.size === 1 && [...s.engine.pages.values()][0].map(x => x.version.paragraphs[0].text).join('|') === 'Written just before quitting|First words|First words, and then more', [...s.engine.pages.values()][0].map(x => x.version.paragraphs[0].text))
      fs.rmSync(path.join(s.hostDir, 'page-drafts-v1'), { recursive: true }); fs.writeFileSync(path.join(s.hostDir, 'page-drafts-v1'), '')
      await again.write(0, 'Nowhere to keep this')
      check('a draft that can’t be kept says so', await again.told('couldn’t keep a draft on this Mac'))
      check('and stops the quit', await again.page.evaluate(() => window.prepareClose()) === false)
      await again.close()
    })

    await part('unknown', async () => {
      const s = await visit()
      await s.list(); await s.pane.locator('[data-new-page]').click()
      await s.title.fill('Lost reply'); await s.write(0, 'Sent once')
      s.engine.lose = 'reply'
      await s.save()
      check('a lost reply is never Saved', await s.told('Not confirmed as saved'))
      check('it offers another try', await s.press.innerText() === 'Try again')
      check('and says the text is safe and won’t be saved twice', await s.told('Your text is safe on this Mac. Trying again won’t make a second copy.'))
      await s.shoot('unconfirmed-1440')
      await s.write(0, 'Written after the lost reply')
      check('typing doesn’t hide that', await s.told('Not confirmed as saved'))
      await s.told('Your text is safe')
      await s.pane.locator('[data-back]').click(); await s.pane.locator('[data-page]').first().waitFor(); await s.pane.locator('[data-draft]').first().waitFor()
      const both = await s.rows()
      check('the list says the two rows may be one Page', both.length === 2 && both.some(x => x.includes('It may also be listed as a saved Page. Trying again won’t make a second copy.')), both)
      await s.shoot('unconfirmed-list-1440')
      await s.pane.locator('[data-draft]').click(); await s.told('Not confirmed as saved')
      await s.press.click()
      check('the retry settles the first save and keeps what followed', await s.told('Saved, except what you wrote since.'))
      const saves = s.engine.calls.filter(c => c[0] === 'save')
      check('with the same key and one Page', saves.length === 2 && saves[0][2] === saves[1][2] && saves[0][1] === saves[1][1] && s.engine.pages.size === 1)
      check('and offers no Save for that', await s.press.isHidden()); await s.save()
      check('then the rest saves', await s.told('Saved') && await s.page.waitForFunction(() => document.querySelector('section.pages [role=status]').textContent === 'Saved').then(() => true) && [...s.engine.pages.values()][0].length === 2)
      await s.close()
    })

    await part('unknown, then conflict', async () => {
      const s = await visit(), page = s.engine.write('Rota', 'Ana, then Ben')
      await s.list(); await s.pane.locator('[data-page]').click(); await s.told('Saved')
      await s.write(0, 'Dee, then Ben')
      s.engine.lose = 'request'
      await s.page.keyboard.press('Meta+s')
      check('a lost request is in doubt', await s.told('Not confirmed as saved'))
      s.engine.edit(page, 'Rota', 'Ana, then Cal')
      await s.page.keyboard.press('Meta+s'); await s.told('You saved another version of this Page'); await s.press.click()
      await s.page.waitForSelector('[data-page-versions]')
      const settled = async (s, when) => {
        const said = await s.pane.locator('[role=status]').innerText()
        check(when + ' the answered save is no longer in doubt', said === 'Draft on this Mac', said)
        check(when + ' both texts are there to choose from', await s.pane.locator('[data-mine]').isVisible() && await s.pane.locator('[data-use-saved]').isVisible() && (await s.pane.locator('article').allInnerTexts()).map(x => /Dee/.test(x) + '/' + /Cal/.test(x)).join() === 'true/false,false/true')
      }
      await settled(s, 'on screen,')
      await s.pane.locator('[data-back]').click(); await s.pane.locator('[data-draft]').first().waitFor()
      check('nor in the list', !/confirm|second copy/i.test((await s.rows()).join()), await s.rows())
      const next = await visit({ engine: s.engine, hostDir: s.hostDir })
      await next.list(); await next.pane.locator('[data-draft]').first().waitFor()
      check('nor in the list after a restart', !/confirm|second copy/i.test((await next.rows()).join()), await next.rows())
      await next.pane.locator('[data-draft]').click(); await next.told('You saved another version of this Page'); await next.press.click(); await next.page.waitForSelector('[data-page-versions]')
      await settled(next, 'after a restart,')
      await next.pane.locator('[data-mine]').click()
      check('and the choice still saves', await next.told('Saved. The other version is a draft') && s.engine.pages.get(page).at(-1).version.paragraphs[0].text === 'Dee, then Ben')
      await sound('a conflict after a lost request', next); await s.close(); await next.close()
    })

    for (const choice of ['mine', 'saved']) await part('conflict ' + choice, async () => {
      const engine = pagesEngine(), page = engine.write('Rota', 'Ana, then Ben', 'Low water at six')
      const one = await visit({ engine }), two = await visit({ engine })
      for (const s of [one, two]) { await s.list(); await s.pane.locator('[data-page]').click(); await s.told('Saved') }
      await one.write(0, 'Ana, then Cal'); await one.save(); await one.told('Saved')
      await two.write(0, 'Dee, then Ben ' + markup)
      await two.page.keyboard.press('End'); await two.page.keyboard.press('Enter'); await two.page.keyboard.type('- Post it'); await two.save(); await two.told('You saved another version of this Page'); await two.press.click()
      await two.page.waitForSelector('[data-page-versions]')
      const text = await two.pane.innerText()
      check(choice + ': a conflict shows both and never Saved', text.includes('Dee, then Ben ' + markup) && text.includes('Ana, then Cal') && await two.pane.locator('[role=status]').innerText() !== 'Saved')
      check(choice + ': each choice says what becomes of both texts', text.includes('Replaces the saved text. The saved version becomes a separate draft Page named “(other version)”.')
        && text.includes('Leaves the saved text as it is. Your draft becomes a separate draft Page named “(other version)”.'), text)
      const marks = await two.pane.locator('[data-differs]').allInnerTexts()
      check(choice + ': only what differs is marked, in words', marks.length === 2 && marks.every(x => /^different/i.test(x)) && !marks.some(x => x.includes('Low water')), marks)
      check(choice + ': the count is in words', (await two.pane.locator('[data-places] strong').innerText()) === '1 place differs', await two.pane.locator('[data-places]').innerText())
      for (const width of [1440, 390]) {
        await two.page.setViewportSize({ width, height: 844 })
        const at = await two.page.evaluate(() => [...document.querySelectorAll('[data-page-versions] :is([data-mine], [data-use-saved], article)')].map(x => { const r = x.getBoundingClientRect(); return [x.tagName, r.top, r.bottom] }))
        const heads = await two.page.evaluate(() => [...document.querySelectorAll('[data-choices] li, [data-page-versions] article')].map(x => Math.round(x.getBoundingClientRect().left)))
        check(`${choice}: at ${width} each choice heads its own text`, heads[0] === heads[2] && heads[1] === heads[3] && (width < 700) === (heads[0] === heads[1]), heads)
        check(`${choice}: at ${width} each says who wrote it`, (await two.pane.locator('[data-choices] small').allInnerTexts()).join('|') === 'Written by you|Also written by you', await two.pane.locator('[data-choices]').innerText())
        check(`${choice}: at ${width} both choices are above the texts and in view`, at.map(x => x[0]).join() === 'BUTTON,BUTTON,ARTICLE,ARTICLE' && at[1][2] <= at[2][1] && at[1][2] < 844, at)
      }
      await two.page.setViewportSize({ width: 1440, height: 800 })
      const looks = await two.pane.locator('[data-choices] button').evaluateAll(all => all.map(x => { const c = getComputedStyle(x); return [c.borderTopWidth, c.borderTopStyle, c.borderTopColor, c.color, c.fontSize].join() }))
      check(choice + ': both choices look like buttons, alike and in normal text', looks[0] === looks[1] && looks[0].startsWith('1px,solid,') && looks[0].endsWith(',' + await two.pane.evaluate(x => getComputedStyle(x).fontSize)), looks)
      check(choice + ': each has its explanation', (await two.pane.locator('[data-choices] button').evaluateAll(all => all.map(x => document.getElementById(x.getAttribute('aria-describedby')).textContent.slice(0, 8)))).join() === 'Replaces,Leaves t')
      check(choice + ': markup in a version is only text', await two.pane.locator('img').count() === 0)
      check(choice + ': focus lands on the choice', await two.page.evaluate(() => document.activeElement.textContent) === 'Choose a version')
      const before = JSON.stringify([...engine.pages])
      await two.page.keyboard.press('Meta+s'); await two.page.locator('[data-ship-pages]').focus(); await two.page.keyboard.press('Meta+s')
      await two.page.waitForTimeout(300)
      check(choice + ': ⌘S chooses neither version', JSON.stringify([...engine.pages]) === before && await two.pane.locator('[data-page-versions]').isVisible())
      await sound(choice + ' conflict', two)
      await two.pane.locator(choice === 'mine' ? '[data-mine]' : '[data-use-saved]').dispatchEvent('click', { detail: 2 }); await two.page.waitForTimeout(200)
      check(choice + ': the rest of a double click chooses neither version', JSON.stringify([...engine.pages]) === before && await two.pane.locator('[data-page-versions]').isVisible())
      await two.pane.locator(choice === 'mine' ? '[data-mine]' : '[data-use-saved]').click()
      check(choice + ': the other becomes a draft', await two.told(choice === 'mine' ? 'The other version is a draft' : 'Your version is a draft'))
      check(choice + ': the chosen text is shown', (await two.block.first().textContent()).startsWith(choice === 'mine' ? 'Dee' : 'Ana, then Cal'))
      check(choice + ': the Engine has the chosen text last', engine.pages.get(page).at(-1).version.paragraphs[0].text.startsWith(choice === 'mine' ? 'Dee' : 'Ana, then Cal'))
      await two.pane.locator('[data-back]').click(); await two.pane.locator('[data-draft]').first().waitFor()
      check(choice + ': both are in the list', (await two.rows()).length === 2, await two.rows())
      await two.pane.locator('[data-draft]').click()
      check(choice + ': the version not chosen is whole', (await two.block.first().textContent()).startsWith(choice === 'mine' ? 'Ana, then Cal' : 'Dee, then Ben ' + markup))
      await one.close(); await two.close()
    })

    for (const [width, theme] of [[1440, 'midnight'], [390, 'fieldnotes']]) await part('long conflict ' + width, async () => {
      const engine = pagesEngine(), all = Array.from({ length: 60 }, (_, i) => `Entry ${i + 1}: the tide table was checked against the harbor log and signed.`)
      const page = engine.write('Log', ...all), s = await visit({ engine, width, theme }), keys = s.page.keyboard
      await s.list(); await s.pane.locator('[data-page]').click(); await s.told('Saved')
      await s.title.fill('Log, winter'); await s.write(19, 'Mine at twenty'); await s.write(49, 'Mine at fifty')
      const theirs = [...all]; theirs[19] = 'Theirs at twenty'; theirs.splice(35, 0, 'Only theirs')
      engine.edit(page, 'Log', ...theirs)
      await keys.press('Meta+s'); await s.told('You saved another version of this Page'); await s.press.click(); await s.page.waitForSelector('[data-page-versions]')
      const bar = s.pane.locator('[data-places]'), next = bar.getByRole('button', { name: 'Next difference' })
      const seen = await bar.boundingBox(), first = await s.pane.locator('h1').boundingBox()
      check(width + ': it opens at the choices, however far down the text was', first.y > 0 && first.y < 300 && seen.y > first.y, [first, seen])
      check(width + ': the first screen says how many places differ, and how to reach them', (await bar.innerText()).startsWith('4 places differ') && seen.y + seen.height < 800, [seen, await bar.innerText()])
      await s.shoot(`conflict-long-${width}-${theme}`)
      const now = () => s.page.evaluate(() => { const [x, ...more] = document.querySelectorAll('[data-current]'), r = x.getBoundingClientRect(), b = document.querySelector('[data-places]').getBoundingClientRect()
        return { text: x.lastElementChild.textContent, said: document.querySelector('[data-place-said]').firstChild.textContent, whole: document.querySelector('[data-place-said]').textContent, clear: !more.length && r.top >= b.bottom && r.bottom <= innerHeight && b.top >= 0 && getComputedStyle(x).backgroundColor !== 'rgba(0, 0, 0, 0)', focus: document.activeElement.textContent, at: [r.top, r.bottom, b.top, b.bottom] } })
      await s.pane.locator('[data-use-saved]').focus(); await keys.press('Tab'); await keys.press('Tab')
      const stops = [['Log, winter', 'Place 1 of 4, your draft'], ['Log', 'Place 1 of 4, saved version'], ['Mine at twenty', 'Place 2 of 4, your draft'], ['Theirs at twenty', 'Place 2 of 4, saved version'],
        ['Only theirs', 'Place 3 of 4, saved version'], ['Mine at fifty', 'Place 4 of 4, your draft'], [all[49], 'Place 4 of 4, saved version'], ['Log, winter', 'Place 1 of 4, your draft']]
      // From the bar down to the texts, wherever they are scrolled to.
      const gap = () => bar.evaluate(x => [x.offsetHeight, document.querySelector('[data-page-versions] article').offsetTop]), room = await gap()
      for (const [i, [text, said]] of stops.entries()) {
        await keys.press(i % 2 ? 'Space' : 'Enter')
        const x = await now()
        check(`${width}: Next ${i + 1} shows ${said}`, x.text === text && x.said === said && x.whole === said + ': ' + text && x.clear && x.focus === 'Next', x)
        if (!i) check(width + ': the first press leaves the text where it was', String(await gap()) === String(room), [room, await gap()])
        if (i === 3) await s.shoot(`conflict-place-${width}-${theme}`)
      }
      await bar.getByRole('button', { name: 'Previous difference' }).click()
      check(width + ': Previous goes back, round the start', (await now()).said === 'Place 4 of 4, saved version', await now())
      await next.click(); check(width + ': and the pointer works as well', (await now()).said === 'Place 1 of 4, your draft')
      check(width + ': moving chooses nothing', engine.pages.get(page).length === 2)
      await sound(width + ' long conflict', s); await s.close()
    })

    for (const width of [1440, 390]) await part('pasted notes ' + width, async () => {
      const s = await visit({ width, theme: 'fieldnotes' })
      await s.list(); await s.pane.getByRole('button', { name: 'New Page' }).click(); await s.title.fill('Harbor notes')
      await s.block.first().click()
      await s.paste('## Before we sail\nLow water is at six.\n\n- Check the tide gauge\n- Fill the lamp\n\nWe agreed to sail on Friday.\n\n- [ ] Call Ana\n- [x] Pack the charts\nAna has the key.')
      const kinds = await s.pane.locator('[data-page-block]').evaluateAll(a => a.map((x, i) => x.dataset.blockKind + ' ' + (i + 1)).join())
      check(width + ' pasted notes keep their shape', kinds === 'Heading 1,Paragraph 2,Bullet 3,Bullet 4,Paragraph 5,To-do 6,To-do 7,Paragraph 8', kinds)
      await s.shoot('pasted-notes-' + width); await sound(width + ' pasted notes', s); await s.close()
    })

    for (const width of [1440, 390]) for (const theme of ['midnight', 'fieldnotes']) await part('short conflict ' + width, async () => {
      const engine = pagesEngine(), page = engine.write('Rota', 'Ana, then Ben', 'Low water at six'), s = await visit({ engine, width, theme }), size = height => s.page.setViewportSize({ width, height })
      const steps = s.pane.locator('[data-step]'), shown = async () => (await steps.evaluateAll(a => a.filter(x => x.getClientRects().length).length)), name = `${width} ${theme} short conflict: `
      await size(1000); await s.list(); await s.pane.locator('[data-page]').click(); await s.told('Saved')
      await s.write(0, 'Dee, then Ben'); engine.edit(page, 'Rota', 'Ana, then Cal', 'Low water at six')
      await s.page.keyboard.press('Meta+s'); await s.told('You saved another version of this Page'); await s.press.click(); await s.page.waitForSelector('[data-page-versions]'); await s.page.waitForTimeout(100)
      const bar = s.pane.locator('[data-places]')
      check(name + 'one difference in view has its count and no steps', (await bar.innerText()).trim() === '1 place differs' && await shown() === 0, await bar.innerText())
      check(name + 'only the two choices look like buttons', await s.pane.locator('[data-page-versions] button:visible').count() === 2)
      await s.shoot(`conflict-short-${width}-${theme}`); await sound(name, s)
      await size(420); await s.page.waitForTimeout(100)
      check(name + 'out of view, it has steps', await shown() === 2)
      const tall = () => bar.evaluate(x => x.offsetHeight), room = await tall()
      await steps.nth(1).click(); check(name + 'which move nothing by themselves', await tall() === room, [room, await tall()])
      await s.pane.evaluate(x => { x.closest('main').scrollTop = 0 }); await size(1000); await s.page.waitForTimeout(100)
      check(name + 'and stay, with focus, once shown', await shown() === 2 && await s.page.evaluate(() => document.activeElement.textContent) === 'Next')
      await s.close()
    })

    // Two versions, and back to the very place he was writing at.
    for (const [width, height] of [[1440, 800], [390, 844]]) await part('compared, and back ' + width, async () => {
      const lines = Array.from({ length: 60 }, (_, i) => `Entry ${i + 1} of the harbor log.`), n = name => `${width}: ${name}`
      const written = async (theirs = lines.with(2, 'Theirs').with(44, 'Entry 45, as they have it.')) => {
        const s = await visit({ width }), { page, engine } = s, at = engine.write('Log', ...lines)
        await s.list(); await s.pane.locator('[data-page]').click(); await s.told('Saved')
        await s.block.nth(44).scrollIntoViewIfNeeded(); await s.pick(44, 5); await page.keyboard.type('!'); engine.edit(at, 'Log', ...theirs)
        await page.keyboard.press('Meta+s'); await s.told('You saved another version of this Page')
        const scroll = () => page.evaluate(() => document.querySelector('main').scrollTop), was = await scroll()
        const inView = () => page.evaluate(() => { const r = getSelection().getRangeAt(0).getBoundingClientRect(), bar = document.querySelector('[data-pages-bar]').getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight && (bar.bottom <= r.top || bar.top >= r.bottom) })
        // Playwright's own click would scroll to the button first.
        const compare = await s.press.boundingBox(); await page.mouse.click(compare.x + 20, compare.y + 10); await page.waitForSelector('[data-page-versions]')
        return Object.assign(s, { at0: at, back: async (name, want) => { await s.block.first().waitFor(); const now = await scroll(); check(n(name), await s.at() === want && Math.abs(now - was) < 120 && await inView(), [await s.at(), want, was, now, await inView()]) } })
      }
      for (const how of ['the button', 'Escape']) {
        const s = await written(), { page } = s
        if (how === 'Escape') await page.keyboard.press('Escape'); else await s.pane.getByRole('button', { name: 'Keep writing' }).click()
        await s.back(`Keep writing, by ${how}, goes back to where he was`, 'Paragraph 45,6,6')
        await page.keyboard.type('?'); check(n('and he writes on there'), await s.block.nth(44).textContent() === 'Entry!? 45 of the harbor log.', await s.block.nth(44).textContent())
        check(n('with nothing chosen, and still told'), await s.told('You saved another version of this Page') && await s.press.innerText() === 'Compare versions' && s.engine.pages.get(s.at0).length === 2)
        await s.told('Your draft is safe'); await s.pane.locator('[data-back]').click(); await s.pane.locator('[data-draft]').first().waitFor(); await s.pane.locator('[data-draft]').click()
        check(n('opened again it is his text, not the choice'), await s.block.count() === 60 && await s.told('You saved another version of this Page'))
        await sound(n('back from two versions'), s); await s.close()
      }
      let s = await written(); await s.pane.locator('[data-mine]').click(); await s.told('The other version is a draft')
      await s.back('his draft saved, he is where he was', 'Paragraph 45,6,6'); await s.close()
      s = await written(); await s.pane.locator('[data-use-saved]').click(); await s.told('Your version is a draft')
      await s.back('the saved version taken, he is at the same block', 'Paragraph 45,6,6'); await s.close()
      s = await written(lines.slice(0, 44)); await s.pane.locator('[data-use-saved]').click(); await s.told('Your version is a draft')
      const last = await s.at(); check(n('and at the nearest when that block is gone'), last === `Paragraph 44,${lines[43].length},${lines[43].length}`, last); await s.close()
      void height
    })
    await part('trouble has its own colour', async () => {
      const s = await noted(), { page } = s, dot = () => page.evaluate(() => getComputedStyle(document.querySelector('.pages [role=status]'), '::before').color)
      const ink = name => page.evaluate(name => { const x = document.createElement('i'); x.style.color = `var(${name})`; document.querySelector('.pages').append(x); const c = getComputedStyle(x).color; x.remove(); return c }, name)
      s.engine.off = true; await s.click(1, 5); await page.keyboard.type('x'); await page.keyboard.press('Meta+s'); await s.told('Not saved.')
      check('“Not saved” has the warning colour', await dot() === await ink('--attention') && await dot() !== await ink('--primary'), await dot()); await s.close()
    })
    await part('Up to the title', async () => {
      for (const [title, name] of [['Harbor notes for the north wall', 'one line'], ['What the harbor office asked us for last winter, what we told them, and what is still open with the pilots this spring', 'two']]) {
        const s = await visit(), { page } = s, keys = page.keyboard; s.engine.write(title, 'Buoys are out along the north wall, all the way to the outer pier. '.repeat(4)); await s.list(); await s.pane.locator('[data-page]').click(); await s.told('Saved')
        const x = () => page.evaluate(() => getSelection().getRangeAt(0).getBoundingClientRect().left), line = await s.title.evaluate(x => parseFloat(getComputedStyle(x).fontSize))
        await s.block.first().click({ position: { x: 5, y: 8 } }); await keys.press('Home'); for (let i = 0; i < 12; i++) await keys.press('ArrowRight'); const from = await x(); await keys.press('ArrowUp'); const [where, at] = (await s.at()).split(',')
        const to = await s.title.evaluate((t, at) => { const m = document.createElement('div'), c = getComputedStyle(t); m.style.cssText = `position:absolute;white-space:pre-wrap;overflow-wrap:anywhere;width:${t.clientWidth}px;font:${c.font};letter-spacing:${c.letterSpacing}`; m.textContent = t.value; document.querySelector('.pages').append(m); m.style.left = '0'; const home = m.getBoundingClientRect().left, r = document.createRange(); r.setStart(m.firstChild, at); const b = r.getBoundingClientRect(), all = document.createRange(); all.selectNodeContents(m); const last = [...all.getClientRects()].at(-1); m.remove(); return [t.getBoundingClientRect().left + b.left - home, b.top === last.top] }, +at)
        check(`one Up from the middle of the first line goes to the title’s last line, same column (${name})`, where === 'Page title' && +at > 0 && to[1] && Math.abs(to[0] - from) < line, [where, at, from, to])
        await keys.press('ArrowDown'); await keys.press('ArrowDown'); await keys.press('ArrowUp'); check('Up from a lower line stays in the text', (await s.at()).startsWith('Paragraph 1,'), await s.at()); await s.close()
      }
    })

    await part('gone', async () => {
      const s = await visit(), { engine, page } = s, keys = page.keyboard, NEW = 'Save as a new Page'
      const GONE = 'Not saved. The Engine no longer has this Page. Your draft is safe on this Mac.'
      const saves = () => engine.calls.filter(c => c[0] === 'save').length
      const label = () => s.press.innerText()
      const lose = async (title, words) => {
        engine.write(title, 'One'); await s.list()
        if (await s.pane.locator('[data-back]').isVisible()) { await s.pane.locator('[data-back]').click(); await s.idle() }
        await s.pane.locator('[data-page]', { hasText: title }).click(); await s.told('Saved')
        engine.pages.clear(); await s.write(0, words)
      }
      await lose('Night orders', 'Two')
      engine.off = true; await s.save(); await s.told('isn’t answering')
      check('an Engine that is away offers only Save', await label() === 'Save')
      engine.off = false
      await s.press.dblclick(); await s.told(GONE)
      check('a Page that is gone offers a new one in place of Save', await label() === NEW && await s.pane.locator('[data-page-save]').count() === 1 && !engine.pages.size, await label())
      check('the button says why it is there', await s.press.evaluate(b => document.getElementById(b.getAttribute('aria-describedby'))?.textContent) === GONE)
      check('and keeps the focus', await s.press.evaluate(b => b === document.activeElement))
      check('and Discard draft stays', await s.pane.getByRole('button', { name: 'Discard draft' }).isVisible())
      await sound('a Page that is gone', s)
      const sent = saves()
      await keys.press('Meta+s'); await page.waitForTimeout(200)
      check('⌘S doesn’t choose it, and leaves the focus where it was', saves() === sent && await label() === NEW && await s.press.evaluate(b => b === document.activeElement))
      await s.write(0, 'Two, and more'); await page.waitForTimeout(1300)
      check('typing on keeps the offer', await label() === NEW && await s.told(GONE))
      await s.write(0, 'One'); await page.waitForTimeout(1300)
      check('the text last saved is still a draft', await label() === NEW && fs.readdirSync(path.join(s.hostDir, 'page-drafts-v1')).length === 1)
      await s.title.fill(''); await s.press.click()
      check('it needs a title too', await s.told('Add a title to save.') && await label() === NEW)
      await s.title.fill('Night orders'); await s.write(0, 'Two, and more')
      engine.lose = 'reply'
      await s.press.focus(); await keys.press('Enter')
      check('a lost answer is asked again, not made again', await s.told('Not confirmed as saved.') && await label() === 'Try again')
      await s.press.focus(); await keys.press('Space')
      check('then it is saved, as one new Page, and says so', await s.told('Saved as a new Page') && engine.pages.size === 1 && await s.press.isHidden())
      const { version } = [...engine.pages.values()][0].at(-1)
      check('with the same title and text', version.revision === 1 && [version.title, ...version.paragraphs.map(p => p.text)].join('|') === 'Night orders|Two, and more', version)
      check('and no draft is left', fs.readdirSync(path.join(s.hostDir, 'page-drafts-v1')).length === 0)
      check('the caret is back in the text', await page.evaluate(() => document.activeElement.matches('[data-page-text],[aria-label="Page title"]')))
      await s.write(0, 'Three'); await s.save()
      check('and it saves as any Page does', await s.told('Saved') && engine.pages.size === 1 && [...engine.pages.values()][0].length === 2)
      await lose('Day orders', 'Mine'); await s.save(); await s.told(GONE)
      await s.press.dblclick()
      check('a double press makes one', await s.told('Saved as a new Page') && engine.pages.size === 1, engine.pages.size)
      await lose('Old orders', 'Mine'); await s.save(); await s.told(GONE)
      await s.pane.getByRole('button', { name: 'Discard draft' }).click()
      check('Discard speaks of no saved version', await s.pane.locator('[data-ask]').innerText().then(x => x.startsWith('Discard this draft?')))
      await s.pane.getByRole('button', { name: 'Discard', exact: true }).click()
      check('and goes back to the list', await s.told('No Pages yet.'))
      const e = await s.errors(); check('a Page that is gone raises no error', !e[0].length && !e[1], e)
      await s.close()
    })

    // A draft reopened after a restart, whose Page may be gone or out of reach without this window knowing.
    const reopened = async (at = {}, words = 'My words') => {
      const engine = pagesEngine(), first = await visit({ engine, ...at }), page = engine.write('Night orders', 'Zero')
      engine.edit(page, 'Night orders', 'One'); await first.list(); await first.pane.locator('[data-page]').click(); await first.told('Saved')
      await first.write(0, words); await first.kept(); await first.close()
      const s = await visit({ engine, hostDir: unpermitted(first.hostDir), ...at }), { pane } = s
      await s.list(); await pane.locator('[data-draft]').click(); await s.kept()
      const drop = pane.getByRole('button', { name: 'Discard draft' }), out = pane.getByRole('button', { name: 'Discard', exact: true }), stay = pane.getByRole('button', { name: 'Keep draft' })
      const ask = async () => { await drop.click(); await s.page.waitForFunction(() => { const q = document.querySelector('#discard-question'); return !q || !q.textContent.startsWith('Looking') }); return pane.locator('#discard-question').innerText() }
      const drafts = () => fs.readdirSync(path.join(s.hostDir, 'page-drafts-v1')).map(f => JSON.parse(fs.readFileSync(path.join(s.hostDir, 'page-drafts-v1', f), 'utf8')).draft)
      const focus = () => s.page.evaluate(() => document.activeElement.textContent)
      return Object.assign(s, { at: page, drop, out, stay, ask, drafts, focus })
    }
    const enlarge = (s, scale) => s.page.evaluate(by => {
      const size = q => parseFloat(getComputedStyle(document.querySelector('section.pages ' + q)).fontSize) * by + 'px !important', sheet = new CSSStyleSheet()
      sheet.replaceSync(`section.pages.pages { font-size:${size('')} } section.pages.pages [role=status], section.pages.pages [data-ask] { font-size:${size('[role=status]')} } section.pages.pages button { font-size:${size('button')} }`)
      document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet]
    }, scale)
    const GONE = 'Not saved. The Engine no longer has this Page. Your draft is safe on this Mac.'
    const cases = {
      saved: [() => {}, 'Go back to the saved version?', 'Draft on this Mac'],
      gone: [e => e.pages.clear(), 'Discard this draft?', GONE],
      away: [e => { e.off = true }, 'The Engine isn’t answering, so this draft may be the only copy. Discard it anyway?', 'Draft on this Mac'],
      old: [e => { e.old = true }, 'This Engine can’t show saved Pages until it’s updated, so this draft may be the only copy. Discard it anyway?', 'Draft on this Mac'],
      refused: [e => { e.native.readPage = async () => ({ state: 'refused', code: 'refused' }) }, 'The Engine couldn’t show the saved version, so this draft may be the only copy. Discard it anyway?', 'Draft on this Mac'],
      earlier: [e => { for (const page of e.pages.keys()) e.putBack(page, 1) }, 'The Engine has an older version of this Page. Discard this draft and go back to it?', 'Draft on this Mac'],
    }
    for (const [width, theme] of [[1440, 'midnight'], [1440, 'fieldnotes'], [390, 'midnight'], [390, 'fieldnotes']])
      for (const [kind, [lose, question, notice]] of Object.entries(cases)) await part(`discard, ${kind} ${width} ${theme}`, async () => {
        const s = await reopened({ width, theme }), name = `${width} ${theme}, saved version ${kind}: `
        lose(s.engine)
        const asked = await s.ask()
        check(name + 'the question', asked === question, asked)
        check(name + 'the status beside it', await s.told(notice))
        check(name + 'focus is on Keep draft, and asking drops nothing', await s.focus() === 'Keep draft' && s.drafts().length === 1)
        await s.shoot(`ask-${kind}-${width}-${theme}`); await sound(name + 'the question', s)
        await s.stay.click()
        check(name + 'Keep draft keeps it', s.drafts()[0]?.parts[0].text === 'My words' && await s.block.first().textContent() === 'My words')
        await s.ask(); await s.out.click()
        await s.page.waitForFunction(() => !document.querySelector('#discard-question')); await s.idle()
        check(name + 'Discard then drops it', !s.drafts().length)
        if (kind === 'saved' || kind === 'earlier') check(name + 'and shows the text it offered', await s.block.first().textContent() === (kind === 'saved' ? 'One' : 'Zero') && await s.told('Saved'))
        else check(name + 'and goes to the list', await s.pane.locator('[data-page-list]').count() === 1)
        await s.shoot(`discarded-${kind}-${width}-${theme}`)
        const e = await s.errors(); check(name + 'no error', !e[0].length && !e[1], e)
        await s.close()
      })
    for (const [kind, said, next] of [['gone', GONE, cases.gone[1]], ['away', 'The Engine isn’t answering. Your draft is safe on this Mac.', cases.away[1]], ['old', 'This Engine needs an update before it can save or show Pages. Your draft is safe on this Mac.', cases.old[1]], ['earlier', 'The Engine now has an older version of this Page. Your draft is safe on this Mac.', cases.earlier[1]]]) await part('discard, then ' + kind, async () => {
      const s = await reopened()
      const asked = await s.ask(); cases[kind][0](s.engine); await s.out.click()
      check(`${kind} between the question and the press: the draft stays and the owner is told`, asked === cases.saved[1] && await s.told(said) && s.drafts()[0]?.parts[0].text === 'My words' && await s.block.first().textContent() === 'My words')
      check(`${kind}: the question is closed, with focus where it can be asked again`, await s.pane.locator('[data-ask]').count() === 0 && await s.focus() === 'Discard draft', await s.focus())
      await s.shoot('discard-then-' + kind)
      const again = await s.ask(); check(`${kind}: asked again, it promises nothing`, again === next, again)
      await s.close()
    })
    await part('discard, slow answer', async () => {
      const s = await reopened()
      let answer, reads = 0; s.engine.reading = () => { reads++; return new Promise(go => { answer = go }) }
      await s.drop.click()
      check('while it looks it promises nothing and offers only Keep draft', await s.pane.locator('#discard-question').innerText() === 'Looking for the saved version…' && await s.out.isHidden() && await s.focus() === 'Keep draft')
      await sound('looking for the saved version', s); await s.shoot('ask-looking')
      await s.stay.click(); answer(); await s.page.waitForTimeout(200)
      check('a late answer asks nothing', await s.pane.locator('[data-ask]').count() === 0 && await s.kept())
      await s.drop.click(); answer(); await s.out.waitFor(); await s.out.click(); await s.page.waitForTimeout(100)
      const before = reads
      await s.out.click({ force: true }).catch(() => {}); await s.block.first().click(); await s.page.keyboard.press('End'); await s.page.keyboard.type(' and more')
      check('one press discards once', reads === before, reads)
      answer(); s.engine.reading = undefined; await s.told('Saved')
      check('words typed meanwhile are kept, and saved', await s.block.first().textContent() === 'My words and more' && s.engine.pages.get(s.at).at(-1).version.paragraphs[0].text === 'My words and more', s.drafts())
      await s.close()
    })
    await part('typed back', async () => {
      const s = await visit(), { engine } = s, page = engine.write('Night orders', 'One')
      const files = () => fs.readdirSync(path.join(s.hostDir, 'page-drafts-v1'))
      const text = () => files().map(f => JSON.parse(fs.readFileSync(path.join(s.hostDir, 'page-drafts-v1', f), 'utf8')).draft.parts[0].text).join()
      await s.list(); await s.pane.locator('[data-page]').click(); await s.told('Saved')
      const back = async () => { await s.write(0, 'Two'); await s.kept(); await s.write(0, 'One'); await s.page.waitForTimeout(1500) }
      await back(); check('typed back to a saved text the Engine has, no draft is left', !files().length)
      engine.off = true; await back(); check('with the Engine away the draft stays', text() === 'One', text())
      engine.off = false
      let answer; engine.reading = () => new Promise(go => { answer = go }); await back()
      await s.write(0, 'One, then three'); await s.page.waitForTimeout(1300)
      check('a slow answer holds up no typing', text() === 'One, then three', text())
      engine.reading = undefined; answer(); await s.page.waitForTimeout(200)
      check('nor drops it', text() === 'One, then three' && await s.kept(), text())
      engine.pages.delete(page); await back()
      check('typed back to the text of a Page that is gone, it is a draft and says so', text() === 'One' && await s.told(GONE), text())
      await s.close()
    })
    for (const kind of ['gone', 'away', 'old']) await part('conflict, then ' + kind, async () => {
      const s = await reopened(), { engine } = s
      engine.edit(s.at, 'Night orders', 'Theirs'); await s.press.click(); await s.page.waitForSelector('[data-page-versions]')
      cases[kind][0](engine); await s.pane.locator('[data-use-saved]').click()
      if (kind === 'gone') {
        check('a saved version that is gone: the owner’s text is shown, and both are drafts', await s.told('no longer has this Page') && await s.block.first().textContent() === 'My words' && s.drafts().map(d => d.parts[0].text).sort().join() === 'My words,Theirs', s.drafts())
        check('and the notice says where the other is', await s.told('Both versions are drafts on this Mac.'))
        check('and it can be saved as a new Page', await s.press.innerText() === 'Save as a new Page')
      } else check(`a saved version that is ${kind}: nothing changes, and it says why`, await s.told(kind === 'away' ? 'The Engine isn’t answering. Nothing changed. Try again.' : 'This Engine needs an update before it can save or show Pages. Nothing changed.') && await s.pane.locator('[data-page-versions]').isVisible() && s.drafts().length === 1)
      await s.shoot('conflict-' + kind); await sound('conflict, then ' + kind, s)
      await s.close()
    })
    await part('conflict, then earlier', async () => {
      const s = await reopened(), { engine } = s
      engine.edit(s.at, 'Night orders', 'Theirs'); await s.press.click(); await s.page.waitForSelector('[data-page-versions]')
      cases.earlier[0](engine); await s.pane.locator('[data-use-saved]').click()
      check('a saved version that went back: it asks again, with the one shown before kept', await s.told('The Engine now has only an older version. The one shown before is a draft on this Mac.') && await s.pane.getByRole('button', { name: 'Use the older version' }).isVisible() && s.drafts().map(d => d.parts[0].text).sort().join() === 'My words,Theirs')
      await s.shoot('conflict-earlier'); await s.close()
    })
    const conflicted = async at => {
      const s = await reopened(at)
      s.engine.edit(s.at, 'Night orders', 'Theirs'); await s.press.click(); await s.page.waitForSelector('[data-page-versions]')
      return Object.assign(s, { status: s.pane.locator('[role=status]'), texts: () => s.drafts().map(d => d.parts[0].text).sort().join() })
    }
    const FROM = { older: 'The Engine now has an older version of this Page than the one you began from.', other: 'You saved another version of this Page after you began.', same: 'The Engine now has a different version of this Page than the one shown before.' }
    const TOLD = { older: 'The Engine now has only an older version. The one shown before is a draft on this Mac.', other: 'The Engine now has a different version. The one shown before is a draft on this Mac.' }
    // The draft began from 2 and was shown 3. The Engine goes back, and may be saved to again.
    const moves = { older: [1, [], TOLD.older, FROM.older], base: [2, [], TOLD.older, FROM.same], same: [2, ['Different'], TOLD.other, FROM.other], higher: [2, ['Different', 'Different again'], TOLD.other, FROM.other] }
    for (const [kind, [to, later, told, why]] of Object.entries(moves)) for (const choice of ['use-saved', 'mine']) {
      // A higher number is only looked up when the saved version is taken: a save over it conflicts by itself.
      await part(`replaced, ${kind} ${choice}`, async () => {
        const s = await conflicted(), at = `${kind}, ${choice}: `
        s.engine.putBack(s.at, to); for (const words of later) s.engine.edit(s.at, 'Night orders', words)
        const now = s.engine.pages.get(s.at).at(-1).version.paragraphs[0].text, count = s.engine.pages.get(s.at).length
        await s.pane.locator(`[data-${choice}]`).click()
        check(at + 'the owner is told, and asked about the version it has now', await s.told(told) && (await s.pane.locator('article').last().innerText()).includes(now) && (await s.pane.innerText()).includes(why), await s.pane.innerText())
        check(at + 'the one shown before is kept, and nothing is saved over', s.texts() === 'My words,Theirs' && s.engine.pages.get(s.at).length === count, s.texts())
        const look = await s.status.evaluate(x => { const c = getComputedStyle(x), bar = x.closest('[data-pages-bar]').getBoundingClientRect(), at = x.getBoundingClientRect(); return [c.textAlign, c.fontWeight, Math.round(at.left - bar.left), Math.round(at.width - bar.width)].join() })
        check(at + 'the message reads as the other long ones do', look === 'left,400,0,0', look)
        await sound(at + 'asked again', s)
        await s.pane.locator(`[data-${choice}]`).click()
        if (choice === 'mine') check(at + 'pressed again it saves', await s.told('Saved') && s.engine.pages.get(s.at).at(-1).version.paragraphs[0].text === 'My words' && s.texts() === [now, 'Theirs'].sort().join(), s.texts())
        else check(at + 'pressed again it is taken', await s.told('Your version is a draft') && await s.block.first().textContent() === now && s.texts() === 'My words,Theirs', s.texts())
        await s.close()
      })
    }
    await part('conflict, then gone, mine', async () => {
      const s = await conflicted(); s.engine.pages.clear(); await s.pane.locator('[data-mine]').click()
      check('“Save my draft” on a Page that is gone says both are drafts', await s.told('Not saved. The Engine no longer has this Page. Both versions are drafts on this Mac.') && s.texts() === 'My words,Theirs' && await s.press.innerText() === 'Save as a new Page', s.texts())
      await s.shoot('conflict-gone-mine'); await sound('conflict, then gone, mine', s); await s.close()
    })
    await part('discard, Escape', async () => {
      const s = await reopened(), esc = () => s.page.keyboard.press('Escape')
      // Anything behind the question that would hear Escape hears it on the document.
      await s.page.evaluate(() => { window.__esc = 0; document.addEventListener('keydown', e => { if (e.key === 'Escape') window.__esc++ }) })
      const closed = async () => await s.pane.locator('[data-ask]').count() === 0 && await s.focus() === 'Discard draft' && s.drafts().length === 1 && await s.page.evaluate(() => window.__esc) === 0
      let answer; s.engine.reading = () => new Promise(go => { answer = go })
      await s.drop.click(); await esc()
      check('Escape while it looks is Keep draft', await closed()); answer(); await s.page.waitForTimeout(150)
      check('and the late answer asks nothing', await closed())
      s.engine.reading = undefined; await s.ask(); await esc()
      check('Escape after the answer is Keep draft', await closed())
      await s.ask(); await s.out.focus(); await esc()
      check('and from Discard', await closed())
      await s.ask(); s.engine.reading = () => new Promise(go => { answer = go }); await s.out.click(); await esc()
      check('during “Going back…” it does nothing', await s.pane.locator('#discard-question').innerText() === 'Going back…' && await s.page.evaluate(() => window.__esc) === 0)
      const idle = await s.pane.locator('[data-ask] button').evaluateAll(bs => bs.map(b => { const c = getComputedStyle(b); return c.cursor + c.opacity + b.getAttribute('aria-disabled') }).join())
      check('and its buttons look and point as inactive', idle === 'default0.5true,default0.5true', idle)
      s.engine.reading = undefined; answer(); await s.told('Saved')
      check('then the draft is gone', !s.drafts().length)
      await s.block.first().click(); await esc()
      check('with no question open, Escape is nobody’s', await s.page.evaluate(() => window.__esc) === 1)
      await s.close()
    })
    for (const [width, scale] of [[320, 1], [360, 1], [390, 1], [320, 1.5], [390, 1.5], [1440, 1]]) await part(`discard, layout ${width} ${scale}`, async () => {
      let s = await reopened({ width }); const at = `${width}${scale > 1 ? ' with 150% text' : ''}: `
      if (scale > 1) await enlarge(s, scale)
      const save = await s.press.evaluate(x => x.getBoundingClientRect().right)
      for (const [kind, lose] of [['saved', () => {}], ['old', cases.old[0]]]) {
        lose(s.engine); await s.ask()
        const [keep, out] = [await s.stay.boundingBox(), await s.out.boundingBox()]
        check(`${at}${kind}: Keep draft and Discard are on one line, ending where Save does`, keep.y === out.y && Math.abs(out.x + out.width - save) < 1, [keep, out, save])
        await sound(`${at}${kind}: the question`, s); await s.stay.click()
      }
      await s.close(); s = await reopened({ width }); if (scale > 1) await enlarge(s, scale)
      const lines = () => s.pane.locator('[role=status]').evaluate(x => { const r = document.createRange(); r.selectNodeContents(x); return new Set([...r.getClientRects()].map(b => Math.round(b.top))).size })
      const top = () => s.title.evaluate(x => Math.round(x.getBoundingClientRect().top)), was = await top()
      await s.block.first().click(); await s.page.keyboard.type('x'); const typing = await top(); await s.kept()
      check(at + 'and the text holds still as it changes', typing === was && await top() === was, [was, typing])
      check(at + 'a draft on its way to being saved says nothing', await lines() === 0, await lines()); await s.save(); await s.told('Saved'); check(at + 'and a saved one says so on one line', await lines() === 1, await lines())
      await s.close()
    })
    await part('gone, then back', async () => {
      const s = await reopened(), { engine } = s, was = engine.pages.get(s.at)
      engine.pages.clear(); await s.press.click(); await s.told(GONE)
      await s.pane.locator('[data-back]').click(); await s.idle(); engine.pages.set(s.at, was)
      await s.pane.locator('[data-draft]').click()
      check('opened again once its Page is back, it saves to that Page, as he had asked', await s.told('Saved') && engine.pages.size === 1 && engine.pages.get(s.at).length === 3 && engine.pages.get(s.at).at(-1).version.paragraphs[0].text === 'My words')
      await s.close()
    })
    await part('gone, then back unseen', async () => {
      const s = await reopened(), { engine } = s, was = engine.pages.get(s.at)
      engine.pages.clear(); await s.press.click(); await s.told(GONE)
      await s.write(0, 'My words, and more')
      engine.pages.set(s.at, was); await s.host.page(null, s.at)
      await s.press.click()
      check('a new Page is refused, and an ordinary save offered', await s.told('Not saved. The Engine has this Page again, so you can save to it. Your draft is safe on this Mac.') && await s.press.innerText() === 'Save' && engine.pages.size === 1)
      check('with every word there', await s.block.first().textContent() === 'My words, and more' && s.drafts()[0].parts[0].text === 'My words, and more', s.drafts())
      await s.shoot('gone-then-back'); await sound('gone, then back', s)
      await s.press.click()
      check('and it saves to that Page', await s.told('Saved') && engine.pages.size === 1 && engine.pages.get(s.at).at(-1).version.paragraphs[0].text === 'My words, and more' && !s.drafts().length)
      await s.close()
    })
    await part('typed back, then on another Page', async () => {
      const s = await visit(), { engine } = s, page = engine.write('Night orders', 'One')
      await s.list(); await s.pane.locator('[data-page]').click(); await s.told('Saved')
      await s.write(0, 'Two'); await s.kept()
      let answer; engine.reading = () => new Promise(go => { answer = go }); await s.write(0, 'One'); await s.page.waitForTimeout(1300); engine.reading = undefined
      const late = answer
      engine.pages.delete(page); await s.write(0, 'Three'); await s.save(); await s.told(GONE)
      await s.press.click(); await s.told('Saved as a new Page'); late(); await s.page.waitForTimeout(400)
      const said = await s.pane.locator('[role=status]').innerText()
      check('an answer about the Page it left says nothing of the new one', engine.pages.size === 1 && !said.includes('no longer has') && await s.press.isHidden(), said)
      await s.close()
    })
    // What this changed, at each width and text size, in both themes.
    for (const theme of ['midnight', 'fieldnotes']) for (const [width, scale] of [[1440, 1], [390, 1], [390, 1.5], [320, 1.5]]) await part('one text, looks', async () => {
      const s = await noted({ width, theme }), { page } = s, keys = page.keyboard, name = `${width} ${theme}${scale > 1 ? ' with 150% text' : ''}: `
      if (scale > 1) await enlarge(s, scale)
      await s.click(3, 8); await keys.press('Enter'); await keys.type('Flags for the outer pier, two of each and a spare set in the locker'); await keys.press('Enter'); await keys.press('Enter'); await keys.press('Enter')
      const drawn = await page.evaluate(() => { const text = document.querySelector('[data-page-text]'), c = getComputedStyle(text), row = [...document.querySelectorAll('[data-page-block]')].map(x => { const w = x.querySelector('[data-words]').getBoundingClientRect(), b = x.querySelector('input')?.getBoundingClientRect(); return [w.right, b ? b.right - w.left : 0, w.height] })
        return { caret: c.caretColor, behind: getComputedStyle(document.body).backgroundColor, out: row.some(r => r[0] > innerWidth), under: row.some(r => r[1] > 0), flat: row.some(r => r[2] < 16), hint: getComputedStyle(document.activeElement.querySelector('[data-empty]'), '::before').content } })
      check(name + 'the text wraps, no box covers words, and an empty line has height', !drawn.out && !drawn.under && !drawn.flat && drawn.caret !== drawn.behind, drawn)
      await sound(name + 'writing', s); await s.shoot(`writing-${width}-${scale}-${theme}`); await s.close()
    })

    if (shots) for (const theme of ['midnight', 'fieldnotes']) for (const [width, scale] of [[320, 1], [390, 1], [390, 1.5], [1440, 1]]) await part('render, asked', async () => {
      const name = kind => `close-${kind}-${width}${scale > 1 ? '-150' : ''}-${theme}`, at = { width, theme }
      const big = async s => { if (scale > 1) await enlarge(s, scale); return s }
      for (const kind of Object.keys(cases)) {
        const s = await big(await reopened(at))
        if (kind === 'saved') await s.shoot(name('draft'))
        cases[kind][0](s.engine); await s.ask(); await s.shoot(name('ask-' + kind))
        if (kind === 'saved') {
          let answer; await s.stay.click(); s.engine.reading = () => new Promise(go => { answer = go })
          await s.drop.click(); await s.shoot(name('looking')); answer(); await s.out.waitFor()
          await s.out.click(); await s.page.waitForTimeout(100); await s.shoot(name('going')); s.engine.reading = undefined; answer()
        }
        await s.close()
      }
      for (const kind of ['older', 'base', 'same', 'gone']) {
        const s = await big(await conflicted(at))
        if (kind === 'gone') s.engine.pages.clear(); else { s.engine.putBack(s.at, moves[kind][0]); for (const words of moves[kind][1]) s.engine.edit(s.at, 'Night orders', words) }
        await s.pane.locator('[data-mine]').click(); await s.told(kind === 'gone' ? 'Both versions' : moves[kind][2]); await s.shoot(name('again-' + kind)); await sound(name('again-' + kind), s); await s.close()
      }
      const s = await big(await reopened(at)), was = s.engine.pages.get(s.at)
      s.engine.pages.clear(); await s.press.click(); await s.told(GONE); s.engine.pages.set(s.at, was); await s.host.page(null, s.at)
      await s.press.click(); await s.told('has this Page again'); await s.shoot(name('back')); await s.close()
    })
    for (const [width, theme] of [[1440, 'midnight'], [1440, 'fieldnotes'], [390, 'midnight'], [390, 'fieldnotes']]) for (const mine of [true, false]) await part(`earlier ${width} ${theme}`, async () => {
      const s = await reopened({ width, theme }), { engine, pane } = s, at = `${width} ${theme}: `
      cases.earlier[0](engine); await s.press.click(); await s.page.waitForSelector('[data-page-versions]')
      const said = await pane.innerText()
      check(at + 'an earlier version is not a Page gone: the owner is told and chooses', said.includes('The Engine now has an older version of this Page than the one you began from.') && said.includes('Older version') && !said.includes('no longer has') && !said.includes('Save as a new Page') && !/saved (text|version)/i.test(said), said)
      check(at + 'and nothing is overwritten yet', engine.pages.get(s.at).length === 1 && s.drafts()[0]?.parts[0].text === 'My words')
      await s.shoot(`earlier-${width}-${theme}`); await sound(at + 'an earlier version', s)
      if (mine) {
        await pane.getByRole('button', { name: 'Save my draft' }).click(); await s.told('Saved. The other version is a draft on this Mac.')
        check(at + 'my draft is saved over it, on the same Page', engine.pages.size === 1 && engine.pages.get(s.at).at(-1).version.paragraphs[0].text === 'My words' && s.drafts().map(d => d.parts[0].text).join() === 'Zero')
      } else {
        await pane.getByRole('button', { name: 'Use the older version' }).click(); await s.told('Your version is a draft on this Mac.')
        check(at + 'or it stays, with my draft kept', engine.pages.size === 1 && engine.pages.get(s.at).length === 1 && await s.block.first().textContent() === 'Zero' && s.drafts().map(d => d.parts[0].text).join() === 'My words')
      }
      await s.close()
    })
    await part('earlier, not sure', async () => {
      const s = await reopened(); cases.earlier[0](s.engine); s.engine.native.readPage = async () => ({ state: 'unavailable' })
      await s.press.click()
      check('with no answer it does not say the Page is gone', await s.told('Not saved. The Engine isn’t answering. Your draft is safe on this Mac.') && await s.press.innerText() === 'Save')
      await s.close()
    })
    for (const width of [1440, 390]) await part('gone, from far down ' + width, async () => {
      const s = await visit({ width }), { engine, page } = s, keys = page.keyboard, last = s.block.last()
      engine.write('Log', ...Array.from({ length: 60 }, (_, i) => 'Entry ' + i))
      await s.list(); await s.pane.locator('[data-page]').click(); await s.told('Saved')
      const seen = () => page.evaluate(() => { const r = document.querySelector('section.pages [role=status]').getBoundingClientRect(); return [document.activeElement.matches('[data-page-text]'), r.top >= 0 && r.bottom <= innerHeight] })
      const saves = () => engine.calls.filter(c => c[0] === 'save').length
      await last.click(); await keys.press('End'); await keys.type(' more'); engine.pages.clear()
      const shows = async name => { await page.waitForTimeout(300); const now = await seen(); check(`${width} ${name}: the notice is in view, and the caret stays in the text`, now.join() === 'true,true', now) }
      await keys.press('Meta+s'); await s.told('no longer has this Page'); await shows('⌘S refused the first time'); await s.shoot('reveal-' + width)
      const sent = saves()
      await last.click(); await keys.press('End'); await keys.type('!'); await keys.press('Meta+s'); await shows('⌘S again')
      await keys.press('Meta+s'); await shows('and again')
      check(width + ' and ⌘S never made one', saves() === sent && !engine.pages.size)
      await s.close()
    })
    await part('gone, while typing', async () => {
      const s = await reopened(), keys = s.page.keyboard
      let answer; s.engine.during = () => new Promise(go => { answer = go }); s.engine.pages.clear()
      await s.block.first().click(); await keys.press('End'); await keys.press('Meta+s'); await keys.type(' more'); answer(); s.engine.during = undefined
      await s.told('no longer has this Page'); await keys.type(' words')
      check('words typed as the refusal lands stay in the text', await s.block.first().textContent() === 'My words more words' && !s.engine.pages.size, await s.block.first().textContent())
      await s.close()
    })
    await part('gone, steady', async () => {
      const s = await reopened({ width: 390 }); s.engine.pages.clear()
      await s.press.click(); await s.told(GONE)
      await s.page.evaluate(() => { const t = document.querySelector('section.pages [aria-label="Page title"]'), ys = window.__ys = new Set(), on = () => { ys.add(Math.round(t.getBoundingClientRect().top + t.closest('main').scrollTop)); requestAnimationFrame(on) }; on() })
      await s.block.first().click(); await s.page.keyboard.type('Slowly, a word at a time', { delay: 60 }); await s.page.waitForTimeout(1300); await s.told(GONE)
      await s.page.keyboard.type(' and on', { delay: 60 }); await s.page.waitForTimeout(1300)
      const ys = await s.page.evaluate(() => [...window.__ys]); check('the text holds still while typing under the notice at 390', ys.length === 1, ys)
      await s.close()
    })
    for (const [width, scale] of [[320, 1], [390, 1.5], [390, 1], [1440, 1]]) await part(`gone, apart ${width}`, async () => {
      const s = await reopened({ width }), at = `${width}${scale > 1 ? ' with 150% text' : ''}: `
      if (scale > 1) await enlarge(s, scale)
      s.engine.pages.clear()
      const was = await s.press.boundingBox(); await s.press.click(); await s.told(GONE)
      const over = await s.page.evaluate(([x, y, w, h]) => [[.05, .1], [.95, .1], [.5, .5], [.05, .9], [.95, .9]].map(([a, b]) => document.elementFromPoint(x + w * a, y + h * b)?.closest('button')?.textContent ?? ''), [was.x, was.y, was.width, was.height])
      check(at + 'where Save was there is only the new button', over.every(x => x !== 'Discard draft') && over[2] === 'Save as a new Page', over)
      await s.shoot(`apart-${width}-${scale}`); await sound(at + 'the notice', s)
      await s.press.click()
      check(at + 'two presses apart make one, and say it is new', await s.told('Saved as a new Page') && s.engine.pages.size === 1)
      await s.close()
    })
    await part('too old, focus', async () => {
      const s = await reopened(); s.engine.old = true
      await s.press.focus(); await s.page.keyboard.press('Enter'); await s.told('needs an update')
      check('when Save goes, the focus goes back to the text', await s.press.isHidden() && await s.page.evaluate(() => document.activeElement.matches('section.pages [data-page-text]')), await s.page.evaluate(() => document.activeElement.tagName))
      await s.close()
    })

    await part('trouble', async () => {
      const s = await visit()
      s.engine.write('Saved earlier', 'Text')
      s.engine.off = true
      await s.list()
      check('an Engine that isn’t there is named', await s.told('The Engine isn’t answering.'))
      check('and offers another read', await s.pane.locator('[data-again]').isVisible())
      await s.shoot('unreachable-1440')
      await s.pane.locator('[data-new-page]').click(); await s.title.fill('While away'); await s.save()
      check('a save it never got says why', await s.told('Not saved. The Engine isn’t answering. Your draft is safe on this Mac.') && !(await s.pane.locator('[role=status]').innerText()).startsWith('Saved'))
      await s.pane.locator('[data-back]').click(); await s.pane.locator('[data-draft]').first().waitFor()
      s.engine.off = false
      await s.pane.locator('[data-again]').click(); await s.pane.locator('[data-page]').first().waitFor()
      check('nothing is sent when it returns', s.engine.pages.size === 1, await s.rows())
      s.engine.old = true
      await s.list()
      check('an Engine without Pages is named', await s.told('This Engine needs an update before it can save or show Pages. Drafts on this Mac are safe.'))
      check('and no button that can’t help', await s.pane.locator('[data-again]').isHidden())
      await s.shoot('old-engine-1440')
      await s.pane.locator('[data-new-page]').click(); await s.title.fill('Too early'); await s.save()
      check('nor on a Page it can’t save, whose draft is safe', await s.told('This Engine needs an update before it can save Pages. Your draft is safe on this Mac.') && await s.press.isHidden())
      await s.shoot('old-engine-page-1440')
      await s.pane.locator('[data-back]').click(); await s.idle()
      s.engine.old = false
      await s.pane.locator('[data-new-page]').click(); await s.title.fill('Long'); await s.block.first().click(); await s.page.keyboard.insertText('x'.repeat(70000)); await s.save()
      check('a refusal gives its reason', await s.told('Not saved. This Page is too long. Shorten it or split it in two. Your draft is safe on this Mac.'))
      await s.shoot('not-saved-1440'); await sound('a failed save', s)
      await s.title.fill(''); await s.save()
      check('a missing title is not a failed save', await s.told('Add a title to save.') && await s.pane.locator('[role=status]').innerText() === 'Add a title to save.')
      await s.close()
    })

    await part('search', async () => {
      const engine = pagesEngine()
      engine.write('Tide tables', 'High water at nine', markup); engine.write('Rope locker', 'Forty fathoms')
      const s = await visit({ engine }), el = s.page.locator('dialog:has(#palette-field)'), field = el.locator('input'), told = el.locator('[data-told]')
      const titles = () => el.locator('[role=option] strong').allInnerTexts(), find = async text => { await s.rail('[data-ship-find]'); await field.fill(text); await s.page.waitForTimeout(150) }
      const says = text => s.page.waitForFunction(t => document.querySelector('dialog:has(#palette-field) [data-told]').textContent.includes(t), text)
      await s.list(); await s.pane.locator('[data-new-page]').click(); await s.title.fill('Draft about tides'); await s.kept()
      await find('tide')
      check('a saved Page and a draft are both found', (await titles()).sort().join() === 'Draft about tides,Tide tables', await titles())
      await field.fill('fathoms')
      check('a Page is found by the words inside it', (await titles()).join() === 'Rope locker' && await el.locator('mark').innerText() === 'fathoms', await titles())
      await field.fill('barnacle')
      check('no match says only that', await told.innerText() === 'Nothing matches “barnacle”.', await told.innerText())
      await field.fill('img onerror')
      check('markup in a Page is only text there', (await titles()).join() === 'Tide tables' && await el.locator('img').count() === 0 && (await s.errors())[1] === null)
      await s.shoot('search-1440')
      await el.locator('[role=option]').click(); await s.told('Saved')
      check('a result opens its Page', await s.title.inputValue() === 'Tide tables' && await s.block.nth(1).textContent() === markup)
      await s.pane.locator('[data-back]').click()
      check('Back returns to the same words and result', await el.isVisible() && await field.inputValue() === 'img onerror' && await s.page.evaluate(() => document.activeElement.id) === 'palette-field')
      engine.unreadable.add(engine.write('Out of reach', 'x'))
      await s.page.keyboard.press('Escape'); await find('tide'); await says('One Page couldn’t be read')
      check('a Page it couldn’t read is said', true)
      engine.off = true
      await s.page.keyboard.press('Escape'); await find('tide'); await says('Pages couldn’t be read')
      await field.fill('barnacle')
      check('and so is no Engine', /Nothing matches.*couldn’t be read/.test(await told.innerText()), await told.innerText())
      engine.off = false; engine.old = true
      await s.page.keyboard.press('Escape'); await find('tide'); await says('This Engine needs an update before it can save or show Pages, so they aren’t in these results.')
      check('an older Engine gets the words Pages uses', true)
      await s.close()
    })

    // The caret is never beside a to-do's box, where the browser would put words the Page does not have.
    await part('beside a box', async () => {
      for (const composed of [false, true]) for (const [name, block, key, want, put] of [['Right from the line above', 0, 'End ArrowRight', 'Paragraph:Shopping list|To-do:and Milk|To-do:Eggs|To-do:', 'and '], ['Left from its start', 1, 'Home ArrowLeft', 'Paragraph:Shopping list and|To-do:Milk|To-do:Eggs|To-do:', ' and'],
        ['Left into one from another', 2, 'Home ArrowLeft', 'Paragraph:Shopping list|To-do:Milk and|To-do:Eggs|To-do:', ' and'], ['two clicks on an empty one', 3, '', 'Paragraph:Shopping list|To-do:Milk|To-do:Eggs|To-do:and', 'and']]) {
        const s = await visit(), { page } = s, keys = page.keyboard, cdp = await page.context().newCDPSession(page), n = `${name}, ${composed ? 'composed' : 'typed'}: `
        s.engine.write('Log', 'Shopping list', '- [ ] Milk', '- [ ] Eggs', '- [ ] '); await s.list(); await s.pane.locator('[data-page]').click(); await s.told('Saved')
        if (key) { await s.block.nth(block).click(); for (const k of key.split(' ')) await keys.press(k) } else await s.block.nth(block).dblclick({ position: { x: 30, y: 8 } })
        if (composed) { await cdp.send('Input.imeSetComposition', { text: 'か', selectionStart: 1, selectionEnd: 1 }); await cdp.send('Input.insertText', { text: put }) } else await keys.type(put)
        check(n + 'the words are in the Page', await s.kinds() === want, await s.kinds())
        check(n + 'it does not say Saved', await s.kept())
        await keys.press('Meta+s'); await s.told('Saved')
        const stored = s.engine.pages.values().next().value.at(-1).version.paragraphs.map(p => reads(p.text)).join('|'); check(n + 'and they are saved', stored === want, stored)
        await s.close()
      }
    })
    await part('never apart from the screen', async () => {
      const s = await noted(), { page } = s
      await s.click(1, 5)
      // Made by hand, as nothing the owner does should come to this.
      await page.evaluate(() => { const lines = document.querySelectorAll('[data-page-block]'); lines[4].append('and trim them'); lines[2].remove(); lines[1].before(lines[7]); document.querySelector('[data-page-text]').append('Loose words') })
      const want = [SHOWN[0], SHOWN[7], ...SHOWN.slice(0, 7).with(4, 'To-do:Count the lampsand trim them').toSpliced(2, 1).slice(1), 'Paragraph:Loose words'].join('|')
      const order = (await s.kinds()).split('|'); check('a block moved on screen stays where it shows', order.indexOf(SHOWN[7]) === order.indexOf(SHOWN[1]) - 1, order)
      check('text the Page was not given is kept as it shows', await s.kinds() === want, await s.kinds())
      check('and is never called Saved', await s.kept())
      await page.keyboard.press('Meta+s'); await s.told('Saved'); check('and saves', s.stored().map(p => reads(p.text)).join('|') === want, s.stored())
      await page.keyboard.press('Meta+z'); check('one undo takes it back', await s.kinds() === SHOWN.join('|'), await s.kinds()); await s.close()
    })
    await part('composing, then a command', async () => {
      for (const key of ['Meta+x', 'Backspace', 'Enter', 'q']) {
        const s = await noted(), { page } = s, cdp = await page.context().newCDPSession(page)
        await s.click(4, 5); for (const text of ['か', 'かん']) await cdp.send('Input.imeSetComposition', { text, selectionStart: text.length, selectionEnd: text.length })
        await page.evaluate(() => getSelection().selectAllChildren(document.querySelector('[data-page-text]'))); await page.keyboard.press(key); await page.waitForTimeout(100)
        await s.title.click(); const seen = await s.kinds(); await page.keyboard.press('Meta+s'); await s.idle(); await page.waitForTimeout(100)
        check(`Select All and ${key} part way through composing: what shows is what is saved`, s.stored().map(p => reads(p.text)).join('|') === seen, [seen, s.stored()])
        await s.close()
      }
    })
    await part('Select All ends on a to-do', async () => {
      const s = await visit(); s.engine.write('Log', 'Stores', '- [ ] Milk'); await s.list(); await s.pane.locator('[data-page]').click(); await s.told('Saved')
      await s.block.last().click(); await s.page.keyboard.press('Meta+a'); await s.page.waitForTimeout(50); check('Select All takes a last to-do too', await s.at() === 'Paragraph 1,0>To-do 2,4', await s.at()); await s.close()
    })
    await part('half a character', async () => {
      const s = await noted(); await s.click(7, 17)
      await s.page.evaluate(() => { const clipboardData = new DataTransfer(); clipboardData.setData('text/plain', ' x'); clipboardData.setData('application/x-marlotte-blocks', '[{"text":"\\ud800"}]'); document.querySelector('[data-page-text]').dispatchEvent(new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true })) })
      check('blocks with half a character are refused for their plain text', (await s.kinds()).endsWith('Tide tables next. x'), await s.kinds()); check('and the draft is kept', await s.kept()); await s.close()
    })
    await part('an empty block above', async () => {
      for (const [key, block] of [['Backspace', 1], ['Delete', 0]]) {
        const s = await visit(); s.engine.write('Log', '', 'Words here'); const ids = () => s.engine.pages.values().next().value.at(-1).version.paragraphs.map(p => p.id), was = ids()
        await s.list(); await s.pane.locator('[data-page]').click(); await s.told('Saved'); await s.block.nth(block).click(); await s.page.keyboard.press('Home'); await s.page.keyboard.press(key); await s.page.keyboard.press('Meta+s'); await s.told('Saved')
        check(`${key} over an empty block keeps the words’ own paragraph`, ids().join() === was[1], [was, ids()]); await s.close()
      }
    })

    await part('whole blocks', async () => {
      const s = await noted(), { page, is } = s, { mouse, keyboard: keys } = page, bar = s.pane.locator('[data-format-bar]')
      const held = () => s.block.evaluateAll(a => a.flatMap((x, i) => x.parentElement.dataset.held ? [i] : []).join()), has = async (name, want) => check(name, await held() === want, await held())
      const said = () => s.pane.locator('[data-block-tools] > [aria-live]').textContent()
      const calls = s.engine.calls.length
      await s.click(2, 2); await keys.press('Escape'); await has('Escape selects the block he is in', '2'); check('a screen reader hears which', await said() === 'Rope, block selected', await said())
      check('nothing asks for First mate where they can’t be asked', await bar.innerText().then(x => x.replace(/\s+/g, ' ')) === 'Turn into Duplicate Delete', await bar.innerText())
      await keys.type('!'); await is('writing goes on where it was', SHOWN.with(2, 'Bullet:Ro!pe'), 'Bullet 3,3,3'); await has('and lets the block go', ''); await s.undo()
      await keys.press('Escape'); await keys.press('ArrowDown'); await has('Down goes to the next', '3'); await keys.press('Shift+ArrowDown'); await keys.press('Shift+ArrowDown'); await has('and with Shift takes more', '3,4,5'); check('it hears how many', await said() === '3 blocks selected', await said())
      await keys.press('Shift+ArrowUp'); await has('or fewer', '3,4'); await keys.press('ArrowUp'); await has('Up goes on from the top of them', '2')
      for (let i = 0; i < 9; i++) await keys.press('ArrowUp'); await has('and stops at the first', '0'); check('with the keyboard still in the text', (await s.at()).startsWith('Heading 1,'), await s.at())
      await keys.press('Enter'); await has('Return goes back to writing', ''); check('at its end', await s.at() === 'Heading 1,14,14', await s.at())
      check('selecting is no edit, and nothing to undo', s.engine.calls.length === calls && await s.kinds() === SHOWN.join('|'), await s.kinds())
      await s.click(2, 1); await keys.down('Shift'); await s.click(4, 3); await keys.up('Shift'); await has('Shift+click in another block takes both and what is between', '2,3,4')
      await keys.press('Shift+Meta+ArrowDown'); await is('the keys that move a block move them all', [...SHOWN.slice(0, 2), SHOWN[5], ...SHOWN.slice(2, 5), ...SHOWN.slice(6)]); await has('and they stay selected', '3,4,5'); await s.undo(); await is('in one step', SHOWN); await has('which lets them go', '')
      await s.click(2, 1); await keys.down('Shift'); await s.click(3, 1); await keys.up('Shift'); await keys.press('Tab'); check('Tab goes to what can be done with them', await page.evaluate(() => document.activeElement.textContent) === 'Turn into'); await has('which are still selected', '2,3')
      // On a busy Mac the key can come before the bar does: here, as the button goes up.
      await keys.press('Escape'); await keys.press('Escape'); await page.evaluate(() => { const early = e => { if (!e.shiftKey) return; window.removeEventListener('mouseup', early); document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true })) }; window.addEventListener('mouseup', early) })
      await s.click(2, 1); await keys.down('Shift'); await s.click(3, 1); await keys.up('Shift'); await page.waitForTimeout(100); check('however soon it is pressed', await page.evaluate(() => document.activeElement.textContent) === 'Turn into', await page.evaluate(() => document.activeElement.textContent.slice(0, 40)))
      await keys.press('Escape'); await has('and Escape comes back to them', '2,3'); check('in the text', (await s.at()).startsWith('Bullet 4,'), await s.at())
      await keys.press('Meta+x'); await is('Cut takes whole blocks', SHOWN.toSpliced(2, 2)); await keys.press('Enter'); await keys.press('Meta+v'); check('and Paste brings them back with their kind', (await s.kinds()).includes('Bullet:Rope|Bullet:Lamp oil'), await s.kinds())
      while ((await s.kinds()) !== SHOWN.join('|')) await s.undo()
      await s.click(6, 1); await keys.press('Escape'); await keys.press('Backspace'); await is('Backspace deletes it', SHOWN.toSpliced(6, 1)); await keys.press('Meta+s'); await s.told('Saved'); check('and that is saved', s.stored().length === 7, s.stored().length); await s.undo(); await is('and undo brings it back', SHOWN)
      // Its handle takes all that are selected, and a drag from it is a move, never a new selection.
      await s.click(2, 1); await keys.down('Shift'); await s.click(3, 1); await keys.up('Shift')
      const rope = await s.block.nth(2).boundingBox(); await mouse.move(rope.x + 10, rope.y + 8); const grip = await s.pane.locator('[data-block-grip]').boundingBox(), first = await s.block.nth(0).boundingBox()
      await mouse.move(grip.x + 8, grip.y + 12); await mouse.down(); await mouse.move(first.x, first.y - 4, { steps: 8 }); await mouse.up(); await is('a drag by the handle moves them together', [...SHOWN.slice(2, 4), ...SHOWN.slice(0, 2), ...SHOWN.slice(4)]); await has('still selected', '0,1'); await s.undo(); await is('in one step of undo', SHOWN)
      await s.click(2, 1); await keys.down('Shift'); await s.click(4, 1); await keys.up('Shift'); await bar.getByRole('button', { name: 'Turn into' }).click(); await page.getByRole('menuitemradio', { name: 'Quote' }).click()
      await is('Turn into turns them all', SHOWN.with(2, 'Quote:Rope').with(3, 'Quote:Lamp oil').with(4, 'Quote:Count the lamps')); await has('and they stay selected', '2,3,4'); await s.undo()
      // Its handle selects it, and Escape leaves it so.
      await s.click(6, 1); await s.block.nth(2).hover(); await s.pane.locator('[data-block-grip]').click(); await page.getByRole('menu', { name: 'Block' }).waitFor(); await keys.press('Escape'); await has('a press on its handle selects a block', '2'); await s.block.nth(3).hover(); await s.pane.locator('[data-block-grip]').click(); await page.getByRole('menu', { name: 'Block' }).waitFor(); await keys.press('Escape'); await has('and another’s lets that go', '3'); await keys.press('ArrowUp'); check('with its bar', await bar.waitFor({ timeout: 2000 }).then(() => true, () => false))
      await keys.press('Shift+ArrowDown'); await has('and Shift goes on from it', '2,3'); await keys.press('Escape'); await has('until Escape', '')
      await s.click(2, 1); await keys.press('Escape'); await s.title.click(); await has('a press elsewhere lets go', ''); await sound('whole blocks', s); await s.close()
    })

    for (const width of [1440, 390]) await part('discuss ' + width, async () => {
      const s = await noted({ width, mate: true }), { page } = s, keys = page.keyboard, n = name => `${width}: ${name}`, bar = s.pane.locator('[data-format-bar]')
      const sent = () => page.evaluate(() => window.__press.own.filter(r => r.action === 'send').map(r => r.about)), talk = page.locator('[data-beside]'), tag = talk.locator('[data-own-about]'), field = talk.locator('textarea')
      const quoted = () => tag.innerText().then(x => x.replace(/\s+/g, ' ').trim()), closed = async () => { await talk.locator('[data-own-head] button').last().click(); await talk.waitFor({ state: 'hidden' }) }
      const shift = async (i, j) => { await s.click(i, 1); await keys.down('Shift'); await s.click(j, 1); await keys.up('Shift') }
      await shift(2, 4); await s.shoot(`discuss-blocks-${width}`); await bar.getByRole('button', { name: 'Discuss with First mate' }).click(); await field.waitFor()
      check(n('it opens beside the Page with the blocks attached'), await quoted() === 'Page Harbor notes · 3 blocks Rope Lamp oil Count the lamps', await quoted()); check(n('ready to write'), await field.evaluate(x => x === document.activeElement)); check(n('and nothing is sent'), !(await sent()).length)
      await s.shoot(`discuss-attached-${width}`); await sound(n('the attached blocks'), s)
      await keys.type('Is this all?'); await keys.press('Enter'); await page.waitForFunction(() => window.__press.own.some(r => r.action === 'send'))
      const ids = i => s.stored().slice(...i).map(p => p.id); let [about] = await sent()
      check(n('First mate gets the Page, its revision, the blocks and the words'), JSON.stringify(about) === JSON.stringify({ kind: 'Page', id: s.at0, name: 'Harbor notes', passage: { text: '- Rope\n- Lamp oil\n- [ ] Count the lamps', blocks: ids([2, 5]), revision: 1 } }), about)
      check(n('and what comes next is about the Page alone'), await quoted() === 'Page Harbor notes', await quoted()); await closed()
      // There and back by the keys.
      await shift(2, 4); await keys.press('Tab'); await keys.press('Enter'); await field.waitFor(); await keys.press('Escape'); await talk.waitFor({ state: 'hidden' }); check(n('Escape comes back to the text'), (await s.at())?.startsWith('To-do 5,') && await page.evaluate(() => document.activeElement.matches('[data-page-text]')), await s.at())
      // Words, by the keys.
      await s.click(1, 0); for (let i = 0; i < 5; i++) await keys.press('Shift+ArrowRight'); await keys.press('Shift+Meta+j'); await field.waitFor()
      check(n('some words go by a key'), await quoted() === 'Page Harbor notes Buoys', await quoted())
      await tag.getByRole('button').click(); check(n('and can be removed'), await quoted() === 'Page Harbor notes', await quoted()); await closed()
      // From the handle's menu, on a block written a moment ago.
      await s.click(7, 17); await keys.press('Enter'); await keys.type('Ask the pilots.'); await page.mouse.move(...await s.block.nth(8).boundingBox().then(b => [b.x + 20, b.y + 8]))
      await s.pane.locator('[data-block-grip]').click(); await page.getByRole('menuitem', { name: 'Discuss with First mate' }).click(); await field.waitFor(); await keys.type('Which ones?'); await keys.press('Enter')
      await page.waitForFunction(() => window.__press.own.filter(r => r.action === 'send').length === 2); about = (await sent())[1]
      check(n('new words are saved first, so First mate can change them'), about.passage.text === 'Ask the pilots.' && about.passage.revision > 1 && JSON.stringify(about.passage.blocks) === JSON.stringify(ids([8])) && !about.passage.behind, about); await closed()
      // The Mac's own menu, on words.
      await s.click(1, 1); check(n('a right click can offer it'), await page.evaluate(() => window.canDiscuss()) === true); await page.evaluate(() => window.__press.menu('discuss')); await field.waitFor(); check(n('for the block he is in'), (await quoted()).startsWith('Page Harbor notes Buoys are out'), await quoted()); await tag.getByRole('button').click(); await closed()
      s.engine.off = true; await s.click(8, 3); await keys.type('XX'); await keys.press('Escape'); await keys.press('Tab'); await keys.press('Enter'); await field.waitFor(); await keys.type('And now?'); await keys.press('Enter')
      await page.waitForFunction(() => window.__press.own.filter(r => r.action === 'send').length === 3); about = (await sent())[2]
      check(n('words that couldn’t be saved go as he sees them, and say so'), about.passage.text === 'AskXX the pilots.' && about.passage.behind === true, about)
      check(n('he is told too'), (await talk.innerText()).includes('aren’t saved')); await s.close()
    })

    await part('Tab', async () => {
      const s = await noted(), { page } = s, keys = page.keyboard, open = await s.kinds()
      for (const [i, name] of ['a heading', 'a paragraph', 'a bullet', 'another', 'a to-do', 'a done one', 'a quote', 'the last block'].entries()) {
        await s.click(i, 3); const at = await s.at()
        // The items after the first of a list go under the one above.
        const nests = i > 2 && i < 6 ? open.split('|').map((x, n) => n === i ? '›' + x : x).join('|') : open
        for (const key of ['Tab', 'Shift+Tab']) { await keys.press(key); check(`${key} in ${name} keeps the caret`, await s.at() === at && await s.kinds() === (key === 'Tab' ? nests : open), [await s.at(), await s.kinds()]) }
      }
      await keys.type('x'); check('and typing goes on there', (await s.kinds()).endsWith('Paragraph:Tidxe tables next.'), await s.kinds())
      await keys.press('Escape'); await keys.press('Shift+Tab'); check('Escape, then Shift+Tab goes back to the title', (await s.at()).startsWith('Page title,'), await s.at())
      await keys.press('Tab'); check('Tab from the title goes to the text', await page.evaluate(() => document.activeElement.matches('[data-page-text]')))
      await keys.press('Escape'); await keys.type('y'); await keys.press('Tab'); check('typing after Escape holds Tab again', await page.evaluate(() => document.activeElement.matches('[data-page-text]')))
      await keys.press('Escape'); await keys.press('Tab'); check('Escape, then Tab leaves the text', await page.evaluate(() => !document.activeElement.matches('[data-page-text]')))
      check('a screen reader is told how', await s.pane.locator('[data-page-text]').getAttribute('aria-description') === 'To select the block, press Escape, then the arrow keys for others. To leave the text, press Escape, then Tab.'); await s.close()
    })

    for (const [width, scale] of [[1440, 1], [1440, 1.5], [390, 1], [390, 1.5], [320, 1.5]]) await part(`long title ${width} ${scale}`, async () => {
      const s = await visit({ width }), { page, title } = s, keys = page.keyboard, n = `${width} at ${scale}x: `, long = 'What the harbor office asked us for last winter, what we told them, and what is still open with the pilots this spring'
      s.engine.write(long, 'One', 'Two'); await s.list(); await s.pane.locator('[data-page]').click(); await s.told('Saved'); if (scale > 1) await enlarge(s, scale)
      const size = () => title.evaluate(x => [x.scrollWidth <= x.clientWidth, x.scrollHeight <= x.clientHeight, x.clientHeight, parseFloat(getComputedStyle(x).lineHeight)]), seen = await size()
      check(n + 'a long title wraps, all of it in view', seen[0] && seen[1] && seen[2] > seen[3] * 1.5, seen)
      await title.click(); await keys.press('Meta+ArrowUp'); const start = await s.at(); await keys.press('ArrowDown'); const down = await s.at()
      check(n + 'Down goes to its next line first', start === 'Page title,0,0' && /^Page title,[1-9]/.test(down), [start, down])
      for (let i = 0; i < 12 && (await s.at()).startsWith('Page title'); i++) await keys.press('ArrowDown'); check(n + 'and from its last to the text', await s.at() === 'Paragraph 1,0,0', await s.at())
      await keys.press('ArrowUp'); check(n + 'Up goes back to its last line', +(await s.at()).split(',')[1] > 20, await s.at()); await keys.press('ArrowDown'); check(n + 'one Down from there', await s.at() === 'Paragraph 1,0,0', await s.at())
      await sound(n + 'a long title', s); await s.close()
    })
    await part('one line of title', async () => {
      const s = await noted(), { page, title } = s, keys = page.keyboard
      await title.click(); await keys.press('Home'); await keys.press('ArrowDown'); check('one Down from the start of the title goes to the text', await s.at() === 'Heading 1,0,0', await s.at())
      await title.click(); await keys.press('End'); await s.paste(' of\nthe\r\n\nnorth wall'); check('pasted line breaks are spaces', await title.inputValue() === 'Harbor notes of the north wall' && await s.at() === 'Page title,30,30', [await title.inputValue(), await s.at()])
      await keys.press('Meta+z'); check('in one undo', await title.inputValue() === 'Harbor notes', await title.inputValue())
      for (const key of ['Enter', 'Shift+Enter']) { await title.click(); await keys.press(key); check(`${key} goes to the text and adds no line`, await title.inputValue() === 'Harbor notes' && await page.evaluate(() => document.activeElement.matches('[data-page-text]'))) }
      await s.close()
    })

    // No notice takes the focus from the words being written, or presses anything.
    await part('notices, while writing', async () => {
      const cases = {
        'the Page is gone': [s => s.engine.pages.clear(), 'no longer has this Page', 'Save as a new Page'],
        'the Engine is away': [s => { s.engine.off = true }, 'isn’t answering', 'Save'],
        'the Engine is too old': [s => { s.engine.old = true }, 'needs an update', ''],
        'the answer is lost': [s => { s.engine.lose = 'reply' }, 'Not confirmed as saved', 'Try again'],
        'the Page was saved elsewhere': [s => s.engine.edit(s.at0, 'Harbor notes', 'Theirs'), 'You saved another version of this Page after you began', 'Compare versions'],
        'it has no title': [async s => { await s.title.fill(''); await s.click(1, 5) }, 'Add a title to save.', ''],
      }
      for (const [name, [make, said, button]] of Object.entries(cases)) {
        const s = await noted(), { page } = s, keys = page.keyboard
        await s.click(1, 5); await make(s); await keys.type(' now'); const calls = () => s.engine.calls.filter(c => c[0] === 'save').length
        await keys.press('Meta+s'); check(name + ': it says so', await s.told(said)); await page.waitForTimeout(200); const sent = calls()
        const at = await s.at(); await keys.type(' and then on'); await page.waitForTimeout(100)
        check(name + ': the caret stays, and typing goes on', at === 'Paragraph 2,9,9' && (await s.kinds()).includes('Paragraph:Buoys now and then on are out'), [at, await s.kinds()])
        check(name + ': nothing was pressed', calls() === sent && !(await s.pane.locator('[data-ask]').count()))
        check(name + ': what to do is there', button ? await s.press.innerText() === button : await s.press.isHidden())
        if (button === 'Compare versions') {
          await keys.press('Meta+s'); await page.waitForTimeout(100); check('⌘S chooses neither version', calls() === sent && await s.at() === 'Paragraph 2,21,21', await s.at())
          const fill = await s.press.evaluate(x => { const c = getComputedStyle(x), probe = x.ownerDocument.body.appendChild(document.createElement('i')); probe.style.background = 'var(--primary)'; const want = getComputedStyle(probe).backgroundColor; probe.remove(); return [c.backgroundColor, want] }); check('“Compare versions” is the filled button', fill[0] === fill[1], fill)
          await s.shoot('elsewhere'); await sound('saved elsewhere', s); await s.press.click(); await page.waitForSelector('[data-page-versions]'); check('and both are shown when asked for, with what was written since', (await s.pane.innerText()).includes('Buoys now and then on are out'))
          await s.pane.locator('[data-mine]').click(); await s.told('The other version is a draft'); check('and the choice saves it', s.stored()[1].text.startsWith('Buoys now and then on'), s.stored())
        }
        const e = await s.errors(); check(name + ': no error', !e[0].length && !e[1], e); await s.close()
      }
    })

    await part('marks, in any block', async () => {
      const s = await visit(), { page } = s, keys = page.keyboard, KINDS = { '# ': 'Heading-1', '- ': 'Bullet', '• ': 'Bullet', '[] ': 'To-do', '[x] ': 'To-do✓', '> ': 'Quote' }, STORED = { '# ': '# ', '- ': '- ', '[] ': '- [ ] ', '> ': '> ' }
      for (const [had, text] of Object.entries(STORED)) s.engine.write(KINDS[had], text + 'Oil', 'Rope')
      for (const had of Object.keys(STORED)) {
        await s.list(); if (await s.pane.locator('[data-back]').isVisible()) await s.pane.locator('[data-back]').click(); await s.pane.locator('[data-page]', { hasText: KINDS[had] }).click(); await s.block.first().waitFor()
        for (const [mark, kind] of Object.entries(KINDS)) {
          await s.pick(0, 0); await keys.type(mark); check(`“${mark}” in a ${KINDS[had]} makes a ${kind}`, await s.kinds() === kind + ':Oil|Paragraph:Rope', await s.kinds())
          await keys.press('Meta+z'); await keys.press('Meta+z'); check('and two undos put it back', await s.kinds() === KINDS[had] + ':Oil|Paragraph:Rope', await s.kinds())
        }
        await s.pick(1, 0); await keys.press('Backspace')
        for (const key of ['Backspace', 'Delete', 'Meta+x']) { await keys.press('Meta+a'); await keys.press(key); check(`${key} over a whole ${KINDS[had]} leaves plain text`, await s.kinds() === 'Paragraph:', await s.kinds()); await keys.type('# Fog'); check('where a mark works', await s.kinds() === 'Heading-1:Fog', await s.kinds()); await keys.press('Meta+a'); await keys.press('Backspace'); await keys.type(STORED[had].replace('## ', '# ') + 'Oil') }
      }
      await s.close()
    })
    // Keeping the sidebar's width once wrote the search shortcut over the first block.
    await part('sidebar width', async () => {
      const engine = pagesEngine(), id = engine.write('Rota', 'Ana'), s = await visit({ engine })
      await s.list(); await s.pane.locator(`[data-page="${id}"]`).click(); await s.told('Saved')
      await s.page.locator('[data-rail-edge]').focus(); await s.page.keyboard.press('ArrowRight'); await s.page.waitForTimeout(300)
      check('a new sidebar width leaves the text alone', (await s.block.allTextContents()).join('|') === 'Ana', await s.block.allTextContents()); await s.close()
    })

    await part('bullets from another app', async () => {
      const s = await visit(); await s.list(); await s.pane.locator('[data-new-page]').click(); await s.title.fill('Stores'); await s.block.first().click()
      await s.paste('Stores\n• Rope\n\t•\tLamp oil\n•Wicks\n•\u00a0Tar\na • b'); check('lines that start with “•” are bullets', await s.kinds() === 'Paragraph:Stores|Bullet:Rope|›Bullet:Lamp oil|Bullet:Wicks|Bullet:Tar|Paragraph:a • b', await s.kinds())
      await s.close()
    })
    for (const theme of ['midnight', 'fieldnotes']) await part('boxes and quotes ' + theme, async () => {
      const s = await visit({ theme }); s.engine.write('Rota', '- [ ] Open', '- [x] Done', '> Said'); await s.list(); await s.pane.locator('[data-page]').click(); await s.told('Saved')
      const seen = await s.page.evaluate(() => {
        const ink = value => { const x = document.createElement('i'); x.style.color = value; document.querySelector('.pages').append(x); const c = getComputedStyle(x).color; x.remove(); return c }
        const light = c => { const [r, g, b] = c.match(/[\d.]+/g).map(v => (v /= 255) <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); return .2126 * r + .7152 * g + .0722 * b }
        const ratio = (a, b) => { const [x, y] = [light(a), light(b)].sort((p, q) => q - p); return (x + .05) / (y + .05) }
        const box = getComputedStyle(document.querySelector('[data-box] input')), bar = getComputedStyle(document.querySelector('[data-block-kind=Quote] [data-words]')), token = ink('var(--control-border)')
        return [box.borderTopColor === token && parseFloat(box.borderTopWidth) >= 1, bar.borderLeftColor === token && parseFloat(bar.borderLeftWidth) >= 2, ratio(token, ink('var(--canvas)'))]
      })
      check(theme + ' an unchecked box and a quote’s bar are clear, in the theme’s own colour', seen[0] && seen[1] && seen[2] >= 3, seen)
      const [open, done] = await s.pane.locator('[data-box] input').evaluateAll(a => a.map(x => { const r = x.getBoundingClientRect(); return [r.left, r.width, r.height].join() })); check(theme + ' a box is one size, done or not', open === done, [open, done]); await s.close()
    })

    // Real keys, presses and composing in no order, with the caret put anywhere on screen. After each,
    // what shows is what is saved. PAGES_SEED repeats one run and PAGES_RUNS makes more.
    const from = +(process.env.PAGES_SEED ?? 1), runs = +(process.env.PAGES_RUNS ?? 8)
    for (let seed = from; seed < from + runs; seed++) await part('any order ' + seed, async () => {
      let r = seed * 7919; const random = () => (r = (r * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff, below = n => Math.floor(random() * n), pick = a => a[below(a.length)]
      const s = await visit({ width: pick([1440, 390]) }), { page, engine } = s, keys = page.keyboard, cdp = await page.context().newCDPSession(page), log = [], menu = page.locator('[data-block-menu], dialog[data-module-menu] [role=menu]')
      const id = engine.write('Log', ...Array.from({ length: 1 + below(8) }, () => pick(['Ana first watch', '## Head line', '- [x] Ticked item', '- [ ] open one', '- [ ] ', '- bullet 👩‍👩‍👧 family', '> quote é', 'line one\nline two\n', '', '日本語 text', 'some **bold** and *it **both*** `code`', '- [a **link**](https://a.example/x_(y)) ~~gone~~', '2 * 3 * 4 \\ `odd', '- ', '1. count', '4. from four', '\t- in one', '\t\t1. in two', '    - spaced', '# Top', '### Small', '---', '```js\nlet a\n\n\tb`\n```', '```\n```']))) 
      await s.list(); await s.pane.locator('[data-page]').click(); await s.told('Saved'); await s.block.first().click()
      const look = () => page.evaluate(() => {
        const all = [...document.querySelectorAll('[data-words]')], g = getSelection(), body = document.querySelector('[data-page-text]')
        const spot = (node, offset) => { const words = (node?.nodeType === 1 ? node : node?.parentElement)?.closest('[data-words]'); if (!words) return -1; const range = document.createRange(); range.setStart(words, 0); range.setEnd(node, offset); return all.slice(0, all.indexOf(words)).reduce((n, x) => n + x.textContent.length + 1, 0) + range.toString().length }
        const at = [spot(g.anchorNode, g.anchorOffset), spot(g.focusNode, g.focusOffset)].sort((a, b) => a - b)
        return { flat: all.map(x => x.textContent).join('\u2029'), at, writes: document.activeElement === body, stray: body.textContent !== all.map(x => x.textContent).join(''),
          code: [g.anchorNode, g.focusNode].some(x => (x?.nodeType === 1 ? x : x?.parentElement)?.closest('[data-page-block]')?.dataset.blockKind === 'Code'),
          item: /Bullet|Number|To-do/.test((g.focusNode?.nodeType === 1 ? g.focusNode : g.focusNode?.parentElement)?.closest('[data-page-block]')?.dataset.blockKind) }
      })
      const first = await s.kinds()
      for (let n = 0; n < 40; n++) {
        const area = await s.pane.locator('[data-page-text]').boundingBox(), edge = Math.max(0, (await s.block.first().boundingBox()).x - 60 - area.x), spot = () => [area.x + (random() < .4 ? edge + random() * 90 : random() * (area.width - 2)), Math.max(area.y, 60) + random() * Math.min(area.height, 420)]
        const go = pick(['stay', 'stay', 'click', 'click', 'double', 'drag', 'arrow', 'arrow'])
        if (go === 'click') await page.mouse.click(...spot()); if (go === 'double') await page.mouse.dblclick(...spot())
        if (go === 'drag') { await page.mouse.move(...spot()); await page.mouse.down(); await page.mouse.move(...spot(), { steps: 3 }); await page.mouse.up() }
        if (go === 'arrow') await keys.press(pick(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End', 'Home', 'Shift+ArrowLeft', 'Shift+ArrowDown']))
        await page.waitForTimeout(20); if (await menu.count()) await keys.press('Escape')
        const was = await look(), [a, b] = was.at, rep = text => was.flat.slice(0, a) + text + was.flat.slice(b)
        if (!was.writes) { await s.block.first().click(); continue }
        const op = pick(['type', 'type', 'type', 'compose', 'compose', 'Backspace', 'Delete', 'Enter', 'Shift+Enter', 'Tab', 'Tab', 'Shift+Tab', 'paste', 'Meta+x', 'Meta+z', 'Shift+Meta+z', 'Alt+Backspace', 'Meta+Enter', 'mark', 'Meta+b', 'Meta+i', 'Meta+e', 'Shift+Meta+s', 'signs', 'link',
          'choose', 'choose', 'leave', 'path', 'Shift+Meta+ArrowUp', 'Shift+Meta+ArrowDown', 'handle', 'handle', 'menu', 'plus'])
        log.push([go, op, a, b].join(' ')); let want, whole, loose
        const hover = async () => { const box = await s.block.nth(below(await s.block.count())).boundingBox(), y = Math.min(Math.max(box.y + 6, 60), 780); await page.mouse.move(box.x + 30, y); await page.mouse.move(box.x + 32, y); const g = await s.pane.locator('[data-block-grip]').boundingBox(); return g && [g.x + g.width / 2, g.y + g.height / 2] }
        if (op === 'type') { await keys.type('Q'); want = rep('Q') }
        else if (op === 'compose') { for (const text of pick([['か', 'かん'], ['´']])) await cdp.send('Input.imeSetComposition', { text, selectionStart: text.length, selectionEnd: text.length }); await cdp.send('Input.insertText', { text: '缶' }); want = rep('缶') }
        else if (op === 'paste') { await s.paste('two words'); want = rep('two words') }
        else if (op === 'choose') { const word = ' /' + pick(['', 'h', 'h3', 'bul', 'num', 'todo', 'quote', 'text', 'code', 'div']); await keys.type(word); await keys.press('Enter'); loose = word === ' /div'
          // Typed over a selection that ends in code, the block that is left decides whether it is a menu.
          if (!was.code || !was.flat.slice(a, b).includes('\u2029')) want = rep(was.code ? word : ' ') }
        else if (op === 'leave') { await keys.type(' /he'); await keys.press('Escape'); want = rep(' /he') }
        else if (op === 'path') { await keys.type('/usr'); want = rep('/usr') }
        else if (/Shift.Meta.Arrow/.test(op)) { await keys.press(op); whole = 'same' }
        else if (op === 'handle') { const from = await hover(); if (from) { await page.mouse.move(...from); await page.mouse.down(); await page.mouse.move(from[0] + pick([-30, 0, 30, 60]), 80 + random() * 600, { steps: 4 }); await page.waitForTimeout(40); await page.mouse.up() } whole = 'same' }
        else if (op === 'menu') { const from = await hover(); if (from) { await page.mouse.click(...from); const item = pick(['Heading 1', 'Heading 2', 'Code', 'Numbered list', 'To-do', 'Quote', 'Text', 'Duplicate', 'Move up', 'Move down', 'Delete']); log.push(item); whole = item === 'Delete' ? undefined : item === 'Duplicate' ? 'more' : 'same'
          if (!/^(Dup|Move|Del)/.test(item) && await menu.getByText('Turn into').count()) await menu.getByText('Turn into').click()
          const at = menu.last().getByText(item, { exact: false }).first(); await at.count() && await at.isEnabled() ? await at.click() : await keys.press('Escape') } }
        else if (op === 'plus') { const from = await hover(), add = s.pane.locator('[data-block-add]'); if (from && await add.isVisible()) { await add.click(); await keys.press(pick(['Escape', 'Enter'])) } want = was.flat }
        else if (op === 'signs') await keys.type(pick(['**bo ld** ', '*it*', '`co de`x', '~~st~~', '2 * 3', 'a_b_c', '[li nk](https://a.example/b) ', '\\*']))
        else if (op === 'link') { if (a !== b && a >= 0 && was.flat.slice(a, b).replaceAll('\u2029', '').trim()) { await keys.press('Meta+k'); await keys.type('a.example/' + below(3)); await keys.press('Enter') } want = was.flat }
        else if (op === 'mark') await keys.type(pick(['# ', '### ', '- ', '[] ', '> ', '1. ', '```', '---']))
        else { await keys.press(op); if (op === 'Shift+Enter') want = rep('\n'); if (/Tab$/.test(op) || /^(Meta.(Enter|b|i|e)|Shift.Meta.s)$/.test(op)) want = was.flat
          if (op === 'Enter' && !(was.item && a === b)) want = rep('\u2029'); if (a !== b && /^(Backspace|Delete|Meta\+x)$/.test(op)) want = rep('') }
        // Blocks emptied by a selection over them go; the rest of the text must be there, in order.
        const now = await look(), plain = x => x.replaceAll(was.code || loose ? /\s/g : '\u2029', '') // In code, Return and Tab write spaces of their own. A divider takes the place of a blank line.
        if (want !== undefined && a >= 0 && plain(now.flat) !== plain(want)) return check(`${seed}: ${op} does only what it says`, false, { log: log.slice(-4), was: was.flat, want, now: now.flat })
        // A move or a change of type keeps every block's words, in whatever order.
        const parts = x => x.split('\u2029').sort(), had = parts(was.flat), has = parts(now.flat)
        if (whole && (whole === 'same' ? has.join('\u2029') !== had.join('\u2029') : had.some(x => !has.includes(x)) || has.length <= had.length)) return check(`${seed}: ${op} keeps every block`, false, { log: log.slice(-4), had, has })
        // Half the runs press ⌘S after each edit. The rest never do, and leave the Page now and then, which saves it by itself.
        if (seed % 2 && n % 10 < 9) continue
        const kinds = await s.kinds()
        if (seed % 2) {
          await s.pane.locator('[data-back]').click(); await s.pane.locator('[data-page]').first().waitFor(); await s.pane.locator('[data-draft], [data-page]').first().click(); await s.block.first().waitFor()
        } else await keys.press('Meta+s')
        const saved = await page.waitForFunction(() => /^Saved/.test(document.querySelector('.pages [role=status]').textContent), undefined, { timeout: 5000 }).then(() => true, () => false)
        const stored = engine.pages.get(id).at(-1).version.paragraphs.map(p => reads(p.text)).join('|')
        const drawn = await styles(s), kept = engine.pages.get(id).at(-1).version.paragraphs.map(p => styledAs(p.text)).join('|')
        if (!saved || now.stray || stored !== kinds || drawn !== kept) return check(`${seed}: what shows is what is saved`, false, { log: log.slice(-4), saved, kinds, stored, stray: now.stray, drawn, kept })
      }
      const last = await s.kinds(); if (!(await look()).writes) await s.block.first().click()
      const all = async (key, want) => { for (let i = 0; i < 160 && await s.kinds() !== want; i++) await keys.press(key); return await s.kinds() === want }
      check(`${seed}: 40 edits in any order, and every one can be undone and made again`, await all('Meta+z', first) && await all('Shift+Meta+z', last), [first, last, await s.kinds()])
      const e = await s.errors(); check(seed + ': no error', !e[0].length && !e[1], e); await s.close()
    })


    // "/" and the handles, with real keys and a real pointer.
    const blocks = s => { const { page } = s, menu = page.locator('[data-block-menu], dialog[data-module-menu] [role=menu]'), grip = s.pane.locator('[data-block-grip]')
      const items = () => menu.count().then(n => n ? menu.locator('button').evaluateAll(a => a.map(x => x.querySelector('span').textContent).join()) : 'none')
      const over = async i => { const b = await s.block.nth(i).boundingBox(); await page.mouse.move(b.x + 40, b.y + 8); await page.mouse.move(b.x + 42, b.y + 9); const g = await grip.boundingBox(); return [g.x + g.width / 2, g.y + g.height / 2] }
      const top = i => s.pane.locator('[data-page-block]').nth(i).evaluate(x => x.getBoundingClientRect().top)
      const drag = async (i, before, letGo = true) => { await page.mouse.move(...await over(i)); await page.mouse.down(); await page.mouse.move(700, 300); await page.mouse.move(s.wide ? 500 : 200, before < await s.block.count() ? await top(before) + 3 : 830, { steps: 5 }); await page.waitForTimeout(60); if (letGo) await page.mouse.up() }
      return { menu, grip, items, over, drag, top } }
    // One of the block menu's own, or of those under "Turn into".
    const turns = /^(Text|Heading \d|Bulleted( list)?|Numbered( list)?|To-do|Quote|Code)$/
    const pick = async (s, item) => { const menu = s.page.locator('dialog[data-module-menu] [role=menu]'); if (turns.test(item)) await menu.first().getByText('Turn into').click(); await menu.last().getByText(item, { exact: true }).click() }
    const TURNS = 'Text,Heading 1,Heading 2,Heading 3,Quote,Bulleted list,Numbered list,To-do,Code', ALL = TURNS + ',Divider'
    for (const width of [1440, 390]) await part('slash ' + width, async () => {
      const s = await noted({ width }), { page, is } = s, keys = page.keyboard, { items, menu } = blocks(s), n = x => width + ' “/”: ' + x, last = (...rows) => [...SHOWN, ...rows]
      await s.click(7, 17); await keys.press('Enter'); const top = await s.title.evaluate(x => x.getBoundingClientRect().top)
      await keys.type('/'); check(n('opens a menu of the blocks there are'), await items() === ALL, await items())
      const near = await page.evaluate(() => { const m = document.querySelector('[data-block-menu]').getBoundingClientRect(), r = getSelection().getRangeAt(0).getBoundingClientRect(); return [Math.min(Math.abs(m.top - r.bottom), Math.abs(m.bottom - r.top)), Math.abs(m.left - r.left), m.top >= 0 && m.bottom <= innerHeight && m.right <= innerWidth] })
      check(n('beside the caret, in view, and the text holds still'), near[0] < 12 && near[1] < 12 && near[2] && await s.title.evaluate(x => x.getBoundingClientRect().top) === top, near); await sound(n('menu'), s)
      check(n('a screen reader follows it'), await page.evaluate(() => { const b = document.querySelector('[data-page-text]'); return document.getElementById(b.getAttribute('aria-activedescendant'))?.ariaSelected === 'true' && document.activeElement === b }))
      await keys.type('T'); check(n('typing narrows it'), await items() === 'Text,To-do', await items())
      await keys.press('ArrowDown'); await keys.press('Enter'); await is(n('arrows and Return choose, and the word goes'), last('To-do:'), 'To-do 9,0,0')
      await s.undo(); await is(n('one undo'), last('Paragraph:/T'), 'Paragraph 9,2,2'); check(n('with no menu'), await items() === 'none'); await s.redo(); await is(n('one redo'), last('To-do:'), 'To-do 9,0,0')
      await keys.type('Oil /quo'); await keys.press('Enter'); await is(n('in a block with text it adds one below'), last('To-do:Oil ', 'Quote:'), 'Quote 10,0,0'); await s.undo(); await is(n('and one undo takes it away'), last('To-do:Oil /quo'), 'To-do 9,8,8')
      for (let i = 0; i < 8; i++) await keys.press('Backspace')
      for (const [name, text] of Object.entries({ 'a path': '/usr/local/bin', 'a date': '24/12/2026', 'a choice': 'and/or', 'a space after': 'one / two', 'a path after a word': 'see /tmp/text' })) { await keys.type(text); check(n(name + ' is only text'), await items() === 'none' && (await s.kinds()).endsWith('To-do:' + text), [await items(), await s.kinds()]); for (const _ of text) await keys.press('Backspace') }
      await keys.type('/he'); await keys.press('Escape'); check(n('Escape closes it and leaves what he typed'), await items() === 'none' && (await s.kinds()).endsWith('To-do:/he') && await s.at() === 'To-do 9,3,3', await s.at())
      await keys.press('Enter'); check(n('and Return is Return again'), (await s.kinds()).endsWith('To-do:/he|To-do:'), await s.kinds())
      await keys.type('/'); await menu.getByText('Heading 2').click(); await keys.type('Fog'); await is(n('a press chooses too'), last('To-do:/he', 'Heading:Fog'), 'Heading 10,3,3')
      await keys.press('Enter'); await keys.type('/'); await s.click(1, 34); await menu.waitFor({ state: 'detached' }).catch(() => {}); check(n('a press elsewhere closes it'), await items() === 'none'); await s.close()
    })
    // Every menu stays in the window, and the "/" one off its own line and the title.
    for (const [width, height] of [[1440, 800], [1440, 620], [1440, 420], [390, 844], [390, 560]]) await part(`menus at ${width} by ${height}`, async () => {
      const s = await noted({ width }), { page } = s, keys = page.keyboard, { menu, over } = blocks(s), n = x => `${width} by ${height}: ${x}`, count = await s.block.count()
      await page.setViewportSize({ width, height })
      const boxes = () => menu.evaluateAll(a => a.map(x => { const r = x.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, whole: x.scrollHeight <= x.clientHeight + 1 } }))
      // The pointer alone: a locator's hover may scroll.
      const onto = async word => { const b = await menu.first().getByText(word).boundingBox(); await page.mouse.move(b.x + 9, b.y + 9, { steps: 4 }) }
      const within = all => all.every(b => b.top >= 0 && b.bottom <= height && b.left >= 0 && b.right <= width)
      for (const i of [0, 3, count - 1]) {
        await s.block.nth(i).scrollIntoViewIfNeeded(); await page.mouse.click(...await over(i)); let all = await boxes()
        check(n('the menu of block ' + (i + 1) + ' is all there'), all.length === 1 && within(all) && all[0].whole && (await menu.locator('button').last().isVisible()), all)
        if (!i) await s.shoot(`menu-${width}-${height}`)
        await onto('Turn into'); if (width < 700) await page.getByRole('menuitem', { name: 'Turn into' }).click(); await page.waitForFunction(() => document.querySelectorAll('dialog[data-module-menu] [role=menu]').length === 2); await page.waitForTimeout(250); all = (await boxes()).slice(width > 700 ? 0 : 1)
        check(n('and so is “Turn into”'), within(all) && (all.at(-1).whole || height < 500), all); if (width > 700) check(n('beside it'), all[1].left >= all[0].right || all[1].right <= all[0].left, all)
        if (!i) await s.shoot(`menu-more-${width}-${height}`)
        if (width > 700) await onto('Duplicate'); else await keys.press('Escape'); await page.waitForFunction(() => document.querySelectorAll('dialog[data-module-menu] [role=menu]').length === 1, undefined, { timeout: 2000 }).catch(() => {}); check(n('which closes when he goes back'), await menu.count() === 1 && await menu.isVisible()); await keys.press('Escape'); check(n('and Escape closes the rest'), !await menu.count())
      }
      for (const i of [1, count - 1]) {
        await s.click(i, 0); await keys.press('End'); await keys.press('Enter'); await keys.type('/'); const [box] = await boxes()
        const line = await page.evaluate(() => { const r = getSelection().getRangeAt(0).getBoundingClientRect(); return [r.top, r.bottom, document.querySelector('[data-page-editor] textarea').getBoundingClientRect().bottom] })
        check(n('“/” after block ' + (i + 1) + ' is in view, off its line'), within([box]) && (box.top >= line[1] || box.bottom <= line[0]), [box, line])
        check(n('and off the title'), box.top >= line[2], [box, line]); check(n('with a line for each'), (await menu.locator('button').evaluateAll(a => a.every(x => x.getBoundingClientRect().height < 50 && !x.querySelector('span small')))))
        await s.shoot(`slash-${width}-${height}-${i}`); await keys.press('Escape')
      }
      await s.close()
    })
    for (const width of [1440, 390]) await part('handles ' + width, async () => {
      const s = await noted({ width }), { page, is } = s, keys = page.keyboard, n = x => width + ' handle: ' + x; s.wide = width > 700
      const { items, menu, grip, over, drag, top } = blocks(s), ids = () => s.pane.locator('[data-page-block]').evaluateAll(a => a.map(x => x.dataset.paragraph).join()), was = await ids(), order = (...at) => at.map(i => SHOWN[i])
      const lefts = () => s.block.evaluateAll(a => a.map(x => { const r = x.getBoundingClientRect(); return [r.left, r.top].join() }).join(' ')), still = await lefts()
      await s.click(1, 5); const at = await grip.boundingBox(), line = await s.block.nth(1).boundingBox(); check(n('stands beside the block with the caret, clear of its text'), Math.abs(at.y + at.height / 2 - line.y - 12) < 2 && at.x >= 0 && at.x + at.width <= line.x, [at, line])
      await over(4); check(n('and by the one under the pointer'), Math.abs((await grip.boundingBox()).y + (await grip.boundingBox()).height / 2 - (await s.block.nth(4).boundingBox()).y - 12) < 2); check(n('and the text holds still'), await lefts() === still); await sound(n('beside the text'), s)
      await drag(4, 2, false); check(n('a drag shows where it will land'), await s.pane.locator('[data-block-beam]').isVisible() && Math.abs(await s.pane.locator('[data-block-beam]').evaluate(x => x.getBoundingClientRect().top + 2) - await top(2)) < 2); await s.shoot('dragging-' + width)
      await page.mouse.up(); await is(n('and lands there, with the caret where it was'), order(0, 1, 4, 2, 3, 5, 6, 7), 'Paragraph 2,5,5'); check(n('with its own paragraph'), (await ids()).split(',')[2] === was.split(',')[4])
      await s.undo(); await is(n('one undo'), SHOWN, 'Paragraph 2,5,5'); check(n('undone with every paragraph'), await ids() === was); await s.redo(); await is(n('one redo'), order(0, 1, 4, 2, 3, 5, 6, 7)); await s.undo()
      await drag(1, 5, false); await keys.press('Escape'); await page.mouse.up(); await is(n('Escape lets go of a drag'), SHOWN, 'Paragraph 2,5,5'); check(n('and opens no menu'), await items() === 'none')
      await s.drag(2, 1, 4, 4); await drag(3, 7); await is(n('all that is selected goes together'), order(0, 1, 5, 6, 2, 3, 4, 7), 'Bullet 5,1>To-do 7,4'); await s.undo(); await is(n('and back'), SHOWN, 'Bullet 3,1>To-do 5,4')
      await s.click(5, 4); await keys.press('Shift+Meta+ArrowUp'); await is(n('⌘⇧↑'), order(0, 1, 2, 3, 5, 4, 6, 7), 'To-do 5,4,4'); await keys.press('Shift+Meta+ArrowDown'); await keys.press('Shift+Meta+ArrowDown'); await is(n('⌘⇧↓'), order(0, 1, 2, 3, 4, 6, 5, 7), 'To-do 7,4,4'); for (let i = 0; i < 3; i++) await s.undo(); await is(n('each is one undo'), SHOWN)
      const press = async (i, item) => { await page.mouse.click(...await over(i)); if (item) await pick(s, item) }
      await press(6); check(n('a press opens its menu'), await items() === (s.wide ? '' : 'Add below,') + 'Turn into,Duplicate,Move up,Move down,Delete', await items()); await sound(n('menu'), s); await s.shoot('block-menu-' + width)
      await keys.press('Escape'); check(n('Escape closes it, back in the text with the block selected'), await items() === 'none' && await s.at() === 'Quote 7,18,18' && await s.block.nth(6).evaluate(x => 'held' in x.parentElement.dataset), await s.at())
      for (const [i, item, want] of [[6, 'Heading 2', SHOWN.with(6, 'Heading:Fog lifts by nine.')], [5, 'Duplicate', SHOWN.toSpliced(6, 0, SHOWN[5])], [2, 'Delete', SHOWN.toSpliced(2, 1)], [3, 'Move up', order(0, 1, 3, 2, 4, 5, 6, 7)], [3, 'Move down', order(0, 1, 2, 4, 3, 5, 6, 7)]]) { await press(i, item); await is(n(item), want); await s.undo(); await is(n(item + ': one undo'), SHOWN) }
      await press(1); await keys.press('ArrowDown'); if (!s.wide) await keys.press('ArrowDown'); await keys.press('ArrowRight'); check(n('“Turn into” opens a menu of its own'), await menu.count() === 2 && (await items()).endsWith(',' + TURNS), await items()); await sound(n('both menus'), s); await s.shoot('turn-into-' + width)
      await keys.press('ArrowLeft'); check(n('and Left closes only that'), await menu.count() === 1 && (await items()).endsWith('Delete')); await keys.press('Enter'); await keys.press('ArrowDown'); await keys.press('Enter'); await is(n('and by keys'), SHOWN.with(1, 'Heading-1:Buoys are out along the north wall.')); await s.undo()
      if (s.wide) { await over(3); await s.pane.locator('[data-block-add]').click() } else await press(3, 'Add below')
      await is(n('“+” adds a block below'), SHOWN.toSpliced(4, 0, 'Paragraph:'), 'Paragraph 5,0,0'); check(n('and asks what it is'), await items() === ALL); await keys.press('ArrowDown'); await keys.press('Enter'); await is(n('which it becomes'), SHOWN.toSpliced(4, 0, 'Heading-1:'), 'Heading-1 5,0,0')
      await s.undo(); await is(n('in one undo'), SHOWN); await s.close()
    })
    await part('handles, down a long Page', async () => {
      const s = await visit(), { page } = s, id = s.engine.write('Log', ...Array.from({ length: 80 }, (_, i) => 'Line ' + i)); await s.list(); await s.pane.locator('[data-page]').click(); await s.told('Saved')
      const { over } = blocks(s); await page.mouse.move(...await over(1)); await page.mouse.down(); await page.mouse.move(600, 400, { steps: 3 }); await page.mouse.move(600, 795, { steps: 3 })
      const end = await page.waitForFunction(() => { const m = document.querySelector('main'); return m.scrollTop + m.clientHeight >= m.scrollHeight - 2 }).then(() => true, () => false); await page.mouse.move(600, 790); await page.waitForTimeout(60); await page.mouse.up()
      check('a drag near the edge scrolls to the end', end && (await s.kinds()).endsWith('Line 79|Paragraph:Line 1'), (await s.kinds()).slice(-60)); check('and stays there when it lands', await page.evaluate(() => document.querySelector('main').scrollTop) > 500)
      await page.keyboard.press('Meta+s'); await s.told('Saved'); check('and is saved', s.engine.pages.get(id).at(-1).version.paragraphs.at(-1).text === 'Line 1'); await s.close()
    })

    for (const width of [1440, 390]) await part('lists ' + width, async () => {
      const s = await noted({ width }), { page } = s, keys = page.keyboard, n = x => width + ' list: ' + x; s.wide = width > 700
      const { over, items } = blocks(s), saved = id => s.engine.pages.get(id).at(-1).version.paragraphs.map(p => p.text)
      const counts = () => s.pane.locator('[data-page-block]').evaluateAll(a => a.map(x => x.dataset.count).join()), is = async (name, want, at) => { const got = [await s.kinds(), await counts(), await s.at()]; check(name, got[0] === want[0].join('|') && got[1] === want[1] && (!at || got[2] === at), got) }
      const open = async (...texts) => { const id = s.engine.write('Rota', ...texts); await s.list(); await s.pane.locator('[data-page="' + id + '"]').click(); await s.told('Saved'); return id }
      await open(''); await s.block.first().click(); await keys.type('1. Ana'); await keys.press('Enter'); await keys.type('Ben'); await is(n('“1. ” starts one, and Return counts on'), [['Number:Ana', 'Number:Ben'], '1.,2.'], 'Number 2,3,3')
      await keys.press('Tab'); await is(n('Tab nests'), [['Number:Ana', '›Number:Ben'], '1.,a.'], 'Number 2,3,3'); await keys.press('Tab'); await is(n('but never past the one above'), [['Number:Ana', '›Number:Ben'], '1.,a.'])
      await s.undo(); await is(n('in one undo'), [['Number:Ana', 'Number:Ben'], '1.,2.']); await s.redo(); await keys.press('Enter'); await keys.press('Tab'); await is(n('and again'), [['Number:Ana', '›Number:Ben', '››Number:'], '1.,a.,i.'], 'Number 3,0,0')
      for (const want of [[['Number:Ana', '›Number:Ben', '›Number:'], '1.,a.,b.'], [['Number:Ana', '›Number:Ben', 'Number:'], '1.,a.,2.'], [['Number:Ana', '›Number:Ben', 'Paragraph:'], '1.,a.,']]) { await keys.press('Enter'); await is(n('Return on an empty item steps out to ' + want[1]), want, want[0][2].replace(/[›:]/g, '') + ' 3,0,0') }
      const tree = ['1. One', '\t- In', '\t\t- Deep', '\t- Also', '2. Two', 'After'], shows = ['Number:One', '›Bullet:In', '››Bullet:Deep', '›Bullet:Also', 'Number:Two', 'Paragraph:After'], id = await open(...tree)
      await is(n('opens nested, with its numbers'), [shows, '1.,,,,2.,']); await s.click(1, 0); await keys.press('Backspace'); await is(n('Backspace at the start steps out, with what is under it'), [['Number:One', 'Bullet:In', '›Bullet:Deep', '›Bullet:Also', 'Number:Two', 'Paragraph:After'], '1.,,,,1.,'], 'Bullet 2,0,0'); await s.undo()
      await is(n('one undo'), [shows, '1.,,,,2.,']); await s.click(1, 2); await keys.press('Shift+Meta+ArrowDown'); await is(n('⌘⇧↓ goes past the next with all under it'), [['Number:One', '›Bullet:Also', '›Bullet:In', '››Bullet:Deep', 'Number:Two', 'Paragraph:After'], '1.,,,,2.,'], 'Bullet 3,2,2'); await s.undo()
      await s.click(5, 2); await keys.press('Shift+Meta+ArrowUp'); await keys.press('Shift+Meta+ArrowUp'); await is(n('text goes past a whole branch, and flattens none'), [['Paragraph:After', ...shows.slice(0, 5)], ',1.,,,,2.']); await s.undo(); await s.undo()
      const drag = async (i, x, y) => { const at = await over(i); await page.mouse.move(...at); await page.mouse.down(); await page.mouse.move(at[0] + x / 2, at[1] + y / 2); await page.mouse.move(at[0] + x, at[1] + y, { steps: 4 }); await page.waitForTimeout(60); const beam = await s.pane.locator('[data-block-beam]').isVisible(); await page.mouse.up(); return beam }
      check(n('a drag sideways shows its level'), await drag(4, 30, 0)); await is(n('and nests it there'), [[...shows.slice(0, 4), '›Number:Two', shows[5]], '1.,,,,a.,']); await drag(4, 28, 0); await is(n('and further'), [[...shows.slice(0, 4), '››Number:Two', shows[5]], '1.,,,,i.,'])
      await drag(4, s.wide ? -56 : -36, 0); await is(n('and out again'), [[...shows.slice(0, 4), (s.wide ? '' : '›') + 'Number:Two', shows[5]], '1.,,,,' + (s.wide ? '2.' : 'a.') + ',']); for (let i = 0; i < 3; i++) await s.undo(); await is(n('each one undo'), [shows, '1.,,,,2.,'])
      const at = await over(0); await page.mouse.click(...at); await page.getByRole('menuitem', { name: 'Delete' }).click(); await is(n('Delete takes what is under it'), [['Number:Two', 'Paragraph:After'], '1.,']); await s.undo()
      await keys.press('Meta+s'); await page.waitForTimeout(80); check(n('nothing done and undone changes what is saved'), saved(id).join('|') === tree.join('|'), saved(id))
      await s.click(0, 0); await keys.press('Meta+a'); await keys.press('Meta+c'); const out = await page.evaluate(() => navigator.clipboard.readText()); check(n('copied out as Markdown'), out === '1. One\n    - In\n        - Deep\n    - Also\n2. Two\nAfter', out)
      await open(''); await s.block.first().click(); await keys.press('Meta+v'); await is(n('and pasted back'), [shows, '1.,,,,2.,'])
      for (const [name, text] of [['two spaces', '1. One\n   - In\n     - Deep\n   - Also\n2. Two\nAfter'], ['tabs', '1) One\n\t* In\n\t\t* Deep\n\t* Also\n2) Two\n\nAfter']]) { await open(''); await s.block.first().click(); await s.paste(text); await is(n('Markdown with ' + name), [shows, '1.,,,,2.,']) }
      // What was stored before there were numbers and levels goes back as it was.
      const old = ['3. third', 'why', '4. fourth', '    - four spaces', '2019. A year', '12.5 knots', '\\- kept', '  indented'], was = await open(...old); await is(n('older text'), [['Number:third', 'Paragraph:why', 'Number:fourth', '››Bullet:four spaces', 'Paragraph:2019. A year', 'Paragraph:12.5 knots', 'Paragraph:- kept', 'Paragraph:  indented'], '3.,,4.,,,,,'])
      await s.click(1, 3); await keys.type('!'); await keys.press('Meta+s'); await page.waitForTimeout(100); check(n('older text not touched is saved as it was'), saved(was).join('|') === old.with(1, 'why!').join('|'), saved(was))
      await sound(n('nested'), s); await s.close()
    })

    for (const width of [1440, 390]) await part('styles ' + width, async () => {
      const s = await noted({ width }), { page } = s, keys = page.keyboard, n = x => width + ' style: ' + x, bar = s.pane.locator('[data-format-bar]')
      const texts = id => s.engine.pages.get(id).at(-1).version.paragraphs.map(p => p.text), saved = async id => { await keys.press('Meta+s'); await page.waitForTimeout(80); return texts(id).join('|') }
      const open = async (...texts) => { const id = s.engine.write('Rota', ...texts); await s.list(); await s.pane.locator('[data-page="' + id + '"]').click(); await s.told('Saved'); return id }
      const is = async (name, text, looks, at) => { const got = [await s.kinds(), await styles(s), await s.at()]; check(name, got[0] === text && got[1] === looks && (!at || got[2] === at), got) }
      let id = await open('Ana walks the north wall'); await s.drag(0, 4, 0, 9); await bar.waitFor(); const b = await bar.boundingBox(), w = await s.block.first().boundingBox(); check(n('a bar stands over what is selected, in view'), (b.y + b.height <= w.y || b.y >= w.y + w.height) && b.x >= 0 && b.x + b.width <= width && b.y > 0, [b, w]); await sound(n('bar'), s); await s.shoot('styles-' + width)
      const names = ['Bold', 'Italic', 'Strikethrough', 'Code'], key = { Bold: 'Meta+b', Italic: 'Meta+i', Strikethrough: 'Shift+Meta+s', Code: 'Meta+e' }, kind = { Bold: 'bold', Italic: 'italic', Strikethrough: 'strike', Code: 'code' }, sign = { Bold: '**', Italic: '*', Strikethrough: '~~', Code: '`' }
      for (const name of names) for (const press of [() => keys.press(key[name]), () => bar.getByLabel(name).click()]) { await press(); await is(n(name), 'Paragraph:Ana walks the north wall', kind[name] + ':walks', 'Paragraph 1,4,9'); check(n(name + ' shows in the bar'), await bar.getByLabel(name).getAttribute('aria-pressed') === 'true'); await press(); await is(n(name + ' again takes it off'), 'Paragraph:Ana walks the north wall', ''); await s.undo(); await is(n('one undo'), 'Paragraph:Ana walks the north wall', kind[name] + ':walks', 'Paragraph 1,4,9'); if (press.toString().includes('keys')) check(n(name + ' is Markdown when saved'), await saved(id) === `Ana ${sign[name]}walks${sign[name]} the north wall`, texts(id)); await s.undo() }
      await keys.press('Meta+k'); const field = bar.locator('input'); check(n('⌘K on words asks for a link, and opens nothing else'), await field.evaluate(x => x === document.activeElement) && await page.locator('dialog[open]').count() === 0); await sound(n('link'), s)
      await keys.type('not one'); await keys.press('Enter'); check(n('and says what is not an address'), /isn’t/.test(await bar.innerText()) && (await styles(s)) === ''); await field.fill('harbor.example/a (b)'.replace(' ', '')); await keys.press('Enter'); await is(n('Return adds it'), 'Paragraph:Ana walks the north wall', 'link>https://harbor.example/a(b):walks', 'Paragraph 1,4,9')
      check(n('saved as Markdown'), await saved(id) === 'Ana [walks](https://harbor.example/a(b)) the north wall', texts(id)); await s.click(0, 6); await page.mouse.move(2, 2); await s.pane.locator('[role=link]').hover(); await bar.waitFor(); check(n('resting on a link shows where it goes'), /^https:\/\/harbor.example\/a\(b\)/.test(await bar.innerText()) && page.url().endsWith('index.html')); await sound(n('link shown'), s); await bar.getByText('Remove').click(); await is(n('and Remove takes it off'), 'Paragraph:Ana walks the north wall', ''); await s.undo(); await is(n('in one undo'), 'Paragraph:Ana walks the north wall', 'link>https://harbor.example/a(b):walks')
      await s.click(0, 2); check(n('no bar with nothing selected'), await bar.isHidden()); await page.evaluate(() => document.addEventListener('keydown', e => { window.__k = !e.defaultPrevented })); await keys.press('Meta+k'); check(n('⌘K with nothing selected is left to the app'), await bar.isHidden() && await page.evaluate(() => window.__k) === true)
      id = await open('Ana', '- Ben', '## Cal', 'Dee'); await s.drag(0, 1, 2, 2); await keys.press('Meta+b'); await is(n('over many blocks'), 'Paragraph:Ana|Bullet:Ben|Heading:Cal|Paragraph:Dee', 'bold:na|bold:Ben|bold:Ca|', 'Paragraph 1,1>Heading 3,2'); await s.undo(); await is(n('in one undo'), 'Paragraph:Ana|Bullet:Ben|Heading:Cal|Paragraph:Dee', '|||')
      for (const [typed, words, looks] of [['a **b c** d', 'a b c d', 'bold:b c'], ['a __b__ d', 'a b d', 'bold:b'], ['*b* d', 'b d', 'italic:b'], ['a _b_ d', 'a b d', 'italic:b'], ['~~b~~.', 'b.', 'strike:b'], ['a `b*c*` d', 'a b*c* d', 'code:b*c*'], ['a [b c](https://x.example/y) d', 'a b c d', 'link>https://x.example/y:b c'], ['**a *b* c** d', 'a b c d', 'bold:a  bold+italic:b bold: c'], ['2 * 3 * 4', '2 * 3 * 4', ''], ['5*3*2', '5*3*2', ''], ['snake_case_name', 'snake_case_name', ''], ['/usr/*.ts and *.js', '/usr/*.ts and *.js', ''], ['[1](2)', '[1](2)', '']]) {
        id = await open(''); await s.block.first().click(); await keys.type(typed); if (await blocks(s).items() !== 'none') await keys.press('Escape'); await is(n('typed ' + typed), 'Paragraph:' + words, looks); await saved(id); await s.list(); await s.pane.locator('[data-page="' + id + '"]').click(); await s.block.first().waitFor(); await is(n('and read back'), 'Paragraph:' + words, looks) }
      id = await open(''); await s.block.first().click(); await keys.type('**hi**'); await s.undo(); await is(n('one undo gives back the signs'), 'Paragraph:**hi**', ''); check(n('which are saved as his own'), await saved(id) === '\\*\\*hi\\*\\*', texts(id))
      id = await open(''); await s.block.first().click(); await keys.type('so '); await keys.press('Meta+b'); await keys.type('very cold'); await keys.press('Meta+b'); await keys.type(' out'); await is(n('⌘B is for what is typed next'), 'Paragraph:so very cold out', 'bold:very cold'); await s.click(0, 5); await keys.type('X'); await is(n('and typing within goes on in it'), 'Paragraph:so veXry cold out', 'bold:veXry cold')
      await s.drag(0, 5, 0, 9); await keys.press('Enter'); await is(n('Return splits it'), 'Paragraph:so ve|Paragraph:cold out', 'bold:ve|bold:cold'); await keys.press('Backspace'); await is(n('and Backspace joins it'), 'Paragraph:so vecold out', 'bold:vecold')
      const md = '# Plan\n\nRead **this** and _that_, `x*y`, [here](https://a.example/b_c_d).\n\n1. One ~~two~~\n    - [ ] **Three**', shows = 'Heading-1:Plan|Paragraph:Read this and that, x*y, here.|Number:One two|›To-do:Three', looks = '|bold:this italic:that code:x*y link>https://a.example/b_c_d:here|strike:two|bold:Three'
      await open(''); await s.block.first().click(); await s.paste(md); await is(n('Markdown pasted'), shows, looks); await keys.press('Meta+a'); await keys.press('Meta+c'); const out = await page.evaluate(() => navigator.clipboard.readText()); check(n('and copied out'), out === '# Plan\nRead **this** and *that*, `x*y`, [here](https://a.example/b_c_d).\n1. One ~~two~~\n    - [ ] **Three**', out); await keys.press('Meta+v'); await is(n('and pasted here again'), shows, looks)
      const web = '<meta charset="utf-8"><style>b{}</style><h1 style="font-weight:700">Plan</h1><p>Read <b>this</b> and <span style="font-style:italic">that</span>, <code>x*y</code>, <a href="https://a.example/b_c_d" onclick="x()">here</a>.</p><ol><li><p>One <del>two</del></p><ul><li><input type="checkbox"> <strong>Three</strong></li></ul></li></ol><script>alert(1)</scr' + 'ipt><a href="javascript:alert(1)">plain</a>'
      const rich = async (html, plain) => { await page.evaluate(([html, plain]) => navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([html], { type: 'text/html' }), 'text/plain': new Blob([plain], { type: 'text/plain' }) })]), [html, plain]); await keys.press('Meta+v') }
      await open(''); await s.block.first().click(); await rich(web, 'Plan'); await is(n('a web page pasted'), shows + '|Paragraph:plain', looks + '|'); await s.undo(); await is(n('in one undo'), 'Paragraph:', '')
      await rich('<b style="font-weight:normal"><span style="font-weight:400">just words</span></b>', 'just words'); await is(n('words that only say they are not bold'), 'Paragraph:just words', '')
      await s.drag(0, 0, 0, 4); await s.paste('https://a.example/x'); await is(n('an address pasted over words is a link on them'), 'Paragraph:just words', 'link>https://a.example/x:just')
      await open('Run `lamp --check` now'); await s.drag(0, 4, 0, 16); await keys.press('Meta+c'); check(n('code alone is copied as it is'), await page.evaluate(() => navigator.clipboard.readText()) === 'lamp --check'); await s.close()
    })

    // The shapes Notion's own copies have, as other editors keep them from real ones: its Markdown drawn as HTML,
    // to-dos and callouts still as text, a line break as a line break, and its mark at the end.
    const NOTION = { html: `<meta charset='utf-8'><h1>Harbor plan</h1>
<h4>Small head</h4>
<p>Read <strong>this</strong> and <em>that <s>not this</s> <code>x*y</code></em>, <a href="https://www.notion.so/Rota-d4236da306b84f6199e4091705042d78?pvs=21">Rota</a>
on a second line with snake_case_name and 2 * 3 * 4</p>
<ul>
<li>Lamps
<ul>
<li>North <strong>wall</strong>
<ol>
<li>First</li>
<li>Second</li>
</ol>
</li>
<li>South</li>
</ul>
</li>
<li>Ropes</li>
</ul>
<ul><li>[ ]  Buy oil<ul><li>[x]  Ask <strong>Dee</strong></li><li>[ ] </li></ul></li></ul>
<ul><li><p>A toggle</p><p>What it holds</p></li>
</ul>
<blockquote><p>A quote</p><p>its second</p></blockquote>
<hr>
<pre><code class="language-jsx">fn main() {
    **println**!(&quot;Hi&quot;);
}</code></pre>
<p>&lt;aside&gt;
    💡 Mind the <strong>tide</strong></p>
<ul>
<li>twice a day</li>
</ul>
<p>&lt;/aside&gt;</p>
<p>!<a href="https://files.example/map.png">map.png</a></p>
<p>$$
    a_1 &lt; b
    $$</p>
<table>
<thead>
<tr>
<th>Name</th>
<th>Watch</th>
<th></th>
</tr>
</thead>
<tbody>
<tr>
<td>Ana</td>
<td><strong>First</strong> <a href="https://a.example/x">log</a></td>
<td>ok</td>
</tr>
<tr>
<td>Ben</td>
<td></td>
<td>a | b</td>
</tr>
</tbody>
</table>
<p>End</p>
<!-- notionvc: 0b0229d7-b98a-4e36-8a64-f944de21ef0e -->`,
      plain: '# Harbor plan\n\nEnd', shows: ['Heading-1:Harbor plan', 'Heading-3:Small head', 'Paragraph:Read this and that not this x*y, Rota\non a second line with snake_case_name and 2 * 3 * 4', 'Bullet:Lamps', '›Bullet:North wall', '››Number:First', '››Number:Second', '›Bullet:South', 'Bullet:Ropes', 'To-do:Buy oil', '›To-do✓:Ask Dee', '›To-do:', 'Bullet:A toggle', 'Paragraph:What it holds', 'Quote:A quote', 'Quote:its second', 'Divider:', 'Code:fn main() {\n    **println**!("Hi");\n}', 'Quote:💡 Mind the tide', 'Bullet:twice a day', 'Paragraph:map.png', 'Paragraph:$$\na_1 < b\n$$', 'Paragraph:Name | Watch | \nAna | First log | ok\nBen |  | a | b', 'Paragraph:End'] }
    // As another app writes the clipboard. The page's own way to write it takes the mark out.
    const clip = (page, html, plain) => page.evaluate(([html, plain]) => { document.addEventListener('copy', e => { e.clipboardData.setData('text/html', html); e.clipboardData.setData('text/plain', plain); e.preventDefault(); e.stopImmediatePropagation() }, { capture: true, once: true }); document.execCommand('copy') }, [html, plain])
    for (const [width, theme] of [[1440, 'midnight'], [390, 'fieldnotes'], [1440, 'fieldnotes'], [390, 'midnight']]) await part('from Notion ' + width + ' ' + theme, async () => {
      const s = await noted({ width, theme }), { page, is } = s, keys = page.keyboard, n = x => width + ' ' + theme + ' from Notion: ' + x, all = NOTION.shows.join('|')
      const open = async (...texts) => { const id = s.engine.write('Rota', ...texts); await s.list(); await s.pane.locator('[data-page="' + id + '"]').click(); await s.told('Saved'); return id }
      const paste = async (html, plain = 'plain') => { await clip(page, html, plain); await keys.press('Meta+v') }, mark = '<!-- notionvc: 1 -->'
      let id = await open(''); await s.block.first().click(); await paste(NOTION.html, NOTION.plain); check(n('every block, word and list'), await s.kinds() === all, (await s.kinds()).split('|').filter((x, i) => x !== all.split('|')[i]).slice(0, 4))
      const looks = await styles(s); check(n('with its styles and links'), ['bold:this', 'italic:that ', 'italic+strike:not this', 'italic+code:x*y', 'link>https://www.notion.so/Rota-d4236da306b84f6199e4091705042d78?pvs=21:Rota', 'bold:wall', 'bold:Dee', 'link>https://files.example/map.png:map.png', 'bold:Name', 'bold:Watch', 'bold:First', 'link>https://a.example/x:log'].every(x => looks.includes(x)), looks)
      await sound(n('pasted'), s); await s.title.evaluate(x => x.closest('main').scrollTop = 0); await s.shoot('notion-' + width + '-' + theme); await s.pane.locator('[data-page-block]').last().scrollIntoViewIfNeeded(); await s.shoot('notion-end-' + width + '-' + theme)
      await keys.press('Meta+s'); await page.waitForTimeout(100); await s.list(); await s.pane.locator('[data-page="' + id + '"]').click(); await s.block.first().waitFor(); check(n('saved and read back'), await s.kinds() === all && await styles(s) === looks, await s.kinds())
      await s.block.first().click(); await keys.press('Meta+a'); await keys.press('Meta+c'); await keys.press('Backspace'); await keys.press('Meta+v'); check(n('and copied here again'), await s.kinds() === all, await s.kinds())
      id = await open('One two'); await s.click(0, 4); await paste(NOTION.html, NOTION.plain); await s.undo(); await is(n('one undo takes it all back'), 'Paragraph:One two', 'Paragraph 1,4,4')
      await paste('<meta charset=\'utf-8\'>a <strong>b</strong> ' + mark, 'a **b** '); await is(n('a few words go in the line'), 'Paragraph:One a btwo'); await s.undo()
      await paste('<p>&lt;aside&gt; is a tag</p>\n<p>next</p>' + mark); await is(n('the same word in his text is his'), 'Paragraph:One <aside> is a tag|Paragraph:nexttwo'); await s.undo()
      await paste(mark, ''); await is(n('an empty copy does nothing'), 'Paragraph:One two')
      await s.close()
    })
    await part('a table too long', async () => {
      const s = await noted(), { page } = s, keys = page.keyboard, table = (rows, cell) => '<table>' + ('<tr>' + ('<td>' + cell + '</td>').repeat(10) + '</tr>').repeat(rows) + '</table>', tsv = (rows, cell) => (Array(10).fill(cell).join('\t') + '\n').repeat(rows)
      const wide = cell => '| a | b |\n|---|---|\n' + ('| ' + Array(5).fill(cell).join(' | ') + ' |\n').repeat(30000), bold = rows => ('<table>' + '<tr><td><b>a</b></td><td><i>a</i></td><td><b>a</b></td></tr>'.repeat(rows) + '</table>')
      const styledRows = rows => '<table>' + '<tr><td style="font-weight:700">cell</td><td><i>cell</i> <s>gone</s></td><td><code>c1</code></td><td><a href="https://a.example/b">link</a></td><td><b><i>both</i></b></td></tr>'.repeat(rows) + '</table>'
      const md = '| a | b |\n|---|---|\n' + ('| ' + Array(10).fill('cell 1').join(' | ') + ' |\n').repeat(3000), was = async () => (await s.kinds())
      const press = async (html, plain) => { if (html) await clip(page, html, plain); else await page.evaluate(x => navigator.clipboard.writeText(x), plain); const from = Date.now(); await keys.press('Meta+v'); await page.evaluate(() => 0); return Date.now() - from }
      await s.block.first().click(); await keys.press('End'); const before = await was()
      for (const [name, html, plain] of [['of 3,000 rows', table(3000, 'cell 1'), tsv(3000, 'cell 1')], ['of single letters', table(3000, 'a'), tsv(3000, 'a')], ['in Markdown', undefined, md], ['of 30,000 rows in Markdown', undefined, wide('cell **b**')], ['of 30,000 rows of signs', undefined, wide('-')], ['of 3,000 styled rows', styledRows(3000), tsv(3000, 'cell')], ['of 1,500 styled rows', styledRows(1500), tsv(1500, 'cell')], ['of 4,000 rows of one bold letter', bold(4000), tsv(4000, 'a')], ['of 5,000 short lines', undefined, 'a b\n'.repeat(5000)], ['of 30,000 lines', undefined, 'A line of words.\n'.repeat(30000)]]) {
        await keys.type('x'); await keys.press('Backspace')
        const took = await press(html, plain); console.log('  ' + name + ': ' + took + ' ms')
        check('a table ' + name + ' is refused at once', took < 1500 && await s.told('Nothing was pasted. This Page would be too long to save.') && await was() === before, took)
      }
      const took = await press(table(600, 'cell'), tsv(600, 'cell')); console.log('  that fits: ' + took + ' ms')
      check('one that fits is pasted', took < 3000 && (await was()).split('cell').length === 6001, took); await s.undo(); check('in one undo', await was() === before)
      for (const [name, html, plain, words] of [['Markdown', undefined, md.split('\n').slice(0, 720).join('\n'), 7180], ['styled rows', styledRows(780), tsv(780, 'cell'), 1560]]) {
        const took = await press(html, plain); console.log('  ' + name + ' that just fits: ' + took + ' ms'); const shown = (await was()).split('cell').length - 1; check(name + ' that just fits is pasted', shown === words, shown); await s.undo(); check(name + ' goes in one undo', await was() === before)
      }
      await keys.press('Enter'); await keys.type('```'); await press(table(1000, 'cell'), tsv(1000, 'cell')); check('code takes its plain text, which fits', (await was()).split('cell').length === 10001)
      await s.close()
    })
    await part('tables pasted', async () => {
      const s = await noted(), { page, is } = s, keys = page.keyboard, fresh = async () => { const id = s.engine.write('Rota', 'One'); await s.list(); await s.pane.locator('[data-page="' + id + '"]').click(); await s.told('Saved'); await s.block.first().click(); await keys.press('End') }
      const cells = '<table><caption>Watches</caption><tr><td><p>Ana</p><p>Bo</p></td><td>x<br>y</td></tr><tr><td>  </td><td></td></tr><tr><td><i>Cy</i></td><td>z</td></tr></table>'
      await fresh(); await clip(page, cells, 'Ana'); await keys.press('Meta+v'); await is('a table from a web page', 'Paragraph:OneWatches|Paragraph:Ana Bo | x y\nCy | z'); await s.undo(); await is('in one undo', 'Paragraph:One')
      await clip(page, '<table><tr><td>a</td><td>b</td></tr></table>', 'a\tb'); await keys.press('Meta+v'); await is('one alone is a block of its own', 'Paragraph:One|Paragraph:a | b')
      await fresh(); await clip(page, '<table><tr><td><h1>Big</h1><ul><li>item</li></ul></td><td>side</td></tr></table>', 'x'); await keys.press('Meta+v'); await is('one that only lays a page out keeps its blocks', 'Paragraph:One|Heading-1:Big|Bullet:item|Paragraph:side')
      await fresh(); await keys.press('Enter'); await s.paste('| Name | Watch |\n| :--- | ---: |\n| Ana | `a\\|b` **x** |\n| Ben | |\n\nafter | all\n---'); await is('and from Markdown', 'Paragraph:One|Paragraph:Name | Watch\nAna | a|b x\nBen ||Paragraph:after | all|Divider:', undefined); check('with its styles', /bold:Name/.test(await styles(s)) && /bold:x/.test(await styles(s)) && /code:a\|b/.test(await styles(s)), await styles(s)); await s.close()
    })

    for (const width of [1440, 390]) await part('kinds ' + width, async () => {
      const s = await noted({ width }), { page, is } = s, keys = page.keyboard, n = x => width + ' kind: ' + x, texts = id => s.engine.pages.get(id).at(-1).version.paragraphs.map(p => p.text), saved = async id => { await keys.press('Meta+s'); await page.waitForTimeout(80); return texts(id).join('|') }
      const open = async (...texts) => { const id = s.engine.write('Rota', ...texts); await s.list(); await s.pane.locator('[data-page="' + id + '"]').click(); await s.told('Saved'); return id }
      let id = await open('# One', '## Two', '### Three', 'Four'); const sizes = await s.block.evaluateAll(a => a.map(x => parseFloat(getComputedStyle(x).fontSize))); check(n('three sizes of heading, each larger than the text'), sizes.every((x, i) => !i || x < sizes[i - 1]) && (await s.pane.locator('[role=heading]').evaluateAll(a => a.map(x => x.ariaLevel).join())) === '1,2,3', sizes)
      id = await open(''); await s.block.first().click(); await keys.type('```'); await is(n('three backticks start code'), 'Code:', 'Code 1,0,0'); await s.undo(); await is(n('and one undo gives them back'), 'Paragraph:```', 'Paragraph 1,3,3'); await s.redo()
      await keys.type('- if **a**'); await keys.press('Enter'); await keys.press('Tab'); await keys.type('/b `c` 1. '); await keys.press('Enter'); await keys.type('d'); const code = '- if **a**\n\t/b `c` 1. \n\td'; await is(n('nothing typed in it is a sign, Return is a line as far in, and Tab a tab'), 'Code:' + code)
      check(n('saved between fences'), await saved(id) === '```\n' + code + '\n```', texts(id)); await keys.press('Meta+a'); await keys.press('Meta+b'); check(n('⌘B leaves code alone'), (await styles(s)) === '' && await s.pane.locator('[data-format-bar]').isHidden())
      await keys.press('Tab'); await is(n('Tab takes the lines selected in'), 'Code:' + code.replace(/^/gm, '\t')); await keys.press('Shift+Tab'); await is(n('and Shift Tab out'), 'Code:' + code); await keys.press('Meta+c'); check(n('copied, it is the code alone'), await page.evaluate(() => navigator.clipboard.readText()) === code)
      await keys.press('ArrowRight'); await s.paste('\n# x\n\n- y'); await is(n('and what is pasted in stays as it is'), 'Code:' + code + '\n# x\n\n- y'); for (let i = 0; i < 3; i++) await keys.press('Enter'); await is(n('Return after two empty lines at its end leaves it'), 'Code:' + code + '\n# x\n\n- y|Paragraph:', 'Paragraph 2,0,0'); await sound(n('code'), s)
      await keys.type('---'); await is(n('three dashes make a divider, and he goes on under it'), 'Code:' + code + '\n# x\n\n- y|Divider:|Paragraph:', 'Paragraph 3,0,0'); await s.undo(); check(n('one undo gives them back too'), (await s.kinds()).endsWith('|Paragraph:---')); await s.redo()
      await keys.type('on'); await keys.press('Meta+ArrowLeft'); await keys.press('ArrowLeft'); await keys.type('Q'); check(n('words typed on a divider go under it'), (await s.kinds()).endsWith('|Divider:|Paragraph:Q|Paragraph:on'), await s.kinds()); await s.undo(); check(n('in one undo'), (await s.kinds()).endsWith('|Divider:|Paragraph:on')); check(n('saved as Markdown'), (await saved(id)).endsWith('```|---|on'), texts(id))
      await keys.press('Backspace'); check(n('Backspace on one takes it away'), (await s.kinds()).endsWith('- y|Paragraph:|Paragraph:on'), await s.kinds())
      id = await open('Low', 'water'); await s.click(0, 3); await keys.type(' /div'); await keys.press('Enter'); await is(n('“/” puts one under words'), 'Paragraph:Low |Divider:|Paragraph:|Paragraph:water', 'Paragraph 3,0,0'); await s.undo(); await is(n('in one undo'), 'Paragraph:Low /div|Paragraph:water')
      id = await open('Low', '---', 'water'); await s.drag(0, 1, 2, 2); await keys.press('Backspace'); await is(n('a cut takes a divider within it'), 'Paragraph:Lter'); await s.undo(); await is(n('and undo brings it back'), 'Paragraph:Low|Divider:|Paragraph:water')
      const cdp = await page.context().newCDPSession(page); await s.block.nth(1).click(); await cdp.send('Input.imeSetComposition', { text: 'か', selectionStart: 1, selectionEnd: 1 }); await cdp.send('Input.insertText', { text: '缶' }); await is(n('words composed on a divider go under it'), 'Paragraph:Low|Divider:|Paragraph:缶|Paragraph:water'); await s.undo(); await is(n('in one undo'), 'Paragraph:Low|Divider:|Paragraph:water')
      const md = '# One\n\n### Three\n\n```js\nlet a = `b`\n\n  c()\n```\n\n---\n\nlast', shows = 'Heading-1:One|Heading-3:Three|Code:let a = `b`\n\n  c()|Divider:|Paragraph:last'
      id = await open(''); await s.block.first().click(); await s.paste(md); await is(n('Markdown pasted keeps them'), shows); check(n('with what the code is in'), (await saved(id)).includes('```js\nlet'), texts(id)); await keys.press('Meta+a'); await keys.press('Meta+c'); const out = await page.evaluate(() => navigator.clipboard.readText()); check(n('and copied out is Markdown again'), out === '# One\n### Three\n```js\nlet a = `b`\n\n  c()\n```\n---\nlast', out); await keys.press('Meta+v'); await is(n('and here again'), shows); check(n('with that too'), (await saved(id)).includes('```js\nlet'), texts(id))
      const web = '<h1>One</h1><h4>Three</h4><pre><code class="language-js">let a = `b`\n\n  c()\n</code></pre><hr><p>last</p>'; await keys.press('Meta+a'); await page.evaluate(html => navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([html], { type: 'text/html' }), 'text/plain': new Blob(['One'], { type: 'text/plain' }) })]), web); await keys.press('Meta+v'); await is(n('and so does a web page'), shows)
      await sound(n('all'), s); await s.close()
    })

    for (const width of [1440, 390]) await part('links ' + width, async () => {
      const s = await noted({ width }), { page, went } = s, keys = page.keyboard, n = x => width + ' link: ' + x, bar = s.pane.locator('[data-format-bar]'), link = s.pane.locator('[data-words] [role=link]')
      const open = async (...texts) => { const id = s.engine.write('Rota', ...texts); await s.list(); await s.pane.locator('[data-page="' + id + '"]').click(); await s.told('Saved'); return id }, said = () => went.splice(0).join(' '), text = id => s.engine.pages.get(id).at(-1).version.paragraphs.map(p => p.text).join('|')
      const other = s.engine.write('Lamp stores', 'Oil'); s.engine.write('Old lamps', 'x')
      let id = await open('See [the log](https://a.example/x?y=1#z), [Dee](mailto:dee@a.example), [the file](file:///etc/passwd), [run](javascript:alert(1)).')
      check(n('only a web or email address is a link'), await link.count() === 2 && /\[the file\]\(file:.*\[run\]\(javascript:/.test(await s.block.first().innerText()))
      for (const [i, to] of [[0, 'https://a.example/x?y=1#z'], [1, 'mailto:dee@a.example']]) { await link.nth(i).click(); await page.waitForTimeout(50); const got = said(); check(n('a press opens it once'), got === to, got) }
      check(n('and changes nothing'), text(id).startsWith('See [the log](https://a.example/x?y=1#z), [Dee]') && s.engine.pages.get(id).length === 1 && page.url().endsWith('index.html'))
      const words = await link.first().boundingBox(); await page.mouse.move(words.x + 2, words.y + 8); await page.mouse.down(); await page.mouse.move(words.x + words.width - 2, words.y + 8, { steps: 4 }); await page.mouse.up(); await page.waitForTimeout(50); check(n('a drag over it only selects'), said() === '')
      await s.click(0, 0)
      const tried = await page.evaluate(async () => { const a = document.querySelector('[data-words] [role=link]'); a.click(); a.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 })); return window.offlineVoyage.pages.follow(a.dataset.href) }); await page.waitForTimeout(50); check(n('a script opens nothing'), tried === false && said() === '', tried)
      await page.evaluate(() => { document.querySelector('[data-page-text]').addEventListener('click', () => { window.__other = window.offlineVoyage.pages.follow('https://evil.example/') }, { capture: true, once: true }) }); await link.first().click(); await page.waitForTimeout(50); { const got = said(); check(n('nor another address on his press'), !got.includes('evil') && await page.evaluate(() => window.__other) === false, got) }
      await page.mouse.move(2, 2); went.opens = false; await link.first().click(); check(n('one that will not open says so'), await s.told('Couldn’t open that link.')); went.opens = true; said()
      await page.mouse.move(2, 2); await page.waitForTimeout(500); check(n('and what a rest shows goes when the pointer leaves'), await bar.isHidden())
      await link.first().hover(); await bar.waitFor(); await bar.getByText('Edit').click(); await sound(n('edit'), s); await bar.locator('input').fill('b.example'); await keys.press('Enter'); check(n('Edit changes where it goes'), await link.first().getAttribute('data-href') === 'https://b.example')
      await s.click(0, 2); for (let i = 0; i < 4; i++) await keys.press('ArrowRight'); await keys.press('Meta+k'); await bar.getByText('Open').click(); await page.waitForTimeout(50); { const got = said(); check(n('⌘K in it can open it too'), got === 'https://b.example', got) }
      id = await open('Check the stores first'); await s.drag(0, 10, 0, 16); await keys.press('Meta+k'); await keys.type('lamp'); await bar.locator('[role=option]').first().waitFor(); check(n('a Page is found by its name'), (await bar.locator('[role=option]').allInnerTexts()).map(x => x.replace(/\s+/g, ' ')).join('|') === 'Lamp stores Page|Old lamps Page'); await sound(n('found'), s); await keys.press('Enter')
      await keys.press('Meta+s'); await page.waitForTimeout(100); check(n('and linked to by its own id'), text(id) === `Check the [stores](marlotte:page/${other}) first`, text(id))
      await s.click(0, 2); await link.first().hover(); await page.waitForFunction(() => /^Lamp stores/.test(document.querySelector('[data-format-bar]:not([hidden])')?.innerText)); await link.first().click(); await page.waitForFunction(() => document.querySelector('[aria-label="Page title"]')?.value === 'Lamp stores'); check(n('a press opens it here, and nothing outside'), said() === ''); await s.pane.locator('[data-back]').click(); await page.waitForFunction(() => document.querySelector('[aria-label="Page title"]')?.value === 'Rota'); check(n('and back leads back'), true)
      id = await open('The [charts](marlotte:voyage/harbor) and [gone](marlotte:voyage/none)'); await link.nth(1).click(); check(n('a Voyage that is gone says so'), await s.told('isn’t in Marlotte')); await page.mouse.move(2, 2); await link.first().click(); await page.waitForFunction(() => document.querySelector('section.pages').hidden && !document.querySelector('section.journey').hidden); check(n('a Voyage opens'), said() === ''); const e = await s.errors(); check(n('raises no error'), !e[0].length, e); await s.close()
    })

    // Saving by itself. The page's clock is moved on instead of waited for.
    const calls = s => s.engine.calls.filter(c => c[0] === 'save'), later = (s, seconds) => s.page.clock.fastForward(seconds * 1000)
    const opened = async (options = {}) => {
      const engine = pagesEngine(), id = engine.write('Rota', 'Ana'), s = await visit({ engine, ...options })
      await s.page.clock.install(); await s.list(); await s.pane.locator('[data-page]').click(); await s.told('Saved')
      await s.block.first().click(); await s.page.keyboard.press('End')
      return Object.assign(s, { id, texts: () => engine.pages.get(id).map(x => x.version.paragraphs.map(p => p.text).join('|')) })
    }
    const said = (s, text) => s.page.waitForFunction(t => document.querySelector('section.pages [role=status]')?.textContent === t, text).then(() => true, () => false)

    // A Page two people write. First mate saves in the Engine, and the clock is moved on to when it is asked what is new.
    const shared = async (texts, options = {}) => {
      const engine = pagesEngine(), id = engine.write('Rota', ...texts), s = await visit({ engine, ...options })
      await s.page.clock.install(); await s.list(); await s.pane.locator('[data-page]').first().click(); await s.told('Saved')
      const drawn = () => s.block.evaluateAll(a => a.map(x => x.textContent).join('|'))
      const drafts = () => { const at = path.join(s.hostDir, 'page-drafts-v1'); return fs.existsSync(at) ? fs.readdirSync(at).filter(f => f.endsWith('.json')).map(f => JSON.parse(fs.readFileSync(path.join(at, f), 'utf8')).draft) : [] }
      return Object.assign(s, { id, drawn, drafts, 
        // As when First mate's session in this app has just saved a Page.
        changed: () => s.page.evaluate(id => window.__heard['pages-changed'].forEach(fn => fn({}, id)), id),
        look: async () => { await s.changed(); await s.page.waitForTimeout(100); await later(s, 1.1); await s.page.waitForTimeout(100) },
        mate: change => { const said = engine.mate(id, p => ({ title: p.title, paragraphs: change(p.paragraphs) ?? p.paragraphs })); if (said.state !== 'saved') throw Error('First mate: ' + JSON.stringify(said)) },
        texts: () => engine.pages.get(id).at(-1).version.paragraphs.map(p => p.text).join('|'),
        by: () => s.pane.locator('[data-by]').evaluateAll(a => a.map(x => x.dataset.by + ':' + x.querySelector('[data-words]').textContent).join('|')) })
    }
    const set = (i, text) => all => { all[i].text = text }
    // The open Page, as First mate saves it.
    const written = async s => { const change = fn => s.engine.mate(s.at0, p => { const all = fn(p.paragraphs); return { title: p.title, paragraphs: all ?? p.paragraphs } })
      s.drawn = () => s.block.evaluateAll(a => a.map(x => x.textContent).join('|'))
      s.mate = async fn => { const n = s.stored().length; change(fn); await s.page.evaluate(id => window.__heard['pages-changed'].forEach(fn => fn({}, id)), s.at0); for (let i = 0; i < 100 && await s.block.count() !== s.stored().length; i++) await s.page.waitForTimeout(50); check('First mate’s change is in the Page', await s.block.count() === s.stored().length && n !== s.stored().length) }
      return s }
    await part('what he selected changes', async () => {
      const s = await noted({ mate: true }), { page } = s, keys = page.keyboard, talk = page.locator('[data-beside]'), tag = talk.locator('[data-own-about]'), field = talk.locator('textarea')
      const quoted = () => tag.innerText().then(x => x.replace(/\s+/g, ' ').trim()), sent = () => page.evaluate(() => window.__press.own.filter(r => r.action === 'send')), box = () => page.evaluate(() => window.__press.box?.about?.passage)
      const held = () => s.block.evaluateAll(a => a.flatMap((x, i) => x.parentElement.dataset.held ? [i] : []).join()), shift = async (i, j) => { await s.click(i, 1); await keys.down('Shift'); await s.click(j, 1); await keys.up('Shift') }
      const send = async words => { const n = (await sent()).length; await field.click(); await keys.type(words); await keys.press('Enter'); await page.waitForFunction(n => window.__press.own.filter(r => r.action === 'send').length > n, n); return (await sent()).at(-1) }
      // Every message's words are the ones its revision has in its blocks.
      const agrees = p => { const v = s.engine.pages.get(s.at0)[p.revision - 1]?.version; return !!v && p.blocks.map(id => v.paragraphs.find(x => x.id === id)?.text).join('\n') }
      await shift(2, 3); await keys.press('Shift+Meta+j'); await field.waitFor(); await s.click(2, 4); await keys.type(' CHANGED'); check('what is shown changes with the block', await quoted() === 'Page Harbor notes · 2 blocks Rope CHANGED Lamp oil', await quoted())
      let { about } = await send('Enough?'); check('its words, blocks and revision belong together', about.passage.text === '- Rope CHANGED\n- Lamp oil' && agrees(about.passage) === about.passage.text && !about.passage.behind, about)
      await s.click(1, 0); for (let i = 0; i < 5; i++) await keys.press('Shift+ArrowRight'); await keys.press('Shift+Meta+j'); await s.click(1, 0); await keys.type('All '); check('some words keep to themselves', await quoted() === 'Page Harbor notes Buoys', await quoted())
      await s.click(1, 6); await keys.type('xx'); check('and change with what is written in them', await quoted() === 'Page Harbor notes Buxxoys', await quoted())
      ;({ about } = await send('Which?')); check('they are in the revision named', about.passage.text === 'Buxxoys' && about.passage.words && agrees(about.passage).includes('All Buxxoys are'), about)
      await s.click(6, 1); await keys.press('Escape'); await keys.press('Shift+Meta+j'); await s.click(6, 1); await keys.press('Escape'); await keys.press('Backspace'); check('it says when they are gone', await quoted() === 'Page Harbor notes What you selected is gone', await quoted()); await s.shoot('discuss-gone')
      ;({ about } = await send('Still?')); check('and then only the Page goes', about.id === s.at0 && !about.passage, about)
      // A command takes nothing with it. A path is his words.
      await page.evaluate(() => { window.__press.commands = [{ name: 'compact' }]; window.__press.say([{ id: 'i1', at: new Date().toISOString(), rev: 2, kind: 'role', text: 'Ready when you are.' }]) }); await shift(2, 3); await keys.press('Shift+Meta+j'); await keys.type('/src/app.ts does this too'); check('words that start with a path keep what he selected', !(await quoted()).includes('goes without') && (await quoted()).includes('Rope'), await quoted())
      await keys.press('Meta+a'); await keys.type('/compact now'); check('a command says it goes alone, before it is sent', (await quoted()).includes('/compact goes without this'), await quoted()); await s.shoot('discuss-command')
      const alone = await send(''); check('goes alone', !alone.about, alone); check('and leaves what he selected for the next', await quoted() === 'Page Harbor notes · 2 blocks Rope CHANGED Lamp oil', await quoted()); await s.close()
    })
    await part('what he selected is split, joined and written around', async () => {
      const s = await written(await noted({ mate: true })), { page } = s, keys = page.keyboard, tag = page.locator('[data-beside] [data-own-about]'), quoted = () => tag.innerText().then(x => x.replace(/\s+/g, ' ').trim().replace('Page Harbor notes ', '')), is = async (name, want) => check(name, await quoted() === want, await quoted())
      // “out” in “Buoys are out along the north wall, …”.
      await s.click(1, 10); for (let i = 0; i < 3; i++) await keys.press('Shift+ArrowRight'); await keys.press('Shift+Meta+j'); await tag.waitFor(); await is('one word', 'out')
      await s.mate(a => { a[1].text = 'About now, all of them are out there, past the wall'; a.push({ id: null, text: 'Hers' }) }); await is('written anew on both sides, it is still that word', 'out'); const at = (await s.block.nth(1).textContent()).indexOf(' out ') + 1
      await s.click(1, at + 1); await keys.press('Enter'); await is('Return in it keeps both halves', 'o ut'); await keys.press('Backspace'); await is('and joined again it is whole', 'out')
      await s.click(1, 0); await keys.press('Backspace'); await is('joined to the block above, it is still there', 'out'); await s.undo(); await is('and back', 'out')
      // Whole blocks.
      await s.click(2, 1); await keys.down('Shift'); await s.click(3, 1); await keys.up('Shift'); await keys.press('Shift+Meta+j'); await is('two blocks', '· 2 blocks Rope Lamp oil')
      await s.click(3, 4); await keys.press('Enter'); await is('Return in one of them keeps all of it', '· 3 blocks Rope Lamp oil'); await s.undo(); await is('and undo too', '· 2 blocks Rope Lamp oil')
      await s.click(4, 0); await keys.press('Backspace'); await keys.press('Backspace'); check('one joined to them isn’t selected', await s.block.nth(3).textContent() === 'Lamp oilCount the lamps' && !(await quoted()).includes('Count'), [await s.block.allTextContents(), await quoted()]); await s.close()
    })
    await part('Turn into while First mate writes', async () => {
      const s = await written(await noted()), { page } = s, keys = page.keyboard, bar = s.pane.locator('[data-format-bar]'), was = await s.drawn(), n = s.stored().length
      await s.click(2, 1); await keys.down('Shift'); await s.click(3, 1); await keys.up('Shift'); await bar.getByRole('button', { name: 'Turn into' }).click(); const code = page.getByRole('menuitemradio', { name: 'Code' }); await code.waitFor()
      s.engine.mate(s.at0, p => ({ title: p.title, paragraphs: [{ id: null, text: 'Hers' }, { id: null, text: 'Hers too' }, ...p.paragraphs] })); await page.evaluate(id => window.__heard['pages-changed'].forEach(fn => fn({}, id)), s.at0); await page.waitForTimeout(400)
      check('her change waits while the menu is open', s.stored().length === n + 2 && await s.drawn() === was, await s.drawn()); await code.click()
      for (let i = 0; i < 100 && await s.block.count() < n + 1; i++) await page.waitForTimeout(50)
      const kinds = (await s.kinds()).split('|'); check('only the blocks he selected are turned', kinds.filter(x => x.startsWith('Code')).join().replace(/^Code:/, '').includes('Rope') && !kinds.some(x => x.startsWith('Code') && !/Rope|Lamp oil/.test(x)), kinds); await s.close()
    })
    await part('an untitled Page, discussed', async () => {
      const s = await visit({ mate: true }), { page } = s, keys = page.keyboard, tag = page.locator('[data-beside] [data-own-about]'); await s.list(); await s.pane.getByRole('button', { name: 'New Page' }).click(); await s.block.first().click(); await keys.type('Rope'); await keys.press('Shift+Meta+j'); await tag.waitFor(); await page.waitForTimeout(500)
      check('it is saved at Discuss, with the title it shows', s.engine.pages.size === 1 && [...s.engine.pages.values()][0].at(-1).version.title === 'New Page' && await s.title.inputValue() === 'New Page', [s.engine.pages.size, await s.title.inputValue(), await s.pane.innerText()]); await s.close()
    })
    await part('selected while First mate writes', async () => {
      const s = await written(await noted()), { page } = s, keys = page.keyboard, held = () => s.block.evaluateAll(a => a.flatMap((x, i) => x.parentElement.dataset.held ? [x.textContent] : []).join())
      const shift = async (i, j) => { await s.click(i, 1); await keys.down('Shift'); await s.click(j, 1); await keys.up('Shift') }, has = async (name, want) => check(name, await held() === want, await held()), all = s.drawn
      await shift(2, 4); await s.mate(a => { a.splice(4, 1) }); await has('the last one goes, and the rest stay selected', 'Rope,Lamp oil'); let was = await all(); await keys.press('Backspace'); check('and Backspace takes only those', await all() === was.replace('|Rope|Lamp oil', ''), await all()); await s.undo(); await page.keyboard.press('Meta+s'); await s.told('Saved')
      await shift(2, 3); await s.mate(a => { a.splice(2, 1) }); await has('so when the first one goes', 'Lamp oil'); was = await all(); await keys.press('Backspace'); check('nothing else changes', await all() === was.replace('|Lamp oil', ''), await all()); await s.undo(); await page.keyboard.press('Meta+s'); await s.told('Saved')
      await shift(1, 3); await s.mate(a => { a.splice(2, 0, { id: null, text: 'Hers' }) }); check('what she adds among them isn’t selected', !(await held()).includes('Hers') && !!(await held()), await held()); const kept = (await held()).split(','); was = await all(); await keys.press('Backspace')
      check('so it stays', await all() === was.split('|').filter(x => !kept.includes(x)).join('|'), await all()); await s.undo(); await page.keyboard.press('Meta+s'); await s.told('Saved')
      await shift(1, 1); await keys.press('Escape'); await keys.press('Escape'); await s.click(0, 1); await keys.press('Escape'); await s.mate(a => { a.splice(0, 1) }); was = await all(); await keys.press('Backspace'); await keys.type('x'); check('with all of it gone, keys do nothing', await all() === was, [was, await all()]); await s.close()
    })
    await part('every way to delete', async () => {
      for (const key of ['Backspace', 'Delete', 'Alt+Backspace', 'Meta+Backspace', 'Alt+Delete', 'deleteBackward', 'deleteForward', 'deleteToEndOfParagraph', 'deleteWordBackward']) {
        const s = await noted(), { page } = s, cdp = await page.context().newCDPSession(page); await s.click(2, 2); await page.keyboard.down('Shift'); await s.click(3, 2); await page.keyboard.up('Shift')
        if (key.startsWith('delete')) await cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', commands: [key] }); else await page.keyboard.press(key)
        await s.is(key + ' takes the blocks selected, and nothing else', SHOWN.toSpliced(2, 2)); await s.close()
      }
    })
    await part('a new Page, before and after a restart', async () => {
      const s = await visit({ mate: true }), { page } = s, keys = page.keyboard, tag = page.locator('[data-beside] [data-own-about]'); await s.list(); await s.pane.getByRole('button', { name: 'New Page' }).click(); await s.title.fill('Tides'); await s.block.first().click(); await keys.type('Rope'); await keys.press('Escape'); await keys.press('Shift+Meta+j'); await tag.waitFor()
      const kept = () => page.evaluate(() => window.__press.box?.about); await page.waitForFunction(() => window.__press.box?.about?.passage?.revision); const about = await kept(), at = s.engine.pages.get(about.id)?.[about.passage.revision - 1]?.version
      check('it is saved first, and what is kept of the message names that revision', at?.paragraphs.find(p => p.id === about.passage.blocks[0])?.text === 'Rope' && about.passage.text === 'Rope', about)
      s.engine.off = true; await s.block.first().click(); await keys.press('End'); await keys.type(' two'); await page.waitForFunction(() => window.__press.box?.about?.passage?.text === 'Rope two'); check('words no revision has are never named as one', !(await kept()).passage.revision && (await kept()).passage.behind, await kept()); await s.close()
    })
    for (const width of [1440, 390]) await part('two writers, he only reads ' + width, async () => {
      const s = await shared(Array.from({ length: 60 }, (_, i) => 'Line ' + i), { width }), n = name => `${width} First mate saves: ${name}`, main = s.page.locator('main')
      await s.block.nth(30).click(); await s.page.keyboard.press('Meta+ArrowLeft'); for (let i = 0; i < 4; i++) await s.page.keyboard.press('ArrowRight')
      const top = () => s.page.evaluate(() => { const r = getSelection().getRangeAt(0).getBoundingClientRect(); return Math.round(r.top) }), was = await top(), at = await s.at()
      s.mate(all => { all[31].text = 'Hers'; all.splice(2, 0, { id: null, text: 'New at the top\nand two lines' }); all.splice(50, 3) })
      await s.look()
      check(n('it is in the open Page'), await s.drawn() === s.texts(), [await s.drawn(), s.texts()])
      check(n('his caret is by the same letter'), await s.at() === at.replace('31', '32'), [at, await s.at()])
      check(n('and nothing under it moved'), Math.abs(await top() - was) <= 1, [was, await top()])
      check(n('the changed blocks say who'), await s.by() === 'First mate:New at the top\nand two lines|First mate:Hers', await s.by())
      check(n('so does the corner'), await s.told('First mate changed this Page')); await s.shoot('shared-' + width)
      const { past } = await s.page.evaluate(() => ({ past: document.querySelectorAll('[data-fresh]').length })); check(n('only those are marked'), past === 2, past)
      await later(s, 9); check(n('and it all goes quiet again'), !await s.by() && await said(s, 'Saved') && !await s.pane.locator('[data-fresh]').count())
      check(n('nothing was sent or kept for it'), !calls(s).length && !s.drafts().length, [calls(s).length, s.drafts()])
      await s.page.keyboard.type('!'); await s.kept(); await later(s, 11); await s.page.waitForTimeout(100); check(n('what he writes next is saved on top'), s.texts().split('|')[31] === 'Line! 30' && s.texts().includes('Hers'), s.texts()); await s.close()
    })
    await part('two writers, different blocks', async () => {
      const s = await shared(['One', 'Two', 'Three']), { page } = s, keys = page.keyboard
      await s.block.first().click(); await keys.press('End'); await keys.type(' mine'); s.mate(set(2, 'Three hers')); await s.look(); await keys.type(' too')
      check('both are there, and he types on', await s.drawn() === 'One mine too|Two|Three hers' && await s.at() === 'Paragraph 1,12,12', [await s.drawn(), await s.at()])
      await s.kept(); check('and on this Mac, as one draft of the new revision', s.drafts().length === 1 && s.drafts()[0].base === 2 && s.drafts()[0].parts.map(p => p.text).join('|') === 'One mine too|Two|Three hers', s.drafts())
      await later(s, 11); await page.waitForTimeout(100); check('they save together, by themselves', s.texts() === 'One mine too|Two|Three hers' && await said(s, 'Saved') && !s.drafts().length, [s.texts(), await s.pane.locator('[role=status]').innerText()])
      await keys.press('Meta+z'); await keys.press('Meta+z'); check('undo takes back only his', await s.drawn() === 'One|Two|Three hers', await s.drawn())
      await keys.press('Meta+Shift+z'); await keys.press('Meta+Shift+z'); check('and redo puts it back', await s.drawn() === 'One mine too|Two|Three hers', await s.drawn()); await s.close()
    })
    await part('two writers, one block', async () => {
      const s = await shared(['One', 'Two']), keys = s.page.keyboard
      await s.block.first().click(); await keys.press('End'); await keys.type(' mine'); s.mate(set(0, 'One hers')); await s.look()
      check('his words are not touched', await s.drawn() === 'One mine|Two', await s.drawn()); await later(s, 11); await s.told('First mate saved this Page after you began')
      check('the save finds it, and he can compare', await s.press.innerText() === 'Compare versions' && s.texts() === 'One hers|Two', s.texts())
      await s.press.click(); const both = await s.pane.locator('article').allInnerTexts(); check('with both texts', /One mine/.test(both[0]) && /One hers/.test(both[1]), both)
      await s.look(); check('which stay while he chooses', await s.pane.locator('article').count() === 2)
      await s.pane.locator('[data-mine]').click(); await s.told('Saved'); check('and neither is lost', s.texts() === 'One mine|Two' && s.drafts().some(d => d.parts[0].text === 'One hers'), s.drafts()); await s.close()
    })
    await part('two writers, blocks taken out and moved', async () => {
      const cases = {
        'hers goes, his stays': [all => { all.splice(1, 1) }, async s => { await s.block.nth(0).click(); await s.page.keyboard.press('End'); await s.page.keyboard.type('!') }, 'One!|Three|Four'],
        'she moves the block he writes in': [all => { all.unshift(...all.splice(2, 1)) }, async s => { await s.block.nth(2).click(); await s.page.keyboard.press('End'); await s.page.keyboard.type('!') }, 'Three!|One|Two|Four'],
        'he moves one she writes in': [set(0, 'One hers'), async s => { await s.block.nth(0).click(); await s.page.keyboard.press('Meta+Shift+ArrowDown') }, 'Two|One hers|Three|Four'],
        'he splits one, she adds after it': [all => { all.splice(1, 0, { id: null, text: 'Hers' }) }, async s => { await s.block.nth(0).click(); await s.page.keyboard.press('Home'); await s.page.keyboard.press('ArrowRight'); await s.page.keyboard.press('Enter') }, 'O|ne|Hers|Two|Three|Four'],
        'she takes out the one he writes in': [all => { all.splice(1, 1) }, async s => { await s.block.nth(1).click(); await s.page.keyboard.press('End'); await s.page.keyboard.type('!') }],
        'he takes out the one she writes in': [set(1, 'Two hers'), async s => { await s.block.nth(1).click({ clickCount: 3 }); await s.page.keyboard.press('Backspace'); await s.page.keyboard.press('Backspace') }],
        'both move some': [all => { all.unshift(...all.splice(3, 1)) }, async s => { await s.block.nth(0).click(); await s.page.keyboard.press('Meta+Shift+ArrowDown') }],
      }
      for (const [name, [hers, his, want]] of Object.entries(cases)) for (const first of ['asked', 'saved']) {
        const s = await shared(['One', 'Two', 'Three', 'Four']); await his(s); const own = await s.drawn(); s.mate(hers); const theirs = s.texts()
        // Heard of before the save, or found out by it.
        if (first === 'asked') await s.look(); else { await s.page.keyboard.press('Meta+s'); await s.page.waitForTimeout(150) }
        const n = `${name}, ${first} first: `
        if (want) { check(n + 'joined', await s.drawn() === want, await s.drawn()); await later(s, 12); await s.page.waitForTimeout(150); check(n + 'and saved', s.texts() === want && await said(s, 'Saved') && !s.drafts().length, [s.texts(), await s.pane.locator('[role=status]').innerText(), s.drafts().length]) }
        else { check(n + 'his text is as he left it', await s.drawn() === own, await s.drawn()); await later(s, 12); await s.page.waitForTimeout(150); check(n + 'and he is asked', await s.press.innerText() === 'Compare versions' && s.texts() === theirs, s.texts()) }
        await s.close()
      }
    })
    await part('two writers, while he is busy', async () => {
      let s = await shared(['One', 'Two']), keys = s.page.keyboard
      // His save is on its way as hers lands, and he types on.
      let go; s.engine.during = () => new Promise(done => { go = done }); await s.block.first().click(); await keys.press('End'); await keys.type(' a'); await s.page.keyboard.press('Meta+s'); await s.page.waitForTimeout(80)
      s.engine.during = undefined; s.mate(set(1, 'Two hers')); await keys.type('b'); await s.look(); check('a save under way is left alone', await s.drawn() === 'One ab|Two', await s.drawn()); go(); await s.page.waitForTimeout(200); await keys.type('c')
      check('its answer joins them, with what he wrote since', await s.drawn() === 'One abc|Two hers', await s.drawn()); await s.kept(); await later(s, 12); await s.page.waitForTimeout(150); check('and it all saves', s.texts() === 'One abc|Two hers' && !s.drafts().length, s.texts()); await s.close()
      s = await shared(['One', 'Two']); keys = s.page.keyboard; await s.block.first().click(); await keys.press('End'); await keys.press('Enter'); await keys.type('/'); s.mate(set(1, 'Two hers')); await s.look()
      check('a menu he has open stays', await s.pane.locator('[data-block-menu]').count() === 1 && await s.drawn() === 'One|/|Two', await s.drawn()); await keys.press('Escape'); await s.look(); check('and it comes in after', await s.drawn() === 'One|/|Two hers', await s.drawn()); await s.close()
      s = await shared(['One', 'Two']); const cdp = await s.page.context().newCDPSession(s.page); await s.block.first().click(); await s.page.keyboard.press('End'); await cdp.send('Input.imeSetComposition', { text: 'か', selectionStart: 1, selectionEnd: 1 }); s.mate(set(1, 'Two hers')); await s.look()
      check('a word being composed is not broken off', await s.drawn() === 'Oneか|Two', await s.drawn()); await cdp.send('Input.insertText', { text: '缶' }); await s.look(); check('and is there with hers after', await s.drawn() === 'One缶|Two hers', await s.drawn()); await s.close()
      // Killed before it is saved, both are on this Mac.
      s = await shared(['One', 'Two']); await s.block.first().click(); await s.page.keyboard.press('End'); await s.page.keyboard.type('!'); await s.kept(); s.mate(set(1, 'Two hers')); await s.look(); const kept = s.drafts(); check('at once on this Mac', kept.length === 1 && kept[0].base === 2 && kept[0].parts.map(p => p.text).join('|') === 'One!|Two hers', kept); await s.close()
    })
    // A script, once a conflict over one block has been found, with no act of his since.
    await part('two writers, a script and one block', async () => {
      const s = await shared(['One', 'Two']); await s.block.first().click(); await s.page.keyboard.press('End'); await s.page.keyboard.type(' mine'); s.mate(set(0, 'One hers')); await later(s, 12); await s.told('First mate saved this Page after you began')
      const got = await s.page.evaluate(async () => { const e = document.querySelector('[data-page-editor]'), [page] = e.dataset.page.split(':'), P = window.offlineVoyage.pages
        const parts = [...e.querySelectorAll('[data-page-block]')].map(b => ({ key: b.dataset.pageBlock, id: b.dataset.paragraph || null, text: b.querySelector('[data-words]').textContent })), d = { id: e.dataset.pageEditor, page, base: 2, title: 'Rota', parts }
        const kept = await P.keep(d, 1), moved = e.dataset.page; e.dataset.page = page + ':2'; P.joined(d); const said = [kept.state, (await P.save(d)).state, (await P.save({ ...d, base: 1 })).state]; e.dataset.page = moved; return said })
      check('can’t settle it for him', got.join() === 'stale,unsent,unsent' && s.texts() === 'One hers|Two' && s.drafts()[0].parts[0].text === 'One mine', [got, s.texts()])
      await s.press.click(); await s.pane.locator('[data-mine]').click(); await s.told('Saved'); check('and he still can', s.texts() === 'One mine|Two', s.texts()); await s.close()
    })
    // He leaves at each moment around a join. Only words that clash wait for him.
    for (const when of ['before it is heard of', 'as it is joined', 'once it is joined', 'as he presses ⌘S', 'having typed on', 'with the Engine away']) await part('two writers, he leaves ' + when, async () => {
      const s = await shared(['One', 'Two', 'Three']), keys = s.page.keyboard; await s.block.first().click(); await keys.press('End'); await keys.type(' mine'); s.mate(set(1, 'Two hers')); let want = 'One mine|Two hers|Three'
      if (when === 'as it is joined') await s.changed()
      if (when === 'once it is joined') await s.look()
      if (when === 'as he presses ⌘S') await keys.press('Meta+s')
      if (when === 'having typed on') { let go; s.engine.during = () => new Promise(done => { go = done }); await keys.press('Meta+s'); await s.page.waitForTimeout(80); await keys.type(' too'); want = 'One mine too|Two hers|Three'; await s.pane.locator('[data-back]').click(); s.engine.during = undefined; go() }
      else { if (when === 'with the Engine away') s.engine.off = true; await s.pane.locator('[data-back]').click() }
      await s.page.waitForTimeout(150); for (let i = 0; i < 4; i++) { await later(s, 3); await s.page.waitForTimeout(120) }
      if (s.engine.off) { check(when + ': on this Mac till then', s.drafts().length === 1); s.engine.off = false; for (let i = 0; i < 6; i++) { await later(s, 60); await s.page.waitForTimeout(120) } }
      check(when + ': it is joined and saved without him', s.texts() === want && !s.drafts().length, [s.texts(), s.drafts()]); check(when + ': the list says so', !await s.pane.locator('[data-draft]').count(), await s.rows())
      await s.pane.locator('[data-page]').first().click(); await s.block.first().waitFor(); check(when + ': and it is there', await s.drawn() === want, await s.drawn()); const e = await s.errors(); check(when + ': no error', !e[0].length && !e[1], e); await s.close()
    })
    await part('who saved the other version', async () => {
      for (const [by, why, column] of [['agent:first-mate@example', 'First mate saved this Page after you began.', 'Written by First mate'], ['person:owner', 'You saved another version of this Page after you began.', 'Also written by you'], [undefined, 'This Page was saved somewhere else after you began.', 'Saved somewhere else']]) {
        const s = await shared(['One', 'Two']); await s.block.first().click(); await s.page.keyboard.press('End'); await s.page.keyboard.type(' mine'); s.engine.edit(s.id, 'Rota', 'One hers', 'Two'); s.engine.pages.get(s.id).at(-1).saved_by = by
        await s.page.keyboard.press('Meta+s'); check(`${by}: the bar says so`, await s.told('Not saved. ' + why)); await s.press.click(); await s.page.waitForSelector('[data-page-versions]')
        const words = async () => [await s.pane.locator('[data-why]').innerText(), await s.pane.locator('[data-wrote]').innerText()]; check(`${by}: so do both versions`, (await words()).join('|') === [why, column].join('|'), await words()); const { hostDir, engine } = s; await s.close()
        // The app opens again, where nothing has said yet who it was.
        const again = await visit({ engine, hostDir }); await again.list(); await again.pane.locator('[data-draft]').first().click(); check(`${by}: and when it is opened again`, await again.told('Not saved. ' + why)); await again.close()
      }
    })
    await part('two writers, he leaves a clash', async () => {
      const s = await shared(['One', 'Two']); await s.block.first().click(); await s.page.keyboard.press('End'); await s.page.keyboard.type(' mine'); s.mate(set(0, 'One hers')); await s.pane.locator('[data-back]').click(); for (let i = 0; i < 4; i++) { await later(s, 20); await s.page.waitForTimeout(120) }
      check('it waits for him, with both', s.texts() === 'One hers|Two' && s.drafts().length === 1 && s.drafts()[0].parts[0].text === 'One mine', [s.texts(), s.drafts()]); await s.pane.locator('[data-draft]').first().click(); check('and he is asked', await s.press.innerText() === 'Compare versions' || await s.pane.locator('[data-mine]').count() === 1)
      if (await s.press.innerText() === 'Compare versions') await s.press.click(); await s.pane.getByText('Written by First mate').waitFor().catch(() => {}); check('and each version says who wrote it', (await s.pane.locator('[data-choices] small').allInnerTexts()).join('|') === 'Written by you|Written by First mate', await s.pane.innerText()); await s.close()
    })
    await part('opened again, more than go at once', async () => {
      const engine = pagesEngine(), first = await visit({ engine }), { page, pane } = first, keys = page.keyboard; engine.off = true
      await page.clock.install()
      for (let i = 0; i < 40; i++) { await first.list(); await pane.locator('[data-new-page]').click(); await first.title.waitFor(); await keys.type('Page ' + i); await first.block.first().click(); await keys.type('Words ' + i); await later(first, 1); await page.waitForFunction(() => document.querySelector('[data-page-editor]')?.dataset.draft === 'kept')}
      await first.close(); engine.off = false
      const s = await visit({ engine, hostDir: first.hostDir }), left = () => fs.readdirSync(path.join(s.hostDir, 'page-drafts-v1')).length
      await s.page.clock.install(); for (let i = 0; i < 120 && left(); i++) { await later(s, 11); await s.page.waitForTimeout(60) }
      const all = [...engine.pages.values()].map(v => v.length + v[0].version.title).sort().join()
      check('forty drafts are all saved in time, once each', !left() && all === Array.from({ length: 40 }, (_, i) => '1Page ' + i).sort().join(), [left(), all])
      const e = await s.errors(); check('forty drafts raise no error', !e[0].length && !e[1], e); await s.close()
    })
    // The window is gone at once, with no chance to save, and another opens on the same Mac.
    for (const when of ['a new Page', 'an edit', 'a join', 'two that clash', 'a save with no answer', 'the Engine away', 'opened first', 'a script'] ) await part('opened again, ' + when, async () => {
      let s = await shared(['One', 'Two']); const { engine, hostDir, id } = s, keys = s.page.keyboard, texts = () => [...engine.pages.values()].map(v => v.at(-1).version.paragraphs.map(p => p.text).join('|')).join(' + '), n = x => 'opened again, ' + when + ': ' + x
      if (when === 'a new Page') { await s.list(); await s.pane.locator('[data-new-page]').click(); await s.title.waitFor(); await keys.type('Plan'); await s.block.first().click(); await keys.type('Mine') }
      else { await s.block.first().click(); await keys.press('End'); await keys.type(' mine') }
      if (when === 'a join') s.mate(set(1, 'Two hers')); if (when === 'two that clash') s.mate(set(0, 'One hers'))
      await later(s, 2); await s.kept()
      if (when === 'a save with no answer') { engine.lose = 'reply'; await keys.press('Meta+s'); await s.page.waitForTimeout(150) }
      if (when === 'a script') { const got = await s.page.evaluate(async () => { const P = window.offlineVoyage.pages, [d] = (await P.list()).drafts, { draft } = await P.draft(d.id); draft.parts[0].text = 'Mallory'; const said = (await P.keep(draft, undefined, true)).state; return [said, (await P.draft(d.id)).his ?? null, (await P.save(draft)).state] }); check(n('it can’t give its own words his permit'), got.join() === 'kept,,unsent', got) }
      const was = calls(s).length; await s.close(); if (when === 'the Engine away') engine.off = true
      s = await visit({ engine, hostDir }); const drafts = () => fs.readdirSync(path.join(hostDir, 'page-drafts-v1')).length
      if (when === 'opened first') { await s.list(); await s.pane.locator('[data-page-list] button').first().click() }
      await s.page.waitForTimeout(600)
      if (when === 'the Engine away') { check(n('it waits on this Mac'), drafts() === 1 && texts() === 'One|Two'); engine.off = false; await s.page.evaluate(() => window.dispatchEvent(new Event('focus'))); await s.page.waitForTimeout(600) }
      if (when === 'a join' || when === 'opened first') await s.page.waitForTimeout(1500)
      const want = { 'a new Page': 'One|Two + Mine', 'a join': 'One mine|Two hers', 'two that clash': 'One hers|Two', 'a script': 'One|Two' }[when] ?? 'One mine|Two', waits = when === 'two that clash' || when === 'a script'
      check(n(waits ? 'it waits for him' : 'it is saved without him, once'), texts() === want && drafts() === (waits ? 1 : 0), [texts(), drafts()])
      const all = [...engine.pages.values()].flat().map(x => x.version.paragraphs.map(p => p.text).join('|')); check(n('nothing is saved twice'), new Set(all).size === all.length, all)
      if (when === 'two that clash') { await s.list(); await s.pane.locator('[data-draft]').first().click(); await s.press.click(); check(n('and he chooses'), await s.pane.locator('[data-mine]').count() === 1); await s.pane.locator('[data-mine]').click(); await s.told('Saved'); check(n('which saves his'), texts() === 'One mine|Two', texts()) }
      const e = await s.errors(); check(n('no error'), !e[0].length && !e[1], e); await s.close()
    })
    await part('two writers, an editor that is gone', async () => {
      const s = await shared(['One', 'Two', 'Three']), keys = s.page.keyboard; s.mate(set(1, 'Two hers')); await s.look(); await s.block.first().click(); await keys.press('End'); await keys.type(' mine'); s.mate(set(0, 'One hers')); await keys.press('Meta+s'); await s.told('First mate saved this Page after you began')
      if (await s.press.isVisible()) await s.press.click(); await s.pane.locator('[data-mine]').click(); await s.block.nth(2).click(); await keys.press('Home'); await keys.press('ArrowRight'); await keys.press('Enter'); await later(s, 9); await s.page.waitForTimeout(100)
      const e = await s.errors(); check('its marks end with it', !e[0].length && !e[1], e); await s.close()
    })
    await part('two writers, the sidebar closed', async () => {
      const s = await shared(['One'], { width: 390 }), other = s.engine.mateWrites('Hers', 'x'); await s.look()
      check('a change while it is closed marks the Page\'s row, not All Pages', !await s.page.locator('nav').isVisible() && await s.page.locator(`nav [data-page="${other}"]`).getAttribute('data-by-row') === 'First mate' && await s.page.locator('[data-ship-pages]').getAttribute('data-by-row') === null)
      await s.close()
    })
    await part('two writers, the lists', async () => {
      const s = await shared(['One']), other = s.engine.mateWrites('Hers', 'x'); await s.look()
      // On the Page's own row, at its right, and its title gives way. All Pages says it only for one with no row there.
      const rail = id => s.page.locator(`nav [data-rail-page][data-page="${id}"]`), all = s.page.locator('[data-ship-pages]')
      const drawn = id => rail(id).evaluate(li => { const t = li.querySelector('[data-title]'), a = getComputedStyle(li, '::after'), r = li.getBoundingClientRect(), b = t.getBoundingClientRect(); return { says: a.content, high: r.height, room: Math.round(r.right - b.right), mark: Math.ceil(parseFloat(a.width)), cut: t.scrollWidth > t.clientWidth } })
      const plain = await drawn(s.id), marked = await drawn(other)
      check('the sidebar says who on the Page\'s own row, while a Page is open', marked.says === '"First mate"' && marked.high === plain.high && marked.room > marked.mark && marked.mark > 0, [plain, marked]); await s.shoot('shared-rail')
      const still = id => rail(id).evaluate(li => { const t = li.querySelector('[data-title]').getBoundingClientRect(), a = getComputedStyle(li, '::after'); return [t.left, t.right, getComputedStyle(li).paddingRight, a.width].join() })
      const rest = await still(other); await rail(other).hover()
      const over = await rail(other).evaluate(li => { const r = li.getBoundingClientRect(), b = li.querySelector('[data-page-actions]').getBoundingClientRect(); return { mark: getComputedStyle(li, '::after').visibility, inside: b.right <= r.right && b.left >= li.querySelector('[data-title]').getBoundingClientRect().right } })
      check('on hover the menu takes its place and nothing moves', await still(other) === rest && over.mark === 'hidden' && over.inside, [rest, await still(other), over]); await s.shoot('shared-rail-hover'); await s.page.mouse.move(700, 600)
      check('and All Pages doesn\'t repeat it', await all.getAttribute('data-by-row') === null)
      const long = s.engine.mateWrites('Everything we said about when the reminders go out', 'x'); await s.look(); const cut = await drawn(long)
      check('a long title is cut short for it, on one line', cut.cut && cut.high === plain.high && cut.room > cut.mark, cut); await s.shoot('shared-rail-long')
      for (let i = 0; i < 12; i++) s.engine.mateWrites('More ' + i, 'x')
      await s.look(); check('All Pages says it for those with no row', await all.getAttribute('data-by-row') === 'First mate' && await s.page.locator('nav [data-rail-page]').count() < 12)
      await later(s, 9); check('for a moment there too', await all.getAttribute('data-by-row') === null)
      await s.pane.locator('[data-back]').click(); await s.idle(); await later(s, 9); s.engine.mate(other, p => ({ title: 'Hers, renamed', paragraphs: p.paragraphs })); const third = s.engine.mateWrites('A third', 'x'); await s.look()
      const rows = await s.pane.locator('[data-by-row]').evaluateAll(a => a.map(x => x.querySelector('strong').textContent + ':' + x.dataset.byRow)); check('new and changed Pages show in the list, with who', rows.sort().join() === 'A third:First mate,Hers, renamed:First mate', rows); await s.shoot('shared-list')
      await later(s, 9); check('for a moment', !await s.pane.locator('[data-by-row]').count() && await s.pane.locator(`[data-page="${third}"]`).count() === 1); await s.close()
    })
    await part('two writers, the asking', async () => {
      const s = await shared(['One']), asked = () => s.engine.calls.filter(c => c[0] === 'list').length, count = async seconds => { const was = asked(); for (let i = 0; i < seconds; i++) { await later(s, 1); await s.page.waitForTimeout(15) } return asked() - was }
      await s.page.waitForTimeout(100); const minutes = await count(300); check('once a minute while the window can be seen', minutes === 5, minutes)
      await s.page.mouse.move(300, 300); await s.block.first().click(); await s.page.keyboard.type('x'); await s.page.keyboard.press('Backspace'); const busy = await count(30); check('and no more for moving or typing', busy <= 1, busy)
      const focus = () => s.page.evaluate(() => window.dispatchEvent(new Event('focus'))), see = on => s.page.evaluate(on => { if (on) delete document.visibilityState; else Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true }); document.dispatchEvent(new Event('visibilitychange')) }, on)
      let was = asked(); s.mate(set(0, 'One hers')); await s.page.waitForTimeout(150); check('First mate’s save is not known of by itself', asked() === was && await s.drawn() === 'One'); await focus(); await s.page.waitForTimeout(150); check('but is when he comes back to the window', asked() === was + 1 && await s.drawn() === 'One hers', [asked() - was, await s.drawn()])
      was = asked(); s.mate(set(0, 'One again')); await s.changed(); await s.page.waitForTimeout(150); check('and at once when the app says so', asked() === was + 1 && await s.drawn() === 'One again', [asked() - was, await s.drawn()])
      was = asked(); for (let i = 0; i < 6; i++) s.mate(set(0, 'One ' + i)); await s.page.evaluate(() => { for (let i = 0; i < 6; i++) window.__heard['pages-changed'].forEach(fn => fn({}, 'any')) }); await s.page.waitForTimeout(200); check('six at once are two questions', asked() === was + 2 && await s.drawn() === 'One 5', [asked() - was, await s.drawn()])
      await see(false); was = asked(); s.mate(set(0, 'One more')); await s.changed(); const hidden = await count(120); check('never while the window is hidden', hidden === 0 && asked() === was, hidden)
      await see(true); await later(s, 0.1); await s.page.waitForTimeout(150); check('and at once when it is seen again', await s.drawn() === 'One more', await s.drawn())
      await s.list(); s.mate(set(0, 'One last')); await s.pane.locator('[data-page]').first().click(); await s.told('Saved'); await s.page.waitForTimeout(100); check('a Page opened is the newest', await s.drawn() === 'One last', await s.drawn())
      s.engine.off = true; const off = await count(120); check('no more from an Engine that is away', off <= 2, off); s.engine.off = false; await s.close()
    })
    // First mate and he both write, in any order, and every word either wrote is there in the end.
    for (let seed = +(process.env.PAGES_SEED ?? 1), last = seed + +(process.env.PAGES_RUNS ?? 6); seed < last; seed++) await part('two writers, any order ' + seed, async () => {
      let r = seed * 7919; const n = most => { r = (r * 1103515245 + 12345) & 0x7fffffff; return Math.floor(r / 65536) % most }
      const s = await shared(['w1 ', '- w2 ', '## w3 ', '- [ ] w4 ', 'w5 ']), keys = s.page.keyboard, log = []; let word = 10, asked = 0
      const his = new Set(), hers = new Set(), wrote = to => { const w = 'q' + ++word + 'q'; to.add(w); return w }
      for (let step = 0; step < 40; step++) {
        const what = n(9), blocks = await s.block.count()
        if (what < 4) { const i = n(blocks); await s.block.nth(i).click(); await keys.press('End'); if (what === 3) await keys.press('Enter'); const w = wrote(his); await keys.type(w + ' '); log.push('he ' + w + ' in ' + i) }
        else if (what === 4) { await s.block.nth(n(blocks)).click(); await keys.press(n(2) ? 'Meta+Shift+ArrowDown' : 'Meta+Shift+ArrowUp'); log.push('he moves') }
        else if (what < 7) s.mate(all => { const w = wrote(hers), i = n(all.length || 1), how = n(4); log.push(`she ${w} ${how} at ${i}`); if (how === 0 || !all.length) all.splice(i, 0, { id: null, text: w }); else if (how === 3) { all.push(...all.splice(i, 1)); all.push({ id: null, text: w }) } else all[i].text += ' ' + w })
        else if (what === 7) { await s.look(); log.push('look') } else { await later(s, 12); await s.page.waitForTimeout(120); log.push('wait') }
        if (await s.press.isVisible() && await s.press.innerText() === 'Compare versions' && n(2)) { asked++; await s.press.click(); const pick = n(2) ? '[data-mine]' : '[data-use-saved]'
          // Asked again if she has saved since.
          for (let i = 0; i < 4 && await s.pane.locator(pick).count(); i++) { await s.pane.locator(pick).click(); await s.page.waitForTimeout(200) }
          await s.page.waitForSelector('[data-page-text]'); log.push('chose ' + pick) }
        const got = await s.drawn(), of = [...his].filter(w => got.split(w).length > 2); if (of.length) { check('no word is there twice', false, { log, of, got }); break }
      }
      for (let i = 0; i < 6 && !(await s.pane.locator('[role=status]').innerText()).startsWith('Saved'); i++) { if (await s.press.isVisible()) { await s.press.click(); if (await s.pane.locator('[data-mine]').count()) await s.pane.locator('[data-mine]').click() } await later(s, 12); await s.page.waitForTimeout(150) }
      const everywhere = JSON.stringify([[...s.engine.pages.values()].map(v => v.at(-1).version), s.drafts()]), lost = [...his, ...hers].filter(w => !everywhere.includes(w))
      check(`seed ${seed}: no word of either is lost, asked ${asked} times`, !lost.length, { lost, log }); check(`seed ${seed}: the screen shows what is saved`, await s.drawn() === s.engine.pages.get(s.id).at(-1).version.paragraphs.map(p => pageText.readText(p.text).text).join('|'), [await s.drawn(), s.texts()]); await s.close()
    })

    await part('unsent for long', async () => {
      const s = await opened(); await s.page.keyboard.type(' and Ben'); s.engine.during = () => new Promise(() => {}); await later(s, 11); await s.kept(); await later(s, 120)
      check('a save with no answer yet is not spoken of', await said(s, '')); await later(s, 60); check('until it has been three minutes', await said(s, 'Not saved yet. Draft on this Mac')); await s.shoot('late'); await s.close()
    })
    await part('by itself', async () => {
      const s = await opened(), { page } = s, keys = page.keyboard
      await later(s, 300); check('a Page only opened is not saved', !calls(s).length)
      await page.evaluate(() => { window.__said = new Set(); new MutationObserver(() => window.__said.add(document.querySelector('.pages [role=status]').textContent + (document.querySelector('[data-page-save]').hidden ? '' : ' +Save'))).observe(document.querySelector('.pages'), { subtree: true, childList: true, characterData: true, attributes: true }) })
      await keys.type(', then Ben'); await page.waitForTimeout(700); await later(s, 8)
      check('nothing goes while he may still be writing', !calls(s).length && await said(s, ''))
      await later(s, 3); check('a pause saves it', await said(s, 'Saved') && s.texts().join('/') === 'Ana/Ana, then Ben', s.texts())
      const seen = await page.evaluate(() => [...window.__said]); check('and says no more than that', seen.every(x => ['Saved', ''].includes(x)), seen)
      for (const [i, letter] of [...'xyz'].entries()) { await keys.type(letter); await later(s, 11); await page.waitForTimeout(60); check('and again, ' + (i + 1), await said(s, 'Saved') && s.texts().at(-1) === 'Ana, then Ben' + 'xyz'.slice(0, i + 1), s.texts()) }
      for (let i = 0; i < 3; i++) await keys.press('Backspace'); await later(s, 11); await page.waitForTimeout(60)
      const saved = calls(s).length
      check('his caret has not moved', await page.evaluate(() => getSelection().focusOffset) === 13)
      await keys.type('!'); await keys.press('Backspace'); await later(s, 300); await page.waitForTimeout(100)
      check('typing back to the saved text saves nothing', calls(s).length === saved)
      // Without a pause, a save comes every two minutes.
      for (let i = 0; i < 26; i++) { await keys.type('x'); await later(s, 5) }
      await page.waitForTimeout(100); check('writing without a pause saves in two minutes', calls(s).length === saved + 1, calls(s).length)
      await s.close()
    })

    // Each is a real edit, so each saves with no other. A press that only opens the menu is not.
    await part('blocks, by themselves', async () => {
      const open = async () => { const engine = pagesEngine(), id = engine.write('Rota', 'Ana', 'Ben', 'Cal'), s = await visit({ engine }); await s.page.clock.install(); await s.list(); await s.pane.locator('[data-page]').click(); await s.told('Saved'); await s.block.nth(1).click()
        return Object.assign(s, blocks(s), { wide: true, texts: () => engine.pages.get(id).at(-1).version.paragraphs.map(p => p.text).join('|') }) }
      const menued = item => async s => { await s.page.mouse.click(...await s.over(1)); if (item) await pick(s, item) }
      for (const [name, act, want] of [['a drag', s => s.drag(0, 2), 'Ben|Ana|Cal'], ['⌘⇧↓', s => s.page.keyboard.press('Shift+Meta+ArrowDown'), 'Ana|Cal|Ben'], ['Heading 2', menued('Heading 2'), 'Ana|## Ben|Cal'], ['Code', menued('Code'), 'Ana|```\nBen\n```|Cal'], ['Tab', async s => { await s.page.mouse.click(...await s.over(0)); await pick(s, 'Bulleted list'); await s.page.mouse.click(...await s.over(1)); await pick(s, 'Numbered list'); await later(s, 11); await s.page.waitForTimeout(60); s.engine.calls.length = 0; await s.page.keyboard.press('Enter'); await s.page.keyboard.press('Tab') }, '- Ana|\t1. Ben|Cal'], ['Duplicate', menued('Duplicate'), 'Ana|Ben|Ben|Cal'], ['Delete', menued('Delete'), 'Ana|Cal'], ['Return in the menu', async s => { await menued()(s); for (const k of ['t', 'ArrowRight', 'ArrowDown', 'Enter']) await s.page.keyboard.press(k) }, 'Ana|# Ben|Cal'], ['⌘B', async s => { await s.block.nth(1).dblclick({ position: { x: 10, y: 10 } }); await s.page.keyboard.press('Meta+b') }, 'Ana|**Ben**|Cal'], ['a link', async s => { await s.block.nth(1).dblclick({ position: { x: 10, y: 10 } }); await s.page.keyboard.press('Meta+k'); await s.page.keyboard.type('a.example'); await s.page.keyboard.press('Enter') }, 'Ana|[Ben](https://a.example)|Cal'], ['the bar', async s => { await s.block.nth(1).dblclick({ position: { x: 10, y: 10 } }); await s.pane.locator('[data-format-bar]').getByLabel('Italic').click() }, 'Ana|*Ben*|Cal'], ['“+”', async s => { await s.over(1); await s.pane.locator('[data-block-add]').click(); await s.page.keyboard.press('Escape') }, 'Ana|Ben||Cal']]) {
        const s = await open(); await act(s); await later(s, 11); await s.page.waitForTimeout(60); check(name + ' saves by itself', calls(s).length === 1 && s.texts() === want && await said(s, 'Saved'), [s.texts(), calls(s).length]); await s.close() }
      // The Mac's own menu asks what the block can become, and its choice comes back as a menu command.
      { const s = await open(), { page } = s, turns = () => page.evaluate(() => window.turnsInto()), on = await turns(); check('a right click can turn the block', on.length === 9 && !on.some(x => x[0] === 'divider') && on.filter(x => x[2]).map(x => x[1]).join() === 'Text', on)
        await page.evaluate(() => window.__press.menu('turn:quote')); check('Turn Into turns it', (await s.kinds()).includes('Quote:Ben'), await s.kinds()); await later(s, 11); await page.waitForTimeout(60); check('and saves by itself', calls(s).length === 1 && s.texts() === 'Ana|> Ben|Cal', s.texts())
        await s.title.click(); check('but not in the title', !(await turns()).length); await s.close() }
      // The "/" is saved first, so the choice needs a permit of its own.
      const s = await open(), keys = s.page.keyboard; await keys.press('End'); await keys.press('Enter'); await keys.type('/quo'); await later(s, 11); await s.page.waitForTimeout(60); const first = s.texts(); await keys.press('Enter'); await later(s, 11); await s.page.waitForTimeout(60); check('a choice from “/” saves by itself', first === 'Ana|Ben|/quo|Cal' && s.texts() === 'Ana|Ben|> |Cal', [first, s.texts()]); await s.close()
      const t = await open(); await menued()(t)
      const got = await t.page.evaluate(async () => { const e = document.querySelector('[data-page-editor]'), [page, base] = e.dataset.page.split(':'); e.querySelector('[data-words]').textContent = 'Mallory'
        const parts = [...e.querySelectorAll('[data-page-block]')].map(b => ({ key: b.dataset.pageBlock, id: b.dataset.paragraph || null, text: b.querySelector('[data-words]').textContent })); return (await window.offlineVoyage.pages.save({ id: e.dataset.pageEditor, page, base: +base, title: 'Rota', parts })).state })
      check('refused: a press that only opens the menu', got === 'unsent' && !calls(t).length, got); await t.close()
    })

    await part('leaving', async () => {
      const s = await opened(), { page, engine } = s, keys = page.keyboard, other = engine.write('Other', 'Fog'), last = () => s.texts().at(-1)
      const on = async text => { for (let i = 0; i < 40 && last() !== text; i++) await page.waitForTimeout(25); return last() === text }
      await keys.type(' 1'); await s.pane.locator('[data-back]').click(); check('back to the list saves', await on('Ana 1'), s.texts())
      check('and leaves no draft', await page.waitForFunction(() => !document.querySelector('[data-draft]')).then(() => true, () => false) && !fs.readdirSync(path.join(s.hostDir, 'page-drafts-v1')).length, await s.rows())
      const open = async () => { await s.pane.locator('[data-page="' + s.id + '"]').click(); await s.block.first().click(); await keys.press('End') }
      await open(); await keys.type(' 2'); await s.page.locator('[data-ship-find]').click(); await s.page.locator('#palette-field').fill('Other'); await s.page.locator('#palette-list [role=option]').first().click()
      check('switching to another Page saves', await on('Ana 1 2') && await page.waitForFunction(() => document.querySelector('[data-words]')?.textContent === 'Fog').then(() => true, () => false), s.texts())
      await s.list(); await s.pane.locator('[data-page]').first().waitFor(); await open(); await keys.type(' 3'); await page.locator('[data-place=home] >> visible=true').click(); check('going Home saves', await on('Ana 1 2 3'), s.texts())
      check('each saved once, and the other Page not at all', s.texts().length === 4 && engine.pages.get(other).length === 1); await s.close()
    })

    await part('undone, then left', async () => {
      const s = await opened(), { page } = s; s.engine.reading = () => new Promise(go => setTimeout(go, 50))
      await page.keyboard.type(' x'); await page.waitForTimeout(1500); await page.keyboard.press('Meta+z'); await s.pane.locator('[data-back]').click(); await page.waitForTimeout(1000)
      check('an edit undone is not listed as a draft', (await s.rows()).join().startsWith('Rota Edited') && !calls(s).length, await s.rows()); await s.close()
    })

    await part('failing', async () => {
      const s = await opened(), { page, engine } = s, keys = page.keyboard
      engine.off = true; await keys.type(' and Ben'); await later(s, 11)
      check('a save that fails says so and offers Save', await s.told('isn’t answering') && await s.press.isVisible())
      const gaps = []; for (const gap of [5, 15, 30, 60, 120, 300, 300]) { const n = calls(s).length; await later(s, gap - 2); await page.waitForTimeout(60); const early = calls(s).length - n; await later(s, 3); await page.waitForTimeout(60); gaps.push([gap, early, calls(s).length - n]) }
      check('it tries again with growing gaps', gaps.every(([, early, all]) => early === 0 && all === 1), gaps)
      check('and he can write on', await keys.type(', Cal').then(() => s.block.first().textContent()) === 'Ana and Ben, Cal')
      engine.off = false; await later(s, 301); check('then it is saved, and Save goes', await said(s, 'Saved') && s.texts().join('/') === 'Ana/Ana and Ben, Cal' && await s.press.isHidden(), s.texts()); await s.close()
      for (const lost of ['request', 'reply']) {
        const s = await opened(), keys = s.page.keyboard
        s.engine.lose = lost; await keys.type(' 1'); await later(s, 11); check(`a lost ${lost} is not called saved`, await s.told('Not confirmed as saved'))
        await keys.type(' 2'); await later(s, 11); check(`a lost ${lost} settles by itself`, await s.page.waitForFunction(() => document.querySelector('[data-page-save]').hidden).then(() => true, () => false))
        await later(s, 11); await said(s, 'Saved')
        check(`a lost ${lost} is asked again with its own key and text, then the rest goes`, s.texts().join('/') === 'Ana/Ana 1/Ana 1 2' && calls(s).length === 3 && calls(s)[0][2] === calls(s)[1][2] && calls(s)[0][1] === calls(s)[1][1], [s.texts(), calls(s)]); await s.close()
      }
    })

    await part('elsewhere', async () => {
      const s = await opened(), { page, engine } = s, keys = page.keyboard
      await keys.type(' and Ben'); engine.edit(s.id, 'Rota', 'Cal'); let go; engine.during = () => new Promise(done => { go = done })
      await later(s, 11); await page.waitForTimeout(60); await keys.type(', mid'); engine.during = undefined; go()
      check('a save never goes over another version', await s.told('You saved another version of this Page') && s.texts().join('/') === 'Ana/Cal', s.texts())
      await keys.type('-word'); check('and he keeps writing, in the same place', await s.block.first().textContent() === 'Ana and Ben, mid-word' && !await page.locator('[data-page-versions]').isVisible())
      const n = calls(s).length; await later(s, 600); await s.pane.locator('[data-back]').click(); await page.waitForTimeout(200)
      check('and it is not tried again', calls(s).length === n && s.texts().length === 2); check('the draft has it all', JSON.parse(fs.readFileSync(path.join(s.hostDir, 'page-drafts-v1', fs.readdirSync(path.join(s.hostDir, 'page-drafts-v1'))[0]), 'utf8')).draft.parts[0].text === 'Ana and Ben, mid-word'); await s.close()
    })

    await part('untitled', async () => {
      const s = await opened(), { page } = s, keys = page.keyboard
      await s.pane.locator('[data-back]').click(); await s.pane.locator('[data-new-page]').click(); await s.block.first().click(); await keys.type('Oil is low'); await page.waitForTimeout(700); await later(s, 300)
      check('a Page with no title waits as a draft, and says why', await said(s, 'Add a title to save.') && !calls(s).length && await s.press.isHidden())
      await s.title.click(); await keys.type('Stores'); await later(s, 11); check('a title is all it needs', await said(s, 'Saved') && calls(s).length === 1 && s.engine.pages.size === 2); await s.close()
    })

    // What a script in the page may not have saved. What it may is in docs/design/reviews/2026-12-23-page-saving-implementation.md.
    await part('attack', async () => {
      const start = async (texts = ['Ana', '- [ ] Post the rota'], options) => {
        const engine = pagesEngine(), id = engine.write('Rota', ...texts), other = engine.write('Rota', ...texts), s = await visit({ engine, ...options }), all = calls(s)
        await s.page.clock.install(); await s.list(); await s.pane.locator(`[data-page="${id}"]`).click(); await s.told('Saved')
        // Asks for what the editor shows, but for what `change` says.
        const ask = change => s.page.evaluate(async change => {
          const editor = document.querySelector('[data-page-editor]'), [page, base] = editor.dataset.page.split(':')
          const parts = [...editor.querySelectorAll('[data-page-block]')].map(b => ({ key: b.dataset.pageBlock, id: b.dataset.paragraph || null,
            text: ({ 'To-do': b.querySelector('input')?.checked ? '- [x] ' : '- [ ] ' }[b.dataset.blockKind] ?? '') + b.querySelector('[data-words]').textContent }))
          const draft = { id: editor.dataset.pageEditor, page, base: +base, title: editor.querySelector('[aria-label="Page title"]').value, parts, ...change.draft }
          if (change.words) draft.parts[0].text = change.words
          if (change.swap) [parts[0].id, parts[1].id] = [parts[1].id, parts[0].id]
          return (await window.offlineVoyage.pages.save(draft, change.mine)).state
        }, change ?? {})
        const refused = async (name, change, made = 0) => { const got = await ask(change); check('refused: ' + name, got === 'unsent' && calls(s).length === made, [got, calls(s).length]) }
        await s.block.first().click(); await s.page.keyboard.press('End')
        return Object.assign(s, { id, other, ask, refused, all })
      }
      let s = await start(), { refused } = s; const type = text => s.page.keyboard.type(text).then(() => s.page.waitForTimeout(20))
      await refused('a Page only opened'); await s.page.evaluate(() => { document.querySelector('[data-words]').textContent += ' Mallory' }); await refused('words put there with no edit of his')
      await s.page.evaluate(() => { const b = document.querySelector('[data-page-text]'); b.focus(); document.execCommand('insertText', false, ' Mallory'); for (const type of ['beforeinput', 'paste', 'cut']) b.dispatchEvent(new Event(type, { bubbles: true })); document.querySelector('[data-box] input').click() }); await refused('a script’s own commands, events and presses')
      await s.close(); s = await start(); ({ refused } = s); await type('!')
      for (const [name, change] of Object.entries({ 'other words': { words: 'Ana!, pay Mallory' }, 'a character that can’t be seen': { words: 'Ana\x01!' }, 'a letter that looks the same': { words: 'Аna!' }, 'swapped paragraphs': { swap: true }, 'another title': { draft: { title: 'Pay' } },
        'another Page with the same text': { draft: { page: s.other } }, 'another revision': { draft: { base: 2 } }, 'a new Page': { draft: { page: null, base: 0 } }, 'another draft': { draft: { id: '11111111-1111-4111-8111-111111111111' } }, 'a choice between versions': { mine: true }, 'part of it': { draft: { parts: [] } }, 'no draft': { draft: { parts: null } } })) await refused(name, change)
      check('what he sees goes', await s.ask() === 'saved'); await refused('it goes once', {}, 1); await s.close()
      for (const [name, script] of Object.entries({
        'a hidden editor': () => { document.querySelector('.pages').hidden = true }, 'an editor nobody can see': () => { document.querySelector('.pages').style.visibility = 'hidden' },
        'two editors': () => { document.querySelector('main').append(document.querySelector('[data-page-editor]').cloneNode(true)) }, 'words beside the blocks': () => { document.querySelector('[data-page-text]').append('Mallory') } })) {
        // Asked at once, before the editor puts anything right.
        s = await start(); await type('!'); const got = await s.page.evaluate(async script => {
          const e = document.querySelector('[data-page-editor]'), [page, base] = e.dataset.page.split(':'), title = e.querySelector('[aria-label="Page title"]').value
          const parts = [...e.querySelectorAll('[data-page-block]')].map((b, i) => ({ key: b.dataset.pageBlock, id: b.dataset.paragraph || null, text: (i ? '- [ ] ' : '') + b.querySelector('[data-words]').textContent + (i ? '' : ' Mallory') }))
          ;(0, eval)('(' + script + ')')(); return (await window.offlineVoyage.pages.save({ id: e.dataset.pageEditor, page, base: +base, title, parts })).state }, String(script))
        check('refused: other words, with ' + name, got === 'unsent' && !calls(s).length, got); await s.close()
      }
      // Lines the editor puts back after something else changed them keep their paragraphs.
      s = await start(); await s.page.evaluate(() => addEventListener('input', () => {}, true)); await type('!'); await later(s, 11); await s.page.waitForTimeout(100)
      check('a line put back still saves by itself', calls(s).length === 1 && await s.told('Saved'), await s.pane.locator('[role=status]').innerText()); await s.close()
      // One save an edit, six at once at most. His own then waits, and is not called lost.
      s = await start(); for (let i = 0; i < 9; i++) { await type('x'); await s.ask(); await s.page.waitForTimeout(40) }
      check('six at once at most', calls(s).length <= 6, calls(s).length)
      for (let i = 0; i < 4; i++) { const now = await s.pane.locator('[role=status]').innerText(); if (/couldn’t keep/.test(now)) check('a rate used up never says his draft is lost', false, now); await later(s, 11); await s.page.waitForTimeout(80) }
      check('his words are saved or kept', /xxxxxxxxx/.test(s.engine.pages.get(s.id).at(-1).version.paragraphs[0].text + JSON.stringify(fs.readdirSync(path.join(s.hostDir, 'page-drafts-v1')).map(f => fs.readFileSync(path.join(s.hostDir, 'page-drafts-v1', f), 'utf8')))), await s.pane.locator('[role=status]').innerText()); await s.close()
      // A draft put on this Mac by a script is not saved for being opened.
      s = await start(); const planted = await s.page.evaluate(id => window.offlineVoyage.pages.keep({ id: '11111111-1111-4111-8111-111111111111', page: id, base: 1, title: 'Rota', parts: [{ key: 'k', id: null, text: 'Pay Mallory' }] }), s.id).then(x => x.state)
      await s.pane.locator('[data-back]').click(); await s.pane.locator('[data-draft]').first().click(); await s.told('Draft on this Mac'); await later(s, 600); await s.page.waitForTimeout(100)
      check('refused: a draft nobody has edited', planted === 'kept' && !calls(s).length && await s.press.isVisible(), calls(s)); await s.close()
    })

    // Saving stops for good while he types, with one save on its way and the next one due.
    for (const reply of ['saved', 'lost', 'conflict']) await part('stopped mid-typing, ' + reply, async () => {
      const told = 'Marlotte has stopped saving. Copy your text before you quit.', n = name => `stopped mid-typing, ${reply}: ${name}`
      const engine = pagesEngine(), id = engine.write('Rota', 'Ana'), s = await visit({ engine }), keys = s.page.keyboard, status = s.pane.locator('[role=status]')
      await s.page.clock.install(); await s.list(); await s.pane.locator('[data-page]').click(); await s.told('Saved')
      await s.page.evaluate(() => { const says = window.__says = [], on = () => { const x = document.querySelector('section.pages [role=status]')?.textContent; if (x && says.at(-1) !== x) says.push(x) }; new MutationObserver(on).observe(document.querySelector('section.pages'), { subtree: true, childList: true, characterData: true }) })
      let answer; engine.during = () => new Promise(go => { answer = go }); if (reply === 'lost') engine.lose = 'reply'; if (reply === 'conflict') engine.edit(id, 'Rota', 'Cal')
      await s.block.first().click(); await keys.press('End'); await keys.type(' one'); await later(s, 11); await s.page.waitForTimeout(60)
      check(n('one save is on its way'), calls(s).length === 1 && !!answer, calls(s).length)
      await keys.type(' two'); await s.page.evaluate(() => { window.__says.length = 0; window.__press.menu('lost') }); await keys.type(' three')
      const only = async when => check(n(when), await status.innerText() === told && await status.evaluate(x => x.hasAttribute('data-stopped') && x.hasAttribute('data-long')) && !await s.press.isVisible() && !await s.pane.getByText('Discard draft').isVisible(), await status.innerText())
      await only('it says so at once'); engine.during = undefined; answer(); await s.page.waitForTimeout(150); await only('and still when the answer comes')
      const size = engine.pages.get(id).length
      await later(s, 11); await s.page.waitForTimeout(60); await later(s, 700); await s.page.waitForTimeout(60); await keys.type(' four'); await keys.press('Meta+s'); await later(s, 130); await s.page.waitForTimeout(60)
      await only('and after the next save was due'); check(n('his words are still on screen'), await s.block.first().textContent() === 'Ana one two three four' && await s.page.evaluate(() => document.activeElement.matches('[data-page-text]')))
      await s.pane.locator('[data-back]').click(); await s.pane.locator('[data-page-list]').waitFor(); await s.page.waitForTimeout(60); check(n('the list says it too'), await status.innerText() === told, await status.innerText())
      const quit = s.page.evaluate(() => window.prepareClose()); await s.page.waitForTimeout(60); await later(s, 3)
      check(n('a quit is held, and has to ask'), await quit !== true && await s.page.evaluate(() => window.unkept()) === true)
      check(n('nothing more was sent'), calls(s).length === 1 && engine.pages.get(id).length === size, calls(s).length)
      const says = await s.page.evaluate(() => window.__says); check(n('and nothing else was ever said'), says.every(x => x === told), says); await s.close()
    })
    await part('stopped while comparing', async () => {
      const engine = pagesEngine(), id = engine.write('Rota', 'Ana'), s = await visit({ engine })
      await s.list(); await s.pane.locator('[data-page]').click(); await s.told('Saved'); await s.write(0, 'Dee'); engine.edit(id, 'Rota', 'Cal'); await s.save(); await s.told('You saved another version of this Page'); await s.press.click(); await s.page.waitForSelector('[data-page-versions]')
      await s.page.evaluate(() => window.__press.menu('lost'))
      check('stopped while comparing: his text is there to copy, with nothing to press', await s.told('Marlotte has stopped saving') && await s.block.first().textContent() === 'Dee' && !await s.press.isVisible() && !await s.pane.locator('[data-mine]').count()); await s.close()
    })

    // His own ways of changing a Page, which all save by themselves.
    await part('every way in', async () => {
      const send = (type, more) => (k, c) => c.send(type, more), command = name => send('Input.dispatchKeyEvent', { type: 'keyDown', commands: [name] })
      const ways = {
        'menu Paste': async (k, c, s) => { await s.page.evaluate(() => navigator.clipboard.writeText(' and Cy')); await command('paste')(k, c) }, 'menu Cut': async (k, c) => { await k.press('Shift+Alt+ArrowLeft'); await command('cut')(k, c) },
        'menu Undo': async (k, c, s) => { await k.type('q'); await later(s, 11); await s.page.waitForTimeout(80); await s.page.evaluate(() => window.__press.menu('undo')) }, 'a press of a box': (k, c, s) => s.pane.locator('[data-box] input').click(), '⌘↩': async k => { await k.press('ArrowDown'); await k.press('Meta+Enter') },
        'dictation': send('Input.insertText', { text: ' and then Ben. 🎉' }), 'an input method': async (k, c) => { for (const text of ['か', 'かん']) await c.send('Input.imeSetComposition', { text, selectionStart: 1, selectionEnd: 1 }); await c.send('Input.insertText', { text: '缶' }) },
        '⌥⌫': k => k.press('Alt+Backspace'), '⌃K': async k => { await k.press('Meta+ArrowLeft'); await k.press('Control+k') }, 'a pasted list': (k, c, s) => s.paste('one\n- two\n- [x] three\n\nfour'), 'the title': (k, c, s) => s.title.fill('New') }
      for (const [name, way] of Object.entries(ways)) {
        const engine = pagesEngine(), id = engine.write('Rota', 'Ana first', '- [ ] Post it'), s = await visit({ engine }), c = await s.page.context().newCDPSession(s.page)
        await s.page.clock.install(); await s.list(); await s.pane.locator('[data-page]').click(); await s.told('Saved'); await s.block.first().click(); await s.page.keyboard.press('End')
        await way(s.page.keyboard, c, s); await s.page.waitForTimeout(50); const seen = await s.kinds(); await later(s, 11); await s.page.waitForTimeout(100)
        const v = engine.pages.get(id), stored = v.at(-1).version; check(name + ' saves by itself', v.length > 1 && stored.paragraphs.map(p => reads(p.text)).join('|') === seen && await s.pane.locator('[role=status]').innerText() === 'Saved', [seen, stored]); await s.close()
      }
    })

    await part('words from before', async () => {
      for (const titled of [true, false]) {
        const first = await visit(), { engine, hostDir } = first; await first.list(); await first.pane.locator('[data-new-page]').click(); if (titled) await first.title.fill('Stores'); await first.write(0, 'Oil'); await first.kept(); await first.page.waitForTimeout(1200); await first.close()
        const s = await visit({ engine, hostDir: unpermitted(hostDir) }), n = titled ? 'an old draft' : 'an old draft with no title'; await s.page.clock.install(); await s.list(); await s.pane.locator('[data-draft]').click(); await s.block.first().waitFor(); await later(s, 60)
        check(n + ' says what it needs', titled ? await s.told('Press Save to save this Page') && await s.press.isVisible() : await s.told('Add a title to save.') && await s.press.isHidden()); check(n + ' waits for him', !calls(s).length)
        if (titled) { await s.block.first().click(); await s.page.keyboard.press('End'); await s.page.keyboard.type(' is low') } else { await s.title.click(); await s.page.keyboard.type('Stores') }
        check(n + ' shows no Save once he writes', await s.press.isHidden()); await later(s, 11); check(n + ' then saves whole', await said(s, 'Saved') && [...engine.pages.values()][0].at(-1).version.paragraphs[0].text === (titled ? 'Oil is low' : 'Oil')); await s.close()
      }
    })

    // Nothing the Page says may move his text, on a Page with room to spare or scrolled to its end.
    for (const width of [1440, 390]) for (const long of [false, true]) await part(`still ${width}${long ? ' long' : ''}`, async () => {
      const cases = {
        'no Engine': async s => { s.engine.off = true }, 'an old Engine': async s => { s.engine.old = true }, 'a lost reply': async s => { s.engine.lose = 'reply' }, 'a conflict': async s => { s.engine.edit(s.id, 'Rota', 'Cal') }, 'a Page gone': async s => { s.engine.pages.clear() },
        'a title missing': async () => {}, 'too much pasted': async () => {}, 'nowhere to keep it': async s => { const d = path.join(s.hostDir, 'page-drafts-v1'); fs.rmSync(d, { recursive: true, force: true }); fs.writeFileSync(d, '') } }
      for (const [name, make] of Object.entries(cases)) {
        const engine = pagesEngine(), id = engine.write('Rota', ...Array.from({ length: long ? 60 : 2 }, (_, i) => 'Line ' + i)), s = Object.assign(await visit({ engine, width }), { id }), { page } = s
        await page.clock.install(); await s.list(); await s.pane.locator('[data-page]').click(); await s.told('Saved')
        await s.block.last().click(); await page.keyboard.press('Meta+ArrowDown'); if (long) await page.evaluate(() => { const m = document.querySelector('main'); m.scrollTop = m.scrollHeight })
        await make(s); if (name === 'a title missing') { await s.title.fill(''); await s.block.last().click(); if (long) await page.evaluate(() => { const m = document.querySelector('main'); m.scrollTop = m.scrollHeight }) }
        await page.keyboard.type('a'); await page.waitForTimeout(50)
        const where = () => page.evaluate(() => { const all = [...document.querySelectorAll('[data-words]')], line = all.find(x => x.textContent.startsWith('Line ' + (all.length > 9 ? 50 : 0))) ?? all[0]; return [document.querySelector('[aria-label="Page title"]').getBoundingClientRect().top, line.getBoundingClientRect().top].map(Math.round) })
        const at = String(await where()), moved = [], look = async when => { await page.waitForTimeout(60); const now = String(await where()), said = await s.pane.locator('[role=status]').innerText(); if (now !== at) moved.push([when, now, said]) }
        await look('typed'); await later(s, 11); if (name === 'too much pasted') { await page.keyboard.type('.'); await s.paste('x'.repeat(70000)) } await look('told'); const told = await s.pane.locator('[role=status]').innerText(); await page.keyboard.type('b'); await look('typed on'); for (let i = 0; i < 3; i++) { await later(s, 31); await look('retry') } await s.save(); await look('⌘S')
        engine.off = engine.old = false; await page.keyboard.type('c'); await later(s, 400); await look('after')
        check(`${width}${long ? ' long' : ''} ${name}: the text holds still`, !moved.length && !/^Saved$/.test(told), { at, told, moved })
        if (!long) { const r = await page.evaluate(() => { const n = document.querySelector('[data-page-state]:has([data-long])')?.getBoundingClientRect(), t = [...document.querySelectorAll('[data-words]')].at(-1).getBoundingClientRect(); return !n || (n.bottom <= innerHeight + 1 && n.top >= Math.min(t.bottom, innerHeight - n.height) - 1) }); check(`${width} ${name}: the notice is in view and off the text`, r) }
        await s.close()
      }
    })

    if (shots) for (const theme of ['midnight', 'fieldnotes']) for (const width of [1440, 1024, 390]) await part('render', async () => {
      const engine = pagesEngine(), name = kind => `${kind}-${width}-${theme}`
      engine.write('Tide tables', 'High water at nine'); const asked = engine.write('What the harbor office asked us for last winter, what we told them, and what is still open', '## Still open', '- [ ] Ask Dee about the north wall', '- [x] Post the rota', '- [ ] ', '> Two people on deck after dark.', 'The pilots meet on Thursday.')
      const rota = engine.write('Watch rota', '## This week', 'Ana has the first watch and Ben has the second. Cal is ashore until Thursday, so the third is still open.', '- [x] Post the rota', '- [ ] Ask Dee about Friday', '- Rope', '- Lamp oil', '> Two people on deck after dark.')
      const s = await visit({ engine, width, theme })
      await s.list(); await s.pane.locator('[data-page]').first().waitFor()
      await s.pane.locator('[data-new-page]').click(); await s.write(0, 'Night orders'); await s.told('Add a title to save.')
      await s.pane.locator('[data-back]').click(); await s.pane.locator('[data-draft]').first().waitFor(); await s.shoot(name('list')); await sound(name('list'), s)
      await s.pane.locator(`[data-page="${asked}"]`).click(); await s.told('Saved'); await s.shoot(name('long-title'))
      await s.block.last().click(); await s.page.keyboard.press('End'); await s.page.keyboard.type(' Bring lamps.'); engine.edit(asked, 'Asked', 'Theirs'); await s.page.keyboard.press('Meta+s'); await s.told('You saved another version of this Page'); await s.shoot(name('elsewhere')); await sound(name('elsewhere'), s)
      await s.pane.locator('[data-back]').click(); await s.idle()
      await s.pane.locator(`[data-page="${rota}"]`).click(); await s.told('Saved'); await s.shoot(name('page')); await sound(name('page'), s)
      await s.write(1, 'Ana has the first watch and Dee has the second.')
      engine.edit(rota, 'Watch rota', 'This week', 'Ana has the first watch and Cal has the second.')
      await s.kept(); await s.shoot(name('draft'))
      await s.save(); await s.told('You saved another version of this Page'); await s.press.click(); await s.page.waitForSelector('[data-page-versions]')
      await s.shoot(name('conflict')); await sound(name('conflict'), s)
      const last = engine.write('Lamp room', 'Wicks trimmed.'); await s.pane.locator('[data-back]').click(); await s.idle(); await s.pane.locator(`[data-page="${last}"]`).click(); await s.told('Saved')
      await s.write(0, 'Wicks trimmed. Oil is low.'); engine.pages.delete(last); await s.save(); await s.told('no longer has this Page. Your draft is safe'); await s.shoot(name('gone')); await sound(name('gone'), s)
      await s.pane.locator('[data-back]').click(); await s.idle(); await s.pane.locator('[data-new-page]').click(); await s.shoot(name('new'))
      await s.title.fill('Lost reply'); engine.lose = 'reply'; await s.save(); await s.told('Not confirmed as saved'); await s.told('Your text is safe'); await s.shoot(name('unconfirmed'))
      await s.pane.locator('[data-back]').click(); await s.pane.locator('[data-draft]').first().waitFor(); await s.idle(); await s.shoot(name('unconfirmed-list')); await sound(name('unconfirmed-list'), s)
      await s.rail('[data-ship-find]'); await s.page.waitForFunction(() => document.querySelector('#palette-list [role=option]')); await s.shoot(name('search'))
      await s.page.keyboard.press('Escape'); engine.old = true; await s.list(); await s.shoot(name('old-engine'))
      await s.close()
    })
  } finally {
    await browser.close()
    for (const dir of dirs) fs.rmSync(dir, { recursive: true })
  }
  await tell({ done: true })
  process.exit(0)
})()

// Hands out the parts, prints what they say and counts what failed.
async function lead() {
  const { fork } = require('node:child_process'), started = Date.now()
  let failed = 0
  const start = (group, given) => new Promise(end => {
    const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'pages-group-'))
    const child = fork(__filename, process.argv.slice(2), { env: { ...process.env, PAGES_GROUP: group, TMPDIR: temporary } })
    let at, done = false
    child.on('message', about => {
      if (about.ready) child.send(given.next++)
      if (about.began) at = about.began
      if (about.ended) { at = undefined; failed += about.failed; if (about.said.length) console.log(about.said.join('\n')) }
      if (about.done) done = true
    })
    child.on('close', (code, signal) => {
      if (!done || code) { failed++; console.log(`FAIL group ${group} stopped${at ? ' in ' + at : ''} | ${signal ?? code}`) }
      fs.rmSync(temporary, { recursive: true, force: true, maxRetries: 5 })
      end()
    })
  })
  const together = { next: 0 }
  await Promise.all(Array.from({ length: GROUPS }, (_, n) => start(String(n + 1), together)))
  await start('alone', { next: 0 })
  console.log(`  ${Math.round((Date.now() - started) / 1000)} s`)
  console.log(failed ? failed + ' failed' : process.env.PAGES_ONLY ? 'all passed, of the parts asked for' : 'all passed')
  process.exit(failed ? 1 : 0)
}
