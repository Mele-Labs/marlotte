const { test, before, after } = require('node:test')
const assert = require('node:assert/strict')
const { readFileSync } = require('node:fs')
const { join } = require('node:path')
const { createHash } = require('node:crypto')
const { read } = require('./journey.test.cjs')
const { launch, specimen, snapshot } = require('./browser.cjs')
const { selection, pixels, decode } = require('./pixels.cjs')
const { audit } = require('./metrics.cjs')
let browser
before(async () => {
  browser = await launch()
})
after(async () => {
  await browser?.close()
})
const colors = {
  midnight: { fill: '263a46', edge: '263a46' },
  fieldnotes: { fill: 'd5e4d9', edge: '2e5a44' },
}
const css = read('design/theme.css')
const group = { rows: 'nav .item', detail: 'main', key: 'data-id', expected: 'B' }
for (const [theme, paint] of Object.entries(colors)) {
  test(theme + ' — production navigation styles and Study 09 fault injections', async () => {
    // Duplicate names. Only the independent fixture id identifies the chosen item.
    const html =
      '<!doctype html><html lang="en"><style>' +
      css +
      '</style><body><main-host class="development" style="--scale:1"><nav>' +
      ['A', 'B', 'C']
        .map(
          (id) =>
            '<button class="nav item" data-id="' +
            id +
            '" ' +
            (id === 'B' ? 'aria-current="page"' : '') +
            '><span></span>Navigation notes</button>',
        )
        .join('') +
      '</nav><main data-id="B">Second resource</main></main-host>'
    const page = await specimen(browser, html, 1024, theme)
    try {
      const check = async (errors) => {
        const got = await selection(page, { ...group, ...paint })
        assert.deepEqual(got.errors, errors, JSON.stringify(got))
      }
      await check([])
      await page
        .locator('.item:not([aria-current])')
        .evaluateAll((rows) => rows.forEach((el) => el.setAttribute('aria-current', 'false')))
      const broken = await page.addStyleTag({
        content:
          '.item[aria-current]{background:var(--selection);outline:1px solid var(--selection-edge);outline-offset:-1px}',
      })
      await check(['selection-fill', 'selection-edge'])
      await broken.evaluate((el) => el.remove())
      const fixed = await page.addStyleTag({
        content: '.item[aria-current="false"]{background:transparent!important;outline:none!important}',
      })
      await check([])
      const wrong = await page.addStyleTag({
        content:
          '.item[data-id="B"]{background:transparent!important;outline:none!important}.item[data-id="A"][aria-current]{background:var(--selection)!important;outline:1px solid var(--selection-edge)!important;outline-offset:-1px}',
      })
      await check(['selection-fill', 'selection-edge'])
      await wrong.evaluate((el) => el.remove())
      const mask = await page.addStyleTag({
        content:
          '.item[data-id="B"]{position:relative}.item[data-id="B"]::after{content:"";position:absolute;inset:0 auto 0 0;width:1px;background:red}',
      })
      await check(['selection-edge'])
      await mask.evaluate((el) => el.remove())
      await page.locator('main').evaluate((el) => (el.dataset.id = 'A'))
      await check(['selection-detail'])
      await fixed.evaluate((el) => el.remove())
    } finally {
      await page.close()
    }
  })
}
test('offline measurement detects seeded defects and excludes specimen scripts', async () => {
  const page = await specimen(
    browser,
    `<!doctype html><html lang="en"><style>body{background:white}p{font:10px/11px monospace;color:#bbb;width:15px;white-space:nowrap;overflow:hidden}</style>
    <h3>DEMO</h3><p>${'word '.repeat(34)}</p><button tabindex="2"></button><img><script>document.body.remove()</script>`,
    360,
    'midnight',
  )
  try {
    const m = await snapshot(page)
    const result = audit(m)
    for (const id of [
      'accessible-name',
      'contrast',
      'heading-order',
      'heading-case',
      'ui-mono',
      'small-type',
      'clipping',
      'sentence-length',
      'line-height',
      'focus-order',
      'image-alt',
    ])
      assert(
        result.findings.some((f) => f.rule === id),
        id,
      )
    assert.deepEqual(result, audit(JSON.parse(JSON.stringify(m))))
    assert(m.renderedFonts.length)
    const first = decode(await page.screenshot())
    assert.equal(pixels(first, first).changed, 0)
    const copy = { ...first, data: Buffer.from(first.data) }
    copy.data[0] ^= 1
    assert.deepEqual(pixels(first, copy).bounds, [0, 0, 0, 0])
    assert.throws(() => pixels(first, { ...first, height: 1 }), /dimensions/)
    assert.throws(() => audit({ boxes: [] }), /measurable/)
  } finally {
    await page.close()
  }
})
const hashes = {
  Initial: 'dc93524d1cac1429f7ecf8c9841bf7b2089a4e64e3e75243e39c031320486285',
  Target: '0c0e76b71c34b4a7e4f067dea258fabdcb7b9897bd0be47be7340a2faa62b120',
}
for (const [name, hash] of Object.entries(hashes))
  test(
    'Study 09 R3 ' + name,
    { skip: !process.env.STUDY09_DIR && 'Set STUDY09_DIR to include the archived prototypes' },
    async () => {
      const html = readFileSync(join(process.env.STUDY09_DIR, 'Study09-R3-' + name + '.html'), 'utf8')
      assert.equal(createHash('sha256').update(html).digest('hex'), hash)
      const page = await specimen(browser, html, 1440, 'midnight', true)
      try {
        async function check(theme, id, title) {
          await page.mouse.move(0, 0)
          assert.equal(await page.locator('#detail h2').innerText(), title)
          // This prototype uses a title in its detail pane, with no data-id.
          const result = await selection(page, {
            rows: '#rows .entry',
            detail: '#detail h2',
            key: 'data-a',
            expected: id,
            detailTitle: title,
            ...colors[theme],
          })
          assert.deepEqual(result.errors, [], JSON.stringify(result))
        }
        for (const theme of ['midnight', 'fieldnotes']) {
          assert.equal(await page.locator('html').getAttribute('data-theme'), theme)
          await page.click('[data-a=row1]')
          await check(theme, 'row1', 'Check text contrast')
          await page.locator('[data-a=row2]').focus()
          await page.keyboard.press('Enter')
          await check(theme, 'row2', 'Review keyboard navigation')
          const input = page.locator('.collection input')
          await input.fill('zzzz')
          assert.equal(await page.locator('#rows .entry').count(), 0)
          assert.equal(await page.locator('#detail').innerText(), '')
          await input.fill('')
          await page.click('[data-a=row1]')
          await page.click('#theme')
          await check(theme === 'midnight' ? 'fieldnotes' : 'midnight', 'row1', 'Check text contrast')
        }
      } finally {
        await page.close()
      }
    },
  )
