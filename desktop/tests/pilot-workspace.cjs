'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs'), {join}=require('node:path')
const cp=require('node:child_process')
const {enroll}=require('./fixture-enroll.cjs')
const storage=require('../crew-state.cjs')
const {reserveWorktree}=require('../crew-supervisor.cjs')
const {EventEmitter}=require('node:events')

function fixture(t) {
  const base=fs.mkdtempSync('/private/tmp/d21-crew-')
  t.after(()=>fs.rmSync(base,{recursive:true,force:true}))
  function dir(...names){
    const path=join(base,...names)
    fs.mkdirSync(path,{recursive:true,mode:0o700})
    return path
  }
  const home=dir('home'),repo=dir('repo'),ship='demo'
  const host=dir('home.crew-hosts',ship)
  const root=dir('home.crew-worktrees',ship,'engineer')
  enroll({home,repo,ship})
  const config={home,repo,ship,...storage.stage({home,repo,ship})}
  const state={head:'a'.repeat(40),branch:'refs/heads/example',linked:true}
  // Synthetic Git responses only. Real enrollment, lock, directory and
  // worktree backpointer checks, with no repository or checkout created.
  const common=dir('repo','.git'), admin=dir('repo','.git','worktrees','engineer')
  fs.writeFileSync(join(root,'.git'),'gitdir: '+admin+'\n')
  fs.writeFileSync(join(admin,'gitdir'),join(root,'.git')+'\n')
  t.mock.method(cp,'execFileSync',require('./fixture-pilot.cjs').git(repo,root,state))
  const choice={role:'engineer',entry:'ve_3',step:'a'}
  const facts={config,branch:'example',worktree:root,baseline:state.head}
  function pin() {
    const ctl=new AbortController()
    return {...choice,signal:ctl.signal,release:()=>ctl.abort(),current:()=>!ctl.signal.aborted,
      key:'f'.repeat(64),workspace:()=>facts,present:()=>{}}
  }
  const parent=Object.assign(new EventEmitter(),{isDestroyed:()=>false,webContents:{}})
  const options={parent,current:()=>true,signal:new AbortController().signal,task:'Change one number'}
  return {config,root,host,state,choice,facts,pin,options}
}
test('one role lock excludes another pilot, supervisor and sibling worktree user',t=>{
  const {host,root,pin}=fixture(t)
  const {reserve}=require('../pilot-workspace.cjs')
  const first=pin(), active=reserve(first)
  assert.equal(active.current(),true)
  assert.throws(()=>reserve(pin()))
  assert.throws(()=>reserveWorktree(host,'engineer',root))
  assert.throws(()=>reserveWorktree(host,'reviewer',root))
  assert.equal(active.current(),true)
  first.release()
  assert.equal(active.current(),false)
  const again=reserve(pin())
  assert.equal(again.stage,active.stage)
  active.close()
  assert.equal(again.current(),true)
  again.close()
})
for (const fault of ['lock','directory','enrollment','baseline','branch','link','recorded tree','stage']) {
  test('workspace invalidates on '+fault,t=>{
    const {host,root,state,config,pin,facts}=fixture(t)
    const {reserve}=require('../pilot-workspace.cjs')
    if(fault==='recorded tree'){facts.worktree=config.repo;assert.throws(()=>reserve(pin()));return}
    const held=reserve(pin())
    if(fault==='lock')fs.unlinkSync(join(host,'engineer.lock'))
    if(fault==='enrollment')fs.unlinkSync(join(host,'desktop-roots-v2'))
    if(fault==='directory')fs.renameSync(root,root+'-moved')
    if(fault==='stage')fs.chmodSync(held.stage,0o755)
    if(fault==='branch')state.branch='refs/heads/other'
    if(fault==='baseline')state.head='b'.repeat(40)
    if(fault==='link')state.linked=false
    assert.equal(held.current(),false)
    held.close()
  })
}
test('an uncertain prior role lock is never replaced',t=>{
  const {host,pin}=fixture(t)
  const prior=join(host,'engineer.lock')
  fs.writeFileSync(prior,'unknown')
  assert.throws(()=>require('../pilot-workspace.cjs').reserve(pin()))
  assert.equal(fs.readFileSync(prior,'utf8'),'unknown')
})

