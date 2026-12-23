'use strict'
// One bound role checking its thread and replying, over the fake threads.*
// Engine. The transport is injected: no credential, process or socket.
const test = require('node:test')
const assert = require('node:assert/strict')
const { createThreadClient } = require('../thread-delivery.cjs')
const { fakeThreadEngine } = require('./fakes/thread-engine.cjs')

const SCOPE = { ship: 'marlotte', voyage: 'crew-messaging' }

async function world() {
  const engine = fakeThreadEngine()
  const role = engine.role('engineer'), peer = engine.role('first-mate')
  const held = engine.bind(role), other = engine.bind(peer)
  const thread = engine.open(SCOPE, [role, peer])
  const pins = { ...SCOPE, role: { id: role, name: 'engineer' }, ...held, peer, thread }
  const client = (over = {}) => createThreadClient({ ...pins, transport: engine.transportFor(held.binding), ...over })
  const attached = async over => { const c = client(over); await c.attach(); return c }
  return { engine, role, peer, held, thread, pins, client, attached, them: engine.as(other.binding) }
}
const ask = async (w, body = 'Please check this.') => (await w.them.post(w.thread, body, { kind: 'request' })).result.message
const only = async (c, message) => (await c.read()).messages.find(m => m.message === message)
const posts = w => w.engine.calls.filter(c => c.op === 'threads.post' && c.binding === w.held.binding)
const code = expected => error => error.name === 'ThreadDeliveryError' && error.code === expected

test('a request this role has fetched is seen, and is replied only once this role answers it', async () => {
  const w = await world()
  const request = await ask(w), second = await ask(w, 'And this.')
  const c = await w.attached()
  let m = await only(c, request)
  assert.deepEqual([m.delivered, m.read, m.status, m.replies], [true, false, 'delivered', []])

  const reply = await c.post({ key: 'reply-1', body: 'Checked.', replyTo: request })
  m = (await c.read({ limit: 1 })).messages[0] // the request's page alone, without the reply
  assert.deepEqual(m.replies, [reply.message])
  m = await only(c, request)
  assert.deepEqual([m.delivered, m.read, m.status, m.replies], [true, false, 'delivered', [reply.message]])
  assert.deepEqual((await only(c, second)).replies, [])
})

test('a restarted session sees what an earlier one answered, so it does not answer twice', async () => {
  const w = await world()
  const request = await ask(w)
  const before = await w.attached()
  await before.read()
  const reply = await before.post({ key: 'reply-1', body: 'Checked.', replyTo: request })
  assert.deepEqual((await only(await w.attached(), request)).replies, [reply.message])
})

test('replies are linked across pages in either order, both ways', async () => {
  const w = await world()
  const request = await ask(w)
  const c = await w.attached()
  await c.read()
  const answer = await c.post({ key: 'reply-1', body: 'Is it this one?', replyTo: request })
  const back = (await w.them.post(w.thread, 'Yes.', { reply_to: answer.message })).result.message

  const forward = await w.attached()
  const first = await forward.read({ limit: 1 })
  assert.deepEqual([first.messages[0].replies, first.nextAfter], [[], 1], 'none yet, and the page says there is more')
  await forward.read({ after: 1, limit: 1 })
  await forward.read({ after: 2, limit: 1 })
  const again = await forward.read({ limit: 1 })
  assert.deepEqual(again.messages[0].replies, [answer.message])
  const mine = (await forward.read({ after: 1, limit: 1 })).messages[0]
  assert.deepEqual([mine.status, mine.replies], ['replied', [back]])

  const backward = await w.attached()
  await backward.read({ after: 2 })
  const late = (await backward.read({ after: 1, limit: 1 })).messages[0]
  assert.deepEqual([late.status, late.replies], ['replied', [back]])
})

test('recovery by key reports a reply already read, and leaves read to the Engine', async () => {
  const w = await world()
  const c = await w.attached()
  const sent = await c.post({ key: 'ask-1', body: 'Ready?' })
  assert.equal((await c.recover({ key: 'ask-1' })).message.status, 'pending')
  const back = (await w.them.post(w.thread, 'Ready.', { reply_to: sent.message })).result.message
  await c.read()
  const { message } = await c.recover({ key: 'ask-1' })
  assert.deepEqual([message.status, message.replies, message.delivered, message.read], ['replied', [back], false, false])
})

test('a party naming its own message has not answered it', async () => {
  const w = await world()
  const request = await ask(w)
  await w.them.post(w.thread, 'One more thing.', { reply_to: request })
  const c = await w.attached()
  assert.deepEqual((await only(c, request)).replies, [])
  const sent = await c.post({ key: 'note-1', body: 'Working.' })
  await c.post({ key: 'note-2', body: 'Still working.', replyTo: sent.message })
  const m = await only(c, sent.message)
  assert.deepEqual([m.status, m.replies], ['pending', []])
})

