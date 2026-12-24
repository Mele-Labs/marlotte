// Browser exercise of the exact enrolled role projection with a stubbed bridge.
const assert=require('node:assert/strict')
const {open,showing,v,mission,pw,EXE}=require('./mission-press.cjs')
const {inboxView}=require('../../desktop/voyage-dialogue-host.cjs')
async function run(browser,width,name){
  const home=name==='first-mate', title=home?'First mate':'Engineer'
  const voyage='crew-conversations',workKey='a'.repeat(64),conversation=1
  const journal=showing([v(voyage,'Crew conversations','mission:development',{started:true})],
    voyage,{workKey,steps:[{id:'send',title:'Deliver messages',status:'running'}],decisions:[]})
  const crew=inboxView({name,title,enrolled:true,voyage,workKey,conversation,since:'2026-12-22T11:00:00Z'},[],{})
  const {page,context}=await open(browser,{width,height:850,journal,theme:'midnight',crew})
  try {
    page.setDefaultTimeout(3500)
    if(!home){
      assert.equal(await page.locator('[data-home-ask] textarea').count(),0)
      if(width<1024)await page.locator('[data-rail-toggle]').click()
      const link=page.locator('#group-voyage-'+voyage)
      if(!await link.isVisible())await page.locator(mission('development')).click()
      await link.click()
      await page.locator('[data-voyage-views] [data-view=results]').click()
    }
    const chat=page.locator((home?'[data-home-ask]':'.journey')+' [data-voyage-contact]')
    const field=chat.locator('textarea[data-crew-composer="'+name+'"]')
    await field.waitFor()
    assert.equal(await field.isEnabled(),true)
    assert.doesNotMatch(await chat.innerText(),/Test inbox|Test chat|Available/)
    assert.match(await (home?page.locator('#home-crew-first-mate'):chat).innerText(),/Message inbox/)
    const text='Which files are affected?'
    await field.fill(text)
    if(home)await field.press('Enter')
    else await chat.locator('[data-crew-action=send]').click()
    await page.waitForFunction(()=>window.__press.acts.length===1)
    assert.deepEqual(await page.evaluate(()=>window.__press.acts),[{action:'send',role:name,conversation,workKey,text}])
    console.log('PASS',width,home?'Home':'Voyage',title,'scoped send')
  } finally {await context.close()}
}
;(async()=>{
  const browser=await pw.chromium.launch({executablePath:EXE,args:['--disable-background-networking']})
  try {for(const width of [1180,390]) for(const name of ['first-mate','engineer']) await run(browser,width,name)}
  finally {await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
