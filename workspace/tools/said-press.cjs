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
const you = (text, more) => ({ kind: 'you', text, made: true, ...(shown(text) ? { parts: shown(text) } : {}), ...more })
const long = 'Weekly classes only, for now.\n\nThe single workshops have no list of who is coming, so nobody would get one. I’d add them once bookings are in.'
const sent = {
  answers: you(`My answers for “Remind students”:\n\nQuestion: Which classes should send one first?\n${cite('What Engineer answered', long)}\n\nQuestion: Who should get a reminder?\nMy answer: Everyone with a class`),
  goal: you(`Quiz me on what you need to know before you plan “Remind students”.\n\n${cite('The Voyage’s goal', 'Nobody forgets a class.', 'recorded')}`),
  unpressed: you(`This stands on record for the plan for “Remind students”:\n\n${cite('What is recorded under the owner’s name', 'Approve', 'unpressed')}`),
  change: you(`I’d like changes to the plan for “Remind students”.\n\n${mine('You wrote:\n> Post it first\nPlease don’t.')}`),
  counted: you(`I changed an answer for “Remind students”:\n\nQuestion: Which classes?\nBefore:\n${cite('What Engineer answered', 'Monday')}\nNow: Tuesday`, { answers: 'You changed an answer' }),
  plain: you('Look at this:\n> Push it', { made: undefined, about: { kind: 'Voyage', id: 'reminders', name: 'Remind students' } }),
}
async function look(browser, width, theme) {
  const at = `${width} ${theme}`, s = await open(browser, { width, height: 1000, theme, own: [...Object.values(sent), { kind: 'role', text: 'Thanks. I’ll plan it from these.' }], layouts: () => ({ show: 'hidden' }), journal: showing([v('reminders', 'Remind students', 'ship')], 'reminders'),
    crew: { state: 'ready', login: 'shared', roles: [crewRole('first-mate', 'First mate', 'idle', { running: true, own: true })] } }), { page } = s
  await page.evaluate(() => document.querySelector('[data-place=conversations], [data-link=conversations]').click())
  await page.locator('[data-own-open=first-mate]').click()
  const row = page.locator('[data-own-item=you]'), quote = n => row.nth(n).locator('[data-own-quote]')
  await row.first().waitFor()
  check(`${at}: each quote is one line at first, saying whose it is`, await quote(0).locator('summary > span').last().innerText() === 'Engineer’s answer' && await page.locator('[data-own-quote] blockquote').count() === 0 && await row.nth(4).locator('[data-own-quote]').count() === 0)
  check(`${at}: one Marlotte put together says so, and one the owner wrote doesn’t`, (await row.evaluateAll(all => all.map(x => /Put together by Marlotte/.test(x.innerText)))).join() === 'true,true,true,true,false,false')
  const copied = await row.nth(1).evaluate(x => { const s = getSelection(); s.selectAllChildren(x); const t = s.toString().trim(); s.removeAllRanges(); return t })
  check(`${at}: copied, it is the message’s words and none of the app’s labels`, copied === 'Quiz me on what you need to know before you plan “Remind students”.', copied)
  if (shots) await page.screenshot({ path: path.join(shots, `said-${width}-${theme}-folded.png`) })
  await row.nth(4).locator('summary').click(); await quote(4).waitFor()
  for (const n of [0, 1, 2, 4]) { await quote(n).locator('summary').focus(); await page.keyboard.press('Enter'); await quote(n).locator('blockquote').waitFor() }
  check(`${at}: and the keyboard stays on the one it opened`, await page.evaluate(() => document.activeElement.matches('[data-own-quote] > summary')))
  const texts = await row.allInnerTexts()
  check(`${at}: none of them shows how Marlotte wrote it down`, texts.slice(0, 5).every(t => !/which the owner|in the owner’s own words|as it is recorded/.test(t)) && texts.filter(t => /^> /m.test(t)).length === 2, texts)
  check(`${at}: what Engineer answered stands apart, under Engineer’s name and face`, await quote(0).locator('summary').innerText() === 'Engineer’s answer' && await quote(0).locator('blockquote').innerText() === long && await quote(0).locator('summary > :not(span:last-of-type):not(small):not(svg)').first().isVisible(), texts[0])
  check(`${at}: and the owner’s own answer isn’t in it`, texts[0].includes('My answer: Everyone with a class') && !(await quote(0).innerText()).includes('Everyone'))
  check(`${at}: the goal says that is what it is`, await quote(1).locator('summary').innerText() === 'The Voyage’s goal')
  check(`${at}: nobody is told they pressed what they didn’t`, await quote(2).locator('summary').innerText() === 'Recorded under your name, not pressed here')
  check(`${at}: the owner’s own words stay theirs, quote or no quote`, await quote(3).count() === 0 && await quote(5).count() === 0 && texts[3].includes('> Post it first') && texts[5].includes('> Push it'), [texts[3], texts[5]])
  check(`${at}: the same in one that is folded`, await quote(4).locator('summary').innerText() === 'Engineer’s answer' && texts[4].includes('Now: Tuesday'), texts[4])
  check(`${at}: whose it is, is never cut`, await page.locator('[data-own-quote] > summary > span').evaluateAll(all => all.every(x => x.scrollWidth <= x.clientWidth + 1)))
  check(`${at}: what it was about leads there`, await page.locator('[data-own-about-link]').getAttribute('data-in-app') === 'marlotte:voyage/reminders')
  check(`${at}: nothing is cut off at the side`, await page.locator('[data-own-quote]').evaluateAll(all => all.every(x => x.scrollWidth <= x.clientWidth + 1)))
  if (shots) { await row.first().scrollIntoViewIfNeeded(); await page.screenshot({ path: path.join(shots, `said-${width}-${theme}.png`) }); await row.nth(4).scrollIntoViewIfNeeded(); await page.screenshot({ path: path.join(shots, `said-${width}-${theme}-end.png`) }) }
  await s.context.close()
}
;(async () => {
  if (shots) fs.mkdirSync(shots)
  const browser = await pw.chromium.launch({ executablePath: EXE, headless: true, args: ['--disable-background-networking'] })
  try { for (const theme of ['fieldnotes', 'midnight']) for (const width of [1280, 390]) try { await look(browser, width, theme) } catch (e) { check(`${width} ${theme}: could not go on`, false, e.message.split('\n')[0]) } } finally { await browser.close() }
  console.log(`${results.filter(Boolean).length}/${results.length} passed`)
  if (results.some(r => !r)) process.exitCode = 1
})()
