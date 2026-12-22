'use strict'
// Test entry copied only into a fresh review lab. Real Electron and preload.
// Git responses, file choice, sample proposal and native approval answers are simulated.
if (process.versions.electron) exercise()
function exercise(){
const assert=require('node:assert/strict')
const fs=require('node:fs')
const {join}=require('node:path')
const {app,dialog,Menu}=require('electron')
const {setTimeout:sleep}=require('node:timers/promises')
assert.match(__dirname,/^\/private\/tmp\/d21-crew-\w+\/stage\/src$/)
const pkg=require('./package.json')
const cfg=pkg.buildPlan.journal
assert.ok(!app.isPackaged && !cfg.crew && cfg.pilot && cfg.home===join(pkg.base,'home'))
const root=join(cfg.pilot.worktrees,'engineer')
require('node:child_process').execFileSync=require('./fixture-pilot.cjs').git(cfg.repo,root,
  {head:'a'.repeat(40),branch:'refs/heads/example',linked:true})
// Count actual parser launches, including any caused by a late dialog reply.
const cp=require('node:child_process'),spawn=cp.spawn
let checks=0,aborted=false,parses=0
cp.spawn=(file,...args)=>{
  if(file==='/usr/bin/sandbox-exec') parses++
  return spawn(file,...args)
}
dialog.showOpenDialog=async()=>({canceled:false,filePaths:[join(root,'review-policy.cjs')]})
dialog.showMessageBox=async (_,p)=>{
  if(!p?.message?.startsWith('Offline sample · ')) {
    console.error('Unexpected dialog',p?.message)
    return {response:0}
  }
  const action=p.buttons[1]
  assert.ok(['Next change','Stage copy once','Review check','Check once'].includes(action))
  if(action==='Check once' && ++checks===3){
    console.log('REPLACE_ASSIGNMENT')
    await new Promise(done=>p.signal.addEventListener('abort',()=>{aborted=true;done()},{once:true}))
  }
  return {response:1}
}
async function drive(win) {
  const wc=win.webContents
  const run=code=>wc.executeJavaScript(code)
  const until=async (fn,label)=>{
    for(let i=0;i<100;i++){if(await fn())return;await sleep(90)}
    throw Error(label+' · '+await run('document.body.innerText.slice(0,450)'))
  }
  const visible=sel=>run('!!document.querySelector('+JSON.stringify(sel)+')?.getClientRects().length')
  async function click(sel){
    await until(()=>visible(sel),sel)
    const xy=await run('(()=>{const b=document.querySelector('+JSON.stringify(sel)+');b.scrollIntoView({block:"center",behavior:"instant"});const r=b.getBoundingClientRect();return {x:Math.round(r.x+r.width/2),y:Math.round(r.y+r.height/2)}})()')
    await sleep(100)
    for(const type of ['mouseDown','mouseUp'])wc.sendInputEvent({type,...xy,button:'left',clickCount:1})
    await sleep(120)
  }
  const shot=async name=>{
    await sleep(240)
    const image=await wc.capturePage()
    assert.ok(!image.isEmpty())
    fs.writeFileSync(join(pkg.base,name+'.png'),image.toPNG())
  }
  await until(()=>win.isVisible(),'window')
  await sleep(350)
  const {BrowserWindow}=require('electron')
  assert.equal(BrowserWindow.getAllWindows().length,1)
  if (BrowserWindow.getFocusedWindow()!==win) {
    // Only in this test process. No system focus changes while the Mac is locked.
    console.log('Simulated menu focus on the single disposable test window')
    BrowserWindow.getFocusedWindow=()=>win
  }
  assert.equal(await run('!!window.offlineVoyage.crew'),false)
  assert.equal(await run('document.body.innerText.includes("Engine not reached")'),false)
  if (process.argv.includes('--phone-review')) {
    win.setContentSize(432,768)
    await sleep(420)
  }
  if (process.argv.includes('--suite-replay')) {
    return require('./suite-exercise.cjs').drive({win,run,click,until,visible,shot,base:pkg.base})
  }
  if (process.argv.includes('--recorded-proof')) {
    await click('#home-continue')
    await click('[data-plan] [data-open-step="proof"]')
    if(process.argv.includes('--restore-runs')){
      await click('[data-run-history] summary')
      await until(()=>run('document.querySelectorAll("[data-run-history] li").length===3'),'three saved runs')
      assert.ok(await run('Array.from(document.querySelectorAll("[data-run-history] li")).every(el=>el.innerText.includes("6 of 6 passed"))'))
      assert.ok(await run('document.querySelector("[data-run-history] li").innerText.startsWith("Run 3")'))
      assert.equal(await run('document.body.innerText.includes("Assignment checks ·")'),false)
      assert.equal(parses,0)
      assert.equal(await visible('[data-local-runs]'),false)
      await shot('saved-runs')
      console.log('HISTORY_RESTORED')
      return
    }
    const button='[data-recorded-check] [data-recheck]'
    if(!process.argv.includes('--resume-private')){
      await click(button)
      await until(()=>run('document.body.textContent.includes("Same result")'),'saved result')
      assert.equal(parses,0)
      assert.ok(await run('document.body.textContent.includes("3 syntax approval prompts · 2 parser launches")'))
      await until(()=>run('document.body.innerText.includes("6 of 6 passed")'),'live rule replay')
      assert.ok(await run('document.querySelector("[data-proof-summary]").innerText.includes("Original run")'))
      await shot('evidence')
      await click('[data-recorded-check] [role=status] summary')
      assert.equal(await run('document.querySelectorAll("[data-recorded-check] details[open] li").length'),6)
      await shot('compare')
      await click(button)
      await until(()=>run('document.body.innerText.includes("Run 2")'),'second rule replay')
      assert.ok(await run('document.body.innerText.includes("6 of 6 passed")'))
      await shot('repeat')
      assert.ok(await run('document.querySelector("[data-local-runs]").innerText.includes("2 runs saved locally")'))
      // Deliberately terminate this disposable process before any external
      // writer can import the rechecks. No close callback or cleanup runs.
      process.kill(process.pid,'SIGKILL')
      return
    }
    await until(()=>visible('[data-local-runs]'),'restored local receipts')
    assert.ok(await run('document.querySelector("[data-local-runs]").innerText.includes("2 runs saved locally")'))
    assert.equal(await visible('[data-run-history]'),false)
    assert.ok(await run('document.body.innerText.includes("Last local run · 6 of 6 passed")'))
    assert.equal(await run('document.body.innerText.includes("Assignment checks · Run")'),false)
    assert.equal(parses,0)
    await shot('local-runs')
    console.log('LOCAL_RESTORED')
    const file=join(cfg.repo,'review-withdrawal-v1.json')
    const saved=fs.readFileSync(file)
    try {
      fs.writeFileSync(file,'{}')
      await click(button)
      await until(()=>run('document.body.innerText.includes("No result.")'),'modified file refusal')
      assert.equal(await run('document.body.innerText.includes("6 of 6 passed")'),false)
      await until(()=>run('document.querySelector("[data-proof-summary]")?.innerText.includes("Original run")'),'historical result')
      await shot('changed')
    } finally { fs.writeFileSync(file,saved) }
    await click(button)
    await until(()=>run('document.body.textContent.includes("Same result")'),'restored file check')
    assert.equal(parses,0)
    assert.ok(await run('document.querySelector("[data-local-runs]").innerText.includes("3 runs saved locally")'))
    assert.ok(await run('document.body.innerText.includes("Run 3")'))
    console.log('EVIDENCE_REPLAYED · modified record refused')
    return
  }
  await shot('home')
  await click('#home-continue')
  await shot('voyage')
  await click('[data-current-work] button')
  const items=Menu.getApplicationMenu().items.find(x=>x.label==='Crew').submenu.items
  if(process.argv.includes('--reopen-worker')){
    assert.equal(await visible('[data-pilot-review]'),false)
    items[2].click(undefined,win)
  } else {
    items[0].click(undefined,win)
    await until(()=>visible('[data-pilot-review]'),'proposal')
    await shot('proposal')
    items[1].click(undefined,win)
  }
  await until(()=>visible('[data-recheck]'),'saved copy')
  await run('document.querySelector("[data-recheck]").scrollIntoView({block:"center",behavior:"instant"})')
  await shot('check')
  await click('[data-recheck]')
  await until(()=>run('document.body.innerText.includes("Same result as before.")'),'replayed')
  await click('[data-repeat-syntax] summary')
  assert.deepEqual(await run('Array.from(document.querySelectorAll("[data-repeat-syntax] li"),e=>e.innerText)'),['Passed','Passed'])
  assert.equal(parses,2)
  console.log('Two approved parser results visible')
  await shot('history')
  await click('[data-recheck]')
  await until(()=>checks===3,'checking')
  await shot('waiting')
  await until(()=>aborted,'revocation')
  await until(async()=>!await visible('[data-pilot-review]')&&!await visible('[data-recheck]'),'hidden')
  assert.equal(await run('document.body.innerText.includes("module.exports")'),false)
  assert.ok(await visible('[data-review-withdrawn]'))
  await shot('revoked')
  assert.equal(parses,2)
  assert.equal(checks,3)
  const trial=require('./journal.cjs').assignmentTrial()
  assert.deepEqual(trial.cases,[true,true,true,true,true,true])
  fs.writeFileSync(join(pkg.base,'observations.json'),JSON.stringify({
    trial,
    prompts:checks,parses,aborted,hidden:!await visible('[data-pilot-review]')&&!await visible('[data-recheck]')
  }),{flag:'wx'})
  console.log('REVIEW_REVOKED · three prompts, two parser launches')
}
app.once('browser-window-created',(_,win)=>{
  win.webContents.on('did-finish-load',()=>drive(win).then(()=>app.exit(0),e=>{console.error(e);app.exit(1)}))
})
if (process.argv.includes('--suite-replay')) require('./suite-exercise.cjs').install(pkg.base)
require('./main.cjs')
}
