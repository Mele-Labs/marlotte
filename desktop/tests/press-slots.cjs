// workspace/tools/slots.cjs: the split presses of every worktree share so many browsers, and one that is killed gives its own back.
const { test } = require('node:test'), assert = require('node:assert/strict')
const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), { spawn } = require('node:child_process')
const TOOLS = path.join(__dirname, '../../workspace/tools')
const skip = process.platform !== 'darwin' && 'it counts through lockf(1)'

// A place of its own for the locks, and a press of six parts in up to four processes that notes who runs when.
function mac(t, slots) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'press-slots-')), log = path.join(dir, 'log'); t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  fs.writeFileSync(log, '')
  const { PRESS_PIECE, LANDING, CI, ...rest } = process.env
  const lines = () => fs.readFileSync(log, 'utf8').split('\n').filter(Boolean).map(x => x.split(' '))
  return { lines,
    press(name, { env = {}, body = '', takes = 200 } = {}) {
      const file = path.join(dir, name + '-press.cjs')
      fs.writeFileSync(file, `const fs = require('fs'), note = x => fs.appendFileSync(${JSON.stringify(log)}, x + ' ${name} ' + process.pid + '\\n')
      require(${JSON.stringify(path.join(TOOLS, 'pieces.cjs'))})(4, 6, undefined, async takes => {
        const results = []; note('on')
        for (const part of 'abcdef') { if (!await takes(part)) continue; ${body}; await new Promise(go => setTimeout(go, ${takes})); console.log('PASS ' + part); results.push(true) }
        note('off'); return results
      })`)
      const child = spawn(process.execPath, [file], { env: { ...rest, BROWSER_SLOTS_AT: dir, BROWSER_SLOTS: String(slots), ...env } }); let said = ''
      child.stdout.on('data', x => { said += x }); child.stderr.on('data', x => { said += x })
      return { child, said: () => said, over: new Promise(go => child.on('close', code => go({ code, last: said.trim().split('\n').at(-1), said }))) }
    } }
}
const until = async is => { while (!is()) await new Promise(go => setTimeout(go, 20)) }
const most = lines => { let now = 0, top = 0; for (const [what] of lines) { now += what === 'on' ? 1 : -1; top = Math.max(top, now) } return top }

test('two worktrees at once stay within the limit, and each makes all its checks', { skip }, async t => {
  const m = mac(t, 3), all = await Promise.all([m.press('one').over, m.press('two').over])
  assert.deepEqual(all.map(x => [x.code, x.last]), [[0, '6/6 passed'], [0, '6/6 passed']]); assert.equal(most(m.lines()), 3)
})
test('with one slot a press does all of itself in one process', { skip }, async t => {
  const m = mac(t, 1), { code, last } = await m.press('one').over
  assert.deepEqual([code, last, m.lines().length], [0, '6/6 passed', 2])
})
test('a piece or a whole press that is killed gives its slots back, though what it started lives on', { skip }, async t => {
  const m = mac(t, 1), stays = `require('child_process').spawn('/bin/sleep', ['20'], { detached: true, stdio: 'ignore' }).unref()`
  const a = m.press('one', { takes: 60_000, body: stays }); await until(() => m.lines().length)
  const b = m.press('two'); await until(() => /waiting for one of 1 browsers/.test(b.said()) || m.lines().length > 1); assert.equal(m.lines().length, 1)
  process.kill(Number(m.lines()[0][2]), 'SIGKILL')
  // The next piece of one, or two, has it now. All of one goes next, and two comes through.
  await until(() => m.lines().length > 1); a.child.kill('SIGKILL')
  assert.deepEqual([(await b.over).code, (await b.over).last], [0, '6/6 passed'])
})
test('a landing’s pieces go before others that wait', { skip }, async t => {
  const m = mac(t, 1), a = m.press('one', { takes: 300 }); await until(() => m.lines().length)
  const b = m.press('two'); await new Promise(go => setTimeout(go, 700))
  const c = m.press('land', { env: { LANDING: '1' } })
  for (const x of await Promise.all([a.over, b.over, c.over])) assert.deepEqual([x.code, x.last], [0, '6/6 passed'])
  assert.deepEqual(m.lines().filter(x => x[0] === 'on').map(x => x[1]), ['one', 'land', 'two'])
})
test('it says that it waits, and in CI it doesn’t', { skip }, async t => {
  const m = mac(t, 0), a = m.press('one'); await until(() => /waiting for one of 0 browsers, \d+ s so far/.test(a.said())); a.child.kill()
  assert.equal(m.lines().length, 0)
  const { code } = await m.press('two', { env: { CI: '1', BROWSER_SLOTS_AT: '' } }).over; assert.equal(code, 0)
})
