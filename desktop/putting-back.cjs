'use strict'
// The small window while marlotte-update puts a build or its data back, before Marlotte can open. There is nothing to press.
//
// "Your work is safe" is true whenever this shows: until the updater is done nothing of the data has been touched, or it was
// checked before it took its place. When the updater fails, `failed` says no more than that the work is still there.
const SAYS = {
  back: ['The update didn’t go through', 'Putting the earlier version back.', 'Marlotte couldn’t put the earlier version back'],
  // Going back to an earlier version is what didn't work.
  return: ['Going back didn’t work', 'Putting the later version back.', 'Marlotte couldn’t put the later version back'],
  busy: ['Finishing the update', '', 'Marlotte couldn’t finish the update'],
}
const words = ahead => {
  const [what, doing, failed] = SAYS[ahead], title = [what + '.', doing, 'Your work is safe.'].filter(Boolean).join(' ')
  const html = `<!doctype html><html lang="en"><meta charset="utf-8"><title>${title}</title><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<style>:root{color-scheme:light dark}body{margin:0;height:100vh;display:grid;place-content:center;font:13px/1.45 system-ui,sans-serif;text-align:center;background:Canvas;color:CanvasText;cursor:default;user-select:none;-webkit-app-region:drag}
main{outline:0}h1{font-size:15px;font-weight:600;margin:0 0 6px}p{margin:0}p+p{opacity:.7}
i{display:block;position:relative;overflow:hidden;width:200px;height:3px;border-radius:2px;margin:16px auto 0;background:color-mix(in srgb,CanvasText 18%,Canvas)}
@media (prefers-reduced-motion:no-preference){i::after{content:'';position:absolute;inset:0 65% 0 0;border-radius:2px;background:color-mix(in srgb,CanvasText 65%,Canvas);animation:go 1.6s ease-in-out infinite}@keyframes go{from{transform:translateX(-100%)}to{transform:translateX(290%)}}}</style>
<main role="group" aria-labelledby="what" aria-describedby="doing then" tabindex="-1" autofocus><h1 id="what">${what}</h1><p id="doing">${doing} Your work is safe.</p><p id="then">Marlotte opens by itself. This can take a minute.</p><i aria-hidden="true"></i></main></html>`
  return { title, page: 'data:text/html;charset=utf-8,' + encodeURIComponent(html), failed: { message: failed, detail: 'Your work is still on this Mac. Open Marlotte again to try once more.' } }
}
/** Shows it until `settle` ends, and gives the code to exit with. When that fails, `failed` tells the owner. */
function show({ ahead, silent, settle, failed }) {
  const { app, BrowserWindow, Menu } = require('electron')
  const { page, title, failed: unable } = words(ahead)
  let win
  app.on('window-all-closed', () => {})
  // Nothing stops it halfway, and nothing here is for a person to press. app.exit asks nobody.
  app.on('before-quit', e => e.preventDefault())
  return app.whenReady().then(() => {
    Menu.setApplicationMenu(Menu.buildFromTemplate([{ label: app.name, submenu: [] }]))
    win = new BrowserWindow({ width: 380, height: 170, useContentSize: true, title, titleBarStyle: 'hidden', show: false, closable: false, minimizable: false, maximizable: false, resizable: false, fullscreenable: false,
      webPreferences: { sandbox: true, contextIsolation: true, javascript: false, partition: 'back' } })
    win.setWindowButtonVisibility(false)
    if (!silent) win.once('ready-to-show', () => win.show())
    void win.loadURL(page)
    return settle()
  }).then(() => 0, async error => {
    // It says that Marlotte opens by itself.
    win?.destroy()
    await failed(error.unsettled ? Object.assign(error, unable) : error)
    return 1
  })
}
module.exports = { show }
