'use strict'
// What an agent leaves running is ended or told of, with real programs that end by themselves within half a minute.
const { test, after } = require('node:test'), assert = require('node:assert/strict')
const fs = require('node:fs'), os = require('node:os'), path = require('node:path')
const { spawn } = require('node:child_process'), { start } = require('../agents/strays.cjs')
const base = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'agent-strays-')))
after(() => fs.rmSync(base, { recursive: true, force: true }))
const wait = ms => new Promise(go => setTimeout(go, ms)), alive = pid => { try { process.kill(pid, 0); return true } catch { return false } }
// An agent that runs `script` once and goes on.
const agent = script => { const folder = fs.mkdtempSync(path.join(base, 'p-')); return { folder, ...start(process.execPath, ['-e', script + ';setTimeout(()=>{},25000)'], { folder, env: { PATH: process.env.PATH }, stdio: 'ignore' }) } }
const pid = async (folder, name) => { for (let i = 0; i < 200; i++) { try { const n = Number(fs.readFileSync(path.join(folder, name), 'utf8')); if (n) return n } catch { /* not yet */ } await wait(25) } assert.fail('never started') }
const LOOSE = (file, args) => `const c=require('child_process').spawn(${JSON.stringify(file)},${JSON.stringify(args)},{detached:true,stdio:'ignore'});c.unref();require('fs').writeFileSync('pid',String(c.pid))`

test('a command goes on when the agent is killed, and is ended', async () => {
  const a = agent(LOOSE('/bin/sleep', ['25'])), n = await pid(a.folder, 'pid')
  await a.look()
  // Its own programs, under it still, are left to it.
  assert.deepEqual(await a.clear(), { ended: [], left: [] })
  assert.ok(alive(n))
  a.child.kill('SIGKILL'); await new Promise(go => a.child.once('close', go))
  assert.ok(alive(n))
  assert.deepEqual(await a.clear(), { ended: ['/bin/sleep 25'], left: [] })
  assert.ok(!alive(n))
})

test('one that detached unseen is ended by its mark, or told of by where it works, and nobody else’s is touched', async () => {
  // The one between ends at once, so nothing links the last to the agent.
  const twice = (file, args) => LOOSE(process.execPath, ['-e', LOOSE(file, args).replace("'pid'", "'last'")])
  const marked = agent(twice(process.execPath, ['-e', 'setTimeout(()=>{},25000)'])), n = await pid(marked.folder, 'last')
  const apple = agent(twice('/bin/sleep', ['24'])), m = await pid(apple.folder, 'last')
  const other = spawn('/bin/sleep', ['23'], { cwd: apple.folder, stdio: 'ignore' })
  await wait(300)
  const one = await marked.clear()
  assert.equal(one.ended.length, 1)
  assert.ok(!alive(n) && alive(marked.child.pid))
  assert.deepEqual(await apple.clear(), { ended: [], left: ['/bin/sleep 24'] })
  assert.ok(alive(m) && alive(other.pid))
  process.kill(m); other.kill(); marked.child.kill(); apple.child.kill()
})

test('what the person starts through something the agent left isn’t ended, nor is what it runs in', async () => {
  // The agent leaves a server. It has the mark, and hands it to what is started in it once the agent has gone.
  const server = `setTimeout(()=>{const c=require('child_process').spawn(process.execPath,['-e','setTimeout(()=>{},20000)'],{stdio:'ignore'});require('fs').writeFileSync('later',String(c.pid))},3000);setTimeout(()=>{},22000)`
  const a = agent(LOOSE(process.execPath, ['-e', server])), n = await pid(a.folder, 'pid')
  await a.look()
  a.child.kill('SIGKILL'); await new Promise(go => a.child.once('close', go))
  const later = await pid(a.folder, 'later'), { ended, left } = await a.clear()
  assert.deepEqual([ended.length, left.length, alive(n), alive(later)], [0, 2, true, true])
  process.kill(later); process.kill(n)
})
