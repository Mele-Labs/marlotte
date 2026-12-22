'use strict'
const test=require('node:test'),assert=require('node:assert/strict')
const fs=require('node:fs'),path=require('node:path'),os=require('node:os')
const sha=b=>require('node:crypto').createHash('sha256').update(b).digest('hex')
const {select}=require('../pilot-change.cjs')
const old='const limit = 8\n', next='const limit = 10 // 🧭\n'
function setup(t){
 const tmp=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'pilot-change-')))
 t.after(()=>fs.rmSync(tmp,{recursive:true,force:true}))
 const root=path.join(tmp,'src'),stage=path.join(tmp,'stage')
 for(const p of [root,stage])fs.mkdirSync(p,{mode:0o700})
 const file=path.join(root,'a.cjs'),candidate=path.join(stage,'a.cjs')
 fs.writeFileSync(file,old)
 const seen=[],checks=[]
 const opts={root,stage,relative:'a.cjs',current:()=>true,prompt:async p=>{seen.push(p);return 'allow-once'},
 checkJavaScript:async b=>{checks.push(b.toString());return {sha256:sha(b),status:'passed'}}}
 return {opts,file,candidate,seen,checks}
}
test('separate approvals bind exact source, new bytes and check, leaving original intact',async t=>{
 const {opts,seen,checks,file,candidate}=setup(t)
 const turn=select(opts)
 assert.equal(turn.source.before,sha(old))
 const result=await turn.propose(next)
 assert.deepEqual(result,{relative:'a.cjs',status:'staged',before:sha(old),after:sha(next),check:'passed'})
 assert.deepEqual(seen.map(p=>p.kind),['stage','syntax'])
 assert.deepEqual([seen[0].oldText,seen[0].newText,seen[1].text],[old,next,next])
 assert.deepEqual(checks,[next])
 assert.equal(fs.readFileSync(file,'utf8'),old)
 assert.equal(fs.readFileSync(candidate,'utf8'),next)
 await assert.rejects(turn.propose(next))
})
for(const kind of ['stage','syntax'])test('denying '+kind+' never checks',async t=>{
 const {opts,candidate,checks}=setup(t)
 opts.prompt=async p=>p.kind===kind?'deny':'allow-once'
 const result=await select(opts).propose(next)
 assert.equal(result.status,kind==='stage'?'denied':'staged')
 assert.equal(fs.existsSync(candidate),kind==='syntax')
 assert.deepEqual(checks,[])
})
for(const stale of ['source','lease','candidate','link','during','digest'])test('no success after '+stale+' change',async t=>{
 const {opts,candidate,file,checks}=setup(t)
 let active=true
 opts.current=()=>active
 opts.prompt=async p=>{
  if(stale==='source')fs.writeFileSync(file,next)
  if(stale==='lease')active=false
  if(stale==='link')fs.symlinkSync(file,candidate)
  if(stale==='candidate'&&p.kind==='syntax')fs.writeFileSync(candidate,old)
  return 'allow-once'
 }
 if(stale==='during'||stale==='digest')opts.checkJavaScript=async b=>{
  if(stale==='during')fs.writeFileSync(candidate,old)
  return {status:'passed',sha256:sha(stale==='digest'?old:b)}
 }
 await assert.rejects(select(opts).propose(next))
 assert.deepEqual(checks,[])
 if(stale!=='source')assert.equal(fs.readFileSync(file,'utf8'),old)
})
test('invalid text, unselected paths and repeat clicks cannot cause changes',async t=>{
 const {opts,seen}=setup(t)
 for(const relative of ['../a.cjs','/a.cjs','.git/a.js','a.txt','app.js','module.mjs'])assert.throws(()=>select({...opts,relative}))
 for(const text of [old,'','x\u202ey','x'.repeat(16385),{text:next}])await assert.rejects(select(opts).propose(text))
 assert.deepEqual(seen,[])
 const turn=select(opts)
 const results=await Promise.allSettled([turn.propose(next),turn.propose(next)])
 assert.deepEqual(results.map(r=>r.status),['fulfilled','rejected'])
 assert.equal(seen.length,2)
})

