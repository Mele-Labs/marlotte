'use strict'
// Opt-in integration. node desktop/tests/review-engine.cjs <cargo debug dir> <unpacked pinned Electron>
// Disposable default Engine only. Never start a provider or reuse a profile.
const assert=require('node:assert/strict')
const fs=require('node:fs')
const {join,resolve}=require('node:path')
const cp=require('node:child_process')
const {once}=require('node:events')
const {setTimeout:sleep}=require('node:timers/promises')
const {enroll}=require('./fixture-enroll.cjs')
async function exercise(bin,electron) {
  process.umask(0o077)
  const base=fs.mkdtempSync('/private/tmp/d21-crew-')
  console.log('Review lab',base)
  function dir(name) {
    const path=join(base,name)
    fs.mkdirSync(path,{mode:0o700,recursive:true})
    return path
  }
  const home=dir('home'),repo=dir('repo'),ship='demo',slug='review-changes'
  const host=dir('home.crew-hosts/demo'),root=dir('home.crew-worktrees/demo/engineer')
  const admin=dir('repo/.git/worktrees/engineer')
  fs.writeFileSync(join(root,'.git'),'gitdir: '+admin+'\n')
  fs.writeFileSync(join(admin,'gitdir'),join(root,'.git')+'\n')
  enroll({home,repo,ship})
  const source=join(root,'review-policy.cjs'),{original}=require('../pilot-menu.cjs')
  fs.writeFileSync(source,original)
  const cli=join(base,'cli')
  fs.copyFileSync(join(bin,'marlotte'),cli)
  fs.chmodSync(cli,0o700)
  const env={HOME:base,PATH:'/usr/bin:/bin',MARLOTTE_FLEET_HOME:home,TMPDIR:dir('tmp')}
  const daemon=cp.spawn(join(bin,'marlotte-fleetd'),[],{env,stdio:['ignore','ignore','inherit']})
  const stopped=once(daemon,'exit')
  const call=(op,input,key)=>{
    const args=['--json','--caller','agent:first-mate-codex','call',op,'--op-version','2','--input',JSON.stringify(input)]
    if(key)args.push('--idempotency-key',key)
    const result=cp.spawnSync(cli,args,{env,encoding:'utf8',timeout:5000})
    assert.equal(result.status,0,result.stdout+result.stderr)
    const reply=JSON.parse(result.stdout)
    assert.ok(reply.ok && reply.receipt.op===op && reply.receipt.outcome==='ok')
    return reply.result
  }
  const record=(kind,body,key)=>call('voyage.record',{voyage:slug,level:'recorded',kind,body},key)
  const assignment={step:'policy',holder:{role:'engineer'}}
  let child
  try {
    for(let i=0;i<200&&!fs.existsSync(join(home,'fleet.sock'));i++)await sleep(50)
    assert.ok(fs.statSync(join(home,'fleet.sock')).isSocket())
    record('voyage',{title:'Private change review',goal:'Keep source on the assigned step',status:'open'},'pilot-voyage')
    record('plan',{revision:1,steps:[
      {id:'policy',title:'Hide the comparison when the assignment changes',role:'engineer',status:'running'},
      {id:'proof',title:'Check what happens on reassignment',role:'first-mate',status:'running'}
    ]},'pilot-plan')
    const first=record('assignment',assignment,'pilot-engineer')
    assert.deepEqual(record('assignment',assignment,'pilot-engineer'),first)
    const proof=record('assignment',{step:'proof',holder:{role:'first-mate'}},'pilot-inspection')
    console.log('Engine assignments',first.seq,proof.seq)
    cp.execFileSync(process.execPath,['desktop/package.mjs',base,'stage','test','review',cli,home,repo,slug],
      {cwd:resolve(__dirname,'../..'),env:{...env,PATH:process.env.PATH},timeout:30000})
    const src=join(base,'stage/src')
    fs.copyFileSync(join(__dirname,'review-window.cjs'),join(src,'exercise.cjs'))
    fs.copyFileSync(join(__dirname,'fixture-pilot.cjs'),join(src,'fixture-pilot.cjs'))
    const worker=process.env.PROPOSAL_FIXTURE==='1'
    const {command,workerCommand,name,sha}=require('../pilot-evidence.cjs')
    function identify() {
      const modules=fs.readdirSync(src).filter(n=>/\.(js|cjs)$/.test(n)).sort()
        .map(n=>[n,sha(fs.readFileSync(join(src,n)))])
      const files=['tests/review-engine.cjs','tests/fixture-enroll.cjs']
      if(worker)files.push('tests/fixture-dispatch.cjs','tests/fixture-proposal.cjs','tests/fixture-pilot.cjs',
        'pilot-isolation.cjs','pilot-exchange.cjs','text-connector.cjs','first-mate-protocol.cjs','crew-supervisor.cjs','journal.cjs')
      const driver=files.map(n=>[n,sha(fs.readFileSync(join(__dirname,'..',n)))])
      return {mode:worker?'fixture-worker':'built-in',node:process.version,modules,driver}
    }
    const inputs=identify()
    if(worker)cp.execFileSync(process.execPath,[join(__dirname,'fixture-dispatch.cjs'),src],{
      cwd:base,env,stdio:['ignore','inherit','inherit'],timeout:15000
    })
    child=cp.spawn(electron,['--user-data-dir='+dir('profile'),join(src,'exercise.cjs'),'--build-marlotte',...(worker?['--reopen-worker']:[]),...(process.env.PHONE_REVIEW==='1'?['--phone-review']:[])],
      {env,stdio:['ignore','pipe','inherit'],timeout:45000})
    const exited=once(child,'exit')
    let output='',replaced=false
    child.stdout.setEncoding('utf8')
    child.stdout.on('data',chunk=>{output+=chunk;process.stdout.write(chunk)})
    for(let i=0;i<800&&child.exitCode===null&&!child.signalCode;i++){
      if(!replaced&&output.includes('REPLACE_ASSIGNMENT')){
        const next=record('assignment',{...assignment,holder:{role:'engineer',alias:'engineer-2'}},'pilot-reassign')
        assert.notEqual(next.id,first.id)
        replaced=true
        console.log('Engine reassignment',next.seq)
      }
      await sleep(50)
    }
    const [code,signal]=await exited
    assert.equal(code,0,'Electron '+signal)
    assert.ok(replaced && output.includes('REVIEW_REVOKED'))
    const entries=call('voyage.entries',{voyage:slug}).entries
    assert.deepEqual(entries.map(x=>x.kind),['voyage','plan','assignment','assignment','assignment'])
    assert.equal(fs.readFileSync(source,'utf8'),original)
    assert.equal(fs.existsSync(join(host,'engineer.lock')),false)
    console.log('PASS · no extra journal writes, original unchanged, lock released')
    const measured=JSON.parse(fs.readFileSync(join(base,'observations.json'),'utf8'))
    assert.deepEqual(identify(),inputs)
    const candidate=sha(JSON.stringify(inputs))
    const log=JSON.stringify({version:1,voyage:slug,assignment:proof.id,candidate,inputs,...measured,
      unchanged:fs.readFileSync(source,'utf8')===original,released:!fs.existsSync(join(host,'engineer.lock'))})
    const file=join(repo,name)
    assert.ok(Buffer.byteLength(log)<=4096)
    fs.writeFileSync(file,log,{flag:'wx'})
    const input={voyage:slug,kind:'verification',level:'recorded',
      body:{assignment:proof.id,candidate,command:worker?workerCommand:command,exit_code:0,run_by:'first-mate-codex',independent:false},
      refs:[{kind:'file',id:file,sha256:sha(log)}]}
    const verified=call('voyage.record',input,'pilot-observations')
    assert.deepEqual(call('voyage.record',input,'pilot-observations'),verified)
    console.log('Engine verification',verified.seq)
    child=cp.spawn(electron,['--user-data-dir='+dir('second'),join(src,'exercise.cjs'),'--build-marlotte',
      '--recorded-proof',...(process.env.PHONE_REVIEW==='1'?['--phone-review']:[])],{env,stdio:['ignore','pipe','inherit'],timeout:35000})
    const closed=once(child,'exit')
    let proofOutput=''
    child.stdout.setEncoding('utf8')
    child.stdout.on('data',chunk=>{proofOutput+=chunk;process.stdout.write(chunk)})
    const [status]=await closed
    assert.equal(status,0)
    assert.ok(proofOutput.includes('EVIDENCE_REPLAYED'))
    assert.equal(call('voyage.entries',{voyage:slug}).entries.length,6)
  } finally {
    if(child && child.exitCode===null && !child.signalCode) child.kill()
    if(daemon.exitCode===null && !daemon.signalCode) daemon.kill('SIGTERM')
    await stopped
  }
}
if(require.main===module && process.argv.length===4) exercise(...process.argv.slice(2)).catch(e=>{console.error(e);process.exitCode=1})
