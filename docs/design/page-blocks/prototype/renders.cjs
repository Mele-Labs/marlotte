// Takes the pictures and the clip in ../renders from index.html, in a hidden browser. Needs ffmpeg.
//   PLAYWRIGHT=<path to playwright> CHROMIUM=<path to chrome-headless-shell> node renders.cjs [clip]
const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), { execFileSync } = require('node:child_process')
const { chromium } = require(process.env.PLAYWRIGHT)
const out = path.join(__dirname, '..', 'renders'), url = 'file://' + path.join(__dirname, 'index.html')
const OLD = 'How old charts are cleared', MAC = 'Setting up a Mac', GUIDE = 'What we tell sailors'
const T = (p, n) => p.locator('.pages [data-bk]').nth(n), does = (p, n, what) => T(p, n).locator(`[data-do^="${what}"]`).first()
const strip = (p, id) => p.locator(`[data-strip=${id}]`).click()
const open = async (p, title = OLD) => { await p.locator('nav').getByText(title).first().click(); await p.waitForSelector('.pages [data-bk]'); await p.waitForTimeout(300) }
const middle = (p, n) => T(p, n).evaluate(x => x.scrollIntoView({ block: 'center' }))
const shots = [
  ['1-changed-midnight', 'midnight', async p => { await open(p); await strip(p, 'change') }],
  ['2-suggestion-fieldnotes', 'fieldnotes', async p => { await open(p); await does(p, 0, 'view:').click() }],
  ['3-choosing-lines-midnight', 'midnight', async p => { await open(p); await does(p, 0, 'open').click(); await p.waitForTimeout(400) }],
  ['4-what-changed-fieldnotes', 'fieldnotes', async p => { await open(p); await does(p, 3, 'side').click(); await middle(p, 3) }],
  ['5-settings-midnight', 'midnight', async p => { await open(p); await does(p, 0, 'settings').click() }],
  ['6-decision-and-check-fieldnotes', 'fieldnotes', async p => { await open(p); await strip(p, 'change'); await strip(p, 'decide'); await middle(p, 1) }],
  ['7-secrets-midnight', 'midnight', async p => { await open(p, MAC) }],
  ['8-narrow-midnight', 'midnight', async p => { await open(p); await strip(p, 'change'); await p.setViewportSize({ width: 390, height: 800 }); await p.waitForTimeout(400); await middle(p, 0) }],
  ['9-formatted-midnight', 'midnight', async p => { await open(p, GUIDE) }],
  ['10-formatted-changed-fieldnotes', 'fieldnotes', async p => { await open(p, GUIDE); await strip(p, 'words') }],
  ['11-raw-midnight', 'midnight', async p => { await open(p, GUIDE); await strip(p, 'words'); await does(p, 0, 'raw').click() }],
  ['12-choosing-parts-fieldnotes', 'fieldnotes', async p => { await open(p, GUIDE); await does(p, 1, 'view:').click(); await does(p, 1, 'open').click() }],
  ['13-formatted-narrow-midnight', 'midnight', async p => { await open(p, GUIDE); await strip(p, 'words'); await p.setViewportSize({ width: 390, height: 800 }); await p.waitForTimeout(400); await T(p, 0).evaluate(x => x.scrollIntoView({ block: 'start' })) }],
  ['14-replaced-decision-midnight', 'midnight', async p => { await open(p); await strip(p, 'decide'); await does(p, 1, 'fix').click(); await middle(p, 1) }],
]
async function main() {
  fs.mkdirSync(out, { recursive: true })
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM })
  const page = async theme => { const p = await browser.newPage({ viewport: { width: 1440, height: 800 } }); p.setDefaultTimeout(6000); p.on('pageerror', e => { throw e }); await p.goto(url + '?theme=' + theme); await p.waitForTimeout(600); return p }
  if (process.argv[2] !== 'clip') for (const [name, theme, run] of shots) { const p = await page(theme); await run(p); await p.mouse.move(1435, 795).catch(() => {}); await p.waitForTimeout(400); await p.screenshot({ path: path.join(out, name + '.png') }); await p.close() }

  const p = await page('midnight'); await open(p)
  await p.evaluate(() => { const c = document.createElement('div'); c.style.cssText = 'position:fixed;z-index:2147483647;width:16px;height:16px;margin:-8px;border-radius:50%;background:#fff9;border:2px solid #0009;pointer-events:none;left:900px;top:600px'; c.popover = 'manual'; document.body.append(c); c.showPopover(); addEventListener('pointermove', e => { c.style.left = e.clientX + 'px'; c.style.top = e.clientY + 'px'; c.hidePopover(); c.showPopover() }, true) })
  let at = [900, 600]
  const to = async (x, y) => { const [a, b] = at; for (let i = 1; i <= 14; i++) { const k = 1 - (1 - i / 14) ** 3; await p.mouse.move(a + (x - a) * k, b + (y - b) * k); await p.waitForTimeout(16) } at = [x, y] }
  const press = async (l, wait = 700) => { const b = await l.boundingBox(); await to(b.x + b.width / 2, b.y + b.height / 2); await p.waitForTimeout(120); await p.mouse.click(...at); await p.waitForTimeout(wait) }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'page-blocks-')), frames = [], cdp = await p.context().newCDPSession(p)
  cdp.on('Page.screencastFrame', e => { const f = path.join(dir, frames.length + '.jpg'); fs.writeFileSync(f, Buffer.from(e.data, 'base64')); frames.push([f, e.metadata.timestamp]); cdp.send('Page.screencastFrameAck', { sessionId: e.sessionId }).catch(() => {}) })
  await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 92 })
  await p.waitForTimeout(500)
  // Add a file by name, and choose its lines.
  await p.locator('[data-page-block]').first().click(); await p.keyboard.press('Meta+ArrowDown'); await p.keyboard.press('End'); await p.keyboard.press('Enter')
  await p.keyboard.type('/dow', { delay: 90 }); await p.waitForTimeout(600); await p.keyboard.press('Enter'); await p.waitForTimeout(700)
  const line = n => p.locator('[data-bk-source] [data-bk-line]').nth(n - 1), a = await line(6).boundingBox(), b = await line(12).boundingBox()
  await to(a.x + 120, a.y + 8); await p.mouse.down(); await to(b.x + 180, b.y + 8); await p.mouse.up(); await p.waitForTimeout(700)
  await press(p.locator('[data-bk-pane] [data-done]'), 700)
  // The code moves, then changes.
  await T(p, 0).evaluate(x => x.scrollIntoView({ block: 'center', behavior: 'smooth' })); await p.waitForTimeout(700)
  await press(p.locator('[data-strip=move]'), 1100); await press(p.locator('[data-strip=change]'), 1900); await press(does(p, 0, 'still'), 1000)
  // A suggestion, accepted, until it is in main.
  await press(does(p, 0, 'view:'), 1300); await press(does(p, 0, 'yes'), 11_400)
  await cdp.send('Page.stopScreencast')
  const end = Date.now() / 1000, list = frames.map(([f, at], i) => `file '${f}'\nduration ${Math.max(.001, (frames[i + 1]?.[1] ?? Math.max(end, at + .5)) - at).toFixed(4)}`).join('\n')
  fs.writeFileSync(path.join(dir, 'list.txt'), list)
  execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', path.join(dir, 'list.txt'), '-vf', 'fps=30,scale=1440:800,format=yuv420p', '-c:v', 'libx264', '-crf', '22', '-movflags', '+faststart', path.join(out, 'page-blocks.mp4')])
  fs.rmSync(dir, { recursive: true })
  await browser.close()
}
main().catch(e => { console.error(e); process.exit(1) })
