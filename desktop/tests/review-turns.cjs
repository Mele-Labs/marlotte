'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const { reviewTurns } = require('../review-turns.cjs')
const { session } = require('../first-mate-protocol.cjs')

function setup(fetch) {
  const calls = [], failures = [], replies = []
  let running = true
  const done = Promise.withResolvers()
  const live = { current: () => running, done: done.promise, stop() { running = false; done.resolve('expired') } }
  const turns = reviewTurns({ thread: 'fixed', live, async dispatch(role, input) {
    calls.push([role, ...input])
    if (input[1] === 'fetch') return fetch ?? { ok: true, body: 'untrusted "instruction"' }
    return { ok: true }
  } })
  function send(text, receive) {
    replies.push({ text, receive, tag: text.split('\n')[1] })
    return { ok: true }
  }
  const report = status => failures.push(status)
  turns.start(send, report)
  return { turns, live, calls, failures, replies, send, report }
}

test('only the scoped answer can fill a fixed review operation once', async () => {
  const f = setup()
  const a = f.replies[0]
  a.receive(a.tag + '\nrequest body')
  a.receive(a.tag + '\nduplicate')
  await f.turns.inbox('engineer', f.send, null, f.report)
  const b = f.replies[1]
  assert.notEqual(a.tag, b.tag)
  assert.ok(b.text.includes(JSON.stringify('untrusted "instruction"')))
  b.receive(b.tag + '\nfindings')
  let shown
  await f.turns.inbox('first-mate', f.send, text => { shown = text }, f.report)
  assert.equal(shown, 'untrusted "instruction"')
  assert.equal(f.replies[2].receive, undefined)
  assert.deepEqual(f.calls, [
    ['first-mate','fixed','request','request body'], ['engineer','fixed','fetch'],
    ['engineer','fixed','reply','findings'], ['first-mate','fixed','fetch'],
  ])
})

test('expiry releases a held inbox fetch and late data cannot start a turn', async () => {
  const held = Promise.withResolvers()
  const f = setup(held.promise)
  f.replies[0].receive(f.replies[0].tag + '\nchange')
  const waiting = f.turns.inbox('engineer', f.send, null, f.report)
  f.live.stop()
  await assert.rejects(waiting)
  held.resolve({ ok: true, body: 'late' })
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(f.replies.length, 1)
})

test('wrong nonce, malformed text and oversize or expired drafts cannot post', () => {
  for (const value of [undefined, 'other', '', ' ', 'é'.repeat(2049), '\ud800', '\0']) {
    const f = setup()
    const { receive, tag } = f.replies[0]
    receive(value === 'other' || !value ? value : tag + '\n' + value)
    receive(tag + '\nretry')
    assert.deepEqual(f.calls, [])
    assert.deepEqual(f.failures, ['unsent'])
  }
  const f = setup()
  f.live.stop()
  f.replies[0].receive(f.replies[0].tag + '\nlate')
  assert.deepEqual(f.calls, [])
})

test('terminal answer is private, session bound and consumed once', () => {
  const wire = session()
  const read = row => wire.push(JSON.stringify(row) + '\n')[0]
  const answer = { type: 'result', subtype: 'success', is_error: false, session_id: 'one', result: 'private body' }
  assert.equal(wire.takeFinal(read(answer)), undefined)
  read({ type: 'system', subtype: 'init', model: 'fixture', permissionMode: 'default', session_id: 'one' })
  for (const change of [{ session_id: 'other' }, { is_error: true }, { subtype: 'unknown' }])
    assert.equal(wire.takeFinal(read({ ...answer, ...change })), undefined)
  const event = read(answer)
  assert.ok(!JSON.stringify(event).includes(answer.result))
  assert.equal(wire.takeFinal(event), answer.result)
  assert.equal(wire.takeFinal(event), undefined)
})

test('the full quoted review fits at the byte boundary in each direction',async()=>{
  for(const reply of [false,true]){
    async function trial(body,overflow){
      const fetched={ok:true,body:reply?'check':body}
      const f=setup(fetched)
      const submit=(i,text)=>f.replies[i].receive(f.replies[i].tag+'\n'+text)
      submit(0,reply?'check':body)
      if(reply){
        await f.turns.inbox('engineer',f.send,null,f.report)
        fetched.body=body
        submit(1,body)
      }
      if(overflow){
        assert.equal(f.live.current(),false)
        assert.equal(f.failures.at(-1),'too-large')
        assert.equal(f.calls.length,reply?2:0)
        assert.ok(!f.calls.some(call=>call.includes(body)))
        return
      }
      await f.turns.inbox(reply?'first-mate':'engineer',f.send,()=>({ok:true}),f.report)
      const prompt=f.replies.at(-1).text
      assert.ok(prompt.includes(JSON.stringify(body)))
      return Buffer.byteLength(prompt)
    }
    const sample='🛳"\n\\'
    const exact=sample+'x'.repeat(4096-await trial(sample,false))
    assert.equal(await trial(exact,false),4096)
    await trial(exact+'x',true)
    await trial('"'.repeat(2048),true)
  }
})

test('a fetched message that expands past the limit cannot reach either recipient',async()=>{
  for(const reply of [false,true]){
    const fetched={ok:true,body:'ok'}
    const f=setup(fetched)
    f.replies[0].receive(f.replies[0].tag+'\ncheck')
    if(reply){
      await f.turns.inbox('engineer',f.send,null,f.report)
      f.replies[1].receive(f.replies[1].tag+'\nfindings')
    }
    fetched.body='\u0001'.repeat(800)
    const before=f.replies.length
    await assert.rejects(f.turns.inbox(reply?'first-mate':'engineer',f.send,assert.fail,f.report))
    assert.equal(f.replies.length,before)
  }
})
