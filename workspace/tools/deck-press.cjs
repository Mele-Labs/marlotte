// Development only. Below Deck fed by a real Engine: the entries, the Pages and the crew are recorded in a
// disposable one, read by the app's own trusted readers, and pressed in headless Chromium against a staged renderer.
//
//   MARLOTTE_DIALOGUE_STAGE=<staged src> node workspace/tools/deck-press.cjs <addon> <fleetd> <marlotte> [render folder]
//
// scripts/check-deck-native builds all of it. The test addon works only in /private/tmp/d21-crew-*.
const test=require('node:test'), assert=require('node:assert/strict')
const fs=require('node:fs'), http=require('node:http'), path=require('node:path')
const {spawn,spawnSync}=require('node:child_process')
const {randomUUID,createHash}=require('node:crypto')
const [addon,fleetd,marlotte,shots]=process.argv.slice(2)
const desktop=path.join(__dirname,'../../desktop'), {open,pw,EXE}=require('./mission-press.cjs')
const journal=require(path.join(desktop,'journal.cjs')), {deck}=require(path.join(desktop,'deck.cjs')), {pages}=require(path.join(desktop,'pages-main.cjs')), {reports,history}=require(path.join(desktop,'reports.cjs')), {reportStore}=require(path.join(desktop,'report-store.cjs'))
const base=fs.realpathSync(fs.mkdtempSync('/private/tmp/d21-crew-')), at=(...names)=>path.join(base,...names)
for (const name of ['engine','fixture','project','host','drafts']) fs.mkdirSync(at(name),{mode:0o700})
let engine, relay
process.on('exit',()=>{ engine?.kill('SIGKILL'); fs.rmSync(base,{recursive:true,force:true,maxRetries:5}) })
for (const signal of ['SIGINT','SIGTERM']) process.on(signal,()=>process.exit(1))

const send=(body,headers)=>new Promise((resolve,reject)=>{
  const req=http.request({socketPath:at('engine/fleet.sock'),path:'/v1/call',method:'POST',headers},res=>{ const got=[]; res.on('data',x=>got.push(x)).on('error',reject).on('end',()=>resolve({status:res.statusCode,body:Buffer.concat(got)})) })
  req.on('error',reject).end(body)
})
async function start(){
  engine=spawn(fleetd,{env:{HOME:base,MARLOTTE_FLEET_HOME:at('engine')},stdio:'ignore'})
  for (let i=0;i<500;i++) try { return await send('{}',{'content-type':'application/json','content-length':2}) } catch { await new Promise(r=>setTimeout(r,20)) }
  throw Error('the disposable Engine did not answer')
}
const env={HOME:base,PATH:'/usr/bin:/bin',MARLOTTE_FLEET_HOME:at('engine')}
function run(...args){
  const {stdout,stderr}=spawnSync(marlotte,['--json',...args],{env,encoding:'utf8'}), reply=stdout && JSON.parse(stdout)
  assert.ok(reply?.ok,args.join(' ')+' '+stderr+stdout)
  return reply.result
}

// A result waiting under Needs you is its step's card, and all of that card is the result: its name, the words that name's
// press covers, and the buttons on top. `told` is what Below Deck has to say of it.
async function resultCard(page,told){
  const row=page.locator('main [data-needs] [data-need]:visible',{hasText:'Keep the tide table on this Mac'})
  for (const on of [row.locator('[data-now-says] > button'),row.locator('[data-now-band]'),row.getByRole('button',{name:'Discuss'})]) {
    const r=await on.boundingBox()
    await page.mouse.click(r.x+r.width/2,r.y+r.height/2,{button:'right'})
    assert.match(await page.locator('[data-module-menu]').innerText(),/^Work on Keep the tide table on this Mac/)
    await page.getByRole('menuitem',{name:/Below Deck/}).click()
    await told()
  }
  await row.getByRole('button',{name:'Keep the tide table on this Mac'}).click()
  await page.locator('main [data-view=step]:visible',{hasText:'The table opens with no connection'}).waitFor()
  await page.locator('nav').getByText('Tide alerts').first().click()
}

