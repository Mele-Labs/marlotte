'use strict'
const test=require('node:test'), assert=require('node:assert/strict')
const {threadSummary}=require('../thread-summary.cjs')
const saved={ship:'s',voyage:'v',thread:'t',sender:{id:'mate',binding:'sender-secret',epoch:1},recipient:{id:'eng',binding:'recipient-secret',epoch:1}}
const question={seq:1,message:'q',from:'me',fromBinding:saved.sender.binding,fromEpoch:1,body:'Question?',kind:'request',replies:['a']}
const answer={seq:2,message:'a',replyTo:'q',from:'peer',fromBinding:saved.recipient.binding,fromEpoch:1,body:'Answer',kind:'message'}
const snapshot={ship:'s',voyage:'v',thread:'t',role:{id:'mate',name:'first-mate'},peer:'eng',messages:[question,answer]}
test('only the linked text and session comparison leave main',()=>{
  assert.deepEqual(threadSummary(saved,snapshot,true),{voyage:'v',question:'Question?',connected:true,replies:[{text:'Answer',original:true}]})
  assert.equal(threadSummary(saved,{...snapshot,messages:[question,{...answer,fromEpoch:2}]},false).replies[0].original,false)
})
test('discard a stale scope, holder, incomplete answer or correction',()=>{
  for(const over of [{ship:'other'},{voyage:'other'},{thread:'other'},{peer:'other'},{role:{id:'other'}},
    {messages:[question]},{messages:[{...question,fromEpoch:2},answer]},{messages:[question,answer,{corrects:'a'}]}])
    assert.equal(threadSummary(saved,{...snapshot,...over},true),null)
})
