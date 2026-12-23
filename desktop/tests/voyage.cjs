// Hidden process integration. No Electron or installed profile.
'use strict'
if (!process.argv[2]) return require('node:test')('voyage', { skip: 'not run: needs the folder of a built Voyage engine as its argument' })
const { openVoyage, goal } = require('../voyage.cjs')
const { join, resolve } = require('node:path')
const { tmpdir } = require('node:os')
const fs = require('node:fs')
const assert = require('node:assert/strict')
const { hash } = require('../voyage-evidence.cjs')

async function test() {
  const engine = resolve(process.argv[2])
  const base = fs.mkdtempSync(join(tmpdir(), 'voyage-port-'))
  const node = process.execPath
  console.log('Evidence', base)
  {
    const root = join(base, 'ordered')
    const events = []
    const options = { root, engine, node, onChange(s) { events.push(s) } }
    const p = await openVoyage(options)
    let latest, key, saved
    try {
      const command = async (op, fields = {}) => p.command({ op, head: (await p.read()).head, ...fields })
      await assert.rejects(command('start', { goal: 'other' }))
      await assert.rejects(command('grant'))
      assert.equal((await command('start', {goal})).head, 2)
      await assert.rejects(p.command({ op: 'approve', head: 1 }))
      await assert.rejects(command('approve', { actor:'owner' }))
      assert.equal((await command('approve')).head, 3)
      const delegate = { step: 'compare', worker: 'mcp' }
      await assert.rejects(command('delegate', { ...delegate, worker:'other' }))
      await assert.rejects(command('delegate', delegate))
      assert.equal((await p.read()).head, 3)
      assert(!fs.readdirSync(root).some(f=>f.startsWith('release-')))
      const pending = command('grant')
      await assert.rejects(command('grant'))
      const intermediate = await pending
      assert.equal(intermediate.view.attempts.length, 1)
      assert.equal(intermediate.view.steps[0].phase, 'passed')
      await command('delegate', delegate)
      latest = await p.idle()
      assert.equal(latest.error, null)
      assert.deepEqual(latest.view.attempts.map(a=>[a.worker,a.phase]), [['cli','passed'],['mcp','passed']])
      assert.deepEqual([...new Set(events.map(s => s.head))], Array.from({length:latest.head+1},(_,i)=>i))
      assert(events.some(s=>s.view.attempts[1]?.phase === 'returned'))
      assert.equal(latest.artifacts.length, 4)
      assert(!JSON.stringify(events).includes('"bytes"'))
      const item = latest.artifacts.find(a=>a.kind === 'interactive')
      key = { attempt:item.attempt, manifest:item.manifest, index:item.index }
      saved = await p.artifact(key)
      assert.deepEqual(saved.files.map(f=>f.name),['index.html','style.css','app.js'])
      for (const f of saved.files) assert.equal(hash(f.bytes), f.sha256)
      await assert.rejects(p.artifact({...key,manifest:'0'.repeat(64)}))
      await assert.rejects(p.artifact({...key,index:-1}))
      await assert.rejects(p.artifact({...key,path:'index.html'}))
      console.log('ordered', latest.head, latest.artifacts.map(a=>a.kind), events.length)
    } finally {
      const close = await p.close()
      console.log('Closed', close.closed, close.held)
      assert.equal(close.closed,true)
      assert.deepEqual(await p.close(), close)
    }
    const log = () => fs.readdirSync(root).filter(f => /^(release-|exit-|receipt-)/.test(f))
    const before = log()
    assert.equal(before.filter(f=>f.startsWith('release-')).length, 2)
    assert.equal(before.filter(f=>f.startsWith('exit-')).length, 2)
    assert.equal(before.filter(f=>f.startsWith('receipt-')).length, latest.head)
    const restored = await openVoyage({...options,resume:true})
    try {
      assert.deepEqual(await restored.read(), latest)
      assert.deepEqual(await restored.artifact(key), saved)
      await assert.rejects(restored.command({op:'grant',head:latest.head}))
      assert.deepEqual(log(), before)
    } finally { assert((await restored.close()).closed) }
    assert(!fs.readdirSync(join(root,'writer')).some(f=>f.endsWith('.sock')))
  }
  // Separate disposable roots for negative controls. Never modify a prior proof.
  const broken = join(base, 'wrong-engine')
  fs.mkdirSync(broken, {mode:0o700})
  fs.writeFileSync(join(broken, 'voyage'), 'unqualified', {mode:0o600})
  const refused = join(base, 'refused')
  await assert.rejects(openVoyage({node,root:refused,engine:broken}))
  assert(!fs.existsSync(join(refused,'writer')))
  await assert.rejects(openVoyage({node,engine,root:base}))
  const drift = join(base, 'drift')
  const port = await openVoyage({node,engine,root:drift})
  try {
    await port.command({op:'start',head:0})
    await port.command({op:'approve',head:2})
    const result = await port.command({op:'grant',head:3})
    const item = result.artifacts[0]
    const asset = join(drift,'objects',item.files[0].sha256)
    fs.renameSync(asset,asset+'.original')
    fs.writeFileSync(asset, 'changed', {flag:'wx',mode:0o600})
    const ref = {attempt:item.attempt,manifest:item.manifest,index:item.index}
    await assert.rejects(port.artifact(ref))
    await assert.rejects(port.command({op:'delegate',head:result.head,step:'compare',worker:'mcp'}))
    const current = await port.read()
    assert(current.error && current.artifacts.length === 0 && current.head === 10)
    assert.equal(current.view.attempts[0].phase, 'passed')
  } finally { assert((await port.close()).closed) }
  const cutRoot = join(base, 'cut')
  let closing
  const cut = await openVoyage({node,engine,root:cutRoot,onChange:s=>{
    if (!closing && s.view.attempts[0]?.phase === 'claimed') closing = cut.close()
  }})
  await cut.command({op:'start',head:0})
  await cut.command({op:'approve',head:2})
  await assert.rejects(cut.command({op:'grant',head:3}))
  assert((await closing).held)
  assert(!fs.readdirSync(cutRoot).some(f => f.startsWith('release-') || f === 'binding.json'))
  assert(!fs.readdirSync(join(cutRoot,'writer')).some(f => f.endsWith('.sock')))
  await assert.rejects(openVoyage({node,engine,root:cutRoot,resume:true}))
  console.log('PASS enrollment, stale references, asset drift, held close and no duplicate release')

}
test().catch(e=>{console.error(e);process.exitCode=1})
