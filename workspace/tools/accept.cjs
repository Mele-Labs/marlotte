const browser = require('./check.cjs')
browser(async (p, a) => {
  const click = (id) =>
    p
      .locator('[data-do="' + id + '"]')
      .first()
      .click()
  const modal = (id) => p.locator('dialog [data-do="' + id + '"]').click()
  const event = (label) => p.locator('select').selectOption({ label })
  const has = async (str) => a.ok((await p.locator('body').innerText()).includes(str), str)
  const draft = p.locator('textarea')
  await draft.fill('Private text <x>')
  await draft.evaluate((el) => el.setSelectionRange(2, 7))
  await click('ref:nav')
  await modal('back')
  await click('ref:notes')
  await modal('attach:notes')
  await click('ref:notes')
  await modal('back')
  a.equal(await p.locator('.chip').count(), 2)
  await p.reload()
  a.deepEqual(
    await draft.evaluate((el) => [
      el.value,
      el.selectionStart,
      el.selectionEnd,
      el === document.activeElement,
    ]),
    ['Private text <x>', 2, 7, true],
  )
  await click('address')
  await modal('to:navigator')
  await click('scope')
  await has('Studio · North')
  await has('Read only')
  await has('Edit and test')
  await modal('route')
  await modal('account:Studio · Harbor')
  await modal('back')
  await event('Offline account')
  await click('scope')
  await has('Connection unavailable')
  await modal('back')
  await event('Restore account')
  await click('scope')
  await modal('submit')
  await has('Attempt 1 · Studio · Harbor · accepted')
  a.equal(await draft.inputValue(), '')
  await click('stop:1')
  await has('stop requested')
  await event('Confirm stop')
  await has('stopped')
  await draft.fill('Follow up')
  await event('Lose next receipt')
  await click('scope')
  await modal('submit')
  await has('Submission unconfirmed')
  await draft.fill('Another draft')
  await event('Confirm receipt')
  await has('Attempt 2')
  a.equal(await draft.inputValue(), 'Another draft')
  console.log(
    'PASS resources, reference identity, reload, routing, unavailable hold, accepted, stop, lost reply and changed draft',
  )
  for (const [name, label] of [
    ['Prior work unknown', 'Independence unverified'],
    ['Correct revision', 'Awaiting a fresh review'],
    ['Reassess', 'Awaiting approval'],
    ['Approval recorded', 'Review complete'],
    ['Change wording', 'Technical review retained'],
    ['Change head', 'Delivery held'],
  ]) {
    await event(name)
    await click('evidence')
    await has(label)
    await has('second page disappeared')
    await modal('back')
  }
  await event('Branch only')
  await has('Draft PR status unknown')
  await event('Interrupt')
  await has('Couldn’t verify')
  a.equal(await p.locator('nav').count(), 0)
  a.equal(await draft.inputValue(), 'Another draft')
  await click('check')
  await has('Attempt 2')
  console.log(
    'PASS dissent, correction, fresh assessment, wording, changed revision, interruption, status',
  )
  await click('go:Pages')
  await click('voyage:Design system')
  await draft.fill('Voyage')
  await click('return')
  a.equal(await p.evaluate(() => document.activeElement.dataset.do), 'go:Pages')
  await click('go:Home')
  a.equal(await draft.inputValue(), 'Another draft')
  await click('go:Conversations')
  a.equal(await draft.inputValue(), '')
  await click('participants')
  await modal('invite:lookout')
  await has('In conversation')
  await click('mention')
  await modal('insert:carpenter')
  a.equal(await draft.inputValue(), '@Carpenter ')
  await click('go:Workspace')
  const order = () => p.locator('[data-block]').evaluateAll((xs) => xs.map((x) => x.dataset.block))
  const handle = p.locator('.handle').first()
  await handle.press('Space')
  await handle.press('ArrowDown')
  await handle.press('Escape')
  a.deepEqual(await order(), ['nav', 'notes', 'source'])
  await click('copy:nav')
  a.deepEqual(await order(), ['nav', 'notes', 'source', 'view-1'])
  await click('hide:nav')
  a.deepEqual(await order(), ['notes', 'source', 'view-1'])
  await click('undo')
  await click('undo')
  await p.locator('.handle').first().press('ArrowDown')
  a.deepEqual(await order(), ['notes', 'nav', 'source'])
  await click('undo')
  a.deepEqual(await order(), ['nav', 'notes', 'source'])
  const drag = async (selector, delta, cancel = false) => {
    const box = await p.locator(selector).first().boundingBox()
    await p.mouse.move(box.x + 6, box.y + 5)
    await p.mouse.down()
    await p.mouse.move(box.x + 6, box.y + 5 + delta, { steps: 10 })
    if (cancel) await p.keyboard.press('Escape')
    await p.mouse.up()
  }
  await drag('.handle', 230, true)
  a.deepEqual(await order(), ['nav', 'notes', 'source'])
  await drag('.handle', 275)
  a.deepEqual(await order(), ['notes', 'nav', 'source'])
  await click('undo')
  await drag('.resize', 60)
  a.equal((await p.locator('[data-block]').first().boundingBox()).height, 220)
  await click('undo')
  a.equal((await p.locator('[data-block]').first().boundingBox()).height, 160)
  console.log(
    'PASS contextual return, participants, mention, spatial pointer and keyboard, cancel, resize and undo',
  )
  await p.keyboard.press('Meta+k')
  await modal('go:Home')
  await p.emulateMedia({ reducedMotion: 'reduce' })
  for (const width of [1440, 1180, 1024, 768, 390, 320]) {
    await p.setViewportSize({ width, height: 800 })
    for (const k of [0, 1]) {
      await p.click('#theme')
      a.equal(await p.evaluate(() => document.body.scrollWidth), width)
      a.equal(await p.locator('nav').isVisible(), width >= 1024)
      a.equal(
        await p
          .locator('button')
          .evaluateAll((xs) => xs.every((x) => x.getAttribute('aria-label') || x.textContent.trim())),
        true,
      )
    }
  }
  await p.click('#profile')
  await p.waitForSelector('textarea')
  await has('No connection')
  a.equal(await draft.inputValue(), '')
  console.log('PASS browser matrix, reduced motion, button labels, empty profile')
})
