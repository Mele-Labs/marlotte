'use strict'
const assert = require('node:assert/strict')
const { externalThread } = require('../../external-thread.cjs')
const { compareLink } = require('../../thread-delivery.cjs')

async function run() {
  const [step, executable, home, bindingFile, raw, peer] = process.argv.slice(2)
  const identity = JSON.parse(raw)
  if (step === 'wrong') identity.voyage = 'elsewhere'
  const client = externalThread({ executable, home, bindingFile, identity })
  const key = '-merge-review'
  if (step === 'protected') return assert.rejects(client.attach(), { code: 'transport' })
  if (step === 'stale') return assert.rejects(client.attach(), { code: 'bad_receipt' })
  if (step === 'wrong') return assert.rejects(client.attach(), { code: 'wrong_thread' })
  await client.attach()
  if (step === 'send') {
    await client.post({ key, kind: 'request', body: 'Check the merge order.\nInclude outstanding checks.' })
    return // Discard confirmation. The next process knows only the key.
  }
  const saved = await client.recover({ key })
  assert.equal(saved.found, true)
  const { messages: [request, reply] } = await client.read()
  assert.equal(request.message, saved.message.message)
  assert.equal(request.read, true)
  assert.equal(reply.body, 'API before desktop. Review pending.')
  assert.deepEqual(compareLink({ request, reply, sender: identity, recipient: JSON.parse(peer) }), {
    linked: true, requestPostedBy: 'match', requestDeliveredTo: 'match', replyPostedBy: 'match'
  })
}
run().catch(error => { console.error(error); process.exitCode = 1 })
