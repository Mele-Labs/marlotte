// Development only. The shared card and its sheet (components/card.ts, browser/sheet.ts), pressed in headless Chromium on a page of
// their own with the app's styles. Needs no stage.
//
//   node workspace/tools/sheet-press.cjs [folder for pictures]
//
// Prints one line per check and exits 1 if any fails.
const fs = require('node:fs'), path = require('node:path'), { stripTypeScriptTypes } = require('node:module')
if (require.main !== module) return
const home = require('node:os').homedir(), pw = require(process.env.PW_MODULE || home + '/.npm/_npx/9833c18b2d85bc59/node_modules/playwright')
const EXE = home + '/Library/Caches/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-mac-arm64/chrome-headless-shell'
const results = [], check = (name, ok, seen) => { results.push(!!ok); console.log((ok ? 'PASS ' : 'FAIL ') + name + (ok ? '' : ' | ' + JSON.stringify(seen))) }
const shots = process.argv[2], at = p => path.join(__dirname, '..', p)
if (shots) fs.mkdirSync(shots, { recursive: true })
const code = p => stripTypeScriptTypes(fs.readFileSync(at(p), 'utf8')).replace(/^import .*$/gm, '').replace(/^export /gm, '')
const css = [at('design/theme.css'), ...fs.readdirSync(at('blocks')).filter(f => f.endsWith('.css')).map(f => at('blocks/' + f))].map(f => fs.readFileSync(f, 'utf8')).join('\n')
const art = 'data:image/png;base64,' + fs.readFileSync(at('design/art/engineer.neutral.png')).toString('base64')
const page_ = `<!DOCTYPE html><meta charset="utf-8"><style>${css}</style><body><main-host class="development" id="root" style="display:block;height:auto;overflow:visible"><div class="journey" style="padding:24px;max-width:900px">
  <section id="inline"></section><p style="height:200px"></p><button id="row" style="display:block;width:100%;min-height:60px">A row</button><p style="height:900px"></p></div></main-host><script>
const e = x => String(x).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])
${code('components/card.ts')}
${code('browser/sheet.ts')}
window.pressed = []; window.shut = 0
window.card = (n, form) => cardHTML({ id: 'c' + n, who: { face: '<img class="face" alt="" src="${art}">', name: 'Engineer set this aside', where: 'On Add snooze · 5:00 AM' }, title: 'Reminders send twice when the clocks change', lines: ['One night a year. Nobody misses one.'],
  body: form ? '<form><label for="t">Why</label><textarea id="t"></textarea></form>' : '',
  choices: Array.from({ length: n }, (_, i) => ({ title: i ? 'Choice ' + (i + 1) : 'Add to the plan', follows: 'You approve the change before work starts', icon: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor"><path d="M8 3v10M3 8h10"/></svg>', pick: !i, attrs: { 'data-mine': String(i), 'data-odd': '"><b>' } })),
  actions: ['Edit', 'Ask First mate', 'Drop'].map(words => ({ words, attrs: { 'data-act': words } })) })
document.getElementById('inline').innerHTML = card(2).replace('id="c2"', 'id="in"')
window.show = (n, form) => { window.now = card(n, form); window.sheet = openSheet(document.getElementById('root'), { draw: () => window.now, from: () => document.getElementById('row'), press: b => window.pressed.push(b.dataset.mine ?? b.dataset.act), done: () => window.shut++ }) }
</script>`
;(async () => {
  const browser = await pw.chromium.launch({ executablePath: EXE, headless: true, args: ['--disable-background-networking'] })
  try {
    for (const [width, theme] of [[1200, 'fieldnotes'], [390, 'fieldnotes'], [1200, 'midnight'], [390, 'midnight']]) {
      const page = await browser.newPage({ viewport: { width, height: 844 } }), say = `${width} ${theme}: `, errors = [], open = () => page.locator('dialog[data-sheet]').count()
      page.on('pageerror', x => errors.push(String(x)))
      page.setDefaultTimeout(5000)
      await page.route('**/*', r => r.abort())
      await page.setContent(page_)
      await page.evaluate(t => { document.documentElement.dataset.theme = t }, theme)
      const shot = async name => { if (shots) await page.screenshot({ path: path.join(shots, `${width}-${theme}-${name}.png`) }) }
      await shot('inline')
      check(say + 'it stands in a page, with its title a heading and each choice a button of the caller’s', await page.evaluate(() => { const c = document.querySelector('#inline [data-card]'); return c.querySelector('h3').id === c.getAttribute('aria-labelledby') || !!c.querySelector('h3') && [...c.querySelectorAll('button[data-mine]')].every(b => b.dataset.odd === '"><b>') }))
      await page.locator('#row').click(); await page.evaluate(() => window.show(2)); await page.waitForTimeout(400); await shot('open')
      const box = page.locator('[data-sheet-box]'), size = await box.boundingBox(), row = await page.locator('#row').boundingBox()
      check(say + 'it opens beside its row, or at the foot of a phone', width < 768 ? size.x === 0 && size.width === width && Math.abs(size.y + size.height - 844) < 1 : Math.abs(size.x + size.width - row.x - row.width) < 1 && size.y >= 0 && size.y + size.height <= 844, size)
      check(say + 'the focus is in it, and can’t leave it', await page.evaluate(() => document.querySelector('[data-sheet]').contains(document.activeElement)))
      for (let i = 0; i < 9; i++) await page.keyboard.press('Tab')
      check(say + 'nor by Tab', await page.evaluate(() => document.activeElement === document.body || document.querySelector('[data-sheet]').contains(document.activeElement)))
      await box.getByRole('button', { name: 'Add to the plan' }).click()
      check(say + 'a press is the caller’s, and leaves it open', (await page.evaluate(() => window.pressed.join())) === '0' && await open() === 1)
      await page.keyboard.press('Escape')
      check(say + 'Escape closes it, and the focus is back on its row', await open() === 0 && await page.evaluate(() => document.activeElement.id === 'row' && window.shut === 1))
      await page.evaluate(() => window.show(2)); await page.mouse.click(5, 5)
      check(say + 'a press outside closes it, once', await open() === 0 && await page.evaluate(() => window.shut === 2))
      // More than the window holds.
      await page.evaluate(() => window.show(14)); await page.waitForTimeout(400); await shot('long')
      check(say + 'with fourteen choices nothing scrolls inside the card, and the last can be reached', await box.evaluate(b => b.scrollHeight <= b.clientHeight + 1 && b.offsetHeight > innerHeight) && await (async () => { const last = box.getByRole('button', { name: 'Choice 14' }); await last.scrollIntoViewIfNeeded(); const r = await last.boundingBox(); return r.y >= 0 && r.y + r.height <= 844 })())
      await page.evaluate(() => window.sheet.close())
      await page.evaluate(() => window.show(0, true)); await page.locator('#t').fill('My words'); await page.evaluate(() => { const v = document.querySelector('#t'); v.setSelectionRange(2, 4); window.now = window.now.replace('</textarea>', 'My words</textarea>').replace('5:00', '5:01'); window.sheet.draw() })
      check(say + 'drawn again, the caret stays', await page.evaluate(() => { const v = document.activeElement; return v.id === 't' && v.selectionStart === 2 && v.selectionEnd === 4 }))
      await page.evaluate(() => { window.now = undefined; window.sheet.draw() })
      check(say + 'with nothing left to draw, it closes', await open() === 0)
      if (width < 768) {
        const pull = async far => { await page.evaluate(() => window.show(2)); await page.waitForTimeout(400); const y = (await box.boundingBox()).y + 12; await page.mouse.move(195, y); await page.mouse.down(); await page.mouse.move(195, y + far, { steps: 4 }); await page.mouse.up() }
        await pull(40); check(say + 'pulled a little, it goes back', await open() === 1 && Math.abs((await box.boundingBox()).y + (await box.boundingBox()).height - 844) < 1)
        await page.evaluate(() => window.sheet.close()); await pull(200); check(say + 'pulled down, it closes', await open() === 0)
      }
      check(say + 'no error on the page', !errors.length, errors)
      await page.close()
    }
  } catch (error) { check('ran to the end', false, String(error.stack)) } finally { await browser.close() }
  console.log(`${results.filter(Boolean).length}/${results.length}`)
  process.exit(results.every(Boolean) ? 0 : 1)
})()
