const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const { join } = require('node:path')
const { board } = require('./board.cjs')
const { library, mapped, detect, sidecar, sha } = require('./components.cjs')
const { launch, specimen, snapshot } = require('./browser.cjs')
const { decode } = require('./pixels.cjs')

test('pixel candidates, catalogue matches, gaps, and the accessible review board', async () => {
  const lib = library()
  assert(lib.ids.has('nav-row'))
  const browser = await launch()
  try {
    const html = fs.readFileSync(join(__dirname, 'toggle.html'), 'utf8')
    for (const theme of ['midnight', 'fieldnotes']) {
      const p = await specimen(browser, html, 1024, theme)
      const image = await p.screenshot()
      const m = await snapshot(p)
      const dom = mapped(
        m.boxes.filter((b) => b.component).map((b) => ({ ...b.component, rect: b.rect })),
        lib,
      )
      assert.deepEqual(
        dom.map((r) => r.kind),
        ['gap', 'mapped', 'candidate'],
      )
      assert.equal(dom[0].label, 'custom-notice-toggle')
      const matches = detect(decode(image))
      assert.equal(
        matches.filter((x) => x.label === 'Possible toggle').length,
        1,
        JSON.stringify(matches),
      )
      assert.throws(() => sidecar({ sha256: 'wrong' }, image, lib), /different capture/)
      const script = '</script><script>document.body.remove()</script>'
      const pins = sidecar(
        { sha256: sha(image), regions: [{ rect: [20, 20, 60, 24], id: 'unregistered', note: script }] },
        image,
        lib,
      )
      const htmlBoard = board(image, 1024, 900, [...dom, ...pins], script, lib.hash)
      const b = await browser.newPage({ offline: true, viewport: { width: 1440, height: 900 } })
      b.setDefaultTimeout(3000)
      await b.setContent(htmlBoard)
      assert.equal(await b.locator('h1').textContent(), script)
      assert.equal(await b.locator('.card').count(), 4)
      await b.click('[data-filter=issues]')
      assert.equal(await b.locator('.marker').count(), 2)
      await b.locator('.marker').first().click()
      assert(
        await b
          .locator('.card')
          .first()
          .evaluate((el) => document.activeElement === el),
      )
      await b.click('[data-filter=none]')
      assert.equal(await b.locator('.marker').count(), 0)
      await b.click('#open')
      assert(await b.locator('dialog').isVisible())
      await b.keyboard.press('Escape')
      await b.setViewportSize({ width: 360, height: 780 })
      await b.click('[data-filter=all]')
      assert(await b.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
      await b.close()
      await p.close()
    }
  } finally {
    await browser.close()
  }
})
