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
  assert.equal(await evaluate(field+'.getAttribute("aria-describedby")'),'voyage-role-history')
  assert.ok(await evaluate('document.querySelector("#voyage-role-history")?.checkVisibility()'))
  assert.match(await evaluate('document.querySelector("#voyage-role-history").innerText'),/takes over this role can read this chat/)
  console.log('PASS role history disclosure visible and associated with the composer before sending')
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
  // Main selects and pins the public example before the owner asks for a proposal.
  const names=['policy.cjs','review-key.cjs','status.cjs']
  const prepared=driver.review(win)
  await evaluate(field+'.focus()')
  await wc.insertText(prepared.question)
  await click('[data-voyage-contact] [data-crew-action=send]')
  if(driver.nativeDelivery()){
    await until(texts+'.length===7 && '+receipts+'.length===4 && '+field+'.value==="" && !'+field+'.readOnly')
    assert.equal(await evaluate(texts+'[6].innerText'),'You\n'+prepared.question)
    assert.notEqual(await evaluate(receipts+'.at(-1)'),'replied')
    await painted()
    driver.releaseSample()
  }
  await until(texts+'.length===8 && '+receipts+'.length===4 && '+linked+' && '+field+'.value==="" && !'+field+'.readOnly')
  await painted()
  if(driver.nativeDelivery())driver.confirmDelivery()
  fs.writeFileSync(base+'/answer.png',(await wc.capturePage()).toPNG())
  const review=await prepared.present()
  const step='document.querySelector("[data-view=step]")'
  const files=step+'?.querySelector("[data-file-set]")'
  await until('document.querySelector("[data-review-changes]")?.innerText.includes("Review changes · 3 proposed files")')
  await click('[data-review-changes]')
  await until(files+'?.querySelector("h2")?.innerText==="3 proposed changes" && '+files+'.querySelectorAll(":scope > [data-pilot-review]").length===3')
  const proposed=await evaluate(files+'.innerText')
  for(const name of names) assert.ok(proposed.includes(name),name+' proposed')
  assert.equal(await evaluate('Boolean('+step+'.querySelector("[data-project-unchanged]")?.getClientRects().length)'),true)
  assert.equal(await evaluate('Boolean('+step+'.querySelector("[data-example],[data-check-summary],[data-recheck]"))'),false)
  await painted()
  fs.writeFileSync(base+'/proposal.png',(await wc.capturePage()).toPNG())
  assert.deepEqual(review.decisions,[])
  // The native review: every page, one staging, one syntax check, one behavior test.
  assert.equal(review.decision(),true)
  await review.done
  assert.deepEqual(review.decisions,['Next change','Next change','Next change','Next change','Stage copies once','Check once','Test once'])
  await until(files+'?.querySelector("h2")?.innerText==="3 files · Local copy" && '+
    step+'.querySelector("[data-example] h2")?.innerText==="Visibility checks · 7 of 7 passed"')
  const copies=await evaluate('Array.from('+files+'.querySelectorAll(":scope > details > summary"),s=>s.innerText)')
  assert.deepEqual(copies.map(s=>s.split(' · ')[0]),names)
  for(const s of copies) assert.match(s,/ · (Saved · )?Syntax passed$/)
  const summary=await evaluate(step+'.querySelector("[data-check-summary]")?.innerText ?? ""')
  assert.match(summary,/on a private copy of 3 files/)
  assert.equal(await evaluate(step+'.querySelectorAll("[data-check-summary] [data-file-check=passed]").length'),3)
  assert.match(await evaluate(step+'.querySelector("[data-visibility-check]").innerText'),/7 of 7 passed/)
  assert.equal(await evaluate('Boolean('+step+'.querySelector("[data-failed-requirements]"))'),false)
  await painted()
  fs.writeFileSync(base+'/checked.png',(await wc.capturePage()).toPNG())
  const outcomes='Array.from(document.querySelectorAll("[data-example] tbody tr"),r=>Array.from(r.cells,c=>c.textContent))'
  const first=await evaluate(outcomes)
  assert.equal(first.length,7)
  await click('[data-recheck]')
  await until('document.body.innerText.includes("Both checks matched the previous run.")')
  assert.deepEqual(await evaluate(outcomes),first)
  assert.deepEqual(review.decisions.slice(7),['Next change','Next change','Next change','Next change','Review check','Check once','Test once'])
  review.unchanged()
  await click('[data-repeat-syntax] summary')
  await until('document.querySelectorAll("[data-repeat-syntax] li").length===2')
  await evaluate('document.querySelector("[data-repeat-syntax]").scrollIntoView({block:"center",behavior:"instant"})')
  await painted()
  fs.writeFileSync(base+'/repeated.png',(await wc.capturePage()).toPNG())
  console.log('PASS two separately approved offline runs, same seven outcomes and two history entries')
  let finished=false
  win.once('closed',()=>{
    assert.ok(finished && driver.detached())
    fs.writeFileSync(base+'/resumed-ok','reopened: two earlier requests and answers in order, no unsent draft, third review answered, three private copies checked offline\n')
    console.log('PASS reopened desktop main, same Engine, restored history and a third linked answer')
  })
  await driver.finish()
  finished=true
  app.quit()
}
require('./main.cjs')
