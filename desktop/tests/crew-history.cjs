'use strict'
// node --test desktop/tests/crew-history.cjs. Reading back, after a restart, the crew
// messages the Engine still holds: only through the saved pointer, only as the holder
// that sent them, and never by posting, marking read or guessing.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const { join } = require('node:path')
const { tmpdir } = require('node:os')
const { fakeThreadEngine } = require('./fakes/thread-engine.cjs')
const { crewHistory, nameOf } = require('../crew-history.cjs')

async function fixture(t, { request = 'Please check the holder.', reply = 'It holds.' } = {}) {
  const hostDir = fs.mkdtempSync(join(tmpdir(), 'history-'))
  t.after(() => fs.rmSync(hostDir, { recursive: true, force: true }))
  const engine = fakeThreadEngine()
  const [a, b] = ['first-mate', 'engineer'].map(name => { const id = engine.role(name); return { id, ...engine.bind(id) } })
  const scope = { ship: engine.ship, voyage: 'work' }
  const thread = engine.open(scope, [a.id, b.id])
  const f = { a, b, engine, hostDir, thread, valid: true, route: {} }
  if (request) f.sent = (await engine.as(a.binding).post(thread, request, { kind: 'request' })).result.message
  if (reply) {
    await engine.as(b.binding).read(thread)
    f.back = (await engine.as(b.binding).post(thread, reply, { reply_to: f.sent })).result.message
  }
  engine.calls.length = 0
  f.row = { version: 2, mode: 'broker', ...scope, thread, sender: a, recipient: b }
  f.save = (row = f.row, name = nameOf(row.voyage), mode = 0o600) => {
    fs.writeFileSync(join(hostDir, name), JSON.stringify(row)); fs.chmodSync(join(hostDir, name), mode)
  }
  f.save()
  for(const [message,seq,body] of [[f.sent,1,request],[f.back,2,reply]])if(message){
    const r=require('../review-recovery.cjs').receipt(thread,{message,seq,body,refs:[]})
    f.save({...r,settled:true},r.key+'.json')
  }
  f.history = crewHistory({ ship: engine.ship, hostDir, check() { f.checks?.() }, threads: name => {
    assert.equal(name, 'first-mate')
    return { conversation: async (voyage, peer, at) => {
      assert.deepEqual([peer, at], ['engineer', f.row.thread])
      const call = async (op, input) => { f.before?.(op); const r = await engine.transportFor(a.binding)({ op, v: 1, input }); f.after?.(op); return JSON.stringify(r) }
      return {
        identity: () => JSON.stringify({ ...scope, thread, role: { name: 'first-mate', id: a.id }, binding: a.binding, epoch: a.epoch, peer: b.id, ...f.route }),
        begin: () => ({open: async () => ({
          identity: () => JSON.stringify({thread,binding:a.binding,epoch:a.epoch}),
          next: () => new Promise(() => {}),
          close() { f.closes=(f.closes??0)+1 },
        })}),
        listing: () => call('threads.list', { scope }),
        readPage: () => call('threads.read', { thread, limit: 3 }),
      }
    } }
  } })
  f.read = () => f.history.read(f.row, () => f.valid)
  return f
}

test('the request and its linked reply come back word for word, by reading alone', async t => {
  const f = await fixture(t)
  const before=fs.readdirSync(f.hostDir)
  const out = await f.read()
  assert.equal(out.request.text, 'Please check the holder.')
  assert.equal(out.reply.text, 'It holds.')
  assert.ok(Date.parse(out.request.at) < Date.parse(out.reply.at))
  assert.deepEqual([...new Set(f.engine.calls.map(c => c.op))].sort(), ['threads.list', 'threads.read'])
  assert.equal(f.engine.state(f.thread, f.back, f.a.id).read_at, undefined)
  assert.deepEqual(fs.readdirSync(f.hostDir),before)
})

test('JSON or code a role wrote is returned as written, never read or reshaped', async t => {
  const request = '{"file":"example.txt",  "after":"updated"}', reply = 'const a = `<b>`\n  return a\n'
  const out = await (await fixture(t, { request, reply })).read()
  assert.deepEqual([out.request.text, out.reply.text], [request, reply])
})

test('a request with no reply says only that; a thread with no request is a failure', async t => {
  assert.deepEqual(Object.keys(await (await fixture(t, { reply: '' })).read()), ['request'])
  await assert.rejects((await fixture(t, { request: '', reply: '' })).read())
})

test('looking for saved pointers reaches neither the Engine nor their text', async t => {
  const f = await fixture(t)
  assert.deepEqual(f.history.saved(), { rows: [f.row], unreadable: 0 })
  assert.deepEqual(f.engine.calls, [])
})

