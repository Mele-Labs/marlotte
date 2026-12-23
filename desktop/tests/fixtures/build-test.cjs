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
  await evaluate('new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done(true))))')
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
    fs.writeFileSync(base+'/verified','two requests, two responses, closed during second send\n')
    console.log('PASS desktop main, enrolled messaging, three-file review and quit during send')
  })
  app.quit()
  for(let i=0;i<150 && !driver.detached();i++) await sleep(20)
  assert.ok(driver.detached() && !win.isDestroyed())
  await driver.finish()
  verified=true
}
require('./main.cjs')