test('enrolled source alone reaches a turn, with no Git calls per byte, then the same copy can reopen',async t=>{
  const f=fixture(t), {enrolledReview}=require('../pilot-turn.cjs')
  const {connector}=require('../text-connector.cjs')
  const cwd=join(f.host,'empty')
  fs.mkdirSync(cwd,{mode:0o700})
  const source=join(f.root,'one.cjs')
  fs.writeFileSync(source,'const value = 8')
  const picked=async()=>({canceled:false,filePaths:[source]})
  const seen=[]
  let repeat, confirmations=0
  const journal={pinAssignment(){ return {...f.pin(),async confirm(){confirmations++},watchWorkspace(check){assert.ok(check())},present(_sender,change,_signal,rerun){seen.push(change);repeat=rerun}} }}
  const open=()=>enrolledReview(journal,f.choice,{...f.options,root:f.config.repo,stage:f.config.repo})
  const first=open()
  assert.throws(open)
  const turn=await first.pick(connector.session({isolatedWorktree:cwd}),picked,async (_,p)=>({response:p.buttons[1]==='Stage copy once'?1:0}))
  const req=JSON.parse(JSON.parse(turn.line).message.content[0].text.split('\n')[1])
  assert.equal(req.source,'const value = 8')
  const text=JSON.stringify([req.id,'const value = 10']),session_id='fixture'
  const rows=[{type:'system',subtype:'init',session_id,permissionMode:'default',model:'fixture',cwd,apiKeySource:'none',tools:[],mcp_servers:[],plugins:[]},
    {type:'assistant',session_id,message:{content:[{type:'text',text}]}},
    {type:'result',session_id,subtype:'success',is_error:false,result:text}]
  const calls=cp.execFileSync.mock.callCount()
  for(const byte of Buffer.from(rows.map(x=>JSON.stringify(x)+'\n').join('')))assert.ok(turn.push(Buffer.of(byte)))
  assert.equal(cp.execFileSync.mock.callCount(),calls)
  const outcome=turn.close({code:0,signal:null})
  assert.equal(seen[0].copy,'proposed')
  assert.throws(open)
  assert.ok(first.decisionItem().click(null,f.options.parent))
  const staged=await outcome
  assert.equal(confirmations,3) // before first sheet, before staging, before publishing
  assert.equal(staged.check,'not-run')
  assert.equal(seen[1].copy,'saved')
  assert.equal(fs.readFileSync(source,'utf8'),req.source)
  assert.deepEqual(fs.readdirSync(f.config.repo),['.git'])
  const retry=async()=>{
    const fresh=journal.pinAssignment()
    try { return await repeat(fresh,async()=>{assert.throws(open)}) }
    finally { fresh.release() }
  }
  const competing=open()
  await assert.rejects(retry())
  assert.equal(fs.existsSync(join(f.host,'engineer.lock')),true)
  competing.stop()
  assert.equal(await retry(),'not-run')
  assert.equal(fs.existsSync(join(f.host,'engineer.lock')),false)
  const again=open()
  const prompts=[]
  const result=await again.resume(async (_,p)=>{prompts.push(p.buttons[1]);return {response:prompts.length===1?1:0}},picked)
  assert.deepEqual(prompts,['Review check','Check once'])
  assert.deepEqual(result,staged)
  f.state.head='a'.repeat(40)===f.facts.baseline?'b'.repeat(40):'a'.repeat(40)
  await assert.rejects(retry())
  assert.deepEqual(prompts,['Review check','Check once'])
  assert.equal(fs.existsSync(join(f.host,'engineer.lock')),false)
})

test('a fresh process recovers a dead childless review lock only',t=>{
  const {host,root,pin}=fixture(t)
  const script="require('./desktop/crew-supervisor.cjs').reserveWorktree(process.argv[1],'engineer',process.argv[2])"
  cp.execFileSync(process.execPath,['-e',script,host,root],{cwd:join(__dirname,'../..')})
  assert.equal(fs.existsSync(join(host,'engineer.lock')),true)
  const held=require('../pilot-workspace.cjs').reserve(pin())
  assert.ok(held.current())
  held.close()
  assert.equal(fs.existsSync(join(host,'engineer.lock')),false)
})

test('a stale lock substituted during reclaim is never consumed',t=>{
  const {host,root}=fixture(t)
  const file=join(host,'engineer.lock')
  const child="require('./desktop/crew-supervisor.cjs').reserveWorktree(process.argv[1],'engineer',process.argv[2])"
  cp.execFileSync(process.execPath,['-e',child,host,root],{cwd:join(__dirname,'../..')})
  const rename=fs.renameSync
  const next={...JSON.parse(fs.readFileSync(file)),purpose:'worker',nonce:'different'}
  t.mock.method(fs,'renameSync',(from,to)=>{
    if(from===file)fs.writeFileSync(from,JSON.stringify(next))
    return rename(from,to)
  })
  assert.throws(()=>reserveWorktree(host,'engineer',root))
  assert.deepEqual(JSON.parse(fs.readFileSync(file)),next)
})

