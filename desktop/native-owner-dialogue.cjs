'use strict'
// Main only. A role already held outside the desktop. No CLI or unguarded
// fallback, and no credential, Engine path or operation selected by IPC.
async function connect(host,voyage,role,{binding,epoch}){
  const route=await host.ownerDialogue(voyage,role,binding,epoch)
  return async ({op,v,input,idempotency_key})=>{
    const payload=JSON.stringify({op:'',v,input,idempotency_key})
    switch(op){
      case 'crew.roles': return JSON.parse(await route.roster(payload))
      case 'threads.open': return JSON.parse(await route.open(payload))
      case 'threads.list': return JSON.parse(await route.list(payload))
      case 'threads.read': return JSON.parse(await route.read(payload))
      case 'threads.post_to_holder': return JSON.parse(await route.postToHolder(payload))
      default: throw Error('Conversation unavailable')
    }
  }
}
module.exports={connect}
