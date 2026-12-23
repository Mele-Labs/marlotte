'use strict'
// The hidden entry of a staged desktop, for tests/pages-desktop.cjs. It supplies the crew bridge
// that a packaged build pins, never shows or activates a window, and then runs the real main.
// Each line on stdin is one step for the page; each line on stdout is its outcome.
const { app, BrowserWindow, dialog, Menu } = require('electron')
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
dialog.showMessageBox = async (...args) => {
  const { message, buttons } = args.at(-1)
  questions.push(message)
  return { response: answer === 'last' ? buttons.length - 1 : answer }
}
let folder
dialog.showOpenDialog = async () => ({ canceled: !folder, filePaths: folder ? [folder] : [] })
app.once('browser-window-created', (_, win) => {
  win.show = win.focus = () => {}
  const wc = win.webContents
  const evaluate = text => wc.executeJavaScript(text)
  const steps = {
    evaluate,
    async click(selector) {
      const at = await evaluate(`(() => { const e = document.querySelector(${JSON.stringify(selector)}); e.scrollIntoView({ block: 'nearest' })
        const r = e.getBoundingClientRect(); return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) } })()`)
      for (const type of ['mouseDown', 'mouseUp']) wc.sendInputEvent({ type, ...at, button: 'left', clickCount: 1 })
    },
    type: text => wc.insertText(text),
    // A real Return also sends the character, which is what starts a new line.
    key([keyCode, ...modifiers]) { for (const type of ['keyDown', ...(keyCode === 'Return' ? ['char'] : []), 'keyUp']) wc.sendInputEvent({ type, keyCode, modifiers }) },
    async shot(file) { await sleep(300); fs.writeFileSync(file, (await wc.capturePage()).toPNG()) },
    state: () => ({ visible: win.isVisible(), focused: win.isFocused(), version: process.versions.electron }),
    size([width, height]) { win.setSize(width, height) },
    // One item of the app's own menu bar, by its words. A hidden window is never in front, so it stands in for the one that is.
    menu([top, label]) { BrowserWindow.getFocusedWindow = () => win; Menu.getApplicationMenu().items.find(m => m.label === top || m.role === top).submenu.items.find(i => i.label === label).click() },
    quit() { app.quit() },
    questions: () => questions,
    answer(n) { answer = n },
    folder(path) { folder = path },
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
require('./main.cjs')
