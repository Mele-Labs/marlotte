// Run against the private, supervised offline build only, under scripts/heavy.
if (!process.env.CARGO_TARGET_DIR) return require('node:test')('reconnect', { skip: 'not run: needs the workspace_interaction example built in CARGO_TARGET_DIR' })
const assert = require('node:assert/strict')
const fs = require('node:fs')
const { join } = require('node:path')
const { spawn, spawnSync } = require('node:child_process')
const { once } = require('node:events')
const { createInterface } = require('node:readline')
const exe = join(process.env.CARGO_TARGET_DIR, 'debug/examples/workspace_interaction')
const cwd = fs.mkdtempSync(join(process.env.TMPDIR, 'continuity-'))
const file = (key) => join(cwd, key)
const env = { D22_HISTORY: 'private-test', TMPDIR: process.env.TMPDIR }
function refused(reason, vars = env) {
  const result = spawnSync(exe, [], { cwd, env: vars, input: '', timeout: 4000 })
  assert.equal(result.status, 1)
  assert.equal(result.stdout.length, 0)
  assert(result.stderr.toString().includes(reason))
}
async function start(fresh = false) {
  const child = spawn(exe, [], {
    cwd, env: fresh ? { ...env, D22_NEW: '1' } : env,
    stdio: ['pipe','pipe','ignore'],
  })
  const closed = once(child, 'close')
  const lines = createInterface({ input: child.stdout })[Symbol.asyncIterator]()
  const read = async (id = 0) => {
    const [n, snapshot] = JSON.parse((await lines.next()).value)
    assert.equal(n,id)
    return snapshot
  }
  const send = (id, text, revision) => {
    child.stdin.write(JSON.stringify([id,'submit',text,revision])+'\n')
    return read(id)
  }
  return {
    initial: await read(), send, read,
    async close() {
      child.stdin.end()
      assert.deepEqual(await closed, [0, null])
    },
  }
}
async function run() {
  refused('Integrity')
  const worker = await start(true)
  refused('Busy')
  assert.equal(worker.initial.records.length, 0)
  const before = fs.readFileSync(file('seal'))
  const text = '✓'.repeat(1365) + '!'
  const live = await worker.send(1,text,3)
  assert.equal(live.records[0].text, text)
  assert(live.records[0].facts.includes('acknowledged') && !live.records[0].reply)
  const interrupted = file('interrupted')
  fs.mkdirSync(interrupted,{mode:0o700})
  for (const name of fs.readdirSync(cwd)) {
    if (fs.statSync(file(name)).isFile()) fs.copyFileSync(file(name),join(interrupted,name))
  }
  assert.equal(await worker.send(2,text,3), null)
  const final = await worker.read()
  assert.equal(final.records.length, 1)
  assert(final.records[0].detached && final.records[0].facts.includes('answered'))
  assert.equal(await worker.send(3,text,3), null)
  await worker.close()
  refused('Integrity', { ...env, D22_HISTORY: 'wrong' })
  const seal = fs.readFileSync(file('seal'))
  fs.writeFileSync(file('prepared'), before)
  refused('Integrity')
  assert.deepEqual(fs.readFileSync(file('seal')), seal)
  fs.writeFileSync(file('prepared'), seal)
  fs.writeFileSync(file('seal'), before)
  const next = await start()
  assert.deepEqual(next.initial, final)
  assert(!fs.existsSync(file('prepared')))
  assert.equal(await next.send(1,text,3), null)
  // Resubmitting the same text intentionally under a new saved revision is valid.
  const another = await next.send(2,text,4)
  assert.equal(another.records.length, 2)
  assert.notEqual(another.records[1].id, live.records[0].id)
  const completed = await next.read()
  assert(completed.records.every(r => r.detached && r.facts.includes('answered')))
  await next.close()
  console.log('PASS two successive completed messages, identical text and distinct revisions')
  const records = JSON.parse(fs.readFileSync(file('seal'))).records
  const [a,b] = records.map(r=>r.intake)
  assert.notEqual(a.thread,b.thread)
  assert.notEqual(a.prefix.ids.session,b.prefix.ids.session)
  for (const entry of [a,b]) {
    assert(entry.encoded && entry.prefix.closed)
    assert.equal(entry.thread,entry.prefix.ids.thread)
    assert.equal(entry.prefix.frames.length,20)
    assert.equal(entry.prefix.observations.length,6)
    assert.deepEqual(entry.prefix.frames.map(f=>f.position), Array.from({length:20},(_,i)=>i+1))
  }
  console.log('PASS separate temporary threads and sessions, 20 physical frames and six observations each')
  // Reopen an isolated point-in-time copy taken after acknowledgement.
  // The original fictional peer has already exited. No second execution.
  const restored = spawnSync(exe,[],{cwd: interrupted,env,input:JSON.stringify([1,'submit',text,3])+'\n',timeout:4000})
  assert.equal(restored.status,0)
  const [[,uncertain],denied]=restored.stdout.toString().trim().split('\n').map(line=>JSON.parse(line))
  assert.equal(uncertain.records.length,1)
  assert.equal(uncertain.records[0].id,live.records[0].id)
  assert(uncertain.records[0].facts.includes('lost') && !uncertain.records[0].reply)
  assert.deepEqual(denied,[1,null])
  assert(!restored.stderr.includes('bound pid='))
  console.log('PASS lost-custody snapshot reopened uncertain without peer launch or duplicate submission')

  // Force worst-case JSON expansion under the same 4096-byte input cap.
  const heavy = await start()
  let state = heavy.initial
  let seq = 1
  assert.equal(await heavy.send(seq++, '\x85',5),null)
  while (state.available && seq < 13) {
    const pending = await heavy.send(seq,'\x01'.repeat(4096),seq+4)
    assert(pending.records.at(-1).facts.includes('acknowledged'))
    seq++
    state = await heavy.read()
    assert(state.records.at(-1).facts.includes('answered'))
  }
  assert(state.local.storageFull && !state.available && state.records.length < 12)
  assert.equal(await heavy.send(seq,'keep this draft',seq+4),null)
  await heavy.close()
  const after = await start()
  assert.equal(after.initial.records.length,state.records.length)
  assert(after.initial.local.storageFull && !after.initial.available)
  await after.close()
  console.log('PASS storage hold before release, intact on restart after',state.records.length,'records')
  fs.unlinkSync(file('seal'))
  refused('Integrity')
  console.log('PASS writer exclusion, 4096 bytes, duplicate revision, domain mismatch, prepared recovery and missing seal')
}
run().finally(() => fs.rmSync(cwd, { recursive:true }))