test('disposable source stage, Crew menu, private check, replay and journal reopen without a launcher',async t=>{
  const f=fixture(t)
  const {home,repo}=f.config
  const base=join(home,'..'), cli=join(base,'cli')
  const slug='review-changes', at='2026-12-22T15:00:00Z'
  const voyage={voyage:slug,title:'Review changes',scope:'ship',status:'open',level:'recorded',entries:3,through:3,last_recorded_at:at}
  const steps=[{id:'a',title:'Keep a private comparison on its assigned step',status:'running'}]
  const holder={role:'engineer'}
  const entries=['voyage','plan','assignment'].map((kind,i)=>({
    id:'ve_'+(i+1),seq:i+1,voyage:slug,kind,level:'recorded',trust:'asserted',
    caller:'agent:first-mate',occurred_at:at,recorded_at:at,key:'k'+i,
    body:[voyage,{revision:1,steps},{step:'a',holder}][i]
  }))
  const brief={voyage,plan:{entry:'ve_2',revision:1,steps},assignments:[
    {entry:'ve_3',step:'a',holder,level:'recorded',last_kind:'assignment',last_recorded_at:at}],
    decisions:[],handbacks:[],omitted:{steps:0,assignments:0,decisions:0,handbacks:0}}
  const answers={'voyage.list':{voyages:[voyage]},'voyage.brief':brief,'voyage.entries':{entries}}
  const records=join(base,'test-records.json')
  fs.writeFileSync(records,JSON.stringify(answers))
  fs.writeFileSync(cli,`#!${process.execPath}
const op=process.argv[6],v=Number(process.argv[process.argv.indexOf('--op-version')+1])
const result=JSON.parse(require('node:fs').readFileSync(${JSON.stringify(records)},'utf8'))[op]
if(!result)process.exit(1)
console.log(JSON.stringify({ok:true,result,receipt:{id:'r',op,v,caller:{kind:'app',id:'observer',via:'socket',uid:501},at:'now',outcome:'ok'}}))
`,{mode:0o700})
  const args=['desktop/package.mjs',base,'stage','test','review',cli,home,repo,slug]
  const opts={cwd:join(__dirname,'../..'),env:{PATH:process.env.PATH,HOME:base}}
  cp.execFileSync(process.execPath,args,opts)
  const src=join(base,'stage','src'), pkg=require(join(src,'package.json'))
  assert(!pkg.buildPlan.journal.crew && !pkg.buildPlan.journal.state)
  for(const name of ['crew-host','crew-runtime','text-connector','claude-connector'])
    assert.equal(fs.existsSync(join(src,name+'.cjs')),false)
  const {menu,original}=require(join(src,'pilot-menu.cjs'))
  const file=join(f.root,'review-policy.cjs')
  fs.writeFileSync(file,original)
  const parent=f.options.parent,dialogs=[]
  let owner=true
  const dialog={
    async showOpenDialog(){return {canceled:false,filePaths:[file]}},
    async showMessageBox(win,p){
      assert.equal(win,parent)
      dialogs.push(p.buttons?.[1]??p.message)
      return {response:1}
    },
  }
  async function open(){
    const h={}
    const port=await require(join(src,'journal.cjs')).open(pkg,(key,fn)=>h[key]=fn,()=>{},{poll:360000})
    t.after(()=>port.close())
    const read=()=>h['operator-read'](parent.webContents).journal.localChange
    assert.equal(h['sitting-act'],undefined)
    const actions=menu(port,win=>owner && win===parent,dialog).submenu
    const click=(n,win=parent)=>actions[n].click(null,win)
    return {port,h,read,click}
  }
  const a=await open()
  assert.deepEqual(await a.port.pilotChoice(),f.choice)
  const dismissed=a.port.pilotChoice()
  a.port.dismiss()
  assert.equal(await dismissed,null)
  // A menu selection is about the exact assignment, even if all titles match.
  const several=structuredClone(answers)
  const rows=several['voyage.entries'].entries
  for(const id of ['b','c','d']){
    const seq=rows.length+1, entry='ve_'+seq
    rows[1].body.steps.push({...steps[0],id})
    rows.push({...rows[2],seq,id:entry,key:'k'+seq,body:{step:id,holder}})
    several['voyage.brief'].assignments.push({...brief.assignments[0],entry,step:id})
  }
  several['voyage.list'].voyages[0].through=several['voyage.list'].voyages[0].entries=rows.length
  const publish=()=>fs.writeFileSync(records,JSON.stringify(several))
  publish()
  await assert.rejects(a.port.pilotChoice())
  await assert.rejects(a.port.pilotChoice(()=>-1))
  assert.deepEqual(await a.port.pilotChoice(opts=>{
    assert.deepEqual(opts.map(x=>x.number),[1,2,3,4])
    assert.equal(new Set(opts.map(x=>x.title)).size,1)
    return 3
  }),{step:'d',entry:'ve_6',role:'engineer'})
  let pickerCalls=0
  const decisions=[4,1]
  const chooser=menu(a.port,()=>true,{
    async showMessageBox(_,p){
      assert.ok(p.buttons)
      assert.equal(p.defaultId,0)
      assert.equal(p.cancelId,0)
      if(decisions.length===2)assert.equal(p.buttons.at(-1),'More steps')
      else {
        assert.equal(p.buttons[1],'Step 4')
        // A replacement arrives while the sheet is still open. No poll.
        rows[5].id='ve_99'
        several['voyage.brief'].assignments[3].entry='ve_99'
        publish()
      }
      return {response:decisions.shift()}
    },
    async showOpenDialog(){pickerCalls++;return {canceled:true}}
  }).submenu[0]
  assert.equal(await chooser.click(null,parent),false)
  assert.deepEqual(decisions,[])
  assert.equal(pickerCalls,0)
  assert.equal(fs.existsSync(join(f.host,'engineer.lock')),false)
  // Other running steps still exist, but only the last one is eligible.
  for(const item of several['voyage.brief'].assignments.slice(0,3))item.last_kind='verification'
  publish()
  const decline=opts=>{
    assert.deepEqual(opts.map(x=>x.number),[4])
    return null
  }
  assert.equal(await a.port.pilotChoice(decline),null)
  assert.equal(await a.port.pilotChoice(decline),null)
  fs.writeFileSync(records,JSON.stringify(answers))
  assert.equal(await a.port.pilotChoice(opts=>{
    assert.deepEqual(opts.map(x=>x.number),[1])
    return null
  }),null)
  owner=false
  assert.equal(await a.click(0),false)
  owner=true
  // The owner may leave a diff open while the Voyage goes on hold.
  // No observer notification arrives before the menu action.
  const delayed=a.click(0)
  for(let i=0;i<200 && !a.read();i++)await new Promise(done=>setTimeout(done,10))
  assert.equal(a.read()?.copy,'proposed')
  const beforeHold=dialogs.length
  voyage.status='held'
  fs.writeFileSync(records,JSON.stringify(answers))
  assert.equal(a.click(1),true)
  assert.equal(await delayed,false)
  assert.equal(a.read(),undefined)
  assert.equal(dialogs.length,beforeHold)
  assert.equal(fs.existsSync(join(f.host,'engineer.lock')),false)
  assert.equal(fs.readFileSync(file,'utf8'),original)
  voyage.status='open'
  fs.writeFileSync(records,JSON.stringify(answers))
  await a.port.refresh()
  const pending=a.click(0)
  for(let i=0;i<200 && !a.read();i++)await new Promise(done=>setTimeout(done,10))
  assert.equal(a.read()?.copy,'proposed',JSON.stringify(dialogs))
  assert.equal(a.click(1,{}),false)
  assert.equal(await a.click(0),false)
  assert.equal(a.click(1),true)
  assert.ok(await pending,JSON.stringify(dialogs))
  assert.equal(a.read().check,'passed')
  assert.ok(dialogs.includes('Stage copy once'))
  assert.equal(dialogs.at(-1),'Check once')
  assert.equal(fs.readFileSync(file,'utf8'),original)
  const ticket=a.read().ticket
  assert.ok(await a.h['journal-recheck'](parent.webContents,ticket))
  assert.deepEqual(a.read().runs,['passed','passed'])
  assert.equal(dialogs.at(-1),'Check once')
  await a.port.close()
  cp.execFileSync(process.execPath,[join(__dirname,'fixture-pilot.cjs'),src,ticket],{
    env:{PATH:'/usr/bin:/bin',HOME:base},timeout:15000
  })
  assert.equal(fs.existsSync(join(f.host,'engineer.lock')),false)
  const b=await open()
  assert.equal(b.read(),undefined)
  assert.equal(await b.h['journal-recheck'](parent.webContents,ticket),false)
  const n=dialogs.length
  assert.equal(await b.click(2),true)
  assert.ok(dialogs.slice(n).includes('Review check'))
  assert.equal(dialogs.at(-1),'Check once')
  assert.deepEqual(b.read().runs,Array(4).fill('passed'))
  assert.equal(fs.existsSync(join(f.host,'engineer.lock')),false)
  assert.equal(fs.readFileSync(file,'utf8'),original)
  const {promise,resolve}=Promise.withResolvers()
  const show=dialog.showMessageBox
  dialog.showMessageBox=async (_,opts)=>{
    resolve(opts.signal)
    return new Promise(done=>opts.signal.addEventListener('abort',()=>done({response:1})))
  }
  const checking=b.h['journal-recheck'](parent.webContents,b.read().ticket)
  const signal=await promise
  b.click(3,{})
  assert.equal(signal.aborted,false)
  b.click(3)
  assert.equal(signal.aborted,true)
  assert.equal(await checking,false)
  assert.equal(fs.existsSync(join(f.host,'engineer.lock')),false)
  dialog.showMessageBox=show
  // A valid recovery record for a different proposal must still be refused.
  const stage=join(f.host,fs.readdirSync(f.host).find(name=>name.startsWith('pilot-')))
  const candidate=join(stage,'review-policy.cjs'), record=join(stage,'.review.json')
  const other='module.exports = () => true'
  fs.writeFileSync(candidate,other)
  const st=fs.statSync(candidate,{bigint:true})
  const copy=[st.dev,st.ino,st.ctimeNs,require('node:crypto').createHash('sha256').update(other).digest('hex')].join(':')
  fs.writeFileSync(record,JSON.stringify({...JSON.parse(fs.readFileSync(record)),copy}))
  const count=dialogs.length
  assert.equal(await b.click(2),false)
  assert.deepEqual(dialogs.slice(count),['Offline review unavailable'])
  await b.port.close()
})

