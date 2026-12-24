'use strict'
// The small window between pressing Marlotte's icon and its own window: that it is opening, what it waits for when that
// takes long, and, when it can't open, why, with Try again and Quit. Only the installed app has one.
//
// A folder that is refused has a plain box instead (main.cjs): a window would have Chromium write its own files somewhere.
// It shows only while Marlotte is the app in front. If the person has gone to another one, it waits until they are back.
// The folder is checked before any of this: until that is done nothing may be written, so there can be no window yet.
const fs = require('node:fs'), path = require('node:path')
const SOON = 2000, LONG = 30_000
const WAITS = {
  before: 'Waiting for the last Marlotte to finish.',
  copy: 'Making a copy of your work before it opens.',
  engine: 'Waiting for the Engine, which keeps your work, to start.',
  crew: 'Waiting for the Engine to answer about your crew.',
  window: 'Your work is ready. Waiting for the window.',
}
const STILL = 'What you wrote is still on this Mac.'

// What the next start does with a build that didn't open the first time (`ahead` in marlotte-update), whoever presses what.
const GOES = {
  back: { title: 'The update didn’t open', then: 'goes back to the earlier version', again: 'Go back to the earlier version', going: 'Going back to the earlier version' },
  return: { title: 'The earlier version didn’t open', then: 'changes to the newer version', again: 'Use the newer version', going: 'Changing to the newer version' },
}

/** What a failure is to a person: a title, one sentence, what goes behind the fold, and what the button does. */
function words(error, log, goes) {
  const reason = String(error?.message ?? error), more = [reason, goes && error?.detail, log && 'Marlotte’s log: ' + log].filter(Boolean).join('\n\n')
  if (goes) {
    const { then, ...said } = GOES[goes]
    return { ...said, text: `Your work is safe on this Mac. If you quit, Marlotte still ${then}, and may open it by itself.`, more }
  }
  return { again: 'Try again', going: 'Trying again', ...why(error, log, more) }
}
/** The same for a plain box, which has no fold. */
function box(error, reason, goes) {
  const { title, text, more, again } = words(error, undefined, goes)
  return goes ? { message: title, detail: text + '\n\n' + more, again } : { message: error?.detail ? title : 'Marlotte couldn’t open', detail: error?.detail ?? reason, again }
}
function why(error, log, more) {
  // The folder's own refusals say what to do, with the path they are about.
  if (error?.detail) return { title: error.message, text: error.detail, more: log && 'Marlotte’s log: ' + log }
  if (error?.slow) return { title: 'Marlotte took too long to open', text: `The Engine didn’t answer in time, so Marlotte stopped waiting. ${STILL} If your Mac is busy, let that finish before you try again.`, more }
  if (error?.plain) return { title: 'Marlotte couldn’t open', text: error.plain, more }
  return { title: 'Marlotte couldn’t open', text: `Something stopped it on the way. ${STILL} If it happens again, restart your Mac.`, more }
}

