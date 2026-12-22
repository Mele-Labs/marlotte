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