test('saved observations bind the exact revision and record, and a refresh drops a stale pass',t=>{
  const f=fixture(t)
  const {evidence,command,name,sha}=require('../pilot-evidence.cjs')
  const cfg={...f.config,pilot:f.config,voyage:'review-changes'}
  const report=evidence(cfg)
  const file=join(cfg.repo,name),candidate='b'.repeat(64)
  const observation={version:1,voyage:cfg.voyage,assignment:'job',candidate,prompts:3,parses:2,
    aborted:true,hidden:true,unchanged:true,released:true}
  const ref={kind:'file',id:file,hash:'matches'}
  const check={entry:'record',candidate,refs:[ref],command,exit:0}
  const assignment={entry:'job',step:'proof',checks:[check]}
  const view={state:'ready',voyage:{slug:cfg.voyage},revision:1,steps:[{id:'proof',assignment}]}
  function write(fields={}){
    const log=JSON.stringify({...observation,...fields})
    fs.writeFileSync(file,log)
    ref.sha256=sha(log)
  }
  write()
  const ticket=report.project(view).ticket
  assert.equal(report.run(view,ticket),true)
  assert.equal(report.project(view).result.passed,true)
  ref.hash='changed'
  assert.equal(report.project(view).result,undefined)
  assert.equal(report.project(view).unavailable,true)
  ref.hash='matches'
  assert.equal(report.project(view).result,undefined)
  assert.ok(report.run(view,ticket))
  assignment.handback={commits:[candidate.slice(0,8)],refs:[]}
  assert.equal(report.project(view),undefined)
  assert.equal(report.run(view,ticket),false)
  assignment.handback={commits:[candidate],refs:[]}
  assert.equal(report.project(view).result,undefined)
  write({parses:3})
  assert.equal(report.run(view,ticket),false)
  assert.ok(report.run(view,report.project(view).ticket))
  assert.equal(report.project(view).result.passed,false)
  for(const fields of [{assignment:'other'},{candidate:'c'.repeat(64)},{version:2},{aborted:1}]){
    write(fields)
    assert.ok(report.run(view,report.project(view).ticket))
    assert.equal(report.project(view).unavailable,true)
  }
  write()
  fs.writeFileSync(file,'{}')
  assert.ok(report.run(view,ticket))
  assert.equal(report.project(view).unavailable,true)
  check.command='arbitrary'
  assert.equal(report.project(view),undefined)
  delete assignment.handback
  check.command=require('../pilot-evidence.cjs').workerCommand
  const inputs={mode:'fixture-worker',driver:[['fixture-proposal.cjs',sha('first')]]}
  check.candidate=sha(JSON.stringify(inputs))
  write({candidate:check.candidate,inputs})
  assert.ok(report.run(view,report.project(view).ticket))
  assert.equal(report.project(view).result.passed,true)
  const trial=require('../journal.cjs').assignmentTrial()
  assert.deepEqual(trial.cases,[true,true,true,true,true,true])
  function repeat(trial){
    write({candidate:check.candidate,inputs,trial})
    assert.ok(report.run(view,report.project(view).ticket))
    return report.project(view)
  }
  const previous=[false,...trial.cases.slice(1)]
  assert.deepEqual(repeat({...trial,cases:previous}).result.replay,{previous,current:trial.cases})
  assert.equal(repeat({...trial,recipe:sha('other build')}).unavailable,true)
  assert.equal(repeat({...trial,cases:[true]}).unavailable,true)
  assert.equal(repeat({...trial,cases:[1,...previous.slice(1)]}).unavailable,true)
  assert.equal(repeat(undefined).result.replay,undefined)
  inputs.driver[0][1]=sha('substituted')
  write({candidate:check.candidate,inputs})
  assert.ok(report.run(view,report.project(view).ticket))
  assert.equal(report.project(view).unavailable,true)
})

