'use strict'
// Run by WALK=notices scripts/check-conversation: ELECTRON FLEETD BASE ENROLLMENT [SHOTS].
// What needs the owner, in the real desktop in a hidden window on a disposable Engine: one number everywhere, the list,
// the way to each thing, a window closed to the Dock, quitting, a restart and an Engine that stops answering.
const test = require('node:test'), assert = require('node:assert/strict')
const fs = require('node:fs'), path = require('node:path')
const { spawn, execFileSync } = require('node:child_process')
if (!process.argv[2]) return test('notices', { skip: 'not run: needs the desktop and Engine that WALK=notices scripts/check-conversation builds' })
const [electron, fleetd, base, , shots] = process.argv.slice(2)
// A file it leaves that the keeper doesn't know is in no copy, and the next install stops at it.
require('./fixtures/known.cjs').leftIn(base)
const home = path.join(base, 'fixture'), env = { HOME: base, PATH: '/usr/bin:/bin', MARLOTTE_FLEET_HOME: home }
const wait = ms => new Promise(go => setTimeout(go, ms))
const gone = child => child.exitCode !== null || child.signalCode !== null ? undefined : new Promise(go => child.once('exit', go))
let engine, app
// Up once it answers, however busy the Mac is.
const start = async () => {
  engine = spawn(fleetd, { env, stdio: 'ignore' })
  for (let i = 0; ; i++) {
    await wait(250)
    if (await answers().catch(() => false)) return
    assert.ok(i < 120, 'the Engine never answered')
  }
}
async function answers() {
  const data = JSON.stringify({ op: 'catalogue.list', v: 1, input: {}, idempotency_key: require('node:crypto').randomUUID() })
  const reply = await new Promise((resolve, reject) => require('node:http').request({ socketPath: path.join(home, 'fleet.sock'), path: '/v1/call', method: 'POST',
    headers: { 'content-type': 'application/json', 'content-length': Buffer.byteLength(data), 'marlotte-owner': fs.readFileSync(path.join(home, 'private/owner.token'), 'utf8').trim() } }, async res => {
    const parts = []; for await (const part of res) parts.push(part); resolve(JSON.parse(Buffer.concat(parts)))
  }).on('error', reject).end(data))
  return reply.ok
}
async function open() {
  const child = app = spawn(electron, [path.join(base, 'own', 'src')], { env: { HOME: base, PATH: '/usr/bin:/bin' }, stdio: ['pipe', 'pipe', 'pipe'] })
  const asked = new Map()
  let ready, last = 0, said = ''
  child.setMaxListeners(0)
  child.stderr.on('data', part => { said = (said + part).slice(-3000) })
  const loaded = new Promise((resolve, reject) => { ready = resolve; child.once('exit', code => reject(Error('the app closed, ' + code + ' ' + said))) })
  loaded.catch(() => {})
  require('node:readline').createInterface({ input: child.stdout }).on('line', line => {
    if (line[0] !== '@') return
    const { id, ready: up, result, error } = JSON.parse(line.slice(1))
    if (up) return ready()
    error ? asked.get(id).reject(Error(error)) : asked.get(id).resolve(result)
  })
  await loaded
  const run = (step, value) => new Promise((resolve, reject) => {
    asked.set(++last, { resolve, reject: error => reject(Error(`${error.message} | ${step} ${JSON.stringify(value)}`)) })
    child.stdin.write(JSON.stringify({ id: last, step, value }) + '\n')
  })
  const evaluate = text => run('evaluate', text)
  const shot = async name => { if (shots) await run('shot', path.join(shots, name + '.png')) }
  const until = async (text, what = text) => {
    for (let i = 0; i < 400; i++) { if (await evaluate(`Promise.resolve(${text}).then(Boolean)`)) return; await wait(50) }
    await shot('failed')
    throw Error('waited for ' + what + ' | ' + await evaluate('document.querySelector("main-host").innerText.slice(0, 2500)'))
  }
  const there = selector => `[...document.querySelectorAll(${JSON.stringify(selector)})].find(e => e.getClientRects().length && !e.disabled)`
  const me = { run, evaluate, until, shot,
    // A press in the first moment a button is there is ignored on purpose (workspace/browser/settles.ts).
    async click(selector) { await until(there(selector), selector); await wait(700); await run('click', selector) },
    text: selector => evaluate(`${there(selector)}?.innerText.replace(/\\s+/g, ' ').trim()`),
    async quit() { child.stdin.write(JSON.stringify({ id: -1, step: 'quit' }) + '\n'); asked.set(-1, { resolve() {}, reject() {} }); await gone(child) },
    async keys() { await run('key', ['N', 'meta', 'shift']) } }
  await until(`document.querySelector('[data-place=home]')`, 'the app to be drawn')
  return me
}

