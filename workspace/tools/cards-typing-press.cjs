// Development only. Parts of cards-press.cjs, which runs them: words typed while something else moves or is being saved, and a plan elsewhere.
exports.typing = async ({ part, start, check, text, title, quiz, NEW }, browser) => {
  // What they type before they see the next question goes in its box, and answers nothing.
  for (const width of [1440, 390]) await part(`type on ${width}`, async () => {
    const s = await start(browser, { width }), { page } = s, name = `type on ${width}`, box = page.locator('[data-own-quiz]'), given = () => s.j.entries().filter(x => x.body.status === 'resolved').length
    try {
      await s.talk(); s.j.ask(NEW); s.did('quiz_ask', { voyage: NEW, questions: quiz }, { voyage: NEW, asked: [] }); await s.show()
      await box.locator('input').first().check(); await page.keyboard.press('Meta+Enter'); await title(page, quiz[1].question); await page.waitForTimeout(300)
      await page.waitForFunction(() => /quiz-title$/.test(document.activeElement.id))
      await page.keyboard.press('Space'); await page.keyboard.press('Enter')
      // The next question is there before the answer is saved.
      for (let i = 0; i < 100 && !given(); i++) await page.waitForTimeout(100)
      await page.waitForTimeout(300)
      check(`${name}: Space and Return on the question do nothing`, await page.evaluate(() => /quiz-title$/.test(document.activeElement.id)) && given() === 1 && await box.locator('textarea').inputValue() === '', given())
      const SAID = 'Only on days with a class, please, 1 a day'
      await page.keyboard.type(SAID)
      check(`${name}: every letter is in the next question’s box, with the keyboard`, await box.locator('textarea').inputValue() === SAID && await page.evaluate(() => document.activeElement.tagName) === 'TEXTAREA', await box.locator('textarea').inputValue())
      check(`${name}: nothing is chosen or sent by it`, given() === 1 && !await box.locator('input:checked').count(), given())
      await s.shot(`type-on-${width}`)
      // With no wait at all, while the answer is still being saved: the next question is there to type in.
      await page.waitForTimeout(700); s.slow(400); await page.keyboard.press('Meta+Enter')
      const MORE = 'Not on a Sunday, and only if it rains'
      await page.keyboard.type(MORE, { delay: 15 }); await page.waitForTimeout(600)
      check(`${name}: typed straight on, every letter is in the next question’s box`, await box.locator('textarea').inputValue() === MORE && given() === 2, [await box.locator('textarea').inputValue(), given()])
      check(`${name}: and none of it in the answer before`, s.j.entries().at(-1).body.resolution.trim() === SAID, s.j.entries().at(-1).body.resolution)
      await s.shot(`type-on-${width}-saving`)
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
      const field = box.locator('textarea'), saved = s.hold()
      await field.fill('Students'); await box.locator('[data-quiz-answer]').click(); await page.waitForTimeout(100)
      // Back to it before it is saved, and written on there.
      await box.locator('[data-quiz-back]').click(); await field.fill('Students and their parents'); saved(); await page.waitForTimeout(400); await s.show()
      check('typed while saving: what was sent is recorded', s.j.entries().at(-1).body.resolution.trim() === 'Students', s.j.entries().at(-1).body)
      check('typed while saving: what was added is kept, and shown there', Object.values(s.kept()).includes('Students and their parents') && await field.inputValue() === 'Students and their parents' && await text(box.locator('[id$=quiz-title]')) === quiz[0].question, [s.kept(), await field.inputValue(), await text(box)])
    } finally { await s.close() }
  })
}
// All of it answered. In the conversation that folds to a line, which opens to the answers.
const settled = async (s, own) => { await s.said(own ? 'You answered 3 questions' : 'That’s settled'); if (own) await s.box.locator('[data-own-fold] > summary').click() }
// While an answer is saved, on to the next question.
async function between({ check, text, quiz, NEW, HERE, own, name, at, width, using, first }) {
  await using(0, async (s, page) => {
    const saved = s.hold(); await press(page); await page.waitForTimeout(400)
    check(`${name}: the next question is there at once`, await text(s.box.locator('[id$=quiz-title]')) === quiz[1].question)
    await page.keyboard.type(LONG, { delay: 8 }); await page.waitForTimeout(100)
    check(`${name}: what is typed shows there while the answer is saved, and is stored`, await s.value() === LONG && s.stored(LONG), [await s.value(), s.kept()])
    check(`${name}: it says that it is saving`, await text(s.box.locator('[id$=quiz-said]')) === 'Saving your last answer…', await text(s.box))
    await s.shot(`write-on-${at}-${width}-saving`)
    await press(page)
    check(`${name}: ⌘↵ says that it still is, and sends nothing`, await text(s.box.locator('[id$=quiz-said]')) === 'Still saving your last answer.' && s.given().length === 1, await text(s.box))
    await page.keyboard.press('ArrowLeft'); saved(); await page.waitForTimeout(300)
    check(`${name}: saved, it says no more, and the caret is where it was`, await s.value() === LONG && await s.here() && await s.field.evaluate(x => x.selectionStart) === LONG.length - 1 && await s.box.locator('[id$=quiz-said]').textContent() === '', [await s.value(), await text(s.box)])
    check(`${name}: with only the one answer given`, JSON.stringify(s.given()) === JSON.stringify([first]), s.given())
  })
  await using(0, async (s, page) => {
    s.slow(700); await press(page); await page.keyboard.type('two ', { delay: 25 }); await s.accent(1600); await page.waitForTimeout(200); await page.keyboard.type('s')
    check(`${name}: a letter with an accent is whole, though the answer was saved half way through it`, await s.value() === 'two és', await s.value())
  })
  // Space makes a choice as it comes up, so nothing is drawn again while it is down: not when the answer before is saved,
  // nor when the question has slid in.
  for (const soon of [false, true]) await using(0, async (s, page) => {
    const saved = s.hold(); if (soon) saved()
    await press(page); await s.said(quiz[1].question); if (!soon) await page.waitForTimeout(500)
    await s.box.locator('input').nth(1).focus(); await page.keyboard.down('Space'); saved(); await page.waitForTimeout(900); await page.keyboard.up('Space'); await page.waitForTimeout(200)
    check(`${name}: a choice made with Space ${soon ? 'as the question slides in' : 'as the answer before is saved'} is made`, await s.box.locator('input').nth(1).isChecked() && s.given().length === 1, [await text(s.box), s.given()])
  })
  // Away to the message box in the middle of it.
  for (const n of [0, 2]) await using(n, async (s, page) => {
    if (!own) return
    await press(page); if (!n) await page.keyboard.type('abc', { delay: 30 })
    await s.message.locator('visible=true').click(); await page.keyboard.type('hello there my friend', { delay: 80 }); await page.waitForTimeout(500)
    check(`${name}: written in the message box meanwhile, it stays there, whole, with the keyboard${n ? ', after the last question' : ''}`, await s.message.locator('visible=true').evaluate(x => x.value === 'hello there my friend' && document.activeElement === x) && !await s.sends(), await s.message.evaluateAll(all => all.map(x => x.value)))
    if (!n) check(`${name}: and what was begun on the question is still there`, await s.value() === 'abc', await s.value())
  })
  await using(0, async (s, page) => {
    s.slow(900); s.refuse(true); await press(page); await page.keyboard.type('the next answer goes on and on here', { delay: 60 }); await page.waitForTimeout(900)
    const kept = s.box.locator('[data-quiz-unsaved]')
    check(`${name}: not saved, what they wrote on the next one is whole, with the keyboard`, await s.value() === 'the next answer goes on and on here' && await s.here(), await s.value())
    check(`${name}: and it says which answer wasn’t, with the answer`, await kept.count() === 1 && (await text(s.box)).includes(`Your answer wasn’t saved: “${quiz[0].question}”`) && (await s.box.locator('[data-kept-words] blockquote').textContent()) === first && await s.box.locator('[data-kept-words]').isVisible(), await text(s.box))
    await page.keyboard.type(', still'); await s.show(); await s.shot(`write-on-${at}-${width}-unsaved`)
    check(`${name}: it stays as they write on`, await kept.count() === 1 && await s.value() === 'the next answer goes on and on here, still')
    s.refuse(false); s.slow(0); await kept.click()
    check(`${name}: there, their answer is as it was`, await text(s.box.locator('[id$=quiz-title]')) === quiz[0].question && await s.box.locator('input').first().isChecked() && await s.value() === '' && /Not saved. Your answer is still here/.test(await text(s.box)), await text(s.box))
    await page.waitForTimeout(700); await press(page); await s.said(quiz[1].question); await page.waitForTimeout(300)
    check(`${name}: sent again, it is that answer alone, and the words are on the next question`, JSON.stringify(s.given()) === JSON.stringify([first]) && await s.value() === 'the next answer goes on and on here, still' && !await kept.count(), [s.given(), await s.value()])
  })
}
// The last one has no next.
async function last({ check, text, quiz, NEW, HERE, own, name, at, width, using, first }) {
  await using(2, async (s, page) => {
    const saved = s.hold(); await press(page); await page.keyboard.type('Also, thank you'); await page.keyboard.press('Enter'); await page.waitForTimeout(400)
    check(`${name}: the last one stays while it is saved, and says so`, await text(s.box.locator('[id$=quiz-title]')) === quiz[2].question && await text(s.box.locator('[id$=quiz-said]')) === 'Saving your answer…', await text(s.box))
    saved(); await page.waitForTimeout(400); await page.keyboard.type('thanks'); await page.keyboard.press('Enter'); await page.waitForTimeout(200)
    check(`${name}: after it nothing goes to the message box, or is sent`, (await s.message.evaluateAll(all => all.every(x => !x.value && document.activeElement !== x))) && !await s.sends() && s.given().length === 3, [s.given(), await s.message.evaluateAll(all => all.map(x => x.value))])
  })
  await using(2, async (s, page) => {
    await s.field.fill('Only once a day'); await page.waitForTimeout(700); const saved = s.hold(); await press(page); await page.keyboard.type(' or twice', { delay: 30 }); saved(); await page.waitForTimeout(400); await page.keyboard.type(', please')
    check(`${name}: written on in the last one’s own box, it all stays there, with the keyboard`, await s.value() === 'Only once a day or twice, please' && await s.here() && await text(s.box.locator('[id$=quiz-said]')) === 'Saved. What you’ve changed since isn’t.', [await s.value(), await text(s.box)])
    check(`${name}: what was sent is what was there then`, /Only once a day$/.test(s.given().at(-1)) && s.given().length === 3, s.given())
    await s.shot(`write-on-${at}-${width}-last`)
    s.slow(0); await page.waitForTimeout(700); await press(page); await page.waitForTimeout(500)
    check(`${name}: and the rest goes with the next press`, s.j.entries().some(x => /Only once a day or twice, please$/.test(x.body.resolution ?? '')), s.j.entries().map(x => x.body.resolution))
  })
  await using(2, async (s, page) => {
    s.refuse(true); await s.field.fill('Only once'); await page.waitForTimeout(700); const saved = s.hold(); await press(page); await page.keyboard.type(' a day', { delay: 30 }); saved(); await page.waitForTimeout(400)
    check(`${name}: the last one not saved, it says so and all of it is there, with the keyboard`, await s.value() === 'Only once a day' && await s.here() && /Not saved. Your answer is still here/.test(await text(s.box)), [await s.value(), await text(s.box)])
  })
}
// While one answer is on its way, they are on the next question.
async function during({ check, text, quiz, own, name, at, width, using }) {
  const about = s => text(s.box.first()), line = s => text(s.box.locator('[id$=quiz-said]')), on = s => text(s.box.locator('[id$=quiz-title]'))
  // Another answer isn't taken until the last one is saved. Next looks it, then takes a press at once, where it was.
  for (const fails of [false, true, undefined]) await using(1, async (s, page) => {
    const which = `${name}: ${fails ? 'a save that fails after 2.5 s' : fails === false ? 'a slow save' : 'saved, and slow to be read again'}`, next = s.box.locator('[data-quiz-answer]'), looks = () => s.box.locator('[data-quiz-press]').evaluateAll(all => all.map(b => b.ariaDisabled === 'true' && +getComputedStyle(b).opacity < 1)), high = () => next.evaluate(b => b.getBoundingClientRect().y)
    // With the mouse, where it stands. The browser tool's own click may scroll the page first and press in the same moment.
    const hit = async () => { const r = await next.boundingBox(); await page.mouse.click(r.x + r.width / 2, r.y + r.height / 2) }
    // Saved, but what is there now is read late.
    const late = async () => { s.slow(0); await page.evaluate(() => { const wait = new Promise(go => { window.__read = go }); for (const name of ['__page', '__host']) { const run = window[name]; window[name] = async (...x) => { if (x[0] !== 'quiz-act') await wait; return run(...x) } } }); return () => page.evaluate(() => window.__read()) }
    s.refuse(!!fails); const done = fails === undefined ? await late() : s.hold(); await press(page); await s.said(quiz[2].question); await s.box.locator('[data-quiz-choice]').nth(1).click(); await page.waitForTimeout(900)
    const was = await looks(), y = await high(), saving = await line(s); await hit(); await page.waitForTimeout(200)
    check(`${which}: until then Next and Skip look unready, and a press on Next says why`, was.length === 2 && was.every(Boolean) && saving === 'Saving your last answer…' && await on(s) === quiz[2].question && await line(s) === 'Still saving your last answer.', [was, saving, await about(s)])
    await s.shot(`write-on-${at}-${width}-still${fails ? '-fails' : fails === false ? '' : '-read'}`)
    if (fails) await page.waitForTimeout(1400); await done(); s.refuse(false); s.slow(0); await s.box.locator('[data-quiz-answer]:not([aria-disabled])').waitFor()
    const now = await high(), kept = await s.box.locator('input').nth(1).isChecked(); if (fails) await page.waitForTimeout(700); await hit()
    await page.waitForTimeout(600); check(`${which}: then ${fails ? 'they go on, with that one still named' : 'Next is where it was, ready at once'}, and what they chose meanwhile is what goes`, kept && (fails || now === y) && s.given().at(-1) === quiz[2].choices[1].choice && s.given().length === (fails ? 2 : 3) && (!fails || await s.box.locator('[data-quiz-unsaved]').count() === 1 || await on(s) === quiz[1].question), [kept, y, now, s.given(), await about(s)])
  })
}
// One that wasn't saved is named until they act on it, and takes nothing they type.
async function failed({ check, text, quiz, own, name, at, width, using, first }) {
  const about = s => text(s.box.first()), line = s => text(s.box.locator('[id$=quiz-said]')), on = s => text(s.box.locator('[id$=quiz-title]')), kept = s => s.box.locator('[data-quiz-unsaved]')
  const typedAt = s => Object.values(s.kept()).filter(x => typeof x === 'string' && x.trim())
  // A change to an answer given before, with a later question open.
  const change = async (s, page, long) => {
    s.slow(0); if (long) { await s.field.fill(long); await page.waitForTimeout(700) } await press(page); await s.said(quiz[2].question); await page.waitForTimeout(200)
    await s.box.locator('[data-quiz-back]').click(); await s.said(quiz[1].question); await s.box.locator('input').nth(1).check(); await page.waitForTimeout(700)
    s.refuse(true); const done = s.hold(); await press(page); await s.said(quiz[2].question)
    return done
  }
  const row = `Your change wasn’t saved: “${quiz[1].question}” “${quiz[1].choices[0].choice}” still stands. The change that wasn’t saved: ${quiz[1].choices[1].choice}`
  await using(1, async (s, page) => {
    const done = await change(s, page); await page.keyboard.type('again'); await page.waitForTimeout(500); await s.show()
    check(`${name}: a change on its way isn’t called unsent`, !/haven’t sent/.test(await about(s)) && await line(s) === 'Saving your last answer…', await about(s))
    done(); await page.waitForTimeout(400)
    check(`${name}: a change that wasn’t saved says so, and what stands, with the way back`, (await about(s)).includes(row) && !/haven’t sent/.test(await about(s)) && await kept(s).count() === 1 && await s.box.locator('[data-kept-remove]').count() === 0, await about(s))
    check(`${name}: nothing says that it is still being saved`, await line(s) === '' && await s.value() === 'again' && await s.here(), [await line(s), await s.value()])
    await s.shot(`write-on-${at}-${width}-change`)
    check(`${name}: with the way back in sight, clear of the buttons`, await kept(s).evaluate(b => { const r = b.getBoundingClientRect(); return [r.top + 3, r.bottom - 3].every(y => document.elementFromPoint(r.left + r.width / 2, y) === b) }) && await s.field.evaluate(x => x.getBoundingClientRect().top > 60))
    await kept(s).click()
    check(`${name}: there, the change is as they made it`, await on(s) === quiz[1].question && await s.box.locator('input').nth(1).isChecked() && await line(s) === `Your change wasn’t saved. “${quiz[1].choices[0].choice}” still stands.`, await about(s))
    await s.shot(`write-on-${at}-${width}-change-back`)
    s.refuse(false); s.slow(0); await page.waitForTimeout(700); await press(page); await s.said(quiz[2].question); await page.waitForTimeout(300)
    check(`${name}: sent again, it is recorded, and they are where they were`, s.given().at(-1) === quiz[1].choices[1].choice && await s.value() === 'again' && !await kept(s).count() && !/haven’t sent/.test(await about(s)), [s.given(), await about(s)])
  })
  await using(1, async (s, page) => {
    (await change(s, page))(); await page.waitForTimeout(400); s.refuse(false); s.slow(0)
    await s.box.locator('input').first().check(); await page.waitForTimeout(700); await press(page); await s.said(quiz[1].question); await page.waitForTimeout(200)
    check(`${name}: with the rest answered it goes to that change, and isn’t done`, !/That’s settled|Your answers/.test(await about(s)) && await s.box.locator('[data-quiz-cancel]').count() === 1, await about(s))
    await s.box.locator('[data-quiz-cancel]').click(); await settled(s, own)
    check(`${name}: given up, what was there before stands`, (await about(s)).includes(quiz[1].choices[0].choice) && !await kept(s).count() && s.given().length === 3, [s.given(), await about(s)])
  })
  // What stands is long: cut like any long answer, the rest one press away, in the row and on the question itself.
  await using(1, async (s, page) => {
    const long = 'Only to those who asked for one, and never at night. '.repeat(12).trim(); (await change(s, page, long))(); await page.waitForTimeout(400)
    const cut = async where => {
      const words = s.box.locator(where + ' > [data-said] summary > span').first(), clipped = () => words.evaluate(x => x.scrollHeight > x.clientHeight + 2), was = await clipped()
      await words.click(); const whole = !await clipped() && (await text(words)).includes(long); await s.shot(`write-on-${at}-${width}-long-${where.includes('foot') ? 'back' : 'change'}`)
      // Left open, it would be open on the question too.
      await words.click()
      return [was, whole, (await about(s)).includes('Your earlier answer still stands:')]
    }
    const row = await cut('[data-kept-words]')
    check(`${name}: a long one that stands is cut, with all of it one press away`, row.every(Boolean), row)
    await kept(s).click(); await page.waitForTimeout(700); const there = await cut('[data-quiz-foot]')
    check(`${name}: and so it is on the question`, there.every(Boolean), there)
    await s.box.locator('input').nth(2).check()
    check(`${name}: changed again, that is no longer said`, !await s.box.locator('[data-said]').count() && await line(s) === '', await about(s))
  })
  // Going back to it and leaving it takes nothing from the question they were on.
  await using(1, async (s, page) => {
    (await change(s, page))(); await page.waitForTimeout(400); await s.box.locator('input').nth(2).check(); await s.field.fill('again')
    await kept(s).click(); await s.said(quiz[1].question); await s.box.locator('[data-quiz-cancel]').click(); await s.said(quiz[2].question)
    check(`${name}: there and back, what they chose and wrote on this one is still there`, await s.box.locator('input').nth(2).isChecked() && await s.value() === 'again', await s.value())
    await page.waitForTimeout(700); await s.shot(`write-on-${at}-${width}-there-and-back`)
    check(`${name}: what is for a screen reader isn’t shown`, await page.locator('[data-quiz-form] legend').evaluateAll(all => all.length > 0 && all.every(x => !x.getClientRects().length || getComputedStyle(x).clipPath !== 'none')))
  })
  // “Saving…” goes and the buttons move up. Back is still the one they mean, so a press on it then isn't lost.
  for (const after of [0, 250, 500]) await using(1, async (s, page) => {
    const back = s.box.locator('[data-quiz-back]'), done = s.hold(); await press(page); await s.said(quiz[2].question); await s.box.getByText('Saving your last answer').waitFor(); await page.waitForTimeout(700)
    done(); await page.waitForFunction(() => ![...document.querySelectorAll('[id$=quiz-said]')].some(x => x.textContent)); await page.waitForTimeout(after)
    await back.click({ force: true }); await page.waitForTimeout(200)
    check(`${name}: with the answer saved ${after} ms ago, Back takes a press`, await on(s) === quiz[1].question, await about(s))
  })
  // A change begun and never sent, with the rest answered: it isn't settled while that is there.
  if (own) await using(2, async (s, page) => {
    s.slow(0); await s.box.locator('[data-quiz-go="1"]').click(); await s.said(quiz[1].question); await s.field.fill('Only on Mondays'); await page.waitForTimeout(300)
    await page.reload(); await page.waitForTimeout(700); await s.talk(); await s.said(quiz[2].question)
    await s.box.locator('input').first().focus(); await page.waitForTimeout(700); await press(page); await s.said('Your answers')
    check(`${name}: with a change they never sent it isn’t called settled`, (await about(s)).includes('You haven’t sent this change') && (await about(s)).includes('Only on Mondays') && !/That’s settled|You answered/.test(await about(s)), await about(s))
    await page.waitForTimeout(900); await s.shot(`write-on-${at}-${width}-begun`)
    // The way back opens that question with his words in the box, and what he adds there is kept too.
    await kept(s).click(); await s.said(quiz[1].question); await s.box.locator('[data-quiz-answer]:not([aria-disabled])').waitFor()
    check(`${name}: “Go back to it” opens the question with what they wrote`, await s.value() === 'Only on Mondays' && await s.box.locator('[data-quiz-answer]').isEnabled(), await s.value())
    await s.field.fill('Only on Mondays, and Fridays'); await page.waitForTimeout(300); await page.reload(); await page.waitForTimeout(700); await s.talk(); await s.said('Your answers')
    await s.box.locator('[data-kept-remove]').click(); await settled(s, own)
    check(`${name}: and with it removed, it is`, !/haven’t sent/.test(await about(s)), await about(s))
  })
  // The first one wasn't saved. They answer the second, and type straight on.
  await using(0, async (s, page) => {
    s.refuse(true); let done = s.hold(); await press(page); await s.said(quiz[1].question); done(); await kept(s).waitFor()
    s.refuse(false); await page.keyboard.type('two'); await page.waitForTimeout(700); done = s.hold(); await press(page); await page.keyboard.type('three'); await page.waitForTimeout(200); done(); await page.waitForTimeout(400)
    check(`${name}: with one not saved, the next answer goes on to the next open question, and so does what they type`, await on(s) === quiz[2].question && await s.value() === 'three' && await s.here() && JSON.stringify(s.given()) === '["two"]', [await about(s), await s.value(), s.given()])
    check(`${name}: and the one not saved is still named, with none of it`, await kept(s).count() === 1 && (await about(s)).includes(`Your answer wasn’t saved: “${quiz[0].question}”`) && JSON.stringify(typedAt(s)) === '["three"]', [await about(s), s.kept()])
    // The last open one: what they type before it is saved stays there.
    await page.waitForTimeout(700); done = s.hold(); await press(page); await page.keyboard.type(' more'); await page.waitForTimeout(200); done(); await page.waitForTimeout(400)
    check(`${name}: typed straight on after the last open one, it stays in that box`, await on(s) === quiz[2].question && await s.value() === 'three more' && await s.here() && s.given().at(-1) === 'three', [await about(s), await s.value(), s.given()])
    s.slow(0); await page.waitForTimeout(700); await press(page); await s.said(quiz[0].question); await page.waitForTimeout(100); await page.keyboard.type('stray'); await page.waitForTimeout(200)
    check(`${name}: then they come to the one not saved, which takes nothing they type and isn’t done`, await s.value() === '' && await s.box.locator('input').first().isChecked() && await line(s) === 'Not saved. Your answer is still here. Try again.' && !typedAt(s).length, [await s.value(), await about(s), s.kept()])
    await s.field.click(); await page.keyboard.type('please')
    check(`${name}: in its box they can write`, await s.value() === 'please', await s.value())
    await page.waitForTimeout(700); await press(page); await settled(s, own)
    check(`${name}: and sent, it is done`, s.given().at(-1).startsWith(first) && !await kept(s).count(), s.given())
  })
}
// Somewhere else before it is saved.
async function away({ check, text, quiz, NEW, HERE, own, name, at, width, using, first }) {
  if (own) return using(2, async (s, page) => {
    s.slow(300); await press(page); await page.waitForTimeout(100); s.breaks(true); await page.waitForTimeout(700); s.breaks(false); await s.show()
    s.errors.splice(0, s.errors.length, ...s.errors.filter(e => e !== 'Error: broken'))
    check(`${name}: a look that fails leaves nothing stuck`, s.given().length === 3 && !/Saving/.test(await text(s.box)), await text(s.box))
  })
  for (const to of ['Overview', 'Home', 'another Voyage']) await using(0, async (s, page) => {
    const saved = s.hold(); await press(page); await page.keyboard.type('for this Voyage', { delay: 20 })
    if (to === 'Overview') await page.locator('[data-voyage-views] [data-view=overview] >> visible=true').click(); else await s.go('home')
    if (to === 'another Voyage') {
      s.turns(); await page.locator(`[data-home-needs] [data-quiz-open="${NEW}"]`).first().click(); await page.waitForTimeout(300)
      check(`${name}: and there its own first question, with nothing written`, /really cool/.test(await page.locator('#journal-title').textContent()) && await text(page.locator('#quiz-title')) === quiz[0].question && await s.value() === '', await page.locator('#journal-title').textContent())
    }
    const on = () => page.evaluate(() => { const a = document.activeElement; return a.id || a.dataset.view || a.dataset.place || a.dataset.link || a.tagName })
    await page.waitForTimeout(500); const had = await on(); saved(); await page.waitForTimeout(500)
    check(`${name}: gone to ${to}, the words go nowhere else and the keyboard isn’t moved`, (await page.evaluate(() => { const has = [...document.querySelectorAll('textarea')].filter(x => x.value); return new Set(has.map(x => x.dataset.draft)).size < 2 && has.every(x => x.dataset.draft && x.value === 'for this Voyage') })) && await on() === had && s.stored('for this Voyage'), [had, await on(), s.kept()])
    await s.go('home'); await page.waitForTimeout(200); s.slow(0); await page.locator(`[data-home-needs] [data-quiz-open="${HERE}"]`).first().click(); await s.said(quiz[1].question)
    check(`${name}: and they are on their question, back from ${to}`, await s.value() === 'for this Voyage' && s.given().length === 1, [await s.value(), s.given()])
  }, true)
}
const LONG = 'Only on days with a class, and never on a Sunday', press = page => page.keyboard.press('Meta+Enter')
exports.writingOn = async (tools, browser) => {
  const { part, start, check, text, quiz, NEW, HERE } = tools
  // A key goes where the keyboard is, and stays there. The app moves the keyboard only from where it last put it, and
  // what they write belongs to the question it was written at.
  for (const width of [1440, 390]) for (const at of ['conversation', 'page']) await part(`write on ${at} ${width}`, async () => {
    const own = at === 'conversation', slug = own ? NEW : HERE, name = `write on, ${own ? 'in the conversation' : 'on the Voyage’s own page'} ${width}`, form = own ? '[data-own-quiz]' : '[data-quiz]:not([data-own-quiz] *)'
    // Up to the question numbered `n`, with the keyboard on a choice and a slow save.
    const upTo = async (n, both) => {
      const s = await start(browser, { width }), { page } = s, box = page.locator(form)
      s.j.ask(slug); if (both) s.j.ask(own ? HERE : NEW)
      s.did('quiz_ask', { voyage: slug, questions: quiz }, { voyage: slug, asked: [] })
      if (own) { await s.talk(); await s.show() }
      else { await s.show(); await s.go('home'); await page.locator(`[data-home-needs] [data-quiz-open="${slug}"]`).first().click(); await page.waitForSelector('#quiz-title') }
      const said = w => page.waitForFunction(([own, w]) => [...document.querySelectorAll(own ? '[data-own-quiz] [id$=quiz-title]' : '#quiz-title')].at(-1)?.textContent === w, [own, w]).catch(async () => { throw Error(`still not at “${w}”: ` + await text(box)) })
      const pick = async () => { await box.locator('input').first().focus(); await page.keyboard.press('Space'); await page.waitForTimeout(700) }
      for (let i = 0; i < n; i++) { await pick(); await box.locator('[data-quiz-answer]:not([aria-disabled])').waitFor(); await page.keyboard.press('Meta+Enter'); await said(quiz[i + 1].question); await page.waitForTimeout(200) }
      await pick(); s.slow(1200)
      const cdp = await page.context().newCDPSession(page), field = box.locator('textarea')
      return { ...s, box, said, field, value: () => field.count().then(n => n ? field.first().inputValue() : null), here: () => field.evaluate(x => document.activeElement === x), message: page.locator('textarea[data-crew-composer]'),
        given: () => s.j.entries().filter(x => x.body.status === 'resolved').map(x => x.body.resolution.trim()), sends: () => page.evaluate(() => (window.__acts ?? []).filter(r => /"action":"(send|answer)"/.test(JSON.stringify(r))).length),
        stored: w => Object.entries(s.kept()).some(([k, v]) => /^answer-.*-text$/.test(k) && v === w),
        // ´ and then e, as a keyboard with a dead key gives them.
        accent: async slowly => {
          await cdp.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'Dead', code: 'KeyE', windowsVirtualKeyCode: 229 })
          await cdp.send('Input.imeSetComposition', { text: '´', selectionStart: 1, selectionEnd: 1 })
          await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Dead', code: 'KeyE', windowsVirtualKeyCode: 69 })
          if (slowly) await page.waitForTimeout(slowly)
          await cdp.send('Input.insertText', { text: 'é' })
        } }
    }
    const using = async (n, run, both) => { const s = await upTo(n, both); try { await run(s, s.page); check(`${name}: no errors`, !s.errors.length, s.errors) } finally { await s.close() } }
    const about = { ...tools, own, name, at, width, using, first: quiz[0].choices[0].choice }
    await between(about); await during(about); await last(about); await failed(about); await away(about)
  })
  await both(tools, browser)
  await reads(tools, browser)
  await together(tools, browser)
}
// Next waits until the page has this answer, and for nothing the conversation goes on to read after that.
async function reads({ part, start, check, title, quiz, HERE }, browser) {
  await part('write on, reading on', async () => {
    const s = await start(browser), { page } = s, box = page.locator('[data-own-quiz]'), next = box.locator('[data-quiz-answer]')
    try {
      s.j.ask(HERE); s.did('quiz_ask', { voyage: HERE, questions: quiz }, { voyage: HERE, asked: [] }); await s.talk(); await s.show(); await title(page, quiz[0].question)
      // As the read that has the answer comes in, something else has changed, and the read of that takes long.
      await page.evaluate(() => {
        const read = window.__page, first = new Promise(go => { window.__go = go }); let had = false
        window.__held = 0
        window.__page = async (...a) => {
          if (had) { window.__held++; await first; return read(...a) }
          const out = await read(...a)
          if (had = out.items.some(i => i.card?.quiz?.answers?.[0]?.state)) window.__own()
          return out
        }
      })
      await box.locator('[data-quiz-choice]').first().click(); await page.waitForTimeout(700); await next.click(); await title(page, quiz[1].question); await page.waitForTimeout(1500)
      const seen = [await page.evaluate(() => window.__held), await next.getAttribute('aria-disabled')]
      check('write on, reading on: with the page still reading, Next is ready once it has this answer', seen[0] > 0 && seen[1] !== 'true', seen)
      await box.locator('[data-quiz-choice]').first().click(); await page.waitForTimeout(700); await next.click({ timeout: 3000 }).catch(() => {}); await page.waitForTimeout(300)
      const now = [await box.locator('[id$=quiz-title]').innerText(), await page.evaluate(() => window.__held)]
      check('write on, reading on: and takes a press', now[0] === quiz[2].question, now)
      await page.evaluate(() => window.__go()); await page.waitForTimeout(600)
      check('write on, reading on: no errors', !s.errors.length, s.errors)
    } finally { await s.close() }
  })
}
// Asked for each, the browser works the page out again after every card, and a long conversation takes seconds.
async function together({ part, start, check, steps, HERE, NEW }, browser) {
  await part('plans drawn together', async () => {
    const s = await start(browser), { page } = s, waits = page.locator('[data-own-plan] [data-approve-yes]')
    try {
      s.j.plan(HERE, steps)
      s.j.put([...s.j.entries(), ...s.j.entries().map(x => ({ ...x, id: x.id + '_there', seq: x.seq + 50, key: x.key + '-there', voyage: NEW, ...(x.refs ? { refs: x.refs.map(r => ({ ...r, id: r.id + '_there' })) } : {}) }))])
      for (const voyage of [HERE, NEW]) s.did('voyage_plan', { voyage, steps }, { voyage, revision: 1 })
      await s.talk(); await s.show()
      check('plans drawn together: both wait for Approve', await waits.count() === 2, await waits.count())
      await page.evaluate(() => {
        window.asked = []; let task
        const ask = Element.prototype.checkVisibility
        Element.prototype.checkVisibility = function (...x) {
          if (this.matches('[data-own-thread]')) { if (!task) { asked.push(task = { times: 0 }); queueMicrotask(() => { task = undefined }) } task.times++ }
          return ask.apply(this, x)
        }
      })
      await s.show()
      const asked = await page.evaluate(() => window.asked.map(x => x.times))
      check('plans drawn together: whether they are in view is asked once for all of them', asked.length > 0 && asked.every(n => n === 1), asked)
      check('plans drawn together: no errors', !s.errors.length, s.errors)
    } finally { await s.close() }
  })
}
// The same quiz on the Voyage's page and in the conversation beside it: one answer is on its way, whichever it was given in.
async function both({ part, start, check, text, quiz, HERE }, browser) {
  for (const inCard of [false, true]) for (const fails of [false, true]) await part(`write on both ${inCard} ${fails}`, async () => {
    const theme = fails ? 'midnight' : 'fieldnotes', s = await start(browser, { width: 1440, theme }), { page } = s, name = `write on, side by side, answered ${inCard ? 'in the conversation' : 'on the page'}${fails ? ', not saved' : ''}`
    const here = page.locator('[data-quiz]:not([data-own-quiz] *)'), card = page.locator('[data-own-quiz]'), from = inCard ? card : here, given = () => s.j.entries().filter(x => x.body.status === 'resolved').length, tab = to => page.locator(`[data-voyage-views] [data-view=${to}]`).click()
    const looks = async () => [await here.locator('[data-quiz-press]').evaluateAll(a => a.map(b => b.ariaDisabled === 'true' && +getComputedStyle(b).opacity < 1)), await text(here.locator('[id$=quiz-said]'))]
    const hit = async b => { const r = await b.boundingBox(); await page.mouse.click(r.x + r.width / 2, r.y + r.height / 2) }
    // On Questions they are answered there, whatever is on its way, and the conversation has its one line.
    const once = async when => check(`${name}: ${when}, there is one Next, and the conversation has a line`, await page.locator('[data-quiz-answer] >> visible=true').count() === 1 && /On the Questions tab/.test(await text(card)), await text(card))
    try {
      s.j.ask(HERE); s.did('quiz_ask', { voyage: HERE, questions: quiz }, { voyage: HERE, asked: [] }); await s.show()
      await s.go('home'); await page.locator(`[data-home-needs] [data-quiz-open="${HERE}"]`).first().click(); await here.locator('[data-quiz-answer]').waitFor()
      if (inCard) { await tab('overview'); await card.locator('[data-quiz-answer]').waitFor() }
      s.refuse(fails); const done = s.hold(); await from.locator('[data-quiz-choice]').first().click(); await from.locator('[data-quiz-answer]').click(); if (inCard) await tab('questions'); await page.waitForTimeout(900)
      const was = [await looks(), given()]
      check(`${name}: Next and Skip look unready, and it says that it is being saved`, was[0][0].length === 2 && was[0][0].every(Boolean) && /^Saving your (last )?answer…$/.test(was[0][1]), was)
      await once('while it is being saved'); await s.shot(`write-on-both-${inCard ? 'card' : 'page'}-${theme}`)
      // What they choose and write meanwhile is theirs, and goes nowhere yet.
      await here.locator('[data-quiz-choice]').nth(1).click(); await here.locator('textarea').fill('And a note'); await page.waitForTimeout(700); await hit(here.locator('[data-quiz-answer]')); await page.waitForTimeout(200)
      const now = [await looks(), given()]
      check(`${name}: a press on Next starts no second answer, and says why`, now[1] === was[1] && now[0][0].every(Boolean) && /^Still saving your (last )?answer\.$/.test(now[0][1]), now)
      done(); await here.locator('[data-quiz-answer]:not([aria-disabled])').waitFor(); await page.waitForTimeout(300)
      const then = [await looks(), given()]
      check(`${name}: then it is ready, with one answer given or none, and what they wrote is still there`, then[1] === (fails ? 0 : 1) && then[0][0].every(x => !x) && Object.values(s.kept()).includes('And a note'), [then, s.kept()])
      await once('after it'); if (fails) check(`${name}: and the page says that it wasn't saved`, (inCard ? /Not saved\. Your answer is still here\. Try again\./ : /wasn’t saved/).test(await text(here)), await text(here))
      await tab('overview'); check(`${name}: on another tab the conversation has them again`, await card.locator('[data-quiz-answer]').isVisible(), await text(card))
      check(`${name}: no errors`, !s.errors.length, s.errors)
    } finally { await s.close() }
  })
}
// Its plan isn't in the conversation, so reading it opens the Voyage it is in.
exports.apart = async ({ part, start, check, title, into, steps, quiz, NEW }, browser) => {
  for (const [width, theme] of [[1440, 'fieldnotes'], [1440, 'midnight'], [390, 'midnight']]) await part(`plan apart ${width} ${theme}`, async () => {
    const s = await start(browser, { width, theme }), { page } = s, name = `plan apart ${width} ${theme}`, box = page.locator('[data-own-quiz]'), go = box.locator('[data-to-plan]')
    try {
      await s.talk(); s.j.ask(NEW); s.did('quiz_ask', { voyage: NEW, questions: quiz }, { voyage: NEW, asked: [] }); await s.show()
      for (let i = 0; i < 3; i++) { await box.locator('[data-quiz-choice]').first().click(); await box.locator('[data-quiz-answer]').click(); if (i < 2) await title(page, quiz[i + 1].question) }
      await title(page, 'That’s settled').catch(() => {}); s.t.working = true; s.app.host.look(); await s.show()
      s.t.working = false; s.j.plan(NEW, steps); await s.show(); await go.waitFor(); await into(go); await s.shot(`plan-apart-${width}-${theme}`)
      const at = await go.evaluate(b => ({ high: b.getBoundingClientRect().height, display: getComputedStyle(b).display }))
      check(`${name}: Read the plan is a button, not a row`, at.display !== 'grid' && at.high < 60, at)
      // They begin a change, and the app is opened again before it is sent.
      await box.locator('[data-own-fold] > summary').click(); await box.locator('[data-quiz-go="1"]').click(); await title(page, quiz[1].question); await box.locator('textarea').fill('Only on Mondays'); await page.waitForTimeout(300)
      await page.reload(); await page.waitForTimeout(700); await page.evaluate(t => { document.documentElement.dataset.theme = t }, theme); await s.talk(); await title(page, 'Your answers'); await into(go)
      check(`${name}: Read the plan only opens it, so it takes a press at once`, !await go.evaluate(b => b.hasAttribute('data-settling') || b.ariaDisabled === 'true')); await page.waitForTimeout(900); await s.shot(`plan-apart-${width}-${theme}-begun`)
      const now = (await box.innerText()).replace(/\s+/g, ' ')
      check(`${name}: with a change not sent it stays open, says so, and still has the way to the plan`, /You haven’t sent this change/.test(now) && /Only on Mondays/.test(now) && !/You answered|That’s settled/.test(now) && await go.count() === 1, now)
      check(`${name}: with a way back to it, a word under that answer, and nothing said twice`, /Go back to it Remove/.test(now) && /On the lock screen Change not sent|How should it arrive\?[^?]*Change not sent/.test(now) && (now.match(/Change not sent/g) ?? []).length === 1 && !/Your plan is ready|decisions are recorded/.test(now), now)
      await go.click(); await page.waitForTimeout(200)
      check(`${name}: and opens its Voyage`, s.calls.some(([c, x]) => c === 'journal-choose' && x === NEW), s.calls.map(c => c[0]))
    } finally { await s.close() }
  })
}
