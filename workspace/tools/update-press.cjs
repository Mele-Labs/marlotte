// Development only. Updates pressed in headless Chromium against a staged renderer: the row at the foot of the
// sidebar, what it opens, and Build history. The updater is a stand-in, so nothing is downloaded or replaced.
//
//   MARLOTTE_DIALOGUE_STAGE=<staged src> node workspace/tools/update-press.cjs [picture folder]
//
// Stage as crew-press.cjs says. Prints one line per check and exits 1 if any fails.
const fs = require('node:fs'), path = require('node:path')
const { open, pw, EXE } = require('./mission-press.cjs')
const shots = process.argv[2]
if (shots) fs.mkdirSync(shots, { recursive: true })
const results = [], check = (name, ok, seen) => { results.push(!!ok); console.log((ok ? 'PASS ' : 'FAIL ') + name + (ok ? '' : ' | ' + JSON.stringify(seen))) }
const b = n => ({ tag: 'local-' + n, label: 'Build ' + n })
const changes = ['Name the step when a result waits in another Voyage', 'Keep a half-typed answer after a step is given out again', 'Open Settings from the keyboard', 'Show a Page’s links in the sidebar', 'Stop the sidebar covering a Page’s first line', 'Say who sent each message']
const offer = { ...b(1533), builtAt: '2026-12-24T08:10:00Z', changes }
const calm = { state: 'idle', build: b(1531), offer: null, problem: null, progress: null, held: null, finished: null, previous: b(1528), leaving: null, recovery: null, kept: [], builds: [],
  history: [{ op: 'install', build: 'local-1531', label: 'Build 1531', time: '2026-12-23T18:02:00Z', outcome: 'ok', cause: null }, { op: 'failed', build: 'local-1530', label: 'Build 1530', time: '2026-12-23T12:00:00Z', outcome: 'failed', cause: 'it closed before its window opened' }] }
const ready = { offer, builds: [offer, { ...b(1532), builtAt: '2026-12-24T07:00:00Z', changes: ['Say who sent each message'] }] }
const counts = { pages: 2, voyages: 1, messages: 14, reports: 1, more: true }
const none = { pages: 0, voyages: 0, messages: 0, reports: 0, more: false }

