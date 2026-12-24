// Development only. Parts of cards-press.cjs, which runs them: words typed while something else moves or is being saved, and a plan elsewhere.
exports.typing = async ({ part, start, check, text, title, quiz, NEW }, browser) => {
  // What they type before they see the next question goes in its box, and answers nothing.
  for (const width of [1440, 390]) await part(`type on ${width}`, async () => {
    const s = await start(browser, { width }), { page } = s, name = `type on ${width}`, box = page.locator('[data-own-quiz]'), given = () => s.j.entries().filter(x => x.body.status === 'resolved').length
    try {
      await s.talk(); s.j.ask(NEW); s.did('quiz_ask', { voyage: NEW, questions: quiz }, { voyage: NEW, asked: [] }); await s.show()
      await box.locator('input').first().check(); await page.keyboard.press('Meta+Enter'); await title(page, quiz[1].question)
      await page.waitForFunction(() => /quiz-title$/.test(document.activeElement.id))
      await page.keyboard.press('Space'); await page.keyboard.press('Enter')
      check(`${name}: Space and Return on the question do nothing`, await page.evaluate(() => /quiz-title$/.test(document.activeElement.id)) && given() === 1 && await box.locator('textarea').inputValue() === '', given())
      const SAID = 'Only on days with a class, please, 1 a day'
      await page.keyboard.type(SAID)
      check(`${name}: every letter is in the next question’s box, with the keyboard`, await box.locator('textarea').inputValue() === SAID && await page.evaluate(() => document.activeElement.tagName) === 'TEXTAREA', await box.locator('textarea').inputValue())
      check(`${name}: nothing is chosen or sent by it`, given() === 1 && !await box.locator('input:checked').count(), given())
      await s.shot(`type-on-${width}`)
      // With no wait at all, while the answer is still being saved: some of it is left under the question it was typed on.
      s.slow(400); await page.keyboard.press('Meta+Enter')
      const MORE = 'And tell the front desk about it as well'; await page.keyboard.type(MORE, { delay: 25 }); await title(page, quiz[2].question); await page.waitForTimeout(400)
      const next = await box.locator('textarea').inputValue(), all = await text(page.locator('[data-own-thread]'))
      const cut = Array.from(MORE, (_, i) => i).concat(MORE.length).find(i => next === MORE.slice(i) && (i === 0 || all.includes(MORE.slice(0, i).trim())))
      check(`${name}: typed straight on, no letter is lost`, cut !== undefined && given() === 2, [cut, next, all.slice(-500), Object.values(s.kept())])
      await s.shot(`type-on-${width}-saving`)
      // Not saved, it stays on its question, with what was typed.
      await box.locator('textarea').fill(''); await box.locator('input').first().focus(); await page.keyboard.press('Space'); s.refuse(true)
      await page.keyboard.press('Meta+Enter'); await page.keyboard.type('On second thoughts', { delay: 10 }); await page.waitForTimeout(700)
      check(`${name}: not saved, what was typed is in the box and it says so`, await box.locator('textarea').inputValue() === 'On second thoughts' && /Not saved/.test(await text(box)) && given() === 2, [await box.locator('textarea').inputValue(), await text(box)])
      // After the last one there is no question for it, so it waits in the message box, unsent.
      s.refuse(false); await box.locator('textarea').fill(''); await box.locator('input').first().focus()
      const LAST = 'Also, thank you for asking', message = page.locator('[data-own-box] textarea')
      await page.keyboard.press('Meta+Enter'); await page.keyboard.type(LAST, { delay: 25 }); await page.waitForTimeout(600)
      check(`${name}: typed after the last question, it is in the message box, and not sent`, await message.inputValue() === LAST && given() === 3 && !s.lines.some(x => x.text?.includes(LAST)), [await message.inputValue(), given(), await page.evaluate(() => document.activeElement.outerHTML.slice(0, 200))])
      await page.keyboard.type(' again'); check(`${name}: and they can write on there`, await message.inputValue() === LAST + ' again', await message.inputValue())
      await s.shot(`type-on-${width}-last`)
      check(`${name}: no errors`, !s.errors.length, s.errors)
    } finally { await s.close() }
  })
}
exports.saving = async ({ part, start, check, text, steps, quiz, NEW, HERE }, browser) => {
  // The same for what should change in a plan. The save is held open while they write on.
  for (const width of [1440, 390]) await part(`changes while saving ${width}`, async () => {
    const s = await start(browser, { width }), { page } = s, name = `changes while saving ${width}`, ask = page.locator('[data-own-plan] [data-approve]').last(), box = ask.locator('textarea'), SENT = 'Do the students first'
    // How far the caret is from the end. A space before the first word may go.
    const caret = () => box.evaluate(x => [x.value.trimStart(), x.value.length - x.selectionStart, document.activeElement === x])
    try {
      await s.talk(); s.j.plan(HERE, steps); s.did('voyage_plan', { voyage: HERE, steps }, { voyage: HERE, revision: 1 }); await s.show()
      await ask.locator('[data-approve-change]').click(); await box.fill(SENT); s.slow(900)
      await page.keyboard.press('Meta+Enter'); await page.waitForTimeout(150); await page.keyboard.type(' and then'); await page.keyboard.press('ArrowLeft')
      await page.waitForTimeout(1500); await s.show()
      check(`${name}: only what was sent leaves the box, and the caret stays put`, JSON.stringify(await caret()) === JSON.stringify(['and then', 1, true]), await caret())
      check(`${name}: what was sent is recorded, without the rest`, s.j.entries().filter(x => x.body.resolution).map(x => x.body.resolution).join('|') === 'Ask for changes\n' + SENT, s.j.entries().filter(x => x.body.resolution))
      await page.keyboard.press('Meta+ArrowRight'); await page.keyboard.type(' the teachers')
      check(`${name}: and they can write on`, (await caret())[0] === 'and then the teachers' && Object.values(s.kept()).some(x => String(x).trim() === 'and then the teachers'), [await caret(), s.kept()])
      await s.shot(`changes-while-saving-${width}`)
      s.slow(0); s.j.plan(HERE, [...steps, { title: 'Show it' }], { over: true }); await s.app.refresh(); await s.show()
      if (await ask.locator('[data-approve-see]').count()) await ask.locator('[data-approve-see]').click()
      await ask.locator('[data-approve-send]').click(); await page.waitForTimeout(300); await s.show()
      check(`${name}: with the next plan it goes`, s.j.entries().filter(x => x.body.resolution).length === 2 && !Object.values(s.kept()).some(x => /teachers|students/.test(x)), [s.kept(), await text(ask)])
      check(`${name}: no errors`, !s.errors.length, s.errors)
    } finally { await s.close() }
  })
  // Written on while the answer was being saved.
  await part('typed while saving', async () => {
    const s = await start(browser), { page } = s, box = page.locator('[data-own-quiz]')
    try {
      await s.talk(); s.j.ask(NEW); s.did('quiz_ask', { voyage: NEW, questions: quiz }, { voyage: NEW, asked: [] }); await s.show()
      await box.locator('textarea').fill('Students'); s.slow(600); await box.locator('[data-quiz-answer]').click(); await page.waitForTimeout(100)
      await box.locator('textarea').fill('Students and their parents'); await page.waitForTimeout(900); s.slow(0); await s.show()
      check('typed while saving: what was sent is recorded', s.j.entries().at(-1).body.resolution.trim() === 'Students', s.j.entries().at(-1).body)
      check('typed while saving: what was added is kept, and shown', Object.values(s.kept()).includes('Students and their parents') && /Students and their parents/.test(await text(box)), [s.kept(), await text(box)])
    } finally { await s.close() }
  })
}
// Its plan isn't in the conversation, so reading it opens the Voyage it is in.
exports.apart = async ({ part, start, check, title, steps, quiz, NEW }, browser) => {
  for (const [width, theme] of [[1440, 'fieldnotes'], [1440, 'midnight'], [390, 'midnight']]) await part(`plan apart ${width} ${theme}`, async () => {
    const s = await start(browser, { width, theme }), { page } = s, name = `plan apart ${width} ${theme}`, box = page.locator('[data-own-quiz]'), go = box.locator('[data-to-plan]')
    try {
      await s.talk(); s.j.ask(NEW); s.did('quiz_ask', { voyage: NEW, questions: quiz }, { voyage: NEW, asked: [] }); await s.show()
      for (let i = 0; i < 3; i++) { await box.locator('[data-quiz-choice]').first().click(); await box.locator('[data-quiz-answer]').click(); if (i < 2) await title(page, quiz[i + 1].question) }
      await title(page, 'That’s settled').catch(() => {}); s.t.working = true; s.app.host.look(); await s.show()
      s.t.working = false; s.j.plan(NEW, steps); await s.show(); await go.waitFor(); await go.scrollIntoViewIfNeeded(); await s.shot(`plan-apart-${width}-${theme}`)
      const at = await go.evaluate(b => ({ high: b.getBoundingClientRect().height, display: getComputedStyle(b).display }))
      check(`${name}: Read the plan is a button, not a row`, at.display !== 'grid' && at.high < 60, at)
      await go.click(); await page.waitForTimeout(200)
      check(`${name}: and opens its Voyage`, s.calls.some(([c, x]) => c === 'journal-choose' && x === NEW), s.calls.map(c => c[0]))
    } finally { await s.close() }
  })
}
