'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const { PassThrough } = require('node:stream')
const { fakeThreadEngine } = require('./fakes/thread-engine.cjs')
const { createThreadClient } = require('../thread-delivery.cjs')
const { reviewBroker, offlineReviews } = require('../review-broker.cjs')

function fixture({ corrupt, record, after, alterRead } = {}) {
  const engine = fakeThreadEngine()
  const scope = { ship: engine.ship, voyage: 'work' }
  const names = ['first-mate', 'engineer']
  const roles = names.map(name => ({ name, id: engine.role(name) }))
  const held = roles.map(r => engine.bind(r.id))
  const thread = engine.open(scope, roles.map(r => r.id))
  const live = { current: () => true, done: new Promise(() => {}) }
  const events = []
  function access(name) {
    const i = names.indexOf(name)
    const id = { ...scope, thread, role: roles[i], peer: roles[1-i].id, ...held[i] }
    const call = (op, input, key) => engine.transportFor(id.binding)({ op, input, v: 1, idempotency_key: key })
    return { conversation: () => ({
      identity: () => JSON.stringify(id),
      listing: async () => JSON.stringify(await call('threads.list', { scope })),
      async post(body, kind, reply, key) {
        events.push('post')
        await call('threads.post', { thread, body, kind, ...(reply && { reply_to: reply }) }, key)
        after?.()
        throw Error('Reply lost')
      },
      async readPage() {
        const response=await call('threads.read',{thread,after:0,limit:3})
        alterRead?.(response.result.messages.at(-1))
        return JSON.stringify(response)
      },
      async lookup(key) {
        events.push('lookup')
        const reply = await call('threads.read', { thread, key })
        corrupt?.(reply.result.messages[0])
        return JSON.stringify(reply)
      },
      acknowledgePost() { events.push('ack') },
    }) }
  }
  return { ...scope, access, thread, live, events, client: createThreadClient,
    record(row) { events.push('record'); record?.(row) } }
}

test('lost receipt recovers by key before durable recording and acknowledgment', async () => {
  const f = fixture()
  const broker = await reviewBroker(f)
  const send = () => broker.dispatch('first-mate', [f.thread, 'request', 'check'])
  await assert.rejects(send())
  broker.enable()
  assert.deepEqual(await send(), { ok: true })
  await assert.rejects(send())
  assert.deepEqual(f.events, ['post', 'lookup', 'record', 'ack'])
})

for (const fault of ['body', 'record', 'stop']) test('no acknowledgment or resend after ' + fault + ' failure', async () => {
  let broker
  const f = fixture({
    corrupt(m) { if (fault === 'body') m.body = 'different' },
    record() { if (fault === 'record') throw Error('Disk full') },
    after() { if (fault === 'stop') broker.close() },
  })
  broker = await reviewBroker(f)
  broker.enable()
  const send = () => broker.dispatch('first-mate', [f.thread, 'request', 'check'])
  await assert.rejects(send())
  await assert.rejects(send())
  assert.deepEqual(f.events, ['post', 'lookup', 'record'].slice(0, { stop: 1, body: 2, record: 3 }[fault]))
})

test('temporary verification loss retires consent, terminal exit destroys the pipe', async () => {
  const f = fixture()
  const service = offlineReviews(f)
  const pipe = new PassThrough()
  service.bind('first-mate', pipe)
  service.bind('engineer', new PassThrough())
  const previous = await service.prepare(f)
  service.retire()
  assert.throws(() => previous.enable())
  assert.equal(pipe.destroyed, false)
  const next = await service.prepare(f)
  next.enable()
  service.invalidate('first-mate')
  assert.equal(pipe.destroyed, true)
  await assert.rejects(service.prepare(f))
  service.stop()
})

test('both fetches require the exact body confirmed for that message',async()=>{
  for(const at of [0,1,2]){
    const f=fixture({alterRead(m){if(m.seq===at)m.body='different'}})
    const broker=await reviewBroker(f)
    broker.enable()
    const send=(role,...args)=>broker.dispatch(role,[f.thread,...args])
    await send('first-mate','request','request')
    const fetch=send('engineer','fetch')
    if(at===1){await assert.rejects(fetch);continue}
    assert.equal((await fetch).body,'request')
    await send('engineer','reply','reply')
    const read=send('first-mate','fetch')
    if(at===2)await assert.rejects(read)
    else assert.equal((await read).body,'reply')
  }
})

test('queued peer wakes recover both lost replies and reopen only the original review text',async t=>{
  const fs=require('node:fs'),{join}=require('node:path')
  const {crewHistory,nameOf}=require('../crew-history.cjs')
  const {writeJson}=require('../private-files.cjs')
  const hostDir=fs.mkdtempSync(join(require('node:os').tmpdir(),'review-relay-'))
  t.after(()=>fs.rmSync(hostDir,{recursive:true,force:true}))
  let changed=false
  const f=fixture({alterRead(m){if(changed)m.body='substituted'}})
  const {ship,voyage,thread}=f
  const service=offlineReviews({ship,hostDir,access:f.access,mode:'turns'})
  t.after(()=>service.stop())
  const pin=async name=>{
    const {role,binding,epoch}=JSON.parse((await f.access(name).conversation()).identity())
    return {id:role.id,binding,epoch}
  }
  const reminder={version:2,mode:'broker',ship,voyage,thread,sender:await pin('first-mate'),recipient:await pin('engineer')}
  writeJson(join(hostDir,nameOf(voyage)),reminder)
  const channel=await service.prepare(f)
  channel.enable()
  const turns=service.turn(thread)
  const drafts=['Review "crew-host" and "crew-runtime".\nKeep the roles distinct.','Check reassignment before showing the saved review.']
  const reports=[],shown=[]
  let index=0
  function send(prompt,receive){
    assert.ok(Buffer.byteLength(prompt)<=4096)
    if(receive)receive(prompt.split('\n')[1]+'\n'+drafts[index++])
    return {ok:true}
  }
  const report=(state,body)=>reports.push([state,body])
  turns.start(send,report)
  for(const role of ['engineer','first-mate'])
    await turns.inbox(role,send,text=>shown.push(text),report)
  assert.deepEqual(reports,drafts.map(text=>['draft',text]))
  assert.deepEqual(shown,[drafts[1]])
  assert.deepEqual(f.events,['post','lookup','ack','post','lookup','ack'])
  service.retire()
  const history=crewHistory({ship,hostDir,threads:f.access,check(){}})
  const [saved]=history.saved().rows
  const read=()=>history.read(saved,()=>true)
  const restored=await read()
  assert.deepEqual([restored.request.text,restored.reply.text],drafts)
  changed=true
  await assert.rejects(read())
  assert.equal(f.events.length,6)
})
