// One page in a caller-owned, offline context. No listener or live transport.
module.exports = async function exercise(p, a, out) {
  const path = require('node:path')
  const button = (id) => p.locator('[data-do="' + id + '"]').first()
  const click = (id) => button(id).click()
  const event = (label) => p.selectOption('.dev select', { label })
  const draft = p.locator('textarea')
  const state = () =>
    p.evaluate(() => JSON.parse(sessionStorage.getItem('marlotte.ship.direct.3')).state.turn)
  const source = () =>
    p.evaluate(() => JSON.parse(sessionStorage.getItem('marlotte.ship.direct.3.sample')))
  const text = () => p.innerText('main')
  const check = async (re) => a.match(await text(), re)
  const key = (key) => p.keyboard.press(key)
  async function reset() {
    await Promise.all([p.waitForEvent('load'), p.click('#reset')])
    await p.waitForSelector('.opening')
  }
  async function steps() {
    for (const label of ['Launch', 'Send to connection', 'Acknowledge', 'Start work'])
      await event(label)
  }
  const shot = async (name) => {
    await p.waitForTimeout(120)
    a.ok(
      await p.evaluate(() =>
        [
          document.documentElement,
          ...document.querySelectorAll('main,.thread,.composer,.message'),
        ].every((el) => el.scrollWidth <= el.clientWidth + 1),
      ),
      name,
    )
    await p.screenshot({ path: path.join(out, name + '.png') })
  }
  const body = 'How can I tell two pages with the same title apart?'
  const active = () =>
    draft.evaluate((t) => [t === document.activeElement, t.selectionStart, t.selectionEnd])
  async function select(start, end) {
    await draft.evaluate(
      (t, [a, b]) => {
        t.focus()
        t.setSelectionRange(a, b)
        t.dispatchEvent(new Event('select'))
      },
      [start, end],
    )
  }
  for (const width of [1180, 360]) {
    for (const theme of ['midnight', 'fieldnotes']) {
      await p.setViewportSize({ width, height: width === 360 ? 740 : 900 })
      const prefix = theme + '-' + width + '-'
      await reset()
      await p.emulateMedia({ reducedMotion: theme === 'fieldnotes' ? 'reduce' : 'no-preference' })
      if (theme === 'fieldnotes') await p.click('#theme')
      a.equal(await p.locator('main-host').getAttribute('data-theme'), theme)
      await event('Step by step')
      if (theme === 'fieldnotes') {
        if (width === 360) await click('menu')
        await click('go:Home')
      }
      await draft.fill('   ')
      await key('Enter')
      a.equal((await state()).request, undefined)
      await draft.fill('🌎'.repeat(1025))
      await check(/4,096/)
      a.ok(await button('send-turn').isDisabled())
      await draft.fill('🌎'.repeat(1024))
      a.ok(await button('send-turn').isEnabled())
      await draft.fill('First')
      await key('Shift+Enter')
      await p.keyboard.type('Second')
      a.equal(await draft.inputValue(), 'First\nSecond')
      await draft.evaluate((t) => {
        t.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true }))
        t.dispatchEvent(
          new KeyboardEvent('keydown', { bubbles: true, key: 'Enter', isComposing: true }),
        )
        t.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true }))
      })
      a.equal((await state()).request, undefined)
      await draft.fill(body)
      await select(2, 7)
      await click('scope-turn')
      a.equal(await p.locator('dialog[open] .prose').textContent(), body)
      await key('Escape')
      await p.waitForFunction(() => document.activeElement.tagName === 'TEXTAREA')
      a.deepEqual(await active(), [true, 2, 7])
      const selection = await draft.evaluate((t) => {
        const s = getComputedStyle(t, '::selection')
        const l = (c) =>
          c
            .match(/\d+/g)
            .slice(0, 3)
            .map((n) => +n / 255)
            .map((x) => (x < 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4))
            .reduce((r, x, i) => r + x * [0.2126, 0.7152, 0.0722][i], 0)
        const a = l(s.color),
          b = l(s.backgroundColor)
        return [
          (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05),
          getComputedStyle(t).outlineStyle,
          getComputedStyle(t.closest('.composer')).outlineStyle,
        ]
      })
      a.ok(selection[0] >= 4.5)
      a.deepEqual(selection.slice(1), ['none', 'solid'])
      await shot(prefix + 'selection')
      if (width === 360) await click('send-turn')
      else await key('Enter')
      await key('Enter')
      a.equal(await draft.inputValue(), '')
      a.deepEqual(await active(), [true, 0, 0])
      a.equal((await state()).request.text, body)
      a.equal((await source()).records.length, 1)
      a.equal(await p.locator('.human').count(), 1)
      a.equal(await p.locator('.human .prose').textContent(), body)
      await check(/Accepted/)
      a.equal(await p.locator('details[open]').count(), 0)
      await draft.fill('another thought')
      await select(2, 7)
      const boundaries = []
      for (const label of ['Launch', 'Send to connection', 'Acknowledge', 'Start work']) {
        await event(label)
        boundaries.push(await p.innerText('summary'))
        a.deepEqual(await active(), [true, 2, 7])
      }
      a.deepEqual(boundaries, [
        'Connection started',
        'Message sent',
        'Message acknowledged',
        'Codex started working',
      ])
      a.equal(await p.innerText('.announce'), 'Codex started working')
      await shot(prefix + 'collapsed')
      await p.focus('summary')
      await key('Enter')
      await event('Partial output')
      a.equal(await p.evaluate(() => document.activeElement.tagName), 'SUMMARY')
      await click('stop-turn')
      await check(/Stop requested/)
      a.match(await p.innerText('.announce'), /Stop requested/)
      a.equal(await p.evaluate(() => document.activeElement.tagName), 'SUMMARY')
      a.equal(await p.locator('details[open]').count(), 1)
      a.equal(await p.locator('.answer').count(), 0)
      a.match(await p.locator('.thread').ariaSnapshot(), /Stop requested/)
      await shot(prefix + 'expanded')
      if (width === 360) {
        await draft.fill('another thought\nwith a second line')
        await select(2, 7)
        for (let n = 0; n < 5; n++) await key('Control+=')
        await shot(prefix + 'expanded-large')
        await key('Control+0')
        await draft.fill('another thought')
        await select(2, 7)
      }
      await event('Local exit')
      await check(/reply still possible/)
      await event('Complete reply')
      await check(/Late reply/)
      a.equal(await p.locator('.answer').count(), 1)
      a.equal(await draft.inputValue(), 'another thought')
      a.deepEqual((await active()).slice(1), [2, 7])
      await p.click('summary')
      await shot(prefix + 'late')
      for (let n = 0; n < 5; n++) await key('Control+=')
      await shot(prefix + 'large')
      await p.focus('.thread')
      await key('Tab')
      a.equal(await p.evaluate(() => document.activeElement.tagName), 'SUMMARY')
      a.ok(await p.locator('summary').evaluate((el) => el.matches(':focus-visible')))
      await p.locator('summary').scrollIntoViewIfNeeded()
      await shot(prefix + 'large-focused')
      await key('Control+0')
      await event('Withdraw permission')
      a.equal(await p.locator('article').count(), 0)
      a.equal(await draft.inputValue(), 'another thought')
      await shot(prefix + 'withdrawn')
      await event('Restore permission')
      a.equal(await p.locator('.answer').count(), 1)
      await click('send-turn')
      a.equal(await p.locator('.human').count(), 2)
      await click('stop-turn')
      await check(/Stopped/)
      console.log(
        prefix,
        'PASS Home or Conversations, 1 full body, IME event, Shift-Enter, UTF8, selected contrast',
        selection[0].toFixed(2),
        'focus, status',
        boundaries,
        'partial marker, expanded Stop, exit, late answer, D2, withdrawal, second Send',
      )
    }
  }
  await reset()
  await event('Step by step')
  await event('Lose next acknowledgement')
  await draft.fill(body)
  await key('Enter')
  await check(/Disconnected/)
  await draft.fill('D2 preserved')
  await select(1, 5)
  await p.reload()
  await check(/Disconnected/)
  a.deepEqual((await active()).slice(1), [1, 5])
  await shot('reopen-offline')
  const original = (await source()).records
  a.equal(original.length, 1)
  await event('Reconnect')
  await steps()
  await event('Complete reply')
  await check(/Reply history/)
  a.equal(await draft.inputValue(), 'D2 preserved')
  await shot('reconnected')
  const frozen = (await source()).records
  a.equal(frozen[0].id, original[0].id)
  await event('Duplicate observation')
  a.equal(await p.locator('.answer').count(), 1)
  for (const label of [
    'Stale observation',
    'Wrong history',
    'Wrong receipt',
    'Incomplete view',
    'Missing decision',
    'Conflicting reply',
  ]) {
    await event(label)
    a.equal(await p.locator('article').count(), 0, label)
    await event('Recover history')
    a.equal(await p.locator('.answer').count(), 1)
    a.deepEqual((await source()).records, frozen)
  }
  await p.reload()
  a.equal(await p.locator('.answer').count(), 1)
  console.log(
    'PASS lost acknowledgement → reload → read only → same identity → one answer, duplicate, stale, foreign, incomplete, missing, conflicting and corrected proofs',
  )
  await reset()
  await draft.fill(body)
  await click('scope-turn')
  await key('Escape')
  for (const label of ['Change account', 'Change scope']) {
    await event(label)
    a.ok(await button('scope-turn').isDisabled())
    await draft.focus()
    await key('Enter')
    a.equal((await state()).request, undefined)
    await event('Restore route')
  }
  await event('Lower limit')
  await draft.fill('x'.repeat(65))
  a.ok(await button('send-turn').isDisabled())
  await event('Restore route')
  await event('Fail next capture')
  await key('Enter')
  a.equal(await draft.inputValue(), 'x'.repeat(65))
  a.equal((await state()).request, undefined)
  await draft.fill(body)
  await event('Refuse next')
  await click('send-turn')
  await draft.fill('D2')
  await click('revise-turn')
  a.equal(await draft.inputValue(), body)
  await click('menu')
  await click('go:Home')
  await shot('home-revision')
  await click('swap-turn')
  a.equal(await draft.inputValue(), 'D2')
  await click('swap-turn')
  a.equal(await draft.inputValue(), body)
  await event('Withdraw permission')
  a.equal(await draft.inputValue(), 'D2')
  a.ok(!(await text()).includes(body))
  await event('Restore permission')
  await click('swap-turn')
  a.equal(await draft.inputValue(), body)
  await draft.fill('revision')
  await key('Enter')
  a.equal(await draft.inputValue(), 'D2')
  a.equal((await source()).records.length, 2)
  console.log(
    'PASS inspection cancelled, changed destination and scope blocked, lower cap, capture failure, refusal, revision and alternate draft',
  )
  for (const mode of [
    'Finish before stop',
    'Stop failed',
    'Lose stop acknowledgement',
    'Lose ownership',
    'Fail work',
  ]) {
    await reset()
    await event('Step by step')
    await draft.fill(body)
    await key('Enter')
    await steps()
    await event(mode)
    if (mode === 'Lose ownership') {
      await event('Fail work')
      await check(/Contact lost/)
      continue
    }
    if (mode === 'Fail work') {
      await check(/finish the reply/)
      continue
    }
    await click('stop-turn')
    if (mode === 'Stop failed') {
      await event(mode)
      await check(/Couldn’t stop/)
    }
    if (mode === 'Finish before stop') await check(/finished before Stop/)
    if (mode === 'Lose stop acknowledgement') {
      await check(/Disconnected/)
      await event('Reconnect')
      await check(/Stop requested/)
      a.match(await p.innerText('.announce'), /Stop requested/)
      a.equal(await p.evaluate(() => document.activeElement.tagName), 'SUMMARY')
    }
  }
  console.log('PASS too late, failed stop, unknown stop, lost ownership and failure')
  await reset()
  await event('Step by step')
  await draft.fill('line\n'.repeat(80))
  await key('Enter')
  await p.locator('.thread').evaluate((el) => {
    el.scrollTop = 100
  })
  await draft.fill('D2')
  await steps()
  a.equal(await p.locator('.thread').evaluate((el) => el.scrollTop), 100)
  await event('Wrong history')
  await event('Recover history')
  a.equal(await p.locator('.thread').evaluate((el) => el.scrollTop), 100)
  await event('Partial output')
  await click('jump-turn')
  await reset()
  await draft.fill(body)
  await key('Enter')
  await p.waitForSelector('.answer', { timeout: 5000 })
  console.log('PASS manual reading position, jump, automatic scripted completion')
  for (const theme of ['midnight', 'fieldnotes']) {
    await p.setViewportSize({ width: 1440, height: 900 })
    await reset()
    if (theme === 'fieldnotes') await p.click('#theme')
    await p.emulateMedia({ reducedMotion: theme === 'fieldnotes' ? 'reduce' : 'no-preference' })
    await event('Step by step')
    await draft.fill(body)
    await click('scope-turn')
    await shot(theme + '-1440-scope')
    await p.evaluate(() => {
      const el = document.querySelector('.dev select')
      el.value = 'Change scope'
      el.dispatchEvent(new Event('change'))
    })
    await p.waitForSelector('dialog[open]', { state: 'hidden' })
    a.ok(await button('scope-turn').isDisabled())
    a.equal(await p.locator('dialog .prose').count(), 0)
    await event('Restore route')
    await event('Delay admission')
    await draft.fill(body + '\n' + 'Repository path / handbook / navigation. '.repeat(10))
    await key('Enter')
    await check(/Delivery pending/)
    a.equal(await p.locator('.human').count(), 1)
    await draft.fill('thinking ahead')
    await shot(theme + '-1440-pending')
    await p.locator('.human .prose').evaluate((el) => getSelection().selectAllChildren(el))
    await event('Admit message')
    await steps()
    a.ok((await p.evaluate(() => getSelection().toString())).startsWith(body))
    await p.evaluate(() => getSelection().removeAllRanges())
    await p.focus('summary')
    await button('stop-turn').hover()
    a.ok(
      await p
        .locator('summary')
        .evaluate(
          (el) =>
            el.getBoundingClientRect().bottom + 5 <=
            el.closest('details').nextElementSibling.getBoundingClientRect().top,
        ),
    )
    await shot(theme + '-1440-hover')
    await event('Complete reply')
    a.equal(await p.locator('.answer').count(), 1)
    a.equal(
      await p.locator('.answer').evaluate((x) => getComputedStyle(x).animationName),
      theme === 'midnight' ? 'reply-arrival' : 'none',
    )
    await shot(theme + '-1440-answer')
    await click('send-turn')
    await p
      .locator('.answer')
      .first()
      .evaluate((el) => {
        const selection = getSelection()
        selection.selectAllChildren(el)
      })
    await steps()
    a.match(await p.evaluate(() => getSelection().toString()), /Keep both titles/)
    await event('Partial output')
    await click('stop-turn')
    await event('Stop confirmed')
    await check(/Incomplete reply · Stopped/)
    await shot(theme + '-1440-interrupted')
    console.log(
      'PASS',
      theme,
      'delayed admission, invalidated open inspector, normal completion, motion preference, earlier reply selection, confirmed interrupted output',
    )
  }
}
