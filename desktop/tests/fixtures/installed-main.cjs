'use strict'
// The hidden entry of a throwaway installed app, for tests/installed.cjs. It never shows or activates a window, and then
// runs the real main. macOS opens the app again after an update, with nothing attached, so it is driven through a socket
// beside the app and not through stdin. One JSON object a line, each way.
const { app, BrowserWindow, Menu, dialog } = require('electron')
const fs = require('node:fs'), net = require('node:net'), path = require('node:path')
const { installed } = require('./package.json')
app.setActivationPolicy('prohibited')
// A build that does not start: it ends before it has a window, each time.
const folderOf = installed.base.replace('d21-crew-', 'd21-apps-'), broken = fs.existsSync(path.join(process.resourcesPath, 'broken'))
// Or one that hangs before it has a window, when the test asks for that.
const hangs = broken && fs.existsSync(path.join(folderOf, 'hangs'))
if (hangs) require('./installed.cjs').open = () => new Promise(() => {})
else if (broken) process.exit(1)
// Electron would put a box on the screen for it, and wait.
process.on('uncaughtException', error => { fs.writeFileSync(path.join(folderOf, 'thrown'), error.stack); process.exit(8) })
const asked = []
let answer = 0
dialog.recorded = true
dialog.showMessageBox = async (...args) => { const { message, detail } = args.at(-1); asked.push({ message, detail }); return { response: answer } }
let folder
dialog.showOpenDialog = async () => ({ canceled: !folder, filePaths: folder ? [folder] : [] })
let win, loaded = false
const steps = {
  evaluate: text => win.webContents.executeJavaScript(text),
  type: text => win.webContents.insertText(text),
  key([keyCode, ...modifiers]) { for (const type of ['keyDown', ...(keyCode === 'Return' ? ['char'] : []), 'keyUp']) win.webContents.sendInputEvent({ type, keyCode, modifiers }) },
  async click(selector) {
    const at = await steps.evaluate(`(() => { const e = document.querySelector(${JSON.stringify(selector)}); e.scrollIntoView({ block: 'nearest' }); const r = e.getBoundingClientRect(); return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) } })()`)
    for (const type of ['mouseDown', 'mouseUp']) win.webContents.sendInputEvent({ type, ...at, button: 'left', clickCount: 1 })
  },
  async shot(file) { fs.writeFileSync(file, (await win.webContents.capturePage()).toPNG()) },
  state: () => ({ pid: process.pid, build: JSON.parse(fs.readFileSync(path.join(process.resourcesPath, 'build.json'))).build, name: app.name, app: path.dirname(path.dirname(process.resourcesPath)), visible: win.really(), focused: win.isFocused(), data: app.getPath('userData'), asked }),
  answer(n) { answer = n },
  folder(dir) { folder = dir },
  quit() { setImmediate(() => app.quit()) },
}
app.on('browser-window-created', (_, made) => {
  // Never on the screen. The app is told what it would see: a window that is up until it is hidden.
  let up = false
  const really = made.isVisible.bind(made)
  made.really = really
  made.focus = () => {}
  made.show = made.showInactive = () => { up = true; made.emit('show') }
  made.hide = () => { up = false; made.emit('hide') }
  made.isVisible = () => up
  // The one that says that Marlotte is opening. A window has its title only after this event.
  const small = () => made.getTitle() === 'Opening Marlotte'
  // The one that says an update is put back. What it says is kept, and what can be pressed then, and Quit is tried.
  made.webContents.once('did-finish-load', () => {
    if (small() || !made.webContents.getURL().startsWith('data:')) return
    fs.appendFileSync(path.join(folderOf, 'said-while-back'), made.getTitle() + '\n' + Menu.getApplicationMenu().items.flatMap(item => item.submenu.items).map(item => item.label + '\n').join(''))
    app.quit()
  })
  setImmediate(() => {
    if (win || made.isDestroyed() || small()) return
    win = made
    win.webContents.once('did-finish-load', () => { loaded = !win.webContents.getURL().startsWith('data:') })
  })
})
const at = folderOf + '/driver'
listen()
function listen() {
  net.createServer(socket => {
    let rest = ''
    socket.on('error', () => {})
    socket.setEncoding('utf8').on('data', async text => {
      const lines = (rest + text).split('\n')
      rest = lines.pop()
      for (const line of lines) {
        const { id, step, value } = JSON.parse(line)
        let said
        try { if (step === 'asked') said = asked; else { if (!loaded) throw Error('not yet'); said = await steps[step](value) } said = { id, result: said } } catch (error) { said = { id, error: String(error?.message ?? error) } }
        socket.write(JSON.stringify(said) + '\n', () => {})
      }
    })
  }).on('error', () => {}).listen(at + process.pid)
}
require('./main.cjs')
