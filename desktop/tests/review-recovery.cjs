'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const { join } = require('node:path')
const { tmpdir } = require('node:os')
const { fakeThreadEngine } = require('./fakes/thread-engine.cjs')
const { readJson, writeJson } = require('../private-files.cjs')
const { reconcile } = require('../review-recovery.cjs')

async function fixture(t, reply) {
  const hostDir = fs.mkdtempSync(join(tmpdir(), 'review-'))
  t.after(() => fs.rmSync(hostDir, { recursive: true, force: true }))
  const engine = fakeThreadEngine()
  const scope = { ship: engine.ship, voyage: 'work' }
  const [sender, recipient] = ['first-mate','engineer'].map(name => {
    const id = engine.role(name)
    return { name, id, ...engine.bind(id) }
  })
  const thread = engine.open(scope, [sender.id, recipient.id])
  const saved = { ...scope, thread, sender, recipient }
  const key = 'review-' + thread + (reply ? '-reply' : '-request')
  const first = await engine.as(sender.binding).post(thread, 'change', { kind: 'request', key: reply ? 'first' : key })
  const request = first.result
  if (reply) await engine.as(recipient.binding).read(thread)
  const result = reply ? (await engine.as(recipient.binding).post(thread, 'finding', { key, reply_to: request.message })).result : request
  const intent = { thread, key, kind: reply ? 'message' : 'request', body: reply ? 'finding' : 'change', replyTo: reply ? request.message : null }
  const author = reply ? recipient : sender
  const id = { ...scope, thread, role: { name: author.name, id: author.id }, peer: reply ? sender.id : recipient.id,
    binding: author.binding, epoch: author.epoch }
  const file = join(hostDir, key + '.json')
  const events = []
  const f = { hostDir, saved, request, message: { ...result, ...intent, refs:[] }, valid: () => true, file, id, events, pending: [intent] }
  const call = async (op, input) => JSON.stringify(await engine.transportFor(author.binding)({ op, input, v: 1 }))
  f.access = name => {
    assert.equal(name, author.name)
    return { conversation: () => ({
      identity: () => JSON.stringify(id),
      listing: () => call('threads.list', { scope }),
      pendingPosts: () => JSON.stringify(f.pending),
      lookup(k) { events.push('lookup'); assert.equal(k, key); return call('threads.read', { thread, key }) },
      acknowledgePost(json) {
        assert.deepEqual(JSON.parse(json), intent)
        assert.equal(readJson(file).message, result.message)
        events.push('ack')
        f.pending = []
        f.after?.()
      },
    }) }
  }
  return f
}
for (const reply of [false, true]) test('recover once after interruption before recording ' + (reply ? 'reply' : 'request'), async t => {
  const f = await fixture(t, reply)
  await reconcile(f)
  assert.equal(readJson(f.file).settled, true)
  await reconcile(f)
  assert.deepEqual(f.events, ['lookup','ack'])
})
test('interruption after ack requires verified lookup but no second ack', async t => {
  const f = await fixture(t, true)
  f.after = () => { throw Error('lost ack') }
  await assert.rejects(reconcile(f))
  await reconcile(f)
  assert.deepEqual(f.events, ['lookup','ack','lookup'])
})
for (const fault of ['epoch','empty','intent','prior','key']) test('retain unresolved review on ' + fault + ' mismatch', async t => {
  const f = await fixture(t, false)
  if (fault === 'epoch') f.id.epoch++
  if (fault === 'empty') f.pending = []
  if (fault === 'intent') f.pending[0].body = 'changed'
  if (fault === 'prior') writeJson(f.file, { message: 'unrelated' })
  if (fault === 'key') f.pending[0].key += '-other'
  await assert.rejects(reconcile(f))
  assert.deepEqual(f.events, [])
})

test('settled receipts bind the exact text and refuse added references without new calls',async t=>{
  for(const reply of [false,true]){
    const f=await fixture(t,reply)
    await reconcile(f)
    const old=readJson(f.file)
    assert.ok(!Object.hasOwn(old,'body'))
    for(const change of [{body:f.message.body+' '},{refs:[{kind:'file'}]}])
      await assert.rejects(reconcile({...f,message:{...f.message,...change}}))
    assert.deepEqual(f.events,['lookup','ack'])
    delete old.bodyHash
    writeJson(f.file,old)
    await reconcile(f)
    assert.deepEqual(f.events,['lookup','ack','lookup'])
    assert.match(readJson(f.file).bodyHash,/^[0-9a-f]{64}$/)
  }
})