const THEMES = {
  midnight: '--window:#0d141c;--ink:#e3e9ee;--ink-2:#a4b6c4;--divider:#293847;--primary:#86cbbb;--on:#0d141c;--edge:#617382;--focus:#8fa2f7;--sail:#f8e8d1;--sea:#65c5bc;color-scheme:dark',
  fieldnotes: '--window:#efeae0;--ink:#1f2421;--ink-2:#4c544f;--divider:#d6cec0;--primary:#2e5a44;--on:#fff;--edge:#82857d;--focus:#586fd5;--sail:#1f3a4a;--sea:#2e7a72;color-scheme:light',
}
// The icon's own sail and sea. The boat rides a little; with Reduce Motion it lies still.
const page = theme => `<!doctype html><html lang="en"><meta charset="utf-8"><title>Opening Marlotte</title><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<style>:root{${THEMES[theme]}}*{box-sizing:border-box}html{overflow:hidden}
body{margin:0;display:grid;justify-items:center;padding:30px 32px 26px;font:13px/1.45 -apple-system,system-ui,sans-serif;text-align:center;background:var(--window);color:var(--ink);cursor:default;user-select:none;-webkit-app-region:drag}
main{max-width:356px}svg{display:block;width:56px;height:46px;margin:0 auto 14px}
h1{font-size:15px;line-height:20px;font-weight:600;margin:0}p{margin:6px 0 0;min-height:19px;color:var(--ink-2)}
#sail{fill:var(--sail);transform-origin:140px 178px}#sea{fill:var(--sea)}
@media (prefers-reduced-motion:no-preference){.going #sail{animation:ride 2.8s ease-in-out infinite alternate}.going #sea{animation:swell 2.8s ease-in-out infinite alternate}
@keyframes ride{from{transform:rotate(-4deg) translateY(2px)}to{transform:rotate(4deg) translateY(-3px)}}@keyframes swell{from{transform:translateX(-7px)}to{transform:translateX(7px)}}}
details{margin-top:12px;text-align:left;-webkit-app-region:no-drag}summary{width:max-content;margin:0 auto;padding:2px 6px;border-radius:4px;color:var(--ink-2)}
pre{max-height:132px;overflow:auto;margin:8px 0 0;padding:8px 10px;border:1px solid var(--divider);border-radius:6px;font:11px/1.5 ui-monospace,Menlo,monospace;white-space:pre-wrap;overflow-wrap:anywhere;user-select:text;cursor:text}
.copy{display:block;height:24px;min-width:0;margin:8px 0 0 auto;padding:0 10px}
nav{display:flex;justify-content:center;gap:8px;margin-top:18px;-webkit-app-region:no-drag}button{font:inherit;min-width:88px;height:30px;padding:0 14px;border-radius:6px;border:1px solid var(--edge);background:transparent;color:var(--ink)}
button.first{border-color:transparent;background:var(--primary);color:var(--on);font-weight:600}button:active{translate:0 1px}:focus-visible{outline:2px solid var(--focus);outline-offset:2px}main:focus-visible{outline:0}[hidden]{display:none}</style>
<main class="going" role="group" aria-labelledby="what" aria-describedby="why" tabindex="-1" autofocus>
<svg viewBox="0 0 281 228" aria-hidden="true"><path id="sail" d="M157 25C152 64 147 104 134 148C104 138 68 146 15 177C64 128 111 75 157 25ZM238 16C229 55 226 100 238 136C242 146 247 151 256 154C230 163 198 154 190 130C173 132 158 139 143 150C160 100 188 52 238 16Z"/><path id="sea" d="M34 201C62 171 100 158 146 167C184 175 214 192 266 174C230 208 192 210 146 193C108 180 72 181 34 201Z"/></svg>
<h1 id="what">Opening Marlotte</h1><p id="why" role="status"></p><details hidden><summary>Details</summary><pre tabindex="0"></pre><button class="copy">Copy</button></details>
<nav hidden><button value="quit">Quit</button><button class="first" value="again">Try again</button></nav></main></html>`

/** The look the app had last. Only read, as nothing may be written in the profile yet. */
function shownIn(root) {
  try {
    const { application, device } = JSON.parse(fs.readFileSync(path.join(root, 'preferences/current'), 'utf8'))
    return Object.keys(THEMES).find(theme => theme === (device.theme ?? application.theme)) ?? 'midnight'
  } catch { return 'midnight' }
}

/**
 * `leave()` stops what has been started, and is done once nothing of it runs. `root` is the profile's folder. `now` shows the
 * window at once, for the app that Try again opened. `goes` is what the next start does if this one fails (GOES).
 */