async function narrow(me, panel) {
  // At a phone's width every button in the header stays on it, with the one for replies to notes there too.
  await me.run('size', [390, 800])
  await me.evaluate(`{ const b = document.querySelector('header [data-note-replies]'); b.hidden = false; const word = document.createElement('span'); word.textContent = ' replies'; b.innerHTML = document.querySelector('header [data-note-start]').innerHTML; b.append('2', word); b.ariaLabel = '2 replies' }`)
  const fits = async (where, own = ['noteStart', 'deckStart']) => {
    await wait(200); await me.shot('7-header-' + where); await wait(300); await me.shot('7-header-' + where)
    const all = await me.evaluate(`[...document.querySelectorAll('header > button')].filter(b => b.getClientRects().length).map(b => { const r = b.getBoundingClientRect(), at = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)
      return { name: b.className || Object.keys(b.dataset)[0], on: !!at && b.contains(at) && r.left >= 0 && r.right <= innerWidth, left: Math.round(r.left), right: Math.round(r.right) } })`)
    assert.deepEqual(all.map(b => b.name), ['railToggle', 'ship', 'noteReplies', ...own, 'notices', 'do'], where); assert.deepEqual(all.filter(b => !b.on), [], where + ' ' + JSON.stringify(all))
  }
  await fits('conversation')
  await me.evaluate(`document.querySelector('[data-notices]').click()`); await me.click(`${panel} [data-notice][data-slug=tide-tables]`)
  await me.until(`document.querySelector('#quiz-title')?.getClientRects().length`, 'the quiz, narrow')
  // The two sides of it stand there now, in the place of Leave notes and Below Deck (theme.css).
  await fits('voyage', [])
  assert.deepEqual(await me.evaluate(`[...document.querySelectorAll('header [data-beside-switch] button')].filter(b => b.getClientRects().length).map(b => { const r = b.getBoundingClientRect()
    return [b.dataset.side, r.left >= 0 && r.right <= innerWidth && b.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))] })`), [['page', true], ['talk', true]], 'the sides of a Voyage')
  // Its overview has the list too, whole at this width.
  await me.evaluate(`document.querySelector('[data-voyage-views] [data-view=overview]').click()`)
  await me.until(`document.querySelector('[data-need=quiz] #open-quiz')?.getClientRects().length`, 'the overview, narrow')
  assert.equal(await me.evaluate(`document.scrollingElement.scrollWidth <= innerWidth`), true)
  await me.shot('7-overview-narrow'); await wait(300); await me.shot('7-overview-narrow')
  await me.keys(); await wait(300); await me.shot('7-list-narrow'); await me.keys()
  await me.evaluate(`document.querySelector('[data-crew-rail=first-mate]').click()`)
  await me.evaluate(`document.querySelector('header [data-note-replies]').hidden = true`)

  // A narrow window.
  await me.run('size', [700, 800]); await me.keys(); await wait(200); await me.shot('7-narrow'); await me.keys(); await me.run('size', [1440, 900])
}

