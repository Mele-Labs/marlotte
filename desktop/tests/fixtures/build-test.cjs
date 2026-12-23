'use strict'
const {app}=require('electron')
const {base}=require('./package.json')
const fs=require('node:fs')
const assert=require('node:assert/strict')
const sleep=require('node:timers/promises').setTimeout
const driver=require('./dialogue-rehearsal.cjs')
app.setActivationPolicy('prohibited')
function fail(e){console.error(e);app.exit(1)}
setTimeout(()=>fail(Error('Main rehearsal timed out')),22000)
process.on('uncaughtException',fail)
process.on('unhandledRejection',fail)
app.once('browser-window-created',(_,win)=>{
  win.webContents.once('did-finish-load',()=>exercise(win).catch(fail))
})
async function exercise(win){
  const wc=win.webContents
  const evaluate=s=>wc.executeJavaScript(s)
  async function until(s){
    for(let i=0;i<150;i++){
      if(await evaluate('Boolean('+s+')'))return
      await sleep(40)
    }
    throw Error(s+' '+await evaluate('document.body.innerText.slice(0,360)'))
  }
  async function click(selector){
    const el='document.querySelector('+JSON.stringify(selector)+')'
    await until(el+'?.getClientRects().length')
    const pos=await evaluate('(()=>{const e='+el+';e.scrollIntoView({block:"center"});const r=e.getBoundingClientRect();return {x:Math.round(r.x+r.width/2),y:Math.round(r.y+r.height/2)}})()')
    for(const type of ['mouseDown','mouseUp'])wc.sendInputEvent({type,...pos,button:'left',clickCount:1})
  }
  await click('#rail-mission-development > [data-row]')
  await click('#group-voyage-review')
  const box='document.querySelector("[data-voyage-contact]")'
  await until(box+'?.querySelector("select")')
  await evaluate('(()=>{const s='+box+'.querySelector("select");s.selectedIndex=1;s.dispatchEvent(new Event("change"))})()')
  const field=box+'.querySelector("textarea")'
  await until(field)
  const painted=()=>evaluate('new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done(true))))')
  if(driver.reopened===true)return reopened(win,{evaluate,until,click,box,field,painted})
  await evaluate(field+'.focus()')
  await wc.insertText(JSON.stringify({review:1,files:[
    {path:'history.ts',adds:['listCompleted'],removes:['listOld']},
    {path:'rail.ts',uses:['listOld']},{path:'history.test.ts',tests:['listOld']}]}))
  await click('[data-voyage-contact] [data-crew-action=send]')
  await until(box+'.querySelector("[data-delivery=replied]")')
  await until(field+'.value==="" && !'+field+'.readOnly')
  const answer=await evaluate(box+'.innerText')
  assert.match(answer,/rail.ts still uses listOld/)
  assert.match(answer,/No file tests listCompleted/)
  await painted()
  fs.writeFileSync(base+'/main.png',(await wc.capturePage()).toPNG())
  // Hold the second post's acknowledgement until the real closer detaches.
  // If close returns early the window is destroyed before Engine verification.
  await evaluate(field+'.focus()')
  await wc.insertText(JSON.stringify({review:1,files:[
    {path:'history.ts',adds:['listCompleted'],removes:['listOld']},
    {path:'rail.ts',uses:['listCompleted']},{path:'history.test.ts',tests:['listCompleted']}]}))
  await click('[data-voyage-contact] [data-crew-action=send]')
  await driver.posted
  let verified=false
  win.once('closed',()=>{
    assert.ok(verified && driver.detached())
    // First phase only. The reopened launch writes its own marker.
    fs.writeFileSync(base+'/verified','first phase: two accepted requests, closed before the second confirmation\n')
    console.log('PASS desktop main, enrolled messaging, three-file review and quit during send')
  })
  app.quit()
  for(let i=0;i<150 && !driver.detached();i++) await sleep(20)
  assert.ok(driver.detached() && !win.isDestroyed())
  await driver.finish()
  verified=true
}
// Second launch against the same Engine store, after the first closed during
// its second send. Only the visible conversation is read, never driver state.
async function reopened(win,{evaluate,until,click,box,field,painted}){
  const wc=win.webContents
  const texts=box+'.querySelectorAll("[data-exchange] p")'
  const receipts='Array.from('+box+'.querySelectorAll("[data-delivery]"),e=>e.dataset.delivery)'
  const linked=receipts+'.every(d=>d==="replied"||d==="previousReply")'
  // Both earlier requests and both linked answers, and an empty composer.
  await until(texts+'.length===4 && '+box+'.querySelectorAll("[data-delivery]").length===2 && '+linked+
    ' && '+field+'?.value==="" && !'+field+'.readOnly')
  const earlier=await evaluate('Array.from('+texts+',p=>p.innerText)')
  assert.equal(earlier.length,4)
  assert.ok(earlier[0].includes('"uses":["listOld"]'),'first request first')
  assert.match(earlier[1],/rail.ts still uses listOld/)
  assert.match(earlier[1],/No file tests listCompleted/)
  assert.ok(earlier[2].includes('"uses":["listCompleted"]'),'second request after the first answer')
  assert.match(earlier[3],/Files reviewed: 3. No removed name is still used, and every added name has a test/)
  // The send closed in flight was posted. Nothing returns as an unsent draft.
  assert.equal(await evaluate(field+'.value'),'')
  assert.equal(await evaluate(box+'.innerText.includes("Your draft")'),false)
  assert.equal(await evaluate('Boolean('+box+'.querySelector("[data-keep-draft]:not([hidden])"))'),false)
  // A distinct third review, with its own findings.
  await evaluate(field+'.focus()')
  await wc.insertText(JSON.stringify({review:1,files:[
    {path:'search.ts',adds:['findPlan'],removes:['findRow']},
    {path:'plan.ts',uses:['findRow']},{path:'search.test.ts',tests:['findRow']}]}))
  await click('[data-voyage-contact] [data-crew-action=send]')
  await until(texts+'.length===6 && '+box+'.querySelectorAll("[data-delivery]").length===3 && '+linked+
    ' && '+receipts+'.at(-1)==="replied" && '+field+'.value==="" && !'+field+'.readOnly')
  const all=await evaluate('Array.from('+texts+',p=>p.innerText)')
  assert.deepEqual(all.slice(0,4),earlier)
  assert.ok(all[4].includes('"uses":["findRow"]'),'third request after the second answer')
  assert.match(all[5],/plan.ts still uses findRow, which search.ts removes/)
  assert.match(all[5],/No file tests findPlan/)
  assert.doesNotMatch(all[5],/listOld|listCompleted/)
  await painted()
  fs.writeFileSync(base+'/resumed.png',(await wc.capturePage()).toPNG())
  let finished=false
  win.once('closed',()=>{
    assert.ok(finished && driver.detached())
    fs.writeFileSync(base+'/resumed-ok','reopened: two earlier requests and answers in order, no unsent draft, third review answered\n')
    console.log('PASS reopened desktop main, same Engine, restored history and a third linked answer')
  })
  await driver.finish()
  finished=true
  app.quit()
}
require('./main.cjs')
