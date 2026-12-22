'use strict'
// Offline pilot only. Workers have one inherited duplex channel each.
// No operation accepts a route, credential, key, path, caller or reply target.
const {TextDecoder}=require('node:util')
const need=ok=>{if(!ok)throw Error('Refused')}
const names=['first-mate','engineer']
function serve(pipe,role,dispatch,generation){
  const limit=24576
  let part=Buffer.alloc(0),busy=false,count=0,last
  function close(){pipe.destroy()}
  pipe.on('error',close)
  pipe.on('data',chunk=>{
    if(busy||part.length+chunk.length>limit)return close()
    part=Buffer.concat([part,chunk])
    const end=part.indexOf(10)
    if(end<0)return
    if(last!==generation()){last=generation();count=0}
    if(end!==part.length-1||++count>12)return close()
    busy=true
    let input
    try {input=JSON.parse(new TextDecoder('utf8',{fatal:true}).decode(part.subarray(0,end)))}
    catch {return close()}
    part=Buffer.alloc(0)
    Promise.resolve().then(()=>dispatch(role,input)).catch(()=>({ok:false})).then(out=>{
      if(!pipe.destroyed)pipe.write(JSON.stringify(out)+'\n')
      busy=false
    }).catch(close)
  })
}

async function reviewBroker({access,ship,voyage,thread,live,client,record,settled}){
  const endpoints=await Promise.all(names.map((name,i)=>access(name).conversation(voyage,names[1-i],thread)))
  const ids=endpoints.map(x=>JSON.parse(x.identity()))
  let closed=false,signalled=false,enabled=false,deadline
  const close=()=>{closed=true;clearTimeout(deadline)}
  live.done.then(reason=>{if(reason==='signalled'&&!closed){signalled=true;deadline=setTimeout(close,5000);deadline.unref()}else close()},close)
  const valid=()=>!closed&&(signalled||live.current())&&endpoints.every((ep,i)=>{
    const now=JSON.parse(ep.identity()),id=ids[i]
    return now.ship===ship&&now.voyage===voyage&&now.thread===thread&&now.role.name===names[i]&&
      now.role.id===id.role.id&&now.peer===ids[1-i].role.id&&now.binding===id.binding&&now.epoch===id.epoch
  })
  need(valid()&&ids[0].binding!==ids[1].binding)
  const clients=endpoints.map((ep,i)=>client({...ids[i],transport:async ({op,input,idempotency_key:key})=>{
    need(valid())
    if(op==='threads.list')return JSON.parse(await ep.listing())
    need(input.thread===thread)
    if(op==='threads.read'&&input.key)return JSON.parse(await ep.lookup(input.key))
    if(op==='threads.read')return JSON.parse(await ep.readPage('0',3))
    need(op==='threads.post'&&!signalled)
    return JSON.parse(await ep.post(input.body,input.kind,input.reply_to??null,key))
  }}))
  await Promise.all(clients.map(c=>c.attach()))
  need(valid())
  let phase=0,request,reply,expectedBody
  const stages=[[0,'request'],[1,'fetch'],[1,'reply'],[0,'fetch']]
  async function dispatch(role,input){
    need(enabled&&valid()&&phase<4&&Array.isArray(input)&&input[0]===thread)
    input=input.slice(1)
    const [i,op]=stages[phase]
    need(names[i]===role&&op===input[0]&&input.length===(op==='fetch'?1:2))
    const c=clients[i],body=input[1]
    if(op!=='fetch')need(typeof body==='string'&&body.trim()&&Buffer.byteLength(body)<=4096&&!signalled)
    const step=phase
    phase=4 // lock out reentry and automatic retry on any ambiguous result
    if(op==='fetch'){
      const page=await c.read({limit:3})
      need(valid()&&!page.nextAfter&&page.messages.length===(i?1:2))
      const m=page.messages.at(-1),peer=ids[1-i]
      need(m.body===expectedBody&&!m.refs.length&&m.from==='peer'&&m.fromBinding===peer.binding&&m.fromEpoch===peer.epoch&&
        m.deliveredBinding===ids[i].binding&&m.message===(i?request:reply)&&!m.corrects&&
        m.kind===(i?'request':'message')&&m.replyTo===(i?null:request))
      expectedBody=undefined
      phase=step+1
      if(!i)close()
      return {ok:true,body:m.body}
    }
    const kind=i?'message':'request',key='review-'+thread+'-'+op
    let sent
    try {
      sent=await c.post({key,body,kind,...(i?{replyTo:request}:{})})
    } catch (error) {
      // Read by the original caller key only. Never retry the write.
      need(valid()&&error.outcome==='unknown')
      const result=await c.recover({key})
      const m=result.message
      need(valid()&&result.found&&m.fromBinding===ids[i].binding&&m.fromEpoch===ids[i].epoch&&
        m.body===body&&m.kind===kind&&m.replyTo===(i?request:null)&&!m.corrects&&!m.refs.length)
      sent=m
    }
    need(valid()&&sent.seq===i+1)
    const intent={thread,key,body,kind,replyTo:i?request:null}
    const row=require('./review-recovery.cjs').receipt(thread,{message:sent.message,seq:sent.seq,body,refs:[]})
    await record({...row})
    need(valid())
    await endpoints[i].acknowledgePost(JSON.stringify(intent))
    need(valid())
    settled?.({...row,settled:true})
    expectedBody=body
    if(i)reply=sent.message
    else request=sent.message
    phase=step+1
    return {ok:true}
  }
  let queue=Promise.resolve()
  return {close,enable(){need(!enabled&&valid());enabled=true},dispatch(role,input){
    if(!enabled||closed)return Promise.reject(Error('Unavailable'))
    const result=queue.then(()=>dispatch(role,input))
    queue=result.catch(()=>{})
    return result
  }}
}
// Keep the role and review generation outside the worker protocol.
function offlineReviews({ship,hostDir,access,mode='pipe'}) {
  need(mode==='turns'||mode==='pipe')
  let turns, activeThread
  const {join}=require('node:path')
  const {writeJson}=require('./private-files.cjs')
  const {createThreadClient}=require('./thread-delivery.cjs')
  const pipes=new Map()
  const sending = new Set()
  let current, stopped=false, generation=0
  function retire(){
    generation++
    current?.close()
    current=undefined
    turns=activeThread=undefined
  }
  function invalidate(role){
    retire()
    const pipe=pipes.get(role)
    pipes.delete(role)
    pipe?.destroy()
  }
  function bind(role,pipe){
    need(mode==='pipe'&&!stopped&&names.includes(role)&&pipe?.readable&&pipe.writable)
    invalidate(role)
    pipes.set(role,pipe)
    pipe.once('close',()=>{if(pipes.get(role)===pipe)invalidate(role)})
    serve(pipe,role,(name,input)=>{
      need(pipes.get(name)===pipe&&current)
      const operation=current.dispatch(name,input)
      sending.add(operation)
      return operation.finally(()=>sending.delete(operation))
    },()=>generation)
  }
  async function prepare({voyage,thread,live}){
    retire()
    const start=generation
    need(!stopped&&(mode==='turns'||names.every(name=>pipes.has(name))))
    const broker=await reviewBroker({ship,access,voyage,thread,live,client:createThreadClient,
      record: save, settled: save})
    function save(row){writeJson(join(hostDir,row.key+'.json'),row)}
    if(start!==generation||!live.current()){broker.close();throw Error('Review retired')}
    current=broker
    if(mode==='turns'){
      activeThread=thread
      turns=require('./review-turns.cjs').reviewTurns({thread,live,dispatch(role,input){
        need(current===broker&&start===generation)
        const operation=broker.dispatch(role,input)
        sending.add(operation)
        return operation.finally(()=>sending.delete(operation))
      }})
    }
    return {enable(){need(current===broker);broker.enable()}}
  }
  async function recover(saved,message,request,valid){
    const start=generation
    return require('./review-recovery.cjs').reconcile({saved,message,request,hostDir,access,
      valid:()=>!stopped&&start===generation&&!sending.size&&valid()})
  }
  function turn(thread){
    need(mode==='turns'&&turns&&activeThread===thread&&!stopped)
    return turns
  }
  return {mode,turn,bind,prepare,invalidate,retire,recover,stop(){stopped=true;names.forEach(invalidate)}}
}
module.exports={offlineReviews,reviewBroker}