test('restored assignment runs stay tied to the source and do not execute on read',t=>{
  const f=fixture(t)
  const {evidence,command,name,sha,repeatCommand}=require('../pilot-evidence.cjs')
  const journal=require('../journal.cjs')
  const cfg={...f.config,pilot:f.config,voyage:'review-changes'}
  const trial=journal.assignmentTrial(),candidate='a'.repeat(64)
  const log=JSON.stringify({version:1,voyage:cfg.voyage,assignment:'job',candidate,trial,
    prompts:3,parses:2,aborted:true,hidden:true,unchanged:true,released:true})
  const file=join(cfg.repo,name)
  fs.writeFileSync(file,log)
  const ref={kind:'file',id:file,hash:'matches',sha256:sha(log)}
  const source={entry:'original',candidate,command,exit:0,refs:[ref]}
  const assignment={entry:'job',step:'proof',checks:[source]}
  const view={state:'ready',revision:1,voyage:{slug:cfg.voyage},steps:[{id:'proof',assignment}]}
  const ticket=evidence(cfg).project(view).ticket
  function receipt(run,cases,extra={}){
    const bytes=JSON.stringify({version:1,run,ticket,recipe:trial.recipe,cases,...extra})
    const hash=sha(bytes),id=join(cfg.repo,'assignment-'+hash+'.json')
    fs.writeFileSync(id,bytes)
    return {entry:'replay-'+run,command:repeatCommand,candidate,independent:false,
      exit:cases.every(Boolean)?0:1,refs:[ref,{kind:'file',id,sha256:hash,hash:'matches'}]}
  }
  const failed=[false,...trial.cases.slice(1)]
  const pass=receipt(1,trial.cases),fail=receipt(2,failed)
  const mock=t.mock.method(journal,'assignmentTrial',()=>{throw Error('read started a test')})
  function read(...newest){
    assignment.checks=[...newest,source]
    const restored=evidence(cfg).project(view)
    assert.equal(restored.result,undefined)
    return restored.history
  }
  assert.deepEqual(read(fail,pass).map(x=>[x.number,x.cases]),[[2,failed],[1,trial.cases]])
  for(const invalid of [{...pass,exit:1},{...pass,candidate:'b'.repeat(64)},
    {...pass,independent:true},receipt(1,trial.cases,{ticket:'other'}),
    receipt(1,trial.cases,{recipe:'different'}),receipt(1,[true]),
    {...pass,refs:[{...ref,sha256:sha('other')},pass.refs[1]]}]){
    assert.equal(read(invalid)[0].cases,undefined)
  }
  assert.deepEqual(read(pass,pass).map(x=>x.cases),[undefined,trial.cases])
  assert.deepEqual(read({...pass,entry:'duplicate'},fail,pass).map(x=>x.cases),[undefined,failed,trial.cases])
  assert.deepEqual(read(pass,fail).map(x=>x.cases),[undefined,undefined])
  assert.equal(read(fail)[0].cases,undefined)
  fs.writeFileSync(file,'{}')
  assert.equal(read(pass)[0].cases,undefined)
  fs.writeFileSync(file,log)
  fs.writeFileSync(pass.refs[1].id,'{}')
  assert.equal(read(pass)[0].cases,undefined)
  assert.equal(read(fail,pass)[0].cases[0],false)
  assert.equal(mock.mock.callCount(),0)
})

test('private replay recovery rejects holes, corrupt rows and false Engine acknowledgements',t=>{
  const f=fixture(t)
  const {evidence,command,name,sha,repeatCommand,pending}=require('../pilot-evidence.cjs')
  const cfg={...f.config,pilot:f.config,voyage:'review-changes'}
  const trial=require('../journal.cjs').assignmentTrial(),candidate='a'.repeat(64)
  const log=JSON.stringify({version:1,voyage:cfg.voyage,assignment:'job',candidate,trial,
    prompts:3,parses:2,aborted:true,hidden:true,unchanged:true,released:true})
  const file=join(cfg.repo,name)
  fs.writeFileSync(file,log)
  const ref={kind:'file',id:file,hash:'matches',sha256:sha(log)}
  const source={entry:'original',candidate,command,exit:0,refs:[ref]}
  const assignment={entry:'job',step:'proof',checks:[source]}
  const view={state:'ready',revision:1,voyage:{slug:cfg.voyage},steps:[{id:'proof',assignment}]}
  const restore=()=>evidence(cfg).project(view)
  const {ticket}=restore()
  const run=()=>{
    const proof=evidence(cfg)
    assert.ok(proof.run(view,ticket))
    return proof.project(view)
  }
  assert.equal(run().runs,1)
  assert.equal(run().runs,2)
  assert.equal(restore().waiting,2)
  assert.equal(restore().latest,6)
  assert.equal(restore().result,undefined)
  const one=join(cfg.pilot.state,ticket+'-1.json')
  const backup=join(cfg.pilot.state,'backup')
  const [first]=pending(cfg,ticket)
  const bytes=JSON.stringify(first),hash=sha(bytes)
  const id=join(cfg.repo,'assignment-'+hash+'.json')
  fs.writeFileSync(id,bytes)
  const ack={entry:'ack',command:repeatCommand,candidate,independent:false,exit:0,
    refs:[ref,{kind:'file',id,sha256:hash,hash:'matches'}]}
  assignment.checks=[ack,source]
  assert.equal(restore().waiting,1)
  for(const bad of [{...ack,exit:1},{...ack,candidate:'b'.repeat(64)},
    {...ack,refs:[{...ref,sha256:sha('different')},ack.refs[1]]}]){
    assignment.checks=[bad,source]
    assert.equal(restore().waiting,-1)
    assert.equal(run().result,undefined)
    assert.equal(pending(cfg,ticket).length,2)
  }
  assignment.checks=[source]
  fs.renameSync(one,backup)
  assert.throws(()=>pending(cfg,ticket),/gap/)
  assert.equal(run().result,undefined)
  assert.equal(fs.existsSync(one),false)
  fs.symlinkSync(backup,one)
  assert.equal(restore().waiting,-1)
  fs.unlinkSync(one)
  fs.writeFileSync(one,'{',{mode:0o600})
  assert.equal(run().result,undefined)
  assert.equal(fs.readFileSync(one,'utf8'),'{')
  fs.renameSync(backup,one)
  assert.equal(run().runs,3)
  assert.equal(restore().waiting,3)
  // Display only twenty. Keep checking older acknowledgements.
  const rows=pending(cfg,ticket)
  const reports=[ack]
  for(let n=2;n<=21;n++){
    const row=rows[n-1]??{...first,run:n}
    const data=JSON.stringify(row),digest=sha(data)
    const path=join(cfg.repo,'assignment-'+digest+'.json')
    fs.writeFileSync(path,data)
    reports.unshift({...ack,entry:'ack-'+n,refs:[ref,{kind:'file',id:path,sha256:digest,hash:'matches'}]})
  }
  assignment.checks=[...reports,source]
  assert.equal(restore().history.length,20)
  assert.equal(restore().waiting,0)
  ack.exit=1
  assert.equal(restore().waiting,-1)
  assert.equal(run().result,undefined)
  ack.exit=0
  fs.writeFileSync(one,'{}')
  assert.equal(restore().waiting,-1)
})

