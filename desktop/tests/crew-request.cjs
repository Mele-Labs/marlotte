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