test('an archived reminder is ignored; a damaged, foreign or renamed one is counted, never read', async t => {
  const f = await fixture(t)
  const name = nameOf('work')
  fs.renameSync(join(f.hostDir, name), join(f.hostDir, name + '.unresolved-1'))
  assert.deepEqual(f.history.saved(), { rows: [], unreadable: 0 })
  for (const save of [
    () => f.save({ ...f.row, ship: 'other' }), () => f.save(f.row, nameOf('another')),
    () => f.save(f.row, name, 0o644), () => f.save({ ...f.row, sender: { ...f.row.sender, epoch: 0 } }),
    () => fs.writeFileSync(join(f.hostDir, name), 'not json'),
    () => fs.symlinkSync(join(f.hostDir, name + '.unresolved-1'), join(f.hostDir, name)),
  ]) {
    save()
    assert.deepEqual(f.history.saved(), { rows: [], unreadable: 1 }, String(save))
    for (const x of [name, nameOf('another')]) fs.rmSync(join(f.hostDir, x), { force: true })
  }
  assert.deepEqual(f.engine.calls, [])
})

test('another Ship, Voyage, thread, role, peer or holder is refused before anything is read', async t => {
  const f = await fixture(t)
  for (const wrong of [{ ship: 'other' }, { voyage: 'other' }, { thread: 'th_' + '9'.repeat(26) }, { role: { name: 'engineer', id: f.a.id } },
    { role: { name: 'first-mate', id: f.b.id } }, { peer: f.a.id }, { binding: f.b.binding }, { epoch: 2 }]) {
    f.route = wrong
    await assert.rejects(f.read(), JSON.stringify(wrong))
  }
  assert.deepEqual(f.engine.calls, [])
})

test('text read as the hold or the Ship’s lease is lost is dropped', async t => {
  const f = await fixture(t)
  f.after = op => { if (op === 'threads.read') f.valid = false }
  await assert.rejects(f.read())
  f.valid = true
  f.after = op => { if (op === 'threads.read') f.checks = () => { throw Error('lease') } }
  await assert.rejects(f.read())
})

test('a reply that isn’t linked to the request, or came from another holder, isn’t shown', async t => {
  const loose = await fixture(t, { reply: '' })
  await loose.engine.as(loose.b.binding).post(loose.thread, 'Unrelated.')
  await assert.rejects(loose.read())
  const f = await fixture(t)
  f.row = { ...f.row, recipient: { ...f.row.recipient, epoch: 2 } }
  f.save()
  await assert.rejects(f.read())
})

test('a reminder archived, cleared or replaced stops the read before the Engine is asked for the text', async t => {
  for (const change of [
    (f, file) => fs.renameSync(file, file + '.unresolved-1'), (f, file) => fs.rmSync(file),
    f => f.save({ ...f.row, sender: { ...f.a, epoch: 2 } }), f => f.save({ ...f.row, mode: 'direct' }),
  ]) {
    const f = await fixture(t), file = join(f.hostDir, nameOf('work'))
    f.after = op => { if (op === 'threads.list') change(f, file) }
    await assert.rejects(f.read())
    assert.deepEqual(f.engine.calls.map(c => c.op), ['threads.list'], String(change))
    await assert.rejects(f.read())
    assert.equal(f.engine.calls.length, 1)
  }
})

test('text read as its reminder is archived is dropped', async t => {
  const f = await fixture(t), file = join(f.hostDir, nameOf('work'))
  f.after = op => { if (op === 'threads.read') fs.renameSync(file, file + '.unresolved-1') }
  await assert.rejects(f.read())
})

test('read-only history withholds mismatched, incomplete or missing broker receipts',async t=>{
  for(const suffix of ['request','reply']){
    const f=await fixture(t)
    const name='review-'+f.thread+'-'+suffix+'.json'
    const file=join(f.hostDir,name)
    const row=JSON.parse(fs.readFileSync(file))
    for(const change of [{bodyHash:'0'.repeat(64)},{settled:false},{bodyHash:undefined}]){
      f.save({...row,...change},name)
      await assert.rejects(f.read())
    }
    fs.unlinkSync(file)
    await assert.rejects(f.read())
  }
})

test('one explicit check closes the pinned viewer without marking the answer read',async t=>{
  const f=await fixture(t)
  const result=await f.history.read(f.row,()=>true,AbortSignal.timeout(2000))
  assert.equal(result.reply.text,'It holds.')
  assert.equal(f.closes,1)
  assert.deepEqual(f.engine.calls.map(c=>c.op),['threads.list','threads.read'])
  assert.equal(f.engine.state(f.thread,f.back,f.a.id).read_at,undefined)
})
test('leaving during listing closes the viewer before reading messages',async t=>{
  const f=await fixture(t), controller=new AbortController()
  f.before=op=>{ if(op==='threads.list')controller.abort() }
  await assert.rejects(f.history.read(f.row,()=>true,controller.signal))
  assert.equal(f.closes,1)
  assert.deepEqual(f.engine.calls.map(c=>c.op),['threads.list'])
})
