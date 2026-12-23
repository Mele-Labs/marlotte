'use strict'
// Test archive only. Observe the rendered conversation and press the actual controls.
const {app}=require('electron')
const fs=require('node:fs')
const assert=require('node:assert/strict')
const sleep=require('node:timers/promises').setTimeout
const {base,dialogueBundle}=require('./package.json')
assert.match(base,/^\/private\/tmp\/d21-crew-[\w-]+$/)
assert.equal(dialogueBundle,1)
app.setActivationPolicy('prohibited')
const fail=e=>{console.error(e);app.exit(1)}
setTimeout(()=>fail(Error('Packaged inbox timed out')),20000)
process.on('uncaughtException',fail)
process.on('unhandledRejection',fail)
app.once('browser-window-created',(_,win)=>{
  win.show=()=>{}
  win.webContents.once('did-finish-load',()=>exercise(win).catch(fail))
})
async function exercise(win){
  const wc=win.webContents
  const evaluate=s=>wc.executeJavaScript(s)
  async function until(s){
    for(let i=0;i<125;i++){
      if(await evaluate('Boolean('+s+')'))return
      await sleep(40)
    }
    throw Error(s+' '+await evaluate('document.body.innerText.slice(0,650)'))
  }
  async function click(selector){
    const el='document.querySelector('+JSON.stringify(selector)+')'
    await until(el+'?.getClientRects().length')
    const pos=await evaluate('(()=>{const e='+el+';e.scrollIntoView({block:"center"});const r=e.getBoundingClientRect();return {x:Math.round(r.x+r.width/2),y:Math.round(r.y+r.height/2)}})()')
    for(const type of ['mouseDown','mouseUp'])wc.sendInputEvent({type,...pos,button:'left',clickCount:1})
  }
  await click('#rail-mission-development > [data-row]')
  await click('#group-voyage-review')
  const box='document.querySelector(".journey [data-voyage-contact]")'
  const field=box+'?.querySelector("textarea[data-crew-composer=engineer]")'
  const count=box+'.querySelectorAll("[data-delivery=replied]").length'
  await until(field)
  assert.equal(await evaluate(field+'.getAttribute("aria-describedby")'),'voyage-role-history')
  assert.ok(await evaluate('document.querySelector("#voyage-role-history")?.checkVisibility()'))
  const before=fs.existsSync(base+'/first.png')?2:0
  await until(count+'==='+before)
  async function verify(n){
    const text=await evaluate(box+'.innerText')
    assert.ok(text.includes('Message inbox') && !text.includes('Test inbox'))
    for(let i=1;i<=n;i++)assert.ok(text.includes('rail'+i+'.ts still uses listOld'+i),text)
  }
  await verify(before)
  if(before)console.log('PASS packaged desktop recovered both linked replies')
  for(let i=before+1;i<=before+2;i++){
    await until(field+'.value==="" && !'+field+'.readOnly')
    await evaluate(field+'.focus()')
    await wc.insertText(JSON.stringify({review:1,files:[
      {path:'history'+i+'.ts',adds:['listCompleted'+i],removes:['listOld'+i]},
      {path:'rail'+i+'.ts',uses:['listOld'+i]},
      {path:'history'+i+'.test.ts',tests:['listOld'+i]}]}))
    await click('.journey [data-voyage-contact] [data-crew-action=send]')
    await until(count+'==='+i)
    await until(field+'.value==="" && !'+field+'.readOnly')
    await verify(i)
    console.log('PASS packaged composer and linked three-file review',i)
  }
  await evaluate('new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done(true))))')
  const png=await wc.capturePage()
  assert.ok(!png.isEmpty())
  fs.writeFileSync(base+(before?'/second.png':'/first.png'),png.toPNG(),{flag:'wx'})
  app.quit()
}