test('a private candidate nested inside the selected workspace is refused',t=>{
 const {opts}=setup(t)
 const stage=path.join(opts.root,'candidate')
 fs.mkdirSync(stage,{mode:0o700})
 assert.throws(()=>select({...opts,stage}))
 const alias=stage.replace('/src/','/SRC/')
 if(fs.existsSync(alias))assert.throws(()=>select({...opts,stage:alias}))
})

test('resume rechecks the reviewed pair, fresh decisions and one-use check',async t=>{
 const {recover}=require('../pilot-change.cjs')
 const {opts,seen,file,candidate,checks}=setup(t)
 const initial=await select({...opts,prompt:async p=>p.kind==='stage'?'allow-once':'deny'}).propose(next)
 assert.equal(initial.check,'not-run')
 const record=path.join(opts.stage,'.review.json')
 assert.equal(fs.statSync(record).mode&0o777,0o600)
 const raw=fs.readFileSync(record,'utf8')
 for(const secret of [old.trim(),next.trim(),'allow-once','passed'])assert.ok(!raw.includes(secret))
 const stamp=fs.statSync(candidate,{bigint:true}).ctimeNs
 const resumed=recover(opts)
 assert.equal(resumed.propose,undefined)
 assert.deepEqual(await resumed.resume(),{...initial,check:'passed'})
 assert.deepEqual(seen.map(p=>p.kind),['resume','syntax'])
 assert.deepEqual([seen[0].oldText,seen[0].newText],[old,next])
 await assert.rejects(resumed.resume())
 assert.deepEqual(checks,[next])
 assert.equal(fs.statSync(candidate,{bigint:true}).ctimeNs,stamp)
 assert.equal(fs.readFileSync(file,'utf8'),old)
})
for(const condition of ['source','copy','metadata','missing','link','extra','permissions','lease'])test('resume refuses changed '+condition,async t=>{
 const {recover}=require('../pilot-change.cjs')
 const {opts,file,candidate,checks,seen}=setup(t)
 await select({...opts,prompt:async p=>p.kind==='stage'?'allow-once':'deny'}).propose(next)
 const record=path.join(opts.stage,'.review.json')
 if(condition==='source')fs.writeFileSync(file,next)
 if(condition==='copy')fs.writeFileSync(candidate,old)
 if(condition==='metadata')fs.writeFileSync(record,'{}')
 if(condition==='missing')fs.unlinkSync(record)
 if(condition==='link')fs.linkSync(candidate,path.join(opts.root,'alias'))
 if(condition==='extra')fs.writeFileSync(path.join(opts.stage,'other'),'other')
 if(condition==='permissions')fs.chmodSync(record,0o644)
 if(condition==='lease')opts.current=()=>false
 assert.throws(()=>recover(opts))
 assert.deepEqual(checks,[])
 assert.deepEqual(seen,[])
})
test('stop during check discards its result',async t=>{
 const {opts}=setup(t)
 let active=true
 opts.current=()=>active
 opts.checkJavaScript=async b=>{active=false;return {status:'passed',sha256:sha(b)}}
 assert.deepEqual(await select(opts).propose(next),{status:'interrupted',check:'unknown'})
})

test('an interrupted copy remains tied to its original assignment on reopen',async t=>{
  const {recover}=require('../pilot-change.cjs')
  const {opts,seen,checks}=setup(t)
  const assignmentKey=sha('original assignment')
  await select({...opts,assignmentKey,prompt:async p=>p.kind==='stage'?'allow-once':'deny'}).propose(next)
  assert.throws(()=>recover(opts))
  assert.throws(()=>recover({...opts,assignmentKey:sha('replacement')}))
  assert.deepEqual(seen,[])
  assert.deepEqual(checks,[])
  assert.equal((await recover({...opts,assignmentKey}).resume()).check,'passed')
})

