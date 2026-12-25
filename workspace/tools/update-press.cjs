// Development only. Updates pressed in headless Chromium against a staged renderer: the row at the foot of the
// sidebar, what it opens, and Build history. The updater is a stand-in at first, and then desktop/updates.cjs itself.
// Nothing is downloaded or replaced. MARLOTTE_UPDATE names a built marlotte-update to run too, over a throwaway app.
//
//   MARLOTTE_DIALOGUE_STAGE=<staged src> node workspace/tools/update-press.cjs [picture folder]
//
// Stage as crew-press.cjs says. Prints one line per check and exits 1 if any fails.
const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), { execFile, execFileSync } = require('node:child_process'), { createHash } = require('node:crypto')
const { open, pw, EXE } = require('./mission-press.cjs')
const shots = process.argv[2]
if (shots) fs.mkdirSync(shots, { recursive: true })
const results = [], check = (name, ok, seen) => { results.push(!!ok); console.log((ok ? 'PASS ' : 'FAIL ') + name + (ok ? '' : ' | ' + JSON.stringify(seen))) }
const b = n => ({ tag: 'local-' + n, label: 'Build ' + n })
const changes = ['Name the step when a result waits in another Voyage', 'Keep a half-typed answer after a step is given out again', 'Open Settings from the keyboard', 'Show a Page’s links in the sidebar', 'Stop the sidebar covering a Page’s first line', 'Say who sent each message']
const offer = { ...b(1533), builtAt: '2026-12-24T08:10:00Z', changes }
const calm = { state: 'idle', build: b(1531), offer: null, problem: null, progress: null, held: null, finished: null, previous: b(1528), leaving: null, recovery: null, aside: null, kept: [], builds: [],
  history: [{ op: 'install', build: 'local-1531', label: 'Build 1531', time: '2026-12-23T18:02:00Z', outcome: 'ok', cause: null }, { op: 'failed', build: 'local-1530', label: 'Build 1530', time: '2026-12-23T12:00:00Z', outcome: 'failed', cause: 'it closed before its window opened' }] }
const ready = { offer, builds: [offer, { ...b(1532), builtAt: '2026-12-24T07:00:00Z', changes: ['Say who sent each message'] }] }
const counts = { pages: 2, voyages: 1, messages: 14, reports: 1, decisions: 1, rules: 2, more: true }
const none = { pages: 0, voyages: 0, messages: 0, reports: 0, decisions: 0, rules: 0, more: false }

