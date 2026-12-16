require('./check.cjs')(async (p, a) => {
  const click = (action) =>
    p
      .locator('[data-do="' + action + '"]')
      .first()
      .click()
  const pick = (label) => p.locator('select').selectOption({ label })
  const t = p.locator('textarea')
  const state = () => p.evaluate(() => JSON.parse(sessionStorage.getItem('marlotte.w1.5.false')).state)
  const settle = () =>
    p.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))))
  await pick('Lose next receipt')
  await click('scope')
  await click('submit')
  await t.fill('A newer draft')
  await pick('Assignment event')
  await pick('Mismatched receipt')
  await pick('Disconnect')
  await pick('Queue late receipt')
  await p.reload()
  a.equal((await state()).pending.id, 1)
  await pick('Recover connection')
  a.equal((await state()).submitted.length, 1)
  a.equal(await t.inputValue(), 'A newer draft')
  await pick('Lose next receipt')
  await click('scope')
  await click('submit')
  await p.reload()
  a.equal((await state()).pending.id, 2)
  await pick('Queue late receipt')
  await p.reload()
  a.equal((await state()).submitted.length, 2)
  a.equal((await state()).pending, undefined)
  console.log(
    'PASS queued receipt on reconnect and return, generic and wrong receipts ignored, stale receipt distinct',
  )
  await p.setViewportSize({ width: 360, height: 740 })
  await p.getByText('Report examples', { exact: true }).click()
  await p.waitForSelector('[data-do="ref:example-report"]')
  await t.fill(
    'Synthetic private text.\nKeep the second Navigation notes page in view.\nPreserve both distinct pages and the original check.',
  )
  await t.evaluate((t) => t.setSelectionRange(2, 7))
  await settle()
  const row = p.locator('[data-do="ref:example-report"]')
  await row.focus()
  await settle()
  const position = () =>
    row.evaluate((r) => [
      r === document.activeElement,
      document.querySelector('main').scrollTop,
      r.getBoundingClientRect().bottom < innerHeight,
    ])
  const expected = await position()
  a.ok(expected[0] && expected[1] > 0 && expected[2])
  for (const labels of [
    ['Duplicate observation'],
    ['Delayed observation'],
    [
      'Disconnect',
      'Withdraw permission',
      'Recover connection',
      'Restore permission',
      'Recover connection',
    ],
    ['Empty replay', 'Recover connection'],
    ['reload'],
  ]) {
    for (const label of labels)
      if (label === 'reload') await p.reload()
      else await pick(label)
    await settle()
    a.deepEqual(await position(), expected, labels.join(' '))
    a.deepEqual(await t.evaluate((t) => [t.selectionStart, t.selectionEnd]), [2, 7])
  }
  console.log('PASS report row focus, scroll and selection at 360 × 740', expected)
  await click('scope')
  a.equal(await p.locator('[data-do=submit],[data-do=route]').count(), 0)
  a.match(await p.locator('dialog[open]').innerText(), /Nothing is sent/)
  await p.keyboard.press('Escape')
  await click('ref:notes')
  await click('attach:notes')
  const chips = p.locator('.chip')
  a.match(await chips.first().innerText(), /design\/return/)
  a.match(await chips.last().innerText(), /guides\/pages/)
  await chips.last().click()
  await click('remove:notes')
  a.equal(await chips.count(), 1)
  a.match(await chips.first().innerText(), /design\/return/)
  console.log('PASS no report submission, both source paths, remove only intended reference')
})