async function run(browser, width, height, theme) {
  const { page, context } = await open(browser, { width, height, theme, updates: { ...calm } })
  const is = (name, ok, seen) => check(`${width} ${name}`, ok, seen)
  const foot = page.locator('nav [data-updates]'), box = page.locator('[data-updates-pop]'), words = async el => (await el.innerText()).replace(/\s+/g, ' ').trim()
  const say = view => page.evaluate(v => window.__press.updates.say(v), view), answer = (view = {}) => page.evaluate(v => window.__press.updates.answer(v), view)
  const refuse = (text, view = {}) => page.evaluate(([t, v]) => window.__press.updates.refuse(t, v), [text, view]), acts = () => page.evaluate(() => JSON.stringify(window.__press.updates.acts.splice(0)))
  const button = name => box.getByRole('button', { name, exact: true }), shoot = async name => { if (shots) await page.waitForTimeout(400), await page.screenshot({ path: path.join(shots, `${name}-${width}.png`) }) }
  // The page hears that it closed a moment later.
  const escape = async () => { await page.keyboard.press('Escape'); await page.waitForTimeout(40) }
  const inUse = () => page.evaluate(() => document.activeElement?.textContent)
  const fits = () => box.evaluate(el => { const r = el.getBoundingClientRect(); return r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight && el.scrollWidth <= el.clientWidth })
  const menu = async () => { if (width < 1024 && !await page.evaluate(() => document.querySelector('main-host').hasAttribute('data-rail-open'))) await page.locator('[data-rail-toggle]').click() }
  try {
    await menu()
    is('with nothing new the row says only which build this is', await words(foot) === 'Build 1531' && !await foot.getAttribute('data-tone'), await words(foot))
    await shoot('calm')
    await foot.click()
    is('and pressing it says so, with a way to look again', /^Build 1531 This is the newest build\. Check again Go back to Build 1528 Build history$/.test(await words(box)), await words(box))
    is('a press on the row starts nothing', await acts() === '[]')
    await escape()
    is('Escape closes it and gives the row the keyboard back', !await box.isVisible() && await foot.evaluate(el => el === document.activeElement))
    if (width < 1024) is('and leaves the sidebar open', await page.evaluate(() => document.querySelector('main-host').hasAttribute('data-rail-open')))
    await page.keyboard.press('Enter')
    is('Return opens it', await box.isVisible())
    await foot.evaluate(el => el.click())
    is('a second press closes it', !await box.isVisible())

    await say(ready)
    is('a newer build is named in the row, by words and an icon as well as colour', await words(foot) === 'Build 1533 ready' && await foot.getAttribute('data-tone') === 'ready')
    await foot.click()
    const told = await words(box)
    is('what it opens names both builds, four changes and what a press does', /^Build 1533 is ready You have Build 1531 Name the step.*Show a Page’s links in the sidebar 2 more changes in Build history Update and restart/.test(told), told)
    is('it fits', await fits())
    await shoot('ready')
    await button('Update and restart').focus()
    await page.keyboard.press('Enter'); await page.keyboard.press('Enter')
    const sent = await acts()
    is('pressed twice, it is asked for once, by its own tag', sent === '[["update","local-1533"]]', sent)
    await say({ state: 'downloading', progress: { bytes: 12e6, total: 48e6 } })
    is('the bytes are the real ones', /^Getting Build 1533 12 of 48 MB Cancel$/.test(await words(box)) && /25%/.test(await words(foot)), [await words(box), await words(foot)])
    await button('Cancel').focus()
    await say({ progress: { bytes: 24e6, total: 48e6 } })
    is('they move without taking the keyboard from Cancel', await inUse() === 'Cancel' && /24 of 48/.test(await words(box)))
    await shoot('downloading')
    await say({ state: 'preparing', progress: null })
    is('checking has no made-up amount', await words(box) === 'Checking Build 1533 Cancel', await words(box))
    await say({ state: 'waiting', held: { crew: ['first-mate', 'architecture'], words: false } })
    is('a busy crew is named and waited for', /^Waiting to restart First mate and Architecture are still working\. Marlotte restarts when they finish\. Cancel$/.test(await words(box)), await words(box))
    await shoot('waiting')
    await say({ held: { crew: ['architecture'], words: true } })
    is('so are words that aren’t saved', /Architecture is still working.*Some of your words aren’t saved yet\./.test(await words(box)), await words(box))
    await escape()
    is('closed, the row still says it waits', await words(foot) === 'Waiting to restart')
    is('and closing it cancels nothing', await acts() === '[]')
    await foot.click()
    await button('Cancel').click()
    is('Cancel works while the update is under way', await acts() === '[["cancel"]]')
    await say({ state: 'closing', held: null })
    is('the last thing it says offers nothing to press', !await box.getByRole('button').count(), await words(box))

    await refuse('Error invoking remote method \'updates-act\': Error: The download was interrupted', { state: 'idle', held: null })
    await answer()
    is('a failure is said, once, and stays', (await words(box)).split('The download was interrupted.').length === 2, await words(box))
    is('beside the build that can still be had', await button('Update and restart').isEnabled())
    await shoot('failed')
    await escape()
    await say({ offer: null, builds: [], problem: 'The builds on this Mac can’t be read' })
    is('a check that failed is a problem in the row, not “newest”', await words(foot) === 'Update problem' && await foot.getAttribute('data-tone') === 'trouble')
    await foot.click()
    is('and says why', /can’t be read\. Check again/.test(await words(box)) && !/newest/.test(await words(box)), await words(box))
    await escape()

    await say({ problem: null })
    await foot.click()
    await button('Go back to Build 1528').click()
    is('going back counts first', await acts() === '[["count"]]')
    await say({ state: 'counting' })
    await answer({ state: 'idle', leaving: { written: counts, state: 's1', kept: null } })
    const left = await words(box)
    is('it says what would be left behind, and that not all of it can be counted', /^Go back to Build 1528\? You’d leave behind what changed since: 2 Pages 1 Voyage 14 messages 1 note or report Other changes that Marlotte can’t count It stays on this Mac\./.test(left), left)
    is('it fits', await fits())
    await shoot('goback')
    await button('Go back and restart').click()
    is('the yes is to exactly what was counted', await acts() === '[["back","s1"]]')
    await refuse('Something was written since', { leaving: { written: { ...counts, pages: 3 }, state: 's2', kept: null } })
    is('anything written since asks again with the new counts', /Something was written since\..*3 Pages/.test(await words(box)), await words(box))
    await escape()
    is('closed without a yes, it is cancelled, so the Engine starts again', await acts() === '[["cancel"]]')
    await answer({ leaving: null })
    await say({ leaving: { written: none, state: null, kept: null } }); await foot.click()
    is('with nothing to leave it says that', /Nothing you wrote is left behind\./.test(await words(box)), await words(box))
    await button('Stay on Build 1531').click(); await acts(); await answer({ leaving: null }); await escape()

    const kept = [{ name: 'k1', at: '2026-12-22T09:30:00Z', back: false }, { name: 'k2', at: '2026-12-23T19:00:00Z', back: true }]
    await say({ recovery: { message: 'Build 1533 didn’t start', label: 'Build 1531', aside: 'k2' }, kept })
    is('a build that didn’t start is said in the row, unasked', await words(foot) === 'Back on Build 1531')
    await foot.click()
    is('with what runs now, where the data is and one thing to press', /^Build 1533 didn’t start Build 1531 is running again\. The data you had before is set aside on this Mac\. Bring it back Build history and data set aside$/.test(await words(box)), await words(box))
    await shoot('recovered')
    await button('Bring it back').click()
    is('it counts that data first', await acts() === '[["countKept","k2"]]')
    await answer({ leaving: { written: { ...none, pages: 1 }, state: 's3', kept: 'k2' } })
    is('and says what would take its place', /^Bring back the data set aside .*\? This takes its place, and is set aside instead: 1 Page Keep what’s here Bring it back and restart$/.test(await words(box)), await words(box))
    await button('Bring it back and restart').click()
    const yes = await acts()
    is('that yes names the data and the count', yes === '[["bringBack",{"name":"k2","state":"s3"}]]', yes)
    await answer({ leaving: null })
    await say({ recovery: { message: 'Build 1533 didn’t start', label: 'Build 1531', aside: null } })
    await button('OK').click()
    is('an ordinary failure is read and put away', await acts() === '[["dismiss"]]' && !await box.isVisible())
    await answer({ recovery: null, finished: { label: 'Build 1531' } })
    is('a new build’s first start says so', await words(foot) === 'Updated to Build 1531')

    await say({ ...ready, finished: null })
    await foot.click()
    await button('Build history and data set aside').click()
    const builds = page.locator('.builds')
    await builds.waitFor()
    is('Build history is a page of its own, and takes the keyboard', await inUse() === 'Build history' && await page.locator('header .current').innerText() === 'Build history' && !await page.locator('nav [aria-current]').count() && !await box.isVisible() && !await page.locator('main .private').isVisible())
    const all = await words(builds)
    is('it has what is ready, what is here, data set aside and what happened', ['Ready', 'Say who sent each message', 'Running now', 'The build before it', 'Needs a newer build than this one', 'Updated to Build 1531', 'it closed before its window opened.'].every(x => all.includes(x)), all)
    const can = JSON.stringify(await builds.getByRole('button').allInnerTexts())
    is('only what can be done has a button', can === '["Update and restart","Go back","Bring it back"]', can)
    is('nothing runs off its side', await page.evaluate(() => { const m = document.querySelector('main'); return m.scrollWidth <= m.clientWidth }))
    await shoot('history')
    await builds.getByRole('button', { name: 'Go back' }).click()
    is('its buttons ask in the popover', await box.isVisible() && await acts() === '[["count"]]')
    await answer({ leaving: { written: none, state: null, kept: null } })
    await escape(); await answer({ leaving: null })
    await menu()
    await page.locator('nav [data-place=home]').click()
    is('another page puts it away', !await builds.isVisible() && await page.locator('main .private').isVisible())
    const errors = await page.evaluate(() => window.__press.errors)
    is('no error on the page', !errors.length, errors)
  } catch (error) { is('could not go on', false, error.message.split('\n').slice(0, 3).join(' ')); await shoot('stopped') } finally { await context.close() }
}
;(async () => {
  const browser = await pw.chromium.launch({ executablePath: EXE, headless: true, args: ['--disable-background-networking'] })
  try { await run(browser, 1440, 900, 'midnight'); await run(browser, 390, 844, 'fieldnotes') } finally { await browser.close() }
  const failed = results.filter(ok => !ok).length
  console.log(`${results.length - failed}/${results.length} passed`)
  process.exitCode = failed ? 1 : 0
})()
