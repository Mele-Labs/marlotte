// Drives index.html by pointer and key in a hidden browser, and reads what each Page would be saved as
// with the app's own model, unchanged. Needs Playwright and its headless Chromium.
//   PLAYWRIGHT=<path to playwright> CHROMIUM=<path to chrome-headless-shell> node check.cjs
const assert = require('node:assert/strict'), path = require('node:path')
const { chromium } = require(process.env.PLAYWRIGHT), page = 'file://' + path.join(__dirname, 'index.html')
const today = require('../../../../workspace/model/page-text.ts')
const tests = []
const test = (name, run) => tests.push({ name, run })
const OLD = 'How old charts are cleared', MAC = 'Setting up a Mac', GUIDE = 'What we tell sailors'
const block = (p, n) => p.locator('.pages [data-bk]').nth(n), does = (p, n, what) => block(p, n).locator(`[data-do^="${what}"]`).first()
const strip = (p, id) => p.locator(`[data-strip=${id}]`).click()
const said = (p, n) => block(p, n).innerText()
const infos = p => p.evaluate(() => [...document.querySelectorAll('[data-page-block][data-info]')].map(x => x.dataset.info))
// The app saves ten seconds after the last change.
const saved = async (p, title) => { await p.waitForTimeout(11_000); return p.evaluate(async title => { const { pages } = await offlineVoyage.pages.list(); const v = await offlineVoyage.pages.read(pages.find(x => x.title === title).page); return v.version.paragraphs.map(x => x.text) }, title) }
const open = async (p, title = OLD) => { await p.locator('nav').getByText(title).first().click(); await p.waitForSelector('.pages [data-bk]'); await p.waitForTimeout(250) }
const last = async p => { await p.locator('[data-page-block]').last().click(); await p.keyboard.press('Meta+ArrowDown') }
const source = (p, n) => p.locator('[data-bk-source] [data-bk-line]').nth(n - 1)
const paste = (p, text) => p.evaluate(text => { const d = new DataTransfer(); d.setData('text/plain', text); document.querySelector('[data-page-text]').dispatchEvent(new ClipboardEvent('paste', { clipboardData: d, bubbles: true, cancelable: true })) }, text)

