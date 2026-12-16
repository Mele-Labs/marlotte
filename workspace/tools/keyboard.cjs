require('./check.cjs')(async (p, a) => {
  const press = (k) => p.keyboard.press(k)
  const focus = () =>
    p.evaluate(() => document.activeElement.dataset.do || document.activeElement.tagName)
  const active = () => p.locator('dialog[open]').last()
  async function tabTo(name) {
    for (let n = 0; n < 60; n++) {
      if ((await focus()) === name) return
      await press('Tab')
    }
    throw Error('Missing Tab destination ' + name + ' got ' + (await focus()))
  }
  const enter = async (name) => {
    await tabTo(name)
    await press('Enter')
  }
  const selected = async () =>
    a.deepEqual(
      await p
        .locator('textarea')
        .evaluate((el) => [el === document.activeElement, el.selectionStart, el.selectionEnd]),
      [true, 2, 7],
    )
  // Clear on entry. Pending scroll and selection handlers in the old page can
  // otherwise save its multiline draft between clearing storage and reloading.
  await p.addInitScript(() => {
    if (sessionStorage.getItem('fresh-keyboard-case')) sessionStorage.clear()
  })
  for (const width of [1180, 590, 390]) {
    for (const theme of ['midnight', 'fieldnotes']) {
      await p.setViewportSize({ width, height: width === 1180 ? 900 : 740 })
      await p.evaluate(() => sessionStorage.setItem('fresh-keyboard-case', '1'))
      await p.reload()
      a.equal(await p.locator('textarea').inputValue(), 'Keep both pages when their titles match.')
      if (theme === 'fieldnotes') {
        await p.locator('#theme').press('Enter')
      }
      console.log(theme, width)
      await tabTo('TEXTAREA')
      await press('Meta+ArrowLeft')
      for (let i = 0; i < 2; i++) await press('ArrowRight')
      for (let i = 0; i < 5; i++) await press('Shift+ArrowRight')
      await selected()
      await enter('address')
      a.equal(await focus(), 'to:first-mate')
      a.ok(
        await p.evaluate(
          () =>
            document.querySelector('textarea').getBoundingClientRect().bottom <=
            document.querySelector('.chooser').getBoundingClientRect().top,
        ),
      )
      await press('ArrowRight')
      a.equal(await focus(), 'to:navigator')
      await press('Enter')
      await selected()
      await enter('address')
      a.equal(await focus(), 'to:navigator')
      await press('Escape')
      a.equal(await focus(), 'address')
      await press('Tab')
      await p.waitForTimeout(80)
      a.equal(await focus(), 'scope')
      await press('Enter')
      a.match(await active().innerText(), /Navigator · Studio · North/)
      await press('Escape')
      console.log('PASS selected 2–7, address, ArrowRight, Enter, reopen, Escape, Tab, scope')
      await enter('evidence')
      await enter('SUMMARY')
      await enter('proof:0:nav')
      a.match(await active().innerText(), /marlotte/)
      a.match(await active().innerText(), /e712bc4/)
      await press('Escape')
      a.equal(await focus(), 'proof:0:nav')
      a.equal(await p.locator('details[open]').count(), 1)
      await press('Escape')
      a.equal(await focus(), 'evidence')
      await press('Enter')
      await enter('SUMMARY')
      await enter('proof:0:notes')
      a.match(await active().innerText(), /handbook/)
      await enter('back')
      await selected()
      console.log('PASS reviewed sources, Escape → expanded control → Recent, direct return 2–7')
      await enter('add')
      await enter('ref:notes')
      await enter('attach:notes')
      await selected()
      const chips = p.locator('.chip')
      a.deepEqual(await chips.allTextContents(), [
        'Navigation notes · marlotte',
        'Navigation notes · handbook',
      ])
      await enter('ref:nav')
      a.equal(
        await active()
          .getByRole('button', { name: /Remove reference.*marlotte/ })
          .count(),
        1,
      )
      await enter('remove:nav')
      await selected()
      a.deepEqual(await chips.allTextContents(), ['Navigation notes · handbook'])
      await p.reload()
      await selected()
      if (width === 1180) {
        await enter('go:Pages')
        await enter('go:Home')
        await enter('evidence')
        await enter('back')
        await selected()
        console.log('PASS Pages → Home → evidence → draft 2–7')
      }
      const t = p.locator('textarea')
      const h = (await t.boundingBox()).height
      await press('Meta+a')
      await p.keyboard.insertText(
        'First line\nSecond line\nA long third line with enough words to require natural wrapping on a narrow screen.\nFourth line.',
      )
      const size = await t.evaluate((el) => [
        el.clientHeight,
        el.scrollHeight,
        getComputedStyle(el).resize,
      ])
      a.ok(size[0] > h)
      a.equal(size[0], size[1])
      a.equal(size[2], 'none')
      a.equal(await p.evaluate(() => document.body.scrollWidth), width)
      await enter('address')
      a.ok(
        await p.evaluate(
          () =>
            document.querySelector('textarea').getBoundingClientRect().bottom <=
            document.querySelector('.chooser').getBoundingClientRect().top,
        ),
      )
      await press('Escape')
      for (let step = 0; step < 5; step++) await press('Control+=')
      const scaled = await t.evaluate((el) => [
        el.clientHeight,
        el.scrollHeight,
        parseFloat(getComputedStyle(el).maxHeight),
      ])
      a.ok(scaled[0] >= Math.min(scaled[1], scaled[2]) - 1)
      a.ok(scaled[0] > size[0])
      console.log('PASS 150% text growth', scaled)
      console.log('PASS source-specific removal, reload, multiline growth and no draft overlap', h, size)
    }
  }
})
