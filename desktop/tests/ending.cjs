// How the presses in workspace/tools end. None may look passed when it checked nothing.
const { test } = require('node:test'), assert = require('node:assert/strict'), { spawnSync } = require('node:child_process'), path = require('node:path')
const tools = path.join(__dirname, '../../workspace/tools')
const run = code => { const x = spawnSync(process.execPath, ['-e', `const { chosen, ended } = require('./ending.cjs'); ${code}`], { cwd: tools, encoding: 'utf8' }); return [x.status, x.stdout + x.stderr] }

test('a press passes only when it checked something and nothing failed', () => {
  assert.deepEqual(run('ended(3, 0)'), [0, '3/3 passed\n'])
  assert.deepEqual(run('ended(3, 1)'), [1, '2/3 passed\n'])
  assert.deepEqual(run('ended(0, 0)'), [1, 'Nothing was checked.\n'])
})
test('asked for a part it hasn’t got, it names the ones it has and fails', () => {
  assert.deepEqual(run("chosen([['by keyboard', 1], ['on a phone', 2]], '/some/stage')"), [1, 'No part is named “/some/stage”. The parts are:\n  by keyboard\n  on a phone\n'])
  assert.deepEqual(run("console.log(chosen([['by keyboard', 1], ['on a phone', 2]], 'phone').length, chosen([['by keyboard', 1], ['on a phone', 2]]).length)"), [0, '1 2\n'])
})
test('the part of mission-press that has a file of its own says so when run by itself', () => {
  const x = spawnSync(process.execPath, [path.join(tools, 'long-list-press.cjs')], { encoding: 'utf8' })
  assert.deepEqual([x.status, x.stderr], [1, 'This is a part of mission-press.cjs, which runs it.\n'])
})
test('a test that needs what isn’t there says it was skipped, and never just ends', () => {
  const skips = /^return (?:test|require\('node:test'\))\((['"]).+?\1, \{ skip: /
  const silent = require('node:fs').readdirSync(__dirname).filter(f => f.endsWith('.cjs')).flatMap(f => require('node:fs').readFileSync(path.join(__dirname, f), 'utf8').split('\n')
    .flatMap((line, i) => { const out = /^if \(.*?\) (return\b.*)$/.exec(line); return out && !skips.test(out[1]) ? [`${f}:${i + 1}`] : [] }))
  assert.deepEqual(silent, [])
})
test('every press that counts its checks ends this way', () => {
  const fs = require('node:fs'), counts = fs.readdirSync(tools).filter(f => f.endsWith('-press.cjs')).filter(f => /process\.exit\((?:results\.every|failed|bad)|\} ?(?:of|\/) ?\$\{\w+(?:\.length)?\} passed/.test(fs.readFileSync(path.join(tools, f), 'utf8')))
  assert.deepEqual(counts, [])
})
