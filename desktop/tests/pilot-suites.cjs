'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const { suites } = require('../pilot-suites.cjs')
const { summary } = require('./fixture-suites.cjs')
const pass = { name:'Session', passed:2, failed:0, identities:'two', outcomes:'11' }
const fail = { ...pass, passed:1, failed:1, outcomes:'10' }
function fixture() {
  const pin = { assignment:'a', report:'h', checks:['c'] }
  const f = { current:pin, approvals:0, launches:0, approve:()=>true, execute:()=>[fail] }
  const runner = suites({pin,original:[pass],execute(...args){ f.launches++; return f.execute(...args) }},
    ()=>f.current,async()=>true,()=>{},()=>{ f.approvals++; return f.approve() })
  const view = () => runner.project({assignment:{entry:'a'}})
  return Object.assign(f,{runner,view,run:(key=view().ticket)=>runner.run({},key)})
}

test('failure remains visible after cancellation, interruption and invalid results',async()=>{
  const f = fixture()
  assert.ok(await f.run())
  const result = () => {
    assert.equal(f.view().runs,1)
    assert.deepEqual(f.view().latest,[fail])
    assert.deepEqual(f.view().original,[pass])
  }
  result()
  f.approve = () => false
  await f.run()
  assert.equal(f.view().state,'cancelled')
  assert.equal(f.launches,1)
  result()
  f.approve = () => true
  for (const execute of [()=>[],()=>{throw Error()},()=>[{...pass, identities:'other'}],()=>[{...pass,passed:3}]]){
    f.execute = execute
    await f.run()
    assert.equal(f.view().state,'unavailable')
    result()
  }
  f.execute = ()=>[pass]
  await f.run()
  assert.equal(f.view().runs,2)
  assert.equal(f.view().latest[0].failed,0)
})

test('one request per ticket and a stale approval cannot start a suite',async()=>{
  const f = fixture(), gate = Promise.withResolvers(), waiting = Promise.withResolvers()
  f.approve = () => {waiting.resolve();return gate.promise}
  const key = f.view().ticket
  assert.equal(await f.run('other'),false)
  const pending = f.run(key)
  await waiting.promise
  assert.equal(await f.run(key),false)
  assert.equal(f.approvals,1)
  f.current = {...f.current, assignment:'replacement'}
  f.runner.update()
  gate.resolve(true)
  await pending
  assert.equal(f.launches,0)
  assert.equal(f.view(),undefined)
})

test('withdrawal while running aborts the recipe and a late result stays hidden',async()=>{
  const f = fixture(), original = f.current
  const started = Promise.withResolvers(), gate = Promise.withResolvers()
  f.execute = (signal, confirm, progress) => {
    started.resolve({signal,confirm,progress})
    return gate.promise
  }
  const key = f.view().ticket
  const pending = f.run()
  const {signal,confirm,progress} = await started.promise
  await confirm()
  progress(0)
  assert.equal(f.view().index,0)
  f.current = {...original,checks:['new']}
  f.runner.update()
  assert.equal(signal.aborted,true)
  f.current = original
  await assert.rejects(confirm())
  gate.resolve([pass])
  await pending
  assert.equal(f.launches,1)
  assert.equal(f.view().runs,0)
  assert.equal(f.view().latest,undefined)
  assert.equal(await f.run(key),false)
})

test('the runner rejects partial TAP, skipped cases and inconsistent exit codes',()=>{
  const tap = 'ok 1 - first\nnot ok 2 - second\n# tests 2\n# pass 1\n# fail 1\n# skipped 0\n# cancelled 0\n# todo 0\n'
  const one=summary(tap,1,'session',2)
  const two=summary(tap.replace('not ok 2','ok 2').replace('ok 1','not ok 1'),1,'session',2)
  assert.equal(one.failed,1)
  assert.equal(one.identities,two.identities)
  assert.deepEqual([one.outcomes,two.outcomes],['10','01'])
  assert.throws(()=>summary(tap.replace('first','first # SKIP disabled'),1,'session',2))
  assert.throws(()=>summary(tap,0,'session',2))
  for (const bad of [tap.slice(12),tap.replace('skipped 0','skipped 1'),tap.replace('ok 2','ok 1')])
    assert.throws(()=>summary(bad,1,'session',2))
})

