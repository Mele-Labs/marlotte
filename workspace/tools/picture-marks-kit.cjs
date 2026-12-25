// Development only. What the two scripts that press on pictures share (picture-marks-press.cjs, picture-results-press.cjs):
// a conversation with First mate and Builder as stand-ins, who say nothing, and a hand that draws. Nothing is sent anywhere.
const fs = require('node:fs'), path = require('node:path')
const { open, crew, crewRole } = require('./mission-press.cjs')
const theirs = { ...crew, roles: crew.roles.map(r => r.name === 'first-mate' ? { ...r, own: true, status: 'idle', thread: [{ kind: 'role', text: 'Here it is.', at: r.since }] } : r).concat(crewRole('builder', 'Builder', 'idle', { own: true, running: true })) }
const standIn = () => {
  const p = window.__press, own = window.offlineVoyage.crew.own, page = own.page, m = p.mate
  const builder = p.builder = { ...m, name: 'builder', title: 'Builder', order: [], items: [] }
  own.page = name => name === 'builder' ? Promise.resolve(structuredClone(builder)) : page(name)
  p.files = []
  own.draft.picture = async src => { if (p.unkept) return false; p.files.push(src); return String(p.files.length).padStart(64, '0') }
  own.act = async r => {
    p.own.push(r)
    if (p.refuse) return { ok: false, refused: 'unsaved' }
    if (r.action !== 'send') return { ok: true }
    const m = r.role === 'builder' ? builder : p.mate
    const id = 'n' + (m.items.length + 1)
    m.items.push({ id, at: new Date().toISOString(), rev: ++m.rev, kind: 'you', text: r.text, pictures: r.pictures.map(x => x.name), about: r.about, images: r.pictures.map(x => p.files[+x.file - 1]) })
    m.order.push(id); m.rev++; p.tell('own')
    return { ok: true, id }
  }
}

// `first` opens it: First mate's own page, unless something else is.
async function start(browser, { width, theme, own, first, ...more }) {
  const { page, context } = await open(browser, { width, height: width < 500 ? 844 : 900, theme, crew: theirs, own, ...more })
  await page.evaluate(standIn)
  if (first) await first(page)
  else {
    await page.locator('#home-crew-first-mate').click(); await page.locator('[data-home-whole]').click()
    await page.waitForFunction(() => document.activeElement?.closest('section.crew [data-own-box]'))
  }
  const at = `${width} ${theme}`, layer = page.locator('[data-mark-picture]'), canvas = layer.locator('canvas'), line = layer.locator('textarea'), box = page.locator('[data-own=first-mate] [data-own-box]')
  return { page, context, at, layer, canvas, line, box, thumbs: box.locator('[data-own-piece=picture]'), said: page.locator('[data-own=first-mate] [data-own-item=you] [data-own-picture-open]'),
    act: what => layer.locator(`[data-mark-act=${what}]`), rest: (ms = 350) => page.waitForTimeout(ms), sent: () => page.evaluate(() => window.__press.own.filter(r => r.action === 'send')),
    shot: name => process.argv[2] && page.screenshot({ path: path.join(process.argv[2], `${width}-${theme}-${name}.png`) }),
    // A ring by hand, from its middle and its size, as parts of the picture.
    async ring(x, y, rx, ry) {
      const b = await canvas.boundingBox()
      for (let n = 0; n <= 34; n++) { const a = -2 + n / 32 * 6.5, wob = 1 + .04 * Math.sin(n * 1.7); await page.mouse.move(b.x + b.width * (x + rx * wob * Math.cos(a)), b.y + b.height * (y + ry * wob * Math.sin(a))); if (!n) await page.mouse.down() }
      await page.mouse.up()
    } }
  }
// How much of a picture is the pen's own color.
const pink = (page, src) => page.evaluate(async src => { const i = new Image(); i.src = src; await i.decode(); const c = document.createElement('canvas'); c.width = i.naturalWidth; c.height = i.naturalHeight; const x = c.getContext('2d'); x.drawImage(i, 0, 0); const d = x.getImageData(0, 0, c.width, c.height).data; let n = 0; for (let k = 0; k < d.length; k += 4) if (d[k] > 240 && Math.abs(d[k + 1] - 46) < 14 && Math.abs(d[k + 2] - 116) < 14) n++; return [n, c.width, c.height] }, src)
// Fingers: each call says where all that are down are, as parts of the picture as it was when this began.
async function fingers(s) {
  const cdp = await s.context.newCDPSession(s.page)
  await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 2 })
  const b = await s.canvas.boundingBox()
  return (type, ...all) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: all.map(([x, y], id) => ({ x: b.x + b.width * x, y: b.y + b.height * y, id })) })
}
if (process.argv[2]) fs.mkdirSync(process.argv[2], { recursive: true })
module.exports = { theirs, start, pink, fingers }
