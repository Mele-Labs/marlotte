'use strict'
// Starts main.cjs for installed-stage.cjs. It writes what the small window says to SAID, one JSON object a line, and
// presses what PRESS names once the window says why it can't open. PRESS=wait-<ms> quits that long after the start.
const { app, BrowserWindow, dialog } = require('electron'), fs = require('node:fs')
app.setActivationPolicy('prohibited')
const { SAID, PRESS = 'quit', HOME } = process.env, began = performance.timeOrigin
const said = value => fs.appendFileSync(SAID, JSON.stringify({ at: Math.round(Date.now() - began), ...value }) + '\n')
// Electron would put a box on the screen for it, and wait.
process.on('uncaughtException', error => { said({ thrown: error.stack }); process.exit(8) })
if (!fs.realpathSync(app.getPath('appData')).startsWith(HOME + '/')) { said({ home: 'not its own' }); process.exit(9) }
said({ chosen: fs.realpathSync(app.getPath('appData')) + app.getPath('userData').slice(app.getPath('appData').length) })
// It is never the app in front here, and nothing may come up. That it would have come up is written down.
dialog.recorded = true
dialog.showMessageBox = async (...args) => {
  // Long enough for Electron to write whatever it would.
  await new Promise(go => setTimeout(go, 1500))
  const { message, detail, buttons } = args.at(-1)
  said({ box: message, detail, buttons, data: app.getPath('userData') })
  return { response: PRESS === 'again' ? 1 : 0 }
}
// A crew service that starts and is all there is: what comes after it fails. No bridge is there to start the real one.
if (process.env.CREW) {
  const installed = require('./installed.cjs'), real = installed.open
  installed.open = async (...all) => ({ ...await real(...all), pins: null })
  require('./setup.cjs').crew = () => ({ state: process.env.CREW })
  require('./crew-state.cjs').verify = () => {}
  require('./crew-runtime.cjs').serve = async () => ({ get reports() { throw Error('after the crew') }, async close() { await new Promise(go => setTimeout(go, 200)); said({ crew: fs.readFileSync(process.env.CREW, 'utf8') }) } })
}
let front = process.env.FRONT !== 'no'
app.isActive = () => front
// macOS would open the app again in the real home.
app.relaunch = ({ args }) => said({ relaunch: args.at(-1) })
const quits = /^wait-(\d+)$/.exec(PRESS)
if (quits) setTimeout(() => { said({ quits: true }); app.quit() }, Number(quits[1]))
app.on('browser-window-created', (_, win) => {
  let up = false
  win.isVisible = () => up
  win.show = win.showInactive = () => { up = true; said({ shown: true }) }
  if (!front) setTimeout(() => { said({ front: true }); front = true; app.emit('did-become-active') }, 1000)
  const look = setInterval(async () => {
    const now = await win.webContents.executeJavaScript(`({ message: document.querySelector('h1').textContent, text: document.querySelector('#why').textContent, more: document.querySelector('pre').textContent, asks: !document.querySelector('.first').hidden && !document.querySelector('nav').hidden, again: document.querySelector('.first').textContent })`).catch(() => {})
    if (!now?.asks || !up) return
    clearInterval(look)
    // Long enough for Electron to write whatever it would.
    await new Promise(go => setTimeout(go, 1500))
    said({ ...now, data: app.getPath('userData') })
    if (!quits) win.webContents.executeJavaScript(`document.querySelector('button[value=${PRESS}]').click()`).catch(() => {})
  }, 100)
})
require('./main.cjs')
