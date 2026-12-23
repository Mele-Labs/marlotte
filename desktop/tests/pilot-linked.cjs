'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs')
const {EventEmitter}=require('node:events')
// Run something after the real parser finishes and before its result is used.
const pilotCheck=require('../pilot-check.cjs'),parse=pilotCheck.checkJavaScript
let parsed
pilotCheck.checkJavaScript=async bytes=>{const result=await parse(bytes);parsed?.();return result}
const {assignmentReview}=require('../pilot-turn.cjs')

const bodies=n=>Array.from({length:n},(_,i)=>`module.exports = ${i+10}\n`)
function setup(t,names=['selected.cjs']) {
  const dir=fs.realpathSync(fs.mkdtempSync(require('node:os').tmpdir()+'/linked-'))
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}))
  const root=dir+'/root',stage=dir+'/stage'
  for (const path of [root,stage]) fs.mkdirSync(path,{mode:0o700})
  const text='module.exports = 1\n'
  for (const name of names) fs.writeFileSync(root+'/'+name,text)
  const parent=Object.assign(new EventEmitter(),{isDestroyed:()=>false,webContents:{}})
  // sheets, previews and confirms count one session. reads counts them all.
  const state={sheets:0,previews:0,confirms:0,reads:0}
  let cancel,task
  function pinned(){
    const own=cancel=new AbortController()
    return {
      key:'a'.repeat(64),signal:own.signal,current:()=>!own.signal.aborted,
      release:()=>own.abort(),watchWorkspace(){},
      async confirm(){
        state.confirms++
        await state.onConfirm?.()
        assert.ok(!own.signal.aborted)
      },
      present(_window,_change,_signal,repeat){
        if (repeat) { state.repeat=repeat; return }
        state.previews++
        state.onPreview?.()
        queueMicrotask(()=>task.decisionItem().click(null,parent))
      }
    }
  }
  // Each call stands for a fresh desktop process over the same private files.
  function start(){
    Object.assign(state,{sheets:0,previews:0,confirms:0,repeat:undefined})
    const pin=pinned()
    task=assignmentReview({pinAssignment:()=>pin},{step:'s',entry:'ve_1',role:'engineer'},
      {parent,current:()=>true,signal:new AbortController().signal,task:'edit'},held=>({root,stage,current:held.current}))
    return task
  }
  start()
  const receipt={request:'ms_'+'1'.repeat(26),reply:'ms_'+'2'.repeat(26),binding:'bd_'+'1'.repeat(26),epoch:3,
    body:names.length===1?'module.exports = 2\n':JSON.stringify(bodies(names.length))}
  const read=async()=>{state.reads++;return {...receipt}}
  const link={request:receipt.request,read,expected:names.map(relative=>({relative,text})),
    decode:body=>names.length===1?[body]:JSON.parse(body)}
  const pick=async()=>({canceled:false,filePaths:names.map(name=>root+'/'+name)})
  const show=allow=>async(_parent,sheet)=>{
    state.sheets++
    state.onSheet?.(sheet.buttons[1])
    return {response:allow(sheet.buttons[1])?1:0}
  }
  const skipCheck=action=>action!=='Check once', all=()=>true
  const run=(allow=skipCheck)=>task.linked(link,pick,show(allow))
  const resume=(reader,allow=all)=>start().resume(show(allow),pick,undefined,names.length,false,reader)
  const replay=()=>{const pin=pinned();return state.repeat(pin,pin.confirm)}
  const sample=()=>task.sample(()=>'module.exports = 2\n',pick,show(skipCheck))
  function untouched(){
    assert.deepEqual(fs.readdirSync(stage),[])
    for (const name of names) assert.equal(fs.readFileSync(root+'/'+name,'utf8'),text)
    assert.ok(cancel.signal.aborted)
  }
  return {state,run,resume,replay,sample,read,receipt,link,stage,untouched}
}
const darwin={skip:process.platform!=='darwin'}
const other={request:'ms_'+'3'.repeat(26),reply:'ms_'+'3'.repeat(26),body:'module.exports = 3\n',binding:'bd_'+'2'.repeat(26),epoch:4}
test('linked proposal can stage privately while declining the check',async t=>{
  const {state,run}=setup(t)
  const result=await run()
  assert.equal(result.status,'staged')
  assert.equal(result.check,'not-run')
  assert.equal(state.sheets,2)
})
for (const field of Object.keys(other)) test('changed '+field+' invalidates an open approval',async t=>{
  const {state,run,receipt,untouched}=setup(t)
  state.onSheet=()=>{receipt[field]=other[field]}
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
for (const field of ['binding','epoch']) test('a reply without its '+field+' cannot reach preview',async t=>{
  const {state,run,receipt,untouched}=setup(t)
  delete receipt[field]
  await assert.rejects(run())
  assert.equal(state.previews,0)
  untouched()
})
test('correction during the Engine refresh stops the write',async t=>{
  const {state,run,receipt,untouched}=setup(t)
  state.onSheet=()=>{state.onConfirm=()=>{receipt.body=other.body}}
  await assert.rejects(run())
  assert.equal(state.sheets,1)
  untouched()
})
test('correction at the check sheet reports the staged copy and no check',async t=>{
  const {state,run,receipt,stage}=setup(t)
  state.onSheet=action=>{if (action==='Check once') receipt.body=other.body}
  assert.deepEqual(await run(()=>true),{status:'refused',copies:'saved',check:'not-run'})
  assert.deepEqual(fs.readdirSync(stage).sort(),['.review.json','selected.cjs'])
  assert.equal(state.repeat,undefined)
})
test('correction while the check runs leaves its result unknown',darwin,async t=>{
  const {state,run,receipt}=setup(t)
  state.onSheet=action=>{
    if (action!=='Check once') return
    const before=state.confirms
    state.onConfirm=()=>{if (state.confirms===before+2) receipt.body=other.body}
  }
  assert.deepEqual(await run(()=>true),{status:'refused',copies:'saved',check:'unknown'})
  assert.equal(state.repeat,undefined)
})
test('a copy changed at the check sheet is not reported as staged',async t=>{
  const {state,run,stage}=setup(t)
  state.onSheet=action=>{if (action==='Check once') fs.writeFileSync(stage+'/selected.cjs','module.exports = 9\n')}
  assert.deepEqual(await run(()=>true),{status:'refused',copies:'unknown',check:'not-run'})
})
test('replay reads the reply again and refuses a correction',darwin,async t=>{
  const {state,run,replay,receipt}=setup(t)
  assert.equal((await run(()=>true)).check,'passed')
  const reads=state.reads
  assert.equal(await replay(),'passed')
  assert.ok(state.reads>reads)
  receipt.body=other.body
  await assert.rejects(replay())
})
for (const names of [['selected.cjs'],['b.cjs','a.cjs']]) {
  test('correction while a replayed check runs is refused · '+names.length+' file',darwin,async t=>{
    const {state,run,replay,receipt}=setup(t,names)
    t.after(()=>{parsed=undefined})
    assert.equal((await run(()=>true)).check,'passed')
    let checks=0
    parsed=()=>{if (++checks===names.length) receipt.body=other.body}
    await assert.rejects(replay())
    assert.equal(checks,names.length)
  })
  // A failure can land between any two writes. Say what it left behind.
  const single=names.length===1
  for (const [step,copies] of [['record','incomplete'],['folder',single?'unsynced':'incomplete'],...(single?[]:[['publish','unsynced']])])
    test('a failed '+step+' write reports its copies as '+copies+' · '+names.length+' file',async t=>{
      const {run,stage}=setup(t,names)
      const files=require('../private-files.cjs'),sync=files.syncFolder,write=fs.writeFileSync
      t.after(()=>{files.syncFolder=sync;fs.writeFileSync=write})
      let syncs=0
      files.syncFolder=dir=>{if (++syncs===(step==='publish'?2:1)) throw Error('injected');return sync(dir)}
      if (step==='record') fs.writeFileSync=(file,...rest)=>{
        if (String(file).endsWith('.review.json')) throw Error('injected')
        return write(file,...rest)
      }
      assert.deepEqual(await run(()=>true),{status:'refused',copies,check:'not-run'})
      const at=single?stage:stage+'/'+fs.readdirSync(stage)[0]
      assert.equal(fs.existsSync(at+'/.review.json'),step!=='record')
      assert.equal(fs.existsSync(at+'/'+(single?names[0]:'0.cjs')),true)
    })
  const label=' · '+names.length+' file'
  test('restart rechecks the recorded reply'+label,darwin,async t=>{
    const {state,run,resume,replay,read,receipt}=setup(t,names)
    assert.equal((await run()).check,'not-run')
    let asked
    const reads=state.reads
    const result=await resume(link=>{asked=link;return read()})
    assert.equal(result.check,'passed')
    assert.equal(result.linked,true)
    assert.ok(state.reads>reads)
    const {body,...ids}=receipt
    assert.deepEqual(asked,{...ids,body:require('node:crypto').createHash('sha256').update(body).digest('hex')})
    receipt.body=other.body
    await assert.rejects(replay())
  })
  for (const field of Object.keys(other)) test('restart after a changed '+field+' opens no sheet'+label,async t=>{
    const {state,run,resume,read,receipt}=setup(t,names)
    assert.equal((await run()).status,'staged')
    receipt[field]=other[field]
    const reads=state.reads
    await assert.rejects(resume(read))
    assert.equal(state.reads,reads+1)
    assert.equal(state.sheets,0)
  })
  test('restart without a way to read the reply is refused'+label,async t=>{
    const {state,run,resume}=setup(t,names)
    assert.equal((await run()).status,'staged')
    await assert.rejects(resume())
    assert.equal(state.sheets,0)
  })
}
test('restart rechecks a correction arriving at the check sheet',async t=>{
  const {state,run,resume,read,receipt}=setup(t)
  await run()
  state.onSheet=action=>{if (action==='Check once') receipt.body=other.body}
  await assert.rejects(resume(read))
  assert.equal(state.repeat,undefined)
})
// Before links were recorded, a linked stage wrote exactly these fields too.
test('a stage recorded without a link reopens as not linked and never as linked',darwin,async t=>{
  const {state,sample,resume,read,stage}=setup(t)
  assert.equal((await sample()).status,'staged')
  const record=JSON.parse(fs.readFileSync(stage+'/.review.json','utf8'))
  assert.equal(record.version,1)
  assert.deepEqual(Object.keys(record),['version','relative','base','slot','assignmentKey','original','copy'])
  await assert.rejects(resume(read))
  assert.equal(state.sheets,0)
  const result=await resume()
  assert.equal(result.check,'passed')
  assert.equal(result.linked,undefined)
  assert.equal(state.reads,0)
})
test('an altered link record cannot reopen',async t=>{
  const {state,run,resume,read,stage}=setup(t)
  await run()
  const file=stage+'/.review.json',saved=JSON.parse(fs.readFileSync(file,'utf8'))
  for (const change of [{link:undefined},{version:1},{link:{...saved.link,extra:1}},{link:{...saved.link,epoch:9}}]) {
    fs.writeFileSync(file,JSON.stringify({...saved,...change}))
    await assert.rejects(resume(read))
    await assert.rejects(resume())
  }
  assert.equal(state.sheets,0)
})
test('files offered out of order keep their own replacement',async t=>{
  const names=['c.cjs','a.cjs','b.cjs'],{run,stage}=setup(t,names)
  assert.equal((await run()).status,'staged')
  const want=bodies(3)
  // Copies are numbered in path order.
  for (const [i,name] of ['a.cjs','b.cjs','c.cjs'].entries())
    assert.equal(fs.readFileSync(stage+'/review/'+i+'.cjs','utf8'),want[names.indexOf(name)])
})
test('a file offered twice is refused',async t=>{
  const {state,run,link,untouched}=setup(t,['a.cjs','b.cjs'])
  link.expected[1]=link.expected[0]
  await assert.rejects(run())
  assert.equal(state.previews,0)
  untouched()
})