for(const mode of ['clean','exit','tools','foreign','late','stderr','hang','cancel','early','missing-ready','invalid-ready','extra-ready','before-selection','directory-change','replaced','stale-assignment','stale-answer','profile-picker','profile-send','profile-return','profile-confirm','profile-clean']){
  test('one-shot proposal via worker pipes · '+mode,{timeout:6000},async t=>{
    const f=fixture(t),{enrolledReview}=require('../pilot-turn.cjs')
    const {connector}=require('../text-connector.cjs')
    const {run}=require('./fixture-dispatch.cjs')
    const cwd=join(f.host,'isolated')
    fs.mkdirSync(cwd,{mode:0o700})
    const source=join(f.root,'review-policy.cjs')
    const {original}=require('../pilot-menu.cjs')
    fs.writeFileSync(source,original)
    let checks=0,previews=0,prompts=0,child,work,connected=true
    const journal={pinAssignment(){
      return {...f.pin(),watchWorkspace(valid){assert.ok(valid())},
        async confirm(){
          checks++
          if(mode==='profile-send' && checks===1)connected=false
          if(mode==='profile-confirm' && checks===2)connected=false
          if(mode==='directory-change' && checks===1){
            fs.renameSync(cwd,cwd+'-old')
            fs.mkdirSync(cwd,{mode:0o700})
          }
          if(mode==='replaced' && checks===1)fs.writeFileSync(source,'changed')
          if(mode==='stale-assignment' && checks===1 || mode==='stale-answer' && checks===2)
            throw Error('assignment changed')
        },
        present(sender,change){
          if(change.copy==='proposed'){
            previews++
            work.decisionItem().click(null,f.options.parent)
          }
        }}
    }}
    work=enrolledReview(journal,f.choice,{...f.options,task:'Review the sample visibility rule'})
    const stream=connector.session({isolatedWorktree:cwd})
    const execute=async turn=>{
      const exit=await run(turn,cwd,mode,c=>{
        child=c
        if(mode==='cancel')c.once('spawn',()=>work.stop())
      })
      if(mode==='profile-return')connected=false
      return exit
    }
    const driver=mode.startsWith('profile-')
      ? require('../pilot-exchange.cjs').profiledDriver({profileCheck:()=>()=>connected},'claude',
          {binary:'fixture',cwd,env:{}},execute)
      : execute
    const result=work.exchange({relative:'review-policy.cjs',text:original},stream,driver,
      async()=>{
        if(mode==='profile-picker')connected=false
        if(mode==='before-selection')fs.writeFileSync(source,'changed')
        return {canceled:false,filePaths:[source]}
      },
      async(_,p)=>{prompts++;return {response:p.buttons[1]==='Check once'?0:1}})
    if(mode==='clean'||mode==='profile-clean'){
      assert.equal((await result).check,'not-run')
      assert.equal(previews,1)
      assert.ok(prompts>=2)
    } else {
      await assert.rejects(result)
      assert.equal(previews,0)
      assert.equal(prompts,0)
      const slot=fs.readdirSync(f.host).find(n=>n.startsWith('pilot-'))
      assert.deepEqual(fs.readdirSync(join(f.host,slot)),[])
    }
    if(mode==='before-selection'||mode==='profile-picker')assert.equal(child,undefined)
    else assert.ok(child.exitCode!==null || child.signalCode!==null)
    if(['profile-send','directory-change','replaced','stale-assignment','cancel','early','missing-ready','invalid-ready','extra-ready'].includes(mode))
      assert.equal(child.stdin.bytesWritten,0)
    else if(child)assert.ok(child.stdin.bytesWritten>0)
    assert.equal(fs.existsSync(join(f.host,'engineer.lock')),false)
    assert.equal(fs.readFileSync(source,'utf8'),['before-selection','replaced'].includes(mode)?'changed':original)
    assert.deepEqual(fs.readdirSync(cwd),[])
  })
}