test('recovery keeps failures, refuses gaps, conflicting records and changed logs',t=>{
  const fs=require('node:fs'), {join}=require('node:path')
  const {history,command}=require('../pilot-suite-history.cjs')
  const {sha}=require('../pilot-evidence.cjs')
  const base=fs.mkdtempSync('/private/tmp/d21-crew-')
  t.after(()=>fs.rmSync(base,{recursive:true,force:true}))
  const home=join(base,'home'),repo=join(base,'repo'),ship='demo'
  for(const dir of [home,repo,join(base,'home.crew-hosts',ship),join(base,'home.crew-worktrees',ship,'engineer')])
    fs.mkdirSync(dir,{recursive:true,mode:0o700})
  require('./fixture-enroll.cjs').enroll({home,repo,ship})
  const cfg={home,repo,pilot:{ship,...require('../crew-state.cjs').stage({home,repo,ship})}}
  let log=sha('failure')
  const recipe={pin:{assignment:'a',commits:['rev']},binary:sha('node'),runner:sha('recipe'),
    archiveHash:sha('source'),original:[pass],localLogs:()=>[log],verifiedLog:()=>log}
  const h=history(cfg,recipe)
  assert.throws(()=>h.save(1,[{...fail,identities:'other'}]))
  for(const outcomes of [undefined,'1','00','11','0x']) assert.throws(()=>h.save(1,[{...fail,outcomes}]))
  h.save(1,[fail])
  assert.throws(()=>h.save(1,[pass]))
  assert.deepEqual(history(cfg,recipe).read([]).latest,[fail])
  log=sha('changed')
  assert.throws(()=>h.read([]))
  log=sha('failure')
  const {row,hash}=JSON.parse(fs.readFileSync(h.local(1)))
  const id=join(repo,'comparison-'+hash+'.json')
  fs.writeFileSync(id,JSON.stringify(row))
  const ref={kind:'file',hash:'matches',id,sha256:hash}
  const record={command,independent:false,candidate:'rev',exit:1,refs:[ref,
    {...ref,id:join(repo,'suite-'+log+'.log'),sha256:log}]}
  assert.equal(h.read([record]).recorded,1)
  fs.renameSync(h.local(1),join(base,'aside'))
  assert.deepEqual(h.read([record]).latest,[fail])
  assert.throws(()=>history(cfg,{...recipe,verifiedLog:()=>sha('other')}).read([record]))
  for(const edit of [{exit:0},{candidate:'other'},{refs:[ref]}])
    assert.throws(()=>h.read([{...record,...edit}]))
  assert.throws(()=>history(cfg,{...recipe,binary:sha('new')}).read([record]))
  h.save(2,[pass])
  assert.deepEqual(h.read([record]).outcomes,[['10'],['11']])
  assert.throws(()=>h.read([]))
  fs.appendFileSync(h.local(2),'x')
  assert.throws(()=>h.read([record]))
})

test('failed persistence cannot publish success and recovery changes trigger refresh',async()=>{
  const pin={assignment:'a'}
  let missing=false
  const runner=suites({pin,original:[pass],execute:()=>[pass]},()=>pin,async()=>true,()=>{},()=>true,{
    read(){ if(missing) throw Error(); return {runs:0,recorded:0} },
    save(){ throw Error() }
  })
  const view=()=>runner.project({assignment:{entry:'a'}})
  await runner.run({},view().ticket)
  assert.equal(view().state,'unavailable')
  assert.equal(view().latest,undefined)
  missing=true
  assert.ok(runner.update())
  assert.equal(view().state,'missing')
  assert.equal(runner.update(),false)
  missing=false
  assert.ok(runner.update())
  missing=true
  assert.equal(view().state,'missing')
  missing=false
  assert.ok(runner.update())
  assert.ok(view().ticket)
})

test('a full receipt history withdraws outstanding tickets before approval',async()=>{
  const pin={assignment:'a'}
  let runs=99, approvals=0
  const runner=suites({pin,original:[pass]},()=>pin,async()=>true,()=>{},()=>{approvals++;return true},{
    read:()=>({runs,recorded:runs,latest:[pass],outcomes:Array.from({length:runs},()=>['11'])})
  })
  const view=()=>runner.project({assignment:{entry:'a'}})
  const ticket=view().ticket
  assert.ok(ticket)
  runs++
  assert.equal(await runner.run({},ticket),false)
  assert.equal(approvals,0)
  assert.equal(view().ticket,undefined)
  assert.equal(view().outcomes.length,100)
})
