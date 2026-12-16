// Packaged only in the unsigned source stage. No visible window or listener.
'use strict'
const { app, BrowserWindow, webContents } = require('electron')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const pkg = require('./package.json')
assert(pkg.silent && pkg.profile === 'test' && pkg.folder === 'test' && pkg.buildPlan.version === 1)
const base = pkg.base
const stat = fs.lstatSync(base)
assert(
  fs.realpathSync(base) === base &&
    stat.isDirectory() &&
    stat.uid === process.getuid() &&
    !(stat.mode & 0o077),
)
app.setActivationPolicy('prohibited')
app.commandLine.appendSwitch('force-webrtc-ip-handling-policy', 'disable_non_proxied_udp')
const log = (line) => fs.appendFileSync(base + '/build.log', line + '\n')
const fail = (e) => {
  log('FAIL ' + e.stack)
  app.exit(1)
}
process.on('uncaughtException', fail)
process.on('unhandledRejection', fail)
app.on('browser-window-created', (_, w) => {
  w.on('show', () => fail(Error('visible window')))
  w.on('focus', () => fail(Error('foreground focus')))
})
app.on('web-contents-created', (_, v) =>
  v.on('console-message', (e) => {
    if (e.level === 'error') log('Renderer error ' + e.message.slice(0, 180))
  }),
)
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
async function until(fn) {
  for (let i = 0; i < 200; i++) {
    if (await fn()) return
    await sleep(60)
  }
  throw Error('Timeout ' + fn)
}
assert(pkg.buildPlan.operator)
require('./main.cjs')
app.whenReady().then(async () => {
  await until(() => BrowserWindow.getAllWindows().some(w => w.rendered))
  const win = BrowserWindow.getAllWindows()[0]
  const wc = win.webContents
  const run = src => wc.executeJavaScript(src)
  assert.equal(await run('Object.keys(offlineVoyage).sort().join(",")'), 'buildPlan,changed,observe,operator')
  await until(() => run('!!document.querySelector("#build-goal + button:enabled")'))
  await run('document.querySelector("#build-goal + button:enabled").click()')
  await sleep(250)
  log('Initial view '+JSON.stringify(await run('({head:document.querySelector("[data-operator]")?.dataset.head,hidden:document.querySelector(".journey")?.hidden,notice:document.querySelector("#build-status")?.textContent})')))
  await until(() => run('!!document.querySelector(".journey:not([hidden]) [data-operator]")'))
  const seen = new Set()
  const observe = async () => {
    const head = await run('document.querySelector("[data-operator]")?.dataset.head')
    if (!head || seen.has(head)) return false
    const s = await run('offlineVoyage.observe()')
    if (!s || String(s.head) !== head) return false
    assert.equal(s.session,pkg.buildPlan.operator.session)
    assert.equal(s.providers.length,2)
    assert(s.providers.every(p => p.ready === false))
    assert(!JSON.stringify(s).includes(pkg.buildPlan.operator.directory))
    const rows = await run('Array.from(document.querySelectorAll("[data-operator] [data-step]"), x=>[x.dataset.step,x.dataset.phase])')
    if (await run('document.querySelector("[data-operator]")?.dataset.head') !== head) return false
    assert.deepEqual(rows,s.steps.map(x => [x.id,x.phase]))
    assert(await run('document.querySelectorAll("[data-operator] [data-ready=false]").length === 2'))
    assert(await run('Array.from(document.querySelectorAll("nav [aria-current=page] span")).some(el=>el.textContent==="Voyage" && el.getClientRects().length===1)'))
    const text = await run('document.querySelector("[data-operator]").textContent')
    for (const value of [s.session, s.goal, ...s.steps.flatMap(x => [x.task,x.attempt,x.manifest,x.log])])
      if (value) assert(text.includes(value), 'Rendered evidence differs from verified record')
    seen.add(head)
    log('PASS head '+head+' '+rows.map(r=>r.join('=')).join(' '))
    fs.writeFileSync(base+'/'+head+'.json',JSON.stringify(s))
    await sleep(120)
    fs.writeFileSync(base+'/'+head+'.png',(await wc.capturePage()).toPNG())
    return s.steps.every(s=>s.phase==='passed')
  }
  let complete = await observe()
  if (process.argv.includes('--watch-operator')) {
    for(let i=0; i<350 && !complete; i++){
      await sleep(200)
      complete = await observe()
    }
    assert(complete && seen.size>=3 && seen.has('2'))
  }
  if (complete) {
    assert(await run('Array.from(document.querySelectorAll("[data-evidence] pre")).every(el=>el.textContent.length>0) && !!document.querySelector("[data-evidence] pre")'))
    await run('document.querySelector("[data-evidence] summary").click()')
    await sleep(120)
    fs.writeFileSync(base+'/evidence.png',(await wc.capturePage()).toPNG())
  }
  assert(!win.isVisible() && !win.isFocused())
  log('PASS read-only offline desktop')
  app.quit()
}).catch(fail)
