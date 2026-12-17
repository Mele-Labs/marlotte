'use strict'
const { WebContentsView, session } = require('electron'),
  assert = require('node:assert/strict')
const { randomUUID } = require('node:crypto')
const types = new Map([
  ['text/html', 'mainFrame'],
  ['text/javascript', 'script'],
  ['text/css', 'stylesheet'],
  ['image/png', 'image'],
  ['image/jpeg', 'image'],
  ['image/webp', 'image'],
])
function policy(origin, item) {
  const map = new Map()
  if (item.kind === 'image') {
    assert.equal(item.files.length, 1)
    const f = item.files[0]
    assert.equal(types.get(f.type), 'image')
    map.set(origin + '/image', { type: f.type, bytes: f.bytes })
    map.set(origin + '/index.html', {
      type: 'text/html',
      bytes: Buffer.from(
        '<!doctype html><title>Capture</title><img src="image" width="100%" alt="Captured evidence">',
      ),
    })
  } else {
    assert.equal(item.kind, 'interactive')
    const names = new Set()
    for (const f of item.files) {
      assert(/^[a-zA-Z0-9_-]+(?:\.[a-zA-Z0-9_-]+)*$/.test(f.name))
      assert(!names.has(f.name.toLowerCase()))
      names.add(f.name.toLowerCase())
      assert(types.has(f.type))
      assert(f.type !== 'text/html' || f.name === 'index.html')
      map.set(origin + '/' + f.name, { type: f.type, bytes: f.bytes })
    }
    assert.equal(map.get(origin + '/index.html')?.type, 'text/html')
  }
  return map
}
// Content box of the open preview dialog below its header, in CSS pixels.
const MEASURE = `(() => {
  const d = document.querySelector('dialog.inspection[open]'), t = d && d.querySelector(':scope > div')
  if (!t) return null
  const a = d.getBoundingClientRect(), b = t.getBoundingClientRect(), s = getComputedStyle(d)
  const p = parseFloat(s.paddingLeft) + parseFloat(s.borderLeftWidth), g = parseFloat(s.paddingTop)
  return [a.left + p, b.bottom + g, a.width - 2 * p, a.bottom - p - b.bottom - g]
})()`
async function mount(item, notify, parent) {
  const id = randomUUID(),
    origin = 'artifact://a' + id,
    entry = origin + '/index.html'
  const map = policy(origin, item)
  const ses = session.fromPartition('view-' + id, { cache: false })
  const csp =
    "sandbox allow-scripts; default-src 'none'; script-src " +
    origin +
    '; style-src ' +
    origin +
    '; img-src ' +
    origin +
    "; frame-ancestors 'none'; form-action 'none'; base-uri 'none'; connect-src 'none'; object-src 'none'; worker-src 'none'; frame-src 'none'"
  let dead = false,
    loaded = false,
    count = 0
  const denied = {}
  const deny = (k) => {
    denied[k] = (denied[k] || 0) + 1
  }
  ses.setPermissionRequestHandler((w, p, cb) => {
    deny('permission')
    cb(false)
  })
  ses.setPermissionCheckHandler(() => false)
  ses.setDevicePermissionHandler(() => false)
  ses.on('will-download', (e) => {
    deny('download')
    e.preventDefault()
  })
  ses.webRequest.onBeforeRequest((r, cb) => {
    const file = map.get(r.url)
    const allowed =
      !dead &&
      ++count <= 192 &&
      r.method === 'GET' &&
      file &&
      types.get(file.type) === r.resourceType &&
      !(loaded && r.resourceType === 'mainFrame')
    if (!allowed) deny('request')
    cb({ cancel: !allowed })
  })
  ses.protocol.handle('artifact', (req) => {
    const f = map.get(req.url)
    if (dead || req.method !== 'GET' || !f) return new Response(null, { status: 403 })
    return new Response(f.bytes, {
      headers: {
        'Content-Type': f.type,
        'Content-Security-Policy': csp,
        'Cache-Control': 'no-store',
        'Referrer-Policy': 'no-referrer',
        'X-Content-Type-Options': 'nosniff',
        'Permissions-Policy':
          'camera=(), microphone=(), geolocation=(), fullscreen=(), usb=(), display-capture=()',
      },
    })
  })
  const prefs = {
    session: ses,
    sandbox: true,
    nodeIntegration: false,
    nodeIntegrationInSubFrames: false,
    contextIsolation: true,
    webSecurity: true,
    webviewTag: false,
    devTools: false,
    disableDialogs: true,
    spellcheck: false,
    backgroundThrottling: false,
  }
  assert(parent && !parent.isDestroyed())
  const win = new WebContentsView({ webPreferences: prefs })
  // The player sits inside the host's open preview dialog, below its header,
  // so a wrapped title, larger text or zoom never puts the native view over
  // the header or Close. Measure the host rather than assume its layout.
  let bounds
  async function resize() {
    const r = await parent.webContents.executeJavaScript(MEASURE).catch(() => null)
    if (dead || parent.isDestroyed()) return
    const z = parent.webContents.getZoomFactor()
    const [w, h] = parent.getContentSize()
    if (!Array.isArray(r) || r.length !== 4 || !r.every(Number.isFinite)) return
    const x = Math.ceil(r[0] * z), y = Math.ceil(r[1] * z)
    const next = { x, y, width: Math.max(0, Math.min(w - x, Math.floor(r[2] * z))), height: Math.max(0, Math.min(h - y, Math.floor(r[3] * z))) }
    if (bounds && ['x', 'y', 'width', 'height'].every((k) => bounds[k] === next[k])) return
    bounds = next
    win.setBounds(next)
  }
  await resize()
  if (!bounds) {
    dead = true
    ses.protocol.unhandle('artifact')
    win.webContents.close()
    throw Error('preview dialog is not open')
  }
  parent.contentView.addChildView(win)
  parent.on('resize', resize)
  // Title wrap and text size change without a window resize.
  const watch = setInterval(resize, 250)
  const wc = win.webContents
  wc.setAudioMuted(true)
  wc.setWindowOpenHandler(() => {
    deny('popup')
    return { action: 'deny' }
  })
  for (const event of [
    'will-attach-webview',
    'will-navigate',
    'will-frame-navigate',
    'will-redirect',
  ])
    wc.on(event, (e) => {
      deny(event)
      e.preventDefault()
    })
  const close = (reason) => {
    if (dead) return
    dead = true
    clearTimeout(timer)
    clearInterval(watch)
    map.clear()
    ses.protocol.unhandle('artifact')
    ses.webRequest.onBeforeRequest((r, cb) => cb({ cancel: true }))
    parent.removeListener('resize', resize)
    if (!parent.isDestroyed()) parent.contentView.removeChildView(win)
    if (!wc.isDestroyed()) wc.close({ waitForBeforeUnload: false })

    notify(reason)
  }
  const timer = setTimeout(() => close('expired'), 15000)
  wc.on('before-input-event', (e, input) => {
    if (input.key === 'Escape') {
      e.preventDefault()
      close('closed')
    }
  })
  wc.on('render-process-gone', () => close('crashed'))
  wc.on('unresponsive', () => close('unresponsive'))
  wc.on('destroyed', () => close('closed'))
  try {
    await wc.loadURL(entry)
    loaded = true
    assert.equal(wc.getURL(), entry)
    return { wc, origin, denied, close: () => close('closed') }
  } catch (e) {
    close('failed')
    throw e
  }
}
module.exports = { mount, policy }