function opening({ silent, root, now = false, leave, goes }) {
  const { app, BrowserWindow, Menu } = require('electron'), began = now ? Date.now() - SOON : performance.timeOrigin, theme = shownIn(root)
  let win, loaded, wanted = false, over = false, left = false, first = async () => {}, waits = '', long = false, failing = false
  const run = code => win && loaded.then(() => win?.webContents.executeJavaScript(code)).catch(() => {})
  // With what it waits for comes a way out that can be seen.
  const tell = () => { if (long && !failing && !left) void run(`(${wait})(${JSON.stringify(waits)})`)?.then(pressed => { if (pressed) app.quit() }) }
  function make() {
    if (win) return
    win = new BrowserWindow({ width: 420, height: 210, useContentSize: true, title: 'Opening Marlotte', titleBarStyle: 'hidden', show: false, minimizable: false, maximizable: false, resizable: false, fullscreenable: false,
      backgroundColor: /#\w+/.exec(THEMES[theme])[0], webPreferences: { sandbox: true, contextIsolation: true, partition: 'opening', enablePreferredSizeMode: true } })
    // As tall as what it says, also with the fold open. It can still be told once the window has gone.
    win.webContents.on('preferred-size-changed', (_, { height }) => { if (height > 100 && win && !win.isDestroyed()) win.setContentSize(420, Math.min(height, 700)) })
    win.setWindowButtonVisibility(false)
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
    win.webContents.on('will-navigate', e => e.preventDefault())
    // Its own close is a quit, as nothing else is open.
    win.on('close', e => { e.preventDefault(); app.quit() })
    loaded = win.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(page(theme)))
    tell()
    if (left) finishing()
  }
  const finishing = () => run(`(${finish})(${JSON.stringify(goes ? `Then it ${GOES[goes].then}, and may open it by itself.` : '')})`)
  const front = () => { if (wanted && win && !silent && !win.isVisible() && app.isActive()) win.show() }
  const reveal = () => { make(); wanted = true; void loaded.then(front) }
  const gone = () => { wanted = false; win?.destroy(); win = undefined }
  const soon = setTimeout(reveal, Math.max(0, began + SOON - Date.now())), later = setTimeout(() => { long = true; tell() }, Math.max(0, began + LONG - Date.now()))
  const stop = () => first().then(leave).catch(() => {})
  const none = () => {}, still = () => { clearTimeout(soon); clearTimeout(later) }
  // Quit at any moment before the window is up. It never leaves the Engine behind, and says so when that takes long.
  const quit = e => {
    e.preventDefault()
    if (left) return
    left = true
    clearTimeout(later)
    void finishing()
    void stop().then(() => app.exit(0))
  }
  app.on('window-all-closed', none)
  app.on('before-quit', quit)
  app.on('did-become-active', front)
  Menu.setApplicationMenu(Menu.buildFromTemplate([{ label: app.name, submenu: [{ role: 'quit' }] }, { label: 'Edit', submenu: [{ role: 'copy' }, { role: 'selectAll' }] }]))
  const end = () => { over = true; still(); app.off('window-all-closed', none); app.off('before-quit', quit); app.off('did-become-active', front) }
  return {
    /** Whether the person has quit it, and whether the app's own window has taken over. */
    get left() { return left },
    get over() { return over },
    /** What is waited for now. `before` is what has to end before the rest, on a quit or a failure from here on. */
    waits(what, before = first) { waits = WAITS[what]; first = before; tell() },
    /** Puts Marlotte's own window up. When the person has gone to another app meanwhile, as after an update that waited, it
     *  lies below every other window until they come back to Marlotte. */
    show(win) {
      if (over || now || app.isActive()) return win.show()
      win.setAlwaysOnTop(true, 'normal', -1)
      app.once('did-become-active', () => { if (!win.isDestroyed()) win.setAlwaysOnTop(false) })
      win.showInactive()
    },
    /** Marlotte's own window is on screen. */
    up() { end(); gone() },
    /** Says why, and is true for Try again. Whatever was started has ended by then, so a new try finds nothing in its way. */
    async failed(error, log) {
      if (left) return new Promise(none)
      still(); failing = true
      const { title, ...said } = words(error, log, goes)
      make()
      const answer = run(`(${ask})(${JSON.stringify({ title, ...said })})`)
      win?.setTitle(title)
      reveal()
      if (!silent && !app.isActive()) app.dock?.bounce('informational')
      const pressed = silent ? 'quit' : await answer
      if (left || !pressed) return new Promise(none)
      left = true
      if (pressed === 'quit') void finishing()
      await stop()
      return pressed === 'again'
    },
  }
}
// These three run in the page.
function finish(text) {
  const $ = at => document.querySelector(at)
  $('main').className = 'going'
  $('#what').textContent = 'Finishing before it quits'
  $('#why').textContent = text
  $('details').hidden = $('nav').hidden = true
}
function wait(text) {
  const $ = at => document.querySelector(at), quit = $('[value=quit]')
  $('#why').textContent = text
  $('nav').hidden = false
  $('.first').hidden = true
  return new Promise(go => { quit.onclick = () => { quit.disabled = true; go(true) } })
}
function ask({ title, text, more, again, going }) {
  const $ = at => document.querySelector(at)
  $('main').className = ''
  $('main').setAttribute('role', 'alertdialog')
  $('#what').textContent = title
  $('#why').textContent = text
  $('details').hidden = !more
  $('pre').textContent = more ?? ''
  $('nav').hidden = $('.first').hidden = false
  $('.first').textContent = again
  $('.first').focus()
  $('.copy').onclick = () => {
    getSelection().selectAllChildren($('pre'))
    if (document.execCommand('copy')) $('.copy').textContent = 'Copied'
    getSelection().removeAllRanges()
  }
  return new Promise(go => {
    const pick = value => {
      if (value === 'again') {
        $('main').className = 'going'
        $('#what').textContent = going
        $('#why').textContent = ''
        $('details').hidden = $('nav').hidden = true
      }
      go(value)
    }
    for (const b of document.querySelectorAll('nav button')) b.onclick = () => pick(b.value)
    addEventListener('keydown', e => { if (e.key === 'Escape') pick('quit') })
  })
}
module.exports = { opening, words, box, page, WAITS }
