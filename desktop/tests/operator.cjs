// Packaged only in the unsigned source stage. No visible window or listener.
'use strict'
if (!process.versions.electron) return require('node:test')('operator', { skip: 'not run: runs only inside a packaged test build (desktop/package.mjs)' })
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
const stopTrial = process.argv.includes('--stop-trial')
const control = pkg.buildPlan.operator.control
let dialogs = 0
if (control) require('electron').dialog.showMessageBox = async (parent, options) => {
  assert(parent && !parent.isVisible())
  assert.equal(options.defaultId,0)
  assert.equal(options.cancelId,0)
  assert.deepEqual(options.buttons,['Cancel','Approve and run'])
  const plan = JSON.parse(fs.readFileSync(pkg.buildPlan.operator.directory+'/plan.json'))
  for (const value of [plan.session,plan.revision,plan.goal,...plan.steps.map(t=>t.task)])
    assert(options.detail.includes(value))
  dialogs++
  return {response:dialogs === 2 ? 1 : 0}
}
require('./main.cjs')
app.whenReady().then(async () => {
  await until(() => BrowserWindow.getAllWindows().some(w => w.rendered))
  const win = BrowserWindow.getAllWindows()[0]
  const wc = win.webContents
  const run = src => wc.executeJavaScript(src)
  assert.equal(await run('Object.keys(offlineVoyage).sort().join(",")'), (control?'act,':'')+'buildPlan,changed,observe,operator')
  await until(() => run('!!document.querySelector("#build-goal + button:enabled")'))
  await run('document.querySelector("#build-goal + button:enabled").click()')
  await sleep(250)
  const click = async (selector) => {
    const pos = await run('(()=>{const b=document.querySelector('+JSON.stringify(selector)+');b.scrollIntoView({block:"center",behavior:"instant"});const r=b.getBoundingClientRect();return {x:Math.round(r.x+r.width/2),y:Math.round(r.y+r.height/2)}})()')
    await sleep(100)
    for (const type of ['mouseDown','mouseUp'])
      wc.sendInputEvent({type,...pos,button:'left',clickCount:1})
  }
  const compose = pkg.buildPlan.operator.compose
  if (compose && process.argv.includes('--watch-operator')) {
    await until(()=>run('!!document.querySelector("#operator-goal")'))
    assert.equal(await run('offlineVoyage.act("plan",0,"forged")'),false)
    await run('document.querySelector("#operator-goal").value="Check account consent, startup and profile locations together"')
    fs.writeFileSync(base+'/goal.png',(await wc.capturePage()).toPNG())
    await click('[data-operator-action=plan]')
    await until(()=>fs.existsSync(base+'/operator-binding.json'))
  }
  const expectedSession = compose ? JSON.parse(fs.readFileSync(base+'/operator-binding.json')).session : pkg.buildPlan.operator.session
  if (process.argv.includes('--loss-trial')) {
    await until(()=>run('!!document.querySelector(".journey:not([hidden]) [data-recovery]")'))
    const record = await run('offlineVoyage.observe()')
    assert(record.recovery && record.session === pkg.buildPlan.operator.session)
    assert(await run('!document.querySelector("[data-operator-action],[data-recovery] button,[data-operator]")'))
    const text = await run('document.querySelector("[data-recovery]").textContent')
    assert(text.includes(record.session) && text.includes(record.operation))
    assert.equal(await run('offlineVoyage.act("run",2)'),false)
    assert.equal(dialogs,0)
    fs.writeFileSync(base+'/recovery.json',JSON.stringify(record))
    fs.writeFileSync(base+'/recovery.png',(await wc.capturePage()).toPNG())
    log('PASS read-only recovery')
    app.quit()
    return
  }
  log('Initial view '+JSON.stringify(await run('({head:document.querySelector("[data-operator]")?.dataset.head,hidden:document.querySelector(".journey")?.hidden,notice:document.querySelector("#build-status")?.textContent})')))
  await until(() => run('!!document.querySelector(".journey:not([hidden]) [data-operator]")'))
  if (pkg.buildPlan.operator.crew) {
    const members = await run('offlineVoyage.observe().then(s=>s.crew)')
    assert(members?.length && !JSON.stringify(members).includes(pkg.buildPlan.operator.crew.root))
    const displayed = await run('Array.from(document.querySelectorAll("[data-crew-role]"),el=>[el.dataset.scope,el.dataset.crewRole,el.dataset.status,Number(el.dataset.epoch)])')
    assert.deepEqual(displayed.sort(),members.map(m=>[m.scope,m.role,m.status,m.epoch]).sort())
    await run('document.querySelector("[data-crew]").scrollIntoView({block:"center",behavior:"instant"})')
    await sleep(140)
    fs.writeFileSync(base+'/crew.png',(await wc.capturePage()).toPNG())
    log('PASS observed '+members.length+' scoped crew roles')
  }
  const seen = new Set()
  const observe = async () => {
    const head = await run('document.querySelector("[data-operator]")?.dataset.head')
    if (!head || (!stopTrial && seen.has(head))) return false
    const s = await run('offlineVoyage.observe()')
    if (!s || String(s.head) !== head) return false
    assert.equal(s.session,expectedSession)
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
    if (process.argv.includes('--disconnect') && s.steps.some(t=>t.phase==='started')) {
      assert.equal(dialogs,2)
      log('PASS disconnected during work')
      app.exit(0)
    }
    if (stopTrial) return s.control === 'finished' && s.mode === 'paused'
    return s.steps.every(s=>s.phase==='passed')
  }
  let complete = await observe()
  if (process.argv.includes('--watch-operator')) {
    if (control) {
      const selector = '[data-operator-action=run]'
      assert.equal(await run('offlineVoyage.act("run",2)'),false)
      await run('document.querySelector("[data-operator-action=run]").click()')
      await sleep(150)
      assert.equal(dialogs,0)
      await click(selector)
      await until(()=>dialogs === 1)
      await sleep(350)
      const cancelled = await run('offlineVoyage.observe()')
      assert.equal(cancelled.head,2)
      assert.equal(cancelled.approved,false)
      await click(selector)
      await until(()=>dialogs === 2)
      if (stopTrial) {
        await until(()=>run('!!document.querySelector("[data-step][data-phase=started]") && !!document.querySelector("[data-operator-action=stop]")'))
        await observe()
        await click('[data-operator-action=stop]')
      }
      log('PASS rejected synthetic click, checked scope, cancelled then confirmed')
    }
    for(let i=0; i<350 && !complete; i++){
      await sleep(200)
      complete = await observe()
    }
    assert(complete && seen.size>=3 && seen.has('2'))
  }
  if (process.argv.includes('--reattach')) {
    assert(!complete && !dialogs)
    assert(await run('offlineVoyage.observe().then(s=>s?.approved && s.control==="stop")'))
    await until(async()=>complete = await observe())
    log('PASS reattached while running')
  }
  if (stopTrial) {
    assert(complete)
    assert(await run('Array.from(document.querySelectorAll("[data-phase=ungranted] .phase"), el=>el.textContent).join(",")==="Not started,Not started"'))
    assert(await run('document.querySelector("[data-operator-status]").textContent.includes("Run stopped")'))
    assert(await run('!!document.querySelector("[data-phase=stopped]")'))
  } else if (complete) {
    assert(await run('Array.from(document.querySelectorAll("[data-evidence] pre")).every(el=>el.textContent.length>0) && !!document.querySelector("[data-evidence] pre")'))
    await run('document.querySelector("[data-evidence] summary").click()')
    await sleep(120)
    if (compose) {
      assert(await run('Array.from(document.querySelectorAll("[data-operator] iframe[data-rich-evidence]")).filter(f=>f.hasAttribute("sandbox") && !f.sandbox.length).length===3'))
      await until(()=>wc.mainFrame.frames.some(f=>f.url==='about:srcdoc'))
      // Never run test JavaScript inside an evidence frame.
      assert(await run('Array.from(document.querySelectorAll("[data-operator] iframe[data-rich-evidence]")).every(f=>f.contentDocument===null && f.srcdoc.includes("<details") && !f.srcdoc.includes("<script"))'))
      await run('document.querySelector("[data-operator] iframe[data-rich-evidence]").scrollIntoView({block:"center",behavior:"instant"})')
      await run('window.retainedFrame = document.querySelector("[data-operator] iframe[data-rich-evidence]");getSelection().selectAllChildren(document.querySelector("[data-operator] table th"))')
      wc.send('voyage-changed')
      await sleep(350)
      assert(await run('window.retainedFrame===document.querySelector("[data-operator] iframe[data-rich-evidence]") && getSelection().toString().includes("Review")'))
      await run('getSelection().removeAllRanges()')
    }
    fs.writeFileSync(base+'/evidence.png',(await wc.capturePage()).toPNG())
  }
  if (compose && complete && !stopTrial) {
    const extract = scope => run('Array.from(document.querySelectorAll('+JSON.stringify(scope+' [data-step-summary]')+'),e=>e.innerHTML)')
    const bodies = await extract('[data-operator]')
    assert(bodies.length===3 && bodies.every(html=>html.includes('<table') && html.includes('<strong>')))
    const published = await run('Array.from(document.querySelectorAll("[data-operator] iframe[data-rich-evidence]"), f=>f.srcdoc)')
    assert(published.length===3 && published.every(src=>src.includes('Verification checklist')))
    assert(published.every(src=>src.includes('type="checkbox"') && src.includes('name="compare"')))
    assert(published.every(src=>src.includes('<figure class="chart"') && src.includes('<meter') &&
      src.includes('Proposal size before adding this chart')))
    assert(published.some(src=>src.includes('<video controls')) && published.some(src=>src.includes('<audio controls')))
    for (const [place,scope] of [['conversations','.rich-thread'],['home','.rich-page']]) {
      const selector = '[data-place='+place+']'
      await run('document.querySelector('+JSON.stringify(selector)+').click()')
      await until(()=>run('!!document.querySelector('+JSON.stringify(selector+'[aria-current=page]')+')'))
      log('Opening '+place+' '+JSON.stringify(await run('({updates:document.querySelectorAll(".rich-thread .rich-update").length,pages:document.querySelectorAll(".rich-page .rich-update").length,hidden:document.querySelector(".page").hidden})')))
      if (place === 'conversations') assert(await run('!window.retainedFrame.isConnected'))
      if (place === 'home') await run('document.querySelector(".rich-page").open=true')
      await until(()=>run('!!document.querySelector('+JSON.stringify(scope+' .rich-update')+')?.getClientRects().length'))
      assert.deepEqual(await extract(scope),bodies)
      assert.deepEqual(await run('Array.from(document.querySelectorAll('+JSON.stringify(scope+' iframe[data-rich-evidence]')+'), f=>f.srcdoc)'),published)
      await run('document.querySelector('+JSON.stringify(scope+' .rich-update')+').scrollIntoView({block:"start",behavior:"instant"})')
      await sleep(150)
      fs.writeFileSync(base+'/'+place+'-body.png',(await wc.capturePage()).toPNG())
      await run('document.querySelector('+JSON.stringify(scope+' .rich-update details')+').open=true')
      await run('document.querySelector('+JSON.stringify(scope+' iframe[data-rich-evidence]')+').scrollIntoView({block:"center",behavior:"instant"})')
      await sleep(350)
      fs.writeFileSync(base+'/'+place+'.png',(await wc.capturePage()).toPNG())
    }
    await run('window.pageFrame=document.querySelector(".rich-page iframe");document.querySelector(".rich-page").open=false')
    await until(()=>run('!window.pageFrame.isConnected'))
    log('PASS matching message bodies and sandbox documents on all three surfaces')
  }
  assert(!win.isVisible() && !win.isFocused())
  if (control) {
    assert.equal(dialogs,process.argv.includes('--watch-operator') ? 2 : 0)
    await until(()=>run('offlineVoyage.observe().then(s=>s?.control==="finished")'))
    assert(await run('!document.querySelector("[data-operator-action]")'))
    const final = await run('offlineVoyage.observe()')
    fs.writeFileSync(base+'/'+final.head+'.json',JSON.stringify(final))
  }
  log('PASS offline desktop')
  app.quit()
}).catch(fail)
