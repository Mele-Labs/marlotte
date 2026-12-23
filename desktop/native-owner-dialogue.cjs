'use strict'
// Main only. A role already held outside the desktop. No CLI or unguarded
// fallback, and no credential, Engine path or operation selected by IPC.
const THREAD=/^th_[0-9A-HJKMNP-TV-Z]{26}$/
// Reconnect after a recoverable loss only, never while the stream is healthy.
const FIRST_RETRY=500, LAST_RETRY=30_000
async function recipient(host,name){
  if(!['engineer','first-mate'].includes(name))throw Error('Conversation unavailable')
  const value=JSON.parse(await host.dialogueRecipient(name))
  if(Object.keys(value).sort().join()!=='binding,epoch,peer,since' ||
     typeof value.peer!=='string' || !/^cr_[0-9A-HJKMNP-TV-Z]{26}$/.test(value.peer) ||
     typeof value.binding!=='string' || !/^bd_[0-9A-HJKMNP-TV-Z]{26}$/.test(value.binding) ||
     !Number.isInteger(value.epoch) || value.epoch<1 || value.epoch>0xffffffff ||
     typeof value.since!=='string' || !Number.isFinite(Date.parse(value.since)))
    throw Error('Conversation unavailable')
  return Object.freeze(value)
}
async function connect(host,voyage,role,{binding,epoch}){
  const route=await host.ownerDialogue(voyage,role,binding,epoch)
  // Wakes only once this conversation's thread is open and attached.
  let opened=false,attached=false,subscribed=false
  async function transport({op,v,input,idempotency_key}){
    const payload=JSON.stringify({op:'',v,input,idempotency_key})
    switch(op){
      case 'crew.roles': return JSON.parse(await route.roster(payload))
      case 'threads.open': {
        const reply=JSON.parse(await route.open(payload))
        if(reply?.ok===true)opened=true
        return reply
      }
      case 'threads.list': {
        const ready=opened
        const reply=JSON.parse(await route.list(payload))
        if(ready && reply?.ok===true)attached=true
        return reply
      }
      case 'threads.read': return JSON.parse(await route.read(payload))
      case 'threads.post_to_holder': return JSON.parse(await route.postToHolder(payload))
      default: throw Error('Conversation unavailable')
    }
  }
  // As voyage-dialogue-host.cjs expects: hint(thread) asks for a verified
  // re-read and carries nothing else; online(false) until the socket opens,
  // online(true) once it has. Returns synchronous cleanup.
  transport.subscribe=(hint,online)=>{
    if(subscribed || !opened || !attached || typeof hint!=='function' || typeof online!=='function')
      throw Error('Conversation unavailable')
    subscribed=true
    let closed=false,live=false,delay=0,timer,watch
    const stop=()=>{
      if(closed)return
      closed=true
      clearTimeout(timer)
      try { watch?.close() } catch {}
    }
    // Stale callbacks stay silent after close.
    const offline=()=>{ if(!closed)online(false) }
    const fail=()=>{
      const was=!closed
      stop()
      if(was) try { online(false) } catch {}
    }
    online(false)
    try {
      watch=route.watch()
      if(!watch || typeof watch.next!=='function' || typeof watch.close!=='function')throw Error()
    } catch { fail(); return stop }
    async function pump(){
      while(!closed){
        const event=await watch.next()
        if(closed)return
        if(event==='connected' && !live){
          live=true
          delay=0
          online(true)
        } else if(event==='lost'){
          live=false
          offline()
          delay=Math.min(delay ? delay*2 : FIRST_RETRY,LAST_RETRY)
          await new Promise(resume=>{ timer=setTimeout(resume,delay) })
        } else if(live && typeof event==='string' && THREAD.test(event)){
          hint(event)
        } else return fail() // 'ended', malformed or out of order
      }
    }
    void pump().catch(fail)
    return stop
  }
  return Object.freeze(transport)
}
// Build the target in main, before registering renderer handlers. Revalidate
// the original work and enrollment across both asynchronous native calls.
async function prepare({host,journal,storage,voyage,name,conversation,current}){
  storage=Object.freeze({...storage})
  const {ship,home,hostDir,repo,worktrees}=storage
  const title=name==='engineer'?'Engineer':name==='first-mate'?'First mate':undefined
  const workKey=journal.dialogueKey()
  const valid=()=>current()===true && journal.dialogueKey()===workKey
  function check(){
    require('./crew-state.cjs').verify(storage)
    if(!valid() || host.matches(ship,home,hostDir,repo,worktrees)!==true)
      throw Error('Conversation unavailable')
  }
  if(!title || typeof voyage!=='string' || !/^[a-z0-9][a-z0-9-]{0,63}$/.test(voyage) ||
     !Number.isSafeInteger(conversation) || conversation<1 ||
     typeof workKey!=='string' || !/^[a-f0-9]{64}$/.test(workKey))
    throw Error('Conversation unavailable')
  check()
  const person=await recipient(host,name)
  check()
  const transport=await connect(host,voyage,name,person)
  check()
  return Object.freeze({...person,ship,voyage,name,title,conversation,roleHistory:true,
    workKey,storage,current:valid,transport})
}
module.exports={connect,recipient,prepare}
