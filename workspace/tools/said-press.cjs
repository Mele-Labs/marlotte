// Development only. What the owner reads back of a message Marlotte put together from their presses: their own words,
// and what it quotes apart from them. Headless Chromium against a staged renderer; the messages are made and split by
// the app's own desktop/marks.cjs.
//
//   MARLOTTE_DIALOGUE_STAGE=<staged src> node workspace/tools/said-press.cjs [new folder for pictures]
//
// Prints one line per check and exits 1 if any fails.
const fs = require('node:fs'), path = require('node:path')
const { open, showing, crewRole, v, pw, EXE } = require('./mission-press.cjs'), { cite, mine, shown } = require('../../desktop/marks.cjs')
const shots = process.argv[2]
const results = [], check = (what, ok, saw) => { results.push(!!ok); console.log((ok ? 'PASS ' : 'FAIL ') + what + (ok ? '' : ' | ' + JSON.stringify(saw))) }
const you = (text, more) => ({ kind: 'you', text, ...(shown(text) ? { parts: shown(text) } : {}), ...more })
const long = 'Weekly classes only, for now.\n\nThe single workshops have no list of who is coming, so nobody would get one. I’d add them once bookings are in.'
const LAST = 'Seven. Do not send any of this until Rosa agrees.'
const sent = {
  answers: you(`My answers for “Remind students”:\n\nQuestion: Which classes should send one first?\n${cite('What Engineer answered', long)}\n\nQuestion: Who should get a reminder?\nMy answer: Everyone with a class`),
  goal: you(`Quiz me on what you need to know before you plan “Remind students”.\n\n${cite('The Voyage’s goal', 'Nobody forgets a class.', 'recorded')}`),
  unpressed: you(`This stands on record for the plan for “Remind students”:\n\n${cite('What is recorded under the owner’s name', 'Approve', 'unpressed')}`),
  change: you(`I’d like changes to the plan for “Remind students”.\n\n${mine('You wrote:\n> Post it first\nPlease don’t.')}`),
  counted: you(`I changed an answer for “Remind students”:\n\nQuestion: Which classes?\nBefore:\n${cite('What Engineer answered', 'Monday')}\nNow: Tuesday`, { answers: 'You changed an answer' }),
  plain: you('Look at this:\n> Push it', { about: { kind: 'Voyage', id: 'reminders', name: 'Remind students' } }),
  far: you(`My answers for “Remind students”:\n\nQuestion: How should it arrive?\n${cite('What UX Principal answered', 'On the lock screen')}\n\nQuestion: Why?\n${cite('What Engineer answered', Array.from({ length: 24 }, (_, n) => `Reason ${n + 1}: one more thing to know.`).join('\n'))}\n\nQuestion: Who?\nMy answer: Everyone`, { about: { kind: 'Page', id: 'pg_1', name: 'What we are making and why it matters to every student who books a class with us this spring' } }),
  unsplit: you('My answers:\n\nWhat Engineer answered:\n> Push it', { unsplit: true }),
  seven: you(`My answers for “Remind students”:\n\nQuestion: Which classes first?\n${cite('What Engineer answered', ['One. Only the weekly classes, for now.', 'Two. The workshops wait for March.', 'Three. Ask the students first.', 'Four. Send it the evening before.', 'Five. Teachers get a copy.', 'Six. Nobody hears about a class they left.', LAST].join('\n\n'))}\n\nQuestion: Who?\nMy answer: Everyone`),
  picked: you('Is this still right?', { about: { kind: 'Page', id: 'pg_2', name: 'Harbor notes', passage: { text: '- [ ] Rope\n- [ ] Lamp oil\n\nCount the lamps', blocks: ['a', 'b', 'c'] } } }),
}
const command = 'npm test', ran = [{ id: 'cmd', at: '2026-12-24T12:00:00.000Z', rev: 1, kind: 'role', text: '```sh\n' + command + '\n```', commands: [command] },
  { id: 'ran', at: '2026-12-24T12:00:00.000Z', rev: 1, kind: 'run', of: 'cmd', block: 0, folder: '/example/harbor', command, output: Array.from({ length: 40 }, (_, n) => `line ${n + 1}`).join('\n'), code: 1, ms: 900 }]
