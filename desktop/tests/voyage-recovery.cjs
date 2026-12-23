// Offline interruption controls. Capture only the test's own launch handle.
'use strict'
if (!process.argv[2]) return require('node:test')('voyage-recovery', { skip: 'not run: needs the folder of a built Voyage engine as its argument' })
const assert = require('node:assert/strict')
const fs = require('node:fs')
const { join, resolve } = require('node:path')
const { tmpdir } = require('node:os')
const child = require('node:child_process')
const engine = resolve(process.argv[2])
const node = process.execPath
const base = fs.mkdtempSync(join(tmpdir(), 'voyage-recovery-'))
const spawn = child.spawn
let launcher
child.spawn = function (command, args, options) {
  const process = spawn(command, args, options)
  if (command === join(engine, 'voyage') && args[0] === 'assign') launcher = process
  return process
}
const { openVoyage } = require('../voyage.cjs')
child.spawn = spawn

const grant = {op:'grant',head:3}
const delegate = {op:'delegate',head:10,step:'compare',worker:'mcp'}
const records = root => fs.readdirSync(root).filter(f => /^(receipt-|release-|exit-)/.test(f)).sort()
const count = (root, prefix) => records(root).filter(f => f.startsWith(prefix)).length
const noSockets = root => assert(!fs.readdirSync(join(root,'writer')).some(f => f.endsWith('.sock')))

async function plan(port) {
  await port.command({op:'start',head:0})
  await port.command({op:'approve',head:2})
}

async function pauseAfterGrant(step) {
  const source = step === 'source'
  const head = source ? 4 : 11
  const root = join(base, step)
  const opts = { engine, node, root }
  let close
  const port = await openVoyage({...opts, onChange(s) {
    if (!close && s.head === head) close = port.close()
  }})
  await plan(port)
  await port.command(grant)
  if (!source) await port.command(delegate)
  assert((await close).closed)
  noSockets(root)
  const before = records(root)
  assert.equal(count(root,'receipt-'), head)
  assert.equal(count(root,'release-'), source ? 0 : 1)
  // A second close without any action must also preserve the permission.
  for (const continueNow of [false, true]) {
    const restored = await openVoyage({...opts, resume:true})
    try {
      const current = await restored.read()
      assert.equal(current.continueStep, step)
      assert.equal(current.head, head)
      assert.deepEqual(current, await restored.idle())
      await assert.rejects(restored.command({op:'continue',head:head-1}))
      await assert.rejects(restored.command({op:'continue',head,step:'compare'}))
      await assert.rejects(restored.command({...grant,head}))
      await assert.rejects(restored.command({...delegate,head}))
      assert.deepEqual(records(root), before)
      if (continueNow) {
        const pending = restored.command({op:'continue',head})
        await assert.rejects(restored.command({op:'continue',head}))
        const done = await pending
        assert.equal(done.continueStep, null)
        assert.equal(done.head, source ? 10 : 18)
        assert.equal(done.view.steps.find(s=>s.id===step).phase, 'passed')
        assert.equal(count(root,'release-'), source ? 1 : 2)
        assert.equal(count(root,'exit-'), source ? 1 : 2)
        const events = records(root).filter(f=>f.startsWith('receipt-'))
          .map(f=>JSON.parse(fs.readFileSync(join(root,f))).receipt)
        assert.equal(events.filter(e=>e.op==='assignment.'+(source?'grant':'delegate')).length, 1)
        await assert.rejects(restored.command({op:'continue',head:done.head}))
      }
    } finally { assert((await restored.close()).closed) }
    noSockets(root)
  }
  console.log('PASS clean unused grant, two reopens, explicit continuation', step, head)
}

function loseWriter() {
  // Only the sole direct child of this private launcher, with the pinned
  // executable and exact test entry. Never signal a process discovered by name.
  const parent = launcher.pid
  assert(parent > 1 && launcher.exitCode === null && launcher.signalCode === null)
  const pid = Number(child.execFileSync('/usr/bin/pgrep', ['-P', String(parent)], {encoding:'utf8'}).trim())
  assert(Number.isSafeInteger(pid) && pid > 1)
  const command = child.execFileSync('/bin/ps', ['-ww', '-o', 'ppid=,command=', '-p', String(pid)], {encoding:'utf8'}).trim()
  const entry = 'interaction::voyage::tests::driver::interfaces::companion'
  assert.equal(command, parent + ' ' + join(engine,'engine-test') + ' --ignored --exact ' + entry + ' --nocapture --test-threads=1')
  process.kill(pid, 'SIGTERM')
}

async function outstanding(loss) {
  const root = join(base, loss ? 'writer-loss' : 'reservation')
  const opts = { root, node, engine }
  let close, killed = false, controlError
  const port = await openVoyage({...opts, onChange(s) {
    if (!loss && !close && s.head === 12) close = port.close()
    if (loss && !killed && s.head === 6) {
      try { loseWriter(); killed = true } catch (e) { controlError = e }
    }
  }})
  try {
    await plan(port)
    if (!loss) await port.command(grant)
    const failure = await port.command(loss ? grant : delegate).catch(e=>e)
    if (controlError) throw controlError
    assert(failure instanceof Error)
    assert.equal(killed, loss)
    const state = await port.read()
    assert(state.error && state.continueStep === null)
    assert.equal(state.head, loss ? 6 : 12)
    await assert.rejects(port.command({op:'continue',head:state.head}))
    assert.equal(count(root,'release-'), loss ? 0 : 1)
    assert((await (close || port.close())).held)
    assert(!fs.existsSync(join(root,'binding.json')))
    assert(!fs.existsSync(join(root,'writer','closed')))
    noSockets(root)
    const before = records(root)
    await assert.rejects(openVoyage({...opts,resume:true}))
    assert.deepEqual(records(root), before)
    console.log('PASS held, no new release or restoration', loss ? 'writer loss' : 'delegated reservation')
  } finally { await port.close() }
}

async function test() {
  console.log('Evidence',base)
  await pauseAfterGrant('source')
  await pauseAfterGrant('compare')
  await outstanding(false)
  await outstanding(true)
}
test().catch(error=>{ console.error(error);process.exitCode=1 })
