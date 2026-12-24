// Development only. The command block outside a conversation: it looks as it does in one, and takes a start and a
// stop of the place's own. Pressed in headless Chromium against a staged renderer.
//
//   MARLOTTE_DIALOGUE_STAGE=<staged src> node workspace/tools/command-press.cjs [render folder]
//
// Stage as crew-press.cjs says. Prints one line per check and exits 1 if any fails.
const path = require('node:path'), fs = require('node:fs'), os = require('node:os'), { ended } = require('./ending.cjs')
const { open, pw, EXE } = require('./mission-press.cjs')
const shots = process.argv[2]
if (shots) fs.mkdirSync(shots, { recursive: true })
let failed = 0, ran = 0
const check = (name, ok, seen) => { ran++; if (!ok) failed++; console.log((ok ? 'PASS ' : 'FAIL ') + name + (ok ? '' : ' | ' + JSON.stringify(seen))) }
const command = 'git merge --no-ff f985251', at = '2026-12-24T12:00:00.000Z', out = Array.from({ length: 40 }, (_, n) => `line ${n + 1}`).join('\n')
const run = more => ({ id: 'r1', at, rev: 2, kind: 'run', of: 'i1', block: 0, folder: '/example/harbor', command, ...more })
const states = { 'not run': undefined, running: run({ running: true, output: out }), 'asking for a password': run({ running: true, output: 'Password:', asks: 'secret', sure: true }), done: run({ output: 'Merged.', code: 0, ms: 2100 }), failed: run({ output: out, code: 1, ms: 900 }) }
// What the place decides is left out: its width, and where the block stands.
const LOOKS = ['display', 'visibility', 'gap', 'flexGrow', 'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft', 'marginTop', 'marginBottom', 'borderTopWidth', 'borderLeftWidth', 'borderTopColor', 'borderTopLeftRadius', 'backgroundColor', 'color', 'fontFamily', 'fontSize', 'fontWeight', 'whiteSpace', 'overflowWrap', 'overflowY', 'minHeight', 'maxHeight', 'cursor', 'textAlign']

// An update that waits for a command says which, and its button goes there, to what stops it.
async function waited(browser) {
  for (const width of [1440, 390]) {
    const item = (id, text, more) => ({ id, at, rev: 1, kind: 'role', text, ...more }), talk = Array.from({ length: 30 }, (_, n) => item('later' + n, 'More was said.\n\nAnd more.'))
    const held = { crew: [], runs: [{ role: 'first-mate', id: 'r1', command }], words: false }, build = { tag: 'local-1', label: 'Build 1' }
    const { page, context } = await open(browser, { width, theme: 'midnight', crew: { state: 'ready', roles: [{ name: 'first-mate', title: 'First mate', status: 'idle', own: true, running: true, thread: [], runs: [command] }] },
      own: [item('i0', 'Ready.'), item('i1', '```sh\n' + command + '\n```', { commands: [command] }), run({ running: true, output: out }), ...talk],
      updates: { state: 'waiting', waitingFor: 'restart', held, build, offer: null, problem: null, progress: null, finished: null, previous: null, leaving: null, recovery: null, aside: null, kept: [], builds: [], history: [] } })
    if (width < 768) await page.locator('[data-rail-toggle]').click()
    await page.locator('nav [data-updates]').click()
    await page.locator('[data-updates-pop]').getByRole('button', { name: 'Show ' + command }).click()
    const halt = page.locator('[data-own] [data-own-act=halt]:visible').first(), there = await halt.waitFor({ timeout: 5000 }).then(() => true, () => false)
    await page.waitForTimeout(400)
    const seen = there && await halt.evaluate(b => { const r = b.getBoundingClientRect(), top = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return { on: document.activeElement === b, ring: getComputedStyle(b).outlineStyle !== 'none', word: getComputedStyle(b, '::after').content, clear: b.contains(top), box: document.querySelector('[data-updates-pop]').matches(':popover-open') } })
    check(`${width}: an update that waits for a command goes to it, with the keyboard and a ring on Stop, by its word`, seen && seen.on && seen.ring && /Stop/.test(seen.word) && seen.clear && !seen.box, seen)
    if (shots) await page.screenshot({ path: path.join(shots, `waited-${width}.png`) })
    await context.close()
  }
}