test('Below Deck shows what a real Engine keeps, and says what it does not',{timeout:180_000},async t=>{
  t.after(()=>{ engine?.kill('SIGKILL'); relay?.closeAllConnections(); relay?.close() })
  await start()
  // The enrolled home's socket, as the test addon expects it.
  relay=http.createServer(async(req,res)=>{ try { const got=[]; for await (const x of req) got.push(x); const reply=await send(Buffer.concat(got),req.headers); res.writeHead(reply.status,{'content-type':'application/json','content-length':reply.body.length}).end(reply.body) } catch { res.destroy() } })
  await new Promise((resolve,reject)=>relay.on('error',reject).listen(at('fixture/fleet.sock'),resolve))
  Object.assign(process.env,{STRUCTURE_SMOKE_BASE:base,STRUCTURE_SMOKE_OPEN:'enroll'})
  const lib={exports:{}}
  process.dlopen(lib,addon)
  const native=lib.exports.takeDesktop()

  // First mate holds its role with its own binding, and Engineer's name is only given.
  const owner={'marlotte-owner':fs.readFileSync(at('engine/private/owner.token'),'utf8').trim()}
  const ok=async(op,input,key)=>{ const body=JSON.stringify({op,v:1,input,idempotency_key:key}), reply=JSON.parse((await send(body,{'content-type':'application/json','content-length':Buffer.byteLength(body),...owner})).body); assert.ok(reply.ok,JSON.stringify(reply.error)); return reply.result }
  await ok('crew.register',{scope:{ship:'fixture'},role:'first-mate',title:'First mate'},'register')
  const {claim,code}=run('crew','claim','--ship','fixture','--role','first-mate','--provider','synthetic','--harness','test','--label','Test')
  await ok('crew.bind',{claim,code},'bind')
  const mate=['--binding',at('engine/bindings',claim+'.token')]
  const record=(who,kind,body,{voyage='tides',...more}={})=>run(...(who==='first-mate' ? [] : ['--caller',who]),'call','voyage.record','--op-version','2','--idempotency-key',randomUUID(),
    '--input',JSON.stringify({voyage,kind,body,level:'recorded',...more}),...(who==='first-mate' ? mate : [])).id

  // Trusted main's own Pages.
  const host=pages({native,ship:'fixture',hostDir:at('drafts'),submit:write=>write(),check(){},stopped:()=>false})
  const save=async(page,revision,title,parts)=>{ const said=await host.save(null,{id:randomUUID(),page,base:revision,title,parts:parts.map(([id,text],i)=>({key:id??'draft:'+i,id,text}))}); assert.equal(said.state,'saved',JSON.stringify(said)); return said.version }
  const first=await save(null,0,'How tides are shown',[[null,'The table is kept for seven days.'],[null,'It says how old it is.']])
  const [kept,old]=first.paragraphs.map(p=>p.id)
  await save(first.page,1,'How tides are shown',[[kept,'The table is kept for fourteen days.'],[old,'It says how old it is.'],[null,'It is for [Tide alerts](marlotte:voyage/tides).']])

  const step=(id,title,status,more={})=>({id,title,status,...more})
  record('first-mate','voyage',{title:'Tide alerts',status:'open',goal:'Nobody is caught by the tide'})
  const plan=record('first-mate','plan',{revision:1,steps:[step('store','Keep the table on this Mac','running',{role:'engineer',outcome:'It opens with no connection'})]},{refs:[{kind:'url',id:'marlotte:page/'+first.page}]})
  const given=record('first-mate','assignment',{step:'store',holder:{role:'engineer',provider:'claude'}})
  record('first-mate','plan',{revision:2,steps:[step('store','Keep the tide table on this Mac','running',{role:'engineer',outcome:'It opens with no connection'}),step('warn','Warn an hour before','waiting',{needs:['store']})]},{supersedes:plan,refs:[{kind:'url',id:'marlotte:page/'+first.page}]})
  const log=at('project/tides.log'); fs.writeFileSync(log,'ok')
  const back=record('agent:engineer','handback',{assignment:given,outcome:'The table opens with no connection',commits:['4f1c2d9'],claims:['Tested on this Mac']})
  record('agent:inspector','verification',{assignment:given,candidate:'4f1c2d9',command:'npm test tides',exit_code:0,run_by:'inspector',independent:true},{refs:[{kind:'file',id:log,sha256:createHash('sha256').update('ok').digest('hex')}]})
  record('first-mate','decision',{question:'How long before high water?',options:['Half an hour','An hour'],recommendation:'An hour',status:'requested',waiting_on:'owner'})

  // Two more that name the Page: one started from it and ended, and one whose plan has let it go since.
  const names={refs:[{kind:'url',id:'marlotte:page/'+first.page}]}, ended={voyage:'charts'}, gone={voyage:'harbor'}
  const begun=record('first-mate','voyage',{title:'Print the charts',status:'open'},{...ended,...names})
  record('first-mate','voyage',{title:'Print the charts',status:'done'},{...ended,supersedes:begun})
  record('first-mate','voyage',{title:'Paint the harbor',status:'open'},gone)
  const once=record('first-mate','plan',{revision:1,steps:[step('one','Paint the wall','waiting')]},{...gone,...names})
  record('first-mate','plan',{revision:2,steps:[step('one','Paint the wall','waiting')]},{...gone,supersedes:once})

  // The app's own reader of the journal, and the view it makes of it.
  // With no Engine's program beside it, this one starts none once the Engine is gone.
  const alone=at('alone/marlotte'); fs.mkdirSync(path.dirname(alone),{mode:0o700}); fs.copyFileSync(marlotte,alone); fs.chmodSync(alone,0o700)
  const binding={cli:alone,cliHash:createHash('sha256').update(fs.readFileSync(alone)).digest('hex'),home:at('engine'),repo:at('project')}, handlers={}
  const port=await journal.open({buildPlan:{journal:{...binding,voyage:'tides'}}},(name,fn)=>{ handlers[name]=fn },()=>{},{poll:3600e3})
  t.after(()=>port.close())
  let view
  for (let i=0;i<100 && view?.state!=='ready';i++) { view=(await handlers['operator-read']()).journal; if (view?.state!=='ready') await new Promise(r=>setTimeout(r,50)) }
  assert.equal(view.state,'ready')
  const under=deck({engine:journal.reader(binding),hostDir:at('host'),homes:[base],log:history(),engineHome:null,app:{build:'abc',profile:'test',pid:7,runtime:'45',engineHome:null,folder:'/example'}})
  const store=reportStore({native,ship:'fixture',hostDir:at('host'),submit:write=>write(),check(){},stopped:()=>false})
  const notes=reports({store,build:{version:'1',channel:'test',commit:'a'.repeat(40)},parts:JSON.parse(fs.readFileSync(path.join(process.env.MARLOTTE_DIALOGUE_STAGE,'parts.json'))),log:history(),engineHome:null,capture:()=>page.screenshot({type:'jpeg'})})
  const calls={list:host.list,latest:host.latest,read:host.page,draft:host.draft,keep:host.keep,discard:host.discard,'use-saved':host.useSaved,save:host.save}
  const plainly=a=>a.map(x=>x??undefined)
  // What the panel asked the Engine for: each leaves a receipt there.
  const asked=[]

  const browser=await pw.chromium.launch({executablePath:EXE,args:['--disable-background-networking']})
  t.after(()=>browser.close())
  let naming=page=>handlers['journal-naming']({},page)
  const said=[{kind:'you',text:'Keep it for two weeks.',about:{kind:'Page',id:first.page,name:'How tides are shown'}},{kind:'role',text:'Done. It is in [How tides are shown](marlotte:page/'+first.page+').'}]
  const {page}=await open(browser,{width:1440,height:900,ship:'fixture',journal:view,statusOnly:true,naming:page=>naming(page),own:said,crew:{state:'ready',roles:[{name:'first-mate',title:'First mate',status:'idle',own:true,running:true,thread:[]}]},
    pages:(name,...a)=>{ if (name==='read') asked.push('page '+a[1]); return calls[name]({},...plainly(a)) },feedback:(name,...a)=>name.startsWith('deck-') ? (name==='deck-records' && asked.push('records'), under[name.slice(5)]({},...plainly(a))) : notes[name]({},...plainly(a))})
  const side=page.locator('[data-deck]'), title=side.locator('h2'), side1=side.locator('[data-deck-map] > :nth-child(1)'), side2=side.locator('[data-deck-map] > :nth-child(3)')
  const shoot=name=>shots && page.waitForTimeout(400).then(()=>page.screenshot({path:path.join(shots,'real-'+name+'.png')}))
  const inspect=async el=>{ await el.click({button:'right'}); await page.getByRole('menuitem',{name:/Below Deck/}).click(); await side.locator('footer [data-deck-act=raw]').waitFor() }
  // Text has the Mac's own menu, which is opened here and leaves the pointer somewhere else.
  const onText=async el=>{ await el.click({button:'right'}); await page.mouse.move(5,5); await page.evaluate(()=>window.__press.menu('here:deck')); await side.locator('footer [data-deck-act=raw]').waitFor() }
  const is=async(name,...all)=>{ await page.waitForFunction(name=>document.querySelector('[data-deck] h2')?.textContent===name && document.querySelector('[data-deck] footer [data-deck-act=raw]'),name); const text=await side.innerText(); for (const x of all) assert.match(text,x) }
  const to=async name=>{ await side.locator('[data-deck-map]').getByRole('button',{name}).first().click() }
  const shut=async()=>{ await side.locator('[data-deck-act=close]').click(); await side.waitFor({state:'detached'}) }

  const leave=async(open,words)=>{ const write=page.locator('[data-note-mode] textarea'); await open(); await write.waitFor(); await page.keyboard.type(words); await page.keyboard.press('Enter'); await write.waitFor({state:'detached'}); await page.waitForTimeout(600) }
  const part=(name,run)=>t.test(name,async()=>{ try { await run() } catch (e) { if (shots) await page.screenshot({path:path.join(shots,'failed-'+name.slice(0,12).replace(/\W/g,'-')+'.png')}); throw e } })
  await part('a Voyage: its goal, who started it, its Page, its steps and its question',async()=>{
    await page.locator('nav').getByText('Tide alerts').first().click()
    await inspect(page.locator('main h1:visible',{hasText:'Tide alerts'}))
    await is('Tide alerts',/Its goal: Nobody is caught by the tide\./,/First mate started it today at/,/0 of 2 steps accepted/,/2 need you/)
    assert.match(await side1.innerText(),/How tides are shown\s+Its plan names it/)
    assert.match(await side2.innerText(),/Keep the tide table on this Mac\s+Waiting on you[\s\S]*How long before high water\?\s+Waiting on you[\s\S]*Warn an hour before\s+Not started/)
    await shoot('voyage')
  })
  await part('a step: its outcome, its holder among the facts, its check, and what waits for it',async()=>{
    await to(/Keep the tide table/)
    await is('Keep the tide table on this Mac',/Waiting on you/,/Part of Tide alerts\. When it’s done: It opens with no connection\./,/First mate planned it today at/,/Given to\s+Engineer, Claude/,/Its check passed/,/What was handed back/)
    assert.doesNotMatch(await side.locator('[data-deck-map]').innerText(),/Engineer/)
    assert.match(await side2.innerText(),/Result of step 1\s+Waiting on you[\s\S]*Warn an hour before\s+Waits for it/)
    assert.equal((await side.innerText()).split('The table opens with no connection').length,2,'its report is said once')
    assert.match(await side.locator('[data-deck-diff]').first().innerText(),/Keep the table on this Mac[\s\S]*Keep the tide table on this Mac/)
    await shoot('step')
  })
  await part('what was handed back, and by whom',async()=>{
    await to(/Result of step 1/)
    await is('Work on Keep the tide table on this Mac',/Engineer handed it back today at/,/Tested on this Mac/)
    await side.locator('[data-deck-act=raw]').click()
    await side.locator(`[data-record] > summary`).last().click()
    assert.ok((await side.locator('[data-record] pre').innerText()).includes(back))
    await shoot('result')
  })
  await part('a question: who asked it, and the choices',async()=>{
    await side.locator('[data-deck-act=back]').click(); await is('Keep the tide table on this Mac')
    await side.locator('[data-deck-act=back]').click(); await is('Tide alerts')
    await to(/How long before/)
    await is('How long before high water?',/First mate recommends: An hour/,/First mate asked it today at/,/Your choices\s+Half an hour\s+An hour/,/Waiting on you/)
    assert.equal(await side.locator('[data-deck-changes]').count(),0,'being asked is all that happened, and it is said above')
    await side.getByRole('button',{name:'First mate',exact:true}).first().click()
    await is('First mate')
    await side.locator('[data-deck-act=back]').click(); await is('How long before high water?')
    assert.equal(await side.locator('[data-record]').count(),0)
    await shoot('question')
    await shut()
  })
  await part('a result waiting for him, from its row and from the Voyage’s menu',async()=>{
    await page.locator('nav').getByText('Tide alerts').first().click()
    await resultCard(page,async()=>{ await is('Work on Keep the tide table on this Mac',/Waiting on you/); await shut() })
    await page.locator('main h1:visible',{hasText:'Tide alerts'}).click({button:'right'})
    await page.getByRole('menuitem',{name:'Needs you, 2'}).hover()
    await page.getByRole('menuitem',{name:'How long before high water?, Question'}).waitFor()
    await shoot('waiting')
    await page.getByRole('menuitem',{name:'Review step 1, Keep the tide table on this Mac, Result'}).click()
    await page.locator('main [data-view=step]:visible',{hasText:'The table opens with no connection'}).waitFor()
    await page.locator('nav').getByText('Tide alerts').first().click()
  })
  await part('a crew member: its step and its records',async()=>{
    await inspect(page.locator('main h1:visible',{hasText:'Tide alerts'})); await is('Tide alerts')
    await side.locator('[data-deck-changes]').getByRole('button',{name:'Engineer',exact:true}).first().click()
    await is('Engineer',/A member of your crew/,/Keep the tide table on this Mac/)
    assert.doesNotMatch(await side.innerText(),/Not recorded|Nothing recorded/)
    await shoot('crew')
    await shut()
    // Waiting for an answer is said as everywhere else, though the session is still busy.
    await page.evaluate(()=>{ const p=window.__press; Object.assign(p.crew.roles[0],{status:'waiting',busy:true}); p.tell('crew') })
    await page.locator('nav').getByText('Waiting on you').waitFor()
    await page.locator('nav').getByText('First mate').first().click({button:'right'})
    await page.getByRole('menuitem',{name:/Below Deck/}).click(); await is('First mate',/Waiting on you/); assert.doesNotMatch(await side.innerText(),/Working/)
    await shoot('crew-waiting')
    await shut()
    await page.evaluate(()=>{ const p=window.__press; Object.assign(p.crew.roles[0],{status:'idle',busy:false}); p.tell('crew') })
  })
  await part('a Page: who wrote it, what changed between its versions, and the Voyage that follows it',async()=>{
    await page.locator('nav').getByText('How tides are shown').first().click()
    await onText(page.locator('main [aria-label="Page title"]:visible'))
    await is('How tides are shown',/You wrote it today at/,/Version 2, today at/)
    const joined=async()=>[await side1.innerText(),await side2.innerText()].join('\n'), seen=await joined()
    assert.match(await side2.innerText(),/Tide alerts\s+Its plan names this Page/)
    assert.match(await side2.innerText(),/Print the charts\s+Named when it started/)
    assert.doesNotMatch(seen,/Paint the harbor/)
    assert.match(await side.locator('[data-deck-changes]').innerText(),/You changed 1 block and added 1 block[\s\S]*kept for seven days[\s\S]*kept for fourteen days[\s\S]*You wrote the first version/)
    await shoot('page')
    await shut()
    assert.equal((await host.arrange(null,first.page,0,{kind:'move',place:{kind:'voyage',id:'tides'}})).state,'arranged')
    await page.evaluate(id=>window.__heard['pages-changed'].forEach(f=>f({},id)),first.page); await page.waitForTimeout(500)
    await onText(page.locator('main [aria-label="Page title"]:visible')); await is('How tides are shown',/A Page in Tide alerts/,/Moved\s+You, today at/)
    await shoot('page-moved')
    await shut()
    assert.equal((await host.arrange(null,first.page,1,{kind:'move',place:{kind:'ship'}})).state,'arranged')
    await page.evaluate(id=>window.__heard['pages-changed'].forEach(f=>f({},id)),first.page); await page.waitForTimeout(500)
    // The same with another Voyage open.
    const other=await page.evaluate(()=>{ const p=window.__press, was=p.journal, to=was.voyages.find(v=>v.slug==='harbor'); p.journal={...was,voyage:{...was.voyage,...to},steps:[],decisions:[],earlier:[]}; p.tell('voyage-changed'); return was })
    await onText(page.locator('main [aria-label="Page title"]:visible')); await is('How tides are shown')
    assert.equal(await joined(),seen)
    await shut()
    // One that can't be read is named, and nothing is said to be missing.
    naming=async()=>({voyages:[],unread:['Paint the harbor']})
    await onText(page.locator('main [aria-label="Page title"]:visible')); await is('How tides are shown',/Marlotte couldn’t check “Paint the harbor” for this Page/)
    assert.doesNotMatch(await side.innerText(),/Nothing recorded after it/)
    await shoot('page-unread')
    await shut()
    naming=page=>handlers['journal-naming']({},page)
    await page.evaluate(was=>{ window.__press.journal=was; window.__press.tell('voyage-changed') },other)
  })
  await part('a block: its Page, who wrote it and its own changes alone',async()=>{
    const line=page.locator('main [data-page-block]:visible')
    await onText(line.first())
    await is('The table is kept for fourteen days.',/A paragraph in How tides are shown/,/You wrote it today at .*, with the first version of the Page/)
    assert.doesNotMatch(await side.locator('[data-deck-changes]').innerText(),/It says how old|Tide alerts/)
    await shoot('block')
    await shut()
    await leave(async()=>{ await line.nth(1).click({button:'right'}); await page.mouse.move(5,5); await page.evaluate(()=>window.__press.menu('here:note')) },'Say it in hours')
    await onText(line.nth(1)); await is('It says how old it is.',/A note on it\s+Say it in hours\s+Today at/); await shoot('block-note'); await shut()
    await onText(line.first()); await is('The table is kept for fourteen days.'); assert.doesNotMatch(await side.innerText(),/Say it in hours/); await shut()
    await onText(line.nth(2))
    await is('It is for Tide alerts.')
    assert.match(await side1.innerText(),/Tide alerts\s+Linked in it/)
    await shut()
  })
  await part('a Page of many versions is read a few at a time, and nothing is asked again while nothing changes',async()=>{
    let v=await save(null,0,'Harbor log',[[null,'Line 1'],[null,'Kept']])
    for (let n=2;n<=30;n++) v=await save(v.page,v.revision,'Harbor log',v.paragraphs.map((p,i)=>[p.id,i ? p.text : 'Line '+n]))
    await page.evaluate(id=>window.__heard['pages-changed'].forEach(f=>f({},id)),v.page)
    await page.locator('nav').getByText('Harbor log').first().click()
    const line=page.locator('main [data-page-block]:visible')
    await line.first().waitFor(); await page.waitForTimeout(500)
    asked.length=0
    await onText(page.locator('main [aria-label="Page title"]:visible'))
    await is('Harbor log',/Read from 5 of 30 saved versions/,/You wrote it today at/)
    assert.equal(asked.length,5,asked.join())
    await shoot('versions')
    await side.getByRole('button',{name:'Read earlier versions'}).click()
    await side.getByText('Read from 15 of 30 saved versions.').waitFor()
    assert.equal(asked.length,15,asked.join())
    await page.waitForTimeout(11_500)
    assert.equal(asked.length,15,'nothing changed, so nothing was asked')
    await shut()
    // The line goes while the panel is open on it.
    await onText(line.nth(1)); await is('Kept')
    await save(v.page,v.revision,'Harbor log',[[v.paragraphs[0].id,v.paragraphs[0].text]])
    await page.evaluate(id=>window.__heard['pages-changed'].forEach(f=>f({},id)),v.page)
    await side.getByText(/You took this line out of the Page today at/).waitFor()
    assert.equal(await side.evaluate(el=>el.hasAttribute('data-more')),false,'one sentence is shown whole')
    assert.equal(await side.getByRole('button',{name:'Show it'}).count(),0,'nothing is left to show')
    assert.equal(await side.locator('> footer').isVisible(),false,'an empty foot')
    await shoot('taken-out')
    await shut()
  })
  await part('a message: what it was sent about, and what it links to',async()=>{
    await page.locator('nav').getByText('First mate').first().click()
    const line=page.locator('[data-own-item]:visible')
    await line.first().waitFor()
    await inspect(line.first())
    await is('“Keep it for two weeks.”',/Message from you/,/It was sent about How tides are shown/)
    assert.doesNotMatch(await side.innerText(),/Not recorded/)
    await shoot('message')
    await shut()
    await leave(async()=>{ await line.first().click({button:'right'}); await page.getByRole('menuitem',{name:'Add a note'}).click() },'Two weeks it is')
    await inspect(line.first()); await is('“Keep it for two weeks.”',/A note on it\s+Two weeks it is\s+Today at/); await shoot('message-note'); await shut()
    await inspect(line.nth(1))
    await is('“Done. It is in How tides are shown.”',/Message from First mate/)
    assert.doesNotMatch(await side.innerText(),/Not recorded/)
    assert.match(await side2.innerText(),/How tides are shown\s+Linked in it/)
    await shut()
  })
  await part('a result is accepted by itself, and one handed back after it waits again',async()=>{
    const under1=async(...all)=>{ await page.locator('nav').getByText('Tide alerts').first().click(); await inspect(page.locator('main h1:visible',{hasText:'Tide alerts'})); await is('Tide alerts'); await to(/Keep the tide table/); await is('Keep the tide table on this Mac',...all) }
    record('person:owner','acceptance',{assignment:given,accepted_by:'owner',judgment:'It opens'})
    // Recorded under his name by a program, so it is told as that and counts for nothing.
    await under1(/In progress/,/Accepted it under your name, not pressed here/)
    assert.doesNotMatch(await side.innerText(),/Why it was accepted|Done by/)
    await shut()
    record('agent:engineer','handback',{assignment:given,outcome:'The table opens faster',commits:['5a2d3e1']})
    await under1(/Waiting on you/,/The table opens faster/)
    await to(/Result of step 1/); await is('Work on Keep the tide table on this Mac',/Waiting on you/)
    assert.doesNotMatch(await side.innerText(),/npm test tides/,'that check was of the result before')
    await shoot('again')
    await shut()
  })
  await part('with the Engine away it says from when it is, and says so of what was never read',async()=>{
    await inspect(page.locator('main h1:visible',{hasText:'Tide alerts'})); await is('Tide alerts')
    engine.kill('SIGKILL'); await new Promise(r=>engine.once('exit',r))
    await page.evaluate(()=>{ const p=window.__press; p.change({...p.journal,voyage:{...p.journal.voyage,recorded:new Date().toISOString()}}) })
    await side.getByText(/The Engine isn’t answering\. This is from today at/).waitFor()
    await shoot('away')
    await shut()
  })
  assert.deepEqual(await page.evaluate(()=>window.__press.errors),[])
})
