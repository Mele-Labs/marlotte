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
  const start=()=>cp.spawn(join(bin,'marlotte-fleetd'),[],{env,stdio:['ignore','ignore','inherit']})
  let daemon=start(),stopped=once(daemon,'exit')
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
    const restart = async () => {
      daemon.kill('SIGTERM')
      await stopped
      assert.equal(daemon.exitCode,0)
      daemon=start()
      stopped=once(daemon,'exit')
      for(let i=0;i<200&&!fs.existsSync(join(home,'fleet.sock'));i++)await sleep(50)
      assert.ok(fs.statSync(join(home,'fleet.sock')).isSocket())
    }
    if (process.env.SUITE_FIXTURE === '1') {
      await require('./suite-exercise.cjs').stage({base,repo,env,slug,cli,home,electron,call,record,dir,restart})
      return
    }
    const group=process.env.GROUP_FIXTURE==='1'
    record('voyage',{title:'Private change review',goal:'Only the current assignee should see the private diff.',status:'open'},'pilot-voyage')
    record('plan',{revision:1,steps:[
      ...(group?[{id:'draft',title:'Keep drafts separate after a transfer',role:'engineer',status:'running'}]:[]),
      {id:'policy',title:'Hide the comparison when the assignment changes',role:'engineer',status:'running'},
      {id:'proof',title:'Confirm a pending check stops when ownership changes',role:'first-mate',status:'running'}
    ]},'pilot-plan')
    if(group) record('assignment',{step:'draft',holder:{role:'engineer'}},'pilot-draft')
    const first=record('assignment',assignment,'pilot-engineer')
    assert.deepEqual(record('assignment',assignment,'pilot-engineer'),first)
    const proof=record('assignment',{step:'proof',holder:{role:'first-mate'}},'pilot-inspection')
    console.log('Engine assignments',first.seq,proof.seq)
    cp.execFileSync(process.execPath,['desktop/package.mjs',base,'stage','test','review',cli,home,repo,slug],
      {cwd:resolve(__dirname,'../..'),env:{...env,PATH:process.env.PATH},timeout:30000})
    const src=join(base,'stage/src')
    fs.copyFileSync(join(__dirname,'review-window.cjs'),join(src,'exercise.cjs'))
    fs.copyFileSync(join(__dirname,'fixture-pilot.cjs'),join(src,'fixture-pilot.cjs'))
    const fromMenu=group && process.env.MENU_GROUP==='1'
    const worker=!fromMenu && (group || process.env.PROPOSAL_FIXTURE==='1')
    if(fromMenu) for(const [name,text] of [['policy.cjs',original],['review-key.cjs','module.exports = change => change.step\n'],['status.cjs',"module.exports = 'Ready'\n"]])
      fs.writeFileSync(join(root,name),text,{flag:'wx'})
    const {command,workerCommand,name,repeatCommand,sha}=require('../pilot-evidence.cjs')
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
    if(worker)cp.execFileSync(process.execPath,[join(__dirname,'fixture-dispatch.cjs'),src,...(group?['group']:[])],{
      cwd:base,env,stdio:['ignore','inherit','inherit'],timeout:15000
    })
    const failure=group && process.env.HISTORY_FAILURE==='1'
    if(group) for(const mode of failure?['seed','missing','failure']:['seed','restore']) {
      const second=join(repo,'private-check-'+first.id+'-2.json')
      if(mode==='missing')fs.renameSync(second,join(base,'missing.json'))
      if(mode==='failure')fs.renameSync(join(base,'missing.json'),second)
      const session=cp.spawn(electron,['--user-data-dir='+dir(mode),join(src,'exercise.cjs'),'--build-marlotte','--group','--phone-review','--history-'+mode,...(fromMenu && mode==='seed'?['--menu-start']:[])],
        {env,stdio:'inherit',timeout:30000})
      assert.deepEqual(await once(session,'exit'),[0,null])
      if(mode==='seed'){
        const slots=fs.readdirSync(host).filter(n=>/^pilot-[a-f0-9]{64}$/.test(n))
        assert.equal(slots.length,1)
        const stage=join(host,slots[0])
        const pair=fs.readFileSync(join(stage,'review','.review.json'),'utf8')
        const history=require('../pilot-change.cjs').checkHistory(stage,pair,3,true)(Array(3).fill('not-run'))
        assert.deepEqual(history.fileRuns,[Array(3).fill('passed')])
        assert.deepEqual(history.experiments,[{before:'1000000',after:'1111111'}])
        const receipts=[]
        function audit(number,head,expected){
          const key='private-check-'+first.id+'-'+number
          const original=join(stage,'.check-'+String(number).padStart(3,'0')+'-'+head+'.json')
          const file=join(repo,key+'.json')
          fs.copyFileSync(original,file,fs.constants.COPYFILE_EXCL)
          const {auditCommand}=require('../pilot-evidence.cjs')
          const bytes=fs.readFileSync(file)
          const audit=cp.spawnSync(process.execPath,[__filename,'--audit-check'],{env,input:bytes})
          assert.equal(audit.status,expected,audit.stderr.toString())
          const input={voyage:slug,level:'recorded',kind:'verification',
            body:{assignment:proof.id,candidate:head,command:auditCommand,exit_code:audit.status,
              run_by:'first-mate-codex',independent:false},refs:[{kind:'file',id:file,sha256:head}]}
          const receipt=call('voyage.record',input,key)
          assert.deepEqual(call('voyage.record',input,key),receipt)
          assert.equal(receipt.seq,5+number)
          receipts.push(bytes.toString())
          return original
        }
        const original=audit(1,history.head,0)
        const tail=join(stage,'.checks.json')
        if(failure){
          // Deliberately inject one failed case in an isolated negative test.
          // Keep the first local pass and restore its head to simulate rollback.
          const old=fs.readFileSync(tail)
          const next=require('../pilot-change.cjs').checkHistory(stage,pair,3,true)(
            Array(3).fill('passed'),{before:'1000000',after:'1011111'},history.head)
          fs.renameSync(audit(2,next.head,1),join(base,'withheld-failure.json'))
          fs.writeFileSync(tail,old)
        } else {
          fs.renameSync(original,join(base,'withheld-run.json'))
          fs.renameSync(tail,join(base,'withheld-head.json'))
        }
        await restart()
        assert.deepEqual(require('../pilot-evidence.cjs').archivedChecks(repo,call('voyage.entries',{voyage:slug}).entries,first.id),receipts)
        console.log(failure?'PASS · recorded pass and injected failure survived restart, local history rolled back to pass':
          'PASS · one Engine verification persisted after restart, local run and head withheld')
      }
    }
    if(failure){
      const entries=call('voyage.entries',{voyage:slug}).entries
      assert.equal(entries.length,7)
      assert.deepEqual(entries.slice(-2).map(x=>x.body.exit_code),[0,1])
      assert.equal(fs.existsSync(join(host,'engineer.lock')),false)
      return
    }
    child=cp.spawn(electron,['--user-data-dir='+dir('profile'),join(src,'exercise.cjs'),'--build-marlotte',...(group?['--group']:worker?['--reopen-worker']:[]),...(process.env.PHONE_REVIEW==='1'?['--phone-review']:[])],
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
    assert.deepEqual(entries.map(x=>x.kind),['voyage','plan',...Array(group?3:2).fill('assignment'),...(group?['verification']:[]),'assignment'])
    assert.equal(fs.readFileSync(source,'utf8'),original)
    assert.equal(fs.existsSync(join(host,'engineer.lock')),false)
    console.log('PASS · no extra journal writes, original unchanged, lock released')
    const measured=JSON.parse(fs.readFileSync(join(base,'observations.json'),'utf8'))
    assert.deepEqual(identify(),inputs)
    if (group) {
      assert.equal(measured.parses,8)
      assert.equal(measured.aborted && measured.hidden,true)
      for(const [file,text] of [['policy.cjs',original],['review-key.cjs','module.exports = change => change.step\n'],['status.cjs',"module.exports = 'Ready'\n"]])
        assert.equal(fs.readFileSync(join(root,file),'utf8'),text)
      assert.equal(measured.comparisons.length,2)
      assert.deepEqual(measured.comparisons[0],measured.comparisons[1])
      const slots=fs.readdirSync(host).filter(n=>/^pilot-[a-f0-9]{64}$/.test(n))
      assert.equal(slots.length,1)
      const files=['policy.cjs','review-key.cjs','status.cjs'].map((relative,i)=>({
        relative,oldText:fs.readFileSync(join(root,relative),'utf8'),
        newText:fs.readFileSync(join(host,slots[0],'review',i+'.cjs'),'utf8')
      }))
      assert.ok(require('../pilot-example.cjs').matches(files))
      const changes=files.map(f=>({file:f.relative,before:sha(f.oldText),after:sha(f.newText)}))
      const candidate=sha(JSON.stringify(changes))
      const log=JSON.stringify({version:1,assignment:proof.id,reviewed:first.id,candidate,changes,
        recipe:sha(JSON.stringify(inputs)),...measured})
      const file=join(repo,'visibility-checks.json')
      fs.writeFileSync(file,log,{flag:'wx'})
      const input={voyage:slug,kind:'verification',level:'recorded',
        body:{assignment:proof.id,candidate,command:(fromMenu?'MENU_GROUP=1 ':'')+'GROUP_FIXTURE=1 node desktop/tests/review-engine.cjs <debug> <electron>',
          exit_code:0,run_by:'first-mate-codex',independent:false},
        refs:[{kind:'file',id:file,sha256:sha(log)}]}
      const receipt=call('voyage.record',input,'group-observations')
      assert.deepEqual(call('voyage.record',input,'group-observations'),receipt)
      const entries=call('voyage.entries',{voyage:slug}).entries
      assert.equal(entries.length,8)
      assert.equal(entries.at(-1).kind,'verification')
      assert.equal(entries.at(-1).body.candidate,candidate)
      assert.equal(entries.at(-1).refs[0].sha256,sha(fs.readFileSync(file)))
      fs.writeFileSync(join(base,'verification.json'),JSON.stringify(entries.at(-1)),{flag:'wx'})
      console.log('Engine verification',receipt.seq,candidate)
      console.log('PASS · three-file proposal reopened in Electron, two verified behavior runs and revoked access')
      return
    }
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
    const [interrupted,reason]=await closed
    assert.equal(interrupted,null)
    assert.equal(reason,'SIGKILL')
    assert.equal(call('voyage.entries',{voyage:slug}).entries.length,6)
    const cfg=require(join(src,'package.json')).buildPlan.journal
    const ticket='proof-'+sha(JSON.stringify([slug,1,proof.id,verified.id,input.body.command,candidate,sha(log)]))
    // The original recipe was measured by Electron, not the Node driver.
    child=cp.spawn(electron,['--user-data-dir='+dir('resume'),join(src,'exercise.cjs'),'--build-marlotte',
      '--recorded-proof','--resume-private',...(process.env.PHONE_REVIEW==='1'?['--phone-review']:[])],
      {env,stdio:['ignore','pipe','inherit'],timeout:35000})
    child.stdout.setEncoding('utf8')
    child.stdout.on('data',chunk=>{proofOutput+=chunk;process.stdout.write(chunk)})
    const [status]=await once(child,'close')
    assert.ok(proofOutput.includes('LOCAL_RESTORED'))
    assert.equal(status,0)
    assert.ok(proofOutput.includes('EVIDENCE_REPLAYED'))
    assert.equal(call('voyage.entries',{voyage:slug}).entries.length,6)
    // The desktop remains a read-only observer. The existing rehearsal writer
    // links each successful execution (including failed assertions) to its input.
    const rows=require('../pilot-evidence.cjs').pending(cfg,ticket,[],measured.trial.recipe)
    assert.equal(rows.length,3)
    for(let run=1;run<=3;run++){
      const row=rows[run-1]
      const bytes=Buffer.from(JSON.stringify(row))
      assert.equal(row.run,run)
      assert.equal(row.recipe,measured.trial.recipe)
      assert.equal(row.ticket,'proof-'+sha(JSON.stringify([slug,1,proof.id,verified.id,input.body.command,candidate,sha(log)])))
      assert.ok(Array.isArray(row.cases)&&row.cases.length===6&&row.cases.every(v=>typeof v==='boolean'))
      const hash=sha(bytes),path=join(repo,'assignment-'+hash+'.json')
      fs.writeFileSync(path,bytes,{flag:'wx'})
      const report={...input,body:{...input.body,command:repeatCommand,exit_code:row.cases.every(Boolean)?0:1},
        refs:[...input.refs,{kind:'file',id:path,sha256:hash}]}
      const key='assignment-repeat-'+hash
      const entry=call('voyage.record',report,key)
      assert.equal(entry.seq,6+run)
      assert.deepEqual(call('voyage.record',report,key),entry)
    }
    assert.deepEqual(identify(),inputs)
    const before=call('voyage.entries',{voyage:slug}).entries
    assert.equal(before.length,9)
    daemon.kill('SIGTERM')
    await stopped
    assert.equal(daemon.exitCode,0)
    daemon=start()
    stopped=once(daemon,'exit')
    for(let i=0;i<200&&!fs.existsSync(join(home,'fleet.sock'));i++)await sleep(50)
    assert.ok(fs.statSync(join(home,'fleet.sock')).isSocket())
    assert.deepEqual(call('voyage.entries',{voyage:slug}).entries,before)
    console.log('ENGINE_RESTORED · all nine entries unchanged')
    child=cp.spawn(electron,['--user-data-dir='+dir('third'),join(src,'exercise.cjs'),'--build-marlotte',
      '--recorded-proof','--restore-runs',...(process.env.PHONE_REVIEW==='1'?['--phone-review']:[])],
      {env,stdio:['ignore','pipe','inherit'],timeout:35000})
    let history=''
    child.stdout.on('data',chunk=>{history+=chunk;process.stdout.write(chunk)})
    const [restored]=await once(child,'close')
    assert.equal(restored,0)
    assert.ok(history.includes('HISTORY_RESTORED'))
    assert.equal(call('voyage.entries',{voyage:slug}).entries.length,9)
  } finally {
    if(child && child.exitCode===null && !child.signalCode) child.kill()
    if(daemon.exitCode===null && !daemon.signalCode) daemon.kill('SIGTERM')
    await stopped
  }
}
if(require.main===module && process.argv.length===4) exercise(...process.argv.slice(2)).catch(e=>{console.error(e);process.exitCode=1})

if(require.main===module && process.argv.length===3 && process.argv[2]==='--audit-check'){
  const row=JSON.parse(fs.readFileSync(0,'utf8'))
  process.exitCode=require('../pilot-evidence.cjs').auditExit(row)
}
