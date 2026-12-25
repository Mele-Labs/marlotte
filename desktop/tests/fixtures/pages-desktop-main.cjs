'use strict'
// The hidden entry of a staged desktop, for tests/pages-desktop.cjs. It supplies the crew bridge
// that a packaged build pins, never shows or activates a window, and then runs the real main.
// Each line on stdin is one step for the page; each line on stdout is its outcome.
const { app, BrowserWindow, dialog, ipcMain, Menu } = require('electron')
const { createHash } = require('node:crypto')
const fs = require('node:fs'), path = require('node:path')
const sleep = require('node:timers/promises').setTimeout
const { journal } = require('./package.json').buildPlan
const sha = bytes => createHash('sha256').update(bytes).digest('hex')
const fail = error => { console.error(error); app.exit(1) }
process.on('uncaughtException', fail)
process.on('unhandledRejection', fail)
// The runner is gone, so nobody would stop this one.
process.stdin.on('end', () => app.exit(1))
app.setActivationPolicy('prohibited')
// A sealed bundle carries its own pins, and main supplies them.
if (require('./crew-pins.cjs') === null) require('./crew-runtime.cjs').supplyOffline({
  bridgeDigest: sha(fs.readFileSync(path.join(process.resourcesPath, 'crew_bridge.node'))),
  journalDigest: sha(JSON.stringify(journal)), launcherDigest: sha(fs.readFileSync(journal.crew.claude)),
})
const say = x => process.stdout.write('@' + JSON.stringify(x) + '\n')
// A native question is recorded and answered here, never shown.
const questions = []
let answer = 0 // a button, or 'last' for whichever one goes ahead
dialog.recorded = true
dialog.showMessageBox = async (...args) => {
  const { message, buttons } = args.at(-1)
  questions.push(message)
  return { response: answer === 'last' ? buttons.length - 1 : answer }
}
let folder
const tools = {}
dialog.showOpenDialog = async () => ({ canceled: !folder, filePaths: folder ? [folder] : [] })
// A menu that main would pop up is held here, as it would draw over whatever is on the screen.
let popped
Menu.prototype.popup = function () { popped = this }
// For a while, each read the page makes of the journal is overtaken by another before it is answered.
let racing = 0, raced = 0
const handle = ipcMain.handle.bind(ipcMain)
ipcMain.handle = (key, fn) => handle(key, key !== 'operator-read' ? fn : async (event, ...args) => {
  const out = await fn(event, ...args)
  if (Date.now() < racing) { raced++; event.sender.send('voyage-changed'); await sleep(150) }
  return out
})
app.once('browser-window-created', (_, win) => {
  win.show = win.focus = () => {}
  const wc = win.webContents
  const evaluate = text => wc.executeJavaScript(text)
  // An element in a few words.
  const WHAT = String.raw`(x => { const near = x?.closest?.('li, button, a, [role=menuitem]') ?? x; return near ? near.tagName.toLowerCase() + Object.keys(near.dataset).map(k => ' ' + k).join('') + ' "' + near.textContent.replace(/\s+/g, ' ').trim().slice(0, 60) + '"' : 'nothing' })`
  let aimed
  const steps = {
    evaluate,
    // Something that arrives between the look and the press can move the control away. A person would aim again, so the page
    // drops a press that began elsewhere, and it is aimed anew. One that began on the control is never repeated: what the app
    // makes of it counts. After three misses it is pressed as it is, for a control that something covers. Where a hidden place has the same, it is the one on show.
    async click(selector) {
      for (let left = 3; left >= 0; left--) {
        const at = await evaluate(`(() => { const all = [...document.querySelectorAll(${JSON.stringify(selector)})], e = all.find(e => e.getClientRects().length) ?? all[0], what = ${WHAT}; e.scrollIntoView({ block: 'nearest' })
          const r = e.getBoundingClientRect(), over = new AbortController(), aim = {}
          window.__aim?.over.abort(); window.__aim = { aim, over }
          const hear = ev => {
            if (!aim.on) { aim.on = what(ev.target); aim.missed = !e.contains(ev.target); if (!aim.missed || !${left}) { aim.done = true; return over.abort() } }
            ev.preventDefault(); ev.stopImmediatePropagation()
            // Its click, if there is one, comes before any timer.
            if (ev.type === 'mouseup') setTimeout(() => { aim.done = true; over.abort() })
          }
          for (const type of ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click']) window.addEventListener(type, hear, { capture: true, signal: over.signal })
          return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) } })()`)
        aimed = { selector, ...at, on: 'the page never heard it' }
        for (const type of ['mouseDown', 'mouseUp']) wc.sendInputEvent({ type, ...at, button: 'left', clickCount: 1 })
        // The press may close the page, or hold it up with a question.
        const heard = evaluate(`new Promise(go => { let n = 0; const look = () => window.__aim?.aim.done || n++ > 80 ? go(window.__aim?.aim) : setTimeout(look, 10); look() })`).catch(() => {})
        const { on, missed } = await Promise.race([heard, sleep(1500)]) ?? {}
        if (on) Object.assign(aimed, { on, missed })
        if (!missed) return
      }
    },
    // For a step that never came true: where the last press went, what is there and has the focus now, and a picture.
    async explain(file) {
      const now = await evaluate(`(() => { const what = ${WHAT}, seen = selector => [...document.querySelectorAll(selector)].filter(x => x.getClientRects().length)
        return { under: ${aimed ? `what(document.elementFromPoint(${aimed.x}, ${aimed.y}))` : 'null'}, focus: what(document.activeElement), shown: seen('main > *').map(x => x.className || x.tagName),
          said: seen('[role=status], [role=alert], dialog[open]').map(x => x.textContent.trim()).filter(Boolean) } })()`)
      fs.writeFileSync(file, (await wc.capturePage()).toPNG())
      return { pressed: aimed ?? null, now, picture: file }
    },
    async hover(selector) {
      const at = await evaluate(`(() => { const r = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect(); return { x: Math.round(r.x + 20), y: Math.round(r.y + r.height / 2) } })()`)
      for (const x of [at.x + 6, at.x]) wc.sendInputEvent({ type: 'mouseMove', x, y: at.y })
    },
    // A right click on this word, and the menu main made for it.
    async context(word) {
      const at = await evaluate(`(() => { for (const e of document.querySelectorAll('[data-words]')) { const walk = document.createTreeWalker(e, 4)
        while (walk.nextNode()) { const n = walk.currentNode, i = n.data.indexOf(${JSON.stringify(word)}); if (i < 0) continue
          const r = document.createRange(); r.setStart(n, i); r.setEnd(n, i + ${word.length}); const b = r.getBoundingClientRect(); return { x: Math.round(b.x + b.width / 2), y: Math.round(b.y + b.height / 2) } } } })()`)
      popped = undefined
      for (const type of ['mouseDown', 'mouseUp']) wc.sendInputEvent({ type, ...at, button: 'right', clickCount: 1 })
      for (let i = 0; i < 100 && !popped; i++) await sleep(20)
      return popped?.items.map(x => ({ label: x.label, type: x.type, role: x.role, enabled: x.enabled, items: x.submenu?.items.map(y => [y.label, y.checked]) }))
    },
    // As a press on that item does.
    choose([label, inner]) { let x = popped.items.find(i => i.label === label); if (inner) x = x.submenu.items.find(i => i.label === inner); x.click(undefined, win, wc) },
    type: text => wc.insertText(text),
    // The page hears where its keyboard goes, as in a window in front, and this one stays hidden.
    async keyboard() { wc.debugger.attach(); await wc.debugger.sendCommand('Emulation.setFocusEmulationEnabled', { enabled: true }) },
    // Pressed one by one, as `type` isn't: a page that listens for keys hears these.
    strike(text) { for (const keyCode of text) for (const type of ['keyDown', 'char', 'keyUp']) wc.sendInputEvent({ type, keyCode }) },
    // A real Return also sends the character, which is what starts a new line.
    // Scrolled by hand, up to the top.
    async top(selector) {
      const at = await evaluate(`(() => { const r = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect(); return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) } })()`)
      // One turn of the wheel goes a page at most.
      for (let n = 0; n < 20 && await evaluate(`document.querySelector(${JSON.stringify(selector)}).scrollTop`); n++) { wc.sendInputEvent({ type: 'mouseWheel', ...at, deltaX: 0, deltaY: 100000, canScroll: true }); await sleep(300) }
    },
    key([keyCode, ...modifiers]) { for (const type of ['keyDown', ...(keyCode === 'Return' ? ['char'] : []), 'keyUp']) wc.sendInputEvent({ type, keyCode, modifiers }) },
    async shot(file) { await sleep(300); fs.writeFileSync(file, (await wc.capturePage()).toPNG()) },
    state: () => ({ visible: win.isVisible(), focused: win.isFocused(), version: process.versions.electron }),
    size([width, height]) { win.setSize(width, height) },
    // One item of the app's own menu bar, by its words. A hidden window is never in front, so it stands in for the one that is.
    menu([top, label]) { BrowserWindow.getFocusedWindow = () => win; Menu.getApplicationMenu().items.find(m => m.label === top || m.role === top).submenu.items.find(i => i.label === label).click() },
    // Messages to Marlotte's tools, all at once, under the binding a session would hold.
    tools: ([binding, ...messages]) => { const t = tools[binding] ??= require('./tools-main.cjs').session(journal, binding); return Promise.all(messages.map(m => t.answer(m))) },
    // The red button, and what is left after it. Nothing is ever shown, so being in front is said here.
    close() { win.close() },
    windows: () => BrowserWindow.getAllWindows().length,
    front(on) { BrowserWindow.getFocusedWindow = () => on ? win : null; app.emit(on ? 'browser-window-focus' : 'browser-window-blur') },
    quit() { app.quit() },
    questions: () => questions,
    answer(n) { answer = n },
    folder(path) { folder = path },
    race(ms) { raced = 0; racing = Date.now() + ms },
    raced: () => raced,
  }
  wc.once('did-finish-load', () => {
    say({ ready: true })
    let queue = Promise.resolve()
    require('node:readline').createInterface({ input: process.stdin }).on('line', line => {
      queue = queue.then(async () => {
        const { id, step, value } = JSON.parse(line)
        try { say({ id, result: (await steps[step](value)) ?? null }) } catch (error) { say({ id, error: String(error) }) }
      })
    })
  })
})
// A packed trial opens only in /private/tmp or in a real ~/.marlotte-trial, and the mark that its work has moved is only looked
// for beside the second. So a test names a folder of that shape in `shape`, and the packed app looks there instead.
const shape = path.join(process.env.HOME, 'shape')
if (fs.existsSync(shape)) {
  const looks = require('./trial-moved.cjs'), as = fs.readFileSync(shape, 'utf8')
  require.cache[require.resolve('./trial-moved.cjs')].exports = home => { if (home !== journal.home) throw Error('It looked for another Engine’s'); return looks(as) }
}
require('./main.cjs')