async function look(browser, width, theme) {
  const at = `${width} ${theme}`, s = await open(browser, { width, height: 1000, theme, own: [...Object.values(sent), { kind: 'role', text: 'Thanks. I’ll plan it from these.' }, ...ran], layouts: () => ({ show: 'hidden' }), journal: showing([v('reminders', 'Remind students', 'ship')], 'reminders'),
    crew: { state: 'ready', login: 'shared', roles: [crewRole('first-mate', 'First mate', 'idle', { running: true, own: true })] } }), { page } = s
  await page.evaluate(() => document.querySelector('[data-place=conversations], [data-link=conversations]').click())
  await page.locator('[data-own-open=first-mate]').click()
  const row = page.locator('[data-own-item=you]'), quote = n => row.nth(n).locator('[data-own-quote]')
  await row.first().waitFor()
  check(`${at}: each quote is one line at first, saying whose it is`, await quote(0).locator('[data-own-whose] > span').innerText() === 'Engineer’s answer' && await page.locator('details[data-own-quote] blockquote').count() === 0 && await row.nth(4).locator('[data-own-quote]').count() === 0)
  check(`${at}: only one that can’t be told apart says who put it together`, (await row.evaluateAll(all => all.map(x => /Put together by Marlotte/.test(x.innerText)))).join() === 'false,false,false,false,false,false,false,true,false,false')
  check(`${at}: what was recorded for the owner stands open, and says so`, (await quote(2).innerText()).trim() === 'Approve\nRecorded under your name, not pressed here' && await quote(2).locator('summary').count() === 0, await quote(2).innerText())
  // What a copy takes, read from the selection: the clipboard is the whole Mac's, and the owner may be using it.
  const copy = n => row.nth(n).evaluate(x => { const s = getSelection(); s.selectAllChildren(x); const t = s.toString().trim(); s.removeAllRanges(); return t }), copied = await copy(1)
  check(`${at}: copied, a folded quote isn’t taken along`, copied === 'Quiz me on what you need to know before you plan “Remind students”.', copied)
  if (shots) await page.screenshot({ path: path.join(shots, `said-${width}-${theme}-folded.png`) })
  await row.nth(4).locator('summary').click(); await quote(4).waitFor()
  for (const [n, k] of [[0], [1], [4], [6, 1]]) { const quote = m => row.nth(m).locator('[data-own-quote]').nth(k ?? 0); await quote(n).locator('summary').focus(); await page.keyboard.press('Enter'); await quote(n).locator('blockquote').waitFor() }
  check(`${at}: and the keyboard stays on the one it opened`, await page.evaluate(() => document.activeElement.matches('[data-own-quote] > summary')))
  const inside = row.nth(6).locator('blockquote')
  await page.keyboard.press('Tab'); await page.keyboard.press('End')
  check(`${at}: a long answer scrolls inside, by keyboard too`, await inside.evaluate(async x => { await new Promise(r => setTimeout(r, 400)); return x.scrollHeight > x.clientHeight * 1.5 && x.scrollTop > 0 }), await inside.evaluate(x => [x.scrollHeight, x.clientHeight, x.scrollTop, document.activeElement.tagName]))
  // From the last thing read in a quote to the question under it.
  const under = await page.evaluate(() => [6, 0].map(n => { const q = document.querySelectorAll('[data-own-item=you]')[n].querySelector('[data-own-quote]'); return q.nextElementSibling.getBoundingClientRect().top - (q.querySelector('blockquote') ?? q.querySelector('[data-own-whose]')).getBoundingClientRect().bottom }))
  check(`${at}: the same space above a question, whether the quote is open or not`, Math.abs(under[0] - under[1]) <= 2, under)
  check(`${at}: a short answer is read whole without a press`, await row.nth(6).locator('[data-own-whose] small').first().evaluate(x => x.innerText === 'On the lock screen' && x.scrollWidth <= x.clientWidth))
  const color = q => q.evaluate(x => getComputedStyle(x).color)
  check(`${at}: the owner’s words are as dark as a crew member’s`, new Set([await color(row.nth(4).locator('p').first()), await color(quote(4).locator('blockquote')), await color(row.nth(0).locator('p').first())]).size === 1)
  check(`${at}: a long name above a message stays in the window`, await page.locator('[data-own-about-link]').evaluateAll(all => all.length === 3 && all.every(x => x.getBoundingClientRect().left >= x.closest('[data-own-item]').parentElement.getBoundingClientRect().left && x.getBoundingClientRect().right <= innerWidth && x.getBoundingClientRect().height < 32 && x.querySelector('[data-about]').getBoundingClientRect().height < 30)))
  const taken = [await copy(0), await copy(2), await copy(7)]
  check(`${at}: copied, an open quote says whose it is`, /first\?\s+Engineer’s answer\s+Weekly classes only, for now\.[^]*bookings are in\.\s+Question: Who/.test(taken[0]) && /Approve\s+Recorded under your name, not pressed here$/.test(taken[1]) && /^Put together by Marlotte\s+My answers:/.test(taken[2]), taken)
  // Seven short points: the cut falls on a blank line, so the words alone would look finished.
  const seven = quote(8), body = seven.locator('blockquote'), all = seven.getByRole('button', { name: 'Show all' }), faded = () => body.evaluate(x => getComputedStyle(x).maskImage !== 'none')
  const arrow = () => seven.evaluate(q => { const a = q.querySelector('summary > svg:last-child').getBoundingClientRect(), m = q.closest('[data-own-item]').getBoundingClientRect(); return [a.left + a.width / 2 - m.right, a.top + a.height / 2 - m.top].map(Math.round) })
  const folded = await arrow(); await seven.locator('summary').click(); await body.waitFor(); const opened = await arrow()
  check(`${at}: the chevron stays where it is, open or closed`, Math.abs(folded[0] - opened[0]) <= 1 && Math.abs(folded[1] - opened[1]) <= 1, [folded, opened])
  const seen = () => body.evaluate((x, last) => { const n = x.firstChild, at = n.data.indexOf(last), r = document.createRange(); r.setStart(n, at); r.setEnd(n, n.length); return r.getBoundingClientRect().bottom <= x.getBoundingClientRect().bottom + 1 }, LAST)
  check(`${at}: seven points: the end is out of view, and both the fade and “Show all” say so`, !await seen() && await faded() && await all.isVisible(), [await seen(), await faded(), await all.isVisible()])
  if (shots) { await row.nth(8).scrollIntoViewIfNeeded(); await page.screenshot({ path: path.join(shots, `said-${width}-${theme}-seven.png`) }) }
  await body.evaluate(x => { x.scrollTop = x.scrollHeight }); await page.waitForTimeout(100)
  check(`${at}: seven points: with nothing more below, nothing fades`, await seen() && !await faded())
  await body.evaluate(x => { x.scrollTop = 0 }); await all.press('Enter'); await page.waitForTimeout(100)
  check(`${at}: seven points: all of it, with neither sign, and the keyboard on its line`, await seen() && !await faded() && !await all.isVisible() && await body.evaluate(x => x.scrollHeight <= x.clientHeight + 1) && await seven.locator('summary').evaluate(x => x === document.activeElement))
  if (shots) { await row.nth(8).scrollIntoViewIfNeeded(); await page.screenshot({ path: path.join(shots, `said-${width}-${theme}-seven-all.png`) }) }
  check(`${at}: a short one has neither`, await quote(4).locator('[data-own-whole]').isHidden() && await quote(4).locator('blockquote').evaluate(x => getComputedStyle(x).maskImage === 'none') && await quote(2).locator('[data-own-whole]').isHidden())
  const texts = await row.allInnerTexts(), pick = quote(9)
  check(`${at}: what he selected is a line of its own after his words, and the Page a way there`, /^Page\s+Harbor notes\s+Is this still right\?\s+3 blocks you selected\s+Rope$/.test(texts[9].trim()) && await row.nth(9).locator('[data-in-app="marlotte:page/pg_2"]').count() === 1, texts[9])
  await pick.locator('summary').press('Enter')
  check(`${at}: opened, all of it is read as it stands in the Page`, await pick.locator('blockquote').innerText() === 'Rope\nLamp oil\n\nCount the lamps', await pick.innerText())
  const how = page.locator('[data-own-run] [data-own-how]'), fold = page.locator('[data-own-act=fold]'); await how.waitFor()
  // A crew member's answer, a selection and a command he played.
  const family = await page.evaluate(() => {
    const px = (el, k) => getComputedStyle(el)[k], box = el => el.getBoundingClientRect(), mid = (a, b) => Math.abs((box(a).top + box(a).bottom) / 2 - (box(b).top + box(b).bottom) / 2) < 3
    const one = (mark, name, arrow, beside = name) => ({ mark: Math.round(box(mark).width), size: px(name, 'fontSize'), weight: px(name, 'fontWeight'), arrow: [px(arrow, 'width'), box(arrow).left > box(beside).left, mid(arrow, beside)] })
    const of = q => { const s = q.querySelector('summary'); return one(s.firstElementChild, s.querySelector('[data-own-whose] > span'), s.lastElementChild) }
    const rows = [...document.querySelectorAll('[data-own-item=you]')], fold = document.querySelector('[data-own-act=fold]'), how = document.querySelector('[data-own-how]')
    return [of(rows[0].querySelector('[data-own-quote]')), of(rows[9].querySelector('[data-own-quote]')), { ...one(how.querySelector('svg'), how, fold.querySelector('svg'), fold), arrow: [px(fold.querySelector('svg'), 'width'), box(fold.querySelector('svg')).left > box(fold).left + 40, mid(fold.querySelector('svg'), fold)] }]
  })
  check(`${at}: an answer, a selection and a command are one family: the mark, the name and the chevron`, new Set(family.map(x => JSON.stringify(x))).size === 1, family)
  check(`${at}: none of them shows how Marlotte wrote it down`, texts.slice(0, 5).every(t => !/which the owner|in the owner’s own words|as it is recorded/.test(t)) && texts.filter(t => /^> /m.test(t)).length === 3, texts)
  check(`${at}: what Engineer answered stands apart, under Engineer’s name and face`, await quote(0).locator('summary').innerText() === 'Engineer’s answer' && await quote(0).locator('blockquote').innerText() === long && await quote(0).locator('summary > :not([data-own-whose]):not(svg)').first().isVisible(), texts[0])
  check(`${at}: and the owner’s own answer isn’t in it`, texts[0].includes('My answer: Everyone with a class') && !(await quote(0).innerText()).includes('Everyone'))
  check(`${at}: the goal says that is what it is`, await quote(1).locator('summary').innerText() === 'The Voyage’s goal')
  check(`${at}: the owner’s own words stay theirs, quote or no quote`, await quote(3).count() === 0 && await quote(5).count() === 0 && texts[3].includes('> Post it first') && texts[5].includes('> Push it'), [texts[3], texts[5]])
  check(`${at}: the same in one that is folded`, await quote(4).locator('summary').innerText() === 'Engineer’s answer' && texts[4].includes('Now: Tuesday'), texts[4])
  check(`${at}: whose it is, is never cut`, await page.locator('[data-own-whose] > span').evaluateAll(all => all.every(x => x.scrollWidth <= x.clientWidth + 1)))
  check(`${at}: what it was about leads there`, await page.locator('[data-own-about-link]').first().getAttribute('data-in-app') === 'marlotte:voyage/reminders')
  check(`${at}: nothing is cut off at the side`, await page.locator('[data-own-quote]').evaluateAll(all => all.every(x => x.scrollWidth <= x.clientWidth + 1)))
  if (shots) { await row.first().scrollIntoViewIfNeeded(); await page.screenshot({ path: path.join(shots, `said-${width}-${theme}.png`) }); await row.nth(4).scrollIntoViewIfNeeded(); await page.screenshot({ path: path.join(shots, `said-${width}-${theme}-end.png`) }); await row.nth(7).scrollIntoViewIfNeeded(); await page.screenshot({ path: path.join(shots, `said-${width}-${theme}-far.png`) }); await fold.scrollIntoViewIfNeeded(); await page.locator('[data-own-scroll]').first().evaluate(x => { x.scrollTop = x.scrollHeight }); await page.screenshot({ path: path.join(shots, `said-${width}-${theme}-family.png`) }) }
  await s.context.close()
}
;(async () => {
  if (shots) fs.mkdirSync(shots)
  const browser = await pw.chromium.launch({ executablePath: EXE, headless: true, args: ['--disable-background-networking'] })
  try { for (const theme of ['fieldnotes', 'midnight']) for (const width of [1280, 390]) try { await look(browser, width, theme) } catch (e) { check(`${width} ${theme}: could not go on`, false, e.message.split('\n')[0]) } } finally { await browser.close() }
  console.log(`${results.filter(Boolean).length}/${results.length} passed`)
  if (results.some(r => !r)) process.exitCode = 1
})()
