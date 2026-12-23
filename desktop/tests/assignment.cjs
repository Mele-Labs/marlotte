// Packaged in the disposable test variant only. No external driver or listener.
if (!process.versions.electron) return require('node:test')('assignment', { skip: 'not run: runs only inside a packaged test build (desktop/package.mjs)' })
const { app, BrowserWindow, Menu, ipcMain } = require('electron')
const fs = require('node:fs')
const assert = require('node:assert/strict')
const start = performance.now()
assert(require('./package.json').silent)
app.on('browser-window-created', (_, w) => {
  w.on('show', () => fail(Error('visible window')))
  w.on('focus', () => fail(Error('unexpected foreground focus')))
})
// Test builds are disposable: their root is the slot's folder under base.
const { base, folder } = require('./package.json')
assert(typeof base === 'string' && typeof folder === 'string')
const root = base + '/' + folder
const log = (s) => fs.appendFileSync(root + '/report', s + '\n')
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const until = async (fn) => {
  for (let i = 0; i < 400; i++) {
    if (await fn()) return
    await sleep(40)
  }
  throw Error('deadline ' + fn)
}
const js = (w, s) => w.webContents.executeJavaScript(s)
const shot = async (w, name) => {
  await sleep(120)
  fs.writeFileSync(
    root + '/' + name + '.png',
    (await w.webContents.capturePage(undefined, { stayHidden: true })).toPNG(),
  )
}
process.on('uncaughtException', fail)
process.on('unhandledRejection', fail)
function fail(err) {
  log('FAIL ' + String(err.stack || err))
  app.exit(1)
}
app.on('web-contents-created', (_, v) =>
  v.on('console-message', e => log('renderer ' + e.message)),
)
assert(require('./package.json').assignment)
const objective = "Change the greeting in this application to 'Hello, crew!' and leave the application ready for verification."
const draft = 'Keep this separate draft'
const phase = fs.readFileSync(root+'/phase','utf8')
require('./main.cjs')
setTimeout(()=>fail(Error('deadline')),30000).unref()
async function exercise() {
  await until(()=>BrowserWindow.getAllWindows().some(w=>w.rendered && !w.isVisible()))
  const w=BrowserWindow.getAllWindows()[0]
  const run=s=>js(w,s)
  const click=s=>run('document.querySelector('+JSON.stringify(s)+').click()')
  const area='document.querySelector("textarea")'
  const send='document.querySelector("[data-do=send-turn]")'
  const state=label=>until(()=>run('document.querySelector(".thread").textContent.includes('+JSON.stringify(label)+')'))
  await click('[data-place=conversations]')
  await until(()=>run('document.querySelector("[data-place=conversations]").hasAttribute("aria-current")'))
  if (phase==='idle' || phase==='resume') {
    if (phase==='idle') {
      await run(area+'.focus();document.execCommand("insertText",false,'+JSON.stringify(objective)+')')
      await until(()=>run('!'+send+'.disabled'))
    } else {
      await until(()=>run('document.body.textContent.includes("Session ended")'))
      assert.equal(await run(area+'.value'),objective)
      assert(await run(send+'.disabled'))
      await shot(w,'resumed')
    }
    log('PASS mounted '+phase+' without assignment')
    app.quit()
    return
  }
  if (phase==='stale') {
    await state('Work paused')
    assert(!await run('!!document.querySelector(".review,.result-preview")'))
    assert.equal(await run(area+'.value'),draft)
    log('PASS mounted stale preview withheld')
    app.quit()
    return
  }
  if (phase!=='reopen') {
    await run(area+'.focus();document.execCommand("insertText",false,'+JSON.stringify(objective)+')')
    await until(()=>run('!'+send+'.disabled'))
    await state('expected change')
    await shot(w,'before')
    await click('[data-do=scope-work]')
    assert(await run('document.querySelector("dialog[open]").textContent.includes("disposable repository")'))
    assert(await run('document.querySelector("dialog[open] details").textContent.includes("Starting revision")'))
    await shot(w,'scope')
    await run('document.querySelector("dialog[open]").close()')
    await run(send+'.click();document.execCommand("insertText",false,'+JSON.stringify(draft)+')')
    await state('Checking the reported edit')
    // External offline input only. No provider or Engine selects this test mutation.
    const source=root+'/allocation/work/src/main.rs'
    const before=fs.readFileSync(source,'utf8')
    assert(before.includes('"Hello"'))
    fs.writeFileSync(source,before.replace('"Hello"','"Hello, crew!"'))
    if (phase==='stop') {
      await click('[data-do=stop-turn]')
      await state('Stopped')
      assert(!await run('!!document.querySelector(".review")'))
      assert(fs.readFileSync(source,'utf8').includes('Hello, crew!'))
      await shot(w,'stopped')
      log('PASS mounted Stop and retained source')
      app.quit()
      return
    }
    await state('Running the required checks')
    await click('.work-line summary')
    await shot(w,'checking')
  }
  await state('Review changes')
  await state('18 tokens')
  assert(!await run('document.body.textContent.includes("untrusted output")'))
  assert.equal(await run(area+'.value'),draft)
  assert(await run(send+'.disabled'))
  await state('Acceptance is unavailable for this assignment.')
  await click('.review details summary')
  assert(await run('document.querySelector(".review pre").textContent.includes("Hello, crew!")'))
  await click('.result-preview summary')
  assert.equal(await run('document.querySelector(".result-preview h3").textContent'),'Hello, crew!')
  await run('document.querySelector(".result-preview").scrollIntoView({block:"end"})')
  await shot(w,phase)
  log('PASS mounted '+phase+' review, preview and independent draft')
  app.quit()
}
app.whenReady().then(exercise).catch(fail)