test('code that only moved keeps the same lines, with their new numbers and no notice', async p => {
  await open(p); const code = await block(p, 0).locator('code').allInnerTexts()
  await strip(p, 'move')
  assert.match(await said(p, 0), /Lines 15–25/)
  assert.deepEqual(await block(p, 0).locator('code').allInnerTexts(), code)
  assert.equal(await block(p, 0).locator('[data-bk-notice]').count(), 0)
})
test('code that changed says so, shows both, and stays so until he answers', async p => {
  await open(p); await strip(p, 'change')
  assert.match(await said(p, 0), /Changed since you wrote about it/)
  assert.equal(await block(p, 0).locator('[data-bk-line=del]').count(), 1)
  assert.equal(await block(p, 0).locator('[data-bk-line=add]').count(), 2)
  assert.match((await infos(p))[0], /KEEP_DAYS \* DAY/, 'the Page still holds what he wrote about')
  await does(p, 0, 'still').click()
  assert.equal(await block(p, 0).locator('[data-bk-notice]').count(), 0)
  assert.match((await infos(p))[0], /days \* DAY/)
  await p.keyboard.press('Escape'); await p.locator('[data-page-block]').first().click(); await p.keyboard.press('Meta+z')
  assert.match(await said(p, 0), /Changed since/, 'undo brings the question back')
})
test('keeping the old code fixes it to its commit, whatever comes after', async p => {
  await open(p); await strip(p, 'change'); await does(p, 0, 'fix').click()
  assert.match(await said(p, 0), /Fixed at 9f31c02/)
  await strip(p, 'gone')
  assert.match(await said(p, 0), /KEEP_DAYS \* DAY/)
  assert.equal(await block(p, 0).locator('[data-bk-notice]').count(), 0)
})
test('removed, renamed and merged each say what happened, over the code he wrote about', async p => {
  await open(p); await strip(p, 'rename'); assert.match(await said(p, 0), /kept\.ts[^]*Renamed from tiles\.ts/)
  await strip(p, 'gone'); assert.match(await said(p, 0), /This code was removed[^]*clearOld/)
  await strip(p, 'branch'); assert.match(await said(p, 4), /charts\/age-words was merged into main and removed[^]*ageInWords/)
  await does(p, 4, 'into').click(); assert.match(await said(p, 4), /Lines 2–6\s*main/)
})
test('with no Engine it shows the copy in the Page, and how old that is', async p => {
  await open(p); await strip(p, 'engine'); assert.match(await said(p, 0), /The Engine isn’t answering[^]*last checked just now[^]*clearOld/)
  await strip(p, 'engine'); assert.match(await said(p, 0), /Checking[^]*clearOld/); await p.waitForTimeout(1100); assert.doesNotMatch(await said(p, 0), /Checking|answering/)
})
test('"/" and a file name adds it, dragging over lines chooses them, and it takes one undo each', async p => {
  await open(p); await last(p); await p.keyboard.type('/dow'); await p.keyboard.press('Enter'); await p.waitForSelector('[data-bk-pane]')
  const a = await source(p, 6).boundingBox(), b = await source(p, 12).boundingBox()
  await p.mouse.move(a.x + 90, a.y + 8); await p.mouse.down(); await p.mouse.move(b.x + 160, b.y + 8, { steps: 5 }); await p.mouse.up()
  assert.match((await infos(p)).at(-1), /download\.ts\?lines=6-12&on=main&at=4b7d1e8\n\/\/ Fetches/)
  await p.keyboard.press('Shift+ArrowDown'); assert.match((await infos(p)).at(-1), /lines=6-13/, 'and by key')
  await p.locator('[data-bk-pane] [data-done]').click(); assert.equal(await p.locator('[data-bk-pane]').count(), 0)
})
test('a path or a GitHub link pasted alone becomes the block, and undo gives the words back', async p => {
  await open(p); await last(p); const n = (await infos(p)).length
  await paste(p, 'src/charts/age.ts:3-5'); assert.match((await infos(p)).at(-1), /age\.ts\?lines=3-5/)
  await p.keyboard.press('Meta+z'); assert.equal((await infos(p)).length, n); assert.match(await p.locator('[data-page-text]').innerText(), /age\.ts:3-5/)
  await last(p); await p.keyboard.press('Enter'); await paste(p, 'https://github.com/harbor-app/harbor/blob/9f31c02/src/charts/tiles.ts#L17-L18')
  assert.match((await infos(p)).at(-1), /tiles\.ts\?lines=17-18&on=main&at=9f31c02&fixed/, 'a link to a commit stays at that commit')
  await last(p); await p.keyboard.press('Enter'); await paste(p, 'https://github.com/other/repo/blob/main/a.ts#L1'); assert.equal((await infos(p)).length, n + 1, 'another repository stays a link')
})
test('a file dropped in lands where it is let go', async p => {
  await open(p)
  await p.evaluate(() => { const d = new DataTransfer(); d.setData('application/x-marlotte-file', JSON.stringify({ path: 'src/network.ts', on: 'main', from: 1, to: 3 })); const el = document.querySelector('.pages [data-page-text]'), r = document.querySelector('[data-page-block]').getBoundingClientRect(); for (const kind of ['dragover', 'drop']) el.dispatchEvent(new DragEvent(kind, { dataTransfer: d, clientX: r.x + 40, clientY: r.bottom - 4, bubbles: true, cancelable: true })) })
  assert.match((await infos(p))[0], /network\.ts\?lines=1-3/)
})
test('settings change the block at once and stay open', async p => {
  await open(p); await does(p, 0, 'settings').click(); const box = p.locator('[data-bk-settings]')
  await box.getByRole('switch', { name: 'Line numbers' }).click(); assert.equal(await block(p, 0).locator('[data-bk-n]').count(), 0)
  await box.getByLabel('Last line').fill('20'); await p.keyboard.press('Enter'); assert.match((await infos(p))[0], /lines=13-20.*numbers=off/)
  await box.getByRole('radio', { name: 'What changed' }).click(); await box.locator('[data-opens]').last().click()
  await p.getByRole('option', { name: /^charts\/wifi-only/ }).click(); assert.match((await infos(p))[0], /show=changes&against=charts\/wifi-only/)
  await p.keyboard.press('Escape'); assert.equal(await p.locator('[data-bk-settings]').count(), 0)
  assert.equal(await p.evaluate(() => document.activeElement.dataset.do), 'settings', 'the keys go back')
})
test('side by side and one column switch in the block', async p => {
  await open(p); await does(p, 3, 'side').click(); assert.ok(await block(p, 3).locator('[data-bk-pair]').count() > 10); await does(p, 3, 'side').click(); assert.equal(await block(p, 3).locator('[data-bk-pair]').count(), 0)
})
test('accepting a suggestion changes no code, and each step is said as it happens', async p => {
  await open(p); await does(p, 0, 'view:').click(); await does(p, 0, 'yes').click()
  assert.match(await said(p, 0), /Accepted\. First mate puts it in the plan/)
  assert.doesNotMatch((await infos(p))[0], /tile\.writing/)
  await p.waitForTimeout(2900); assert.match(await said(p, 0), /The Engineer is making it/)
  await p.waitForTimeout(3200); assert.match(await said(p, 0), /It isn’t in main yet/)
  await p.waitForTimeout(3700); assert.match(await said(p, 0), /Changed as you accepted/)
})
test('his own change is a suggestion too, and only the one on screen can be answered', async p => {
  await open(p); await does(p, 0, 'settings').click(); await p.getByRole('button', { name: 'Suggest a change' }).click()
  const area = p.locator('[data-bk-write]'); await area.fill((await area.inputValue()).replace('let freed = 0', 'let freed = 0 // bytes')); await p.locator('[data-bk-why]').fill('Say the unit'); await does(p, 0, 'offer').click()
  assert.match(await said(p, 0), /Say the unit/); assert.equal(await block(p, 0).locator('[data-do^=yes]').count(), 1)
  await does(p, 0, 'see').click(); assert.match(await said(p, 0), /tile\.writing/)
})
test('a decision follows its newest words and says what they were', async p => {
  await open(p); await strip(p, 'decide'); assert.match(await said(p, 1), /You changed this decision[^]*It was “Thirty days[^]*Sixty days/)
  await does(p, 1, 'still').click(); assert.match((await infos(p))[1], /^\[Sixty days.*rev=2\)$/)
})
test('a pass on older code is never shown as a pass now', async p => {
  await open(p); assert.match(await said(p, 2), /Passed/); await strip(p, 'change'); assert.match(await said(p, 2), /Out of date/); assert.doesNotMatch(await said(p, 2), /\bPassed\b/)
  await does(p, 2, 'run').click(); assert.match(await said(p, 2), /Running/); await p.waitForTimeout(3000); assert.match(await said(p, 2), /Passed/)
  await does(p, 2, 'branch').click(); await p.getByRole('option', { name: /^charts\/wifi-only/ }).click(); assert.match(await said(p, 2), /Not run yet/)
})
test('a secret’s value is in no part of the Page, and today’s app keeps every block as it is', async p => {
  await open(p, MAC); assert.match(await said(p, 0), /Values are hidden[^]*CHARTS_KEY=•/)
  await does(p, 0, 'settings').click(); await p.getByLabel('Last line').fill('3'); await p.keyboard.press('Enter'); await p.keyboard.press('Escape')
  const mac = await saved(p, MAC); assert.match(mac[1], /^```text marlotte:file\/\.env\?lines=1-3.*\n```$/, 'a reference alone')
  await open(p); await strip(p, 'change'); await does(p, 0, 'still').click()
  await open(p, GUIDE); await does(p, 0, 'raw').click()
  for (const text of [...mac, ...await saved(p, OLD), ...await saved(p, GUIDE)]) assert.equal(today.writeText(today.readText(text)), text)
  const seen = today.readText((await saved(p, OLD))[1]); assert.equal(seen.kind, 'code'); assert.match(seen.text, /^\/\/ Takes out/)
})
test('copied to another app it is plain Markdown with the code in it', async p => {
  await open(p); const text = await p.evaluate(() => { document.querySelector('[data-page-text]').focus(); getSelection().selectAllChildren(document.querySelector('[data-page-text]')); const d = new DataTransfer(); document.querySelector('[data-page-text]').dispatchEvent(new ClipboardEvent('copy', { clipboardData: d, bubbles: true, cancelable: true })); return d.getData('text/plain') })
  assert.match(text, /```ts marlotte:file\/src\/charts\/tiles\.ts[^\n]*\n\/\/ Takes out[^]*?\n}\n```/)
})
test('nothing is wider than a narrow window', async p => {
  await open(p); await strip(p, 'change'); await strip(p, 'decide'); await does(p, 3, 'side').click(); await p.setViewportSize({ width: 390, height: 800 }); await p.waitForTimeout(400)
  assert.equal(await block(p, 3).locator('[data-bk-pair]').count(), 0, 'side by side needs room')
  assert.ok(await p.evaluate(() => [...document.querySelectorAll('.pages [data-bk]')].every(x => x.getBoundingClientRect().right <= innerWidth + 1)))
})
test('a Markdown file reads as a Page does, and Raw is one press, kept for that block alone', async p => {
  await open(p, GUIDE); assert.match(await said(p, 0), /Front matter: title, owner/); assert.doesNotMatch(await said(p, 0), /\*\*|\|---/)
  assert.equal(await block(p, 0).locator('table tbody tr').count(), 3); assert.equal(await block(p, 0).locator('h1,h2,h3,[role=heading],[contenteditable=true]').count(), 0, 'its headings are not the Page’s')
  const [first, second] = await infos(p); await does(p, 0, 'raw').click()
  const lines = first.split('\n').slice(1, -1); assert.deepEqual((await block(p, 0).locator('[data-bk-line] code').allTextContents()).map(x => x.replace(/^\u200b$/, '')), lines)
  assert.match((await infos(p))[0], /&raw\n/); assert.equal((await infos(p))[1], second); assert.equal(await block(p, 1).locator('table').count(), 1)
  assert.equal(await p.evaluate(() => document.activeElement.dataset.do), 'raw'); await does(p, 0, 'raw').click(); assert.equal((await infos(p))[0], first)
})
test('in Formatted he chooses whole parts, and it says their lines', async p => {
  await open(p, GUIDE); await does(p, 0, 'open').click()
  const a = await p.locator('[data-bk-piece][data-from="14"]').boundingBox(), b = await p.locator('[data-bk-piece][data-from="16"]').boundingBox()
  await p.mouse.move(a.x + 120, a.y + 8); await p.mouse.down(); await p.mouse.move(b.x + 100, b.y + 20, { steps: 5 }); await p.mouse.up()
  assert.match(await p.locator('[data-bk-pane] footer').innerText(), /Lines 14–20 in the Page/); assert.match((await infos(p))[0], /lines=14-20/)
  await p.keyboard.press('Shift+ArrowDown'); assert.match((await infos(p))[0], /lines=14-22/); await p.keyboard.press('Shift+ArrowUp'); assert.match((await infos(p))[0], /lines=14-20/)
  await p.locator('[data-raw]').click(); assert.equal(await p.locator('[data-bk-source] [data-chosen]').count(), 7, 'the same lines in Raw')
})
test('a table, a list or a fence cut in half still reads as one, and says so', async p => {
  await open(p, GUIDE); assert.match(await said(p, 1), /Part of a table, lines 16–20[^]*Chart[^]*Pinned/)
  await does(p, 1, 'take').click(); assert.match((await infos(p))[1], /lines=16-20/); assert.doesNotMatch(await said(p, 1), /Part of/)
  const lines = async (from, to) => { await does(p, 1, 'settings').click(); await p.getByLabel('Last line').fill(String(to)); await p.keyboard.press('Enter'); await p.getByLabel('First line').fill(String(from)); await p.keyboard.press('Enter'); await p.keyboard.press('Escape') }
  await lines(33, 34); assert.match((await infos(p))[1], /in=code:sh/); assert.match(await said(p, 1), /Part of code, lines 32–36[^]*# Fetches a chart/); assert.equal(await block(p, 1).locator('[data-block-kind^=Heading]').count(), 0, 'a comment in code is no heading')
  await strip(p, 'engine'); assert.match(await said(p, 1), /# Fetches a chart/); assert.equal(await block(p, 1).locator('[data-block-kind^=Heading]').count(), 0, 'nor with only the copy'); await strip(p, 'engine'); await p.waitForTimeout(1100)
  await lines(25, 26); assert.match(await said(p, 1), /Part of a list, lines 24–28[^]*Pin the ones/)
})
test('changed words are marked where they stand, and a change he can’t see there is said', async p => {
  await open(p, GUIDE); await strip(p, 'words'); assert.match(await said(p, 0), /Changed since you wrote about it/)
  assert.deepEqual(await block(p, 0).locator('del').allTextContents(), ['Removed: far from shore.', 'Removed: 30', 'Removed: 40']); assert.equal(await block(p, 0).locator('tr[data-bk-was=add]').count(), 1)
  await does(p, 0, 'raw').click(); assert.ok(await block(p, 0).locator('[data-bk-line=add]').count() >= 4); await does(p, 0, 'raw').click(); await does(p, 0, 'still').click(); assert.equal(await block(p, 0).locator('del,ins').count(), 0)
  await p.evaluate(() => { push(GUIDE, 'main', 'engineer', 'Wrap the lines', t => t.replace('Old ones are cleared by', 'Old ones are\ncleared by')) }); assert.match(await said(p, 0), /Only the Markdown changed, and it reads the same\. Raw shows it/)
})
test('what changed against a branch, a link that leads elsewhere, and a suggestion, all in Formatted', async p => {
  await open(p, GUIDE); assert.match(await said(p, 2), /On Wi-Fi/); assert.match(await said(p, 2), /leads elsewhere/)
  await does(p, 1, 'view:').click(); assert.match(await block(p, 1).locator('ins').innerText(), /Until you unpin it/); await does(p, 1, 'yes').click(); assert.match(await said(p, 1), /Accepted\. First mate/)
})
test('links open in the Ship on the same branch, and a picture from the internet waits', async p => {
  const asked = []; p.on('request', r => asked.push(r.url())); await open(p, GUIDE)
  assert.equal(await block(p, 0).locator('img').count(), 1); assert.equal(await block(p, 0).locator('[data-do^="pic:"]').count(), 2)
  await does(p, 0, 'pic:').click(); assert.match(await p.locator('dialog[data-bk-panel]').innerText(), /tells that site/); await p.getByRole('button', { name: 'Load it' }).click(); await p.waitForTimeout(800); assert.equal(await block(p, 0).locator('img').count(), 2); assert.equal(await does(p, 1, 'pic:').count(), 0)
  await block(p, 0).getByText('the network note').click(); assert.match(await p.locator('[data-bk-pane]').innerText(), /network\.md[^]*main[^]*What counts as online/); await p.keyboard.press('Escape')
  await block(p, 0).getByText('newer edition').click(); assert.match(await p.locator('dialog[data-bk-panel]').innerText(), /https:\/\/charts\.harbor\.test/); await p.keyboard.press('Escape')
  assert.deepEqual(asked.filter(u => /^http/.test(u)), [])
})
test('HTML in the file is text, whatever it says', async p => {
  await p.evaluate(() => { push(GUIDE, 'main', 'engineer', 'x', t => t.replace('<details>', '<img src=x onerror="window.ran=1"><script>window.ran=1</' + 'script>').replace('already looked at', '<b onclick="ran=1">x</b> [y](javascript:ran=1)')) })
  await open(p, GUIDE); await does(p, 0, 'still').click(); await does(p, 0, 'settings').click(); await p.getByLabel('Last line').fill('48'); await p.keyboard.press('Enter'); await p.keyboard.press('Escape'); await p.waitForTimeout(200)
  if (await does(p, 0, 'all').count()) await does(p, 0, 'all').click()
  assert.match(await said(p, 0), /<img src=x onerror[^]*<summary>[^]*flowchart LR/); assert.match(await said(p, 0), /<b onclick/)
  assert.equal(await block(p, 0).locator('[data-bk-md] :is(script,b,details,svg:not(button svg),[onerror],[onclick])').count(), 0); assert.equal(await p.evaluate(() => window.ran), undefined)
})
test('by key he starts at line 1, and until he chooses it says what to do', async p => {
  await open(p); await last(p); await p.keyboard.type('/dow'); await p.keyboard.press('Enter'); await p.waitForSelector('[data-bk-pane]')
  assert.match(await p.locator('[data-bk-pane] footer').innerText(), /Drag over the lines you want/); assert.equal(await p.locator('[data-chosen]').count(), 0)
  for (let i = 0; i < 5; i++) await p.keyboard.press('ArrowDown'); for (let i = 0; i < 6; i++) await p.keyboard.press('Shift+ArrowDown')
  assert.match((await infos(p)).at(-1), /lines=6-12/)
})
test('a waiting suggestion keeps its count under a notice, and an answer keeps the keys on the block', async p => {
  await open(p); await strip(p, 'change'); assert.match(await said(p, 0), /1 suggestion/); await does(p, 0, 'view:').click(); assert.match(await said(p, 0), /tile\.writing[^]*Accept/); await does(p, 0, 'view:').click()
  await does(p, 0, 'still').focus(); await p.keyboard.press('Enter'); await p.waitForTimeout(150); assert.ok(await p.evaluate(() => document.activeElement.closest('[data-bk]') === document.querySelector('.pages [data-bk]')))
  await strip(p, 'gone'); assert.match(await said(p, 0), /1 suggestion/); await does(p, 0, 'view:').click(); assert.match(await said(p, 0), /Written for the code before this change/); assert.equal(await does(p, 0, 'yes').count(), 0)
})
test('an old decision he keeps is marked Replaced', async p => {
  await open(p); await strip(p, 'decide'); await does(p, 1, 'fix').click(); assert.match(await said(p, 1), /Replaced today[^]*Thirty days/); assert.match(await block(p, 1).locator('p').evaluate(x => getComputedStyle(x).textDecorationLine), /line-through/)
})
test('a link to an older commit shows that commit', async p => {
  await open(p); await last(p); await paste(p, 'https://github.com/harbor-app/harbor/blob/1d02f7a/src/charts/tiles.ts#L13-L14'); assert.match((await infos(p)).at(-1), /at=1d02f7a&fixed\n\/\/ How much room/)
})
test('raw Markdown is colored as Markdown, and an unknown language not at all', async p => {
  await open(p, GUIDE); await does(p, 0, 'raw').click()
  const inks = (n, ink) => block(p, n).locator(`[data-ink~=${ink}]`).allTextContents()
  assert.deepEqual([await inks(0, 'key'), await inks(0, 'said'), await inks(0, 'words')], [[], [], []]); assert.deepEqual((await inks(0, 'head')).map(x => x.trim()), ['Charts with no signal', 'What is kept', 'Before you sail']); assert.deepEqual(await inks(0, 'name'), ['title', 'owner'])
  assert.ok((await inks(0, 'link')).includes('the tile store')); assert.ok((await inks(0, 'address')).includes('../src/charts/tiles.ts')); assert.equal((await inks(0, 'sign')).filter(x => x === '|').length, 16)
  await p.evaluate(() => { repo['ops/deploy.zig'] = { main: [{ commit: C.guide, text: '// for "x"\nconst a = 1' }] }; repo['src/hard.ts'] = { main: [{ commit: C.guide, text: '/* for\nreturn */ const a = /["/]/.test(b)\nconst u = `for ${ f(`x`) } // no`\no.from = { type: 1 }' }] } })
  for (const path of ['ops/deploy.zig', 'src/hard.ts:2-4']) { await last(p); await p.keyboard.press('Enter'); await paste(p, path) }
  const all = await p.locator('.pages [data-bk]').count(); assert.equal(await block(p, all - 2).locator('[data-ink]').count(), 0)
  assert.deepEqual(await inks(all - 1, 'key'), ['const', 'const']); assert.deepEqual(await inks(all - 1, 'said'), ['return */']); assert.match((await infos(p)).at(-1), /in=c\n/)
})
test('every color reads on red, on green and on a changed word, in both themes', async p => {
  await open(p); for (const _ of [1, 2]) {
    const least = await p.evaluate(() => {
      const c = document.createElement('canvas').getContext('2d', { willReadFrequently: true }), light = all => { c.clearRect(0, 0, 1, 1); for (const x of all) { c.fillStyle = x; c.fillRect(0, 0, 1, 1) } const [r, g, b] = [...c.getImageData(0, 0, 1, 1).data].map(v => (v /= 255) <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); return .2126 * r + .7152 * g + .0722 * b }
      const own = x => getComputedStyle(x), frame = document.querySelector('.pages [data-bk]'), box = document.createElement('div'), found = []
      box.innerHTML = ['add', 'del', ''].map(l => `<div data-bk-line="${l}"><code></code></div>`).join(''); frame.append(box)
      for (const line of box.children) for (const mark of l(line)) for (const ink of ['key', 'words', 'said']) { const code = line.firstChild; code.innerHTML = mark ? `<mark><i data-ink="${ink}">x</i></mark>` : `<i data-ink="${ink}">x</i>`; const back = [own(document.querySelector('main-host')).getPropertyValue('--canvas'), own(frame).backgroundColor, own(line).backgroundColor, ...(mark ? [own(code.firstChild).backgroundColor] : [])], a = light(back), b = light([...back, own(code.querySelector('i')).color]); found.push([(Math.max(a, b) + .05) / (Math.min(a, b) + .05), line.dataset.bkLine, mark, ink]) }
      function l(line) { return line.dataset.bkLine ? [0, 1] : [0] }
      box.remove(); return found.sort((a, b) => a[0] - b[0])[0]
    }); assert.ok(least[0] >= 4.5, least.join(' ')); await strip(p, 'theme')
  }
})
test('near the end of a Page a block stays under the pointer as it gets shorter, and the room goes as he scrolls', async p => {
  await open(p, GUIDE); const scroll = by => p.evaluate(by => { const m = document.querySelector('.pages').closest('main'); m.scrollTop += by; return [m.scrollTop, m.scrollHeight] }, by), y = async () => Math.round((await does(p, 1, 'raw').boundingBox()).y)
  const [, full] = await scroll(1e6); await p.waitForTimeout(200); const was = await y()
  await does(p, 1, 'raw').click(); await p.waitForTimeout(300); assert.equal(await y(), was)
  const [top] = await scroll(0); await scroll(-300); await p.waitForTimeout(200); const [after, height] = await scroll(0); assert.equal(after, top - 300, 'and it does not jump'); assert.ok(height < full - 50)
  await does(p, 1, 'raw').click(); await p.waitForTimeout(300); assert.equal((await scroll(0))[0], after)
})
;(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM }), only = process.argv[2]
  let bad = 0
  for (const t of tests.filter(t => !only || t.name.includes(only))) {
    const p = await browser.newPage({ viewport: { width: 1440, height: 800 } }), errors = []
    p.on('pageerror', e => errors.push(e.message))
    p.setDefaultTimeout(5000)
    await p.goto(page); await p.waitForTimeout(600)
    try { await t.run(p); assert.deepEqual(errors, []); console.log('ok   ' + t.name) } catch (e) { bad++; console.log('FAIL ' + t.name + '\n     ' + e.message.slice(0, 700).replaceAll('\n', '\n     ')) }
    await p.close()
  }
  await browser.close()
  console.log(`${tests.length - bad} of ${tests.length}`)
  process.exitCode = bad ? 1 : 0
})()
