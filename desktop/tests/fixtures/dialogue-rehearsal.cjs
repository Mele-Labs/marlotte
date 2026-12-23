'use strict'
// Only copied into the silent source stage. The child is a Rust test
// executable with a temporary store. No provider or account configuration.
const {join}=require('node:path')
const {EventEmitter,once}=require('node:events')
const assert=require('node:assert/strict')
const events=new EventEmitter()
exports.focus=new EventEmitter()
const base=require('./package.json').base
let child,exit,ask,closed=false,posts=0,offline=false
const posted=Promise.withResolvers(),release=Promise.withResolvers()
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
  child=require('node:child_process').spawn(join(base,'engine-test'),
    ['an_engineer_finds_and_answers_requests_by_itself','--nocapture','--test-threads=1'],
    {env:{MARLOTTE_ENGINEER_REHEARSAL:'1',TMPDIR:base},stdio:['pipe','pipe','inherit'],timeout:25000})
  exit=once(child,'exit')
  const pending=[]
  ask=(command,prefix)=>new Promise((resolve,reject)=>{
    if(offline || !child.stdin.writable) return reject(Error('Engine closed'))
    pending.push(line=>{
      if(!line.startsWith(prefix)) return reject(Error('Unexpected Engine response'))
      try {resolve(JSON.parse(line.slice(prefix.length)))} catch(e) {reject(e)}
    })
    child.stdin.write(command+'\n')
  })
  require('node:readline').createInterface({input:child.stdout}).on('line',line=>{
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
    while(pending.length)pending.shift()('closed')
  }
  // Refuse new work at exit. A final response can still be buffered on stdout.
  child.once('exit',unavailable)
  child.once('close',rejectPending)
  child.once('error',rejectPending)
  child.stdin.on('error',rejectPending)
  const seat=await ask('start','SEAT ')
  return {ship:storage.ship,voyage:'review',name:'engineer',title:'Engineer',since:seat.holder.since,
    peer:seat.role.id,binding:seat.holder.binding,epoch:seat.holder.epoch,conversation:7,roleHistory:true,
    workKey,storage,current:()=>!closed && !offline,transport:async call=>{
      assert.notEqual(call.op,'threads.post')
      if(call.op==='threads.post_to_holder')posts++
      const reply=await ask(JSON.stringify(call),'RESULT ')
      if(call.op==='threads.post_to_holder' && posts===2){
        assert.equal(reply.ok,true)
        posted.resolve()
        await release.promise
      }
      return reply
    }}
}
exports.finish=async()=>{
  assert.equal(posts,2)
  assert.deepEqual(await ask('finish','DONE '),{owner:2,engineer:2,replaced:false})
  assert.equal((await exit)[0],0)
  await assert.rejects(ask('start','SEAT '),/Engine closed/)
  release.resolve()
}
exports.detached=()=>closed && !exports.focus.listenerCount('focus')
