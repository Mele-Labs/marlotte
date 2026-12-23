'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const { fakeThreadEngine } = require('./fakes/thread-engine.cjs')
const { crewRequest } = require('../crew-request.cjs')
async function setup() {
  const engine = fakeThreadEngine()
  const scope = {ship:'marlotte',voyage:'crew-messaging'}
  const id = engine.role('first-mate'), peer = engine.role('engineer')
  const mate = engine.bind(id), engineer = engine.bind(peer)
  const thread = engine.open(scope,[id,peer])
  const request = (await engine.as(mate.binding).post(thread,'Check this',{kind:'request'})).result.message
  const pins = {...scope,role:{id,name:'first-mate'},peer,...mate,engineer,thread,request,transport:engine.transportFor(mate.binding)}
  return {engine,pins,other:engine.as(engineer.binding)}
}
test('one linked reply across pages, no peer chatter, credentials or read action',async()=>{
  const {engine,pins,other} = await setup()
  assert.equal((await crewRequest(pins)).receipt,'sent')
  for (let i=0;i<100;i++) await other.post(pins.thread,'private '+i)
  await other.post(pins.thread,'Received',{reply_to:pins.request})
  const review = await crewRequest(pins)
  assert.deepEqual(review.replies,[{text:'Received',original:true}])
  assert.doesNotMatch(JSON.stringify(review),/private|bd_|cr_|th_|ms_/)
  assert.ok(!engine.calls.some(c=>c.op==='threads.mark_read'))
})
test('a different Voyage, wrong role or missing request yields no conversation',async()=>{
  const {pins} = await setup()
  for(const over of [{voyage:'another'},{role:{...pins.role,name:'engineer'}},{request:'missing'}])
    await assert.rejects(crewRequest({...pins,...over}))
})

test('a replacement is credited separately and cannot inherit attribution',async()=>{
  const {engine,pins} = await setup()
  const next = engine.bind(pins.peer)
  await engine.as(next.binding).post(pins.thread,'Taking over',{reply_to:pins.request})
  assert.deepEqual((await crewRequest(pins)).replies,[{text:'Taking over',original:false}])
  await assert.rejects(crewRequest({...pins,engineer:{...next,epoch:pins.engineer.epoch}}))
})

test('only selected exchanges, ordered by request even when a reply is late', async () => {
  const {engine,pins,other} = await setup()
  const ask = async text => (await engine.as(pins.binding).post(pins.thread,text,{kind:'request'})).result.message
  const hidden = await ask('private')
  await other.post(pins.thread,'private reply',{reply_to:hidden})
  const middle = await ask('Review edits')
  const latest = await ask('Verify')
  await other.post(pins.thread,'Result',{reply_to:latest})
  await other.post(pins.thread,'Late',{reply_to:pins.request})
  const params = {...pins,request:latest,earlier:[pins.request,middle],titles:new Map([[middle,'Second'],[latest,'Current']])}
  const r = await crewRequest(params)
  assert.equal(r.question,'Verify')
  assert.equal(r.title,'Current')
  assert.equal(r.history[0].title,'Second')
  await assert.rejects(crewRequest({...params,titles:new Map([[hidden,'Elsewhere']])}))
  assert.deepEqual(r.replies,[{text:'Result',original:true}])
  assert.deepEqual(r.history.map(x=>[x.question,x.replies.map(y=>y.text)]),[['Review edits',[]],['Check this',['Late']]])
  assert.doesNotMatch(JSON.stringify(r),/private|bd_|cr_|th_|ms_/)
  for (const earlier of [[latest],[middle,middle],['missing'],null])
    await assert.rejects(crewRequest({...params,earlier,titles:new Map()}))
  await assert.rejects(crewRequest({...pins,earlier:[latest]}))
})

test('reading freezes the selected seat and title before awaiting transport', async () => {
  const {pins,other} = await setup()
  await other.post(pins.thread,'Here',{reply_to:pins.request})
  const titles=new Map([[pins.request,'Original']])
  const reading=crewRequest({...pins,titles})
  titles.set(pins.request,'Changed')
  pins.engineer.binding='changed'
  pins.role.name='changed'
  const result=await reading
  assert.equal(result.title,'Original')
  assert.deepEqual(result.replies,[{text:'Here',original:true}])
})

test('a later correction cannot leave an obsolete selected excerpt visible', async () => {
  const {pins,other} = await setup()
  const first = (await other.post(pins.thread,'Passed',{reply_to:pins.request})).result.message
  for(let i=0;i<100;i++) await other.post(pins.thread,'Unrelated')
  const last = (await other.post(pins.thread,'Failed')).result.message
  const transport = async call=>{
    const reply=await pins.transport(call)
    const row=reply.result?.messages?.find(m=>m.message===last)
    if(row) row.corrects=first
    return reply
  }
  await assert.rejects(crewRequest({...pins,transport}),/Cannot verify crew conversation/)
})

test('dismissal during a read cannot fetch another page or yield an excerpt', async()=>{
  const {pins,other} = await setup()
  for (let i=0;i<100;i++) await other.post(pins.thread,'Unrelated')
  const stop = new AbortController()
  let reads=0
  const transport=async request=>{
    const result=await pins.transport(request)
    if(request.op==='threads.read'){
      reads++
      stop.abort()
    }
    return result
  }
  await assert.rejects(crewRequest({...pins,transport,signal:stop.signal}),{name:'AbortError'})
  assert.equal(reads,1)
})

test('a refresh must keep the exact request, even if the words match',async()=>{
  const {engine,pins} = await setup()
  const {forDisplay}=require('../crew-request.cjs')
  const original=await crewRequest(pins)
  const {message:request}=(await engine.as(pins.binding).post(pins.thread,'Check this',{kind:'request'})).result
  const next=await crewRequest({...pins,request})
  assert.deepEqual(next,original)
  assert.throws(()=>forDisplay(next,pins.ship,pins.voyage,original))
  assert.deepEqual(forDisplay(await crewRequest(pins),pins.ship,pins.voyage,original),original)
})

test('only the displayed acknowledgement of this exact request hides its routing ID', async()=>{
  const {pins,other}=await setup()
  const {forDisplay}=require('../crew-request.cjs')
  const send=text=>other.post(pins.thread,text,{reply_to:pins.request})
  await send('Received '+pins.request+'. Checking.')
  await send('Handback for '+pins.request+' (review)')
  await send('Received '+pins.request+'X')
  const result=await crewRequest(pins)
  const copy=forDisplay(result,pins.ship,pins.voyage)
  assert.deepEqual(copy.replies.map(r=>r.text),['Received this request. Checking.','Handback for this request (review)','Received '+pins.request+'X'])
  assert.equal(result.replies[0].text,'Received '+pins.request+'. Checking.')
})
