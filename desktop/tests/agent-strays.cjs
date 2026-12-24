'use strict'
// What an agent leaves running is ended or told of, with real programs that end by themselves within half a minute.
const { test, after } = require('node:test'), assert = require('node:assert/strict')
const fs = require('node:fs'), os = require('node:os'), path = require('node:path')
const { spawn } = require('node:child_process'), { start, running, stop } = require('../agents/strays.cjs')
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

test('one that detached unseen is told of, by its mark or by where it works, and left alone', async () => {
  // The one between ends at once, so nothing links the last to the agent.
  const twice = (file, args) => LOOSE(process.execPath, ['-e', LOOSE(file, args).replace("'pid'", "'last'")])
  const marked = agent(twice(process.execPath, ['-e', 'setTimeout(()=>{},25000)'])), n = await pid(marked.folder, 'last')
  const apple = agent(twice('/bin/sleep', ['24'])), m = await pid(apple.folder, 'last')
  const other = spawn('/bin/sleep', ['23'], { cwd: apple.folder, stdio: 'ignore' })
  await wait(300)
  const one = await marked.clear()
  assert.deepEqual([one.ended.length, one.left.length], [0, 1])
  assert.ok(alive(n) && alive(marked.child.pid))
  process.kill(n)
  const { ended, left: [it, ...more] } = await apple.clear()
  assert.deepEqual([ended, it.command, more], [[], '/bin/sleep 24', []])
  assert.ok(Math.abs(Date.now() - Date.parse(it.since)) < 20_000)
  assert.ok(alive(m) && alive(other.pid))
  // It is there until it ends or the person stops it, and then only that one goes.
  assert.deepEqual(await running([it.id]), [it])
  assert.equal(await stop(it.id), true)
  assert.deepEqual([await running([it.id]), alive(m), alive(other.pid), await stop(it.id)], [[], false, true, true])
  other.kill(); marked.child.kill(); apple.child.kill()
})

test('what a program the agent left starts later isn’t ended, nor is that program', async () => {
  // The agent leaves a server. It has the mark, and hands it to what is started in it once the agent has gone.
  const server = `setTimeout(()=>{const c=require('child_process').spawn(process.execPath,['-e','setTimeout(()=>{},20000)'],{stdio:'ignore'});require('fs').writeFileSync('later',String(c.pid))},3000);setTimeout(()=>{},22000)`
  const a = agent(LOOSE(process.execPath, ['-e', server])), n = await pid(a.folder, 'pid')
  await a.look()
  a.child.kill('SIGKILL'); await new Promise(go => a.child.once('close', go))
  const later = await pid(a.folder, 'later'), { ended, left } = await a.clear()
  assert.deepEqual([ended.length, left.length, alive(n), alive(later)], [0, 2, true, true])
  process.kill(later); process.kill(n)
})

test('nor is what someone else has a server of the agent’s start, wherever that server is', async () => {
  const net = require('node:net')
  // One got out from below the agent. The other never does, and what it starts is seen below the agent too.
  for (const [name, out] of [['a', true], ['b', false]]) for (const how of ['socket', 'port']) {
    const at = how === 'port' ? 0 : path.join(base, name)
    const server = `const s=require('net').createServer(s=>{const c=require('child_process').spawn(process.execPath,['-e','setTimeout(()=>{},20000)'],{detached:true,stdio:'ignore'});c.unref();s.end(String(c.pid))}).listen(${JSON.stringify(at)},()=>require('fs').writeFileSync('at',String(s.address().port||1)));setTimeout(()=>process.exit(),22000)`
    const a = agent(LOOSE(process.execPath, ['-e', out ? LOOSE(process.execPath, ['-e', server]).replace("'pid'", "'last'") : server])), n = await pid(a.folder, out ? 'last' : 'pid'), port = await pid(a.folder, 'at')
    const theirs = await new Promise(go => { let text = ''; net.connect(at || port).on('data', d => { text += d }).on('end', () => go(Number(text))) })
    await a.look()
    for (const end of [false, true]) {
      if (end) { a.child.kill('SIGKILL'); await new Promise(go => a.child.once('close', go)) }
      const { ended, left } = await a.clear()
      assert.deepEqual([ended, left.length], [[], out || end ? 2 : 0], `${name} ${how} ${end}`)
      assert.ok(alive(theirs) && alive(n))
    }
    process.kill(theirs); process.kill(n)
  }
})