// A build that didn't start opens this once by itself, with the sidebar open, folded or away.
async function unasked(browser, width, theme, folded) {
  const recovery = { kind: 'didNotStart', label: 'Build 1531', failed: 'Build 1533', unseen: true }
  const { page, context } = await open(browser, { width, height: 900, theme, updates: { ...calm, recovery: folded ? null : recovery } })
  const box = page.locator('[data-updates-pop]'), name = `${width}${folded ? ' folded' : ''} `, say = view => page.evaluate(v => window.__press.updates.say(v), view)
  if (folded) {
    await page.locator('[data-rail-toggle]').click(); await page.waitForTimeout(300)
    const field = page.locator('main textarea:visible').first()
    await field.click(); await page.keyboard.type('Plan the '); await say({ recovery }); await box.waitFor(); await page.keyboard.type('harbor')
    check(name + 'words typed as it opens all land in the box', await field.inputValue() === 'Plan the harbor', await field.inputValue())
  }
  await box.waitFor({ timeout: 3000 }).catch(() => {})
  const at = await box.isVisible() && await box.evaluate(el => { const r = el.getBoundingClientRect(); return r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight })
  check(name + 'a build that didn’t start is said without a press', at && /Your work is safe/.test(await box.innerText()), at)
  check(name + 'and that is written down as seen', await page.evaluate(() => JSON.stringify(window.__press.updates.acts.splice(0))) === '[["seen"]]')
  if (shots) await page.waitForTimeout(400), await page.screenshot({ path: path.join(shots, `unasked${folded ? '-folded' : ''}-${width}.png`) })
  await page.keyboard.press('Escape'); await page.waitForTimeout(40)
  await say({ recovery }); await say({ recovery: { ...recovery, unseen: false } }); await page.waitForTimeout(80)
  check(name + 'closed, it doesn’t come back', !await box.isVisible())
  await context.close()
}
// The updater itself (desktop/updates.cjs) behind the page. Its program is a script that answers with the lines
// marlotte-update has, or the built marlotte-update.
const RUST = path.join(__dirname, '../../crates/marlotte-delivery/src')
async function behind(browser, program, data) {
  const updater = args => new Promise((yes, no) => execFile(program, args, { encoding: 'utf8' }, (error, out) => {
    const line = JSON.parse(out.trim().split('\n').at(-1) || '{}')
    if (error) no(Object.assign(Error(line.error ?? error.message), { line })); else yes(line)
  }))
  let page
  const own = require('../../desktop/updates.cjs').updates({
    installed: { data: ['--data', data], program, launch: { launch: 'normal' }, updater, halt: async () => {}, resume: async () => {} },
    held: async () => ({ crew: [], words: false }), quit: async () => false, relaunch() {}, say() {}, phase: new (require('../../desktop/closing.cjs').Phase)(),
    changed: view => void page?.evaluate(v => window.updaterSaid?.(v), view).catch(() => {}),
  })
  const opened = await open(browser, { prepare: async context => {
    await context.exposeFunction('updaterAct', async (...a) => { try { return { view: await own.act(...a) } } catch (error) { return { error: error.message } } })
    await context.exposeFunction('updaterRead', () => own.read())
    await context.addInitScript(() => { window.development.updates = { read: () => window.updaterRead(), watch: f => { window.updaterSaid = f; return () => {} },
      act: async (...a) => { const out = await window.updaterAct(...a); if (out.error) throw Error(out.error); return out.view } } })
  } })
  page = opened.page
  const box = page.locator('[data-updates-pop]')
  return { ...opened, box, foot: page.locator('nav [data-updates]'), words: async () => (await box.innerText()).replace(/\s+/g, ' ').trim(), press: name => box.getByRole('button', { name, exact: true }).click() }
}
// What each kind of failure says. The kinds are the program's own list, so a new one there needs a sentence here.
const SAYS = {
  offline: /couldn’t look for a newer build\. Try again later\./, interrupted: /The download stopped\. Try again to carry on from there\./,
  noRoom: /isn’t enough room on this Mac\. Free up about .* and try again\./, damaged: /Build 1533 arrived damaged, so it wasn’t installed\. Try again\./,
  notMarlotte: /Build 1533 couldn’t be confirmed as Marlotte, so it wasn’t installed\./, noEarlier: /There’s no earlier build to go back to\./,
  writtenSince: /Something was written since you looked, so look again\./, underWay: /Another update is under way\./,
  engineBusy: /Your data is still in use, so nothing was changed\. Try again in a moment\./, engineStopped: /Engine didn’t start again\. Nothing was changed\. Restart Marlotte to go on\./,
  dataGone: /Your data isn’t where it should be, so nothing was changed\. Quit Marlotte and open it again\./, unknown: /That didn’t work\. You’re still on Build 1531\./,
}
// The window was closed on the question, which let go of it. The row says so until it was read, and what to press is that again.
async function letGo(browser, width) {
  const { page, context } = await open(browser, { width, height: 900, updates: calm })
  const box = page.locator('[data-updates-pop]'), foot = page.locator('nav [data-updates]'), say = view => page.evaluate(v => window.__press.updates.say(v), view), row = 'Cancelled, nothing changed'
  const words = async () => (await box.innerText()).replace(/\s+/g, ' ').trim(), acts = () => page.evaluate(() => JSON.stringify(window.__press.updates.acts.splice(0))), answer = view => page.evaluate(v => window.__press.updates.answer(v), view)
  const is = (name, ok, seen) => check(`${width} ${name}`, ok, seen), kept = [{ name: 'k2', at: '2026-12-23T19:00:00Z', back: true }]
  if (width < 600) { await page.locator('[data-rail-toggle]').click(); await page.waitForTimeout(300) }
  for (const [kind, view, says, press, act] of [
    ['notBroughtBack', { aside: 'k2', kept }, /You closed or hid the window, so the data set aside wasn’t brought back\. It’s still on this Mac\./, 'Bring back the data set aside', '[["countKept","k2"]]'],
    ['notGoneBack', { aside: null, kept: [] }, /You closed or hid the window, so Marlotte didn’t go back\. Nothing was changed\./, 'Go back to Build 1528', '[["count"]]'],
    ['notPutBack', { previous: null, returns: true }, /You closed or hid the window, so your data wasn’t put back\. Nothing was changed\./, 'Put it back', '[["count"]]']]) {
    const problem = { kind, details: null, ...(kind === 'notBroughtBack' ? { name: 'k2' } : {}) }
    await say({ ...view, problem }); await page.waitForTimeout(40)
    is(kind + ': the row says so, not as a failure', (await foot.innerText()).trim() === row && !await foot.getAttribute('data-tone') && !await box.isVisible(), await foot.innerText())
    await foot.click()
    is(kind + ': and why, with nothing in red', says.test(await words()) && !await box.locator('[data-failed]').count(), await words())
    is(kind + ': what to press is that again, once', await box.getByRole('button', { name: press, exact: true }).count() === 1 && !/Check again/.test(await words()), await words())
    if (shots) await page.waitForTimeout(400), await page.screenshot({ path: path.join(shots, `${kind}-${width}.png`) })
    await page.keyboard.press('Escape'); await page.waitForTimeout(40)
    is(kind + ': read, it is let go', await acts() === '[["cancel"]]')
    await answer({ problem: null }); await say({ problem }); await page.waitForTimeout(40)
    await foot.click(); await box.getByRole('button', { name: press, exact: true }).click()
    is(kind + ': pressed, it asks again', await acts() === act)
    await answer({ problem: null }); await page.keyboard.press('Escape'); await page.waitForTimeout(40)
  }
  await say({ ...ready, previous: calm.previous, returns: false, problem: { kind: 'notGoneBack', details: null } }); await foot.click(); await page.waitForTimeout(40)
  const at = await box.evaluate(el => ['h2', 'ul', '[role=alert]', '[data-does=primary]'].map(q => Math.round(el.querySelector(q).getBoundingClientRect().top)))
  is('with a build ready, it stands below what is new', at.every((y, i) => !i || y > at[i - 1]), at)
  if (shots) await page.waitForTimeout(400), await page.screenshot({ path: path.join(shots, `letgo-ready-${width}.png`) })
  await page.keyboard.press('Escape'); await page.waitForTimeout(40); await acts(); await answer({ problem: { kind: 'writtenSince', details: null } })
  is('what the updater said itself is not called cancelled', (await foot.innerText()).trim() === 'Update problem', await foot.innerText())
  if (width > 600) {
    await say({ problem: { kind: 'notGoneBack', details: null } })
    const edge = page.locator('[data-rail-edge]'), at = await edge.boundingBox()
    await page.mouse.move(at.x + at.width / 2, 400); await page.mouse.down(); await page.mouse.move(20, 400, { steps: 4 }); await page.waitForTimeout(100)
    const [over, cut, wide] = await foot.evaluate(el => { const s = el.querySelector('span'); return [Math.max(s.scrollWidth - s.clientWidth, s.scrollHeight - s.clientHeight, s.getBoundingClientRect().bottom - el.getBoundingClientRect().bottom), getComputedStyle(s).textOverflow, Math.round(el.closest('nav').getBoundingClientRect().width)] })
    is('the row’s words fit the sidebar at its narrowest', over <= 0 && cut !== 'ellipsis' && Math.abs(wide - Number(await edge.getAttribute('aria-valuemin'))) <= 1, [over, cut, wide])
    if (shots) await page.screenshot({ path: path.join(shots, 'letgo-narrow.png') })
    await say({ aside: 'k2', kept, problem: { kind: 'notBroughtBack', details: null, name: 'k2' } }); await foot.focus(); await page.keyboard.press('Enter'); await page.waitForTimeout(400)
    is('nor is the longest sentence cut there', await box.evaluate(el => el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight && el.getBoundingClientRect().top >= 0) && Math.round((await page.locator('nav').first().boundingBox()).width) === wide)
    if (shots) await page.screenshot({ path: path.join(shots, 'letgo-narrow-open.png') })
    await page.mouse.up()
  }
  await context.close()
}
const RAW = 'raw words of the program at /somewhere: 0x01ab'
async function failures(browser) {
  const kinds = [...fs.readFileSync(path.join(RUST, 'error.rs'), 'utf8').matchAll(/=> "(\w+)",/g)].map(m => m[1])
  check('updater: every kind its program can send has a sentence', JSON.stringify([...new Set(kinds)].sort()) === JSON.stringify(Object.keys(SAYS).sort()), kinds)
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'updater-'))), answers = path.join(dir, 'answers.json'), program = path.join(dir, 'marlotte-update')
  fs.writeFileSync(program, `#!${process.execPath}\nconst line = JSON.parse(require('fs').readFileSync(${JSON.stringify(answers)}))[process.argv[2]] ?? {}\nconsole.log(JSON.stringify(line)); process.exitCode = line.error ? 1 : 0\n`, { mode: 0o755 })
  const offer = { tag: 'local-1533-abcdef0', label: 'Build 1533', commit: 'abcdef0', builtAt: '2026-12-24T08:10:00Z', size: 9, changes: [] }
  const status = { build: 'local-1531-1234567', label: 'Build 1531', offer, builds: [offer], problem: null, previous: { tag: 'local-1528-7654321', label: 'Build 1528' }, dataGoesBack: true, recovery: null, kept: [], history: [] }
  const pages = n => ({ written: { ...none, pages: n }, state: 's' + n, copied: null }), put = more => fs.writeFileSync(answers, JSON.stringify({ status, count: pages(1), ...more }))
  let at
  try {
    put({})
    at = await behind(browser, program, dir)
    await at.foot.click()
    for (const kind of kinds) {
      const line = { error: RAW, kind, ...(kind === 'noRoom' ? { needed: 9e8, free: 1e8 } : {}) }, since = kind === 'writtenSince'
      put(since ? { back: { ...line, ...pages(2) } } : { apply: line })
      if (since) { await at.press('Go back to Build 1528'); await at.press('Go back and restart') } else await at.press('Update and restart')
      await at.box.getByText(SAYS[kind]).waitFor({ timeout: 3000 }).catch(() => {})
      const seen = await at.words()
      check(`updater: ${kind} reaches the popover as its own sentence`, SAYS[kind].test(seen) && !seen.includes(RAW) && (!since || /2 Pages/.test(seen)), seen)
      if (since) await at.press('Stay on Build 1531')
      else { await at.box.locator('summary').click(); check(`updater: ${kind} keeps the program’s words under Details`, (await at.words()).includes(RAW)) }
    }
  } catch (error) { check('updater: could not go on', false, error.message.split('\n')[0]) } finally { await at?.context.close(); fs.rmSync(dir, { recursive: true, force: true }) }
}
// The built program over a throwaway app and data: a build that didn't start, then offers it finds something wrong with.
async function built(browser, program) {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'updater-'))), app = path.join(dir, 'Marlotte.app'), data = path.join(dir, 'data'), own = path.join(app, 'Contents/MacOS/marlotte-update')
  const put = (file, value) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, Buffer.isBuffer(value) ? value : JSON.stringify(value)) }, read = file => JSON.parse(fs.readFileSync(file, 'utf8'))
  const paths = fs.readFileSync(path.join(RUST, 'paths.rs'), 'utf8'), pin = pattern => pattern.exec(paths)[1]
  const tag = 'local-1533-abcdef0', commit = 'abcdef0'.padEnd(40, '0'), info = path.join(app, 'Contents/Resources/build.json'), recovered = path.join(data, 'Updates/recovered.json')
  const name = `Marlotte-${tag}.zip`, offered = (more, zip = Buffer.from('zip')) => {
    put(path.join(data, 'Updates/offers', tag, name), zip)
    put(path.join(data, 'Updates/offers', tag, 'manifest.json'), { schema: 1, build: tag, channels: ['local'], commit, built_at: '2026-12-24T08:10:00Z', zip: name, sha256: createHash('sha256').update(zip).digest('hex'), size: zip.length,
      bundle_id: pin(/DESKTOP_ID: &str = "([^"]+)"/), signer_sha1: pin(/None => "([0-9a-f]{40})"/), checked: { commit, commands: ['scripts/check-guidance'], at: '2026-12-24T08:00:00Z' }, ...more })
  }
  let at
  try {
    put(info, { build: 'local-1531-1234567' })
    put(own, fs.readFileSync(program)); fs.chmodSync(own, 0o755)
    put(recovered, { failed: 'local-1532-abcdef0', channel: 'local', restored: 'local-1531-1234567', time: '2026-12-24T08:00:00Z' })
    at = await behind(browser, own, data)
    await at.box.waitFor({ timeout: 5000 }).catch(() => {})
    check('built updater: a build that didn’t start opens the popover by itself, named', /^Build 1532 didn’t start Your work is safe\. You’re on Build 1531 again\. Build 1532 won’t be offered again\./.test(await at.words()), await at.words())
    for (let n = 0; n < 50 && !read(recovered).seen; n++) await at.page.waitForTimeout(100)
    check('built updater: and writes down that it did', read(recovered).seen === true)
    await at.context.close()
    at = await behind(browser, own, data)
    await at.page.waitForTimeout(1000)
    check('built updater: when the app opens again it stays closed, and the row still says it', !await at.box.isVisible() && /Back on Build 1531/.test(await at.foot.innerText()), await at.foot.innerText())
    offered()
    await at.foot.click(); await at.press('OK')
    const made = path.join(dir, 'made/Marlotte.app'), zip = path.join(dir, 'made.zip')
    put(path.join(made, 'Contents/Resources/build.json'), { build: tag, commit }); execFileSync('/usr/bin/ditto', ['-c', '-k', '--keepParent', made, zip])
    await at.box.waitFor({ state: 'hidden' }); await at.foot.click()
    for (const [kind, ...offer] of [['damaged', { sha256: '0'.repeat(64) }], ['noRoom', { size: 1e15 }], ['notMarlotte', {}, fs.readFileSync(zip)]]) {
      offered(...offer)
      await at.press('Update and restart')
      await at.box.getByText(SAYS[kind]).waitFor({ timeout: 15000 }).catch(() => {})
      check(`built updater: ${kind}, found by the program itself, says its own sentence`, SAYS[kind].test(await at.words()), await at.words())
    }
    check('built updater: the app was not replaced', read(info).build === 'local-1531-1234567')
  } catch (error) { check('built updater: could not go on', false, error.message.split('\n').slice(0, 3).join(' ') + (at && await at.words())) } finally { await at?.context.close(); fs.rmSync(dir, { recursive: true, force: true }) }
}
// A command the owner played that still runs: named, with the way to it.
const runs = [{ role: 'first-mate', id: 'r1', command: 'npm run dev -- --host 127.0.0.1 --port 4173' }]
async function restartWaits({ say, is, words, box, fits, shoot }) {
  await say({ held: { crew: [], runs, words: false } })
  is('a command that is waited for is named, with the way to it', await words(box) === `Waiting to restart A command you ran is still going. Marlotte restarts when it finishes. ${runs[0].command} Show Don’t restart`, await words(box))
  is('it fits', await fits())
  is('that way is open while the update goes on', await box.getByRole('button', { name: /^Show / }).isEnabled())
  await shoot('waiting-command')
  await say({ held: { crew: ['architecture'], runs: [...runs, { role: 'first-mate', id: 'r2', command: 'python3 -m http.server 8080 --directory "/Users/example/Projects/harbor/public" --bind 127.0.0.1 && open http://127.0.0.1:8080' }], words: true } })
  is('so are two of them beside the crew and unsaved words', /still working\. 2 commands you ran are still going\. Some of your changes aren’t saved yet\. Marlotte restarts when all of that is done\./.test(await words(box)) && await box.getByRole('button', { name: /^Show / }).count() === 2, await words(box))
  is('it fits', await fits())
  await shoot('waiting-commands')
  await say({ held: { crew: [], merging: true, words: false } })
  is('so is accepted work that goes into the project', await words(box) === 'Waiting to restart Accepted work is going into your project. Marlotte restarts when it finishes. Don’t restart', await words(box))
  await shoot('waiting-merge')
  await say({ held: { crew: ['architecture'], words: true } })
  is('so are words that aren’t saved', /Architecture is still working.*Some of your changes aren’t saved yet\./.test(await words(box)), await words(box))
}
async function countWaits({ width, say, is, words, box, button, shoot }) {
  await say({ held: { crew: [], runs, words: false } })
  is('and so is a command', /^Waiting for your command A command you ran is still going\. When it finishes, you’ll see what would be set aside\./.test(await words(box)), await words(box))
  await shoot('goback-command')
  if (width < 768) is('its buttons are big enough for a finger', await box.getByRole('button').evaluateAll(all => all.every(b => b.offsetHeight >= 44)), await box.getByRole('button').evaluateAll(all => all.map(b => [b.innerText, b.offsetHeight])))
  await say({ held: { crew: [], merging: true, words: false } })
  is('and so is accepted work', await words(box) === 'Waiting for accepted work Accepted work is going into your project. When it finishes, you’ll see what would be set aside. Don’t go back', await words(box))
  await shoot('goback-merge')
  await say({ bringing: true })
  is('for data set aside it says so', await button('Don’t bring it back').isVisible())
  await say({ bringing: false, held: { crew: ['architecture'], words: false } })
}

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
    is('a busy crew is named and waited for', /^Waiting to restart First mate and Architecture are still working\. Marlotte restarts when they finish\. Don’t restart$/.test(await words(box)), await words(box))
    await shoot('waiting')
    await restartWaits({ say, is, words, box, fits, shoot })
    await escape()
    is('closed, the row still says it waits', await words(foot) === 'Waiting to restart')
    is('and closing it cancels nothing', await acts() === '[]')
    await foot.click()
    await button('Don’t restart').click()
    is('it can be called off while the update is under way', await acts() === '[["cancel"]]')
    await say({ state: 'closing', held: null })
    is('the last thing it says offers nothing to press', !await box.getByRole('button').count(), await words(box))

    await refuse('Error invoking remote method \'updates-act\': Error: sha256 mismatch: the manifest says 9f2c, the zip is 01ab', { state: 'idle', held: null, problem: { kind: 'damaged', details: 'sha256 mismatch: the manifest says 9f2c, the zip is 01ab' } })
    await answer()
    is('a failure is said once, in plain words', (await words(box)).split('Build 1533 arrived damaged, so it wasn’t installed. Try again.').length === 2 && !/sha256|manifest|remote method/.test(await words(box)), await words(box))
    await box.locator('summary').click()
    is('the updater’s own text is under Details', /Details sha256 mismatch/.test(await words(box)), await words(box))
    is('it fits', await fits())
    is('beside the build that can still be had', await button('Update and restart').isEnabled())
    await shoot('failed')
    await escape()
    await say({ offer: null, builds: [], problem: { kind: 'offline', details: 'check failed: error sending request for url (https://example.invalid)' } })
    is('a check that failed is a problem in the row, not “newest”', await words(foot) === 'Update problem' && await foot.getAttribute('data-tone') === 'trouble')
    await foot.click()
    is('and says why', /couldn’t look for a newer build\. Try again later\. Details Check again/.test(await words(box)) && !/newest/.test(await words(box)), await words(box))
    await escape()

    await say({ problem: null })
    await foot.click()
    await button('Go back to Build 1528').click()
    is('going back counts first', await acts() === '[["count"]]')
    await say({ state: 'waiting', waitingFor: 'count', held: { crew: ['architecture'], words: false } })
    is('a crew at work is named and waited for, with nothing said of a restart', await words(box) === 'Waiting for your crew Architecture is still working. When they finish, you’ll see what would be set aside. Don’t go back' && await words(foot) === 'Waiting for your crew', [await words(box), await words(foot)])
    await shoot('goback-crew')
    await countWaits({ width, say, is, words, box, button, shoot })
    await answer(); await escape()
    is('closed, it goes on waiting, and the row says so', await acts() === '[]' && await words(foot) === 'Waiting for your crew')
    await say({ state: 'idle', waitingFor: null, held: null, leaving: { written: counts, state: 'z0', copied: null, kept: null } })
    is('and it opens when there is a question, as the Engine is stopped until he answers', await button('Go back and restart').isVisible())
    await escape()
    is('put away without an answer, it is cancelled', await acts() === '[["cancel"]]')
    await say({}); await page.waitForTimeout(40)
    is('and doesn’t open again meanwhile', !await box.isVisible())
    await answer({ leaving: null }); await foot.click()
    await button('Go back to Build 1528').click(); await acts()
    await say({ state: 'waiting', waitingFor: 'count', held: { crew: ['architecture'], words: false } })
    await button('Don’t go back').click()
    is('only its button ends the wait', await acts() === '[["cancel"]]')
    await answer({ state: 'idle', waitingFor: null, held: null })
    await button('Go back to Build 1528').click(); await acts()
    await say({ state: 'counting' })
    await answer({ state: 'idle', leaving: { written: counts, state: 's1', copied: null, kept: null } })
    const left = await words(box)
    is('it says what the older build can’t hold, that not all of it can be counted, and that the rest stays', /^Go back to Build 1528\? None of your work is deleted\. Build 1528 can’t open these, so they’re set aside on this Mac: 2 Pages 1 Voyage 14 messages 1 note or report 1 decision 2 rules Other changes that Marlotte can’t count Everything else stays\. Build 1531 won’t be offered again\. What’s set aside stays on this Mac until a newer build can open it\./.test(left), left)
    is('it fits', await fits())
    await shoot('goback')
    await button('Go back and restart').click()
    is('the yes is to exactly what was counted', await acts() === '[["back","s1"]]')
    await refuse('Something was written since', { problem: { kind: 'writtenSince' }, leaving: { written: { ...counts, pages: 3 }, state: 's2', copied: '2026-12-23T18:02:00Z', kept: null } })
    is('anything written since asks again with the new counts', /Something was written since you looked.*3 Pages/.test(await words(box)), await words(box))
    is('and where the whole copy goes in, it says from when', /Your data goes back to how it was .+\. What changed since is set aside on this Mac: 3 Pages/.test(await words(box)) && !/Everything else stays/.test(await words(box)), await words(box))
    await shoot('goback-copy')
    is('nothing is said of removed messages', !/messages you removed/.test(await words(box)))
    await escape()
    is('closed without a yes, it is cancelled, so the Engine starts again', await acts() === '[["cancel"]]')
    await answer({ leaving: null, problem: null })
    await say({ leaving: { written: none, state: null, copied: null, kept: null } }); await button('Stay on Build 1531').waitFor()
    is('with nothing to leave it says that', /Everything you wrote stays\. Build 1531 won’t be offered again\. Stay/.test(await words(box)), await words(box))
    await button('Stay on Build 1531').click(); await acts(); await answer({ leaving: null }); await escape()
    await say({ leaving: { written: none, state: null, copied: null, kept: null, resends: true } }); await button('Stay on Build 1531').waitFor()
    is('removed messages the older build may send are said, though nothing is left', /Everything you wrote stays\. Build 1528 may send messages you removed, and may send some again that First mate already had, together with your next one\. Build 1531 won’t be offered again\./.test(await words(box)), await words(box))
    await button('Stay on Build 1531').click(); await acts(); await answer({ leaving: null }); await escape()

    const kept = [{ name: 'k1', at: '2026-12-22T09:30:00Z', back: false }, { name: 'k2', at: '2026-12-23T19:00:00Z', back: true }]
    await say({ recovery: { kind: 'didNotStart', label: 'Build 1531', failed: 'Build 1533' }, aside: 'k2', kept })
    is('a build that didn’t start is said in the row, unasked', await words(foot) === 'Back on Build 1531')
    await foot.click()
    is('with what runs now, where the data is and one thing to press', /^Build 1533 didn’t start Nothing is lost\. You’re seeing an older copy of your work\. The newer one is on this Mac\. Not now Bring it back Build history and data set aside$/.test(await words(box)), await words(box))
    await shoot('recovered')
    await button('Not now').click()
    is('it can be put away', await acts() === '[["dismiss"]]' && !await box.isVisible())
    await answer({ recovery: null })
    is('and the data stays named in the row', await words(foot) === 'Data set aside', await words(foot))
    await say(ready)
    is('also with a newer build ready, which is still offered inside', await words(foot) === 'Data set aside', await words(foot))
    await foot.click()
    is('beside the way to bring it back', await button('Update and restart').isVisible() && await button('Bring back the data set aside').isVisible())
    await escape(); await say({ offer: null, builds: [] })
    await foot.click()
    await shoot('aside')
    await button('Bring back the data set aside').click()
    is('it counts that data first', await acts() === '[["countKept","k2"]]')
    await answer({ leaving: { written: { ...none, pages: 1 }, state: 's3', copied: null, kept: 'k2' } })
    is('and says what would take its place', /^Bring back the data set aside .*\? This takes its place, and is set aside instead: 1 Page Keep what’s here Bring it back and restart$/.test(await words(box)), await words(box))
    await button('Bring it back and restart').click()
    const yes = await acts()
    is('that yes names the data and the count', yes === '[["bringBack",{"name":"k2","state":"s3"}]]', yes)
    await answer({ leaving: null })
    await say({ recovery: { kind: 'didNotStart', label: 'Build 1531', failed: 'Build 1533' }, previous: null, returns: true, aside: null, kept })
    is('where only the data still has to go back, that is the one thing to press', /^Build 1533 didn’t start Your data is safe on this Mac, but Build 1531 can’t open it yet\. Build 1533 won’t be offered again\. Put it back Build history/.test(await words(box)), await words(box))
    await button('Put it back').click(); await acts()
    await answer({ leaving: { written: { ...none, pages: 1 }, state: 's4', copied: '2026-12-23T18:02:00Z', kept: null } })
    is('and it is asked without naming a build to go to', /^Put your data back\?.*set aside on this Mac: 1 Page.*Not now Put it back and restart$/.test(await words(box)), await words(box))
    await button('Put it back and restart').click()
    is('that yes is to the count too', await acts() === '[["back","s4"]]')
    await answer({ leaving: null, returns: false, previous: calm.previous })
    is('an ordinary failure says his work is safe first', /^Build 1533 didn’t start Your work is safe\. You’re on Build 1531 again\. Build 1533 won’t be offered again\. OK/.test(await words(box)), await words(box))
    await shoot('failed-start')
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
    is('it has what is ready, what is here, data set aside and what happened', ['Ready', 'Say who sent each message', 'Running now', 'The build before it', 'Needs a newer build than this one', 'Updated to Build 1531', 'Details'].every(x => all.includes(x)), all)
    const can = JSON.stringify(await builds.getByRole('button').allInnerTexts())
    is('only what can be done has a button', can === '["Update and restart","Go back","Bring it back"]', can)
    is('nothing runs off its side', await page.evaluate(() => { const m = document.querySelector('main'); return m.scrollWidth <= m.clientWidth }))
    await shoot('history')
    await builds.getByRole('button', { name: 'Go back' }).click()
    is('its buttons ask in the popover', await box.isVisible() && await acts() === '[["count"]]')
    await answer({ leaving: { written: none, state: null, copied: null, kept: null } })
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
  try { await run(browser, 1440, 900, 'midnight'); await run(browser, 390, 844, 'fieldnotes'); await unasked(browser, 1440, 'fieldnotes'); await unasked(browser, 1440, 'midnight', true); await unasked(browser, 390, 'fieldnotes')
    await letGo(browser, 1440); await letGo(browser, 390)
    await failures(browser)
    if (process.env.MARLOTTE_UPDATE) await built(browser, process.env.MARLOTTE_UPDATE); else console.log('Not run: the built updater, as MARLOTTE_UPDATE names none') } finally { await browser.close() }
  require('./ending.cjs').ended(results.length, results.filter(ok => !ok).length)
})()