test('a lost reply counts as no reply until recovered; the same key and text post it once', async () => {
  const w = await world()
  const request = await ask(w)
  const c = await w.attached()
  await c.read()
  w.engine.loseReplies()
  const reply = { key: 'reply-1', body: 'Checked.', replyTo: request }
  await assert.rejects(c.post(reply), e => code('unknown_outcome')(e) && e.key === 'reply-1' && e.outcome === 'unknown')
  assert.equal(posts(w).length, 1, 'nothing is resent on its own')

  const found = await c.recover({ key: 'reply-1' })
  assert.equal(found.message.replyTo, request)
  const again = await c.post(reply)
  assert.equal(again.message, found.message.message)
  assert.deepEqual((await only(c, request)).replies, [again.message])
  await assert.rejects(c.post({ ...reply, body: 'Something else.' }), e => code('refused')(e) && e.reason === 'idempotency_key_reused')
  assert.deepEqual((await c.read()).messages.map(m => m.body), ['Please check this.', 'Checked.'])
})

test('checking a thread sends no post and no mark-read', async () => {
  const w = await world()
  const request = await ask(w)
  const c = await w.attached()
  await c.read()
  await c.recover({ key: 'never-sent' })
  assert.deepEqual(w.engine.calls.filter(x => x.binding === w.held.binding).map(x => x.op), ['threads.list', 'threads.read', 'threads.read'])
  await c.post({ key: 'reply-1', body: 'Checked.', replyTo: request })
  assert.equal(w.engine.calls.some(x => x.op === 'threads.mark_read'), false)
  assert.equal(w.engine.state(w.thread, request, w.role).read_at, undefined)
})

test('without a pinned role and binding there is no client and no call, never the owner', async () => {
  const w = await world()
  const transport = w.engine.transportFor(w.engine.OWNER)
  for (const over of [{ binding: undefined }, { binding: '' }, { binding: 'owner' }, { epoch: undefined }, { role: undefined },
    { role: { id: 'owner', name: 'owner' } }, { ship: undefined }, { thread: undefined }])
    assert.throws(() => w.client({ transport, ...over }), code('bad_identity'))
  assert.equal(w.engine.calls.length, 0)
})

test('a transport that falls back to the owner, another Ship, role or holder is refused before any post', async () => {
  const w = await world()
  const real = w.engine.transportFor(w.held.binding)
  const as = change => async call => { const r = await real(call); Object.assign(r.receipt.caller, change); return r }
  const cases = [
    [w.engine.transportFor(w.engine.OWNER), 'bad_receipt'],
    [as({ id: 'engineer@another' }), 'bad_receipt'],
    [as({ id: 'first-mate@marlotte' }), 'bad_receipt'],
    [as({ epoch: w.held.epoch + 1 }), 'stale_holder'],
  ]
  for (const [transport, expected] of cases) {
    const c = w.client({ transport })
    await assert.rejects(c.attach(), code(expected))
    await assert.rejects(c.post({ key: 'reply-1', body: 'Checked.' }), code('not_attached'))
  }
  assert.equal(w.engine.calls.some(x => x.op === 'threads.post'), false)
})

test('a page for another thread is refused and links nothing', async () => {
  const w = await world()
  const request = await ask(w)
  const real = w.engine.transportFor(w.held.binding)
  let wrong = false
  const c = await w.attached({ transport: async call => {
    const r = await real(call)
    if (wrong && call.op === 'threads.read') r.result.thread = 'th_' + '9'.repeat(26)
    return r
  } })
  await c.read()
  await w.engine.as(w.held.binding).post(w.thread, 'Checked.', { reply_to: request })
  wrong = true
  await assert.rejects(c.read(), code('wrong_thread'))
  wrong = false
  assert.deepEqual((await c.read({ limit: 1 })).messages[0].replies, [])
})

test('owner receipts require verified socket and file provenance on success and refusal',()=>{
  const {ownerResult}=require('../thread-delivery.cjs')
  const op='threads.post_to_holder'
  const caller={kind:'person',id:'owner',authenticated:true,via:'socket'}
  const receipt={op,v:1,id:'rc_'+'0'.repeat(26),caller,owner_channel:'file',outcome:'ok'}
  const reply={ok:true,result:{},receipt}
  assert.deepEqual(ownerResult(null,reply,op),{})
  const refused={ok:false,error:{code:'refused',reason:'holder_changed'},receipt:{...receipt,outcome:'refused'}}
  assert.throws(()=>ownerResult(null,refused,op),{code:'stale_holder'})
  for(const input of [reply,refused]){
    for(const change of [{owner_channel:undefined},{owner_channel:'other'},{authorization:'crew'},{rule:{}},
      ...[{device:'phone'},{key_sha256:'crew'},{via:undefined},{via:'cli'},{binding:null},{epoch:1},{authenticated:false},{id:'other'}]
        .map(diff=>({caller:{...caller,...diff}}))]){
      assert.throws(()=>ownerResult(null,{...input,receipt:{...input.receipt,...change}},op),{code:'bad_receipt'})
    }
  }
})
