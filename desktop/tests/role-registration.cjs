'use strict'
const {test}=require('node:test')
const assert=require('node:assert/strict')
const {EventEmitter}=require('node:events')
const {registration}=require('../role-registration.cjs')
const card={ship:'fixture',role:'first-mate',ticket:8,existing:false}
function fixture(show,overrides={}) {
  const surface=()=>Object.assign(new EventEmitter(),{isDestroyed:()=>false})
  const win=Object.assign(surface(),{webContents:surface()})
  const calls=[]
  const api=registration({firstMate:async()=>card,register:async id=>{calls.push(['register',id]);return 'rc_test'},
    cancel:async id=>calls.push(['cancel',id]),...overrides},'fixture',show)
  return {api,win,calls}
}
test('owner sees the exact Ship, permanent role and separate binding choice',async()=>{
  const {api,win,calls}=fixture(async (parent,o)=>{
    assert.equal(parent,win)
    assert.equal(o.message,'Add First mate to fixture?')
    assert.match(o.detail,/grants no permissions/)
    assert.equal(o.defaultId,0)
    assert.equal(o.cancelId,0)
    return {response:1}
  })
  assert.equal(await api.firstMate(win),'registered')
  assert.deepEqual(calls,[['register',8]])
})
for(const reason of ['close','closed','destroyed','did-start-navigation','render-process-gone','stop','replace']){
  test(reason+' discards late Add role',async()=>{
    const {api,win,calls}=fixture(async()=>{
      if(reason==='stop') api.stop()
      else if(reason==='replace') win.webContents=new EventEmitter()
      else (reason.startsWith('close')?win:win.webContents).emit(reason)
      return {response:1}
    })
    assert.equal(await api.firstMate(win),'dismissed')
    assert.deepEqual(calls,[['cancel',8]])
  })
}
test('overlap and Quit during a suspended lookup cannot open a sheet',async()=>{
  const hold=Promise.withResolvers()
  const {api,win,calls}=fixture(assert.fail,{firstMate:()=>hold.promise})
  const first=api.firstMate(win)
  assert.equal(await api.engineer(win),'busy')
  api.stop()
  hold.resolve(card)
  assert.equal(await first,'dismissed')
  assert.deepEqual(calls,[['cancel',8]])
})
test('wrong Ship or role cancels its ticket',async()=>{
  for(const change of [{ship:'other'},{role:'engineer'},{existing:true}]){
    const {api,win,calls}=fixture(assert.fail,{firstMate:async()=>({...card,...change})})
    assert.equal(await api.firstMate(win),'unavailable')
    assert.deepEqual(calls,[['cancel',8]])
  }
})
test('lost reply requires roster refresh without another submit or cancellation',async()=>{
  let n=0
  const {api,win,calls}=fixture(async()=>({response:1}),{register:async()=>{n++;throw Error()}})
  assert.equal(await api.firstMate(win),'refresh')
  assert.equal(n,1)
  assert.deepEqual(calls,[])
})

test('a prevented close aborts the sheet and shutdown blocks later registration',async()=>{
  let reads=0
  const {api,win,calls}=fixture(async(parent,o)=>{
    const closed=new Promise(resolve=>o.signal.addEventListener('abort',()=>resolve({response:1})))
    parent.emit('close')
    return closed
  },{firstMate:async()=>{reads++;return card}})
  assert.equal(await api.firstMate(win),'dismissed')
  api.stop()
  assert.equal(await api.firstMate(win),'dismissed')
  assert.equal(reads,1)
  assert.deepEqual(calls,[['cancel',8]])
})