// Run takes a press only once it has stood where it is for a moment, and one held key is one press.
async function stands(browser) {
  for (const width of [1440, 390]) {
    const item = (id, text, more) => ({ id, at, rev: 1, kind: 'role', text, ...more }), block = '```sh\n' + command + '\n```'
    const { page, context } = await open(browser, { width, theme: 'midnight', crew: { state: 'ready', roles: [{ name: 'first-mate', title: 'First mate', status: 'idle', own: true, running: true, thread: [] }] }, own: [item('i0', 'Ready.'), item('i1', block, { commands: [command] })] })
    if (width < 768) await page.locator('[data-rail-toggle]').click()
    await page.locator('nav').getByText('First mate').first().click()
    const button = page.locator('[data-own] [data-own-act=run]').first(); await button.waitFor(); await page.waitForTimeout(800)
    const plays = () => page.evaluate(() => window.__press.own.filter(x => x.action === 'run').length), top = async () => (await button.boundingBox()).y
    const press = async () => { const b = await button.boundingBox(); await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2); await page.waitForTimeout(50) }
    // A disk that is slow to take the press: nothing at first, then Run says so until there is an answer.
    const looks = () => button.evaluate(b => [b.innerText.trim(), b.title, b.offsetWidth])
    const still = await looks(); await page.evaluate(() => { window.__press.wait = new Promise(go => { window.__press.go = go }) })
    await page.mouse.move(0, 0); await button.focus(); await page.keyboard.press('Enter'); await page.waitForTimeout(150); const soon = await looks(); await page.waitForTimeout(400); const late = await looks(), copy = await page.locator('[data-own] [data-own-act=copy]').first().boundingBox()
    if (shots) await page.locator('[data-own] [data-own-code]').first().screenshot({ path: path.join(shots, `starting-${width}.png`) })
    await page.keyboard.press('Enter'); const once = await plays()
    await page.evaluate(() => { window.__press.go(); window.__press.wait = undefined }); await page.waitForTimeout(100)
    const after = await looks(), there = await page.locator('[data-own] [data-own-act=copy]').first().boundingBox()
    check(`${width}: Run says it is starting only when that takes a while`, String(soon) === String(still) && late[0] === 'Starting' && late[1] === 'Starting' && String(after) === String(still) && once === 1 && copy.x === there.x, { still, soon, late, after, once })
    // With a mouse the pointer is still on it, and it can't be pressed again yet.
    await page.waitForTimeout(800); await page.evaluate(() => { window.__press.wait = new Promise(go => { window.__press.go = go }) })
    await button.hover(); await page.waitForTimeout(300); const fill = () => button.evaluate(b => getComputedStyle(b).backgroundColor), ready = await fill()
    await page.mouse.down(); await page.mouse.up(); await page.waitForTimeout(700); const [says] = await looks(), over = await button.evaluate(b => b.matches(':hover')), waiting = await fill()
    await page.evaluate(() => { window.__press.go(); window.__press.wait = undefined }); await page.waitForTimeout(100)
    check(`${width}: clicked, and the pointer still there, Starting has no fill`, says === 'Starting' && over && ready !== waiting && waiting === 'rgba(0, 0, 0, 0)', { says, over, ready, waiting })
    await page.mouse.move(0, 0)
    await page.evaluate(() => { window.__press.own.length = 0 })
    const was = await top()
    const more = [{ ...item('i0', 'Ready.\n\n' + 'More to say.\n\n'.repeat(3)), rev: 2 }, item('i1', block, { commands: [command] })]
    await page.evaluate(all => window.__press.say(all), more)
    await page.waitForFunction(was => Math.abs(document.querySelector('[data-own] [data-own-act=run]').getBoundingClientRect().y - was) > 8, was)
    await press(); const slid = await plays()
    await page.waitForTimeout(800); await press(); const stood = await plays()
    check(`${width}: Run that slid under the pointer waits a moment, then runs once`, slid === 0 && stood === 1, { slid, stood })
    await button.focus(); await page.waitForTimeout(800)
    await page.keyboard.down('Enter'); await page.waitForTimeout(50); const first = await plays()
    // It ends at once, and the key is still down.
    await page.evaluate(all => window.__press.say(all), [...more, { id: 'r1', at, rev: 3, kind: 'run', of: 'i1', block: 0, folder: '/example/harbor', command, output: 'Merged.', code: 0, ms: 20 }])
    await page.locator('[data-own-run][data-state=done]').waitFor(); await page.waitForTimeout(800)
    for (let n = 0; n < 5; n++) await page.keyboard.down('Enter')
    await page.keyboard.up('Enter'); await page.waitForTimeout(50); const held = await plays()
    check(`${width}: Return held down on Run is one run, however soon it ends`, first === 2 && held === 2, { first, held })
    await context.close()
  }
}