test('the offline worker cannot read sibling data or change any disposable root', t=>{
  const f=fixture(t)
  const {isolated}=require('../pilot-isolation.cjs')
  const base=join(f.config.home,'..')
  const cwd=join(base,'isolated')
  fs.mkdirSync(cwd,{mode:0o700})
  const roots=[f.root,f.host,f.config.repo,f.config.home,f.config.state]
  const paths=roots.map(root=>join(root,'canary'))
  for(const file of paths)fs.writeFileSync(file,'unchanged',{flag:'wx',mode:0o600})
  const link=join(base,'alias')
  fs.symlinkSync(paths[0],link)
  const plan=isolated(cwd)
  const probe=`
    const fs=require('node:fs'),assert=require('node:assert/strict')
    const denied=e=>e.code==='EACCES'||e.code==='EPERM'
    for(const file of process.argv.slice(1)){
      assert.throws(()=>fs.readFileSync(file),denied)
      assert.throws(()=>fs.writeFileSync(file,'changed'),denied)
    }
    assert.throws(()=>fs.writeFileSync('local','changed'),denied)
    assert.ok(denied(require('node:child_process').spawnSync('/usr/bin/true').error))
    process.stdout.write('denied')
  `
  const result=cp.spawnSync(plan.binary,[...plan.argv,'-e',probe,...paths,link],{...plan.options,timeout:5000})
  assert.equal(result.status,0,result.stderr.toString())
  assert.equal(result.stdout.toString(),'denied')
  for(const file of paths)assert.equal(fs.readFileSync(file,'utf8'),'unchanged')
  assert.deepEqual(fs.readdirSync(cwd),[])
  fs.writeFileSync(join(cwd,'unexpected'),'file')
  assert.throws(()=>isolated(cwd))
  const alias=join(base,'alias-dir')
  fs.symlinkSync(cwd,alias)
  assert.throws(()=>isolated(alias))
})

test('one isolated turn reviews a visibility rule, identity and label together, then checks the exact set again',async t=>{
  const f=fixture(t), {enrolledReview}=require('../pilot-turn.cjs')
  const cwd=join(f.host,'empty')
  fs.mkdirSync(cwd,{mode:0o700})
  const inputs=[
    {relative:'policy.cjs',text:require('../pilot-menu.cjs').original},
    {relative:'review-key.cjs',text:'module.exports = change => change.step\n'},
    {relative:'status.cjs',text:"module.exports = 'Ready'\n"}
  ]
  const paths=inputs.map(({relative,text})=>{
    const file=join(f.root,relative)
    fs.writeFileSync(file,text)
    return file
  })
  let work,repeat
  const seen=[],actions=[]
  const pin=()=>({...f.pin(),watchWorkspace:valid=>assert.ok(valid()),confirm:async()=>{},
    present(sender,changes,signal,again){
      assert.equal(sender,f.options.parent.webContents)
      assert.deepEqual(changes.map(c=>c.relative),inputs.map(c=>c.relative))
      seen.push(changes)
      if (again) repeat=again
      else assert.ok(work.decisionItem().click(null,f.options.parent))
    }})
  work=enrolledReview({pinAssignment:pin},f.choice,{...f.options,task:'Review the sample visibility rule'})
  const stream=require('../text-connector.cjs').connector.session({isolatedWorktree:cwd})
  const result=await work.exchange(inputs,stream,turn=>require('./fixture-dispatch.cjs').run(turn,cwd,'group'),
    async(_,opts)=>{
      assert.ok(opts.properties.includes('multiSelections'))
      return {canceled:false,filePaths:paths.slice().reverse()}
    },async(_,p)=>{actions.push(p.buttons[1]);return {response:1}})
  assert.equal(result.check,'passed')
  assert.deepEqual(seen.map(group=>group.map(c=>c.copy)),[Array(3).fill('proposed'),Array(3).fill('saved')])
  assert.deepEqual(actions,['Next change','Next change','Next change','Next change','Stage copies once','Check once'])
  paths.forEach((file,i)=>assert.equal(fs.readFileSync(file,'utf8'),inputs[i].text))
  async function again(){
    const fresh=pin()
    try {return await repeat(fresh,fresh.confirm)} finally {fresh.release()}
  }
  assert.deepEqual(await again(),result)
  const stage=join(f.host,fs.readdirSync(f.host).find(n=>n.startsWith('pilot-')))
  const freshWork=enrolledReview({pinAssignment:pin},f.choice,f.options)
  const resumed=await freshWork.resume(async(_,p)=>({response:1}),
    async()=>({canceled:false,filePaths:paths}),undefined,3)
  assert.deepEqual(resumed,result)
  fs.writeFileSync(join(stage,'review','1.cjs'),'changed')
  const count=actions.length
  await assert.rejects(again())
  assert.equal(actions.length,count)
})

