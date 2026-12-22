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
  const real=cp.execFileSync
  // Synthetic Git responses only. Real enrollment, lock, directory and
  // worktree backpointer checks, with no repository or checkout created.
  const common=dir('repo','.git'), admin=dir('repo','.git','worktrees','engineer')
  fs.writeFileSync(join(root,'.git'),'gitdir: '+admin+'\n')
  fs.writeFileSync(join(admin,'gitdir'),join(root,'.git')+'\n')
  t.mock.method(cp,'execFileSync',(file,args,opts)=>{
    if(file!=='/usr/bin/git')return real(file,args,opts)
    assert.equal(args[0],'rev-parse')
    if(args[1]==='--verify')return state.head+'\n'
    if(args[1]==='--symbolic-full-name')return state.branch+'\n'
    assert.equal(args[1],'--show-toplevel')
    if(opts.cwd===repo)return [repo,common,common,''].join('\n')
    assert.equal(opts.cwd,root)
    return [root,admin,state.linked?common:repo,''].join('\n')
  })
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
  let repeat
  const journal={pinAssignment(){ return {...f.pin(),watchWorkspace(check){assert.ok(check())},present(_sender,change,_signal,rerun){seen.push(change);repeat=rerun}} }}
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
