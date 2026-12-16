const { resolve } = require('node:path')
const { pathToFileURL } = require('node:url')
const out = process.env.OUT
if (!out) throw Error('Set OUT to an existing render directory with the pinned index.html')
require('./check.cjs')(async (p, a) => {
  await p.goto(pathToFileURL(resolve(out, 'index.html')).href)
  console.log('Captured', await p.title())
  for (const width of [1180, 590, 390]) {
    await p.setViewportSize({ width, height: width === 1180 ? 900 : 740 })
    for (const theme of ['midnight', 'fieldnotes']) {
      await p.evaluate(() => sessionStorage.clear())
      await p.reload()
      if (theme === 'fieldnotes') await p.click('#theme')
      const shot = async (name) => {
        await p.mouse.move(0, 0)
        await p.waitForTimeout(120)
        await p.screenshot({ path: resolve(out, theme + '-' + width + '-' + name + '.png') })
      }
      const key = (k) => p.keyboard.press(k)
      const act = (name) =>
        p
          .locator('[data-do="' + name + '"]')
          .first()
          .press('Enter')
      await shot('home')
      await act('address')
      await shot('recipient')
      await key('Escape')
      await act('evidence')
      await p.locator('summary').first().press('Enter')
      await shot('assessment')
      await key('Escape')
      await act('ref:notes')
      await act('attach:notes')
      await p
        .locator('textarea')
        .fill(
          'Keep both pages when their titles match.\nCompare the two sources and explain which change belongs in the handbook.\nLeave both navigation examples attached when you return.',
        )
      await shot('draft')
    }
  }
})
