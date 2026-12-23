// Packaged in the disposable test variant only. No external driver or listener.
if (!process.versions.electron) return require('node:test')('attended', { skip: 'not run: runs only inside a packaged test build (desktop/package.mjs)' })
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
  for (let i = 0; i < 180; i++) {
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
assert(require('./package.json').codex.fixture)
// Force a split line followed by the rest of the saved receipt and
// the final acknowledgement in a single callback. Hidden fixture only.
const cp = require('node:child_process')
const spawn = cp.spawn
cp.spawn = function(...args) {
  const child=spawn(...args)
  if (args[1]?.[1] !== '--desktop') return child
  const on=child.stdout.on
  child.stdout.on=function(type,fn) {
    if(type!=='data') return on.call(this,type,fn)
    let pending=''
    return on.call(this,type,chunk=>{
      pending+=chunk
      if(!pending.endsWith('\n') || !pending.includes(',"done",')) return
      const lines=pending
      pending=''
      fn(lines.slice(0,3))
      fn(lines.slice(3))
      if(lines.includes(',"saved",')) log('PASS split and joined receipts')
    })
  }
  return child
}
require('./main.cjs')
async function run() {
  let w
  await until(()=> (w=BrowserWindow.getAllWindows()[0])?.rendered)
  const evaluate=s=>js(w,s)
  const draft='document.querySelector(".page textarea")'
  const disabled='document.querySelector("[data-do=send-turn]").disabled'
  const set=text=>evaluate('(()=>{const e='+draft+';e.focus();e.value='+JSON.stringify(text)+';e.dispatchEvent(new Event("input",{bubbles:true}))})()')
  await evaluate('document.querySelector("[data-place=conversations]").click()')
  await until(()=>evaluate('!!'+draft))
  if (fs.existsSync(root+'/reopen')) {
    assert(await evaluate(disabled))
    assert.equal(await evaluate(draft+'.value'),'Independent draft 🌱')
    assert.equal(fs.readFileSync(root+'/audit','utf8').split('s61 runtime').length,2)
    log('PASS held on reopen, draft retained, no second runtime')
    return app.quit()
  }
  log(await evaluate('document.querySelector(".page").innerText.slice(0,250)'))
  assert(await evaluate(disabled))
  await set('🌱'.repeat(1024)+'!')
  assert(await evaluate(disabled))
  const body=fs.readFileSync(root+'/case','utf8')
  await set(body)
  await until(()=>evaluate('!'+disabled))
  await shot(w,'compose')
  await evaluate('document.querySelector("[data-do=send-turn]").click()')
  assert.equal(await evaluate(draft+'.value'),body)
  const press=async sel=>{
    const pos=await evaluate('(()=>{const b=document.querySelector('+JSON.stringify(sel)+');b.scrollIntoView();const r=b.getBoundingClientRect();return {x:Math.floor(r.x+r.width/2),y:Math.floor(r.y+r.height/2)}})()')
    for (const type of ['mouseDown','mouseUp']) w.webContents.sendInputEvent({...pos,type,button:'left',clickCount:1})
  }
  if (body.startsWith('Show')) {
    for (const type of ['keyDown','keyUp']) w.webContents.sendInputEvent({type,keyCode:'Enter'})
  } else await press('[data-do=send-turn]')
  await until(()=>evaluate(draft+'.value===""'))
  await set('Independent draft 🌱')
  const audit=()=>fs.readFileSync(root+'/audit','utf8')
  const stop=body.startsWith('Stop ')
  await until(()=>evaluate('!!document.querySelector("[data-do=stop-turn]:enabled")'))
  assert(!await evaluate('document.querySelector(".page").innerText.includes("You can send again")'))
  await shot(w,'drafting')
  if (stop) {
    await until(()=>evaluate('!!document.querySelector("[data-do=stop-turn]:enabled")'))
    await press('[data-do=stop-turn]')
  }
  await until(()=>audit().includes('guard 0 group absent'))
  if (!stop) await until(()=>audit().includes('desktop rendered'))
  assert.equal(await evaluate(draft+'.value'),'Independent draft 🌱')
  assert(await evaluate(disabled))
  assert.equal(await evaluate('window.development.draft().then(d=>d.profile.outgoing.source.text)'),body)
  if(body.startsWith('Show')) assert(await evaluate('!!document.querySelector(".answer pre")'))
  if(Buffer.byteLength(body)===4096) assert(await evaluate('document.querySelector(".answer").textContent.length > 35000'))
  assert.equal(audit().split('\n').filter(x=>x==='s61 release').length,1)
  for (const row of ['s61 confirmed=true','s61 committed','clean=true reclaimed=true',stop?'s610 interrupted':'s610 completed'])
    assert(audit().includes(row),row)
  log('PASS exact '+Buffer.byteLength(body)+' bytes, independent draft, single release, '+(stop?'interrupted':'rendered'))
  await shot(w,'result')
  app.quit()
}
run().catch(fail)
