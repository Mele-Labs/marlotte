const home = require('os').homedir()
const pw = require(process.env.PW_MODULE || home + '/.npm/_npx/9833c18b2d85bc59/node_modules/playwright')
const assert = require('node:assert/strict')
const url = require('url').pathToFileURL(require('path').resolve('preview/index.html')).href
module.exports = async (fn) => {
  assert.equal(
    require(
      (process.env.PW_MODULE || home + '/.npm/_npx/9833c18b2d85bc59/node_modules/playwright') +
        '/package.json',
    ).version,
    '1.66.0-alpha-2026-12-10',
  )
  const browser = await pw.chromium.launch({
    executablePath:
      home +
      '/Library/Caches/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-mac-arm64/chrome-headless-shell',
    args: ['--disable-background-networking'],
  })
  try {
    const context = await browser.newContext({ offline: true, viewport: { width: 1180, height: 900 } })
    const p = await context.newPage(),
      errors = []
    p.setDefaultTimeout(3000)
    p.on('pageerror', (e) => {
      errors.push(e.message)
      console.log(e.message)
    })
    p.on('request', (r) => {
      if (!r.url().startsWith('file:')) errors.push(r.url().slice(0, 50))
    })
    await p.goto(url)
    console.log(browser.version(), await p.title())
    await fn(p, assert)
    assert.deepEqual(errors, [])
  } finally {
    await browser.close()
  }
}
if (require.main === module)
  module.exports(async (p, a) => {
    const shot = async (name) => {
      if (process.env.OUT) await p.screenshot({ path: process.env.OUT + '/' + name + '.png' })
    }
    const click = (id) =>
      p
        .locator('[data-do="' + id + '"]')
        .first()
        .click()
    await shot('midnight')
    a.equal(await p.locator('img').evaluateAll((xs) => xs.every((x) => x.naturalWidth > 0)), true)
    const t = p.locator('textarea')
    await t.evaluate((el) => {
      el.focus()
      el.setSelectionRange(2, 7)
    })
    await click('evidence')
    await shot('finding')
    await p.keyboard.press('Escape')
    a.equal(await p.evaluate(() => document.activeElement.dataset.do), 'evidence')
    await click('evidence')
    await p.locator('dialog [data-do=back]').focus()
    await p.keyboard.press('Enter')
    a.deepEqual(
      await t.evaluate((el) => [el === document.activeElement, el.selectionStart, el.selectionEnd]),
      [true, 2, 7],
    )
    await click('address')
    await p.locator('dialog [data-do="to:navigator"]').click()
    await click('scope')
    await shot('scope')
    await click('back')
    await p.click('#theme')
    await shot('fieldnotes')
    await p.setViewportSize({ width: 390, height: 800 })
    await shot('narrow')
    a.equal(await p.evaluate(() => document.body.scrollWidth), 390)
    console.log('PASS W1.1')
  })