for (const mode of ['missing','deny','stale','mixed','interrupted','incomplete','reordered','duplicate']) {
 test('set of private copies · '+mode,async t=>{
  const {opts,seen,checks}=setup(t)
  opts.assignmentKey='a'.repeat(64)
  opts.relative=['a.cjs','b.cjs']
  const b=path.join(opts.root,'b.cjs')
  fs.writeFileSync(b,'const remaining = 1')
  if(mode==='duplicate'){
    assert.throws(()=>select({...opts,relative:['a.cjs','a.cjs']}))
    return
  }
  let active=true
  opts.current=()=>active
  opts.prompt=async p=>{
    seen.push(p.kind)
    if(mode==='stale')fs.writeFileSync(b,'const newer = true')
    return mode==='deny'?'deny':'allow-once'
  }
  opts.checkJavaScript=async bytes=>{
    checks.push(bytes.toString())
    if(mode==='interrupted')active=false
    return {sha256:sha(bytes),status:checks.length===1?'passed':'failed'}
  }
  const turn=select(opts)
  const answer=turn.propose(mode==='missing'?[next]:[next,'const remaining = limit - 2'])
  if(mode==='stale'||mode==='missing')await assert.rejects(answer)
  else {
    const result=await answer
    if(mode==='deny')assert.equal(result.status,'denied')
    else if(mode==='interrupted'){
      assert.equal(result.status,'interrupted')
      assert.equal(checks.length,1)
      return
    } else {
      assert.deepEqual(seen,['stage','syntax'])
      assert.equal(result.check,'failed')
      assert.deepEqual(result.files.map(x=>x.check),['passed','failed'])
      if(mode==='mixed')return
      if(mode==='incomplete')fs.unlinkSync(path.join(opts.stage,'review','.review.json'))
      else opts.relative.reverse()
      assert.throws(()=>require('../pilot-change.cjs').recover(opts))
      return
    }
  }
  assert.deepEqual(fs.readdirSync(opts.stage),[])
  assert.equal(checks.length,0)
 })
}

test('lost process before publication leaves a private orphan and permits a fresh decision',async t=>{
 const {opts,seen,checks}=setup(t)
 opts.assignmentKey='e'.repeat(64)
 opts.relative=['a.cjs','b.cjs']
 fs.writeFileSync(path.join(opts.root,'b.cjs'),'const value = 2')
 const edits=[next,'const value = 3']
 const rename=t.mock.method(fs,'renameSync',()=>{throw Error('interrupted')})
 await assert.rejects(select(opts).propose(edits),/interrupted/)
 rename.mock.restore()
 assert.equal(checks.length,0)
 assert.throws(()=>require('../pilot-change.cjs').recover(opts))
 const orphan=fs.readdirSync(opts.stage)[0]
 assert.match(orphan,/^pending-/)
 assert.equal((await select(opts).propose(edits)).check,'passed')
 assert.deepEqual(seen.map(p=>p.kind),['stage','stage','syntax'])
 assert.ok(fs.existsSync(path.join(opts.stage,orphan)))
})

test('a new process can reopen a complete group only with fresh decisions', {skip:process.platform!=='darwin'},async t=>{
 const {opts}=setup(t)
 const {root,stage}=opts
 const relative=['a.cjs','b.cjs'], assignmentKey='c'.repeat(64)
 fs.writeFileSync(path.join(root,'b.cjs'),'module.exports = 2')
 const result=await select({...opts,relative,assignmentKey}).propose([next,'module.exports = 3'])
 const script=`
 const {EventEmitter}=require('node:events')
 const parent=Object.assign(new EventEmitter(),{isDestroyed:()=>false})
 const [root,stage,key,decision]=process.argv.slice(1)
 const actions=[]
 const turn=require('./pilot-review.cjs').reopen({
   parent,root,stage,relative:['a.cjs','b.cjs'],assignmentKey:key,current:()=>true
 },async(_,p)=>{
   const action=p.buttons[1]
   actions.push(action)
   return {response:action==='Check once' && decision==='deny'?0:1}
 })
 turn.resume().then(result=>process.stdout.write(JSON.stringify({result,actions})))
 `
 const start=(key,decision)=>JSON.parse(require('node:child_process').execFileSync(process.execPath,
   ['-e',script,root,stage,key,decision],{cwd:path.join(__dirname,'..'),timeout:15000,
     env:{PATH:'/usr/bin:/bin',HOME:stage},stdio:['ignore','pipe','pipe']}))
 assert.throws(()=>start('d'.repeat(64),'allow'))
 const refused=start(assignmentKey,'deny')
 assert.equal(refused.result.check,'not-run')
 assert.deepEqual(refused.actions,['Next change','Next change','Review check','Check once'])
 const checked=start(assignmentKey,'allow')
 assert.deepEqual(checked.actions,refused.actions)
 assert.deepEqual(checked.result,result)
})

