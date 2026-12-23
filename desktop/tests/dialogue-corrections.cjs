'use strict'
const {test} = require('node:test')
const assert = require('node:assert/strict')
const {dialogueRows} = require('../voyage-dialogue.cjs')
const project = messages => dialogueRows(messages,{binding:'current',epoch:2,roleHistory:true,topic:{conversation:2,workKey:'work'}})
const original = {message:'old',seq:1,from:'peer',fromEpoch:1,fromBinding:'earlier',body:'Score is stable.'}
const correction = {message:'new',seq:102,from:'peer',fromEpoch:2,fromBinding:'current',body:'Offline retries count twice.',corrects:'old'}
test('reopening a long history preserves the exact original, session and correction chain',()=>{
  const history=[original,...Array.from({length:100},(_,i)=>({message:String(i),seq:i+2,from:'me',body:'Check '+i})),correction,
    {...correction,seq:103,message:'final',corrects:'new',body:'Only on reconnect.'}]
  const rows=project(history)
  assert.deepEqual(project(structuredClone(history)),rows)
  assert.equal(rows[0].text,original.body)
  assert.equal(rows[0].previousSession,true)
  assert.equal(rows[0].corrected,true)
  assert.equal(rows[101].correctionOf,1)
  assert.equal(rows[101].corrected,true)
  assert.equal(rows[101].previousSession,undefined)
  assert.equal(rows[102].correctionOf,102)
  assert.ok(rows.every(r=>!r.delivery && !r.message && !r.fromBinding))
})
test('reject missing, reversed, duplicate or cross-author correction references',()=>{
  for(const history of [[correction],[correction,original],[original,original],[original,{...correction,seq:1}],
    [original,{...correction,from:'me'}]]) assert.throws(()=>project(history))
})
test('a correction to an owner request does not inherit a reply',()=>{
  const rows=project([{from:'me',kind:'request',message:'q',seq:1,body:'Ship today?'},
    {...original,seq:2,replyTo:'q'},{from:'me',kind:'request',message:'r',seq:3,body:'Ship tomorrow?',corrects:'q'}])
  assert.equal(rows[0].delivery,'previousReply')
  assert.equal(rows[2].delivery,'sent')
  assert.equal(rows[2].correctionOf,1)
})

test('role history distinguishes the first fetch from a role-wide read after replacement',()=>{
  const question={message:'q',seq:1,kind:'request',from:'me',body:'Review the checks.'}
  const fetched={...question,delivered:true,deliveredBinding:'earlier'}
  const read={...fetched,read:true}
  const status=m=>project([m])[0].delivery
  assert.equal(status(question),'sent')
  assert.equal(status(fetched),'previousDelivery')
  assert.equal(status({...fetched,deliveredBinding:'current'}),'delivered')
  assert.equal(status(read),'roleRead')
  assert.equal(status({...read,deliveredBinding:'current'}),'roleRead')
  assert.equal(project([read,{...original,seq:2,replyTo:'q'}])[0].delivery,'previousReply')
  assert.equal(project([read,{...original,seq:2,replyTo:'q',fromEpoch:2,fromBinding:'current'}])[0].delivery,'replied')
  assert.deepEqual(Object.keys(project([read])[0]).sort(),['at','delivery','kind','text','topic'])
  assert.equal(dialogueRows([read],{binding:'earlier',epoch:1,roleHistory:false})[0].delivery,'read')
})

test('only one later, uncorrected reply from the assigned Engineer can supply a proposal',()=>{
  const {verifiedReply}=require('../voyage-dialogue.cjs')
  const q={message:'q',seq:10,kind:'request',from:'me',body:'Propose changes'}
  const r={message:'r',seq:12,kind:'message',from:'peer',fromBinding:'bound',fromEpoch:3,replyTo:'q',body:'Candidate'}
  const expected={request:'q',body:q.body,binding:'bound',epoch:3}
  const result=verifiedReply([q,r],expected)
  assert.deepEqual(result,{request:'q',reply:'r',body:r.body,binding:'bound',epoch:3})
  assert.ok(Object.isFrozen(result))
  const bad=[
    [],[q],[r],[q,q,r],[q,r,r],[q,r,{...r,message:'ambiguous',seq:13}],
    [q,r,{...r,message:'change',seq:13,corrects:'r',replyTo:null}],
    [q,r,{...q,message:'change',seq:13,corrects:'q'}],
    ...[{kind:'message'},{body:q.body+' '},{message:'different'},{from:'peer'},{corrects:'other'}].map(x=>[{...q,...x},r]),
    ...[{fromBinding:'successor'},{fromEpoch:2},{from:'me'},{replyTo:'other'},{kind:'request'},
      {seq:10},{seq:9},{corrects:'earlier'}].map(x=>[q,{...r,...x}])
  ]
  for(const messages of bad)assert.throws(()=>verifiedReply(messages,expected),/unavailable/)
})
