// The pictures and the clip in ../renders, from index.html in a hidden browser. Needs Playwright, its
// headless Chromium and ffmpeg.
//   PLAYWRIGHT=<path to playwright> CHROMIUM=<path to chrome-headless-shell> node renders.cjs [clip]
const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), { execFileSync } = require('node:child_process')
const { chromium } = require(process.env.PLAYWRIGHT), out = path.join(__dirname, '../renders'), page = 'file://' + path.join(__dirname, 'index.html')
const main = async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM })
  const begin = async query => { const p = await browser.newPage({ viewport: { width: 1440, height: 800 } }); p.on('pageerror', e => { throw e }); await p.goto(page + query); await p.waitForTimeout(700); return p }
  const go = async (p, name, wait = 700) => { await p.locator('main-host nav, main-host aside').getByText(name, { exact: true }).first().click(); await p.waitForTimeout(wait) }
  const its = (p, x) => p.locator('.pages ' + x).first()
  const nav = (p, x, w = 600) => go(p, x, w), row = (p, id) => p.locator(`.decisions [data-row="${id}"] [data-f=title]`).click()
  // The three that were compared, side by side, with nothing, three things and forty using a decision.
  if (!process.argv.includes('clip')) for (const theme of ['midnight', 'fieldnotes']) {
    const sets = [['nothing', 'plain-words'], ['three', 'tiles-kept'], ['forty', 'big-buttons']], ways = [['', 'Chosen: the answer first'], ['&version=parts', 'Not chosen: part by part'], ['&version=drawing', 'Not chosen: a drawing']], shots = {}
    for (const [query] of ways) {
      const p = await browser.newPage({ viewport: { width: 1040, height: 2600 } }); await p.goto(`${page}?theme=${theme}&still${query}`); await p.waitForTimeout(700)
      for (const [name, id] of sets) { await nav(p, 'Decisions', 300); await row(p, id); await p.mouse.move(1, 2599); await p.waitForTimeout(250); const b = await p.locator('.decisions > article').boundingBox(); (shots[name] ??= []).push([(await p.screenshot({ clip: { x: b.x - 20, y: b.y + 40, width: b.width + 40, height: Math.min(b.height, name === 'nothing' ? 330 : 860) } })).toString('base64'), b.height]) }
      await p.close()
    }
    for (const [name] of sets) {
      const p = await browser.newPage({ viewport: { width: 2220, height: 400 } }), dark = theme === 'midnight'
      await p.setContent(`<body style="margin:0;padding:20px 0;display:grid;grid-template-columns:repeat(3,740px);font:600 20px system-ui;background:${dark ? '#101722' : '#f6f1e7'};color:${dark ? '#fff' : '#1f2421'}">${shots[name].map(([data, tall], n) => `<figure style="margin:0"><figcaption style="padding:0 20px 12px">${ways[n][1]}${tall > 900 ? ` (${Math.round(tall / 100) * 100} px tall, cut here)` : ''}</figcaption><img src="data:image/png;base64,${data}"></figure>`).join('')}`); await p.waitForTimeout(200)
      await p.screenshot({ path: path.join(out, `compare-${name}.${theme}.png`), fullPage: true }); await p.close()
    }
  }
  if (!process.argv.includes('clip')) for (const theme of ['midnight', 'fieldnotes']) {
    const p = await begin('?theme=' + theme + '&still'), shot = async name => { await p.waitForTimeout(400); await p.screenshot({ path: path.join(out, `${name}.${theme}.png`) }) }
    const rest = () => p.mouse.move(1435, 795)
    await nav(p, 'Decisions'); await rest(); await shot('01-decisions')
    await p.locator('.decisions input').fill('what did we say about mobile data'); await shot('02-found-in-your-own-words'); await p.locator('.decisions input').fill('')
    await p.locator('[data-dec-fold=drafts]').click(); await rest(); await shot('03-drafts-waiting'); await p.locator('[data-dec-fold=drafts]').click()
    await row(p, 'old-charts'); await rest(); await shot('04-kept')
    await p.locator('[data-do=change]').click(); await rest(); await shot('05-before-you-change-it'); await p.locator('[data-do=cancel]').click()
    await nav(p, 'Decisions'); await row(p, 'tiles-kept'); await p.locator('[data-peek]').click(); await rest(); await shot('06-a-rule-is-behind')
    await nav(p, 'Decisions'); await row(p, 'old-ipads'); await rest(); await shot('07-may-not-fit')
    await nav(p, 'Decisions'); await row(p, 'tide-times'); await rest(); await shot('08-two-that-disagree')
    await p.locator('[data-do=both]').click(); await rest(); await shot('26-one-wording-keeps-both'); await p.locator('[data-do=cancel]').click(); await nav(p, 'Decisions'); await row(p, 'tide-times')
    await p.locator('[data-holds=tide-times]').click(); await rest(); await shot('09-before-one-replaces-the-other'); await p.locator('[data-do=cancel]').click()
    await nav(p, 'Sea trial'); await rest(); await shot('10-quoted-in-a-page')
    await p.locator('[data-page-text]').getByText('Everybody notes').click({ clickCount: 3 }); await p.waitForTimeout(300); await p.locator('[data-dec-ask]').click(); await rest(); await shot('11-what-did-we-decide-about-this'); await p.keyboard.press('Escape')
    await nav(p, 'Harbor charts'); await p.evaluate(() => document.querySelector('[data-plan]').scrollIntoView()); await p.locator('[data-dec-follows=s1]').click(); await rest(); await shot('12-on-a-voyage'); await p.keyboard.press('Escape')
    await p.locator('[data-crew-rail=first-mate]').click(); await rest(); await shot('13-a-draft-where-you-said-it')
    await nav(p, 'Decisions'); await p.locator('[data-more]').click(); await p.getByText('Bring in a written record').click(); await rest(); await shot('14-bringing-a-record-in')
    await nav(p, 'Decisions'); await p.keyboard.press('Meta+k'); await p.waitForTimeout(300); await p.keyboard.type('what did we decide about mobile data'); await rest(); await shot('15-from-the-palette'); await p.keyboard.press('Escape'); await p.keyboard.press('Escape')
    await nav(p, 'Harbor charts'); await p.locator('.journey').getByText('Open', { exact: true }).last().click(); await p.waitForTimeout(400); await p.locator('.journey [type=radio]').first().click(); await rest(); await shot('16-answering-a-quiz')
    await p.locator('[data-sitting-action=answer]').click(); await p.waitForTimeout(500); await nav(p, 'Decisions'); await rest(); await shot('17-the-answer-has-arrived')
    for (const [id, name] of [['wifi-only', '20-broken'], ['two-gigabytes', '21-only-reported'], ['position-stays', '22-nobody-checks'], ['plain-words', '23-not-used'], ['big-buttons', '24-forty-things'], ['no-tracking', '25-partly-checked']]) { await nav(p, 'Decisions'); await row(p, id); await rest(); await shot(name) }
    await nav(p, 'Decisions'); await p.setViewportSize({ width: 390, height: 844 }); await p.waitForTimeout(300); await shot('18-narrow-list')
    await row(p, 'tiles-kept'); await shot('19-narrow-one')
    await p.close()
  }
  else {
    const p = await begin('?theme=midnight'), cdp = await p.context().newCDPSession(p), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'clip-')), frames = []
    await p.evaluate(() => { const c = document.createElement('div'); c.id = 'hand'; c.popover = 'manual'; c.innerHTML = '<svg width="22" height="22" viewBox="0 0 22 22"><path d="M3 2v15l4-4 3 6 3-1.500-3-6h6z" fill="#fff" stroke="#000"/></svg>'; c.style.cssText = 'position:fixed;inset:auto;margin:0;border:0;padding:0;background:none;pointer-events:none;overflow:visible;left:900px;top:500px'; document.body.append(c); c.showPopover()
      new MutationObserver(() => { c.hidePopover(); c.showPopover() }).observe(document.querySelector('main-host'), { childList: true }); addEventListener('pointermove', e => { c.style.left = e.clientX - 3 + 'px'; c.style.top = e.clientY - 2 + 'px' }, true) })
    cdp.on('Page.screencastFrame', f => { if (!fs.existsSync(dir)) return; const file = path.join(dir, frames.length + '.jpg'); fs.writeFileSync(file, Buffer.from(f.data, 'base64')); frames.push([file, f.metadata.timestamp]); void cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }) })
    let x = 900, y = 500
    const to = async (nx, ny) => { for (let i = 1; i <= 22; i++) { const k = i / 22, e = k * k * (3 - 2 * k); await p.mouse.move(x + (nx - x) * e, y + (ny - y) * e); await p.waitForTimeout(14) } x = nx; y = ny }
    const press = async (sel, wait = 700) => { const b = await (typeof sel === 'string' ? its(p, sel) : sel).boundingBox(); await to(b.x + Math.min(b.width / 2, 60), b.y + b.height / 2); await p.waitForTimeout(120); await p.mouse.down(); await p.mouse.up(); await p.waitForTimeout(wait) }
    const side = name => p.locator('main-host nav, main-host aside').getByText(name, { exact: true }).first(), menu = name => p.locator('dialog[data-db-panel]').getByText(name, { exact: true }).last()
    await go(p, 'Harbor charts', 500); await p.locator('.journey').getByText('Open', { exact: true }).last().click(); await p.waitForTimeout(500); await to(1320, 600)
    await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 92, everyNthFrame: 1 })
    await p.waitForTimeout(700)
    await press(p.locator('.journey [type=radio]').first(), 500); await press(p.locator('[data-sitting-action=answer]'), 700)
    await press(side('Decisions'), 1500)
    await press(p.locator('.decisions input'), 200); await p.keyboard.type('what did we say about old charts', { delay: 35 }); await p.waitForTimeout(700)
    await press(p.locator('.decisions [data-row=old-charts] [data-f=title]'), 1000)
    await press(p.locator('[data-do=change]'), 700)
    await p.keyboard.press('Meta+a'); await p.keyboard.type('Never hide an old chart. Say its age in days.', { delay: 30 }); await p.waitForTimeout(1300)
    await press(p.locator('[data-do=save]'), 1000)
    await p.waitForTimeout(500); await press(p.locator('[data-peek]').first(), 1200); await press(p.locator('[data-settle]'), 1000)
    await press(side('Sea trial'), 1000)
    await press(side('Decisions'), 500); await press(p.locator('.decisions [data-row=tide-times] [data-f=title]'), 1900)
    await press(p.locator('[data-do=both]'), 1500)
    await cdp.send('Page.stopScreencast')
    const end = Date.now() / 1000, list = frames.map(([f, at], i) => `file '${f}'\nduration ${Math.max(.001, (frames[i + 1]?.[1] ?? Math.max(end, at + .5)) - at).toFixed(4)}`).join('\n')
    fs.writeFileSync(path.join(dir, 'list.txt'), list)
    execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', path.join(dir, 'list.txt'), '-vf', 'fps=30,scale=1440:800,format=yuv420p', '-c:v', 'libx264', '-crf', '22', '-movflags', '+faststart', path.join(out, 'decisions.mp4')])
    console.log((frames.at(-1)[1] - frames[0][1]).toFixed(1) + ' s, ' + frames.length + ' frames')
    fs.rmSync(dir, { recursive: true })
  }
  await browser.close()
}
main().catch(e => { console.error(e); process.exit(1) })
