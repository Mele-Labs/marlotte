// workspace/tools/pieces.cjs: a press in several processes runs every part once, and never looks passed when it didn't.
const { test } = require('node:test')
const assert = require('node:assert/strict'), fs = require('node:fs'), os = require('node:os'), path = require('node:path')
const { spawnSync } = require('node:child_process')
const PIECES = path.join(__dirname, '../../workspace/tools/pieces.cjs')

const press = (t, body, env = {}) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'press-pieces-')); t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  const file = path.join(dir, 'some-press.cjs')
  fs.writeFileSync(file, `require(${JSON.stringify(PIECES)})(3, Number(process.env.EXACTLY ?? 7), process.env.ONLY, async takes => {
    const results = [], check = (name, ok) => { results.push(ok); console.log((ok ? 'PASS ' : 'FAIL ') + name) }
    for (const name of ['a', 'b', 'c', 'd', 'e', 'f', 'g']) { if (!await takes(name)) continue; await new Promise(go => setTimeout(go, 30)); ${body} }
    return results
  })`)
  // Without the Mac's browser slots, as no browser is opened here. press-slots.cjs is about those.
  const { PRESS_PIECE, ...rest } = process.env
  const { status, stdout, stderr } = spawnSync(process.execPath, [file], { encoding: 'utf8', env: { ...rest, CI: '1', ...env }, timeout: 30_000 })
  return { status, lines: stdout.trim().split('\n'), stderr }
}

test('every part runs once, in more than one process, and the checks are counted together', t => {
  const { status, lines } = press(t, 'check(name, true); check(name + " in " + process.pid, true)', { EXACTLY: '14' })
  assert.equal(status, 0); assert.equal(lines.at(-1), '14/14 passed')
  assert.deepEqual(lines.filter(x => /^PASS .$/.test(x)).sort(), [...'abcdefg'].map(x => 'PASS ' + x))
  assert.ok(new Set(lines.filter(x => / in /.test(x)).map(x => x.split(' ').at(-1))).size > 1)
})
test('one failed check in one process fails it', t => {
  const { status, lines } = press(t, 'check(name, name !== "e")')
  assert.equal(status, 1); assert.equal(lines.at(-1), '6/7 passed'); assert.ok(lines.includes('FAIL e'))
})
test('a process that breaks off fails it, though every check it said passed', t => {
  for (const how of ['process.exit(0)', 'process.kill(process.pid, "SIGKILL")', 'throw Error("broken")', 'process.on("exit", () => { process.exitCode = 3 })']) {
    const { status, lines } = press(t, `check(name, true); if (name === "b") ${how}`)
    assert.equal(status, 1, how); assert.ok(lines.some(x => /^FAIL piece \d broke off/.test(x)), lines.join('\n'))
  }
})
test('fewer checks than the press is known to make fails it, or more, though all parts ran and passed', t => {
  const { status, lines } = press(t, 'if (name !== "c") check(name, true)')
  assert.equal(status, 1); assert.ok(lines.includes('FAIL 6 checks were made, and the press is known to make 7'))
  // One part checks nothing, behind new checks in the others.
  assert.equal(press(t, 'if (name !== "c") { check(name, true); check(name + " too", true) }').status, 1)
  assert.equal(press(t, 'if (name !== "c") check(name, true)', { EXACTLY: '6' }).status, 0)
})
test('two parts of one name are refused, as only one of them would run', t => {
  const { status, lines } = press(t, 'check(name, true); if (name === "a") await takes("twice"); if (name === "b") await takes("a")')
  assert.equal(status, 1); assert.ok(lines.includes('FAIL two parts have the same name: a'), lines.join('\n'))
})
test('asked for some parts, it runs those in one process, and says so when there are none', t => {
  const some = press(t, 'check(name, true)', { ONLY: '[bc]' })
  assert.deepEqual(some.lines, ['PASS b', 'PASS c', '2/2 passed']); assert.equal(some.status, 0)
  const none = press(t, 'check(name, true)', { ONLY: 'zebra' })
  assert.equal(none.status, 1); assert.match(none.stderr, /No part is named “zebra”/)
})
