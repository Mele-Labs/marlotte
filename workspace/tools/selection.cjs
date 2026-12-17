// Run from workspace. Use only a local synthetic preview. All browser requests intercepted.
const a = require('node:assert/strict'),
  fs = require('node:fs'),
  path = require('node:path')
const home = require('node:os').homedir()
const mod = process.env.PW_MODULE || home + '/.npm/_npx/9833c18b2d85bc59/node_modules/playwright'
const pw = require(mod),
  { PNG } = require(path.resolve(mod, '../playwright-core/lib/utilsBundle.js'))
const out = process.env.OUT || 'preview/selection'
fs.mkdirSync(out, { recursive: true })
const html = fs.readFileSync(process.env.HTML || 'preview/index.html')
const sha = require('crypto').createHash('sha256').update(html).digest('hex')
const before = process.argv.includes('--baseline')
if (before) a.equal(sha, '18b11b483bcb8f39b47a8e83e7fc07ec668a598c9a6ec52c739215f3fd421599')
const luminance = (hex) =>
  hex.match(/../g).reduce((v, x, i) => {
    const c = parseInt(x, 16) / 255
    return v + [0.2126, 0.7152, 0.0722][i] * (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
  }, 0)
function contrast(x, y) {
  const l = luminance(x),
    r = luminance(y)
  return (Math.max(l, r) + 0.05) / (Math.min(l, r) + 0.05)
}
function pixels(img, x, y, w, h) {
  const colors = new Map()
  for (let j = y; j < y + h; j++)
    for (let i = x; i < x + w; i++) {
      const n = 4 * (j * img.width + i)
      const hex = img.data.subarray(n, n + 3).toString('hex')
      colors.set(hex, (colors.get(hex) || 0) + 1)
    }
  const bg = [...colors].sort((a, b) => b[1] - a[1])[0][0]
  const fg = [...colors.keys()].sort((a, b) => contrast(b, bg) - contrast(a, bg))[0]
  // Also require a cluster of ink pixels so a lone caret cannot pass the check.
  const inkPixels = [...colors].reduce((n, [c, count]) => n + (contrast(c, bg) >= 4.5 ? count : 0), 0)
  return { bg, fg, inkPixels, ratio: contrast(fg, bg) }
}
async function run(engine) {
  const visible = engine === 'webkit'
  const b = await pw[engine].launch({
    headless: !visible,
    executablePath: visible
      ? home + '/Library/Caches/ms-playwright/webkit-2336/pw_run.sh'
      : home +
        '/Library/Caches/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-mac-arm64/chrome-headless-shell',
    args: visible
      ? []
      : ['--single-process', '--no-zygote', '--disable-gpu', '--disable-background-networking'],
  })
  try {
    const p = await b.newPage({ offline: !visible, deviceScaleFactor: 1 })
    const errors = []
    p.on('pageerror', (e) => errors.push(e.message))
    const local = 'https://w11.invalid/'
    await p.route('**/*', (r) =>
      r.request().url() === local ? r.fulfill({ body: html, contentType: 'text/html' }) : r.abort(),
    )
    p.setDefaultTimeout(5000)
    await p.goto(local)
    await p.bringToFront()
    console.log(engine, b.version(), visible ? 'headed' : 'headless', await p.title(), sha)
    const key = (k) => p.keyboard.press(k),
      t = p.locator('textarea')
    const tab = async (target) => {
      for (let j = 0; j < 45; j++) {
        if (await target.evaluate((e) => document.activeElement === e)) return
        await key(visible ? 'Alt+Tab' : 'Tab')
      }
      throw Error('Tab missed ' + target)
    }
    const settle = () =>
      p.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))))
    for (const theme of ['midnight', 'fieldnotes']) {
      if (theme === 'fieldnotes') await p.click('#theme')
      for (const width of [1180, 390]) {
        await p.setViewportSize({ width, height: width === 390 ? 844 : 900 })
        const prefix = engine + '-' + theme + '-' + width
        const shot = async (name) => {
          await settle()
          return PNG.sync.read(
            await p.screenshot({ path: path.join(out, prefix + '-' + name + '.png'), scale: 'css' }),
          )
        }
        async function capture(name, value) {
          await settle()
          const meta = await t.evaluate((el) => {
            const r = el.getBoundingClientRect(),
              style = getComputedStyle(el)
            const m = document.createElement('canvas').getContext('2d')
            m.font = style.fontSize + ' ' + style.fontFamily
            return {
              x: Math.round(r.x + parseFloat(style.paddingLeft)),
              y: Math.round(r.y + parseFloat(style.paddingTop)),
              width: Math.floor(m.measureText('Keep').width),
              height: Math.floor(parseFloat(style.lineHeight)),
              focus: [document.hasFocus(), el === document.activeElement, document.visibilityState],
              range: [el.selectionStart, el.selectionEnd],
              text: el.value,
              growth: el.clientHeight,
              rings: [...el.closest('.composer').querySelectorAll('*'), el.closest('.composer')]
                .filter((x) => getComputedStyle(x).outlineStyle !== 'none')
                .map((x) => x.className),
            }
          })
          const { x, y, width: w, height: h } = meta
          a.deepEqual(meta.focus, [true, true, 'visible'])
          a.deepEqual(meta.range, [0, 4])
          a.equal(meta.text, value)
          a.deepEqual(meta.rings, ['composer'])
          const img = await shot(name)
          a.equal(img.width, width)
          const selected = pixels(img, x + 1, y + 2, w - 2, h - 4),
            adjacent = pixels(img, x + w + 6, y + 2, 53, h - 4)
          const distinct = contrast(selected.bg, adjacent.bg)
          delete meta.text
          console.log(prefix, name, JSON.stringify({ ...meta, selected, adjacent, distinct }))
          if (!before) {
            a.ok(selected.ratio >= 4.5 && selected.inkPixels >= 8)
            a.ok(distinct >= 3)
            a.ok(adjacent.ratio >= 4.5)
          }
          return meta.growth
        }
        const first = 'Keep both pages.',
          draft = first + '\nPreserve the selection.\nCheck their sources.\nReturn to this draft.'
        const select = async (value) => {
          await t.fill(value)
          await key('Meta+ArrowUp')
          await key('Home')
          for (let i = 0; i < 4; i++) await key('Shift+ArrowRight')
        }
        await select(first)
        const initial = await capture('direct', first)
        await select(draft)
        const e = p.locator('[data-do=evidence]').first(),
          address = p.locator('[data-do=address]')
        await tab(address)
        await key('Enter')
        await key('Escape')
        await settle()
        a.ok(await address.evaluate((x) => x === document.activeElement))
        await tab(e)
        await key('Enter')
        const summary = p.locator('dialog[open] summary').first()
        await tab(summary)
        await key('Enter')
        for (const source of ['marlotte', 'handbook']) {
          const row = p
            .locator('details[open]')
            .getByRole('button', { name: new RegExp(source) })
            .first()
          await tab(row)
          await key('Enter')
          a.equal(await p.locator('dialog[open]').count(), 2)
          await key('Escape')
          await settle()
          a.ok(await row.evaluate((x) => x === document.activeElement && x.closest('details').open))
          if (source === 'handbook') {
            const gap = await row.evaluate((x) => {
              const s = getComputedStyle(x)
              return (
                x.nextElementSibling.getBoundingClientRect().top -
                x.getBoundingClientRect().bottom -
                parseFloat(s.outlineWidth) -
                parseFloat(s.outlineOffset)
              )
            })
            console.log(prefix, 'clearance', gap)
            await shot('handbook')
            if (!before) a.ok(gap >= 4)
          }
        }
        await key('Escape')
        await settle()
        a.ok(await e.evaluate((x) => x === document.activeElement))
        await key('Enter')
        await tab(p.getByRole('button', { name: 'Return to draft' }).first())
        await key('Enter')
        a.ok((await capture('restored', draft)) > initial)
        await p.reload()
        a.ok((await capture('reload', draft)) > initial)
      }
    }
    if (!visible && !before) {
      await p.emulateMedia({ contrast: 'more' })
      a.ok(
        await t.evaluate(
          (el) =>
            matchMedia('(prefers-contrast: more)').matches &&
            !matchMedia('(prefers-contrast: no-preference)').matches,
        ),
      )
      console.log('PASS contrast preference emulation')
      await p.emulateMedia({ contrast: 'no-preference' })
      await p.emulateMedia({ forcedColors: 'active' })
      a.ok(
        await t.evaluate(
          (el) =>
            matchMedia('(forced-colors: active)').matches &&
            getComputedStyle(el).forcedColorAdjust === 'auto' &&
            !matchMedia('(forced-colors: none)').matches,
        ),
      )
      await p.screenshot({ path: path.join(out, 'chromium-forced.png') })
      console.log('PASS forced colors emulation, system control')
    }
    a.deepEqual(errors, [])
  } finally {
    await b.close()
  }
}
run(process.argv[2]).catch((e) => {
  console.error(e)
  process.exitCode = 1
})
