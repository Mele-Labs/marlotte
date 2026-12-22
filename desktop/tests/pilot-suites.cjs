'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const { suites } = require('../pilot-suites.cjs')
const { summary } = require('./fixture-suites.cjs')
const pass = { name:'Session', passed:2, failed:0, identities:'two' }
const fail = { ...pass, passed:1, failed:1 }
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
    assert.deepEqual(f.view().latest,[{name:'Session',passed:1,failed:1}])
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
  assert.equal(summary(tap,1,'session',2).failed,1)
  assert.throws(()=>summary(tap,0,'session',2))
  for (const bad of [tap.slice(12),tap.replace('skipped 0','skipped 1'),tap.replace('ok 2','ok 1')])
    assert.throws(()=>summary(bad,1,'session',2))
})