for(const mode of ['denied','stale-deny','stale-allow','stale-check','skip-syntax']){
 test('behavior approval · '+mode,async t=>{
  const {opts,checks}=setup(t)
  const other=path.join(opts.root,'b.cjs')
  fs.writeFileSync(other,'const item = 1')
  let ran=0,published=0,asked=0
  const change=()=>fs.writeFileSync(other,'const item = 3')
  const turn=select({...opts,relative:['a.cjs','b.cjs'],assignmentKey:'f'.repeat(64),
    async prompt({kind}){
      if(kind==='syntax' && mode==='skip-syntax')return 'deny'
      if(kind!=='behavior')return 'allow-once'
      asked++
      if(mode==='stale-deny'||mode==='stale-allow')change()
      return mode==='stale-deny'||mode==='denied'?'deny':'allow-once'
    },
    async checkExample(){ran++;change();return null},
    present(){published++}
  })
  const done=turn.propose([next,'const item = 2'])
  if(mode.startsWith('stale'))await assert.rejects(done)
  else assert.equal((await done).behavior,'skipped')
  assert.equal(published,mode.startsWith('stale')?0:1)
  assert.equal(asked,mode==='skip-syntax'?0:1)
  assert.equal(checks.length,mode==='skip-syntax'?0:2)
  assert.equal(ran,mode==='stale-check'?1:0)
 })
}

for (const fault of ['reassigned','source','copy','none']) test('publish only after the last parser and assignment read · '+fault,async t=>{
  const {opts,file,candidate}=setup(t)
  const parser=Promise.withResolvers(), started=Promise.withResolvers()
  const reading=Promise.withResolvers(), finish=Promise.withResolvers()
  let published=0,assigned=true
  opts.checkJavaScript=async bytes=>{
    started.resolve()
    await parser.promise
    return {status:'passed',sha256:sha(bytes)}
  }
  opts.beforePublish=async()=>{
    reading.resolve()
    await finish.promise
    if(!assigned)throw Error('assignment withdrawn')
  }
  opts.present=()=>{published++}
  const proposal=select(opts).propose(next)
  await started.promise
  if(fault==='reassigned')assigned=false
  parser.resolve()
  await reading.promise
  assert.equal(published,0)
  if(fault==='source'||fault==='copy')fs.writeFileSync(fault==='copy'?candidate:file,'changed')
  finish.resolve()
  if(fault==='none')assert.equal((await proposal).check,'passed')
  else await assert.rejects(proposal)
  assert.equal(published,fault==='none'?1:0)
})

test('private history compares completed files across reopen and skips',t=>{
 const {opts:{stage}}=setup(t)
 const open=(pair='assignment')=>require('../pilot-change.cjs').checkHistory(stage,pair,2,false)
 const first=open()(['passed','failed'])
 const second=open()(['failed','passed'],undefined,first.head)
 assert.equal(second.changed,true)
 const skipped=open()(['not-run','not-run'])
 assert.deepEqual(skipped,second)
 assert.throws(()=>open()(['passed','passed'],undefined,first.head))
 assert.throws(()=>open('different assignment'))
 const third=open()(['failed','passed'],undefined,second.head)
 assert.equal(third.changed,false)
 assert.deepEqual(third.runs,['failed','failed','failed'])
})
for (const fault of ['tail','latest','first','corrupt','symlink']) {
 test('reopening rejects incomplete private check history · '+fault,t=>{
  const {opts:{stage}}=setup(t)
  const open=()=>require('../pilot-change.cjs').checkHistory(stage,'pair',1,false)
  open()(['passed'])
  open()(['failed'])
  const [first,last]=fs.readdirSync(stage).filter(n=>n.startsWith('.check-')).sort().map(n=>path.join(stage,n))
  if(fault==='corrupt')fs.appendFileSync(last,' ')
  else if(fault==='symlink'){fs.renameSync(last,last+'.old');fs.symlinkSync(last+'.old',last)}
  else fs.unlinkSync(fault==='first'?first:fault==='latest'?last:path.join(stage,'.checks.json'))
  assert.throws(open)
 })
}

