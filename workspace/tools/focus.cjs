const path = require('node:path')
require('./check.cjs')(async (p, a) => {
  for (const file of ['checkpoint', 'index']) {
    await p.goto(require('node:url').pathToFileURL(path.resolve('preview/' + file + '.html')).href)
    await p.evaluate(() => sessionStorage.clear())
    await p.reload()
    await p.locator('[data-do="ref:notes"]').first().click()
    await p.locator('[data-do="attach:notes"]').click()
    for (const theme of ['midnight', 'fieldnotes']) {
      if (theme === 'fieldnotes') await p.click('#theme')
      for (const width of [1180, 390]) {
        await p.setViewportSize({ width, height: 860 })
        await p.locator('textarea').focus()
        const rings = () =>
          p
            .locator('.composer,.composer *')
            .evaluateAll((els) =>
              els
                .filter((x) => getComputedStyle(x).outlineStyle !== 'none')
                .map((x) => [x.className, getComputedStyle(x).outlineOffset]),
            )
        a.deepEqual(await rings(), [['composer', '2px']])
        if (process.env.OUT)
          await p
            .locator('main')
            .screenshot({
              path: path.resolve(process.env.OUT, file + '-' + theme + '-' + width + '.png'),
            })
        await p.keyboard.press('Tab')
        a.deepEqual(await rings(), [['chip', '2px']])
        console.log('PASS single ring, text then first chip', await p.title(), theme, width)
      }
    }
  }
})
