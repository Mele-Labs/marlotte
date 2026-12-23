'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs')
const {EventEmitter}=require('node:events')
const {assignmentReview}=require('../pilot-turn.cjs')

function setup(t) {
  const dir=fs.realpathSync(fs.mkdtempSync(require('node:os').tmpdir()+'/linked-'))
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}))
  const root=dir+'/root',stage=dir+'/stage'
  for (const path of [root,stage]) fs.mkdirSync(path,{mode:0o700})
  const relative='selected.cjs',text='module.exports = 1\n'
  fs.writeFileSync(root+'/'+relative,text)
  const parent=Object.assign(new EventEmitter(),{isDestroyed:()=>false,webContents:{}})
  const cancel=new AbortController()
  const state={sheets:0,previews:0}
  const pin={
    key:'a'.repeat(64),signal:cancel.signal,current:()=>!cancel.signal.aborted,
    release:()=>cancel.abort(),confirm:async()=>assert.ok(pin.current()),watchWorkspace(){},
    present(){
      state.previews++
      state.onPreview?.()
      queueMicrotask(()=>task.decisionItem().click(null,parent))
    }
  }
  const task=assignmentReview({pinAssignment:()=>pin},{step:'s',entry:'ve_1',role:'engineer'},
    {parent,current:()=>true,signal:new AbortController().signal,task:'edit'},()=>({root,stage,current:pin.current}))
  const receipt={request:'ms_'+'1'.repeat(26),reply:'ms_'+'2'.repeat(26),body:'module.exports = 2\n'}
  const link={request:receipt.request,read:async()=>({...receipt}),expected:[{relative,text}],decode:body=>[body]}
  const run=()=>task.linked(link,async()=>({canceled:false,filePaths:[root+'/'+relative]}),async()=>{
    state.sheets++
    state.onSheet?.()
    return {response:state.sheets===1?1:0}
  })
  function untouched(){
    assert.deepEqual(fs.readdirSync(stage),[])
    assert.equal(fs.readFileSync(root+'/'+relative,'utf8'),text)
    assert.ok(cancel.signal.aborted)
  }
  return {state,run,receipt,link,untouched}
}
test('linked proposal can stage privately while declining the check',async t=>{
  const {state,run}=setup(t)
  const result=await run()
  assert.equal(result.status,'staged')
  assert.equal(result.check,'not-run')
  assert.equal(state.sheets,2)
})
for (const field of ['request','reply','body']) test('changed '+field+' invalidates an open approval',async t=>{
  const {state,run,receipt,untouched}=setup(t)
  state.onSheet=()=>{receipt[field]=field==='body'?'corrected':'ms_'+'3'.repeat(26)}
  await assert.rejects(run())
  assert.equal(state.sheets,1)
  untouched()
})
test('correction during comparison closes review before any approval sheet',async t=>{
  const {state,run,receipt,untouched}=setup(t)
  state.onPreview=()=>{receipt.body='corrected'}
  assert.equal((await run()).status,'denied')
  assert.equal(state.sheets,0)
  untouched()
})
for (const field of ['relative','text']) test('different offered '+field+' cannot reach preview',async t=>{
  const {state,run,link,untouched}=setup(t)
  link.expected[0][field]='different.cjs'
  await assert.rejects(run())
  assert.equal(state.previews,0)
  untouched()
})