test('Engine receipts restore the newer failure over an earlier local pass and preserve the next ordinal',t=>{
 const {opts:{stage,root}}=setup(t)
 const {checkHistory}=require('../pilot-change.cjs')
 const open=(folder,archive)=>checkHistory(folder,'assignment',2,false,archive)
 open(stage)(['passed','passed'])
 const first=open(root)(['passed','passed'])
 const failed=open(root)(['failed','passed'],undefined,first.head)
 const archive=fs.readdirSync(root).filter(n=>n.startsWith('.check-')).sort().map(n=>fs.readFileSync(path.join(root,n),'utf8'))
 const snapshot=fs.readdirSync(stage)
 const restored=open(stage,archive)(['not-run','not-run'])
 assert.equal(restored.head,failed.head)
 assert.equal(restored.recorded,2)
 assert.deepEqual(restored.runs,['passed','failed'])
 assert.deepEqual(fs.readdirSync(stage),snapshot)
 assert.throws(()=>open(stage,archive)(['passed','passed'],undefined,first.head))
 const next=open(stage,archive)(['passed','passed'],undefined,restored.head)
 assert.deepEqual(next.runs,['passed','failed','passed'])
 assert.deepEqual(open(stage,archive)(['not-run','not-run']),next)
 assert.throws(()=>open(stage,archive.slice(0,1)))
 assert.throws(()=>open(stage,[archive[1]]))
 assert.throws(()=>open(stage,[archive[0],archive[0]]))
 assert.throws(()=>checkHistory(stage,'replacement',2,false,archive))
})

test('Engine and local receipts cannot disagree at the same ordinal',t=>{
 const {opts:{stage,root}}=setup(t)
 const {checkHistory}=require('../pilot-change.cjs')
 checkHistory(stage,'assignment',1,false)(['passed'])
 checkHistory(root,'assignment',1,false)(['failed'])
 const other=fs.readFileSync(path.join(root,fs.readdirSync(root).find(n=>n.startsWith('.check-'))),'utf8')
 assert.throws(()=>checkHistory(stage,'assignment',1,false,[other]))
})

test('archived checks accept only their assigned receipt, recorded digest and verification step',t=>{
 const {opts:{root}}=setup(t)
 const {archivedChecks,auditCommand}=require('../pilot-evidence.cjs')
 const key='private-check-ve_1-1', file=path.join(root,key+'.json')
 const row={version:1,number:1,previous:'a'.repeat(64),checks:Array(3).fill('passed'),behavior:{before:'1000000',after:'1111111'}}
 const bytes=JSON.stringify(row), hash=sha(bytes)
 fs.writeFileSync(file,bytes,{mode:0o600})
 const proof={id:'ve_2',kind:'assignment',body:{step:'proof',holder:{role:'first-mate'}}}
 const record={id:'ve_3',kind:'verification',level:'recorded',key,caller:'agent:first-mate-codex',
   body:{assignment:proof.id,exit_code:0,candidate:hash,command:auditCommand,independent:false,run_by:'first-mate-codex'},
   refs:[{kind:'file',id:file,sha256:hash}]}
 const read=(row=record,...extra)=>archivedChecks(root,[proof,row,...extra],'ve_1')
 assert.deepEqual(read(),[bytes])
 assert.deepEqual(archivedChecks(root,[proof,record],'ve_4'),[])
 for(const change of [{key:key+'2'},{caller:'agent:other'},{body:{...record.body,exit_code:1}},
   {body:{...record.body,assignment:'ve_4'}},{refs:[{...record.refs[0],id:file+'.other'}]}])
   assert.throws(()=>read({...record,...change}))
 assert.throws(()=>read(record,{supersedes:record.id}))
 const failed=JSON.stringify({...row,behavior:{...row.behavior,after:'1111110'}})
 fs.writeFileSync(file,failed)
 const bad={...record,body:{...record.body,candidate:sha(failed)},refs:[{kind:'file',id:file,sha256:sha(failed)}]}
 assert.throws(()=>read(bad))
 assert.deepEqual(read({...bad,body:{...bad.body,exit_code:1}}),[failed])
 fs.writeFileSync(file,bytes+' ')
 assert.throws(()=>read())
 fs.unlinkSync(file)
 assert.throws(()=>read())
})