for (const worker of [false,true]) test('Crew starts and reopens the three-file example with separate approvals · '+(worker?'isolated worker':'no launcher'),async t=>{
  const f=fixture(t), parent=f.options.parent
  const {menu,original}=require('../pilot-menu.cjs')
  const sources=[['policy.cjs',original],['review-key.cjs','module.exports = change => change.step\n'],
    ['status.cjs',"module.exports = 'Ready'\n"]]
  const paths=sources.map(([name,text])=>{
    const file=join(f.root,name)
    fs.writeFileSync(file,text)
    return file
  })
  const actions=[], results=[]
  let items, previews=0, deny='', stale=false
  const journal={pilotChoice:async()=>f.choice,pinAssignment:()=>({...f.pin(),
    watchWorkspace:ok=>assert.ok(ok()),confirm:async()=>{if(stale)throw Error('Assignment replaced')},
    present(sender,files,signal,repeat,behavior){
      assert.equal(sender,parent.webContents)
      assert.deepEqual(files.map(c=>c.relative),sources.map(([name])=>name))
      if (repeat) results.push(behavior)
      else {
        previews++
        assert.ok(items.find(i=>i.label.startsWith('Review proposed')).click(null,parent))
      }
    }})}
  const cwd=join(f.host,'empty')
  fs.mkdirSync(cwd,{mode:0o700})
  let runs=0
  const isolated=group=>{
    assert.ok(group)
    return {stream:require('../text-connector.cjs').connector.session({isolatedWorktree:cwd}),
      driver:turn=>{ runs++;return require('./fixture-dispatch.cjs').run(turn,cwd,'group') }}
  }
  items=menu(journal,w=>w===parent,{
    async showOpenDialog(_,opts){
      assert.ok(opts.properties.includes('multiSelections'))
      return {canceled:false,filePaths:paths.slice().reverse()}
    },
    async showMessageBox(_,opts){
      if (!opts.buttons) return {response:0}
      assert.equal(opts.defaultId,0)
      assert.equal(opts.cancelId,0)
      actions.push(opts.buttons[1])
      return {response:opts.buttons[1]===deny?0:1}
    },
  },worker?isolated:undefined).submenu
  const run=prefix=>items.find(i=>i.label.startsWith(prefix+' visibility')).click(null,parent)
  fs.appendFileSync(paths[2],'// changed')
  assert.equal(await run('Start'),false)
  assert.equal(previews,0)
  fs.writeFileSync(paths[2],sources[2][1])
  stale=true
  assert.equal(await run('Start'),false)
  assert.equal(previews,worker?0:1)
  assert.deepEqual(actions,[])
  assert.deepEqual(results,[])
  stale=false
  deny='Stage copies once'
  assert.equal(await run('Start'),false)
  assert.deepEqual(results,[])
  deny='Test once'
  assert.equal(await run('Start'),true)
  assert.deepEqual(results,['skipped'])
  assert.deepEqual(actions.slice(-3),['Stage copies once','Check once','Test once'])
  deny=''
  assert.equal(await run('Reopen'),true)
  assert.deepEqual(results[1],{before:'1000000',after:'1111111'})
  assert.equal(previews,worker?2:3)
  assert.equal(runs,worker?3:0)
  paths.forEach((p,i)=>assert.equal(fs.readFileSync(p,'utf8'),sources[i][1]))
})

test('oversized assignment reports encoded size before any worker or stream receives source',async t=>{
  const f=fixture(t)
  const inputs=['one.cjs','two.cjs'].map(relative=>({relative,text:'// '+'é'.repeat(1000)+'\n'}))
  const filePaths=inputs.map(({relative,text})=>{
    const file=join(f.root,relative)
    fs.writeFileSync(file,text)
    return file
  })
  let touched=false
  const pin={...f.pin(),watchWorkspace:valid=>assert.ok(valid()),confirm:async()=>{}}
  const task='Keep "private" words intact'
  const work=require('../pilot-turn.cjs').enrolledReview({pinAssignment:()=>pin},f.choice,{...f.options,task})
  const dialogs=[]
  const result=await work.exchange(inputs,{send(){touched=true}},()=>{touched=true},
    async()=>({canceled:false,filePaths}),async(_,p)=>dialogs.push(p))
  assert.equal(result.status,'denied')
  assert.equal(touched,false)
  assert.ok(pin.signal.aborted)
  assert.equal(dialogs.length,1)
  assert.deepEqual(dialogs[0].buttons,['Close'])
  assert.match(dialogs[0].detail,/4,\d{3} of 4,096 UTF-8 bytes\. Nothing was sent/)
  assert.doesNotMatch(dialogs[0].detail,/private|é|\.cjs/)
})

// Use the same menu handlers as the source stage. Only this harness supplies
// an isolated worker. An error must never select the built-in answer instead.
for(const mode of ['changed','revoked','cancel','invalid-ready','foreign','exit','deny']){
  test('Crew menu worker refuses '+mode,{timeout:7000},async t=>{
    const f=fixture(t), parent=f.options.parent
    const {menu,original}=require('../pilot-menu.cjs')
    const source=join(f.root,'review-policy.cjs'),cwd=join(f.host,'isolated')
    fs.writeFileSync(source,mode==='changed'?original+'// edited\n':original)
    fs.mkdirSync(cwd,{mode:0o700})
    let previews=0,child,actions,asked=0
    const action=name=>actions.find(item=>item.label.startsWith(name)).click(null,parent)
    const journal={pilotChoice:async()=>f.choice,pinAssignment:()=>({
      ...f.pin(),watchWorkspace:check=>assert.ok(check()),
      async confirm(){ if(mode==='revoked')throw Error('Assignment changed') },
      present(sender,change){
        if(change.copy==='proposed'){
          previews++
          action('Review proposed')
        }
      }
    })}
    actions=menu(journal,win=>win===parent,{
      async showOpenDialog(){return {canceled:false,filePaths:[source]}},
      async showMessageBox(_,opts){
        if(opts.buttons)asked++
        return {response:0}
      }
    },()=>({
      stream:require('../text-connector.cjs').connector.session({isolatedWorktree:cwd}),
      driver:turn=>require('./fixture-dispatch.cjs').run(turn,cwd,
        ['invalid-ready','foreign','exit'].includes(mode)?mode:'clean',proc=>{
          child=proc
          if(mode==='cancel')proc.once('spawn',()=>action('Cancel offline'))
        })
    })).submenu
    assert.equal(await action('Start offline'),false)
    assert.equal(previews,mode==='deny'?1:0)
    assert.equal(asked,mode==='deny'?1:0)
    if(mode==='changed')assert.equal(child,undefined)
    else {
      assert.ok(child.exitCode!==null || child.signalCode!==null)
      if(['revoked','cancel','invalid-ready'].includes(mode))assert.equal(child.stdin.bytesWritten,0)
    }
    for(const dir of fs.readdirSync(f.host).filter(n=>n.startsWith('pilot-')))
      assert.deepEqual(fs.readdirSync(join(f.host,dir)),[])
  })
}
