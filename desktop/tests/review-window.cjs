'use strict'
// Test entry copied only into a fresh review lab. Real Electron and preload.
// Git responses, file choice, sample proposal and native approval answers are simulated.
if (process.versions.electron) exercise()
async function openPlanned(click,step){
  await click('[data-voyage-views] [data-view=plan]')
  await click('[data-plan] [data-open-step="'+step+'"]')
}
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
const group=process.argv.includes('--group')
const comparisons=[]
const missingHistory=process.argv.includes('--history-missing')
const failedHistory=process.argv.includes('--history-failure')
const restoring=process.argv.includes('--history-restore') || failedHistory
let declined=false
let checks=0,aborted=false,parses=0
cp.spawn=(file,...args)=>{
  if(file==='/usr/bin/sandbox-exec') parses++
  return spawn(file,...args)
}
dialog.showOpenDialog=async()=>({canceled:false,filePaths:group?['policy.cjs','review-key.cjs','status.cjs'].map(x=>join(root,x)):[join(root,'review-policy.cjs')]})
dialog.showMessageBox=async (_,p)=>{
  if(!p?.message?.startsWith('Offline sample · ')) {
    console.error('Unexpected dialog',p?.message)
    return {response:0}
  }
  if (p.message.endsWith('Which Engineer step do you want to review?')) {
    assert.ok(group)
    assert.deepEqual(p.buttons,['Cancel','Step 1','Step 2'])
    assert.equal(p.defaultId,0)
    assert.match(p.detail,/Step 1.*Keep drafts.*Step 2.*Hide the comparison/s)
    console.log('Two Engineer assignments · chose step 2')
    return {response:2}
  }
  const action=p.buttons[1]
  assert.ok(['Next change','Stage copy once','Stage copies once','Review check','Check once','Test once'].includes(action))
  if(action==='Check once' && restoring && !declined){declined=true;return {response:0}}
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
    await openPlanned(click,'proof')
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
  let capture, busy=false, frames=0
  function startCapture(){
    const folder=join(pkg.base,'frames')
    fs.mkdirSync(folder)
    capture=setInterval(async()=>{
      if(busy)return
      busy=true
      try {
        const image=await wc.capturePage()
        assert.ok(!image.isEmpty())
        fs.writeFileSync(join(folder,String(++frames).padStart(5,'0')+'.jpg'),image.toJPEG(92))
      } finally {busy=false}
    },125)
  }
  if(group && (missingHistory || restoring || process.argv.includes('--history-seed'))){
    await click('#home-continue')
    await click('[data-current-work] [data-open-step="policy"]')
    assert.equal(await visible('[data-file-set]'),false)
    if(missingHistory){
      await until(()=>visible('[data-history-unavailable]'),'missing receipt warning')
      assert.ok(!await run('document.querySelector("[data-view=step]").innerText.includes("No evidence recorded")'))
      assert.equal(await run('document.querySelectorAll("[data-example],[data-repeat-syntax],[data-recheck]").length'),0)
      await shot('missing-check')
      assert.equal(parses,0)
      console.log('PASS · missing receipt hides earlier pass, explains why and offers no rerun')
      return
    }
    const items=Menu.getApplicationMenu().items.find(x=>x.label==='Crew').submenu.items
    if(process.argv.includes('--menu-start')){
      items.find(i=>i.label.startsWith('Start visibility')).click(undefined,win)
      await until(()=>visible('[data-file-set]'),'three proposed files')
      assert.equal(await run('document.querySelectorAll("[data-file-set] > [data-pilot-review] table").length'),3)
      assert.equal(parses,0)
      await shot('proposal')
      items.find(i=>i.label.startsWith('Review proposed')).click(undefined,win)
      console.log('Three-file preview reached through Crew before staging')
    } else items.find(i=>i.label.startsWith('Reopen visibility')).click(undefined,win)
    await until(()=>visible('[data-repeat-syntax]'),'reopened')
    if(failedHistory){
      assert.equal(parses,0)
      assert.ok(declined)
      const title='Reassignment hides old work'
      assert.ok(await run('document.querySelector("[data-inconsistent]").innerText.includes('+JSON.stringify(title)+')'))
      const overview=async expected=>{
        await run('document.querySelector("[data-voyage-views] [data-view=overview]").click()')
        await until(()=>visible('[data-current-work] [data-inconsistent]'),'overview warning')
        assert.equal(await run('document.querySelector("[data-current-work] [data-inconsistent]").innerText'),expected)
        await shot(expected.includes('Saved')?'saved-overview':'repeat-overview')
        if(!capture) startCapture()
        await sleep(3100)
        if(expected.includes('Latest'))return
        await click('[data-current-work] [data-open-step="policy"]')
        await until(()=>visible('[data-repeat-syntax]'),'return to step')
        await sleep(3600)
        await click('[data-example] summary')
        await run('document.querySelector("[data-example]").scrollIntoView({block:"start",behavior:"instant"})')
        await sleep(3800)
        await click('[data-example] summary')
      }
      assert.ok(await run('document.querySelector("[data-repeat-syntax]").innerText.includes("2 runs verified against the Engine")'))
      assert.ok(await run('document.querySelector("[data-inconsistent]").innerText.includes("Passed in run 1, failed in run 2")'))
      await shot('failed-requirement')
      await overview('Inconsistent results · Saved · 1 requirement failed')
      await click('[data-recheck]')
      await until(()=>run('document.querySelector("[data-example] h2")?.innerText.includes("7 of 7")'),'corrected result')
      assert.equal(parses,4)
      assert.equal(await visible('[data-failed-requirements]'),false)
      await run('document.querySelector("[data-example]").scrollIntoView({block:"start",behavior:"instant"})')
      await sleep(2700)
      await click('[data-repeat-syntax] summary')
      assert.equal(await run('document.querySelectorAll("[data-repeat-syntax] ol > li").length'),3)
      assert.equal(await run('document.querySelector("[data-repeat-syntax] ol > li:nth-child(2) ul li").innerText'),title)
      await run('document.querySelector("[data-repeat-syntax]").scrollIntoView({block:"start",behavior:"instant"})')
      assert.ok(await run('document.documentElement.scrollWidth<=innerWidth'))
      assert.ok(await run('document.querySelector("[data-inconsistent]").innerText.includes("Failed in run 2, passed in run 3")'))
      await shot('failure-history')
      await sleep(4000)
      await overview('Inconsistent results · Latest · 7 of 7 passed')
      clearInterval(capture)
      console.log('PASS · injected failure visible over older pass, retained after approved 7/7 repeat')
    } else if(restoring){
      assert.equal(parses,0)
      assert.ok(await run('document.querySelector("[data-repeat-syntax]").innerText.includes("1 run verified against the Engine")'))
      assert.ok(await run('document.querySelector("[data-example] h2").innerText.includes("Last completed test · 7 of 7 passed")'))
      await click('[data-repeat-syntax] summary')
      assert.equal(await run('document.querySelectorAll("[data-repeat-syntax] li").length'),1)
      await run('document.querySelector("[data-repeat-syntax]").scrollIntoView({block:"center",behavior:"instant"})')
      await shot('restored-checks')
      assert.equal(parses,0)
      console.log('PASS · prior three-file check restored in new Electron process, fresh execution declined')
    } else assert.equal(parses,4)
    return
  }
  if(group){
    startCapture()
    await sleep(1400)
  }
  await shot('home')
  await click('#home-continue')
  await shot('voyage')
  if(group)await sleep(1900)
  await click('[data-current-work] [data-open-step="policy"]')
  const items=Menu.getApplicationMenu().items.find(x=>x.label==='Crew').submenu.items
  if(group){
    assert.ok(!await visible('[data-file-set]'))
    items.find(i=>i.label.startsWith('Reopen visibility')).click(undefined,win)
    await until(()=>visible('[data-example]'),'behavior summary')
    assert.equal(await run('document.querySelectorAll("[data-file-set] summary").length'),3)
    const compare=async()=>{
      await click('[data-example] summary')
      const rows=await run('Array.from(document.querySelectorAll("[data-example] tbody tr"),r=>Array.from(r.cells,c=>c.innerText).slice(1))')
      comparisons.push(rows)
      assert.deepEqual(rows,[['Pass','Pass'],...Array.from({length:6},()=>['Fail','Pass'])])
      await run('document.querySelector("[data-example]").scrollIntoView({block:"start",behavior:"instant"})')
      await shot('cases-'+checks)
    }
    assert.equal(await run('document.querySelector("[data-recheck]").innerText'),'Run checks again…')
    assert.ok(await run('document.querySelector("[data-example]").innerText.includes("The proposal hides it.")'))
    await run('document.querySelector("[data-example]").scrollIntoView({block:"start",behavior:"instant"})')
    await shot('evidence')
    await sleep(3400)
    await compare()
    await sleep(4200)
    await click('[data-file-set] summary')
    await until(()=>visible('[data-pilot-review]'),'diff')
    await run('document.querySelector("[data-pilot-review] h3").scrollIntoView({block:"start",behavior:"instant"})')
    await shot('diff')
    await sleep(3200)
    await click('[data-file-set] summary')
    for(const index of [2,3]){
      const file='[data-file-set] > details:nth-of-type('+index+')'
      await click(file+' summary')
      await run('document.querySelector('+JSON.stringify(file)+').scrollIntoView({block:"start",behavior:"instant"})')
      await shot('file-'+index)
      await sleep(2400)
      await click(file+' summary')
    }
    await click('[data-example] summary')
  } else if(process.argv.includes('--reopen-worker')){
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
  if(group)await sleep(1200)
  await click('[data-recheck]')
  await until(()=>run(group?'document.body.innerText.includes("Both checks matched the previous run.")':'document.body.innerText.includes("Same result as before.")'),'replayed')
  if(group){
    assert.equal(await run('document.querySelector("[data-example] h2").innerText'),'Visibility checks · 7 of 7 passed')
    const repeated=await run('Array.from(document.querySelectorAll("[data-example] tbody tr"),r=>Array.from(r.cells,c=>c.textContent).slice(1))')
    assert.deepEqual(repeated,comparisons[0])
    comparisons.push(repeated)
    assert.ok(await run('Array.from(document.querySelectorAll("[data-example] tbody tr td:last-child")).every(c=>c.textContent==="Pass")'))
  }
  await click('[data-repeat-syntax] summary')
  assert.deepEqual(await run('Array.from(document.querySelectorAll("[data-repeat-syntax] li"),e=>e.innerText)'),group?Array(3).fill('Syntax · Passed\nVisibility · 7 of 7 passed'):['Passed','Passed'])
  assert.equal(parses,group?8:2)
  console.log('Two approved parser results visible')
  if(group)await run('document.querySelector("[data-repeat-syntax]").scrollIntoView({block:"end",behavior:"instant"})')
  await shot('history')
  if(group)await sleep(3300)
  await click('[data-recheck]')
  await until(()=>checks===3,'checking')
  await shot('waiting')
  await until(()=>aborted,'revocation')
  await until(async()=>!await visible('[data-pilot-review]')&&!await visible('[data-recheck]'),'hidden')
  assert.equal(await run('document.body.innerText.includes("module.exports")'),false)
  assert.ok(await visible('[data-review-withdrawn]'))
  if(group)assert.equal(await run('document.querySelectorAll("[data-file-set],[data-example],[data-pilot-review],[data-repeat-syntax],[data-recheck]").length'),0)
  await shot('revoked')
  if(group){
    await sleep(2600)
    clearInterval(capture)
    while(busy)await sleep(20)
    console.log('Captured frames',frames)
  }
  assert.equal(parses,group?8:2)
  assert.equal(checks,3)
  const trial=require('./journal.cjs').assignmentTrial()
  assert.deepEqual(trial.cases,[true,true,true,true,true,true])
  fs.writeFileSync(join(pkg.base,'observations.json'),JSON.stringify({
    trial,...(group?{comparisons}:{}),
    prompts:checks,parses,aborted,hidden:!await visible('[data-pilot-review]')&&!await visible('[data-recheck]')
  }),{flag:'wx'})
  console.log('REVIEW_REVOKED · three prompts, '+parses+' isolated launches')
}
app.once('browser-window-created',(_,win)=>{
  win.webContents.on('did-finish-load',()=>drive(win).then(()=>app.exit(0),e=>{console.error(e);app.exit(1)}))
})
if (process.argv.includes('--suite-replay')) require('./suite-exercise.cjs').install(pkg.base)
require('./main.cjs')
}