;(async () => {
  // The block's own two files, and what they need, with nothing of the conversation.
  const built = fs.mkdtempSync(path.join(os.tmpdir(), 'command-press-'))
  require('node:child_process').execFileSync('tsc', ['--strict', '--target', 'es2022', '--module', 'commonjs', '--skipLibCheck', '--outDir', built, path.join(__dirname, '../browser/command.ts')], { stdio: 'inherit' })
  const files = Object.fromEntries(fs.readdirSync(built, { recursive: true }).filter(f => f.endsWith('.js')).map(f => [f, fs.readFileSync(path.join(built, f), 'utf8')]))
  fs.rmSync(built, { recursive: true })
  check('it needs nothing of the conversation', !Object.keys(files).some(f => /session/.test(f)), Object.keys(files))
  const browser = await pw.chromium.launch({ executablePath: EXE, headless: true })
  try {
    for (const theme of ['midnight', 'fieldnotes']) for (const width of [1440, 390]) for (const [name, now] of Object.entries(states)) {
      const { page, context } = await open(browser, { width, theme, crew: { state: 'ready', roles: [{ name: 'first-mate', title: 'First mate', status: 'idle', own: true, running: true, thread: [] }] }, own: [{ kind: 'role', text: 'Ready.\n\n```sh\n' + command + '\n```', commands: [command] }, ...(now ? [now] : [])] })
      await page.emulateMedia({ reducedMotion: 'reduce' })
      const said = page.locator('[data-own] [data-own-code]').first(), tag = `${width} ${theme}, ${name}`
      // The sidebar is folded away on a phone.
      if (width < 768) await page.locator('[data-rail-toggle]').click()
      await page.locator('nav').getByText('First mate').first().click()
      await said.waitFor()
      await page.evaluate(({ files, command, now }) => {
        const made = {}, load = file => {
          if (!made[file]) { const module = made[file] = { exports: {} }; new Function('require', 'module', 'exports', files[file])(to => load(new URL(to + '.js', 'x:/' + file).pathname.slice(1)), module, module.exports) }
          return made[file].exports
        }
        const { codeHTML } = load('components/command.js'), { paintRun } = load('browser/command.js')
        const inside = document.querySelector('[data-own] [data-own-code]'), like = getComputedStyle(inside.parentElement), host = document.createElement('div')
        host.id = 'elsewhere'
        for (const k of ['color', 'fontFamily', 'fontSize', 'fontWeight', 'lineHeight']) host.style[k] = like[k]
        host.innerHTML = codeHTML(command, 'sh', { block: 0, folder: '/example/harbor', place: 'harbor, separate copy' })
        document.querySelector('main').prepend(host)
        const block = host.firstElementChild, did = window.__did = []
        const draw = run => paintRun(block, run, { open: false })
        if (now) draw(now)
        // A start and a stop of its own.
        host.addEventListener('click', ev => {
          const act = ev.target.closest('[data-own-act]')?.dataset.ownAct
          if (act !== 'run' && act !== 'halt') return
          did.push(act)
          const run = { id: 'mine', at: new Date().toISOString(), rev: 1, kind: 'run', of: 'row', block: 0, folder: '/example/harbor', command }
          draw(act === 'run' ? { ...run, running: true, output: 'Merging' } : { ...run, output: 'Merging', code: 130, ms: 1200, stopped: true })
        })
      }, { files, command, now })
      const differ = await page.evaluate(LOOKS => {
        const all = root => [root, ...root.querySelectorAll('*')], a = all(document.querySelector('[data-own] [data-own-code]')), b = all(document.querySelector('#elsewhere [data-own-code]'))
        const name = x => x.tagName.toLowerCase() + [...x.attributes].filter(t => t.name.startsWith('data-own')).map(t => `[${t.name}=${t.value}]`).join('')
        if (a.length !== b.length) return [`${a.length} parts there, ${b.length} here`]
        return a.flatMap((x, n) => { const p = getComputedStyle(x), q = getComputedStyle(b[n]); return LOOKS.filter(k => p[k] !== q[k] && !(n === 0 && k.startsWith('margin'))).map(k => `${name(x)} ${k}: ${p[k]} / ${q[k]}`) })
      }, LOOKS)
      check(`${tag}: it looks as it does in a conversation`, !differ.length, differ.slice(0, 12))
      if (shots && name !== 'not run') await page.locator('#elsewhere').screenshot({ path: path.join(shots, `${width}-${theme}-${name.replaceAll(' ', '-')}.png`) })
      if (name === 'not run') {
        const here = page.locator('#elsewhere'), how = () => here.locator('[data-own-how]').innerText()
        await here.getByRole('button', { name: 'Run', exact: true }).click()
        const ran = await how(), stop = await here.getByRole('button', { name: 'Stop' }).isVisible()
        await here.getByRole('button', { name: 'Stop' }).click()
        const ended = await how(), did = await page.evaluate(() => window.__did), sent = await page.evaluate(() => window.__press.own)
        check(`${tag}: its own start and stop are pressed, and it shows both`, ran.trim() === 'Running' && stop && /stopped/i.test(ended) && did.join() === 'run,halt' && !await here.getByRole('button', { name: 'Stop' }).isVisible(), { ran, stop, ended, did })
        check(`${tag}: nothing of it goes to First mate`, !sent.length, sent)
      }
      const errors = await page.evaluate(() => window.__press.errors)
      check(`${tag}: no error`, !errors.length, errors)
      await context.close()
    }
    // A press aimed at Copy while the message is written lands on Copy once it has ended too.
    for (const width of [1440, 390]) {
      const text = 'Ready.\n\n```sh\n' + command + '\n```', { page, context } = await open(browser, { width, theme: 'midnight', crew: { state: 'ready', roles: [{ name: 'first-mate', title: 'First mate', status: 'idle', own: true, running: true, thread: [] }] }, own: [{ id: 'i1', at, rev: 1, kind: 'role', text, writing: true }] })
      if (width < 768) await page.locator('[data-rail-toggle]').click()
      await page.locator('nav').getByText('First mate').first().click()
      const block = page.locator('[data-own] [data-own-code]').first(); await block.waitFor()
      const aim = await block.locator('[data-own-act=copy]').boundingBox(), point = [aim.x + aim.width / 2, aim.y + aim.height / 2], there = () => page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.closest('button')?.dataset.ownAct, point)
      const before = await there(), alone = !await block.locator('[data-own-act=run]').count()
      await page.evaluate(({ at, text, command }) => window.__press.say([{ id: 'i1', at, rev: 2, kind: 'role', text, commands: [command] }]), { at, text, command })
      await block.locator('[data-own-act=run]').waitFor(); const after = await there()
      await page.mouse.click(...point); await page.waitForTimeout(200)
      const sent = await page.evaluate(() => window.__press.own)
      check(`${width}: a press at the same point is Copy before and after the message ends`, before === 'copy' && alone && after === 'copy' && !sent.length, { before, alone, after, sent })
      await context.close()
    }
    await stands(browser)
    await waited(browser)
  } catch (error) { ran++; failed++; console.log('FAIL could not go on: ' + error.stack.split('\n').slice(0, 4).join(' ')) }
  await browser.close()
  ended(ran, failed)
})()
