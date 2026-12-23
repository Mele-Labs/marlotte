'use strict'
// Only copied into the silent source stage. The supervisor owns a Rust test
// executable with a temporary store. No provider or account configuration.
const {EventEmitter}=require('node:events')
const assert=require('node:assert/strict')
const events=new EventEmitter()
exports.focus=new EventEmitter()
assert.ok(['initial','reopen'].includes(process.env.DIALOGUE_PHASE))
exports.reopened=process.env.DIALOGUE_PHASE==='reopen'
let ask,closed=false,posts=0,offline=false
const ended=Promise.withResolvers(),posted=Promise.withResolvers(),release=Promise.withResolvers()
exports.posted=posted.promise
exports.enroll=({home,repo})=>{
  const settings={home,repo,ship:'marlotte'}
  const state=require('./crew-state.cjs')
  const storage={...settings,...state.stage(settings)}
  state.verify(storage)
  return storage
}
exports.subscribe=(fn,online)=>{
  events.on('posted',fn)
  events.on('connection',online)
  return ()=>{closed=true;events.off('posted',fn);events.off('connection',online)}
}
exports.target=async(storage,workKey)=>{
  assert.match(workKey,/^[a-f0-9]{64}$/)
  const pending=[]
  ask=(command,prefix)=>new Promise((resolve,reject)=>{
    if(offline || !process.stdout.writable) return reject(Error('Engine closed'))
    pending.push(line=>{
      if(!line.startsWith(prefix)) return reject(Error('Unexpected Engine response'))
      try {resolve(JSON.parse(line.slice(prefix.length)))} catch(e) {reject(e)}
    })
    process.stdout.write('ENGINE '+command+'\n')
  })
  require('node:readline').createInterface({input:process.stdin}).on('line',line=>{
    if(line.startsWith('WAKE ')) events.emit('posted',line.slice(5))
    else if(line.startsWith('DISCONNECTED ')) events.emit('connection',false)
    else if(line==='CONNECTED') events.emit('connection',true)
    else if(/^(SEAT|RESULT|DONE|REFUSED) /.test(line)) pending.shift()(line)
  })
  function unavailable(){
    if(offline)return
    offline=true
    events.emit('connection',false)
  }
  function rejectPending(){
    unavailable()
    ended.resolve()
    while(pending.length)pending.shift()('closed')
  }
  process.stdin.once('end',rejectPending)
  process.stdin.once('error',rejectPending)
  process.stdout.on('error',rejectPending)
  const seat=await ask('start','SEAT ')
  return {ship:storage.ship,voyage:'review',name:'engineer',title:'Engineer',since:seat.holder.since,
    peer:seat.role.id,binding:seat.holder.binding,epoch:seat.holder.epoch,conversation:exports.reopened?8:7,roleHistory:true,
    workKey,storage,current:()=>!closed && !offline,transport:async call=>{
      assert.notEqual(call.op,'threads.post')
      if(call.op==='threads.post_to_holder')posts++
      const reply=await ask(JSON.stringify(call),'RESULT ')
      if(!exports.reopened && call.op==='threads.post_to_holder' && posts===2){
        assert.equal(reply.ok,true)
        posted.resolve()
        await release.promise
      }
      return reply
    }}
}
exports.finish=async()=>{
  if(!exports.reopened){
    assert.equal(posts,2)
    assert.ok(closed)
    release.resolve()
    return
  }
  assert.equal(posts,1)
  assert.deepEqual(await ask('finish','DONE '),{owner:3,engineer:3,replaced:false})
  await ended.promise
  await assert.rejects(ask('start','SEAT '),/Engine closed/)
}
exports.detached=()=>closed && !exports.focus.listenerCount('focus')
