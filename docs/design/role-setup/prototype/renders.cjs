// The pictures and the clip in ../renders, from index.html in a hidden browser. Needs Playwright, its
// headless Chromium and ffmpeg.
//   PLAYWRIGHT=<path to playwright> CHROMIUM=<path to chrome-headless-shell> node renders.cjs [clip]
const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), { execFileSync } = require('node:child_process')
const { chromium } = require(process.env.PLAYWRIGHT || 'playwright'), out = path.join(__dirname, '../renders')
const main = async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM })
  const begin = async theme => { const p = await browser.newPage({ viewport: { width: 1440, height: 800 } }); p.on('pageerror', e => { throw e }); await p.goto('file://' + path.join(__dirname, 'index.html') + '?theme=' + theme); await p.waitForTimeout(1200); return p }
  const side = (p, name) => p.locator('nav [role=tree]').getByText(name, { exact: true }).first(), go = async (p, name) => { await side(p, name).click(); await p.waitForTimeout(600) }
  const plan = p => p.evaluate(() => document.querySelector('[data-plan]').scrollIntoView())
  if (!process.argv.includes('clip')) for (const theme of ['midnight', 'fieldnotes']) {
    const p = await begin(theme), shot = async name => { await p.waitForTimeout(400); await p.screenshot({ path: path.join(out, `${name}.${theme}.png`) }) }, rest = () => p.mouse.move(1435, 795)
    await go(p, 'Harbor charts'); await plan(p); await rest(); await shot('05-on-the-plan')
    await p.evaluate(() => document.querySelector('[data-role-pull]').scrollIntoView({ block: 'end' })); await shot('06-on-a-pull-request')
    await p.locator('[data-strip=changes]').click(); await plan(p); await rest(); await shot('07-the-work-changed')
    await p.locator('[data-strip=stuck]').click(); await rest(); await shot('08-it-cant-start')
    await go(p, 'Home'); await rest(); await shot('10-home-says-so')
    await p.locator('[data-strip=over]').click(); await p.waitForTimeout(1200)
    if (theme === 'fieldnotes') { await p.goto('file://' + path.join(__dirname, 'index.html') + '?theme=' + theme); await p.waitForTimeout(1200) }
    await p.locator('[data-strip=found]').click(); await go(p, 'Harbor charts'); await p.locator('[data-ask-does=talk]').first().click(); await p.waitForTimeout(700); await rest(); await shot('09-in-the-conversation')
    await p.locator('[data-role-open]').click(); await p.waitForTimeout(600); await rest(); await shot('01-the-role-page')
    await p.locator('[data-does=files]').first().click(); await rest(); await shot('02-which-files'); await p.keyboard.press('Escape')
    await p.locator('[data-does=rows]').click(); await p.locator('[data-does=open][data-trait=species]').click(); await p.locator('[data-does=runs]').first().click(); await p.evaluate(() => document.querySelector('[data-role-steps]').scrollIntoView()); await rest(); await shot('03-what-it-would-have-run-on')
    await go(p, 'New crew member'); await rest(); await shot('04-a-new-crew-member')
    await go(p, 'Inspector'); await p.locator('[data-role-open]').click(); await p.setViewportSize({ width: 390, height: 800 }); await p.waitForTimeout(400); await p.evaluate(() => { for (let x = document.querySelector('[data-role]'); x; x = x.parentElement) x.scrollTop = 0 }); await p.mouse.move(385, 795); await shot('11-narrow')
    await p.close()
  }
  else {
    const p = await begin('midnight'), cdp = await p.context().newCDPSession(p), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'clip-')), frames = []
    await p.evaluate(() => { const c = document.createElement('div'); c.popover = 'manual'; c.innerHTML = '<svg width="22" height="22" viewBox="0 0 22 22"><path d="M3 2v15l4-4 3 6 3-1.500-3-6h6z" fill="#fff" stroke="#000"/></svg>'; c.style.cssText = 'position:fixed;inset:auto;margin:0;border:0;padding:0;background:none;pointer-events:none;overflow:visible;left:900px;top:500px'; document.body.append(c); c.showPopover()
      new MutationObserver(() => { c.hidePopover(); c.showPopover() }).observe(document.querySelector('main-host'), { childList: true }); addEventListener('pointermove', e => { c.style.left = e.clientX - 3 + 'px'; c.style.top = e.clientY - 2 + 'px' }, true) })
    cdp.on('Page.screencastFrame', f => { const file = path.join(dir, frames.length + '.jpg'); fs.writeFileSync(file, Buffer.from(f.data, 'base64')); frames.push([file, f.metadata.timestamp]); void cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }) })
    let x = 900, y = 500
    const to = async (nx, ny) => { for (let i = 1; i <= 20; i++) { const k = i / 20, e = k * k * (3 - 2 * k); await p.mouse.move(x + (nx - x) * e, y + (ny - y) * e); await p.waitForTimeout(13) } x = nx; y = ny }
    const press = async (sel, wait = 600) => { const l = (typeof sel === 'string' ? p.locator(sel) : sel).first(), b = await l.boundingBox(); await to(b.x + Math.min(b.width / 2, 50), b.y + Math.min(b.height / 2, 14)); await p.waitForTimeout(100); await p.mouse.down(); await p.mouse.up(); await p.waitForTimeout(wait) }
    await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 92, everyNthFrame: 1 })
    await p.waitForTimeout(400)
    await press(side(p, 'New crew member'), 900)
    for (let i = 0; i < 2; i++) await press('[data-does=reroll]', 450)
    await press('[data-does=open][data-trait=species]', 700); await press('[data-does=pick][data-trait=puffin]', 700); await press('[data-does=shut]', 300)
    await press('[data-does=on][data-trait=headwear]', 400)
    await press('[data-role-starts] button >> nth=3', 1100)
    await press('[data-does=files]', 700); await press('[data-area="design/"]', 700); await p.keyboard.press('Escape'); await p.waitForTimeout(500)
    await press('[data-does=runs]', 1100); await press('[data-does=turn]', 700)
    await press(side(p, 'Harbor charts'), 500); await p.evaluate(() => document.querySelector('[data-plan]').scrollIntoView({ behavior: 'smooth' })); await p.waitForTimeout(700)
    await press('[data-strip=finish]', 500); await p.evaluate(() => document.querySelector('[data-role-pull]').scrollIntoView({ behavior: 'smooth', block: 'end' })); await p.waitForTimeout(1600)
    await p.evaluate(() => document.querySelector('[data-plan]').scrollIntoView({ behavior: 'smooth' })); await p.waitForTimeout(500)
    await press('[data-strip=found]', 1300); await press('[data-ask-does=talk]', 1500)
    await cdp.send('Page.stopScreencast')
    const end = Date.now() / 1000, list = frames.map(([f, at], i) => `file '${f}'\nduration ${Math.max(.001, (frames[i + 1]?.[1] ?? Math.max(end, at + .5)) - at).toFixed(4)}`).join('\n')
    fs.writeFileSync(path.join(dir, 'list.txt'), list)
    execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', path.join(dir, 'list.txt'), '-vf', 'fps=30,scale=1440:800,format=yuv420p', '-c:v', 'libx264', '-crf', '22', '-movflags', '+faststart', path.join(out, 'role-setup.mp4')])
    console.log((frames.at(-1)[1] - frames[0][1]).toFixed(1) + ' s, ' + frames.length + ' frames')
    await browser.close()
    return fs.rmSync(dir, { recursive: true })
  }
  await browser.close()
}
main().catch(e => { console.error(e); process.exit(1) })