// With the Engine away the words are longest. In a narrow window a long name still has the row to itself.
const LONG = 'Remind every parent when a class is moved to another day'
async function awayNarrow(me) {
  await me.run('size', [390, 800])
  await me.evaluate(`[...document.querySelectorAll('nav [role=treeitem]')].findLast(b => b.textContent.includes('${LONG}')).click()`)
  await me.until(`document.querySelector('#voyage-waiting')?.innerText.trim() === 'Needed you when last checked'`, 'the button to stop counting')
  await wait(300)
  const [name, button, room, over] = await me.evaluate(`(() => { const box = q => { const r = document.querySelector(q).getBoundingClientRect(); return { top: r.top, bottom: r.bottom, wide: r.width } }
    return [box('#journal-title'), box('#voyage-waiting'), box('[data-voyage-head]').wide, document.scrollingElement.scrollWidth > innerWidth] })()`)
  assert.ok(button.top >= name.bottom && name.wide > room * .9 && !over, JSON.stringify([name, button, room, over]))
  await me.shot('10-off-narrow'); await wait(300); await me.shot('10-off-narrow')
  await me.run('size', [1440, 900])
}

test('notices', { timeout: 300_000 }, async t => {
  t.after(async () => { for (const p of [app, engine]) if (p && gone(p)) { p.kill('SIGKILL'); await gone(p) } })
  await start()
  const { cli } = JSON.parse(fs.readFileSync(path.join(base, 'own/src/package.json'))).buildPlan.journal
  let n = 0
  const record = (caller, voyage, kind, body) => execFileSync(cli, ['--json', '--caller', caller, 'call', 'voyage.record', '--op-version', '2', '--idempotency-key', 'n' + ++n, '--input', JSON.stringify({ voyage, kind, body, level: 'recorded' })], { env })
  const ask = (who, voyage, question) => record('agent:' + who, voyage, 'decision', { question, options: ['Yes', 'No'], status: 'requested', waiting_on: 'owner' })
  const mark = '[data-notices]', panel = '[data-notices-panel]', box = '[data-own=first-mate] textarea'
  const number = v => `document.querySelector('${mark}').innerText.trim() === '${v}'`

  // Nothing has been asked, so nothing is counted, and the list says so.
  let me = await open()
  await me.run('size', [1440, 900])
  await me.until(`document.querySelector('${mark}')?.getAttribute('aria-label') === 'Notifications. Nothing needs you'`, 'nothing to need the owner')
  await me.keys()
  await me.until(`document.querySelector('${panel}').innerText.includes('Nothing needs you.')`, 'the empty list')
  // Return does nothing here: the keys aren't on what asks the Mac.
  assert.equal(await me.evaluate(`document.activeElement === document.querySelector('${panel}')`), true)
  await me.shot('1-nothing')
  await me.keys()

  // First mate asks to change a file, and holds its turn for the answer.
  await me.evaluate(`document.querySelector('[data-crew-rail=first-mate], [data-link=conversations]').click()`)
  await me.run('folder', path.join(base, 'work'))
  await me.run('answer', 1)
  await me.until(`document.querySelector('[data-own-open=first-mate], [data-own-folder] [data-own-act=project]')`)
  if (await me.evaluate(`!document.querySelector('[data-own-folder] [data-own-act=project]')`)) await me.click('[data-own-open=first-mate]')
  await me.click('[data-own-folder] [data-own-act=project]')
  await me.until(`!document.querySelector('[data-own-folder] button')`, 'the folder')
  await me.evaluate(`document.querySelector('${box}').focus()`)
  await me.run('type', 'change notes'); await me.run('key', ['Return'])
  await me.until(`document.querySelector('[data-own-ask] [data-own-act=allow]')`, 'the request')
  assert.equal(await me.evaluate(`document.querySelector('[data-own=first-mate]').innerText.includes('can’t go on until')`), false)
  await me.until(number(1), 'it to count')
  // The message box has it under the list's own id, which is how it is known to have been seen (notices.ts).
  assert.equal(await me.evaluate(`window.offlineVoyage.attention.read().then(a => document.querySelector('[data-own-ask]').dataset.request.startsWith(a.needs[0].id + ' '))`), true)
  // A Ship with no Voyage has it on Home too, above the way to start one.
  await me.evaluate(`document.querySelector('nav [data-place=home]').click()`)
  await me.until(`document.querySelector('[data-home-needs] [data-count]')?.innerText === '1'`, 'Home’s number with no Voyage')
  assert.equal(await me.evaluate(`!!(document.querySelector('[data-home-needs]').compareDocumentPosition(document.querySelector('[data-empty-place]')) & 4)`), true)
  await me.shot('2-no-voyage')
  await me.evaluate(`document.querySelector('[data-crew-rail=first-mate]').click()`)

  for (const [slug, title] of [['harbor-map', 'Harbor map'], ['tide-tables', 'Tide tables']]) record('person:owner', slug, 'voyage', { title, goal: 'A chart for a small harbor.', status: 'open' })
  // What First mate asks is a quiz. What anyone else asks is a decision.
  ask('engineer', 'harbor-map', 'Should depths be in feet?'); ask('first-mate', 'tide-tables', 'Which port should the tables start from?')
  await me.until(number(3), 'all three')
  await me.shot('2-conversation')

  // Home, the sidebar and the mark have one number, and whoever has stopped comes first.
  await me.evaluate(`document.querySelector('nav [data-place=home]').click()`)
  await me.until(`document.querySelector('[data-home-needs] [data-count]')?.innerText === '3'`, 'Home’s number')
  assert.match(await me.text('[data-home-needs] li'), /asks to change notes\.txt First mate can’t go on/)
  await me.shot('3-home')
  await me.keys()
  await me.until(`document.querySelectorAll('${panel} [data-notice]').length === 3`, 'the list')
  assert.match(await me.text(panel + ' li'), /^First mate asks to change notes\.txt First mate can’t go on/)
  // The spoken count is for a screen reader and takes no room on the page.
  assert.deepEqual(await me.evaluate(`(() => { const r = document.querySelector('[data-notices-said]').getBoundingClientRect(); return [r.width <= 1, r.height <= 1] })()`), [true, true])
  await me.shot('4-list')
  // Escape gives the cursor back. A row opens the very thing, in another Voyage too.
  await me.run('key', ['Escape'])
  await me.until(`document.querySelector('${panel}').hidden`)
  await me.click(mark)
  await me.click(`${panel} [data-notice][data-slug=tide-tables]`)
  await me.until(`document.querySelector('#quiz-title')?.getClientRects().length && document.querySelector('main').innerText.includes('Which port should the tables start from?')`, 'the quiz')
  await me.click(mark)
  await me.click(`${panel} [data-notice][data-slug=harbor-map]`)
  await me.until(`document.querySelector('[data-sitting-card] h2')?.innerText === 'Should depths be in feet?'`, 'the question')
  await me.shot('5-question')
  // The Voyage counts its quiz with the rest, first, and its Plan only says that it waits.
  await me.click(mark); await me.click(`${panel} [data-notice][data-slug=tide-tables]`)
  await me.until(`document.querySelector('#quiz-title')?.getClientRects().length`, 'the quiz again')
  await me.evaluate(`document.querySelector('[data-voyage-views] [data-view=overview]').click()`)
  await me.until(`document.querySelector('[data-need=quiz] #open-quiz')?.getClientRects().length`, 'the quiz’s row')
  assert.match(await me.text('[data-waiting]'), /^Needs you 1/)
  assert.equal(await me.evaluate(`document.querySelector('#voyage-waiting').innerText.trim()`), '1 needs you')
  assert.match(await me.text('[data-now]'), /First mate has questions for you before it plans\./)
  await me.shot('5-voyage'); await wait(300); await me.shot('5-voyage')
  await me.click('#open-quiz')
  await me.until(`document.querySelector('#quiz-title')?.getClientRects().length`, 'the quiz, from its row')
  await me.click(mark); await me.click(`${panel} [data-notice][data-slug=harbor-map]`)
  await me.until(`document.querySelector('[data-sitting-card] h2')?.innerText === 'Should depths be in feet?'`, 'the question again')
  // Answered here, it goes from every place at once.
  await me.click('[data-sitting-card] input[type=radio], [data-sitting-card] label')
  await me.click('[data-sitting-action=answer]')
  await me.until(number(2), 'one fewer')

  // Settings has its own section, and a change there holds.
  await me.click(mark); await me.click(panel + ' [data-preferences]')
  await me.until(`document.querySelector('dialog.prefs[open] [data-section=notices][aria-current=true]') && document.querySelector('[data-row="notices.badge"]')`, 'its settings')
  await me.shot('6-settings'); await wait(300); await me.shot('6-settings')
  // Nothing has asked the Mac, so what needs it can't be turned on.
  assert.equal(await me.evaluate(`document.querySelector('[data-told=stuck]').disabled && !!document.querySelector('[data-allow-notifications]')`), true)
  await me.click('[data-told=badge]')
  await me.until(`window.offlineVoyage.attention.read().then(a => a.settings.badge === false)`, 'the change')
  await me.until(`document.querySelector('[data-told=badge]').getAttribute('aria-checked') === 'false'`)
  // It is found by a search, and is among what the owner has changed.
  await me.evaluate(`{ const f = document.querySelector('dialog.prefs [data-filter]'); f.value = 'dock'; f.dispatchEvent(new Event('input', { bubbles: true })) }`)
  await me.until(`[...document.querySelectorAll('dialog.prefs [data-row]')].some(r => r.dataset.row === 'notices.badge')`, 'the row, by a search')
  await me.evaluate(`{ const f = document.querySelector('dialog.prefs [data-filter]'); f.value = ''; f.dispatchEvent(new Event('input', { bubbles: true })) }`)
  await me.click('dialog.prefs [data-section=changed]')
  await me.until(`[...document.querySelectorAll('dialog.prefs [data-row]')].map(r => r.dataset.row).includes('notices.badge')`, 'the change, listed')
  await me.shot('6-changed'); await wait(300); await me.shot('6-changed')
  // A script in the page is not a press, so it can't ask the Mac.
  assert.equal(await me.evaluate(`window.offlineVoyage.attention.allow()`), false)
  await me.click('dialog.prefs [data-cfg=close]')

  // Words not sent survive the red button: the window is hidden, not gone, and First mate still waits.
  await me.click(mark); await me.click(`${panel} [data-notice]`)
  await me.until(`document.querySelector('[data-own-ask] [data-own-act=allow]')?.getClientRects().length`, 'the request, from the list')
  await me.evaluate(`document.querySelector('${box}').focus()`); await me.run('type', 'Not sent yet')
  await me.run('front', true)
  await me.run('close'); await wait(300)
  assert.equal(await me.run('windows'), 1)
  assert.equal(await me.evaluate(`document.querySelector('${box}').value`), 'Not sent yet')

  // Back in front, it says once that it stayed.
  await me.evaluate(`{ document.hasFocus = () => true; window.dispatchEvent(new Event('focus')) }`)
  await me.until(`document.querySelector('[data-shortcut-said]').innerText.includes('Marlotte stayed open')`, 'that it stayed')
  // Long enough to read it.
  await wait(6000)
  assert.match(await me.evaluate(`document.querySelector('[data-shortcut-said]').innerText`), /Marlotte stayed open/)
  await me.shot('6-stayed')
  await me.run('close'); await wait(300)
  assert.equal(await me.evaluate(`window.offlineVoyage.attention.read().then(a => !!a.stayed)`), false)

  await narrow(me, panel)

  // Quitting names who is waiting.
  await me.run('front', true)
  me.run('quit').catch(() => {})
  await me.until(`document.querySelector('dialog.crew-quit[open]')?.innerText.includes('Waiting on you')`, 'the quit question')
  assert.match(await me.text('dialog.crew-quit'), /First mate/)
  // A hidden window draws a frame only when one is taken, so the second has the sheet as it settled.
  await me.shot('8-quit'); await wait(500); await me.shot('8-quit')
  assert.ok(await me.evaluate(`(() => { const r = document.querySelector('[data-crew-quit-confirm]').getBoundingClientRect(); return r.width > 0 && r.bottom < innerHeight && r.top > 0 })()`), 'its buttons are on screen')
  await me.click('[data-crew-quit-confirm]')
  await gone(app)

  // The request is lost with the app. What is left is said as it is, never as nothing.
  me = await open()
  await me.run('size', [1440, 900])
  await me.until(number(3), 'the question, what was lost and the answer it never read')
  await me.keys()
  assert.match(await me.text(panel), /First mate stopped before answering you/)
  assert.match(await me.text(panel), /First mate doesn’t have your message/)
  // Starting First mate's session again answers nothing, so the number holds through it.
  for (let i = 0; i < 15; i++) { assert.equal((await me.text(mark)), '3'); await wait(100) }
  await me.until(`document.querySelector('[data-crew-rail=first-mate]').innerText.includes('Stopped')`, 'the sidebar to mark who stopped')
  await me.shot('9-restart')
  await me.keys()
  // At Claude's limit the list says until when, and nothing counts it. An open list changes by itself as it ends.
  await me.evaluate(`document.querySelector('[data-crew-rail=first-mate]').click()`)
  await me.until(`document.querySelector('${box}')?.getClientRects().length`, 'the conversation')
  await me.evaluate(`{ const b = document.querySelector('${box}'); b.focus(); b.select() }`)
  // The answer it never read goes along with the next thing said.
  await me.run('type', 'Hello'); await me.run('key', ['Return'])
  await me.until(`document.querySelector('[data-own=first-mate]')?.dataset.state === 'idle' && document.querySelector('[data-own=first-mate]').innerText.replace(/<\\/?owner-[0-9a-f]+>|\\s+/g, " ").match(/The owner now says:\\] +Hello/)`, 'the answer to go along')
  await me.run('type', 'reach the limit until ' + (Math.ceil(Date.now() / 1000) + 20)); await me.run('key', ['Return'])
  await me.until(`document.querySelector('[data-crew-rail=first-mate]').innerText.includes('Reached Claude’s limit')`, 'the limit')
  await me.until(number(1), 'only the question to count')
  await me.evaluate(`document.querySelector('nav [data-place=home]').click()`)
  await me.keys()
  assert.match(await me.text(panel + ' li:last-child'), /^First mate reached Claude’s limit .*Until/)
  assert.match(await me.text('[data-home-mate]'), /Reached Claude’s limit/)
  assert.doesNotMatch(await me.text('[data-home-needs]'), /limit/)
  await me.shot('9-limit')
  await me.until(`document.querySelector('${panel}').innerText.includes('First mate can go on. Ask again.')`, 'the limit to end')
  // With it over, so does the Voyage First mate was at work on and left with no plan.
  await me.until(number(3), 'both to count now')
  const homes = all => me.until(`JSON.stringify([...document.querySelectorAll('[data-home-needs] li p[id^=home-need-]')].map(p => p.textContent).sort()) === ${JSON.stringify(JSON.stringify(all))}`, 'on Home: ' + all)
  await homes(['First mate can go on. Ask again.', 'First mate finished without a plan', 'Which port should the tables start from?'])
  assert.match(await me.text('[data-home-mate]'), /Can go on/)
  // Its row in the sidebar has the lantern that says so, as Home does.
  assert.equal(await me.evaluate(`[...document.querySelectorAll('[data-crew-rail=first-mate] [data-lamp=wait] > *')].some(x => x.getClientRects().length)`), true)
  await me.shot('9-limit-over')
  await me.keys()
  // A result in a Voyage that isn't open counts as well, and opening one Voyage or the other changes no number.
  record('agent:first-mate', 'harbor-map', 'plan', { revision: 1, steps: [{ id: 's1', title: 'Sound the harbor', status: 'done' }] })
  const work = JSON.parse(record('agent:first-mate', 'harbor-map', 'assignment', { step: 's1', holder: { role: 'engineer' } })).result
  record('agent:engineer', 'harbor-map', 'handback', { assignment: work.id, outcome: 'Every depth is on it.' })
  await me.until(`document.querySelector('[data-home-needs]').innerText.includes('Review step 1, Sound the harbor')`, 'the result, on Home')
  // It stands where the missing plan did.
  await homes(['First mate can go on. Ask again.', 'Review step 1, Sound the harbor', 'Which port should the tables start from?']); await me.until(number(3), 'the result to count')
  await me.shot('9-result'); await wait(300); await me.shot('9-result')
  for (const name of ['Harbor map', 'Tide tables', 'Harbor map']) {
    const row = `[...document.querySelectorAll('nav [role=treeitem]')].findLast(b => b.innerText.includes('${name}'))`
    await me.evaluate(`{ document.querySelector('[data-walk]')?.removeAttribute('data-walk'); ${row}.dataset.walk = '' }`)
    await me.click('[data-walk]')
    await me.until(`document.querySelector('header').innerText.includes('${name}')`, name)
    // Each Voyage has its one, in the same words, open or not.
    for (let i = 0; i < 10; i++) { assert.equal(await me.text(mark), '3', name); assert.match(await me.evaluate(row + '.innerText'), /1 needs you/); await wait(100) }
  }
  await me.evaluate(`document.querySelector('nav [data-place=home]').click()`)
  // The light theme.
  await me.click('header [data-do=settings]'); await me.click('dialog.prefs [data-section=appearance]'); await me.click('dialog.prefs [data-mode=fieldnotes]')
  await me.click('dialog.prefs [data-cfg=close]'); await me.keys(); await wait(200); await me.shot('9-light'); await me.keys()

  record('person:owner', 'harbor-map', 'voyage', { title: LONG, goal: 'A chart for a small harbor.', status: 'open' })
  await me.until(`document.querySelector('nav').textContent.includes('${LONG}')`, 'the new name')
  // With no Engine there is no number anywhere, and the list says how old it is.
  engine.kill('SIGKILL'); await gone(engine)
  await me.until(`document.querySelector('${mark}').innerText.trim() === '?'`, 'the mark to stop counting')
  await me.keys()
  assert.match(await me.text(panel), /The Engine isn’t answering\. This is from/)
  assert.equal(await me.evaluate(`!!document.querySelector('${panel} [data-count], [data-home-needs] [data-count]')`), false)
  await me.shot('10-off')
  await me.keys()
  await awayNarrow(me)
  // Something said now goes nowhere, and the list has it.
  await me.evaluate(`document.querySelector('[data-crew-rail=first-mate]').click()`)
  await me.until(`document.querySelector('${box}')?.getClientRects().length`, 'the conversation')
  await me.evaluate(`{ const b = document.querySelector('${box}'); b.focus(); b.select() }`)
  await me.run('type', 'Add the June tides'); await me.run('key', ['Return'])
  await me.until(`document.querySelector('[data-own=first-mate]').innerText.includes('Send again')`, 'it not to go')
  await me.keys()
  await me.until(`document.querySelector('${panel}').innerText.includes('First mate doesn’t have your message')`, 'it to be listed')
  assert.match(await me.text(panel), /“Add the June tides”/)
  await me.shot('11-not-sent')
})
